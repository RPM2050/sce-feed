// RPM public-site intake (LIVE). Rob approved Timber406 launch Dec 15 2026; inquiries go to RPM instead of only email.
// POST /intake {rec}  – store each requestId once (90 days), sanitised, contact + consent required, honeypot, 10/hour/IP.
// GET  /intake[?since=ISO] – read-only: Authorization: Bearer <key>; the worker keeps only SHA-256 hashes: INTAKE_TOKEN_SHA256 (RPM)
//                        and SYNC_TOKEN_SHA256 (the intake-Sheet sync script in Rob's Google account; key generated there, never leaves it).
// No payments, no email sending, no other routes.
import { garage } from "./garage.js";   // My SCE406 Garage – source of truth: sce-feed/cloudflare/garage.js (copied; test checks they match)
const ORIGINS = ["https://timber406.com", "https://www.timber406.com", "https://timber406.pages.dev", "https://sce406.com", "https://www.sce406.com", "https://sce406-preview.pages.dev"];   // preview = Rob's owner test of My Garage
const cors = req => { const o = req.headers.get("origin") || ""; return { "Access-Control-Allow-Origin": ORIGINS.includes(o) ? o : ORIGINS[0], "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "content-type, authorization", "Vary": "Origin" }; };
const sha = async s => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))).map(x => x.toString(16).padStart(2, "0")).join("");
// Email heads-up to Rob's verified inbox via Cloudflare Email Routing (free). Plain text, no attachments; reply goes to the customer if they gave an email.
export const siteOf = r => { const t = (r.source || "") + " " + (r.origin || "");
  return /passport|garage/i.test(t) ? "SCE406 Passport" : /sce406/i.test(t) ? "SCE406" : /trading/i.test(t) ? "406 Trading" : /timber/i.test(t) ? "Timber406" : "Website"; };
// Rob Dec 18 07:26: owner heads-up subject starts "TEST – " ONLY when the server-recorded browser origin is the SCE406 test site.
// Client fields (requestId, source, kind) never decide it. Real customer subjects are unchanged.
export const TEST_ORIGINS = ["https://sce406-preview.pages.dev"];
export const isTestOrigin = r => TEST_ORIGINS.includes(String(r.origin || ""));
export const subjectOf = r => ((isTestOrigin(r) ? "TEST – " : "") + "New " + siteOf(r) + " " + (r.kind || "request") + " " + r.requestId + " – " + r.customerName).replace(/[\r\n]+/g, " ").slice(0, 150);
export async function notify(env, r) {
  const { EmailMessage } = await import("cloudflare:email");
  const from = env.MAIL_FROM || "inquiries@timber406.com", to = env.MAIL_TO || "rob@rpm2050.com";
  const site = siteOf(r);
  const subj = subjectOf(r);
  const body = [site + " " + (r.kind || "request") + " – reference " + r.requestId, "", "Name: " + r.customerName, "Contact: " + r.customerContact,
    r.productName ? "About: " + r.productName : "", r.total ? "Total: $" + r.total : "", r.notes ? r.notes : "", "", "It's also in RPM (website requests) within about 10 minutes. Reply to the customer directly – this message was sent by your website."].filter(x => x !== "").join("\r\n");
  const replyTo = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.customerContact || "") ? "Reply-To: " + r.customerContact + "\r\n" : "";
  const raw = "From: " + site + " website <" + from + ">\r\nTo: <" + to + ">\r\n" + replyTo + "Subject: " + subj + "\r\nMessage-ID: <" + r.requestId + "." + Date.now() + "@timber406.com>\r\nDate: " + new Date().toUTCString() + "\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n" + body + "\r\n";
  await env.MAIL.send(new EmailMessage(from, to, raw));
}
export async function handle(req, env) {
  const u = new URL(req.url), C = cors(req), J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store", ...C } });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: C });
  if (u.pathname.startsWith("/garage/") || u.pathname === "/admin/passport") return garage(req, env, u, C);
  if (u.pathname !== "/intake") return J({ ok: false }, 404);
  if (req.method === "POST") {
    let b; try { b = await req.json(); } catch (e) { return J({ ok: false, reason: "bad request" }, 400); }
    const r = b && b.rec;
    if (!r || !/^[ROSTA]-[0-9A-Z]{4,10}$/.test(String(r.requestId || "")) || b.website) return J({ ok: false, reason: "bad request" }, 400);
    const clean = {}; for (const [k, v] of Object.entries(r).slice(0, 40)) if (/^[a-zA-Z]{1,30}$/.test(k)) clean[k] = typeof v === "number" ? v : String(v == null ? "" : v).slice(0, ["lines", "notes", "replyDraft"].includes(k) ? 3000 : 400);
    if (!clean.customerName || !clean.customerContact || clean.consent !== "yes") return J({ ok: false, reason: "contact required" }, 400);
    const ip = req.headers.get("cf-connecting-ip") || "x", rk = "rl:" + ip + ":" + new Date().toISOString().slice(0, 13);
    const n = Number(await env.CK.get(rk) || 0); if (n >= 10) return J({ ok: false, reason: "slow down" }, 429);
    await env.CK.put(rk, String(n + 1), { expirationTtl: 3700 });
    if (await env.CK.get("req:" + clean.requestId)) return J({ ok: true, duplicate: true, ref: clean.requestId });
    clean.env = env.ENV_NAME || "live"; clean.receivedAtServer = new Date().toISOString(); clean.status = "new"; clean.origin = req.headers.get("origin") || "";
    await env.CK.put("req:" + clean.requestId, JSON.stringify(clean), { expirationTtl: 90 * 86400 });
    if (env.MAIL) { try { await notify(env, clean); clean.notified = "sent " + new Date().toISOString(); } catch (e) { clean.notified = "failed"; await env.CK.put("mailerr:" + clean.requestId, String(e).slice(0, 300), { expirationTtl: 30 * 86400 }); } }   // heads-up to Rob; RPM stays the record
    else clean.notified = "off";
    await env.CK.put("req:" + clean.requestId, JSON.stringify(clean), { expirationTtl: 90 * 86400 });   // keep the heads-up result on the record (shows in RPM via the Sheet)
    return J({ ok: true, ref: clean.requestId });
  }
  if (req.method === "GET") {
    const hashes = [env.INTAKE_TOKEN_SHA256, env.SYNC_TOKEN_SHA256].filter(Boolean);
    if (!hashes.length) return J({ ok: false, reason: "not_configured" }, 503);
    const given = (req.headers.get("authorization") || "").replace(/^Bearer /, "");
    if (!given || !hashes.includes(await sha(given))) return J({ ok: false, reason: "unauthorized" }, 401);
    const since = u.searchParams.get("since") || "";
    const out = []; let cur;
    do { const L = await env.CK.list({ prefix: "req:", cursor: cur }); for (const k of L.keys) { const v = await env.CK.get(k.name); if (v) out.push(JSON.parse(v)); } cur = L.list_complete ? null : L.cursor; } while (cur);
    const sel = since ? out.filter(r => String(r.receivedAtServer || r.receivedAt || "") > since) : out;
    sel.sort((a, c) => String(a.receivedAtServer).localeCompare(String(c.receivedAtServer)));
    const mailErrors = {}; for (const k of (await env.CK.list({ prefix: "mailerr:" })).keys) mailErrors[k.name.slice(8)] = await env.CK.get(k.name);
    return J({ env: env.ENV_NAME || "live", requests: sel, mailErrors });
  }
  return J({ ok: false }, 405);
}
export default { fetch: handle };
