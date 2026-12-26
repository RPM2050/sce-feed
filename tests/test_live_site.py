"""LIVE sce406.com build (request-only showroom, Rob Dec 18 17:40) – built exactly as cloudflare-site.yml builds it.
Checks the publish tool (approved-only, refusals, undo) and the built site at 390 + 1440:
approved products only, Listed-only stock, requests go ONCE to the live RPM inbox (no TEST markers), no payment/Garage/sandbox,
no page errors, no sideways scroll. Run: python3 tests/test_live_site.py"""
import json, os, re, shutil, subprocess, threading, sys
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = "/tmp/live_site_work"; shutil.rmtree(WORK, ignore_errors=True)
subprocess.run(["git", "worktree", "remove", "--force", WORK], cwd=ROOT, capture_output=True)
shutil.copytree(ROOT, WORK, ignore=shutil.ignore_patterns(".git", "tests", "passport", "preview", "catalog-history", "catalog-live.json"))
# Test fixture (Eng 02, Dec 23): the browser checks use unit 26-042 as the in-stock FT-323TZ. That real unit was sold Dec 21,
# so the copied real feed no longer lists it. Give the TEST copy a synthetic in-stock 26-042 so the checks stay deterministic.
# Test-only: the repo's real feed.json is never changed by this test.
_fp = os.path.join(WORK, "feed.json"); _fd = json.load(open(_fp))
_fd["inventory"] = [i for i in _fd.get("inventory", []) if i.get("item") != "26-042"] + [{"item": "26-042", "title": "2026 Future FT-323TZ Stand-On Mini Skid Steer – Unused (TEST FIXTURE)", "price": 3800, "currency": "USD", "availability": "in_stock", "category": "Mini skid", "family": "skid-ft323tz", "description": "Test fixture unit.", "specs": {}, "photos": []}]
open(_fp, "w").write(json.dumps(_fd))
ok = n = 0
def t(name, c):
    global ok, n; n += 1; ok += bool(c); print(("PASS " if c else "FAIL ") + name)
EXPORT = {"format": "sce-feed/1", "test": True, "source": "catalog-workshop", "rev": 4, "at": "2026-12-19T15:00:00Z", "inventory": [], "catalog": [
    {"modelId": "ft323tz", "name": "Future FT-323TZ", "status": "approved", "category": "skid", "series": "Homestead", "availability": {"state": "available_now", "quantity": 1},
     "price": 3800, "units": [{"unit": "26-042", "state": "sale_ready", "available": True}], "config": {}, "specs": [{"name": "Operating weight", "value": "1,100", "unit": "lb"}],
     "specsVerified": True, "photos": [{"url": "https://sce406.com/photos/26-042/1.jpg", "kind": "actual", "unit": "26-042"}], "attachments": ["26-037"], "attachmentNames": {"26-037": "Concrete bucket"}},
    {"modelId": "gc22s", "name": "SDLOOL SL-GC22S", "status": "approved", "category": "cart", "availability": {"state": "available_now", "quantity": 2}, "price": 5000,
     "units": [{"unit": "26-047", "state": "sale_ready", "available": True}, {"unit": "26-099", "state": "sale_ready", "available": True}], "specs": [], "specsVerified": False, "photos": []},
    {"modelId": "sl1050k", "name": "SDLOOL SL-1050K", "status": "approved", "category": "skid", "series": "Professional", "availability": {"state": "upcoming_sourcing", "quantity": 0, "leadText": "2-3 weeks"},
     "price": 13500, "specs": [], "specsVerified": False, "photos": [], "order": {"mode": "quote", "deposit": None}},
    {"modelId": "so-conf", "name": "Confirmed special order", "status": "approved", "category": "skid", "availability": {"state": "special_order", "quantity": 0, "leadText": "2-3 weeks"}, "price": 9000, "specs": [], "photos": []},
    {"modelId": "ex-draft", "name": "DRAFT Excavator", "status": "draft", "category": "excavator", "availability": {"state": "special_order"}, "price": 9999, "specs": [], "photos": []},
    {"modelId": "ex-sold", "name": "Sold Excavator", "status": "approved", "category": "excavator", "availability": {"state": "sold", "quantity": 0}, "specs": [], "photos": []},
    {"modelId": "26-037", "name": "Concrete bucket", "category": "attachment", "item": "26-037", "source": "internal vendor note", "availability": {"state": "available_now", "quantity": 1}, "price": 300, "compatibleWith": ["ft323tz"]},
    {"modelId": "26-044", "name": "Auger (fits draft only)", "category": "attachment", "availability": {"state": "available_now", "quantity": 1}, "compatibleWith": ["ex-draft"]}]}
