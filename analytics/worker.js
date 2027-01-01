import { MODEL_IDS } from "./models.js";
import { TRAIL_KEYS } from "./trails.js";
// RPM 2050 Digital Analytics – privacy-first counter (Engineering 02, Rob approved build Dec 28 2026 20:42).
// PREVIEW. Not deployed. Collects daily TOTALS only.
// Never stored: IP address, cookies, visitor IDs, user-agent string, GPS, full URLs or query strings.
// Endpoints:
//   POST /e        – add one event (sent by a.js with navigator.sendBeacon). Always answers 204.
//   GET  /stats    – daily totals for RPM, needs header "Authorization: Bearer <STATS_TOKEN>" (secret, set in Cloudflare).
//   GET  /health   – "ok"
// Storage: Cloudflare D1 (binding DB), table "daily" – see schema.sql.

export const SITES = {
  // id: allowed page origins. Add a future site here (one line) – nothing else changes.
  sce406:  ["https://sce406.com", "https://www.sce406.com"],
  rpm2050: ["https://rpm2050.com", "https://www.rpm2050.com"],
  timber406: ["https://timber406.com", "https://www.timber406.com", "https://timber406.pages.dev"],
  trails:  ["https://trails.sweeneycreek.com"],
};

// Events a page may send. Anything else is ignored.
export const EVENTS = new Set([
  "pageview",
  "product_view", "inquiry", "buy_click", "notify_signup",        // SCE406 / Timber406
  "trail_view", "map_open", "map_satellite", "near_me", "mark_car", // trail app (never the location itself)
  "offline_save", "store_click", "install",
]);

