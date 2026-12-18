"""Apply Eng 02's photo manager (C-0329) to a Catalog Workshop base. Usage: python3 patch.py <base.html> <out.html>
Blocks are taken from mine-on-deee.html (the tested patched copy) and inserted at stable anchors in the new base."""
import sys
base, out = sys.argv[1], sys.argv[2]
P = open("mine-on-deee.html").read(); s = open(base).read()
def cut(a, b, src=P, inc_b=False):
    i = src.index(a); j = src.index(b, i)
    return src[i:j + (len(b) if inc_b else 0)]
def rep(old, new):
    global s
    assert s.count(old) == 1, (s.count(old), old[:90]); s = s.replace(old, new)
css = cut(".phs{", ".sug{"); rep(".sug{", css + ".sug{")
helpers = cut("// ---------- photos (Eng 02 C-0329", "\n  return h+'</div>'; }", inc_b=True)
anchor = 'const okSpec=s=>!!(s&&s.ok&&String(s.src||"").trim());                     // C-0327(b): verified + source'
rep(anchor, anchor + "\n" + helpers)
rep('''      photos:(m.photos||[]).filter(p=>/^https:\\/\\//.test(p.url||"")).map(p=>({url:p.url,kind:p.kind||"representative"})),''',
    cut("      photos:EXP?phList(m)", "web:!!p.web})),", inc_b=True))
rep("""' · Photos: '+((m.photos||[]).length||"–")+'</p>'""", """' · Photos: '+(phList(m).length||"–")+' ('+phList(m).filter(phExportable).length+' approved for website)</p>'""")
i = s.index("function view(m){"); j = s.index("  if(Array.isArray(m.units)&&m.units.length){ const QP=qtyPrice(m);", i); s = s[:j] + "  h+=photosCard(m);\n" + s[j:]
k = s.index("    '<h3>Photos (https links, first = cover)</h3>'"); k2 = s.index("'</form>';", k)
s = s[:k] + "    '<p class=\"note\">Photos are managed in the Photos section of the product page.</p>'+\n    " + s[k2:]
rep('''  if(JSON.stringify((m.photos||[]))!==JSON.stringify(ed.photos.filter(p=>p.url))) out.push("Photos ("+ed.photos.filter(p=>p.url).length+")");
  ed.photos.forEach(p=>{ if(p.url&&!/^https:\\/\\//.test(p.url)) bad.push("Photo links must start with https://"); });
''', '')
rep('doc.photos=ed.photos.filter(p=>p.url); doc.suggest=ed.sug;', 'doc.photos=m.photos||[]; doc.suggest=ed.sug;')
rep('FIELDS.concat(["specs","photos","suggest"]).forEach(k=>{ prev[k]', 'FIELDS.concat(["specs","suggest"]).forEach(k=>{ prev[k]')
subs = cut('  db.collection("pubphotos")', '  db.doc("sends/last").onSnapshot')
rep('  db.doc("sends/last").onSnapshot(d=>{', subs + '  db.doc("sends/last").onSnapshot(d=>{')
acts = cut("  if(m&&/^ph/.test(a)){", '  if(a==="approve"&&m){')
rep('  if(a==="approve"&&m){', acts + '  if(a==="approve"&&m){')
chg = cut('document.addEventListener("change",async e=>{', 'document.addEventListener("keydown",e=>{')
rep('document.addEventListener("keydown",e=>{', chg + 'document.addEventListener("keydown",e=>{')
open(out, "w").write(s); print("ok", len(s))
