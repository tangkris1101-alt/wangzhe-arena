# 测试与验收 · Testing & QA

> **文档版本**：v1.3.1（2027-01-01）· 适用代码：`src/`、`tests/`、`.github/workflows/`  
> 相关：[架构](./architecture.md) · [玩法](./game-design.md) · [平衡](./balance.md) · [部署](./deployment.md) · [路线图](./roadmap.md)

---

## 1. 测试策略

```text
                 ┌──────────────────────────────────────────────┐
  手工/线上验收  │ scripts/verify-online.mjs · 8 张截图 · 人工清单 │  发布前 / 改动后
                 ├──────────────────────────────────────────────┤
  E2E（3 用例）  │ Playwright：生产构建 + Chromium（SwiftShader/GPU） │  CI + 本地 GPU 验收
                 ├──────────────────────────────────────────────┤
  单元测试（125）│ Vitest（node）：sim 78 · AI 13 · data 14 · aim 7 · lineup 4 · healing 5 · audio 4 │  CI + 本地
                 ├──────────────────────────────────────────────┤
  静态门禁       │ ESLint（0 error）· tsc --noEmit · vite build   │  CI + 本地
                 └──────────────────────────────────────────────┘
```

- **模拟层**是质量核心：规则、数值、确定性、AI 都可在 Node 中直接测试，不依赖浏览器与 GPU。
- **表现层**通过 E2E 与截图/人工验收覆盖；E2E 用调试 API 断言真实模拟状态，而不是只检查 DOM 文案。
- **真实 GPU 路径**：除默认 SwiftShader 门禁外，提供 `npm run test:e2e:gpu`（ANGLE 调用硬件 GPU）与 `npm run bench:gpu`，测试中断言 WebGL 渲染器不是软件回退，并记录 RTX 3070 实测帧率。
- **不夸大**：未建立自动覆盖率门禁、视觉回归对比或跨浏览器矩阵；这些在 §9 中列为已知测试债。

### 1.1 当前质量基线（2027-01-01 核验）

