# 中古蒙汉对音转译程序

基于网上看到的《中古蒙漢對音表試行版（3-18v）》纯 Vibe 开发，仅供娱乐。

## 本地启动

需要 Node.js 22.13.0 或更高版本。

```bash
npm install
npm run dev
```

启动后访问终端显示的本地地址，通常为 <http://localhost:3000>。

## Cloudflare 托管

本地使用 Cloudflare Workers 运行时预览：

```bash
npm run cf:preview
```

首次从本机部署时，先登录 Cloudflare，再执行部署：

```bash
npx wrangler login
npm run cf:deploy
```

也可以在 Cloudflare Workers 中连接 GitHub 仓库并启用自动部署：

- Production branch：`cf`
- Build command：`npm run build`
- Deploy command：`npx wrangler deploy`

应用使用 Workers 免费计划即可运行，不需要 D1、R2 或 Cloudflare Images。

## 拟译与查证

- 整词特例优先。一般学术转写按未覆盖片段、独立辅音和分段代价排序，展示最多五个不同字串。撇号可以明确指定边界，如 `ban'a`。同格字按原表顺序列出，顺序不表示历史使用频率。
- 原表第 3 行韵母栏为空。程序将其中九个非空字格作为独立辅音候选。英语与罗马音近似模式可比较独立辅音与补 a 两种处理。缺字显示 □，不借用其他时代的拟音补齐。
- 「复制含出处」保留输入、所选字形、工作表和单元格。英文另附所选 CMUdict 读音。坐标指向试行表，算法组合的全词不代表史料有该词。

## 元代韵书与平行材料

运行 `python scripts/yuan.py` 可按固定版本重建 app/yuan.json。原始表缓存在 work 下，网页索引含 8,878 个单汉字字头，按 Unicode 字形精确匹配，不合并异体。两表的音标体系不同，声调与韵部单列。点击拟音旁的链接可回到对应数据行。

