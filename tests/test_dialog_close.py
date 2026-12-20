"""Request pop-ups can always be closed on a phone (Rob Dec 20: stuck in Ask a question on iPhone). Builds the live site first."""
import subprocess,os; ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); subprocess.run(["bash",os.path.join(ROOT,"tools/build_live_site.sh"),"/tmp/live"],check=True,capture_output=True)
import threading,http.server,functools
from playwright.sync_api import sync_playwright
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
srv=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Q,directory="/tmp/live")); port=srv.server_port; threading.Thread(target=srv.serve_forever,daemon=True).start()
B=f"http://127.0.0.1:{port}/index.html"
R=[]
def t(n,c): R.append(c); print(("PASS " if c else "FAIL ")+n)
with sync_playwright() as p:
    b=p.chromium.launch()
    for W,H,mob in ((390,844,True),(1440,900,False)):
        pg=b.new_page(viewport={"width":W,"height":H},is_mobile=mob,has_touch=mob)
        pg.route("**/*",lambda r: r.continue_() if r.request.url.startswith(f"http://127.0.0.1:{port}") else r.abort())
        op=lambda: pg.evaluate("document.getElementById('cat-dlg').open")
        def ask():
            pg.goto(B+"#item/26-069"); pg.wait_for_timeout(1500)
            pg.evaluate("[...document.querySelectorAll('button')].find(e=>e.offsetParent&&e.innerText.trim()==='Ask a question').click()"); pg.wait_for_timeout(600)
        ask(); txt=pg.inner_text("#cat-dlg")
        t(f"[{W}] Ask a question opens a short question form", op() and "Ask a question" in txt and "Your question" in txt and "How would you like it" not in txt and "ZIP code" not in txt and "Quantity" not in txt)
        x=pg.locator("#cat-dlg .cdlgx").bounding_box()
        d0=pg.locator("#cat-dlg").bounding_box(); t(f"[{W}] ✕ close is on screen at the top of the form", x is not None and x["y"]>=0 and x["y"]+x["height"]<=H and x["y"]-d0["y"]<30)
        if W==390: pass
        pg.locator("#cat-dlg .cdlgx").click(); pg.wait_for_timeout(400)
        t(f"[{W}] ✕ closes it and stays on the product", not op() and pg.evaluate("location.hash")=="#item/26-069")
        ask(); print("dlg rect",pg.evaluate("JSON.stringify(document.getElementById('cat-dlg').getBoundingClientRect())")); (pg.touchscreen.tap(195,90) if mob else pg.mouse.click(4,H-6)); pg.wait_for_timeout(400)
        t(f"[{W}] tapping outside closes it", not op())
        ask(); pg.go_back(); pg.wait_for_timeout(600)
        t(f"[{W}] phone/browser Back closes it, stays on the product", not op() and pg.evaluate("location.hash")=="#item/26-069")
        ask(); pg.evaluate("document.querySelector('#cat-dlg .cdlgx').scrollIntoView()")
        pg.fill("#cat-dlg input[name=n]","Test"); pg.fill("#cat-dlg input[name=c]","t@example.com"); pg.check("#cat-dlg input[name=ok]")
        pg.evaluate("document.querySelector('#cat-dlg button[value=text]').click()"); pg.wait_for_timeout(300)
        t(f"[{W}] empty question is refused", op() and not pg.locator("#cat-dlg .cerr").is_hidden())
        pg.fill("#cat-dlg textarea[name=t]","Are the mats still available?"); pg.evaluate("document.querySelector('#cat-dlg button[value=text]').click()"); pg.wait_for_timeout(400)
        body=pg.inner_text("#cat-dlg")
        t(f"[{W}] question goes through as a quote request with the question", "Quote request" in body and "Are the mats still available?" in body)
        t(f"[{W}] 'one more tap' screen also has ✕", pg.locator("#cat-dlg .cdlgx").count()==1)
        pg.locator("#cat-dlg .cdlgx").click(); pg.wait_for_timeout(300); t(f"[{W}] and it closes", not op())
        pg.goto(B+"#item/26-069"); pg.wait_for_timeout(1200)
        pg.evaluate("[...document.querySelectorAll('button')].find(e=>e.offsetParent&&e.innerText.trim()==='Request a Quote')?.click()"); pg.wait_for_timeout(400)
        if op(): t(f"[{W}] quote form has ✕ too, full fields kept", pg.locator("#cat-dlg .cdlgx").count()==1 and "ZIP code" in pg.inner_text("#cat-dlg"))
        t(f"[{W}] no sideways scroll", not pg.evaluate("document.documentElement.scrollWidth>innerWidth"))
        pg.close()
    b.close()
print(sum(R),"/",len(R)); import sys; sys.exit(0 if all(R) else 1)
