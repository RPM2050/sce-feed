# Website compliance – Engineering 02 answers to C-E04-0034 (DRAFTS, Dec 21 2026)

Prepared for Rob, Engineering 04 and counsel review. Nothing here is published, and every policy text below is a draft.
Items marked **[ROB DECIDES]** need an owner decision before counsel review.

---

## (1) Privacy notice – DRAFT (sce406.com; Timber406 and RPM2050 versions follow the same text)

**Privacy notice – Sweeney Creek Equipment (sce406.com)** · *Draft, not in effect*

**Who we are.** Sweeney Creek Equipment, Florence, Montana **[ROB DECIDES: legal entity name once the LLC is formed]**. Questions: sales@sce406.com or 406-646-6225.

**What we collect, and only when you send it to us**
- **Request forms** (Schedule a demo, Request a quote, Ask a question, Freight quote, Find a machine, order request): your name, phone or email, and optionally your ZIP code, delivery preference, the product you asked about and your message.
- **How you found us:** the page that sent you or the link tag (e.g. "Facebook") is added to your request so we know which advertising works. *(Only after the lead-source feature is approved; see W-12.)*
- **My Garage / equipment Passport (when that service opens):** the email address you sign in with, a one-time sign-in code, the machines you register, and whether you agreed to occasional updates. *(Not live today.)*
- **Payments (when online payment opens):** handled entirely by Square on Square's own payment page. We never see or store your card or bank numbers. We keep only the payment's status (paid, pending, failed) and Square's payment reference. *(Online payment is turned off today.)*
- We do not use advertising trackers or sell your information. *(Page-view counting, if approved, uses Cloudflare Web Analytics, which sets no cookies; see W-13.)*

**Why we use it.** To answer your request, prepare quotes, schedule demonstrations, arrange pickup, delivery or freight, and keep records of sales. Updates are sent only if you opted in.

**Where it is kept**
- Requests are received by our website service at Cloudflare.
- They are copied into our private business records: a private Google Sheet and our RPM business system.
- Payments are held by Square.
- Sign-in and Passport data are held by Cloudflare.

**How long**
- Website copies of requests are deleted automatically after 90 days, and order status after 30 days.
- Sign-in codes expire after 15 minutes and sign-in sessions after 30 days.
- Business records of quotes and sales are kept as long as tax and warranty law require **[ROB DECIDES / counsel: retention period, e.g. 7 years for sales]**.

**Who we share it with.** Only with services that run our business: Cloudflare (website), Google (private records), Square (payments). We also share details with a freight carrier when you ask us to ship. We never share it for anyone else's marketing.

**Your choices.** Ask us to see, correct or delete your information at sales@sce406.com. We will answer within 30 days, except for records we must keep by law.

**Children.** Our site is not intended for children under 13 **[counsel: confirm]**.

**Changes.** We will post any change here with the date. *Last updated: [date of approval].*

---

## (1b) Terms of use – DRAFT outline (counsel to complete)
1. The site shows equipment for sale and takes **requests**. A request is not an order or contract, and a written quote confirms every price, item and term.
2. Prices, availability and specifications can change. We correct errors before anything is sold, and "Special order" items are ordered only after your written approval.
3. Specifications shown come from the manufacturer's plate or verified documents. Where something is "being verified", it is not a promise.
4. Delivery and freight are quoted individually. No delivery date is guaranteed until confirmed in writing.
5. **[ROB DECIDES]** Warranty: there is no warranty wording on the site today. Add the approved series warranty only after counsel review.
6. Governing law: Montana **[counsel]**. Contact: sales@sce406.com.

---

## (2) Return / cancellation policy – DRAFT with options (needs Rob's decisions)
Square's Payment Terms require a policy to be shown at purchase. Refunds go back to the original payment method within 120 days and never exceed the sale amount. The same text applies online and in person.

**Draft text**
> **Returns and cancellations.** New equipment may be returned within **[ROB DECIDES: 0 / 7 / 14] days** of pickup or delivery if it is unused and in the same condition, with all included items. **[ROB DECIDES: restocking fee none / X %]**. Used and as-is equipment is sold as-is and cannot be returned. **Special-order** equipment can be cancelled free of charge until we place the order with the manufacturer. After that, **[ROB DECIDES: deposit non-refundable / refundable less costs]**. Freight and delivery charges already paid are not refundable once the shipment has left. Refunds go back to the original payment method, never more than you paid, within **[ROB DECIDES: 10] business days** of the return being checked in. Questions: sales@sce406.com, 406-646-6225.

Placement once approved: the order-request page, the written quote, the Square payment page's own policy field, and a printed copy at the counter.

---

