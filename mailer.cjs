// Outbound messages are disabled until the operator supplies a TEST recipient.
// Resend https://resend.com/docs/api-reference/emails/send-email
function configured() {
  const { MAIL_API_KEY, MAIL_FROM, PMC_EMAIL_TO } = process.env;
  return Boolean(MAIL_API_KEY && MAIL_FROM && PMC_EMAIL_TO?.trim());
}
async function deliver(db, result, send = fetch) {
  if (!configured()) return false;
  const now = Date.now();
  // Limit work to one case per mutation. Never resend old demo submissions.
  const item = db.issues.find(
    (x) =>
      x.mail?.status === "Queued" &&
      x.stage !== 3 &&
      now - x.at < 86400000 &&
      (!x.mail.retryAt || now >= x.mail.retryAt) &&
      (x.mail.attempts || 0) < 4,
  );
  if (!item) return false;
  const spot = item.spot || require("./rules.js").lookup(item.section);
  if (!spot) return false;
  const { name, lat, lng } = spot;
  const stats = result.hotspots.find(
    (x) =>
      x.category === item.category &&
      (item.section ? x.section === item.section : x.city === spot.id),
  );
  const { MAIL_API_KEY, MAIL_FROM, PMC_EMAIL_TO } = process.env;
  const body = {
    from: MAIL_FROM,
    to: PMC_EMAIL_TO.split(",")
      .map((x) => x.trim())
      .filter(Boolean),
    subject:
      "Parking issue at " + name + " (" + item.category + ") - case " + item.id,
    text: [
      "ParkPune pilot · " + item.route,
      name,
      lat + ", " + lng,
      "https://maps.google.com/?q=" + lat + "," + lng,
      item.category,
      item.note,
      "Distinct reporters: " + (stats?.count ?? 1),
      "Priority: " + (stats?.score ?? "Unknown"),
      new Date(item.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) +
        " IST",
    ].join("\n"),
    attachments: item.image
      ? [{ content: item.image.split(",")[1], filename: "parking.jpg" }]
      : undefined,
  };
  // Retry transient errors with the same idempotency key. Subsequent mutations
  // retry a queued case, without a cron job or background polling.
  for (let n = 0; n < 2; n++) {
    try {
      const response = await send("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "parking/" + item.id,
          Authorization: "Bearer " + MAIL_API_KEY,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(3000),
      });
      if (response.ok) {
        const { id } = await response.json();
        if (id) {
          item.mail = {
            status: "Sent to team inbox",
            at: Date.now(),
            messageId: id,
          };
          const visible = result.issues.find((x) => x.id === item.id);
          if (visible) {
            visible.delivery = item.mail.status;
            visible.sentAt = item.mail.at;
          }
          return { id: item.id, mail: item.mail };
        }
      }
      if (response.status < 500) break;
    } catch {}
  }
  item.mail.attempts = (item.mail.attempts || 0) + 1;
  item.mail.retryAt = now + 60000 * 2 ** item.mail.attempts;
  return { id: item.id, mail: item.mail };
}
module.exports = { deliver, configured };
