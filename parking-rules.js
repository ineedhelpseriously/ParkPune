// OpenStreetMap contributors, ODbL. Snapshot 2026-12-23T14:16:28Z
(function () {
  const sections = [
    {
      id: "w613838575",
      rule: "P2",
      name: "Samartha Path · P2",
      lat: 18.4937526,
      lng: 73.82550194999999,
      geometry: [
        [18.4932754, 73.8254182],
        [18.4942187, 73.8256388],
        [18.4942298, 73.8255857],
        [18.4932865, 73.8253651],
        [18.4932754, 73.8254182],
      ],
    },
    {
      id: "w613838576",
      rule: "P2",
      name: "Samartha Path · P2",
      lat: 18.49259585,
      lng: 73.825225,
      geometry: [
        [18.4919866, 73.8251114],
        [18.4931936, 73.8253933],
        [18.4932051, 73.8253385],
        [18.4919981, 73.8250567],
        [18.4919866, 73.8251114],
      ],
    },
    {
      id: "w613838577",
      rule: "P1",
      name: "Samartha Path · P1",
      lat: 18.492316,
      lng: 73.82508,
      geometry: [
        [18.4921804, 73.8250316],
        [18.4924577, 73.8251015],
        [18.4924516, 73.8251284],
        [18.4921743, 73.8250585],
        [18.4921804, 73.8250316],
      ],
    },
    {
      id: "w613838578",
      rule: "P2",
      name: "Samartha Path · P2",
      lat: 18.49175955,
      lng: 73.82502170000001,
      geometry: [
        [18.4915835, 73.8249622],
        [18.4919435, 73.825041],
        [18.4919356, 73.8250812],
        [18.4915756, 73.8250024],
        [18.4915835, 73.8249622],
      ],
    },
    {
      id: "w613838579",
      rule: "P1",
      name: "Samartha Path · P1",
      lat: 18.49188105,
      lng: 73.8249627,
      geometry: [
        [18.4916258, 73.8248851],
        [18.4921432, 73.8250079],
        [18.4921363, 73.8250403],
        [18.4916189, 73.8249175],
        [18.4916258, 73.8248851],
      ],
    },
    {
      id: "w613838580",
      rule: "P2",
      name: "Samartha Path · P2",
      lat: 18.49063145,
      lng: 73.8247588,
      geometry: [
        [18.491027, 73.8248307],
        [18.4902447, 73.8246455],
        [18.4902359, 73.824687],
        [18.4910182, 73.8248721],
        [18.491027, 73.8248307],
      ],
    },
    {
      id: "w613838581",
      rule: "P1",
      name: "Samartha Path · P1",
      lat: 18.49064735,
      lng: 73.8246676,
      geometry: [
        [18.4910321, 73.8247815],
        [18.4902542, 73.8245918],
        [18.4902626, 73.8245537],
        [18.4910405, 73.8247434],
        [18.4910321, 73.8247815],
      ],
    },
    {
      id: "w613838582",
      rule: "P2",
      name: "Samartha Path · P2",
      lat: 18.4913192,
      lng: 73.82491540000001,
      geometry: [
        [18.4915654, 73.824954],
        [18.4910829, 73.824833],
        [18.491073, 73.8248768],
        [18.4915555, 73.8249978],
        [18.4915654, 73.824954],
      ],
    },
    {
      id: "w613838583",
      rule: "P1",
      name: "Samartha Path · P1",
      lat: 18.49132935,
      lng: 73.82483930000001,
      geometry: [
        [18.4915688, 73.8249119],
        [18.4910834, 73.8247974],
        [18.4910899, 73.8247667],
        [18.4915753, 73.8248812],
        [18.4915688, 73.8249119],
      ],
    },
    {
      id: "w615333046",
      rule: "P1",
      name: "Samartha Path · P1",
      lat: 18.494094150000002,
      lng: 73.8255045,
      geometry: [
        [18.4943976, 73.8255933],
        [18.4937855, 73.8254383],
        [18.4937907, 73.8254157],
        [18.4944028, 73.8255707],
        [18.4943976, 73.8255933],
      ],
    },
    {
      id: "w617804342",
      rule: "P2",
      name: "Vithal Mandir Road · P2",
      lat: 18.49076905,
      lng: 73.82307765,
      geometry: [
        [18.4909456, 73.8227046],
        [18.4906239, 73.8234655],
        [18.4905925, 73.8234507],
        [18.4908492, 73.8228436],
        [18.4909142, 73.8226898],
        [18.4909456, 73.8227046],
      ],
    },
    {
      id: "w1122560489",
      rule: "P1",
      name: "Samartha Path · P1",
      lat: 18.4926221,
      lng: 73.82515555,
      geometry: [
        [18.4924827, 73.8251095],
        [18.4927666, 73.8251781],
        [18.4927615, 73.8252016],
        [18.4924776, 73.825133],
        [18.4924827, 73.8251095],
      ],
    },
  ];
  // No P1/P2 label means the schedule needs checking, never blanket permission.
  const mapped =
    typeof module === "undefined"
      ? window.mappedParking
      : require("./mapped-parking.js");
  sections.push(...mapped);
  const ids = new Map(sections.map((p) => [p.id, p]));
  const today = (ms = Date.now()) =>
    new Date(ms + 19800000).toISOString().slice(0, 10);
  function rule(date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    const d = new Date(date + "T00:00:00Z");
    if (!Number.isFinite(+d) || d.toISOString().slice(0, 10) !== date)
      return null;
    return d.getUTCDate() % 2 ? "P1" : "P2";
  }
  function active(id, date = today()) {
    const zone = ids.get(id);
    const parity = rule(date);
    return (
      !!zone &&
      !!parity &&
      (zone.rule ? zone.rule === parity : mapped.includes(zone))
    );
  }
  function offStreet(p) {
    return (
      !ids.has(p.id) &&
      !["street side", "lane"].includes(p.type) &&
      !/(?:^|\s)P[12]$/.test(p.name)
    );
  }
  const api = {
    sections,
    today,
    rule,
    active,
    offStreet,
    lookup: (id) => ids.get(id),
  };
  if (typeof module !== "undefined") module.exports = api;
  else window.parkingRules = api;
})();
