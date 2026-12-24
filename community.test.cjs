const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { run, seed } = require("./community.cjs");
const db = seed(),
  driver = randomUUID(),
  neighbor = randomUUID(),
  staff = randomUUID();
const section = "jm-R-3";
const submit = (user, op, o = {}) =>
  run(
    db,
    { user, op, note: "Details", ...o },
    { uid: user, role: user === staff ? "admin" : "driver" },
  );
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
assert.deepEqual(submit(neighbor, "list").leaderboard, [
  { alias: "You", points: 10 },
]);
assert.ok(!JSON.stringify(db).includes("accuracy"));
assert.ok(!JSON.stringify(db).includes(neighbor));
assert.equal(submit(driver, "list").reports[section].state, 1);
assert.equal(submit(driver, "proof", { id }).image, reply.image);
assert.throws(() => run(db, { op: "proof", id }, { role: "guest" }));
assert.equal(submit(driver, "flag", { id }).reports[section], undefined);
assert.throws(() => submit(neighbor, "review", { id, action: "keep" }));
submit(staff, "review", { id, action: "reject" });
assert.equal(submit(neighbor, "list").profile.points, 0);
assert.equal(submit(neighbor, "list").leaderboard.length, 0);
for (let k = 1; k <= 2; k++) {
  db.asks[0].reply.at -= 11 * 60000;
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
  [{ i: 2, category: "Broken charger", charger: "Bay 4" }, "Garage owner"],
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
      image: jpeg(1),
      ...body,
    },
    { role: "driver", uid },
  );
assert.throws(() => report(driver, "alice", { city: "missing" }));
assert.throws(() => report(driver, "alice", { section }));
const first = report(driver, "alice");
assert.equal(first.issues[0].spot.name, spot.name);
assert.equal(first.hotspots[0].score, 4);
assert.equal(first.account, true);
assert.equal(
  run(
    publicCases,
    { user: neighbor, op: "list" },
    { role: "driver", uid: "alice" },
  ).issues.length,
  1,
);
assert.equal(
  run(publicCases, { user: driver, op: "list", uid: "alice" }, false).issues
    .length,
  0,
);
assert.equal(
  run(publicCases, { user: driver, op: "list" }, { role: "driver", uid: "bob" })
    .issues.length,
  0,
);
assert.ok(!JSON.stringify(first.hotspots).includes("secret"));
assert.ok(!JSON.stringify(publicCases).includes("alice"));
assert.equal(report(neighbor, "alice").hotspots[0].score, 4);
assert.throws(() => report(staff, null, { account: true }));
assert.equal(report(driver, "bob").hotspots[0].count, 2);
assert.equal(publicCases.issues.length, 1);
for (const x of publicCases.issues) {
  x.at -= 9 * 86400000;
  for (const r of x.others || []) r.at -= 9 * 86400000;
}
const admin = { role: "admin", uid: staff };
const old = run(publicCases, { op: "list" }, admin);
assert.equal(old.hotspots[0].score, 2);
for (const x of old.issues)
  run(
    publicCases,
    { op: "update", id: x.id, updated: x.updated, stage: 3, remark: "Done" },
    admin,
  );
