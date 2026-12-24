const { get, put, head } = require("@vercel/blob");
const { seed, locationsData } = require("../model.js");
const { mutate } = require("../garages.cjs");
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Type", "application/json");
  const send = (code, payload = "{}") => res.status(code).end(payload);
  const reports = req.query.kind === "reports";
  if (!["GET", "POST"].includes(req.method)) return send(405);
  if (
    req.method === "POST" &&
    (req.headers["content-type"] !== "application/json" ||
      Number(req.headers["content-length"]) > 2000000)
  )
    return send(400);
  const path = reports ? "curbs.json" : "inventory.json";
  try {
    const actor = await require("../roles.cjs").actorFor(req);
    if (req.method === "POST" && actor.role === "guest")
      return send(403, JSON.stringify({ error: "Sign in with Google first." }));
    const meta =
      req.method === "POST" ? await head(path).catch(() => null) : null;
    const item = await get(path, { access: "private", useCache: false });
    const db = item
      ? await new Response(item.stream).json()
      : reports
        ? {}
        : locationsData.map((_, i) => seed(i));
    async function store(value, result) {
      try {
        await put(path, JSON.stringify(value), {
          access: "private",
          contentType: "application/json",
          addRandomSuffix: false,
          ...(item
            ? {
                allowOverwrite: true,
                ifMatch:
                  meta?.etag ||
                  item.blob.etag.replace(/^W\//, "").replaceAll('"', ""),
              }
            : { allowOverwrite: false }),
        });
        return send(200, JSON.stringify(result));
      } catch (e) {
        console.error(
          e.name,
          String(e.message)
            .replace(/vercel_blob_[^ ]+/g, "[redacted]")
            .slice(0, 200),
        );
        return send(409);
      }
    }
    if (reports) {
      const curbs = require("../curb-data.cjs"),
        now = Date.now();
      if (req.method === "GET")
        return send(200, JSON.stringify(curbs.snapshot(db, now)));
      const { id, state } = req.body || {};
      if (!curbs.update(db, id, state, now)) return send(400);
      return await store(db, curbs.snapshot(db, now));
    }
    require("../listing.cjs").appendLots(
      db,
      await require("../services.cjs").approvedCloud(),
    );
    if (req.method === "GET") {
      const life = require("../lifecycle.cjs");
      const changed = life.refresh(db);
      const result = life.snapshot(db, actor);
      return changed
        ? await store(db, result)
        : send(200, JSON.stringify(result));
    }
    return await mutate(db, req.body, actor, send, store);
  } catch (e) {
    if (e.status) return send(e.status);
    console.error(
      e.name,
      String(e.message)
        .replace(/vercel_blob_[^ ]+/g, "[redacted]")
        .slice(0, 200),
    );
    return send(500);
  }
};
