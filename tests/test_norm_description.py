"""Workshop exports send 'description' as one text block; the product page must still render (Dec 20: 1050K test page was blank)."""
import subprocess,json,os,sys
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
js="const n=require('%s/catalog-norm.js').normCatalog;const r=n({format:'sce-feed/1',catalog:[{modelId:'a',category:'mini-skid-steers',availability:{state:'special_order'},description:'One.\\n\\nTwo.'},{modelId:'b',category:'mini-skid-steers',availability:{state:'notify'},description:['x']},{modelId:'c',category:'mini-skid-steers',availability:{state:'notify'}}]});console.log(JSON.stringify(r.map(m=>m.description||null)))"%R
out=json.loads(subprocess.check_output(["node","-e",js]).decode())
ok=[out[0]==["One.","Two."], out[1]==["x"], out[2] is None]
for n,c in zip(["string description becomes paragraphs","list description kept","missing description stays empty"],ok): print(("PASS " if c else "FAIL ")+n)
print(sum(ok),"/",len(ok)); sys.exit(0 if all(ok) else 1)
