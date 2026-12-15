import { handle, verify } from "./worker.js";
const KV = () => { const m = new Map(); return { get: async k => m.get(k) ?? null, put: async (k, v) => m.set(k, v), list: async ({ prefix }) => ({ keys: [...m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }) }; };
const links = { items: { "26-035": { id: "PL3", url: "https://sandbox.square.link/u/X", order_id: "O3", price: 400 }, "26-033": { sold: true, url: null, price: 400 } } };
const feed = { inventory: [{ item: "26-035", availability: "in_stock", price: 400 }, { item: "26-033", availability: "in_stock", price: 400 },
  { item: "26-069", availability: "in_stock", price: 1400, webPrice: 1500, title: "Mats", freightClass: "pallet" }, { item: "26-070", availability: "in_stock", price: 1400, webPrice: 1500, title: "Mats", freightClass: "pallet" }] };
let FRJ = { origin: { lat: 46.633, lon: -114.079 }, roadFactor: 1.25, rounding: 25,
  local: { approved: false, maxMiles: 150, rates: { pallet: { base: 125, perMile: 0.9, min: 175 } }, perUnit: { pallet: 0.35 } },
  commercial: { approved: false, maxMiles: 3000, rates: { pallet: { base: 125, perMile: 0.9, min: 175 } }, perUnit: { pallet: 0.35 } } };
const posted = [];
const calls = [];
globalThis.fetch = async (u, o = {}) => { u = String(u); calls.push([o.method || "GET", u]);
  if (u.startsWith("https://sce406.com/checkout.json")) return new Response(JSON.stringify(links));
  if (u.startsWith("https://sce406.com/feed.json")) return new Response(JSON.stringify(feed));
  if (u.startsWith("https://sce406.com/freight.json")) return new Response(JSON.stringify(FRJ));
  if (u.startsWith("https://sce406.com/zip3.json")) return new Response(JSON.stringify({ "840": [40.625, -111.421], "598": [47.015, -114.267] }));
  if (u.endsWith("/locations")) return new Response(JSON.stringify({ locations: [{ id: "L1", status: "ACTIVE" }] }));
  if (u.endsWith("/online-checkout/payment-links") && o.method === "POST") { posted.push(JSON.parse(o.body)); return new Response(JSON.stringify({ payment_link: { id: "PL9", url: "https://sandbox.square.link/u/ORD", order_id: "O9" } })); }
  if (u.includes("/orders/O3")) return new Response(JSON.stringify({ order: { state: "OPEN", tenders: [{ id: "t" }] } }));
  return new Response("{}"); };
const env = { CK: KV(), SQUARE_TOKEN: "x", SQUARE_SIG_KEY: "sigkey", WEBHOOK_URL: "https://w.example/square/webhook" };
const ok = []; const T = (n, v) => ok.push([n, v]);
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
r = await post({ ref: "O-DEL001", items: ["26-069"], fulfillment: "local", zip: "59801" }); T("local delivery with UNAPPROVED rates → quote required", r.status === 409 && (await r.json()).reason === "freight_quote_required");
FRJ.local.approved = true; r = await post({ ref: "O-DEL003", items: ["26-069"], fulfillment: "local", zip: "84060" }); T("local outside radius → quote required", r.status === 409);
r = await post({ ref: "O-DEL004", items: ["26-069"], fulfillment: "commercial", zip: "84060" }); T("commercial without approved carrier rates → quote required", r.status === 409);
r = await post({ ref: "O-DEL002", items: ["26-069"], fulfillment: "local", zip: "59801" }); o = await r.json();
const fl = posted.at(-1).order.line_items.find(l => /delivery|Freight/.test(l.name)); T("approved local rates → delivery line added", !!o.url && fl && fl.base_price_money.amount > 0);
r = await post({ ref: "O-SOLD01", items: ["26-033"], fulfillment: "pickup" }); T("sold item refused", r.status === 409);
r = await post({ ref: "bad", items: ["26-069"], fulfillment: "pickup" }); T("bad reference refused", r.status === 400);
const ev2 = JSON.stringify({ event_id: "E2", type: "payment.updated", data: { object: { payment: { status: "COMPLETED", order_id: "O9" } } } });
const sig2 = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(env.WEBHOOK_URL + ev2)))));
r = await handle(new Request(env.WEBHOOK_URL, { method: "POST", body: ev2, headers: { "x-square-hmacsha256-signature": sig2 } }), env); const b2 = await r.json();
T("paid order → every unit marked sold", Array.isArray(b2.sold) && !!(await env.CK.get("sold:26-069")));
r = await post({ ref: "O-AFTER1", items: ["26-069"], fulfillment: "pickup" }); T("after payment the unit can't be bought again", r.status === 409);
T("still sandbox only", !calls.some(c => c[1].includes("connect.squareup.com")));
r = await handle(new Request("https://w.example/checkout", { method: "OPTIONS" }), env); T("CORS preflight answered", r.status === 204 && r.headers.get("access-control-allow-origin") === "*");
r = await post({ ref: "bad2", items: ["26-069"], fulfillment: "pickup" }); T("errors carry CORS too", r.headers.get("access-control-allow-origin") === "*");
const savedFetch = globalThis.fetch; globalThis.fetch = async (u, o = {}) => String(u).startsWith("https://sce406.com/checkout.json") ? new Response("<!DOCTYPE html><html></html>", { headers: { "content-type": "text/html" } }) : savedFetch(u, o);
r = await post({ ref: "O-HTML01", items: ["26-070"], fulfillment: "pickup" }); T("site returns HTML for a missing file → no crash, checkout still works", r.status === 200 && !!(await r.json()).url);
globalThis.fetch = savedFetch;
for (const [n, v] of ok) console.log((v ? "PASS " : "FAIL ") + n); process.exit(ok.every(x => x[1]) ? 0 : 1);
