# 王者峡谷 · 重燃 — 资料研究文档索引

> **项目**：王者峡谷 · 重燃（Honor Arena: Reforged）— 5v5 网页 MOBA 复刻，原创代码与程序化美术，UI 图标为 CC BY 3.0 的 Game Icons，非官方项目  
> **文档版本**：v1.1（2026-12-27；同步最终键位 Q/E/R/F、操作方案与许可计划）  
> **范围**：`docs/research/**` 下的玩法、地图、英雄、参考链接、开源许可研究文档  
> **权威基线**：`src/game/data/{constants,heroes,items,arcana,map,lineup}.ts`、`src/game/input.ts`；**若文档与代码不一致，以代码为准**。

---

## 1. 文档清单

| 文档 | 内容 | 适合谁读 | 关键产出 |
|---|---|---|---|
| [gameplay.md](./gameplay.md) | 王者荣耀核心玩法与对局流程；5v5、三路、兵线、野区、防御塔、暴君/主宰、经济经验、装备、铭文、召唤师技能、胜负条件；本项目取舍与改编；最终操作方案 | 策划、开发、测试、新成员 | 官方 vs 本项目对照表；对局时间轴；24 件装备表；5 套铭文；经济经验表；取舍总表；WASD/左键/右键/Q-E-R-F 操作表 |
| [map.md](./map.md) | 官方王者峡谷结构；本项目 160×160 坐标映射；蓝红方基地、三路、河道、野区营地、Boss 坑、18 座防御塔、水晶保护规则；ASCII 地图 | 策划、地图/渲染、AI、测试 | ASCII 坐标地图；全部点位表；保护规则状态机；地图校验清单 |
| [heroes.md](./heroes.md) | 10 位英雄的定位、属性、技能、被动、推荐出装/铭文；官方原型对照；原创改编点；公开资料链接；技能键位 Q/E/R/F（槽位 0-3） | 策划、英雄/技能、AI、UI、文案 | 10 位英雄详细卡；属性/技能表；官方原型对照；出装/铭文速查；键位映射说明 |
| [references.md](./references.md) | 参考图片/视频/资料链接清单（官方站、Wiki、视频、地图、英雄攻略、开源项目）；核验状态、失效链接与风险 | 所有人 | 80+ 条链接；核验标记；失效/风险清单；引用规范 |
| [open-source.md](./open-source.md) | 开源项目与素材许可清单；实际依赖、可参考 MOBA 项目、CC0/开放素材、许可兼容性、合规清单；LICENSE/THIRD_PARTY_NOTICES 规划 | 开发、法务/合规、发布负责人 | 依赖许可表；参考项目许可表；素材许可表；合规 Checklist；许可文件落地记录 |
| [README.md](./README.md) | 本索引 | 所有人 | 阅读路线、关键数字、维护流程 |

---

## 2. 一分钟了解本项目

