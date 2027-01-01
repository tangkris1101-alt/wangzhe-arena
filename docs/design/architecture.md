# 架构设计 · Architecture

> **项目**：王者峡谷 · 重燃（Honor Arena: Reforged）— 5v5 网页 MOBA 复刻，非官方同人学习项目  
> **文档版本**：v1.3.1（2027-01-01）· 对应代码快照：`src/` 92 个 TS（57,341 行，含 742 行自动生成图标数据）+ 9 个 CSS（11,390 行），`tests/` 4,615 行  
> **权威基线**：若本文与代码不一致，以 `src/game/data/**`、`src/game/sim/**`、`src/main.ts` 为准。相关文档：[玩法设计](./game-design.md) · [美术方向](./art-direction.md) · [平衡](./balance.md) · [测试](./testing.md) · [部署](./deployment.md) · [路线图](./roadmap.md)

---

## 1. 概览与设计原则

王者峡谷 · 重燃是一个**零后端、纯静态**的浏览器 5v5 单机 MOBA：Vite 构建、TypeScript 编写、Three.js 渲染 3D 战场、DOM/CSS 渲染界面、Web Audio 合成全部声音。架构上最重要的一条边界是：

> **模拟层（`src/game/sim/**`）是唯一事实来源；渲染、UI、AI、音频只通过公开 API 与事件协作，绝不直接改写战斗状态。**

| 原则 | 落地方式 |
|---|---|
| **确定性模拟** | 模拟层不读墙钟、不读 DOM、不用 `Math.random`；固定步长 1/30s；全部随机数来自带种子的 `Rng`（mulberry32）。相同配置 + 种子 + 指令序列 ⇒ 相同结果（单测 `deterministic for a given seed` 验证）。 |
| **单向数据流** | 输入 → 模拟指令 → 固定步进 → 事件队列 + 状态 → 快照/事件 → 表现层。表现层只读。 |
| **表现与规则解耦** | 技能 id、数值、特效形状来自数据；`executeSkill()` 只做规则与事件，不触碰 Three.js / DOM。 |
| **数据驱动** | 英雄、装备、铭文、地图、对局常量位于 `src/game/data/**`；UI 与 AI 共用同一份定义。 |
| **零外部素材** | 运行时仅 `three`；模型/贴图/UI 图形/音效/音乐全部程序化生成。 |
| **可测试、可复现** | 模拟层在 Node 中直接运行（Vitest 75 项 sim 测试 + 7 项 aim 测试）；AI 可 AI-vs-AI 自动对局；Playwright 通过调试 API 断言真实状态。 |
| **性能护栏** | 固定实体上限、对象与几何缓存、低/中/高三档画质、软件渲染自动降档、HUD 节流。 |

### 1.1 技术栈与版本（`package.json`）

| 类别 | 依赖 | 版本 | 许可 | 用途 |
|---|---|---|---|---|
| 运行时 | `three` | ^0.188.0 | MIT | WebGL 渲染、后处理、动画、几何/材质工具（唯一运行时依赖） |
| 构建 | `vite` | ^8.4.6 | MIT | 开发服务器与生产构建（rolldown 内核） |
| 语言 | `typescript` | ^6.0.3 | Apache-2.0 | strict 模式类型检查（`tsc --noEmit`） |
| 单测 | `vitest` | ^5.1.2 | MIT | Node 环境单元测试（`tests/unit/**`） |
| E2E | `@playwright/test` | ^1.66.1 | Apache-2.0 | Chromium 无头端到端测试（默认 SwiftShader；可选 ANGLE 硬件 GPU） |
| Lint | `eslint` / `@eslint/js` / `typescript-eslint` / `globals` | ^10 / ^10 / ^8 / ^17 | MIT | 代码规范（0 error 门禁） |
| 类型 | `@types/three` / `@types/node` | ^0.188 / ^26 | MIT | 类型声明 |
| Node | — | ≥ 22.12（CI 用 24） | — | 构建、测试与 CI |
| CI/CD | GitHub Actions + GitHub Pages | — | — | `ci.yml`、`deploy.yml` |

> 完整依赖许可见根目录 [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) 与 [docs/research/open-source.md](../research/open-source.md)。

---

## 2. 系统总览

```mermaid
flowchart LR
    subgraph Host["宿主 · src/main.ts"]
        Loop["主循环 rAF<br/>固定步长累加器"]
        Input["InputManager<br/>WASD / 鼠标 / QERF / B / P / Tab / Esc / Space"]
        Flush["flushEvents()<br/>事件分发"]
    end

    subgraph Sim["模拟层 · src/game/sim（纯 TS，无 DOM / Three）"]
        Match["MatchSimulation<br/>step(dt) · getSnapshot() · drainEvents()"]
        Skills["skills.ts<br/>40 个技能处理器 / 引导 / 引导结束"]
        Nav["NavGrid A*（78×78）"]
        AI["AIController<br/>9 × BotController + TeamCoordinator"]
        Data["data/**<br/>heroes / items / arcana / map / constants / lineup"]
    end

    subgraph View["表现层"]
        Renderer["GameRenderer<br/>Three.js 场景 / 相机 / VFX / 后处理"]
        Showcase["ShowcaseRenderer<br/>菜单与选人 3D 展示"]
        UI["UIController<br/>菜单 / 选人 / HUD / 商店 / 计分板 / 暂停 / 结算"]
        Audio["AudioManager<br/>WebAudio 合成音效与音乐"]
    end

    Input -->|"指令：basicAttack / castSkill / commandMove…"| Loop
    Loop -->|"每固定步 sim.step(1/30)"| Match
    Loop -->|"AI update（真实时间 dt）"| AI
    AI -->|"公开 API 指令"| Match
    Match --> Skills
    Match --> Nav
    Data -.-> Match
    Data -.-> AI
    Data -.-> UI
    Match -->|"drainEvents() → SimEvent[]"| Flush
    Match -->|"state（只读）"| Renderer
    Match -->|"getSnapshot() 深拷贝"| Loop
    Flush -->|"SimEvent[]"| Renderer
    Flush -->|"SimEvent[]"| UI
    Flush -->|"SimEvent[]"| Audio
    Flush -->|"damage / heal / regen / shield / gold → 飘字"| UI
    Loop -->|"快照 @80ms"| UI
    UI -->|"回调：onBuyItem / onRecall / onSurrender…"| Loop
    Renderer -->|"screenToWorld / pickEnemyAt"| Input
    Input -->|"鼠标 NDC / 世界坐标"| Renderer
```

### 2.1 一次主循环（`src/main.ts` 的 `loop`）

```text
rAF(now)
 ├─ rawDt = max(0.001, (now - lastFrame) / 1000)
 ├─ paused = ui.isPaused()          // 商店 / 暂停 / 计分板 / 弹窗打开时暂停模拟
 ├─ 若未暂停：
 │   ├─ processInput()               // 移动、普攻、右键、技能、回城、镜头、悬停敌人
 │   ├─ accumulator += min(rawDt, 0.75)
 │   ├─ while accumulator >= 1/30 且 steps < 12 且 phase==='playing'：
 │   │      sim.step(1/30); ai.update(1/30); accumulator -= 1/30
 │   ├─ 若 accumulator > 24×1/30 则清零（防止长时间卡顿后追帧爆炸）
 │   ├─ flushEvents()                // 渲染器 / UI / 音频 / 伤害与回血数字
 │   └─ phase==='ended' → queueMatchEnd()（延迟 2.4s 展示结算）
 ├─ samplePerformance(now, paused)   // 开局 5s 后连续约 1.5s FPS<35 → 自动降一档画质
 ├─ 若比赛已结束且未展示：倒计时 MATCH_END_DELAY → finishMatch() → 结算界面
 ├─ gameRenderer.update(paused ? 0 : dt, sim, 鼠标 NDC)   // 表现层永远读取最新状态
 └─ 每 80ms（HUD_INTERVAL）刷新 HUD + 小地图（读取 getSnapshot()）
```

- **渲染步**使用 `dt = min(0.05, rawDt)`，暂停时为 0（镜头与粒子冻结；UI 仍可交互）。
- **模拟步**恒为 `1/30s`；`MAX_CATCHUP_STEPS = 12` 限制单帧最多追 12 步；累加器单帧最多吸收 0.75s 的时间债（超出后丢弃，避免螺旋死亡）。页面长时间切后台后由 `visibilitychange` 自动打开暂停菜单，避免累积巨量步进。
- **结束延迟**：`MATCH_END_DELAY = 2.4s`，给水晶爆炸/击杀播报留出表现时间，之后进入结算。
- **开局加载**：`startMatch()` 为异步流程，先显示宿主加载遮罩 `#match-loading`，分阶段构建/部署/预热，再切到 game 画面；`getAppState().loading` 暴露加载状态。详见 §6.5。
- **重开 / 返回大厅**：`restart()` 复用上一局 `MatchConfig` 并换新种子；`teardownMatch(true)` 释放 AI、模拟与实体视图，但**保留渲染器、世界、几何/程序缓存与隐藏的预热模型**，因此重开/返回大厅再开约 2 秒；画质变化时重建世界；`cleanup()` 在卸载时全部释放。详见 §6.5。
- **AI 驱动**：AI 只通过 `MatchSimulationApi` 发送指令，不写 `sim.state`；`AIController.update(dt)` 在每个固定步后调用，自身按难度节流决策（见 §5）。

---

## 3. 目录结构与关键文件

