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
const lifecycle = require("./lifecycle.cjs");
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
    if (
      !["reserved", "walkin"].includes(f.mode) ||
      (f.prefix !== undefined &&
        (typeof f.prefix !== "string" ||
          !/^[A-Za-z0-9 -]{0,8}$/.test(f.prefix)))
    )
      return false;
    if (![f.w, f.h].every((x) => Number.isInteger(x) && x >= 120 && x <= 20000))
      return false;
    if (!laneFits(ensureLane(f), f.lane)) return false;
    const nums = new Set();
    for (const b of f.bays) {
      if (
        (b.charger != null &&
          (typeof b.charger.connector !== "string" ||
            !/^[a-zA-Z0-9 +.()_-]{1,30}$/.test(b.charger.connector) ||
            !Number.isFinite(b.charger.kw) ||
            b.charger.kw <= 0 ||
            b.charger.kw > 1000)) ||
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
function mutate(db, body, actor, send, commit) {
  if (!body || !body.data || typeof body.data !== "object") return send(400);
  const { i, op, data } = body;
  if (!Number.isInteger(i) || !db[i]) return send(400);
  const g = structuredClone(db[i]),
    now = Date.now();
  lifecycle.initialize(g, now);
  let result = {};
  if (op === "publish") {
    if (!lifecycle.authorize(actor, i, ["owner"])) return send(403);
    if (g.rev !== data.rev) return send(409);
    const prior = g.floors;
    g.floors = structuredClone(data.floors);
    if (
      !Array.isArray(g.floors) ||
      g.floors.some((f) => !Array.isArray(f.bays))
    )
      return send(400);
    if (g.floors.filter((f) => f.mode === "reserved").length > 2)
      return send(400);
    if (
      g.floorEvents.some((e, n) => e?.walkIns && g.floors[n]?.mode !== "walkin")
    )
      return send(409);
    for (const f of g.floors) {
      f.mode ??= "walkin";
      if (f.mode === "reserved")
        for (const b of f.bays) if (b.mode === "Walk-in") b.mode = "Reservable";
    }
    g.price = data.price;
    if (!lifecycle.config(g, data) || !validate(g)) return send(400);
    for (const t of g.bookings) {
      if (lifecycle.settled(t)) continue;
      const b = g.floors[t.floor]?.bays.find((b) => b.id === t.id);
      if (
        !b ||
        g.floors[t.floor].mode !== "reserved" ||
        g.floors[t.floor].prefix !== prior[t.floor].prefix ||
        JSON.stringify(b) !==
          JSON.stringify(prior[t.floor].bays.find((b) => b.id === t.id))
      )
        return send(409);
    }
    g.floorEvents = g.floors.map((f, k) => g.floorEvents[k] || {});
    g.rev++;
  } else if (op === "book") {
    if (actor?.role !== "driver" || !actor.uid) return send(403);
    if (!lifecycle.validVehicle(data)) return send(400);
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
        return existing.uid === actor.uid &&
          existing.id === id &&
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
      a < now - 30000 ||
      a > now + 366 * 86400000 ||
      ((end - a) % 3600000 !== 0 &&
        !(
          Math.abs(a - now) <= 30000 &&
          lifecycle.lastMinute(g, now).some((t) => t.id === id && t.end === end)
        )) ||
      end <= a ||
      end - a > 21600000
    )
      return send(400);
    const b = g.floors[floor]?.bays.find((b) => b.id === id);
    if (
      !b ||
      g.rev !== data.rev ||
      b.mode === "Walk-in" ||
      !lifecycle.capacityOK(g, floor, a, end, id, now) ||
      !freeBay(
        b,
        g.bookings.filter((t) => !lifecycle.settled(t)),
        a,
        end,
      )
    )
      return send(409);
    result = {
      i,
      id,
      a,
      end,
      floor,
      num: b.num,
      ...lifecycle.createTicket(g, data, now),
      uid: actor.uid,
      vehicleType: data.vehicleType,
      prefix: g.floors[floor].prefix,
      charger: b.charger,
      kind: b.kind,
      price: Math.round((g.bookingRate * (end - a)) / 36000) / 100,
      key: crypto.randomUUID(),
      attempt,
    };
    g.bookings.push(result);
  } else if (op === "recover") {
    if (actor?.role !== "driver" || !actor.uid) return send(403);
    const t = g.bookings.find(
      (t) => t.uid === actor.uid && t.attempt && t.attempt === data.attempt,
    );
    return t ? send(200, JSON.stringify(t)) : send(404);
  } else {
    const [code, payload] = lifecycle.action(g, op, data, actor, now, i);
    if (code) return send(code, JSON.stringify(payload ?? {}));
    result = payload;
  }
  const updated = db.slice();
  updated[i] = g;
  return commit(updated, result, i, g);
}
module.exports = (req, send, actor) => {
  require("./listing.cjs").appendLots(
    db,
    require("./services.cjs").approvedLocal(),
  );
  const view = () => {
    if (lifecycle.refresh(db)) {
      fs.writeFileSync(file + ".tmp", JSON.stringify(db));
      fs.renameSync(file + ".tmp", file);
    }
    send(200, JSON.stringify(lifecycle.snapshot(db, actor)));
  };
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
        actor,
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
