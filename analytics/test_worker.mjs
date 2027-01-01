// Tests for the analytics Worker using a local SQLite stand-in for Cloudflare D1.
// Run: node analytics/test_worker.mjs
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import worker, { rowsFor, device, refHost, safePage, safeItem } from "./worker.js";

let pass = 0, fail = 0;
const t = (name, ok) => { ok ? pass++ : fail++; console.log((ok ? "PASS " : "FAIL ") + name); };

// --- tiny D1 stand-in ---
function fakeD1() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
  const stmt = (sql) => ({ sql, args: [], bind(...a) { return { ...this, args: a }; },
    async run() { db.prepare(this.sql).run(...this.args); },
    async all() { return { results: db.prepare(this.sql).all(...this.args) }; } });
  return { raw: db, prepare: stmt, async batch(list) { for (const s of list) await s.run(); } };
}
const env = { DB: fakeD1(), STATS_TOKEN: "test-token-123" };
const UA_PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605 Mobile/15E148 Safari/604.1";
const post = (body, { origin = "https://sce406.com", ua = UA_PHONE, cf = { country: "US", regionCode: "MT" }, raw } = {}) => {
  const r = new Request("https://a.example/e", { method: "POST", body: raw ?? JSON.stringify(body),
    headers: { origin, "user-agent": ua, "content-type": "text/plain", "x-forwarded-for": "203.0.113.9", cookie: "x=1" } });
  Object.defineProperty(r, "cf", { value: cf });
  return worker.fetch(r, env);
};
const count = (metric, dim = "") => (env.DB.raw.prepare("SELECT COALESCE(SUM(n),0) n FROM daily WHERE metric=? AND dim=?").get(metric, dim)).n;

// --- unit ---
t("device: iPhone = phone", device(UA_PHONE) === "phone");
t("device: iPad = tablet", device("Mozilla/5.0 (iPad; CPU OS 17_0)") === "tablet");
t("device: Windows = desktop", device("Mozilla/5.0 (Windows NT 10.0; Win64; x64)") === "desktop");
t("source: google", refHost("https://www.google.com/", "sce406") === "google");
t("source: facebook", refHost("https://m.facebook.com/", "sce406") === "facebook");
t("source: own site = internal", refHost("https://www.sce406.com/x", "sce406") === "internal");
t("source: none = direct", refHost("", "sce406") === "direct");

// --- end to end ---
let res = await post({ s: "sce406", t: "pageview", p: "/#item/26-041", r: "https://www.google.com", d: 1, w: 1, m: 1, f: 1, a: 0 });
t("answers 204, no body", res.status === 204);
t("sets no cookie", !res.headers.get("set-cookie"));
t("CORS only echoes allowed site", res.headers.get("access-control-allow-origin") === "https://sce406.com");
t("view counted", count("views") === 1);
t("page counted with hash route", count("page", "/#item/26-041") === 1);
t("source google", count("source", "google") === 1);
t("device phone", count("device", "phone") === 1);
t("country US + state MT", count("country", "US") === 1 && count("us_state", "MT") === 1);
t("daily/new visitor counted", count("visitors_day") === 1 && count("visitors_new") === 1);

await post({ s: "sce406", t: "pageview", p: "/", d: 0, w: 0, m: 0, f: 0 });
t("same visitor again: view +1, visitor not double counted", count("views") === 2 && count("visitors_day") === 1);

await post({ s: "sce406", t: "product_view", k: "26-041" });
t("custom event counted with item", count("event", "product_view") === 1 && count("event_item", "product_view:26-041") === 1);

await post({ s: "trails", t: "trail_view", k: "bass-creek" }, { origin: "https://trails.sweeneycreek.com" });
await post({ s: "trails", t: "pageview", p: "/", d: 1, a: 1, f: 0 }, { origin: "https://trails.sweeneycreek.com" });
t("trail event counted", count("event_item", "trail_view:bass-creek") === 1);
t("installed-app use counted", count("standalone_views") === 1 && count("standalone_users_day") === 1 && count("visitors_returning") === 1);

