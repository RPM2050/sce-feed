/* SCE406 purchase flow (Eng 02, Rob Dec 15 12:19): one clear path on every product page.
   1 choose quantity (or the exact unit)  2 pickup in Florence or delivery to a ZIP  3 review price + freight + total
   4 pay with Square (only when Rob has approved Buy Now – PAY_ON) or send an order request that RPM finishes.
   Special-order products get a request-to-order version of the same panel.
   Every request is one record with a stable reference (O-/S-xxxxxx) saved once to the shared intake, carrying the
   totals, the units allocated, the next step for RPM and a ready customer reply DRAFT (Rob sends; nothing goes out automatically).
   Delivery (Rob Dec 15 12:48): free pickup in Florence (no Montana sales tax), SCE406 local delivery, or commercial freight.
   Rates in freight.json are internal placeholders: no dollar figure is shown to anyone until Rob approves that option's rates;
   the placeholder figure is stored on the request (internalFreightEstimate) for Rob in RPM. */
(function(){
"use strict";
const E=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const $$=n=>"$"+Math.round(n).toLocaleString("en-US");
const PREVIEW=!/(^|\.)sce406\.com$/.test(location.hostname);          // private preview / local test, never the public site
let FR=null, Z3=null, PM=null, Z5=null;
const ld=(u,cb)=>fetch(u,{cache:"no-store"}).then(r=>r.ok?r.json():null).then(cb).catch(()=>{});
ld("freight.json",d=>{FR=d;}); ld("zip3.json",d=>{Z3=d;}); ld("payments.json",d=>{PM=d;}); ld("zip5-local.json",d=>{Z5=d;});

function units(m){ const inv=(window.sceFeed&&window.sceFeed.inventory)||[];
  return (m.inStock||[]).map(id=>{ const i=inv.find(x=>x.item===id)||{}; return {id,title:i.title||("Item "+id),price:typeof i.webPrice==="number"?i.webPrice:(typeof i.price==="number"?i.price:m.price)}; })
    .filter(u=>typeof u.price==="number").sort((a,b)=>a.price-b.price||a.id.localeCompare(b.id)); }
function miles(zip,factor){ if(!FR) return null; const p=(Z5&&Z5[String(zip)])||(Z3&&Z3[String(zip).slice(0,3)]); if(!p) return null;
  const R=3958.8, r=x=>x*Math.PI/180, a=FR.origin, dl=r(p[0]-a.lat), dn=r(p[1]-a.lon);
  const h=Math.sin(dl/2)**2+Math.cos(r(a.lat))*Math.cos(r(p[0]))*Math.sin(dn/2)**2; return Math.round(2*R*Math.asin(Math.sqrt(h))*(factor||FR.roadFactor)); }
// Local delivery (Rob Dec 15): $75 + $3 per one-way road mile from Florence, ≤100 road miles, one fee per delivery.
function localFee(L,mi){ const m=Math.ceil(mi); return m<=(L.freeMiles||0)?0:L.base+L.perMile*Math.max(0,m-(L.includedMiles||0)); }
// Three options (Rob Dec 15 12:48): pickup (free, no MT sales tax) · SCE406 local delivery · commercial freight.
// Rates are internal placeholders: a dollar figure reaches the customer ONLY when that option's rates are approved.
// -> {mode, opt:"pickup"|"local"|"commercial"|"none", amount?(customer-visible), internal?(placeholder, never shown), miles?, label, ok}
function freight(m,qty,ful,zip){
  if(ful==="pickup") return {opt:"pickup",mode:"pickup",amount:0,label:(FR&&FR.pickup?FR.pickup.label:"Free pickup in Florence, Montana"),ok:true};
  const cls=FR&&FR.byCategory?FR.byCategory[m.category]:undefined;
  if(cls===null) return {opt:"none",mode:"none",label:"Pickup only for this item",ok:false};
  if(ful==="local"&&FR&&FR.local&&FR.local.pricing==="perMile") return {opt:"local",mode:"quote",label:"We measure the road miles from Florence to your address and show the delivery price before you pay"+(FR.local.freeMiles?" (free within "+FR.local.freeMiles+" road miles)":"")+".",ok:true};
  if(!/^\d{5}$/.test(zip||"")) return {opt:ful,mode:"zip",label:"Enter your 5-digit ZIP code",ok:false};
  const L=FR&&FR.local;
  if(ful==="local"&&L&&L.pricing==="perMile")   // exact road miles from the street address only – no ZIP or straight-line guesses (Rob Dec 15)
    return {opt:"local",mode:"quote",label:"Enter your address – we measure the road miles from Florence and show the delivery price before you pay"+(L.freeMiles?" (free within "+L.freeMiles+" road miles)":"")+".",ok:true};
  const mi=miles(zip), O=FR&&FR[ful==="local"?"local":"commercial"];
  if(mi==null||!O) return {opt:ful,mode:"quote",label:"We'll confirm delivery cost within 1 business day",ok:true};
  if(ful==="local"&&mi>O.maxMiles) return {opt:"local",mode:"outside",miles:mi,label:"That ZIP is outside our local delivery area (about "+O.maxMiles+" miles from Florence) – choose commercial freight.",ok:false};
  const c=cls&&O.rates&&O.rates[cls]; let amt=null;
  if(c&&mi<=(O.maxMiles||1e9)){ amt=Math.max(c.min,c.base+c.perMile*mi)*(1+(qty-1)*((O.perUnit||{})[cls]||1)); amt=Math.ceil(amt/FR.rounding)*FR.rounding; }
  if(O.approved&&amt!=null) return {opt:ful,mode:"estimate",amount:amt,miles:mi,label:(ful==="local"?"Local delivery":"Freight")+" · about "+mi+" road miles",ok:true};
  return {opt:ful,mode:"quote",internal:amt,miles:mi,label:ful==="local"?"SCE406 local delivery – we confirm the price within 1 business day":"Commercial freight – we confirm a carrier quote within 1 business day",ok:true}; }

// Add-ons (Rob Dec 15, Hub G-SCE-1215-CONFIGURED-ORDER): attachments/extras chosen on the machine page join the SAME order
// (one reference, one payment when everything is in stock and fit is known). Unknown fit → we confirm before payment.
const ADDON_FOR={"mini-skid-steers":["skid-attachments","ground-protection"],"compact-loaders":["skid-attachments","ground-protection"],
  "mini-excavators":["ex-attachments","ground-protection"],"crawler-dumpers":["ground-protection"],"carts":["cart-accessories"]};
function addons(m){ return [];   // Rob Dec 15 (Hub G-SCE-1215-CHECKOUT-SIMPLIFY): no add-ons in checkout; only verified, owner-approved extras, shown on the product page
  const cats=ADDON_FOR[m.category]; if(!cats) return [];
  return (window.sceCatalog||[]).filter(a=>a.modelId!==m.modelId&&cats.includes(a.category)&&typeof a.price==="number"&&(a.availability.state==="available_now"&&(a.inStock||[]).length||a.availability.state==="special_order"))
    .map(a=>{ const u=units(a)[0]; const known=(m.fits||[]).includes(a.modelId)||(a.fits||[]).includes(m.modelId);
      return {modelId:a.modelId,name:a.name,item:u?u.id:"",price:u?u.price:a.price,group:a.availability.state==="available_now"?"now":"separate",
        fit:a.category==="ground-protection"?"universal":known?"fits":"check"}; })
    .sort((x,y)=>(x.group>y.group)-(x.group<y.group)||x.price-y.price).slice(0,8); }
const FITTXT={universal:"Works with any machine",fits:"Fits this machine",check:"We confirm the fit before you pay"};
const S={};   // panel state per model
function mount(m,box,api){ if(!box) return;
  const so=m.availability.state==="special_order", U=units(m), same=U.length>1&&U.every(u=>u.price===U[0].price);
  if(!so&&!U.length){ box.innerHTML=""; return; }
  const st=S[m.modelId]||(S[m.modelId]={qty:1,unit:U[0]&&U[0].id,ful:"pickup",zip:"",need:"",loc:"",lift:false,acc:"",pay:"card",live:null});
  if(window.__sceOrderUnit&&U.some(u=>u.id===window.__sceOrderUnit)){ st.unit=window.__sceOrderUnit; st.qty=1; }
  const pickOnly=FR&&FR.byCategory&&FR.byCategory[m.category]===null;
  const draw=()=>{ const keep={}; box.querySelectorAll(".ocontact input,.ocontact textarea").forEach(i=>keep[i.name]=i.type==="checkbox"?i.checked:i.value); draw0();
    box.querySelectorAll(".ocontact input,.ocontact textarea").forEach(i=>{ if(i.name in keep){ if(i.type==="checkbox") i.checked=keep[i.name]; else i.value=keep[i.name]; } }); };
  const draw0=()=>{
    const sel=so?[]:(same?U.slice(0,st.qty):U.filter(u=>u.id===st.unit)), qty=so?st.qty:sel.length||1;
    const AO=so?[]:addons(m), pick=AO.filter(a=>(st.add||[]).includes(a.modelId)), now=pick.filter(a=>a.group==="now"), later=pick.filter(a=>a.group==="separate");
    const addSub=now.reduce((t,a)=>t+a.price,0), needFit=pick.some(a=>a.fit==="check");
    const unitPrice=so?m.price:(sel[0]?sel[0].price:null), mainSub=typeof unitPrice==="number"?unitPrice*qty:null, sub=mainSub==null?null:mainSub+addSub;
    let fr=freight(m,qty,st.ful,st.zip);
    if(st.ful==="commercial"&&st.live&&st.live.key===[st.zip,st.loc,st.lift,qty].join("|")){ if(st.live.ok) fr={opt:"commercial",mode:"live",amount:st.live.amount,label:"Carrier estimate"+(st.live.carrier?" · "+st.live.carrier:"")+(st.live.transitDays?" · about "+st.live.transitDays+" days in transit":"")+" – confirmed before you pay",ok:true}; else if(st.live.pending) fr=Object.assign({},fr,{label:"Getting a live carrier quote…"}); }
    if(st.ful==="local"&&st.lq&&st.lq.key===[st.zip,st.addr].join("|")){ if(st.lq.ok) fr={opt:"local",mode:"exact",amount:st.lq.amount,miles:st.lq.miles,label:"Local delivery · "+Math.ceil(st.lq.miles)+" road miles from Florence ("+(Math.ceil(st.lq.miles)<=FR.local.includedMiles?"$"+FR.local.base+" covers the first "+FR.local.includedMiles+" miles":"$"+FR.local.base+" + $"+FR.local.perMile+" × "+(Math.ceil(st.lq.miles)-FR.local.includedMiles)+" miles past "+FR.local.includedMiles)+")",ok:true};
      else if(st.lq.pending) fr=Object.assign({},fr,{label:"Checking road miles to your address…"});
      else if(st.lq.reason==="address") fr={opt:"local",mode:"quote",label:"We couldn't find that address – check it, or send the request and we'll confirm the delivery price.",ok:true};
      else if(st.lq.reason==="outside") fr={opt:"local",mode:"outside",miles:st.lq.miles,label:"Your address is "+st.lq.miles+" road miles away – beyond our 100-mile local area. Choose commercial freight and we'll quote it.",ok:false}; }
    const frAmt=typeof fr.amount==="number"?fr.amount:null;
    const total=sub!=null&&(st.ful==="pickup"||frAmt!=null)?sub+(frAmt||0):null;
    const payReady=!so&&!needFit&&!later.length&&api.PAY_ON&&(st.ful==="pickup"||(st.ful==="local"&&fr.mode==="exact"&&FR&&FR.local&&FR.local.payOnline));   // Rob Dec 15: pickup-only online payment at launch
    const opt=(v,l,sub2,dis)=>'<label class="cchk ofo'+(st.ful===v?' on':'')+'"><input type="radio" name="of-'+E(m.modelId)+'" value="'+v+'"'+(st.ful===v?' checked':'')+(dis?' disabled':'')+'> <span><b>'+l+'</b><small>'+sub2+'</small></span></label>';
    const LT=(FR&&FR.locationTypes)||[];
    const qtyCtl=so?'<div class="oq"><button type="button" data-oq="-1" aria-label="One less">−</button><output aria-live="polite">'+qty+'</output><button type="button" data-oq="1" aria-label="One more">+</button></div>'
      :same?'<div class="oq"><button type="button" data-oq="-1" aria-label="One less"'+(qty<=1?' disabled':'')+'>−</button><output aria-live="polite">'+qty+'</output><button type="button" data-oq="1" aria-label="One more"'+(qty>=U.length?' disabled':'')+'>+</button><span class="ofine">'+U.length+' available</span></div>'
      :U.length>1?'<div class="ounits">'+U.map(u=>'<label class="cchk"><input type="radio" name="ou-'+E(m.modelId)+'" value="'+E(u.id)+'"'+(u.id===st.unit?' checked':'')+'> Item '+E(u.id)+' · '+$$(u.price)+'</label>').join("")+'</div>'
      :'<p class="ofine">1 available · item '+E(U[0].id)+'</p>';
    box.innerHTML='<section class="order" aria-labelledby="oh-'+E(m.modelId)+'"><h2 id="oh-'+E(m.modelId)+'">'+(so?"Request to order":"Buy this "+(api.MACHINE.has(m.category)?"machine":"item"))+'</h2>'+
     '<ol class="osteps">'+
      (so||same||U.length>1?'<li><b>'+(so?"How many?":(same?"Quantity":"Choose the unit"))+'</b>'+qtyCtl+'</li>':'')+
      (AO.length?'<li><b>Add attachments &amp; extras <span class="ofine">(optional)</span></b><div class="oadd">'+AO.map(a=>'<label class="cchk oao'+((st.add||[]).includes(a.modelId)?' on':'')+'"><input type="checkbox" data-oadd="'+E(a.modelId)+'"'+((st.add||[]).includes(a.modelId)?' checked':'')+'> <span><b>'+E(a.name)+'</b> · '+$$(a.price)+'<small>'+E(a.group==="separate"?"Special order – ships separately, billed on its own linked invoice when it arrives":FITTXT[a.fit])+'</small></span></label>').join("")+'</div></li>':'')+
      '<li><b>Pickup or delivery</b><div class="ofl">'+
        opt("pickup","Free pickup in Florence, Montana",'<span class="notax">No sales tax</span>')+
        (pickOnly?'':opt("local","We deliver","$75 within 30 road miles of Florence, then $3 a mile up to 100."))+
        (pickOnly?'':opt("commercial","Freight","Farther away – we quote a freight carrier."))+'</div>'+
        (st.ful==="local"?'<div class="oreq oaddr2"><label>Delivery street address<input data-oaddr autocomplete="street-address" value="'+E(st.addr||"")+'" placeholder="e.g. 123 Eastside Hwy, Corvallis"></label>'+
          '<label class="ozip">ZIP<input data-ozip inputmode="numeric" autocomplete="postal-code" maxlength="5" value="'+E(st.zip)+'"></label>'+
          '<label>Driveway and access<select data-olacc><option value="">Choose…</option>'+((FR&&FR.local.accessOptions)||[]).map(t=>'<option'+(st.lacc===t?' selected':'')+'>'+E(t)+'</option>').join("")+'</select></label>'+
          '<label>Unloading<select data-olun><option value="">Choose…</option>'+((FR&&FR.local.unloadOptions)||[]).map(t=>'<option'+(st.lun===t?' selected':'')+'>'+E(t)+'</option>').join("")+'</select></label></div>':'')+
        (st.ful==="commercial"?'<label class="ozip">Delivery ZIP code<input data-ozip inputmode="numeric" autocomplete="postal-code" maxlength="5" value="'+E(st.zip)+'"></label>':'')+
        (st.ful==="commercial"?'<div class="oreq"><label>Delivery location<select data-oloc><option value="">Choose…</option>'+LT.map(t=>'<option'+(st.loc===t?' selected':'')+'>'+E(t)+'</option>').join("")+'</select></label>'+
          '<label class="cchk"><input type="checkbox" data-olift'+(st.lift?' checked':'')+'> Liftgate or unloading help needed</label>'+
          '<label>Access or timing notes <span class="ofine">(optional)</span><input data-oacc value="'+E(st.acc)+'" placeholder="e.g. gravel drive, call ahead, weekdays only"></label>'+
          (m.ship&&m.ship.weightLbs?'<p class="ofine">Shipping weight about '+E(m.ship.weightLbs)+' lb'+(m.ship.dims?' · '+E(m.ship.dims):'')+'.</p>':'<p class="ofine">We confirm shipping weight and size with the carrier.</p>')+'</div>':'')+
        (st.ful==="pickup"?'':'<p class="ofr '+E(fr.mode)+'">'+E(fr.label)+'</p>')+'</li>'+
      (so?'<li><b>When do you need it?</b><input class="oneed" data-oneed placeholder="e.g. by spring, flexible" value="'+E(st.need)+'" aria-label="When do you need it"></li>':'')+
      (so?'':(()=>{ const on=["card","ach","zelle"].filter(k=>PM&&PM[k]&&PM[k].enabled);   // only offered methods; no picker when there's one (Rob Dec 15)
        if(on.length<2){ st.pay=on[0]||"card"; return ''; }
        return '<li><b>How would you like to pay?</b><div class="ofl">'+on.map(k=>'<label class="cchk ofo'+(st.pay===k?' on':'')+'"><input type="radio" name="op-'+E(m.modelId)+'" value="'+k+'"'+(st.pay===k?' checked':'')+'> <span><b>'+E(PM[k].label)+'</b><small>'+E(PM[k].sub||"")+'</small></span></label>').join("")+'</div></li>'; })())+
      '<li><b>Review</b><table class="osum"><tbody>'+
        '<tr><th scope="row">'+E(m.name)+' × '+qty+'</th><td>'+(mainSub!=null?$$(mainSub):"Quoted")+'</td></tr>'+
        now.map(a=>'<tr class="oline"><th scope="row">+ '+E(a.name)+(a.fit==="check"?' <span class="ofine">(fit confirmed before payment)</span>':'')+'</th><td>'+$$(a.price)+'</td></tr>').join("")+
        '<tr><th scope="row">'+(st.ful==="pickup"?"Pickup":st.ful==="local"?"Local delivery":"Freight")+'</th><td>'+(st.ful==="pickup"?"Free":frAmt!=null?$$(frAmt):"Quoted")+'</td></tr>'+
        (st.ful==="pickup"?'<tr><th scope="row">Sales tax</th><td>$0</td></tr>':'')+
        '<tr class="otot"><th scope="row">Total'+(later.length?' today':'')+'</th><td>'+(total!=null?$$(total):(sub!=null?$$(sub)+" + delivery":"Quoted"))+'</td></tr></tbody></table>'+
        (later.length?'<p class="ofine olater">Billed separately when it arrives (same order, linked invoice): '+later.map(a=>E(a.name)+' '+$$(a.price)).join(", ")+'. Nothing is charged for it today.</p>':'')+
        (needFit?'<p class="ofine">We check that the attachment fits your machine before sending the payment link – no surprises.</p>':'')+

        (so?'<p class="ofine">Special order price'+(m.availability.leadText?' · estimated lead time '+E(m.availability.leadText):'')+'. We confirm availability, final price and lead time with the supplier, then send you a written quote. Nothing is charged until you approve it.</p>':'')+'</li>'+
     '</ol>'+
     '<div class="ocontact"><label>Your name<input name="on" autocomplete="name"></label><label>Phone or email<input name="oc" autocomplete="email"></label><label class="cchk"><input type="checkbox" name="ook"> You may contact me about this order.</label></div>'+
     '<p class="cerr" role="alert" hidden></p>'+
     '<div class="cfbtn">'+(payReady?'<button type="button" class="cact prim" data-ogo="pay">Continue to secure payment</button>':'<button type="button" class="cact prim" data-ogo="req">'+(so?"Send order request":"Request this order")+'</button>')+'</div>'+
     (so||!payReady?'':'<p class="ofine">Card, Apple Pay or Google Pay through Square.</p>')+
     '<p class="ofine onext">'+E(nextText(so,st.ful,fr,api.PAY_ON))+'</p></section>';
    st._calc={qty,sel,unitPrice,sub,mainSub,now,later,needFit,fr,frAmt,total};
    const lkey=[st.zip,st.addr].join("|");
    if(api.CHECKOUT&&st.ful==="local"&&/^\d{5}$/.test(st.zip)&&(st.addr||"").trim().length>5&&(!st.lq||st.lq.key!==lkey)){ st.lq={key:lkey,pending:true};
      fetch(api.CHECKOUT+"/local",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({items:sel.map(u=>u.id),zip:st.zip,address:st.addr})})
       .then(r=>r.json()).catch(()=>({ok:false})).then(q=>{ if(st.lq&&st.lq.key===lkey){ st.lq=Object.assign({key:lkey},q); draw(); } }); }
    const key=[st.zip,st.loc,st.lift,qty].join("|");
    if(api.CHECKOUT&&st.ful==="commercial"&&/^\d{5}$/.test(st.zip)&&st.loc&&(!st.live||st.live.key!==key)){ st.live={key,pending:true};
      fetch(api.CHECKOUT+"/freight",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({items:sel.map(u=>u.id),zip:st.zip,locationType:st.loc,liftgate:st.lift,category:m.category})})
       .then(r=>r.json()).catch(()=>({ok:false})).then(q=>{ if(st.live&&st.live.key===key){ st.live=Object.assign({key},q); const a=document.activeElement&&document.activeElement.dataset; draw(); } }); }
  };
  draw();
  box.onclick=ev=>{ const b=ev.target.closest("[data-oq],[data-ogo]"); if(!b) return;
    if(b.dataset.oq){ const n=st.qty+Number(b.dataset.oq); st.qty=Math.max(1,so?Math.min(n,20):Math.min(n,U.length)); draw(); box.querySelector("[data-oq='"+b.dataset.oq+"']").focus(); return; }
    submit(m,box,st,so,b.dataset.ogo,api,draw); };
  box.onchange=ev=>{ const t=ev.target;
    if(t.name==="of-"+m.modelId){ st.ful=t.value; draw(); const z=box.querySelector("[data-ozip]"); (z||box.querySelector("input[name='of-"+m.modelId+"']:checked")).focus(); }
    else if(t.name==="op-"+m.modelId){ st.pay=t.value; draw(); box.querySelector("input[name='op-"+m.modelId+"'][value='"+t.value+"']").focus(); }
    else if(t.name==="ou-"+m.modelId){ st.unit=t.value; draw(); box.querySelector("input[value='"+t.value+"']").focus(); }
    else if(t.dataset&&t.dataset.oneed!=null) st.need=t.value;
    else if(t.dataset&&t.dataset.oloc!=null){ st.loc=t.value; draw(); box.querySelector("[data-oloc]").focus(); }
    else if(t.dataset&&t.dataset.olift!=null){ st.lift=t.checked; draw(); box.querySelector("[data-olift]").focus(); }
    else if(t.dataset&&t.dataset.oadd!=null){ const id=t.dataset.oadd; st.add=(st.add||[]).filter(x=>x!==id); if(t.checked) st.add.push(id); draw(); box.querySelector("[data-oadd='"+id+"']").focus(); }
    else if(t.dataset&&t.dataset.oacc!=null) st.acc=t.value;
    else if(t.dataset&&t.dataset.oaddr!=null){ st.addr=t.value.slice(0,160); draw(); }
    else if(t.dataset&&t.dataset.olacc!=null){ st.lacc=t.value; draw(); box.querySelector("[data-olacc]").focus(); }
    else if(t.dataset&&t.dataset.olun!=null){ st.lun=t.value; draw(); box.querySelector("[data-olun]").focus(); } };
  box.oninput=ev=>{ const t=ev.target; if(t.dataset&&t.dataset.ozip!=null){ st.zip=t.value.replace(/\D/g,"").slice(0,5); if(st.zip.length===5||st.zip.length===0){ draw(); const z=box.querySelector("[data-ozip]"); z.focus(); z.setSelectionRange(z.value.length,z.value.length); } } };
  if(window.__sceOrderFocus){ window.__sceOrderFocus=false; setTimeout(()=>{ box.scrollIntoView({block:"start"}); const h=box.querySelector("h2"); if(h){ h.tabIndex=-1; h.focus(); } },50); }
  window.__sceOrderUnit=null; }

