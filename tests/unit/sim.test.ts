import { describe, expect, it } from 'vitest';
import { MatchSimulation } from '../../src/game/sim';
import { NavGrid } from '../../src/game/sim/nav';
import { HEROES, HERO_IDS } from '../../src/game/data/heroes';
import { ITEMS } from '../../src/game/data/items';
import { MATCH } from '../../src/game/data/constants';
import { getLaneWaypoints, getSpawnPoint } from '../../src/game/data/map';
import type { Hero, Minion, Monster, SimEvent, Team, Vec2 } from '../../src/game/sim/types';

type Ev<T extends SimEvent['type']> = Extract<SimEvent, { type: T }>;

function evsOf<T extends SimEvent['type']>(events: SimEvent[], type: T): Ev<T>[] {
  return events.filter((e): e is Ev<T> => e.type === type);
}

function makeSim(overrides: Partial<ConstructorParameters<typeof MatchSimulation>[0]> = {}): MatchSimulation {
  return new MatchSimulation({
    playerHeroId: 'arthur',
    playerRole: 'top',
    playerArcana: 'guardian',
    difficulty: 'normal',
    seed: 42,
    ...overrides,
  });
}

function place(sim: MatchSimulation, id: number, x: number, z: number): void {
  const u = sim.getEntity(id);
  if (!u) throw new Error(`no entity ${id}`);
  u.pos.x = x;
  u.pos.z = z;
  u.prevPos.x = x;
  u.prevPos.z = z;
  if (u.kind === 'hero') {
    const h = u as Hero;
    h.moveTarget = null;
    h.movePath = null;
    h.moveDir = null;
  }
}

/** Places the player and one enemy hero in an empty arena (away from lanes/camps/towers). */
function duel(sim: MatchSimulation, gap = 6): { hero: Hero; enemy: Hero } {
  const hero = sim.getPlayer();
  const enemy = sim.getEnemyHeroes(hero.team as Team)[0];
  place(sim, hero.id, 0, -28);
  place(sim, enemy.id, 0, -28 + gap);
  sim.applyStatus(enemy, { kind: 'stun', duration: 120, sourceId: null });
  sim.debugSetLevel(hero.id, 15);
  sim.debugSetLevel(enemy.id, 15);
  return { hero, enemy };
}

function makeDummy(sim: MatchSimulation, gap = 6): { hero: Hero; enemy: Hero } {
  const duo = duel(sim, gap);
  const enemy = duo.enemy;
  enemy.maxHp = 1_000_000;
  enemy.hp = 1_000_000;
  duo.hero.hp = duo.hero.maxHp;
  duo.hero.mp = duo.hero.maxMp;
  sim.drainEvents();
  return duo;
}

// ===========================================================================
// 1. Initial state & snapshot
// ===========================================================================

describe('initial state & snapshot', () => {
  it('creates 10 heroes, 18 towers, 2 crystals and 10 camps with unique ids', () => {
    const sim = makeSim();
    const st = sim.state;
    expect(st.phase).toBe('playing');
    expect(st.time).toBe(0);
    expect(st.heroes).toHaveLength(10);
    expect(st.towers).toHaveLength(18);
    expect(st.crystals).toHaveLength(2);
    expect(st.monsters).toHaveLength(10);
    expect(st.playerEntityId).toBe(sim.getPlayer().id);
    expect(sim.getPlayer().isPlayer).toBe(true);
    expect(sim.getPlayer().heroId).toBe('arthur');
    // unique ids across every entity
    const ids = [...st.heroes, ...st.towers, ...st.crystals, ...st.monsters].map((u) => u.id);
    expect(new Set(ids).size).toBe(ids.length);
    // teams: 5 heroes each, one player
    expect(sim.getHeroes('blue')).toHaveLength(5);
    expect(sim.getHeroes('red')).toHaveLength(5);
    expect(sim.getHeroes().filter((h) => h.isPlayer)).toHaveLength(1);
    // every hero is at its team's spawn and starts at level 1 with 500 gold and 4 learned skills
    for (const h of st.heroes) {
      expect(h.alive).toBe(true);
      expect(h.level).toBe(1);
      expect(h.gold).toBe(MATCH.startingGold);
      expect(h.hp).toBe(h.maxHp);
      expect(h.mp).toBe(h.maxMp);
      expect(h.skillLevels.every((l) => l >= 3 || l >= 1)).toBe(true);
      expect(h.skillLevels[0]).toBeGreaterThanOrEqual(1);
      expect(h.skillLevels[1]).toBeGreaterThanOrEqual(1);
      expect(h.skillLevels[2]).toBeGreaterThanOrEqual(1);
      expect(h.skillLevels[3]).toBeGreaterThanOrEqual(1);
      const spawn = getSpawnPoint(h.team as Team, h.slot);
      expect(Math.hypot(h.pos.x - spawn.x, h.pos.z - spawn.z)).toBeLessThan(0.01);
      // arcana applied: stats are base + growth(level 1) + arcana
      const base = HEROES[h.heroId].stats.base;
      expect(h.stats.maxHp).toBe(h.maxHp);
      expect(h.maxHp).toBeGreaterThanOrEqual(base.maxHp);
      expect(h.stats.abilityPower).toBeGreaterThanOrEqual(base.abilityPower);
    }
    // towers: 3 lanes x 3 tiers x 2 teams; outer towers exposed, inner/high/crystal protected
    for (const t of st.towers) {
      expect(t.alive).toBe(true);
      expect(t.protected).toBe(t.tier !== 1);
    }
    for (const c of st.crystals) {
      expect(c.alive).toBe(true);
      expect(c.protected).toBe(true);
    }
    // monsters not spawned before 20s
    for (const m of st.monsters) {
      expect(m.alive).toBe(false);
      expect(m.active).toBe(false);
    }
    // initial team gold = 5 * 500
    expect(st.blueGold).toBe(2500);
    expect(st.redGold).toBe(2500);
    expect(st.blueKills).toBe(0);
    expect(st.firstBlood).toBe(false);
    // getEntity resolves every persistent entity (alive or dead)
    for (const u of [...st.heroes, ...st.towers, ...st.crystals, ...st.monsters]) {
      expect(sim.getEntity(u.id)).toBe(u);
    }
    expect(sim.getCrystal('blue').team).toBe('blue');
    expect(sim.getCrystal('red').team).toBe('red');
    expect(sim.getTowers('blue')).toHaveLength(9);
    expect(sim.getMonsters()).toHaveLength(10);
    expect(sim.getAllyHeroes('blue')).toHaveLength(5);
    expect(sim.getEnemyHeroes('blue')).toHaveLength(5);
  });

  it('auto-level spends the starting skill point and later level-ups', () => {
    const sim = makeSim({ autoLevel: true });
    const hero = sim.getPlayer();
    // initial point: 1 spent
    expect(hero.skillPoints).toBe(0);
    const totalRanks = () => hero.skillLevels.reduce((a, b) => a + b, 0);
    expect(totalRanks()).toBe(5);
    // manual level-up grants one point, auto-spent immediately
    sim.addXp(hero.id, MATCH.xpForLevel(1) + 5);
    expect(hero.level).toBe(2);
    expect(hero.skillPoints).toBe(0);
    expect(totalRanks()).toBe(6);
    // disabling auto-level accumulates points and lets levelUpSkill spend them
    sim.setAutoLevel(hero.id, false);
    sim.addXp(hero.id, MATCH.xpForLevel(2) + 5);
    expect(hero.level).toBe(3);
    expect(hero.skillPoints).toBe(1);
    const before = [...hero.skillLevels];
    expect(sim.levelUpSkill(hero.id, 0)).toBe(true);
    expect(hero.skillPoints).toBe(0);
    expect(hero.skillLevels[0]).toBe(before[0] + 1);
    expect(sim.levelUpSkill(hero.id, 0)).toBe(false);
    // max level 15
    sim.setAutoLevel(hero.id, true);
    sim.addXp(hero.id, 1_000_000);
    expect(hero.level).toBe(MATCH.maxLevel);
    expect(hero.xp).toBe(0);
    expect(hero.xpToNext).toBe(0);
  });

  it('getSnapshot mirrors the live state and is decoupled from it', () => {
    const sim = makeSim();
    place(sim, sim.getPlayer().id, 3, -12);
    sim.state.heroes[0].hp = 1234;
    const snap = sim.getSnapshot();
    expect(snap.time).toBe(0);
    expect(snap.phase).toBe('playing');
    expect(snap.winner).toBeNull();
    expect(snap.heroes).toHaveLength(10);
    expect(snap.towers).toHaveLength(18);
    expect(snap.monsters).toHaveLength(10);
    expect(snap.playerEntityId).toBe(sim.state.playerEntityId);
    expect(snap.nextWaveTime).toBe(MATCH.firstWaveTime);
    expect(snap.wave).toBe(0);
    expect(snap.bosses.tyrant.alive).toBe(false);
    expect(snap.bosses.tyrant.nextSpawnTime).toBe(MATCH.firstBossTime);
    expect(snap.teamBuffs.blue).toEqual({ tyrant: 0, overlord: 0 });
    const p = snap.heroes.find((h) => h.id === snap.playerEntityId)!;
    expect(p.heroId).toBe('arthur');
    expect(p.team).toBe('blue');
    expect(p.hp).toBe(1234);
    expect(p.pos).toEqual({ x: 3, z: -12 });
    expect(p.skillLevels).toHaveLength(4);
    expect(p.items).toHaveLength(6);
    // minimap contains all 10 heroes, 18 towers, 2 crystals, 10 camps and living minions
    expect(snap.minimap.filter((u) => u.kind === 'hero')).toHaveLength(10);
    expect(snap.minimap.filter((u) => u.kind === 'tower')).toHaveLength(18);
    expect(snap.minimap.filter((u) => u.kind === 'crystal')).toHaveLength(2);
    expect(snap.minimap.filter((u) => u.kind === 'monster')).toHaveLength(10);
    // mutating snapshot does not touch live state
    p.hp = 1;
    p.skillLevels[0] = 99;
    snap.towers[0].hp = -5;
    expect(sim.getPlayer().hp).toBe(1234);
    expect(sim.getPlayer().skillLevels[0]).not.toBe(99);
    expect(sim.state.towers[0].hp).toBeGreaterThan(0);
  });

  it('drainEvents returns and clears the queue', () => {
    const sim = makeSim();
    sim.debugAdvance(10.2);
    const first = sim.drainEvents();
    expect(first.length).toBeGreaterThan(0);
    expect(sim.drainEvents()).toHaveLength(0);
    expect(sim.state.events).toHaveLength(0);
    // all events carry the sim timestamp
    expect(first.every((e) => typeof e.time === 'number')).toBe(true);
  });

  it('custom lineups are respected and fall back to buildLineup', () => {
    const allies = [
      { heroId: 'daji', role: 'mid', isPlayer: true, slot: 0 },
      { heroId: 'arthur', role: 'top', isPlayer: false, slot: 1 },
      { heroId: 'hanxin', role: 'jungle', isPlayer: false, slot: 2 },
      { heroId: 'houyi', role: 'adc', isPlayer: false, slot: 3 },
      { heroId: 'caiwenji', role: 'support', isPlayer: false, slot: 4 },
    ] as const;
    const enemies = [
      { heroId: 'lianpo', role: 'top', isPlayer: false, slot: 0 },
      { heroId: 'libai', role: 'jungle', isPlayer: false, slot: 1 },
      { heroId: 'diaochan', role: 'mid', isPlayer: false, slot: 2 },
      { heroId: 'luban', role: 'adc', isPlayer: false, slot: 3 },
      { heroId: 'wukong', role: 'support', isPlayer: false, slot: 4 },
    ] as const;
    const sim = makeSim({
      playerHeroId: 'daji',
      playerRole: 'mid',
      allies: allies.map((a) => ({ ...a })),
      enemies: enemies.map((e) => ({ ...e })),
    });
    expect(sim.getPlayer().heroId).toBe('daji');
    expect(sim.getHeroes('blue').map((h) => h.heroId).sort()).toEqual(['arthur', 'caiwenji', 'daji', 'hanxin', 'houyi']);
    expect(sim.getHeroes('red').map((h) => h.heroId).sort()).toEqual(['diaochan', 'lianpo', 'libai', 'luban', 'wukong']);
    expect(sim.getPlayer().role).toBe('mid');
    // recompute arcana: player gets the configured page
    const sim2 = makeSim({ playerHeroId: 'houyi', playerRole: 'adc', playerArcana: 'guardian' });
    expect(sim2.getPlayer().arcana).toBe('guardian');
    expect(sim2.getPlayer().heroId).toBe('houyi');
    expect(sim2.getHeroes('blue')).toHaveLength(5);
  });
});

// ===========================================================================
// 2. Navigation & movement
// ===========================================================================

