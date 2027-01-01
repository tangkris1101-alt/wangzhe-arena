# 文档中心 · Documentation

> **项目**：王者峡谷 · 重燃（Honor Arena: Reforged）  
> **版本**：v1.3.1（2027-01-01）  
> **仓库**：[github.com/tangkris1101-alt/wangzhe-arena](https://github.com/tangkris1101-alt/wangzhe-arena)  
> **在线试玩**：[tangkris1101-alt.github.io/wangzhe-arena](https://tangkris1101-alt.github.io/wangzhe-arena/)

---

## 1. 先看哪里

| 你的目的 | 推荐阅读 |
|---|---|
| 直接开玩 / 了解项目全貌 | 根目录 [README.md](../README.md) |
| 了解怎么玩、规则与数值 | [玩法设计](./design/game-design.md) · [数值平衡](./design/balance.md) |
| 了解代码架构与扩展方式 | [架构设计](./design/architecture.md) · [UI 层 README](../src/ui/README.md) · [模拟层 README](../src/game/sim/README.md) |
| 了解美术/模型/特效/音频 | [美术方向](./design/art-direction.md) · [交付截图](./screenshots/) |
| 查看图标来源与逐项署名 | [图标署名清单](./icon-credits.md) · [美术方向 §8](./design/art-direction.md#8-界面视觉) |
| 跑测试、CI、验收 | [测试与验收](./design/testing.md) · [贡献指南](../CONTRIBUTING.md) |
| 部署、排障、线上状态 | [部署运维](./design/deployment.md) |
| 后续计划与已知限制 | [路线图](./design/roadmap.md) |
| 官方原型研究、参考链接 | [资料研究](./research/README.md) |

---

## 2. 文档分层与权威顺序

1. **代码与数据（最高）**：`src/game/data/**`、`src/game/sim/**`、`src/main.ts`、`.github/workflows/**`。
2. **设计文档（`docs/design/**`）**：记录当前实现的架构、玩法、美术、数值、测试与部署；与代码不一致时以代码为准。
3. **研究文档（`docs/research/**`）**：项目早期对《王者荣耀》官方原型、地图、英雄与参考链接的调研；部分内容为早期设计设想，不代表最终实现口径。
4. **README**：面向访客的概览与入口；关键事实应与设计文档/代码保持一致。

> 口径差异示例：研究文档可能提到“倒计时阶段”“AI 不做全图透视”等早期设想；当前实现为 `phase='playing'` 直接开局、无战争迷雾（AI 可读全图）。以设计文档/代码为准。

---

## 3. 设计文档（`docs/design/`）

| 文档 | 内容 |
|---|---|
| [architecture.md](./design/architecture.md) | 技术栈、模块边界、Mermaid/ASCII 数据流、模拟层、AI、渲染/VFX、UI 暂停语义、WebAudio、调试 API、扩展指南、性能与技术债 |
| [game-design.md](./design/game-design.md) | 设计目标、对局生命周期、地图/时间轴、兵线/塔/水晶/野区/Boss、经济/成长、10 英雄、操作、界面、AI、胜负与设计边界 |
| [art-direction.md](./design/art-direction.md) | 视觉定位/色板、渲染栈、10 英雄/6 野怪/3 级塔/4 类小兵/水晶/场景、VFX/后处理、UI 图标与英雄头像、音频、画质分级与性能、截图说明 |
| [balance.md](./design/balance.md) | 战斗公式/上限、英雄基线/成长、技能规律与连招、24 件装备、铭文、经济/塔/野区、AI 节奏观察、已知偏差、调参清单 |
| [testing.md](./design/testing.md) | 测试策略、125 项单测明细、3 项 E2E 步骤、GPU E2E/基准实测、加载/重开与首波优化、图标/头像验收（§6.5）、推荐出装与自动普攻验收（§6.6）、瞄准/信号/多杀/目标面板验收（§6.7）、王者式 HUD 技能弧验收（§6.8）、自适应画质、CI 工作流、手工验收清单、测试债 |
| [deployment.md](./design/deployment.md) | 线上状态、CI/Pages 架构、本地命令/URL 参数、构建产物、Pages 配置/发布/回滚、上线检查、验证、排障、隐私 |
| [roadmap.md](./design/roadmap.md) | 已完成、已知限制、P1/P2/P3 路线、性能与测试后续、发布检查清单、参与方式 |
| [icon-credits.md](./icon-credits.md) | Game Icons（CC BY 3.0）逐项署名：8 位作者、115 个图标的用途与来源页 |

---

## 4. 研究文档（`docs/research/`）

| 文档 | 内容 |
|---|---|
| [README.md](./research/README.md) | 研究索引、关键数字、链接核验状态、键位同步与最终落地记录 |
| [gameplay.md](./research/gameplay.md) | 《王者荣耀》核心玩法/对局流程、经济经验、装备/铭文/召唤师技能、与本项目取舍对照 |
| [map.md](./research/map.md) | 官方王者峡谷结构、160×160 坐标映射、三路/基地/18 塔/8 营地+2 Boss/116 障碍、ASCII 地图 |
| [heroes.md](./research/heroes.md) | 10 位英雄定位/属性/技能/被动/推荐/原型对照与原创改编点；键位 Q/E/R/F 映射 |
| [references.md](./research/references.md) | 115 个唯一外部 URL：官方/社区/视频/图片/开源/素材，含核验标记与风险 |
| [open-source.md](./research/open-source.md) | 依赖许可、参考 MOBA 项目许可、CC0/开放素材、许可兼容性与合规清单 |

---

## 5. 交付截图（`docs/screenshots/`）

截图由 `scripts/capture-screenshots.mjs` 在 1440×900、`?quality=high&autoQuality=0` 下从最终生产构建自动拍摄；v1.1.0 起全部界面使用 SVG 图标与 3D 模型渲染头像；v1.2.0 起 HUD 含自动普攻/快捷购买辅助条、商店含推荐出装面板，选人与图鉴的推荐装带 1–6 顺序；v1.3.0 起操作提示新增 `G` 信号、指南含按住瞄准/右键取消/小地图信号；v1.3.1 起对局截图使用**右下技能弧 + 精简底部控制台**（无底部血蓝条，操作提示在小地图上方），商店/菜单/选人等界面不变。

| 文件 | 内容 |
|---|---|
| [menu.png](./screenshots/menu.png) | 主菜单 · 后羿 3D 展示台 |
| [hero-select.png](./screenshots/hero-select.png) | 英雄选择 · 妲己 3D 预览 + 实时阵容 |
| [game-start.png](./screenshots/game-start.png) | 开局 · 蓝方基地与三路/塔 |
| [gameplay.png](./screenshots/gameplay.png) | 对局 0:40 · 中路/河道/兵线/英雄/技能环 |
| [shop.png](./screenshots/shop.png) | 峡谷商店 · 24 件装备 + 右侧推荐出装（6 步顺序 / 一键购买 / 自动购买开关） |
| [codex.png](./screenshots/codex.png) | 英雄图鉴 · 后羿 |
| [pause.png](./screenshots/pause.png) | 暂停菜单 |
| [postgame.png](./screenshots/postgame.png) | 结算 · 胜利/MVP/双方数据表 |

---

## 6. 当前核验状态（2027-01-01）

| 检查 | 状态 |
|---|---|
| `npm run lint` | 通过（0 errors；非阻断 warning） |
| `npm run typecheck` | 通过（strict） |
| `npm run test` | 125 / 125 通过（sim 78、AI 13、data 14、aim 7、lineup 4、healing 5、audio 4） |
| `npm run build` | 通过（Vite 8 / TS 6 / Three 0.188）；121 模块、约 2.20 MB（含 10 张头像 WebP 约 166 KB） |
| `npx playwright test` | 3 / 3 通过（约 4.7 分钟：56.6s + 2.8m + 55.8s；Chromium headless + SwiftShader；含加载/重开/大厅再开局、图标/头像、推荐出装/自动普攻、瞄准/取消、信号与目标面板、HUD 技能弧与回血/暂停静音断言） |
| `npm run test:e2e:gpu` | 3 / 3 通过（RTX 3070 · ANGLE D3D11；25.2s + 32.3s + 13.3s = 70.8s；含加载遮罩、重开与大厅再开局、图标/头像、推荐出装/自动普攻、瞄准/信号/目标面板、HUD 技能弧、回血与暂停静音断言，断言硬件 WebGL） |
| 图标 / 头像 | 115/115 Game Icons（8 位作者）+ 10/10 头像；关键界面无文字占位；E2E 断言 SVG/图片加载；见 [testing.md §6.5](./design/testing.md#65-图标与头像体系验收v110) |
| 推荐出装 / 自动普攻 | 每英雄 6 件推荐装按顺序展示并支持一键购买；自动购买默认关闭、开启后按序成交；自动普攻默认开启、关闭后停止且手动普攻仍可用、泉水不触发；见 [testing.md §6.6](./design/testing.md#66-推荐出装与自动普攻验收v120) |
| 瞄准 / 信号 / 多杀 / 目标面板（v1.3.0） | 按住瞄准/松开施放/右键取消、HUD 瞄准提示与 3D 指示器；双杀→五杀与大杀特杀→超神播报；小地图左/右键与 `G` 信号 + 队友限时响应；悬停敌方目标面板；补刀金币飘字；见 [testing.md §6.7](./design/testing.md#67-瞄准信号多杀与目标面板验收v130) |
| HUD 技能弧 / 精简控制台（v1.3.1） | 被动 + Q/E/R/F 围绕右下角普攻键沿四分之一圆弧排布，三档宽度分级缩放；底部只保留身份/经验/装备/经济，**移除血蓝条**；操作提示在小地图上方；E2E 断言技能弧几何、无底部血蓝条、操作提示不重叠与按钮命中；见 [testing.md §6.8](./design/testing.md#68-王者式-hud-技能弧验收v131) |
| 回血飘字 / 暂停静音（v1.3.1） | 泉水、自然回复与霸者重装持续回血按 1 秒聚合为绿色 `+N`（实际恢复量、满血不出字、不触发治疗音效、不计入治疗统计）；Esc/商店/Tab/设置/返回大厅等任意暂停态下音乐完全静音，恢复后按当前情绪续播；见 [testing.md E2E 用例 3](./design/testing.md#3-端到端测试playwright) |
| GitHub Actions CI | 全绿（[CI 工作流](https://github.com/tangkris1101-alt/wangzhe-arena/actions/workflows/ci.yml)） |
| GitHub Pages | 已上线并通过 `scripts/verify-online.mjs` 验证 |
| GPU 高画质基准 | RTX 3070：1440×900 极致空闲复测 59.2–59.6 fps（p95 16.7–16.8ms）；v1.1.0 59.91 fps；v1.2.0 59.91 fps；v1.3.0 59.9 fps；v1.3.1 复测 **59.92 fps / 16.7ms / 1.00×**（1,194 calls / 1,462,454 三角、几何 2,052、纹理 78）；1080p 极致 56.5 fps（前次） |
| 启动/重开性能 | 首局冷编译 + 全图实体预热（含加载遮罩）约 10–12 秒；复用渲染器后重开/大厅再开约 2 秒；首波卡顿 783ms → 约 50–83ms |
| 跨区域移动 | 4K 画布瞬移遍历全图 60.2 fps，修复前 45.9 fps / 最长 612ms；修复后首帧外无 >40ms 长帧 |
| 低画质性能基准 | SwiftShader 1.66 → 2.74–2.9 fps（帧耗时 602 → 345–365ms，模拟速度 0.44×→0.92–0.94×） |

> **两种渲染路径**：CI 默认的 `npx playwright test` 固定 SwiftShader（GitHub 托管 runner 无 GPU），验证软件回退；`npm run test:e2e:gpu` 与 `npm run bench:gpu` 通过 `playwright.gpu.config.ts` / ANGLE 调用本机 GPU，并在脚本/测试中断言渲染器不是软件回退。完整环境、原始数据与口径见 [testing.md §6](./design/testing.md)。基准脚本：[scripts/benchmark.mjs](../scripts/benchmark.mjs)。  
> **负载口径**：帧率对同机其它 GPU/CPU 任务与远程桌面敏感；诊断期间同机其它渲染/编译任务曾使同一构建从约 59 fps 降到 27 fps 乃至更低。性能对比应以独占/空闲环境为准，并用 `?autoQuality=0` 固定画质档位。

---

## 7. 维护约定

- 改数值先改 `src/game/data/**`，再同步 `docs/design/balance.md`、`docs/design/game-design.md`、`docs/research/heroes.md` 与 README 中涉及的数字。
- 改控制/键位需同步 `src/game/input.ts`、`src/ui/hud.ts` 的 `DEFAULT_KEY_HINTS`、`docs/design/game-design.md` 操作表与 README 操作表。
- 改 UI/场景/模型后重拍 `docs/screenshots/` 并更新 `art-direction.md` 的截图说明。
- 改图标/头像：更新 `scripts/game-icons/selection.json` 与 `src/ui/gameIcons.ts`，运行 `node scripts/fetch-game-icons.mjs` 生成 `gameIcons.generated.ts` + `docs/icon-credits.md`；重拍头像用 `node scripts/render-hero-portraits.mjs`；保持 E2E 断言与 THIRD_PARTY_NOTICES 同步。
- 改脚本/CI/部署后更新 `docs/design/testing.md`、`deployment.md` 与 README 的测试表。
- 新增素材必须为原创/程序化或明确可再分发许可，并登记 `THIRD_PARTY_NOTICES.md`。
- 文档内相对链接与锚点需可解析；提交前可做一次链接扫描。

---

## 8. 许可与非官方声明

- 代码：[MIT License](../LICENSE)；运行时仅依赖 `three`（MIT）；UI 图标来自 Game Icons（CC BY 3.0，见 [icon-credits.md](./icon-credits.md)）；英雄头像由本项目 3D 模型渲染；其余美术/音频为程序化原创。
- 第三方组件：[THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md)。
- 非官方声明：本项目与腾讯公司、天美工作室群及《王者荣耀》官方无任何关联，未获授权或认可；“王者荣耀”“王者峡谷”及部分英雄/技能/地图名源自《王者荣耀》，知识产权归原权利人所有；仅用于学习、研究与交流，不用于商业发行。
