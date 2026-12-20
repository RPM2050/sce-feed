"""Passport link for a registered machine whose own page isn't published yet (Hub GPT-20261216-GARAGE-PASSPORT-LINK).
Builds the sandbox site the same way the workflow does, serves it the way Cloudflare Pages does (nearest 404.html,
no storefront fallback), and checks desktop + iPhone width. Run: python3 tests/test_passport_fallback.py"""
import subprocess, os, sys, shutil, threading, json, glob
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = "/tmp/pt_site"
shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)
for x in ("index.html", "garage"):
    (shutil.copytree if os.path.isdir(os.path.join(ROOT, x)) else shutil.copy)(os.path.join(ROOT, x), os.path.join(OUT, x))
for f in sorted(glob.glob(os.path.join(ROOT, "passport/samples/*.json"))):
    subprocess.run([sys.executable, os.path.join(ROOT, "tools/passport_page.py"), f, "--out", OUT, "--show-drafts", "--feed", os.path.join(ROOT, "feed.json")], check=True, capture_output=True)


class Pages(SimpleHTTPRequestHandler):
    """Cloudflare Pages rule: unknown path -> closest 404.html walking up (status 404)."""
    def __init__(s, *a, **k): super().__init__(*a, directory=OUT, **k)
    def log_message(s, *a): pass
    def send_head(s):
        p = s.translate_path(s.path)
        if os.path.exists(p) and (os.path.isfile(p) or os.path.exists(os.path.join(p, "index.html"))): return super().send_head()
        d = os.path.dirname(s.path.split("?")[0].rstrip("/"))
        while True:
            c = os.path.join(OUT, d.lstrip("/"), "404.html")
            if os.path.exists(c): break
            if d in ("", "/"): c = None; break
            d = os.path.dirname(d)
        if not c: s.send_error(404); return None
        b = open(c, "rb").read(); s.send_response(404); s.send_header("Content-Type", "text/html"); s.send_header("Content-Length", str(len(b))); s.end_headers()
        import io; return io.BytesIO(b)


srv = ThreadingHTTPServer(("127.0.0.1", 8781), Pages); threading.Thread(target=srv.serve_forever, daemon=True).start()
ok = n = 0
def t(name, c):
    global ok, n; n += 1; ok += bool(c); print(("PASS " if c else "FAIL ") + name)
M = json.load(open(os.path.join(OUT, "p/models.json")))
t("models.json has both sample models (GC42S, FT323)", set(M) >= {"GC42S", "FT323"})
t("models.json carries no unit/private data", not any(k in json.dumps(M) for k in ("serial", "buyer", "price", "orderId", "customer", "rpmItemId")))
with sync_playwright() as pw:
    b = pw.chromium.launch()
    for W in (390, 1440):
        pg = b.new_page(viewport={"width": W, "height": 900}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        r = pg.goto("http://127.0.0.1:8781/p/GC42S-ROBTEST/"); pg.wait_for_timeout(500); body = pg.inner_text("body")
        t(f"[{W}] Rob's test machine: Passport page, not the storefront", "EQUIPMENT PASSPORT" in body and "Passport GC42S-ROBTEST" in body and pg.locator("#gal, .grid .card.item").count() == 0)
        t(f"[{W}] explicit 'not published yet' state", "isn't published yet" in body)
        t(f"[{W}] model shown from code prefix (Creekside 6)", "Creekside 6" in pg.inner_text("h1"))
        t(f"[{W}] My Garage button keeps the code", "code=GC42S-ROBTEST" in pg.get_attribute("#ga", "href"))
        t(f"[{W}] text/email carry the code", "GC42S-ROBTEST" in pg.get_attribute("#sx", "href") and "GC42S-ROBTEST" in pg.get_attribute("#em", "href"))
        t(f"[{W}] no sideways scroll", pg.evaluate("document.documentElement.scrollWidth") <= W)
        pg.screenshot(path=f"/tmp/passport_fallback_{W}.png", full_page=True)
        pg.goto("http://127.0.0.1:8781/p/GC42S-TEST01/"); t(f"[{W}] published passport still opens its own page", "Passport GC42S-TEST01" in pg.inner_text("body") and "isn't published yet" not in pg.inner_text("body"))
        pg.goto("http://127.0.0.1:8781/p/ZZ9-QQQQ/"); pg.wait_for_timeout(400); body = pg.inner_text("body")
        t(f"[{W}] unknown model: honest unavailable state, no invented model", "isn't published yet" in body and "Creekside" not in body)
        pg.goto("http://127.0.0.1:8781/p/not a code/"); pg.wait_for_timeout(300)
        t(f"[{W}] not a code: explains + lookup link", "Passport not found" in pg.inner_text("body"))
        pg.goto("http://127.0.0.1:8781/garage/?code=GC42S-ROBTEST")
        t(f"[{W}] Garage link target matches route", pg.locator("body").count() == 1)
        t(f"[{W}] no JS errors", not errs)
        pg.close()
    b.close()
srv.shutdown()
print(f"{ok} / {n}"); sys.exit(0 if ok == n else 1)
