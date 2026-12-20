# Website ↔ RPM integration spec (Eng 02 → Eng 01) – Dec 15 2026

Rob's request (12:19 MT): "one integrated system, not separate websites that require manual administration".
I should only need to intervene when an exception or an actual customer decision needs my attention.
Each part below says what the websites already do and what RPM needs to do. Nothing here changes prices, records
or ownership without Rob's approval.

## 1. Website requests → RPM (Needs Me)

**Already built on the websites (preview):**
- Every request, order request, special-order request and Timber project inquiry is ONE record with a stable `requestId`:
  - `R-` quote/availability request
  - `O-` order request
  - `S-` special-order request
  - `T-` Timber project inquiry
- Each record is saved once (with double-tap protection) to two places:
  - (a) the preview's owner-only database, `requests_test/<requestId>`
  - (b) the private test sheet `1g-IDwQ5D5Xhww-HPPA-eLacj4bB21yGnQxlvx__Kp1U`, `Sheet1`
- Fixed sheet columns A–X (new fields only ever go on the end):
  `requestId, receivedAt, env, kind, catalogId, productName, availabilityState, rpmItemIds, customerName, customerContact, zip, notes, consent, source, fulfillment, quantity, unitPrice, subtotal, freightMode, freightEstimate, total, status, nextStep, replyDraft`
- Each record includes:
  - `nextStep`, an RPM task in plain words
  - `replyDraft`, a ready customer reply that Rob edits or sends. Nothing is sent automatically.

**RPM needs to:**
1. Read the sheet (and, later, the production intake) on its existing poll. Upsert by `requestId` into `requests/<requestId>`.
   Replaying the same ID never creates a second record.
2. Use this status life-cycle:
   `new → contacted → quoted → approved → paid → ready (pickup/delivery scheduled) → completed`, plus `closed_lost`.
   Websites write only `new`.
3. Needs Me shows only records that need Rob:
   - `new`
   - `freightMode=quote` (a freight cost is needed)
   - special orders waiting on confirmation
   - anything past its due time

   Each Needs Me row shows the next step and a **Copy reply** button (the reply draft). Send stays Rob's action.
4. Add an interest count per `catalogId` and `rpmItemIds` on the matching inventory or sourcing record.
5. Test trace: these rows are in the sheet now. Show each in RPM test Needs Me exactly once, then replay and prove there is no duplicate.
   - R-OW6S4Z (Rob's iPhone, Dec 15)
   - one `O-` order request
   - one `T-` project inquiry

## 2. Separate website and Marketplace prices (same inventory record)

Add to each inventory record (Rob sets them; RPM never changes them on its own):
- `webPrice`: the website price. Falls back to `price` when empty.
- `marketplacePrice`: the Facebook Marketplace ask. Today this is what `price` holds.
- `freightClass`: one of `machine`, `pallet` or `none` (pickup only, e.g. trucks).

The feed exports `webPrice`, `freightClass` and `availability`. It never exports `marketplacePrice`, cost or margin.

First values (Rob Dec 15 06:37): mats 26-069 and 26-070 have `webPrice` 1500 and `marketplacePrice` 1400.
The preview feed already uses $1,500 on the website.

## 3. Automatic sold-status sync (required before Buy Now, ~Dec 20)

A unit must go unavailable everywhere within minutes of any sale:
- **Marketplace or in-person sale recorded in RPM:** the feed shows `availability: "sold"` on the next publish (target ≤ 10 min).
- **Website payment (Square):** the checkout worker already marks units sold in its store the moment Square confirms payment, and refuses any further purchase.
  - RPM reads `GET <worker>/status` (sold item list) on its poll.
  - RPM records the sale against the same inventory record (amount from Square; no bookkeeping entries without Rob).
- **Order request paid by a Square link that Rob sent:** same path, via the Square webhook.

Acceptance:
- Sell a test unit in RPM → the website shows it sold.
- Pay a sandbox link → RPM shows it sold.
- The same item can't be paid twice.

## 4. Timber products and photo management in RPM

**Interim (built in the Timber406 preview):** an owner-only photo studio.
- Upload from iPhone or computer.
- Choose where the photo goes: homepage, one of 10 collections, completed projects, or company history.
- Label it: Completed project / Concept illustration / Inspiration – not our work / Made to order / Available now / Earlier work.
- Add a caption by typing or voice.
- Reorder, make main, remove.
- Stored as `content/photos` `{items:[{id, assetId, url, place, label, caption, at}]}` in the preview database.

**RPM target:** the same fields as RPM records, so RPM becomes the single editor for both sites.
- `sites/<site>/photos/<id>`
- `sites/<site>/collections/<id>`
- `sites/<site>/products/<id>`, with status: `concept | made_to_order | in_stock | completed`

RPM exports `content/site.json` for each site, and the preview shows the result before Rob approves publishing.
Eng 02 will import the interim `content/photos` into whatever schema Eng 01 picks.

## Checkout (Buy Now), prepared and OFF

- **Worker endpoint `POST /checkout {ref, items[], fulfillment, zip}` (sandbox only).** Before creating a Square payment link, it re-checks:
  - stock (feed)
  - sold status (worker store + checkout.json)
  - website price
  - APPROVED freight rules

  The link holds the units plus a freight line. The same `ref` always returns the same link.
- **Delivery with unapproved rates returns `freight_quote_required`.** The site then sends an order request instead.
- **Tests:** `cloudflare/test.mjs`, 19/19.
- **Turning it on needs, in this order:**
  1. Rob's freight rates (freight.json `approved:true`)
  2. sold sync (§3) verified
  3. Rob's Buy Now approval
  4. the production Square key and webhook set as GitHub secrets
