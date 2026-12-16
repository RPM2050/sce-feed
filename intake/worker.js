// RPM public-site intake (LIVE). Rob approved Timber406 launch Dec 15 2026; inquiries go to RPM instead of only email.
// POST /intake {rec}  – store each requestId once (90 days), sanitised, contact + consent required, honeypot, 10/hour/IP.
// GET  /intake        – RPM only: Authorization: Bearer <key>; the worker keeps just the key's SHA-256 (INTAKE_TOKEN_SHA256).
// No payments, no email sending, no other routes.
const ORIGINS = ["https://timber406.com", "https://www.timber406.com", "https://timber406.pages.dev", "https://sce406.com", "https://www.sce406.com"];
const cors = req => { const o = req.headers.get("origin") || ""; return { "Access-Control-Allow-Origin": ORIGINS.includes(o) ? o : ORIGINS[0], "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "content-type, authorization", "Vary": "Origin" }; };
const sha = async s => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))).map(x => x.toString(16).padStart(2, "0")).join("");
export async function handle(req, env) {
  const u = new URL(req.url), C = cors(req), J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store", ...C } });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: C });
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
    return J({ ok: true, ref: clean.requestId });
  }
  if (req.method === "GET") {
    if (!env.INTAKE_TOKEN_SHA256) return J({ ok: false, reason: "not_configured" }, 503);
    const given = (req.headers.get("authorization") || "").replace(/^Bearer /, "");
    if (!given || await sha(given) !== env.INTAKE_TOKEN_SHA256) return J({ ok: false, reason: "unauthorized" }, 401);
    const out = []; for (const k of (await env.CK.list({ prefix: "req:" })).keys) { const v = await env.CK.get(k.name); if (v) out.push(JSON.parse(v)); }
    out.sort((a, c) => String(a.receivedAtServer).localeCompare(String(c.receivedAtServer)));
    return J({ env: env.ENV_NAME || "live", requests: out });
  }
  return J({ ok: false }, 405);
}
export default { fetch: handle };
