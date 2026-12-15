"""One command to sync the SCE406 preview with RPM's latest published feed (origin/main feed.json):
   git fetch -> rewrite photo URLs to the preview's relative photos/ -> rebuild the catalog -> report what changed.
   Usage: python3 tools/refresh_preview.py <import.json> <out_feed.json>   (does not publish; publishing stays a separate step)"""
import json, subprocess, sys, os
imp, out = sys.argv[1], sys.argv[2]
subprocess.run(["git", "fetch", "-q", "origin", "main"], check=True)
live = json.loads(subprocess.run(["git", "show", "origin/main:feed.json"], capture_output=True, text=True, check=True).stdout)
BASE = "https://rpm2050.github.io/sce-feed/"
for i in live.get("inventory", []):
    for p in i.get("photos", []):
        if isinstance(p, dict) and str(p.get("url", "")).startswith(BASE): p["url"] = p["url"][len(BASE):]
tmp = "/tmp/_live_rel.json"; json.dump(live, open(tmp, "w"))
prev = json.load(open(out)) if os.path.exists(out) else {"inventory": []}
subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), "build_catalog_preview.py"), tmp, imp, out, "/tmp/_catrep.json"], check=True)
new = json.load(open(out))
a = {i["item"]: (i.get("availability"), i.get("webPrice", i.get("price"))) for i in prev.get("inventory", [])}
b = {i["item"]: (i.get("availability"), i.get("webPrice", i.get("price"))) for i in new.get("inventory", [])}
ch = {k: (a.get(k), b.get(k)) for k in set(a) | set(b) if a.get(k) != b.get(k)}
print("RPM feed generated:", new.get("generated"), "| items:", len(b), "| changes:", ch or "none")
