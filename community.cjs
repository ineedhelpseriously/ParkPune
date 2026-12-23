// Segment midpoints derived from roads.js (© OpenStreetMap contributors, ODbL).
const { createHash, randomUUID } = require("node:crypto");
const segments = {
  fc: [
    [18.516824, 73.841758],
    [18.518366, 73.841455],
    [18.519916, 73.841193],
    [18.521472, 73.840984],
    [18.523033, 73.840983],
    [18.524565, 73.841343],
    [18.52608, 73.841771],
    [18.527485, 73.842503],
  ],
  jm: [
    [18.526566, 73.850618],
    [18.525071, 73.849636],
    [18.52357, 73.848666],
    [18.522146, 73.847591],
    [18.520768, 73.846435],
    [18.519374, 73.845301],
    [18.518004, 73.844135],
    [18.516641, 73.842961],
  ],
};
const categories = [
  "Blocked entrance",
  "Wrong parking",
  "Broken barrier",
  "Overcharging",
  "Safety",
  "Broken charger",
  "Other",
];
const stages = ["Open", "Acknowledged", "In progress", "Resolved"];
const seed = () => ({ asks: [], issues: [], members: {} });
const fail = (test, message) => {
  if (!test) throw Error(message);
};
const minute = 60000;
const hash = (s) => createHash("sha256").update(s).digest("hex");
function near(section, fix, now) {
  if (
    !fix ||
    ![fix.lat, fix.lng, fix.time, fix.accuracy].every(Number.isFinite) ||
    fix.accuracy > 100 ||
    fix.accuracy < 0 ||
    Math.abs(now - fix.time) > minute
  )
    return false;
  const [lat, lng] = segments[section.slice(0, 2)][+section[5]];
  return Math.hypot(fix.lat - lat, (fix.lng - lng) * 0.948) * 111200 <= 200;
}
function proof(image) {
  fail(
    typeof image === "string" &&
      image.length < 42000 &&
      /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(image),
    "Use a smaller JPEG photo.",
  );
  const data = Buffer.from(image.split(",")[1], "base64");
  fail(
    data.length > 100 && data.at(-1) === 217 && data.at(-2) === 255,
    "Choose a valid photo.",
  );
  return image;
}
function note(s) {
  fail(typeof s === "string" && s.length <= 220, "Use up to 220 characters.");
  return s.trim();
}
const isSegment = (s) =>
  typeof s === "string" && /^(fc|jm)-[LR]-[0-7]$/.test(s);
const isSite = (i) => Number.isInteger(i) && i >= 0 && i < 1000;
const badge = (m) =>
  m.good >= 10
    ? "Road captain"
    : m.good >= 3
      ? "Trusted scout"
      : m.good
        ? "Spot finder"
        : "New scout";
