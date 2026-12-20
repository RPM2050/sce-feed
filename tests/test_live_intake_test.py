"""Variant (Rob Dec 18 07:10, Option A): sandbox build with TEST_SITE=true and INTAKE_URL=<live inbox stub>.
Checks: requests go to the LIVE inbox (not the sandbox payment service), ref R-TEST…, source ends "– TEST"; sandbox-payment records stay on the sandbox service.
Original: Rob Dec 17 22:11: notification requests must reach the intended PRIVATE intake (sandbox service /intake, readable only with RPM's key).
Builds the test site like the sandbox workflow (CHECKOUT_URL -> stub of the sandbox service, preview-live.js injected, TEST feed stub).
Checks: Notify me (normal model) and Notify me when it arrives (incoming-only TEST product) send ONE record each to /intake,
with kind, product, contact and consent; customer sees a reference; no text/email app is needed; nothing charged.
Run: python3 tests/test_notify_intake.py"""
import os, shutil, threading, json, csv, io
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = "/tmp/live_intake_site"; shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)
for x in "index.html checkout.json freight.json zip3.json zip5-local.json payments.json order.js order.css catalog.js catalog.css theme.json img media photos vin fonts promo preview-live.js catalog-norm.js".split():
    p = os.path.join(ROOT, x)
    if os.path.isdir(p): shutil.copytree(p, os.path.join(OUT, x))
    elif os.path.exists(p): shutil.copy(p, OUT)
shutil.copy(os.path.join(ROOT, "preview/feed-cat.json"), os.path.join(OUT, "feed.json"))
os.makedirs(os.path.join(OUT, "rpm")); shutil.copy(os.path.join(ROOT, "preview/feed-cat.json"), os.path.join(OUT, "rpm/feed.json"))
c = open(os.path.join(OUT, "catalog.js")).read().replace('const CHECKOUT_URL="";', 'const CHECKOUT_URL="http://127.0.0.1:8796/svc";').replace('const TEST_SITE=false;','const TEST_SITE=true;').replace('const INTAKE_URL="";','const INTAKE_URL="http://127.0.0.1:8796/live";')
open(os.path.join(OUT, "catalog.js"), "w").write(c)
h = open(os.path.join(OUT, "index.html")).read().replace("<head>", '<head><script src="catalog-norm.js"></script><script src="preview-live.js"></script>', 1); open(os.path.join(OUT, "index.html"), "w").write(h)
js = open(os.path.join(OUT, "preview-live.js")).read().replace("https://raw.githubusercontent.com/RPM2050/sce-feed/main/feed.json", "/rpm/feed.json").replace("https://sce406.com/feed.json", "/rpm/feed.json").replace('"https://docs.google.com/spreadsheets/d/" + SHEET + "/gviz/tq?', '"/gviz/tq?')
open(os.path.join(OUT, "preview-live.js"), "w").write(js)
d = {"format": "sce-feed/1", "test": True, "rev": 7, "at": "2026-12-18T05:00:00Z", "inventory": [], "catalog": [
    {"modelId": "sdlool-gc42s", "name": "SDLOOL GC42S", "category": "cart", "status": "approved", "availability": {"state": "upcoming_sourcing", "quantity": 0, "incoming": 2}, "order": {"mode": "quote", "deposit": None}}]}
buf = io.StringIO(); w = csv.writer(buf, quoting=csv.QUOTE_ALL, lineterminator="\n"); s = json.dumps(d); [w.writerow([s[i:i+200]]) for i in range(0, len(s), 200)]; w.writerow([""])
os.makedirs(os.path.join(OUT, "gviz")); open(os.path.join(OUT, "gviz/tq"), "w").write(buf.getvalue())
GOT = []; PATHS = []
class H(SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=OUT, **k)
    def log_message(s, *a): pass
    def do_OPTIONS(s): s.send_response(204); s.end_headers()
    def do_POST(s):
        n = int(s.headers.get("content-length", 0)); body = json.loads(s.rfile.read(n) or b"{}")
        ok = s.path in ("/svc/intake", "/live/intake")
        if ok: GOT.append(body.get("rec")); PATHS.append(s.path)
        out = json.dumps({"ok": ok, "ref": (body.get("rec") or {}).get("requestId")}).encode()
        s.send_response(200); s.send_header("Content-Type", "application/json"); s.send_header("Content-Length", str(len(out))); s.end_headers(); s.wfile.write(out)
