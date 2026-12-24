const { allowedSide, list, lookup } = require("./rules.js");
const { today } = require("./parking-rules.js");
function eligible(reply, members) {
  return (
    reply &&
    (!reply.flag || ["none", "cleared"].includes(reply.flag)) &&
    !members[reply.author]?.suspended &&
    [0, 1, 2].includes(reply.state)
  );
}
function scoreAnswers(answers, now, members = {}) {
  let total = 0,
    value = 0,
    ageMin = null;
  const contributors = new Set();
  // Take each person's newest reading to avoid repeat taps inflating confidence.
  for (const r of [...answers].sort((a, b) => b.at - a.at)) {
    const age = (now - r.at) / 60000;
    if (
      !Number.isFinite(age) ||
      age < 0 ||
      age >= 60 ||
      today(now) !== today(r.at) ||
      !eligible(r, members)
    )
      continue;
    if (r.author && contributors.has(r.author)) continue;
    contributors.add(r.author);
    const m = members[r.author];
    const reputation = m
      ? Math.max(
          0.3,
          Math.min(1, (80 + 4 * (m.good || 0) - 25 * (m.bad || 0)) / 100),
        )
      : 1;
    const weight = Math.exp(-age / 20) * (r.verified ? 1 : 0.25) * reputation;
    total += weight;
    value += weight * [1, 0.5, 0][r.state];
    ageMin ??= Math.floor(age);
  }
  const score = total ? value / total : null;
  const confidence = Math.min(1, total / 1.5);
  const color =
    confidence < 0.3
      ? "grey"
      : score >= 0.66
        ? "blue"
        : score >= 0.33
          ? "yellow"
          : "red";
  return { score, confidence, color, ageMin };
}
function read(db = {}, bbox, now = Date.now()) {
  let bounds = null;
  if (bbox) {
    bounds = String(bbox).split(",").map(Number);
    if (
      bounds.length !== 4 ||
      !bounds.every(Number.isFinite) ||
      bounds[0] > bounds[2] ||
      bounds[1] > bounds[3]
    )
      throw Error("Invalid bounds");
  }
  const rows = new Map(),
    members = db.members || {};
  let count = 0;
  function add(id, r) {
    if (
      !lookup(id) ||
      !eligible(r, members) ||
      !Number.isFinite(r.at) ||
      r.at > now ||
      today(r.at) !== today(now)
    )
      return;
    if (r.verified) count++;
    if (!rows.has(id)) rows.set(id, []);
    rows.get(id).push(r);
  }
  for (const a of db.asks || []) add(a.section, a.reply);
  for (const a of db.signals || []) add(a.section, a);
  const segments = [];
  for (const p of list) {
    if (bounds) {
      const [w, s, e, n] = bounds;
      if (
        p.geometry.every((x) => x[0] < s) ||
        p.geometry.every((x) => x[0] > n) ||
        p.geometry.every((x) => x[1] < w) ||
        p.geometry.every((x) => x[1] > e)
      )
        continue;
    }
    const ruleToday = allowedSide(p.id, now);
    const readings = scoreAnswers(rows.get(p.id) || [], now, members);
    if (ruleToday.allowed !== true) readings.color = "grey";
    segments.push({
      id: p.id,
      side: ruleToday.side || p.side || null,
      geometry: p.geometry,
      ...readings,
      ruleToday,
    });
  }
  return { today: count, date: today(now), segments };
}
module.exports = { read, scoreAnswers, lookup };
