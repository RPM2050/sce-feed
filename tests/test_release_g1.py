"""Release group 1 (Rob Dec 26 08:15): product pages from verified Eng 03 information – production build check at 320/390/1440.
QB-480 + SSL1200/1300/1500 (request availability, no price) and 6 in-stock product pages (price from RPM listing). Run: python3 tests/test_release_g1.py"""
import json, os, re, subprocess, threading, sys
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = "/tmp/release_g1_out"
ok = n = 0
def t(name, c):
    global ok, n; n += 1; ok += bool(c); print(("PASS " if c else "FAIL ") + name)
b = subprocess.run(["bash", "tools/build_live_site.sh", OUT], cwd=ROOT, capture_output=True, text=True)
t("production build passes every live safety check", b.returncode == 0 and "live site checks OK" in b.stdout); print(b.stdout[-160:], b.stderr[-300:])
feed = json.load(open(os.path.join(OUT, "feed.json"))); C = {m["modelId"]: m for m in feed["catalog"]}
inv = {i["item"]: i for i in feed["inventory"]}
NEW = ["arteer-qb480-skid", "giyi-ml45-mulcher", "landhonor-mpf-forks", "sdlool-slgc22s-cart", "future-ftgc42s-cart", "concrete-hopper-mini", "sdlanch-mini-ex-auger", "sdlanch-ssl1200-skid", "sdlanch-ssl1300-skid", "sdlanch-ssl1500-skid"]
t("all 10 group-1 products in the production catalog, plus the SL-1050K", all(k in C for k in NEW) and "sdlool-1050k-skid" in C and len(C) in (11, 14, 19))   # 19 = launch build (trucks, snow pushers, coming soon)
t("held / sold entries NOT shipped (FT-323TZ, GY-K302)", not any(k in C for k in ("future-ft323tz-skid", "giyi-gyk302-hitch")))
pr = [(k, C[k].get("price"), {inv[u]["price"] for u in C[k]["inStock"]}) for k in NEW if C[k]["availability"]["state"] == "available_now"]
t("every in-stock price equals RPM's listing price for its units", pr and all(p is not None and s == {p} for _, p, s in pr)); print("   ", pr)
t("request-availability products carry no price", all(C[k].get("price") is None for k in NEW if C[k]["availability"]["state"] == "notify"))
units = [u for m in feed["catalog"] for u in (m.get("inStock") or [])]
t("no Listed unit appears in two products", len(units) == len(set(units)))
blob = json.dumps(feed["catalog"]).lower()
t("no warranty / auction / supplier / cost / VIN / serial wording in product data", not re.search(r"warrant|auction|supplier|wholesale|our cost|\bvin\b|serial|invoice|hibid|ritchie", blob))
t("no Eng 03 internal fields (_live, ownerApproved, eq)", not re.search(r'"_live"|"ownerapproved"|"eq":', blob))
ssl = json.dumps([C[k] for k in NEW if k.startswith("sdlanch-ssl")]).lower()
t("SSL pages: no figures, no prices, engine makes only on SSL1200 (owner statement)", not re.search(r"\d[\d,]* ?(lb|kg|mpa|hp)\b|\$", ssl) and "yanmar" not in json.dumps(C["sdlanch-ssl1300-skid"]).lower() and "yanmar" not in json.dumps(C["sdlanch-ssl1500-skid"]).lower())
class H(SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=OUT, **k)
    def log_message(s, *a): pass
