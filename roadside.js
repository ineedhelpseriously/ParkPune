let roadside = true,
  roadHour = null,
  roadDate = null,
  onlyReports = false,
  selectedCurb = null;
const streetNames = [],
  streetInk = L.layerGroup().addTo(map);
const istHour = () => new Date(Date.now() + 19800000).getUTCHours();
const hourWord = (h) => (h % 12 || 12) + (h < 12 ? " am" : " pm");
const curbColors = ["#009967", "#efad00", "#e04440", "#73849a"];
const curbText = ["Available", "Limited", "Full", "Unknown"];
const curbById = parkingRules.lookup;
function toggleRoadside() {
  roadside = !roadside;
  cityFocus = null;
  selectedCurb = null;
  $("mapLayer").textContent = roadside ? "Parking lots" : "Roadside";
  cityPins.clearLayers();
  streetInk.clearLayers();
  cityRefresh();
  requestAnimationFrame(() => map.invalidateSize({ pan: false }));
}
function roadStart() {
  fetch("/street-network.json")
    .then((r) => r.json())
    .then(({ rows }) => {
      const names = new Set();
      for (const row of rows) {
        const name = row[1];
        if (name && !names.has(name)) {
          names.add(name);
          streetNames.push({ ...curbPoint(row, "L"), name });
        }
      }
      if ($("term") && modal.open) $("term").oninput?.();
    })
    .catch(() => {
      cityNote = "Street name search offline";
      cityRefresh();
    });
  let last = parkingRules.today();
  function rollover() {
    const today = parkingRules.today();
    if (last !== today) {
      last = today;
      selectedCurb = null;
      if (roadDate && roadDate < today) roadDate = null;
      cityRefresh();
    }
    setTimeout(rollover, 86400000 - ((Date.now() + 19800000) % 86400000) + 50);
  }
  rollover();
}
function setRoadTime(date, hour, recent = false) {
  roadDate = date || null;
  roadHour = hour === null ? null : Number(hour);
  onlyReports = recent;
  selectedCurb = null;
  cityRefresh();
}
function curbIssue() {
  const p = curbById(selectedCurb);
  if (p && parkingRules.active(p.id)) return community("issue", { city: p.id });
  if (modal.open) modal.close();
  setRoadTime(null, null);
  if ($("jumpZone")) $("jumpZone").click();
}
function openCurb(id) {
  const p = curbById(id);
  if (!p || !parkingRules.active(id, roadDate || parkingRules.today())) return;
  stopDrive();
  cityNote = "";
  selectedCurb = id;
  map.setView(p, Math.max(map.getZoom(), 18), { animate: false });
  cityRefresh();
}
function curbStatus(p, date, h) {
  const report = reports[p.id];
  if (
    !roadDate &&
    roadHour === null &&
    online &&
    report &&
    report.at > Date.now() - 300000 &&
    parkingRules.today(report.at) === date
  )
    return {
      v: report.state,
      source: "Reported · " + age(report),
      fresh: true,
    };
  const sample = window.curbHistory?.[p.id + ":" + h];
  if (online && sample && !onlyReports)
    return { v: sample[0], source: "Typical · " + sample[1] + " dates" };
  return { v: 3, source: "No availability data" };
}
function roadRefresh() {
  const panel = $("cityPanel"),
    today = parkingRules.today(),
    date = roadDate || today,
    h = roadHour ?? istHour(),
    rule = parkingRules.rule(date);
  if (!$("hourlyCurb")) {
    panel.innerHTML = `<div class=curbHeading><strong>Roadside parking</strong><small>PUNE · IST</small></div>
 <div class=ruleDate><input type=date aria-label="Parking date in Pune" id=roadDate onchange="setRoadTime(this.value,roadHour??istHour())"><b id=ruleLabel></b></div>
 <div class=hourControls><button id=nowCurb onclick="setRoadTime(null,null)">Now</button><select id=hourlyCurb aria-label="Parking hour in Pune" onchange="setRoadTime(roadDate,this.value)">${Array.from({ length: 24 }, (_, i) => '<option value="' + i + '">' + hourWord(i) + " – " + hourWord((i + 1) % 24) + "</option>").join("")}</select><button id=observed onclick="setRoadTime(null,null,!onlyReports)">Reports only</button></div>
 <div class=curbLegend>${curbText.map((t, i) => '<span><i style="background:' + curbColors[i] + '"></i>' + t + "</span>").join("")}</div>
 <small id=curbStatus></small><div id=roadDetail></div><div id=roadList></div>
 <details class=roadHelp><summary>Where do these rules come from?</summary>Only OpenStreetMap parking areas explicitly marked P1 or P2 are drawn. P1 uses odd calendar dates and P2 even dates in Pune. The map cannot verify current signs, hours or temporary bans. Colours show recent reports or an hourly trend from at least three dates. Grey means availability is unknown. Report only while parked.</details>`;
    requestAnimationFrame(() => map.invalidateSize({ pan: false }));
  }
  $("roadDate").min = today;
  if (document.activeElement !== $("roadDate") || roadDate === null)
    $("roadDate").value = date;
  $("ruleLabel").textContent =
    rule === "P1" ? "P1 · Odd date" : "P2 · Even date";
  $("nowCurb").setAttribute(
    "aria-pressed",
    String(!roadDate && roadHour === null && !onlyReports),
  );
  $("observed").setAttribute("aria-pressed", String(onlyReports));
  $("hourlyCurb").value = h;
  const zoomed = map.getZoom() >= 16,
    center = map.getCenter(),
    bounds = map.getBounds();
  const list = parkingRules.sections
    .filter((p) => parkingRules.active(p.id, date))
    .map((p) => ({
      ...p,
      ...curbStatus(p, date, h),
      d: map.distance(p, center),
    }))
    .filter((p) => !onlyReports || p.fresh)
    .sort((a, b) => a.d - b.d);
  const visible = list.filter(
    (p) => zoomed && bounds.intersects(L.latLngBounds(p.geometry)),
  );
  const pick = visible.find((p) => p.id === selectedCurb) || visible[0];
  selectedCurb = pick?.id || null;
  streetInk.clearLayers();
  for (const p of visible) {
    const color = curbColors[p.v];
    const shape = L.polygon(p.geometry, {
      color,
      weight: p === pick ? 4 : 2.5,
      opacity: 1,
      fillOpacity: 0.48,
      smoothFactor: 0,
      className: "eligibleCurb",
    }).addTo(streetInk);
    shape.on("click", () => openCurb(p.id));
    if (p === pick)
      shape.bindTooltip(rule + " · " + curbText[p.v], {
        permanent: true,
        direction: "top",
        className: "curbTag",
        offset: [0, -8],
      });
    else shape.bindTooltip(escHub(p.name) + " · " + curbText[p.v]);
  }
  if (positionPin) positionPin.bringToFront();
  $("curbStatus").textContent =
    (cityNote ? cityNote + " · " : "") +
    (!online ? "Reports offline · " : "") +
    "Mapped rules only · Check signs and hours";
  const detail = $("roadDetail");
  const label = (p) =>
    '<b class=roadLabel style="--level:' +
    curbColors[p.v] +
    '">' +
    curbText[p.v] +
    "</b>";
  if (!pick) {
    const heading = onlyReports
      ? "No recent reports in view"
      : zoomed
        ? "No mapped " + rule + " sections here"
        : list.length + " mapped " + rule + " sections in Pune";
    detail.innerHTML =
      "<div class=curbIntro><b>" +
      heading +
      "</b>" +
      (list.length
        ? "<button id=jumpZone onclick=\"openCurb('" +
          list[0].id +
          "')\">Show nearest · " +
          cityDistance(center, list[0]) +
          "</button>"
        : '<button onclick="setRoadTime(null,null)">Show mapped sections</button>') +
      "</div>";
  } else {
    const report =
      date === today
        ? "<button id=reportCurb onclick=\"cityCheck('" +
          pick.id +
          "')\">Report now</button><button onclick=\"community('issue',{city:'" +
          pick.id +
          "'})\">Issue</button>"
        : "";
    detail.innerHTML = `<div class=curbIntro><div class=curbHeading><b>${escHub(pick.name)}</b>${label(pick)}</div><small>${pick.source} · ${hourWord(h)} IST</small>
 <div class=roadButtons>${report}<a target=_blank rel=noreferrer href="https://www.openstreetmap.org/way/${pick.id.slice(1)}">Source</a><a href="${navUrl(pick)}&travelmode=driving" target=_blank rel=noreferrer>Directions ↗</a></div></div>`;
  }
  $("roadList").innerHTML = list.length
    ? "<h3>Sections by distance from map centre</h3>" +
      list
        .filter((p) => p !== pick)
        .map(
          (p) =>
            `<button class=curbRow onclick="openCurb('${p.id}')"><span>${escHub(p.name)}<small>${cityDistance(center, p)} · ${p.source}</small></span>${label(p)}</button>`,
        )
        .join("")
    : "";
}
