const test = require("node:test"),
  assert = require("node:assert/strict");
const { allowedSide, list } = require("./rules.js");
test("Pune parity follows calendar day, including consecutive odd month boundaries", () => {
  for (const day of [
    "2026-01-30",
    "2026-01-31",
    "2026-02-01",
    "2026-02-28",
    "2026-03-01",
    "2028-02-29",
    "2028-03-01",
    "2026-04-30",
    "2026-05-01",
    "2026-12-31",
    "2027-01-01",
  ]) {
    const odd = Number(day.slice(-2)) % 2 === 1;
    assert.equal(allowedSide("w613838577", day).left, odd);
    assert.equal(allowedSide("w613838575", day).right, !odd);
  }
  assert.equal(
    allowedSide("w613838575", Date.parse("2026-01-30T18:29:59Z")).allowed,
    true,
  );
  assert.equal(
    allowedSide("w613838575", Date.parse("2026-01-30T18:30:00Z")).allowed,
    false,
  );
  for (const id of ["fc-L-1", "jm-R-1", "bogus"])
    assert.equal(allowedSide(id).allowed, null);
  assert.equal(allowedSide("w613838575", "2026-02-29").allowed, null);
});
test("pilot geometry contains 64 unique offset-ready sections with lengths 50–100 m", () => {
  const pilot = list.filter((p) => p.pilot);
  assert.equal(new Set(pilot.map((p) => p.id)).size, 64);
  for (const { geometry: g } of pilot) {
    const length = g
      .slice(1)
      .reduce(
        (sum, [x, y], i) =>
          sum + 111200 * Math.hypot(g[i][0] - x, (g[i][1] - y) * 0.948),
        0,
      );
    assert.ok(length >= 50 && length <= 100);
  }
});
