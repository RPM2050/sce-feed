"""Build zip3.json: 3-digit ZIP prefix -> [lat, lon] centroid (public USPS/Census data via the 'zipcodes' package).
Used only to estimate road miles from Florence, MT for freight estimates. No customer data."""
import json, collections, zipcodes, sys
acc = collections.defaultdict(lambda: [0.0, 0.0, 0])
for z in zipcodes.list_all():
    if z["country"] != "US" or not z["lat"]: continue
    a = acc[z["zip_code"][:3]]; a[0] += float(z["lat"]); a[1] += float(z["long"]); a[2] += 1
out = {k: [round(v[0]/v[2], 3), round(v[1]/v[2], 3)] for k, v in sorted(acc.items())}
json.dump(out, open(sys.argv[1] if len(sys.argv) > 1 else "zip3.json", "w"), separators=(",", ":"))
print(len(out), "prefixes")
