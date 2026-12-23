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
  states = ["Available", "Limited", "Full"];
const age = (r) =>
  Math.max(0, Math.floor((Date.now() - r.at) / 60000)) + " min ago";
function info() {
  show(
    "ParkPune",
    "<p>Live now shows unverified community reports from this server. Gray means unknown. Check posted signs. Book ahead uses simulated garages and payments. Published demo inventory is shared. Cancellation receipts stay on this device.</p>",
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
  map.setView(roadData[k][Math.floor(roadData[k].length / 2)], 16.5, {
    animate: false,
  });
  render();
}
function render() {
  guardTime();
  $("home").classList.toggle("active", overview && live);
  $("planning").hidden = live;

  $("live").classList.toggle("on", live);
  $("book").classList.toggle("on", !live);
  roads.forEach((k) =>
    $(k).classList.toggle("active", (!overview || !live) && road === k),
  );
  $("summary").textContent =
    "Garage booking · " +
    $("day").value +
    " · " +
    time(+$("hour").value) +
    " IST";
  $("legend").hidden = true;
  window.refreshLots?.();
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

$("home").onclick = resetView;
for (const k of ["day", "hour", "duration"]) $(k).onchange = render;
for (const k of ["prev", "nextDay"])
  $(k).onclick = () => {
    $("day").valueAsNumber += 86400000 * (k === "prev" ? -1 : 1);
    render();
  };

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