def promote(*args, src=None):
    p = subprocess.run([sys.executable, "tools/promote_catalog.py", *args] + (["--src", src] if src else []), cwd=WORK, capture_output=True, text=True); return p.returncode, p.stdout
def export(d):
    p = os.path.join(WORK, "exp.json"); open(p, "w").write(json.dumps(d)); return p
# ---- publish tool ----
rc, out = promote("--expect-rev", "3", src=export(EXPORT)); t("refuses a revision Rob did not review (rev 4 sent, rev 3 reviewed)", rc == 2 and "REFUSED" in out and not os.path.exists(os.path.join(WORK, "catalog-live.json")))
bad = json.loads(json.dumps(EXPORT)); bad["catalog"][0]["photos"] = [{"url": "https://lh3.googleusercontent.com/abc", "kind": "actual"}]
rc, out = promote("--expect-rev", "4", src=export(bad)); t("refuses a private-storage photo link", rc == 2 and "private" in out)
bad = json.loads(json.dumps(EXPORT)); bad["catalog"][0]["cost"] = 2100
rc, out = promote("--expect-rev", "4", src=export(bad)); t("refuses a field outside the public contract (cost)", rc == 2 and "cost" in out)
bad = json.loads(json.dumps(EXPORT)); bad["rev"] = 0
rc, out = promote("--expect-rev", "0", src=export(bad)); t("refuses rev 0 (nothing sent yet)", rc == 2)
rc, out = promote("--expect-rev", "4", src=export(EXPORT)); live = json.load(open(os.path.join(WORK, "catalog-live.json")))
ids = [m["modelId"] for m in live["catalog"]]
t("publishes rev 4: approved products + attachment fitting a published machine only", rc == 0 and set(ids) == {"ft323tz", "gc22s", "sl1050k", "so-conf", "ex-sold", "26-037"} and live["test"] is False)
L = {m["modelId"]: m for m in live["catalog"]}
t("1050K 'Available to source': lead time removed (no supplier confirmed)", "leadText" not in L["sl1050k"]["availability"] and "lead" not in L["sl1050k"]["availability"])
t("confirmed special order keeps its lead time", L["so-conf"]["availability"].get("leadText") == "2-3 weeks")
t("internal attachment sourcing note stripped", "source" not in L["26-037"])
bad = json.loads(json.dumps(EXPORT)); bad["catalog"][2]["subtitle"] = "Kubota diesel"
rc, out = promote("--expect-rev", "4", src=export(bad)); t("refuses 'Kubota' while the engine spec is unverified", rc == 2 and "Kubota" in out)
rc, out = promote("--expect-rev", "4", src=export(EXPORT))
t("history copy kept for undo", os.path.exists(os.path.join(WORK, "catalog-history", "rev-4.json")))
# ---- build exactly like the live workflow ----
SITE = "/tmp/live_site_out"
b = subprocess.run(["bash", "tools/build_live_site.sh", SITE], cwd=WORK, capture_output=True, text=True)
t("live build passes its safety checks", b.returncode == 0 and "live site checks OK" in b.stdout); print(b.stdout.strip()[-300:], b.stderr.strip()[-300:])
feed = json.load(open(os.path.join(SITE, "feed.json"))); C = {m["modelId"]: m for m in feed.get("catalog", [])}
t("stock = RPM Listed units only (26-099 not in RPM feed -> dropped)", C["gc22s"]["inStock"] == ["26-047"] and C["gc22s"]["availability"]["quantity"] == 1)
t("draft product never in the live feed", "ex-draft" not in C)
t("no special-order / lead-time claim from RPM sourcing lines", not any(k.startswith("specialOrder") for f in feed.get("sourcing") or [] for k in f))
oj = open(os.path.join(SITE, "order.js")).read()
t("customers are not promised a payment link (request-only)", "Nothing is charged until you pay that link" not in oj and oj.count("Nothing is charged online") == 4)
# ---- browser checks ----
class H(SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=SITE, **k)
    def log_message(s, *a): pass
