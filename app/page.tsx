"use client";

import { readIpa } from "./edited-ipa";
import { ScriptPanel } from "./script-panel";
import { convertScript } from "./mongolian";
import { LineIndex } from "./line-index";
import { chineseUrl, historyIndex, historyRows, streetUrl } from "./history";
import { YuanReadings, yuanNotes, yuanMatches } from "./yuan";
import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Check,
  Clipboard,
  ListTree,
  RotateCcw,
  Search,
  TriangleAlert,
} from "lucide-react";
import {
  BARE_CELLS,
  INITIAL_GROUPS,
  RHYME_ROWS,
  SOURCE_NOTE,
  SPECIAL_TRANSLATIONS,
} from "./transliteration-data";

type Mode = "roman" | "romanApprox" | "english";
type Tab = "history" | "transliterate" | "table" | "special";

type Pronunciation = {
  arpabet: string;
  ipa: string;
};

type PronunciationEntry = {
  word: string;
  pronunciations: Pronunciation[];
};

type PronunciationEntries = Record<string, PronunciationEntry>;

type OutputUnit = {
  id: string;
  source: string;
  normalized: string;
  initial: string;
  rhyme: string;
  candidates: string[];
  status: "mapped" | "missing" | "special";
  note?: string;
  ref?: string;
  witness?: boolean;
  inferred?: Record<string,string>;
};

type DraftUnit = Omit<OutputUnit, "id">;
type ResultPart =
  | { type: "unit"; unit: OutputUnit }
  | { type: "literal"; value: string };

const specialBySource = new Map(
  SPECIAL_TRANSLATIONS.map((item) => [normalizeKey(item.source), item]),
);

const syllableDefinitions = RHYME_ROWS.flatMap((row) =>
  INITIAL_GROUPS.flatMap((initial) =>
    initial.aliases.flatMap((alias) =>
      row.variants.map((variant) => ({
        text: `${alias}${variant}`,
        initial,
        rhyme: row,
      })),
    ),
  ),
).sort((a, b) => b.text.length - a.text.length);

const rhymeByVariant = new Map(
  RHYME_ROWS.flatMap((row) => row.variants.map((variant) => [variant, row])),
);

