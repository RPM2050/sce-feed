# SCE406 standard equipment product page (template)

Approved by Rob on Dec 20 2026 at 17:55 MT. SL-1050K version 4 is the standard page for every equipment product.

Every field below comes from the RPM Catalog Workshop and is edited by Rob there. The site shows each field exactly as written, and leaves a section out when its field is empty. `tools/promote_catalog.py` is the public contract: it refuses any field not listed here.

## Order on the page
- **Left column (desktop):** main photo with the offer ribbon, then the caption, gallery, videos, What's included, What you can do with it, Available upgrades, Manuals & documents, Features.
- **Right column:** series badge, name, subtitle (engine line), tagline, availability box, offer box, then the price row. The price row holds the price, a quantity of Listed units only, and, on phone, a short availability tag.
- **Actions:** two primary buttons with small links underneath, then specs, description and the ordering steps.
- **Phone:** the offer, the price and the primary buttons appear above the tab bar. Rob checked this at 390 and 430 px wide; at 375 px they appear after a small scroll.

## Fields (all optional except name, availability and status)

| Field | Type | Notes |
|---|---|---|
| `name` | text | Full product name, e.g. "SDLOOL SL-1050K Mini Skid Steer" |
| `subtitle` | text | Engine line. Any engine brand is refused unless an Engine spec is verified |
| `tagline` | text | e.g. "Try it here. Order yours today." |
| `demo` | true/false | Shows "Schedule a demo" as the first button and "Demonstrations by appointment in Florence, Montana." |
| `promo` | {badge, headline, text, note} | Badge = ribbon on the photo and chip on the card. No `$` allowed (Rob Dec 20 16:43) |
| `included` | list of text | What's included. No `$` allowed |
| `optional` | list of text | Shown as "Optional – not included in the price" |
| `includedNote` | text | e.g. "Everything included is listed in your written quote." |
| `uses` | list of text | What you can do with it. General applications only, no capacity claims unless verified |
| `features` | list of text | Verified features only |
| `upgrades` | list of text, or {name} | Names only; the site shows no upgrade prices |
| `manuals` | list of {title, url} | Public https links only; Drive, Google and Claude links are refused |
| `videos` | list of {url, caption, poster} | Public https only |
| `photos` | list of {url, kind, caption, unit} | kind `demo` = "Our demonstration machine". Public https only |
| `fulfillment` | {pickup, delivery, freight, parcel, readyToShip} | `readyToShip: true` adds "Ready to ship". Delivery and freight are always "by individual quote" |
| `availability.state` | available_now / special_order / available_to_order / arriving / upcoming_sourcing / notify | See below |
| `availability.leadText` | text | Rob's estimate; kept only for special_order and available_to_order |
| `price` | number | Only when Rob approved it in the Workshop |
| `specs`, `specsVerified` | | Spec values show only when `specsVerified` is true |

## Availability (Rob Dec 20 07:12)
- **available_now:** "In stock · Ready for pickup in Florence, Montana", plus "· Ready to ship" when `fulfillment.readyToShip` is set. The quantity is the number of RPM Listed units; the live build drops any unit RPM doesn't list.
- **available_to_order:** an approved product that is sold out here and can be ordered. Its label is "Available to order", with "· estimated …" only if Rob set an estimate. It orders like a special order: Request a quote, with no payment taken.
- **arriving:** shows a date only when Rob approved one (`ownerApproved` + `date`).

## Rules the build enforces
- No checkout, payment or financing.
- No auction, supplier or acquisition wording.
- No warranty wording.
- No published delivery rates.
- Only products named with `--only` are published.

## Still needed from Rob before publishing any product
- An approved price.
- At least one real photo (no "Photo coming" on a published page).
- Verified engine and specs.
- His explicit publish OK.
