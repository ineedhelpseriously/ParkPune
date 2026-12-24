const test = require("node:test");
const assert = require("node:assert/strict");
const { seed } = require("./model.js"),
  { snapshot, refresh } = require("./lifecycle.cjs"),
  { mutate } = require("./garages.cjs");
const driver = { uid: "driver", role: "driver" },
  other = { ...driver, uid: "other" },
  gate = { uid: "gate", role: "gate", lotId: 0 },
  floor = { uid: "floor", role: "floor", lotId: 0, floors: [0] },
  owner = { uid: "owner", role: "owner", lotId: 0 };
const car = { vehicle: "MH12AB1234", vehicleType: "EV" };
function setup(t) {
  let db = [seed(0)];
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  function call(op, data, actor = driver, status = 200) {
    let value;
    mutate(
      db,
      { i: 0, op, data },
      actor,
      (code, payload) => (value = [code, payload ? JSON.parse(payload) : null]),
      (next, result) => {
        db = next;
        value = [200, result];
      },
    );
    assert.equal(value[0], status, op + " status");
    return value[1];
  }
  const order = (n = 0, a = Date.now(), f = 0) => ({
    ...car,
    id: "0-" + f + "-" + n,
    a,
    end: a + 3600000,
    floor: f,
    rev: db[0].rev,
    attempt: crypto.randomUUID(),
  });
  const read = (a) => snapshot(db, a)[0];
  const pass = (t) => ({
    scan: t.scan,
    ref: t.ref,
    vehicle: t.vehicle,
    matches: true,
    num: t.num,
    floor: t.floor,
  });
  return {
    call,
    order,
    read,
    pass,
    save: () => refresh(db),
    tick: (ms) => t.mock.timers.tick(ms),
  };
}
test("reserved floors, walk-ins, layout protection and scoped vehicles", (t) => {
  const { call, order, read } = setup(t);
  call("book", order(0, Date.now(), 1), driver, 409);
  call("book", order(), { role: "guest" }, 403);
  call("book", { ...order(), vehicle: "invalid" }, driver, 400);
  call("vehicle", car);
  assert.deepEqual(read(driver).vehicles, [car]);
  assert.deepEqual(read(other).vehicles, []);
  const first = order(),
    x = call("book", first);
  assert.equal(x.price, 46);
  assert.equal(call("book", first).key, x.key);
  call("book", first, other, 409);
  call("recover", first, other, 404);
  for (const secret of [x.key, x.scan, x.attempt, x.vehicle, x.ref])
    assert(!JSON.stringify(read(other)).includes(secret));
  call("floor", { floor: 0, delta: 1 }, gate, 409);
  call("floor", { floor: 1, delta: 1 }, gate);
  call("floor", { floor: 1, delta: -1 }, floor, 403);
  call("floor", { floor: 1, delta: -1 }, gate);
  const edit = read(owner);
  edit.quota = 1;
  call("publish", edit, driver, 403);
  call("publish", edit, { ...owner, lotId: 1 }, 403);
  call("publish", edit, owner);
  call("book", order(1));
  const next = read(owner);
  next.floors[0].mode = "walkin";
  call("publish", next, owner, 409);
});
test("no refund on cancellation or no-show, automatic release and last-minute sale", (t) => {
  const { call, order, read, tick, save } = setup(t);
  const first = call("book", order());
  call("cancel", first, other, 403);
  assert.equal(call("cancel", first).credit, 0);
  const next = call("book", order());
  tick(16 * 60000);
  assert.equal(save(), true);
  assert.equal(read().bookings.length, 0);
  assert.equal(read(owner).history.at(-1).credit, 0);
  const offer = read().lastMinute[0];
  assert.equal(offer.end, next.end);
  const sale = call("book", { ...order(), end: offer.end });
  assert.equal(sale.price, 33.73);
  assert.equal(read().lastMinute.length, 0);
});
test("entry is single-use, assistant confirms plate and bay, overstay and reminder", (t) => {
  const { call, order, tick, read, pass } = setup(t);
  const p = pass(call("book", order(0, Date.now() + 60000)));
  call("verify", p, gate, 409);
  tick(60000);
  call("verify", p, driver, 403);
  call("verify", p, { ...gate, lotId: 1 }, 403);
  call("verify", p, gate);
  call("park", p, floor, 409);
  call("enter", { ...p, matches: false }, gate, 422);
  assert.equal(call("enter", p, gate).state, "entered");
  call("enter", p, gate, 409);
  call("park", p, gate, 403);
  call("park", p, { ...floor, floors: [1] }, 403);
  call("park", { ...p, vehicle: "MH11XX0000" }, floor, 422);
  call("park", { ...p, num: 5 }, floor, 422);
  assert.equal(call("park", p, floor).state, "parked");
  tick(3600001);
  call("remind", p, floor);
  assert.ok(read(driver).mine[0].remindedAt);
  call("book", order(), driver, 409);
  assert.equal(call("leave", p, gate).fee, 7.5);
});
test("extension window, price, uid and conflicts", (t) => {
  const { call, order, tick, pass } = setup(t);
  const x = call("book", order()),
    p = pass(x);
  call("enter", p, gate);
  call("park", p, floor);
  const request = { ref: x.ref, minutes: 15 };
  call("extend", request, driver, 409);
  tick(3000000);
  call("extend", request, other, 403);
  const result = call("extend", request);
  assert.equal(result.end, x.end + 900000);
  assert.equal(result.extensions[0].price, 11.5);
  call("book", order(0, result.end), other);
  tick(900000);
  assert.equal(call("extend", request, driver, 409).alternative, 2);
  tick(600000);
  call("extend", request, driver, 409);
});
test("blocked bay moves to closest equivalent or full refund", (t) => {
  const { call, order, pass, read } = setup(t);
  const p = pass(call("book", order()));
  call("enter", p, gate);
  const moved = call("blocked", p, floor);
  assert.equal(moved.num, 2);
  assert.equal(read(driver).mine[0].num, 2);
  assert.equal(call("blocked", { ...p, num: 2 }, floor).credit, 46);
});
