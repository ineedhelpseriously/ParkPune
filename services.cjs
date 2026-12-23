const fs = require("node:fs");
const { get, put, head } = require("@vercel/blob");
function service(name) {
  if (name === "community") return require("./community.cjs");
  if (name === "operations") return require("./operations.cjs");
  throw Error("Unknown service");
}
function localDB(name) {
  const file = name + ".local.json";
  return fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file))
    : service(name).seed();
}
function done(db, kind, body, owner, save, uid) {
  const result = service(kind).run(db, body, owner, uid);
  if (!["list", "proof"].includes(body.op)) return save(db, result);
  return result;
}
function serveLocal(req, send, name) {
  if (
    req.method !== "POST" ||
    req.headers["content-type"] !== "application/json" ||
    !(+req.headers["content-length"] <= 2000000)
  )
    return send(400, "{}");
  let raw = "";
  req.setEncoding("utf8");
  req.on("data", (part) => (raw += part));
  req.on("end", async () => {
    try {
      const uid =
        name === "community" ? await require("./auth.cjs").identify(req) : null;
      const result = done(
        localDB(name),
        name,
        JSON.parse(raw),
        req.socket.localAddress === "127.0.0.1",
        (db, res) => {
          const file = name + ".local.json";
          fs.writeFileSync(file + ".tmp", JSON.stringify(db));
          fs.renameSync(file + ".tmp", file);
          return res;
        },
        uid,
      );
      send(200, JSON.stringify(result));
    } catch (e) {
      send(400, JSON.stringify({ error: e.message.slice(0, 180) }));
    }
  });
}
async function load(name) {
  const item = await get(name + ".json", {
    access: "private",
    useCache: false,
  });
  return item ? await new Response(item.stream).json() : service(name).seed();
}
async function runCloud(name, body, owner, uid) {
  const path = name + ".json";
  const write = !["list", "proof"].includes(body.op);
  const meta = write ? await head(path).catch(() => null) : null;
  const db = await load(name);
  return done(
    db,
    name,
    body,
    owner,
    async (state, result) => {
      await put(path, JSON.stringify(state), {
        access: "private",
        contentType: "application/json",
        addRandomSuffix: false,
        allowOverwrite: !!meta,
        ...(meta ? { ifMatch: meta.etag } : {}),
      });
      if (name === "operations") expires = 0;
      return result;
    },
    uid,
  );
}
// Cache only the public directory. All writes still read fresh data.
let directory,
  expires = 0;
async function approvedCloud() {
  if (expires < Date.now()) {
    directory = service("operations").approved(await load("operations"));
    expires = Date.now() + 30000;
  }
  return directory;
}
function approvedLocal() {
  return service("operations").approved(localDB("operations"));
}
module.exports = { serveLocal, runCloud, approvedCloud, approvedLocal };
