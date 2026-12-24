// Personal reports use account identifiers. GPS fixes are discarded after verification.
(() => {
  const ui = document.createElement("dialog");
  let selectedLot;
  ui.id = "civic";
  ui.setAttribute("aria-label", "Parking community");
  document.body.append(ui);
  const uid = "parkpune-community";
  const get = (id) => document.getElementById("cv-" + id);
  const escape = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  let data,
    mode = "nearby",
    context = {},
    message = "",
    fix,
    chart,
    routeFilter = "All",
    inFlight = false;
  const lots =
    typeof locationsData !== "undefined"
      ? locationsData.slice()
      : [
          { name: "FC Underground", lat: 18.522094, lng: 73.841219 },
          { name: "FC North", lat: 18.522489, lng: 73.841269 },
          { name: "JM Road", lat: 18.518018, lng: 73.844541 },
        ];
  const site = (i) => escape(lots[i]?.name || "Garage " + (i + 1));
  async function loadSites() {
    try {
      const result = await fetch("/garages", {
        headers: { "x-room": location.hash.slice(1) },
        signal: AbortSignal.timeout(5000),
      });
      if (result.ok)
        (await result.json()).forEach((g, i) => {
          if (g.site) lots[i] = g.site;
        });
    } catch {}
  }
  const when = (t) =>
    new Date(t).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    }) + " IST";
  const age = (t) =>
    Math.max(0, Math.floor((data.now - t) / 60000)) + " min ago";
  const street = (id) => escape(window.segmentLookup?.(id)?.name || id);
  const point = (id) => {
    const p = window.segmentLookup?.(id);
    return p
      ? [p.lat, p.lng]
      : data.segments[id.slice(0, 2)]?.[+id[5]] || [NaN, NaN];
  };
  const locationLabel = (x) =>
    x.spot ? escape(x.spot.name) : x.section ? street(x.section) : site(x.i);
  const names = ["Available", "Limited", "Full"];
  const option = (v, text, on) =>
    '<option value="' +
    escape(v) +
    '"' +
    (on ? " selected" : "") +
    ">" +
    escape(text) +
    "</option>";
  const button = (name, action, id = "", cls = "") =>
    '<button type=button class="' +
    cls +
    '" data-do="' +
    action +
    '" data-id="' +
    id +
    '">' +
    name +
    "</button>";
  const sectionOptions = (local, pilotOnly = false) =>
    (window.segmentList || [])
      .filter((x) =>
        pilotOnly
          ? x.pilot
          : window.allowedSide?.(x.id, data.now).allowed !== false,
      )
      .map((x) => option(x.id, x.name, local === x.id))
      .join("");
  const row = (html) => "<div class=cvRow>" + html + "</div>";
  const note = (html) => "<p class=cvSub>" + html + "</p>";
  const label = (text, field) => "<label>" + text + field + "</label>";
  const photoField = (required) =>
    label(
      required ? "Take a current photo" : "Photo proof · optional",
      '<input type=file id=cv-photo accept="image/*" capture=environment ' +
        (required ? "required" : "") +
        ">",
    ) +
    "<div id=cv-preview></div>" +
    note(
      "Keep faces and plates out of frame. Reduced photos can be viewed by signed-in users for public reports and checked answers, or the owner for private complaints, for up to 24 hours.",
    );
  const near = (x) => {
    if (!fix) return false;
    const [y, z] = x.spot ? [x.spot.lat, x.spot.lng] : point(x.section);
    return Math.hypot(fix.lat - y, (fix.lng - z) * 0.948) * 111200 <= 200;
  };
  const missing = "No reports yet.";
  let identity;
  function user() {
    if (!identity) {
      identity =
        localStorage.getItem(uid) ||
        [...crypto.getRandomValues(new Uint8Array(18))]
          .map((x) => x.toString(16).padStart(2, "0"))
          .join("");
      localStorage.setItem(uid, identity);
    }
    return identity;
  }
  let generation = 0;
  window.communityReset = () => {
    generation++;
    data = null;
    fix = null;
    context = {};
    message = "";
    ui.close();
    ui.replaceChildren();
    ui.dataset.alerts = 0;
    document.querySelectorAll(".cvToast").forEach((el) => el.remove());
    document
      .querySelectorAll("[data-community-alerts]")
      .forEach((el) => (el.hidden = true));
  };
  async function request(op, fields = {}) {
    const previous = generation;
    const response = await fetch("/community", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-room": location.hash.slice(1),
        "x-studio": location.hash.slice(1),
        ...(await window.parkAuth?.headers?.()),
        ...(Number.isInteger(selectedLot)
          ? { "x-lot": String(selectedLot) }
          : {}),
      },
      body: JSON.stringify({ op, user: user(), ...fields }),
      signal: AbortSignal.timeout(15000),
    });
    const result = await response.json().catch(() => ({}));
    if (previous !== generation)
      throw Error("Your profile changed. Please reopen Community.");
    if (!response.ok)
      throw Error(
        result.error || "Unable to sync. Please refresh and try again.",
      );
    if (op === "proof") return result;
    data = result;
    data.hotspots ??= [];
    window.communityRecent = data.asks.filter((x) => x.reply?.active);
    if (
      JSON.stringify(window.communityHotspots) !== JSON.stringify(data.hotspots)
    ) {
      window.communityHotspots = data.hotspots;
      window.dispatchEvent(new Event("community-hotspots"));
    }
    if (
      JSON.stringify(window.communityReports) !== JSON.stringify(data.reports)
    ) {
      window.communityReports = data.reports;
      window.dispatchEvent(new Event("community-reports"));
    }
    updateAlerts();
    return result;
  }
  function updateAlerts() {
    const seen = +localStorage.getItem("cv-seen-nearby");
    const issues = data.issues.filter(
      (x) =>
        x.mine &&
        x.updated > x.at &&
        x.updated > +localStorage.getItem("cv-seen-inbox"),
    ).length;
    const alerts =
      data.asks.filter((x) =>
        x.reply
          ? x.mine && x.reply.at > seen
          : !x.mine && x.at > seen && near(x) && data.now < x.expires,
      ).length + issues;
    for (const el of document.querySelectorAll("[data-community-alerts]")) {
      el.hidden = !alerts;
      el.textContent = alerts || "";
    }
    if (alerts && alerts > +(ui.dataset.alerts || 0) && !ui.open) {
      const toast = document.createElement("button");
      toast.className = "cvToast";
      toast.textContent =
        "Parking community · " +
        alerts +
        " update" +
        (alerts === 1 ? "" : "s") +
        " →";
      toast.onclick = () => {
        toast.remove();
        window.community(issues ? "inbox" : "nearby");
      };
      document.body.append(toast);
      setTimeout(() => toast.remove(), 7000);
    }
    ui.dataset.alerts = alerts;
  }
  function gps() {
    if (!navigator.geolocation)
      return Promise.reject(
        Error("Location unavailable. Try a GPS-enabled browser."),
      );
    return new Promise((resolve, reject) =>
      navigator.geolocation.getCurrentPosition(
        (p) => {
          fix = {
            lat: p.coords.latitude,
            lng: p.coords.longitude,
            time: p.timestamp,
            accuracy: p.coords.accuracy,
          };
          resolve(fix);
        },
        () => reject(Error("Allow GPS to confirm your location.")),
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
      ),
    );
  }
  async function reduce(file) {
    if (!file) return {};
    if (!file.type.startsWith("image/") || file.size > 12000000)
      throw Error("Choose an image under 12 MB.");
    const image = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    let photo;
    for (const width of [500, 350, 220, 140]) {
      const scale = Math.min(1, width / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(scale * image.width));
      canvas.height = Math.max(1, Math.round(scale * image.height));
      canvas
        .getContext("2d")
        .drawImage(image, 0, 0, canvas.width, canvas.height);
      photo = canvas.toDataURL("image/jpeg", 0.62);
      if (photo.length < 42000) break;
    }
    image.close();
    if (photo.length >= 42000) throw Error("Choose a smaller image.");
    return { image: photo, captured: file.lastModified };
  }
  function taskCard(x) {
    const r = x.reply;
    const flag =
      r?.flag === "rejected"
        ? "Removed"
        : r?.flag === "pending"
          ? "Under review"
          : r?.verified
            ? "GPS + time checked"
            : "Unverified demo";
    return (
      "<article><b>" +
      street(x.section) +
      "</b>" +
      note(
        (x.mine
          ? "You asked"
          : r?.mine
            ? "You answered"
            : "Community request") +
          " · " +
          age(x.at) +
          (x.etaMin ? " · Arrival " + when(x.at + x.etaMin * 60000) : "") +
          (near(x) ? " · Nearby" : ""),
      ) +
      (r
        ? row(
            "<strong>" +
              names[r.state] +
              " · " +
              escape(r.crowd || "") +
              '</strong><span class="cvTag">' +
              flag +
              "</span>",
          ) +
          note(
            age(r.at) +
              " · Reputation " +
              r.score +
              "/100" +
              (data.now - r.at >= 300000 ? " · Expired" : ""),
          ) +
          row(
            (x.proof ? button("View photo", "proof", x.id) : "") +
              (x.mine && r.flag === "none"
                ? button("Flag inaccurate", "flag", x.id)
                : "") +
              (mode === "moderation" && data.owner
                ? (r.flag === "pending"
                    ? button("Keep", "keep", x.id) +
                      button("Remove", "reject", x.id)
                    : "") +
                  button(
                    r.suspended ? "Restore access" : "Suspend profile",
                    r.suspended ? "restore" : "suspend",
                    x.id,
                  )
                : ""),
          )
        : data.now >= x.expires
          ? note("Request closed")
          : x.mine
            ? note("Waiting for another nearby driver…")
            : button("Answer with photo", "answer", x.id, "cvMain")) +
      "</article>"
    );
  }
  function nearby() {
    const requests = data.asks.filter(
      (x) => data.now < x.expires && !x.mine && !x.reply,
    );
    requests.sort((a, b) => Number(near(b)) - Number(near(a)));
    const mine = data.asks.filter((x) => x.mine || x.reply?.mine);
    return (
      row(
        button(
          fix ? "Turn off nearby alerts" : "Find nearby requests",
          fix ? "stop" : "locate",
          "",
          "cvMain",
        ) +
          button(
            data.profile.badge + " · " + data.profile.points + " points",
            "points",
          ),
      ) +
      note(
        "Only reply while parked. Nearby requests appear first when location is on.",
      ) +
      "<h3>Requests</h3>" +
      (requests.map(taskCard).join("") || note("No open requests right now.")) +
      "<h3>Your activity</h3>" +
      (mine.map(taskCard).join("") ||
        note("Ask locals to check a stretch of road.")) +
      "<form id=cv-ask>" +
      label(
        "Where are you heading?",
        "<select name=section required>" +
          sectionOptions(context.section) +
          "</select>",
      ) +
      label(
        "I’ll arrive in",
        "<select name=etaMin>" +
          [15, 30, 60]
            .map((n) => option(n, n + " minutes", n === (context.etaMin || 30)))
            .join("") +
          "</select>",
      ) +
      note(
        "Requests stay open until 10 minutes after arrival. A reply doesn’t guarantee a space.",
      ) +
      "<button class=cvMain>Ask locals</button></form>"
    );
  }
  function answer() {
    const x = data.asks.find((a) => a.id === context.id);
    return (
      "<form id=cv-answer><h3>" +
      street(x.section) +
      "</h3>" +
      label(
        "What can you see?",
        "<select name=state>" +
          names.map((s, i) => option(i, s)).join("") +
          "</select>",
      ) +
      label(
        "How busy is it?",
        "<select name=crowd><option>Quiet</option><option selected>Normal</option><option>Busy</option></select>",
      ) +
      photoField(true) +
      note(
        "A verified reply needs a photo from the last three minutes and a fresh GPS reading within 200 m. Exact coordinates are checked and discarded. A checked answer earns 10 points.",
      ) +
      row(
        "<button class=cvMain>Send answer</button>" + button("Back", "nearby"),
      ) +
      "</form>"
    );
  }
  const mappedOption = (x, on = false) =>
    option(
      "city:" + x.id,
      x.name + " · " + x.lat.toFixed(4) + ", " + x.lng.toFixed(4),
      on,
    );
  function issue() {
    const initial = context.city
      ? "city:" + context.city
      : context.section || "" + (context.i ?? 0);
    const spots = [
      ...(window.puneSpots || []),
      ...(window.segmentList || []).filter((x) => !x.pilot),
    ];
    const selected =
      spots.find((x) => x.id === context.city) ||
      window.parkingRules?.lookup(context.city);
    if (context.city && !selected)
      return note(
        "Reload the city map, then select the parking location again.",
      );
    return (
      "<form id=cv-issue>" +
      label(
        "Type",
        "<select name=category>" +
          data.categories
            .map((c) =>
              option(
                c,
                c,
                c === (context.charger ? "Broken charger" : context.category),
              ),
            )
            .join("") +
          "</select>",
      ) +
      (lots.length
        ? label(
            "Search Pune parking",
            '<input type=search id=cv-spotSearch placeholder="Find a parking location">',
          )
        : "") +
      label(
        "Where did it happen?",
        "<select name=place>" +
          lots
            .map((l, i) => option(i, l.name, initial === String(i)))
            .join("") +
          sectionOptions(initial, true) +
          (selected ? mappedOption(selected, true) : "") +
          (lots.length
            ? '<optgroup id=cv-places label="Pune parking">' +
              spots
                .filter((x) => x !== selected)
                .slice(0, 60)
                .map((x) => mappedOption(x))
                .join("") +
              "</optgroup>"
            : "") +
          "</select>",
      ) +
      (context.charger ? note("Charger · " + escape(context.charger)) : "") +
      "<div id=cv-location>" +
      label("Floor · optional", "<input name=floor maxlength=25>") +
      label("Bay · optional", "<input name=bay maxlength=25>") +
      "</div>" +
      label(
        "Details",
        '<textarea required maxlength=220 name=note placeholder="What should the reviewer know?"></textarea>',
      ) +
      photoField(false) +
      note(
        "Photo required for blocked entrances, wrong parking and broken barriers.",
      ) +
      note(
        "Keep personal details out of reports. Garage complaints go to the owner. Public issues appear on the map. " +
          (data.mailEnabled
            ? "A team inbox receives public reports and photos for testing."
            : "Email is off. No agency will be contacted."),
      ) +
      row(
        "<button class=cvMain>Submit issue</button>" +
          button("Track my cases", "inbox"),
      ) +
      "</form>"
    );
  }
  function issueCard(x, publicCase = false) {
    const details = [
      x.floor && "Floor " + x.floor,
      x.bay && "Bay " + x.bay,
      x.charger,
      x.note,
      ...(x.details || []),
    ].filter(Boolean);
    const status = x.closedBy
      ? "Closed by " + x.closedBy
      : data.stages[x.stage];
    const votes =
      publicCase ||
      (x.mine && Number.isInteger(x.i) && x.stage === 3 && !x.closedBy);
    const choices = data.stages
      .map((s, i) => ({ s, i }))
      .filter(({ i }) => data.owner || i === x.stage || i === x.stage + 1);
    return (
      "<article>" +
      row(
        "<b>" +
          escape(x.category) +
          "</b><span class=cvTag>" +
          escape(status) +
          "</span>",
      ) +
      note(locationLabel(x) + " · " + escape(x.route) + " · " + when(x.at)) +
      note(
        "Updated " +
          when(x.updated) +
          (x.delivery
            ? " · " +
              escape(x.delivery) +
              (x.sentAt ? " " + when(x.sentAt) : "")
            : ""),
      ) +
      (Number.isInteger(x.i)
        ? ""
        : note(
            x.reporters +
              " reported · " +
              x.confirmations +
              "/" +
              x.threshold +
              " confirmed fixed",
          )) +
      (details.length ? note(escape(details.join(" · "))) : "") +
      (x.proof ? button("View photo", "proof", x.id) : "") +
      (x.after ? button("Latest photo", "after", x.id) : "") +
      (x.log || [])
        .map((e) =>
          note(
            "<b>" +
              data.stages[e.stage] +
              "</b> · " +
              when(e.at) +
              "<br>" +
              escape(e.remark),
          ),
        )
        .join("") +
      (votes
        ? '<form data-vote="' +
          x.id +
          '">' +
          (publicCase
            ? label(
                "Current photo · optional",
                '<input type=file name=photo accept="image/*" capture=environment>',
              ) +
              note(
                "Voting checks GPS within 200 m. One vote per person. Photos are visible to signed-in users for up to 24 hours.",
              )
            : note("Respond within seven days of resolution.")) +
          '<button class=cvMain value="yes">' +
          (publicCase ? "Looks fixed now" : "Yes, fixed") +
          '</button> <button value="no">Still a problem</button></form>'
        : "") +
      (x.canUpdate
        ? '<details><summary>Update case</summary><form data-case="' +
          x.id +
          '">' +
          label(
            "Status",
            "<select name=stage>" +
              choices
                .map(({ s, i }) => option(i, s, i === x.stage + 1))
                .join("") +
              "</select>",
          ) +
          label(
            "Reply to driver",
            "<textarea required name=remark maxlength=220></textarea>",
          ) +
          label(
            "After photo · optional",
            '<input type=file name=photo accept="image/*" capture=environment>',
          ) +
          "<button class=cvMain>Save & notify</button></form></details>"
        : "") +
      "</article>"
    );
  }
  function inbox() {
    const items = data.issues
      .filter(
        (x) =>
          routeFilter === "All" ||
          (routeFilter === "My cases" ? x.mine : x.route === routeFilter),
      )
      .sort((x, y) => y.updated - x.updated);
    const byPlace = new Map();
    for (const x of items) {
      const k = x.spot?.id || x.section || x.i;
      byPlace.set(k, { item: x, count: (byPlace.get(k)?.count || 0) + 1 });
    }
    const hotspots = Array.from(byPlace.values()).sort(
      (a, b) => b.count - a.count,
    );
    if (!data.owner)
      return (
        "<h3>My cases</h3>" +
        (items.map((x) => issueCard(x)).join("") || note(missing)) +
        "<h3>Check a local repair</h3>" +
        row(button(fix ? "Update location" : "Find nearby cases", "locate")) +
        (fix
          ? data.cases
              .filter(near)
              .map((x) => issueCard(x, true))
              .join("") || note("No more cases within 200 m.")
          : note("Use your location to confirm repairs near you."))
      );
    if (hotspots.length && window.L)
      requestAnimationFrame(() => plot(hotspots));
    return (
      row(
        button("Report issue", "issue", "", "cvMain") +
          (data.owner
            ? '<select id=cv-route aria-label="Route inbox">' +
              [
                "All",
                "My cases",
                "PMC",
                "Traffic Police",
                "Garage owner",
                "Charger operator",
              ]
                .map((r) => option(r, r, r === routeFilter))
                .join("") +
              "</select>"
            : ""),
      ) +
      note(
        data.owner
          ? "Staff view · Case updates are visible to the reporter."
          : data.account
            ? "Your account reports and status history."
            : "Your guest reports on this browser. Account reports are kept separately.",
      ) +
      (hotspots.length
        ? "<div id=cv-hotspots></div>" +
          note(
            "Report hotspots · " +
              hotspots
                .slice(0, 3)
                .map((h) => locationLabel(h.item) + " × " + h.count)
                .join(" · "),
          )
        : "") +
      (items.map((x) => issueCard(x)).join("") || note(missing))
    );
  }
  function plot(items) {
    if (!get("hotspots") || !ui.open || chart) return;
    chart = L.map(get("hotspots"), {
      scrollWheelZoom: false,
      zoomControl: true,
    });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    }).addTo(chart);
    const pts = items
      .filter(({ item: x }) => x.spot || x.section || lots[x.i])
      .map(({ item: x, count, score, category }) => {
        const l = x.spot
          ? [x.spot.lat, x.spot.lng]
          : x.section
            ? point(x.section)
            : [lots[x.i].lat, lots[x.i].lng];
        L.circleMarker(l, {
          radius: Math.min(26, 7 + Math.sqrt(score ?? count) * 4),
          weight: 2,
          color: score ? rankColor(score) : count >= 3 ? "#ca3838" : "#1455ce",
          fillOpacity: 0.48,
        })
          .bindTooltip(
            locationLabel(x) +
              (score
                ? " · " + escape(category) + " · Priority " + score
                : " × " + count),
          )
          .addTo(chart);
        return l;
      });
    if (pts.length) chart.fitBounds(pts, { padding: [25, 25], maxZoom: 16 });
  }

  const dayLabel = (t) =>
    new Date(t).toLocaleDateString("en-IN", {
      year: "numeric",
      month: "short",
      day: "numeric",
      timeZone: "Asia/Kolkata",
    });
  const rankColor = (s) =>
    s >= 4 ? "#dc2626" : s >= 2 ? "#b45309" : "#245aca";
  const mapsURL = (h) =>
    "https://www.google.com/maps/search/?api=1&query=" + h.lat + "," + h.lng;
  const methodology =
    "Safety 5 · Blocked entrance 4 · Wrong parking or broken barrier 3 · Overcharging 2 · Other 1. Each profile counts once per place and category. Reports through 24 hours get full weight, through 7 days 60%, then 25%. Guests count half. Up to 10 strongest contributions count toward each score.";
  function pmc() {
    const entries = data.hotspots;
    if (entries.length && window.L) {
      const pins = new Map();
      for (const h of entries) {
        const key = h.lat + "," + h.lng;
        if (!pins.has(key))
          pins.set(key, {
            item: { spot: h },
            score: h.score,
            count: h.count,
            category: h.category,
          });
      }
      requestAnimationFrame(() => plot([...pins.values()]));
    }
    return (
      "<div class=cvRow><h3>Pune parking issues</h3><span class=cvTag>" +
      entries.length +
      " groups</span></div>" +
      note(
        "Open community reports at mapped parking locations and roadside spots. Pins show approximate sites. Access, jurisdiction and reports need review.",
      ) +
      (entries.length
        ? "<div id=cv-hotspots class=cvPuneMap></div>" +
          note(
            "Highest priority at each pin · Red 4+ · Amber 2–3.9 · Blue under 2",
          )
        : note("No unresolved public reports.")) +
      "<details><summary>How priority works</summary>" +
      note(methodology) +
      "</details>" +
      (data.owner && entries.length
        ? row(
            button("Print PMC report", "print", "", "cvMain") +
              button("Download CSV", "csv"),
          ) + note("Review before sharing with Pune Municipal Corporation.")
        : "") +
      entries
        .map(
          (h) =>
            "<article><div class=cvRow><b>" +
            escape(h.name) +
            '</b><span class=cvTag style="color:white;background:' +
            rankColor(h.score) +
            '">Priority ' +
            h.score +
            "</span></div>" +
            note(
              escape(h.category) +
                " · " +
                h.count +
                " profile" +
                (h.count === 1 ? "" : "s") +
                " · Latest " +
                dayLabel(h.latest),
            ) +
            '<a class=cvMaps target="_blank" rel="noreferrer" href="' +
            mapsURL(h) +
            '">View on Google Maps ↗</a></article>',
        )
        .join("") +
      button("Report an issue", "issue")
    );
  }
  function exportReport(print) {
    if (!data.owner || !data.hotspots.length) return;
    const headings = [
      "Place",
      "Latitude",
      "Longitude",
      "Issue",
      "Suggested desk",
      "Profiles",
      "Score",
      "Latest (IST)",
      "Map",
    ];
    const rows = data.hotspots.map((h) => [
      h.name,
      h.lat,
      h.lng,
      h.category,
      h.route,
      h.count,
      h.score,
      dayLabel(h.latest),
      mapsURL(h),
    ]);
    if (print) {
      // Print an isolated document containing only the same public columns as the CSV.
      const tab = window.open("", "_blank");
      if (!tab) throw Error("Allow pop-ups to open the printable report.");
      tab.opener = null;
      tab.document.title = "ParkPune · PMC parking report";
      tab.document.body.innerHTML =
        "<style>@page{size:A4 landscape;margin:14mm}body{font:14px/1.45 system-ui;color:#152540;padding:12px}table{border-collapse:collapse;width:100%;font-size:12px}th,td{border-bottom:1px solid #bbb;text-align:left;padding:7px}tr{break-inside:avoid}th{background:#f0f3fa}button{padding:10px 18px;float:right}@media print{button{display:none}}</style><button>Print / Save PDF</button><strong>ParkPune · " +
        dayLabel(data.now) +
        "</strong><h1>Unresolved parking issues in Pune</h1><p>Prepared for Pune Municipal Corporation · " +
        rows.length +
        " groups · Community observations, pending verification. Please assess jurisdiction and refer traffic issues to the appropriate desk.</p><table><thead><tr>" +
        headings.map((h) => "<th>" + h + "</th>").join("") +
        "</tr></thead><tbody>" +
        rows
          .map(
            (r) =>
              "<tr>" +
              r
                .slice(0, -1)
                .map((v) => "<td>" + escape(v) + "</td>")
                .join("") +
              '<td><a rel="noreferrer" href="' +
              r.at(-1) +
              '">Map</a></td></tr>',
          )
          .join("") +
        "</tbody></table><p>" +
        methodology +
        "</p><p>Approximate parking positions © OpenStreetMap contributors · openstreetmap.org/copyright · ODbL. Excludes private garage cases, notes, photos and personal details.</p>";
      tab.document.querySelector("button").onclick = () => tab.print();
      return;
    }
    const cell = (v) => {
      let s = String(v).replace(/[\r\n\t]/g, " ");
      if (/^\s*[=+@-]/.test(s)) s = "'" + s;
      return '"' + s.replaceAll('"', '""') + '"';
    };
    const csv = [headings, ...rows]
      .map((row) => row.map(cell).join(","))
      .join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
    );
    link.download =
      "ParkPune-PMC-" +
      new Date(data.now + 19800000).toISOString().slice(0, 10) +
      ".csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  }
  function points() {
    const p = data.profile;
    return (
      "<div class=cvScore><span>" +
      p.badge +
      "</span><strong>" +
      p.points +
      " points</strong>" +
      row(
        "Reputation " +
          p.score +
          "/100 · " +
          p.good +
          " verified · " +
          p.bad +
          " rejected",
      ) +
      "</div>" +
      "<h3>This week’s pilot leaders</h3>" +
      note(
        "Verified FC and JM Road checks since Monday, 00:00 IST. Aliases change each week.",
      ) +
      (data.leaderboard
        .map((s, i) =>
          row(
            "<b>" +
              (i + 1) +
              ". " +
              escape(s.alias) +
              "</b> " +
              s.points +
              " points",
          ),
        )
        .join("") || note("No verified checks yet this week.")) +
      note(
        "Earn 10 points for a fresh photo and nearby GPS check. Unlock Trusted scout at three checks and Road captain at ten. Rejected answers lose points, carry less weight and expire sooner. Three rejections suspend posting.",
      ) +
      note(
        data.account
          ? "Your score and inbox belong to your account."
          : "Your guest score and inbox belong to this browser. Clearing site data removes your access.",
      ) +
      row(
        button("Find requests", "nearby", "", "cvMain") +
          button("Check reports", "inbox"),
      )
    );
  }
  function moderation() {
    if (!data.owner)
      return note("Open the private studio link for moderation.");
    const answers = data.asks
      .filter((a) => a.reply)
      .sort(
        (a, b) =>
          Number(b.reply.flag === "pending") -
          Number(a.reply.flag === "pending"),
      );
    return (
      note(
        "Flagged replies are removed from live availability during review. Suspend affects posting on the selected profile only.",
      ) + (answers.map(taskCard).join("") || note("No replies to review."))
    );
  }
  const pages = { issue, nearby, points, answer, inbox, moderation, pmc };
  const titles = {
    pmc: "Issue map",
    issue: "Report an issue",
    nearby: "Street checks",
    points: "My reputation",
    answer: "Answer request",
    inbox: "Issue inbox",
    moderation: "Review replies",
  };
  function stopMap() {
    if (chart) {
      chart.remove();
      chart = null;
    }
  }
  function draw() {
    stopMap();
    const links = data.owner
      ? ["nearby", "issue", "inbox", "pmc", "points", "moderation"]
      : ["issue", "inbox", "pmc"].includes(mode)
        ? ["issue", "inbox", "pmc"]
        : mode === "points"
          ? ["nearby"]
          : [];
    ui.innerHTML =
      "<div class=cvTitle><h2>" +
      titles[mode] +
      "</h2>" +
      button("Close", "close", "", "cvClose") +
      "</div><div class=cvNav>" +
      links
        .map((k) =>
          button(
            {
              nearby: "Street",
              issue: "Report",
              inbox: data.owner ? "Inbox" : "My cases & fixes",
              pmc: "Issue map",
              points: "Points",
              moderation: "Review",
            }[k],
            k,
            "",
            mode === k ? "cvActive" : "",
          ),
        )
        .join("") +
      "</div>" +
      (message
        ? "<div class=cvMessage role=status>" + escape(message) + "</div>"
        : "") +
      (data.profile.suspended ? note("Posting suspended by moderator.") : "") +
      pages[mode]() +
      row(button("Refresh", "refresh")) +
      "<div id=cv-error role=alert></div>";
    ui.scrollTop = 0;
    message = "";
    if (mode === "inbox" || mode === "nearby")
      localStorage.setItem("cv-seen-" + mode, String(data.now));
    updateAlerts();
    if (get("route"))
      get("route").onchange = (e) => {
        routeFilter = e.target.value;
        draw();
      };
    if (get("spotSearch")) {
      const form = get("issue"),
        place = form.elements.place;
      const update = () => {
        get("location").hidden = !/^\d+$/.test(place.value);
        get("photo").required = data.categories
          .slice(0, 3)
          .includes(form.elements.category.value);
      };
      form.onchange = update;
      update();
      get("spotSearch").oninput = (e) => {
        const q = e.target.value.trim().toLowerCase();
        const all = [
          ...lots.map((l, i) => ({ ...l, id: i, lot: true })),
          ...(window.segmentList || []),
          ...(window.puneSpots || []),
        ];
        const matches = all.filter((x) =>
          (x.name + " " + (x.area || "")).toLowerCase().includes(q),
        );
        place.innerHTML =
          matches
            .slice(0, 150)
            .map((x) =>
              x.lot || x.pilot ? option(x.id, x.name) : mappedOption(x),
            )
            .join("") || "<option value=''>No matching places</option>";
        place.required = true;
        update();
      };
    }
    if (get("photo"))
      get("photo").onchange = async (e) => {
        const preview = get("preview");
        try {
          const { image } = await reduce(e.target.files[0]);
          preview.innerHTML = image
            ? '<img alt="Photo preview" src="' + image + '">'
            : "";
        } catch {
          preview.textContent = "Choose a smaller image.";
        }
      };
  }
  async function attempt(fn) {
    if (inFlight) return;
    inFlight = true;
    ui.setAttribute("aria-busy", "true");
    const error = get("error");
    if (error) error.textContent = "";
    try {
      await fn();
    } catch (e) {
      const msg = get("error");
      if (msg) {
        msg.textContent = e.message;
        msg.scrollIntoView({ block: "nearest" });
      }
    } finally {
      inFlight = false;
      ui.removeAttribute("aria-busy");
    }
  }
  window.community = (page = "nearby", initial = {}) =>
    attempt(async () => {
      mode = Object.hasOwn(pages, page) ? page : "nearby";
      context = initial || {};
      routeFilter = "All";
      if (!ui.open) ui.showModal();
      ui.innerHTML =
        "<p>Opening community…</p>" +
        button("Close", "close") +
        button("Retry", "refresh") +
        "<div id=cv-error role=alert></div>";
      await Promise.all([request("list"), loadSites()]);
      draw();
    });
  ui.addEventListener("close", stopMap);
  ui.addEventListener("click", (e) => {
    const action = e.target.closest("[data-do]");
    if (!action) return;
    const { do: k, id } = action.dataset;
    if (k === "close") return ui.close();
    if (k === "print" || k === "csv")
      return attempt(() => exportReport(k === "print"));
    attempt(async () => {
      if (Object.hasOwn(pages, k)) {
        mode = k;
        context = k === "answer" ? { id } : {};
        routeFilter = "All";
        draw();
        return;
      }
      if (k === "proof" || k === "after") {
        const result = await request("proof", { id, after: k === "after" });
        const img = document.createElement("img");
        img.src = result.image;
        img.alt = "Evidence photo";
        action.replaceWith(img);
        return;
      }
      if (k === "refresh") {
        await request("list");
        message = "Up to date";
      }
      if (k === "locate") {
        await gps();
        message =
          "Showing nearby requests first. Location clears when this page closes.";
      }
      if (k === "stop") {
        fix = null;
        message = "Nearby alerts off";
      }
      if (k === "flag") {
        await request("flag", { id });
        message = "Reply sent for review.";
      }
      if (["keep", "reject"].includes(k)) {
        await request("review", { id, action: k });
        message = "Decision saved.";
      }
      if (["restore", "suspend"].includes(k)) {
        if (
          !confirm(
            k === "restore"
              ? "Restore posting access?"
              : "Suspend posting for this profile?",
          )
        )
          return;
        await request("suspend", { id, value: k === "suspend" });
        message = "Access updated.";
      }
      draw();
    });
  });
  ui.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target,
      v = Object.fromEntries(new FormData(f));
    attempt(async () => {
      if (f.id === "cv-ask") {
        await request("ask", { section: v.section, etaMin: +v.etaMin });
        message = "Request sent. Check here for the reply.";
      }
      if (f.id === "cv-answer") {
        const proof = await reduce(get("photo").files[0]);
        const loc = await gps();
        await request("answer", {
          id: context.id,
          state: +v.state,
          fix: loc,
          crowd: v.crowd,
          ...proof,
        });
        message = "Reply sent · 10 points earned";
        mode = "nearby";
      }
      if (f.id === "cv-issue") {
        const proof = await reduce(get("photo").files[0]);
        const i = /^\d+$/.test(v.place) ? +v.place : null;
        await request("issue", {
          ...proof,
          category: v.category,
          city: v.place.startsWith("city:") ? v.place.slice(5) : null,
          section: i === null && !v.place.startsWith("city:") ? v.place : null,
          i,
          note: v.note,
          floor: v.floor,
          bay: v.bay,
          charger: i === context.i ? String(context.charger ?? "") : "",
        });
        mode = "inbox";
        routeFilter = "My cases";
        message = "Report saved. Track updates here.";
      }
      if (f.dataset.vote) {
        const id = f.dataset.vote;
        const current = data.cases.find((x) => x.id === id);
        const fields = current
          ? {
              ...(await reduce(v.photo?.size ? v.photo : null)),
              fix: await gps(),
            }
          : {};
        await request("confirmFixed", {
          id,
          fixed: e.submitter?.value === "yes",
          ...fields,
        });
        message = "Response saved.";
      }
      if (f.dataset.case) {
        const id = f.dataset.case;
        await request("update", {
          id,
          stage: +v.stage,
          remark: v.remark,
          ...(await reduce(v.photo?.size ? v.photo : null)),
          updated: data.issues.find((x) => x.id === id).updated,
        });
        message =
          "Status updated. The driver will see your reply in their inbox.";
      }
      draw();
    });
  });
  async function poll() {
    if (!document.hidden && !inFlight) {
      try {
        const old = data;
        await request("list");
        if (
          ui.open &&
          old &&
          !inFlight &&
          get("error") &&
          !ui.querySelector(
            "details[open],img,input[type=file]:valid:required",
          ) &&
          ![...ui.querySelectorAll("input[type=file]")].some(
            (el) => el.files.length,
          ) &&
          ((mode === "nearby" &&
            JSON.stringify(old.asks) !== JSON.stringify(data.asks)) ||
            (mode === "inbox" &&
              JSON.stringify(old.issues) !== JSON.stringify(data.issues)) ||
            (mode === "pmc" &&
              JSON.stringify(old.hotspots) !== JSON.stringify(data.hotspots)))
        ) {
          const section = ui.querySelector("[name=section]")?.value;
          if (section) {
            context.section = section;
            context.etaMin = +ui.querySelector("[name=etaMin]").value;
          }
          message = "New updates received";
          draw();
        }
      } catch {
        if (data && Date.now() - data.now > 300000) {
          window.communityReports = {};
          window.dispatchEvent(new Event("community-reports"));
        }
      }
    }
    setTimeout(poll, ui.open ? 9000 : 30000);
  }
  window.parkingSignal = (section, state) =>
    request("signal", { section, state });
  window.askLocals = async (section, etaMin) => {
    try {
      await request("ask", { section, etaMin });
    } catch (e) {
      message = e.message;
      return window.community("nearby", { section, etaMin });
    }
    context = { section, etaMin };
    mode = "nearby";
    message = "Request sent. Check here for the reply.";
    if (!ui.open) ui.showModal();
    draw();
  };
  window.communityPhoto = async (id) => {
    if (!ui.open) ui.showModal();
    mode = "photo";
    ui.innerHTML =
      button("Close", "close") + "<p role=status>Loading photo…</p>";
    try {
      const res = await request("proof", { id });
      const image = document.createElement("img");
      image.src = res.image;
      image.alt = "Parking evidence";
      ui.querySelector("p").replaceWith(image);
    } catch (e) {
      ui.querySelector("p").textContent = e.message;
    }
  };
  window.ownerCases = async (element, lotId) => {
    selectedLot = lotId;
    const root = document.createElement("section");
    root.className = "cvOwner";
    root.innerHTML = "<p role=status>Loading complaints…</p>";
    element.replaceChildren(root);
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    const render = () => {
      const issues = data.issues
        .filter(
          (x) => Number.isInteger(x.i) && (lotId == null || x.i === lotId),
        )
        .sort((a, b) => b.updated - a.updated);
      root.innerHTML =
        row("<h2>Complaints</h2>" + button("Refresh", "refresh")) +
        (issues.map((x) => issueCard(x)).join("") ||
          note("No complaints for this lot."));
      root.prepend(status);
    };
    const load = async () => {
      try {
        await Promise.all([request("list"), loadSites()]);
        render();
      } catch (e) {
        root.innerHTML = button("Retry", "refresh");
        status.textContent = e.message;
        root.prepend(status);
      }
    };
    root.onclick = async (event) => {
      const action = event.target.closest("[data-do]");
      if (!action) return;
      const { do: k, id } = action.dataset;
      if (k === "refresh") return load();
      try {
        const res = await request("proof", { id, after: k === "after" });
        const img = document.createElement("img");
        img.src = res.image;
        img.alt = "Case evidence";
        action.replaceWith(img);
      } catch (e) {
        status.textContent = e.message;
      }
    };
    root.onsubmit = async (event) => {
      event.preventDefault();
      const form = event.target,
        id = form.dataset.case,
        v = Object.fromEntries(new FormData(form));
      const updated = data.issues.find((x) => x.id === id)?.updated;
      event.submitter.disabled = true;
      try {
        await request("update", {
          id,
          updated,
          stage: +v.stage,
          remark: v.remark,
          ...(await reduce(v.photo?.size ? v.photo : null)),
        });
        status.textContent =
          "Complaint updated. The driver can see your reply.";
        render();
      } catch (e) {
        status.textContent = e.message;
        event.submitter.disabled = false;
      }
      status.scrollIntoView({ block: "nearest" });
    };
    await load();
  };
  if (!location.pathname.endsWith("/owner.html")) {
    const tab = document.querySelector("#driverTabs button:nth-child(3)");
    if (tab) {
      const badge = document.createElement("span");
      badge.dataset.communityAlerts = "";
      badge.hidden = true;
      badge.setAttribute("aria-live", "polite");
      tab.append(badge);
    }
    Promise.resolve(window.actorReady).then((actor) => {
      if (actor?.role !== "guest") poll();
    });
  }
})();
