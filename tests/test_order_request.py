"""Rob Dec 17 'done when': browse carts directly, explore the SL-1050K fully, submit a no-payment order request on iPhone.
Builds the test site like the sandbox workflow (PAY_ON + CHECKOUT_URL pointed at a stub of the sandbox service) and runs at 390 + 1440.
Run: python3 tests/test_order_request.py"""
import os, sys, shutil, threading, json, subprocess
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = "/tmp/oreq_site"; shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)
for x in "index.html checkout.json freight.json zip3.json zip5-local.json payments.json order.js order.css catalog.js catalog.css theme.json img media photos vin fonts promo garage".split():
    p = os.path.join(ROOT, x)
    if os.path.isdir(p): shutil.copytree(p, os.path.join(OUT, x))
    elif os.path.exists(p): shutil.copy(p, OUT)
main = json.loads(subprocess.run(["git", "-C", ROOT, "show", "origin/main:feed.json"], capture_output=True, text=True, check=True).stdout)
json.dump(main, open("/tmp/rpm-feed.json", "w"))
subprocess.run([sys.executable, os.path.join(ROOT, "tools/build_preview_feed.py"), "/tmp/rpm-feed.json", os.path.join(ROOT, "preview/feed-cat.json"), os.path.join(OUT, "feed.json")], check=True, capture_output=True)
c = open(os.path.join(OUT, "catalog.js")).read().replace('const PAY_ON=false;', 'const PAY_ON=true;').replace('const CHECKOUT_URL="";', 'const CHECKOUT_URL="http://127.0.0.1:8788/svc";')
open(os.path.join(OUT, "catalog.js"), "w").write(c)
GOT = []
class H(SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=OUT, **k)
    def log_message(s, *a): pass
    def do_POST(s):
        n = int(s.headers.get("content-length", 0)); body = json.loads(s.rfile.read(n) or b"{}")
        if s.path == "/svc/intake": GOT.append(body.get("rec")); out = b'{"ok":true}'
        else: out = b'{"ok":false}'
        s.send_response(200); s.send_header("Content-Type", "application/json"); s.send_header("Content-Length", str(len(out))); s.end_headers(); s.wfile.write(out)
    def do_GET(s):
        if s.path.startswith("/svc/"): out = b'{}'; s.send_response(200); s.send_header("Content-Type", "application/json"); s.send_header("Content-Length", "2"); s.end_headers(); s.wfile.write(out); return
        return super().do_GET()
