const http = require("node:http"),
  fs = require("node:fs"),
  crypto = require("node:crypto");
const reports = new Map(),
  token = crypto.randomBytes(18).toString("hex");
const assets = require("./assets.cjs");
const files = assets.files.concat(
  assets.vendor.map((v) => "node_modules/" + v),
);
const generated = {
  "qr.js": assets.vendorPath("qr.js"),
  "jsQR.js": assets.vendorPath("jsQR.js"),
};
function serve(req, res) {
  const send = (code, body = "") => {
    res.writeHead(code);
    res.end(body);
  };
  res.setHeader("Cache-Control", "no-store");
  const path = req.url.split("?")[0].slice(1) || "index.html";
  if (path === "api/auth") return require("./api/auth.js")(req, res);
  if (Object.hasOwn(generated, path)) {
    res.setHeader("Content-Type", "text/javascript");
    return send(200, generated[path]);
  }
  if (files.includes(path) && fs.existsSync(path) && req.method === "GET") {
    res.setHeader(
      "Content-Type",
      {
        json: "application/json",
        js: "text/javascript",
        css: "text/css",
        html: "text/html",
      }[path.split(".").pop()] + "; charset=utf-8",
    );
    return send(200, fs.readFileSync(path));
  }
  if (!["reports", "garages", "operations", "community"].includes(path))
    return send(404);
  if (
    req.socket.localAddress !== "127.0.0.1" &&
    req.headers["x-room"] !== token
  )
    return send(403);
  res.setHeader("Content-Type", "application/json");
  if (["operations", "community"].includes(path))
    return require("./services.cjs").serveLocal(req, send, path);
  if (path === "garages") return require("./garages.cjs")(req, send);
  function snapshot() {
    const now = Date.now();
    for (const [id, item] of reports)
      if (now - item.at >= 300000) reports.delete(id);
    send(200, JSON.stringify({ now, reports: Object.fromEntries(reports) }));
  }
  if (req.method === "GET") return snapshot();
  if (
    req.method !== "POST" ||
    req.headers["content-type"] !== "application/json" ||
    !(+req.headers["content-length"] <= 256)
  )
    return send(400);
  let buf = "";
  req.on("data", (c) => (buf += c));
  req.on("end", () => {
    try {
      const { id, state } = JSON.parse(buf);
      if (
        typeof id !== "string" ||
        (!/^(fc|jm)-[LR]-[0-7]$/.test(id) &&
          !require("./pune-spots.json").some((x) => x.id === id)) ||
        ![0, 1, 2, null].includes(state)
      )
        return send(400);
      if (state === null) reports.delete(id);
      else reports.set(id, { state, at: Date.now() });
      snapshot();
    } catch {
      send(400);
    }
  });
}
function listen(host) {
  http
    .createServer(serve)
    .listen(4173, host, () =>
      console.log(
        "http://" + host + ":4173/" + (host === "127.0.0.1" ? "" : "#" + token),
      ),
    );
}
listen("127.0.0.1");
if (process.argv[2]) listen(process.argv[2]);
