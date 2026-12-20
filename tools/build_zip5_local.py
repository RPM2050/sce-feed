"""Build zip5-local.json: 5-digit ZIP -> [lat, lon, city] for ZIPs within ~110 straight miles of Florence, MT
(public USPS/Census centroids via the 'zipcodes' package). Used to ESTIMATE local delivery road miles before the
customer's street address is routed. No customer data."""
import json, math, zipcodes, sys
O = (46.633, -114.079)
def d(a, b):
    r = math.radians; dl = r(b[0]-a[0]); dn = r(b[1]-a[1])
    h = math.sin(dl/2)**2 + math.cos(r(a[0]))*math.cos(r(b[0]))*math.sin(dn/2)**2
    return 2*3958.8*math.asin(math.sqrt(h))
out = {}
for z in zipcodes.list_all():
    if z["country"] != "US" or not z["lat"] or not z["active"]: continue
    p = (float(z["lat"]), float(z["long"]))
    if d(O, p) <= 110: out[z["zip_code"]] = [round(p[0], 4), round(p[1], 4), z["city"].title() + ", " + z["state"]]
json.dump(out, open(sys.argv[1] if len(sys.argv) > 1 else "zip5-local.json", "w"), separators=(",", ":"))
print(len(out), "ZIPs")
