let garages = [],
  view = null,
  receipts = [],
  bookingActor = null;
window.actorReady.then((a) => (bookingActor = a));
for (const type of kinds.slice(0, 6))
  $("bayKind").add(
    new Option(
      type === "EV" ? "EV charging" : type === "Green" ? "Green vehicle" : type,
      type,
    ),
  );
$("bayKind").onchange = () => {
  choice = $("bayKind").value === "EV" ? "ev" : "all";
  refreshLots();
};
const pins = L.layerGroup().addTo(map);
async function api(op, i, data) {
  const res = await fetch("/garages", {
    headers: {
      "Content-Type": "application/json",
      "X-Room": location.hash.slice(1),
    },
    signal: AbortSignal.timeout(12000),
    method: op ? "POST" : "GET",
    body: op ? JSON.stringify({ op, i, data }) : undefined,
  });
  if (!res.ok)
    throw Object.assign(
      Error(
        (await res.json().catch(() => ({}))).message ||
          "Could not update parking. Refresh and try again.",
      ),
      {
        status: res.status,
      },
    );
  return res.json();
}
function availableNow(b, g) {
  return (
    (choice !== "walk" || b.mode === "Walk-in") &&
    (!$("bayKind").value || b.kind === $("bayKind").value) &&
    (live || b.mode !== "Walk-in") &&
    !g.bookings.some((t) => t.id === b.id && t.state === "overstay") &&
    freeBay(
      b,
      g.bookings,
      live ? Date.now() : start(),
      live ? Date.now() + 1 : end(),
    )
  );
}
const compact = matchMedia("(max-width: 940px)");
let activeSite = 2,
  choice = "all",
  siteList = [],
  lastFloor = null;
const siteNames = ["FC Road Underground", "FC Road North", "JM Road Surface"];
const matches = (i) =>
  (overview || locationsData[i].road === road) &&
  (choice !== "covered" || i !== 2);
