import "server-only";

/**
 * Transactional email through Resend (the same service Supabase sends sign-in
 * codes with). RESEND_API_KEY turns it on; SUPPORT_FROM_EMAIL is the sender (on a
 * domain verified in Resend) and RESEND_REPLY_TO the default reply address.
 * Without the key, callers get "unavailable" and fall back to sharing the link.
 */
export type EmailResult = "sent" | "unavailable" | "failed";

export async function sendEmail(message: { to: string; subject: string; html: string; text: string; replyTo?: string }): Promise<EmailResult> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return "unavailable";
  const from = process.env.SUPPORT_FROM_EMAIL || "Cartucopia <hello@cartucopiaapp.com>";
  const replyTo = message.replyTo || process.env.RESEND_REPLY_TO;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [message.to], subject: message.subject, html: message.html, text: message.text, ...(replyTo ? { reply_to: replyTo } : {}) }),
      signal: AbortSignal.timeout(8_000),
    });
    return response.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

/** One line, no control characters: safe for a subject or a plain-text body. */
const plain = (value: string) => value.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();

/** The household invite email, styled like the sign-in emails in supabase/templates. */
export function householdInviteEmail({ inviter, householdName, url, expiresAt }: {
  inviter: string;
  householdName: string;
  url: string;
  expiresAt: Date;
}) {
  const who = plain(inviter) || "Someone";
  const kitchen = plain(householdName) || "their kitchen";
  const expires = expiresAt.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
  const subject = `${who} invited you to ${kitchen} on Cartucopia`.slice(0, 160);
  const text = [
    `${who} invited you to join ${kitchen} on Cartucopia, a shared kitchen for meal plans, grocery lists and less food waste.`,
    "",
    `Join here: ${url}`,
    "",
    `The link works once and expires ${expires}. You'll sign in with your own email, so your account stays yours.`,
    "If you weren't expecting this, you can ignore it.",
  ].join("\n");
  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>${escapeHtml(subject)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&amp;family=Fraunces:opsz,wght@9..144,600;9..144,700&amp;display=swap" /></head>
<body style="margin:0;padding:0;background-color:#FFF8EE;font-family:'DM Sans',ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif;color:#1E2F4F;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background-color:#FFFDFA;border:1px solid #EADCC6;border-radius:24px;padding:32px;">
<tr><td style="padding-bottom:16px"><p style="margin:0;font-size:13px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#3E6778;"><span style="display:inline-block;width:10px;height:10px;border-radius:9999px;background-color:#E5C48A;"></span> <span style="display:inline-block;width:10px;height:10px;border-radius:9999px;background-color:#F08C5B;"></span> <span style="display:inline-block;width:10px;height:10px;border-radius:9999px;background-color:#D87163;margin-right:6px;"></span> Cartucopia</p></td></tr>
<tr><td style="padding-bottom:16px"><h1 style="margin:0;font-family:'Fraunces',Georgia,'Times New Roman',serif;font-size:28px;font-weight:700;line-height:1.25;color:#1E2F4F;">Come cook with ${escapeHtml(who)}</h1></td></tr>
<tr><td style="padding-bottom:24px"><p style="margin:0;font-size:16px;line-height:1.6;color:#1E2F4F;">${escapeHtml(who)} invited you to join <strong>${escapeHtml(kitchen)}</strong> on Cartucopia: one shared pantry, grocery list and dinner plan, with your own sign-in.</p></td></tr>
<tr><td align="center" style="padding-bottom:24px"><a href="${escapeHtml(url)}" style="display:inline-block;padding:16px 28px;background-color:#F08C5B;color:#1E2F4F;font-size:16px;font-weight:700;text-decoration:none;border-radius:9999px;">Join ${escapeHtml(kitchen)}</a></td></tr>
<tr><td style="padding-bottom:16px"><p style="margin:0;font-size:13px;line-height:1.6;color:#3E6778;">Button not working? Paste this into your browser:<br /><a href="${escapeHtml(url)}" style="color:#3E6778;word-break:break-all;">${escapeHtml(url)}</a></p></td></tr>
<tr><td style="border-top:1px solid #EADCC6;padding-top:16px"><p style="margin:0;font-size:12px;line-height:1.5;color:#3E6778;">This invite works once and expires ${escapeHtml(expires)}. If you weren&#8217;t expecting it, you can ignore this email.</p></td></tr>
</table>
<p style="margin:16px 0 0;font-size:12px;color:#3E6778;">&#169; 2026 Cartucopia</p>
</td></tr></table>
</body>
</html>`;
  return { subject, html, text };
}

/** Tells someone a friend request is waiting, styled like the household invite. */
export function friendRequestEmail({ from, username, url }: { from: string; username: string; url: string }) {
  const who = plain(from) || "Someone";
  const handle = plain(username);
  const subject = `${who} wants to be friends on Cartucopia`.slice(0, 160);
  const text = [
    `${who}${handle ? ` (@${handle})` : ""} sent you a friend request on Cartucopia.`,
    "",
    `See it on your Friends tab: ${url}`,
    "",
    "Friends share meal photos and recipes privately with each other. If you don't know them, you can decline or block them there.",
    "You can turn these emails off under Account → Friend requests.",
  ].join("\n");
  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>${escapeHtml(subject)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&amp;family=Fraunces:opsz,wght@9..144,600;9..144,700&amp;display=swap" /></head>
<body style="margin:0;padding:0;background-color:#FFF8EE;font-family:'DM Sans',ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif;color:#1E2F4F;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background-color:#FFFDFA;border:1px solid #EADCC6;border-radius:24px;padding:32px;">
<tr><td style="padding-bottom:16px"><p style="margin:0;font-size:13px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#3E6778;"><span style="display:inline-block;width:10px;height:10px;border-radius:9999px;background-color:#E5C48A;"></span> <span style="display:inline-block;width:10px;height:10px;border-radius:9999px;background-color:#F08C5B;"></span> <span style="display:inline-block;width:10px;height:10px;border-radius:9999px;background-color:#D87163;margin-right:6px;"></span> Cartucopia</p></td></tr>
<tr><td style="padding-bottom:16px"><h1 style="margin:0;font-family:'Fraunces',Georgia,'Times New Roman',serif;font-size:28px;font-weight:700;line-height:1.25;color:#1E2F4F;">${escapeHtml(who)} wants to be friends</h1></td></tr>
<tr><td style="padding-bottom:24px"><p style="margin:0;font-size:16px;line-height:1.6;color:#1E2F4F;"><strong>${escapeHtml(who)}</strong>${handle ? ` (@${escapeHtml(handle)})` : ""} sent you a friend request. Friends share meal photos and recipes privately with each other.</p></td></tr>
<tr><td align="center" style="padding-bottom:24px"><a href="${escapeHtml(url)}" style="display:inline-block;padding:16px 28px;background-color:#F08C5B;color:#1E2F4F;font-size:16px;font-weight:700;text-decoration:none;border-radius:9999px;">See the request</a></td></tr>
<tr><td style="border-top:1px solid #EADCC6;padding-top:16px"><p style="margin:0;font-size:12px;line-height:1.5;color:#3E6778;">Don&#8217;t know them? Decline or block them on your Friends tab. You can turn these emails off under Account &#8594; Friend requests.</p></td></tr>
</table>
<p style="margin:16px 0 0;font-size:12px;color:#3E6778;">&#169; 2027 Cartucopia</p>
</td></tr></table>
</body>
</html>`;
  return { subject, html, text };
}

/** A plain email to the support inbox about a friend report. Kept simple: it's read by the team, not by users. */
export function contentReportEmail({ reportId, kind, reporter, reported, reportedUserId, reason, snapshot }: {
  reportId: string;
  kind: string;
  reporter: string;
  reported: string;
  reportedUserId: string;
  reason: string;
  snapshot: string;
}) {
  const subject = `Report: ${plain(kind)} by ${plain(reported)}`.slice(0, 160);
  const lines = [
    `${plain(reporter)} reported a ${plain(kind)} from ${plain(reported)}.`,
    "",
    `Reason: ${reason.trim() || "(none given)"}`,
    "",
    "What it said when reported:",
    snapshot,
    "",
    `Report id: ${reportId}`,
    `Reported account id: ${reportedUserId}`,
    "",
    "The report is saved in the content_reports table. Set resolved_at once it's handled.",
  ];
  const text = lines.join("\n");
  const html = `<pre style="font:14px/1.5 ui-monospace,monospace;white-space:pre-wrap">${escapeHtml(text)}</pre>`;
  return { subject, html, text };
}
