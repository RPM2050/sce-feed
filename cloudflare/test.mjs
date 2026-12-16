import { handle, verify } from "./worker.js";
const KV = () => { const m = new Map(); return { get: async k => m.get(k) ?? null, put: async (k, v) => m.set(k, v), list: async ({ prefix }) => ({ keys: [...m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }), delete: async k => m.delete(k) }; };
const links = { items: { "26-035": { id: "PL3", url: "https://sandbox.square.link/u/X", order_id: "O3", price: 400 }, "26-033": { sold: true, url: null, price: 400 } } };
const feed = { inventory: [{ item: "26-035", availability: "in_stock", price: 400 }, { item: "26-033", availability: "in_stock", price: 400 },
  { item: "26-069", availability: "in_stock", price: 1400, webPrice: 1500, title: "Mats", freightClass: "pallet" }, { item: "26-070", availability: "in_stock", price: 1400, webPrice: 1500, title: "Mats", freightClass: "pallet" }] };
let FRJ = { origin: { lat: 46.633, lon: -114.079 }, roadFactor: 1.25, rounding: 25,
  local: { approved: false, payOnline: true, pricing: "perMile", base: 75, includedMiles: 30, perMile: 3, maxMiles: 100 },
  commercial: { approved: false, maxMiles: 3000, rates: { pallet: { base: 125, perMile: 0.9, min: 175 } }, perUnit: { pallet: 0.35 } } };
const posted = [];
const calls = [];
globalThis.fetch = async (u, o = {}) => { u = String(u); calls.push([o.method || "GET", u]);
  if (u.startsWith("https://sce406.com/checkout.json")) return new Response(JSON.stringify(links));
  if (u.startsWith("https://sce406.com/feed.json")) return new Response(JSON.stringify(feed));
  if (u.startsWith("https://sce406.com/freight.json")) return new Response(JSON.stringify(FRJ));
  if (u.startsWith("https://sce406.com/zip3.json")) return new Response(JSON.stringify({ "840": [40.625, -111.421], "598": [47.015, -114.267] }));
  if (u.startsWith("https://nominatim.openstreetmap.org/")) { const q = decodeURIComponent(u.split("q=")[1]); return new Response(JSON.stringify(/Nowhere/.test(q) ? [] : /Park City|84060/.test(q) ? [{ lat: "40.64", lon: "-111.49" }] : [{ lat: "46.87", lon: "-114.0" }])); }
  if (u.startsWith("https://router.project-osrm.org/")) return new Response(JSON.stringify({ routes: [{ distance: /-111\.49/.test(u) ? 700000 : 35405 }] }));   // 22.0 mi Missoula, 435 mi Park City
  if (u.endsWith("/locations")) return new Response(JSON.stringify({ locations: [{ id: "L1", status: "ACTIVE" }] }));
  if (u.endsWith("/online-checkout/payment-links") && o.method === "POST") { posted.push(JSON.parse(o.body)); return new Response(JSON.stringify({ payment_link: { id: "PL9", url: "https://sandbox.square.link/u/ORD", order_id: "O9" } })); }
  if (u.includes("/orders/O3")) return new Response(JSON.stringify({ order: { state: "OPEN", tenders: [{ id: "t" }] } }));
  return new Response("{}"); };
const env = { CK: KV(), ALLOW_DEMO_ROUTING: "1", SQUARE_TOKEN: "x", SQUARE_SIG_KEY: "sigkey", WEBHOOK_URL: "https://w.example/square/webhook" };
const ok = []; const T = (n, v, x) => ok.push([n + (v ? "" : (x ? " :: " + x : "")), v]);
let r = await handle(new Request("https://w.example/buy/26-035"), env); T("in stock → redirect to Square", r.status === 302 && r.headers.get("location") === "https://sandbox.square.link/u/X");
r = await handle(new Request("https://w.example/buy/26-033"), env); T("sold in links → refused", r.status === 409);
r = await handle(new Request("https://w.example/buy/26-042"), env); T("big equipment → refused", r.status === 409);
const ev = JSON.stringify({ event_id: "E1", type: "payment.updated", data: { object: { payment: { status: "COMPLETED", order_id: "O3" } } } });
r = await handle(new Request(env.WEBHOOK_URL, { method: "POST", body: ev, headers: { "x-square-hmacsha256-signature": "bad" } }), env); T("bad signature → 401", r.status === 401);
const k = await crypto.subtle.importKey("raw", new TextEncoder().encode("sigkey"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
const sig = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(env.WEBHOOK_URL + ev)))));
r = await handle(new Request(env.WEBHOOK_URL, { method: "POST", body: ev, headers: { "x-square-hmacsha256-signature": sig } }), env); const b = await r.json();
T("valid webhook → item sold", b.sold === "26-035" && !!(await env.CK.get("sold:26-035")));
T("link deleted at Square", calls.some(c => c[0] === "DELETE" && c[1].endsWith("/payment-links/PL3")));
r = await handle(new Request(env.WEBHOOK_URL, { method: "POST", body: ev, headers: { "x-square-hmacsha256-signature": sig } }), env); T("retry of same event handled once", (await r.json()).duplicate === true);
r = await handle(new Request("https://w.example/buy/26-035"), env); T("after webhook buy is refused instantly", r.status === 409);
T("sandbox host only", !calls.some(c => c[1].includes("connect.squareup.com")));
// --- order checkout (qty + freight) ---
const post = (b) => handle(new Request("https://w.example/checkout", { method: "POST", body: JSON.stringify(b) }), env);
r = await post({ ref: "O-ABC123", items: ["26-069", "26-070"], fulfillment: "pickup" }); let o = await r.json();
T("pickup qty 2 → one Square link", o.url === "https://sandbox.square.link/u/ORD" && posted.length === 1);
T("uses WEBSITE price $1,500 ×2, not Marketplace", posted[0].order.line_items.length === 2 && posted[0].order.line_items.every(l => l.base_price_money.amount === 150000));
r = await post({ ref: "O-ABC123", items: ["26-069", "26-070"], fulfillment: "pickup" }); T("same reference → same link, no second order", (await r.json()).url === o.url && posted.length === 1);
for (const k of ["26-069", "26-070"]) await env.CK.delete("rsv:" + k);
r = await post({ ref: "O-DEL001", items: ["26-069"], fulfillment: "local", zip: "59801" }); T("local delivery with UNAPPROVED rates → quote required", r.status === 409 && (await r.json()).reason === "freight_quote_required");
FRJ.local.approved = true; r = await post({ ref: "O-DEL003", items: ["26-069"], fulfillment: "local", zip: "84060", address: "1 Main St, Park City UT" }); T("local beyond 100 road miles → quote required", r.status === 409);
r = await post({ ref: "O-DEL004", items: ["26-069"], fulfillment: "commercial", zip: "84060" }); T("commercial without approved carrier rates → quote required", r.status === 409);
r = await post({ ref: "O-DEL005", items: ["26-069"], fulfillment: "local", zip: "59801" }); T("local delivery needs a street address", r.status === 409);
r = await post({ ref: "O-DEL002", items: ["26-069", "26-070"], fulfillment: "local", zip: "59801", address: "200 W Broadway, Missoula" }); o = await r.json();
const fl = posted.at(-1).order.line_items.find(l => /delivery|Freight/.test(l.name)); T("local: 22 road mi is within the first 30 → $75, ONE fee per delivery", !!o.url && fl && fl.base_price_money.amount === 7500 && /22 road miles/.test(fl.name), JSON.stringify(fl));
const lq = await (await handle(new Request("https://w.example/local", { method: "POST", body: JSON.stringify({ items: ["26-069"], zip: "59801", address: "200 W Broadway" }) }), env)).json(); T("/local quote returns exact miles + fee", lq.ok && lq.miles === 22 && lq.amount === 75, JSON.stringify(lq));
const bad = await handle(new Request("https://w.example/local", { method: "POST", body: JSON.stringify({ items: ["26-069"], zip: "59801", address: "Nowhere" }) }), env); T("unknown address → 409, no guessed price", bad.status === 409);
// owner override (waiver/adjustment) – RPM calls with ADMIN_TOKEN; original + reason kept; customer charged the adjusted fee
const adm = (b, t) => handle(new Request("https://w.example/admin/override", { method: "POST", headers: t ? { authorization: "Bearer " + t } : {}, body: JSON.stringify(b) }), env);
T("override refused without token", (await adm({ ref: "O-OVR001", amount: 0, reason: "x" })).status === 401);
env.ADMIN_TOKEN = "t0k"; T("override needs a reason", (await adm({ ref: "O-OVR001", amount: 0 }, "t0k")).status === 400);
T("override saved (original kept)", (await (await adm({ ref: "O-OVR001", amount: 0, original: 141, miles: 22, reason: "Waived – repeat customer" }, "t0k")).json()).override.original === 141);
for (const k of ["26-069", "26-070"]) await env.CK.delete("rsv:" + k);   // earlier test links' reservations (they'd expire after 60 min)
r = await post({ ref: "O-OVR001", items: ["26-069"], fulfillment: "local", zip: "59801", address: "200 W Broadway" }); await r.json();
T("checkout charges the overridden fee ($0)", posted.at(-1).order.line_items.find(l => /delivery/.test(l.name)).base_price_money.amount === 0);
T("override refused once a payment link exists", (await adm({ ref: "O-OVR001", amount: 50, reason: "late change" }, "t0k")).status === 409);
r = await post({ ref: "O-SOLD01", items: ["26-033"], fulfillment: "pickup" }); T("sold item refused", r.status === 409);
r = await post({ ref: "bad", items: ["26-069"], fulfillment: "pickup" }); T("bad reference refused", r.status === 400);
const ev2 = JSON.stringify({ event_id: "E2", type: "payment.updated", data: { object: { payment: { status: "COMPLETED", order_id: "O9" } } } });
const sig2 = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(env.WEBHOOK_URL + ev2)))));
r = await handle(new Request(env.WEBHOOK_URL, { method: "POST", body: ev2, headers: { "x-square-hmacsha256-signature": sig2 } }), env); const b2 = await r.json();
T("paid order → every unit marked sold", b2.status === "COMPLETED" && !!(await env.CK.get("sold:26-069")));
r = await post({ ref: "O-AFTER1", items: ["26-069"], fulfillment: "pickup" }); T("after payment the unit can't be bought again", r.status === 409);
T("still sandbox only", !calls.some(c => c[1].includes("connect.squareup.com")));
r = await handle(new Request("https://w.example/checkout", { method: "OPTIONS" }), env); T("CORS preflight answered", r.status === 204 && r.headers.get("access-control-allow-origin") === "*");
r = await post({ ref: "bad2", items: ["26-069"], fulfillment: "pickup" }); T("errors carry CORS too", r.headers.get("access-control-allow-origin") === "*");
const savedFetch = globalThis.fetch; globalThis.fetch = async (u, o = {}) => String(u).startsWith("https://sce406.com/checkout.json") ? new Response("<!DOCTYPE html><html></html>", { headers: { "content-type": "text/html" } }) : savedFetch(u, o);
r = await post({ ref: "O-HTML01", items: ["26-070"], fulfillment: "pickup" }); T("site returns HTML for a missing file → no crash, checkout still works", r.status === 200 && !!(await r.json()).url);
globalThis.fetch = savedFetch;
// --- ACH bank transfer (Square payment links): PENDING holds the units, FAILED releases, COMPLETED sells ---
const sigOf = async b => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(env.WEBHOOK_URL + b)))));
const hook = async (id, status) => { const b = JSON.stringify({ event_id: id, type: "payment.updated", data: { object: { payment: { id: "P" + id, status, order_id: "OACH", source_type: "BANK_ACCOUNT" } } } }); return (await handle(new Request(env.WEBHOOK_URL, { method: "POST", body: b, headers: { "x-square-hmacsha256-signature": await sigOf(b) } }), env)).json(); };
await env.CK.put("ord:OACH", JSON.stringify({ items: ["26-071"], ref: "O-ACH001", link: "PLA" }));
feed.inventory.push({ item: "26-071", availability: "in_stock", price: 500, title: "Bucket", freightClass: "pallet", category: "skid-attachments" });
await hook("A1", "PENDING"); r = await post({ ref: "O-ACH002", items: ["26-071"], fulfillment: "pickup" }); T("ACH pending → unit held, second buyer refused", r.status === 409 && (await r.json()).reason === "pending_payment");
let stj = await (await handle(new Request("https://w.example/status"), env)).json(); T("status shows held unit + order pending_bank_transfer", !!stj.holds["26-071"] && stj.orders["O-ACH001"].status === "pending_bank_transfer");
await hook("A2", "FAILED"); stj = await (await handle(new Request("https://w.example/status"), env)).json(); T("ACH failed → hold released, order payment_failed", !stj.holds["26-071"] && stj.orders["O-ACH001"].status === "payment_failed" && !stj.sold["26-071"]);
await hook("A3", "PENDING"); await hook("A4", "COMPLETED"); stj = await (await handle(new Request("https://w.example/status"), env)).json(); T("ACH completed → sold, order paid (method ach)", !!stj.sold["26-071"] && stj.orders["O-ACH001"].status === "paid" && stj.orders["O-ACH001"].method === "ach");
T("wallets on; ACH only requested when the account supports it (ACH_ON)", posted[0].checkout_options.accepted_payment_methods.apple_pay === true && !("bank_account" in posted[0].checkout_options.accepted_payment_methods));
// --- real-time carrier quote (uShip, mocked) ---
r = await handle(new Request("https://w.example/freight", { method: "POST", body: JSON.stringify({ items: ["26-071"], zip: "84060" }) }), env); T("freight: no key → not_configured (503)", r.status === 503);
FRJ.commercial.markupPct = 10; FRJ.commercial.handling = 75; FRJ.shipDefaults = { "skid-attachments": { weightLbs: 350, dims: "60x40x30" } };
const env2 = { ...env, USHIP_KEY: "k", USHIP_API: "https://ush.example" }; let ushipBody = null;
const f0 = globalThis.fetch; globalThis.fetch = async (u, o = {}) => { u = String(u);
  if (u === "https://ush.example/v2/raterequests") { ushipBody = JSON.parse(o.body); return new Response("", { status: 201, headers: { location: "https://ush.example/v2/raterequests/RR1" } }); }
  if (u === "https://ush.example/v2/raterequests/RR1/rates") return new Response(JSON.stringify({ items: [{ id: "R2", total: { amount: 412.5 }, carrier: { name: "Carrier B" }, transitDays: 4 }, { id: "R1", total: { amount: 380 }, carrier: { name: "Carrier A" }, transitDays: 5 }] }));
  return f0(u, o); };
