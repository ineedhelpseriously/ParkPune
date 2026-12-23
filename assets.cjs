const files = [
  "index.html",
  "admin.html",
  "admin.js",
  "app.js",
  "driver.js",
  "model.js",
  "street.css",
  "street.js",
  "studio.css",
  "roads.js",
  "attendant.html",
  "attendant.js",
  "booking.js",
  "booking.css",
  "community.js",
  "community.css",
  "operations.js",
  "operations.css",
  "operations.html",
  "hub.js",
  "hub.css",
  "studio-tools.js",
  "auth.js",
  "city.js",
  "mapped-parking.js",
  "parking-rules.js",
  "curb-point.js",
  "roadside.js",
  "roadside.css",
  "street-network.json",
  "city.css",
  "pune-spots.json",
  "pune-places.json",
];
const vendor = [
  "leaflet/dist/leaflet.js",
  "leaflet/dist/leaflet.css",
  "lucide/dist/umd/lucide.js",
];
function vendorPath(name) {
  if (name === "jsQR.js")
    return require("node:fs").readFileSync("node_modules/jsqr/dist/jsQR.js");
  return require("esbuild").buildSync({
    entryPoints: ["node_modules/qrcode/lib/browser.js"],
    bundle: true,
    minify: true,
    globalName: "QRCode",
    format: "iife",
    write: false,
  }).outputFiles[0].contents;
}
module.exports = { files, vendor, vendorPath };
