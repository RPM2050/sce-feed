// SCE406 checkout Worker – SANDBOX ONLY (Rob Dec 14 07:47: Cloudflare steps 1–3). No DNS, no live payments.
// Secrets (set by the deploy workflow from GitHub secrets, never in code): SQUARE_TOKEN (sandbox), SQUARE_SIG_KEY.
// KV "CK": sold:<item> = ISO time once Square reports a payment.
import { garage } from "./garage.js";
import { authRoutes } from "./auth.js";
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
// Local delivery (Rob Dec 15): $75 + $3 per one-way road mile from Florence, ≤100 road miles, one fee per delivery.
// Road miles come from the customer's street address: OpenRouteService when ORS_KEY is set (production), else – sandbox only –
// the public Nominatim + OSRM demo services (low volume, not for production). If routing fails the order goes to Rob for a quote.
export function localFee(L, miles) { const m = Math.ceil(miles); return m <= (L.freeMiles || 0) ? 0 : L.base + L.perMile * Math.max(0, m - (L.includedMiles || 0)); }   // $75 covers the first 30 road miles, +$3/mi after
export async function roadMiles(env, address, zip) {
  const q = (String(address || "").trim() + ", " + zip + ", USA").slice(0, 200), UA = { "User-Agent": "SCE406-checkout/1.0 (sce406.com)" };
  const O = [-114.0945, 46.631];   // Florence, MT (lon, lat)
  try {
    if (env.ORS_KEY) {
      const g = await (await fetch("https://api.openrouteservice.org/geocode/search?boundary.country=US&size=1&api_key=" + env.ORS_KEY + "&text=" + encodeURIComponent(q))).json();
      const c = g.features && g.features[0] && g.features[0].geometry.coordinates; if (!c) return { ok: false, reason: "address" };
      const r = await (await fetch("https://api.openrouteservice.org/v2/directions/driving-car?api_key=" + env.ORS_KEY + "&start=" + O.join(",") + "&end=" + c.join(","))).json();
      const m = r.features && r.features[0] && r.features[0].properties.summary.distance; if (!m) return { ok: false, reason: "route" };
      return { ok: true, miles: Math.round(m / 160.934) / 10, provider: "openrouteservice", point: c };
    }
    if (!env.ALLOW_DEMO_ROUTING) return { ok: false, reason: "not_configured" };
    const g = await (await fetch("https://nominatim.openstreetmap.org/search?format=json&countrycodes=us&limit=1&q=" + encodeURIComponent(q), { headers: UA })).json();
    if (!g[0]) return { ok: false, reason: "address" };
    const c = [Number(g[0].lon), Number(g[0].lat)];
    const r = await (await fetch("https://router.project-osrm.org/route/v1/driving/" + O.join(",") + ";" + c.join(",") + "?overview=false", { headers: UA })).json();
    const m = r.routes && r.routes[0] && r.routes[0].distance; if (!m) return { ok: false, reason: "route" };
    return { ok: true, miles: Math.round(m / 160.934) / 10, provider: "osrm-demo", point: c };
  } catch (e) { return { ok: false, reason: "routing_error" }; }
}
async function freightQuote(F, items, zip, mode, env, b) {
  if (mode === "local") {
    const FR = await safeJson(((env && env.RULES_URL) || SITE) + "/freight.json", null), L = FR && FR.local; if (!L || !L.approved || L.pricing !== "perMile") return { ok: false };
    if (b && b.forPayment && !L.payOnline) return { ok: false, reason: "delivery_by_request" };   // Rob Dec 15: pickup-only online payment at launch
    for (const it of items) { const inv = (F.inventory || []).find(i => i.item === it); if (inv && FR.byCategory && FR.byCategory[inv.category] === null) return { ok: false, reason: "pickup_only" }; }
    const ov = b && b.ref && await env.CK.get("ovr:" + b.ref); if (ov) { const o = JSON.parse(ov); return { ok: true, amount: o.amount, miles: o.miles ?? null, override: o }; }
    if (!b || !b.address || !/^[0-9]{5}$/.test(String(zip || ""))) return { ok: false, reason: "address_required" };
    const rm = await roadMiles(env, b.address, zip); if (!rm.ok) return { ok: false, reason: rm.reason };
    if (rm.miles > L.maxMiles) return { ok: false, reason: "outside", miles: rm.miles };
    return { ok: true, amount: localFee(L, rm.miles), miles: rm.miles, billedMiles: Math.ceil(rm.miles), provider: rm.provider };
  }
  if (!/^[0-9]{5}$/.test(String(zip || "")) || (mode !== "local" && mode !== "commercial")) return { ok: false };
  const [FR, Z3] = await Promise.all([safeJson(((env && env.RULES_URL) || SITE) + "/freight.json", null), safeJson(SITE + "/zip3.json", null)]);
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
// Real-time carrier quote (uShip LTL Direct). Dimensions/weights come from RPM per item (shipWeightLbs, shipDims "LxWxH" inches),
// else freight.json shipDefaults per category (flagged estimated). The customer sees it as an ESTIMATE; checkout re-quotes server-side.
export async function carrierQuote(env, F, b) {
  if (!env.USHIP_KEY) return { ok: false, reason: "not_configured" };
  if (!/^[0-9]{5}$/.test(String(b.zip || ""))) return { ok: false, reason: "zip" };
  const FR = await safeJson(((env && env.RULES_URL) || SITE) + "/freight.json", null); if (!FR) return { ok: false, reason: "rules" };
  const items = (b.items || []).map(String).slice(0, 20); if (!items.length) return { ok: false, reason: "items" };
  const units = []; let estimatedDims = false;
  for (const it of items) { const inv = (F.inventory || []).find(i => i.item === it); if (!inv) return { ok: false, reason: "not available", item: it };
    let w = inv.shipWeightLbs, d = inv.shipDims; const def = (FR.shipDefaults || {})[inv.category || ""] || (FR.shipDefaults || {})[b.category || ""] || null;
    if (!w || !d) { if (!def) return { ok: false, reason: "no_ship_specs", item: it }; w = w || def.weightLbs; d = d || def.dims; estimatedDims = true; }
    const [L, W, H] = String(d).split(/x/i).map(Number); units.push({ w, L, W, H, desc: (inv.title || it).slice(0, 60) }); }
  const API = env.USHIP_API || "https://api.ushipsandbox.com", hdr = { Authorization: "Bearer " + env.USHIP_KEY, "Content-Type": "application/json" };
  const day = d => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
  const body = { route: { items: [
      { routePointType: "Pickup", address: { postalCode: "59833", country: "US", type: "Business" }, timeFrame: { earliestArrival: day(2), latestArrival: day(7), timeFrameType: "BetweenDates" } },
      { routePointType: "Delivery", address: { postalCode: String(b.zip), country: "US", type: /resid/i.test(b.locationType || "") ? "Residence" : "Business" },
        accessorials: [b.liftgate ? "LiftgateRequired" : null, /resid/i.test(b.locationType || "") ? "ResidentialDelivery" : null].filter(Boolean) } ] },
    items: units.map(x => ({ unitCount: 1, handlingUnit: "Pallets48x40Inches", description: x.desc, weightInGrams: Math.round(x.w * 453.592),
      lengthInMeters: +(x.L * 0.0254).toFixed(3), widthInMeters: +(x.W * 0.0254).toFixed(3), heightInMeters: +(x.H * 0.0254).toFixed(3), stackable: false, hazardous: false })) };
  const cr = await fetch(API + "/v2/raterequests", { method: "POST", headers: hdr, body: JSON.stringify(body) });
  if (cr.status !== 201 && cr.status !== 200) return { ok: false, reason: "carrier", status: cr.status };
  const loc = cr.headers.get("location") || ""; const id = loc.split("/").filter(Boolean).pop(); if (!id) return { ok: false, reason: "carrier" };
  let rates = [];
  for (let k = 0; k < 4 && !rates.length; k++) { if (k) await new Promise(r => setTimeout(r, 1500));
    const rr = await fetch(API + "/v2/raterequests/" + id + "/rates", { headers: hdr }); const jj = rr.ok ? await rr.json() : {}; rates = (jj.items || []).filter(x => x && (x.total || x.price)); }
  if (!rates.length) return { ok: false, reason: "no_rates" };
  const amt = r => Number(((r.total || r.price || {}).amount) ?? (r.total || r.price || 0));
  const best = rates.sort((a, c) => amt(a) - amt(c))[0], C = FR.commercial || {};
  const total = Math.ceil((amt(best) * (1 + (C.markupPct || 0) / 100) + (C.handling || 0)) / (FR.rounding || 25)) * (FR.rounding || 25);
  return { ok: true, amount: total, carrier: best.carrier && (best.carrier.name || best.carrier) || "", transitDays: best.transitDays || null, rateId: best.id || "", estimatedDims, rateRequest: id };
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
    if (await env.CK.get("seen:" + ev.event_id)) return j({ ok: true, duplicate: true });   // Square retries – handle once
    const ordRec = await env.CK.get("ord:" + (orderId || (pay && pay.order_id)));
    if (ordRec && pay && pay.order_id) {   // order-flow orders: act on payment events only (ACH = PENDING first, COMPLETED or FAILED later)
      const o = JSON.parse(ordRec); if (await env.CK.get("seen:" + ev.event_id)) return j({ ok: true, duplicate: true });
      const at = new Date().toISOString(), st = pay.status, ach = pay.source_type === "BANK_ACCOUNT";
      if (st === "COMPLETED" || st === "APPROVED") { for (const it of o.items) { await env.CK.put("sold:" + it, at); await env.CK.delete("hold:" + it); await env.CK.delete("rsv:" + it); }
        await env.CK.put("ostat:" + o.ref, JSON.stringify({ status: "paid", method: ach ? "ach" : "card", items: o.items, at, payment: pay.id || "" }));
        if (o.link) await sq(env, "DELETE", "/online-checkout/payment-links/" + o.link); }
      else if (st === "PENDING") { for (const it of o.items) await env.CK.put("hold:" + it, JSON.stringify({ ref: o.ref, at }));
        await env.CK.put("ostat:" + o.ref, JSON.stringify({ status: "pending_bank_transfer", method: "ach", items: o.items, at })); }
      else if (st === "FAILED" || st === "CANCELED") { for (const it of o.items) { await env.CK.delete("hold:" + it); await env.CK.delete("rsv:" + it); }
        await env.CK.put("ostat:" + o.ref, JSON.stringify({ status: "payment_failed", method: ach ? "ach" : "card", items: o.items, at })); }
      await env.CK.put("seen:" + ev.event_id, "1", { expirationTtl: 7 * 86400 });
      return j({ ok: true, ref: o.ref, status: st }); }
    if (ordRec) return j({ ok: true, ignored: "order event – waiting for the payment event" });
    if (!orderId) return j({ ok: true, ignored: ev.type });
    if (false) { const o = JSON.parse(ordRec);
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
  const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, GET, OPTIONS", "access-control-allow-headers": "content-type, authorization", "access-control-max-age": "86400" };
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (u.pathname.startsWith("/auth/")) { const r = await authRoutes(req, env, u, CORS, env.CK); if (r) return r; }
  if (u.pathname.startsWith("/garage/") || u.pathname === "/admin/passport") return garage(req, env, u, Object.assign({}, CORS, { "access-control-allow-headers": "content-type, authorization" }));
  if (u.pathname === "/checkout" && req.method === "POST") {
    const j = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store", ...CORS } });
    const cors = { "access-control-allow-origin": "*" };
    let b; try { b = await req.json(); } catch (e) { return j({ ok: false, reason: "bad request" }, 400); }
    const items = Array.isArray(b.items) ? [...new Set(b.items.map(String))] : [];
    if (!/^[OS]-[0-9A-Z]{4,8}$/.test(b.ref || "") || !items.length || items.length > 20 || !items.every(x => /^[0-9]{2}-[0-9]{3}$/.test(x))) return j({ ok: false, reason: "bad request" }, 400);
    const prior = await env.CK.get("ref:" + b.ref); if (prior) return j(JSON.parse(prior));                      // same reference → same link, never two orders
    const [F, L] = await Promise.all([feed(), links(env)]); const lines = [];
    // Only the same product, or extras RPM lists as verified + owner-approved for it, can share one checkout (Rob Dec 15: never unknown/incompatible add-ons)
    const main = (F.inventory || []).find(i => i.item === items[0]);
    for (const it of items.slice(1)) { const inv = (F.inventory || []).find(i => i.item === it);
      const ok = inv && main && ((inv.family && inv.family === main.family) || (!inv.family && !main.family && inv.title && inv.title === main.title) || (Array.isArray(main.verifiedAddons) && (main.verifiedAddons.includes(it) || main.verifiedAddons.includes(inv.family))));
      if (!ok) return j({ ok: false, reason: "addon_not_verified", item: it }, 409); }
    for (const it of items) { const r = await env.CK.get("rsv:" + it); if (r && r !== b.ref) return j({ ok: false, reason: "reserved", item: it }, 409); }   // another buyer's open payment link
    for (const it of items) {
      if (await env.CK.get("sold:" + it) || (L.items || {})[it]?.sold) return j({ ok: false, reason: "sold", item: it }, 409);
      if (await env.CK.get("hold:" + it)) return j({ ok: false, reason: "pending_payment", item: it }, 409);   // someone's bank transfer is clearing
      const inv = (F.inventory || []).find(i => i.item === it);
      if (!inv || inv.availability !== "in_stock") return j({ ok: false, reason: "not available", item: it }, 409);
      const price = typeof inv.webPrice === "number" ? inv.webPrice : inv.price;
      if (typeof price !== "number" || price <= 0) return j({ ok: false, reason: "no price", item: it }, 409);
      lines.push({ name: (inv.title || "Item " + it).slice(0, 120) + " (" + it + ")", quantity: "1", base_price_money: { amount: Math.round(price * 100), currency: "USD" } });
    }
    if (b.fulfillment === "local" || b.fulfillment === "commercial") {
      const fr = await freightQuote(F, items, b.zip, b.fulfillment, env, Object.assign({}, b, { forPayment: true }));
      if (!fr.ok) return j({ ok: false, reason: "freight_quote_required" }, 409);                                // rates not approved / ZIP unknown → Rob quotes
      lines.push({ name: (b.fulfillment === "local" ? "SCE406 local delivery – " + (fr.miles != null ? Math.ceil(fr.miles) + " road miles to " : "") : "Freight to ") + b.zip, quantity: "1", base_price_money: { amount: Math.round(fr.amount * 100), currency: "USD" } });
    } else if (b.fulfillment !== "pickup") return j({ ok: false, reason: "bad request" }, 400);
    const loc = env.SQUARE_LOCATION || ((await sq(env, "GET", "/locations")).locations || []).find(l => l.status === "ACTIVE")?.id;
    const r = await sq(env, "POST", "/online-checkout/payment-links", { idempotency_key: b.ref,
      order: { location_id: loc, reference_id: b.ref, line_items: lines, metadata: Object.fromEntries(Object.entries({ items: items.join(" "), fulfillment: b.fulfillment, zip: String(b.zip || "") }).filter(([, v]) => v)) },
      checkout_options: { ask_for_shipping_address: b.fulfillment !== "pickup", accepted_payment_methods: Object.assign({ apple_pay: true, google_pay: true, cash_app_pay: false, afterpay_clearpay: false }, env.ACH_ON ? { bank_account: true } : {}) } });
    // ACH: Square refuses bank_account unless the seller's plan includes ACH on Payment Links (sandbox test Dec 15) – set ACH_ON once Rob's account has it
    const pl = r.payment_link; if (!pl || !pl.url) return j({ ok: false, reason: "square", detail: ((r.errors || [])[0] || {}).detail || "", field: ((r.errors || [])[0] || {}).field || "", loc: !!loc }, 502);
    const out = { ok: true, url: pl.url, ref: b.ref };
    for (const it of items) await env.CK.put("rsv:" + it, b.ref, { expirationTtl: Number(env.RESERVE_MIN || 60) * 60 });   // reserved while this link is open; expires on its own
    await env.CK.put("ostat:" + b.ref, JSON.stringify({ status: "awaiting_payment", items, at: new Date().toISOString() }), { expirationTtl: 30 * 86400 });
    await env.CK.put("ord:" + pl.order_id, JSON.stringify({ items, ref: b.ref, link: pl.id }), { expirationTtl: 30 * 86400 });
    await env.CK.put("ref:" + b.ref, JSON.stringify(out), { expirationTtl: 30 * 86400 });
    return new Response(JSON.stringify(out), { headers: { "content-type": "application/json", "cache-control": "no-store", ...cors } });
  }
  // Order requests / quotes / inquiries from the public static sites (no Claude connectors there). Stored once per requestId;
  // RPM reads them with GET /intake + Bearer INTAKE_TOKEN (a secret only RPM and GitHub hold). Never public.
  if (u.pathname === "/intake" && req.method === "POST") {
    const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store", ...CORS } });
    let b; try { b = await req.json(); } catch (e) { return J({ ok: false, reason: "bad request" }, 400); }
    const r = b && b.rec;
    if (!r || !/^[ROSTA]-[0-9A-Z]{4,10}$/.test(String(r.requestId || "")) || b.website) return J({ ok: false, reason: "bad request" }, 400);   // 'website' = honeypot field
    const clean = {}; for (const [k, v] of Object.entries(r).slice(0, 40)) if (/^[a-zA-Z]{1,30}$/.test(k)) clean[k] = typeof v === "number" ? v : String(v == null ? "" : v).slice(0, k === "lines" || k === "notes" || k === "replyDraft" ? 3000 : 400);
    if (!clean.customerName || !clean.customerContact || clean.consent !== "yes") return J({ ok: false, reason: "contact required" }, 400);
    const ip = req.headers.get("cf-connecting-ip") || "x", rk = "rl:" + ip + ":" + new Date().toISOString().slice(0, 13);
    const n = Number(await env.CK.get(rk) || 0); if (n >= 10) return J({ ok: false, reason: "slow down" }, 429);
    await env.CK.put(rk, String(n + 1), { expirationTtl: 3700 });
    if (await env.CK.get("req:" + clean.requestId)) return J({ ok: true, duplicate: true, ref: clean.requestId });
    clean.env = env.ENV_NAME || "sandbox"; clean.receivedAtServer = new Date().toISOString(); clean.status = "new";
    await env.CK.put("req:" + clean.requestId, JSON.stringify(clean), { expirationTtl: 90 * 86400 });
    return J({ ok: true, ref: clean.requestId });
  }
  if (u.pathname === "/intake" && req.method === "GET") {
    // The read key lives only in RPM's private settings; the worker keeps just its SHA-256 (public-safe), so no secret is stored here.
    if (!env.INTAKE_TOKEN && !env.INTAKE_TOKEN_SHA256) return new Response('{"ok":false,"reason":"not_configured"}', { status: 503, headers: CORS });
    const given = (req.headers.get("authorization") || "").replace(/^Bearer /, "");
    const hex = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(given)))).map(x => x.toString(16).padStart(2, "0")).join("");
    if (!given || !((env.INTAKE_TOKEN && given === env.INTAKE_TOKEN) || (env.INTAKE_TOKEN_SHA256 && hex === env.INTAKE_TOKEN_SHA256))) return new Response('{"ok":false,"reason":"unauthorized"}', { status: 401, headers: CORS });
    const out = []; for (const k of (await env.CK.list({ prefix: "req:" })).keys) { const v = await env.CK.get(k.name); if (v) out.push(JSON.parse(v)); }
    out.sort((a, b) => String(a.receivedAtServer).localeCompare(String(b.receivedAtServer)));
    return new Response(JSON.stringify({ env: env.ENV_NAME || "sandbox", requests: out }), { headers: { "content-type": "application/json", "cache-control": "no-store", ...CORS } });
  }
  if (u.pathname === "/local" && req.method === "POST") {      // customer-facing exact local delivery price from street address
    let b; try { b = await req.json(); } catch (e) { return new Response('{"ok":false}', { status: 400, headers: CORS }); }
    const F = await feed(); const q = await freightQuote(F, (b.items || []).map(String).slice(0, 20), b.zip, "local", env, b);
    return new Response(JSON.stringify(q), { status: q.ok ? 200 : 409, headers: { "content-type": "application/json", "cache-control": "no-store", ...CORS } });
  }
  if (u.pathname === "/admin/override" && req.method === "POST") {   // owner waiver/adjustment, called by RPM (Eng 01) with ADMIN_TOKEN
    if (!env.ADMIN_TOKEN || req.headers.get("authorization") !== "Bearer " + env.ADMIN_TOKEN) return new Response('{"ok":false,"reason":"unauthorized"}', { status: 401 });
    const b = await req.json().catch(() => ({}));
    if (!/^[ROS]-[A-Z0-9]{4,12}$/.test(String(b.ref || "")) || typeof b.amount !== "number" || b.amount < 0 || !String(b.reason || "").trim()) return new Response('{"ok":false,"reason":"ref, amount and reason required"}', { status: 400 });
    if (await env.CK.get("ref:" + b.ref)) return new Response('{"ok":false,"reason":"payment link already created – cancel it first"}', { status: 409 });
    const rec = { amount: Math.round(b.amount * 100) / 100, original: b.original ?? null, miles: b.miles ?? null, reason: String(b.reason).slice(0, 300), by: String(b.by || "Rob").slice(0, 40), at: new Date().toISOString() };
    await env.CK.put("ovr:" + b.ref, JSON.stringify(rec), { expirationTtl: 30 * 86400 });
    return new Response(JSON.stringify({ ok: true, ref: b.ref, override: rec }), { headers: { "content-type": "application/json" } });
  }
  if (u.pathname === "/freight" && req.method === "POST") {
    const j2 = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store", ...CORS } });
    let b; try { b = await req.json(); } catch (e) { return j2({ ok: false, reason: "bad request" }, 400); }
    const q = await carrierQuote(env, await feed(), b); return j2(q, q.ok ? 200 : (q.reason === "not_configured" ? 503 : 409));
  }
  if (u.pathname === "/status") { const j = (o) => new Response(JSON.stringify(o), { headers: { "content-type": "application/json", "cache-control": "no-store", ...CORS } }); const out = {}, holds = {}, orders = {};
    for (const k of (await env.CK.list({ prefix: "sold:" })).keys) out[k.name.slice(5)] = await env.CK.get(k.name);
    for (const k of (await env.CK.list({ prefix: "hold:" })).keys) holds[k.name.slice(5)] = JSON.parse(await env.CK.get(k.name));
    for (const k of (await env.CK.list({ prefix: "ostat:" })).keys) orders[k.name.slice(6)] = JSON.parse(await env.CK.get(k.name));
    return j({ env: env.ENV_NAME || "sandbox", sold: out, holds, orders }); }
  return j({ ok: false }, 404);
}
export default { fetch: (req, env) => handle(req, env).catch(e => new Response(JSON.stringify({ ok: false, error: "server", detail: String(e && e.message || e).slice(0, 200) }), { status: 500, headers: { "content-type": "application/json", "access-control-allow-origin": "*" } })) };   // sandbox: short error detail for debugging
