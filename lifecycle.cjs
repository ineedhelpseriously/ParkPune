const crypto = require("node:crypto");
const vehicles = ["MH12DE0001", "MH12EV0002", "MH14BK0003", "MH12SUV004"];
const settled = (t) =>
  ["completed", "cancelled", "no-show", "refunded"].includes(t.state);
const parking = (b) => !["Wall", "Pillar", "Entry", "Exit"].includes(b.kind);
const round = (n) => Math.round(n * 100) / 100;
const fee = (t, now) =>
  round(
    (Math.ceil(Math.max(0, now - t.end) / 900000) * (t.overstayRate ?? 30)) / 4,
  );

function initialize(g, now = Date.now()) {
  g.quota ??= 35;
  g.premiumPercent ??= 15;
  g.graceMinutes ??= 15;
  g.overstayRate ??= 30;
  g.opens ??= 0;
  g.closes ??= 24;
  g.bookingRate = Math.round((g.price * (100 + g.premiumPercent)) / 100);
  g.floorEvents ??= [];
  for (const t of g.bookings) {
    t.state ??= "confirmed";
    // Keep older receipts stable without publishing any part of their cancellation key.
    t.ref ??= crypto
      .createHash("sha256")
      .update(t.key)
      .digest("hex")
      .slice(0, 12)
      .toUpperCase();
    t.graceMinutes ??= g.graceMinutes;
    t.paidAt ??= t.a;
    if (t.state === "confirmed" && now >= t.a + t.graceMinutes * 60000) {
      t.state = "no-show";
      t.credit = round(t.price / 2);
      t.releasedAt = t.a + t.graceMinutes * 60000;
    }
    if (t.state === "parked" && t.end <= now) t.state = "overstay";
    if (t.state === "overstay") t.fee = fee(t, now);
  }
  g.bookings = g.bookings.filter(
    (t) => !settled(t) || (t.releasedAt ?? t.end) > now - 90 * 86400000,
  );
  return g;
}
function liveFloor(g, f, idx, now) {
  const bays = f.bays.filter(parking);
  const capacity = bays.length;
  const present = bays.filter(
    (b) =>
      ["Occupied", "Closed"].includes(b.mode) ||
      g.bookings.some((t) => !settled(t) && t.id === b.id && t.a <= now),
  ).length;
  const evt = g.floorEvents[idx] || {};
  const occupied = Math.min(capacity, present + (evt.walkIns || 0));
  const auto =
    occupied >= capacity
      ? "Full"
      : occupied >= capacity * 0.7
        ? "Filling"
        : "Free";
  const manual = evt.manual && evt.at > now - 30 * 60000;
  return {
    capacity,
    occupied,
    status: manual ? evt.manual : auto,
    manual: !!manual,
    entries: evt.entries || 0,
    exits: evt.exits || 0,
    walkIns: evt.walkIns || 0,
    at: evt.at || 0,
  };
}
function summary(t) {
  const {
    stars,
    id,
    ref,
    floor,
    num,
    a,
    end,
    state,
    paidAt,
    price,
    arrivedAt,
    leftAt,
    credit,
    fee,
    releasedAt,
    flagged,
    graceMinutes,
  } = t;
  return {
    stars,
    id,
    ref,
    floor,
    num,
    a,
    end,
    state,
    paidAt,
    price,
    arrivedAt,
    leftAt,
    credit,
    fee,
    releasedAt,
    flagged,
    graceMinutes,
  };
}
function snapshot(db) {
  const now = Date.now();
  return db.map((raw) => {
    const g = initialize(structuredClone(raw), now);
    const { bookings, floorEvents, ...properties } = g;
    const liveFloors = g.floors.map((f, n) => liveFloor(g, f, n, now));
    return {
      ...properties,
      liveFloors,
      bookings: bookings.filter((t) => !settled(t)).map(summary),
      history: bookings.filter(settled).map(summary),
    };
  });
}
function config(g, d) {
  for (const [name, min, max] of [
    ["quota", 0, 100],
    ["premiumPercent", 0, 100],
    ["graceMinutes", 1, 60],
    ["overstayRate", 0, 500],
    ["opens", 0, 23],
    ["closes", 1, 24],
  ]) {
    const v = d[name] ?? g[name];
    if (!Number.isInteger(v) || v < min || v > max) return false;
    g[name] = v;
  }
  return g.opens < g.closes;
}
function capacityOK(g, floor, a, end, id, now) {
  const day = 86400000;
  const arrival = (a + 19800000) % day;
  if (
    arrival < g.opens * 3600000 ||
    ((g.closes !== 24 || g.opens !== 0) &&
      arrival + (end - a) > g.closes * 3600000)
  )
    return false;
  const capacity = g.floors[floor].bays.filter(parking).length;
  const cap = g.quota ? Math.max(1, Math.floor((capacity * g.quota) / 100)) : 0;
  const active = g.bookings.filter((t) => !settled(t) && t.floor === floor);
  if (active.some((t) => t.id === id && t.state === "overstay")) return false;
  // A reservation spanning adjacent slots counts the peak concurrency, not their sum.
  const hits = active.filter((t) => t.a < end && t.end > a);
  const times = new Set([a, ...hits.filter((t) => t.a > a).map((t) => t.a)]);
  return [...times].every(
    (when) => hits.filter((t) => t.a <= when && t.end > when).length < cap,
  );
}
function createTicket(g, data, now) {
  const vehicle = vehicles.includes(data.vehicle) ? data.vehicle : vehicles[0];
  return {
    vehicle,
    paidAt: now,
    state: "confirmed",
    payment: "Demo UPI",
    ref: crypto.randomBytes(6).toString("hex").toUpperCase(),
    scan: crypto.randomBytes(16).toString("hex"),
    graceMinutes: g.graceMinutes,
    overstayRate: g.overstayRate,
  };
}
function counter(g, floor, delta, walk = false) {
  const ev = (g.floorEvents[floor] ??= {});
  if (delta)
    ev[delta > 0 ? "entries" : "exits"] =
      (ev[delta > 0 ? "entries" : "exits"] || 0) + 1;
  if (walk) ev.walkIns = Math.max(0, (ev.walkIns || 0) + delta);
  ev.at = Date.now();
  ev.manual = null;
  return ev;
}

