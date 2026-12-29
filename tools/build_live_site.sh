#!/usr/bin/env bash
# Build the LIVE sce406.com site folder (used by .github/workflows/cloudflare-site.yml and by tests/test_live_site.py).
# Request-only showroom (Rob Dec 18 17:40). Payments OFF, no sandbox, no test switch, no Garage, drafts never shipped.
# Usage: tools/build_live_site.sh <out dir>
set -euo pipefail
OUT="${1:?out dir}"; ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT"
rm -rf "$OUT"; mkdir -p "$OUT"
cp -r index.html theme.json img media photos promo fonts vin catalog.js catalog.css order.js order.css freight.json zip3.json zip5-local.json payments.json robots.txt sitemap.xml google4a14ca266a39582d.html "$OUT"/ 2>/dev/null || true
# Cloudflare Pages 308-redirects *.html to the extensionless address; serve the verification file at its exact address with a 200 instead (Search Console must not see a redirect)
printf '/google4a14ca266a39582d.html /google4a14ca266a39582d 200\n' > "$OUT/_redirects"
[ "$(cat "$OUT/google4a14ca266a39582d.html" 2>/dev/null)" = "google-site-verification: google4a14ca266a39582d.html" ] || { echo "REFUSED: Search Console verification file missing or changed"; exit 1; }   # Rob Dec 28 21:02
# cache-bust (Rob Dec 20: phones kept the old script for up to 4 h): stamp each script/style link with its content hash
for f in catalog.js catalog.css order.js order.css; do h=$(md5sum "$OUT/$f" | cut -c1-10); sed -i "s#\(src\|href\)=\"$f\"#\1=\"$f?v=$h\"#" "$OUT/index.html"; done
# launch hold list is REQUIRED (fail closed): missing or malformed -> no deploy
python3 -c "import json,sys; d=json.load(open('launch-hold.json')); h=d.get('hold'); sys.exit(0 if isinstance(h,dict) and all(isinstance(k,str) and k and isinstance(v,str) for k,v in h.items()) else 1)" 2>/dev/null || { echo "REFUSED: launch-hold.json missing or invalid"; exit 1; }
node tools/build_live_feed.mjs feed.json catalog-live.json "$OUT/feed.json" launch-hold.json catalog-content.json catalog-website.json
python3 -I tools/build_share_pages.py "$OUT"   # G3 share links /p/<product>/ (no price, follow the live catalog)
# requests (quote / order request / notify / find) -> the live RPM inbox (rpm-intake: Sheet -> RPM Today + owner email). Nothing else.
sed -i 's|^const INTAKE_URL="";|const INTAKE_URL="https://rpm-intake.rob-e21.workers.dev";   // LIVE: requests only|' "$OUT/catalog.js"
# My Garage is owner-test only (not launched) -> no link on the live site
sed -i 's|<a class="bs-gar" href="garage/">My Garage</a>||' "$OUT/index.html"
# Equipment Passport / My Garage are not launched to customers -> no Passport promise on the live site (Rob decides when it launches)
sed -i 's|<li>Equipment Passport with every machine</li>||' "$OUT/index.html"
# Request-only launch (Rob Dec 18/19; payment gate G-SCE-20261210-05): customers are not promised a payment link online
python3 - "$OUT/order.js" <<'PYX'
import sys; p=sys.argv[1]; s=open(p).read()
R=[("send you one secure Square payment link for equipment and delivery. Nothing is charged until you pay that link.","contact you to arrange payment. Nothing is charged online."),
   ("send you one secure Square payment link for equipment and freight. Nothing is charged until you pay that link.","contact you to arrange payment. Nothing is charged online."),
   ("send you a secure Square payment link (card, Apple Pay or Google Pay), then set your pickup time in Florence. Nothing is charged until you pay that link.","contact you to arrange payment and your pickup time in Florence. Nothing is charged online.")]
for a,b in R:
    if a not in s: sys.exit("REFUSED: customer next-step text changed upstream: "+a[:40])
    s=s.replace(a,b)
