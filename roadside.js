let roadside = true,
  roadHour = null,
  roadDate = null,
  onlyReports = false,
  selectedCurb = null;
const streetNames = [],
  streetInk = L.layerGroup().addTo(map);
const istHour = () => new Date(Date.now() + 19800000).getUTCHours();
const hourWord = (h) => (h % 12 || 12) + (h < 12 ? " am" : " pm");
const curbColors = ["#009967", "#efad00", "#e04440", "#3261c8"];
const curbText = ["Available", "Limited", "Full", "Mapped"];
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
  const requested = new URLSearchParams(location.search).get("curb");
  if (requested && parkingRules.active(requested)) openCurb(requested);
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
  if (onlyReports && !reports[id]) onlyReports = false;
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
  return { v: 3, source: "Vacancy unknown" };
}
function roadRefresh() {
  const panel = $("cityPanel"),
    today = parkingRules.today(),
    date = roadDate || today,
    h = roadHour ?? istHour(),
    rule = parkingRules.rule(date);
  if (!$("hourlyCurb")) {
    panel.innerHTML = `<div class=curbHeading><strong>Roadside parking</strong><small><button class="guideLink" onclick="parkingGuide()">Sources ↗</button></small></div>
 <div class=ruleDate><input type=date aria-label="Parking date in Pune" id=roadDate onchange="setRoadTime(this.value,roadHour??istHour())"><b id=ruleLabel></b></div>
 <div class=hourControls><button id=nowCurb onclick="setRoadTime(null,null)">Now</button><select id=hourlyCurb aria-label="Parking hour in Pune" onchange="setRoadTime(roadDate,this.value)">${Array.from({ length: 24 }, (_, i) => '<option value="' + i + '">' + hourWord(i) + " – " + hourWord((i + 1) % 24) + "</option>").join("")}</select><button id=observed onclick="setRoadTime(null,null,!onlyReports)">Reports only</button></div>
 <div class=curbLegend>${curbText.map((t, i) => '<span><i style="background:' + curbColors[i] + '"></i>' + t + "</span>").join("")}</div>
 <small id=curbStatus></small><div id=roadDetail></div><div id=roadList></div>
 <details class=roadHelp><summary>Where do these rules come from?</summary>Parking comes from explicit OpenStreetMap parking points, bays and side tags. A road tag identifies the side only. Entrances, signs and other local restrictions still apply. P1 uses odd calendar dates and P2 even dates in Pune. The map cannot verify current signs, hours or temporary bans. Colours show recent reports or an hourly trend from at least three dates. Blue indicates a parking feature with unknown vacancy. Only locations with a P1 or P2 label alternate by date. Report only while parked.</details>`;
    requestAnimationFrame(() => map.invalidateSize({ pan: false }));
  }
  $("roadDate").min = today;
  if (document.activeElement !== $("roadDate") || roadDate === null)
    $("roadDate").value = date;
  $("ruleLabel").textContent =
    rule === "P1" ? "P1 where signed" : "P2 where signed";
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
  if (!zoomed) overviewCurbs(list, bounds);
  for (const p of visible) {
    const shape = curbShape(p, p === pick).addTo(streetInk);
    shape.on("click", () => openCurb(p.id));
    if (p === pick)
      shape.bindTooltip(
        (p.rule || "Parking") +
          " · " +
          (p.v === 3 ? "Vacancy unknown" : curbText[p.v]),
        {
          permanent: true,
          direction: "top",
          className: "curbTag",
          offset: [0, -8],
        },
      );
    else shape.bindTooltip(escHub(p.name) + " · " + curbText[p.v]);
  }
  if (positionPin) positionPin.bringToFront();
  $("curbStatus").textContent =
    (cityNote ? cityNote + " · " : "") +
    (!online ? "Reports offline · " : "") +
    "IST · Blue = mapped, vacancy unknown";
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
        ? "No mapped roadside parking in view"
        : list.length +
          " mapped sections · " +
          list.filter((p) => p.rule).length +
          " on " +
          rule;
    detail.innerHTML =
      "<div class=curbIntro><b>" +
      heading +
      "</b>" +
      (list.length
        ? "<button id=jumpZone onclick=\"openCurb('" +
          list[0].id +
          "')\">Show nearest · " +
          escHub(list[0].name.split(" · ")[0]) +
          " · " +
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
    detail.innerHTML = `<div class=curbIntro><div class=curbHeading><b>${escHub(pick.name)}</b>${label(pick)}</div>${curbEvidence(pick)}<small>${pick.source} · ${hourWord(h)} IST</small>
 <div class=roadButtons>${report}<a href="${navUrl(pick)}&travelmode=driving" target=_blank rel=noreferrer>Directions ↗</a></div></div>`;
  }
  const priorScroll = $("roadList").scrollTop;
  const roadName = (p) => p.name.split(" · ")[0];
  const groups = new Map();
  for (const p of list) {
    const name = roadName(p);
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(p);
  }
  const unique = [...groups.values()]
    .map((items) => items[0])
    .filter((p) => !pick || roadName(p) !== roadName(pick));
  const areaNote = guideNear(center);
  const fallback =
    !onlyReports && zoomed && !pick
      ? puneSpots
          .filter((l) => ["yes", "permissive"].includes(l.access))
          .sort((a, b) => map.distance(center, a) - map.distance(center, b))[0]
      : null;
  if (fallback && (!list.length || map.distance(center, fallback) < list[0].d))
    detail.innerHTML +=
      "<button class=curbRow onclick=\"toggleRoadside();selectCity('" +
      fallback.id +
      "')\"><span>Closer off-street option<small>" +
      escHub(fallback.name) +
      "</small></span><b>" +
      cityDistance(center, fallback) +
      "</b></button>";
  if (areaNote) detail.innerHTML += areaNote;
  $("roadList").innerHTML = list.length
    ? "<h3>Nearby roads · nearest section</h3>" +
      unique
        .filter((p) => p !== pick)
        .map(
          (p) =>
            `<button class=curbRow onclick="openCurb('${p.id}')"><span>${escHub(roadName(p))}<small>${cityDistance(center, p)} · ${groups.get(roadName(p)).length} mapped · ${p.source}</small></span>${label(p)}</button>`,
        )
        .join("")
    : "";
  $("roadList").scrollTop = priorScroll;
}

