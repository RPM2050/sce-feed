#!/usr/bin/env python3
"""Read-only lead-source report (Eng 02, Dec 26 2026).
Input: the intake Sheet values as JSON ({"values": [[header...], [row...]]}), e.g. a saved get_values result.
Output: counts by lead source, request type, product and ISO week. No names, contacts or notes are printed.
Test rows (env != live, or names/notes/origin containing TEST/E2E/probe) are excluded and counted separately.
Missing source is shown as "–" (requests made before lead tagging went live)."""
import json, re, sys, collections, datetime
def load(p):
    d=json.load(open(p)); v=d.get("values") or d
    h=v[0]; return [dict(zip(h, r+[""]*(len(h)-len(r)))) for r in v[1:]]
def is_test(r):
    blob=" ".join(r.get(k,"") for k in ("customerName","notes","origin","kind","requestId"))
    return r.get("env")!="live" or bool(re.search(r"\bTEST\b|E2E|probe", blob, re.I))
def source(r):
    m=re.search(r"Lead source:\s*([a-z0-9.\-]+)", r.get("notes","")+" "+r.get("source",""), re.I)
    return m.group(1).lower().rstrip(".") if m else "–"
def week(r):
    s=r.get("receivedAt","") or ""
    m=re.search(r"sent (\d{4}-\d{2}-\d{2})", r.get("notified","")) if not s else None
    s=s or (m.group(1) if m else "")
    try: y,w,_=datetime.date.fromisoformat(s[:10]).isocalendar(); return f"{y}-W{w:02d}"
    except Exception: return "–"
def main(p):
    rows=load(p); real=[r for r in rows if not is_test(r)]; tests=len(rows)-len(real)
    out={"requests": len(real), "testRowsExcluded": tests}
    for key,fn in (("bySource",source),("byType",lambda r:r.get("kind") or "–"),
                   ("byProduct",lambda r:r.get("productName") or r.get("catalogId") or "–"),("byWeek",week)):
        out[key]=dict(collections.Counter(fn(r) for r in real).most_common())
    out["sourceByProduct"]={f"{source(r)} → {r.get('productName') or '–'}":0 for r in real}
    for r in real: out["sourceByProduct"][f"{source(r)} → {r.get('productName') or '–'}"]+=1
    print(json.dumps(out, indent=1, ensure_ascii=False))
if __name__=="__main__": main(sys.argv[1])