const MAX_BODY = 1024;
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|curl|wget|python|scrapy/i;
const clean = (v, n) => String(v ?? "").replace(/[^a-zA-Z0-9\-_/#.:]/g, "").slice(0, n);

// --- B1/B2 (Eng 04 review C-E04-0105): the worker itself enforces "never GPS, never full URLs, never query text". ---
// Pages are reduced to a known route shape; anything else becomes "/other". Items must be a short slug.
const UNIT_ID = /^\d{2}-\d{3}[a-z]?$/;                       // SCE406/Timber406 unit number: "26-041"
// C-E04-0106: every free-text part is checked against a CLOSED list. Nothing the visitor can type is stored.
// Known catalog model IDs (generated, tools/analytics_models.py) – the ONLY values kept after #model/, #buy/, #compare/.
const isModel = (v) => MODEL_IDS.has(v);
// SCE406 category names (catalog.js CATS, main). Update when a category is added.
export const CATS = new Set(["mini-skid-steers", "mini-excavators", "compact-loaders", "crawler-dumpers", "carts", "skid-attachments",
  "ex-attachments", "snow-pushers", "ground-protection", "tracks", "filter-kits", "trucks", "other"]);
// Trail app page names, trail keys and place keys (generated from the app's data, tools/analytics_trails.py).
const isTrail = (v) => TRAIL_KEYS.has(v);
// Inquiry lead sources: link codes Rob uses (docs/lead-to-sale-requirements-E01.md) + direct. Anything else is "other".
export const LEADS = new Set(["direct", "google", "facebook", "share", "link", "fb", "fbm", "qr", "qr-trailer"]);
export function leadSource(v) {
  if (LEADS.has(v)) return v;
  if (/^(www\.)?google\.[a-z.]+$/.test(v)) return "google";                 // referring site google.com, google.ca …
  if (/^([a-z]+\.)?facebook\.com$|^m-facebook-com$|^fb\.me$/.test(v)) return "facebook";
  return "other";
}
// SC-05-R2 item 4: only page paths a site really has are kept; anything else is stored as "/other".
export const PATHS = {
  sce406:    [/^\/$/, /^\/index\.html$/, /^\/passport\/?$/, /^\/passport\/\d{2}-\d{3}[a-z]?\/?$/],
  timber406: [/^\/$/, /^\/index\.html$/],
  rpm2050:   [/^\/$/, /^\/index\.html$/],
  trails:    [/^\/$/, /^\/index\.html$/, /^\/test\/?$/, /^\/test\/index\.html$/],
};
// Hash routes. names: the route names a site uses (null = any short slug, used by the trail app whose
// routes are trail keys such as #bass-creek). parts: routes that may carry a second part, and its shape.
export const ROUTES = {
  sce406:    { names: ["showroom", "model", "item", "cat", "shop", "request", "find", "compare", "buy", "top", "visit", "contact", "shipping",
                       "about", "faq", "parts", "track", "trip", "home", "instock", "order-blk"],
               parts: { item: UNIT_ID, buy: "model", model: "model", cat: "cat", compare: "models" } },
  timber406: { names: ["top", "main", "story", "work", "design", "process", "inquire", "craft", "projects", "legacy", "studio", "designs"], parts: {} },
  rpm2050:   { names: ["top", "main", "companies", "founder", "vision", "innovation", "contact", "motion", "values"], parts: {} },
  trails:    { names: "trail", parts: {} },  // the app's own page, trail and place keys only (TRAIL_KEYS); single-part routes
};

function partOk(rule, part) {
  if (rule === "cat") return CATS.has(part) ? part : "";
  if (rule === "model") return isModel(part) ? part : "";
  if (rule === "models") {                                     // #compare/a,b,c – every model must be known, else "/#compare"
    const list = part.split(",");
    return list.length >= 2 && list.length <= 4 && list.every(isModel) ? list.join(":") : "";
  }
  return rule.test(part) ? part : "";
}

export function safePage(raw, site) {
  let s = String(raw ?? "").split("?")[0];                   // cut any query string before anything else
  const i = s.indexOf("#");
  const path = (i < 0 ? s : s.slice(0, i)).toLowerCase() || "/";
  let hash = i < 0 ? "" : s.slice(i + 1).toLowerCase();
  try { hash = decodeURIComponent(hash); } catch { hash = ""; }
  const outPath = (PATHS[site] || []).some(re => re.test(path)) ? path.replace(/\/$/, "") || "/" : "/other";
  if (!hash) return outPath;
  const [name, part, ...rest] = hash.split("/");
  const R = ROUTES[site] || { names: [], parts: {} };
  const nameOk = R.names === "trail" ? isTrail(name || "") : (R.names || []).includes(name);
  if (!nameOk) return outPath + "#other";
  const rule = R.parts[name];
  const p = part && rule && !rest.length ? partOk(rule, part) : "";
  return outPath + "#" + name + (p ? "/" + p : "");
}

// Which item each event may carry. Events not listed here never store an item.
export const ITEM_RULE = { product_view: "product", buy_click: "product", inquiry: "lead",
                           trail_view: "trail", offline_save: "trail", store_click: "trail" };
export function safeItem(k, site, t) {
  const rule = ITEM_RULE[t];
  if (!rule) return "";
  const v = String(k ?? "").toLowerCase();
  if (rule === "lead") return site === "sce406" || site === "timber406" ? leadSource(v) : "";
  if (rule === "product") return (site === "sce406" || site === "timber406") && (isModel(v) || UNIT_ID.test(v)) ? v : "";
  if (rule === "trail") return site === "trails" && isTrail(v) ? v : "";
  return "";
}

export function device(ua) {
  if (/iPad|Tablet|Android(?!.*Mobile)/i.test(ua)) return "tablet";
  if (/Mobi|iPhone|Android/i.test(ua)) return "phone";
  return "desktop";
}

export function refHost(r, site) {
  if (!r) return "direct";
  try {
    const h = new URL(r).hostname.replace(/^www\./, "");
    if ((SITES[site] || []).some(o => new URL(o).hostname.replace(/^www\./, "") === h)) return "internal";
    if (/google\./.test(h)) return "google";
    if (/bing\.|duckduckgo\.|yahoo\./.test(h)) return "search-other";
    if (/facebook\.|fb\.|instagram\./.test(h)) return "facebook";
    return clean(h, 60) || "other";
  } catch { return "other"; }
}

// Turns one event into the daily-total rows it adds to. Returns [] when the event is dropped.
export function rowsFor(ev, req) {
  const { site, origin, ua, country, region, day } = req;
  if (!SITES[ev.s] || ev.s !== site) return [];
  if (!SITES[site].includes(origin)) return [];
  if (!EVENTS.has(ev.t)) return [];
  if (BOT.test(ua || "")) return [];
  const rows = [];
  const add = (metric, dim = "") => rows.push([day, site, metric, clean(dim, 120)]);
  if (ev.t === "pageview") {
    add("views");
    add("page", safePage(ev.p, site));
    add("source", refHost(ev.r, site));
    add("device", device(ua || ""));
    add("country", clean(country, 2) || "XX");
    if (country === "US" && region) add("us_state", clean(region, 3));
    if (ev.d === 1) { add("visitors_day"); add(ev.f === 1 ? "visitors_new" : "visitors_returning"); }
    if (ev.w === 1) add("visitors_week");
    if (ev.m === 1) add("visitors_month");
    if (ev.a === 1) add("standalone_views");          // opened as installed app
    if (ev.d === 1 && ev.a === 1) add("standalone_users_day");
  } else {
    add("event", ev.t);
    const item = safeItem(ev.k, site, ev.t);
    if (item) add("event_item", ev.t + ":" + item);  // e.g. trail_view:bass-creek, product_view:26-041
  }
  return rows;
}

const UPSERT = "INSERT INTO daily (day, site, metric, dim, n) VALUES (?1, ?2, ?3, ?4, 1) " +
               "ON CONFLICT(day, site, metric, dim) DO UPDATE SET n = n + 1";

export async function record(db, rows) {
  if (!rows.length) return 0;
  await db.batch(rows.map(r => db.prepare(UPSERT).bind(...r)));
  return rows.length;
}

function mtDay(now = new Date()) {
  // Business day in Montana time (America/Denver)
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver" }).format(now);
}

const NO_CONTENT = (origin) => {
  const h = { "Cache-Control": "no-store" };
  if (origin && Object.values(SITES).some(list => list.includes(origin))) { h["Access-Control-Allow-Origin"] = origin; h["Vary"] = "Origin"; }
  return new Response(null, { status: 204, headers: h });
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") return new Response("ok");

    if (url.pathname === "/e" && request.method === "POST") {
      const origin = request.headers.get("origin") || "";
      try {
        const len = Number(request.headers.get("content-length") || 0);
        if (len > MAX_BODY) return NO_CONTENT(origin);
        const text = (await request.text()).slice(0, MAX_BODY);
        const ev = JSON.parse(text);
        const cf = request.cf || {};
        const rows = rowsFor(ev, {
          site: ev.s, origin, ua: request.headers.get("user-agent") || "",
          country: cf.country || "", region: cf.regionCode || "", day: mtDay(),
        });
        await record(env.DB, rows);
      } catch { /* never break a page; drop bad input */ }
      return NO_CONTENT(origin);   // same answer whether counted or not; sets no cookies
    }

    if (url.pathname === "/stats" && request.method === "GET") {
      const auth = request.headers.get("authorization") || "";
      if (!env.STATS_TOKEN || auth !== "Bearer " + env.STATS_TOKEN) return new Response("forbidden", { status: 403 });
      const from = clean(url.searchParams.get("from"), 10), to = clean(url.searchParams.get("to"), 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return new Response("bad range", { status: 400 });
      const { results } = await env.DB.prepare(
        "SELECT day, site, metric, dim, n FROM daily WHERE day BETWEEN ?1 AND ?2 ORDER BY day, site, metric, dim"
      ).bind(from, to).all();
      return Response.json({ from, to, refreshedAt: new Date().toISOString(), rows: results },
                           { headers: { "Cache-Control": "no-store" } });
    }
    return new Response("not found", { status: 404 });
  },
};
