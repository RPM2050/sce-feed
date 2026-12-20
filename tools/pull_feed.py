#!/usr/bin/env python3
"""Pull the website item list that RPM's Pulse helper writes to a view-only Google Sheet (A1 = built at, B1 = JSON) and
refresh feed.json. Rob approved Dec 11 2026 (sharing that one Sheet by link). Public info only – the same RPM payload the
Pulse used to push here (public/feed). Refuses private words. Photos: Drive ids already published (photos/index.json) are
used; an item whose new photos aren't published yet keeps the photos it has now. Never deletes photo files."""
import csv, io, json, os, re, sys, urllib.request
SHEET = "1LOVoO4w71L2DGJ0xly3-MYo7CQDzy6oiMWcUyhSLbOs"
URL = f"https://docs.google.com/spreadsheets/d/{SHEET}/export?format=csv&gid=0"
BASE = "https://rpm2050.github.io/sce-feed/"
BLOCK = re.compile(r"\b(ritchie|ironplanet|hibid|j\.? ?stout|gardner|fivecoat|jbs|murphy|ascent|yellowstone|public surplus|govdeals|purple wave|"
                   r"proxibid|copart|lot ?#?\d|lot\b|finpac|peac|collateral|lender|floor|cost|ihc|mlo|impact health|invoice|bill of sale|bought|"
                   r"paid \$|margin|profit|vin\b|item no\.?)", re.I)
DROP = re.compile(r"(\[fill in|warranty|located missoula area|cash or certified|pickup only)", re.I)
def out(k, v):
    gh = os.environ.get("GITHUB_OUTPUT")
    if gh: open(gh, "a").write(f"{k}={v}\n")
    print(f"{k}: {v}")

VPIC = "https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/{}?format=json"
VKEEP = [("ModelYear","Year"),("Make","Make"),("Model","Model"),("Series","Series"),("Trim","Trim"),("BodyClass","Body"),("BodyCabType","Cab"),
         ("DriveType","Drive"),("FuelTypePrimary","Fuel"),("GVWR","GVWR"),("TransmissionStyle","Transmission")]
def vin_specs(vin, cache):
    """M2.92: factory specs decoded from the VIN by NHTSA vPIC (free, public). Cached in vin/cache.json; a failed lookup keeps the cache."""
    if vin in cache: return cache[vin]
    try:
        r = json.loads(urllib.request.urlopen(VPIC.format(vin), timeout=20).read().decode("utf-8"))["Results"][0]
    except Exception: return None
    d = {lab: str(r.get(k) or "").strip() for k, lab in VKEEP if str(r.get(k) or "").strip() not in ("", "Not Applicable")}
    dl, cyl, cfg = str(r.get("DisplacementL") or "").strip(), str(r.get("EngineCylinders") or "").strip(), str(r.get("EngineConfiguration") or "")
    eng = " ".join(x for x in [(("%.1f" % float(dl)) + "L") if dl.replace(".", "", 1).isdigit() else "", ("V" + cyl) if cyl and cfg.lower().startswith("v") else (cyl + "-cyl" if cyl else "")] if x)
    if eng: d["Engine"] = eng
    if d: cache[vin] = d
    return d or None
PUB_SRC = ("family", "name", "kind", "fuel", "newest", "available")
def public_only(f):
    """Rob Dec 19 17:51 + 19:16: acquisition sources, auction data, supplier terms and sourcing quantities stay private in RPM.
    Public sourcing lines carry only name, type, fuel, newest, available yes/no; notes carry no auction wording."""
    f["notes"] = "Prices in USD. Built from RPM; 'pending' means a sale is in progress."
    f["sourcing"] = [{k: s0[k] for k in PUB_SRC if k in s0} for s0 in (f.get("sourcing") or [])]
    return f
def main(src=None):
    raw = open(src).read() if src else urllib.request.urlopen(URL, timeout=30).read().decode("utf-8")
    rows = list(csv.reader(io.StringIO(raw)))
    if not rows or len(rows[0]) < 2: return out("result", "skipped – sheet empty")
    at, js = rows[0][0].strip(), rows[0][1]
    try: f = json.loads(js)
    except Exception as e: return out("result", f"skipped – B1 is not valid JSON ({e})")
    if f.get("format") != "sce-feed/1" or not f.get("inventory"): return out("result", "skipped – no inventory in the sheet")
    bad = [it["item"] for it in f["inventory"] if BLOCK.search(it.get("title","") + " " + it.get("description","") + " " + json.dumps(it.get("specs", {})) + " " + json.dumps(it.get("specList", [])))]
    if bad: sys.exit("REFUSED: private words in public text for " + ", ".join(bad))
    cur0 = json.load(open("feed.json")) if os.path.exists("feed.json") else {}
    if at and cur0.get("generated") == at:   # this hand-off was already applied – never re-apply it over a later fix (F-350 photos, Dec 13)
        before = json.dumps(cur0, indent=1, ensure_ascii=False); public_only(cur0)
        if json.dumps(cur0, indent=1, ensure_ascii=False) != before:
            open("feed.json", "w").write(json.dumps(cur0, indent=1, ensure_ascii=False)); return out("result", "privacy clean-up of the public feed (hand-off " + at + ")")
        return out("result", "unchanged – hand-off " + at + " already applied")
    idx = json.load(open("photos/index.json")) if os.path.exists("photos/index.json") else {}
    cur = json.load(open("feed.json")) if os.path.exists("feed.json") else {"inventory": []}
    prev = {i["item"]: i.get("photos", []) for i in cur.get("inventory", [])}
    missing = []
    fb = (json.load(open("photos/fallback.json")).get("items", {}) if os.path.exists("photos/fallback.json") else {})
    for it in f["inventory"]:
        ids = it.pop("photoIds", []) or []
        if not ids and fb.get(it["item"]): ids = fb[it["item"]]   # Eng 02 stopgap: RPM sent no photos – use Rob's SCE406 Drive photos (photos/fallback.json)
        ph = [{"url": BASE + "photos/" + idx[p]["file"], "w": idx[p]["w"], "h": idx[p]["h"]} for p in ids if p in idx]
        miss = [p for p in ids if p not in idx]
        if miss: missing.append(f"{it['item']}:{len(miss)}")
        if miss and prev.get(it["item"]): ph = prev[it["item"]]       # new photos not published yet – keep what's live
        it["photos"] = ph
        it["description"] = "\n".join(l for l in it.get("description","").split("\n") if not DROP.search(l)).strip()
    vc = json.load(open("vin/cache.json")) if os.path.exists("vin/cache.json") else {}
    for it in f["inventory"]:
        v = str(it.get("vin") or "").upper()
        if not re.fullmatch(r"[A-HJ-NPR-Z0-9]{17}", v): it.pop("vin", None); continue
        it["vin"] = v; sp = vin_specs(v, vc)
        if sp: it["vinSpecs"] = sp
    if vc: os.makedirs("vin", exist_ok=True); json.dump(vc, open("vin/cache.json", "w"), indent=1)
    f["generated"] = at or cur.get("generated", "")
    public_only(f)
    new = json.dumps(f, indent=1, ensure_ascii=False)
    old = json.dumps(cur, indent=1, ensure_ascii=False)
    strip = lambda s: re.sub(r'"generated": "[^"]*"', "", s)
    if strip(new) == strip(old): return out("result", "unchanged")
    open("feed.json", "w").write(new)
    out("result", f"updated – {len(f['inventory'])} items" + (f"; photos waiting: {', '.join(missing)}" if missing else ""))
if __name__ == "__main__": main(sys.argv[1] if len(sys.argv) > 1 else None)
