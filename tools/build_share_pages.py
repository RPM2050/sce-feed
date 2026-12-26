#!/usr/bin/env python3
"""Share links (Release Group 3, Rob Dec 26): one short page per published product, /p/<modelId>/.
It gives Facebook / Marketplace / text messages a proper preview (name, short line, photo) and then opens the product page,
keeping the lead source: ?src=… if the link has one, otherwise the site the visitor came from, otherwise "link".
Built from the public feed at deploy time, so pages follow the live catalog (sold products drop out; nothing is hand-written).
No price and no offer text on the share page – those can change; the product page shows the current ones.
Usage: tools/build_share_pages.py <out dir>   (reads <out>/feed.json, writes <out>/p/... and adds them to <out>/sitemap.xml)"""
import json, os, re, sys, html
OUT = sys.argv[1]; d = json.load(open(os.path.join(OUT, "feed.json")))
LAB = {"available_now": "In stock in Florence, Montana", "special_order": "Special order", "notify": "Request availability", "arriving": "Coming soon"}
DEF_IMG = "https://sce406.com/img/bsky-machines-1600.jpg"
inv = {i["item"]: i for i in d.get("inventory") or []}
made = []
for m in d.get("catalog") or []:
    mid = m.get("modelId", ""); st = (m.get("availability") or {}).get("state")
    if not re.fullmatch(r"[a-z0-9-]{3,60}", mid) or st not in LAB or m.get("finalState"): continue
    img = DEF_IMG
    for u in m.get("inStock") or []:
        ph = (inv.get(u) or {}).get("photos") or []
        if ph and str(ph[0].get("url", "")).startswith("https://"): img = ph[0]["url"]; break
    name = str(m.get("name", "")).strip(); sub = str(m.get("subtitle", "")).strip()
    if not name: continue
    E = lambda s: html.escape(s, quote=True)
    title = name + " – Sweeney Creek Equipment"; desc = (sub + " · " if sub else "") + LAB[st] + ". Free local pickup in Florence, Montana."
    url = "https://sce406.com/p/" + mid + "/"; dest = "/#model/" + mid
    page = f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{E(title)}</title><meta name="description" content="{E(desc)}"><link rel="canonical" href="{url}">
<meta property="og:type" content="product"><meta property="og:site_name" content="Sweeney Creek Equipment · SCE406">
<meta property="og:title" content="{E(name)}"><meta property="og:description" content="{E(desc)}"><meta property="og:url" content="{url}">
<meta property="og:image" content="{E(img)}"><meta property="og:image:alt" content="{E(name)}"><meta name="twitter:card" content="summary_large_image">
<script>(function(){{var q=location.search||"";if(!/[?&]src=/.test(q)){{var r="";try{{r=document.referrer?new URL(document.referrer).hostname.replace(/^www\\./,""):""}}catch(e){{}}
if(/(^|\\.)sce406\\.com$/.test(r))r="";q=(q?q+"&":"?")+"src="+encodeURIComponent((r||"link").toLowerCase().replace(/[^a-z0-9]+/g,"-").slice(0,24))}}
location.replace("/"+q+"{dest}")}})();</script>
<noscript><meta http-equiv="refresh" content="0; url={dest}"></noscript></head>
<body><p><a href="{dest}">{E(name)} – Sweeney Creek Equipment</a></p></body></html>
"""
    os.makedirs(os.path.join(OUT, "p", mid), exist_ok=True); open(os.path.join(OUT, "p", mid, "index.html"), "w").write(page); made.append(url)
sm = os.path.join(OUT, "sitemap.xml"); s = open(sm).read()
s = s.replace("</urlset>", "".join(f"<url><loc>{u}</loc></url>" for u in made if u not in s) + "</urlset>"); open(sm, "w").write(s)
print("share pages:", len(made))
