# 模拟层（src/game/sim）使用说明

纯 TypeScript、无 DOM/Three 依赖、无墙钟时间、固定步长可复现的 5v5 MOBA 模拟层。

## 入口

```ts
import { MatchSimulation } from '../game/sim';

const sim = new MatchSimulation({
  playerHeroId: 'arthur',
  playerRole: 'top',
  playerArcana: 'guardian',
  difficulty: 'normal',
  seed: 42,
  autoLevel: true, // 默认 config.autoLevel ?? true
  autoAttack: true, // 玩家空闲自动普攻；默认 true；Bot 恒为 true
  autoBuy: false, // 玩家自动购买推荐装；默认 false；Bot 恒走自身 shop()
  // allies / enemies 可传 buildLineup 的 LineupSlot[5]；缺省自动 buildLineup
});

// 主循环
sim.step(dt); // 支持 1/60、1/30；内部按 ≤1/30 子步细分，dt 上限 0.25s
const events = sim.drainEvents(); // 取出并清空事件队列
const snap = sim.getSnapshot(); // 只读快照（深拷贝）
```

`MatchSimulation` 完整实现 `types.ts` 的 `MatchSimulationApi`；`state` 为实时可变状态（仅模拟层写入），
优先使用 `getSnapshot()` 供 UI 渲染。

导出（`src/game/sim/index.ts`）：`MatchSimulation`、`isEnemyFaction`、`NavGrid`、`executeSkill`、
`tickChannel`、`endChannel`、`ITEM_PASSIVE`、`hasItem`/`collectItemStats`/`sellValue` 等及全部相关类型。

## 常量与时间轴

| 项 | 值 |
| --- | --- |
| 初始阶段 | `phase='playing'`，`time=0`（无内置倒计时） |
| 首波兵线 / 间隔 | 10s / 30s；每路每方 3 近战 + 1 远程，每 3 波加 1 攻城车；每队存活小兵上限 45 |
| 野怪 | 20s 首次刷新；普通 65s / buff 90s / Boss 120s 重生；Boss 60s 首刷 |
| 首波主宰先锋 | 击杀后 +2s、+14s 各 3 只（三路各 1） |
| 突然死亡 | 1200s：双方水晶 `protected=false`，不直接判胜 |
| 回城 | 4s 引导，冷却 8s（完成/取消均进入冷却） |
| 复活 | `7 + level * 1.9` 秒 |
| 初始金币 | 500/人；被动金币 2.5/s（阵亡也累计）；团队经济 = 累计获得（含初始 2500） |

## 单位 / id / 生命周期

- 所有实体、投射物、区域效果、冲击波共用**全局递增** `nextId`（英雄 1–10、塔 11–28、水晶 29–30、怪 31–40…）。
- `state.heroes` 恒 10、`state.towers` 恒 18、`state.crystals` 恒 2、`state.monsters` 恒 10（含未刷新/死亡）。
- 小兵死亡立即从 `state.minions` 与 `getEntity` 移除；其余实体永久保留（`alive=false`）。
- `getTowers(team?)` 含已毁塔；`getMonsters()` 含全部营地；`getMinions(team?)` 只返回存活小兵。
- 怪物 `team='neutral'`（营地归属看 `campId` 前缀 `blue-`/`red-`）；`active` 表示已刷新在场，`active => alive`。
- `getEntity(id)` 可查所有英雄/塔/水晶/怪（存活或死亡），不返回已移除的小兵。

## 操作接口语义

- `commandMove(id, target)`：A* 寻路；相同目标不重算；到点/不可达时清空 `moveTarget/movePath`；目标不可走取最近可走点。
- `commandAttack(id, targetId)`：自动追到射程并循环普攻；目标死亡/无效/塔受保护时清空；会取消回城。
- `setMoveDirection(id, dir)`：直接转向移动（清空寻路）；`stop(id)` 清空移动/攻击指令并取消回城。
- `basicAttack(id, targetId?)`：立即尝试一次普攻（可带目标并设为追击目标）；返回是否成功出手。
  无目标时优先 `commandAttackTargetId`，否则 `findAutoTarget`（英雄 → 小兵 → 野怪 → 塔 → 水晶，仅射程内）。
