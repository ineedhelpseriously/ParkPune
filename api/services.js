const { runCloud } = require("../services.cjs");
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const name = req.query.kind;
  if (
    !["community", "operations"].includes(name) ||
    req.method !== "POST" ||
    req.headers["content-type"] !== "application/json" ||
    !req.body ||
    typeof req.body.op !== "string" ||
    Number(req.headers["content-length"]) > 2000000
  )
    return res.status(400).json({ error: "Invalid request" });
  const owner =
    Boolean(process.env.STUDIO_KEY) &&
    req.headers["x-studio"] === process.env.STUDIO_KEY.trim();
  try {
    return res
      .status(200)
      .json(
        await runCloud(
          name,
          req.body,
          owner,
          name === "community"
            ? await require("../auth.cjs").identify(req)
            : null,
        ),
      );
  } catch (e) {
    if (/blob|etag|precondition/i.test(e.message))
      return res
        .status(409)
        .json({ error: "Shared data changed. Refresh and try again." });
    return res.status(400).json({ error: e.message.slice(0, 180) });
  }
};