| 维度 | 本项目设计基线 |
|---|---|
| 对局 | 玩家 + 9 AI 的 5v5 单机；无排位/联机/征召 BP |
| 地图 | 160×160；蓝方西南 `(-64,64)`，红方东北 `(64,-64)`；三路 + 对角河道 + 8 营地 + 2 Boss 坑 |
| 英雄 | 10 位：亚瑟、后羿、妲己、韩信、蔡文姬、廉颇、李白、貂蝉、孙悟空、鲁班七号 |
| 技能 | 每位英雄 1 被动 + 4 主动（**Q/E/R/F**，槽位 0-3）；官方原型多为 1 被动 + 3 主动 |
| 操作 | **WASD/方向键移动；鼠标左键普攻；鼠标右键移动/攻击；Q/E/R/F 技能（1-4 为别名）；B 回城；P 商店**；Tab 计分板；Esc 暂停；空格镜头回中 |
| 分路 | 对抗路 / 打野 / 中路 / 发育路 / 游走；每队各 1 人，10 英雄不重复 |
| 装备 | 24 件；6 格背包；无合成树；出售返还 60% |
| 铭文 | 5 套预设：征服 / 暴击 / 奥术 / 守护 / 游走 |
| 召唤师技能 | v1 不实现；仅回城（4 秒引导、8 秒冷却） |
| 兵线 | 0:10 首波；每 30 秒一波；每第 3 波含炮车；每队上限 45 只 |
| 野区 | 0:20 首刷；红/蓝 Buff 90 秒重生；野猪/甲虫 65 秒；Boss 60 秒首刷、120 秒重生 |
| 防御塔 | 18 座（每方 9 座）；外塔 → 内塔 → 高地塔；任意一路高地塔被毁后水晶解除保护 |
| 水晶 | 6500 HP；不攻击；20:00 突然死亡时双方水晶同时解除保护（不直接判胜） |
| 对局时长 | 目标 10–20 分钟；20:00 进入突然死亡 |
| 难度 | 简单 / 普通 / 困难；AI 反应、命中、进攻性、补刀率分层 |
| 运行时依赖 | **仅 `three`（Three.js）0.188.0，MIT**；无其他运行时依赖 |
| 美术/音频 | 3D 模型/地形/特效程序化（`terrain.ts` 等）、Web Audio 合成（`audio.ts`）；v1.1.0 UI 图标为 Game Icons（CC BY 3.0，[icon-credits.md](../icon-credits.md)），头像为自有 3D 模型渲染；不下载官方素材 |
| 许可 | `package.json` 声明 MIT；**根目录将新增 `LICENSE`（MIT）与 `THIRD_PARTY_NOTICES.md`**（发布前落地） |

> 以上数值来自 `src/game/data/**`（2026-12-27 快照）；详细表格见 [gameplay.md](./gameplay.md) 与 [map.md](./map.md)。许可与依赖详见 [open-source.md](./open-source.md)。

---

## 3. 推荐阅读路线

### 3.1 新成员（30 分钟）

1. 本 README 第 2 节：先建立整体印象。
2. [gameplay.md](./gameplay.md) 第 0–3 节：核心玩法、对局流程、时间轴。
3. [map.md](./map.md) 第 1–3 节：坐标约定 + ASCII 地图。
4. [heroes.md](./heroes.md) 第 2 节：10 位英雄总览。
5. [open-source.md](./open-source.md) 第 1–2 节：许可现状与依赖。

### 3.2 策划/平衡

1. [gameplay.md](./gameplay.md) 第 5–15 节：兵线、野区、Boss、塔、经济、装备、铭文、召唤师技能、胜负、英雄定位、AI、取舍。
2. [heroes.md](./heroes.md) 第 3 节：逐英雄数值与官方原型对照。
3. [map.md](./map.md) 第 9 节：战术与平衡观察。
4. 用 `src/game/data/**` 与 sim 自动对局验证。

### 3.3 开发/测试

1. [map.md](./map.md) 第 1、4–8 节：坐标、基地、塔、野区、碰撞、保护规则。
2. [heroes.md](./heroes.md) 第 3 节：技能数值与特殊逻辑（不可选中、叠层、刷新、斩杀等）。
3. [gameplay.md](./gameplay.md) 第 3、5–12 节：时间轴、经济、装备、Buff、胜负。
4. [open-source.md](./open-source.md) 第 1–2、6 节：许可与合规。
5. 以 `src/game/data/**` 与 `src/game/sim/**` 为准；发现文档不一致时回写文档。

### 3.4 发布/合规

1. [open-source.md](./open-source.md) 全文，重点第 1、5、6、8 节。
2. [references.md](./references.md) 第 9 节：失效链接与风险。
3. 检查 `LICENSE`、`THIRD_PARTY_NOTICES.md`、`ASSETS.md`、非官方声明。

---

## 4. 来源分级与引用原则

