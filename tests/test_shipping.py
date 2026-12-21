"""Pickup, Delivery & Shipping (Rob Dec 20 08:19): homepage section with Rob's copy, expandable FAQ, ZIP inquiry, product-page line;
no rates, no $3,000 threshold, no stock photos, no checkout change. Runs on the live build in /tmp/prevship (tools/build_live_site.sh)."""
import os, re, sys, threading, http.server, functools
from playwright.sync_api import sync_playwright
SITE = os.environ.get("SHIP_SITE", "/tmp/prevship"); OUT = os.environ.get("SHIP_SHOTS"); R = []
def t(n, c): R.append(c); print(("PASS " if c else "FAIL ") + n)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=SITE)); port = srv.server_port
threading.Thread(target=srv.serve_forever, daemon=True).start(); B = f"http://127.0.0.1:{port}/index.html"
PH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "photos")
def route(r):
    u = r.request.url
    if "/photos/" in u:
        fn = os.path.join(PH, u.split("/photos/", 1)[1].split("?")[0]); return r.fulfill(path=fn) if os.path.exists(fn) else r.abort()
    return r.continue_() if u.startswith(f"http://127.0.0.1:{port}") else r.abort()
with sync_playwright() as p:
    b = p.chromium.launch()
    for W, H in ((1440, 1000), (390, 844)):
        pg = b.new_page(viewport={"width": W, "height": H}, device_scale_factor=1 if W > 500 else 2, is_mobile=W < 500, has_touch=W < 500); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e))); pg.route("**/*", route)
        pg.goto(B); pg.wait_for_timeout(2200); s = pg.locator("#shipping"); x = s.inner_text()
        t(f"[{W}] section with Rob's heading + 4 options", "Getting your equipment home shouldn't be the hard part." in x and pg.locator("#shipping .shipc").count() == 4
          and all(k in x.upper() for k in ("FREE LOCAL PICKUP", "EQUIPMENT DELIVERY", "FREIGHT & SHIPPING", "COORDINATED DELIVERIES")))
        t(f"[{W}] trucks, tilt-deck trailers, forklifts line", "tilt-deck trailers, forklifts" in x)
        t(f"[{W}] no rates, no $ amounts, no $3,000 threshold anywhere on home", "$" not in x and not re.search(r"3,000|\$75|per mile", pg.inner_text("body")))
        t(f"[{W}] no photo placeholders, no stock images (Rob 18:23)", pg.locator("#shipping .shipph").count() == 0 and pg.locator("#shipping img").count() == 0)
        a = pg.locator("#about-inquiry button")
        t(f"[{W}] Equipment inquiry right after About", a.count() == 1 and pg.evaluate("document.getElementById('about').nextElementSibling.id") == "about-inquiry")
        a.scroll_into_view_if_needed(); a.click(); pg.wait_for_timeout(400)
        t(f"[{W}] About inquiry opens the find-a-machine request", pg.evaluate("document.getElementById('cat-dlg').open") and "What are you looking for" in pg.inner_text("#cat-dlg"))
        pg.locator("#cat-dlg .cdlgx").click(); pg.wait_for_timeout(300)
        t(f"[{W}] FAQ hidden until the button", not pg.locator("#ship-more").is_visible())
        pg.locator("#ship-open").scroll_into_view_if_needed(); pg.locator("#ship-open").click(); pg.wait_for_timeout(300)
        t(f"[{W}] Explore button opens 6 expandable answers", pg.locator("#ship-more").is_visible() and pg.locator("#ship-more details").count() == 6 and pg.get_attribute("#ship-open", "aria-expanded") == "true")
        pg.locator("#ship-more details summary").nth(2).click(); pg.wait_for_timeout(200)
        t(f"[{W}] answer expands", "quoted individually" in pg.locator("#ship-more details").nth(2).inner_text())
        if OUT: pg.locator("#shipping").screenshot(path=os.path.join(OUT, f"Pickup Delivery Shipping {'desktop' if W > 500 else 'iphone'}.png"))
        pg.locator("#ship-ask").click(); pg.wait_for_timeout(400); d = pg.inner_text("#cat-dlg")
        t(f"[{W}] ZIP inquiry = existing freight-quote request", pg.evaluate("document.getElementById('cat-dlg').open") and "Freight quote" in d and "ZIP" in d)
        pg.locator("#cat-dlg .cdlgx").click(); pg.wait_for_timeout(300)
        t(f"[{W}] no sideways scroll", not pg.evaluate("document.documentElement.scrollWidth>innerWidth"))
        pg.goto(B + "#showroom"); pg.wait_for_timeout(1500)
        mids = pg.evaluate("[...new Set([...document.querySelectorAll('#cat-grid a[href^=\"#model/\"]')].map(a=>a.getAttribute('href')))]")
        pg.goto(B + ("#model/sdlool-1050k-skid" if "#model/sdlool-1050k-skid" in mids else mids[0])); pg.wait_for_timeout(1500); m = pg.inner_text("#cat-model")
        t(f"[{W}] product page line + ZIP link", "Pickup, delivery & shipping:" in m and pg.locator("#cat-model .mship button[data-act=freight]").count() == 1)
        t(f"[{W}] no checkout/payment controls", pg.locator("text=/Pay now|Checkout|Buy now/i").count() == 0)
        t(f"[{W}] no page errors", not errs); pg.close()
    b.close()
print(f"{sum(R)} / {len(R)}"); sys.exit(0 if all(R) else 1)
