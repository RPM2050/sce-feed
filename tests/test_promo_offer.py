"""1050K offer (Rob Dec 20 16:43): free pallet forks + standard bucket shown near price/photo, on the card, in request forms and carried into the request record. Builds the live site from catalog-live.json first."""
import subprocess,os; ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); subprocess.run(["bash",os.path.join(ROOT,"tools/build_live_site.sh"),"/tmp/prev1050"],check=True,capture_output=True)
import threading,http.server,functools,os,re,json
from playwright.sync_api import sync_playwright
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
site="/tmp/prev1050"; PH=os.path.join(ROOT,"photos"); GOT=[]
srv=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Q,directory=site)); port=srv.server_port; threading.Thread(target=srv.serve_forever,daemon=True).start()
def route(r):
    u=r.request.url
    if "rpm-intake" in u:
        if r.request.method=="POST": GOT.append(json.loads(r.request.post_data or "{}"))
        return r.fulfill(status=200,content_type="application/json",body='{"ok":true,"id":"R-TEST"}',headers={"access-control-allow-origin":"*"})
    if "/photos/" in u and not u.startswith(f"http://127.0.0.1:{port}"):
        fn=os.path.join(PH,u.split("/photos/",1)[1].split("?")[0]); return r.fulfill(path=fn) if os.path.exists(fn) else r.abort()
    return r.continue_() if u.startswith(f"http://127.0.0.1:{port}") else r.abort()
R=[]
def t(n,c): R.append(c); print(("PASS " if c else "FAIL ")+n)
with sync_playwright() as p:
    b=p.chromium.launch()
    for W,H in ((1440,1000),(390,844)):
        pg=b.new_page(viewport={"width":W,"height":H},device_scale_factor=1 if W>500 else 2,is_mobile=W<500,has_touch=W<500); errs=[]; pg.on("pageerror",lambda e:errs.append(str(e)))
        pg.route("**/*",route); B=f"http://127.0.0.1:{port}/index.html"
        pg.goto(B+"#model/sdlool-1050k-skid"); pg.wait_for_timeout(2200); t_=pg.inner_text("#cat-model")
        t(f"[{W}] promo near price", "FREE PALLET FORKS" in t_ and "with purchase of the SL-1050K." in t_ and "Standard bucket included." in t_)
        t(f"[{W}] ribbon on main photo", pg.locator("#cat-model .mph .mrib").inner_text().strip()=="Free pallet forks")
        t(f"[{W}] caption says forks included", ("pallet forks included free with purchase" in t_) if W>500 else ("pallet forks included free with purchase" in pg.locator("#cat-model .mcap").text_content()))
        t(f"[{W}] no 'optional'/'not included' wording", not re.search(r"optional|not included",t_,re.I))
        t(f"[{W}] included list: bucket + free forks", "Standard bucket" in t_ and "Pallet forks – free with purchase" in t_)
        t(f"[{W}] no dollar value on forks", not re.search(r"forks[^.\n]{0,40}\$\d|\$\d[^.\n]{0,40}forks",t_,re.I))
        t(f"[{W}] $15,000 / Special order / demo / quote delivery", "$15,000" in t_ and "Special order" in t_ and "by appointment" in t_.lower() and "individual quote" in t_)
        if W==1440 or W==390: pass
        pg.goto(B+"#cat/mini-skid-steers"); pg.wait_for_timeout(900)
        t(f"[{W}] listing card shows offer", "Free pallet forks" in pg.inner_text("#cat-grid"))
        pg.goto(B+"#model/sdlool-1050k-skid"); pg.wait_for_timeout(1200)
        pg.locator("#cat-model button[data-act=demo]").first.click(); pg.wait_for_timeout(500)
        t(f"[{W}] demo/quote form shows offer", "Free pallet forks with purchase of the SL-1050K." in pg.inner_text("#cat-dlg"))
        n0=len(GOT); pg.fill("#cat-dlg [name=n]","TEST Claude"); pg.fill("#cat-dlg [name=c]","test@example.com")
        if pg.locator("#cat-dlg [name=z]").count(): pg.fill("#cat-dlg [name=z]","59833")
        pg.check("#cat-dlg [name=ok]"); (pg.locator("#cat-dlg button[value=rpm]").first if pg.locator("#cat-dlg button[value=rpm]").count() else pg.locator("#cat-dlg button[type=submit]").first).click(); pg.wait_for_timeout(1500)
        rec=(GOT[-1].get("rec") or GOT[-1]) if len(GOT)>n0 else {}
        t(f"[{W}] request record carries the offer", "Offer shown: Free pallet forks with purchase of the SL-1050K. Standard bucket included." in (rec.get("notes") or ""))
        pg.goto(B+"#model/sdlool-1050k-skid"); pg.wait_for_timeout(1000)
        t(f"[{W}] two primary actions + small links", [x.inner_text().strip() for x in pg.locator("#cat-model .macts .cact").all()]==["Schedule a demo","Request a quote"] and pg.locator("#cat-model .msec .lnk").count()==2)
        pg.locator("#cat-model .macts .cact:not(.prim)").first.click(); pg.wait_for_timeout(800)
        t(f"[{W}] order request page carries the offer", pg.evaluate("location.hash")=="#request" and "Free pallet forks with purchase of the SL-1050K." in pg.inner_text("body"))
        pg.goto(B+"#model/sdlool-1050k-skid"); pg.wait_for_timeout(1000)
        t(f"[{W}] 'What you can do with it' section", "What you can do with it" in pg.inner_text("#cat-model"))
        t(f"[{W}] description not repeated", "Available by special order." not in pg.inner_text("#cat-model"))
        tag=pg.locator("#cat-model .crow.big .mstag")
        t(f"[{W}] Special order tag beside price on phone only", (tag.is_visible() and tag.inner_text().strip().lower()=="special order") if W<500 else not tag.is_visible())
        t(f"[{W}] no page errors", not errs)
        pg.close()
    b.close()
print(sum(R),"/",len(R)); import sys; sys.exit(0 if all(R) else 1)
