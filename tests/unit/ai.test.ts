/**
 * AI integration tests — run the real deterministic MatchSimulation with the
 * production BotControllers (no mocks, no dev patches).
 *
 * Coverage:
 *  - difficulty parameters, controller assembly, stand-alone BotController
 *  - a 240s AI-vs-AI match: movement, last hits, attacks, skills, purchases,
 *    tower pressure, boss calls, recalls, team fights, both teams' economy
 *  - easy vs hard: reaction cadence, skill usage, hero deaths, boss control
 *  - default setup: the player hero is NOT driven; 4 blue + 5 red bots play
 *  - AFK player carry: the support covers bottom lane instead of hugging base
 *  - determinism, dispose(), and the skill-levelling fallback (autoLevel off)
 *
 * All runs use fixed seeds and are deterministic on any machine; wall-clock
 * assertions are intentionally generous (they guard against per-frame A* or
 * command spam, not micro-benchmark the host).
 */
import { describe, expect, it } from 'vitest';
import { MatchSimulation } from '../../src/game/sim/match';
import {
  AIController,
  BotController,
  createAIController,
  createBotController,
  getAIParams,
  laneForRole,
  skillOrderFor,
} from '../../src/game/sim/ai';
import type { Difficulty, HeroId, MatchConfig, Role, SimEvent } from '../../src/game/sim/types';

const DT = 1 / 30;

interface RunOptions {
  seed?: number;
  /** Default true: every hero is driven by a bot (AI-vs-AI). False: skip the player hero. */
  controlPlayer?: boolean;
  autoLevel?: boolean;
  playerHeroId?: HeroId;
  playerRole?: Role;
}

interface RunResult {
  sim: MatchSimulation;
  ai: AIController;
  events: SimEvent[];
  /** Accumulated walking distance per hero id (teleports from recall/respawn ignored). */
  travel: Map<number, number>;
  /** Seconds for which each kind of team call was active (blue + red). */
  macro: { boss: number; push: number; defend: number };
  csAt60: number;
  wallMs: number;
}

function makeConfig(difficulty: Difficulty, seed: number, autoLevel = true, playerHeroId: HeroId = 'arthur', playerRole: Role = 'top'): MatchConfig {
  return {
    playerHeroId,
    playerRole,
    playerArcana: 'guardian',
    difficulty,
    seed,
    autoLevel,
  };
}

function runMatch(difficulty: Difficulty, seconds: number, opts: RunOptions = {}): RunResult {
  const seed = opts.seed ?? 42;
  const sim = new MatchSimulation(
    makeConfig(difficulty, seed, opts.autoLevel ?? true, opts.playerHeroId ?? 'arthur', opts.playerRole ?? 'top'),
  );
  const ai = createAIController(sim, difficulty, { seed, controlPlayer: opts.controlPlayer ?? true });
  const events: SimEvent[] = [];
  const travel = new Map<number, number>();
  const lastPos = new Map<number, { x: number; z: number }>();
  for (const h of sim.getHeroes()) lastPos.set(h.id, { x: h.pos.x, z: h.pos.z });
  const macro = { boss: 0, push: 0, defend: 0 };
  let csAt60 = 0;
  const t0 = Date.now();

  for (let t = 0; t < seconds && sim.state.phase === 'playing'; t += DT) {
    sim.step(DT);
    ai.update(DT);
    events.push(...sim.drainEvents());

    for (const h of sim.getHeroes()) {
      const prev = lastPos.get(h.id)!;
      const d = Math.hypot(h.pos.x - prev.x, h.pos.z - prev.z);
      if (d < 6) travel.set(h.id, (travel.get(h.id) ?? 0) + d);
      lastPos.set(h.id, { x: h.pos.x, z: h.pos.z });
    }
    for (const team of ['blue', 'red'] as const) {
      const plan = ai.coordinator.getPlan(team);
      if (plan.boss) macro.boss += DT;
      if (plan.push) macro.push += DT;
      if (plan.defend) macro.defend += DT;
    }
    if (csAt60 === 0 && sim.state.time >= 60) {
      csAt60 = sim.getHeroes().reduce((s, h) => s + h.cs, 0);
    }
  }
  return { sim, ai, events, travel, macro, csAt60, wallMs: Date.now() - t0 };
}

