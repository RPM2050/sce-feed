"""G-RPM-1221-PILOT-02 – isolated proof that ONE website inquiry reaches (test) RPM exactly once with its source intact.
Chain under test, all real code, all isolated:
  live-build sce406.com page (tools/build_live_site.sh output)  --POST /intake-->  real worker.js on an in-memory store (dev-intake-server.mjs)
  --GET /intake (synthetic read key)-->  real IntakeSync.gs newRows() dedup  -->  rows RPM would read.
The browser's calls to the live rpm-intake worker are redirected to the local test server: no live submission, no Sheet, no RPM write, no email.
Abuse cases: double-click on Send, a client retry of the same request, a later sync run."""
import os, sys, json, re, subprocess, threading, http.server, functools, time, urllib.request
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SITE = os.environ.get("PILOT_SITE", "/tmp/pilot")
PORT = 8798; TOKEN = "pilot-" + "c" * 40; R = []; T0 = time.strftime("%Y-%m-%d %H:%M:%S %Z")
def t(n, c, x=""): R.append(c); print(("PASS " if c else "FAIL ") + n, "" if c else x)
srv = subprocess.Popen(["node", os.path.join(ROOT, "cloudflare/dev-intake-server.mjs"), str(PORT)]); time.sleep(0.8)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
web = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=SITE)); wp = web.server_port
threading.Thread(target=web.serve_forever, daemon=True).start(); O = f"http://127.0.0.1:{wp}"
leaked = []
def route(r):
    u = r.request.url
    if u.startswith("https://rpm-intake.rob-e21.workers.dev"):   # redirect the LIVE inbox to the isolated test worker
        path = u.split("workers.dev", 1)[1]
        req = urllib.request.Request(f"http://127.0.0.1:{PORT}{path}", data=(r.request.post_data or "").encode() if r.request.method == "POST" else None,
                                     method=r.request.method, headers={"content-type": "application/json", "cf-connecting-ip": "203.0.113.7"})
        try: resp = urllib.request.urlopen(req); st, body = resp.status, resp.read()
        except urllib.error.HTTPError as e: st, body = e.code, e.read()
        return r.fulfill(status=st, body=body, headers={"content-type": "application/json", "access-control-allow-origin": "*"})
    if u.startswith(O): return r.continue_()
    if "workers.dev" in u or "script.google" in u or "googleapis" in u: leaked.append(u)
    return r.abort()
def get_intake(tok=TOKEN):
    req = urllib.request.Request(f"http://127.0.0.1:{PORT}/intake", headers={"authorization": "Bearer " + tok} if tok else {})
    try: return urllib.request.urlopen(req).status, json.loads(urllib.request.urlopen(req).read())
    except urllib.error.HTTPError as e: return e.code, {}
try:
    t("live build points requests at the live inbox (redirected here)", 'const INTAKE_URL="https://rpm-intake.rob-e21.workers.dev"' in open(os.path.join(SITE, "catalog.js")).read())
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True); pg.route("**/*", route)
        pg.goto(O + "/index.html?src=pilot02#model/sdlool-1050k-skid"); pg.wait_for_timeout(2200)
        pg.wait_for_selector("#cat-model .macts .cact", timeout=15000); pg.wait_for_timeout(500)
        pg.locator("#cat-model .macts .cact").first.click(); pg.wait_for_function("document.getElementById('cat-dlg').open", timeout=10000)
        d = pg.locator("#cat-dlg"); kind = [l for l in d.inner_text().split("\n") if l.strip() and l.strip() != "✕"][0]
        d.locator("[name=n]").fill("PILOT02 Synthetic"); d.locator("[name=c]").fill("pilot02@example.invalid")
        if d.locator("[name=z]").count(): d.locator("[name=z]").fill("59833")
        d.locator("[name=ok]").check()
        btn = d.locator("button[value=rpm]").first if d.locator("button[value=rpm]").count() else d.locator("button[type=submit]").first
        btn.dblclick(); pg.wait_for_timeout(1800)   # double-click on Send
        posts = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/_posts").read())["posts"]
        t("form sent from the live page (kind: %s)" % kind, posts >= 1, posts)
        st, data = get_intake(); reqs = data.get("requests", [])
        t("read needs the key (no key → 401)", get_intake(None)[0] == 401)
        t("worker holds exactly 1 request after a double-click", st == 200 and len(reqs) == 1, (st, len(reqs), posts))
        rec = reqs[0] if reqs else {}
        # client retry of the SAME payload (network retry) → duplicate, still 1
        body = json.dumps({"rec": {k: v for k, v in rec.items() if k not in ("env", "receivedAtServer", "status")}}).encode()
        rr = json.loads(urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{PORT}/intake", data=body, method="POST", headers={"content-type": "application/json"})).read())
        t("retry of the same request answered as duplicate", rr.get("duplicate") is True)
        st, data = get_intake(); reqs = data.get("requests", [])
        t("still exactly 1 after the retry", len(reqs) == 1, len(reqs))
        SRC = "SCE406 Showroom preview"   # label the live page sets today (see finding in Hub C-0373-E02); must arrive unchanged
        t("source intact end to end ('%s')" % SRC, rec.get("source") == SRC, rec.get("source"))
        t("isolated env stamped 'pilot-test' (never sandbox/live)", rec.get("env") == "pilot-test")
        t("product + kind + requestId kept", bool(rec.get("productName")) and bool(rec.get("kind")) and bool(re.match(r"^[ROSTA]-", rec.get("requestId", ""))))
        t("offer text kept in notes (1050K only)", ("Free pallet forks" in rec.get("notes", "")) or "1050" not in rec.get("productName", ""))
        b.close()
    # real IntakeSync.gs dedup: first sync adds 1 row, second sync adds 0
    js = """import { readFileSync } from "fs"; import vm from "vm"; import { createHash } from "crypto";
const ctx = { Utilities: { computeDigest: (_a, s) => [...createHash("sha256").update(s).digest()].map(b => b > 127 ? b - 256 : b), DigestAlgorithm: {}, Charset: {} } };
vm.createContext(ctx); vm.runInContext(readFileSync(process.argv[2], "utf8"), ctx);
const H = ["requestId","receivedAt","env","kind","productName","customerName","customerContact","notes","source","status"];
const reqs = JSON.parse(readFileSync(0, "utf8"));
const first = ctx.newRows(H, [], reqs); const second = ctx.newRows(H, first.map(r => r[0]), reqs);
console.log(JSON.stringify({ first: first.length, second: second.length, source: first[0] && first[0][H.indexOf("source")], id: first[0] && first[0][0] }));"""
    open("/tmp/pilot02_sync.mjs", "w").write(js)
    st, data = get_intake()
    out = json.loads(subprocess.run(["node", "/tmp/pilot02_sync.mjs", os.path.join(ROOT, "intake-sync/IntakeSync.gs")], input=json.dumps(data["requests"]), capture_output=True, text=True, check=True).stdout)
    t("IntakeSync: first sync → exactly 1 RPM row", out["first"] == 1, out)
    t("IntakeSync: next sync → 0 new rows (no duplicate in RPM)", out["second"] == 0, out)
    t("IntakeSync row keeps the same source and requestId", out["source"] == SRC and out["id"] == rec.get("requestId"), out)
    t("nothing reached a live service", not leaked, leaked[:3])
    print("PILOT-02 test id:", rec.get("requestId"), "| started", T0)
finally:
    srv.terminate(); web.shutdown()
print(f"{sum(R)} / {len(R)}"); sys.exit(0 if all(R) else 1)
