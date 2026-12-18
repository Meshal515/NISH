import os, re, json, glob
ROOT='/home/user/NISH/engine'
SRC=ROOT+'/apps/web/src'
css=open(ROOT+'/nish/brand/nish.css').read()+open(ROOT+'/nish/brand/kit.css').read()
css=re.sub(r'/\*.*?\*/','',css,flags=re.S)
attr_vals=set(re.findall(r'\[(data-[\w-]+)="([^"]+)"\]',css))
attrs=set(re.findall(r'\[(data-[\w-]+)[\]=~^$*|]',css))
classes=set(re.findall(r'\.([a-zA-Z][\w-]{2,})',css))
brand=open(ROOT+'/nish/engine/brand.mjs').read()
files=[f for f in glob.glob(SRC+'/components/**/*.tsx',recursive=True) if '.test.' not in f and '/nish/' not in f]
nish_files=glob.glob(SRC+'/components/nish/**/*.ts*',recursive=True)+glob.glob(SRC+'/routes/*.tsx')
nish_text={f:open(f).read() for f in nish_files}
out=[]
for f in sorted(files):
    rel=os.path.relpath(f,SRC)
    t=open(f).read()
    comps=re.findall(r'^(?:export )?(?:default )?function ([A-Z]\w*)|^(?:export )?const ([A-Z]\w*) = (?:memo\(|forwardRef|\()',t,flags=re.M)
    comps=[a or b for a,b in comps]
    edited = bool(re.search(r'data-nish|/nish/|from "\./nish|isArabic|nishDir|Nish[A-Z]',t))
    hits=set()
    for a,v in attr_vals:
        if f'{a}="{v}"' in t or f"{a}='{v}'" in t: hits.add(f'[{a}={v}]')
    for a in attrs:
        if a=='data-slot' or a.startswith('data-nish'): 
            if a.startswith('data-nish') and a in t: hits.add(a)
            continue
        if re.search(re.escape(a)+r'[=\s{"]',t): hits.add(a)
    for c in classes:
        if c in ('dark','lucide') : continue
        if re.search(r'["\s`]'+re.escape(c)+r'["\s`]',t): hits.add('.'+c)
    stem=os.path.splitext(os.path.basename(f))[0]
    used_by_nish=[os.path.relpath(n,SRC) for n,nt in nish_text.items() if re.search(r'from "[^"]*/'+re.escape(stem)+'"',nt)]
    patched = rel.replace('components/','') in brand or os.path.basename(f) in brand
    out.append(dict(file=rel,comps=comps,edited=edited,css=sorted(hits),used_by_nish=used_by_nish,brand=patched,lines=t.count('\n')))
json.dump(out,open('/tmp/claude-0/s/501160750547/scratchpad/census/static.json','w'),indent=1,ensure_ascii=False)
n=len(out); print('files',n,'components',sum(len(o['comps']) for o in out))
print('edited by NISH',sum(o['edited'] for o in out))
print('css-targeted',sum(bool(o['css']) for o in out))
print('used by NISH code',sum(bool(o['used_by_nish']) for o in out))
print('brand patched',sum(o['brand'] for o in out))
print('untouched',sum(not(o['edited'] or o['css'] or o['used_by_nish'] or o['brand']) for o in out))
