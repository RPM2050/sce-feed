"""Synthetic catalog for PREVIEW TESTS ONLY (never served as real data).
Maps RPM's 20 sourcing families + in-stock items to catalog models and adds
SYNTHETIC examples so all four availability states, series, tracks and kits are exercised."""
import json, re, pathlib
root=pathlib.Path(__file__).resolve().parent.parent
d=json.load(open(root/'feed.json'))
KIND={'cart':'carts','mini-skid':'mini-skid-steers','mini-ex':'mini-excavators','dumper':'crawler-dumpers','attachment':'skid-attachments'}
inv=[i for i in d['inventory'] if i['availability']=='in_stock']
byfam={}
for i in inv:
    if i.get('family'): byfam.setdefault(i['family'],[]).append(i)
cat=[]
for f in d['sourcing']:
    units=byfam.get(f['family'],[])
    if units: av={'state':'available_now'}
    elif 'specialOrderPrice' in f: av={'state':'special_order','leadText':f.get('specialOrderLeadText')}
    elif f['available'] and f['units']>0: av={'state':'upcoming_sourcing'}
    else: av={'state':'notify'}
    cat.append({'modelId':'M-'+f['family'].upper(),'family':f['family'],'category':KIND.get(f['kind'],'skid-attachments'),
      'name':re.sub(r'\s*\(.*?\)\s*',' ',f['name']).strip(),'fuel':f.get('fuel',''),
      'series':{'skid-sl1050k':'professional','skid-crt23':'landowner','skid-ssl60':'landowner','mx-mx20r':'homestead','skid-t460':'homestead'}.get(f['family']),
      'price':(units[0]['price'] if units else f.get('specialOrderPrice')),'specs':(units[0].get('specList',[]) if units else []),
      'photos':(units[0].get('photos',[])[:1] if units else []),'inStock':[u['item'] for u in units],'availability':av,
      'demo':f['family']=='skid-sl1050k'})
# SYNTHETIC rows (clearly fake ids) to exercise the remaining states/categories
cat+=[
 {'modelId':'M-TEST-ARRIVING','category':'mini-excavators','name':'TEST Arriving mini excavator','series':'landowner','price':None,
  'availability':{'state':'arriving','date':'2026-12-28','ownerApproved':True},'inStock':[]},
 {'modelId':'M-TEST-ARR-UNAPPROVED','category':'crawler-dumpers','name':'TEST Arriving dumper (date not approved)','series':None,
  'availability':{'state':'arriving','date':'2026-12-30','ownerApproved':False},'inStock':[]},
 {'modelId':'M-TEST-UPCOMING-PRICED','category':'mini-skid-steers','name':'TEST Upcoming lot with unapproved price','series':'professional','price':9999,
  'availability':{'state':'upcoming_sourcing'},'inStock':[]},
 {'modelId':'M-TEST-TRACK','category':'tracks','name':'TEST 180x72x37 rubber track','price':450,'availability':{'state':'special_order','leadText':'1–2 weeks'},
  'compatibleWith':['M-SKID-SSL60'],'inStock':[]},
 {'modelId':'M-TEST-KIT','category':'filter-kits','name':'TEST Kubota D1105 filter kit','price':85,'availability':{'state':'notify'},'inStock':[]},
]
json.dump({'generated':'synthetic-test','inventory':[],'sourcing':[],'catalog':cat},open(root/'tests/catalog-mock.json','w'),indent=1,ensure_ascii=False)
print(len(cat),'models')
