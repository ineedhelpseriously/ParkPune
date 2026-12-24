// Driver services. No precise location or parking notes leave this browser.
localStorage.parkDevice ||=
  crypto.randomUUID?.() ||
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
const escHub = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const hubIcon = (s) => '<i data-lucide="' + s + '"></i>';
let hubData = { chargers: [], offers: [], plans: [], passes: [], disputes: [] },
  me,
  positionPin,
  carPin,
  evLayer = L.layerGroup().addTo(map);
let evPrefs = { connector: "", price: "", status: "" };
function openHub(title, html) {
  view = null;
  closeAccess();
  show(
    title,
    '<div class="hubContent">' +
      html +
      '<p id="hubMessage" role="status"></p></div>',
  );
  modal.scrollTop = 0;
}
function hubMessage(s) {
  if ($("hubMessage")) $("hubMessage").textContent = s;
}
async function operations(op = "list", fields = {}) {
  const response = await fetch("/operations", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-room": location.hash.slice(1),
    },
    body: JSON.stringify({
      op,
      device: localStorage.parkDevice,
      scope: "mine",
      ...fields,
    }),
    signal: AbortSignal.timeout(12000),
  });
  const d = await response.json();
  if (!response.ok)
    throw Error(d.error || "Unable to load parking services. Please retry.");
  if (op === "list") {
    hubData = d;
    drawChargers();
  }
  return d;
}
function toolsMenu() {
  const items = [
    ["map", "Pune map", "enterCity()"],
    ["warehouse", "Garage booking", "modal.close();showPilot()"],
    ["map-pinned", "PMC issue map", "community('pmc')"],
    ["map-pin", "Near me", "locateUser()"],
    ["car", "My car", "myCar()"],
    ["ticket", "My bookings", "tickets()"],
    ["wallet", "Demo wallet", "showWallet()"],
    ["plug-zap", "EV chargers", "chargers()"],
    ["calendar-range", "Monthly passes", "passes()"],
    ["messages-square", "Nearby requests", "community('nearby')"],
    ["award", "Points & badges", "community('points')"],
    [
      "flag",
      "Report an issue",
      "window.cityMode?cityIssue():community('issue',{i:activeSite})",
    ],
    ["inbox", "Issue inbox", "community('inbox')"],
    ["badge-indian-rupee", "Payment disputes", "openDispute()"],
    ["info", "About ParkPune", "info()"],
  ];
  const roles = [
    ["panels-top-left", "Garage studio", "staffLink('admin.html')"],
    ["scan-line", "Attendant", "staffLink('gate.html')"],
    ["chart-column", "Operations", "staffLink('operations.html')"],
    ["shield-check", "Moderation", "community('moderation')"],
  ];
  const grid = (rows) =>
    '<div class="toolGrid">' +
    rows
      .map(
        ([icon, label, fn]) =>
          `<button onclick="${fn}">${hubIcon(icon)}${label}</button>`,
      )
      .join("") +
    "</div>";
  openHub(
    "Parking services",
    grid(
      items.filter(([icon]) =>
        [
          "map",
          "warehouse",
          "car",
          "map-pin",
          "ticket",
          "messages-square",
          "flag",
        ].includes(icon),
      ),
    ) +
      (window.actor?.role === "guest"
        ? ""
        : "<details><summary>Advanced</summary>" +
          grid(
            items.filter(
              ([icon]) =>
                ![
                  "map",
                  "warehouse",
                  "car",
                  "map-pin",
                  "ticket",
                  "messages-square",
                  "flag",
                ].includes(icon),
            ),
          ) +
          "</details>") +
      (window.actor?.role === "admin"
        ? "<h3>Administration</h3>" + grid(roles)
        : ""),
  );
}
function geo() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation)
      return reject(
        Error("Location unavailable. Select a parking site instead."),
      );
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve([coords.latitude, coords.longitude]),
      () =>
        reject(
          Error(
            "Location unavailable. Allow location access or select a parking site.",
          ),
        ),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  });
}
function distanceTo(l) {
  if (!me) return "";
  const d = map.distance(me, [l.lat, l.lng]);
  return d < 1000 ? Math.round(d) + " m" : (d / 1000).toFixed(1) + " km";
}
function navUrl(l) {
  return (
    "https://www.google.com/maps/dir/?api=1&destination=" + l.lat + "," + l.lng
  );
}
function navigateLink(l) {
  return (
    '<a class=routeLink rel="noreferrer" target="_blank" href="' +
    navUrl(l) +
    '">' +
    hubIcon("navigation") +
    " Directions</a>"
  );
}
async function locateUser() {
  if (window.cityMode) {
    modal.close();
    if (driving === null) toggleDrive();
    return;
  }
  try {
    me = await geo();
    if (positionPin) positionPin.remove();
    positionPin = L.circleMarker(me, {
      radius: 8,
      color: "white",
      fillColor: "#1d4ed8",
      fillOpacity: 1,
    })
      .addTo(map)
      .bindTooltip("You are here");
    modal.close();
    overview = true;
    map.setView(me, 15);
    refreshLots();
    if (map.distance(me, [18.52, 73.842]) > 5000)
      positionPin
        .bindPopup(
          "Outside the booking pilot. Choose Pune map for nearby parking.",
        )
        .openPopup();
  } catch (e) {
    searchPune();
    hubMessage(e.message);
  }
}
function searchPune() {
  if (window.cityMode) return citySearch();
  openHub(
    "Find parking",
    `<div class=row><input id=term type=search placeholder="Road, garage or landmark" aria-label="Search pilot area"><button onclick="locateUser()">${hubIcon("locate-fixed")} Near me</button></div><p>Shivajinagar pilot · Straight-line distances with location enabled</p><div id=matchesList></div>`,
  );
  const items = [
    ...locationsData.map((l, i) => ({ ...l, act: "goLot(" + i + ")" })),
    {
      name: "FC Road · Fergusson College",
      lat: 18.523,
      lng: 73.841,
      act: "goStreet('fc')",
    },
    {
      name: "JM Road · Sambhaji Udyan",
      lat: 18.521,
      lng: 73.846,
      act: "goStreet('jm')",
    },
    {
      name: "Deccan Gymkhana",
      lat: 18.5164,
      lng: 73.842,
      act: "goStreet('jm',18.5164,73.842)",
    },
    {
      name: "Vaishali",
      lat: 18.52085,
      lng: 73.8412,
      act: "goStreet('fc',18.52085,73.8412)",
    },
  ];
  if (me) items.sort((a, b) => map.distance(me, a) - map.distance(me, b));
  $("term").oninput = () => {
    const rows = items.filter((o) =>
      (o.name + " " + (o.road || ""))
        .toLowerCase()
        .includes($("term").value.trim().toLowerCase()),
    );
    $("matchesList").innerHTML =
      rows
        .map(
          (l) =>
            `<button class=hubRow onclick="${l.act}">${escHub(l.name)}<small>${distanceTo(l)} ↗</small></button>`,
        )
        .join("") || "<p>No matching pilot location.</p>";
  };
  $("term").oninput();
  $("term").focus();
}
function goStreet(k, lat, lng) {
  modal.close();
  focusRoad(k);
  if (lat) map.setView([lat, lng], 17);
}
function goLot(i, ev = false) {
  window.exitCity?.();
  if (!garages[i])
    return hubMessage("Garage inventory has not loaded. Try again.");
  choice = ev ? "ev" : "all";
  $("bayKind").value = ev ? "EV" : "";
  activeSite = i;
  lastFloor = null;
  overview = true;
  map.setView([locationsData[i].lat, locationsData[i].lng], 17);
  render();
  openLot(i);
}
function carRecord() {
  try {
    return JSON.parse(localStorage.savedCar || "null");
  } catch {
    return null;
  }
}
function trackCar() {
  const c = carRecord();
  if (!c) {
    $("carTime").textContent = "";
    carPin?.remove();
    carPin = null;
    return;
  }
  if (!carPin)
    carPin = L.marker([c.lat, c.lng], {
      icon: L.divIcon({
        className: "carMark",
        html: "CAR",
        iconSize: [44, 28],
      }),
    })
      .on("click", myCar)
      .addTo(map);
  const mins = Math.ceil((c.until - Date.now()) / 60000);
  $("carTime").textContent = mins > 0 ? mins + "m" : "Due";
  if (mins <= 0 && !c.notified) {
    c.notified = true;
    localStorage.savedCar = JSON.stringify(c);
    const notice = document.createElement("button");
    notice.className = "parkNotice";
    notice.textContent = "Parking timer ended · View car";
    notice.onclick = () => {
      notice.remove();
      myCar();
    };
    document.body.append(notice);
    if (window.Notification && Notification.permission === "granted")
      try {
        new Notification("ParkPune", { body: "Your parking timer has ended." });
      } catch {}
  }
}
function saveCar(
  i = activeSite,
  f = 0,
  num = "",
  until = Date.now() + 3600000,
) {
  const l = locationsData[i] || locationsData[0];
  openHub(
    "Save my car",
    `<label>Parking location<select id=carLot><option value=gps>Use current GPS position</option><option value=map>Map center</option>${locationsData.map((s, j) => '<option value="' + j + '">' + escHub(s.name) + "</option>").join("")}</select></label>
 <label>Floor, bay or landmark<input maxlength=100 id=carNote value="${num ? "Floor " + (f + 1) + " · Bay " + Number(num) : ""}" placeholder="e.g. opposite gate 2"></label>
 <label>Remind me in minutes<input id=carMinutes type=number min=1 max=43200 value="${Math.max(1, Math.ceil((until - Date.now()) / 60000))}"></label>
 <p>Saved on this browser. Keep this page open for timer alerts. Allow browser notifications for a desktop reminder. Saving replaces the previous pin.</p><button class=primary id=saveCarPin>Save location and timer</button>`,
  );
  $("carLot").value = String(locationsData.indexOf(l));
  $("saveCarPin").onclick = async () => {
    if (window.Notification && Notification.permission === "default")
      Notification.requestPermission().catch(() => {});
    const mins = +$("carMinutes").value,
      which = $("carLot").value;
    if (!Number.isInteger(mins) || mins < 1 || mins > 43200)
      return hubMessage("Choose 1 to 43,200 minutes.");
    try {
      const spot = locationsData[+which],
        center = map.getCenter();
      const [lat, lng] =
        which === "gps"
          ? await geo()
          : which === "map"
            ? [center.lat, center.lng]
            : [spot.lat, spot.lng];
      localStorage.savedCar = JSON.stringify({
        lat,
        lng,
        note: $("carNote").value,
        title: spot?.name || "Saved position",
        until: Date.now() + mins * 60000,
      });
      carPin?.remove();
      carPin = null;
      trackCar();
      myCar();
    } catch (e) {
      hubMessage(e.message);
    }
  };
}
function myCar() {
  const c = carRecord();
  if (!c) return saveCar();
  openHub(
    "My car",
    `<h3>${escHub(c.title)}</h3><p>${escHub(c.note)}</p><p>Timer · ${new Date(c.until).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST</p>
 <div class=row><button id=showCar class=primary>Show on map</button>${navigateLink(c)}</div><div class=row><button onclick="saveCar()">Replace</button><button id=clearCar>Clear pin</button></div>`,
  );
  $("showCar").onclick = () => {
    modal.close();
    if (window.cityMode) {
      stopDrive();
      cityFocus = null;
      cityNote = "";
    }
    map.setView([c.lat, c.lng], 18);
  };
  $("clearCar").onclick = () => {
    localStorage.removeItem("savedCar");
    trackCar();
    modal.close();
  };
}

