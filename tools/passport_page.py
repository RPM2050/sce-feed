"""SCE406 Equipment Passport – public QR scan page (what the decal / card QR opens).

Writes a fully static page p/<publicCode>/index.html (no JavaScript, works on any host – GitHub Pages or Cloudflare
Pages – so https://sce406.com/p/<code> resolves without rewrite rules).

Public by design (Rob Dec 15, Hub 648–649): NO login, and NO personal or sale data – no buyer, no price, no order,
no address, no inspection results. Only machine facts. Serial/VIN shows the last 4 characters only.
Facts follow the card rules: verified → plain; unverified maker figures → tagged "maker's listing"; missing → left out.
Input: the same Passport record as tools/passport.py (passport/samples/*.json; production: RPM via Eng 01).
Usage: python3 tools/passport_page.py passport/samples/26-041.json [--out DIR]
"""
import json, sys, os, html

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PHONE, PHONE_TXT, EMAIL = "+14066466225", "(406) 646-6225", "sales@sce406.com"
E = lambda s: html.escape(str(s if s is not None else ""))
has = lambda f: isinstance(f, dict) and f.get("value") not in (None, "")
PRIVATE_KEYS = ("sale", "inspection", "buyer", "price", "orderId", "customer")
INTAKE = {"live": "https://rpm-intake.rob-e21.workers.dev/intake", "test": "https://sce406-checkout-sandbox.rob-e21.workers.dev/intake"}
CODE_RE = r"^[A-Z0-9]{2,8}-[A-Z0-9]{4,8}$"


SHOW_DRAFTS = False   # --show-drafts: TEST passports only, for Rob's review – drafts get a visible "draft" tag


FEED_MODELS = {}   # --feed <feed.json>: RPM's approved model knowledge (Eng 01 M3.38 passportModels) wins over the repo drafts


def _norm(x):
    """RPM writes {src, Verified}; repo files use {source, verified}. Accept both."""
    y = dict(x); y["source"] = y.get("source") or y.get("src") or ""
    y["verified"] = bool(y.get("verified", y.get("Verified", False))); return y


def knowledge(family):
    """Model knowledge (manuals, care, compatible parts). Source of truth = RPM Model record (feed passportModels);
    repo file passport/models/<family>.json is the fallback/draft. Public = verified AND sourced only."""
    if family and family in FEED_MODELS: K = FEED_MODELS[family]
    else:
        f = os.path.join(ROOT, "passport", "models", str(family) + ".json")
        K = json.load(open(f)) if family and os.path.exists(f) else {}
    ok = lambda x: (x["verified"] and x["source"].strip()) or SHOW_DRAFTS
    pub = lambda xs: [dict(x, source=x["source"] + ("" if x["verified"] else " · DRAFT, not approved")) for x in map(_norm, xs or []) if ok(x)]
    return {"manuals": [x for x in pub(K.get("manuals")) if x.get("url")], "maintenance": pub(K.get("maintenance")),
            "parts": [x for x in pub(K.get("parts")) if family in (x.get("fits") or [family] if family in FEED_MODELS else x.get("fits") or [])]}


def val(f, tag="maker's listing"):
    if not has(f): return None
    return E(f["value"]) if f.get("verified") else E(f["value"]) + ' <i class="lst">' + E(tag) + '</i>'


def serial_last4(f):
    if not (has(f) and f.get("verified")): return None
    s = str(f["value"]).strip()
    return "•••• " + E(s[-4:]) if len(s) > 4 else None