| 检查 | 命令 | 结果 | 证据 |
|---|---|---|---|
| Lint | `npm run lint` | ✅ 通过：**0 errors / 38 warnings**（未使用变量、`prefer-const` 等非阻断告警；随清理递减） | 本地运行；CI Lint 步骤通过 |
| 类型检查 | `npm run typecheck` | ✅ 通过（`tsc --noEmit`，strict） | 本地 + CI |
| 单元测试 | `npm run test` | ✅ **125 / 125**（7 文件；含新增 healing 5 + audio 4） | 本地 2027-01-01 复跑；CI Unit 步骤通过 |
| 构建 | `npm run build` | ✅ 121 模块；约 2.20 MB（主 JS 1,208.78 kB / gzip 385.27、CSS 207.33 kB / gzip 37.72、three 619.96 kB / gzip 154.09、10 张头像 WebP 约 166 KB）；约 0.4s | 本地 2027-01-01（含回血/静音改动）；CI 步骤通过 |
| E2E | `npx playwright test` | ✅ **3 / 3 通过**（约 4.7 分钟：56.6s + 2.8m + 55.8s；Chromium headless + SwiftShader） | 本地 2027-01-01 复跑；CI E2E 步骤 |
| GPU E2E | `npm run test:e2e:gpu` | ✅ **3 / 3 通过**（RTX 3070 + ANGLE D3D11；25.2s + 32.3s + 13.3s = 70.8s；含回血/暂停静音、加载/重开/大厅再开局、图标与头像、推荐出装与自动普攻、瞄准/取消/信号/目标面板、HUD 技能弧断言；断言硬件 WebGL） | 本地 2027-01-01 实测；日志打印 NVIDIA D3D11 渲染器；耗时随冷编译/并发负载波动 |
| 图标 / 头像（v1.1.0） | 图标审阅图、头像接触表、E2E DOM/加载断言 | ✅ 115/115 图标（8 位作者）与 10/10 头像；关键位置全部为 SVG/WebP 且无文字占位；1280×720 / 1440×900 / 1920×1080 布局巡检 0 console error | 本地 2026-12-27；详见 §6.5 |
| 推荐出装 / 自动普攻（v1.2.0） | 新增 9 个单测 + E2E 流程断言 + 三档分辨率巡检 | ✅ 6 件推荐装顺序/已拥有/下一件/缺额/栏满/集齐；一键购买与自动购买按序成交；自动普攻可开关、泉水不触发、手动普攻不受影响；0 console error | 本地 2026-12-31；详见 §6.6 |
| 瞄准 / 信号 / 多杀 / 目标面板（v1.3.0） | 新增 11 个单测 + E2E 流程断言 + 三档分辨率巡检 | ✅ 40 技能瞄准形状/截断；10s 多杀链与连杀称号；`getLastPing` 与 Bot 限时响应；按住瞄准/松开施放/右键取消；小地图与 `G` 信号；目标面板；0 console error | 本地 2026-12-31；详见 §6.7 |
| HUD 技能弧 / 精简控制台（v1.3.1） | E2E 布局断言 + 三档分辨率实测 | ✅ 右下技能弧（Q/E/R/F 沿弧线围绕普攻，F 与普攻同 x，无重叠）；控制台无技能/血条/蓝条、经验条保留；操作提示在小地图上方；瞄准提示跟随技能区；0 console error | 本地 2027-01-01；详见 §6.8 |
| 头顶 UI 重做 | 独立 2D 图层 + E2E 画布/像素断言 + 1440×900、1440@2×、1280×720 实机截图 | ✅ 英雄金边等级徽章、6 段血条、法力条、护盾延伸与描边名称清晰；友方绿/敌方红，友方塔与兵线蓝；塔/水晶不叠名字，普通野怪与 Boss 保留名称；名称板重叠自动向上错层；0 console error；GPU E2E 通过 | 本地 2027-01-01；SwiftShader 低画质与 RTX 3070 极致均巡检 |
| GPU 基准 | `npm run bench:gpu` | ✅ 1440×900 极致空闲复测 **59.92 fps / 16.7ms / 模拟 1.00×**（1,194 calls / 1,462,454 三角、几何 2,052、纹理 78）；v1.1.0/v1.2.0 为 59.91 fps；v1.3.0 为 59.9 fps；1080p 极致 56.5 fps（前次） | 本地 RTX 3070；详见 §6.2 / §6.7 |
| 启动 / 首波优化 | rAF 帧间隔 + 里程碑计时 | ✅ 首局加载遮罩全程显示；冷编译 + 全图预热约 10–12 秒；重开约 2 秒；0:10 毛刺降至 50–83ms | 本地 RTX 3070 / 1440×900 极致；详见 §6.4 |
| 跨区域移动 | 4K 画布瞬移遍历河道/红方基地/野区/边路 | ✅ 60.2 fps，仅首帧 67ms；修复前 45.9 fps、267–612ms 卡死 | 本地 RTX 3070 / 2560×1440@1.5×；详见 §6.4 |
| CI | GitHub Actions | ✅ 全绿 | [GitHub Actions CI](https://github.com/tangkris1101-alt/wangzhe-arena/actions/workflows/ci.yml) |
| 线上验证 | `node scripts/verify-online.mjs` | ✅ 通过：菜单 → 选人 3D 预览 → 对局（10 英雄 / 18 塔）→ 胜利结算，0 console error | [在线地址](https://tangkris1101-alt.github.io/wangzhe-arena/) |

> **E2E 运行提示**：默认 E2E 使用 SwiftShader 软件渲染，CPU 占用高。文档核对期间，在与其它浏览器/测试任务并发的本地重跑中曾出现首个用例超时；独占运行时 3 条用例全部通过（见下），CI 也以完整结果为准。建议本地重跑 E2E 时不要并行执行截图脚本或其它 GPU/CPU 重任务；CI 已设置 `retries: 2` 与 300s 用例超时。有独立显卡时改用 `npm run test:e2e:gpu`（独占约 1 分钟，冷编译或并发时 1–2 分钟），但正式门禁仍以默认 SwiftShader 路径和 CI 结果为准。

---

## 2. 单元测试（Vitest）

配置：[`vitest.config.ts`](../../vitest.config.ts) — `include: ['tests/unit/**/*.test.ts']`、`environment: 'node'`、`testTimeout: 20000`。

| 文件 | 用例数 | 覆盖内容 |
|---|---:|---|
| [`tests/unit/sim.test.ts`](../../tests/unit/sim.test.ts) | **78** | 初始状态/快照、寻路与移动（含沿障碍滑动）、战斗基础、40 个技能、英雄被动与专属机制、兵线、塔、野区与 Boss、装备被动、击杀/助攻/复活、回城/泉水、对局流程与调试辅助、确定性、软分离、自动普攻与自动购买、**多杀/连杀与信号记录** |
| [`tests/unit/ai.test.ts`](../../tests/unit/ai.test.ts) | **13** | 难度参数、分路与技能顺序、控制器装配、240s AI-vs-AI 实战、难度差异、玩家挂机时 Bot 行为、**队友信号限时响应**、确定性与自动升级 |
| [`tests/unit/data.test.ts`](../../tests/unit/data.test.ts) | **14** | 10 英雄/4 技能完整性、定位覆盖、24 装备、5 铭文、地图（3 路/2 基地/18 塔/8 营地+2 Boss/障碍避让/基地门）、**推荐出装进度（4 项）** |
| [`tests/unit/aim.test.ts`](../../tests/unit/aim.test.ts) | **7** | 40 技能瞄准形状、亚瑟 E 落点 AoE、`clampAimPoint` 边界、预览 origin 复制、多杀/连杀称号映射、金币飘字来源白名单 |
| [`tests/unit/lineup.test.ts`](../../tests/unit/lineup.test.ts) | **4** | 全英雄×全分路合法阵容、种子确定性、偏好推荐分路、辅助函数 |
| [`tests/unit/healing.test.ts`](../../tests/unit/healing.test.ts) | **5** | 持续回血 `regen` 聚合（泉水 7%/s、自然 `hpRegen`、霸者重装脱战 1%）、`amount` 为实际恢复量、满血/近满血不出 `+0`、不产生 `heal`/治疗音效、不计入 `healingDone`、既有 `heal` 事件与吸血等语义不变 |
| [`tests/unit/audio.test.ts`](../../tests/unit/audio.test.ts) | **4** | 假 Web Audio 图：暂停清空调度并断开音乐总线、已排程延音静音、暂停期间 SFX 可播；恢复重建总线并按当前情绪/音量重播；暂停中切歌、未解锁先暂停、重复调用、暂停中调音量、`regen` 不触发治疗音效 |
| **合计** | **125** | |

### 2.1 `sim.test.ts` 分组明细

| 分组 | 数量 | 关键断言 |
|---|---:|---|
| initial state & snapshot | 5 | 10 英雄 / 18 塔 / 2 水晶 / 10 营地、唯一 id；自动加点消耗初始技能点；快照与实时状态解耦；`drainEvents` 取走即清空；自定义阵容与回退 |
| NavGrid & hero movement | 6 | A* 绕塔/墙/障碍到达敌方基地；塔毁后解除阻挡；`commandMove` 到达后清指令、阻挡目标落到最近可走点；`setMoveDirection`/`stop`；眩晕/定身/减速 |
| combat fundamentals | 7 | `def/(def+600)` 减伤与真伤；普攻冷却/事件；暴击与暴击装；护盾吸收；无敌/不可选中；硬控/沉默/魅惑/击飞/韧性；伤害事件字段与顺序 |
| hero skills — all 10 heroes × 4 actives | 3 | 40 个主动技能均可施放、发 `skillCast`、伤害技能造成伤害；失败原因（冷却/法力/层数/眩晕/引导/非法）；范围截断与方向输入 |
| hero mechanics & passives | 11 | 李白剑气与 R 消耗；貂蝉花印爆炸、R 引爆、花海增益；后羿日蚀/分裂箭/Q；鲁班每 5 次普攻扫射；悟空/韩信强化普攻；亚瑟护盾/被动；廉颇战意/R 免控；蔡文姬受击治疗与 Q/R |
| minion waves & rewards | 5 | 10s 首波 3 近战+1 远程；每 3 波炮车；小兵出兵/交战/吸引塔火不卡住；补刀者全额 + 附近队友分享；被动金币 2.5/s |
| towers | 3 | 外→内→高地→水晶保护；塔优先小兵、英雄攻击友军引仇恨 3s、连续命中增伤；英雄可拆外塔并获得团队金币 |
| jungle & bosses | 7 | 20s 野怪 / 60s Boss；红蓝 Buff 奖励与 90s 重生；红 Buff +15% AD 与灼烧；暴君全队 Buff/金币；主宰 Buff + 两波三路先锋；Boss 仇恨/砸地；脱战回血重置 |
| items | 8 | 购买金币/格数/属性/事件；出售 60% 回滚；复活甲；名刀；博学者/虚无法杖/圣杯；回响；闪电匕首；泣血/破军/近卫/霸者 |
| kills, assists & respawn | 2 | 击杀金币/经验/一血/助攻/复活；塔击杀不给英雄击杀但上播报 |
| recall & fountain | 1 | 4s 引导、移动/受击打断、传送回家、泉水回复 |
| match flow & debug helpers | 8 | 投降；20:00 突然死亡仅解除保护；`debugWin`；`debugDamage` 遵守保护/无敌；`debugAdvance`；1/60 与 1/30 等价与大 dt 截断；同种子确定性；ping 事件 |
| soft unit separation | 1 | 重叠友军被推开而非堆叠 |
| auto attack & auto buy | 5 | 默认 `autoAttack=true` 时空闲自动攻击射程内眩晕敌人；关闭后停止且手动 `basicAttack` 仍生效；泉水内不触发、离开后恢复；`MatchConfig.autoAttack/autoBuy` 仅作用于玩家；自动购买默认关、开启后按推荐顺序每 tick 至多买一件、金币不足/背包满/集齐时跳过；快照字段同步 |
| multi-kill, streak call-outs & pings | 3 | 10s 内连续击杀 3 人 → 双杀/三杀（`multiKill`、公告 kind）、超过 10s 后重置为 1 并触发 4 杀“主宰比赛”；英雄阵亡清空自己的多杀链；`getLastPing(team?)` 按队伍返回最新记录且返回副本，新对局为空 |

> AI 测试中的“玩家选射手挂机”用例断言：挂机玩家在泉水因软分离漂移 < 4 格、辅助不陪站泉水而去下路补位（`tests/unit/ai.test.ts`）。这是对行为边界的回归保护，阈值已按软分离的真实漂移（约 2.5 格）校准。

### 2.2 `ai.test.ts` 分组明细

| 分组 | 数量 | 内容 |
|---|---:|---|
| AI 配置与控制器装配 | 4 | 难度参数单调性（反应递减，命中/补刀/侵略性/控龙递增）；10 英雄分路映射与技能顺序；`createAIController` 只接管 4 蓝 + 5 红、`dispose` 生效；`createBotController` 可单控 |
| AI 实战：普通难度 240 秒 AI 对 AI | 3 | 10 bots 均有移动/普攻/技能/购买/补刀/升级；双方有经济伤害、推塔、控龙、回城、团战与防守；`update` 轻量、指令不刷屏 |
| 难度差异：easy vs hard（各 120 秒，同种子） | 1 | hard 反应更快、施法/击杀更多、更主动控龙与推进；easy 前期补刀更差 |
| 默认对局（玩家英雄由玩家控制） | 3 | 只驱动 9 bots，玩家原地不动其余正常对线/刷野；玩家选射手挂机时辅助补位下路、不陪站泉水；**给蓝方 Bot 附近发进攻信号后其向信号点靠拢**（无信号轨迹不变） |
| 确定性与健壮性 | 2 | 同种子两次运行完全一致；`autoLevel=false` 时 AI 自行升级技能 |

### 2.3 数据与阵容测试

- `data.test.ts`：10 个唯一英雄且每人 4 个主动（Q/E/R/F 完整）；每个定位至少 2 位英雄；24 件装备价格/属性合法；5 套铭文；地图三路两基地 18 塔；8 普通营地 + 2 Boss；障碍远离兵线/河道/基地/营地/塔；兵线路径与基地门可走；红方路径反转与可走回退；边界与常量自洽。**推荐出装（4 项）**：每位英雄 6 件有效且顺序唯一；已拥有/下一件/价格/缺额/可购买；全部集齐（`complete`）；背包满但未集齐（`full`）；空背包与 1 金边界。
- `aim.test.ts`：全部 40 主动技能 shape 合法（self/direction/point 与射程/半径）；亚瑟 E 落点 AoE 与妲己 Q 无 AoE；`clampAimPoint` 内部/截断/零射程/非有限输入；`buildSkillAimPreview` 复制 origin；`MULTI_KILL_TITLES`/`STREAK_TITLES` 与 2–5、3–8 边界；`FLOATING_GOLD_REASONS` 含补刀/击杀、排除被动/调试/购买。
- `lineup.test.ts`：每个英雄 × 每个分路都能生成合法 5v5 阵容（10 人不重复、每队恰好各 1 个定位、玩家在蓝方）；同种子确定、不同种子变化；尽量匹配推荐分路；`getRecommendedRole`/`getHeroesForRole` 等辅助。

### 2.4 测试夹具与调试入口

- 单测直接 `new MatchSimulation({...})`；需要玩家操作时用 `sim.setMoveDirection` / `castSkill` / `basicAttack` 等；AI 测试用 `createAIController(sim, difficulty, seed)`（或 `controlPlayer` 接管全部 10 人），循环 `sim.step(1/30); ai.update(1/30)`。
- 常用 helper：`tests/unit/sim.test.ts` 顶部的 `advance(sim, seconds)`、`debugResetCooldowns`、`debugSetLevel`、`debugAddGold`；`HeroSnapshot` / `MatchSnapshot` 用于断言。
- E2E 用 `window.__HONOR_ARENA__`（见 [架构 §9](./architecture.md#9-调试-api-与可观测性)）：`getSnapshot()`、`getSim()`、`getRenderer()`、`getUI()`、`getAppState()`、`startMatch()`、`debugAdvance()`、`debugWin()`、`finishMatch()`。

### 2.5 本地运行

```bash
npm run test            # 单次
npm run test:watch      # 监听
npx vitest run tests/unit/sim.test.ts            # 单文件
npx vitest run tests/unit/ai.test.ts -t "难度"     # 名称过滤
```

---

## 3. 端到端测试（Playwright）

**默认配置**（[`playwright.config.ts`](../../playwright.config.ts)）：`testDir: tests/e2e`、`fullyParallel: false`、`workers: 1`、`timeout: 300_000`、`expect.timeout: 15_000`、`retries: CI ? 2 : 0`；`baseURL http://127.0.0.1:4173`；`webServer = npm run preview -- --port 4173`（非 CI 复用已存在服务）；Chromium 启动参数 `--use-angle=swiftshader --enable-unsafe-swiftshader --disable-gpu-sandbox`；失败时保留 trace / video / 失败截图；CI 额外输出 HTML 报告。

**GPU 配置**（[`playwright.gpu.config.ts`](../../playwright.gpu.config.ts)）：继承默认配置，`retries: 0`、`reporter: list`，启动参数改为 `--enable-gpu --ignore-gpu-blocklist --use-angle=<PW_ANGLE|d3d11|metal|gl>`（Windows 默认 `d3d11`，macOS 默认 `metal`，其它默认 `gl`）。配置设置 `PW_GPU=1` 后，用例中的 `assertHardwareRenderer()` 会读取 `WEBGL_debug_renderer_info`，打印实际渲染器并断言其不是 `swiftshader|llvmpipe|software`；因此 GPU 模式不会在“偷偷回退到软件渲染”时误报通过。CI 不使用该配置（GitHub 托管 runner 无 GPU），继续固定 SwiftShader。

**用例**（[`tests/e2e/game.spec.ts`](../../tests/e2e/game.spec.ts) 的 2 个 `serial` 主流程用例 + [`tests/e2e/feedback.spec.ts`](../../tests/e2e/feedback.spec.ts) 的 1 个反馈用例）：

| # | 用例 | 步骤与断言 |
|---|---|---|
| 1 | 完整流程：菜单/图鉴/设置/选人/商店/暂停/计分板/战斗/瞄准/信号/自动普攻/投降/结算 | 进入 `/` → 主菜单可见，校验开始按钮与 3 个导航徽章为 SVG 图标且无文字 → 图鉴（≥8 个英雄卡；10 个头像加载成功；技能/装备图标 SVG；推荐装序号 1–6；标题印章为图标）→ 玩法说明（含 Q/E/R/F 文案、自动普攻/推荐出装/一键购买、按住瞄准/右键取消/请求集合；6 张指南卡图标；**12 个键位**）→ 设置（3 个分区图标；素材与致谢含 Game Icons；自动普攻默认开、自动购买默认关，切换并恢复；`showDamageNumbers` 改变并恢复）→ 选人（选择妲己、`playerRole='mid'`、双方各 5 人、10 英雄不重复、`#hero-preview-host canvas` 挂载；10 张卡片头像加载、5 个技能/5 个分路/5 个铭文图标、推荐装序号 1–6、开始印章为图标）→ 开局（加载遮罩可见、就绪后隐藏；10 英雄 / 18 塔 / 10 营地 / 2 水晶；玩家为妲己且 `autoAttack=true, autoBuy=false`，其余 9 名 Bot 均为 `true/false`；HUD 辅助条可见：自动普攻 `aria-pressed=true`、进度 `0/6`、快捷购买 `is-ok`；操作提示含 `G 信号`；顶栏队伍徽章/2 个胶囊/5 个技能图标与 HUD 头像）→ **HUD 布局（v1.3.1）**：`.hud-skillwheel` 内有 4 个 `.hc-skill`、1 个被动与 1 个普攻；Q/E/R/F 位于普攻中心左上并按 Q→E→R→F 沿弧线展开（F 与普攻同 x、互不重叠）；控制台不含技能/血条/蓝条且经验条可见；操作提示在 minimap 上方、不与控制台或技能弧重叠 → **头顶 UI**：`.host-overhead-canvas` 存在、与 `#game-canvas` 同尺寸、`pointer-events:none` 且采样到 >400 个非透明像素 → **信号**：点击小地图 → `getLastPing()` 为 `attack`、`.hud-ping` 显示“已发送信号：进攻”；右键小地图 → `retreat`；鼠标移到画布按 `g` → `onMyWay` 且不产生移动/攻击指令 → 商店（`P` 暂停；推荐出装 6 步 + 序号 1–6 + 下一件高亮 + 对应卡片 `is-next` + “下一件”标签；5 个页签/24 张装备卡/标题印章；购买疾步之靴后进度 `1/6`、下一件回响之杖且 `is-poor`；金币不足点击提示缺额不购买；`debugAddGold(+1800)` 后一键购买回响之杖，进度 `2/6`、下一件博学者之怒；开启 `auto-buy` 开关并核对 settings/hero/snapshot 三处为 true；`P` 关闭恢复）→ 关闭商店后 `debugAddGold(+5000)`，等待自动买入博学者之怒（2,300）与虚无法杖（2,000）且金币 < 1,500，顺序固定；HUD 进度 `4/6`、下一件圣杯、`is-auto`；重开商店关闭 `auto-buy` 并核对三处为 false → `Esc` 暂停/恢复 → 按住 `Tab` 计分板 → `WASD` 位移 > 1 格 → 右键移动 → `B` 回城 + `debugAdvance(4.5)` → **瞄准施放**：鼠标移到画布点，按住 `q` → 技能按钮 `.is-aiming`、`.hud-aim.is-on` 含“松开施放/右键取消”、冷却仍为 0；松开 → 冷却 >0 且法力下降、提示消失；重置冷却后按住 `e` → 右键取消 → 松开 → 冷却仍 0、无移动/攻击指令、提示与高亮消失 → **左键普攻与目标面板**：把眩晕敌方英雄放到身边，鼠标悬停 → `.hud-target.is-on` 含英雄名与 KDA；点击造成伤害后移开 → 面板隐藏 → **自动普攻**：将玩家与眩晕敌方英雄放到 `(0,-28)/(3,-28)`，默认开启时挂机自动掉血；点 HUD 开关关闭后 `aria-pressed=false` 且 settings/hero/snapshot 一致，重置 HP 后 1.6s 内不再掉血；再次打开后恢复掉血 → `Esc` → 投降二次确认 → 失败结算 → 返回大厅 → 0 pageerror / 0 console.error |
| 2 | 胜利结算、再来一局、暂停返回大厅与大厅再次开局 | 从菜单选后羿开局（校验加载遮罩）→ `debugWin('blue')` → 胜利结算（含“胜利”）→ 再来一局（加载遮罩隐藏后仍在 game、非暂停）→ `Esc` → 返回大厅二次确认 → 主菜单 → 再次从大厅选人开局（复用渲染器；`#game-stage.is-active`、10 英雄、`getAppState().loading=false`）→ **重开状态干净：空装备、`autoAttack=true`、`autoBuy=false`、`getLastPing()=null`、HUD 进度 `0/6`、自动普攻开关为开、无瞄准/目标面板残留** → 0 pageerror / 0 console.error |
| 3 | 回血 +N 飘字与暂停静音（`feedback.spec.ts`） | 选蔡文姬开局 → 血量压到 30% 站泉水：用 MutationObserver 记录 `.dmg` 新增节点，轮询 `.dmg--heal` 历史出现正数 `+N`（>100，全部匹配 `^\+\d+$` 且 >0；避免 SwiftShader 掉帧时读到已消失的瞬时节点），`inFountain=true`、HP 上升、`healingDone` 不增长 → 直接 `healUnit(player, 500, player, { applyHealPower:false })` 仍出现 `+500` 且 `healingDone` 恰好 +500 → 音频探针（加载前注入，按拓扑识别 master/sfx/music 总线）确认对局中 2 条总线、音乐振荡器持续增加 → `Esc` 暂停：`paused=true`、仅剩 SFX 总线（音乐总线被断开）、1.4s 内新增振荡器 = 0 → 点继续：2 条总线重建、音乐重新调度 → `P` 商店、按住 `Tab` 计分板、暂停内设置弹窗逐一验证同样静音并在关闭后恢复 → 暂停 →「返回大厅」：`screen=menu`、`paused=false`、菜单音乐重连且振荡器继续增加 → 0 pageerror / 0 console error |

- 截图产物：`test-results/hero-select.png`、`shop.png`、`gameplay.png`、`postgame-defeat.png`、`postgame-victory.png`（失败时另有 trace/video）。
- E2E 依赖真实生产构建与 WebGL；`base: './'` 使其同样适用于子路径部署。
- GPU 模式在本机 RTX 3070 上 3/3 通过；v1.3.1 测得 25.2s + 32.3s + 13.3s（合计 70.8 秒，套件约 1.2 分钟；v1.3.0 为 39.2s + 13.1s = 52.3 秒，当时为 2 条用例），冷编译/全图预热或并发负载下约 1–2 分钟，仍快于 SwiftShader 的 2–5 分钟；此模式还验证了浏览器硬件加速 + ANGLE 下的完整对局链路，而不仅是简单的 WebGL 上下文探测。

**运行**：

```bash
npm run build
npx playwright test                    # 3 用例，约 4–7 分钟（视 CPU 负载；feedback 用例约多 1.5–2 分钟）
npx playwright test --headed           # 有头调试
npm run test:e2e:gpu                   # 可选：本机 GPU（ANGLE）运行同一套用例，含硬件渲染断言
npx playwright show-report             # 查看 HTML 报告（CI artifact 14 天）
```

**辅助脚本**（非 CI 门禁）：`scripts/smoke.mjs`（1440×900 冒烟截图）、`scripts/capture-screenshots.mjs`（生成 `docs/screenshots/` 的 8 张图）、`scripts/verify-online.mjs`（线上冒烟）、`scripts/benchmark.mjs`（SwiftShader 低画质 A/B；`--gpu` 切换真实 GPU 基准）、`scripts/fetch-game-icons.mjs`（图标拉取/校验/映射核查/署名与审阅图）、`scripts/render-hero-portraits.mjs`（3D 模型头像棚拍）、`scripts/game-icons/`（图标选择与作者表）与 `scripts/README.md`。历史开发脚本（perf-inspect / e2e-flow / debug-time / ui-check / screenshot、`src/ui/_debug*`、`src/ui/screenshots/` 等）已清理；`artifacts/` 与 `test-results/` 均被 `.gitignore` 忽略（头像已入库，图标数据在 `src/ui/gameIcons.generated.ts`）。

---

## 4. CI 工作流

### 4.1 `.github/workflows/ci.yml`

- 触发：`push` / `pull_request` 到 `main`，以及 `workflow_dispatch`；`concurrency: ci-${{ github.ref }}` 自动取消旧运行；`permissions: contents: read`。
- Job `quality`（`ubuntu-latest`，`timeout-minutes: 20`）：
  1. `actions/checkout@v4`
  2. `actions/setup-node@v4`（Node 24，npm 缓存）
  3. `npm ci`
  4. `npm run lint`
  5. `npm run typecheck`
  6. `npm run test`
  7. `npm run build`
  8. `npx playwright install --with-deps chromium`
  9. `npx playwright test`（CI 下自动重试 2 次、webServer 不复用）
  10. 上传 `playwright-report/`（`if: always()`，14 天）
  11. 上传 `dist/`（`if: success()`，命名 `wangzhe-arena-dist`，14 天）
- 说明：CI 不直接调用 `npm run ci`，而是等价地分步执行（便于定位失败步骤）；`npm run ci` 供本地一键复现。ESLint 0 error 即通过，warning 不阻断。
- GPU 验收不在 CI：GitHub 托管的 `ubuntu-latest` runner 没有 GPU，因此 CI 固定 SwiftShader 并专门验证软件回退；真实 GPU 验收由本地 `npm run test:e2e:gpu` / `npm run bench:gpu` 完成（见 §6.2）。
- 最近结果：**全绿** — [GitHub Actions CI](https://github.com/tangkris1101-alt/wangzhe-arena/actions/workflows/ci.yml)。

### 4.2 `.github/workflows/deploy.yml`

- 触发：`push` 到 `main`、`workflow_dispatch`；`permissions: contents: read, pages: write, id-token: write`；`concurrency: pages`。
- `build` job：`npm ci` → `npm run build` → `actions/configure-pages@v5` → `actions/upload-pages-artifact@v3`（`dist/`）。
- `deploy` job：`actions/deploy-pages@v4`（`environment: github-pages`）。
- 线上地址：<https://tangkris1101-alt.github.io/wangzhe-arena/>；部署细节与排障见 [deployment.md](./deployment.md)。

### 4.3 本地复现 CI

```bash
npm ci
npm run lint && npm run typecheck && npm run test && npm run build
npx playwright install chromium      # 首次
npx playwright test
# 或：npm run ci  （= npm run check + playwright test）

# 有 GPU 的机器可选：
npm run test:e2e:gpu                 # 硬件 GPU 跑同一套 E2E，断言非软件渲染
npm run bench:gpu                    # 高画质 GPU 基准（默认 1440×900）
```

---

## 5. 手工验收清单

> 自动化覆盖主流程；以下用于发布前抽查与探索性测试。建议先在 1440×900 执行一遍，再抽查 1280×720 与 1920×1080。截图脚本：`scripts/capture-screenshots.mjs`。

### 5.1 菜单与信息架构

- [ ] 启动屏正常消失，无卡死；主菜单 3D 展示台（后羿）正常，粒子与竖排诗句/印章可见；页脚非官方声明与版本号可见。
- [ ] “开始对局”进入选人；“英雄图鉴”打开后 10 位英雄可切换，技能/装备/铭文/故事正确；“玩法说明”含键位、规则、节奏；“设置”可修改并即时生效。
- [ ] 设置修改后刷新页面仍保留（`localStorage: wangzhe-arena:settings:v1`）；“恢复默认”可用；音量/画质切换无异常。
- [ ] 图鉴/设置/说明可用 `Esc` 或关闭按钮关闭；弹窗打开时背景不可误操作。

### 5.2 英雄选择

- [ ] 10 张英雄卡完整；点击切换后 3D 预览、定位、属性、技能、推荐出装/铭文、要诀同步更新。
- [ ] 推荐出装按 1–6 顺序编号显示（`build-chip__no`）；不同英雄的顺序与其 `recommendedItems` 一致。
- [ ] 分路可改（默认英雄主定位）；5 套铭文可切换；3 档难度可切换；自动升级开关与设置同步。
- [ ] 阵容预览双方各 5 人、10 英雄不重复；“换一批”改变阵容；“开始对局”进入对局且加载无报错。
- [ ] 返回主菜单可用；直接点“开始对局”玩家为当前英雄。

### 5.3 对局内

| 类别 | 检查项 |
|---|---|
| 画面 | 三路、河道、18 塔、2 水晶、野区营地、Boss 坑、兵线正常显示；无穿模/闪烁/黑屏；阴影与 Bloom 与画质一致；相机跟随、鼠标前瞻、滚轮缩放、空格回中正常。 |
| 移动 | WASD/方向键 8 方向移动；右键点地 A* 寻路并显示目标指示；右键点敌追击；`Esc` 暂停后输入不生效。 |
| 战斗 | 左键点敌/按住连打；Q/E/R/F 与 1/2/3/4 一致；技能方向/落点跟随鼠标；冷却/法力不足/沉默时给出反馈；被动层数（后羿日蚀、李白剑气、鲁班叠层等）显示正确。 |
| 英雄机制 | 抽查：亚瑟 Q 强化沉默、后羿 5 层分裂箭、妲己 E 魅惑、韩信 Q 两段、蔡文姬 Q 群疗、廉颇 R 击飞、李白满剑气 F 不可选中、貂蝉 F 引爆花印、悟空强化普攻、鲁班第 5 次扫射。 |
| HUD | 顶栏击杀/经济/时间/野怪倒计时随对局更新；小地图英雄/塔/营地/视野框正确；**头顶 2D UI**：等级徽章、分段血蓝条、护盾、名称在 1280/1440/1920 与高 DPR 下均清晰；友方绿/敌方红、友方塔与兵线蓝；塔与水晶只显示血条+保护盾图标；名称板重叠自动向上错层并连线；控制/回城引导；低血量与阵亡遮罩；复活倒计时；辅助条：自动普攻开关与快捷购买；**瞄准提示条与技能高亮**；**悬停敌方目标面板**；**小地图信号标记与短提示**。 |
| 瞄准 / 信号 / 连杀 | 按住 Q/E/R/F 出现射程环/落点圈/方向线，松开施放、右键取消（不耗蓝/不移动）；轻点即时施放；自身技能即时施放；冷却/蓝量不足时直接提示。左键小地图=进攻、右键=撤退、`G`=请求集合；世界/小地图/音效反馈；队友会在数秒内靠拢但不冲泉水。10s 内连续击杀出现双杀→五杀；3–8 连杀出现大杀特杀→超神；金币飘字出现在补刀/击杀时，被动金币不刷屏。 |
| 成长 | 升级获得技能点；自动升级与手动 `Ctrl+Q/E/R/F`（关闭自动升级后）均正确；最高 15 级；装备属性和出售即时生效。 |
| 商店 | `P` 打开暂停；分类筛选；金币不足/已拥有/背包已满状态正确；购买后装备栏与属性更新；出售返还 60%；阵亡时也可购买；`P`/`Esc` 关闭。**右侧推荐出装**：6 步顺序 1–6、已拥有√、下一件高亮、缺额、背包满、已集齐；一键购买下一件；右上“自动购买”胶囊开关与设置同步。 |
| 自动普攻 | 默认开启：站立不动且无指令时自动攻击射程内敌人（英雄→小兵→野怪→塔→水晶）；移动/施法/回城/被控/泉水内不触发；关闭后空闲不再出手但手动左键/右键追击仍有效；HUD 开关与 `设置 → 玩法` 双向同步；不自动追击。 |
| 回城 | `B` 开始 4s 引导；移动/受击/施法打断；完成传送回泉水并进入 8s 冷却；泉水回复生效。 |
| 回血数字 | 技能/被动/吸血/复活回血显示绿色 `+N`；低血量站泉水、离开泉水后的自然回复、霸者重装脱战回复每约 1s 出现一次绿色 `+N`，数值等于实际恢复量、满血不出字、无 `+0`/`+NaN`；持续回复不触发治疗音效、不计入结算的“治疗”统计。 |
| 计分板 | 按住 `Tab` 显示双方 KDA/补刀/金币/伤害/承伤/治疗/装备；松开隐藏；窗口失焦自动隐藏。 |
| 暂停 | `Esc` 暂停/恢复；暂停中模拟冻结且**背景音乐完全静音**（Esc 菜单、商店、Tab 计分板、设置弹窗一致），恢复后继续播放；UI 点击音仍可听；设置可改；投降/返回大厅需二次确认。 |
| 播报 | 一血、击杀、连杀、推塔、水晶告急、暴君/主宰、突然死亡公告与音效；击杀播报与播报条不重叠。 |
| 性能 | RTX 3070 空闲实测：极致 1440×900 59.2–59.6 fps（p95 16.7–16.8ms；此前 55.5 fps）、1080p 56.5 fps、2× DPR 56.4 fps；首局加载约 10–12 秒、重开约 2 秒；0:10 首波毛刺约 50–83ms；4K 瞬移遍历全图无 >40ms 长帧；中端集显目标 ≥ 50–60 FPS；低画质明显减负；长时间对局后无内存持续上涨（观察 10 分钟以上）；切换标签页自动暂停。 |

### 5.4 对局流程

- [ ] 正常推塔：外→内→高地→水晶保护依次解除；任意一路高地告破后水晶可被攻击；水晶被毁 → 2.4s 内结算。
- [ ] 20:00 突然死亡：公告出现、双方水晶保护解除、对局不直接结束（可用 `debugSetTime(1195)` 快进验证）。
- [ ] 投降：暂停 → 投降 → 确认 → 失败结算；取消不生效。
- [ ] 失败/胜利结算：标题、用时、MVP、双方 10 人数据表（KDA/补刀/金币/伤害/承伤/治疗/出装）正确；玩家行高亮。
- [ ] 再来一局：新对局重置计时、金币、装备、兵线与 AI；`Esc`→返回大厅确认后回主菜单且音乐切回菜单；无残留对象/报错。
- [ ] 回血 +N：把玩家血量压到 30% 站泉水，约 1s 后头顶出现绿色 `+N`（数值 ≈ 7% 最大生命 + hpRegen），连续出现且结算“治疗”不增加；直接 `healUnit` / 蔡文姬 Q / 泣血之刃吸血仍显示各自的 `+N`；满血与接近满血不出现 `+0`。
- [ ] 暂停静音：Esc 暂停、商店（P）、按住 Tab 计分板、暂停内设置弹窗期间均听不到背景音乐（已排程的延音也停止），UI 点击音仍可听；恢复后音乐继续；从暂停菜单返回大厅后菜单音乐正常播放。
- [ ] 三路兵线持续出兵、每 3 波炮车、每队 45 上限；10 个营地按 20s/60s/65s/90s/120s 刷新；红/蓝/暴君/主宰 Buff 与倒计时显示正确；主宰先锋三路推进。
- [ ] 泉水/复活：阵亡后按 `7 + 1.9×等级` 秒复活；复活位置在基地出生点并回满状态。
- [ ] 加载体验：首次开局显示加载遮罩（标题/阶段文字/进度条/徽记动画），就绪后消失；重开与返回大厅再开约 2 秒并复用渲染器；控制台无 error。
- [ ] 首波体验：0:10 首波兵线无长时间卡死（空闲 RTX 3070 约 50–83ms 毛刺）；首次技能/投射物/区域特效没有约 200ms 的冻结。
- [ ] 跨区域移动：从出生点移动到河道、野区、红方基地与两侧边路，首次进入新区域无 0.2–1 秒级卡死；整段移动/右键寻路无长帧（4K 空闲 RTX 3070 应无 >40ms 长帧，首帧除外）。
- [ ] 自适应画质：用 CPU 节流或弱机持续低帧率，确认自动降一档并 toast；在设置里手动改回后本局不再自动调整；`?autoQuality=0` 时保持固定档位。
- [ ] 图标与头像：菜单/选人/图鉴/商店/暂停/计分板/结算/设置/指南的关键位置均为图标；10 张头像在选人卡片、HUD、计分板、暂停、结算与游戏中正常加载；小地图可见带头像的英雄标记；无文字占位或破图；设置中“素材与致谢”可见；图标审阅图与头像接触表均已复核。
- [ ] 推荐出装与快捷购买：选人/图鉴推荐装带 1–6 序号；商店推荐面板 6 步顺序、高亮下一件与对应卡片；首件（500 金）可一键购买，随后金币不足点击只提示缺额；金币足够时一键购买下一件；HUD 快捷购买行为与商店一致；已集齐/背包满时按钮进入无动作状态并有说明。
- [ ] 自动购买：默认关闭（设置/商店胶囊/HUD 均不显示自动）；在商店开启后核对 `settings.autoBuy`、`hero.autoBuy`、`snapshot.autoBuy` 均为 true；关闭商店后加金币，应按推荐顺序自动买入且每次最多一件；金币不足/背包满/集齐时停止；关闭开关后不再自动购买；重开一局为空背包 + 自动购买关闭。
- [ ] 自动普攻：开局默认开启；与眩晕敌人站在空旷处不操作，射程内敌人自动掉血；HUD 关闭后停止（在途弹道落地后不再掉血），手动普攻/右键追击仍可用；打开后恢复；泉水内不触发；设置中关闭同样生效；重开一局恢复默认开。

### 5.5 截图与线上

- [ ] 8 张截图可在当前构建重新生成且画面正确：`menu`、`codex`、`hero-select`、`game-start`、`shop`（含右侧推荐出装面板）、`gameplay`、`pause`、`postgame`（1440×900）。
- [ ] 线上地址可访问：菜单 → 选人（3D 预览挂载）→ 开局（10 英雄/18 塔）→ 胜利结算；浏览器控制台无错误；静态资源无 404（子路径 `/wangzhe-arena/` 正常）。
- [ ] `node scripts/verify-online.mjs` 通过（0 console error）。

---

## 6. 性能与兼容性

### 6.1 性能预算与观测

| 项 | 当前设置 / 观测 |
|---|---|
| 上限 | 每队存活小兵 45；弹道 160；区域效果 80；HUD 刷新 80ms；AI 思考 0.14–0.55s；团队协调 ~0.3s；单帧最多追 12 个模拟步（累加器上限 0.75s）；相机距离 >62 格隐藏实体视图 |
| 画质 | 流畅（0.65x、无阴影/Bloom/点光、粒子 0.32、草 0.25、隐藏小型装饰；软件渲染 3D 再乘 0.75 = 0.4875x） / 均衡（1.25x、1024 阴影、Bloom、粒子 0.75、草 0.65） / 极致（2.0x、2048 阴影、Bloom、粒子/草 1.0） |
| 构建 | 约 2.20 MB：`index.html` 1.21 kB、CSS 207.33 kB（gzip 37.72）、`three` 619.96 kB（gzip 154.09）、`index` 1,208.78 kB（gzip 385.27）、10 张头像 WebP 合计约 166 kB；121 模块 |
| 运行时观测 | `window.__HONOR_ARENA__.getAppState()` → `fps`（0.5s 平滑）、`quality`、`loading`、`loop.{frames,pausedFrames,steps,dtSum}`；设置 → 显示 FPS；`scripts/benchmark.mjs`（SwiftShader low / `--gpu` 硬件 GPU，固定 `?autoQuality=0`）；DevTools Performance / Memory 面板观察 draw call、三角量与堆内存 |
| 软件渲染 | 自动检测 SwiftShader/llvmpipe → 自动“流畅”并进一步降到 0.4875x 3D 分辨率；截图与默认 E2E 在 SwiftShader 下运行较慢属预期；实测 2.74–2.9 fps、模拟速度 0.92–0.94× |
| 性能 A/B | 优化前 1.66 fps / 602ms / 模拟 0.44×；优化后 2.74–2.9 fps / 345–365ms / 0.92–0.94×（`scripts/benchmark.mjs`，SwiftShader low，1440×900） |
| GPU 实测 | RTX 3070 + ANGLE D3D11：1440×900 极致空闲复测 59.2–59.6 fps（p95 16.7–16.8ms、模拟 1.00×）；v1.1.0/v1.2.0 复测 59.91 fps；v1.3.0 复测 **59.9 fps / 16.7ms / 1.00×**（1,231 calls / 1,462,291 三角）；v1.3.1 复测 **59.92 fps / 16.7ms / 1.00×**（1,194 calls / 1,462,454 三角、几何 2,052、纹理 78）；4K 画布瞬移遍历全图 60.2 fps；此前 55.5 fps；1080p 56.5 / 2× DPR 56.4 fps；GPU E2E 3/3 通过（v1.3.1 本轮 70.8s，套件 1.2m） |
| 启动 / 首波 | 首局冷编译 + 全图实体预热约 10–12 秒（加载遮罩+进度）；复用后重开约 2 秒；0:10 首波卡顿由 783ms+200ms 降至 50–83ms |
| 跨区域移动 | 修复前首访红方基地/野区出现 267–612ms 卡死、平均 45.9 fps；全图预热后 4K 画布 60.2 fps，仅首帧 67ms，无 >40ms 长帧 |
| 自适应画质 | 开局 5s 后连续约 1.5s 平均 FPS < 35：极致 → 均衡 → 流畅，提示并持久化；手动改回后本局不再调整；`?autoQuality=0` 关闭；CPU 20× 节流下手工验证高→中→低与 toast |

**未建立 CI 性能门槛**：没有 Lighthouse/Cypress 性能预算或 CI FPS 断言；游戏内已有基于 FPS 的**自适应降档**（不是测试门禁），但仍需人工用 CPU 节流/弱机验证；后续可增加性能基线快照比对与集显/低端设备抽检（见 [roadmap](./roadmap.md)）。

### 6.2 GPU 实测（RTX 3070 · ANGLE D3D11）

**目的**：证明测试与基准不仅能跑 SwiftShader 软件回退，也能通过 ANGLE 调用真实 GPU 渲染；同时给出真实硬件上的可复现性能基线。默认 CI 不依赖 GPU，GPU 模式是本地验收项。

**环境**：Windows；NVIDIA GeForce RTX 3070；Chromium headless（Playwright 1.66）；`--enable-gpu --ignore-gpu-blocklist --use-angle=d3d11`；Node 25.9；每项采样 16s；页面地址 `/?quality=<预设>&autoQuality=0`（基准固定档位，避免低帧率自动降档影响对比）。通过 `WEBGL_debug_renderer_info` 读到的渲染器为：

```text
ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 (0x00002484) Direct3D11 vs_5_0 ps_5_0, D3D11)
```

应用检测到非软件渲染器后使用所选画质（未指定时默认 high）；`--gpu` 基准会在渲染器仍是 SwiftShader/llvmpipe 时以非零码失败，避免“假 GPU 验收”。基准脚本：[`scripts/benchmark.mjs`](../../scripts/benchmark.mjs)（`npm run bench:gpu`）。

| 设置 | 画质 | 分辨率 / 像素比 | 平均帧率 | 帧耗时 | 模拟速度 |
|---|---|---|---:|---:|---:|
| 1440×900 · 1× DPR | 极致 high | 1440×900 / 1.0 | 55.52 → 59.2–59.6 fps | 18.0 → 16.8 ms | 0.99 → 1.00× |
| 1920×1080 · 1× DPR | 极致 high | 1920×1080 / 1.0 | 56.46 fps | 17.7 ms | 1.00× |
| 1440×900 · 2× DPR | 极致 high | 2880×1800 / 2.0 | 56.38 fps | 17.7 ms | 1.00× |
| 1440×900 · 1× DPR | 均衡 medium | 1440×900 / 1.0 | 55.84 fps | 17.9 ms | 0.99× |
| 1440×900 · 1× DPR | 流畅 low | 1440×900 / 0.65 | 57.47 fps | 17.4 ms | 1.00× |

- 首次采样所有档位集中在 **55.5–57.5 fps**；完成启动/横幅/预热优化后，在空闲环境用「安装版 Chrome」与 Playwright Chromium 复测 1440×900 极致为 **59.2–59.6 fps**（p95 16.8ms；单次首波毛刺 50–83ms），模拟速度 1.00×。**v1.1.0 图标/头像上线后复测**：1440×900 极致 **59.91 fps / 16.7ms / 模拟 1.00×**，整帧 1,231 draw calls / 1,462,442 三角、几何 2,054、纹理 88，与集成前一致，说明内联图标与头像未改变 3D 帧成本。**v1.2.0 推荐出装/HUD 辅助条上线后复测**：`node scripts/benchmark.mjs --gpu` 采样 12.018s，**59.91 fps / 16.7ms / 模拟 1.00×**，整帧 1,231 draw calls / 1,462,359 三角、几何 2,054、纹理 88。**v1.3.0 瞄准/信号/目标面板上线后复测**：采样 12.003s，**59.9 fps / 16.7ms / 模拟 1.00×**，整帧 1,231 draw calls / 1,462,291 三角、几何 2,054、纹理 88，与 v1.2 同档（新增 3 个预览 mesh 仅在瞄准时可见；目标面板/信号按需更新）。**v1.3.1 HUD 改版 / 头顶 2D 信息层后复测**：采样 12.016s，**59.92 fps / 16.7ms / 模拟 1.00×**，整帧 1,194 draw calls / 1,462,454 三角、几何 2,052、纹理 78，保持 60 fps 档位（屏幕空间信息层不再使用 3D 血条网格）。其他分辨率/档位未在优化后全部重测，表中保留前次数据。该结果仅代表 RTX 3070 台式机，不代表集显/移动端。
- **负载敏感**：同一构建、同一脚本在诊断期间因同机其它 CPU/GPU 任务（其它无头浏览器渲染、编译等）出现过 52.6、27.5 乃至 11.7 fps；当这些任务结束后恢复到 59 fps 左右。对比性能必须保证机器空闲，并在报告中记录并发负载。
- 低画质流程未被软件回退逻辑误降分辨率：在 GPU 上 `pixelRatio=0.65`、画布 1440×900 → 936×585；只有 SwiftShader 才叠乘 0.75（0.4875×、1440×900 → 702×438）。

**整帧渲染统计**（`renderer.info`，关闭 `autoReset` 后累加并按呈现帧数取平均；高/中画质包含阴影、Bloom 与后处理 pass，不能与单 pass 几何量直接比较）：

| 画质 | 平均 draw calls / 帧 | 平均三角 / 帧 | 主要 pass |
|---|---:|---:|---|
| 极致 high | 1,246–1,258 | 1,471,853–1,474,648 | 主场景 + 2048 阴影 + Bloom + 最终合成 |
| 均衡 medium | 1,247 | 1,290,485 | 主场景 + 1024 阴影 + Bloom + 最终合成 |
| 流畅 low | 661–666 | 507,680–509,897 | 单 pass，无阴影/Bloom |

**SwiftShader A/B 对照**（同一脚本默认模式，low，1440×900；多次采样）：

| 阶段 | 平均帧率 | 帧耗时 | 模拟速度 |
|---|---:|---:|---:|
| 优化前 | 1.66 fps | 602 ms | 0.44× |
| 优化后 | 2.74–2.9 fps | 345–365 ms | 0.92–0.94× |

优化后画布降到 702×438（软件模式 0.4875×），整帧约 666 draw calls / 50.8 万三角；模拟追帧接近实时，帧耗时较优化前下降约 40%–43%。该路径用于无 GPU 的 CI 与低端回退，不代表硬件 GPU 帧率。

**GPU E2E**：`npm run test:e2e:gpu` 在 RTX 3070 上 **3 / 3 通过**。用例在原有流程上增加了加载遮罩校验（首次开局必须可见、就绪后隐藏）、休息室「再来一局」、暂停返回大厅，以及从大厅再次开局（验证渲染器复用与场景恢复）；v1.1.0 起还断言导航/技能/装备/设置/指南图标 SVG 与英雄头像加载；v1.2.0 起追加推荐出装面板、一键购买、自动购买、HUD 快捷购买与自动普攻开关断言；v1.3.0 起追加按住瞄准/松开施放/右键取消、小地图与 `G` 信号、悬停目标面板断言；v1.3.1 起追加 HUD 技能弧布局断言，并新增 `feedback.spec.ts` 覆盖泉水回血 `+N` 飘字与各暂停态音乐静音。v1.3.1 本轮复跑为 **25.2s + 32.3s + 13.3s（合计 70.8s，套件 1.2m）**（v1.3.0 为 39.2s + 13.1s = 52.3s），冷编译/全图预热或并发负载下约 1–2 分钟。日志输出：

```text
[gpu-e2e] WebGL: ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 (0x00002484) Direct3D11 vs_5_0 ps_5_0, D3D11) · Google Inc. (NVIDIA)
```

该命令复用同一套用例，额外执行 `assertHardwareRenderer()`；这说明渲染测试能够使用真实 GPU 完整跑通菜单、选人、对局与结算。复跑命令：

```bash
npm run test:e2e:gpu                 # GPU E2E（需本机可用 GPU；PW_ANGLE 可换后端）
npm run bench:gpu                    # 默认 high、1440×900、16s
node scripts/benchmark.mjs --gpu --quality=medium
BENCH_DPR=2 node scripts/benchmark.mjs --gpu
```

> CI 说明：GitHub 托管的 `ubuntu-latest` 没有硬件 GPU，默认工作流仍强制 SwiftShader，保证 CI 在无 GPU 环境稳定并验证回退路径；GPU 数字来自本机验收，不作为 CI 门禁。

### 6.3 兼容性

| 维度 | 结论 |
|---|---|
| 浏览器 | CI 自动化：Chromium（Playwright 1.66，SwiftShader）。本地 GPU 自动化：Chromium + ANGLE D3D11（RTX 3070 已验证）。目标：桌面 Chrome / Edge（推荐，WebGL 2 + 硬件加速）。Firefox 理论可用，未纳入自动验证；Safari 未验证。 |
| GPU | NVIDIA RTX 3070（ANGLE D3D11）已实测；AMD / Intel 集显、Apple Silicon、Android / iOS 未认证。 |
| 分辨率 | 截图/验收：1440×900；GPU 基准覆盖 1440×900、1920×1080 与 2× DPR；CSS 断点覆盖 ≤1280、≤1366、≥1700 宽度与 ≤700/780/800 高度；E2E 使用 1280×720。 |
| 设备 | 桌面键鼠；移动端触控、手柄未实现（页面有 viewport meta，但操作与布局按桌面设计）。 |
| 运行环境 | Node ≥ 22.12（推荐 24 LTS）；npm；构建产物为纯静态文件，可部署到任意静态托管（已配 GitHub Pages 子路径）。 |
| 网络 / 隐私 | 无后端、无遥测、无外链字体/图片/CDN 请求；图标内联、头像本地打包；仅浏览器 `localStorage` 存设置。 |
| 音频 | 需用户手势解锁；无 Web Audio 时静默降级（不影响玩法）。 |
| 无 WebGL | 显示中文致命错误层（提示更换浏览器/开启硬件加速）；初始化失败会 `console.error` 并显示错误原因。 |

### 6.4 加载、重开、首波与跨区域卡顿优化（v1.0.1 / v1.0.2）

**问题定位**（RTX 3070 空闲环境、生产构建）：

- 在 1440×900 极致画质下，平均帧率本可到 57.8–59 fps、p95 16.8ms；但点击开始后主线程会被场景构建与 WebGL 着色器编译阻塞约 **7.8 秒**（2560×1440@1.5 实测；low 画质约 5.7 秒），期间没有任何加载反馈，体感像“卡死”，且每次重开都重复。
- DevTools CPU Profile（开发构建，7.96s 启动）：`getProgramInfoLog` 占 **4.9 秒（61.6%）**、`getExtension` 约 0.69 秒，几何/模型构建合计约 1 秒——冷启动瓶颈是着色器编译，不是几何生成。
- 开局 0:10 首波兵线出现 **783ms** 长帧，随后约 250ms 内有多次 100–280ms 毛刺；0:20 左右首次技能/特效还会再触发约 200ms 毛刺。对比实验：给 `.hud-banner` 注入 `animation:none; filter:none` 后，0:10 的毛刺完全消失——主因是「全军出击」横幅动画中的 `filter: blur`、`letter-spacing` 与大面积文字重绘，而非小兵渲染本身。
- **v1.0.2 追加定位（移动时卡死）**：v1.0.1 的预热只覆盖出生点画面。玩家首次移动到河道时程序数 107→116，进入红方基地时再升到 123；渲染器内存中已上传几何由 865 涨到 1457、纹理由 88 涨到 110，同步出现 **267ms、367ms、612ms** 帧卡死与 255/380ms 长任务（整体仅 45.9 fps）。原因：红方英雄、9 座红塔、红方水晶、野怪与双 Boss 虽已创建视图，但一直处于距离裁剪/镜头外，首次进入视野才编译其着色器并上传几何/纹理。

**已落地措施**：

1. **可见加载与分阶段启动**：`startMatch()` 改为异步流程，先显示 `#match-loading` 遮罩（标题/阶段文字/进度条/旋转徽记/提示），每个阶段之间让出一帧；构建峡谷、创建实体、编译预热、进入战场各阶段依次更新。首次加载提示“首次进入会编译场景着色器…”，避免被误认为挂起。
2. **渲染器/世界/着色器跨局复用**：`GameRenderer` 不再每局销毁；`returnToMenu()` 只清实体视图并隐藏画布，下次开局复用同一 WebGL 上下文、世界、几何缓存和程序缓存；画质变化时重建世界，退出/刷新时统一释放。`teardownMatch(keepRenderer)` 管理生命周期。
3. **首波/首次技能预热**：加载阶段渲染一次“预热场景”——包含 4 种小兵 × 2 队（含主宰先锋）、12 种投射物形状与 12 种区域地面材质，以及全部预分配 VFX 与后处理。预热模型与材质**保持隐藏**而不是释放（释放会把程序与几何缓存一起清掉，首波重新编译）；只在渲染器 `dispose()` 时释放。这覆盖了后续的首次兵线与首次技能。
4. **首波分摊**：24 个小兵视图按每帧 4 个分批创建（约 0.1 秒内到齐）；头顶 UI 改为独立 2D Canvas 矢量重绘，不再为每个单位创建/更新 3D 血条网格与 CanvasTexture 标签（旧实现每个血条 3 个平面，首波一次多出 72 个 GPU 缓冲）。
5. **只合成动画的横幅**：保留渐变字、描边与静态投影，但关键帧只动画 `opacity/transform`；移除 `filter: blur(...)` 与 `letter-spacing` 补间，并加 `will-change: transform, opacity`（仅显示时）。视觉风格保留，首波不再触发大范围重绘。
6. **自适应画质**：开局 5 秒后，每 0.5 秒看一次平滑 FPS；连续 3 次（约 1.5 秒）< 35 且页面可见、未暂停时，按 high → medium → low 降一档，toast 告知并写入设置；手动改画质后本局关闭自动监控；`?autoQuality=0` 完全关闭。基准脚本固定带 `autoQuality=0`。
7. **未采用 `compileAsync`**：实测 `compileAsync` 生成约 106 个程序耗时 3.3s，随后首次渲染仍新增 96 个程序并阻塞 5.4s，程序总数翻到约 202，冷启动反而到 11.4 秒；因此改为“遮罩下的同步预热渲染 + 保留预热材质”，把编译固定在前台可见的加载阶段。
8. **全图实体预热（v1.0.2）**：`precompile()` 在遮罩下临时把全部 40 个实体视图（10 英雄 + 18 塔 + 2 水晶 + 10 野怪/Boss）设为可见并关闭其视锥裁剪，渲染一帧后再恢复原始可见性/裁剪状态（软件回退路径跳过，避免加重 SwiftShader 负担）。这样红方与中立模型的首帧着色器、几何与纹理都留在加载阶段完成，对局中首次走到任意区域不再触发。

**优化前后对比**（RTX 3070 / ANGLE D3D11 / 1440×900 / 极致 high，空闲为主）：

| 指标 | 优化前 | 优化后 |
|---|---|---|
| 点击开始 → 可操作 | 约 7.8 秒无反馈冻结；每次重开重建 | 首局约 10–12 秒带进度加载（1440×900 实测 12.2 秒；4K 画布 11.3 秒）；重开/大厅再开约 2.0 秒 |
| 0:10 首波长帧 | 约 783ms，随后多次 100–280ms | 单次约 50–83ms；0:20 的约 200ms 毛刺不再出现 |
| 首次跨区域移动 | 进入河道/红方基地出现 267–612ms 卡死；平均 45.9 fps；程序 107→123、几何 865→1457 | 4K 画布依次瞬移河道、红方基地、野区、边路：60.2 fps，仅首帧 67ms，无 >40ms 长帧；程序 122→126、几何 2054→2067 |
| 1440×900 极致帧率 | 57.8–59 fps（p95 16.8ms） | 59.2–59.6 fps（p95 16.7–16.8ms，模拟 1.00×） |
| 着色器程序/缓存 | 每次开局重新编译；首访红方/野区才编译 | 首局全图预热后跨局复用；首局程序约 122 个，跨区域后最多 126 个 |

> 说明：首局为了预热全图实体与特效材质，冷编译总时长比原来略长（约 10–12 秒 vs 7.8 秒），但全程有加载反馈、可预期，并且换掉了首波卡顿、首次跨区域卡死与每次重开的重复等待；重开收益最大。若同机存在其它 GPU/CPU 重任务，启动耗时与帧率都会显著变差（实测同一构建曾因外部负载降到 52.6 / 27.5 / 11.7 fps），请先排除后台任务或远程桌面串流影响。

**验证**：E2E 已断言首次开局的加载遮罩出现与隐藏、重开的遮罩隐藏、返回大厅后再次开局（`#game-stage.is-active`、10 英雄、`loading=false`），并覆盖 WASD 与右键移动；跨区域卡顿用脚本在每个区域瞬移相机/玩家并采样 rAF 帧间隔、`renderer.info` 程序/几何/纹理计数验证（1440×900 与 4K 画布各一次；4K 结果见上表）。自适应降档用 CDP CPU 20× 节流手工验证（high → medium → low，两条 toast 出现，并写入设置）。

### 6.5 图标与头像体系验收（v1.1.0）

**范围**：将界面中所有“单字/文字占位”替换为真实图标：技能/被动、装备、铭文、分路、英雄徽章、增益、商店页签、玩法指南、设置分区、HUD 胶囊、导航/标题图标，以及选人、HUD、图鉴、计分板、暂停、结算、小地图的英雄头像。品牌书法印章（主菜单“王”“重燃”、结算“荣耀/再战”）与「燃」水印作为原创视觉识别保留。

**图标集与来源**：

| 项 | 结果 |
|---|---|
| 数量 / 映射 | **115 个唯一 Game Icons**：技能 50、装备 24、英雄徽章 10、铭文 5、分路 5、增益 5、商店页签 5、指南 6、设置 3、HUD 胶囊 2；10 个映射对象 / 115 项全部被使用 |
| 作者（8 位） | Lorc 69、Delapouite 34、Skoll 4、Carl Olsen 2、Sbed 2、Willdabeast 2、Zeromancer 1（CC0，仍署名）、Caro Asercion 1 |
| 许可与来源 | [Game Icons](https://game-icons.net) / Iconify `game-icons` 集；[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)；输入清单 `scripts/game-icons/selection.json`、`authors.json`；自动生成 `src/ui/gameIcons.generated.ts`（115 项 markup/author/name）与 [docs/icon-credits.md](../icon-credits.md)（逐图标来源页与署名） |
| 生成校验 | `node scripts/fetch-game-icons.mjs --batch --no-sheets`：115/115 下载成功（单图标端点 HTTP 429 时自动回退批量端点），每个 SVG 校验 512×512 单根、安全标签/属性、仅 `currentColor`/`none`；映射与选择清单逐项一致；重跑字节一致 |
| 审阅图 | `artifacts/icons-skills.png`（50）、`icons-items.png`（24）、`icons-misc.png`（41）；DOM 自检数量、64px 渲染尺寸、无裁切/重叠；人工复核图标语义与可读性 |
| 游戏内署名 | 设置 → “素材与致谢”列出 8 位作者与 CC BY 3.0；菜单/选人页脚显示 “Game Icons (CC BY 3.0)”；`THIRD_PARTY_NOTICES.md`、README、docs 均可追溯 |

**英雄头像**：

- 10/10 头像：`src/assets/heroes/<id>.webp`，256×256 RGBA、透明背景，单张 12.7–18.5 KB、合计 **162.1 KB**；由 `scripts/render-hero-portraits.mjs` 从现有 3D 模型（`createHeroModel(heroId, 'blue')`）在 1024² WebGL 中渲染（MSAA、ACES、PBR+IBL、暖主光+冷补光+双色轮廓光，约 10–14° 3/4 视角）后下采样；无背光圆盘/外描边/滤镜环，透明边缘直接落在 `.ava` 英雄色径向渐变上。
- 取景：脸部中心统一 x=50%；眼线 40.5%–48.5%；逐英雄调整 span（亚瑟 1.48、后羿 1.54、妲己 1.60、韩信 1.60、蔡文姬 1.54、廉颇 1.52、李白 1.52、貂蝉 1.56、孙悟空 1.86、鲁班七号 1.60）；无地板/底座/UI。
- 复核：`artifacts/hero-portraits-contact.png` 展示 140px 大图与 88/56/44/34/26px 实际尺寸；在 44px 与 34px 下 10 张头像的面部可辨，26px 主要靠轮廓/配色/队伍环识别；WebGL 日志确认 NVIDIA RTX 3070（D3D11），脚本遇到 SwiftShader/软件回退会失败。
- 使用位置：选人英雄卡与阵容、图鉴侧栏与英雄头部、HUD 英雄面板与击杀播报、计分板、暂停摘要、结算双方表格/MVP、小地图（`Image` 预加载 + 队伍色圆环裁剪）；`HERO_PORTRAITS` 为唯一静态资源入口。

**自动化与布局巡检**：

- E2E 新增断言：主菜单 3 个导航图标 + 开始按钮印章图标且容器无文字；图鉴 10 头像加载、5 技能/6 装备图标、标题印章；指南 6 图标 + 目标印章；设置 3 分区 + “素材与致谢”；选人 10 头像加载（`data-portrait`）、5 技能/5 分路/5 铭文图标 + 开始印章；商店 5 页签/24 装备/标题印章；HUD 2 队伍徽章/2 胶囊/5 技能图标/HUD 头像；暂停、计分板、结算头像与 MVP 皇冠徽章；全部 `expectImagesLoaded` 以 `complete && naturalWidth > 0` 为准。
- 布局巡检：1440×900 下逐屏截图检查（主菜单、图鉴、玩法说明、设置、选人、对局、商店、计分板、暂停、结算）0 console error；1280×720 与 1920×1080 下检查主菜单/设置/选人：无横向溢出、设置弹窗无溢出且“素材与致谢”可见、10 头像与 5 技能图标正常；1280×720 的 E2E 全程通过。
- 交付截图：`docs/screenshots/` 8 张全部由最终 v1.1.0 构建重拍（`capture-screenshots.mjs`，0 page error）。
- 回归：加载遮罩/全图预热、跨区域移动、首波、商店、暂停、计分板、技能/普攻/回城、投降/胜利/重开/大厅再开局原路径全部保持通过；GPU E2E 2/2（30.7s + 14.2s），默认 SwiftShader E2E 2/2（1.8m + 1.2m）；GPU 基准 1440×900 极致 **59.91 fps / 16.7ms / 模拟 1.00×**（1,231 calls / 1,462,442 三角），与资产接入前同档，证明图标/头像未增加 3D 帧成本。

**已知边界**：没有像素级视觉回归，图标语义/头像观感由审阅图与人工复核；小地图 26px 下头像主要承担轮廓识别，仍以队伍色环与玩家金环做阵营/主控判断；头像不是官方立绘。资产成本：主 JS +166 kB（gzip +76.7 kB）、头像 WebP +162.1 kB（首次下载增加约 240 kB，gzip 约 +112 kB），仅影响首次加载，不进入每帧模拟/渲染循环。

### 6.6 推荐出装与自动普攻验收（v1.2.0）

**范围**：每位英雄的 6 件推荐装按顺序展示并支持一键购买；商店/设置可开“自动购买推荐装”（默认关闭）；玩家与服务端 Bot 可开关“自动普通攻击”（默认开启，不追击、泉水不触发）；选人/图鉴同步展示推荐顺序。

| 项 | 结果 |
|---|---|
| 推荐进度算法 | `src/game/data/build.ts#recommendedBuildState`：每英雄 6 件有效唯一推荐装；`ownedCount` / `nextItem` / `shortfall` / `canBuyNext` / `emptySlots` / `complete` / `full`；空背包、1 金边界、恰好够钱、已拥有、集齐、背包满均覆盖（`data.test.ts` 4 项） |
| 模拟层自动普攻 | 默认 `autoAttack=true`（玩家与 Bot）；空闲 `findAutoTarget`（英雄→小兵→野怪→塔→水晶，仅射程内）；`setAutoAttack(false)` 后停止；手动 `basicAttack` 仍成功；关→开恢复；泉水内不触发、离泉恢复；`MatchConfig.autoAttack` 仅影响玩家（`sim.test.ts` 3 项） |
| 模拟层自动购买 | 默认 `autoBuy=false`（Bot 不读取）；`setAutoBuy(true)` / `MatchConfig.autoBuy=true` 后按顺序每 tick 至多买一件；金币不足/背包满/集齐时跳过；快照 `autoAttack`/`autoBuy` 同步（`sim.test.ts` 2 项） |
| 商店推荐面板 | 6 行 `.reco-step`（序号 1–6、图标、名称、已拥有√/下一件/价格/缺额）；下一件卡片 `.is-next` + “下一件”标签；`[data-shop-buy-next]` 主按钮（`is-ok` / `is-poor` / `is-full` / `is-complete`）；`[data-shop-toggle="auto-buy"]` 胶囊开关（`aria-checked`）；页脚 `[data-shop-reco]` 同步；快照签名含 `hero.autoBuy` |
| HUD 辅助条 | `.hud-assist` 位于控制台右上方（不增控制台高度）；`[data-hud="toggle-auto-attack"]`（`aria-pressed` + 开/关 + `data-hud-assist-auto`）；`[data-hud="quick-buy"]`（图标/进度/名称/价格/缺额/自动购买/栏满/已集齐）；tooltip `auto-attack` / `quick-buy` / `auto-buy` |
| 设置与持久化 | `DEFAULT_SETTINGS.autoAttack=true`、`autoBuy=false`；`storage.ts` 布尔白名单归一化；`modals` 玩法区新增两行开关并写入 `localStorage`；`main.ts` 的 `startMatch` 与 `applySettings` 同步到 `setAutoAttack` / `setAutoBuy`；旧存档自动补齐默认值 |
| 选人 / 图鉴 / 指南 | 选人 `.build-chip__no` 与图鉴 `.codex-item__no` 均输出 1–6；玩法说明新增自动普攻、推荐出装、一键购买、自动购买文案与 11 个键位；暂停设置摘要显示自动普攻开/关 |
| 单元 / E2E | 单测 102（+9：sim +5、data +4）；E2E 2/2 在 SwiftShader（2.7m + 1.0m）与 GPU（37.0s + 13.2s）通过，新增设置开关、推荐出装、快捷/自动购买、自动普攻停/启、重开复位断言；0 pageerror / 0 console error |
| 布局巡检 | 1280×720 / 1440×900 / 1920×1080：HUD 辅助条不遮挡操作提示/小地图/回城条；商店右栏 6 步 + 4 件已购时仅“已购列表”内部滚动，面板无溢出；设置弹窗新增两行后在 1280×720 底部仅余 1px 内部滚动、1366/1440/1920 完全无滚动；指南/图鉴/选人正常；0 console error |
| 性能 | GPU 基准 1440×900 极致：**59.91 fps / 16.7ms / 模拟 1.00×**（与 v1.1.0 同档）；HUD 辅助条随 12.5Hz 快照按签名更新，自动购买默认关闭时每 tick 仅一次布尔判断 |
| 构建增量 | 118 模块、约 2.17 MB；主 JS 1,188.60 kB（gzip 377.82）、CSS 202.45 kB（gzip 36.90）；无新增图片/外部资源；未新增图标署名项 |
| 截图 | `docs/screenshots/` 8 张由 v1.2.0 生产构建重拍：`shop.png` 展示推荐出装面板；`hero-select.png` 展示推荐装 1–6；`game-start.png` / `gameplay.png` 展示 HUD 辅助条 |

**已知边界**：自动普攻只打射程内、不追击；移动/施法/引导/回城/被控/泉水内不触发；推荐装顺序固定，不随分路/局势/敌阵变化；自动购买不做局势判断、不卖装备；E2E 的自动购买用 `debugAddGold` 加速（真实对局由被动金币与击杀自然积累），未覆盖“金币刚好在 tick 边界够/不够”的极端时序（单测已覆盖 1 金边界与每 tick 至多一件）。

### 6.7 瞄准、信号、多杀与目标面板验收（v1.3.0）

**范围**：技能按住瞄准/松开施放/右键取消；多杀（双杀→五杀）与连杀称号播报；小地图左键/右键与 `G` 信号（世界/小地图/音效/队友限时响应）；悬停敌方目标面板；补刀金币飘字。不改英雄/装备数值与既有经济规则。

| 项 | 结果 |
|---|---|
| 瞄准纯函数（`aim.ts`） | 40 个主动技能 shape 合法：`self` 无预览、`direction` 射程 >0、`point` 射程与半径 >0；亚瑟 E 落点 AoE 半径 4，妲己 Q 纯方向无 AoE；`clampAimPoint` 截断/零射程/非有限输入；`buildSkillAimPreview` 复制 origin（`aim.test.ts` 4 项） |
| 输入与施放 | `consumeSkillPress/Release` + `isSkillDown`；轻点（同帧按下+松开）即时施放；按住显示 `.hud-aim` 与技能 `.is-aiming`；松开 `castSkill`；右键取消不施放/不移动/不耗蓝；瞄准中左键不普攻；自身技能即时施放；冷却/蓝量/硬控等不满足走原 `skillFail`；`endFrame()` 清理阵亡/未消费按键 |
| 渲染预览 | 3 个常驻预览 mesh：薄射程环、落点 AoE 环、方向线；`updateRings()` 按 `buildSkillAimPreview` 位置/缩放/颜色更新；无预览/阵亡隐藏；`dispose()` 释放几何与材质；不改变常规帧 draw call |
| 多杀/连杀 | 10s 滚动窗口；`kill` 事件 `multiKill`（2–5）与 `streakTitle`（3–8）；公告优先级 `firstBlood → multiKill → streak → kill`；英雄阵亡清空多杀链；不改变金币/经验/助攻（`sim.test.ts` 2 项 + `aim.test.ts` 称号映射 2 项） |
| 信号与 AI | `getLastPing(team?)` 返回最新记录副本、按队伍过滤、新对局为空；小地图左键=`attack`、右键=`retreat`、`G`=`onMyWay`；世界 VFX 环 + 小地图 2.6s 标记 + `ping` 音效 + HUD 短提示；Bot 仅对 4s 内队友信号做限时响应，低血/回城/紧急守家优先，不冲敌方泉水；无信号轨迹不变（`sim.test.ts` 1 项 + `ai.test.ts` 1 项） |
| 目标面板 | 悬停存活敌方英雄显示 `[data-hud-target].is-on`（头像/名称/等级/定位/血蓝/KDA/补刀/6 格装备）；移开/目标阵亡/暂停/浮层打开隐藏；`pointer-events:none`；仅 id 变化时通知，签名缓存避免逐帧重建（E2E 断言） |
| 金币飘字 | `FLOATING_GOLD_REASONS` 含补刀/分享/野怪/击杀/助攻/推塔/团队推塔/团队 Boss/出售；排除被动/调试/购买；玩家正金币显示 `+N 金币`（`aim.test.ts` 白名单断言 + 手工抽查） |
| 单测 / E2E | 单测 **113/113**（sim 75、AI 13、data 14、aim 7、lineup 4）；E2E **2/2**：SwiftShader 2.8m + 1.1m（3.9m）、GPU 39.2s + 13.1s（52.3s），0 pageerror / 0 console error；既有 v1.2 推荐出装/自动购买/自动普攻断言全部保持 |
| 布局巡检 | 1280×720 / 1440×900 / 1920×1080：`.hud-aim` 位于辅助条左侧（x 572–763 / 686–877 / 1031–1222），与自动普攻、快捷购买、操作提示零重叠；`.hud-target` 位于左上信息胶囊下方（14,78 / 14,86 / 16,96；296/296/320 宽），不遮小地图与公告；操作提示新增 `G 信号` 不溢出；指南 12 键位；0 console error |
| 性能 | `node scripts/benchmark.mjs --gpu`（采样 12.003s）：1440×900 极致 **59.9 fps / 16.7ms / 模拟 1.00×**，1,231 calls / 1,462,291 三角、几何 2,054、纹理 88，与 v1.2 同档；预览 mesh 仅瞄准时可见 |
| 构建增量 | 120 模块、约 2.19 MB；主 JS 1,202.40 kB（gzip 382.27）、CSS 206.70 kB（gzip 37.62）；无新增图片/图标/外链；新增 1 个程序化音效 `ping`（31→32） |
| 截图 | `docs/screenshots/` 8 张由 v1.3.0 最终构建重拍；瞬态验收截图（瞄准/目标面板/信号）保存在 `artifacts/v13-*.png`（gitignored） |

**已知边界**：技能指示器是范围/落点/方向示意，鲁班 E 等锥形/持续技能不逐像素对应；自身技能即时施放；瞄准期间不单独禁用自动普攻（角色未移动时仍可能自动出手）；目标面板仅悬停存活敌方英雄且不显示敌方技能冷却；信号为单机沟通，AI 响应限时且可能被低血/回城/守家/危险区域抑制；金币飘字按来源白名单，不含被动金币与调试加金。

### 6.8 王者式 HUD 技能弧验收（v1.3.1）

**范围**：被动与 Q/E/R/F 移入右下角技能弧（围绕普攻键的四分之一圆）；底部控制台移除血条、蓝条与护盾条；操作提示移到小地图上方；瞄准提示条跟随技能区。不改数值、输入绑定、AI、经济与既有 v1.3 交互。

| 项 | 结果 |
|---|---|
| 技能弧几何 | 实测三档：1280×720 技能区 152px、Q/E/R/F 46px、普攻 62px、被动 30px；1440×900 为 182 / 54 / 74 / 36px；1920×1080 为 199 / 60 / 82 / 40px。Q 在普攻左侧、E 左上、R 更上、F 正上方（F 与普攻同 x）；相邻技能圆心距约 51 / 61 / 66px，按钮间留 4.7–7.1px 净空，无重叠；技能区贴右下角（右/下边距 12/14/16px） |
| 精简控制台 | `.hud-console` 不再包含 `[data-hud-skill]`、`.hc-attack`、`[data-hud-hpbar]`、`[data-hud-hpfill]`、`[data-hud-shieldfill]`、`[data-hud-mpfill]`；经验条 `.hc-bar--xp` 保留（4px，≥1700px 为 5px）；头像、等级、名称/定位、KDA、补刀、装备、金币、商店、回城均可见；控制台宽度 500 / 562 / 640px，与技能区、操作提示、辅助条均不重叠 |
| 操作提示位置 | 改到小地图正上方左对齐；1280×720 盒子 (12, 362, 176×106)，距小地图 8px；1440×900 (14, 499, 196×117)，距 8px；1920×1080 (16, 613, 236×135)，距 10px；不遮小地图/控制台/技能弧，`G 信号` 等 11 项键位仍完整 |
| 瞄准提示位置 | 按住 Q 时 `.hud-aim` 位于技能弧正上方并右对齐：1440×900 为 (1236, 665, 190×30)，技能区顶 704（间距 9px）；1280×720 为 (1078, 518, 190×30)，技能区顶 558（间距 10px）；不遮技能按钮，对应技能高亮 |
| 交互回归 | 瞄准中/取消后技能按钮的 `elementFromPoint` 仍命中 `[data-hud-skill]`（F 槽）；点击技能按钮升级、冷却/蓝量显示、辅助条按钮与 Tooltip 均正常；按住瞄准/松开施放/右键取消、小地图左/右键与 `G` 信号、悬停目标面板、自动普攻开关全部通过 E2E；0 pageerror / 0 console error |
| 单测 / 构建 | 125 / 125 单测通过（含 healing 5、audio 4）；ESLint 0 error / 38 warnings；TypeScript strict 通过；生产构建 121 模块、约 2.20 MB（主 JS 1,208.78 kB / gzip 385.27、CSS 207.33 kB / gzip 37.72、three 619.96 kB / gzip 154.09、头像 WebP 约 166 kB） |
| E2E | GPU（RTX 3070 · ANGLE D3D11）3/3（25.2s + 32.3s + 13.3s = 70.8s）；SwiftShader 3/3（56.6s + 2.8m + 55.8s = 4.7m）；新增断言：技能弧 4 技能 + 被动 + 普攻的数量/位置/顺序/互不重叠、F 与普攻同 x、控制台无技能与血蓝条、经验条可见、操作提示在小地图上方且不与控制台/技能弧相交；既有回血/暂停静音用例通过 |
| 截图 | `docs/screenshots/` 8 张由 v1.3.1 生产构建重拍（对局两图显示技能弧与精简控制台）；三档 HUD 验收图 `artifacts/v14-hud-1280.png` / `v14-hud-1440.png` / `v14-hud-1920.png`，瞄准态 `artifacts/v14-hud-aim-1280.png` / `v14-hud-aim-1440.png`（gitignored） |

**已知边界**：技能弧为桌面鼠标 + 键盘布局，未实现移动端虚拟摇杆/触屏按键；普攻圆仅为就绪环指示，不能点击；底部不再重复显示血蓝盾，生命/法力精确值改由头像 Tooltip 与头顶信息层提供；技能指示器仍为范围/落点/方向示意（v1.3 既有边界）；不改动英雄、装备、经济、AI 或输入绑定。

### 6.9 回血 +N 数字与暂停静音验收

**范围**：持续回血（泉水 7% 最大生命/秒、自然 `hpRegen`、霸者重装脱战 1% 最大生命/秒）以绿色 `+N` 飘字显示；任何 `ui.isPaused()` 状态（Esc 暂停菜单、商店、按住 Tab 计分板、设置弹窗）下背景音乐完全停止并在恢复后继续。不改回血/伤害数值、既有 `heal` 事件语义、`healingDone` 统计与战斗音效。

| 项 | 结果 |
|---|---|
| 回血飘字（真实对局，独立探针） | 泉水（蔡文姬 Lv1，3950 最大生命，hpRegen 8）：期望 `7%×3950+8=284.5/s`，3.158s 窗口内 regen 事件 284.5×3，DOM `.dmg--heal` 实际新增 `["+285","+285","+285"]`，事件→浮字一一对应（30586→30608ms 等）；自然回复（离开泉水，inFountain=false）：`["+8","+8"]`；霸者重装（脱战 ≥3s，maxHp 5350、hpRegen 28）：期望 `28+1%×5350=81.5/s`，`["+82","+82"]`；脱战门控窗口事件 `[28,28,29.78,81.5]` 对应浮字 `[+28,+28,+30,+82]`；满血 2.27s 内玩家 regen 事件 0、无 `+0`；全程 20 个 heal 浮字全部为正整数，无 `+0/+NaN/+Infinity/负值` |
| 数值与语义保持 | 泉水窗口 HP 987.5→1916.87（Δ929.37，模拟推进 3.27s≈930.3），未决 pending 75.87 ≤ 允许上限 320.64；`healingDone` 0→0；regen 窗口内 `heal` 事件 0、SFX 振荡器 0；直接 `healUnit(300)` 返回 324（含 8% healPower）、`heal` 事件 `{amount:324,sourceId:1,targetId:1}`、DOM `+324`、`healingDone`→324、4 个治疗 SFX 振荡器全部保留 |
| 暂停静音（硬断言：0 新音乐振荡器 + 音乐总线断开/增益 ≤0.005） | Esc 暂停 1818ms：音乐振荡器新增 0，战斗音乐总线 `disconnect()`（outgoing=[], reachesDestination=false），SFX 总线保持连接、AudioContext running；恢复后 1.598s 内 14 个音乐振荡器、步进中位 0.2885s（战斗 104BPM），新总线值 0.45；商店（P）1806ms、Tab 计分板 1812ms、暂停内设置弹窗 1817ms 均 0 起音 + 音乐总线断开；关闭后均恢复 0.2885s 步进；暂停中打开设置仍触发 2 个 UI SFX 振荡器（音效可用）；关闭设置后仍暂停 1330ms 保持静音 |
| 返回大厅 | 暂停 →「返回大厅」：`screen=menu`、`paused=false`（暂停标志未卡住）；菜单窗口 2007ms 内 12 个音乐振荡器，步进中位 **0.4167s**（menu 72BPM，非战斗），新音乐总线 value 0.45 可达 |
| 单元测试 | 新增 `healing.test.ts` 5 / `audio.test.ts` 4；全量 **125/125**（7 文件，约 30s）通过 |
| E2E | `feedback.spec.ts` 新增用例通过；独占运行 `npx playwright test` **3 / 3 通过（4.7–5.0 分钟：feedback 约 57–60s + game.spec 2.8–2.9m + 1.0m，SwiftShader）**；断言泉水 `+N`、`healUnit +500` 与 `healingDone +500`、Esc/商店/Tab/设置/返回大厅静音与恢复、0 pageerror/0 console.error；并发负载下 game.spec 曾触及 300s 用例超时（非断言失败），告警见 §1.1 运行提示 |
| 独立验证 | 独立 verifier 在另一端口与独立构建（JS SHA-256 与 lead 构建一致）上用原子采样 + 音频图拓扑探针跑出 **27/27 PASS**（71.1s；`pageerror` 0 / `console.error` 0）；首轮在与其他浏览器任务并发时出现 5 个计时/采样伪失败（进入对局 146.9s，模拟 6.7s/实时 19.9s），修正为模拟时间/音频时钟判定后重跑通过；脚本与两轮证据在 `artifacts/verify-feedback/`（gitignored） |
| 静态与构建 | `npm run check`：ESLint 0 error / 38 warnings、`tsc --noEmit` strict、125 单测、`vite build` 121 模块（约 332ms）全部通过 |

**已知边界**：持续回血按 1s 聚合（首个数字约 1s 后出现），非逐帧飘字；暂停中修改音乐音量只记忆、恢复时应用到新总线；恢复从当前情绪第 0 步重播而非断点续播；暂停期间 SFX 与 UI 点击音仍可听（仅背景音乐静音）；`regen` 飘字对全场英雄生效（队友/敌方可见，伤害数字开关关闭时一并隐藏）；`regen` 不计入“治疗”统计也不触发治疗音效；已验证泉水/自然/霸者重装与既有 `heal` 路径，未逐一回归 10 英雄全部技能的治疗分支（由既有单测与统一 `heal` 事件路径覆盖）。本地并发截图/其他浏览器任务会显著拖慢 SwiftShader；探测脚本应以模拟时间/音频时钟为准。

---

## 7. 调试与复现

| 场景 | 方法 |
|---|---|
| 复现指定对局 | `await __HONOR_ARENA__.startMatch({ seed: 42, playerHeroId: 'daji', playerRole: 'mid', difficulty: 'normal' })`；同种子同操作可复现。`startMatch` 现在返回 Promise（加载遮罩/预编译完成后 resolve）；也可直接点 UI「开始对局」 |
| 快进时间 | `__HONOR_ARENA__.debugAdvance(60)`（1/30 步进并刷新事件/HUD）；`sim.debugSetTime()` 对齐波次 |
| 直接判胜 | `__HONOR_ARENA__.debugWin('blue')`；`debugWin` 只销毁对方水晶 |
| 单测复现 | 参考 `tests/unit/sim.test.ts` 中 `castSkill`/`debugSpawnMonster` 等用法 |
| 查看 AI 行为 | `getAIController().bots`、`coordinator`、`stats`；AI-vs-AI 测试用 `controlPlayer: true` |
| 线上验证 | `node scripts/verify-online.mjs`；`ONLINE_URL=...` 可换地址 |
| E2E 失败 | 查看 `test-results/**/error-context.md`、trace（`npx playwright show-trace`）与 video；CI 下载 `playwright-report` artifact |
| 性能问题 | 先看 `getAppState().fps`、`quality`、`loading` 与 `loop`；确认没有触发自动降档（`?autoQuality=0` 可固定档位）；尝试 `?quality=low`；确认硬件加速未被禁用、后台没有其它 GPU/CPU 重任务与远程桌面串流；用 DevTools Performance 面板定位 draw call / 三角量 / 长任务 |

**常见测试故障**：

| 现象 | 排查 |
|---|---|
| Playwright 等待 `webServer` 超时 | 端口 4173 被占用或 `strictPort` 冲突；先 `npm run build`；杀掉占用进程或复用已启动的 preview |
| E2E 超时 / 极慢 | 并发截图或浏览器任务抢占 CPU；独占运行；CI 环境检查 SwiftShader 是否可用 |
| 加载遮罩看起来停留很久 | 首局需冷编译并预热全图材质（约 10–12 秒，弱机更久）；确认标题/阶段文字在推进、没有报错；之后的重新开局会复用缓存（约 2 秒）；若机器同时有渲染/编译任务，先释放资源 |
| 游戏自动变糊 / 画质被改 | 连续 FPS < 35 触发了自适应降档；设置中可改回（本局不再自动改）；基准/排查用 `?autoQuality=0`；根本原因可能是集显、远程桌面或后台抢 GPU |
| 单测失败但本地通过 | 依赖真实时间的断言？全部用模拟步进；检查 Node 版本（≥22.12）；清除 Vitest 缓存 |
| `npm run build` 类型错误 | 先 `npm run typecheck` 定位；检查是否改了 `types.ts` 而漏改引用 |
| 线上白屏/资源 404 | 检查 `vite.config.ts` 的 `base: './'` 与 Pages 路径是否 `/wangzhe-arena/`；确认 `deploy.yml` 成功；强刷 / 检查 Pages 设置 |

---

## 8. 测试如何随功能扩展

- **新增英雄/技能**：在 `sim.test.ts` 补「技能可施放 + 命中/治疗/护盾 + 失败路径 + 关键机制/被动」；在 `data.test.ts` 的定位覆盖与技能完整性断言中自动覆盖；必要时在 `ai.test.ts` 补 AI 施法顺序。
- **新增装备**：在 `sim.test.ts#items` 补购买/出售/被动触发/冷却/优先级边界；`data.test.ts` 校验价格与字段。
- **AI 改动**：保持确定性与性能断言；新增行为需同时验证 easy/normal/hard 的可观察差异，避免只写“跑完不崩”。
- **UI / 新界面**：E2E 用 `data-*` 钩子选择器，断言真实状态（`getSim`/`getSnapshot`）而非仅文本；新增主流程时优先扩展现有 serial 用例或新建独立用例；默认 SwiftShader 路径约 2–4 分钟，GPU 模式独占约 1 分钟、冷编译/并发时 1–2 分钟，避免无谓等待。
- **图标 / 头像改动**：图标以 `scripts/game-icons/selection.json` 为清单，在 `src/ui/gameIcons.ts` 维护映射；新增/替换后运行 `node scripts/fetch-game-icons.mjs`（网络可用时）刷新数据、署名与审阅图，并在 E2E 增加关键容器断言；头像重拍后运行 `node scripts/render-hero-portraits.mjs` 并复核接触表。不得从《王者荣耀》或其他商业游戏提取图标/头像；新增外部图标须记录来源、作者与许可。
- **渲染 / 性能改动**：跑默认 SwiftShader 基准与 `npm run bench:gpu` 对照；涉及画质/渲染路径时再跑 `npm run test:e2e:gpu`，确认没有误触发软件回退或破坏高画质路径。
- **数值改动**：同步 `balance.md`、`data.test.ts` 与 `sim.test.ts` 中硬编码期望；优先用常量/公式断言而非魔法数字。
- **性能改动**：用 `getAppState().loop`、DevTools 或新增基准记录前后对比；避免在循环内新增每帧 A* 或 DOM 重建。

---

## 9. 已知测试债与注意事项

| 项 | 说明 | 建议 |
|---|---|---|
| Lint 告警 | 39 条 warning（未使用变量/常量、`prefer-const`），0 error；`docs/**`、`dist/**` 等被忽略（随清理递减） | 逐步清理；暂不阻断 CI |
| 无覆盖率门禁 | 未接入 `@vitest/coverage-v8`，无覆盖率报告/阈值 | 后续接入；优先保证规则路径覆盖 |
| 无视觉回归 | 截图需人工查看；E2E 只断言关键 DOM/状态 | 可加像素阈值对比（注意字体/GPU 差异） |
| 图标语义与头像视觉 | 115 个 Game Icons 的选用属编辑判断（部分技能为意象化表达，如“背水一战”用背刺图形）；头像为 3D 模型棚拍，风格与官方立绘不同且小地图 26px 下主要靠轮廓/队伍环辨认 | 以审阅图/接触表人工复核；新增英雄/技能时同步审阅映射；不做“像官方图标”的承诺 |
| 跨浏览器空白 | 仅 Chromium 自动化；Firefox/Safari 与移动端未验证 | 发布前手工抽查；后续加 Playwright Firefox/WebKit（WebGL 依赖较重） |
| 软件渲染慢 | SwiftShader 下 E2E 约 2–4 分钟，截图每张数秒；并发时可能触发 300s 超时 | CI 已配重试；本地独占运行；不要并发截图与 E2E |
| 自适应画质未自动化 | 自动降档逻辑（阈值/次数/手动改回/URL 关闭）目前仅用 CDP CPU 节流手工验证，E2E 不做 FPS 断言 | 可加可注入的 FPS/时间源做单测或测试钩子；真实设备上再抽检阈值是否合适 |
| 跨区域首访未纳入 E2E | 全图实体预热的跨区域验证为一次性脚本（玩家/相机瞬移遍历河道、红方基地、野区与边路）；E2E 仅在出生点附近做 WASD/右键移动 | 新增大模型/材质后重跑区域巡检；后续可加一个自动巡检用例或截图 diff |
| 加载/底噪敏感 | 冷启动与帧率对同机并发 GPU/CPU 任务、远程桌面很敏感；无法在 CI 中稳定复现真实硬件性能 | 基准记录需注明并发负载；发布前在空闲环境复测；不要用共享/远程环境下的单次帧率下结论 |
| GPU 验收不在 CI | GitHub 托管 runner 无 GPU；`test:e2e:gpu` / `bench:gpu` 只在本地 RTX 3070 验证过 | CI 继续覆盖 SwiftShader 回退；如需自动门禁需自托管 GPU runner（当前不引入） |
| 整局 20:00 突然死亡 | 单测用 `debugSetTime` 覆盖规则；E2E 未实际跑满 20 分钟完整局 | 手工会话/`debugAdvance` 抽查；后续可加“快进到 19:55”的 E2E |
| 线上链路不在 CI | `verify-online.mjs` 为手动/发布后执行，GitHub Action 不轮询线上 | 发布后执行并记录；可加定时 smoke（谨慎频次） |
| 单测时长 | 全量约 28–47s（AI 240s 对局 2 次等；随机器负载波动） | 可接受；如需加速可缩短 AI 对局或拆分并行 |
| 历史脚本已清理 | `scripts/` 现保留 `smoke.mjs`、`capture-screenshots.mjs`、`verify-online.mjs`、`benchmark.mjs`、`fetch-game-icons.mjs`、`render-hero-portraits.mjs`、`portraits.html/js`、`game-icons/` 与 `README.md`；原 perf-inspect / e2e-flow / debug-time / ui-check / screenshot 等已删除 | 性能观测使用 `scripts/benchmark.mjs` + `getAppState().fps`/`loop` + DevTools；正式门禁以 Vitest + Playwright 为准 |