// --- refusals (all still answer 204) ---
const before = env.DB.raw.prepare("SELECT SUM(n) n FROM daily").get().n;
res = await post({ s: "sce406", t: "pageview", p: "/" }, { origin: "https://evil.example" });
t("wrong origin dropped (still 204, no CORS)", res.status === 204 && !res.headers.get("access-control-allow-origin"));
await post({ s: "trails", t: "pageview", p: "/" }, { origin: "https://sce406.com" });
await post({ s: "sce406", t: "steal_data", k: "x" });
await post({ s: "nosite", t: "pageview" });
await post({ s: "sce406", t: "pageview" }, { ua: "Googlebot/2.1 (+http://www.google.com/bot.html)" });
res = await post(null, { raw: "not json{{" });
t("garbage answered 204", res.status === 204);
await post(null, { raw: JSON.stringify({ s: "sce406", t: "pageview", p: "x".repeat(5000) }) });
const after = env.DB.raw.prepare("SELECT SUM(n) n FROM daily").get().n;
t("site mismatch, unknown event/site, bot, garbage and oversize all dropped", after === before);

await post({ s: "sce406", t: "pageview", p: "/x?email=a@b.com&gps=46.6,-114.1<script>", d: 0 });
const pages = env.DB.raw.prepare("SELECT dim FROM daily WHERE metric='page'").all().map(r => r.dim);
t("query strings / odd characters cannot be stored", pages.every(p => /^[a-zA-Z0-9\-_/#.:]*$/.test(p)) && !pages.some(p => p.includes("@")));

// --- B1/B2 (Eng 04, C-E04-0105): coordinates and query text are dropped where the data is stored ---
// Fresh database so this proves exactly what these posts store.
{
  const env2 = { DB: fakeD1(), STATS_TOKEN: "x" };
  const post2 = (body, origin) => { const r = new Request("https://a.example/e", { method: "POST", body: JSON.stringify(body),
    headers: { origin, "user-agent": UA_PHONE, "content-type": "text/plain" } }); Object.defineProperty(r, "cf", { value: { country: "US", regionCode: "MT" } }); return worker.fetch(r, env2); };
  const T = "https://trails.sweeneycreek.com", S = "https://sce406.com";
  // Eng 04's exact test values
  await post2({ s: "trails", t: "pageview", p: "/#map/46.51234-114.0812", d: 0 }, T);
  await post2({ s: "trails", t: "near_me", k: "46.51234-114.0812" }, T);
  await post2({ s: "sce406", t: "pageview", p: "/#item/26-041?email=a@b.com&lat=46.5&lon=-114.1", d: 0 }, S);
  await post2({ s: "sce406", t: "pageview", p: "/#item/26-041emailab.comlat46.5-114.1", d: 0 }, S);
  // more ways a location or query could arrive
  await post2({ s: "trails", t: "pageview", p: "/46.51234/-114.0812", d: 0 }, T);
  await post2({ s: "trails", t: "pageview", p: "/?lat=46.51234&lng=-114.0812#trail/bass-creek", d: 0 }, T);
  await post2({ s: "trails", t: "pageview", p: "/#trail/bass-creek/46.51234-114.0812", d: 0 }, T);
  await post2({ s: "trails", t: "pageview", p: "/#near/4651234-1140812", d: 0 }, T);
  await post2({ s: "trails", t: "trail_view", k: "4651234-1140812" }, T);
  await post2({ s: "trails", t: "mark_car", k: "parked-at-bass-creek" }, T);
  await post2({ s: "trails", t: "map_open", k: "46.5-114.1" }, T);
  await post2({ s: "sce406", t: "inquiry", k: "bob@example.com" }, S);
  // normal use still counts exactly
  await post2({ s: "trails", t: "pageview", p: "/#bass-creek", d: 0 }, T);
  await post2({ s: "trails", t: "trail_view", k: "bass-creek" }, T);
  await post2({ s: "sce406", t: "pageview", p: "/#item/26-041", d: 0 }, S);
  await post2({ s: "sce406", t: "product_view", k: "26-041" }, S);
  await post2({ s: "sce406", t: "pageview", p: "/#cat/mini-skid-steers", d: 0 }, S);
  const rows = env2.DB.raw.prepare("SELECT site, metric, dim, n FROM daily").all();
  const dump = JSON.stringify(rows);
  const stored = (site, metric) => rows.filter(r => r.site === site && r.metric === metric).map(r => r.dim).sort();
  t("B1: no coordinate digits stored (46.5 / 46512 / 114.0 / 11408)", !/46\.?5|114\.?0|4651|1140|114\.1/.test(dump));
  t("B1: no query text stored (email, lat, lon, lng, @, ?, =)", !/email|lat|lon|lng|@|\?|=|example/.test(dump));
  t("B1: location events never store an item", rows.every(r => r.metric !== "event_item" || !/^(near_me|mark_car|map_open|map_satellite):/.test(r.dim)));
  t("B1: trails pages reduced to known routes", JSON.stringify(stored("trails", "page")) === JSON.stringify(["/", "/#bass-creek", "/#map", "/#near", "/#other", "/other"]));
  t("B1: sce406 pages reduced to known routes", JSON.stringify(stored("sce406", "page")) === JSON.stringify(["/#cat/mini-skid-steers", "/#item", "/#item/26-041"]));
  t("B1: normal items still counted", JSON.stringify(stored("trails", "event_item")) === JSON.stringify(["trail_view:bass-creek"]) && JSON.stringify(stored("sce406", "event_item")) === JSON.stringify(["inquiry:other", "product_view:26-041"]));
  t("B1: events still counted even when their item is dropped", rows.find(r => r.site === "trails" && r.metric === "event" && r.dim === "near_me")?.n === 1 && rows.find(r => r.site === "sce406" && r.metric === "event" && r.dim === "inquiry")?.n === 1);
  t("B2: no trails route can carry a location (map/near take no second part)", safePage("/#map/anything-here", "trails") === "/#map" && safePage("/#near/bass-creek", "trails") === "/#near");
}

// --- SC-05-R2: every catalog model ID survives #model/, #buy/ and product_view; location block unchanged ---
{
  const { MODEL_IDS } = await import("./models.js");
  const ids = new Set(MODEL_IDS);
  for (const f of ["../catalog-live.json", "../catalog-website.json"])
    for (const m of JSON.parse(readFileSync(new URL(f, import.meta.url), "utf8")).catalog) ids.add(m.modelId.toLowerCase());
  const env3 = { DB: fakeD1(), STATS_TOKEN: "x" };
  const post3 = (body) => { const r = new Request("https://a.example/e", { method: "POST", body: JSON.stringify(body),
    headers: { origin: "https://sce406.com", "user-agent": UA_PHONE, "content-type": "text/plain" } }); Object.defineProperty(r, "cf", { value: { country: "US", regionCode: "MT" } }); return worker.fetch(r, env3); };
  for (const id of ids) {
    await post3({ s: "sce406", t: "pageview", p: "/#model/" + id, d: 0 });
    await post3({ s: "sce406", t: "pageview", p: "/#buy/" + id, d: 0 });
    await post3({ s: "sce406", t: "product_view", k: id });
  }
  const got = (metric) => new Set(env3.DB.raw.prepare("SELECT dim FROM daily WHERE metric=?").all(metric).map(r => r.dim));
  const pages = got("page"), items = got("event_item");
  const lost = [...ids].filter(id => !pages.has("/#model/" + id) || !pages.has("/#buy/" + id) || !items.has("product_view:" + id));
  t(`SC-05-R2: all ${ids.size} catalog model IDs kept on #model/, #buy/ and product_view` + (lost.length ? " – lost: " + lost.join(", ") : ""), lost.length === 0 && ids.size >= 23);
  t("SC-05-R2: the six digit-run names are kept (1050k, ssl1200/1300/1500, e350-2010, f350-2015)",
    ["sdlool-1050k-skid", "sdlanch-ssl1200-skid", "sdlanch-ssl1300-skid", "sdlanch-ssl1500-skid", "ford-e350-cutaway-2010", "ford-f350-dually-2015"].every(id => pages.has("/#model/" + id) && items.has("product_view:" + id)));
  t("SC-05-R2: #compare/ with two or three known models is kept (a,b and %2C forms)",
    safePage("/#compare/sdlool-1050k-skid,arteer-qb480-skid", "sce406") === "/#compare/sdlool-1050k-skid:arteer-qb480-skid" &&
    safePage("/#compare/ats-t460-skid%2Carteer-qb480-skid%2Csdlool-1050k-skid", "sce406") === "/#compare/ats-t460-skid:arteer-qb480-skid:sdlool-1050k-skid");
  t("SC-05-R2: #compare/ with an unknown or location-like part keeps only the route name",
    safePage("/#compare/sdlool-1050k-skid,4651234-1140812", "sce406") === "/#compare" && safePage("/#compare/46.5-114.1", "sce406") === "/#compare");
  t("SC-05-R2: unknown digit-run names still dropped (only known IDs pass)",
    safePage("/#model/n4651234-w1140812", "sce406") === "/#model" && safeItem("n4651234-w1140812", "sce406", "product_view") === "");
  t("SC-05-R2 item 4: made-up page paths stored as /other",
    safePage("/rob-allen-gmail-com", "sce406") === "/other" && safePage("/n46-512/w114-081", "trails") === "/other" && safePage("/rob-allen-gmail-com", "rpm2050") === "/other");
  t("SC-05-R2 item 4: made-up hash names on SCE406, RPM2050 and Timber406 stored as #other",
    safePage("/#rob-allen-gmail-com", "sce406") === "/#other" && safePage("/#n46-512", "rpm2050") === "/#other" && safePage("/#bob-example-com", "timber406") === "/#other");
  t("real pages still kept (paths and anchors on all four sites)",
    safePage("/passport/26-041", "sce406") === "/passport/26-041" && safePage("/#cat/mini-skid-steers", "sce406") === "/#cat/mini-skid-steers" &&
    safePage("/#motion", "rpm2050") === "/#motion" && safePage("/#story", "timber406") === "/#story" &&
    safePage("/#bass-creek", "trails") === "/#bass-creek" && safePage("/test/#map", "trails") === "/test#map");
}

// --- C-E04-0106 change 5: post every free-word string Eng 04 found stored, read the table back, expect none of them ---
{
  const E = { sce406: "https://sce406.com", trails: "https://trails.sweeneycreek.com", timber406: "https://timber406.com", rpm2050: "https://rpm2050.com" };
  const pv = (s, p) => post({ s, t: "pageview", p, r: "", d: 0, w: 0, m: 0, f: 0, a: 0 }, { origin: E[s] });
  const ev = (s, t, k) => post({ s, t, k }, { origin: E[s] });
  for (const p of ["/#model/rob-allen", "/#compare/sdlanch-ssl1200-skid,rob", "/#compare/sdlanch-ssl1200-skid%2Crob", "/#buy/john-smith-406-646",
                   "/#cat/jane-doe", "/#rob-allen-gmail-com", "/#model/n46-512-w114-081", "/#cat/lat-46-512-lon-114-081"]) await pv("sce406", p);
  for (const p of ["/#rob-allen-gmail-com", "/#n46-512-w114-081", "/#lat-46-512-lon-114-081", "/test/#jane-doe-phone-406", "/#map/46.512,-114.081"]) await pv("trails", p);
  for (const p of ["/#rob-allen", "/#n46-512-w114-081"]) { await pv("timber406", p); await pv("rpm2050", p); }
  for (const [t, k] of [["product_view", "rob-allen"], ["buy_click", "john-smith-406-646"], ["inquiry", "rob-allen"], ["inquiry", "jane-doe-406.example"],
                        ["product_view", "n46-512-w114-081"], ["notify_signup", "rob-allen-gmail-com"]]) await ev("sce406", t, k);
  for (const [t, k] of [["product_view", "rob-allen"], ["inquiry", "rob-allen"]]) await ev("timber406", t, k);
  for (const [t, k] of [["trail_view", "n46-512-w114-081"], ["trail_view", "lat-46-512-lon-114-081"], ["offline_save", "jane-doe-phone-406"],
                        ["store_click", "rob-allen"], ["trail_view", "rob-allen-gmail-com"], ["near_me", "46.512,-114.081"], ["mark_car", "n46-512"]]) await ev("trails", t, k);
  const dims = env.DB.raw.prepare("SELECT DISTINCT dim FROM daily WHERE metric IN ('page','event_item')").all().map(r => r.dim);
  const WORDS = ["rob", "allen", "gmail", "john", "smith", "jane", "doe", "phone", "n46", "lat-", "512", "114", "081", "406-646", "example"];
  const leaked = dims.filter(d => WORDS.some(w => d.includes(w)));
  t("C-E04-0106 (5): none of Eng 04's free-word strings is stored as a page or item" + (leaked.length ? " – LEAKED " + leaked.join(", ") : ""), leaked.length === 0);
  const has = (metric, dim) => count(metric, dim) > 0;
  t("C-E04-0106 (1): unknown #model/, #buy/ and #compare/ parts keep only the route name",
    has("page", "/#model") && has("page", "/#buy") && has("page", "/#compare") && safePage("/#compare/sdlanch-ssl1200-skid,rob", "sce406") === "/#compare");
  t("C-E04-0106 (2): #cat/ keeps only real SCE406 categories",
    safePage("/#cat/jane-doe", "sce406") === "/#cat" && safePage("/#cat/crawler-dumpers", "sce406") === "/#cat/crawler-dumpers");
  t("C-E04-0106 (4): product items are model IDs or unit numbers only; inquiry item is a fixed lead source",
    safeItem("rob-allen", "sce406", "product_view") === "" && safeItem("sdlool-1050k-skid", "sce406", "buy_click") === "sdlool-1050k-skid" &&
    safeItem("26-041", "timber406", "product_view") === "26-041" && has("event_item", "inquiry:other") &&
    ["direct", "fb", "qr-trailer", "share", "link"].every(k => safeItem(k, "sce406", "inquiry") === k) &&
    safeItem("www.google.com", "sce406", "inquiry") === "google" && safeItem("m.facebook.com", "sce406", "inquiry") === "facebook" &&
    safeItem("notify-me", "sce406", "notify_signup") === "");
  const { TRAIL_KEYS } = await import("./trails.js");
  const tk = [...TRAIL_KEYS];
  t(`C-E04-0106 (3): all ${tk.length} real trail-app keys kept as pages and as trail_view / offline_save items (SC-05-KEYS list)`,
    tk.length === 436 && tk.every(k => safePage("/#" + k, "trails") === "/#" + k && safeItem(k, "trails", "trail_view") === k && safeItem(k, "trails", "offline_save") === k) &&
    safePage("/#trail-sl7777-B", "trails") === "/#trail-sl7777-b" && safePage("/#place-fas-39754519", "trails") === "/#place-fas-39754519");
  t("C-E04-0106 (3): unlisted trail-app names stored as #other (incl. near-miss keys and trail-notes, which is website only)",
    safePage("/#bass-creek-2", "trails") === "/#other" && safePage("/#place-fas-39754520x", "trails") === "/#other" &&
    safePage("/#trail-notes", "trails") === "/#other" && safePage("/#trail/bass-creek", "trails") === "/#other");
  t("C-E04-0106 (3): trail items only from the app's key list; location events never carry an item",
    safeItem("n46-512-w114-081", "trails", "trail_view") === "" && safeItem("jane-doe-phone-406", "trails", "offline_save") === "" &&
    safeItem("bass-creek", "sce406", "trail_view") === "" && safeItem("bass-creek", "trails", "near_me") === "");
}

// --- nothing personal is stored ---
const all = JSON.stringify(env.DB.raw.prepare("SELECT * FROM daily").all());
t("no IP, user-agent or cookie in storage", !all.includes("203.0.113") && !all.includes("iPhone") && !all.includes("x=1"));
const cols = env.DB.raw.prepare("PRAGMA table_info(daily)").all().map(c => c.name).join(",");
t("table holds only day/site/metric/dim/n", cols === "day,site,metric,dim,n");

// --- stats endpoint ---
const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver" }).format(new Date());
const get = (auth, q = `from=${day}&to=${day}`) => worker.fetch(new Request("https://a.example/stats?" + q, { headers: auth ? { authorization: auth } : {} }), env);
t("stats refused without token", (await get()).status === 403);
t("stats refused with wrong token", (await get("Bearer nope")).status === 403);
t("stats rejects bad dates", (await get("Bearer test-token-123", "from=1;drop&to=x")).status === 400);
const s = await (await get("Bearer test-token-123")).json();
t("stats returns rows + refreshedAt", Array.isArray(s.rows) && s.rows.length > 5 && !!s.refreshedAt);
t("unknown path 404", (await worker.fetch(new Request("https://a.example/admin"), env)).status === 404);

console.log(`${pass} / ${pass + fail}`);
process.exit(fail ? 1 : 0);
