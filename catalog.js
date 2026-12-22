/* SCE406 Showroom (Eng 02, preview) – catalog layer for the 50-product dealership.
   Reads feed.catalog when RPM sends it; until then derives models from feed.inventory + feed.sourcing.
   Four owner-defined availability states (Rob, Dec 14 17:06):
     available_now     – confirmed physical inventory
     arriving          – secured (confirmed); date shown only if ownerApproved
     special_order     – confirmed availability + estimated lead time
     upcoming_sourcing – can be sourced, NOT secured: interest only, no deposit, no date promise
   plus 'notify' when nothing is current. Requests are nonbinding and sent by the customer (text/email).
   Paid reservations / pre-orders / Buy Now stay OFF until Rob approves live payments. */
(function(){
"use strict";
const $=id=>document.getElementById(id);
const E=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const $$=n=>"$"+Math.round(n).toLocaleString("en-US");
const CT=(typeof CONTACT!=="undefined"&&CONTACT)||{phone:"406-646-6225",text:"+14066466225",email:"sales@sce406.com"};
const PAY_ON=false;
const CHECKOUT_URL="";   // Cloudflare checkout worker (sandbox) – filled only when Rob approves Buy Now   // live payments: Rob's approval required (Dec 10 rule). Never switch on here.
const INTAKE_URL="";   // request inbox; empty = same service as CHECKOUT_URL. Test site: live RPM inbox only after Rob's approval (Dec 18) + Eng 01 TEST handling
const TEST_SITE=false;   // true only in the sandbox build: refs R-TEST…/O-TEST…, source marked TEST
const PREVIEW_ONLY=false;   // true only in the owner-review preview build (tools/build_showroom_preview.sh): no text/email/inbox sending
/* Lead source (Rob Dec 21 + Dec 26 release group 2): the first page of a visit remembers ?src=… (qr, fb, mp, sms, card…) or the referring site's
   name only (e.g. google.com) for this browser tab (sessionStorage, no cookie, no outside service); every request sent to RPM starts its notes with it. */
const LEAD=(()=>{ try{ const k="sce_src", q=(new URLSearchParams(location.search).get("src")||"").toLowerCase().replace(/[^a-z0-9-]/g,"").slice(0,24);
  if(q) sessionStorage.setItem(k,q); let s=sessionStorage.getItem(k);
  if(!s){ const r=document.referrer&&new URL(document.referrer).hostname.replace(/^www\./,""); s=r&&!/(^|\.)sce406\.com$/.test(r)?r.slice(0,40):"direct"; sessionStorage.setItem(k,s); } return s; }catch(e){ return "unknown"; } })();
const tagLead=rec=>{ if(rec&&!/^Lead source:/.test(rec.notes||"")) rec.notes="Lead source: "+LEAD+". "+(rec.notes||""); };
window.sceLead=()=>LEAD;
const intakeBase=rec=>(rec&&rec.viaCheckout)?CHECKOUT_URL:(INTAKE_URL||CHECKOUT_URL);   // sandbox-payment records never leave the sandbox
window.SCE_TEST_SITE=TEST_SITE;

const CATS=[
 ["mini-skid-steers","Mini skid steers"],["mini-excavators","Mini excavators"],["compact-loaders","Compact loaders"],
 ["crawler-dumpers","Crawler dumpers"],["carts","Golf & property carts"],["skid-attachments","Skid steer attachments"],
 ["ex-attachments","Excavator attachments"],["ground-protection","Ground protection"],["tracks","Rubber tracks"],["filter-kits","Maintenance & filter kits"],["trucks","Work trucks"],["other","Other equipment"]];
const CATNAME=Object.fromEntries(CATS);
// Capability by JOB, not quality (Rob Dec 16, Hub 731/733): one distinct, equal-weight symbol per series – no stars, no counts.
const SERIES={homestead:["Homestead Series","Residential and occasional use","home"],landowner:["Landowner Series","Acreage, farms, ranches and frequent use","land"],professional:["Professional Series","Commercial and contractor use","pro"]};
const ICONS={home:'<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 9.8V20h13V9.8"/><path d="M10 20v-5.5h4V20"/>',
 land:'<path d="M2 19 9 8l4 6 2.5-3.5L22 19z"/><path d="m7.4 10.6 1.6 1.4 1.6-1.4"/><circle cx="17.5" cy="6" r="1.8"/>',
 pro:'<path d="M4 16.5a8 8 0 0 1 16 0"/><path d="M2.5 16.5h19v2.5h-19z"/><path d="M10 8.7V6.2h4v2.5"/><path d="M12 6.2v4"/>'};
const STARS=k=>'<span class="capi capi-'+k+'" role="img" aria-label="'+E(SERIES[k][0])+' – '+E(SERIES[k][1])+'"><svg viewBox="0 0 24 24" aria-hidden="true">'+ICONS[SERIES[k][2]]+'</svg></span>';
// Owner-decided series only (never guessed). Rob Dec 14 17:08: SL-1050K = Professional.
const SERIES_DECIDED={"skid-sl1050k":"professional","skid-ysrt14":"homestead","skid-mrt14":"homestead","skid-drxd14":"homestead","skid-ll1200":"landowner"};   // Rob Dec 14 17:08 + 19:16
const STATES={   // short card labels (Rob 17:44); full wording stays on the product page
 available_now:{lab:"In stock",cls:"now"},
 arriving:{lab:"Coming soon",cls:"arr"},
 special_order:{lab:"Special order",cls:"so"},
 upcoming_sourcing:{lab:"Available to source",cls:"up"},   // sourcing lead: not secured (Hub 731; label per Rob Dec 13 + Dec 18 21:24)
 notify:{lab:"Request availability",cls:"nt"},   // Rob Dec 24 (row 1382): no stock and no sourcing path – inquiry only, no promise
 sold:{lab:"Sold",cls:"sd"}};   // shown for history only, with "Request a similar machine"
const MACHINE=new Set(["mini-skid-steers","mini-excavators","compact-loaders","crawler-dumpers","carts"]);

/* ---------- derive models from today's feed ---------- */
// Until RPM sends feed.catalog: show RPM sourcing families only when they name ONE specific model.
// Generic or combined families (e.g. "SSL1200 / SSL1500", "T460 class") are held back and listed in the gap report.
const FAM_SHOW={"skid-sl1050k":{name:"SDLOOL SL-1050K",keySpec:"Demo unit: Kubota D1105 diesel · 24.4 HP"},"skid-ysrt14":{name:"AGT YSRT14"},"skid-mrt14":{name:"AGT MX-MRT14"},
  "skid-crt23":{name:"AGT MX-CRT23"},"skid-drxd14":{name:"DRX-D14"},"skid-ll1200":{name:"LL1200 diesel mini skid"},"mx-mx20r":{name:"CFG MX20R"},"mx-sdee22":{name:"SDEE22"},"cart-ir-mini":{name:"IR IRGC40 mini cart"}};
const FAM_HOLD=window.SCE_FAM_HOLD=["skid-ssl60","skid-t460","skid-ssl1200","mx-nt20","cart-sdlanch6","cart-3wheel","dumper-cdw25","snow-pusher"];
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
    m.inStock.push(i.item); if(typeof i.price==="number"){ if(m.price==null||i.price<m.price) m.price=i.price; if(m.maxPrice==null||i.price>m.maxPrice) m.maxPrice=i.price; } });
  (d.sourcing||[]).forEach(f=>{
    const cat=famCat(f); if(!cat) return;
    let m=byKey[f.family];
    if(m){ m.sourceAlso=!!f.available; if(f.fuel) m.fuel=f.fuel; return; }
    const show=FAM_SHOW[f.family]; if(!show) return;
    let av;
    if(typeof f.specialOrderPrice==="number") av={state:"special_order",leadText:f.specialOrderLeadText||null};
    else if(f.available) av={state:"upcoming_sourcing"};   // public feed carries no unit counts (Rob Dec 19: sourcing data private)
    else av={state:"notify"};
    m=byKey[f.family]={modelId:"M-"+f.family.toUpperCase(),family:f.family,category:cat,name:show.name,keySpec:show.keySpec,
      fullName:f.name,maker:"",series:SERIES_DECIDED[f.family]||null,fuel:f.fuel||"",specs:[],photos:[],
      price:typeof f.specialOrderPrice==="number"?f.specialOrderPrice:null,availability:av,inStock:[],derived:true};
    out.push(m); });
  return out; }

/* ---------- presentation helpers ---------- */
function shortTitle(m){ if(m.short) return m.short; if(m.derived&&!m.inStock.length) return m.name;
  let t=String(m.name).replace(/^(19|20)\d\d\s+/,"").replace(/\s+[–-]\s+.*$/,"").replace(/\s*\(.*?\)\s*/g," ")
   .replace(/\s+for\s+mini\s+skid\s+steers?.*$/i,"").replace(/\bMini Skid Steer\b\s*/gi,"").replace(/\b(Stand-On|Off-Road|Electric|Tracked|Wheeled)\b\s*/gi,"");
  if(MACHINE.has(m.category)) t=t.replace(/\s*\b(Skid Steer|Mini Excavator|Golf Cart|Loader)\b/gi,"");
  t=t.replace(/\s{2,}/g," ").trim(); return t.length>44?t.slice(0,42).replace(/\s+\S*$/,"")+"…":t; }
