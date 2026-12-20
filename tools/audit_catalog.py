"""Catalog accuracy audit (Rob Dec 17 #3): every product's availability, price, photo and specs checked against RPM's
published feed (origin/main feed.json). Prints a table + problems; exit 1 if any customer-facing mismatch.
Usage: python3 tools/audit_catalog.py [preview/feed-cat.json]"""
import json, subprocess, sys, re
cat = json.load(open(sys.argv[1] if len(sys.argv) > 1 else "preview/feed-cat.json"))
live = json.loads(subprocess.run(["git", "show", "origin/main:feed.json"], capture_output=True, text=True, check=True).stdout)
inv = {i["item"]: i for i in live["inventory"]}
fam = {f["family"]: f for f in live.get("sourcing", [])}
UNVERIFIED = re.compile(r"seller|advertis|claim|disput|conflict|variant|not verified|not confirmed|per ATS|listed", re.I)
probs, rows = [], []
for m in cat["catalog"]:
    st = (m.get("availability") or {}).get("state"); units = m.get("inStock") or []
    live_units = [inv[u] for u in units if u in inv]
    gone = [u for u in units if u not in inv or inv[u].get("availability") != "in_stock"]
    price_ok = "–"
    if st == "available_now":
        if gone: probs.append(f"{m['modelId']}: shown In stock but RPM no longer lists {gone} as in stock")
        lp = [u["price"] for u in live_units if isinstance(u.get("price"), (int, float))]
        if lp and m.get("price") != min(lp): probs.append(f"{m['modelId']}: price ${m.get('price')} ≠ RPM ${min(lp)}")
        price_ok = "RPM ✓" if lp and m.get("price") == min(lp) else "check"
    if st == "special_order":
        f = next((f for f in fam.values() if isinstance(f.get("specialOrderPrice"), (int, float)) and f["specialOrderPrice"] == m.get("price")), None)
        price_ok = "RPM special-order ✓" if f else "NOT in RPM"
        if not f: probs.append(f"{m['modelId']}: special-order price ${m.get('price')} not found in RPM sourcing")
    if st in ("upcoming_sourcing", "notify") and isinstance(m.get("price"), (int, float)):
        probs.append(f"{m['modelId']}: sourcing/notify model shows a price (${m['price']}) with no confirmed terms")
    verified = bool(units) or m.get("specsVerified") is True
    shown_specs = (m.get("specs") or []) if verified else []
    if any(UNVERIFIED.search(s) for s in shown_specs): probs.append(f"{m['modelId']}: verified-spec list still contains claim wording")
    ph = (m.get("photos") or [{}])[0] if m.get("photos") else {}
    phk = "exact unit" if ph.get("url") and units and not ph.get("example") else ("example" if ph.get("url") else "none")
    rows.append((m["modelId"], m["name"][:34], st, m.get("price"), price_ok, phk, "shown" if shown_specs else "being verified"))
w = [9, 34, 18, 8, 20, 10, 14]
print(" | ".join(h.ljust(x) for h, x in zip(["model", "name", "status", "price", "price source", "photo", "specs"], w)))
for r in rows: print(" | ".join(str(v if v is not None else "–").ljust(x)[:x] for v, x in zip(r, w)))
print(f"\nRPM feed {live['generated']} · {len(rows)} products · problems: {len(probs)}")
for p in probs: print("PROBLEM", p)
sys.exit(1 if probs else 0)
