#!/usr/bin/env python3
"""End-to-end SANDBOX test (Rob Dec 14): pays one unit's payment-link order with Square's sandbox test nonce
(cnon:card-nonce-ok – no card numbers anywhere), then checks: payment confirmed, link closed by square_links.py, unit marked
sold, a second payment on the same order is refused, the closed link no longer opens. Sandbox only."""
import json, os, sys, time, urllib.request, subprocess
sys.path.insert(0, "tools"); import square_links as S
if os.environ.get("SQUARE_ENV") != "sandbox": sys.exit("refused")
tok = os.environ["SQUARE_SANDBOX_TOKEN"]; call = lambda m, p, b=None: S.api(m, p, b, tok)
UNIT = os.environ.get("TEST_UNIT", "26-034"); st = json.load(open("checkout.json")); rec = st["items"][UNIT]; R = []
o = call("GET", "/orders/" + rec["order_id"]).get("order", {}); amt = o.get("total_money", {}).get("amount")
R.append(("order total matches price", amt == int(rec["price"] * 100)))
p = call("POST", "/payments", {"idempotency_key": "sce406-test-" + rec["order_id"], "source_id": "cnon:card-nonce-ok",
    "amount_money": {"amount": amt, "currency": "USD"}, "order_id": rec["order_id"], "location_id": st["location_id"], "autocomplete": True})
R.append(("test payment COMPLETED", p.get("payment", {}).get("status") == "COMPLETED"))
subprocess.run([sys.executable, "tools/square_links.py"], check=True)
st2 = json.load(open("checkout.json")); r2 = st2["items"].get(UNIT, {})
R.append(("unit marked sold, link removed from site data", r2.get("sold") is True and not r2.get("url")))
p2 = call("POST", "/payments", {"idempotency_key": "sce406-test2-" + rec["order_id"], "source_id": "cnon:card-nonce-ok",
    "amount_money": {"amount": amt, "currency": "USD"}, "order_id": rec["order_id"], "location_id": st["location_id"], "autocomplete": True})
R.append(("second payment on same order refused", "errors" in p2 and not p2.get("payment")))
g = call("GET", "/online-checkout/payment-links/" + rec["id"])
R.append(("payment link deleted at Square", "errors" in g))
others = [k for k, v in st2["items"].items() if k != UNIT and v.get("url") and not v.get("sold")]
R.append(("other units still for sale", len(others) == 5))
for k, v in R: print(("PASS " if v else "FAIL ") + k)
print("pay1:", json.dumps(p.get("errors", p.get("payment", {}).get("status")))[:600]); print("pay2:", json.dumps(p2.get("errors"))[:400]); print("order state:", o.get("state"), o.get("location_id") == st["location_id"], o.get("source", {}))
sys.exit(0 if all(v for _, v in R) else 1)
