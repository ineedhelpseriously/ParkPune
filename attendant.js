const $ = (id) => document.getElementById(id);
const ownerKey = location.hash.startsWith("#pass=")
  ? ""
  : location.hash.slice(1);
const staff =
  Boolean(ownerKey) || ["localhost", "127.0.0.1"].includes(location.hostname);
$("ownerLink").href = "admin.html" + (ownerKey ? "#" + ownerKey : "");
const note = (s) => ($("result").textContent = s);
const time = (v) =>
  new Date(v).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
const day = (v) => new Date(v + 19800000).toISOString().slice(0, 10);
let scan = null,
  media = null,
  site = 0,
  garages = [];
async function api(op, data, i = site) {
  const res = await fetch("/garages", {
    method: op ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      "x-studio": ownerKey,
      "X-Room": ownerKey,
    },
    body: op ? JSON.stringify({ op, i, data }) : undefined,
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok)
    throw Error(
      {
        403: "Open the private staff link to update floor counts.",
        409: "Not available. Check the arrival window, occupancy or scanner status.",
        422: "Vehicle, floor or bay does not match.",
        404: "Invalid or expired check-in code.",
      }[res.status] || "Could not update. Reconnect and retry.",
    );
  return res.json();
}
function queue() {
  const now = Date.now(),
    g = garages[site];
  if (!g) return;
  const list = [...g.bookings, ...g.history]
    .filter(
      (t) =>
        day(t.a) === day(now) ||
        ["overstay", "parked"].includes(t.state) ||
        (t.state === "confirmed" && t.a - now <= 3600000),
    )
    .sort((a, b) => a.a - b.a);
  $("updated").textContent =
    time(now) + " IST · " + list.length + " visits today or in progress";
  $("queue").innerHTML =
    list
      .map((t) => {
        const late = t.state === "overstay",
          due = t.state === "confirmed" && t.a - now <= 900000;
        const state = late
          ? "Overstay · ₹" + t.fee
          : due
            ? now < t.a
              ? "Arriving soon"
              : "Check in by " + time(t.a + t.graceMinutes * 60000)
            : t.state;
        return `<div class=queueRow><div><strong>F${t.floor + 1} / Bay ${t.num}</strong> · ${time(t.a)} – ${time(t.end)}
 <p class="${late || t.flagged ? "warning" : due ? "emphasis" : ""}">${state}${t.flagged ? " · Misparked" : ""} · ${t.ref}</p></div>
 ${staff && g.bookings.includes(t) ? `<button data-flag="${t.ref}">${t.flagged ? "Clear flag" : "Flag bay"}</button>` : ""}</div>`;
      })
      .join("") ||
    "<p>No visits yet. Book a bay from the driver map to start.</p>";
  $("authHint").textContent = staff
    ? "Set floor status for 30 minutes, or use Auto. Counts track walk-ins and scanned bookings."
    : "Use a pass to check in or out. Only staff can change occupancy or flag bays.";
  $("floors").innerHTML = g.liveFloors
    .map(
      (x, f) =>
        `<div class=deskFloor><b>Floor ${f + 1} · ${x.status}</b><p>${x.occupied}/${x.capacity} occupied or held · ${x.entries} in · ${x.exits} out</p>${staff ? `<div>${["Auto", "Free", "Filling", "Full"].map((s) => `<button data-floor=${f} data-status="${s}" class="${(x.manual ? x.status : "Auto") === s ? "active" : ""}">${s}</button>`).join("")}</div><br><div><button data-floor=${f} data-delta=1>+ Walk-in</button><button data-floor=${f} data-delta=-1 ${x.walkIns ? "" : "disabled"}>− Walk-in</button><small>${x.walkIns} inside</small></div>` : ""}</div>`,
    )
    .join("");
}
async function refresh() {
  try {
    garages = await api();
    window.syncSites?.(garages);
    if ($("site").length !== garages.length) {
      $("site").replaceChildren(
        ...garages.map(
          (g, i) =>
            new Option(locationsData[i]?.name || "Facility " + (i + 1), i),
        ),
      );
      $("site").value = site;
    }
    queue();
  } catch {
    $("updated").textContent = "Live feed disconnected. Retrying…";
  }
}
$("site").onchange = () => {
  site = +$("site").value;
  scan = null;
  $("check").hidden = true;
  note("");
  queue();
};
document.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-floor],[data-flag]");
  if (!btn) return;
  const { floor, status, flag, delta } = btn.dataset;
  btn.disabled = true;
  try {
    if (flag) await api("flag", { ref: flag });
    else
      await api("floor", {
        floor: +floor,
        ...(delta ? { delta: +delta } : { status }),
      });
    note("Updated.");
    await refresh();
  } catch (e) {
    note(e.message);
  } finally {
    btn.disabled = false;
  }
});
for (const car of ["MH12DE0001", "MH12EV0002", "MH14BK0003", "MH12SUV004"])
  $("registration").add(new Option(car, car));