// Counts on the overview refer to mapped sections, never a number of vacant spaces.
function overviewCurbs(list, bounds) {
  const groups = [];
  for (const p of list) {
    if (!bounds.contains(p)) continue;
    const pixel = map.latLngToContainerPoint(p);
    const group = groups.find((g) => pixel.distanceTo(g.pixel) < 48);
    if (group) group.items.push(p);
    else groups.push({ pixel, items: [p] });
  }
  for (const { items } of groups) {
    const p = items[0],
      count = items.length;
    const label = count > 1 ? count + " mapped sections" : p.name;
    const icon = L.divIcon({
      className: "curbCluster",
      iconSize: [36, 32],
      html: "<span>" + (count > 1 ? count : "P") + "</span>",
    });
    L.marker(p, { icon, title: label, alt: label })
      .bindTooltip(escHub(label))
      .on("click", () => {
        if (count === 1 || map.getZoom() >= 15) return openCurb(p.id);
        stopDrive();
        cityNote = "";
        selectedCurb = null;
        map.fitBounds(
          items.map((x) => [x.lat, x.lng]),
          { padding: [60, 95], maxZoom: 17, animate: false },
        );
      })
      .addTo(streetInk);
  }
}
function curbShape(p, pick) {
  const opts = {
    color: curbColors[p.v],
    weight: pick ? 5 : 3,
    opacity: 1,
    fillOpacity: 0.52,
    smoothFactor: 0,
    className: "eligibleCurb",
  };
  if (p.kind === "point")
    return L.circleMarker(p, {
      ...opts,
      radius: pick ? 9 : 6,
      fillOpacity: 0.92,
    });
  if (p.kind !== "lane") return L.polygon(p.geometry, opts);
  // Move the stroke toward the mapped side, relative to OSM way direction.
  const z = map.getZoom(),
    points = p.geometry.map((x) => map.project(x, z));
  const side = (p.side === "left" ? 1 : -1) * Math.min(13, 4 * 2 ** (z - 16));
  const coords = points.map((pt, i) => {
    const v = points[Math.min(points.length - 1, i + 1)].subtract(
      points[Math.max(0, i - 1)],
    );
    return map.unproject(
      pt.add(
        L.point(v.y, -v.x).multiplyBy(
          side / Math.max(0.01, Math.hypot(v.x, v.y)),
        ),
      ),
      z,
    );
  });
  return L.polyline(coords, { ...opts, weight: pick ? 7 : 4.5 });
}
function curbEvidence(p) {
  const kind =
    p.rule ||
    { point: "Mapped point", bay: "Parking bay", lane: "Mapped curb" }[p.kind];
  const source = p.id.split("_")[0];
  const href =
    "https://www.openstreetmap.org/" +
    (source[0] === "n" ? "node/" : "way/") +
    source.slice(1);
  const details = [
    kind,
    p.capacity ? p.capacity + " total spaces" : "",
    p.fee === "no" ? "No fee mapped" : "",
    p.rule ? "Check hours" : "Check access & signs",
  ]
    .filter(Boolean)
    .join(" · ");
  const study =
    source === "w355092440"
      ? ' · <a href="https://www.parisar.org/parisar-in-media/blogs/making-a-city-walkable-fix-the-parking" target=_blank rel=noreferrer>Bay study</a>'
      : "";
  return (
    "<small>" +
    details +
    ' · <a target=_blank rel=noreferrer href="' +
    href +
    '">Map source</a>' +
    study +
    "</small>"
  );
}
function parkingGuide() {
  openHub(
    "Published parking records",
    `<p>These sources document parking at street or neighbourhood level. They do not establish which bays are legal or empty now.</p>
 <h3>Where to check the signs</h3>
 <div class=guideItem><b>Viman Nagar</b><p>Traffic police introduced alternate-day parking on the stretches from Konark Nagar to CCD Chowk and from CCD Chowk toward Oakwood. Check the P1 or P2 boards for the side.</p><a target=_blank rel=noreferrer href="https://timesofindia.indiatimes.com/city/pune/traffic-cops-implement-p1/p2-parking-system-in-vimannagar/articleshow/84692569.cms">Traffic report · 2021 ↗</a></div>
 <div class=guideItem><b>Baner and Balewadi</b><p>The reported alternate-day zone runs from Park Xpress gate toward the municipal school. The stretch back toward Balewadi High Street was designated no parking.</p><a target=_blank rel=noreferrer href="https://www.punekarnews.in/pune-police-revise-parking-rules-in-baner-and-balewadi/">Traffic report · April 2025 ↗</a></div>
 <div class=guideItem><b>Aundh · DP Road</b><p>Parisar documented purpose-built parking bays and kerb extensions. Use marked bays and keep junctions clear.</p><a target=_blank rel=noreferrer href="https://www.parisar.org/parisar-in-media/blogs/making-a-city-walkable-fix-the-parking">Parisar study ↗</a> · <button id=seeAundh>View mapped bays</button></div>
 <h3>On-street survey · October 2024 report</h3>
 <p>Maha Metro's 12-hour surveys recorded parked vehicles in equivalent car spaces (ECS). These are historical observations, not capacity, free spaces or parking permissions.</p>
 ${[
   ["Katraj · Satara Road", 531],
   ["Vanaz Metro", 1006],
   ["Bajirao Road", 694],
   ["Laxmi Road", 1117],
   ["Magarpatta Road", 802],
   ["Balewadi High Street", 989],
 ]
   .map(
     ([name, n]) =>
       "<div class=surveyRow><span>" +
       name +
       "</span><b>" +
       n +
       " ECS</b></div>",
   )
   .join("")}
 <p><a target=_blank rel=noreferrer href="https://www.punemetrorail.org/download/Updation%20of%20CMP%20for%20PMR.pdf#page=143">Maha Metro · Table 2-58 ↗</a></p>`,
  );
  $("seeAundh").onclick = () => {
    modal.close();
    onlyReports = false;
    openCurb(
      parkingRules.sections.find((p) => p.id.startsWith("w355092440_")).id,
    );
  };
}

