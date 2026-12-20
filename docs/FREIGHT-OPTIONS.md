# SCE406 delivery options – status and research (Dec 15 2026)

Rob's direction (12:48): three options – free pickup in Florence, SCE406 local delivery, and commercial regional or nationwide freight.
The current rates are internal placeholders only. Montana's lack of a general sales tax is highlighted for pickup.

## What the site does now (preview)

| Option | Customer sees | Behind the scenes |
|---|---|---|
| Free pickup, Florence MT | "Free" and **No sales tax**: Montana has no general sales tax. Sales tax line shows $0. | Order request → RPM. Payment by Square once Buy Now is approved. |
| SCE406 local delivery (≤ ~150 road miles, placeholder) | "We confirm the price within 1 business day." ZIPs outside the area are steered to commercial freight. | The placeholder figure is saved as `internalFreightEstimate` for Rob. No dollar figure is shown until Rob approves local rates (`freight.json local.approved`). |
| Commercial freight | "We confirm a carrier quote within 1 business day." Asks for location type (dock/forklift, no dock, farm or ranch, residence, job site), liftgate or unloading help, and access notes. | The request carries everything a carrier needs. A placeholder internal estimate is saved. No dollar figure until a carrier API or Rob-approved rates exist. |

Buy Now (Square) can only take payment for pickup, or for local delivery after local rates are approved.
Commercial freight always goes through a quote first (the worker refuses it). Tests: worker 21/21, order flow 56/56.

## Sales tax wording

Montana has no general state or local sales tax. Small resort-tax areas such as Big Sky and Whitefish tax certain local sales; Florence is not one of them.
The site says "No sales tax – Montana has no general sales tax" for pickup only. It doesn't promise anything about the buyer's home-state use tax.

## Real rate benchmarks (public pages, Dec 15 2026; not quotes)

- uShip says a mini excavator of about 5,000 lb can start around $800 for shorter trips and run $2,500 or more for long hauls (uship.com small-equipment cost guide).
- uShip example: a mini track loader is about $600 for 300 miles and over $1,400 for 1,500 miles (uship.com equipment-hauling blog).
- Freight Sidekick 2026 guide:
  - flatbed ~$2.12/mile
  - step deck ~$2.35/mile
  - lowboy ~$3.40/mile
  - short hauls under 300 miles carry an 18–25% per-mile premium
- Our placeholders (machine: $150 + $2.50/mi, min $250; pallet: $125 + $0.90/mi, min $175) are in the same range for machines. They are unverified for palletized LTL, which is priced by class, density and accessorials rather than per mile.

## Automated quote options (ZIP, weight, dimensions, delivery requirements)

| Provider | What it rates | How | Fit for SCE406 |
|---|---|---|---|
| **uShip API** | Equipment on trailers (hotshot/flatbed carriers) plus LTL Direct | REST, self-serve API key, separate sandbox | **Best fit for machines**: instant estimates from marketplace pricing data; LTL rate requests take dimensions + weight (or class) |
| **Freightquote by C.H. Robinson** | LTL and truckload, many carriers | API for ecommerce sites. Small-business portal books freight without needing shipping expertise. | Good for mats and attachments (pallets). Needs an account. |
| Carrier-direct LTL APIs (XPO, Averitt, Forward Air, Estes …) | One carrier's LTL | Spot quotes by origin/destination ZIP, weight, class and dimensions | Only with a negotiated account. Later. |

**Every automated LTL quote needs accurate shipping weight and handling-unit dimensions per item.**
- LTL also needs accessorials: liftgate, residential, appointment.
- Wrong dims mean a reweigh or reclass charge.
- RPM should store `shipWeightLbs` and `shipDims` (L×W×H in) on each inventory record, alongside `freightClass`.

## Recommended path (each step needs Rob's OK where noted)

1. **Now (built):** three options; quotes within 1 business day; every request lands in RPM with what the carrier needs.
2. **Rob:** set real local delivery rates (or a flat local price by zone) → local delivery can be priced instantly and paid through Buy Now.
3. **Eng 01:** add `shipWeightLbs`, `shipDims` and `freightClass` per item (part of the C-0278 spec).
4. **Rob approval (no cost to start):** create a free uShip sandbox API key. Eng 02 then wires instant estimates for machines and shows them as **estimates**, still confirmed before payment. A production account and booking come later with Rob's approval.
5. **Optional later:** a Freightquote account for palletized LTL.