- `castSkill(id, slot, aim, targetId?)`：`aim` 恒为世界坐标点；direction 型由 `hero.pos → aim` 推导方向；
  point 型超距自动截断；self 型忽略 aim；`targetId` 可空，给有效敌人时会吸附到目标位置。
  失败返回 `false` 并 emit `skillFail`（`cooldown/mana/dead/stun/silence/stacks/range/invalid/channel`）。
- `levelUpSkill`：需 `skillPoints>0` 且未满级；`setAutoLevel(true)` 立即花掉现有技能点。
- `buyItem`：任意位置、存活或阵亡均可，自动放第一个空位；金币不足/6 格满/无效 id 返回 false。
  `sellItem(heroId, slot)`：`slot` 为 0–5 的背包下标，返还 60%。
- `setAutoAttack(id, on)`：开关空闲自动普攻（默认开；手动普攻/右键追击不受影响）。
  空闲分支仅在 `hero.autoAttack && !hero.inFountain`、且没有移动/攻击/施法/引导/回城指令时触发；**不会自动追击**射程外目标。
- `setAutoBuy(id, on)`：开关自动购买推荐装（默认关）。每个 tick 在 `updateUnitTimers` 之后调用 `updateAutoBuy()`：对开启者用 `recommendedBuildState(hero.heroId, hero.items, hero.gold)` 取下一件，金币足够且有空位则 `buyItem`，每 tick 至多一件；金币不足、6 格满或已集齐时跳过；不会自动出售或替换。
- `startRecall`：存活、未硬控/沉默/引导/冲刺即可；受击、硬控、沉默、定身、移动/攻击/施法、`stop` 均会取消；
  完成传送到本方出生点 `getSpawnPoint(team, slot)`。
- `ping(heroId, pos, kind)`：额外公开方法，emit `ping` 事件（`attack|retreat|help|onMyWay`）并记录最新信号；`getLastPing(team?)` 返回 `{ heroId, team, pos, kind, time }` 的副本（无则 `null`，新对局清空），供 HUD/AI 使用。

## 战斗规则

- 防御：`armor/(armor+600)`、`magicResist/(magicResist+600)`；真实伤害无视防御。
  有效防御 = `def * max(0, 1 - armorPen/magicPen - shred)`（妲己被动 `magicShred` 每层 15%，最多 2 层）。
- 普攻可暴击（`critDamage` 为乘数，默认 1.5；无尽 +0.1）；技能不暴击。
- 吸血：物理伤害（普攻与技能）× `lifesteal`（泣血之刃 15%）；对建筑无效。
- 护盾在防御减伤之后吸收；`shieldPower` 放大施加的护盾；`healPower` 放大治疗。
- 持续回复（泉水 `fountainHealPct=7%/s`、自然 `hpRegen`、霸者重装脱战 `1% maxHp/s`）在 `updateUnitTimers` 中按 tick 加血，实际恢复量累计后每 `MATCH.regenFloatInterval`（1s）发出一次 `regen` 事件用于 `+N` 飘字；`regen` 不产生 `heal` 事件、不播放治疗音效、不计入 `healingDone`，满血/接近满血（累计 < 0.5）不发事件。
- 减伤：`damageTakenPct`（主宰 +10% 等）+ 廉颇施法/冲刺/引导 20% + 韩信 E 30%，
  加法叠加后封顶 90%；增伤：`damageDealtPct`（暴君 12%、主宰 10%、破军残血 20%）。
- 控制：`stun/knockup/charm/root/silence/taunt/slow`；坚韧（`tenacity`）缩短控制时长（上限 80%）。
  `charm` 会以 60% 移速强制走向施法者；`root` 可攻击/施法但不能移动；`silence` 只封技能；
  `untargetable` 不可被普攻/技能/弹道选中；`invulnerable` 免疫全部伤害与控制。
- 软分离：每 tick 对英雄/小兵/怪物做轻量推开（Boss 质量大），不会挤进障碍。
- 小兵 A* 路线：6 条分路预计算绕塔路线；行进/追击统一用缓存 A*（0.45s 重算 + 堵路侧移），不会卡塔。

