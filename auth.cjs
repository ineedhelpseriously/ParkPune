const keyURL = new URL(
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
);
let keys;

// Return only the public web app fields, never the original environment value.
function webConfig() {
  try {
    const { projectId, authDomain, appId, apiKey } = JSON.parse(
      process.env.FIREBASE_WEB_CONFIG || "null",
    );
    if (
      [projectId, authDomain, appId, apiKey].every(
        (v) => typeof v === "string" && v && !/\s/.test(v),
      ) &&
      /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId) &&
      /^[a-z0-9.-]+$/i.test(authDomain)
    )
      return { projectId, authDomain, appId, apiKey };
  } catch {}
  return null;
}

// No header means guest mode. Never accept a supplied UID or silently downgrade
// a malformed or expired credential to the device identity.
async function identify(req) {
  const header = req.headers.authorization;
  if (header === undefined) return null;
  const config = webConfig();
  if (!config) throw Error("Google sign-in is unavailable on this server.");
  try {
    const match =
      typeof header === "string" &&
      header.length <= 8192 &&
      /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i.exec(header);
    if (!match) throw Error();
    const { createRemoteJWKSet, jwtVerify } = await import("jose");
    keys ??= createRemoteJWKSet(keyURL, { timeoutDuration: 5000 });
    const { payload, protectedHeader } = await jwtVerify(match[1], keys, {
      algorithms: ["RS256"],
      issuer: "https://securetoken.google.com/" + config.projectId,
      audience: config.projectId,
      requiredClaims: ["exp", "iat", "auth_time", "sub"],
    });
    const now = Math.floor(Date.now() / 1000);
    if (
      !protectedHeader.kid ||
      payload.aud !== config.projectId ||
      !Number.isSafeInteger(payload.iat) ||
      payload.iat > now ||
      !Number.isSafeInteger(payload.auth_time) ||
      payload.auth_time > now ||
      typeof payload.sub !== "string" ||
      !payload.sub ||
      payload.sub.length > 128 ||
      payload.firebase?.sign_in_provider !== "google.com" ||
      payload.firebase?.tenant ||
      payload.email_verified !== true
    )
      throw Error();
    if (typeof payload.email !== "string" || !payload.email.includes("@"))
      throw Error();
    return { uid: payload.sub, email: payload.email.trim().toLowerCase() };
  } catch {
    throw Error("Unable to verify Google sign-in. Sign in again and retry.");
  }
}

module.exports = { webConfig, identify };