function closeCamera() {
  if (media) media.getTracks().forEach((t) => t.stop());
  media = null;
  $("video").srcObject = null;
  $("video").hidden = true;
  $("scan").textContent = "Scan QR";
}
async function verify(raw) {
  closeCamera();
  $("check").hidden = true;
  scan = null;
  const match = /^PP1:(\d+):([a-f0-9]{32})$/.exec(raw.trim());
  if (!match) return note("Use a ParkPune booking code.");
  const i = +match[1],
    token = match[2];
  try {
    const t = await api("verify", { scan: token }, i);
    site = i;
    $("site").value = i;
    queue();
    $("code").value = "";
    if (!["confirmed", "parked", "overstay"].includes(t.state))
      return note("Pass inactive · " + t.state);
    scan = { i, token, op: t.state === "confirmed" ? "park" : "leave" };
    $("check").reset();
    $("check").hidden = false;
    $("car").textContent = t.vehicle + " · " + t.ref;
    $("bay").textContent =
      "Floor " +
      (t.floor + 1) +
      " · Bay " +
      t.num +
      " · " +
      day(t.a) +
      " · " +
      time(t.a) +
      " – " +
      time(t.end) +
      " IST";
    $("change").textContent = scan.op === "park" ? "Mark parked" : "Mark left";
    note(
      scan.op === "park"
        ? "Check in from " +
            time(t.a) +
            " to " +
            time(t.a + t.graceMinutes * 60000) +
            " IST. Compare the car and bay before confirming."
        : "Checked in. Confirm departure when the car leaves.",
    );
  } catch (e) {
    note(e.message);
  }
}
$("verify").onsubmit = (e) => {
  e.preventDefault();
  verify($("code").value);
};
$("check").onsubmit = async (e) => {
  e.preventDefault();
  if (!scan) return;
  $("change").disabled = true;
  try {
    const t = await api(
      scan.op,
      {
        scan: scan.token,
        vehicle: $("registration").value,
        floor: +$("floor").value - 1,
        num: +$("num").value,
      },
      scan.i,
    );
    scan = null;
    $("check").hidden = true;
    note(
      t.state === "parked"
        ? "Parked · Floor " + (t.floor + 1) + " · Bay " + t.num
        : "Departure recorded. Bay released." +
            (t.fee ? " Demo overstay fee ₹" + t.fee : ""),
    );
    await refresh();
  } catch (e) {
    note(e.message);
  } finally {
    $("change").disabled = false;
  }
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
      canvas.height = Math.round((canvas.width * v.videoHeight) / v.videoWidth);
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
window.addEventListener("pagehide", closeCamera);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) closeCamera();
  else refresh();
});
refresh().then(() => {
  if (location.hash.startsWith("#pass=")) {
    const value = location.hash.slice(6);
    history.replaceState(null, "", location.pathname);
    try {
      verify(decodeURIComponent(value));
    } catch {
      note("Invalid code");
    }
  }
});
setInterval(() => {
  if (!document.hidden) refresh();
}, 10000);
