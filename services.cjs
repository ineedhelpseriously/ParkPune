const fs = require("node:fs");
const { get, put } = require("@vercel/blob");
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
function done(db, kind, body, actor, count) {
  const admin = actor.role === "admin",
    owner = actor.role === "owner";
  const denied = () => {
    throw Object.assign(Error("Access denied."), { status: 403 });
  };
  if (!actor.uid && !admin && body.op !== "list") denied();
  if (kind === "community") {
    if (
      (["review", "suspend"].includes(body.op) && !admin) ||
      (body.op === "update" && !owner && !admin)
    )
      denied();
    return service(kind).run(db, body, actor, count);
  }
  if (body.op === "list" && owner)
    return {
      lots: db.lots
        .filter((l) => l.applicant === actor.uid)
        .map(({ applicant, ...l }) => l),
    };
  if (body.op === "lot" && owner) {
    if (
      db.lots.filter((l) => l.applicant === actor.uid && !l.active).length >= 5
    )
      throw Error("Five lots already awaiting review.");
    return service(kind).run(db, body, true, actor.uid);
  }
  if (!admin && !["list", "purchase", "dispute"].includes(body.op)) denied();
  return service(kind).run(db, body, admin);
}
function serveLocal(req, send, name, actor) {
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
      const body = JSON.parse(raw),
        db = localDB(name),
        result = done(
          db,
          name,
          body,
          actor,
          body.op === "issue" ? 3 + approvedLocal().length : undefined,
        );
      const save = (state) => {
        const file = name + ".local.json";
        fs.writeFileSync(file + ".tmp", JSON.stringify(state));
        fs.renameSync(file + ".tmp", file);
      };
      if (!["list", "proof"].includes(body.op)) save(db);
      if (name === "community" && body.op === "issue") {
        const change = await require("./mailer.cjs").deliver(db, result);
        if (change) {
          // Local file I/O is synchronous, so re-read and merge after the network wait.
          const latest = localDB(name);
          if (mergeMail(latest, change)) save(latest);
        }
      }
      send(200, JSON.stringify(result));
    } catch (e) {
      send(e.status || 400, JSON.stringify({ error: e.message.slice(0, 180) }));
    }
  });
}
function mergeMail(db, change) {
  const item = db.issues.find((x) => x.id === change.id);
  if (item?.mail?.status !== "Queued") return false;
  if (
    change.mail.status === "Queued" &&
    item.mail.attempts >= change.mail.attempts
  )
    return false;
  item.mail = change.mail;
  return true;
}
async function readBlob(name) {
  const item = await get(name + ".json", {
    access: "private",
    useCache: false,
  });
  if (!item) return { db: service(name).seed() };
  if (!item.blob.etag || !item.stream) throw Error("Missing Blob revision.");
  return { db: await new Response(item.stream).json(), etag: item.blob.etag };
}
async function load(name) {
  return (await readBlob(name)).db;
}
async function runCloud(name, body, actor) {
  const { db, etag } = await readBlob(name);
  const result = done(
    db,
    name,
    body,
    actor,
    body.op === "issue" ? 3 + (await approvedCloud()).length : undefined,
  );
  if (["list", "proof"].includes(body.op)) return result;
  const save = (state, revision) =>
    put(name + ".json", JSON.stringify(state), {
      access: "private",
      contentType: "application/json",
      addRandomSuffix: false,
      allowOverwrite: !!revision,
      ...(revision ? { ifMatch: revision } : {}),
    });
  // Commit before sending. A conflicting initial write must never trigger mail.
  const saved = await save(db, etag);
  if (name === "operations") expires = 0;
  if (name === "community" && body.op === "issue") {
    const change = await require("./mailer.cjs").deliver(db, result);
    if (change) {
      try {
        await save(db, saved.etag);
      } catch {
        // Another user may have written while the mail service was responding.
        // Only merge the delivery receipt. Subsequent submissions retry queued
        // cases using the same provider idempotency key on repeated conflicts.
        try {
          const latest = await readBlob(name);
          if (mergeMail(latest.db, change)) await save(latest.db, latest.etag);
        } catch {}
      }
    }
  }
  return result;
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
module.exports = {
  mergeMail,
  done,
  load,
  localDB,
  serveLocal,
  runCloud,
  approvedCloud,
  approvedLocal,
};
