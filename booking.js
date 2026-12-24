// Registration numbers are private to the driver and assigned staff. No bank details.
const bookingPolicy =
  "Cancel any time. No refund. Slot is released 15 minutes after the start time.";
function vehicleForm() {
  const vehicles = garages[0]?.vehicles || [];
  return `<label>Plate<input id=demoVehicle list=myPlates maxlength=16 placeholder="MH12AB1234" autocomplete=off value="${vehicles[0]?.vehicle || ""}" oninput="selectPlate(this.value)" style="width:65%"></label>
 <datalist id=myPlates>${vehicles.map((v) => '<option value="' + v.vehicle + '">' + v.vehicleType + "</option>").join("")}</datalist>
 <label>Vehicle type<select id=vehicleType>${["Car", "SUV", "Bike", "EV"].map((k) => "<option " + (vehicles[0]?.vehicleType === k ? "selected" : "") + ">" + k + "</option>").join("")}</select></label>`;
}
function selectPlate(value) {
  const prev = garages[0]?.vehicles.find((v) => v.vehicle === value);
  if (prev) $("vehicleType").value = prev.vehicleType;
}
function vehicleData() {
  const vehicle = $("demoVehicle").value.toUpperCase().replace(/[ -]/g, "");
  if (!/^[A-Z]{2}\d{1,2}[A-Z]{1,3}\d{4}$/.test(vehicle))
    throw Error("Enter an Indian plate such as MH12AB1234.");
  return { vehicle, vehicleType: $("vehicleType").value };
}
function myVehicles() {
  show(
    "My vehicles",
    `<p>Saved to your account. Assigned parking staff see the plate on your booking.</p>${(garages[0]?.vehicles || []).map((v, i) => "<p>" + v.vehicle + " · " + v.vehicleType + ' <button onclick="updateVehicle(' + i + ')">Remove</button></p>').join("")}<div class=paymentBox>${vehicleForm()}<button class=primary onclick="updateVehicle()">Save vehicle</button><p role=alert id=vehicleMsg></p></div><button onclick="tickets()">Back to bookings</button>`,
  );
}
async function updateVehicle(index) {
  try {
    const remove = index !== undefined;
    await api(
      remove ? "removeVehicle" : "vehicle",
      0,
      remove ? garages[0].vehicles[index] : vehicleData(),
    );
    await loadLots();
    myVehicles();
  } catch (e) {
    $("vehicleMsg").textContent = e.status
      ? "Could not update. Maximum 10 vehicles. Try again."
      : e.message;
  }
}
function demoCheckout(g, b, last = false) {
  return `<div class=paymentBox>${vehicleForm()}
 <label class=nowToggle><input type=checkbox id=arriveNow ${last ? "checked disabled" : ""}> Start now${last ? " · Last-minute" : ""}</label>
 <p>UPI test mode · ₹${g.bookingRate}/hr including ${g.premiumPercent}% premium. No money moves.</p>
 <p>${bookingPolicy} Extend during the final 10 minutes. Overstay fees are ₹${g.overstayRate}/hr per started 15 minutes.</p></div>`;
}
async function extendVisit(n) {
  const t = receipts[n],
    rate = garages[t.i].bookingRate;
  show(
    "Extend your stay",
    `<p>Bay ${t.num} · Ends ${passTime(t.end)} IST</p><p>Choose extra time and pay by simulated UPI.</p><div class=row>${[15, 30, 60].map((m) => '<button class=primary data-minutes="' + m + '">+' + m + " min · ₹" + (rate * m) / 60 + "</button>").join("")}</div><p id=extendError role=alert></p><button onclick="tickets()">My bookings</button>`,
  );
  modal.querySelectorAll("[data-minutes]").forEach(
    (btn) =>
      (btn.onclick = async () => {
        modal.inert = true;
        try {
          const result = await api("extend", t.i, {
            ref: t.ref,
            minutes: +btn.dataset.minutes,
          });
          keepReceipt(result);
          tickets();
          await loadLots();
        } catch (e) {
          $("extendError").textContent = e.message;
        } finally {
          modal.inert = false;
        }
      }),
  );
}
function updateReview(i, f, b, a, end, price) {
  const start = $("arriveNow").checked ? Date.now() : a;
  $("reviewCard").innerHTML = passHTML({
    i,
    floor: f,
    prefix: garages[i].floors[f].prefix,
    num: b.num,
    kind: b.kind,
    a: start,
    end: start + end - a,
    price,
  });
}
const statuses = {
  confirmed: "Confirmed",
  entered: "Entered",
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
 ${t.blockedNum ? `<p>Bay ${t.blockedNum} was blocked. ${state === "refunded" ? "Full demo refund issued." : "Use bay " + t.num + "."}</p>` : ""}
 ${t.remindedAt && state === "overstay" ? "<p>Staff reminder · Please leave your bay.</p>" : ""}
 ${t.charger ? `<small>${t.charger.connector} · ${t.charger.kw} kW</small>` : ""}
 <small>${bookingPolicy} Extend from 10 minutes before departure.</small>
 <div class="ticketLinks">
 ${active ? `<a target=_blank rel=noreferrer href="https://www.google.com/maps/dir/?api=1&destination=${l.lat},${l.lng}">Navigate</a><button onclick="window.saveCar(${t.i},${t.floor},${t.num},${t.end})">Save car</button>` : ""}
 ${["entered", "parked"].includes(state) ? `<button class=primary data-extend="${t.end}" onclick="extendVisit(${n})" ${Date.now() < t.end - 600000 || Date.now() >= t.end ? "disabled" : ""}>Extend</button>` : ""}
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
 <p>Demo ledger on this device. No real charges or withdrawals.</p>${receipts.map((t, n) => `<div class=walletLine><b>${locationsData[t.i].name}</b> · ${passDate(t.a)}<p>${statuses[t.state] || "Booking"} · ₹${t.price} paid${(t.extensions || []).map((x) => "<br>Includes " + x.minutes + " min extension · ₹" + x.price).join("")}${t.credit ? " · ₹" + t.credit + " credited" : ""}${t.fee ? " · ₹" + t.fee + " fee" : ""}${t.stars ? " · " + t.stars + " ★" : ""}</p>${t.ref ? `<button onclick="const t=receipts[${n}];window.openDispute(t.i,t.ref,t.price)">Dispute</button>` : ""}</div>`).join("")}<button onclick="tickets()">My bookings</button>`,
  );
};
function bookingSync(list) {
  const local = list.flatMap((g) => g.mine || []);
  const changed = JSON.stringify(local) !== JSON.stringify(readReceipts());
  for (const t of local) {
    if (!currentTicket(t)) continue;
    const mins = Math.ceil((t.end - Date.now()) / 60000);
    const event =
      t.state === "overstay"
        ? t.remindedAt
          ? "Staff reminder · Please leave your bay"
          : "Overstay fee applies"
        : mins > 0 && mins <= 10
          ? "Parking ends in " + mins + " min · Extend?"
          : t.state === "confirmed" && Date.now() >= t.a
            ? "Check in before " + passTime(t.a + t.graceMinutes * 60000)
            : null;
    if (event) {
      const id =
        "notice-" +
        t.ref +
        "-" +
        (event.startsWith("Parking")
          ? "ending" + t.end
          : event + (t.remindedAt || ""));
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
    receipts = local;
    updateNext();
    if (
      modal.open &&
      !modal.inert &&
      modal.querySelector(".passActions, .walletOpen")
    )
      tickets();
  }
}
