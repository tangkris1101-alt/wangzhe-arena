# 王者峡谷·重燃 — UI 层（`src/ui/**` + `src/styles/**`）

纯 **TypeScript + DOM/CSS** 实现（不依赖 React / Vue、外链字体或外链图片/CDN；界面图标为内联 SVG，英雄头像为本地打包 WebP），覆盖：

- **主菜单**：书法鎏金标题「王者峡谷 · 重燃」、英文副标、开始对局 / 英雄图鉴 / 玩法说明 / 设置、版本号与非官方声明；根节点透明叠层，可直接压在宿主全屏 3D 展示场景之上；金青粒子、祥云 / 海水纹 / 巨幅「燃」字水印。
- **英雄选择**（`.screen-hero-select`）：10 位英雄卡片（3D 模型渲染头像 / 名称 / 称号 / 定位 / 难度点）、3D 预览容器、属性条、被动 + Q/E/R/F 技能图标（悬停预览、点击固定）、推荐出装（6 件，带 1–6 顺序编号，图标 + 悬停详情）、推荐铭文、对局要诀轮换、分路 5 选（图标）、铭文 5 选（菱形徽章）、难度 3 选、`buildLineup` 实时阵容（我方 / 敌方 5v5，可「换一批」）、开始对局；展示区带英雄徽章水印。
- **对局 HUD**（`.screen-game`）：顶栏队伍盾徽、比分 / 时间 / 双方经济、史诗资源倒计时、兵线 & 防御塔图标胶囊、击杀 / 多杀 / 连杀 / 推塔 / 史诗事件播报流（英雄头像 / 塔 / 兵 / Boss 图标）、中央公告横幅（首杀 / 多杀 / 连杀 / 推塔 / 暴君 / 主宰 / 胜利等，多公告排队）、左下角 Canvas 小地图（英雄头像标记 + 信号标记）及其上方的**操作提示**（含 `G 信号`）、**底部精简控制台**（头像 / 等级 / 名称与定位 / KDA / 补刀 / **经验条** / 图标化增益 / 6 格图标装备 / 金币 / 商店 / 回城；**v1.3.1 起移除底部血条与蓝条**）、**右下技能弧（`.hud-skillwheel`）**（被动小徽 + **Q/E/R/F** 技能图标围绕普攻键沿四分之一圆弧排布，保留冷却、蓝耗、等级点、被动层数、升级提示、瞄准高亮与普攻就绪环）、**控制台右上方辅助条（自动普攻开关 + 推荐装快捷购买）**、**技能区上方瞄准提示条（`.hud-aim`）**、**悬停敌方目标面板（`.hud-target`）**、低血量红边、阵亡遮罩与复活倒计时、回城进度条、伤害飘字容器（含补刀金币飘字）、技能 / 装备 / 增益 / 经济 tooltip（含自动普攻 / 快捷购买 / 自动购买）。血条 / 蓝条 / 护盾由宿主头顶信息层显示。
- **对局内浮层**：Tab 按住计分板、P 商店（左：24 件装备分类 / 价格 / 属性 / 被动 / 购买 / 出售，金币不足 / 已拥有 / 装备栏已满三态；右：**推荐出装 6 步顺序 + 一键购买下一件 + 自动购买胶囊开关 + 已购装备/出售**）、Esc 暂停菜单（继续 / 设置 / 投降二次确认 / 返回大厅二次确认）。
- **结算界面**（`.screen-postgame`）：胜利 / 失败主题、MVP（公式公开，可被 `meta.mvpId` 覆盖）、双方 10 人数据表（KDA / 补刀 / 经济 / 输出 / 承伤 / 治疗 / 装备 + 数据条）、再来一局 / 返回大厅。
- **全局弹窗**：设置（主音量 / 音乐 / 音效、画质 low/medium/high、镜头震动、**自动普通攻击 / 自动购买推荐装**、自动升级、伤害数字、显示帧率、难度；localStorage 持久化）、英雄图鉴（10 位英雄完整技能 / 推荐出装（1–6 顺序）/ 铭文 / 要点）、玩法说明（规则 + 键位 + 难度 + 自动普攻/推荐出装说明）。
- **响应式**：1280×720 / 1440×900 / 1920×1080 桌面布局（≥1700px 自动放大字号与面板）。

> 视觉：深墨蓝 `#050a12 → #13273f` + 鎏金 `#e8c477/#ffe7a8` + 青蓝 `#6fe6ff/#4f9bff` + 赤红 `#ff6262`；KaiTi 书法标题 + 玻璃拟态 + **115 个 Game Icons（CC BY 3.0）** + 渐变徽章 / 菱形铭文 / 印章式图标；10 张 3D 模型渲染头像；无 emoji 堆砌。所有样式作用域限定在 `.dsh-ui-root` 下，不污染宿主页面。作者与许可见 [docs/icon-credits.md](../../docs/icon-credits.md)。

---

## 1. 文件结构

```
src/ui/
  index.ts            createUI(options): GameUI —— 控制器、屏幕切换、键盘路由、暂停状态、tooltip 路由
  types.ts            公共类型：UIOptions / GameUI / UIHost / TooltipContent / MinimapData / DamageNumberKind ...
  helpers.ts          DOM / 格式化 / 技能键位（remapSkillKeys 现为恒等函数，历史兼容）
  storage.ts          settings 读写 / 校验 / 合并（localStorage）
  art.ts              内联功能图标、印章/图标印章、头像与徽章渲染入口（头像 / 装备 / 技能 / 铭文 / 分路）、纹样、属性条
  gameIcons.ts        Game Icons 强类型映射（10 组 / 115 项）与 gameIconSvg() / gameIconFor() / 作者署名辅助
  gameIcons.generated.ts  自动生成的 115 个 SVG 内层数据（markup/author/name；勿手改）
  tooltip.ts          全局 hover / focus tooltip（fixed 定位 + 视口夹取）
  tooltips.ts         装备 / 铭文 tooltip 内容构造
  particles.ts        主菜单环境粒子 Canvas
  menu.ts             主菜单
  heroSelect.ts       英雄选择
  hud.ts              HUD 主模块（顶栏、播报、公告、伤害数字、精简控制台、右下技能弧、键盘）
                      ├─ 辅助条（自动普攻开关 / 推荐装快捷购买）
  minimap.ts          Canvas 小地图渲染器（静态底图离屏缓存 + 动态单位）
  hudShop.ts          商店（P；推荐出装面板 / 一键购买 / 自动购买开关）
  hudScoreboard.ts    计分板（Tab 按住）
  hudPause.ts         暂停菜单（Esc）
  modals.ts           设置 / 图鉴 / 玩法说明弹窗（ModalLayer）
  postgame.ts         结算（含 computeMvp / computeHeroRating）
  demo.html / demo.ts 独立预览与假数据宿主（仅开发用，不影响主程序）
  README.md           本文件
src/styles/
  main.css            已有启动屏样式（未改动）
  ui.css              tokens / 玻璃面板 / 按钮 / 徽章 / tooltip / toast / 动效
  menu.css            主菜单
  hero-select.css     英雄选择
  hud.css             对局 HUD
  overlays.css        全局弹窗 + 计分板 / 商店 / 暂停菜单
  postgame.css        结算界面
  demo.css            仅 demo 预览页的合成背景
  host.css            由主程序维护（非本 UI 层产生）
src/assets/heroes/    10 张 256×256 透明 WebP 英雄头像（由本项目 3D 模型渲染；见 scripts/render-hero-portraits.mjs）
```

