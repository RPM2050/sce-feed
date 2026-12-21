"""Sticky header / phone tab bar never cover headings, prices, offers or action buttons (Rob Dec 20 18:23).
For each target: jump to it the way a visitor does (anchor link, or scrolled to the top / bottom of the screen) and check it is fully between the bars."""
import os, sys, threading, http.server, functools
from playwright.sync_api import sync_playwright
SITE = os.environ.get("SHIP_SITE", "/tmp/prevship"); R = []
def t(n, c, x=""): R.append(c); print(("PASS " if c else "FAIL ") + n, "" if c else x)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=SITE)); port = srv.server_port
threading.Thread(target=srv.serve_forever, daemon=True).start(); B = f"http://127.0.0.1:{port}/index.html"
BARS = """()=>{const v=[...document.querySelectorAll('header,nav,div,a')].filter(e=>{const s=getComputedStyle(e);return (s.position==='fixed'||s.position==='sticky')&&s.display!=='none'&&e.offsetHeight>20&&e.getBoundingClientRect().width>200});
 const top=Math.max(0,...v.filter(e=>e.getBoundingClientRect().top<=1).map(e=>e.getBoundingClientRect().bottom)); const bot=Math.min(innerHeight,...v.filter(e=>e.getBoundingClientRect().bottom>=innerHeight-1&&e.getBoundingClientRect().top>innerHeight/2).map(e=>e.getBoundingClientRect().top));return [top,bot]}"""
def clear(pg, sel, how):
    ok = pg.evaluate("""([sel,how,BARS])=>{const e=document.querySelector(sel); if(!e||!e.offsetParent) return null;
      e.scrollIntoView({block:how,behavior:'instant'}); return true}""", [sel, how, BARS])
    if ok is None: return None
    pg.wait_for_timeout(120); top, bot = pg.evaluate(BARS); r = pg.evaluate(f"(()=>{{const b=document.querySelector({sel!r}).getBoundingClientRect();return [b.top,b.bottom]}})()")
    return r[0] >= top - 1 and r[1] <= bot + 1, (round(r[0]), round(r[1]), round(top), round(bot))
with sync_playwright() as p:
    b = p.chromium.launch()
    for W, H in ((1440, 900), (390, 844), (375, 667)):
        pg = b.new_page(viewport={"width": W, "height": H}, is_mobile=W < 500, has_touch=W < 500, reduced_motion="reduce")   # final resting position (smooth scrolling ends at the same place)
        pg.route("**/*", lambda r: r.continue_() if r.request.url.startswith(f"http://127.0.0.1:{port}") else r.abort())
        pg.goto(B); pg.wait_for_timeout(2000)
        for a in ("#shipping", "#find", "#about", "#about-inquiry", "#faq", "#instock"):
            pg.evaluate(f"location.hash='{a}'"); pg.wait_for_timeout(500)
            top, bot = pg.evaluate(BARS); r = pg.evaluate(f"(()=>{{const s=document.querySelector('{a}');const h=s.querySelector('h2,h3,b')||s;const b=h.getBoundingClientRect();return [b.top,b.bottom]}})()")
            t(f"[{W}] link {a}: heading below the header", r[0] >= top - 1 and r[1] <= bot, (r, top, bot))
            pg.goto(B); pg.wait_for_timeout(800)
        for sel in ("#ship-open", "#about-inquiry button", "#shipping h2"):
            for how in ("start", "end"):
                res = clear(pg, sel, how)
                if res is not None: t(f"[{W}] {sel} clear of bars when at screen {how}", res[0], res[1])
        pg.goto(B + "#showroom"); pg.wait_for_timeout(1500)
        pages = pg.evaluate("[...new Set([...document.querySelectorAll('#cat-grid a[href^=\"#model/\"]')].map(a=>a.getAttribute('href')))]") + [f"#item/{u}" for u in ("25-052", "26-041", "26-042", "26-027", "26-033", "26-011")]
        for h in pages:
            pg.goto(B + h); pg.wait_for_timeout(1300)
            for sel in ("#cat-model h1", "#cat-model .mpro", "#cat-model .crow.big", "#cat-model .macts .cact", "#cat-model .msec",
                        "main:not([hidden]) h1", "main:not([hidden]) .price", "main:not([hidden]) .cta.req", "main:not([hidden]) .reqs a"):
                for how in ("start", "end"):
                    res = clear(pg, sel, how)
                    if res is not None: t(f"[{W}] {h} {sel} clear of bars ({how})", res[0], res[1])
        pg.close()
    b.close()
print(f"{sum(R)} / {len(R)}"); sys.exit(0 if all(R) else 1)
