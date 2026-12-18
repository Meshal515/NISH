import json,re,collections
d=json.load(open('static.json'))
GENERIC={'data-state','data-size','data-variant','data-checked','data-selected','data-theme-id','data-nish'}
TW=re.compile(r'^\.(truncate|border|border-transparent|justify-\w+|overflow-[\w-]+|contents|bg-transparent|items-\w+|size-\d+)$')
for o in d:
    o['design_css']=[h for h in o['css'] if not TW.match(h) and h not in GENERIC]
    o['nish']= o['edited'] or bool(o['design_css']) or o['brand']
json.dump(d,open('static2.json','w'),indent=1,ensure_ascii=False)
print('NISH-touched files (edited, design-CSS or brand):',sum(o['nish'] for o in d),'/',len(d))
print('of which NISH code also uses:',sum(o['nish'] and bool(o['used_by_nish']) for o in d))
print('raw T3 files:',sum(not o['nish'] for o in d))
by=collections.Counter(o['file'].split('/')[1] if o['file'].count('/')>1 else '(root)' for o in d if not o['nish'])
tot=collections.Counter(o['file'].split('/')[1] if o['file'].count('/')>1 else '(root)' for o in d)
for k,v in sorted(tot.items(),key=lambda x:-x[1]): print(f'{k:14} total {v:4}  raw {by[k]:4}')
