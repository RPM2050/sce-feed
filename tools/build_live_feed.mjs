// Live sce406.com build step (cloudflare-site.yml): RPM's feed.json + Rob's published catalog (catalog-live.json) -> the site's feed.json.
// Usage: node tools/build_live_feed.mjs <rpm feed.json> <catalog-live.json> <out feed.json>
// - Products: exactly the published revision, normalised by the same code as the test site (catalog-norm.js); drafts never appear.
// - Stock is always RPM's current Listed set: a unit shows only while RPM's feed lists it in stock (the feed carries Listed units only).
//   A product left with no unit is no longer "In stock" (becomes Request availability) – never overstates stock. RPM inventory/sourcing kept as-is.
// - No catalog-live.json (or an empty one) -> feed.json is passed through unchanged (site works as today).
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
const { normCatalog } = createRequire(import.meta.url)("../catalog-norm.js");
// Content-first page sections (catalog-content.json, Eng 02 Dec 25): attached only to models in the published catalog (others ignored); malformed entries fail closed.
const C_KEYS = new Set(["benefits", "specGroups", "notShown", "fit", "related", "resources", "terms", "searchTerms", "applications", "fitLimits", "notFor"]), C_SRC = new Set(["plate", "owner", "offer", "rpm", "listing"]);
export function applyContent(cat, content) {
  const ids = new Set(cat.map(m => m.modelId)), C = (content && content.content) || {};
  const bad = (why) => { throw new Error("REFUSED: catalog-content " + why); };
  const txt = (v, where) => { const s = String(v ?? "").trim(); if (!s) bad(where + " empty"); if (/\$|https?:|www\./i.test(s)) bad(where + " has a price or link: " + s.slice(0, 40)); return s; };
  for (const [id, c] of Object.entries(C)) {
    // a product that is not (or no longer) published simply gets no content – never a blocked build
    for (const k of Object.keys(c)) if (!C_KEYS.has(k)) bad(id + " unknown field " + k);
    for (const b of c.benefits || []) { txt(b.t, id + " benefit"); txt(b.d, id + " benefit"); if (!C_SRC.has(b.src)) bad(id + " benefit without source"); }
    for (const g of c.specGroups || []) { txt(g.t, id + " group"); for (const r of g.rows || []) { txt(r.n, id + " spec"); txt(r.v, id + " spec"); if (r.note) txt(r.note, id + " note"); if (!C_SRC.has(r.src)) bad(id + " spec without source: " + r.n); } }
    for (const f of c.fit || []) { txt(f.name, id + " fit"); if (f.note) txt(f.note, id + " fit"); if (!C_SRC.has(f.src)) bad(id + " fit without source"); }
    for (const r of c.resources || []) { txt(r.t, id + " resource"); txt(r.d, id + " resource"); }
    for (const t of c.terms || []) txt(t, id + " term");
    for (const a of c.applications || []) { txt(a.t, id + " application"); if (a.note) txt(a.note, id + " application"); if (!C_SRC.has(a.src)) bad(id + " application without source"); }
    for (const f of (c.fitLimits || []).concat(c.notFor || [])) { txt(f.t || f.name, id + " limit"); if (f.d || f.note) txt(f.d || f.note, id + " limit"); if (!C_SRC.has(f.src)) bad(id + " limit without source"); }
    if (c.notShown) txt(c.notShown, id + " notShown");
  }
  return cat.map(m => C[m.modelId] ? { ...m, content: { ...C[m.modelId], related: (C[m.modelId].related || []).filter(r => ids.has(r.id)) } } : m);
}
// Website-owned products (catalog-website.json, Eng 02 Dec 26 – Rob approved the product pages; released only on Rob's go).
// Workshop products win on the same modelId; prices are never taken from this file – in-stock prices come from RPM's listing.
export function mergeWebsite(live, web, feed) {
  if (!web || !Array.isArray(web.catalog) || !web.catalog.length || web.test !== false) return { live, content: {} };
  const have = new Set(((live && live.catalog) || []).map(m => m.modelId)), inv = new Map((feed.inventory || []).map(i => [String(i.item), i]));
  const content = {}, add = [];
  for (const m0 of web.catalog) {
    if (have.has(m0.modelId)) continue;
    if ("price" in m0) throw new Error("REFUSED: catalog-website " + m0.modelId + " carries a price – prices come from RPM");
    const st = m0.availability && m0.availability.state;
    if (!["available_now", "notify", "arriving"].includes(st)) throw new Error("REFUSED: catalog-website " + m0.modelId + " state " + st + " is not released");
    const m = JSON.parse(JSON.stringify(m0)); if (m.content) { content[m.modelId] = m.content; delete m.content; }
    // G3 (Rob Dec 26): coming-soon products = already bought, on the way. Notify-only: no price, no reservation, no deposit, no date.
    if (st === "arriving") { if ((m.units || []).length) throw new Error("REFUSED: catalog-website " + m.modelId + " arriving must not list in-stock units");
      // Launch (Rob Dec 27): arrivingUnits = RPM item numbers already bought. As soon as RPM lists one in stock, the product shows In stock at RPM's price.
      const got = (m.arrivingUnits || []).map(String).filter(u => { const i = inv.get(u); return i && i.availability === "in_stock"; });
      if (got.length) { m.units = got.map(u => ({ unit: u, state: "sale_ready" })); m.availability = { state: "available_now" }; }
      else { m.incomingOnly = true; delete m.order; delete m.availability.date; delete m.availability.ownerApproved; }
      delete m.arrivingUnits; }
    if (m.availability.state === "available_now") {
      const ps = [...new Set((m.units || []).map(u => inv.get(String(u.unit || u))).filter(i => i && i.availability === "in_stock").map(i => Number(i.price)))];
      if (ps.length === 1 && ps[0] > 0) { m.price = ps[0]; m.availability.priceApproved = true; }
    }
    add.push(m);
  }
  return { live: { ...(live || { test: false, rev: 0 }), test: false, catalog: [...((live && live.catalog) || []), ...add] }, content };
}
export function build(feed, live, hold, content, web) {
  { const w = mergeWebsite(live, web, feed); live = w.live; content = { ...(content || {}), content: { ...((content && content.content) || {}), ...w.content } }; }
  const H = new Set(Object.keys((hold && hold.hold) || {}));
  for (const [it, pr] of Object.entries((hold && hold.price) || {})) {   // Rob-approved price must match RPM, else fail closed
    const row = (feed.inventory || []).find(i => String(i.item) === it);
    if (row && Number(row.price) !== Number(pr)) H.add(it);
  }
  if (H.size) feed = { ...feed, inventory: (feed.inventory || []).filter(i => !H.has(String(i.item))) };   // fail closed: unresolved items stay off
  // Launch (Rob Dec 27): seasonal promo labels (Christmas / holiday) come off the public site; the RPM price itself is kept unchanged
  feed = { ...feed, inventory: (feed.inventory || []).map(i => (/christmas|holiday|xmas/i.test(String(i.promo || "") + " " + String(i.promoType || ""))) ? Object.fromEntries(Object.entries(i).filter(([k]) => !["promo", "promoType", "promoStart"].includes(k))) : i) };
  // Rob Dec 18 21:24: no special-order / lead-time promise unless a confirmed supplier exists -> RPM sourcing lines carry none on the live site
  const PUB = ["family", "name", "kind", "fuel", "newest", "available"];   // Rob Dec 19: auction/supplier data private – also guards an old feed.json
  feed = { ...feed, sourcing: (feed.sourcing || []).map(f => Object.fromEntries(Object.entries(f).filter(([k]) => PUB.includes(k)))),
           notes: String(feed.notes || "").replace(/\s*Sourcing counts[^.]*\./i, "") };
  if (!live || !Array.isArray(live.catalog) || !live.catalog.length || live.test !== false) return { out: feed, note: "no published catalog" + (H.size ? `; held off: ${[...H].join(", ")}` : "") };
  const listed = new Set((feed.inventory || []).filter(i => i && i.item && i.availability === "in_stock").map(i => String(i.item)));
  const cat = normCatalog(live).map(m => {
    if (!m.inStock.length) return m;
    m.inStock = m.inStock.filter(u => listed.has(u));
    // An in-stock product without its own photos shows the photos of its Listed units (same public photos as the item pages)
    if (!(m.photos || []).some(p => p && p.url)) for (const u of m.inStock) {
      const ph = ((feed.inventory || []).find(i => String(i.item) === u) || {}).photos || [];
      if (ph.length) { m.photos = ph.map(p => ({ url: p.url, w: p.w, h: p.h })); break; }
    }
    const a = m.availability;
    if (a.state === "available_now") { a.quantity = m.inStock.length; if (!m.inStock.length) { m.availability = { state: "notify" }; m.price = null; delete m.order; } }
    return m;
  });
  const out = { ...feed, catalog: applyContent(cat, content), catalogSource: "workshop", catalogRev: live.rev, catalogPublished: live.published || "" };
  const lost = cat.filter(m => m.availability.state === "notify" && (live.catalog.find(x => x.modelId === m.modelId) || {}).availability?.state === "available_now").map(m => m.modelId);
  return { out, note: `catalog rev ${live.rev}: ${cat.length} products` + (lost.length ? `; no Listed unit in RPM feed now: ${lost.join(", ")}` : "") };
}
if (process.argv[1] && process.argv[1].endsWith("build_live_feed.mjs")) {
  const [, , fp, cp, op, hp, ccp, wcp] = process.argv;
  const feed = JSON.parse(readFileSync(fp, "utf8")), live = existsSync(cp) ? JSON.parse(readFileSync(cp, "utf8")) : null;
  if (!hp || !existsSync(hp)) { console.error("REFUSED: launch hold file missing"); process.exit(1); }
  const hold = JSON.parse(readFileSync(hp, "utf8"));
  if (!hold || typeof hold.hold !== "object") { console.error("REFUSED: launch hold file invalid"); process.exit(1); }
  const content = ccp && existsSync(ccp) ? JSON.parse(readFileSync(ccp, "utf8")) : null;
  const web = wcp && existsSync(wcp) ? JSON.parse(readFileSync(wcp, "utf8")) : null;
  let r; try { r = build(feed, live, hold, content, web); } catch (e) { console.error(String(e.message || e)); process.exit(1); }
  const { out, note } = r;
  writeFileSync(op, JSON.stringify(out)); console.log(note);
}
