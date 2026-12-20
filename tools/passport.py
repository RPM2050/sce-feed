"""SCE406 Equipment Passport – one double-sided US-letter card (laminated) + a weatherproof QR decal.
Rob Dec 15 (Hub rows 648–649): 1–2 pages of plain verified machine facts, current orange/white SCE406 logo,
no cover page, no staff checklist, no inspection/service-log pages (those stay in RPM / My Garage).
Input: Passport record (RPM Model + Unit + Order; see passport/samples/*.json). Every field is {value, source, verified}.
Customer copy shows VERIFIED facts only. Unverified supplier figures print as "maker's listing" (never as established
facts); missing facts are left out, with one compact "still being confirmed" note. Internal gaps go to
passport/out/<id>-gaps.txt for RPM, not onto the card. QR is permanent and public (model info only, no PII/prices).
Usage: python3 tools/passport.py passport/samples/26-041.json [--pdf]"""
import json, sys, os, html, io, base64, datetime
import qrcode, qrcode.image.svg

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "sce406.com"
E = lambda s: html.escape(str(s if s is not None else ""))
has = lambda f: isinstance(f, dict) and f.get("value") not in (None, "")

def val(f, listing_ok=True, tag="maker's listing"):
    """Customer text for a fact: verified → plain; unverified → marked (never shown as established); missing → None."""
    if not has(f): return None
    if f.get("verified"): return E(f["value"])
    return E(f["value"]) + ' <i class="lst">' + E(tag) + '</i>' if listing_ok else None

def qr_svg(url, scale=10):
    img = qrcode.make(url, image_factory=qrcode.image.svg.SvgPathImage, box_size=scale, border=4,
                      error_correction=qrcode.constants.ERROR_CORRECT_Q)
    b = io.BytesIO(); img.save(b); return b.getvalue().decode()

def img64(path):
    p = os.path.join(ROOT, path)
    return "data:image/jpeg;base64," + base64.b64encode(open(p, "rb").read()).decode() if os.path.exists(p) else ""

def gaps(P):
    m, u, s = P["model"], P["unit"], P["sale"]; g = []
    for k in ("make", "model"):
        if not (has(m[k]) and m[k].get("verified")): g.append("Model " + k + ": " + (m[k].get("source") or ""))
    for sp in m.get("specs", []):
        if not sp.get("verified"): g.append(sp["label"] + " (listing figure): " + sp.get("source", ""))
    for k, l in (("year", "Model year"), ("serialOrVin", "Serial / VIN"), ("charger", "Charger")):
        if not (has(u[k]) and u[k].get("verified")): g.append(l + ": " + (u[k].get("source") or "not recorded"))
    if not has(m.get("oemManual") or {}): g.append("Owner's manual: " + (m.get("oemManual") or {}).get("source", "not on file"))
    if not m.get("maintenance"): g.append("Maintenance schedule: manufacturer schedule not on file")
    if not has(s.get("seller") or {}): g.append("Seller legal entity: " + (s.get("seller") or {}).get("source", ""))
    return g

