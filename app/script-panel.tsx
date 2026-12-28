import {useState} from "react";
import {convertScript} from "./mongolian";

export function ScriptPanel({value,onSwitch,approximate=false,notes=""}:{value:string;onSwitch:(v:string)=>void;approximate?:boolean;notes?:string}){
  const result=convertScript(value);
  const [copied,setCopied]=useState("");
  async function copy(text:string){
    try { await navigator.clipboard.writeText(text); setCopied(text); }
    catch { window.prompt("请复制",text); }
  }
  return <section className="script-panel">
    <div className="vertical-scroll" lang="mn-Mong" tabIndex={0} aria-label="传统蒙古文竖排">
      <div className="mongol-line">{result.vertical||"—"}</div>
    </div>
    <div className="script-info">
      <h3>传统蒙古文{approximate?" · 拟写":""}</h3>
      <div className="reading">{result.roman||"输入拉丁转写或老蒙文"}</div>
      {result.unknown.length>0 ? <p role="status">以下字符未转换，保留原样：{result.unknown.join(" ")}</p>
        : approximate ? <p>{notes||"按当前音段拟写，不代表词典拼写"}</p>
        : result.estimated>0 ? <p>含规则转写 · 词尾、异形与拼写需核对</p>
        : result.citations.length>0 ? <p>已收录词形 · 采用本站检索转写</p> : null}
      <div className="script-actions">
        <button disabled={!value.trim()} onClick={()=>copy(result.vertical)}>{copied===result.vertical&&copied?"已复制":"复制蒙文"}</button>
        <button disabled={!value.trim()} onClick={()=>copy(result.roman)}>{copied===result.roman&&copied?"已复制":"复制转写"}</button>
        <button disabled={!value.trim()||result.unknown.length>0} onClick={()=>onSwitch(result.fromScript?result.roman:result.vertical)}>{result.fromScript?"用转写输入":"用蒙文输入"} ⇄</button>
      </div>
      {!approximate && result.citations.length>0 && <details>
        <summary>词形参考</summary>
        {result.citations.map(form=><a key={form} href={"https://en.wiktionary.org/wiki/"+encodeURIComponent(form)} target="_blank" rel="noreferrer">{convertScript(form).roman} ↗　</a>)}
      </details>}
    </div>
  </section>
}
