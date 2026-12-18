"""Catalog Workshop photo manager (Eng 02 C-0329, Rob Dec 17 18:39). Runs the Workshop page with mocked db/assets/mcp.
Run: python3 tests/ws_photos/test_ws_photos.py"""
import os, json, threading, shutil
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = "/tmp/wsph"; shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)
shutil.copy(os.path.join(HERE, "index.html"), OUT); JPG = os.path.join(ROOT, "photos", sorted(x for x in os.listdir(os.path.join(ROOT, "photos")) if x.endswith(".jpg"))[0])
shutil.copy(JPG, os.path.join(OUT, "a.jpg")); shutil.copy(JPG, os.path.join(OUT, "b.jpg"))
H = type("H", (SimpleHTTPRequestHandler,), {"__init__": lambda s, *a, **k: SimpleHTTPRequestHandler.__init__(s, *a, directory=OUT, **k), "log_message": lambda *a: None})
srv = ThreadingHTTPServer(("127.0.0.1", 8794), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
MOCK = r"""(()=>{ const S={}, L={}; window.__S=S; window.__calls=[]; let n=0;
 const notify=()=>Object.keys(L).forEach(k=>L[k].forEach(f=>f()));
 const col=c=>({onSnapshot(cb){ const f=()=>cb({docs:Object.keys(S).filter(p=>p.startsWith(c+"/")).map(p=>({id:p.slice(c.length+1),data:()=>JSON.parse(JSON.stringify(S[p]))}))}); (L[c]=L[c]||[]).push(f); setTimeout(f,0); }});
 const doc=p=>({set(d){ S[p]=JSON.parse(JSON.stringify(d)); setTimeout(notify,0); return Promise.resolve(); },
   onSnapshot(cb){ const f=()=>cb({exists:!!S[p],data:()=>S[p]}); (L["doc:"+p]=L["doc:"+p]||[]).push(f); setTimeout(f,0); }});
 const db={collection:col,doc};
 const assets={upload(f){ const id="asset"+(++n); window.__calls.push(["upload",f.name,f.type]); return Promise.resolve({id,url:"/_blob/"+id,sizeBytes:f.size,contentType:f.type}); }};
 const mcp={callTool(s,t,a){ window.__calls.push([s,t,a]); return Promise.resolve({}); }};
 window.claude={use:n=>Promise.resolve({db,assets,mcp}[n]||null)};
 window.__seed=(o)=>{ Object.assign(S,JSON.parse(JSON.stringify(o))); notify(); };
})();"""
SEED = {
 "models/sdlool-sl-gc22s-red": {"name": "SDLOOL SL-GC22S red", "category": "cart", "avail": "notify", "price": "5000", "subtitle": "", "description": "Rob's cart", "specs": [], "photos": [], "suggest": [], "flags": [], "units": ["26-046"], "hist": [], "dirty": True},
 "models/sdlool-1050k-skid": {"name": "SDLOOL 1050K", "category": "skid", "series": "Professional", "avail": "special_order", "price": "", "subtitle": "", "description": "", "specs": [], "photos": [], "suggest": [], "flags": [], "hist": [], "dirty": True},
 "library/26-046": {"productId": "26-046", "name": "2026 SDLOOL SL-GC22S red", "status": "Listed", "kind": "machine", "category": "cart", "price": 5000, "photos": []},
 "rpmphotos/26-046": {"name": "2026 SDLOOL SL-GC22S red", "photos": [{"url": "https://sce406.com/photos/26-046-01.jpg", "thumb": "th1"}]},
}
ok = n = 0
def t(name, c):
    global ok, n; n += 1; ok += bool(c); print(("PASS " if c else "FAIL ") + name)
with sync_playwright() as pw:
    b = pw.chromium.launch()
    for W in (390, 1440):
        ctx = b.new_context(viewport={"width": W, "height": 900}); ctx.add_init_script(MOCK)
        ctx.route("https://sce406.com/**", lambda r: r.fulfill(path=JPG))
        ctx.route("**/_blob/**", lambda r: r.fulfill(path=JPG))
        pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("dialog", lambda d: d.accept())
        pg.goto("http://127.0.0.1:8794/index.html"); pg.wait_for_timeout(600); pg.evaluate("s=>__seed(s)", SEED); pg.wait_for_timeout(400)
        pg.click('[data-open="sdlool-sl-gc22s-red"]'); pg.wait_for_timeout(300)
        P = lambda: pg.inner_text("#photos")
        t(f"[{W}] product page has a Photos section, empty", "No photos yet" in P() and "Photos stay private" in P())
        t(f"[{W}] upload input: images, multiple (phone offers camera/library)", pg.evaluate("(()=>{const i=document.getElementById('phfile');return i.accept==='image/*'&&i.multiple})()"))
        pg.set_input_files("#phfile", [os.path.join(OUT, "a.jpg"), os.path.join(OUT, "b.jpg")]); pg.wait_for_timeout(900)
        t(f"[{W}] 2 uploads -> 2 private tiles, first is cover", pg.locator("#photos .ph").count() == 2 and P().count("Private") == 2 and pg.locator("#photos .ph").first.locator(".cov").count() == 1)
        t(f"[{W}] uploads shown from private store (/_blob/)", pg.evaluate("[...document.querySelectorAll('#photos .ph img')].every(i=>i.getAttribute('src').startsWith('/_blob/')&&i.naturalWidth>0)"))
        pg.locator('#photos [data-a="phw"]').first.click(); pg.wait_for_timeout(300)
        t(f"[{W}] approve without a kind is refused", "Choose Actual machine or Representative image" in pg.inner_text("#detail") and P().count("Private") == 2)
        pg.locator("#photos select[data-phk]").first.select_option("actual"); pg.wait_for_timeout(300)
        pg.locator('#photos [data-a="phw"]').first.click(); pg.wait_for_timeout(300)
        t(f"[{W}] approved upload waits for test-site copy (not public yet)", "Approved – waiting for test-site copy" in P())
        pg.click('#photos [data-a="php"]'); pg.wait_for_timeout(300)
        t(f"[{W}] RPM photo picker lists this product's unit photo", pg.locator('#photos [data-a="phpa"]').count() == 1 and "26-046" in P())
        pg.click('#photos [data-a="phpa"]'); pg.wait_for_timeout(400)
        t(f"[{W}] RPM photo previews from the private thumbnail, exports the public URL", pg.evaluate("[...document.querySelectorAll('#photos .ph img')].some(i=>i.getAttribute('src')==='/_blob/th1')"))
        t(f"[{W}] RPM photo added as private, picker marks it added", pg.locator("#photos .ph").count() == 3 and P().count("Private") == 2 and pg.locator('#photos [data-a="phpa"][disabled]').count() == 1)
        pg.locator("#photos select[data-phk]").nth(2).select_option("representative"); pg.wait_for_timeout(300)
        pg.locator('#photos [data-a="phw"]').nth(2).click(); pg.wait_for_timeout(300)
        t(f"[{W}] RPM photo approved for website", "Approved for website" in P())
        pg.locator('#photos [data-a="phc"]').nth(1).click(); pg.wait_for_timeout(300)   # third tile's Make cover (first tile has none)
        first = pg.evaluate("document.querySelector('#photos .ph .note').textContent")
        t(f"[{W}] Make cover moves the RPM photo first", first.startswith("RPM photo"))
        pg.locator('#photos [data-a="phr"]').first.click(); pg.wait_for_timeout(300)
        t(f"[{W}] move later works", pg.evaluate("document.querySelectorAll('#photos .ph .note')[1].textContent").startswith("RPM photo"))
        pg.locator('#photos [data-a="phl"]').nth(1).click(); pg.wait_for_timeout(300)
        t(f"[{W}] move earlier works", first == pg.evaluate("document.querySelector('#photos .ph .note').textContent"))
        pg.locator('#photos [data-a="phx"]').last.click(); pg.wait_for_timeout(300)
        t(f"[{W}] remove works", pg.locator("#photos .ph").count() == 2)
        pg.click('[data-a="undo"]'); pg.wait_for_timeout(300)
        t(f"[{W}] Undo last change restores the removed photo", pg.locator("#photos .ph").count() == 3)
        # export gate
        pg.click('[data-a="approve"]'); pg.wait_for_timeout(300)
        f = pg.evaluate("__ws.feed()"); prod = [c for c in f["catalog"] if c["modelId"] == "sdlool-sl-gc22s-red"]
        s = json.dumps(f)
        t(f"[{W}] export: only the approved RPM photo (public URL, representative)", prod and prod[0]["photos"] == [{"url": "https://sce406.com/photos/26-046-01.jpg", "kind": "representative"}])
        t(f"[{W}] export never contains private uploads or /_blob/ addresses", "_blob" not in s and "asset" not in s and "a.jpg" not in s)
        aid = pg.evaluate("__S['models/sdlool-sl-gc22s-red'].photos.find(p=>p.src==='upload'&&p.web).asset")
        pg.evaluate("id=>__seed({['pubphotos/'+id]:{url:'https://sce406-preview.pages.dev/wsphotos/9f2c1e7a5b3d4c6e8a10.jpg',copiedBy:'Eng 02'}})", aid); pg.wait_for_timeout(300)
        f = pg.evaluate("__ws.feed()"); prod = [c for c in f["catalog"] if c["modelId"] == "sdlool-sl-gc22s-red"][0]
        t(f"[{W}] approved upload exported only after its public copy exists (actual kind)", {"url": "https://sce406-preview.pages.dev/wsphotos/9f2c1e7a5b3d4c6e8a10.jpg", "kind": "actual"} in prod["photos"] and len(prod["photos"]) == 2)
        t(f"[{W}] still-private upload not exported", pg.evaluate("__S['models/sdlool-sl-gc22s-red'].photos.filter(p=>p.src==='upload'&&!p.web).length") == 1 and len(prod["photos"]) == 2)
        t(f"[{W}] status updates to Approved for website after the copy", P().count("Approved for website") == 2)
        pg.locator('#photos [data-a="phw"]').first.click(); pg.wait_for_timeout(300)
        t(f"[{W}] photo change after approval holds the product back until re-approved", pg.evaluate("__S['models/sdlool-sl-gc22s-red'].dirty") is True and not any(c["modelId"] == "sdlool-sl-gc22s-red" for c in pg.evaluate("__ws.feed()")["catalog"]))
        pg.click('[data-a="edit"]'); pg.wait_for_timeout(300)
        t(f"[{W}] edit form no longer has photo link fields", pg.locator("[data-ph]").count() == 0 and "managed in the Photos section" in pg.inner_text("#detail"))
        pg.fill('#ef [name="subtitle"]', "Edited subtitle") if pg.locator('#ef [name="subtitle"]').count() else None
        pg.click('[data-a="esave"]'); pg.wait_for_timeout(200)
        if pg.locator('[data-a="eok"]').count(): pg.click('[data-a="eok"]'); pg.wait_for_timeout(300)
        t(f"[{W}] saving a product edit keeps all 3 photos", pg.evaluate("__S['models/sdlool-sl-gc22s-red'].photos.length") == 3)
        pg.evaluate("document.querySelector('[data-open=\"sdlool-sl-gc22s-red\"]').click()"); pg.wait_for_timeout(300)
        pg.fill("#phurl", "http://insecure.example/x.jpg"); pg.click('[data-a="phu"]'); pg.wait_for_timeout(300)
        t(f"[{W}] non-https link refused", "must start with https://" in pg.inner_text("#detail") and pg.locator("#photos .ph").count() == 3)
        pg.fill("#phurl", "https://drive.google.com/file/d/abc/view"); pg.click('[data-a="phu"]'); pg.wait_for_timeout(300)
        dl = pg.evaluate("__S['models/sdlool-sl-gc22s-red'].photos.find(p=>/drive\\.google/.test(p.url||''))")
        if dl:
            pg.locator("#photos select[data-phk]").last.select_option("actual"); pg.wait_for_timeout(200); pg.locator('#photos [data-a="phw"]').last.click(); pg.wait_for_timeout(200)
        pg.click('[data-a="approve"]') if pg.locator('[data-a="approve"]').count() else None; pg.wait_for_timeout(300)
        ex = json.dumps(pg.evaluate("__ws.feed()"))
        t(f"[{W}] private-storage link (Google Drive) never exported", "drive.google" not in ex)
        t(f"[{W}] no asset or thumbnail ids in the export", "th1" not in ex and "asset" not in ex and "_blob" not in ex)
        t(f"[{W}] actual vs representative kinds preserved in export", all(p.get("kind") in ("actual", "representative") for c in json.loads(ex)["catalog"] for p in c.get("photos", [])))
        t(f"[{W}] no sideways scroll; no page errors", pg.evaluate("document.documentElement.scrollWidth<=innerWidth") and not errs)
        if not errs == []: print(errs)
        pg.screenshot(path=f"/tmp/wsph_{W}.png", full_page=False)
        ctx.close()
    b.close()
print(f"{ok} / {n}"); srv.shutdown()
