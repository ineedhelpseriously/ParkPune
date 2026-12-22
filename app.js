const $ = (id) => document.getElementById(id),
  icons = () => lucide.createIcons();
const now = () => new Date(Date.now() + 19800000).toISOString();
const next = new Date(
  Math.ceil((Date.now() + 19800000) / 3600000) * 3600000,
).toISOString();
$("day").min = now().slice(0, 10);
$("day").value = next.slice(0, 10);
const time = (h) => (h % 12 || 12) + ":00 " + (h % 24 < 12 ? "AM" : "PM");
for (let h = 0; h < 24; h++) $("hour").add(new Option(time(h), h));
$("hour").value = +next.slice(11, 13);
for (let d = 1; d <= 6; d++) $("duration").add(new Option(d + " hr", d));
$("duration").value = 2;
const start = () =>
  Date.parse($("day").value + "T00:00:00+05:30") + 3600000 * +$("hour").value;
const end = () => start() + 3600000 * +$("duration").value;
function guardTime() {
  const day = $("day"),
    hours = $("hour"),
    today = now().slice(0, 10);
  day.min = today;
  day.max = new Date(Date.now() + 19800000 + 365 * 86400000)
    .toISOString()
    .slice(0, 10);
  if (!day.value || !day.validity.valid) day.value = today;
  const earliest = new Date(Date.now() + 19800000 + 3600000).toISOString();
  if (day.value < earliest.slice(0, 10)) day.value = earliest.slice(0, 10);
  const first = day.value === today ? +earliest.slice(11, 13) : 0;
  Array.from(hours.options).forEach((o, i) => (o.disabled = i < first));
  if (+hours.value < first) hours.value = first;
  $("prev").disabled = day.value === earliest.slice(0, 10);
  $("nextDay").disabled = day.value === day.max;
}
const modal = $("modal");
function show(title, html) {
  modal.classList.remove("floorScreen");
  modal.innerHTML =
    '<button style="float:right" aria-label=Close onclick="modal.close()">×</button><h2>' +
    title +
    "</h2>" +
    html;
  if (!modal.open) modal.showModal();
  icons();
}
