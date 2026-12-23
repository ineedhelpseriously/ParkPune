const { webConfig } = require("../auth.cjs");

module.exports = (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json");
  if (req.method !== "GET") {
    res.statusCode = 405;
    return res.end("{}");
  }
  res.end(JSON.stringify({ config: webConfig() }));
};
