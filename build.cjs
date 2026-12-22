const fs = require("node:fs");
fs.mkdirSync("dist", { recursive: true });
for (const name of [
  "index.html",
  "admin.html",
  "model.js",
  "app.js",
  "admin.js",
  "driver.js",
  "street.js",
  "roads.js",
  "street.css",
  "studio.css",
]) {
  let src = fs.readFileSync(name, "utf8");
  if (name.endsWith(".html"))
    src = src
      .replaceAll("node_modules/leaflet/dist/", "/")
      .replaceAll("node_modules/lucide/dist/umd/", "/");
  fs.writeFileSync("dist/" + name, src);
}
for (const file of [
  "leaflet/dist/leaflet.css",
  "leaflet/dist/leaflet.js",
  "lucide/dist/umd/lucide.js",
])
  fs.copyFileSync("node_modules/" + file, "dist/" + file.split("/").pop());