```text
src/
├─ main.ts                    # 宿主：屏幕状态机、主循环、输入→指令、事件分发、加载/自适应画质、暂停/结算、调试 API（~960 行）
├─ game/
│  ├─ input.ts                # 键鼠状态、游戏键拦截、技能槽 0–3 映射、WASD 向量、Ctrl 检测
│  ├─ audio.ts                # Web Audio 合成器：32 种 SFX + 4 种音乐情绪、音量、解锁
│  ├─ data/                   # ★ 单一事实来源
│  │  ├─ constants.ts         # MATCH 数值、难度、分路、画质预设、默认设置、存储键
│  │  ├─ heroes.ts            # 10 英雄：属性/成长/被动/4 技能/推荐出装/铭文/要诀/台词/背景
│  │  ├─ build.ts             # 推荐出装进度计算（顺序/已拥有/下一件/缺额/背包满/已集齐），UI 与模拟层共用
│  │  ├─ aim.ts               # 技能瞄准预览纯函数（range / AoE / dash 落点 / 光标截断）
│  │  ├─ titles.ts            # 多杀（10s 窗口）与连杀（3–8 杀）称号表及辅助函数
│  │  ├─ items.ts             # 24 件装备（属性/被动/价格/标签/品阶）
│  │  ├─ arcana.ts            # 5 套铭文
│  │  ├─ map.ts               # 160×160 地图：三路、18 塔、2 水晶、10 营地、障碍生成、寻路辅助
│  │  ├─ lineup.ts            # 5v5 阵容分配（分支限界，确定性）
│  │  └─ stats.ts             # 属性默认值与叠加/缩放工具
│  ├─ sim/                    # ★ 确定性模拟层（~1.2 万行，无 DOM / Three 依赖）
│  │  ├─ match.ts             # MatchSimulation：状态、伤害/治疗/状态/经济/兵线/塔/野怪/Boss/回城/胜负（~4,800 行）
│  │  ├─ skills.ts            # 40 个主动技能处理器、引导、位移、弹道/区域钩子（~1,300 行）
│  │  ├─ nav.ts               # 78×78 导航网格 + A*、动态障碍（塔/水晶）、分路寻路
│  │  ├─ items.ts / rng.ts / math.ts
│  │  ├─ types.ts             # 全部共享契约：实体、SkillDef、SimEvent、MatchSnapshot、API（~1,100 行）
│  │  ├─ ai/                  # controller / bot / team / lane / jungle / support / combat / macro / skills / shared
│  │  └─ README.md            # 模拟层详细规则与 API 说明（推荐先读）
│  ├─ render/                 # ★ Three.js 表现层（~3.1 万行）
│  │  ├─ renderer.ts          # GameRenderer：场景装配、实体视图、事件→动画、相机、后处理（~1,180 行）
│  │  ├─ overhead.ts          # OverheadUI：屏幕空间 2D 头顶 UI（等级徽章 / 分段血蓝条 / 护盾 / 名称 / 碰撞错层，~690 行）
│  │  ├─ world.ts             # 天空穹顶着色器、雾、灯光、地形/道具层装配
│  │  ├─ camera.ts            # 等距跟随相机、鼠标前瞻、缩放、震动、投影/拾取
│  │  ├─ vfx.ts               # VFXManager：33 种技能特效、弹道、区域、粒子（~1,400 行）
│  │  ├─ showcase.ts          # 菜单/选人 3D 展示台（单个英雄、符文台、Bloom）
│  │  └─ models/              # 材质工具、英雄/野怪/塔/小兵/水晶模型与地形/道具（~2.4 万行）
│  └─ ...
├─ ui/                        # ★ 纯 DOM/CSS 界面（~0.7 万行）
│  ├─ index.ts                # createUI / UIController：屏幕切换、暂停语义、设置、提示、弹窗
│  ├─ menu.ts / heroSelect.ts / hud.ts / hudShop.ts / hudScoreboard.ts / hudPause.ts / postgame.ts
│  ├─ minimap.ts / modals.ts / tooltip.ts / tooltips.ts / particles.ts / art.ts / helpers.ts / storage.ts
│  ├─ types.ts                # GameUI / UIHost / UIOptions 等宿主契约
│  └─ demo.ts + demo.html     # 独立 UI 演示页（开发/历史截图用；生产入口与 CI 均不加载）
├─ styles/                    # main / host / menu / hero-select / hud / overlays / postgame / ui / demo
└─ vite-env.d.ts
tests/unit/{sim,ai,data,aim,lineup,healing,audio}.test.ts   # Vitest 125 项
tests/e2e/{game,feedback}.spec.ts          # Playwright 3 个用例（默认 SwiftShader；GPU 配置另有断言）
scripts/                                    # 截图 / 在线验证 / smoke / SwiftShader 与 GPU 基准
.github/workflows/{ci,deploy}.yml
```

### 3.1 依赖方向（禁止反向依赖）

```text
data  ◀── sim  ◀── ai（仅用 MatchSimulationApi）
  ▲        ▲
  │        └──── UI（只读 snapshot 类型与常量、数据）
  └────────────── render（只读 sim 类型/数据）
main.ts ── 组装以上全部；input / audio 为宿主服务
```

- `sim/**` 不 import `ui`、`render`、`main`、`three`、DOM 类型与浏览器 API。
- `data/**` 仅依赖 `sim/types.ts` 与 `sim/rng.ts`（地图障碍生成用确定性 RNG；`build.ts` 另引用 `sim/items.ts` 的 `MAX_ITEMS` 常量，无运行时循环依赖）。
- `ui/**` 不 import `render`；3D 展示台由宿主挂在 UI 预留的 DOM 容器中（`#hero-preview-host`、`#menu-showcase`）。
- **坐标与朝向约定**：模拟层 `facing` 以弧度表示（0 → +X，π/2 → +Z）；模型正面为 +Z，渲染层用 `group.rotation.y = Math.PI / 2 - facing` 对齐。地图 `x` 向东、`z` 向南；小地图/相机方向一致（蓝方左下、红方右上）。

---

## 4. 模拟层

### 4.1 `MatchSimulation` 公开面

入口：`src/game/sim/index.ts` 导出 `MatchSimulation`、`isEnemyFaction`、`NavGrid`、`executeSkill`、`tickChannel`、`endChannel`、`ITEM_PASSIVE`、`hasItem`/`collectItemStats`/`sellValue` 等，以及 `types.ts` 全部类型。

| 分类 | 方法（`MatchSimulationApi` + 扩展） |
|---|---|
| 步进 / 事件 | `step(dt)`、`drainEvents()`、`getSnapshot()` |
| 查询 | `getPlayer()`、`getHero(id)`、`getEntity(id)`、`getHeroes(team?)`、`getEnemyHeroes`、`getAllyHeroes`、`getMinions(team?)`、`getTowers(team?)`、`getMonsters()`、`getCrystal(team)` |
| 玩家操作 | `commandMove(id, target)`、`commandAttack(id, targetId)`、`setMoveDirection(id, dir)`、`stop(id)`、`basicAttack(id, targetId?)`、`castSkill(id, slot, aim, targetId?)`、`levelUpSkill(id, slot)`、`buyItem(id, itemId)`、`sellItem(id, slot)`、`startRecall(id)`、`cancelRecall(id)`、`setAutoLevel(id, on)`、`setAutoAttack(id, on)`、`setAutoBuy(id, on)`、`surrender(team)`、`ping(id, pos, kind)`、`getLastPing(team?)` |
| 调试 | `debugWin`、`debugDamage`、`debugKill`、`debugAdvance`、`debugSetTime`、`debugSetLevel`、`debugAddGold`、`debugResetCooldowns`、`debugSpawnMonster`、`debugSpawnMinion` |

- `state` 是实时可变状态（`MatchState`），**只允许模拟层写入**；渲染/UI 优先用 `getSnapshot()`（只读、深拷贝、HUD 约 12.5 Hz 获取）或直接读取稳定的只读字段。
- `drainEvents()` 取走并清空事件队列；主循环每个渲染帧调用一次，按发生顺序分发给渲染器、UI、音频与飘字。
- 实体 id 全局递增（`nextId`）：英雄 1–10、塔 11–28、水晶 29–30、野怪 31–40，之后为小兵/弹道/区域/状态等。`state.heroes`/`towers`/`crystals`/`monsters` 数量恒定（10 / 18 / 2 / 10），小兵死亡即从数组移除。

### 4.2 固定步长与确定性

| 参数 | 值 | 位置 |
|---|---|---|
| 主循环固定步长 | `FIXED_DT = 1/30 s` | `src/main.ts` |
| 单帧最多追帧 | `MAX_CATCHUP_STEPS = 8` | `src/main.ts` |
| 模拟内子步上限 | `dt ≤ 0.25`，按 `ceil(dt / (1/30))` 均分，保证每子步 ≤ 1/30 | `match.ts#step` |
| 模拟时间 | 仅 `state.time` 累加，不读 `Date.now()` / `performance.now()` | `match.ts` |
| 随机源 | `Rng`（mulberry32）；种子 = `MatchConfig.seed`；AI 每个 Bot 由 `botSeed(seed, team, entityId)` 派生独立流 | `rng.ts`、`ai/shared.ts` |
| 地图障碍 | 固定种子 `0x0a11ce` 生成，与对局种子无关 | `data/map.ts` |
| 表现层随机 | 仅用于漂字抖动、粒子/音效变化，不回流到模拟 | `main.ts`、`vfx.ts` |

`step(dt)` 的子步循环把每步 `tick(sub)` 包在 `phase === 'playing'` 检查中；`tick` 顺序：时间推进 → 记录 `prevPos` → 刷兵/野怪/Boss/突然死亡 → 单位计时（状态、Buff、引导、复活、回城、`inFountain`）→ **自动购买 `updateAutoBuy()`** → 英雄更新（含空闲自动普攻）→ 弹道 → 区域效果 → 软分离 → 小兵 → 野怪 → 防御塔 → 光环 → 清理死亡小兵/过期效果。模拟层单测验证了 1/60、1/30 与大 dt 的等价时间推进和确定性。

> **确定性边界**：`performance.now()` 只用于 `AIController.stats`（调试耗时）与宿主帧计时，不影响决策；`Math.random()` 不出现在模拟层。相同种子 + 相同玩家指令序列（或 AI-vs-AI）可复现（`tests/unit/sim.test.ts`、`ai.test.ts`）。

### 4.3 战斗结算与技能执行

- **属性计算** `computeHeroStats(hero)`：`基础 + 成长×(等级-1) + 铭文 + 装备`，再叠加状态（加速/减速、攻速、增伤、减伤、暴击、吸血、冷却）、装备被动（博学者 AP ×1.25、近卫荣耀光环、红/蓝/暴君/主宰 Buff）、英雄被动（后羿日蚀、廉颇战意、李白剑气、鲁班叠层等），最后统一限幅（攻速 0.2–2.5、冷却缩减 ≤40%、减伤 ≤90%、韧性 ≤80%、移速 ≥0.8）。
- **伤害管线**：护甲/魔抗减伤 `def / (def + 600)`（真实伤害无视）；穿透/减抗后计算有效防御；增伤/减伤加法叠加；暴击（仅普攻，`critDamage` 默认 1.5）；护盾在防御后吸收；吸血；名刀/复活甲等保命被动；死亡处理与击杀/助攻结算；发出 `damage`/`heal`/`shield`/`death`/`kill` 等事件。
- **技能**：`castSkill` 校验冷却/法力/死亡/控制/沉默/层数/引导等（失败发 `skillFail`，原因枚举 `cooldown|mana|dead|stun|silence|stacks|range|invalid|channel`），然后进入 `skills.ts` 的 `executeSkill`。技能以 `skillId` 分派，读取 `data/heroes.ts` 的 `SkillDef`（伤害、加成、控制、治疗、护盾、位移、`vfx`、`ai` 提示等）。位移、引导、弹道、区域、二段技能、不可选中/无敌由 `match.ts` 提供原语，技能处理器通过 `SkillCastContext` 使用。
- **AI 提示**：每个技能带 `ai` 元数据（`role`、`minEnemies`、`enemyHpBelow`、`allyHpBelow`、`useOnMinions`、`maxRange` 等），AI 施法完全由这些提示 + 难度驱动，避免为每个英雄硬编码 AI 逻辑。
- **实体模型**：`Unit`（英雄/小兵/塔/水晶/野怪共用位置、生命、护盾、状态、受击信息）；`Projectile`、`AreaEffect`、`StatusEffect`、`Buff`、`ChannelState`、`DashState`、`RecallState`。小兵死亡即时移除，其余实体保留（`alive=false`）便于查询与复活/重生。
- **多杀与连杀（v1.3）**：`killUnit()` 用 `multiKills: Map<heroId,{count,lastAt}>` 维护 10s 滚动窗口；英雄阵亡时清空其多杀链；`kill` 事件附带可选 `multiKill`（≥2）与 `streakTitle`（阈值 3–8），公告按 `firstBlood → multiKill → streak → kill` 优先级发出，不改金币/经验/助攻。称号表在 `data/titles.ts`，HUD 与单测共用。
- **战术信号（v1.3）**：`ping(heroId, pos, kind)` 发 `ping` 事件并写入 `lastPingRecord`；`getLastPing(team?)` 返回按队伍过滤的副本。信号不产生移动/攻击指令；`AIController` 的 Bot 在 `think()` 中读取最近 4s 队友信号做限时响应（见 §5）。

