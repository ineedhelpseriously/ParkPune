const test = require("node:test"),
  assert = require("node:assert/strict");
const { lookup, update, snapshot } = require("./curb-data.cjs");
const { rows } = require("./street-network.json");
const left = "c" + rows[0][0] + "L",
  right = "c" + rows[0][0] + "R";
test("Road sections have unique references and support separate curb status", () => {
  assert.equal(new Set(rows.map((r) => r[0])).size, rows.length);
  const db = {},
    at = Date.now();
  assert.ok(lookup(left) && lookup(right));
  assert.equal(update(db, "cunknown_0R", 0, at), false);
  update(db, left, 2, at);
  update(db, right, 0, at);
  assert.equal(snapshot(db, at).reports[left].state, 2);
  assert.equal(snapshot(db, at).reports[right].state, 0);
  assert.deepEqual(snapshot(db, at + 300000).reports, {});
});
test("Hourly history counts distinct days, limits age, and never substitutes the other side", () => {
  const db = {},
    at = Date.UTC(2026, 9, 1, 4),
    day = 86400000;
  for (let n = 0; n < 10; n++) update(db, left, 0, at + n);
  update(db, left, 1, at + day);
  assert.deepEqual(snapshot(db, at + day).history, {});
  update(db, left, 2, at + 2 * day);
  assert.deepEqual(snapshot(db, at + 2 * day).history, {
    [left + ":9"]: [1, 3],
  });
  assert.deepEqual(snapshot(db, at + 44 * day).history, {});
});
