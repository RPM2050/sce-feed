"""Promote ONE reviewed Catalog Workshop revision to the live site (Rob Dec 18 17:40: SCE406 request-only launch).

Flow: Rob approves products in the Workshop -> 'Send to test site' (TEST catalog tab, rev N) -> reviews on the test site ->
says "publish rev N" -> this tool copies exactly that revision into catalog-live.json (+ catalog-history/rev-N.json).
Undo: run again with --from-history <older rev>.

Only what the Workshop already exported as public is kept, and it is checked again here:
  - products with status "approved" (drafts dropped); attachment library entries only when every machine they fit is published
  - photos only on public https hosts (never Drive/Photos/googleusercontent/claude.ai/dropbox/icloud/_blob)
  - units only when sale-ready (RPM 'Listed')
  - no keys outside the public contract (costs, notes, sources, conditions never pass)
Usage:
  python3 tools/promote_catalog.py --expect-rev N [--src export.json | --sheet]   (writes catalog-live.json)
  python3 tools/promote_catalog.py --from-history N                              (undo to an earlier published revision)
"""
import argparse, csv, io, json, os, re, sys, urllib.request, urllib.parse, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHEET, TAB = "1LOVoO4w71L2DGJ0xly3-MYo7CQDzy6oiMWcUyhSLbOs", "TEST catalog"
PRIVATE = re.compile(r"(drive|docs|photos)\.google\.|googleusercontent\.|claude\.ai|dropbox|icloud|/_blob/|^data:|^blob:", re.I)
PRODUCT_KEYS = {"modelId", "name", "status", "category", "series", "subtitle", "description", "availability", "price", "priceFrom", "units",
                "config", "specs", "specsVerified", "photos", "attachments", "attachmentNames", "compatibleWith", "order", "item", "hidden",
                # standard product-page template (Rob Dec 20 17:55, v4 approved) – all owner-editable in RPM (docs/PRODUCT-TEMPLATE.md)
                "tagline", "demo", "promo", "included", "optional", "includedNote", "uses", "features", "videos", "upgrades", "manuals",
                "fulfillment"}
TEXT_LISTS = ("included", "optional", "uses", "features")
PROMO_KEYS = {"badge", "headline", "text", "note"}
FULFIL_KEYS = {"pickup", "delivery", "freight", "parcel", "readyToShip"}
AVAIL_KEYS = {"state", "quantity", "incoming", "leadText", "lead", "priceApproved"}
LEAD_OK = {"special_order", "available_to_order"}   # owner-set estimate allowed only where Rob confirmed ordering
STRIP = {"source"}   # internal sourcing note on attachment library entries – never published
STATES = {"available_now", "special_order", "available_to_order", "upcoming_sourcing", "notify", "unavailable", "sold", "discontinued", "parts_only", "pending",
          "not_for_sale", "kept", "missing"}

class Refuse(Exception): pass

def fetch_sheet():
    u = "https://docs.google.com/spreadsheets/d/%s/gviz/tq?tqx=out:csv&headers=0&sheet=%s&range=B4:B2000" % (SHEET, urllib.parse.quote(TAB))
    t = urllib.request.urlopen(u, timeout=30).read().decode("utf-8")
    return "".join(r[0] if r else "" for r in csv.reader(io.StringIO(t)))

def clean(d, expect_rev, only=None):
    if not isinstance(d, dict) or d.get("format") != "sce-feed/1" or d.get("source") != "catalog-workshop":
        raise Refuse("not a Catalog Workshop export")
    rev = d.get("rev")
    if not isinstance(rev, int) or rev < 1: raise Refuse("revision missing (nothing sent from the Workshop yet)")
    if expect_rev is not None and rev != expect_rev:
        raise Refuse(f"TEST tab is rev {rev}, but rev {expect_rev} was reviewed – send/review again, nothing published")
    cat = [m for m in d.get("catalog") or [] if isinstance(m, dict) and m.get("modelId") and not m.get("hidden")]
    products = [m for m in cat if m.get("status") == "approved"]
    if only:   # Rob Dec 20 16:10: publish only the products he named (e.g. the 1050K); every other product stays off the live site
        missing = [x for x in only if x not in {m["modelId"] for m in products}]
        if missing: raise Refuse("not approved in this revision: " + ", ".join(missing))
        products = [m for m in products if m["modelId"] in only]
    pub = {m["modelId"] for m in products}
    libs = [m for m in cat if "status" not in m and m.get("category") == "attachment" and m.get("compatibleWith")
            and all(x in pub for x in m["compatibleWith"])]
    dropped = [m["modelId"] for m in cat if m not in products and m not in libs]
    out = []
    for m0 in products + libs:
        m0 = {k: v for k, v in m0.items() if k not in STRIP}
        bad = set(m0) - PRODUCT_KEYS
        if bad: raise Refuse(f"{m0['modelId']}: unexpected fields {sorted(bad)} – not in the public contract")
        m = json.loads(json.dumps(m0))
        a = m.get("availability") or {}
        if a.get("state") not in STATES: raise Refuse(f"{m['modelId']}: unknown availability '{a.get('state')}'")
        m["availability"] = {k: v for k, v in a.items() if k in AVAIL_KEYS}
        # Rob Dec 18 21:24: a lead time is promised only for a confirmed special order (verified supplier + lead time)
        if m["availability"]["state"] not in LEAD_OK and not (m["availability"].get("incoming") or 0) > 0:
            for k in ("leadText", "lead"): m["availability"].pop(k, None)
            m.pop("leadText", None)
        # Rob approved this product (with its price) in the Workshop -> owner-approved price (row 576 guard), e.g. 1050K $13,500 'Available to source'
        if isinstance(m.get("price"), (int, float)) and m["price"] > 0 and m.get("status") == "approved": m["availability"]["priceApproved"] = True
        # ...and no engine brand is advertised until an Engine spec is verified
        txt = " ".join(str(m.get(k) or "") for k in ("name", "subtitle", "description"))
        brand = re.search(r"\b(Kubota|Yanmar|Perkins|Kohler|Briggs|Honda|Rato|Loncin|Zongshen|Koop|Changchai|Laidong)\b", txt, re.I)
        eng_ok = m.get("specsVerified") is True and any(isinstance(x, dict) and "engine" in str(x.get("name", "")).lower() for x in (m.get("specs") or []))
        if brand and not eng_ok:
            raise Refuse(f"{m['modelId']}: mentions engine brand '{brand.group(1)}' but the engine spec is not verified – remove it in the Workshop or verify it")
        if isinstance(m.get("units"), list):
            m["units"] = [u for u in m["units"] if isinstance(u, dict) and (u.get("state") == "sale_ready" if u.get("state") else u.get("available") is True)]
        ph = []
        for p in m.get("photos") or []:
            url = (p or {}).get("url", "")
            if not str(url).startswith("https://") or PRIVATE.search(str(url)): raise Refuse(f"{m['modelId']}: private or non-https photo link")
            ph.append({k: p[k] for k in ("url", "kind", "unit", "caption") if k in p})
        m["photos"] = ph
        tidy_template(m)
        m.pop("hidden", None)
        if "attachments" in m: m["attachments"] = [x for x in m["attachments"] if x in pub or any(l["modelId"] == x for l in libs)]
        out.append(m)
    return {"format": "sce-feed/1", "test": False, "source": "catalog-workshop", "rev": rev, "at": d.get("at"),
            "published": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "catalog": out}, dropped

