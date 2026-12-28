const fs=require('node:fs')
const read=f=>fs.readFileSync(f,'utf8')
const fan=false
const groups={
 '元音':[...'iyɨʉɯuɪʏʊeøɘɵɤoəɛœɜɞʌɔæɐaɶɑɒ'],
 '肺气流辅音':[...'pbtdʈɖcɟkɡqɢʔmɱnɳɲŋɴʙrʀⱱɾɽɸβfvθðszʃʒʂʐçʝxɣχʁħʕhɦɬɮʋɹɻjɰlɭʎʟ'],
 '非肺气流':['ʘ','ǀ','ǃ','ǂ','ǁ','ɓ','ɗ','ʄ','ɠ','ʛ','pʼ','tʼ','kʼ','sʼ'],
 '其他符号':[...'ʍwɥʜʢʡɕʑɺɧ','k͡p','t͡s','t͜ʃ'],
 '附加符号':'n̥ d̥ s̬ tʰ ɔ̹ ɔ̜ u̟ e̠ ë e̽ n̩ e̯ ə˞ b̤ b̰ t̼ tʷ tʲ tˠ tˤ ɫ e̝ e̞ e̘ e̙ t̪ t̺ t̻ ẽ dⁿ dˡ d̚'.split(' '),
 '韵律声调':'ˈma ˌma maː maˑ mă ma.ma ma|ma ma‖ma ma‿ma ma̋ má mā mà mȁ mǎ mâ ma᷄ ma᷅ ma᷈ ma˥ ma˦ ma˧ ma˨ ma˩ ma˩˥ ma˥˩ ma˦˥ ma˩˨ ma˧˦˧ ꜜma ꜛma ↗ma ↘ma'.split(' '),
 '英语':'ænˈθrɒp.ɪk /ˈwɜːd/ [t͡ʃɒk] ˈbəʊt ˈbɒt.l̩ ˈbʌt.n̩ ˈbʌʔn̩ ˈkæɾi tɹæns.ˈfɔɹ.mɚ ˈɪŋ.ɡlɪʃ ˈlɪt.ɫ̩ ˈɹɪð.m̩'.split(' '),
 '其他语言':'bʱikʂu saṃskṛta ɕi tɕi ɸɯ ɾa ʁɔʒe ʃøn ty ŋa xɑn ɡʊə ʈʂʰa'.replace('saṃskṛta','sɐ̃skr̩tɐ').split(' ')
}
let test,dict
{
 const ts=require('typescript')
 function load(src){const target={};new Function('exports',ts.transpile(src,{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}))(target);return target}
 const data=load(read('app/transliteration-data.ts'))
 const {readIpa}=load(read('app/edited-ipa.ts'))
 const {convertScript}=load(read('app/mongolian.ts'))
 const page=read('app/page.tsx')
 const {arpabetSyllables}=load('const {INITIAL_GROUPS,RHYME_ROWS,SPECIAL_TRANSLATIONS,BARE_CELLS}='+JSON.stringify(data)+';\n'+page.slice(page.indexOf('const specialBySource'),page.indexOf('function englishWords'))+'\nexport {arpabetSyllables}')
 const route=read('app/api/pronounce/route.ts')
 const {arpabetToIpa}=load(route.slice(route.indexOf('const VOWELS'),route.indexOf('function pronunciationsFor'))+'\nexport {arpabetToIpa}')
 dict=Object.entries(require('cmu-pronouncing-dictionary').dictionary).map(([w,v])=>[w,arpabetToIpa(v.split('#')[0].trim()),v.split('#')[0].trim()])
 test=(ipa,original)=>{
  const {arpabet,error}=readIpa(ipa)
  if(error)return {error}
  const plan=n=>arpabetSyllables(arpabet,n)
  const units=plan(0),roman=units.map(x=>x.normalized).join(''),m=convertScript(roman)
  const complete=arr=>arr.length>0&&arr.every(u=>u.candidates.length)
  return {roman,han:complete(units)?units.map(u=>u.candidates[0]).join(''):'',strict:complete(plan(2)),vowels:complete(plan(1)),script:m.unknown.length?'':m.vertical,
   mismatch:!!original&&arpabet!==original.replace(/[012]/g,''),error:units.filter(u=>!u.candidates.length).map(u=>u.normalized).join(' ')}
 }
}
const report={}
function sweep(group,rows,detail){
 const stats=report[group]={total:rows.length,han:0,strict:0,script:0,both:0,...fan?{}:{vowels:0,mismatch:0}}
 const cases=[],issues={}
 for(const [word,ipa,orig] of rows){
  const r=test(ipa,orig)
  for(const key of ['han','strict','script','vowels','mismatch'])if(r[key])stats[key]++
  if(r.han&&r.script)stats.both++
  if(detail)cases.push({ipa,...r})
  else if(!r.han||!r.script||r.mismatch){
    const code=r.error||(!r.script?'script':'mismatch')
    const item=issues[code]??={count:0,examples:[]}
    item.count++
    if(item.examples.length<3)item.examples.push([word,ipa])
  }
 }
 console.log(group,JSON.stringify(stats))
 if(detail)stats.cases=cases
 else stats.issues=issues
}
for(const [name,items] of Object.entries(groups))sweep(name,items.map(s=>['',name.includes('辅音')||name==='非肺气流'||name==='其他符号'?s+'a':s]),true)
sweep('CMUdict',dict,false)
fs.writeFileSync('ipa-report.json',JSON.stringify(report,null,2)+'\n')