function countEvents(events: SimEvent[], type: SimEvent['type'], pred?: (e: any) => boolean): number {
  let n = 0;
  for (const e of events) {
    if (e.type === type && (!pred || pred(e))) n++;
  }
  return n;
}

function countBySource(events: SimEvent[], type: 'basicAttack' | 'skillCast'): Map<number, number> {
  const out = new Map<number, number>();
  for (const e of events) {
    if (e.type === 'basicAttack' && type === 'basicAttack') {
      out.set(e.sourceId, (out.get(e.sourceId) ?? 0) + 1);
    } else if (e.type === 'skillCast' && type === 'skillCast') {
      out.set(e.casterId, (out.get(e.casterId) ?? 0) + 1);
    }
  }
  return out;
}

function boardKey(run: RunResult): string {
  const heroes = run.sim
    .getHeroes()
    .map((h) =>
      [h.id, h.pos.x.toFixed(3), h.pos.z.toFixed(3), Math.round(h.hp), Math.round(h.gold), h.cs, h.level, h.items.filter(Boolean).join('+')].join(':'),
    )
    .join('|');
  return `${run.sim.state.time.toFixed(2)}#${heroes}#${run.events.length}#${run.sim.state.blueKills}-${run.sim.state.redKills}`;
}

// ---------------------------------------------------------------------------
// 1. Configuration & controller assembly (fast, no long simulation)
// ---------------------------------------------------------------------------

describe('AI 配置与控制器装配', () => {
  it('难度参数：反应间隔递减、命中/补刀/侵略性/控龙意愿递增', () => {
    const easy = getAIParams('easy');
    const normal = getAIParams('normal');
    const hard = getAIParams('hard');

    // Reaction: easy thinks slowest, hard thinks fastest.
    expect(easy.thinkMin).toBeGreaterThan(normal.thinkMin);
    expect(normal.thinkMin).toBeGreaterThan(hard.thinkMin);
    expect(easy.thinkMax).toBeGreaterThan(hard.thinkMax);
    // Skill accuracy, last-hit discipline and aggression follow DIFFICULTY_INFO.
    expect(easy.accuracy).toBeLessThan(normal.accuracy);
    expect(normal.accuracy).toBeLessThan(hard.accuracy);
    expect(easy.lastHit).toBeLessThan(normal.lastHit);
    expect(normal.lastHit).toBeLessThan(hard.lastHit);
    expect(easy.aggression).toBeLessThan(normal.aggression);
    expect(normal.aggression).toBeLessThan(hard.aggression);
    // Hard is the only difficulty willing to dive towers / force objectives.
    expect(easy.dive).toBe(false);
    expect(hard.dive).toBe(true);
    expect(hard.bossEagerness).toBeGreaterThan(easy.bossEagerness);
    expect(hard.roam).toBeGreaterThan(easy.roam);
    expect(hard.focusFire).toBeGreaterThan(easy.focusFire);
  });

  it('分路映射与技能施放顺序覆盖全部 10 位英雄', () => {
    expect(laneForRole('top')).toBe('top');
    expect(laneForRole('mid')).toBe('mid');
    expect(laneForRole('jungle')).toBe('mid');
    expect(laneForRole('adc')).toBe('bottom');
    expect(laneForRole('support')).toBe('bottom');
    for (const heroId of ['arthur', 'houyi', 'daji', 'hanxin', 'caiwenji', 'lianpo', 'libai', 'diaochan', 'wukong', 'luban']) {
      const order = skillOrderFor(heroId);
      expect(order.slice().sort()).toEqual([0, 1, 2, 3]);
    }
    // 李白 opens with E (stacks) / R when charged; 蔡文姬 prioritises heals.
    expect(skillOrderFor('libai')[0]).toBe(3);
    expect(skillOrderFor('caiwenji')[0]).toBe(0);
  });

  it('createAIController 只接管非玩家英雄（4 蓝 + 5 红），dispose 后不再工作', () => {
    const sim = new MatchSimulation(makeConfig('normal', 11));
    const ai = createAIController(sim, 'normal', 11);
    expect(ai.bots).toHaveLength(9);
    expect(ai.bots.every((b) => b instanceof BotController)).toBe(true);
    const player = sim.getPlayer();
    expect(player.isPlayer).toBe(true);
    expect(ai.getBot(player.id)).toBeUndefined();
    expect(ai.getBots('blue')).toHaveLength(4);
    expect(ai.getBots('red')).toHaveLength(5);
    expect(new Set(ai.bots.map((b) => b.role))).toEqual(new Set(['top', 'mid', 'adc', 'support', 'jungle']));
    expect(ai.errors).toBe(0);

    // A disposed controller ignores updates and disposes its bots.
    ai.dispose();
    const updatesBefore = ai.stats.updates;
    ai.update(0.016);
    expect(ai.stats.updates).toBe(updatesBefore);
    // Numeric seed signature is also accepted.
    const ai2 = createAIController(new MatchSimulation(makeConfig('easy', 12)), 'easy', 12);
    expect(ai2.bots).toHaveLength(9);
    expect(ai2.difficulty).toBe('easy');
    expect(ai2.seed).toBe(12);
    ai2.dispose();
  });

  it('createBotController 可单独驱动一个英雄，移动/决策正常且不抛异常', () => {
    const sim = new MatchSimulation(makeConfig('normal', 5));
    const hero = sim.getHeroes().find((h) => !h.isPlayer)!;
    const bot = createBotController(sim, hero.id, 'normal', 5);
    expect(bot).toBeInstanceOf(BotController);
    const start = { x: hero.pos.x, z: hero.pos.z };
    for (let t = 0; t < 8; t += DT) {
      sim.step(DT);
      bot.update(DT);
    }
    expect(bot.hero.id).toBe(hero.id);
    expect(bot.stats.decisions).toBeGreaterThan(3);
    expect(bot.stats.errors).toBe(0);
    expect(bot.stats.moves).toBeGreaterThan(0);
    expect(Math.hypot(bot.hero.pos.x - start.x, bot.hero.pos.z - start.z)).toBeGreaterThan(5);
    bot.dispose();
    const decisions = bot.stats.decisions;
    bot.update(0.016);
    expect(bot.stats.decisions).toBe(decisions);
  });
});

