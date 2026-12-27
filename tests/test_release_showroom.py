"""Production build check for the showroom + SL-1050K content-first release (Eng 02, Dec 25; Hub row 1439).
Builds exactly what Cloudflare deploys (tools/build_live_site.sh) and checks at 320/390/1440: content-first 1050K page from catalog-content.json,
production wording (no preview text), Request availability wording, search, 44 px links, no request leaves on load, held drafts absent.
Run: python3 tests/test_release_showroom.py"""
import json, os, re, subprocess, threading, sys
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = "/tmp/release_showroom_out"
ok = n = 0
def t(name, c):
    global ok, n; n += 1; ok += bool(c); print(("PASS " if c else "FAIL ") + name)
b = subprocess.run(["bash", "tools/build_live_site.sh", OUT], cwd=ROOT, capture_output=True, text=True)
t("production build passes every live safety check", b.returncode == 0 and "live site checks OK" in b.stdout); print(b.stdout[-200:], b.stderr[-300:])
js = open(os.path.join(OUT, "catalog.js")).read()
t("production: PREVIEW_ONLY=false, live inbox, payments off", "const PREVIEW_ONLY=false;" in js and 'const INTAKE_URL="https://rpm-intake.rob-e21.workers.dev";' in js and "const PAY_ON=false;" in js)
t("no preview bar / noindex in production", "prevbar" not in open(os.path.join(OUT, "index.html")).read() and 'content="noindex' not in open(os.path.join(OUT, "index.html")).read())
feed = json.load(open(os.path.join(OUT, "feed.json"))); ids = [m["modelId"] for m in feed["catalog"]]
web = [m["modelId"] for m in json.load(open(os.path.join(ROOT, "catalog-website.json")))["catalog"]] if os.path.exists(os.path.join(ROOT, "catalog-website.json")) else []
t("catalog = SL-1050K (with content) + reviewed website products only; FT-323TZ / arriving drafts not shipped", ids == ["sdlool-1050k-skid"] + web and feed["catalog"][0].get("content") and "future-ft323tz-skid" not in ids)
t("catalog-preview.json and preview build script not deployed", not os.path.exists(os.path.join(OUT, "catalog-preview.json")) and not os.path.exists(os.path.join(OUT, "tools")))
class H(SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=OUT, **k)
    def log_message(s, *a): pass
srv = ThreadingHTTPServer(("127.0.0.1", 8797), H); threading.Thread(target=srv.serve_forever, daemon=True).start(); B = "http://127.0.0.1:8797/"
with sync_playwright() as pw:
    br = pw.chromium.launch()
    for W in (320, 390, 1440):
        ctx = br.new_context(viewport={"width": W, "height": 900}, is_mobile=W < 500, has_touch=W < 500); pg = ctx.new_page(); errs = []; out = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("request", lambda r: out.append(r.url) if not r.url.startswith(B) and not r.url.startswith("data:") and "api.weather.gov" not in r.url and not re.search(r"^https://(rpm2050\.github\.io/sce-feed|sce406\.com)/photos/", r.url) else None)   # weather strip + live photo host are existing behaviour
        pg.route(re.compile(r"^(?!http://127\.0\.0\.1:8797/).*"), lambda route, *_: route.abort())
        pg.goto(B + "#model/sdlool-1050k-skid"); pg.wait_for_timeout(1500); mp = pg.inner_text("#cat-model")
        t(f"[{W}] 1050K: price, demo + quote, benefit cards, grouped specs, sources", "$15,000" in mp and "Schedule a demo" in mp and pg.locator(".mben li").count() == 4 and pg.locator(".mspg").count() >= 1 and "plate-verified" in mp.lower())
        t(f"[{W}] 1050K: 'Not shown yet', tested attachments, owning + terms, no video, no warranty", "Not shown yet" in mp and "Tested attachments" in mp and "Owning one" in mp and "Sale & support terms" in mp and "Videos" not in mp and "warrant" not in mp.lower())
        t(f"[{W}] 'Compare with' links only to published products", all(h.split("/")[-1] in ids for h in pg.eval_on_selector_all(".mrel a[href^='#model/']", "a=>a.map(x=>x.getAttribute('href'))")))
        t(f"[{W}] no preview wording anywhere", "Preview" not in pg.inner_text("body") and "nothing was sent" not in pg.inner_text("body").lower())
        small = pg.evaluate("""()=>[...document.querySelectorAll('#cat-model .msec a,#cat-model .msec .lnk,#cat-model .mship .lnk,#cat-model .cfine .lnk')].filter(e=>e.offsetParent).map(e=>Math.round(e.getBoundingClientRect().height)).filter(h=>h<44)""")
        t(f"[{W}] in-page links are 44 px", not small)
        t(f"[{W}] no sideways scroll", pg.evaluate("document.documentElement.scrollWidth") <= W + 1)
        pg.click('#cat-model .macts [data-act="rqadd"] >> nth=0'); pg.wait_for_timeout(600)
        if pg.locator(".rqform").count() == 0: pg.goto(B + "#request"); pg.wait_for_timeout(600)
        t(f"[{W}] quote → order request form: use field + production button (no submit)", pg.locator('.rqform input[name="u"]').count() == 1 and "Send order request – no payment" in pg.inner_text(".rqform"))
        pg.goto(B + "#showroom"); pg.wait_for_timeout(800); pg.fill("#cat-q", "kubota"); pg.wait_for_timeout(300)
        t(f"[{W}] search 'kubota' finds the SL-1050K", "SL-1050K" in pg.inner_text("#cat-grid"))
        pg.fill("#cat-q", ""); pg.wait_for_timeout(200)
        units = set(pg.evaluate("(window.sceCatalog||[]).flatMap(m=>m.inStock||[])")); listed = {i["item"] for i in feed["inventory"] if i.get("availability") == "in_stock"} - (set() if any(m.get("category") == "trucks" for m in feed.get("catalog") or []) else {"25-034", "25-052"})   # launch Dec 27: trucks are in the showroom
        t(f"[{W}] every Listed showroom unit still reachable ({len(listed)})", units == listed)
        t(f"[{W}] no page errors; nothing sent on load (no inbox or other outside call)", not errs and not out); print("   ", errs[:2], out[:2])
        ctx.close()
    br.close()
srv.shutdown(); print(f"{ok} / {n}"); sys.exit(0 if ok == n else 1)