function keySpec(m){ if(m.keySpec) return m.keySpec; const L=(m.specs||[]).filter(x=>!/^(unused|new|used)$/i.test(x)), S=L.join(" | "), N=m.name+" "+(m.fullName||""), A=S+" "+N, out=[];
  const cc=A.match(/(\d{3,4})\s*cc\b/i), hp=A.match(/(\d+(?:\.\d+)?)\s*hp\b/i), kw=A.match(/(\d+(?:\.\d+)?)\s*kW\b/);
  if(hp) out.push(hp[1]+" HP"); else if(cc) out.push(cc[1]+"cc"); else if(kw) out.push(kw[1]+" kW");
  if(/kubota/i.test(A)) out.push("Kubota diesel"); else if((m.fuel||"")==="diesel"||/diesel/i.test(A)) out.push("Diesel");
  else if((m.fuel||"")==="gas"||/\bgas(oline)?\b/i.test(A)) out.push("Gas"); else if(/\belectric\b/i.test(A)) out.push("Electric");
  const st=A.match(/Seats?\s*(\d+(?:\+\d+)?)/i)||A.match(/(\d+(?:\+\d+)?)\s*seats?\b/i); if(st) out.push(st[1]+" seats");
  if(MACHINE.has(m.category)&&m.category!=="carts"){ if(/wheeled|\bwheels?\b/i.test(A)&&!/track/i.test(A)) out.push("Wheeled"); else if(/track/i.test(A)) out.push("Tracked"); }
  if(!out.length){ const w=A.match(/(\d+(?:\.\d+)?)"\s*(?:working\s*)?width/i)||A.match(/(\d+(?:\.\d+)?)\s*in(?:ch)?\s*(?:working\s*)?width/i); if(w) out.push(w[1]+'" wide');
    const d=S.match(/\d+"\s*×\s*\d+"(?:\s*×\s*[\d.]+")?/); if(d) out.push(d[0]); const per=S.match(/(\d+)\s*mats per bundle/i); if(per) out.push(per[1]+" per bundle");
    const pin=S.match(/(\d+)\s*mm pin/i); if(pin) out.push(pin[1]+" mm pin");
    if(!out.length) L.filter(x=>!/^model\b/i.test(x)&&x.length<34).slice(0,2).forEach(x=>out.push(x)); }
  return out.slice(0,3).join(" · "); }
function photoTag(m){ const p=m.photos&&m.photos[0];
  if(p&&p.url&&p.kind==="illustration") return "Illustration – not the exact machine";
  if(p&&p.url&&p.kind==="representative") return "Representative image – not the exact machine";   // Catalog Workshop photo kinds (Rob Dec 17)
  if(p&&p.url&&p.kind==="actual") return "Actual machine";
  if(p&&p.url&&p.kind==="demo") return "Our demonstration machine";
  if(p&&p.url&&p.example) return "Example photo";
  if(p&&p.url){ const u=m.inStock[0]; return (typeof REP!=="undefined"&&u&&REP[u])?"Same-model photo":"Actual unit"; }
  if(m.family&&typeof FAM_PH!=="undefined"&&FAM_PH[m.family]) return "Example photo";
  return ""; }
const CMPKEY="sce-cmp"; function cmpLoad(){ try{ const v=JSON.parse(sessionStorage.getItem(CMPKEY)||"[]"); return Array.isArray(v)?v.slice(0,3):[]; }catch(e){ return []; } }
function cmpSave(){ try{ sessionStorage.setItem(CMPKEY,JSON.stringify(cmp)); }catch(e){} }

/* ---------- state ---------- */
let MODELS=[], ready=false, showThin=!!window.sceTestMode, fOpen=false, f={series:"all",cat:"all",state:"all",fuel:"all",max:"all",sort:"rec",q:""}, cmp=cmpLoad();
/* Reusable product-page side column (Rob Dec 20 16:15 #7/#9): more photos, demo videos, what's included vs optional, verified features.
   Every block appears only when the product record has that data; nothing is invented. */
function offerText(m){ const p=m&&m.promo; return p&&p.headline?[p.headline.charAt(0)+p.headline.slice(1).toLowerCase(),p.text,p.note].filter(Boolean).join(" "):""; }
function promoHtml(m){ const p=m.promo; return p&&p.headline?'<div class="mpro" role="note"><b>'+E(p.headline)+'</b>'+(p.text?'<span>'+E(p.text)+'</span>':'')+(p.note?'<small>'+E(p.note)+'</small>':'')+'</div>':''; }
function mediaSide(m){ const o=[], ph=(m.photos||[]).slice(1).filter(p=>p&&p.url), vd=(m.videos||[]).filter(v=>v&&v.url);
  if(ph.length) o.push('<div class="mgal">'+ph.slice(0,8).map(p=>'<figure><img '+(typeof SMI==="function"?SMI(p.url):'src="'+E(p.url)+'"')+' alt="'+E(p.caption||m.name)+'" loading="lazy" decoding="async">'+(p.caption?'<figcaption>'+E(p.caption)+'</figcaption>':'')+'</figure>').join("")+'</div>');
  if(vd.length) o.push('<div class="mvid"><h2>Videos</h2>'+vd.slice(0,4).map(v=>'<figure><video controls preload="none" playsinline'+(v.poster?' poster="'+E(v.poster)+'"':'')+' src="'+E(v.url)+'"></video>'+(v.caption?'<figcaption>'+E(v.caption)+'</figcaption>':'')+'</figure>').join("")+'</div>');
  if((m.included&&m.included.length)||(m.optional&&m.optional.length)||m.includedNote) o.push('<div class="minc"><h2>What’s included</h2>'+(m.included&&m.included.length?'<ul class="minc-y">'+m.included.map(x=>'<li>'+E(x)+'</li>').join("")+'</ul>':'')+(m.includedNote?'<p>'+E(m.includedNote)+'</p>':'')+(m.optional&&m.optional.length?'<p class="minc-h">Optional – not included in the price</p><ul class="minc-n">'+m.optional.map(x=>'<li>'+E(x)+'</li>').join("")+'</ul>':'')+'</div>');
  if(m.uses&&m.uses.length) o.push('<div class="muse"><h2>What you can do with it</h2><ul>'+m.uses.map(x=>'<li>'+E(x)+'</li>').join("")+'</ul></div>');
  if(m.upgrades&&m.upgrades.length) o.push('<div class="mupg"><h2>Available upgrades</h2><ul>'+m.upgrades.map(x=>'<li>'+E(x)+'</li>').join("")+'</ul><p>Ask us – upgrades are confirmed in your written quote.</p></div>');
  if(m.manuals&&m.manuals.length) o.push('<div class="mman"><h2>Manuals &amp; documents</h2><ul>'+m.manuals.map(x=>'<li><a href="'+E(x.url)+'" target="_blank" rel="noopener">'+E(x.title||"Manual")+'</a></li>').join("")+'</ul></div>');
  if(m.features&&m.features.length) o.push('<div class="mfeat"><h2>Features</h2><ul>'+m.features.map(x=>'<li>'+E(x)+'</li>').join("")+'</ul></div>');
  { const rs=resourcesHtml(m); if(rs) o.push(rs); }   // Dec 24: owning + sale terms sit with included/uses (desktop left column, end of page on iPhone)
  return o.length?'<div class="mside">'+o.join("")+'</div>':''; }
function modelPic(m,big){
  const p=m.photos&&m.photos[0];
  if(p&&p.url) return '<img '+(typeof SMI==="function"?SMI(p.url):'src="'+E(p.url)+'"')+' alt="'+E(m.name)+'" loading="lazy" decoding="async">';
  if(m.family&&typeof FAM_PH!=="undefined"&&FAM_PH[m.family]) return '<img src="'+E(FAM_PH[m.family][0])+'" alt="'+E(m.name)+' – example photo" loading="lazy" decoding="async"><span class="xmp">Example photo</span>';
  return '<div class="noph" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 17h13l2-5h3v5"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></svg></div>'; }   // Rob Dec 20 18:23: no "Photo coming" placeholders – cards keep a plain icon tile
/* Rob Dec 20 07:12 (Chupp-style): in stock = ready for pickup; "ready to ship" only where Rob marked the product shippable (RPM fulfillment) */
function readyText(m){ const f=m.fulfillment||{}; return "Ready for pickup in Florence, Montana"+(f.readyToShip===true?" · Ready to ship":""); }
function shortLab(m){ const a=m.availability||{}; return a.label||(STATES[a.state]||STATES.notify).lab; }
function avText(m){ const a=m.availability||{}, s=a.state;
  if(s==="available_now") return "In stock · "+readyText(m);
  if(s==="arriving") return (a.ownerApproved&&a.date)?"Arriving about "+fmtDate(a.date):"Arriving soon · date to be confirmed";
  if(s==="special_order") return (a.label||"Special order")+(a.leadText?" · estimated "+a.leadText:"");
  if(s==="upcoming_sourcing") return "Available to source · we can source this model; not secured until we confirm with you – no delivery date promised";
  return m.unavailable?(m.unavailLabel||"Not currently available"):"Not currently available – request availability"; }
/* quantity: grouped TEST listings carry availability.quantity (Listed units) + incoming (awaiting pickup) – E01 C-0313/0314 */
function qtyHtml(m){ const a=m.availability||{}, q=typeof a.quantity==="number"?a.quantity:null, inc=a.incoming>0?a.incoming:0;
  const parts=[]; if(a.state==="available_now"){ const n=q!=null?q:m.inStock.length; if(q!=null||n>1) parts.push(n+(q!=null?' available':' in stock')); }
  if(inc) parts.push(inc+' more arriving');
  return parts.length?'<span class="cqty">'+E(parts.join(' · '))+'</span>':''; }
function fmtDate(iso){ const d=new Date(iso+"T12:00:00"); return isNaN(d)?E(iso):d.toLocaleDateString("en-US",{month:"long",day:"numeric"}); }
function priceHtml(m){ if(typeof m.price!=="number") return '<span class="cmu">Price on request</span>';
  return '<span class="cpr">'+(m.fromPrice||(m.availability.state==="available_now"&&m.inStock.length>1&&m.maxPrice>m.price)?"From ":"")+$$(m.price)+'</span>'+(m.retail?'<span class="cmu">Retail '+$$(m.retail)+'</span>':''); }
/* RPM inventory[].tier (Eng 01 C-0306): Rob sets it per item; absent = render nothing */
window.sceTier=function(t,small){ const k=String(t||"").trim().toLowerCase(); if(!SERIES[k]) return "";
  return small?'<p class="cser ser-'+k+'">'+STARS(k)+' '+E(SERIES[k][0].replace(" Series",""))+'</p>':'<p class="itier ser-'+k+'">'+STARS(k)+' <b>'+E(SERIES[k][0])+'</b> <span>'+E(SERIES[k][1])+'</span></p>'; };
function seriesBadge(m){ return m.series&&SERIES[m.series]?'<span class="ser ser-'+m.series+'">'+STARS(m.series)+' '+E(SERIES[m.series][0])+'</span><p class="serdesc">'+E(SERIES[m.series][1])+'</p>':''; }

/* ---------- actions per state ---------- */
// primary customer action by verified status (Rob 17:44 #6). Buy only when Rob has approved live payments.
function primary(m){ const s=m.availability.state;
  if(s==="available_now") return typeof m.price==="number"&&m.category!=="trucks"?["order","Buy"]:["quote","Request a quote"];
  if(m.incomingOnly) return ["notify","Notify me when it arrives"];
  if(m.finalState==="sold") return ["similar","Request a similar machine"];   // Rob Dec 24 (row 1382)
  if(m.finalState) return ["ask","Ask a question"];
  if(s==="arriving") return ["reserve","Reserve this machine"];   // sold / discontinued / parts & service only: no quote, no request, no price
  if(m.order&&m.order.mode==="quote"&&(s==="special_order"||s==="upcoming_sourcing")) return ["rqadd","Request a quote"];   // Workshop order mode
  if(s==="special_order") return ["rqadd","Add to order request"];   // Rob Dec 17: request cart, no payment
  if(s==="upcoming_sourcing") return ["interest","Request this machine"];
  return ["notify","Request availability"]; }   // Rob Dec 24 (row 1382): inquiry only – no price, no promise
function actions(m){ const s=m.availability.state, a=[], mach=MACHINE.has(m.category), [pk,pl]=primary(m);
  const btn=(k,l,prim)=>'<button type="button" class="cact'+(prim?' prim':'')+'" data-act="'+k+'" data-m="'+E(m.modelId)+'">'+l+'</button>';
  const off=(l,why)=>'<button type="button" class="cact off" disabled aria-disabled="true">'+l+'<small>'+E(why)+'</small></button>';
  if(m.demo&&s==="special_order"){   // Rob Dec 20 17:44: two primary actions, the rest as small links
    const lk=(k,l)=>'<button type="button" class="lnk" data-act="'+k+'" data-m="'+E(m.modelId)+'">'+l+'</button>';
    return btn("demo","Schedule a demo",1)+btn(pk==="rqadd"?"rqadd":pk,"Request a quote")+'<p class="msec">'+lk("ask","Ask a question")+(mach&&!m.finalState?'<span aria-hidden="true"> · </span>'+lk("freight","Freight quote"):"")+'</p><p class="msec mappt">Demonstrations by appointment in Florence, Montana.</p>'; }
  a.push(btn(pk,pl,1));
  if(s==="available_now"&&m.inStock.length===1) a.push('<a class="cact" href="#item/'+E(m.inStock[0])+'">See this '+(mach?'machine':'item')+'</a>');
  if(s==="available_now"&&pk==="order") a.push(btn("ask","Ask a question"));
  if(s==="arriving"&&!m.incomingOnly) a.push(off("Reserve with deposit","Deposits not offered yet"));
  if(m.incomingOnly) a.push(btn("ask","Ask a question"));
  if(s==="special_order") a.push(btn("ask","Ask a question"));
  if(s==="upcoming_sourcing"&&!(m.order&&m.order.mode==="quote")) a.push(btn("rqadd","Add to request"));   // quote mode already shows "Request a quote"
  if(m.demo&&s!=="special_order") a.push(btn("demo","Schedule a demo"));
  if(mach&&pk!=="order"&&!m.finalState) a.push(btn("freight","Freight quote"));
  // Rob Dec 20 18:23 – same purchasing controls on every product page as the approved v4 template: at most two buttons, the rest as small links
  if(a.length>2){ const rest=a.slice(2).filter(x=>!/cact off/.test(x)).map(x=>x.replace('class="cact"','class="lnk"'));
    return a.slice(0,2).join("")+(rest.length?'<p class="msec">'+rest.join('<span aria-hidden="true"> · </span>')+'</p>':''); }
  return a.join(""); }

/* ---------- showroom ---------- */
function opt(v,l,cur){ return '<option value="'+E(v)+'"'+(v===cur?' selected':'')+'>'+E(l)+'</option>'; }
function fuelOf(m){ const k=(m.fuel||"")+" "+keySpec(m)+" "+(m.fullName||"")+" "+m.name; return /diesel/i.test(k)?"diesel":/\belectric\b/i.test(k)||m.category==="carts"?"electric":/\bgas\b|\d{3}cc|\d+ ?HP/i.test(k)?"gas":""; }
const CATGROUP={attachments:["skid-attachments","ex-attachments"],"snow-pushers":["snow-pushers"]};   // home page links that span categories (Rob Dec 17)
function inCat(m,c){ return c==="all"||m.category===c||(CATGROUP[c]||[]).includes(m.category); }
const stKey=m=>m.finalState==="sold"?"sold":m.availability.state;   // Rob Dec 24 (row 1382): Sold is its own state in the showroom
const QF=m=>[m.name,m.fullName,m.maker,m.subtitle,keySpec(m),CATNAME[m.category],(m.altNames||[]).join(" "),(m.content&&m.content.searchTerms||[]).join(" ")].join(" ").toLowerCase();
function qok(m){ const q=(f.q||"").trim().toLowerCase(); return !q||q.split(/\s+/).every(w=>QF(m).includes(w)); }
function pass(m,skip){ return (skip==="q"||qok(m))&&(skip==="fuel"||f.fuel==="all"||fuelOf(m)===f.fuel)&&(skip==="max"||f.max==="all"||(typeof m.price==="number"&&m.price<=+f.max))&&(skip==="series"||f.series==="all"||m.series===f.series)&&(skip==="cat"||inCat(m,f.cat))&&(skip==="state"||f.state==="all"||stKey(m)===f.state); }
function cardHtml(m){ const st=STATES[m.availability.state]||STATES.notify, on=cmp.includes(m.modelId), [pk,pl]=primary(m), tag=photoTag(m), ks=keySpec(m);
  const qty=qtyHtml(m);
  const price=typeof m.price==="number"?'<span class="cpr">'+(qty&&m.maxPrice>m.price?"From ":"")+$$(m.price)+'</span>'+(m.retail?'<span class="cmu">Retail '+$$(m.retail)+'</span>':''):'<span class="cmu">Price on request</span>';
  return '<article class="ccard'+(on?' sel':'')+'"><a class="cph" href="#model/'+E(m.modelId)+'" tabindex="-1" aria-hidden="true">'+modelPic(m).replace('<span class="xmp">Example photo</span>','')+(tag?'<span class="ptag">'+E(tag)+'</span>':'')+'</a>'+
   '<div class="cbd">'+(m.promo&&m.promo.badge?'<p class="cpro">'+E(m.promo.badge)+'</p>':'')+'<div class="ctop"><span class="cst '+st.cls+'">'+E(m.unavailable?(m.unavailLabel||'Not currently available'):(m.availability.label||st.lab))+'</span>'+qty+(m.draft?'<span class="cdraft">Draft</span>':'')+'</div>'+(m.series&&SERIES[m.series]?'<p class="cser ser-'+m.series+'">'+STARS(m.series)+' '+E(SERIES[m.series][0].replace(" Series",""))+'</p>':'')+
   '<h3><a href="#model/'+E(m.modelId)+'">'+E(shortTitle(m))+'</a></h3>'+(ks&&ks.trim()?'<p class="cks">'+E(ks)+'</p>':'')+(m.specsPending?'<p class="cks miss">Specs being verified</p>':(ks&&ks.trim()?'':'<p class="cks miss">Specs coming</p>'))+
   '<div class="crow">'+price+'</div><button type="button" class="cact prim cbtn" data-act="'+pk+'" data-m="'+E(m.modelId)+'">'+pl+'</button>'+
   '<p class="clinks"><a href="#model/'+E(m.modelId)+'">View specs</a><span aria-hidden="true">·</span><button type="button" class="lnk" data-tcmp="'+E(m.modelId)+'" aria-pressed="'+on+'"'+(cmp.length>=3&&!on?' disabled':'')+'>'+(on?'Comparing ✓':'Compare')+'</button></p></div></article>'; }
function sortFn(a,b){ if(f.sort==="plh"||f.sort==="phl"){ const pa=typeof a.price==="number"?a.price:Infinity, pb=typeof b.price==="number"?b.price:Infinity; if(pa!==pb) return f.sort==="plh"?pa-pb:(pb===Infinity?-1:pa===Infinity?1:pb-pa); }
  if(f.sort==="name") return shortTitle(a).localeCompare(shortTitle(b)); return order(a)-order(b)||shortTitle(a).localeCompare(shortTitle(b)); }
function drawShow(){ const box=$("cat-grid"); if(!box) return;
  const cnt=(g,v)=>MODELS.filter(m=>pass(m,g)&&(v==="all"||(g==="series"?m.series===v:g==="cat"?m.category===v:stKey(m)===v))).length;
  $("cat-filters").innerHTML=
   '<label><span>Category</span><select data-f="cat">'+opt("all","All categories ("+cnt("cat","all")+")",f.cat)+(GROUPNAME[f.cat]?opt(f.cat,GROUPNAME[f.cat]+" ("+MODELS.filter(m=>pass(m,"cat")&&inCat(m,f.cat)).length+")",f.cat):"")+CATS.map(([k,v])=>{const n=cnt("cat",k); return n||f.cat===k?opt(k,v+" ("+n+")",f.cat):"";}).join("")+'</select></label>'+
   '<label><span>Series</span><select data-f="series">'+opt("all","All series",f.series)+Object.entries(SERIES).map(([k,v])=>opt(k,v[2]+" "+v[0].replace(" Series","")+" ("+cnt("series",k)+")",f.series)).join("")+'</select></label>'+
   '<label><span>Availability</span><select data-f="state">'+opt("all","Any",f.state)+["available_now","arriving","special_order","upcoming_sourcing","notify","sold"].map(k=>{const n=cnt("state",k); return n||f.state===k?opt(k,STATES[k].lab+" ("+n+")",f.state):"";}).join("")+'</select></label>'+
   '<label><span>Fuel</span><select data-f="fuel">'+opt("all","Any",f.fuel)+[["gas","Gas"],["diesel","Diesel"],["electric","Electric"]].map(([k,l])=>{const n=MODELS.filter(m=>pass(m,"fuel")&&fuelOf(m)===k).length; return n||f.fuel===k?opt(k,l+" ("+n+")",f.fuel):"";}).join("")+'</select></label>'+
   '<label><span>Price up to</span><select data-f="max">'+opt("all","Any price",f.max)+[2500,5000,10000,15000,25000].map(v=>{const n=MODELS.filter(m=>pass(m,"max")&&typeof m.price==="number"&&m.price<=v).length; return opt(String(v),"$"+v.toLocaleString("en-US")+" ("+n+")",f.max);}).join("")+'</select></label>'+
   '<label><span>Sort</span><select data-f="sort">'+opt("rec","Recommended",f.sort)+opt("plh","Price: low to high",f.sort)+opt("phl","Price: high to low",f.sort)+opt("name","Name",f.sort)+'</select></label>';
  const ss=$("cat-series"); if(ss) ss.innerHTML=Object.entries(SERIES).map(([k,v])=>'<button type="button" class="sbox ser-'+k+'" data-sser="'+k+'" aria-pressed="'+(f.series===k)+'"><span class="sb-st">'+STARS(k)+'</span><b>'+E(v[0].replace(" Series",""))+'</b><span class="sb-d">'+E(v[1])+'</span><span class="sb-n">'+cnt("series",k)+' products</span></button>').join("")+'<p class="sb-note">Choose by job and capability, not quality. Every machine meets the same SCE safety and quality standard.</p>';
  { const fl=$("cat-filters"); if(fl&&!$("cat-q")){ const w=document.createElement("div"); w.className="cqbox"; w.innerHTML='<label for="cat-q" class="sr">Search the showroom</label><input id="cat-q" type="search" placeholder="Search models, brands or jobs" autocomplete="off" enterkeyhint="search">'; fl.parentNode.insertBefore(w,fl);
      $("cat-q").addEventListener("input",ev=>{ f.q=ev.target.value; drawShow(); }); } if($("cat-q")&&$("cat-q").value!==(f.q||"")) $("cat-q").value=f.q||""; }
  // Rob Dec 17 11:41: on a category page the filters sit behind one compact Filter button (opens in place, no pop-up)
  { const fl=$("cat-filters"), on=f.cat!=="all"; let fb=$("cat-fbtn");
    if(fl&&!fb){ fb=document.createElement("button"); fb.type="button"; fb.id="cat-fbtn"; fb.className="cfbtn"; fb.setAttribute("aria-controls","cat-filters"); fl.parentNode.insertBefore(fb,fl); }
    if(fb){ const act=["series","state","fuel","max"].filter(k=>f[k]&&f[k]!=="all").length+(f.sort&&f.sort!=="rec"?1:0);
      fb.hidden=!on; fb.setAttribute("aria-expanded",String(!on||fOpen)); fb.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg>Filter'+(act?' <span class="cnum">'+act+'</span>':'')+(on&&fOpen?' <span class="cfx" aria-hidden="true">✕</span>':'');
      fl.hidden=on&&!fOpen; } }
  const thinM=m=>!showThin&&m.availability.state==="notify"&&!(m.photos&&m.photos[0]&&m.photos[0].url)&&!(m.specs&&m.specs.length);
  const ct=$("cat-tiles"), onCat=f.cat!=="all"; if(ct) ct.classList.toggle("chips",onCat); if($("cat-series")) $("cat-series").hidden=onCat;
  // Rob Dec 17 (iPhone): on a category page the big tiles looked like "all items" – show the products first, categories as a small chip row
  if(ct&&onCat){ ct.innerHTML='<button type="button" class="cchip2" data-tcat="'+E(f.cat)+'">All categories</button>'+CATS.map(([k,v])=>{ const n=MODELS.filter(m=>m.category===k&&!thinM(m)).length; if(!n) return "";
     const on=inCat({category:k},f.cat); return '<button type="button" class="cchip2'+(on?' on':'')+'" data-tcat="'+E(k)+'" aria-pressed="'+on+'">'+E(v)+' <span>'+n+'</span></button>'; }).join(""); }
  else if(ct){ ct.innerHTML=CATS.map(([k,v])=>{ const ms=MODELS.filter(m=>m.category===k&&!thinM(m)); if(!ms.length) return "";
     const ph=ms.find(m=>m.photos&&m.photos[0]&&m.photos[0].url&&m.availability.state==="available_now")||ms.find(m=>m.photos&&m.photos[0]&&m.photos[0].url), pr=ms.filter(m=>typeof m.price==="number").map(m=>m.price), st=ms.filter(m=>m.availability.state==="available_now").length;
     return '<button type="button" class="ctile'+(f.cat===k?' on':'')+'" data-tcat="'+E(k)+'" aria-pressed="'+(f.cat===k)+'"><span class="ctph">'+(ph?modelPic(ph).replace('<span class="xmp">Example photo</span>',''):'<span class="noph ctico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 17h13l2-5h3v5"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></svg></span>')+'</span><b>'+E(v)+'</b><span>'+ms.length+(ms.length===1?' product':' products')+(st?' · '+st+' in stock':'')+'</span>'+(pr.length?'<span class="ctfrom">From '+$$(Math.min(...pr))+'</span>':'<span class="ctfrom">Price on request</span>')+'</button>'; }).join(""); }
  // Credible-first (Rob Dec 17 #3): models we can't offer now AND have no verified photo/specs stay out of the default view.
  const thin=m=>m.availability.state==="notify"&&!(m.photos&&m.photos[0]&&m.photos[0].url)&&!(m.specs&&m.specs.length);
  const all=MODELS.filter(m=>pass(m)).sort(sortFn), hidden=all.filter(thin).length;
  const list=(showThin||f.state==="notify"||f.state==="sold"||(f.q&&f.q.trim()))?all:all.filter(m=>!thin(m)), act=["cat","series","state","fuel","max"].filter(k=>f[k]!=="all").length+(f.q&&f.q.trim()?1:0);
  // Equipment inquiry (Rob Dec 20 15:04/17:55): every showroom view ends with a way to ask for equipment we don't list – same Find-a-machine request as the home page
  const inq='<div class="cinq"><div><b>Looking for different equipment?</b><span>Tell us the machine, attachment or job. We reply personally with a straight answer – no obligation.</span></div><button type="button" class="cact prim" data-act="find" data-m="">Equipment inquiry</button></div>';
  box.innerHTML=list.length?list.map(cardHtml).join("")+inq:'<p class="cempty">Nothing matches these filters yet.</p>'+inq;
  $("cat-n").innerHTML=list.length+(list.length===1?" product":" products")+(hidden?' · <button type="button" class="lnk" data-thin="1">'+(showThin?'Hide':'Show')+' '+hidden+' more we can look for</button>':'')+(act?' · <button type="button" class="lnk" data-reset="1">Clear filters</button>':'');
  const gen=window.sceFeed&&window.sceFeed.generated, gd=gen?new Date(gen):null;   // inventory freshness – straight from RPM's last published feed
  if(gd&&!isNaN(gd)) $("cat-n").insertAdjacentHTML("beforeend",'<span class="csync"> · Stock updated '+E(gd.toLocaleDateString("en-US",{month:"short",day:"numeric"})+", "+gd.toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit"}))+'</span>');
  drawCmpBar(); }
function order(m){ return ["available_now","arriving","special_order","upcoming_sourcing","notify","sold"].indexOf(stKey(m))*100+CATS.findIndex(c=>c[0]===m.category); }
// persistent compare tray (Rob 17:44 #8): stays across showroom, product and item pages for this visit
function drawCmpBar(){ const b=$("cat-cmpbar"); if(!b) return; const v=$("catv"); b.hidden=!cmp.length||!v||v.hidden||location.hash.startsWith("#compare/");
  const ms=cmp.map(id=>MODELS.find(m=>m.modelId===id)).filter(Boolean);
  b.innerHTML='<span class="ctl">Compare <span class="cnum">'+ms.length+'/3</span></span><span class="cchips">'+ms.map(m=>'<span class="cchip">'+E(shortTitle(m))+'<button type="button" data-tcmp="'+E(m.modelId)+'" aria-label="Remove '+E(shortTitle(m))+'">×</button></span>').join("")+'</span>'+
   (ms.length>=2?'<a class="cact prim" href="#compare/'+cmp.map(encodeURIComponent).join(",")+'">Compare '+ms.length+'</a>':'<span class="chint">Pick '+(2-ms.length)+' more</span>'); }

/* ---------- compare by job (Rob Dec 17 #2): same category, grouped by capability series – no quality ranking ---------- */
function capCompare(m){ if(!MACHINE.has(m.category)) return "";
  const peers=MODELS.filter(x=>x.category===m.category); if(peers.length<2) return "";
  const rows=Object.keys(SERIES).map(k=>{ const ms=peers.filter(x=>x.series===k).sort(sortFn); if(!ms.length) return "";
    return '<tr><th scope="row">'+STARS(k)+' <b>'+E(SERIES[k][0].replace(" Series",""))+'</b><span>'+E(SERIES[k][1])+'</span></th><td>'+ms.map(x=>'<a href="#model/'+E(x.modelId)+'"'+(x.modelId===m.modelId?' aria-current="page"':'')+'>'+E(shortTitle(x))+'</a> <span class="cst '+(STATES[x.availability.state]||STATES.notify).cls+'">'+E((STATES[x.availability.state]||STATES.notify).lab)+'</span>'+(typeof x.price==="number"?' <span class="cpx">'+$$(x.price)+'</span>':'')).join("<br>")+'</td></tr>'; }).join("");
  const other=peers.filter(x=>!x.series).length;
  return rows?'<h2>Compare by job</h2><p class="cmu">Same safety and quality standard across every series – pick the series that fits the work.</p><table class="capcmp"><tbody>'+rows+'</tbody></table>'+(other?'<p class="cfine">'+other+' more '+E((CATNAME[m.category]||"").toLowerCase())+' not yet assigned to a series. <a href="#cat/'+E(m.category)+'">See all</a></p>':''):""; }

/* ---------- model page ---------- */
/* ---------- attachments that fit a machine (Rob Dec 17): customers see ONLY Rob-approved pairs from RPM
   (machine.attachments[] and/or attachment.compatibleWith[] – either side, read both ways). No category-based
   suggestions anywhere (Rob Dec 17 11:41) – only pairs Rob approved in RPM. ---------- */
const isAtt=m=>/attachments$/.test(m.category||"");
function fitPartners(m){ const ids=new Set((m.attachments||[]).concat(m.compatibleWith||[]));
  MODELS.forEach(x=>{ if((x.attachments||[]).includes(m.modelId)||(x.compatibleWith||[]).includes(m.modelId)) ids.add(x.modelId); });
  ids.delete(m.modelId); return [...ids].map(id=>MODELS.find(y=>y.modelId===id)).filter(x=>x&&isAtt(x)!==isAtt(m)); }
function fitRow(x,owner){ const st=STATES[x.availability.state]||STATES.notify, inC=CART.some(l=>l.id===x.modelId), can=["available_now","special_order","upcoming_sourcing"].includes(x.availability.state)&&!(x.availability.state==="available_now"&&x.availability.quantity===0);
  return '<li class="fitr"><a class="fitph" href="#model/'+E(x.modelId)+'">'+modelPic(x).replace(/<span class="xmp">[^<]*<\/span>/,'')+'</a><div class="fitb"><a href="#model/'+E(x.modelId)+'"><b>'+E(shortTitle(x))+'</b></a>'+
   '<span class="fitm"><span class="cst '+st.cls+'">'+E(x.unavailable?(x.unavailLabel||'Not currently available'):(x.availability.label||st.lab))+'</span> '+(typeof x.price==="number"?'<span class="cpx">'+$$(x.price)+'</span>':'<span class="cmu">Price on request</span>')+'</span></div>'+
   (owner?'':can?'<button type="button" class="fitadd'+(inC?' done':'')+'" data-act="fitadd" data-m="'+E(x.modelId)+'"'+(inC?' aria-pressed="true"':'')+'>'+(inC?'Added ✓':'Add<span class="fitlong"> to request</span>')+'</button>':'<a class="fitadd alt" href="#model/'+E(x.modelId)+'">Ask</a>')+'</li>'; }
function fitsHtml(m){ const have=fitPartners(m), att=!isAtt(m);
  let h=have.length?'<section class="mfits" aria-label="'+(att?'Attachments for this machine':'Machines this fits')+'"><h2>'+(att?'Attachments for this machine':'Fits these machines')+'</h2>'+
    (att?'<p class="cmu">Add them to the same order request – we confirm fit, options and price with you before anything is ordered.</p>':'')+'<ul class="fitl">'+have.map(x=>fitRow(x)).join("")+'</ul></section>':'';
  return h; }
/* Rob Dec 17 11:41: alternative machines live in their own section, never mixed with attachments.
   "More capable" = same machine category, a higher capability series (Homestead < Landowner < Professional).
   Machines with no series assigned are not ranked; from an unranked machine, ranked ones are shown. */
const SRANK={homestead:1,landowner:2,professional:3};
function moreCapable(cat,series,excl){ const r=SRANK[series]||0;
  return MODELS.filter(x=>x.category===cat&&!excl.includes(x.modelId)&&SRANK[x.series]>r&&x.availability.state!=="notify").sort((a,b)=>SRANK[a.series]-SRANK[b.series]||order(a)-order(b)).slice(0,3); }
function moreCapableHtml(list){ if(!list.length) return "";
  return '<section class="mfits mcap" aria-label="Need a more capable machine?"><h2>Need a more capable machine?</h2><ul class="fitl">'+list.map(x=>'<li class="fitr">'+'<a class="fitph" href="#model/'+E(x.modelId)+'">'+modelPic(x).replace(/<span class="xmp">[^<]*<\/span>/,'')+'</a><div class="fitb"><a href="#model/'+E(x.modelId)+'"><b>'+E(shortTitle(x))+'</b></a><span class="fitm">'+(SERIES[x.series]?'<span class="cser ser-'+x.series+'">'+STARS(x.series)+' '+E(SERIES[x.series][0].replace(" Series",""))+'</span> ':'')+'<span class="cst '+(STATES[x.availability.state]||STATES.notify).cls+'">'+E((STATES[x.availability.state]||STATES.notify).lab)+'</span> '+(typeof x.price==="number"?'<span class="cpx">'+$$(x.price)+'</span>':'')+'</span></div><a class="fitadd alt" href="#model/'+E(x.modelId)+'">View</a></li>').join("")+'</ul></section>'; }
window.sceMoreCapable=function(modelId){ const m=MODELS.find(x=>x.modelId===modelId); return m?moreCapableHtml(moreCapable(m.category,m.series,[m.modelId])):""; };
window.sceFitsFor=function(modelId){ const m=MODELS.find(x=>x.modelId===modelId); return m?fitsHtml(m):""; };
window.sceModelOfItem=function(item){ const m=MODELS.find(x=>(x.inStock||[]).includes(item)); return m?m.modelId:null; };
window.sceFillRel=function(){ const box=$("rel-fit"); if(!box||!ready) return; const mid=window.sceModelOfItem(box.dataset.item);
  box.innerHTML=mid?window.sceFitsFor(mid)+window.sceMoreCapable(mid):""; };
/* Catalog Workshop order mode (Eng 01: catalog[].order = {mode:"quote", deposit:{percent}|{amount}|null}) – sourced-to-order products:
   Request a Quote -> we confirm the quote -> deposit -> we source & deliver. Information only: no deposit or payment is taken online. */
function depText(d){ if(!d) return null; if(typeof d.amount==="number"&&d.amount>0) return "a "+$$(d.amount)+" deposit"; if(typeof d.percent==="number"&&d.percent>0&&d.percent<=100) return "a "+(+d.percent.toFixed(1))+"% deposit"; return null; }
function quoteSteps(m){ const a=m.availability||{};
  return '<h2>How ordering works</h2><ol class="msteps"><li><b>Request a quote</b> – add it to your order request. No payment, no obligation.</li>'+
   '<li><b>We confirm your quote</b>: exact model, engine, options, delivered price and timing'+(a.leadText?' (estimated '+E(a.leadText)+')':'')+'.</li>'+
   (depText(m.order.deposit)?'<li><b>Accept the quote and pay '+E(depText(m.order.deposit))+'</b> – only after you accept, never online here.</li>':'<li><b>Accept the quote.</b> Deposit confirmed in your quote – only after you accept, never online here.</li>')+
   '<li><b>We source it and deliver</b> – free local pickup in Florence, Montana; delivery and freight available by individual quote.</li></ol>'+
''; }
/* ---------- content-first product page (Rob Dec 24, rows 1381/1382: educational layout, distinct SCE design) ----------
   catalog[].content = {benefits:[{t,d,src}], specGroups:[{t,rows:[{n,v,src}]}], notShown, fit:[{name,src,note}], related:[{id,why}],
   resources:[{t,d}], terms:[...], searchTerms:[...]}. Every fact carries its source; facts that are not verified are not sent at all. */
const SRC={plate:["Plate-verified","Read from the machine or engine plate on a unit we own"],owner:["Owner-tested","Checked first-hand by our owner on our own machine"],rpm:["Our records","From our own purchase and sale records"],listing:["From the listing","Taken from the item’s listing – not yet checked by us"],offer:["Our offer","Set by Sweeney Creek Equipment"]};
const srcTag=k=>SRC[k]?'<span class="vsrc vsrc-'+E(k)+'" title="'+E(SRC[k][1])+'">'+E(SRC[k][0])+'</span>':'';
function appsHtml(m){ const L=(m.content&&m.content.applications)||[]; if(!L.length) return "";
  return '<section class="mres" aria-label="Good for"><h2>Good for</h2><ul>'+L.map(x=>'<li><b>'+E(x.t)+'</b>'+(x.note?'<span>'+E(x.note)+'</span>':'')+srcTag(x.src)+'</li>').join("")+'</ul></section>'; }
function benefitsHtml(m){ const b=(m.content&&m.content.benefits)||[]; if(!b.length) return "";
  return '<section class="mben" aria-label="Why this machine"><ul>'+b.slice(0,6).map(x=>'<li><b>'+E(x.t)+'</b><span>'+E(x.d)+'</span>'+srcTag(x.src)+'</li>').join("")+'</ul></section>'; }
function specGroupsHtml(m){ const g=(m.content&&m.content.specGroups)||[]; if(!g.length) return null;
  const one=x=>x.rows.every(r=>r.src===x.rows[0].src)?x.rows[0].src:null;
  const row=(r,hide)=>'<tr><th scope="row">'+E(r.n)+'</th><td>'+E(r.v)+(r.note?'<small>'+E(r.note)+'</small>':'')+'</td><td>'+(hide?'':srcTag(r.src))+'</td></tr>';
  const tb=x=>'<div class="mspg"><table><tbody>'+x.rows.map(r=>row(r,!!one(x))).join("")+'</tbody></table></div>', hd=(x,tag)=>'<'+tag+' class="msph">'+E(x.t)+(one(x)?' '+srcTag(one(x)):'')+'</'+tag+'>';
  const first=g[0], total=g.reduce((n,x)=>n+x.rows.length,0);
  if(total<=5) return '<h2>Key specifications</h2>'+g.map(x=>hd(x,'h3')+tb(x)).join("")+(m.content.notShown?'<p class="cfine"><b>Not shown yet:</b> '+E(m.content.notShown)+' We only list a figure after we read it on a machine plate or a maker’s document. <button type="button" class="lnk" data-act="ask" data-m="'+E(m.modelId)+'">Ask what we know</button></p>':'');
  return '<h2>Key specifications</h2>'+hd(first,'h3')+tb(first)+
   (g.length>1?'<details class="mspd"><summary>All verified specifications ('+total+')</summary>'+g.slice(1).map(x=>hd(x,'h3')+tb(x)).join("")+'</details>':'')+
   (m.content.notShown?'<p class="cfine"><b>Not shown yet:</b> '+E(m.content.notShown)+' We only list a figure after we read it on a machine plate or a maker’s document. <button type="button" class="lnk" data-act="ask" data-m="'+E(m.modelId)+'">Ask what we know</button></p>':''); }
function ownerFitHtml(m){ const L=(m.content&&m.content.fit)||[], N=((m.content&&m.content.notFor)||[]).concat(((m.content&&m.content.fitLimits)||[]).map(x=>({name:x.t,note:x.d,src:x.src}))); if(!L.length&&!N.length) return "";
  if(!L.length) return '<section class="mfits mown" aria-label="Not for"><h2>Not for</h2><ul class="mown-l">'+N.map(x=>'<li><b>'+E(x.name)+'</b>'+srcTag(x.src)+(x.note?'<span>'+E(x.note)+'</span>':'')+'</li>').join("")+'</ul></section>';
  return '<section class="mfits mown" aria-label="Attachments tested on this machine"><h2>Tested attachments</h2><ul class="mown-l">'+L.map(x=>'<li><b>'+E(x.name)+'</b>'+srcTag(x.src)+(x.note?'<span>'+E(x.note)+'</span>':'')+'</li>').join("")+'</ul><p class="cfine">Tested means it mounted and worked on our machine. It is not a rated load or capacity. We confirm fit for your exact machine before you buy.</p>'+(N.length?'<h3>Not for</h3><ul class="mown-l">'+N.map(x=>'<li><b>'+E(x.name)+'</b>'+srcTag(x.src)+(x.note?'<span>'+E(x.note)+'</span>':'')+'</li>').join("")+'</ul>':'')+'</section>'; }
function relatedHtml(m){ const L=((m.content&&m.content.related)||[]).map(r=>({r,x:MODELS.find(y=>y.modelId===r.id)})).filter(o=>o.x); if(!L.length) return "";
  return '<section class="mfits mrel" aria-label="Compare with"><h2>Compare with</h2><ul class="fitl">'+L.map(({r,x})=>{ const st=x.finalState==="sold"?STATES.sold:(STATES[x.availability.state]||STATES.notify);
    return '<li class="fitr"><a class="fitph" href="#model/'+E(x.modelId)+'">'+modelPic(x).replace(/<span class="xmp">[^<]*<\/span>/,'')+'</a><div class="fitb"><a href="#model/'+E(x.modelId)+'"><b>'+E(shortTitle(x))+'</b></a><span class="fitm"><span class="cst '+st.cls+'">'+E(x.finalState?(x.unavailLabel||st.lab):(x.availability.label||st.lab))+'</span></span>'+(r.why?'<span class="mrel-w">'+E(r.why)+'</span>':'')+'</div></li>'; }).join("")+'</ul>'+
   (L.length>=1?'<p class="clinks"><a href="#compare/'+E([m.modelId].concat(L.slice(0,2).map(o=>o.x.modelId)).join(","))+'">Compare side by side</a></p>':'')+'</section>'; }
function resourcesHtml(m){ const c=m.content||{}, r=c.resources||[], t=c.terms||[]; if(!r.length&&!t.length) return "";
  return (r.length?'<section class="mres" aria-label="Owning one"><h2>Owning one</h2><ul>'+r.map(x=>'<li><b>'+E(x.t)+'</b><span>'+E(x.d)+'</span></li>').join("")+'</ul></section>':'')+
   (t.length?'<section class="mterms" aria-label="Sale and support terms"><h2>Sale &amp; support terms</h2><ul>'+t.map(x=>'<li>'+E(x)+'</li>').join("")+'</ul></section>':''); }
function modelPage(id){ const m=MODELS.find(x=>x.modelId===id), box=$("cat-model");
  if(!m){ box.innerHTML='<p class="crumb"><a href="#showroom">← Showroom</a></p><h1>Product not found</h1><p>It may have been removed. <a href="#showroom">Browse the showroom</a>.</p>'; return; }
  const a=m.availability, st=STATES[a.state]||STATES.notify;
  const units=m.inStock.length?'<div class="cunits"><h2>In stock in Florence</h2><ul>'+m.inStock.map(n=>'<li><a href="#item/'+E(n)+'">Item '+E(n)+'</a></li>').join("")+'</ul></div>':'';
  const note=m.incomingOnly?"Already purchased and on its way to Florence. Ask to be notified when it arrives – no commitment and no deposit.":{available_now:"Delivery and freight available by individual quote.",arriving:"This equipment is secured and on its way. Request a reservation and we'll confirm the details with you personally.",
    special_order:(a.toOrder?"Sold out in Florence right now – we can order one for you. ":"")+"Ordered for you. Before anything is ordered we confirm with you the exact model, engine, options and delivered price"+(a.leadText||m.leadText?"; the lead time is an estimate until it is confirmed":"")+". Nothing is charged online.",
    upcoming_sourcing:"We can source this model for you. It is not secured yet: asking is free and nonbinding – no deposit and no delivery date. We confirm availability, price and timing with you before anything is bought.",
    notify:"Not available right now. Leave your details and we'll tell you when one is."}[a.state];
  const fin={sold:"This product has been sold. Ask us about similar equipment.",discontinued:"This product is discontinued and no longer offered. Ask us about alternatives.",parts_only:"Parts and service support only – this product is no longer offered for sale."}[m.finalState];
  box.innerHTML='<p class="crumb"><a href="#showroom">← Showroom</a><span aria-hidden="true">/</span><a href="#cat/'+E(m.category)+'">'+E(CATNAME[m.category]||"")+'</a></p>'+
   '<div class="mgrid'+(/class="noph"/.test(modelPic(m,1))&&!mediaSide(m)?' mnoph':'')+'"><div class="mleft">'+(/class="noph"/.test(modelPic(m,1))?'':'<div class="mph">'+modelPic(m,1).replace('<span class="xmp">Example photo</span>','')+(photoTag(m)?'<span class="ptag">'+E(photoTag(m))+'</span>':'')+(m.promo&&m.promo.badge?'<span class="mrib">'+E(m.promo.badge)+'</span>':'')+'</div>')+(m.photos&&m.photos[0]&&m.photos[0].caption?'<p class="mcap">'+E(m.photos[0].caption)+'</p>':'')+mediaSide(m)+'</div><div class="minfo">'+(m.draft?'<p class="cdraft big">Draft – Catalog Workshop TEST data, not live'+(m.categoryPending?' · category not set yet':'')+'</p>':'')+seriesBadge(m)+'<h1>'+E(m.name)+'</h1>'+(m.maker?'<p class="ccat">'+E(m.maker)+'</p>':'')+(m.subtitle?'<p class="cks big msub">'+E(m.subtitle)+'</p>':(keySpec(m)?'<p class="cks big">'+E(keySpec(m))+'</p>':''))+(m.tagline?'<p class="mtagl">'+E(m.tagline)+'</p>':'')+
   '<div class="mdeal"><div class="mav '+st.cls+'"><b>'+E(avText(m))+'</b><p>'+E(fin||note)+'</p></div>'+promoHtml(m)+(m.finalState?'':'<div class="crow big">'+priceHtml(m)+'<span class="mstag '+st.cls+'">'+E(shortLab(m))+'</span>'+qtyHtml(m)+'</div>')+'<div class="macts">'+actions(m)+'</div></div>'+
   '<p class="clinks"><button type="button" class="lnk" data-tcmp="'+E(m.modelId)+'" aria-pressed="'+cmp.includes(m.modelId)+'"'+(cmp.length>=3&&!cmp.includes(m.modelId)?' disabled':'')+'>'+(cmp.includes(m.modelId)?'Comparing ✓ (tap to remove)':'Add to compare')+'</button></p>'+
   benefitsHtml(m)+(specGroupsHtml(m)||
   (m.specs&&m.specs.length?'<h2>Key specifications</h2><ul class="mspec">'+m.specs.slice(0,12).map(s=>'<li>'+E(s)+'</li>').join("")+'</ul>'+(m.specSource&&!/RPM/.test(m.specSource)?'<p class="cfine">Specifications as stated by the '+E(m.specSource.toLowerCase())+'; we confirm each machine before sale.</p>':''):'<h2>Key specifications</h2><p class="cmu">Full specifications are being verified. <button type="button" class="lnk" data-act="quote" data-m="'+E(m.modelId)+'">Ask us for the spec sheet</button></p>'))+
   (m.description&&m.description.length?'<h2>About this machine</h2>'+(Array.isArray(m.description)?m.description:String(m.description).split(/\n\s*\n/)).map((x,i)=>i===0&&m.demo?'<p class="mlead">'+E(x)+'</p>':'<p>'+E(x)+'</p>').join(""):"")+
   (m.facts&&m.facts.length?'<h2>Confirmed details</h2><dl class="mfacts">'+m.facts.map(([k,v])=>'<dt>'+E(k)+'</dt><dd>'+E(v)+'</dd>').join("")+'</dl>':"")+
   (m.order&&m.order.mode==="quote"&&a.state!=="available_now"&&a.state!=="arriving"&&!m.finalState?quoteSteps(m):a.state==="special_order"?'<h2>How ordering works</h2><ol class="msteps"><li><b>Add it to your order request</b> – no payment, no obligation.</li><li><b>We confirm with you</b> the exact model, engine, options, delivered price and timing.</li><li><b>You decide.</b> Only then do we order it'+(a.leadText?' – estimated '+E(a.leadText):'')+'.</li><li><b>Free local pickup in Florence, Montana.</b> Delivery and freight available by individual quote.</li></ol>'+(m.demo?'<p class="cfine">Want to try one first? Our demonstration machine is in Florence, Montana – <button type="button" class="lnk" data-act="demo" data-m="'+E(m.modelId)+'">schedule a demo</button>.</p>':''):"")+
   units+(m.finalState?'':'<p class="mship"><b>Pickup, delivery &amp; shipping:</b> free local pickup in Florence, Montana, by appointment. Delivery and freight available by individual quote. <a href="./#shipping">See your options</a> · <button type="button" class="lnk" data-act="freight" data-m="'+E(m.modelId)+'">Ask about delivery to your ZIP</button></p>')+(typeof window.SCE_EDIT==="function"?window.SCE_EDIT(m):"")+fitsHtml(m)+appsHtml(m)+ownerFitHtml(m)+relatedHtml(m)+moreCapableHtml(moreCapable(m.category,m.series,[m.modelId]))+(capCompare(m)?'<details class="cjob"><summary>Compare by job</summary>'+capCompare(m).replace(/^<h2>Compare by job<\/h2>/,'')+'</details>':'')+'</div></div>';
  try{ document.title=m.name+" – Sweeney Creek Equipment"; }catch(e){} }

/* ---------- buy screen (Rob Dec 15 23:10: purchasing separate from the product page, minimal scrolling) ---------- */
function buyPage(id){ const m=MODELS.find(x=>x.modelId===id), box=$("cat-model");
  if(!m||!window.SCEOrder){ box.innerHTML='<p class="crumb"><a href="#showroom">← Showroom</a></p><h1>Product not found</h1>'; return; }
  box.innerHTML='<div class="bwrap"><p class="crumb"><a href="#model/'+E(m.modelId)+'">← Back to product</a></p>'+
   '<div class="bhead"><span class="bph">'+modelPic(m).replace(/<span class="xmp">.*?<\/span>/,'')+'</span>'+'<div><b>'+E(shortTitle(m))+'</b><span>'+priceHtml(m)+'</span></div></div><div id="cat-order"></div></div>';
  window.SCEOrder.mount(m,$("cat-order"),{PAY_ON,CHECKOUT:CHECKOUT_URL,MACHINE,CT,save:saveRecord});
  try{ document.title="Buy – "+m.name+" – Sweeney Creek Equipment"; }catch(e){} }

/* ---------- compare ---------- */
function comparePage(ids){ const ms=ids.map(id=>MODELS.find(m=>m.modelId===id)).filter(Boolean), box=$("cat-model");
  if(ms.length<2){ box.innerHTML='<p class="crumb"><a href="#showroom">← Showroom</a></p><h1>Pick two or three products to compare</h1>'; return; }
  const rows=[["Series",m=>m.series?SERIES[m.series][0]:"Not assigned yet"],["Best for",m=>m.series?SERIES[m.series][1]:"–"],["Category",m=>CATNAME[m.category]||"–"],["Availability",m=>m.finalState==="sold"?"Sold":avText(m)],["Price",m=>typeof m.price==="number"?$$(m.price):"Quoted"],["Fuel",m=>m.fuel?m.fuel[0].toUpperCase()+m.fuel.slice(1):"–"]];
  const SP=m=>(m.content&&m.content.specGroups)?m.content.specGroups.flatMap(g=>g.rows.map(r=>r.n+": "+r.v)):(m.specs||[]), nspec=Math.max(...ms.map(m=>SP(m).length));
  box.innerHTML='<p class="crumb"><a href="#showroom">← Showroom</a></p><h1>Compare</h1><div class="ctab"><table><thead><tr><th scope="col"><span class="sr">Feature</span></th>'+ms.map(m=>'<th scope="col"><a href="#model/'+E(m.modelId)+'">'+E(m.name)+'</a></th>').join("")+'</tr></thead><tbody>'+
   rows.map(([l,fn])=>'<tr><th scope="row">'+l+'</th>'+ms.map(m=>'<td>'+E(fn(m))+'</td>').join("")+'</tr>').join("")+
   (nspec?'<tr><th scope="row">Specifications</th>'+ms.map(m=>'<td>'+(SP(m).length?'<ul>'+SP(m).slice(0,14).map(s=>'<li>'+E(s)+'</li>').join("")+'</ul>':(m.specsPending?'Being verified':'–'))+'</td>').join("")+'</tr>':'')+
   '</tbody></table></div>'; }


/* ---------- order request cart – NO payment (Rob Dec 17): special-order and sourcing products, one request ---------- */
const CARTKEY="sce-req"; function cartLoad(){ try{ const v=JSON.parse(localStorage.getItem(CARTKEY)||"[]"); return Array.isArray(v)?v.filter(x=>x&&x.id).slice(0,20):[]; }catch(e){ return []; } }
let CART=cartLoad(); function cartSave(){ try{ localStorage.setItem(CARTKEY,JSON.stringify(CART)); }catch(e){} drawCartBar(); }
function cartAdd(id){ const l=CART.find(x=>x.id===id); if(l) l.q=Math.min(9,l.q+1); else CART.push({id,q:1}); cartSave(); }
function cartLines(){ return CART.map(l=>({l,m:MODELS.find(x=>x.modelId===l.id)})).filter(x=>x.m); }
function drawCartBar(){ let b=$("cat-cartbar"); const n=cartLines().reduce((a,x)=>a+x.l.q,0);
  if(!b){ b=document.createElement("a"); b.id="cat-cartbar"; b.href="#request"; b.className="ccart"; document.body.appendChild(b); }
  b.hidden=!n||location.hash==="#request"; b.innerHTML='Order request <span class="cnum">'+n+'</span> · Review'; }
function cartPage(){ const box=$("cat-model"), L=cartLines();
  if(!L.length){ box.innerHTML='<p class="crumb"><a href="#showroom">← Showroom</a></p><h1>Your order request</h1><p>Nothing added yet. Special-order and sourced machines have an <b>Add to order request</b> button.</p><p><a class="cact prim" href="#showroom">Browse the showroom</a></p>'; return; }
  const priced=L.filter(x=>typeof x.m.price==="number"), est=priced.reduce((a,x)=>a+x.m.price*x.l.q,0), allPriced=priced.length===L.length;
  box.innerHTML='<p class="crumb"><a href="#showroom">← Keep browsing</a></p><h1>Your order request</h1>'+
   '<p class="cmu">No payment is taken. We confirm the exact model, options, delivered price and timing with you personally before anything is ordered.</p>'+
   '<ul class="rqlist">'+L.map(({l,m})=>'<li><a href="#model/'+E(m.modelId)+'">'+E(shortTitle(m))+'</a><span class="cst '+(STATES[m.availability.state]||STATES.notify).cls+'">'+E(shortLab(m))+'</span>'+
     '<span class="rqp">'+(typeof m.price==="number"?$$(m.price)+(l.q>1?' × '+l.q:''):'Price confirmed with you')+'</span>'+(m.availability.leadText?'<span class="rql">Estimated '+E(m.availability.leadText)+'</span>':'')+(offerText(m)?'<span class="rqo">'+E(offerText(m))+'</span>':'')+
     '<span class="rqq"><button type="button" class="lnk" data-rq="-" data-m="'+E(m.modelId)+'" aria-label="One less">−</button> '+l.q+' <button type="button" class="lnk" data-rq="+" data-m="'+E(m.modelId)+'" aria-label="One more">+</button> <button type="button" class="lnk" data-rq="x" data-m="'+E(m.modelId)+'">Remove</button></span></li>').join("")+'</ul>'+
   (priced.length?'<p class="rqt"><b>'+(allPriced?'Estimated total':'Estimated total of priced items')+': '+$$(est)+'</b> + delivery if you want it · no sales tax in Montana</p>':'')+
   '<form class="cform rqform" novalidate><fieldset class="cful"><legend>Pickup or delivery</legend><label class="cchk"><input type="radio" name="ful" value="Pickup in Florence, MT" checked> Free pickup in Florence, Montana</label>'+
   '<label class="cchk"><input type="radio" name="ful" value="Local delivery (≤100 road miles) – quote"> Delivery – by individual quote</label><label class="cchk"><input type="radio" name="ful" value="Freight – quote"> Freight – farther away, we quote a carrier</label></fieldset>'+
   '<label>ZIP code <span class="cmu">(needed for delivery or freight)</span><input name="z" inputmode="numeric" autocomplete="postal-code" maxlength="10"></label>'+
   '<label>Your name<input name="n" autocomplete="name" required></label><label>Phone or email<input name="c" autocomplete="email" required></label>'+
   '<label>What will you use it for? <span class="cmu">(optional)</span><input name="u" placeholder="e.g. moving gravel, clearing brush, pallets"></label>'+
   '<label>Notes <span class="cmu">(options, attachments, timing)</span><textarea name="t" rows="3"></textarea></label>'+
   '<label class="cchk"><input type="checkbox" name="ok" required> You may contact me about this request.</label><p class="cerr" role="alert" hidden></p>'+
   '<div class="cfbtn"><button type="submit" class="cact prim">Send order request – no payment</button></div></form>';
  const fm=box.querySelector("form");
  fm.addEventListener("submit",async ev=>{ ev.preventDefault(); const v=n=>(fm.elements[n]&&fm.elements[n].value||"").trim(), ful=(fm.querySelector("input[name=ful]:checked")||{}).value||"", er=fm.querySelector(".cerr");
    if(!v("n")||!v("c")||!fm.elements.ok.checked){ er.textContent="Please add your name, a phone or email, and tick the box."; er.hidden=false; return; }
    if(!/^Pickup/.test(ful)&&!/^\d{5}/.test(v("z"))){ er.textContent="Please add your ZIP code so we can quote delivery."; er.hidden=false; fm.elements.z.focus(); return; }
    const btn=fm.querySelector("button[type=submit]"); btn.disabled=true; btn.textContent="Sending…";
    const ref=fm.dataset.ref||(fm.dataset.ref=refCode()), lines=cartLines().map(({l,m})=>({modelId:m.modelId,name:m.name,qty:l.q,state:m.availability.state,price:typeof m.price==="number"?m.price:null}));
    const rec={requestId:ref,receivedAt:new Date().toISOString(),env:"preview-test",kind:"Order request (no payment)",catalogId:lines.map(x=>x.modelId).join(" "),productName:lines.map(x=>x.name+(x.qty>1?" ×"+x.qty:"")).join("; "),
      availabilityState:lines.map(x=>x.state).join(" "),rpmItemIds:"",customerName:v("n"),customerContact:v("c"),zip:v("z"),notes:(()=>{ const o=cartLines().map(({m})=>offerText(m)).filter(Boolean); return (v("u")?"Use: "+v("u")+(o.length||v("t")?" | ":""):"")+(o.length?"Offer shown: "+o.join(" / ")+(v("t")?" | ":""):"")+v("t"); })(),consent:"yes",source:"SCE406 order request (test site)",fulfillment:ful,
      quantity:lines.reduce((a,x)=>a+x.qty,0),subtotal:priced.length?est:"",total:"",status:"new",paymentMethod:"none – request only",lines:JSON.stringify(lines)};
    if(PREVIEW_ONLY){ window.sceLastRequest={ref,kind:"order-request",preview:true,saved:false};   // E05 C-E05-0026 (1): a preview never says "sent"
      box.innerHTML='<h1>Preview – nothing was sent</h1><p>On the live site this order request would go to Sweeney Creek Equipment with reference <b>'+E(ref)+'</b>. In this preview nothing is sent, saved or charged, and your list is kept.</p><pre class="creq">'+E("Order request "+ref+" (no payment)\n"+lines.map(x=>"- "+x.name+" × "+x.qty).join("\n")+"\nHow: "+ful+(v("u")?"\nUse: "+v("u"):"")+(v("t")?"\nNotes: "+v("t"):""))+'</pre><p><a class="cact prim" href="#showroom">Back to the showroom</a></p>'; return; }
    const r=await saveRecord(rec).catch(()=>({ok:false}));
    const body=("Order request "+ref+" (no payment)\n"+lines.map(x=>"- "+x.name+" × "+x.qty+(x.price!=null?" @ $"+x.price.toLocaleString("en-US"):"")).join("\n")+"\nHow: "+ful+(v("u")?"\nUse: "+v("u"):"")+(v("z")?"\nZIP: "+v("z"):"")+"\nName: "+v("n")+"\nContact: "+v("c")+(v("t")?"\nNotes: "+v("t"):""))+"\nLead source: "+LEAD;
    window.sceLastRequest={ref,kind:"order-request",lines,saved:!!r.ok};
    if(r.ok){ CART=[]; cartSave(); box.innerHTML='<h1>Order request sent</h1><p>Reference <b>'+E(ref)+'</b>. We reply personally, usually within one business day, to confirm the exact model, options, delivered price and timing. <b>Nothing was charged.</b></p><pre class="creq">'+E(body)+'</pre><p><a class="cact prim" href="#showroom">Back to the showroom</a></p>'; return; }
    btn.disabled=false; btn.textContent="Send order request – no payment";
    box.querySelector(".rqform").insertAdjacentHTML("afterend",'<div class="cform"><p><b>Couldn\'t send online.</b> Tap to send it by text or email instead – your request is filled in. Nothing is charged.</p><div class="cfbtn"><a class="cact prim" href="sms:'+E(CT.text||"")+'?&body='+encodeURIComponent(body)+'">Send by text</a><a class="cact" href="mailto:'+E(CT.email||"")+'?subject='+encodeURIComponent("Order request "+ref)+'&body='+encodeURIComponent(body)+'">Send by email</a></div></div>'); }); }
// approved-attachment "Add to request" works on model pages AND inventory item pages (Rob Dec 17)
document.addEventListener("click",ev=>{ const t=ev.target.closest&&ev.target.closest('[data-act="fitadd"]'); if(!t) return; ev.preventDefault();
  if(!CART.some(l=>l.id===t.dataset.m)) cartAdd(t.dataset.m); t.textContent="Added ✓"; t.classList.add("done"); t.setAttribute("aria-pressed","true"); });
document.addEventListener("click",ev=>{ const b=ev.target.closest("[data-rq]"); if(!b) return; const l=CART.find(x=>x.id===b.dataset.m); if(!l) return;
  if(b.dataset.rq==="+") l.q=Math.min(9,l.q+1); else if(b.dataset.rq==="-") l.q=Math.max(1,l.q-1); else CART=CART.filter(x=>x!==l); cartSave(); cartPage(); });
/* ---------- nonbinding request form ---------- */
const KIND={availability:["Request availability","Availability request"],quote:["Request a quote","Quote request"],reserve:["Request a reservation","Reservation request (nonbinding)"],interest:["Request this machine","Interest – sourcing request (nonbinding)"],
  notify:["Notify me","Notify-me request"],similar:["Request a similar machine","Similar-machine request"],find:["Find a machine","Find-a-machine request"],freight:["Freight quote","Freight quote request"],demo:["Schedule a demo","Demo request"],ask:["Ask a question","Quote request"]};
window.sceFind=()=>openForm("find","","");
// Pickup, Delivery & Shipping section (Rob Dec 20 08:19): expandable options + ZIP-based inquiry through the existing freight-quote request (no rates, no commitment)
window.sceShip=()=>openForm("freight","","");
document.addEventListener("click",ev=>{ const b=ev.target.closest&&ev.target.closest("#ship-open,#ship-ask"); if(!b) return;
  if(b.id==="ship-ask"){ window.sceShip(); return; }
  const p=document.getElementById("ship-more"), open=p.hidden; p.hidden=!open; b.setAttribute("aria-expanded",String(open)); if(open) p.querySelector("summary").focus(); });   // Rob Dec 18: was titled "Notify me" – it is a sourcing request
window.sceFamilyModel=fam=>{ const m=MODELS.find(x=>x.family===fam); return m?{id:m.modelId,name:m.name}:null; };   // home sourcing cards open the full product page   // home "Find a machine": structured request (model/options, qty, timing, budget, ZIP)
window.sceRequest=(kind,item,title)=>{ const m=MODELS.find(x=>(x.inStock||[]).includes(item));
  if(kind==="order"&&m){ window.__sceOrderUnit=item; location.hash="#buy/"+m.modelId; return; } openForm(kind,m?m.modelId:"",m?null:(title+" (item "+item+")")); };
function refCode(){ return "R-"+(TEST_SITE?"TEST":"")+Date.now().toString(36).toUpperCase().slice(-6); }
/* Close any request pop-up from a phone (Rob Dec 20: no way out on iPhone): ✕ at top, tap outside, or phone Back. */
function dlgOpen(d){ if(!d.open) d.showModal(); if(d.dataset.wired) { try{ history.pushState({sceDlg:1},""); }catch(e){} return; } d.dataset.wired="1";
  d.addEventListener("click",ev=>{ if(ev.target.closest&&ev.target.closest("[data-x2]")) { d.close(); return; } if(ev.target===d){ const r=d.getBoundingClientRect(); if(ev.clientY<r.top||ev.clientY>r.bottom||ev.clientX<r.left||ev.clientX>r.right) d.close(); } });
  d.addEventListener("close",()=>{ try{ if(history.state&&history.state.sceDlg) history.back(); }catch(e){} });
  window.addEventListener("popstate",()=>{ if(d.open) d.close(); });
  try{ history.pushState({sceDlg:1},""); }catch(e){} }
function openForm(kind,id,label){ const m=MODELS.find(x=>x.modelId===id), d=$("cat-dlg"); let k=KIND[kind]||KIND.quote;
  const ra=kind==="notify"&&m&&!m.incomingOnly&&!m.finalState; if(ra) k=["Request availability",KIND.notify[1]];   // Rob Dec 24 (row 1382): same request record as before, clearer wording
  const what=m?m.name:(label||"");
  const extra=(kind==="availability"||ra)?'<p class="cfine">We don’t have this model in stock or a confirmed way to get one right now. Asking is free and nonbinding – no price, date or availability is promised. We reply personally.</p>'
   :kind==="similar"?'<p class="cfine">This machine has been sold. Tell us what you need it for and we’ll look for a similar one – free and nonbinding, no price or date promised.</p>'
   :kind==="interest"?'<p class="cfine">Free and nonbinding. This model is not secured yet – no deposit, price lock or delivery date is promised. We contact you only if we secure one.</p>'
   :kind==="reserve"?'<p class="cfine">Nonbinding. No payment is taken online. We confirm availability, price and timing with you personally.</p>'
   :kind==="freight"?'<p class="cfine">We reply with a freight estimate for your ZIP code. Pickup in Florence, Montana is always welcome.</p>':'';
  d.innerHTML='<form method="dialog" class="cform" novalidate><h2>'+E(k[0])+'</h2>'+(what?'<p class="cfor">'+E(what)+'</p>':'')+(offerText(m)?'<p class="coffer">'+E(offerText(m))+'</p>':'')+extra+
   '<label>Your name<input name="n" autocomplete="name" required></label><label>Phone or email<input name="c" autocomplete="email" required></label>'+
   (kind==="ask"?'':'<fieldset class="cful"><legend>How would you like it?</legend><label class="cchk"><input type="radio" name="ful" value="Pickup in Florence, MT"'+(kind==="freight"?'':' checked')+'> Pick up in Florence, Montana</label><label class="cchk"><input type="radio" name="ful" value="Delivery – freight quote"'+(kind==="freight"?' checked':'')+'> Deliver it – send me a freight quote</label></fieldset>'+
   '<label>ZIP code<input name="z" inputmode="numeric" autocomplete="postal-code" maxlength="10"></label>'+(what?'':'<label>What are you looking for?<input name="w" required></label>')+
   (/^(interest|notify|find|availability|quote|reserve|similar)$/.test(kind)?'<label>What will you use it for?<input name="u" placeholder="e.g. moving gravel, clearing brush, pallets"></label>'+'<div class="cx2"><label>Options or attachments wanted<input name="o" placeholder="e.g. diesel, auger, 6 seats"></label><label>Quantity<input name="q" type="number" min="1" max="99" value="1" inputmode="numeric"></label></div><div class="cx2"><label>When do you need it?<select name="tm"><option value="">Choose…</option><option>As soon as possible</option><option>Within 1 month</option><option>1–3 months</option><option>3–6 months</option><option>Just researching</option></select></label><label>Budget (optional)<input name="b" inputmode="decimal" placeholder="$"></label></div>':''))+(kind==="ask"?'<label>Your question<textarea name="t" rows="4" required></textarea></label>':'<label>Notes<textarea name="t" rows="3"></textarea></label>')+'<label class="cchk"><input type="checkbox" name="ok" required> You may contact me about this request.</label>'+
   '<p class="cerr" role="alert" hidden>Please fill in your name, a phone or email and the consent box.</p>'+
   '<div class="cfbtn">'+(PREVIEW_ONLY?'<button type="submit" class="cact prim" value="preview">Send request</button><button type="button" class="cact" data-x="1">Cancel</button></div></form>':(INTAKE.ok?'<button type="submit" class="cact prim" value="rpm">Send test request to RPM</button>':intakeBase()?'<button type="submit" class="cact prim" value="rpm">Send request</button>':'')+'<button type="submit" class="cact'+(INTAKE.ok||CHECKOUT_URL?'':' prim')+'" value="text">Send by text</button><button type="submit" class="cact" value="email">Send by email</button><button type="button" class="cact" data-x="1">Cancel</button></div></form>');
  d.insertAdjacentHTML("afterbegin",'<button type="button" class="cdlgx" aria-label="Close" data-x2="1">✕</button>'); dlgOpen(d); const fm=d.querySelector("form"); fm.querySelector("input").focus();
  d.querySelector("[data-x]").onclick=()=>d.close();
  fm.addEventListener("submit",ev=>{ ev.preventDefault(); const v=n=>(fm.elements[n]&&fm.elements[n].value||"").trim();
    const ful=(fm.querySelector('input[name=ful]:checked')||{}).value||"";
    if(!v("n")||!v("c")||!fm.elements.ok.checked||(kind==="ask"&&!v("t"))||(!what&&!v("w"))||(/Delivery/.test(ful)&&!/^\d{5}/.test(v("z")))){ const er=fm.querySelector(".cerr"); er.textContent=/Delivery/.test(ful)&&!/^\d{5}/.test(v("z"))?"Please add your ZIP code so we can quote freight.":"Please fill in your name, a phone or email and the consent box."; er.hidden=false; return; }
    fm.dataset.ful=ful;
    if(!fm.dataset.det){ const dt=[["Use",v("u")],["Options",v("o")],["Quantity",v("q")],["Timing",v("tm")],["Budget",v("b")]].filter(x=>x[1]&&!(x[0]==="Quantity"&&x[1]==="1")).map(x=>x[0]+": "+x[1]).join(" · ");
      if(dt&&fm.elements.t){ fm.elements.t.value=(dt+(v("t")?"\n"+v("t"):"")); } fm.dataset.det="1"; }
    const ref=fm.dataset.ref||(fm.dataset.ref=refCode()), how=(ev.submitter&&ev.submitter.value)||"text";
    if(PREVIEW_ONLY){ const sum=k[1]+" "+ref+"\n"+(what?"Product: "+what:"Looking for: "+v("w"))+(v("t")?"\nNotes: "+v("t"):"");
      window.sceLastRequest={ref,kind,modelId:m?m.modelId:null,preview:true};
      d.innerHTML='<div class="cform"><h2>Preview – nothing was sent</h2><p>On the live site this request would go to Sweeney Creek Equipment with reference <b>'+E(ref)+'</b>. In this preview nothing is sent, saved or charged.</p><pre class="creq">'+E(sum)+'</pre><div class="cfbtn"><button type="button" class="cact prim" data-x="1">Close</button></div></div>';
      d.querySelector("[data-x]").onclick=()=>d.close(); return; }
    if(how==="rpm"){ saveToIntake(fm,d,k,m,what,ref,v); return; }
    const body=(k[1]+" "+ref+"\n"+(what?"Product: "+what+(m?" ("+m.modelId+")":"")+"\n":"Looking for: "+v("w")+"\n")+"How: "+(fm.dataset.ful||"")+"\nName: "+v("n")+"\nContact: "+v("c")+(v("z")?"\nZIP: "+v("z"):"")+(v("t")?"\nNotes: "+v("t"):""))+"\nLead source: "+LEAD;
    const url=how==="email"?"mailto:"+CT.email+"?subject="+encodeURIComponent(k[1]+" "+ref+(what?" – "+what:""))+"&body="+encodeURIComponent(body):"sms:"+CT.text+"?&body="+encodeURIComponent(body);
    // Inside the Claude app a page can't open Messages/Mail by itself (Rob Dec 15): show a real link the customer taps, plus copy + our number/email.
    const app=how==="email"?"Email":"Messages", alt=how==="email"?"sms:"+CT.text+"?&body="+encodeURIComponent(body):"mailto:"+CT.email+"?subject="+encodeURIComponent(k[1]+" "+ref)+"&body="+encodeURIComponent(body);
    d.innerHTML='<div class="cform"><h2>One more tap</h2><p>Tap <b>Open '+app+'</b>, then press send. Reference <b>'+E(ref)+'</b>.</p>'+
     '<div class="cfbtn"><a class="cact prim" href="'+E(url)+'" target="_blank" rel="noopener">Open '+app+'</a><a class="cact" href="'+E(alt)+'" target="_blank" rel="noopener">Use '+(how==="email"?"text":"email")+' instead</a><button type="button" class="cact" data-copy="1">Copy request</button></div>'+
     '<p class="cfine">If nothing opens, copy the request and send it to '+E(CT.phone||"406-646-6225")+' or '+E(CT.email)+'. Nothing is reserved or charged until we confirm with you.</p><pre class="creq">'+E(body)+'</pre><div class="cfbtn"><button type="button" class="cact" data-x="1">Close</button></div></div>';
    d.querySelector("[data-copy]").onclick=ev2=>{ const b2=ev2.currentTarget; try{ navigator.clipboard.writeText(body).then(()=>{b2.textContent="Copied ✓";},()=>{b2.textContent="Select the text below";}); }catch(e){ b2.textContent="Select the text below"; } };
    d.querySelector("[data-x]").onclick=()=>d.close(); d.insertAdjacentHTML("afterbegin",'<button type="button" class="cdlgx" aria-label="Close" data-x2="1">✕</button>'); window.sceLastRequest={ref,kind,modelId:m?m.modelId:null,url}; }); }

/* ---------- TEST intake: Showroom -> private Google Sheet -> RPM (Eng 01 reads it) ----------
   Works only inside the Claude preview for a viewer whose Google Sheets connector can open the sheet (Rob).
   Exactly once: one reference per form, button locked while saving, and the sheet is checked for the reference first. */
const INTAKE={id:"1g-IDwQ5D5Xhww-HPPA-eLacj4bB21yGnQxlvx__Kp1U",ok:false,mcp:null,db:null};
// Two stores (Rob Dec 15: the phone said "not available"): the preview's own owner-only database (works in the Claude app, no connector),
// plus the private Google Sheet when the viewer's Google Sheets connector answers. Same reference in both -> never two requests.
(async()=>{ try{ if(!window.claude||!window.claude.use) return;
  window.claude.use("db").then(d=>{ if(d){ INTAKE.db=d; INTAKE.ok=true; } }).catch(()=>{});
  window.claude.use("mcp").then(m=>{ if(m){ INTAKE.mcp=m; INTAKE.ok=true; } }).catch(()=>{}); }catch(e){} })();
const T=x=>"'"+String(x==null?"":x).replace(/^[=+\-@]/,"");   // stored as plain text, never a formula or date
// One column order for every website request (sheet header A–X). New fields only ever go on the end.
const COLS=["requestId","receivedAt","env","kind","catalogId","productName","availabilityState","rpmItemIds","customerName","customerContact","zip","notes","consent","source","fulfillment",
  "quantity","unitPrice","subtotal","freightMode","freightEstimate","total","status","nextStep","replyDraft",
  "deliveryType","deliveryNeeds","internalFreightEstimate","internalMiles","paymentMethod","lines"];   // Y–AC (Dec 15)
async function saveRecord(rec){ if(PREVIEW_ONLY) return {ok:true,preview:true,dbOk:false,sheetOk:false,wOk:false,codes:["preview"]}; let dbOk=false, sheetOk=false; const codes=[];
  if(INTAKE.db){ try{ const doc=INTAKE.db.doc("requests_test/"+rec.requestId); const snap=await doc.get(); if(!snap.exists) await doc.set(rec); dbOk=true; }catch(e){ codes.push("db:"+((e&&e.code)||"error")); } }
  if(INTAKE.mcp){ try{ const got=await INTAKE.mcp.callTool("Google Sheets","get_values",{spreadsheetId:INTAKE.id,range:"Sheet1!A:A"},{cache:false});
      if(JSON.stringify(got.payload||got.content||"").indexOf(rec.requestId)<0)
        await INTAKE.mcp.callTool("Google Sheets","append_values",{spreadsheetId:INTAKE.id,range:"Sheet1!A1",values:[COLS.map(k=>T(rec[k]))]},{cache:false});
      sheetOk=true; }catch(e){ codes.push("sheet:"+((e&&e.code)||"error")); } }
  let wOk=false;
  tagLead(rec); if(!INTAKE.db&&!INTAKE.mcp&&intakeBase(rec)){ try{ if(TEST_SITE&&!rec.viaCheckout) rec.source=String(rec.source||"SCE406")+" – TEST"; const r=await fetch(intakeBase(rec)+"/intake",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({rec})}); wOk=(await r.json()).ok===true; }catch(e){ codes.push("intake"); } }   // public site → RPM via the checkout service
  return {ok:dbOk||sheetOk||wOk,dbOk,sheetOk,wOk,codes}; }
window.sceSaveRecord=saveRecord;
async function saveToIntake(fm,d,k,m,what,ref,v){ const b=fm.querySelector('button[value="rpm"]'), st=fm.querySelector(".cerr");
  b.disabled=true; b.textContent="Saving…"; st.hidden=true;
  const rec={requestId:ref,receivedAt:new Date().toISOString(),env:"preview-test",kind:k[1],catalogId:m?m.modelId:"",productName:what||v("w"),
    availabilityState:m?m.availability.state:"",rpmItemIds:m?(m.inStock||[]).join(" "):"",customerName:v("n"),customerContact:v("c"),zip:v("z"),notes:(offerText(m)?"Offer shown: "+offerText(m)+(v("t")?" | ":""):"")+v("t"),consent:"yes",source:"SCE406 Showroom preview",fulfillment:fm.dataset.ful||""};
  let dbOk=false, sheetOk=false, codes=[];
  if(INTAKE.db){ try{ const doc=INTAKE.db.doc("requests_test/"+ref); const snap=await doc.get(); if(!snap.exists) await doc.set(rec); dbOk=true; }catch(e){ codes.push("db:"+((e&&e.code)||"error")); } }
  if(INTAKE.mcp){ try{ const got=await INTAKE.mcp.callTool("Google Sheets","get_values",{spreadsheetId:INTAKE.id,range:"Sheet1!A:A"},{cache:false});
      if(JSON.stringify(got.payload||got.content||"").indexOf(ref)<0)
        await INTAKE.mcp.callTool("Google Sheets","append_values",{spreadsheetId:INTAKE.id,range:"Sheet1!A1",values:[Object.values(rec).map(T)]},{cache:false});
      sheetOk=true; }catch(e){ codes.push("sheet:"+((e&&e.code)||"error")); } }
  tagLead(rec); if(!INTAKE.db&&!INTAKE.mcp&&intakeBase(rec)){ try{ if(TEST_SITE&&!rec.viaCheckout) rec.source=String(rec.source||"SCE406")+" – TEST"; const r=await fetch(intakeBase(rec)+"/intake",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({rec})}); if((await r.json()).ok){ window.sceLastRequest={ref,kind:k[1],modelId:m?m.modelId:null,saved:true,worker:true};
      d.innerHTML='<div class="cform"><h2>Request received</h2><p>Reference <b>'+E(ref)+'</b>. We reply personally, usually within one business day. Nothing was charged.</p><div class="cfbtn"><button type="button" class="cact prim" data-x="1">Close</button></div></div>';
      d.querySelector("[data-x]").onclick=()=>d.close(); return; } }catch(e){ codes.push("intake"); } }
  if(dbOk||sheetOk){ window.sceLastRequest={ref,kind:k[1],modelId:m?m.modelId:null,saved:true,dbOk,sheetOk};
    d.innerHTML='<div class="cform"><h2>Test request saved</h2><p>Reference <b>'+E(ref)+'</b> was saved for RPM'+(sheetOk?' (test sheet)':' (preview record – Claude copies it to the test sheet)')+'. Nothing was sent to anyone and nothing was charged.</p><div class="cfbtn"><button type="button" class="cact prim" data-x="1">Close</button></div></div>';
    d.querySelector("[data-x]").onclick=()=>d.close(); return; }
  b.disabled=false; b.textContent=INTAKE.ok?"Send test request to RPM":"Send request"; st.hidden=false;
  st.textContent="We couldn’t send this online just now. Tap “Send by text” or “Send by email” below – your details are already filled in. Nothing was charged."; st.dataset.code=(codes.join(", ")||"no-store"); }   // Dec 26: customer-facing wording; the code stays on the element for diagnosis

/* ---------- routing (runs after the page's own router) ---------- */
const OLDCAT={"mini-skid-steers":"mini-skid-steers","mini-excavators":"mini-excavators","attachments":"attachments","property-carts":"carts","trucks":"trucks","site-supplies":"ground-protection","snow-pushers":"snow-pushers","parts-upgrades":"tracks"};
const GROUPNAME={attachments:"Attachments","snow-pushers":"Snow pushers"};
function mine(h){ return /^#(showroom|model\/|buy\/|compare\/|shop$|cat\/|request$)/.test(h); }
function route(){ const h=decodeURIComponent(location.hash||""), v=$("catv"); if(!v) return;
  // TEST data (grouped listings, E01 C-0313): a unit's #item/<unit> link opens its product listing
  if(window.sceTestMode&&ready&&/^#item\//.test(h)){ const u=h.slice(6), pm=MODELS.find(m=>(m.units||[]).some(x=>String(x.unit)===u)); if(pm){ location.replace("#model/"+encodeURIComponent(pm.modelId)); return; } }
  { const dl=$("cat-dlg"); if(dl&&dl.open) dl.close(); }   // a page change never leaves a form open
  if(!mine(h)){ v.hidden=true; document.body.classList.remove("sce-buy"); return; }
  ["home","prod","shopv"].forEach(x=>{ const el=$(x); if(el) el.hidden=true; }); v.hidden=false;
  document.querySelectorAll("#bnav a").forEach(a=>a.setAttribute("aria-current",String(a.dataset.v==="shop")));
  const oc=h.match(/^#cat\/(.+)$/);
  if(oc&&(CATNAME[oc[1]]||GROUPNAME[oc[1]])){ f.cat=oc[1]; }                                   // shareable category page (Rob Dec 17 #2) – back button works
  else if(h==="#shop"||oc){ f.cat=oc?(OLDCAT[oc[1]]||"all"):"all"; f.series=f.state="all"; history.replaceState(null,"",f.cat==="all"?"#showroom":"#cat/"+f.cat); }
  else if(h==="#showroom") f.cat="all";
  const mm=h.match(/^#model\/(.+)$/), cc=h.match(/^#compare\/(.+)$/), bb=h.match(/^#buy\/(.+)$/), rq=h==="#request";
  document.body.classList.toggle("sce-buy",!!bb);
  $("cat-show").hidden=!!(mm||cc||bb||rq); $("cat-model").hidden=!(mm||cc||bb||rq); drawCmpBar(); drawCartBar();
  if(!ready){ ($("cat-grid")||{}).innerHTML='<p class="cempty">Loading…</p>'; return; }
  if(rq){ cartPage(); try{ document.title="Order request – Sweeney Creek Equipment"; }catch(e){} } else if(bb) buyPage(bb[1]); else if(mm) modelPage(mm[1]); else if(cc) comparePage(cc[1].split(",")); else { drawShow(); try{ document.title=(f.cat!=="all"?(CATNAME[f.cat]||GROUPNAME[f.cat])+" – ":"")+"Showroom – Sweeney Creek Equipment"; }catch(e){} const hh=document.querySelector("#cat-show h1"); if(hh) hh.textContent=f.cat!=="all"?(CATNAME[f.cat]||GROUPNAME[f.cat]):"Find the right machine"; }
  window.scrollTo(0,0); }
window.addEventListener("hashchange",()=>setTimeout(route,0));
// The page's own router may run later (e.g. after its feed loads) and re-show home; keep the showroom on top for its routes.
if(typeof window.show==="function"){ const orig=window.show; window.show=function(v){ orig.apply(this,arguments);
  if(mine(decodeURIComponent(location.hash||""))){ ["home","prod","shopv"].forEach(x=>{ const el=$(x); if(el) el.hidden=true; }); const c=$("catv"); if(c) c.hidden=false; document.querySelectorAll("#bnav a").forEach(a=>a.setAttribute("aria-current",String(a.dataset.v==="shop"))); } }; }

document.addEventListener("click",ev=>{ const t=ev.target.closest("#cat-fbtn,[data-act],[data-tcmp],[data-reset],[data-setcat],[data-sser],[data-tcat],[data-thin]"); if(!t||!$("catv")||$("catv").hidden) return;
  if(t.dataset.act==="order"){ location.hash="#buy/"+t.dataset.m; }
  else if(t.dataset.act==="rqadd"){ cartAdd(t.dataset.m); location.hash="#request"; }
  else if(t.id==="cat-fbtn"){ fOpen=!fOpen; drawShow(); }
  else if(t.dataset.act&&t.dataset.act!=="fitadd"){ openForm(t.dataset.act,t.dataset.m); }
  else if(t.dataset.tcmp){ const id=t.dataset.tcmp; cmp=cmp.includes(id)?cmp.filter(x=>x!==id):cmp.concat(id).slice(0,3); cmpSave();
    if($("cat-show").hidden){ drawCmpBar(); const mt=location.hash.match(/^#model\/(.+)$/); if(mt) modelPage(decodeURIComponent(mt[1])); } else drawShow(); }
  else if(t.dataset.sser){ f.series=f.series===t.dataset.sser?"all":t.dataset.sser; drawShow(); }
  else if(t.dataset.thin){ showThin=!showThin; drawShow(); }
  else if(t.dataset.tcat){ fOpen=false; const k=f.cat===t.dataset.tcat?"all":t.dataset.tcat; location.hash=k==="all"?"#showroom":"#cat/"+k; setTimeout(()=>{ const g=$("cat-filters"); if(g&&k!=="all") g.scrollIntoView({block:"start"}); },60); }
  else if(t.dataset.reset){ f.cat=f.series=f.state=f.fuel=f.max="all"; f.q=""; if(location.hash!=="#showroom") history.replaceState(null,"","#showroom"); const hh=document.querySelector("#cat-show h1"); if(hh) hh.textContent="Find the right machine"; drawShow(); }
  else if(t.dataset.setcat){ f.cat=t.dataset.setcat; } });
document.addEventListener("change",ev=>{ const c=ev.target.closest("[data-f]"); if(!c||!$("catv")||$("catv").hidden) return; f[c.dataset.f]=c.value;
  if(c.dataset.f==="cat"){ history.replaceState(null,"",c.value==="all"?"#showroom":"#cat/"+c.value); const hh=document.querySelector("#cat-show h1"); if(hh) hh.textContent=c.value!=="all"?CATNAME[c.value]:"Find the right machine"; } drawShow(); });

/* ---------- Coming soon (C-0405-E02, design preview) ----------
   Shows RPM inbound units only when RPM sends the master switch comingSoonOn===true AND Rob opted each unit in (webComingSoon).
   Public fields only (whitelisted again in tools/build_live_feed.mjs); controlled availability wording; no price promise, no buy. */
const CS_TEXT={"arriving_soon":"Arriving soon","arriving_january":"Arriving in January","arriving_february":"Arriving in February","arriving_spring":"Arriving this spring"};
function renderComingSoon(d){ const sec=document.getElementById("coming"), g=document.getElementById("csg"); if(!sec||!g) return;
  const L=(d.comingSoonOn===true&&Array.isArray(d.comingSoon))?d.comingSoon.filter(u=>u&&u.itemNo&&u.title&&CS_TEXT[u.availability]):[];
  if(!L.length){ sec.hidden=true; g.innerHTML=""; return; }
  g.innerHTML=L.slice(0,12).map(u=>'<article class="csc">'+(u.photos&&u.photos[0]?'<img src="'+E(u.photos[0])+'" alt="'+E(u.title)+'" loading="lazy" onerror="this.remove()">':'')+
    '<div class="csb"><span class="cst">'+E(CS_TEXT[u.availability])+'</span><h3>'+E(u.title)+'</h3>'+(u.description?'<p>'+E(u.description)+'</p>':'')+
    '<p class="csp">'+(typeof u.price==="number"&&u.price>0?"$"+u.price.toLocaleString("en-US"):"Price coming soon")+'</p>'+
    '<button type="button" class="cact" data-cs="'+E(u.itemNo)+'">Tell me when it arrives</button></div></article>').join("");
  sec.hidden=false; }
document.addEventListener("click",ev=>{ const t=ev.target.closest&&ev.target.closest("#coming [data-cs]"); if(!t) return; const c=t.closest(".csc");
  openForm("notify","",(c&&c.querySelector("h3")?c.querySelector("h3").textContent:"")+" (coming soon, RPM "+t.dataset.cs+")"); });
/* ---------- data ---------- */
const q=new URLSearchParams(location.search), src=q.get("catalog")==="mock"?"tests/catalog-mock.json":"feed.json";
// Units the checkout service has sold, or is holding for a buyer, disappear from stock straight away (no waiting for the RPM feed refresh).
const liveSold=CHECKOUT_URL?fetch(CHECKOUT_URL+"/status",{cache:"no-store"}).then(r=>r.json()).catch(()=>null):Promise.resolve(null);
Promise.all([fetch(src,{cache:"no-store"}).then(r=>r.json()),liveSold]).then(([d,st])=>{
  try{ renderComingSoon(d); }catch(e){}
  if(st&&(st.sold||st.holds)){ const gone=new Set(Object.keys(st.sold||{}).concat(Object.keys(st.holds||{})));
    (d.inventory||[]).forEach(i=>{ if(gone.has(i.item)) i.availability="sold"; });
    (d.catalog||[]).forEach(m=>{ if(!m.inStock) return; m.inStock=m.inStock.filter(x=>!gone.has(x)); if(m.availability&&m.availability.state==="available_now"&&!m.inStock.length) m.availability={state:"sold_out"}; }); }
  // A published Workshop revision may cover only some products (Rob Dec 20: 1050K alone). Everything it does not cover keeps showing
  // exactly as before: in-stock RPM units not claimed by a catalog product, and sourcing pages for models the catalog does not name.
  const catM=Array.isArray(d.catalog)&&d.catalog.length?d.catalog.map(m=>Object.assign({inStock:[],specs:[],photos:[]},m)):null;
  const code=s=>String(s||"").toUpperCase().replace(/[^A-Z0-9]/g,""), catUnits=new Set((catM||[]).flatMap(m=>m.inStock||[])), catNames=(catM||[]).map(m=>code(m.name));
  const CAT_FAM={"sdlool-1050k-skid":"skid-sl1050k"}, famCov=new Set((catM||[]).map(m=>CAT_FAM[m.modelId]).filter(Boolean));   // catalog product <-> RPM sourcing family
  const covered=x=>(x.family&&famCov.has(x.family))||(x.inStock.length?x.inStock.every(u=>catUnits.has(u)):catNames.some(n=>{ const k=code((FAM_SHOW[x.family]||{}).name||x.name).replace(/^(SDLOOL|SDLANCH|AGT|CFG)/,""); return k.length>=4&&n.includes(k); }));
  MODELS=(catM?catM.concat(derive(d).filter(x=>!covered(x))):derive(d))
    .filter(m=>m.availability&&STATES[m.availability.state]&&CATNAME[m.category]);
  // Accuracy gate (Rob Dec 17 #3, ChatGPT row 758): only RPM-verified specs reach customers. Models with no unit in stock and no
  // RPM/owner spec source keep their research notes internally (m.researchNotes) but show "being verified" instead of seller claims.
  // Rob Dec 20 16:10: 1050K demo button, line and our own machine photo. Workshop fields win once Eng 01 adds them.
  const MODEL_EXTRA={"sdlool-1050k-skid":{name:"SDLOOL SL-1050K Mini Skid Steer",demo:true,tagline:"Try it here. Order yours today.",photos:[{url:"photos/model-sl1050k-demo-1.jpg",kind:"demo",caption:"Our demonstration machine in Florence, shown with the pallet forks included free with purchase."}],promo:{badge:"Free pallet forks",headline:"FREE PALLET FORKS",text:"with purchase of the SL-1050K.",note:"Standard bucket included."},included:["Standard bucket","Pallet forks – free with purchase"],includedNote:"Everything included is listed in your written quote.",uses:["Move and level dirt, gravel and mulch with the standard bucket","Lift and carry pallets, firewood and building materials with the included pallet forks","Landscaping and property maintenance","Material handling around the yard, farm or job site","More jobs with other attachments – ask us what fits"],dropDescription:/^Available by special order\./}};
  MODELS.forEach(m=>{ const x=MODEL_EXTRA[m.modelId]; if(!x) return; if(m.demo==null) m.demo=x.demo; if(x.name&&!/SL-1050K/.test(m.name||"")){ const old=m.name; m.name=x.name; if(Array.isArray(m.description)) m.description=m.description.map(p=>p.replace(/SDLOOL 1050K\b/g,"SDLOOL SL-1050K")); } if(x.dropDescription&&Array.isArray(m.description)) m.description=m.description.filter(p=>!x.dropDescription.test(p)); ['includedNote','optional','features','included','promo','uses'].forEach(k=>{ if(m[k]==null&&x[k]!=null) m[k]=x[k]; }); if(!m.tagline) m.tagline=x.tagline; if(!(m.photos&&m.photos.length)) m.photos=x.photos; });
  MODELS.forEach(m=>{ const verified=m.inStock.length>0||m.specsVerified===true;   // specsVerified: set by RPM (Eng 01) only after owner/manufacturer check
    if(!verified){ const rn=(m.specs||[]).join(" ")+" "+(m.name||""); if(!m.fuel){ const dz=/diesel|kubota|yanmar|perkins/i.test(rn), gz=/\bgas\b|\d{3}cc|rato|loncin|zongshen|b&s/i.test(rn); if(dz!==gz) m.fuel=dz?"diesel":"gas"; }
      m.researchNotes=m.specs; m.specs=[]; const fu=m.fuel&&!new RegExp(m.fuel,"i").test(m.subtitle||"")?m.fuel[0].toUpperCase()+m.fuel.slice(1):""; m.keySpec=[m.subtitle||"",fu].filter(Boolean).join(" · ")||" "; m.specsPending=true; } });
  MODELS.forEach(m=>{ if(m.availability.state==="arriving"&&!m.availability.ownerApproved) delete m.availability.date;   // never show an unapproved date
    // price shown only for verified stock or an RPM-approved special order; anything else needs priceApproved (row 576 QA)
    if(!["available_now","special_order"].includes(m.availability.state)&&!m.availability.priceApproved){ m.price=null; m.retail=null; } });
  window.sceFeed=d; ready=true; window.sceCatalog=MODELS; route(); window.sceFillRel(); }).catch(()=>{ ready=true; route(); });
if(document.readyState!=="loading") setTimeout(route,0); else document.addEventListener("DOMContentLoaded",()=>setTimeout(route,0));
})();
