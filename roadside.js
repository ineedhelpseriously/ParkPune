let roadside = true,
  roadHour = null,
  roadDate = null,
  onlyReports = false,
  selectedCurb = null;
const streetNames = [],
  streetInk = L.layerGroup().addTo(map);
const istHour = () => new Date(Date.now() + 19800000).getUTCHours();
const hourWord = (h) => (h % 12 || 12) + (h < 12 ? " am" : " pm");
const curbById = window.segmentLookup;
const streetTints = {
  blue: "#1769dc",
  yellow: "#e3a500",
  red: "#cf3744",
  grey: "#727f91",
};
const streetLabels = {
  blue: "Space likely",
  yellow: "Limited",
  red: "Full",
  grey: "No recent info",
};
let colourPilot = new URLSearchParams(location.search).get("colours") === "1";
let readings = new Map(),
  readAt = 0,
  pendingRead = false,
  readError = false,
  roadEta = 30;
function toggleRoadside() {
  chooseMap(roadside ? "garage" : "street");
}
function chooseMap(type) {
  roadside = type === "street";
  cityFilter = roadside || type === "garage" ? "" : type;
  cityFocus = selectedCurb = null;
  cityNote = "";
  $("mapLayer").textContent = roadside ? "Garages" : "Street";
  cityPins.clearLayers();
  streetInk.clearLayers();
  $("cityPanel").scrollTop = 0;
  cityRefresh();
  requestAnimationFrame(() => map.invalidateSize({ pan: false }));
}
function cityChips() {
  const key = roadside ? "street" : cityFilter || "garage";
  return (
    '<div class="cityFilters">' +
    [
      ["street", "Street"],
      ["garage", "Garage"],
      ["ev", "EV"],
      ["free", "Free today"],
    ]
      .map(
        ([id, text]) =>
          `<button aria-pressed="${key === id}" onclick="chooseMap('${id}')">${text}</button>`,
      )
      .join("") +
    "</div>"
  );
}
function loadColours() {
  if (
    !colourPilot ||
    !roadside ||
    !window.cityMode ||
    document.hidden ||
    pendingRead ||
    Date.now() - readAt < 19500 ||
    map.getZoom() < 16
  )
    return;
  pendingRead = true;
  fetch("/segments", { signal: AbortSignal.timeout(6000) })
    .then((r) => {
      if (!r.ok) throw Error();
      return r.json();
    })
    .then((d) => {
      readings = new Map(
        d.date === parkingRules.today() ? d.segments.map((p) => [p.id, p]) : [],
      );
      readError = false;
    })
    .catch(() => {
      readError = true;
      readings.clear();
    })
    .finally(() => {
      readAt = Date.now();
      pendingRead = false;
      if (roadside && window.cityMode) cityRefresh();
    });
}
function changeColours() {
  colourPilot = !colourPilot;
  readAt = 0;
  readings.clear();
  cityRefresh();
}
function roadStart() {
  $("citySearch").innerHTML = hubIcon("search") + "Where are you going?";
  window.actorReady?.then(() => cityRefresh());
  const requested = new URLSearchParams(location.search).get("curb");
  if (requested && curbById(requested)) openCurb(requested);
  addEventListener("community-reports", () => {
    if (roadside && window.cityMode) cityRefresh();
  });
  addEventListener("park-auth", () => {
    if (roadside && window.cityMode) cityRefresh();
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && window.cityMode && roadside) cityRefresh();
  });
  setInterval(loadColours, 20000);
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
      readings.clear();
      readAt = 0;
      if (roadDate && roadDate < today) roadDate = null;
      cityRefresh();
    }
    setTimeout(rollover, 86400000 - ((Date.now() + 19800000) % 86400000) + 50);
  }
  rollover();
}

function curbIssue() {
  const p = curbById(selectedCurb);
  community("issue", p ? (p.pilot ? { section: p.id } : { city: p.id }) : {});
}
function openCurb(id) {
  const p = curbById(id);
  if (!p) return;
  if (!roadside) chooseMap("street");
  stopDrive();
  cityNote = "";
  selectedCurb = id;
  $("cityPanel").scrollTop = 0;
  map.setView(p, Math.max(map.getZoom(), 18), { animate: false });
  cityRefresh();
}
const streetName = (p) => p.name.replace(/ · P[12]$/, "");
let arrivalRoad = null,
  previousStreetHtml = "";