describe('NavGrid & hero movement', () => {
  it('A* routes around towers, walls and obstacles to the enemy base', () => {
    const nav = new NavGrid();
    // straight lane blocked by a tower
    expect(nav.blocked({ x: -64, z: -16 }, 0.8)).toBe(true);
    const path = nav.findPath({ x: -64, z: 12 }, { x: -64, z: -40 }, 0.8);
    expect(path.length).toBeGreaterThan(0);
    const end = path[path.length - 1];
    expect(Math.hypot(end.x - -64, end.z - -40)).toBeLessThan(2.5);
    // no waypoint nor midpoint of the route sits inside a blocker
    let prev = { x: -64, z: 12 };
    for (const p of path) {
      expect(nav.blocked(p, 0.7)).toBe(false);
      for (let k = 1; k <= 4; k++) {
        const t = k / 5;
        const mid = { x: prev.x + (p.x - prev.x) * t, z: prev.z + (p.z - prev.z) * t };
        expect(nav.blocked(mid, 0.72)).toBe(false);
      }
      prev = p;
    }
    // long route from blue base to red base exists and avoids all static blockers
    const long = nav.findPath({ x: -64, z: 64 }, { x: 64, z: -64 }, 0.8);
    expect(long.length).toBeGreaterThan(3);
    const last = long[long.length - 1];
    expect(Math.hypot(last.x - 64, last.z - -64)).toBeLessThan(5);
    // base wall blocks direct passage but a gate exists
    // a point on the blue base wall between two gates is blocked
    const wallAngle = -Math.PI * (3 / 8);
    expect(
      nav.blocked({ x: -64 + Math.cos(wallAngle) * 12.5, z: 64 + Math.sin(wallAngle) * 12.5 }, 0.8),
    ).toBe(true);
    const gate = nav.findPath({ x: -64, z: 64 - 4 }, { x: -64, z: 64 - 20 }, 0.8);
    expect(gate.length).toBeGreaterThan(0);
  });

  it('destroyed towers stop blocking the grid', () => {
    const nav = new NavGrid();
    const a = { x: -64, z: 8 };
    const b = { x: -64, z: -32 };
    const before = nav.findPath(a, b, 0.8);
    // path must detour around the tower at (-64,-16)
    let maxX = -64;
    for (const p of before) maxX = Math.max(maxX, Math.abs(p.x - -64));
    expect(maxX).toBeGreaterThan(2.0);
    nav.unblockAt({ x: -64, z: -16 });
    expect(nav.blocked({ x: -64, z: -16 }, 0.8)).toBe(false);
    const after = nav.findPath(a, b, 0.8);
    // now a much straighter line is possible
    let afterMaxX = -64;
    for (const p of after) afterMaxX = Math.max(afterMaxX, Math.abs(p.x - -64));
    expect(afterMaxX).toBeLessThan(maxX);
  });

  it('commandMove walks to the destination and clears the order on arrival', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    sim.commandMove(hero.id, { x: -44, z: 44 });
    expect(hero.moveTarget).not.toBeNull();
    expect(hero.movePath && hero.movePath.length).toBeGreaterThan(0);
    sim.debugAdvance(8);
    expect(hero.alive).toBe(true);
    expect(Math.hypot(hero.pos.x - -44, hero.pos.z - 44)).toBeLessThan(1.2);
    expect(hero.moveTarget).toBeNull();
    expect(hero.movePath).toBeNull();
  });

  it('commandMove to a blocked target routes to the nearest walkable spot', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    // stand right next to the blue outer top tower and ask to walk into its centre
    place(sim, hero.id, -64, -8);
    sim.commandMove(hero.id, { x: -64, z: -16 });
    sim.debugAdvance(2.5);
    expect(hero.moveTarget).toBeNull();
    const dist = Math.hypot(hero.pos.x - -64, hero.pos.z - -16);
    expect(dist).toBeLessThan(4.5);
    expect(dist).toBeGreaterThan(2.3);
  });

  it('setMoveDirection steers continuously and stop() halts', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    place(sim, hero.id, -20, 20);
    sim.setMoveDirection(hero.id, { x: 1, z: -1 });
    const startX = hero.pos.x;
    const startZ = hero.pos.z;
    sim.debugAdvance(1);
    expect(hero.pos.x - startX).toBeGreaterThan(3.8);
    expect(startZ - hero.pos.z).toBeGreaterThan(3.8);
    expect(hero.moveDir).not.toBeNull();
    sim.stop(hero.id);
    expect(hero.moveDir).toBeNull();
    const x = hero.pos.x;
    sim.debugAdvance(1);
    expect(Math.abs(hero.pos.x - x)).toBeLessThan(0.05);
  });

  it('slide movement keeps its tangent component when both axis moves are blocked', () => {
    const nav = new NavGrid();
    // Blue outer mid tower at (-10, 10), radius 1.75; test circle radius 1.1.
    const from = { x: -12.3, z: 11.7 };
    const to = { x: -12.12, z: 11.64 };
    const radius = 1.1;
    expect(nav.blocked(to, radius)).toBe(true);
    expect(nav.blocked({ x: to.x, z: from.z }, radius)).toBe(true);
    expect(nav.blocked({ x: from.x, z: to.z }, radius)).toBe(true);

    const end = nav.moveWithSlide(from, to, radius);
    expect(nav.blocked(end, radius)).toBe(false);
    const moved = Math.hypot(end.x - from.x, end.z - from.z);
    expect(moved).toBeGreaterThan(0.04);
    // Slides along the tower rim in the direction of the tangential input
    // component (+x, +z), rather than stopping dead or moving into the tower.
    expect(end.x - from.x).toBeGreaterThan(0.005);
    expect(end.z - from.z).toBeGreaterThan(0.005);
    const r0 = Math.hypot(from.x + 10, from.z - 10);
    const r1 = Math.hypot(end.x + 10, end.z - 10);
    expect(r1).toBeGreaterThanOrEqual(r0 - 0.02);
  });

  it('slide movement follows map bounds without crossing them', () => {
    const nav = new NavGrid();
    const radius = 0.8;
    const maxX = 75 - radius;
    const from = { x: maxX - 0.05, z: 0 };
    const end = nav.moveWithSlide(from, { x: maxX + 0.4, z: 0.4 }, radius);
    expect(nav.blocked(end, radius)).toBe(false);
    expect(end.x).toBeLessThanOrEqual(maxX + 1e-6);
    expect(end.z).toBeGreaterThan(from.z + 0.25);
  });

  it('WASD steering slides around a tower instead of stopping', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    // Just outside the blue outer mid tower's collision ring (1.75 + 0.8).
    place(sim, hero.id, -10 - 2.06, 10 + 1.52);
    sim.setMoveDirection(hero.id, { x: 0.947, z: -0.32 });
    const before = { x: hero.pos.x, z: hero.pos.z };
    sim.debugAdvance(1 / 30);

    // The direct step and both single-axis fallbacks hit the tower, yet the
    // movement keeps its tangent component and slides along the rim.
    const moved = Math.hypot(hero.pos.x - before.x, hero.pos.z - before.z);
    expect(moved).toBeGreaterThan(0.01);
    expect(hero.pos.x).toBeGreaterThan(before.x);
    expect(hero.pos.z).toBeGreaterThan(before.z);
    expect(Math.hypot(hero.pos.x + 10, hero.pos.z - 10)).toBeGreaterThanOrEqual(1.75 + hero.radius - 0.02);
    expect(sim.nav.blocked(hero.pos, hero.radius)).toBe(false);
    // Keep pushing in the same direction: the unit should round the tower
    // along its rim instead of creeping one pixel and sticking.
    for (let i = 0; i < 18; i++) {
      sim.debugAdvance(1 / 30);
      expect(sim.nav.blocked(hero.pos, hero.radius)).toBe(false);
    }
    expect(Math.hypot(hero.pos.x - before.x, hero.pos.z - before.z)).toBeGreaterThan(1.2);
  });

  it('stun/root stop movement and slow reduces speed', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    place(sim, hero.id, 0, -28);
    sim.debugAdvance(0.05);
    const baseSpeed = hero.stats.moveSpeed;

    const slow = sim.applyStatus(hero, { kind: 'slow', duration: 1, value: 0.5, sourceId: null, key: 'test_slow' });
    expect(slow).not.toBeNull();
    expect(hero.stats.moveSpeed).toBeCloseTo(baseSpeed * 0.5, 3);
    sim.debugAdvance(1.2);
    expect(hero.stats.moveSpeed).toBeCloseTo(baseSpeed, 3);

    // stun blocks the order until it expires; the queued move then executes
    sim.applyStatus(hero, { kind: 'stun', duration: 1, sourceId: null, key: 'test_stun' });
    sim.commandMove(hero.id, { x: 0, z: -20 });
    sim.debugAdvance(0.5);
    expect(hero.pos.z).toBeCloseTo(-28, 1);
    sim.debugAdvance(0.8);
    expect(hero.pos.z).toBeGreaterThan(-26.5);

    // root blocks movement but not casting / attacks
    sim.stop(hero.id);
    sim.debugAdvance(0.05);
    sim.applyStatus(hero, { kind: 'root', duration: 1.5, sourceId: null, key: 'test_root' });
    sim.commandMove(hero.id, { x: 0, z: -10 });
    const z0 = hero.pos.z;
    sim.debugAdvance(0.6);
    expect(Math.abs(hero.pos.z - z0)).toBeLessThan(0.05);
    expect(sim.castSkill(hero.id, 0, { x: hero.pos.x, z: hero.pos.z })).toBe(true);
  });
});

// ===========================================================================
// 3. Combat fundamentals
// ===========================================================================

describe('combat fundamentals', () => {
  it('armor and magic resist use defense/(defense+600); true damage ignores defenses', () => {
    const sim = makeSim();
    const { hero, enemy } = makeDummy(sim);
    const armor = enemy.stats.armor;
    const mr = enemy.stats.magicResist;
    const phys = sim.dealDamage(hero, enemy, 1000, { damageType: 'physical' });
    expect(phys.amount).toBeCloseTo(1000 * (600 / (600 + armor)), 4);
    const magic = sim.dealDamage(hero, enemy, 1000, { damageType: 'magic' });
    expect(magic.amount).toBeCloseTo(1000 * (600 / (600 + mr)), 4);
    const tru = sim.dealDamage(hero, enemy, 1000, { damageType: 'true' });
    expect(tru.amount).toBeCloseTo(1000, 4);
    // penetration: 30% armor pen on 600 armor behaves like 420 armor
    hero.stats.armorPen = 0.3;
    enemy.stats.armor = 600;
    const withPen = sim.dealDamage(hero, enemy, 600, { damageType: 'physical' });
    expect(withPen.amount).toBeCloseTo(600 * (600 / (600 + 420)), 3);
    // armor shred stacks: 2 x 15% => 600 * 0.7 = 420
    hero.stats.armorPen = 0;
    sim.applyStatus(enemy, { kind: 'magicShred', duration: 3, value: 0.15, sourceId: hero.id, key: 'shred' });
    const shredSt = enemy.statuses.find((s) => s.kind === 'magicShred')!;
    shredSt.stacks = 2;
    enemy.stats.magicResist = 600;
    const shredded = sim.dealDamage(hero, enemy, 600, { damageType: 'magic' });
    expect(shredded.amount).toBeCloseTo(600 * (600 / (600 + 420)), 3);
  });

  it('basic attacks deal physical damage, respect cooldowns and emit events', () => {
    const sim = makeSim();
    const { hero, enemy } = makeDummy(sim, 1.8);
    const ad = hero.stats.attackDamage;
    const armor = enemy.stats.armor;
    const hpBefore = enemy.hp;
    sim.drainEvents();
    expect(sim.basicAttack(hero.id, enemy.id)).toBe(true);
    const events = sim.drainEvents();
    const basic = evsOf(events, 'basicAttack');
    expect(basic).toHaveLength(1);
    expect(basic[0].sourceId).toBe(hero.id);
    expect(basic[0].targetId).toBe(enemy.id);
    expect(basic[0].heroId).toBe('arthur');
    expect(basic[0].ranged).toBe(false);
    const dmg = evsOf(events, 'damage');
    expect(dmg.length).toBeGreaterThanOrEqual(1);
    const main = dmg[0];
    expect(main.damageType).toBe('physical');
    expect(main.sourceId).toBe(hero.id);
    // no crit with zero crit chance unless the target has an event with crit
    if (!main.crit) expect(main.amount).toBeCloseTo(ad * (600 / (600 + armor)), 3);
    expect(enemy.hp).toBeCloseTo(hpBefore - main.amount, 4);
    expect(hero.attackCooldown).toBeGreaterThan(0.5);
    // immediate second attack is rejected by the cooldown
    expect(sim.basicAttack(hero.id, enemy.id)).toBe(false);
    // invalid targets
    expect(sim.basicAttack(hero.id, hero.id)).toBe(false);
    const ally = sim.getAllyHeroes('blue').find((h) => h.id !== hero.id)!;
    expect(sim.basicAttack(hero.id, ally.id)).toBe(false);
    expect(sim.basicAttack(hero.id, 999999)).toBe(false);
  });

  it('crits multiply damage by critDamage and can be guaranteed with crit items', () => {
    const sim = makeSim({ playerHeroId: 'houyi', playerRole: 'adc', playerArcana: 'crit' });
    const hero = sim.getPlayer();
    sim.debugAddGold(hero.id, 20000);
    for (let i = 0; i < 5; i++) expect(sim.buyItem(hero.id, 'infinityEdge')).toBe(true);
    expect(hero.stats.critChance).toBeCloseTo(1, 5);
    expect(hero.stats.critDamage).toBeCloseTo(1.5 + 0.1 * 5, 5);
    const { enemy } = makeDummyFor(sim, hero);
    const ad = hero.stats.attackDamage;
    sim.drainEvents();
    expect(sim.basicAttack(hero.id, enemy.id)).toBe(true);
    const events = sim.drainEvents();
    const main = evsOf(events, 'damage').find((e) => e.sourceId === hero.id)!;
    expect(main.crit).toBe(true);
    const expectedCrit = ad * hero.stats.critDamage * (600 / (600 + enemy.stats.armor));
    expect(main.amount).toBeCloseTo(expectedCrit, 2);
  });

  it('shields absorb damage before HP and update target.shield', () => {
    const sim = makeSim();
    const { hero, enemy } = makeDummy(sim);
    enemy.shield = 0;
    enemy.statuses = [];
    const applied = sim.addShield(enemy, 500, 3, hero);
    expect(applied).toBeCloseTo(500, 5);
    expect(enemy.shield).toBeCloseTo(500, 5);
    sim.drainEvents();
    // true damage 300 fully absorbed
    const r1 = sim.dealDamage(hero, enemy, 300, { damageType: 'true' });
    expect(r1.amount).toBe(0);
    expect(r1.absorbed).toBeCloseTo(300, 5);
    expect(enemy.shield).toBeCloseTo(200, 5);
    // next hit partially breaks through the remaining shield
    const r2 = sim.dealDamage(hero, enemy, 500, { damageType: 'true' });
    expect(r2.absorbed).toBeCloseTo(200, 5);
    expect(r2.amount).toBeCloseTo(300, 5);
    expect(enemy.shield).toBe(0);
    // the shield status is cleaned up when depleted
    expect(enemy.statuses.some((s) => s.kind === 'shield' && s.value > 1e-6)).toBe(false);
    // expiring shield removes leftover shield points
    sim.addShield(enemy, 400, 0.5, hero);
    expect(enemy.shield).toBeCloseTo(400, 5);
    sim.debugAdvance(0.7);
    expect(enemy.shield).toBe(0);
  });

  it('invulnerable targets take no damage; untargetable targets cannot be attacked', () => {
    const sim = makeSim();
    const { hero, enemy } = makeDummy(sim);
    sim.applyStatus(enemy, { kind: 'invulnerable', duration: 3, sourceId: enemy.id, key: 'test_inv' });
    const res = sim.dealDamage(hero, enemy, 500, { damageType: 'true' });
    expect(res.amount).toBe(0);
    expect(enemy.hp).toBe(1_000_000);
    expect(sim.basicAttack(hero.id, enemy.id)).toBe(false);
    sim.applyStatus(enemy, { kind: 'untargetable', duration: 3, sourceId: enemy.id, key: 'test_unt' });
    expect(sim.canBasicAttackTarget(hero, enemy)).toBe(false);
    expect(sim.basicAttack(hero.id, enemy.id)).toBe(false);
    expect(sim.dealDamage(hero, enemy, 500, { damageType: 'true' }).amount).toBe(0);
  });

  it('crowd control: stun blocks casts; silence blocks skills; charm/knockup lock actions; tenacity shortens control', () => {
    const sim = makeSim();
    const { hero, enemy } = makeDummy(sim, 4);
    // stun blocks casting
    sim.applyStatus(hero, { kind: 'stun', duration: 0.8, sourceId: enemy.id, key: 'test_stun' });
    sim.drainEvents();
    expect(sim.castSkill(hero.id, 1, { x: hero.pos.x, z: hero.pos.z })).toBe(false);
    expect(evsOf(sim.drainEvents(), 'skillFail')[0].reason).toBe('stun');
    sim.debugAdvance(0.9);
    // silence blocks casting but not moving
    sim.applyStatus(hero, { kind: 'silence', duration: 1, sourceId: enemy.id, key: 'test_silence' });
    sim.drainEvents();
    expect(sim.castSkill(hero.id, 1, { x: hero.pos.x, z: hero.pos.z })).toBe(false);
    expect(evsOf(sim.drainEvents(), 'skillFail')[0].reason).toBe('silence');
    expect(sim.basicAttack(hero.id, enemy.id)).toBe(false); // out of range (gap 4 > 2.5 + 0.8)
    sim.debugAdvance(1.1);
    // tenacity reduces control duration (cap 80%)
    hero.stats.tenacity = 0.5;
    const st = sim.applyStatus(hero, { kind: 'stun', duration: 2, sourceId: enemy.id, key: 'ten' });
    expect(st).not.toBeNull();
    expect(st!.remaining).toBeCloseTo(1.0, 5);
    hero.stats.tenacity = 0;
    sim.debugAdvance(1.2);
    // knockup blocks both skill & basic attack
    place(sim, enemy.id, hero.pos.x, hero.pos.z + 1.5);
    sim.applyStatus(hero, { kind: 'knockup', duration: 0.6, sourceId: enemy.id, key: 'test_knock' });
    expect(sim.basicAttack(hero.id, enemy.id)).toBe(false);
    // boss / protected structure control immunity is checked in the jungle & tower suites
    const stunEvent = evsOf(sim.drainEvents(), 'status').find((s) => s.kind === 'stun' || s.kind === 'knockup');
    expect(stunEvent).toBeDefined();
  });

  it('damage events carry expected fields and drain order', () => {
    const sim = makeSim();
    const { hero, enemy } = makeDummy(sim);
    sim.drainEvents();
    sim.dealDamage(hero, enemy, 200, { damageType: 'magic', isSkill: true, skillId: 'test_skill' });
    const ev = evsOf(sim.drainEvents(), 'damage')[0];
    expect(ev).toMatchObject({
      targetId: enemy.id,
      sourceId: hero.id,
      rawAmount: 200,
      damageType: 'magic',
      isSkill: true,
      skillId: 'test_skill',
    });
    expect(ev.pos).toEqual({ x: enemy.pos.x, z: enemy.pos.z });
    expect(ev.amount).toBeGreaterThan(0);
  });
});

/** Duel helper for a custom hero (does not force the default player hero). */
function makeDummyFor(sim: MatchSimulation, hero: Hero, gap = 6): { hero: Hero; enemy: Hero } {
  const enemy = sim.getEnemyHeroes(hero.team as Team)[0];
  place(sim, hero.id, 0, -28);
  place(sim, enemy.id, 0, -28 + gap);
  sim.applyStatus(enemy, { kind: 'stun', duration: 120, sourceId: null });
  sim.debugSetLevel(hero.id, 15);
  sim.debugSetLevel(enemy.id, 15);
  enemy.maxHp = 1_000_000;
  enemy.hp = 1_000_000;
  sim.drainEvents();
  return { hero, enemy };
}

// ===========================================================================
// 4. Skills — every hero & every active skill
// ===========================================================================

const NON_DAMAGING_SKILLS = new Set([
  'arthur_q',
  'houyi_q',
  'hanxin_w',
  'caiwenji_q',
  'caiwenji_r',
  'libai_e',
  'wukong_q',
]);

