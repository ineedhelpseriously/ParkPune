const locationsData = [
  {
    name: "FC Road Underground",
    road: "fc",
    lat: 18.522094,
    lng: 73.841219,
    src: "node/2273971079",
  },
  {
    name: "FC Road North Underground",
    road: "fc",
    lat: 18.522489,
    lng: 73.841269,
    src: "way/1348639838",
  },
  {
    name: "JM Road Surface",
    road: "jm",
    lat: 18.518018,
    lng: 73.844541,
    src: "way/217431387",
  },
];
const kinds = [
  "Car",
  "EV",
  "Green",
  "Bike",
  "Accessible",
  "SUV",
  "Pillar",
  "Wall",
  "Entry",
  "Exit",
];
const modes = ["Reservable", "Walk-in", "Valet", "Occupied", "Closed"];
const parking = (b) => kinds.indexOf(b.kind) < 6;
const size = (b) => (b.turn ? [80, 50] : [50, 80]);
const intersects = (a, b) =>
  a.x < b.x + size(b)[0] &&
  b.x < a.x + size(a)[0] &&
  a.y < b.y + size(b)[1] &&
  b.y < a.y + size(a)[1];
function laneOf(f) {
  if (f.lane) return f.lane;
  const center = Math.floor((f.h - 60) / 20) * 10;
  for (let diff = 0; diff < f.h; diff += 10)
    for (const pos of [center + diff, center - diff]) {
      const lane = { pos, reverse: false };
      if (laneFits(f, lane)) return lane;
    }
  return null;
}
function laneFits(f, lane) {
  return (
    !!lane &&
    Number.isInteger(lane.pos) &&
    lane.pos >= 0 &&
    lane.pos + 60 <= f.h &&
    typeof lane.reverse === "boolean" &&
    f.bays.every((b) => !blocksLane(b, lane))
  );
}
function blocksLane(b, lane) {
  return b.y < lane.pos + 60 && b.y + size(b)[1] > lane.pos;
}
function ensureLane(f) {
  if (!f.lane) f.lane = laneOf(f);
  return f;
}
function renderRoad(f) {
  const lane = laneOf(f);
  if (!lane) return "";
  const arrow = lane.reverse ? "←" : "→";
  return `<div class="driveway ${lane.reverse ? "reverse" : ""}" style="top:${lane.pos}px"><span class=entry>IN</span><div class=inbound>${arrow} <em>Entry</em> ${arrow}</div><div class=outbound>${arrow} <em>Exit</em> ${arrow}</div><span class=out>OUT</span></div>`;
}
const fits = (b, f) =>
  (!f.lane || !blocksLane(b, f.lane)) &&
  b.x >= 0 &&
  b.y >= 0 &&
  b.x + size(b)[0] <= f.w &&
  b.y + size(b)[1] <= f.h &&
  !f.bays.some((o) => o !== b && intersects(b, o));
const freeBay = (b, bookings, a, end) =>
  parking(b) &&
  !["Occupied", "Closed"].includes(b.mode) &&
  !bookings.some((t) => t.id === b.id && t.a < end && t.end > a);
function frame() {
  return {
    mode: "walkin",
    w: 680,
    h: 420,
    bays: [],
    lane: { pos: 180, reverse: false },
  };
}
function seed(i) {
  const floors = Array.from({ length: i === 2 ? 1 : 2 }, (_, n) => {
    const f = frame();
    if (n === 0) f.mode = "reserved";
    for (let j = 0; j < 20; j++)
      f.bays.push({
        id: i + "-" + n + "-" + j,
        x: 40 + 60 * (j % 10),
        y: j < 10 ? 50 : 290,
        turn: false,
        num: j + 1,
        kind: ["EV", "EV", "Green", "Accessible", "Bike"][j] || "Car",
        mode: j % 5 === 4 ? "Occupied" : "Reservable",
      });
    return f;
  });
  return { floors, price: [40, 20, 30][i], rev: 0, bookings: [] };
}
if (typeof module !== "undefined")
  module.exports = {
    laneFits,
    ensureLane,
    seed,
    fits,
    kinds,
    modes,
    freeBay,
    locationsData,
  };

function drawUnits(el, f, isTaken, selected) {
  el.style.width = f.w + "px";
  el.style.height = f.h + "px";
  el.innerHTML =
    renderRoad(f) +
    f.bays
      .map((b, i) => {
        const [w, h] = size(b),
          busy = isTaken(b);
        return `<button class="unit ${b.kind} ${parking(b) ? "" : "object"} ${busy ? "taken" : ""} ${selected === b.id ? "selected" : ""}" data-index="${i}" style="left:${b.x}px;top:${b.y}px;width:${w}px;height:${h}px" title="${b.kind} · ${b.mode}"><b>${parking(b) ? (f.prefix || "") + b.num : b.kind}</b><small>${parking(b) ? (b.charger ? b.charger.kw + " kW" : b.kind === "Accessible" ? "Access" : b.kind) : ""}</small></button>`;
      })
      .join("");
}
if (typeof document !== "undefined" && document.getElementById("theme")) {
  const themeButton = document.getElementById("theme");
  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    themeButton.innerHTML =
      '<i data-lucide="' + (theme === "dark" ? "sun" : "moon") + '"></i>';
    themeButton.title =
      theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
    lucide.createIcons();
  }
  themeButton.onclick = () => {
    const theme =
      document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    localStorage.theme = theme;
    applyTheme(theme);
  };
  applyTheme(localStorage.theme || "light");
  window.addEventListener("storage", (e) => {
    if (e.key === "theme") applyTheme(e.newValue);
  });
}
if (typeof window !== "undefined") {
  window.syncSites = (rows) =>
    rows.forEach((g, i) => {
      if (i >= 3 && g.site)
        locationsData[i] = {
          ...g.site,
          name: String(g.site.name).replace(/[<>&"']/g, ""),
        };
    });
  window.staffLink = (path) => location.assign(path + location.hash);
}