function roadCard(p) {
  const rule = allowedSide(p.id),
    blocked = rule.allowed === false;
  const current = Date.now() - readAt < 45000 ? readings.get(p.id) : null;
  const opposite = p.pilot
    ? p.id.replace(/-[LR]-/, p.side === "left" ? "-R-" : "-L-")
    : null;
  const answers = (window.communityRecent || [])
    .filter(
      (a) =>
        a.section === p.id &&
        a.reply &&
        a.reply.at > Date.now() - 3600000 &&
        parkingRules.today(a.reply.at) === parkingRules.today(),
    )
    .sort((a, b) => b.reply.at - a.reply.at)
    .slice(0, 3);
  const latest = answers[0]?.reply;
  let status = "No recent info";
  if (blocked) status = "No parking today";
  else if (current?.color && current.color !== "grey")
    status = streetLabels[current.color] + " · " + current.ageMin + " min ago";
  else if (latest) status = states[latest.state] + " reported · " + age(latest);
  const guest = !window.actor || window.actor.role === "guest";
  const date = new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date());
  const ask = guest
    ? '<a href="/">Sign in to ask locals</a>'
    : `<select aria-label="Arrival in minutes" onchange="roadEta=Number(this.value)">${[15, 30, 60].map((n) => `<option value=${n} ${roadEta === n ? "selected" : ""}>In ${n} min</option>`).join("")}</select><button class="askHere" onclick="askLocals('${p.id}',roadEta)">Ask locals</button>`;
  const responses = answers
    .map(
      (a) =>
        `<small> ${states[a.reply.state]} · ${escHub(a.reply.crowd || "Rush unknown")} · ${age(a.reply)} · ${a.reply.verified ? "GPS + photo" : "Unverified"} ${a.proof ? `<button onclick="communityPhoto('${a.id}')">View photo</button>` : ""}</small>`,
    )
    .join("");
  const prompt =
    arrivalRoad === p.id && driving === null && !guest && !blocked
      ? `<div class="roadButtons"><small>Once parked, share what you saw</small><button onclick="arrivalSignal(0)">Spot found</button><button onclick="arrivalSignal(2)">No spot</button><button onclick="arrivalSignal(0)">Leaving</button></div>`
      : "";
  return `<div class=curbIntro><div class=curbHeading><b>${escHub(streetName(p))}</b>${opposite ? `<button onclick="openCurb('${opposite}')">Other side</button>` : ""}</div><strong>${status}</strong>
  <small>${date} · ${parkingRules.rule(parkingRules.today()) === "P1" ? "odd" : "even"} date · ${rule.note}</small>
  <div class=roadButtons>${blocked ? "" : ask}<a href="${navUrl(p)}&travelmode=driving" onclick="arrivalRoad='${p.id}';setTimeout(cityRefresh,100)" target=_blank rel=noreferrer>Navigate ↗</a></div>
  ${prompt}${responses}
  <small>Space isn't guaranteed. Report only when stopped.</small>
  ${p.pilot ? "<small>Community check only · Side restrictions unverified</small>" : curbEvidence(p)}
  ${rule.label ? "<small>Mapped " + rule.mappedOn + " · Signs unverified</small>" : ""}
  ${!blocked && window.curbHistory?.[p.id + ":" + istHour()] ? "<small>Typical this hour · " + states[window.curbHistory[p.id + ":" + istHour()][0]] + " · historical only</small>" : ""}
  </div>`;
}
async function arrivalSignal(state) {
  const id = arrivalRoad;
  if (!id) return;
  arrivalRoad = null;
  cityRefresh();
  try {
    await window.parkingSignal(id, state);
    cityNote = "Thanks. Your observation was shared.";
  } catch (e) {
    cityNote = e.message;
    arrivalRoad = id;
  }
  cityRefresh();
}
function roadRefresh() {
  loadColours();
  const panel = $("cityPanel"),
    center = map.getCenter(),
    zoomed = map.getZoom() >= 16,
    bounds = map.getBounds();
  const list = segmentList
    .map((p) => ({
      ...p,
      d: map.distance(center, p),
      ruleToday: allowedSide(p.id),
    }))
    .sort((a, b) => a.d - b.d);
  const visible = list.filter(
    (p) => zoomed && bounds.intersects(L.latLngBounds(p.geometry)),
  );
  const pick =
    visible.find((p) => p.id === selectedCurb) ||
    visible.find((p) => p.ruleToday.allowed !== false);
  selectedCurb = pick?.id || null;
  streetInk.clearLayers();
  const placed = [];
  for (const p of zoomed ? visible : list) {
    if (!bounds.contains(p) && !zoomed) continue;
    const disabled = p.ruleToday.allowed === false;
    const color =
      colourPilot && Date.now() - readAt < 45000 && p.ruleToday.allowed
        ? readings.get(p.id)?.color || "grey"
        : "grey";
    const label =
      escHub(streetName(p)) +
      " · " +
      (disabled
        ? "No parking today"
        : p.ruleToday.allowed
          ? streetLabels[color]
          : "Check signboards");
    if (zoomed && (colourPilot || p.rule)) {
      const shape = curbShape({ ...p, color, disabled }, p === pick).addTo(
        streetInk,
      );
      shape.bindTooltip(label).on("click", () => openCurb(p.id));
      continue;
    }
    const point = map.latLngToContainerPoint(p);
    if (
      (disabled && p !== pick) ||
      (p !== pick &&
        placed.some((pt) => point.distanceTo(pt) < (zoomed ? 48 : 76)))
    )
      continue;
    placed.push(point);
    const icon = L.divIcon({
      className: "curbCluster",
      iconSize: [32, 32],
      html:
        '<span class="' +
        (p === pick ? "selected" : "") +
        '">' +
        (disabled ? "×" : "S") +
        "</span>",
    });
    L.marker(p, {
      icon,
      title: streetName(p),
      alt: streetName(p),
      zIndexOffset: p === pick ? 1000 : 0,
    })
      .bindTooltip(label)
      .on("click", () => openCurb(p.id))
      .addTo(streetInk);
  }
  if (positionPin) positionPin.bringToFront();
  const nearby = new Map();
  for (const p of list) {
    if (p.ruleToday.allowed === false) continue;
    const street = streetName(p).split(" · ")[0];
    if (pick && street === streetName(pick).split(" · ")[0]) continue;
    if (!nearby.has(street)) nearby.set(street, p);
  }
  const rows = [...nearby]
    .slice(0, 8)
    .map(
      ([name, p], i) =>
        `<button ${i === 0 ? "id=jumpZone" : ""} class=curbRow onclick="openCurb('${p.id}')"><span>${escHub(name)}<small>${p.ruleToday.allowed ? "Alternate-day signs mapped" : "Check signboards"}</small></span><b>${cityDistance(center, p)}</b></button>`,
    )
    .join("");
  const legend = colourPilot
    ? `<div class="curbLegend">${Object.entries(streetLabels)
        .map(
          ([key, label]) =>
            '<span><i style="background:' +
            streetTints[key] +
            '"></i>' +
            label +
            "</span>",
        )
        .join(
          "",
        )}</div><small>Dashed · No parking today. Grey also marks unverified rules. ${!zoomed ? "Zoom in to see the pilot." : readError ? "Readings offline. Retrying…" : ""}</small>`
    : "";
  const scroll = panel.scrollTop;
  const html =
    cityChips() +
    `<div class=curbHeading><strong>Street parking</strong><button class=guideLink onclick="parkingGuide()">Sources ↗</button></div>
    ${cityNote ? "<small role=status>" + escHub(cityNote) + "</small>" : ""}
    ${pick ? roadCard(pick) : "<small>" + (zoomed ? "No street checks in view. " : "") + "Select an S pin or choose a nearby street to ask locals.</small>"}
    ${guideNear(center)}
    <button id=colourSwitch aria-pressed="${colourPilot}" onclick="changeColours()">Road colours · Pilot ${colourPilot ? "on" : "off"}</button>
    ${legend}<div id=roadList><h3>Near the map centre</h3>${rows}</div>`;
  if (previousStreetHtml !== html || !$("roadList")) {
    if (document.activeElement?.matches("#cityPanel select")) return;
    previousStreetHtml = html;
    panel.innerHTML = html;
    panel.scrollTop = scroll;
  }
}
function curbShape(p, pick) {
  const opts = {
    color: streetTints[p.color],
    dashArray: p.disabled ? "4 6" : undefined,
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
    (p.rule ? "Alternate dates" : "") ||
    { point: "Mapped point", bay: "Parking bay", lane: "Mapped roadside spot" }[
      p.kind
    ];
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
      "Check alternate-day signs toward the municipal school. No parking toward High Street.",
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