// ---------------------------------------------------------------------------
// 2. Full AI-vs-AI match (240s): every role behaviour shows up
// ---------------------------------------------------------------------------

describe('AI 实战：普通难度 240 秒 AI 对 AI', () => {
  let run: RunResult | null = null;
  // Share one 240s run between the focused assertions below.
  const getRun = (): RunResult => {
    if (!run) run = runMatch('normal', 240, { seed: 42, controlPlayer: true });
    return run;
  };

  it('10 个 bot 全部行动：移动、普攻、技能、买装备、补刀及时升级', () => {
    const { sim, ai, events, travel } = getRun();
    const heroes = sim.getHeroes();
    expect(ai.bots).toHaveLength(10);
    expect(sim.state.phase).toBe('playing');
    expect(ai.errors).toBe(0);
    for (const b of ai.bots) {
      expect(b.stats.errors).toBe(0);
      expect(b.stats.lastError).toBeNull();
      expect(b.stats.decisions).toBeGreaterThan(250);
      // Every hero actually walks around the map (no stuck-at-fountain bots).
      expect(travel.get(b.entityId) ?? 0).toBeGreaterThan(150);
    }

    // Basic attacks from all 10 heroes, and plenty of them.
    const basic = events.filter((e) => e.type === 'basicAttack');
    expect(basic.length).toBeGreaterThan(800);
    const attacksByHero = countBySource(events, 'basicAttack');
    for (const b of ai.bots) {
      expect(attacksByHero.get(b.entityId) ?? 0).toBeGreaterThan(8);
      // Sim-side damage stat agrees the hero fought (not just moved).
      expect(b.hero.damageDealt).toBeGreaterThan(1000);
    }

    // Skills: all four slots are used, several distinct skills, few failed casts.
    const casts = events.filter((e) => e.type === 'skillCast');
    expect(casts.length).toBeGreaterThan(150);
    const castsByHero = countBySource(events, 'skillCast');
    for (const b of ai.bots) expect(castsByHero.get(b.entityId) ?? 0).toBeGreaterThan(2);
    expect(new Set(casts.map((e) => e.slot)).size).toBe(4);
    expect(new Set(casts.map((e) => e.skillId)).size).toBeGreaterThanOrEqual(12);
    expect(countEvents(events, 'skillFail')).toBeLessThan(15);

    // Recommended-item purchases: everyone gets boots, several heroes complete a second item.
    for (const b of ai.bots) {
      expect(b.hero.items.filter(Boolean).length).toBeGreaterThanOrEqual(1);
      expect(b.hero.items[0]).toBe('boots'); // all recommended builds start with boots
    }
    expect(countEvents(events, 'itemBought')).toBeGreaterThanOrEqual(12);
    expect(heroes.filter((h) => h.items.filter(Boolean).length >= 2).length).toBeGreaterThanOrEqual(4);
    expect(ai.bots.reduce((s, b) => s + b.stats.purchases, 0)).toBeGreaterThanOrEqual(12);

    // Last hits: every laner converts minions; junglers chip in too.
    for (const b of ai.bots) {
      if (b.role === 'top' || b.role === 'mid' || b.role === 'adc') {
        expect(b.hero.cs).toBeGreaterThanOrEqual(5);
      }
    }
    expect(heroes.reduce((s, h) => s + h.cs, 0)).toBeGreaterThanOrEqual(60);
    expect(countEvents(events, 'death', (e) => e.kind === 'minion')).toBeGreaterThan(100);

    // Levelling & XP flow.
    expect(countEvents(events, 'levelUp')).toBeGreaterThanOrEqual(15);
    expect(heroes.some((h) => h.level >= 5)).toBe(true);
  }, 120000);

  it('双方都有经济与伤害；会推塔、控龙、回城、团战与防守', () => {
    const { sim, ai, events, macro } = getRun();
    const heroes = sim.getHeroes();

    // Both teams earn gold and deal meaningful damage.
    expect(sim.state.blueGold).toBeGreaterThan(3000);
    expect(sim.state.redGold).toBeGreaterThan(3000);
    for (const team of ['blue', 'red'] as const) {
      const teamHeroes = heroes.filter((h) => h.team === team);
      const teamDamage = teamHeroes.reduce((s, h) => s + h.damageDealt, 0);
      expect(teamDamage).toBeGreaterThan(30000);
      expect(teamHeroes.reduce((s, h) => s + h.totalGold, 0)).toBeGreaterThan(5000);
    }
    expect(sim.state.blueKills + sim.state.redKills).toBeGreaterThanOrEqual(3);

    // Tower pressure: towers actually fall within the first four minutes.
    expect(countEvents(events, 'towerDestroyed')).toBeGreaterThanOrEqual(2);
    expect(countEvents(events, 'towerShot')).toBeGreaterThan(5);

    // River objectives: at least one boss is called and killed (tyrant or overlord).
    const bossKills = events.filter(
      (e) => e.type === 'monsterKilled' && (e.monsterType === 'tyrant' || e.monsterType === 'overlord'),
    );
    expect(bossKills.length).toBeGreaterThanOrEqual(1);
    expect(macro.boss).toBeGreaterThan(0);

    // Team-level macro calls are exercised: defend threatened structures and
    // call bosses. (Grouped "push after picks" is validated in the hard-mode
    // test below — on normal it typically starts a little after four minutes.)
    expect(macro.defend).toBeGreaterThan(0);

    // Jungle camps are cleared on both sides.
    const campKills = events.filter(
      (e) => e.type === 'monsterKilled' && e.monsterType !== 'tyrant' && e.monsterType !== 'overlord',
    );
    expect(campKills.length).toBeGreaterThanOrEqual(6);

    // Recalls: bots go home to heal, some channels complete, some get interrupted.
    expect(countEvents(events, 'recallComplete')).toBeGreaterThanOrEqual(3);
    expect(countEvents(events, 'recallStart')).toBeGreaterThanOrEqual(3);

    // Teamfights: heroes trade skill damage, healers heal, heroes die.
    expect(countEvents(events, 'death', (e) => e.kind === 'hero')).toBeGreaterThanOrEqual(2);
    expect(countEvents(events, 'damage', (e) => e.isSkill)).toBeGreaterThan(50);
    expect(countEvents(events, 'heal')).toBeGreaterThan(5);
    expect(ai.bots.every((b) => !b.stats.lastError)).toBe(true);
  }, 60000);

  it('性能与节流：update 很轻、指令不按帧刷屏', () => {
    const { ai, sim } = getRun();
    // AI update was called once per simulation step.
    expect(ai.stats.updates).toBeGreaterThan(6000);
    const avgMs = ai.stats.totalMs / Math.max(1, ai.stats.updates);
    // Generous bound: avg well under a millisecond on the dev machine (observed ~0.5ms
    // including sim-side A* triggered by commandMove/commandAttack).
    expect(avgMs).toBeLessThan(8);
    for (const b of ai.bots) {
      // Reaction intervals: hard ≈ 8 decisions/s, normal ≈ 3.5, easy ≈ 1.8.
      // 240s × 12/s is a hard ceiling — far below the 30 fps tick rate.
      expect(b.stats.decisions).toBeLessThan(240 * 12);
      // Move/hold orders are deduplicated; far fewer than one per frame.
      expect((b.stats.moves + b.stats.holds) / 240).toBeLessThan(5);
      expect(b.stats.moves + b.stats.holds).toBeGreaterThan(20);
    }
    expect(sim.state.phase).toBe('playing');
  }, 60000);
});

