"""RPM inventory[].tier (Eng 01 C-0306): shown with the capability symbol only when Rob set it; absent = nothing. Run: python3 tests/test_tier.py"""
import os, shutil, threading, json
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = "/tmp/tier_site"; shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)
for x in "index.html checkout.json freight.json zip3.json zip5-local.json payments.json order.js order.css catalog.js catalog.css theme.json img media photos vin fonts promo".split():
    p = os.path.join(ROOT, x)
    if os.path.isdir(p): shutil.copytree(p, os.path.join(OUT, x))
    elif os.path.exists(p): shutil.copy(p, OUT)
d = json.load(open(os.path.join(ROOT, "preview/feed-cat.json")))
inv = d.get("inventory") or d.get("items") or []
key = "inventory" if "inventory" in d else "items"
carts = [i for i in inv if str(i.get("item")) in ("26-046", "26-041")]
assert len(carts) == 2, [i.get("item") for i in inv][:20]
for i in inv: i.pop("tier", None)
next(i for i in inv if i["item"] == "26-046")["tier"] = "Landowner"
json.dump(d, open(os.path.join(OUT, "feed.json"), "w"))
H = type("H", (SimpleHTTPRequestHandler,), {"__init__": lambda s, *a, **k: SimpleHTTPRequestHandler.__init__(s, *a, directory=OUT, **k), "log_message": lambda *a: None})
srv = ThreadingHTTPServer(("127.0.0.1", 8791), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
ok = n = 0
def t(name, c):
    global ok, n; n += 1; ok += bool(c); print(("PASS " if c else "FAIL ") + name)
with sync_playwright() as pw:
    b = pw.chromium.launch()
    for W in (1440, 390):
        pg = b.new_page(viewport={"width": W, "height": 900}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto("http://127.0.0.1:8791/#item/26-046"); pg.wait_for_timeout(1500)
        t(f"[{W}] item with tier shows symbol + Landowner Series", pg.locator("#prod-in .itier.ser-landowner .capi svg").count() == 1 and "Landowner Series" in pg.inner_text("#prod-in .itier"))
        pg.goto("http://127.0.0.1:8791/#item/26-041"); pg.wait_for_timeout(600)
        t(f"[{W}] item without tier shows nothing", pg.locator("#prod-in .itier").count() == 0 and pg.locator("#prod-in h1").count() == 1)
        pg.goto("http://127.0.0.1:8791/#shop"); pg.wait_for_timeout(800)
        t(f"[{W}] shop card shows tier only on the tiered item", pg.locator(".cb .cser.ser-landowner").count() >= 1 and pg.locator(".cb .cser").count() == pg.locator(".cb .cser.ser-landowner").count())
        t(f"[{W}] no page errors", not errs)
        t(f"[{W}] no sideways scroll", pg.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    b.close()
print(f"{ok} / {n}"); srv.shutdown()
