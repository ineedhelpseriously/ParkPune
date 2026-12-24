const fs = require("node:fs");
function resolve(user, table) {
  if (!user) return { role: "guest", uid: null };
  const { uid, email } = user,
    row = Object.hasOwn(table, email) ? table[email] : null;
  if (row?.role === "admin") return { uid, role: "admin" };
  if (
    !["owner", "gate", "floor"].includes(row?.role) ||
    !Number.isInteger(row.lotId) ||
    row.lotId < 0
  )
    return { role: "driver", uid };
  return {
    uid,
    role: row.role,
    lotId: row.lotId,
    floors: Array.isArray(row.floors)
      ? row.floors.filter((i) => Number.isInteger(i) && i >= 0)
      : [],
  };
}
async function actorFor(req, local = false) {
  if (
    process.env.STUDIO_KEY?.trim() &&
    req.headers["x-studio"] === process.env.STUDIO_KEY.trim()
  )
    return { role: "admin", uid: "staff-admin" };
  let user;
  try {
    user = await require("./auth.cjs").identify(req);
  } catch {
    throw Object.assign(Error("Sign in again."), { status: 401 });
  }
  if (!user) return resolve(null);
  let table = JSON.parse(process.env.ROLE_SEED || "{}");
  if (local && fs.existsSync("roles.local.json"))
    table = JSON.parse(fs.readFileSync("roles.local.json"));
  if (!local && process.env.ROLE_STORE === "blob") {
    const item = await require("@vercel/blob").get("roles.json", {
      access: "private",
      useCache: false,
    });
    if (item) table = await new Response(item.stream).json();
  }
  const actor = resolve(user, table);
  if (actor.role === "owner" && req.headers["x-lot"] != null) {
    const i = Number(req.headers["x-lot"]);
    if (i !== actor.lotId) {
      const svc = require("./services.cjs");
      const lots = local ? svc.approvedLocal() : await svc.approvedCloud();
      if (!lots.some((l) => l.i === i && l.applicant === user.uid))
        throw Object.assign(Error("Lot access denied."), { status: 403 });
      actor.lotId = i;
    }
  }
  return actor;
}
module.exports = { actorFor, resolve };