| 级别 | 含义 | 本文档中的例子 |
|---|---|---|
| **官方资料** | 腾讯/天美官方站点、公告、英雄页 | `pvp.qq.com` 英雄页、版本公告、官网地图/召唤师技能页 |
| **社区资料** | 百科、Wiki、攻略站、论坛、视频 | 百度百科、萌娘百科、Fandom、NGA、17173、9game、Bilibili |
| **本项目原创改编** | 本项目代码与设计 | `src/game/data/**`、`src/game/sim/**`、`docs/research/**` |

- 外部事实尽量给出 URL；官方与社区口径分开标注。
- 本项目数值以代码为准；官方数值仅作原型对照，且随赛季变化。
- 不复制受版权保护的大段文本；不下载官方图片/视频/音频进仓库；只做链接与摘要。
- 文档中的“官方技能摘要”为检索时点的概括，具体以官方页面为准。

---

## 5. 核验状态与已知限制

### 5.1 已核验

| 项目 | 方式 | 结果 |
|---|---|---|
| 10 位英雄官方页 | `web_fetch` | 全部 HTTP 200（GBK 编码，正文可能乱码；以检索摘要为准） |
| 官方英雄列表/装备/召唤师技能/攻略站 | `web_fetch` | HTTP 200 |
| 官方公告/地图/铭文/征召/分类 | `web_search` | 命中并核对摘要 |
| 社区百科/攻略/视频 | `web_search` | 命中；未逐页抓取正文 |
| 开源依赖许可 | `node_modules/*/package.json` + GitHub API | 已核对（Three.js/Vite/Vitest/Playwright/TypeScript/ESLint/typescript-eslint） |
| 参考 MOBA 项目许可 | GitHub API / `web_search` | 已核对；AGPL/无许可已标注 |
| 素材许可 | 站点许可页 `web_fetch` | Kenney/Poly Haven/ambientCG/Freesound/Quaternius/Google Fonts 已核对 |
| 地图数据 | 读取 `map.ts` + rolldown 打包统计 | 18 塔、8 普通营地 + 2 Boss、116 障碍、90 边界树 |
| 英雄/装备/铭文数据 | 读取 `heroes.ts`/`items.ts`/`arcana.ts` | 10 英雄、24 装备、5 铭文 |
| 技能键位 | 读取 `heroes.ts`/`input.ts` | 技能 `key` = **Q/E/R/F**（槽位 0-3）；`input.ts` `SKILL_KEYS` 对齐；W 键不再使用 |
| 操作方案 | 读取 `input.ts`/`hudPause.ts`/`modals.ts` | WASD/方向键移动、左键普攻、右键移动/攻击、Q/E/R/F 技能、B 回城、P 商店、Tab 计分板、Esc 暂停、空格回中、Ctrl+技能升级 |
| 许可文件计划 | 项目负责人确认（2026-12-27） | 根目录将新增 `LICENSE`（MIT）与 `THIRD_PARTY_NOTICES.md`；运行时仅 `three.js`（MIT）；美术/音频原创程序化 |

### 5.2 已知限制

