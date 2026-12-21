"""SL-1050K marketing hooks (Rob Dec 21): share page /p/sl-1050k/ (photo preview tags, redirects to the product keeping ?src),
lead source captured once per visit and written at the start of every request's notes sent to RPM."""
import os, sys, json, re, threading, http.server, functools
from playwright.sync_api import sync_playwright
SITE = os.environ.get("MKT_SITE", "/tmp/mkt"); R = []
def t(n, c, x=""): R.append(c); print(("PASS " if c else "FAIL ") + n, "" if c else x)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=SITE)); port = srv.server_port
threading.Thread(target=srv.serve_forever, daemon=True).start(); O = f"http://127.0.0.1:{port}"
h = open(os.path.join(SITE, "p/sl-1050k/index.html")).read()
t("share page: product title, $15,000, forks, Kubota in preview tags", all(k in h for k in ('og:title" content="SDLOOL SL-1050K Mini Skid Steer – $15,000 + free pallet forks', "Kubota D1105", 'og:image" content="https://sce406.com/p/sl-1050k/share.jpg')))
t("share image 1200x630 exists", os.path.getsize(os.path.join(SITE, "p/sl-1050k/share.jpg")) > 50000)
t("no private data on share page", not re.search(r"(?i)serial|auction|supplier|foxmail|JTH|F-1050K", h))
sent = []
def route(r):
    u = r.request.url
    if "rpm-intake" in u:
        if r.request.method == "POST": sent.append(json.loads(r.request.post_data or "{}"))
        return r.fulfill(status=200, content_type="application/json", body='{"ok":true,"id":"R-TEST"}', headers={"access-control-allow-origin": "*"})
    return r.continue_() if u.startswith(O) else r.abort()
with sync_playwright() as p:
    b = p.chromium.launch()
    for W in (390, 1440):
        ctx = b.new_context(viewport={"width": W, "height": 844}); pg = ctx.new_page(); pg.route("**/*", route)
        pg.goto(O + "/p/sl-1050k/?src=qr"); pg.wait_for_timeout(2500)
        t(f"[{W}] share link lands on the 1050K product page", "#model/sdlool-1050k-skid" in pg.url and "SL-1050K" in pg.inner_text("#cat-model h1"))
        pg.locator("#cat-model .macts .cact.prim").click(); pg.wait_for_timeout(400)
        d = pg.locator("#cat-dlg")
        for sel, val in (("[name=n]", "Test Person"), ("[name=c]", "test@example.com")):
            if d.locator(sel).count(): d.locator(sel).fill(val)
        if d.locator("[name=z]").count(): d.locator("[name=z]").fill("59833")
        if d.locator("[name=ok]").count(): d.locator("[name=ok]").check()
        (d.locator("button[value=rpm]").first if d.locator("button[value=rpm]").count() else d.locator("button[type=submit]").first).click(); pg.wait_for_timeout(1500)
        rec = (sent[-1].get("rec") if sent else {}) or {}
        t(f"[{W}] demo request reaches intake with 'Lead source: qr'", str(rec.get("notes", "")).startswith("Lead source: qr. "), rec.get("notes"))
        t(f"[{W}] offer still recorded", "Free pallet forks" in str(rec.get("notes", "")))
        ctx.close()
    ctx = b.new_context(); pg = ctx.new_page(); pg.route("**/*", route)
    pg.goto(O + "/index.html#model/sdlool-1050k-skid"); pg.wait_for_timeout(2000)
    t("no src -> 'direct'", pg.evaluate("sessionStorage.getItem('sce_src')") == "direct")
    pg.goto(O + "/index.html?src=FB!!x#showroom"); pg.wait_for_timeout(1200)
    t("src sanitized (letters/digits/dash only)", pg.evaluate("sessionStorage.getItem('sce_src')") == "fbx")
    ctx.close(); b.close()
print(f"{sum(R)} / {len(R)}"); sys.exit(0 if all(R) else 1)
