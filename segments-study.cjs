// Offline only. Synthetic readings never reach production or the local store.
const { scoreAnswers } = require("./segments.cjs");
function metrics(samples) {
  const ages = samples
    .map((x) => x.ageMin)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const counted = samples.filter((x) => x.counted && x.color !== "grey");
  return {
    coverage: ages.filter((x) => x < 30).length / samples.length,
    medianAge: ages[Math.floor(ages.length / 2)],
    coloured: samples.filter((x) => x.color !== "grey").length / samples.length,
    agreement: counted.length
      ? counted.filter((x) => x.counted === x.color).length / counted.length
      : null,
  };
}
if (process.argv[2])
  console.table([
    metrics(
      JSON.parse(require("node:fs").readFileSync(process.argv[2], "utf8")),
    ),
  ]);
else
  for (const rate of [3, 15, 40]) {
    let seed = 42;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const samples = [];
    for (let d = 0; d < 3; d++) {
      const rows = Array.from({ length: 32 }, () => []);
      for (let t = 0; t < 21 * 60; t++) {
        const at = Date.UTC(2026, 11, 21 + d, t / 60, t % 60) - 19800000;
        if (rand() < rate / 60)
          rows[Math.floor(rand() * 32)].push({
            at,
            verified: true,
            state: Math.floor(rand() * 3),
          });
        if (t % 5 === 0 && ((t >= 660 && t < 840) || t >= 1020))
          for (const group of rows) samples.push(scoreAnswers(group, at));
      }
    }
    console.table([{ rate, ...metrics(samples) }]);
  }
