const point = require("./curb-point.js");
let directory;
function lookup(id) {
  if (typeof id !== "string" || !/^c[a-z0-9]+_\d+[LR]$/.test(id)) return null;
  directory ??= new Map(
    require("./street-network.json").rows.map((row) => [row[0], row]),
  );
  const row = directory.get(id.slice(1, -1));
  return row ? point(row, id.at(-1)) : null;
}
const hourStamp = (ms) => Math.floor((ms + 19800000) / 3600000);
function snapshot(db, now) {
  const recent = {},
    history = {},
    hour = hourStamp(now);
  for (const [id, r] of Object.entries(db)) {
    if (id === "_samples") continue;
    if (now - r.at >= 300000) delete db[id];
    else recent[id] = r;
  }
  // Keep a single observation per curb and IST hour. Publish only multi-day means.
  const samples = (db._samples || [])
    .filter((s) => s[1] > hour - 24 * 42)
    .slice(-12000);
  if (samples.length) db._samples = samples;
  else delete db._samples;
  const groups = {};
  for (const [id, t, v] of samples) {
    const key = id + ":" + (t % 24);
    const a = (groups[key] ??= [0, 0]);
    a[0] += v;
    a[1]++;
  }
  for (const [key, [sum, n]] of Object.entries(groups))
    if (n >= 3) history[key] = [Math.round(sum / n), n];
  return { now, reports: recent, history };
}
function update(db, id, state, now) {
  if (typeof id !== "string" || ![0, 1, 2, null].includes(state)) return false;
  if (lookup(id)) {
    const hour = hourStamp(now);
    db._samples = (db._samples || []).filter(
      (s) => s[0] !== id || s[1] !== hour,
    );
    if (state !== null) db._samples.push([id, hour, state]);
  } else if (
    !/^(fc|jm)-[LR]-[0-7]$/.test(id) &&
    !require("./pune-spots.json").some((x) => x.id === id)
  )
    return false;
  if (state === null) delete db[id];
  else db[id] = { state, at: now };
  return true;
}
module.exports = { lookup, snapshot, update, point };
