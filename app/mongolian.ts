// Conventional search spellings for this app. Not a reversible encoding.
export const scriptWords = [
  ["morin","ᠮᠣᠷᠢᠨ"],
  ["Činggis","ᠴᠢᠩᠭᠢᠰ","chinggis","cinggis","čiŋgis","ciŋgis"],
  ["qahan","ᠬᠠᠭ᠋ᠠᠨ","qaγan","qaɣan","qaghan","qağan"],
  ["mongγol","ᠮᠣᠩᠭᠣᠯ","mongol","monggol","moŋγol","moŋgol","mongɣol"],
  ["maral","ᠮᠠᠷᠠᠯ"],
];
const letters: Record<string,string> = {
  a:"ᠠ", e:"ᠡ", i:"ᠢ", o:"ᠣ", u:"ᠤ", ö:"ᠥ", ü:"ᠦ", ē:"ᠧ",
  n:"ᠨ", ŋ:"ᠩ", b:"ᠪ", p:"ᠫ", q:"ᠬ", g:"ᠭ", m:"ᠮ", l:"ᠯ",
  s:"ᠰ", š:"ᠱ", t:"ᠲ", d:"ᠳ", č:"ᠴ", ǰ:"ᠵ", y:"ᠶ", r:"ᠷ",
  w:"ᠸ", f:"ᠹ", k:"ᠺ", x:"ᠻ", c:"ᠼ", z:"ᠽ", h:"ᠾ",
  ž:"ᠿ", lh:"ᡀ", zh:"ᡁ", chi:"ᡂ",
};
const reverse = new Map(Object.entries(letters).map(([k,v])=>[v,k]));
const controls = /[\u180b-\u180f\u200c\u200d]/gu;
const latin = new Map<string,string>();
const traditional = new Map<string,string>();
for(const [key,form,...aliases] of scriptWords){
  for(const alias of [key,...aliases])latin.set(alias.toLowerCase(),form);
  traditional.set(form.replace(controls,""),key);
}

export function convertScript(input:string){
  const words = input.match(/[\p{L}\p{M}\u180e\u200c\u200d]+|[^\p{L}\p{M}\u180e\u200c\u200d]+/gu) ?? [];
  let roman="", vertical="", estimated=0, fromScript=false;
  const citations=new Set<string>();
  const unknown=new Set<string>();
  for(const text of words){
    if(!/\p{L}/u.test(text)){
      roman+=text.replaceAll("᠂",",").replaceAll("᠃",".").replaceAll("᠁","…");
      vertical+=text.replaceAll(",","᠂").replaceAll(".","᠃").replaceAll("…","᠁");
      continue;
    }
    if(/[\u1820-\u18af]/u.test(text)){
      fromScript=true;
      vertical+=text;
      const clean=text.replace(controls,"");
      const known=traditional.get(clean);
      if(known){
        roman+=known;
        citations.add(latin.get(known.toLowerCase())!);
      }else{
        estimated++;
        const front=/[ᠡᠥᠦ]/u.test(clean) && !/[ᠠᠣᠤ]/u.test(clean);
        for(const c of clean){
          if(!reverse.has(c)) unknown.add(c);
          roman+=c==="ᠬ" && front?"k":reverse.get(c)??c;
        }
      }
      continue;
    }
    const key=text.normalize("NFC").toLowerCase();
    const known=latin.get(key);
    if(known){
      roman+=traditional.get(known.replace(controls,""))!;
      vertical+=known;
      citations.add(known);
      continue;
    }
    roman+=text;
    estimated++;
    const normalized=key.replaceAll("oe","ö").replaceAll("ue","ü")
      .replaceAll("ch","č").replaceAll("sh","š").replaceAll("zh","ǰ")
      .replaceAll("ng","ŋ").replace(/[ɣγğ]/g,"g").replaceAll("j","ǰ")
      .replaceAll("ḳ","k");
    for(const c of normalized){
      if(!letters[c])unknown.add(c);
      vertical+=(c==="k" || c==="x")?"ᠬ":letters[c]??c;
    }
  }
  return {roman,vertical,estimated,fromScript,citations:[...citations],unknown:[...unknown]};
}
