// Tests for the analytics Worker using a local SQLite stand-in for Cloudflare D1.
// Run: node analytics/test_worker.mjs
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import worker, { rowsFor, device, refHost, safePage } from "./worker.js";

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
  await post2({ s: "trails", t: "pageview", p: "/#trail/bass-creek", d: 0 }, T);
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
  t("B1: trails pages reduced to known routes", JSON.stringify(stored("trails", "page")) === JSON.stringify(["/", "/#map", "/#near", "/#trail", "/#trail/bass-creek", "/other"]));
  t("B1: sce406 pages reduced to known routes", JSON.stringify(stored("sce406", "page")) === JSON.stringify(["/#cat/mini-skid-steers", "/#item", "/#item/26-041"]));
  t("B1: normal items still counted", JSON.stringify(stored("trails", "event_item")) === JSON.stringify(["trail_view:bass-creek"]) && JSON.stringify(stored("sce406", "event_item")) === JSON.stringify(["product_view:26-041"]));
  t("B1: events still counted even when their item is dropped", rows.find(r => r.site === "trails" && r.metric === "event" && r.dim === "near_me")?.n === 1 && rows.find(r => r.site === "sce406" && r.metric === "event" && r.dim === "inquiry")?.n === 1);
  t("B2: no trails route can carry a location (map/near take no second part)", safePage("/#map/anything-here", "trails") === "/#map" && safePage("/#near/bass-creek", "trails") === "/#near");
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
