// OSM data, ODbL. Regenerate from a saved Overpass response or fetch once manually.
const fs = require("node:fs");
const query =
  '[out:json][timeout:35];area(3610351626)->.city;(nwr["amenity"="parking"](area.city);nwr["place"~"suburb|neighbourhood|quarter|locality"](area.city);nwr["railway"="station"](area.city);nwr["shop"="mall"](area.city););out tags center;';
async function main() {
  const raw = process.argv[2]
    ? JSON.parse(fs.readFileSync(process.argv[2]))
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
  const points = raw.elements
    .map((x) => ({
      id: x.type[0] + x.id,
      lat: (x.center || x).lat,
      lng: (x.center || x).lon,
      t: x.tags,
      name: (x.tags["name:en"] || x.tags.name || "").trim(),
    }))
    .filter((x) => x.lat && x.lng);
  const places = points.filter((x) => x.t.amenity !== "parking" && x.name);
  const areas = places.filter((x) => x.t.place);
  const spots = [];
  for (const x of points.filter((x) => x.t.amenity === "parking")) {
    const t = x.t;
    if (
      ![undefined, "yes", "permissive", "customers"].includes(t.access) ||
      /rickshaw|unofficial/i.test(x.name) ||
      t.motor_vehicle === "no"
    )
      continue;
    const d = (p) => Math.hypot(x.lat - p.lat, (x.lng - p.lng) * 0.95);
    const area = areas.sort((a, b) => d(a) - d(b))[0].name;
    const type = (t.parking || "parking").replaceAll("_", " ");
    const name =
      x.name && !/^(P[12]|parking)$/i.test(x.name)
        ? x.name
        : area +
          " · " +
          (type === "parking" ? "Parking" : type) +
          (x.name.startsWith("P") && x.name.length === 2 ? " " + x.name : "");
    spots.push({
      id: x.id,
      name,
      area,
      lat: x.lat,
      lng: x.lng,
      type,
      fee: t.fee || "unknown",
      access: t.access || "unknown",
      capacity: /^\d+$/.test(t.capacity) ? +t.capacity : null,
    });
  }
  if (spots.length < 100 || raw.remark) throw Error("Incomplete extract");
  fs.writeFileSync("pune-spots.json", JSON.stringify(spots, null, 2) + "\n");
  fs.writeFileSync(
    "pune-places.json",
    JSON.stringify(
      {
        source: raw.osm3s,
        places: places.map(({ name, lat, lng }) => ({ name, lat, lng })),
      },
      null,
      2,
    ) + "\n",
  );
  console.log(spots.length, places.length, raw.osm3s.timestamp_osm_base);
}
main();