function action(g, op, d, owner, now) {
  if (op === "floor") {
    if (!owner) return [403];
    const { floor, delta, status } = d;
    if (!Number.isInteger(floor) || !g.floors[floor]) return [400];
    const floorInfo = liveFloor(g, g.floors[floor], floor, now);
    if (delta !== undefined) {
      if (![1, -1].includes(delta)) return [400];
      if (
        (delta === -1 && !floorInfo.walkIns) ||
        (delta === 1 && floorInfo.occupied >= floorInfo.capacity)
      )
        return [409];
      counter(g, floor, delta, true);
    } else {
      if (!["Free", "Filling", "Full", "Auto"].includes(status)) return [400];
      counter(g, floor, 0).manual = status === "Auto" ? null : status;
    }
    return [0, liveFloor(g, g.floors[floor], floor, now)];
  }
  if (op === "receipts") {
    if (!Array.isArray(d.keys) || d.keys.length > 100) return [400];
    return [200, g.bookings.filter((t) => t.key && d.keys.includes(t.key))];
  }
  const t = g.bookings.find((t) =>
    op === "cancel" || op === "rate"
      ? t.key && t.key === d.key
      : op === "verify" || op === "park" || op === "leave"
        ? t.scan && t.scan === d.scan
        : t.ref && t.ref === d.ref,
  );
  if (!t) return [404];
  if (op === "rate") {
    if (
      t.state !== "completed" ||
      !Number.isInteger(d.stars) ||
      d.stars < 1 ||
      d.stars > 5
    )
      return [400];
    t.stars = d.stars;
    return [0, t];
  }
  if (op === "cancel") {
    if (t.state === "cancelled") return [200, t];
    if (t.state !== "confirmed") return [409];
    t.state = "cancelled";
    t.credit = t.price;
    t.releasedAt = now;
    return [0, t];
  }
  if (op === "refund") {
    if (!owner) return [403];
    if (["refunded", "parked", "overstay", "cancelled"].includes(t.state))
      return [409];
    t.state = "refunded";
    t.credit = t.price;
    t.releasedAt = now;
    return [0, summary(t)];
  }
  if (op === "flag") {
    if (!owner) return [403];
    if (settled(t)) return [409];
    t.flagged = !t.flagged;
    return [0, summary(t)];
  }
  if (!["verify", "park", "leave"].includes(op)) return [400];
  if (op === "verify") return [200, { ...summary(t), vehicle: t.vehicle }];
  if (d.vehicle !== t.vehicle || d.floor !== t.floor || d.num !== t.num)
    return [422];
  if (op === "park") {
    if (
      t.state !== "confirmed" ||
      now < t.a ||
      g.bookings.some(
        (b) =>
          b.id === t.id && b !== t && ["parked", "overstay"].includes(b.state),
      )
    )
      return [409];
    t.arrivedAt = now;
    t.state = "parked";
    counter(g, t.floor, 1);
  } else {
    if (!["parked", "overstay"].includes(t.state)) return [409];
    t.leftAt = now;
    t.state = "completed";
    t.fee = fee(t, now);
    t.releasedAt = now;
    counter(g, t.floor, -1);
  }
  return [0, { ...summary(t), vehicle: t.vehicle }];
}
module.exports = {
  initialize,
  config,
  createTicket,
  capacityOK,
  action,
  snapshot,
  settled,
};
