# Buy Now – target Dec 20, 2026 (Rob 12:48: conditional on successful end-to-end testing; no real payments without Rob's final approval)

## What exists (built and tested, sandbox only)
- **Website purchase panel** (order.js): quantity or unit, then pickup / local delivery / commercial freight, then review with total and no Montana sales tax at pickup, then pay. The pay button only appears when `PAY_ON` is true. It is **false** today.
- **Checkout worker** (cloudflare/worker.js, Square **sandbox** host only).
  - `POST /checkout`: before creating the Square link, it re-checks stock, sold status, website price and approved freight. Units plus a delivery line go in one Square link, and the same reference always returns the same link.
  - The webhook marks every paid unit sold and deletes the link.
  - `GET /status` lists sold units for RPM.
  - Tests: 21/21.
- **Workflows (run by hand):** `cloudflare-sandbox.yml` (deploys the sandbox worker and preview copy; no DNS) and `square-sandbox-test.yml` (pays one unit with Square's sandbox test card and checks sold handling).

## End-to-end test checklist (all must pass before Rob is asked)
| # | Test | Owner | Target |
|---|---|---|---|
| 1 | ✅ DONE Dec 15 14:05 – sandbox worker deployed from eng02/catalog (run 49647281139) | Eng 02 | Dec 16 |
| 2 | ✅ DONE Dec 15 14:07 – qty 2 mats (26-069 + 26-070) pickup: one Square sandbox link, same ref returns same link, simulated payment → webhooks → both units sold in the worker → re-buy refused (409 sold). Also verified: local delivery refused while rates unapproved; sold unit 26-067 refused. Fixes found by the live test: CORS, HTML-for-missing-file crash, Square field name base_price_money, empty metadata | Eng 02 | Dec 17 |
| 3 | Order request without payment (local or commercial) lands once in the intake and shows in RPM Needs Me | Eng 01 + 02 | Dec 17 |
| 4 | Sold sync both ways: an RPM sale hides the unit on the site; a sandbox payment shows the unit sold in RPM | Eng 01 + 02 | Dec 18 |
| 5 | Website price ≠ Marketplace price on the same item (mats $1,500 / $1,400) – checkout charges the website price | Eng 01 + 02 | Dec 18 |
| 6 | iPhone run-through by Rob on the preview (pickup purchase in sandbox) | Rob | Dec 19 |
| 7 | Go/no-go packet: results, rollback, what goes live | Eng 02 | Dec 19 |

## What Rob approves on Dec 19–20 (separately)
1. Real payments: a production Square access token and webhook signature key, added by Rob as GitHub secrets. Claude never sees them.
2. Which items are buyable online: pickup-only at first is recommended. Local delivery needs approved local rates.
3. Publishing the site update.

Rollback: set `PAY_ON=false` and republish. The order request flow keeps working.

## Dec 15 21:30 – sandbox end-to-end #2 on the SANDBOX TEST SITE (sce406-preview.pages.dev, red banner) – PASSED
- Real customer path in Chrome: FT-323TZ page → pickup (no extra questions) → $3,800, no sales tax → "Continue to secure payment" → Square sandbox page (O-PMFOOT) → simulated payment → worker: order **paid**, method card, unit 26-042 **sold** (~1 min KV delay) → re-buy refused 409 "sold" → showroom hides the unit immediately (reads worker /status).
- Delivery on the same page: Hamilton address → "29 road miles ($75 covers the first 30 miles)", total $3,875 – exact road miles shown before payment.
- Sandbox test sales cleared afterwards (workflow input reset_sandbox) so Rob can repeat the test.
## Remaining gates before real payments
| Gate | Owner | Status |
|---|---|---|
| Live-site order *requests* (no payment) reach RPM – production site has no Claude connection, so requests fall back to email/text; needs a worker /intake endpoint RPM reads | Eng 02 (+ Eng 01 to read) | open |
| RPM reads worker /status (env=live only) for paid/held/sold | Eng 01 | in M3.32 plan |
| Routing provider for real customer addresses (delivery) – pickup-only at launch avoids it | Rob decision | open |
| Rob's iPhone run-through on sce406-preview.pages.dev | Rob | Dec 19 |
| Production Square token + webhook key added by Rob as GitHub secrets; production worker deploy; PAY_ON on sce406.com | Rob approval | Dec 19–20 |
