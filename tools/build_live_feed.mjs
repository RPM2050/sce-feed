// Live sce406.com build step (cloudflare-site.yml): RPM's feed.json + Rob's published catalog (catalog-live.json) -> the site's feed.json.
// Usage: node tools/build_live_feed.mjs <rpm feed.json> <catalog-live.json> <out feed.json>
// - Products: exactly the published revision, normalised by the same code as the test site (catalog-norm.js); drafts never appear.
// - Stock is always RPM's current Listed set: a unit shows only while RPM's feed lists it in stock (the feed carries Listed units only).
//   A product left with no unit is no longer "In stock" (becomes Request availability) – never overstates stock. RPM inventory/sourcing kept as-is.
// - No catalog-live.json (or an empty one) -> feed.json is passed through unchanged (site works as today).
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
const { normCatalog } = createRequire(import.meta.url)("../catalog-norm.js");
export function build(feed, live, hold) {
  // C-0405-E02: public Coming soon list – whitelisted fields only, controlled wording, master switch passes through only when RPM sends true.
  { const CS_KEYS = ["itemNo", "title", "category", "price", "photos", "description", "availability"], CS_TEXT = ["arriving_soon", "arriving_january", "arriving_february", "arriving_spring"];
    const cs = Array.isArray(feed.comingSoon) ? feed.comingSoon.filter(u => u && u.itemNo && u.title && CS_TEXT.includes(u.availability))
      .map(u => Object.fromEntries(CS_KEYS.filter(k => k in u).map(k => [k, k === "photos" ? (u.photos || []).filter(p => /^https:\/\/sce406\.com\/photos\//.test(String(p))).slice(0, 3) : k === "price" ? (Number(u.price) > 0 ? Number(u.price) : null) : String(u[k]).slice(0, 400)]))) : [];
    feed = { ...feed, comingSoon: cs, comingSoonOn: feed.comingSoonOn === true && cs.length > 0 }; }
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
  const out = { ...feed, catalog: cat, catalogSource: "workshop", catalogRev: live.rev, catalogPublished: live.published || "" };
  const lost = cat.filter(m => m.availability.state === "notify" && (live.catalog.find(x => x.modelId === m.modelId) || {}).availability?.state === "available_now").map(m => m.modelId);
  return { out, note: `catalog rev ${live.rev}: ${cat.length} products` + (lost.length ? `; no Listed unit in RPM feed now: ${lost.join(", ")}` : "") };
}
if (process.argv[1] && process.argv[1].endsWith("build_live_feed.mjs")) {
  const [, , fp, cp, op, hp] = process.argv;
  const feed = JSON.parse(readFileSync(fp, "utf8")), live = existsSync(cp) ? JSON.parse(readFileSync(cp, "utf8")) : null;
  if (!hp || !existsSync(hp)) { console.error("REFUSED: launch hold file missing"); process.exit(1); }
  const hold = JSON.parse(readFileSync(hp, "utf8"));
  if (!hold || typeof hold.hold !== "object") { console.error("REFUSED: launch hold file invalid"); process.exit(1); }
  const { out, note } = build(feed, live, hold);
  writeFileSync(op, JSON.stringify(out)); console.log(note);
}