describe('hero skills — all 10 heroes x 4 actives', () => {
  it('every active skill can be cast, emits skillCast and (if damaging) deals damage', () => {
    for (const heroId of HERO_IDS) {
      const def = HEROES[heroId];
      const sim = makeSim({ playerHeroId: heroId, playerRole: def.role, playerArcana: def.recommendedArcana, seed: 7 });
      const hero = sim.getPlayer();
      const enemy = sim.getEnemyHeroes('blue')[0];
      sim.debugSetLevel(hero.id, 15);
      sim.debugSetLevel(enemy.id, 15);
      enemy.maxHp = 1_000_000;
      enemy.hp = 1_000_000;
      const gap = def.attackType === 'melee' ? 3.2 : 6;
      for (let slot = 0; slot < 4; slot++) {
        const skill = def.skills[slot];
        place(sim, hero.id, 0, -28);
        place(sim, enemy.id, 0, -28 + gap);
        sim.applyStatus(enemy, { kind: 'stun', duration: 120, sourceId: null });
        sim.debugResetCooldowns(hero.id);
        hero.hp = hero.maxHp;
        hero.mp = hero.maxMp;
        enemy.hp = enemy.maxHp;
        if (heroId === 'libai' && slot === 3) sim.gainLibaiStacks(hero, 4);
        sim.drainEvents();
        const ok = sim.castSkill(hero.id, slot, { x: enemy.pos.x, z: enemy.pos.z }, enemy.id);
        expect(ok, `${heroId} slot ${slot} (${skill.id}) should cast`).toBe(true);
        sim.debugAdvance(2.25);
        const events = sim.drainEvents();
        const casts = evsOf(events, 'skillCast');
        expect(casts.some((c) => c.skillId === skill.id && c.casterId === hero.id), `${skill.id} skillCast`).toBe(true);
        expect(evsOf(events, 'skillFail').filter((f) => f.casterId === hero.id), `${skill.id} should not fail`).toHaveLength(0);
        if (!NON_DAMAGING_SKILLS.has(skill.id)) {
          const dealt = events.filter(
            (e) => e.type === 'damage' && e.sourceId === hero.id && e.isSkill && (e.skillId ?? '').startsWith(heroId),
          );
          expect(dealt.length, `${skill.id} should deal skill damage`).toBeGreaterThan(0);
        }
      }
    }
  });

  it('skill fails cleanly with the right reason (cooldown / mana / stacks / stun / channel / invalid)', () => {
    const sim = makeSim({ playerHeroId: 'libai', playerRole: 'jungle', playerArcana: 'conquest' });
    const hero = sim.getPlayer();
    const enemy = sim.getEnemyHeroes('blue')[0];
    sim.debugSetLevel(hero.id, 15);
    place(sim, hero.id, 0, -28);
    place(sim, enemy.id, 0, -22);
    sim.applyStatus(enemy, { kind: 'stun', duration: 60, sourceId: null });

    // Libai R requires 4 sword-qi stacks
    sim.drainEvents();
    expect(sim.castSkill(hero.id, 3, { x: 0, z: -22 })).toBe(false);
    expect(evsOf(sim.drainEvents(), 'skillFail')[0].reason).toBe('stacks');
    // learn the R cooldown by filling stacks and casting successfully
    sim.gainLibaiStacks(hero, 4);
    expect(hero.passiveStacks).toBe(4);
    expect(sim.castSkill(hero.id, 3, { x: 0, z: -22 })).toBe(true);
    expect(hero.passiveStacks).toBe(0);
    expect(hero.skillCooldowns[3]).toBeGreaterThan(0);
    sim.debugAdvance(1.5);
    // cooldown
    sim.drainEvents();
    sim.gainLibaiStacks(hero, 4);
    expect(sim.castSkill(hero.id, 3, { x: 0, z: -22 })).toBe(false);
    expect(evsOf(sim.drainEvents(), 'skillFail')[0].reason).toBe('cooldown');
    // mana
    sim.debugResetCooldowns(hero.id);
    hero.mp = 0;
    sim.drainEvents();
    expect(sim.castSkill(hero.id, 0, { x: 0, z: -22 })).toBe(false);
    expect(evsOf(sim.drainEvents(), 'skillFail')[0].reason).toBe('mana');
    hero.mp = hero.maxMp;
    // out-of-mana / dead
    sim.debugDamage(hero.id, 999_999);
    sim.debugAdvance(0.05);
    expect(hero.alive).toBe(false);
    sim.drainEvents();
    expect(sim.castSkill(hero.id, 0, { x: 0, z: -22 })).toBe(false);
    expect(evsOf(sim.drainEvents(), 'skillFail')[0].reason).toBe('dead');

    // channel blocks other skills (Luban E -> R)
    const sim2 = makeSim({ playerHeroId: 'luban', playerRole: 'adc', playerArcana: 'crit' });
    const h2 = sim2.getPlayer();
    sim2.debugSetLevel(h2.id, 12);
    place(sim2, h2.id, 0, -28);
    sim2.drainEvents();
    expect(sim2.castSkill(h2.id, 2, { x: 0, z: -22 })).toBe(true);
    sim2.debugAdvance(0.3);
    expect(h2.channel?.skillId).toBe('luban_e');
    sim2.drainEvents();
    expect(sim2.castSkill(h2.id, 3, { x: 0, z: -22 })).toBe(false);
    expect(evsOf(sim2.drainEvents(), 'skillFail')[0].reason).toBe('channel');
    sim2.debugAdvance(2.2);
    expect(h2.channel).toBeNull();
    expect(sim2.castSkill(h2.id, 3, { x: 0, z: -22 })).toBe(true);
  });

  it('point skills clamp out-of-range aim and direction skills accept a world point', () => {
    const sim = makeSim({ playerHeroId: 'daji', playerRole: 'mid', playerArcana: 'arcane' });
    const hero = sim.getPlayer();
    place(sim, hero.id, 0, -28);
    sim.debugSetLevel(hero.id, 5);
    // target far beyond the 9-unit range of Daji Q: aim is clamped, cast still succeeds
    sim.drainEvents();
    expect(sim.castSkill(hero.id, 0, { x: 0, z: 100 })).toBe(true);
    const cast = evsOf(sim.drainEvents(), 'skillCast')[0];
    expect(cast.aim.z).toBeCloseTo(-28 + 9, 4);
    expect(cast.aim.x).toBeCloseTo(0, 4);
    // cooldown active: next attempt fails
    expect(sim.castSkill(hero.id, 0, { x: 0, z: -20 })).toBe(false);
    // self-target skill ignores aim (Daji E) and emits aim = caster position
    sim.debugAdvance(0.1);
    sim.drainEvents();
    expect(sim.castSkill(hero.id, 2, { x: 50, z: 50 })).toBe(true);
    const cast2 = evsOf(sim.drainEvents(), 'skillCast')[0];
    expect(cast2.aim.x).toBeCloseTo(hero.pos.x, 3);
    expect(cast2.aim.z).toBeCloseTo(hero.pos.z, 3);
  });
});

// ===========================================================================
// 5. Hero-specific mechanics & passives
// ===========================================================================

describe('hero mechanics & passives', () => {
  it('Li Bai: Q/W/E/basic attacks stack sword-qi; 4 stacks unlock and are consumed by R; full stacks grant +10% MS', () => {
    const sim = makeSim({ playerHeroId: 'libai', playerRole: 'jungle', playerArcana: 'conquest' });
    const { hero, enemy } = makeDummy(sim, 6);
    const baseMs = hero.stats.moveSpeed;
    sim.gainLibaiStacks(hero, 4);
    expect(hero.passiveStacks).toBe(4);
    expect(hero.stats.moveSpeed).toBeCloseTo(baseMs * 1.1, 4);
    // reset stacks for the combo test
    hero.passiveStacks = 0;
    sim.computeHeroStats(hero);
    place(sim, hero.id, 0, -28);
    place(sim, enemy.id, 0, -22);
    sim.debugResetCooldowns(hero.id);
    sim.drainEvents();
    // E: +2 stacks
    expect(sim.castSkill(hero.id, 2, { x: 0, z: -22 })).toBe(true);
    expect(hero.passiveStacks).toBe(2);
    sim.debugAdvance(0.15);
    // Q: dash through the target -> +1
    expect(sim.castSkill(hero.id, 0, { x: 0, z: -22 })).toBe(true);
    sim.debugAdvance(0.22);
    expect(hero.passiveStacks).toBe(3);
    // R is still locked
    sim.drainEvents();
    expect(sim.castSkill(hero.id, 3, { x: enemy.pos.x, z: enemy.pos.z })).toBe(false);
    expect(evsOf(sim.drainEvents(), 'skillFail')[0].reason).toBe('stacks');
    // a basic attack grants the 4th stack
    sim.debugResetCooldowns(hero.id);
    const hpBefore = hero.hp;
    expect(sim.basicAttack(hero.id, enemy.id)).toBe(true);
    expect(hero.passiveStacks).toBe(4);
    sim.debugAdvance(0.1);
    sim.drainEvents();
    // R consumes all 4 stacks and unlocks
    const enemyHpBefore = enemy.hp;
    expect(sim.castSkill(hero.id, 3, { x: enemy.pos.x, z: enemy.pos.z })).toBe(true);
    expect(hero.passiveStacks).toBe(0);
    sim.debugAdvance(1.4);
    const evs = sim.drainEvents();
    const rDmg = evs.filter((e) => e.type === 'damage' && e.sourceId === hero.id && e.skillId === 'libai_r').length;
    expect(rDmg).toBeGreaterThanOrEqual(5);
    expect(enemy.hp).toBeLessThan(enemyHpBefore);
    expect(hpBefore).toBeGreaterThan(0);
  });

  it('Diaochan: skills stack flower marks; 4 stacks explode for true damage and heal; R detonates marks & speeds cooldowns', () => {
    const sim = makeSim({ playerHeroId: 'diaochan', playerRole: 'mid', playerArcana: 'arcane' });
    const { hero, enemy } = makeDummy(sim, 6);
    place(sim, hero.id, 0, -28);
    place(sim, enemy.id, 0, -22);
    const markOf = () => enemy.statuses.find((s) => s.kind === 'mark' && s.sourceId === hero.id);
    const hpBefore = hero.hp;
    hero.hp = hero.maxHp * 0.5;
    hero.hp = Math.round(hero.maxHp * 0.5);
    sim.drainEvents();
    // E at the target
    expect(sim.castSkill(hero.id, 2, { x: 0, z: -22 })).toBe(true);
    sim.debugAdvance(0.2);
    expect(markOf()?.stacks).toBe(1);
    // Q: projectile hit + bloom adds two more
    expect(sim.castSkill(hero.id, 0, { x: 0, z: -22 })).toBe(true);
    sim.debugAdvance(0.7);
    expect(markOf()?.stacks).toBe(3);
    // W: dash through adds the 4th -> explosion (true damage & self heal)
    sim.drainEvents();
    expect(sim.castSkill(hero.id, 1, { x: 0, z: -22 })).toBe(true);
    sim.debugAdvance(0.5);
    const evs = sim.drainEvents();
    const passiveHits = evsOf(evs, 'damage').filter((e) => e.sourceId === hero.id && e.skillId === 'diaochan_passive');
    expect(passiveHits.length).toBeGreaterThan(0);
    expect(passiveHits[0].damageType).toBe('true');
    expect(passiveHits[0].isSkill).toBe(true);
    const heals = evs.filter((e) => e.type === 'heal' && e.sourceId === hero.id && e.targetId === hero.id);
    expect(heals.length).toBeGreaterThan(0);
    expect(hero.hp).toBeGreaterThan(Math.round(hero.maxHp * 0.5));
    // after detonation the field's next tick may already have applied a fresh mark
    expect(markOf()?.stacks ?? 0).toBeLessThan(4);
    void hpBefore;
  });

  it('Diaochan R detonates remaining marks per stack and grants +30% cooldown rate for 4s', () => {
    const sim = makeSim({ playerHeroId: 'diaochan', playerRole: 'mid', playerArcana: 'arcane' });
    const { hero, enemy } = makeDummy(sim, 6);
    place(sim, hero.id, 0, -28);
    place(sim, enemy.id, 0, -22);
    sim.debugResetCooldowns(hero.id);
    sim.drainEvents();
    // apply two marks with E ticks: 1 tick at 0.05 and another at 1.05 -> wait 1.15s
    expect(sim.castSkill(hero.id, 2, { x: 0, z: -22 })).toBe(true);
    sim.debugAdvance(1.15);
    const before = enemy.statuses.find((s) => s.kind === 'mark' && s.sourceId === hero.id);
    expect(before?.stacks).toBe(2);
    sim.drainEvents();
    expect(sim.castSkill(hero.id, 3, { x: 0, z: -22 })).toBe(true);
    sim.debugAdvance(0.3);
    expect(hero.statuses.some((s) => s.kind === 'cooldownBuff' && s.data?.type === 'rate' && s.value === 0.3)).toBe(true);
    const evs = sim.drainEvents();
    const popDmg = evs.filter(
      (e) => e.type === 'damage' && e.sourceId === hero.id && e.skillId === 'diaochan_r' && e.damageType === 'true',
    );
    expect(popDmg.length).toBeGreaterThan(0);
    expect(enemy.statuses.some((s) => s.kind === 'mark' && s.sourceId === hero.id)).toBe(false);
    // cooldown rate: skill cooldowns tick ~30% faster while the buff lasts
    const cdBefore = hero.skillCooldowns[2];
    sim.debugAdvance(1.0);
    const cdAfter = hero.skillCooldowns[2];
    expect(cdBefore - cdAfter).toBeGreaterThan(1.2);
    void popDmg;
  });

  it('Diaochan standing inside her flower field gains 15% CDR and 10% move speed', () => {
    const sim = makeSim({ playerHeroId: 'diaochan', playerRole: 'mid', playerArcana: 'arcane' });
    const hero = sim.getPlayer();
    sim.debugSetLevel(hero.id, 15);
    place(sim, hero.id, 0, -28);
    sim.debugAdvance(0.05);
    const msBase = hero.stats.moveSpeed;
    const cdrBase = hero.stats.cooldownReduction;
    expect(sim.castSkill(hero.id, 2, { x: 0, z: -28 })).toBe(true);
    sim.debugAdvance(0.2);
    expect(hero.stats.cooldownReduction).toBeCloseTo(Math.min(MATCH.maxCooldownReduction, cdrBase + 0.15), 4);
    expect(hero.stats.moveSpeed).toBeCloseTo(msBase * 1.1, 4);
    // leaving the field drops the buffs shortly after
    place(sim, hero.id, 30, -60);
    sim.debugAdvance(0.4);
    expect(hero.stats.cooldownReduction).toBeCloseTo(cdrBase, 4);
    expect(hero.stats.moveSpeed).toBeCloseTo(msBase, 4);
  });

  it('Houyi: 日蚀 stacks grant attack speed; 5 stacks fire 2 split arrows; Q adds 2 more arrows', () => {
    const sim = makeSim({ playerHeroId: 'houyi', playerRole: 'adc', playerArcana: 'crit' });
    const { hero, enemy } = makeDummy(sim, 6);
    const skillCounts: Record<string, number> = {};
    let attacks = 0;
    let lastAttackIds = new Set<number>();
    const runAttack = (): void => {
      sim.debugResetCooldowns(hero.id);
      sim.drainEvents();
      expect(sim.basicAttack(hero.id, enemy.id)).toBe(true);
      attacks++;
      const evs = sim.drainEvents();
      lastAttackIds = new Set();
      for (const e of evs) {
        if (e.type === 'basicAttack' && e.sourceId === hero.id) lastAttackIds.add(e.targetId);
        if (e.type === 'damage' && e.sourceId === hero.id && e.skillId) {
          skillCounts[e.skillId] = (skillCounts[e.skillId] ?? 0) + 1;
        }
      }
      sim.debugAdvance(0.04);
    };
    const ms0 = hero.stats.attackSpeed;
    runAttack();
    expect(hero.passiveStacks).toBe(1);
    runAttack();
    expect(hero.passiveStacks).toBe(2);
    expect(hero.stats.attackSpeed).toBeGreaterThan(ms0);
    runAttack();
    runAttack();
    runAttack();
    expect(hero.passiveStacks).toBe(5);
    expect(skillCounts['houyi_passive'] ?? 0).toBe(0);
    runAttack();
    runAttack();
    expect(attacks).toBe(7);
    expect(skillCounts['houyi_passive']).toBe(4); // 2 arrows on each of attacks 6 and 7
    // Q: empowered attacks add 2 more arrows each
    expect(sim.castSkill(hero.id, 0, { x: 0, z: -20 })).toBe(true);
    sim.debugAdvance(0.1);
    runAttack();
    expect(skillCounts['houyi_q']).toBe(2);
    expect(skillCounts['houyi_passive']).toBe(6);
    expect(lastAttackIds.size).toBeGreaterThan(0);
  });

  it('Luban: every 5th basic attack (4 stacks) becomes a sweep; 4th attack builds the stack', () => {
    const sim = makeSim({ playerHeroId: 'luban', playerRole: 'adc', playerArcana: 'crit' });
    const { hero, enemy } = makeDummy(sim, 6);
    const perAttack: boolean[] = [];
    for (let i = 0; i < 6; i++) {
      sim.debugResetCooldowns(hero.id);
      sim.drainEvents();
      expect(sim.basicAttack(hero.id, enemy.id)).toBe(true);
      const evs = sim.drainEvents();
      perAttack.push(evs.some((e) => e.type === 'damage' && e.sourceId === hero.id && e.skillId === 'luban_passive'));
      sim.debugAdvance(0.04);
    }
    expect(perAttack).toEqual([false, false, false, false, true, false]);
    expect(hero.attackCounter).toBe(1);
    expect(hero.passiveStacks).toBe(1);
  });

  it('Wukong: skills empower the next basic attack (extra physical damage + heal) and Q grants a shield', () => {
    const sim = makeSim({ playerHeroId: 'wukong', playerRole: 'top', playerArcana: 'conquest' });
    const { hero, enemy } = makeDummy(sim, 2.0);
    hero.hp = Math.round(hero.maxHp * 0.5);
    sim.drainEvents();
    expect(sim.castSkill(hero.id, 0, { x: 0, z: -26 })).toBe(true);
    expect(hero.shield).toBeGreaterThan(0);
    expect(hero.empoweredAttack).toBe('wukong_passive');
    // the idle hero auto-attacks as soon as the cast lock ends -> consumes the empowerment
    sim.debugAdvance(0.15);
    const evs = sim.drainEvents();
    expect(evs.some((e) => e.type === 'damage' && e.sourceId === hero.id && e.skillId === 'wukong_passive')).toBe(true);
    expect(evs.some((e) => e.type === 'heal' && e.sourceId === hero.id && e.targetId === hero.id)).toBe(true);
    expect(hero.hp).toBeGreaterThan(Math.round(hero.maxHp * 0.5));
    expect(hero.empoweredAttack).toBeNull();
    expect(enemy.hp).toBeLessThan(1_000_000);
  });

  it('Hanxin: skills empower the next basic attack; W adds an extra slow hit; passive heals', () => {
    const sim = makeSim({ playerHeroId: 'hanxin', playerRole: 'jungle', playerArcana: 'conquest' });
    const { hero, enemy } = makeDummy(sim, 4.5);
    hero.hp = Math.round(hero.maxHp * 0.5);
    sim.drainEvents();
    expect(sim.castSkill(hero.id, 1, { x: 0, z: -23.5 })).toBe(true);
    expect(hero.empoweredAttack).toBe('hanxin_passive');
    expect(sim.hasBuff(hero, 'hanxin_w')).toBe(true);
    sim.debugAdvance(0.6);
    const evs = sim.drainEvents();
    expect(evs.some((e) => e.type === 'damage' && e.sourceId === hero.id && e.skillId === 'hanxin_w')).toBe(true);
    expect(evs.some((e) => e.type === 'damage' && e.sourceId === hero.id && e.skillId === 'hanxin_passive')).toBe(true);
    expect(enemy.statuses.some((s) => s.kind === 'slow')).toBe(true);
    expect(evs.some((e) => e.type === 'heal' && e.sourceId === hero.id && e.targetId === hero.id)).toBe(true);
    expect(sim.hasBuff(hero, 'hanxin_w')).toBe(false);
  });

  it('Arthur: Q shield + speed + empowered silence hit; passive heals every 2s (stronger below 40%)', () => {
    const sim = makeSim({ playerHeroId: 'arthur', playerRole: 'top', playerArcana: 'guardian' });
    const { hero, enemy } = makeDummy(sim, 2.0);
    place(sim, hero.id, 0, -28);
    place(sim, enemy.id, 0, -26);
    const ms0 = hero.stats.moveSpeed;
    sim.drainEvents();
    expect(sim.castSkill(hero.id, 0, { x: 0, z: -26 })).toBe(true);
    expect(hero.shield).toBeGreaterThan(450);
    expect(hero.stats.moveSpeed).toBeGreaterThan(ms0 * 1.2);
    expect(hero.empoweredAttack).toBe('arthur_q');
    sim.debugAdvance(0.12);
    const evs = sim.drainEvents();
    expect(evs.some((e) => e.type === 'damage' && e.sourceId === hero.id && e.skillId === 'arthur_q')).toBe(true);
    expect(enemy.statuses.some((s) => s.kind === 'silence')).toBe(true);
    // passive healing
    place(sim, hero.id, 0, -28);
    place(sim, enemy.id, 0, -10);
    hero.shield = 0;
    hero.statuses = [];
    hero.hp = Math.round(hero.maxHp * 0.3);
    sim.drainEvents();
    sim.debugAdvance(2.1);
    const heals = evsOf(sim.drainEvents(), 'heal').filter((e) => e.targetId === hero.id && e.sourceId === hero.id);
    expect(heals.length).toBeGreaterThanOrEqual(1);
    const big = Math.max(...heals.map((h) => h.amount));
    expect(big).toBeGreaterThanOrEqual(Math.round(hero.maxHp * 0.02));
  });

  it('Lianpo: taking damage builds 战意 stacks (armor/MR +3% each, max 5, 5s); R channel is CC-immune', () => {
    const sim = makeSim({ playerHeroId: 'lianpo', playerRole: 'support', playerArcana: 'guardian' });
    const { hero, enemy } = makeDummy(sim, 5);
    const armor0 = hero.stats.armor;
    const mr0 = hero.stats.magicResist;
    for (let i = 0; i < 5; i++) {
      sim.dealDamage(enemy, hero, 50, { damageType: 'true' });
      sim.debugAdvance(0.02);
    }
    expect(hero.passiveStacks).toBe(5);
    expect(hero.stats.armor).toBeCloseTo(armor0 * 1.15, 3);
    expect(hero.stats.magicResist).toBeCloseTo(mr0 * 1.15, 3);
    // sixth hit does not exceed 5 stacks
    sim.dealDamage(enemy, hero, 50, { damageType: 'true' });
    expect(hero.passiveStacks).toBe(5);
    // stacks expire after 5s without taking damage
    sim.debugAdvance(5.2);
    expect(hero.passiveStacks).toBe(0);
    expect(hero.stats.armor).toBeCloseTo(armor0, 3);
    // R channel: cannot be interrupted by control
    sim.debugResetCooldowns(hero.id);
    expect(sim.castSkill(hero.id, 3, { x: 0, z: -22 })).toBe(true);
    sim.debugAdvance(0.15);
    expect(hero.channel?.skillId).toBe('lianpo_r');
    expect(sim.applyStatus(hero, { kind: 'stun', duration: 1, sourceId: enemy.id, key: 'test' })).toBeNull();
    expect(sim.applyStatus(hero, { kind: 'knockup', duration: 1, sourceId: enemy.id, key: 'test2' })).toBeNull();
    sim.debugAdvance(2.0);
    expect(hero.channel).toBeNull();
  });

  it('Caiwenji: taking damage heals the lowest-HP nearby ally (6s cooldown); Q/R heal and shield allies', () => {
    const sim = makeSim({ playerHeroId: 'caiwenji', playerRole: 'support', playerArcana: 'support' });
    const hero = sim.getPlayer();
    const ally = sim.getAllyHeroes('blue').find((h) => !h.isPlayer)!;
    const enemy = sim.getEnemyHeroes('blue')[0];
    sim.debugSetLevel(hero.id, 15);
    place(sim, hero.id, 0, -28);
    place(sim, ally.id, 1.2, -27.2);
    place(sim, enemy.id, 0, -20);
    sim.applyStatus(enemy, { kind: 'stun', duration: 60, sourceId: null });
    ally.hp = Math.round(ally.maxHp * 0.3);
    hero.hp = hero.maxHp;
    sim.drainEvents();
    sim.dealDamage(enemy, hero, 300, { damageType: 'true' });
    const evs = sim.drainEvents();
    const passiveHeal = evsOf(evs, 'heal').filter((e) => e.sourceId === hero.id && e.targetId === ally.id);
    expect(passiveHeal.length).toBe(1);
    const expected = (30 + 0.05 * hero.maxHp) * (1 + hero.stats.healPower);
    expect(passiveHeal[0].amount).toBeCloseTo(Math.min(expected, ally.maxHp - Math.round(ally.maxHp * 0.3)), 0);
    expect(hero.passiveCooldown).toBeGreaterThan(5.5);
    // on cooldown: a second hit does not trigger the passive
    sim.dealDamage(enemy, hero, 300, { damageType: 'true' });
    expect(evsOf(sim.drainEvents(), 'heal').filter((e) => e.sourceId === hero.id && e.targetId === ally.id)).toHaveLength(0);
    // Q heals & speeds allies; R heals, shields and reduces damage taken
    hero.mp = hero.maxMp;
    sim.debugResetCooldowns(hero.id);
    sim.drainEvents();
    expect(sim.castSkill(hero.id, 0, { x: 0, z: -28 })).toBe(true);
    const qev = sim.drainEvents();
    expect(qev.some((e) => e.type === 'heal' && e.sourceId === hero.id && e.targetId === ally.id)).toBe(true);
    expect(qev.some((e) => e.type === 'heal' && e.sourceId === hero.id && e.targetId === hero.id)).toBe(true);
    expect(ally.statuses.some((s) => s.kind === 'speed')).toBe(true);
    sim.debugAdvance(0.1);
    sim.debugResetCooldowns(hero.id);
    sim.drainEvents();
    expect(sim.castSkill(hero.id, 3, { x: 0, z: -28 })).toBe(true);
    const rev = sim.drainEvents();
    expect(rev.some((e) => e.type === 'shield' && e.sourceId === hero.id && e.targetId === ally.id)).toBe(true);
    expect(ally.shield).toBeGreaterThan(0);
    expect(hero.statuses.some((s) => s.kind === 'damageReduction')).toBe(true);
  });
});