详细规则与全部技能实现见 [`src/game/sim/README.md`](../../src/game/sim/README.md) 与 [game-design.md](./game-design.md)。

### 4.4 寻路与碰撞

- `NavGrid`：78×78 网格（`NAV_CELL_SIZE = 2`），覆盖 ±78；根据 `OBSTACLES`（116 个可阻挡物：岩石 38、遗迹 4、树 74）、基地墙体、塔、水晶、Boss 坑等烘焙静态/动态阻挡；塔与水晶被毁时 `unblockAt` 动态解除。
- `commandMove`：A* 求路，相同目标缓存不重算；不可达/被阻挡目标落到最近可走点；到点清空路径。
- 小兵使用**预计算分路绕塔路径**（6 条，按队伍方向反转）+ 缓存 A* 与堵路侧移，避免卡塔。
- 软分离：每个 tick 对英雄/小兵/怪物做轻量推开（Boss 质量大），不挤进障碍；这会让泉水挂机英雄产生约 2.5 格的轻微漂移（AI 测试已据此调整阈值）。
- 塔/水晶不可被技能选中（`canBasicAttackTarget` / 保护规则）；被保护的建筑免疫伤害（`debugDamage` 同样遵守，`debugKill` 除外）。

### 4.5 事件系统

`SimEvent` 定义于 `src/game/sim/types.ts`（约 40 种，均带 `time`）。覆盖：

| 类别 | 事件 |
|---|---|
| 战斗表现 | `damage`、`heal`、`regen`、`shield`、`status`、`basicAttack`、`skillCast`、`skillFail`、`projectileSpawn`、`projectileHit`、`aoe`、`dash`、`towerShot`、`buff` |
| 生命周期 | `death`、`respawn`、`towerDestroyed`、`crystalDestroyed`、`matchEnd`、`surrender`、`minionSpawn`、`monsterSpawn`、`monsterKilled` |
| 成长与经济 | `kill`、`assist`、`levelUp`、`itemBought`、`itemSold`、`gold`、`xp` |
| 回城 / 提示 | `recallStart`、`recallCancel`、`recallComplete`、`announcement`（v1.3 增加 `multiKill` / `streak` 两类）、`sfx`、`ping` |

**消费方**（`main.ts#flushEvents`）：

| 消费方 | 使用方式 |
|---|---|
| `GameRenderer.handleEvents(events)` | 技能/弹道/命中特效、受击闪白、死亡动画、塔攻击、回城/Buff 光环、镜头震动；读取 `state` 同步位置/血量/等级/动作 |
| `UIController.handleEvents(events)` → `HudScreen` | 击杀播报、连杀/一血、公告、塔/水晶/野怪事件、回城引导、低血量、升级、购买提示等 |
| `AudioManager.handleEvents(events)` | `sfx` 事件 → 合成音效；经济/等级/击杀等 UI 音效由 UI 单独触发 |
| `main.ts#spawnFloatingNumbers` | 将 `damage`/`heal`/`regen`/`shield`/大额 `gold` 世界坐标投影到屏幕 → DOM 伤害/回血数字（受“伤害数字”设置控制） |

- 事件是**一次性、按序**的；表现层不做因果推断（如“击杀播报以 `kill` 事件为准”）。
- `damage.rawAmount` 为防御/增减伤前数值（含暴击倍率），`amount` 为实际生命损失，`absorbed` 为护盾吸收；飘字用 `amount`/`absorbed`。
- `regen` 是持续回血（泉水 7%/s、自然 `hpRegen`、霸者重装脱战 1%/s）按 `MATCH.regenFloatInterval`（1s）聚合后的事件，`amount` 为该窗口实际恢复的生命值（上限截断到 `maxHp`）；它只驱动绿色 `+N` 飘字，**不会**产生 `heal` 事件、治疗音效或计入 `healingDone`，满血/接近满血时不会发出 `+0`。
- `sfx` 以事件注入模拟层（如 `emitSfx('towerDestroy', pos)`），使模拟层无需知道音频实现；`AudioManager` 自行做节流（同音效最短间隔）与声像/音量。

### 4.6 快照与 HUD 数据

- `getSnapshot()` 返回完整 `MatchSnapshot`：10 英雄（含 KDA/补刀/伤害/承伤/治疗/装备/技能等级与冷却/位置/朝向/状态/Buff/引导/冲刺）、18 塔（含保护状态）、2 水晶、10 营地（存活/重生倒计时/下次刷新时间）、小地图单位、队伍击杀与团队经济、`teamBuffs`、胜负与结束原因等。深拷贝保证外部修改不影响模拟。
- HUD 刷新在 `main.ts` 中节流为 **80ms（约 12.5 Hz）**；纯 DOM 更新按“签名/缓存”跳过未变化节点，避免每帧重建（`hud.ts`、`hudShop.ts`、`hudScoreboard.ts` 均有增量刷新逻辑）。
- 小地图与顶栏由快照驱动；护盾/控制/回城/增益环由渲染器 3D 层直接读 `state` 每帧同步；头顶名称、等级徽章与血蓝条由独立的屏幕空间 `OverheadUI` 每帧按 2D 投影重绘。

---

## 5. AI 子系统

```text
AIController（controller.ts）
 ├─ syncBots()：为每个非玩家英雄创建 1 个 BotController（标准局 4 蓝 + 5 红 = 9 个；AI-vs-AI 测试可 controlPlayer 接管第 10 个）
 ├─ TeamCoordinator（team.ts）：每队每 ~0.3s 评估宏观计划
 │    ├─ defend：水晶/塔被攻击 → 指派防守者与集结点
 │    ├─ boss：暴君/主宰召唤（带迟滞与成员列表）
 │    ├─ push：抱团推无保护塔/暴露水晶（带人数与兵线判断）
 │    └─ fight：困难（及普通的部分情形）共享集火目标
 └─ BotController（bot.ts）：每个英雄一个“大脑”，按难度间隔思考
      ├─ runLaner（lane.ts）：对线补刀、换血、推线、塔下安全、回撤
      ├─ runJungler（jungle.ts）：蓝/红 Buff → 小野 → 另一 Buff → 小野；空档游走 Gank/补中
      ├─ runSupport（support.ts）：保射手（治疗/护盾/反手控制）或坦克开团；射手回城/阵亡时补下路
      ├─ runCombat（combat.ts）：目标选择（集火/残血/脆皮/塔下安全）、风筝、撤退
      ├─ macro.ts：执行 defend / boss / push
      └─ tryCastSkills（skills.ts）：由 SkillDef.ai 提示驱动施法（engage/burst/finish/poke/peel/heal/shield/buff/farm/mobility），带命中预判与难度误差
```

| 难度 | 反应间隔 | 技能命中 | 侵略性 | 补刀纪律 |
|---|---:|---:|---:|---:|
| 简单 | 0.55s | 0.55 | 0.70 | 0.55 |
| 普通 | 0.30s | 0.78 | 0.90 | 0.80 |
| 困难 | 0.14s | 0.94 | 1.10 | 0.95 |

| 难度 | 集火概率 | 越塔 | 控龙意愿 | 游走倾向 | 撤退余量 |
|---|---:|---|---:|---:|---:|
| 简单 | 0.25 | 否 | 0.20 | 0.30 | +0.03 |
| 普通 | 0.72 | 否 | 0.55 | 0.60 | 0 |
| 困难 | 0.95 | 是 | 0.90 | 0.90 | −0.02 |

- 每个 Bot 的思考间隔在 `[0.85×reaction, 1.2×reaction]` 随机（确定性 RNG）；**不是每帧全量评估**。`AIController.update(dt)` 每帧只做计时与协调器节流更新；`commandMove` 只在目的地实质变化时重发，避免指令刷屏（`tests/unit/ai.test.ts` 验证）。
- **信号响应（v1.3）**：`BotController.think()` 在回城/泉水/低血/撤退/`plan.defend` 之后、`plan.boss/push` 与角色逻辑之前读取 `sim.getLastPing(team)`：仅响应 4s 内队友信号；低血（<45%）、回城/引导、紧急守家不响应；进攻/集合/支援让 Bot 向信号点附近偏移移动，不冲敌方泉水（距敌方基地 ≥14）；撤退让 18 范围内 Bot 回撤。无信号时轨迹与旧版一致（同种子单测）。
- AI 只读 `MatchSimulationApi`；**不修改 `sim.state`**。它能看到全部状态（无战争迷雾），这是当前单机版本的明确取舍（见 [roadmap](./roadmap.md)）。
- 确定性：每个 Bot 的 RNG 种子为 `hashString('bot:<seed>:<team>:<entityId>')`；相同种子 + AI-vs-AI 两次运行完全一致（单测）。
- 已知近似：刺客/打野的绕后路线为启发式（不总是绕地形）；团战与撤退基于局部兵力/血量/塔危险评估；低难度会故意错过补刀/技能。详见 [balance.md](./balance.md) 的“已知偏差与口径说明”一节。

---

## 6. 渲染层（Three.js）

### 6.1 `GameRenderer`（`src/game/render/renderer.ts`）