srv = ThreadingHTTPServer(("127.0.0.1", 8796), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
B = "http://127.0.0.1:8796/"
ok = n = 0
def t(name, c):
    global ok, n; n += 1; ok += bool(c); print(("PASS " if c else "FAIL ") + name)
def fill_and_send(pg):
    f = pg.locator("dialog[open] form")
    f.locator('[name="n"]').fill("TEST Eng02"); f.locator('[name="c"]').fill("test@example.invalid")
    if f.locator('[name="z"]').count(): f.locator('[name="z"]').fill("59833")
    f.locator('[name="ok"]').check(); f.locator('button[value="rpm"]').click(); pg.wait_for_timeout(800)
with sync_playwright() as pw:
    b = pw.chromium.launch()
    for W in (390, 1440):
        ctx = b.new_context(viewport={"width": W, "height": 844}, is_mobile=W < 500, has_touch=W < 500)
        before0 = len(GOT)
        pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        before = len(GOT)
        pg.goto(B + "?feed=live#model/SCE-004"); pg.wait_for_timeout(1500)
        pg.locator('#cat-model [data-act="notify"]').first.click(); pg.wait_for_timeout(300)
        t(f"[{W}] Notify me form offers 'Send request' as the main button", pg.locator('dialog[open] button[value="rpm"]').inner_text() == "Send request")
        fill_and_send(pg)
        r = GOT[before] if len(GOT) > before else {}
        t(f"[{W}] one notify record reached the private intake (kind, product, contact, consent)", len(GOT) == before + 1 and r.get("kind") == "Notify-me request" and r.get("catalogId") == "SCE-004" and r.get("customerContact") == "test@example.invalid" and r.get("consent") == "yes")
        t(f"[{W}] customer sees 'Request received' with its reference; nothing charged", "Request received" in pg.inner_text("dialog[open]") and r.get("requestId", "x") in pg.inner_text("dialog[open]") and "Nothing was charged" in pg.inner_text("dialog[open]"))
        pg.locator("dialog[open] [data-x]").click(); pg.wait_for_timeout(150)   # closing steps Back once (phone Back support, Rob Dec 20)
        before = len(GOT)
        pg.goto(B + "?feed=test#model/sdlool-gc42s"); pg.reload(); pg.wait_for_timeout(1800)
        t(f"[{W}] incoming-only TEST product shows 'Notify me when it arrives'", pg.locator('#cat-model [data-act="notify"]').first.inner_text() == "Notify me when it arrives")
        pg.locator('#cat-model [data-act="notify"]').first.click(); pg.wait_for_timeout(300); fill_and_send(pg)
        r = GOT[before] if len(GOT) > before else {}
        t(f"[{W}] arriving-soon notification reached the intake once (product sdlool-gc42s, state arriving)", len(GOT) == before + 1 and r.get("catalogId") == "sdlool-gc42s" and r.get("availabilityState") == "arriving" and r.get("kind") == "Notify-me request")
        t(f"[{W}] no deposit/payment wording in the confirmation", "eposit" not in pg.inner_text("dialog[open]") and "Nothing was charged" in pg.inner_text("dialog[open]"))
        before = len(GOT)
        pg.goto(B + "?feed=live#find"); pg.wait_for_timeout(800); pg.evaluate("window.sceFind()"); pg.wait_for_timeout(300)
        t(f"[{W}] Find a machine form is titled 'Find a machine' (not Notify me)", "Find a machine" in pg.inner_text("dialog[open] h2") and "Notify" not in pg.inner_text("dialog[open] h2"))
        f = pg.locator("dialog[open] form")
        if f.locator('[name="w"]').count(): f.locator('[name="w"]').fill("Diesel mini skid, auger")
        fill_and_send(pg)
        r = GOT[before] if len(GOT) > before else {}
        t(f"[{W}] Find request reaches the intake as 'Find-a-machine request'", len(GOT) == before + 1 and r.get("kind") == "Find-a-machine request")
        mine = GOT[before0:]; paths = PATHS[before0:]
        t(f"[{W}] every request went to the LIVE inbox (not the sandbox payment service)", mine and all(p == "/live/intake" for p in paths))
        t(f"[{W}] every ref is R-TEST… and matches the live inbox id rule", all(__import__("re").fullmatch(r"R-TEST[0-9A-Z]{6}", x.get("requestId", "")) for x in mine))
        t(f"[{W}] every source is marked TEST", all(str(x.get("source", "")).endswith("– TEST") for x in mine))
        t(f"[{W}] no payment/deposit fields sent with requests", all(not x.get("paymentMethod") and not x.get("viaCheckout") for x in mine))
        t(f"[{W}] no page errors", not errs)
        ctx.close()
    b.close()
import subprocess
lines = [l for l in open(os.path.join(OUT, "catalog.js")).read().split("\n") if __import__("re").match(r"const (CHECKOUT_URL|INTAKE_URL|TEST_SITE|intakeBase)=", l)]
open("/tmp/ib_check.js", "w").write("\n".join(lines) + "\nconsole.log(JSON.stringify([intakeBase({viaCheckout:true}),intakeBase({}),intakeBase()]))")
nd = subprocess.run(["node", "/tmp/ib_check.js"], capture_output=True, text=True).stdout.strip()
t("sandbox-payment records stay on the sandbox service; requests use the live inbox", nd == json.dumps(["http://127.0.0.1:8796/svc", "http://127.0.0.1:8796/live", "http://127.0.0.1:8796/live"]).replace(" ", ""))
o2 = open(os.path.join(ROOT, "order.js")).read()
t("order ref is O-TEST…/S-TEST… on the test site", '(window.SCE_TEST_SITE?"TEST":"")' in o2)
t("pay path marks its record viaCheckout before saving", "rec.viaCheckout=true; await api.save(rec)" in o2)
print(f"{ok} / {n}"); srv.shutdown()
