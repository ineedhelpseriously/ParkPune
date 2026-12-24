const { seed } = require("./model.js");
function appendLots(db, approved) {
  for (const site of approved.slice().sort((a, b) => a.i - b.i)) {
    if (site.i < 3 || site.i > db.length) continue;
    if (!db[site.i]) {
      const g = seed(site.i),
        hours = String(site.hours).match(/\d+(?=:)/g);
      const count = Math.min(200, Math.max(1, Math.ceil(site.bays)));
      g.floors = Array.from({ length: site.floors }, (_, f) => {
        const half = Math.ceil(count / 2);
        return {
          mode: site.reservedFloors?.includes(f) ? "reserved" : "walkin",
          w: Math.max(680, 80 + 60 * half),
          h: 420,
          lane: { pos: 180, reverse: false },
          bays: Array.from({ length: count }, (_, j) => ({
            id: "lot-" + site.i + "-" + f + "-" + j,
            num: j + 1,
            kind: "Car",
            mode: "Reservable",
            x: 40 + (j % half) * 60,
            y: j < half ? 50 : 290,
            turn: false,
          })),
        };
      });
      Object.assign(g, {
        price: site.price,
        quota: site.quota,
        graceMinutes: 15,
        overstayRate: site.overstay,
        opens: Number(hours?.[0] || 0),
        closes: Number(hours?.[1] || 24),
      });
      db.push(g);
    }
    db[site.i].site = {
      name: String(site.name).replace(/[<>&"']/g, ""),
      lat: site.lat,
      lng: site.lng,
      road: site.road,
    };
  }
  return db;
}
module.exports = { appendLots };
