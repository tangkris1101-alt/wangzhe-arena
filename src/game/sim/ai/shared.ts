/**
 * Shared primitives for the canyon AI.
 *
 * The AI only ever reads the public `MatchSimulationApi` surface and issues
 * commands through it. Everything in this module is pure geometry / state
 * interpretation so the role brains and the team coordinator can share it.
 */
import type {
  Crystal,
  Difficulty,
  Hero,
  Lane,
  Minion,
  Monster,
  MonsterType,
  Role,
  SkillDef,
  Team,
  Tower,
  Unit,
  Vec2,
} from '../types';
import type { MatchSimulationApi } from '../types';
import { BASES, CAMP_DEFS, getLaneForRole, getLanePath } from '../../data/map';
import { DIFFICULTY_INFO, MATCH } from '../../data/constants';
import { HEROES } from '../../data/heroes';
import { ITEMS } from '../../data/items';
import { Rng, hashString } from '../rng';
import { clamp, distance, normalize, sub } from '../math';

// ---------------------------------------------------------------------------
// Difficulty tuning
// ---------------------------------------------------------------------------

export interface AIParams {
  difficulty: Difficulty;
  /** Base reaction time in seconds derived from the difficulty table. */
  reaction: number;
  /** 0..1 skill-shot accuracy (how well the bot leads + aims). */
  accuracy: number;
  /** 0.7 / 0.9 / 1.1 — how eagerly the bot commits to fights and dives. */
  aggression: number;
  /** 0.55 / 0.8 / 0.95 — last-hit discipline. */
  lastHit: number;
  /** Decision interval bounds in seconds. */
  thinkMin: number;
  thinkMax: number;
  /** Probability of joining the team's focus target when in reach. */
  focusFire: number;
  /** Whether the bot is willing to dive a low-HP hero under an enemy tower. */
  dive: boolean;
  /** 0..1 appetite for calling river bosses. */
  bossEagerness: number;
  /** 0..1 appetite for roaming / ganking. */
  roam: number;
  /** Extra HP margin added to retreat thresholds. */
  retreatBias: number;
}

const EXTRA_PARAMS: Record<Difficulty, Omit<AIParams, 'difficulty' | 'reaction' | 'accuracy' | 'aggression' | 'lastHit' | 'thinkMin' | 'thinkMax'>> = {
  easy: { focusFire: 0.25, dive: false, bossEagerness: 0.2, roam: 0.3, retreatBias: 0.03 },
  normal: { focusFire: 0.72, dive: false, bossEagerness: 0.55, roam: 0.6, retreatBias: 0 },
  hard: { focusFire: 0.95, dive: true, bossEagerness: 0.9, roam: 0.9, retreatBias: -0.02 },
};

export function getAIParams(difficulty: Difficulty): AIParams {
  const info = DIFFICULTY_INFO[difficulty] ?? DIFFICULTY_INFO.normal;
  const reaction = info.reaction;
  return {
    difficulty,
    reaction,
    accuracy: info.skillAccuracy,
    aggression: info.aggression,
    lastHit: info.lastHit,
    thinkMin: Math.max(0.08, reaction * 0.85),
    thinkMax: Math.max(0.12, reaction * 1.2),
    ...EXTRA_PARAMS[difficulty],
  };
}

/** Deterministic seed for the n-th bot of a team. */
export function botSeed(seed: number, team: Team, heroId: number): number {
  return hashString(`bot:${seed}:${team}:${heroId}`) >>> 0;
}

export function makeBotRng(seed: number, team: Team, heroId: number): Rng {
  return new Rng(botSeed(seed, team, heroId));
}

// ---------------------------------------------------------------------------
// Lane geometry (cached, team-oriented: own base -> enemy base)
// ---------------------------------------------------------------------------

export interface LanePath {
  lane: Lane;
  team: Team;
  pts: Vec2[];
  cum: number[];
  total: number;
}

