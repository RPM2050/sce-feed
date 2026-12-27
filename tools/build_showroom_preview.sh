#!/usr/bin/env bash
# Owner-review PREVIEW of the connected showroom (Eng 02, Dec 24 – Hub rows 1381/1382/1385).
# Builds the site exactly like the live build (tools/build_live_site.sh, all its safety checks), then:
#   - uses catalog-preview.json instead of catalog-live.json (1050K content-first page + 2 contrasting examples)
#   - drops sold unit 26-042 from the RPM feed copy (RPM's own feed already excludes it – C-0387-E02)
#   - turns the request inbox OFF and PREVIEW_ONLY on: no form sends, saves or opens text/email
#   - adds a "Preview" bar and noindex
# Output is for a private Claude artifact only. Never deploy this output to sce406.com.
# Usage: bash tools/build_showroom_preview.sh <out dir>
set -euo pipefail
OUT="${1:?out dir}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
tar -C "$ROOT" --exclude=.git --exclude=tests --exclude=node_modules -cf - . | tar -C "$WORK" -xf -
[ "${KEEP_LIVE_CATALOG:-0}" = 1 ] || cp "$WORK/catalog-preview.json" "$WORK/catalog-live.json"   # launch preview (Dec 27) keeps the production catalog
python3 - "$WORK/feed.json" <<'PY'
import json, sys
p = sys.argv[1]; d = json.load(open(p))
d["inventory"] = [i for i in d.get("inventory", []) if str(i.get("item")) != "26-042"]
open(p, "w").write(json.dumps(d))
PY
rm -rf "$OUT"; mkdir -p "$OUT"
( cd "$WORK" && bash tools/build_live_site.sh "$OUT" )
# preview-only switches (after the live checks have passed on the unchanged build)
sed -i 's|^const INTAKE_URL="https://rpm-intake.rob-e21.workers.dev";.*$|const INTAKE_URL="";   // PREVIEW: inbox off|' "$OUT/catalog.js"
sed -i 's|^const PREVIEW_ONLY=false;|const PREVIEW_ONLY=true; |' "$OUT/catalog.js"
grep -q '^const PREVIEW_ONLY=true;' "$OUT/catalog.js" || { echo "REFUSED: preview switch not set"; exit 1; }
grep -q '^const INTAKE_URL="";' "$OUT/catalog.js" || { echo "REFUSED: inbox still on"; exit 1; }
if grep -rq "rpm-intake.rob-e21.workers.dev" "$OUT"/*.js; then echo "REFUSED: live inbox address left in preview"; exit 1; fi
python3 - "$OUT/index.html" <<'PY'
import sys, re
p = sys.argv[1]; s = open(p, encoding="utf-8").read()
s = s.replace("<head>", '<head><meta name="robots" content="noindex,nofollow">', 1)
s = re.sub(r"(</title>)", r'\1<meta name="claude:search" content="Owner-review preview of the Sweeney Creek Equipment showroom. Browse and search mini skid steers, attachments and carts, compare models and open product pages with sourced specifications. Request forms send nothing in this preview.">', s, count=1)
s = re.sub(r"(<body[^>]*>)", r'\1<div class="prevbar" role="note">PREVIEW for owner review – not the live site. Forms send nothing.</div>', s, count=1)
open(p, "w", encoding="utf-8").write(s)
PY
# photos: the live feed must use https://sce406.com/photos/…; the preview serves the same files from its own copy
sed -i 's#https://sce406.com/photos/#photos/#g; s#https://rpm2050.github.io/sce-feed/photos/#photos/#g' "$OUT/feed.json"
rm -f "$OUT/robots.txt" "$OUT/sitemap.xml"
echo "preview built: $OUT"
