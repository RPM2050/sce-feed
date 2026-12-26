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
const C_KEYS = new Set(["benefits", "specGroups", "notShown", "fit", "related", "resources", "terms", "searchTerms"]), C_SRC = new Set(["plate", "owner", "offer", "rpm"]);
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
    if (c.notShown) txt(c.notShown, id + " notShown");
  }
  return cat.map(m => C[m.modelId] ? { ...m, content: { ...C[m.modelId], related: (C[m.modelId].related || []).filter(r => ids.has(r.id)) } } : m);
}
export function build(feed, live, hold, content) {
  const H = new Set(Object.keys((hold && hold.hold) || {}));
  for (const [it, pr] of Object.entries((hold && hold.price) || {})) {   // Rob-approved price must match RPM, else fail closed
    const row = (feed.inventory || []).find(i => String(i.item) === it);
    if (row && Number(row.price) !== Number(pr)) H.add(it);
  }
  if (H.size) feed = { ...feed, inventory: (feed.inventory || []).filter(i => !H.has(String(i.item))) };   // fail closed: unresolved items stay off
  // Rob Dec 18 21:24: no special-order / lead-time promise unless a confirmed supplier exists -> RPM sourcing lines carry none on the live site
  const PUB = ["family", "name", "kind", "fuel", "newest", "available"];   // Rob Dec 19: auction/supplier data private – also guards an old feed.json
  feed = { ...feed, sourcing: (feed.sourcing || []).map(f => Object.fromEntries(Object.entries(f).filter(([k]) => PUB.includes(k)))),
           notes: String(feed.notes || "").replace(/\s*Sourcing counts[^.]*\./i, "") };
  if (!live || !Array.isArray(live.catalog) || !live.catalog.length || live.test !== false) return { out: feed, note: "no published catalog" + (H.size ? `; held off: ${[...H].join(", ")}` : "") };
  const listed = new Set((feed.inventory || []).filter(i => i && i.item && i.availability === "in_stock").map(i => String(i.item)));
  const cat = normCatalog(live).map(m => {
    if (!m.inStock.length) return m;
    m.inStock = m.inStock.filter(u => listed.has(u));
    const a = m.availability;
    if (a.state === "available_now") { a.quantity = m.inStock.length; if (!m.inStock.length) { m.availability = { state: "notify" }; m.price = null; delete m.order; } }
    return m;
  });
  const out = { ...feed, catalog: applyContent(cat, content), catalogSource: "workshop", catalogRev: live.rev, catalogPublished: live.published || "" };
  const lost = cat.filter(m => m.availability.state === "notify" && (live.catalog.find(x => x.modelId === m.modelId) || {}).availability?.state === "available_now").map(m => m.modelId);
  return { out, note: `catalog rev ${live.rev}: ${cat.length} products` + (lost.length ? `; no Listed unit in RPM feed now: ${lost.join(", ")}` : "") };
}
if (process.argv[1] && process.argv[1].endsWith("build_live_feed.mjs")) {
  const [, , fp, cp, op, hp, ccp] = process.argv;
  const feed = JSON.parse(readFileSync(fp, "utf8")), live = existsSync(cp) ? JSON.parse(readFileSync(cp, "utf8")) : null;
  if (!hp || !existsSync(hp)) { console.error("REFUSED: launch hold file missing"); process.exit(1); }
  const hold = JSON.parse(readFileSync(hp, "utf8"));
  if (!hold || typeof hold.hold !== "object") { console.error("REFUSED: launch hold file invalid"); process.exit(1); }
  const content = ccp && existsSync(ccp) ? JSON.parse(readFileSync(ccp, "utf8")) : null;
  let r; try { r = build(feed, live, hold, content); } catch (e) { console.error(String(e.message || e)); process.exit(1); }
  const { out, note } = r;
  writeFileSync(op, JSON.stringify(out)); console.log(note);
}
