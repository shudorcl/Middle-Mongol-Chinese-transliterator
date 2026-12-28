"""Index whole-token line references without bundling the Street text."""
from pathlib import Path
from collections import defaultdict
import re,json,unicodedata
import pdfplumber
root=Path(__file__).resolve().parents[1]
src=(root/'app/history.ts').read_text(encoding='utf8')
keys=[(w,int(line)) for w,line in re.findall(r'^\s*\["([^"]+)","[^"]+",(\d+),',src,re.M)]
def norm(w):
    w=unicodedata.normalize('NFC',w).lower().replace('č','c').replace('6','ng')
    return re.sub(r"[_=+~:.,;!?{}«»()'\"\[\]0-9]","",w)
def lookup(w):
    return norm(w.replace('Ci6gis','Cinggis'))
target={norm(key):key for key,_ in keys}
refs=defaultdict(list)
seen=set()
lines={}
with pdfplumber.open(root/'work/street.pdf') as doc:
    for page,p in enumerate(doc.pages,1):
        for row in p.extract_text().splitlines():
            match=re.match(r'^([1-9XYZ][0-9]{3})\s+(.+)',row)
            if not match:continue
            code,body=match.groups()
            if code=='1010' or code in seen:continue
            seen.add(code)
            body=re.sub(r'(?<=[A-Za-züöš])\d{2,4}(?=\W|$)','',body)
            lines[code]=body
            for token in set(map(lookup,body.split())):
                if token in target:refs[target[token]].append([code,page])
        p.flush_cache()
for key,loc in keys:
    if norm(key) not in norm(lines.get(str(loc),'')):print('inspect',key,loc)
print(len(seen),len(refs),sum(map(len,refs.values())))
assert len(seen)>4000
(root/'app/street-lines.json').write_text(json.dumps(refs,ensure_ascii=False,separators=(',',':')),encoding='utf8')