// ===========================================================================
// 6. Minion waves, lane flow & reward sharing
// ===========================================================================

describe('minion waves & rewards', () => {
  it('first wave spawns at 10s: 3 melee + 1 ranged per lane per team, none at 0s', () => {
    const sim = makeSim();
    expect(sim.getMinions()).toHaveLength(0);
    sim.debugSetTime(MATCH.firstWaveTime - 0.1);
    sim.debugAdvance(0.25);
    expect(sim.state.wave).toBe(1);
    expect(sim.state.nextWaveTime).toBeCloseTo(MATCH.firstWaveTime + MATCH.waveInterval, 4);
    const minions = sim.getMinions();
    expect(minions).toHaveLength(24);
    expect(minions.some((m) => m.isSuper)).toBe(false);
    for (const team of ['blue', 'red'] as Team[]) {
      for (const lane of ['top', 'mid', 'bottom'] as const) {
        const group = minions.filter((m) => m.team === team && m.lane === lane);
        expect(group).toHaveLength(4);
        expect(group.filter((m) => m.minionType === 'melee')).toHaveLength(3);
        expect(group.filter((m) => m.minionType === 'ranged')).toHaveLength(1);
        expect(group.filter((m) => m.minionType === 'siege')).toHaveLength(0);
        // spawned at the lane start (not on top of each other)
        const spawn = getLaneWaypoints(lane, team)[0];
        for (const m of group) {
          expect(Math.hypot(m.pos.x - spawn.x, m.pos.z - spawn.z)).toBeLessThan(8);
          expect(m.alive).toBe(true);
          expect(m.hp).toBeGreaterThan(300);
        }
      }
    }
    const events = sim.drainEvents();
    const spawns = evsOf(events, 'minionSpawn');
    expect(spawns.some((s) => s.wave === 1)).toBe(true);
    // minion gold/xp values follow MATCH constants
    const melee = minions.find((m) => m.minionType === 'melee')!;
    expect(melee.goldValue).toBe(MATCH.minionGold.melee);
    expect(melee.xpValue).toBe(MATCH.minionXp.melee);
  });

  it('every 3rd wave includes a siege minion on every lane', () => {
    const sim = makeSim();
    sim.debugSetTime(MATCH.firstWaveTime + MATCH.waveInterval * 2 - 0.1); // 69.9 -> wave 3 at 70
    sim.debugAdvance(0.2);
    expect(sim.state.wave).toBe(3);
    const w3 = sim.getMinions().filter((m) => m.wave === 3);
    expect(w3).toHaveLength(30);
    for (const team of ['blue', 'red'] as Team[]) {
      for (const lane of ['top', 'mid', 'bottom'] as const) {
        const group = w3.filter((m) => m.team === team && m.lane === lane);
        expect(group).toHaveLength(5);
        expect(group.filter((m) => m.minionType === 'melee')).toHaveLength(3);
        expect(group.filter((m) => m.minionType === 'ranged')).toHaveLength(1);
        const siege = group.filter((m) => m.minionType === 'siege');
        expect(siege).toHaveLength(1);
        expect(siege[0].goldValue).toBe(MATCH.minionGold.siege);
        expect(siege[0].stats.maxHp).toBe(MATCH.minion.siege.hp);
      }
    }
    const evs = sim.drainEvents();
    expect(evsOf(evs, 'minionSpawn').some((s) => s.wave === 3)).toBe(true);
    expect(evsOf(evs, 'announcement').some((a) => a.text.includes('第 3 波') && a.kind === 'wave')).toBe(true);
  });

  it('minions march out of their base, fight on the lanes and draw tower fire (no stuck minions)', () => {
    const sim = makeSim();
    sim.debugAdvance(150);
    const events = sim.drainEvents();
    const deaths = evsOf(events, 'death').filter((d) => d.kind === 'minion').length;
    const shots = evsOf(events, 'towerShot').length;
    expect(deaths).toBeGreaterThan(50);
    expect(shots).toBeGreaterThan(0);
    expect(evsOf(events, 'basicAttack').filter((b) => b.minionType != null).length).toBeGreaterThan(100);
    // every living minion has left its spawn area (no one is stuck at the fountain)
    for (const m of sim.state.minions) {
      const spawn = getLaneWaypoints(m.lane, m.team as Team)[0];
      expect(Math.hypot(m.pos.x - spawn.x, m.pos.z - spawn.z)).toBeGreaterThan(8);
    }
    // towers actually took damage / shot minions at some point
    const damagedTower = sim.state.towers.some((t) => t.hp < t.maxHp || !t.alive);
    expect(damagedTower).toBe(true);
    expect(sim.state.wave).toBe(5);
  });

  it('minion kills grant gold/xp to the last hitter and shared rewards to nearby allies', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    const ally = sim.getAllyHeroes('blue').find((h) => !h.isPlayer)!;
    place(sim, hero.id, 0, -28);
    place(sim, ally.id, 2.0, -27);
    const minion = sim.debugSpawnMinion('mid', 'red')!;
    place(sim, minion.id, 0, -25.5);
    sim.applyStatus(minion, { kind: 'stun', duration: 30, sourceId: null });
    sim.drainEvents();
    const heroGold0 = hero.gold;
    const allyGold0 = ally.gold;
    const heroXp0 = hero.xp;
    const allyXp0 = ally.xp;
    sim.dealDamage(hero, minion, 99_999, { damageType: 'true' });
    expect(minion.alive).toBe(false);
    const events = sim.drainEvents();
    expect(events.some((e) => e.type === 'death' && e.unitId === minion.id && e.kind === 'minion')).toBe(true);
    const golds = evsOf(events, 'gold');
    expect(golds.find((g) => g.heroId === hero.id && g.reason === 'minion')?.amount).toBe(MATCH.minionGold.melee);
    const share = Math.floor(MATCH.minionGold.melee * MATCH.minionGoldShare);
    expect(golds.find((g) => g.heroId === ally.id && g.reason === 'minionShare')?.amount).toBe(share);
    expect(hero.gold).toBe(heroGold0 + MATCH.minionGold.melee);
    expect(ally.gold).toBe(allyGold0 + share);
    expect(hero.cs).toBe(1);
    expect(ally.cs).toBe(0);
    const xpEvents = evsOf(events, 'xp');
    const heroXpGain = xpEvents.filter((x) => x.heroId === hero.id).reduce((s, x) => s + x.amount, 0);
    const allyXpGain = xpEvents.filter((x) => x.heroId === ally.id).reduce((s, x) => s + x.amount, 0);
    expect(heroXpGain).toBeCloseTo(MATCH.minionXp.melee, 4);
    expect(allyXpGain).toBeCloseTo(Math.floor(MATCH.minionXp.melee * MATCH.minionXpShare), 4);
    expect(hero.xp).toBeGreaterThan(heroXp0);
    expect(ally.xp).toBeGreaterThan(allyXp0);
    // the kill is removed from state & getEntity
    expect(sim.getMinions().some((m) => m.id === minion.id)).toBe(false);
    expect(sim.getEntity(minion.id)).toBeUndefined();
  });

  it('passive gold income accrues 2.5 gold/s for every hero', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    const gold0 = hero.gold;
    sim.debugAdvance(20);
    expect(hero.gold).toBe(gold0 + MATCH.passiveGoldPerSec * 20);
    expect(sim.state.blueGold).toBeGreaterThanOrEqual(2500 + 5 * MATCH.passiveGoldPerSec * 20 - 2);
    // dead heroes keep earning passive gold too
    sim.debugKill(hero.id);
    const g = hero.gold;
    sim.debugAdvance(4);
    expect(hero.alive).toBe(false);
    expect(hero.gold).toBeGreaterThanOrEqual(g + 9);
  });
});

// ===========================================================================
// 7. Towers
// ===========================================================================

