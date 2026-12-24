const $ = (id) => document.getElementById(id),
  gate = document.body.dataset.role === "gate";
let media = null,
  site,
  g,
  user;
const note = (s) => ($("result").textContent = s);
const time = (v) =>
  new Date(v).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
const stamp = (t) => time(t.a) + " – " + time(t.end) + " IST";
const bay = (t) =>
  "Floor " + (t.floor + 1) + " · Bay " + (t.prefix || "") + t.num;
async function api(op, data) {
  const res = await fetch("/garages", {
    method: op ? "POST" : "GET",
    headers: { "Content-Type": "application/json" },
    body: op ? JSON.stringify({ op, data, i: site }) : undefined,
    signal: AbortSignal.timeout(12000),
  });
  const result = await res.json();
  if (!res.ok)
    throw Error(
      result.message ||
        {
          409: "This action is unavailable. Check the latest floor status.",
          422: "Plate or bay does not match.",
          403: "Outside your assigned area.",
          404: "Check-in code not found.",
        }[res.status] ||
        "Could not update. Try again.",
    );
  return result;
}
function queue() {
  const now = Date.now();
  const list = g.bookings
    .filter((t) => t.ref && (!gate || t.state !== "confirmed"))
    .sort((a, b) => a.a - b.a);
  $("updated").textContent =
    locationsData[site].name + " · " + time(now) + " IST · Demo";
  $("queue").innerHTML =
    list
      .map(
        (t) =>
          `<div class=queueRow><div><b>${t.vehicle} · ${bay(t)}</b>${stamp(t)}<p><small class="${t.state === "overstay" ? "warning" : "emphasis"}">${t.state}${t.state === "overstay" ? " · " + Math.ceil((now - t.end) / 60000) + " min late" : ""}${t.flagged ? " · Flagged" : ""}</small></p></div><button data-ref="${t.ref}">View</button>${!gate && t.state === "overstay" ? '<button data-remind="' + t.ref + '">Remind driver</button>' : ""}</div>`,
      )
      .join("") || "<p>No active bookings here.</p>";
  $("floors").innerHTML =
    g.liveFloors
      .map((x, f) => {
        if (
          gate
            ? g.floors[f].mode !== "walkin"
            : user.role !== "admin" && !user.floors.includes(f)
        )
          return "";
        const full = x.status === "Full" || x.occupied >= x.capacity;
        return `<div class=deskFloor><b>Floor ${f + 1} · ${full ? "Full" : x.capacity - x.occupied + " free"}</b><p>${x.occupied}/${x.capacity} used or reserved</p>
 ${gate ? `<button class=solid data-floor=${f} data-delta=1 ${full ? "disabled" : ""}>Walk-in car in</button><button data-floor=${f} data-delta=-1 ${x.walkIns ? "" : "disabled"}>Car out</button>` : ""}
 <button data-floor=${f} data-status="${x.manual ? "Auto" : "Full"}">${x.manual ? "Resume automatic count" : "Mark full for 30 min"}</button></div>`;
      })
      .join("") || "<p>No matching floors.</p>";
}
async function refresh() {
  try {
    const rows = await api();
    syncSites(rows);
    g = rows[site];
    queue();
  } catch {
    $("updated").textContent = "Disconnected. Retrying…";
  }
}
function panel(content, cls = "") {
  $("detail").className = cls;
  $("details").innerHTML = content;
  $("alert").textContent = "";
  if (!$("detail").open) $("detail").showModal();
}
function display(t, scan) {
  const enter = !!scan,
    park = !gate && t.state === "entered";
  panel(`<h2>${t.vehicle}</h2><b>${bay(t)}</b><p>${stamp(t)} · ${t.state}</p>
 ${enter || park ? `<form id=match><label><input type=checkbox required> Plate matches</label>${park ? "<label>Observed bay number<input id=num required type=number min=1></label>" : ""}<button class=solid>${enter ? "Allow entry" : "Confirm parked in bay " + t.num}</button></form>` : ""}
 ${park ? "<button id=blocked>Bay is blocked</button>" : ""}
 ${!enter && t.state !== "confirmed" ? "<button id=leave>Car left</button>" : ""}
 ${!enter ? "<button id=flag>" + (t.flagged ? "Clear flag" : "Flag bay") + "</button>" : ""}
 ${gate ? "" : "<div class=mapFrame><div class=blueprint id=plan></div></div>"}`);
  if (!gate) {
    drawUnits(
      $("plan"),
      g.floors[t.floor],
      (b) => g.bookings.some((x) => x.id === b.id),
      t.id,
    );
    $("plan").inert = true;
    $("plan")
      .querySelector(".selected")
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }
  async function send(op) {
    $("detail").inert = true;
    try {
      const r = await api(op, {
        ref: t.ref,
        scan,
        matches: true,
        vehicle: t.vehicle,
        floor: t.floor,
        num: op === "park" ? +$("num").value : t.num,
      });
      if (op === "enter")
        panel(
          "<h2>Allow in. Send to Floor " +
            (r.floor + 1) +
            "</h2><h3>" +
            r.vehicle +
            " · " +
            bay(r) +
            "</h3>" +
            stamp(r),
          "ok",
        );
      else {
        $("detail").close();
        note(
          op === "blocked"
            ? r.state === "refunded"
              ? "No alternative. Full demo refund issued."
              : "Move to " + bay(r)
            : op === "leave"
              ? "Departure recorded. Fee ₹" + (r.fee || 0)
              : "Updated · " + bay(r),
        );
      }
      await refresh();
    } catch (e) {
      if (op === "enter") invalid(e.message);
      else $("alert").textContent = e.message;
    } finally {
      $("detail").inert = false;
    }
  }
  if ($("match"))
    $("match").onsubmit = (e) => {
      e.preventDefault();
      send(enter ? "enter" : "park");
    };
  for (const op of ["leave", "flag", "blocked"])
    if ($(op))
      $(op).onclick = () => {
        if (
          op === "blocked" &&
          !confirm(
            "Mark occupied and reassign this bay? If none is available, a full demo refund will be issued.",
          )
        )
          return;
        send(op);
      };
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-ref],[data-remind],[data-floor]");
  if (!b) return;
  const { ref, remind, floor, status, delta } = b.dataset;
  if (ref) return display(g.bookings.find((t) => t.ref === ref));
  b.disabled = true;
  try {
    if (remind) await api("remind", { ref: remind });
    else
      await api("floor", {
        floor: +floor,
        status,
        delta: delta ? +delta : undefined,
      });
    note(
      remind
        ? "Reminder sent."
        : delta === "1"
          ? "Send walk-in to Floor " + (+floor + 1)
          : "Floor updated.",
    );
    await refresh();
  } catch (e) {
    note(e.message);
  } finally {
    b.disabled = false;
  }
});
function invalid(reason) {
  panel("<h2>Not valid</h2>", "bad");
  $("alert").textContent = reason;
}
async function verify(raw) {
  closeCamera();
  const m = /^PP1:(\d+):([a-f0-9]{32})$/.exec(raw.trim());
  if (!m) return invalid("Use the driver's check-in code.");
  if (+m[1] !== site) return invalid("This code is for another garage.");
  try {
    const t = await api("verify", { scan: m[2] });
    $("code").value = "";
    display(t, m[2]);
  } catch (e) {
    invalid(e.message);
  }
}
function closeCamera() {
  if (!gate) return;
  if (media) media.getTracks().forEach((t) => t.stop());
  media = null;
  $("video").srcObject = null;
  $("video").hidden = true;
  $("scan").textContent = "Scan QR";
}
if (gate) {
  $("verify").onsubmit = (e) => {
    e.preventDefault();
    verify($("code").value);
  };
  $("scan").onclick = async () => {
    if (media) return closeCamera();
    try {
      if (!window.jsQR) throw Error();
      media = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      const stream = media,
        v = $("video"),
        canvas = document.createElement("canvas"),
        ctx = canvas.getContext("2d", { willReadFrequently: true });
      v.hidden = false;
      v.srcObject = stream;
      await v.play();
      $("scan").textContent = "Stop camera";
      const frame = () => {
        if (media !== stream) return;
        canvas.width = Math.min(720, v.videoWidth);
        canvas.height = Math.round(
          (canvas.width * v.videoHeight) / v.videoWidth,
        );
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const code = jsQR(
          ctx.getImageData(0, 0, canvas.width, canvas.height).data,
          canvas.width,
          canvas.height,
        );
        if (code) return verify(code.data);
        setTimeout(frame, 180);
      };
      frame();
    } catch {
      closeCamera();
      note("Camera unavailable. Paste the code from My bookings instead.");
    }
  };
}
window.addEventListener("pagehide", closeCamera);
window.actorReady.then((a) => {
  user = a;
  site = a.lotId ?? 0;
  refresh();
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) closeCamera();
    else refresh();
  });
  setInterval(() => {
    if (!document.hidden) refresh();
  }, 15000);
});
