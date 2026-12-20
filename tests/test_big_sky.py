"""Design B 'Big Sky' preview checks (Hub GPT-20261216-SCE-BIG-SKY-APPROVED). Serves the sandbox site the way the
workflow builds it (catalog feed from RPM) and checks desktop + iPhone width. Run: python3 tests/test_big_sky.py"""
import os, sys, shutil, threading, json, re
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = "/tmp/bsky_site"; shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)
for x in "index.html checkout.json freight.json zip3.json zip5-local.json payments.json order.js order.css catalog.js catalog.css theme.json img media photos vin fonts promo garage".split():
    p = os.path.join(ROOT, x)
    if os.path.isdir(p): shutil.copytree(p, os.path.join(OUT, x))
    elif os.path.exists(p): shutil.copy(p, OUT)
shutil.copy(os.path.join(ROOT, "preview/feed-cat.json"), os.path.join(OUT, "feed.json"))
H = type("H", (SimpleHTTPRequestHandler,), {"__init__": lambda s, *a, **k: SimpleHTTPRequestHandler.__init__(s, *a, directory=OUT, **k), "log_message": lambda *a: None})
srv = ThreadingHTTPServer(("127.0.0.1", 8783), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
ok = n = 0
def t(name, c):
    global ok, n; n += 1; ok += bool(c); print(("PASS " if c else "FAIL ") + name)
def lum(rgb):
    c = [int(x) / 255 for x in re.findall(r"\d+", rgb)[:3]]
    c = [x / 12.92 if x <= .03928 else ((x + .055) / 1.055) ** 2.4 for x in c]; return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]
def ratio(a, b): A, B = sorted([lum(a), lum(b)], reverse=True); return (A + .05) / (B + .05)
FEED = json.load(open(os.path.join(OUT, "feed.json")))
with sync_playwright() as pw:
    b = pw.chromium.launch()
    for W, Hh in ((1440, 900), (390, 844)):
        pg = b.new_page(viewport={"width": W, "height": Hh}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto("http://127.0.0.1:8783/"); pg.wait_for_timeout(1800)
        t(f"[{W}] Big Sky hero first, with the approved tagline", pg.locator("main#home > section").first.get_attribute("id") == "bsky" and "Built for Montana." in pg.inner_text("#bsky-h") and "Ready for Work." in pg.inner_text("#bsky-h"))
        t(f"[{W}] old dark-overlay hero hidden", not pg.locator(".pv-cine").is_visible())
        bg = pg.evaluate("getComputedStyle(document.querySelector('.bsky')).backgroundColor")
        for sel in ("#bsky-h", ".bsky-s", ".bsky-k", ".bsky-b .p"):
            fg = pg.evaluate(f"getComputedStyle(document.querySelector('{sel}')).color")
            back = pg.evaluate(f"getComputedStyle(document.querySelector('{sel}')).backgroundColor") if sel.endswith(".p") else bg
            t(f"[{W}] contrast {sel} ≥ 4.5:1 (no text over photo)", ratio(fg, back) >= 4.5)
        em = pg.evaluate("getComputedStyle(document.querySelector('#bsky-h em')).color"); t(f"[{W}] orange emphasis readable ≥ 4.5:1", ratio(em, bg) >= 4.5)
        t(f"[{W}] hero photos are SCE's own (machines + Creekside carts)", pg.locator(".bsky-ph img[src*='bsky-machines']").count() == 1 and pg.locator(".bsky-in img[src*='bsky-carts']").count() == 1)
        t(f"[{W}] original SCE406 logo in dark header", pg.locator("header .scebrand svg").count() == 1 and lum(pg.evaluate("getComputedStyle(document.querySelector('header')).backgroundColor")) < .05)
        labels = [x.strip() for x in pg.locator("#snav a").all_inner_texts()]
        t(f"[{W}] nav Home | Shop | Find | Contact + My Garage", labels == ["Home", "Shop", "Find", "Contact", "My Garage"])
        t(f"[{W}] no sideways scroll", pg.evaluate("document.documentElement.scrollWidth") <= W)
        t(f"[{W}] trip/weather strip still present", pg.locator("#trip").count() == 1)
        pg.goto("http://127.0.0.1:8783/#model/SCE-002"); pg.wait_for_timeout(1200); body = pg.inner_text("body")
        live = next(m for m in FEED["catalog"] if m["modelId"] == "SCE-002")
        t(f"[{W}] item page price comes from RPM feed (${live['price']:,})", f"${live['price']:,}" in body)
        t(f"[{W}] item page: Buy + Ask a question", "Buy" in body and "Ask a question" in body)
        pg.goto("http://127.0.0.1:8783/#buy/SCE-002"); pg.wait_for_timeout(1200); body = pg.inner_text("body")
        t(f"[{W}] checkout: pickup default, delivery + freight, total", "pickup" in (pg.evaluate("(document.querySelector('input[type=radio]:checked')||{}).value||''")).lower() and "Delivery" in body and "$75" not in body and "Freight" in body and "Total" in body)
        t(f"[{W}] checkout: request (no live payment)", pg.locator("[data-ogo=req], [data-ogo=pay]").count() >= 1)
        t(f"[{W}] checkout fits screen", pg.evaluate("document.documentElement.scrollWidth") <= W)
        t(f"[{W}] no JS errors", not errs)
        pg.close()
    b.close()
srv.shutdown(); print(f"{ok} / {n}"); sys.exit(0 if ok == n else 1)
