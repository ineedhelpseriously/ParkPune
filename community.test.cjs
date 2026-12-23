const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { run, seed } = require("./community.cjs");
const db = seed(),
  driver = randomUUID(),
  neighbor = randomUUID(),
  staff = randomUUID();
const section = "jm-R-3";
const submit = (user, op, o = {}) =>
  run(db, { user, op, ...o }, user === staff);
const jpeg = (n) =>
  "data:image/jpeg;base64," +
  Buffer.concat([
    Buffer.from([255, 216, 255]),
    Buffer.alloc(120, n),
    Buffer.from([255, 217]),
  ]).toString("base64");
const ask = submit(driver, "ask", { section });
const id = ask.asks[0].id;
const [lat, lng] = ask.segments.jm[3];
const reply = {
  id,
  state: 1,
  image: jpeg(0),
  captured: Date.now(),
  fix: { lat, lng, time: Date.now(), accuracy: 8 },
};
assert.throws(() => submit(driver, "answer", reply));
assert.throws(() =>
  submit(neighbor, "answer", { ...reply, captured: Date.now() - 200000 }),
);
assert.throws(() =>
  submit(neighbor, "answer", { ...reply, fix: { ...reply.fix, lat: 0 } }),
);
assert.equal(submit(neighbor, "answer", reply).profile.points, 10);
assert.ok(!JSON.stringify(db).includes("accuracy"));
assert.ok(!JSON.stringify(db).includes(neighbor));
assert.equal(submit(driver, "list").reports[section].state, 1);
assert.equal(submit(driver, "proof", { id }).image, reply.image);
assert.throws(() => submit(randomUUID(), "proof", { id }));
assert.equal(submit(driver, "flag", { id }).reports[section], undefined);
assert.throws(() => submit(neighbor, "review", { id, action: "keep" }));
submit(staff, "review", { id, action: "reject" });
assert.equal(submit(neighbor, "list").profile.points, 0);
for (let k = 1; k <= 2; k++) {
  const key = submit(driver, "ask", { section }).asks[0].id;
  submit(neighbor, "answer", { ...reply, id: key, image: jpeg(k) });
  submit(driver, "flag", { id: key });
  submit(staff, "review", { id: key, action: "reject" });
}
assert.ok(submit(neighbor, "list").profile.suspended);
assert.throws(() => submit(neighbor, "ask", { section }));
for (const [params, route] of [
  [{ section, category: "Safety" }, "Traffic Police"],
  [{ section, category: "Blocked entrance" }, "PMC"],
  [{ i: 0, category: "Broken barrier" }, "Garage owner"],
  [{ i: 2, category: "Broken charger", charger: "Bay 4" }, "Charger operator"],
]) {
  const issue = submit(driver, "issue", { ...params, image: jpeg(5) })
    .issues[0];
  assert.equal(issue.route, route);
  assert.equal(submit(neighbor, "list").issues.length, 0);
  const update = {
    id: issue.id,
    updated: issue.updated,
    stage: 3,
    remark: "Repaired",
  };
  assert.throws(() => submit(driver, "update", update));
  submit(staff, "update", update);
  const latest = submit(driver, "list").issues.find((x) => x.id === issue.id);
  assert.equal(latest.stage, 3);
  assert.equal(latest.log[0].remark, "Repaired");
}
console.log(
  "Community verification, moderation, privacy, routing and status tests passed",
);
