const test = require("node:test"),
  assert = require("node:assert/strict");
const { update, snapshot } = require("./curb-data.cjs"),
  rules = require("./parking-rules.js");
const odd = rules.sections.find((p) => p.rule === "P1").id,
  even = rules.sections.find((p) => p.rule === "P2").id;
test("Allow only matched sections by Pune date, never arbitrary streets or simulated sides", () => {
  const db = {},
    ms = Date.parse("2026-10-01T18:29:59Z");
  assert.equal(
    new Set(rules.sections.map((p) => p.id)).size,
    rules.sections.length,
  );
  for (const id of ["c304cdy_0R", "jm-R-3", "w278365226", even])
    assert.equal(update(db, id, 0, ms), false);
  assert.equal(update(db, odd, 0, ms), true);
  assert.equal(snapshot(db, ms).reports[odd].state, 0);
  assert.deepEqual(snapshot(db, ms + 1000).reports, {});
  assert.equal(update(db, even, 2, ms + 1000), true);
  assert.equal(update(db, odd, 0, ms + 1000), false);
  assert.equal(snapshot(db, ms + 301000).reports[even], undefined);
});
test("Calendar parity handles consecutive odd dates and leap years", () => {
  for (const date of ["2026-01-31", "2026-02-01", "2028-02-29", "2028-03-01"])
    assert.equal(rules.rule(date), "P1");
  assert.equal(rules.rule("2026-02-29"), null);
  assert.equal(rules.active("w999", "2026-01-02"), false);
  assert.equal(rules.rule("2026-02-28"), "P2");
});
test("Hourly history counts distinct eligible days and limits age", () => {
  const db = {},
    at = Date.UTC(2026, 9, 1, 4),
    day = 86400000;
  for (let n = 0; n < 10; n++) update(db, odd, 0, at + n);
  update(db, odd, 1, at + 2 * day);
  assert.deepEqual(snapshot(db, at + 2 * day).history, {});
  update(db, odd, 2, at + 4 * day);
  assert.deepEqual(snapshot(db, at + 4 * day).history, {
    [odd + ":9"]: [1, 3],
  });
  assert.deepEqual(snapshot(db, at + 48 * day).history, {});
});