- **初始化**：`WebGLRenderer({ antialias: preset.antialias, powerPreference: 'high-performance' })`，`ACESFilmicToneMapping`、`SRGBColorSpace`；按画质设置 `pixelRatio`、阴影贴图（PCF，2048/1024）、是否启用 Bloom。
- **场景**：`createWorld(quality)` 装配天空穹顶（程序化渐变/云/远山 shader）、雾、灯光（半球光 + 暖色主光 + 冷色补光 + 基地/坑位点光）、地形层（地面、河道水面 shader、石质兵线、桥、基地平台、塔座、营地/Boss 坑）与道具层（树、岩石、遗迹、草丛、旗帜、灯柱、边界林等，大量使用 `InstancedMesh`）。
- **实体视图**：维护 `EntityView` 映射（id/model/group/护盾泡/眩晕环/回城环/Buff 环/动作计时/头顶锚点 `overheadY`/可见性等）。每帧 `syncEntities` 增量创建/销毁；位置用指数平滑跟随最新模拟位置（英雄 22/s、小兵 20/s，远处/复活直接吸附），朝向平滑；死亡隐藏/淡出/倒地；敌方悬停高亮与瞄准指示；回城/眩晕/护盾/Buff 由状态驱动。首波 24 个小兵视图按每帧 4 个分批创建，避免同帧创建/上传造成卡顿。
- **头顶 UI（`overhead.ts`）**：独立于 3D 后期管线的屏幕空间 2D Canvas，挂载在游戏 stage 上、`pointer-events: none`、按 `devicePixelRatio`（上限 2）与视口比例缩放；不经过 Bloom/ACES，因此文字保持原生清晰。`GameRenderer.update()` 在 3D 渲染后调用 `OverheadUI.render()`，用 `camera.worldToScreen(pos, overheadY)` 定位：英雄绘制**金边等级徽章 + 6 段渐变血条 + 法力条 + 护盾延伸 + 描边名称**；友方英雄绿色、敌方红色；防御塔/水晶只绘制蓝/红血条与保护盾图标；普通野怪为暖金血条 + 名称，Boss 为金框血条 + 名称（狂暴转红）；小兵只绘制紧凑血条。英雄/Boss 名称板按自下而上顺序做碰撞检测，重叠时向上错层并用细线回连本体；己方英雄锚点始终优先。原 `HealthBar`（3D 平面）与 `LabelSprite`（CanvasTexture 精灵）已移除。
- **模型契约**：所有可动实体实现 `AnimatedModel`（`group`、`height`、`radius`、`update(dt, state)`、`playAction(action, duration?)`、`flash?`、`setTeam?`、`dispose`），`ModelAction = idle | run | attack | cast | hit | dead | recall | spawn | stunned`。渲染器只认`render/models/types.ts` 的契约与工厂函数（`createHeroModel`、`createMonsterModel`、`createTowerModel`、`createCrystalModel`、`createMinionModel`）。
- **相机**：`CameraController` 透视相机（FOV 38°，偏移约 `(0, 50, 43)`，看向焦点），跟随玩家（平滑）、鼠标前瞻（±2.2/±1.6）、缩放 0.72–1.38、`Space` 回中、镜头震动（可设置关闭）；`screenToWorld` 用射线与地面求交；`projectToScreen` 供飘字；`pickEnemyAt` 用于左键/右键选敌；`getViewBounds` 给小地图视野框。
- **后处理**（`setupPostprocessing`）：`EffectComposer` → `RenderPass` → `UnrealBloomPass`（强度 0.46、半径 0.56、阈值 0.82；低画质不启用）→ 自定义 `ShaderPass`（暗角 + 暖色调）→ `OutputPass`。
- **事件处理**：`handleEvents(events)` 将 `skillCast`/`projectileSpawn`/`projectileHit`/`aoe`/`dash`/`basicAttack`/`towerShot`/`damage` 等映射到 `VFXManager` 与视图动作、闪白、镜头震动（如水晶爆炸/重击）；具体规则在渲染层内，不污染模拟层。
- **拾取与调试**：`getScene()`、`getCanvas()`、`getFps()` 等供开发脚本使用。
- **预热与跨局复用**：`precompile()` 在加载遮罩下做一次完整预热渲染：临时加入 8 个代表性小兵（4 类 × 2 队，含主宰先锋）、12 种投射物 Sprite 与 12 种区域地面材质及后处理；同时（硬件路径）临时把全部 40 个实体视图设为可见并关闭其视锥裁剪，渲染后恢复，使红方英雄/塔/水晶、野怪与双 Boss 的着色器、几何与纹理都在加载阶段就绪；预热对象**保持隐藏存活**（`prewarmRoot`/`prewarmModels`/`prewarmVfx`），避免释放后着色器程序与几何缓存被 Three.js 回收而在首波重新编译；`dispose()` 时统一释放。软件回退路径跳过全图实体预热以控制 SwiftShader 负担。`setMatch()` 可在同一 `GameRenderer` 上多次调用，`clearMatch()` 只清实体视图与 VFX，不清世界/缓存。

### 6.2 模型与素材（程序化）

| 类别 | 入口 / 规模 | 实现要点 |
|---|---|---|
| 英雄 | `render/models/heroes.ts` + `heroes/*.ts`；10 位，实测 **17,146–25,658 三角**；高度 2.04–3.10 | 逐英雄手工参数化部件（武器、披风、发饰、尾/翼、光环…），按骨骼节点合并几何；顶点色 PBR + 自发光 + 自写 rim-light；按 `(heroId, team)` 缓存几何，每实例 6 个材质支持独立受击闪白；动作含 idle/run/attack/cast/hit/dead/recall/stunned/spawn。 |
| 小兵 | `minions.ts`：4,280 / 4,852 / 5,658 / 5,929 三角（近战 / 远程 / 攻城 / 超级兵） | `SkinnedMesh` 单骨权重；4 类 × 2 队；攻击/装填/受击/倒地/复活动画。 |
| 野怪 / Boss | `monsters/*.ts`：6 种（蔚蓝石像、绯红石像、山豪、赤甲、暴君、主宰）；普通约 1.3–1.5 万、Boss 约 2.9 万三角（构建期统计） | 造型：冰晶魔像、熔岩魔像、巨疣猪、重甲独角仙、熔核魔龙（暴君）、金甲蛇龙（主宰）；程序化动画、发光核心/符文、受击与死亡。 |
| 防御塔 / 水晶 | `towers.ts`（8,068 / 13,962 / 23,942 三角；×2 队）、`crystals.ts`（约 1.6 万三角；高 6.4） | 「哨戒塔 / 镇魂塔 / 天穹圣塔」三级塔身/法阵/星环/旗帜/血量裂纹与倾倒动画；基地水晶悬浮晶簇 + 符文基座 + 环绕碎片/光柱。 |
| 场景 | `terrain.ts`（约 3,400 行）、`props.ts`（约 2,900 行） | 160×160 地面、动态河道水面、石质三路、桥梁、基地城墙/门、塔座、Boss 坑、116 阻挡物 + 90 边界树、草丛/花/碎石；暖阳 + 薄雾的日间峡谷氛围。 |
| 展示台 | `showcase.ts` | 菜单与选人：单个英雄置于符文台，Bloom、三点补光、浮尘、光环；低/中/高共用质量档。 |

> 风格定位是 **原创程序化高细节风格化模型**（多部件、分层材质、骨骼动画、自发光与 rim light），不是写实 3A 资产；全部 3D 几何与场景贴图在运行时由代码生成，无外部模型或场景贴图（UI 图标与头像另见 §7.3）。

### 6.3 画质档位（`QUALITY_PRESETS`）

| 档位 | 像素比 / 抗锯齿 | 阴影 | Bloom | 粒子 / 草密度 | 备注 |
|---|---|---|---|---|---|
| 流畅 `low` | 0.65 / 否 | 否 | 否 | 0.32 / 0.25 | 软件渲染自动采用；3D 再乘 0.75（0.4875×）；关点光/小装饰 |
| 均衡 `medium` | 1.25 / 是 | 1024 阴影 | 是 | 0.75 / 0.65 | 推荐中端设备 |
| 极致 `high` | 2.0 / 是 | 2048 阴影 | 是 | 1.0 / 1.0 | 默认；`?quality=high` |

- 切画质立即应用到渲染器（pixelRatio/阴影/Bloom/VFX 粒子）；菜单/选人展示台会重建；对局中提示“场景细节将在下一局完全生效”（地形/道具层不热重建）。
- 主菜单与选人页的 `ShowcaseRenderer` 独立于 `GameRenderer`；进入对局时菜单/选人展示台 `stop()`，仅保留对局渲染器。
- 检测软件渲染器：`WEBGL_debug_renderer_info` 的 renderer 字符串匹配 `swiftshader|llvmpipe|software|basic render`，无 WebGL 或初始化失败时显示中文致命错误层（提示使用支持 WebGL 2 的浏览器并开启硬件加速）。
- 软件渲染低画质：`GameRenderer` 的 `softwareMode` 使有效 pixelRatio = 0.65 × 0.75 = 0.4875；同时关闭 4 个点光并隐藏树冠高光/芦苇/野花/蘑菇/灌木/睡莲/卵石/路缘石等实例化装饰；DOM HUD 保持原生分辨率。
- 相机距离裁剪：每帧计算单位到玩家（相机焦点）的距离，>62 格时隐藏其 group、头顶锚点（`visible=false`，2D 层同步跳过）、护盾/眩晕/回城/Buff 环，减少视野外 draw call 与模型动画更新。

### 6.4 性能护栏