function filteredEV() {
  return hubData.chargers.filter(
    (c) =>
      c.active &&
      (!evPrefs.connector || evPrefs.connector === c.connector) &&
      (!evPrefs.price || c.price <= +evPrefs.price) &&
      (!evPrefs.status || evPrefs.status === c.status),
  );
}
function drawChargers() {
  evLayer.clearLayers();
  if (choice === "ev")
    for (const c of filteredEV()) {
      L.marker([c.lat, c.lng], {
        title: c.name,
        icon: L.divIcon({
          html: "⚡ ₹" + c.price,
          className: "chargePin" + (c.status === "Working" ? " good" : ""),
          iconSize: [62, 28],
          iconAnchor: [31, 49],
        }),
      })
        .on("click", chargers)
        .addTo(evLayer);
    }
  if (!$("evResults")) return;
  $("evResults").innerHTML =
    filteredEV()
      .map(
        (c) =>
          `<section class=hubCard><b>${escHub(c.name)} · ${escHub(c.status)}</b><p>${escHub(c.connector)} · ₹${c.price}/kWh · ${distanceTo(c)}</p><div class=row><button data-ev="${c.i}">View EV bays</button>${navigateLink(c)}<button data-fault="${escHub(c.id)}">Report</button></div></section>`,
      )
      .join("") || "<p>No matching chargers.</p>";
  $("evResults").onclick = (e) => {
    const { ev, fault } = e.target.closest("button")?.dataset || {};
    if (ev) goLot(+ev, true);
    if (fault) {
      const c = hubData.chargers.find((c) => c.id === fault);
      modal.close();
      community("issue", { i: c.i, charger: c.name });
    }
  };
  icons();
}
async function chargers() {
  window.exitCity?.();
  choice = "ev";
  $("bayKind").value = "EV";
  refreshLots();
  openHub("EV chargers", "<p>Loading stations…</p>");
  try {
    await operations();
    if (!$("hubMessage") || !modal.open) return;
    const select = (key, title, values) =>
      "<label>" +
      title +
      '<select id="ev' +
      key +
      '"><option value="">All</option>' +
      [...new Set(values)]
        .map((v) => "<option>" + escHub(v) + "</option>")
        .join("") +
      "</select></label>";
    openHub(
      "EV chargers",
      "<div class=row>" +
        select(
          "connector",
          "Plug",
          hubData.chargers.map((c) => c.connector),
        ) +
        "<label>Max ₹/kWh<input min=0 type=number id=evprice></label>" +
        select("status", "Status", ["Working", "In use", "Out of order"]) +
        '</div><p>Demo status · Booking an EV bay does not reserve a charger.</p><div id=evResults></div><button onclick="modal.close()">View filtered map</button>',
    );
    for (const k in evPrefs) {
      const input = $("ev" + k);
      input.value = evPrefs[k];
      input.oninput = () => {
        evPrefs[k] = input.value;
        drawChargers();
      };
    }
    drawChargers();
  } catch (e) {
    hubMessage(e.message);
  }
}
const hubName = (i) =>
  escHub(
    locationsData[i]?.name ||
      hubData.lots?.find((l) => l.i === i)?.name ||
      "Garage",
  );
