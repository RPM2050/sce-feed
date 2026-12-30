"""Eng 02 – Rob Dec 29 22:36/22:44: seven ready-to-order products on SCE406 (preview branch eng02/ready-to-order).
Writes catalog-live.json rev 2 (priced products – the website file may not carry prices) + catalog-content.json sections.
Sources: plate/owner/rpm = our own machines and records; listing = seller listing, confirmed on the actual machine before ordering."""
import json, sys, datetime
ROOT = sys.argv[1]
L = json.load(open(ROOT + "/catalog-live.json")); C = json.load(open(ROOT + "/catalog-content.json"))
W = {m["modelId"]: m for m in json.load(open(ROOT + "/catalog-website.json"))["catalog"]}

TERMS = ["Nothing is charged online. Send an order request and we confirm the exact machine, engine, price and timing with you before you pay.",
         "Every figure marked \u201cFrom the listing\u201d is checked on the actual machine before your order is confirmed.",
         "Free local pickup in Florence, Montana, by appointment. Delivery and freight by individual quote.",
         "Return, cancellation and support terms are written into your quote."]
AV = {"state": "available_to_order", "priceApproved": True}
def R(n, v, s, note=None):
    r = {"n": n, "v": v, "src": s}
    if note: r["note"] = note
    return r

P, CT = [], {}
# 1 QB-480 – plate data from our own machines (existing verified content kept)
q = W["arteer-qb480-skid"]; qc = json.loads(json.dumps(q["content"]))
qc["terms"] = TERMS; qc["related"] = [{"id": "ats-t460-skid", "why": "Nearly the same machine – compare."}, {"id": "sdlanch-ssl1200-skid", "why": "Yanmar diesel step up."}, {"id": "sdlool-1050k-skid", "why": "Kubota diesel, Professional series – demo in Florence."}]
P.append({"modelId": q["modelId"], "name": "Arteer QB-480 mini track loader", "status": "approved", "category": "skid", "series": "Compact",
  "subtitle": "Gas V-twin · 24 hp · tracked", "keySpec": "Gas V-twin · 24 hp · tracked",
  "description": "A compact gas-powered mini track loader for property work, pallets and light bucket work. We own and run QB-480s ourselves, so the figures below come from the plates on our own machines.\n\nAvailable to order. Send an order request and we confirm the machine, its engine build and delivery or pickup with you before you pay.",
  "availability": AV, "price": 5250, "specs": [{"name": "Engine", "value": "Gas V-twin, 24 hp"}, {"name": "Max lift force", "value": "826 lb (plate)"}, {"name": "Auxiliary flow", "value": "6 gal/min"}],
  "specsVerified": True, "photos": []}); CT[q["modelId"]] = qc

# 2 ATS T460 – our purchase records + listing
P.append({"modelId": "ats-t460-skid", "name": "ATS T460 mini track loader", "status": "approved", "category": "skid", "series": "Compact",
  "subtitle": "Gas · 23 hp · tracked", "keySpec": "Gas · 23 hp · tracked",
  "description": "A compact gas mini track loader in the same class as the QB-480. We have bought and sold T460 loaders before, sold under the ATS and LandHonor names.\n\nAvailable to order. Send an order request and we confirm the exact machine, engine and timing with you before you pay.",
  "availability": AV, "price": 4995, "specs": [{"name": "Engine", "value": "Gas, 23 hp"}, {"name": "Lift capacity", "value": "770 lb (seller listing)"}], "specsVerified": False, "photos": []})
CT["ats-t460-skid"] = {"searchTerms": ["track loader", "mini skid", "gas", "t460", "atspower", "landhonor", "compact"],
  "benefits": [{"t": "A machine we know", "d": "We have bought and sold T460 loaders ourselves, under the ATS and LandHonor names.", "src": "rpm"},
               {"t": "Gas power, simple to run", "d": "23 hp gas engine.", "src": "rpm"},
               {"t": "Lower entry price", "d": "Our lowest-priced mini track loader, in the same class as the QB-480.", "src": "offer"}],
  "specGroups": [{"t": "Engine & power", "rows": [R("Rated power", "23 hp", "rpm", "As recorded on the T460 units we bought."), R("Fuel", "Gasoline", "rpm")]},
                 {"t": "Loader", "rows": [R("Lift capacity", "770 lb", "listing")]}],
  "notShown": "engine make, operating weight, hydraulic flow, dimensions and track size – confirmed from the machine's own plate before you order.",
  "related": [{"id": "arteer-qb480-skid", "why": "Nearly the same machine, plate-verified."}, {"id": "sdlanch-ssl1200-skid", "why": "Yanmar diesel step up."}],
  "terms": TERMS}

