# Lead → sale → profit: integration requirements for Engineering 01 (Sales page)
Eng 02 · Dec 26 2026 · Rob: "Preserve the source information so RPM can eventually connect new customer inquiries, products,
marketing channels, completed sales and profitability. Do not expand shared RPM functionality yourself. Preserve those integration
requirements for Engineering 01 when we reach the Sales page." **Requirements only – nothing here is built in RPM.**

## What the websites already send (Release Group 2, once Rob releases it)
- Every SCE406 request (quote, order request, request availability, notify, ask, find-a-machine, demo) arrives in the intake Sheet / RPM inbox
  with `notes` starting `Lead source: <src>.`
- `<src>` = link code (`?src=fb`, `qr-trailer`, `share`, `fbm`…; a–z 0–9 dash, max 24) → else referring site (`m-facebook-com`, `google.com`) → else `direct`.
- Share links `/p/<product>/` add `src=` automatically (referring site, or `link` for texts).
- Each request also carries: requestId, receivedAt, kind, catalogId / productName, availabilityState, rpmItemIds (when a unit), zip.
- No cookies, no visitor tracking, no outside analytics (Cloudflare Web Analytics stays OFF – Rob Dec 26).

## What the Sales page needs (E01 to design when Rob reaches it)
1. **Lead record keeps its source**: copy `Lead source` into its own field (`leadSource`) when a request becomes a customer / lead in RPM. Never overwrite once set (first touch).
2. **Stable IDs end to end**: requestId → customer id → sale id → inventory item (purchaseId / item no). Links by ID, never by name or title.
3. **Sale record**: `leadSource`, `requestId` (nullable – walk-ins / phone = `phone` / `walk-in`, Marketplace = `marketplace`, chosen by Rob, never guessed).
4. **Profit view (private, owner only)**: sale price − item cost − freight/fees = gross profit, grouped by leadSource and by product/category, by month.
   Cost data stays in RPM only; never in the website feed or repo.
5. **Funnel counts** by source and product: requests → replied → quoted → sold; missing data shows "–", never 0.
6. **Historical customers**: no import or re-contact of past Marketplace customers or old leads (Rob Dec 26). The model starts with new inquiries.
7. **Report already available read-only** (no RPM change): `tools/lead_report.py <intake Sheet values JSON>` → counts by source / type / product / week, test rows excluded, no names or contacts printed.

## Not in scope for Eng 02
RPM data model, Sales page UI, migrations, customer records, any outreach.
