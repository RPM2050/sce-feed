"""C-0405-E02 design preview: optional public Coming soon section. Default OFF; shows only with RPM's master switch;
private inbound fields never reach the public feed; no buy/checkout; interest goes through the existing notify request."""
import os, sys, json, subprocess, shutil, tempfile, threading, http.server, functools
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); R = []
def t(n, c, x=""): R.append(c); print(("PASS " if c else "FAIL ") + n, "" if c else x)
base = json.load(open(os.path.join(ROOT, "feed.json")))
UNITS = [{"itemNo": "26-166", "title": "SDLOOL GC42S 4-seat golf cart (TEST)", "category": "cart", "price": 6500, "photos": ["https://sce406.com/photos/x.jpg", "https://evil.example/p.jpg"],
          "description": "Test unit", "availability": "arriving_january", "lot": "1855", "auction": "Ritchie", "cost": 3504, "pickupBy": "2026-12-30", "location": "Chehalis"},
         {"itemNo": "26-169", "title": "Snow pusher 92.5 in (TEST)", "category": "attach", "availability": "arriving_soon"},
         {"itemNo": "26-170", "title": "Bad wording (TEST)", "availability": "pickup by Dec 30"}]
def build(on):
    tmp = tempfile.mkdtemp(); f = dict(base, comingSoon=UNITS, comingSoonOn=on); fp = os.path.join(tmp, "rpm.json"); json.dump(f, open(fp, "w"))
    out = os.path.join(tmp, "feed.json"); live = os.path.join(ROOT, "catalog-live.json")
    subprocess.run(["node", os.path.join(ROOT, "tools/build_live_feed.mjs"), fp, live if os.path.exists(live) else "/nonexistent", out, os.path.join(ROOT, "launch-hold.json")], check=True, capture_output=True)
    return tmp, json.load(open(out))
tmp_off, off = build(False); tmp_on, on = build(True)
s = json.dumps(on["comingSoon"])
t("switch off by default → comingSoonOn false", off["comingSoonOn"] is False)
t("switch on → comingSoonOn true", on["comingSoonOn"] is True)
t("only whitelisted public fields (no lot/auction/cost/pickup/location)", not any(k in s for k in ("lot", "Ritchie", "3504", "pickupBy", "2026-12-30", "Chehalis")), s)
t("uncontrolled wording dropped (2 of 3 units kept)", len(on["comingSoon"]) == 2)
t("photos limited to our own sce406.com/photos", "evil.example" not in s)
site = os.path.join(tmp_on, "site"); shutil.copytree("/tmp/a11y", site); shutil.copy(os.path.join(ROOT, "catalog.js"), site); shutil.copy(os.path.join(ROOT, "catalog.css"), site); shutil.copy(os.path.join(ROOT, "index.html"), site)
for f in ("catalog.js", "catalog.css"):
    import re; h = open(os.path.join(site, "index.html")).read()
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
def serve(feedobj):
    d = tempfile.mkdtemp(); shutil.copytree(site, d, dirs_exist_ok=True); json.dump(feedobj, open(os.path.join(d, "feed.json"), "w"))
    s2 = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=d)); threading.Thread(target=s2.serve_forever, daemon=True).start(); return s2.server_port
p_off, p_on = serve(off), serve(on)
with sync_playwright() as p:
    b = p.chromium.launch()
    for W in (1440, 390):
        for port, label in ((p_off, "off"), (p_on, "on")):
            pg = b.new_page(viewport={"width": W, "height": 900}, is_mobile=W < 500); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
            pg.route("**/*", lambda r, *_: r.continue_() if r.request.url.startswith("http://127.0.0.1") else r.abort())
            pg.goto(f"http://127.0.0.1:{port}/index.html"); pg.wait_for_timeout(1800)
            vis = pg.locator("#coming").is_visible()
            if label == "off": t(f"[{W}] OFF: section hidden", not vis)
            else:
                t(f"[{W}] ON: section visible with 2 cards", vis and pg.locator("#coming .csc").count() == 2)
                x = pg.locator("#coming").text_content()
                t(f"[{W}] ON: controlled wording + price / 'Price coming soon'", "Arriving in January" in x and "Arriving soon" in x and "$6,500" in x and "Price coming soon" in x)
                t(f"[{W}] ON: no buy / checkout / pickup deadline", pg.locator("#coming a[href*='#buy'], #coming [data-act=order], #coming [data-act=rqadd]").count() == 0 and "Dec 30" not in x and "pickup by" not in x.lower())
                pg.locator("#coming .csc button").first.click(); pg.wait_for_timeout(400)
                t(f"[{W}] ON: interest opens the notify request naming the unit", pg.evaluate("document.getElementById('cat-dlg').open") and "26-166" in pg.inner_text("#cat-dlg"))
                pg.locator("#cat-dlg .cdlgx").click(); pg.wait_for_timeout(300)
                if W < 500: pg.locator("#coming").screenshot(path="/home/claude/tpl/coming-soon-preview-iphone.png")
                else: pg.locator("#coming").screenshot(path="/home/claude/tpl/coming-soon-preview-desktop.png")
                t(f"[{W}] no sideways scroll", not pg.evaluate("document.documentElement.scrollWidth>innerWidth"))
            t(f"[{W}] {label}: no page errors", not errs, errs[:2]); pg.close()
    b.close()
print(f"{sum(R)} / {len(R)}"); sys.exit(0 if all(R) else 1)
