// SCE406 checkout Worker – SANDBOX ONLY (Rob Dec 14 07:47: Cloudflare steps 1–3). No DNS, no live payments.
// Secrets (set by the deploy workflow from GitHub secrets, never in code): SQUARE_TOKEN (sandbox), SQUARE_SIG_KEY.
// KV "CK": sold:<item> = ISO time once Square reports a payment.
const SQ = "https://connect.squareupsandbox.com/v2", VER = "2025-10-16";
const FEED = "https://sce406.com/feed.json", LINKS = "https://sce406.com/checkout.json";
const sq = (env, method, path, body) => fetch(SQ + path, { method, headers: { Authorization: "Bearer " + env.SQUARE_TOKEN,
  "Square-Version": VER, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }).then(r => r.json());
const j = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });
export async function verify(sigKey, url, body, sig) {
  if (!sig || !sigKey) return false;
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(sigKey), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(url + body));
  const b64 = btoa(String.fromCharCode(...new Uint8Array(mac)));
  if (b64.length !== sig.length) return false; let d = 0; for (let i = 0; i < b64.length; i++) d |= b64.charCodeAt(i) ^ sig.charCodeAt(i); return d === 0;
}
async function links(env) { const r = await fetch(LINKS + "?t=" + Date.now(), { cf: { cacheTtl: 0 } }); return r.ok ? r.json() : { items: {} }; }
async function feed() { const r = await fetch(FEED + "?t=" + Date.now(), { cf: { cacheTtl: 0 } }); return r.ok ? r.json() : { inventory: [] }; }
export async function handle(req, env) {
  const u = new URL(req.url);
  // Buy: checks stock right before sending the buyer to Square – sold (KV), not in stock (RPM feed) or price mismatch → no link
  const m = u.pathname.match(/^\/buy\/([0-9]{2}-[0-9]{3})$/);
  if (m && req.method === "GET") {
    const it = m[1]; if (await env.CK.get("sold:" + it)) return j({ ok: false, reason: "sold" }, 409);
    const [L, F] = await Promise.all([links(env), feed()]); const rec = (L.items || {})[it]; const inv = (F.inventory || []).find(i => i.item === it);
    if (!rec || !rec.url || rec.sold || !inv || inv.availability !== "in_stock" || inv.price !== rec.price) return j({ ok: false, reason: "not available" }, 409);
    return Response.redirect(rec.url, 302);
  }
  // Square webhook: signature checked; a payment on a link's order → item sold in KV, link deleted at Square
  if (u.pathname === "/square/webhook" && req.method === "POST") {
    const body = await req.text();
    if (!(await verify(env.SQUARE_SIG_KEY, env.WEBHOOK_URL || u.href, body, req.headers.get("x-square-hmacsha256-signature")))) return j({ ok: false }, 401);
    const ev = JSON.parse(body); const obj = ev.data && ev.data.object || {};
    const pay = obj.payment, ord = obj.order_updated || obj.order;
    const orderId = (pay && (pay.status === "COMPLETED" || pay.status === "APPROVED") && pay.order_id) || (ord && ord.order_id);
    if (!orderId) return j({ ok: true, ignored: ev.type });
    if (await env.CK.get("seen:" + ev.event_id)) return j({ ok: true, duplicate: true });   // Square retries – handle once
    const L = await links(env); const hit = Object.entries(L.items || {}).find(([, r]) => r.order_id === orderId);
    if (!hit) return j({ ok: true, unknown_order: true });
    const [it, rec] = hit;
    if (!pay) { const o = (await sq(env, "GET", "/orders/" + orderId)).order || {}; if (!(o.tenders || []).length && o.state !== "COMPLETED") return j({ ok: true, unpaid: true }); }
    await env.CK.put("sold:" + it, new Date().toISOString());
    await env.CK.put("seen:" + ev.event_id, "1", { expirationTtl: 7 * 86400 });
    if (rec.id) await sq(env, "DELETE", "/online-checkout/payment-links/" + rec.id);
    return j({ ok: true, sold: it });
  }
  if (u.pathname === "/status") { const out = {}; for (const k of (await env.CK.list({ prefix: "sold:" })).keys) out[k.name.slice(5)] = await env.CK.get(k.name); return j({ env: "sandbox", sold: out }); }
  return j({ ok: false }, 404);
}
export default { fetch: (req, env) => handle(req, env).catch(e => j({ ok: false, error: "server" }, 500)) };
