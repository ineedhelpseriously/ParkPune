let roadside = true,
  roadHour = null,
  onlyReports = false,
  selectedCurb = null,
  roadError = false;
const roadGrid = new Map(),
  curbIndex = new Map(),
  streetNames = [],
  streetInk = L.layerGroup().addTo(map);
const roadCanvas = L.canvas({ padding: 0.2, tolerance: 1 });
const roadKey = (x, y) => x * 100000 + y;
const istHour = () => new Date(Date.now() + 19800000).getUTCHours();
const hourWord = (h) => (h % 12 || 12) + (h < 12 ? " am" : " pm");
const curbColors = ["#009967", "#efad00", "#e04440", "#73849a"];
const curbText = ["Easier", "Limited", "Difficult", "Unknown"];
function curbById(id) {
  if (typeof id !== "string") return null;
  const row = curbIndex.get(id.slice(1, -1));
  return row ? curbPoint(row, id.at(-1)) : null;
}
function toggleRoadside() {
  roadside = !roadside;
  cityFocus = null;
  selectedCurb = null;
  $("mapLayer").textContent = roadside ? "Parking lots" : "Roadside";
  cityPins.clearLayers();
  streetInk.clearLayers();
  cityRefresh();
  requestAnimationFrame(() => map.invalidateSize({ pan: false }));
}
function roadStart() {
  fetch("/street-network.json")
    .then((r) => r.json())
    .then(({ rows }) => {
      const names = new Set();
      for (const row of rows) {
        const [id, name, , , , , , c] = row;
        curbIndex.set(id, row);
        if (name && !names.has(name)) {
          names.add(name);
          streetNames.push({ ...curbPoint(row, "L"), name });
        }
        const x = Math.floor(c[0] / 300),
          y = Math.floor(c[1] / 300),
          key = roadKey(x, y);
        if (!roadGrid.has(key)) roadGrid.set(key, []);
        roadGrid.get(key).push(row);
      }
      cityRefresh();
      if ($("term") && modal.open) $("term").oninput?.();
    })
    .catch(() => {
      roadError = true;
      cityRefresh();
    });
}
function curbStatus(row, side, h) {
  const id = "c" + row[0] + side;
  const blocked = row[3] & (side === "L" ? 1 : 2);
  if (blocked) return [3, "Check restrictions"];
  const report = reports[id];
  if (roadHour === null && online && report && report.at > Date.now() - 300000)
    return [report.state, "Reported · " + age(report), true];
  if (onlyReports) return [3, "No recent report"];
  const sample = window.curbHistory?.[id + ":" + h];
  if (online && sample) return [sample[0], sample[1] + " days of reports"];
  const [, , kind, , day, evening, all] = row;
  // Illustrative local demand. No legal access or occupancy is inferred from road geometry.
  if (!day && !evening && !all) return [3, "No activity data"];
  const work = h >= 9 && h < 18 ? 1 : h === 8 || h === 18 ? 0.55 : 0.08;
  const dining =
    h >= 18 && h < 23
      ? 1
      : h >= 12 && h < 15
        ? 0.8
        : h >= 8 && h < 18
          ? 0.35
          : 0.08;
  const busy =
    day * work + evening * dining + all * (h >= 7 && h < 22 ? 0.85 : 0.35);
  const score = busy + (kind < 3 ? 1 : 0);
  return [score >= 8 ? 2 : score >= 3 ? 1 : 0, "Demo estimate"];
}
function zoomRoad() {
  map.setView(map.getCenter(), 17, { animate: false });
  cityRefresh();
}
function setRoadHour(value) {
  roadHour = value === "now" ? null : Number(value);
  onlyReports = false;
  cityRefresh();
}
function openCurb(id) {
  selectedCurb = id;
  cityRefresh();
}
function curbIssue() {
  if (!selectedCurb || !roadside) {
    if (modal.open) modal.close();
    zoomRoad();
    const row = drawRoads()[0];
    if (row) community("issue", { city: row.id });
    return;
  }
  community("issue", { city: selectedCurb });
}
function formatCurb(id) {
  const p = curbById(id),
    row = curbIndex.get(id.slice(1, -1));
  const [v, source, fresh] = curbStatus(row, id.at(-1), roadHour ?? istHour());
  return { p, source, v, fresh, label: fresh ? states[v] : curbText[v] };
}
function drawRoads() {
  streetInk.clearLayers();
  const z = map.getZoom(),
    h = roadHour ?? istHour(),
    near = [],
    center = map.getCenter();
  if (z < 16) return near;
  const bounds = map.getBounds(),
    lo = bounds.getSouthWest(),
    hi = bounds.getNorthEast();
  for (
    let x = Math.floor(((lo.lat - 18) * 1e5) / 300) - 1;
    x <= Math.floor(((hi.lat - 18) * 1e5) / 300) + 1;
    x++
  )
    for (
      let y = Math.floor(((lo.lng - 73) * 1e5) / 300) - 1;
      y <= Math.floor(((hi.lng - 73) * 1e5) / 300) + 1;
      y++
    ) {
      for (const row of roadGrid.get(roadKey(x, y)) || []) {
        const [key, name, kind, , , , , c] = row,
          base = "c" + key;
        const mid = curbPoint(row, "L");
        if (
          !bounds.pad(0.12).contains(mid) &&
          !bounds.contains([18 + c[0] / 1e5, 73 + c[1] / 1e5]) &&
          !bounds.contains([18 + c.at(-2) / 1e5, 73 + c.at(-1) / 1e5])
        )
          continue;
        if (
          z < 17 &&
          kind >= 3 &&
          !name &&
          !reports[base + "L"] &&
          !reports[base + "R"] &&
          !selectedCurb?.startsWith(base)
        )
          continue;
        const path = [];
        for (let i = 0; i < c.length; i += 2)
          path.push(map.project([18 + c[i] / 1e5, 73 + c[i + 1] / 1e5], z));
        for (const side of ["L", "R"]) {
          const id = base + side,
            [v, , fresh] = curbStatus(row, side, h),
            chosen = id === selectedCurb;
          if (onlyReports && !fresh) continue;
          const offset =
            (side === "L" ? 1 : -1) * (z < 17 ? 3.2 : z < 18 ? 5 : 7);
          let coords = path.map((p, i) => {
            const vec = path[Math.min(i + 1, path.length - 1)].subtract(
              path[Math.max(0, i - 1)],
            );
            const len = Math.hypot(vec.x, vec.y) || 1;
            return map.unproject(
              p.add(L.point(vec.y, -vec.x).multiplyBy(offset / len)),
              z,
            );
          });
          // Leave gaps at junctions and avoid crossing adjacent streets with the offset stroke.
          const px = coords.map((pt) => map.project(pt, z));
          const trim = (points) => {
            let left = Math.abs(offset) + 1.5;
            while (points.length >= 2) {
              const d = points[0].distanceTo(points[1]);
              if (d > left) {
                points[0] = points[0].add(
                  points[1].subtract(points[0]).multiplyBy(left / d),
                );
                break;
              }
              if (points.length === 2) break;
              left -= d;
              points.shift();
            }
          };
          trim(px);
          trim(px.reverse());
          coords = px.reverse().map((pt) => map.unproject(pt, z));
          const weight = chosen
            ? 6
            : fresh
              ? 5
              : z < 17
                ? 2.5
                : z < 18
                  ? 3
                  : 3.8;
          const line = L.polyline(coords, {
            renderer: roadCanvas,
            color: curbColors[v],
            weight,
            opacity: chosen || fresh ? 1 : v === 3 ? 0.48 : 0.86,
            lineCap: "round",
            lineJoin: "round",
            bubblingMouseEvents: false,
          });
          line.on("click", () => openCurb(id)).addTo(streetInk);
          if (chosen) line.bringToFront();
          near.push({ id, d: map.distance(center, mid), v, fresh });
        }
      }
    }
  return near.sort((a, b) => a.d - b.d);
}
function roadRefresh() {
  const panel = $("cityPanel"),
    z = map.getZoom(),
    h = roadHour ?? istHour();
  if (!$("hourlyCurb")) {
    panel.innerHTML = `<div class=curbHeading><strong>Roadside parking</strong><small>PUNE · IST</small></div>
 <div class=hourControls><button id=nowCurb onclick="setRoadHour('now')">Now</button><select id=hourlyCurb aria-label="Parking hour in Pune" onchange="setRoadHour(this.value)">${Array.from({ length: 24 }, (_, i) => '<option value="' + i + '">' + hourWord(i) + " – " + hourWord((i + 1) % 24) + "</option>").join("")}</select><button id=observed onclick="onlyReports=!onlyReports;roadHour=null;selectedCurb=null;cityRefresh()">Reports only</button></div>
 <div class=curbLegend>${curbText.map((t, i) => '<span><i style="background:' + curbColors[i] + '"></i>' + t + "</span>").join("")}</div>
 <small id=curbStatus></small><div id=roadDetail></div><div id=roadList></div>
 <details class=roadHelp><summary>How the colours work</summary>Recent observations last five minutes. Hourly trends need at least three separate days of reports. Other colours simulate demand using nearby mapped activity and road type. Grey means unknown or restricted. Colours do not indicate legal permission. Check signs and never report while driving.</details>`;
    requestAnimationFrame(() => map.invalidateSize({ pan: false }));
  }
  $("nowCurb").setAttribute(
    "aria-pressed",
    String(roadHour === null && !onlyReports),
  );
  $("observed").setAttribute("aria-pressed", String(onlyReports));
  $("hourlyCurb").value = h;
  const nearby = drawRoads();
  if (positionPin) positionPin.bringToFront();
  if (!nearby.some((a) => a.id === selectedCurb)) selectedCurb = null;
  const mode = onlyReports
    ? "Live reports · last 5 min"
    : roadHour === null
      ? "Now · reports + demo estimates"
      : "Hourly outlook · includes demo estimates";
  $("curbStatus").textContent =
    (cityNote ? cityNote + " · " : "") +
    (online ? "" : "Reports offline · ") +
    mode +
    " · Check signs";
  const detail = $("roadDetail");
  $("roadList").innerHTML = "";
  if (z < 16 || !curbIndex.size) {
    detail.innerHTML =
      "<div class=curbIntro><b>" +
      (roadError
        ? "Streets could not load"
        : !curbIndex.size
          ? "Loading streets…"
          : "Zoom in to see both curbs") +
      '</b><p>Search any neighbourhood or move the map. Local streets appear one zoom level after main roads.</p><button onclick="zoomRoad()">Zoom in here</button></div>';
    if (z < 16 && destinations.length)
      $("roadList").innerHTML =
        "<h3>Explore Pune</h3><div class=quickAreas>" +
        [
          "Kothrud",
          "Viman Nagar",
          "Aundh",
          "Koregaon Park",
          "Hadapsar",
          "Baner",
          "Katraj",
          "Kharadi",
        ]
          .map((name) => {
            const n = destinations.findIndex((d) => d.name === name);
            return n < 0
              ? ""
              : '<button onclick="findArea(' + n + ')">' + name + "</button>";
          })
          .join("") +
        "</div>";
    return;
  }
  const pick = selectedCurb || nearby[0]?.id;
  if (!pick) {
    detail.innerHTML =
      "<div class=curbIntro>" +
      (onlyReports
        ? "No recent reports here. Turn off Reports only to see estimates."
        : z < 17
          ? "Zoom in again for smaller streets."
          : "No mapped streets here. Move the map or search Pune.") +
      "</div>";
    return;
  }
  const { p, source, v, label } = formatCurb(pick);
  detail.innerHTML = `<div class=curbIntro><div class=curbHeading><b>${escHub(p.name)}</b><strong class=roadLabel style="--level:${curbColors[v]}">${label}</strong></div><small>${source} · ${selectedCurb ? "Selected side" : "Near map centre"} · ${hourWord(h)}</small>
 <div class=roadButtons><button onclick="openCurb('${pick.slice(0, -1) + (pick.endsWith("L") ? "R" : "L")}')">Other side</button><button onclick="cityCheck('${pick}')">Report now</button><button onclick="community('issue',{city:'${pick}'})">Issue</button><a href="${navUrl(p)}&travelmode=driving" target=_blank rel=noreferrer aria-label="Directions">↗</a></div></div>`;
  $("roadList").innerHTML =
    "<h3>Nearby curbs</h3>" +
    nearby
      .filter((x) => x.id !== pick)
      .slice(0, 12)
      .map(({ id }) => {
        const a = formatCurb(id);
        return (
          "<button class=curbRow onclick=\"openCurb('" +
          id +
          "')\"><span>" +
          escHub(a.p.name) +
          "<small>" +
          a.source +
          " · " +
          cityDistance(map.getCenter(), a.p) +
          '</small></span><b class=roadLabel style="--level:' +
          curbColors[a.v] +
          '">' +
          a.label +
          "</b></button>"
        );
      })
      .join("");
}
