"""Passport public scan page: privacy + mobile layout. Run: python3 tests/test_passport_page.py"""
import json, os, subprocess, sys, shutil, tempfile, threading, http.server, functools, copy
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.path.join(ROOT, "tools"))
import passport_page as pp
ok = n = 0
def t(name, cond):
    global ok, n; n += 1; ok += bool(cond); print(("PASS " if cond else "FAIL ") + name)
P = json.load(open(os.path.join(ROOT, "passport/samples/26-041.json")))
V = pp.public_view(P); page = pp.build(V)
t("public view has no sale/inspection", not any(k in V for k in ("sale", "inspection")))
for bad in ("TEST Buyer", "O-TEST01", "6000", "6,000", "$", "inspection", "Tires, wheels"):
    t("page omits " + bad, bad not in page)
t("noindex", 'name="robots" content="noindex"' in page)
t("test banner", "TEST PASSPORT" in page)
t("unverified tagged", "maker's listing" in page and "to confirm" in page)
t("missing serial left out", "Serial / VIN" not in page)
t("no manual -> honest note", "not yet on file" in page)
t("contact buttons carry code", "tel:+14066466225" in page and "Passport%20GC42S-TEST01" in page)
Q = copy.deepcopy(P); Q["env"] = "live"; Q["unit"]["serialOrVin"] = {"value": "LFT123456789", "verified": True}
Q["model"]["make"]["verified"] = True; Q["model"]["oemManual"] = {"value": "https://example.com/m.pdf", "verified": True}
p2 = pp.build(pp.public_view(Q))
t("live: no test banner", "TEST PASSPORT" not in p2)
t("serial last 4 only", "6789" in p2 and "LFT12345" not in p2)
t("verified manual linked", "https://example.com/m.pdf" in p2)
t("verified make plain", "Future <i" not in p2 and "Future" in p2)
d = tempfile.mkdtemp(); subprocess.run([sys.executable, os.path.join(ROOT, "tools/passport_page.py"), os.path.join(ROOT, "passport/samples/26-041.json"), "--out", d], check=True, capture_output=True)
os.makedirs(d + "/img"); os.makedirs(d + "/photos")
shutil.copy(ROOT + "/img/sce-logo-sm.png", d + "/img/"); shutil.copy(ROOT + "/photos/26-041-01-4e52098a.jpg", d + "/photos/")
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=d))
srv.RequestHandlerClass.log_message = lambda *a: None; threading.Thread(target=srv.serve_forever, daemon=True).start()
url = "http://127.0.0.1:%d/p/GC42S-TEST01/" % srv.server_port
with sync_playwright() as pw:
    b = pw.chromium.launch()
    for w, h in ((390, 844), (1280, 900)):
        pg = b.new_page(viewport={"width": w, "height": h}); r = pg.goto(url)
        t(f"{w}: loads 200", r.status == 200)
        t(f"{w}: no sideways scroll", pg.evaluate("document.documentElement.scrollWidth<=innerWidth+1"))
        t(f"{w}: images load", pg.evaluate("[...document.images].every(i=>i.complete&&i.naturalWidth>0)"))
        t(f"{w}: no scripts", pg.evaluate("document.scripts.length") == 0)
        pg.screenshot(path=f"/tmp/pp-{w}.png", full_page=True)
    b.close()
srv.shutdown(); print(f"{ok} / {n}"); sys.exit(0 if ok == n else 1)
