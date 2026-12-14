import json, sys, copy
sys.path.insert(0, "tools"); import square_links as S
class Fake:
    def __init__(s): s.links={}; s.orders={}; s.calls=[]; s.keys={}
    def __call__(s, m, p, b=None):
        s.calls.append((m,p))
        if p=="/locations": return {"locations":[{"id":"LSAND","status":"ACTIVE"}]}
        if m=="POST" and p=="/online-checkout/payment-links":
            if b["idempotency_key"] in s.keys: return {"payment_link": s.keys[b["idempotency_key"]]}
            n=len(s.keys)+1; pl={"id":f"PL{n}","url":f"https://sandbox.square.link/u/T{n}","order_id":f"O{n}"}
            s.keys[b["idempotency_key"]]=pl; s.links[pl["id"]]=pl; s.orders[pl["order_id"]]={"state":"OPEN","total_money":{"amount":b["quick_pay"]["price_money"]["amount"]},"net_amount_due_money":{"amount":b["quick_pay"]["price_money"]["amount"]}}
            return {"payment_link":pl}
        if m=="GET" and p.startswith("/orders/"): return {"order":s.orders[p.split("/")[-1]]}
        if m=="DELETE": s.links.pop(p.split("/")[-1],None); return {}
feed=json.load(open("feed.json")); cfg=json.load(open("tools/checkout_items.json"))
F=Fake(); st={}
log=S.run(feed,cfg,st,F,"t1"); ok=[]
ok.append(("6 links created", len(F.links)==6 and all(st["items"][i]["url"] for i in cfg["items"])))
ok.append(("prices from feed", st["items"]["26-033"]["price"]==400 and st["items"]["26-069"]["price"]==1400 and st["items"]["26-011"]["price"]==200))
# retry with lost state -> idempotency: no new links
st2={}; S.run(feed,cfg,st2,F,"t1b"); ok.append(("retry makes no duplicate link", len(F.keys)==6 and st2["items"]["26-033"]["id"]==st["items"]["26-033"]["id"]))
# second run unchanged -> no POST
n=len([c for c in F.calls if c[0]=="POST"]); S.run(feed,cfg,st,F,"t2"); ok.append(("steady state: no new creates", len([c for c in F.calls if c[0]=="POST"])==n))
# payment completed on 26-034 -> sold, link deleted, not recreated
F.orders[st["items"]["26-034"]["order_id"]].update(state="COMPLETED",tenders=[{"id":"T"}])
log=S.run(feed,cfg,st,F,"t3"); ok.append(("paid -> sold + link closed", st["items"]["26-034"]["sold"] and st["items"]["26-034"]["url"] is None and "PL2" not in F.links or st["items"]["26-034"]["id"] not in F.links))
S.run(feed,cfg,st,F,"t4"); ok.append(("sold unit never relinked", st["items"]["26-034"].get("sold") and len(F.keys)==6))
# RPM marks 26-011 pending (sold elsewhere) -> link removed
f2=copy.deepcopy(feed); [i.update(availability="pending") for i in f2["inventory"] if i["item"]=="26-011"]
pid=st["items"]["26-011"]["id"]; S.run(f2,cfg,st,F,"t5"); ok.append(("not in stock -> link removed", "26-011" not in st["items"] and pid not in F.links))
# price change on 26-069 -> old link removed, new link at new price
f3=copy.deepcopy(f2); [i.update(price=1300) for i in f3["inventory"] if i["item"]=="26-069"]
old=st["items"]["26-069"]["id"]; S.run(f3,cfg,st,F,"t6"); S.run(f3,cfg,st,F,"t7")
ok.append(("price change -> new link", old not in F.links and st["items"]["26-069"]["price"]==1300 and st["items"]["26-069"]["id"]!=old))
# not on allow-list (trucks/skids) never linked
ok.append(("big equipment never linked", not any(k in st["items"] for k in ("26-042","25-052","26-041"))))
# production refused
import subprocess, os
r=subprocess.run([sys.executable,"tools/square_links.py"],env={**os.environ,"SQUARE_ENV":"production","SQUARE_SANDBOX_TOKEN":"x"},capture_output=True,text=True)
ok.append(("production refused", r.returncode!=0 and "refused" in r.stderr))
r=subprocess.run([sys.executable,"tools/square_links.py"],env={**os.environ,"SQUARE_ENV":"sandbox","SQUARE_SANDBOX_TOKEN":""},capture_output=True,text=True)
ok.append(("no secret -> does nothing", r.returncode==0 and "skipped" in r.stdout and not os.path.exists("checkout.json")))
for k,v in ok: print(("PASS " if v else "FAIL ")+k)
sys.exit(0 if all(v for _,v in ok) else 1)