function normalizeKey(value: string) {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[’ʼ]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeRoman(value: string) {
  return normalizeKey(value)
    .replace(/sh/g, "š")
    .replace(/ch/g, "č")
    .replace(/zh/g, "ǰ")
    .replace(/j/g, "ǰ")
    .replace(/oe/g, "ö")
    .replace(/ue/g, "ü")
    .replace(/ḳ/g, "k");
}

function cellCandidates(value: string) {
  return Array.from(new Set(Array.from(value)));
}

function unitFromDefinition(
  source: string,
  definition: (typeof syllableDefinitions)[number],
  note?: string,
): DraftUnit {
  const cell = definition.rhyme.cells[definition.initial.key];
  const candidates = cellCandidates(cell);
  return {
    source,
    ref: "中古蒙漢對音表!" + String.fromCharCode(66 + INITIAL_GROUPS.indexOf(definition.initial)) + (RHYME_ROWS.indexOf(definition.rhyme) + 4),
    normalized: definition.text,
    initial: definition.initial.label,
    rhyme: definition.rhyme.label,
    candidates,
    status: candidates.length ? "mapped" : "missing",
    note,
  };
}

function unknownUnit(source: string): DraftUnit {
  return {
    source,
    normalized: source,
    initial: "—",
    rhyme: "—",
    candidates: [],
    status: "missing",
  };
}

function mergeUnknownUnits(units: DraftUnit[]) {
  return units.reduce<DraftUnit[]>((merged, unit) => {
    const previous = merged.at(-1);
    if (
      previous?.status === "missing" &&
      unit.status === "missing" &&
      previous.initial === "—" &&
      unit.initial === "—"
    ) {
      previous.source += unit.source;
      previous.normalized += unit.normalized;
    } else {
      merged.push({ ...unit });
    }
    return merged;
  }, []);
}

function bare(source: string): DraftUnit | undefined {
  const i = INITIAL_GROUPS.findIndex(g => g.aliases.some(a => a === source));
  const group = INITIAL_GROUPS[i];
  const value = group && BARE_CELLS[group.key];
  if (!value) return;
  return { source, normalized: source, initial: group.label, rhyme: "∅",
    ref: "中古蒙漢對音表!" + String.fromCharCode(66+i) + "3",
    candidates: [value], status: "mapped", note: "独立辅音 · 原表韵母栏空白" };
}

function parseRomanSegment(segment: string, rank: number,infer=false) {
  const text = normalizeRoman(segment);
  type Path = { cost: number; units: DraftUnit[] };
  const dp: Path[][] = Array.from({length: text.length + 1}, () => []);
  dp[text.length].push({cost:0, units:[]});
  for (let i=text.length-1;i>=0;i--) {
    const extend = (unit: DraftUnit, cost: number) => {
      for (const tail of dp[i+unit.source.length]) {
        dp[i].push({ cost: cost+tail.cost, units:[unit,...tail.units] });
      }
    };
    for (const def of syllableDefinitions) {
      if (!text.startsWith(def.text,i)) continue;
      const unit = unitFromDefinition(def.text,def);
      // Prefer ba-na over ban-a when either boundary covers the full word.
      const next = text[i+def.text.length] ?? "";
      const stranded = /[nm]$/.test(def.text) && /^[aeiouöüē]$/.test(next);
      extend(unit, unit.candidates.length ? (stranded ? 2 : 1) : infer&&yuanMatches(def.text).length ? 1.8 : 1000);
    }
    // A documented CV should not compete with an artificial C + V split.
    const consonant = bare(text[i]);
    const splitsOnset = consonant && syllableDefinitions.some(d =>
      d.initial.aliases.some(a => a === text[i]) && text.startsWith(d.text,i) && d.rhyme.cells[d.initial.key]);
    extend(consonant ?? unknownUnit(text[i]),consonant ? (splitsOnset ? 10 : 4) : 1001);
    dp[i].sort((a,b)=>a.cost-b.cost);
    dp[i]=dp[i].slice(0,4);
  }
  const best = dp[0][0];
  const selected = dp[0][rank];
  return mergeUnknownUnits(selected && selected.cost <= best.cost+4 ? selected.units : best.units);
}

type PhoneticDraft = { onset: string; rhyme: string; inserted?: boolean };

function mapRomanApproxVowels(group: string) {
  if (/oi|oy/.test(group)) return "oi";
  if (/ou|ow|au|aw/.test(group)) return "au";
  if (/ai|ay|ei|ey|igh/.test(group)) return "ai";
  if (/ee|ea|ie/.test(group)) return "i";
  if (/oo|ew/.test(group)) return "u";
  const first = group[0];
  return first === "y" ? "i" : first;
}

function normalizeRomanApproxLetters(word: string) {
  return word
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase()
    .replace(/tch/g, "č")
    .replace(/sch|sh/g, "š")
    .replace(/ch/g, "č")
    .replace(/zh/g, "ǰ")
    .replace(/ph/g, "p")
    .replace(/th/g, "t")
    .replace(/ck/g, "k")
    .replace(/qu/g, "k")
    .replace(/ng/g, "ŋ")
    .replace(/c(?=[eiy])/g, "s")
    .replace(/c/g, "k")
    .replace(/j/g, "ǰ")
    .replace(/x/g, "ks")
    .replace(/z/g, "s")
    .replace(/v/g, "b")
    .replace(/f/g, "p")
    .replace(/w/g, "u")
    .replace(/r/g, "l")
    .replace(/h/g, "x")
    .replace(/[^a-zčǰšŋ]/g, "");
}

function approximateOnset(consonant: string) {
  return consonant === "ŋ" ? "g" : consonant;
}

function attachCoda(draft: PhoneticDraft | undefined, consonant: string) {
  if (!draft || !["n", "m", "ŋ"].includes(consonant)) return false;
  const coda = consonant === "ŋ" ? "ng" : consonant;
  const combined = `${draft.rhyme}${coda}`;
  const row = rhymeByVariant.get(combined);
  const group = INITIAL_GROUPS.find(g => g.aliases.some(a => a === draft.onset));
  if (!row || !group || !row.cells[group.key]) return false;
  draft.rhyme = combined;
  return true;
}

function romanApproxSyllables(word: string, rank: number, infer=false) {
  const normalized = normalizeRomanApproxLetters(word);
  const drafts: PhoneticDraft[] = [];
  if ((!normalized && word) || /[^\p{Script=Latin}\p{M}’ʼ']/u.test(word)) return [unknownUnit(word)];
  const nuclei = Array.from(normalized.matchAll(/[aeiouy]+/g));

  const emitEpenthetic = (consonant: string) => {
    drafts.push({ onset: approximateOnset(consonant), rhyme: "a", inserted: true });
  };

  if (!nuclei.length) {
    Array.from(normalized).forEach(emitEpenthetic);
  } else {
    let cursor = 0;
    nuclei.forEach((match, nucleusIndex) => {
      const start = match.index ?? cursor;
      let cluster = Array.from(normalized.slice(cursor, start));

      if (nucleusIndex > 0 && cluster.length > 1 && attachCoda(drafts.at(-1), cluster[0])) {
        cluster = cluster.slice(1);
      }

      const onset = cluster.at(-1) ?? "";
      cluster.slice(0, -1).forEach(emitEpenthetic);
      drafts.push({ onset: approximateOnset(onset), rhyme: mapRomanApproxVowels(match[0]) });
      cursor = start + match[0].length;
    });

    let trailing = Array.from(normalized.slice(cursor));
    const finalCoda = trailing.at(-1);
    if (finalCoda && ["n", "m", "ŋ"].includes(finalCoda)) {
      trailing = trailing.slice(0, -1);
      trailing.forEach(emitEpenthetic);
      if (!attachCoda(drafts.at(-1), finalCoda)) emitEpenthetic(finalCoda);
    } else {
      trailing.forEach(emitEpenthetic);
    }
  }

  return drafts.flatMap(draft => estimatedUnits(draft, "罗马音估读", rank,infer));
}

const ARPA_VOWEL_TO_RHYME: Record<string, string> = {
  AA: "a",
  AE: "a",
  AH: "a",
  AO: "o",
  AW: "au",
  AY: "ai",
  EH: "e",
  ER: "e",
  EY: "ei",
  IH: "i",
  IY: "i",
  OW: "o",
  OY: "oi",
  UH: "u",
  UW: "u",
};

const ARPA_CONSONANT_TO_TARGET: Record<string, string> = {
  B: "b",
  CH: "č",
  D: "d",
  DH: "d",
  F: "p",
  G: "g",
  HH: "x",
  JH: "ǰ",
  K: "k",
  L: "l",
  M: "m",
  N: "n",
  NG: "ŋ",
  P: "p",
  R: "l",
  S: "s",
  SH: "š",
  T: "t",
  TH: "t",
  V: "b",
  W: "y",
  Y: "y",
  Z: "s",
  ZH: "ǰ",
};

function arpaBase(token: string) {
  return token.replace(/[012]/g, "");
}

function resolvePhoneticDraft(draft: PhoneticDraft, note: string, rank: number) {
  if (draft.inserted && draft.rhyme === "a" && rank !== 1) {
    const single=bare(draft.onset);
    if(single) return {...single,note: note+" · 独立辅音"};
  }
  if (draft.inserted && rank===2) return {...unknownUnit(draft.onset),note:note+" · 严格模式不补元音"};
  if(draft.inserted) note += " · 补 a";
  const definition = syllableDefinitions.find(
    (item) =>
      item.text === `${draft.onset}${draft.rhyme}` &&
      item.rhyme.variants.includes(draft.rhyme),
  );
  if (!definition) return {...unknownUnit(`${draft.onset}${draft.rhyme}`),note:note+" · 无对应格"};
  return unitFromDefinition(definition.text, definition, note);
}

function estimatedUnits(draft: PhoneticDraft, note: string, rank: number, infer=false): DraftUnit[] {
  const direct = resolvePhoneticDraft(draft, note, rank);
  if (rank===2 || direct.candidates.length || draft.inserted) return [direct];
  if(infer && yuanMatches(direct.normalized).length)return [direct];
  if (draft.rhyme==="au" || draft.rhyme==="oi") {
    const splitNote=note+" · 缺格拆韵 "+draft.rhyme+" → "+draft.rhyme.split("").join(" + ");
    const parts=[
      ...estimatedUnits({...draft,rhyme:draft.rhyme[0]},splitNote,rank),
      resolvePhoneticDraft({onset:"",rhyme:draft.rhyme[1]},splitNote,rank)
    ];
    if(parts.every(u=>u.candidates.length))return parts;
  }
  if (!draft.onset) return [direct];
  const consonant = resolvePhoneticDraft({ onset: draft.onset, rhyme:"a", inserted:true },note,rank);
  const vowel = resolvePhoneticDraft({ onset:"", rhyme:draft.rhyme },note+" · 空格拆分",rank);
  return consonant.candidates.length && vowel.candidates.length ? [consonant,vowel] : [direct];
}

function arpabetSyllables(pronunciation: string, rank: number, note = "CMUdict 发音映射", infer=false) {
  const phonemes = pronunciation.split(/\s+/).filter(Boolean);
  const vowelIndexes = phonemes
    .map((token, index) => (ARPA_VOWEL_TO_RHYME[arpaBase(token)] ? index : -1))
    .filter((index) => index >= 0);
  const drafts: PhoneticDraft[] = [];

  const emitEpenthetic = (consonant: string) => {
    const onset = consonant === "ŋ" ? "g" : consonant;
    drafts.push({ onset, rhyme: "a", inserted: true });
  };

  if (!vowelIndexes.length) {
    phonemes
      .map((token) => ARPA_CONSONANT_TO_TARGET[arpaBase(token)])
      .filter(Boolean)
      .forEach(emitEpenthetic);
  } else {
    let cursor = 0;
    vowelIndexes.forEach((vowelIndex, nucleusIndex) => {
      let cluster = phonemes
        .slice(cursor, vowelIndex)
        .map((token) => ARPA_CONSONANT_TO_TARGET[arpaBase(token)])
        .filter(Boolean);

      if (nucleusIndex > 0 && cluster.length > 1 && attachCoda(drafts.at(-1), cluster[0])) {
        cluster = cluster.slice(1);
      }

      const onset = cluster.at(-1) ?? "";
      cluster.slice(0, -1).forEach(emitEpenthetic);
      drafts.push({
        onset: onset === "ŋ" ? "g" : onset,
        rhyme: ARPA_VOWEL_TO_RHYME[arpaBase(phonemes[vowelIndex])],
      });
      cursor = vowelIndex + 1;
    });

    let trailing = phonemes
      .slice(cursor)
      .map((token) => ARPA_CONSONANT_TO_TARGET[arpaBase(token)])
      .filter(Boolean);
    const finalCoda = trailing.at(-1);
    if (finalCoda && ["n", "m", "ŋ"].includes(finalCoda)) {
      trailing = trailing.slice(0, -1);
      trailing.forEach(emitEpenthetic);
      if (!attachCoda(drafts.at(-1), finalCoda)) emitEpenthetic(finalCoda);
    } else {
      trailing.forEach(emitEpenthetic);
    }
  }

  return drafts.flatMap(draft => estimatedUnits(draft, note, rank,infer));
}

function englishWords(input: string) {
  return Array.from(
    new Set(
      (input.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g) ?? [])
        .map((word) => word.toLocaleLowerCase())
        .filter(Boolean),
    ),
  );
}

function specialUnit(source: string): DraftUnit | null {
  const record = historyIndex.get(normalizeKey(source));
  if (record) {
    const other = specialBySource.get(normalizeKey(source));
    return { source, normalized: record.key, initial:"音写", rhyme:"词例", witness:true,
      candidates:[record.han], status:"special", note:record.meaning+" · 卷一音写",
      ref:record.citation+(other ? " · 部分特殊譯字!B"+(SPECIAL_TRANSLATIONS.indexOf(other)+2) : "") };
  }
  const special = specialBySource.get(normalizeKey(source));
  if (!special) return null;
  return {
    source,
    ref: "部分特殊譯字!B" + (SPECIAL_TRANSLATIONS.indexOf(special) + 2),
    normalized: special.source,
    initial: "特例",
    rhyme: "整词",
    candidates: [...special.options],
    status: "special",
    note: "特殊译字",
  };
}

function parseWord(word: string, mode: Mode, rank: number, useRecords: boolean,infer=false) {
  const special = useRecords ? specialUnit(word) : null;
  if (special) return [special];
  if (mode === "romanApprox") return romanApproxSyllables(word,rank,infer);
  return word
    .split(/['’ʼ]+/)
    .filter(Boolean)
    .flatMap(segment => parseRomanSegment(segment,rank,infer));
}

function parseInput(
  input: string,
  mode: Mode,
  entries: PronunciationEntries,
  pronunciationChoices: Record<string, number>,
  lookupStatus: "idle" | "loading" | "ready" | "error",
  rank = 0,
  useRecords = true,
  overrides:Record<string,string> = {},
  scope="table",
) {
  const infer=scope!=="table";
  const exactSpecial = !useRecords || mode === "english" ? null : specialUnit(input.trim());
  let sequence = 0;
  if (exactSpecial) {
    const unit = { ...exactSpecial, id: `unit-${sequence}` };
    return { parts: [{ type: "unit", unit } satisfies ResultPart], units: [unit] };
  }

  const chunks = input.match(/[\p{L}\p{M}'’ʼ]+|[^\p{L}\p{M}'’ʼ]+/gu) ?? [];
  const parts: ResultPart[] = [];
  const units: OutputUnit[] = [];

  for (let position=0;position<chunks.length;position++) {
    let chunk=chunks[position];
    if (useRecords && mode!=="english" && chunks[position+1]==="-" &&
        historyIndex.has(normalizeKey(chunk+"-"+chunks[position+2]))) {
      chunk += "-"+chunks[position+2];
      position += 2;
    }
    if (/^[\p{L}\p{M}'’ʼ]+$/u.test(chunk) || historyIndex.has(normalizeKey(chunk))) {
      const key = normalizeKey(chunk);
      const pronunciation = entries[key]?.pronunciations[pronunciationChoices[key] ?? 0];
      const manual = Object.hasOwn(overrides,key) ? readIpa(overrides[key]) : null;
      const drafts = mode === "english"
        ? manual
          ? manual.error ? [{...unknownUnit(chunk),note:manual.error}] : arpabetSyllables(manual.arpabet,rank,"手填 IPA",infer)
          : pronunciation
          ? arpabetSyllables(pronunciation.arpabet,rank,"CMUdict 发音映射",infer)
          : [{
              ...unknownUnit(chunk),
              note: lookupStatus === "loading"
                ? "查询发音中"
                : lookupStatus === "error"
                  ? "词典连接失败"
                  : "CMUdict 未收录",
            }]
        : parseWord(chunk, mode,rank,useRecords,infer);
      for (const draft of drafts) {
        const unit:OutputUnit = { ...draft, id: `unit-${sequence++}` };
        if(infer && draft.status!=="special" && (draft.ref||draft.note?.includes("无对应格"))){
          const hits=yuanMatches(draft.normalized)
          const extra=hits.filter(h=>!draft.candidates.includes(h.han)).slice(0,8)
          const fromTable=draft.candidates.slice().sort((a,b)=>Number(hits.some(h=>h.han===b))-Number(hits.some(h=>h.han===a)))
          unit.inferred=Object.fromEntries(extra.map(h=>[h.han,h.reason]))
          const added=extra.map(h=>h.han)
          unit.candidates=scope==="free"?[...added,...fromTable]:[...fromTable,...added]
          if(unit.candidates.length)unit.status="mapped"
        }
        units.push(unit);
        parts.push({ type: "unit", unit });
      }
    } else {
      parts.push({ type: "literal", value: chunk });
    }
  }

  return { parts, units };
}

const EXAMPLES: { label: string; value: string; mode: Mode }[] = [
  { label: "老蒙文", value: "ᠴᠢᠩᠭᠢᠰ ᠬᠠᠭ᠋ᠠᠨ", mode: "roman" },
  { label: "morin", value: "morin", mode: "roman" },
  { label: "Burqan", value: "Burqan", mode: "roman" },
  { label: "Kublai", value: "Kublai", mode: "romanApprox" },
  { label: "Transformer", value: "Transformer", mode: "english" },
  { label: "Alexander", value: "Alexander", mode: "english" },
];

export default function Home() {
  const [input, setInput] = useState("morin");
  const [mode, setMode] = useState<Mode>("roman");
  const [activeTab, setActiveTab] = useState<Tab>("transliterate");
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState(false);
  const [indexQuery, setIndexQuery] = useState("");
  const [pronunciationEntries, setPronunciationEntries] = useState<PronunciationEntries>({});
  const [pronunciationChoices, setPronunciationChoices] = useState<Record<string, number>>({});
  const [lookupStatus, setLookupStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");

  const script = useMemo(()=>convertScript(input),[input]);
  const phoneticInput = mode==="roman" && (script.fromScript || script.citations.length) ? script.roman : input;
  const lookupWords = useMemo(() => englishWords(input), [input]);
  const lookupWordKey = lookupWords.join("\u0000");
  const [useRecords,setUseRecords] = useState(true);
  const [focusWord,setFocusWord] = useState("burqan");
  const focusRecord = historyIndex.get(focusWord)!;
  const [historyQuery,setHistoryQuery] = useState("");
  const [range,setRange]=useState("enhanced")
  const [strategy,setStrategy]=useState("approx");
  const [overrides,setOverrides]=useState<Record<string,string>>({});
  const [customRoman,setCustomRoman]=useState<string|null>(null);
  const [selectedRank, setRank] = useState(0);
  const editingRoman=mode==="romanApprox" && customRoman!==null;
  const scope=mode!=="roman"&&!editingRoman&&strategy==="strict"?"table":range
  const plans = useMemo(
    () => Array.from({length:mode==="roman"||editingRoman?4:strategy==="approx"?2:1},(_,rank)=>
      parseInput(editingRoman?customRoman:phoneticInput,editingRoman?"roman":mode,
        pronunciationEntries,pronunciationChoices,lookupStatus,
        mode==="roman"||editingRoman?rank:strategy==="strict"?2:strategy==="vowels"?1:rank,mode==="roman"&&useRecords,overrides,scope)),
    [phoneticInput,mode,pronunciationEntries,pronunciationChoices,lookupStatus,useRecords,strategy,editingRoman,customRoman,overrides,scope],
  );
  const parsed = plans[selectedRank] ?? plans[0];
  const prepared = parsed.parts.map(p=>p.type==="literal"?p.value:p.unit.normalized).join("");
  const missingReading=parsed.units.some(u=>u.status==="missing" && !u.ref &&
    !u.note?.includes("严格模式") && !u.note?.includes("无对应格"));
  const scriptInput=mode==="roman"?input:missingReading||!parsed.units.length?"":prepared;
  const projected=mode==="roman"?script:convertScript(scriptInput);
  const added=parsed.units.filter(u=>u.note?.includes("补 a")).length;
  const proposals = useMemo(()=>{
    const list: {text:string;rank:number;pick:Record<string,string>;label:string}[]=[];
    function offer(rank:number,pick:Record<string,string>,label:string){
      const plan=plans[rank];
      if(!plan.units.length || plan.units.some(u=>!u.candidates.length))return;
      const text=plan.parts.map(p=>p.type==="literal"?p.value:pick[p.unit.id]??p.unit.candidates[0]).join("");
      if(!list.some(x=>x.text===text))list.push({text,rank,pick,label:plan.units.some(u=>u.inferred?.[pick[u.id]??u.candidates[0]])?"古音推拟":label});
    }
    plans.forEach((_,i)=>offer(i,{},i?(mode==="roman"||editingRoman?"另一切分":"补元音"):"首选"));
    for(let j=1;j<=5 && list.length<5;j++){
      for(const u of plans[0].units){
        if(u.candidates[j])offer(0,{[u.id]:u.candidates[j]},"换字");
        if(list.length>=5)break;
      }
    }
    return list;
  },[plans,mode,editingRoman]);
  const output = useMemo(
    () =>
      parsed.parts
        .map((part) =>
          part.type === "literal"
            ? part.value
            : choices[part.unit.id] ?? part.unit.candidates[0] ?? "□",
        )
        .join(""),
    [choices, parsed.parts],
  );

  const witnessed = parsed.units.filter(u=>u.witness).length;
  const inferredCount=parsed.units.filter(u=>u.inferred?.[choices[u.id]??u.candidates[0]]).length
  const mappedCount = parsed.units.filter((unit) => unit.candidates.length).length;
  const missingCount = parsed.units.length - mappedCount;
  const coverage = parsed.units.length ? Math.round(((mappedCount-inferredCount) / parsed.units.length) * 100) : 0;

  useEffect(() => {
    setRank(0);
    setChoices({});
    setCopied(false);
  }, [input, mode, pronunciationChoices, pronunciationEntries,useRecords,overrides,customRoman,strategy,scope]);

  useEffect(()=>{
    setOverrides({});
    setCustomRoman(null);
  },[input,mode]);

  useEffect(() => {
    setPronunciationChoices({});
    if (mode !== "english") {
      setLookupStatus("idle");
      return;
    }
    if (!lookupWords.length) {
      setPronunciationEntries({});
      setLookupStatus("ready");
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLookupStatus("loading");
      try {
        const response = await fetch("/api/pronounce", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ words: lookupWords }),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Pronunciation lookup failed");
        const data = await response.json() as { entries: PronunciationEntries };
        setPronunciationEntries(data.entries);
        setLookupStatus("ready");
      } catch (error) {
        if ((error as Error).name !== "AbortError") setLookupStatus("error");
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [lookupWordKey, mode]);

  const filteredRows = RHYME_ROWS.filter((row) => {
    const query = indexQuery.trim().toLocaleLowerCase();
    if (!query) return true;
    return (
      row.label.toLocaleLowerCase().includes(query) ||
      syllableDefinitions.some(d=>d.rhyme===row && d.text===normalizeRoman(query)) ||
      Object.values(row.cells).some((cell) => cell.includes(indexQuery.trim()))
    );
  });

  function entriesForCopy(word: string) {
    if(Object.hasOwn(overrides,word)) return word+" · 手填 IPA "+overrides[word];
    const p = pronunciationEntries[word]?.pronunciations[pronunciationChoices[word] ?? 0];
    return p ? word+" /"+p.ipa+"/ · CMUdict" : word+" · 词典未收录";
  }

  async function copyOutput(withEvidence=false) {
    if (!output.trim()) return;
    const source=parsed.units.map(u=>[u.normalized,choices[u.id]??u.candidates[0]??"□",u.note,u.inferred?.[choices[u.id]??u.candidates[0]]?"古音推拟 · "+u.inferred[choices[u.id]??u.candidates[0]]:u.ref??"无对应格"].filter(Boolean).join(" · "));
    const report=[input+" → "+output,...(scriptInput?[projected.vertical+" · "+projected.roman+(mode!=="roman"?"（拟写）":script.unknown.length?"（部分未转换）":script.estimated?"（含规则转写）":"")]:[]),...(mode==="english"?lookupWords.map(w=>entriesForCopy(w)):[]),...(parsed.units.some(u=>!u.inferred?.[choices[u.id]??u.candidates[0]]&&(!u.witness||u.ref?.includes("部分特殊")))?["《中古蒙漢對音表試行版（3-18v）》"]:[]),...source,...(parsed.units.some(u=>u.witness)?[chineseUrl,streetUrl]:[]),...yuanNotes(output.replace(/[^\u3400-\u9fff]/g,""))].join("\n");
    try { await navigator.clipboard.writeText(withEvidence?report:output); }
    catch { window.prompt("请复制",withEvidence?report:output); return; }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  function useScript(value:string){
    setMode("roman");
    setInput(value);
  }

  function loadExample(example: (typeof EXAMPLES)[number]) {
    setUseRecords(true);
    setCustomRoman(null);
    setOverrides({});
    setInput(example.value);
    setMode(example.mode);
    setActiveTab("transliterate");
    window.scrollTo({top:0});
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <div className="seal" aria-hidden="true">譯</div>
          <div>
            <h1>中古蒙漢音譯器</h1><p>MIDDLE MONGOL · CHINESE</p>
          </div>
        </div>

        <nav className="tabs" aria-label="主要视图" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "transliterate"}
            className={activeTab === "transliterate" ? "active" : ""}
            onClick={() => setActiveTab("transliterate")}
          >
            <ListTree size={16} />音译
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "table"}
            className={activeTab === "table" ? "active" : ""}
            onClick={() => setActiveTab("table")}
          >
            <BookOpen size={16} />对音表
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "special"}
            className={activeTab === "special" ? "active" : ""}
            onClick={() => setActiveTab("special")}
          >
            特殊译字 <span>{SPECIAL_TRANSLATIONS.length}</span>
          </button>
          <button type="button" role="tab" aria-selected={activeTab==="history"}
            className={activeTab==="history"?"active":""} onClick={()=>setActiveTab("history")}>
            秘史对读 <span>{historyRows.length}</span>
          </button>
        </nav>
      </header>

      {activeTab === "transliterate" && (
        <>
        <section className="workbench" aria-label="音译工作区">
          <div className="input-pane">
            <div className="pane-heading">
              <div>
                <span className="section-number">01　INPUT</span>
                <h2>原文</h2>
              </div>
              <div className="segmented" aria-label="输入模式">
                <button
                  type="button"
                  className={mode === "roman" ? "selected" : ""}
                  aria-pressed={mode === "roman"}
                  onClick={() => setMode("roman")}
                >
                  学术转写
                </button>
                <button
                  type="button"
                  className={mode === "romanApprox" ? "selected" : ""}
                  aria-pressed={mode === "romanApprox"}
                  onClick={() => setMode("romanApprox")}
                >
                  罗马音近似
                </button>
                <button
                  type="button"
                  className={mode === "english" ? "selected" : ""}
                  aria-pressed={mode === "english"}
                  onClick={() => setMode("english")}
                >
                  英文近似
                </button>
              </div>
            </div>

            <div className="textarea-wrap">
              <textarea
                value={input}
                className={mode==="roman"&&script.fromScript&&!/[a-z]/i.test(input)?"script-input":""}
                lang={mode==="roman"&&script.fromScript?"mn-Mong":undefined}
                onChange={(event) => {
                  const next=event.target.value.slice(0,240);
                  if (/[\u1820-\u18af]/u.test(next)) setMode("roman");
                  setInput(next);
                }}
                placeholder={
                  mode === "roman"
                    ? "输入学术转写或粘贴老蒙文"
                    : mode === "romanApprox"
                      ? "Kublai"
                      : "Alexander"
                }
                spellCheck={false}
                aria-label="待音译文本"
              />
              <span className="character-count">{input.length}/240</span>
            </div>

            <div className="sample-row" aria-label="示例">
              {EXAMPLES.map((example) => (
                <button key={example.label} type="button" onClick={() => loadExample(example)}>
                  {example.label}
                </button>
              ))}
              <button
                type="button"
                className="icon-button clear-button"
                title="清空"
                aria-label="清空输入"
                onClick={() => setInput("")}
              >
                <RotateCcw size={16} />
              </button>
            </div>

            {mode==="roman" ? (
              <label className="attest-toggle"><input type="checkbox" checked={useRecords}
                onChange={e=>setUseRecords(e.target.checked)} />优先使用原书音写与整词特例</label>
            ) : (
              <div className="reading-settings">
                <label>对音方式
                  <select disabled={editingRoman} value={strategy} onChange={e=>setStrategy(e.target.value)}>
                    <option value="approx">自然拟译</option>
                    <option value="strict">严格对音</option>
                    <option value="vowels">补韵展开</option>
                  </select>
                </label>
                <small>{editingRoman?"已手动指定转写，按学术转写查表。":strategy==="strict"?"按映射后的音节查表，不补音，缺字显示 □。":strategy==="vowels"?"给独立辅音补 a，便于逐节读出。":"优先独立辅音，缺字时尝试拆韵或补 a。"}</small>
              </div>
            )}
            <div className="reading-settings">
              <label>选字范围<select value={scope} disabled={mode!=="roman"&&!editingRoman&&strategy==="strict"} onChange={e=>setRange(e.target.value)}>
                <option value="table">原表限定</option><option value="enhanced">古音增强</option><option value="free">自由拟音</option>
              </select></label>
              <small>{scope==="table"?"只用原表和已启用的整词特例。":(scope==="free"?"优先尝试表外字，不筛字义。":"优先表内字，缺格时反查元代拟音。")+"带 * 的字为推拟，未见于该格。"}</small>
            </div>
            {mode==="romanApprox" && <div className="edit-sound">
              <label>估读<input aria-label="编辑罗马音估读" maxLength={240}
                value={customRoman??(missingReading?"":prepared)}
                placeholder="可改成蒙语拉丁转写" onChange={e=>setCustomRoman(e.target.value)} /></label>
              {editingRoman && <button onClick={()=>setCustomRoman(null)}>还原</button>}
            </div>}
            {mode==="english" && lookupWords.map(word=>{
              const options=pronunciationEntries[word]?.pronunciations??[];
              const index=pronunciationChoices[word]??0;
              const manual=Object.hasOwn(overrides,word);
              const edited=manual?readIpa(overrides[word]):null;
              const error=edited?.error;
              return <div className="edit-sound" key={word}>
                <label><span>{word} · IPA</span>
                  <input maxLength={96} aria-label={word+" 的 IPA"} spellCheck={false}
                    value={manual?overrides[word]:options[index]?.ipa??""}
                    placeholder={lookupStatus==="loading"?"查询中…":lookupStatus==="error"?"查询失败，请手填 IPA":"未收录，请手填 IPA"}
                    onChange={e=>setOverrides({...overrides,[word]:e.target.value})}/>
                </label>
                {manual ? <button onClick={()=>setOverrides(current=>{
                  const next={...current};delete next[word];return next;
                })}>还原</button> : options.length>1 &&
                  <select aria-label={word+" 的英语读音"} value={index}
                    onChange={e=>setPronunciationChoices({...pronunciationChoices,[word]:Number(e.target.value)})}>
                    {options.map((p,i)=><option key={p.arpabet} value={i}>/{p.ipa}/</option>)}
                  </select>}
                {error?<small role="alert">{error}</small>:edited?.note&&<small>{edited.note}</small>}
              </div>
            })}
            {mode!=="roman"&&parsed.units.length>0&&!missingReading&&
              <div className="sound-path">{parsed.units.map(u=>u.normalized).join(" · ")}</div>}
            {mode==="roman"||scriptInput.trim()?<ScriptPanel value={scriptInput} onSwitch={useScript}
              approximate={mode!=="roman"} notes={added?"按当前音段拟写 · 补入 "+added+" 个 a":""}/>
              : input.trim() && <p className="empty-script">请补全读音以生成老蒙文。</p>}
          </div>

          <div className="output-pane">
            <div className="pane-heading output-heading">
              <div>
                <span className="section-number">02　RESULT</span>
                <h2>译名</h2>
              </div>
              <button
                type="button"
                className="icon-command"
                onClick={()=>copyOutput()}
                disabled={!input.trim()}
              >
                {copied ? <Check size={17} /> : <Clipboard size={17} />}
                {copied ? "已复制" : "复制"}
              </button>
            </div>

            <div className="result-display" aria-live="polite">
              <div className="landscape" aria-hidden="true" />
              <div className={"inscription"+(output.length>5?" long":"")}>
                <small>{inferredCount?"含古音推拟":witnessed>0 && witnessed===parsed.units.length?"秘史音写":parsed.units.length===1 && parsed.units[0].status==="special"?"试行表特例":"现代拟译"}</small>
                <span>{output || "—"}</span>
                <i>{parsed.units.map(u=>u.normalized).join(" · ")}</i>
              </div>
            </div>

            <div className="result-stats">
              <span>{witnessed===parsed.units.length && witnessed ? "音写对照" : parsed.units.every(u=>u.status==="special") && parsed.units.length ? "整词特例" : "拟译"} · {parsed.units.length} 段</span>
              <button className="cite-button" disabled={!parsed.units.length} onClick={()=>copyOutput(true)}>复制含出处</button>
              <span>{witnessed ? witnessed+" 段有秘史对照" : coverage+"% 表内覆盖"}</span>
              {inferredCount>0&&<span>{inferredCount} 段推拟</span>}
              {missingCount > 0 && <span className="missing-stat">{missingCount} 待处理</span>}
            </div>

            {proposals.length>1 && <div className="name-options" aria-label="整词候选">
              {proposals.map(p=><button key={p.text} aria-pressed={output===p.text}
                onClick={()=>{setRank(p.rank);setChoices(p.pick);setCopied(false);}}>
                {p.text}<small>{p.label}</small>
              </button>)}
            </div>}
            {missingCount > 0 && (
              <div className="warning-line" role="status">
                <TriangleAlert size={17} />
                <span>方框表示该音节在试行表中没有对应项。</span>
              </div>
            )}

            <div className="unit-list">
              {parsed.units.map((unit, index) => (
                <article className={`unit-card ${unit.status}`} key={unit.id}>
                  <div className="unit-index">{String(index + 1).padStart(2, "0")}</div>
                  <div className="unit-main">
                    <div className="unit-meta">
                      <strong>{unit.normalized}</strong>
                      <span>{unit.note ?? (unit.status==="missing"?"未匹配":"表内对音")}</span>
                    </div>
                    {unit.inferred?.[choices[unit.id]??unit.candidates[0]]?<div className="cell-ref">古音推拟 · {unit.inferred[choices[unit.id]??unit.candidates[0]]}</div>:unit.ref && <div className="cell-ref">{unit.ref} {unit.status!=="special" && "· "+unit.initial+" + "+unit.rhyme}</div>}
                    {unit.witness && <div className="witness-links">
                      <a href={chineseUrl} target="_blank" rel="noreferrer">中文音写 ↗</a>
                      <a href={historyIndex.get(normalizeKey(unit.source))?.page} target="_blank" rel="noreferrer">转写本 ↗</a>
                    </div>}
                    {unit.candidates.length ? (
                      <div className="candidate-grid" aria-label={`${unit.normalized} 的译字候选`}>
                        {unit.candidates.map((candidate) => {
                          const selected = (choices[unit.id] ?? unit.candidates[0]) === candidate;
                          return (
                            <button
                              type="button"
                              key={candidate}
                              className={selected ? "selected" : ""}
                              aria-pressed={selected}
                              onClick={() =>
                                setChoices((current) => ({ ...current, [unit.id]: candidate }))
                              }
                            >
                              {candidate}{unit.inferred?.[candidate]?"*":""}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="empty-candidate">无表内用字</div>
                    )}
                    {unit.witness && <LineIndex word={unit.source} key={unit.source} />}
                    {unit.candidates.length > 0 && <YuanReadings word={choices[unit.id] ?? unit.candidates[0]} />}
                  </div>
                </article>
              ))}
              {!parsed.units.length && <div className="empty-state">等待输入</div>}
            </div>
          </div>
        </section>
        <section className="folio">
          <div className="folio-title"><h2>秘史拾读</h2><button onClick={()=>setActiveTab("history")}>浏览全部 {historyRows.length} 条　→</button></div>
          <div className="folio-links">{["börte","čino","onan","müren","burqan"].map(key=>{
            const row=historyIndex.get(key)!;
            return <button key={key} onClick={()=>loadExample({label:key,value:row.key,mode:"roman"})}>
              <b>{row.han}</b><em>{row.key}</em><small>{row.meaning}</small>
            </button>
          })}</div>
        </section>
        </>
      )}

      {activeTab==="history" && <section className="reference-view">
        <div className="reference-heading"><div><span className="section-number">卷一　§ 1–10</span>
          <h2>元朝秘史 · 音写对读</h2><p>检索词形经过整理，节号和行号依 Street 第 24 版。点击词条可试译。</p></div>
          <label className="search-box"><Search size={17}/><input value={historyQuery} onChange={e=>setHistoryQuery(e.target.value)} placeholder="转写、音写、释义或行号"/></label>
        </div>
        <section className="passage">
          <div>
            <small>卷一　·　第五节　/　1036</small>
            <h3>山上远望</h3>
            <p>选取这一行中的词，查看音写和转写。中间省去了两人同行的叙述。</p>
            <div className="passage-words">
              {["niken","üdür","duwa","soqor","dobun","mergen","…","burqan"].map(k=>{
                const r=historyIndex.get(k);
                return r ? <button key={k} onClick={()=>setFocusWord(k)} aria-pressed={k===focusWord}>
                  <b>{k==="mergen"?"𥱡兒干":r.han}</b><em>{r.key}</em>
                </button> : <span key={k}>…</span>
              })}
            </div>
          </div>
          <aside>
            <small>{focusRecord.key}　·　{focusRecord.meaning}</small>
            <h3>{focusRecord.han}</h3>
            <p>{focusWord==="mergen"?"本段作「𥱡兒干」，词条取另一处的「篾兒干」。":"本段见 §5 第 1036 行。词条另列所据行号。"}</p>
            <button onClick={()=>loadExample({value:focusRecord.key,label:focusRecord.key,mode:"roman"})}>在工作区对照　→</button>
          </aside>
        </section>
        <div className="history-note">同一座山在音写中作「不峏罕」，在汉译中作「不兒罕」。这里采用音写层，未逐字核原刻。　
          <a target="_blank" rel="noreferrer" href={chineseUrl}>识典古籍 ↗</a>　<a target="_blank" rel="noreferrer" href={streetUrl}>Street v24 ↗</a>
        </div>
        <div className="history-list">{historyRows.filter(r=>[...r.keys,r.han,r.meaning,String(r.line)].some(x=>x.includes(normalizeKey(historyQuery)))).map(r=>
          <button key={r.key} onClick={()=>loadExample({label:r.key,value:r.key,mode:"roman"})}>
            <strong>{r.key}</strong><b>{r.han}</b><span>{r.meaning}</span><small>§{r.section} · {r.line}　↗</small>
          </button>)}</div>
      </section>}

      {activeTab === "table" && (
        <section className="reference-view" aria-labelledby="table-title">
          <div className="reference-heading">
            <div>
              <span className="section-number">INDEX</span>
              <h2 id="table-title">中古蒙漢對音表</h2>
              <p>{RHYME_ROWS.length} 组韵母 · {INITIAL_GROUPS.length} 组声母</p>
            </div>
            <label className="search-box">
              <Search size={17} />
              <input
                value={indexQuery}
                onChange={(event) => setIndexQuery(event.target.value)}
                placeholder="检索罗马字或汉字"
              />
            </label>
          </div>

          <div className="table-scroll">
            <table className="mapping-table">
              <thead>
                <tr>
                  <th>韵母</th>
                  {INITIAL_GROUPS.map((initial) => <th key={initial.key}>{initial.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {(!indexQuery.trim() || Object.values(BARE_CELLS).includes(indexQuery.trim()) ||
                  INITIAL_GROUPS.some(g=>g.aliases.some(a=>a===normalizeRoman(indexQuery)))) &&
                  <tr><th>独立辅音</th>{INITIAL_GROUPS.map(g=><td key={g.key}>{BARE_CELLS[g.key] || "—"}</td>)}</tr>}
                {filteredRows.map((row) => (
                  <tr key={row.label}>
                    <th>{row.label}</th>
                    {INITIAL_GROUPS.map((initial) => (
                      <td key={initial.key}>{row.cells[initial.key] || <span>—</span>}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="source-note"><TriangleAlert size={16} />{SOURCE_NOTE}</div>
        </section>
      )}

      {activeTab === "special" && (
        <section className="reference-view" aria-labelledby="special-title">
          <div className="reference-heading">
            <div>
              <span className="section-number">EXCEPTIONS</span>
              <h2 id="special-title">部分特殊译字</h2>
              <p>整词匹配优先于常规音节切分</p>
            </div>
          </div>
          <div className="special-grid">
            {SPECIAL_TRANSLATIONS.map((item, index) => (
              <button
                type="button"
                className="special-row"
                key={item.source}
                onClick={() => loadExample({ label: item.source, value: item.source, mode: "roman" })}
              >
                <span>{String(index + 1).padStart(2, "0")}</span>
                <code>{item.source}</code>
                <strong>{item.options.join(" / ")}</strong>
              </button>
            ))}
          </div>
        </section>
      )}

      <footer>
        <span>数据源：中古蒙漢對音表試行版（3-18v）</span>
        <span>拟音数据 nk2028 · <a href="/zhongyuan-data-LICENSE.txt">中原音韻</a> / <a href="/menggu-ziyun-data-LICENSE.txt">蒙古字韻</a></span>
        <a href="/fonts/OFL.txt">Noto Sans Mongolian · OFL</a>
        <span>英文单词经本站词典接口查询</span>
      </footer>
    </main>
  );
}