open(p,"w").write(s)
PYX
# ---- safety checks: any failure stops the deploy ----
fail(){ echo "REFUSED: $*"; exit 1; }
[ ! -e "$OUT/checkout.json" ] || fail "sandbox payment-link file must not be published (Rob: payments disabled)"
! grep -qE '\$75 within|then \$3 a mile|delivery from \$75|over \$3,000' "$OUT/index.html" "$OUT/catalog.js" "$OUT/order.js" || fail "published delivery rates (Rob Dec 20: delivery and freight by individual quote only)"
grep -q '^const PAY_ON=false;' "$OUT/catalog.js"                        || fail "payments switched on"
grep -q '^const CHECKOUT_URL="";' "$OUT/catalog.js"                     || fail "checkout service set"
grep -q '^const TEST_SITE=false;' "$OUT/catalog.js"                     || fail "test-site mode on"
grep -q '^const PREVIEW_ONLY=false;' "$OUT/catalog.js"                  || fail "preview-only mode on (preview text must never reach the live site)"
grep -q '^const INTAKE_URL="https://rpm-intake.rob-e21.workers.dev";' "$OUT/catalog.js" || fail "request inbox not the live RPM inbox"
! grep -q "CHECKOUT_ON=true" "$OUT/index.html"                          || fail "old checkout switch on"
! grep -rqiE "checkout-sandbox|squareup\.com" "$OUT/catalog.js" "$OUT/order.js" "$OUT/index.html" || fail "sandbox or Square reference"
! grep -q "Nothing is charged until you pay that link" "$OUT/order.js"  || fail "payment-link promise to customers"
! grep -qiE "auction|supplier|wholesale|acquisition|purchase price|our cost|margin %" "$OUT/index.html" "$OUT/catalog.js" "$OUT/order.js" "$OUT/feed.json" $(find "$OUT/p" -name index.html 2>/dev/null) || fail "acquisition/supplier wording in a public file (Rob Dec 19 privacy)"
! grep -q 'href="garage/"' "$OUT/index.html"                            || fail "Garage link present"
! grep -qi "Passport" "$OUT/index.html" "$OUT/catalog.js"                || fail "Equipment Passport promised before launch"
! grep -qiE "warranty included|includes (a |our )?warranty|with (a |our )?warranty|[0-9]+.(year|month|day) warranty|full warranty|warrantied|guaranteed" "$OUT/index.html" "$OUT/catalog.js" "$OUT/order.js" || fail "warranty promise (not approved)"
[ ! -e "$OUT/preview-live.js" ] && [ ! -e "$OUT/garage" ] && [ ! -e "$OUT/tests" ] || fail "test-only files present"
python3 - "$OUT/feed.json" <<'PY' || fail "feed check"
import json, sys
d = json.load(open(sys.argv[1]))
assert d.get("test") is not True, "TEST feed"
for m in d.get("catalog") or []:
    assert not m.get("draft"), f"draft product {m.get('modelId')}"
    assert not (m.get("order") or {}).get("payOnline"), "online payment flag"
    for p in m.get("photos") or []:
        assert str(p.get("url", "")).startswith("https://"), "non-https photo"
held = set(json.load(open("launch-hold.json"))["hold"])
assert not held & {i["item"] for i in d.get("inventory") or []}, "held item on the live site"
assert not any(k.startswith("specialOrder") for f in d.get("sourcing") or [] for k in f), "special-order/lead-time claim from RPM sourcing"
assert all(set(f) <= {"family","name","kind","fuel","newest","available"} for f in d.get("sourcing") or []), "private sourcing data (counts/windows/notes) in public feed"
assert "auction" not in json.dumps({k: v for k, v in d.items() if k != "inventory"}).lower(), "auction wording in public feed metadata"
listed = {i["item"] for i in d.get("inventory") or [] if i.get("availability") == "in_stock"}
for m in d.get("catalog") or []:
    assert set(m.get("inStock") or []) <= listed, f"{m['modelId']}: stock not Listed in RPM"
print("live site checks OK:", len(d.get("catalog") or []), "products,", len(listed), "Listed units")
PY