| 资料 | 记录数 | 命中试行表用字 | 用途 |
|---|---:|---:|---|
| [中原音韻](https://github.com/nk2028/zhongyuan-data) · CC0 | 5,877 | 333 | 宁继福、杨耐思两套拟音 |
| [蒙古字韻](https://github.com/nk2028/menggu-ziyun-data) · MIT | 9,446 | 356 | 八思巴字、unt 转写及拟音 |

388 个不同用字中，322 个两书均见，45 个仅一书见，21 个未匹配。未命中可能与异体、底本和数据整理方式相关。两书记录汉语，不能直接当作中古蒙古语音值。另可参照[中研院《中原音韻》凡例](https://xiaoxue.iis.sinica.edu.tw/zhongyuan/Example/Example)，该站与本地数据行号不同。

### 需要分层核对的《秘史》材料

- [卷一汉译](https://zh.wikisource.org/zh-hant/元朝秘史/卷01)中「上不兒罕山上去」可与表中 burqan「不峏罕」并列考察。前者是译文中的地名形式，不能据此把两个字形全局互换。卷一还可用「斡難河」定位相关段落。
- [Monumenta Altaica 版本目录](https://altaica.c4.starlingdb.org/monuments/e_secret_history_texts.html)列出多种版本。[Street 第 24 版说明](https://altaica.c4.starlingdb.org/monuments/e_street.html)可供核对转写约定。另有 [Mongolian Corpus](https://mongoliancorpus.org/text/SH) 可作检索入口。网站只收录整理的词条与行号索引，不分发这些全文。
- 对齐时分别记录版本、节号、音写正文、旁译、总译、转写及简化规则，保留小字与附标。校勘前不从译文中的人名地名统计单字对音频率。

## 秘史对读

当前 56 条词例来自[识典古籍《元朝秘史》卷一](https://www.shidianguji.com/zh/book/CADAL11202976/chapter/1ljzaw96wtgdl)的电子录文，与 [John C. Street 第 24 版](https://altaica.c4.starlingdb.org/SECRET/lib/Street_Text%20of%20the%20Secret%20History%20of%20the%20Mongols.%20Version%2024_2013.pdf)第 1 至 10 节交叉定位。节号、行号属于 Street 版。个别音写含节选的词干或后缀，字形以电子录文为准，未经原刻逐字复校。第 5 节互动摘读省略若干词，标题、释义与检索转写由项目整理。

- 输入 Burqan 或 Börte čino，点击「优先使用原书音写与整词特例」切换查例和试拼。英文模式仍使用 CMUdict。词例命中仅对该词生效，多个词组合不保证原书连用。
- app/history.ts 保存例词和校读位置。检索用 ng 代替 Street PDF 的 6，以 č 兼记 c，省略部分形态分界符。中文音写与总译分开处理，尤其是「不峏罕」与「不兒罕」。
- 在 work/street.pdf 放入 Street 第 24 版，使用安装有 pdfplumber 的 Python 运行 `python scripts/street.py` 重建 app/street-lines.json。索引扫描了 4,676 个可识别的行号，以独立词形计，同一行重复只算一次。55 个检索词形命中 2,015 组词与行号。词形变化、连字符和脚注可能影响命中。行号用于定位，不能当作 2,015 条汉字对音或据以计算译字概率。
- 浏览器校验覆盖 320、390、768、1024 及 1440 像素宽度。运行 `npm test` 复核首页、词典、原表和历史记录索引。

## 传统蒙古文（老蒙文）

在「学术转写」输入 morin、Činggis qahan，或直接粘贴 Unicode 蒙古文。可单独复制蒙文与拉丁转写、切换输入方向，并联动蒙汉对音。使用本地 [Noto Sans Mongolian](https://github.com/google/fonts/tree/main/ofl/notosansmongolian)，许可见 public/fonts/OFL.txt。

app/mongolian.ts 收录五个词形，界面提供 Wiktionary 词条链接。应用转写是检索键，qahan 等沿用本项目习惯。其余词按字母近似转换；不进行完整正字法分析、语素切分、西里尔文转换或汉语意译。蒙古文原文保留选形符，转写查找会忽略选形与连接控制符。因一字多种转写，来回转换不保证恢复原始编码。

## 外语拟写

「罗马音近似」和「英文近似」都可以生成老蒙文。先估读或选择美音，再按当前音段生成汉字与蒙文。换字不改变读音，改选另一种切分或补音方案会重新拟写。拟写不表示原书已有对应的蒙文拼写。

- 近似拟译优先使用独立辅音，必要时补 a 或拆分没有对应汉字的音节。
- 严格对音仍先做外语到蒙语的音素映射。之后只查原格，不自动补音、拆分。老蒙文可表达的音，汉字表仍可能缺字。
- 补元音模式为独立辅音补 a。例：Transformer 可由 tlanspolme 改成 talansapolame。
- 罗马音估读可手改，手改后按学术转写查格。「还原」恢复自动估读。英文可逐词选择读音或手填宽式英语 IPA。非英语音标可能不支持。

### IPA 检查

运行 `node ipa-audit.cjs` 生成 IPA-AUDIT.md 和 ipa-report.json。自然拟译和补韵展开在 au、oi 缺格时尝试拆韵，严格对音仍显示缺格。手填 IPA 会提示有损近似，如成音节 n 展开为 ə+n，声调不参与选字。严格限制适用于音系映射后的查表阶段。搭嘴音仍不支持。完整率只表示有输出。

### 选字范围

默认古音增强。以音节的转写为目标，反查宁继福、杨耐思与 unt 的拟音，合并部分主元音与韵尾记号，不分声调。原表字中拟音键吻合者提前，缺格时先尝试元代推拟，再拆韵。自由拟音将推拟字提前。原表限定与严格对音禁用反查，已开启的整词记录仍优先。每段至多列 8 个推拟字，按来源及行号排序，星号及出处区分原格与推拟。仅代表该字存在相近读音，不保证是该语境的正确读法。ipa-audit.cjs 测试原表基线。