assert.equal(run(publicCases, { op: "list" }, admin).hotspots.length, 0);
assert.equal(report(staff, "alice", { city: null, i: 1 }).hotspots.length, 0);
console.log(
  "Account isolation, city lookup, severity, recency, deduplication and public summaries passed",
);
const test = require("node:test");
test("Street ETA, crowd, reply limits, forbidden side, stale proof and guest rejection", () => {
  const data = seed();
  const call = (uid, op, b = {}) =>
    run(data, { op, ...b }, { role: "driver", uid });
  assert.throws(() => call(null, "ask", { section }));
  const { list, allowedSide } = require("./rules.js");
  assert.throws(
    () =>
      call(driver, "ask", {
        section: list.find((x) => allowedSide(x.id).allowed === false).id,
      }),
    /No parking/,
  );
  const ask = call(driver, "ask", { section, etaMin: 60 }).asks[0];
  assert.equal(ask.expires - ask.at, 70 * 60000);
  data.asks[0].at -= 61 * 60000;
  assert.throws(
    () => call(neighbor, "answer", { ...reply, id: ask.id, crowd: "Bad" }),
    /traffic/,
  );
  assert.throws(
    () =>
      call(neighbor, "answer", { ...reply, id: ask.id, fix: null, demo: true }),
    /GPS/,
  );
  assert.equal(
    call(neighbor, "answer", { ...reply, id: ask.id, crowd: "Busy" }).asks[0]
      .reply.crowd,
    "Busy",
  );
  const second = call(driver, "ask", { section }).asks[0];
  assert.throws(
    () => call(neighbor, "answer", { ...reply, id: second.id, image: jpeg(2) }),
    /10 minutes/,
  );
  assert.ok(!JSON.stringify(data).includes("accuracy"));
});
test("Private lot visibility, after photos, reporter reopen and closure", () => {
  const data = seed();
  const call = (actor, op, b = {}) => run(data, { op, ...b }, actor);
  const owner = { role: "owner", uid: "o", lotId: 0 },
    stranger = { ...owner, uid: "s", lotId: 1 },
    driver = { uid: "d", role: "driver" };
  const fields = {
    category: "Wrong parking",
    i: 0,
    bay: "18",
    floor: "1",
    note: "occupied",
  };
  assert.throws(() => call(driver, "issue", fields), /photo/);
  const item = call(driver, "issue", { ...fields, image: jpeg(3) }).issues[0];
  assert.equal(item.bay, "18");
  assert.equal(call(stranger, "list").issues.length, 0);
  assert.throws(
    () =>
      call(stranger, "update", {
        id: item.id,
        stage: 1,
        updated: item.updated,
        remark: "x",
      }),
    (e) => e.status === 403,
  );
  assert.throws(() => call(stranger, "proof", { id: item.id }));
  const resolve = () => {
    for (let stage = 1; stage <= 3; stage++)
      call(owner, "update", {
        id: item.id,
        stage,
        updated: data.issues[0].updated,
        remark: "OK",
        image: stage === 3 ? jpeg(4) : null,
      });
  };
  resolve();
  assert.equal(
    call(driver, "proof", { id: item.id, after: true }).image,
    jpeg(4),
  );
  assert.equal(
    call(driver, "confirmFixed", { id: item.id, fixed: false }).issues[0].stage,
    0,
  );
  resolve();
  data.issues[0].updated -= 8 * 86400000;
  assert.equal(call(driver, "list").issues[0].closedBy, "owner");
  assert.throws(() =>
    call(driver, "confirmFixed", { id: item.id, fixed: false }),
  );
});
test("Grouped complaints, signed GPS confirmations and reopen", () => {
  const data = seed();
  const call = (uid, op, b = {}) =>
    run(data, { op, ...b }, { role: "driver", uid });
  const issue = { category: "Safety", section, note: "hazard" };
  const { id } = call(driver, "issue", issue).issues[0];
  assert.equal(call(neighbor, "issue", issue).issues[0].reporters, 2);
  assert.equal(data.issues.length, 1);
  const vote = { id, fixed: true, fix: reply.fix };
  assert.throws(() => call(neighbor, "confirmFixed", vote), /Another person/);
  assert.throws(
    () => call("first", "confirmFixed", { ...vote, fix: null }),
    /GPS/,
  );
  call("first", "confirmFixed", vote);
  assert.throws(() => call("first", "confirmFixed", vote), /Only one vote/);
  call("second", "confirmFixed", vote);
  assert.equal(data.issues[0].stage, 3);
  call("third", "confirmFixed", { ...vote, fixed: false });
  assert.equal(data.issues[0].stage, 0);
  assert.ok(!JSON.stringify(call("fourth", "list").cases).includes("hazard"));
});
test("Team email retries with one case key and excludes the author's identity", async (t) => {
  const env = ["MAIL_API_KEY", "MAIL_FROM", "PMC_EMAIL_TO"];
  for (const key of env) {
    const old = process.env[key];
    process.env[key] = "test@example.invalid";
    t.after(() => {
      if (old === undefined) delete process.env[key];
      else process.env[key] = old;
    });
  }
  const data = seed();
  const result = run(
    data,
    {
      op: "issue",
      category: "Safety",
      note: "Blocked",
      section,
      image: jpeg(5),
    },
    { role: "driver", uid: driver },
  );
  const messages = [];
  const send = async (url, opts) => {
    messages.push(opts);
    return messages.length === 1
      ? { status: 503, ok: false }
      : { ok: true, json: async () => ({ id: "msg" }) };
  };
  const { deliver } = require("./mailer.cjs");
  assert.ok(await deliver(data, result, send));
  assert.equal(await deliver(data, result, send), false);
  assert.equal(messages.length, 2);
  assert.equal(
    messages[0].headers["Idempotency-Key"],
    messages[1].headers["Idempotency-Key"],
  );
  assert.equal(JSON.parse(messages[0].body).attachments.length, 1);
  assert.ok(!messages[0].body.includes(driver));
  assert.ok(messages[0].body.includes("maps.google"));
  assert.equal(data.issues[0].mail.messageId, "msg");
});
test("Concurrent delivery merges only the queued case and never overwrites a receipt", () => {
  const { mergeMail, done } = require("./services.cjs");
  const item = { id: "a", mail: { status: "Queued" }, note: "Newer update" };
  const db = { issues: [item] };
  assert.equal(
    mergeMail(db, {
      id: "a",
      mail: { status: "Sent to team inbox", messageId: "1" },
    }),
    true,
  );
  assert.equal(
    mergeMail(db, { id: "a", mail: { status: "Queued", attempts: 1 } }),
    false,
  );
  assert.equal(item.note, "Newer update");
  assert.equal(item.mail.messageId, "1");
  assert.throws(
    () => done(seed(), "community", { op: "issue" }, { role: "guest" }),
    (e) => e.status === 403,
  );
  assert.throws(
    () =>
      done(
        seed(),
        "community",
        { op: "review" },
        { role: "owner", uid: "a", lotId: 0 },
      ),
    (e) => e.status === 403,
  );
});