## (3) Card-data scope – confirmed from source (sce-feed main, cloudflare/worker.js)
- **Today:** online payment is OFF. `CHECKOUT_URL` is empty, and the live build refuses any payment link or `checkout.json`. No card data can be entered on any of our sites.
- **Design when activated:** the worker creates a **Square-hosted payment link** (`/online-checkout/payment-links`) and redirects the customer to Square's page. Card or bank details are typed on Square's domain only, so no card number reaches our worker, Cloudflare storage, RPM, logs or AI.
- **What the webhook stores** (KV, after verifying Square's HMAC signature):
  - `seen:<event_id>` (7 days)
  - `ostat:<ref>` = status (paid / pending_bank_transfer / payment_failed), method (card or ach), item numbers, time and Square payment id (30 days)
  - `sold:<item>` / `hold:<item>` / `rsv:<item>` (reservation, 60 min)
  - `ord:<order_id>`, `ref:<ref>` (30 days)
- **Card number, CVV, expiry, bank account or name on card:** none of these are stored.
- **PCI:** this matches the SAQ-A pattern (fully outsourced payment page). Engineering 04 to confirm with Square's guidance before activation.

---

## (4) Data map – what our Cloudflare services keep (from source; deployment status noted)

| Store / key | Fields | Kept | Delete path | Deployed? |
| --- | --- | --- | --- | --- |
| Intake `req:<requestId>` | name, contact, ZIP, product, kind, notes, delivery choice, source, consent, env, server time | 90 days (auto) | manual KV delete by id (owner); RPM copy deleted in RPM | LIVE (rpm-intake) |
| Rate limit `rl:<ip>:<hour>` | request count per IP per hour | about 1 hour | automatic | LIVE |
| Order `ostat`/`ord`/`ref`/`rsv`/`hold`/`sold` | refs, item numbers, status, Square ids, time | 30 days, reservation 60 min; `sold:` until removed | manual | sandbox only (payments off) |
| Webhook `seen:` | Square event id | 7 days | automatic | sandbox only |
| Owner override `ovr:<ref>` | amount, reason, by, time | 30 days | manual | sandbox only |
| Sign-in `code:` | hash of a one-time code, tries | 15 min | automatic | sandbox / preview |
| Session `sess:` / `sl:` | brand, subject id, **email hash**, scopes, expiry | 30 days | sign-out or automatic | sandbox / preview |
| Account `acct:` / `mkt:` | created, last sign-in / marketing opt-in, time, source | no expiry **[gap]** | none yet **[gap]** | sandbox / preview |
| Garage `gown:` / `pp:` / `ghist:` | owned passports per email hash; passport record; service history | no expiry **[gap]** | none yet **[gap]** | sandbox / preview |
| Mail errors `mailerr:` | error text | 7 days | automatic | sandbox / preview |

**Gaps before Garage or sign-in go live:**
- a customer "delete my account" path covering `acct`, `mkt`, `gown`, `sess` and `sl`;
- a retention period for `acct`, `gown` and `ghist`.

Downstream copies (Google intake Sheet and RPM) follow RPM retention, which is Engineering 01 and 04's area. "Deployed?" is taken from configuration and earlier Hub rows. Engineering 04 to confirm against the Cloudflare dashboard.

---

## (5) Accessibility – WCAG 2.1 A/AA automated pass (findings only, no fixes yet)
Tool: axe-core 4 with WCAG 2.0/2.1 A and AA rules. Pages scanned on the live production builds, desktop 1440 px and phone 390 px:
- **sce406.com:** home, showroom, SL-1050K, a golf cart page, order request, an item page
- **timber406.com:** home
- **rpm2050.com:** home

| Site | Severity | Rule | Where | Detail |
| --- | --- | --- | --- | --- |
| sce406 | serious | colour contrast | `#upd` ("updated" line in the dark footer/header), all 12 views | #8f8a80 on #0e2b22 = 4.4:1 (needs 4.5:1) |
| sce406 | serious | colour contrast | free-forks ribbon `.mrib` and card chip `.cpro` (white on orange) | 3.31:1 at 12–13.5 px (needs 4.5:1) |
| sce406 | serious | colour contrast | About mission line `.abmis b` (orange on white) | 3.31:1 at 12.5 px |
| rpm2050 | serious | label vs visible text | header and footer logo links | aria-label "RPM 2050 – home" doesn't contain the visible logo text |
| timber406 | – | – | – | no automated violations |

**Manual checks still to do:**
- keyboard-only walk-through of each request form (dialog focus, Escape, Back)
- screen-reader labels on photo galleries
- 200 % zoom
- reduced motion

A suggested fix for each finding (darker orange #c4520a for small text, or larger bold text; footer grey #a39d92) waits for Rob's approval, because it changes the approved design colours.

---

## (6) Personal email in code comments – fixed on a branch
- **What changed:** `index.html` and `preview/index.html` comments that named private addresses were replaced with a neutral note. The public contact stays sales@sce406.com.
- **Branch:** `eng02/compliance-1221`, a normal commit with no history rewrite.
- **Scan:** a repo-wide scan for other private addresses in public files found none. Only test fixtures (example.com) and service addresses (login@ / garage@) remain.
- **Release:** ships with the next approved release.
