(() => {
  const DAY_HEX = "#D6A34B";
  const NIGHT_HEX = "#3e4f6b";
  const TOP_N = 12;             // most frequent offenses shown in each view
  const SMALL_COUNT = 150;      // flag cells where either window has fewer complaints than this

  const titleCase = s => String(s).toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase());
  const fmtPct = v => (v == null ? "n/a" : `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`);
  const fmtVal = d3.format("~s");

  function init() {
    const container = d3.select("#offense-vis");
    const controls = d3.select("#offense-controls");
    if (container.empty()) return;

    let season = "fall";
    let category = "ALL";
    let sortBy = "volume"; 
    let showPlacebo = false;

    d3.csv("data/processed/offense_coverage.csv", d3.autoType).then(raw => {
      const hasPlacebo = raw.some(r => r.window_type === "placebo");
      const catOrder = ["FELONY", "MISDEMEANOR", "VIOLATION"];
      const cats = [...new Set(raw.map(r => String(r.law_category).toUpperCase()))]
        .sort((a, b) => (catOrder.indexOf(a) + 99) % 99 - (catOrder.indexOf(b) + 99) % 99);

      // ---- Controls ----
      const row1 = controls.append("div").attr("class", "om-row");
      const fallBtn = row1.append("button").attr("type", "button").attr("class", "active").text("Fall Back");
      const springBtn = row1.append("button").attr("type", "button").text("Spring Forward");
      const placeboBtn = hasPlacebo
        ? row1.append("button").attr("type", "button").style("margin-left", "auto").text("Show Non-DST Placebo")
        : null;

      const row2 = controls.append("div").attr("class", "om-row");
      row2.append("span").attr("class", "om-rowlabel").text("Type:");
      const catBtns = ["ALL", ...cats].map(c =>
        row2.append("button").attr("type", "button").datum(c).text(c === "ALL" ? "All" : titleCase(c)));
      row2.append("span").attr("class", "om-rowlabel").style("margin-left", "auto").text("Sort:");
      const sorts = [["volume", "Most frequent"], ["change", "% change"]];
      if (hasPlacebo) sorts.push(["excess", "Change vs. placebo"]);
      const sortBtns = sorts.map(([k, label]) =>
        row2.append("button").attr("type", "button").datum(k).text(label));

      const grid = container.append("div").attr("class", "om-grid");
      const tooltip = d3.select("body").append("div").attr("class", "tooltip").style("opacity", 0);

      // ---- Geometry of one cell ----
      const cw = 200, ch = 142;
      const m = { top: 16, right: 6, bottom: 36, left: 6 };
      const w = cw - m.left - m.right;
      const h = ch - m.top - m.bottom;

      const colorFor = k => {
        if (k === "p_before") return "#CBD5E1";
        if (k === "p_after") return "#94A3B8";
        const fall = season === "fall";
        return k === "before" ? (fall ? DAY_HEX : NIGHT_HEX) : (fall ? NIGHT_HEX : DAY_HEX);
      };
      const labelFor = k => (k === "before" || k === "p_before" ? "Before" : "After");

      function ci(b, a) {
        if (!(a > 0 && b > 0)) return null;
        const lr = Math.log(a / b), se = Math.sqrt(1 / a + 1 / b);
        return [(Math.exp(lr - 1.96 * se) - 1) * 100, (Math.exp(lr + 1.96 * se) - 1) * 100];
      }

      function compute() {
        const rows = raw.filter(r => r.season === season &&
          (category === "ALL" || String(r.law_category).toUpperCase() === category));
        const roll = d3.rollup(rows, v => d3.sum(v, d => d.crimes), r => r.window_type, r => r.offense, r => r.period);
        const dst = roll.get("dst") || new Map();
        const pla = roll.get("placebo") || new Map();

        const list = [...dst.keys()].map(name => {
          const b = dst.get(name).get("before") || 0;
          const a = dst.get(name).get("after") || 0;
          const pm = pla.get(name);
          const pb = pm ? pm.get("before") || 0 : null;
          const pa = pm ? pm.get("after") || 0 : null;
          const chg = b > 0 ? ((a - b) / b) * 100 : null;
          const pchg = pb ? ((pa - pb) / pb) * 100 : null;
          const range = ci(b, a);
          return {
            name, b, a, pb, pa, chg, pchg, range,
            excess: chg != null && pchg != null ? chg - pchg : null,
            noise: !range || (range[0] <= 0 && range[1] >= 0),
            small: Math.min(b, a) < SMALL_COUNT,
          };
        }).filter(d => d.b > 0);

        const top = list.sort((p, q) => (q.b + q.a) - (p.b + p.a)).slice(0, TOP_N);
        const key = { volume: d => d.b + d.a, change: d => d.chg ?? -Infinity, excess: d => d.excess ?? -Infinity }[sortBy];
        return top.sort((p, q) => key(q) - key(p));
      }

      function tipHtml(d) {
        let html = `<strong>${titleCase(d.name)}</strong><br/>` +
          `Before: ${d.b.toLocaleString()} \u00b7 After: ${d.a.toLocaleString()}<br/>` +
          `Change: ${fmtPct(d.chg)}`;
        if (d.range) html += ` (${fmtPct(d.range[0])} to ${fmtPct(d.range[1])}, counting noise only)`;
        if (d.small) html += `<br/><em>Small counts: treat with caution</em>`;
        if (d.pchg != null) {
          html += `<br/>Placebo: ${fmtPct(d.pchg)}`;
          if (d.excess != null) html += `<br/>Change vs. placebo: ${d.excess >= 0 ? "+" : ""}${d.excess.toFixed(1)} pts`;
        }
        return html;
      }

      function update() {
        fallBtn.classed("active", season === "fall");
        springBtn.classed("active", season === "spring");
        catBtns.forEach(b => b.classed("active", b.datum() === category));
        sortBtns.forEach(b => b.classed("active", b.datum() === sortBy));
        if (placeboBtn) {
          placeboBtn.classed("active", showPlacebo).attr("aria-pressed", showPlacebo)
            .text(showPlacebo ? "Hide Non-DST Placebo" : "Show Non-DST Placebo");
        }

        const data = compute();

        const cells = grid.selectAll("div.om-cell").data(data, d => d.name).join(enter => {
          const c = enter.append("div").attr("class", "om-cell");
          const head = c.append("div").attr("class", "om-head");
          head.append("span").attr("class", "om-name");
          head.append("span").attr("class", "om-change");
          c.append("div").attr("class", "om-sub");
          c.append("svg").attr("viewBox", `0 0 ${cw} ${ch}`)
            .append("g").attr("class", "plot").attr("transform", `translate(${m.left},${m.top})`);
          return c;
        }).order();

        cells
          .on("mousemove", (event, d) => tooltip.html(tipHtml(d)).style("opacity", 1)
            .style("left", `${event.pageX + 12}px`).style("top", `${event.pageY - 22}px`))
          .on("mouseleave", () => tooltip.style("opacity", 0));

        cells.select(".om-name").text(d => titleCase(d.name));
        cells.select(".om-change")
          .classed("noise", d => d.noise)
          .text(d => fmtPct(d.chg));
        cells.select(".om-sub").text(d => {
          if (showPlacebo && hasPlacebo) return d.pchg == null ? "no placebo data" : `placebo ${fmtPct(d.pchg)}`;
          return `${(d.b + d.a).toLocaleString()} complaints${d.small ? " \u00b7 small counts" : ""}`;
        });

        cells.each(function (d) {
          const plot = d3.select(this).select("g.plot");
          const withP = showPlacebo && hasPlacebo && d.pb != null;
          const keys = withP ? ["before", "after", "p_before", "p_after"] : ["before", "after"];
          const vals = { before: d.b, after: d.a, p_before: d.pb, p_after: d.pa };
          const xs = d3.scaleBand().domain(keys).range([0, w]).paddingInner(0.18).paddingOuter(0.08);
          const ys = d3.scaleLinear().domain([0, d3.max(keys, k => vals[k]) * 1.14 || 1]).range([h, 0]);
          const bw = xs.bandwidth();
          const items = keys.map(k => ({ k, v: vals[k] }));

          const cols = plot.selectAll("g.om-col").data(items, i => i.k).join(enter => {
            const g = enter.append("g").attr("class", "om-col");
            g.append("rect").attr("rx", 2).attr("x", i => xs(i.k)).attr("y", h).attr("height", 0);
            g.append("text").attr("class", "om-val").attr("text-anchor", "middle")
              .attr("x", i => xs(i.k) + bw / 2).attr("y", h - 4);
            g.append("text").attr("class", "om-lab").attr("text-anchor", "middle")
              .attr("x", i => xs(i.k) + bw / 2);
            return g;
          });

          cols.select("rect")
            .attr("fill", i => colorFor(i.k))
            .attr("stroke", i => (i.k.startsWith("p_") ? "#475569" : "none"))
            .attr("stroke-dasharray", i => (i.k.startsWith("p_") ? "3 2" : "none"))
            .transition().duration(450)
            .attr("x", i => xs(i.k)).attr("width", bw)
            .attr("y", i => ys(i.v)).attr("height", i => h - ys(i.v));
          cols.select("text.om-val").text(i => fmtVal(i.v))
            .transition().duration(450).attr("x", i => xs(i.k) + bw / 2).attr("y", i => ys(i.v) - 4);
          cols.select("text.om-lab").attr("y", h + 12).text(i => labelFor(i.k))
            .transition().duration(450).attr("x", i => xs(i.k) + bw / 2);

          const groups = withP
            ? [{ t: "clock change", a: "before", b: "after" }, { t: "placebo", a: "p_before", b: "p_after" }]
            : [];
          plot.selectAll("text.om-group").data(groups, g => g.t).join("text")
            .attr("class", "om-lab om-group").attr("text-anchor", "middle")
            .attr("x", g => (xs(g.a) + xs(g.b) + bw) / 2).attr("y", h + 25)
            .text(g => g.t);
        });
      }

      fallBtn.on("click", () => { season = "fall"; update(); });
      springBtn.on("click", () => { season = "spring"; update(); });
      catBtns.forEach(b => b.on("click", () => { category = b.datum(); update(); }));
      sortBtns.forEach(b => b.on("click", () => { sortBy = b.datum(); update(); }));
      if (placeboBtn) placeboBtn.on("click", () => { showPlacebo = !showPlacebo; update(); });
      update();
    }).catch(err => {
      console.error("Error loading offense data:", err);
      container.text("Unable to load offense data (expected data/processed/offense_coverage.csv).");
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();