图标来源清单与作者表在 `scripts/game-icons/`（`selection.json`、`authors.json`），由 `scripts/fetch-game-icons.mjs` 生成 `gameIcons.generated.ts` 与 [docs/icon-credits.md](../../docs/icon-credits.md)；完整第三方声明见 [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md)。

`index.ts` 直接 `import` 全部 `src/styles/ui|menu|hero-select|hud|overlays|postgame.css`，主程序只需 `import { createUI } from './ui'`（或 `'./ui/index'`）。

---

## 2. 快速集成

```ts
import { createUI } from './ui';
import type { SimEvent } from './game/sim/types';

const ui = createUI({
  container: '#app',           // 默认 #app，其次 body；UI 根节点 #dsh-ui-root 追加到其中（fixed 全屏，z-index: 50，pointer-events: none）
  onStartMatch(config) {
    // config 已包含：playerHeroId / playerRole / playerArcana / difficulty / seed / autoLevel / autoAttack / autoBuy / allies / enemies
    await startMatch(config);
    ui.updateHud(sim.getSnapshot());
    ui.showScreen('game');     // 主程序负责切到对局屏（未提供 onStartMatch 时 UI 自动切到 game）
  },
  onRestart() {                // 结算「再来一局」
    await startMatch(ui.getSelectedConfig());
    ui.updateHud(sim.getSnapshot());
    ui.showScreen('game');
  },
  onReturnMenu() {             // 结算 / 暂停「返回大厅」
    teardownMatch();
    ui.showScreen('menu');
  },
  onSurrender() {              // 暂停「确认投降」（主程序决定直接判负 / 调用 sim.surrender）
    sim.surrender('blue');
    ui.showPostgame(sim.getSnapshot(), 'blue');
  },
  onPauseChange(paused) {      // 任何模态变化时回调：true=主循环应暂停模拟
    pausedByUI = paused;
  },
  onBuyItem(itemId) {          // 商店卡片 / 推荐面板“购买下一件” / HUD 快捷购买（商店打开时模拟处于暂停，主程序需手动刷新 HUD）
    sim.buyItem(sim.state.playerEntityId, itemId);
    ui.updateHud(sim.getSnapshot());
  },
  onSellItem(slot) {
    sim.sellItem(sim.state.playerEntityId, slot);
    ui.updateHud(sim.getSnapshot());
  },
  onLevelUpSkill(slot) {
    sim.levelUpSkill(sim.state.playerEntityId, slot);
    ui.updateHud(sim.getSnapshot());
  },
  onRecall() {                 // 仅点击 HUD「回城」按钮时触发；按 B 键由主程序自己处理
    sim.startRecall(sim.state.playerEntityId);
    ui.updateHud(sim.getSnapshot());
  },
  onPing(pos, kind) {          // 小地图左键(attack)/右键(retreat) 与 G(onMyWay) 信号
    sim.ping(sim.state.playerEntityId, pos, kind);
  },
  onSettingsChange(settings) { applyAudioAndQuality(settings); sim.setAutoAttack(player.id, settings.autoAttack); sim.setAutoBuy(player.id, settings.autoBuy); },
  onHeroPreviewChange(heroId) { showcase.mountOrSwitch(heroId); },
  onScreenChange(screen) { showcase.setMode(screen); }, // 可选
  onUiSound(name) { playUiClick(name); },               // 可选：'click' | 'confirm' | 'cancel' | 'open' | 'error' | 'hover'
});
```

主循环（参考）：

```ts
function frame(dt: number) {
  if (ui.getScreen() === 'game' && !ui.isPaused()) {
    sim.step(dt);                             // isPaused() 已合并 商店 / 计分板 / 暂停 / 模态 四类状态
  }
  if (ui.getScreen() === 'game') {
    const events = sim.drainEvents();
    ui.handleEvents(events);                  // 播报 / 公告 / 技能失败提示 / 升级提示 / 道具 toast
    ui.updateHud(sim.getSnapshot());          // 每帧可调用（内部全量 memo，无变化不写 DOM）
    for (const ev of events) {
      if (ev.type === 'damage') ui.spawnDamageNumber(...worldToScreen(ev.pos), formatDamage(ev), ev.crit ? 'crit' : ev.damageType);
    }
  }
}
```

**关键约定**

- UI 只负责界面，不移动、不施法、不代打。技能图标点击 = 有技能点时升级（`onLevelUpSkill`）；无技能点时只给出冷却 / 蓝量 / 提示反馈，不触发施法。按住技能键的瞄准/施放与右键取消由主程序输入循环处理，UI 通过 `setAimState()` 显示提示与高亮；小地图点击通过 `onPing` 回调交给宿主发信号；悬停目标通过 `setHoveredEnemy()` 驱动目标面板。
- UI 只监听并使用 **P**（商店）、**Tab**（按住计分板）、**Esc**（关闭 / 暂停）三个按键；移动、瞄准、普攻、技能 Q/E/R/F、B 回城、空格回中、Ctrl+Q/E/R/F 升级均由主程序处理。**主程序不要重复处理 P / Tab / Esc**。
- 商店 / 计分板 / 暂停 / 图鉴 / 设置等打开时模拟必须暂停；请以 `ui.isPaused()` 为唯一事实来源（或在 `onPauseChange` 里记录）。打开商店后主循环暂停，因此购买 / 出售 / 升级回调之后请**主动调用 `ui.updateHud(sim.getSnapshot())`**，否则 UI 不会看到状态变化。**自动购买**发生在模拟层 `tick()`（`Hero.autoBuy`），不是 UI 回调；UI 只负责显示下一件与开关，主程序须在 `onSettingsChange`/开局时把 `autoAttack`、`autoBuy` 同步到模拟层。
- `handleEvents` 在 `screen !== 'game'` 时会被忽略（避免残留 toast）；可随时安全传入 `[]`。
- 根节点 `#dsh-ui-root` 为 `position: fixed; inset: 0; z-index: 50; pointer-events: none; overflow: hidden;`。若宿主 3D canvas 的 z-index ≥ 50，请调整 canvas 层级或自行覆写 `.dsh-ui-root { z-index: … }`（启动屏 `#boot-screen` 为 100，会盖在 UI 上直到隐藏）。

