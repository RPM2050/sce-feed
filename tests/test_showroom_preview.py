"""Owner-review preview of the connected showroom (Eng 02, Dec 24 – Hub rows 1381/1382/1385).
Builds with tools/build_showroom_preview.sh (live build + all live safety checks, then preview switches) and checks at 390 + 1440:
content-first 1050K page (verified facts only, sources shown, no video, no warranty wording), Request availability + Sold examples,
search, availability filter incl. Sold, compare, related links, inquiry fields, and that NO form sends anything.
Run: python3 tests/test_showroom_preview.py   (screenshots in /tmp/showroom-shots)"""
import json, os, re, subprocess, threading, sys
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = "/tmp/showroom_preview_out"; SHOTS = "/tmp/showroom-shots"; os.makedirs(SHOTS, exist_ok=True)
ok = n = 0
def t(name, c):
    global ok, n; n += 1; ok += bool(c); print(("PASS " if c else "FAIL ") + name)
b = subprocess.run(["bash", "tools/build_showroom_preview.sh", OUT], cwd=ROOT, capture_output=True, text=True)
t("preview build passes the live safety checks first", b.returncode == 0 and "live site checks OK" in b.stdout); print(b.stdout[-300:], b.stderr[-300:])
cj = open(os.path.join(OUT, "catalog.js")).read()
t("preview switch on, inbox off", "const PREVIEW_ONLY=true;" in cj and 'const INTAKE_URL="";' in cj and "rpm-intake" not in cj)
t("payments stay off", "const PAY_ON=false;" in cj and 'const CHECKOUT_URL="";' in cj)
feed = json.load(open(os.path.join(OUT, "feed.json")))
t("sold unit 26-042 not in preview stock", "26-042" not in {i["item"] for i in feed["inventory"]})
src = json.load(open(os.path.join(ROOT, "catalog-preview.json")))
allowed = {"plate", "owner", "offer", "rpm"}
srcs = [r.get("src") for m in src["catalog"] for g in m.get("content", {}).get("specGroups", []) for r in g["rows"]] + \
       [x.get("src") for m in src["catalog"] for x in m.get("content", {}).get("benefits", [])]
t("every listed fact carries a source (plate / owner / offer)", srcs and all(s in allowed for s in srcs))
txt = json.dumps(src).lower()
t("no warranty, auction, supplier, cost or video wording in preview data", not re.search(r"warrant|auction|supplier|wholesale|our cost|video|youtube", txt))
pf = open(os.path.join(OUT, "feed.json")).read()
t("Eng 03 internal fields stripped (_live, ownerApproved) and GY-K302 not added", "_live" not in pf and "ownerApproved" not in pf and "giyi-gyk302-hitch" not in pf)
sslj = [m for m in src["catalog"] if m["modelId"].startswith("sdlanch-ssl")]
t("SSL drafts carry no EQ figures (no lb / MPa / hp / price / engine model numbers)", not re.search(r"\d[\d,]* ?(lb|kg|mpa|hp)\b|8,999|3TNV|D902|\$", json.dumps(sslj).lower()))
t("only SSL1200 names engine makes, and only as Rob's owner statement", all(("yanmar" not in json.dumps(m).lower()) for m in sslj if m["modelId"] != "sdlanch-ssl1200-skid") and any(b.get("src") == "owner" and "Yanmar" in b["d"] for b in [m for m in sslj if m["modelId"] == "sdlanch-ssl1200-skid"][0]["content"]["benefits"]))
t("no unverified 1050K figures (weight, flow, capacity) in the data", not re.search(r"3,300|1,000 lb|gpm|load-sensing", txt))

class H(SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=OUT, **k)
    def log_message(s, *a): pass
