#!/usr/bin/env python3
"""Guard (Eng 02, Dec 13 2026, Rob-approved photo restore): photos listed in photos/fallback.json must survive a manual
RPM publish (rpm2050 feed/publish.py prunes photos/index.json and deletes jpgs RPM doesn't list). For every fallback id that is
missing from index.json or whose file is gone, restore both from the latest commit that had them, then fill any feed item that
has no photos from the fallback. Never removes or reorders anything. Prints what it restored."""
import json, os, subprocess, sys
def git(*a): return subprocess.run(["git", *a], capture_output=True, check=False)
fb = json.load(open("photos/fallback.json"))["items"] if os.path.exists("photos/fallback.json") else {}
idx = json.load(open("photos/index.json")) if os.path.exists("photos/index.json") else {}
want = list(dict.fromkeys(d for ids in fb.values() for d in ids))
need = [d for d in want if d not in idx or not os.path.exists("photos/" + idx[d]["file"])]
restored = []
if need:
    commits = git("log", "--format=%H", "-n", "200", "--", "photos/index.json").stdout.decode().split()
    for c in commits:
        r = git("show", f"{c}:photos/index.json")
        if r.returncode: continue
        old = json.loads(r.stdout)
        for d in list(need):
            if d not in old: continue
            f = git("show", f"{c}:photos/{old[d]['file']}")
            if f.returncode: continue
            open("photos/" + old[d]["file"], "wb").write(f.stdout); idx[d] = old[d]; need.remove(d); restored.append(old[d]["file"])
        if not need: break
    json.dump(idx, open("photos/index.json", "w"), indent=1)
filled = 0
if os.path.exists("feed.json") and fb:
    BASE = "https://rpm2050.github.io/sce-feed/"
    f = json.load(open("feed.json"))
    for it in f.get("inventory", []):
        if it.get("photos") or it["item"] not in fb: continue
        it["photos"] = [{"url": BASE + "photos/" + idx[d]["file"], "w": idx[d]["w"], "h": idx[d]["h"]} for d in fb[it["item"]] if d in idx]; filled += 1
    if filled: json.dump(f, open("feed.json", "w"), indent=1, ensure_ascii=False)
msg = f"restored {len(restored)} photo files, filled {filled} items" + (f"; STILL MISSING {need}" if need else "")
print(msg); gh = os.environ.get("GITHUB_OUTPUT")
if gh: open(gh, "a").write(f"result={msg}\n")
sys.exit(1 if need else 0)
