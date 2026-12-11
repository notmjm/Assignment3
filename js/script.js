
const margin = { top: 44, right: 28, bottom: 44, left: 60 };
const width = 640 - margin.left - margin.right;
const height = 350 - margin.top - margin.bottom;

const svg = d3.select("#vis")
  .append("svg")
  .attr("viewBox", `0 0 ${width + margin.left + margin.right} ${height + margin.top + margin.bottom}`)
  .append("g")
  .attr("transform", `translate(${margin.left},${margin.top})`);

const daylightColor = "#D6A34B";
const standardColor = "#3e4f6b";
const placeboColor = "#94A3B8";

let selectedSeason = "fall";
let showPlacebo = false;

Promise.all([
  d3.csv("data/processed/transition_coverage.csv", d3.autoType),
  d3.csv("data/processed/placebo_coverage.csv", d3.autoType),
])
  .then(([data, placeboRaw]) => {

    const years = [2021, 2022, 2023, 2024, 2025];

    const x = d3.scaleBand()
      .domain(years)
      .range([0, width])
      .padding(0.22);

    const xSubgroup = d3.scaleBand()
      .domain(["before", "after"])
      .range([0, x.bandwidth()])
      .padding(0.08);

    const y = d3.scaleLinear()
      .domain([0, 50000])
      .range([height, 0]);

    svg.append("g")
      .attr("class", "gridlines")
      .call(
        d3.axisLeft(y)
          .ticks(5)
          .tickSize(-width)
          .tickFormat("")
      );

    svg.append("g")
      .attr("class", "axis")
      .attr("transform", `translate(0,${height})`)
      .call(d3.axisBottom(x));

    svg.append("g")
      .attr("class", "axis")
      .call(
        d3.axisLeft(y)
          .ticks(5)
          .tickFormat(d3.format("~s"))
      );

    svg.append("text")
      .attr("class", "axis-label")
      .attr("x", width / 2)
      .attr("y", height + 36)
      .attr("text-anchor", "middle")
      .text("Year");

    svg.append("text")
      .attr("class", "axis-label")
      .attr("transform", "rotate(-90)")
      .attr("x", -height / 2)
      .attr("y", -45)
      .attr("text-anchor", "middle")
      .text("Reported Crimes");

    const tooltip = d3.select("body")
      .append("div")
      .attr("class", "tooltip")
      .style("opacity", 0);

    function getColor(key) {
      if (key === "p_before") return "#CBD5E1";
      if (key === "p_after") return placeboColor;
      if (selectedSeason === "fall") {
        return key === "before"
          ? daylightColor
          : standardColor;
      }

      return key === "before"
        ? standardColor
        : daylightColor;
    }

    function update() {

      const isFall = selectedSeason === "fall";

      const filtered = data
        .filter(d => d.season === selectedSeason)
        .map(d => ({ ...d, groupKey: d.period, kind: "dst" }));

      const placeboFiltered = showPlacebo
        ? placeboRaw
            .filter(d => d.season === selectedSeason && d.window_type === "placebo")
            .map(d => ({ ...d, groupKey: `p_${d.period}`, kind: "placebo" }))
        : [];

      const activeBars = [...filtered, ...placeboFiltered];

      xSubgroup.domain(
        showPlacebo
          ? ["before", "after", "p_before", "p_after"]
          : ["before", "after"]
      );

      const yearlyData = years.map(year => {

        const before = filtered.find(
          d => d.year === year && d.period === "before"
        ).crimes;

        const after = filtered.find(
          d => d.year === year && d.period === "after"
        ).crimes;

        const pBeforeRow = placeboFiltered.find(
          d => d.year === year && d.period === "before"
        );
        const pAfterRow = placeboFiltered.find(
          d => d.year === year && d.period === "after"
        );

        return {
          year: year,
          before: before,
          after: after,
          change: ((after - before) / before) * 100,
          pBefore: pBeforeRow ? pBeforeRow.crimes : null,
          pAfter: pAfterRow ? pAfterRow.crimes : null,
          pChange: pBeforeRow && pAfterRow
            ? ((pAfterRow.crimes - pBeforeRow.crimes) / pBeforeRow.crimes) * 100
            : null,
        };
      });

      svg.selectAll(".bar")
        .data(activeBars, d => `${d.year}-${d.groupKey}`)
        .join("rect")
        .attr("class", "bar")
        .attr("rx", 2)
        .on("mouseover", function(event, d) {

          d3.select(this).attr("opacity", 0.8);

          const period = d.period === "before"
            ? "Before"
            : "After";

          const transition = d.kind === "placebo"
            ? (isFall ? "fall placebo (mid-Sept)" : "spring placebo (late Apr)")
            : (isFall ? "falling back" : "springing forward");

          tooltip
            .style("opacity", 1)
            .text(
              `${d.year} | ${period} ${transition} | ` +
              `Crimes: ${d.crimes.toLocaleString()}`
            );
        })
        .on("mousemove", event => {
          tooltip
            .style("left", `${event.pageX + 12}px`)
            .style("top", `${event.pageY - 20}px`);
        })
        .on("mouseout", function() {
          d3.select(this).attr("opacity", 1);
          tooltip.style("opacity", 0);
        })
        .transition()
        .duration(450)
        .attr("x", d => x(d.year) + xSubgroup(d.groupKey))
        .attr("width", xSubgroup.bandwidth())
        .attr("y", d => y(d.crimes))
        .attr("height", d => height - y(d.crimes))
        .attr("fill", d => getColor(d.groupKey))
        .attr("stroke", d => (d.kind === "placebo" ? "#475569" : "none"))
        .attr("stroke-dasharray", d => (d.kind === "placebo" ? "3 2" : "none"));

      svg.selectAll(".percentage")
        .data(yearlyData, d => d.year)
        .join("text")
        .attr("class", "percentage")
        .attr("x", d => showPlacebo ? x(d.year) + x.bandwidth() * 0.25 : x(d.year) + x.bandwidth() / 2)
        .attr("text-anchor", "middle")
        .text(d => `${d3.format("+.1f")(d.change)}%`)
        .transition()
        .duration(450)
        .attr("y", d => y(Math.max(d.before, d.after)) - 10);

      svg.selectAll(".placebo-percentage")
        .data(showPlacebo ? yearlyData : [], d => d.year)
        .join("text")
        .attr("class", "placebo-percentage")
        .attr("x", d => x(d.year) + x.bandwidth() * 0.76)
        .attr("text-anchor", "middle")
        .style("font-size", "10.5px")
        .style("font-style", "italic")
        .style("fill", "#64748B")
        .text(d => `${d3.format("+.1f")(d.pChange)}%`)
        .transition()
        .duration(450)
        .attr("y", d => y(Math.max(d.pBefore, d.pAfter)) - 10);

      d3.select("#season-description")
        .text(isFall
          ? "Clocks move back one hour, resulting in earlier sunsets."
          : "Clocks move forward one hour, resulting in later sunsets."
        );

      d3.select("#before-color")
        .style("background-color", getColor("before"));

      d3.select("#after-color")
        .style("background-color", getColor("after"));

      d3.select("#before-label")
        .text(isFall
          ? "Before falling back"
          : "Before springing forward"
        );

      d3.select("#after-label")
        .text(isFall
          ? "After falling back"
          : "After springing forward"
        );

      d3.select("#before-description")
        .text(isFall
          ? "Later sunsets · Daylight saving time"
          : "Earlier sunsets · Standard time"
        );

      d3.select("#after-description")
        .text(isFall
          ? "Earlier sunsets · Standard time"
          : "Later sunsets · Daylight saving time"
        );

      d3.select("#spring")
        .classed("active", selectedSeason === "spring")
        .attr("aria-pressed", selectedSeason === "spring");

      d3.select("#fall")
        .classed("active", selectedSeason === "fall")
        .attr("aria-pressed", selectedSeason === "fall");

      d3.select("#placebo-toggle")
        .classed("active", showPlacebo)
        .attr("aria-pressed", showPlacebo)
        .text(showPlacebo ? "Hide Non-DST Placebo" : "Show Non-DST Placebo");
    }

    d3.select("#spring").on("click", () => {
      selectedSeason = "spring";
      update();
    });

    d3.select("#fall").on("click", () => {
      selectedSeason = "fall";
      update();
    });

    d3.select("#placebo-toggle").on("click", () => {
      showPlacebo = !showPlacebo;
      update();
    });

    update();
  })
  .catch(error => {
    console.error("Error loading crime data:", error);
    d3.select("#vis").text("Unable to load crime data.");
  });