---

## 3. 接口清单

### 3.1 `createUI(options?: UIOptions): GameUI`

#### `UIOptions`（全部可选）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `container` | `HTMLElement \| string` | UI 根节点挂载处；默认 `#app` → `document.body` |
| `initialScreen` | `'menu' \| 'heroSelect' \| 'game' \| 'postgame'` | 初始屏，默认 `'menu'` |
| `initialSettings` | `Partial<GameSettings>` | 覆盖默认 / 本地已存设置（不立即写回本地） |
| `version` | `string` | 页脚版本号，默认 `GAME_VERSION`（1.3.1） |
| `initialHeroId` | `HeroId` | 英雄选择初始英雄，默认 `'houyi'`（后羿） |
| `heroPreviewHost` | `HTMLElement \| null` | 外部 3D 英雄预览容器；传入后会被移入预览区，替换内置 `#hero-preview-host` |
| `keyHints` | `Partial<KeyHints>` | 覆写界面按键文案（默认见下） |
| `onStartMatch` | `(config: MatchConfig) => void` | 选人页「开始对局」；`config.allies/enemies` 即预览阵容（`seed` 一并给出） |
| `onRestart` | `() => void` | 结算「再来一局」 |
| `onReturnMenu` | `() => void` | 结算 / 暂停「返回大厅」（主程序请在其中调用 `ui.showScreen('menu')`；未提供时 UI 自动切换） |
| `onSettingsChange` | `(settings: GameSettings) => void` | 任意设置变更（含选人页切难度）；已同步写入 localStorage |
| `onSurrender` | `() => void` | 暂停「确认投降」 |
| `onPauseChange` | `(paused: boolean) => void` | 暂停态变化（仅变化时触发一次） |
| `onBuyItem` | `(itemId: ItemId) => void` | 商店卡片 / 商店“购买下一件” / HUD 快捷购买（UI 已做余额 / 重复 / 满栏校验，非法点击只弹 toast 不回调） |
| `onSellItem` | `(slot: number) => void` | 商店出售（0-5 槽位） |
| `onLevelUpSkill` | `(slot: number) => void` | HUD 技能升级（0-3 槽位，Q/E/R/F） |
| `onRecall` | `() => void` | 点击 HUD「回城」按钮；不提供时按钮自动隐藏（B 键仍由主程序处理） |
| `onPing` | `(pos: {x,z}, kind: PingKind) => void` | 小地图左键（attack）/右键（retreat）信号；不提供时提示“未接入信号回调” |
| `onHeroPreviewChange` | `(heroId: HeroId) => void` | 进入选人页 / 切换英雄时触发；请据此在预览容器里切换 / 挂载 3D 模型 |
| `onScreenChange` | `(screen) => void` | 屏幕切换后触发 |
| `onModalChange` | `(modal: 'settings' \| 'codex' \| 'guide' \| null) => void` | 全局弹窗开 / 关 |
| `onUiSound` | `(name: 'click' \| 'confirm' \| 'cancel' \| 'open' \| 'error' \| 'hover') => void` | 可选 UI 反馈音钩子 |

默认 `keyHints`：`{ move: 'WASD', aim: '鼠标', attack: '左键', moveClick: '右键', skill: 'Q/E/R/F', recall: 'B', shop: 'P', scoreboard: 'Tab', pause: 'Esc', recenter: '空格', levelUp: 'Ctrl+Q/E/R/F', ping: 'G' }`（`DEFAULT_KEY_HINTS` 可 import）。

#### `GameUI` 实例成员

| 成员 | 签名 | 说明 |
| --- | --- | --- |
| `root` | `HTMLElement` | UI 根节点 `#dsh-ui-root` |
| `options` | `Readonly<UIOptions>` | 创建时的 options 引用 |
| `showScreen` | `(screen: 'menu' \| 'heroSelect' \| 'game' \| 'postgame') => void` | 切屏；离开 `game` 会自动关闭商店 / 计分板 / 暂停并触发 `onPauseChange(false)`；再次进入 `game` 会重置播报 / 飘字 / 弹幕等瞬态。切到 `heroSelect` 会触发一次 `onHeroPreviewChange(当前英雄)` |
| `getScreen` | `() => ScreenName` | 当前屏 |
| `updateHud` | `(snapshot: MatchSnapshot) => void` | 推入最新快照；全量 memo，可每帧调用。同时刷新 HUD、小地图（`snapshot.minimap` + `towers` + `bosses`）以及已打开的商店 / 计分板 / 暂停摘要 |
| `handleEvents` | `(events: SimEvent[]) => void` | 消费模拟事件（见 §3.3） |
| `updateMinimap` | `(data: MinimapData) => void` | 仅更新小地图。`MinimapData = MinimapUnit[] \| MatchSnapshot \| { units; towers?; bosses?; viewport? }`；`viewport` 为 `{ x, z, w, h }`（世界坐标，绘制白色镜头框，可选） |
| `spawnDamageNumber` | `(x, y, text, kind?) => void` | 在视口像素坐标 `(x, y)` 生成飘字；仅 `screen==='game'` 且设置 `showDamageNumbers!==false` 生效 |
| `showPostgame` | `(snapshot, playerTeam?, meta?) => void` | 显示结算。`playerTeam` 缺省时从 `snapshot.heroes[].isPlayer / playerEntityId` 推断；`meta = { mvpId?, title?, subtitle? }` |
| `getSelectedConfig` | `() => MatchConfig` | 当前选人配置（实时 lineup） |
| `getSelectedHeroId` / `setSelectedHero` | `() => HeroId` / `(heroId) => void` | 读取 / 程序化切换当前英雄（同步刷新界面并触发 `onHeroPreviewChange`） |
| `getSettings` | `() => GameSettings` | 当前设置副本 |
| `updateSettings` | `(patch: Partial<GameSettings>) => void` | 合并更新（localStorage + `onSettingsChange`）；设置弹窗内部也走同一逻辑 |
| `setHeroPreviewHost` | `(el: HTMLElement \| null) => void` | 动态替换 3D 预览容器；`null` 恢复内置 `#hero-preview-host`，并把外部容器归还到原父节点 |
| `openModal` / `closeModal` | `(name: 'settings' \| 'codex' \| 'guide') => void` / `() => void` | 程序化开 / 关全局弹窗（对局中打开会计入暂停态） |
| `openShop` / `setPauseMenu` | `(open?: boolean) => void` / `(open: boolean) => void` | 程序化开关商店 / 暂停菜单（同样计入暂停态） |
| `setAimState` | `(state: SkillAimUiState \| null) => void` | 宿主在按住/切换/结束技能瞄准时调用；`{ slot, key, name, color }` 驱动 `.hud-aim` 提示与技能 `.is-aiming` 高亮；`null` 清除 |
| `setHoveredEnemy` | `(id: number \| null) => void` | 宿主在悬停敌方英雄变化时调用；HUD 用快照渲染 `[data-hud-target]`，目标阵亡/移开/暂停时隐藏 |
| `isPaused` | `() => boolean` | `screen==='game' && (商店打开 \|\| 计分板按住 \|\| 暂停菜单打开 \|\| 全局弹窗打开)` |
| `isModalOpen` | `() => boolean` | 任意全局弹窗或 HUD 浮层（商店 / 计分板 / 暂停）处于打开状态 |
| `showToast` | `(text, tone?: 'info' \| 'gold' \| 'success' \| 'danger') => void` | 顶部居中提示条 |
| `destroy` | `() => void` | 移除全部 DOM、事件监听、定时器、Canvas 循环与 ResizeObserver |

