const crypto = require("node:crypto");
const { freeBay } = require("./model.js");
const validPlate = (v) =>
  typeof v === "string" && /^[A-Z]{2}\d{1,2}[A-Z]{1,3}\d{4}$/.test(v);
const validVehicle = (d) =>
  validPlate(d.vehicle) && ["Car", "SUV", "Bike", "EV"].includes(d.vehicleType);
function authorize(actor, lot, roles, floor) {
  if (actor?.role === "admin") return true;
  return (
    !!actor?.uid &&
    roles.includes(actor.role) &&
    (actor.role === "driver" ||
      (actor.lotId === lot &&
        (actor.role !== "floor" ||
          floor === undefined ||
          actor.floors?.includes(floor))))
  );
}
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
  g.graceMinutes = 15;
  g.noShowCreditPercent ??= 0;
  g.lastMinuteMinutes ??= 30;
  g.floors.forEach((f, n) => {
    // Preserve legacy reservations while migrating mixed floors.
    f.mode ??=
      n === 0 || g.bookings.some((t) => !settled(t) && t.floor === n)
        ? "reserved"
        : "walkin";
    if (f.mode === "reserved")
      for (const b of f.bays) if (b.mode === "Walk-in") b.mode = "Reservable";
  });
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
      t.credit = round((t.price * g.noShowCreditPercent) / 100);
      t.releasedAt = t.a + t.graceMinutes * 60000;
    }
    if (["entered", "parked"].includes(t.state) && t.end <= now)
      t.state = "overstay";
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
function refresh(db, now = Date.now()) {
  let changed = false;
  for (const g of db) {
    const before = g.bookings.map((t) => t.state);
    initialize(g, now);
    if (
      g.bookings.length !== before.length ||
      g.bookings.some((t, n) => t.state !== before[n])
    )
      changed = true;
  }
  return changed;
}
function lastMinute(g, now) {
  const found = new Map();
  for (const t of g.bookings) {
    if (
      !["cancelled", "no-show"].includes(t.state) ||
      t.end - Math.max(now, t.a) < g.lastMinuteMinutes * 60000 ||
      t.a > now ||
      g.floors[t.floor]?.mode !== "reserved"
    )
      continue;
    const bay = g.floors[t.floor].bays.find((b) => b.id === t.id);
    if (
      bay &&
      freeBay(
        bay,
        g.bookings.filter((x) => !settled(x)),
        now,
        t.end,
      ) &&
      capacityOK(g, t.floor, now, t.end, t.id, now)
    )
      found.set(t.id, { floor: t.floor, id: t.id, num: bay.num, end: t.end });
  }
  return [...found.values()];
}
function snapshot(db, actor) {
  const now = Date.now();
  return db.map((raw, i) => {
    const g = initialize(structuredClone(raw), now);
    const { bookings, floorEvents, vehicles = [], ...properties } = g;
    const liveFloors = g.floors.map((f, n) => liveFloor(g, f, n, now));
    const staff = (t) =>
      authorize(actor, i, ["owner", "gate", "floor"], t.floor);
    const own = (t) =>
      actor?.role === "driver" && actor.uid && actor.uid === t.uid;
    function present(t) {
      if (staff(t))
        return {
          ...summary(t),
          vehicle: t.vehicle,
          enteredAt: t.enteredAt,
          prefix: t.prefix,
        };
      return { id: t.id, floor: t.floor, a: t.a, end: t.end, state: t.state };
    }
    return {
      ...properties,
      liveFloors,
      bookings: bookings.filter((t) => !settled(t)).map(present),
      history: bookings.filter((t) => settled(t) && staff(t)).map(present),
      mine: bookings.filter(own),
      vehicles: vehicles
        .filter(own)
        .map(({ vehicle, vehicleType }) => ({ vehicle, vehicleType })),
      lastMinute: lastMinute(g, now),
    };
  });
}
function config(g, d) {
  for (const [name, min, max] of [
    ["quota", 0, 100],
    ["premiumPercent", 0, 100],
    ["graceMinutes", 15, 15],
    ["lastMinuteMinutes", 15, 360],
    ["noShowCreditPercent", 0, 100],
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
  return (
    g.floors[floor]?.mode === "reserved" &&
    !g.bookings.some((t) => t.id === id && t.state === "overstay")
  );
}
function createTicket(g, data, now) {
  const { vehicle, vehicleType } = data;
  return {
    vehicle,
    vehicleType,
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

function alternative(g, t, a, end) {
  const floor = g.floors[t.floor],
    bay = floor.bays.find((b) => b.id === t.id);
  const dist = (b) => Math.hypot(b.x - bay.x, b.y - bay.y);
  return floor.bays
    .filter(
      (b) =>
        b.id !== t.id &&
        b.kind === bay.kind &&
        (!bay.charger || b.charger?.connector === bay.charger.connector) &&
        freeBay(
          b,
          g.bookings.filter((x) => !settled(x)),
          a,
          end,
        ) &&
        capacityOK(g, t.floor, a, end, b.id, a),
    )
    .sort((a, b) => dist(a) - dist(b))[0];
}
function action(g, op, d, actor, now, i) {
  const roles = {
    floor: ["gate", "floor"],
    receipts: ["driver"],
    cancel: ["driver"],
    rate: ["driver"],
    extend: ["driver"],
    refund: [],
    verify: ["gate", "floor"],
    enter: ["gate"],
    park: ["floor"],
    leave: ["gate", "floor"],
    blocked: ["floor"],
    remind: ["floor"],
    flag: ["gate", "floor"],
    vehicle: ["driver"],
    removeVehicle: ["driver"],
  };
  if (!Object.hasOwn(roles, op)) return [400];
  if (!authorize(actor, i, roles[op])) return [403];
  if (op === "vehicle" || op === "removeVehicle") {
    if (i !== 0 || !validVehicle(d)) return [400];
    const list = (g.vehicles ??= []);
    const prev = list.find(
      (v) => v.uid === actor.uid && v.vehicle === d.vehicle,
    );
    if (op === "removeVehicle") g.vehicles = list.filter((v) => v !== prev);
    else if (prev) prev.vehicleType = d.vehicleType;
    else {
      if (list.filter((v) => v.uid === actor.uid).length >= 10) return [409];
      list.push({
        uid: actor.uid,
        vehicle: d.vehicle,
        vehicleType: d.vehicleType,
      });
    }
    return [0, {}];
  }
  if (op === "floor") {
    const { floor, delta, status } = d;
    if (!Number.isInteger(floor) || !g.floors[floor]) return [400];
    if (!authorize(actor, i, roles[op], floor)) return [403];
    const f = g.floors[floor],
      stat = liveFloor(g, f, floor, now);
    if (delta !== undefined) {
      if (![1, -1].includes(delta)) return [400];
      if (
        f.mode !== "walkin" ||
        (delta === -1 && !stat.walkIns) ||
        (delta === 1 &&
          (stat.occupied >= stat.capacity || stat.status === "Full"))
      )
        return [409];
      counter(g, floor, delta, true);
    } else {
      if (!["Free", "Filling", "Full", "Auto"].includes(status)) return [400];
      counter(g, floor, 0).manual = status === "Auto" ? null : status;
    }
    return [0, liveFloor(g, f, floor, now)];
  }
  if (op === "receipts")
    return [200, g.bookings.filter((t) => actor.uid && actor.uid === t.uid)];
  const t = g.bookings.find((t) =>
    op === "cancel" || op === "rate"
      ? t.key && t.key === d.key
      : op === "verify" || op === "enter"
        ? t.scan && t.scan === d.scan
        : t.ref && t.ref === d.ref,
  );
  if (!t) return [404];
  if (!authorize(actor, i, roles[op], t.floor)) return [403];
  if (roles[op].includes("driver") && (!actor.uid || t.uid !== actor.uid))
    return [403];
  const info = () => ({ ...summary(t), vehicle: t.vehicle, prefix: t.prefix });
  switch (op) {
    case "rate":
      if (
        t.state !== "completed" ||
        !Number.isInteger(d.stars) ||
        d.stars < 1 ||
        d.stars > 5
      )
        return [400];
      t.stars = d.stars;
      return [0, t];
    case "cancel":
      if (t.state === "cancelled") return [200, t];
      if (t.state !== "confirmed") return [409];
      t.state = "cancelled";
      t.credit = 0;
      t.releasedAt = now;
      return [0, t];
    case "extend": {
      if (![15, 30, 60].includes(d.minutes)) return [400];
      if (
        !["parked", "entered"].includes(t.state) ||
        now < t.end - 600000 ||
        now >= t.end
      )
        return [
          409,
          { message: "Extend during the last 10 minutes of your visit." },
        ];
      const end = t.end + d.minutes * 60000;
      if (!capacityOK(g, t.floor, t.end, end, t.id, now))
        return [409, { message: "This extension is outside opening hours." }];
      const b = g.floors[t.floor].bays.find((b) => b.id === t.id);
      if (
        !freeBay(
          b,
          g.bookings.filter((x) => !settled(x)),
          t.end,
          end,
        )
      ) {
        const alt = alternative(g, t, t.end, end);
        return [
          409,
          {
            message:
              "This bay is booked after you. " +
              (alt
                ? "Bay " +
                  alt.num +
                  " on this floor is free for that period. Ask staff before moving."
                : "Please leave on time."),
            alternative: alt?.num,
          },
        ];
      }
      const price = round((g.bookingRate * d.minutes) / 60);
      (t.extensions ??= []).push({ at: now, minutes: d.minutes, price });
      t.end = end;
      t.price = round(t.price + price);
      return [0, t];
    }
    case "refund":
      if (!["confirmed", "completed", "no-show"].includes(t.state))
        return [409];
      t.state = "refunded";
      t.credit = t.price;
      t.releasedAt = now;
      break;
    case "flag":
      if (settled(t)) return [409];
      t.flagged = !t.flagged;
      break;
    case "verify":
    case "enter":
      if (t.state !== "confirmed")
        return [
          409,
          {
            message:
              t.state === "no-show"
                ? "Arrival window expired."
                : "Pass already used or inactive.",
          },
        ];
      if (now < t.a)
        return [
          409,
          { message: "Too early. Wait until the booked start time." },
        ];
      if (op === "verify") return [200, info()];
      if (!t.vehicle || d.vehicle !== t.vehicle || d.matches !== true)
        return [422];
      t.enteredAt = now;
      t.state = "entered";
      counter(g, t.floor, 1);
      break;
    case "park":
      if (
        !t.vehicle ||
        d.vehicle !== t.vehicle ||
        d.matches !== true ||
        d.floor !== t.floor ||
        d.num !== t.num
      )
        return [422];
      if (
        t.state !== "entered" ||
        g.bookings.some(
          (b) =>
            b !== t &&
            b.id === t.id &&
            ["parked", "overstay"].includes(b.state),
        )
      )
        return [409];
      t.arrivedAt = now;
      t.state = "parked";
      break;
    case "blocked": {
      if (t.state !== "entered" || d.num !== t.num) return [409];
      const bay = g.floors[t.floor].bays.find((b) => b.id === t.id);
      const alt = alternative(g, t, now, t.end);
      bay.mode = "Occupied";
      g.rev++;
      t.blockedNum = bay.num;
      if (alt) {
        t.id = alt.id;
        t.num = alt.num;
        t.charger = alt.charger;
        t.flagged = false;
      } else {
        t.state = "refunded";
        t.credit = t.price;
        t.releasedAt = now;
        counter(g, t.floor, -1);
      }
      break;
    }
    case "remind":
      if (t.state !== "overstay" || now - t.remindedAt < 60000) return [409];
      t.remindedAt = now;
      break;
    case "leave":
      if (!["entered", "parked", "overstay"].includes(t.state)) return [409];
      t.leftAt = now;
      t.state = "completed";
      t.fee = fee(t, now);
      t.releasedAt = now;
      counter(g, t.floor, -1);
      break;
  }
  return [0, info()];
}
module.exports = {
  initialize,
  config,
  createTicket,
  capacityOK,
  action,
  snapshot,
  settled,
  refresh,
  validVehicle,
  authorize,
  lastMinute,
};
