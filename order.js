/* SCE406 purchase flow (Eng 02, Rob Dec 15 12:19): one clear path on every product page.
   1 choose quantity (or the exact unit)  2 pickup in Florence or delivery to a ZIP  3 review price + freight + total
   4 pay with Square (only when Rob has approved Buy Now – PAY_ON) or send an order request that RPM finishes.
   Special-order products get a request-to-order version of the same panel.
   Every request is one record with a stable reference (O-/S-xxxxxx) saved once to the shared intake, carrying the
   totals, the units allocated, the next step for RPM and a ready customer reply DRAFT (Rob sends; nothing goes out automatically).
   Freight: estimate only from freight.json rules; until Rob approves the rates the public site shows
   "confirmed freight quote within 1 business day" and the private preview shows the draft math labeled DRAFT. */
(function(){
"use strict";
const E=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const $$=n=>"$"+Math.round(n).toLocaleString("en-US");
const PREVIEW=!/(^|\.)sce406\.com$/.test(location.hostname);          // private preview / local test, never the public site
let FR=null, Z3=null;
const ld=(u,cb)=>fetch(u,{cache:"no-store"}).then(r=>r.ok?r.json():null).then(cb).catch(()=>{});
ld("freight.json",d=>{FR=d;}); ld("zip3.json",d=>{Z3=d;});

function units(m){ const inv=(window.sceFeed&&window.sceFeed.inventory)||[];
  return (m.inStock||[]).map(id=>{ const i=inv.find(x=>x.item===id)||{}; return {id,title:i.title||("Item "+id),price:typeof i.webPrice==="number"?i.webPrice:(typeof i.price==="number"?i.price:m.price)}; })
    .filter(u=>typeof u.price==="number").sort((a,b)=>a.price-b.price||a.id.localeCompare(b.id)); }
function miles(zip){ if(!FR||!Z3) return null; const p=Z3[String(zip).slice(0,3)]; if(!p) return null;
  const R=3958.8, r=x=>x*Math.PI/180, a=FR.origin, dl=r(p[0]-a.lat), dn=r(p[1]-a.lon);
  const h=Math.sin(dl/2)**2+Math.cos(r(a.lat))*Math.cos(r(p[0]))*Math.sin(dn/2)**2; return Math.round(2*R*Math.asin(Math.sqrt(h))*FR.roadFactor); }
// -> {mode:"pickup"|"none"|"estimate"|"draft"|"quote", amount?, miles?, label}
function freight(m,qty,ful,zip){
  if(ful==="pickup") return {mode:"pickup",amount:0,label:"Pickup in Florence, MT – no charge"};
  const cls=FR&&FR.byCategory?FR.byCategory[m.category]:undefined;
  if(cls===null) return {mode:"none",label:"Pickup only for this item"};
  if(!/^\d{5}$/.test(zip||"")) return {mode:"quote",label:"Enter your ZIP code"};
  const mi=miles(zip), c=cls&&FR.classes[cls];
  if(mi==null||!c||mi>FR.maxMiles) return {mode:"quote",miles:mi,label:"Confirmed freight quote within 1 business day"};
  let amt=Math.max(c.min,c.base+c.perMile*mi)*(1+(qty-1)*(FR.perUnit[cls]||1)); amt=Math.ceil(amt/FR.rounding)*FR.rounding;
  if(FR.approved) return {mode:"estimate",amount:amt,miles:mi,label:"Freight estimate · about "+mi+" road miles"};
  if(PREVIEW) return {mode:"draft",amount:amt,miles:mi,label:"DRAFT freight estimate (preview only – rates not approved) · about "+mi+" road miles"};
  return {mode:"quote",miles:mi,label:"Confirmed freight quote within 1 business day"}; }

const S={};   // panel state per model
function mount(m,box,api){ if(!box) return;
  const so=m.availability.state==="special_order", U=units(m), same=U.length>1&&U.every(u=>u.price===U[0].price);
  if(!so&&!U.length){ box.innerHTML=""; return; }
  const st=S[m.modelId]||(S[m.modelId]={qty:1,unit:U[0]&&U[0].id,ful:"pickup",zip:"",need:""});
  if(window.__sceOrderUnit&&U.some(u=>u.id===window.__sceOrderUnit)){ st.unit=window.__sceOrderUnit; st.qty=1; }
  const pickOnly=FR&&FR.byCategory&&FR.byCategory[m.category]===null;
  const draw=()=>{
    const sel=so?[]:(same?U.slice(0,st.qty):U.filter(u=>u.id===st.unit)), qty=so?st.qty:sel.length||1;
    const unitPrice=so?m.price:(sel[0]?sel[0].price:null), sub=typeof unitPrice==="number"?unitPrice*qty:null;
    const fr=freight(m,qty,st.ful,st.zip), frAmt=typeof fr.amount==="number"?fr.amount:null;
    const total=sub!=null&&(st.ful==="pickup"||frAmt!=null)?sub+(frAmt||0):null;
    const payReady=!so&&api.PAY_ON&&(st.ful==="pickup"||fr.mode==="estimate");
    const qtyCtl=so?'<div class="oq"><button type="button" data-oq="-1" aria-label="One less">−</button><output aria-live="polite">'+qty+'</output><button type="button" data-oq="1" aria-label="One more">+</button></div>'
      :same?'<div class="oq"><button type="button" data-oq="-1" aria-label="One less"'+(qty<=1?' disabled':'')+'>−</button><output aria-live="polite">'+qty+'</output><button type="button" data-oq="1" aria-label="One more"'+(qty>=U.length?' disabled':'')+'>+</button><span class="ofine">'+U.length+' available</span></div>'
      :U.length>1?'<div class="ounits">'+U.map(u=>'<label class="cchk"><input type="radio" name="ou-'+E(m.modelId)+'" value="'+E(u.id)+'"'+(u.id===st.unit?' checked':'')+'> Item '+E(u.id)+' · '+$$(u.price)+'</label>').join("")+'</div>'
      :'<p class="ofine">1 available · item '+E(U[0].id)+'</p>';
    box.innerHTML='<section class="order" aria-labelledby="oh-'+E(m.modelId)+'"><h2 id="oh-'+E(m.modelId)+'">'+(so?"Request to order":"Buy this "+(api.MACHINE.has(m.category)?"machine":"item"))+'</h2>'+
     '<ol class="osteps">'+
      '<li><b>'+(so?"How many?":(same?"Quantity":"Choose the unit"))+'</b>'+qtyCtl+'</li>'+
      '<li><b>Pickup or delivery</b><div class="ofl"><label class="cchk"><input type="radio" name="of-'+E(m.modelId)+'" value="pickup"'+(st.ful==="pickup"?' checked':'')+'> Pick up in Florence, Montana</label>'+
        (pickOnly?'':'<label class="cchk"><input type="radio" name="of-'+E(m.modelId)+'" value="delivery"'+(st.ful==="delivery"?' checked':'')+'> Deliver to my ZIP code</label>')+'</div>'+
        (st.ful==="delivery"?'<label class="ozip">ZIP code<input data-ozip inputmode="numeric" autocomplete="postal-code" maxlength="5" value="'+E(st.zip)+'"></label>':'')+
        '<p class="ofr '+E(fr.mode)+'">'+E(fr.label)+'</p></li>'+
      (so?'<li><b>When do you need it?</b><input class="oneed" data-oneed placeholder="e.g. by spring, flexible" value="'+E(st.need)+'" aria-label="When do you need it"></li>':'')+
      '<li><b>Review</b><table class="osum"><tbody>'+
        '<tr><th scope="row">'+E(m.name)+' × '+qty+'</th><td>'+(sub!=null?$$(sub):"Quoted")+'</td></tr>'+
        '<tr><th scope="row">Freight</th><td>'+(st.ful==="pickup"?"$0 (pickup)":frAmt!=null?$$(frAmt)+(fr.mode==="draft"?' <span class="odraft">DRAFT</span>':''):"To be quoted")+'</td></tr>'+
        '<tr class="otot"><th scope="row">Total</th><td>'+(total!=null?$$(total)+(fr.mode==="draft"?' <span class="odraft">DRAFT</span>':''):(sub!=null?$$(sub)+" + freight":"Quoted"))+'</td></tr></tbody></table>'+
        (so?'<p class="ofine">Special order price'+(m.availability.leadText?' · estimated lead time '+E(m.availability.leadText):'')+'. We confirm availability, final price and lead time with the supplier, then send you a written quote. Nothing is charged until you approve it.</p>':'')+'</li>'+
     '</ol>'+
     '<div class="ocontact"><label>Your name<input name="on" autocomplete="name"></label><label>Phone or email<input name="oc" autocomplete="email"></label><label class="cchk"><input type="checkbox" name="ook"> You may contact me about this order.</label></div>'+
     '<p class="cerr" role="alert" hidden></p>'+
     '<div class="cfbtn">'+(payReady?'<button type="button" class="cact prim" data-ogo="pay">Continue to secure payment</button>':'<button type="button" class="cact prim" data-ogo="req">'+(so?"Send order request":"Send order request")+'</button>')+'</div>'+
     '<p class="ofine onext">'+E(nextText(so,st.ful,fr,api.PAY_ON))+'</p></section>';
    st._calc={qty,sel,unitPrice,sub,fr,frAmt,total};
  };
  draw();
  box.onclick=ev=>{ const b=ev.target.closest("[data-oq],[data-ogo]"); if(!b) return;
    if(b.dataset.oq){ const n=st.qty+Number(b.dataset.oq); st.qty=Math.max(1,so?Math.min(n,20):Math.min(n,U.length)); draw(); box.querySelector("[data-oq='"+b.dataset.oq+"']").focus(); return; }
    submit(m,box,st,so,b.dataset.ogo,api,draw); };
  box.onchange=ev=>{ const t=ev.target;
    if(t.name==="of-"+m.modelId){ st.ful=t.value; draw(); const z=box.querySelector("[data-ozip]"); (z||box.querySelector("input[name='of-"+m.modelId+"']:checked")).focus(); }
    else if(t.name==="ou-"+m.modelId){ st.unit=t.value; draw(); box.querySelector("input[value='"+t.value+"']").focus(); }
    else if(t.dataset&&t.dataset.oneed!=null) st.need=t.value; };
  box.oninput=ev=>{ const t=ev.target; if(t.dataset&&t.dataset.ozip!=null){ st.zip=t.value.replace(/\D/g,"").slice(0,5); if(st.zip.length===5||st.zip.length===0){ draw(); const z=box.querySelector("[data-ozip]"); z.focus(); z.setSelectionRange(z.value.length,z.value.length); } } };
  if(window.__sceOrderFocus){ window.__sceOrderFocus=false; setTimeout(()=>{ box.scrollIntoView({block:"start"}); const h=box.querySelector("h2"); if(h){ h.tabIndex=-1; h.focus(); } },50); }
  window.__sceOrderUnit=null; }

function nextText(so,ful,fr,pay){
  if(so) return "What happens next: we confirm supplier availability, price and lead time and send a written quote. You approve it before anything is ordered or charged.";
  if(pay&&(ful==="pickup"||fr.mode==="estimate")) return "Payment is handled securely by Square. After payment we confirm pickup or delivery with you.";
  if(ful==="delivery") return "What happens next: we confirm the freight cost to your ZIP within 1 business day and send you one secure Square payment link for equipment and freight. Nothing is charged until you pay that link.";
  return "What happens next: we confirm it's ready and send you a secure Square payment link, then set your pickup time in Florence. Nothing is charged until you pay that link."; }

function draftReply(so,rec,first){
  const hi="Hi "+(first||"there")+", thanks for your "+(so?"special order request":"order")+" "+rec.requestId+" – "+rec.quantity+" × "+rec.productName+". ";
  const sig=" – Rob, Sweeney Creek Equipment, 406-646-6225";
  if(so) return hi+"I'm confirming availability, final price and lead time with the supplier and will send you a written quote. Nothing is charged until you approve it."+sig;
  if(rec.fulfillment==="Delivery"&&rec.freightMode!=="estimate") return hi+"Freight to "+rec.zip+": I'm getting the freight cost now and will send one secure Square payment link for "+(rec.subtotal?"$"+rec.subtotal+" plus freight":"the equipment plus freight")+" shortly."+sig;
  if(rec.fulfillment==="Delivery") return hi+"Total with freight to "+rec.zip+" is $"+rec.total+". Here is your secure Square payment link: [link]. Once paid I'll schedule delivery with you."+sig;
  return hi+"Total is $"+rec.total+". Here is your secure Square payment link: [link]. Once paid, reply with a day and time to pick up in Florence."+sig; }

async function submit(m,box,st,so,how,api,draw){
  const v=n=>((box.querySelector("[name="+n+"]")||{}).value||"").trim(), ok=(box.querySelector("[name=ook]")||{}).checked, er=box.querySelector(".cerr"), c=st._calc;
  const fail=t=>{ er.textContent=t; er.hidden=false; er.focus&&er.focus(); };
  if(st.ful==="delivery"&&!/^\d{5}$/.test(st.zip)) return fail("Please enter your 5-digit ZIP code for delivery.");
  if(!v("on")||!v("oc")||!ok) return fail("Please add your name, a phone or email and tick the contact box.");
  er.hidden=true;
  const ref=st.ref||(st.ref=(so?"S-":"O-")+Date.now().toString(36).toUpperCase().slice(-6));
  const frMode=st.ful==="pickup"?"pickup":c.fr.mode;
  const rec={requestId:ref,receivedAt:new Date().toISOString(),env:PREVIEW?"preview-test":"live",kind:so?"Special order request":"Order request",
    catalogId:m.modelId,productName:m.name,availabilityState:m.availability.state,rpmItemIds:c.sel.map(u=>u.id).join(" "),
    customerName:v("on"),customerContact:v("oc"),zip:st.ful==="delivery"?st.zip:"",notes:so&&st.need?"Needed: "+st.need:"",consent:"yes",source:"SCE406 order flow"+(PREVIEW?" (preview)":""),
    fulfillment:st.ful==="pickup"?"Pickup in Florence, MT":"Delivery",
    quantity:c.qty,unitPrice:c.unitPrice==null?"":c.unitPrice,subtotal:c.sub==null?"":c.sub,freightMode:frMode,freightEstimate:c.frAmt==null?"":c.frAmt,total:c.total==null?"":c.total,
    status:"new",
    nextStep:so?"Confirm supplier availability, price and lead time; send written quote":(st.ful==="delivery"&&frMode!=="estimate")?"Get freight cost to "+st.zip+", then send one Square link (equipment + freight)":"Send Square payment link; set pickup/delivery time"};
  rec.replyDraft=draftReply(so,rec,v("on").split(/\s+/)[0]);
  const btn=box.querySelector("[data-ogo]"); btn.disabled=true; btn.textContent="Saving…";
  if(how==="pay"&&api.PAY_ON&&api.CHECKOUT){   // Buy Now (only after Rob's approval): server re-checks stock, price and freight before Square
    try{ const r=await fetch(api.CHECKOUT+"/checkout",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({ref,items:rec.rpmItemIds.split(" "),fulfillment:st.ful,zip:st.zip})});
      const j=await r.json(); if(j&&j.url){ await api.save(rec); location.href=j.url; return; } }catch(e){}
    btn.disabled=false; btn.textContent="Continue to secure payment"; return fail("Online payment isn't available for this right now – please send an order request instead.");
  }
  const res=await api.save(rec);
  const body=rec.kind+" "+ref+"\n"+rec.quantity+" × "+rec.productName+(rec.rpmItemIds?" (items "+rec.rpmItemIds+")":"")+"\n"+rec.fulfillment+(rec.zip?" to "+rec.zip:"")+"\nTotal: "+(rec.total!==""?"$"+rec.total+(frMode==="draft"?" (draft freight)":""):(rec.subtotal!==""?"$"+rec.subtotal+" + freight":"quote"))+(rec.notes?"\n"+rec.notes:"")+"\nName: "+rec.customerName+"\nContact: "+rec.customerContact;
  window.sceLastOrder={ref,rec,saved:res.ok};
  box.innerHTML='<section class="order done" tabindex="-1"><h2>'+(res.ok?(PREVIEW?"Test order request saved":"Order request received"):"One more tap")+'</h2><p>Reference <b>'+E(ref)+'</b> · '+E(rec.quantity+" × "+rec.productName)+'</p>'+
    '<table class="osum"><tbody><tr><th scope="row">Equipment</th><td>'+(rec.subtotal!==""?$$(rec.subtotal):"Quoted")+'</td></tr><tr><th scope="row">Freight</th><td>'+(rec.fulfillment!=="Delivery"?"$0 (pickup)":rec.freightEstimate!==""?$$(rec.freightEstimate)+(frMode==="draft"?' <span class="odraft">DRAFT</span>':''):"To be quoted")+'</td></tr><tr class="otot"><th scope="row">Total</th><td>'+(rec.total!==""?$$(rec.total):"After freight quote")+'</td></tr></tbody></table>'+
    '<p>'+E(nextText(so,st.ful,c.fr,false))+'</p>'+
    (res.ok?(PREVIEW?'<p class="ofine">Preview test: saved for RPM'+(res.sheetOk?" (test sheet)":" (preview record)")+'. Nothing was sent to anyone and nothing was charged.</p>':'')
      :'<p>Tap to send it to us:</p><div class="cfbtn"><a class="cact prim" target="_blank" rel="noopener" href="'+E("sms:"+api.CT.text+"?&body="+encodeURIComponent(body))+'">Send by text</a><a class="cact" target="_blank" rel="noopener" href="'+E("mailto:"+api.CT.email+"?subject="+encodeURIComponent(rec.kind+" "+ref)+"&body="+encodeURIComponent(body))+'">Send by email</a></div>'+(res.codes&&res.codes.length?'<p class="ofine">Code: '+E(res.codes.join(", "))+'</p>':''))+'</section>';
  box.querySelector("section").focus(); }

window.SCEOrder={mount,freight,units,miles,_ready:()=>!!(FR&&Z3)};
})();
