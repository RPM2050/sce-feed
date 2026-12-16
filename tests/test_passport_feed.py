"""Passport reads RPM's approved model knowledge (feed passportModels, Eng 01 M3.38). Run: python3 tests/test_passport_feed.py"""
import os, sys; sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tools"))
import passport_page as P
ok = n = 0
def t(name, c):
    global ok, n; n += 1; ok += bool(c); print(("PASS " if c else "FAIL ") + name)
P.FEED_MODELS.clear(); P.FEED_MODELS["skid-ft323tz"] = {
  "maintenance": [{"interval": "Every 50 h", "task": "Change engine oil", "src": "Maker manual p.12", "Verified": True},
                  {"interval": "Every 100 h", "task": "Hydraulic filter", "src": "", "Verified": True},
                  {"interval": "Daily", "task": "Grease pins", "src": "Dealer sheet", "Verified": False}],
  "parts": [{"sku": "P-1", "name": "Air filter", "kind": "part", "src": "Engine label photo 26-042 2026-12-17", "Verified": True},
            {"sku": "P-2", "name": "Spark plug", "kind": "part", "src": "guess", "Verified": False}],
  "manuals": [{"title": "Operator manual", "url": "/manuals/skid-ft323tz/op.pdf", "src": "Supplier email 2026-12-18", "Verified": True}]}
P.SHOW_DRAFTS = False
K = P.knowledge("skid-ft323tz")
t("RPM keys {src, Verified} accepted", [m["task"] for m in K["maintenance"]] == ["Change engine oil"])
t("verified but NO source → hidden", not any("Hydraulic" in m["task"] for m in K["maintenance"]))
t("unverified → hidden", not any("Grease" in m["task"] for m in K["maintenance"]) and [p["sku"] for p in K["parts"]] == ["P-1"])
t("manual from RPM shown", K["manuals"] and K["manuals"][0]["title"] == "Operator manual")
t("feed wins over repo drafts", not any(p.get("sku") == "26-033" for p in K["parts"]))
P.SHOW_DRAFTS = True; K = P.knowledge("skid-ft323tz")
t("draft review mode (TEST passports only) tags drafts", any("DRAFT" in m["source"] for m in K["maintenance"]))
P.SHOW_DRAFTS = False; P.FEED_MODELS.clear(); K = P.knowledge("skid-ft323tz")
t("no feed → repo file; its unverified drafts stay hidden", K["parts"] == [] and K["maintenance"] == [])
print(ok, "/", n); sys.exit(0 if ok == n else 1)
