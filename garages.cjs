const fs = require("node:fs"),
  crypto = require("node:crypto");
const {
  seed,
  laneFits,
  ensureLane,
  fits,
  kinds,
  modes,
  freeBay,
  locationsData,
} = require("./model.js");
const file = "garages.local.json";
const db = fs.existsSync(file)
  ? JSON.parse(fs.readFileSync(file))
  : locationsData.map((_, i) => seed(i));
function validate(g) {
  if (
    !Number.isInteger(g.price) ||
    g.price < 0 ||
    g.price > 10000 ||
    !g.floors.length
  )
    return false;
  const ids = new Set();
  for (const f of g.floors) {
    if (![f.w, f.h].every((x) => Number.isInteger(x) && x >= 120 && x <= 20000))
      return false;
    if (!laneFits(ensureLane(f), f.lane)) return false;
    const nums = new Set();
    for (const b of f.bays) {
      if (
        !kinds.includes(b.kind) ||
        !modes.includes(b.mode) ||
        typeof b.turn !== "boolean" ||
        ![b.num, b.x, b.y].every(Number.isSafeInteger) ||
        b.num < 1 ||
        typeof b.id !== "string" ||
        !/^[-a-z0-9]{1,60}$/.test(b.id) ||
        ids.has(b.id) ||
        nums.has(b.num) ||
        !fits(b, f)
      )
        return false;
      ids.add(b.id);
      nums.add(b.num);
    }
  }
  return true;
}
function mutate(db, body, owner, send, commit) {
  if (!body || !body.data || typeof body.data !== "object") return send(400);
  const { i, op, data } = body;
  if (!Number.isInteger(i) || !db[i]) return send(400);
  const g = structuredClone(db[i]),
    now = Date.now();
  g.bookings = g.bookings.filter((b) => b.end > now);
  let result = {};
  if (op === "publish") {
    if (!owner) return send(403);
    if (g.rev !== data.rev) return send(409);
    g.floors = data.floors;
    if (
      !Array.isArray(g.floors) ||
      g.floors.some((f) => !Array.isArray(f.bays))
    )
      return send(400);
    g.price = data.price;
    if (!validate(g)) return send(400);
    for (const t of g.bookings) {
      const b = g.floors[t.floor]?.bays.find((b) => b.id === t.id);
      if (
        !b ||
        JSON.stringify(b) !==
          JSON.stringify(db[i].floors[t.floor].bays.find((b) => b.id === t.id))
      )
        return send(409);
    }
    g.rev++;
  } else if (op === "book") {
    const { id, a, end, floor, attempt } = data;
    if (attempt !== undefined) {
      if (
        typeof attempt !== "string" ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
          attempt,
        )
      )
        return send(400);
      const existing = g.bookings.find((t) => t.attempt === attempt);
      if (existing)
        return existing.id === id &&
          existing.floor === floor &&
          existing.a === a &&
          existing.end === end
          ? send(200, JSON.stringify(existing))
          : send(409);
    }
    if (
      !Number.isInteger(floor) ||
      !Number.isSafeInteger(a) ||
      !Number.isSafeInteger(end) ||
      a < now ||
      a > now + 366 * 86400000 ||
      (end - a) % 3600000 !== 0 ||
      end <= a ||
      end - a > 21600000
    )
      return send(400);
    const b = g.floors[floor]?.bays.find((b) => b.id === id);
    if (
      !b ||
      g.rev !== data.rev ||
      b.mode === "Walk-in" ||
      !freeBay(b, g.bookings, a, end)
    )
      return send(409);
    result = {
      i,
      id,
      a,
      end,
      floor,
      num: b.num,
      price: (g.price * (end - a)) / 3600000,
      key: crypto.randomUUID(),
      attempt,
    };
    g.bookings.push(result);
  } else if (op === "recover") {
    const t = g.bookings.find((t) => t.attempt && t.attempt === data.attempt);
    return t ? send(200, JSON.stringify(t)) : send(404);
  } else if (op === "cancel")
    g.bookings = g.bookings.filter((t) => t.key !== data.key);
  else return send(400);
  const updated = db.slice();
  updated[i] = g;
  return commit(updated, result, i, g);
}
module.exports = (req, send) => {
  const view = () =>
    send(
      200,
      JSON.stringify(
        db.map((g) => ({
          ...g,
          bookings: g.bookings.map(({ id, a, end }) => ({ id, a, end })),
        })),
      ),
    );
  if (req.method === "GET") return view();
  if (
    req.method !== "POST" ||
    req.headers["content-type"] !== "application/json" ||
    !(+req.headers["content-length"] <= 2000000)
  )
    return send(400);
  let buf = "";
  req.on("data", (s) => (buf += s));
  req.on("end", () => {
    try {
      return mutate(
        db,
        JSON.parse(buf),
        req.socket.localAddress === "127.0.0.1",
        send,
        (updated, result, i, g) => {
          fs.writeFileSync(file + ".tmp", JSON.stringify(updated));
          fs.renameSync(file + ".tmp", file);
          db[i] = g;
          send(200, JSON.stringify(result));
        },
      );
    } catch {
      send(400);
    }
  });
};
module.exports.mutate = mutate;
