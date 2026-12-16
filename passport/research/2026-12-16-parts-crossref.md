# Parts cross-reference – rules + candidates (Eng 02, Dec 16 01:30 MT)
Status: RESEARCH ONLY. Nothing here is public. A part becomes public only when Rob ticks Verified on the RPM Model record
(Eng 01 M3.38) AND it has a source. The Passport builder enforces this (tests/test_passport_feed.py: verified-without-source stays hidden).

## What must match before a part can be marked Verified
| Part | Must match | Evidence that counts |
|---|---|---|
| Engine consumables (plug, air/oil/fuel filter) | exact engine make + model from the engine label | label photo (inspection slot "engine label") + engine maker's manual or genuine service kit listing |
| Tires | size AND ply/load rating AND rim (bolt pattern, offset) | sidewall photo of the ORIGINAL tire |
| Cart battery / charger | chemistry (lithium vs lead-acid), pack voltage, charger plug | battery label + charger label photos |
| Hydraulic hoses / couplers | thread + coupler size, pressure rating | coupler photo + supplier spec |
| Attachments | quick-attach plate standard + dimensions, rated operating capacity, aux flow/pressure | plate photos with tape measure + supplier spec sheet |

## FT-323TZ (skid-ft323tz) – engine: 420cc, 13.5 HP per dealer listing; engine MAKER not yet confirmed
Spark-plug spec differs between "420cc" engines – proof the label is needed:
- Loncin G420F genuine service kit: BPR7ES plug + air filter + fuel filter (L&S Engineers part 247 062) – lsengineers.co.uk
- KPC 420-class manual: F7RTC plug, gap 0.70–0.80 mm, 25–30 N·m – manualslib
- Owner report, Rato-type 13.5 HP "Briggs copy" on mini machines: NGK BPR5ES-11 (different heat range); oil filter cross JX0604 / WIX 0604 – tractorbynet forum (anecdotal, NOT a source for Verified)
→ Candidate kit depends on maker: Loncin → BPR7ES kit; Rato/Ducar/other → TBD from label. Do NOT list until the engine label photo is in.

## Creekside 6 (cart-gc42s)
- No replacement battery/charger until chemistry + voltage are read from labels (Dec 16 note stands).
- Tire: listing says 14", J Stout flyer 16" – sidewall photo decides.

## Next
- When Rob's inspection photos land on the Unit record (Eng 01), read engine/tire/battery labels → fill candidates → Rob ticks Verified in RPM.
- Supplier reply (Rob's email) → manuals + diagrams → same path.
