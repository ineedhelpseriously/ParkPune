let garages = [],
  view = null,
  receipts = readReceipts();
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
    throw Object.assign(Error("Could not update parking"), {
      status: res.status,
    });
  return res.json();
}
function availableNow(b, g) {
  return (
    (live || b.mode !== "Walk-in") &&
    freeBay(
      b,
      g.bookings,
      live ? Date.now() : start(),
      live ? Date.now() + 1 : end(),
    )
  );
}
function refreshLots() {
  pins.clearLayers();
  $("lots").innerHTML =
    "<b>Paid parking</b><small>Mapped sites · Demo inventory</small>";
  garages.forEach((g, i) => {
    const l = locationsData[i],
      free = g.floors
        .flatMap((f) => f.bays)
        .filter((b) => availableNow(b, g)).length;
    if (overview || l.road === road)
      $("lots").insertAdjacentHTML(
        "beforeend",
        `<button onclick="openLot(${i})"><span class=sign>P</span><span>${l.name}<small>₹${g.price}/hr · ${g.floors.length} floor${g.floors.length === 1 ? "" : "s"}</small></span><span class=capacity>${free}<small>${live ? "free now" : "bookable"}</small></span></button>`,
      );
    const west = i !== 1;
    L.marker([l.lat, l.lng], {
      title: l.name + " · Demo",
      icon: L.divIcon({
        className: "gpin",
        iconSize: [78, 32],
        iconAnchor: [west ? 83 : -5, 16],
        html: "P · " + free + " free",
      }),
    })
      .on("click", () => openLot(i))
      .addTo(pins);
  });
}
async function loadLots() {
  try {
    const next = await api(),
      changed = JSON.stringify(garages) !== JSON.stringify(next);
    garages = next;
    if (changed || live) refreshLots();
    if (view && modal.open && changed) openLot(view.i, view.f, view.selected);
  } catch {
    garages = [];
    pins.clearLayers();
    $("lots").textContent = "Paid parking unavailable";
  }
}
function openLot(i, f = 0, selected = null) {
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
  if (!g.floors[f]) f = 0;
  view = { i, f, selected };
  const floor = g.floors[f],
    b = floor.bays.find((b) => b.id === selected && availableNow(b, g));
  if (!b) selected = null;
  const free = floor.bays.filter((o) => availableNow(o, g)).length;
  show(
    l.name,
    `<p>Demo inventory · ₹${g.price}/hr · <a target=_blank href="https://www.openstreetmap.org/${l.src}">Mapped paid site ↗</a></p>
 <p>${live ? "Available now · Includes walk-ins" : $("day").value + " · " + time(+$("hour").value) + " IST · " + $("duration").value + " hr"} · ${free} free on this floor</p>
 <div class=row><button id=access>Entry &amp; exit ↗</button>${g.floors.map((_, n) => `<button class="${n === f ? "on" : ""}" onclick="openLot(${i},${n})">Floor ${n + 1}</button>`).join("")}</div>
 <div class=scrollplan><div class=blueprint id=layout></div></div>
 <p>Gray bays unavailable · EV charging · Green for low-emission vehicles</p>
 <div class=row><b>${b ? "Bay " + b.num + " · " + b.kind + " · " + b.mode : ""}</b><button class="primary end" id=pay ${!live && !b ? "disabled" : ""}>${live ? "Choose booking time" : "Review · ₹" + g.price * $("duration").value + " demo"}</button></div>
 <small>Operating status and ownership unverified. No real booking or payment.</small><p id=err></p>`,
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
    for (const o of floor.bays.filter((o) => availableNow(o, g)))
      pick.add(
        new Option("Bay " + o.num + " · " + o.kind + " · " + o.mode, o.id),
      );
    pick.value = selected || "";
    pick.disabled = !free;
    pick.onchange = () => openLot(i, f, pick.value);
    $("pay").parentElement.querySelector("b").replaceWith(pick);
  }
  $("access").onclick = () => accessView(i, f, selected);
  drawUnits($("layout"), floor, (o) => !availableNow(o, g), selected);
  const ratio = Math.min(
    1,
    ($("layout").parentElement.clientWidth - 26) / floor.w,
  );
  if (ratio < 1) {
    const fit = document.createElement("button");
    fit.textContent = "Enlarge";
    $("layout").style.zoom = Math.max(0.35, ratio);
    fit.onclick = () => {
      const large = fit.textContent === "Enlarge";
      $("layout").style.zoom = large ? 1 : Math.max(0.35, ratio);
      fit.textContent = large ? "Fit" : "Enlarge";
    };
    $("access").parentElement.append(fit);
  }
  $("layout")
    .querySelectorAll("button")
    .forEach((el, n) => {
      const o = floor.bays[n];
      el.disabled = !availableNow(o, g);
      el.onclick = () => {
        const panel = el.closest(".scrollplan"),
          x = panel.scrollLeft,
          y = panel.scrollTop;
        openLot(i, f, o.id);
        const s = document.querySelector(".scrollplan");
        s.scrollTo(x, y);
      };
    });
  $("pay").onclick = async () => {
    if (live) {
      focusRoad(l.road);
      $("book").click();
      openLot(i, f, selected);
      $("lot-day").focus();
      return;
    }
    if (!b || start() <= Date.now()) {
      $("err").textContent = "Choose a future time and select a free bay.";
      return;
    }
    const a = start(),
      finish = end(),
      price = g.price * +$("duration").value;
    const range = (d) =>
      new Date(d).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      });
    view = null;
    show(
      "Review booking",
      `<h3>${l.name}</h3><p>Floor ${f + 1} · Bay ${b.num} · ${b.kind} · ${b.mode}</p>
      <p>${range(a)} – ${range(finish)} IST</p><p>₹${g.price}/hr × ${(finish - a) / 36e5} hr = <b>₹${price}</b></p>
      <p>Demo only. No payment or real parking space is reserved.</p>
      <div class=row><button id=editChoice>Change bay</button><button class="primary end" id=confirmBook>Confirm demo booking</button></div><p id=err role=alert></p>`,
    );
    $("editChoice").onclick = () => openLot(i, f, b.id);
    $("confirmBook").onclick = async () => {
      const action = $("confirmBook");
      if (action.disabled) return;
      action.disabled = true;
      if (a <= Date.now())
        return ($("err").textContent =
          "This time has passed. Close this window and choose another arrival.");
      const request = {
        floor: f,
        id: b.id,
        a,
        end: finish,
        rev: g.rev,
        attempt: crypto.randomUUID(),
      };
      const pending = "request-" + request.attempt;
      try {
        localStorage.setItem(pending, JSON.stringify({ i, request }));
      } catch {
        return ($("err").textContent =
          "Device storage is unavailable. No booking was sent.");
      }
      modal.inert = true;
      try {
        const receipt = await api("book", i, request);
        keepReceipt(receipt, pending);
        tickets();
        await loadLots();
      } catch (e) {
        if (e.status === 409 || e.status === 400) {
          localStorage.removeItem(pending);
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
  };
}
function readReceipts() {
  try {
    return JSON.parse(localStorage.receipts || "[]").filter(
      (t) =>
        t &&
        locationsData[t.i] &&
        [t.num, t.a, t.end, t.price, t.floor].every(Number.isFinite),
    );
  } catch {
    return [];
  }
}
function keepReceipt(receipt, pending) {
  receipts = readReceipts().filter((t) => t.key !== receipt.key);
  receipts.push(receipt);
  localStorage.receipts = JSON.stringify(receipts);
  localStorage.removeItem(pending);
}
async function recoverBooking(id) {
  const pending = "request-" + id;
  const raw = localStorage.getItem(pending);
  if (!raw) return tickets();
  const { i, request } = JSON.parse(raw);
  try {
    const t = await api("recover", i, { attempt: request.attempt });
    keepReceipt(t, pending);
    tickets();
  } catch (e) {
    if (e.status === 404) {
      if (confirm("No active reservation found. Dismiss this check?"))
        localStorage.removeItem(pending);
      tickets();
    } else alert("Connection unavailable. Try checking again later.");
  }
}
modal.addEventListener("cancel", (e) => {
  if (modal.inert) e.preventDefault();
});
modal.addEventListener("close", () => (view = null));
function tickets() {
  view = null;
  receipts = readReceipts();
  const pending = Object.keys(localStorage)
    .filter((k) => /^request-[0-9a-f-]{36}$/.test(k))
    .map(
      (k) =>
        `<button onclick="recoverBooking('${k.slice(8)}')">Check interrupted booking</button>`,
    )
    .join("");
  show(
    "My bookings",
    pending +
      receipts
        .map(
          (t, n) =>
            `<div class=card><h3>${locationsData[t.i].name}</h3>Floor ${t.floor + 1} · Bay ${t.num} · ₹${t.price}<p>${new Date(t.a).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST · ${(t.end - t.a) / 3600000} hr · Demo</p>${t.end > Date.now() ? `<button onclick="cancelTicket(${n})">Cancel booking</button>` : "Completed"}</div>`,
        )
        .join("") || "<p>No demo bookings on this device.</p>",
  );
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
        "?",
    )
  )
    return;
  modal.inert = true;
  try {
    await api("cancel", t.i, { key: t.key });
    receipts = readReceipts().filter((r) => r.key !== t.key);
    localStorage.receipts = JSON.stringify(receipts);
    tickets();
    loadLots();
  } catch {
    alert("Unable to cancel. Try again.");
  } finally {
    modal.inert = false;
  }
}
loadLots();
setInterval(() => {
  if (!document.hidden) loadLots();
}, 3000);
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
