"use strict";
const $ = (id) => document.getElementById(id),
  escapeText = (s) =>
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
const routes = {
  summary: ["chart-no-axes-combined", "Overview"],
  bookings: ["ticket", "Bookings"],
  chargers: ["zap", "EV stations"],
  passes: ["calendar-days", "Monthly passes"],
  team: ["users", "Staff & offers"],
  money: ["wallet", "Settlements"],
  review: ["shield-check", "Approvals"],
  newlot: ["map-pin-plus", "Add a lot"],
};
const money = (n) =>
  "₹" + (Number(n) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const fmt = (t, date = true) =>
  t
    ? new Date(t).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        ...(date ? { day: "numeric", month: "short" } : {}),
        hour: "numeric",
        minute: "2-digit",
      })
    : "—";
const add = (list, key) =>
  list.reduce((sum, item) => sum + (Number(item[key]) || 0), 0);
const tag = (s, yes = false) =>
  '<span class="tag ' + (yes ? "good" : "") + '">' + escapeText(s) + "</span>";
const act = (key, label, id = "", primary = false) =>
  `<button data-action="${key}" data-id="${escapeText(id)}" class="${primary ? "primary" : ""}">${label}</button>`;
const group = (...items) => "<div class=actions>" + items.join("") + "</div>";
const box = (title, body, action = "") =>
  "<article><div class=line><h2>" +
  title +
  "</h2>" +
  action +
  "</div>" +
  body +
  "</article>";
const tiles = (rows) =>
  "<div class=tiles>" +
  rows
    .map(
      ([a, b, c]) =>
        "<article><small>" +
        a +
        "</small><strong>" +
        b +
        "</strong><p>" +
        c +
        "</p></article>",
    )
    .join("") +
  "</div>";
const table = (heads, rows, empty) =>
  rows.length
    ? "<div class=table><table><thead><tr>" +
      heads.map((h) => "<th>" + h + "</th>").join("") +
      "</tr></thead><tbody>" +
      rows
        .map(
          (row) =>
            "<tr>" +
            row.map((cell) => "<td>" + cell + "</td>").join("") +
            "</tr>",
        )
        .join("") +
      "</tbody></table></div>"
    : "<p>" + empty + "</p>";
const input = (caption, name, value = "", options = "") =>
  `<label>${caption}<input name="${name}" value="${escapeText(value)}" ${options} required></label>`;
const number = (caption, name, value, min, max, step = 1) =>
  input(
    caption,
    name,
    value,
    `type=number min="${min}" max="${max}" step="${step}"`,
  );
const select = (caption, name, choices, selected) =>
  `<label>${caption}<select name="${name}">${choices.map((k) => "<option " + (k === selected ? "selected" : "") + ">" + escapeText(k) + "</option>").join("")}</select></label>`;
let page = new URLSearchParams(location.search).get("tab") || "summary",
  i = 0,
  db,
  lots = [],
  loading = false,
  saving = false,
  toastTimer;
