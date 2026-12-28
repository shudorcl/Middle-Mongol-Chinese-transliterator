const phones:Record<string,string>={
  "aɪ":"AY","aʊ":"AW","eɪ":"EY","oʊ":"OW","ɔɪ":"OY","əʊ":"OW","tʃ":"CH","dʒ":"JH",
  a:"AA",ɑ:"AA",ɒ:"AO",æ:"AE",ʌ:"AH",ə:"AH",ɔ:"AO",ɛ:"EH",e:"EH",ɝ:"ER",ɚ:"ER",ɜ:"ER",
  ɪ:"IH",i:"IY",o:"OW",ʊ:"UH",u:"UW",b:"B",d:"D",ð:"DH",f:"F",g:"G",ɡ:"G",h:"HH",
  k:"K",l:"L",m:"M",n:"N",ŋ:"NG",p:"P",r:"R",ɹ:"R",s:"S",ʃ:"SH",t:"T",θ:"TH",v:"V",
  w:"W",j:"Y",z:"Z",ʒ:"ZH",
};

// A manual word overrides the dictionary only after all segments are understood.
export function readIpa(raw:string){
  const text=raw.trim().normalize().replace(/^\/(.*)\/$/,"$1").replace(/[͜͡]/gu,"");
  const tokens:string[]=[];
  for(let i=0;i<text.length;){
    if(/[ˈˌ.ː\s]/u.test(text[i])){ i++;continue; }
    const pair=text.slice(i,i+2);
    const symbol=phones[pair]?pair:text[i];
    if(!phones[symbol])return {error:"不支持的音标 "+symbol,arpabet:""};
    tokens.push(phones[symbol]);
    i+=symbol.length;
  }
  return {error:tokens.length?"":"请输入一个词的 IPA",arpabet:tokens.join(" ")};
}