## 防御塔 / 水晶

- 18 塔（3 路 × 外/内/高 × 2 方）+ 2 水晶；外塔初始可攻击，内塔→高地塔→水晶逐级保护。
- 任意一路高地塔（tier 3）被毁 → 该方水晶解除保护；20:00 突然死亡 → 双方水晶解除保护。
- 塔攻击优先级：*仇恨英雄*（3s 内攻击过塔范围内友方英雄的敌方英雄，需在塔射程内）→ 小兵 → 英雄。
- 塔为物理伤害；连续命中同一目标每次 +30%（封顶 +90%，3 层）；换目标/丢失目标重置。
- 水晶 6500 血、0 攻击；被毁立即 `crystalDestroyed` + `matchEnd`。
- 摧毁塔：击杀者 260 金 + 140 经验，其余 4 名队友各 80 金（队伍/英雄经济都计入）。

## 野区

| 营地 | 刷新 | 奖励 |
| --- | --- | --- |
| 蓝 Buff | 20s 首刷 / 90s | 击杀者 90 金 + 110 经验 + 蓝 Buff 70s：+20% CDR、每秒 +2% 最大法力 |
| 红 Buff | 20s 首刷 / 90s | 击杀者 90 金 + 110 经验 + 红 Buff 70s：+15% AD、普攻附带 3s 灼烧（每秒 20+5% AD 物理） |
| 山豪 / 赤甲 | 20s 首刷 / 65s | 击杀者 55 金 + 70 经验 |
| 暴君 | 60s 首刷 / 120s | 击杀者 320 金 + 220 经验，4 名队友各 120 金；全队 70s：+12% 伤害、+8% 移速 |
| 主宰 | 60s 首刷 / 120s | 同上金币经验；全队 70s：+10% 伤害、+10% 减伤；击杀方三路各 2 波主宰先锋（+2s/+14s） |

- 怪物在 3.2（Boss 5.0）内主动仇恨，被攻击立即仇恨；超出 leash（9 / 14）脱战回满并重置。
- Boss 每 7s 砸地：半径 5.5、0.75s 预警、1.35×AD 物理伤害 + 0.5s 击飞（命中范围内所有英雄/小兵）；
  HP < 30% 进入狂暴（伤害/攻速提升、砸地 CD 5.5s、砸地 ×1.2，`enraged=true`）。Boss 免疫硬控，只吃减速。
- 主宰先锋（`isSuper=true`）：使用 `MATCH.minion.super` 属性、金币/经验，`minionType='melee'`。

## 装备被动（`ITEM_PASSIVE`）

复活甲（40% 血复活，180s）、名刀（保留 1 血 + 1s 无敌，120s；与复活甲同持时优先名刀）、
闪电匕首（每第 3 次普攻连锁 ≤3 个敌人：80 + 30% AD 魔法）、回响（技能命中触发 3 半径回响：8% AP 魔法，内部 0.6s CD）、
博学者（总 AP ×1.25）、破军（目标 <50% 血 +20% 伤害）、霸者（脱战 3s 后每秒 +1% 最大生命）、
近卫荣耀（8 半径友军 +20 护甲/+20 魔抗）、泣血之刃（15% 物理吸血）、无尽（+10% 暴伤）等；
其余 14 件为纯属性。装备可重复购买、无唯一限制。

## 技能 / 被动

10 英雄 × 4 主动 = 40 个 `skills.ts` 处理器（按 `skillId` 分派），数值与描述均来自 `data/heroes.ts`。
英雄专属机制要点：

- **亚瑟**：Q 护盾+加速+强化普攻（额外伤害并沉默 1s）；W 旋风斩减速；E 跃斩范围击飞（残血 +30%）；
  R 圣光领域 5s（每秒伤害/减速/治疗友军）；被动每 2s 回 1.5% 最大生命（<40% 时 2.25%）。