function profile(m) {
  return {
    points: m.points,
    good: m.good,
    bad: m.bad,
    suspended: m.suspended,
    badge: badge(m),
    score: Math.min(100, Math.max(0, 80 + 4 * m.good - 25 * m.bad)),
  };
}
// A public parking reference always comes from the server-side directory.
let directory;
function citySpot(id) {
  if (id == null) return null;
  if (!directory)
    directory = new Map(require("./pune-spots.json").map((x) => [x.id, x]));
  const spot = require("./curb-data.cjs").lookup(id) || directory.get(id);
  fail(
    spot && [spot.lat, spot.lng].every(Number.isFinite),
    "Select a mapped parking location.",
  );
  return {
    id,
    name: spot.name || "Parking " + id,
    lat: spot.lat,
    lng: spot.lng,
  };
}
const severity = {
  Safety: 5,
  "Blocked entrance": 4,
  "Wrong parking": 3,
  "Broken barrier": 3,
  "Broken charger": 3,
  Overcharging: 2,
  Other: 1,
};
function aggregate(issues, now) {
  const groups = new Map();
  for (const x of issues) {
    if (x.stage === 3 || (!x.section && !x.spot)) continue;
    const key = JSON.stringify([x.spot?.id || x.section, x.category]);
    if (!groups.has(key)) {
      let spot = x.spot;
      if (!spot) {
        const id = x.section,
          [lat, lng] = segments[id.slice(0, 2)][+id[5]];
        spot = {
          name:
            id.slice(0, 2).toUpperCase() +
            " Road · " +
            (id[3] === "L" ? "Left" : "Right") +
            " · " +
            (+id[5] + 1),
          lat,
          lng,
        };
      }
      groups.set(key, {
        city: spot.id ?? null,
        section: x.section ?? null,
        name: spot.name,
        lat: spot.lat,
        lng: spot.lng,
        category: x.category,
        route: x.route,
        latest: 0,
        authors: new Map(),
      });
    }
    const group = groups.get(key),
      days = (now - x.at) / 86400000;
    const weight =
      (days <= 1 ? 1 : days <= 7 ? 0.6 : 0.25) * (x.account ? 1 : 0.5);
    group.latest = Math.max(group.latest, x.at);
    group.authors.set(
      x.author,
      Math.max(group.authors.get(x.author) || 0, weight),
    );
  }
  return [...groups.values()]
    .map(({ authors, ...g }) => {
      const weight = [...authors.values()]
        .sort((a, b) => b - a)
        .slice(0, 10)
        .reduce((s, n) => s + n, 0);
      // Round publication dates to the day in India.
      const latest =
        Math.floor((g.latest + 19800000) / 86400000) * 86400000 - 19800000;
      return {
        ...g,
        latest,
        count: authors.size,
        score: Math.round(severity[g.category] * weight * 10) / 10,
      };
    })
    .sort((a, b) => b.score - a.score || b.latest - a.latest);
}
function run(db, b, owner = false, uid = null) {
  fail(
    b && typeof b.user === "string" && /^[a-f0-9-]{36}$/i.test(b.user),
    "Open the site in a browser with local storage enabled.",
  );
  // uid is supplied by the authentication layer, never by the request body.
  const account = typeof uid === "string" && !!uid;
  const me = hash(account ? "firebase:" + uid : b.user),
    now = Date.now();
  const member = db.members[me] || {
    good: 0,
    bad: 0,
    points: 0,
    suspended: false,
  };
  const canSee = (x) => owner || x.author === me || x.reply?.author === me;
  const all = [...db.asks, ...db.issues];
  const target = all.find((x) => x.id === b.id);
  if (b.op === "proof") {
    fail(
      target &&
        canSee(target) &&
        target.image &&
        now - target.at <= 24 * 60 * minute,
      "No photo is available for this profile.",
    );
    return { image: target.image };
  }
  if (b.op !== "list") {
    if (["ask", "answer", "issue"].includes(b.op))
      fail(!member.suspended, "Posting is suspended for this profile.");
    switch (b.op) {
      case "ask": {
        fail(isSegment(b.section), "Select a street segment.");
        fail(
          !db.asks.some(
            (x) =>
              x.section === b.section && !x.reply && x.at > now - 10 * minute,
          ),
          "There is already an open request for this curb.",
        );
        fail(
          db.asks.filter(
            (x) => x.author === me && !x.reply && x.at > now - 10 * minute,
          ).length < 4,
          "You have four open requests. Wait for replies before asking again.",
        );
        db.asks.unshift({
          id: randomUUID(),
          at: now,
          section: b.section,
          author: me,
        });
        break;
      }
      case "answer": {
        fail(
          target &&
            db.asks.includes(target) &&
            !target.reply &&
            now - target.at < 10 * minute,
          "This request has expired or already has an answer.",
        );
        fail(target.author !== me, "Another driver must answer your request.");
        fail([0, 1, 2].includes(b.state), "Select an availability level.");
        const checked =
          near(target.section, b.fix, now) &&
          Number.isFinite(b.captured) &&
          Math.abs(now - b.captured) <= 3 * minute;
        fail(
          checked || b.demo === true,
          "Use a fresh photo and accurate GPS within 200 m, or explicitly select the unverified demo.",
        );
        const image = proof(b.image),
          fingerprint = hash(image);
        fail(
          !db.asks.some((x) => x.reply?.fingerprint === fingerprint),
          "This photo has already been used. Take a fresh photo.",
        );
        target.reply = {
          at: now,
          author: me,
          state: b.state,
          verified: checked,
          fingerprint,
          flag: "none",
        };
        target.image = image;
        if (checked) {
          member.good++;
          member.points += 10;
        }
        db.members[me] = member;
        break;
      }
      case "flag": {
        fail(
          target?.author === me && target.reply?.flag === "none",
          "Only the requester may flag the answer once.",
        );
        target.reply.flag = "pending";
        break;
      }
      case "review": {
        fail(
          owner &&
            target?.reply?.flag === "pending" &&
            ["reject", "keep"].includes(b.action),
          "Only the moderator can review pending flags.",
        );
        const r = target.reply;
        r.flag = b.action === "keep" ? "cleared" : "rejected";
        if (r.flag === "rejected") {
          const p = db.members[r.author];
          if (r.verified) {
            p.good = Math.max(0, p.good - 1);
            p.points = Math.max(0, p.points - 10);
          }
          p.bad++;
          if (p.bad >= 3) p.suspended = true;
        }
        break;
      }
      case "suspend": {
        fail(
          owner && target?.reply && typeof b.value === "boolean",
          "A moderator must select a contributor.",
        );
        db.members[target.reply.author].suspended = b.value;
        break;
      }
      case "issue": {
        fail(
          [isSegment(b.section), isSite(b.i), b.city != null].filter(Boolean)
            .length === 1,
          "Select one garage, parking location or road segment.",
        );
        fail(categories.includes(b.category), "Pick a category.");
        const isEV = b.category === "Broken charger";
        fail(!isEV || isSite(b.i), "Select a garage for the charger.");
        const pub = !isSite(b.i);
        const route = isEV
          ? "Charger operator"
          : pub
            ? ["Wrong parking", "Safety"].includes(b.category)
              ? "Traffic Police"
              : "PMC"
            : "Garage owner";
        fail(
          db.issues.filter((x) => x.author === me && x.at > now - 10 * minute)
            .length < 8,
          "Wait before submitting more reports.",
        );
        db.issues.unshift({
          author: me,
          id: randomUUID(),
          at: now,
          updated: now,
          category: b.category,
          route,
          note: note(b.note || ""),
          i: pub ? null : b.i,
          section: isSegment(b.section) ? b.section : null,
          spot: citySpot(b.city),
          account,
          charger: isEV ? note(b.charger || "") : "",
          stage: 0,
          image: b.image ? proof(b.image) : undefined,
          log: [],
        });
        break;
      }
      case "update": {
        fail(
          owner && target && db.issues.includes(target),
          "Open the private staff dashboard to update cases.",
        );
        fail(
          Number.isInteger(b.stage) && b.stage >= 0 && b.stage < stages.length,
          "Select a valid status.",
        );
        fail(
          target.updated === b.updated,
          "The case changed. Refresh before editing.",
        );
        const remark = note(b.remark || "");
        fail(
          remark || b.stage !== target.stage,
          "Add a remark or choose a different status.",
        );
        target.stage = b.stage;
        target.updated = now;
        target.log.unshift({ at: now, stage: b.stage, remark });
        target.log.length = Math.min(10, target.log.length);
        break;
      }
      default:
        throw Error("Unknown community action.");
    }
    // Keep an intentionally small pilot dataset. Remove photos after 24h or as the proof budget fills.
    db.asks = db.asks
      .filter(
        (x) => x.at >= now - 24 * 60 * minute || x.reply?.flag === "pending",
      )
      .slice(0, 100);
    // Preserve open cases first within the bounded demo storage budget.
    if (db.issues.length > 1000)
      db.issues = db.issues
        .filter((x) => x.stage !== 3)
        .concat(db.issues.filter((x) => x.stage === 3))
        .slice(0, 1000);
    let budget = 1050000;
    for (const x of [...db.asks, ...db.issues].sort(
      (x, y) => (y.reply?.at || y.at) - (x.reply?.at || x.at),
    )) {
      if (!x.image) continue;
      if (now - x.at > 24 * 60 * minute || x.image.length > budget)
        delete x.image;
      else budget -= x.image.length;
    }
  }
  const reports = {};
  const asks = db.asks
    .filter((x) => x.at > now - 10 * minute || canSee(x))
    .map((x) => {
      const r = x.reply,
        p = r && profile(db.members[r.author]);
      // Reduced trust shortens the freshness window. Pending or rejected claims never color the map.
      if (
        r?.verified &&
        !p.suspended &&
        ["none", "cleared"].includes(r.flag) &&
        now - r.at < 5 * minute * Math.min(1, p.score / 80) &&
        r.at > (reports[x.section]?.at || 0)
      ) {
        reports[x.section] = { at: r.at, state: r.state, verified: true };
      }
      return {
        id: x.id,
        at: x.at,
        section: x.section,
        mine: x.author === me,
        proof: !!x.image && canSee(x) && now - x.at < 24 * 60 * minute,
        reply: r && {
          at: r.at,
          mine: r.author === me,
          state: r.state,
          verified: r.verified,
          flag: r.flag,
          score: p.score,
          suspended: owner && p.suspended,
        },
      };
    });
  const issues = db.issues.filter(canSee).map(({ author, image, ...rest }) => ({
    ...rest,
    mine: author === me,
    proof: !!image && now - rest.at < 24 * 60 * minute,
  }));
  return {
    owner: !!owner,
    account,
    hotspots: aggregate(db.issues, now),
    now,
    segments,
    categories,
    stages,
    asks,
    issues,
    profile: profile(member),
    reports,
  };
}
module.exports = { seed, run };