describe('towers', () => {
  it('sequential protection: outer -> inner -> high ground -> crystal; crystal ends the match', () => {
    const sim = makeSim();
    const top1 = sim.state.towers.find((t) => t.team === 'blue' && t.lane === 'top' && t.tier === 1)!;
    const top2 = sim.state.towers.find((t) => t.team === 'blue' && t.lane === 'top' && t.tier === 2)!;
    const top3 = sim.state.towers.find((t) => t.team === 'blue' && t.lane === 'top' && t.tier === 3)!;
    const mid2 = sim.state.towers.find((t) => t.team === 'blue' && t.lane === 'mid' && t.tier === 2)!;
    const crystal = sim.getCrystal('blue');
    expect([top1.protected, top2.protected, top3.protected, crystal.protected]).toEqual([false, true, true, true]);
    expect(mid2.protected).toBe(true);

    // protected towers cannot be damaged or targeted
    sim.drainEvents();
    sim.debugDamage(top2.id, 99_999);
    expect(top2.alive).toBe(true);
    expect(top2.hp).toBe(top2.maxHp);
    sim.debugDamage(crystal.id, 99_999);
    expect(crystal.alive).toBe(true);
    const hero = sim.getPlayer();
    place(sim, hero.id, -64, 1.5);
    sim.commandAttack(hero.id, top2.id);
    expect(hero.commandAttackTargetId).toBeNull();
    expect(sim.basicAttack(hero.id, top2.id)).toBe(false);

    // outer tower falls -> inner tower exposed
    sim.debugDamage(top1.id, 99_999);
    expect(top1.alive).toBe(false);
    expect(top1.destroyedAt).not.toBeNull();
    expect(top2.protected).toBe(false);
    expect(top3.protected).toBe(true);
    expect(crystal.protected).toBe(true);
    let evs = sim.drainEvents();
    const td = evsOf(evs, 'towerDestroyed')[0];
    expect(td).toMatchObject({ towerId: top1.id, team: 'blue', lane: 'top', tier: 1 });
    expect(evsOf(evs, 'death').some((d) => d.unitId === top1.id && d.kind === 'tower')).toBe(true);
    expect(evsOf(evs, 'announcement').some((a) => a.kind === 'tower')).toBe(true);

    // inner falls -> high ground exposed (other lanes untouched)
    sim.debugDamage(top2.id, 99_999);
    expect(top2.alive).toBe(false);
    expect(top3.protected).toBe(false);
    expect(mid2.protected).toBe(true);
    expect(crystal.protected).toBe(true);
    sim.drainEvents();

    // high ground falls -> crystal exposed
    sim.debugDamage(top3.id, 99_999);
    expect(top3.alive).toBe(false);
    expect(crystal.protected).toBe(false);
    evs = sim.drainEvents();
    expect(evsOf(evs, 'announcement').some((a) => a.kind === 'objective' && a.text.includes('水晶'))).toBe(true);
    expect(sim.state.phase).toBe('playing');

    // destroy the exposed crystal -> match ends, red wins
    sim.debugDamage(crystal.id, 99_999);
    expect(crystal.alive).toBe(false);
    expect(sim.state.phase).toBe('ended');
    expect(sim.state.winner).toBe('red');
    expect(sim.state.endReason).toBe('crystal');
    evs = sim.drainEvents();
    expect(evsOf(evs, 'crystalDestroyed')[0]).toMatchObject({ crystalId: crystal.id, team: 'blue' });
    const end = evsOf(evs, 'matchEnd')[0];
    expect(end).toMatchObject({ winner: 'red', reason: 'crystal' });
    expect(evsOf(evs, 'announcement').some((a) => a.kind === 'defeat')).toBe(true);
    expect(sim.getSnapshot().winner).toBe('red');
    // clock is frozen after the match ends
    const t = sim.state.time;
    sim.debugAdvance(5);
    expect(sim.state.time).toBe(t);
  });

  it('towers prioritize minions; enemy heroes attacking an allied hero in range draw aggro for 3s; hit damage ramps', () => {
    const sim = makeSim();
    const tower = sim.state.towers.find((t) => t.team === 'blue' && t.lane === 'top' && t.tier === 1)!;
    const redHero = sim.getHeroes('red')[0];
    const blueAlly = sim.getHeroes('blue').find((h) => !h.isPlayer)!;
    place(sim, redHero.id, -64, -19);
    place(sim, blueAlly.id, -63, -19.2);
    redHero.maxHp = 50_000;
    redHero.hp = 50_000;
    blueAlly.maxHp = 50_000;
    blueAlly.hp = 50_000;
    sim.applyStatus(redHero, { kind: 'stun', duration: 60, sourceId: null });
    sim.applyStatus(blueAlly, { kind: 'stun', duration: 60, sourceId: null });
    const minion = sim.debugSpawnMinion('top', 'red')!;
    place(sim, minion.id, -66, -17.2);
    minion.maxHp = 50_000;
    minion.hp = 50_000;
    sim.applyStatus(minion, { kind: 'stun', duration: 60, sourceId: null });
    sim.drainEvents();

    // 1. minions come first, even though an enemy hero is also in range
    sim.debugAdvance(0.25);
    expect(tower.targetId).toBe(minion.id);
    let evs = sim.drainEvents();
    const firstShots = evsOf(evs, 'towerShot');
    expect(firstShots.length).toBeGreaterThanOrEqual(1);
    expect(firstShots[0]).toMatchObject({ towerId: tower.id, targetId: minion.id, team: 'blue' });
    expect(tower.consecutiveHits).toBeGreaterThanOrEqual(1);

    // 2. red hero damages the blue ally inside tower range -> tower switches to the hero
    sim.dealDamage(redHero, blueAlly, 30, { damageType: 'true' });
    expect(tower.aggroHeroId).toBe(redHero.id);
    expect(tower.aggroTimer).toBeCloseTo(MATCH.towerAggroDuration, 3);
    sim.debugAdvance(0.15);
    expect(tower.targetId).toBe(redHero.id);
    sim.debugAdvance(2.7);
    evs = sim.drainEvents();
    const heroShots = evsOf(evs, 'towerShot').filter((s) => s.towerId === tower.id && s.targetId === redHero.id);
    const heroDmg = evsOf(evs, 'damage').filter((d) => d.skillId === 'tower' && d.targetId === redHero.id);
    expect(heroShots.length).toBeGreaterThanOrEqual(2);
    expect(heroDmg.length).toBeGreaterThanOrEqual(2);
    // ramp: 150 -> 195 -> 240 ...
    expect(heroDmg[0].rawAmount).toBeCloseTo(MATCH.tower[1].attack, 3);
    expect(heroDmg[1].rawAmount).toBeCloseTo(MATCH.tower[1].attack * 1.3, 3);
    if (heroDmg.length >= 3) expect(heroDmg[2].rawAmount).toBeCloseTo(MATCH.tower[1].attack * 1.6, 3);
    for (const d of heroDmg) expect(d.rawAmount).toBeLessThanOrEqual(MATCH.tower[1].attack * 1.9 + 1e-6);
    expect(tower.consecutiveHits).toBeGreaterThanOrEqual(2);

    // 3. after 3s without the hero hitting an ally, the tower returns to the minion
    sim.debugAdvance(0.8);
    expect(tower.aggroTimer).toBe(0);
    expect(tower.targetId).toBe(minion.id);
  });

  it('heroes can destroy an outer tower with basic attacks and earn tower gold for the team', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    const redTop1 = sim.state.towers.find((t) => t.team === 'red' && t.lane === 'top' && t.tier === 1)!;
    const redTop2 = sim.state.towers.find((t) => t.team === 'red' && t.lane === 'top' && t.tier === 2)!;
    sim.debugSetLevel(hero.id, 15);
    place(sim, hero.id, -16, -58.5);
    sim.commandAttack(hero.id, redTop1.id);
    expect(hero.commandAttackTargetId).toBe(redTop1.id);
    sim.drainEvents();
    sim.debugAdvance(16);
    expect(redTop1.alive).toBe(false);
    expect(redTop2.protected).toBe(false);
    const evs = sim.drainEvents();
    expect(evsOf(evs, 'towerDestroyed').some((t) => t.towerId === redTop1.id && t.team === 'red')).toBe(true);
    expect(evsOf(evs, 'basicAttack').filter((b) => b.sourceId === hero.id && b.targetId === redTop1.id).length).toBeGreaterThanOrEqual(5);
    const golds = evsOf(evs, 'gold');
    const killGold = golds.filter((g) => g.reason === 'tower').reduce((s, g) => s + g.amount, 0);
    const teamGold = golds.filter((g) => g.reason === 'towerTeam').reduce((s, g) => s + g.amount, 0);
    expect(killGold).toBe(MATCH.towerKillGold);
    expect(teamGold).toBe(MATCH.towerTeamGold * 4);
    // the destroyed tower no longer blocks navigation nor can be targeted again
    expect(sim.nav.blocked({ x: redTop1.pos.x, z: redTop1.pos.z }, 0.8)).toBe(false);
    expect(sim.canBasicAttackTarget(hero, redTop1)).toBe(false);
    // after the tower falls, the hero's attack order clears itself and the inner tower is now targetable
    expect(sim.canBasicAttackTarget(hero, redTop2)).toBe(true);
  });
});

// ===========================================================================
// 8. Jungle & bosses
// ===========================================================================

describe('jungle & bosses', () => {
  it('camps spawn at 20s, river bosses at 60s, and all 10 camps stay in state', () => {
    const sim = makeSim();
    sim.debugAdvance(20.1);
    let monsters = sim.getMonsters();
    expect(monsters).toHaveLength(10);
    expect(monsters.filter((m) => m.alive && m.active)).toHaveLength(8);
    const bosses = monsters.filter((m) => m.isBoss);
    expect(bosses).toHaveLength(2);
    expect(bosses.every((b) => !b.alive && !b.active)).toBe(true);
    expect(monsters.some((m) => m.buffReward === 'blue')).toBe(true);
    expect(monsters.some((m) => m.buffReward === 'red')).toBe(true);
    expect(sim.drainEvents().filter((e) => e.type === 'monsterSpawn')).toHaveLength(8);

    sim.debugSetTime(MATCH.firstBossTime - 0.1);
    sim.debugAdvance(0.3);
    monsters = sim.getMonsters();
    expect(monsters.filter((m) => m.alive && m.active)).toHaveLength(10);
    const spawned = evsOf(sim.drainEvents(), 'monsterSpawn');
    expect(spawned.some((m) => m.monsterType === 'tyrant')).toBe(true);
    expect(spawned.some((m) => m.monsterType === 'overlord')).toBe(true);
    expect(sim.getSnapshot().bosses.tyrant.alive).toBe(true);
    expect(sim.getSnapshot().bosses.overlord.alive).toBe(true);
    // bosses are immune to hard control but can be slowed
    const tyrant = monsters.find((m) => m.monsterType === 'tyrant')!;
    expect(sim.applyStatus(tyrant, { kind: 'stun', duration: 2, sourceId: null, key: 'test' })).toBeNull();
    expect(sim.applyStatus(tyrant, { kind: 'knockup', duration: 2, sourceId: null, key: 'test2' })).toBeNull();
    expect(sim.applyStatus(tyrant, { kind: 'slow', duration: 2, value: 0.3, sourceId: null, key: 'test3' })).not.toBeNull();
  });

  it('killing a buff camp grants gold/xp + the red/blue buff to the killer and schedules a respawn', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    sim.debugSetLevel(hero.id, 5);
    const buffCamp = sim.debugSpawnMonster('blue-blueBuff')!;
    place(sim, hero.id, buffCamp.pos.x, buffCamp.pos.z + 3);
    sim.drainEvents();
    const gold0 = hero.gold;
    sim.debugDamage(buffCamp.id, 99_999);
    expect(buffCamp.alive).toBe(false);
    expect(buffCamp.active).toBe(false);
    expect(buffCamp.respawnTimer).toBeCloseTo(MATCH.campRespawn.blueBuff, 3);
    expect(buffCamp.nextSpawnTime).toBeCloseTo(sim.state.time + MATCH.campRespawn.blueBuff, 3);
    const evs = sim.drainEvents();
    const killed = evsOf(evs, 'monsterKilled')[0];
    expect(killed).toMatchObject({ monsterType: 'blueBuff', team: 'blue', killerId: hero.id });
    const golds = evsOf(evs, 'gold').filter((g) => g.heroId === hero.id);
    expect(golds.find((g) => g.reason === 'monster')?.amount).toBe(MATCH.campGold.blueBuff);
    expect(hero.gold).toBe(gold0 + MATCH.campGold.blueBuff);
    expect(evsOf(evs, 'xp').some((x) => x.heroId === hero.id && Math.abs(x.amount - MATCH.campXp.blueBuff) < 1e-6)).toBe(true);
    expect(sim.hasBuff(hero, 'blueBuff')).toBe(true);
    const buff = hero.buffs.find((b) => b.id === 'blueBuff')!;
    expect(buff.duration).toBe(MATCH.blueBuffDuration);
    expect(buff.remaining).toBeCloseTo(MATCH.blueBuffDuration, 3);
    // 20% CDR from blue buff
    expect(hero.stats.cooldownReduction).toBeGreaterThanOrEqual(0.2);
    expect(evsOf(evs, 'buff').some((b) => b.heroId === hero.id && b.buffId === 'blueBuff')).toBe(true);
    // respawn: after the timer, the camp comes back at full HP
    place(sim, hero.id, 0, -28); // step away so the respawned camp does not aggro
    buffCamp.nextSpawnTime = sim.state.time + 0.15;
    sim.drainEvents();
    sim.debugAdvance(0.35);
    expect(buffCamp.alive).toBe(true);
    expect(buffCamp.active).toBe(true);
    expect(buffCamp.hp).toBe(buffCamp.maxHp);
    expect(evsOf(sim.drainEvents(), 'monsterSpawn').some((m) => m.monsterId === buffCamp.id)).toBe(true);
  });

  it('red buff adds +15% AD and burns basic-attack targets for 3s (20 + 5% AD per second)', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    sim.debugSetLevel(hero.id, 5);
    const adBefore = hero.stats.attackDamage;
    const redCamp = sim.debugSpawnMonster('red-redBuff')!;
    place(sim, hero.id, redCamp.pos.x + 3, redCamp.pos.z);
    sim.debugDamage(redCamp.id, 99_999);
    expect(sim.hasBuff(hero, 'redBuff')).toBe(true);
    expect(hero.stats.attackDamage).toBeCloseTo(adBefore * 1.15, 3);
    // attack a dummy with the red buff
    const enemy = sim.getEnemyHeroes('blue')[0];
    place(sim, hero.id, 0, -28);
    place(sim, enemy.id, 0, -26);
    sim.applyStatus(enemy, { kind: 'stun', duration: 60, sourceId: null });
    enemy.maxHp = 1_000_000;
    enemy.hp = 1_000_000;
    sim.debugResetCooldowns(hero.id);
    sim.drainEvents();
    expect(sim.basicAttack(hero.id, enemy.id)).toBe(true);
    let evs = sim.drainEvents();
    const burn = enemy.statuses.find((s) => s.kind === 'burn');
    expect(burn).toBeDefined();
    expect(burn!.tickDamage).toBeGreaterThan(20);
    expect(burn!.remaining).toBeCloseTo(3, 3);
    sim.debugResetCooldowns(hero.id); // no more auto attacks during the burn ticks? hero would auto attack; keep it busy:
    sim.stop(hero.id);
    sim.debugAdvance(3.15);
    evs = sim.drainEvents();
    const burnTicks = evsOf(evs, 'damage').filter((d) => d.skillId === 'redBuff' && d.sourceId === hero.id);
    expect(burnTicks.length).toBeGreaterThanOrEqual(3);
    expect(burnTicks.every((d) => d.damageType === 'physical')).toBe(true);
  });

  it('tyrant kill: 320 gold + 220 xp to killer, 120 gold to each teammate, team buff 70s (+12% dmg, +8% MS)', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    sim.debugSetLevel(hero.id, 5);
    const tyrant = sim.debugSpawnMonster('tyrant')!;
    place(sim, hero.id, tyrant.pos.x, tyrant.pos.z - 3);
    const ms0 = hero.stats.moveSpeed;
    sim.drainEvents();
    sim.debugDamage(tyrant.id, 99_999);
    expect(tyrant.alive).toBe(false);
    expect(tyrant.respawnTimer).toBeCloseTo(MATCH.campRespawn.tyrant, 3);
    const evs = sim.drainEvents();
    const golds = evsOf(evs, 'gold');
    expect(golds.filter((g) => g.reason === 'monster' && g.heroId === hero.id)[0].amount).toBe(MATCH.bossKillGold);
    const teamGolds = golds.filter((g) => g.reason === 'bossTeam');
    expect(teamGolds).toHaveLength(4);
    expect(teamGolds.every((g) => g.amount === MATCH.bossTeamGold)).toBe(true);
    expect(evsOf(evs, 'xp').some((x) => x.heroId === hero.id && Math.abs(x.amount - MATCH.bossKillXp) < 1e-6)).toBe(true);
    for (const h of sim.getAllyHeroes('blue')) {
      expect(sim.hasBuff(h, 'tyrant'), `${h.heroId} should have tyrant buff`).toBe(true);
    }
    for (const h of sim.getEnemyHeroes('blue')) expect(sim.hasBuff(h, 'tyrant')).toBe(false);
    expect(hero.stats.damageDealtPct).toBeCloseTo(0.12, 5);
    expect(hero.stats.moveSpeed).toBeCloseTo(ms0 * 1.08, 3);
    expect(sim.state.teamBuffs.blue.tyrant).toBeGreaterThan(69);
    expect(sim.state.teamBuffs.red.tyrant).toBe(0);
    expect(evsOf(evs, 'monsterKilled')[0]).toMatchObject({ monsterType: 'tyrant', team: 'blue' });
    expect(evsOf(evs, 'announcement').some((a) => a.kind === 'boss' && a.text.includes('暴君'))).toBe(true);
    // buff runs out after 70s
    const hpBefore = hero.stats.maxHp;
    sim.debugAdvance(70.2);
    expect(sim.hasBuff(hero, 'tyrant')).toBe(false);
    expect(hero.stats.damageDealtPct).toBeCloseTo(0, 5);
    expect(hero.stats.maxHp).toBe(hpBefore);
    void hpBefore;
  });

  it('overlord kill grants the team buff and spawns 2 waves of super minions on all three lanes', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    sim.debugSetLevel(hero.id, 5);
    const overlord = sim.debugSpawnMonster('overlord')!;
    place(sim, hero.id, overlord.pos.x, overlord.pos.z + 3);
    sim.drainEvents();
    sim.debugDamage(overlord.id, 99_999);
    expect(overlord.alive).toBe(false);
    let evs = sim.drainEvents();
    for (const h of sim.getAllyHeroes('blue')) expect(sim.hasBuff(h, 'overlord')).toBe(true);
    expect(hero.stats.damageTakenPct).toBeCloseTo(0.1, 5);
    expect(hero.stats.damageDealtPct).toBeCloseTo(0.1, 5);
    expect(evsOf(evs, 'announcement').some((a) => a.kind === 'boss' && a.text.includes('主宰'))).toBe(true);

    // first wave at +2s
    sim.debugAdvance(2.2);
    let supers = sim.getMinions().filter((m) => m.isSuper);
    expect(supers).toHaveLength(3);
    expect(new Set(supers.map((s) => s.lane)).size).toBe(3);
    expect(supers.every((s) => s.team === 'blue' && s.alive)).toBe(true);
    expect(supers[0].stats.maxHp).toBe(MATCH.minion.super.hp);

    // second wave at +14s (12s later); total spawned super minions >= 6
    sim.debugAdvance(12.3);
    supers = sim.getMinions().filter((m) => m.isSuper);
    expect(supers.length).toBeGreaterThanOrEqual(3);
    evs = sim.drainEvents();
    const superAnnouncements = evsOf(evs, 'announcement').filter((a) => a.text.includes('主宰先锋'));
    expect(superAnnouncements.length).toBeGreaterThanOrEqual(1);
    const totalSpawned = supers.length; // at least the second wave is alive
    expect(totalSpawned).toBeGreaterThanOrEqual(3);
  });

  it('bosses aggro attackers, slam the ground periodically and hurt heroes in the zone', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    sim.debugSetLevel(hero.id, 15);
    const tyrant = sim.debugSpawnMonster('tyrant')!;
    place(sim, hero.id, tyrant.pos.x, tyrant.pos.z - 3);
    sim.commandAttack(hero.id, tyrant.id);
    sim.drainEvents();
    sim.debugAdvance(4.8);
    const evs = sim.drainEvents();
    expect(tyrant.aggroTargetId).toBe(hero.id);
    expect(evsOf(evs, 'aoe').some((a) => a.skillId === 'boss_slam' && a.sourceId === tyrant.id && a.radius === MATCH.bossSlamRadius)).toBe(true);
    const slams = evsOf(evs, 'damage').filter((d) => d.skillId === 'boss_slam' && d.sourceId === tyrant.id);
    expect(slams.length).toBeGreaterThanOrEqual(1);
    expect(slams[0].targetId).toBe(hero.id);
    expect(hero.hp).toBeLessThan(hero.maxHp);
    expect(evsOf(evs, 'basicAttack').some((b) => b.sourceId === tyrant.id && b.targetId === hero.id)).toBe(true);
    // hero damage triggered monster aggro
    expect(tyrant.hp).toBeLessThan(tyrant.maxHp);
  });

  it('monsters leash back home, regenerate and reset when the target runs away', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    sim.debugSetLevel(hero.id, 15);
    const boar = sim.debugSpawnMonster('blue-boar')!;
    place(sim, hero.id, boar.pos.x + 2, boar.pos.z);
    sim.commandAttack(hero.id, boar.id);
    sim.debugAdvance(1.2);
    expect(boar.aggroTargetId).toBe(hero.id);
    const hpAfterFight = boar.hp;
    expect(hpAfterFight).toBeLessThan(boar.maxHp);
    // run away
    sim.stop(hero.id);
    sim.commandMove(hero.id, { x: 20, z: 45 });
    sim.debugAdvance(10);
    expect(boar.aggroTargetId).toBeNull();
    expect(boar.alive).toBe(true);
    expect(boar.hp).toBe(boar.maxHp);
    expect(Math.hypot(boar.pos.x - boar.homePos.x, boar.pos.z - boar.homePos.z)).toBeLessThan(2.6);
  });
});