- **后羿**：被动日蚀每层 +4% 攻速（最多 5 层，满层普攻追加 2 支 40% 伤害分裂箭）；Q 5s 内每次普攻 +2 箭；
  W 延迟 1s 落箭（中心 +30%）；E 贯穿箭（首个英雄眩晕 1.2s / 飞行 >12 为 2s）；R 火鸟范围伤害+击退+自身 3s 增益。
- **妲己**：被动技能命中减 15% 魔抗（2 层 3s）；Q 贯穿灵魂波；W 魅惑 1.5s；E 3 团狐火追踪（优先英雄）；
  R 引导 2s 共 5 次范围伤害。
- **韩信**：被动技能后强化普攻（+40+30% AD 物理、回 25 血）；Q 两段突进（首段击飞，3s 内可再放，第二段按新方向）；
  W 位移 + 下一次普攻额外伤害/减速；E 四连横扫（末击击飞、期间 30% 减伤）；R 跃击（残血 +25%，击杀英雄刷新 Q）。
- **蔡文姬**：被动受击治疗 6 半径内最低血量友军（30+5% 最大生命，6s CD）；Q 群体治疗+加速（<50% 额外 30%）；
  W 音波弹射最多 4 次（同一目标最多 2 次，眩晕 0.75s）；E 音律领域伤害/减速/治疗；R 群疗+护盾+自身 30% 减伤。
- **廉颇**：被动施法/冲刺/引导期间 20% 减伤；受击叠战意（每层 +3% 护甲/魔抗，5 层 5s）；Q 冲撞击飞；
  W 范围伤害减速+护盾；E 跃击落点击飞 + 3s 熔岩区域；R 三段锤地（第三段范围更大、击飞 1s、期间免控）。
- **李白**：被动普攻/技能命中叠剑气（最多 4 层，满层 +10% 移速）；Q 两段（首段眩晕，3s 内回起点）；
  W 剑阵（不可选中 0.6s，剑阵 2s 每秒伤害）；E 回血+20% 攻速+2 层剑气；R 需 4 层、5 次斩击、不可选中、清空剑气。
- **貂蝉**：被动技能命中叠花印（最多 4 层，4 层爆炸 100+40% AP 真伤并回复 60+20% AP 生命，花印 6s）；
  Q 花球（5 距离绽放）；W 两段位移（3s 内回起点）；E 花海 4s（伤害/减速，站在其中获得 15% CDR + 10% 移速）；
  R 范围伤害 + 引爆全部花印（每层 40/60/80+15% AP 真伤）+ 4s 内冷却加快 30%。
- **孙悟空**：被动技能后强化普攻（+60+50% AD、回复 30+5% 最大生命）；Q 护盾+加速；W 冲锋；
  E 横扫击飞；R 跃击范围击飞 + 3s 攻速/移速增益。
- **鲁班七号**：被动第 5 次普攻（前 4 次叠层）变为扫射（80+70% AD+4% 目标最大生命，对野怪百分比部分封顶 300）；
  Q 手雷（中心 +25%）；W 贯穿火箭（命中英雄减 1s CD、回 30 蓝）；E 锥形扫射 2s（自身减速 30%，可移动）；
  R 空中支援 4s 区域轰炸。

## 事件

`drainEvents()` 按发生顺序返回 `SimEvent[]` 并清空。覆盖 `types.ts` 的全部事件类型
（damage/heal/regen/shield/status/basicAttack/skillCast/skillFail/projectileSpawn/projectileHit/aoe/dash/death/respawn/
towerShot/towerDestroyed/crystalDestroyed/kill/assist/levelUp/itemBought/itemSold/gold/xp/recallStart/recallCancel/
recallComplete/buff/announcement/matchEnd/sfx/ping/minionSpawn/monsterSpawn/monsterKilled/surrender）。

- `damage.rawAmount` 为防御/增减伤之前的数值（含暴击倍率）；`amount` 为实际 HP 损失；`absorbed` 为护盾吸收。
- `regen.amount` 为本聚合窗口实际恢复的 HP（`pos` 为英雄当前位置）；它只驱动飘字，不改变 `heal` 事件的既有消费方（SFX 音效、`healingDone`、复活甲等）。
- `gold.amount` 正为获得、负为消费（购买），`total` 为变化后的 `hero.gold`；`xp.amount` 为本次获得经验。
- `teamBuffs` 为剩余秒数；`bosses` 给出存活/重生倒计时/下次刷新时间。
- 怪物普攻的 `basicAttack.team` 取「目标的对立方」以便渲染通用处理；怪物技能使用 `aoe`/`damage` 事件。

