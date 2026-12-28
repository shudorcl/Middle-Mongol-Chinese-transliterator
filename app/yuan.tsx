import data from "./yuan.json";

const index: Record<string, string[][][]> = data;
const refs = [
  "https://github.com/nk2028/zhongyuan-data/blob/876fbd7ba2f4bd208c9b69f147f2d89b82a0f0cf/中原音韻.tsv",
  "https://github.com/nk2028/menggu-ziyun-data/blob/9e4bc2d2f80e919929238a70c07f4dd730d86a6f/data.tsv",
];

function readings(ch: string) {
  return (index[ch] ?? [[], []]).flatMap((entries, i) =>
    entries.map(([line, rhyme, tone, sound, other, latin]) => ({
      label: i ? "蒙古字韻" : "中原音韻",
      value: i
        ? [rhyme, tone, "unt 拟音 " + (sound || "—"), other, latin].join(" · ")
        : [rhyme, tone, "宁 " + (sound || "—"), "杨 " + (other || "—")].join(" · "),
      url: refs[i] + "#L" + line,
      line,
    })),
  );
}

export function yuanNotes(word: string) {
  return Array.from(new Set(word)).flatMap(ch =>
    readings(ch).map(r => ch+" · "+r.label+" · "+r.value+" · "+r.url));
}

export function YuanReadings({word}: {word: string}) {
  return <details className="yuan">
    <summary>元代汉语拟音 · {word}</summary>
    {Array.from(new Set(word)).map(ch => {
      const items = readings(ch);
      return <section key={ch}>
        <strong>{ch}</strong>
        {!items.length && <p>两表未命中同形字。</p>}
        {items.map(r => <p key={r.url}>
          <a href={r.url} target="_blank" rel="noreferrer">{r.label} {r.line} ↗</a>
          {" "}{r.value}
        </p>)}
      </section>;
    })}
    <p>宁指宁继福，杨指杨耐思。数字为数据行号。列出同形字各读，未判定具体音写用哪一读。</p>
  </details>;
}