### 3.2 3D 英雄预览占位

- 选人页展示框：`.hs-showcase`（`#hs-showcase`）内有 `#hs-preview-slot`，其中默认放置：

  ```html
  <div class="hs-preview-host" id="hero-preview-host" data-preview-host="internal"></div>
  ```

- 宿主把 Three.js 的 `<canvas>`（或 renderer.domElement）挂到 `#hero-preview-host` 即可；该节点 `position:absolute; inset:0; width/height:100%`，位于 `z-index:2`，UI 的文字信息（角色名 / 台词 / 定位）在 `z-index:4` 覆盖其上，底部与顶部有渐变压暗保证可读性。未挂载时显示内置「全息徽记」占位（旋转法阵 + 英雄徽章，Game Icons）。
- 进入选人页与每次切换英雄都会触发 `onHeroPreviewChange(heroId)`；也可在 `onScreenChange('heroSelect')` 里 `document.getElementById('hero-preview-host')` 自行挂载。
- 外部容器：`createUI({ heroPreviewHost: el })` 或 `ui.setHeroPreviewHost(el)`；传 `null` 还原。

### 3.3 `handleEvents` 消费的事件

| 事件 | UI 行为 |
| --- | --- |
| `kill` | 右上播报流（击杀者 / 受害者 / 多杀或连杀称号 / 「第一滴血」标签）；`firstBlood && !有 firstBlood 类 announcement` 时补发「第一滴血」中央横幅 |
| `towerDestroyed` | 播报「红方中路外塔 被摧毁」；无 `tower/objective/boss` 类 announcement 时补发中央横幅 |
| `crystalDestroyed` | 播报 + 补发横幅（胜利 / 告急色调） |
| `monsterKilled`（tyrant / overlord） | 播报 + 补发「暴君 / 主宰 已被击败」横幅；小蓝 / 红 Buff 击杀仅忽略（不刷屏） |
| `announcement` | 直接进入中央横幅队列（`text` 主标题，`subtext` 副标题）；`kind` → kicker（FIRST BLOOD / MULTI KILL / KILLING SPREE / VICTORY / DEFEAT / EPIC MONSTER / TOWER / WAVE / KILL / NOTICE）与配色：`firstBlood` 金、`boss/objective` 金、`victory` 金（`team` 非我方则转败北色）、`defeat` 绯红、`tower/kill/multiKill/streak/info` 按 `team` 敌我着色、`wave` 冷灰蓝；`multiKill` 停留 2800ms、`streak` 2500ms |
| `ping` | `minimap.addPing()` 显示 2.6s 信号标记，`hud-ping` 短提示“已发送信号：进攻/撤退/请求集合/请求支援”（非玩家则“队友信号”）；世界 VFX/音效由主程序渲染器与音频消费 |
| `surrender` | 播报「X 方发起投降」 |
| `skillFail`（施法者为玩家） | HUD 短提示条（屏幕下方中部）：冷却中 / 法力不足 / 被控制 / 被沉默 / 层数不足 / 距离过远… |
| `itemBought` / `itemSold`（玩家） | 顶部 toast「已购买…」「已出售… +N 金币」 |
| `buff`（玩家） | 短提示「获得增益 · 名称」 |
| `recallComplete` / `respawn`（玩家） | 短提示「已回到泉水」/「重返战场！」 |
| `levelUp` | HUD 通过快照等级差自动检测并提示「升级！Lv.N · 获得技能点」+ 头像脉冲；事件仅作兜底 |
| 其他事件（`damage`、`heal`、`basicAttack`、`skillCast` 等） | UI 忽略，由主程序 / 3D / 音频各自消费 |

> 若同一批事件里已有对应类别的 `announcement`，UI 不会再为原始 `kill/tower/monsterKilled` 额外补发横幅，避免重复。

### 3.4 小地图 `updateMinimap(data)`

- 底图（离屏缓存）：160×160 世界坐标（`map.ts` 的 `MAP_BOUNDS`），x→右、z→下；蓝方基地左下、红方基地右上；三路（含虚线中心线）、河道、10 个野区营地点、暴君 / 主宰坑、门洞、防御塔基座。
- 动态层（约 22fps，含玩家金环脉冲）：
  - 英雄：阵营色圆环 + 3D 模型渲染头像（`Image` 预加载，裁剪进队伍圆环）；`isPlayer` 或 `id === playerEntityId` 带金色呼吸光环与「玩家」高亮；
  - 小兵：阵营色小圆点；
  - 防御塔：阵营色菱形（优先 `snapshot.towers` 存活态；否则按存活 `tower` 单位；再否则按静态 `TOWER_DEFS`）；
  - 水晶：基地处大菱形 + 光晕；
  - 野怪：小菱形；Boss（暴君 / 主宰）大菱形 + 呼吸光环；
  - 可选镜头框 `viewport: { x, z, w, h }`（世界坐标）。
- 可用输入：`snapshot.minimap`（`MinimapUnit[]`）、完整 `MatchSnapshot`（自动取 `minimap + towers + bosses`）、或 `{ units, towers?, bosses?, viewport? }`。`updateHud(snapshot)` 已自动调用；仅当主程序想用独立数据源时才需要单独调用 `updateMinimap`。

### 3.5 `spawnDamageNumber(x, y, text, kind?)`