// ===========================================================================
// 9. Items
// ===========================================================================

describe('items', () => {
  it('buying checks gold and slots, applies stats and emits events; selling refunds 60% and reverts stats', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    const ms0 = hero.stats.moveSpeed;
    sim.drainEvents();
    expect(sim.buyItem(hero.id, 'boots')).toBe(true);
    expect(hero.gold).toBe(0);
    expect(hero.stats.moveSpeed).toBeCloseTo(ms0 + 0.6, 4);
    let evs = sim.drainEvents();
    expect(evsOf(evs, 'itemBought')[0]).toMatchObject({ heroId: hero.id, itemId: 'boots' });
    expect(evsOf(evs, 'gold').some((g) => g.amount === -500 && g.reason === 'buy' && g.total === 0)).toBe(true);
    // not enough gold
    expect(sim.buyItem(hero.id, 'ironSword')).toBe(false);
    expect(hero.items[1]).toBeNull();
    // unknown item
    expect(sim.buyItem(hero.id, 'nope' as never)).toBe(false);

    sim.debugAddGold(hero.id, 5000);
    const ad0 = hero.stats.attackDamage;
    const hp0 = hero.hp;
    const maxHp0 = hero.maxHp;
    expect(sim.buyItem(hero.id, 'ironSword')).toBe(true);
    expect(hero.stats.attackDamage).toBeCloseTo(ad0 + 20, 4);
    expect(sim.buyItem(hero.id, 'ruby')).toBe(true);
    expect(hero.maxHp).toBeCloseTo(maxHp0 + 350, 3);
    expect(hero.hp).toBeCloseTo(hp0 + 350, 3);
    expect(sim.buyItem(hero.id, 'sapphire')).toBe(true);
    expect(hero.maxMp).toBeGreaterThan(0);
    const armor0 = hero.stats.armor;
    expect(sim.buyItem(hero.id, 'clothArmor')).toBe(true);
    expect(hero.stats.armor).toBeCloseTo(armor0 + 30, 4);
    const mr0 = hero.stats.magicResist;
    expect(sim.buyItem(hero.id, 'cloak')).toBe(true);
    expect(hero.stats.magicResist).toBeCloseTo(mr0 + 30, 4);
    expect(hero.items.filter(Boolean)).toHaveLength(6);
    // inventory full
    expect(sim.buyItem(hero.id, 'dagger')).toBe(false);

    // sell slot 2 (ruby): 60% refund, max HP reverts, item removed
    const goldBefore = hero.gold;
    const maxHpBefore = hero.maxHp;
    sim.drainEvents();
    expect(sim.sellItem(hero.id, 2)).toBe(true);
    expect(hero.gold).toBe(goldBefore + Math.floor(400 * 0.6));
    expect(hero.items[2]).toBeNull();
    expect(hero.maxHp).toBeCloseTo(maxHpBefore - 350, 3);
    evs = sim.drainEvents();
    expect(evsOf(evs, 'itemSold')[0]).toMatchObject({ heroId: hero.id, itemId: 'ruby' });
    expect(evsOf(evs, 'gold').some((g) => g.amount === 240 && g.reason === 'sell')).toBe(true);
    // invalid sale
    expect(sim.sellItem(hero.id, 2)).toBe(false);
    expect(sim.sellItem(hero.id, 99)).toBe(false);
    expect(sim.sellItem(hero.id, -1)).toBe(false);
  });

  it('Guardian Angel revives at 40% HP with a 180s cooldown; a second lethal hit kills', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    sim.debugSetLevel(hero.id, 5);
    sim.debugAddGold(hero.id, 3000);
    expect(sim.buyItem(hero.id, 'guardianAngel')).toBe(true);
    hero.hp = 100;
    sim.drainEvents();
    sim.debugDamage(hero.id, 99_999);
    expect(hero.alive).toBe(true);
    expect(hero.hp).toBeCloseTo(Math.round(hero.maxHp * 0.4), 0);
    expect(hero.itemCooldowns.guardianAngel).toBeCloseTo(180, 2);
    let evs = sim.drainEvents();
    expect(evsOf(evs, 'death').filter((d) => d.unitId === hero.id)).toHaveLength(0);
    expect(evsOf(evs, 'heal').some((h) => h.targetId === hero.id && h.amount >= Math.round(hero.maxHp * 0.4))).toBe(true);
    // on cooldown: dies for real
    sim.debugDamage(hero.id, 99_999);
    expect(hero.alive).toBe(false);
    expect(hero.respawnTimer).toBeCloseTo(MATCH.respawnTime(hero.level), 2);
    evs = sim.drainEvents();
    expect(evsOf(evs, 'death').some((d) => d.unitId === hero.id && d.kind === 'hero')).toBe(true);
    // cooldown ticks down
    sim.debugAdvance(2);
    expect(hero.itemCooldowns.guardianAngel).toBeCloseTo(178, 1);
  });

  it('Blade of Exile keeps the hero at 1 HP and grants 1s of invulnerability (120s cooldown)', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    sim.debugSetLevel(hero.id, 5);
    sim.debugAddGold(hero.id, 2500);
    expect(sim.buyItem(hero.id, 'bladeOfExile')).toBe(true);
    hero.hp = 100;
    sim.drainEvents();
    sim.debugDamage(hero.id, 99_999);
    expect(hero.alive).toBe(true);
    expect(hero.hp).toBe(1);
    expect(hero.itemCooldowns.bladeOfExile).toBeCloseTo(120, 2);
    const inv = hero.statuses.find((s) => s.kind === 'invulnerable');
    expect(inv).toBeDefined();
    expect(inv!.remaining).toBeCloseTo(1, 2);
    let evs = sim.drainEvents();
    expect(evsOf(evs, 'status').some((s) => s.targetId === hero.id && s.kind === 'invulnerable')).toBe(true);
    // invulnerable: next hit is fully blocked
    sim.debugDamage(hero.id, 99_999);
    expect(hero.alive).toBe(true);
    expect(hero.hp).toBe(1);
    // after 1s the invulnerability ends and a hit kills
    sim.debugAdvance(1.1);
    expect(hero.statuses.some((s) => s.kind === 'invulnerable')).toBe(false);
    sim.debugDamage(hero.id, 99_999);
    expect(hero.alive).toBe(false);
  });

  it('Rabadon multiplies total AP by 1.25; Void Staff gives 30% magic pen; Holy Grail adds CDR & mana regen', () => {
    const sim = makeSim({ playerHeroId: 'daji', playerRole: 'mid', playerArcana: 'arcane' });
    const hero = sim.getPlayer();
    sim.debugSetLevel(hero.id, 15);
    expect(hero.stats.abilityPower).toBeCloseTo(45, 5);
    sim.debugAddGold(hero.id, 20000);
    expect(sim.buyItem(hero.id, 'rabadon')).toBe(true);
    expect(hero.stats.abilityPower).toBeCloseTo((45 + 150) * 1.25, 4);
    expect(sim.buyItem(hero.id, 'voidStaff')).toBe(true);
    expect(hero.stats.abilityPower).toBeCloseTo((45 + 150 + 110) * 1.25, 4);
    expect(hero.stats.magicPen).toBeCloseTo(0.3, 5);
    expect(sim.buyItem(hero.id, 'holyGrail')).toBe(true);
    expect(hero.stats.abilityPower).toBeCloseTo((45 + 150 + 110 + 70) * 1.25, 4);
    expect(hero.stats.cooldownReduction).toBeCloseTo(0.15 + 0.08, 5); // arcane 8% + holy grail 15%
    expect(hero.stats.mpRegen).toBeGreaterThanOrEqual(2);
    // 30% magic pen on a 600 MR target behaves like 420 MR: 600/(600+420)
    const enemy = sim.getEnemyHeroes('blue')[0];
    enemy.stats.magicResist = 600;
    enemy.hp = 1_000_000;
    enemy.maxHp = 1_000_000;
    const dmg = sim.dealDamage(hero, enemy, 600, { damageType: 'magic' });
    // Daji's skills apply shred but this raw call does not; 600 * 600/(600+420)
    expect(dmg.amount).toBeCloseTo(600 * (600 / (600 + 420)), 3);
  });

  it('Echo Staff triggers an 8% AP magic echo when a skill hits', () => {
    const sim = makeSim({ playerHeroId: 'daji', playerRole: 'mid', playerArcana: 'arcane' });
    const hero = sim.getPlayer();
    sim.debugAddGold(hero.id, 3000);
    expect(sim.buyItem(hero.id, 'echoStaff')).toBe(true);
    const { enemy } = makeDummyFor(sim, hero, 6);
    sim.debugResetCooldowns(hero.id);
    sim.drainEvents();
    expect(sim.castSkill(hero.id, 0, { x: enemy.pos.x, z: enemy.pos.z }, enemy.id)).toBe(true);
    sim.debugAdvance(0.8);
    const evs = sim.drainEvents();
    const echo = evsOf(evs, 'damage').filter((d) => d.skillId === 'echoStaff' && d.sourceId === hero.id);
    expect(echo.length).toBeGreaterThanOrEqual(1);
    expect(echo[0].damageType).toBe('magic');
    expect(echo[0].isSkill).toBe(false);
    expect(echo[0].amount).toBeGreaterThan(0);
    expect(evsOf(evs, 'aoe').some((a) => a.skillId === 'echoStaff' && a.sourceId === hero.id)).toBe(true);
    // internal cooldown prevents one echo per projectile tick
    expect(echo.length).toBeLessThanOrEqual(2);
  });

  it('Lightning Dagger chains 80 (+30% AD) magic damage to nearby enemies on every 3rd basic attack', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    sim.debugSetLevel(hero.id, 15);
    sim.debugAddGold(hero.id, 2000);
    expect(sim.buyItem(hero.id, 'lightningDagger')).toBe(true);
    const { enemy } = makeDummy(sim, 2.0);
    sim.debugResetCooldowns(hero.id);
    const perAttack: number[] = [];
    for (let i = 0; i < 4; i++) {
      sim.drainEvents();
      expect(sim.basicAttack(hero.id, enemy.id)).toBe(true);
      sim.debugAdvance(0.02);
      const evs = sim.drainEvents();
      perAttack.push(evsOf(evs, 'damage').filter((d) => d.skillId === 'lightningDagger' && d.sourceId === hero.id).length);
      sim.debugResetCooldowns(hero.id);
      sim.stop(hero.id); // avoid auto attacks consuming extra counter steps
    }
    expect(perAttack[0]).toBe(0);
    expect(perAttack[1]).toBe(0);
    expect(perAttack[2]).toBeGreaterThanOrEqual(1);
  });

  it('Bloodweeper lifesteal heals 15% of physical damage; Siege Breaker adds 20% vs targets below 50% HP', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    sim.debugSetLevel(hero.id, 15);
    const { enemy } = makeDummy(sim, 2.0);

    // Siege Breaker compare
    enemy.hp = Math.floor(enemy.maxHp * 0.45);
    const hit0 = sim.dealDamage(hero, enemy, 1000, { damageType: 'physical' });
    sim.debugAddGold(hero.id, 5000);
    expect(sim.buyItem(hero.id, 'siegeBreaker')).toBe(true);
    enemy.hp = Math.floor(enemy.maxHp * 0.45);
    const hit1 = sim.dealDamage(hero, enemy, 1000, { damageType: 'physical' });
    expect(hit1.amount).toBeCloseTo(hit0.amount * 1.2, 2);
    // no bonus above 50%
    enemy.hp = Math.floor(enemy.maxHp * 0.8);
    const hit2 = sim.dealDamage(hero, enemy, 1000, { damageType: 'physical' });
    expect(hit2.amount).toBeCloseTo(hit0.amount, 2);

    // Lifesteal
    expect(sim.buyItem(hero.id, 'bloodweeper')).toBe(true);
    hero.hp = Math.round(hero.maxHp * 0.3);
    sim.drainEvents();
    enemy.hp = Math.floor(enemy.maxHp * 0.8);
    const res = sim.dealDamage(hero, enemy, 1000, { damageType: 'physical' });
    const evs = sim.drainEvents();
    const heal = evsOf(evs, 'heal').find((h) => h.sourceId === hero.id && h.targetId === hero.id);
    expect(heal).toBeDefined();
    expect(heal!.amount).toBeCloseTo(res.amount * hero.stats.lifesteal, 1);
    expect(hero.hp).toBeGreaterThan(Math.round(hero.maxHp * 0.3));
    // no lifesteal from magic damage
    hero.hp = Math.round(hero.maxHp * 0.3);
    sim.drainEvents();
    sim.dealDamage(hero, enemy, 1000, { damageType: 'magic' });
    expect(evsOf(sim.drainEvents(), 'heal').filter((h) => h.sourceId === hero.id && h.targetId === hero.id)).toHaveLength(0);
  });

  it('Guardian Glory gives a +20 armor/MR aura to nearby allies; Warmog regenerates 1% max HP/s out of combat', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    const ally = sim.getAllyHeroes('blue').find((h) => !h.isPlayer)!;
    sim.debugSetLevel(ally.id, 5);
    place(sim, hero.id, 0, -28);
    place(sim, ally.id, 1.5, -27);
    sim.debugAdvance(0.05);
    const allyArmor0 = ally.stats.armor;
    const allyMr0 = ally.stats.magicResist;
    sim.debugAddGold(hero.id, 2500);
    expect(sim.buyItem(hero.id, 'guardianGlory')).toBe(true);
    sim.debugAdvance(0.05);
    expect(ally.stats.armor).toBeCloseTo(allyArmor0 + 20, 4);
    expect(ally.stats.magicResist).toBeCloseTo(allyMr0 + 20, 4);
    // out of range -> aura drops
    place(sim, ally.id, 20, -40);
    sim.debugAdvance(0.05);
    expect(ally.stats.armor).toBeCloseTo(allyArmor0, 4);
    expect(ally.stats.magicResist).toBeCloseTo(allyMr0, 4);
    // the holder still buffs herself
    expect(hero.stats.armor).toBeGreaterThan(HEROES.arthur.stats.base.armor + 60);

    // Warmog: out-of-combat regeneration starts 3s after the last combat action
    const sim2 = makeSim({ playerHeroId: 'houyi', playerRole: 'adc', playerArcana: 'crit' });
    const h2 = sim2.getPlayer();
    place(sim2, h2.id, 0, -28);
    sim2.debugAddGold(h2.id, 2000);
    expect(sim2.buyItem(h2.id, 'warmog')).toBe(true);
    expect(h2.stats.hpRegen).toBeGreaterThanOrEqual(HEROES.houyi.stats.base.hpRegen + 20);
    const regen = h2.stats.hpRegen;
    const warmogPct = 0.01;
    h2.hp = 1000;
    h2.mp = h2.maxMp;
    // mark combat at t=0 (self-inflicted true damage of 1)
    sim2.dealDamage(h2, h2, 1, { damageType: 'true' });
    expect(h2.hp).toBeCloseTo(999, 5);
    sim2.debugAdvance(2.5);
    // 2.5s after combat: only base hp regen, no warmog yet
    expect(h2.hp - 999).toBeCloseTo(regen * 2.5, 0);
    sim2.debugAdvance(1.5); // t=4.0: warmog active from t=3.0 for 1s
    const gain = h2.hp - 999;
    expect(gain).toBeCloseTo(regen * 4 + warmogPct * h2.maxHp * 1.0, 0);
  });
});

