const http = require("node:http"),
  fs = require("node:fs"),
  crypto = require("node:crypto");
const reports = {},
  token = crypto.randomBytes(18).toString("hex");
const assets = require("./assets.cjs");
const files = assets.files.concat(
  assets.vendor.map((v) => "node_modules/" + v),
);
const generated = {
  "qr.js": assets.vendorPath("qr.js"),
  "jsQR.js": assets.vendorPath("jsQR.js"),
};
async function serve(req, res) {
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
        mjs: "text/javascript",
        css: "text/css",
        html: "text/html",
      }[path.split(".").pop()] + "; charset=utf-8",
    );
    return send(200, fs.readFileSync(path));
  }
  if (
    ![
      "me",
      "segments",
      "reports",
      "garages",
      "operations",
      "community",
    ].includes(path)
  )
    return send(404);
  if (
    req.socket.localAddress !== "127.0.0.1" &&
    req.headers["x-room"] !== token
  )
    return send(403);
  res.setHeader("Content-Type", "application/json");
  let actor;
  try {
    actor = await require("./roles.cjs").actorFor(req, true);
    if (path === "me" || path === "segments")
      return send(
        200,
        JSON.stringify(
          path === "me"
            ? actor
            : require("./segments.cjs").read(
                require("./services.cjs").localDB("community"),
                new URL(req.url, "http://localhost").searchParams.get("bbox"),
              ),
        ),
      );
  } catch (e) {
    return send(e.status || 400, JSON.stringify({ error: e.message }));
  }
  if (req.method === "POST" && actor.role === "guest")
    return send(403, JSON.stringify({ error: "Sign in with Google first." }));
  if (["operations", "community"].includes(path))
    return require("./services.cjs").serveLocal(req, send, path, actor);
  if (path === "garages") return require("./garages.cjs")(req, send, actor);
  function snapshot() {
    send(
      200,
      JSON.stringify(require("./curb-data.cjs").snapshot(reports, Date.now())),
    );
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
      if (!require("./curb-data.cjs").update(reports, id, state, Date.now()))
        return send(400);
      snapshot();
    } catch {
      send(400);
    }
  });
}
function listen(host) {
  http
    .createServer(serve)
    .listen(Number(process.env.PORT) || 4173, host, () =>
      console.log(
        "http://" +
          host +
          ":" +
          (process.env.PORT || 4173) +
          "/" +
          (host === "127.0.0.1" ? "" : "#" + token),
      ),
    );
}
listen("127.0.0.1");
if (process.argv[2]) listen(process.argv[2]);