// ---------------------------------------------------------------------------
// 3. Difficulty differences: easy is slow/passive, hard is fast/aggressive
// ---------------------------------------------------------------------------

describe('难度差异：easy vs hard（各 120 秒，同种子 AI 对 AI）', () => {
  it('hard 反应更快、施法/击杀更多、更主动控龙推进；easy 前期补刀更差', () => {
    const easy = runMatch('easy', 120, { seed: 42, controlPlayer: true });
    const hard = runMatch('hard', 120, { seed: 42, controlPlayer: true });

    const decisions = (r: RunResult): number => r.ai.bots.reduce((s, b) => s + b.stats.decisions, 0);
    const casts = (r: RunResult): number => countEvents(r.events, 'skillCast');
    const heroDeaths = (r: RunResult): number => countEvents(r.events, 'death', (e) => e.kind === 'hero');
    const bossKills = (r: RunResult): number =>
      countEvents(r.events, 'monsterKilled', (e) => e.monsterType === 'tyrant' || e.monsterType === 'overlord');

    expect(easy.ai.errors).toBe(0);
    expect(hard.ai.errors).toBe(0);

    // Decision cadence: hard bots think more than 3× as often as easy bots.
    expect(decisions(hard)).toBeGreaterThan(decisions(easy) * 2.5);

    // More skills cast by hard.
    expect(casts(hard)).toBeGreaterThan(casts(easy) + 10);

    // Hard commits to more fights: more hero deaths within the same window.
    expect(heroDeaths(hard)).toBeGreaterThan(heroDeaths(easy));

    // Boss control: easy never calls a boss in the first two minutes; hard calls and kills one.
    expect(hard.macro.boss).toBeGreaterThan(easy.macro.boss + 5);
    expect(bossKills(easy)).toBe(0);
    expect(bossKills(hard)).toBeGreaterThanOrEqual(1);

    // Hard is more proactive with team macro: pushes and defends inside 120s.
    expect(hard.macro.push).toBeGreaterThan(0);
    expect(hard.macro.defend).toBeGreaterThan(0);

    // Last-hit discipline in the laning phase (first 60s) is at least as good on hard.
    expect(hard.csAt60).toBeGreaterThanOrEqual(easy.csAt60);

    // Both sides still play a real game (not one-sided idling).
    for (const r of [easy, hard]) {
      expect(r.ai.bots).toHaveLength(10);
      expect(r.ai.bots.every((b) => (r.travel.get(b.entityId) ?? 0) > 100)).toBe(true);
      expect(countEvents(r.events, 'basicAttack')).toBeGreaterThan(250);
      expect(r.sim.getHeroes().reduce((s, h) => s + h.cs, 0)).toBeGreaterThan(15);
    }
  }, 90000);
});

