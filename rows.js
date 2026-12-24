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
      drawGhost(b, ok);
      preview.push(b);
    }
    $("acceptRow").disabled = !valid;
    message(
      valid
        ? count + " bays ready. Accept to add them."
        : "Check row length, unique numbers, aisle and other bays.",
    );
  }
  function drawGhost(b, ok) {
    const [bw, bh] = size(b);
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
  }
  // Detect white, enclosed rectangles on a clean plan, entirely on this device.
  // Bound raster size and proposal count independently of uploaded resolution.
  function detectRectangles(img, f) {
    const sheet = document.createElement("canvas");
    const scale = Math.min(
      1,
      1500 / Math.max(img.naturalWidth, img.naturalHeight),
    );
    const w = (sheet.width = Math.max(1, Math.round(img.naturalWidth * scale))),
      h = (sheet.height = Math.max(1, Math.round(img.naturalHeight * scale)));
    const ctx = sheet.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h).data,
      queue = new Int32Array(w * h),
      empty = new Uint8Array(w * h),
      out = [];
    for (let i = 0; i < empty.length; i++)
      empty[i] = pixels[4 * i] + pixels[4 * i + 1] + pixels[4 * i + 2] > 570;
    for (let i = 0; i < empty.length && out.length < 200; i++) {
      if (!empty[i]) continue;
      let head = 0,
        end = 0,
        l = w,
        r = 0,
        t = h,
        b = 0;
      function enqueue(j) {
        if (empty[j]) {
          empty[j] = 0;
          queue[end++] = j;
        }
      }
      enqueue(i);
      while (head < end) {
        const j = queue[head++],
          x = j % w,
          y = Math.floor(j / w);
        l = Math.min(l, x);
        r = Math.max(r, x);
        t = Math.min(t, y);
        b = Math.max(b, y);
        if (x > 0) enqueue(j - 1);
        if (x < w - 1) enqueue(j + 1);
        enqueue(j - w);
        enqueue(j + w);
      }
      const rw = r - l + 1,
        rh = b - t + 1,
        ratio = Math.max(rw, rh) / Math.min(rw, rh);
      if (
        !l ||
        !t ||
        r === w - 1 ||
        b === h - 1 ||
        Math.min(rw, rh) < 9 ||
        end < rw * rh * 0.83 ||
        ratio < 1.35 ||
        ratio > 2.35
      )
        continue;
      const turn = rw > rh,
        [bw, bh] = size({ turn });
      const fitScale = Math.min(f.w / w, f.h / h);
      out.push({
        turn,
        x: Math.round((f.w + (l + r + 1 - w) * fitScale - bw) / 2),
        y: Math.round((f.h + (t + b + 1 - h) * fitScale - bh) / 2),
      });
    }
    return out.sort(
      (a, b) => Math.round(a.y / 20) - Math.round(b.y / 20) || a.x - b.x,
    );
  }
  $("detect").onclick = async () => {
    clear();
    const img = canvas.querySelector("img.reference");
    if (!img) return message("Choose a plan in Trace floor plan first.");
    const f = floor();
    try {
      await img.decode();
    } catch {
      return message("Image unavailable. Try another plan.");
    }
    if (f !== floor() || !img.isConnected) return;
    const first = +$("first").value,
      kind = $("kind").value;
    if (!Number.isSafeInteger(first) || first < 1 || !parking({ kind }))
      return message("Choose a bay type and starting number.");
    const test = { ...f, bays: f.bays.slice() };
    target = f;
    for (const box of detectRectangles(img, f)) {
      const b = {
        ...box,
        num: first + preview.length,
        kind,
        mode: $("mode").value,
        ...bayExtras(),
      };
      if (test.bays.some((old) => old.num === b.num) || !fits(b, test))
        continue;
      test.bays.push(b);
      preview.push(b);
      drawGhost(b, true);
    }
    $("acceptRow").disabled = !preview.length;
    $("cancelRow").hidden = !preview.length;
    message(
      preview.length
        ? preview.length +
            " proposals. Check against the plan before accepting. Edit individual bays before publishing."
        : "No clear rectangles fit. Resize the frame or draw rows.",
    );
  };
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
