#!/usr/bin/env python3
"""SANDBOX check after a test purchase on the Square-hosted page (payment-link orders are DRAFT and can't be paid through the
Payments API – Square cancels such payments, found Dec 14). Run after Rob pays TEST_UNIT with Square's sandbox test card.
Checks: the order shows a payment, square_links.py marks the unit sold and closes its link, the link no longer opens, the
other units stay for sale."""
import json, os, sys, subprocess
sys.path.insert(0, "tools"); import square_links as S
if os.environ.get("SQUARE_ENV") != "sandbox": sys.exit("refused")
tok = os.environ["SQUARE_SANDBOX_TOKEN"]; call = lambda m, p, b=None: S.api(m, p, b, tok)
UNIT = os.environ.get("TEST_UNIT", "26-034"); st = json.load(open("checkout.json")); rec = st["items"][UNIT]; R = []
o = call("GET", "/orders/" + rec["order_id"]).get("order", {})
print("order state:", o.get("state"), "tenders:", len(o.get("tenders", [])), "total:", o.get("total_money"))
R.append(("test purchase recorded on the order", bool(o.get("tenders")) or o.get("state") == "COMPLETED"))
subprocess.run([sys.executable, "tools/square_links.py"], check=True)
st2 = json.load(open("checkout.json")); r2 = st2["items"].get(UNIT, {})
R.append(("unit marked sold, link removed from site data", r2.get("sold") is True and not r2.get("url")))
g = call("GET", "/online-checkout/payment-links/" + rec["id"])
R.append(("payment link deleted at Square (no second payment possible)", "errors" in g))
R.append(("other units still for sale", sum(1 for k, v in st2["items"].items() if k != UNIT and v.get("url") and not v.get("sold")) == 5))
for k, v in R: print(("PASS " if v else "FAIL ") + k)
sys.exit(0 if all(v for _, v in R) else 1)