# 3 SDLANCH SSL1200 (SDLL1200) – Yanmar build; seller listing
P.append({"modelId": "sdlanch-ssl1200-skid", "name": "SDLANCH SSL1200 mini track loader – Yanmar diesel", "status": "approved", "category": "skid", "series": "Diesel",
  "subtitle": "Yanmar 3TNV74F diesel · tracked", "keySpec": "Yanmar 3-cyl diesel · triple pump",
  "description": "A diesel mini track loader with a Yanmar 3-cylinder engine, triple hydraulic pump, universal mini quick-attach and an LED light bar. Sold under the SSL1200 and SDLL1200 model names.\n\nA Kubota-diesel build is also available on request for about $1,000 more.\n\nAvailable to order. Send an order request and we confirm the exact machine, engine and timing with you before you pay.",
  "availability": AV, "price": 6999, "specs": [{"name": "Engine", "value": "Yanmar 3TNV74F 3-cyl diesel"}, {"name": "Bucket width", "value": "43", "unit": "in"}, {"name": "Weight", "value": "about 2,100 lb"}], "specsVerified": False, "photos": []})
CT["sdlanch-ssl1200-skid"] = {"searchTerms": ["sdlanch", "ssl1200", "sdll1200", "yanmar", "kubota", "diesel", "track loader", "mini skid"],
  "benefits": [{"t": "Yanmar diesel", "d": "Yanmar 3TNV74F 3-cylinder diesel.", "src": "listing"},
               {"t": "Triple hydraulic pump", "d": "Front auxiliary couplers fed by a triple pump for attachments.", "src": "listing"},
               {"t": "Standard attachment plate", "d": "Universal mini quick-attach, bucket and LED light bar included.", "src": "listing"},
               {"t": "Kubota option", "d": "A Kubota-diesel build can be ordered at a higher price – ask for a quote.", "src": "offer"}],
  "specGroups": [{"t": "Engine & power", "rows": [R("Engine", "Yanmar 3TNV74F 3-cylinder diesel", "listing"), R("Fuel", "Diesel", "listing")]},
                 {"t": "Loader & hydraulics", "rows": [R("Bucket width", "about 43 in", "listing"), R("Height to hinge pin", "about 88 in", "listing"), R("Dump height", "about 83 in", "listing"), R("Hydraulic pump", "Triple pump, front auxiliary couplers", "listing"), R("Attachment plate", "Universal mini quick-attach", "listing")]},
                 {"t": "Machine", "rows": [R("Operating weight", "about 2,100 lb", "listing"), R("Size (L × W × H)", "about 83 × 37 × 53 in", "listing"), R("Travel speed", "up to about 2.5 mph", "listing"), R("Included", "Bucket and front LED light bar", "listing")]}],
  "notShown": "engine horsepower (listings disagree), rated operating capacity, hydraulic flow and track width – confirmed on the actual machine before you order.",
  "related": [{"id": "sdlool-1050k-skid", "why": "Kubota diesel, Professional series – demo in Florence."}, {"id": "arteer-qb480-skid", "why": "Gas, lower price."}],
  "terms": TERMS}

# 4 SL-1050K – price only (Rob: $13,500)
for m in L["catalog"]:
    if m["modelId"] == "sdlool-1050k-skid": m["price"] = 13500
CT["sdlool-1050k-skid"] = C["content"]["sdlool-1050k-skid"]

