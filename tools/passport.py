"""SCE406 Equipment Passport – builds the branded, print-ready ownership packet for one unit.
Input: a Passport record (RPM Model + Unit + Order + Inspection; see passport/samples/*.json).
Output: passport/out/<passportId>.html (open/print) and .pdf.
Rules: an unverified or missing fact prints as a visible flag, never as a guess. No warranty wording.
The QR code is permanent and public: it opens the model's public page (manuals, safety, parts, support) –
no names, prices or private data. Sale and service history live behind the My SCE406 Garage sign-in.
Usage: python3 tools/passport.py passport/samples/26-041.json [--pdf]"""
import json, sys, os, html, io, base64, datetime
import qrcode, qrcode.image.svg

SITE = "https://sce406.com"
E = lambda s: html.escape(str(s if s is not None else ""))
FLAG = '<span class="flag">Not yet verified</span>'

def fact(f):
    if isinstance(f, dict):
        if f.get("value") in (None, ""): return '<span class="flag missing">Missing – ' + E(f.get("source") or "to be recorded") + '</span>'
        return E(f["value"]) + ("" if f.get("verified") else ' <span class="flag" title="' + E(f.get("source")) + '">unverified</span>')
    return E(f)

def qr_svg(url):
    img = qrcode.make(url, image_factory=qrcode.image.svg.SvgPathImage, box_size=10, border=2)
    b = io.BytesIO(); img.save(b); return b.getvalue().decode()

def img64(path):
    p = path if os.path.isabs(path) else os.path.join(ROOT, path)
    if not os.path.exists(p): return ""
    ext = "png" if p.endswith(".png") else "jpeg"
    return "data:image/" + ext + ";base64," + base64.b64encode(open(p, "rb").read()).decode()

def unknowns(P):
    out = []
    def chk(label, f):
        if isinstance(f, dict) and (f.get("value") in (None, "") or not f.get("verified")): out.append((label, f.get("source", "")))
    m, u, s = P["model"], P["unit"], P["sale"]
    for k in ("make", "model"): chk("Model " + k, m[k])
    for sp in m.get("specs", []): chk(sp["label"], sp)
    chk("Owner's manual", m.get("oemManual") or {})
    for k, l in (("year", "Model year"), ("serialOrVin", "Serial / VIN"), ("color", "Color"), ("hours", "Hours"), ("charger", "Charger")): chk(l, u[k])
    chk("Seller legal entity", s["seller"])
    if not m.get("maintenance"): out.append(("Maintenance schedule", "manufacturer schedule not on file"))
    if any(i["status"] is None for i in P["inspection"]["items"]): out.append(("Pre-delivery inspection", "not completed"))
    return out

def build(P):
    m, u, s, ins = P["model"], P["unit"], P["sale"], P["inspection"]
    pub = SITE + "/p/" + P["publicCode"]
    U = unknowns(P); draft = bool(U) or P.get("env") == "test"
    logo = img64("img/sce-logo.png"); photo = img64(m["photos"][0]) if m.get("photos") else ""
    money = lambda v: "$" + format(v, ",.0f") if isinstance(v, (int, float)) else "–"
    insp = "".join('<tr><td>' + E(i["item"]) + '</td><td class="box">' + ({"ok": "✓ OK", "fixed": "✓ Fixed", "na": "N/A"}.get(i["status"], "") if i["status"] else "☐") + '</td><td class="ln"></td></tr>' for i in ins["items"])
    maint = ("".join('<tr><td>' + E(x["interval"]) + '</td><td>' + E(x["task"]) + '</td><td class="src">' + E(x["source"]) + '</td></tr>' for x in m["maintenance"])
             if m.get("maintenance") else '<tr><td colspan="3" class="flagrow">' + E(m.get("maintenanceNote")) + '</td></tr>')
    log = "".join('<tr><td class="ln"></td><td class="ln"></td><td class="ln"></td><td class="ln"></td></tr>' for _ in range(6))
    specs = "".join('<tr><th>' + E(sp["label"]) + '</th><td>' + fact(sp) + '</td></tr>' for sp in m.get("specs", []))
    lines = "".join('<tr><td>' + E(l["label"]) + '</td><td class="r">' + money(l["amount"]) + '</td></tr>' for l in s["lines"])
    staff = ('<section class="page staff"><h2>Before handover – staff checklist <small>(this page is removed from the customer copy)</small></h2><p>' + str(len(U)) +
             ' items still need a verified value. Nothing below is guessed.</p><table class="grid"><tbody>' +
             "".join('<tr><th>' + E(a) + '</th><td>' + E(b) + '</td></tr>' for a, b in U) + '</tbody></table></section>') if U else ""
    css = open(os.path.join(ROOT, "passport", "passport.css")).read()
    return f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Equipment Passport {E(P["passportId"])}</title><style>{css}</style></head>
<body class="{"draft" if draft else ""}">
{staff}
<section class="page cover">
 <header><img class="logo" src="{logo}" alt="Sweeney Creek Equipment"><div><b>SCE406</b><span>Sweeney Creek Equipment · Florence, Montana</span></div></header>
 <p class="kicker">Equipment Passport</p>
 <h1>{E(m["displayName"])}</h1>
 <p class="sub">{fact(m["make"])} {fact(m["model"])} · Item {E(u["rpmItemId"])} · Passport {E(P["passportId"])}</p>
 {('<img class="hero" src="' + photo + '" alt="">') if photo else ''}
 <div class="qrbox"><div class="qr">{qr_svg(pub)}</div><div><b>Scan for your cart's manuals, safety, parts and support.</b><p>{E(pub)}</p>
  <p class="fine">This code is permanent and public – it shows model information only, never your name or purchase. Your sale and service history are in <b>My SCE406 Garage</b> (sign-in required).</p></div></div>
