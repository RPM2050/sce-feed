"""Standard equipment product page (Rob Dec 20 17:55: SL-1050K v4 = the template for every product).
Checks the public contract in promote_catalog (template fields kept, unsafe values refused) and how the page renders
stock states with a synthetic SSL60 record (test data only – never published)."""
import json, os, re, shutil, subprocess, sys, tempfile, threading, http.server, functools, copy
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.path.join(ROOT, "tools"))
import promote_catalog as P
from playwright.sync_api import sync_playwright
R = []
def t(n, c): R.append(c); print(("PASS " if c else "FAIL ") + n)

BASE = {"format": "sce-feed/1", "test": True, "source": "catalog-workshop", "rev": 9, "at": "2026-12-20T18:00:00Z", "catalog": [
  {"modelId": "sdlanch-ssl60", "name": "SDLANCH SSL60", "status": "approved", "category": "skid", "series": "Homestead",
   "availability": {"state": "available_now"}, "units": [{"unit": "TPL-1", "state": "sale_ready"}, {"unit": "TPL-2", "state": "sale_ready"}, {"unit": "TPL-3", "state": "sold"}],
   "specs": [], "specsVerified": False, "photos": [], "order": {"mode": "quote", "deposit": None},
   "tagline": "Template test tagline", "included": ["Standard bucket"], "uses": ["Template use line"], "upgrades": [{"name": "Template upgrade"}],
   "manuals": [{"title": "Operator manual (test)", "url": "https://example.com/m.pdf"}], "fulfillment": {"pickup": True, "readyToShip": True, "secret": 1},
   "promo": {"badge": "Template offer", "headline": "TEMPLATE OFFER", "text": "with purchase.", "internal": "x"}},
  {"modelId": "sdlool-gc42s", "name": "SDLOOL GC42S", "status": "approved", "category": "cart", "availability": {"state": "available_to_order", "leadText": "4–6 weeks"}, "order": {"mode": "quote"}}]}

def clean(d, only): return P.clean(d, 9, only=only)[0]["catalog"]
c = clean(copy.deepcopy(BASE), ["sdlanch-ssl60", "sdlool-gc42s"]); s = {m["modelId"]: m for m in c}
t("template fields kept", all(k in s["sdlanch-ssl60"] for k in ("tagline", "included", "uses", "upgrades", "manuals", "fulfillment", "promo")))
t("unknown sub-fields dropped (promo.internal, fulfillment.secret)", "internal" not in s["sdlanch-ssl60"]["promo"] and "secret" not in s["sdlanch-ssl60"]["fulfillment"])
t("upgrades = names only", s["sdlanch-ssl60"]["upgrades"] == ["Template upgrade"])
t("available_to_order accepted, owner estimate kept", s["sdlool-gc42s"]["availability"] == {"state": "available_to_order", "leadText": "4–6 weeks"})
t("estimate dropped for in-stock state", "leadText" not in s["sdlanch-ssl60"]["availability"])
def refused(mut):
    d = copy.deepcopy(BASE); mut(d["catalog"][0])
    try: clean(d, ["sdlanch-ssl60"]); return False
    except P.Refuse: return True
t("refuses $ value in an offer", refused(lambda m: m["promo"].update(text="forks ($900 value)")))
t("refuses $ value in included", refused(lambda m: m["included"].append("Forks worth $900")))
t("refuses private manual link", refused(lambda m: m["manuals"].append({"title": "x", "url": "https://drive.google.com/file/d/1"})))
t("refuses non-https video", refused(lambda m: m.__setitem__("videos", [{"url": "http://x.com/v.mp4"}])))
t("refuses unknown top-level field", refused(lambda m: m.__setitem__("supplier", "x")))

# render: synthetic catalog through the real live build step
tmp = tempfile.mkdtemp(); site = os.path.join(tmp, "site"); shutil.copytree("/tmp/prev1050", site) if os.path.isdir("/tmp/prev1050") else None
assert os.path.isdir(site), "build /tmp/prev1050 first (tools/build_live_site.sh)"
for f in ("catalog.js", "catalog.css"): shutil.copy(os.path.join(ROOT, f), os.path.join(site, f))
for f in os.listdir(site):
    pass
