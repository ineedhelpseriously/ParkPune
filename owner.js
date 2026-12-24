(() => {
  const out = document.querySelector("#workspace"),
    tabs = [...document.querySelectorAll("nav button")];
  const time = (t) =>
    new Date(t).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    });
  const day = (t) => new Date(t + 19800000).toISOString().slice(0, 10);
  async function api(body) {
    const res = await fetch("/operations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw Error(data.error || "Please retry.");
    return data;
  }
  let serial = 0;
  async function show(tab = 0) {
    const current = ++serial;
    tabs.forEach((b, i) => b.classList.toggle("active", i === tab));
    out.textContent = "Loading…";
    try {
      const { lotId: i = 0 } = await actorReady;
      if (tab === 3) return ownerCases(out, i);
      const db = await (await fetch("/garages")).json();
      if (current !== serial) return;
      syncSites(db);
      const g = db[i],
        site = locationsData[i];
      const rows = [...g.bookings, ...g.history].sort((a, b) => a.a - b.a);
      const today = rows.filter((t) => day(t.a) === day(Date.now()));
      const editor =
        '<a class="primary button" href="admin.html?i=' +
        i +
        "&lot=" +
        i +
        location.hash +
        '">Edit floor maps</a>';
      out.innerHTML =
        '<div class="toolbar"><h2>' + site.name + "</h2>" + editor + "</div>";
      if (tab === 0) {
        const { lots } = await api({ op: "list" });
        if (current !== serial) return;
        const sum = (k) => g.liveFloors.reduce((n, f) => n + f[k], 0);
        out.innerHTML +=
          '<div class="card"><small>LIVE · ' +
          time(Date.now()) +
          "</small><h2>" +
          sum("occupied") +
          " / " +
          sum("capacity") +
          " occupied or unavailable</h2>" +
          today.length +
          " bookings today · ₹" +
          g.price +
          "/hour</div>";
        if (location.search)
          out.innerHTML += '<a href="owner.html">Back to my primary lot</a>';
        for (const l of lots)
          out.innerHTML +=
            '<div class="card">' +
            l.name +
            " · " +
            (l.active
              ? '<a href="owner.html?lot=' + l.i + '">Manage live lot →</a>'
              : "Pending approval") +
            "</div>";
        const b = document.createElement("button");
        b.textContent = "+ List another car park";
        b.onclick = wizard;
        out.append(b);
      } else if (tab === 1) {
        g.floors.forEach(
          (f, n) =>
            (out.innerHTML +=
              '<div class="card"><h2>Floor ' +
              (n + 1) +
              " · " +
              (f.mode === "reserved" ? "Bookings only" : "Walk-ins") +
              "</h2>" +
              g.liveFloors[n].capacity +
              " bays · " +
              f.bays.filter((b) => b.kind === "EV").length +
              " EV</div>"),
        );
      } else {
        out.innerHTML +=
          "<p>Today · ₹" +
          today.reduce((v, t) => v + t.price - (t.credit || 0), 0).toFixed(2) +
          " net bookings</p>";
        const list = rows.filter(
          (t) =>
            day(t.a) >= day(Date.now()) ||
            ["parked", "entered", "overstay"].includes(t.state),
        );
        if (!list.length) out.innerHTML += "<p>No arrivals scheduled.</p>";
        for (const t of list) {
          const el = document.createElement("div");
          el.className = "card";
          el.textContent = [
            time(t.a) + " – " + time(t.end),
            t.vehicle,
            "Floor " + (t.floor + 1) + " / " + (t.prefix || "") + t.num,
            t.state === "parked" && t.end < Date.now() ? "Overstay" : t.state,
            "₹" + t.price,
          ].join(" · ");
          out.append(el);
        }
      }
    } catch {
      out.innerHTML = "<p>Could not load this lot.</p><button>Retry</button>";
      out.querySelector("button").onclick = () => show(tab);
    }
  }
  function wizard() {
    out.innerHTML = `<form class="card"><h2>List your car park</h2><label>Lot name<input name="name" required maxlength="55"></label>
 <p>Tap the entrance on the Pune map.</p><div id="pinMap"></div>
 <div class="formGrid"><label>Floors<input type="number" name="floors" min="1" max="8" value="2" required></label>
 <label>Bays per floor<input name="bays" type="number" min="1" max="200" value="40" required></label>
 <label>Hourly rate (₹)<input name="price" type="number" min="1" max="10000" value="30" required></label>
 <label>Opens (IST)<input name="open" type="time" step="3600" value="07:00" required></label>
 <label>Closes (IST)<input name="close" type="time" step="3600" value="23:00" required></label></div>
 <h3>Booking floors · up to two</h3><div id="reserved" class="toolbar"></div><p role="status"></p><button class="primary">Submit for approval</button></form>`;
    const form = out.querySelector("form"),
      status = form.querySelector("[role=status]");
    const map = L.map("pinMap").setView([18.52, 73.85], 12);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap contributors",
    }).addTo(map);
    let marker;
    map.on("click", (e) => {
      marker?.remove();
      marker = L.circleMarker(e.latlng, { radius: 9, fillOpacity: 1 }).addTo(
        map,
      );
    });
    const input = form.elements.floors;
    input.oninput = () =>
      (form.querySelector("#reserved").innerHTML = Array.from(
        { length: Math.min(8, +input.value) },
        (_, i) =>
          "<label><input type=checkbox name=reserved value=" +
          i +
          (i === 0 ? " checked" : "") +
          ">Floor " +
          (i + 1) +
          "</label>",
      ).join(""));
    input.oninput();
    form.onsubmit = async (e) => {
      e.preventDefault();
      const d = new FormData(form),
        reservedFloors = d.getAll("reserved").map(Number);
      if (!marker || reservedFloors.length > 2) {
        status.textContent =
          "Pin the entrance and select up to two booking floors.";
        return;
      }
      e.submitter.disabled = true;
      try {
        await api({
          ...Object.fromEntries(d),
          ...marker.getLatLng(),
          op: "lot",
          reservedFloors,
          road: "pune",
          floors: +d.get("floors"),
          bays: +d.get("bays"),
          price: +d.get("price"),
          grace: 15,
          quota: 100,
          overstay: 40,
        });
        show();
      } catch (err) {
        status.textContent = err.message;
        e.submitter.disabled = false;
      }
    };
  }
  tabs.forEach((b, i) => (b.onclick = () => show(i)));
  show();
})();
