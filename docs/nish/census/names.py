import glob,re,json,os
SRC='/home/user/NISH/engine/apps/web/src'
pat=re.compile(r'^(?:export )?(?:default )?function ([A-Z]\w*)|^(?:export )?const ([A-Z]\w*)\s*(?::[^=]+)?=\s*(?:memo|forwardRef|React\.memo|\(|function)',re.M)
m={}
for f in glob.glob(SRC+'/**/*.tsx',recursive=True):
    if '.test.' in f: continue
    rel=os.path.relpath(f,SRC); t=open(f).read()
    for a,b in pat.findall(t):
        m.setdefault(a or b,[]).append(rel)
json.dump(m,open('names.json','w'),indent=0)
print(len(m),'names;', sum(1 for v in m.values() if len(v)>1),'ambiguous')
