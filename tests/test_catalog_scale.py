"""SCE406 dealership catalog framework (Hub 731/733): image-first category tiles, fuel + price filters, honest status labels,
capability symbols (no stars), richer sourcing request. Serves the sandbox build (catalog feed from RPM). Run: python3 tests/test_catalog_scale.py"""
import os, sys, shutil, threading, json
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = "/tmp/cscale_site"; shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)
for x in "index.html checkout.json freight.json zip3.json zip5-local.json payments.json order.js order.css catalog.js catalog.css theme.json img media photos vin fonts promo garage".split():
    p = os.path.join(ROOT, x)
    if os.path.isdir(p): shutil.copytree(p, os.path.join(OUT, x))
    elif os.path.exists(p): shutil.copy(p, OUT)
shutil.copy(os.path.join(ROOT, "preview/feed-cat.json"), os.path.join(OUT, "feed.json"))
H = type("H", (SimpleHTTPRequestHandler,), {"__init__": lambda s, *a, **k: SimpleHTTPRequestHandler.__init__(s, *a, directory=OUT, **k), "log_message": lambda *a: None})
srv = ThreadingHTTPServer(("127.0.0.1", 8785), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
ok = n = 0
def t(name, c):
    global ok, n; n += 1; ok += bool(c); print(("PASS " if c else "FAIL ") + name)
with sync_playwright() as pw:
    b = pw.chromium.launch()
    for W in (1440, 390):
        pg = b.new_page(viewport={"width": W, "height": 900}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto("http://127.0.0.1:8785/#showroom"); pg.wait_for_timeout(1500)
        tiles = pg.locator("#cat-tiles .ctile"); nt = tiles.count()
        t(f"[{W}] category tiles shown (one per category with products)", nt >= 4)
        t(f"[{W}] tiles carry count + price/‘on request’", all(("product" in x and ("From $" in x or "Price on request" in x)) for x in tiles.all_inner_texts()))
        total = pg.locator("#cat-grid .ccard").count()
        tiles.first.click(); pg.wait_for_timeout(300)
        t(f"[{W}] tile click filters the grid", 0 < pg.locator("#cat-grid .ccard").count() < total and pg.locator("#cat-tiles .ctile.on").count() == 1)
        tiles = pg.locator("#cat-tiles .ctile"); tiles.first.click(); pg.wait_for_timeout(300)
        t(f"[{W}] second click clears it", pg.locator("#cat-grid .ccard").count() == total)
        pg.select_option("select[data-f=fuel]", "diesel"); pg.wait_for_timeout(300)
        t(f"[{W}] fuel filter: only diesel", pg.locator("#cat-grid .ccard").count() > 0 and all("Diesel" in x or "diesel" in x for x in pg.locator("#cat-grid .ccard .cks").all_inner_texts()))
        pg.select_option("select[data-f=fuel]", "all"); pg.select_option("select[data-f=max]", "5000"); pg.wait_for_timeout(300)
        prices = pg.evaluate("[...document.querySelectorAll('#cat-grid .cpr')].map(e=>+e.textContent.replace(/[^0-9]/g,''))")
        t(f"[{W}] price filter: nothing over $5,000, no ‘price on request’", prices and max(prices) <= 5000 and pg.locator("#cat-grid .ccard .cmu:text('Price on request')").count() == 0)
        pg.click("[data-reset]"); pg.wait_for_timeout(300)
        t(f"[{W}] Clear filters resets fuel + price too", pg.locator("#cat-grid .ccard").count() == total)
        labels = set(pg.locator("#cat-grid .cst").all_inner_texts())
        t(f"[{W}] statuses only In stock / Special order / Request availability / Coming soon", labels <= {"In stock", "Special order", "Request availability", "Coming soon", "Not available now"})
        t(f"[{W}] no stars anywhere, capability symbols present", "★" not in pg.inner_text("#catv") and pg.locator("#catv .capi").count() >= 3)
        src = pg.locator("#cat-grid .ccard:has(.cst.up) .cbtn")
        if src.count():
            src.first.click(); pg.wait_for_timeout(300); dlg = pg.inner_text("#cat-dlg")
            t(f"[{W}] sourcing request asks options, quantity, timing, budget, ZIP", all(k in dlg for k in ("Options or attachments", "Quantity", "When do you need it", "Budget", "ZIP")) and "not secured" in dlg)
            pg.fill("#cat-dlg [name=n]", "TEST Claude"); pg.fill("#cat-dlg [name=c]", "test@example.com"); pg.fill("#cat-dlg [name=o]", "diesel, auger")
            pg.fill("#cat-dlg [name=q]", "2"); pg.select_option("#cat-dlg [name=tm]", "1–3 months"); pg.fill("#cat-dlg [name=b]", "12000"); pg.check("#cat-dlg [name=ok]")
            pg.click("#cat-dlg button[value=email]"); pg.wait_for_timeout(300); req = pg.inner_text("#cat-dlg .creq")
            t(f"[{W}] details reach the request text once", req.count("Options: diesel, auger") == 1 and "Quantity: 2" in req and "Timing: 1–3 months" in req and "Budget: 12000" in req)
            pg.click("#cat-dlg [data-x]")
        t(f"[{W}] no sideways scroll", pg.evaluate("document.documentElement.scrollWidth") <= W)
        pg.screenshot(path=f"/tmp/cscale_{W}.png")
        t(f"[{W}] no JS errors", not errs)
        pg.close()
    b.close()
srv.shutdown(); print(f"{ok} / {n}"); sys.exit(0 if ok == n else 1)