// ===========================================================================
// 10. Kills, assists, respawn, recall, match flow & timestep
// ===========================================================================

describe('kills, assists & respawn', () => {
  it('hero kill grants gold/xp, first blood, assist credit, kill event and starts the respawn timer', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    const ally = sim.getAllyHeroes('blue').find((h) => !h.isPlayer)!;
    const victim = sim.getEnemyHeroes('blue')[0];
    place(sim, hero.id, 0, -28);
    place(sim, ally.id, 2, -27.5);
    place(sim, victim.id, 0, -23);
    sim.debugSetLevel(hero.id, 3);
    sim.debugSetLevel(ally.id, 3);
    sim.applyStatus(victim, { kind: 'stun', duration: 60, sourceId: null });
    sim.drainEvents();
    // ally damages the victim first -> assist credit
    sim.dealDamage(ally, victim, 200, { damageType: 'true' });
    sim.debugAdvance(0.05);
    sim.drainEvents();
    const killGold = MATCH.heroKillGold(victim.level);
    const killXp = MATCH.heroKillXp(victim.level);
    const goldBefore = hero.gold;
    const allyGoldBefore = ally.gold;
    const res = sim.dealDamage(hero, victim, 99_999, { damageType: 'true' });
    expect(res.killed).toBe(true);
    expect(victim.alive).toBe(false);
    expect(victim.hp).toBe(0);
    expect(victim.deaths).toBe(1);
    expect(hero.kills).toBe(1);
    expect(ally.assists).toBe(1);
    expect(sim.state.blueKills).toBe(1);
    expect(sim.state.redKills).toBe(0);
    expect(sim.state.firstBlood).toBe(true);
    const evs = sim.drainEvents();
    const kill = evsOf(evs, 'kill')[0];
    expect(kill).toMatchObject({
      killerId: hero.id,
      victimId: victim.id,
      killerHeroId: 'arthur',
      victimHeroId: victim.heroId,
      firstBlood: true,
      streak: 1,
      team: 'blue',
      killerName: '亚瑟',
      victimName: victim.name,
    });
    const assistGold = Math.floor(killGold * MATCH.assistGoldShare);
    expect(evsOf(evs, 'assist')).toEqual([{ type: 'assist', time: sim.state.time, heroId: ally.id, victimId: victim.id, gold: assistGold }]);
    const golds = evsOf(evs, 'gold');
    expect(golds.find((g) => g.heroId === hero.id && g.reason === 'kill')?.amount).toBe(killGold);
    expect(golds.find((g) => g.heroId === ally.id && g.reason === 'assist')?.amount).toBe(assistGold);
    expect(hero.gold).toBe(goldBefore + killGold);
    expect(ally.gold).toBe(allyGoldBefore + assistGold);
    expect(hero.xp).toBeCloseTo(killXp, 4);
    expect(evsOf(evs, 'death').some((d) => d.unitId === victim.id && d.kind === 'hero' && d.heroId === victim.heroId)).toBe(true);
    expect(evsOf(evs, 'announcement').some((a) => a.kind === 'firstBlood')).toBe(true);
    expect(evsOf(evs, 'sfx').some((s) => s.name === 'firstBlood')).toBe(true);
    expect(victim.respawnTimer).toBeCloseTo(MATCH.respawnTime(victim.level), 3);
    // assist xp is also credited
    expect(ally.xp).toBeGreaterThan(0);
    // respawn timing: still dead after 3s, back at spawn after the timer
    sim.debugAdvance(3);
    expect(victim.alive).toBe(false);
    expect(victim.respawnTimer).toBeCloseTo(MATCH.respawnTime(victim.level) - 3, 1);
    sim.debugAdvance(victim.respawnTimer + 0.25);
    expect(victim.alive).toBe(true);
    expect(victim.hp).toBe(victim.maxHp);
    expect(victim.mp).toBe(victim.maxMp);
    expect(victim.deaths).toBe(1);
    const spawn = getSpawnPoint('red', victim.slot);
    expect(Math.hypot(victim.pos.x - spawn.x, victim.pos.z - spawn.z)).toBeLessThan(0.05);
    const rsp = evsOf(sim.drainEvents(), 'respawn');
    expect(rsp.some((r) => r.unitId === victim.id)).toBe(true);
    // second kill: no first blood, streak grows, no stale assist from the first death
    place(sim, victim.id, 0, -23);
    sim.applyStatus(victim, { kind: 'stun', duration: 60, sourceId: null });
    sim.drainEvents();
    expect(sim.dealDamage(hero, victim, 99_999, { damageType: 'true' }).killed).toBe(true);
    const evs2 = sim.drainEvents();
    const kill2 = evsOf(evs2, 'kill')[0];
    expect(kill2.firstBlood).toBe(false);
    expect(kill2.streak).toBe(2);
    expect(hero.kills).toBe(2);
    expect(sim.state.blueKills).toBe(2);
    expect(evsOf(evs2, 'assist')).toHaveLength(0);
    expect(ally.assists).toBe(1);
  });

  it('a hero killed by a tower grants no hero kill but still shows the kill feed', () => {
    const sim = makeSim();
    const victim = sim.getAllyHeroes('blue').find((h) => !h.isPlayer)!;
    sim.debugSetLevel(victim.id, 3);
    victim.hp = 30;
    sim.drainEvents();
    // red outer top tower shoots a low-HP blue hero standing in range
    place(sim, victim.id, -16, -60);
    sim.debugAdvance(0.4);
    expect(victim.alive).toBe(false);
    const evs = sim.drainEvents();
    const kill = evsOf(evs, 'kill')[0];
    expect(kill.firstBlood).toBe(true);
    expect(kill.killerHeroId).toBeUndefined();
    expect(kill.killerName).toBeTruthy();
    expect(evsOf(evs, 'assist')).toHaveLength(0);
    // the player is on blue: blueKills should not increase for a tower kill
    expect(sim.state.blueKills).toBe(0);
    expect(sim.state.redKills).toBe(0);
  });
});

describe('recall & fountain', () => {
  it('recall channels 4s, is cancelled by movement or damage, then teleports home; fountain heals', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    const enemy = sim.getEnemyHeroes('blue')[0];
    sim.debugSetLevel(hero.id, 15);
    place(sim, hero.id, 0, -28);
    sim.debugAdvance(0.05);
    hero.hp = 100;
    hero.mp = 0;
    sim.drainEvents();
    sim.startRecall(hero.id);
    expect(hero.recall.active).toBe(true);
    expect(hero.recall.duration).toBe(MATCH.recallDuration);
    expect(sim.drainEvents().some((e) => e.type === 'recallStart' && e.heroId === hero.id)).toBe(true);
    sim.debugAdvance(2);
    expect(hero.recall.active).toBe(true);
    expect(hero.recall.elapsed).toBeGreaterThan(1.8);
    expect(Math.hypot(hero.pos.x, hero.pos.z + 28)).toBeLessThan(0.1);
    // moving cancels the channel
    sim.commandMove(hero.id, { x: 1, z: -28 });
    expect(hero.recall.active).toBe(false);
    expect(hero.recallCooldown).toBeCloseTo(MATCH.recallCooldown, 3);
    sim.drainEvents();
    sim.startRecall(hero.id);
    expect(hero.recall.active).toBe(false); // still on cooldown
    // reset & get hit: damage cancels the channel
    sim.debugResetCooldowns(hero.id);
    sim.startRecall(hero.id);
    expect(hero.recall.active).toBe(true);
    sim.drainEvents();
    sim.dealDamage(enemy, hero, 50, { damageType: 'true' });
    expect(hero.recall.active).toBe(false);
    expect(evsOf(sim.drainEvents(), 'recallCancel')).toHaveLength(1);
    // reset & complete the channel
    sim.debugResetCooldowns(hero.id);
    sim.stop(hero.id);
    hero.hp = 100;
    hero.mp = 0;
    sim.startRecall(hero.id);
    expect(hero.recall.active).toBe(true);
    sim.drainEvents();
    sim.debugAdvance(MATCH.recallDuration + 0.15);
    expect(hero.recall.active).toBe(false);
    const spawn = getSpawnPoint('blue', hero.slot);
    expect(Math.hypot(hero.pos.x - spawn.x, hero.pos.z - spawn.z)).toBeLessThan(0.05);
    const evs = sim.drainEvents();
    expect(evs.some((e) => e.type === 'recallComplete' && e.heroId === hero.id)).toBe(true);
    expect(hero.recallCooldown).toBeGreaterThan(0);
    const hpAfterRecall = hero.hp;
    sim.debugAdvance(1);
    expect(hero.inFountain).toBe(true);
    // fountain heals 7% max HP/MP per second on top of normal regen
    expect(hero.hp).toBeGreaterThan(hpAfterRecall + 0.05 * hero.maxHp);
    expect(hero.mp).toBeGreaterThan(0.05 * hero.maxMp);
    // casting a skill cancels a new recall immediately
    sim.debugResetCooldowns(hero.id);
    sim.startRecall(hero.id);
    expect(hero.recall.active).toBe(true);
    sim.drainEvents();
    expect(sim.castSkill(hero.id, 1, { x: hero.pos.x, z: hero.pos.z })).toBe(true);
    expect(hero.recall.active).toBe(false);
    expect(evsOf(sim.drainEvents(), 'recallCancel')).toHaveLength(1);
  });
});

describe('match flow & debug helpers', () => {
  it('surrender ends the match for the other team and freezes the clock', () => {
    const sim = makeSim();
    sim.debugAdvance(3);
    sim.drainEvents();
    sim.surrender('blue');
    expect(sim.state.phase).toBe('ended');
    expect(sim.state.winner).toBe('red');
    expect(sim.state.endReason).toBe('surrender');
    const evs = sim.drainEvents();
    expect(evsOf(evs, 'surrender')).toEqual([{ type: 'surrender', time: sim.state.time, team: 'blue' }]);
    const end = evsOf(evs, 'matchEnd')[0];
    expect(end).toMatchObject({ winner: 'red', reason: 'surrender' });
    expect(end.duration).toBeCloseTo(sim.state.time, 5);
    expect(evsOf(evs, 'announcement').some((a) => a.kind === 'defeat')).toBe(true);
    const t = sim.state.time;
    sim.debugAdvance(10);
    sim.step(1 / 60);
    expect(sim.state.time).toBe(t);
    // actions after the end are ignored
    expect(sim.castSkill(sim.getPlayer().id, 0, { x: 0, z: 0 })).toBe(false);
    expect(sim.buyItem(sim.getPlayer().id, 'boots')).toBe(false);
    // further end attempts do not change the result
    sim.surrender('red');
    sim.debugWin('blue');
    expect(sim.state.winner).toBe('red');
  });

  it('20:00 sudden death removes crystal protection for both teams without ending the match', () => {
    const sim = makeSim();
    sim.debugSetTime(MATCH.suddenDeathTime - 0.3);
    expect(sim.getCrystal('blue').protected).toBe(true);
    expect(sim.getCrystal('red').protected).toBe(true);
    sim.drainEvents();
    sim.debugAdvance(0.6);
    expect(sim.state.time).toBeGreaterThanOrEqual(MATCH.suddenDeathTime);
    expect(sim.state.phase).toBe('playing');
    expect(sim.state.winner).toBeNull();
    expect(sim.getCrystal('blue').protected).toBe(false);
    expect(sim.getCrystal('red').protected).toBe(false);
    const evs = sim.drainEvents();
    expect(evsOf(evs, 'announcement').some((a) => a.text.includes('突然死亡'))).toBe(true);
    // all 18 towers are still standing; the crystals can now be attacked directly
    expect(sim.state.towers.every((t) => t.alive)).toBe(true);
    const player = sim.getPlayer();
    place(sim, player.id, 64 - 8, -64);
    expect(sim.commandAttack(player.id, sim.getCrystal('red').id)).toBeUndefined();
    expect(player.commandAttackTargetId).toBe(sim.getCrystal('red').id);
    // destroying the exposed crystal ends the match
    sim.drainEvents();
    sim.debugDamage(sim.getCrystal('red').id, 99_999);
    expect(sim.state.phase).toBe('ended');
    expect(sim.state.winner).toBe('blue');
    expect(sim.state.endReason).toBe('crystal');
    expect(evsOf(sim.drainEvents(), 'matchEnd')[0]).toMatchObject({ winner: 'blue', reason: 'crystal' });
  });

  it('debugWin destroys the enemy crystal and ends the match', () => {
    const sim = makeSim();
    sim.debugAdvance(2);
    sim.drainEvents();
    sim.debugWin('blue');
    expect(sim.state.phase).toBe('ended');
    expect(sim.state.winner).toBe('blue');
    expect(sim.state.endReason).toBe('crystal');
    const redCrystal = sim.getCrystal('red');
    expect(redCrystal.alive).toBe(false);
    expect(redCrystal.destroyedAt).not.toBeNull();
    const evs = sim.drainEvents();
    expect(evsOf(evs, 'crystalDestroyed')[0]).toMatchObject({ crystalId: redCrystal.id, team: 'red' });
    expect(evsOf(evs, 'matchEnd')[0]).toMatchObject({ winner: 'blue', reason: 'crystal' });
    expect(evsOf(evs, 'announcement').some((a) => a.kind === 'victory')).toBe(true);
    expect(evsOf(evs, 'sfx').some((s) => s.name === 'victory')).toBe(true);
    expect(sim.getSnapshot()).toMatchObject({ phase: 'ended', winner: 'blue', endReason: 'crystal' });
    // idempotent
    sim.debugWin('red');
    expect(sim.state.winner).toBe('blue');
  });

  it('debugDamage respects tower/crystal protection, kills heroes and reports through events', () => {
    const sim = makeSim();
    const hero = sim.getEnemyHeroes('blue')[0];
    sim.debugSetLevel(hero.id, 3);
    const hp0 = hero.hp;
    sim.drainEvents();
    sim.debugDamage(hero.id, 100);
    expect(hero.hp).toBeCloseTo(hp0 - 100, 4);
    expect(sim.drainEvents().some((e) => e.type === 'damage' && e.targetId === hero.id && e.amount === 100)).toBe(true);
    const inner = sim.state.towers.find((t) => t.team === 'red' && t.lane === 'mid' && t.tier === 2)!;
    sim.debugDamage(inner.id, 99_999);
    expect(inner.alive).toBe(true);
    // kill helper bypasses protection and survival passives
    sim.debugAddGold(hero.id, 2500);
    expect(sim.buyItem(hero.id, 'guardianAngel')).toBe(true);
    sim.debugKill(hero.id);
    expect(hero.alive).toBe(false);
    sim.debugKill(inner.id);
    expect(inner.alive).toBe(false);
    // dead units ignore further debug damage
    const hpDead = hero.hp;
    sim.debugDamage(hero.id, 500);
    expect(hero.hp).toBe(hpDead);
  });

  it('debugAdvance advances simulation time in fixed ticks', () => {
    const sim = makeSim();
    sim.debugAdvance(1);
    expect(sim.state.time).toBeCloseTo(1, 4);
    sim.debugAdvance(0.5);
    expect(sim.state.time).toBeCloseTo(1.5, 4);
    sim.debugAdvance(0);
    sim.debugAdvance(-3);
    expect(sim.state.time).toBeCloseTo(1.5, 4);
    // spawning schedule is driven by simulated time
    sim.debugAdvance(9);
    expect(sim.state.wave).toBe(1);
    expect(sim.state.time).toBeCloseTo(10.5, 3);
  });

  it('fixed-step stability: 1/60 and 1/30 advance exact time; large dt is clamped & subdivided', () => {
    const sim = makeSim();
    sim.step(1 / 60);
    expect(sim.state.time).toBeCloseTo(1 / 60, 6);
    sim.step(1 / 30);
    expect(sim.state.time).toBeCloseTo(1 / 20, 6);
    sim.step(1 / 30);
    expect(sim.state.time).toBeCloseTo(1 / 12, 6);
    const before = sim.state.time;
    sim.step(5);
    expect(sim.state.time - before).toBeCloseTo(0.25, 5); // clamped to 0.25s and sub-stepped
    const t = sim.state.time;
    sim.step(0);
    sim.step(-1);
    sim.step(Number.NaN);
    sim.step(Number.POSITIVE_INFINITY);
    expect(sim.state.time).toBe(t);
    // a 0.2s step is split into sub-steps but advances exactly 0.2s
    const t2 = sim.state.time;
    sim.step(0.2);
    expect(sim.state.time - t2).toBeCloseTo(0.2, 5);
  });

  it('is deterministic for a given seed and command sequence', () => {
    const run = (): MatchSimulation => {
      const sim = makeSim({ seed: 2026, playerHeroId: 'houyi', playerRole: 'adc', playerArcana: 'crit' });
      const p = sim.getPlayer();
      place(sim, p.id, -52, 52);
      sim.commandMove(p.id, { x: 0, z: 0 });
      sim.debugAdvance(3);
      sim.castSkill(p.id, 2, { x: 0, z: -4 });
      sim.debugAdvance(9.5);
      return sim;
    };
    const a = run();
    const b = run();
    expect(a.state.time).toBe(b.state.time);
    expect(a.getSnapshot()).toEqual(b.getSnapshot());
    expect(a.getPlayer().pos).toEqual(b.getPlayer().pos);
    expect(a.getPlayer().gold).toBe(b.getPlayer().gold);
  });

  it('emits tactical ping events on request', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    sim.drainEvents();
    sim.ping(hero.id, { x: 12, z: -34 }, 'attack');
    sim.ping(hero.id, { x: 0, z: 0 }, 'help');
    const pings = evsOf(sim.drainEvents(), 'ping');
    expect(pings).toHaveLength(2);
    expect(pings[0]).toMatchObject({ heroId: hero.id, pos: { x: 12, z: -34 }, kind: 'attack' });
    expect(pings[1].kind).toBe('help');
    sim.surrender('blue');
    sim.drainEvents();
    sim.ping(hero.id, { x: 0, z: 0 }, 'retreat');
    expect(evsOf(sim.drainEvents(), 'ping')).toHaveLength(0);
  });
});