# 5 CFG MX20R gas mini-ex – listing
P.append({"modelId": "cfg-mx20r-ex", "name": "CFG Industrial MX20R mini excavator", "status": "approved", "category": "excavator", "series": "Compact",
  "subtitle": "Rato R740D gas V-twin · 23 HP · 1.2 ton", "keySpec": "Gas V-twin · 23 HP · thumb · swing boom",
  "description": "A 1.2-ton gas mini excavator with a side-swing boom, hydraulic thumb, backfill blade and pilot joystick controls – about 7 ft 5 in of digging depth.\n\nAvailable to order. Send an order request and we confirm the exact machine and timing with you before you pay.",
  "availability": AV, "price": 5290, "specs": [{"name": "Engine", "value": "Rato R740D gas V-twin, 23 HP"}, {"name": "Operating weight", "value": "2,400", "unit": "lb"}, {"name": "Dig depth", "value": "about 89", "unit": "in"}], "specsVerified": False, "photos": []})
CT["cfg-mx20r-ex"] = {"searchTerms": ["mini excavator", "mini ex", "gas", "rato", "mx20r", "thumb", "swing boom"],
  "benefits": [{"t": "Thumb and swing boom", "d": "Hydraulic thumb and side-swing boom for digging along walls and picking rock.", "src": "listing"},
               {"t": "Pilot joysticks", "d": "Pilot joystick controls with lockout.", "src": "listing"},
               {"t": "Gas V-twin", "d": "Rato R740D 740 cc gas V-twin, 23 HP.", "src": "listing"}],
  "specGroups": [{"t": "Engine & power", "rows": [R("Engine", "Rato R740D 740 cc gas V-twin", "listing"), R("Rated power", "23 HP (17 kW)", "listing")]},
                 {"t": "Digging", "rows": [R("Max digging depth", "about 89 in", "listing"), R("Max reach at ground", "about 130 in", "listing"), R("Max dump height", "about 77 in", "listing"), R("Bucket", "17 in digging bucket", "listing")]},
                 {"t": "Machine", "rows": [R("Operating weight", "2,400 lb (1.2 ton)", "listing"), R("Overall width", "about 42.5 in", "listing"), R("Blade", "43.5 in backfill blade", "listing"), R("Boom", "Side-swing", "listing"), R("Thumb", "Hydraulic", "listing"), R("Auxiliary hydraulics", "Yes, with select valve", "listing"), R("Tracks", "Rubber, hydrostatic drive", "listing")]}],
  "notShown": "hydraulic flow and pressure, and whether the tracks expand – confirmed on the actual machine before you order.",
  "related": [{"id": "sdline-sdee22-ex", "why": "Yanmar diesel step up."}, {"id": "sdlanch-mini-ex-auger", "why": "Auger with two bits – ask about fit."}],
  "terms": TERMS}

# 6 SDEE22 Yanmar diesel mini-ex – plate from the unit we owned
P.append({"modelId": "sdline-sdee22-ex", "name": "SDLine SDEE22 mini excavator – Yanmar diesel", "status": "approved", "category": "excavator", "series": "Diesel",
  "subtitle": "Yanmar diesel · about 2,425 lb", "keySpec": "Yanmar diesel · 1,100 kg",
  "description": "A Yanmar-diesel mini excavator. We have owned and sold an SDEE22, so the figures below come from that machine's own plate.\n\nAvailable to order. Send an order request and we confirm the exact machine and timing with you before you pay.",
  "availability": AV, "price": 8500, "specs": [{"name": "Engine", "value": "Yanmar diesel"}, {"name": "Plate weight", "value": "1,100 kg (about 2,425 lb)"}], "specsVerified": True, "photos": []})
CT["sdline-sdee22-ex"] = {"searchTerms": ["mini excavator", "mini ex", "diesel", "yanmar", "sdee22", "sdline"],
  "benefits": [{"t": "Yanmar diesel", "d": "Plate reads Yanmar diesel engine excavator.", "src": "plate"},
               {"t": "A machine we know", "d": "We have owned and sold an SDEE22 – figures come from its plate, not a listing.", "src": "rpm"}],
  "specGroups": [{"t": "Engine & power", "rows": [R("Engine", "Yanmar diesel", "plate"), R("Fuel", "Diesel", "plate")]},
                 {"t": "Machine", "rows": [R("Model on plate", "SDEE22", "plate"), R("Plate weight", "1,100 kg (about 2,425 lb)", "plate"), R("Size on plate (L × W × H)", "3,213 × 1,078 × 2,184 mm (about 126 × 42 × 86 in)", "plate")]}],
  "notShown": "engine model and horsepower, digging depth, reach, thumb and swing-boom options and hydraulic flow – the plate does not list them; we confirm them on the actual machine before you order.",
  "related": [{"id": "cfg-mx20r-ex", "why": "Gas, lower price."}, {"id": "sdlanch-mini-ex-auger", "why": "Auger with two bits – ask about fit."}],
  "terms": TERMS}

