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
| 1 | Deploy the sandbox worker with today's code (needs `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and `SQUARE_SANDBOX_TOKEN` in GitHub secrets – confirm they're present) | Eng 02 | Dec 16 |
| 2 | Pickup purchase, qty 1 and qty 2: sandbox link opens, test card pays, webhook marks the unit(s) sold, a second attempt is refused | Eng 02 | Dec 17 |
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