r = await handle(new Request("https://w.example/freight", { method: "POST", body: JSON.stringify({ items: ["26-071"], zip: "84060", locationType: "Residence", liftgate: true }) }), env2); const fq = await r.json();
T("freight: cheapest carrier + 10% + $75, rounded to $25", fq.ok && fq.amount === 500 && fq.carrier === "Carrier A" && fq.estimatedDims === true, JSON.stringify(fq));
T("freight request: grams/meters, residential + liftgate accessorials", ushipBody.items[0].weightInGrams === 158757 && Math.abs(ushipBody.items[0].lengthInMeters - 1.524) < 0.001 && ushipBody.route.items[1].accessorials.includes("LiftgateRequired") && ushipBody.route.items[1].address.type === "Residence");
globalThis.fetch = f0;
// Rob Dec 15: unknown/incompatible add-ons refused server-side even if submitted directly; units reserved per open link
r = await post({ ref: "O-MIX001", items: ["26-069", "26-071"], fulfillment: "pickup" }); T("machine/mats + unrelated item in one checkout → 409 addon_not_verified", r.status === 409 && (await r.json()).reason === "addon_not_verified");
feed.inventory.push({ item: "26-090", availability: "in_stock", price: 700, title: "Pallet forks" }, { item: "26-091", availability: "in_stock", price: 700, title: "Pallet forks" });
r = await post({ ref: "O-RSV001", items: ["26-090"], fulfillment: "pickup" }); T("first buyer gets a link", r.status === 200);
r = await post({ ref: "O-RSV002", items: ["26-090"], fulfillment: "pickup" }); T("second buyer refused while first link is open (no double-sale)", r.status === 409 && (await r.json()).reason === "reserved");
r = await post({ ref: "O-RSV001", items: ["26-090"], fulfillment: "pickup" }); T("same buyer retry → same link", r.status === 200);
FRJ.local.freeMiles = 25; r = await post({ ref: "O-FREE01", items: ["26-091"], fulfillment: "local", zip: "59801", address: "200 W Broadway" }); await r.json();
T("free-delivery radius: 22 road mi within 25 → $0 delivery line", posted.at(-1).order.line_items.find(l => /delivery/.test(l.name)).base_price_money.amount === 0); FRJ.local.freeMiles = 0;
{ const { localFee } = await import("./worker.js"); const L = { base: 75, includedMiles: 30, perMile: 3 };
  T("Rob's examples: 30 mi=$75, 40 mi=$105, 100 mi=$285, 30.2 mi→31=$78", localFee(L, 30) === 75 && localFee(L, 40) === 105 && localFee(L, 100) === 285 && localFee(L, 30.2) === 78); }