def public_view(P):
    """Strip everything private. The page builder only ever sees this."""
    m, u = P["model"], P["unit"]
    import re
    if not re.match(CODE_RE, str(P.get("publicCode", ""))): raise ValueError("bad passport code")
    if SHOW_DRAFTS and P.get("env") == "live": raise ValueError("drafts are never shown on a live passport")
    K = knowledge(m.get("family"))
    mm = dict(m)
    if not mm.get("maintenance"): mm["maintenance"] = K["maintenance"]
    mm["manuals"] = K["manuals"] + ([{"title": "Owner's manual (manufacturer)", "url": m["oemManual"]["value"]}] if has(m.get("oemManual")) and m["oemManual"].get("verified") else [])
    mm["parts"] = [dict({k: x.get(k) for k in ("sku", "name", "kind", "price")}, draft="DRAFT" in (x.get("source") or "")) for x in K["parts"]]
    return {"code": P["publicCode"], "test": P.get("env") != "live", "model": mm,
            "unit": {k: u.get(k) for k in ("year", "color", "serialOrVin", "charger", "equipment", "rpmItemId")}}


CSS = """*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;font:16px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#16201b;background:#f6f8f7}
.wrap{max-width:640px;margin:0 auto;padding:0 14px 28px}
header{background:#12382b;color:#fff;padding:12px 14px;display:flex;align-items:center;gap:12px}
header svg{height:26px;width:auto;display:block;flex:none}.gbtn{display:block;text-align:center;min-height:44px;line-height:44px;background:#12382b;color:#fff;text-decoration:none;font-weight:700;border-radius:8px}header b{display:block;letter-spacing:.1em;font-size:14px}header span{font-size:12px;opacity:.85}
.test{background:#b3261e;color:#fff;text-align:center;font-weight:700;font-size:13px;padding:6px}
.ph{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:10px;margin:14px 0 6px;background:#dde3e0}
h1{font-size:23px;line-height:1.2;margin:8px 0 2px;color:#12382b}.pid{margin:0;color:#5c6863;font-size:13px}
h2{font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#12382b;border-bottom:2px solid #ff6d01;padding-bottom:3px;margin:22px 0 8px}
table{width:100%;border-collapse:collapse;background:#fff;border-radius:8px;overflow:hidden}
th,td{text-align:left;vertical-align:top;padding:8px 10px;border-bottom:1px solid #e6ebe8;font-size:15px}
th{width:42%;font-weight:600;color:#4a5650}
.lst{font-style:normal;font-size:11px;color:#7a5a00;background:#fff4d6;border-radius:4px;padding:1px 5px;white-space:nowrap}
.card{background:#fff;border-radius:8px;padding:10px 12px;font-size:15px}.note{color:#5c6863;font-size:14px;margin:6px 0 0}
ul{margin:0;padding-left:1.1em}li{margin:3px 0}
.btns{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px}
.btns a{display:block;text-align:center;background:#12382b;color:#fff;text-decoration:none;font-weight:700;border-radius:8px;padding:12px 4px;font-size:15px}
.btns a.alt{background:#fff;color:#12382b;border:1.5px solid #12382b}
.src{font-style:normal;font-size:11px;color:#1f5a43;background:#e4f1ea;border-radius:4px;padding:1px 5px;white-space:nowrap}
.parts{list-style:none;padding:0;margin:0}.parts li{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 0;border-top:1px solid #e6ebe8}
.pbtn,#gf button{min-height:44px;border:0;border-radius:8px;background:#ff6d01;color:#fff;font-weight:700;font-size:15px;padding:0 14px}
#gf label{display:block;font-size:14px;margin:8px 0;color:#4a5650}#gf input:not([type=checkbox]){display:block;width:100%;min-height:44px;font-size:16px;border:1px solid #c9d2cd;border-radius:8px;padding:0 10px;margin-top:4px}
#gf .ck{display:flex;gap:8px;align-items:flex-start}#gf button{width:100%;margin-top:6px}.hp{position:absolute;left:-9999px}.msg{font-size:14px;margin:8px 0 0}
footer{margin-top:24px;font-size:12px;color:#5c6863;text-align:center}
@media (prefers-color-scheme:dark){body{background:#0d1411;color:#e7ece9}table,.card{background:#16201b}th{color:#a9b8b0}td,th{border-color:#26332c}
h1,h2{color:#cfe7dc}.btns a.alt{background:#16201b;color:#cfe7dc;border-color:#cfe7dc}}"""


