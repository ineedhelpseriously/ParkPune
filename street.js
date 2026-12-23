let road = "fc",
  live = true,
  online = false,
  reports = {},
  stamp = 0,
  overview = true;
const map = L.map("map", { zoomControl: false, zoomSnap: 0.25 });
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution:
    '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
}).addTo(map);
L.control.zoom({ position: "topright" }).addTo(map);
const lines = L.layerGroup().addTo(map),
  roads = ["fc", "jm"],
  colors = ["#00ad76", "#ffbe11", "#f1434c"],
  states = ["Available", "Limited", "Full"],
  positions = {};
const desc = (id) =>
  id.slice(0, 2).toUpperCase() +
  " Road · " +
  (id[3] === "L" ? "Left" : "Right") +
  " · Section " +
  (+id[5] + 1);
const age = (r) =>
  Math.max(0, Math.floor((Date.now() - r.at) / 60000)) + " min ago";
function info() {
  show(
    "ParkPune",
    "<p>Live now shows unverified community reports from this server. Gray means unknown. Check posted signs. Book ahead uses simulated parking rules, demand, garages and payments. Published demo inventory is shared. Cancellation receipts stay on this device.</p>",
  );
}
function resetView() {
  overview = true;
  map.fitBounds([...roadData.fc, ...roadData.jm], {
    padding:
      window.innerWidth <= 940
        ? [Math.min(90, window.innerWidth * 0.24), 175]
        : [75, 65],
    animate: false,
  });
  render();
}
function focusRoad(k) {
  window.exitCity?.();
  road = k;
  overview = false;
  map.setView(positions[k + "-L-3"], 16.5, { animate: false });
  render();
}
const allowed = (k) =>
  !!(+$("day").value.slice(-2) % 2) === (k === "fc") ? "L" : "R";
