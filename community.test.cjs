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
const publicCases = seed(),
  spot = require("./pune-spots.json")[0];
const report = (user, uid, body = {}) =>
  run(
    publicCases,
    {
      user,
      op: "issue",
      city: spot.id,
      category: "Blocked entrance",
      note: "secret",
      ...body,
    },
    false,
    uid,
  );
assert.throws(() => report(driver, "alice", { city: "missing" }));
assert.throws(() => report(driver, "alice", { section }));
const first = report(driver, "alice");
assert.equal(first.issues[0].spot.name, spot.name);
assert.equal(first.hotspots[0].score, 4);
assert.equal(first.account, true);
assert.equal(
  run(publicCases, { user: neighbor, op: "list" }, false, "alice").issues
    .length,
  1,
);
assert.equal(
  run(publicCases, { user: driver, op: "list", uid: "alice" }, false).issues
    .length,
  0,
);
assert.equal(
  run(publicCases, { user: driver, op: "list" }, false, "bob").issues.length,
  0,
);
assert.ok(!JSON.stringify(first.hotspots).includes("secret"));
assert.ok(!JSON.stringify(publicCases).includes("alice"));
assert.equal(report(neighbor, "alice").hotspots[0].score, 4);
assert.equal(report(staff, null, { account: true }).hotspots[0].score, 6);
assert.equal(report(driver, "bob").hotspots[0].count, 3);
for (const x of publicCases.issues) x.at -= 9 * 86400000;
const old = run(publicCases, { user: staff, op: "list" }, true);
assert.equal(old.hotspots[0].score, 2.5);
for (const x of old.issues)
  run(
    publicCases,
    { user: staff, op: "update", id: x.id, updated: x.updated, stage: 3 },
    true,
  );
assert.equal(
  run(publicCases, { user: staff, op: "list" }, true).hotspots.length,
  0,
);
assert.equal(report(staff, null, { city: null, i: 1 }).hotspots.length, 0);
console.log(
  "Account isolation, city lookup, severity, recency, deduplication and public summaries passed",
);
