"""Browser tests for analytics/a.js (desktop 1440 + iPhone 390). Run: python3 analytics/test_client.py"""
import json, os, http.server, threading, functools
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
PAGE = """<!doctype html><html><body><h1>t</h1>
<script defer src="/a.js" data-site="sce406" data-endpoint="https://collect.test/e"></script></body></html>"""
os.makedirs("/tmp/atest", exist_ok=True)
open("/tmp/atest/index.html", "w").write(PAGE)
open("/tmp/atest/a.js", "w").write(open(os.path.join(HERE, "a.js")).read())
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8797), functools.partial(http.server.SimpleHTTPRequestHandler, directory="/tmp/atest"))
threading.Thread(target=srv.serve_forever, daemon=True).start()

ok = bad = 0
def t(name, cond):
    global ok, bad
    ok, bad = (ok + 1, bad) if cond else (ok, bad + 1)
    print(("PASS " if cond else "FAIL ") + name)

import gzip
size = len(gzip.compress(open(os.path.join(HERE, "a.js"), "rb").read()))
t(f"script is small ({size} bytes compressed, under 1.5 KB)", size < 1536)

with sync_playwright() as p:
    b = p.chromium.launch()
    for W, H, mobile in [(1440, 900, False), (390, 844, True)]:
        ctx = b.new_context(viewport={"width": W, "height": H}, is_mobile=mobile)
        sent, errs = [], []
        ctx.route("https://collect.test/**", lambda r: (sent.append(json.loads(r.request.post_data or "{}")), r.fulfill(status=204)))
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto("http://127.0.0.1:8797/?email=rob@x.com#cat/carts"); pg.wait_for_timeout(600)
        pv = [e for e in sent if e.get("t") == "pageview"]
        t(f"[{W}] one pageview on load", len(pv) == 1)
        e = pv[0] if pv else {}
        t(f"[{W}] path keeps hash route, drops query string", e.get("p") == "/#cat/carts")
        t(f"[{W}] first visit flags: new + first today/week/month", e.get("f") == 1 and e.get("d") == 1 and e.get("w") == 1 and e.get("m") == 1)
        t(f"[{W}] payload has no ID, email, coordinates or user agent",
          set(e) <= {"t", "p", "r", "d", "w", "m", "f", "a", "s"} and "rob@" not in json.dumps(sent))
        pg.evaluate("location.hash='#item/26-041'"); pg.wait_for_timeout(300)
        t(f"[{W}] hash navigation counted as a view", any(x.get("p") == "/#item/26-041" for x in sent))
        pg.evaluate("rpmA('product_view','26-041')"); pg.wait_for_timeout(300)
        t(f"[{W}] custom event sent", any(x.get("t") == "product_view" and x.get("k") == "26-041" for x in sent))
        pg.reload(); pg.wait_for_timeout(600)
        last = [x for x in sent if x.get("t") == "pageview"][-1]
        t(f"[{W}] returning same day: not new, not first today", last.get("f") == 0 and last.get("d") == 0)
        t(f"[{W}] no cookies set", ctx.cookies() == [])
        keys = pg.evaluate("Object.keys(localStorage).sort().join(',')")
        t(f"[{W}] only date stamps kept on the device", keys == "rpmA_d,rpmA_m,rpmA_seen,rpmA_w")
        t(f"[{W}] no page errors", not errs)
        ctx.close()

    # Global Privacy Control / Do Not Track: nothing sent
    for flag in ["navigator.globalPrivacyControl", "navigator.doNotTrack"]:
        ctx = b.new_context(); sent = []
        val = "true" if "Privacy" in flag else "'1'"
        ctx.add_init_script(f"Object.defineProperty(navigator,'{flag.split('.')[1]}',{{get:()=>{val}}})")
        ctx.route("https://collect.test/**", lambda r: (sent.append(1), r.fulfill(status=204)))
        pg = ctx.new_page(); pg.goto("http://127.0.0.1:8797/"); pg.wait_for_timeout(500)
        pg.evaluate("rpmA('product_view','x')"); pg.wait_for_timeout(300)
        t(f"{flag.split('.')[1]} on: nothing sent", sent == [])
        ctx.close()

    # D1 (Eng 05): storage blocked (Safari "Block All Cookies", some private modes) – one person, one visitor
    ctx = b.new_context(); sent = []; errs = []
    ctx.add_init_script("Object.defineProperty(window,'localStorage',{get(){throw new DOMException('blocked','SecurityError')}})")
    ctx.route("https://collect.test/**", lambda r: (sent.append(json.loads(r.request.post_data or "{}")), r.fulfill(status=204)))
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("http://127.0.0.1:8797/#cat/carts"); pg.wait_for_timeout(500)
    for h in ["#item/26-041", "#model/ats-t460-skid"]:
        pg.evaluate(f"location.hash='{h}'"); pg.wait_for_timeout(300)
    pv = [e for e in sent if e.get("t") == "pageview"]
    t("storage blocked: 3 page views still counted", len(pv) == 3)
    t("storage blocked: counted as ONE visitor (day/week/month/new once), not one per page",
      sum(e.get("d", 0) for e in pv) == 1 and sum(e.get("w", 0) for e in pv) == 1 and sum(e.get("m", 0) for e in pv) == 1 and sum(e.get("f", 0) for e in pv) == 1)
    t("storage blocked: no page errors, no cookies", not errs and ctx.cookies() == [])
    ctx.close()

    # Endpoint down: page still fine
    ctx = b.new_context(); errs = []
    ctx.route("https://collect.test/**", lambda r: r.abort())
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("http://127.0.0.1:8797/"); pg.wait_for_timeout(500)
    t("counter offline: page has no errors", not errs and pg.inner_text("h1") == "t")
    b.close()
srv.shutdown()
print(f"{ok} / {ok + bad}")
raise SystemExit(1 if bad else 0)