| 限制 | 说明 | 影响 |
|---|---|---|
| 官方数值随赛季变化 | 英雄/装备/塔/龙数值频繁调整 | 文档中的官方数值仅代表检索时点；本项目以代码为准 |
| 官方页 GBK 编码 | 直接抓取可能乱码 | 以浏览器/检索摘要为准；URL 仍有效 |
| 社区内容质量 | 百科/攻略可能滞后、含 AI 生成/转载 | 仅作参考；关键事实以官方为准 |
| 部分链接需登录/地区 | 百度百科、NGA、Bilibili 等 | 可能无法直接访问；已标注 `需注意` |
| 搜索结果含未来日期 | 本环境检索结果可能包含 2026 年内容 | 以链接实际内容为准；不把日期当作保证 |
| sim 仍在迭代 | 核心 sim（`match.ts`/`skills.ts`）已落地，但部分规则/数值仍可能调整 | 以代码为准；本文档已按 2026-12-26 代码快照核对关键规则（水晶保护、Buff、兵线、回城等），并于 2026-12-27 同步键位/操作方案 |
| LICENSE/第三方声明待落地 | 根目录将新增 `LICENSE`（MIT）与 `THIRD_PARTY_NOTICES.md`；截至 2026-12-27 尚未在当前工作区看到文件 | 发布前确认文件已提交并与 `package.json` 一致（见 open-source.md） |
| 素材清单 | v1.1.0 已建立 `THIRD_PARTY_NOTICES.md`、`docs/icon-credits.md` 与 `scripts/game-icons/` 清单；UI 图标存在 CC BY 3.0 署名义务 | 保留署名与许可链接；新增素材逐项登记 |
| 商标/角色 IP | 英雄名/技能名/地图名源自《王者荣耀》 | 非官方声明；避免商业发行；法律评估 |

### 5.3 未采用/失效链接

- `https://github.com/ibmkynl/web-moba`：GitHub API 404（2026-12-26），未列入可用参考。
- `https://github.com/JaronKBragg7337/rift-clash`：无明确许可，仅阅读参考，不复用。
- 详见 [references.md](./references.md) 第 9 节。

### 5.4 键位与操作方案同步（v1.1，2026-12-27）

- **最终控制方案**：`WASD/方向键` 移动；鼠标左键普攻（按住连击）；鼠标右键移动/攻击；技能槽 0-3 为 **Q/E/R/F**（不是 QWER）；B 回城；P 商店；Tab 计分板；Esc 暂停/关闭；空格镜头回中；关闭自动升级后 `Ctrl+Q/E/R/F` 手动升级；`1/2/3/4` 为 Q/E/R/F 的输入别名。
- **键位映射**：旧版文档/旧截图中的 Q/W/E/R 按 **Q→Q、W→E、E→R、R→F** 映射；槽位 0=Q、1=E、2=R、3=F。`heroes.ts` 的 `key` 与 `tips` 已改为 Q/E/R/F；`input.ts` 的 `SKILL_KEYS = ['KeyQ','KeyE','KeyR','KeyF']` 与 `SKILL_ALIASES` 已核对。
- **文档同步**：`gameplay.md` 新增 11.3 操作方案表并更新 3 处 Q/W/E/R 表述；`heroes.md` 全文技能键位/连招/对照表按映射更新，并新增键位映射说明；`open-source.md` 补记许可文件计划；本 README 更新关键数字与核验记录。
- **截图**：最终交付截图位于 [docs/screenshots/](../screenshots/)（`menu.png`、`hero-select.png`、`gameplay.png`、`shop.png`、`postgame.png`、`codex.png`、`pause.png`、`game-start.png`），均由 lead 使用最终构建在 1440×900 下重拍；英雄选择/图鉴/对局 HUD 已显示 Q/E/R/F 新键位。
- **二次映射 bug 已修复（2026-12-27）**：`src/ui/helpers.ts` 的 `remapSkillKeys()` 已改为恒等函数，`heroSelect.ts`/`hud.ts`/`modals.ts` 不再二次映射；新截图确认妲己提示恢复为“E 命中后接 R、F”。`src/ui/art.ts` 旧注释与相关测试名已清理，`dist/` 已重建。
- **许可与 CI 已落地**：根目录 `LICENSE`（MIT）、`THIRD_PARTY_NOTICES.md`、`CONTRIBUTING.md` 已添加；GitHub Actions `CI` 全绿（lint / typecheck / 93 项单测 / build / 2 项 Playwright E2E），`Deploy to GitHub Pages` 成功，在线地址 <https://tangkris1101-alt.github.io/wangzhe-arena/> 已通过 `scripts/verify-online.mjs` 验证。

---

## 6. 维护流程

### 6.1 何时更新

