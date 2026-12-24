const { runCloud } = require("../services.cjs");
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const name = req.query.kind;
  let actor;
  try {
    if (req.method === "GET" && name === "segments") {
      const result = require("../segments.cjs").read(
        await require("../services.cjs").load("community"),
        req.query.bbox,
      );
      res.setHeader("Cache-Control", "public, s-maxage=15");
      return res.status(200).json(result);
    }
    actor = await require("../roles.cjs").actorFor(req);
    if (req.method === "GET" && name === "me")
      return res.status(200).json(actor);
    if (actor.role === "guest" && req.body?.op !== "list")
      return res.status(403).json({ error: "Sign in with Google first." });
  } catch (e) {
    return res
      .status(e.status || 400)
      .json({ error: "Unable to load. Please retry." });
  }
  if (
    !["community", "operations"].includes(name) ||
    req.method !== "POST" ||
    req.headers["content-type"] !== "application/json" ||
    !req.body ||
    typeof req.body.op !== "string" ||
    Number(req.headers["content-length"]) > 2000000
  )
    return res.status(400).json({ error: "Invalid request" });
  try {
    return res.status(200).json(await runCloud(name, req.body, actor));
  } catch (e) {
    if (e.status === 403) return res.status(403).json({ error: e.message });
    if (/blob|etag|precondition/i.test(e.message))
      return res
        .status(409)
        .json({ error: "Shared data changed. Refresh and try again." });
    return res.status(400).json({ error: e.message.slice(0, 180) });
  }
};
