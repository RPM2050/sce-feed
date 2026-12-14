#!/usr/bin/env python3
"""Fill photos for feed.json items that have none, from photos/fallback.json (Eng 02 stopgap, Dec 13 2026).
Only touches items with an empty photo list; never removes or reorders photos RPM already sent."""
import json, sys
BASE = "https://rpm2050.github.io/sce-feed/"
base = sys.argv[1] if len(sys.argv) > 1 else BASE
f = json.load(open("feed.json")); idx = json.load(open("photos/index.json")); fb = json.load(open("photos/fallback.json"))["items"]
n = 0
for it in f["inventory"]:
    if it.get("photos") or it["item"] not in fb: continue
    it["photos"] = [{"url": base + "photos/" + idx[d]["file"], "w": idx[d]["w"], "h": idx[d]["h"]} for d in fb[it["item"]] if d in idx]; n += 1
json.dump(f, open("feed.json", "w"), indent=1, ensure_ascii=False)
print(f"filled {n} items")
