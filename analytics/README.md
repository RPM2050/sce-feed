# RPM 2050 Digital Analytics – counter (preview)

Owner: Engineering 02. Approved to build in preview by Rob, Dec 28 2026 20:42 (Hub C-0414/C-0415). **Not deployed. Not counting anyone.**

## What it is
- `a.js` – about 1.3 KB (compressed) page script. Sends one anonymous event per page view (hash routes included) plus named events.
- `worker.js` – Cloudflare Worker that adds each event to **daily totals** in D1 (`schema.sql`). Answers 204 to everything, sets no cookies.
- `/stats` – read-only daily totals for RPM, behind a secret token.

## Never collected or stored
IP address · cookies · visitor or device IDs · user-agent string · fingerprints · GPS or map positions · full URLs or query strings · form contents.
Country and US state come from Cloudflare's network, not from the visitor's device. Global Privacy Control and Do Not Track switch the script off.

The worker enforces this itself (Eng 04 B1/B2 C-E04-0105, free-word fix C-E04-0106, Jan 1 2027). **Nothing a visitor types can be stored: every page part and item is checked against a closed list, and anything not on it is dropped to the route name, `#other`, `/other` or no item.**
- Page paths: only those in `PATHS` (worker.js), else `/other`. Addresses are cut at `?` first.
- Hash names: SCE406, Timber406 and RPM2050 – only the names in `ROUTES`, else `#other`. Trail app – only the app's own page, trail and place keys in `analytics/trails.js`, else `#other`.
- Second parts: `#model/`, `#buy/` and every `#compare/` model – only catalog model IDs in `analytics/models.js` (else `/#model`, `/#buy`, `/#compare`); `#item/` and `/passport/` – unit number (26-041) only; `#cat/` – only the SCE406 categories in `CATS`. No other route keeps a second part.
- Items: `product_view` / `buy_click` – model ID or unit number (SCE406, Timber406); `inquiry` – one of `LEADS` (direct, google, facebook, share, link, fb, fbm, qr, qr-trailer), else `other`; `trail_view` / `offline_save` / `store_click` – trail-app keys (`trails.js`) only. Every other event (near_me, mark_car, map_open, map_satellite, notify_signup, install) stores no item.
- Known limit (N6, accepted by Eng 04): the `source` of a page view is the referring website's public hostname when it is not google/facebook/search.

**Keep the lists current before any deploy** – a value missing from a list is counted under the route name, never as text:
- models: `bash tools/build_live_site.sh /tmp/cs && python3 tools/analytics_models.py /tmp/cs/feed.json`
- trail keys (436 today: 22 page names, 36 guides, 191 `trail-<id>`, 187 `place-<id>`; Hub SC-05-KEYS): download the app's `trails.json`, `more.json` and `places.json` into one folder, then `python3 -I tools/analytics_trails.py <folder>`. Matched exactly – some real IDs contain long digit runs (fl306, fas-39754519).
- categories, route names, lead codes: edit `CATS`, `ROUTES`, `LEADS` in worker.js.

When a browser blocks storage, a.js keeps its visit stamps in memory for that page load only (Eng 05 D1).


On the visitor's device only (localStorage): `rpmA_seen`, and the current day/week/month stamps, so the counter can tell new vs returning and daily/weekly/monthly visitors without any ID.

## Events
| Site | Event | Sent when |
|---|---|---|
| all | `pageview` | page or hash route opens |
| SCE406 | `inquiry` (item = lead source) | any request/inquiry record is created (`tagLead` in catalog.js) |
| SCE406, Timber406 | product views | derived from `#item/…` / `#model/…` page views – no extra code |
| Trail app | `trail_view` (trail id), `map_open`, `map_satellite`, `near_me`, `mark_car`, `offline_save`, `store_click`, `install` | to be wired by the trail-app engineer – one line each: `window.rpmA&&rpmA("trail_view","bass-creek")` |

`install` is confirmed only on Android/desktop Chrome (browser event). Home-screen use on any phone is counted as `standalone_*` = **estimated adoption**.

## Add a website
1. Add one line to `SITES` in `worker.js` (id → allowed origins). 2. Put the script tag on the site:
`<script defer src="https://<worker>/a.js" data-site="<id>" data-endpoint="https://<worker>/e"></script>`

## Tests
`node analytics/test_worker.mjs` (54 checks, local SQLite stand-in for D1) · `python3 analytics/test_client.py` (27 checks, Chromium desktop 1440 + simulated iPhone 390).

## Deploy (Phase 2 – only with Rob's go for that release)
`wrangler d1 create rpm-analytics` → put id in wrangler.toml → `wrangler d1 execute rpm-analytics --file schema.sql` → `wrangler secret put STATS_TOKEN` → `wrangler deploy` → add script tags to the sites.

## Turn off
Remove the script tag from a site (stops that site), or `wrangler delete rpm-analytics` (stops everything). Pages keep working either way – the script fails silently.
Cost: Cloudflare free tier (Workers 100k requests/day, D1 free storage); at current traffic far below the limits.