- `x, y`：**视口像素坐标**（UI 根节点 fixed 全屏，与屏幕坐标一致），飘字以该点为锚向上飘散并带随机微偏移；同屏最多保留 90 个 DOM 节点，1.25s 后自动移除。
- `kind`：`'physical'`（默认，含别名 normal/damage/ad）｜`'magic'`（ap）｜`'true'`｜`'crit'`（更大、金色、弹跳缩放）｜`'heal'`（绿）｜`'shield'`（含别名 absorb，青）｜`'gold'`｜`'xp'`（exp）｜`'info'`｜`'miss'`（dodge）。未知值回退 `physical`。
- 受设置 `showDamageNumbers` 控制：为 `false` 时直接忽略；也只在 `game` 屏生效。
- 本作宿主把技能/被动/吸血/复活的 `heal` 事件与持续回复的 `regen` 事件都以 `'heal'` 样式投影为绿色 `+N`（`main.spawnFloatingNumbers()`）；持续回复的聚合与事件语义在模拟层，UI 只负责渲染。

### 3.6 暂停语义（重要）

```
isPaused() === (screen === 'game') && (商店打开 || 计分板按住 || 暂停菜单打开 || 全局弹窗打开)
```

| 操作（对局屏，无弹窗时） | 结果 |
| --- | --- |
| `P` | 开 / 关商店；暂停 ↔ 恢复；`onPauseChange` 同步 |
| 按住 `Tab` | 显示计分板并暂停；松开 `Tab`（或窗口失焦）→ 关闭并恢复 |
| `Esc` | 打开暂停菜单并暂停；再按 `Esc` 关闭并恢复；若暂停菜单内打开了设置弹窗，第一次 `Esc` 只关弹窗（仍暂停），第二次 `Esc` 才关暂停菜单 |
| 暂停菜单内点「设置」 | 设置弹窗叠在暂停菜单之上，暂停态保持 true |
| 暂停菜单内「投降认输」/「返回大厅」 | 先出现内联二次确认（取消 / 确认）；确认后先关闭暂停（触发 `onPauseChange(false)`）再调用 `onSurrender` / `onReturnMenu` |
| 商店中按 `Esc` | 仅关闭商店并恢复（不会同时打开暂停菜单） |
| 商店 / 暂停菜单 / 任意弹窗打开时按 `P` | 忽略（不会叠加） |
| 商店 / 暂停菜单 / 弹窗打开时按 `Tab` | 不拦截，交给浏览器做焦点切换（可正常键盘操作弹窗） |
| `heroSelect` 按 `Esc` | 返回主菜单（有全局弹窗时先关弹窗） |
| `postgame` 按 `Esc` | `onReturnMenu()` |
| 离开 `game` 屏 | 自动清理所有浮层并触发 `onPauseChange(false)`（若此前为暂停） |

