#!/usr/bin/env python3
"""Square payment links for SCE406 – SANDBOX ONLY (Rob Dec 13 23:03).
The access token lives only in the GitHub secret SQUARE_SANDBOX_TOKEN (Rob adds it himself); nothing secret is written to
the repo or the website. Output: checkout.json (public link URLs only).
  - one payment link per in-stock unit on the allow-list (tools/checkout_items.json), created with a fixed idempotency key
    so a retry can never make a second link for the same unit and price
  - a paid order (or a payment on it) marks the unit sold: its link is deleted at Square so nobody can pay twice, and the
    site stops showing it; RPM is not changed here – the sale is reported for Rob/Eng 01 to record
  - an item that left the RPM feed's in_stock list, or whose price changed, has its link deleted (price change -> new link)
Refuses to run against production."""
import json, os, sys, time, urllib.request, hashlib
BASE = "https://connect.squareupsandbox.com/v2"
VER = "2025-10-16"
def api(method, path, body=None, token=None, _http=None):
    if _http: return _http(method, path, body)
    req = urllib.request.Request(BASE + path, method=method, data=(json.dumps(body).encode() if body is not None else None),
        headers={"Authorization": "Bearer " + token, "Square-Version": VER, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r: return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        return {"errors": json.loads(e.read() or b"{}").get("errors", [{"code": str(e.code)}])}
def run(feed, cfg, state, call, now):
    allow = set(cfg["items"]); log = []
    inv = {i["item"]: i for i in feed.get("inventory", [])}
    items = state.setdefault("items", {}); rev = state.setdefault("rev", {})
    loc = state.get("location_id")
    if not loc:
        r = call("GET", "/locations"); L = [l for l in r.get("locations", []) if l.get("status") == "ACTIVE"]
        if not L: return log + ["no active sandbox location"]
        loc = state["location_id"] = L[0]["id"]
    # 1) check existing links: paid -> sold; gone from stock / price changed -> remove
    for it, rec in list(items.items()):
        if rec.get("sold"): continue
        paid = False
        if rec.get("order_id"):
            o = call("GET", "/orders/" + rec["order_id"]).get("order", {})
            paid = o.get("state") == "COMPLETED" or bool(o.get("tenders")) or (o.get("net_amount_due_money", {}).get("amount", 1) == 0 and o.get("total_money", {}).get("amount", 0) > 0)
        cur = inv.get(it)
        if paid:
            call("DELETE", "/online-checkout/payment-links/" + rec["id"])
            rec.update(sold=True, sold_at=now, url=None); log.append(f"{it}: PAID in sandbox – link closed, report sale to RPM"); continue
        if not cur or cur.get("availability") != "in_stock" or it not in allow or cur.get("price") != rec.get("price"):
            call("DELETE", "/online-checkout/payment-links/" + rec["id"]); items.pop(it); rev[it] = rev.get(it, 0) + 1
            log.append(f"{it}: link removed ({'not in stock' if not cur or cur.get('availability')!='in_stock' else 'price changed' if cur.get('price')!=rec.get('price') else 'not on allow-list'})")
    # 2) create missing links
    for it in sorted(allow):
        cur = inv.get(it)
        if not cur or cur.get("availability") != "in_stock" or not isinstance(cur.get("price"), (int, float)): continue
        if it in items: continue
        cents = int(round(cur["price"] * 100))
        key = hashlib.sha256(f"sce406|sandbox|{it}|{cents}|{rev.get(it, 0)}".encode()).hexdigest()[:40]
        r = call("POST", "/online-checkout/payment-links", {"idempotency_key": key,
            "quick_pay": {"name": f"{cur['title'][:200]} (item {it})", "price_money": {"amount": cents, "currency": "USD"}, "location_id": loc},
            "checkout_options": {"allow_tipping": False, "ask_for_shipping_address": False, "redirect_url": "https://sce406.com/#thanks"},
            "payment_note": f"SCE406 item {it} – {cfg.get('pickup_note','')}"})
        pl = r.get("payment_link")
        if not pl: log.append(f"{it}: create failed {r.get('errors')}"); continue
        items[it] = {"id": pl["id"], "url": pl["url"], "order_id": pl.get("order_id"), "price": cur["price"], "created": now}
        log.append(f"{it}: link ready ${cur['price']}")
    state["env"] = "sandbox"
    if log or not state.get("generated"): state["generated"] = now   # no timestamp-only commits
    return log
def main():
    if os.environ.get("SQUARE_ENV") != "sandbox": sys.exit("refused: SQUARE_ENV must be 'sandbox'")
    tok = os.environ.get("SQUARE_SANDBOX_TOKEN", "")
    if not tok: print("skipped – no SQUARE_SANDBOX_TOKEN secret yet"); return
    feed = json.load(open("feed.json")); cfg = json.load(open("tools/checkout_items.json"))
    state = json.load(open("checkout.json")) if os.path.exists("checkout.json") else {}
    if state.get("env") not in (None, "sandbox"): sys.exit("refused: checkout.json is not sandbox")
    log = run(feed, cfg, state, lambda m, p, b=None: api(m, p, b, tok), time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
    json.dump(state, open("checkout.json", "w"), indent=1); print("\n".join(log) or "unchanged")
if __name__ == "__main__": main()