function mergedReports() {
  const all = { ...reports };
  for (const [id, r] of Object.entries(window.communityReports || {}))
    if (r.at > Date.now() - 300000 && (!all[id] || r.at >= all[id].at))
      all[id] = r;
  return all;
}
window.addEventListener("community-reports", () => {
  if (live) render();
});
function paint() {
  if (window.cityMode) return;
  const currentReports = mergedReports();
  lines.clearLayers();
  const z = map.getZoom(),
    width = z < 15 ? 3 : z < 17 ? 5 : 7;
  for (const k of roads) {
    const pts = roadData[k].map((p) => map.project(p, z)),
      lengths = [0];
    for (let n = 1; n < pts.length; n++)
      lengths.push(lengths.at(-1) + pts[n].distanceTo(pts[n - 1]));
    function at(t) {
      const d = Math.max(0, Math.min(1, t)) * lengths.at(-1);
      let n = 1;
      while (n < pts.length - 1 && lengths[n] < d) n++;
      return pts[n - 1].add(
        pts[n]
          .subtract(pts[n - 1])
          .multiplyBy(
            (d - lengths[n - 1]) / (lengths[n] - lengths[n - 1] || 1),
          ),
      );
    }
    for (const side of ["L", "R"])
      for (let j = 0; j < 8; j++) {
        const id = k + "-" + side + "-" + j,
          r = currentReports[id],
          h = +$("hour").value;
        const forecast = Math.max(
          0,
          Math.min(
            2,
            (j % 3) + (h >= 17 && h < 21 ? 1 : h < 8 || h >= 22 ? -1 : 0),
          ),
        );
        const level = live
          ? r?.state
          : side === allowed(k)
            ? forecast
            : undefined;
        const coords = Array.from({ length: 21 }, (_, i) => {
          const t = (j + 0.02 + 0.048 * i) / 8,
            p = at(t),
            v = at(t + 0.006).subtract(at(t - 0.006));
          return map.unproject(
            p.add(
              L.point(v.y, -v.x).multiplyBy(
                ((side === "L" ? 1 : -1) * (width + 1)) /
                  (Math.hypot(v.x, v.y) || 1),
              ),
            ),
            z,
          );
        });
        positions[id] = map.unproject(at((j + 0.5) / 8), z);
        const line = (options) =>
          L.polyline(coords, { smoothFactor: 0, ...options }).addTo(lines);
        line({ color: "white", weight: width + 3, interactive: false });
        const label = live
          ? r
            ? states[level] + " · " + age(r)
            : "Unknown"
          : level === undefined
            ? "Closed (demo)"
            : ["Easy", "Moderate", "Difficult"][level] + " (forecast)";
        line({
          color: colors[level] || "#61738c",
          weight: width,
          dashArray: !live && side !== allowed(k) ? "4 6" : null,
          className: live ? "segment" : "forecast",
        })
          .bindTooltip(desc(id) + " · " + label)
          .on("click", () => (live ? reportDialog(id) : focusRoad(k)));
      }
  }
}
function render() {
  guardTime();
  $("home").classList.toggle("active", overview && live);
  $("planning").hidden = live;
  $("feed").hidden = !live;
  $("live").classList.toggle("on", live);
  $("book").classList.toggle("on", !live);
  roads.forEach((k) =>
    $(k).classList.toggle("active", (!overview || !live) && road === k),
  );
  $("summary").innerHTML =
    "Demo forecast · " +
    road.toUpperCase() +
    " Road<b>" +
    (allowed(road) === "L" ? "Left" : "Right") +
    " side · " +
    (+$("day").value.slice(-2) % 2 ? "P1" : "P2") +
    "</b><small>Simulated rule and demand. Check signs.</small>";
  $("legend").innerHTML = (
    live ? [...states, "Unknown"] : ["Easy", "Moderate", "Difficult", "Closed"]
  )
    .map(
      (v, i) =>
        '<span><i style="background:' +
        (colors[i] || "#61738c") +
        '"></i>' +
        v +
        "</span>",
    )
    .join("");
  const rows = Object.entries(mergedReports())
    .filter(([id]) => id.includes("-") && (overview || id.startsWith(road)))
    .sort((a, b) => b[1].at - a[1].at);
  $("status").innerHTML =
    '<div class="row"><i class="pulse" style="background:' +
    (online ? "#00ad76" : "#94a3b8") +
    '"></i>' +
    (online
      ? "Live reports · " +
        new Date(stamp).toLocaleTimeString("en-IN", {
          timeZone: "Asia/Kolkata",
        }) +
        " IST"
      : "Waiting for connection") +
    "</div>";
  $("recent").innerHTML = rows.length
    ? rows
        .map(
          ([id, r]) =>
            `<button onclick="reportDialog('${id}')"><span style="color:${["#00ab7d", "#c99219", "#ee6565"][r.state]}">${states[r.state]}</span><small>${desc(id)} · ${r.verified ? "Photo · " : ""}${age(r)}</small></button>`,
        )
        .join("")
    : "<p>" +
      (online
        ? "No recent curb reports on this stretch."
        : "Current availability unknown.") +
      "</p>";
  $("report").disabled = !online;
  paint();
  window.refreshLots?.();
}
function reportDialog(id) {
  show(
    "Street report",
    `<p>Choose a curb relative to travel. Sections run from 1 to 8 in travel order.</p><div class=row><select id=place aria-label="Road section">${Object.keys(
      positions,
    )
      .map(
        (key) =>
          '<option value="' +
          key +
          '" ' +
          (key === id ? "selected" : "") +
          ">" +
          desc(key) +
          "</option>",
      )
      .join(
        "",
      )}</select></div><p id=detail></p><div class=row>${states.map((s, i) => '<button onclick="submitReport(' + i + ')"><i class=pulse style="background:' + colors[i] + '"></i>' + s + "</button>").join("")}<button onclick="submitReport(null)">Clear</button></div><small>Shared within this demo. Only report when parked.</small><div class=row><button onclick="community('nearby',{section:$('place').value})">Ask for a photo</button><button onclick="community('issue',{section:$('place').value})">Report a problem</button></div><p id=error></p>`,
  );
  $("place").onchange = () => {
    const key = $("place").value,
      r = mergedReports()[key];
    $("detail").textContent =
      (key.startsWith("fc") ? "Northbound" : "Southwestbound") +
      " · " +
      (r ? states[r.state] + " · " + age(r) : "Unknown") +
      " · " +
      positions[key].lat.toFixed(5) +
      ", " +
      positions[key].lng.toFixed(5);
    map.setView(positions[key], 18, { animate: false });
  };
  $("place").onchange();
}
let revision = 0;
async function sync(data) {
  const n = ++revision;
  try {
    const response = await fetch("/reports", {
      headers: {
        "X-Room": location.hash.slice(1),
        "Content-Type": "application/json",
      },
      method: data ? "POST" : "GET",
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) throw Error();
    const result = await response.json();
    if (n === revision) {
      const changed =
        !online ||
        JSON.stringify(result.reports) !== JSON.stringify(reports) ||
        Math.floor(stamp / 60000) !== Math.floor(result.now / 60000);
      online = true;
      reports = result.reports;
      window.curbHistory = result.history || {};
      window.cityRefresh?.();
      stamp = result.now;
      if (live && changed) render();
      else if (live)
        $("status").firstChild.lastChild.textContent =
          "Live reports · " +
          new Date(stamp).toLocaleTimeString("en-IN", {
            timeZone: "Asia/Kolkata",
          }) +
          " IST";
    }
    return true;
  } catch {
    if (n === revision) {
      online = false;
      reports = {};
      window.cityRefresh?.();
      if (live) render();
    }
    return false;
  }
}
async function submitReport(state) {
  const id = $("place").value;
  if (
    (state === null || reports[id]) &&
    !confirm(
      (state === null ? "Clear" : "Replace") +
        " the report for " +
        desc(id) +
        "?",
    )
  )
    return;
  const buttons = modal.querySelectorAll("button");
  buttons.forEach((b) => (b.disabled = true));
  const ok = await sync({ id, state });
  buttons.forEach((b) => (b.disabled = false));
  if (!$("place")) return;
  if (ok) modal.close();
  else $("error").textContent = "Could not save. Try again.";
}
$("live").onclick = () => {
  live = true;
  render();
  sync();
};
$("book").onclick = () => {
  live = false;
  render();
};
for (const k of roads) $(k).onclick = () => focusRoad(k);
$("report").onclick = () => reportDialog(road + "-L-0");
$("home").onclick = resetView;
for (const k of ["day", "hour", "duration"]) $(k).onchange = render;
for (const k of ["prev", "nextDay"])
  $(k).onclick = () => {
    $("day").valueAsNumber += 86400000 * (k === "prev" ? -1 : 1);
    render();
  };
map.on("zoomend", paint);
map.on("resize", () => {
  if (overview && !window.cityMode) resetView();
});
resetView();
icons();
async function poll() {
  if (live && !document.hidden) await sync();
  setTimeout(poll, location.hostname === "127.0.0.1" ? 3000 : 20000);
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && live) sync();
});
poll();
