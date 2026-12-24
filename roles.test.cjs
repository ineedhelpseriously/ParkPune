const test = require("node:test"),
  assert = require("node:assert/strict");
const { resolve, actorFor } = require("./roles.cjs");
const { done } = require("./services.cjs");
const operations = require("./operations.cjs");
test("Only a verified account gets an assigned role. Client role headers are ignored", async () => {
  const table = {
    "a@example.com": { role: "floor", lotId: 0, floors: [0, -1, "1"] },
  };
  assert.deepEqual(resolve({ uid: "f", email: "a@example.com" }, table), {
    uid: "f",
    role: "floor",
    lotId: 0,
    floors: [0],
  });
  assert.equal(
    resolve({ uid: "d", email: "driver@example.com" }, table).role,
    "driver",
  );
  assert.equal(
    (await actorFor({ headers: { "x-test-role": "owner" } })).role,
    "guest",
  );
  await assert.rejects(actorFor({ headers: { authorization: "Bearer bad" } }), {
    status: 401,
  });
});
test("Pending owner listings are scoped and approval requires admin", () => {
  const db = operations.seed(),
    owner = { uid: "one", role: "owner", lotId: 0 };
  const run = (body, actor = owner) => done(db, "operations", body, actor);
  const { id } = run({
    op: "lot",
    name: "Pune test",
    lat: 18.5,
    lng: 73.84,
    road: "pune",
    floors: 3,
    reservedFloors: [0, 1],
    bays: 10,
    price: 40,
    quota: 100,
    grace: 15,
    overstay: 30,
    open: "09:00",
    close: "22:00",
  });
  assert.equal(run({ op: "list" }).lots.length, 1);
  assert.equal(run({ op: "list" }, { ...owner, uid: "two" }).lots.length, 0);
  assert.throws(() => run({ op: "approveLot", id }), { status: 403 });
  run({ op: "approveLot", id }, { role: "admin" });
  const [site] = run({ op: "list" }, { role: "guest" }).lots;
  assert.equal(site.applicant, undefined);
  assert.deepEqual(site.reservedFloors, [0, 1]);
});
