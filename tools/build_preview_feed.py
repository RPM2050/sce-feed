"""Build the sandbox preview's feed.json straight from RPM (Rob Dec 17: product pages connected to the RPM editor and approved
model records; no second database). Usage: python3 tools/build_preview_feed.py <main feed.json> <preview/feed-cat.json> <out>

  1. If RPM's published feed carries `catalog` (Rob's selected 30–50 products from the RPM editor), that IS the catalog:
     used as-is, every field from RPM. Nothing from the stand-in list is mixed in.
  2. Otherwise the stand-in catalog (preview/feed-cat.json) is synced to RPM: in-stock units, prices and the special-order
     price come from RPM's feed; a unit RPM no longer lists as in stock is removed; a model left with no unit is not shown as In stock.
Always: inventory, sourcing and `generated` are RPM's, so item pages and the 'Stock updated' line match RPM."""
import json, sys
main, stand, outp = json.load(open(sys.argv[1])), json.load(open(sys.argv[2])), sys.argv[3]
inv = {i["item"]: i for i in main.get("inventory", []) if i.get("availability") == "in_stock"}
if isinstance(main.get("catalog"), list) and main["catalog"]:
    out = dict(main); out["catalogSource"] = "rpm"
    note = f"RPM catalog: {len(main['catalog'])} products (Rob's selection)"
else:
    cat, changes = [], []
    so = {f["specialOrderPrice"]: f for f in main.get("sourcing", []) if isinstance(f.get("specialOrderPrice"), (int, float))}
    for m in stand.get("catalog", []):
        m = dict(m); st = (m.get("availability") or {}).get("state")
        if m.get("inStock"):
            units = [u for u in m["inStock"] if u in inv]
            if units != m["inStock"]: changes.append(f"{m['modelId']}: units {m['inStock']} -> {units}")
            m["inStock"] = units
            prices = [inv[u]["price"] for u in units if isinstance(inv[u].get("price"), (int, float))]
            if units and prices and m.get("price") != min(prices): changes.append(f"{m['modelId']}: price {m.get('price')} -> {min(prices)}"); m["price"] = min(prices)
            if st == "available_now" and not units:
                m["availability"] = {"state": "notify"}; m["price"] = None; changes.append(f"{m['modelId']}: no unit left -> not available now")
        if st == "special_order" and m.get("price") not in so:
            m["availability"] = {"state": "notify"}; m["price"] = None; changes.append(f"{m['modelId']}: special-order terms no longer in RPM -> not available now")
        cat.append(m)
    out = dict(stand); out["catalog"] = cat; out["catalogSource"] = "stand-in synced to RPM"
    for k in ("inventory", "sourcing", "generated"): out[k] = main.get(k, out.get(k))
    note = f"stand-in catalog synced to RPM ({len(cat)} products; {len(changes)} changes)" + ("".join("\n  " + c for c in changes))
json.dump(out, open(outp, "w"), indent=1, ensure_ascii=False)
print(note, "| RPM feed", main.get("generated"))
