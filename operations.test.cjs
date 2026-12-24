const test = require("node:test");
const assert = require("node:assert/strict");
const { seed, run, approved } = require("./operations.cjs");
const device = "11111111-1111-1111-1111-111111111111";
test("Private fields, staff settings, walk-in passes, and disputes", () => {
  const db = seed();
  const request = (op, data = {}, owner = true) =>
    run(db, { i: 0, op, ...data }, owner);
  assert.equal(request("list", {}, false).owner, false);
  assert.equal(request("list", {}, false).staff, undefined);
  assert.throws(() => request("plan", { price: 1, enabled: true }, false));
  request("staff", { name: "Sunny", role: "Attendant", shift: "Night" });
  request("plan", { price: 2200, enabled: true });
  assert.throws(() => request("purchase", { device, price: 1800 }, false));
  const ticket = request("purchase", { device, price: 2200 }, false);
  assert.throws(() => request("purchase", { device }, false));
  assert.equal(request("list", { device, scope: "mine" }).staff, undefined);
  assert.equal(
    request("list", { device, scope: "mine" }).passes[0].id,
    ticket.id,
  );
  assert.equal(request("list", {}, false).passes.length, 0);
  assert.equal(request("list").passes[0].device, undefined);
  request("revoke", { id: ticket.id });
  assert.equal(request("list", { device }, false).passes[0].active, false);
  const d = request(
    "dispute",
    { device, reference: "ABC123", amount: 12, reason: "Error" },
    false,
  );
  request("settle", { id: d.id, note: "Resolved in demo", status: "Resolved" });
  assert.equal(
    request("list", { device }, false).disputes[0].status,
    "Resolved",
  );
  const row = { ref: "1", amount: 100 };
  request("payout", row);
  assert.throws(() => request("payout", row));
});
test("EV changes and sessions", () => {
  const db = seed();
  const invoke = (op, x = {}) => run(db, { op, i: 0, ...x }, true);
  const { id } = invoke("charger", {
    name: "Test EV",
    connector: "CCS2",
    price: 14,
  });
  assert.ok(!run(db, { op: "list" }, false).chargers.some((c) => c.id === id));
  invoke("approveCharger", { id });
  invoke("status", { id, status: "In use" });
  assert.throws(() => invoke("unlist", { id }));
  invoke("status", { id, status: "Working", kwh: 2.5 });
  assert.equal(invoke("list").sessions[0].amount, 35);
  invoke("status", { id, status: "Out of order" });
  assert.equal(
    run(db, { op: "list" }, false).chargers.find((c) => c.id === id).status,
    "Out of order",
  );
  invoke("unlist", { id });
  assert.ok(!invoke("list").chargers.some((c) => c.id === id));
});
test("Lot approval assigns a permanent index in approval order", () => {
  const db = seed();
  const lot = {
    op: "lot",
    lat: 18.52,
    lng: 73.84,
    road: "fc",
    floors: 2,
    bays: 20,
    price: 50,
    quota: 35,
    grace: 15,
    overstay: 50,
    open: "00:00",
    close: "00:00",
  };
  const a = run(db, { ...lot, name: "One" }, true),
    b = run(db, { ...lot, name: "Two" }, true);
  assert.throws(() => run(db, { ...lot, name: "Three", open: "00:15" }, true));
  assert.equal(approved(db).length, 0);
  assert.throws(() => run(db, { op: "approveLot", id: a.id }, false));
  for (const x of [b, a]) run(db, { op: "approveLot", id: x.id }, true);
  assert.deepEqual(
    approved(db).map((l) => [l.i, l.name]),
    [
      [3, "Two"],
      [4, "One"],
    ],
  );
  assert.throws(() =>
    run(db, { op: "approveLot", id: a.id, reject: true }, true),
  );
});
test("Approved sites produce bookable inventory and preserve later edits", () => {
  const { appendLots } = require("./listing.cjs");
  const { snapshot } = require("./lifecycle.cjs");
  const model = require("./model.js");
  const sites = [
    {
      i: 3,
      name: "West",
      floors: 2,
      bays: 15,
      hours: "06:00–22:00",
      price: 40,
      grace: 10,
      quota: 20,
      overstay: 45,
      lat: 18.52,
      lng: 73.84,
      road: "fc",
    },
  ];
  const inventory = [0, 1, 2].map(model.seed);
  appendLots(inventory, sites);
  const g = snapshot(inventory)[3];
  assert.equal(g.liveFloors[1].capacity, 15);
  assert.equal(g.bookingRate, 46);
  assert.equal(g.opens, 6);
  assert.equal(g.closes, 22);
  assert.equal(g.graceMinutes, 15);
  assert.ok(g.floors.every((f) => f.mode === "walkin"));
  assert.ok(
    g.floors.every(
      (f) => model.laneFits(f, f.lane) && f.bays.every((b) => model.fits(b, f)),
    ),
  );
  inventory[3].price = 80;
  appendLots(inventory, sites);
  assert.equal(inventory.length, 4);
  assert.equal(inventory[3].price, 80);
});
