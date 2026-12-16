"""Every page and every item fits a phone (no sideways scroll) + 44px tap targets on product cards.
Run: python3 tests/test_mobile_fit.py   (site served on localhost:8773)"""
import json, os, sys
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ids = [x.get("item") or x.get("id") for x in json.load(open(os.path.join(ROOT, "feed.json")))["inventory"]]
ok = n = 0
def t(name, c):
    global ok, n; n += 1; ok += bool(c); print(("PASS " if c else "FAIL ") + name)
with sync_playwright() as pw:
    b = pw.chromium.launch()
    for W in (360, 390):
        pg = b.new_page(viewport={"width": W, "height": 844})
        pg.route("https://rpm2050.github.io/sce-feed/**", lambda r: r.fulfill(path=os.path.join(ROOT, r.request.url.split("/sce-feed/", 1)[1].split("?")[0])))
        pg.route("https://api.weather.gov/**", lambda r: r.abort())
        pg.goto("http://localhost:8773/#showroom"); pg.wait_for_timeout(2000)
        h = pg.evaluate("Math.min(...[...document.querySelectorAll('.clinks a,.clinks .lnk')].map(e=>e.getBoundingClientRect().height))")
        t(f"[{W}] card links ≥44px tall ({h:.0f})", h >= 44)
        for hsh in ["#showroom", "#about", "#contact", "#find"] + ["#item/" + i for i in ids]:
            pg.goto("http://localhost:8773/" + hsh); pg.wait_for_timeout(500)
            sw = pg.evaluate("document.documentElement.scrollWidth")
            t(f"[{W}] {hsh} fits ({sw})", sw <= W)
        pg.close()
    b.close()
print(f"{ok} / {n}"); sys.exit(0 if ok == n else 1)