## 调试辅助

- `debugAdvance(seconds)`：按 1/30 固定步长推进。
- `debugWin(team)`：直接摧毁对方水晶并结束对局。
- `debugDamage(unitId, amount)`：真实伤害；**遵守**塔/水晶保护与无敌（无视护盾/防御，不触发技能命中效果）。
- `debugKill(unitId)`：强制击杀（无视保护/护盾/名刀/复活甲）。
- `debugSetTime(seconds)`：跳时钟并对齐波次时间表（跳过的波次不补刷；到期未刷的野怪下一 tick 刷新）。
- `debugSetLevel(heroId, level, heal=true)`、`debugAddGold`、`debugResetCooldowns(heroId?)`、
  `debugSpawnMonster(campId)`、`debugSpawnMinion(lane, team, type?)`。

## 已知取舍 / 与描述的细微差异

1. 4 个技能开局均为 rank 1（R 无解锁等级），升级用技能点强化；autoLevel 默认开启。
2. 攻速模型：铭文/装备的 `attackSpeed` 视为「次/秒」直接加到基础攻速；技能百分比攻速对总值乘算；上限 2.5。
   移速：先加算平值（装备/铭文/Buff）再乘算百分比（加速/减速），下限 0.8。
3. 鲁班扫射是「第 5 次普攻」（前 4 次叠层），对建筑不叠层/不扫射。
4. 后羿的日蚀层数与分裂箭/Q 追加箭只对非建筑目标生效，追加箭全部打主目标。
5. 貂蝉 R 直伤先结算（会 +1 花印，可能触发 4 层爆炸），再引爆剩余花印；花印持续 6s（数据未写）。
   E 的自身增益需在花海范围内（离圈 0.25s 后消失）。
6. 李白 W 剑阵在 1s、2s 各结算一次；R 期间命中不叠剑气；Q 回程位移无伤害/无叠层。
7. 韩信 W 的强化与被动强化可同时作用于下一次普攻（W buff 3s）；Q 二段按新 aim 方向突进、不击飞。
8. 廉颇「战意」对每个伤害实例（含被护盾吸收）叠 1 层；R 引导期间免疫包括减速在内的所有控制。
9. Boss 狂暴（<30% 血）、首次砸地延迟 3.5s、砸地命中范围内所有英雄/小兵为补充行为。
10. 塔/小兵不攻击中立野怪；技能不伤害建筑；英雄普攻建筑不暴击/不吸血/不触发法球。
11. 非英雄击杀英雄：不增加队伍击杀数、无击杀金币；仍给 10s 内伤害过受害者的英雄助攻；
    一血仅标记/播报无额外金币；连杀仅记录 `event.streak`，无赏金。
12. 主宰先锋在击杀后 +2s / +14s 生成；`MinionType` 无 'super'，超级兵用 `isSuper=true` + `minionType='melee'` + super 数值。
13. 召唤师技能未实现；仅有回城。
14. 多杀（v1.3）：同一英雄在 10s 滚动窗口内连续击杀 2–5 名敌方英雄时，`kill` 事件带 `multiKill`，公告 kind=`multiKill`（双杀/三杀/四杀/五杀）；英雄阵亡时清空自己的多杀链。连杀在 3–8 杀阈值带 `streakTitle`（大杀特杀/主宰比赛/无人能挡/横扫千军/天下无双/超神），公告 kind=`streak`；`firstBlood` 优先于多杀/连杀公告。均不改变金币、经验、助攻或赏金。
15. 战术信号（v1.3）：`ping()` 仅记录并广播信号，不产生移动/攻击指令；AI 在 `BotController.think()` 中对最近 4s 的队友信号做限时响应（低血/回城/引导/紧急守家优先，不冲敌方泉水）；无信号时行为与确定性不变。