| 触发 | 更新文档 |
|---|---|
| `constants.ts` 变更（时间轴/经济/塔/兵/Boss） | `gameplay.md`、`map.md`、`heroes.md`（涉及数值处）、本 README 第 2 节 |
| `heroes.ts` 变更（属性/技能/推荐/技能键位） | `heroes.md`、`gameplay.md` 第 13 节、本 README 第 2 节；键位变更还需更新 `gameplay.md` 11.3 与 `README` 5.4 |
| 控制方案/输入变更（`input.ts`、HUD 提示） | `gameplay.md` 11.3、`README` 第 2/5.4 节、`heroes.md` 键位映射说明 |
| `items.ts`/`arcana.ts` 变更 | `gameplay.md` 第 9–10 节、`heroes.md` 第 4 节 |
| `map.ts` 变更（坐标/塔/营地/障碍） | `map.md` 全文、`gameplay.md` 第 4 节 |
| 官方版本更新 | `gameplay.md`、`heroes.md` 的官方对照；`references.md` 链接 |
| 新增依赖/素材 | `open-source.md`、`references.md`、`THIRD_PARTY_NOTICES.md`/`ASSETS.md` |
| 新增/修改外部链接 | `references.md`（记录核验方式/日期/许可） |

### 6.2 更新步骤

1. 先改代码（`src/game/data/**`），再改文档；文档以代码为准。
2. 更新对应表格与“检索日期/版本”标注。
3. 若涉及官方事实，重新检索并记录 URL/核验方式。
4. 若涉及许可/素材，更新 `open-source.md` 与 `references.md`。
5. 提交前检查：文档内链接可访问、表格数值与代码一致、无受版权保护大段文本/素材。

### 6.3 文档版本记录

| 版本 | 日期 | 变更 |
|---|---|---|
| v1.0 | 2026-12-26 | 初版：gameplay/map/heroes/references/open-source/README；对齐 `src/game/data/**` 基线；核验官方/社区/开源链接 |
| v1.1 | 2026-12-27 | 同步最终键位 Q/E/R/F（原 Q/W/E/R 按 Q→Q、W→E、E→R、R→F 映射）；新增操作方案（WASD/方向键、左键、右键、B 回城、P 商店等）；补记根目录将新增 LICENSE（MIT）与 THIRD_PARTY_NOTICES.md、运行时仅 three.js、美术/音频原创程序化；记录 `remapSkillKeys` 二次映射风险 |
| v1.2 | 2026-12-27 | 回写最终落地状态：`remapSkillKeys` 改为恒等、旧注释清理、最终截图迁至 `docs/screenshots/`、LICENSE/THIRD_PARTY_NOTICES/CONTRIBUTING 已落地、CI 全绿、GitHub Pages 上线并验证；测试 93 项全过 |

---

## 7. 关键发现（摘要）

