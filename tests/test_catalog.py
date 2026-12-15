import sys, json
from playwright.sync_api import sync_playwright
B="http://localhost:8773/"; R=[]
def ok(n,c,x=""): R.append(c); print(("PASS " if c else "FAIL ")+n,("" if c else x))
with sync_playwright() as p:
  b=p.chromium.launch(executable_path="/usr/bin/google-chrome")
  for W,H,mob in [(1440,900,False),(390,844,True)]:
    tag=f"[{W}] "
    c=b.new_context(viewport={"width":W,"height":H},is_mobile=mob,has_touch=mob); pg=c.new_page(); errs=[]
    pg.on("pageerror",lambda e: errs.append(str(e)))
    # real feed (derived)
    pg.goto(B+"#showroom"); pg.wait_for_function("window.sceCatalog&&document.querySelectorAll('#cat-grid .ccard').length>0",timeout=15000)
    ok(tag+"showroom visible, home hidden",pg.evaluate("!document.getElementById('catv').hidden&&document.getElementById('home').hidden"))
    n=pg.evaluate("window.sceCatalog.length"); ok(tag+"derived models from live feed (no trucks)",n>=15 and not pg.evaluate("window.sceCatalog.some(m=>/F-350|E350/.test(m.name))"),n)
    ok(tag+"only owner-decided series in derived data",pg.evaluate("window.sceCatalog.filter(m=>m.series).map(m=>m.family+':'+m.series).join()")=="skid-sl1050k:professional",pg.evaluate("window.sceCatalog.filter(m=>m.series).map(m=>m.family+':'+m.series).join()"))
    ok(tag+"no live payment buttons",pg.evaluate("!document.querySelector('[data-act=buy],[data-act=cart]')"))
    ok(tag+"no sideways scroll",pg.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    # mock catalog
    pg.goto(B+"?catalog=mock#showroom"); pg.wait_for_function("window.sceCatalog&&window.sceCatalog.length===25",timeout=15000); pg.wait_for_timeout(300)
    st=pg.evaluate("[...new Set(window.sceCatalog.map(m=>m.availability.state))].sort().join()")
    ok(tag+"all four states + notify present",st=="arriving,available_now,notify,special_order,upcoming_sourcing",st)
    pg.click("[data-g=state][data-v=upcoming_sourcing]")
    txt=pg.inner_text("#cat-grid"); ok(tag+"state filter works",pg.evaluate("[...document.querySelectorAll('#cat-grid .cst')].every(e=>e.textContent==='Upcoming sourcing opportunity')"))
    ok(tag+"unapproved price hidden on unsecured lot","$9,999" not in txt)
    pg.click("[data-g=state][data-v=all]"); pg.click("[data-g=series][data-v=professional]")
    ok(tag+"series filter",pg.evaluate("[...document.querySelectorAll('#cat-grid .ser')].every(e=>e.textContent==='Professional Series')&&document.querySelectorAll('#cat-grid .ccard').length>0"))
    pg.click("[data-g=series][data-v=all]")
    pg.goto(B+"?catalog=mock#model/M-TEST-ARRIVING"); pg.wait_for_selector("#cat-model:not([hidden]) h1")
    ok(tag+"approved arriving date shown",pg.locator(".mav").inner_text().startswith("Arriving about December 28"))
    ok(tag+"deposit button disabled",pg.evaluate("document.querySelector('.cact.off').disabled"))
    pg.goto(B+"?catalog=mock#model/M-TEST-ARR-UNAPPROVED"); pg.wait_for_function("document.querySelector('#cat-model h1')&&document.querySelector('#cat-model h1').textContent.includes('not approved')")
    ok(tag+"unapproved date never shown","December 30" not in pg.inner_text("#cat-model") and "date to be confirmed" in pg.inner_text("#cat-model"))
    pg.goto(B+"?catalog=mock#model/M-SKID-SL1050K"); pg.wait_for_function("document.querySelector('#cat-model h1')")
    t=pg.inner_text("#cat-model"); ok(tag+"SL-1050K Professional + special order 2–3 weeks","PROFESSIONAL SERIES" in t.upper() and "2–3 weeks" in t)
    ok(tag+"demo + freight buttons",pg.locator("[data-act=demo]").count()==1 and pg.locator("[data-act=freight]").count()==1)
    # interest form validation + compose
    pg.goto(B+"?catalog=mock#model/M-SKID-SSL1200"); pg.wait_for_function("document.querySelector('#cat-model h1')")
    pg.evaluate("window.open=()=>null"); pg.route("sms:*",lambda r:r.abort())
    btn=pg.locator("[data-act=interest]")
    if btn.count():
      btn.click(); pg.wait_for_selector("#cat-dlg[open]")
      ok(tag+"nonbinding wording on interest form","nonbinding" in pg.inner_text("#cat-dlg") and "no deposit" in pg.inner_text("#cat-dlg"))
      pg.evaluate("document.querySelector('#cat-dlg form').addEventListener('submit',()=>{},{once:true})")
      pg.click("#cat-dlg button[value=text]"); ok(tag+"validation blocks empty form",pg.is_visible("#cat-dlg .cerr"))
      pg.fill("#cat-dlg input[name=n]","Test Buyer"); pg.fill("#cat-dlg input[name=c]","test@example.com"); pg.fill("#cat-dlg input[name=z]","59833"); pg.check("#cat-dlg input[name=ok]")
      pg.evaluate("Object.defineProperty(window,'__nav',{value:[]});")
      try: pg.click("#cat-dlg button[value=email]",timeout=3000)
      except Exception as e: pass
      pg.wait_for_timeout(500)
      lr=pg.evaluate("window.sceLastRequest||null")
      ok(tag+"request composed with reference + model",bool(lr) and lr["ref"].startswith("R-") and lr["modelId"]=="M-SKID-SSL1200" and "Interest" in __import__('urllib.parse').parse.unquote(lr["url"]),lr)
    else: ok(tag+"SSL1200 is upcoming_sourcing in mock",False,"no interest button")
    # compare
    pg.goto(B+"?catalog=mock#showroom"); pg.wait_for_function("document.querySelectorAll('#cat-grid .ccard').length>2")
    ok(tag+"compare bar hidden with 0 selected",not pg.is_visible("#cat-cmpbar")); pg.locator("[data-cmp]").nth(0).check(); ok(tag+"compare bar hidden with 1",not pg.is_visible("#cat-cmpbar")); pg.locator("[data-cmp]").nth(1).check()
    ok(tag+"compare bar appears",pg.is_visible("#cat-cmpbar"))
    pg.click("#cat-cmpbar a"); pg.wait_for_selector(".ctab table"); ok(tag+"compare table 2 columns",pg.locator(".ctab thead th").count()==3)
    # back to shop route still works
    pg.goto(B+"#shop"); pg.wait_for_timeout(500); ok(tag+"existing #shop unaffected",pg.evaluate("!document.getElementById('shopv').hidden&&document.getElementById('catv').hidden"))
    pg.goto(B+"#item/26-042"); pg.wait_for_timeout(800); ok(tag+"existing item page unaffected",pg.evaluate("!document.getElementById('prod').hidden&&document.getElementById('catv').hidden"))
    ok(tag+"no JS errors",not errs,errs)
    c.close()
  b.close()
print(sum(R),"/",len(R)); sys.exit(0 if all(R) else 1)