- 实体与效果上限：每队存活小兵 45（`maxMinionsPerTeam`）、弹道 160、区域 80（生成时淘汰最旧）；`cleanup()` 每 tick 回收死亡小兵/失效弹道/失效区域。
- 渲染：几何按 `(heroId, team)` 缓存；实例化批绘制草/花/碎石/树；静态阴影；低画质关闭 Bloom/阴影/点光并降分辨率、裁剪装饰与远处实体；HUD 80ms 节流；`World.update` 只驱动少量着色器时间/灯光呼吸。
- AI：每帧 O(1) 计时；完整思考按难度 0.14–0.55s 间隔；团队协调器 ~0.3s；A* 由模拟层缓存（0.45s 重算 + 堵路侧移）。
- 构建：`manualChunks` 将 `three` 拆为独立 chunk；`chunkSizeWarningLimit: 1800`；`build.target: 'es2022'`；生产无 sourcemap。v1.3.1 产物约 2.20 MB（121 模块；`three` 620.0 kB + 应用 JS 1,208.8 kB + CSS 207.3 kB + 头像 WebP 约 166 kB；JS+CSS gzip 约 577 kB）；其中图标内联使应用 JS 增加约 76.7 kB gzip，v1.2 推荐出装/HUD 辅助条增约 14 kB JS + 11.7 kB CSS，v1.3 瞄准/信号/目标面板/连杀再增约 13.8 kB JS + 4.3 kB CSS，v1.3.0 之后（含头顶 2D 信息层、移动平滑、回血/暂停静音与 v1.3.1 技能弧/精简控制台）主 JS +6.38 kB（gzip +3.00 kB）、CSS +0.63 kB（gzip +0.10 kB）。
- **GPU 基准**（`npm run bench:gpu`，RTX 3070 + ANGLE D3D11，Chromium headless，1440×900，16s 采样，固定 `autoQuality=0`）：首次基准为极致 55.52 fps / 18.0ms / 模拟 0.99×；完成 v1.0.1 优化后在空闲环境复测 **59.2–59.6 fps**（p95 16.7–16.8ms、模拟 1.00×）；v1.1.0 接入图标/头像后复测 **59.91 fps / 16.7ms / 1.00×**（1,231 calls / 1,462,442 三角）；v1.3.0 复测 **59.9 fps / 16.7ms / 1.00×**（1,231 calls / 1,462,291 三角、几何 2,054、纹理 88）；v1.3.1 复测 **59.92 fps / 16.7ms / 1.00×**（1,194 calls / 1,462,454 三角、几何 2,052、纹理 78）。1080p 极致 56.46 fps、1440×900@2× 56.38 fps、均衡 55.84 fps、流畅 57.47 fps（前次）。整帧多 pass（含阴影/Bloom）约 1,246–1,258 draw calls / 147 万三角（high）、1,247 / 129 万（medium）、661–666 / 51 万（low）；`renderer.info` 的统计口径与单 pass 几何量不同。
- **启动、首波与跨区域优化**（RTX 3070 / 极致，空闲）：点击开始到可操作由约 7.8 秒无反馈冻结改为首局约 10–12 秒带进度加载（含全图实体预热；1440×900 实测 12.2s、4K 画布 11.3s）；复用渲染器后重开/大厅再开约 2.0 秒；0:10 首波卡顿由约 783ms（另有 0:20 约 200ms）降到单次约 50–83ms。v1.0.2 修复首次进入河道/红方基地/野区的 267–612ms 卡死：4K 画布瞬移遍历全图 60.2 fps、首帧后无 >40ms 长帧（修复前 45.9 fps、最长 612ms）。CPU Profile 显示冷启动 61.6% 时间在 `getProgramInfoLog`（着色器编译）。完整对比与实现见 [testing.md](./testing.md) §6.4。
- **自适应画质**：开局 5 秒后每 0.5s 采样 `realFps`；连续 3 次 < 35 且页面可见、未暂停、自动监控开启时，按 high→medium→low 降一档，toast 告知并持久化设置；手动改画质后本局关闭自动监控；`?autoQuality=0` 关闭（基准脚本固定使用）。注意：只依据本机 FPS，无法识别远程桌面/后台抢占，自动降档可能由外部负载触发；未做 CI 断言（用 CDP CPU 节流手工验证）。
- **软件渲染基准**（`node scripts/benchmark.mjs`，1440×900、SwiftShader、low）：优化前 1.66 fps / 帧耗时 602ms / 模拟速度 0.44×；优化后 **2.74–2.9 fps / 345–365ms / 0.92–0.94×**。软件渲染仍远低于真实 GPU，但回退路径可用，且模拟追帧接近实时。
- **GPU 测试链路**：`npm run test:e2e:gpu` 通过 [`playwright.gpu.config.ts`](../../playwright.gpu.config.ts) 以 ANGLE 调用硬件 GPU，用例内断言 `WEBGL_debug_renderer_info` 不是 SwiftShader/llvmpipe；RTX 3070 上 3/3 通过（v1.3.1 本轮 25.2s + 32.3s + 13.3s = 70.8s），并覆盖加载遮罩、重开与大厅再次开局；v1.1.0 起同时断言图标 SVG、英雄头像加载与全部导航/技能/商店页签图标；v1.2.0 起追加推荐出装、快捷/自动购买与自动普攻断言；v1.3.0 起追加瞄准/取消、信号与目标面板断言；v1.3.1 起追加 HUD 技能弧布局、持续回血 `+N` 与暂停静音断言；耗时随冷编译/并发负载波动（约 0.5–2 分钟）。`--gpu` 基准若仍检测到软件渲染会以非零码失败。CI 的 GitHub 托管 runner 无 GPU，默认配置继续强制 SwiftShader 验证回退路径（3 条用例本地 SwiftShader 约 4.7 分钟）。
- 当前仍没有 CI FPS 门禁；可用 `getAppState().fps`/`loop`/`quality`/`loading`、DevTools 与基准脚本观测。完整 GPU 数据与命令见 [testing.md §6.2](./testing.md) 与 [scripts/README.md](../../scripts/README.md)。

### 6.5 加载、预热与跨局复用（v1.0.1 / v1.0.2）

- **异步开局**：`HonorArenaApp.startMatch()` 先创建/显示加载遮罩，调用 `nextPaint()`（rAF + `setTimeout(0)`，带 120ms 兜底）让遮罩先绘出，再依次创建 `MatchSimulation`/AI、构建或复用 `GameRenderer`、`setMatch()`、`precompile()`，最后切屏并启动主循环。加载阶段文案：整理战场 → 构建/恢复峡谷 → 部署英雄/防御塔/野怪 → 编译着色器并预热画面 → 进入战场。
- **生命周期**：`teardownMatch(true)` 清理旧对局（AI、模拟、实体视图、输入、计时器）但保留 `GameRenderer`；`returnToMenu()` 复用同一路径并把画布隐藏。`applySettings()` 检测到画质变更时：游戏中立即 `setQuality()` 并提示场景细节下一局生效；不在游戏中则销毁缓存渲染器，下一局按新画质重建（避免地形/装饰密度不一致）。`cleanup()` 与 `beforeunload` 释放全部资源与遮罩。
- **预热内容**：`GameRenderer.precompile()` 在遮罩下渲染 8 个小兵样本、24 种投射物/区域材质样本、全部预分配 VFX 与后处理，并在硬件路径临时渲染全部 40 个实体视图（关闭视锥裁剪后恢复）；预热门组之后隐藏保留。`VFXManager.createPrewarmGroup()` 覆盖 `ProjectileShape`/`AreaShape` 全枚举。该步骤把首局加载从约 8–10 秒增加到约 10–12 秒，但消除了首访红方基地/野区/河道的 267–612ms 卡死。
- **首波与横幅**：24 个首波小兵每帧最多创建 4 个视图；头顶 UI 不创建 3D 血条/标签资源，仅每帧矢量重绘；`hud.css` 的 `bannerCore`/`bannerTitle` 关键帧只改 `opacity/transform`，不再补间 `filter: blur`/`letter-spacing`。该 CSS 修复在低画质下单独验证过：注入 `animation:none/filter:none` 时 0:10 无长帧。
- **与模拟层边界**：预热只做渲染（不推进模拟、不改变状态）；加载期间不启动主循环；`MatchSimulation` 的确定性不受影响。

---

## 7. UI 层（纯 DOM/CSS）

### 7.1 组成

| 模块 | 职责 |
|---|---|
| `ui/index.ts` `UIController` | 创建 `#dsh-ui-root`；管理 4 个屏幕（menu / heroSelect / game / postgame）与 3 个弹窗（settings / codex / guide）；汇总暂停（`isPaused() = 对局中 且（HUD 叠层 或 弹窗）打开`）；设置持久化；Toast；键盘路由（Esc 关闭弹窗/返回等）；工具提示解析。 |
| `menu.ts` | 主菜单：标题、开始、图鉴、玩法说明、设置、右侧竖排诗句/印章、底部版本与非官方声明、菜单粒子（Canvas，遵守 `prefers-reduced-motion`）。 |
| `heroSelect.ts` | 10 英雄列表、3D 预览宿主、分路/铭文/难度选择、阵容预览（`buildLineup` + “换一批” seed 递增）、技能/被动/属性条/推荐出装（1–6 顺序）/要诀；`getConfig()` 生成 `MatchConfig`（含 `autoAttack` / `autoBuy`）。 |
| `hud.ts` | 顶栏（击杀/经济/时间/野怪倒计时）、小地图（含信号标记）、**底部精简控制台**（英雄头像/等级/名称与定位/KDA/补刀/**经验条**/增益、6 格装备、金币、商店/回城；v1.3.1 移除血蓝条与技能）、**右下技能弧 `.hud-skillwheel`**（被动与 4 技能：冷却、法力不足、层数、可升级提示、Ctrl 提示、**瞄准高亮**；普攻就绪环）、**辅助条（`[data-hud="toggle-auto-attack"]` 自动普攻开关 + `[data-hud="quick-buy"]` 推荐装快捷购买）**、**技能区上方瞄准提示条 `.hud-aim`**、**敌方目标信息面板 `[data-hud-target]`**、小地图上方操作提示（含 `G 信号`）、回城引导、阵亡遮罩、低血量遮罩、击杀/多杀/连杀播报、中央公告、伤害数字、Tooltip（含 `auto-attack` / `quick-buy` / `auto-buy` 解析）；小地图左/右键与 `contextmenu` 通过 `onPing` 发信号。 |
| `hudShop.ts` | 商店面板：分类（全部/攻击/法术/防御/移动）、24 件卡片、金币/出售价/已购、购买与出售；右栏“推荐出装”（6 步顺序、已拥有/下一件/价格/缺额、`[data-shop-buy-next]` 一键购买、`[data-shop-toggle="auto-buy"]` 自动购买开关）+ “已购装备”出售；打开时暂停。 |
| `hudScoreboard.ts` | 按住 Tab 的双方数据表。 |
| `hudPause.ts` | Esc 暂停菜单：继续、设置、投降（二次确认）、返回大厅（二次确认）。 |
| `postgame.ts` | 结算：胜负标题/副标题、MVP、双方数据表、玩家高亮、再来一局/返回大厅；`computeHeroRating` / `computeMvp`。 |
| `minimap.ts` | Canvas 小地图：地形/三路/河道/塔/营地/Boss/英雄/视野框；`clientToWorld()` 供点击反算；`addPing()` / `clearPings()` 绘制约 2.6s 的进攻/撤退/集合/支援标记。 |
| `modals.ts` | 设置（音量、画质、镜头震动、**自动普通攻击、自动购买推荐装**、自动升级、伤害数字、显示 FPS、默认难度、恢复默认）、英雄图鉴（10 英雄 + 技能 + 推荐出装（1–6 顺序）/铭文 + 故事；含全部 24 件装备速查）、玩法说明（键位、规则、节奏、技巧，含自动普攻与推荐出装说明）。 |
| `art.ts` | 徽章/头像渲染入口：`heroAva()` 输出 3D 模型渲染的 WebP 头像（`HERO_PORTRAITS`），`itemEmblem()`/`skillEmblem()`/`passiveEmblem()`/`arcanaEmblem()`/`roleChip()`/`roleGlyph()` 调用 Game Icons；`seal()` 保留书法印章，`sealIcon()` 输出印章式图标；另含原创线性 `ICONS`、纹样、水印与属性条。 |
| `gameIcons.ts` | **图标映射与渲染层**：`SKILL_ICONS`（50）、`ITEM_ICONS`（24）、`ARCANA_ICONS`（5）、`ROLE_ICONS`（5）、`HERO_CREST_ICONS`（10）、`BUFF_ICONS`（5）、`SHOP_TAB_ICONS`（5）、`GUIDE_ICONS`（6）、`SECTION_ICONS`（3）、`HUD_PILL_ICONS`（2），`gameIconSvg()` / `gameIconFor()` 输出带 `gico` 类的内联 SVG；另导出作者与署名辅助函数。 |
| `gameIcons.generated.ts` | **自动生成**的 115 个 Game Icons 数据（`markup`/`author`/`name`）；由 `scripts/fetch-game-icons.mjs` 生成，勿手改。 |
| `storage.ts` | 设置读写：`normalizeSettings` 对不可信输入做类型与范围校验；`resolveInitialSettings` 默认 ← localStorage ← URL 覆盖；写失败静默降级。 |
| `tooltip.ts` / `tooltips.ts` | 悬停提示（英雄/技能/装备/铭文/操作键位），`data-tip` 委托。 |
| `particles.ts` | 菜单背景浮尘粒子（Canvas 2D）。 |

