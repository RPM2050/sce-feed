"""Purchase flow (order.js): qty, pickup/delivery, ZIP freight (draft in preview), totals, one record, special order."""
import json,sys
from playwright.sync_api import sync_playwright
B="http://localhost:8773/"; R=[]
def ok(n,c,x=""): R.append(c); print(("PASS " if c else "FAIL ")+n,("" if c else x))
feed=open('/home/claude/sceprev/feed-cat.json').read()
MOCK="""window.__rows=[];window.__db={};const __dbapi={doc:p=>({get:async()=>({exists:p in window.__db}),set:async d=>{await new Promise(r=>setTimeout(r,80));window.__db[p]=d;}})};
window.claude={use:async n=>n==="db"?__dbapi:n!=="mcp"?null:{callTool:async(s,t,i)=>{await new Promise(r=>setTimeout(r,80)); if(t==="get_values") return {payload:{values:window.__rows.map(r=>[r[0]])}}; window.__rows.push(...i.values); return {payload:{}};}}};"""
src=open('/tmp/axe/node_modules/axe-core/axe.min.js').read()
with sync_playwright() as p:
  b=p.chromium.launch(executable_path="/usr/bin/google-chrome")
  for W,mob in [(1440,False),(390,True)]:
    tag=f"[{W}] "
    for mock in (True,False):
      c=b.new_context(viewport={"width":W,"height":844},is_mobile=mob,has_touch=mob)
      if mock: c.add_init_script(MOCK)
      pg=c.new_page(); errs=[]; pg.on("pageerror",lambda e: errs.append(str(e)))
      pg.route("**/feed.json",lambda r: r.fulfill(body=feed,content_type="application/json"))
      pg.goto(B+"#showroom"); pg.wait_for_function("window.sceCatalog&&window.sceCatalog.length>0&&window.SCEOrder._ready()")
      if mock:
        btn=pg.locator("#cat-grid article:has(a[href='#model/SCE-043']) .cbtn"); ok(tag+"card primary action is Buy",btn.inner_text().strip()=="Buy")
        btn.click(); pg.wait_for_selector("#cat-order .order")
        t=pg.inner_text("#cat-order"); ok(tag+"mats: website price $1,500 (not Marketplace $1,400)","$1,500" in t and "$1,400" not in pg.inner_text("#cat-model"),t[:300])
        ok(tag+"4 numbered steps (incl. payment) + contact",pg.locator("#cat-order .osteps>li").count()==4 and "Review" in t and "Pickup or delivery" in t)
        pg.click("#cat-order [data-oq='1']"); ok(tag+"qty 2 → $3,000",pg.inner_text("#cat-order output")=="2" and "$3,000" in pg.inner_text("#cat-order .otot"))
        ok(tag+"qty capped at stock (2)",pg.locator("#cat-order [data-oq='1']").is_disabled())
        t=pg.inner_text("#cat-order"); ok(tag+"3 options + pickup highlights no Montana sales tax","Free pickup in Florence" in t and "SCE406 local delivery" in t and "Commercial freight" in t and "NO SALES TAX" in t.upper() and "Sales tax" in pg.inner_text("#cat-order .osum"))
        pg.check("#cat-order input[value=local]"); ok(tag+"delivery asks for ZIP",pg.locator("#cat-order [data-ozip]").count()==1)
        pg.fill("#cat-order [data-ozip]","84060"); pg.wait_for_timeout(100)
        ok(tag+"Park City is beyond 100 road miles → steer to commercial","more than 100 road miles" in pg.inner_text("#cat-order .ofr"))
        pg.check("#cat-order input[value=commercial]"); pg.wait_for_timeout(100); t=pg.inner_text("#cat-order")
        ok(tag+"commercial: no dollar freight shown, no DRAFT, quote promised","DRAFT" not in t and "carrier quote" in t and "Quoted" in pg.inner_text("#cat-order .osum") and "$3,000 + delivery" in pg.inner_text("#cat-order .otot"),t[:400])
        fe=pg.evaluate("SCEOrder.freight(sceCatalog.find(m=>m.modelId==='SCE-043'),2,'commercial','84060')"); ok(tag+"internal placeholder computed but not customer-visible",fe["mode"]=="quote" and fe.get("internal",0)>0 and "amount" not in fe,fe)
        pg.click("#cat-order [data-ogo]"); ok(tag+"validation: contact required",pg.is_visible("#cat-order .cerr"))
        pg.fill("#cat-order [name=on]","TEST Buyer"); pg.fill("#cat-order [name=oc]","t@example.com"); pg.check("#cat-order [name=ook]")
        pg.click("#cat-order [data-ogo]"); ok(tag+"commercial needs location type","location type" in pg.inner_text("#cat-order .cerr"))
        pg.select_option("#cat-order [data-oloc]","Farm or ranch"); pg.check("#cat-order [data-olift]")
        t=pg.inner_text("#cat-order"); ok(tag+"payment options: card + ACH bank transfer, Zelle shown as coming soon (disabled)","Card, Apple Pay or Google Pay" in t and "Bank transfer (ACH)" in t and pg.locator("#cat-order input[value=zelle]").is_disabled())
        pg.check("#cat-order input[name^=op-][value=ach]")
        pg.evaluate("const b=document.querySelector('#cat-order [data-ogo]');b.click();b.click()")
        pg.wait_for_selector("#cat-order .done"); rows=pg.evaluate("window.__rows"); db=pg.evaluate("window.__db")
        ok(tag+"saved once (sheet + preview db)",len(rows)==1 and len(db)==1,(rows,db))
        r=list(db.values())[0]
        ok(tag+"record: O- ref, 2 units, commercial quote, needs, internal estimate, next step, reply draft",r["requestId"].startswith("O-") and r["rpmItemIds"]=="26-069 26-070" and r["quantity"]==2 and r["subtotal"]==3000 and r["freightMode"]=="commercial-quote" and r["freightEstimate"]=="" and r["total"]=="" and r["internalFreightEstimate"]>0 and "Farm or ranch" in r["deliveryNeeds"] and "carrier quote" in r["nextStep"] and r["replyDraft"].startswith("Hi TEST") and "Square" in r["replyDraft"] and r["paymentMethod"]=="ach",r)
        ok(tag+"sheet row has 30 columns in fixed order",len(rows[0])==30 and rows[0][0]=="'"+r["requestId"] and rows[0][15]=="'2")
        ok(tag+"nothing charged / no payment link (Buy Now off)","Nothing was sent" in pg.inner_text("#cat-order") and pg.evaluate("location.protocol")=="http:")
        # pickup single machine
        pg.goto(B+"#model/SCE-002"); pg.wait_for_selector("#cat-order .order"); t=pg.inner_text("#cat-order")
        ok(tag+"FT-323TZ pickup: free, $0 sales tax, total $3,800","Free" in pg.inner_text("#cat-order .osum") and "$0" in pg.inner_text("#cat-order .osum") and "$3,800" in pg.inner_text("#cat-order .otot"))
        pg.check("#cat-order input[value=local]"); pg.fill("#cat-order [data-ozip]","59801"); pg.wait_for_timeout(100)
        fr=pg.evaluate("SCEOrder.freight(sceCatalog.find(m=>m.modelId==='SCE-002'),1,'local','59801')")
        ok(tag+"Missoula estimate = $75 + $3 × road miles (ZIP-level, labelled estimate)",fr["mode"]=="estimate" and fr["amount"]==75+3*fr["miles"] and 15<=fr["miles"]<=25 and "$"+str(fr["amount"]) in pg.inner_text("#cat-order .osum") and "Estimated by ZIP" in pg.inner_text("#cat-order .ofr"),fr)
        fr2=pg.evaluate("SCEOrder.freight(sceCatalog.find(m=>m.modelId==='SCE-002'),2,'local','59829')"); ok(tag+"Darby: one fee per delivery, not per unit",fr2["amount"]==75+3*fr2["miles"],fr2)
        ok(tag+"local asks street address + access + unloading",pg.locator("#cat-order [data-oaddr]").count()==1 and pg.locator("#cat-order [data-olacc] option").count()==4 and pg.locator("#cat-order [data-olun] option").count()==4)
        pg.fill("#cat-order [name=on]","TEST"); pg.fill("#cat-order [name=oc]","t@x.com"); pg.check("#cat-order [name=ook]"); pg.click("#cat-order [data-ogo]")
        ok(tag+"local: address/access/unloading required",pg.is_visible("#cat-order .cerr") and "street address" in pg.inner_text("#cat-order .cerr"))
        pg.fill("#cat-order [data-oaddr]","TEST 1 Main St"); pg.press("#cat-order [data-oaddr]","Tab"); pg.select_option("#cat-order [data-olacc]",index=1); pg.select_option("#cat-order [data-olun]",index=1)
        pg.click("#cat-order [data-ogo]"); pg.wait_for_selector("#cat-order .done")
        r=[v for k,v in pg.evaluate("window.__db").items() if v.get("deliveryType")=="local"]
        ok(tag+"local record: address, access, unloading + estimate kept internally",len(r)==1 and "TEST 1 Main St" in r[0]["deliveryNeeds"] and r[0]["freightMode"]=="local-estimate" and r[0]["internalMiles"]!="",r and r[0])
        # add-ons: one order, linked lines (Hub G-SCE-1215-CONFIGURED-ORDER)
        pg.goto(B+"#showroom"); pg.wait_for_timeout(100); pg.goto(B+"#model/SCE-002"); pg.wait_for_selector("#cat-order .order:not(.done)")
        n=pg.locator("#cat-order [data-oadd]").count(); ok(tag+"machine page offers compatible attachments + mats",n>=2 and pg.locator("#cat-order [data-oadd='SCE-043']").count()==1,n)
        pg.check("#cat-order input[value=pickup]")
        first=pg.locator("#cat-order [data-oadd]").first.get_attribute("data-oadd")
        pg.check("#cat-order [data-oadd='SCE-043']"); pg.check("#cat-order [data-oadd='"+first+"']") if first!="SCE-043" else None
        t=pg.inner_text("#cat-order .osum"); calc=pg.evaluate("Object.values(window.__sceState||{}).length")
        ok(tag+"add-ons appear as lines and in the total","+ " in t and "$" in pg.inner_text("#cat-order .otot"))
        tot=pg.inner_text("#cat-order .otot"); ok(tag+"total = machine $3,800 + mats $1,500 + first add-on (pickup)",tot.endswith(("$5,600","$5,500","$7,300","$5,300")),tot)
        ok(tag+"unknown attachment fit → confirmed before payment",("confirm" in pg.inner_text("#cat-order").lower()))
        pg.fill("#cat-order [name=on]","TEST"); pg.fill("#cat-order [name=oc]","t@x.com"); pg.check("#cat-order [name=ook]"); pg.click("#cat-order [data-ogo]"); pg.wait_for_selector("#cat-order .done")
        r=[v for k,v in pg.evaluate("window.__db").items() if v.get("catalogId")=="SCE-002" and v.get("lines") and "addon" in v["lines"]]
        L=json.loads(r[0]["lines"]) if r else []
        ok(tag+"ONE order record: main + add-on lines, all item IDs, fit-check next step",len(r)==1 and sum(1 for x in L if x["role"]=="addon")>=1 and len(r[0]["rpmItemIds"].split())==len([x for x in L if x["item"]]) and ("fit" in r[0]["nextStep"].lower() or all(x.get("fit")!="check" for x in L)),r and r[0])
        # special order
        pg.goto(B+"#model/SCE-007"); pg.wait_for_selector("#cat-order .order"); t=pg.inner_text("#cat-order")
        ok(tag+"special order: request-to-order panel, nothing charged","Request to order" in t and "Nothing is charged" in t)
        pg.fill("#cat-order [name=on]","TEST"); pg.fill("#cat-order [name=oc]","t@x.com"); pg.check("#cat-order [name=ook]"); pg.click("#cat-order [data-ogo]"); pg.wait_for_selector("#cat-order .done")
        r=[v for k,v in pg.evaluate("window.__db").items() if k.startswith("requests_test/S-")]
        ok(tag+"special order record S- with supplier next step",len(r)==1 and "supplier" in r[0]["nextStep"].lower() and r[0]["kind"]=="Special order request")
        # trucks: no Buy
        pg.goto(B+"#model/U-25-052"); pg.wait_for_selector("#cat-model h1"); ok(tag+"trucks: quote only, no order panel",pg.locator("#cat-order .order").count()==0)
        # item page Buy button
        pg.goto(B+"#item/26-069"); pg.wait_for_timeout(600)
        bb=pg.locator("button:has-text('Buy – pickup or delivery')")
        if bb.count(): bb.first.click(); pg.wait_for_selector("#cat-order .order"); ok(tag+"item page Buy opens order panel",pg.url.endswith("#model/SCE-043"))
        else: ok(tag+"item page Buy button present",False)
      else:
        pg.goto(B+"#model/SCE-043"); pg.wait_for_selector("#cat-order .order")
        pg.add_script_tag(content=src); v=pg.evaluate("axe.run(document.getElementById('cat-model'),{runOnly:['wcag2a','wcag2aa']}).then(r=>r.violations.map(v=>v.id+':'+v.nodes.length))"); ok(tag+"axe clean on product + order panel",not v,v)
        ok(tag+"no sideways scroll",pg.evaluate("document.documentElement.scrollWidth<=innerWidth"))
        pg.check("#cat-order input[value=commercial]"); pg.fill("#cat-order [data-ozip]","00012"); pg.wait_for_timeout(100)
        ok(tag+"unknown ZIP → quote within 1 business day, no number","1 business day" in pg.inner_text("#cat-order .ofr") and "$" not in pg.inner_text("#cat-order .ofr"))
        pg.select_option("#cat-order [data-oloc]","Residence")
        pg.fill("#cat-order [name=on]","TEST"); pg.fill("#cat-order [name=oc]","t@x.com"); pg.check("#cat-order [name=ook]"); pg.click("#cat-order [data-ogo]"); pg.wait_for_selector("#cat-order .done")
        ok(tag+"outside Claude: tap-to-send text/email fallback",pg.locator("#cat-order a[href^='sms:']").count()==1 and pg.evaluate("location.protocol")=="http:")
      ok(tag+("mock " if mock else "")+"no JS errors",not errs,errs); c.close()
  b.close()
print(sum(R),"/",len(R)); sys.exit(0 if all(R) else 1)
