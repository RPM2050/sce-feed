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
const DIGITS4 = /\d{4,}/;                                   // long digit runs (coordinates, phone numbers, IDs) are never kept
const SLUG = /^[a-z][a-z0-9-]{0,39}$/;                      // starts with a letter: "bass-creek", "mini-skid-steers"
const UNIT_ID = /^\d{2}-\d{3}[a-z]?$/;                       // SCE406/Timber406 unit number: "26-041"
const okSlug = (v) => SLUG.test(v) && !DIGITS4.test(v);
// Per site: which hash routes may carry a second part, and what shape it must have. Routes not listed keep only their name.
export const ROUTES = {
  sce406:    { item: UNIT_ID, buy: UNIT_ID, model: "slug", cat: "slug", compare: "slug" },
  timber406: { item: UNIT_ID, project: "slug" },
  rpm2050:   {},
  trails:    { trail: "slug", area: "slug", guide: "slug" },   // "map", "near", "location" never take a second part
};
export const NO_ITEM = new Set(["near_me", "mark_car", "map_open", "map_satellite"]);  // location-type events: item always dropped

export function safePage(raw, site) {
  let s = String(raw ?? "").split("?")[0];                   // cut any query string before anything else
  const i = s.indexOf("#");
  const path = (i < 0 ? s : s.slice(0, i)).toLowerCase();
  const hash = i < 0 ? "" : s.slice(i + 1).toLowerCase();
  const segs = path.split("/").filter(Boolean);
  const unitSite = site === "sce406" || site === "timber406";
  const pathOk = segs.length <= 3 && segs.every(v => okSlug(v) || (unitSite && UNIT_ID.test(v)));
  const outPath = pathOk ? "/" + segs.join("/") : "/other";
  if (!hash) return outPath;
  const [name, part, ...rest] = hash.split("/");
  if (!okSlug(name || "")) return outPath + "#other";
  const rule = (ROUTES[site] || {})[name];
  if (part && rule && !rest.length && (rule === "slug" ? okSlug(part) : rule.test(part))) return outPath + "#" + name + "/" + part;
  return outPath + "#" + name;
}

export function safeItem(k, site, t) {
  if (NO_ITEM.has(t)) return "";
  const v = String(k ?? "").toLowerCase();
  if (okSlug(v)) return v;
  if ((site === "sce406" || site === "timber406") && UNIT_ID.test(v)) return v;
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
