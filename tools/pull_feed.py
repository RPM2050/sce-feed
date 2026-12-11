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
def main(src=None):
    raw = open(src).read() if src else urllib.request.urlopen(URL, timeout=30).read().decode("utf-8")
    rows = list(csv.reader(io.StringIO(raw)))
    if not rows or len(rows[0]) < 2: return out("result", "skipped – sheet empty")
    at, js = rows[0][0].strip(), rows[0][1]
    try: f = json.loads(js)
    except Exception as e: return out("result", f"skipped – B1 is not valid JSON ({e})")
    if f.get("format") != "sce-feed/1" or not f.get("inventory"): return out("result", "skipped – no inventory in the sheet")
    bad = [it["item"] for it in f["inventory"] if BLOCK.search(it.get("title","") + " " + it.get("description","") + " " + json.dumps(it.get("specs", {})))]
    if bad: sys.exit("REFUSED: private words in public text for " + ", ".join(bad))
    idx = json.load(open("photos/index.json")) if os.path.exists("photos/index.json") else {}
    cur = json.load(open("feed.json")) if os.path.exists("feed.json") else {"inventory": []}
    prev = {i["item"]: i.get("photos", []) for i in cur.get("inventory", [])}
    missing = []
    for it in f["inventory"]:
        ids = it.pop("photoIds", []) or []
        ph = [{"url": BASE + "photos/" + idx[p]["file"], "w": idx[p]["w"], "h": idx[p]["h"]} for p in ids if p in idx]
        miss = [p for p in ids if p not in idx]
        if miss: missing.append(f"{it['item']}:{len(miss)}")
        if miss and prev.get(it["item"]): ph = prev[it["item"]]       # new photos not published yet – keep what's live
        it["photos"] = ph
        it["description"] = "\n".join(l for l in it.get("description","").split("\n") if not DROP.search(l)).strip()
    f["generated"] = at or cur.get("generated", "")
    f["notes"] = "Prices in USD. Built from RPM; 'pending' means a sale is in progress. Sourcing counts = units we can source at auction in the next 14 days."
    new = json.dumps(f, indent=1, ensure_ascii=False)
    old = json.dumps(cur, indent=1, ensure_ascii=False)
    strip = lambda s: re.sub(r'"generated": "[^"]*"', "", s)
    if strip(new) == strip(old): return out("result", "unchanged")
    open("feed.json", "w").write(new)
    out("result", f"updated – {len(f['inventory'])} items" + (f"; photos waiting: {', '.join(missing)}" if missing else ""))
if __name__ == "__main__": main(sys.argv[1] if len(sys.argv) > 1 else None)