function nextText(so,ful,fr,pay){
  if(so) return "What happens next: we confirm supplier availability, price and lead time and send a written quote. You approve it before anything is ordered or charged.";
  if(pay&&(ful==="pickup"||fr.mode==="exact")) return "Payment is handled securely by Square. After payment we confirm pickup or delivery with you.";
  if(ful==="local"&&fr&&(fr.mode==="estimate"||fr.mode==="exact")) return "What happens next: we check the road miles to your address, confirm the delivery day and send you one secure Square payment link for equipment and delivery. Nothing is charged until you pay that link.";
  if(ful==="local") return "What happens next: we confirm the delivery price and day within 1 business day and send you one secure Square payment link for equipment and delivery. Nothing is charged until you pay that link.";
  if(ful==="commercial") return "What happens next: we get a carrier quote for your ZIP and delivery needs within 1 business day and send you one secure Square payment link for equipment and freight. Nothing is charged until you pay that link.";
  return "What happens next: we confirm it's ready and send you a secure Square payment link (card, Apple Pay or Google Pay), then set your pickup time in Florence. Nothing is charged until you pay that link."; }

function draftReply(so,rec,first){
  const hi="Hi "+(first||"there")+", thanks for your "+(so?"special order request":"order")+" "+rec.requestId+" – "+rec.quantity+" × "+rec.productName+". ";
  const sig=" – Rob, Sweeney Creek Equipment, 406-646-6225";
  if(so) return hi+"I'm confirming availability, final price and lead time with the supplier and will send you a written quote. Nothing is charged until you approve it."+sig;
  if(rec.deliveryType!=="pickup"&&!/estimate$/.test(rec.freightMode)) return hi+(rec.deliveryType==="local"?"Local delivery to "+rec.zip+": I'll confirm the delivery price and day":"Freight to "+rec.zip+": I'm getting a carrier quote")+" and then send one secure Square payment link for "+(rec.subtotal!==""?"$"+rec.subtotal+" plus delivery":"the equipment plus delivery")+"."+sig;
  const how=rec.paymentMethod==="ach"?" (you can pay by bank transfer on that page)":rec.paymentMethod==="zelle"?" – or pay by Zelle using the details below":"";
  if(rec.deliveryType!=="pickup") return hi+"Total with delivery to "+rec.zip+" is $"+rec.total+". Here is your secure Square payment link"+how+": [link]. Once paid I'll schedule delivery with you."+sig;
  return hi+"Total is $"+rec.total+" – no sales tax in Montana. Here is your secure Square payment link"+how+": [link]. Once paid, reply with a day and time to pick up in Florence."+sig; }