> 全局弹窗（设置 / 图鉴 / 玩法说明）在 `game` 屏通过 `ui.openModal(...)` 打开时也计入暂停态；在主菜单 / 选人 / 结算打开时不影响 `isPaused()`。
>
> 宿主在 `onPauseChange(true)` 时应调用 `AudioManager.setMusicPaused(true)` 完全停止背景音乐（清空调度并断开音乐总线），`false` 时恢复当前情绪；暂停期间 SFX 与 UI 点击音仍可用。详见 [architecture.md §8](../../docs/design/architecture.md#8-音频web-audio)。

### 3.7 图标与英雄头像（v1.1.0）

- **统一入口**（`art.ts`）：`heroAva()`、`itemEmblem()`、`skillEmblem()`、`passiveEmblem()`、`arcanaEmblem()`、`roleChip()`、`roleGlyph()`、`heroCrest()`、`sealIcon()`。组件/功能模块不直接拼 SVG；需要新增 UI 时优先调用这些 helper。
- **图标映射**（`gameIcons.ts`）：`SKILL_ICONS`（50，按 `SkillDef.id`）、`ITEM_ICONS`（24）、`ARCANA_ICONS`（5）、`ROLE_ICONS`（5）、`HERO_CREST_ICONS`（10）、`BUFF_ICONS`（5）、`SHOP_TAB_ICONS`（5）、`GUIDE_ICONS`（6）、`SECTION_ICONS`（3）、`HUD_PILL_ICONS`（2）。`gameIconSvg(id, extraClass?)` 输出 `<svg class="gico …" viewBox="0 0 512 512" fill="currentColor" aria-hidden="true">`；`gameIconFor(record, key, fallback?)` 用于运行时字符串键；`gameIconCredits()` / `gameIconAttribution()` 生成署名文本。
- **样式**：`gico` 遵循 `currentColor` 与宿主字号；`.emblem__glyph .gico`、`.role-chip__glyph .gico`、`.role-glyph .gico`、`.hc-buff i .gico`、`.hud-infopill__glyph .gico` 等给出各级尺寸；`.emblem` 继续提供渐变底、描边与发光。`emblem--arcana` 的菱形改用 `::before` 绘制，避免裁切图标；`.seal--ico` 将原书法印章容器与线性功能图标组合（品牌/结算印章仍用 `seal()` 保留书法）。
- **英雄头像**：`HERO_PORTRAITS` 通过 Vite 静态导入 `src/assets/heroes/*.webp`（256×256 RGBA、透明底、12.7–18.5 KB/张，合计 162.1 KB）。`heroAva()` 输出 `<img class="ava__img" data-portrait="<id>">`，`.ava` 的径向渐变与队伍描边仍然保留；头像为装饰图（`alt=""`），相邻英雄名提供可读文本。`minimap.ts` 预加载同名 `Image`，在队伍色圆环内裁剪绘制（`r×0.86`），未加载完成时保留队伍色圆点。
- **生成与复核**：图标清单在 `scripts/game-icons/selection.json`，作者目录在 `scripts/game-icons/authors.json`；`node scripts/fetch-game-icons.mjs` 生成 `gameIcons.generated.ts`、`docs/icon-credits.md` 与审阅图，并校验映射与清单一致；头像由 `node scripts/render-hero-portraits.mjs` 从现有 3D 模型渲染（`--only=<id>` 可重拍单个）。两份生成物均需与源码一起提交，**不要手改** `gameIcons.generated.ts`。
- **署名**：图标为 Game Icons（CC BY 3.0 / Zeromancer 部分 CC0），8 位作者完整名单见 [icon-credits.md](../../docs/icon-credits.md)；设置弹窗底部“素材与致谢”与主菜单/选人页脚均展示许可与来源，`THIRD_PARTY_NOTICES.md` 记录整体声明。移除或再分发时必须保留署名。

### 3.8 推荐出装与自动普攻（v1.2.0）

- **共享算法**：`src/game/data/build.ts` 的 `recommendedBuildState(heroId, items, gold)` 同时被 `hudShop.ts`、`hud.ts` 与模拟层 `updateAutoBuy()` 调用；返回值含 `steps[]`（`order/itemId/name/cost/owned/next`）、`nextItem`、`nextItemId`、`ownedCount`、`total`、`emptySlots`、`complete`、`full`、`canBuyNext`、`shortfall`。UI 不自行推导购买顺序。
- **商店推荐面板**（`hudShop.ts`）：`.shop-side` 包含 `.shop-reco` 与 `.shop-owned`；推荐区 DOM 钩子：`[data-shop-reco-count]`、`[data-shop-reco-list]`（6 × `.reco-step`，`.is-owned` / `.is-next` / `.is-poor` / `.is-full`）、`[data-shop-buy-next]`（`.is-ok` / `.is-poor` / `.is-full` / `.is-complete`）、`[data-shop-buy-next-label]`、`[data-shop-buy-next-note]`、`[data-shop-buy-next-price]`、`[data-shop-toggle="auto-buy"]`（`role="switch"` / `aria-checked`）、`[data-shop-reco]` 页脚摘要。左侧对应下一件的卡片带 `.is-next` 与 `.shop-card__tag--next`。自动购买开关调用 `host.patchSettings({ autoBuy })` 并即时重绘。
- **HUD 辅助条**（`hud.ts`）：`.hud-assist` 绝对定位于 `.hud-console` 右上方；`[data-hud="toggle-auto-attack"]`（`aria-pressed`、`[data-hud-assist-auto]` 显示开/关）、`[data-hud="quick-buy"]`（`.is-ok` / `.is-poor` / `.is-full` / `.is-complete` / `.is-auto`，`[data-hud-assist-icon]` 图标、`[data-hud-assist-progress]` 进度、`[data-hud-assist-name]`、`[data-hud-assist-cost]`、`[data-hud-assist-note]`）。`aria-disabled` 仅用于“背包满/已集齐”；金币不足仍可点击以提示缺额。`updateAssist()` 随 80ms 快照增量写入，图标只在下一件变化时重建。
- **开关与快照**：`GameSettings.autoAttack`（默认 `true`）、`autoBuy`（默认 `false`）由 `storage.ts` 白名单持久化；设置弹窗、商店胶囊与 HUD 按钮都走 `host.patchSettings`；`HeroSnapshot.autoAttack/autoBuy` 反映模拟层真实状态。`MatchConfig.autoAttack/autoBuy` 由 `heroSelect.getConfig()` 带入开局；`main.ts` 在 `startMatch`/`applySettings` 中调用 `setAutoAttack`/`setAutoBuy`。
- **Tooltip**：`resolveTooltip('auto-attack')`、`'quick-buy'`、`'auto-buy'` 分别解释自动普攻规则、下一件/缺额与自动购买行为；`'attack'` tooltip 也提示自动普攻。
- **不打断输入**：辅助条位于控制台之上、不在 `.hc-economy` 内新增按钮；1280×720 下不与小地图、技能弧、回城条重叠（操作提示已移至小地图上方）；按钮点击不会向 3D 画布透传。

### 3.9 瞄准、信号与目标面板（v1.3.0）

- **瞄准提示**：主程序 `GameUI.setAimState({ slot, key, name, color } | null)` → HUD 在**右下技能弧正上方**显示 `.hud-aim`（“`Q` 灵魂冲击 — 松开施放 · 右键取消”，`--ac` 取技能色），并给 `.hc-skill[data-hud-skill]` 加 `.is-aiming`。`onShow`/`onHide`/`applyHeroStatic`/切换英雄会清空。DOM 钩子：`[data-hud-aim]`、`.hc-skill.is-aiming`。3D 射程/落点/方向预览由主程序调用 `GameRenderer.setSkillPreview()`，不属 UI 层。`hud-aim` 自 v1.3.1 位于 `.hud-skillwheel` 内（锚点从控制台改为技能区）。
- **小地图信号**：`MinimapRenderer.clientToWorld(clientX, clientY)` 把点击反算为世界坐标；`addPing({x,z,kind})` 保留最多 8 条、2.6s 生命周期，绘制进攻（橙红十字准星）/撤退（青色双下箭头）/集合（金色菱形）/支援（绿色感叹号）标记；`clearPings()` 在 `onShow`/`onHide` 调用。`hud.ts` 在 minimap canvas 上监听 `click`（`onPing(pos,'attack')`）与 `contextmenu`（`preventDefault()` + `onPing(pos,'retreat')`），仅在 HUD 可见且无浮层时生效；`destroy()` 移除监听。
- **目标面板**：`GameUI.setHoveredEnemy(id)` → `HudScreen.setHoveredEnemy()` 保存 id；每次 `apply(snapshot)` 调 `updateTargetPanel()`：仅当 id 对应存活敌方英雄时渲染头像、名称、等级、定位、血蓝条（含护盾值）、KDA、补刀与 6 格装备，否则隐藏（`aria-hidden=true`）。内容用 `cache` 的 `target-panel` key 增量更新；`.hud-target` 为 `pointer-events:none`，位于左上信息胶囊下方；1280/1440/1920 分别 top 78/86/96px。`onShow`/`onHide` 清理。
- **操作提示/指南**：`KeyHints.ping` 默认 `'G'`，`renderHints()` 增加“G 信号”；玩法说明操作行 Q/E/R/F 改为“按住瞄准 · 松开施放（右键取消）”，新增 G 行与 12 个键位；小地图 `aria-label` 更新为“峡谷小地图（左键进攻 / 右键撤退）”。
- **性能**：`setAimState` 只在主程序进入/切换/结束瞄准时调用；目标面板只在悬停 id 变化或 12.5Hz 快照内容变化时更新；小地图信号在既有 ~20fps Canvas 循环中绘制，最多 8 条。

### 3.10 王者式 HUD 技能弧与精简控制台（v1.3.1）

- **布局**：`.hud-console` 改为两列 `grid-template-columns: auto auto; justify-content: space-between`，只保留 `.hc-left`（头像 + 身份 + 经验 + 增益）与 `.hc-right`（装备 + 经济/商店/回城）；`.hc-skills` 被移出控制台，和 `.hud-aim` 一起放进新的 `.hud-skillwheel`（绝对定位右下角，`role="region"`，`aria-label="技能与普攻"`）。`.hud-assist` 仍位于控制台右上方。
- **技能弧几何**：`.screen-game` 提供 `--skill-size` / `--attack-size` / `--wheel-r` / `--passive-size`，`--wheel-size` 由三者计算（`attack/2 + r + skill/2`）。普攻 `.hc-attack` 固定右下角；Q/E/R/F 用 `left/top` 分别落在 `(0, r)`、`(0.134r, 0.5r)`、`(0.5r, 0.134r)`、`(r, 0)`，即围绕普攻中心逆时针 180°/210°/240°/270°；被动小徽在左上角。技能顺序与 `data-hud-skill` 槽位不变。
- **尺寸断点**：默认（1367–1699px）技能 54 / 普攻 74 / 半径 118；≤1366px 48/64/102；高度 ≤780px 46/62/98；≥1700px 60/82/128。被动约 66% 技能尺寸，蓝耗角标、等级点、可升级 `+` 保留原样式并适配新位置（等级点移入按钮底部，升级 `+` 移到按钮正上方居中）。
- **移除血蓝条**：删除 `[data-hud-hpbar]`、`[data-hud-hpfill]`、`[data-hud-shieldfill]`、`[data-hud-hptext]`、`[data-hud-mpfill]`、`[data-hud-mptext]` 及对应 `elHp*/elMp*` 引用；`.hc-vitals` 只含名称行、经验条 `.hc-bar--xp`（4px，≥1700px 5px）与增益。生命/法力/护盾不再由 HUD 控制台绘制；宿主头顶 2D 信息层继续显示，`player-summary` Tooltip 仍给出精确数值。
- **辅助条与提示**：`.hud-assist` 仍锚定 `.hud-console`（`right: 0; bottom: calc(100% + 8px)`）；`.hud-hints` 从右下改到左下小地图上方（默认 `left: 14px; bottom: calc(var(--map-size) + 62px)`，≤780px 高 55px，≥1700px 70px）。`renderHints()` 内容仍是 11 项键位，`G 信号` 保留。
- **DOM/命中**：技能与普攻按钮仍可点击（有技能点时升级）且命中区域由按钮自身决定；`.hud-skillwheel` 与 `.hc-skills` 为 `pointer-events:none`，按钮 `pointer-events:auto`。E2E 在 1280×720 下校验技能弧几何、无底部血蓝条、控制台/操作提示不与技能弧重叠。
- **不改变玩法**：输入、技能数值、冷却、AI、经济、回放与事件流均未改动；v1.3 的瞄准、信号、多杀、目标面板和金币飘字保持原行为。

---

## 4. 设置（`GameSettings`）与持久化

沿用 `src/game/data/constants.ts` 的 `DEFAULT_SETTINGS` / `STORAGE_KEYS.settings`（`wangzhe-arena:settings:v1`）：

| 字段 | 默认 | UI 控件 |
| --- | --- | --- |
| `masterVolume` / `musicVolume` / `sfxVolume` | 0.8 / 0.45 / 0.8 | 设置 → 音频（0-100 滑块，实时生效并保存） |
| `quality` | `'high'` | 设置 → 画面：流畅 low / 均衡 medium / 极致 high（同时影响主菜单粒子密度） |
| `cameraShake` | `true` | 开关 |
| `showDamageNumbers` | `true` | 开关；为 false 时 `spawnDamageNumber` 忽略（主程序也可读设置自行决定是否飘字） |
| `showFps` | `false` | 开关（供主程序显示 FPS 用；UI 本身不绘制 FPS） |
| `autoLevel` | `true` | 开关；作为 `MatchConfig.autoLevel` 传给 `onStartMatch`；关闭后由主程序用 Ctrl+Q/E/R/F 手动升级 |
| `autoAttack` | `true` | 开关（设置 → 玩法“自动普通攻击” / HUD 胶囊）；作为 `MatchConfig.autoAttack`，并在 `onSettingsChange` 中同步到模拟层。关闭后仅禁用空闲自动普攻，手动普攻不受影响。 |
| `autoBuy` | `false` | 开关（设置 → 玩法“自动购买推荐装” / 商店胶囊）；作为 `MatchConfig.autoBuy` 并同步到模拟层；开启后模拟层按推荐顺序自动购买下一件。 |
| `difficulty` | `'normal'` | 简单 / 普通 / 困难；与选人页难度选择双向同步，并写入 `MatchConfig.difficulty` |

- 读取顺序：`DEFAULT_SETTINGS` ← `localStorage[STORAGE_KEYS.settings]` ← `options.initialSettings`。
- 每次 UI 变更都会：合并校验（音量 clamp 0-1、枚举白名单、布尔类型）→ 写入 localStorage → 调用 `onSettingsChange(settings)`。
- 「恢复默认」= 写入 `{ ...DEFAULT_SETTINGS }`。

---

## 5. 独立预览页（开发用）

```bash
npm run dev                                   # Vite dev server: http://127.0.0.1:5173
# 打开预览页（不经过主程序 / 真实模拟，纯前端假数据）：
http://127.0.0.1:5173/src/ui/demo.html
```

`demo.html` 用一套纯 CSS 合成背景 + 假对局宿主（`window.__uiDemo`）模拟主程序：金币被动增长、冷却 / 复活 / 回城倒计时推进、暂停即停表、商店 / 升级 / 投降 / 重开均可用。

URL 参数：

| 参数 | 取值 | 说明 |
| --- | --- | --- |
| `screen` | `menu` / `heroSelect` / `game` / `postgame` | 直达屏幕 |
| `panel` | `codex` / `guide` / `settings` / `shop` / `tab` / `pause` | 自动打开对应弹窗 / 浮层（`tab` 保持按住状态，`pause+settings` 同时打开） |
| `hero` | 任意 `HeroId`（如 `daji`） | 初始选中英雄 |
| `scenario` | `combat` / `levelup` / `dead` / `lowhp` / `recall` | 对局假数据场景 |
| `result` | `win` / `lose` | 结算胜负 |
| `freeze` | `1` | 冻结假对局的实时推进（截图用） |

控制台调试：`__uiDemo.ui`（GameUI）、`__uiDemo.showDamage()`、`__uiDemo.feed()`、`__uiDemo.kill(true)`、`__uiDemo.event('boss')`、`__uiDemo.levelUpNow()`、`__uiDemo.go('game', { scenario: 'dead' })`。

> 说明：`demo.html` / `demo.ts` 仅用于脱离主程序单独预览 UI 与调试样式，不参与正式构建入口。集成后的完整流程（菜单 → 图鉴 / 说明 / 设置 → 选人 3D 预览 → 对局 → 商店 / 计分板 / 暂停 → 投降 / 胜利 → 结算 → 重开 / 返回大厅）由项目级 Playwright E2E（`tests/e2e/game.spec.ts`）与 CI 覆盖；最终截图保存在 `docs/screenshots/`，由 `scripts/capture-screenshots.mjs` 生成。

---

## 6. 设计规范摘要（方便主程序 3D 场景协调）

- **色板**：底色 `#050a12 / #08111f / #0c1a2e / #13273f`；金 `#e8c477 / #ffe7a8 / #a8752c`；青蓝 `#6fe6ff / #4f9bff`；赤红 `#ff6262 / #ffb3a6`；紫 `#b18cff`；翠 `#7bd88f`；文字 `#eef3f8 / #a7b7cb`。
- **字体**：标题 KaiTi / STKaiti / Noto Serif SC 回退；正文 Microsoft YaHei / PingFang SC；数字 Bahnschrift / DIN Alternate / Segoe UI。
- **材质**：玻璃面板 `backdrop-filter: blur(14px)`（大浮层已关闭嵌套 blur 以降低 GPU 开销）；发丝金线、四角回纹、菱形 / 云雷纹 / 海水纹 SVG 纹样；徽记体系 = 渐变圆 / 方 / 菱形底 / 印章底 + Game Icons SVG；英雄头像为本地 WebP；仅品牌/结算印章保留书法字。
- **层级**（UI 根内）：低血量红边 `z4` → 飘字 `z6` → HUD 主体 `z18-24` → 中央公告 `z32` → 计分板 `z44` → 商店 `z52` → 暂停 `z60` → 全局弹窗 `z160` → toast `z250` → tooltip `z300`。
- **动效**：入场错峰 Rise / 面板缩放、公告标题逐帧收拢、击杀流滑入、冷却环形遮罩（`--cd` conic-gradient）、升级脉冲、低血呼吸、回城进度、主菜单粒子 + 标题流光 + 扫光；全部在 `prefers-reduced-motion: reduce` 下退化。
- **响应式**：<1366px 压缩 HUD 字号 / 隐藏次要列（补刀等）；<800px 高度压缩弹窗与镜头间距；≥1700px（1080p）整体放大字号 / 面板尺寸，商店改 4 列，选人页全列放大。技能弧按 1280（46/62px、半径 98）/ 1440（54/74px、半径 118）/ 1920（60/82px、半径 128）分级缩放，始终贴右下角。

---

## 7. 已知限制与注意事项

1. **主程序需负责模拟暂停**：UI 只维护 `isPaused()` 并回调 `onPauseChange`；主循环请以它（或回调缓存的布尔值）为准，暂停时不要 `sim.step()`。
2. **商店 / 升级回调后刷新**：暂停期间模拟不步进，`onBuyItem / onSellItem / onLevelUpSkill` 之后请手动 `ui.updateHud(sim.getSnapshot())`（示例见上）。非法购买（金币不足 / 已拥有 / 满 6 件）UI 本地拦截，不触发回调。
3. **「已拥有」判定**：UI 按模拟层“同一装备不可重复购买”的常规规则做本地拦截（`hero.items.includes(itemId)` → 提示「已拥有」）。若模拟层允许重复购买同名装备，请告知，我会去掉该拦截。
4. **英雄技能键位文案**：`heroes.ts` 的技能 / 描述 / 提示已统一为 Q/E/R/F（槽 0-3），UI 直接展示；`remapSkillKeys()` 现为恒等函数（历史兼容），不会再做二次映射。`SKILL_KEYS = ['Q','E','R','F']` 与 `heroes.ts` 中 `key` 字段一致。
5. **结算金币列**：`MatchSnapshot.heroes[]` 只有当前持有金币（`gold`），结算表「经济」列展示的即该值；若后续快照增加 `totalGold`，在 `postgame.ts` 里改一列即可。
6. **MVP 公式**（`computeHeroRating`）：`击杀×3 + 助攻×1.5 − 阵亡×1.2 + 补刀×0.04 + 输出/1200 + 承伤/2200 + 治疗/1600 + 等级×0.4`，在**获胜方**中取最高（无 winner 时全员参与）；并列时比击杀 → 输出。`showPostgame(snapshot, team, { mvpId })` 可强制指定。
7. **主菜单背景**：主菜单自身只提供左侧暗角 + 底部渐隐 + 粒子 / 纹样，不含不透明底色；请把 3D 展示场景放在其下方（z-index < 50）。选人 / 结算页面为半透明深色底（约 86-96% 不透明），3D 场景仍会在缝隙中透出。
8. **键盘焦点**：对局中按住 Tab 由 UI `preventDefault`（不移动焦点）；商店 / 暂停 / 弹窗打开时允许 Tab 做键盘焦点导航。按钮均带 `aria-label` / `:focus-visible` 样式。
9. **浏览器要求**：现代 Chromium / Edge / Firefox / Safari（使用 `color-mix()`、`:has()`、容器查询单位 `cqw/cqh`、`translate` 独立属性、`backdrop-filter`）。目标桌面端 ≥1280×720；未针对手机竖屏适配。
10. **未包含**：聊天 / 信号轮盘、观战、回放、账号系统、键位自定义面板（键位文案可通过 `options.keyHints` 覆写）、FPS 绘制（`showFps` 仅保存并由主程序读取）。
11. **已知演示数据偏差**：`demo.ts` 为纯前端假数据，仅用于预览与测试，数值不代表真实模拟平衡；`hero-preview-host` 在 demo 中为空（展示内置全息占位）。
12. **图标许可**：115 个界面图标不是项目原创，而是 Game Icons（CC BY 3.0，8 位作者，Zeromancer 部分 CC0）；再分发/修改时须保留 [icon-credits.md](../../docs/icon-credits.md) 与 [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) 的署名和许可链接。图片只从 `src/assets/heroes/` 静态导入，不请求外链；`minimap.ts` 采用 `new Image()` 预加载同一批资源。
13. **头像来源**：`src/assets/heroes/*.webp` 由本项目 3D 模型渲染，不含官方立绘/第三方人物素材；小地图 26px 尺寸下主要靠轮廓和队伍色环辨认，奖杯/皇冠等独立徽章不替代头像。头像重拍后需复核 `artifacts/hero-portraits-contact.png`，并跑一次 E2E 的图片加载断言。
14. **v1.3 交互边界**：技能指示器由主程序按 `SkillDef` 生成，UI 只负责 HUD 提示/高亮；`onPing` 未提供时小地图点击只提示不报错；目标面板仅针对敌方英雄、仅悬停时显示；`setAimState`/`setHoveredEnemy` 需宿主主动调用，UI 不会自行施法或发信号。
15. **v1.3.1 HUD 边界**：底部控制台不再绘制血条/蓝条/护盾，只显示经验；生命与法力以宿主头顶 2D 信息层为准，`player-summary` Tooltip 仍提供精确数值。技能弧是纯 CSS 布局，不改变按键绑定与技能数据；`.hud-skillwheel` 内的普攻只是就绪环指示器，不可点击。未做移动端触控摇杆/技能按键。