</section>
<section class="page">
 <h2>1 · Your equipment</h2>
 <table class="grid"><tbody>
  <tr><th>Make / model</th><td>{fact(m["make"])} {fact(m["model"])}</td></tr>
  <tr><th>Model year</th><td>{fact(u["year"])}</td></tr>
  <tr><th>Serial / VIN</th><td>{fact(u["serialOrVin"])}</td></tr>
  <tr><th>Color</th><td>{fact(u["color"])}</td></tr>
  <tr><th>Hours at sale</th><td>{fact(u["hours"])}</td></tr>
  <tr><th>Charger</th><td>{fact(u["charger"])}</td></tr>
  <tr><th>Included equipment</th><td>{E(", ".join(u.get("equipment", [])))}</td></tr>
 </tbody></table>
 <h3>Specifications</h3><table class="grid"><tbody>{specs}</tbody></table>
 <p class="fine">Specifications marked "unverified" come from the supplier's listing and are being checked against the manufacturer's documents.</p>
</section>
<section class="page">
 <h2>2 · Bill of sale</h2>
 <p class="fine">SCE406 sales record. This is not a Montana title-transfer form; titled vehicles also use the official Montana MVD forms.</p>
 <table class="grid"><tbody>
  <tr><th>Order</th><td>{E(s["orderId"])}</td></tr><tr><th>Date</th><td>{E(s["date"])}</td></tr>
  <tr><th>Seller</th><td>{fact(s["seller"])}, {E(s["sellerAddress"])}</td></tr>
  <tr><th>Buyer</th><td>{fact(s["buyer"])}</td></tr>
  <tr><th>Equipment</th><td>{fact(m["make"])} {fact(m["model"])}, serial {fact(u["serialOrVin"])}</td></tr>
 </tbody></table>
 <table class="grid money"><tbody>{lines}<tr><td>Sales tax (Montana has no general sales tax)</td><td class="r">{money(s["salesTax"])}</td></tr><tr class="tot"><td>Total</td><td class="r">{money(s["total"])}</td></tr></tbody></table>
 <p>Payment: {E(s["payment"])}</p>
 <div class="sign"><div>Seller signature / date</div><div>Buyer signature / date</div></div>
</section>
<section class="page">
 <h2>3 · Pre-delivery inspection</h2>
 <p>Inspected by: {E(ins["by"]) or "________________"} &nbsp; Date: {E(ins["date"]) or "__________"}</p>
 <table class="grid insp"><thead><tr><th>Item</th><th>Result</th><th>Notes</th></tr></thead><tbody>{insp}</tbody></table>
</section>
<section class="page">
 <h2>4 · Quick start &amp; safety</h2>
 <p class="fine">General guidance. The manufacturer's manual for your exact cart, battery and charger governs operation, maintenance and safety.</p>
 <h3>Before every drive</h3><ul>
  <li>Check tires, wheels, seats and restraints; confirm charge level; look for leaks, damage or loose parts.</li>
  <li>Confirm steering, service brake, parking brake, direction selector and lights work before traffic or slopes.</li>
  <li>Every passenger in a designated seat. No overloading, sharp high-speed turns or unsafe slopes. Drive only where permitted.</li></ul>
 <h3>Charging &amp; storage</h3><ul>
  <li>Use only the charger approved for your exact battery system, and follow the manufacturer's charging, temperature and storage instructions.</li>
  <li>Don't use damaged cords, plugs or batteries. Stop if you notice heat, odor, swelling or smoke. In a fire, move away and call 911.</li></ul>
 <h2>5 · Maintenance</h2>
 <table class="grid"><thead><tr><th>When</th><th>What</th><th>Source</th></tr></thead><tbody>{maint}</tbody></table>
 <h3>Service log</h3><table class="grid log"><thead><tr><th>Date</th><th>Hours / miles</th><th>Work done</th><th>By</th></tr></thead><tbody>{log}</tbody></table>
</section>
<section class="page">
 <h2>6 · Documents &amp; support</h2>
 <table class="grid"><tbody>
  <tr><th>Owner's manual</th><td>{fact(m["oemManual"])}</td></tr>
  <tr><th>Parts &amp; accessories</th><td>{E(m["parts"])}</td></tr>
  <tr><th>My SCE406 Garage</th><td>Sign in at sce406.com/garage with the email on your order to see your bill of sale, inspection, service history and reminders. <span class="flag">Opening soon</span></td></tr>
  <tr><th>Support</th><td>sce406.com · Florence, Montana · keep your passport number handy: <b>{E(P["passportId"])}</b></td></tr>
 </tbody></table>
 <p class="fine">Generated {datetime.date.today().isoformat()} from SCE406 records{" · TEST / DRAFT" if draft else ""}.</p>
</section>
</body></html>'''

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if __name__ == "__main__":
    P = json.load(open(sys.argv[1])); out = os.path.join(ROOT, "passport", "out", P["passportId"] + ".html")
    open(out, "w").write(build(P)); print(out, "unknowns:", len(unknowns(P)))
    if "--pdf" in sys.argv:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            b = p.chromium.launch(executable_path="/usr/bin/google-chrome"); pg = b.new_page(); pg.goto("file://" + out)
            pg.pdf(path=out[:-5] + ".pdf", format="Letter", print_background=True, margin={"top": "0.5in", "bottom": "0.5in", "left": "0.55in", "right": "0.55in"}); b.close()
        print(out[:-5] + ".pdf")
