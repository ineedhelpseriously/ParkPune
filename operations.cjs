const { randomUUID } = require("node:crypto");
const { locationsData } = require("./model.js");
const id = () => randomUUID();
const maxDays = 30 * 86400000;
const classes = ["CCS2", "Type 2", "CHAdeMO", "Bharat AC-001", "Bharat DC-001"];
const plan = (i) => ({
  i,
  price: [1800, 1450, 1200][i] || 1500,
  enabled: true,
});
function seed() {
  const chargers = locationsData.slice(0, 3).map((site, i) => ({
    id: "sample-" + i,
    i,
    name: ["FC East • 01", "FC North • 01", "JM Surface • 01"][i],
    connector: classes[i % 2],
    price: [18, 15, 16][i],
    status: "Working",
    active: true,
    lat: site.lat,
    lng: site.lng,
  }));
  return {
    chargers,
    lots: [],
    plans: [0, 1, 2].map(plan),
    passes: [],
    sessions: [],
    staff: [],
    disputes: [],
    payouts: [],
    offers: [
      {
        i: 0,
        id: "offer-0",
        name: "10% off at the demo café",
        code: "PARK10",
        active: true,
      },
    ],
  };
}
function check(ok, message = "Check your form and try again.") {
  if (!ok) throw new Error(message);
}
function str(value, max = 72) {
  check(
    typeof value === "string" &&
      value.trim().length &&
      value.length <= max &&
      !/[<>"`\u0000-\u001f]/.test(value),
  );
  return value.trim();
}
function num(v, min, max) {
  check(Number.isFinite(v) && v >= min && v <= max);
  return v;
}
function int(v, min, max) {
  check(Number.isInteger(v));
  return num(v, min, max);
}
function choice(v, list) {
  check(list.includes(v));
  return v;
}
function bool(v) {
  check(typeof v === "boolean");
  return v;
}
function get(rows, key) {
  const obj = rows.find((r) => r.id === key);
  check(obj, "Record missing. Refresh the page.");
  return obj;
}
function run(db, body, owner = false, applicant) {
  const { op, device, i } = body;
  if (body.scope === "mine") owner = false;
  const validDevice =
    typeof device === "string" && /^[a-z0-9-]{16,80}$/i.test(device);
  const now = Date.now();
  const active = db.lots.filter((x) => x.active).sort((a, b) => a.i - b.i);
  const sites = [...locationsData.slice(0, 3), ...active];
  const mine = (rows) =>
    rows
      .filter((r) => owner || (validDevice && r.device === device))
      .map(({ device, ...row }) => row);
  if (op === "list")
    return {
      owner: !!owner,
      chargers: db.chargers.filter((x) => x.active || owner),
      plans: db.plans,
      passes: mine(db.passes).map((p) => ({
        ...p,
        active: p.active && p.end > now,
      })),
      disputes: mine(db.disputes),
      lots: (owner
        ? [...active, ...db.lots.filter((x) => !x.active)]
        : active
      ).map(({ applicant, ...site }) => site),
      offers: db.offers.filter((x) => x.active || owner),
      ...(owner
        ? { staff: db.staff, payouts: db.payouts, sessions: db.sessions }
        : {}),
    };
  if (op === "purchase" || op === "dispute") {
    check(validDevice);
    check(Number.isInteger(i) && sites[i]);
    const entry = { id: id(), device, i };
    if (op === "purchase") {
      const p = db.plans.find((p) => p.i === i);
      check(p?.enabled, "Pass sales are paused.");
      check(
        !db.passes.some(
          (r) => r.i === i && r.device === device && r.end > now && r.active,
        ),
        "You already have a pass here.",
      );
      if (body.price !== undefined)
        check(body.price === p.price, "Price changed. Refresh and try again.");
      db.passes.push({
        ...entry,
        start: now,
        end: now + maxDays,
        active: true,
        price: p.price,
      });
    } else {
      const reference = str(body.reference, 64);
      check(
        !db.disputes.some(
          (d) => d.device === device && d.reference === reference && d.i === i,
        ),
        "You already filed this dispute.",
      );
      check(
        db.disputes.filter((d) => d.device === device && now - d.at < 86400000)
          .length < 10,
        "Daily report limit reached.",
      );
      db.disputes.push({
        ...entry,
        reference,
        amount: num(body.amount ?? 0, 0, 1000000),
        reason: str(body.reason, 320),
        status: "Open",
        at: now,
      });
    }
    return { ok: true, id: entry.id };
  }
  check(owner, "Use the private studio link for this action.");
  const site = () => {
    check(Number.isInteger(i) && sites[i]);
    return sites[i];
  };
  let record;
  switch (op) {
    case "plan": {
      site();
      const p = db.plans.find((p) => p.i === i);
      Object.assign(p, {
        price: int(body.price, 1, 100000),
        enabled: bool(body.enabled),
      });
      break;
    }
    case "revoke": {
      const p = get(db.passes, body.id);
      check(p.active && p.end > now);
      p.active = false;
      p.revokedAt = now;
      break;
    }
    case "lot": {
      const name = str(body.name, 55);
      check(
        body.reservedFloors == null ||
          (Array.isArray(body.reservedFloors) &&
            body.reservedFloors.length <= 2),
        "Choose at most two booking floors.",
      );
      check(
        body.close === "00:00" || body.open < body.close,
        "Closing must be after opening or midnight.",
      );
      check(
        !sites.some((s) => s.name.toLowerCase() === name.toLowerCase()) &&
          !db.lots.some((s) => s.name.toLowerCase() === name.toLowerCase()),
        "This name is already in use.",
      );
      check(
        /^[\p{L}\p{M}\p{N} ._-]+$/u.test(name),
        "Use letters, numbers, spaces or dashes.",
      );
      check(
        [body.open, body.close].every((s) => /^([01]\d|2[0-3]):00$/.test(s)),
      );
      record = {
        id: id(),
        name,
        lat: num(body.lat, 18.4, 18.7),
        lng: num(body.lng, 73.7, 74),
        road: choice(body.road, ["fc", "jm", "pune"]),
        ...(applicant ? { applicant } : {}),
        reservedFloors: Array.from(
          { length: int(body.floors, 1, 8) },
          (_, i) => i,
        ).filter(
          (i) =>
            Array.isArray(body.reservedFloors) &&
            body.reservedFloors.includes(i),
        ),
        floors: int(body.floors, 1, 8),
        bays: int(body.bays, 1, 200),
        price: int(body.price, 1, 10000),
        quota: int(body.quota, 0, 100),
        grace: int(body.grace, 1, 60),
        overstay: int(body.overstay, 0, 500),
        hours:
          body.open + "–" + (body.close === "00:00" ? "24:00" : body.close),
        active: false,
      };
      db.lots.push(record);
      break;
    }
    case "approveLot": {
      const row = get(db.lots, body.id);
      check(!row.active);
      if (body.reject) {
        db.lots.splice(db.lots.indexOf(row), 1);
        break;
      }
      row.i = sites.length;
      row.active = true;
      db.plans.push(plan(row.i));
      break;
    }
    case "charger": {
      const loc = site(),
        row = body.id ? get(db.chargers, body.id) : null;
      check(!row || (row.i === i && row.status !== "In use"));
      const update = {
        name: str(body.name, 48),
        connector: choice(body.connector, classes),
        price: int(body.price, 0, 500),
      };
      if (row) Object.assign(row, update);
      else {
        record = {
          id: id(),
          i,
          lat: loc.lat,
          lng: loc.lng,
          ...update,
          active: false,
          status: "Working",
        };
        db.chargers.push(record);
      }
      break;
    }
    case "approveCharger":
      get(db.chargers, body.id).active = true;
      break;
    case "unlist": {
      const row = get(db.chargers, body.id);
      check(row.status !== "In use", "End this charging session first.");
      db.chargers.splice(db.chargers.indexOf(row), 1);
      break;
    }
    case "status": {
      const row = get(db.chargers, body.id);
      const status = choice(body.status, ["Working", "In use", "Out of order"]);
      check(row.active && row.status !== status);
      if (row.status === "In use") {
        const prev = db.sessions.find((x) => x.charger === row.id && !x.end);
        check(prev);
        prev.end = now;
        prev.kwh = num(body.kwh ?? 0, 0, 1000);
        prev.amount = Math.round(prev.price * prev.kwh * 100) / 100;
      }
      if (status === "In use") {
        check(row.status === "Working");
        db.sessions.push({
          id: id(),
          i: row.i,
          charger: row.id,
          name: row.name,
          price: row.price,
          start: now,
        });
      }
      row.status = status;
      break;
    }
    case "staff":
      site();
      db.staff.push({
        id: id(),
        i,
        name: str(body.name, 45),
        role: choice(body.role, ["Attendant", "Supervisor", "EV operator"]),
        shift: choice(body.shift, ["Morning", "Evening", "Night"]),
        active: true,
      });
      break;
    case "offer":
      site();
      db.offers.push({
        id: id(),
        i,
        name: str(body.name),
        code: str(body.code, 24),
        active: true,
      });
      break;
    case "toggle":
      get(db[choice(body.collection, ["staff", "offers"])], body.id).active =
        bool(body.active);
      break;
    case "settle": {
      const row = get(db.disputes, body.id);
      check(row.status === "Open");
      row.status = choice(body.status, ["Refunded", "Declined", "Resolved"]);
      row.note = str(body.note, 160);
      row.closed = now;
      break;
    }
    case "payout": {
      site();
      const ref = str(body.ref, 64);
      check(
        !db.payouts.some((p) => p.ref === ref && p.i === i),
        "This payout is already on file.",
      );
      db.payouts.push({
        id: id(),
        i,
        amount: num(body.amount, 0.01, 10000000),
        at: now,
        ref,
      });
      break;
    }
    default:
      throw Error("Unknown operations action");
  }
  return { ok: true, id: record?.id };
}
const approved = (db) =>
  db.lots.filter((x) => x.active).sort((a, b) => a.i - b.i);
module.exports = { seed, run, approved };