// Context only. Survey areas must never enter the bookable or live inventory.
function guideNear(center) {
  const hints = [
    [
      18.5668569,
      73.9117117,
      "Viman Nagar",
      "Check the alternate-day boards near CCD Chowk.",
    ],
    [
      18.5717801,
      73.7765732,
      "Balewadi",
      "Check P1/P2 signs toward the municipal school. No parking toward High Street.",
    ],
    [18.5629, 73.80272, "Aundh", "Use the marked bays on DP Road."],
    [
      18.5071853,
      73.8051948,
      "Vanaz",
      "Maha Metro surveyed parking near this station.",
    ],
    [
      18.51567,
      73.85629,
      "Laxmi Road",
      "Maha Metro surveyed this road. Check posted restrictions.",
    ],
    [
      18.4536792,
      73.8563196,
      "Katraj",
      "Maha Metro surveyed Satara Road near Katraj.",
    ],
    [18.51, 73.935, "Magarpatta", "Maha Metro surveyed Magarpatta Road."],
  ]
    .map(([lat, lng, title, body]) => ({
      title,
      body,
      d: map.distance(center, [lat, lng]),
    }))
    .sort((a, b) => a.d - b.d);
  const a = hints[0];
  if (map.getZoom() < 15 || a.d > 900) return "";
  return (
    '<button class=curbRow onclick="parkingGuide()"><span>' +
    a.title +
    " · Area guide<small>" +
    a.body +
    "</small></span>↗</button>"
  );
}