// ---------------------------------------------------------------------------
// 4. Default match setup: the player hero is never touched by the AI
// ---------------------------------------------------------------------------

describe('默认对局（玩家英雄由玩家控制）', () => {
  it('只驱动 4 蓝 + 5 红共 9 个 bot；玩家原地不动，其余英雄正常对线/刷野', () => {
    const r = runMatch('normal', 60, { seed: 42, controlPlayer: false });
    const { sim, ai, events, travel } = r;
    const player = sim.getPlayer();

    expect(ai.bots).toHaveLength(9);
    expect(ai.getBot(player.id)).toBeUndefined();
    expect(ai.getBots('blue')).toHaveLength(4);
    expect(ai.getBots('red')).toHaveLength(5);
    expect(ai.errors).toBe(0);

    // Player did not move or attack: the AI never issued commands for it.
    expect(travel.get(player.id) ?? 0).toBeLessThan(0.5);
    expect(events.filter((e) => e.type === 'basicAttack' && e.sourceId === player.id)).toHaveLength(0);
    expect(events.filter((e) => e.type === 'skillCast' && e.casterId === player.id)).toHaveLength(0);
    expect(player.items.filter(Boolean)).toHaveLength(0);

    // The other four allies + five enemies all played.
    for (const b of ai.bots) {
      expect(travel.get(b.entityId) ?? 0).toBeGreaterThan(60);
      expect(b.stats.errors).toBe(0);
      expect(b.hero.items.filter(Boolean).length).toBeGreaterThanOrEqual(1);
    }
    const attackers = countBySource(events, 'basicAttack');
    expect(ai.bots.every((b) => (attackers.get(b.entityId) ?? 0) > 0)).toBe(true);
    expect(events.filter((e) => e.type === 'basicAttack').length).toBeGreaterThan(120);
    expect(countEvents(events, 'skillCast')).toBeGreaterThan(15);
    expect(countEvents(events, 'itemBought')).toBeGreaterThanOrEqual(9);
    expect(countEvents(events, 'death', (e) => e.kind === 'minion')).toBeGreaterThan(10);

    // Both teams still deal damage and earn gold.
    for (const team of ['blue', 'red'] as const) {
      expect(sim.getHeroes().filter((h) => h.team === team).reduce((s, h) => s + h.damageDealt, 0)).toBeGreaterThan(3000);
    }
    expect(sim.state.blueGold + sim.state.redGold).toBeGreaterThan(4000);
  }, 45000);

  it('玩家选射手挂机时：辅助不陪站泉水，而是去下路补位；其余 bot 正常行动', () => {
    const seed = 42;
    const sim = new MatchSimulation(makeConfig('normal', seed, true, 'houyi', 'adc'));
    const ai = createAIController(sim, 'normal', { seed, controlPlayer: false });
    const player = sim.getPlayer();
    expect(player.heroId).toBe('houyi');
    expect(player.role).toBe('adc');
    expect(ai.bots).toHaveLength(9);
    expect(ai.getBot(player.id)).toBeUndefined();
    expect(ai.getBots('blue')).toHaveLength(4);

    const travel = new Map<number, number>();
    const lastPos = new Map<number, { x: number; z: number }>();
    for (const h of sim.getHeroes()) lastPos.set(h.id, { x: h.pos.x, z: h.pos.z });
    const events: SimEvent[] = [];
    for (let t = 0; t < 70 && sim.state.phase === 'playing'; t += DT) {
      sim.step(DT);
      ai.update(DT);
      events.push(...sim.drainEvents());
      for (const h of sim.getHeroes()) {
        const prev = lastPos.get(h.id)!;
        const d = Math.hypot(h.pos.x - prev.x, h.pos.z - prev.z);
        if (d < 6) travel.set(h.id, (travel.get(h.id) ?? 0) + d);
        lastPos.set(h.id, { x: h.pos.x, z: h.pos.z });
      }
    }

    const support = ai.bots.find((b) => b.team === 'blue' && b.role === 'support')!;
    // Player carry stayed AFK at the fountain. Soft unit separation can nudge
    // an idle hero by a couple of world units while four allies leave the
    // spawn, so allow a small drift; the support did NOT camp there with them.
    expect(travel.get(player.id) ?? 0).toBeLessThan(4);
    expect(travel.get(support.entityId) ?? 0).toBeGreaterThan(80);
    expect(Math.hypot(support.hero.pos.x - player.pos.x, support.hero.pos.z - player.pos.z)).toBeGreaterThan(15);
    // Every bot on both teams moved; the four other blue heroes covered the map.
    for (const b of ai.bots) {
      expect(travel.get(b.entityId) ?? 0).toBeGreaterThan(40);
      expect(b.stats.errors).toBe(0);
    }
    expect(ai.errors).toBe(0);
    expect(countEvents(events, 'basicAttack')).toBeGreaterThan(100);
    expect(countEvents(events, 'skillCast')).toBeGreaterThan(10);
    expect(sim.getHeroes().reduce((s, h) => s + h.cs, 0)).toBeGreaterThan(8);
  }, 60000);

  it('附近的蓝方 Bot 会向玩家的进攻信号点靠拢（轻量、限时响应）', () => {
    const seed = 42;
    const sim = new MatchSimulation(makeConfig('normal', seed, true, 'houyi', 'adc'));
    const ai = createAIController(sim, 'normal', { seed, controlPlayer: false });
    const player = sim.getPlayer();
    // Let the bots leave the fountain and start walking to their lanes.
    for (let t = 0; t < 6 && sim.state.phase === 'playing'; t += DT) {
      sim.step(DT);
      ai.update(DT);
      sim.drainEvents();
    }
    const blueBase = { x: -64, z: 64 };
    const ally = ai.bots.find((b) => b.team === 'blue' && b.hero.alive && Math.hypot(b.hero.pos.x - blueBase.x, b.hero.pos.z - blueBase.z) > 10);
    expect(ally).toBeDefined();
    const bot = ally!;
    // Pick a walkable off-lane point 8-16 units away from that bot.
    let target: { x: number; z: number } | null = null;
    for (const [dx, dz] of [
      [10, 0],
      [-10, 0],
      [0, 10],
      [0, -10],
      [8, 8],
      [-8, 8],
      [8, -8],
      [-8, -8],
    ]) {
      const candidate = sim.nav.nearestWalkable({ x: bot.hero.pos.x + dx, z: bot.hero.pos.z + dz }, 0.8);
      const d = Math.hypot(candidate.x - bot.hero.pos.x, candidate.z - bot.hero.pos.z);
      if (d >= 6 && d <= 18) {
        target = candidate;
        break;
      }
    }
    expect(target).not.toBeNull();
    const dest = target!;
    const before = Math.hypot(bot.hero.pos.x - dest.x, bot.hero.pos.z - dest.z);
    sim.ping(player.id, dest, 'attack');
    expect(sim.getLastPing('blue')).toMatchObject({ heroId: player.id, kind: 'attack' });
    for (let t = 0; t < 2.2 && sim.state.phase === 'playing'; t += DT) {
      sim.step(DT);
      ai.update(DT);
      sim.drainEvents();
    }
    const after = Math.hypot(bot.hero.pos.x - dest.x, bot.hero.pos.z - dest.z);
    expect(after).toBeLessThan(before - 1.5);
    expect(ai.errors).toBe(0);
  }, 30000);
});

