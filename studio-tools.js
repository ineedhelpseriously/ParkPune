const policySettings = [
  ["quota", "Bookable %", 0, 100],
  ["premiumPercent", "Premium %", 0, 100],
  ["opens", "Opens · hour", 0, 23],
  ["closes", "Closes · hour", 1, 24],
  ["graceMinutes", "Grace · min", 1, 60],
  ["overstayRate", "Overstay ₹/h", 0, 500],
];
function policyValues(lot) {
  return Object.fromEntries(policySettings.map(([key]) => [key, lot[key]]));
}
document.getElementById("policy").innerHTML = policySettings
  .map(
    ([key, label, min, max]) =>
      `<label>${label}<input type=number min=${min} max=${max} id="opt-${key}" required></label>`,
  )
  .join("");
function paintPolicy() {
  for (const [key] of policySettings) {
    const el = document.getElementById("opt-" + key);
    el.value = g[key];
    el.onchange = () => {
      const next = { ...g, [key]: Number(el.value) };
      if (!el.checkValidity() || next.closes <= next.opens) {
        message("Check input range. Closing hour must be later than opening.");
        el.value = g[key];
        return;
      }
      remember();
      g[key] = next[key];
      draw();
    };
  }
  const bays = floor().bays.filter(parking);
  const max = Math.min(
    bays.filter((b) => !["Closed", "Occupied", "Walk-in"].includes(b.mode))
      .length,
    g.quota ? Math.max(1, Math.floor((bays.length * g.quota) / 100)) : 0,
  );
  document.getElementById("policyHint").textContent =
    max +
    " simultaneous reservations on this floor · ₹" +
    Math.round(g.price * (1 + g.premiumPercent / 100)) +
    "/h reserved. Hours in IST.";
}
const refs = new WeakMap();
function drawReference() {
  const ref = refs.get(floor());
  if (!ref) return;
  const el = document.createElement(ref.pdf ? "object" : "img");
  if (ref.pdf) {
    el.type = "application/pdf";
    el.data = ref.url + "#toolbar=0&view=Fit";
  } else el.src = ref.url;
  el.className = "reference";
  el.style.opacity = document.getElementById("fade").value / 100;
  document.getElementById("frame").prepend(el);
}
document.getElementById("traceFile").onchange = (e) => {
  const file = e.target.files[0];
  if (!file) return;
  if (
    !["image/jpeg", "image/webp", "image/png", "application/pdf"].includes(
      file.type,
    )
  )
    return message("Choose a PNG, JPEG, WebP or PDF.");
  document.getElementById("clearTrace").click();
  refs.set(floor(), {
    pdf: file.type === "application/pdf",
    url: URL.createObjectURL(file),
  });
  drawReference();
  message("Reference loaded locally. Do not publish sensitive details.");
};
document.getElementById("clearTrace").onclick = () => {
  const ref = refs.get(floor());
  if (ref) URL.revokeObjectURL(ref.url);
  refs.delete(floor());
  document.getElementById("traceFile").value = "";
  document.querySelector(".reference")?.remove();
};
document.getElementById("fade").oninput = (e) => {
  const el = document.querySelector(".reference");
  if (el) el.style.opacity = e.target.value / 100;
};
