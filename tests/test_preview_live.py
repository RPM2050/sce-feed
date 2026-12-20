"""Test site reads RPM's CURRENT feed (Rob Dec 17 'preview edited products'). Builds the sandbox site as the workflow does,
points preview-live.js at a local copy of RPM's feed that we then 'edit', and checks the edits show without a redeploy.
Run: python3 tests/test_preview_live.py"""
import os, sys, shutil, threading, json, subprocess
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = "/tmp/plive_site"; shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)
for x in "index.html checkout.json freight.json zip3.json zip5-local.json payments.json order.js order.css catalog.js catalog.css theme.json img media photos vin fonts promo garage preview-live.js catalog-norm.js".split():
    p = os.path.join(ROOT, x)
    if os.path.isdir(p): shutil.copytree(p, os.path.join(OUT, x))
    elif os.path.exists(p): shutil.copy(p, OUT)
main = json.loads(subprocess.run(["git", "-C", ROOT, "show", "origin/main:feed.json"], capture_output=True, text=True, check=True).stdout)
json.dump(main, open("/tmp/rpm-feed.json", "w"))
subprocess.run([sys.executable, os.path.join(ROOT, "tools/build_preview_feed.py"), "/tmp/rpm-feed.json", os.path.join(ROOT, "preview/feed-cat.json"), os.path.join(OUT, "feed.json")], check=True, capture_output=True)
h = open(os.path.join(OUT, "index.html")).read().replace("<head>", '<head><script src="catalog-norm.js"></script><script src="preview-live.js"></script>', 1)
h = h.replace("<body", '<body><div class="sbx">SANDBOX TEST SITE</div><span hidden', 1).replace('<span hidden>', '<span hidden></span>', 1) if False else h
open(os.path.join(OUT, "index.html"), "w").write(h)
js = open(os.path.join(OUT, "preview-live.js")).read().replace("https://raw.githubusercontent.com/RPM2050/sce-feed/main/feed.json", "/rpm/feed.json").replace("https://sce406.com/feed.json", "/rpm/none.json")
open(os.path.join(OUT, "preview-live.js"), "w").write(js)
os.makedirs(os.path.join(OUT, "rpm"))
live = json.loads(json.dumps(main))
# simulate Rob editing in RPM: FT-323TZ price 3800 -> 3700; one Creekside 4 unit sells
for i in live["inventory"]:
    if i["item"] == "26-042": i["price"] = 3700
    if i["item"] == "26-047": i["availability"] = "sold"
live["generated"] = "2026-12-17T16:00:00Z"
json.dump(live, open(os.path.join(OUT, "rpm/feed.json"), "w"))
H = type("H", (SimpleHTTPRequestHandler,), {"__init__": lambda s, *a, **k: SimpleHTTPRequestHandler.__init__(s, *a, directory=OUT, **k), "log_message": lambda *a: None})
srv = ThreadingHTTPServer(("127.0.0.1", 8787), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
ok = n = 0
def t(name, c):
    global ok, n; n += 1; ok += bool(c); print(("PASS " if c else "FAIL ") + name)
with sync_playwright() as pw:
    b = pw.chromium.launch()
    for W in (390, 1440):
        pg = b.new_page(viewport={"width": W, "height": 900}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto("http://127.0.0.1:8787/#model/SCE-002"); pg.wait_for_timeout(1500); body = pg.inner_text("body")
        t(f"[{W}] RPM edit shows: FT-323TZ now $3,700 (baked copy said $3,800)", "$3,700" in pg.inner_text("#cat-model") and "$3,800" not in pg.inner_text("#cat-model"))
        t(f"[{W}] banner says products come from RPM's live feed", "RPM live feed 2026-12-17T16:00:00Z" in body)
        t(f"[{W}] owner 'edit in RPM' link to the exact RPM item", pg.locator(".pvedit a[href*='#inventory?item=26-042']").count() == 1)
        pg.goto("http://127.0.0.1:8787/#model/SCE-026"); pg.wait_for_timeout(800)
        t(f"[{W}] sold unit drops off: Creekside 4 no longer lists 26-047 (26-046 already sold in RPM, Dec 19)", "26-047" not in pg.inner_text("#cat-model") and "26-046" not in pg.inner_text("#cat-model"))
        pg.goto("http://127.0.0.1:8787/#item/26-042"); pg.wait_for_timeout(1200)
        t(f"[{W}] item page uses the same RPM data ($3,700)", "$3,700" in pg.inner_text("body"))
        t(f"[{W}] no JS errors", not errs)
        pg.close()
    # RPM feed unreachable -> baked copy, clearly labeled
    os.remove(os.path.join(OUT, "rpm/feed.json"))
    pg = b.new_page(viewport={"width": 390, "height": 900}); pg.goto("http://127.0.0.1:8787/#model/SCE-002"); pg.wait_for_timeout(1500)
    t("[390] RPM feed unreachable: falls back to baked copy and says so", "$3,800" in pg.inner_text("#cat-model") and "not reachable" in pg.inner_text("body"))
    b.close()
srv.shutdown(); print(f"{ok} / {n}"); sys.exit(0 if ok == n else 1)
