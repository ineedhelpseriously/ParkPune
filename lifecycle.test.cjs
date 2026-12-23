const assert = require("node:assert/strict");
const { seed } = require("./model.js");
const { snapshot } = require("./lifecycle.cjs");
const { mutate } = require("./garages.cjs");
let db = [seed(0)];
const actual = Date.now;
const base = actual();
let now = base;
Date.now = () => now;
function call(op, data, expected = 200, owner = false) {
  let response;
  mutate(
    db,
    { op, i: 0, data },
    owner,
    (code, p) => (response = [code, p ? JSON.parse(p) : null]),
    (next, result) => {
      db = next;
      response = [200, result];
    },
  );
  assert.equal(response[0], expected, op + " status");
  return response[1];
}
try {
  const order = (i = 0) => ({
    id: "0-0-" + i,
    a: now,
    end: now + 3600000,
    floor: 0,
    rev: db[0].rev,
    attempt: crypto.randomUUID(),
  });
  const first = order();
  const t = call("book", first);
  assert.equal(t.price, 46);
  assert.equal(call("book", first).key, t.key);
  const publicData = JSON.stringify(snapshot(db));
  for (const secret of [t.key, t.scan, t.attempt, t.vehicle])
    assert(!publicData.includes(secret));
  call("floor", { floor: 0, status: "Full" }, 403);
  call("floor", { floor: 0, status: "Full" }, 200, true);
  assert.equal(snapshot(db)[0].liveFloors[0].status, "Full");
  call("floor", { floor: 0, delta: 1 }, 200, true);
  const pass = { scan: t.scan, floor: t.floor, num: t.num, vehicle: t.vehicle };
  call("verify", { scan: "invalid" }, 404);
  assert.equal(call("verify", pass).vehicle, t.vehicle);
  call("park", { ...pass, num: 39 }, 422);
  assert.equal(call("park", pass).state, "parked");
  call("park", pass, 409);
  call("cancel", { key: t.key }, 409);
  now += 3600000 + 30000;
  assert.equal(snapshot(db)[0].bookings[0].state, "overstay");
  call("book", order(), 409);
  assert.equal(call("leave", pass).fee, 7.5);
  assert.equal(call("rate", { key: t.key, stars: 5 }).stars, 5);
  const noShow = call("book", order());
  now += 900001;
  assert.equal(snapshot(db)[0].bookings.length, 0);
  assert.equal(snapshot(db)[0].history.at(-1).credit, noShow.price / 2);
  const cancel = call("book", order());
  assert.equal(call("cancel", { key: cancel.key }).credit, cancel.price);
  const refund = call("book", order());
  call("refund", { ref: refund.ref }, 403);
  assert.equal(
    call("refund", { ref: refund.ref }, 200, true).credit,
    refund.price,
  );
  const f = snapshot(db)[0];
  f.quota = 5;
  call("publish", f, 200, true);
  call("book", order());
  call("book", order(1), 409);
  console.log(
    "Pass lifecycle, privacy, check-in, overstay, credits, quota, refund and staff tests passed",
  );
} finally {
  Date.now = actual;
}