async function submit(m,box,st,so,how,api,draw){
  const v=n=>((box.querySelector("[name="+n+"]")||{}).value||"").trim(), ok=(box.querySelector("[name=ook]")||{}).checked, er=box.querySelector(".cerr"), c=st._calc;
  const fail=t=>{ er.textContent=t; er.hidden=false; er.focus&&er.focus(); };
  if(st.ful!=="pickup"&&!/^\d{5}$/.test(st.zip)) return fail("Please enter your 5-digit ZIP code for delivery.");
  if(st.ful==="local"&&c.fr.mode==="outside") return fail("That ZIP is outside our local delivery area – please choose commercial freight.");
  if(st.ful==="local"&&!so&&((st.addr||"").trim().length<6||!st.lacc||!st.lun)) return fail("Please add your street address, driveway access and how it will be unloaded so we can plan the delivery.");
  if(st.ful==="commercial"&&!st.loc) return fail("Please choose the delivery location type so the carrier can quote it.");
  if(!v("on")||!v("oc")||!ok) return fail("Please add your name, a phone or email and tick the contact box.");
  er.hidden=true;
  const ref=st.ref||(st.ref=(so?"S-":"O-")+(window.SCE_TEST_SITE?"TEST":"")+Date.now().toString(36).toUpperCase().slice(-6));
  const frMode=st.ful==="pickup"?"pickup":c.fr.mode;
  const rec={requestId:ref,receivedAt:new Date().toISOString(),env:PREVIEW?"preview-test":"live",kind:so?"Special order request":"Order request",
    catalogId:m.modelId,productName:m.name,availabilityState:m.availability.state,rpmItemIds:c.sel.map(u=>u.id).concat(c.now.map(a=>a.item)).filter(Boolean).join(" "),
    customerName:v("on"),customerContact:v("oc"),zip:st.ful!=="pickup"?st.zip:"",notes:so&&st.need?"Needed: "+st.need:"",consent:"yes",source:"SCE406 order flow"+(PREVIEW?" (preview)":""),
    fulfillment:st.ful==="pickup"?"Pickup in Florence, MT":st.ful==="local"?"SCE406 local delivery":"Commercial freight",
    quantity:c.qty,unitPrice:c.unitPrice==null?"":c.unitPrice,subtotal:c.sub==null?"":c.sub,freightMode:st.ful==="pickup"?"pickup":(c.fr.mode==="estimate"||c.fr.mode==="exact"||c.fr.mode==="live"?st.ful+"-"+c.fr.mode:st.ful+"-quote"),freightEstimate:c.frAmt==null?"":c.frAmt,total:c.total==null?"":c.total,
    status:"new",
    nextStep:so?"Confirm supplier availability, price and lead time; send written quote":st.ful==="commercial"?"Get carrier quote to "+st.zip+" ("+st.loc+(st.lift?", liftgate":"")+"), then send one Square link (equipment + freight)":(st.ful==="local"&&frMode!=="estimate")?"Set local delivery price/day to "+st.zip+", then send one Square link":"Send Square payment link; set pickup/delivery time",
    deliveryType:st.ful,deliveryNeeds:st.ful==="commercial"?[st.loc,st.lift?"liftgate/unloading help":"",st.acc].filter(Boolean).join(" | "):st.ful==="local"?[st.addr,st.lacc,st.lun].filter(Boolean).join(" | "):"",
    internalFreightEstimate:c.fr.internal==null?"":c.fr.internal,internalMiles:c.fr.miles==null?"":c.fr.miles,
    paymentMethod:so?"":st.pay,
    lines:JSON.stringify([].concat(c.sel.map(u=>({role:"main",modelId:m.modelId,item:u.id,price:u.price,qty:1,group:"this order"})),
      c.now.map(a=>({role:"addon",modelId:a.modelId,item:a.item,price:a.price,qty:1,fit:a.fit,group:"this order"})),
      c.later.map(a=>({role:"addon",modelId:a.modelId,item:"",price:a.price,qty:1,fit:a.fit,group:"linked invoice – ships separately"}))))};
  if(c.needFit) rec.nextStep="Confirm attachment fit ("+c.now.concat(c.later).filter(a=>a.fit==="check").map(a=>a.name).join(", ")+"); then "+rec.nextStep;
  if(c.later.length) rec.nextStep+="; create linked invoice for "+c.later.map(a=>a.name).join(", ")+" when it arrives";
  rec.replyDraft=draftReply(so,rec,v("on").split(/\s+/)[0]);
  const btn=box.querySelector("[data-ogo]"); btn.disabled=true; btn.textContent="Saving…";
  if(how==="pay"&&api.PAY_ON&&api.CHECKOUT){   // Buy Now (only after Rob's approval): server re-checks stock, price and freight before Square
    try{ const r=await fetch(api.CHECKOUT+"/checkout",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({ref,items:rec.rpmItemIds.split(" "),fulfillment:st.ful,zip:st.zip,address:st.ful==="local"?st.addr:undefined})});
      const j=await r.json(); if(j&&j.url){ try{ rec.viaCheckout=true; await api.save(rec); }catch(e){} location.href=j.url; return; }
      const why={sold:"Sorry – that one just sold.",reserved:"Someone is checking out with that unit right now – please try again in an hour or send an order request.",pending_payment:"That unit has a payment clearing – please send an order request.",freight_quote_required:"We need to quote delivery to that address – please send an order request.",addon_not_verified:"Those items can't be bought together online – please send an order request."}[j&&j.reason];
      btn.disabled=false; btn.textContent="Continue to secure payment"; return fail(why||"Online payment isn't available for this right now – please send an order request instead."); }catch(e){}
    btn.disabled=false; btn.textContent="Continue to secure payment"; return fail("Online payment isn't available for this right now – please send an order request instead.");
  }
  const res=await api.save(rec);
  const body=rec.kind+" "+ref+"\n"+rec.quantity+" × "+rec.productName+(c.now.length?" + "+c.now.map(a=>a.name).join(" + "):"")+(rec.rpmItemIds?" (items "+rec.rpmItemIds+")":"")+"\n"+rec.fulfillment+(rec.zip?" to "+rec.zip:"")+(rec.deliveryNeeds?" ("+rec.deliveryNeeds+")":"")+"\nTotal: "+(rec.total!==""?"$"+rec.total:(rec.subtotal!==""?"$"+rec.subtotal+" + freight":"quote"))+(rec.notes?"\n"+rec.notes:"")+"\nName: "+rec.customerName+"\nContact: "+rec.customerContact;
  window.sceLastOrder={ref,rec,saved:res.ok};
  if(res.ok){ st.ref=null; st.add=[]; st.lq=null; st.live=null; }   // next visit starts a NEW order (same ref only guards double-taps of this one)
  box.innerHTML='<section class="order done" tabindex="-1"><h2>'+(res.ok?(PREVIEW&&!res.wOk?"Test order request saved":"Order request received"):"One more tap")+'</h2><p>Reference <b>'+E(ref)+'</b> · '+E(rec.quantity+" × "+rec.productName+(c.now.length?" + "+c.now.map(a=>a.name).join(" + "):""))+'</p>'+
    '<table class="osum"><tbody><tr><th scope="row">Equipment</th><td>'+(rec.subtotal!==""?$$(rec.subtotal):"Quoted")+'</td></tr><tr><th scope="row">'+E(rec.fulfillment)+'</th><td>'+(rec.deliveryType==="pickup"?"Free · no sales tax":rec.freightEstimate!==""?$$(rec.freightEstimate):"To be quoted")+'</td></tr><tr class="otot"><th scope="row">Total</th><td>'+(rec.total!==""?$$(rec.total):"After freight quote")+'</td></tr></tbody></table>'+
    '<p>'+E(nextText(so,st.ful,c.fr,false))+'</p>'+
    (res.ok?(PREVIEW&&!res.wOk?'<p class="ofine">Preview test: saved for RPM'+(res.sheetOk?" (test sheet)":" (preview record)")+'. Nothing was sent to anyone and nothing was charged.</p>':'')
      :'<p>Tap to send it to us:</p><div class="cfbtn"><a class="cact prim" target="_blank" rel="noopener" href="'+E("sms:"+api.CT.text+"?&body="+encodeURIComponent(body))+'">Send by text</a><a class="cact" target="_blank" rel="noopener" href="'+E("mailto:"+api.CT.email+"?subject="+encodeURIComponent(rec.kind+" "+ref)+"&body="+encodeURIComponent(body))+'">Send by email</a></div>'+(res.codes&&res.codes.length?'<p class="ofine">Code: '+E(res.codes.join(", "))+'</p>':''))+'</section>';
  box.querySelector("section").focus(); }

window.SCEOrder={mount,freight,units,miles,_ready:()=>!!(FR&&Z3)};
})();