if (!Object.hasOwn(routes, page)) page = "summary";
const headers = {
  "Content-Type": "application/json",
  "x-studio": location.hash.slice(1),
};
for (const id of ["studio", "staff", "inbox"]) $(id).href += location.hash;
async function api(body, path = "/operations") {
  const res = await fetch(path, {
    headers,
    method: "POST",
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const result = await res.json().catch(() => ({}));
  if (!res.ok || result.error)
    throw Error(
      result.error?.message ||
        result.error ||
        "Update failed. Refresh to check the current status.",
    );
  return result;
}
function notify(text) {
  clearTimeout(toastTimer);
  $("toast").textContent = text;
  $("toast").hidden = false;
  toastTimer = setTimeout(() => ($("toast").hidden = true), 4500);
}
async function load() {
  if (loading) return;
  loading = true;
  try {
    const [state, res] = await Promise.all([
      api({ op: "list" }),
      fetch("/garages", { headers, signal: AbortSignal.timeout(12000) }),
    ]);
    if (!res.ok) throw Error("Unable to load garage inventory");
    const data = await res.json();
    if (!Array.isArray(data) || !data.length || !state.chargers)
      throw Error("Waiting for operations service");
    db = state;
    lots = data;
    if (typeof syncSites === "function") syncSites(lots);
    if (!lots[i]) i = 0;
    $("site").innerHTML = lots
      .map(
        (g, n) =>
          '<option value="' +
          n +
          '">' +
          escapeText(
            g.site?.name || locationsData[n]?.name || "Facility " + (n + 1),
          ) +
          "</option>",
      )
      .join("");
    $("site").value = i;
    render();
  } catch (e) {
    $("access").textContent = e.message + " · Retry with Refresh";
    if (!db) $("panel").textContent = "Connection interrupted.";
  } finally {
    loading = false;
  }
}
function openEditor(title, fields, submit, handler) {
  $("edit").innerHTML =
    "<h2>" +
    title +
    "</h2>" +
    fields +
    "<p role=alert id=err></p>" +
    group(
      "<button type=button id=quit>Cancel</button>",
      "<button class=primary type=submit>" + submit + "</button>",
    );
  $("quit").onclick = () => $("sheet").close();
  $("edit").onsubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    const form = new FormData(e.target),
      values = Object.fromEntries(form);
    for (const field of e.target.querySelectorAll("input[type=number]"))
      values[field.name] = field.valueAsNumber;
    saving = true;
    e.target.inert = true;
    try {
      await handler(values);
      $("sheet").close();
      notify("Saved");
      await load();
    } catch (error) {
      $("err").textContent = error.message;
    } finally {
      saving = false;
      e.target.inert = false;
    }
  };
  $("sheet").showModal();
}
$("sheet").oncancel = (e) => {
  if (saving) e.preventDefault();
};
const save =
  (op, base = {}) =>
  (values) =>
    api({ ...base, ...values, op, i });
const scoped = (rows) => (rows || []).filter((r) => r.i === i);
const bookings = () =>
  [...lots[i].bookings, ...(lots[i].history || [])].sort((a, b) => b.a - a.a);

function records(rows) {
  return table(
    ["Arrival", "Reference", "Bay", "Status", "Amount", "Credit", "Overstay"],
    rows.map((t) => [
      fmt(t.a),
      escapeText(t.ref || "—"),
      "F" + (t.floor + 1) + " · " + t.num,
      tag(t.state || "Confirmed", !!t.arrivedAt) +
        (t.stars ? " · " + t.stars + "★" : ""),
      money(t.price),
      money(t.credit),
      money(t.fee),
    ]),
    "No reservations yet. Reserve a bay on the driver map to see it here.",
  );
}
function balances() {
  const rows = bookings(),
    sales = add(rows, "price"),
    credits = add(rows, "credit"),
    fees = add(rows, "fee"),
    passes = add(
      scoped(db.passes).filter((p) => !p.revokedAt),
      "price",
    ),
    charging = add(scoped(db.sessions), "amount");
  const rev = sales + fees - credits + passes + charging,
    cut = Math.round(Math.max(0, sales - credits) * 0.1 * 100) / 100,
    settled = add(scoped(db.payouts), "amount");
  return {
    sales,
    fees,
    credits,
    passes,
    charging,
    rev,
    cut,
    settled,
    due: Math.round((rev - cut - settled) * 100) / 100,
  };
}
function summary() {
  const g = lots[i],
    b = bookings(),
    floorStats = g.floors.map((f, k) => {
      const all = f.bays.filter((o) => parking(o) && o.mode !== "Closed");
      const x = g.liveFloors?.[k];
      return {
        count: x?.capacity ?? all.length,
        busy: x?.occupied ?? all.filter((o) => o.mode === "Occupied").length,
        status: x?.status,
        at: x?.at,
      };
    });
  const total = add(floorStats, "count"),
    busy = add(floorStats, "busy"),
    percent = total ? Math.round((busy / total) * 100) : 0,
    up = b.filter((t) => t.a > Date.now() && !t.releasedAt).length;
  const bars = Array.from({ length: 8 }, (_, k) => {
    const end = Date.now() - (7 - k) * 36e5;
    const seen = b.filter(
      (t) =>
        t.arrivedAt &&
        t.arrivedAt <= end &&
        (!t.leftAt || t.leftAt > end) &&
        (!t.releasedAt || t.releasedAt > end),
    ).length;
    return (
      '<div title="' +
      fmt(end) +
      " · " +
      seen +
      ' parked">' +
      seen +
      '<i style="height:' +
      Math.max(2, Math.min(100, (seen / Math.max(total, 1)) * 100)) +
      'px"></i>' +
      new Date(end + 19800000).toISOString().slice(11, 13) +
      "h</div>"
    );
  }).join("");
  const counts = Array(24).fill(0);
  for (const t of b) if (t.a) counts[new Date(t.a + 19800000).getUTCHours()]++;
  const peak = counts.indexOf(Math.max(...counts)),
    suggested = percent >= 85 ? 1.1 : percent < 35 ? 0.95 : 1;
  return (
    tiles([
      ["OCCUPANCY", percent + "%", busy + " of " + total + " spaces"],
      ["ARRIVALS", up, "Upcoming reservations"],
      ["NET SALES", money(balances().rev), "All records · before share"],
      [
        "OVERSTAYS",
        b.filter(
          (t) =>
            t.arrivedAt && t.end < Date.now() && !t.leftAt && !t.releasedAt,
        ).length,
        "Still parked",
      ],
    ]) +
    "<div class=duo>" +
    box(
      "Floor occupancy",
      floorStats
        .map(
          (f, k) =>
            "<div class=line><b>Floor " +
            (k + 1) +
            "</b>" +
            tag(f.status || "No update") +
            "<span>" +
            f.busy +
            " / " +
            f.count +
            '</span></div><div class=track><i style="width:' +
            Math.min(100, (100 * f.busy) / Math.max(f.count, 1)) +
            '%"></i></div>',
        )
        .join("") +
        '<a href="' +
        escapeText($("staff").href) +
        '">Manage arrivals ↗</a>',
    ) +
    box(
      "Parked cars · last 8 hours",
      "<p>Checked-in bookings at each interval, excluding walk-ins.</p><div class=graph>" +
        bars +
        "</div>",
    ) +
    "</div>" +
    box(
      "Pricing insight",
      "<p>" +
        (!b.length
          ? "Collect bookings to identify your busiest arrival hour."
          : "Busiest arrival hour in recorded reservations · " +
            peak +
            ":00 IST (" +
            counts[peak] +
            " starts).") +
        "</p><p>At " +
        percent +
        "% current occupancy, " +
        (suggested === 1
          ? "hold"
          : suggested > 1
            ? "try a 10% increase to"
            : "test a 5% discount at") +
        " " +
        money(Math.round(g.price * suggested)) +
        "/hr. The studio price stays unchanged.</p>",
      '<a href="' + escapeText($("studio").href) + '">Edit pricing ↗</a>',
    ) +
    box(
      "Recent bookings",
      records(b.slice(0, 5)),
      act("show", "View all", "bookings"),
    )
  );
}

function stations() {
  return (
    box(
      "Charging points",
      table(
        ["Charger", "Connector", "₹ / kWh", "State", "Controls"],
        scoped(db.chargers).map((c) => [
          escapeText(c.name),
          c.connector,
          money(c.price),
          tag(
            c.active ? c.status : "Pending",
            c.active && c.status === "Working",
          ),
          db.owner
            ? group(
                ...[
                  c.active &&
                    c.status !== "Out of order" &&
                    act(
                      c.status === "Working" ? "start" : "stop",
                      c.status === "Working" ? "Start" : "Finish",
                      c.id,
                      true,
                    ),
                  c.status !== "In use" && act("charger", "Edit", c.id),
                  c.active &&
                    c.status !== "In use" &&
                    act(
                      "out",
                      c.status === "Working" ? "Mark broken" : "Repair",
                      c.id,
                    ),
                  c.status !== "In use" && act("unlist", "Remove", c.id),
                ].filter(Boolean),
              )
            : "Preview",
        ]),
        "No charging points at this facility.",
      ),
      db.owner ? act("charger", "Add charger", "", true) : "",
    ) +
    (db.owner
      ? box(
          "Session history",
          table(
            ["Station", "Start", "End", "kWh", "Charge"],
            scoped(db.sessions)
              .reverse()
              .map((s) => [
                escapeText(s.name),
                fmt(s.start),
                s.end ? fmt(s.end) : "Charging",
                s.kwh ?? "—",
                money(s.amount),
              ]),
            "Start a session to record usage.",
          ),
        )
      : "")
  );
}
function passes() {
  const plan = db.plans.find((x) => x.i === i);
  return (
    box(
      "30-day walk-in plan",
      "<strong>" +
        money(plan?.price) +
        "</strong><p>" +
        (plan?.enabled ? "Available on the driver map." : "New sales paused.") +
        " A pass covers walk-ins only and does not guarantee a bay.</p>",
      db.owner ? act("plan", "Manage plan", "", true) : "",
    ) +
    (db.owner
      ? box(
          "Pass registry",
          "<p>Check the first eight characters of a driver’s pass ID and confirm it is active here.</p><button data-action=checkPass>Check pass</button>" +
            table(
              ["Code", "Valid from", "Valid to", "Status", "Paid", ""],
              scoped(db.passes)
                .reverse()
                .map((p) => [
                  p.id.slice(0, 8).toUpperCase(),
                  fmt(p.start),
                  fmt(p.end),
                  tag(
                    p.active ? "Active" : p.revokedAt ? "Revoked" : "Expired",
                    p.active,
                  ),
                  money(p.price),
                  p.active ? act("revoke", "Revoke", p.id) : "",
                ]),
              "No monthly passes yet.",
            ),
        )
      : "")
  );
}
function team() {
  return (
    (db.owner
      ? box(
          "Staff roster",
          "<p>Use demo aliases. The roster records shifts and does not grant publishing access.</p>" +
            table(
              ["Alias", "Role", "Shift", "Status", ""],
              scoped(db.staff).map((s) => [
                escapeText(s.name),
                s.role,
                s.shift,
                tag(s.active ? "Assigned" : "Inactive", s.active),
                act("staffToggle", s.active ? "Deactivate" : "Assign", s.id),
              ]),
              "Add your first team member.",
            ),
          act("staff", "Add staff", "", true),
        )
      : "") +
    box(
      "Local offers",
      table(
        ["Offer", "Code", "Status", ""],
        scoped(db.offers).map((o) => [
          escapeText(o.name),
          escapeText(o.code),
          tag(o.active ? "Active" : "Hidden", o.active),
          db.owner
            ? act("offerToggle", o.active ? "Hide" : "Publish", o.id)
            : "",
        ]),
        "No offers listed.",
      ),
      db.owner ? act("offer", "Add offer", "", true) : "",
    )
  );
}
function settlements() {
  const m = balances();
  return (
    tiles([
      ["PARKING", money(m.sales), "Before credits"],
      ["CREDITS", money(m.credits), "Refunds & no-shows"],
      [
        "OTHER SALES",
        money(m.charging + m.passes + m.fees),
        "Charging, passes & overstay",
      ],
      ["BALANCE", money(m.due), "After 10% parking share"],
    ]) +
    box(
      "Payouts",
      "<p>Simulated platform share " +
        money(m.cut) +
        " · paid out " +
        money(m.settled) +
        "</p>" +
        table(
          ["Paid at", "Amount"],
          scoped(db.payouts)
            .reverse()
            .map((x) => [fmt(x.at), money(x.amount)]),
          "No payouts recorded.",
        ),
      m.due > 0 ? act("payout", "Record payout", "", true) : "",
    ) +
    box(
      "Payment disputes",
      "<p>Match each request to a booking before issuing a demo credit. Refunds use the booking ledger, not the amount requested.</p>" +
        table(
          ["Reference", "Reason", "Requested", "Decision", ""],
          scoped(db.disputes)
            .reverse()
            .map((d) => [
              escapeText(d.reference),
              escapeText(d.reason),
              money(d.amount),
              tag(d.status) + " " + escapeText(d.note),
              d.status === "Open" ? act("decision", "Review", d.id) : "",
            ]),
          "All clear. No payment disputes.",
        ),
    ) +
    box(
      "Refund desk",
      table(
        ["Reference", "Arrival", "Paid", "State", ""],
        bookings()
          .filter(
            (t) =>
              t.ref &&
              (t.credit ?? 0) < t.price &&
              !["parked", "overstay", "refunded", "cancelled"].includes(
                t.state,
              ),
          )
          .map((t) => [
            escapeText(t.ref),
            fmt(t.a),
            money(t.price),
            tag(t.state),
            act("refund", "Refund", t.ref),
          ]),
        "No outstanding reservations eligible for review.",
      ),
    )
  );
}
function review() {
  return (
    box(
      "New lot applications",
      table(
        ["Lot", "Details", "Hourly", "Status", ""],
        db.lots.map((l) => [
          escapeText(l.name),
          l.road.toUpperCase() +
            " · " +
            l.floors +
            " × " +
            l.bays +
            " bays · " +
            l.hours,
          money(l.price),
          tag(l.active ? "Approved" : "Review", l.active),
          l.active
            ? ""
            : group(
                act("approveLot", "Approve", l.id, true),
                act("reject", "Reject", l.id),
              ),
        ]),
        "No applications yet.",
      ),
      act("show", "Add lot", "newlot"),
    ) +
    box(
      "EV operator listings",
      table(
        ["Operator / station", "Lot", "Connector", ""],
        db.chargers
          .filter((c) => !c.active)
          .map((c) => [
            escapeText(c.name),
            escapeText(locationsData[c.i]?.name),
            c.connector,
            group(
              act("approveCharger", "Approve", c.id, true),
              act("unlist", "Reject", c.id),
            ),
          ]),
        "No pending stations.",
      ),
    ) +
    box(
      "Community reports",
      "<p>Review reported content and repeat offenders in the moderation queue.</p>",
      '<a href="/?tool=moderation' +
        escapeText(location.hash) +
        '">Moderate ↗</a>',
    )
  );
}
function newLot() {
  return box(
    "List a parking facility",
    "<p>1. Enter a site name and its location in Pune.</p><p>2. Set the floor count, starter bays, hours and rates.</p><p>3. Review and submit. A platform reviewer approves the listing before it appears on the driver map. Then refine its floor plans in Garage studio.</p>",
    act("wizard", "Start setup", "", true),
  );
}
function render() {
  $("nav").innerHTML = Object.entries(routes)
    .map(
      ([k, [icon, title]]) =>
        `<button data-action="show" data-id="${k}" aria-current="${page === k}"><i data-lucide="${icon}"></i>${title}</button>`,
    )
    .join("");
  $("title").textContent = routes[page][1];
  $("mode").textContent =
    (db.owner ? "OPERATOR" : "PREVIEW") +
    " / " +
    fmt(Date.now(), false) +
    " IST";
  $("access").textContent = db.owner
    ? ""
    : "Read-only preview. Open the private Garage studio link, then choose Operations to manage this site.";
  const views = {
    summary,
    bookings: () => box("Reservation log", records(bookings())),
    chargers: stations,
    passes,
    team,
    money: settlements,
    review,
    newlot: newLot,
  };
  $("panel").innerHTML =
    !db.owner && ["review", "newlot", "money"].includes(page)
      ? box(
          "Private workspace",
          "<p>Owner access is required to see this information.</p>",
        )
      : views[page]();
  lucide.createIcons();
}
const confirmChange = (title, note, handler) =>
  openEditor(title, "<p>" + note + "</p>", "Confirm", handler);
function wizard() {
  openEditor(
    "1 / 3 · Facility",
    input("Lot name", "name", "", "maxlength=55") +
      select("Area", "road", ["fc", "jm"], "fc") +
      "<p>Use fc for FC Road and jm for JM Road.</p><div class=duo>" +
      number("Latitude", "lat", 18.522, 18.4, 18.7, "any") +
      number("Longitude", "lng", 73.842, 73.7, 74, "any") +
      "</div>",
    "Continue",
    () => {},
  );
  $("edit").onsubmit = (e) => {
    e.preventDefault();
    const x = Object.fromEntries(new FormData(e.target));
    x.lat = +x.lat;
    x.lng = +x.lng;
    openEditor(
      "2 / 3 · Floor & rates",
      "<div class=duo>" +
        number("Floors", "floors", 1, 1, 8) +
        number("Bays per floor", "bays", 20, 1, 200) +
        number("Hourly rate · ₹", "price", 40, 1, 10000) +
        number("Bookable %", "quota", 35, 0, 100) +
        number("Grace · min", "grace", 15, 1, 60) +
        number("Overstay ₹ / hour", "overstay", 50, 0, 500) +
        input("Opens · IST", "open", "00:00", "type=time step=3600") +
        input("Closes · IST", "close", "00:00", "type=time step=3600") +
        "</div><p>Use 00:00 for midnight. Set both fields to 00:00 to open all day.</p>",
      "Review",
      () => {},
    );
    $("edit").onsubmit = (e) => {
      e.preventDefault();
      for (const field of e.target.querySelectorAll("input"))
        x[field.name] =
          field.type === "number" ? field.valueAsNumber : field.value;
      if (x.close !== "00:00" && x.open >= x.close) {
        $("err").textContent =
          "Set closing later than opening, or choose midnight.";
        return;
      }
      openEditor(
        "3 / 3 · Review application",
        "<h3>" +
          escapeText(x.name) +
          "</h3><p>" +
          x.road.toUpperCase() +
          " Road · " +
          x.lat +
          ", " +
          x.lng +
          "</p><p>" +
          x.floors +
          " floors × " +
          x.bays +
          " bays · " +
          x.quota +
          "% reserved</p><p>" +
          x.open +
          "–" +
          x.close +
          " IST · " +
          money(x.price) +
          "/hr · " +
          x.grace +
          " min grace · " +
          money(x.overstay) +
          "/hr overstay</p>",
        "Submit for approval",
        async () => {
          await api({ ...x, op: "lot" });
          page = "review";
        },
      );
    };
  };
}

async function refund(ref) {
  const t = bookings().find((b) => b.ref === ref);
  if (!t) throw Error("No matching booking at this facility.");
  if (t.state === "refunded" || (t.price > 0 && t.credit >= t.price)) return;
  await api({ op: "refund", i, data: { ref } }, "/garages");
}
function go(key, id) {
  const cg = db.chargers.find((x) => x.id === id);
  switch (key) {
    case "show":
      page = id;
      render();
      break;
    case "staff":
      openEditor(
        "Assign a staff member",
        input("Demo alias", "name", "", "maxlength=45") +
          select("Role", "role", ["Attendant", "Supervisor", "EV operator"]) +
          select("Shift", "shift", ["Morning", "Evening", "Night"]),
        "Add staff",
        save("staff"),
      );
      break;
    case "staffToggle":
    case "offerToggle": {
      const collection = key === "staffToggle" ? "staff" : "offers",
        row = db[collection].find((x) => x.id === id);
      confirmChange(
        row.active ? "Deactivate?" : "Activate?",
        escapeText(row.name),
        save("toggle", { id, collection, active: !row.active }),
      );
      break;
    }
    case "offer":
      openEditor(
        "New local offer",
        input("Offer", "name", "", "maxlength=72") +
          input("Redemption code", "code", "", "maxlength=24"),
        "Publish demo offer",
        save("offer"),
      );
      break;
    case "checkPass": {
      openEditor(
        "Validate a pass",
        input(
          "Pass code",
          "code",
          "",
          "minlength=8 maxlength=36 autocomplete=off",
        ),
        "Check status",
        () => {},
      );
      $("edit").onsubmit = (e) => {
        e.preventDefault();
        const code = new FormData(e.target).get("code").trim().toLowerCase();
        const pass = scoped(db.passes).find((p) =>
          p.id.toLowerCase().startsWith(code),
        );
        $("err").textContent = !pass
          ? "No matching pass for this site."
          : pass.active && pass.end > Date.now()
            ? "Active · walk-in parking until " + fmt(pass.end) + " IST."
            : "This pass has expired or been revoked.";
      };
      break;
    }
    case "plan": {
      const p = db.plans.find((x) => x.i === i);
      openEditor(
        "30-day plan",
        number("Price · ₹", "price", p.price, 1, 100000) +
          select(
            "New sales",
            "enabled",
            ["Open", "Paused"],
            p.enabled ? "Open" : "Paused",
          ),
        "Update plan",
        (x) =>
          api({ op: "plan", i, price: x.price, enabled: x.enabled === "Open" }),
      );
      break;
    }
    case "revoke":
      confirmChange(
        "Revoke pass?",
        id.slice(0, 8).toUpperCase() +
          " will expire now. Sales totals will exclude this pass.",
        save("revoke", { id }),
      );
      break;
    case "charger":
      openEditor(
        cg ? "Edit charger" : "Register a charging point",
        input("Station / operator name", "name", cg?.name, "maxlength=48") +
          select(
            "Connector",
            "connector",
            ["CCS2", "Type 2", "CHAdeMO", "Bharat AC-001", "Bharat DC-001"],
            cg?.connector,
          ) +
          number("Rate · ₹ per kWh", "price", cg?.price ?? 16, 0, 500),
        cg ? "Update" : "Request approval",
        save("charger", { id }),
      );
      break;
    case "start":
      confirmChange(
        "Start demo charging?",
        escapeText(cg.name) + " · " + money(cg.price) + "/kWh",
        save("status", { id, status: "In use" }),
      );
      break;
    case "stop":
      openEditor(
        "Complete session",
        number("Energy delivered · kWh", "kwh", 1, 0, 1000, 0.01),
        "Finish",
        save("status", { id, status: "Working" }),
      );
      break;
    case "out":
      confirmChange(
        "Update equipment status?",
        escapeText(cg.name),
        save("status", {
          id,
          status: cg.status === "Working" ? "Out of order" : "Working",
        }),
      );
      break;
    case "unlist":
      confirmChange(
        "Remove station?",
        escapeText(cg.name) + " will be removed. Session history remains.",
        save("unlist", { id }),
      );
      break;
    case "decision": {
      const d = db.disputes.find((d) => d.id === id);
      openEditor(
        "Resolve dispute",
        "<p>" +
          escapeText(d.reference) +
          " · " +
          escapeText(d.reason) +
          "</p>" +
          select("Decision", "status", ["Resolved", "Declined", "Refunded"]) +
          input("Resolution note", "note", "", "maxlength=160"),
        "Confirm decision",
        async (x) => {
          if (x.status === "Refunded") await refund(d.reference);
          await api({ ...x, op: "settle", id });
        },
      );
      break;
    }
    case "refund":
      confirmChange(
        "Refund booking?",
        escapeText(id) + " will be released and credited to the demo wallet.",
        () => refund(id),
      );
      break;
    case "payout": {
      const m = balances();
      confirmChange(
        "Settle available balance?",
        money(m.due) + " will be marked as paid. No funds move.",
        save("payout", {
          amount: m.due,
          ref: "settle-" + m.rev + "-" + m.cut + "-" + m.settled,
        }),
      );
      break;
    }
    case "approveLot":
    case "reject":
      confirmChange(
        key === "reject" ? "Reject application?" : "Publish lot?",
        escapeText(db.lots.find((x) => x.id === id).name),
        save("approveLot", { id, reject: key === "reject" }),
      );
      break;
    case "approveCharger":
      confirmChange(
        "Approve listing?",
        escapeText(cg.name) + " will appear on the map.",
        save("approveCharger", { id }),
      );
      break;
    case "wizard":
      wizard();
      break;
  }
}
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-action]");
  if (el && db) go(el.dataset.action, el.dataset.id);
});
$("site").onchange = () => {
  i = +$("site").value;
  render();
};
$("reload").onclick = load;
load();
setInterval(() => {
  if (!document.hidden && !saving && !$("sheet").open) load();
}, 15000);
