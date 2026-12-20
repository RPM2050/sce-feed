import json,sys
from playwright.sync_api import sync_playwright
B="http://localhost:8773/"; R=[]
def ok(n,c,x=""): R.append(c); print(("PASS " if c else "FAIL ")+n,("" if c else x))
feed=open('/home/claude/sceprev/feed-cat.json').read()
MOCK="""window.__calls=[];window.__rows=[];window.__db={};const __dbapi={doc:p=>({get:async()=>({exists:p in window.__db,data:()=>window.__db[p]}),set:async d=>{await new Promise(r=>setTimeout(r,100));window.__db[p]=d;}})};
window.claude={use:async n=>n==="db"?(window.__NODB?null:__dbapi):n!=="mcp"?null:window.__NOMCP?null:{callTool:async(s,t,i)=>{window.__calls.push([s,t,i]);await new Promise(r=>setTimeout(r,150));
 if(t==="get_values") return {payload:{values:window.__rows.map(r=>[r[0]])}}; if(t==="append_values"){window.__rows.push(...i.values);return {payload:{updates:{updatedRows:1}}};} throw {code:"bad_request"};}}};"""
with sync_playwright() as p:
  b=p.chromium.launch(executable_path="/usr/bin/google-chrome")
  for W,mob in [(1440,False),(390,True)]:
    tag=f"[{W}] "; c=b.new_context(viewport={"width":W,"height":844},is_mobile=mob,has_touch=mob); c.add_init_script(MOCK); pg=c.new_page(); errs=[]
    pg.on("pageerror",lambda e: errs.append(str(e)))
    pg.route("**/feed.json",lambda r: r.fulfill(body=feed,content_type="application/json"))
    pg.goto(B+"#showroom"); pg.wait_for_function("window.sceCatalog&&window.sceCatalog.length>0")
    cat=pg.evaluate("window.sceCatalog"); ids=[m["modelId"] for m in cat]
    ok(tag+"catalog: 32 SCE products + 2 trucks, unique ids",len(ids)==34 and len(set(ids))==34 and sum(i.startswith("SCE-") for i in ids)==32 and {"U-25-034","U-25-052"}<=set(ids),len(ids))
    ok(tag+"series on every machine, none on mats/attachments",all(m.get("series") in ("homestead","landowner","professional") for m in cat if m["modelId"].startswith("SCE-") and m["category"] in ("mini-skid-steers","mini-excavators","compact-loaders","crawler-dumpers","carts")) and all(not m.get("series") for m in cat if m["category"] in ("ground-protection","skid-attachments","ex-attachments")))
    ok(tag+"no private fields reach the page",not any(k in json.dumps(cat) for k in ["cost","margin","supplier_source_url","rpm_item","\"owner","aumannauctions","Rob","IHC","Recorded"]))
    ok(tag+"no proposed price shown (only in-stock/special order priced)",all(m.get("price") is None or m["availability"]["state"] in ("available_now","special_order") for m in cat))
    ft=[m for m in cat if m["modelId"]=="SCE-002"][0]
    ok(tag+"FT-323TZ: in stock, RPM unit 26-042, RPM price 3800, actual photo",ft["availability"]["state"]=="available_now" and ft["inStock"]==["26-042"] and ft["price"]==3800 and bool(ft["photos"]))
    ok(tag+"demo/keep + held SKUs hidden",not any(i in ids for i in ["SCE-036","SCE-032","SCE-010","SCE-042"]))
    ok(tag+"mats bundle uses live RPM stock only",[m for m in cat if m["modelId"]=="SCE-043"][0]["inStock"]==["26-069","26-070"])
    # owner test flow
    pg.select_option("select[data-f=series]","homestead"); pg.select_option("select[data-f=cat]","mini-skid-steers"); pg.wait_for_timeout(200)
    ok(tag+"filter Homestead + Mini skid shows FT-323TZ",any("FT-323TZ" in t for t in pg.locator("#cat-grid h3").all_inner_texts()))
    pg.click("#cat-grid h3 a >> text=FT-323TZ"); pg.wait_for_selector("#cat-model h1")
    t=pg.inner_text("#cat-model"); ok(tag+"unit page: photo tag, specs, status, $3,800","Actual unit" in t and "In stock" in t.title() or "Available now" in t, t[:200]); ok(tag+"price shown $3,800","$3,800" in t)
    pg.click("#cat-model .macts [data-act=quote]"); pg.wait_for_selector("#cat-dlg[open]")
    ok(tag+"form offers 'Send test request to RPM'",pg.locator("#cat-dlg button[value=rpm]").count()==1)
    pg.fill("#cat-dlg input[name=n]","TEST Buyer"); pg.fill("#cat-dlg input[name=c]","test@example.com"); pg.fill("#cat-dlg input[name=z]","01234"); pg.check("#cat-dlg input[name=ok]")
    pg.evaluate("document.querySelector('#cat-dlg button[value=rpm]').click();document.querySelector('#cat-dlg button[value=rpm]').click()")  # double tap
    pg.wait_for_selector("#cat-dlg h2:text('Test request saved')",timeout=5000)
    rows=pg.evaluate("window.__rows"); ok(tag+"exactly one row written on double tap",len(rows)==1,rows)
    ok(tag+"same request also in preview database, once",len(pg.evaluate("Object.keys(window.__db)"))==1)
    r=rows[0]; ok(tag+"row has ref, SCE-002, 26-042, kind, env preview-test, ZIP kept as text",r[0].startswith("'R-") and r[4]=="'SCE-002" and r[7]=="'26-042" and r[2]=="'preview-test" and r[10]=="'01234",r)
    ok(tag+"no text/email app opened",pg.evaluate("location.protocol")=="http:")
    # phone case: no Google Sheets connector, database only
    c2=b.new_context(viewport={"width":W,"height":844},is_mobile=mob,has_touch=mob); c2.add_init_script("window.__NOMCP=1;"+MOCK); p2=c2.new_page()
    p2.route("**/feed.json",lambda r: r.fulfill(body=feed,content_type="application/json"))
    p2.goto(B+"#model/SCE-002"); p2.wait_for_selector("#cat-model h1"); p2.wait_for_timeout(300)
    p2.click("#cat-model .macts [data-act=quote]"); p2.wait_for_selector("#cat-dlg[open]")
    ok(tag+"no connector: test button still offered (database)",p2.locator("#cat-dlg button[value=rpm]").count()==1)
    p2.fill("#cat-dlg input[name=n]","TEST"); p2.fill("#cat-dlg input[name=c]","t@example.com"); p2.check("#cat-dlg input[name=ok]")
    p2.click("#cat-dlg button[value=rpm]"); p2.wait_for_selector("#cat-dlg h2:text('Test request saved')",timeout=5000)
    ok(tag+"no connector: saved once in database, nothing in sheet",len(p2.evaluate("Object.keys(window.__db)"))==1 and p2.evaluate("window.__rows.length")==0)
    # text path: shows tap-to-open link, never navigates the page
    p2.click("#cat-dlg [data-x]"); p2.wait_for_timeout(200)
    p2.click("#cat-model .macts [data-act=quote]"); p2.wait_for_selector("#cat-dlg[open] input[name=n]")
    p2.fill("#cat-dlg input[name=n]","TEST"); p2.fill("#cat-dlg input[name=c]","t@example.com"); p2.fill("#cat-dlg input[name=z]","59833"); p2.check("#cat-dlg input[name=ok]")
    p2.click("#cat-dlg button[value=text]"); p2.wait_for_selector("#cat-dlg h2:text('One more tap')")
    ok(tag+"text: real Open Messages link + copy + request shown",p2.locator("#cat-dlg a[href^='sms:']").count()==1 and p2.locator("#cat-dlg [data-copy]").count()==1 and "Quote request" in p2.inner_text("#cat-dlg pre"))
    ok(tag+"page did not navigate away",p2.evaluate("location.protocol")=="http:")
    c2.close()
    ok(tag+"saved record has pickup choice",r[14]=="'Pickup in Florence, MT",r)
    # one shop: old Equipment links land in the Showroom with the right filter
    pg.evaluate("document.getElementById('cat-dlg').open&&document.getElementById('cat-dlg').close()")
    pg.goto(B+"#cat/property-carts"); pg.wait_for_timeout(800)
    ok(tag+"#cat/property-carts opens Showroom filtered to carts",pg.evaluate("!document.getElementById('catv').hidden&&location.hash==='#showroom'&&document.querySelector('select[data-f=cat]').value==='carts'"))
    pg.goto(B+"#shop"); pg.wait_for_timeout(600)
    ok(tag+"#shop opens Showroom",pg.evaluate("!document.getElementById('catv').hidden&&document.getElementById('shopv').hidden"))
    ok(tag+"bottom bar: one Shop button, current",pg.evaluate("[...document.querySelectorAll('#bnav a')].map(a=>a.textContent).join('|')")=="Home|Shop|Find|Contact" and pg.evaluate("document.querySelector('#bnav a[aria-current=true]').textContent")=="Shop")
    # every unit page has Request a Quote + freight, same form
    pg.goto(B+"#item/25-052"); pg.wait_for_timeout(1200)
    pg.click("#prod-in button.cta.req >> text=Request a Quote"); pg.wait_for_selector("#cat-dlg[open]")
    ok(tag+"truck page: quote form with pickup choice",pg.locator("#cat-dlg input[name=ful]").count()==2 and "F-350" in pg.inner_text("#cat-dlg"))
    pg.click("#cat-dlg [data-x]"); pg.click("#prod-in button.cta.req >> text=Freight quote"); pg.wait_for_selector("#cat-dlg[open]")
    pg.fill("#cat-dlg input[name=n]","T"); pg.fill("#cat-dlg input[name=c]","t@x.com"); pg.check("#cat-dlg input[name=ok]"); pg.click("#cat-dlg button[value=rpm]")
    ok(tag+"freight needs ZIP",pg.is_visible("#cat-dlg .cerr") and "ZIP" in pg.inner_text("#cat-dlg .cerr"))
    ok(tag+"no JS errors",not errs,errs)
    c.close()
  b.close()
print(sum(R),"/",len(R)); sys.exit(0 if all(R) else 1)
