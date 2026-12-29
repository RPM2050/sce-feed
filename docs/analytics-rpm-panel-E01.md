# Digital Analytics panel in RPM Command – spec for Engineering 01

From Engineering 02, Dec 28 2026. Rob approved the audit + preview build (20:42); the RPM panel is Phase 3 and needs its own build and publish approvals.
Source of truth for the design: Rob's request of Dec 28 20:38 and the doc "RPM 2050 Digital Analytics – audit and architecture".

## Where
A **Digital Analytics** division panel inside Command (per CLAUDE.md: functionality moves into the 2050 environment). Level 1 = one summary row per site; Level 2 = site detail; Level 3 = sources/settings. Desktop dense; iPhone 390 compact, no sideways scroll. Missing data shows "–", never 0.

## Data (read-only into RPM)
| Source | How | Gives |
|---|---|---|
| Counter `/stats?from=YYYY-MM-DD&to=YYYY-MM-DD` | `Authorization: Bearer <STATS_TOKEN>` – token in `settings/private`, never in the repo | rows `{day, site, metric, dim, n}` + `refreshedAt` |
| Shopify (sweeneycreek.com) | existing Shopify connection, read-only | sessions, top pages, orders, conversion |
| Search Console | read-only, per verified property | search clicks, impressions, top queries |

Store a copy as daily docs in a **separate** collection, e.g. `analytics_daily/<site>_<day>` – never mixed into purchases/customers/money. Site list in `analytics_sites/<id>` (name, url, color, sources) so a new site needs no rebuild.

## Metrics (counter `metric` → label)
`views` Visits (page views) · `visitors_day` Unique visitors (daily, summed = visitor-days) · `visitors_week`/`visitors_month` Weekly/Monthly actives · `visitors_new` / `visitors_returning` · `source` Traffic sources · `page` Top pages (`#item/<unit>` = product views – link each to its RPM record) · `device` Phone/tablet/desktop · `country`, `us_state` · `event` / `event_item` named events (inquiry by lead source, trail_view, map_*, offline_save, store_click, install) · `standalone_*` installed-app use.

Label honestly: **Installs (Android only, confirmed)** vs **Home-screen use (estimated adoption)**. Unique visitors are per device per period, not people.

## Panel
- Periods: Today · 7d · 30d · 90d · YTD, each with change vs previous equal period.
- Combined overview row, then one row per site; tap → site detail.
- "Last refreshed" per source; stale > 26 h shows amber.
- Weekly executive summary (AI, 3–5 lines, only from the numbers – no guesses), Mondays.
- Every product/page row opens its record (`#item/26-041` → purchase 26-041).

## Refresh
Pull at the existing 8 am / 5 pm Pulse. Idempotent: re-pulling a day overwrites that day's doc. Failures surface in the panel (not a separate place to monitor).

## Privacy
Panel private to Rob (admin rules). No personal data exists in the source, so none is stored. Do not join analytics to customer records.
