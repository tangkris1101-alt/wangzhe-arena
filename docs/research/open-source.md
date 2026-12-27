# 开源项目与素材许可清单

> **项目**：王者峡谷 · 重燃（Honor Arena: Reforged）  
> **文档版本**：v1.1（2026-12-27；研究阶段快照 + v1.1.0 图标/头像补记）  
> **范围**：本项目实际使用的开源依赖、可参考的 MOBA/游戏开源项目、可用的 CC0/开放素材来源、许可兼容性与合规建议。  
> **核验方式**：`package.json`、`node_modules/*/package.json`、GitHub API `license` 字段、各站点许可页（检索于 2026-12-26；许可计划更新于 2026-12-27）。  
> **重要说明**：本文不是法律意见；正式发行前请由法务/合规人员复核。许可以各项目 `LICENSE` 原文为准。

---

> **v1.1.0 补记（2026-12-27，晚于本研究的早期核对）**
>
> - `LICENSE`（MIT）与 `THIRD_PARTY_NOTICES.md` 已落地；运行时依赖仍仅 `three`（MIT）。
> - 界面新增 **115 个 Game Icons**（CC BY 3.0；8 位作者，Zeromancer 部分 CC0），逐项署名见 [icon-credits.md](../icon-credits.md)；来源清单在 `scripts/game-icons/`。
> - 10 张英雄头像由本项目 3D 模型渲染为本地 WebP（`src/assets/heroes/`），不是第三方人物素材；3D 模型/地形/特效/音频仍为原创程序化生成。
> - 下文 §0、§1、§4.1、§7.2 中“尚未落地/无第三方素材/无署名义务”等表述保留了研究阶段上下文，**当前状态以本补记与 `THIRD_PARTY_NOTICES.md` 为准**。

## 0. 摘要

