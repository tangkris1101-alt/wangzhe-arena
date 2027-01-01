# 王者峡谷 · 重燃

> **HONOR ARENA: REFORGED** — 5v5 网页 MOBA 复刻 · 原创代码与程序化美术 · 开放图标署名 · 非官方同人学习项目

[![CI](https://github.com/tangkris1101-alt/wangzhe-arena/actions/workflows/ci.yml/badge.svg)](https://github.com/tangkris1101-alt/wangzhe-arena/actions/workflows/ci.yml)
[![Deploy to GitHub Pages](https://github.com/tangkris1101-alt/wangzhe-arena/actions/workflows/deploy.yml/badge.svg)](https://github.com/tangkris1101-alt/wangzhe-arena/actions/workflows/deploy.yml)
[![在线试玩](https://img.shields.io/badge/play-online-3b8cff.svg)](https://tangkris1101-alt.github.io/wangzhe-arena/)
[![License: MIT](https://img.shields.io/badge/license-MIT-e8c477.svg)](./LICENSE)
[![GPU 实测](https://img.shields.io/badge/GPU-RTX%203070%20%C2%B7%20ANGLE%20D3D11-76b900.svg)](#性能与兼容性)

一款可以在浏览器里直接开玩的 **5v5 单机 MOBA**：选一位英雄，和 4 位 AI 队友、5 位 AI 对手在 160×160 的原创峡谷里对线、刷野、控龙、推塔，20:00 进入突然死亡，直到一方水晶告破。**10 位英雄 × 4 个主动技能（共 40 个）、24 件装备、5 套铭文、三路兵线、18 座防御塔、8 个野怪营地 + 暴君/主宰**，全部由 TypeScript + Three.js + Web Audio 从零实现；并内置**推荐出装进度 / 一键购买 / 自动购买**、**可开关的自动普通攻击**，以及 v1.3 的**技能按住瞄准、多杀/连杀播报、小地图信号、敌方目标面板与补刀金币飘字**；v1.3.1 起 HUD 改为**王者式右下技能弧 + 精简底部面板**。界面图标来自 **Game Icons（CC BY 3.0，已逐项署名）**，10 张英雄头像由本项目 3D 模型渲染，其余模型、贴图、特效、音效与音乐均为原创程序化生成。

> ⚠️ **非官方声明**：本项目与腾讯公司、天美工作室群及《王者荣耀》官方**没有任何关联**，也未获授权或认可。“王者荣耀”“王者峡谷”及部分英雄名、技能名与玩法概念源自《王者荣耀》，知识产权归原权利人所有。本项目仅用于学习、研究与交流，**不用于商业发行**。详见 [非官方声明与许可](#许可与非官方声明)。

---

## 🎮 在线试玩

**👉 [https://tangkris1101-alt.github.io/wangzhe-arena/](https://tangkris1101-alt.github.io/wangzhe-arena/)**

- 部署方式：GitHub Pages（GitHub Actions 自动构建部署），已在线验证：主菜单 → 英雄选择（3D 预览）→ 对局（10 英雄 / 18 塔 / 血条与技能）→ 胜利结算，**0 console error**。
- 推荐环境：桌面版 Chrome / Edge（支持 WebGL 2、开启硬件加速），分辨率 ≥ 1280×720；键鼠操作。
- 首次进入需点击页面或按键以解锁浏览器音频（自动播放策略要求）。
- 在线验证脚本：[`scripts/verify-online.mjs`](./scripts/verify-online.mjs)（可用 `ONLINE_URL=... node scripts/verify-online.mjs` 复跑）。

---

## 📸 截图预览

> 截图由 `scripts/capture-screenshots.mjs` 在 1440×900、画质“极致”（`?quality=high&autoQuality=0`）下对生产构建自动拍摄，存放于 [`docs/screenshots/`](./docs/screenshots)；画面均为游戏内实时 3D 渲染 + DOM HUD，头像与界面图标来自本项目 3D 模型渲染与 Game Icons。

| 主菜单 · 3D 英雄展示台 | 英雄选择 · 实时阵容与图鉴式面板 |
|---|---|
| ![主菜单](docs/screenshots/menu.png) | ![英雄选择](docs/screenshots/hero-select.png) |

| 对局画面 · 三路 / 河道 / 防御塔 / HUD | 峡谷商店 · 24 件装备 |
|---|---|
| ![对局画面](docs/screenshots/gameplay.png) | ![峡谷商店](docs/screenshots/shop.png) |

| 结算 · MVP 与双方数据表 | 英雄图鉴 |
|---|---|
| ![结算](docs/screenshots/postgame.png) | ![英雄图鉴](docs/screenshots/codex.png) |

更多截图：[开局画面](./docs/screenshots/game-start.png) · [暂停菜单](./docs/screenshots/pause.png)。完整的画面与美术说明见 [美术方向文档](./docs/design/art-direction.md)。

---

## ✨ 项目亮点

| 亮点 | 说明 |
|---|---|
| **完整的 5v5 对局闭环** | 主菜单 → 英雄选择（10 英雄 / 5 分路 / 5 铭文 / 3 难度 / 实时阵容）→ 对局（兵线、野区、Boss、18 塔、2 水晶、商店、回城、复活、投降、突然死亡）→ 结算（MVP、双方数据表、再来一局、返回大厅）。 |
| **10 位英雄 × 4 主动技能** | 亚瑟、后羿、妲己、韩信、蔡文姬、廉颇、李白、貂蝉、孙悟空、鲁班七号；每位 1 个被动 + Q/E/R/F 四个主动，共 **40 个主动技能**，含护盾、击飞、魅惑、剑阵不可选中、花印引爆、扫射、追踪狐火等机制。 |
| **自研确定性模拟层** | 纯 TypeScript、零 DOM / Three.js 依赖、固定步长（1/30s）、种子随机数；同一阵容与种子 + 相同指令序列，结果可复现（有单测保证）。表现层只读快照、消费事件。 |
| **原创程序化 3D 美术** | 10 个多部件风格化英雄模型（约 1.7–2.6 万三角/位，构建期实测）、6 种野怪与 Boss、3 级防御塔、4 类小兵、2 座基地水晶、程序化峡谷地形/河道/植被/天空，全部由代码生成几何、材质与贴图；无外部模型/贴图。 |
| **完整图标与英雄头像体系** | **115 个** Game Icons（CC BY 3.0，8 位作者，已逐项署名）替换全部文字占位：50 个技能/被动、24 件装备、5 套铭文、5 个分路、10 个英雄徽章、5 个增益、5 个商店页签、6 张玩法卡、3 个设置分区、2 个 HUD 胶囊；**10 张英雄头像**由本项目 3D 模型渲染，用于选人、HUD、计分板、结算与小地图。 |
| **有手感的操作方案** | WASD/方向键移动、鼠标瞄准、左键普攻（按住连击）、右键点地移动/点敌攻击、Q/E/R/F 技能（1/2/3/4 亦可）、B 回城、P 商店、Tab 计分板、Esc 暂停、空格镜头回中、Ctrl+技能手动升级、滚轮缩放。 |
| **推荐出装与自动普攻（v1.2）** | 商店右侧按顺序列出每位英雄的 6 件推荐装（已拥有 / 下一件 / 价格 / 缺额），支持**一键购买下一件**与**自动购买推荐装**（默认关闭）；HUD 底部常驻“推荐出装快捷购买 + 自动普攻开关”。英雄站立不动且无指令时自动普攻射程内敌人（不自动追击，泉水内不触发，可在设置中关闭）；英雄/图鉴/选人同步显示推荐顺序。 |
| **王者手感与战场反馈（v1.3）** | **按住 Q/E/R/F 显示射程环、落点圈与方向线，松开施放、右键取消**（轻点即时施放）；**双杀/三杀/四杀/五杀**与**大杀特杀→超神**连杀播报；**小地图左键进攻 / 右键撤退、`G` 请求集合**，带世界环、小地图标记、音效与队友限时响应；悬停敌方英雄显示**目标信息面板**；补刀/野怪/击杀金币飘字。 |
| **王者式 HUD 布局（v1.3.1）** | **Q/E/R/F 与被动收进右下角技能弧**：普攻键居右下角，一技能在左、二技能左上、三技能上方、四技能正上，沿四分之一圆弧展开；**底部面板只保留头像、等级、战绩、经验、装备、金币、商店与回城**，移除与头顶重复的**血条和蓝条**；操作提示移到小地图上方，瞄准提示条跟随技能区。 |
| **会打运营的 AI** | 4 蓝方队友 + 5 红方敌人的 9 个 Bot：分路对线、补刀、换血、刷野、控龙、游走、团战集火、防守与推进；三档难度在反应、命中、侵略性、补刀与控龙意愿上分层。 |
| **完整 HUD 与中文界面** | 左下小地图（英雄头像 + 信号标记）与操作提示、底部精简控制台（身份/经验/6 格装备/金币/商店/回城）、右下技能弧（被动 + Q/E/R/F + 普攻）、24 件商店、计分板、暂停/设置、回城引导、死亡/低血量提示、伤害数字、**回血 `+N` 数字**（技能/被动/吸血/复活与泉水、自然、霸者重装持续回复）、击杀播报与公告；血条/蓝条由英雄头顶 2D 信息层显示；图标 + 渐变徽章贯穿菜单、选人、图鉴、商店与结算；全中文，并适配 1280 / 1440 / 1920 宽度。 |
| **类王者头顶信息** | 独立的屏幕空间 2D 图层（不经过 3D Bloom/ACES，按 DPR 与视口缩放）：英雄为**金边圆形等级徽章 + 6 段渐变血条 + 蓝色法力条 + 护盾白条 + 高对比描边名称**；我方绿色、敌方红色，友方防御塔/兵线蓝色、敌方红色，野怪暖金、暴君/主宰金框（狂暴转红）；头顶名称板重叠时自动上移错层并用细线回连本体。 |
| **全程序化音频** | 32 种 Web Audio 合成音效（v1.3 新增 `ping` 信号音）+ 菜单/战斗/胜利/失败 4 套情绪音乐，无任何第三方音频文件；首次交互后解锁；**任何暂停状态（Esc 暂停菜单、商店、计分板、设置弹窗）下音乐完全停止**，恢复后继续播放，UI 点击音与音效不受影响。 |
| **可验证的工程质量** | Vitest 125 项单测、Playwright 3 个端到端用例、ESLint、TypeScript strict、生产构建与 GitHub Actions CI + Pages 部署，全部落地。 |

---

## 🚀 快速开始

**环境要求**：Node.js ≥ 22.12（CI 使用 Node 24）、npm；桌面浏览器需支持 WebGL 2。

```bash
npm ci                # 安装依赖（运行时仅 three.js）
npm run dev           # 本地开发 http://127.0.0.1:5173
npm run build         # 类型检查 + 生产构建 → dist/
npm run preview       # 预览构建产物 http://127.0.0.1:4173
npm run test          # Vitest 单元测试（125 项）
npx playwright test   # 浏览器端到端测试（需先构建；3 个用例）
npm run check         # lint + typecheck + unit + build
npm run ci            # check + Playwright（等价于 CI 门禁）
```

**URL 参数**（便于低配机 / 自动化测试）：`?quality=low|medium|high`、`?difficulty=easy|normal|hard`、`?autoQuality=0`（关闭低帧率自动降档，基准测试使用），例如 `http://127.0.0.1:5173/?quality=low&difficulty=hard`。检测到软件渲染器（SwiftShader 等）时会自动降为“流畅”画质。

更完整的运行、部署与排障说明见 [部署文档](./docs/design/deployment.md)。

---

## 🕹️ 操作说明

| 操作 | 按键 / 鼠标 | 说明 |
|---|---|---|
| 移动 | `W` `A` `S` `D` / 方向键 | 八方向移动，自动归一化；松开即停。 |
| 瞄准 | 鼠标移动 | 技能方向/落点、普攻与悬停目标均以鼠标为准；镜头会随鼠标轻微前瞻。按住技能键时显示射程环、落点/方向预览。 |
| 普攻 | **鼠标左键** | 优先攻击鼠标悬停敌人，否则自动选择范围内目标；**按住连续普攻**。手动普攻不受自动普攻开关影响。 |
| 自动普通攻击 | 站立不动（默认开启） | 未下达移动/攻击/施法指令时，自动攻击射程内最近的敌方单位（优先英雄 → 小兵 → 野怪 → 防御塔 → 水晶）；**不自动追击**，泉水内不触发。用 HUD 右下“自动普攻”胶囊或 `设置 → 玩法` 开关；关闭后只能手动普攻。 |
| 快捷购买推荐装 | HUD 右下“推荐出装”按钮 | 按英雄推荐顺序一键购买下一件；按钮直接显示下一件名称、价格、推荐进度与“还差 N 金币 / 栏已满 / 已集齐”。 |
| 移动 / 攻击 | **鼠标右键** | 点敌人 → 追击并普攻；点地面 → A* 寻路移动。 |
| 技能 | `Q` `E` `R` `F`（或 `1` `2` `3` `4`） | 对应技能槽 0–3；指向型朝鼠标方向，范围型落在鼠标位置，自身型即时施放。**按住**显示范围/落点/方向预览，**松开**施放；**右键取消**（不施放、不移动、不消耗法力）；轻点仍是即时施放。 |
| 请求集合信号 | `G` | 在鼠标光标处发送“请求集合”信号（阵亡时也可发送）；附近队友会在数秒内靠拢，不改变默认对局行为。 |
| 小地图信号 | 小地图 **左键 / 右键** | 左键点击小地图发送“进攻”信号，右键发送“撤退”信号；世界与小地图同步显示标记并播放提示音。 |
| 目标信息 | 鼠标悬停敌方英雄 | HUD 左上显示目标面板：头像、等级、定位、血蓝条、KDA、补刀与 6 格装备；移开即隐藏。 |
| 手动升级技能 | `Ctrl` + `Q`/`E`/`R`/`F` | 关闭“自动升级”后使用；默认自动升级：按每位英雄的预设优先级 `AUTO_LEVEL_PRIORITY` 自动分配技能点（多数英雄 Q→E→F→R，亚瑟 E→Q→F→R，蔡文姬 Q→F→E→R，貂蝉 Q→R→F→E）。 |
| 回城 | `B` | 4 秒引导（期间受击/移动/施法会打断），完成或取消后 8 秒冷却。 |
| 商店 | `P` | 打开即暂停对局；可购买 24 件装备（阵亡时也可购买），点击已购装备可 60% 出售。右侧“推荐出装”按顺序显示 6 件推荐装，可一键购买下一件，也可开启“自动购买”（默认关闭）。 |
| 计分板 | 按住 `Tab` | 双方 KDA / 补刀 / 金币 / 伤害 / 承伤 / 治疗 / 装备。 |
| 暂停 / 关闭 | `Esc` | 暂停菜单（继续 / 设置 / 投降 / 返回大厅），或关闭商店与弹窗。暂停期间模拟冻结且背景音乐静音，恢复后继续。 |
| 镜头回中 | `空格` | 镜头立即回到玩家英雄。 |
| 镜头缩放 | 鼠标滚轮 | 0.72×–1.38× 缩放。 |

> 开发与测试用调试入口：`window.__HONOR_ARENA__`（快照、模拟、渲染器、UI、AI、`debugAdvance`、`debugWin` 等），说明见 [架构文档 §9](./docs/design/architecture.md#9-调试-api-与可观测性)。

---

## ⚔️ 玩法特色

### 对局规则速览

| 系统 | 实现 |
|---|---|
| 模式 | 单机 5v5：玩家（蓝方）+ 4 名 AI 队友 vs 5 名 AI 对手；无联机、无 Ban/Pick、无排位。 |
| 地图 | 160×160；蓝方西南 `(-64, 64)`、红方东北 `(64, -64)`；上路 / 中路 / 下路 + 对角河道；38 块岩石 + 4 处遗迹 + 74 棵树 + 90 棵边界树。 |
| 兵线 | 0:10 首波，每 30 秒一波；每路每方 3 近战 + 1 远程，每第 3 波加 1 辆炮车；每队上限 45 只；主宰先锋（超级兵）独立生成。 |
| 野区 | 0:20 首刷：红/蓝 Buff ×4（90s 重生）、山豪/赤甲 ×4（65s 重生）；1:00 首刷暴君、主宰（120s 重生）；红/蓝 Buff 70s，暴君/主宰全队 Buff 70s。 |
| 防御塔 | 18 座（三路 × 外/内/高地 × 双方）；外塔 → 内塔 → 高地塔逐级保护；任意一路高地塔被毁，该方水晶解除保护；塔有仇恨转移与连续命中增伤。 |
| 水晶与胜负 | 2 座水晶（6500 生命，不攻击）；摧毁敌方水晶或对方投降即获胜；20:00 突然死亡，双方水晶同时解除保护。 |
| 英雄成长 | 1–15 级；初始 1 个技能点，升级获得技能点；四个技能开局均为 1 级（Q/E/R 可升至 5 级，F 可升至 3 级）；自动/手动升级。 |
| 回城 / 复活 | 回城 4s 引导 + 8s 冷却；复活时间 `7 + 1.9 × 等级` 秒；泉水每秒回复 7% 最大生命/法力。 |
| 经济 | 初始 500 金币，被动 2.5 金/秒；补刀 + 附近友军 35% 金币 / 65% 经验分享；击杀、助攻、推塔、野怪与 Boss 均有金币经验。 |
| 商店 | 24 件装备、6 格背包、无合成树、同名装备不可重复购买（UI 拦截）；任意位置可购买（含阵亡）；出售返还 60%。每英雄 6 件推荐装：商店可一键购买下一件，或开启自动购买按顺序自动买入（金币足够且背包有空位时每 tick 最多一件）。 |
| 自动普攻 | 默认开启；站立不动且无指令时攻击射程内敌人，不自动追击，泉水内不触发；可随时用 HUD 开关或设置关闭。 |
| 信号与连杀 | 左键小地图=进攻、右键=撤退、`G`=请求集合；AI 队友仅对最近 4 秒内的队友信号做限时响应。10 秒内连续击杀触发双杀→五杀；3–8 连杀逐档播报（大杀特杀 / 主宰比赛 / 无人能挡 / 横扫千军 / 天下无双 / 超神），不改金币或经验。 |
| 铭文 | 5 套预设（征服 / 暴击 / 奥术 / 守护 / 游走），选人时切换；AI 使用英雄推荐铭文。 |
| 难度 | 简单 / 普通 / 困难：反应、技能命中、侵略性、补刀、集火、越塔与控龙意愿分层。 |

### 10 位英雄一览

**定位与被动**

| 英雄 | 定位（主 / 副） | 难度 | 被动 |
|---|---|---|---|
| 亚瑟 | 对抗路 / 游走 | 1 | 圣光守护 |
| 后羿 | 发育路 | 2 | 惩戒射击 |
| 妲己 | 中路 / 游走 | 2 | 失心 |
| 韩信 | 打野 / 对抗路 | 4 | 杀意之枪 |
| 蔡文姬 | 游走 / 中路 | 2 | 长歌行 |
| 廉颇 | 游走 / 对抗路 | 2 | 友情守护 |
| 李白 | 打野 / 中路 | 5 | 侠客行 |
| 貂蝉 | 中路 / 发育路 | 4 | 语·花印 |
| 孙悟空 | 对抗路 / 打野 | 3 | 大圣神威 |
| 鲁班七号 | 发育路 | 2 | 火力压制 |

**主动技能（Q / E / R / F）**

| 英雄 | Q | E | R | F |
|---|---|---|---|---|
| 亚瑟 | 誓约之盾 | 回旋打击 | 圣剑裁决 | 神圣领域 |
| 后羿 | 多重箭矢 | 落日余晖 | 灼日之矢 | 火鸟之翼 |
| 妲己 | 灵魂冲击 | 偶像魅力 | 狐火 | 女王崇拜 |
| 韩信 | 无情冲锋 | 背水一战 | 国士无双 | 龙吟 |
| 蔡文姬 | 思无邪 | 胡笳乐 | 胡笳十八拍 | 忘忧曲 |
| 廉颇 | 爆裂冲撞 | 熔岩重击 | 天崩地裂 | 正义爆轰 |
| 李白 | 将进酒 | 神来之笔 | 诗酒趁年华 | 青莲剑歌 |
| 貂蝉 | 落·红雨 | 缘·心结 | 绽·风华 | 闭月 |
| 孙悟空 | 护身咒法 | 斗战冲锋 | 如意金箍 | 大闹天宫 |
| 鲁班七号 | 河豚手雷 | 无敌鲨嘴炮 | 机关连射 | 空中支援 |

技能机制、数值与平衡取舍详见 [玩法设计](./docs/design/game-design.md) 与 [数值平衡](./docs/design/balance.md)；英雄原型研究见 [英雄资料](./docs/research/heroes.md)。

### 界面与系统

- **主菜单**：3D 英雄展示台（后羿）、开始对局、英雄图鉴（10 位英雄 × 技能/推荐出装/铭文/背景故事）、玩法说明、设置。
- **设置**（`localStorage` 持久化）：主音量 / 音乐音量 / 音效音量、画质（流畅 / 均衡 / 极致）、镜头震动、自动普通攻击、自动升级、自动购买推荐装、伤害数字、显示 FPS、默认难度；支持“恢复默认”。
- **英雄选择**：10 英雄卡片（3D 渲染头像）、3D 预览、分路、5 套铭文、3 档难度、实时阵容（“换一批”）、技能/被动/推荐出装/要诀；每个英雄带有独立徽章水印。
- **对局 HUD（v1.3.1 王者式布局）**：顶栏（击杀比分、经济、对局时间、野怪倒计时）、左下小地图（英雄头像 / 塔 / 野怪 / 视野框 / **信号标记**）及其上方的操作提示、底部精简控制台（头像 / 等级 / KDA / 补刀 / 经验 / 增益 / 6 格装备 / 金币 / 商店 / 回城）、**右下技能弧**（被动 + Q/E/R/F 围绕普攻键沿四分之一圆弧排布，保留冷却、法力、等级、被动层数、**瞄准高亮**）、控制台右上方的**辅助条（自动普攻开关 + 推荐出装快捷购买）**、技能区上方的**瞄准提示条**、**敌方目标信息面板**、计分板、暂停、回城、阵亡与低血量提示、伤害数字、击杀/多杀/连杀播报、公告。**血条与蓝条只在英雄头顶显示**（以及悬停目标面板），底部不再重复。
- **操作手感（v1.3）**：按住技能键在 3D 场景显示射程环（细环）、落点 AoE 圈（范围型技能；亚瑟 E 等带落点 AoE 的位移）与方向线（指向型技能），松开施放、右键取消；右下技能图标高亮并在技能区上方显示“Q · 技能名 · 松开施放 / 右键取消”。**技能指示器为范围/落点/方向示意**，按技能数据中的 `range`、`vfx.radius` 与 `dash` 生成，不保证与每个技能的命中判定逐像素一致。
- **推荐出装**：`src/game/data/build.ts` 的 `recommendedBuildState(heroId, items, gold)` 统一计算顺序、已拥有、下一件、缺额、可购买、背包满与已集齐；商店右栏、HUD 快捷购买、模拟层自动购买与单测共用同一逻辑。商店推荐面板与选人/图鉴均标出 1–6 顺序。
- **图标与头像**：`scripts/game-icons/selection.json` 记录 115 个图标与用法的映射，`src/ui/gameIcons.ts` 提供强类型映射与 `gameIconSvg()`，`src/ui/gameIcons.generated.ts` 内联 SVG；英雄头像由 `scripts/render-hero-portraits.mjs` 从现有 3D 模型渲染为 256×256 透明 WebP。署名与许可见 [docs/icon-credits.md](./docs/icon-credits.md) 与 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
- **结算**：胜/负标题与用时、MVP（透明评分公式）、双方 10 人数据表（KDA / 补刀 / 金币 / 伤害 / 承伤 / 治疗 / 出装）、再来一局、返回大厅。
- **加载与自适应性能**：进入对局时显示分阶段加载遮罩并预热全图场景/实体着色器；渲染器、几何/材质缓存与着色器程序跨局复用。首次冷编译 + 全图实体预热约 10–12 秒，重新开局/返回大厅再开约 2 秒；开局 5 秒后若连续约 1.5 秒平均 FPS < 35，自动降低一档画质并提示，手动改回后本局不再自动调整，`?autoQuality=0` 可关闭。

更多规则细节见 [玩法设计文档](./docs/design/game-design.md)。

---

## 🧱 技术栈与架构

| 层 | 技术 | 说明 |
|---|---|---|
| 构建 / 语言 | **Vite 8** + **TypeScript 6**（strict） | 纯 ESM；`tsc --noEmit` 类型检查；ES2022 产物。 |
| 3D 渲染 | **Three.js 0.188** | WebGLRenderer、EffectComposer、UnrealBloomPass、自定义晕影 Pass、PBR + 自写 rim-light、Canvas 生成贴图、SkinnedMesh、程序化地形 / 植被 / 建筑 / 角色 / VFX。 |
| UI | **纯 DOM + CSS** | 无前端框架；`src/ui/**` 负责菜单、选人、HUD、商店、计分板、暂停、结算、弹窗；小地图为独立 Canvas。图标为内联 SVG（Game Icons，CC BY 3.0）+ 原创线性功能图标；英雄头像为 3D 模型渲染的 WebP。 |
| 模拟层 | **自研确定性 5v5 MOBA** | 纯 TypeScript，固定步长 1/30s、子步细分、种子 RNG；不依赖 DOM / Three.js；A* 寻路、技能处理器、事件队列、快照。 |
| AI | 自研 Bot 框架 | 每英雄一个 Bot + 队伍协调器；只通过模拟层公开 API 操作；三档难度。 |
| 音频 | **Web Audio API** | 32 种合成音效 + 4 套程序化情绪音乐；无音频文件。 |
| 测试 | **Vitest 5** + **Playwright 1.66** | 单元测试（node 环境）+ 生产构建端到端（默认 Chromium + SwiftShader；可选 ANGLE 硬件 GPU）。 |
| CI / 部署 | **GitHub Actions** + **GitHub Pages** | lint → typecheck → unit → build → Playwright；`deploy.yml` 构建并发布 Pages。 |

**核心设计**：模拟层是唯一事实来源，渲染层 / UI / AI / 音频全部通过 `MatchSimulation` 公开接口与 `SimEvent` 协作；表现层不修改游戏状态。数据（英雄 / 装备 / 铭文 / 地图 / 常量）集中在 `src/game/data/**`。

```
输入 InputManager ──▶ main.ts 主循环 ──▶ MatchSimulation（固定 1/30s 步进）──▶ SimEvent 队列
                          │                     ▲          │
                          │                     │          ├─▶ GameRenderer（Three.js / VFX）
                          │                AIController ───┘          ├─▶ UI HUD（DOM / 小地图 / 伤害数字）
                          │                     （9 bots）            └─▶ AudioManager（WebAudio）
                          └────────────── 快照 getSnapshot() @ ~12.5Hz ──▶ HUD / 计分板 / 结算
```

- 架构、数据流、事件、性能与扩展指南：[docs/design/architecture.md](./docs/design/architecture.md)
- 代入式数值、对局规则与操作设计：[docs/design/game-design.md](./docs/design/game-design.md)
- 美术方向、配色、模型/VFX/画质分级：[docs/design/art-direction.md](./docs/design/art-direction.md)
- 数值基线与平衡取舍：[docs/design/balance.md](./docs/design/balance.md)
- 测试、CI 与验收：[docs/design/testing.md](./docs/design/testing.md)
- 部署、环境与排障：[docs/design/deployment.md](./docs/design/deployment.md)
- 现状、限制与路线图：[docs/design/roadmap.md](./docs/design/roadmap.md)

---

## ✅ 测试与 CI

[![CI](https://github.com/tangkris1101-alt/wangzhe-arena/actions/workflows/ci.yml/badge.svg)](https://github.com/tangkris1101-alt/wangzhe-arena/actions/workflows/ci.yml)

| 检查 | 结果（2027-01-01） |
|---|---|
| `npm run lint` | 通过：0 errors，38 warnings（未使用变量等非阻断告警；随代码清理递减）。 |
| `npm run typecheck` | 通过。 |
| `npm run test` | **125 / 125 通过**：`sim.test.ts` 78、`ai.test.ts` 13、`data.test.ts` 14、`aim.test.ts` 7、`lineup.test.ts` 4、`healing.test.ts` 5、`audio.test.ts` 4（约 29–47 秒，视机器负载）。 |
| `npm run build` | 通过：121 模块；产物约 2.20 MB（`three` 619.96 kB / 154.09 kB gzip、`index` 1,208.78 kB / 385.27 kB gzip、CSS 207.33 kB / 37.72 kB gzip、10 张头像 WebP 约 166 kB）。 |
| `npx playwright test` | **3 / 3 通过**（约 4.7 分钟：56.6s + 2.8m + 55.8s；Chromium headless + SwiftShader，生产构建 preview；含图标/头像、推荐出装、快捷/自动购买、自动普攻、瞄准/取消、信号、目标面板、HUD 技能弧与回血/暂停静音断言）。 |
| `npm run test:e2e:gpu` | **3 / 3 通过**（本机 RTX 3070 + ANGLE D3D11；25.2s + 32.3s + 13.3s = 70.8s；含加载遮罩、重开、大厅再开局、图标/头像、推荐出装与自动普攻、瞄准/信号/目标面板、HUD 技能弧、回血飘字与暂停静音断言；测试内断言 WebGL 确为硬件渲染）。 |
| GitHub Actions CI | **全绿**：[GitHub Actions CI](https://github.com/tangkris1101-alt/wangzhe-arena/actions/workflows/ci.yml)。 |
| 在线部署验证 | 通过：菜单 → 选人 3D 预览 → 对局（10 英雄 / 18 塔）→ 胜利结算，0 console error。 |

**CI 工作流**（[`.github/workflows/ci.yml`](./.github/workflows/ci.yml)）：`npm ci` → `lint` → `typecheck` → `test` → `build` → 安装 Chromium → `npx playwright test`；上传 Playwright 报告与 `dist` 产物（14 天）。**部署工作流**（[`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml)）：push 到 `main` 或手动触发，构建后发布到 GitHub Pages。

E2E 覆盖：菜单 / 图鉴 / 玩法说明 / 设置开关、选人（妲己 + 实时阵容 + 3D 预览挂载）、开局 10 英雄/18 塔/10 野怪/2 水晶、加载遮罩显示并在对局就绪后隐藏、商店购买、暂停/恢复、Tab 计分板、WASD 移动、右键移动、回城、技能释放、左键普攻造成伤害、投降 → 失败结算 → 返回大厅、`debugWin('blue')` → 胜利结算 → 再来一局 → 暂停返回大厅 → 大厅再次开局（复用渲染器）；v1.1.0 起还断言各屏图标 SVG 和 10 张头像加载；v1.2.0 起追加断言设置中的自动普攻/自动购买开关、推荐出装 6 步顺序与高亮、商店一键购买下一件、自动购买按顺序成交、HUD 快捷购买/自动普攻开关、关闭自动普攻后射程内不再掉血、重开后状态复位；v1.3.0 起追加断言指南 12 键位、按住技能瞄准/松开施放/右键取消、小地图左键进攻/右键撤退、`G` 请求集合、悬停目标面板、重开后信号/瞄准/目标面板复位；v1.3.1 起断言右下技能弧（Q/E/R/F 相对普攻键的弧线几何与命中区域）、底部控制台不再含技能/血条/蓝条、操作提示位于小地图上方且不与技能区/控制台重叠；新增 `feedback.spec.ts` 用 Web Audio 拓扑探针验证**泉水回血 `+N` 飘字**（不增加治疗统计、不触发治疗音效）与**Esc/商店/Tab/设置/返回大厅各暂停态音乐完全静音并在恢复后重播**；头顶 2D UI 断言画布存在、覆盖战斗画面、不拦截鼠标且实际绘制出像素；并断言 **0 pageerror / 0 console.error**。测试细节与手工验收清单见 [测试文档](./docs/design/testing.md)。

**GPU 测试路径**：`npm run test:e2e:gpu` 使用 [`playwright.gpu.config.ts`](./playwright.gpu.config.ts)，以 ANGLE（Windows 为 D3D11）调用本机 GPU 跑同一套用例，并读取 `WEBGL_debug_renderer_info` 断言不是 SwiftShader/llvmpipe；日志会打印实际渲染器。GitHub 托管的 CI runner 没有 GPU，因此默认 `npx playwright test` 仍固定 SwiftShader 验证软件回退路径，CI 保持全绿。

> ⚠️ 默认 E2E 使用 SwiftShader 软件渲染，资源占用较高；本地重跑时建议不要与截图 / 其他浏览器任务并发，CI 已配置 2 次重试与 300s 用例超时。有独立显卡时可用 `npm run test:e2e:gpu`（空闲约 40–60 秒，冷编译或并发负载下可能到 1–2 分钟）。

---

## 📁 目录结构

```text
.
├─ src/
│  ├─ main.ts                 # 宿主应用：主循环、输入、AI、渲染/UI/音频装配、调试 API
│  ├─ game/
│  │  ├─ data/                # 单一事实来源：英雄/装备/推荐出装(build.ts)/瞄准(aim.ts)/称号(titles.ts)/铭文/地图/常量/阵容
│  │  ├─ sim/                 # 确定性模拟层（match.ts、skills.ts、nav.ts、ai/**、types.ts）
│  │  ├─ render/              # Three.js：renderer、world、camera、vfx、showcase、models/**
│  │  ├─ audio.ts             # Web Audio 合成音效与音乐
│  │  └─ input.ts             # 键鼠输入
│  ├─ ui/                     # 纯 DOM/CSS UI（menu、heroSelect、hud、hudShop、hudScoreboard、postgame…）
│  │  ├─ art.ts               # 头像/徽章渲染入口、原创线性图标、印章、纹样
│  │  ├─ gameIcons.ts         # 10 组 / 115 个 Game Icons 强类型映射 + gameIconSvg()
│  │  └─ gameIcons.generated.ts # 自动生成的内联 SVG 数据（勿手改）
│  ├─ assets/heroes/          # 10 张 256×256 透明 WebP 英雄头像（3D 模型渲染）
│  └─ styles/                 # 9 个 CSS（主题、菜单、选人、HUD、叠层、结算等）
├─ tests/
│  ├─ unit/                   # Vitest：sim / ai / data / aim / lineup / healing / audio（125 项）
│  └─ e2e/                    # Playwright：game.spec.ts（2 个主流程用例）+ feedback.spec.ts（回血/暂停静音反馈用例）
├─ scripts/                   # 截图、在线验证、smoke、性能基准、图标拉取、头像棚拍
│  ├─ game-icons/             # 图标选择清单 selection.json + 作者目录 authors.json
│  ├─ fetch-game-icons.mjs    # 拉取/校验/生成图标数据与 docs/icon-credits.md
│  └─ render-hero-portraits.mjs # 3D 模型头像渲染 + 接触表
├─ docs/
│  ├─ design/                 # 架构 / 玩法 / 美术 / 平衡 / 测试 / 部署 / 路线图（本套设计文档）
│  ├─ research/               # 官方玩法、地图、英雄、参考链接、开源许可研究
│  ├─ icon-credits.md         # Game Icons 逐项署名（自动生成）
│  └─ screenshots/            # README 与文档使用的 8 张截图
├─ public/favicon.svg
├─ .github/workflows/         # ci.yml（门禁）、deploy.yml（Pages）
├─ index.html                 # 入口（含启动屏）
├─ CONTRIBUTING.md / LICENSE / THIRD_PARTY_NOTICES.md
├─ vite.config.ts / vitest.config.ts / playwright.config.ts / playwright.gpu.config.ts / tsconfig.json / eslint.config.js
└─ package.json
```

核心源码约 6.8 万行（`src/` 下 92 个 TS 文件 57,341 行（含 742 行自动生成的图标数据）+ 9 个 CSS 11,390 行，含注释与数据；`tests/` 另有 4,615 行）；其中模拟层约 1.2 万行、渲染层约 3.2 万行、UI 约 0.73 万行、数据约 0.3 万行。

---

## 📚 文档索引

完整索引见 **[docs/README.md](./docs/README.md)**。常用入口：

| 文档 | 内容 |
|---|---|
| [架构设计](./docs/design/architecture.md) | 技术栈、模块解耦、数据流、事件系统、固定步长、AI/渲染/VFX/音频、扩展方式 |
| [玩法设计](./docs/design/game-design.md) | 5v5 规则、地图、兵线、野区、Boss、塔与水晶、经济、英雄、操作、界面、AI、胜负 |
| [美术方向](./docs/design/art-direction.md) | 视觉基调、配色、模型规范、三档画质、VFX/后处理、截图说明 |
| [数值平衡](./docs/design/balance.md) | 英雄属性/技能/装备/经济/塔/野区基线、平衡取舍与已知偏差 |
| [测试与验收](./docs/design/testing.md) | 单元/E2E 明细、CI 工作流、手工验收清单、性能与兼容性 |
| [部署运维](./docs/design/deployment.md) | GitHub Actions/Pages、本地运行、构建产物、故障排查 |
| [路线图](./docs/design/roadmap.md) | 已完成、已知限制、后续扩展（召唤师技能、迷雾、联机等） |
| [资料研究](./docs/research/README.md) | 官方玩法 / 地图 / 英雄 / 参考链接 / 开源许可研究（原型对照，非最终实现口径） |
| [图标署名](./docs/icon-credits.md) | Game Icons（CC BY 3.0）逐项署名：8 位作者、115 个图标的用途与来源页 |
| [贡献指南](./CONTRIBUTING.md) | 本地开发、目录约定、提交前检查、内容与版权 |

> **口径说明**：`docs/research/**` 是项目早期的官方原型研究与设计基线记录（部分描述如“倒计时阶段”“AI 不做全图透视”为早期设想）；`docs/design/**` 与根 README 记录**当前代码的真实实现**。若三者不一致，以 `src/game/data/**` 与 `src/game/sim/**` 为准。

---

## ⚡ 性能与兼容性

- **目标平台**：桌面版现代浏览器（Chrome / Edge 优先，需 WebGL 2 与硬件加速）；Firefox 理论可用但未纳入 CI 自动化；移动端触控尚未实现（见 [路线图](./docs/design/roadmap.md)）。
- **画质分级**：流畅（pixelRatio 0.65、粒子 32%、草 25%、无阴影/Bloom/点光、低画质装饰裁剪）、均衡（1.25、阴影+Bloom）、极致（2.0、阴影+Bloom）；自动检测 SwiftShader / llvmpipe 等软件渲染器并降为“流畅”，软件渲染低画质进一步以 0.4875× 渲染 3D（DOM HUD 仍为原生分辨率）。
- **性能优化**：相机距离裁剪（>62 格隐藏实体视图与头顶锚点）、低画质隐藏树冠高光/芦苇/野花/蘑菇/灌木/卵石/路缘石等实例化装饰、模拟追帧（最多 12 步/帧、累加器上限 0.75s）；每队小兵上限 45、弹道上限 160、区域效果上限 80；HUD 快照 12.5 次/秒；几何按（英雄, 队伍）缓存共享；头顶 UI 改为独立 2D 覆盖层（每帧在 DPR 画布上矢量重绘，不再为每个单位创建/更新 3D 血条网格与 CanvasTexture 标签，也不占 3D draw call）；首波小兵分批创建（每帧 4 个，避免 24 个模型/材质同帧涌入）；加载阶段对**全图实体**（红方英雄、18 塔、水晶、野怪、双 Boss）做一次隐藏预热；对象统一 `dispose()`。
- **启动与重开**：进入对局先显示加载遮罩并分阶段构建场景；首局冷编译 + 全图实体预热在 RTX 3070 上约 **10–12 秒**，期间有进度与动画，不再无反馈冻结；随后世界、几何缓存、着色器程序与预热模型停留复用，**再来一局/返回大厅再开约 2 秒**（原来每次重建场景约 8 秒）。
- **移动区域卡顿优化（v1.0.2）**：此前预编译只覆盖出生点附近；玩家首次走到河道/红方基地/野区时，红方英雄、防御塔、野怪与 Boss 才首次编译着色器并上传几何/纹理，实测出现 **267–612ms 卡死**。现在加载时把全部 40 个实体视图（10 英雄 + 18 塔 + 2 水晶 + 10 野怪）强制预热后再恢复可见性/裁剪；4K 画布瞬移遍历全图实测 **60.2 fps**、首帧后无 >40ms 长帧（修复前同测试 45.9 fps、最长 612ms）。
- **首波卡顿优化**：预热阶段创建并保留隐藏的小兵与投射物/区域材质样本，覆盖首波与首次技能所需材质；首波卡顿从实测 **0:10 约 783ms + 0:20 约 200ms** 降至单次 **约 50–83ms**；同时把「全军出击」等公告横幅的动画从 `filter: blur` / `letter-spacing` 改为仅 `transform/opacity`（避免首次出现时整屏重绘卡顿）。
- **GPU 实测（RTX 3070 · ANGLE D3D11）**：1440×900 极致在空闲环境复测 **59.2–59.6 fps**（p95 16.7–16.8ms、模拟速度 1.00×；此前测得 55.5 fps）；v1.1.0 接入图标/头像后同条件复测 **59.91 fps / 16.7ms / 1.00×**（整帧 1,231 draw calls / 1,462,442 三角）；v1.3.0 复测 **59.9 fps / 16.7ms / 1.00×**（1,231 calls / 1,462,291 三角）；v1.3.1 复测 **59.92 fps / 16.7ms / 1.00×**（1,194 calls / 1,462,454 三角、几何 2,052、纹理 78）。1080p 极致 56.5 fps、1440×900@2× 像素比 56.4 fps（前次实测）；均衡/流畅 55.8/57.5 fps（前次）。同机若有视频渲染、编译、远程桌面或其它 3D 任务抢占 GPU/CPU，帧率会明显下降（诊断中同机其它任务曾把平均帧率压到约 27 fps、重度占用时更低），卡顿时请先检查后台负载。运行 `npm run bench:gpu`（自动加 `?autoQuality=0` 固定档位）；`--quality=low|medium|high` 切换档位，`BENCH_DPR=2` 测高 DPI。
- **GPU E2E**：`npm run test:e2e:gpu` 在 RTX 3070 上 **3 / 3 通过**，测试内断言 WebGL 为 NVIDIA D3D11 硬件渲染；用例覆盖加载遮罩、休息室重开、大厅再次开局、图标 SVG 与头像加载、v1.2 推荐出装/自动购买/自动普攻、v1.3 瞄准/取消/信号/目标面板、v1.3.1 HUD 技能弧布局，以及 `feedback.spec.ts` 的泉水回血 `+N` 与各暂停态音乐静音；v1.3.1 本轮 25.2s + 32.3s + 13.3s（合计 70.8 秒；套件约 1.2 分钟），冷编译或并发负载下 1–2 分钟。CI 的托管 runner 无 GPU，仍以 SwiftShader 验证回退路径。
- **自适应画质**：开局 5 秒后若连续约 1.5 秒平均 FPS < 35，自动按「极致 → 均衡 → 流畅」降一档并提示；在设置中手动改回后本局不再自动调整（避免反复横跳），`?autoQuality=0` 可完全关闭。阈值与实现见 [testing.md](./docs/design/testing.md)。
- **软件渲染 A/B**：`node scripts/benchmark.mjs`（1440×900、SwiftShader、low）实测：优化前 1.66 fps / 帧耗时 602ms / 模拟速度 0.44×；优化后 **2.7–2.9 fps / 345–365ms / 0.92–0.94×**（帧耗时约 -40%～-43%，模拟速度约翻倍）。软件渲染仅用于回退验证与 A/B 参考，不代表真实 GPU 性能。
- **渲染统计**：全场景含 10 英雄（每位 1.7–2.6 万三角）、6 类野怪、3 级塔 ×2、4 类小兵 ×2、2 水晶与地形/植被；实例化批量绘制（草/花/碎石/树等）。整帧多 pass 实测：极致约 1,246–1,258 draw calls / 147 万三角（含 2048 阴影与 Bloom），流畅约 661–666 calls / 51 万三角；可用 `getAppState().fps`、`loop`、DevTools 与 `scripts/benchmark.mjs` 观测。
- **构建体积（v1.3.1）**：约 2.20 MB（`three` 619.96 kB / gzip 154.09 kB、应用 JS 1,208.78 kB / gzip 385.27 kB、CSS 207.33 kB / gzip 37.72 kB、10 张头像 WebP 约 166 kB；JS+CSS gzip 合计约 577 kB）；无 sourcemap；`three` 单独分包。图标内联使应用 JS 增加约 166 kB（gzip +76.7 kB），10 张头像另计 166 kB；v1.2 推荐出装/HUD 辅助条增约 14 kB JS 与 11.7 kB CSS，v1.3 瞄准/信号/目标面板/连杀再增约 13.8 kB JS 与 4.3 kB CSS；v1.3.0 之后（含头顶 2D 信息层、移动平滑、回血/暂停静音与 v1.3.1 技能弧/精简控制台）主 JS +6.38 kB（gzip +3.00 kB）、CSS +0.63 kB（gzip +0.10 kB）；均只影响首次下载与界面渲染，不进每帧 3D 管线。
- **v1.3 增量开销**：技能预览仅新增 3 个常驻 mesh（瞄准时才可见），无每帧几何分配；目标面板只在悬停目标变化或 12.5Hz 快照内容变化时更新 DOM；小地图信号最多 8 条、在既有 ~20fps Canvas 循环绘制；`getLastPing()` 为 O(1) 读取，Bot 每 0.3s 思考时调用一次。GPU 基准与 v1.2 同档（59.9 fps / 16.7ms / 1.00×）。

---

## ⚠️ 已知限制

| 限制 | 说明 |
|---|---|
| 单机 5v5 | 无联机、无服务器、无账号；队友与对手均为 AI。 |
| 无召唤师技能 | 仅保留回城（4s 引导 / 8s 冷却）；无闪现、惩击、终结等。 |
| 无战争迷雾 / 视野 | 没有草丛与守卫；AI 直接读取全图状态，不做信息限制。 |
| 移动端未适配 | 桌面键鼠优先，触控与手柄未实现。 |
| AI 近似 | 会分路、补刀、刷野、控龙、团战与推进，但偶有近似操作（如刺客走位不够绕地形、团战判断基于启发式）。 |
| 自动普攻边界 | 只攻击射程内目标，**不会自动追击**射程外敌人；移动、施法、引导、回城、被硬控时不会触发；泉水内不触发；可随时关闭。 |
| 推荐出装固定 | 按英雄预设的 6 件顺序（`heroes.ts` 的 `recommendedItems`），不随分路、对局局势或敌方阵容变化；无合成树，需按整件价格购买。 |
| 自动购买默认关闭 | 开启后金币一够就买下一件，不判断局势（例如是否为保命装/是否需要留钱）；可在商店或设置中随时开关。 |
| 技能指示器近似 | 射程/落点/方向来自 `SkillDef.range`、`vfx.radius` 与 `dash`；鲁班 E 等锥形/持续型技能只显示射程环 + 方向线，不是逐像素命中范围；自身技能即时施放，不进入瞄准态。 |
| 信号范围 | 信号是单机队伍沟通：AI 队友只对最近 4 秒内的队友信号做限时移动响应（回城、低血、紧急守家优先，不冲敌方泉水）；不保证像真人一样执行战术。 |
| 目标面板 | 仅在鼠标悬停存活敌方英雄时出现；不提供锁定/切换目标，不显示敌方技能冷却。 |
| 简化系统 | 装备无合成树、铭文为 5 套预设、无 Ban/Pick / 排位 / 赛季 / 回放；英雄 4 主动为原创改编（官方多数为 3 主动）。 |
| 名称与 IP | 英雄名、技能名、地图名沿用《王者荣耀》原型，仅作非官方同人学习用途；代码、3D 模型与程序化美术为原创，UI 图标来自 Game Icons（CC BY 3.0）并署名。 |
| 浏览器与 GPU 覆盖 | 自动化仅覆盖 Chromium；GPU 实测仅在 RTX 3070（ANGLE D3D11）完成，Safari / Firefox、集显与移动端未做系统性能认证。 |
| 共享/远程环境 | 帧率对同机后台 GPU/CPU 任务与远程桌面串流敏感；自动降档只看本机 FPS，无法区分是游戏负载还是远程/抢占造成，且会写入设置持久化（可手动改回或 `?autoQuality=0` 关闭）。 |
| 首次加载 | 首次进入对局需编译并预热全图着色器/材质（约 10–12 秒）；这期间显示加载遮罩而非卡死，之后重开与再次进入复用缓存（约 2 秒）。 |

详细取舍与后续规划见 [路线图](./docs/design/roadmap.md) 与 [平衡文档](./docs/design/balance.md) 的“已知偏差”部分。

---

## 🤝 参与贡献

欢迎提交 Issue / PR：修复缺陷、改进 AI、补充测试、完善文档或提出新英雄/新机制建议。开始前请阅读 [CONTRIBUTING.md](./CONTRIBUTING.md)。

- 保持模拟层与渲染层解耦：玩法规则写入 `src/game/sim/**`，表现层只读取状态与消费 `SimEvent`。
- 不要提交来自《王者荣耀》客户端或其他商业游戏的提取素材（模型、贴图、音频、字体）。
- 提交前至少运行：`npm run check` 与 `npx playwright test`；涉及数值变更时同步更新 [balance.md](./docs/design/balance.md)。
- 推荐 Conventional Commits：`feat:` / `fix:` / `docs:` / `test:` / `ci:` / `chore:`。

---

## 许可与非官方声明

- **代码许可**：本项目代码以 **MIT License** 发布，见 [LICENSE](./LICENSE)。
- **运行时依赖**：仅 `three.js`（MIT）；开发与测试依赖（Vite、TypeScript、Vitest、Playwright、ESLint 等）见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) 与 `package-lock.json`。
- **UI 图标与头像**：界面中 115 个图标来自 [Game Icons](https://game-icons.net)（CC BY 3.0，8 位作者），以 `currentColor` 内联 SVG 重新着色/缩放；完整署名见 [docs/icon-credits.md](./docs/icon-credits.md)。10 张英雄头像由本项目 3D 模型渲染生成，属于项目原创美术。
- **其余美术与音频**：除上述 UI 图标外，所有 3D 模型、贴图、特效、音效与音乐均由本仓库代码程序化生成（Three.js 几何/材质、Canvas 纹理、Web Audio 合成），**不包含**第三方或官方模型/贴图/音频素材；UI 使用系统字体。
- **第三方署名义务**：使用或再分发本项目时，请保留 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) 与 [docs/icon-credits.md](./docs/icon-credits.md) 中的 Game Icons 署名与 CC BY 3.0 许可说明。
- **非官方声明**：本项目与腾讯公司、天美工作室群及《王者荣耀》官方没有任何关联，也未获其授权或认可。“王者荣耀”“王者峡谷”及部分英雄名称、技能名称、地图与玩法概念源自《王者荣耀》，其知识产权归原权利人所有；本项目仅用于学习、研究与交流，不用于商业发行。如权利人认为名称或引用方式不妥，请联系仓库维护者调整或下架。
- 外部研究资料链接见 [docs/research/references.md](./docs/research/references.md)，其内容与许可归各自权利人所有。

---

## 🙏 致谢

- [Three.js](https://threejs.org/) — WebGL 渲染、后处理与动画基础（MIT）
- [Game Icons](https://game-icons.net) 的 Lorc、Delapouite、Skoll、Carl Olsen、Sbed、Willdabeast、Zeromancer、Caro Asercion — 界面图标（CC BY 3.0 / CC0；见 [icon-credits.md](./docs/icon-credits.md)）
- [Vite](https://vite.dev/)、[TypeScript](https://www.typescriptlang.org/)、[Vitest](https://vitest.dev/)、[Playwright](https://playwright.dev/) — 构建、类型、单测与端到端测试
- [ESLint](https://eslint.org/)、[typescript-eslint](https://typescript-eslint.io/) — 代码质量
- GitHub Actions / GitHub Pages — CI 与静态托管
- 《王者荣耀》及其英雄、地图与玩法设计带来的原型启发；除 Game Icons 图标外，本项目代码、3D 模型、程序化美术、音频与文案均为原创实现

---

<p align="center">
  <b>王者峡谷 · 重燃</b> · HONOR ARENA: REFORGED · v1.3.1<br/>
  执刃入峡谷，以荣耀之名，重燃这一局。<br/>
  <sub>非官方同人作品 · 与腾讯及《王者荣耀》官方无关 · 原创代码与程序化美术 · 图标 Game Icons (CC BY 3.0) · 仅供学习交流</sub>
</p>
