// Run manually with two Overpass JSON exports. Never infer a parking lane from a road alone.
// area(3610351626)->.city; (nwr["amenity"~"^parking"](area.city);nwr["parking"](area.city);nwr[~"^parking:"~"."](area.city););out geom;
// Second export is the road query from import-curbs.cjs, including node IDs.
const fs = require("node:fs");
const read = (i) => JSON.parse(fs.readFileSync(process.argv[i]));
const data = read(2),
  roads = read(3);
if (data.remark || roads.remark || roads.elements.length < 10000)
  throw Error("Incomplete source");
const references = new Map();
for (const w of roads.elements)
  for (const id of w.nodes) references.set(id, 1 + (references.get(id) || 0));
const result = [];
const names = {
  10250102956: "ITI Road · Aundh",
  10250106555: "Near Sanewadi Lane 1",
  278365226: "Near Grevillea Road · west",
  280809750: "Near Grevillea Road · east",
  1119838966: "Mahadji Shinde Marg · north",
  1119838967: "Mahadji Shinde Marg · south",
  1134280797: "Service road · Bavdhan",
  1148133772: "Gokhale Path · Deccan",
  1329298447: "Near Janta Road",
  1550968004: "Laxminagar Road",
  1550980262: "Janata Vasahat Road",
  206225456: "Near Mahadev Ghorpade Path",
};
const dist = (a, b) =>
  Math.hypot((a[0] - b[0]) * 111200, (a[1] - b[1]) * 105500);
function trim(line, m) {
  while (line.length > 1) {
    const [a, b] = line,
      d = dist(a, b);
    if (d > m) {
      line[0] = a.map((x, i) => x + ((b[i] - x) * m) / d);
      break;
    }
    line.shift();
    m -= d;
  }
}
for (const x of data.elements) {
  const t = x.tags;
  if (
    (t.access && !["yes", "permissive"].includes(t.access)) ||
    t["operator:type"] === "private" ||
    t.motor_vehicle === "no"
  )
    continue;
  const id = x.type[0] + x.id;
  const line = x.geometry?.map((p) => [p.lat, p.lon]);
  if (t.amenity === "parking" && ["street_side", "lane"].includes(t.parking)) {
    // Separate reviewed P1/P2 inventory. One node belongs to an existing polygon.
    if (
      /^P[12]$/.test(t.name) ||
      x.id === 2207888176 ||
      (t["capacity:disabled"] && t["capacity:disabled"] === t.capacity)
    )
      continue;
    const a = x.bounds;
    const name =
      names[x.id] ||
      t.name ||
      (x.type === "node" &&
      x.lon > 73.806 &&
      x.lon < 73.809 &&
      x.lat > 18.5532 &&
      x.lat < 18.5535
        ? "Shankarao Gaikwad Path · Aundh"
        : null);
    if (!name) throw Error("Review place " + id);
    result.push({
      id,
      name,
      kind: line ? "bay" : "point",
      lat: x.lat || (a.minlat + a.maxlat) / 2,
      lng: x.lon || (a.minlon + a.maxlon) / 2,
      geometry: line || [[x.lat, x.lon]],
      fee: t.fee,
      capacity: t.capacity,
      access: t.access,
    });
  }
  if (!t.highway || !line) continue;
  for (const side of ["left", "right"]) {
    const parking = t["parking:" + side] || t["parking:both"];
    if (
      !["street_side", "lane"].includes(parking) ||
      t["parking:" + side + ":restriction"] ||
      t["parking:both:restriction"]
    )
      continue;
    // Break at road junctions and inset the rendering at each end. The gap is illustrative.
    let start = 0;
    for (let i = 1; i < line.length; i++) {
      if (i < line.length - 1 && references.get(x.nodes[i]) < 2) continue;
      const part = line.slice(start, i + 1),
        key = id + "_" + x.nodes[start] + "_" + x.nodes[i] + "_" + side;
      start = i;
      trim(part, 10);
      part.reverse();
      trim(part, 10);
      part.reverse();
      if (part.length < 2 || dist(part[0], part.at(-1)) < 10) continue;
      const [a, b] = [part[0], part.at(-1)];
      const heading = [
        "North",
        "Northeast",
        "East",
        "Southeast",
        "South",
        "Southwest",
        "West",
        "Northwest",
      ][
        (Math.round(
          (Math.atan2((b[1] - a[1]) * 0.95, b[0] - a[0]) * 4) / Math.PI,
        ) +
          8 +
          (side === "right" ? 2 : 6)) %
          8
      ];
      const centre = part.map((p) => [...p]);
      trim(
        centre,
        part.slice(1).reduce((s, p, j) => s + dist(p, part[j]), 0) / 2,
      );
      const [lat, lng] = centre[0];
      result.push({
        id: key,
        name: (names[x.id] || t.name) + " · " + heading.toLowerCase() + " curb",
        kind: "lane",
        side,
        lat,
        lng,
        geometry: part,
      });
    }
  }
}
if (!result.length || new Set(result.map((p) => p.id)).size !== result.length)
  throw Error("Check directory");
const body =
  "// OpenStreetMap contributors, ODbL · " +
  data.osm3s.timestamp_osm_base +
  "\n(()=>{const rows=" +
  JSON.stringify(result, null, 2) +
  '; if(typeof module==="undefined")window.mappedParking=rows;else module.exports=rows})()\n';
fs.writeFileSync("mapped-parking.js", body);
console.log("Sections", result.length);