def _link(m, url, what):
    if not str(url).startswith("https://") or PRIVATE.search(str(url)): raise Refuse(f"{m['modelId']}: private or non-https {what} link")
    return url

def tidy_template(m):
    """Template fields: plain text only, public https links only, no dollar value inside offers or included items (Rob Dec 20 16:43)."""
    for k in TEXT_LISTS:
        if k in m:
            if not isinstance(m[k], list): raise Refuse(f"{m['modelId']}: {k} must be a list")
            m[k] = [str(x).strip() for x in m[k] if str(x).strip()]
    if "promo" in m:
        p = m["promo"]
        if not isinstance(p, dict): raise Refuse(f"{m['modelId']}: promo must be an object")
        m["promo"] = {k: str(v).strip() for k, v in p.items() if k in PROMO_KEYS and str(v).strip()}
        if not m["promo"]: m.pop("promo")
    for txt in [*(m.get("included") or []), *(m.get("promo") or {}).values()]:
        if "$" in txt: raise Refuse(f"{m['modelId']}: dollar amount in an offer/included item ('{txt}') – needs Rob's confirmation, not published")
    for k in ("tagline", "includedNote"):
        if k in m: m[k] = str(m[k]).strip()
    if "demo" in m: m["demo"] = m["demo"] is True
    for k in ("videos", "manuals"):
        if k in m: m[k] = [{**{x: v[x] for x in ("title", "caption", "kind") if x in v}, "url": _link(m, v.get("url", ""), k[:-1])} for v in m[k] if isinstance(v, dict)]
    if "upgrades" in m: m["upgrades"] = [str(x.get("name") if isinstance(x, dict) else x).strip() for x in m["upgrades"] if x]   # names only – no prices until Rob sets them
    if "fulfillment" in m: m["fulfillment"] = {k: v for k, v in (m["fulfillment"] or {}).items() if k in FULFIL_KEYS}

def write(live):
    os.makedirs(os.path.join(ROOT, "catalog-history"), exist_ok=True)
    s = json.dumps(live, indent=1, ensure_ascii=False) + "\n"
    open(os.path.join(ROOT, "catalog-history", f"rev-{live['rev']}.json"), "w").write(s)
    open(os.path.join(ROOT, "catalog-live.json"), "w").write(s)

def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--expect-rev", type=int); ap.add_argument("--src"); ap.add_argument("--sheet", action="store_true")
    ap.add_argument("--from-history", type=int)
    ap.add_argument("--only", action="append", help="publish only this modelId (repeatable)")
    a = ap.parse_args(argv)
    try:
        if a.from_history:
            p = os.path.join(ROOT, "catalog-history", f"rev-{a.from_history}.json")
            if not os.path.exists(p): raise Refuse(f"rev {a.from_history} was never published")
            live = json.load(open(p)); live["published"] = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"); live["restored"] = True
            open(os.path.join(ROOT, "catalog-live.json"), "w").write(json.dumps(live, indent=1, ensure_ascii=False) + "\n")
            print(f"restored rev {a.from_history}: {len(live['catalog'])} products"); return 0
        if a.expect_rev is None: raise Refuse("--expect-rev is required (the revision Rob reviewed)")
        raw = open(a.src).read() if a.src else fetch_sheet()
        live, dropped = clean(json.loads(raw), a.expect_rev, only=a.only)
        write(live)
        print(f"published rev {live['rev']}: {len(live['catalog'])} products; held back: {len(dropped)}")
        return 0
    except Refuse as e:
        print("REFUSED: " + str(e)); return 2

if __name__ == "__main__":
    sys.exit(main())