function chooseFilter(value) {
  choice = value;
  $("bayKind").value = value === "ev" ? "EV" : "";
  if (value === "walk") live = true;
  overview = true;
  lastFloor = null;
  resetView();
  if (value === "ev") chargers();
  else drawChargers();
}
$("chips").onclick = (e) => {
  const button = e.target.closest("[data-choice]");
  if (button) chooseFilter(button.dataset.choice);
};
function highlight() {
  document.querySelectorAll("[data-choice]").forEach((el) => {
    el.classList.toggle("on", el.dataset.choice === choice);
    el.setAttribute("aria-pressed", el.dataset.choice === choice);
  });
  document
    .querySelectorAll("[data-site]")
    .forEach((el) =>
      el.classList.toggle("picked", +el.dataset.site === activeSite),
    );
}
function selectSite(i) {
  activeSite = i;
  highlight();
  mobileSummary();
  if (!compact.matches) openLot(i);
}
function stepSite(step) {
  const n = siteList.indexOf(activeSite);
  selectSite(siteList[(n + step + siteList.length) % siteList.length]);
}
function mobileSummary() {
  const g = garages[activeSite];
  if (!g || !siteList.length) {
    $("mobileLot").innerHTML = "<p>No sites found.</p>";
    return;
  }
  const free = totalFree(g);
  $("mobileLot").innerHTML =
    `<div class="mobileHeading"><button aria-label="Previous garage" onclick="stepSite(-1)">‹</button><div><h3>${siteNames[activeSite]}</h3><small>${free} ${live ? "open" : "bookable"} · ₹${live ? g.price : g.bookingRate}/hr · Demo</small></div><button aria-label="Next garage" onclick="stepSite(1)">›</button></div><div class=row><button onclick="openLot(activeSite)">View bays</button><button class=primary onclick="startBooking()">Book spot · ₹${g.bookingRate}/hr</button></div>`;
}
function startBooking() {
  if (choice === "walk") choice = "all";
  live = false;
  render();
  openLot(activeSite);
}
function refreshLots() {
  if (!garages.length) return;
  if (!live && choice === "walk") choice = "all";
  siteList = [2, 0, 1, ...garages.slice(3).map((_, n) => n + 3)].filter(
    matches,
  );
  if (!siteList.length) {
    choice = "all";
    siteList = [2, 0, 1, ...garages.slice(3).map((_, n) => n + 3)].filter(
      matches,
    );
  }
  if (!siteList.includes(activeSite)) activeSite = siteList[0];
  if (me)
    siteList.sort(
      (a, b) =>
        map.distance(me, locationsData[a]) - map.distance(me, locationsData[b]),
    );
  drawChargers();
  pins.clearLayers();
  $("lots").innerHTML = "";
  let total = 0;
  for (const i of siteList) {
    const g = garages[i],
      l = locationsData[i],
      free = totalFree(g);
    total += free;
    const info = [
      distanceTo(l),
      g.lastMinute?.length ? "Last-minute" : "",
      i === 2 ? "Surface" : "Covered",
      g.floors.some((f) => f.bays.some((b) => b.kind === "EV"))
        ? "EV charging"
        : "",
      g.floors.some((f) => f.mode === "walkin") ? "Walk-ins" : "",
    ]
      .filter(Boolean)
      .join(" · ");
    $("lots").insertAdjacentHTML(
      "beforeend",
      `<button class="lotOpen" data-site="${i}" onclick="openLot(${i})"><span>${siteNames[i]} <em>${free} free</em><small>${info}</small></span><span class=rate>₹${live ? g.price : g.bookingRate}/hr</span></button>`,
    );
    L.marker([l.lat, l.lng], {
      title: l.name + " · Demo",
      icon: L.divIcon({
        className: "gpin",
        iconSize: [76, 32],
        iconAnchor: [i === 1 ? -5 : 79, 16],
        html:
          '<span data-site="' +
          i +
          '"><i></i>' +
          (free ? "₹" + (live ? g.price : g.bookingRate) + "/hr" : "Full") +
          "</span>",
      }),
    })
      .on("click", () => selectSite(i))
      .addTo(pins);
  }
  $("openCount").textContent =
    total + " BAYS " + (live ? "OPEN" : "BOOKABLE") + " · PUNE";
  highlight();
  mobileSummary();
  if (!compact.matches && !modal.open) {
    const prev = lastFloor?.i === activeSite ? lastFloor : null;
    openLot(activeSite, prev?.f, prev?.selected);
  }
}
function presentFloor(title, content) {
  if (compact.matches) {
    show(title, content);
    modal.classList.add("floorScreen");
  } else {
    if (modal.open) modal.close();
    $("desk").innerHTML = "<h2>" + title + "</h2>" + content;
  }
}
compact.addEventListener("change", () => {
  if (modal.classList.contains("floorScreen")) {
    modal.close();
    modal.innerHTML = "";
  }
  $("desk").replaceChildren();
  refreshLots();
  map.invalidateSize();
});
modal.addEventListener("close", () => {
  modal.classList.remove("floorScreen");
  if (!compact.matches && garages.length) refreshLots();
});
async function loadLots() {
  try {
    await window.actorReady;
    const next = await api(),
      changed = JSON.stringify(garages) !== JSON.stringify(next);
    garages = next;
    syncSites(next);
    next.forEach((g, i) => {
      if (i >= 3) siteNames[i] = locationsData[i].name;
    });
    window.bookingSync?.(next);
    if (changed) updateNext();
    if (
      changed ||
      (live &&
        next.some((g) =>
          g.bookings.some(
            (t) =>
              Math.abs(Date.now() - t.a) < 4000 ||
              Math.abs(Date.now() - t.end) < 4000,
          ),
        ))
    )
      refreshLots();
    if (view && compact.matches && modal.open && changed)
      openLot(view.i, view.f, view.selected);
  } catch {
    garages = [];
    pins.clearLayers();
    $("lots").textContent = "Paid parking unavailable";
    $("desk").textContent = "Reconnect to load garages.";
    $("mobileLot").textContent = "Parking information unavailable";
    $("openCount").textContent = "OFFLINE";
  }
}
function openLot(i, f = -1, selected = null) {
  const g = garages[i],
    l = locationsData[i];
  if (!g) {
    view = null;
    show(
      "Connection lost",
      "<p>Reconnect and reopen the garage to see current availability.</p>",
    );
    return;
  }
  const counts = countsFor(g);
  const reserved = g.floors.flatMap((o, n) =>
    o.mode === "reserved" ? [n] : [],
  );
  if (!reserved.length) {
    view = null;
    presentFloor(
      siteNames[i],
      "<p>Walk-in only. No reservation floors are available.</p>",
    );
    return;
  }
  if (!reserved.includes(f)) f = reserved.find((n) => counts[n]) ?? reserved[0];
  activeSite = i;
  highlight();
  mobileSummary();
  if (counts[f] && selected === null)
    selected =
      g.floors[f].bays.find(
        (o) => availableNow(o, g) && (!live || o.mode !== "Walk-in"),
      )?.id ?? null;
  view = { i, f, selected };
  lastFloor = view;
  const floor = g.floors[f],
    b =
      counts[f] &&
      floor.bays.find((b) => b.id === selected && availableNow(b, g));
  if (!b) selected = null;
  lastFloor.selected = selected;
  const free = counts[f],
    stat = g.liveFloors[f];
  if (!free) lastFloor.selected = null;
  presentFloor(
    `<span>${siteNames[i]}</span> <em>${free} free</em>`,
    `<p class="lotMeta">Demo · ₹${g.price}/hr walk-in · ₹${g.bookingRate}/hr reserved · ${g.opens}:00–${g.closes}:00 IST ${distanceTo(l) ? "· " + distanceTo(l) : ""} ${navigateLink(l)}</p>
 <div class=lotLinks><b>${stat.status} now · ${stat.occupied}/${stat.capacity} used</b><button onclick="community('issue',{i:${i}})">Report</button></div>
 <small>Reservation floors: ${reserved.map((n) => n + 1).join(", ")} · ${reserved.some((n) => g.floors[n].bays.some((b) => b.charger || b.kind === "EV")) ? "EV bays" : "No EV bays"}</small>
 ${(g.lastMinute || []).map((t, n) => `<button onclick="lastBooking(${i},${n})">Last-minute · Floor ${t.floor + 1}, bay ${t.num} · Start now until ${passTime(t.end)}</button>`).join("")}
 ${free ? "" : "<p>No matches for these filters or hours. Try another floor.</p>"}
  <div class="row floorNav"><button id=access>Entry &amp; exit ↗</button>${reserved.map((n) => `<button class="${n === f ? "on" : ""}" onclick="openLot(${i},${n})" aria-label="Floor ${n + 1}, ${counts[n]} free"><span>F<span class=longFloor>loor </span>${n + 1}</span> <span class=bayCount>${counts[n]}</span></button>`).join("")}</div>
 <div class=scrollplan><div class=blueprint id=layout></div></div>
 <p class="bayLegend">Gray = unavailable or filtered out<span>Swipe →</span></p>
 <section class=chooseTime><h3>${b ? "Bay #" + b.num + " · " + b.kind + (b.charger ? " · " + b.charger.connector + " " + b.charger.kw + " kW" : "") : "Choose a bay"} <em>Floor ${f + 1}</em></h3>
 <div class=timing>${[1, 2, 4].map((d) => `<button class="${d === +$("duration").value ? "on" : ""}" onclick="$('duration').value=${d};render();openLot(${i},${f},lastFloor.selected)">${d} hr <span>₹${g.bookingRate * d}</span></button>`).join("")}</div>
 <div class="row payRow"><b>${b ? "Bay " + b.num + " · " + b.kind + " · " + b.mode : ""}</b><button class="primary end" id=pay ${!live && !b ? "disabled" : ""}>${live ? "Choose booking time" : "Review · ₹" + g.bookingRate * $("duration").value + " demo"}</button></div>
 </section><small>Operating status and ownership unverified. No real booking or payment.</small><p id=choiceError></p>`,
  );
  if (!live) {
    const tools = document.createElement("div");
    tools.className = "row timeTools";
    for (const key of ["day", "hour", "duration"]) {
      const control = $(key).cloneNode(true);
      control.id = "lot-" + key;
      control.value = $(key).value;
      control.onchange = () => {
        $(key).value = control.value;
        render();
        openLot(i, f, selected);
      };
      tools.append(control);
    }
    $("access").parentElement.before(tools);
    const pick = document.createElement("select");
    pick.id = "pickBay";
    pick.setAttribute("aria-label", "Available bay");
    pick.add(new Option(free ? "Select a bay" : "No available bays", ""));
    for (const o of floor.bays.filter((o) => free && availableNow(o, g)))
      pick.add(
        new Option("Bay " + o.num + " · " + o.kind + " · " + o.mode, o.id),
      );
    pick.value = selected || "";
    pick.disabled = !free;
    pick.onchange = () => openLot(i, f, pick.value);
    $("pay").parentElement.querySelector("b").replaceWith(pick);
  }
  const filters = document.createElement("div");
  filters.className = "row bayTools";
  const select = $("bayKind").cloneNode(true);
  select.id = "lotType";
  select.setAttribute("aria-label", "Bay type");
  select.value = $("bayKind").value;
  select.onchange = () => {
    $("bayKind").value = select.value;
    choice = select.value === "EV" ? "ev" : "all";
    refreshLots();
    openLot(i, -1, selected);
  };
  filters.append(select);
  const quick = document.createElement("button");
  quick.id = "nearEntry";
  quick.textContent = free ? "Pick near entry" : "No matches";
  quick.disabled = !free;
  quick.onclick = () => {
    const lane = laneOf(floor);
    const distance = (o) =>
      Math.hypot(
        (lane?.reverse ? floor.w : 0) - o.x - size(o)[0] / 2,
        (lane?.pos ?? 0) + 30 - o.y - size(o)[1] / 2,
      );
    const choice = floor.bays
      .filter(
        (o) => availableNow(o, g) && ($("bayKind").value || o.kind === "Car"),
      )
      .sort((a, b) => distance(a) - distance(b))[0];
    if (!choice) {
      $("choiceError").textContent =
        "No standard car bays here. Choose another bay type or floor.";
      return;
    }
    openLot(i, f, choice.id);
    document
      .querySelector("#layout .selected")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  filters.append(quick);
  $("access").parentElement.after(filters);
  $("access").onclick = () => accessView(i, f, selected);
  const standard =
    floor.h === 420 &&
    floor.w === 680 &&
    laneOf(floor)?.pos === 180 &&
    floor.bays.every((o) => !o.turn && [50, 290].includes(o.y));
  const diagram = standard
    ? {
        ...floor,
        h: 240,
        lane: { ...laneOf(floor), pos: 90 },
        bays: floor.bays.map((o) => ({ ...o, y: o.y === 50 ? 10 : 150 })),
      }
    : floor;
  drawUnits(
    $("layout"),
    diagram,
    (o) => !free || !availableNow(o, g),
    selected,
  );
  const ratio = compact.matches
    ? 1
    : Math.min(1, ($("layout").parentElement.clientWidth - 26) / floor.w);
  if (ratio < 1 || compact.matches) {
    const fit = document.createElement("button");
    fit.textContent = compact.matches ? "Fit" : "Enlarge";
    const fitted = Math.max(
      0.35,
      Math.min(1, ($("layout").parentElement.clientWidth - 26) / floor.w),
    );
    $("layout").style.zoom = compact.matches ? 1 : fitted;
    fit.onclick = () => {
      const large = fit.textContent === "Enlarge";
      $("layout").style.zoom = large ? 1 : fitted;
      fit.textContent = large ? "Fit" : "Enlarge";
    };
    $("access").parentElement.append(fit);
  }
  const selectedUnit = $("layout").querySelector(".selected");
  if (selectedUnit && compact.matches)
    $("layout").parentElement.scrollLeft = Math.max(
      0,
      selectedUnit.offsetLeft - $("layout").parentElement.clientWidth / 2,
    );
  $("layout")
    .querySelectorAll("button")
    .forEach((el, n) => {
      const o = floor.bays[n];
      el.disabled = !free || !availableNow(o, g);
      el.onclick = () => {
        const panel = el.closest(".scrollplan"),
          x = panel.scrollLeft,
          y = panel.scrollTop;
        openLot(i, f, o.id);
        const s = document.querySelector(".scrollplan");
        s.scrollTo(x, y);
      };
    });
  if (bookingActor?.role !== "driver") {
    $("pay").disabled = false;
    $("pay").textContent = "Sign in to book";
    $("pay").onclick = () => location.assign("/");
    return;
  }
  $("pay").onclick = async () => {
    if (live) {
      if (choice === "walk") choice = "all";
      if (roads.includes(l.road)) focusRoad(l.road);
      else overview = true;
      $("book").click();
      openLot(i, f, selected);
      $("lot-day").focus();
      return;
    }
    if (!b || start() <= Date.now()) {
      $("choiceError").textContent =
        "Choose a future time and select a free bay.";
      return;
    }
    checkout(i, f, b, start(), end());
  };
}
function lastBooking(i, n) {
  if (bookingActor?.role !== "driver") return location.assign("/");
  const g = garages[i],
    t = g.lastMinute[n];
  if (!t || t.end < Date.now() + g.lastMinuteMinutes * 60000)
    return alert("Offer expired. Refresh for new times.");
  checkout(
    i,
    t.floor,
    g.floors[t.floor].bays.find((b) => b.id === t.id),
    Date.now(),
    t.end,
    true,
  );
}
function checkout(i, f, b, a, finish, last = false) {
  const g = garages[i],
    price = Math.round((g.bookingRate * (finish - a)) / 36000) / 100;
  view = null;
  show(
    "Review booking",
    `<div id=reviewCard>${passHTML({ i, floor: f, num: b.num, prefix: g.floors[f].prefix, kind: b.kind, a, end: finish, price })}</div>${demoCheckout(g, b, last)}\n<div class=row><button id=editChoice>Change bay</button><button class="primary end" id=confirmBook>Simulate UPI · ₹${price}</button></div><p id=err role=alert></p>`,
  );
  $("arriveNow").onchange = () => updateReview(i, f, b, a, finish, price);
  $("editChoice").onclick = () => openLot(i, f, b.id);
  $("confirmBook").onclick = async () => {
    const action = $("confirmBook");
    if (action.disabled) return;
    let vehicle;
    try {
      vehicle = vehicleData();
    } catch (e) {
      $("err").textContent = e.message;
      return;
    }
    action.disabled = true;
    const chosen = $("arriveNow").checked ? Date.now() : a;
    if (!$("arriveNow").checked && a <= Date.now())
      return ($("err").textContent =
        "This time has passed. Close this window and choose another arrival.");
    const request = {
      floor: f,
      id: b.id,
      a: chosen,
      ...vehicle,
      end: last ? finish : chosen + finish - a,
      rev: g.rev,
      attempt: crypto.randomUUID(),
    };
    const pending = "request-" + request.attempt;
    try {
      sessionStorage.setItem(
        pending,
        JSON.stringify({ i, uid: bookingActor.uid }),
      );
    } catch {
      return ($("err").textContent =
        "Device storage is unavailable. No booking was sent.");
    }
    modal.inert = true;
    try {
      const receipt = await api("book", i, request);
      receipt.kind = b.kind;
      keepReceipt(receipt, pending);
      tickets(receipt.key);
      await loadLots();
    } catch (e) {
      if (e.status === 409 || e.status === 400) {
        sessionStorage.removeItem(pending);
        $("err").textContent =
          "This choice is no longer available. Check the updated layout and time.";
        await loadLots();
      } else {
        $("err").textContent =
          "Confirmation interrupted. Open My bookings to check the result before trying again.";
        $("editChoice").textContent = "Check bookings";
        $("editChoice").onclick = tickets;
      }
    } finally {
      modal.inert = false;
    }
  };
}
function readReceipts() {
  return receipts.slice();
}
function keepReceipt(receipt, pending) {
  receipts = receipts.filter((t) => t.key !== receipt.key);
  receipts.push(receipt);
  if (pending) sessionStorage.removeItem(pending);
}
async function recoverBooking(id) {
  const pending = "request-" + id;
  const raw = sessionStorage.getItem(pending);
  if (!raw) return tickets();
  const { i } = JSON.parse(raw);
  try {
    const t = await api("recover", i, { attempt: id });
    keepReceipt(t, pending);
    tickets();
  } catch (e) {
    if (e.status === 404) {
      if (confirm("No active reservation found. Dismiss this check?"))
        sessionStorage.removeItem(pending);
      tickets();
    } else alert("Connection unavailable. Try checking again later.");
  }
}
modal.addEventListener("cancel", (e) => {
  if (modal.inert) e.preventDefault();
});
modal.addEventListener("close", () => (view = null));
function currentTicket(t) {
  return (
    t.state === "entered" ||
    t.state === "parked" ||
    t.state === "overstay" ||
    ((!t.state || t.state === "confirmed") &&
      t.end > Date.now() &&
      (!t.graceMinutes || Date.now() < t.a + t.graceMinutes * 60000))
  );
}
function tickets(newKey) {
  if (bookingActor?.role !== "driver")
    return show(
      "My bookings",
      '<p>Sign in to book a bay or view your tickets.</p><a href="/">Sign in</a>',
    );
  view = null;
  receipts = readReceipts();
  const pending = Object.keys(sessionStorage)
    .filter(
      (k) =>
        /^request-[0-9a-f-]{36}$/.test(k) &&
        JSON.parse(sessionStorage[k]).uid === bookingActor.uid,
    )
    .map(
      (k) =>
        `<button onclick="recoverBooking('${k.slice(8)}')">Check interrupted booking</button>`,
    )
    .join("");
  updateNext();
  const entries = receipts.map((t, n) => ({ t, n }));
  const upcoming = entries
    .filter(({ t }) => currentTicket(t))
    .sort((x, y) => x.t.a - y.t.a);
  if (newKey)
    upcoming.sort(
      (x, y) => Number(y.t.key === newKey) - Number(x.t.key === newKey),
    );
  const past = entries
    .filter(({ t }) => !currentTicket(t))
    .sort((x, y) => y.t.end - x.t.end);
  const cards = (list) => list.map(({ t, n }) => passHTML(t, n)).join("");
  show(
    newKey ? "Demo booking confirmed" : "My bookings",
    '<button class=walletOpen onclick="myVehicles()">My vehicles</button><details><summary>Advanced</summary><button onclick="showWallet()">Demo wallet</button></details>' +
      pending +
      (upcoming.length
        ? cards(upcoming)
        : "<p>No upcoming bookings. Find parking on the map.</p>") +
      (past.length
        ? "<details><summary>Past bookings (" +
          past.length +
          ")</summary>" +
          cards(past) +
          "</details>"
        : "") +
      "<small>UPI test mode. No actual parking or payment.</small>",
  );
  drawCodes();
  modal.scrollTop = 0;
}
async function cancelTicket(n) {
  const t = receipts[n];
  if (
    !t ||
    !confirm(
      "Cancel " +
        locationsData[t.i].name +
        ", floor " +
        (t.floor + 1) +
        ", bay " +
        t.num +
        "? No refund. This releases your bay immediately.",
    )
  )
    return;
  modal.inert = true;
  try {
    const refund = await api("cancel", t.i, { key: t.key });
    keepReceipt(refund, "request-" + t.attempt);
    tickets();
    loadLots();
  } catch {
    alert("Unable to cancel. Try again.");
  } finally {
    modal.inert = false;
  }
}
addEventListener("DOMContentLoaded", loadLots);
setInterval(
  () => {
    if (!document.hidden) loadLots();
  },
  location.hostname === "127.0.0.1" ? 3000 : 15000,
);
const approaches = [
  {
    title: "FC Road · service road",
    way: "1117975151",
    note: "Service road mapped. Garage connection and travel directions are illustrative.",
    path: [
      [18.5220193, 73.8409335],
      [18.5220193, 73.841219],
      [18.522094, 73.841219],
    ],
  },
  {
    title: "Madhavrao Shirole Path · shared driveway",
    way: "1348639839",
    note: "One mapped driveway and entrance. Exit direction is unverified. The two lines show travel directions, not separate gates.",
    path: [
      [18.5226681, 73.8409985],
      [18.5226385, 73.8413819],
      [18.5225302, 73.8413809],
    ],
  },
  {
    title: "JM Road · service road",
    way: "1117971042",
    note: "Nearby service road mapped. The link to the surface lot and travel directions are illustrative.",
    path: [
      [18.5184331, 73.8445137],
      [18.51829, 73.844744],
      [18.5181557, 73.8444674],
    ],
  },
];
let accessMap;
function closeAccess() {
  if (accessMap) {
    accessMap.remove();
    accessMap = null;
  }
}
modal.addEventListener("close", closeAccess);
function accessView(i, f, selected) {
  view = null;
  const site = approaches[i];
  if (!site)
    return openHub(
      "Entry & exit",
      navigateLink(locationsData[i]) +
        "<p>See the marked access lane on the floor plan. Follow posted signs on arrival.</p>",
    );
  show(
    locationsData[i].name,
    `<div class=row><button id=returnPlan>← Floor plan</button><b>${site.title}</b></div>
 <div id=approach aria-label="Illustrative garage access"></div>
 <div class=row><b class="routeTag enter">Entry →</b><b class="routeTag leave">← Exit</b><a href="https://www.openstreetmap.org/way/${site.way}" target=_blank>Mapped road ↗</a></div>
 <p>${site.note} Check signs on arrival. This diagram is not navigation guidance.</p>`,
  );
  $("returnPlan").onclick = () => {
    closeAccess();
    openLot(i, f, selected);
  };
  const m = (accessMap = L.map("approach", {
    zoomControl: false,
    dragging: false,
    scrollWheelZoom: false,
    doubleClickZoom: false,
    touchZoom: false,
    keyboard: false,
    boxZoom: false,
    zoomSnap: 0,
    maxZoom: 21,
  }));
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxNativeZoom: 19,
    maxZoom: 21,
    attribution:
      '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
  }).addTo(m);
  m.fitBounds(site.path, { padding: [58, 45], animate: false });
  const points = site.path.map((p) => m.latLngToLayerPoint(p));
  for (const inbound of [true, false]) {
    const pts = inbound ? points : points.slice().reverse();
    const color = inbound ? "#008262" : "#8141c2";
    const lane = pts.map((p, j) => {
      const d = pts[Math.min(j + 1, pts.length - 1)].subtract(
        pts[Math.max(0, j - 1)],
      );
      return p.add(L.point(d.y, -d.x).multiplyBy(8 / Math.hypot(d.x, d.y)));
    });
    const route = lane.map((p) => m.layerPointToLatLng(p));
    L.polyline(route, { color: "white", weight: 10, interactive: false }).addTo(
      m,
    );
    L.polyline(route, { color, weight: 6, interactive: false }).addTo(m);
    for (let j = 1; j < lane.length; j++) {
      const d = lane[j].subtract(lane[j - 1]),
        center = lane[j].add(lane[j - 1]).divideBy(2);
      L.marker(m.layerPointToLatLng(center), {
        interactive: false,
        icon: L.divIcon({
          className: "routeArrow",
          iconSize: [22, 22],
          html: `<span style="background:${color};transform:rotate(${Math.atan2(d.y, d.x)}rad)">➜</span>`,
        }),
      }).addTo(m);
    }
  }
  L.tooltip({ permanent: true, direction: "top", offset: [0, -14] })
    .setLatLng(site.path[0])
    .setContent("Road")
    .addTo(m);
  L.tooltip({ permanent: true, direction: "bottom", offset: [0, 14] })
    .setLatLng(site.path.at(-1))
    .setContent("Parking")
    .addTo(m);
}
function localDate(value, options) {
  return new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    ...options,
  });
}
const passDate = (v) =>
  localDate(v, { day: "numeric", month: "short", year: "numeric" });
