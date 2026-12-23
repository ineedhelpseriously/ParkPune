// Device-local identity scopes the demo inbox. No names, emails or precise user coordinates are stored on the server.
(() => {
  const ui = document.createElement("dialog");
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
  const street = (id) =>
    id.slice(0, 2).toUpperCase() +
    " Road · " +
    (id[3] === "L" ? "Left" : "Right") +
    " · " +
    (+id[5] + 1);
  const point = (id) => data.segments[id.slice(0, 2)][+id[5]];
  const locationLabel = (x) => (x.section ? street(x.section) : site(x.i));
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
  const sectionOptions = (local) =>
    Object.keys(data.segments)
      .flatMap((k) =>
        ["L", "R"].flatMap((side) =>
          Array.from({ length: 8 }, (_, j) => k + "-" + side + "-" + j),
        ),
      )
      .map((id) => option(id, street(id), local === id))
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
      "Keep faces and plates out of frame. Reduced photos are visible to staff and participants in this case for up to 24 hours.",
    );
  const near = (x) => {
    if (!fix) return false;
    const [y, z] = point(x.section);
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
  async function request(op, fields = {}) {
    const response = await fetch("/community", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-room": location.hash.slice(1),
        "x-studio": location.hash.slice(1),
      },
      body: JSON.stringify({ op, user: user(), ...fields }),
      signal: AbortSignal.timeout(15000),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok)
      throw Error(
        result.error || "Unable to sync. Please refresh and try again.",
      );
    if (op === "proof") return result;
    data = result;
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
          : !x.mine && x.at > seen && near(x) && data.now - x.at < 600000,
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
        Error(
          "Location unavailable. Use the demo option for an unchecked reply.",
        ),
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
        () =>
          reject(
            Error(
              "Location unavailable. Allow GPS or send an unverified demo reply.",
            ),
          ),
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
          (near(x) ? " · Nearby" : ""),
      ) +
      (r
        ? row(
            "<strong>" +
              names[r.state] +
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
                    r.suspended ? "Restore access" : "Suspend device",
                    r.suspended ? "restore" : "suspend",
                    x.id,
                  )
                : ""),
          )
        : data.now - x.at >= 600000
          ? note("Request closed")
          : x.mine
            ? note("Waiting for another nearby driver…")
            : button("Answer with photo", "answer", x.id, "cvMain")) +
      "</article>"
    );
  }
  function nearby() {
    const requests = data.asks.filter(
      (x) => data.now - x.at < 600000 || x.mine || x.reply?.mine,
    );
    requests.sort((a, b) => Number(near(b)) - Number(near(a)));
    return (
      "<form id=cv-ask>" +
      label(
        "Is a spot free here?",
        "<select name=section>" + sectionOptions(context.section) + "</select>",
      ) +
      note(
        "Left and right follow travel direction. Requests close after 10 minutes.",
      ) +
      row(
        "<button class=cvMain>Ask nearby drivers</button>" +
          button(
            fix ? "Stop nearby alerts" : "Find nearby requests",
            fix ? "stop" : "locate",
          ),
      ) +
      "</form>" +
      note(
        fix
          ? "Nearby requests appear first. Your location stays in memory unless you submit a GPS check."
          : "Enable nearby alerts while this site is open. Only reply when parked.",
      ) +
      "<h3>Street checks</h3>" +
      (requests.map(taskCard).join("") ||
        note("No requests in the last 10 minutes."))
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
      photoField(true) +
      note(
        "A verified reply needs a photo from the last three minutes and a fresh GPS reading within 200 m. Exact coordinates are checked and discarded. A checked answer earns 10 points.",
      ) +
      "<label class=cvToggle><input type=checkbox name=demo>Send unverified demo instead · no GPS, points or map update</label>" +
      row(
        "<button class=cvMain>Send answer</button>" + button("Back", "nearby"),
      ) +
      "</form>"
    );
  }
  function issue() {
    const initial = context.section || "" + (context.i ?? 0);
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
      label(
        "Where did it happen?",
        "<select name=place>" +
          lots
            .map((l, i) => option(i, l.name, initial === String(i)))
            .join("") +
          sectionOptions(initial) +
          "</select>",
      ) +
      (context.charger ? note("Charger · " + escape(context.charger)) : "") +
      label(
        "Details · optional",
        '<textarea maxlength=220 name=note placeholder="What should the reviewer know?"></textarea>',
      ) +
      photoField(false) +
      note(
        "This pilot routes cases to in-app inboxes. No external authority is contacted.",
      ) +
      row(
        "<button class=cvMain>Submit issue</button>" +
          button("Track my cases", "inbox"),
      ) +
      "</form>"
    );
  }
  function issueCard(x) {
    return (
      "<article><div class=cvRow><b>" +
      escape(x.category) +
      "</b><span class=cvTag>" +
      data.stages[x.stage] +
      "</span></div>" +
      note(locationLabel(x) + " · " + escape(x.route) + " · " + when(x.at)) +
      note(escape([x.charger, x.note].filter(Boolean).join(" · "))) +
      (x.proof ? button("View photo", "proof", x.id) : "") +
      x.log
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
      (data.owner
        ? '<details><summary>Update case</summary><form data-case="' +
          x.id +
          '">' +
          label(
            "Status",
            "<select name=stage>" +
              data.stages.map((s, i) => option(i, s, i === x.stage)).join("") +
              "</select>",
          ) +
          label(
            "Reply to driver",
            "<textarea name=remark maxlength=220></textarea>",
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
      const k = locationLabel(x);
      byPlace.set(k, { item: x, count: (byPlace.get(k)?.count || 0) + 1 });
    }
    const hotspots = Array.from(byPlace.values()).sort(
      (a, b) => b.count - a.count,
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
          ? "Staff view · Case remarks are visible on the reporting device."
          : "Reports from this device only. Status updates appear here.",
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
      (items.map(issueCard).join("") || note(missing))
    );
  }
  function plot(items) {
    if (!get("hotspots") || !ui.open || chart) return;
    chart = L.map(get("hotspots"), {
      scrollWheelZoom: false,
      zoomControl: false,
    });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    }).addTo(chart);
    const pts = items
      .filter(({ item: x }) => x.section || lots[x.i])
      .map(({ item: x, count }) => {
        const l = x.section ? point(x.section) : [lots[x.i].lat, lots[x.i].lng];
        L.circleMarker(l, {
          radius: 8 + Math.sqrt(count) * 5,
          weight: 2,
          color: count >= 3 ? "#ca3838" : "#1455ce",
          fillOpacity: 0.48,
        })
          .bindTooltip(locationLabel(x) + " × " + count)
          .addTo(chart);
        return l;
      });
    if (pts.length) chart.fitBounds(pts, { padding: [25, 25], maxZoom: 16 });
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
      note(
        "Earn 10 points for a fresh photo and nearby GPS check. Unlock Trusted scout at three checks and Road captain at ten. Rejected answers lose points, carry less weight and expire sooner. Three rejections suspend posting.",
      ) +
      note(
        "Your score and inbox belong to this browser. Clearing site data removes your access.",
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
        "Flagged replies are removed from live availability during review. Suspend affects posting on this device profile only.",
      ) + (answers.map(taskCard).join("") || note("No replies to review."))
    );
  }
  const pages = { issue, nearby, points, answer, inbox, moderation };
  const titles = {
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
    const links = [
      "nearby",
      "issue",
      "inbox",
      "points",
      ...(data.owner ? ["moderation"] : []),
    ];
    ui.innerHTML =
      "<div class=cvTitle><h2>" +
      titles[mode] +
      "</h2>" +
      button("×", "close", "", "cvClose") +
      "</div><div class=cvNav>" +
      links
        .map((k) =>
          button(
            {
              nearby: "Street",
              issue: "Report",
              inbox: "Inbox",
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
    attempt(async () => {
      if (Object.hasOwn(pages, k)) {
        mode = k;
        context = k === "answer" ? { id } : {};
        routeFilter = "All";
        draw();
        return;
      }
      if (k === "proof") {
        const result = await request("proof", { id });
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
              : "Suspend posting for this device?",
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
        await request("ask", { section: v.section });
        message = "Request open for 10 minutes. Check here for the reply.";
      }
      if (f.id === "cv-answer") {
        const proof = await reduce(get("photo").files[0]);
        const loc = v.demo ? null : await gps();
        await request("answer", {
          id: context.id,
          state: +v.state,
          fix: loc,
          demo: !!v.demo,
          ...proof,
        });
        message = v.demo
          ? "Demo reply sent. No points awarded."
          : "Reply sent · 10 points earned";
        mode = "nearby";
      }
      if (f.id === "cv-issue") {
        const proof = await reduce(get("photo").files[0]);
        const i = /^\d+$/.test(v.place) ? +v.place : null;
        await request("issue", {
          ...proof,
          category: v.category,
          section: i === null ? v.place : null,
          i,
          note: v.note,
          charger: i === context.i ? String(context.charger ?? "") : "",
        });
        mode = "inbox";
        routeFilter = "My cases";
        message =
          "Sent to the " +
          data.issues.find((x) => x.mine).route +
          " demo inbox.";
      }
      if (f.dataset.case) {
        const id = f.dataset.case;
        await request("update", {
          id,
          stage: +v.stage,
          remark: v.remark,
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
          !ui.querySelector("details[open],img") &&
          ((mode === "nearby" &&
            JSON.stringify(old.asks) !== JSON.stringify(data.asks)) ||
            (mode === "inbox" &&
              JSON.stringify(old.issues) !== JSON.stringify(data.issues)))
        ) {
          const section = ui.querySelector("[name=section]")?.value;
          if (section) context.section = section;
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
  poll();
})();
