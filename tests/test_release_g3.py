"""Release group 3 (Rob Dec 26 08:15): share links, coming-soon availability, accessibility colour fixes, code cleanup.
Production build checked at 390 and 1440. Run: python3 tests/test_release_g3.py"""
import json, os, re, subprocess, threading, sys, glob
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = "/tmp/release_g3_out"
AXE = next((p for p in ("/tmp/axe/node_modules/axe-core/axe.min.js", "/tmp/fnt/node_modules/axe-core/axe.min.js") if os.path.exists(p)), None)
ok = n = 0
def t(name, c, x=""):
    global ok, n; n += 1; ok += bool(c); print(("PASS " if c else "FAIL ") + name, "" if c else x)
b = subprocess.run(["bash", "tools/build_live_site.sh", OUT], cwd=ROOT, capture_output=True, text=True)
t("production build passes every live safety check", b.returncode == 0 and "live site checks OK" in b.stdout, b.stdout[-300:] + b.stderr[-300:])
feed = json.load(open(os.path.join(OUT, "feed.json"))); C = {m["modelId"]: m for m in feed["catalog"]}
ARR = ["sdlool-slgc42s-cart", "kit-mss-pusher-48", "kit-qt-pusher-92"]
HAS_CS = any(k in C for k in ARR); HAS_G2 = "window.sceLead" in open(os.path.join(OUT, "catalog.js")).read()   # solo G3 build on main: no coming-soon, no lead tag
PS = "kit-mss-pusher-48" if HAS_CS else "sdlool-1050k-skid"; PS2 = "giyi-ml45-mulcher" if "giyi-ml45-mulcher" in C else "sdlool-1050k-skid"
print("   build:", "stacked G1+G2+G3" if HAS_CS else "solo G3 on main", "| lead tag:", HAS_G2)
if HAS_CS: t("3 coming-soon products published (SL-GC42S, 48 in and 92.5 in pushers)", all(k in C and C[k]["availability"]["state"] == "arriving" for k in ARR))
if HAS_CS: t("coming-soon: notify only – no price, no units, no date, no order mode", all(C[k].get("price") is None and not C[k].get("inStock") and C[k].get("incomingOnly") and "date" not in C[k]["availability"] and not C[k].get("order") for k in ARR))
pages = sorted(glob.glob(os.path.join(OUT, "p", "*", "index.html")))
t("one share page per published product", len(pages) == len(C) and {os.path.basename(os.path.dirname(p)) for p in pages} == set(C))
allp = "".join(open(p).read() for p in pages)
t("share pages carry no price, offer, cost or private wording", not re.search(r"\$\d|free pallet|auction|supplier|serial|invoice|our cost", allp, re.I))
t("share pages have preview tags + canonical", all(k in allp for k in ('og:title', 'og:image" content="https://', 'rel="canonical" href="https://sce406.com/p/')))
sm = open(os.path.join(OUT, "sitemap.xml")).read()
t("sitemap lists every share page", all(f"https://sce406.com/p/{k}/" in sm for k in C))
src = {f: open(os.path.join(ROOT, f)).read() for f in ("index.html", "preview/index.html")}
t("cleanup: no personal email address in page source comments", not any(re.search(r"(?i)[a-z0-9._-]+@(gmail|yahoo|outlook|icloud|hotmail)\.com", s) for s in src.values()))
class H(SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=OUT, **k)
    def log_message(s, *a): pass
srv = ThreadingHTTPServer(("127.0.0.1", 8797), H); threading.Thread(target=srv.serve_forever, daemon=True).start(); B = "http://127.0.0.1:8797"
sent = []
def route(r):
    u = r.request.url
    if "rpm-intake" in u:
        if r.request.method == "POST": sent.append(json.loads(r.request.post_data or "{}"))
        return r.fulfill(status=200, content_type="application/json", body='{"ok":true,"id":"R-TEST"}', headers={"access-control-allow-origin": "*"})
    return r.continue_() if u.startswith(B) else r.abort()
