// All prices and registration numbers here are simulations. Never collect bank details.
function demoCheckout(g, b) {
  const cars = ["MH12DE0001", "MH12EV0002", "MH14BK0003", "MH12SUV004"];
  const preferred =
    cars[
      b.kind === "EV" ? 1 : b.kind === "Bike" ? 2 : b.kind === "SUV" ? 3 : 0
    ];
  return `<div class=paymentBox><label>Demo vehicle<select id=demoVehicle>${cars.map((c) => "<option " + (preferred === c ? "selected" : "") + ">" + c + "</option>").join("")}</select></label>
 <label class=nowToggle><input type=checkbox id=arriveNow> Start now instead</label>
 <p>UPI test mode · ₹${g.bookingRate ?? g.price}/hr including ${g.premiumPercent ?? 15}% reservation premium, rounded. No money moves.</p>
 <details><summary>Arrival and refund policy</summary><p>Check in within ${g.graceMinutes ?? 15} min of arrival. Cancel before parking for full credit. Missed arrivals return 50%. Overstay fees are ₹${g.overstayRate ?? 30}/hr per started 15 minutes. Credits are simulated.</p></details></div>`;
}
function updateReview(i, f, b, a, end, price) {
  const start = $("arriveNow").checked ? Date.now() : a;
  $("reviewCard").innerHTML = passHTML({
    i,
    floor: f,
    num: b.num,
    kind: b.kind,
    a: start,
    end: start + end - a,
    price,
  });
}
const statuses = {
  confirmed: "Confirmed",
  parked: "Parked",
  overstay: "Overstay",
  "no-show": "Missed arrival",
  completed: "Completed",
  refunded: "Refunded",
  cancelled: "Cancelled",
};
function ticketExtras(t, n) {
  const l = locationsData[t.i],
    active = currentTicket(t),
    state = t.state || "confirmed";
  const car = /^[A-Z0-9]{6,12}$/.test(t.vehicle) ? t.vehicle : "Demo car";
  const ref = /^[A-F0-9]+$/.test(t.ref) ? t.ref : "Legacy pass";
  return `<div class=gateBlock>
 ${active && t.scan ? `<canvas id="passQr${n}" aria-label="Confirmation QR for attendant"></canvas>` : ""}
 <div><b>${statuses[state] || "Demo"} · ${car}</b><small>Ref ${ref}</small>
 ${active && t.scan ? `<small>Show QR to the attendant</small><button onclick="copyGate(${n},this)">Copy check-in code</button>` : ""}
 <small>${state === "confirmed" ? "Check in by " + passTime(t.a + (t.graceMinutes ?? 15) * 60000) + " IST" : t.credit ? "₹" + t.credit + " demo credit" : t.fee ? "₹" + t.fee + " overstay fee" : ""}</small>
 ${t.flagged ? "<strong>Staff flagged this bay. Ask for assistance.</strong>" : ""}</div></div>
 <div class="ticketLinks">
 ${active ? `<a target=_blank rel=noreferrer href="https://www.google.com/maps/dir/?api=1&destination=${l.lat},${l.lng}">Navigate</a><button onclick="window.saveCar(${t.i},${t.floor},${t.num},${t.end})">Save car</button>` : ""}
 ${active && t.scan ? `<button onclick="location.href='attendant.html#pass='+encodeURIComponent(gateCode(receipts[${n}]))">Gate check</button>` : ""}
 <button onclick="window.community('issue',{i:${t.i}})">Report issue</button>
 ${state === "completed" ? `<button onclick="rateGarage(${n})">Rate visit</button>` : ""}</div>`;
}
function gateCode(t) {
  return "PP1:" + t.i + ":" + t.scan;
}
async function copyGate(n, button) {
  const code = gateCode(receipts[n]);
  try {
    await navigator.clipboard.writeText(code);
    button.textContent = "Copied";
  } catch {
    prompt("Copy your gate code", code);
  }
}
function drawCodes() {
  receipts.forEach((t, n) => {
    const canvas = $("passQr" + n);
    if (canvas && window.QRCode)
      QRCode.toCanvas(canvas, gateCode(t), {
        width: 144,
        margin: 3,
        errorCorrectionLevel: "M",
      });
  });
}
async function downloadWithQr(t, canvas) {
  if (t.scan && window.QRCode && currentTicket(t)) {
    const qr = document.createElement("canvas");
    await QRCode.toCanvas(qr, gateCode(t), { width: 190, margin: 3 });
    canvas.getContext("2d").drawImage(qr, 744, 704);
  }
  canvas.toBlob((blob) => downloadPass(blob, t.a + ".png"));
}
function rateGarage(n) {
  const t = receipts[n];
  show(
    "Rate your visit",
    `<p>${locationsData[t.i].name} · Floor ${t.floor + 1}</p><div class=row>${[1, 2, 3, 4, 5].map((v) => '<button data-stars="' + v + '">' + v + " ★</button>").join("")}</div><p id=rateMsg></p>`,
  );
  modal.querySelectorAll("[data-stars]").forEach(
    (btn) =>
      (btn.onclick = async () => {
        try {
          const rated = await api("rate", t.i, {
            key: t.key,
            stars: +btn.dataset.stars,
          });
          keepReceipt(rated, "request-" + t.attempt);
          tickets();
        } catch {
          $("rateMsg").textContent =
            "Could not record this rating. Please try again.";
        }
      }),
  );
}
window.showWallet = function () {
  view = null;
  receipts = readReceipts();
  const sum = (k) =>
    Math.round(receipts.reduce((s, t) => s + Number(t[k] || 0), 0) * 100) / 100;
  show(
    "Demo wallet",
    `<div class=payStats><span>UPI paid<b>₹${sum("price")}</b></span><span>Credits<b>₹${sum("credit")}</b></span><span>Overstay<b>₹${sum("fee")}</b></span></div>
 <p>Demo ledger on this device. No real charges or withdrawals.</p>${receipts.map((t, n) => `<div class=walletLine><b>${locationsData[t.i].name}</b> · ${passDate(t.a)}<p>${statuses[t.state] || "Booking"} · ₹${t.price} paid${t.credit ? " · ₹" + t.credit + " credited" : ""}${t.fee ? " · ₹" + t.fee + " fee" : ""}${t.stars ? " · " + t.stars + " ★" : ""}</p>${t.ref ? `<button onclick="const t=receipts[${n}];window.openDispute(t.i,t.ref,t.price)">Dispute</button>` : ""}</div>`).join("")}<button onclick="tickets()">My bookings</button>`,
  );
};
function bookingSync(list) {
  const local = readReceipts();
  let changed = false;
  for (const t of local) {
    if (!t.ref || !list[t.i]) continue;
    const g = list[t.i];
    const next = [...g.bookings, ...(g.history || [])].find(
      (x) => x.ref === t.ref,
    );
    if (
      next &&
      ["state", "flagged", "fee", "credit", "stars"].some(
        (k) => next[k] !== t[k],
      )
    ) {
      Object.assign(t, next);
      changed = true;
    }
    if (!currentTicket(t)) continue;
    const mins = Math.ceil((t.end - Date.now()) / 60000);
    const event =
      t.state === "overstay"
        ? "Overstay fee applies"
        : mins > 0 && mins <= 15
          ? "Parking ends in " + mins + " min"
          : t.state === "confirmed" && Date.now() >= t.a
            ? "Check in before " + passTime(t.a + t.graceMinutes * 60000)
            : null;
    if (event) {
      const id =
        "notice-" +
        t.ref +
        "-" +
        (event.startsWith("Parking") ? "ending" : event);
      if (!sessionStorage.getItem(id)) {
        sessionStorage.setItem(id, "yes");
        const banner = document.createElement("button");
        banner.className = "bookingAlert";
        banner.textContent = event + " · Bay " + t.num + " · View ticket";
        banner.onclick = () => {
          banner.remove();
          tickets();
        };
        document.body.appendChild(banner);
        setTimeout(() => banner.remove(), 20000);
      }
    }
  }
  if (changed) {
    localStorage.receipts = JSON.stringify(local);
    updateNext();
    if (modal.open && !modal.inert && modal.querySelector(".passActions"))
      tickets();
  }
}
