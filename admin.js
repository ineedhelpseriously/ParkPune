const $ = (id) => document.getElementById(id),
  options = (items) => items.map((s) => "<option>" + s + "</option>").join("");
let data,
  g,
  index = 0,
  n = 0,
  sel = null,
  zoom = 1,
  historyStack = [],
  drag = null,
  dirty = false;
const floor = () => g.floors[n],
  selected = () => floor().bays.find((b) => b.id === sel);
const message = (s) => ($("notice").textContent = s);
const locked = (b) =>
  g.bookings.some((t) => t.id === b.id && t.end > Date.now());
const snap = (x) => Math.round(x / 10) * 10;
function snapshot() {
  return JSON.stringify([g, n, sel]);
}
function remember(before = snapshot()) {
  historyStack.push(before);
  if (historyStack.length > 50) historyStack.shift();
  dirty = true;
  message("Unpublished changes");
}
function draftKey() {
  return "parkpune-draft-" + index;
}
function saveDraft() {
  if (!dirty) return;
  try {
    localStorage.setItem(
      draftKey(),
      JSON.stringify({
        rev: g.rev,
        floors: g.floors,
        price: g.price,
        policy: policyValues(g),
      }),
    );
  } catch {
    message("Draft storage full. Keep this tab open until published.");
  }
}
function restoreDraft() {
  try {
    const raw = localStorage.getItem(draftKey());
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (saved.rev !== g.rev) {
      message(
        "A newer layout was published. Your older draft has not been applied.",
      );
      return;
    }
    if (
      confirm(
        "Restore your unpublished draft for " + locationsData[index].name + "?",
      )
    ) {
      g.floors = saved.floors;
      g.price = saved.price;
      Object.assign(g, saved.policy || {});
      dirty = true;
      message("Restored local draft");
    } else localStorage.removeItem(draftKey());
  } catch {
    message("Draft unavailable. Loaded published layout.");
  }
}
function changeLane(auto = false) {
  const f = floor();
  const lane = auto
    ? laneOf({ ...f, lane: null })
    : { pos: +$("laneY").value, reverse: $("flow").value === "reverse" };
  if (!laneFits(f, lane)) {
    message(
      "The road needs a clear 60 px strip. Move bays or enlarge the frame.",
    );
    draw();
    return;
  }
  if (auto) lane.reverse = $("flow").value === "reverse";
  remember();
  f.lane = lane;
  draw();
}
$("flow").onchange = $("laneY").onchange = () => changeLane();
$("autoLane").onclick = () => changeLane(true);
function choose(i) {
  if (
    dirty &&
    !confirm("Switch sites? Your changes will remain in a local draft.")
  ) {
    $("site").selectedIndex = index;
    return;
  }
  saveDraft();
  dirty = false;
  index = i;
  g = structuredClone(data[i]);
  restoreDraft();
  g.floors.forEach(ensureLane);
  n = 0;
  sel = null;
  historyStack = [];
  fit();
}
function fit() {
  zoom = Math.max(
    0.05,
    Math.min(
      1.5,
      ($("canvas").clientWidth - 64) / floor().w,
      ($("canvas").clientHeight - 72) / floor().h,
    ),
  );
  draw();
}
function draw() {
  const f = floor(),
    b = selected();
  saveDraft();
  $("laneY").value = f.lane?.pos ?? 0;
  $("laneY").max = f.h - 60;
  $("flow").value = f.lane?.reverse ? "reverse" : "forward";
  $("undo").disabled = !historyStack.length;
  $("floors").innerHTML = g.floors
    .map(
      (x, i) =>
        `<button class="${n === i ? "chosen" : ""}" onclick="n=${i};sel=null;fit()">Floor ${i + 1} · ${x.bays.filter(parking).length} bays</button>`,
    )
    .join("");
  $("w").value = f.w;
  $("h").value = f.h;
  $("price").value = g.price;
  $("title").textContent = "Floor " + (n + 1) + " · " + f.w + " × " + f.h;
  $("scale").textContent = Math.round(zoom * 100) + "%";
  $("pad").style.width = f.w * zoom + "px";
  $("pad").style.height = f.h * zoom + "px";
  $("frame").style.transform = "scale(" + zoom + ")";
  drawUnits(
    $("frame"),
    f,
    (b) => locked(b) || ["Occupied", "Closed"].includes(b.mode),
    sel,
  );
  $("frame").insertAdjacentHTML(
    "beforeend",
    '<div id=handle title="Drag to resize"></div>',
  );
  paintPolicy();
  window.paintRowTools?.();
  drawReference();
  const all = g.floors.flatMap((x) => x.bays).filter(parking);
  $("stats").textContent =
    all.length +
    " bays · " +
    all.filter((b) => freeBay(b, g.bookings, Date.now(), Date.now() + 1))
      .length +
    " free now · " +
    all.filter((b) => b.kind === "EV").length +
    " EV";
  $("selection").textContent = b ? "Selected · " + b.num : "Selection";
  $("props").innerHTML = !b
    ? "<p>Select a bay to edit its details.</p>"
    : locked(b)
      ? "<p>Locked by a booking.</p>"
      : `<label>Number<input id=num type=number min=1 value="${b.num}"></label><label>Type<select id=changeKind>${options(kinds)}</select></label><label>Mode<select id=changeMode>${options(modes)}</select></label><button id=turn>Rotate 90°</button><button id=del>Delete</button>`;
  if (b && !locked(b)) {
    $("changeKind").value = b.kind;
    $("changeMode").value = b.mode;
    $("changeKind").onchange = (e) => {
      remember();
      b.kind = e.target.value;
      if (b.kind !== "EV") delete b.charger;
      draw();
    };
    $("changeMode").onchange = (e) => {
      remember();
      b.mode = e.target.value;
      draw();
    };
    $("num").onchange = (e) => {
      const num = +e.target.value;
      if (
        Number.isSafeInteger(num) &&
        num > 0 &&
        !f.bays.some((x) => x.num === num)
      ) {
        remember();
        b.num = num;
      } else message("Use a unique positive number");
      draw();
    };
    $("turn").onclick = () => {
      const prev = snapshot();
      b.turn = !b.turn;
      if (fits(b, f)) remember(prev);
      else {
        b.turn = !b.turn;
        message("Move this bay to make space for rotation.");
      }
      draw();
    };
    $("del").onclick = () => {
      remember();
      f.bays.splice(f.bays.indexOf(b), 1);
      sel = null;
      draw();
    };
  }
}
$("frame").onpointerdown = (e) => {
  const el = e.target.closest("button,#handle");
  if (!el) {
    sel = null;
    draw();
    return;
  }
  e.preventDefault();
  const b = el.id === "handle" ? null : floor().bays[+el.dataset.index];
  sel = b?.id;
  if (b && locked(b)) {
    draw();
    return;
  }
  drag = {
    before: snapshot(),
    el,
    b,
    x: e.clientX,
    y: e.clientY,
    a: b ? b.x : floor().w,
    c: b ? b.y : floor().h,
  };
  $("frame").setPointerCapture(e.pointerId);
};
$("frame").onpointermove = (e) => {
  if (!drag) return;
  const { el, b, a, c, x, y } = drag,
    X = snap(a + (e.clientX - x) / zoom),
    Y = snap(c + (e.clientY - y) / zoom);
  if (b) {
    const prev = [b.x, b.y];
    b.x = X;
    b.y = Y;
    if (!fits(b, floor())) {
      message("Keep bays inside the frame and clear of roads and other bays.");
      [b.x, b.y] = prev;
      return;
    }
    el.style.left = X + "px";
    el.style.top = Y + "px";
  } else if (validSize(X, Y)) {
    floor().w = X;
    floor().h = Y;
    $("frame").style.width = X + "px";
    $("frame").style.height = Y + "px";
    $("w").value = X;
    $("h").value = Y;
  }
};
$("frame").onpointerup = $("frame").onpointercancel = () => {
  if (!drag) return;
  if (snapshot() !== drag.before) remember(drag.before);
  drag = null;
  draw();
};
function validSize(w, h) {
  return (
    [w, h].every((v) => Number.isInteger(v) && v >= 120 && v <= 20000) &&
    (!floor().lane || floor().lane.pos + 60 <= h) &&
    floor().bays.every((b) => b.x + size(b)[0] <= w && b.y + size(b)[1] <= h)
  );
}
for (const id of ["w", "h"])
  $(id).onchange = () => {
    const w = +$("w").value,
      h = +$("h").value;
    if (validSize(w, h)) {
      remember();
      Object.assign(floor(), { w, h });
    } else
      message("Keep the road and all bays inside the frame (120–20,000 px).");
    fit();
  };
