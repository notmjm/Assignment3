// 24-hour radial chart of reported crime, with sunset marker and night wedge.
// Self-contained: needs D3 v7 plus the CSV files the other charts already use:
//   data/processed/hourly_clock_vs_sunset.csv  (season, axis_mode, time_precision, period, bin, crimes)
//   data/processed/sunset_times.csv            (date, sunrise_hour, sunset_hour, daylight_hours)
(() => {
  const DAY_HEX = "#D6A34B";
  const NIGHT_HEX = "#3e4f6b";
  const TAU = 2 * Math.PI;

  // DST transition dates (second Sunday of March / first Sunday of November)
  const TRANSITIONS = {
    spring: ["2021-03-14", "2022-03-13", "2023-03-12", "2024-03-10", "2025-03-09"],
    fall: ["2021-11-07", "2022-11-06", "2023-11-05", "2024-11-03", "2025-11-02"],
  };
  const WINDOW_DAYS = 28;
  const SCRUB_YEAR = 2025; // year shown by the sunset scrubber (falls back to the latest year in the data)

  const fmtDate = d3.timeFormat("%Y-%m-%d");
  const fmtShort = d3.timeFormat("%b %-d");

  function formatHour(decimalHour) {
    const h0 = Math.floor(decimalHour);
    const m0 = Math.round((decimalHour - h0) * 60);
    const h = h0 + (m0 === 60 ? 1 : 0);
    const m = m0 === 60 ? 0 : m0;
    const suffix = h >= 12 && h < 24 ? "PM" : "AM";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
  }

  const fmtHr = h => `${h % 12 === 0 ? 12 : h % 12} ${h % 24 >= 12 ? "PM" : "AM"}`;

  function initRadialChart() {
    const container = d3.select("#radial-vis");
    const controls = d3.select("#radial-controls");
    if (container.empty()) return;

    let season = "fall";
    let mode = "after"; // "before" | "after" | "compare" | "sunset"
    let idx = 0;        // selected date index in the sunset scrubber
    let timer = null;

    const fallBtn = controls.append("button").attr("type", "button").attr("class", "active").text("Fall Back");
    const springBtn = controls.append("button").attr("type", "button").text("Spring Forward");
    const beforeBtn = controls.append("button").attr("type", "button").style("margin-left", "auto").text("Before");
    const afterBtn = controls.append("button").attr("type", "button").text("After");
    const compareBtn = controls.append("button").attr("type", "button").text("Compare");

    // Geometry
    const W = 660, H = 540;
    const cx = W / 2, cy = H / 2;
    const rIn = 56, rOut = 186;

    const ang = h => (h / 24) * TAU; // 0 = midnight at top, clockwise
    const px = (r, h) => r * Math.sin(ang(h));
    const py = (r, h) => -r * Math.cos(ang(h));

    Promise.all([
      d3.csv("data/processed/hourly_clock_vs_sunset.csv", d3.autoType),
      d3.csv("data/processed/sunset_times.csv", d => ({
        date: d.date,
        sunrise: +d.sunrise_hour,
        sunset: +d.sunset_hour,
        daylight: +d.daylight_hours,
      })),
    ]).then(([hourly, sunTimes]) => {

      // ---- Data prep ----
      const sunMap = new Map(sunTimes.map(r => [r.date, r]));

      // Average sunrise/sunset across a range of days-from-transition, pooled across years
      function solarFor(s, lo, hi) {
        const dates = new Set();
        TRANSITIONS[s].forEach(t => {
          const base = new Date(`${t}T12:00:00`);
          d3.range(lo, hi + 1).forEach(k => dates.add(fmtDate(d3.timeDay.offset(base, k))));
        });
        const rows = [...dates].map(dt => sunMap.get(dt)).filter(Boolean);
        return { sunset: d3.mean(rows, r => r.sunset), sunrise: d3.mean(rows, r => r.sunrise) };
      }

      const solar = {};
      ["spring", "fall"].forEach(s => {
        solar[s] = { before: solarFor(s, -WINDOW_DAYS, -1), after: solarFor(s, 0, WINDOW_DAYS - 1) };
      });

      function series(s, p) {
        const sub = hourly.filter(d =>
          d.season === s && d.period === p && d.axis_mode === "clock_hour" && d.time_precision === "all");
        const map = d3.rollup(sub, v => d3.sum(v, d => d.crimes), d => d.bin);
        return d3.range(24).map(h => ({ h, crimes: map.get(h) || 0 }));
      }

      // Typical hourly pattern: average of the four 28-day windows (spring/fall x before/after)
      const allSeries = ["spring", "fall"].flatMap(s => ["before", "after"].map(p => series(s, p)));
      const typical = d3.range(24).map(h => ({ h, crimes: d3.mean(allSeries, sr => sr[h].crimes) }));
      const typicalTotal = d3.sum(typical, d => d.crimes);

      const isDark = (h, sol) => h + 0.5 >= sol.sunset || h + 0.5 < sol.sunrise;
      const darkShare = sol => (typicalTotal > 0
        ? d3.sum(typical.filter(d => isDark(d.h, sol)), d => d.crimes) / typicalTotal : 0) * 100;

      // ---- Sunset scrubber setup ----
      const years = [...new Set(sunTimes.map(r => +r.date.slice(0, 4)))];
      const scrubYear = years.includes(SCRUB_YEAR) ? SCRUB_YEAR : d3.max(years);
      const rows = sunTimes
        .filter(r => +r.date.slice(0, 4) === scrubYear)
        .map(r => ({ ...r, dateObj: new Date(`${r.date}T12:00:00`) }))
        .sort((a, b) => a.dateObj - b.dateObj);
      const hasScrub = rows.length > 1;
      const idxOf = ds => rows.findIndex(r => r.date === ds);
      const springDate = TRANSITIONS.spring.find(d => d.startsWith(String(scrubYear)));
      const fallDate = TRANSITIONS.fall.find(d => d.startsWith(String(scrubYear)));

      let scrubBtn, scrubRow, slider, readout, playBtn;
      if (hasScrub) {
        const dayBefore = fallDate ? idxOf(fallDate) - 1 : 0;
        idx = Math.max(0, dayBefore);

        scrubBtn = controls.append("button").attr("type", "button").text("Sunset visualizer");

        scrubRow = d3.select(controls.node().parentNode)
          .insert("div", () => container.node())
          .attr("class", "slider-row").style("display", "none");
        scrubRow.append("label").attr("for", "radial-slider").html("<strong>Date:</strong>");
        slider = scrubRow.append("input").attr("id", "radial-slider").attr("type", "range")
          .attr("min", 0).attr("max", rows.length - 1).attr("step", 1).attr("value", idx)
          .attr("aria-label", `Date in ${scrubYear}`);
        readout = scrubRow.append("span").attr("class", "readout");
        if (springDate) scrubRow.append("button").attr("type", "button").text("Spring change")
          .on("click", () => { stopPlay(); idx = idxOf(springDate) - 1; update(); });
        if (fallDate) scrubRow.append("button").attr("type", "button").text("Fall change")
          .on("click", () => { stopPlay(); idx = idxOf(fallDate) - 1; update(); });
        playBtn = scrubRow.append("button").attr("type", "button").text("Play")
          .on("click", () => (timer ? stopPlay() : startPlay()));
        slider.on("input", e => { stopPlay(); idx = +e.target.value; update(); });
      }

      function stopPlay() {
        if (timer) { timer.stop(); timer = null; }
        if (playBtn) playBtn.text("Play");
      }
      function startPlay() {
        if (idx >= rows.length - 1) idx = 0;
        playBtn.text("Pause");
        timer = d3.interval(() => {
          idx = idx + 3 >= rows.length ? 0 : idx + 3;
          update();
        }, 110);
      }

      // ---- Static scaffolding ----
      const svg = container.append("svg").attr("viewBox", `0 0 ${W} ${H}`);
      const g = svg.append("g").attr("transform", `translate(${cx},${cy})`);
      const nightLayer = g.append("g");
      const gridLayer = g.append("g");
      const barLayer = g.append("g");
      const ringLayer = g.append("g");
      const markerLayer = g.append("g");
      const staticLayer = g.append("g");
      const centerLayer = g.append("g");

      const nightPath = nightLayer.append("path").attr("fill", NIGHT_HEX).attr("opacity", 0.11);

      const hourLabels = { 0: "Midnight", 3: "3a", 6: "6a", 9: "9a", 12: "Noon", 15: "3p", 18: "6p", 21: "9p" };
      d3.range(24).forEach(h => {
        const major = h % 3 === 0;
        staticLayer.append("line")
          .attr("x1", px(rOut + 2, h)).attr("y1", py(rOut + 2, h))
          .attr("x2", px(rOut + (major ? 9 : 5), h)).attr("y2", py(rOut + (major ? 9 : 5), h))
          .attr("stroke", "#cbd2dc");
      });
      Object.entries(hourLabels).forEach(([h, label]) => {
        const hh = +h;
        staticLayer.append("text")
          .attr("class", "axis-label")
          .attr("x", px(rOut + 22, hh)).attr("y", py(rOut + 22, hh) + 4)
          .attr("text-anchor", "middle")
          .style("font-size", "11.5px")
          .text(label);
      });

      staticLayer.append("circle").attr("r", rIn).attr("fill", "#fff").attr("stroke", "#e4e7ec");

      const centerBig = centerLayer.append("text").attr("text-anchor", "middle").attr("y", 4)
        .style("font-size", "19px").style("font-weight", "800").style("fill", "#22262b");
      const centerSmall = centerLayer.append("text").attr("text-anchor", "middle").attr("y", 22)
        .style("font-size", "10.5px").style("fill", "#6b727a");

      // ---- Generators ----
      const y = d3.scaleRadial().range([rIn, rOut]);
      const arc = d3.arc()
        .innerRadius(rIn)
        .outerRadius(d => d.r)
        .startAngle(d => ang(d.h))
        .endAngle(d => ang(d.h + 1))
        .padAngle(0.014)
        .padRadius(rIn);
      const ring = d3.lineRadial()
        .angle(d => ang(d.h + 0.5))
        .radius(d => y(d.crimes))
        .curve(d3.curveCardinalClosed.tension(0.6));
      const wedge = d3.arc().innerRadius(rIn).outerRadius(rOut + 6);

      const tooltip = d3.select("body").append("div").attr("class", "tooltip").style("opacity", 0);
      const showTip = (event, html) => tooltip.html(html).style("opacity", 1)
        .style("left", `${event.pageX + 12}px`).style("top", `${event.pageY - 22}px`);
      const hideTip = () => tooltip.style("opacity", 0);

      // ---- Update ----
      function update() {
        const scrub = mode === "sunset";
        const dur = timer ? 110 : 550;

        fallBtn.classed("active", season === "fall").style("display", scrub ? "none" : null);
        springBtn.classed("active", season === "spring").style("display", scrub ? "none" : null);
        beforeBtn.classed("active", mode === "before");
        afterBtn.classed("active", mode === "after");
        compareBtn.classed("active", mode === "compare");
        if (hasScrub) {
          scrubBtn.classed("active", scrub);
          scrubRow.style("display", scrub ? null : "none");
          slider.property("value", idx);
        }

        let main, ref = null, sol, unit, markers;
        if (scrub) {
          const r = rows[idx];
          sol = { sunset: r.sunset, sunrise: r.sunrise };
          main = typical;
          unit = "complaints (typical 28-day window)";
          y.domain([0, d3.max(main, d => d.crimes) * 1.06]);
          readout.text(`${fmtShort(r.dateObj)} \u00b7 ${r.daylight.toFixed(1)} h daylight`);
          markers = [
            { role: "secondary", hour: r.sunrise, tag: "Sunrise", dashed: true },
            { role: "primary", hour: r.sunset, tag: "Sunset", dashed: false },
          ];
        } else {
          const before = series(season, "before");
          const after = series(season, "after");
          const mainPeriod = mode === "compare" ? "after" : mode;
          main = mainPeriod === "before" ? before : after;
          ref = before;
          sol = solar[season][mainPeriod];
          unit = "complaints";
          y.domain([0, (d3.max([...before, ...after], d => d.crimes) || 1) * 1.06]);
          markers = mode === "compare"
            ? [
              { role: "secondary", hour: solar[season].before.sunset, tag: "Before sunset", dashed: true },
              { role: "primary", hour: solar[season].after.sunset, tag: "After sunset", dashed: false },
            ]
            : [{ role: "primary", hour: sol.sunset, tag: "Sunset", dashed: false }];
        }
        const showRef = mode === "compare";

        // Grid rings
        const ticks = y.ticks(3).filter(t => t > 0);
        gridLayer.selectAll("*").remove();
        gridLayer.selectAll("circle").data(ticks).join("circle")
          .attr("r", d => y(d)).attr("fill", "none")
          .attr("stroke", "#e4e7ec").attr("stroke-dasharray", "3 3");
        gridLayer.selectAll("text").data(ticks).join("text")
          .attr("class", "radial-halo")
          .attr("x", -3).attr("y", d => -y(d) + 3).attr("text-anchor", "end")
          .style("font-size", "10px").style("fill", "#6b727a")
          .text(d => d3.format("~s")(d));

        // Night wedge: sunset -> next sunrise
        if (sol.sunset != null && sol.sunrise != null) {
          const s1 = ang(sol.sunset), e1 = ang(sol.sunrise) + TAU;
          nightPath.transition().duration(dur).attrTween("d", function () {
            const i0 = d3.interpolateNumber(this._s ?? s1, s1);
            const i1 = d3.interpolateNumber(this._e ?? e1, e1);
            return t => { this._s = i0(t); this._e = i1(t); return wedge({ startAngle: this._s, endAngle: this._e }); };
          });
        }

        // Bars
        const bars = barLayer.selectAll("path.bar").data(main, d => d.h).join(enter =>
          enter.append("path").attr("class", "bar")
            .each(function () { this._r = rIn; })
            .attr("d", d => arc({ h: d.h, r: rIn })));

        bars
          .on("mousemove", (event, d) => {
            const dark = isDark(d.h, sol);
            let html = `<strong>${fmtHr(d.h)}\u2013${fmtHr(d.h + 1)}</strong><br/>` +
              `${Math.round(d.crimes).toLocaleString()} ${unit}<br/>` +
              `<span style="opacity:.8">${dark ? "After dark" : "Daylight"} (sunset ${formatHour(sol.sunset)})</span>`;
            if (showRef) {
              const b = ref[d.h].crimes;
              const pct = b > 0 ? ((d.crimes - b) / b) * 100 : 0;
              html += `<br/>Before: ${b.toLocaleString()} (${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%)`;
            }
            showTip(event, html);
          })
          .on("mouseleave", hideTip);

        bars.transition().duration(dur)
          .attr("fill", d => (isDark(d.h, sol) ? NIGHT_HEX : DAY_HEX))
          .attrTween("d", function (d) {
            const i = d3.interpolateNumber(this._r, y(d.crimes));
            return t => { this._r = i(t); return arc({ h: d.h, r: this._r }); };
          });

        // "Before" outline ring, compare mode only
        ringLayer.selectAll("path.before-ring").data(showRef ? [ref] : []).join(enter =>
          enter.append("path").attr("class", "before-ring")
            .attr("fill", "none").attr("stroke", "#22262b").attr("stroke-width", 1.8)
            .attr("stroke-dasharray", "5 3").style("opacity", 0))
          .attr("d", ring)
          .transition().duration(dur).style("opacity", 0.85);

        // Markers
        const pos = d => ({
          x1: px(rIn - 4, d.hour), y1: py(rIn - 4, d.hour),
          x2: px(rOut + 10, d.hour), y2: py(rOut + 10, d.hour),
          tx: px(rOut + 44, d.hour), ty: py(rOut + 44, d.hour) + 4,
          anchor: Math.abs(Math.sin(ang(d.hour))) < 0.25 ? "middle" : Math.sin(ang(d.hour)) > 0 ? "start" : "end",
        });

        const mk = markerLayer.selectAll("g.marker").data(markers, d => d.role).join(enter => {
          const m = enter.append("g").attr("class", "marker");
          m.append("line").attr("stroke-width", 2.4)
            .attr("x1", d => pos(d).x1).attr("y1", d => pos(d).y1)
            .attr("x2", d => pos(d).x2).attr("y2", d => pos(d).y2);
          m.append("text").attr("class", "radial-halo")
            .style("font-size", "11.5px").style("font-weight", "700")
            .attr("x", d => pos(d).tx).attr("y", d => pos(d).ty);
          return m;
        });

        mk.select("line")
          .attr("stroke", "#22262b")
          .attr("stroke-dasharray", d => (d.dashed ? "4 3" : "none"))
          .attr("opacity", d => (d.dashed ? 0.55 : 1))
          .transition().duration(dur)
          .attr("x1", d => pos(d).x1).attr("y1", d => pos(d).y1)
          .attr("x2", d => pos(d).x2).attr("y2", d => pos(d).y2);

        mk.select("text")
          .style("fill", d => (d.dashed ? "#6b727a" : "#22262b"))
          .text(d => `${d.tag} ${formatHour(d.hour)}`)
          .transition().duration(dur)
          .attr("x", d => pos(d).tx).attr("y", d => pos(d).ty)
          .attr("text-anchor", d => pos(d).anchor);

        // Center readout
        const totalMain = d3.sum(main, d => d.crimes);
        if (scrub) {
          centerBig.text(fmtShort(rows[idx].dateObj));
          centerSmall.text(`${scrubYear} sunset`);
        } else if (mode === "compare") {
          const tb = d3.sum(ref, d => d.crimes);
          const pct = tb > 0 ? ((totalMain - tb) / tb) * 100 : 0;
          centerBig.text(`${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%`);
          centerSmall.text("after vs. before");
        } else {
          centerBig.text(totalMain.toLocaleString());
          centerSmall.text(`complaints ${mode}`);
        }

        // Caption
        const cap = d3.select("#radial-caption");
        if (!cap.empty()) {
          if (scrub) {
            const now = darkShare(sol);
            const prev = rows[Math.max(0, idx - 7)];
            const diff = now - darkShare({ sunset: prev.sunset, sunrise: prev.sunrise });
            cap.html(
              `The bars never move: this is the typical hourly pattern of complaints. Only the sunset does. ` +
              `On <strong>${fmtShort(rows[idx].dateObj)}</strong>, about <strong>${now.toFixed(0)}%</strong> ` +
              `of that pattern falls after dark ` +
              `(${diff >= 0 ? "+" : "\u2212"}${Math.abs(diff).toFixed(1)} points vs. a week earlier).`
            );
          } else {
            const name = season === "fall" ? "Fall Back" : "Spring Forward";
            const solA = solar[season].before, solB = solar[season].after;
            const valsA = series(season, "before"), valsB = series(season, "after");
            const flipped = d3.range(24).filter(h => isDark(h, solA) !== isDark(h, solB));
            if (flipped.length === 0) {
              cap.text("No clock hour changes between daylight and dark in this window.");
            } else {
              const cb = d3.sum(flipped, h => valsA[h].crimes);
              const ca = d3.sum(flipped, h => valsB[h].crimes);
              const pct = cb > 0 ? ((ca - cb) / cb) * 100 : 0;
              const toDark = isDark(flipped[0], solB);
              cap.html(
                `After ${name}, <strong>${flipped.map(fmtHr).join(", ")}</strong> ` +
                `${toDark ? "moves from daylight into darkness" : "moves from darkness into daylight"}. ` +
                `Complaints in ${flipped.length > 1 ? "those hours" : "that hour"}: ` +
                `${cb.toLocaleString()} before \u2192 ${ca.toLocaleString()} after ` +
                `(${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%).`
              );
            }
          }
        }
      }

      const setSeason = s => { season = s; update(); };
      const setMode = m => { if (m !== "sunset") stopPlay(); mode = m; update(); };
      fallBtn.on("click", () => setSeason("fall"));
      springBtn.on("click", () => setSeason("spring"));
      beforeBtn.on("click", () => setMode("before"));
      afterBtn.on("click", () => setMode("after"));
      compareBtn.on("click", () => setMode("compare"));
      if (hasScrub) scrubBtn.on("click", () => setMode("sunset"));
      update();
    }).catch(err => {
      console.error("Error loading radial chart data:", err);
      container.text("Unable to load radial chart data.");
    });
  }

  document.addEventListener("DOMContentLoaded", initRadialChart);
})();