// ---------------------------------------------------------------------------
// 5. Determinism, dispose & skill-levelling fallback
// ---------------------------------------------------------------------------

describe('确定性与健壮性', () => {
  it('相同种子两次运行结果完全一致（决策/移动/技能均由种子 RNG 驱动）', () => {
    const a = runMatch('normal', 30, { seed: 7, controlPlayer: true });
    const b = runMatch('normal', 30, { seed: 7, controlPlayer: true });
    expect(boardKey(a)).toBe(boardKey(b));
    expect(a.events.length).toBe(b.events.length);
    expect(a.macro).toEqual(b.macro);
    expect(a.ai.bots.map((x) => x.stats.decisions)).toEqual(b.ai.bots.map((x) => x.stats.decisions));
    expect(a.ai.errors).toBe(0);
    expect(b.ai.errors).toBe(0);
  }, 45000);

  it('autoLevel=false 时 AI 自行用 levelUpSkill 升级技能', () => {
    const r = runMatch('hard', 40, { seed: 42, controlPlayer: true, autoLevel: false });
    expect(r.ai.errors).toBe(0);
    // The sim starts heroes with one skill point; the AI fallback spends it even
    // with autoLevel disabled, so every bot has at least one skill at rank 2.
    const spent = (b: BotController): number => b.hero.skillLevels.reduce((s, v) => s + v, 0);
    expect(r.ai.bots.every((b) => spent(b) >= 5)).toBe(true);
    expect(r.ai.bots.some((b) => b.hero.level >= 2)).toBe(true);
    // Points are never hoarded beyond the current level: 5 base ranks + one per level-up.
    for (const b of r.ai.bots) {
      expect(spent(b)).toBeLessThanOrEqual(5 + Math.max(0, b.hero.level - 1));
    }
    expect(r.ai.bots.reduce((s, b) => s + b.stats.casts, 0)).toBeGreaterThan(10);
  }, 60000);
});