const passTime = (v) =>
  localDate(v, { hour: "numeric", minute: "2-digit", hour12: true });
const passState = (t) =>
  Date.now() < t.a ? "Upcoming" : Date.now() < t.end ? "Active" : "Completed";
const timing = (t) => {
  if (t.state === "overstay") return "Overstay";
  if (t.state === "no-show") return "No-show";
  if (t.state === "parked") return "Parked";
  const mins = Math.ceil(
    ((Date.now() < t.a ? t.a : t.end) - Date.now()) / 60000,
  );
  if (mins <= 0) return "Completed";
  const duration =
    mins >= 1440
      ? Math.floor(mins / 1440) + "d " + Math.floor((mins % 1440) / 60) + "h"
      : mins >= 60
        ? Math.floor(mins / 60) + "h " + (mins % 60) + "m"
        : mins + " min";
  return (Date.now() < t.a ? "Starts in " : "Ends in ") + duration;
};
function updateNext() {
  document
    .querySelectorAll("[data-extend]")
    .forEach(
      (b) =>
        (b.disabled =
          Date.now() < +b.dataset.extend - 600000 ||
          Date.now() >= +b.dataset.extend),
    );
  const t = readReceipts()
    .filter((t) => currentTicket(t))
    .sort((a, b) => a.a - b.a)[0];
  $("upcoming").hidden = !t;
  if (t)
    $("upcoming").innerHTML =
      `<span class=nextIcon> P </span><span>${locationsData[t.i].name}<small>Floor ${t.floor + 1} · Bay ${t.num} · ${timing(t)}</small></span><span aria-hidden=true>↗</span>`;
  document.querySelectorAll("[data-timer]").forEach((el) => {
    const r = receipts[+el.dataset.timer];
    if (r) el.textContent = timing(r);
  });
}
function passHTML(t, n) {
  const review = n === undefined;
  const title = review ? "Review" : passState(t);
  const kind = kinds.slice(0, 6).includes(t.kind) ? t.kind : "";
  return `<article class="pass card">
 <div class=stub><div class=passTop><span>ParkPune / DEMO</span><span ${review ? "" : "data-timer=" + n}>${review ? title : timing(t)}</span></div>
 <h3>${locationsData[t.i].name}</h3>
 <div class=passNumbers><div><small>FLOOR</small>${String(t.floor + 1).padStart(2, "0")}</div><span>→</span><div><small>BAY</small>${(t.prefix || "") + String(t.num).padStart(2, "0")}</div><div class=passPrice><small>${kind.toUpperCase()} · ${Math.round((t.end - t.a) / 60000)} MIN</small>₹${t.price}</div></div></div>
 <div class=passTimes>${[t.a, t.end].map((v, j) => `<div><small>${j ? "DEPARTURE" : "ARRIVAL"} · IST</small><b>${passTime(v)}</b>${passDate(v)}</div>`).join("")}</div>
 ${
   review
     ? ""
     : `${ticketExtras(t, n)}<div class=passActions>
 <button onclick="savePass(${n})"><i data-lucide="download"></i>Save ticket</button>
 ${t.end > Date.now() ? `<button onclick="calendarPass(${n})"><i data-lucide="calendar-plus"></i>Calendar</button><button onclick="ticketAccess(${n})"><i data-lucide="route"></i>Entry & exit</button>` : ""}
 <button onclick="again(${n})"><i data-lucide="repeat"></i>Book again</button></div>
 ${currentTicket(t) && (!t.state || t.state === "confirmed") ? `<button class=cancelPass onclick="cancelTicket(${n})">Cancel booking</button>` : ""}`
 }
 </article>`;
}
function ticketAccess(n) {
  const t = receipts[n];
  accessView(t.i, t.floor, t.id);
  $("returnPlan").textContent = "← My bookings";
  $("returnPlan").onclick = () => {
    closeAccess();
    tickets();
  };
}
function again(n) {
  const t = receipts[n];
  choice = "all";
  $("bayKind").value = kinds.slice(0, 6).includes(t.kind) ? t.kind : "";
  $("duration").value = Math.max(
    1,
    Math.min(6, Math.ceil((t.end - t.a) / 3600000)),
  );
  $("day").value = new Date(Date.now() + 19800000 + 3600000)
    .toISOString()
    .slice(0, 10);
  $("hour").value = +new Date(Date.now() + 19800000 + 3600000)
    .toISOString()
    .slice(11, 13);
  if (roads.includes(locationsData[t.i].road))
    focusRoad(locationsData[t.i].road);
  else overview = true;
  $("book").click();
  openLot(t.i, t.floor, t.id);
}
function downloadPass(blob, name) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = "ParkPune-" + name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function calendarPass(n) {
  const t = receipts[n],
    iso = (v) =>
      new Date(v)
        .toISOString()
        .replace(/[-:]/g, "")
        .replace(/\.\d+Z/, "Z");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ParkPune//Demo//EN",
    "BEGIN:VEVENT",
    "UID:" +
      t.a +
      "-" +
      t.i +
      "-" +
      t.floor +
      "-" +
      t.num +
      "@parkpune.vercel.app",
    "DTSTAMP:" + iso(Date.now()),
    "DTSTART:" + iso(t.a),
    "DTEND:" + iso(t.end),
    "SUMMARY:ParkPune demo - Floor " + (t.floor + 1) + " / Bay " + t.num,
    "LOCATION:" + locationsData[t.i].name + " - Pune",
    "DESCRIPTION:Demo only. No real parking reservation.",
    "BEGIN:VALARM",
    "TRIGGER:-PT15M",
    "ACTION:DISPLAY",
    "DESCRIPTION:ParkPune demo starts in 15 minutes",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ];
  downloadPass(
    new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" }),
    t.a + ".ics",
  );
}
function savePass(n) {
  const t = receipts[n],
    canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 920;
  const c = canvas.getContext("2d");
  const text = (s, x, y, size, color = "#17201b", weight = 600) => {
    c.fillStyle = color;
    c.font = weight + " " + size + 'px "Segoe UI",sans-serif';
    c.fillText(s, x, y, 846);
  };
  c.fillStyle = "#182320";
  c.fillRect(0, 0, 960, 920);
  c.fillStyle = "#c5f465";
  c.fillRect(0, 0, 960, 476);
  text("ParkPune     /     DEMO TICKET", 56, 80, 32);
  text(locationsData[t.i].name, 56, 175, 52);
  text("FLOOR", 56, 277, 26);
  text("BAY", 480, 277, 26);
  text(String(t.floor + 1).padStart(2, "0"), 48, 414, 135);
  text((t.prefix || "") + String(t.num).padStart(2, "0"), 472, 414, 135);
  for (let x = 0; x < 960; x += 32) {
    c.beginPath();
    c.arc(x, 476, 6, 0, 7);
    c.fillStyle = "#182320";
    c.fill();
  }
  [t.a, t.end].forEach((v, j) => {
    const x = j ? 480 : 56;
    text(j ? "DEPARTURE · IST" : "ARRIVAL · IST", x, 566, 25, "#c5f465");
    text(passTime(v), x, 635, 46, "white");
    text(passDate(v), x, 683, 32, "white");
  });
  text(
    Math.round((t.end - t.a) / 60000) +
      " min     /     ₹" +
      t.price +
      " simulated",
    56,
    785,
    34,
    "white",
  );
  text("Demo only. No real parking or payment.", 56, 859, 28, "#ccd6cf");
  downloadWithQr(t, canvas);
}

updateNext();
setInterval(updateNext, 30000);
window.addEventListener("storage", (e) => {
  if (e.key === "receipts") updateNext();
});
