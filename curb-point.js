// Shared by the city map and the API. Sides are relative to OSM way direction.
(function () {
  const label = [
    "Main road",
    "Main road",
    "Local road",
    "Local road",
    "Residential street",
    "Neighbourhood street",
  ];
  function point(row, side) {
    const [key, name, kind, , , , , c] = row;
    const n = c.length;
    const dx = c[n - 1] - c[1],
      dy = c[n - 2] - c[0];
    const heading = [
      "North",
      "Northeast",
      "East",
      "Southeast",
      "South",
      "Southwest",
      "West",
      "Northwest",
    ][
      (Math.round((Math.atan2(dx * 0.95, dy) * 4) / Math.PI) +
        8 +
        (side === "R" ? 2 : 6)) %
        8
    ];
    const k = Math.floor(n / 4) * 2;
    return {
      id: "c" + key + side,
      name: (name || label[kind]) + " · " + heading + " curb",
      lat: 18 + (n === 4 ? (c[0] + c[2]) / 2 : c[k]) / 1e5,
      lng: 73 + (n === 4 ? (c[1] + c[3]) / 2 : c[k + 1]) / 1e5,
    };
  }
  if (typeof module === "undefined") window.curbPoint = point;
  else module.exports = point;
})();
