import { useState } from "react";
import { historyIndex, streetUrl } from "./history";
import lines from "./street-lines.json";

const index: Record<string,(string | number)[][]> = lines;

export function LineIndex({word}: {word: string}) {
  const [limit, setLimit] = useState(10);
  const term = historyIndex.get(word.normalize("NFKC").trim().toLowerCase());
  if (!term) return null;
  const results = (index[term.key] ?? []).filter(([line])=>line !== String(term.line));
  if (!results.length) return null;
  return <details className="line-index">
    <summary>全本转写 · 另有 {results.length} 处行号</summary>
    <p>按独立词形自动检索。点行号打开所在页，其他行的汉字音写尚未逐条核对。</p>
    <div>{results.slice(0,limit).map(([line,page])=>
      <a key={line} href={streetUrl+"#page="+page} target="_blank" rel="noreferrer">{line} ↗</a>)}</div>
    {results.length>limit && <button onClick={()=>setLimit(n=>n+30)}>再看 30 条</button>}
  </details>;
}
