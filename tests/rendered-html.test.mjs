import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

async function requestWorker(path = "/", init = {}) {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request(`http://localhost${path}`, init),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

test("server-renders the transliteration workbench", async () => {
  const response = await requestWorker("/", { headers: { accept: "text/html" } });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<title>中古蒙漢音譯器<\/title>/);
  assert.match(html, /中古蒙漢音譯器/);
  assert.match(html, /学术转写/);
  assert.match(html, /罗马音近似/);
  assert.match(html, /英文近似/);
  assert.match(html, /秣驎/);
  assert.match(html, /秘史对读/);
  assert.match(html, /不峏罕/);
  assert.match(html, /部分特殊譯字!B6/);
  assert.match(html, /复制含出处/);
  assert.match(html, /元代汉语拟音/);
  assert.match(html, /mwɔ/);
  assert.match(html, /ꡙꡞꡋ/);
  assert.match(html, /29<\/span>/);
  assert.doesNotMatch(html, /codex-preview|SkeletonPreview|react-loading-skeleton/);
});

test("looks up a real English pronunciation and returns IPA", async () => {
  const response = await requestWorker("/api/pronounce", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ words: ["Alexander", "not-a-cmudict-word", "constructor"] }),
  });
  assert.equal(response.status, 200);

  const data = await response.json();
  assert.equal(
    data.entries.alexander.pronunciations[0].arpabet,
    "AE2 L AH0 G Z AE1 N D ER0",
  );
  assert.equal(data.entries.alexander.pronunciations[0].ipa, "ˌæ.ləɡ.ˈzæn.dɚ");
  assert.deepEqual(data.entries["not-a-cmudict-word"].pronunciations, []);
  assert.equal(data.entries.constructor.pronunciations[0].arpabet, "K AH0 N S T R AH1 K T ER0");
  assert.equal(data.source, "CMU Pronouncing Dictionary");
});

test("ships the complete reference data and removes the starter preview", async () => {
  const [data, previewFiles, packageJson] = await Promise.all([
    readFile(new URL("../app/transliteration-data.ts", import.meta.url), "utf8"),
    readdir(new URL("../app/_sites-preview/", import.meta.url)),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
  ]);

  assert.deepEqual(previewFiles, []);
  const rhymeBlock = data.split("const RAW_RHYME_ROWS")[1].split("export const RHYME_ROWS")[0];
  const specialBlock = data.split("export const SPECIAL_TRANSLATIONS")[1];
  assert.equal((rhymeBlock.match(/{ label: "/g) ?? []).length, 23);
  assert.equal((specialBlock.match(/{ source: "/g) ?? []).length, 29);
  assert.match(data, /ongging čingseng/);
  assert.match(data, /a 列與 qa、xa、γa 有時互相通用/);
  assert.doesNotMatch(packageJson, /react-loading-skeleton/);
});

test("historical records have unique lookup keys and traceable references", async () => {
  const {historyRows,historyIndex}=await import("../app/history.ts");
  const refs=JSON.parse(await readFile(new URL("../app/street-lines.json",import.meta.url),"utf8"));
  assert.equal(historyRows.length,56);
  assert.equal(historyIndex.get("burqan").han,"不峏罕");
  assert.equal(historyIndex.get("müren").line,1014);
  assert.ok(refs.Burqan.some(([line,page])=>line==="1036" && page===2));
  for (const r of historyRows) {
    for (const k of r.keys) assert.equal(historyIndex.get(k),r);
    assert.ok(r.page.includes("#page="));
  }
});

test("traditional Mongolian preserves variant selectors and distinguishes fallback", async () => {
  const {convertScript,scriptWords}=await import("../app/mongolian.ts");
  for(const [key,form] of scriptWords){
    assert.equal(convertScript(key).vertical,form);
    assert.equal(convertScript(form).roman,key);
  }
  const sample="ᠴᠢᠩᠭᠢᠰ ᠬᠠᠭ᠋ᠠᠨ";
  assert.equal(convertScript("Chinggis qahan").vertical,sample);
  assert.equal(convertScript(sample).vertical,sample);
  assert.equal(convertScript(sample).roman,"Činggis qahan");
  assert.equal(convertScript("ᠬᠠᠭᠠᠨ").roman,"qahan");
  assert.equal(convertScript("Burqan").estimated,1);
  assert.equal(convertScript("Burqan").vertical,"ᠪᠤᠷᠬᠠᠨ");
  assert.deepEqual(convertScript("山").unknown,["山"]);
  assert.equal(convertScript("morin, maral.").vertical,"ᠮᠣᠷᠢᠨ᠂ ᠮᠠᠷᠠᠯ᠃");
});

test("edited IPA preserves affricates, stress-independent vowels and rhotic endings", async () => {
  const {readIpa}=await import("../app/edited-ipa.ts");
  assert.equal(readIpa("/tɹæns.ˈfɔɹ.mɚ/").arpabet,"T R AE N S F AO R M ER");
  assert.equal(readIpa("d͡ʒeɪmz").arpabet,"JH EY M Z");
  assert.equal(readIpa("ˈɹiːd").arpabet,"R IY D");
  assert.equal(readIpa("[t͡ʃɒk]").arpabet,"CH AO K");
  assert.equal(readIpa("ˈbɒt.l̩").arpabet,"B AO T AH L");
  assert.equal(readIpa("ˈbʌʔn̩").arpabet,"B AH AH N");
  assert.equal(readIpa("t.ʃ").arpabet,"T SH");
  assert.ok(readIpa("mǎ").note);
  assert.ok(readIpa("???").error);
  assert.ok(readIpa("").error);
});

test("Yuan reverse lookup retains source rows and separates the kau gap", async () => {
  const index=JSON.parse(await readFile(new URL("../app/yuan.json",import.meta.url),"utf8"));
  assert.ok(Object.keys(index).length>8800);
  assert.ok(index["交"][0].some(([line,,,sound])=>line==="3540"&&sound==="kau"));
  assert.ok(index["高"][1].some(row=>row[3]==="kaw"));
});