function buildLanePath(team: Team, lane: Lane): LanePath {
  const pts = getLanePath(lane, team);
  const cum: number[] = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + distance(pts[i - 1], pts[i]));
  return { lane, team, pts, cum, total: cum[cum.length - 1] || 1 };
}

const LANE_PATHS: Record<Team, Record<Lane, LanePath>> = {
  blue: {
    top: buildLanePath('blue', 'top'),
    mid: buildLanePath('blue', 'mid'),
    bottom: buildLanePath('blue', 'bottom'),
  },
  red: {
    top: buildLanePath('red', 'top'),
    mid: buildLanePath('red', 'mid'),
    bottom: buildLanePath('red', 'bottom'),
  },
};

export function lanePathFor(team: Team, lane: Lane): LanePath {
  return LANE_PATHS[team][lane];
}

export function laneForRole(role: Role): Lane {
  return getLaneForRole(role);
}

/** Projection of a world position onto a lane: t in [0,1] from own base to enemy base. */
export function pathProgress(pos: Vec2, lp: LanePath): { t: number; dist: number } {
  let bestDist = Infinity;
  let bestT = 0;
  for (let i = 0; i < lp.pts.length - 1; i++) {
    const a = lp.pts[i];
    const b = lp.pts[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const denom = abx * abx + abz * abz;
    let local = denom > 1e-9 ? ((pos.x - a.x) * abx + (pos.z - a.z) * abz) / denom : 0;
    local = clamp(local, 0, 1);
    const px = a.x + abx * local;
    const pz = a.z + abz * local;
    const d = Math.hypot(pos.x - px, pos.z - pz);
    if (d < bestDist) {
      bestDist = d;
      bestT = (lp.cum[i] + local * (lp.cum[i + 1] - lp.cum[i])) / lp.total;
    }
  }
  return { t: clamp(bestT, 0, 1), dist: bestDist };
}

export function pointOnPath(lp: LanePath, t: number): Vec2 {
  const target = clamp(t, 0, 1) * lp.total;
  for (let i = 0; i < lp.pts.length - 1; i++) {
    if (target <= lp.cum[i + 1] || i === lp.pts.length - 2) {
      const segLen = lp.cum[i + 1] - lp.cum[i];
      const local = segLen > 1e-9 ? (target - lp.cum[i]) / segLen : 0;
      const a = lp.pts[i];
      const b = lp.pts[i + 1];
      return { x: a.x + (b.x - a.x) * clamp(local, 0, 1), z: a.z + (b.z - a.z) * clamp(local, 0, 1) };
    }
  }
  return { ...lp.pts[lp.pts.length - 1] };
}

export function laneProgress(team: Team, lane: Lane, pos: Vec2): { t: number; dist: number } {
  return pathProgress(pos, lanePathFor(team, lane));
}

/** Extra distance (world units) translated into lane-progress units. */
export function progressDelta(team: Team, lane: Lane, units: number): number {
  return units / lanePathFor(team, lane).total;
}

export function baseCenter(team: Team): Vec2 {
  return BASES[team].center;
}

export function enemyOf(team: Team): Team {
  return team === 'blue' ? 'red' : 'blue';
}

/** Heroes always belong to blue or red; narrow Unit.team (Faction) safely. */
export function teamOf(hero: { team: string }): Team {
  return hero.team === 'red' ? 'red' : 'blue';
}

/** World point roughly at the centre of the map; used as a "forward" hint. */
export const MAP_CENTER: Vec2 = { x: 0, z: 0 };

// ---------------------------------------------------------------------------
// Unit helpers
// ---------------------------------------------------------------------------

export function isAliveUnit(u: Unit | null | undefined): boolean {
  return !!u && u.alive && u.hp > 0;
}

export function hasStatus(u: Unit, kind: string): boolean {
  for (const s of u.statuses) {
    if (s.kind === kind && s.remaining > 0) return true;
  }
  return false;
}

export function isTargetable(u: Unit): boolean {
  if (!isAliveUnit(u)) return false;
  if (hasStatus(u, 'untargetable') || hasStatus(u, 'invulnerable')) return false;
  return true;
}

export function isDisabled(u: Unit): boolean {
  return (
    hasStatus(u, 'stun') ||
    hasStatus(u, 'charm') ||
    hasStatus(u, 'knockup') ||
    hasStatus(u, 'root') ||
    hasStatus(u, 'silence') ||
    hasStatus(u, 'taunt')
  );
}

export function isCrowdControlled(u: Unit): boolean {
  return hasStatus(u, 'stun') || hasStatus(u, 'charm') || hasStatus(u, 'knockup') || hasStatus(u, 'taunt');
}

export function heroHpPct(h: Hero): number {
  return h.maxHp > 0 ? clamp((h.hp + h.shield) / h.maxHp, 0, 1.5) : 0;
}

export function heroRawHpPct(h: Hero): number {
  return h.maxHp > 0 ? clamp(h.hp / h.maxHp, 0, 1) : 0;
}

export function heroMpPct(h: Hero): number {
  return h.maxMp > 0 ? clamp(h.mp / h.maxMp, 0, 1) : 1;
}

export function heroDef(h: Hero) {
  return HEROES[h.heroId];
}

export function isMelee(h: Hero): boolean {
  return HEROES[h.heroId].attackType === 'melee';
}

export function isSquishyRole(role: Role): boolean {
  return role === 'adc' || role === 'mid' || role === 'support';
}

export function isAtFountain(hero: Hero): boolean {
  if (hero.inFountain) return true;
  // Use a slightly tighter radius than the sim's fountain so a bot that walks
  // home on foot always ends up INSIDE the heal zone (otherwise it could hold
  // just outside the sim's radius and never heal).
  return distance(hero.pos, baseCenter(teamOf(hero))) <= MATCH.fountainRadius - 1.2;
}

export function dist2D(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function isInBase(pos: Vec2, team: Team, margin = 0): boolean {
  return distance(pos, baseCenter(team)) <= 12.5 + margin;
}

// ---------------------------------------------------------------------------
// Per-bot memory
// ---------------------------------------------------------------------------

export type BotMode =
  | 'idle'
  | 'dead'
  | 'lane'
  | 'jungle'
  | 'gank'
  | 'roam'
  | 'combat'
  | 'retreat'
  | 'recall'
  | 'heal'
  | 'boss'
  | 'push'
  | 'defend'
  | 'ping';

export interface VelocityTrack {
  x: number;
  z: number;
  t: number;
  vx: number;
  vz: number;
}

export interface BotMemory {
  thinkTimer: number;
  mode: BotMode;
  tag: string;
  /** True while the bot is deliberately channelling recall. */
  recalling: boolean;
  /** Hysteresis flag: once low, keep retreating until healed. */
  retreating: boolean;
  /** Last point we issued commandMove for (to avoid spamming the sim). */
  lastMove: Vec2 | null;
  lastMoveAt: number;
  /** Last unit we issued commandAttack for. */
  attackTargetId: number | null;
  lastAttackAt: number;
  /** Anti-stuck bookkeeping. */
  stuckCount: number;
  stuckNudge: number;
  lastThinkPos: Vec2;
  /** Enemy hero velocity estimates for skill leading. */
  tracks: Map<number, VelocityTrack>;
  /** Do not retry a slot for this long after castSkill returned false. */
  castFailUntil: [number, number, number, number];
  lastCastAt: [number, number, number, number];
  lastCastSlot: number;
  /** Alternate between attacking and repositioning while kiting. */
  kiteFlip: boolean;
  /** Cooldown for lane-roam / gank re-evaluation. */
  roamCooldownUntil: number;
  gankTargetId: number | null;
  gankUntil: number;
  /** Timestamp of the last purchase attempt. */
  lastShopAt: number;
  /** Timestamp of last recall start. */
  lastRecallAt: number;
  /** Cached laning target progress for jitter-free holding. */
  holdT: number | null;
  /** Timestamp when the allied ADC was first seen lingering in base (support logic). */
  adcInBaseSince: number;
}

export function createBotMemory(): BotMemory {
  return {
    thinkTimer: 0,
    mode: 'idle',
    tag: '',
    recalling: false,
    retreating: false,
    lastMove: null,
    lastMoveAt: -10,
    attackTargetId: null,
    lastAttackAt: -10,
    stuckCount: 0,
    stuckNudge: 0,
    lastThinkPos: { x: 0, z: 0 },
    tracks: new Map(),
    castFailUntil: [0, 0, 0, 0],
    lastCastAt: [-10, -10, -10, -10],
    lastCastSlot: -1,
    kiteFlip: false,
    roamCooldownUntil: 0,
    gankTargetId: null,
    gankUntil: 0,
    lastShopAt: -10,
    lastRecallAt: -10,
    holdT: null,
    adcInBaseSince: 0,
  };
}

/** Minimal bot surface needed by pure evaluation helpers. */
export interface BotLike {
  readonly hero: Hero;
  readonly team: Team;
  readonly enemyTeam: Team;
  readonly params: AIParams;
  readonly rng: Rng;
  readonly mem: BotMemory;
}

// ---------------------------------------------------------------------------
// Battlefield snapshot (rebuilt on every think; never mutated by the AI)
// ---------------------------------------------------------------------------

export interface Battlefield {
  time: number;
  team: Team;
  enemyTeam: Team;
  /** Every hero including dead ones. */
  allies: Hero[];
  alliesAlive: Hero[];
  enemies: Hero[];
  enemiesAlive: Hero[];
  ownMinions: Minion[];
  enemyMinions: Minion[];
  ownTowers: Tower[];
  enemyTowers: Tower[];
  ownCrystal: Crystal;
  enemyCrystal: Crystal;
  monsters: Monster[];
  /** Monsters that are on the map and can be fought right now. */
  monstersUp: Monster[];
}

export function readBattlefield(sim: MatchSimulationApi, team: Team): Battlefield {
  const enemyTeam = enemyOf(team);
  const allies = sim.getHeroes(team);
  const enemies = sim.getHeroes(enemyTeam);
  const ownMinions = sim.getMinions(team).filter((m) => m.alive && m.hp > 0);
  const enemyMinions = sim.getMinions(enemyTeam).filter((m) => m.alive && m.hp > 0);
  const ownTowers = sim.getTowers(team).filter((t) => t.alive && t.hp > 0);
  const enemyTowers = sim.getTowers(enemyTeam).filter((t) => t.alive && t.hp > 0);
  const monsters = sim.getMonsters();
  return {
    time: sim.state.time,
    team,
    enemyTeam,
    allies,
    alliesAlive: allies.filter((h) => h.alive && h.hp > 0),
    enemies,
    enemiesAlive: enemies.filter((h) => h.alive && h.hp > 0),
    ownMinions,
    enemyMinions,
    ownTowers,
    enemyTowers,
    ownCrystal: sim.getCrystal(team),
    enemyCrystal: sim.getCrystal(enemyTeam),
    monsters,
    monstersUp: monsters.filter((m) => m.alive && m.hp > 0 && m.active),
  };
}

export function crystalUp(c: Crystal | null | undefined): boolean {
  return !!c && c.alive && c.hp > 0;
}

/** True when a monster is spawned and fightable. */
export function monsterUp(m: Monster | null | undefined): boolean {
  return !!m && m.alive && m.hp > 0 && m.active;
}

export function heroById(bf: Battlefield, id: number | null | undefined): Hero | null {
  if (id == null) return null;
  for (const h of bf.enemies) if (h.id === id) return h;
  for (const h of bf.allies) if (h.id === id) return h;
  return null;
}

// ---------------------------------------------------------------------------
// Target selection helpers
// ---------------------------------------------------------------------------

export function enemiesInRange(bf: Battlefield, origin: Vec2, range: number): Hero[] {
  return bf.enemiesAlive.filter((e) => isTargetable(e) && distance(origin, e.pos) <= range);
}

export function alliesInRange(bf: Battlefield, origin: Vec2, range: number, excludeId?: number): Hero[] {
  return bf.alliesAlive.filter((a) => a.id !== excludeId && distance(origin, a.pos) <= range);
}

export function nearestEnemyHero(bf: Battlefield, origin: Vec2, aliveOnly = true, maxDist = Infinity): Hero | null {
  const pool = aliveOnly ? bf.enemiesAlive : bf.enemies;
  let best: Hero | null = null;
  let bestD = maxDist;
  for (const e of pool) {
    const d = distance(origin, e.pos);
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  return best;
}

export function nearestAllyHero(bf: Battlefield, origin: Vec2, excludeId?: number, aliveOnly = true): Hero | null {
  const pool = aliveOnly ? bf.alliesAlive : bf.allies;
  let best: Hero | null = null;
  let bestD = Infinity;
  for (const a of pool) {
    if (a.id === excludeId) continue;
    const d = distance(origin, a.pos);
    if (d < bestD) {
      bestD = d;
      best = a;
    }
  }
  return best;
}

export function roleCarryScore(role: Role): number {
  switch (role) {
    case 'adc':
      return 26;
    case 'mid':
      return 18;
    case 'support':
      return 9;
    case 'jungle':
      return 8;
    case 'top':
    default:
      return 2;
  }
}

// ---------------------------------------------------------------------------
// Tower danger
// ---------------------------------------------------------------------------

export interface TowerRisk {
  tower: Tower;
  dist: number;
  /** Allied minions currently inside the tower's range (potential tanks). */
  tankingMinions: number;
}

export function minionsInTowerRange(bf: Battlefield, tower: Tower): number {
  let n = 0;
  for (const m of bf.ownMinions) {
    if (distance(m.pos, tower.pos) <= tower.range + 0.4) n++;
  }
  return n;
}

/** Returns the enemy tower whose range (+margin) covers `pos`, if any. */
export function enemyTowerRiskAt(bf: Battlefield, pos: Vec2, margin = 0.5): TowerRisk | null {
  let best: TowerRisk | null = null;
  for (const t of bf.enemyTowers) {
    if (!t.alive || t.hp <= 0) continue;
    const d = distance(pos, t.pos);
    if (d <= t.range + margin) {
      const risk: TowerRisk = { tower: t, dist: d, tankingMinions: minionsInTowerRange(bf, t) };
      if (!best || risk.tower.range - risk.dist > best.tower.range - best.dist) best = risk;
    }
  }
  return best;
}

/** Closest alive enemy tower to a point (regardless of range). */
export function nearestEnemyTower(bf: Battlefield, pos: Vec2): Tower | null {
  let best: Tower | null = null;
  let bestD = Infinity;
  for (const t of bf.enemyTowers) {
    if (!t.alive || t.hp <= 0) continue;
    const d = distance(pos, t.pos);
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  }
  return best;
}

/**
 * Whether the bot is allowed to attack an enemy hero standing under a tower.
 * Requires minion cover, healthy HP and (on non-hard) a clearly losing target.
 */
export function canDiveTarget(bot: BotLike, bf: Battlefield, target: Hero, risk: TowerRisk): boolean {
  const hero = bot.hero;
  const tanking = risk.tankingMinions;
  if (tanking < 1) return false;
  const hp = heroHpPct(hero);
  const targetHp = heroRawHpPct(target);
  const alliesNear = alliesInRange(bf, target.pos, 8, hero.id).length;
  const enemiesNear = bf.enemiesAlive.filter((e) => e.id !== target.id && distance(e.pos, target.pos) < 8).length;
  if (enemiesNear > alliesNear + 1) return false;
  if (bot.params.dive) {
    if (targetHp < 0.34 && hp > 0.5) return true;
    if (tanking >= 2 && alliesNear >= 1 && targetHp < 0.6 && hp > 0.55) return true;
    return false;
  }
  if (bot.params.aggression > 0.85 && targetHp < 0.2 && hp > 0.6 && (tanking >= 2 || alliesNear >= 1)) return true;
  return false;
}

/** True when a position is safe from enemy tower fire (or tankable with minions). */
export function isSafePoint(bot: BotLike, bf: Battlefield, pos: Vec2, allowWithMinions = true, margin = 0.8): boolean {
  const risk = enemyTowerRiskAt(bf, pos, margin);
  if (!risk) return true;
  if (!allowWithMinions) return false;
  if (risk.tankingMinions < 1) return false;
  // With minions tanking, stay behind the melee line; require decent HP.
  return heroHpPct(bot.hero) > 0.45;
}

// ---------------------------------------------------------------------------
// Strength estimation (used for fight commitment / disengage)
// ---------------------------------------------------------------------------

export function unitStrength(h: Hero): number {
  const hp = Math.max(0, h.hp + h.shield);
  const lvl = 1 + Math.max(0, h.level - 1) * 0.11;
  const offense = 1 + (h.stats.attackDamage + 0.6 * h.stats.abilityPower + 55 * Math.max(0, h.stats.attackSpeed - 0.7)) / 260;
  return hp * lvl * clamp(offense, 0.6, 2.8);
}

export interface LocalBalance {
  allyCount: number;
  enemyCount: number;
  allyPower: number;
  enemyPower: number;
  nearestEnemy: Hero | null;
  nearestEnemyDist: number;
}

export function localBalance(bf: Battlefield, hero: Hero, radius: number): LocalBalance {
  let allyPower = 0;
  let allyCount = 0;
  let enemyPower = 0;
  let enemyCount = 0;
  for (const a of bf.alliesAlive) {
    if (a.alive && distance(a.pos, hero.pos) <= radius) {
      allyPower += unitStrength(a);
      allyCount++;
    }
  }
  for (const e of bf.enemiesAlive) {
    if (isTargetable(e) && distance(e.pos, hero.pos) <= radius) {
      enemyPower += unitStrength(e);
      enemyCount++;
    }
  }
  const nearest = nearestEnemyHero(bf, hero.pos);
  return {
    allyCount,
    enemyCount,
    allyPower,
    enemyPower,
    nearestEnemy: nearest,
    nearestEnemyDist: nearest ? distance(nearest.pos, hero.pos) : Infinity,
  };
}

/** Rough physical basic-attack damage after mitigation; used for last-hitting. */
export function estimateBasicDamage(attacker: Hero, target: Unit, armorConstant = MATCH.armorConstant): number {
  const st = attacker.stats;
  const raw = st.attackDamage * (1 + st.damageDealtPct);
  const critMult = 1 + clamp(st.critChance, 0, 1) * Math.max(0, st.critDamage - 1);
  const armor = Math.max(0, (target.stats?.armor ?? 0) * (1 - clamp(st.armorPen, 0, 1)));
  const mitigation = armor / (armor + armorConstant);
  return Math.max(1, raw * critMult * (1 - mitigation));
}

/** Combat power proxy for an enemy hero target; lower is more attractive. */
export function enemyEffectiveHp(e: Hero): number {
  return Math.max(0, e.hp + e.shield);
}

// ---------------------------------------------------------------------------
// Skill helpers shared by casting + role logic
// ---------------------------------------------------------------------------

export function skillLevel(hero: Hero, slot: number): number {
  return hero.skillLevels[slot] ?? 0;
}

/** Effect radius of a skill around its aim / caster. */
export function effectRadius(skill: SkillDef): number {
  const r = skill.vfx.radius;
  if (typeof r === 'number' && r > 0) return r;
  if (skill.targeting === 'self') return skill.range > 0 ? skill.range : 6;
  return 3.5;
}

/** Estimated direct skill damage at a given skill level (for farming / finishing heuristics). */
export function skillBaseDamage(skill: SkillDef, level: number, hero: Hero, target?: Unit): number {
  if (!skill.baseDamage || skill.baseDamage.length === 0) return 0;
  const idx = clamp(level - 1, 0, skill.baseDamage.length - 1);
  let dmg = skill.baseDamage[idx] ?? 0;
  const sc = skill.scaling;
  if (sc) {
    if (sc.ad) dmg += sc.ad * hero.stats.attackDamage;
    if (sc.bonusAd) dmg += sc.bonusAd * hero.stats.attackDamage;
    if (sc.ap) dmg += sc.ap * hero.stats.abilityPower;
    if (sc.maxHp) dmg += sc.maxHp * hero.stats.maxHp;
    if (target && sc.targetMaxHp) dmg += sc.targetMaxHp * target.maxHp;
    if (target && sc.targetMissingHp) dmg += sc.targetMissingHp * Math.max(0, target.maxHp - target.hp);
  }
  const hits = skill.hits ?? 1;
  return dmg * hits;
}

/** Preferred generic item build fallback when a hero recommends nothing. */
export const DEFAULT_BUILD: string[] = ['boots', 'ironSword', 'ruby', 'clothArmor'];

/** Next recommended item the hero can still buy (in order), or null. */
export function nextShopItem(
  hero: Hero,
  recommended: readonly string[],
): { itemId: string; cost: number } | null {
  const owned = new Set<string>();
  let empty = 0;
  for (const it of hero.items) {
    if (it) owned.add(it);
    else empty++;
  }
  if (empty <= 0) return null;
  for (const itemId of recommended) {
    if (owned.has(itemId)) continue;
    const def = ITEMS[itemId as keyof typeof ITEMS];
    if (!def) continue;
    return { itemId, cost: def.cost };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Route data
// ---------------------------------------------------------------------------

/** Own-side jungle clear order per team (camp ids from map.CAMP_DEFS). */
export const JUNGLE_ROUTES: Record<Team, string[]> = {
  blue: ['blue-blueBuff', 'blue-boar', 'blue-redBuff', 'blue-beetle'],
  red: ['red-redBuff', 'red-beetle', 'red-blueBuff', 'red-boar'],
};

export interface CampInfo {
  id: string;
  type: MonsterType;
  team: Team | 'neutral';
  pos: Vec2;
  isBoss: boolean;
}

export const CAMPS: CampInfo[] = CAMP_DEFS.map((c) => ({
  id: c.id,
  type: c.type,
  team: c.team,
  pos: { x: c.pos.x, z: c.pos.z },
  isBoss: c.isBoss,
}));

export function campInfo(id: string): CampInfo | undefined {
  return CAMPS.find((c) => c.id === id);
}

export function campMonster(bf: Battlefield, campId: string): Monster | null {
  for (const m of bf.monsters) {
    if (m.campId === campId) return m;
  }
  return null;
}

export const BOSS_CAMPS = { tyrant: 'tyrant', overlord: 'overlord' } as const;

/** Shortest signed angle from `from` to `to` in radians. */
export function angleDiff(from: number, to: number): number {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Rotate a direction vector by `angle` radians. */
export function rotateDir(dir: Vec2, angle: number): Vec2 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: dir.x * c - dir.z * s, z: dir.x * s + dir.z * c };
}

/** Direction from `from` to `to`; zero-safe. */
export function dirTo(from: Vec2, to: Vec2): Vec2 {
  return normalize(sub(to, from));
}

/** Clamp a world point so it lies within `range` of `origin`. */
export function clampPointToRange(origin: Vec2, point: Vec2, range: number): Vec2 {
  const d = distance(origin, point);
  if (d <= range || d < 1e-6) return { x: point.x, z: point.z };
  const k = range / d;
  return { x: origin.x + (point.x - origin.x) * k, z: origin.z + (point.z - origin.z) * k };
}
