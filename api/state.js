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
      const now = Date.now();
      for (const id in db) if (now - db[id].at >= 300000) delete db[id];
      if (req.method === "GET")
        return send(200, JSON.stringify({ now, reports: db }));
      const { id, state } = req.body || {};
      if (
        typeof id !== "string" ||
        (!/^(fc|jm)-[LR]-[0-7]$/.test(id) &&
          !require("../pune-spots.json").some((x) => x.id === id)) ||
        ![0, 1, 2, null].includes(state)
      )
        return send(400);
      if (state === null) delete db[id];
      else db[id] = { state, at: now };
      return await store(db, { now, reports: db });
    }
    require("../listing.cjs").appendLots(
      db,
      await require("../services.cjs").approvedCloud(),
    );
    if (req.method === "GET")
      return send(
        200,
        JSON.stringify(require("../lifecycle.cjs").snapshot(db)),
      );
    const owner =
      Boolean(process.env.STUDIO_KEY) &&
      req.headers["x-studio"] === process.env.STUDIO_KEY.trim();
    return await mutate(db, req.body, owner, send, store);
  } catch (e) {
    console.error(
      e.name,
      String(e.message)
        .replace(/vercel_blob_[^ ]+/g, "[redacted]")
        .slice(0, 200),
    );
    return send(500);
  }
};