FRJ.local.payOnline = false; for (const k of ["26-091"]) await env.CK.delete("rsv:" + k);
r = await post({ ref: "O-DPAY01", items: ["26-091"], fulfillment: "local", zip: "59801", address: "200 W Broadway" }); T("delivery can't be paid online while payOnline=false (pickup-only launch)", r.status === 409);
r = await handle(new Request("https://w.example/local", { method: "POST", body: JSON.stringify({ items: ["26-091"], zip: "59801", address: "200 W Broadway" }) }), env); T("…but the delivery PRICE is still quoted", (await r.json()).amount === 75); FRJ.local.payOnline = true;
// public-site intake → RPM reads with token
const IN = (body, h = {}) => handle(new Request("https://w.example/intake", { method: "POST", headers: h, body: JSON.stringify(body) }), env);
const rec = { requestId: "O-INT001", kind: "Order request", customerName: "TEST", customerContact: "t@x.com", consent: "yes", rpmItemIds: "26-042", total: 3800, "bad key!": "x" };
T("intake saves a request", (await (await IN({ rec })).json()).ok === true);
T("same requestId twice → stored once (duplicate)", (await (await IN({ rec })).json()).duplicate === true);
T("honeypot filled → rejected", (await IN({ rec: { ...rec, requestId: "O-INT002" }, website: "spam" })).status === 400);
T("no contact/consent → rejected", (await IN({ rec: { requestId: "O-INT003" } })).status === 400);
T("read without token configured → 503", (await handle(new Request("https://w.example/intake"), env)).status === 503);
env.INTAKE_TOKEN = "it0k"; T("read with wrong token → 401", (await handle(new Request("https://w.example/intake", { headers: { authorization: "Bearer nope" } }), env)).status === 401);
{ const g = await (await handle(new Request("https://w.example/intake", { headers: { authorization: "Bearer it0k" } }), env)).json(); T("RPM reads requests (sanitised keys, env stamped)", g.requests.length === 1 && g.requests[0].requestId === "O-INT001" && !("bad key!" in g.requests[0]) && g.requests[0].env === "sandbox"); }
for (let i = 0; i < 9; i++) await IN({ rec: { ...rec, requestId: "O-RL" + (1000 + i) } });
T("rate limit: >10 per hour per IP → 429", (await IN({ rec: { ...rec, requestId: "O-RL9999" } })).status === 429);
{ delete env.INTAKE_TOKEN; env.INTAKE_TOKEN_SHA256 = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("k3y")))).map(x => x.toString(16).padStart(2, "0")).join("");
  T("hashed key: right key reads", (await handle(new Request("https://w.example/intake", { headers: { authorization: "Bearer k3y" } }), env)).status === 200);
  T("hashed key: wrong key 401, empty 401", (await handle(new Request("https://w.example/intake", { headers: { authorization: "Bearer k3z" } }), env)).status === 401 && (await handle(new Request("https://w.example/intake"), env)).status === 401); }
for (const [n, v] of ok) console.log((v ? "PASS " : "FAIL ") + n); process.exit(ok.every(x => x[1]) ? 0 : 1);
