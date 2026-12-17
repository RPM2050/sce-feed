"""Attachments that fit a machine (Rob Dec 17): customers see only approved pairs (either side), can add them to the
order request without leaving the page; owner suggestions only on the test site. Run: python3 tests/test_fits.py"""
import os, shutil, threading, json
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = "/tmp/fits_site"; shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)
for x in "index.html checkout.json freight.json zip3.json zip5-local.json payments.json order.js order.css catalog.js catalog.css theme.json img media photos vin fonts promo".split():
    p = os.path.join(ROOT, x)
    if os.path.isdir(p): shutil.copytree(p, os.path.join(OUT, x))
    elif os.path.exists(p): shutil.copy(p, OUT)
d = json.load(open(os.path.join(ROOT, "preview/feed-cat.json")))
M = {m["modelId"]: m for m in d["catalog"]}
for m in M.values(): m.pop("attachments", None); m.pop("compatibleWith", None)
M["SCE-002"]["attachments"] = ["SCE-029", "SCE-031"]          # approved on the machine side
M["SCE-030"]["compatibleWith"] = ["SCE-002"]                  # approved on the attachment side
json.dump(d, open(os.path.join(OUT, "feed.json"), "w"))
H = type("H", (SimpleHTTPRequestHandler,), {"__init__": lambda s, *a, **k: SimpleHTTPRequestHandler.__init__(s, *a, directory=OUT, **k), "log_message": lambda *a: None})
srv = ThreadingHTTPServer(("127.0.0.1", 8792), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
ok = n = 0
def t(name, c):
    global ok, n; n += 1; ok += bool(c); print(("PASS " if c else "FAIL ") + name)
U = "http://127.0.0.1:8792/"
with sync_playwright() as pw:
    b = pw.chromium.launch()
    for W in (1440, 390):
        ctx = b.new_context(viewport={"width": W, "height": 900}); pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(U + "#model/SCE-002"); pg.wait_for_timeout(1500)
        sec = pg.locator(".mfits:not(.own)")
        t(f"[{W}] machine page: 'Attachments for this machine' lists the 3 approved (both sides)", sec.count() == 1 and "Attachments for this machine" in sec.inner_text() and sec.locator(".fitr").count() == 3)
        t(f"[{W}] customer never sees owner suggestions", pg.locator(".mfits.own").count() == 0 and "Fit not confirmed" not in pg.inner_text("body"))
        sec.locator("[data-act=fitadd]").first.click(); pg.wait_for_timeout(300)
        t(f"[{W}] Add to request keeps you on the machine page", pg.evaluate("location.hash") == "#model/SCE-002")
        t(f"[{W}] button shows Added ✓ and cart bar counts 1", "Added" in sec.locator("[data-act=fitadd]").first.inner_text() and "1" in pg.inner_text("#cat-cartbar"))
        sec.locator("[data-act=fitadd]").first.click(); pg.wait_for_timeout(200)
        t(f"[{W}] second tap does not double-add", pg.evaluate("JSON.parse(localStorage.getItem('sce-req')).reduce((a,x)=>a+x.q,0)") == 1)
        pg.goto(U + "#request"); pg.wait_for_timeout(500)
        t(f"[{W}] attachment is in the order request (no payment wording kept)", "MPF-11-2000G" in pg.inner_text("#cat-model") and "No payment" in pg.inner_text("#cat-model"))
        pg.goto(U + "#model/SCE-029"); pg.wait_for_timeout(500)
        t(f"[{W}] attachment page: 'Fits these machines' shows FT-323TZ", "Fits these machines" in pg.inner_text("#cat-model") and "FT-323TZ" in pg.inner_text(".mfits"))
        pg.goto(U + "#model/SCE-007"); pg.wait_for_timeout(500)
        t(f"[{W}] machine with no approved pairs: no section at all", pg.locator(".mfits").count() == 0)
        t(f"[{W}] no sideways scroll; no page errors", pg.evaluate("document.documentElement.scrollWidth<=innerWidth") and not errs)
        ctx.close()
        # owner (test site) – preview-live sets SCE_OWNER; simulate it here
        ctx = b.new_context(viewport={"width": W, "height": 900}); ctx.add_init_script("window.SCE_OWNER=true;window.SCE_FITLINK=function(){return '<a href=\"#\" class=\"rpml\">Open in RPM</a>'}")
        pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(U + "#model/SCE-007"); pg.wait_for_timeout(1500)
        own = pg.locator(".mfits.own")
        txt = own.inner_text() if own.count() else ""
        t(f"[{W}] owner: suggestions labelled 'Fit not confirmed' + RPM link", own.count() == 1 and "fit not confirmed" in txt.lower() and own.locator(".rpml").count() == 1)
        names = own.locator(".fitr b").all_inner_texts()
        skid = [M[k]["name"] for k in M if M[k]["category"] == "skid-attachments"]
        t(f"[{W}] owner: SL-1050K suggestions are skid attachments only ({len(names)})", names and all(any(s.startswith(nm.split(' ')[0]) or nm in s for s in skid) for nm in names) and not any("GY-K302" in x or "auger" in x.lower() for x in names))
        t(f"[{W}] owner: suggestions have no add-to-request buttons", own.locator("[data-act=fitadd]").count() == 0)
        pg.goto(U + "#model/SCE-002"); pg.wait_for_timeout(500)
        t(f"[{W}] owner: approved ones are not repeated as suggestions", pg.locator(".mfits:not(.own) .fitr").count() == 3 and pg.locator(".mfits.own .fitr").count() == len(skid) - 3)
        pg.goto(U + "#model/SCE-016"); pg.wait_for_timeout(500)
        ex = pg.locator(".mfits.own .fitr b").all_inner_texts()
        t(f"[{W}] owner: excavator suggestions are excavator attachments only", ex and any("GY-K302" in x for x in ex) and not any("ML45" in x for x in ex))
        t(f"[{W}] owner: no sideways scroll; no page errors", pg.evaluate("document.documentElement.scrollWidth<=innerWidth") and not errs)
        ctx.close()
    b.close()
print(f"{ok} / {n}"); srv.shutdown()
