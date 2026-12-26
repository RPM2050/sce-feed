"""Release group 2 (Rob Dec 26 08:15): lead-source on every website request – production build check.
First-party only: ?src=… or the referring site's name, kept for the browser tab (sessionStorage), no cookie, no outside service.
Run: python3 tests/test_release_g2.py"""
import json, os, re, subprocess, threading, sys
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = "/tmp/release_g2_out"
ok = n = 0
def t(name, c, x=""):
    global ok, n; n += 1; ok += bool(c); print(("PASS " if c else "FAIL ") + name, "" if c else x)
b = subprocess.run(["bash", "tools/build_live_site.sh", OUT], cwd=ROOT, capture_output=True, text=True)
t("production build passes every live safety check", b.returncode == 0 and "live site checks OK" in b.stdout, b.stderr[-300:])
js = open(os.path.join(OUT, "catalog.js")).read()
t("lead source uses sessionStorage only – no cookie, no outside service", "sessionStorage.setItem(k" in js and "document.cookie" not in js and not re.search(r"googletagmanager|google-analytics|gtag\(|fbq\(|cloudflareinsights|plausible|matomo", js))
# products to test with: Release Group 1 pages when present, else what the live catalog has (solo G2 build on main)
CAT = {m["modelId"]: m for m in json.load(open(os.path.join(OUT, "feed.json")))["catalog"]}
P1 = "arteer-qb480-skid" if "arteer-qb480-skid" in CAT else "sdlool-1050k-skid"
P2 = "giyi-ml45-mulcher" if "giyi-ml45-mulcher" in CAT else next(k for k in CAT if k != P1 and k != "sdlool-1050k-skid") if len(CAT) > 1 else P1
N1 = "QB-480" if P1.startswith("arteer") else "SL-1050K"; N2 = "ML45" if P2.startswith("giyi") else N1 if P2 == P1 else CAT[P2]["name"].split()[-1]
def ask(pg):
    for sel in ('#cat-model .macts [data-act="notify"]', '#cat-model .macts [data-act="ask"]', '#cat-model [data-act="ask"] >> nth=0'):
        if pg.locator(sel).count(): pg.click(sel); return
class H(SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=OUT, **k)
    def log_message(s, *a): pass
srv = ThreadingHTTPServer(("127.0.0.1", 8793), H); threading.Thread(target=srv.serve_forever, daemon=True).start(); B = "http://127.0.0.1:8793/"
sent = []; FAIL = {"on": False}
def route(r, *_):
    u = r.request.url
    if "rpm-intake" in u:
        if r.request.method == "OPTIONS": return r.fulfill(status=204, headers={"access-control-allow-origin": "*", "access-control-allow-headers": "content-type", "access-control-allow-methods": "POST"})
        if FAIL["on"]: return r.abort()
        sent.append(json.loads(r.request.post_data or "{}")); return r.fulfill(status=200, content_type="application/json", body='{"ok":true,"id":"R-TEST"}', headers={"access-control-allow-origin": "*"})
    return r.continue_() if u.startswith(B) else r.abort()
def fill(pg):
    d = pg.locator("#cat-dlg")
    d.locator("[name=n]").fill("Lead Tester"); d.locator("[name=c]").fill("lead@example.com")
    if d.locator("textarea").count(): d.locator("textarea").first.fill("Is this still available?")
    if d.locator("[name=ok]").count(): d.locator("[name=ok]").check()
