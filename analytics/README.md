# RPM 2050 Digital Analytics – counter (preview)

Owner: Engineering 02. Approved to build in preview by Rob, Dec 28 2026 20:42 (Hub C-0414/C-0415). **Not deployed. Not counting anyone.**

## What it is
- `a.js` – about 1.3 KB (compressed) page script. Sends one anonymous event per page view (hash routes included) plus named events.
- `worker.js` – Cloudflare Worker that adds each event to **daily totals** in D1 (`schema.sql`). Answers 204 to everything, sets no cookies.
- `/stats` – read-only daily totals for RPM, behind a secret token.

## Never collected or stored
IP address · cookies · visitor or device IDs · user-agent string · fingerprints · GPS or map positions · full URLs or query strings · form contents.
Country and US state come from Cloudflare's network, not from the visitor's device. Global Privacy Control and Do Not Track switch the script off.

The worker enforces this itself (Eng 04 B1/B2, Jan 1 2027): page addresses are cut at '?', reduced to known route shapes per site (`ROUTES` in worker.js, anything else is stored as `/other`), long digit runs are never kept, items must be a short slug or a unit number (26-041), and location events (near_me, mark_car, map_open, map_satellite) never store an item. To count a new route or page, add it to `ROUTES` / `PATHS` in worker.js. Catalog model IDs (which may contain long digit runs, e.g. sdlool-1050k-skid) are allowed only from the generated list `analytics/models.js`; refresh it after catalog changes and before deploying: `bash tools/build_live_site.sh /tmp/cs && python3 tools/analytics_models.py /tmp/cs/feed.json`. A model missing from the list is stored as the route name only (e.g. `/#model`), never dropped into the page as text. When a browser blocks storage, a.js keeps its visit stamps in memory for that page load only (Eng 05 D1).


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
`node analytics/test_worker.mjs` (31 checks) · `python3 analytics/test_client.py` (24 checks, desktop 1440 + iPhone 390).

## Deploy (Phase 2 – only with Rob's go for that release)
`wrangler d1 create rpm-analytics` → put id in wrangler.toml → `wrangler d1 execute rpm-analytics --file schema.sql` → `wrangler secret put STATS_TOKEN` → `wrangler deploy` → add script tags to the sites.

## Turn off
Remove the script tag from a site (stops that site), or `wrangler delete rpm-analytics` (stops everything). Pages keep working either way – the script fails silently.
Cost: Cloudflare free tier (Workers 100k requests/day, D1 free storage); at current traffic far below the limits.
