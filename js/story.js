
// Background change depending on DST
(() => {
  const DAY_HEX = "#D6A34B";
  const NIGHT_HEX = "#3e4f6b";
  const MOON_PATH = "M4.5,-6.2 A6.8,6.8 0 1,0 4.5,6.2 A5.2,5.2 0 1,1 4.5,-6.2 Z";

  const SUN_ICON = `<svg width="14" height="14" viewBox="0 0 24 24"><circle cx="12" cy="12" r="5" fill="${DAY_HEX}"/><g stroke="${DAY_HEX}" stroke-width="2" stroke-linecap="round"><line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/></g></svg>`;
  const MOON_ICON = `<svg width="14" height="14" viewBox="0 0 24 24"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z" fill="${NIGHT_HEX}"/></svg>`;

  // Sky shift
  const skyBg = d3.scaleLinear()
    .domain([0, 0.5, 1])
    .range(["#fafaf8", "#f4f1e8", "#e8ecf2"])
    .clamp(true);

  function setSkyPhase(t, label) {
    const clamped = Math.max(0, Math.min(1, t));
    document.body.style.backgroundColor = skyBg(clamped);
    const iconEl = document.getElementById("sky-badge-icon");
    const labelEl = document.getElementById("sky-badge-label");
    if (iconEl) iconEl.innerHTML = clamped >= 0.5 ? MOON_ICON : SUN_ICON;
    if (labelEl && label) labelEl.textContent = label;
  }

  // Tooltip
  const tooltip = d3.select("body")
    .append("div")
    .attr("class", "tooltip")
    .style("opacity", 0);

  function showTip(event, html) {
    tooltip.html(html)
      .style("opacity", 1)
      .style("left", `${event.pageX + 12}px`)
      .style("top", `${event.pageY - 22}px`);
  }

  function hideTip() {
    tooltip.style("opacity", 0);
  }

  function formatHour(decimalHour) {
    const h0 = Math.floor(decimalHour);
    const m0 = Math.round((decimalHour - h0) * 60);
    const h = h0 + (m0 === 60 ? 1 : 0);
    const m = m0 === 60 ? 0 : m0;
    const suffix = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
  }

  // 1. Sunset w/ slider
  function initSunsetChart() {
    const container = d3.select("#sunset-vis");
    if (container.empty()) return;

    const m = { top: 24, right: 24, bottom: 40, left: 76 };
    const w = 660 - m.left - m.right;
    const h = 290 - m.top - m.bottom;

    d3.csv("data/processed/sunset_times.csv", d => ({
      dateStr: d.date,
      date: new Date(`${d.date}T12:00:00`),
      year: +d.date.slice(0, 4),
      sunriseHour: +d.sunrise_hour,
      sunsetHour: +d.sunset_hour,
      daylightHours: +d.daylight_hours,
    })).then(raw => {
      const rows = raw.filter(d => d.year === 2025);
      const springDST = new Date("2025-03-09T12:00:00");
      const fallDST = new Date("2025-11-02T12:00:00");

      const svg = container.append("svg")
        .attr("viewBox", `0 0 ${w + m.left + m.right} ${h + m.top + m.bottom}`)
        .append("g")
        .attr("transform", `translate(${m.left},${m.top})`);

      const x = d3.scaleTime().domain(d3.extent(rows, d => d.date)).range([0, w]);
      const y = d3.scaleLinear().domain([16, 21]).range([h, 0]);

      svg.append("g").attr("class", "gridlines")
        .call(d3.axisLeft(y).ticks(5).tickSize(-w).tickFormat(""));
      svg.append("g").attr("class", "axis").attr("transform", `translate(0,${h})`)
        .call(d3.axisBottom(x).ticks(d3.timeMonth.every(1)).tickFormat(d3.timeFormat("%b")));
      svg.append("g").attr("class", "axis")
        .call(d3.axisLeft(y).ticks(5).tickFormat(formatHour));

      svg.append("text").attr("class", "axis-label")
        .attr("x", w / 2).attr("y", h + 34).attr("text-anchor", "middle").text("Date (2025)");
      svg.append("text").attr("class", "axis-label")
        .attr("transform", "rotate(-90)").attr("x", -h / 2).attr("y", -55)
        .attr("text-anchor", "middle").text("Sunset Time");

      const line = d3.line().x(d => x(d.date)).y(d => y(d.sunsetHour));
      const segments = [
        { data: rows.filter(d => d.dateStr < "2025-03-09"), color: NIGHT_HEX },
        { data: rows.filter(d => d.dateStr >= "2025-03-09" && d.dateStr < "2025-11-02"), color: DAY_HEX },
        { data: rows.filter(d => d.dateStr >= "2025-11-02"), color: NIGHT_HEX },
      ];
      segments.forEach(seg => {
        svg.append("path").datum(seg.data).attr("fill", "none")
          .attr("stroke", seg.color).attr("stroke-width", 2.8).attr("d", line);
      });

      [
        { date: springDST, text: "Spring (+1h)", color: DAY_HEX, anchor: "start", dx: 5 },
        { date: fallDST, text: "Fall (-1h)", color: NIGHT_HEX, anchor: "end", dx: -5 },
      ].forEach(mk => {
        svg.append("line").attr("x1", x(mk.date)).attr("x2", x(mk.date))
          .attr("y1", 0).attr("y2", h).attr("stroke", mk.color)
          .attr("stroke-dasharray", "4 4");
        svg.append("text").attr("x", x(mk.date) + mk.dx).attr("y", 12)
          .attr("text-anchor", mk.anchor).style("font-size", "11px")
          .style("font-weight", "700").style("fill", mk.color).text(mk.text);
      });

      const guide = svg.append("line").attr("y1", 0).attr("y2", h).attr("stroke", "#475569");
      const dot = svg.append("circle").attr("r", 5).attr("stroke", "#fff").attr("stroke-width", 1.8);

      const slider = document.getElementById("sunset-slider");
      const readout = document.getElementById("sunset-readout");

      function selectIndex(idx, updateSky) {
        const d = rows[Math.max(0, Math.min(rows.length - 1, idx))];
        if (slider) slider.value = String(idx);
        guide.attr("x1", x(d.date)).attr("x2", x(d.date));
        dot.attr("cx", x(d.date)).attr("cy", y(d.sunsetHour))
          .attr("fill", d.sunsetHour < 17.5 ? NIGHT_HEX : DAY_HEX);
        if (readout) readout.textContent = `${d.dateStr} · Sunset ${formatHour(d.sunsetHour)}`;
        if (updateSky) {
          const t = 1 - Math.max(0, Math.min(1, (d.sunsetHour - 16.5) / 3.8));
          setSkyPhase(t, `${d.dateStr} · Sunset ${formatHour(d.sunsetHour)}`);
        }
      }

      if (slider) {
        slider.max = String(rows.length - 1);
        slider.addEventListener("input", e => selectIndex(+e.target.value, true));
      }
      d3.select("#sunset-spring").on("click", () => selectIndex(rows.findIndex(d => d.dateStr === "2025-03-09"), true));
      d3.select("#sunset-fall").on("click", () => selectIndex(rows.findIndex(d => d.dateStr === "2025-11-02"), true));

      const bisect = d3.bisector(d => d.date).left;
      svg.append("rect").attr("width", w).attr("height", h).attr("fill", "transparent")
        .on("mousemove", event => {
          const [mx] = d3.pointer(event);
          const i = Math.min(rows.length - 1, Math.max(0, bisect(rows, x.invert(mx))));
          const d = rows[i];
          selectIndex(i, false);
          showTip(event, `<strong>${d.dateStr}</strong><br/>Sunrise: ${formatHour(d.sunriseHour)}<br/>Sunset: ${formatHour(d.sunsetHour)}`);
        })
        .on("mouseleave", hideTip);

      selectIndex(rows.findIndex(d => d.dateStr === "2025-11-02"), false);
    });
  }

  // 2. Share of crimes night vs. day
  function initDotsChart() {
    const container = d3.select("#dots-vis");
    const controls = d3.select("#dots-controls");
    if (container.empty()) return;

    let season = "fall";
    let precision = "all";

    const springBtn = controls.append("button").attr("type", "button").text("Spring Forward");
    const fallBtn = controls.append("button").attr("type", "button").attr("class", "active").text("Fall Back");
    const precBtn = controls.append("button").attr("type", "button").style("margin-left", "auto").text("All Complaints");

    const w = 660;
    const h = 320;
    const cell = 20;
    const leftX = 38;
    const rightX = 418;
    const topY = 64;

    d3.csv("data/processed/darkness_shares.csv", d3.autoType).then(raw => {
      const svg = container.append("svg").attr("viewBox", `0 0 ${w} ${h}`);

      const beforeTitle = svg.append("text").attr("x", leftX + 100).attr("y", 24).attr("text-anchor", "middle").style("font-size", "13.5px").style("font-weight", "700");
      const beforeSub = svg.append("text").attr("x", leftX + 100).attr("y", 42).attr("text-anchor", "middle").style("font-size", "11.5px").style("fill", "#555");
      const afterTitle = svg.append("text").attr("x", rightX + 100).attr("y", 24).attr("text-anchor", "middle").style("font-size", "13.5px").style("font-weight", "700");
      const afterSub = svg.append("text").attr("x", rightX + 100).attr("y", 42).attr("text-anchor", "middle").style("font-size", "11.5px").style("fill", "#555");
      const deltaText = svg.append("text").attr("x", w / 2).attr("y", topY + 95).attr("text-anchor", "middle").style("font-size", "22px").style("font-weight", "800");
      svg.append("text").attr("x", w / 2).attr("y", topY + 114).attr("text-anchor", "middle").style("font-size", "11px").style("fill", "#666").text("after-dark shift");

      const gBefore = svg.append("g").attr("transform", `translate(${leftX},${topY})`);
      const gAfter = svg.append("g").attr("transform", `translate(${rightX},${topY})`);

      // Bottom legend
      const leg = svg.append("g").attr("transform", `translate(${leftX},${h - 22})`);
      leg.append("circle").attr("cx", 8).attr("cy", 0).attr("r", 6).attr("fill", DAY_HEX);
      leg.append("text").attr("x", 20).attr("y", 4).style("font-size", "12px").style("fill", "#444").text("Sun = Daylight");
      leg.append("path").attr("d", MOON_PATH).attr("transform", "translate(150,0)").attr("fill", NIGHT_HEX);
      leg.append("text").attr("x", 164).attr("y", 4).style("font-size", "12px").style("fill", "#444").text("Moon = After Dark (1 icon = 1%)");

      function summary(period) {
        const sub = raw.filter(d => d.season === season && d.period === period && d.time_precision === precision);
        const total = d3.sum(sub, d => d.total_crimes);
        const dark = d3.sum(sub, d => d.after_dark_crimes);
        const pct = total > 0 ? (dark / total) * 100 : 0;
        return { total, dark, pct, darkDots: Math.round(pct) };
      }

      function drawGrid(layer, s, label) {
        const items = d3.range(100).map(i => ({ i, isDark: i < s.darkDots, s, label }));
        const cells = layer.selectAll("g.cell").data(items, d => d.i).join(enter => {
          const g = enter.append("g").attr("class", "cell")
            .attr("transform", d => `translate(${(d.i % 10) * cell + 10},${Math.floor(d.i / 10) * cell + 10})`);
          g.append("circle").attr("class", "sun").attr("r", 6.5).attr("fill", DAY_HEX);
          g.append("path").attr("class", "moon").attr("d", MOON_PATH).attr("fill", NIGHT_HEX);
          return g;
        });

        cells.on("mouseover", (event, d) => {
          showTip(event, `<strong>${d.label}</strong><br/>After dark: ${d.s.pct.toFixed(1)}% (${d.s.dark.toLocaleString()} / ${d.s.total.toLocaleString()})`);
        }).on("mouseout", hideTip);

        cells.select(".sun").transition().duration(380).delay(d => d.i * 2.5)
          .attr("r", d => (d.isDark ? 0 : 6.5)).attr("opacity", d => (d.isDark ? 0 : 1));
        cells.select(".moon").transition().duration(380).delay(d => d.i * 2.5)
          .attr("transform", d => (d.isDark ? "scale(1.05)" : "scale(0.1)")).attr("opacity", d => (d.isDark ? 1 : 0));
      }

      function update() {
        springBtn.classed("active", season === "spring");
        fallBtn.classed("active", season === "fall");
        precBtn.classed("active", precision === "precise_60m")
          .text(precision === "precise_60m" ? "Precise (≤60m)" : "All Complaints");

        const b = summary("before");
        const a = summary("after");
        const diff = a.pct - b.pct;
        const label = season === "fall" ? "Fall Back" : "Spring Forward";

        beforeTitle.text(`Before ${label}`);
        beforeSub.text(`${b.pct.toFixed(1)}% after dark`);
        afterTitle.text(`After ${label}`);
        afterSub.text(`${a.pct.toFixed(1)}% after dark`);
        deltaText.style("fill", diff >= 0 ? NIGHT_HEX : DAY_HEX).text(`${diff >= 0 ? "+" : ""}${diff.toFixed(1)} pp`);

        drawGrid(gBefore, b, `Before ${label}`);
        drawGrid(gAfter, a, `After ${label}`);
      }

      springBtn.on("click", () => { season = "spring"; update(); });
      fallBtn.on("click", () => { season = "fall"; update(); });
      precBtn.on("click", () => { precision = precision === "all" ? "precise_60m" : "all"; update(); });
      update();
    });
  }

  // 3. Clock Time vs. Hours Since Sunset
  function initHourlyChart() {
    const container = d3.select("#hourly-vis");
    const controls = d3.select("#hourly-controls");
    if (container.empty()) return;

    let axisMode = "clock_hour";
    let season = "fall";

    const clockBtn = controls.append("button").attr("type", "button").attr("class", "active").text("Clock Time");
    const sunsetBtn = controls.append("button").attr("type", "button").text("Hours Since Sunset");
    const fallBtn = controls.append("button").attr("type", "button").attr("class", "active").style("margin-left", "auto").text("Fall Back");
    const springBtn = controls.append("button").attr("type", "button").text("Spring Forward");

    const m = { top: 24, right: 24, bottom: 42, left: 78 };
    const w = 660 - m.left - m.right;
    const h = 300 - m.top - m.bottom;

    const fmtClock = hr => (hr === 0 ? "12a" : hr < 12 ? `${hr}a` : hr === 12 ? "12p" : `${hr - 12}p`);
    const fmtRel = hr => (hr === 0 ? "Sunset" : hr > 0 ? `+${hr}h` : `${hr}h`);

    d3.csv("data/processed/hourly_clock_vs_sunset.csv", d3.autoType).then(raw => {
      const svg = container.append("svg")
        .attr("viewBox", `0 0 ${w + m.left + m.right} ${h + m.top + m.bottom}`)
        .append("g").attr("transform", `translate(${m.left},${m.top})`);
      const legend = container.append("div").attr("class", "legend");

      function update() {
        clockBtn.classed("active", axisMode === "clock_hour");
        sunsetBtn.classed("active", axisMode === "hours_since_sunset");
        fallBtn.classed("active", season === "fall");
        springBtn.classed("active", season === "spring");

        svg.selectAll("*").remove();
        const bins = axisMode === "clock_hour" ? d3.range(0, 24) : d3.range(-12, 12);
        const sub = raw.filter(d => d.season === season && d.axis_mode === axisMode && d.time_precision === "all");

        const series = ["before", "after"].map(period => {
          const map = d3.rollup(sub.filter(d => d.period === period), v => d3.sum(v, d => d.crimes), d => d.bin);
          return { period, values: bins.map(b => ({ bin: b, crimes: map.get(b) || 0 })) };
        });

        const x = d3.scaleLinear().domain([bins[0], bins[bins.length - 1]]).range([0, w]);
        const y = d3.scaleLinear().domain([0, d3.max(series.flatMap(s => s.values), d => d.crimes) * 1.12]).range([h, 0]);

        if (axisMode === "hours_since_sunset") {
          svg.append("rect").attr("x", x(0)).attr("y", 0).attr("width", w - x(0)).attr("height", h)
            .attr("fill", "rgba(100,136,193,0.12)");
          svg.append("line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", 0).attr("y2", h)
            .attr("stroke", NIGHT_HEX).attr("stroke-dasharray", "4 4");
          svg.append("text").attr("x", x(0) + 6).attr("y", 14).style("font-size", "11px")
            .style("font-weight", "700").style("fill", NIGHT_HEX).text("Sunset (0h) -> Dark");
        }

        svg.append("g").attr("class", "gridlines").call(d3.axisLeft(y).ticks(5).tickSize(-w).tickFormat(""));
        svg.append("g").attr("class", "axis").attr("transform", `translate(0,${h})`)
          .call(d3.axisBottom(x).tickValues(bins.filter((_, i) => i % 3 === 0))
            .tickFormat(d => (axisMode === "clock_hour" ? fmtClock(d) : fmtRel(d))));
        svg.append("g").attr("class", "axis").call(d3.axisLeft(y).ticks(5).tickFormat(d3.format("~s")));

        svg.append("text").attr("class", "axis-label").attr("x", w / 2).attr("y", h + 36).attr("text-anchor", "middle")
          .text(axisMode === "clock_hour" ? "Local Clock Hour" : "Hours Relative to Daily Sunset");
        svg.append("text").attr("class", "axis-label").attr("transform", "rotate(-90)").attr("x", -h / 2).attr("y", -44)
          .attr("text-anchor", "middle").text("Reported Crimes");

        const isFall = season === "fall";
        const cBefore = isFall ? DAY_HEX : NIGHT_HEX;
        const cAfter = isFall ? NIGHT_HEX : DAY_HEX;

        legend.html(`
          <div class="legend-item">
            <span class="legend-line-swatch" style="border-top-color:${cBefore}" aria-hidden="true"></span>
            <span class="legend-copy"><strong>Before transition · solid</strong><small>Crime counts by hour in the 28 days before the clock change</small></span>
          </div>
          <div class="legend-item">
            <span class="legend-line-swatch dashed" style="border-top-color:${cAfter}" aria-hidden="true"></span>
            <span class="legend-copy"><strong>After transition · dashed</strong><small>Crime counts by hour in the 28 days after the clock change</small></span>
          </div>
        `);

        const line = d3.line().x(d => x(d.bin)).y(d => y(d.crimes)).curve(d3.curveMonotoneX);
        series.forEach(s => {
          const color = s.period === "before" ? cBefore : cAfter;
          svg.append("path").datum(s.values).attr("fill", "none")
            .attr("stroke", color).attr("stroke-width", 2.8)
            .attr("stroke-dasharray", s.period === "before" ? "none" : "6 3").attr("d", line);
        });

        const guide = svg.append("line").attr("y1", 0).attr("y2", h).attr("stroke", "#64748B").style("opacity", 0);
        svg.append("rect").attr("width", w).attr("height", h).attr("fill", "transparent")
          .on("mousemove", event => {
            const [mx] = d3.pointer(event);
            const b = Math.max(bins[0], Math.min(bins[bins.length - 1], Math.round(x.invert(mx))));
            const bv = series[0].values.find(v => v.bin === b)?.crimes || 0;
            const av = series[1].values.find(v => v.bin === b)?.crimes || 0;
            guide.attr("x1", x(b)).attr("x2", x(b)).style("opacity", 0.7);
            showTip(event, `<strong>${axisMode === "clock_hour" ? fmtClock(b) : fmtRel(b)}</strong><br/>Before: ${bv.toLocaleString()}<br/>After: ${av.toLocaleString()}`);
          })
          .on("mouseleave", () => { guide.style("opacity", 0); hideTip(); });
      }

      clockBtn.on("click", () => { axisMode = "clock_hour"; update(); });
      sunsetBtn.on("click", () => { axisMode = "hours_since_sunset"; update(); });
      fallBtn.on("click", () => { season = "fall"; update(); });
      springBtn.on("click", () => { season = "spring"; update(); });
      update();
    });
  }

  // Init & Scrollama Sky Progression
  document.addEventListener("DOMContentLoaded", () => {
    initSunsetChart();
    initDotsChart();
    initHourlyChart();

    const STEP_PHASE = {
      sunset: { t: 0.05, label: "Daylight · Solar Cycle" },
      dots: { t: 0.35, label: "Dusk · Share After Dark" },
      hourly: { t: 0.65, label: "Evening · Clock vs. Sunset" },
      totals: { t: 0.85, label: "Night · Seasonal Context" },
    };

    if (typeof scrollama === "function") {
      const scroller = scrollama();
      scroller.setup({ step: ".section", offset: 0.55 })
        .onStepEnter(res => {
          const cfg = STEP_PHASE[res.element.dataset.step];
          if (cfg) setSkyPhase(cfg.t, cfg.label);
        });
      window.addEventListener("resize", scroller.resize);
    }

    setSkyPhase(0.05, "Daylight · Solar Cycle");
  });
})();
