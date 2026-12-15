/* SCE406 Showroom (Eng 02, preview) – catalog layer for the 50-product dealership.
   Reads feed.catalog when RPM sends it; until then derives models from feed.inventory + feed.sourcing.
   Four owner-defined availability states (Rob, Dec 14 17:06):
     available_now     – confirmed physical inventory
     arriving          – secured (won lot / confirmed supplier order); date shown only if ownerApproved
     special_order     – verified supplier availability + estimated lead time
     upcoming_sourcing – seen at an upcoming auction, NOT secured: interest only, no deposit, no date promise
   plus 'notify' when nothing is current. Requests are nonbinding and sent by the customer (text/email).
   Paid reservations / pre-orders / Buy Now stay OFF until Rob approves live payments. */
(function(){
"use strict";
const $=id=>document.getElementById(id);
const E=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const $$=n=>"$"+Math.round(n).toLocaleString("en-US");
const CT=(typeof CONTACT!=="undefined"&&CONTACT)||{phone:"406-646-6225",text:"+14066466225",email:"sales@sce406.com"};
const PAY_ON=false;   // live payments: Rob's approval required (Dec 10 rule). Never switch on here.

const CATS=[
 ["mini-skid-steers","Mini skid steers"],["mini-excavators","Mini excavators"],["compact-loaders","Compact loaders"],
 ["crawler-dumpers","Crawler dumpers"],["carts","Golf & property carts"],["skid-attachments","Skid steer attachments"],
 ["ex-attachments","Excavator attachments"],["ground-protection","Ground protection"],["tracks","Rubber tracks"],["filter-kits","Maintenance & filter kits"]];
const CATNAME=Object.fromEntries(CATS);
const SERIES={homestead:["Homestead Series","Entry-level · about 11–15 HP"],landowner:["Landowner Series","About 23–25 HP gasoline"],professional:["Professional Series","Diesel and larger gasoline"]};
// Owner-decided series only (never guessed). Rob Dec 14 17:08: SL-1050K = Professional.
const SERIES_DECIDED={"skid-sl1050k":"professional"};
const STATES={
 available_now:{lab:"Available now",cls:"now"},
 arriving:{lab:"Arriving",cls:"arr"},
 special_order:{lab:"Special order",cls:"so"},
 upcoming_sourcing:{lab:"Upcoming sourcing opportunity",cls:"up"},
 notify:{lab:"Not currently available",cls:"nt"}};
const MACHINE=new Set(["mini-skid-steers","mini-excavators","compact-loaders","crawler-dumpers","carts"]);

/* ---------- derive models from today's feed ---------- */
function invCat(i){ const t=(i.title+" "+(i.category||"")).toLowerCase();
  if(/cutaway|dually|f-350|e350|truck/.test(t)) return null;            // trucks are not part of the 50-product catalog
  if(/golf cart|cart \/ trike/.test(t)) return "carts";
  if(/mat/.test(t)) return "ground-protection";
  if(/excavator (quick hitch|auger)|mini excavator auger|quick hitch/.test(t)) return "ex-attachments";
  if(/mulch|pallet fork|bucket|hopper|attachment/.test(t)) return "skid-attachments";
  if(/mini skid|skid steer/.test(t)) return "mini-skid-steers";
  if(/excavator/.test(t)) return "mini-excavators";
  return null; }
function famCat(f){ return {cart:"carts","mini-skid":"mini-skid-steers","mini-ex":"mini-excavators",dumper:"crawler-dumpers",attachment:"skid-attachments",loader:"compact-loaders",track:"tracks"}[f.kind]||null; }
const slug=s=>String(s).toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
function baseTitle(t){ return String(t).replace(/\s+–\s+(unused|new|used).*$/i,"").trim(); }
function derive(d){
  const byKey={}, out=[];
  (d.inventory||[]).filter(i=>i.availability==="in_stock").forEach(i=>{
    const cat=invCat(i); if(!cat) return;
    const key=i.family||("t-"+slug(baseTitle(i.title)));
    let m=byKey[key];
    if(!m){ m=byKey[key]={modelId:"M-"+key.toUpperCase(),family:i.family||null,category:cat,name:(i.family&&typeof HOME!=="undefined"&&HOME[i.family])?HOME[i.family].name:baseTitle(i.title),
      maker:(i.family&&typeof HOME!=="undefined"&&HOME[i.family])?HOME[i.family].mfr:"",series:SERIES_DECIDED[i.family]||null,specs:i.specList||[],photos:i.photos||[],
      price:i.price,retail:i.retail||null,availability:{state:"available_now"},inStock:[],derived:true}; out.push(m); }
    m.inStock.push(i.item); if(typeof i.price==="number"&&(m.price==null||i.price<m.price)) m.price=i.price; });
  (d.sourcing||[]).forEach(f=>{
    const cat=famCat(f); if(!cat) return;
    let m=byKey[f.family];
    if(m){ m.sourceAlso=!!f.available; if(f.fuel) m.fuel=f.fuel; return; }
    let av;
    if(typeof f.specialOrderPrice==="number") av={state:"special_order",leadText:f.specialOrderLeadText||null};
    else if(f.available&&f.units>0) av={state:"upcoming_sourcing"};
    else av={state:"notify"};
    m=byKey[f.family]={modelId:"M-"+f.family.toUpperCase(),family:f.family,category:cat,name:String(f.name).replace(/\s*\(.*?\)\s*/g," ").trim()||f.name,
      fullName:f.name,maker:"",series:SERIES_DECIDED[f.family]||null,fuel:f.fuel||"",specs:[],photos:[],
      price:typeof f.specialOrderPrice==="number"?f.specialOrderPrice:null,availability:av,inStock:[],derived:true};
    out.push(m); });
  return out; }

/* ---------- state ---------- */
let MODELS=[], ready=false, f={series:"all",cat:"all",state:"all"}, cmp=[];
function modelPic(m,big){
  const p=m.photos&&m.photos[0];
  if(p&&p.url) return '<img '+(typeof SMI==="function"?SMI(p.url):'src="'+E(p.url)+'"')+' alt="'+E(m.name)+'" loading="lazy" decoding="async">';
  if(m.family&&typeof FAM_PH!=="undefined"&&FAM_PH[m.family]) return '<img src="'+E(FAM_PH[m.family][0])+'" alt="'+E(m.name)+' – example photo" loading="lazy" decoding="async"><span class="xmp">Example photo</span>';
  return '<div class="noph" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 17h13l2-5h3v5"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></svg><span>Photo coming</span></div>'; }
function avText(m){ const a=m.availability||{}, s=a.state;
  if(s==="available_now") return "Available now · Florence, Montana";
  if(s==="arriving") return (a.ownerApproved&&a.date)?"Arriving about "+fmtDate(a.date):"Arriving soon · date to be confirmed";
  if(s==="special_order") return "Special order"+(a.leadText?" · estimated "+a.leadText:"");
  if(s==="upcoming_sourcing") return "Upcoming sourcing opportunity · not yet secured";
  return "Not currently available"; }
function fmtDate(iso){ const d=new Date(iso+"T12:00:00"); return isNaN(d)?E(iso):d.toLocaleDateString("en-US",{month:"long",day:"numeric"}); }
function priceHtml(m){ if(typeof m.price!=="number") return '<span class="cmu">Price quoted</span>';
  return '<span class="cpr">'+(m.availability.state==="available_now"&&m.inStock.length>1?"From ":"")+$$(m.price)+'</span>'+(m.retail?'<span class="cmu">Retail '+$$(m.retail)+'</span>':''); }
function seriesBadge(m){ return m.series&&SERIES[m.series]?'<span class="ser ser-'+m.series+'">'+E(SERIES[m.series][0])+'</span>':''; }

/* ---------- actions per state ---------- */
function actions(m){ const s=m.availability.state, a=[], mach=MACHINE.has(m.category);
  const btn=(k,l,prim)=>'<button type="button" class="cact'+(prim?' prim':'')+'" data-act="'+k+'" data-m="'+E(m.modelId)+'">'+l+'</button>';
  const off=(l,why)=>'<button type="button" class="cact off" disabled aria-disabled="true" title="'+E(why)+'">'+l+'<small>'+E(why)+'</small></button>';
  if(s==="available_now"){ if(PAY_ON&&!mach) a.push(btn("cart","Add to cart",1)); else if(PAY_ON) a.push(btn("buy","Buy now",1));
    if(m.inStock.length===1) a.push('<a class="cact'+(PAY_ON?'':' prim')+'" href="#item/'+E(m.inStock[0])+'">See this '+(mach?'machine':'item')+'</a>');
    a.push(btn("quote","Request a quote",!PAY_ON&&m.inStock.length!==1)); }
  else if(s==="arriving"){ a.push(btn("reserve","Request reservation",1)); a.push(off("Reserve with deposit","Deposits not offered yet")); }
  else if(s==="special_order"){ a.push(btn("quote","Request a quote",1)); a.push(off("Pre-order","Paid pre-orders not offered yet")); }
  else if(s==="upcoming_sourcing"){ a.push(btn("interest","Register interest",1)); a.push(btn("notify","Notify me")); }
  else a.push(btn("notify","Notify me when available",1));
  if(m.demo) a.push(btn("demo","Schedule a demo"));
  if(mach) a.push(btn("freight","Freight quote"));
  return a.join(""); }

/* ---------- showroom ---------- */
function chip(group,val,label,n){ return '<button type="button" class="chp" data-g="'+group+'" data-v="'+E(val)+'" aria-pressed="'+(f[group]===val)+'">'+E(label)+(n!=null?'<b>'+n+'</b>':'')+'</button>'; }
function pass(m,skip){ return (skip==="series"||f.series==="all"||m.series===f.series)&&(skip==="cat"||f.cat==="all"||m.category===f.cat)&&(skip==="state"||f.state==="all"||m.availability.state===f.state); }
function cardHtml(m){ const st=STATES[m.availability.state]||STATES.notify, on=cmp.includes(m.modelId);
  return '<article class="ccard"><a class="cph" href="#model/'+E(m.modelId)+'">'+modelPic(m)+'<span class="cst '+st.cls+'">'+E(st.lab)+'</span></a>'+
   '<div class="cbd">'+seriesBadge(m)+'<h3><a href="#model/'+E(m.modelId)+'">'+E(m.name)+'</a></h3><p class="ccat">'+E(CATNAME[m.category]||"")+(m.fuel?' · '+E(m.fuel):'')+'</p>'+
   '<p class="cav">'+E(avText(m))+'</p><div class="crow">'+priceHtml(m)+'</div>'+
   '<label class="ccmp"><input type="checkbox" data-cmp="'+E(m.modelId)+'"'+(on?' checked':'')+(cmp.length>=3&&!on?' disabled':'')+'> Compare</label></div></article>'; }
function drawShow(){ const box=$("cat-grid"); if(!box) return;
  const cnt=(g,v)=>MODELS.filter(m=>pass(m,g)&&(v==="all"||(g==="series"?m.series===v:g==="cat"?m.category===v:m.availability.state===v))).length;
  $("cat-f-series").innerHTML=chip("series","all","All series",cnt("series","all"))+Object.entries(SERIES).map(([k,v])=>chip("series",k,v[0],cnt("series",k))).join("");
  $("cat-f-cat").innerHTML=chip("cat","all","All categories",cnt("cat","all"))+CATS.map(([k,v])=>chip("cat",k,v,cnt("cat",k))).join("");
  $("cat-f-state").innerHTML=chip("state","all","Any availability",cnt("state","all"))+["available_now","arriving","special_order","upcoming_sourcing"].map(k=>chip("state",k,STATES[k].lab,cnt("state",k))).join("");
  const list=MODELS.filter(m=>pass(m)).sort((a,b)=>order(a)-order(b));
  box.innerHTML=list.length?list.map(cardHtml).join(""):'<p class="cempty">Nothing matches these filters yet. <button type="button" class="cact" data-act="notify" data-m="">Tell us what you need</button></p>';
  $("cat-n").textContent=list.length+(list.length===1?" product":" products");
  drawCmpBar(); }
function order(m){ return ["available_now","arriving","special_order","upcoming_sourcing","notify"].indexOf(m.availability.state)*100+CATS.findIndex(c=>c[0]===m.category); }
function drawCmpBar(){ const b=$("cat-cmpbar"); if(!b) return; b.hidden=cmp.length<2||!$("cat-model").hidden;
  b.innerHTML='<span>'+cmp.length+' selected</span><a class="cact prim" href="#compare/'+cmp.map(encodeURIComponent).join(",")+'">Compare</a><button type="button" class="cact" data-clr="1">Clear</button>'; }

/* ---------- model page ---------- */
function modelPage(id){ const m=MODELS.find(x=>x.modelId===id), box=$("cat-model");
  if(!m){ box.innerHTML='<p class="crumb"><a href="#showroom">← Showroom</a></p><h1>Product not found</h1><p>It may have been removed. <a href="#showroom">Browse the showroom</a>.</p>'; return; }
  const a=m.availability, st=STATES[a.state]||STATES.notify;
  const units=m.inStock.length?'<div class="cunits"><h2>In stock in Florence</h2><ul>'+m.inStock.map(n=>'<li><a href="#item/'+E(n)+'">Item '+E(n)+'</a></li>').join("")+'</ul></div>':'';
  const compat=(m.compatibleWith||[]).map(x=>MODELS.find(y=>y.modelId===x)).filter(Boolean);
  const note={available_now:"Ready now at our Florence, Montana location.",arriving:"This equipment is secured and on its way. Request a reservation and we'll confirm the details with you personally.",
    special_order:"Ordered for you from a verified supplier. Lead times are estimates until confirmed with the supplier.",
    upcoming_sourcing:"We've found this model at an upcoming auction, but it is not secured yet. Registering interest is free and nonbinding – there is no deposit and no delivery commitment. We'll contact you if we secure one.",
    notify:"Not available right now. Leave your details and we'll tell you when one is."}[a.state];
  box.innerHTML='<p class="crumb"><a href="#showroom">← Showroom</a><span aria-hidden="true">/</span><a href="#showroom" data-setcat="'+E(m.category)+'">'+E(CATNAME[m.category]||"")+'</a></p>'+
   '<div class="mgrid"><div class="mph">'+modelPic(m,1)+'</div><div class="minfo">'+seriesBadge(m)+'<h1>'+E(m.name)+'</h1>'+(m.maker?'<p class="ccat">'+E(m.maker)+'</p>':'')+
   '<div class="mav '+st.cls+'"><b>'+E(avText(m))+'</b><p>'+E(note)+'</p></div><div class="crow big">'+priceHtml(m)+'</div><div class="macts">'+actions(m)+'</div>'+
   (m.specs&&m.specs.length?'<h2>Key specifications</h2><ul class="mspec">'+m.specs.slice(0,12).map(s=>'<li>'+E(s)+'</li>').join("")+'</ul>':'')+
   units+(compat.length?'<h2>Fits this machine</h2><div class="mcomp">'+compat.map(cardHtml).join("")+'</div>':'')+'</div></div>';
  try{ document.title=m.name+" – Sweeney Creek Equipment"; }catch(e){} }

/* ---------- compare ---------- */
function comparePage(ids){ const ms=ids.map(id=>MODELS.find(m=>m.modelId===id)).filter(Boolean), box=$("cat-model");
  if(ms.length<2){ box.innerHTML='<p class="crumb"><a href="#showroom">← Showroom</a></p><h1>Pick two or three products to compare</h1>'; return; }
  const rows=[["Series",m=>m.series?SERIES[m.series][0]:"–"],["Category",m=>CATNAME[m.category]||"–"],["Availability",avText],["Price",m=>typeof m.price==="number"?$$(m.price):"Quoted"],["Fuel",m=>m.fuel||"–"]];
  const nspec=Math.max(...ms.map(m=>(m.specs||[]).length));
  box.innerHTML='<p class="crumb"><a href="#showroom">← Showroom</a></p><h1>Compare</h1><div class="ctab"><table><thead><tr><th scope="col"><span class="sr">Feature</span></th>'+ms.map(m=>'<th scope="col"><a href="#model/'+E(m.modelId)+'">'+E(m.name)+'</a></th>').join("")+'</tr></thead><tbody>'+
   rows.map(([l,fn])=>'<tr><th scope="row">'+l+'</th>'+ms.map(m=>'<td>'+E(fn(m))+'</td>').join("")+'</tr>').join("")+
   (nspec?'<tr><th scope="row">Specifications</th>'+ms.map(m=>'<td>'+((m.specs||[]).length?'<ul>'+m.specs.slice(0,10).map(s=>'<li>'+E(s)+'</li>').join("")+'</ul>':'–')+'</td>').join("")+'</tr>':'')+
   '</tbody></table></div>'; }

/* ---------- nonbinding request form ---------- */
const KIND={quote:["Request a quote","Quote request"],reserve:["Request a reservation","Reservation request (nonbinding)"],interest:["Register interest","Interest – upcoming sourcing opportunity (nonbinding)"],
  notify:["Notify me","Notify-me request"],freight:["Freight quote","Freight quote request"],demo:["Schedule a demo","Demo request"]};
function refCode(){ return "R-"+Date.now().toString(36).toUpperCase().slice(-6); }
function openForm(kind,id){ const m=MODELS.find(x=>x.modelId===id), k=KIND[kind]||KIND.quote, d=$("cat-dlg");
  const what=m?m.name:"";
  const extra=kind==="interest"?'<p class="cfine">Free and nonbinding. This model is not secured yet – no deposit, price lock or delivery date is promised. We contact you only if we secure one.</p>'
   :kind==="reserve"?'<p class="cfine">Nonbinding. No payment is taken online. We confirm availability, price and timing with you personally.</p>'
   :kind==="freight"?'<p class="cfine">We reply with a freight estimate for your ZIP code. Pickup in Florence, Montana is always welcome.</p>':'';
  d.innerHTML='<form method="dialog" class="cform" novalidate><h2>'+E(k[0])+'</h2>'+(what?'<p class="cfor">'+E(what)+'</p>':'')+extra+
   '<label>Your name<input name="n" autocomplete="name" required></label><label>Phone or email<input name="c" autocomplete="email" required></label>'+
   '<label>ZIP code<input name="z" inputmode="numeric" autocomplete="postal-code" maxlength="10"></label>'+(what?'':'<label>What are you looking for?<input name="w" required></label>')+
   '<label>Notes<textarea name="t" rows="3"></textarea></label><label class="cchk"><input type="checkbox" name="ok" required> You may contact me about this request.</label>'+
   '<p class="cerr" role="alert" hidden>Please fill in your name, a phone or email and the consent box.</p>'+
   '<div class="cfbtn"><button type="submit" class="cact prim" value="text">Send by text</button><button type="submit" class="cact" value="email">Send by email</button><button type="button" class="cact" data-x="1">Cancel</button></div></form>';
  d.showModal(); const fm=d.querySelector("form"); fm.querySelector("input").focus();
  d.querySelector("[data-x]").onclick=()=>d.close();
  fm.addEventListener("submit",ev=>{ ev.preventDefault(); const v=n=>(fm.elements[n]&&fm.elements[n].value||"").trim();
    if(!v("n")||!v("c")||!fm.elements.ok.checked||(!what&&!v("w"))){ fm.querySelector(".cerr").hidden=false; return; }
    const ref=refCode(), how=(ev.submitter&&ev.submitter.value)||"text";
    const body=k[1]+" "+ref+"\n"+(what?"Product: "+what+(m?" ("+m.modelId+")":"")+"\n":"Looking for: "+v("w")+"\n")+"Name: "+v("n")+"\nContact: "+v("c")+(v("z")?"\nZIP: "+v("z"):"")+(v("t")?"\nNotes: "+v("t"):"");
    const url=how==="email"?"mailto:"+CT.email+"?subject="+encodeURIComponent(k[1]+" "+ref+(what?" – "+what:""))+"&body="+encodeURIComponent(body):"sms:"+CT.text+"?&body="+encodeURIComponent(body);
    d.innerHTML='<div class="cform"><h2>Almost done</h2><p>Your '+(how==="email"?"email":"text")+' app should open with the request filled in – press send there. Reference <b>'+ref+'</b>.</p><p class="cfine">Nothing is reserved or charged until we confirm with you.</p><div class="cfbtn"><a class="cact prim" href="'+E(url)+'">Open '+(how==="email"?"email":"messages")+' again</a><button type="button" class="cact" data-x="1">Close</button></div></div>';
    d.querySelector("[data-x]").onclick=()=>d.close(); window.sceLastRequest={ref,kind,modelId:m?m.modelId:null,url}; try{ location.href=url; }catch(e){} }); }

/* ---------- routing (runs after the page's own router) ---------- */
function mine(h){ return /^#(showroom|model\/|compare\/)/.test(h); }
function route(){ const h=decodeURIComponent(location.hash||""), v=$("catv"); if(!v) return;
  { const dl=$("cat-dlg"); if(dl&&dl.open) dl.close(); }   // a page change never leaves a form open
  if(!mine(h)){ v.hidden=true; return; }
  ["home","prod","shopv"].forEach(x=>{ const el=$(x); if(el) el.hidden=true; }); v.hidden=false;
  document.querySelectorAll("#bnav a").forEach(a=>a.setAttribute("aria-current",String(a.dataset.v==="showroom")));
  const mm=h.match(/^#model\/(.+)$/), cc=h.match(/^#compare\/(.+)$/);
  $("cat-show").hidden=!!(mm||cc); $("cat-model").hidden=!(mm||cc); drawCmpBar();
  if(!ready){ ($("cat-grid")||{}).innerHTML='<p class="cempty">Loading…</p>'; return; }
  if(mm) modelPage(mm[1]); else if(cc) comparePage(cc[1].split(",")); else { drawShow(); try{ document.title="Showroom – Sweeney Creek Equipment"; }catch(e){} }
  window.scrollTo(0,0); }
window.addEventListener("hashchange",()=>setTimeout(route,0));
// The page's own router may run later (e.g. after its feed loads) and re-show home; keep the showroom on top for its routes.
if(typeof window.show==="function"){ const orig=window.show; window.show=function(v){ orig.apply(this,arguments);
  if(mine(decodeURIComponent(location.hash||""))){ ["home","prod","shopv"].forEach(x=>{ const el=$(x); if(el) el.hidden=true; }); const c=$("catv"); if(c) c.hidden=false; } }; }

document.addEventListener("click",ev=>{ const t=ev.target.closest("[data-g],[data-act],[data-clr],[data-setcat]"); if(!t||!$("catv")||$("catv").hidden) return;
  if(t.dataset.g){ f[t.dataset.g]=t.dataset.v; drawShow(); }
  else if(t.dataset.act){ openForm(t.dataset.act,t.dataset.m); }
  else if(t.dataset.clr){ cmp=[]; drawShow(); }
  else if(t.dataset.setcat){ f.cat=t.dataset.setcat; } });
document.addEventListener("change",ev=>{ const c=ev.target.closest("[data-cmp]"); if(!c) return; const id=c.dataset.cmp;
  cmp=c.checked?cmp.concat(id).slice(0,3):cmp.filter(x=>x!==id); drawShow(); });

/* ---------- data ---------- */
const q=new URLSearchParams(location.search), src=q.get("catalog")==="mock"?"tests/catalog-mock.json":"feed.json";
fetch(src,{cache:"no-store"}).then(r=>r.json()).then(d=>{
  MODELS=(Array.isArray(d.catalog)&&d.catalog.length?d.catalog.map(m=>Object.assign({inStock:[],specs:[],photos:[]},m)):derive(d))
    .filter(m=>m.availability&&STATES[m.availability.state]&&CATNAME[m.category]);
  MODELS.forEach(m=>{ if(m.availability.state==="arriving"&&!m.availability.ownerApproved) delete m.availability.date;   // never show an unapproved date
    if(m.availability.state==="upcoming_sourcing"){ m.price=m.price&&m.availability.priceApproved?m.price:null; } });
  ready=true; window.sceCatalog=MODELS; route(); }).catch(()=>{ ready=true; route(); });
if(document.readyState!=="loading") setTimeout(route,0); else document.addEventListener("DOMContentLoaded",()=>setTimeout(route,0));
})();
