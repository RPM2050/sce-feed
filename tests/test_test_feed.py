"""Test-site TEST data switch (Eng 01 C-0308/C-0309): ?feed=test reads the Catalog Workshop 'TEST catalog' tab (gviz CSV, B4.. JSON chunks),
shows a TEST banner with rev + MT time, renders draft product records + approved attachment fits, survives a send that removes an attachment,
and never activates without the switch. Run: python3 tests/test_test_feed.py"""
import os, sys, shutil, threading, json, subprocess, csv, io
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = "/tmp/tfeed_site"; shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)
for x in "index.html checkout.json freight.json zip3.json zip5-local.json payments.json order.js order.css catalog.js catalog.css theme.json img media photos vin fonts promo preview-live.js catalog-norm.js".split():
    p = os.path.join(ROOT, x)
    if os.path.isdir(p): shutil.copytree(p, os.path.join(OUT, x))
    elif os.path.exists(p): shutil.copy(p, OUT)
shutil.copy(os.path.join(ROOT, "preview/feed-cat.json"), os.path.join(OUT, "feed.json"))
h = open(os.path.join(OUT, "index.html")).read().replace("<head>", '<head><script src="catalog-norm.js"></script><script src="preview-live.js"></script>', 1)
open(os.path.join(OUT, "index.html"), "w").write(h)
js = open(os.path.join(OUT, "preview-live.js")).read()
js = js.replace("https://raw.githubusercontent.com/RPM2050/sce-feed/main/feed.json", "/rpm/feed.json").replace("https://sce406.com/feed.json", "/rpm/none.json")
js = js.replace('"https://docs.google.com/spreadsheets/d/" + SHEET + "/gviz/tq?', '"/gviz/tq?')
open(os.path.join(OUT, "preview-live.js"), "w").write(js)
os.makedirs(os.path.join(OUT, "rpm")); shutil.copy(os.path.join(ROOT, "preview/feed-cat.json"), os.path.join(OUT, "rpm/feed.json"))
def send(rev, attach):
    d = {"format": "sce-feed/1", "test": True, "rev": rev, "at": "2026-12-17T23:05:00Z", "source": "catalog-workshop", "inventory": [], "catalog": [
        {"modelId": "sdlool-1050k-skid", "name": "SDLOOL 1050K", "category": "skid", "series": "Professional", "status": "draft",
         "description": ["Rob's \"exact\" wording, with commas, quotes and\na line break."], "availability": {"state": "special_order", "leadText": "2–3 weeks"}, "price": 13500, "order": {"mode": "quote", "deposit": {"percent": 25}},
         "photos": [{"url": "/img/brand-1050.jpg", "kind": "representative"}], "specs": [{"name": "Engine", "value": "Kubota D722", "unit": ""}, {"name": "Operating weight", "value": 1050, "unit": "kg"}], "specsVerified": False,
         "attachments": ["att-pallet-forks"] if attach else []},
        {"modelId": "sdlool-gc42s", "name": "SDLOOL GC42S (edited)", "category": "cart", "status": "draft",
         "availability": {"state": "upcoming_sourcing", "quantity": 0, "incoming": 2, "leadText": "Arriving soon"}, "order": {"mode": "quote", "deposit": None},
         "units": [{"unit": "26-166", "state": "awaiting_pickup", "available": False}, {"unit": "26-167", "state": "awaiting_pickup", "available": False}]},
        {"modelId": "sdlool-sl-gc22s-red", "name": "SDLOOL SL-GC22S red", "category": "cart", "status": "approved", "price": 5000,
         "availability": {"state": "available_now", "quantity": 2, "incoming": 1},
         "units": [{"unit": "26-046", "state": "sale_ready", "available": True}, {"unit": "26-047", "state": "sale_ready", "available": True},
                   {"unit": "26-168", "state": "awaiting_pickup", "available": False}, {"unit": "26-999", "state": "kept", "available": False}]},
        {"modelId": "old-bucket", "name": "Sold bucket", "category": "attachment", "availability": {"state": "sold"}, "price": 300, "compatibleWith": ["sdlool-1050k-skid"]},
        {"modelId": "future-36c", "name": "Future 36C", "category": "", "status": "draft", "availability": {"state": "notify"}},
        {"modelId": "cfg-kj27-skid", "name": "CFG KJ27 skid", "category": "skid", "series": "Professional", "status": "approved", "availability": {"state": "special_order"}, "order": {"mode": "quote", "deposit": None}},
        {"modelId": "sold-skid", "name": "Sold Skid X1", "category": "skid", "status": "approved", "availability": {"state": "sold", "quantity": 0}},
        {"modelId": "disc-skid", "name": "Discontinued Skid X2", "category": "skid", "status": "approved", "availability": {"state": "discontinued", "quantity": 0}},
        {"modelId": "parts-skid", "name": "Parts Skid X3", "category": "skid", "status": "approved", "availability": {"state": "parts_only", "quantity": 0}},
        {"modelId": "hidden-one", "name": "Hidden model", "category": "skid", "hidden": True, "availability": {"state": "notify"}},
        {"modelId": "att-pallet-forks", "name": "Pallet forks", "category": "attachment", "status": "approved", "price": 400,
         "availability": {"state": "available_now", "quantity": 3}, "units": [{"unit": u, "state": "sale_ready", "available": True} for u in ("26-033", "26-034", "26-035")],
         "compatibleWith": ["sdlool-1050k-skid"] if attach else []}]}
    s = json.dumps(d); chunks = [s[i:i + 300] for i in range(0, len(s), 300)]
    buf = io.StringIO(); w = csv.writer(buf, quoting=csv.QUOTE_ALL, lineterminator="\n")
    for c in chunks: w.writerow([c])
    for _ in range(3): w.writerow([""])
    os.makedirs(os.path.join(OUT, "gviz"), exist_ok=True); open(os.path.join(OUT, "gviz/tq"), "w").write(buf.getvalue())
