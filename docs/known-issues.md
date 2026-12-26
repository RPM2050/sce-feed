# SCE406 – known issues (Eng 02)

## LL1200 "placeholder wording" audit failure – resolved as a TEST FOLDER problem (Dec 26 2026)
- Reported since Dec 20 as `test_product_audit 333/335: M-SKID-LL1200 no placeholder/template/test wording` (390 + 1440).
- Cause: `tests/test_product_audit.py` defaults to `AUDIT_SITE=/tmp/seo`, a site folder built on **Dec 20 18:42** and never rebuilt.
  The failure was in that old copy, not in the live site or any release branch.
- Re-run against fresh builds (`AUDIT_SITE=<build dir>`), Dec 26: main (live) 389/389, rel-g1 389/389, rel-g2 389/389,
  solo-g2 389/389, solo-g3 389/389, rel-g3 477/477. LL1200 passes everywhere.
- Rule for reviewers: always run `bash tools/build_live_site.sh <dir>` then `AUDIT_SITE=<dir> python3 tests/test_product_audit.py`.
- Follow-up (not done – feature hold): make the test build its own folder so it can't read a stale one.

## Coming-soon products held back (Dec 26 2026)
- SL-GC42S ×2 and both snow pushers are "Awaiting pickup" in RPM (pickup by Dec 30), not yet on the way to Florence.
  The page wording says "Already purchased and on its way to Florence", so they stay out until pickup is recorded in RPM and E03 confirms.
- Re-adding them is a data-only change (3 entries in catalog-website.json) – already built and tested on eng02/rel-g3.