srv = ThreadingHTTPServer(("127.0.0.1", 8795), H); threading.Thread(target=srv.serve_forever, daemon=True).start(); B = "http://127.0.0.1:8795/"
with sync_playwright() as pw:
    br = pw.chromium.launch()
    for W in (320, 390, 1440):
        ctx = br.new_context(viewport={"width": W, "height": 900}, is_mobile=W < 500, has_touch=W < 500); pg = ctx.new_page(); errs = []; out = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("request", lambda r: out.append(r.url) if not r.url.startswith(B) and not r.url.startswith("data:") and "api.weather.gov" not in r.url and not re.search(r"^https://(rpm2050\.github\.io/sce-feed|sce406\.com)/photos/", r.url) else None)
        pg.route(re.compile(r"^(?!http://127\.0\.0\.1:8795/).*"), lambda route, *_: route.abort())
        wide = lambda: pg.evaluate("document.documentElement.scrollWidth") <= W + 1
        pg.goto(B + "#model/arteer-qb480-skid"); pg.wait_for_timeout(1200)
        if pg.locator("details.mspd summary").count(): pg.click("details.mspd summary")
        qp = pg.inner_text("#cat-model")
        t(f"[{W}] QB-480: Request availability, no price, plate facts, lift force not capacity, fit limit", "Request availability" in qp and "$" not in pg.inner_text("#cat-model .mdeal") and "826 lb" in qp and "not a rated operating capacity" in qp.lower() and "6 gal/min" in qp and "High-flow attachments" in qp)
        pg.click('#cat-model .macts [data-act="notify"]'); pg.wait_for_timeout(400); dl = pg.inner_text("#cat-dlg")
        t(f"[{W}] QB-480 request form: use field + no-promise wording + production send buttons", "What will you use it for?" in dl and "no price, date or availability is promised" in dl and "nothing was sent" not in dl.lower())
        pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
        for k in ("sdlanch-ssl1200-skid", "sdlanch-ssl1300-skid", "sdlanch-ssl1500-skid"):
            pg.goto(B + "#model/" + k); pg.wait_for_timeout(500); sp = pg.inner_text("#cat-model")
            t(f"[{W}] {k}: request availability, no price, 'not yet checked' line, links to the others", "Request availability" in sp and "$" not in pg.inner_text("#cat-model .mdeal") and "Not shown yet" in sp and pg.locator(".mrel a").count() >= 2)
        for k in ("giyi-ml45-mulcher", "landhonor-mpf-forks", "sdlool-slgc22s-cart", "future-ftgc42s-cart", "concrete-hopper-mini", "sdlanch-mini-ex-auger"):
            pg.goto(B + "#model/" + k); pg.wait_for_timeout(500); mp = pg.inner_text("#cat-model")
            t(f"[{W}] {k}: RPM price ${C[k]['price']:,} shown, sourced facts, no warranty, no sideways scroll", f"${C[k]['price']:,}" in mp and (not (C[k].get("content") or {}).get("specGroups") or re.search(r"plate-verified|owner-tested|our records|from the listing", mp.lower())) and "warrant" not in mp.lower() and wide())
        pg.goto(B + "#showroom"); pg.wait_for_timeout(800)
        pg.fill("#cat-q", "ssl"); pg.wait_for_timeout(300); g = pg.inner_text("#cat-grid")
        t(f"[{W}] search 'ssl' finds the three SDLANCH loaders", all(x in g for x in ("SSL1200", "SSL1300", "SSL1500")))
        pg.fill("#cat-q", ""); pg.wait_for_timeout(200)
        got = set(pg.evaluate("(window.sceCatalog||[]).flatMap(m=>m.inStock||[])")); listed = {i["item"] for i in feed["inventory"] if i.get("availability") == "in_stock"} - (set() if any(m.get("category") == "trucks" for m in feed.get("catalog") or []) else {"25-034", "25-052"})   # launch Dec 27: trucks are in the showroom
        t(f"[{W}] every Listed showroom unit reachable ({len(listed)})", got == listed)
        pg.goto(B + "#model/sdlool-1050k-skid"); pg.wait_for_timeout(700)
        t(f"[{W}] SL-1050K page now links to the QB-480 (Compare with)", pg.locator('.mrel a[href="#model/arteer-qb480-skid"]').count() >= 1)
        t(f"[{W}] no page errors; nothing sent on load; no preview text", not errs and not out and "nothing was sent" not in pg.inner_text("body").lower()); print("   ", errs[:2], out[:2])
        ctx.close()
    br.close()
srv.shutdown(); print(f"{ok} / {n}"); sys.exit(0 if ok == n else 1)