$("price").onchange = (e) => {
  const v = +e.target.value;
  if (Number.isInteger(v) && v >= 0 && v <= 10000) {
    remember();
    g.price = v;
  }
  draw();
};
$("insert").onclick = () => {
  const f = floor(),
    qty = +$("qty").value;
  if (!Number.isInteger(qty) || qty < 1)
    return message("Choose a positive quantity.");
  const prev = snapshot();
  let num = f.bays.reduce((v, b) => Math.max(v, b.num), 0),
    added = 0;
  for (let y = 10; y + 80 <= f.h && added < qty; y += 90)
    for (let x = 10; x + 50 <= f.w && added < qty; x += 60) {
      const b = {
        x,
        y,
        turn: false,
        kind: $("kind").value,
        ...bayExtras(),
        mode: $("mode").value,
        num: num + 1,
        id: crypto.randomUUID(),
      };
      if (fits(b, f)) {
        f.bays.push(b);
        sel = b.id;
        added++;
        num++;
      }
    }
  if (added) remember(prev);
  if (added < qty) message(added + " added. Expand the frame for more space.");
  draw();
};
$("add").onclick = () => {
  remember();
  g.floors.push({ ...frame(), mode: "walkin" });
  n = g.floors.length - 1;
  sel = null;
  fit();
};
$("remove").onclick = () => {
  if (
    g.floors.length === 1 ||
    g.bookings.some((t) => t.floor >= n && t.end > Date.now())
  )
    return message("Keep one floor and preserve floors with bookings.");
  if (confirm("Remove this floor?")) {
    remember();
    g.floors.splice(n, 1);
    n = 0;
    sel = null;
    fit();
  }
};
$("undo").onclick = () => {
  if (historyStack.length) {
    [g, n, sel] = JSON.parse(historyStack.pop());
    dirty = true;
    fit();
  }
};
$("fit").onclick = fit;
$("plus").onclick = () => {
  zoom = Math.min(3, zoom + 0.15);
  draw();
};
$("minus").onclick = () => {
  zoom = Math.max(0.05, zoom - 0.15);
  draw();
};
$("save").onclick = async () => {
  try {
    if (!g.floors.every((f) => laneFits(f, f.lane)))
      return message("Each floor needs a clear entry and exit road.");
    document.querySelector("main").inert = true;
    document.querySelector("header").inert = true;
    message("Publishing…");
    const res = await fetch("/garages", {
      signal: AbortSignal.timeout(15000),
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-studio": location.hash.slice(1),
      },
      body: JSON.stringify({ op: "publish", i: index, data: g }),
    });
    if (!res.ok)
      return message(
        res.status === 409
          ? "Booking or layout changed. Reload before editing reserved bays."
          : "Check your access and layout. Choose at most two booking floors.",
      );
    localStorage.removeItem(draftKey());
    g.rev++;
    data[index] = structuredClone(g);
    dirty = false;
    historyStack = [];
    draw();
    message("Published · Driver map updated");
  } catch {
    message("Server unavailable. Your draft is still open.");
  } finally {
    document.querySelector("main").inert = false;
    document.querySelector("header").inert = false;
  }
};
$("site").innerHTML = options(locationsData.map((l) => l.name));
$("kind").innerHTML = options(kinds);
$("mode").innerHTML = options(modes);
$("site").onchange = (e) => choose(e.target.selectedIndex);
window.onbeforeunload = (e) => {
  if (dirty) {
    e.preventDefault();
    e.returnValue = true;
  }
};
async function init() {
  const actor = await actorReady;
  data = await (await fetch("/garages")).json();
  syncSites(data);
  $("site").innerHTML = options(locationsData.map((l) => l.name));
  const requested =
    actor.role === "owner"
      ? actor.lotId
      : Number(new URLSearchParams(location.search).get("i"));
  $("site").selectedIndex = data[requested] ? requested : 0;
  choose($("site").selectedIndex);
  $("back").href = "./" + location.hash;
  if (actor.role === "owner") {
    $("site").hidden = true;
    document.querySelector('[onclick^="staffLink"]').hidden = true;
    $("back").href =
      "owner.html" +
      (location.search.includes("lot=") ? "?lot=" + actor.lotId : "");
    $("back").textContent = "← My lots";
    if (index !== actor.lotId) choose(actor.lotId);
  }
  setInterval(
    async () => {
      if (document.hidden) return;
      try {
        const latest = await (await fetch("/garages")).json();
        data = latest;
        if (
          !drag &&
          JSON.stringify(g.bookings) !== JSON.stringify(data[index].bookings)
        ) {
          g.bookings = data[index].bookings;
          draw();
        }
      } catch {}
    },
    location.hostname === "127.0.0.1" ? 3000 : 20000,
  );
}
init().catch(() => message("Open the admin dashboard on the server computer."));
