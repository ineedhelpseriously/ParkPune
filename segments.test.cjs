const test = require("node:test"),
  assert = require("node:assert/strict");
const { read, scoreAnswers } = require("./segments.cjs");
const now = Date.parse("2026-12-24T09:00:00Z");
const r = { at: now, verified: true, state: 0, author: "u", flag: "none" };
test("decay, reputation, moderation and one vote per profile", () => {
  for (const [state, color] of ["blue", "yellow", "red"].entries())
    assert.equal(scoreAnswers([{ ...r, state }], now).color, color);
  for (const reply of [
    { ...r, verified: false },
    { ...r, at: now - 17 * 60000 },
    { ...r, flag: "pending" },
  ])
    assert.equal(scoreAnswers([reply], now).color, "grey");
  assert.equal(scoreAnswers([r, r, r], now).confidence, 2 / 3);
  assert.equal(scoreAnswers([r], now, { u: { bad: 3 } }).color, "grey");
  assert.equal(scoreAnswers([r], now, { u: { suspended: true } }).ageMin, null);
  assert.equal(scoreAnswers([r], now + 3600000).ageMin, null);
});
test("public readings hide identities, enforce rule and respect bounds", () => {
  const db = {
    asks: ["fc-L-0", "w613838575", "w613838577"].map((section) => ({
      section,
      reply: r,
      image: "private",
    })),
  };
  const result = read(db, null, now);
  assert.equal(result.today, 3);
  assert.deepEqual(
    db.asks.map((a) => result.segments.find((p) => p.id === a.section).color),
    ["grey", "blue", "grey"],
  );
  assert.equal(JSON.stringify(result).includes("private"), false);
  assert.equal(read(db, "0,0,1,1", now).segments.length, 0);
  assert.equal(read(db, null, now + 86400000).today, 0);
});
