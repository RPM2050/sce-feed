"""SCE406 public launch prep (Rob Dec 27 10:21): Christmas off, prices kept, RPM reconciliation, trucks + snow pushers in the
showroom, every approved product listed (no hidden reveal). Production build at 390 and 1440. Run: python3 tests/test_launch.py"""
import json, os, re, subprocess, threading, sys
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = "/tmp/launch_test_out"
ok = n = 0
def t(name, c, x=""):
    global ok, n; n += 1; ok += bool(c); print(("PASS " if c else "FAIL ") + name, "" if c else str(x)[:300])
b = subprocess.run(["bash", "tools/build_live_site.sh", OUT], cwd=ROOT, capture_output=True, text=True)
t("production build passes every live safety check", b.returncode == 0 and "live site checks OK" in b.stdout, b.stdout[-300:] + b.stderr[-300:])
feed = json.load(open(os.path.join(OUT, "feed.json"))); C = {m["modelId"]: m for m in feed["catalog"]}; INV = {i["item"]: i for i in feed["inventory"]}
src = json.load(open(os.path.join(ROOT, "feed.json"))); SRC = {i["item"]: i for i in src["inventory"]}
theme = json.load(open(os.path.join(OUT, "theme.json")))
t("theme is standard (Christmas theme off)", theme.get("theme") == "standard")
t("no Christmas / holiday promo label left in the public feed", not re.search(r"christmas|holiday|xmas", json.dumps(feed["inventory"]), re.I))
t("every RPM Listed unit stays on the site with RPM's exact price", set(INV) == set(SRC) and all(INV[k]["price"] == SRC[k]["price"] for k in SRC), [k for k in SRC if INV.get(k, {}).get("price") != SRC[k]["price"]])
t("carts show RPM's current prices (Rob Dec 27: $7,500 / $6,500 once RPM's feed refreshes)", C["future-ftgc42s-cart"]["price"] == SRC["26-041"]["price"] and C["sdlool-slgc22s-cart"]["price"] == SRC["26-047"]["price"])
t("SL-GC42S carts (2) and both pushers: Coming soon, notify only, no price", all(C[k]["availability"]["state"] == "arriving" and C[k].get("incomingOnly") and C[k].get("price") is None for k in ("sdlool-slgc42s-cart", "kit-mss-pusher-48", "kit-qt-pusher-92")))
t("trucks: E350 $3,500 and F-350 $15,500 in the Work trucks category", C["ford-e350-cutaway-2010"]["price"] == 3500 and C["ford-f350-dually-2015"]["price"] == 15500 and all(C[k]["category"] == "trucks" for k in ("ford-e350-cutaway-2010", "ford-f350-dually-2015")))
t("International 4700 not on the site (Rob Dec 27)", not re.search(r"international|4700", json.dumps(feed), re.I))
t("snow pushers category: 3 order-to-fit + 2 coming soon", sum(1 for m in C.values() if m["category"] == "snow-pushers") == 5)
t("no private sourcing / cost fields in the public feed", not re.search(r'"(buyPrice|totalCost|auction|lot|supplier|invoiceNo|floorPrice|source)"\s*:', json.dumps(feed)))
# simulate RPM listing one SL-GC42S after pickup: the product switches to In stock at RPM's price by itself
from copy import deepcopy
sim = deepcopy(src); sim["inventory"].append({"item": "26-166", "title": "2026 SDLOOL SL-GC42S", "price": 6500, "currency": "USD", "availability": "in_stock", "photos": []})
open("/tmp/launch_sim_feed.json", "w").write(json.dumps(sim))
r = subprocess.run(["node", "tools/build_live_feed.mjs", "/tmp/launch_sim_feed.json", "catalog-live.json", "/tmp/launch_sim_out.json", "launch-hold.json", "catalog-content.json", "catalog-website.json"], cwd=ROOT, capture_output=True, text=True)
so = {m["modelId"]: m for m in json.load(open("/tmp/launch_sim_out.json"))["catalog"]} if r.returncode == 0 else {}
t("after pickup, RPM listing 26-166 turns SL-GC42S to In stock at RPM's price (no manual site edit)", so.get("sdlool-slgc42s-cart", {}).get("availability", {}).get("state") == "available_now" and so["sdlool-slgc42s-cart"].get("price") == 6500 and so["sdlool-slgc42s-cart"].get("inStock") == ["26-166"], r.stderr)
class H(SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=OUT, **k)
    def log_message(s, *a): pass
