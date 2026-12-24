const fs = require("node:fs"),
  { files, vendor, vendorPath } = require("./assets.cjs");
fs.mkdirSync("dist", { recursive: true });
for (const name of files) {
  let src = fs.readFileSync(name, "utf8");
  if (name.endsWith(".html"))
    src = src
      .replaceAll("node_modules/leaflet/dist/", "/")
      .replaceAll("node_modules/lucide/dist/umd/", "/");
  if (name === "studio-tools.js")
    src = src.replaceAll("node_modules/pdfjs-dist/build/", "");
  fs.writeFileSync("dist/" + name, src);
}
for (const file of vendor)
  fs.copyFileSync("node_modules/" + file, "dist/" + file.split("/").pop());
for (const name of ["qr.js", "jsQR.js"])
  fs.writeFileSync("dist/" + name, vendorPath(name));
