/* Timber406 preview (Rob Dec 15 12:19). Content: content/site.json + Rob's own photos from the page database (content/photos).
   Every image carries a label: concept illustration / inspiration (not our work) / completed project / earlier work.
   Inquiries: one reference (T-xxxxxx), saved once to the shared test intake (preview db + private sheet) with the same columns as SCE406;
   inspiration photos upload to the artifact's asset store when the viewer may upload, otherwise the customer emails them with the reference.
   Owner studio (only Rob, only inside Claude): upload from iPhone or computer, place, label, caption (with dictation), reorder, make main, remove. */
(function(){"use strict";
const $=id=>document.getElementById(id), E=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const SAFE=u=>/^(img\/|\/_blob\/|https:\/\/)/.test(String(u||""))?String(u):"";
let S=null, P={items:[]}; const C={db:null,mcp:null,assets:null,user:null,dict:null,owner:false};
const SHEET="1g-IDwQ5D5Xhww-HPPA-eLacj4bB21yGnQxlvx__Kp1U";
const COLS=["requestId","receivedAt","env","kind","catalogId","productName","availabilityState","rpmItemIds","customerName","customerContact","zip","notes","consent","source","fulfillment",
  "quantity","unitPrice","subtotal","freightMode","freightEstimate","total","status","nextStep","replyDraft"];   // same as SCE406 (shared intake)
const T=x=>"'"+String(x==null?"":x).replace(/^[=+\-@]/,"");
const lab=k=>(S&&S.labels&&S.labels[k])||"";
const labHtml=k=>k?'<span class="lab '+E(k)+'">'+E(lab(k))+'</span>':"";
const credit=c=>c&&c.name?'<span class="cred">Photo: '+(/^https:\/\//.test(c.url||"")?'<a href="'+E(c.url)+'" target="_blank" rel="noopener">'+E(c.name)+'</a>':E(c.name))+' · Unsplash</span>':"";

/* ---------- render ---------- */
function first(place){ return P.items.find(i=>i.place===place&&i.label&&i.label!=="draft"); }   // drafts never public
function render(){ if(!S) return; const b=S.brand;
  const h=first("hero")||S.hero; $("heroimg").src=SAFE(h.url||h.photo)||"img/concept/timbers.jpg"; $("herolab").textContent=(lab(h.label)||"")+(h.credit&&h.credit.name?" · Photo: "+h.credit.name+" / Unsplash":"");
  $("herolab").hidden=!lab(h.label); $("htitle").textContent=S.hero.title; $("hsub").textContent=S.hero.sub; $("statement").textContent=S.statement;
  if(S.hero.kicker) $("hkick").textContent=S.hero.kicker; if(S.market) $("market").textContent=S.market;
  $("also").innerHTML=(S.alsoBuild||[]).length?'Also built to order: '+S.alsoBuild.map(a=>'<button type="button" class="chip" data-cat="'+E(a.id)+'">'+E(a.name)+'</button>').join(" "):"";
  $("designs").innerHTML=(S.designs||[]).map(d=>'<figure class="dcard"><button type="button" class="dbtn" data-cat="'+E(d.cat)+'" aria-label="Start a project like '+E(d.name)+'"><img src="'+E(d.photo)+'" alt="'+E(d.name)+' – Timber406 concept drawing '+E(d.id)+'" loading="lazy"></button><figcaption><span class="lab original">'+E(lab("original"))+'</span> '+E(d.id)+' · '+E(d.name)+'</figcaption></figure>').join("");
  $("renders").innerHTML=(S.renderings||[]).map(r=>'<figure class="rcard"><div class="ph"><img src="'+E(r.photo)+'" alt="'+E(r.name)+' – concept rendering" loading="lazy">'+labHtml("rendering")+'</div><figcaption>'+E(r.name)+'</figcaption></figure>').join("");
  $("cols").innerHTML=S.collections.map(c=>{ const o=first("col:"+c.id), src=o?SAFE(o.url):c.photo, l=o?o.label:(c.label||"concept"), cr=o?null:c.credit;
    return '<div class="cwrap"><button type="button" class="card" data-cat="'+E(c.id)+'"><div class="ph"><img src="'+E(src)+'" alt="'+E((o&&o.caption)||c.name)+'" loading="lazy" decoding="async">'+labHtml(l)+'</div><h3>'+E(c.name)+'</h3><p>'+E(c.line)+'</p><span class="go">Discuss this →</span></button>'+credit(cr)+'</div>'; }).join("");
  const done=(S.completed||[]).concat(P.items.filter(i=>i.place==="completed"&&i.label==="completed"));
  $("projects").hidden=!done.length;
  $("done").innerHTML=done.map(d=>'<figure class="card"><div class="ph"><img src="'+E(SAFE(d.url||d.src))+'" alt="'+E(d.caption||d.alt||"Completed project")+'" loading="lazy">'+labHtml(d.label||"completed")+'</div>'+(d.caption?'<p>'+E(d.caption)+'</p>':'')+'</figure>').join("");
  $("steps").innerHTML=S.process.map(s=>'<li><h3>'+E(s.h)+'</h3><p>'+E(s.p)+'</p></li>').join("");
  $("storytext").innerHTML=S.story.map(p=>"<p>"+E(p)+"</p>").join("");
  if($("slead")) $("slead").textContent=S.storyLead||""; if($("ssign")) $("ssign").textContent=S.storySign||""; const HR=S.heritage; if($("sclose")) $("sclose").textContent=(HR&&HR.close)||S.storyClose||""; if($("smis")&&S.mission){ $("smis").innerHTML="<b>Our mission</b>"+E(S.mission); }
  const A=S.archive; if($("arch")) $("arch").hidden=!(A&&A.public); if(A&&A.public&&$("arch")){ const ai=A.items.concat(P.items.filter(i=>i.place==="archive"&&i.label!=="draft").map(i=>({src:i.url,cap:i.caption})));
    $("ah").textContent=A.title; $("atext").textContent=A.text; $("acap").textContent=A.caption;
    $("agrid").innerHTML=ai.map(g=>g.src?'<figure><img src="'+E(SAFE(g.src))+'" alt="'+E(g.cap||"Spring 1997 catalog")+'" loading="lazy"><figcaption>'+E(g.cap||"")+'</figcaption></figure>':'<figure class="aslot"><div>Catalog scan to come</div><figcaption>'+E(g.cap||"")+'</figcaption></figure>').join(""); }
  if($("craftnote")) $("craftnote").textContent=S.historyNote||"";
  if(S.legacy&&$("lsteps")){ $("lh").textContent=S.legacy.title; $("llead").textContent=S.legacy.lead||""; $("lsteps").innerHTML=S.legacy.steps.map((s,i)=>'<li><span class="ln">'+(i+1)+'</span><h3>'+E(s.h)+'</h3><p>'+E(s.p)+'</p></li>').join(""); }
  if(S.contact&&$("ctext")){ $("ctext").textContent=S.contact.text; $("cvm").textContent=S.contact.voicemail; $("cvisit").textContent=S.contact.visits; }
  const hist=S.history.concat(P.items.filter(i=>i.place==="history"&&i.label!=="draft").map(i=>({src:i.url,alt:i.caption,cap:i.caption})));
  $("hist").innerHTML=hist.map(g=>'<figure><img src="'+E(SAFE(g.src))+'" alt="'+E(g.alt||"")+'" loading="lazy"><figcaption><span class="lab inl history">Earlier work</span> '+E(g.cap||"")+'</figcaption></figure>').join("");
  if(HR&&$("hh")){ $("hkick2").textContent=HR.kicker||""; $("hh").textContent=HR.title||""; $("htext").innerHTML=(HR.paras||[]).map(p=>"<p>"+E(p)+"</p>").join("");
    const F=(HR.featured||[]).map(src=>hist.find(g=>g.src===src)).filter(Boolean).slice(0,2);
    $("hfeat").innerHTML=F.map(g=>'<figure><img src="'+E(SAFE(g.src))+'" alt="'+E(g.alt||"")+'" loading="lazy"><figcaption><span class="lab inl history">Earlier work</span> '+E(g.cap||"")+'</figcaption></figure>').join("");
    $("scrapn").textContent=hist.length+" photos"; }
  if($("iphone")){ $("iphone").textContent=S.brand.phone; $("iphone").href="tel:+1"+S.brand.phone.replace(/\D/g,""); }
  const q=$("qcat"); if(q){ const cur=q.value; q.innerHTML=(S.inquiryTypes||S.collections.map(c=>[c.id,c.name])).map(([id,nm])=>'<option value="'+E(id)+'">'+E(nm)+'</option>').join("")+'<option value="other">Something else</option>'; if(cur) q.value=cur; }
  $("fphone").textContent=b.phone; $("fphone").href="tel:"+b.phone.replace(/\D/g,""); $("femail").textContent=b.email; $("femail").href="mailto:"+b.email;
  if(C.owner&&location.hash==="#studio") studio(); }
window.addEventListener("hashchange",()=>{ if(C.owner&&location.hash==="#studio") studio(); else if($("studio")) $("studio").hidden=true; });

document.addEventListener("click",e=>{ const c=e.target.closest("[data-cat]"); if(c&&$("qd")){ const col=(S.collections||[]).find(x=>x.id===c.dataset.cat); if(col&&!$("qd").value) $("qd").value="I'm interested in "+col.name.toLowerCase()+": "; $("inquire").scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"}); setTimeout(()=>$("qd").focus({preventScroll:true}),400); } });

/* ---------- dictation (mic on every place text is entered) ---------- */
function micWire(root){ if(!C.dict) return; (root||document).querySelectorAll("[data-mic]").forEach(b=>{ b.hidden=false; if(b._w) return; b._w=1;
  b.addEventListener("click",()=>{ const t=$(b.dataset.mic); if(b.getAttribute("aria-pressed")==="true"){ C.dict.stop().catch(()=>{}); return; }
    C.micTarget=t; C.micBtn=b;
    if(!C.micHooked){ C.micHooked=1;
      C.dict.onFinal(({text})=>{ const x=C.micTarget; if(text&&x) x.value=(x.value?x.value.replace(/\s*$/," "):"")+text; });
      C.dict.onState(({state})=>{ document.querySelectorAll("[data-mic]").forEach(x=>x.setAttribute("aria-pressed",String(state==="listening"&&x===C.micBtn))); }); }
    C.dict.start().catch(()=>{ b.hidden=true; }); }); }); }

/* ---------- inquiry ---------- */
const ref=()=>"T-"+Date.now().toString(36).toUpperCase().slice(-6);
const INTAKE_URL="https://rpm-intake.rob-e21.workers.dev/intake";   // live site → RPM (Rob approved launch Dec 15)
async function save(rec){ let dbOk=false, sheetOk=false; const codes=[];
  if(!C.db&&!C.mcp){ try{ const hp=document.querySelector("#qf [name=website]"); const r=await fetch(INTAKE_URL,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({rec,website:hp?hp.value:""})});
      const j=await r.json(); return {ok:j.ok===true,codes:j.ok?[]:[j.reason||"intake"]}; }catch(e){ return {ok:false,codes:["intake"]}; } }
  if(C.db){ try{ const d=C.db.doc("requests_test/"+rec.requestId); const s=await d.get(); if(!s.exists) await d.set(rec); dbOk=true; }catch(e){ codes.push("db:"+((e&&e.code)||"error")); } }
  if(C.mcp){ try{ const g=await C.mcp.callTool("Google Sheets","get_values",{spreadsheetId:SHEET,range:"Sheet1!A:A"},{cache:false});
     if(JSON.stringify(g.payload||g.content||"").indexOf(rec.requestId)<0) await C.mcp.callTool("Google Sheets","append_values",{spreadsheetId:SHEET,range:"Sheet1!A1",values:[COLS.map(k=>T(rec[k]))]},{cache:false}); sheetOk=true; }catch(e){ codes.push("sheet:"+((e&&e.code)||"error")); } }
  return {ok:dbOk||sheetOk,dbOk,sheetOk,codes}; }
document.addEventListener("submit",async ev=>{ const f=ev.target; if(f.id!=="qf") return; ev.preventDefault();
  const v=n=>(f.elements[n]&&f.elements[n].value||"").trim(), err=f.querySelector(".err"), files=[...(($("qph")||{}).files||[])].slice(0,6);
  if(!v("d")||!v("n")||!v("c")||!f.elements.ok.checked){ err.textContent="Please add your name, a phone or email, a short message and tick the contact box."; err.hidden=false; err.focus&&err.focus(); return; }
  err.hidden=true; const btn=f.querySelector("button[type=submit]"); if(btn.disabled) return; btn.disabled=true; btn.textContent="Sending…";
  const r=f.dataset.ref||(f.dataset.ref=ref()), cat="Timber406 project";
  let up=[], upNote="";
  if(files.length&&C.assets){ for(const fl of files){ try{ const a=await C.assets.upload(fl); up.push(a.url||("/_blob/"+a.id)); }catch(e){ upNote="Some photos could not upload – please email them with your reference."; } } }
  else if(files.length) upNote="Please email your photos to "+S.brand.email+" with reference "+r+".";
  const first=v("n").split(/\s+/)[0];
  const rec={requestId:r,receivedAt:new Date().toISOString(),env:"live",kind:"Custom project inquiry",catalogId:"TIMBER:contact",productName:cat,availabilityState:"made_to_order",rpmItemIds:"",
    customerName:v("n"),customerContact:v("c"),zip:v("z"),
    notes:"Message: "+v("d"),
    consent:"yes",source:"Timber406 preview",fulfillment:"Pickup or delivery – to be quoted",quantity:1,unitPrice:"",subtotal:"",freightMode:"",freightEstimate:"",total:"",status:"new",
    nextStep:"Reply personally; call to discuss the project",
    replyDraft:"Hi "+(first||"there")+", thank you for sharing your "+cat.toLowerCase()+" project ("+r+"). I'd love to hear more – when is a good time for a quick call? Once we settle size, wood and finish I'll send you a written quote. – Rob, Sweeney Creek Timber, "+S.brand.phone};
  const res=await save(rec); window.timberLastRequest={ref:r,saved:res.ok,rec};
  const done=$("qdone"); done.hidden=false; btn.hidden=true;
  if(res.ok) done.innerHTML='<p class="ok">Thank you – your project was received. Reference <b>'+E(r)+'</b>.</p><p>We reply personally, usually within one business day.'+(upNote?' '+E(upNote):'')+'</p><p class="note"></p>';
  else { const body="Project "+r+"\n"+v("d")+"\nName: "+v("n")+"\nContact: "+v("c");
    done.innerHTML='<p class="ok">One more tap – reference <b>'+E(r)+'</b>:</p><p><a class="btn gold" target="_blank" rel="noopener" href="'+E("mailto:"+S.brand.email+"?subject="+encodeURIComponent("Custom project "+r)+"&body="+encodeURIComponent(body))+'">Send by email</a> <a class="btn" target="_blank" rel="noopener" href="'+E("sms:+1"+S.brand.phone.replace(/\D/g,"")+"?&body="+encodeURIComponent(body))+'">Send by text</a></p>'+(files.length?'<p class="note">Attach your photos to the email.</p>':'')+(res.codes.length?'<p class="note">Code: '+E(res.codes.join(", "))+'</p>':''); }
  done.focus(); });

/* ---------- owner studio ---------- */
const PLACES=()=>[["hero","Homepage main image"]].concat(S.collections.map(c=>["col:"+c.id,"Collection – "+c.name]),[["completed","Completed projects"],["history","Company history"],["archive","Archive – Spring 1997 catalog"]]);
const LABELS=["draft","completed","rendering","original","inspiration","made_to_order","in_stock","history"];
async function persist(){ await C.db.doc("content/photos").set({items:P.items,updatedAt:new Date().toISOString()}); }
function studio(){ const box=$("studio"); box.hidden=false; const pl=Object.fromEntries(PLACES());
  box.innerHTML='<h2 id="sth">Your photos <span class="note">(only you see this)</span></h2><div class="panel">'+
   '<label>Photo<input type="file" id="sfile" accept="image/*"></label>'+
   '<div class="two"><label>Where it goes<select id="splace">'+PLACES().map(([k,l])=>'<option value="'+E(k)+'">'+E(l)+'</option>').join("")+'</select></label>'+
   '<label>Label<select id="slabel">'+LABELS.map(k=>'<option value="'+k+'">'+E(lab(k))+'</option>').join("")+'</select></label></div>'+
   '<div class="mic-row"><label for="scap">Caption</label><button type="button" class="mic" data-mic="scap" aria-label="Dictate caption" hidden>🎤</button></div><input id="scap" placeholder="e.g. 14 ft fir mantel, Hamilton">'+
   '<div class="fbtn"><button type="button" class="btn gold" id="sadd">Add photo</button></div><p class="note" id="smsg" role="status">Changes show on this private preview only. The public site changes only when you approve publishing.</p>'+
   '<ul class="slist">'+P.items.map((it,i)=>'<li><img src="'+E(SAFE(it.url))+'" alt=""><div><b>'+E(pl[it.place]||it.place)+'</b><br><span class="lab '+E(it.label)+'">'+E(lab(it.label))+'</span> '+E(it.caption||"")+(first(it.place)===it?' · <b>main</b>':'')+'</div>'+
     '<div class="sbtns"><button type="button" data-s="up" data-i="'+i+'" aria-label="Move up"'+(i?'':' disabled')+'>↑</button><button type="button" data-s="down" data-i="'+i+'" aria-label="Move down"'+(i<P.items.length-1?'':' disabled')+'>↓</button>'+
     (first(it.place)===it?'':'<button type="button" data-s="main" data-i="'+i+'">Make main</button>')+'<button type="button" data-s="del" data-i="'+i+'">Remove</button></div></li>').join("")+'</ul></div>';
  micWire(box);
  $("sadd").onclick=async()=>{ const f=$("sfile").files[0], m=$("smsg"); if(!f){ m.textContent="Choose a photo first."; return; }
    $("sadd").disabled=true; m.textContent="Uploading…";
    try{ const a=await C.assets.upload(f); P.items.push({id:"P-"+Date.now().toString(36).toUpperCase(),assetId:a.id,url:a.url||("/_blob/"+a.id),place:$("splace").value,label:$("slabel").value,caption:$("scap").value.trim(),at:new Date().toISOString()});
      await persist(); render(); $("smsg").textContent="Added. Check how it looks above."; }
    catch(e){ m.textContent="Not saved – "+((e&&e.message)||"upload failed"); $("sadd").disabled=false; } };
  box.querySelector(".slist").onclick=async ev=>{ const b=ev.target.closest("[data-s]"); if(!b) return; const i=+b.dataset.i, it=P.items[i];
    if(b.dataset.s==="del"&&!b.dataset.arm){ b.dataset.arm=1; b.textContent="Tap again to remove"; return; }
    if(b.dataset.s==="up"&&i>0) P.items.splice(i-1,0,P.items.splice(i,1)[0]);
    else if(b.dataset.s==="down"&&i<P.items.length-1) P.items.splice(i+1,0,P.items.splice(i,1)[0]);
    else if(b.dataset.s==="main"){ P.items.splice(i,1); const j=P.items.findIndex(x=>x.place===it.place); P.items.splice(j<0?P.items.length:j,0,it); }
    else if(b.dataset.s==="del"){ P.items.splice(i,1); }   // photo file stays in storage; only removed from the site (recoverable)
    await persist(); render(); }; }

/* ---------- boot ---------- */
fetch("content/site.json?v=00415e6b7e",{cache:"no-store"}).then(r=>r.json()).then(d=>{ S=d; render(); window.timberReady=true; }).catch(()=>{ window.timberReady=true; });
try{ if(window.claude&&window.claude.use){ const u=n=>window.claude.use(n).catch(()=>null);
  const dbP=u("db").then(async d=>{ if(!d) return; C.db=d; try{ const s=await d.doc("content/photos").get(); if(s.exists){ const v=s.data(); if(v&&Array.isArray(v.items)) P=v; render(); } }catch(e){} });
  u("mcp").then(m=>{ C.mcp=m; }); u("dictation").then(x=>{ C.dict=x; micWire(); });
  Promise.all([u("user"),u("assets"),dbP]).then(async([us,as])=>{ C.assets=as; let own=false; try{ own=!!(us&&await us.isOwner()); }catch(e){} C.owner=own&&!!as&&!!C.db; if(C.owner&&location.hash==="#studio") render(); });
} }catch(e){}
})();

// Rob Dec 30: the logo always returns to the top of the home page (it used to link to #main, which did nothing once that hash was set)
(function(){ var m=document.querySelector("a.mark"); if(!m) return;
  m.addEventListener("click",function(e){ e.preventDefault();
    var reduce=window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({top:0,behavior:reduce?"auto":"smooth"});
    if(location.hash) history.replaceState(null,"",location.pathname+location.search); }); })();