with sync_playwright() as p:
    br = p.chromium.launch()
    for W in (390, 1440):
        ctx = br.new_context(viewport={"width": W, "height": 844}); pg = ctx.new_page(); pg.route("**/*", route); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(B + "/p/" + PS + "/?src=fbm"); pg.wait_for_timeout(2500)
        t(f"[{W}] share link opens the product page", "#model/" + PS in pg.url and C[PS]["name"].split()[1].lower() in pg.inner_text("#cat-model h1").lower(), pg.url)
        t(f"[{W}] share link keeps ?src in the address", "src=fbm" in pg.url)
        if HAS_G2: t(f"[{W}] share link keeps ?src as the lead source", pg.evaluate("window.sceLead&&window.sceLead()") == "fbm")
        if HAS_CS:
            body = pg.inner_text("#cat-model")
            t(f"[{W}] coming-soon page: 'Notify me when it arrives', no Reserve, no price", "Notify me when it arrives" in body and "Reserve" not in body and not re.search(r"\$\d", body))
            pg.locator('#cat-model [data-act="notify"]').first.click(); pg.wait_for_timeout(500)
            d = pg.locator("#cat-dlg")
            for sel, val in (("[name=n]", "Test Person"), ("[name=c]", "test@example.com"), ("[name=z]", "59833")):
                if d.locator(sel).count(): d.locator(sel).first.fill(val)
            if d.locator("[name=ok]").count(): d.locator("[name=ok]").check()
            d.locator("button[value=rpm]").first.click(); pg.wait_for_timeout(1500)
            rec = (sent[-1].get("rec") if sent else {}) or {}
            t(f"[{W}] notify request reaches intake with product + 'Lead source: fbm'", "pusher" in str(rec.get("productName", "")).lower() and str(rec.get("notes", "")).startswith("Lead source: fbm"), rec)
        t(f"[{W}] Share this button on the product page", pg.locator("#cat-model [data-share]").count() == 1 and pg.locator("#cat-model [data-share]").bounding_box()["height"] >= 44)
        t(f"[{W}] no sideways scroll", pg.evaluate("document.documentElement.scrollWidth<=innerWidth+1"))
        t(f"[{W}] no script errors", not errs, errs)
        ctx.close()
    # referrer with no ?src: share page passes the referring site on
    ctx = br.new_context(); pg = ctx.new_page(); pg.route("**/*", route)
    pg.goto(B + "/p/" + PS2 + "/", referer="https://m.facebook.com/"); pg.wait_for_timeout(2000)
    t("share link with no src: referring site becomes the source", "src=m-facebook-com" in pg.url, pg.url)
    pg.goto(B + "/p/" + PS2 + "/"); pg.wait_for_timeout(2000)
    t("share link opened directly (text message): source 'link'", "src=link" in pg.url)
    ctx.close()
    # share button: copies the short link (no navigator.share in desktop Chromium)
    ctx = br.new_context(permissions=["clipboard-read", "clipboard-write"]); pg = ctx.new_page(); pg.route("**/*", route)
    pg.goto(B + "/index.html#model/" + PS2); pg.wait_for_timeout(2000)
    pg.evaluate("Object.defineProperty(location,'x',{})") if False else None
    pg.locator("#cat-model [data-share]").click(); pg.wait_for_timeout(500)
    cl = pg.evaluate("navigator.clipboard.readText()")
    t("Share this copies a link to the product (local host → product page link)", cl.endswith("#model/" + PS2) and "Link copied" in pg.inner_text("#cat-model [data-share]"), cl)
    if AXE:
        res = {}
        for path in ("/index.html#top", "/index.html#model/sdlool-1050k-skid", "/index.html#model/giyi-ml45-mulcher", "/index.html#showroom"):
            pg.goto(B + path); pg.wait_for_timeout(1800); pg.add_script_tag(path=AXE)
            r = pg.evaluate("axe.run(document,{runOnly:['color-contrast']}).then(r=>r.violations.flatMap(v=>v.nodes.map(n=>n.target.join(' '))))")
            res[path] = r
        bad = [x for v in res.values() for x in v if re.search(r"#upd|\.mrib|\.cpro|\.abmis", x)]
        t("contrast: the 4 known spots (#upd, .mrib, .cpro, .abmis b) pass WCAG AA", not bad, bad)
        print("   other contrast findings (info):", {k: v[:6] for k, v in res.items() if v})
    ctx.close(); br.close()
srv.shutdown(); print(f"{ok} / {n}"); sys.exit(0 if ok == n else 1)