srv = ThreadingHTTPServer(("127.0.0.1", 8788), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
B = "http://127.0.0.1:8788/"
ok = n = 0
def t(name, c):
    global ok, n; n += 1; ok += bool(c); print(("PASS " if c else "FAIL ") + name)
with sync_playwright() as pw:
    b = pw.chromium.launch()
    for W in (390, 1440):
        ctx = b.new_context(viewport={"width": W, "height": 844}, is_mobile=W < 500, has_touch=W < 500)
        pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        # 1) carts directly from the home page
        pg.goto(B); pg.wait_for_timeout(1500)
        a = pg.locator('#home a[href="#cat/property-carts"]:visible').first; a.scroll_into_view_if_needed(); a.click(); pg.wait_for_timeout(900)
        names = pg.locator("#cat-grid .ccard h3").all_inner_texts()
        t(f"[{W}] 'Shop the carts' opens carts only", pg.inner_text("#cat-show h1") == "Golf & property carts" and names and all("Creekside" in x or "cart" in x.lower() for x in names))   # launch Dec 27: coming-soon SL-GC42S carts also listed
        pg.goto(B + "#cat/attachments"); pg.wait_for_timeout(700)
        cats = set(pg.evaluate("[...document.querySelectorAll('#cat-grid .ccard')].length") and pg.locator("#cat-grid .ccard h3").all_inner_texts())
        t(f"[{W}] home 'Attachments' shows skid AND excavator attachments", pg.inner_text("#cat-show h1") == "Attachments" and any("GY-K302" in x for x in cats) and any("GY-ML45" in x for x in cats))
        pg.goto(B + "#cat/snow-pushers"); pg.wait_for_timeout(600)
        t(f"[{W}] 'Snow pushers' never shows unrelated attachments", pg.inner_text("#cat-show h1") == "Snow pushers" and not any("GY-" in x for x in pg.locator("#cat-grid .ccard h3").all_inner_texts()))
        pg.goto(B); pg.wait_for_timeout(1800)
        c1050 = pg.locator('#ordg [data-f="skid-sl1050k"], #ordg a[href="#model/SCE-007"]').first
        if c1050.count():
            c1050.scroll_into_view_if_needed(); c1050.click(); pg.wait_for_timeout(800)
            t(f"[{W}] home SL-1050K card opens its full product page", "#model/SCE-007" in pg.url and "How ordering works" in pg.inner_text("#cat-model"))
        # 2) SL-1050K full page
        pg.goto(B + "#model/SCE-007"); pg.wait_for_timeout(800); mp = pg.inner_text("#cat-model")
        t(f"[{W}] 1050K (Rob Dec 19): $15,000, Available to source, demo by appointment, no lead time", all(k in mp for k in ("$15,000", "Available to source", "Schedule a demo")) and not any(k in mp for k in ("2–3 weeks", "weeks", "Kubota")))
        t(f"[{W}] 1050K: brand image labeled as illustration, not passed off as the machine", "Illustration – not the exact machine" in mp)
        t(f"[{W}] 1050K: no unverified specs", not any(w in mp for w in ("advertised", "disputed", "D1105")))
        # 3) add to request cart, submit, no payment
        pg.evaluate("localStorage.clear()"); pg.goto(B + "#model/SCE-007"); pg.wait_for_timeout(500)
        pg.click("#cat-model .macts [data-act=rqadd]"); pg.wait_for_selector(".rqform")
        t(f"[{W}] cart line: 1050K × 1, $15,000, estimated total", pg.locator(".rqlist li").count() == 1 and "$15,000" in pg.inner_text(".rqlist") and "Estimated total: $15,000" in pg.inner_text("#cat-model"))
        pg.click(".rqlist [data-rq='+']"); pg.wait_for_timeout(200)
        t(f"[{W}] quantity + updates total", "$30,000" in pg.inner_text("#cat-model"))
        pg.click(".rqlist [data-rq='-']"); pg.wait_for_timeout(200)
        pg.click(".rqform button[type=submit]"); pg.wait_for_timeout(200)
        t(f"[{W}] validation: name/contact/consent required", pg.is_visible(".rqform .cerr"))
        pg.check(".rqform input[value^='Local delivery']"); pg.fill(".rqform [name=n]", "TEST Rob iPhone"); pg.fill(".rqform [name=c]", "test@example.com"); pg.check(".rqform [name=ok]")
        pg.click(".rqform button[type=submit]"); pg.wait_for_timeout(200)
        t(f"[{W}] delivery needs ZIP", "ZIP" in pg.inner_text(".rqform .cerr"))
        pg.fill(".rqform [name=z]", "59833"); before = len(GOT)
        pg.click(".rqform button[type=submit]"); pg.wait_for_timeout(800)
        rec = GOT[-1] if len(GOT) > before else {}
        t(f"[{W}] sent once to the (sandbox) service, no payment", len(GOT) == before + 1 and rec.get("paymentMethod", "").startswith("none") and "SCE-007" in rec.get("catalogId", "") and rec.get("zip") == "59833")
        t(f"[{W}] confirmation with reference, 'Nothing was charged', cart emptied", "Order request sent" in pg.inner_text("#cat-model") and "Nothing was charged" in pg.inner_text("#cat-model") and pg.evaluate("localStorage.getItem('sce-req')") == "[]")
        t(f"[{W}] no Square / payment page opened", "squareup" not in pg.url and pg.url.startswith(B))
        t(f"[{W}] fits the screen", pg.evaluate("document.documentElement.scrollWidth") <= W)
        if W == 390:
            pg.goto(B + "#model/SCE-007"); pg.wait_for_timeout(600); pg.screenshot(path="/tmp/oreq_1050_390.png", full_page=True)
            pg.click("#cat-model .macts [data-act=rqadd]"); pg.wait_for_selector(".rqform"); pg.screenshot(path="/tmp/oreq_cart_390.png", full_page=True)
        t(f"[{W}] no JS errors", not errs)
        ctx.close()
    b.close()
srv.shutdown(); print(f"{ok} / {n}"); sys.exit(0 if ok == n else 1)