send(3, True)
H = type("H", (SimpleHTTPRequestHandler,), {"__init__": lambda s, *a, **k: SimpleHTTPRequestHandler.__init__(s, *a, directory=OUT, **k), "log_message": lambda *a: None})
srv = ThreadingHTTPServer(("127.0.0.1", 8793), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
ok = n = 0
def t(name, c):
    global ok, n; n += 1; ok += bool(c); print(("PASS " if c else "FAIL ") + name)
U = "http://127.0.0.1:8793/"
with sync_playwright() as pw:
    b = pw.chromium.launch()
    for W in (390, 1440):
        send(3, True)
        ctx = b.new_context(viewport={"width": W, "height": 900}); pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(U + "#showroom"); pg.wait_for_timeout(1500)
        t(f"[{W}] without the switch: normal test site, no TEST banner, no TEST products", "TEST data" not in pg.inner_text("#pvsrc") and "Future 36C" not in pg.inner_text("body"))
        pg.goto(U + "?feed=test#showroom"); pg.wait_for_timeout(1800)
        ban = pg.inner_text("#pvsrc")
        t(f"[{W}] ?feed=test: banner 'TEST data – … rev 3, sent Dec 17, 4:05 PM MT'", "TEST data" in ban and "rev 3" in ban and "4:05" in ban and "MT" in ban)
        body = pg.inner_text("#cat-grid")
        t(f"[{W}] TEST products shown (edited GC42S), hidden one omitted", "GC42S" in body and "Hidden model" not in body and "Future 36C" in body)
        t(f"[{W}] draft badge on TEST product cards", pg.locator("#cat-grid .cdraft").count() >= 3)
        t(f"[{W}] live inventory still there (FT-323TZ unit)", pg.evaluate("(window.sceFeed.inventory||[]).some(i=>i.item==='26-042')"))
        pg.goto(U + "?feed=test#model/sdlool-1050k-skid"); pg.wait_for_timeout(800)
        mp = pg.inner_text("#cat-model")
        t(f"[{W}] 1050K draft page: draft note, Professional, Rob's wording intact", "Draft – Catalog Workshop TEST data" in mp and "professional" in mp.lower() and 'Rob\'s "exact" wording, with commas' in mp)
        t(f"[{W}] quote mode: Request a quote, 25% deposit only after accepting, never online", "Request a quote" in mp and "25% deposit" in mp and "never online" in mp and "Buy now" not in mp)
        t(f"[{W}] representative photo labelled as not the exact machine", "Representative image – not the exact machine" in mp)
        t(f"[{W}] 1050K approved attachment shown (Pallet forks)", "Attachments for this machine" in mp and "Pallet forks" in mp)
        t(f"[{W}] unverified specs stay hidden ('being verified')", "Kubota D722" not in mp and "being verified" in mp)
        t(f"[{W}] sold attachment: 'Not currently available', no add, no price", "Sold bucket" in mp and pg.locator('#cat-model .fitr:has-text("Sold bucket") [data-act=fitadd]').count() == 0 and "Sold" in pg.inner_text('#cat-model .fitr:has-text("Sold bucket") .cst') and "$300" not in mp)
        t(f"[{W}] pallet forks grouped: one row, $400, Add offered", pg.locator('#cat-model .fitr:has-text("Pallet forks")').count() == 1 and "$400" in pg.inner_text('#cat-model .fitr:has-text("Pallet forks")') and pg.locator('#cat-model .fitr:has-text("Pallet forks") [data-act=fitadd]').count() == 1)
        pg.goto(U + "?feed=test#model/cfg-kj27-skid"); pg.wait_for_timeout(600); kp = pg.inner_text("#cat-model")
        t(f"[{W}] deposit null: 'Deposit confirmed in your quote', Request a quote", "Deposit confirmed in your quote" in kp and "Request a quote" in kp)
        for mid, lab in (("sold-skid", "Sold"), ("disc-skid", "Discontinued"), ("parts-skid", "Parts & service only")):
            pg.goto(U + "?feed=test#model/" + mid); pg.wait_for_timeout(500); tx = pg.inner_text("#cat-model")
            t(f"[{W}] {mid}: label '{lab}', no price, no quote, no add-to-request", lab in tx and "$" not in pg.inner_text("#cat-model .minfo .mav") + pg.inner_text("#cat-model .macts") and pg.locator("#cat-model .crow.big").count() == 0 and "Request a quote" not in pg.inner_text("#cat-model .macts") and pg.locator('#cat-model [data-act=rqadd]').count() == 0)
        pg.goto(U + "?feed=test#cat/carts"); pg.wait_for_timeout(600)
        g = pg.inner_text("#cat-grid")
        t(f"[{W}] red GC22S: ONE listing, '2 available · 1 more arriving', $5,000 (kept unit not counted)", g.count("SL-GC22S") == 1 and "2 available · 1 more arriving" in g and "$5,000" in g)
        card42 = pg.locator('#cat-grid .ccard:has-text("GC42S")')
        t(f"[{W}] GC42S: Coming soon, '2 more arriving', no add-to-request", "Coming soon" in card42.inner_text() and "2 more arriving" in card42.inner_text() and card42.locator('[data-act=rqadd]').count() == 0)
        pg.goto(U + "?feed=test#model/sdlool-gc42s"); pg.wait_for_timeout(500); g42 = pg.inner_text("#cat-model")
        t(f"[{W}] incoming-only (even if marked quote): Coming soon, no quote/deposit steps, no add-to-request", "Arriving soon" in g42 and "Notify me when it arrives" in g42 and "eposit" not in g42.replace("no deposit","") and "Request a quote" not in g42 and pg.locator('#cat-model [data-act=rqadd]').count() == 0)
        pg.goto(U + "?feed=test#item/26-047"); pg.wait_for_timeout(900)
        t(f"[{W}] #item/26-047 (a unit) opens its product listing", pg.evaluate("location.hash") == "#model/sdlool-sl-gc22s-red" and "SL-GC22S" in pg.inner_text("#cat-model"))
        pg.goto(U + "?feed=test#cat/mini-skid-steers"); pg.wait_for_timeout(500)
        t(f"[{W}] category mapping: skid -> Mini skid steers page lists 1050K", "SL-1050K" in pg.inner_text("#cat-grid"))   # Rob Dec 20: name standard SDLOOL SL-1050K
        send(4, False)   # Rob removes the attachment and sends again
        pg.goto(U + "?feed=test#model/sdlool-1050k-skid"); pg.reload(); pg.wait_for_timeout(1800)
        mp = pg.inner_text("#cat-model"); ban = pg.inner_text("#pvsrc")
        t(f"[{W}] next send (rev 4) shows after reload: attachment removed, product kept", "rev 4" in ban and "Pallet forks" not in __import__("re").sub(r"(?i)free pallet forks|pallet forks – free with purchase|pallet forks included free with purchase|standard bucket and pallet forks included","",mp) and "SL-1050K" in mp)
        pg.goto(U + "#showroom"); pg.reload(); pg.wait_for_timeout(1500)
        t(f"[{W}] switch stays on for the visit (hash navigation / reload)", "TEST data" in pg.inner_text("#pvsrc"))
        pg.goto(U + "?feed=live#showroom"); pg.wait_for_timeout(1500)
        t(f"[{W}] ?feed=live switches back to the normal test site", "TEST data" not in pg.inner_text("#pvsrc") and "Future 36C" not in pg.inner_text("body"))
        open(os.path.join(OUT, "gviz/tq"), "w").write('"",\n')
        pg.goto(U + "?feed=test#showroom"); pg.reload(); pg.wait_for_timeout(1500)
        t(f"[{W}] nothing sent yet: banner says TEST data could not be read, normal products shown", "could not be read" in pg.inner_text("#pvsrc") and pg.locator("#cat-grid .ccard").count() > 0)
        t(f"[{W}] no page errors; no sideways scroll", not errs and pg.evaluate("document.documentElement.scrollWidth<=innerWidth"))
        ctx.close()
    b.close()
print(f"{ok} / {n}"); srv.shutdown()
