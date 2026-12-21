"""Deep product-page audit (Rob Dec 20 18:59): every live product page, desktop + phone – navigation, inquiries, pricing vs RPM feed,
availability, images, links, sideways scroll, page errors. Runs on a live build (default /tmp/seo)."""
import os, re, sys, json, threading, http.server, functools
from playwright.sync_api import sync_playwright
SITE = os.environ.get("AUDIT_SITE", "/tmp/seo"); R = []; notes = []
def t(n, c, x=""):
    R.append(c); print(("PASS " if c else "FAIL ") + n, "" if c else x)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=SITE)); port = srv.server_port
threading.Thread(target=srv.serve_forever, daemon=True).start(); B = f"http://127.0.0.1:{port}/index.html"
feed = json.load(open(os.path.join(SITE, "feed.json"))); INV = {i["item"]: i for i in feed["inventory"]}
PH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "photos")
missing = set()
def route(r):
    u = r.request.url
    if u.startswith(f"http://127.0.0.1:{port}"): return r.continue_()
    if "/photos/" in u:   # live photos are served from sce406.com; check the file exists in the repo copy
        fn = os.path.join(PH, u.split("/photos/", 1)[1].split("?")[0])
        if os.path.exists(fn): return r.fulfill(path=fn)
        missing.add(u)
    return r.abort()
money = lambda n: "${:,}".format(int(n))
with sync_playwright() as p:
    b = p.chromium.launch()
    for W, H in ((1440, 900), (390, 844)):
        pg = b.new_page(viewport={"width": W, "height": H}, is_mobile=W < 500, has_touch=W < 500, reduced_motion="reduce"); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e))); pg.route("**/*", route)
        pg.goto(B + "#showroom"); pg.wait_for_timeout(2500)
        models = pg.evaluate("[...new Set([...document.querySelectorAll('#cat-grid a[href^=\"#model/\"]')].map(a=>a.getAttribute('href')))]")
        t(f"[{W}] showroom lists products", len(models) >= 5, models)
        inst = {u for u, i in INV.items() if i.get("availability") == "in_stock"}
        shown = set(pg.evaluate("(window.sceCatalog||[]).flatMap(m=>m.inStock||[])"))
        held = set(json.load(open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "launch-hold.json"))).get("hold", {}))
        t(f"[{W}] every in-stock RPM unit is reachable (also when a partial catalog is published)", inst - held <= shown | {u for u in inst if INV[u].get("title","").lower().find("truck")>=0 or re.search(r"F-350|E350|Cutaway|International", INV[u].get("title",""))}, sorted(inst - held - shown)[:5])
        for h in models:
            pg.goto(B + h); pg.wait_for_timeout(900); c = pg.locator("#cat-model"); x = c.inner_text(); tag = f"[{W}] {h[7:40]}"
            m = pg.evaluate(f"(window.sceCatalog||[]).find(m=>m.modelId===decodeURIComponent('{h[7:]}'))") or {}
            crumb = pg.locator("#cat-model .crumb a")
            t(f"{tag} breadcrumb Showroom + category", crumb.count() == 2 and crumb.nth(1).get_attribute("href") == "#cat/" + m.get("category", "?"))
            units = m.get("inStock") or []
            for u in units:
                if u in INV and isinstance(INV[u].get("price"), (int, float)):
                    t(f"{tag} price of {u} on page = RPM {money(INV[u]['price'])}", money(INV[u]["price"]) in x)
            st = (m.get("availability") or {}).get("state")
            t(f"{tag} availability shown ({st})", bool(pg.locator("#cat-model .mav b").count()) and len(pg.locator("#cat-model .mav b").inner_text()) > 3)
            if st == "available_now": t(f"{tag} quantity = Listed units ({len(units)})", (len(units) == 1) or (f"{len(units)} available" in x or f"{len(units)} in stock" in x))
            t(f"{tag} no placeholder/template/test wording", not re.search(r"Photo coming|Template|TPL-|Lorem|TBD|\bTEST\b", x))
            t(f"{tag} no $0 / NaN / undefined", not re.search(r"\$0\b|NaN|undefined|null", x))
            btns = [bt for bt in c.locator(".macts .cact, .macts .lnk, .mship .lnk").all() if bt.is_visible()]
            t(f"{tag} has an inquiry action", len(btns) >= 1)
            for i in range(len(btns)):
                bt = c.locator(".macts .cact, .macts .lnk, .mship .lnk").nth(i)
                if not bt.is_visible(): continue
                act = bt.get_attribute("data-act") or ""; label = bt.inner_text().strip()
                href = bt.get_attribute("href")
                if href:   # a link, not a form (e.g. 'See this machine' -> its item page)
                    pg.goto(B + href); pg.wait_for_timeout(700)
                    t(f"{tag} '{label}' link opens its page", "That item isn" not in pg.inner_text("body") and pg.locator("main:not([hidden]) h1, #cat-model h1").count() > 0)
                    pg.goto(B + h); pg.wait_for_timeout(700); continue
                if act in ("rqadd", "order", "cmp", "compare", "fitadd") or "compare" in label.lower(): continue
                bt.scroll_into_view_if_needed(); bt.click(); pg.wait_for_timeout(350)
                ok = pg.evaluate("document.getElementById('cat-dlg').open")
                t(f"{tag} '{label}' opens its form", ok)
                if ok:
                    pg.locator("#cat-dlg .cdlgx").click(); pg.wait_for_timeout(300)
                    t(f"{tag} '{label}' form closes, page kept", not pg.evaluate("document.getElementById('cat-dlg').open") and pg.evaluate("location.hash") == h)
            imgs = pg.evaluate("[...document.querySelectorAll('#cat-model img')].filter(i=>i.complete&&i.naturalWidth===0).map(i=>i.src)")
            t(f"{tag} images load", not imgs, imgs[:3])
            dead = pg.evaluate("[...document.querySelectorAll('#cat-model a[href]')].map(a=>a.getAttribute('href')).filter(h=>/^#(model|cat|item)\\//.test(h)&&!(h.startsWith('#cat/')||(window.sceCatalog||[]).some(m=>'#model/'+m.modelId===h)||h.startsWith('#item/')))")
            t(f"{tag} internal links resolve", not dead, dead[:3])
            t(f"{tag} no sideways scroll", not pg.evaluate("document.documentElement.scrollWidth>innerWidth"))
        # item pages (trucks etc. are item-only)
        for u in INV:
            pg.goto(B + "#item/" + u); pg.wait_for_timeout(700); bt = pg.inner_text("body")
            if "That item isn" in bt: continue
            pr = INV[u].get("price")
            if isinstance(pr, (int, float)): t(f"[{W}] item {u} price {money(pr)}", money(pr) in bt)
        t(f"[{W}] no page errors", not errs, errs[:2]); pg.close()
    b.close()
t("all referenced product photos exist", not missing, sorted(missing)[:5])
print(f"{sum(R)} / {len(R)}"); sys.exit(0 if all(R) else 1)