srv = ThreadingHTTPServer(("127.0.0.1", 8799), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
B = "http://127.0.0.1:8799/"
with sync_playwright() as pw:
    br = pw.chromium.launch()
    for W in (320, 390, 1440):
        ctx = br.new_context(viewport={"width": W, "height": 900}, is_mobile=W < 500, has_touch=W < 500)
        pg = ctx.new_page(); errs = []; reqs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("request", lambda r: reqs.append(r.url) if not r.url.startswith(B) and not r.url.startswith("data:") and "api.weather.gov" not in r.url else None)   # weather strip is an existing live-site feature
        pg.route(re.compile(r"^(?!http://127\.0\.0\.1:8799/).*"), lambda route, *_: route.abort())
        def wide(): return pg.evaluate("document.documentElement.scrollWidth") <= W + 1
        pg.goto(B + "#model/sdlool-1050k-skid"); pg.wait_for_timeout(1500); mp = pg.inner_text("#cat-model")
        t(f"[{W}] preview bar visible", pg.is_visible(".prevbar"))
        t(f"[{W}] 1050K: real demo photo first", pg.eval_on_selector("#cat-model .mph img", "i=>i.getAttribute('src')").find("model-sl1050k-demo-1") >= 0)
        t(f"[{W}] 1050K: price, special order, demo + quote", "$15,000" in mp and "Schedule a demo" in mp and "Request a quote" in mp)
        t(f"[{W}] 1050K: benefit cards with sources", pg.locator(".mben li").count() == 4 and "plate-verified" in mp.lower() and "our offer" in mp.lower())
        t(f"[{W}] 1050K: grouped specs, details expandable", pg.locator(".mspg").count() >= 1 and pg.locator("details.mspd").count() == 1 and "Kubota D1105 3-cylinder diesel" in mp)
        t(f"[{W}] 1050K: 'not shown yet' line instead of guessed figures", "Not shown yet" in mp and "operating weight" in mp)
        t(f"[{W}] 1050K: owner-tested attachments, no load claim", "Tested attachments" in mp and "owner-tested" in mp.lower() and "not a rated load" in mp)
        t(f"[{W}] 1050K: compare-with links to both examples", pg.locator('.mrel a[href="#model/arteer-qb480-skid"]').count() >= 1 and pg.locator('.mrel a[href="#model/future-ft323tz-skid"]').count() >= 1)
        t(f"[{W}] 1050K: owning + sale terms sections", "Owning one" in mp and "Sale & support terms" in mp)
        t(f"[{W}] 1050K: no video section, no warranty wording", "Videos" not in mp and "warrant" not in mp.lower())
        t(f"[{W}] 1050K: no sideways scroll", wide())
        pg.screenshot(path=f"{SHOTS}/1050k-{W}.png", full_page=True)
        small = pg.evaluate("""()=>[...document.querySelectorAll('#cat-model .msec a,#cat-model .msec .lnk,#cat-model .mship .lnk,#cat-model .cfine .lnk')].filter(e=>e.offsetParent).map(e=>[e.textContent.trim(),Math.round(e.getBoundingClientRect().height)]).filter(x=>x[1]<44)""")
        t(f"[{W}] E05 (3): Ask a question / Freight quote / Ask what we know / delivery-to-ZIP links are 44 px", not small); print("   small:", small)
        # E05 (1)(2): the quote/order-request path in preview says nothing was sent and asks about use
        pg.click('#cat-model .macts [data-act="rqadd"] >> nth=0'); pg.wait_for_timeout(600)
        if pg.locator('.rqform').count() == 0: pg.goto(B + "#request"); pg.wait_for_timeout(600)
        t(f"[{W}] quote opens the order request with 'What will you use it for?'", pg.locator('.rqform input[name="u"]').count() == 1)
        pg.fill('.rqform input[name="n"]', "Preview Tester"); pg.fill('.rqform input[name="c"]', "preview@example.com"); pg.fill('.rqform input[name="u"]', "clearing brush")
        pg.check('.rqform input[name="ok"]'); pg.click('.rqform button[type="submit"]'); pg.wait_for_timeout(500)
        body = pg.inner_text("body"); lr = pg.evaluate("window.sceLastRequest")
        t(f"[{W}] E05 (1): order request in preview says 'nothing was sent', never 'Order request sent'", "Preview – nothing was sent" in body and "Order request sent" not in body and lr and lr.get("saved") is False and lr.get("preview") is True)
        t(f"[{W}] order-request summary carries the use", "Use: clearing brush" in body)
        pg.goto(B + "#model/sdlool-1050k-skid"); pg.wait_for_timeout(900)

        pg.click('.mrel a[href="#model/arteer-qb480-skid"] >> nth=0'); pg.wait_for_timeout(700); qp = pg.inner_text("#cat-model")
        t(f"[{W}] QB-480: Request availability, no price, no buy/deposit", "Request availability" in qp and "$" not in qp.split("Key specifications")[0] and "Buy" not in qp and "deposit" not in qp.lower().replace("no deposit", ""))
        t(f"[{W}] QB-480: lift force labelled 'not a rated operating capacity'", "826 lb" in qp and qp.lower().count("not a rated operating capacity") >= 1)
        pg.screenshot(path=f"{SHOTS}/qb480-{W}.png", full_page=True)
        pg.click('#cat-model .macts [data-act="notify"]'); pg.wait_for_timeout(400); dl = pg.inner_text("#cat-dlg")
        t(f"[{W}] availability form: model, use, options, timing, budget", "Arteer QB-480" in dl and "What will you use it for?" in dl and "When do you need it?" in dl and "Budget" in dl)
        t(f"[{W}] availability form: no promise wording", "no price, date or availability is promised" in dl)
        t(f"[{W}] availability form: no text/email buttons in preview", pg.locator('#cat-dlg button[value="text"],#cat-dlg button[value="email"]').count() == 0)
        pg.fill('#cat-dlg input[name="n"]', "Preview Tester"); pg.fill('#cat-dlg input[name="c"]', "preview@example.com"); pg.fill('#cat-dlg input[name="u"]', "moving gravel")
        pg.check('#cat-dlg input[name="ok"]'); pg.click('#cat-dlg button[value="preview"]'); pg.wait_for_timeout(400); dl2 = pg.inner_text("#cat-dlg")
        last = pg.evaluate("window.sceLastRequest")
        t(f"[{W}] submit in preview: nothing sent, says so", "nothing was sent" in dl2.lower() and last and last.get("preview") is True and "Use: moving gravel" in dl2)
        pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
        pg.goto(B + "#model/future-ft323tz-skid"); pg.wait_for_timeout(800); pg.click("details.mspd summary"); pg.wait_for_timeout(200); fp = pg.inner_text("#cat-model")
        t(f"[{W}] FT-323TZ: Sold, history kept, Request a similar machine, no price", "sold" in fp.lower() and "Request a similar machine" in fp and "$" not in pg.inner_text("#cat-model .mdeal") and "573 lb" in fp)
        pg.screenshot(path=f"{SHOTS}/ft323tz-{W}.png", full_page=True)
        # Dec 25 drafts (row 1437): QB-480 enrichment, SSL request-availability drafts, Eng 03 entries
        pg.goto(B + "#model/arteer-qb480-skid"); pg.wait_for_timeout(700); pg.click("details.mspd summary") if pg.locator("details.mspd summary").count() else None; pg.wait_for_timeout(200); qp2 = pg.inner_text("#cat-model")
        t(f"[{W}] QB-480 draft: 6 gal/min + 1,652 lb plate facts, mulcher flagged as not a match", "6 gal/min" in qp2 and "1,652 lb" in qp2 and "high-flow attachments" in qp2.lower() and "Good for" in qp2)
        for n_ in (1200, 1300, 1500):
            pg.goto(B + f"#model/sdlanch-ssl{n_}-skid"); pg.wait_for_timeout(500); sp = pg.inner_text("#cat-model")
            others = [x for x in (1200, 1300, 1500) if x != n_]
            t(f"[{W}] SSL{n_} draft: request availability, no price, no engine/capacity claim, linked to the other two", "Request availability" in sp and "$" not in pg.inner_text("#cat-model .mdeal") and not re.search(r"\bhp\b|\d ?lb\b|\bmpa\b", sp.split("Compare with")[0].lower()) and (n_ == 1200 or not re.search(r"kubota|yanmar", sp.split("Compare with")[0].lower())) and all(pg.locator(f'.mrel a[href="#model/sdlanch-ssl{x}-skid"]').count() for x in others))
        pg.goto(B + "#model/giyi-ml45-mulcher"); pg.wait_for_timeout(500); mu = pg.inner_text("#cat-model")
        t(f"[{W}] Eng 03 entry: ML45 mulcher shows its RPM price and plate facts", "$2,000" in mu and "plate-verified" in mu.lower())
        pg.goto(B + "#model/kit-qt-pusher-92"); pg.wait_for_timeout(500); pu = pg.inner_text("#cat-model")
        t(f"[{W}] Eng 03 entry: 92.5 in pusher says Not for mini skid steers", "Not for" in pu and "mini skid steers" in pu)
        pg.goto(B + "#showroom"); pg.wait_for_timeout(800)
        pg.fill("#cat-q", "diesel"); pg.wait_for_timeout(300); names = pg.inner_text("#cat-grid")
        t(f"[{W}] search 'diesel' finds the 1050K, not the gas QB-480", "SL-1050K" in names and "QB-480" not in names)
        t(f"[{W}] search box keeps focus while typing", pg.evaluate("document.activeElement && document.activeElement.id") == "cat-q")
        pg.fill("#cat-q", ""); pg.wait_for_timeout(200)
        pg.select_option('select[data-f="state"]', "sold"); pg.wait_for_timeout(300); g = pg.inner_text("#cat-grid")
        t(f"[{W}] availability filter offers Sold and shows only sold", "FT-323TZ" in g and "SL-1050K" not in g)
        pg.select_option('select[data-f="state"]', "notify"); pg.wait_for_timeout(300); g2 = pg.inner_text("#cat-grid")
        t(f"[{W}] Request availability filter shows QB-480, not the sold unit", "QB-480" in g2 and "FT-323TZ" not in g2)
        pg.select_option('select[data-f="state"]', "all"); pg.wait_for_timeout(300)
        units = set(pg.evaluate("(window.sceCatalog||[]).flatMap(m=>m.inStock||[])"))
        listed = {i["item"] for i in feed["inventory"] if i.get("availability") == "in_stock"} - (set() if any(m.get("category") == "trucks" for m in feed.get("catalog") or []) else {"25-034", "25-052"})   # launch Dec 27: trucks are showroom models
        t(f"[{W}] every Listed non-truck unit still reachable from the showroom ({len(listed)})", units == listed)
        pg.screenshot(path=f"{SHOTS}/showroom-{W}.png", full_page=False)
        for mid in ("sdlool-1050k-skid", "arteer-qb480-skid"):
            pg.goto(B + "#model/" + mid); pg.wait_for_timeout(500)
            if pg.locator('#cat-model [data-tcmp]').count(): pg.click('#cat-model [data-tcmp] >> nth=0'); pg.wait_for_timeout(200)
        pg.goto(B + "#showroom"); pg.wait_for_timeout(600)
        bar = pg.evaluate("(()=>{const a=document.querySelector('#cat-cmpbar a.cact'); return a&&a.offsetParent?Math.round(a.getBoundingClientRect().height):null})()")
        t(f"[{W}] E05 (4): compare bar 'Compare 2' is at least 44 px", bar is not None and bar >= 44); print("   bar:", bar)
        pg.goto(B + "#compare/sdlool-1050k-skid,arteer-qb480-skid,future-ft323tz-skid"); pg.wait_for_timeout(700); cp = pg.inner_text("#cat-model")
        t(f"[{W}] compare page: 3 models, verified specs, Sold shown", "Compare" in cp and "Rated power" in cp and "Sold" in cp)
        t(f"[{W}] compare: no sideways page scroll", wide())
        t(f"[{W}] no page errors", not errs); print("   errors:", errs[:3])
        t(f"[{W}] no request leaves the preview (no inbox, no outside calls)", not reqs); print("   outside:", reqs[:3])
        ctx.close()
    br.close()
srv.shutdown()
print(f"{ok} / {n}")
sys.exit(0 if ok == n else 1)