{
const fs=require('fs')
const r=require('./ipa-report.json')
const rows=['# IPA 覆盖测试 · '+(r.CMUdict.vowels?'蒙汉':'梵汉'),'','在项目根目录用 Node 24 运行 `node ipa-audit.cjs`。逐例输入、输出、缺字及词典失败分类见 [ipa-report.json](ipa-report.json)。','','| 测试组 | 总数 | 完整汉字 | 严格 | 字母文字 | 两项完整 |','|---|---:|---:|---:|---:|---:|']
for(const [k,g] of Object.entries(r))rows.push('| '+[k,g.total,g.han,g.strict,g.script,g.both].join(' | ')+' |')
rows.push('','## 统计口径','',
'以国际音标协会 [IPA 表](https://www.internationalphoneticassociation.org/content/ipa-chart) 为框架。单元音独测，辅音后接 a；附加符号、声调和组合音采用代表性载体。组合数量无上限，这里不声称穷举所有语音。英语及其他语言难例是人工压力测试，不代表语言分布。完整仅指有输出，不能据此判断音近、拼写正确或有文献依据。','',
r.CMUdict.vowels?'CMUdict 按安装包的所有条目计数，含变读。先由站内函数生成 IPA，再走手填读音解析。完整汉字要求默认方案每一格都有候选。严格指不补元音；补元音方案完整 '+r.CMUdict.vowels+' 条。老蒙文独立统计，要求没有未识别字符。去重音后 ARPAbet 往返不一致 '+r.CMUdict.mismatch+' 条。':'CMUdict 按 words.js 中的词与去重读音对计数，含变读。完整汉字要求首选覆盖全部输入音段，严格要求零近似成本。天城文按读音独立拟写。批量测试缓存距离、跳过首音距离为无穷大的候选。','',
'## 难例与缺口','')
for(const [k,g] of Object.entries(r)){
 if(!g.cases)continue
 rows.push('### '+k,'','| IPA | 汉字 | 转写 | 字母文字 |','|---|---|---|---|')
 for(const c of g.cases)rows.push('| '+[c.ipa,c.han,c.roman,c.script].map(x=>x?x.replaceAll('|','&#124;'):'—').join(' | ')+' |')
 rows.push('')
}
rows.push('## 词典问题分类（按次数取前 20 项）','')
for(const [k,v] of Object.entries(r.CMUdict.issues).sort((a,b)=>b[1].count-a[1].count).slice(0,20))rows.push('- '+k+'（'+v.count+'） '+v.examples.map(e=>e.join(' ')).join('、'))
fs.writeFileSync('IPA-AUDIT.md',rows.join('\n')+'\n')
}