srv = ThreadingHTTPServer(("127.0.0.1", 8797), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
B = "http://127.0.0.1:8797/"; GOT = []
def intake(route):
    r = route.request
    if r.method == "OPTIONS": return route.fulfill(status=204, headers={"access-control-allow-origin": "*", "access-control-allow-headers": "content-type", "access-control-allow-methods": "POST"})
    body = json.loads(r.post_data or "{}"); GOT.append(body.get("rec") or {})
    route.fulfill(status=200, headers={"access-control-allow-origin": "*", "content-type": "application/json"}, body=json.dumps({"ok": True, "ref": (body.get("rec") or {}).get("requestId")}))
with sync_playwright() as pw:
    br = pw.chromium.launch()
    for W in (390, 1440):
        ctx = br.new_context(viewport={"width": W, "height": 844}, is_mobile=W < 500, has_touch=W < 500)
        pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.route("https://rpm-intake.rob-e21.workers.dev/intake", intake)
        other = []; pg.on("request", lambda r: other.append(r.url) if ("workers.dev" in r.url and "rpm-intake" not in r.url) or "squareup" in r.url else None)
        pg.goto(B); pg.wait_for_timeout(1500); home = pg.inner_text("body")
        t(f"[{W}] no TEST / sandbox / My Garage on the live page", not re.search(r"\bTEST\b|SANDBOX|My Garage", home))
        pg.goto(B + "#model/ft323tz"); pg.wait_for_timeout(800); mp = pg.inner_text("#cat-model")
        t(f"[{W}] approved in-stock product shows with price", "FT-323TZ" in mp and "$3,800" in mp)
        t(f"[{W}] no online payment / deposit button anywhere on the product", not re.search(r"Buy now|Pay now|Continue to secure payment|Pay deposit", mp, re.I))
        pg.goto(B + "#item/26-042"); pg.wait_for_timeout(900); pg.click("text=Buy – pickup or delivery"); pg.wait_for_timeout(900); bp = pg.inner_text("body")
        t(f"[{W}] in-stock order page: only 'Request this order', no payment, no payment link", "Request this order" in bp and "Nothing is charged online" in bp and not re.search(r"payment link|Pay now|Continue to secure payment", bp, re.I))
        pg.goto(B + "#model/gc22s"); pg.wait_for_timeout(600); t(f"[{W}] cart shows 1 available (only the Listed unit)", "1 available" in pg.inner_text("#cat-model"))
        pg.goto(B + "#model/ex-draft"); pg.wait_for_timeout(600); t(f"[{W}] draft product is not reachable", "not found" in pg.inner_text("#cat-model").lower())
        pg.goto(B + "#model/ex-sold"); pg.wait_for_timeout(600); sp = pg.inner_text("#cat-model")
        t(f"[{W}] sold product: label, no price, no Request a quote (only Ask a question)", "Sold" in sp and "$" not in sp and not pg.locator('#cat-model [data-act="rqadd"]').count())
        # quick question (Ask a question form) -> live inbox
        pg.goto(B + "#model/sl1050k"); pg.wait_for_timeout(700)
        before = len(GOT); pg.locator('#cat-model [data-act="quote"]').first.click(); pg.wait_for_timeout(300)
        f = pg.locator("dialog[open] form"); f.locator('[name="n"]').fill("Live Build Test"); f.locator('[name="c"]').fill("test@example.invalid")
        if f.locator('[name="z"]').count(): f.locator('[name="z"]').fill("59833")
        f.locator('[name="ok"]').check(); t(f"[{W}] question form main button is 'Send request'", f.locator('button[value="rpm"]').inner_text() == "Send request")
        f.locator('button[value="rpm"]').click(); pg.wait_for_timeout(900)
        r = GOT[before] if len(GOT) > before else {}
        t(f"[{W}] question: exactly one record in the live RPM inbox, normal ref (no TEST), product, consent", len(GOT) == before + 1 and re.fullmatch(r"R-[0-9A-Z]{6}", r.get("requestId", "")) is not None and r.get("catalogId") == "sl1050k" and r.get("consent") == "yes" and "TEST" not in str(r.get("source", "")))
        dlg = pg.inner_text("dialog[open]") if pg.locator("dialog[open]").count() else ""
        t(f"[{W}] customer sees reference + 'Nothing was charged'", r.get("requestId", "x") in dlg and "Nothing was charged" in dlg)
        if pg.locator("dialog[open] [data-x]").count(): pg.locator("dialog[open] [data-x]").click(); pg.wait_for_timeout(200)
        # special order -> Request a quote (request list) -> live inbox
        pg.evaluate("localStorage.clear()"); pg.goto(B + "#model/sl1050k"); pg.wait_for_timeout(700)
        mp = pg.inner_text("#cat-model")
        t(f"[{W}] 1050K: 'Available to source', $13,500, no lead time, no Kubota", "Available to source" in mp and "$13,500" in mp and not re.search(r"week|Kubota", mp, re.I))
        q = pg.locator('#cat-model .macts [data-act="rqadd"]'); t(f"[{W}] 1050K offers 'Request a quote'", q.count() == 1 and "Request a quote" in q.inner_text())
        q.click(); pg.wait_for_selector(".rqform")
        pg.fill(".rqform [name=n]", "Live Build Test"); pg.fill(".rqform [name=c]", "test@example.invalid"); pg.check(".rqform [name=ok]")
        before = len(GOT); pg.click(".rqform button[type=submit]"); pg.wait_for_timeout(900)
        r = GOT[before] if len(GOT) > before else {}
        t(f"[{W}] quote request: one record in the live RPM inbox, no payment, normal ref", len(GOT) == before + 1 and re.fullmatch(r"R-[0-9A-Z]{6}", r.get("requestId", "")) is not None and "sl1050k" in r.get("catalogId", "") and str(r.get("paymentMethod", "")).startswith("none") and "TEST" not in str(r.get("source", "")))
        t(f"[{W}] quote confirmation: 'Nothing was charged'", "Nothing was charged" in pg.inner_text("#cat-model"))
        t(f"[{W}] no sandbox / Square calls", not other)
        if W == 390:
            for h in ("", "#showroom", "#model/ft323tz", "#model/sl1050k"):
                pg.goto(B + h); pg.wait_for_timeout(500)
                t(f"[390] no sideways scroll {h or 'home'}", pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
        t(f"[{W}] no page errors", not errs); ctx.close()
    br.close()
# ---- undo ----
rc, out = promote("--from-history", "4"); t("undo restores a published revision", rc == 0 and "restored rev 4" in out)
rc, out = promote("--from-history", "2"); t("undo refuses a revision never published", rc == 2)
# ---- no catalog published: site works as today ----
os.remove(os.path.join(WORK, "catalog-live.json"))
if os.path.exists(os.path.join(WORK, "catalog-website.json")): os.remove(os.path.join(WORK, "catalog-website.json"))   # Dec 26: website-owned products are their own file
b = subprocess.run(["bash", "tools/build_live_site.sh", SITE + "0"], cwd=WORK, capture_output=True, text=True)
t("no published catalog -> build OK, held items reported", b.returncode == 0 and "no published catalog" in b.stdout and "held off: 21-003" in b.stdout)
hp = os.path.join(WORK, "launch-hold.json"); keep = open(hp).read()
os.remove(hp); b = subprocess.run(["bash", "tools/build_live_site.sh", SITE + "1"], cwd=WORK, capture_output=True, text=True)
t("missing hold file -> build REFUSED", b.returncode != 0 and "REFUSED" in b.stdout + b.stderr)
open(hp, "w").write('{"hold": ["25-052"]}'); b = subprocess.run(["bash", "tools/build_live_site.sh", SITE + "1"], cwd=WORK, capture_output=True, text=True)
t("malformed hold file -> build REFUSED", b.returncode != 0 and "REFUSED" in b.stdout + b.stderr)
open(hp, "w").write(keep)
srv.shutdown(); print(f"{ok} / {n}")