async function passes() {
  openHub("Monthly passes", "<div id=passList>Loading…</div>");
  try {
    const d = await operations();
    if (!$("passList")) return;
    $("passList").innerHTML =
      "<p>30 days of walk-in access on this device, subject to capacity. Demo payment only.</p>" +
      d.passes
        .map(
          (p) =>
            `<section class=hubCard><b>${hubName(p.i)}</b><h3>${p.active ? p.id.slice(0, 8).toUpperCase() : "Inactive"}</h3>₹${p.price} · Ends ${new Date(p.end).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}</section>`,
        )
        .join("") +
      d.plans
        .filter(
          (p) => p.enabled && !d.passes.some((r) => r.active && r.i === p.i),
        )
        .map(
          (p) =>
            `<button class=hubRow onclick="buyPass(${p.i},${p.price})">${hubName(p.i)} <b>₹${p.price} ↗</b></button>`,
        )
        .join("") +
      "<h3>Local offers</h3>" +
      d.offers
        .map(
          (o) =>
            "<p>" +
            hubName(o.i) +
            " · " +
            escHub(o.name) +
            " · <b>" +
            escHub(o.code) +
            "</b></p>",
        )
        .join("");
  } catch (e) {
    hubMessage(e.message);
  }
}
function buyPass(i, price) {
  openHub(
    "Confirm pass",
    "<p>" +
      hubName(i) +
      ' · 30 days from today. No money will be charged.</p><div class=row><button onclick="passes()">Back</button><button class=primary id=payPass>Pay ₹' +
      price +
      " · Demo UPI</button></div>",
  );
  $("payPass").onclick = async (e) => {
    e.currentTarget.disabled = true;
    try {
      await operations("purchase", { i, price });
      passes();
    } catch (err) {
      hubMessage(err.message);
    }
  };
}
async function openDispute(i = activeSite, reference = "", amount = 0) {
  openHub(
    "Payment disputes",
    `<form id=caseForm><label>Garage<select id=disLot>${locationsData.map((l, j) => '<option value="' + j + '">' + hubName(j) + "</option>").join("")}</select></label><label>Payment reference<input required id=disRef maxlength=64 value="${escHub(reference)}"></label><label>Amount ₹<input type=number id=disAmount required min=0 max=1000000 step=.01 value="${Number(amount)}"></label><label>Reason<input required maxlength=320 id=disReason placeholder="Describe the demo charge"></label><button class=primary>Submit for review</button></form><h3>My cases</h3><div id=cases></div>`,
  );
  $("disLot").value = i;
  $("caseForm").onsubmit = async (e) => {
    e.preventDefault();
    try {
      await operations("dispute", {
        i: +$("disLot").value,
        reference: $("disRef").value,
        amount: +$("disAmount").value,
        reason: $("disReason").value,
      });
      openDispute();
    } catch (err) {
      hubMessage(err.message);
    }
  };
  try {
    const d = await operations();
    if ($("cases"))
      $("cases").innerHTML =
        d.disputes
          .map(
            (t) =>
              "<p>" +
              escHub(t.reference) +
              " · " +
              escHub(t.status) +
              " " +
              escHub(t.note) +
              "</p>",
          )
          .join("") || "No cases yet.";
  } catch (e) {
    hubMessage(e.message);
  }
}
function floorLimit(g, f) {
  const stat = g.liveFloors[f];
  if (g.floors[f].mode !== "reserved") return 0;
  const a = live ? Date.now() : start(),
    z = live ? a + 1 : end(),
    h = ((a + 19800000) % 86400000) / 3600000;
  if (
    h < g.opens ||
    ((g.opens || g.closes !== 24) && h + (z - a) / 3600000 > g.closes)
  )
    return 0;
  if (live) return stat.status === "Full" ? 0 : stat.capacity - stat.occupied;
  return stat.capacity;
}
function countsFor(g) {
  return g.floors.map((floor, f) =>
    Math.min(
      floorLimit(g, f),
      floor.bays.filter((b) => availableNow(b, g)).length,
    ),
  );
}
function totalFree(g) {
  return countsFor(g).reduce((a, b) => a + b, 0);
}
function forecast(i) {
  const g = garages[i];
  openHub(
    "Parking outlook",
    "<b>" +
      hubName(i) +
      '</b><label>Day in Pune<input type=date id=forecastDay min="' +
      now().slice(0, 10) +
      '" value="' +
      (live ? now().slice(0, 10) : $("day").value) +
      '"></label><div id=hoursOut></div><p>Estimated demand from typical peak hours, bookings and recent visits. Current occupancy is included for this hour. Demo only.</p><h3>Other garages</h3>' +
      garages
        .map((s, j) =>
          i === j
            ? ""
            : '<button class=hubRow onclick="goLot(' +
              j +
              ')">' +
              hubName(j) +
              "<b>" +
              totalFree(s) +
              " free</b></button>",
        )
        .join(""),
  );
  $("forecastDay").oninput = () => {
    const day = Date.parse($("forecastDay").value + "T00:00:00+05:30");
    if (!Number.isFinite(day)) return;
    const cap = Math.max(
      1,
      g.liveFloors.reduce((a, b) => a + b.capacity, 0),
    );
    const local = (t) => new Date(t + 19800000),
      dow = local(day).getUTCDay();
    let rows = "";
    for (let h = g.opens; h < g.closes; h++) {
      const a = day + h * 3600000,
        z = a + 3600000;
      const booked = g.bookings.filter((t) => t.a < z && t.end > a).length;
      const past = g.history.filter(
        (t) =>
          t.arrivedAt &&
          local(t.a).getUTCDay() === dow &&
          local(t.a).getUTCHours() === h,
      ).length;
      const current = a <= Date.now() && Date.now() < z;
      const load = current
        ? g.liveFloors.reduce(
            (a, b) => a + (b.status === "Full" ? b.capacity : b.occupied),
            0,
          ) / cap
        : Math.min(
            1,
            (h >= 17 && h < 21
              ? [0, 6].includes(dow)
                ? 0.85
                : 0.7
              : h >= 10 && h <= 14
                ? 0.55
                : 0.24) +
              (booked + past / 4) / cap,
          );
      rows +=
        "<div class=outlook><span>" +
        time(h) +
        (current ? " •" : "") +
        '</span><meter value="' +
        load +
        '" min="0" max="1" low=".45" high=".75" optimum=".1"></meter>' +
        (load >= 0.75 ? "Busy" : load >= 0.45 ? "Moderate" : "Easy") +
        "</div>";
    }
    $("hoursOut").innerHTML = rows;
  };
  $("forecastDay").oninput();
}
trackCar();
setInterval(trackCar, 10000);
addEventListener("load", () => {
  const tool = new URLSearchParams(location.search).get("tool");
  if (["inbox", "moderation", "nearby", "issue", "pmc"].includes(tool))
    community(tool);
});
setInterval(() => {
  if (!document.hidden && (choice === "ev" || ($("evResults") && modal.open)))
    operations().catch(() => hubMessage("Charger status offline"));
}, 20000);