1. **官方机制复杂且随版本变化**：三路、兵线、野区、暴君/主宰进化、防御塔保护、水晶护盾、召唤师技能、铭文、装备合成等系统相互耦合；本项目做了面向网页单机的系统性简化，但保留了核心循环。
2. **本项目最大的原创改编**：每位英雄 4 个主动技能（官方多为 3 个）；新增第 4 个主动技能或原创技能（如亚瑟 F「神圣领域」、后羿 F「火鸟之翼」、妲己 R「狐火」、韩信 F「龙吟」、蔡文姬 R「胡笳十八拍」、廉颇 F「正义爆轰」、李白 R「诗酒趁年华」、貂蝉 F「闭月」、孙悟空 F「大闹天宫」、鲁班七号 R「机关连射」等）；召唤师技能 v1 不实现；铭文简化为 5 套预设；装备 24 件无合成树。技能槽 0-3 的最终键位为 **Q/E/R/F**。
3. **地图是自洽的 160×160 坐标系统**：蓝方西南、红方东北；上路沿左+上边、中路对角线、下路沿下+右边；河道西北→东南；主宰 `(-38,-38)`、暴君 `(38,38)`；18 塔、8 营地、2 Boss、116 障碍。
4. **水晶保护规则**：任意一路高地塔被毁后水晶解除保护；20:00 突然死亡时双方水晶同时解除保护（不直接判胜）。
5. **许可现状（v1.1.0 更新）**：`package.json` 声明 MIT；`LICENSE`、`THIRD_PARTY_NOTICES.md` 与 [icon-credits.md](../icon-credits.md) 均已落地；运行时依赖仅 `three`（MIT）；3D 模型/场景/特效/音频为原创程序化生成，UI 图标为 115 个 Game Icons（CC BY 3.0，8 位作者），英雄头像由本项目 3D 模型渲染；参考项目中有 AGPL/无许可项目，需避免复制。
6. **Quaternius 许可变更**：2026-08-28 起改为 QAL v1.0，不再是 CC0；若后续使用需按 QAL 记录。
7. **官方/社区链接可用性**：官方英雄页/列表/装备/召唤师技能/攻略站均 HTTP 200；社区链接通过检索命中；`web-moba` 仓库 404，已剔除。

---

## 8. 免责声明

- 本项目为《王者峡谷 · 重燃》，是**非官方、学习/研究性质**的 5v5 网页 MOBA 复刻；与腾讯/天美无关。
- 《王者荣耀》及相关名称、英雄、技能、地图、美术等知识产权归腾讯及其关联方所有；本项目不包含官方图片、音频、视频或大段受版权保护文本。
- 文档中的外部链接仅作引用与索引，内容以原站为准；社区攻略/百科的观点与数值不代表本项目。
- 本项目代码与文档的许可：`package.json` 声明 MIT；根目录将新增 `LICENSE`（MIT）与 `THIRD_PARTY_NOTICES.md`；正式发布前请确认上述文件已落地、补充 `ASSETS.md` 并做法律/许可复核。
- 本文档不是法律意见；如涉及商业发行、商标使用或素材引入，请咨询专业法务。

---

## 9. 快速链接

### 本项目

- [gameplay.md](./gameplay.md) — 玩法与对局流程
- [map.md](./map.md) — 地图结构与坐标
- [heroes.md](./heroes.md) — 10 位英雄
- [references.md](./references.md) — 参考链接
- [open-source.md](./open-source.md) — 开源与许可
- [constants.ts](../../src/game/data/constants.ts) — 对局数值基线
- [heroes.ts](../../src/game/data/heroes.ts) — 英雄数据
- [items.ts](../../src/game/data/items.ts) — 装备数据
- [arcana.ts](../../src/game/data/arcana.ts) — 铭文数据
- [map.ts](../../src/game/data/map.ts) — 地图数据

### 外部入口

- [王者荣耀官网](https://pvp.qq.com/)
- [官方英雄列表](https://pvp.qq.com/web201605/herolist.shtml)
- [官方装备列表](https://pvp.qq.com/web201605/item.shtml)
- [官方召唤师技能](https://pvp.qq.com/web201605/summoner.shtml)
- [官方攻略站](https://pvp.qq.com/raiders/)
- [百度百科·王者峡谷](https://baike.baidu.com/item/%E7%8E%8B%E8%80%85%E5%B3%A1%E8%B0%B7/22365564)
- [Fandom Honor of Kings Wiki](https://honor-of-kings.fandom.com/wiki/Map)
- [Three.js](https://github.com/mrdoob/three.js)
- [Vite](https://github.com/vitejs/vite)
- [Vitest](https://github.com/vitest-dev/vitest)
- [Playwright](https://github.com/microsoft/playwright)

---

> **文档维护**：资料研究员（researcher）· 2026-12-26 · 仅写入 `docs/research/**`。如发现文档与代码不一致，请以 `src/game/data/**` 与 `src/game/sim/**` 为准，并回写本目录。