### 7.2 与宿主的契约

`createUI(options)` 接收回调并由宿主注入行为：`onStartMatch(config)`、`onRestart()`、`onReturnMenu()`、`onSettingsChange(settings)`、`onSurrender()`、`onPauseChange(paused)`、`onBuyItem(itemId)`、`onSellItem(slot)`、`onLevelUpSkill(slot)`、`onRecall()`、`onPing(pos, kind)`、`onHeroPreviewChange(heroId)`、`onScreenChange(screen)`、`onUiSound(name)`；宿主通过 `GameUI` 接口调用 `updateHud(snapshot)`、`updateMinimap(data)`、`handleEvents(events)`、`spawnDamageNumber(...)`、`showPostgame(...)`、`getSelectedConfig()`、`showScreen()`、`setAimState(state|null)`、`setHoveredEnemy(id|null)` 等。UI 自身不持有模拟实例，所有状态来自快照/事件。

**暂停语义**：对局中只要商店、计分板（按住 Tab）、暂停菜单或弹窗任一打开，`ui.isPaused()` 为真；宿主停止模拟步进与输入，渲染 `dt=0`，并通过 `AudioManager.setMusicPaused(true)` **完全停止**背景音乐（清除音乐调度并断开音乐总线，已排程的延音也立即静音）；关闭后 `setMusicPaused(false)` 按当前情绪重建总线继续播放。暂停期间 SFX 与 UI 点击音仍可播放。`Escape` 优先关闭商店 → 关闭暂停 → 关闭弹窗；`P` 不受暂停菜单影响；`Tab` 在按住期间暂停。窗口失焦/隐藏自动收起计分板；页面隐藏自动打开暂停菜单；从暂停菜单返回大厅/投降时会先解除暂停，菜单音乐或结算音乐不会卡住。

**设置项**（`DEFAULT_SETTINGS`）：`masterVolume 0.8`、`musicVolume 0.45`、`sfxVolume 0.8`、`quality 'high'`、`cameraShake true`、`autoLevel true`、`autoAttack true`、`autoBuy false`、`showDamageNumbers true`、`showFps false`、`difficulty 'normal'`；存储键 `wangzhe-arena:settings:v1`，另有 `tutorial:v1`、`record:v1` 预留。`storage.ts` 的布尔白名单已包含 `autoAttack` / `autoBuy`，旧设置自动按默认值补齐；`main.ts` 在 `startMatch` 与 `applySettings` 中把它们同步到模拟层（`setAutoAttack` / `setAutoBuy`）。

### 7.3 图标、英雄头像与署名（v1.1.0）