def build(P):
    m, u = P["model"], P["unit"]
    pub = "https://" + SITE + "/p/" + P["publicCode"]; short = SITE + "/p/" + P["publicCode"]
    G = gaps(P); draft = bool(G) or P.get("env") == "test"
    logo = open(os.path.join(ROOT, "passport", "sce406-logo.svg")).read()
    photo = img64(m["photos"][0]) if m.get("photos") else ""
    C = "to confirm"
    ident = [("Make / model", " ".join(x for x in (val(m["make"], True, C), val(m["model"], True, C)) if x)), ("Year", val(u["year"], True, C)),
             ("Serial / VIN", val(u["serialOrVin"], False)), ("Color", val(u["color"], True, C)), ("Hours at sale", val(u["hours"], True, C)),
             ("Charger", val(u["charger"], False)), ("Item ID", E(u["rpmItemId"]))]
    rows = "".join('<tr><th>' + a + '</th><td>' + b + '</td></tr>' for a, b in ident if b)
    specs = "".join('<tr><th>' + E(sp["label"]) + '</th><td>' + val(sp) + '</td></tr>' for sp in m.get("specs", []) if has(sp))
    missing = [l for l, f in (("serial number", u["serialOrVin"]), ("charger", u["charger"])) if not has(f)]
    inc = ", ".join(u.get("equipment", []))
    maint = ('<table class="t"><thead><tr><th>When</th><th>What</th></tr></thead><tbody>' +
             "".join('<tr><td>' + E(x["interval"]) + '</td><td>' + E(x["task"]) + '</td></tr>' for x in m["maintenance"]) + '</tbody></table>'
             if m.get("maintenance") else '<p class="note">The manufacturer\'s service schedule for this exact model is being added – scan the QR code for the current version. Until then follow the owner\'s manual and ask us before any service.</p>')
    manual = val(m.get("oemManual") or {}, False) or "Scan the QR code – we post the manufacturer's documents there as we receive them."
    css = open(os.path.join(ROOT, "passport", "passport.css")).read()
    card = f'''<section class="side front">
 <header class="band"><div class="logo">{logo}</div><div class="bt"><b>EQUIPMENT PASSPORT</b><span>Sweeney Creek Equipment · Florence, Montana</span></div></header>
 <div class="top"><div><h1>{E(m["displayName"])}</h1><p class="pid">Passport {E(P["passportId"])} · Item {E(u["rpmItemId"])}</p></div>
  {('<img class="ph" src="' + photo + '" alt="">') if photo else ''}</div>
 <div class="cols"><div><h2>This machine</h2><table class="t">{rows}</table>
   {('<p class="note">Still being confirmed: ' + E(", ".join(missing)) + '.</p>') if missing else ''}
   {('<h2>Included</h2><p class="inc">' + E(inc) + '</p>') if inc else ''}</div>
  <div><h2>Specifications</h2><table class="t">{specs}</table><p class="note">"Maker's listing" = the manufacturer's advertised figure, not independently measured.</p></div></div>
 <div class="qrrow"><div class="qr">{qr_svg(pub)}</div><div><b>Scan for manuals, service, parts and support</b><p class="url">{E(short)}</p>
  <p class="note">Public machine information only – never your name or purchase. Owners can sign in to My SCE406 Garage for their records.</p></div></div>
</section>
<section class="side back">
 <header class="band thin"><div class="logo">{logo}</div><div class="bt"><b>{E(m["displayName"])}</b><span>Passport {E(P["passportId"])}</span></div></header>
 <h2>Before every drive</h2><ul>
  <li>Check tires, wheels, seats and restraints; look for leaks, damage or loose parts.</li>
  <li>Confirm steering, service brake, parking brake, direction selector, horn and lights work before traffic or slopes.</li>
  <li>Every rider in a seat. No overloading, sharp high-speed turns or steep side slopes. Drive only where it's permitted.</li></ul>
 <h2>Charging &amp; storage</h2><ul>
  <li>Use only the charger approved for your battery, and follow the manufacturer's charging, temperature and storage instructions.</li>
  <li>Never use a damaged cord, plug or battery. Stop if you notice heat, odor, swelling or smoke – move away and call 911 if there's fire.</li></ul>
 <h2>Maintenance</h2>{maint}
 <h2>Documents &amp; parts</h2><table class="t"><tr><th>Owner's manual</th><td>{manual}</td></tr>
  <tr><th>Parts &amp; service</th><td>Call 406-646-6225 or visit {E(SITE)} with your passport number.</td></tr></table>
 <p class="foot">The manufacturer's manual governs operation, maintenance and safety. Generated {datetime.date.today().isoformat()} from SCE406 records.</p>
</section>'''
    decal = f'''<section class="decalpage"><h2>QR decal proof – 3 × 3 in, weatherproof vinyl, actual size</h2>
 <div class="decal"><div class="dlogo">{logo}</div><div class="dqr">{qr_svg(pub, 8)}</div><div class="did">{E(P["publicCode"])}</div><div class="durl">{E(short)}</div></div>
 <p class="note">Place on a flat, clean surface near the operator station – never over the serial plate, safety labels or controls. Scan-test at printed size before installing.</p></section>'''
    doc = lambda body, cls="": f'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Equipment Passport {E(P["passportId"])}</title><style>{css}</style></head><body class="{cls}{" draft" if draft else ""}">{body}</body></html>'
    return doc(card), doc(decal, "decalbody"), G

if __name__ == "__main__":
    P = json.load(open(sys.argv[1])); base = os.path.join(ROOT, "passport", "out", P["passportId"])
    card, decal, G = build(P)
    open(base + ".html", "w").write(card); open(base + "-decal.html", "w").write(decal)
    open(base + "-gaps.txt", "w").write("\n".join(G) + "\n"); print(base, "gaps:", len(G))
    if "--pdf" in sys.argv:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            b = p.chromium.launch(executable_path="/usr/bin/google-chrome"); pg = b.new_page()
            for h in (base + ".html", base + "-decal.html"):
                pg.goto("file://" + h); pg.pdf(path=h[:-5] + ".pdf", format="Letter", print_background=True, margin={"top": "0.4in", "bottom": "0.4in", "left": "0.45in", "right": "0.45in"})
            b.close()
        print("pdf ok")
