const phones:Record<string,string>={
  "aɪ":"AY","aʊ":"AW","eɪ":"EY","oʊ":"OW","ɔɪ":"OY","əʊ":"OW","tʃ":"CH","dʒ":"JH",
  a:"AA",ɑ:"AA",ɒ:"AO",æ:"AE",ʌ:"AH",ə:"AH",ɔ:"AO",ɛ:"EH",e:"EH",ɝ:"ER",ɚ:"ER",ɜ:"ER",
  ɪ:"IH",i:"IY",o:"OW",ʊ:"UH",u:"UW",b:"B",d:"D",ð:"DH",f:"F",g:"G",ɡ:"G",h:"HH",
  k:"K",l:"L",m:"M",n:"N",ŋ:"NG",p:"P",r:"R",ɹ:"R",s:"S",ʃ:"SH",t:"T",θ:"TH",v:"V",
  w:"W",j:"Y",z:"Z",ʒ:"ZH",
};

// Lossy IPA fallback. Preserve the original input for display and strict lookup.
const ipaFallback:Record<string,string>={
  y:'i',ɨ:'i',ʉ:'u',ʏ:'ɪ',ø:'e',ɘ:'ə',ɵ:'o',ɤ:'o',œ:'ɛ',ɞ:'ɔ',ɐ:'a',ɶ:'a',
  c:'k',ɟ:'ɡ',q:'k',ɢ:'ɡ',ɱ:'m',ʙ:'b',ʀ:'r',ⱱ:'v',ɽ:'r',β:'v',ʐ:'ʒ',ç:'ɕ',ʝ:'j',
  x:'h',ɣ:'ɡ',χ:'h',ʁ:'r',ħ:'h',ʕ:'h',ɬ:'l',ɮ:'l',ʋ:'v',ɻ:'r',ɰ:'w',ɭ:'l',ʎ:'l',ʟ:'l',ɫ:'l',
  ʍ:'w',ɥ:'j',ʜ:'h',ʢ:'h',ʡ:'h',ʑ:'ʒ',ɺ:'l',ɧ:'ʃ',ɓ:'b',ɗ:'d',ʄ:'ɡ',ɠ:'ɡ',ʛ:'ɡ',
}
function foldIPA(text:string){
  return text.replaceAll('ç','ɕ').normalize('NFD').replace(/[ɫ]/gu,'l')
    .replace(/([mnlr])̩/gu,'ə$1')
    .replace(/[̴̥̬̹̜̟̠̯̤̰̼̝̞̘̙̪̺̻̈̽̃̚ˠˤʼ]/gu,'')
    .replace(/[˥˦˧˨˩ꜜꜛ↗↘̋́̄̀̏̌̂᷄᷅᷈]/gu,'')
    .replace(/[ˑ̆]/gu,'').replace(/^ʔ(?=[aeiouɑɒæɛəʌɜɚɝɪʊɔ])/u,'h').replace(/[|‖‿ʔ]/gu,'.')
    .replace(/[͜͡]/gu,'').replace(/˞/gu,'r').replace(/ʷ/gu,'w').replace(/ʲ/gu,'j')
    .replace(/ⁿ/gu,'n').replace(/ˡ/gu,'l')
    .replace(/./gu,c=>ipaFallback[c]??c)
}
// A manual word overrides the dictionary only after all segments are understood.
export function readIpa(raw:string){
  const source=raw.trim().normalize().replace(/^\/(.*)\/$|^\[(.*)\]$/,"$1$2").replace(/[͜͡]/gu,"");
  const text=foldIPA(source).replace(/[ʰʱ]/gu,"");
  const note=source!==text ? "近似处理音标与附加符号 → "+text : "";
  const fallback:Record<string,string>={ɯ:"UW",ɾ:"R",ɴ:"NG",ɳ:"N",ɲ:"N",ʈ:"T",ɖ:"D",ʂ:"SH",ɕ:"SH",ɦ:"HH",ɸ:"F","tɕ":"CH","dʑ":"JH","dʒ":"JH"};
  const tokens:string[]=[];
  let approx=false;
  for(let i=0;i<text.length;){
    if(/[ˈˌ.ː\s]/u.test(text[i])){ i++;continue; }
    const pair=text.slice(i,i+2);
    const symbol=phones[pair]||fallback[pair]?pair:text[i];
    if(!phones[symbol]&&!fallback[symbol])return {error:"不支持的音标 "+symbol,arpabet:""};
    if(!phones[symbol])approx=true;
    tokens.push(phones[symbol]??fallback[symbol]);
    i+=symbol.length;
  }
  return {note:note||(approx?"按英语近音映射":"") ,error:tokens.length?"":"请输入一个词的 IPA",arpabet:tokens.join(" ")};
}
