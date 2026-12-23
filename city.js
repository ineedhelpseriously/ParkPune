// City discovery shares the existing Leaflet map and five-minute report feed.
window.cityMode = true;
window.puneSpots = [];
let destinations = [],
  cityFocus = null,
  driving = null,
  cityFilter = "",
  cityNote = "",
  cityLoaded = false;
function cityIssue() {
  if (roadside) return curbIssue();
  const nearest = puneSpots
    .filter(cityMatches)
    .sort(
      (a, b) =>
        map.distance(map.getCenter(), a) - map.distance(map.getCenter(), b),
    )[0];
  community(
    "issue",
    cityFocus || nearest ? { city: cityFocus || nearest.id } : {},
  );
}
const cityPins = L.layerGroup().addTo(map);
const pilotIds = ["n2273971079", "w1348639838", "w217431387"];
const citySpot = (id) => puneSpots.find((p) => p.id === id);
const cityReport = (p) =>
  online && reports[p.id]?.at > Date.now() - 300000 ? reports[p.id] : null;
const cityDistance = (origin, p) => {
  const d = map.distance(origin, p);
  return d < 1000 ? Math.round(d) + " m" : (d / 1000).toFixed(1) + " km";
};
function stopDrive() {
  if (driving !== null) navigator.geolocation.clearWatch(driving);
  driving = null;
  $("follow").innerHTML = hubIcon("navigation") + "Drive mode";
  icons();
  $("follow").classList.remove("tracking");
}
function exitCity() {
  if (!window.cityMode) return;
  window.cityMode = false;
  streetInk.clearLayers();
  stopDrive();
  document.body.classList.remove("city");
  cityPins.clearLayers();
  map.invalidateSize({ pan: false });
  pins.addTo(map);
  evLayer.addTo(map);
  lines.addTo(map);
  resetView();
}
function showPilot() {
  exitCity();
  choice = "all";
  $("bayKind").value = "";
  resetView();
  window.scrollTo(0, 0);
}
function enterCity() {
  roadside = true;
  selectedCurb = null;
  cityPins.clearLayers();
  $("mapLayer").textContent = "Parking lots";
  if (modal.open) modal.close();
  live = true;
  overview = true;
  window.cityMode = true;
  document.body.classList.add("city");
  pins.remove();
  evLayer.remove();
  lines.remove();
  stopDrive();
  cityFocus = null;
  cityFilter = "";
  cityNote = "";
  map.invalidateSize({ pan: false });
  map.setView([18.527, 73.858], innerWidth <= 600 ? 11.25 : 12.25, {
    animate: false,
  });
  window.scrollTo(0, 0);
  cityRefresh();
}
function toggleDrive() {
  selectedCurb = null;
  roadHour = null;
  roadDate = null;
  onlyReports = false;
  if (driving !== null) {
    stopDrive();
    cityNote = "Following paused";
    return cityRefresh();
  }
  if (!navigator.geolocation) {
    cityNote = "GPS unavailable. Search a location instead.";
    return cityRefresh();
  }
  cityFocus = null;
  cityFilter = "";
  cityNote = "Locating you…";
  $("follow").textContent = "Stop following";
  $("follow").classList.add("tracking");
  cityRefresh();
  driving = navigator.geolocation.watchPosition(
    ({ coords }) => {
      if (driving === null) return;
      me = [coords.latitude, coords.longitude];
      if (!positionPin)
        positionPin = L.circleMarker(me, {
          radius: 9,
          color: "white",
          weight: 4,
          fillColor: "#1762f4",
          fillOpacity: 1,
        }).addTo(map);
      positionPin.setLatLng(me).bringToFront();
      cityNote =
        "GPS ±" +
        Math.round(coords.accuracy) +
        " m · Use controls only when stopped";
      map.setView(me, Math.max(roadside ? 17 : 15, map.getZoom()), {
        animate: false,
      });
      cityRefresh();
    },
    () => {
      stopDrive();
      cityNote = "Location unavailable. Allow GPS access or search Pune.";
      cityRefresh();
    },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 18000 },
  );
}
function selectCity(id) {
  const p = citySpot(id);
  if (!p) return;
  modal.close();
  stopDrive();
  cityNote = "";
  cityFocus = id;
  map.setView(p, Math.max(16, map.getZoom()), { animate: false });
  cityRefresh();
}
function findArea(i) {
  modal.close();
  stopDrive();
  cityFocus = null;
  cityFilter = "";
  cityNote = "";
  selectedCurb = null;
  map.setView(destinations[i], roadside ? 17 : 15, { animate: false });
  cityRefresh();
}
function findStreet(i) {
  modal.close();
  stopDrive();
  selectedCurb = null;
  cityNote = "";
  map.setView(streetNames[i], 17, { animate: false });
  cityRefresh();
}
function citySearch() {
  openHub(
    "Search Pune",
    '<input id=term type=search placeholder="Neighbourhood, street or landmark" aria-label="Search Pune"><p>Choose a destination to see parking nearby.</p><div id=matchesList></div>',
  );
  $("term").oninput = () => {
    const q = $("term").value.trim().toLowerCase().replaceAll(" ", "");
    const rows = [
      ...(roadside
        ? parkingRules.sections
            .filter((p) =>
              parkingRules.active(p.id, roadDate || parkingRules.today()),
            )
            .filter((p, i, a) => a.findIndex((x) => x.name === p.name) === i)
            .map((p) => ({
              ...p,
              fn: "modal.close();openCurb('" + p.id + "')",
              label: "Roadside",
            }))
        : []),
      ...destinations.map((p, i) => ({
        ...p,
        fn: "findArea(" + i + ")",
        label: "Area",
      })),
      ...(roadside
        ? streetNames.map((p, i) => ({
            ...p,
            fn: "findStreet(" + i + ")",
            label: "Street",
          }))
        : puneSpots.map((p) => ({
            ...p,
            fn: "selectCity('" + p.id + "')",
            label: "Parking",
          }))),
    ];
    const key = (p) =>
      [p.name, p.area || ""].join("").toLowerCase().replaceAll(" ", "");
    $("matchesList").innerHTML =
      rows
        .filter((p) => key(p).includes(q))
        .sort(
          (a, b) =>
            key(a).indexOf(q) - key(b).indexOf(q) ||
            Number(b.label === "Roadside") - Number(a.label === "Roadside") ||
            a.name.localeCompare(b.name),
        )
        .slice(0, 35)
        .map(
          (p) =>
            '<button class=hubRow onclick="' +
            p.fn +
            '">' +
            escHub(p.name) +
            "<small>" +
            p.label +
            " ↗</small></button>",
        )
        .join("") ||
      "<p>No match in the Pune directory. Move the map to your destination.</p>";
  };
  $("term").oninput();
  $("term").focus();
}
function setCityFilter(value) {
  cityFilter = value;
  cityFocus = null;
  cityRefresh();
}
function cityMatches(p) {
  if (cityFilter === "fresh") return !!cityReport(p);
  if (cityFilter === "free") return p.fee === "no";
  if (cityFilter === "public") return ["yes", "permissive"].includes(p.access);
  return true;
}
function cityMarkers(points) {
  cityPins.clearLayers();
  const groups = new Map();
  const z = map.getZoom();
  for (const p of points) {
    if (!map.getBounds().pad(0.2).contains(p)) continue;
    const v = map.project(p, z);
    const key =
      z >= 16 || cityReport(p) || p.id === cityFocus
        ? p.id
        : Math.floor(v.x / 55) + "," + Math.floor(v.y / 55);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  for (const group of groups.values()) {
    const p = group[0],
      cluster = group.length > 1,
      bounds = L.latLngBounds(group.map((x) => [x.lat, x.lng]));
    const r = cityReport(p),
      colour = cluster ? "#1749bb" : r ? colors[r.state] : "#466180";
    const marker = L.marker(bounds.getCenter(), {
      title: cluster ? group.length + " mapped sites" : p.name,
      zIndexOffset: p.id === cityFocus ? 1000 : 0,
      icon: L.divIcon({
        className:
          "cityMarker" +
          (p.id === cityFocus ? " chosen" : "") +
          (cluster ? " group" : ""),
        iconSize: [34, 34],
        html:
          '<b style="background:' +
          colour +
          '">' +
          (cluster ? group.length : "P") +
          "</b>",
      }),
    }).addTo(cityPins);
    marker.on("click", () => {
      if (!cluster) return selectCity(p.id);
      stopDrive();
      cityNote = "";
      cityFocus = null;
      map.setView(bounds.getCenter(), Math.min(16, z + 2));
    });
  }
}
function cityRefresh() {
  if (!window.cityMode) return;
  if (roadside) return roadRefresh();
  const origin = cityFocus && me ? me : map.getCenter();
  const points = puneSpots
    .filter(cityMatches)
    .sort((a, b) => map.distance(origin, a) - map.distance(origin, b));
  cityMarkers(points);
  const selected = citySpot(cityFocus),
    p = selected || points[0];
  const panel = $("cityPanel");
  const intro =
    "<div class=cityTitle><strong>" +
    (driving !== null ? "Near you" : "Parking in Pune") +
    "</strong><small>" +
    points.length +
    " mapped</small></div>";
  const filters =
    "<div class=cityFilters>" +
    [
      ["", "All"],
      ["fresh", "Reported"],
      ["public", "Public access"],
      ["free", "No fee"],
    ]
      .map(
        ([value, label]) =>
          '<button aria-pressed="' +
          (cityFilter === value) +
          '" onclick="setCityFilter(\'' +
          value +
          "')\">" +
          label +
          "</button>",
      )
      .join("") +
    "</div>";
  const note =
    "<small id=cityNote role=status>" +
    escHub(
      cityNote ||
        (cityFocus && me
          ? "From last GPS position · straight-line distances"
          : "") ||
        (!online
          ? "Reports offline · availability unknown"
          : "From map centre · straight-line distances"),
    ) +
    "</small>";
  if (!p) {
    panel.innerHTML =
      intro +
      filters +
      note +
      "<p>" +
      (!cityLoaded
        ? "Loading Pune parking…"
        : "No matching sites. Reports expire after 5 minutes.") +
      "</p>";
    return;
  }
  const r = cityReport(p),
    i = pilotIds.indexOf(p.id);
  const status = (x) =>
    cityReport(x)
      ? '<b class=cityState style="--dot:' +
        colors[cityReport(x).state] +
        '">' +
        states[cityReport(x).state] +
        " · " +
        age(cityReport(x)) +
        "</b>"
      : "<span>Availability unknown</span>";
  const fee =
    p.fee === "yes" ? "Paid" : p.fee === "no" ? "No fee mapped" : "Fee unknown";
  const access =
    p.access === "customers"
      ? "Customers only"
      : p.access === "unknown"
        ? "Check access"
        : p.access === "permissive"
          ? "Permissive access"
          : "Public access";
  const nearest = selected ? 0 : map.distance(origin, p);
  const card = `<div class=cityCard><div class=cityName><strong>${escHub(p.name)}</strong><b>${selected && !me ? "Selected" : cityDistance(origin, p)}</b></div>
 <div class=cityInfo>${status(p)} · ${fee} · ${access}</div>
 <div class=cityActions><a rel=noreferrer target=_blank href="${navUrl(p)}&travelmode=driving&dir_action=navigate">↗ Google Maps</a><button onclick="cityCheck('${p.id}')">Update</button><button onclick="community('issue',{city:'${p.id}'})">Issue</button>${i < 0 ? "" : '<button onclick="goLot(' + i + ')">Book demo</button>'}</div></div>`;
  const list = points
    .filter((x) => x !== p)
    .slice(0, 10)
    .map(
      (x) =>
        `<button class=cityRow onclick="selectCity('${x.id}')"><span>${escHub(x.name)}<small>${status(x)}</small></span><b>${cityDistance(origin, x)}</b></button>`,
    )
    .join("");
  const scroll = panel.querySelector(".cityList")?.scrollTop || 0;
  panel.innerHTML =
    intro +
    filters +
    note +
    (nearest > 3500
      ? "<small class=cityWarning>No closer matching sites mapped within 3.5 km.</small>"
      : "") +
    card +
    "<div class=cityList>" +
    list +
    "</div><small class=citySource>OpenStreetMap · Locations approximate. Check signs. Reports expire after 5 min.</small>";
  panel.querySelector(".cityList").scrollTop = scroll;
}
function cityCheck(id) {
  const p = citySpot(id) || curbById(id);
  if (!p || (roadside && !parkingRules.active(id))) return;
  openHub(
    "Update availability",
    "<h3>" +
      escHub(p.name) +
      "</h3><p>Only report while parked. This observation is shared for 5 minutes.</p><div class=row>" +
      states
        .map((s, k) => '<button data-level="' + k + '">' + s + "</button>")
        .join("") +
      "</div>",
  );
  for (const btn of modal.querySelectorAll("[data-level]"))
    btn.onclick = async () => {
      for (const b of modal.querySelectorAll("[data-level]")) b.disabled = true;
      if (await sync({ id, state: Number(btn.dataset.level) })) {
        if (roadside) {
          roadHour = null;
          roadDate = null;
          selectedCurb = id;
        }
        modal.close();
        cityRefresh();
      } else {
        hubMessage(
          "Could not update. Check today’s parking rule and try again.",
        );
        btn.disabled = false;
      }
    };
}
map.on("dragstart", () => {
  if (window.cityMode) {
    stopDrive();
    selectedCurb = null;
    cityFocus = null;
    cityNote = "";
  }
});
map.on("moveend", cityRefresh);
addEventListener("park-auth", () => window.communityReset?.());
enterCity();
roadStart();
Promise.all(
  ["pune-spots", "pune-places"].map((name) =>
    fetch("/" + name + ".json").then((r) => r.json()),
  ),
)
  .then(([spots, areas]) => {
    window.puneSpots = spots.filter(parkingRules.offStreet);
    destinations = areas.places;
    for (const [i, id] of pilotIds.entries())
      citySpot(id).name = locationsData[i].name;
    cityLoaded = true;
    cityRefresh();
  })
  .catch(() => {
    cityLoaded = true;
    cityNote = "Directory unavailable. Reload to retry.";
    cityRefresh();
  });
