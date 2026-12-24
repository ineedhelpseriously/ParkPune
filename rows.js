function bayExtras() {
  const connector = $("connector").value,
    kw = +$("kw").value;
  return $("kind").value === "EV" && connector && kw > 0 && kw <= 1000
    ? { charger: { connector, kw } }
    : {};
}
(() => {
  let active = false,
    start,
    rect,
    preview = [],
    target;
  const canvas = $("frame");
  function clear() {
    active = false;
    start = rect = null;
    preview = [];
    canvas.style.cursor = "";
    canvas.querySelectorAll(".ghost").forEach((el) => el.remove());
    $("cancelRow").hidden = true;
    $("acceptRow").disabled = true;
  }
  window.paintRowTools = () => {
    clear();
    $("reservedFloor").checked = floor().mode === "reserved";
    $("prefix").value = floor().prefix || "";
    $("first").value = 1 + floor().bays.reduce((m, b) => Math.max(m, b.num), 0);
  };
  $("reservedFloor").onchange = (e) => {
    if (
      e.target.checked &&
      g.floors.filter((f) => f.mode === "reserved").length >= 2
    ) {
      e.target.checked = false;
      return message("Choose at most two booking floors.");
    }
    if (!e.target.checked && g.bookings.some((t) => t.floor === n)) {
      e.target.checked = true;
      return message("This floor still has reservations.");
    }
    remember();
    floor().mode = e.target.checked ? "reserved" : "walkin";
    draw();
  };
  $("prefix").onchange = (e) => {
    if (!/^[A-Za-z0-9 -]{0,8}$/.test(e.target.value)) {
      e.target.value = floor().prefix || "";
      return message("Use letters, digits, spaces and dashes.");
    }
    remember();
    floor().prefix = e.target.value;
    draw();
  };
  $("rowStart").onclick = () => {
    clear();
    active = true;
    target = floor();
    canvas.style.cursor = "crosshair";
    $("cancelRow").hidden = false;
    message(
      "Drag across an empty row. Adjust the count and type, then accept.",
    );
  };
  $("cancelRow").onclick = clear;
  function point(e) {
    const box = canvas.getBoundingClientRect();
    return [
      snap((e.clientX - box.left) / zoom),
      snap((e.clientY - box.top) / zoom),
    ];
  }
  function render() {
    if (!rect || target !== floor()) return;
    canvas.querySelectorAll(".ghost").forEach((el) => el.remove());
    preview = [];
    $("acceptRow").disabled = true;
    const [x, y, w, h] = rect,
      count = +$("count").value,
      first = +$("first").value,
      turn = !!$("angle").selectedIndex,
      reverse = $("order").selectedIndex;
    if (
      !Number.isInteger(count) ||
      count < 1 ||
      count > 200 ||
      !Number.isSafeInteger(first) ||
      first < 1 ||
      !parking({ kind: $("kind").value })
    )
      return message("Choose a bay type, positive start and 1–200 bays.");
    const [bw, bh] = size({ turn }),
      vertical = h > w,
      length = vertical ? h : w,
      unit = vertical ? bh : bw;
    let valid = length >= unit * count;
    const taken = new Set(target.bays.map((b) => b.num));
    for (let i = 0; i < count; i++) {
      const offset = Math.round((i * (length - unit)) / Math.max(count - 1, 1));
      const b = {
        num: first + (reverse ? count - 1 - i : i),
        x: x + (vertical ? 0 : offset),
        y: y + (vertical ? offset : 0),
        turn,
        kind: $("kind").value,
        mode: $("mode").value,
        ...bayExtras(),
      };
      const ok = !taken.has(b.num) && fits(b, target) && length >= unit * count;
      valid &&= ok;
      const ghost = document.createElement("span");
      ghost.className = "ghost";
      ghost.textContent = (target.prefix || "") + b.num;
      ghost.style.cssText =
        "position:absolute;pointer-events:none;z-index:8;display:grid;place-content:center;color:white;border:2px dashed white;left:" +
        b.x +
        "px;top:" +
        b.y +
        "px;width:" +
        bw +
        "px;height:" +
        bh +
        "px;background:" +
        (ok ? "#116757ce" : "#c22936ce");
      canvas.append(ghost);
      preview.push(b);
    }
    $("acceptRow").disabled = !valid;
    message(
      valid
        ? count + " bays ready. Accept to add them."
        : "Check row length, unique numbers, aisle and other bays.",
    );
  }
  for (const id of [
    "count",
    "first",
    "angle",
    "order",
    "kind",
    "mode",
    "connector",
    "kw",
  ])
    $(id).addEventListener("input", render);
  for (const type of [
    "pointerdown",
    "pointermove",
    "pointerup",
    "pointercancel",
  ])
    canvas.addEventListener(
      type,
      (e) => {
        if (!active) return;
        e.stopImmediatePropagation();
        e.preventDefault();
        if (type === "pointerdown") {
          start = point(e);
          canvas.setPointerCapture(e.pointerId);
          return;
        }
        if (!start) return;
        const [x, y] = point(e);
        rect = [
          Math.min(x, start[0]),
          Math.min(y, start[1]),
          Math.abs(x - start[0]),
          Math.abs(y - start[1]),
        ];
        render();
        if (type !== "pointermove") start = null;
      },
      true,
    );
  $("acceptRow").onclick = () => {
    if (!preview.length || target !== floor() || $("acceptRow").disabled)
      return;
    remember();
    target.bays.push(
      ...preview.map((b) => ({ ...b, id: crypto.randomUUID() })),
    );
    draw();
  };
  function bulk(close) {
    const ranges = $("bulk")
      .value.split(",")
      .map((v) => v.trim().split("-").map(Number));
    const rows = floor().bays.filter(
      (b) =>
        parking(b) && ranges.some(([a, z = a]) => b.num >= a && b.num <= z),
    );
    if (
      !rows.length ||
      rows.some(locked) ||
      (!close && !parking({ kind: $("kind").value }))
    )
      return message("Select unlocked numbers and a parking type.");
    remember();
    for (const b of rows) {
      if (close) b.mode = "Closed";
      else {
        delete b.charger;
        Object.assign(b, {
          kind: $("kind").value,
          mode: $("mode").value,
          ...bayExtras(),
        });
      }
    }
    draw();
    message(rows.length + " bays updated.");
  }
  $("applyBulk").onclick = () => bulk(false);
  $("bulkClose").onclick = () => bulk(true);
})();
