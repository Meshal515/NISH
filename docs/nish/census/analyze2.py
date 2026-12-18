import json,collections,os,sys
st={o['file']:o for o in json.load(open('static2.json'))}
names=json.load(open('names.json'))
def status(f):
    if f.startswith('components/nish/') or f.startswith('routes/'): return 'NISH'
    o=st.get(f)
    if not o: return '?'
    if o['edited']: return 'NISH-edited'
    if o['design_css'] or o['brand']: return 'NISH-styled'
    return 'T3'
out={}
for form in ('pc','phone'):
    data=json.load(open(form+'-own.json'))
    agg=collections.defaultdict(lambda:{'a':0,'n':0,'screens':{},'comps':set()})
    for screen,comps in data.items():
        for name,v in comps.items():
            fs=names.get(name)
            if not fs: continue
            for f in fs:
                g=agg[f]; g['a']+=v['a']/len(fs); g['n']+=v['n']; g['comps'].add(name)
                g['screens'][screen]=g['screens'].get(screen,0)+v['a']/len(fs)
    rows=[]
    for f,g in agg.items():
        rows.append({'file':f,'status':status(f),'area':round(g['a']),'els':g['n'],'screens':sorted(g['screens'],key=lambda s:-g['screens'][s]),'comps':sorted(g['comps']),'lines':st.get(f,{}).get('lines')})
    rows.sort(key=lambda r:-r['area'])
    out[form]=rows
    tot=collections.Counter(); 
    for r in rows: tot[r['status']]+=r['area']
    s=sum(tot.values())
    print(form,'files',len(rows),collections.Counter(r['status'] for r in rows),{k:f"{v/s:.0%}" for k,v in tot.items()})
    # per screen share of raw T3
    per=collections.defaultdict(collections.Counter)
    for screen,comps in data.items():
        for name,v in comps.items():
            fs=names.get(name)
            if not fs: continue
            for f in fs: per[screen][status(f)]+=v['a']/len(fs)
    out[form+'_screens']={sc:{k:round(v) for k,v in c.items()} for sc,c in per.items()}
json.dump(out,open('own.json','w'),ensure_ascii=False)
seen=set(r['file'] for f in ('pc','phone') for r in out[f])
unseen=[f for f in st if f not in seen and status(f)=='T3']
print('unseen raw',len(unseen))
json.dump(unseen,open('unseen2.json','w'))
