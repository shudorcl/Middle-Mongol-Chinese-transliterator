"""Refresh the exact-headword index with Python 3. No dependencies."""
import csv, json, re, urllib.request, urllib.parse
from pathlib import Path
root=Path(__file__).resolve().parents[1]
sources=[
 ('zhongyuan-data','876fbd7ba2f4bd208c9b69f147f2d89b82a0f0cf','中原音韻.tsv','字',['韻母','聲調','寧繼福','楊耐思']),
 ('menggu-ziyun-data','9e4bc2d2f80e919929238a70c07f4dd730d86a6f','data.tsv','字頭',['韻部','聲調','unt擬音','八思巴字','unt轉寫'])]
src=(root/'app/transliteration-data.ts').read_text(encoding='utf8')
chars=set(re.findall(r'[\u3400-\u9fff]',src.split('export const SOURCE_NOTE')[0]+src.split('export const BARE_CELLS')[1]))
data={}
for i,(repo,rev,name,key,fields) in enumerate(sources):
    path=root/'work'/repo/rev
    path.mkdir(exist_ok=True,parents=True)
    for filename in (name,'LICENSE'):
        f=path/filename
        if not f.exists():
            url=f'https://raw.githubusercontent.com/nk2028/{repo}/{rev}/'+urllib.parse.quote(filename)
            f.write_bytes(urllib.request.urlopen(url,timeout=25).read())
    (root/'public'/(repo+'-LICENSE.txt')).write_bytes((path/'LICENSE').read_bytes())
    with (path/name).open(encoding='utf-8-sig') as f:
        for n,row in enumerate(csv.DictReader(f,delimiter='\t'),2):
            ch=row[key]
            if len(ch)==1 and re.fullmatch(r'[\u3400-\u9fff\U00020000-\U000323af]',ch):
                data.setdefault(ch,[[],[]])[i].append([str(n),*(row[k] for k in fields)])
        print(repo,n-1,sum(bool(v[i]) for v in data.values()))
print(len(chars),len(data),len(chars.intersection(data)))
(root/'app/yuan.json').write_text(json.dumps(data,ensure_ascii=False,sort_keys=True,separators=(',',':')),encoding='utf8')