# 7 SDLANCH SDLD25 crawler dumper – listing
P.append({"modelId": "sdlanch-sdld25-dumper", "name": "SDLANCH SDLD25 mini crawler dumper", "status": "approved", "category": "crawler-dumpers", "series": "Compact",
  "subtitle": "420 cc gas · 3,300 lb load · hydraulic dump", "keySpec": "420 cc gas · 3,300 lb · hydraulic dump",
  "description": "A tracked mini dumper with a hydraulic dump bed and a seat, for hauling gravel, dirt, firewood and materials across soft or rough ground.\n\nAvailable to order. Send an order request and we confirm the exact machine and timing with you before you pay.",
  "availability": AV, "price": 2950, "specs": [{"name": "Engine", "value": "420 cc gas, about 13 HP"}, {"name": "Max load", "value": "3,300", "unit": "lb"}, {"name": "Bed", "value": "about 51 × 37.5 × 20 in"}], "specsVerified": False, "photos": []})
CT["sdlanch-sdld25-dumper"] = {"searchTerms": ["crawler dumper", "track dumper", "mini dumper", "power wheelbarrow", "gas", "sdld25"],
  "benefits": [{"t": "Hauls 3,300 lb", "d": "Hydraulic dump bed rated 3,300 lb maximum load.", "src": "listing"},
               {"t": "Goes where a truck can't", "d": "Rubber tracks for soft, muddy or uneven ground.", "src": "listing"},
               {"t": "Electric start", "d": "Key start with recoil backup, 3 forward gears and reverse.", "src": "listing"},
               {"t": "Same class we've run", "d": "Same load rating and bed size as the SDLOOL J1500 crawler dumper we owned and sold.", "src": "rpm"}],
  "specGroups": [{"t": "Engine & power", "rows": [R("Engine", "420 cc single-cylinder gasoline", "listing"), R("Rated power", "9.7 kW (about 13 HP)", "listing"), R("Starting", "Electric key start, recoil backup", "listing")]},
                 {"t": "Bed & load", "rows": [R("Max load", "3,300 lb", "listing"), R("Bed size", "about 51 × 37.5 × 20 in", "listing"), R("Dump", "Hydraulic", "listing")]},
                 {"t": "Machine", "rows": [R("Overall size", "about 89.5 × 43.5 × 47.3 in", "listing"), R("Weight", "about 1,100 lb", "listing"), R("Top speed", "about 9.3 mph", "listing"), R("Gears", "3 forward, 1 reverse", "listing"), R("Tracks", "Rubber, about 9 in wide", "listing")]}],
  "notShown": "engine make – confirmed on the actual machine before you order.",
  "related": [{"id": "cfg-mx20r-ex", "why": "Dig and haul – pair with a mini excavator."}, {"id": "arteer-qb480-skid", "why": "Load it with a mini track loader."}],
  "terms": TERMS}

have = {m["modelId"] for m in L["catalog"]}
for p in P:
    if p["modelId"] in have: raise SystemExit("dup " + p["modelId"])
L["catalog"] += P; L["rev"] = 2; L["at"] = datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ"); L["published"] = ""
C["content"].update(CT)
open(ROOT + "/catalog-live.json", "w").write(json.dumps(L, indent=1, ensure_ascii=False) + "\n")
open(ROOT + "/catalog-content.json", "w").write(json.dumps(C, indent=1, ensure_ascii=False) + "\n")
print(len(L["catalog"]), "products;", [(m["modelId"], m.get("price")) for m in L["catalog"]])