MASTER_SVG = open(os.path.join(ROOT, "passport", "sce406-logo.svg")).read().replace(' role="img" aria-label="SCE406"', ' role="img" aria-label="SCE406 Sweeney Creek Equipment"')


def build(V, depth="../../"):
    m, u = V["model"], V["unit"]
    title = m.get("displayName") or " ".join(str(m[k]["value"]) for k in ("make", "model") if has(m.get(k)))
    mm = [m.get(k) for k in ("make", "model") if has(m.get(k))]
    mk = " ".join(E(f["value"]) for f in mm) + ("" if all(f.get("verified") for f in mm) else ' <i class="lst">to confirm</i>') if mm else None
    ident = [("Make / model", mk), ("Year", val(u.get("year"), "to confirm")), ("Color", val(u.get("color"), "to confirm")),
             ("Serial / VIN", serial_last4(u.get("serialOrVin"))), ("Charger", val(u.get("charger"), "to confirm"))]
    rows = "".join("<tr><th>%s</th><td>%s</td></tr>" % (a, b) for a, b in ident if b)
    specs = "".join("<tr><th>%s</th><td>%s</td></tr>" % (E(s["label"]), val(s)) for s in m.get("specs", []) if has(s))
    inc = "".join("<li>%s</li>" % E(x) for x in u.get("equipment") or [])
    mt = m.get("maintenance") or []
    maint = ("<table><tr><th>When</th><td><b>What</b></td></tr>" +
             "".join("<tr><th>%s</th><td>%s%s</td></tr>" % (E(x["interval"]), E(x["task"]), ' <i class="src">' + E(x["source"]) + '</i>' if x.get("source") else "") for x in mt) + "</table>"
             if mt else '<div class="card">%s</div>' % E(m.get("maintenanceNote") or "Service schedule coming soon."))
    mans = m.get("manuals") or []
    manual = ('<div class="card"><ul>' + "".join('<li><a href="%s" rel="noopener">%s</a></li>' % (E(x["url"]), E(x.get("title") or "Manual")) for x in mans) + '</ul></div>'
              if mans else '<div class="card">Owner\'s manual: not yet on file. We add it here as soon as we have the manufacturer\'s copy for this exact machine.</div>')
    parts = m.get("parts") or []
    parts_html = ('<div class="card"><p class="note" style="margin-top:0">Checked to fit this machine. Tap to request – we confirm price and availability before anything is charged.</p><ul class="parts">' +
                  "".join('<li><span>%s%s%s</span><button type="button" class="pbtn" data-part="%s">Request</button></li>' % (E(x["name"]), ' <i class="lst">DRAFT – fit not checked</i>' if x.get("draft") else "", (' · $' + format(x["price"], ",")) if isinstance(x.get("price"), (int, float)) else "", E(x.get("sku") or x["name"])) for x in parts) + '</ul></div>') if parts else \
                 '<div class="card">Need a part or attachment? Call, text or email with your passport number and we\'ll find what fits.</div>'
    photo = ('<img class="ph" src="%s%s" alt="%s">' % (depth, E(m["photos"][0]), E(title))) if m.get("photos") else ""
    listed = any(not s.get("verified") for s in m.get("specs", []) if has(s))
    code = E(V["code"])
    intake = INTAKE["test" if V["test"] else "live"]
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>{E(title)} · SCE406 Equipment Passport</title><style>{CSS}</style></head><body>
<header>{MASTER_SVG}<div><b>EQUIPMENT PASSPORT</b><span>Sweeney Creek Equipment · Florence, Montana</span></div></header>
{'<div class="test">TEST PASSPORT – sample only, not a real machine record</div>' if V["test"] else ''}
<main class="wrap">{photo}
<h1>{E(title)}</h1><p class="pid">Passport {code}</p>
<h2>This machine</h2><table>{rows}</table>
{('<h2>Specifications</h2><table>' + specs + '</table>' + ('<p class="note"><i class="lst">maker\'s listing</i> = figure from the manufacturer\'s listing, not yet confirmed by SCE406.</p>' if listed else '')) if specs else ''}
{('<h2>Included equipment</h2><div class="card"><ul>' + inc + '</ul></div>') if inc else ''}
<h2>Care &amp; maintenance</h2>{maint}
<h2>Manuals</h2>{manual}
<h2>Parts &amp; attachments</h2>{parts_html}
<h2>My Garage</h2><div class="card"><p style="margin:0 0 10px">Own this machine? Add it to your free Garage for service reminders, your hour log and history.</p><a class="gbtn" href="{depth}garage/?code={code}">Open My Garage</a></div>
<h2>Request a part</h2><div class="card" id="gar"><p style="margin:0 0 8px">Tap <b>Request</b> on a part above, or tell us what you need for <b>{code}</b>.</p>
<form id="gf" novalidate><input type="text" name="website" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
<label>Your name<input name="name" autocomplete="name" required></label><label>Email or mobile<input name="contact" autocomplete="email" required></label>
<label class="ck"><input type="checkbox" name="consent" required> SCE406 may contact me about this machine. Nothing is shared or sold.</label>
<button type="submit">Send request</button><p class="msg" role="status"></p></form></div>
<h2>Parts &amp; service</h2><div class="btns"><a href="tel:{PHONE}">Call</a><a class="alt" href="sms:{PHONE}?&amp;body=Passport%20{code}%3A%20">Text</a><a class="alt" href="mailto:{EMAIL}?subject=Passport%20{code}">Email</a></div>
<p class="note">Mention passport <b>{code}</b> so we know exactly which machine you have. {E(PHONE_TXT)}</p>
<footer>Sweeney Creek Equipment · Florence, Montana · sce406.com<br>This page shows machine information only – no owner details.</footer>
</main>
<script>(()=>{{const CODE="{code}",URL_="{intake}",ITEM="{E(u.get('rpmItemId') or '')}";
const id=p=>p+"-"+Date.now().toString(36).toUpperCase().slice(-6)+Math.random().toString(36).slice(2,4).toUpperCase();
const send=(rec,hp)=>fetch(URL_,{{method:"POST",headers:{{"content-type":"application/json"}},body:JSON.stringify({{rec,website:hp||""}})}}).then(r=>r.json());
const f=document.getElementById("gf"),msg=f.querySelector(".msg");
f.addEventListener("submit",e=>{{e.preventDefault();const d=new FormData(f);
 if(!d.get("name")||!d.get("contact")||!d.get("consent")){{msg.textContent="Please add your name and email or mobile, and tick the box.";return;}}
 const pt=f.dataset.part||"";const rec={{requestId:id("R"),requestType:"Parts request",source:"SCE406 Passport",passport:CODE,itemId:ITEM,part:pt,customerName:d.get("name"),customerContact:d.get("contact"),consent:"yes",notes:(pt?"Part "+pt:"Part request")+" for passport "+CODE}};
 msg.textContent="Sending…";send(rec,d.get("website")).then(j=>{{msg.textContent=j.ok?"Request sent"+" – thank you. Reference "+j.ref+". We'll reply to you directly.":"Couldn't send. Please call or text (406) 646-6225.";if(j.ok)f.querySelector("button").disabled=true;}}).catch(()=>{{msg.textContent="Couldn't send. Please call or text (406) 646-6225.";}});}});
document.querySelectorAll(".pbtn").forEach(b=>b.addEventListener("click",()=>{{f.dataset.part=b.dataset.part;f.querySelector("button").textContent="Request "+b.dataset.part;f.querySelector("button").disabled=false;msg.textContent="Add your name and contact – we'll confirm price and availability before anything is charged.";document.getElementById("gar").scrollIntoView({{behavior:"smooth"}});}}));
}})();</script></body></html>"""


LOOKUP = """<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Find your Equipment Passport · SCE406</title><style>%s
#lf input{display:block;width:100%%;min-height:48px;font-size:18px;text-transform:uppercase;border:1px solid #c9d2cd;border-radius:8px;padding:0 12px;margin:8px 0}
#lf button{width:100%%;min-height:48px;border:0;border-radius:8px;background:#ff6d01;color:#fff;font-weight:700;font-size:16px}</style></head><body>
<header>%s<div><b>EQUIPMENT PASSPORT</b><span>Sweeney Creek Equipment · Florence, Montana</span></div></header>
<main class="wrap"><h1>Find your machine</h1><p>Type the passport code printed under the QR code on your decal or passport card.</p>
<form id="lf" class="card"><label for="c">Passport code</label><input id="c" placeholder="e.g. GC42S-AB12" autocomplete="off" autocapitalize="characters" required>
<button>Open my passport</button><p class="note" id="e" role="status"></p></form>
<p class="note">Can't find the code? Call or text <a href="tel:%s">%s</a>.</p></main>
<script>document.getElementById("lf").addEventListener("submit",e=>{e.preventDefault();const v=document.getElementById("c").value.trim().toUpperCase().replace(/\\s+/g,"");
if(!/%s/.test(v)){document.getElementById("e").textContent="That doesn't look like a passport code – it's letters and numbers with one dash.";return;}
location.href="./"+encodeURIComponent(v)+"/";});</script></body></html>"""


FALLBACK = r"""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Equipment Passport · SCE406</title><style>%s</style></head><body>
<header>%s<div><b>EQUIPMENT PASSPORT</b><span>Sweeney Creek Equipment · Florence, Montana</span></div></header>
<main class="wrap"><h1 id="t">Equipment Passport</h1><p class="pid" id="pid"></p>
<div class="card" id="st" role="status" style="margin-top:12px">Loading…</div>
<div id="mk"></div>
<h2>My Garage</h2><div class="card"><p style="margin:0 0 10px">Own this machine? Your Garage keeps your service reminders, hour log and history.</p><a class="gbtn" id="ga" href="/garage/">Open My Garage</a></div>
<h2>Parts &amp; service</h2><div class="btns"><a href="tel:%s">Call</a><a class="alt" id="sx" href="sms:%s">Text</a><a class="alt" id="em" href="mailto:%s">Email</a></div>
<p class="note">Mention your passport code so we know exactly which machine you have. %s · <a href="/p/">Look up another code</a></p>
<footer>Sweeney Creek Equipment · Florence, Montana · sce406.com<br>This page shows machine information only – no owner details.</footer></main>
<script>(()=>{const RE=/%s/,$=i=>document.getElementById(i),esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const seg=decodeURIComponent((location.pathname.split("/p/")[1]||"").split("/")[0]||"").trim().toUpperCase();
if(!RE.test(seg)){$("t").textContent="Passport not found";$("st").innerHTML="That address doesn't contain a passport code. <a href=\"/p/\">Type your code</a> – it's printed under the QR code on your decal or passport card.";return;}
$("pid").textContent="Passport "+seg;const api=new URLSearchParams(location.search).get("api");$("ga").href="/garage/?code="+encodeURIComponent(seg)+(api?"&api="+encodeURIComponent(api):"");$("sx").href="sms:%s?&body="+encodeURIComponent("Passport "+seg+": ");$("em").href="mailto:%s?subject="+encodeURIComponent("Passport "+seg);
const pre=seg.split("-")[0];
fetch("/p/models.json",{cache:"no-store"}).then(r=>r.ok?r.json():{}).catch(()=>({})).then(M=>{const m=M[pre];
 $("st").innerHTML="<b>This machine's own passport page isn't published yet.</b> We publish it once the machine's details are checked. Your Garage and service requests already work with code <b>"+esc(seg)+"</b>.";
 if(!m){return;}
 $("t").textContent=m.title;
 let h="<h2>About this model</h2><div class=\"card\">General information for the "+esc(m.title)+". Details for your exact machine (year, serial, included equipment) appear here once published.</div>";
 if(m.maintenance&&m.maintenance.length)h+="<h2>Care &amp; maintenance</h2><table><tr><th>When</th><td><b>What</b></td></tr>"+m.maintenance.map(x=>"<tr><th>"+esc(x.interval)+"</th><td>"+esc(x.task)+(x.source?" <i class=\"src\">"+esc(x.source)+"</i>":"")+"</td></tr>").join("")+"</table>";
 h+="<h2>Manuals</h2><div class=\"card\">"+(m.manuals&&m.manuals.length?"<ul>"+m.manuals.map(x=>"<li><a rel=\"noopener\" href=\""+esc(x.url)+"\">"+esc(x.title||"Manual")+"</a></li>").join("")+"</ul>":"Owner's manual: not yet on file. We add it as soon as we have the manufacturer's copy.")+"</div>";
 if(m.parts&&m.parts.length)h+="<h2>Parts &amp; attachments</h2><div class=\"card\"><ul>"+m.parts.map(x=>"<li>"+esc(x.name)+(x.draft?" <i class=\"lst\">DRAFT – fit not checked</i>":"")+"</li>").join("")+"</ul><p class=\"note\">Call, text or email with your passport code to request a part – we confirm fit, price and availability first.</p></div>";
 $("mk").innerHTML=h;});
})();</script></body></html>"""


def model_entry(V):
    m = V["model"]
    title = m.get("displayName") or " ".join(str(m[k]["value"]) for k in ("make", "model") if has(m.get(k)))
    return {"title": title, "maintenance": [{k: x.get(k) for k in ("interval", "task", "source")} for x in (m.get("maintenance") or [])],
            "manuals": [{"title": x.get("title"), "url": x["url"]} for x in (m.get("manuals") or []) if x.get("url")],
            "parts": [{"name": x.get("name"), "draft": bool(x.get("draft"))} for x in (m.get("parts") or [])]}


def main():
    global SHOW_DRAFTS, FEED_MODELS
    a = sys.argv[1:]
    SHOW_DRAFTS = "--show-drafts" in a
    if "--feed" in a:
        FEED_MODELS.update(json.load(open(a[a.index("--feed") + 1])).get("passportModels") or {})
    out = a[a.index("--out") + 1] if "--out" in a else ROOT
    src = [x for i, x in enumerate(a) if x.endswith(".json") and (i == 0 or a[i - 1] != "--feed")][0]
    V = public_view(json.load(open(src)))
    page = build(V)
    d = os.path.join(out, "p", V["code"]); os.makedirs(d, exist_ok=True)
    open(os.path.join(d, "index.html"), "w").write(page)
    open(os.path.join(out, "p", "index.html"), "w").write(LOOKUP % (CSS, MASTER_SVG, PHONE, PHONE_TXT, CODE_RE))
    # Unknown code (e.g. a registered machine whose own page isn't published yet): Cloudflare Pages serves p/404.html
    # instead of silently falling back to the storefront. Model-level facts only (same public rules), never unit data.
    mj = os.path.join(out, "p", "models.json")
    M = json.load(open(mj)) if os.path.exists(mj) else {}
    M[V["code"].split("-")[0]] = model_entry(V)
    json.dump(M, open(mj, "w"), indent=1)
    open(os.path.join(out, "p", "404.html"), "w").write(FALLBACK % (CSS, MASTER_SVG, PHONE, PHONE, EMAIL, E(PHONE_TXT), CODE_RE, PHONE, EMAIL))
    root404 = os.path.join(out, "404.html")
    if not os.path.exists(root404):
        open(root404, "w").write('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page not found · SCE406</title><body style="font:16px/1.5 system-ui;max-width:560px;margin:40px auto;padding:0 16px"><h1>Page not found</h1><p>That page isn\'t here. <a href="/">Go to the SCE406 home page</a> or call (406) 646-6225.</p></body>')
    print(os.path.join(d, "index.html"))


if __name__ == "__main__":
    main()