- 本项目 `package.json` 声明 **MIT** 许可。**根目录将新增 `LICENSE`（MIT）与 `THIRD_PARTY_NOTICES.md`**（计划于发布前落地；截至 2026-12-27 尚未在当前工作区看到这两个文件，详见 1.3 节）。
- **运行时依赖只有 1 个**：`three`（Three.js）0.188.0，MIT；**无其他运行时依赖**。
- **开发依赖**：Vite（MIT）、Vitest（MIT）、Playwright（Apache-2.0）、TypeScript（Apache-2.0）、ESLint（MIT）、typescript-eslint（MIT）、@types/*（MIT）、globals（MIT）、@eslint/js（MIT）等；版本以 `package.json`/`package-lock.json` 为准。
- **美术/音频（v1.1.0 现状）**：3D 模型/地形/特效、音效/音乐、`public/favicon.svg` 与品牌印章为原创程序化生成（[terrain.ts](../../src/game/render/models/terrain.ts)、[audio.ts](../../src/game/audio.ts) 等）；**UI 图标为 115 个 Game Icons（CC BY 3.0，8 位作者）**，英雄头像由本项目 3D 模型渲染。因此存在 CC BY 3.0 署名义务，已通过 [icon-credits.md](../icon-credits.md)、`THIRD_PARTY_NOTICES.md` 与游戏内“素材与致谢”履行。
- **可参考的开源 MOBA 项目**：Claude of Legends（MIT）、Voidfall（MIT）、NexusEngine（MIT）、NKGMobaBasedOnET（MIT 代码）、3DMoba（Apache-2.0）等；**AGPL**（MFTR、LeagueSandbox）与**无许可**（Rift Clash）项目仅可阅读参考，不可复制代码/素材。
- **素材许可要点**：Kenney/Poly Haven/ambientCG 为 CC0；OpenGameArt/Freesound 逐项许可；**Quaternius 自 2026-08-28 起改为 QAL v1.0，不再是 CC0**；Google Fonts 的 Noto Sans SC 为 OFL 1.1。
- **最大风险**：① 英雄名/技能名/地图名涉及《王者荣耀》知识产权；② 参考项目中的 AGPL/无许可代码不可复用；③ 新增 UI 图标/头像时必须保留 Game Icons 署名、许可链接与来源记录；④ 不得把官方立绘/技能图标替换进来。

---

## 1. 本项目许可现状

### 1.1 现状检查

| 项目 | 现状 | 证据 | 建议 |
|---|---|---|---|
| 项目许可声明 | `package.json` 中 `"license": "MIT"`；根目录将新增 `LICENSE`（MIT） | [package.json](../../package.json)；项目负责人确认（2026-12-27） | 确认新增的 `LICENSE` 与 `package.json` 声明一致（版权人/年份） |
| LICENSE 文件 | **待落地（计划新增）**；截至 2026-12-27 尚未在当前工作区看到 | 根目录列表；项目负责人确认（2026-12-27） | 发布前确认 `LICENSE`（MIT 全文）已提交 |
| 第三方声明 | **待落地（计划新增）** `THIRD_PARTY_NOTICES.md`；运行时仅 `three.js`（MIT），开发依赖见第 2 节 | 根目录列表；项目负责人确认（2026-12-27） | 发布前确认内容含 Three.js 版权/许可、Playwright/TypeScript 的 LICENSE/NOTICE 等 |
| 素材清单 | **未发现** `ASSETS.md`/`CREDITS.md` | 根目录/`public/` | 建议补充“全部原创/程序化”说明；如引入素材，逐项登记 |
| 运行时依赖 | **仅** `three` 0.188.0（MIT） | `node_modules/three/package.json` | 保留 Three.js 版权与许可文本 |
| 开发依赖 | 见第 2 节 | `node_modules/*/package.json` | 保留许可文本；Apache-2.0 需保留 NOTICE |
| 第三方美术/音频 | **无**；全部原创/程序化生成（`terrain.ts`、`audio.ts` 等） | `public/` 列表；源码注释 | 保持原创；如引入素材，逐项登记 |
| 非官方声明 | `index.html` 描述含“非官方项目”；`package.json` 描述含“非官方项目” | [index.html](../../index.html)、[package.json](../../package.json) | 在 README/关于页/页脚显著展示 |
| 商标/角色声明 | 未见独立声明 | — | 增加“非官方同人项目，与腾讯无关”声明 |

### 1.2 许可文件落地清单

```text
LICENSE                     # 【将新增】MIT 全文 + 版权人/年份（发布前落地）
THIRD_PARTY_NOTICES.md      # 【将新增】运行时/开发依赖的许可与版权声明
ASSETS.md                   # 【建议新增】素材来源、许可、署名（当前可注明“全部原创/程序化”）
README.md                   # 【建议】项目说明 + 非官方声明 + 许可 + 素材说明
```

> 说明：本项目当前 `package.json` 声明 MIT；若希望代码与文档采用不同许可，请分别说明。文档（`docs/research/**`）中的外部引用内容不改变其原许可。

### 1.3 许可落地计划（2026-12-27 确认）

| 事项 | 计划/现状 | 说明 |
|---|---|---|
| `LICENSE` | **根目录将新增**（MIT） | 与 `package.json` 的 `"license": "MIT"` 一致；包含 MIT 全文、版权人/年份；发布前落地 |
| `THIRD_PARTY_NOTICES.md` | **根目录将新增** | 至少包含运行时依赖 `three`（MIT）的版权与许可；开发依赖（Vite/Vitest/ESLint/typescript-eslint 等 MIT，Playwright/TypeScript Apache-2.0）按第 2 节保留许可/NOTICE |
| 运行时依赖 | **仅 `three.js`（MIT）** | 无其他运行时依赖；见 2.1 节 |
| 美术 | 3D/场景/特效等原创程序化生成；UI 图标为 Game Icons（CC BY 3.0，v1.1.0） | 地形、模型、特效由代码生成（`terrain.ts` 等）；头像由自有 3D 模型渲染；不下载/不内嵌官方素材；`public/` 仅原创 `favicon.svg` |
| 音频 | **全部原创/程序化生成** | Web Audio 合成（`audio.ts` 明确 zero third-party audio assets）；无第三方音效/音乐采样 |
| 字体 | 系统字体栈 | 当前未打包第三方字体；若后续引入 Noto Sans SC 等 OFL 字体，需附带 OFL 许可与版权声明 |
| 素材清单 | 待补充 `ASSETS.md` | 当前可注明“全部原创/程序化”；后续引入素材时逐项登记来源/许可/署名 |

> **结论**：本项目运行时只依赖 `three`（MIT）；美术/音频均为原创程序化生成。根目录将新增 `LICENSE`（MIT）与 `THIRD_PARTY_NOTICES.md`；开发者/发布负责人需在发布前确认这两个文件已提交，并保持与 `package.json`、实际依赖一致。

---

## 2. 实际使用的开源依赖

### 2.1 运行时依赖

| 包 | 声明范围 | 实际安装 | 许可 | 用途 | 许可义务 |
|---|---|---|---:|---|---|
| `three` | `^0.188.0` | 0.188.0 | MIT | 3D 渲染（场景、模型、材质、粒子、后处理） | 保留版权与许可文本；可商用/修改/分发 |

- 来源：`node_modules/three/package.json`；[Three.js 仓库](https://github.com/mrdoob/three.js)（GitHub API `license: MIT`）。
- 说明：Three.js 的 examples/addons 可能包含不同许可的第三方代码；本项目若只使用核心 `three` 包，按 MIT 处理；若引入 `three/examples/jsm/**`，需检查对应文件头与 `LICENSE`。

### 2.2 开发依赖

| 包 | 声明范围 | 实际安装 | 许可 | 用途 | 许可义务/备注 |
|---|---|---|---:|---|---|
| `vite` | `^8.4.6` | 8.4.6 | MIT | 开发服务器/构建 | 保留许可；构建产物不包含 Vite 源码 |
| `vitest` | `^5.1.2` | 5.1.2 | MIT | 单元测试 | 保留许可 |
| `@playwright/test` | `^1.66.1` | 1.66.1 | Apache-2.0 | E2E 测试 | 保留 LICENSE 与 NOTICE；修改文件需声明 |
| `playwright` / `playwright-core` | 传递依赖 | 1.66.1 | Apache-2.0 | Playwright 运行时 | 保留 LICENSE/NOTICE |
| `typescript` | `^6.0.3` | 6.0.3 | Apache-2.0 | 类型检查/编译 | 保留 LICENSE/NOTICE |
| `eslint` | `^10.17.0` | 10.17.0 | MIT | 代码检查 | 保留许可 |
| `typescript-eslint` | `^8.77.0` | 8.77.0 | MIT | TS ESLint 规则 | 保留许可 |
| `@types/three` | `^0.188.0` | 0.188.0 | MIT | Three.js 类型 | 保留许可（DefinitelyTyped） |
| `@types/node` | `^26.6.12` | 26.6.12 | MIT | Node 类型 | 保留许可（DefinitelyTyped） |
| `globals` | `^17.15.1` | 17.15.1 | MIT | ESLint 全局变量 | 保留许可 |
| `@eslint/js` | `^10.0.1` | 10.0.1 | MIT | ESLint 官方配置 | 保留许可 |

- 来源：`node_modules/*/package.json`（2026-12-26）；GitHub API 核验：Vite MIT、Vitest MIT、Playwright Apache-2.0、TypeScript Apache-2.0、ESLint MIT、typescript-eslint MIT。
- 说明：开发依赖通常不进入生产运行时产物，但**仓库分发/源码分发**时仍应保留其许可与 NOTICE（尤其 Apache-2.0 的 Playwright/TypeScript）。

### 2.3 关键传递依赖（示例）

| 包 | 版本 | 许可 | 说明 |
|---|---:|---|---|
| `rolldown` | 1.6.0 | MIT | Vite 8 的打包器；构建期依赖 |
| `lightningcss` | 1.33.0 | MPL-2.0 | CSS 处理/压缩；构建期依赖；MPL-2.0 为文件级 copyleft，未修改其源码则义务较轻 |
| `postcss` | 8.5.35 | MIT | CSS 处理；构建期依赖 |
| `playwright-core` | 1.66.1 | Apache-2.0 | Playwright 核心；测试期依赖 |

- 来源：`node_modules/*/package.json`。
- 说明：以上仅为示例，不是完整传递依赖清单。完整清单请运行 `npm ls --all` 或 `npx license-checker --summary`（需先安装 license-checker）。本项目未修改任何第三方源码。

### 2.4 依赖许可义务速查

| 许可 | 典型包 | 主要义务 | 本项目处理建议 |
|---|---|---|---|
| MIT | Three.js、Vite、Vitest、ESLint、typescript-eslint | 保留版权声明与许可文本；允许商用/修改/分发 | 在 `THIRD_PARTY_NOTICES.md` 汇总 |
| Apache-2.0 | Playwright、TypeScript | 保留 LICENSE/NOTICE；修改文件需声明；含专利授权 | 保留 NOTICE；不删除版权信息 |
| MPL-2.0 | lightningcss（传递） | 文件级 copyleft；修改其文件需公开修改；未修改则只需保留许可 | 不修改其源码；保留许可 |
| ISC/BSD 等 | 部分传递依赖 | 保留版权与许可 | 由 license-checker 汇总 |

> 建议：在 CI 中加入 `license-checker` 或 `npm audit`（安全）与许可白名单检查；禁止引入 GPL/AGPL/无许可依赖到运行时。

---

## 3. 可参考的 MOBA/游戏开源项目

> 以下项目**均未复制进本项目**，仅作为架构、玩法、程序化美术与 AI 设计的参考。复用前必须逐项核对许可与版权。

| 项目 | 技术栈 | 许可 | 状态/规模（2026-12-26） | 可参考点 | 复用限制 |
|---|---|---|---|---|---|
| [Claude of Legends](https://github.com/killian01/claude-of-legends) | TypeScript + Three.js | **MIT** | 活跃；约 12 stars；5v5 浏览器 MOBA、确定性模拟、权威服务器、可训练 bot | 确定性 sim、三路/野区/装备、bot 策略、Three.js 渲染 | 代码 MIT；模型/美术见仓库 CREDITS，需单独核对 |
| [Voidfall](https://github.com/seashapeland/voidfall) | JavaScript + Three.js + Vite | **MIT** | 约 1 star；原创 3D 5v5 MOBA | 三路、野区、Boss、装备、召唤师技能、程序化美术 | MIT；保留版权/许可 |
| [NexusEngine](https://github.com/MFurkanavci/NexusEngine) | Unity + C# | **MIT** | 约 0 stars；MOBA/ARPG 基础引擎 | ScriptableObject 数据驱动、技能/物品/角色 | MIT；Unity 项目需注意引擎许可 |
| [NKGMobaBasedOnET](https://github.com/wqaetly/NKGMobaBasedOnET) | Unity + C# + ET | **MIT（代码）** | 约 1,012 stars；技能系统/行为树/联机 | 技能系统、行为树、状态同步、回滚 | 代码 MIT；README 注明部分插件仅供学习，需逐项核对 |
| [3DMoba游戏](https://gitee.com/bingbingyihao/3d-moba-games) | Three.js | **Apache-2.0** | 约 4 次提交；单文件 3D MOBA 原型 | 程序化模型、5v5/AI、轻量架构 | Apache-2.0；保留 NOTICE/许可 |
| [MFTR](https://github.com/ilioscio/mftr) | Rust + Godot | **AGPL-3.0** | 活跃；自托管 5v5、技能射击、服务端权威 | 服务端权威、技能射击、自托管 | **AGPL 传染性**；仅阅读参考，不复制代码 |
| [LeagueSandbox GameServer](https://github.com/LeagueSandbox/GameServer) | C#/.NET | **AGPL-3.0** | 已归档；约 1,169 stars；LoL 风格服务器 | 单位/技能/地图/服务器架构 | AGPL + 已归档 + 法律风险；仅参考 |
| [Shotcaller](https://github.com/spicylobstergames/shotcaller-godot) | Godot/GDScript | **Other（NOASSERTION）** | 约 306 stars；2D 俯视 1v1 MOBA | 自主单位、设计文档、简化 MOBA | 需读 LICENSE 后再判断；仅参考 |
| [Rift Clash](https://github.com/JaronKBragg7337/rift-clash) | TypeScript + Three.js | **无明确许可**（`license: null`） | 约 1 star；浏览器 LoL 风格 MOBA、程序化美术/音频 | 程序化美术/音频、16 英雄、完整地图 | **无许可 = 保留所有权利**；不得复用代码/素材 |
| [web-moba](https://github.com/ibmkynl/web-moba) | — | — | **GitHub API 404**（2026-12-26） | 曾出现在搜索结果 | 不可用；未采用 |

### 3.1 参考建议

| 需求 | 推荐参考 | 原因 |
|---|---|---|
| 确定性 MOBA 模拟 + bot | Claude of Legends（MIT） | TypeScript + Three.js，与本项目技术栈接近；MIT 友好 |
| 浏览器 3D MOBA 系统拆分 | Voidfall（MIT） | Three.js + Vite；三路/野区/Boss/装备/召唤师技能齐全 |
| 程序化美术/轻量架构 | 3DMoba（Apache-2.0） | 单文件、程序化模型、无外部素材 |
| 技能/行为树/联机 | NKGMobaBasedOnET（MIT 代码） | 技能系统与行为树设计成熟；注意插件许可 |
| 服务端权威/技能射击 | MFTR（AGPL） | 仅阅读；不可复制代码 |
| 商业/闭源发行 | 避免 AGPL/无许可项目 | 许可风险 |

> **本项目立场**：不复制任何第三方 MOBA 项目的代码或素材；仅参考公开的架构思路与玩法设计。若未来引入代码片段，必须：① 确认许可兼容；② 保留版权/许可；③ 在 `THIRD_PARTY_NOTICES.md` 记录来源与文件。

---

## 4. 素材来源与许可

### 4.1 当前使用情况

| 素材类型 | 当前来源 | 是否第三方 | 说明 |
|---|---|---|---|
| 3D 模型/场景/特效 | 程序化生成（Three.js 几何体/材质/粒子） | 否 | 原创代码生成；[terrain.ts](../../src/game/render/models/terrain.ts) 注释明确“All art is procedural”；以 `src/game/render/**` 为准 |
| 2D UI/图标 | 原创线性 SVG/品牌印章 + 115 个 Game Icons（CC BY 3.0） | 部分是 | UI 图标来自 [Game Icons](https://game-icons.net)（8 位作者，逐项署名见 [icon-credits.md](../icon-credits.md)）；功能图标、印章、纹样与 favicon 为原创 |
| 英雄头像 | 本项目 3D 模型渲染（256×256 WebP） | 否 | `src/assets/heroes/`，由 `scripts/render-hero-portraits.mjs` 生成；非官方立绘/第三方人物图 |
| 音效/音乐 | 程序化 Web Audio | 否 | [audio.ts](../../src/game/audio.ts) 注释明确“Fully procedural audio … zero third-party audio assets”；未使用采样素材 |
| 字体 | 系统字体栈 | 否 | 未打包 Noto Sans SC 等字体文件 |
| 图片/视频 | 无 | 否 | 文档仅链接官方/社区页面，不下载素材 |

> 结论（v1.1.0）：除 Game Icons（CC BY 3.0）外无第三方美术/音频素材；已建立 `THIRD_PARTY_NOTICES.md` 与 `docs/icon-credits.md`，明确来源、作者、许可与署名方式。未来新增素材时继续逐项登记。

### 4.2 可用素材来源（未使用，供后续参考）

| 来源 | URL | 许可 | 商用 | 署名 | 主要限制 | 适用场景 |
|---|---|---|---|---|---|---|
| Kenney | https://kenney.nl/assets | **CC0** | 是 | 不需要 | 不得单独转售素材/使用 Kenney Logo | 2D/3D/UI/音频/纹理 |
| Poly Haven | https://polyhaven.com/ | **CC0** | 是 | 不需要 | 不得抓取站点/滥用 API；素材本身 CC0 | HDRI/纹理/模型 |
| ambientCG | https://ambientcg.com/ | **CC0** | 是 | 不需要 | 素材本身 CC0；站点内容另有版权 | PBR 纹理/材质/模型 |
| OpenGameArt | https://opengameart.org/ | **逐项不同**（CC0/CC-BY/CC-BY-SA/GPL 等） | 视许可 | 视许可 | 必须逐项核对；GPL 素材可能传染 | 2D/3D/音频 |
| OpenGameArt CC0 2D 合集 | https://opengameart.org/content/cc0-2d | **CC0**（合集内逐项确认） | 是 | 不需要 | 合集说明不保证 100% 准确，需逐项核对 | 2D 像素/插画 |
| Freesound | https://freesound.org/ | **CC0 / CC-BY / CC-BY-NC** | 视许可 | CC-BY 需署名 | CC-BY-NC 不可商用；需逐条记录 | 音效/环境声 |
| Quaternius | https://quaternius.com/ | **QAL v1.0**（2026-08-28 起） | 是 | 不需要 | **不得转售/再分发素材本身**；不得虚假署名 | 低多边形 3D 模型/动画 |
| Google Fonts·Noto Sans SC | https://fonts.google.com/noto/specimen/Noto+Sans+SC | **OFL 1.1** | 是 | 需保留版权/许可 | 不得单独出售字体；修改需遵循 OFL | 中文 UI 字体 |
| Creative Commons CC0 | https://creativecommons.org/publicdomain/zero/1.0/ | CC0 | 是 | 不需要 | 无（放弃版权） | 通用 |

> **重要**：Quaternius 的许可已从 CC0 变更为 QAL v1.0（2026-08-28）。若在旧资料/旧项目中看到“Quaternius CC0”，需以官网当前许可页为准。QAL 允许用于游戏（含商业）且无需署名，但禁止将素材本身作为素材包转售/再分发。

### 4.3 素材引入流程（建议）

1. **登记**：在 `ASSETS.md` 记录素材名、作者、URL、许可、获取日期、用途、是否修改。
2. **核对**：打开素材页面与许可页，确认商用/署名/ShareAlike/禁止转售等条款。
3. **保存许可**：将许可文本/截图存入 `docs/licenses/`（不放入受版权保护的素材原文件）。
4. **署名**：CC-BY/OFL 等按要求在 `CREDITS.md`/关于页署名；CC0 可免但建议致谢。
5. **隔离**：CC-BY-SA/AGPL 等 copyleft 素材/代码尽量不引入；如必须，单独隔离并评估。
6. **复核**：发布前由第二人复核素材清单与许可。

---

## 5. 许可兼容性分析

### 5.1 本项目（MIT）可引入的许可

| 许可 | 能否用于 MIT 项目 | 主要义务 | 备注 |
|---|---|---|---|
| MIT | ✅ | 保留版权/许可 | 最友好 |
| Apache-2.0 | ✅ | 保留 LICENSE/NOTICE；修改声明；专利授权 | 与 MIT 兼容 |
| BSD-2/3-Clause | ✅ | 保留版权/许可；不得用作者名背书 | 兼容 |
| ISC | ✅ | 保留版权/许可 | 兼容 |
| CC0 | ✅ | 无 | 素材/数据友好 |
| CC-BY 4.0 | ✅（素材） | 署名、保留许可、标明修改 | 需在 CREDITS 署名 |
| CC-BY-SA 4.0 | ⚠️（素材） | 署名 + 相同方式共享 | 衍生素材需同许可；可能影响整体分发，谨慎 |
| CC-BY-NC | ❌（商业） | 非商业 | 若项目商业/含广告/付费，避免 |
| GPL-2.0/3.0 | ❌（代码） | 传染性 | 不能直接并入 MIT 代码；需重新评估 |
| AGPL-3.0 | ❌（代码/网络服务） | 网络使用也触发源码公开 | 避免；参考项目仅阅读 |
| 无许可（All Rights Reserved） | ❌ | 无授权 | 不得复用 |
| QAL v1.0 | ✅（游戏内使用） | 不得转售/再分发素材本身；不得虚假署名 | 可用于游戏；保留许可说明 |
| OFL 1.1 | ✅（字体） | 保留版权/许可；不得单独出售字体 | 嵌入游戏可用 |

### 5.2 本项目代码/文档的许可

- `package.json` 声明 MIT：允许他人使用、复制、修改、合并、发布、分发、再许可和/或销售软件副本，需保留版权与许可声明。
- 文档（`docs/research/**`）中的**原创文字**可随项目采用 MIT；但**外部引用**（官方技能摘要、社区攻略摘要、链接内容）仍归原作者/权利人，不因本项目 MIT 而改变。
- 建议在 `LICENSE` 中明确版权人（项目作者/团队）与年份；在 `README` 中说明“代码 MIT；《王者荣耀》相关名称/角色/设定归腾讯所有；本项目非官方”。

### 5.3 商标与角色 IP 风险

| 风险 | 说明 | 缓解 |
|---|---|---|
| 英雄名/技能名/称号 | 亚瑟、后羿、妲己、韩信、蔡文姬、廉颇、李白、貂蝉、孙悟空、鲁班七号等；部分为历史/神话人物名，但具体角色形象/技能组可能受保护 | 原创美术/文案；非官方声明；避免使用官方角色立绘/模型/配音 |
| 地图名/模式名 | “王者峡谷”“王者荣耀”等 | 非官方声明；避免官方 Logo；避免让用户误认为官方产品 |
| 商业发行 | 可能构成商标/不正当竞争风险 | 不建议商业发行；如商业化需法律评估/授权 |
| 官方素材 | 图片/视频/音频/字体/UI | 不下载、不内嵌；仅链接引用 |
| 社区攻略 | 作者著作权 | 只链接与摘要；不整段复制 |

> 本项目定位为**非官方、学习/研究性质的同人复刻**；所有美术与代码为原创/程序化。建议在 README、游戏启动页、关于页显著展示：“非官方项目，与腾讯/天美无关；《王者荣耀》相关知识产权归腾讯所有”。

---

## 6. 合规清单（Checklist）

### 6.1 发布前必做

- [ ] 确认根目录 `LICENSE`（MIT 全文 + 版权人/年份）已落地（**已确认将新增**；发布前检查）。
- [ ] 确认根目录 `THIRD_PARTY_NOTICES.md` 已落地（**已确认将新增**）：Three.js（MIT）、Vite（MIT）、Vitest（MIT）、Playwright（Apache-2.0 + NOTICE）、TypeScript（Apache-2.0 + NOTICE）、ESLint（MIT）、typescript-eslint（MIT）、@types/*（MIT）、globals（MIT）、@eslint/js（MIT）等。
- [ ] 确认运行时依赖仅 `three.js`（MIT）；美术/音频均为原创程序化生成（`terrain.ts`、`audio.ts`）。
- [ ] 添加 `ASSETS.md`：当前注明“全部原创/程序化”；未来逐项登记。
- [ ] 在 README/关于页/页脚加入非官方声明与商标声明。
- [ ] 确认 `public/` 与 `src/` 无官方图片/音频/视频/字体文件。
- [ ] 确认未复制 AGPL/无许可项目的代码或素材。
- [ ] 若使用 Noto Sans SC 等 OFL 字体，附带 OFL 许可与版权声明。
- [ ] 若使用 CC-BY 素材，在 `CREDITS.md` 署名并标明修改。
- [ ] 若使用 Quaternius，遵循 QAL（不转售/再分发素材本身）。
- [ ] 运行 `npm ls --all` 与许可审计，确认无 GPL/AGPL/无许可运行时依赖。
- [ ] 保留 `package-lock.json`，锁定依赖版本。

### 6.2 持续维护

- [ ] 每次新增依赖：记录名称、版本、许可、用途；检查是否与 MIT 兼容。
- [ ] 每次新增素材：登记来源/许可/署名；保存许可文本。
- [ ] 每次版本更新：复核官方素材/链接/许可变化（如 Quaternius 变更）。
- [ ] 每季度：检查依赖安全公告（`npm audit`）与许可变更。
- [ ] 发布前：由第二人复核 `THIRD_PARTY_NOTICES.md` 与 `ASSETS.md`。

### 6.3 当前缺口（按优先级）

| 优先级 | 缺口 | 影响 | 建议 |
|---|---|---|---|
| P0 | `LICENSE` 待落地（根目录将新增 MIT） | 截至 2026-12-27 仅有 `package.json` 声明；法律上不够明确 | 发布前确认 `LICENSE` 已提交，并与 `package.json` 一致 |
| P0 | `THIRD_PARTY_NOTICES.md` 待落地（根目录将新增） | 未满足 MIT/Apache-2.0 的许可文本保留义务 | 发布前确认内容含 Three.js 许可、Playwright/TypeScript NOTICE 等 |
| P1 | 无 `ASSETS.md` | 无法证明素材原创/许可 | 补充“全部原创/程序化”说明（美术/音频均为原创程序化） |
| P1 | 非官方/商标声明不够显著 | 用户混淆/商标风险 | README/启动页/页脚显著声明 |
| P2 | 无自动化许可审计 | 未来引入 GPL/AGPL 风险 | CI 加入 license-checker |
| P2 | 无素材引入流程 | 未来素材来源不清 | 按 4.3 流程执行 |

---

## 7. 核验命令与记录

### 7.1 本次核验命令

```powershell
# 1) 查看声明依赖
Get-Content package.json

# 2) 查看实际安装版本与许可
node -e "const fs=require('fs'); const p=require('./package.json'); const all={...p.dependencies,...p.devDependencies}; for(const [name,range] of Object.entries(all)){ const j=JSON.parse(fs.readFileSync('node_modules/'+name+'/package.json','utf8')); console.log(name, j.version, j.license); }"

# 3) 查看素材文件
Get-ChildItem public -Recurse -File

# 4) 检查根目录许可文件
Get-ChildItem -Force | Select-Object Name
```

### 7.2 本次核验结果（2026-12-26；许可计划更新于 2026-12-27）

| 项目 | 结果 |
|---|---|
| `package.json` license | `MIT` |
| 根目录 `LICENSE` | 截至 2026-12-27 尚未落地；**根目录将新增（MIT）** |
| `THIRD_PARTY_NOTICES.md` | 截至 2026-12-27 尚未落地；**根目录将新增** |
| `public/` 文件 | 仅 `favicon.svg`（659 bytes） |
| 运行时依赖 | **仅** `three@0.188.0`（MIT） |
| 开发依赖 | 见 2.2；全部为 MIT/Apache-2.0（传递依赖含 MPL-2.0 的 lightningcss） |
| 第三方美术/音频 | UI 图标：Game Icons（CC BY 3.0，8 位作者，[icon-credits.md](../icon-credits.md)）；其余美术/音频全部原创/程序化生成（`terrain.ts`、`audio.ts`）；头像为自有模型渲染 |
| 参考项目许可 | 见第 3 节；AGPL/无许可项目已标注 |
| 许可与署名 | `LICENSE`（MIT）、`THIRD_PARTY_NOTICES.md`、`docs/icon-credits.md` 与游戏内“素材与致谢”均已落地 |

### 7.3 建议的自动化

```json
// package.json scripts 示例（需先安装 license-checker）
{
  "scripts": {
    "license:check": "license-checker --summary --excludePrivatePackages",
    "license:list": "license-checker --json > docs/licenses/dependencies.json"
  }
}
```

> 说明：`license-checker` 当前未安装；以上为建议配置，不在本次改动范围内（本次只写 `docs/research/**`）。

---

## 8. 风险与建议

| 风险 | 等级 | 说明 | 建议 |
|---|---|---|---|
| LICENSE 待落地（已规划新增） | 中–高 | 根目录将新增 MIT LICENSE；截至 2026-12-27 仅有 `package.json` 声明 | 发布前确认 `LICENSE` 已提交并与声明一致 |
| THIRD_PARTY_NOTICES 待落地（已规划新增） | 中–高 | 根目录将新增；MIT/Apache-2.0 要求保留许可文本 | 发布前确认内容完整（Three.js 许可、Playwright/TypeScript NOTICE 等） |
| 商标/角色 IP | 高 | 英雄名/技能名/地图名源自《王者荣耀》 | 非官方声明；原创美术；避免商业发行；法律评估 |
| 参考 AGPL 项目 | 中 | MFTR/LeagueSandbox 为 AGPL | 仅阅读；不复制代码 |
| 参考无许可项目 | 中 | Rift Clash 无许可 | 仅阅读；不复制代码/素材 |
| Quaternius 许可变更 | 中 | 2026-08-28 起 QAL，非 CC0 | 以官网当前许可为准；不标 CC0 |
| 素材来源 | 低（v1.1.0 已登记） | 115 个 UI 图标来自 Game Icons（CC BY 3.0，8 位作者），已登记于 [icon-credits.md](../icon-credits.md)；其余原创/程序化 | 保留署名与 `THIRD_PARTY_NOTICES.md`；新增素材继续逐项登记 |
| 传递依赖许可 | 低–中 | lightningcss 为 MPL-2.0 | 不修改其源码；保留许可；CI 审计 |
| 字体许可 | 低 | 当前用系统字体 | 若打包 Noto Sans SC，附 OFL |
| 链接/版本漂移 | 低 | 官方/社区链接可能失效 | 定期复核；以代码为准 |

---

## 9. 参考资料

### 9.1 依赖与许可

| 资料 | URL |
|---|---|
| Three.js | https://github.com/mrdoob/three.js |
| Three.js License | https://github.com/mrdoob/three.js/blob/dev/LICENSE |
| Vite | https://github.com/vitejs/vite |
| Vitest | https://github.com/vitest-dev/vitest |
| Playwright | https://github.com/microsoft/playwright |
| TypeScript | https://github.com/microsoft/TypeScript |
| ESLint | https://github.com/eslint/eslint |
| typescript-eslint | https://github.com/typescript-eslint/typescript-eslint |
| npm license-checker | https://www.npmjs.com/package/license-checker |

### 9.2 参考项目

| 项目 | URL |
|---|---|
| Claude of Legends | https://github.com/killian01/claude-of-legends |
| Voidfall | https://github.com/seashapeland/voidfall |
| NexusEngine | https://github.com/MFurkanavci/NexusEngine |
| NKGMobaBasedOnET | https://github.com/wqaetly/NKGMobaBasedOnET |
| 3DMoba游戏（Gitee） | https://gitee.com/bingbingyihao/3d-moba-games |
| MFTR | https://github.com/ilioscio/mftr |
| LeagueSandbox GameServer | https://github.com/LeagueSandbox/GameServer |
| Shotcaller | https://github.com/spicylobstergames/shotcaller-godot |
| Rift Clash | https://github.com/JaronKBragg7337/rift-clash |

### 9.3 素材许可

| 来源 | URL |
|---|---|
| Kenney | https://kenney.nl/assets |
| Kenney Support（CC0 说明） | https://kenney.nl/support |
| Poly Haven License | https://polyhaven.com/license |
| ambientCG License | https://docs.ambientcg.com/license/ |
| OpenGameArt | https://opengameart.org/ |
| OpenGameArt CC0 2D | https://opengameart.org/content/cc0-2d |
| Freesound FAQ | https://freesound.org/help/faq/ |
| Quaternius License（QAL v1.0） | https://quaternius.com/license.html |
| Google Fonts·Noto Sans SC | https://fonts.google.com/noto/specimen/Noto+Sans+SC |
| Creative Commons CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |

### 9.4 本项目文件

| 文件 | 用途 |
|---|---|
| [package.json](../../package.json) | 依赖与许可声明 |
| [package-lock.json](../../package-lock.json) | 锁定依赖版本 |
| [index.html](../../index.html) | 非官方描述 |
| [references.md](./references.md) | 参考链接清单 |
| [gameplay.md](./gameplay.md) | 玩法与对局流程 |
| [heroes.md](./heroes.md) | 英雄资料 |
| [map.md](./map.md) | 地图结构 |
| [README.md](./README.md) | 文档索引 |

---

> **免责声明**：本文档为《王者峡谷 · 重燃》项目的合规研究资料，不构成法律意见。所有第三方项目、素材与商标归其各自权利人所有；本项目为非官方同人复刻，不包含官方图片、音频或大段受版权保护文本。正式发行前请进行法律与许可复核。