- **数据流**：`src/game/data/**` 中的技能/装备/铭文/分路定义保持单一事实来源；`src/ui/gameIcons.ts` 以 id 为键映射到 Game Icons 图标名，并负责输出内联 SVG。`art.ts` 中的各类 `*Emblem()` / `roleChip()` / `heroAva()` 是 UI 各屏唯一入口，避免各模块自行拼图标。
- **映射覆盖**：50 个技能（10 被动 + 40 主动，按 `SkillDef.id`）、24 件装备、5 套铭文、5 个分路、10 个英雄徽章、5 个增益（含默认）、5 个商店页签、6 张玩法指南卡、3 个设置分区、2 个 HUD 胶囊；`scripts/fetch-game-icons.mjs` 校验映射与 `scripts/game-icons/selection.json` 完全一致（10 个对象 / 115 项）。
- **渲染与样式**：`gameIconSvg()` 输出 `<svg class="gico" viewBox="0 0 512 512" fill="currentColor" aria-hidden="true">`；所有内层路径只用 `currentColor`/`none`。`ui.css` 提供 `.gico` 基线、`.emblem__glyph .gico`、`.role-chip__glyph .gico` 等尺寸规则；各容器仍负责底色、渐变、边框与发光。`emblem--arcana` 的菱形底改为 `::before` 伪元素，图标不再被 `clip-path` 裁切；`.seal--ico` 让印章容器复用原创线性图标。
- **英雄头像**：`scripts/render-hero-portraits.mjs` 使用 Vite + Playwright（硬件 WebGL/ANGLE）在 `scripts/portraits.html` 中加载 `createHeroModel(heroId, 'blue')`，待机后按每个英雄的头部/头饰取景，输出 1024² 透明渲染 → 256×256 WebP（`src/assets/heroes/<heroId>.webp`）。`art.ts` 通过 Vite 静态导入并导出 `HERO_PORTRAITS`；`heroAva()` 输出 `<img class="ava__img">`，`minimap.ts` 在小地图中按队伍色圆环裁剪绘制同一头像（`Image` 预加载，加载失败时保留队伍色圆点）。`scripts/render-hero-portraits.mjs --only=<id>` 可单独重拍；脚本在检测到 SwiftShader/llvmpipe 时失败。
- **小地图**：英雄标记半径提升到 6.6/5.2（玩家/其他，按画布缩放），头像裁剪进 `r×0.86` 的圆形；外围仍保留队伍色/玩家金色脉冲环与顶部定位点，因此即使头像缩小仍能识别阵营与玩家。
- **无障碍与兼容**：装饰性图标一律 `aria-hidden="true"`；带操作含义的按钮保留文字或 `aria-label`；头像为装饰图（`alt=""`）且被相邻英雄名包围。`prefers-color-scheme` 未参与；图标是内联 SVG，不依赖外链字体或图标 CDN。
- **署名与许可**：图标来自 [Game Icons](https://game-icons.net)（CC BY 3.0；Zeromancer 标注 CC0），逐图标作者/来源见 [icon-credits.md](../icon-credits.md)，总声明见 [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md)；游戏内“设置 → 素材与致谢”显示作者与许可。重构/新增图标时须更新 `scripts/game-icons/selection.json`、重跑 `node scripts/fetch-game-icons.mjs`，并同步 `docs/icon-credits.md`。

### 7.4 推荐出装与自动普攻（v1.2.0）

- **共享计算**：`src/game/data/build.ts` 的 `recommendedBuildState(heroId, items, gold)` 是唯一进度算法（纯函数、单测覆盖）；商店、HUD 快捷购买、模拟层 `updateAutoBuy()` 与测试共用，避免三处规则漂移。
- **商店推荐面板（`hudShop.ts`）**：右栏拆为 `.shop-side`（`.shop-reco` + `.shop-owned`）；推荐区按 `HEROES[id].recommendedItems` 渲染 6 行 `.reco-step`（序号、图标、名称、已拥有/下一件/价格/缺额），`下一件` 同步高亮左侧对应卡片（`.shop-card.is-next` + “下一件”标签），底部 `.shop-reco__buy` 显示下一件名称与价格，是/否可购买通过 `is-ok` / `is-poor` / `is-full` / `is-complete` 区分；右上角 `自动购买` 胶囊开关直接调用 `host.patchSettings({ autoBuy })`。快照签名加入 `hero.autoBuy`，金币/装备/自动开关变化时重绘。
- **HUD 辅助条（`hud.ts`）**：`.hud-assist` 绝对定位于 `.hud-console` 上方右侧（不改变控制台高度），含自动普攻胶囊（`aria-pressed`）与快捷购买按钮；每 80ms 的 HUD 刷新按签名增量更新文本/类名，图标仅在下一件变化时重建。快捷购买与商店按钮共用同一套校验与提示（金币不足 / 栏满 / 已集齐）。
- **模拟层**：`Hero.autoAttack` / `Hero.autoBuy` 默认 `true` / `false`（Bot 恒为 `true` / `false`，仍走自身 `shop()`）；`MatchConfig.autoAttack` / `autoBuy` 可覆盖玩家默认；`setAutoAttack()` / `setAutoBuy()` 可在对局中切换。空闲自动普攻位于 `updateHero()` 末尾（`!hero.autoAttack || hero.inFountain` 直接返回）；`updateAutoBuy()` 位于 `tick()` 的单位计时之后、英雄更新之前，对开启者每次最多购买一件推荐装。`HeroSnapshot` 暴露 `autoAttack`、`autoBuy`。
- **可操作性**：`autoAttack` 关闭后手动普攻与右键追击完全不受影响；`autoBuy` 开启后不卖装备、不替换已购装备，金币不足时等待；两者均随对局重开复位为设置默认（玩家）或 Bot 默认，不跨局保留装备。
- **无障碍**：开关均为 `role="switch"` / `aria-checked` 或 `aria-pressed`；快捷购买带 `aria-label` 说明下一件与缺额；`aria-disabled` 仅用于“栏满/已集齐”等无动作状态，“金币不足”仍可点击以提示缺额。

### 7.5 瞄准、信号、目标面板与连杀播报（v1.3.0）

- **瞄准状态机（`main.ts` + `input.ts`）**：`InputManager` 新增 `consumeSkillPress()` / `consumeSkillRelease()` / `isSkillDown(slot)` 与 `released` 集合；主循环末尾 `input.endFrame()` 丢弃未消费的单帧按键（含阵亡时按键），避免复活后误触。`processInput()` 在 `aimSlot` 非空时：右键取消（不移动/攻击）、松开或键不再按下则 `castSkill`、否则用 `buildSkillAimPreview()` 更新 `renderer.setSkillPreview()`。自身技能与预检失败（冷却/蓝量/等级/层数/硬控/沉默/引导/冲刺）直接走 `castSkill` 原有失败反馈；轻点（同帧按下+松开）即时施放。暂停/商店/阵亡/切屏/失焦/新对局通过 `clearAim()` 清空；`ui.setAimState()` 驱动 HUD 高亮与提示条。
- **渲染预览（`renderer.ts`）**：新增常驻 `skillRangeRing`（薄环 `RingGeometry(0.985,1.0,96)`）、`skillAoeRing`（复用 `ringGeo`）与 `skillAimLine`（`PlaneGeometry(1,0.14)`）；`setSkillPreview(preview)` 后在 `updateRings()` 更新位置/缩放/颜色，无预览或玩家阵亡时全部隐藏；`clearViews()`/`dispose()` 释放。只在瞄准期间可见，不增加常规帧的可见 mesh 数。
- **信号链路**：小地图 canvas `click` → `onPing(pos,'attack')`，`contextmenu` → `onPing(pos,'retreat')`；`G` 在 `processInput()` 中调用 `sim.ping(player.id, aim, 'onMyWay')`。`main` 的 `onPing` 把 UI 事件转成 `sim.ping`；`ping` 事件由 `flushEvents()` 分发给 `VFX`（世界环）、`AudioManager`（`ping` 音效）、`HudScreen`（`minimap.addPing` + 短提示）。`getLastPing(team?)` 供 Bot 读取；`MinimapRenderer.addPing()` 最多保留 8 条、2.6s 过期。
- **目标面板**：主循环每帧把 `pickEnemyAt()` 结果通过 `GameUI.setHoveredEnemy(id)` 推给 HUD（仅在 id 变化时）；HUD `apply(snapshot)` 调 `updateTargetPanel()`，仅对存活敌方英雄显示，`pointer-events:none`；移开/目标阵亡/暂停/浮层打开时隐藏。暂停与切屏在 `handlePauseChange()` / `handleScreenChange()` 中清空。
- **金币飘字**：`FLOATING_GOLD_REASONS`（`constants.ts`）列出应飘字的正金币来源；`main.spawnFloatingNumbers()` 对玩家匹配来源显示 `+N 金币`，排除被动/调试/购买。
- **HUD 多杀播报**：`handleEvents` 的 `kill` 分支优先展示 `multiKill` 标签，其次 `streakTitle`/`streakTitleFor(streak)`；`announcement` 的 `multiKill` / `streak` 使用 `MULTI KILL` / `KILLING SPREE` kicker 与队伍配色，停留 2800 / 2500ms；音频对这两类公告播放 `announce`。

### 7.6 王者式 HUD 技能弧（v1.3.1）

- **DOM 结构**：`HudScreen` 模板把 `.hc-skills` 从 `.hud-console` 移出，与 `.hud-aim` 一起放入新的 `.hud-skillwheel`（`role="region" aria-label="技能与普攻"`）；`.hud-console` 改为两列（`grid-template-columns: auto auto; justify-content: space-between`），只保留 `.hc-left`（头像 + 身份/经验/增益）与 `.hc-right`（装备 + 经济/商店/回城）。辅助条 `.hud-assist` 仍锚定在控制台右上方。
- **技能弧几何**：`.screen-game` 定义 `--skill-size`、`--attack-size`、`--wheel-r`、`--passive-size`，并由 `--wheel-size = attack/2 + wheel-r + skill/2` 得到方形技能区。普攻绝对定位在右下角；Q/E/R/F 的 `left/top` 按半径在 180°/210°/240°/270° 的余弦/正弦落在 0.134×r 与 0.5×r 的固定倍数上；被动在左上角。渲染时直接按数组顺序输出被动 + 4 技能 + 普攻，因此 `data-hud-skill` 槽位、事件委托、Tooltip 与升级逻辑完全不变。
- **响应式**：>1366px 默认 54/74px、半径 118；≤1366px 48/64px、半径 102；高度 ≤780px 46/62px、半径 98；≥1700px 60/82px、半径 128（被动与普攻按比例）。技能区始终贴右下角（14/12/10/16px 边距）。攻击图标与文字大小由 `--attack-size` 计算，技能徽章字号由各自尺寸计算。
- **精简控制台**：移除 `[data-hud-hpbar]`、`[data-hud-hpfill]`、`[data-hud-shieldfill]`、`[data-hud-mpfill]` 等血蓝条 DOM 与 `elHp*`/`elMp*` 引用；`updateVitals()` 只更新经验条与增益。生命/法力/护盾继续由屏幕空间头顶信息层（`overhead.ts`）与悬停目标面板显示；玩家精确数值仍在头像 Tooltip 的 `player-summary` 中。
- **操作提示**：`.hud-hints` 从右下改为左下悬浮在小地图上方（`bottom: calc(var(--map-size) + 62/55/70px)` 随断点变化），宽度与字号不变，`renderHints()` 生成的 11 项键位提示未改。
- **测试**：E2E 新增技能弧几何断言（四个技能须在普攻中心左上、彼此不重叠、按 Q→E→R→F 逆时针展开、F 与普攻同心）、`.hud-console` 不再含技能/血条/蓝条、操作提示位于小地图上方且不与控制台/技能区重叠；三档分辨率由 `artifacts/v14-hud-*.png` 人工巡检。

### 7.7 回血数字与暂停静音

- **回血 +N 飘字**：`heal` 事件（技能、被动、吸血、复活甲等）继续由 `main.spawnFloatingNumbers()` 以绿色 `+N` 显示；新增的持续回复（泉水 7% 最大生命/秒、自然 `hpRegen`、霸者重装脱战 1% 最大生命/秒）由 `MatchSimulation.updateUnitTimers()` 累计**实际**恢复的生命值，每 `MATCH.regenFloatInterval`（1s）发出一次 `regen` 事件，走同一条飘字路径。`regen` 只用于表现，不触发 `heal` 音效/事件、不计入 `healingDone`；满血或接近满血（聚合量 < 0.5）不发 `+0`；英雄死亡/回满时丢弃未满一周期的累计值，避免复活后补飘旧数字。既有恢复数值、`heal` 事件语义与测试断言均未改动。
- **暂停静音**：`HonorArenaApp.handlePauseChange(paused)` 把 `ui.isPaused()` 直接传给 `AudioManager.setMusicPaused()`。暂停时 `stopMusic()` 清除 90ms 调度定时器并 `releaseMusicGain()` 断开音乐总线（延音最多 2.8s，必须断开而非仅停调度）；恢复时 `startMusic(musicMood)` 新建增益总线并从当前情绪重播。暂停前尚未解锁音频、暂停中切换情绪/修改音量、从暂停菜单返回大厅等边界均有处理（`setVolumes` 在暂停时只记忆音量；离开对局时暂停标志会被清除）。
- **验证**：`tests/unit/healing.test.ts`（5）覆盖泉水/自然/霸者重装 `regen` 聚合计与不污染 `heal` 语义；`tests/unit/audio.test.ts`（4）用可观测音频图验证暂停断开音乐总线、SFX 可用、恢复重建与情绪记忆；`tests/e2e/feedback.spec.ts` 在真实对局中检查 `.dmg--heal` 与 Esc/商店/Tab/设置/返回大厅的音乐行为。

---

## 8. 音频（Web Audio）

- **全合成**：`AudioManager` 使用 `OscillatorNode`、`BiquadFilter`、`GainNode`、噪声缓冲（1.2s）等合成 32 种 SFX（click/hover/error、attack/hit/skill、arrow/magic/sword/punch/fire/ice/lightning/explosion/heal/shield/stun/dash、tower/towerDestroy、death/levelUp/buy/coin/recall/respawn/boss/firstBlood/ping/victory/defeat/announce 等）与 4 种音乐情绪（menu / battle / victory / defeat）；不同英雄/技能按 `skillCast.color` 或类别选音色。
- **解锁**：首次 `pointerdown`/`keydown`（或输入 `onGesture`）创建 `AudioContext` 并 `resume()`；未解锁时全部调用安全空转。
- **混音**：master → music / sfx 总线；设置实时生效；任何暂停状态（`ui.isPaused()`，含商店/计分板/设置弹窗）下 `setMusicPaused(true)` 清空调度器并 `disconnect()` 音乐总线，恢复时按当前 `musicMood` 重建总线与音量；`startMusic()` 切换情绪时也会重建音乐总线，避免旧情绪的延音串入新曲；胜利/失败切换音乐；页面卸载 `dispose()`。暂停时修改音量只更新记忆值，恢复后应用到新总线；SFX 总线保持连接。
- **节流**：同音效最短间隔与多事件并发上限，避免兵线/团战刷屏爆音。UI 悬停/点击音效由 `onUiSound` 回调触发；`SimEvent.sfx` 驱动战斗音效。
- 音频与模拟层完全解耦：模拟层只发 `sfx` 事件名，不引用 `audio.ts`。

---

## 9. 调试 API 与可观测性

宿主在 `window.__HONOR_ARENA__` 暴露（仅调试/测试用，不参与正常玩法）：

| 成员 | 说明 |
|---|---|
| `getSnapshot()` / `getSim()` / `getRenderer()` / `getUI()` / `getAIController()` | 访问模拟快照与各子系统实例 |
| `getAppState()` | `{ screen, paused, fps, quality, loading, matchEnded, loop: { frames, pausedFrames, steps, dtSum, lastDt, accumulator } }` |
| `startMatch(overrides?)` | 以当前选人配置为底，覆盖 `MatchConfig` 后开局（可指定 `seed`、`playerHeroId`、`difficulty` 等）；返回 `Promise<void>`，加载/预编译完成、遮罩隐藏后 resolve |
| `debugAdvance(seconds)` | 按 1/30 步进模拟并刷新事件/HUD（E2E 用其推进回城） |
| `debugWin(team)` | 直接摧毁对方水晶并结束对局（E2E 胜利路径） |
| `finishMatch()` / `returnToMenu()` / `showScreen(screen)` | 立即结算 / 返回 / 切屏 |

`MatchSimulation` 另有 `debugDamage`、`debugKill`、`debugSetTime`、`debugSetLevel`、`debugAddGold`、`debugResetCooldowns`、`debugSpawnMonster`、`debugSpawnMinion`，用于单测与复现。单测工具函数见 `tests/unit/sim.test.ts`、`ai.test.ts` 顶部。

> v1.3.0 起 `MatchSimulationApi` 额外提供 `getLastPing(team?)`（最近一次战术信号记录，含 `heroId/team/pos/kind/time`），供 Bot 与调试/测试读取；`GameUI` 新增 `setAimState()`、`setHoveredEnemy()` 供宿主驱动瞄准提示与目标面板。

- 开发辅助脚本（`scripts/`）：`capture-screenshots.mjs`（8 张 1440×900 截图）、`verify-online.mjs`（线上冒烟）、`benchmark.mjs`（默认 SwiftShader 低画质 A/B；`--gpu` 为真实 GPU 基准）、`smoke.mjs`、`fetch-game-icons.mjs`（图标拉取/校验/生成署名与审阅图）、`render-hero-portraits.mjs` + `portraits.html/js`（3D 模型头像棚拍）、`game-icons/`（图标选择与作者表）、`README.md`。历史开发脚本（perf-inspect / e2e-flow / debug-time / ui-check / screenshot / `src/ui/_debug*` 等）已清理；性能观测改用 `getAppState().fps`/`loop` + DevTools + benchmark。
- 复现一局：`await __HONOR_ARENA__.startMatch({ seed: 42, playerHeroId: 'daji', playerRole: 'mid', difficulty: 'normal' })`，或在单测中 `new MatchSimulation({...}); createAIController(sim, 'normal', 42); for (...) { sim.step(1/30); ai.update(1/30); }`。
- 日志：初始化失败/对局启动失败走 `console.error` 并在界面上给出中文错误/Toast；E2E 断言 0 `pageerror` 与 0 `console.error`。

---

## 10. 扩展指南

### 10.1 新增英雄（5 步）

1. **数据**：在 `src/game/data/heroes.ts` 增加 `HeroDef`（id、名称、定位/副定位、难度、颜色、背景、属性与成长、被动、4 个 `SkillDef`、推荐出装/铭文/要诀），并在 `HeroId` 类型、`HERO_IDS`、`lineup` 偏好中登记；确保每个定位至少 2 位英雄（`data.test.ts` 校验）。
2. **技能**：若为全新机制，在 `src/game/sim/skills.ts` 的 `executeSkill` 增加 `case '<skillId>'`（使用 `SkillCastContext`、`ctx.damage/heal/applyStatus/spawnProjectile/spawnArea/startDash/startChannel` 等原语）；常规伤害/位移/控制可仅靠 `SkillDef` 字段与现有处理器。同步补 `sim.test.ts` 技能用例。
3. **模型**：在 `render/models/heroes/` 新建构建函数，并在 `render/models/heroes.ts` 的 `HERO_SPECS` 与 `HERO_MODEL_INFO` 登记（含实测三角数）；否则使用回退模型。
4. **AI 与 UI**：检查 `ai/skills.ts` 的 `skillOrderFor`、`SkillDef.ai` 提示是否合理；UI 头像/技能徽记由 `art.ts` 与 `gameIcons.ts` 以数据驱动；新增英雄需在 `scripts/game-icons/selection.json` 增加 5 个技能/被动映射与 `heroCrest`，重跑 `node scripts/fetch-game-icons.mjs`，并在 `scripts/render-hero-portraits.mjs` 的 `HERO_IDS`、`src/ui/art.ts` 的 `HERO_PORTRAITS` 登记后渲染头像；新增定位需扩展 `Role`、`ROLE_ORDER`、`ROLE_INFO` 与 `getLaneForRole` 及 `ROLE_ICONS`。新增英雄名册会改变现有“10 人 5v5”前提，需同步调整 `buildLineup`/测试。
5. **验证与文档**：跑 `npm run lint && npm run typecheck && npm run test && npm run build`；更新 [game-design](./game-design.md)、[balance](./balance.md)、[icon-credits](../icon-credits.md) 与 `docs/research/heroes.md` 的对照说明。注意：10 英雄全不重复的阵容约束建立在 10 位英雄基础上，新增英雄需同步调整 `buildLineup`/测试（当前实现以 10 人 5v5 为前提）。

### 10.2 新增装备 / 铭文 / 数值调整

- 装备：`data/items.ts` 增加 `ItemDef` 并加入 `ITEM_IDS`；纯属性直接生效；新被动需在 `sim/items.ts` 的 `ITEM_PASSIVE` 加常量，并在 `match.ts` 的 `computeHeroStats` / 伤害管线 / 普攻处理 / 死亡处理中接入，同时补单测与 `balance.md`。
- 铭文：`data/arcana.ts` + `ArcanaId` 类型 + UI 标识；`LINEUP` 默认推荐铭文。
- 纯数值：只改 `constants.ts` / `heroes.ts` / `items.ts`，然后重跑单测（有些测试断言具体数值，需同步更新）与 `balance.md`；避免在 `match.ts` 硬编码数值。

### 10.3 新地图 / 新模式

- 地图：`data/map.ts` 是模拟与渲染共同的数据源（`TOWER_DEFS`、`CAMP_DEFS`、`LANES`、`BASES`、`OBSTACLES`、`getBorderTrees`）；替换布局需同步 `NavGrid` 尺寸、渲染层 `terrain/props` 与 `map.md` 校验。
- 模式：模拟层 `MatchConfig` 已支持传入自定义 `allies`/`enemies`（`LineupSlot[]`）与种子；`AIController` 支持 `controlPlayer` 以 AI 接管玩家英雄（AI-vs-AI / 观战测试）。若要加入新胜利条件（如无限火力、1v1），优先扩展 `MatchConfig` + 新的 `MatchSimulation` 分支，不要复制主循环。
- 联机化（远期）：需要把「输入指令」序列化并通过网络同步，服务端运行 `MatchSimulation`；当前模拟层确定性/无 DOM 的设计为此保留了可行性（见 [roadmap](./roadmap.md)）。

### 10.4 新增事件 / 表现

- 新事件：在 `types.ts` 的 `SimEvent` 联合中增加分支 → `match.ts` 发出 → 需要时在 `renderer.ts`/`hud.ts`/`audio.ts` 消费；保持事件轻量、可序列化。
- 新 VFX：在 `VfxShape` 增加形状并在 `vfx.ts` 实现；`SkillDef.vfx.shape`/`color` 驱动；注意低画质粒子缩放与对象池回收。
- 新模型：实现 `AnimatedModel` 并在对应工厂注册；保持模型原点在脚底、+Z 朝前、不自行设置外层 `group` 位移；在 `dispose()` 释放几何/材质并支持多实例共享缓存（如需要）。

### 10.5 性能与质量清单

- 新增每帧逻辑先确认能否放进固定步长/AI 节流；不要在 `update()` 中做全量排序或每帧 A*。
- 新模型注意三角预算与材质数量（影响 draw call）；大数量物体用 `InstancedMesh`；几何用完即 `dispose`。
- 新系统至少补：正常路径、边界/失败路径、确定性（同种子一致）、快照字段与事件断言。
- 改动 `docs/design/**` 范围外的代码前先阅读 [CONTRIBUTING.md](../../CONTRIBUTING.md)；文档更新节奏见 [docs/README.md](../README.md)。

---

## 11. 关键取舍与技术债

| 项 | 现状 | 影响 / 后续 |
|---|---|---|
| 单机、无后端 | 所有逻辑在浏览器；无账号、无联机、无遥测 | 部署零成本；联机需服务端权威模拟与输入同步 |
| 无战争迷雾 | AI 读取全图状态；无草丛/守卫 | 决策更简单、性能更好；潜行与视野博弈缺失 |
| 无召唤师技能 | 仅回城；英雄 4 主动为改编 | 键位与 AI 复杂度可控；后续可扩展（见 roadmap） |
| 技能全 1 级开局 | 无解锁等级门槛；F 仅 3 级 | 前期爆发更高、节奏更快；与官方成长曲线不同 |
| 模拟层单文件较大 | `match.ts` ~4,800 行、`skills.ts` ~1,300 行 | 规则集中、便于保证一致性；后续可按职责拆分（伤害/经济/建筑/野区） |
| 固定步长 1/30 | 模拟精度与性能折中；渲染位置用指数平滑跟随模拟位置（未用 `prevPos` 做严格插值，属可改进项） | 手感流畅；极低帧率下最多追 12 步（累加器上限 0.75s），超出后丢弃时间债；若需更细腻的 60fps 运动可改为 `prevPos→pos` 按累加器 alpha 插值 |
| 构建体积 | 约 2.20 MB（three 620 kB + 应用 1.21 MB JS + 207 kB CSS + 166 kB 头像 WebP） | 静态托管可接受；图标内联 + 头像使首次下载增加约 240 kB（gzip 约 112 kB）；v1.2 推荐出装/HUD 辅助条增约 14 kB JS + 11.7 kB CSS；v1.3 瞄准/信号/目标面板/连杀再增约 13.8 kB JS + 4.3 kB CSS；v1.3.0 之后再增约 6.4 kB JS + 0.6 kB CSS（含头顶信息层、移动平滑、回血/暂停静音与 v1.3.1 HUD 改版）；后续可按需加载图标/模型或压缩资源 |
| 首局编译 | 首次进入需编译并预热全图约 122 个着色器程序与 40 个实体视图，约 10–12 秒；重开复用缓存约 2 秒 | 已用加载遮罩与进度替代无反馈冻结，并消除首访新区域卡死；若需进一步缩短可合并材质/程序变体或做构建期着色器缓存 |
| 软件渲染慢 | 默认 E2E 与截图依赖 SwiftShader | CI E2E 约 2–5 分钟（v1.3.1 本地 3 条 4.7m）、截图每张数秒；RTX 3070 GPU E2E 约 0.5–2 分钟（v1.3.1 最近 3 条约 70.8 秒；受冷编译/并发负载影响）；可用 `npm run test:e2e:gpu` 在本地硬件验收 |
| GPU 不随 CI | GitHub 托管 runner 无 GPU；RTX 3070 的 GPU E2E/基准为本地实测 | CI 持续验证软件回退；真实硬件性能记录在 [testing.md](./testing.md) §6.2/§6.4；如需自动门禁需自托管 GPU runner |
| 帧率对负载敏感 | 同机其它 GPU/CPU 任务或远程桌面串流可显著拉低 FPS；自适应降档只看应用 FPS | 基准需在空闲环境复测并注明负载；卡顿排查先看后台负载/远程环境；可用 `?autoQuality=0` 固定档位 |
| Lint 告警 | 0 error / 38 warning（未使用变量等；随清理递减） | 不阻断 CI；可逐步清理 |
| 测试范围 | 单测覆盖 sim/AI/数据/阵容/瞄准/称号/回血/音频（125 项）；E2E 3 条（game 2 + feedback 1；SwiftShader + 可选 GPU）；v1.1.0 图标/头像断言；v1.2.0 推荐出装/自动普攻断言；v1.3.0 瞄准/取消、信号、多杀、目标面板断言；v1.3.1 技能弧几何、无底部血蓝条、操作提示位置、回血飘字与暂停静音断言；RTX 3070 GPU 实测 | 图标审阅图与头像接触表为人工检查；视觉回归、跨浏览器、集显/移动端性能、长时间稳定性（20:00 突然死亡 → 水晶爆破的整局）仍以手工/CI 为主；后续补 |
| 平衡验证 | 基于设计基线与启发式，无大规模线上数据 | 需要本地自动对局统计/遥测后再调（见 [balance.md](./balance.md)） |

---

## 12. 相关文档与代码入口

| 内容 | 入口 |
|---|---|
| 模拟层 API 与全部规则细节 | [`src/game/sim/README.md`](../../src/game/sim/README.md) |
| 数值来源 | [`src/game/data/constants.ts`](../../src/game/data/constants.ts) · [`heroes.ts`](../../src/game/data/heroes.ts) · [`items.ts`](../../src/game/data/items.ts) · [`map.ts`](../../src/game/data/map.ts) · [`build.ts`](../../src/game/data/build.ts) |
| 宿主与主循环 | [`src/main.ts`](../../src/main.ts) |
| 渲染器与模型 | [`src/game/render/renderer.ts`](../../src/game/render/renderer.ts) · [`models/`](../../src/game/render/models) |
| UI 入口 | [`src/ui/index.ts`](../../src/ui/index.ts) |
| 测试 | [`tests/unit/`](../../tests/unit) · [`tests/e2e/game.spec.ts`](../../tests/e2e/game.spec.ts) · [testing.md](./testing.md) |
| 部署 | [deployment.md](./deployment.md) · [`.github/workflows/`](../../.github/workflows) |
