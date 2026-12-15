"""PREVIEW ONLY: build feed.catalog from ChatGPT's 50-SKU Engineering Import + the live RPM feed.
Public-field WHITELIST (C-0266 + row 576 QA): never copies cost, margins, auction/supplier URLs,
owner names, reconciliation notes or proposed prices. Prices/qty/photos come only from the RPM feed
(owner-approved live prices) or RPM's approved special-order price. Eng 01 replaces this with RPM's
own product master (one record per model) – this script is a labeled stand-in, not a second master.
usage: build_catalog_preview.py <feed.json> <import.json> <out feed.json> <report.json>"""
import json, sys, re
feed=json.load(open(sys.argv[1])); rows=json.load(open(sys.argv[2]))
CAT={"Mini skid":"mini-skid-steers","Mini excavator":"mini-excavators","Compact loader":"compact-loaders","Crawler dumper":"crawler-dumpers",
     "Property cart":"carts","Skid attachment":"skid-attachments","Excavator attachment":"ex-attachments","Ground protection":"ground-protection",
     "Track":"tracks","Maintenance kit":"filter-kits"}
# RPM sourcing family -> catalog id (alias review, row 575/576). Unmapped families are reported, not guessed.
FAM={"skid-ssl60":"SCE-001","skid-ft323tz":"SCE-002","skid-t460":"SCE-003","skid-crt23":"SCE-004","skid-sl1050k":"SCE-007",
     "skid-ssl1200":"SCE-009","mx-mx20r":"SCE-016","mx-sdee22":"SCE-019","dumper-cdw25":"SCE-022","cart-gc22s":"SCE-026","cart-gc42s":"SCE-027"}
NAME={"SCE-026":"SCE Creekside 4","SCE-027":"SCE Creekside 6"}
# catalog rows whose model is a placeholder code use their plain-language title instead
PLACEHOLDER={"CONCRETE-CHUTE","MINI-AUGER-2BIT","SNOW-72-PULLBACK"}           # Rob 17:31 marketing names; maker/model kept below
EXAMPLE={"SCE-007":"img/brand-1050.jpg","SCE-027":"img/whitecart.jpg"}    # Rob's own photos already approved for the live site
HIDE_GATES={"SPEC_OR_FIT_HOLD","DEMO_KEEP_EXCLUDED","RESERVATION_RECHECK"}
inv={i["item"]:i for i in feed.get("inventory",[]) if i.get("availability")=="in_stock"}
fams={f["family"]:f for f in feed.get("sourcing",[])}
byid={v:k for k,v in FAM.items()}
out=[]; held=[]; rep={"shown":[],"held":[],"unmapped_rpm_families":[k for k in fams if k not in FAM],"photo_missing":[],"spec_missing":[],"price_on_request":[]}
for r in rows:
    cid=r["catalog_id"]; make=re.sub(r"^(Unconfirmed|SCE assembly)\s*","",r["make"] or "").strip(); model=r["model"] or ""
    items=[x.strip() for x in str(r.get("rpm_item_ids") or "").split(";") if x.strip()]
    live=[x for x in items if x in inv]
    fam=fams.get(byid.get(cid,""),{})
    m={"modelId":cid,"category":CAT[r["category"]],"series":(r["tier"] or "").lower() or None,
       "name":NAME.get(cid) or ((make+" "+r["title"]).strip() if model in PLACEHOLDER else (make+" "+model).strip()),"maker":(make+" "+model).strip() if cid in NAME else "",
       "subtitle":r["title"],"specs":[s.strip() for s in re.split(r";\s*",r.get("spec_summary") or "") if s.strip()],
       "specSource":r.get("spec_evidence") or "","inStock":[],"photos":[],"price":None}
    if cid=="SCE-042": held.append((cid,"single-mat sales not yet an owner decision; shares bundle stock")); continue
    if live:
        m["availability"]={"state":"available_now"}; m["inStock"]=live
        ps=[inv[x]["price"] for x in live if isinstance(inv[x].get("price"),(int,float))]
        m["price"]=min(ps) if ps else None; m["retail"]=inv[live[0]].get("retail")
        m["photos"]=inv[live[0]].get("photos",[])[:1]
        sl=inv[live[0]].get("specList") or []
        if sl: m["specs"]=sl; m["specSource"]="RPM record"
    elif isinstance(fam.get("specialOrderPrice"),(int,float)):
        m["availability"]={"state":"special_order","leadText":fam.get("specialOrderLeadText")}; m["price"]=fam["specialOrderPrice"]
    elif r["availability_state"] in HIDE_GATES:
        held.append((cid,r["availability_state"])); continue
    elif r["availability_state"]=="STOCK_RECHECK":
        held.append((cid,"STOCK_RECHECK – RPM items "+(",".join(items) or "none")+" not in live stock")); continue
    elif fam.get("available") and fam.get("units",0)>0:
        m["availability"]={"state":"upcoming_sourcing"}
    else:
        m["availability"]={"state":"notify"}
    if not m["photos"] and cid in EXAMPLE: m["photos"]=[{"url":EXAMPLE[cid],"example":True}]
    if cid=="SCE-007": m["demo"]=True
    out.append(m); rep["shown"].append(cid)
    if not m["photos"]: rep["photo_missing"].append(cid+" "+m["name"])
    if not m["specs"]: rep["spec_missing"].append(cid+" "+m["name"])
    if m["price"] is None: rep["price_on_request"].append(cid)
covered={x for m in out for x in m["inStock"]}
for it,i in inv.items():
    if it in covered: continue
    t=i.get("title","")
    out.append({"modelId":"U-"+it,"category":"trucks" if re.search(r"truck|cutaway|f-?350|e-?350|dually|chassis",t,re.I) else "other","series":None,
      "name":re.sub(r"\s+[–-]\s+.*$","",t),"maker":"","subtitle":"","specs":i.get("specList") or [],"specSource":"RPM record","inStock":[it],
      "photos":i.get("photos",[])[:1],"price":i.get("price"),"retail":i.get("retail"),"availability":{"state":"available_now"}})
    rep["shown"].append("U-"+it)
rep["held"]=[f"{a}: {b}" for a,b in held]
feed=dict(feed); feed["catalog"]=out; feed["catalogNote"]="PREVIEW: built from ChatGPT 50-SKU import + RPM feed; public fields only"
# Series stars are for equipment only (Rob Dec 14: Homestead/Landowner/Professional reserved for equipment series)
MACH={"mini-skid-steers","mini-excavators","compact-loaders","crawler-dumpers","carts"}
for m in feed["catalog"]:
    if m["category"] not in MACH: m["series"]=None
# Owner-approved WEBSITE prices (separate from the Marketplace ask on the same item). Rob Dec 15 06:37: mats $1,500 per bundle on the website.
WEB_PRICE={"26-069":1500,"26-070":1500}
for i in feed.get("inventory",[]):
    if i.get("item") in WEB_PRICE: i["webPrice"]=WEB_PRICE[i["item"]]
for m in feed["catalog"]:
    wp=[WEB_PRICE[u] for u in m.get("inStock",[]) if u in WEB_PRICE]
    if wp: m["price"]=min(wp); m["priceSource"]="website price (owner-approved)"
json.dump(feed,open(sys.argv[3],"w"),ensure_ascii=False); json.dump(rep,open(sys.argv[4],"w"),indent=1)
from collections import Counter
print("shown",len(out),Counter(m["availability"]["state"] for m in out),"held",len(held))