with sync_playwright() as pw:
    br = pw.chromium.launch()
    for W in (390, 1440):
        ctx = br.new_context(viewport={"width": W, "height": 900}, is_mobile=W < 500, has_touch=W < 500); pg = ctx.new_page(); pg.route("**/*", route); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(B + "?src=qr#model/" + P1); pg.wait_for_timeout(1500)
        ask(pg); pg.wait_for_timeout(400); fill(pg)
        pg.locator('#cat-dlg button[value=rpm]').first.click(); pg.wait_for_timeout(1200)
        rec = (sent[-1].get("rec") if sent else {}) or {}
        t(f"[{W}] QR visit → request notes start 'Lead source: qr.'", str(rec.get("notes", "")).startswith("Lead source: qr. "), rec.get("notes"))
        t(f"[{W}] request still names the product", N1 in json.dumps(rec), json.dumps(rec)[:200])
        pg.goto(B + "#model/" + P2); pg.wait_for_timeout(900)   # same tab, later page: source kept
        ask(pg)
        pg.wait_for_timeout(400); fill(pg); pg.locator('#cat-dlg button[value=rpm]').first.click(); pg.wait_for_timeout(1200)
        rec2 = (sent[-1].get("rec") if sent else {}) or {}
        t(f"[{W}] later request in the same visit keeps the source", len(sent) >= 2 and str(rec2.get("notes", "")).startswith("Lead source: qr. ") and N2 in json.dumps(rec2), (len(sent), json.dumps(rec2)[:300]))
        t(f"[{W}] no cookie set", not ctx.cookies())
        t(f"[{W}] no page errors", not errs, errs[:2]); ctx.close()
    # search-engine visit: referring site's name only
    ctx = br.new_context(); pg = ctx.new_page(); pg.route("**/*", route)
    pg.goto(B + "#model/sdlool-1050k-skid", referer="https://www.google.com/search?q=mini+skid+steer+montana"); pg.wait_for_timeout(1200)
    t("search visit → source 'google.com' (site name only, no search words)", pg.evaluate("window.sceLead()") == "google.com")
    pg.click('#cat-model .macts [data-act="rqadd"] >> nth=0'); pg.wait_for_timeout(500)
    if pg.locator(".rqform").count() == 0: pg.goto(B + "#request"); pg.wait_for_timeout(500)
    f = pg.locator(".rqform"); f.locator("[name=n]").fill("Lead Tester"); f.locator("[name=c]").fill("lead@example.com")
    if f.locator("[name=ok]").count(): f.locator("[name=ok]").check()
    f.locator("button[type=submit]").click(); pg.wait_for_timeout(1500)
    rec3 = (sent[-1].get("rec") if sent else {}) or {}
    t("order/quote request carries 'Lead source: google.com.'", str(rec3.get("notes", "")).startswith("Lead source: google.com. "), rec3.get("notes"))
    ctx.close()
    # inbox down → text/email fallback still carries the source
    FAIL["on"] = True
    ctx = br.new_context(); pg = ctx.new_page(); pg.route("**/*", route)
    pg.goto(B + "?src=fb#model/" + P1); pg.wait_for_timeout(1200)
    ask(pg); pg.wait_for_timeout(400); fill(pg)
    pg.locator('#cat-dlg button[value=rpm]').first.click(); pg.wait_for_timeout(1500)
    msg = pg.inner_text("#cat-dlg .cerr")
    t("inbox down → customer sees plain wording (no 'tell Claude' code)", "couldn’t send this online" in msg and "Claude" not in msg and pg.get_attribute("#cat-dlg .cerr", "data-code") == "intake", msg)
    pg.evaluate("window.__nav=[]; const o=window.open; window.open=(u)=>{window.__nav.push(u);}"); 
    pg.locator('#cat-dlg button[value=text]').first.click(); pg.wait_for_timeout(800)
    links = pg.eval_on_selector_all("#cat-dlg a[href^='sms:'], #cat-dlg a[href^='mailto:']", "a=>a.map(x=>decodeURIComponent(x.getAttribute('href')))")
    t("inbox down → text/email fallback body includes 'Lead source: fb'", links and all("Lead source: fb" in l for l in links), links[:1])
    pg.goto(B + "?src=FB!!x<script>#showroom"); pg.wait_for_timeout(800)
    t("source cleaned to letters/digits/dash", pg.evaluate("sessionStorage.getItem('sce_src')") == "fbxscript")
    ctx.close(); br.close()
srv.shutdown(); print(f"{ok} / {n}"); sys.exit(0 if ok == n else 1)
