// © OpenStreetMap contributors, ODbL. Run manually, never per map view.
const fs = require("node:fs");
const queries = [
  'way["highway"~"^(primary|secondary|tertiary|residential|unclassified|living_street)$"]["access"!~"private|no"](area.city);out geom;',
  '(nwr["amenity"~"^(restaurant|cafe|hospital|college|cinema|marketplace|university|school|bank)$"](area.city);nwr["office"](area.city);nwr["shop"~"^(mall|supermarket)$"](area.city);nwr["railway"="station"](area.city););out tags center;',
];
async function read(i) {
  const path = process.argv[i + 2];
  const query = "[out:json][timeout:35];area(3610351626)->.city;" + queries[i];
  const raw = path
    ? JSON.parse(fs.readFileSync(path))
    : await (
        await fetch(
          "https://overpass-api.de/api/interpreter?data=" +
            encodeURIComponent(query),
          {
            headers: {
              "User-Agent":
                "ParkPunePrototype/1.0 (https://github.com/ineedhelpseriously/ParkPune)",
            },
          },
        )
      ).json();
  if (raw.remark || raw.elements.length < (i ? 500 : 10000))
    throw Error("Incomplete Overpass result");
  return raw;
}
const dist = (p, q) =>
  Math.hypot((p.lat - q.lat) * 111200, (p.lon - q.lon) * 105500);
const cell = (x, y) => x * 100000 + y;
async function generate() {
  const ways = await read(0),
    poi = await read(1),
    grid = new Map(),
    rows = [];
  for (const o of poi.elements) {
    const p = o.center || o,
      k = cell(Math.floor(p.lat * 300), Math.floor(p.lon * 300));
    if (!grid.has(k)) grid.set(k, []);
    grid
      .get(k)
      .push({
        ...p,
        type: o.tags.office
          ? "office"
          : o.tags.amenity || o.tags.shop || "station",
      });
  }
  for (const w of ways.elements) {
    const t = w.tags;
    if (
      [t.bridge, t.tunnel, t.covered].some((x) => x && x !== "no") ||
      t.junction ||
      t.area === "yes" ||
      ["private", "no", "customers", "residents", "permit"].includes(
        t.motor_vehicle || t.vehicle || t.access,
      ) ||
      t.construction
    )
      continue;
    const kind = [
      "primary",
      "secondary",
      "tertiary",
      "unclassified",
      "residential",
      "living_street",
    ].indexOf(t.highway);
    const name = t["name:en"] || t.name || "";
    const restrict = ["left", "right"].map((s) =>
      /^(no|no_parking|no_stopping|separate|prohibited)$/.test(
        t["parking:" + s] ||
          t["parking:both"] ||
          t["parking:" + s + ":restriction"] ||
          t["parking:both:restriction"] ||
          "",
      )
        ? 1
        : 0,
    );
    let n = 0,
      path = [w.geometry[0]],
      length = 0;
    function save() {
      if (length < 18) return;
      const a = path[0],
        b = path.at(-1),
        mid = { lat: (a.lat + b.lat) / 2, lon: (a.lon + b.lon) / 2 };
      const scores = [0, 0, 0];
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          for (const p of grid.get(
            cell(Math.floor(mid.lat * 300) + i, Math.floor(mid.lon * 300) + j),
          ) || []) {
            const d = dist(mid, p);
            if (d > 275) continue;
            const type = ["restaurant", "cafe", "cinema", "mall"].includes(
              p.type,
            )
              ? 1
              : ["hospital", "station", "supermarket", "marketplace"].includes(
                    p.type,
                  )
                ? 2
                : 0;
            scores[type] +=
              (1 - d / 300) *
              (p.type === "cafe" || p.type === "restaurant" ? 1 : 2);
          }
        }
      const coords = path.flatMap((p) => [
        Math.round((p.lat - 18) * 1e5),
        Math.round((p.lon - 73) * 1e5),
      ]);
      rows.push([
        w.id.toString(36) + "_" + n++,
        name,
        kind,
        restrict[0] + 2 * restrict[1],
        ...scores.map((v) => Math.min(99, Math.round(v * 2))),
        coords,
      ]);
    }
    for (const p of w.geometry.slice(1)) {
      let q = path.at(-1),
        d = dist(p, q);
      while (length + d > 175) {
        const u = (155 - length) / d;
        if (u > 0) {
          const r = {
            lat: q.lat + u * (p.lat - q.lat),
            lon: q.lon + u * (p.lon - q.lon),
          };
          path.push(r);
          length = 155;
          q = r;
        }
        save();
        path = [q];
        length = 0;
        d = dist(p, q);
      }
      path.push(p);
      length += d;
    }
    save();
  }
  console.log(rows.length, rows.filter((r) => r[4] + r[5] + r[6]).length);
  fs.writeFileSync(
    "street-network.json",
    JSON.stringify({
      date: ways.osm3s.timestamp_osm_base,
      source: ways.osm3s.copyright,
      rows,
    }),
  );
}
generate();
