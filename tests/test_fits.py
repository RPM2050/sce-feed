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
        sec = pg.locator(".mfits:not(.own):not(.mcap)")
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
        # FT-323TZ inventory item page (Rob Dec 17 11:41): only approved attachments; alternatives in their own section
        ctx = b.new_context(viewport={"width": W, "height": 900}); ctx.add_init_script("window.SCE_OWNER=true")
        pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(U + "#item/26-042"); pg.wait_for_timeout(1800)
        fit = pg.locator("#rel-fit .mfits:not(.mcap)")
        t(f"[{W}] FT-323TZ item page: approved attachments only (3)", fit.count() == 1 and fit.locator(".fitr").count() == 3 and "Attachments for this machine" in fit.inner_text())
        t(f"[{W}] FT-323TZ item page: no machines inside the attachments list", not any(x in fit.inner_text() for x in ("SL-1050K", "T460")))
        cap = pg.locator("#rel-fit .mcap")
        t(f"[{W}] FT-323TZ item page: 'Need a more capable machine?' holds the SL-1050K", cap.count() == 1 and "Need a more capable machine?" in cap.inner_text() and "SL-1050K" in cap.inner_text())
        t(f"[{W}] FT-323TZ item page: no legacy category-based recommendations", pg.locator("#prod-in section.rel").count() == 0 and "Ask us to confirm fit" not in pg.inner_text("#prod-in"))
        t(f"[{W}] no unconfirmed suggestions anywhere, even for the owner", pg.locator(".mfits.own").count() == 0 and "Fit not confirmed" not in pg.inner_text("body"))
        fit.locator("[data-act=fitadd]").first.click(); pg.wait_for_timeout(300)
        t(f"[{W}] item page: Add to request works and stays on the item", pg.evaluate("location.hash") == "#item/26-042" and "Added" in fit.locator("[data-act=fitadd]").first.inner_text() and pg.evaluate("JSON.parse(localStorage.getItem('sce-req')||'[]').length") == 1)
        pg.goto(U + "#model/SCE-007"); pg.wait_for_timeout(600)
        t(f"[{W}] SL-1050K page (no approved pairs): no attachment list, no suggestions", pg.locator("#cat-model .mfits:not(.mcap)").count() == 0 and "Fit not confirmed" not in pg.inner_text("body"))
        t(f"[{W}] item/model pages: no sideways scroll; no page errors", pg.evaluate("document.documentElement.scrollWidth<=innerWidth") and not errs)
        ctx.close()
    b.close()
print(f"{ok} / {n}"); srv.shutdown()
