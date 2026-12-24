// Shared by the map, the community API and the road-colour study.
(function () {
  const node = typeof module !== "undefined";
  const data = node ? require("./parking-rules.js") : window.parkingRules;
  const roads = node ? require("./roads.js") : roadData;
  const rules = new Map();
  for (const p of data.sections.filter((x) => x.rule)) {
    // These are mapped polygons, not surveyed signs. Left/right is relative to northbound travel.
    const side = p.name.startsWith("Samartha Path")
      ? p.rule === "P1"
        ? "L"
        : "R"
      : null;
    rules.set(p.id, {
      sectionId: p.id,
      side,
      direction: side ? "northbound" : null,
      label: p.rule,
      allowedOn: p.rule === "P1" ? "odd" : "even",
      hours: null,
      sourceUrl: "https://www.openstreetmap.org/way/" + p.id.slice(1),
      mappedOn: "2026-12-23",
      verifiedOn: null,
      verifiedBy: null,
    });
  }
  function allowedSide(id, date = Date.now()) {
    const day =
      typeof date === "string" && date.length === 10
        ? date
        : Number.isFinite(+new Date(date))
          ? data.today(+new Date(date))
          : "";
    const rule = rules.get(id),
      parity = data.rule(day);
    if (!rule || !parity)
      return {
        left: null,
        right: null,
        allowed: null,
        note: "Check signboards. Side rule unknown.",
      };
    const allowed = rule.label === parity;
    const where = rule.side
      ? (rule.side === "L" ? "left" : "right") + " facing north"
      : "this marked area";
    const note =
      (allowed ? "Mapped for " + where : "No parking on " + where) +
      " · " +
      rule.label +
      " (" +
      rule.allowedOn +
      " dates). Check signboards and hours.";
    return {
      left: rule.side === "L" ? allowed : null,
      right: rule.side === "R" ? allowed : null,
      allowed,
      note,
      ...rule,
    };
  }

  // Use cumulative length, preserving internal vertices and interpolating at the cuts.
  function split(line, code) {
    const lengths = [0];
    for (let i = 1; i < line.length; i++) {
      const [a, b] = line[i - 1],
        [x, y] = line[i];
      lengths.push(
        lengths[i - 1] + 111200 * Math.hypot(a - x, (b - y) * 0.948),
      );
    }
    const step = lengths.at(-1) / 16;
    function at(d) {
      const i = lengths.findIndex((x) => x >= d);
      if (!i) return line[0];
      if (i < 0) return line.at(-1);
      const t = (d - lengths[i - 1]) / (lengths[i] - lengths[i - 1]);
      return line[i - 1].map((x, j) => x + t * (line[i][j] - x));
    }
    const result = [];
    for (let i = 0; i < 16; i++) {
      const a = step * i,
        b = step * (i + 1);
      const geometry = [
        at(a),
        ...line.filter((_, j) => lengths[j] > a && lengths[j] < b),
        at(b),
      ];
      const [lat, lng] = at((a + b) / 2);
      for (const side of ["left", "right"]) {
        const direction = code === "fc" ? "north" : "south";
        // Preserve the original id on each first half. Old midpoint observations lie on the cut.
        const id =
          code +
          "-" +
          side[0].toUpperCase() +
          "-" +
          Math.floor(i / 2) +
          (i % 2 ? "b" : "");
        const name =
          code.toUpperCase() +
          " Road · " +
          (i + 1) +
          " · " +
          side +
          " facing " +
          direction;
        result.push({
          id,
          side,
          geometry,
          lat,
          lng,
          kind: "lane",
          pilot: true,
          name,
        });
      }
    }
    return result;
  }
  const list = [
    ...data.sections,
    ...split(roads.fc, "fc"),
    ...split(roads.jm, "jm"),
  ];
  const index = new Map(list.map((p) => [p.id, p]));
  const lookup = (id) => index.get(id);
  if (node) module.exports = { allowedSide, list, lookup, rules };
  else
    Object.assign(window, {
      allowedSide,
      segmentLookup: lookup,
      segmentList: list,
    });
})();
