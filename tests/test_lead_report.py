import json, subprocess, sys, tempfile, os
H=["requestId","receivedAt","env","kind","catalogId","productName","customerName","notes","origin","notified"]
rows=[H,
 ["R1","2026-12-27T10:00:00Z","live","Quote request","x","SL-1050K","Jane","Lead source: fb. How wide?","SCE406",""],
 ["R2","2026-12-28T10:00:00Z","live","Order request","x","QB-480","Sam","Lead source: qr-trailer.","SCE406",""],
 ["R3","2026-12-28T10:00:00Z","live","Quote request","x","QB-480","E2E TEST","Lead source: fb.","SCE406",""],
 ["R4","","preview-test","Quote request","x","QB-480","Bob","","",""],
 ["R5","","live","Quote request","x","QB-480","Al","old request","SCE406","sent 2026-12-20T15:25:30Z"]]
p=tempfile.mktemp(suffix=".json"); json.dump({"values":rows},open(p,"w"))
o=json.loads(subprocess.check_output([sys.executable,"-I",os.path.join(os.path.dirname(__file__),"..","tools","lead_report.py"),p]))
out=subprocess.check_output([sys.executable,"-I",os.path.join(os.path.dirname(__file__),"..","tools","lead_report.py"),p]).decode()
ok=0; checks=[("3 real requests",o["requests"]==3),("2 test rows excluded",o["testRowsExcluded"]==2),
 ("sources counted",o["bySource"]=={"fb":1,"qr-trailer":1,"–":1}),("week from notified",o["byWeek"].get("2026-W51")==1),
 ("no names in output",not any(n in out for n in ("Jane","Sam","Al\"","Bob"))),("no notes text in output","How wide" not in out)]
for n,c in checks: print(("PASS " if c else "FAIL ")+n); ok+=c
print(f"{ok} / {len(checks)}"); sys.exit(0 if ok==len(checks) else 1)