live = {"format": "sce-feed/1", "test": False, "source": "catalog-workshop", "rev": 9, "at": BASE["at"], "published": BASE["at"], "catalog": c}
lp = os.path.join(tmp, "catalog-live.json"); json.dump(live, open(lp, "w"))
fd = json.load(open(os.path.join(ROOT, "feed.json")))   # synthetic RPM feed: two Listed test units (the live build shows stock only for RPM-Listed units)
fd["inventory"] = fd["inventory"] + [{"item": u, "title": "SDLANCH SSL60 (test unit)", "availability": "in_stock", "price": None} for u in ("TPL-1", "TPL-2")]
fp = os.path.join(tmp, "feed.json"); json.dump(fd, open(fp, "w"))
subprocess.run(["node", os.path.join(ROOT, "tools/build_live_feed.mjs"), fp, lp, os.path.join(site, "feed.json"), os.path.join(ROOT, "launch-hold.json")], check=True, capture_output=True)
idx = open(os.path.join(site, "index.html")).read(); idx = re.sub(r'(catalog\.(?:js|css))\?v=[0-9a-f]+', r'\1', idx); open(os.path.join(site, "index.html"), "w").write(idx)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=site)); port = srv.server_port
threading.Thread(target=srv.serve_forever, daemon=True).start()
OUT = os.environ.get("TPL_SHOTS")
with sync_playwright() as p:
    b = p.chromium.launch()
    for W, H in ((1440, 1000), (390, 844)):
        pg = b.new_page(viewport={"width": W, "height": H}, device_scale_factor=1 if W > 500 else 2, is_mobile=W < 500, has_touch=W < 500); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.route("**/*", lambda r: r.continue_() if r.request.url.startswith(f"http://127.0.0.1:{port}") else r.abort())
        pg.goto(f"http://127.0.0.1:{port}/index.html#model/sdlanch-ssl60"); pg.wait_for_timeout(2200); x = pg.inner_text("#cat-model")
        t(f"[{W}] in stock: ready for pickup + ready to ship", "In stock · Ready for pickup in Florence, Montana · Ready to ship" in x)
        t(f"[{W}] quantity near price = Listed units only (2)", "2 available" in pg.inner_text("#cat-model .crow.big"))
        t(f"[{W}] template sections render", all(k in x for k in ("Template test tagline", "What’s included", "What you can do with it", "Available upgrades", "Operator manual (test)", "TEMPLATE OFFER")))
        t(f"[{W}] no spec values shown when unverified", "being verified" in x and "Engine:" not in x)
        if W < 500: t(f"[{W}] phone tag says In stock", pg.locator("#cat-model .crow.big .mstag").inner_text().strip().lower() == "in stock")
        if OUT: pg.screenshot(path=os.path.join(OUT, f"SSL60 template {'desktop' if W > 500 else 'iphone'} in-stock.png"), full_page=True)
        pg.goto(f"http://127.0.0.1:{port}/index.html#model/sdlool-gc42s"); pg.wait_for_timeout(1500); x = pg.inner_text("#cat-model")
        t(f"[{W}] available to order: label + owner estimate", "Available to order · estimated 4–6 weeks" in x and "Sold out in Florence right now" in x)
        t(f"[{W}] available to order: Request a quote", "Request a quote" in x)
        t(f"[{W}] golf cart breadcrumb = Golf carts (not Mini skid steers)", "Mini skid" not in pg.inner_text("#cat-model .crumb") and pg.locator("#cat-model .crumb a[href='#cat/carts']").count() == 1)
        pg.goto(f"http://127.0.0.1:{port}/index.html#showroom"); pg.wait_for_timeout(1200)
        t(f"[{W}] card label Available to order", "Available to order" in pg.inner_text("body"))
        t(f"[{W}] showroom ends with Equipment inquiry", pg.locator("#cat-grid .cinq button[data-act=find]").count() == 1)
        pg.locator("#cat-grid .cinq button[data-act=find]").click(); pg.wait_for_timeout(400)
        dl = pg.inner_text("#cat-dlg")
        t(f"[{W}] Equipment inquiry opens the find-a-machine request", pg.evaluate("document.getElementById('cat-dlg').open") and "What are you looking for" in dl)
        pg.locator("#cat-dlg .cdlgx").click(); pg.wait_for_timeout(300)
        if OUT and W < 500:
            pg.goto(f"http://127.0.0.1:{port}/index.html#model/sdlool-gc42s"); pg.wait_for_timeout(1200); pg.screenshot(path=os.path.join(OUT, "SSL60 template iphone available-to-order.png"))
        t(f"[{W}] no page errors", not errs); pg.close()
    b.close()
# category navigation across every Workshop product (Rob 18:23): breadcrumb + category page follow the Workshop category
REV = "/tmp/rev1.json"
if os.path.exists(REV):
    allc = [m for m in json.load(open(REV))["catalog"] if m.get("status") == "approved"]   # nav check only (test site); publishing still goes through promote_catalog
    json.dump({**live, "catalog": allc}, open(lp, "w"))
    subprocess.run(["node", os.path.join(ROOT, "tools/build_live_feed.mjs"), os.path.join(ROOT, "feed.json"), lp, os.path.join(site, "feed.json"), os.path.join(ROOT, "launch-hold.json")], check=True, capture_output=True)
    WANT = {"skid": "mini-skid-steers", "excavator": "mini-excavators", "cart": "carts"}
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={"width": 390, "height": 844}, is_mobile=True)
        pg.route("**/*", lambda r: r.continue_() if r.request.url.startswith(f"http://127.0.0.1:{port}") else r.abort())
        bad = []
        for m in allc:
            pg.goto(f"http://127.0.0.1:{port}/index.html#model/{m['modelId']}"); pg.wait_for_timeout(700)
            href = pg.locator("#cat-model .crumb a").nth(1).get_attribute("href")
            if href != "#cat/" + WANT[m["category"]]: bad.append((m["modelId"], m["category"], href))
            pg.goto(f"http://127.0.0.1:{port}/index.html#cat/{WANT[m['category']]}"); pg.wait_for_timeout(500)
            if pg.locator(f"#cat-grid a[href='#model/{m['modelId']}']").count() == 0 and pg.locator(f"[data-m='{m['modelId']}']").count() == 0: bad.append((m["modelId"], "missing from its category page"))
        b.close()
    t(f"category navigation correct for all {len(allc)} Workshop products", not bad); print(bad[:5])
shutil.rmtree(tmp)
print(f"{sum(R)} / {len(R)}"); sys.exit(0 if all(R) else 1)