describe('soft unit separation', () => {
  it('overlapping allied heroes are pushed apart instead of stacking on one point', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    const ally = sim.getAllyHeroes('blue').find((h) => !h.isPlayer)!;
    place(sim, hero.id, 0, -28);
    place(sim, ally.id, 0, -28);
    expect(Math.hypot(hero.pos.x - ally.pos.x, hero.pos.z - ally.pos.z)).toBe(0);
    sim.debugAdvance(0.5);
    const dist = Math.hypot(hero.pos.x - ally.pos.x, hero.pos.z - ally.pos.z);
    // soft separation resolves most of the overlap within half a second
    expect(dist).toBeGreaterThan(1.0);
    // nobody ends up inside a blocker
    expect(sim.nav.blocked(hero.pos, hero.radius * 0.8)).toBe(false);
    expect(sim.nav.blocked(ally.pos, ally.radius * 0.8)).toBe(false);
  });
});

// ===========================================================================
// Auto attack & auto buy
// ===========================================================================

describe('auto attack & auto buy', () => {
  it('idle auto-attack is on by default, can be turned off, and manual attacks still work', () => {
    const sim = makeSim({ playerHeroId: 'houyi', playerRole: 'adc', playerArcana: 'crit' });
    const { hero, enemy } = makeDummy(sim, 6);
    enemy.stats.hpRegen = 0;
    const snap = sim.getSnapshot().heroes.find((h) => h.id === hero.id)!;
    expect(snap.autoAttack).toBe(true);
    expect(snap.autoBuy).toBe(false);
    expect(hero.autoAttack).toBe(true);
    for (const bot of sim.state.heroes.filter((h) => !h.isPlayer)) {
      expect(bot.autoAttack, `${bot.name} autoAttack`).toBe(true);
      expect(bot.autoBuy, `${bot.name} autoBuy`).toBe(false);
    }

    // Idle in range: the hero shoots the stunned enemy without any order.
    const hp0 = enemy.hp;
    sim.debugAdvance(1.2);
    expect(enemy.hp).toBeLessThan(hp0);
    expect(hero.attackTargetId).toBe(enemy.id);

    // Turn auto-attack off; let in-flight projectiles land, then nothing more happens.
    sim.setAutoAttack(hero.id, false);
    expect(hero.autoAttack).toBe(false);
    expect(sim.getSnapshot().heroes.find((h) => h.id === hero.id)!.autoAttack).toBe(false);
    sim.debugAdvance(0.6);
    const hpOff = enemy.hp;
    sim.debugAdvance(1.4);
    expect(enemy.hp).toBe(hpOff);

    // A manual basic attack still works while auto-attack is off.
    sim.debugResetCooldowns(hero.id);
    expect(sim.basicAttack(hero.id, enemy.id)).toBe(true);
    sim.debugAdvance(0.6);
    const hpManual = enemy.hp;
    expect(hpManual).toBeLessThan(hpOff);

    // Cancel the manual order (stop): with auto-attack off there are no further hits.
    sim.stop(hero.id);
    sim.debugAdvance(1.0);
    expect(enemy.hp).toBe(hpManual);

    // Re-enabling resumes idle auto attacks.
    sim.setAutoAttack(hero.id, true);
    sim.debugAdvance(1.2);
    expect(enemy.hp).toBeLessThan(hpManual);
  });

  it('does not auto-attack inside the fountain, and resumes once outside', () => {
    const sim = makeSim({ playerHeroId: 'daji', playerRole: 'mid', playerArcana: 'arcane' });
    const hero = sim.getPlayer();
    const enemy = sim.getEnemyHeroes('blue')[0];
    sim.debugSetLevel(hero.id, 10);
    sim.debugSetLevel(enemy.id, 10);
    sim.applyStatus(enemy, { kind: 'stun', duration: 120, sourceId: null });
    // Stand in the blue fountain (at the player's spawn point) with the enemy well inside attack range.
    const home = getSpawnPoint('blue', hero.slot);
    place(sim, hero.id, home.x, home.z);
    place(sim, enemy.id, home.x + 2.5, home.z);
    enemy.maxHp = 50_000;
    enemy.hp = 50_000;
    sim.drainEvents();
    sim.debugAdvance(1.5);
    expect(hero.inFountain).toBe(true);
    expect(hero.attackTargetId ?? null).toBeNull();
    expect(hero.attackCooldown).toBe(0);

    // Step out to the open arena: idle auto-attack resumes.
    place(sim, hero.id, 0, -28);
    place(sim, enemy.id, 0, -25.5);
    sim.debugAdvance(1.2);
    expect(hero.inFountain).toBe(false);
    expect(hero.attackTargetId).toBe(enemy.id);
    expect(enemy.hp).toBeLessThan(50_000);
  });

  it('honours autoAttack / autoBuy match config for the player only', () => {
    const sim = makeSim({
      playerHeroId: 'houyi',
      playerRole: 'adc',
      playerArcana: 'crit',
      autoAttack: false,
      autoBuy: true,
    });
    const hero = sim.getPlayer();
    expect(hero.autoAttack).toBe(false);
    expect(hero.autoBuy).toBe(true);
    for (const bot of sim.state.heroes.filter((h) => !h.isPlayer)) {
      expect(bot.autoAttack).toBe(true);
      expect(bot.autoBuy).toBe(false);
    }
    // Config off: no idle attacks even with a stunned enemy in range.
    const enemy = sim.getEnemyHeroes('blue')[0];
    sim.applyStatus(enemy, { kind: 'stun', duration: 120, sourceId: null });
    place(sim, hero.id, 0, -28);
    place(sim, enemy.id, 0, -23);
    sim.debugSetLevel(enemy.id, 10);
    enemy.stats.hpRegen = 0;
    sim.drainEvents();
    const hp0 = enemy.hp;
    sim.debugAdvance(1.2);
    expect(enemy.hp).toBe(hp0);
    // Enabling at runtime takes effect immediately.
    sim.setAutoAttack(hero.id, true);
    sim.debugAdvance(1.2);
    expect(enemy.hp).toBeLessThan(hp0);
  });

  it('auto-buy is opt-in, buys the recommended order one item per tick, and stops when done', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    const build = HEROES.arthur.recommendedItems;
    expect(build.slice(0, 3)).toEqual(['boots', 'omen', 'witchCloak']);
    expect(hero.autoBuy).toBe(false);

    // 500 starting gold + 2400 = enough for boots (500) and omen (1900), not the third item.
    sim.debugAddGold(hero.id, 2400);
    sim.debugAdvance(0.5);
    expect(hero.items.filter(Boolean)).toHaveLength(0);

    sim.setAutoBuy(hero.id, true);
    expect(hero.autoBuy).toBe(true);
    expect(sim.getSnapshot().heroes.find((h) => h.id === hero.id)!.autoBuy).toBe(true);
    sim.debugAdvance(1 / 30);
    expect(hero.items.filter(Boolean)).toEqual(['boots']);
    sim.debugAdvance(2 / 30);
    expect(hero.items.filter(Boolean)).toEqual(['boots', 'omen']);
    sim.debugAdvance(1);
    expect(hero.items.filter(Boolean)).toEqual(['boots', 'omen']);
    expect(hero.gold).toBeLessThan(ITEMS[build[2] as keyof typeof ITEMS].cost);

    // Fund the rest of the build: it completes strictly in recommended order.
    sim.debugAddGold(hero.id, 30_000);
    sim.debugAdvance(0.5);
    expect(hero.items.filter(Boolean)).toEqual([...build]);
    const goldAtComplete = hero.gold;
    sim.debugAdvance(1);
    expect(hero.gold).toBeGreaterThanOrEqual(goldAtComplete);
    expect(hero.items.filter(Boolean)).toEqual([...build]);
  });

  it('auto-buy waits for gold, respects a full inventory and does nothing after completion', () => {
    const sim = makeSim({ playerHeroId: 'daji', playerRole: 'mid', playerArcana: 'arcane' });
    const hero = sim.getPlayer();
    const build = HEROES.daji.recommendedItems;
    // Fill the inventory with non-recommended items first; auto-buy must not replace them.
    const filler = ['ironSword', 'dagger', 'ruby', 'sapphire', 'clothArmor', 'cloak'] as const;
    sim.debugAddGold(hero.id, 5000);
    for (const id of filler) expect(sim.buyItem(hero.id, id)).toBe(true);
    expect(hero.items.filter(Boolean)).toHaveLength(6);
    sim.debugAddGold(hero.id, 10_000);
    sim.setAutoBuy(hero.id, true);
    sim.drainEvents();
    sim.debugAdvance(1);
    expect(hero.items.filter(Boolean)).toEqual([...filler]);
    expect(evsOf(sim.drainEvents(), 'itemBought')).toHaveLength(0);

    // Empty the inventory and set gold to exactly the first recommended item's cost.
    hero.items = [null, null, null, null, null, null];
    hero.gold = ITEMS[build[0] as keyof typeof ITEMS].cost; // exactly enough for the first item
    sim.drainEvents();
    sim.debugAdvance(1 / 30);
    expect(hero.items.filter(Boolean)).toEqual([build[0]]);
    expect(hero.gold).toBeLessThan(ITEMS[build[1] as keyof typeof ITEMS].cost);
    sim.debugAdvance(1);
    expect(hero.items.filter(Boolean)).toEqual([build[0]]);
  });
});

describe('multi-kill, streak call-outs & pings', () => {
  it('chains multi-kills within the window, then resets and awards the next streak title', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    const enemies = sim.getEnemyHeroes('blue');
    sim.debugSetLevel(hero.id, 10);
    for (const e of enemies) sim.debugSetLevel(e.id, 5);
    sim.drainEvents();

    // Three quick kills: 1st = first blood, 2nd = 双杀, 3rd = 三杀.
    expect(sim.dealDamage(hero, enemies[0], 99_999, { damageType: 'true' }).killed).toBe(true);
    expect(sim.dealDamage(hero, enemies[1], 99_999, { damageType: 'true' }).killed).toBe(true);
    expect(sim.dealDamage(hero, enemies[2], 99_999, { damageType: 'true' }).killed).toBe(true);
    let evs = sim.drainEvents();
    const kills = evsOf(evs, 'kill');
    expect(kills).toHaveLength(3);
    expect(kills[0]).toMatchObject({ firstBlood: true, streak: 1 });
    expect(kills[0].multiKill).toBeUndefined();
    expect(kills[1]).toMatchObject({ firstBlood: false, streak: 2, multiKill: 2 });
    expect(kills[2]).toMatchObject({ streak: 3, multiKill: 3, streakTitle: '大杀特杀' });
    const anns = evsOf(evs, 'announcement');
    expect(anns.some((a) => a.kind === 'firstBlood')).toBe(true);
    expect(anns.some((a) => a.kind === 'multiKill' && a.text.includes('双杀'))).toBe(true);
    expect(anns.some((a) => a.kind === 'multiKill' && a.text.includes('三杀'))).toBe(true);

    // Wait out the 10s multi-kill window: the 4th kill is a new chain (streak 4).
    sim.debugAdvance(10.6);
    sim.drainEvents();
    expect(sim.dealDamage(hero, enemies[3], 99_999, { damageType: 'true' }).killed).toBe(true);
    evs = sim.drainEvents();
    const fourth = evsOf(evs, 'kill')[0];
    expect(fourth.multiKill).toBeUndefined();
    expect(fourth.streak).toBe(4);
    expect(fourth.streakTitle).toBe('主宰比赛');
    const fourthAnn = evsOf(evs, 'announcement');
    expect(fourthAnn.some((a) => a.kind === 'streak' && a.text.includes('主宰比赛'))).toBe(true);
    expect(fourthAnn.some((a) => a.kind === 'multiKill')).toBe(false);
  });

  it('resets a hero multi-kill chain when that hero dies', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    const enemies = sim.getEnemyHeroes('blue');
    sim.debugSetLevel(hero.id, 10);
    for (const e of enemies) sim.debugSetLevel(e.id, 5);
    sim.drainEvents();
    sim.dealDamage(hero, enemies[0], 99_999, { damageType: 'true' });
    sim.dealDamage(hero, enemies[1], 99_999, { damageType: 'true' });
    sim.drainEvents();
    // An enemy kills the player, wiping the player's chain.
    sim.dealDamage(enemies[2], hero, 99_999, { damageType: 'true' });
    sim.drainEvents();
    // Respawn the player immediately, then kill a third enemy: chain starts at 1.
    hero.respawnTimer = 0.05;
    sim.debugAdvance(0.2);
    sim.drainEvents();
    expect(hero.alive).toBe(true);
    sim.dealDamage(hero, enemies[2], 99_999, { damageType: 'true' });
    const evs = sim.drainEvents();
    const kill = evsOf(evs, 'kill').find((k) => k.killerId === hero.id)!;
    expect(kill.multiKill).toBeUndefined();
    expect(kill.streak).toBe(1);
    expect(evsOf(evs, 'announcement').some((a) => a.kind === 'multiKill')).toBe(false);
  });

  it('records the latest ping for HUD/AI, filtered by team', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    expect(sim.getLastPing()).toBeNull();
    sim.ping(hero.id, { x: 12, z: -34 }, 'attack');
    expect(sim.getLastPing()).toMatchObject({ heroId: hero.id, team: 'blue', kind: 'attack', pos: { x: 12, z: -34 } });
    expect(sim.getLastPing('blue')?.kind).toBe('attack');
    expect(sim.getLastPing('red')).toBeNull();
    const red = sim.getEnemyHeroes('blue')[0];
    sim.ping(red.id, { x: 30, z: 20 }, 'retreat');
    expect(sim.getLastPing('red')).toMatchObject({ heroId: red.id, team: 'red', kind: 'retreat', pos: { x: 30, z: 20 } });
    expect(sim.getLastPing('blue')).toBeNull();
    // Returned record is a copy; mutating it must not affect the simulation.
    const copy = sim.getLastPing('red')!;
    copy.pos.x = 999;
    expect(sim.getLastPing('red')?.pos.x).toBe(30);
    // A fresh match has no stale ping.
    expect(makeSim().getLastPing()).toBeNull();
  });
});
