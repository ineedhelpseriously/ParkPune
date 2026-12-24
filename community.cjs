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
function near({ lat, lng }, fix, now) {
  if (
    !fix ||
    ![fix.lat, fix.lng, fix.time, fix.accuracy].every(Number.isFinite) ||
    fix.accuracy > 100 ||
    fix.accuracy < 0 ||
    Math.abs(now - fix.time) > minute
  )
    return false;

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
const lookup = (id) => require("./rules.js").lookup(id);
function checkSide(id, now) {
  fail(!!lookup(id), "Choose a mapped stretch of road.");
  fail(
    require("./rules.js").allowedSide(id, now).allowed !== false,
    "No parking on this side today. Check the posted signs.",
  );
}
const expiry = (x) => x.at + (10 + (x.etaMin || 0)) * minute;
const point = (x) => x.spot || (x.section && lookup(x.section));
const mine = (x, me) =>
  x.author === me || x.others?.some((r) => r.author === me) === true;
const day = 86400000;
const threshold = Math.min(
  10,
  Math.max(2, parseInt(process.env.FIX_CONFIRMATIONS, 10) || 2),
);
const isSite = (i) => Number.isInteger(i) && i >= 0 && i < 1000;
const badge = (m) =>
  m.good >= 10
    ? "Road captain"
    : m.good >= 3
      ? "Trusted scout"
      : m.good
        ? "Spot finder"
        : "New scout";
// Monday at 00:00 IST, anchored to the Thursday Unix epoch.
const week = (t) => Math.floor((t + 19800000 + 3 * day) / (7 * day));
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
      const spot = point(x);
      if (!spot) continue;
      groups.set(key, {
        city: x.spot?.id ?? null,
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
    const group = groups.get(key);
    for (const r of [x, ...(x.others || [])]) {
      const days = (now - r.at) / day;
      const weight =
        (days <= 1 ? 1 : days <= 7 ? 0.6 : 0.25) * (r.account ? 1 : 0.5);
      group.latest = Math.max(group.latest, r.at);
      group.authors.set(
        r.author,
        Math.max(group.authors.get(r.author) || 0, weight),
      );
    }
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
function run(db, b, actor = {}, lotCount = 3) {
  const { uid, role, lotId } = actor;
  const owner = role === "admin";
  const manages = (x) =>
    owner || (role === "owner" && Number.isInteger(lotId) && lotId === x.i);
  const denied = (msg) => {
    throw Object.assign(Error(msg), { status: 403, statusCode: 403 });
  };
  if (!owner && !uid && !["list"].includes(b.op))
    denied("Sign in to participate.");
  const account = typeof uid === "string" && !!uid;
  const me = hash(account ? "firebase:" + uid : owner ? "admin" : "guest"),
    now = Date.now();
  const member = db.members[me] || {
    good: 0,
    bad: 0,
    points: 0,
    suspended: false,
  };
  const canSee = (x) => manages(x) || mine(x, me) || x.reply?.author === me;
  const target = [...db.asks, ...db.issues].find((x) => x.id === b.id);
  const activePhoto = (x, key = "image") =>
    !!x[key] && now - (x[key + "At"] || x.reply?.at || x.at) < day;
  const shared = (x, key = "image") =>
    account &&
    (key === "after" || x.sharedPhoto === true) &&
    ((x.reply?.verified &&
      ["none", "cleared"].includes(x.reply.flag) &&
      !db.members[x.reply.author]?.suspended &&
      now - x.reply.at < 5 * minute) ||
      (!!point(x) && db.issues.includes(x)));
  const closed = (x) =>
    x.stage === 3 &&
    (x.closedBy || (isSite(x.i) && now - x.updated >= 7 * day && "owner"));
  const log = (x, stage, remark) => {
    x.stage = stage;
    x.updated = Math.max(now, x.updated + 1);
    x.log.unshift({ at: now, stage, remark });
    x.log.length = Math.min(10, x.log.length);
  };
  if (b.op === "proof") {
    const key = b.after ? "after" : "image";
    fail(
      target &&
        (canSee(target) || shared(target, key)) &&
        activePhoto(target, key),
      "No photo is available for this profile.",
    );
    return { image: target[key] };
  }
  if (b.op !== "list") {
    if (["ask", "answer", "issue", "confirmFixed", "signal"].includes(b.op))
      fail(!member.suspended, "Posting is suspended for this profile.");
    switch (b.op) {
      case "signal": {
        checkSide(b.section, now);
        fail([0, 1, 2].includes(b.state), "Choose a valid status.");
        db.signals = (db.signals || [])
          .filter(
            (x) =>
              now - x.at < day && !(x.section === b.section && x.author === me),
          )
          .slice(0, 499);
        db.signals.unshift({
          at: now,
          author: me,
          section: b.section,
          state: b.state,
        });
        break;
      }
      case "ask": {
        checkSide(b.section, now);
        const etaMin = b.etaMin ?? 30;
        fail([15, 30, 60].includes(etaMin), "Choose an arrival time.");
        fail(
          db.asks.filter((x) => x.author === me && now - x.at < 60 * minute)
            .length < 8,
          "Limit of eight requests per hour.",
        );
        fail(
          !db.asks.some(
            (x) => x.section === b.section && !x.reply && expiry(x) > now,
          ),
          "There is already an open request for this stretch of road.",
        );
        fail(
          db.asks.filter((x) => x.author === me && !x.reply && expiry(x) > now)
            .length < 4,
          "You have four open requests. Wait for replies before asking again.",
        );
        db.asks.unshift({
          id: randomUUID(),
          at: now,
          section: b.section,
          etaMin,
          author: me,
        });
        break;
      }
      case "answer": {
        fail(
          target &&
            db.asks.includes(target) &&
            !target.reply &&
            expiry(target) > now,
          "This request has expired or already has an answer.",
        );
        fail(target.author !== me, "Another driver must answer your request.");
        fail([0, 1, 2].includes(b.state), "Select an availability level.");
        checkSide(target.section, now);
        const crowd = b.crowd ?? "Normal";
        fail(
          ["Quiet", "Normal", "Busy"].includes(crowd),
          "Choose the traffic level.",
        );
        fail(
          !db.asks.some(
            (x) =>
              x.section === target.section &&
              x.reply?.author === me &&
              now - x.reply.at < 10 * minute,
          ),
          "Only one answer per stretch every 10 minutes.",
        );
        const checked =
          near(lookup(target.section), b.fix, now) &&
          Number.isFinite(b.captured) &&
          Math.abs(now - b.captured) <= 3 * minute;
        fail(checked, "Use a fresh photo and accurate GPS within 200 m.");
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
          crowd,
          verified: checked,
          fingerprint,
          flag: "none",
        };
        target.image = image;
        target.sharedPhoto = true;
        if (checked) {
          member.good++;
          member.points += 10;
          if (lookup(target.section)?.pilot) {
            member.pilotPoints =
              (member.week === week(now) ? member.pilotPoints : 0) + 10;
            member.week = week(now);
          }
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
            if (lookup(target.section)?.pilot && p.week === week(r.at))
              p.pilotPoints = Math.max(0, p.pilotPoints - 10);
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
          [b.section != null, b.i != null, b.city != null].filter(Boolean)
            .length === 1,
          "Select one garage, parking location or stretch of road.",
        );
        if (b.section != null)
          fail(
            typeof b.section === "string" && lookup(b.section)?.pilot,
            "Choose a road or mapped location.",
          );
        if (b.i != null)
          fail(isSite(b.i) && b.i < lotCount, "Choose an approved garage.");
        fail(categories.includes(b.category), "Pick a category.");
        const pub = b.i == null;
        const route = pub
          ? ["Wrong parking", "Safety"].includes(b.category)
            ? "Traffic Police"
            : "PMC"
          : "Garage owner";
        const image = b.image ? proof(b.image) : undefined;
        fail(
          image || !categories.slice(0, 3).includes(b.category),
          "A photo is required for this category.",
        );
        const text = note(b.note || "");
        fail(text, "Describe the problem.");
        const spot = citySpot(b.city);
        fail(
          db.issues.filter((x) =>
            [x, ...(x.others || [])].some(
              (r) => r.author === me && now - r.at < 10 * minute,
            ),
          ).length < 8,
          "Wait before submitting more reports.",
        );
        const existing =
          pub &&
          db.issues.find(
            (x) =>
              x.stage !== 3 &&
              x.category === b.category &&
              (spot ? x.spot?.id === spot.id : x.section === b.section),
          );
        if (existing) {
          if (!mine(existing, me)) {
            const others = (existing.others ??= []);
            fail(
              others.length < 100,
              "This case has enough reports. Check its status later.",
            );
            others.push({ author: me, account, at: now, note: text });
            existing.updated = now;
            if (image) {
              existing.image = image;
              existing.sharedPhoto = true;
              existing.imageAt = now;
            }
          }
          break;
        }
        db.issues.unshift({
          author: me,
          id: randomUUID(),
          at: now,
          updated: now,
          category: b.category,
          route,
          note: text,
          i: pub ? null : b.i,
          lotId: pub ? null : b.i,
          section: b.section ?? null,
          spot,
          account,
          floor: pub ? "" : note(b.floor || "").slice(0, 25),
          bay: pub ? "" : note(b.bay || "").slice(0, 25),
          charger: b.category === "Broken charger" ? note(b.charger || "") : "",
          stage: 0,
          image,
          sharedPhoto: pub,
          log: [],
          mail: pub
            ? {
                status: require("./mailer.cjs").configured()
                  ? "Queued"
                  : "Email off",
              }
            : undefined,
        });
        break;
      }
      case "update": {
        if (!target || !db.issues.includes(target) || !manages(target))
          denied("You cannot update this case.");
        fail(
          Number.isInteger(b.stage) && b.stage >= 0 && b.stage < stages.length,
          "Select a valid status.",
        );
        fail(
          target.updated === b.updated,
          "The case changed. Refresh before editing.",
        );
        const remark = note(b.remark || "");
        fail(remark, "Add a remark for the driver.");
        fail(!closed(target), "Case closed.");
        if (!owner)
          fail(
            b.stage === target.stage || b.stage === target.stage + 1,
            "Choose the next status.",
          );
        if (b.image) {
          target.after = proof(b.image);
          target.afterAt = now;
        }
        log(target, b.stage, remark);
        break;
      }
      case "confirmFixed": {
        fail(
          account && target && db.issues.includes(target),
          "Sign in to confirm a case.",
        );
        fail(typeof b.fixed === "boolean", "Choose fixed or still broken.");
        if (isSite(target.i)) {
          fail(
            target.author === me && target.stage === 3 && !closed(target),
            "Only the reporter can respond within seven days.",
          );
          if (b.fixed) target.closedBy = "reporter";
          log(
            target,
            b.fixed ? 3 : 0,
            b.fixed
              ? "Reporter confirmed the repair"
              : "Reporter reopened this issue",
          );
        } else {
          fail(!mine(target, me), "Another person must confirm this report.");
          fail(
            near(point(target), b.fix, now),
            "Use fresh GPS within 200 m of the reported place.",
          );
          const votes = (target.votes ??= []);
          fail(
            votes.length < 100 && !votes.some((v) => v.author === me),
            "Only one vote per person per case.",
          );
          if (b.image) {
            fail(
              Number.isFinite(b.captured) &&
                Math.abs(now - b.captured) < 3 * minute,
              "Use a photo from the last three minutes.",
            );
            target.after = proof(b.image);
            target.afterAt = now;
          }
          votes.push({ author: me, fixed: b.fixed, at: now });
          if (!b.fixed) {
            delete target.closedBy;
            for (const v of votes) v.counted = false;
            log(target, 0, "Community member reported this is still broken.");
          } else if (
            votes.filter((v) => v.fixed && v.counted !== false).length >=
            threshold
          ) {
            target.closedBy = "community";
            log(target, 3, "Community confirmed the repair.");
          } else
            log(target, target.stage, "Community member confirmed the repair.");
        }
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
      (x, y) =>
        (y.reply?.at || y.updated || y.at) - (x.reply?.at || x.updated || x.at),
    )) {
      for (const key of ["after", "image"]) {
        if (!activePhoto(x, key) || x[key].length > budget) delete x[key];
        else budget -= x[key].length;
      }
    }
  }
  const reports = {};
  const asks = db.asks
    .filter(
      (x) =>
        expiry(x) > now ||
        canSee(x) ||
        (x.reply && now - x.reply.at < 5 * minute),
    )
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
        etaMin: x.etaMin,
        expires: expiry(x),
        proof: activePhoto(x) && (canSee(x) || shared(x)),
        reply: r && {
          at: r.at,
          mine: r.author === me,
          state: r.state,
          crowd: r.crowd,
          verified: r.verified,
          flag: r.flag,
          score: p.score,
          suspended: owner && p.suspended,
          active:
            r.verified &&
            !p.suspended &&
            ["none", "cleared"].includes(r.flag) &&
            now - r.at < 5 * minute * Math.min(1, p.score / 80),
        },
      };
    });
  const summary = (x) => ({
    id: x.id,
    at: x.at,
    updated: x.updated,
    category: x.category,
    spot: x.spot,
    section: x.section,
    route: x.route,
    stage: x.stage,
    reporters: 1 + (x.others?.length || 0),
    confirmations:
      x.votes?.filter((v) => v.fixed && v.counted !== false).length || 0,
    threshold,
    closedBy: closed(x) || null,
    proof: activePhoto(x) && (canSee(x) || shared(x)),
    after: activePhoto(x, "after"),
    delivery: x.mail?.status,
    sentAt: x.mail?.at,
  });
  const issues = db.issues.filter(canSee).map((x) => ({
    ...summary(x),
    mine: mine(x, me),
    i: x.i,
    lotId: x.i,
    charger: x.charger,
    floor: x.floor,
    bay: x.bay,
    note: manages(x)
      ? x.note
      : x.others?.find((r) => r.author === me)?.note || x.note,
    details: owner ? x.others?.map((r) => r.note) : undefined,
    log: x.log,
    canUpdate: manages(x) && !closed(x),
  }));
  const cases = account
    ? db.issues
        .filter(
          (x) =>
            point(x) &&
            !mine(x, me) &&
            !x.votes?.some((v) => v.author === me) &&
            (x.stage !== 3 || now - x.updated < 7 * day),
        )
        .slice(0, 100)
        .map(summary)
    : [];
  return {
    cases,
    mailEnabled: require("./mailer.cjs").configured(),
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
    leaderboard: account
      ? Object.entries(db.members)
          .filter(
            ([, m]) =>
              !m.suspended && m.week === week(now) && m.pilotPoints > 0,
          )
          .sort((a, b) => b[1].pilotPoints - a[1].pilotPoints)
          .slice(0, 5)
          .map(([id, m]) => ({
            alias:
              id === me
                ? "You"
                : "Scout " +
                  hash(id + "-" + week(now))
                    .slice(0, 5)
                    .toUpperCase(),
            points: m.pilotPoints,
          }))
      : [],
    reports,
  };
}
module.exports = { seed, run };
