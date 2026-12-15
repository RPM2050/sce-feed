// SCE406 checkout Worker – SANDBOX ONLY (Rob Dec 14 07:47: Cloudflare steps 1–3). No DNS, no live payments.
// Secrets (set by the deploy workflow from GitHub secrets, never in code): SQUARE_TOKEN (sandbox), SQUARE_SIG_KEY.
// KV "CK": sold:<item> = ISO time once Square reports a payment.
const SQ = "https://connect.squareupsandbox.com/v2", VER = "2025-10-16";
const SITE = "https://sce406.com", FEED = SITE + "/feed.json", LINKS = SITE + "/checkout.json";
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
// A missing file can come back as the site's HTML page with status 200 (found Dec 15): parse safely, never crash.
const safeJson = async (url, empty) => { try { const r = await fetch(url + "?t=" + Date.now(), { cf: { cacheTtl: 0 } }); if (!r.ok) return empty; const t = await r.text(); return t.trim().startsWith("{") ? JSON.parse(t) : empty; } catch (e) { return empty; } };
async function links(env) { return safeJson(LINKS, { items: {} }); }
async function feed() { return safeJson(FEED, { inventory: [] }); }
// Same rules as order.js, but only APPROVED rates ever produce a charge (freight.json approved:true, set by Rob).
async function freightQuote(F, items, zip, mode) {
  if (!/^[0-9]{5}$/.test(String(zip || "")) || (mode !== "local" && mode !== "commercial")) return { ok: false };
  const [FR, Z3] = await Promise.all([safeJson(SITE + "/freight.json", null), safeJson(SITE + "/zip3.json", null)]);
  const O = FR && FR[mode]; if (!O || !O.approved || !Z3) return { ok: false };                                 // only Rob-approved rates are ever charged
  const cats = items.map(it => (F.inventory || []).find(i => i.item === it)).map(i => i && i.freightClass);
  const cls = cats[0]; if (!cls || cats.some(c => c !== cls) || !O.rates || !O.rates[cls]) return { ok: false };   // RPM tags each item's freight class
  const p = Z3[String(zip).slice(0, 3)]; if (!p) return { ok: false };
  const R = 3958.8, r = x => x * Math.PI / 180, a = FR.origin, dl = r(p[0] - a.lat), dn = r(p[1] - a.lon);
  const h = Math.sin(dl / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(p[0])) * Math.sin(dn / 2) ** 2, mi = Math.round(2 * R * Math.asin(Math.sqrt(h)) * FR.roadFactor);
  if (mi > (O.maxMiles || 0)) return { ok: false };
  const c = O.rates[cls]; const amt = Math.max(c.min, c.base + c.perMile * mi) * (1 + (items.length - 1) * ((O.perUnit || {})[cls] || 1));
  return { ok: true, amount: Math.ceil(amt / FR.rounding) * FR.rounding, miles: mi };
}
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
    const ordRec = await env.CK.get("ord:" + orderId);
    if (ordRec) { const o = JSON.parse(ordRec);
      if (!pay) { const q = (await sq(env, "GET", "/orders/" + orderId)).order || {}; if (!(q.tenders || []).length && q.state !== "COMPLETED") return j({ ok: true, unpaid: true }); }
      const at = new Date().toISOString(); for (const it of o.items) await env.CK.put("sold:" + it, at);
      await env.CK.put("seen:" + ev.event_id, "1", { expirationTtl: 7 * 86400 });
      if (o.link) await sq(env, "DELETE", "/online-checkout/payment-links/" + o.link);
      return j({ ok: true, sold: o.items, ref: o.ref }); }
    const L = await links(env); const hit = Object.entries(L.items || {}).find(([, r]) => r.order_id === orderId);
    if (!hit) return j({ ok: true, unknown_order: true });
    const [it, rec] = hit;
    if (!pay) { const o = (await sq(env, "GET", "/orders/" + orderId)).order || {}; if (!(o.tenders || []).length && o.state !== "COMPLETED") return j({ ok: true, unpaid: true }); }
    await env.CK.put("sold:" + it, new Date().toISOString());
    await env.CK.put("seen:" + ev.event_id, "1", { expirationTtl: 7 * 86400 });
    if (rec.id) await sq(env, "DELETE", "/online-checkout/payment-links/" + rec.id);
    return j({ ok: true, sold: it });
  }
  // Order checkout (Rob Dec 15 12:19): quantity + pickup/delivery in ONE Square payment link. The server never trusts the page:
  // it re-reads RPM stock (feed), the website price (webPrice, else price), sold flags and the APPROVED freight rules, then builds the order.
  const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, GET, OPTIONS", "access-control-allow-headers": "content-type", "access-control-max-age": "86400" };
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (u.pathname === "/checkout" && req.method === "POST") {
    const j = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store", ...CORS } });
    const cors = { "access-control-allow-origin": "*" };
    let b; try { b = await req.json(); } catch (e) { return j({ ok: false, reason: "bad request" }, 400); }
    const items = Array.isArray(b.items) ? [...new Set(b.items.map(String))] : [];
    if (!/^[OS]-[0-9A-Z]{4,8}$/.test(b.ref || "") || !items.length || items.length > 20 || !items.every(x => /^[0-9]{2}-[0-9]{3}$/.test(x))) return j({ ok: false, reason: "bad request" }, 400);
    const prior = await env.CK.get("ref:" + b.ref); if (prior) return j(JSON.parse(prior));                      // same reference → same link, never two orders
    const [F, L] = await Promise.all([feed(), links(env)]); const lines = [];
    for (const it of items) {
      if (await env.CK.get("sold:" + it) || (L.items || {})[it]?.sold) return j({ ok: false, reason: "sold", item: it }, 409);
      const inv = (F.inventory || []).find(i => i.item === it);
      if (!inv || inv.availability !== "in_stock") return j({ ok: false, reason: "not available", item: it }, 409);
      const price = typeof inv.webPrice === "number" ? inv.webPrice : inv.price;
      if (typeof price !== "number" || price <= 0) return j({ ok: false, reason: "no price", item: it }, 409);
      lines.push({ name: (inv.title || "Item " + it).slice(0, 120) + " (" + it + ")", quantity: "1", base_price_money: { amount: Math.round(price * 100), currency: "USD" } });
    }
    if (b.fulfillment === "local" || b.fulfillment === "commercial") {
      const fr = await freightQuote(F, items, b.zip, b.fulfillment);
      if (!fr.ok) return j({ ok: false, reason: "freight_quote_required" }, 409);                                // rates not approved / ZIP unknown → Rob quotes
      lines.push({ name: (b.fulfillment === "local" ? "SCE406 local delivery to " : "Freight to ") + b.zip, quantity: "1", base_price_money: { amount: Math.round(fr.amount * 100), currency: "USD" } });
    } else if (b.fulfillment !== "pickup") return j({ ok: false, reason: "bad request" }, 400);
    const loc = env.SQUARE_LOCATION || ((await sq(env, "GET", "/locations")).locations || []).find(l => l.status === "ACTIVE")?.id;
    const r = await sq(env, "POST", "/online-checkout/payment-links", { idempotency_key: b.ref,
      order: { location_id: loc, reference_id: b.ref, line_items: lines, metadata: Object.fromEntries(Object.entries({ items: items.join(" "), fulfillment: b.fulfillment, zip: String(b.zip || "") }).filter(([, v]) => v)) },
      checkout_options: { ask_for_shipping_address: b.fulfillment !== "pickup" } });
    const pl = r.payment_link; if (!pl || !pl.url) return j({ ok: false, reason: "square", detail: ((r.errors || [])[0] || {}).detail || "", field: ((r.errors || [])[0] || {}).field || "", loc: !!loc }, 502);
    const out = { ok: true, url: pl.url, ref: b.ref };
    await env.CK.put("ord:" + pl.order_id, JSON.stringify({ items, ref: b.ref, link: pl.id }), { expirationTtl: 30 * 86400 });
    await env.CK.put("ref:" + b.ref, JSON.stringify(out), { expirationTtl: 30 * 86400 });
    return new Response(JSON.stringify(out), { headers: { "content-type": "application/json", "cache-control": "no-store", ...cors } });
  }
  if (u.pathname === "/status") { const j = (o) => new Response(JSON.stringify(o), { headers: { "content-type": "application/json", "cache-control": "no-store", ...CORS } }); const out = {}; for (const k of (await env.CK.list({ prefix: "sold:" })).keys) out[k.name.slice(5)] = await env.CK.get(k.name); return j({ env: "sandbox", sold: out }); }
  return j({ ok: false }, 404);
}
export default { fetch: (req, env) => handle(req, env).catch(e => new Response(JSON.stringify({ ok: false, error: "server", detail: String(e && e.message || e).slice(0, 200) }), { status: 500, headers: { "content-type": "application/json", "access-control-allow-origin": "*" } })) };   // sandbox: short error detail for debugging
