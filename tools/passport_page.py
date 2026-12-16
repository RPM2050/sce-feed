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
    return {"code": P["publicCode"], "test": P.get("env") != "live", "model": m,
            "unit": {k: u.get(k) for k in ("year", "color", "serialOrVin", "charger", "equipment", "rpmItemId")}}


CSS = """*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;font:16px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#16201b;background:#f6f8f7}
.wrap{max-width:640px;margin:0 auto;padding:0 14px 28px}
header{background:#12382b;color:#fff;padding:12px 14px;display:flex;align-items:center;gap:12px}
header img{height:34px;width:auto}header b{display:block;letter-spacing:.1em;font-size:14px}header span{font-size:12px;opacity:.85}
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
footer{margin-top:24px;font-size:12px;color:#5c6863;text-align:center}
@media (prefers-color-scheme:dark){body{background:#0d1411;color:#e7ece9}table,.card{background:#16201b}th{color:#a9b8b0}td,th{border-color:#26332c}
h1,h2{color:#cfe7dc}.btns a.alt{background:#16201b;color:#cfe7dc;border-color:#cfe7dc}}"""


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
             "".join("<tr><th>%s</th><td>%s</td></tr>" % (E(x["interval"]), E(x["task"])) for x in mt) + "</table>"
             if mt else '<div class="card">%s</div>' % E(m.get("maintenanceNote") or "Service schedule coming soon."))
    man = m.get("oemManual") or {}
    manual = ('<div class="card"><a href="%s" rel="noopener">Owner\'s manual (manufacturer)</a></div>' % E(man["value"])
              if has(man) and man.get("verified") else
              '<div class="card">Owner\'s manual: not yet on file. We add it here as soon as we have the manufacturer\'s copy for this exact machine.</div>')
    photo = ('<img class="ph" src="%s%s" alt="%s">' % (depth, E(m["photos"][0]), E(title))) if m.get("photos") else ""
    listed = any(not s.get("verified") for s in m.get("specs", []) if has(s))
    code = E(V["code"])
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>{E(title)} · SCE406 Equipment Passport</title><style>{CSS}</style></head><body>
<header><img src="{depth}img/sce-logo-sm.png" alt="SCE406"><div><b>EQUIPMENT PASSPORT</b><span>Sweeney Creek Equipment · Florence, Montana</span></div></header>
{'<div class="test">TEST PASSPORT – sample only, not a real machine record</div>' if V["test"] else ''}
<main class="wrap">{photo}
<h1>{E(title)}</h1><p class="pid">Passport {code}</p>
<h2>This machine</h2><table>{rows}</table>
{('<h2>Specifications</h2><table>' + specs + '</table>' + ('<p class="note"><i class="lst">maker\'s listing</i> = figure from the manufacturer\'s listing, not yet confirmed by SCE406.</p>' if listed else '')) if specs else ''}
{('<h2>Included equipment</h2><div class="card"><ul>' + inc + '</ul></div>') if inc else ''}
<h2>Care &amp; maintenance</h2>{maint}
<h2>Manuals</h2>{manual}
<h2>Parts &amp; service</h2><div class="btns"><a href="tel:{PHONE}">Call</a><a class="alt" href="sms:{PHONE}?&amp;body=Passport%20{code}%3A%20">Text</a><a class="alt" href="mailto:{EMAIL}?subject=Passport%20{code}">Email</a></div>
<p class="note">Mention passport <b>{code}</b> so we know exactly which machine you have. {E(PHONE_TXT)}</p>
<footer>Sweeney Creek Equipment · Florence, Montana · sce406.com<br>This page shows machine information only – no owner details.</footer>
</main></body></html>"""


def main():
    a = sys.argv[1:]
    out = a[a.index("--out") + 1] if "--out" in a else ROOT
    src = [x for x in a if x.endswith(".json")][0]
    V = public_view(json.load(open(src)))
    page = build(V)
    d = os.path.join(out, "p", V["code"]); os.makedirs(d, exist_ok=True)
    open(os.path.join(d, "index.html"), "w").write(page)
    print(os.path.join(d, "index.html"))


if __name__ == "__main__":
    main()