srv = ThreadingHTTPServer(("127.0.0.1", 8811), H); threading.Thread(target=srv.serve_forever, daemon=True).start(); B = "http://127.0.0.1:8811"
def route(rq):
    u = rq.request.url
    return rq.continue_() if u.startswith(B) else rq.abort()
XM = re.compile(r"christmas|holiday|xmas|santa|just add a bow|bow added", re.I)
with sync_playwright() as p:
    br = p.chromium.launch()
    for W in (390, 1440):
        pg = br.new_page(viewport={"width": W, "height": 900}); pg.route("**/*", route); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(B + "/"); pg.wait_for_timeout(2500)
        body = pg.inner_text("body")
        t(f"[{W}] home: no Christmas words, banner or bow", not XM.search(body) and pg.evaluate("!document.querySelector('.xh')||getComputedStyle(document.querySelector('.xh')).display==='none'"), XM.findall(body)[:5])
        t(f"[{W}] home: no SALE badge on cards", not pg.locator(".lbl.sale:visible").count())
        t(f"[{W}] home: Creekside carts show RPM's prices", ("$" + format(SRC["26-041"]["price"], ",")) in body and ("$" + format(SRC["26-047"]["price"], ",")) in body)
        imgs = pg.evaluate("[...document.images].filter(i=>i.offsetParent).map(i=>i.currentSrc||i.src).filter(s=>/xmas|christmas/i.test(s))")
        t(f"[{W}] home: no Christmas images shown", not imgs, imgs)
        pg.goto(B + "/#showroom"); pg.wait_for_timeout(2000)
        sr = pg.inner_text("#catv")
        t(f"[{W}] showroom nav has Work trucks and Snow pushers", "Work trucks" in sr and "Snow pushers" in sr)
        t(f"[{W}] showroom: no hidden 'show more' reveal", "more we can look for" not in sr and not pg.locator("[data-thin]").count())
        cards = pg.locator("#catv .ccard, #catv article").count()
        t(f"[{W}] showroom lists every approved product (catalog + in-stock items)", cards >= 19, cards)
        t(f"[{W}] showroom: no Christmas or SALE wording", not XM.search(sr) and "SALE" not in sr)
        pg.goto(B + "/#cat/trucks"); pg.wait_for_timeout(1500); tr = pg.inner_text("#catv")
        t(f"[{W}] trucks: both shown with prices, quote only (no Buy)", "E-350" in tr and "F-350" in tr and "$3,500" in tr and "$15,500" in tr and not pg.locator('#catv [data-act="order"]').count(), tr[:300])
        pg.goto(B + "/#cat/snow-pushers"); pg.wait_for_timeout(1500); sp = pg.inner_text("#catv")
        t(f"[{W}] snow pushers: 5 shown, coming-soon ones have no price", sp.count("Coming soon") >= 2 and not re.search(r"\$\d", sp) and "Pull-back" in sp, sp[:300])
        pg.goto(B + "/#model/sdlool-slgc42s-cart"); pg.wait_for_timeout(1200); mp = pg.inner_text("#cat-model")
        t(f"[{W}] SL-GC42S page: coming soon wording, notify, no price/deposit", "coming to Florence soon" in mp and "Notify me" in mp and not re.search(r"\$\d", mp) and "on its way" not in mp, mp[:300])
        for it in ("26-041", "26-047", "25-034", "25-052"):
            pg.goto(B + "/#item/" + it); pg.wait_for_timeout(900); ip = pg.inner_text("body")
            t(f"[{W}] item {it}: page opens, RPM price shown, no Christmas/SALE label", ("$" + format(SRC[it]["price"], ",")) in ip and not XM.search(ip) and not pg.locator(".lbl.sale:visible").count())
        t(f"[{W}] no sideways scroll", pg.evaluate("document.documentElement.scrollWidth<=innerWidth+1"))
        t(f"[{W}] no script errors", not errs, errs)
        pg.close()
    br.close()
srv.shutdown(); print(f"{ok} / {n}"); sys.exit(0 if ok == n else 1)
