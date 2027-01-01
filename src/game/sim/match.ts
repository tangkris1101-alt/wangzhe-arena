import { ARCANA } from '../data/arcana';
import { recommendedBuildState } from '../data/build';
import { MATCH, TEAM_LABEL } from '../data/constants';
import { HEROES } from '../data/heroes';
import { ITEMS } from '../data/items';
import {
  BASES,
  BLUE_BASE,
  CAMP_DEFS,
  LANES,
  PLAYABLE_BOUNDS,
  RED_BASE,
  TOWER_DEFS,
  getLaneWaypoints,
  getSpawnPoint,
} from '../data/map';
import { buildLineup } from '../data/lineup';
import { makeStats } from '../data/stats';
import { MULTI_KILL_WINDOW, multiKillTitle, streakTitleAt } from '../data/titles';
import { ITEM_PASSIVE, collectItemStats, firstEmptySlot, hasItem, sellValue } from './items';
import {
  add,
  angleOf,
  clamp,
  dirFromAngle,
  distance,
  distToSegment,
  lerp,
  lerpVec,
  normalize,
  scale,
  sub,
} from './math';
import { NavGrid } from './nav';
import { Rng } from './rng';
import { endChannel, executeSkill, tickChannel } from './skills';
import type {
  ArcanaId,
  AreaEffect,
  AreaShape,
  Buff,
  BuffSource,
  ChannelState,
  Crystal,
  DamageType,
  DashState,
  Difficulty,
  EntityKind,
  Faction,
  Hero,
  HeroId,
  ItemId,
  Lane,
  LineupSlot,
  MatchConfig,
  MatchSimulationApi,
  MatchSnapshot,
  MatchState,
  Minion,
  MinionType,
  Monster,
  MonsterType,
  PingKind,
  PingRecord,
  Projectile,
  ProjectileShape,
  SimEvent,
  StatusEffect,
  StatusKind,
  Stats,
  Team,
  Tower,
  Unit,
  Vec2,
} from './types';

type SkillFailReason = Extract<SimEvent, { type: 'skillFail' }>['reason'];

// ---------------------------------------------------------------------------
// Internal contracts shared with skills.ts
// ---------------------------------------------------------------------------

export interface RecastState {
  slot: number;
  skillId: string;
  expiresAt: number;
  origin: Vec2;
}

export interface SkillCastContext {
  slot: number;
  level: number;
  aim: Vec2;
  targetId: number | null;
  recast: RecastState | null;
}

export interface DamageOptions {
  damageType?: DamageType;
  isSkill?: boolean;
  skillId?: string;
  crit?: boolean;
  ignoreShield?: boolean;
  noLifesteal?: boolean;
  noOnHit?: boolean;
  isDebug?: boolean;
}

export interface DamageResult {
  amount: number;
  absorbed: number;
  rawAmount: number;
  crit: boolean;
  killed: boolean;
  prevented: 'guardianAngel' | 'bladeOfExile' | null;
}

export interface ProjectileHooks {
  onHit?: (proj: Projectile, target: Unit) => void;
  onUpdate?: (proj: Projectile, prevTraveled: number, traveled: number, dt: number) => void;
  onExpire?: (proj: Projectile) => void;
  /** Return true when the hook retargeted the projectile. */
  onTargetLost?: (proj: Projectile) => boolean;
}

export interface ProjectileConfig {
  sourceId: number;
  team: Team;
  skillId: string;
  pos: Vec2;
  dir: Vec2;
  speed: number;
  range: number;
  radius: number;
  pierce?: boolean;
  color: string;
  shape: ProjectileShape;
  size?: number;
  homingTargetId?: number | null;
  bounceRemaining?: number;
  data?: Record<string, number | string | boolean>;
  hooks?: ProjectileHooks;
}

export interface AreaConfig {
  sourceId: number | null;
  team: Team;
  skillId: string;
  pos: Vec2;
  radius: number;
  color: string;
  shape: AreaShape;
  delay?: number;
  duration?: number;
  tickInterval?: number;
  ticks?: number;
  followSource?: boolean;
  data?: Record<string, number | string | boolean>;
  onTick?: (area: AreaEffect, tickIndex: number) => void;
  onEnd?: (area: AreaEffect) => void;
}

export interface DashConfig {
  skillId: string;
  to: Vec2;
  speed: number;
  color: string;
  ignoreCollision?: boolean;
  duration?: number;
  onUpdate?: (dash: DashState, hero: Hero) => void;
  onArrive?: (hero: Hero, dash: DashState | null) => void;
}

export interface ChannelConfig {
  skillId: string;
  slot: number;
  aim: Vec2;
  targetId?: number | null;
  duration: number;
  tickInterval: number;
  ticks: number;
  data?: Record<string, number | string | boolean>;
}

export interface StatusInput {
  kind: StatusKind;
  duration: number;
  value?: number;
  sourceId?: number | null;
  stacks?: number;
  maxStacks?: number;
  tickInterval?: number;
  tickDamage?: number;
  tickDamageType?: DamageType;
  tickSourceId?: number | null;
  data?: Record<string, number | string | boolean>;
  key?: string;
}

export interface HealOptions {
  silent?: boolean;
  applyHealPower?: boolean;
  countHealing?: boolean;
}

// ---------------------------------------------------------------------------
// Constants & small helpers
// ---------------------------------------------------------------------------

const CONTROL_KINDS: readonly StatusKind[] = ['stun', 'charm', 'slow', 'root', 'silence', 'knockup', 'taunt'];
const HARD_CONTROL: readonly StatusKind[] = ['stun', 'knockup', 'charm', 'taunt'];
const STAT_STATUS_KINDS: readonly StatusKind[] = [
  'speed',
  'slow',
  'attackSpeed',
  'damageBuff',
  'damageReduction',
  'critBuff',
  'lifestealBuff',
  'cooldownBuff',
];

const HERO_RADIUS = 0.8;
const MINION_AGGRO_RANGE = 9;
const MONSTER_PROXIMITY_AGGRO = 3.2;
const BOSS_PROXIMITY_AGGRO = 5.0;
const MONSTER_LEASH = 9;
const BOSS_LEASH = 14;
const LANE_ORDER: Lane[] = ['top', 'mid', 'bottom'];

const TIER_LABEL: Record<number, string> = { 1: '外塔', 2: '内塔', 3: '高地塔' };

const MONSTER_NAMES: Record<MonsterType, string> = {
  blueBuff: '蔚蓝石像',
  redBuff: '绯红石像',
  boar: '山豪',
  beetle: '赤甲',
  tyrant: '暴君',
  overlord: '主宰',
};

const MINION_NAMES: Record<string, string> = {
  melee: '近战兵',
  ranged: '远程兵',
  siege: '攻城车',
  super: '主宰先锋',
};

const AUTO_LEVEL_PRIORITY: Record<HeroId, number[]> = {
  arthur: [1, 0, 3, 2],
  houyi: [0, 1, 3, 2],
  daji: [0, 1, 3, 2],
  hanxin: [0, 1, 3, 2],
  caiwenji: [0, 3, 1, 2],
  lianpo: [0, 1, 3, 2],
  libai: [0, 1, 3, 2],
  diaochan: [0, 2, 3, 1],
  wukong: [0, 1, 3, 2],
  luban: [0, 1, 3, 2],
};

export function isEnemyFaction(a: Faction, b: Faction): boolean {
  return a !== b;
}

function hasStatusKind(unit: Unit, kind: StatusKind): boolean {
  for (const s of unit.statuses) if (s.kind === kind) return true;
  return false;
}

function getStatusOf(unit: Unit, kind: StatusKind): StatusEffect | undefined {
  for (const s of unit.statuses) if (s.kind === kind) return s;
  return undefined;
}

function statusKeyOf(s: StatusEffect): string {
  const k = s.data?.key;
  return typeof k === 'string' ? k : s.kind;
}

function cloneData(data: Record<string, number | string | boolean> | undefined): Record<string, number | string | boolean> | undefined {
  return data ? { ...data } : undefined;
}

function addStatsInPlace(target: Stats, block: Partial<Stats> | undefined, mult = 1): void {
  if (!block) return;
  const rec = target as unknown as Record<string, number>;
  const src = block as unknown as Record<string, number | undefined>;
  for (const key of Object.keys(src)) {
    const value = src[key];
    if (typeof value === 'number') rec[key] += value * mult;
  }
}

function copyUnitPos(u: Unit): Vec2 {
  return { x: u.pos.x, z: u.pos.z };
}

// ---------------------------------------------------------------------------
// MatchSimulation
// ---------------------------------------------------------------------------

export class MatchSimulation implements MatchSimulationApi {
  state: MatchState;
  readonly rng: Rng;
  readonly nav: NavGrid;
  readonly config: MatchConfig;
  readonly difficulty: Difficulty;
  readonly seed: number;

  private nextId = 1;
  private nextStatusId = 1;
  private entityMap = new Map<number, Unit>();
  private recasts = new Map<number, RecastState>();
  private empoweredExpiry = new Map<number, number>();
  private projectileHooks = new Map<number, ProjectileHooks>();
  private areaHooks = new Map<number, { onTick?: (area: AreaEffect, tick: number) => void; onEnd?: (area: AreaEffect) => void }>();
  private dashHooks = new Map<number, { onUpdate?: (dash: DashState, hero: Hero) => void; onArrive?: (hero: Hero, dash: DashState | null) => void }>();
  private echoReadyAt = new Map<number, number>();
  private lightningCounts = new Map<number, number>();
  private lastCombatTime = new Map<number, number>();
  private killStreak = new Map<number, number>();
  /** Rolling multi-kill chain per hero: kills within MULTI_KILL_WINDOW. */
  private multiKills = new Map<number, { count: number; lastAt: number }>();
  private lastPingRecord: PingRecord | null = null;
  private chaseRepathAt = new Map<number, number>();
  private auraState = new Map<number, boolean>();
  private pendingSuperWaves: { team: Team; at: number }[] = [];
  private suddenDeathAnnounced = false;
  private laneWaypoints: Record<Team, Record<Lane, Vec2[]>>;
  private minionRoutes: Record<Team, Record<Lane, Vec2[]>>;
  private minionNav = new Map<number, { path: Vec2[]; goalX: number; goalZ: number; goalKey: string; repathAt: number }>();
  private passiveGoldPaid = new Map<number, number>();
  /** HP restored by continuous regen since the last "+N" regen event per hero. */
  private regenFloats = new Map<number, { amount: number; elapsed: number }>();
  private teamBuffRemaining: Record<Team, { tyrant: number; overlord: number }> = {
    blue: { tyrant: 0, overlord: 0 },
    red: { tyrant: 0, overlord: 0 },
  };

  constructor(config: MatchConfig) {
    this.config = config;
    this.difficulty = config.difficulty ?? 'normal';
    this.seed = config.seed ?? 1;
    this.rng = new Rng(((this.seed ^ 0x9e3779b9) >>> 0) || 1);
    this.nav = new NavGrid();
    this.laneWaypoints = {
      blue: { top: getLaneWaypoints('top', 'blue'), mid: getLaneWaypoints('mid', 'blue'), bottom: getLaneWaypoints('bottom', 'blue') },
      red: { top: getLaneWaypoints('top', 'red'), mid: getLaneWaypoints('mid', 'red'), bottom: getLaneWaypoints('bottom', 'red') },
    };
    // Precompute collision-free lane routes (A* between every lane waypoint)
    // so that minions walk around towers instead of getting stuck on them.
    this.minionRoutes = {
      blue: { top: [], mid: [], bottom: [] },
      red: { top: [], mid: [], bottom: [] },
    };
    for (const team of ['blue', 'red'] as Team[]) {
      for (const lane of LANE_ORDER) {
        this.minionRoutes[team][lane] = this.buildLaneRoute(this.laneWaypoints[team][lane]);
      }
    }

    // ---- Lineup ---------------------------------------------------------
    let allies: LineupSlot[];
    let enemies: LineupSlot[];
    const suppliedAllies = config.allies;
    const suppliedEnemies = config.enemies;
    const usableSupplied =
      !!suppliedAllies && !!suppliedEnemies && suppliedAllies.length === 5 && suppliedEnemies.length === 5;
    if (usableSupplied) {
      allies = suppliedAllies!.slice().sort((a, b) => a.slot - b.slot);
      enemies = suppliedEnemies!.slice().sort((a, b) => a.slot - b.slot);
      const pIdx = allies.findIndex((a) => a.isPlayer);
      if (pIdx < 0) {
        allies = allies.map((a, i) =>
          i === 0
            ? { ...a, isPlayer: true, heroId: config.playerHeroId, role: config.playerRole }
            : { ...a, isPlayer: false },
        );
      } else {
        allies = allies.map((a, i) => ({ ...a, isPlayer: i === pIdx }));
      }
      enemies = enemies.map((a) => ({ ...a, isPlayer: false }));
    } else {
      const lu = buildLineup(config.playerHeroId, config.playerRole, this.seed);
      allies = lu.allies.slice().sort((a, b) => a.slot - b.slot);
      enemies = lu.enemies.slice().sort((a, b) => a.slot - b.slot);
    }

    this.state = {
      time: 0,
      phase: 'playing',
      winner: null,
      endReason: null,
      heroes: [],
      minions: [],
      towers: [],
      crystals: [],
      monsters: [],
      projectiles: [],
      areaEffects: [],
      blueKills: 0,
      redKills: 0,
      blueGold: 0,
      redGold: 0,
      wave: 0,
      nextWaveTime: MATCH.firstWaveTime,
      firstBlood: false,
      playerEntityId: 0,
      teamBuffs: {
        blue: { tyrant: 0, overlord: 0 },
        red: { tyrant: 0, overlord: 0 },
      },
      events: [],
    };

    // ---- Heroes (ids start at 1, global allocator) -----------------------
    const autoLevel = config.autoLevel ?? true;
    for (let i = 0; i < allies.length; i++) {
      const slotInfo = allies[i];
      const arcana: ArcanaId = slotInfo.isPlayer
        ? ARCANA[config.playerArcana]
          ? config.playerArcana
          : HEROES[slotInfo.heroId].recommendedArcana
        : HEROES[slotInfo.heroId].recommendedArcana;
      this.createHero('blue', slotInfo, arcana, autoLevel);
    }
    for (const slotInfo of enemies) {
      this.createHero('red', slotInfo, HEROES[slotInfo.heroId].recommendedArcana, autoLevel);
    }
    const playerHero = this.state.heroes.find((h) => h.isPlayer) ?? this.state.heroes[0];
    this.state.playerEntityId = playerHero.id;
    // Player-facing automation toggles. Bots keep their own defaults: they
    // always auto-attack while idle and buy through their shop routine.
    playerHero.autoAttack = config.autoAttack ?? true;
    playerHero.autoBuy = config.autoBuy ?? false;

    // ---- Towers ----------------------------------------------------------
    for (const def of TOWER_DEFS) {
      const st = MATCH.tower[def.tier];
      const id = this.nextId++;
      const maxHp = st.hp;
      const stats = makeStats({
        maxHp,
        maxMp: 100,
        hpRegen: 0,
        mpRegen: 0,
        attackDamage: st.attack,
        abilityPower: 0,
        armor: st.armor,
        magicResist: st.mr,
        attackSpeed: 1 / st.interval,
        moveSpeed: 0,
        attackRange: st.range,
        critDamage: 1.5,
      });
      const tower: Tower = {
        id,
        kind: 'tower',
        team: def.team,
        name: `${TEAM_LABEL[def.team]}${TIER_LABEL[def.tier]}`,
        pos: { ...def.pos },
        prevPos: { ...def.pos },
        facing: def.team === 'blue' ? -Math.PI / 4 : (Math.PI * 3) / 4,
        radius: 1.75,
        hp: maxHp,
        maxHp,
        mp: 100,
        maxMp: 100,
        shield: 0,
        alive: true,
        level: 1,
        stats,
        statuses: [],
        buffs: [],
        attackCooldown: 0,
        attackTargetId: null,
        lastDamagedBy: null,
        lastDamagedTime: -99,
        lastAttackTime: -99,
        hitFlash: 0,
        lane: def.lane,
        tier: def.tier,
        order: def.order,
        range: st.range,
        attackInterval: st.interval,
        attackDamage: st.attack,
        targetId: null,
        protected: def.tier !== 1,
        aggroHeroId: null,
        aggroTimer: 0,
        consecutiveHits: 0,
        lastTargetId: null,
        destroyedAt: null,
      };
      this.state.towers.push(tower);
      this.entityMap.set(id, tower);
    }

    // ---- Crystals --------------------------------------------------------
    for (const team of ['blue', 'red'] as Team[]) {
      const center = team === 'blue' ? BLUE_BASE : RED_BASE;
      const st = MATCH.crystal;
      const id = this.nextId++;
      const stats = makeStats({
        maxHp: st.hp,
        maxMp: 100,
        hpRegen: 0,
        mpRegen: 0,
        attackDamage: 0,
        abilityPower: 0,
        armor: st.armor,
        magicResist: st.mr,
        attackSpeed: 1 / st.interval,
        moveSpeed: 0,
        attackRange: 0,
        critDamage: 1.5,
      });
      const crystal: Crystal = {
        id,
        kind: 'crystal',
        team,
        name: `${TEAM_LABEL[team]}水晶`,
        pos: { ...center },
        prevPos: { ...center },
        facing: team === 'blue' ? -Math.PI / 4 : (Math.PI * 3) / 4,
        radius: 2.4,
        hp: st.hp,
        maxHp: st.hp,
        mp: 100,
        maxMp: 100,
        shield: 0,
        alive: true,
        level: 1,
        stats,
        statuses: [],
        buffs: [],
        attackCooldown: 0,
        attackTargetId: null,
        lastDamagedBy: null,
        lastDamagedTime: -99,
        lastAttackTime: -99,
        hitFlash: 0,
        protected: true,
        destroyedAt: null,
      };
      this.state.crystals.push(crystal);
      this.entityMap.set(id, crystal);
    }

    // ---- Monsters (all 10 camps persist in state) ------------------------
    for (const camp of CAMP_DEFS) {
      const st = MATCH.monster[camp.type];
      const id = this.nextId++;
      const stats = makeStats({
        maxHp: st.hp,
        maxMp: 100,
        hpRegen: 0,
        mpRegen: 0,
        attackDamage: st.ad,
        abilityPower: 0,
        armor: st.armor,
        magicResist: st.mr,
        attackSpeed: st.as,
        moveSpeed: st.ms,
        attackRange: st.range,
        critDamage: 1.5,
      });
      const buffReward: Monster['buffReward'] =
        camp.type === 'blueBuff'
          ? 'blue'
          : camp.type === 'redBuff'
            ? 'red'
            : camp.type === 'tyrant'
              ? 'tyrant'
              : camp.type === 'overlord'
                ? 'overlord'
                : null;
      const firstSpawn = camp.isBoss ? MATCH.firstBossTime : camp.firstSpawn;
      const monster: Monster = {
        id,
        kind: 'monster',
        team: 'neutral',
        name: MONSTER_NAMES[camp.type],
        pos: { ...camp.pos },
        prevPos: { ...camp.pos },
        facing: camp.type === 'tyrant' || camp.type === 'overlord' ? (camp.pos.x > 0 ? Math.PI * 0.75 : -Math.PI * 0.25) : 0,
        radius: st.radius,
        hp: st.hp,
        maxHp: st.hp,
        mp: 100,
        maxMp: 100,
        shield: 0,
        alive: false,
        level: 1,
        stats,
        statuses: [],
        buffs: [],
        attackCooldown: 0,
        attackTargetId: null,
        lastDamagedBy: null,
        lastDamagedTime: -99,
        lastAttackTime: -99,
        hitFlash: 0,
        monsterType: camp.type,
        campId: camp.id,
        homePos: { ...camp.pos },
        leashRange: camp.isBoss ? BOSS_LEASH : MONSTER_LEASH,
        aggroTargetId: null,
        respawnTimer: firstSpawn,
        respawnDuration: camp.respawn,
        isBoss: camp.isBoss,
        active: false,
        nextSpawnTime: firstSpawn,
        buffReward,
        goldValue: camp.isBoss ? MATCH.bossKillGold : (MATCH.campGold[camp.type] ?? st.gold),
        xpValue: camp.isBoss ? MATCH.bossKillXp : (MATCH.campXp[camp.type] ?? st.xp),
        attackRange: st.range,
        attackInterval: 1 / st.as,
        attackDamage: st.ad,
        specialCooldown: 0,
        enraged: false,
        hitIds: [],
      };
      this.state.monsters.push(monster);
      this.entityMap.set(id, monster);
    }

    // Initial economy: starting gold counts towards team totals.
    this.state.blueGold = 0;
    this.state.redGold = 0;
    for (const h of this.state.heroes) {
      if (h.team === 'blue') this.state.blueGold += MATCH.startingGold;
      else this.state.redGold += MATCH.startingGold;
    }

    // Initial auto-level + stats (auras included) so the first snapshot is sane.
    for (const h of this.state.heroes) {
      this.autoSpendSkillPoints(h);
    }
    this.updateAuras(true);
  }

  /** Builds a walkable route through all lane waypoints (start included). */
  private buildLaneRoute(waypoints: Vec2[]): Vec2[] {
    if (waypoints.length === 0) return [];
    const route: Vec2[] = [{ x: waypoints[0].x, z: waypoints[0].z }];
    let cur: Vec2 = { x: waypoints[0].x, z: waypoints[0].z };
    for (let i = 1; i < waypoints.length; i++) {
      const seg = this.nav.findPath(cur, waypoints[i], 1.0);
      for (const p of seg) {
        const last = route[route.length - 1];
        if (!last || distance(last, p) > 0.35) route.push({ x: p.x, z: p.z });
      }
      cur = route[route.length - 1];
    }
    return route;
  }

  // =========================================================================
  // Construction helpers
  // =========================================================================

  private createHero(team: Team, info: LineupSlot, arcana: ArcanaId, autoLevel: boolean): Hero {
    const def = HEROES[info.heroId];
    const id = this.nextId++;
    const spawn = getSpawnPoint(team, info.slot);
    const enemyBase = team === 'blue' ? RED_BASE : BLUE_BASE;
    const facing = angleOf(sub(enemyBase, spawn));
    const emptyItems: (ItemId | null)[] = [null, null, null, null, null, null];
    const hero: Hero = {
      id,
      kind: 'hero',
      team,
      name: def.name,
      pos: { ...spawn },
      prevPos: { ...spawn },
      facing,
      radius: HERO_RADIUS,
      hp: 0,
      maxHp: 0,
      mp: 0,
      maxMp: 0,
      shield: 0,
      alive: true,
      level: 1,
      stats: makeStats(),
      statuses: [],
      buffs: [],
      attackCooldown: 0,
      attackTargetId: null,
      lastDamagedBy: null,
      lastDamagedTime: -99,
      lastAttackTime: -99,
      hitFlash: 0,
      heroId: info.heroId,
      role: info.role,
      isPlayer: !!info.isPlayer,
      slot: info.slot,
      xp: 0,
      xpToNext: MATCH.xpForLevel(1),
      gold: MATCH.startingGold,
      totalGold: MATCH.startingGold,
      items: emptyItems,
      itemCooldowns: {},
      skillLevels: [1, 1, 1, 1],
      skillCooldowns: [0, 0, 0, 0],
      skillPoints: 1,
      autoLevel,
      autoAttack: true,
      autoBuy: false,
      passiveCooldown: 0,
      passiveStacks: 0,
      passiveTimer: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
      cs: 0,
      damageDealt: 0,
      damageTaken: 0,
      healingDone: 0,
      respawnTimer: 0,
      recall: { active: false, elapsed: 0, duration: MATCH.recallDuration },
      recallCooldown: 0,
      moveTarget: null,
      movePath: null,
      moveDir: null,
      commandAttackTargetId: null,
      castLock: 0,
      castSlot: null,
      castAim: null,
      dash: null,
      channel: null,
      assisters: {},
      arcana,
      lastHeroDamageTime: -99,
      lastHeroAttackTime: -99,
      attackCounter: 0,
      empoweredAttack: null,
      inFountain: true,
      damageShielded: 0,
    };
    // Compute max HP/MP & fill HP/MP (old max was 0, so both become full).
    this.computeHeroStats(hero);
    hero.hp = hero.maxHp;
    hero.mp = hero.maxMp;
    this.state.heroes.push(hero);
    this.entityMap.set(id, hero);
    return hero;
  }

  // =========================================================================
  // Public lookups
  // =========================================================================

  getHero(id: number): Hero | undefined {
    const u = this.entityMap.get(id);
    return u && u.kind === 'hero' ? (u as Hero) : undefined;
  }

  getEntity(id: number): Unit | undefined {
    return this.entityMap.get(id);
  }

  getPlayer(): Hero {
    return this.getHero(this.state.playerEntityId) ?? this.state.heroes[0];
  }

  getHeroes(team?: Team): Hero[] {
    if (!team) return this.state.heroes.slice();
    return this.state.heroes.filter((h) => h.team === team);
  }

  getEnemyHeroes(team: Team): Hero[] {
    return this.state.heroes.filter((h) => h.team !== team);
  }

  getAllyHeroes(team: Team): Hero[] {
    return this.state.heroes.filter((h) => h.team === team);
  }

  getMinions(team?: Team): Minion[] {
    if (!team) return this.state.minions.filter((m) => m.alive && !m.removed);
    return this.state.minions.filter((m) => m.alive && !m.removed && m.team === team);
  }

  getTowers(team?: Team): Tower[] {
    if (!team) return this.state.towers.slice();
    return this.state.towers.filter((t) => t.team === team);
  }

  getMonsters(): Monster[] {
    return this.state.monsters.slice();
  }

  getCrystal(team: Team): Crystal {
    const c = this.state.crystals.find((x) => x.team === team);
    if (c) return c;
    // Should never happen; defensive fallback.
    return this.state.crystals[0];
  }

  // =========================================================================
  // Events
  // =========================================================================

  private emit(ev: SimEvent): void {
    this.state.events.push(ev);
  }

  drainEvents(): SimEvent[] {
    const out = this.state.events;
    this.state.events = [];
    return out;
  }

  emitSfx(name: Extract<SimEvent, { type: 'sfx' }>['name'], pos?: Vec2, volume?: number): void {
    const ev: Extract<SimEvent, { type: 'sfx' }> = { type: 'sfx', time: this.state.time, name };
    if (pos) ev.pos = { x: pos.x, z: pos.z };
    if (volume !== undefined) ev.volume = volume;
    this.emit(ev);
  }

  private failSkill(hero: Hero, slot: number, reason: SkillFailReason): void {
    this.emit({ type: 'skillFail', time: this.state.time, casterId: hero.id, slot, reason });
    if (hero.isPlayer) this.emitSfx('error', hero.pos, 0.4);
  }

  private announce(
    text: string,
    kind: Extract<SimEvent, { type: 'announcement' }>['kind'],
    subtext?: string,
    team?: Team,
  ): void {
    const ev: Extract<SimEvent, { type: 'announcement' }> = { type: 'announcement', time: this.state.time, text, kind };
    if (subtext !== undefined) ev.subtext = subtext;
    if (team !== undefined) ev.team = team;
    this.emit(ev);
  }

  // =========================================================================
  // Stats, buffs, passives
  // =========================================================================

  private buffInfo(id: string): { name: string; source: BuffSource; description?: string } {
    switch (id) {
      case 'redBuff':
        return { name: '猩红之力', source: 'redBuff', description: '+15% 物理攻击；普攻附带 3 秒灼烧（每秒 20 + 5% AD 物理伤害）。' };
      case 'blueBuff':
        return { name: '蔚蓝之力', source: 'blueBuff', description: '+20% 冷却缩减（受 40% 上限约束），每秒回复 2% 最大法力。' };
      case 'tyrant':
        return { name: '暴君之力', source: 'tyrant', description: '全队：+12% 造成伤害，+8% 移动速度。' };
      case 'overlord':
        return { name: '主宰之力', source: 'overlord', description: '全队：+10% 造成伤害，+10% 减伤；并召唤主宰先锋。' };
      case 'hanxin_w':
        return { name: '背水一战', source: 'skill', description: '下一次普攻强化并减速 30%。' };
      case 'houyi_q':
        return { name: '多重箭矢', source: 'skill', description: '每次普攻额外射出 2 支箭。' };
      default:
        return { name: id, source: 'skill' };
    }
  }

  hasBuff(hero: Hero, id: string): boolean {
    for (const b of hero.buffs) if (b.id === id) return true;
    return false;
  }

  addBuff(hero: Hero, id: string, duration: number, emitEvent = true): void {
    if (!hero) return;
    const info = this.buffInfo(id);
    let b = hero.buffs.find((x) => x.id === id);
    if (b) {
      b.remaining = duration;
      b.duration = Math.max(b.duration, duration);
    } else {
      b = { id, name: info.name, remaining: duration, duration, source: info.source };
      if (info.description) b.description = info.description;
      hero.buffs.push(b);
    }
    this.computeHeroStats(hero);
    if (emitEvent) {
      this.emit({ type: 'buff', time: this.state.time, heroId: hero.id, buffId: id, name: b.name, duration, pos: copyUnitPos(hero) });
    }
  }

  removeBuff(hero: Hero, id: string): boolean {
    const idx = hero.buffs.findIndex((b) => b.id === id);
    if (idx < 0) return false;
    hero.buffs.splice(idx, 1);
    this.computeHeroStats(hero);
    return true;
  }

  /** Recomputes the hero's derived stats from level, arcana, items, buffs and statuses. */
  computeHeroStats(hero: Hero): void {
    const def = HEROES[hero.heroId];
    if (!def) return;
    const out: Stats = { ...def.stats.base };
    addStatsInPlace(out, def.stats.growth, hero.level - 1);
    addStatsInPlace(out, ARCANA[hero.arcana]?.stats, 1);
    addStatsInPlace(out, collectItemStats(hero), 1);

    let asPct = 0;
    let msPct = 0;
    let cdr = out.cooldownReduction;
    let dmgTaken = out.damageTakenPct;
    let crit = out.critChance;
    let ls = out.lifesteal;
    for (const s of hero.statuses) {
      switch (s.kind) {
        case 'speed':
          msPct += s.value;
          break;
        case 'slow':
          msPct -= s.value;
          break;
        case 'attackSpeed':
          asPct += s.value;
          break;
        case 'damageBuff':
          out.damageDealtPct += s.value;
          break;
        case 'damageReduction':
          dmgTaken += s.value;
          break;
        case 'critBuff':
          crit += s.value;
          break;
        case 'lifestealBuff':
          ls += s.value;
          break;
        case 'cooldownBuff':
          if (s.data?.type !== 'rate') cdr += s.value;
          break;
        default:
          break;
      }
    }

    if (this.auraState.get(hero.id)) {
      out.armor += ITEM_PASSIVE.guardianAuraArmor;
      out.magicResist += ITEM_PASSIVE.guardianAuraMagicResist;
    }
    if (this.hasBuff(hero, 'redBuff')) out.attackDamage *= 1.15;
    if (this.hasBuff(hero, 'blueBuff')) cdr += 0.2;
    if (this.hasBuff(hero, 'tyrant')) {
      out.damageDealtPct += 0.12;
      msPct += 0.08;
    }
    if (this.hasBuff(hero, 'overlord')) {
      out.damageDealtPct += 0.1;
      dmgTaken += 0.1;
    }
    if (hero.heroId === 'houyi') asPct += 0.04 * hero.passiveStacks;
    if (hero.heroId === 'lianpo' && hero.passiveStacks > 0) {
      const mult = 1 + 0.03 * hero.passiveStacks;
      out.armor *= mult;
      out.magicResist *= mult;
    }
    if (hero.heroId === 'libai' && hero.passiveStacks >= 4) msPct += 0.1;
    if (hasItem(hero, 'rabadon')) out.abilityPower *= ITEM_PASSIVE.rabadonApMultiplier;

    out.cooldownReduction = clamp(cdr, 0, MATCH.maxCooldownReduction);
    out.attackSpeed = clamp(out.attackSpeed * (1 + asPct), 0.2, MATCH.maxAttackSpeed);
    out.moveSpeed = Math.max(0.8, out.moveSpeed * (1 + msPct));
    out.critChance = clamp(crit, 0, 1);
    out.damageTakenPct = clamp(dmgTaken, 0, 0.9);
    out.tenacity = clamp(out.tenacity, 0, MATCH.maxTenacity);
    out.lifesteal = Math.max(0, ls);
    out.maxHp = Math.max(1, out.maxHp);
    out.maxMp = Math.max(0, out.maxMp);
    out.attackDamage = Math.max(0, out.attackDamage);
    out.abilityPower = Math.max(0, out.abilityPower);

    const oldMaxHp = hero.maxHp;
    const oldMaxMp = hero.maxMp;
    hero.stats = out;
    hero.maxHp = out.maxHp;
    hero.maxMp = out.maxMp;
    if (hero.alive) {
      if (hero.maxHp > oldMaxHp) hero.hp += hero.maxHp - oldMaxHp;
      if (hero.maxMp > oldMaxMp) hero.mp += hero.maxMp - oldMaxMp;
      hero.hp = clamp(hero.hp, 0, hero.maxHp);
      hero.mp = clamp(hero.mp, 0, hero.maxMp);
    } else {
      hero.hp = 0;
      hero.mp = Math.min(hero.mp, hero.maxMp);
    }
  }

  private updateAuras(force = false): void {
    for (const h of this.state.heroes) {
      let active = false;
      if (h.alive) {
        for (const ally of this.state.heroes) {
          if (ally.team === h.team && ally.alive && hasItem(ally, 'guardianGlory') && distance(ally.pos, h.pos) <= ITEM_PASSIVE.guardianAuraRadius) {
            active = true;
            break;
          }
        }
      }
      const prev = this.auraState.get(h.id) ?? false;
      if (active !== prev || force) {
        this.auraState.set(h.id, active);
        this.computeHeroStats(h);
      }
    }
  }

  gainLibaiStacks(hero: Hero, amount: number): void {
    if (!hero.alive || hero.heroId !== 'libai' || amount <= 0) return;
    const before = hero.passiveStacks;
    hero.passiveStacks = Math.min(4, hero.passiveStacks + amount);
    if (hero.passiveStacks !== before) {
      this.computeHeroStats(hero);
      if (hero.passiveStacks >= 4 && before < 4) {
        this.emit({ type: 'buff', time: this.state.time, heroId: hero.id, buffId: 'libai_full', name: '剑气圆满', duration: 0, pos: copyUnitPos(hero) });
      }
    }
  }

  setRecast(hero: Hero, slot: number, skillId: string, origin: Vec2, windowSec = 3): void {
    this.recasts.set(hero.id, { slot, skillId, expiresAt: this.state.time + windowSec, origin: { x: origin.x, z: origin.z } });
  }

  getRecast(heroId: number): RecastState | undefined {
    return this.recasts.get(heroId);
  }

  clearRecast(heroId: number): void {
    this.recasts.delete(heroId);
  }

  setEmpowered(hero: Hero, id: string, duration = 3): void {
    hero.empoweredAttack = id;
    this.empoweredExpiry.set(hero.id, this.state.time + duration);
  }

  private consumeEmpowered(hero: Hero): string | null {
    if (!hero.empoweredAttack) return null;
    const expiry = this.empoweredExpiry.get(hero.id) ?? 0;
    const id = hero.empoweredAttack;
    hero.empoweredAttack = null;
    this.empoweredExpiry.delete(hero.id);
    if (expiry < this.state.time) return null;
    return id;
  }

  // =========================================================================
  // Status effects
  // =========================================================================

  private isControlImmune(target: Unit, kind: StatusKind): boolean {
    if (target.kind === 'hero') {
      const h = target as Hero;
      if (h.channel && h.channel.skillId === 'lianpo_r') return true;
      if (h.channel && h.channel.skillId === 'libai_r') return true;
    }
    if (target.kind === 'monster') {
      const m = target as Monster;
      if (m.isBoss && kind !== 'slow') return true;
    }
    if (target.kind === 'tower' || target.kind === 'crystal') return true;
    return false;
  }

  /**
   * Applies (or refreshes) a status effect. Returns the status or null when it
   * was blocked (immune / dead).
   */
  applyStatus(target: Unit | null | undefined, def: StatusInput): StatusEffect | null {
    if (!target || !target.alive || target.removed) return null;
    const kind = def.kind;
    const control = CONTROL_KINDS.includes(kind);
    let duration = Math.max(0, def.duration);
    if (!(duration > 0)) return null;
    if (control) {
      if (this.isControlImmune(target, kind) || hasStatusKind(target, 'invulnerable')) return null;
      if (target.kind === 'tower' || target.kind === 'crystal') return null;
      const tenacity = target.kind === 'hero' ? clamp((target as Hero).stats.tenacity, 0, MATCH.maxTenacity) : 0;
      duration *= 1 - tenacity;
      if (duration <= 0.01) return null;
    }
    const key = def.key ?? (typeof def.data?.key === 'string' ? def.data.key : kind);
    let existing: StatusEffect | undefined;
    if (control || kind === 'burn') {
      existing = target.statuses.find((s) => s.kind === kind);
    } else if (def.key !== undefined) {
      existing = target.statuses.find((s) => s.kind === kind && statusKeyOf(s) === key);
    }

    let status: StatusEffect;
    if (existing) {
      status = existing;
      if (kind === 'slow') {
        status.value = Math.max(status.value, def.value ?? 0);
        status.remaining = Math.max(status.remaining, duration);
        status.duration = Math.max(status.duration, duration);
        if (def.sourceId != null) status.sourceId = def.sourceId;
      } else if (control) {
        if (existing.remaining <= duration) {
          existing.remaining = duration;
          existing.duration = duration;
          existing.value = def.value ?? 0;
          existing.sourceId = def.sourceId ?? null;
        }
      } else if (kind === 'burn') {
        status.remaining = duration;
        status.duration = duration;
        status.value = def.value ?? status.value;
        status.tickDamage = def.tickDamage ?? status.tickDamage;
        status.tickDamageType = def.tickDamageType ?? status.tickDamageType;
        status.tickSourceId = def.tickSourceId ?? status.tickSourceId ?? def.sourceId ?? null;
        status.sourceId = def.sourceId ?? status.sourceId;
        if (!status.tickInterval) status.tickInterval = def.tickInterval ?? 1;
        if (status.tickTimer === undefined) status.tickTimer = status.tickInterval;
      } else {
        status.remaining = Math.max(status.remaining, duration);
        status.duration = Math.max(status.duration, duration);
        status.value = def.value ?? status.value;
        if (def.stacks !== undefined) status.stacks = def.stacks;
        if (def.maxStacks !== undefined) status.maxStacks = def.maxStacks;
        if (def.tickDamage !== undefined) status.tickDamage = def.tickDamage;
        if (def.tickInterval !== undefined && !status.tickInterval) status.tickInterval = def.tickInterval;
        if (def.data) status.data = { ...(status.data ?? {}), ...def.data };
        if (def.sourceId != null) status.sourceId = def.sourceId;
      }
    } else {
      const tickInterval = def.tickInterval;
      const isTick = def.tickDamage !== undefined || kind === 'healOverTime';
      const st: StatusEffect = {
        id: this.nextStatusId++,
        kind,
        sourceId: def.sourceId ?? null,
        duration,
        remaining: duration,
        value: def.value ?? 0,
        stacks: def.stacks ?? 1,
      };
      if (def.maxStacks !== undefined) st.maxStacks = def.maxStacks;
      if (isTick) {
        st.tickInterval = tickInterval ?? 1;
        st.tickTimer = st.tickInterval;
      }
      if (def.tickDamage !== undefined) st.tickDamage = def.tickDamage;
      if (def.tickDamageType !== undefined) st.tickDamageType = def.tickDamageType;
      if (def.tickSourceId !== undefined) st.tickSourceId = def.tickSourceId;
      const data = { ...(def.data ?? {}) };
      if (def.key !== undefined) data.key = def.key;
      if (Object.keys(data).length > 0) st.data = data;
      target.statuses.push(st);
      status = st;
    }

    // Event + interruption side effects for control effects.
    if (control) {
      this.emit({
        type: 'status',
        time: this.state.time,
        targetId: target.id,
        sourceId: def.sourceId ?? null,
        kind,
        duration,
        pos: copyUnitPos(target),
      });
      if (HARD_CONTROL.includes(kind) || kind === 'silence' || kind === 'root') {
        if (target.kind === 'hero') this.cancelRecallInternal(target as Hero);
      }
      if (target.kind === 'hero') {
        const h = target as Hero;
        if (HARD_CONTROL.includes(kind)) {
          this.cancelChannelInternal(h);
          this.interruptDash(h);
        } else if (kind === 'silence') {
          this.cancelChannelInternal(h);
        }
        if (kind === 'stun' || kind === 'knockup' || kind === 'charm') {
          this.emitSfx('stun', h.pos, 0.45);
        }
      }
    }
    if (target.kind === 'hero' && STAT_STATUS_KINDS.includes(kind)) {
      this.computeHeroStats(target as Hero);
    }
    return status;
  }

  private tickStatuses(unit: Unit, dt: number): void {
    if (unit.statuses.length === 0) return;
    const due: StatusEffect[] = [];
    const list = unit.statuses;
    for (const s of list) {
      s.remaining -= dt;
      if (s.tickDamage !== undefined || s.kind === 'healOverTime') {
        const interval = s.tickInterval && s.tickInterval > 0 ? s.tickInterval : 1;
        if (s.tickTimer === undefined) s.tickTimer = interval;
        s.tickTimer -= dt;
        // Prevent runaway ticks for large dt; limit catch-up to 2 ticks per step.
        let guard = 0;
        while (s.tickTimer <= 0 && guard < 2) {
          s.tickTimer += interval;
          guard++;
          due.push(s);
        }
      }
    }
    // Process due ticks first so that a DoT/HoT landing on the same step as
    // its expiry still gets its final tick.
    for (const s of due) {
      if (!unit.alive || unit.removed) break;
      // Skip if the status was removed from the unit while processing.
      if (!unit.statuses.includes(s)) continue;
      if (s.tickDamage !== undefined && s.tickDamage > 0) {
        const src = s.tickSourceId != null ? (this.entityMap.get(s.tickSourceId) ?? null) : null;
        const srcId = s.tickSourceId ?? s.sourceId ?? null;
        this.dealDamage(src, unit, s.tickDamage, {
          damageType: s.tickDamageType ?? 'physical',
          isSkill: false,
          skillId: s.kind === 'burn' ? 'redBuff' : s.kind,
          noLifesteal: true,
          noOnHit: true,
        });
        // Keep lastDamagedBy pointing at the hero who applied the DoT when applicable.
        if (srcId != null && unit.alive) unit.lastDamagedBy = srcId;
      } else if (s.kind === 'healOverTime' && s.value > 0) {
        this.healUnit(unit, s.value, s.sourceId != null ? (this.entityMap.get(s.sourceId) ?? null) : null, {});
      }
    }
    if (!unit.alive || unit.removed) return;
    // Remove expired statuses (a shield expiring removes its remaining value).
    let changed = false;
    let shieldExpired = false;
    for (const s of unit.statuses) {
      if (s.remaining <= 0 || (s.kind === 'shield' && s.value <= 1e-6)) {
        if (s.kind === 'shield') shieldExpired = true;
        else changed = true;
      }
    }
    if (shieldExpired || changed) {
      const next: StatusEffect[] = [];
      for (const s of unit.statuses) {
        if (s.remaining <= 0 || (s.kind === 'shield' && s.value <= 1e-6)) {
          if (s.kind === 'shield') {
            unit.shield = Math.max(0, unit.shield - Math.max(0, s.value));
          }
          continue;
        }
        next.push(s);
      }
      unit.statuses = next;
      if (changed && unit.kind === 'hero') this.computeHeroStats(unit as Hero);
    }
  }

  // =========================================================================
  // Damage & healing core
  // =========================================================================

  addShield(target: Unit | null | undefined, amount: number, duration: number, source: Unit | null): number {
    if (!target || !target.alive || target.removed || !(amount > 0)) return 0;
    let amt = amount;
    if (source && source.kind === 'hero') amt *= 1 + (source as Hero).stats.shieldPower;
    amt = Math.round(amt * 100) / 100;
    if (!(amt > 0)) return 0;
    target.shield += amt;
    const st: StatusEffect = {
      id: this.nextStatusId++,
      kind: 'shield',
      sourceId: source ? source.id : null,
      duration: Math.max(0.05, duration),
      remaining: Math.max(0.05, duration),
      value: amt,
      stacks: 1,
      data: { key: `shield_${this.nextStatusId}` },
    };
    target.statuses.push(st);
    this.emit({
      type: 'shield',
      time: this.state.time,
      targetId: target.id,
      sourceId: source ? source.id : null,
      amount: amt,
      pos: copyUnitPos(target),
    });
    return amt;
  }

  healUnit(
    target: Unit | null | undefined,
    amount: number,
    source: Unit | null,
    opts: HealOptions = {},
  ): number {
    if (!target || !target.alive || target.removed || !(amount > 0)) return 0;
    let amt = amount;
    const srcHero = source && source.kind === 'hero' ? (source as Hero) : null;
    if (srcHero && opts.applyHealPower !== false) amt *= 1 + srcHero.stats.healPower;
    const actual = Math.min(amt, Math.max(0, target.maxHp - target.hp));
    if (actual <= 0) return 0;
    target.hp = Math.min(target.maxHp, target.hp + actual);
    if (srcHero && opts.countHealing !== false) srcHero.healingDone += actual;
    if (!opts.silent) {
      this.emit({
        type: 'heal',
        time: this.state.time,
        targetId: target.id,
        sourceId: source ? source.id : null,
        amount: actual,
        pos: copyUnitPos(target),
      });
    }
    return actual;
  }

  /**
   * Accumulates HP restored by continuous regeneration (fountain, natural
   * regen, Warmog's out-of-combat regen) and emits one `regen` event per
   * interval. The emitted amount is the actual HP gained, so the floating
   * "+N" never overstates healing when the hero is nearly full.
   */
  private accumulateRegenFloat(hero: Hero, restored: number, dt: number): void {
    if (hero.hp >= hero.maxHp) {
      // Fully healed: drop any sub-interval remainder so the next regen
      // window starts clean and never shows a stale "+N".
      this.regenFloats.delete(hero.id);
      return;
    }
    if (!(restored > 0)) return;
    let pending = this.regenFloats.get(hero.id);
    if (!pending) {
      pending = { amount: 0, elapsed: 0 };
      this.regenFloats.set(hero.id, pending);
    }
    pending.amount += restored;
    pending.elapsed += dt;
    if (pending.elapsed + 1e-9 < MATCH.regenFloatInterval) return;
    pending.elapsed -= MATCH.regenFloatInterval;
    const amount = pending.amount;
    pending.amount = 0;
    // Never emit a "+0" float for an amount that rounds away.
    if (amount < 0.5) return;
    this.emit({
      type: 'regen',
      time: this.state.time,
      targetId: hero.id,
      amount,
      pos: copyUnitPos(hero),
    });
  }

  /**
   * Displaces a unit away from `from` by up to `dist` world units. Used by
   * knock-back riders (Houyi's ultimate). Structures are immune.
   */
  knockback(target: Unit | null | undefined, from: Vec2, dist: number): void {
    if (!target || !target.alive || target.removed) return;
    if (target.kind === 'tower' || target.kind === 'crystal') return;
    const dx = target.pos.x - from.x;
    const dz = target.pos.z - from.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4 || !(dist > 0)) return;
    const ux = dx / len;
    const uz = dz / len;
    let moved = 0;
    const stepSize = 0.35;
    while (moved < dist) {
      const step = Math.min(stepSize, dist - moved);
      const nx = target.pos.x + ux * step;
      const nz = target.pos.z + uz * step;
      if (this.nav.blocked({ x: nx, z: nz }, target.radius * 0.9)) break;
      target.pos.x = nx;
      target.pos.z = nz;
      moved += step;
    }
  }

  /** Whether a unit can be hit by skills / AoE (structures & untargetable excluded). */
  canBeHitByAbility(target: Unit): boolean {
    if (!target || !target.alive || target.removed) return false;
    if (target.kind === 'tower' || target.kind === 'crystal') return false;
    if (hasStatusKind(target, 'untargetable')) return false;
    if (target.kind === 'monster' && !(target as Monster).active) return false;
    return true;
  }

  enemiesInRadius(
    team: Team,
    pos: Vec2,
    radius: number,
    opts: { heroesOnly?: boolean; includeStructures?: boolean; excludeId?: number } = {},
  ): Unit[] {
    const out: Unit[] = [];
    const consider = (u: Unit): void => {
      if (!u.alive || u.removed) return;
      if (u.id === opts.excludeId) return;
      if (!isEnemyFaction(team, u.team)) return;
      if (u.kind === 'tower' || u.kind === 'crystal') {
        if (!opts.includeStructures) return;
      } else if (opts.heroesOnly && u.kind !== 'hero') {
        return;
      } else if (!this.canBeHitByAbility(u)) {
        return;
      }
      // Hit radius is forgiving: large targets are easier to clip.
      if (distance(pos, u.pos) <= radius + u.radius * 0.5) out.push(u);
    };
    if (!opts.heroesOnly) {
      for (const m of this.state.minions) consider(m);
      for (const m of this.state.monsters) consider(m);
    }
    for (const h of this.state.heroes) consider(h);
    out.sort((a, b) => distance(pos, a.pos) - distance(pos, b.pos) || a.id - b.id);
    return out;
  }

  enemiesInCone(team: Team, origin: Vec2, dir: Vec2, range: number, halfAngleCos: number): Unit[] {
    const out: Unit[] = [];
    const d = normalize(dir);
    const consider = (u: Unit): void => {
      if (!u.alive || u.removed) return;
      if (!isEnemyFaction(team, u.team)) return;
      if (!this.canBeHitByAbility(u)) return;
      const dx = u.pos.x - origin.x;
      const dz = u.pos.z - origin.z;
      const dist = Math.hypot(dx, dz);
      if (dist > range + u.radius * 0.5) return;
      if (dist > 1.6) {
        const dot = (dx * d.x + dz * d.z) / Math.max(1e-6, dist);
        if (dot < halfAngleCos) return;
      }
      out.push(u);
    };
    for (const m of this.state.minions) consider(m);
    for (const m of this.state.monsters) consider(m);
    for (const h of this.state.heroes) consider(h);
    out.sort((a, b) => distance(origin, a.pos) - distance(origin, b.pos) || a.id - b.id);
    return out;
  }

  /** Resolves a single instance of damage and all of its consequences. */
  dealDamage(source: Unit | null, target: Unit, raw: number, opts: DamageOptions = {}): DamageResult {
    const res: DamageResult = {
      amount: 0,
      absorbed: 0,
      rawAmount: raw,
      crit: !!opts.crit,
      killed: false,
      prevented: null,
    };
    if (!target || !target.alive || target.removed) return res;
    if (!(raw > 0) || !Number.isFinite(raw)) return res;

    const damageType: DamageType = opts.damageType ?? 'physical';
    const sourceHero = source && source.kind === 'hero' ? (source as Hero) : null;
    const critMult = sourceHero ? Math.max(1, sourceHero.stats.critDamage) : 1.5;
    const rawAmount = raw * (opts.crit ? critMult : 1);
    res.rawAmount = rawAmount;

    // Structures respect their protection flag under all normal circumstances.
    if (target.kind === 'tower' && (target as Tower).protected) return res;
    if (target.kind === 'crystal' && (target as Crystal).protected) return res;

    // Invulnerable targets take nothing (but attacks/projectiles are consumed).
    if (hasStatusKind(target, 'invulnerable')) {
      res.prevented = null;
      // Emit a zero damage event so the UI can show the immunity / shield proc.
      this.emit({
        type: 'damage',
        time: this.state.time,
        targetId: target.id,
        sourceId: source ? source.id : null,
        amount: 0,
        rawAmount,
        absorbed: 0,
        damageType,
        crit: false,
        pos: copyUnitPos(target),
        isSkill: !!opts.isSkill,
        skillId: opts.skillId,
      });
      return res;
    }
    if (hasStatusKind(target, 'untargetable')) return res;

    // ---- Outgoing / incoming modifiers ---------------------------------
    let outgoing = 1;
    if (sourceHero) {
      outgoing += sourceHero.stats.damageDealtPct;
      if (
        hasItem(sourceHero, 'siegeBreaker') &&
        target.maxHp > 0 &&
        target.hp / target.maxHp < ITEM_PASSIVE.siegeHpThreshold
      ) {
        outgoing += ITEM_PASSIVE.siegeBonus;
      }
    }
    let reduction = 0;
    if (target.kind === 'hero') {
      const th = target as Hero;
      reduction += th.stats.damageTakenPct;
      if (th.heroId === 'lianpo' && (th.castLock > 0 || th.dash !== null || th.channel !== null)) reduction += 0.2;
      if (th.channel && th.channel.skillId === 'hanxin_e') reduction += 0.3;
    }
    reduction = clamp(reduction, 0, 0.9);

    // ---- Defense & penetration ------------------------------------------
    let defense = 0;
    if (damageType === 'physical') defense = target.stats.armor;
    else if (damageType === 'magic') defense = target.stats.magicResist;
    let pen = 0;
    if (sourceHero) {
      if (damageType === 'physical') pen = sourceHero.stats.armorPen;
      else if (damageType === 'magic') pen = sourceHero.stats.magicPen;
    }
    let shred = 0;
    for (const s of target.statuses) {
      if (damageType === 'physical' && s.kind === 'armorShred') shred += s.value * Math.max(1, s.stacks);
      if (damageType === 'magic' && s.kind === 'magicShred') shred += s.value * Math.max(1, s.stacks);
    }
    let defenseFactor = 1;
    if (damageType !== 'true') {
      const effDefense = Math.max(0, defense) * Math.max(0, 1 - pen - shred);
      defenseFactor = MATCH.armorConstant / (MATCH.armorConstant + effDefense);
    }
    let dmg = rawAmount * outgoing * defenseFactor * (1 - reduction);
    if (!Number.isFinite(dmg) || dmg < 0) dmg = 0;

    // ---- Shields ---------------------------------------------------------
    let absorbed = 0;
    if (!opts.ignoreShield && target.shield > 0) {
      absorbed = Math.min(target.shield, dmg);
      target.shield -= absorbed;
      let remaining = absorbed;
      for (const s of target.statuses) {
        if (s.kind !== 'shield' || remaining <= 0) continue;
        const take = Math.min(s.value, remaining);
        s.value -= take;
        remaining -= take;
      }
      if (target.kind === 'hero') (target as Hero).damageShielded += absorbed;
    }

    // ---- HP, lethal handling & survival passives --------------------------
    const before = target.hp;
    const incoming = Math.max(0, dmg - absorbed);
    let hpLost = 0;
    let killed = false;
    let saved: { prevented: 'guardianAngel' | 'bladeOfExile'; dmgAmount: number; healOnRevive: number } | null = null;
    if (incoming >= before - 1e-9 && incoming > 0) {
      if (target.kind === 'hero') saved = this.trySurvivalItem(target as Hero, before);
      if (saved) {
        hpLost = saved.dmgAmount;
        res.prevented = saved.prevented;
      } else {
        target.hp = 0;
        hpLost = before;
        killed = true;
      }
    } else {
      target.hp = Math.max(0, before - incoming);
      hpLost = before - target.hp;
    }
    res.amount = hpLost;
    res.absorbed = absorbed;
    res.killed = killed;

    // ---- Bookkeeping -------------------------------------------------------
    const time = this.state.time;
    target.lastDamagedBy = source ? source.id : null;
    target.lastDamagedTime = time;
    target.hitFlash = 0.12;
    const totalDealt = hpLost + absorbed;
    if (target.kind === 'hero') {
      const th = target as Hero;
      th.damageTaken += totalDealt;
      this.lastCombatTime.set(th.id, time);
    }
    if (sourceHero) {
      sourceHero.damageDealt += totalDealt;
      this.lastCombatTime.set(sourceHero.id, time);
    }

    this.emit({
      type: 'damage',
      time,
      targetId: target.id,
      sourceId: source ? source.id : null,
      amount: hpLost,
      rawAmount,
      absorbed,
      damageType,
      crit: !!opts.crit && !saved,
      pos: copyUnitPos(target),
      isSkill: !!opts.isSkill,
      skillId: opts.skillId,
    });
    if (saved && saved.prevented === 'guardianAngel' && saved.healOnRevive > 0) {
      this.emit({ type: 'heal', time, targetId: target.id, sourceId: source ? source.id : null, amount: saved.healOnRevive, pos: copyUnitPos(target) });
    }
    if (saved) {
      if (saved.prevented === 'bladeOfExile') {
        this.emitSfx('shield', target.pos, 0.8);
        this.emit({
          type: 'status',
          time,
          targetId: target.id,
          sourceId: target.id,
          kind: 'invulnerable',
          duration: ITEM_PASSIVE.bladeOfExileInvulnerable,
          pos: copyUnitPos(target),
        });
      } else {
        this.emitSfx('heal', target.pos, 0.8);
      }
    }

    // ---- Lifesteal -------------------------------------------------------
    if (
      sourceHero &&
      sourceHero.alive &&
      damageType === 'physical' &&
      !opts.noLifesteal &&
      target.kind !== 'tower' &&
      target.kind !== 'crystal' &&
      sourceHero.stats.lifesteal > 0 &&
      totalDealt > 0
    ) {
      const healAmt = totalDealt * sourceHero.stats.lifesteal;
      if (healAmt >= 1) {
        this.healUnit(sourceHero, healAmt, sourceHero, { applyHealPower: false });
      }
    }

    // ---- Hero-victim reactions -------------------------------------------
    if (target.kind === 'hero' && target.alive) {
      const victim = target as Hero;
      if (dmg > 0.5) this.cancelRecallInternal(victim);
      if (sourceHero && sourceHero.id !== victim.id && sourceHero.team !== victim.team) {
        victim.assisters[sourceHero.id] = time + MATCH.assistWindow;
        victim.lastHeroDamageTime = time;
        sourceHero.lastHeroAttackTime = time;
        this.triggerTowerAggro(sourceHero, victim);
      }
      const th = target as Hero;
      if (hpLost > 0.5 || absorbed > 0.5) {
        // 廉颇被动：受到伤害叠加战意
        if (th.heroId === 'lianpo' && (hpLost > 0.5 || absorbed > 0.5)) {
          th.passiveStacks = Math.min(5, th.passiveStacks + 1);
          th.passiveTimer = 5;
          this.computeHeroStats(th);
        }
        // 蔡文姬被动：受到伤害时治疗附近生命最低的友军
        if (th.heroId === 'caiwenji' && th.passiveCooldown <= 0 && hpLost > 0.5) {
          this.triggerCaiwenjiPassive(th);
        }
      }
    }

    // ---- Monster aggro -------------------------------------------------------
    if (target.kind === 'monster' && target.alive && sourceHero) {
      this.aggroMonster(target as Monster, sourceHero);
    }

    // ---- Death -------------------------------------------------------------
    if (killed) {
      this.killUnit(target, source, opts);
    } else if (target.alive) {
      // ---- Skill-hit rider effects (only for living targets) ---------------
      if (sourceHero && opts.isSkill && !opts.noOnHit) {
        const sid = opts.skillId ?? '';
        // Daji's passive & Diaochan's flower marks only come from their own skills.
        if (sourceHero.heroId === 'daji' && sid.startsWith('daji_')) this.applyDajiShred(sourceHero, target);
        if (sourceHero.heroId === 'diaochan' && sid.startsWith('diaochan_')) this.addDiaochanMark(sourceHero, target, 1);
        // Echo staff triggers on any skill hit (has its own short internal cooldown).
        if (hasItem(sourceHero, 'echoStaff') && sourceHero.alive) {
          const readyAt = this.echoReadyAt.get(sourceHero.id) ?? 0;
          if (time >= readyAt && target.kind !== 'tower' && target.kind !== 'crystal') {
            this.echoReadyAt.set(sourceHero.id, time + ITEM_PASSIVE.echoInternalCooldown);
            this.triggerEcho(sourceHero, target, sid);
          }
        }
      }
    }
    if (!killed && !target.alive) res.killed = true;
    return res;
  }

  private trySurvivalItem(hero: Hero, beforeHp: number): { prevented: 'guardianAngel' | 'bladeOfExile'; dmgAmount: number; healOnRevive: number } | null {
    if (hasItem(hero, 'bladeOfExile') && (hero.itemCooldowns['bladeOfExile'] ?? 0) <= 1e-6) {
      hero.hp = ITEM_PASSIVE.bladeOfExileHp;
      hero.itemCooldowns['bladeOfExile'] = ITEM_PASSIVE.bladeOfExileCooldown;
      this.applyStatus(hero, {
        kind: 'invulnerable',
        duration: ITEM_PASSIVE.bladeOfExileInvulnerable,
        sourceId: hero.id,
        key: 'bladeOfExile',
      });
      return { prevented: 'bladeOfExile', dmgAmount: Math.max(0, beforeHp - ITEM_PASSIVE.bladeOfExileHp), healOnRevive: 0 };
    }
    if (hasItem(hero, 'guardianAngel') && (hero.itemCooldowns['guardianAngel'] ?? 0) <= 1e-6) {
      const reviveHp = Math.round(hero.maxHp * ITEM_PASSIVE.guardianAngelRevivePct);
      hero.hp = Math.max(1, reviveHp);
      hero.itemCooldowns['guardianAngel'] = ITEM_PASSIVE.guardianAngelCooldown;
      return { prevented: 'guardianAngel', dmgAmount: beforeHp, healOnRevive: hero.hp };
    }
    return null;
  }

  private triggerCaiwenjiPassive(caster: Hero): void {
    let target: Hero | null = null;
    let bestRatio = Infinity;
    for (const ally of this.state.heroes) {
      if (ally.team !== caster.team || !ally.alive) continue;
      if (distance(ally.pos, caster.pos) > 6 + ally.radius) continue;
      const ratio = ally.hp / Math.max(1, ally.maxHp);
      if (ratio < bestRatio || (ratio === bestRatio && target && ally.id < target.id)) {
        bestRatio = ratio;
        target = ally;
      }
    }
    if (!target) return;
    caster.passiveCooldown = 6;
    const amount = 30 + 0.05 * caster.maxHp;
    this.healUnit(target, amount, caster, {});
    this.emitSfx('heal', target.pos, 0.4);
  }

  private triggerTowerAggro(attacker: Hero, victim: Hero): void {
    const time = this.state.time;
    for (const tower of this.state.towers) {
      if (!tower.alive || tower.team !== victim.team) continue;
      if (distance(attacker.pos, tower.pos) > tower.range + 2.0) continue;
      if (distance(victim.pos, tower.pos) > tower.range + victim.radius + 2.0) continue;
      tower.aggroHeroId = attacker.id;
      tower.aggroTimer = MATCH.towerAggroDuration;
    }
    void time;
  }

  private aggroMonster(monster: Monster, hero: Hero): void {
    if (!monster.alive || !monster.active) return;
    if (monster.aggroTargetId !== hero.id) {
      monster.aggroTargetId = hero.id;
    }
  }

  // ---- Item / hero passive riders ------------------------------------------

  applyDajiShred(hero: Hero, target: Unit): void {
    if (!target.alive) return;
    let st = target.statuses.find((s) => s.kind === 'magicShred' && s.sourceId === hero.id);
    if (!st) {
      st = {
        id: this.nextStatusId++,
        kind: 'magicShred',
        sourceId: hero.id,
        duration: 3,
        remaining: 3,
        value: 0.15,
        stacks: 1,
        maxStacks: 2,
        data: { key: 'daji_passive' },
      };
      target.statuses.push(st);
    } else {
      st.stacks = Math.min(2, st.stacks + 1);
      st.remaining = 3;
      st.duration = 3;
    }
  }

  applyRedBuffBurn(attacker: Hero, target: Unit): void {
    if (!target.alive) return;
    if (target.kind === 'tower' || target.kind === 'crystal') return;
    const dmg = 20 + 0.05 * attacker.stats.attackDamage;
    this.applyStatus(target, {
      kind: 'burn',
      duration: 3,
      value: dmg,
      tickInterval: 1,
      tickDamage: dmg,
      tickDamageType: 'physical',
      tickSourceId: attacker.id,
      sourceId: attacker.id,
      key: 'redBuff',
    });
  }

  triggerEcho(hero: Hero, target: Unit, _skillId: string): void {
    const ap = hero.stats.abilityPower;
    const dmg = ap * ITEM_PASSIVE.echoApRatio;
    const center = copyUnitPos(target);
    this.spawnArea({
      sourceId: hero.id,
      team: hero.team as Team,
      skillId: 'echoStaff',
      pos: center,
      radius: ITEM_PASSIVE.echoRadius,
      color: '#c77dff',
      shape: 'circle',
      delay: 0.02,
      ticks: 1,
      tickInterval: 1,
      duration: 0.32,
      onTick: (area) => {
        if (!(dmg > 0)) return;
        const targets = this.enemiesInRadius(area.team, area.pos, area.radius, { excludeId: undefined });
        for (const t of targets) {
          if (!t.alive) continue;
          this.dealDamage(hero, t, dmg, {
            damageType: 'magic',
            isSkill: false,
            skillId: 'echoStaff',
            noOnHit: true,
            noLifesteal: true,
          });
        }
      },
    });
  }

  addDiaochanMark(hero: Hero, target: Unit, amount = 1): void {
    if (!hero.alive || hero.heroId !== 'diaochan') return;
    if (!target.alive || target.kind === 'tower' || target.kind === 'crystal') return;
    if (!isEnemyFaction(hero.team, target.team)) return;
    let st = target.statuses.find((s) => s.kind === 'mark' && s.sourceId === hero.id);
    if (!st) {
      st = {
        id: this.nextStatusId++,
        kind: 'mark',
        sourceId: hero.id,
        duration: 6,
        remaining: 6,
        value: 0,
        stacks: 0,
        maxStacks: 4,
        data: { key: 'diaochan_mark' },
      };
      target.statuses.push(st);
    }
    st.stacks = Math.min(4, st.stacks + amount);
    st.value = st.stacks;
    st.remaining = 6;
    st.duration = 6;
    if (st.stacks >= 4) {
      target.statuses = target.statuses.filter((s) => s !== st);
      const ap = hero.stats.abilityPower;
      const dmg = 100 + 0.4 * ap;
      this.emit({
        type: 'aoe',
        time: this.state.time,
        pos: copyUnitPos(target),
        radius: 2.4,
        color: '#ff8fbf',
        shape: 'petal',
        sourceId: hero.id,
        skillId: 'diaochan_passive',
      });
      this.dealDamage(hero, target, dmg, { damageType: 'true', isSkill: true, skillId: 'diaochan_passive', noOnHit: true });
      if (hero.alive) this.healUnit(hero, 60 + 0.2 * ap, hero, {});
      this.emitSfx('explosion', target.pos, 0.55);
    }
  }

  // =========================================================================
  // Deaths, rewards & match end
  // =========================================================================

  addGold(hero: Hero, amount: number, reason: string): void {
    if (!(amount > 0) || !hero) return;
    hero.gold += amount;
    hero.totalGold += amount;
    if (hero.team === 'blue') this.state.blueGold += amount;
    else this.state.redGold += amount;
    this.emit({ type: 'gold', time: this.state.time, heroId: hero.id, amount, reason, total: hero.gold });
  }

  addXp(heroOrId: Hero | number, amount: number): void {
    const hero = typeof heroOrId === 'number' ? this.getHero(heroOrId) : heroOrId;
    if (!(amount > 0) || !hero) return;
    if (hero.level >= MATCH.maxLevel) {
      hero.xp = 0;
      return;
    }
    const gain = amount * (1 + hero.stats.xpBonus);
    hero.xp += gain;
    this.emit({ type: 'xp', time: this.state.time, heroId: hero.id, amount: gain });
    let leveled = false;
    while (hero.level < MATCH.maxLevel && hero.xp >= hero.xpToNext - 1e-6) {
      hero.xp -= hero.xpToNext;
      hero.level += 1;
      hero.skillPoints += 1;
      hero.xpToNext = hero.level >= MATCH.maxLevel ? 0 : MATCH.xpForLevel(hero.level);
      leveled = true;
      this.computeHeroStats(hero);
      this.emit({ type: 'levelUp', time: this.state.time, heroId: hero.id, level: hero.level, pos: copyUnitPos(hero) });
      this.emitSfx('levelUp', hero.pos, 0.6);
      if (hero.autoLevel) this.autoSpendSkillPoints(hero);
    }
    if (hero.level >= MATCH.maxLevel) {
      hero.xp = 0;
      hero.xpToNext = 0;
    }
    void leveled;
  }

  private autoSpendSkillPoints(hero: Hero): void {
    if (!hero.autoLevel) return;
    const order = AUTO_LEVEL_PRIORITY[hero.heroId] ?? [0, 1, 2, 3];
    const defs = HEROES[hero.heroId].skills;
    let guard = 0;
    while (hero.skillPoints > 0 && guard++ < 16) {
      let spent = false;
      for (const slot of order) {
        if (hero.skillLevels[slot] < defs[slot].maxLevel) {
          hero.skillLevels[slot] += 1;
          hero.skillPoints -= 1;
          spent = true;
          break;
        }
      }
      if (!spent) break;
    }
  }

  private killUnit(target: Unit, source: Unit | null, opts: DamageOptions): void {
    if (!target.alive) return;
    target.alive = false;
    target.hp = 0;
    target.shield = 0;
    target.statuses = [];
    target.hitFlash = 0;
    if (target.kind === 'minion') {
      target.removed = true;
      // Minions are ephemeral: lookups stop resolving immediately on death.
      this.entityMap.delete(target.id);
      this.minionNav.delete(target.id);
    }

    const sourceHero = source && source.kind === 'hero' ? (source as Hero) : null;
    const death: Extract<SimEvent, { type: 'death' }> = {
      type: 'death',
      time: this.state.time,
      unitId: target.id,
      kind: target.kind,
      team: target.team,
      pos: copyUnitPos(target),
      killerId: source ? source.id : null,
    };
    if (target.kind === 'hero') death.heroId = (target as Hero).heroId;
    if (target.kind === 'monster') death.monsterType = (target as Monster).monsterType;
    this.emit(death);

    switch (target.kind) {
      case 'hero':
        this.handleHeroDeath(target as Hero, source, sourceHero);
        break;
      case 'minion':
        this.handleMinionDeath(target as Minion, source, sourceHero);
        break;
      case 'monster':
        this.handleMonsterDeath(target as Monster, source, sourceHero, opts);
        break;
      case 'tower':
        this.handleTowerDestroyed(target as Tower, source, sourceHero);
        break;
      case 'crystal':
        this.handleCrystalDestroyed(target as Crystal);
        break;
      default:
        break;
    }
  }

  private handleHeroDeath(victim: Hero, source: Unit | null, sourceHero: Hero | null): void {
    const time = this.state.time;
    victim.deaths += 1;
    victim.respawnTimer = MATCH.respawnTime(victim.level);
    victim.recall.active = false;
    victim.recall.elapsed = 0;
    victim.inFountain = false;
    victim.moveTarget = null;
    victim.movePath = null;
    victim.moveDir = null;
    victim.commandAttackTargetId = null;
    victim.empoweredAttack = null;
    victim.attackCounter = 0;
    victim.passiveStacks = 0;
    victim.passiveTimer = 0;
    victim.castLock = 0;
    victim.castSlot = null;
    victim.castAim = null;
    victim.attackCooldown = 0;
    this.recasts.delete(victim.id);
    this.empoweredExpiry.delete(victim.id);
    this.chaseRepathAt.delete(victim.id);
    this.dashHooks.delete(victim.id);
    this.dashHooks.delete(victim.id);
    victim.dash = null;
    if (victim.channel) {
      const ch = victim.channel;
      victim.channel = null;
      endChannel(this, victim, ch, true);
    }
    // Only jungle / team buffs survive death; timed skill buffs are stripped.
    victim.buffs = victim.buffs.filter((b) => b.source === 'redBuff' || b.source === 'blueBuff' || b.source === 'tyrant' || b.source === 'overlord');
    this.computeHeroStats(victim);
    this.emitSfx('death', victim.pos, 0.8);

    const isEnemyKiller = sourceHero && sourceHero.id !== victim.id && sourceHero.team !== victim.team;
    const killerHero: Hero | null = isEnemyKiller ? sourceHero : null;
    const killerUnit: Unit | null = source && source.id !== victim.id ? source : killerHero;

    let firstBlood = false;
    let streak = 0;
    let multiKillCount = 0;
    let streakTitle: string | null = null;
    let killGold = 0;
    let killXp = 0;
    if (killerHero) {
      killerHero.kills += 1;
      killGold = MATCH.heroKillGold(victim.level);
      killXp = MATCH.heroKillXp(victim.level);
      this.addGold(killerHero, killGold, 'kill');
      this.addXp(killerHero, killXp);
      if (killerHero.team === 'blue') this.state.blueKills += 1;
      else this.state.redKills += 1;
      streak = (this.killStreak.get(killerHero.id) ?? 0) + 1;
      this.killStreak.set(killerHero.id, streak);
      const prevMulti = this.multiKills.get(killerHero.id);
      multiKillCount = prevMulti && time - prevMulti.lastAt <= MULTI_KILL_WINDOW ? prevMulti.count + 1 : 1;
      this.multiKills.set(killerHero.id, { count: multiKillCount, lastAt: time });
      streakTitle = streakTitleAt(streak);
    }
    this.killStreak.set(victim.id, 0);
    this.multiKills.delete(victim.id);
    if (!this.state.firstBlood) {
      this.state.firstBlood = true;
      firstBlood = true;
    }

    // Assists: any enemy hero who damaged the victim during the assist window.
    const assisterIds: number[] = [];
    for (const key of Object.keys(victim.assisters)) {
      const hid = Number(key);
      const expiry = victim.assisters[hid] ?? 0;
      if (expiry >= time && hid !== victim.id && (!killerHero || hid !== killerHero.id)) {
        const ah = this.getHero(hid);
        if (ah && ah.team !== victim.team) assisterIds.push(hid);
      }
    }
    assisterIds.sort((a, b) => a - b);
    victim.assisters = {};
    if (assisterIds.length > 0 && killGold > 0) {
      const perGold = Math.floor((killGold * MATCH.assistGoldShare) / assisterIds.length);
      const perXp = Math.floor((killXp * MATCH.assistXpShare) / assisterIds.length);
      for (const hid of assisterIds) {
        const ah = this.getHero(hid);
        if (!ah) continue;
        ah.assists += 1;
        if (perGold > 0) this.addGold(ah, perGold, 'assist');
        if (perXp > 0) this.addXp(ah, perXp);
        this.emit({ type: 'assist', time, heroId: hid, victimId: victim.id, gold: perGold });
      }
    }

    const killerName = killerHero ? killerHero.name : killerUnit ? killerUnit.name : undefined;
    const killerHeroId = killerHero ? killerHero.heroId : undefined;
    const killEvent: Extract<SimEvent, { type: 'kill' }> = {
      type: 'kill',
      time,
      killerId: killerHero ? killerHero.id : killerUnit ? killerUnit.id : null,
      victimId: victim.id,
      victimHeroId: victim.heroId,
      victimName: victim.name,
      team: killerHero ? (killerHero.team as Team) : killerUnit && killerUnit.team !== 'neutral' ? (killerUnit.team as Team) : (victim.team as Team),
      pos: copyUnitPos(victim),
      firstBlood,
      streak,
    };
    if (multiKillCount >= 2) killEvent.multiKill = multiKillCount;
    if (streakTitle) killEvent.streakTitle = streakTitle;
    if (killerHeroId) killEvent.killerHeroId = killerHeroId;
    if (killerName) killEvent.killerName = killerName;
    this.emit(killEvent);

    const killText = killerName ? `${killerName} 击杀了 ${victim.name}` : `${victim.name} 阵亡`;
    const multiTitle = multiKillTitle(multiKillCount);
    if (firstBlood) {
      this.announce(killerName ? `第一滴血！${killerName} 击杀了 ${victim.name}` : `第一滴血！${victim.name} 阵亡`, 'firstBlood', undefined, killerHero?.team as Team | undefined);
      this.emitSfx('firstBlood', victim.pos, 0.9);
    } else if (multiTitle && killerName) {
      this.announce(`${multiTitle}！${killerName} 击杀了 ${victim.name}`, 'multiKill', undefined, killerHero?.team as Team | undefined);
    } else if (streakTitle && killerName) {
      this.announce(`${streakTitle}！${killerName} 击杀了 ${victim.name}`, 'streak', undefined, killerHero?.team as Team | undefined);
    } else {
      this.announce(killText, 'kill', undefined, killerHero?.team as Team | undefined);
    }
    void source;
  }

  private handleMinionDeath(minion: Minion, source: Unit | null, sourceHero: Hero | null): void {
    const time = this.state.time;
    let credit: Hero | null = null;
    if (sourceHero && sourceHero.team !== minion.team) {
      credit = sourceHero;
    } else if (minion.lastDamagedBy != null) {
      const u = this.getHero(minion.lastDamagedBy);
      if (u && u.team !== minion.team) credit = u;
    }
    if (!credit) {
      // No hero last-hit: nearest enemy hero within sharing range gets the credit.
      let bestDist: number = MATCH.shareRadius;
      for (const h of this.state.heroes) {
        if (!h.alive || h.team === minion.team) continue;
        const d = distance(h.pos, minion.pos);
        if (d <= bestDist) {
          bestDist = d;
          credit = h;
        }
      }
    }
    if (!credit) return;
    const team = credit.team as Team;
    const gold = minion.goldValue;
    const xp = minion.xpValue;
    const lastHitByHero = sourceHero != null && sourceHero.id === credit.id;
    this.addGold(credit, gold, 'minion');
    this.addXp(credit, xp);
    if (lastHitByHero) credit.cs += 1;
    // Nearby allied heroes share part of the gold and XP.
    for (const ally of this.state.heroes) {
      if (!ally.alive || ally.team !== team || ally.id === credit.id) continue;
      if (distance(ally.pos, minion.pos) > MATCH.shareRadius) continue;
      const shareGold = Math.floor(gold * MATCH.minionGoldShare);
      const shareXp = Math.floor(xp * MATCH.minionXpShare);
      if (shareGold > 0) this.addGold(ally, shareGold, 'minionShare');
      if (shareXp > 0) this.addXp(ally, shareXp);
    }
    void time;
  }

  private handleMonsterDeath(monster: Monster, source: Unit | null, sourceHero: Hero | null, _opts: DamageOptions): void {
    const time = this.state.time;
    monster.alive = false;
    monster.active = false;
    monster.hp = 0;
    monster.shield = 0;
    monster.aggroTargetId = null;
    monster.attackTargetId = null;
    monster.attackCooldown = 0;
    monster.enraged = false;
    monster.specialCooldown = 0;
    monster.respawnDuration = MATCH.campRespawn[monster.monsterType] ?? monster.respawnDuration;
    monster.respawnTimer = monster.respawnDuration;
    monster.nextSpawnTime = time + monster.respawnDuration;

    let credit: Hero | null = null;
    if (sourceHero) {
      credit = sourceHero;
    } else if (monster.lastDamagedBy != null) {
      const u = this.getHero(monster.lastDamagedBy);
      if (u && u.team !== monster.team) credit = u;
    }
    if (!credit) {
          let bestDist: number = 14;
      for (const h of this.state.heroes) {
        if (!h.alive) continue;
        const d = distance(h.pos, monster.pos);
        if (d <= bestDist) {
          bestDist = d;
          credit = h;
        }
      }
    }
    let creditTeam: Team = 'blue';
    if (credit) creditTeam = credit.team as Team;
    else if (source && source.team !== 'neutral') creditTeam = source.team as Team;

    if (credit) {
      this.addGold(credit, monster.goldValue, 'monster');
      this.addXp(credit, monster.xpValue);
      if (monster.isBoss) {
        for (const ally of this.state.heroes) {
          if (ally.team !== credit.team || ally.id === credit.id) continue;
          this.addGold(ally, MATCH.bossTeamGold, 'bossTeam');
        }
      }
      if (monster.buffReward === 'red') this.addBuff(credit, 'redBuff', MATCH.redBuffDuration);
      else if (monster.buffReward === 'blue') this.addBuff(credit, 'blueBuff', MATCH.blueBuffDuration);
      else if (monster.buffReward === 'tyrant') this.applyTeamBuff(creditTeam, 'tyrant');
      else if (monster.buffReward === 'overlord') this.applyTeamBuff(creditTeam, 'overlord');
    }
    monster.lastDamagedBy = null;

    this.emit({
      type: 'monsterKilled',
      time,
      monsterId: monster.id,
      monsterType: monster.monsterType,
      killerId: credit ? credit.id : source ? source.id : null,
      team: creditTeam,
      pos: copyUnitPos(monster),
    });

    if (monster.monsterType === 'tyrant') {
      this.announce(`${TEAM_LABEL[creditTeam]}击杀暴君，获得暴君之力！`, 'boss', '全队 +12% 伤害、+8% 移速，持续 70 秒', creditTeam);
      this.emitSfx('boss', monster.pos, 0.9);
    } else if (monster.monsterType === 'overlord') {
      this.announce(`${TEAM_LABEL[creditTeam]}击杀主宰，获得主宰之力！`, 'boss', '全队 +10% 伤害、+10% 减伤；主宰先锋将进攻三路', creditTeam);
      this.emitSfx('boss', monster.pos, 0.9);
    } else if (monster.isBoss) {
      this.emitSfx('boss', monster.pos, 0.8);
    }
  }

  private handleTowerDestroyed(tower: Tower, source: Unit | null, sourceHero: Hero | null): void {
    const time = this.state.time;
    tower.alive = false;
    tower.hp = 0;
    tower.shield = 0;
    tower.destroyedAt = time;
    tower.targetId = null;
    tower.aggroHeroId = null;
    tower.aggroTimer = 0;
    tower.consecutiveHits = 0;
    tower.lastTargetId = null;
    this.nav.unblockAt(tower.pos);

    // Credit the last hitter, or a hero who damaged the tower very recently.
    let credit: Hero | null = null;
    if (sourceHero && sourceHero.team !== tower.team) credit = sourceHero;
    else if (tower.lastDamagedBy != null) {
      const u = this.getHero(tower.lastDamagedBy);
      if (u && u.team !== tower.team) credit = u;
    }
    const team: Team = credit ? (credit.team as Team) : tower.team === 'blue' ? 'red' : 'blue';
    if (credit) {
      this.addGold(credit, MATCH.towerKillGold, 'tower');
      this.addXp(credit, MATCH.towerKillXp);
      for (const ally of this.state.heroes) {
        if (ally.team !== credit.team || ally.id === credit.id) continue;
        this.addGold(ally, MATCH.towerTeamGold, 'towerTeam');
      }
    } else {
      for (const h of this.state.heroes) {
        if (h.team === team) this.addGold(h, MATCH.towerTeamGold, 'towerTeam');
      }
    }

    this.emit({
      type: 'towerDestroyed',
      time,
      towerId: tower.id,
      team: tower.team as Team,
      lane: tower.lane,
      tier: tower.tier,
      pos: { x: tower.pos.x, z: tower.pos.z },
    });
    this.emitSfx('towerDestroy', tower.pos, 0.9);
    this.announce(`${LANES[tower.lane].name}${TEAM_LABEL[tower.team as Team]}${TIER_LABEL[tower.tier]}被摧毁`, 'tower', undefined, team);

    // Sequential protection: outer -> inner -> high ground -> crystal.
    for (const t of this.state.towers) {
      if (t.team !== tower.team || !t.alive) continue;
      if (t.lane === tower.lane && t.tier === tower.tier + 1) {
        if (t.protected) {
          t.protected = false;
        }
      }
    }
    if (tower.tier === 3) {
      const crystal = this.getCrystal(tower.team as Team);
      if (crystal && crystal.alive && crystal.protected) {
        crystal.protected = false;
        this.announce(`${TEAM_LABEL[tower.team as Team]}高地告破，水晶失去保护！`, 'objective', undefined, team);
      }
    }
    void source;
  }

  private handleCrystalDestroyed(crystal: Crystal): void {
    crystal.alive = false;
    crystal.hp = 0;
    crystal.shield = 0;
    crystal.destroyedAt = this.state.time;
    const team = crystal.team as Team;
    this.emit({
      type: 'crystalDestroyed',
      time: this.state.time,
      crystalId: crystal.id,
      team,
      pos: { x: crystal.pos.x, z: crystal.pos.z },
    });
    this.emitSfx('explosion', crystal.pos, 0.9);
    this.nav.unblockAt(crystal.pos);
    this.endMatch(team === 'blue' ? 'red' : 'blue', 'crystal');
  }

  private endMatch(winner: Team, reason: 'crystal' | 'surrender'): void {
    if (this.state.phase === 'ended') return;
    this.state.phase = 'ended';
    this.state.winner = winner;
    this.state.endReason = reason;
    const time = this.state.time;
    // Freeze transient effects & clear commands.
    for (const p of this.state.projectiles) p.alive = false;
    for (const a of this.state.areaEffects) a.alive = false;
    for (const h of this.state.heroes) {
      h.moveTarget = null;
      h.movePath = null;
      h.moveDir = null;
      h.commandAttackTargetId = null;
      if (h.recall.active) {
        h.recall.active = false;
        h.recall.elapsed = 0;
      }
    }
    const playerTeam: Team = this.getPlayer()?.team === 'red' ? 'red' : 'blue';
    const won = winner === playerTeam;
    this.emit({ type: 'matchEnd', time, winner, reason, duration: time });
    this.announce(
      won ? '胜利' : '失败',
      won ? 'victory' : 'defeat',
      reason === 'surrender' ? '对方投降，比赛结束' : `${TEAM_LABEL[winner]}摧毁了敌方水晶`,
      winner,
    );
    this.emitSfx(won ? 'victory' : 'defeat', undefined, 0.9);
  }

  // =========================================================================
  // Commands (player / AI)
  // =========================================================================

  commandMove(heroId: number, target: Vec2 | null): void {
    if (this.state.phase === 'ended') return;
    const hero = this.getHero(heroId);
    if (!hero) return;
    if (target === null) {
      this.clearMove(hero);
      return;
    }
    if (!hero.alive) return;
    const x = Number.isFinite(target.x) ? target.x : hero.pos.x;
    const z = Number.isFinite(target.z) ? target.z : hero.pos.z;
    const clamped = {
      x: clamp(x, PLAYABLE_BOUNDS.minX + hero.radius, PLAYABLE_BOUNDS.maxX - hero.radius),
      z: clamp(z, PLAYABLE_BOUNDS.minZ + hero.radius, PLAYABLE_BOUNDS.maxZ - hero.radius),
    };
    const dest = this.nav.nearestWalkable(clamped, hero.radius);
    this.cancelRecallInternal(hero);
    hero.commandAttackTargetId = null;
    hero.moveDir = null;
    this.chaseRepathAt.delete(hero.id);
    if (hero.moveTarget && hero.movePath && hero.movePath.length > 0 && distance(hero.moveTarget, dest) < 0.75) {
      return;
    }
    hero.moveTarget = { ...dest };
    if (distance(hero.pos, dest) < 0.3) {
      hero.movePath = null;
      hero.moveTarget = null;
      return;
    }
    const path = this.nav.findPath(hero.pos, dest, hero.radius);
    hero.movePath = path.length > 0 ? path : null;
    if (!hero.movePath) hero.moveTarget = null;
  }

  commandAttack(heroId: number, targetId: number | null): void {
    if (this.state.phase === 'ended') return;
    const hero = this.getHero(heroId);
    if (!hero) return;
    if (targetId == null) {
      hero.commandAttackTargetId = null;
      this.chaseRepathAt.delete(hero.id);
      if (!hero.moveTarget) hero.movePath = null;
      return;
    }
    if (!hero.alive) return;
    const target = this.entityMap.get(targetId);
    if (!target || !this.canBasicAttackTarget(hero, target)) {
      hero.commandAttackTargetId = null;
      return;
    }
    this.cancelRecallInternal(hero);
    hero.commandAttackTargetId = target.id;
    hero.moveDir = null;
    hero.movePath = null;
    hero.moveTarget = null;
    this.chaseRepathAt.delete(hero.id);
  }

  setMoveDirection(heroId: number, dir: Vec2 | null): void {
    if (this.state.phase === 'ended') return;
    const hero = this.getHero(heroId);
    if (!hero || !hero.alive) return;
    this.cancelRecallInternal(hero);
    hero.commandAttackTargetId = null;
    hero.movePath = null;
    hero.moveTarget = null;
    this.chaseRepathAt.delete(hero.id);
    if (!dir || !Number.isFinite(dir.x) || !Number.isFinite(dir.z)) {
      hero.moveDir = null;
      return;
    }
    const len = Math.hypot(dir.x, dir.z);
    if (len < 0.01) {
      hero.moveDir = null;
      return;
    }
    hero.moveDir = { x: dir.x / len, z: dir.z / len };
  }

  stop(heroId: number): void {
    const hero = this.getHero(heroId);
    if (!hero) return;
    this.clearMove(hero);
    hero.commandAttackTargetId = null;
    this.chaseRepathAt.delete(hero.id);
    this.cancelRecallInternal(hero);
  }

  private clearMove(hero: Hero): void {
    hero.moveTarget = null;
    hero.movePath = null;
    hero.moveDir = null;
    this.chaseRepathAt.delete(hero.id);
  }

  basicAttack(heroId: number, targetId?: number | null): boolean {
    if (this.state.phase === 'ended') return false;
    const hero = this.getHero(heroId);
    if (!hero || !hero.alive) return false;
    if (hero.channel || hero.dash) return false;
    if (hero.castLock > 0) return false;
    if (this.isHardDisabled(hero)) return false;
    const time = this.state.time;
    if (targetId != null) {
      const target = this.entityMap.get(targetId);
      if (!target || !this.canBasicAttackTarget(hero, target)) return false;
      if (hero.recall.active) this.cancelRecallInternal(hero);
      hero.commandAttackTargetId = target.id;
      hero.moveDir = null;
      hero.movePath = null;
      hero.moveTarget = null;
      this.chaseRepathAt.delete(hero.id);
      if (!this.inAttackRange(hero, target)) return false;
      if (hero.attackCooldown > 0) return false;
      return this.tryHeroAttack(hero, target, time);
    }
    let target: Unit | null = null;
    if (hero.commandAttackTargetId != null) {
      const t = this.entityMap.get(hero.commandAttackTargetId);
      if (t && this.canBasicAttackTarget(hero, t) && this.inAttackRange(hero, t)) target = t;
    }
    if (!target) target = this.findAutoTarget(hero);
    if (!target) return false;
    if (hero.attackCooldown > 0) return false;
    if (hero.recall.active) this.cancelRecallInternal(hero);
    return this.tryHeroAttack(hero, target, time);
  }

  castSkill(heroId: number, slot: number, aim: Vec2, targetId?: number | null): boolean {
    if (this.state.phase === 'ended') return false;
    const hero = this.getHero(heroId);
    if (!hero) return false;
    if (!Number.isInteger(slot) || slot < 0 || slot > 3) {
      this.failSkill(hero, slot, 'invalid');
      return false;
    }
    const def = HEROES[hero.heroId].skills[slot];
    if (!hero.alive) {
      this.failSkill(hero, slot, 'dead');
      return false;
    }
    if (this.isHardDisabled(hero)) {
      this.failSkill(hero, slot, 'stun');
      return false;
    }
    if (hasStatusKind(hero, 'silence')) {
      this.failSkill(hero, slot, 'silence');
      return false;
    }
    if (hero.channel) {
      this.failSkill(hero, slot, 'channel');
      return false;
    }
    if (hero.dash) {
      this.failSkill(hero, slot, 'invalid');
      return false;
    }

    const now = this.state.time;
    let recast: RecastState | null = null;
    const rec = this.recasts.get(hero.id);
    if (rec) {
      if (now > rec.expiresAt) {
        this.recasts.delete(hero.id);
      } else if (rec.slot === slot && rec.skillId === def.id) {
        recast = rec;
      }
    }

    if (!recast) {
      if (hero.skillLevels[slot] <= 0) {
        this.failSkill(hero, slot, 'invalid');
        return false;
      }
      if (def.requiresStacks && hero.passiveStacks < def.requiresStacks) {
        this.failSkill(hero, slot, 'stacks');
        return false;
      }
      if (hero.skillCooldowns[slot] > 0.001) {
        this.failSkill(hero, slot, 'cooldown');
        return false;
      }
      const level = clamp(hero.skillLevels[slot], 1, def.maxLevel);
      const cost = def.manaCost[Math.min(level, def.manaCost.length) - 1] ?? 0;
      if (hero.mp + 1e-6 < cost) {
        this.failSkill(hero, slot, 'mana');
        return false;
      }
    }

    // Resolve target entity & aim point.
    let target: Unit | null = null;
    if (targetId != null) {
      const t = this.entityMap.get(targetId);
      if (t && t.alive && !t.removed) target = t;
    }
    let rawAimX = aim && Number.isFinite(aim.x) ? aim.x : hero.pos.x;
    let rawAimZ = aim && Number.isFinite(aim.z) ? aim.z : hero.pos.z;
    const heroPos = { x: hero.pos.x, z: hero.pos.z };
    const aimIsOrigin = Math.hypot(rawAimX - heroPos.x, rawAimZ - heroPos.z) < 0.01;
    const defRange = Math.max(0, def.range);
    let resolvedAim: Vec2 = { x: rawAimX, z: rawAimZ };
    let resolvedTargetId: number | null = null;

    if (def.targeting === 'self') {
      resolvedAim = { ...heroPos };
    } else if (def.targeting === 'enemy' || def.targeting === 'ally') {
      const validTarget =
        target &&
        (def.targeting === 'enemy' ? isEnemyFaction(hero.team, target.team) : target.team === hero.team && target.kind === 'hero') &&
        !hasStatusKind(target, 'untargetable');
      if (!validTarget || !target) {
        this.failSkill(hero, slot, 'invalid');
        return false;
      }
      if (def.targeting === 'enemy' && (target.kind === 'tower' || target.kind === 'crystal') && (target as Tower | Crystal).protected) {
        this.failSkill(hero, slot, 'invalid');
        return false;
      }
      if (defRange > 0 && distance(heroPos, target.pos) > defRange + target.radius) {
        this.failSkill(hero, slot, 'range');
        return false;
      }
      resolvedAim = { ...target.pos };
      resolvedTargetId = target.id;
    } else if (def.targeting === 'direction') {
      let ax = rawAimX;
      let az = rawAimZ;
      if (target && isEnemyFaction(hero.team, target.team) && !hasStatusKind(target, 'untargetable')) {
        if (aimIsOrigin) {
          ax = target.pos.x;
          az = target.pos.z;
        }
      }
      let dx = ax - heroPos.x;
      let dz = az - heroPos.z;
      let len = Math.hypot(dx, dz);
      if (len < 0.01) {
        dx = Math.cos(hero.facing);
        dz = Math.sin(hero.facing);
        len = 1;
      }
      const dir = { x: dx / len, z: dz / len };
      const aimLen = clamp(len, 1.0, defRange > 0 ? defRange : Math.max(len, 8));
      resolvedAim = { x: heroPos.x + dir.x * aimLen, z: heroPos.z + dir.z * aimLen };
      resolvedTargetId = target && target.alive ? target.id : null;
    } else {
      // point / global
      let ax = rawAimX;
      let az = rawAimZ;
      if (target && isEnemyFaction(hero.team, target.team) && !hasStatusKind(target, 'untargetable') && aimIsOrigin) {
        ax = target.pos.x;
        az = target.pos.z;
      }
      if (def.targeting === 'point' && defRange > 0) {
        const dx = ax - heroPos.x;
        const dz = az - heroPos.z;
        const len = Math.hypot(dx, dz);
        if (len > defRange) {
          ax = heroPos.x + (dx / len) * defRange;
          az = heroPos.z + (dz / len) * defRange;
        }
      }
      const nx = clamp(ax, PLAYABLE_BOUNDS.minX + 0.5, PLAYABLE_BOUNDS.maxX - 0.5);
      const nz = clamp(az, PLAYABLE_BOUNDS.minZ + 0.5, PLAYABLE_BOUNDS.maxZ - 0.5);
      resolvedAim = { x: nx, z: nz };
      resolvedTargetId = target && target.alive ? target.id : null;
    }

    this.cancelRecallInternal(hero);
    const level = clamp(hero.skillLevels[slot], 1, def.maxLevel);
    const isWukong = hero.heroId === 'wukong';
    const isHanxin = hero.heroId === 'hanxin';

    if (!recast) {
      const cost = def.manaCost[Math.min(level, def.manaCost.length) - 1] ?? 0;
      hero.mp = Math.max(0, hero.mp - cost);
      const cd = def.cooldown[Math.min(level, def.cooldown.length) - 1] ?? 0;
      hero.skillCooldowns[slot] = Math.max(0, cd * (1 - hero.stats.cooldownReduction));
    } else {
      this.recasts.delete(hero.id);
    }

    hero.castSlot = slot;
    hero.castAim = { ...resolvedAim };
    hero.castLock = Math.max(0, def.castTime);
    hero.moveTarget = null;
    hero.movePath = null;
    hero.moveDir = null;
    this.chaseRepathAt.delete(hero.id);
    if (resolvedAim.x !== heroPos.x || resolvedAim.z !== heroPos.z) {
      hero.facing = angleOf(sub(resolvedAim, heroPos));
    }

    this.emit({
      type: 'skillCast',
      time: now,
      casterId: hero.id,
      heroId: hero.heroId,
      slot,
      skillId: def.id,
      aim: { ...resolvedAim },
      targetId: resolvedTargetId,
      pos: { ...heroPos },
      color: def.color,
      shape: def.vfx.shape,
    });
    this.emitSfx(this.sfxForSkill(def.vfx.shape), heroPos, 0.55);
    if (isWukong) this.setEmpowered(hero, 'wukong_passive', 3);
    if (isHanxin) this.setEmpowered(hero, 'hanxin_passive', 3);

    const ctx: SkillCastContext = {
      slot,
      level,
      aim: { ...resolvedAim },
      targetId: resolvedTargetId,
      recast,
    };
    executeSkill(this, hero, ctx);
    return true;
  }

  private sfxForSkill(shape: string): Extract<SimEvent, { type: 'sfx' }>['name'] {
    switch (shape) {
      case 'arrow':
      case 'spear':
        return 'arrow';
      case 'swordStorm':
      case 'ink':
      case 'slash':
        return 'sword';
      case 'heal':
        return 'heal';
      case 'shield':
        return 'shield';
      case 'dash':
      case 'leap':
      case 'cloud':
        return 'dash';
      case 'heart':
      case 'orb':
      case 'petal':
      case 'flowerField':
      case 'moon':
      case 'sun':
      case 'field':
      case 'notes':
      case 'noteField':
        return 'magic';
      case 'foxfire':
      case 'storm':
      case 'flame':
      case 'lava':
      case 'phoenix':
        return 'fire';
      case 'bomb':
      case 'rocket':
      case 'airstrike':
      case 'barrage':
        return 'explosion';
      case 'spin':
      case 'quake':
      case 'staff':
        return 'punch';
      case 'buff':
        return 'announce';
      default:
        return 'skill';
    }
  }

  levelUpSkill(heroId: number, slot: number): boolean {
    if (this.state.phase === 'ended') return false;
    const hero = this.getHero(heroId);
    if (!hero) return false;
    if (!Number.isInteger(slot) || slot < 0 || slot > 3) return false;
    const def = HEROES[hero.heroId].skills[slot];
    if (hero.skillLevels[slot] >= def.maxLevel) return false;
    if (hero.skillPoints <= 0) return false;
    hero.skillLevels[slot] += 1;
    hero.skillPoints -= 1;
    return true;
  }

  buyItem(heroId: number, itemId: ItemId): boolean {
    if (this.state.phase === 'ended') return false;
    const hero = this.getHero(heroId);
    if (!hero) return false;
    const def = ITEMS[itemId];
    if (!def) return false;
    if (hero.gold + 1e-6 < def.cost) return false;
    const slot = firstEmptySlot(hero);
    if (slot < 0) return false;
    hero.gold -= def.cost;
    hero.items[slot] = itemId;
    this.computeHeroStats(hero);
    this.emit({ type: 'itemBought', time: this.state.time, heroId: hero.id, itemId });
    this.emit({ type: 'gold', time: this.state.time, heroId: hero.id, amount: -def.cost, reason: 'buy', total: hero.gold });
    this.emitSfx('buy', hero.pos, 0.6);
    return true;
  }

  sellItem(heroId: number, slot: number): boolean {
    if (this.state.phase === 'ended') return false;
    const hero = this.getHero(heroId);
    if (!hero) return false;
    if (!Number.isInteger(slot) || slot < 0 || slot >= hero.items.length) return false;
    const itemId = hero.items[slot];
    if (!itemId) return false;
    const value = sellValue(itemId);
    hero.items[slot] = null;
    this.computeHeroStats(hero);
    this.addGold(hero, value, 'sell');
    this.emit({ type: 'itemSold', time: this.state.time, heroId: hero.id, itemId });
    this.emitSfx('coin', hero.pos, 0.6);
    return true;
  }

  setAutoLevel(heroId: number, auto: boolean): void {
    const hero = this.getHero(heroId);
    if (!hero) return;
    hero.autoLevel = !!auto;
    if (hero.autoLevel) this.autoSpendSkillPoints(hero);
  }

  /** Toggle idle auto-attack for a hero. Manual attack orders are never blocked by this. */
  setAutoAttack(heroId: number, auto: boolean): void {
    const hero = this.getHero(heroId);
    if (!hero) return;
    hero.autoAttack = !!auto;
  }

  /** Toggle automatic purchase of the next recommended item once affordable. */
  setAutoBuy(heroId: number, auto: boolean): void {
    const hero = this.getHero(heroId);
    if (!hero) return;
    hero.autoBuy = !!auto;
  }

  /**
   * Emits a tactical `ping` event (attack / retreat / help / onMyWay) for the
   * minimap and audio. Used by UI / AI signal callers; the core bots may call
   * it through `(sim as MatchSimulation).ping(...)`.
   */
  ping(heroId: number, pos: Vec2, kind: PingKind = 'onMyWay'): void {
    if (this.state.phase !== 'playing') return;
    const hero = this.getHero(heroId);
    if (!hero) return;
    this.lastPingRecord = {
      heroId,
      team: hero.team as Team,
      pos: { x: pos.x, z: pos.z },
      kind,
      time: this.state.time,
    };
    this.emit({
      type: 'ping',
      time: this.state.time,
      heroId,
      pos: { x: pos.x, z: pos.z },
      kind,
    });
  }

  /** Latest tactical ping (optionally filtered by team); used by the HUD/AI. */
  getLastPing(team?: Team): PingRecord | null {
    const last = this.lastPingRecord;
    if (!last) return null;
    if (team && last.team !== team) return null;
    return { ...last, pos: { x: last.pos.x, z: last.pos.z } };
  }

  // ---- Recall --------------------------------------------------------------

  startRecall(heroId: number): void {
    if (this.state.phase !== 'playing') return;
    const hero = this.getHero(heroId);
    if (!hero || !hero.alive) return;
    if (hero.recall.active || hero.recallCooldown > 0) return;
    if (hero.channel || hero.dash || hero.castLock > 0) return;
    if (this.isHardDisabled(hero) || hasStatusKind(hero, 'silence')) return;
    this.clearMove(hero);
    hero.commandAttackTargetId = null;
    hero.recall.active = true;
    hero.recall.elapsed = 0;
    hero.recall.duration = MATCH.recallDuration;
    this.emit({ type: 'recallStart', time: this.state.time, heroId: hero.id, pos: copyUnitPos(hero) });
    this.emitSfx('recall', hero.pos, 0.6);
  }

  cancelRecall(heroId: number): void {
    const hero = this.getHero(heroId);
    if (!hero) return;
    this.cancelRecallInternal(hero);
  }

  private cancelRecallInternal(hero: Hero): void {
    if (!hero.recall.active) return;
    hero.recall.active = false;
    hero.recall.elapsed = 0;
    hero.recallCooldown = MATCH.recallCooldown;
    this.emit({ type: 'recallCancel', time: this.state.time, heroId: hero.id, pos: copyUnitPos(hero) });
  }

  private completeRecall(hero: Hero): void {
    hero.recall.active = false;
    hero.recall.elapsed = 0;
    hero.recallCooldown = MATCH.recallCooldown;
    const spawn = getSpawnPoint(hero.team as Team, hero.slot);
    hero.pos.x = spawn.x;
    hero.pos.z = spawn.z;
    hero.prevPos.x = spawn.x;
    hero.prevPos.z = spawn.z;
    hero.facing = angleOf(sub(hero.team === 'blue' ? RED_BASE : BLUE_BASE, spawn));
    hero.inFountain = true;
    this.clearMove(hero);
    this.emit({ type: 'recallComplete', time: this.state.time, heroId: hero.id, pos: { x: spawn.x, z: spawn.z } });
    this.emitSfx('respawn', hero.pos, 0.5);
  }

  surrender(team: Team): void {
    if (this.state.phase !== 'playing') return;
    this.emit({ type: 'surrender', time: this.state.time, team });
    this.announce(`${TEAM_LABEL[team]}发起投降`, 'info', undefined, team === 'blue' ? 'red' : 'blue');
    this.endMatch(team === 'blue' ? 'red' : 'blue', 'surrender');
  }

  // =========================================================================
  // Targeting helpers
  // =========================================================================

  private isHardDisabled(hero: Hero): boolean {
    for (const s of hero.statuses) {
      if (s.kind === 'stun' || s.kind === 'knockup' || s.kind === 'charm' || s.kind === 'taunt') return true;
    }
    return false;
  }

  canBasicAttackTarget(source: Unit, target: Unit): boolean {
    if (!target || !target.alive || target.removed) return false;
    if (target.id === source.id) return false;
    if (!isEnemyFaction(source.team, target.team)) return false;
    if (hasStatusKind(target, 'untargetable')) return false;
    if (target.kind === 'tower' || target.kind === 'crystal') return !(target as Tower | Crystal).protected;
    if (target.kind === 'monster') return (target as Monster).active;
    return true;
  }

  private isAutoTargetable(source: Unit, target: Unit): boolean {
    if (!this.canBasicAttackTarget(source, target)) return false;
    if (hasStatusKind(target, 'invulnerable')) return false;
    return true;
  }

  private inAttackRange(attacker: Unit, target: Unit): boolean {
    const range = attacker.kind === 'hero' ? (attacker as Hero).stats.attackRange : attacker.stats.attackRange;
    return distance(attacker.pos, target.pos) <= range + target.radius + 0.1;
  }

  private findAutoTarget(hero: Hero): Unit | null {
    let best: Unit | null = null;
    let bestDist = Infinity;
    for (const h of this.state.heroes) {
      if (h.team === hero.team || !h.alive) continue;
      if (!this.isAutoTargetable(hero, h) || !this.inAttackRange(hero, h)) continue;
      const d = distance(hero.pos, h.pos);
      if (d < bestDist) {
        bestDist = d;
        best = h;
      }
    }
    if (best) return best;
    bestDist = Infinity;
    for (const m of this.state.minions) {
      if (m.team === hero.team || !m.alive || m.removed) continue;
      if (!this.isAutoTargetable(hero, m) || !this.inAttackRange(hero, m)) continue;
      const d = distance(hero.pos, m.pos);
      if (d < bestDist) {
        bestDist = d;
        best = m;
      }
    }
    if (best) return best;
    bestDist = Infinity;
    for (const m of this.state.monsters) {
      if (!m.alive || !m.active) continue;
      if (!this.isAutoTargetable(hero, m) || !this.inAttackRange(hero, m)) continue;
      const d = distance(hero.pos, m.pos);
      if (d < bestDist) {
        bestDist = d;
        best = m;
      }
    }
    if (best) return best;
    bestDist = Infinity;
    for (const t of this.state.towers) {
      if (t.team === hero.team || !t.alive) continue;
      if (!this.isAutoTargetable(hero, t) || !this.inAttackRange(hero, t)) continue;
      const d = distance(hero.pos, t.pos);
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
    if (best) return best;
    bestDist = Infinity;
    for (const c of this.state.crystals) {
      if (c.team === hero.team || !c.alive) continue;
      if (!this.isAutoTargetable(hero, c) || !this.inAttackRange(hero, c)) continue;
      const d = distance(hero.pos, c.pos);
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    return best;
  }

  // =========================================================================
  // Main step loop
  // =========================================================================

  step(dt: number): void {
    if (this.state.phase !== 'playing') return;
    if (!Number.isFinite(dt) || dt <= 0) return;
    const clamped = Math.min(dt, 0.25);
    const maxSub = 1 / 30;
    const n = Math.max(1, Math.ceil(clamped / maxSub - 1e-9));
    const sub = clamped / n;
    for (let i = 0; i < n; i++) {
      if (this.state.phase !== 'playing') break;
      this.tick(sub);
    }
  }

  private tick(dt: number): void {
    const st = this.state;
    st.time += dt;
    const time = st.time;

    // Save previous positions for renderer interpolation.
    for (const h of st.heroes) {
      h.prevPos.x = h.pos.x;
      h.prevPos.z = h.pos.z;
    }
    for (const m of st.minions) {
      m.prevPos.x = m.pos.x;
      m.prevPos.z = m.pos.z;
    }
    for (const t of st.towers) {
      t.prevPos.x = t.pos.x;
      t.prevPos.z = t.pos.z;
      if (t.hitFlash > 0) t.hitFlash = Math.max(0, t.hitFlash - dt);
    }
    for (const c of st.crystals) {
      c.prevPos.x = c.pos.x;
      c.prevPos.z = c.pos.z;
      if (c.hitFlash > 0) c.hitFlash = Math.max(0, c.hitFlash - dt);
    }
    for (const m of st.monsters) {
      m.prevPos.x = m.pos.x;
      m.prevPos.z = m.pos.z;
    }

    this.updateSpawning(time);
    this.updateStructures(time);
    this.updateUnitTimers(dt, time);
    if (st.phase !== 'playing') {
      this.cleanup();
      return;
    }
    this.updateAutoBuy();

    for (const hero of st.heroes) {
      if (!hero.alive) continue;
      this.updateHero(hero, dt, time);
      if (st.phase !== 'playing') break;
    }
    if (st.phase === 'playing') this.updateProjectiles(dt);
    if (st.phase === 'playing') this.updateAreas(dt);
    if (st.phase !== 'playing') {
      this.cleanup();
      return;
    }

    // Soft separation first so AI decisions use resolved positions.
    this.applySeparation();

    for (const minion of st.minions) {
      if (!minion.alive || minion.removed) continue;
      this.updateMinion(minion, dt, time);
    }
    for (const monster of st.monsters) {
      if (!monster.alive || !monster.active) continue;
      this.updateMonster(monster, dt, time);
    }
    for (const tower of st.towers) {
      if (!tower.alive) continue;
      this.updateTower(tower, dt, time);
    }

    this.updateAuras();
    this.cleanup();
  }

  private cleanup(): void {
    const st = this.state;
    // Minions: remove dead ones from state & lookup (dead minions are ephemeral).
    let write = 0;
    for (let i = 0; i < st.minions.length; i++) {
      const m = st.minions[i];
      if (m.alive && !m.removed) {
        st.minions[write++] = m;
      } else {
        this.entityMap.delete(m.id);
        this.minionNav.delete(m.id);
      }
    }
    st.minions.length = write;

    // Projectiles
    write = 0;
    for (let i = 0; i < st.projectiles.length; i++) {
      const p = st.projectiles[i];
      if (p.alive) st.projectiles[write++] = p;
      else this.projectileHooks.delete(p.id);
    }
    st.projectiles.length = write;

    // Area effects
    write = 0;
    for (let i = 0; i < st.areaEffects.length; i++) {
      const a = st.areaEffects[i];
      if (a.alive) st.areaEffects[write++] = a;
      else this.areaHooks.delete(a.id);
    }
    st.areaEffects.length = write;

    // Expired recasts & empowered flags.
    const now = st.time;
    for (const [hid, rec] of this.recasts) {
      if (now > rec.expiresAt) this.recasts.delete(hid);
    }
    for (const hero of st.heroes) {
      if (hero.empoweredAttack) {
        const exp = this.empoweredExpiry.get(hero.id) ?? 0;
        if (exp < now) {
          hero.empoweredAttack = null;
          this.empoweredExpiry.delete(hero.id);
        }
      }
    }
  }

  private respawnHero(hero: Hero): void {
    const spawn = getSpawnPoint(hero.team as Team, hero.slot);
    hero.pos.x = spawn.x;
    hero.pos.z = spawn.z;
    hero.prevPos.x = spawn.x;
    hero.prevPos.z = spawn.z;
    hero.alive = true;
    hero.removed = false;
    hero.respawnTimer = 0;
    hero.statuses = [];
    hero.shield = 0;
    hero.inFountain = true;
    hero.attackCooldown = 0;
    hero.castLock = 0;
    hero.castSlot = null;
    hero.castAim = null;
    hero.recall.active = false;
    hero.recall.elapsed = 0;
    hero.recallCooldown = 0;
    hero.passiveStacks = 0;
    hero.passiveTimer = 0;
    hero.passiveCooldown = 0;
    hero.attackCounter = 0;
    hero.empoweredAttack = null;
    hero.lastDamagedBy = null;
    hero.lastDamagedTime = -99;
    hero.facing = angleOf(sub(hero.team === 'blue' ? RED_BASE : BLUE_BASE, spawn));
    this.computeHeroStats(hero);
    hero.hp = hero.maxHp;
    hero.mp = hero.maxMp;
    this.emit({ type: 'respawn', time: this.state.time, unitId: hero.id, pos: { x: spawn.x, z: spawn.z } });
    this.emitSfx('respawn', hero.pos, 0.6);
  }

  // ---- Spawning -------------------------------------------------------------

  private updateSpawning(time: number): void {
    const st = this.state;
    // Normal waves.
    let guard = 0;
    while (time + 1e-9 >= st.nextWaveTime && guard++ < 8) {
      st.wave += 1;
      st.nextWaveTime += MATCH.waveInterval;
      this.spawnWave(st.wave);
    }
    // Overlord super waves.
    if (this.pendingSuperWaves.length > 0) {
      const due = this.pendingSuperWaves.filter((p) => p.at <= time + 1e-9).sort((a, b) => a.at - b.at);
      if (due.length > 0) {
        this.pendingSuperWaves = this.pendingSuperWaves.filter((p) => p.at > time + 1e-9);
        for (const p of due) this.spawnSuperWave(p.team);
      }
    }
    // Monsters.
    for (const m of st.monsters) {
      if (!m.alive && m.nextSpawnTime > 0 && time + 1e-9 >= m.nextSpawnTime) {
        this.spawnMonster(m);
      }
      if (!m.alive) {
        m.respawnTimer = m.nextSpawnTime > 0 ? Math.max(0, m.nextSpawnTime - time) : 0;
      }
    }
  }

  private spawnWave(wave: number): void {
    const isSiege = wave % MATCH.siegeEvery === 0;
    for (const team of ['blue', 'red'] as Team[]) {
      for (const lane of LANE_ORDER) {
        const waypoints = this.laneWaypoints[team][lane];
        if (waypoints.length < 2) continue;
        const spawn = waypoints[0];
        const dir = normalize(sub(waypoints[1], spawn));
        const perp = { x: -dir.z, z: dir.x };
        const units: { type: MinionType; isSuper: boolean; forward: number; lateral: number }[] = [
          { type: 'melee', isSuper: false, forward: 2.6, lateral: -0.95 },
          { type: 'melee', isSuper: false, forward: 1.8, lateral: 0.95 },
          { type: 'melee', isSuper: false, forward: 1.0, lateral: 0 },
          { type: 'ranged', isSuper: false, forward: 0.1, lateral: -0.5 },
          { type: 'ranged', isSuper: false, forward: 0.1, lateral: 0.5 },
        ];
        // 3 melee + 1 ranged per wave (the second ranged entry above is only used for super waves).
        units.length = 4;
        if (isSiege) units.push({ type: 'siege', isSuper: false, forward: -0.9, lateral: 0 });
        for (const u of units) {
          if (this.countMinions(team) >= MATCH.maxMinionsPerTeam) break;
          const pos = {
            x: spawn.x + dir.x * u.forward + perp.x * u.lateral,
            z: spawn.z + dir.z * u.forward + perp.z * u.lateral,
          };
          const safe = this.nav.nearestWalkable(pos, 0.5);
          this.spawnMinion(team, lane, u.type, safe, wave, 1, u.isSuper);
        }
      }
    }
    this.emit({ type: 'minionSpawn', time: this.state.time, wave });
    if (wave === 1) {
      this.announce('全军出击！', 'wave', '首波兵线已出发');
    } else if (isSiege) {
      this.announce(`第 ${wave} 波兵线来袭`, 'wave', '攻城车出动');
    }
  }

  private countMinions(team: Team): number {
    let n = 0;
    for (const m of this.state.minions) if (m.alive && !m.removed && m.team === team) n++;
    return n;
  }

  private spawnSuperWave(team: Team): void {
    const time = this.state.time;
    for (const lane of LANE_ORDER) {
      const waypoints = this.laneWaypoints[team][lane];
      if (waypoints.length < 2) continue;
      const spawn = waypoints[0];
      const dir = normalize(sub(waypoints[1], spawn));
      const pos = { x: spawn.x + dir.x * 2.8, z: spawn.z + dir.z * 2.8 };
      const safe = this.nav.nearestWalkable(pos, 0.8);
      this.spawnMinion(team, lane, 'melee', safe, this.state.wave, 1, true);
    }
    this.announce(`${TEAM_LABEL[team]}主宰先锋降临三路`, 'boss', undefined, team);
    this.emitSfx('announce', this.getCrystal(team).pos, 0.6);
    void time;
  }

  private spawnMinion(team: Team, lane: Lane, type: MinionType, pos: Vec2, wave: number, waypointIndex = 1, isSuper = false): Minion {
    const key = isSuper ? 'super' : type;
    const st = MATCH.minion[key] ?? MATCH.minion.melee;
    const maxHp = isSuper ? st.hp : st.hp;
    const stats = makeStats({
      maxHp,
      maxMp: 0,
      hpRegen: 0,
      mpRegen: 0,
      attackDamage: st.ad,
      abilityPower: 0,
      armor: st.armor,
      magicResist: st.mr,
      attackSpeed: st.as,
      moveSpeed: st.ms,
      attackRange: st.range,
      critChance: 0,
      critDamage: 1.5,
      cooldownReduction: 0,
      lifesteal: 0,
      armorPen: 0,
      magicPen: 0,
      tenacity: 0,
      damageDealtPct: 0,
      damageTakenPct: 0,
      healPower: 0,
      shieldPower: 0,
      goldPerSec: 0,
      xpBonus: 0,
    });
    const waypoints = this.laneWaypoints[team][lane];
    let facing = 0;
    if (waypoints.length > Math.min(waypointIndex, waypoints.length - 1)) {
      facing = angleOf(sub(waypoints[Math.min(waypointIndex, waypoints.length - 1)], pos));
    }
    const id = this.nextId++;
    const minion: Minion = {
      id,
      kind: 'minion',
      team,
      name: isSuper ? MINION_NAMES.super : MINION_NAMES[type] ?? '小兵',
      pos: { x: pos.x, z: pos.z },
      prevPos: { x: pos.x, z: pos.z },
      facing,
      radius: st.radius,
      hp: maxHp,
      maxHp,
      mp: 0,
      maxMp: 0,
      shield: 0,
      alive: true,
      level: 1,
      stats,
      statuses: [],
      buffs: [],
      attackCooldown: 0.25 + (id % 5) * 0.03,
      attackTargetId: null,
      lastDamagedBy: null,
      lastDamagedTime: -99,
      lastAttackTime: -99,
      hitFlash: 0,
      minionType: isSuper ? 'melee' : type,
      lane,
      wave,
      waypointIndex,
      goldValue: MATCH.minionGold[key] ?? MATCH.minionGold.melee,
      xpValue: MATCH.minionXp[key] ?? MATCH.minionXp.melee,
      towerDamageMultiplier: st.towerMult,
      isSuper,
    };
    this.state.minions.push(minion);
    this.entityMap.set(id, minion);
    return minion;
  }

  private spawnMonster(monster: Monster): void {
    monster.alive = true;
    monster.active = true;
    monster.hp = monster.maxHp;
    monster.mp = monster.maxMp;
    monster.shield = 0;
    monster.statuses = [];
    monster.aggroTargetId = null;
    monster.attackTargetId = null;
    monster.attackCooldown = 0.4;
    monster.lastAttackTime = -99;
    monster.lastDamagedBy = null;
    monster.lastDamagedTime = -99;
    monster.enraged = false;
    monster.specialCooldown = monster.isBoss ? 3.5 : 0;
    monster.respawnTimer = 0;
    monster.nextSpawnTime = 0;
    monster.pos.x = monster.homePos.x;
    monster.pos.z = monster.homePos.z;
    monster.prevPos.x = monster.homePos.x;
    monster.prevPos.z = monster.homePos.z;
    monster.hitIds = [];
    monster.hitFlash = 0;
    this.emit({
      type: 'monsterSpawn',
      time: this.state.time,
      monsterId: monster.id,
      monsterType: monster.monsterType,
      pos: copyUnitPos(monster),
    });
    if (monster.isBoss) {
      this.announce(`${monster.name}已降临河道`, 'boss', monster.monsterType === 'tyrant' ? '击杀可为全队提供强力增益' : '击杀可召唤主宰先锋');
      this.emitSfx('boss', monster.pos, 0.55);
    }
  }

  private updateStructures(time: number): void {
    if (MATCH.suddenDeathEnabled && !this.suddenDeathAnnounced && time >= MATCH.suddenDeathTime) {
      this.suddenDeathAnnounced = true;
      let any = false;
      for (const c of this.state.crystals) {
        if (c.alive && c.protected) {
          c.protected = false;
          any = true;
        }
      }
      if (any) {
        this.announce('突然死亡！', 'objective', '对局进入第 20 分钟，双方水晶保护解除');
        this.emitSfx('announce', undefined, 0.8);
      }
    }
  }

  // ---- Timers, regen, statuses ----------------------------------------------

  private updateUnitTimers(dt: number, time: number): void {
    const st = this.state;
    for (const hero of st.heroes) {
      hero.hitFlash = Math.max(0, hero.hitFlash - dt);
      hero.attackCooldown = Math.max(0, hero.attackCooldown - dt);
      hero.castLock = Math.max(0, hero.castLock - dt);
      hero.recallCooldown = Math.max(0, hero.recallCooldown - dt);
      hero.passiveCooldown = Math.max(0, hero.passiveCooldown - dt);

      let cdRate = 1;
      for (const s of hero.statuses) {
        if (s.kind === 'cooldownBuff' && s.data?.type === 'rate') cdRate += s.value;
      }
      for (let i = 0; i < hero.skillCooldowns.length; i++) {
        const cd = hero.skillCooldowns[i];
        if (cd > 0) hero.skillCooldowns[i] = Math.max(0, cd - dt * cdRate);
      }
      for (const key of Object.keys(hero.itemCooldowns)) {
        const v = hero.itemCooldowns[key] ?? 0;
        if (v > 0) {
          const nv = v - dt;
          if (nv <= 0) delete hero.itemCooldowns[key];
          else hero.itemCooldowns[key] = nv;
        }
      }
      if (hero.castLock <= 0 && !hero.channel) {
        hero.castSlot = null;
        hero.castAim = null;
      }

      // Buffs tick down even while dead.
      let buffExpired = false;
      for (let i = hero.buffs.length - 1; i >= 0; i--) {
        const b = hero.buffs[i];
        b.remaining -= dt;
        if (b.remaining <= 0) {
          hero.buffs.splice(i, 1);
          buffExpired = true;
        }
      }
      if (buffExpired) this.computeHeroStats(hero);

      // Passive gold income (applies even while dead, like the genre standard).
      // Paid out against floor(time * rate) so 20s always yields exactly 50g.
      const paidTarget = Math.floor((time + 1e-6) * MATCH.passiveGoldPerSec);
      const paid = this.passiveGoldPaid.get(hero.id) ?? 0;
      if (paidTarget > paid) {
        this.passiveGoldPaid.set(hero.id, paidTarget);
        this.addGold(hero, paidTarget - paid, 'passive');
      }

      if (!hero.alive) {
        this.regenFloats.delete(hero.id);
        hero.respawnTimer -= dt;
        if (hero.respawnTimer <= 0) this.respawnHero(hero);
        continue;
      }

      this.tickStatuses(hero, dt);
      if (!hero.alive) {
        this.regenFloats.delete(hero.id);
        continue;
      }

      // Regeneration. Actual HP restored is aggregated into a periodic
      // `regen` event so the HUD can show "+N" without a per-tick spam of
      // heal events / sounds. `heal` events stay reserved for skills, passives
      // and lifesteal.
      const base = hero.team === 'blue' ? BLUE_BASE : RED_BASE;
      hero.inFountain = distance(hero.pos, base) <= MATCH.fountainRadius;
      let hpGain = hero.stats.hpRegen * dt;
      let mpGain = hero.stats.mpRegen * dt;
      if (hero.inFountain) {
        hpGain += hero.maxHp * MATCH.fountainHealPct * dt;
        mpGain += hero.maxMp * MATCH.fountainHealPct * dt;
      }
      if (this.hasBuff(hero, 'blueBuff')) mpGain += hero.maxMp * 0.02 * dt;
      if (hasItem(hero, 'warmog')) {
        const lastCombat = this.lastCombatTime.get(hero.id) ?? -999;
        if (time - lastCombat >= ITEM_PASSIVE.warmogOutOfCombatDelay) {
          hpGain += hero.maxHp * ITEM_PASSIVE.warmogRegenPct * dt;
        }
      }
      const hpBeforeRegen = hero.hp;
      if (hpGain > 0) hero.hp = Math.min(hero.maxHp, hero.hp + hpGain);
      if (mpGain > 0) hero.mp = Math.min(hero.maxMp, hero.mp + mpGain);
      this.accumulateRegenFloat(hero, hero.hp - hpBeforeRegen, dt);

      // Passive timers.
      if (hero.heroId === 'arthur') {
        hero.passiveTimer += dt;
        let guard = 0;
        while (hero.passiveTimer >= 2 && guard++ < 2) {
          hero.passiveTimer -= 2;
          const pct = hero.hp / Math.max(1, hero.maxHp) < 0.4 ? 0.0225 : 0.015;
          this.healUnit(hero, hero.maxHp * pct, hero, {});
        }
      } else if (hero.heroId === 'lianpo') {
        if (hero.passiveTimer > 0) {
          hero.passiveTimer -= dt;
          if (hero.passiveTimer <= 0 && hero.passiveStacks > 0) {
            hero.passiveTimer = 0;
            hero.passiveStacks = 0;
            this.computeHeroStats(hero);
          }
        }
      }
    }

    for (const minion of st.minions) {
      if (!minion.alive || minion.removed) continue;
      minion.hitFlash = Math.max(0, minion.hitFlash - dt);
      minion.attackCooldown = Math.max(0, minion.attackCooldown - dt);
      this.tickStatuses(minion, dt);
    }
    for (const monster of st.monsters) {
      if (!monster.alive) continue;
      monster.hitFlash = Math.max(0, monster.hitFlash - dt);
      this.tickStatuses(monster, dt);
    }

    // Team buff remaining readouts (max remaining across the team's heroes).
    for (const team of ['blue', 'red'] as Team[]) {
      for (const kind of ['tyrant', 'overlord'] as const) {
        let remaining = 0;
        for (const h of st.heroes) {
          if (h.team !== team) continue;
          for (const b of h.buffs) {
            if (b.id === kind && b.remaining > remaining) remaining = b.remaining;
          }
        }
        this.teamBuffRemaining[team][kind] = remaining;
      }
    }
    st.teamBuffs.blue.tyrant = this.teamBuffRemaining.blue.tyrant;
    st.teamBuffs.blue.overlord = this.teamBuffRemaining.blue.overlord;
    st.teamBuffs.red.tyrant = this.teamBuffRemaining.red.tyrant;
    st.teamBuffs.red.overlord = this.teamBuffRemaining.red.overlord;
  }

  // =========================================================================
  // Hero update
  // =========================================================================

  private updateHero(hero: Hero, dt: number, time: number): void {
    if (!hero.alive) return;
    // Diaochan's flower field grants CDR + move speed while she stands inside.
    if (hero.heroId === 'diaochan') {
      let inside = false;
      for (const area of this.state.areaEffects) {
        if (!area.alive || area.skillId !== 'diaochan_e' || area.sourceId !== hero.id) continue;
        if (distance(area.pos, hero.pos) <= area.radius + hero.radius) {
          inside = true;
          break;
        }
      }
      if (inside) {
        this.applyStatus(hero, {
          kind: 'cooldownBuff',
          duration: 0.25,
          value: 0.15,
          sourceId: hero.id,
          key: 'diaochan_e_cdr',
          data: { type: 'cdr' },
        });
        this.applyStatus(hero, { kind: 'speed', duration: 0.25, value: 0.1, sourceId: hero.id, key: 'diaochan_e_ms' });
      }
    }

    // Dashes take over movement entirely.
    if (hero.dash) {
      this.advanceDash(hero, dt);
      return;
    }

    // Channels.
    if (hero.channel) {
      this.advanceChannel(hero, dt);
      if (!hero.alive) return;
      if (hero.channel) {
        if (hero.channel.skillId === 'luban_e') {
          this.moveHeroCommands(hero, dt, true);
        }
        return;
      }
    }

    // Recall channel.
    if (hero.recall.active) {
      hero.recall.elapsed += dt;
      if (hero.recall.elapsed >= hero.recall.duration) {
        this.completeRecall(hero);
      }
      return;
    }

    if (hero.castLock > 0) return;

    if (this.isHardDisabled(hero)) return;

    // Charm: forced walk toward the charmer.
    const charm = getStatusOf(hero, 'charm');
    if (charm) {
      const src = charm.sourceId != null ? this.entityMap.get(charm.sourceId) : null;
      if (src && src.alive && !hasStatusKind(hero, 'root')) {
        const speed = hero.stats.moveSpeed * 0.6;
        this.moveDirectToward(hero, src.pos, speed, dt);
      }
      return;
    }

    // Commanded attack target: chase, then attack.
    if (hero.commandAttackTargetId != null) {
      let target = this.entityMap.get(hero.commandAttackTargetId);
      if (!target || !this.canBasicAttackTarget(hero, target)) {
        hero.commandAttackTargetId = null;
        hero.movePath = null;
        hero.moveTarget = null;
        this.chaseRepathAt.delete(hero.id);
        target = undefined;
      }
      if (target) {
        if (this.inAttackRange(hero, target)) {
          hero.movePath = null;
          hero.moveTarget = null;
          this.chaseRepathAt.delete(hero.id);
          hero.facing = angleOf(sub(target.pos, hero.pos));
          this.tryHeroAttack(hero, target, time);
          return;
        }
        if (hasStatusKind(hero, 'root')) return;
        this.chaseTarget(hero, target, time);
        this.followPath(hero, dt);
        return;
      }
    }

    // Directional steering.
    if (hero.moveDir) {
      if (hasStatusKind(hero, 'root')) return;
      const step = hero.stats.moveSpeed * dt;
      const dest = { x: hero.pos.x + hero.moveDir.x * step, z: hero.pos.z + hero.moveDir.z * step };
      this.moveUnitWithSlide(hero, dest.x, dest.z, angleOf(hero.moveDir));
      return;
    }

    // Path following (move command).
    if (hero.movePath && hero.movePath.length > 0) {
      if (hasStatusKind(hero, 'root')) return;
      this.followPath(hero, dt);
      return;
    }

    // Idle: auto attack enemies already in range.
    if (!hero.autoAttack || hero.inFountain) return;
    const auto = this.findAutoTarget(hero);
    if (auto) {
      hero.facing = angleOf(sub(auto.pos, hero.pos));
      this.tryHeroAttack(hero, auto, time);
    }
  }

  /**
   * Auto-buy: purchase the next recommended item as soon as it is affordable
   * and there is inventory room. Runs once per tick (one item max per hero).
   */
  private updateAutoBuy(): void {
    for (const hero of this.state.heroes) {
      if (!hero.autoBuy) continue;
      const build = recommendedBuildState(hero.heroId, hero.items, hero.gold);
      if (!build.canBuyNext || !build.nextItemId) continue;
      this.buyItem(hero.id, build.nextItemId);
    }
  }

  /** Handles just movement commands (used while Luban channels his barrage). */
  private moveHeroCommands(hero: Hero, dt: number, allowPath: boolean): void {
    if (hasStatusKind(hero, 'root')) return;
    if (hero.moveDir) {
      const step = hero.stats.moveSpeed * dt;
      this.moveUnitWithSlide(
        hero,
        hero.pos.x + hero.moveDir.x * step,
        hero.pos.z + hero.moveDir.z * step,
        angleOf(hero.moveDir),
      );
    } else if (allowPath && hero.movePath && hero.movePath.length > 0) {
      this.followPath(hero, dt);
    }
  }

  private chaseTarget(hero: Hero, target: Unit, time: number): void {
    const nextAt = this.chaseRepathAt.get(hero.id) ?? -1;
    const needsPath =
      !hero.movePath ||
      hero.movePath.length === 0 ||
      time >= nextAt ||
      !hero.moveTarget ||
      distance(hero.moveTarget, target.pos) > 1.2;
    if (!needsPath) return;
    const dest = this.nav.nearestWalkable(target.pos, hero.radius);
    const path = this.nav.findPath(hero.pos, dest, hero.radius);
    hero.movePath = path.length > 0 ? path : null;
    hero.moveTarget = { x: dest.x, z: dest.z };
    this.chaseRepathAt.set(hero.id, time + 0.3);
  }

  private followPath(hero: Hero, dt: number): void {
    let path = hero.movePath;
    if (!path || path.length === 0) {
      hero.movePath = null;
      hero.moveTarget = null;
      return;
    }
    let remaining = hero.stats.moveSpeed * dt;
    let guard = 0;
    while (remaining > 1e-9 && path.length > 0 && guard++ < 6) {
      const wp = path[0];
      const dx = wp.x - hero.pos.x;
      const dz = wp.z - hero.pos.z;
      const dist = Math.hypot(dx, dz);
      if (!(dist > 1e-6)) {
        path.shift();
        continue;
      }
      const facing = Math.atan2(dz, dx);
      hero.facing = facing;
      if (dist <= remaining) {
        // Snap to waypoint only if it is walkable for this unit.
        if (!this.nav.blocked(wp, hero.radius * 0.75)) {
          hero.pos.x = wp.x;
          hero.pos.z = wp.z;
        }
        path.shift();
        remaining -= dist;
      } else {
        const nx = hero.pos.x + (dx / dist) * remaining;
        const nz = hero.pos.z + (dz / dist) * remaining;
        this.moveUnitTo(hero, nx, nz, facing);
        remaining = 0;
      }
    }
    if (path.length === 0) {
      hero.movePath = null;
      if (hero.commandAttackTargetId == null) hero.moveTarget = null;
    }
  }

  private moveHeroToward(hero: Hero, target: Vec2, speed: number, dt: number): void {
    const dx = target.x - hero.pos.x;
    const dz = target.z - hero.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-4) return;
    const step = Math.min(speed * dt, d);
    const nx = hero.pos.x + (dx / d) * step;
    const nz = hero.pos.z + (dz / d) * step;
    this.moveUnitTo(hero, nx, nz, Math.atan2(dz, dx));
  }

  private moveDirectToward(unit: Unit, target: Vec2, speed: number, dt: number): void {
    const dx = target.x - unit.pos.x;
    const dz = target.z - unit.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-4) return;
    const step = Math.min(speed * dt, Math.max(0, d - 0.1));
    this.moveUnitTo(unit, unit.pos.x + (dx / d) * step, unit.pos.z + (dz / d) * step, Math.atan2(dz, dx));
  }

  /** Moves a unit toward a candidate position with simple axis collision sliding. */
  private moveUnitTo(unit: Unit, nx: number, nz: number, facing: number): boolean {
    const r = unit.radius;
    // Untargetable units still collide with terrain; no special-case needed.
    if (!this.nav.blocked({ x: nx, z: nz }, r)) {
      unit.pos.x = nx;
      unit.pos.z = nz;
      unit.facing = facing;
      return true;
    }
    if (!this.nav.blocked({ x: nx, z: unit.pos.z }, r)) {
      unit.pos.x = nx;
      unit.facing = facing;
      return true;
    }
    if (!this.nav.blocked({ x: unit.pos.x, z: nz }, r)) {
      unit.pos.z = nz;
      unit.facing = facing;
      return true;
    }
    return false;
  }

  /**
   * Direct-steering movement (WASD / arrows): slide along a blocking rock,
   * wall or rim by keeping the movement component tangent to the obstacle.
   * Path-following, minions and bots keep the cheaper axis fallback above.
   */
  private moveUnitWithSlide(unit: Unit, nx: number, nz: number, facing: number): boolean {
    const from = { x: unit.pos.x, z: unit.pos.z };
    // Untargetable units still collide with terrain; no special-case needed.
    const next = this.nav.moveWithSlide(from, { x: nx, z: nz }, unit.radius);
    const dx = next.x - from.x;
    const dz = next.z - from.z;
    if (Math.hypot(dx, dz) < 1e-6) return false;
    unit.pos.x = next.x;
    unit.pos.z = next.z;
    unit.facing = facing;
    return true;
  }

  // ---- Dash & channel advancement -------------------------------------------

  private advanceDash(hero: Hero, dt: number): void {
    const d = hero.dash;
    if (!d) return;
    d.elapsed += dt;
    const t = d.duration <= 0 ? 1 : Math.min(1, d.elapsed / d.duration);
    hero.pos.x = lerp(d.from.x, d.to.x, t);
    hero.pos.z = lerp(d.from.z, d.to.z, t);
    if (Math.abs(d.to.x - d.from.x) + Math.abs(d.to.z - d.from.z) > 1e-6) {
      hero.facing = angleOf(sub(d.to, d.from));
    }
    const hooks = this.dashHooks.get(hero.id);
    hooks?.onUpdate?.(d, hero);
    if (t >= 1 || !hero.alive) {
      hero.dash = null;
      this.dashHooks.delete(hero.id);
      if (hero.alive) hooks?.onArrive?.(hero, d);
    } else if (hero.dash !== d) {
      // Hook replaced or cancelled the dash.
      return;
    }
  }

  private advanceChannel(hero: Hero, dt: number): void {
    const ch = hero.channel;
    if (!ch) return;
    ch.elapsed += dt;
    const data = ch.data ?? (ch.data = {});
    const total = typeof data.ticks === 'number' ? data.ticks : 1;
    let done = typeof data.done === 'number' ? data.done : 0;
    let guard = 0;
    while (done < total && ch.elapsed + 1e-6 >= (done + 1) * ch.tickInterval && guard++ < 8) {
      tickChannel(this, hero, ch, done);
      done++;
      data.done = done;
      if (!hero.alive) break;
      if (hero.channel !== ch) break;
    }
    if (hero.channel === ch) {
      ch.tickTimer = Math.max(0, (done + 1) * ch.tickInterval - ch.elapsed);
      if (done >= total || ch.elapsed >= ch.duration - 1e-6) {
        hero.channel = null;
        endChannel(this, hero, ch, false);
      }
    }
  }

  cancelChannelInternal(hero: Hero): void {
    if (!hero.channel) return;
    const ch = hero.channel;
    hero.channel = null;
    endChannel(this, hero, ch, true);
  }

  cancelChannel(heroId: number): void {
    const hero = this.getHero(heroId);
    if (hero) this.cancelChannelInternal(hero);
  }

  interruptDash(hero: Hero): void {
    if (!hero.dash) return;
    hero.dash = null;
    this.dashHooks.delete(hero.id);
  }

  // =========================================================================
  // Basic attacks
  // =========================================================================

  private tryHeroAttack(hero: Hero, target: Unit, time: number): boolean {
    if (!hero.alive || !target.alive || target.removed) return false;
    if (hero.attackCooldown > 0) return false;
    if (hero.channel || hero.dash || hero.castLock > 0) return false;
    if (this.isHardDisabled(hero)) return false;
    if (hero.recall.active) return false;
    if (!this.canBasicAttackTarget(hero, target)) return false;
    if (!this.inAttackRange(hero, target)) return false;
    this.resolveHeroBasicAttack(hero, target, time);
    return true;
  }

  private resolveHeroBasicAttack(hero: Hero, target: Unit, time: number): void {
    const AD = hero.stats.attackDamage;
    const ranged = HEROES[hero.heroId].attackType === 'ranged';
    const attackSpeed = Math.max(0.2, hero.stats.attackSpeed);
    hero.attackCooldown = 1 / attackSpeed;
    hero.lastAttackTime = time;
    hero.attackTargetId = target.id;
    hero.facing = angleOf(sub(target.pos, hero.pos));
    const targetPos = copyUnitPos(target);
    const isStructure = target.kind === 'tower' || target.kind === 'crystal';

    this.emit({
      type: 'basicAttack',
      time,
      sourceId: hero.id,
      targetId: target.id,
      from: copyUnitPos(hero),
      to: targetPos,
      team: hero.team as Team,
      ranged,
      heroId: hero.heroId,
    });
    this.emitSfx('attack', hero.pos, 0.35);

    // --- Luban passive: every 4th basic attack becomes a sweep. ---
    let raw = AD;
    let skillId: string | undefined;
    let sweep = false;
    if (hero.heroId === 'luban' && !isStructure) {
      if (hero.attackCounter >= 4) {
        sweep = true;
        hero.attackCounter = 0;
        hero.passiveStacks = 0;
        const maxHpPart = target.kind === 'monster' ? Math.min(0.04 * target.maxHp, 300) : 0.04 * target.maxHp;
        raw = 80 + 0.7 * AD + maxHpPart;
        skillId = 'luban_passive';
      } else {
        hero.attackCounter += 1;
        hero.passiveStacks = hero.attackCounter;
      }
    }

    const crit = !isStructure && this.rng.chance(clamp(hero.stats.critChance, 0, 1));
    const mainRes = this.dealDamage(hero, target, raw, {
      damageType: 'physical',
      crit,
      isSkill: false,
      skillId,
    });
    void mainRes;

    // Consume on-next-hit empowerments regardless of whether the target died.
    const emp = this.consumeEmpowered(hero);
    const hadHanxinW = hero.heroId === 'hanxin' && this.hasBuff(hero, 'hanxin_w');
    if (hadHanxinW) this.removeBuff(hero, 'hanxin_w');

    if (hero.alive) {
      if (emp === 'wukong_passive') {
        this.healUnit(hero, 30 + 0.05 * hero.maxHp, hero, {});
      } else if (emp === 'hanxin_passive') {
        this.healUnit(hero, 25, hero, {});
      }
    }
    // Libai gains sword-qi whenever a basic attack connects with an enemy unit.
    if (!isStructure && hero.alive) {
      if (hero.heroId === 'libai') this.gainLibaiStacks(hero, 1);
    }

    // --- Houyi passive / Q arrows: stack on every non-structure attack. ---
    let houyiSplit = false;
    let houyiQ = false;
    if (hero.heroId === 'houyi' && !isStructure) {
      houyiSplit = hero.passiveStacks >= 5;
      if (hero.passiveStacks < 5) {
        hero.passiveStacks += 1;
        this.computeHeroStats(hero);
      }
      houyiQ = this.hasBuff(hero, 'houyi_q');
    }

    if (!target.alive || target.removed) return;

    // --- Red buff burn ---
    if (!isStructure) {
      if (this.hasBuff(hero, 'redBuff')) this.applyRedBuffBurn(hero, target);
    }

    // --- Empowered attack riders ---
    const extraHits: { amount: number; skillId: string; damageType?: DamageType }[] = [];
    if (emp === 'arthur_q') {
      const lvl = clamp(hero.skillLevels[0], 1, 5);
      const base = [80, 110, 140, 170, 200][lvl - 1] ?? 80;
      extraHits.push({ amount: base + 0.5 * AD, skillId: 'arthur_q' });
    } else if (emp === 'wukong_passive') {
      extraHits.push({ amount: 60 + 0.5 * AD, skillId: 'wukong_passive' });
    } else if (emp === 'hanxin_passive') {
      extraHits.push({ amount: 40 + 0.3 * AD, skillId: 'hanxin_passive' });
    }
    if (hadHanxinW) {
      const lvl = clamp(hero.skillLevels[1], 1, 5);
      const base = [120, 160, 200, 240, 280][lvl - 1] ?? 120;
      extraHits.push({ amount: base + 0.6 * AD, skillId: 'hanxin_w' });
    }
    for (const extra of extraHits) {
      if (!target.alive || target.removed) break;
      this.dealDamage(hero, target, extra.amount, {
        damageType: extra.damageType ?? 'physical',
        isSkill: false,
        skillId: extra.skillId,
        noOnHit: true,
      });
    }
    if (target.alive && emp === 'arthur_q') {
      this.applyStatus(target, { kind: 'silence', duration: 1, sourceId: hero.id, key: 'arthur_q' });
    }
    if (target.alive && hadHanxinW) {
      this.applyStatus(target, { kind: 'slow', duration: 1.5, value: 0.3, sourceId: hero.id, key: 'hanxin_w' });
    }

    // --- Houyi extra arrows ---
    const extraArrow = (amount: number, sid: string): void => {
      if (!target.alive || target.removed) return;
      this.dealDamage(hero, target, amount, {
        damageType: 'physical',
        crit: false,
        isSkill: false,
        skillId: sid,
        noOnHit: true,
      });
    };
    if (houyiSplit) {
      const arrow = 0.4 * AD;
      extraArrow(arrow, 'houyi_passive');
      extraArrow(arrow, 'houyi_passive');
    }
    if (houyiQ) {
      const ql = clamp(hero.skillLevels[0], 1, 5);
      const qBase = [40, 55, 70, 85, 100][ql - 1] ?? 40;
      const arrow = qBase + 0.35 * AD;
      extraArrow(arrow, 'houyi_q');
      extraArrow(arrow, 'houyi_q');
    }

    // --- Lightning dagger: every 3rd basic attack chains to up to 3 enemies ---
    if (!isStructure) this.maybeLightning(hero, target);
  }

  private maybeLightning(hero: Hero, primary: Unit): void {
    if (!hasItem(hero, 'lightningDagger')) return;
    const count = (this.lightningCounts.get(hero.id) ?? 0) + 1;
    this.lightningCounts.set(hero.id, count);
    if (count % ITEM_PASSIVE.lightningEvery !== 0) return;
    const AD = hero.stats.attackDamage;
    const center = copyUnitPos(primary);
    const candidates: Unit[] = [];
    const consider = (u: Unit): void => {
      if (!u.alive || u.removed) return;
      if (u.team === hero.team) return;
      if (u.kind === 'tower' || u.kind === 'crystal') return;
      if (!this.canBeHitByAbility(u)) return;
      if (distance(u.pos, center) > ITEM_PASSIVE.lightningRadius + u.radius) return;
      candidates.push(u);
    };
    for (const h of this.state.heroes) consider(h);
    for (const m of this.state.minions) consider(m);
    for (const m of this.state.monsters) consider(m);
    candidates.sort((a, b) => distance(center, a.pos) - distance(center, b.pos) || a.id - b.id);
    const targets = candidates.slice(0, ITEM_PASSIVE.lightningMaxTargets);
    if (targets.length === 0) return;
    this.emit({
      type: 'aoe',
      time: this.state.time,
      pos: { ...center },
      radius: ITEM_PASSIVE.lightningRadius,
      color: '#ffe066',
      shape: 'circle',
      sourceId: hero.id,
      skillId: 'lightningDagger',
    });
    for (const t of targets) {
      if (!t.alive) continue;
      this.dealDamage(hero, t, ITEM_PASSIVE.lightningBase + ITEM_PASSIVE.lightningAdRatio * AD, {
        damageType: 'magic',
        isSkill: false,
        skillId: 'lightningDagger',
        noOnHit: true,
      });
    }
    this.emitSfx('lightning', primary.pos, 0.6);
  }

  // =========================================================================
  // Projectiles
  // =========================================================================

  spawnProjectile(cfg: ProjectileConfig): Projectile {
    const id = this.nextId++;
    const dir = normalize(cfg.dir);
    const proj: Projectile = {
      id,
      sourceId: cfg.sourceId,
      team: cfg.team,
      skillId: cfg.skillId,
      pos: { x: cfg.pos.x, z: cfg.pos.z },
      prevPos: { x: cfg.pos.x, z: cfg.pos.z },
      dir,
      speed: Math.max(0.5, cfg.speed),
      range: Math.max(0.1, cfg.range),
      traveled: 0,
      radius: cfg.radius,
      pierce: !!cfg.pierce,
      hitIds: [],
      color: cfg.color,
      shape: cfg.shape,
      size: cfg.size ?? Math.max(0.5, cfg.radius * 0.95),
      homingTargetId: cfg.homingTargetId ?? null,
      bounceRemaining: cfg.bounceRemaining ?? 0,
      alive: true,
    };
    if (cfg.data) proj.data = { ...cfg.data };
    this.state.projectiles.push(proj);
    if (cfg.hooks) this.projectileHooks.set(id, cfg.hooks);
    const snapshot: Projectile = {
      ...proj,
      pos: { ...proj.pos },
      prevPos: { ...proj.prevPos },
      dir: { ...proj.dir },
      hitIds: proj.hitIds.slice(),
      data: proj.data ? { ...proj.data } : undefined,
    };
    this.emit({ type: 'projectileSpawn', time: this.state.time, projectile: snapshot });
    return proj;
  }

  private projectileTargetOk(proj: Projectile, u: Unit): boolean {
    if (!u.alive || u.removed) return false;
    if (!isEnemyFaction(proj.team, u.team)) return false;
    if (u.kind === 'tower' || u.kind === 'crystal') return false;
    if (u.kind === 'monster' && !(u as Monster).active) return false;
    if (hasStatusKind(u, 'untargetable')) return false;
    return true;
  }

  private collectProjectileTargets(proj: Projectile): Unit[] {
    const out: Unit[] = [];
    for (const h of this.state.heroes) if (this.projectileTargetOk(proj, h)) out.push(h);
    for (const m of this.state.minions) if (this.projectileTargetOk(proj, m)) out.push(m);
    for (const m of this.state.monsters) if (this.projectileTargetOk(proj, m)) out.push(m);
    return out;
  }

  private removeProjectile(proj: Projectile): void {
    proj.alive = false;
    this.projectileHooks.delete(proj.id);
  }

  private emitProjectileHit(proj: Projectile, target: Unit): void {
    this.emit({
      type: 'projectileHit',
      time: this.state.time,
      projectileId: proj.id,
      targetId: target.id,
      pos: copyUnitPos(target),
      color: proj.color,
      shape: proj.shape,
    });
  }

  private updateProjectiles(dt: number): void {
    for (const proj of this.state.projectiles) {
      if (!proj.alive) continue;
      const hooks = this.projectileHooks.get(proj.id);
      proj.prevPos.x = proj.pos.x;
      proj.prevPos.z = proj.pos.z;

      // ---- Homing branch ----
      if (proj.homingTargetId != null) {
        let target = this.entityMap.get(proj.homingTargetId);
        if (!target || !this.projectileTargetOk(proj, target)) {
          let handled = false;
          if (hooks?.onTargetLost) handled = hooks.onTargetLost(proj);
          if (!handled) {
            this.removeProjectile(proj);
            hooks?.onExpire?.(proj);
            continue;
          }
          target = proj.homingTargetId != null ? this.entityMap.get(proj.homingTargetId) : undefined;
          if (!target || !this.projectileTargetOk(proj, target)) {
            this.removeProjectile(proj);
            continue;
          }
        }
        const dx = target.pos.x - proj.pos.x;
        const dz = target.pos.z - proj.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 1e-6) {
          proj.dir.x = dx / dist;
          proj.dir.z = dz / dist;
        }
        const step = proj.speed * dt;
        const reach = target.radius + proj.radius + 0.25;
        if (dist <= step + reach) {
          proj.pos.x = target.pos.x;
          proj.pos.z = target.pos.z;
          proj.traveled += dist;
          proj.hitIds.push(target.id);
          const beforeTarget = proj.homingTargetId;
          this.emitProjectileHit(proj, target);
          hooks?.onHit?.(proj, target);
          if (proj.alive && proj.homingTargetId === beforeTarget) {
            // Handler did not retarget → single-target projectile is consumed.
            this.removeProjectile(proj);
          } else if (!proj.alive) {
            this.projectileHooks.delete(proj.id);
          }
        } else {
          proj.pos.x += proj.dir.x * step;
          proj.pos.z += proj.dir.z * step;
          proj.traveled += step;
          if (proj.traveled >= proj.range) {
            hooks?.onExpire?.(proj);
            this.removeProjectile(proj);
          }
        }
        continue;
      }

      // ---- Straight branch ----
      const step = Math.min(proj.speed * dt, Math.max(0, proj.range - proj.traveled));
      if (step <= 1e-9) {
        hooks?.onExpire?.(proj);
        this.removeProjectile(proj);
        continue;
      }
      const from = { x: proj.pos.x, z: proj.pos.z };
      const to = { x: from.x + proj.dir.x * step, z: from.z + proj.dir.z * step };
      const prevTraveled = proj.traveled;
      const targets = this.collectProjectileTargets(proj);
      const hits: { unit: Unit; t: number; dist: number }[] = [];
      for (const u of targets) {
        if (proj.hitIds.includes(u.id)) continue;
        const reach = u.radius + proj.radius;
        if (distToSegment(u.pos, from, to) > reach) continue;
        // Parameter along the segment where the target centre projects.
        const projLen = Math.hypot(u.pos.x - from.x, u.pos.z - from.z);
        const dot = (u.pos.x - from.x) * proj.dir.x + (u.pos.z - from.z) * proj.dir.z;
        const t = clamp(dot / Math.max(1e-6, step), 0, 1);
        hits.push({ unit: u, t, dist: projLen });
      }
      hits.sort((a, b) => a.t - b.t || a.unit.id - b.unit.id);
      let converted = false;
      for (const hit of hits) {
        if (!proj.alive) break;
        const u = hit.unit;
        proj.pos.x = from.x + proj.dir.x * step * hit.t;
        proj.pos.z = from.z + proj.dir.z * step * hit.t;
        proj.traveled = prevTraveled + step * hit.t;
        proj.hitIds.push(u.id);
        this.emitProjectileHit(proj, u);
        hooks?.onHit?.(proj, u);
        if (!proj.alive) break;
        if (proj.homingTargetId != null) {
          converted = true;
          break;
        }
        if (!proj.pierce) {
          this.removeProjectile(proj);
          break;
        }
      }
      if (!proj.alive) continue;
      if (converted) continue;
      proj.pos.x = to.x;
      proj.pos.z = to.z;
      proj.traveled = prevTraveled + step;
      hooks?.onUpdate?.(proj, prevTraveled, proj.traveled, dt);
      if (proj.alive && proj.homingTargetId == null && proj.traveled >= proj.range - 1e-6) {
        hooks?.onExpire?.(proj);
        this.removeProjectile(proj);
      }
    }
  }

  // =========================================================================
  // Area effects
  // =========================================================================

  spawnArea(cfg: AreaConfig): AreaEffect {
    const id = this.nextId++;
    const delay = Math.max(0, cfg.delay ?? 0.05);
    const ticks = Math.max(1, cfg.ticks ?? 1);
    const tickInterval = Math.max(0.01, cfg.tickInterval ?? 1);
    const duration = Math.max(delay + 0.02, cfg.duration ?? delay + (ticks - 1) * tickInterval + 0.08);
    const data: Record<string, number | string | boolean> = { ...(cfg.data ?? {}), ticks, done: 0 };
    const area: AreaEffect = {
      id,
      sourceId: cfg.sourceId,
      team: cfg.team,
      skillId: cfg.skillId,
      pos: { x: cfg.pos.x, z: cfg.pos.z },
      radius: cfg.radius,
      delay,
      elapsed: 0,
      duration,
      tickInterval,
      tickTimer: delay,
      color: cfg.color,
      shape: cfg.shape,
      followSource: !!cfg.followSource,
      hitIds: [],
      alive: true,
      data,
    };
    this.state.areaEffects.push(area);
    if (cfg.onTick || cfg.onEnd) {
      this.areaHooks.set(id, { onTick: cfg.onTick, onEnd: cfg.onEnd });
    }
    this.emit({
      type: 'aoe',
      time: this.state.time,
      pos: { x: area.pos.x, z: area.pos.z },
      radius: area.radius,
      color: area.color,
      shape: area.shape,
      sourceId: area.sourceId,
      skillId: area.skillId,
    });
    return area;
  }

  /** Cancels an area effect (e.g. a visual field belonging to an interrupted channel). */
  removeArea(areaId: number): void {
    const area = this.state.areaEffects.find((a) => a.id === areaId);
    if (area) area.alive = false;
  }

  private updateAreas(dt: number): void {
    for (const area of this.state.areaEffects) {
      if (!area.alive) continue;
      const hooks = this.areaHooks.get(area.id);
      area.elapsed += dt;
      if (area.followSource && area.sourceId != null) {
        const src = this.entityMap.get(area.sourceId);
        if (src && src.alive) {
          area.pos.x = src.pos.x;
          area.pos.z = src.pos.z;
        }
      }
      const data = area.data ?? (area.data = {});
      const total = typeof data.ticks === 'number' ? data.ticks : 1;
      let done = typeof data.done === 'number' ? data.done : 0;
      let guard = 0;
      while (done < total && area.elapsed + 1e-6 >= area.delay + done * area.tickInterval && guard++ < 8) {
        if (hooks?.onTick) hooks.onTick(area, done);
        done++;
        data.done = done;
        if (!area.alive) break;
      }
      area.tickTimer = Math.max(0, area.delay + done * area.tickInterval - area.elapsed);
      if (area.alive && area.elapsed >= area.duration - 1e-6) {
        hooks?.onEnd?.(area);
        area.alive = false;
      }
    }
  }

  // =========================================================================
  // Dash & channel entry points
  // =========================================================================

  startDash(hero: Hero, cfg: DashConfig): void {
    if (!hero.alive) return;
    const from = { x: hero.pos.x, z: hero.pos.z };
    let to = { x: cfg.to.x, z: cfg.to.z };
    if (!Number.isFinite(to.x) || !Number.isFinite(to.z)) to = { ...from };
    to.x = clamp(to.x, PLAYABLE_BOUNDS.minX + hero.radius, PLAYABLE_BOUNDS.maxX - hero.radius);
    to.z = clamp(to.z, PLAYABLE_BOUNDS.minZ + hero.radius, PLAYABLE_BOUNDS.maxZ - hero.radius);
    if (!cfg.ignoreCollision) {
      // Walk back from the requested endpoint until it is walkable.
      if (this.nav.blocked(to, hero.radius * 0.95)) {
        let found = false;
        for (let k = 1; k <= 40; k++) {
          const t = 1 - k * 0.025;
          if (t <= 0) break;
          const p = { x: lerp(from.x, to.x, t), z: lerp(from.z, to.z, t) };
          if (!this.nav.blocked(p, hero.radius * 0.95)) {
            to = p;
            found = true;
            break;
          }
        }
        if (!found) to = { ...from };
      }
    }
    const dist = distance(from, to);
    if (dist < 0.05) {
      hero.facing = angleOf(sub(to, from));
      cfg.onArrive?.(hero, null);
      return;
    }
    const speed = Math.max(1, cfg.speed);
    const duration = cfg.duration ?? Math.max(0.05, dist / speed);
    const dash: DashState = {
      id: `${hero.id}:${this.nextId++}`,
      skillId: cfg.skillId,
      from,
      to,
      elapsed: 0,
      duration,
      hitIds: [],
      ignoreCollision: !!cfg.ignoreCollision,
    };
    hero.dash = dash;
    hero.facing = angleOf(sub(to, from));
    this.dashHooks.set(hero.id, { onUpdate: cfg.onUpdate, onArrive: cfg.onArrive });
    this.emit({
      type: 'dash',
      time: this.state.time,
      unitId: hero.id,
      from: { ...from },
      to: { ...to },
      color: cfg.color,
      skillId: cfg.skillId,
    });
  }

  startChannel(hero: Hero, cfg: ChannelConfig): void {
    if (!hero.alive) return;
    const channel: ChannelState = {
      id: `${hero.id}:${this.nextId++}`,
      skillId: cfg.skillId,
      slot: cfg.slot,
      elapsed: 0,
      duration: cfg.duration,
      tickTimer: cfg.tickInterval,
      tickInterval: cfg.tickInterval,
      aim: { x: cfg.aim.x, z: cfg.aim.z },
      targetId: cfg.targetId ?? null,
      data: { ...(cfg.data ?? {}), ticks: cfg.ticks, done: 0 },
    };
    hero.channel = channel;
    hero.castSlot = cfg.slot;
    hero.castAim = { x: cfg.aim.x, z: cfg.aim.z };
  }

  getChannelTotalTicks(ch: ChannelState): number {
    const t = ch.data?.ticks;
    return typeof t === 'number' ? t : 1;
  }

  // =========================================================================
  // Soft unit separation (prevents stacking on top of each other)
  // =========================================================================

  private applySeparation(): void {
    const units: Unit[] = [];
    for (const h of this.state.heroes) if (h.alive && !h.dash) units.push(h);
    for (const m of this.state.minions) if (m.alive && !m.removed) units.push(m);
    for (const m of this.state.monsters) if (m.alive && m.active) units.push(m);
    const n = units.length;
    if (n < 2) return;
    const masses: number[] = units.map((u) => {
      if (u.kind === 'hero') return 2.2;
      if (u.kind === 'monster') return (u as Monster).isBoss ? 8 : 3;
      return (u as Minion).isSuper ? 2.4 : 1;
    });
    for (let i = 0; i < n; i++) {
      const a = units[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < n; j++) {
        const b = units[j];
        if (!b.alive || b.removed) continue;
        const minDist = (a.radius + b.radius) * 0.82;
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 >= minDist * minDist) continue;
        let dist = Math.sqrt(d2);
        let nx: number;
        let nz: number;
        if (dist < 1e-4) {
          // Deterministic separation direction for exactly overlapping units.
          const ang = ((a.id * 37 + b.id * 91) % 360) * (Math.PI / 180);
          nx = Math.cos(ang);
          nz = Math.sin(ang);
          dist = 0;
        } else {
          nx = dx / dist;
          nz = dz / dist;
        }
        const overlap = minDist - dist;
        const push = Math.min(overlap * 0.5, 0.45);
        const totalMass = masses[i] + masses[j];
        const pushA = push * (masses[j] / totalMass);
        const pushB = push * (masses[i] / totalMass);
        // Move the lighter units first; bosses barely budge.
        if (pushA > 0.0005) this.tryPush(a, -nx * pushA, -nz * pushA);
        if (pushB > 0.0005) this.tryPush(b, nx * pushB, nz * pushB);
      }
    }
  }

  private tryPush(unit: Unit, dx: number, dz: number): void {
    const nx = unit.pos.x + dx;
    const nz = unit.pos.z + dz;
    if (!this.nav.blocked({ x: nx, z: nz }, unit.radius * 0.92)) {
      unit.pos.x = nx;
      unit.pos.z = nz;
      return;
    }
    if (!this.nav.blocked({ x: nx, z: unit.pos.z }, unit.radius * 0.92)) {
      unit.pos.x = nx;
      return;
    }
    if (!this.nav.blocked({ x: unit.pos.x, z: nz }, unit.radius * 0.92)) {
      unit.pos.z = nz;
    }
  }

  // =========================================================================
  // Minions
  // =========================================================================

  private updateMinion(minion: Minion, dt: number, time: number): void {
    if (!minion.alive || minion.removed) return;
    const stunned = this.isMinionDisabled(minion);
    if (stunned) return;

    // Validate current target.
    let target: Unit | null = null;
    if (minion.attackTargetId != null) {
      const t = this.entityMap.get(minion.attackTargetId);
      if (t && this.isMinionTargetValid(minion, t) && distance(minion.pos, t.pos) <= MINION_AGGRO_RANGE + t.radius + 3.5) {
        target = t;
      } else {
        minion.attackTargetId = null;
      }
    }
    if (!target) {
      target = this.pickMinionTarget(minion);
      minion.attackTargetId = target ? target.id : null;
    }

    const moveSpeed = this.effectiveMoveSpeed(minion);
    if (target) {
      const range = minion.stats.attackRange + target.radius + 0.1;
      const dist = distance(minion.pos, target.pos);
      if (dist <= range) {
        minion.facing = angleOf(sub(target.pos, minion.pos));
        this.minionNav.delete(minion.id);
        if (minion.attackCooldown <= 0) {
          this.minionAttack(minion, target, time);
        }
        return;
      }
      this.moveMinionTo(minion, target.pos, `u:${target.id}`, moveSpeed, dt, time, range * 0.9);
      return;
    }

    // March along the collision-free lane route.
    const route = this.minionRoutes[minion.team as Team][minion.lane];
    while (minion.waypointIndex < route.length && distance(minion.pos, route[minion.waypointIndex]) <= 0.9) {
      minion.waypointIndex += 1;
    }
    if (minion.waypointIndex < route.length) {
      this.moveMinionTo(minion, route[minion.waypointIndex], `r:${minion.waypointIndex}`, moveSpeed, dt, time, 0.3);
      return;
    }

    // End of the lane: attack the enemy crystal if it is exposed, else wait.
    const enemyCrystal = this.getCrystal(minion.team === 'blue' ? 'red' : 'blue');
    if (enemyCrystal && enemyCrystal.alive) {
      minion.facing = angleOf(sub(enemyCrystal.pos, minion.pos));
      if (!enemyCrystal.protected) {
        const range = minion.stats.attackRange + enemyCrystal.radius + 0.1;
        if (distance(minion.pos, enemyCrystal.pos) <= range) {
          minion.attackTargetId = enemyCrystal.id;
          this.minionNav.delete(minion.id);
          if (minion.attackCooldown <= 0) this.minionAttack(minion, enemyCrystal, time);
        } else {
          this.moveMinionTo(minion, enemyCrystal.pos, `u:${enemyCrystal.id}`, moveSpeed, dt, time, range * 0.9);
        }
      }
    }
  }

  /**
   * Moves a minion toward `goal` using cached A* paths, so that towers,
   * crystals, walls and terrain are routed around instead of blocking it.
   */
  private moveMinionTo(
    minion: Minion,
    goal: Vec2,
    goalKey: string,
    speed: number,
    dt: number,
    time: number,
    stopWithin = 0.35,
  ): boolean {
    let nav = this.minionNav.get(minion.id);
    if (
      !nav ||
      nav.goalKey !== goalKey ||
      time >= nav.repathAt ||
      distance({ x: nav.goalX, z: nav.goalZ }, goal) > 1.0
    ) {
      const path = this.nav.findPath(minion.pos, goal, minion.radius);
      nav = {
        path,
        goalX: goal.x,
        goalZ: goal.z,
        goalKey,
        repathAt: time + 0.45,
      };
      this.minionNav.set(minion.id, nav);
    }
    const activeNav = nav;
    const path = activeNav.path;
    if (path.length === 0) {
      if (distance(minion.pos, goal) <= stopWithin + 0.2) return true;
      // No grid path (rare): fall back to a direct nudge so the unit never freezes.
      const beforeX = minion.pos.x;
      const beforeZ = minion.pos.z;
      this.moveDirectToward(minion, goal, speed, dt);
      activeNav.repathAt = time + 0.15;
      return Math.hypot(minion.pos.x - beforeX, minion.pos.z - beforeZ) > 1e-5;
    }
    let remaining = speed * dt;
    let guard = 0;
    let moved = false;
    while (remaining > 1e-9 && path.length > 0 && guard++ < 6) {
      const wp = path[0];
      const dx = wp.x - minion.pos.x;
      const dz = wp.z - minion.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= 1e-5) {
        path.shift();
        continue;
      }
      const facing = Math.atan2(dz, dx);
      if (dist <= remaining) {
        if (!this.nav.blocked(wp, minion.radius * 0.8)) {
          minion.pos.x = wp.x;
          minion.pos.z = wp.z;
        }
        minion.facing = facing;
        path.shift();
        remaining -= dist;
        moved = true;
      } else {
        const nx = minion.pos.x + (dx / dist) * remaining;
        const nz = minion.pos.z + (dz / dist) * remaining;
        const ok = this.moveUnitTo(minion, nx, nz, facing);
        moved = moved || ok;
        if (!ok) {
          // Blocked by something dynamic (e.g. a hero or monster in the way):
          // sidestep and ask for a fresh path shortly.
          activeNav.repathAt = Math.min(activeNav.repathAt, time + 0.1);
          const perpX = -dz / dist;
          const perpZ = dx / dist;
          const side = minion.id % 2 === 0 ? 1 : -1;
          this.moveUnitTo(
            minion,
            minion.pos.x + perpX * side * speed * dt,
            minion.pos.z + perpZ * side * speed * dt,
            facing,
          );
        }
        remaining = 0;
      }
    }
    return moved;
  }

  private isMinionDisabled(minion: Minion): boolean {
    for (const s of minion.statuses) {
      if (s.kind === 'stun' || s.kind === 'knockup' || s.kind === 'charm' || s.kind === 'taunt') return true;
    }
    return false;
  }

  private isMinionTargetValid(minion: Minion, t: Unit): boolean {
    if (!t.alive || t.removed) return false;
    if (t.team === minion.team) return false;
    if (hasStatusKind(t, 'untargetable')) return false;
    if (t.kind === 'monster') return false;
    if (t.kind === 'tower' || t.kind === 'crystal') return !(t as Tower | Crystal).protected;
    return true;
  }

  private pickMinionTarget(minion: Minion): Unit | null {
    // 1. Enemy minions within aggro range.
    let best: Unit | null = null;
    let bestDist = MINION_AGGRO_RANGE;
    for (const m of this.state.minions) {
      if (m.team === minion.team || !m.alive || m.removed) continue;
      const d = distance(minion.pos, m.pos);
      if (d <= MINION_AGGRO_RANGE && d < bestDist) {
        bestDist = d;
        best = m;
      }
    }
    if (best) return best;
    // 2. Enemy heroes that step close to the wave.
    bestDist = 7.4;
    for (const h of this.state.heroes) {
      if (h.team === minion.team || !this.isMinionTargetValid(minion, h)) continue;
      const d = distance(minion.pos, h.pos);
      if (d <= 7.2 + h.radius && d < bestDist) {
        bestDist = d;
        best = h;
      }
    }
    if (best) return best;
    // 3. Enemy structures (crystal first if exposed).
    let structure: Unit | null = null;
    let structureDist = 9.5;
    for (const c of this.state.crystals) {
      if (c.team === minion.team || !this.isMinionTargetValid(minion, c)) continue;
      const d = distance(minion.pos, c.pos);
      if (d <= 9.0 + c.radius && d < structureDist) {
        structureDist = d;
        structure = c;
      }
    }
    if (structure) return structure;
    for (const t of this.state.towers) {
      if (t.team === minion.team || !this.isMinionTargetValid(minion, t)) continue;
      const d = distance(minion.pos, t.pos);
      if (d <= 9.0 + t.radius && d < structureDist) {
        structureDist = d;
        structure = t;
      }
    }
    if (structure) return structure;
    // 4. Enemy heroes just outside melee range (e.g. ranged harassers).
    bestDist = 9.5;
    for (const h of this.state.heroes) {
      if (h.team === minion.team || !this.isMinionTargetValid(minion, h)) continue;
      const d = distance(minion.pos, h.pos);
      if (d <= 8.0 + h.radius && d < bestDist) {
        bestDist = d;
        best = h;
      }
    }
    return best;
  }

  private enemiesForMinion(minion: Minion): Unit[] {
    const out: Unit[] = [];
    for (const h of this.state.heroes) if (h.team !== minion.team && h.alive) out.push(h);
    for (const m of this.state.minions) if (m.team !== minion.team && m.alive) out.push(m);
    return out;
  }

  private minionAttack(minion: Minion, target: Unit, time: number): void {
    const as = Math.max(0.2, minion.stats.attackSpeed);
    minion.attackCooldown = 1 / as;
    minion.lastAttackTime = time;
    minion.attackTargetId = target.id;
    const isStructure = target.kind === 'tower' || target.kind === 'crystal';
    let raw = minion.stats.attackDamage;
    if (isStructure) raw *= minion.towerDamageMultiplier;
    this.emit({
      type: 'basicAttack',
      time,
      sourceId: minion.id,
      targetId: target.id,
      from: copyUnitPos(minion),
      to: copyUnitPos(target),
      team: minion.team as Team,
      ranged: minion.stats.attackRange > 3.2,
      minionType: minion.isSuper ? 'siege' : minion.minionType,
    });
    this.dealDamage(minion, target, raw, { damageType: 'physical', isSkill: false });
  }

  /** Moves a unit directly toward another unit, stopping at `stopAt` distance. */
  private moveUnitTowardUnit(unit: Unit, target: Unit, speed: number, dt: number, stopAt = 0): boolean {
    const dx = target.pos.x - unit.pos.x;
    const dz = target.pos.z - unit.pos.z;
    const d = Math.hypot(dx, dz);
    if (d <= stopAt + 1e-4) return true;
    const step = Math.min(speed * dt, d - stopAt);
    if (step <= 0) return true;
    const nx = unit.pos.x + (dx / d) * step;
    const nz = unit.pos.z + (dz / d) * step;
    const beforeX = unit.pos.x;
    const beforeZ = unit.pos.z;
    this.moveUnitTo(unit, nx, nz, Math.atan2(dz, dx));
    return Math.hypot(unit.pos.x - beforeX, unit.pos.z - beforeZ) > 1e-5;
  }

  private effectiveMoveSpeed(unit: Unit): number {
    if (unit.kind === 'hero') return (unit as Hero).stats.moveSpeed;
    let msPct = 0;
    for (const s of unit.statuses) {
      if (s.kind === 'speed') msPct += s.value;
      else if (s.kind === 'slow') msPct -= s.value;
    }
    return Math.max(0.8, unit.stats.moveSpeed * (1 + msPct));
  }

  // =========================================================================
  // Monsters
  // =========================================================================

  private updateMonster(monster: Monster, dt: number, time: number): void {
    monster.attackCooldown = Math.max(0, monster.attackCooldown - dt);
    const stunned = monster.statuses.some((s) => s.kind === 'stun' || s.kind === 'knockup' || s.kind === 'charm' || s.kind === 'taunt');

    // Validate aggro target.
    let target: Hero | null = null;
    if (monster.aggroTargetId != null) {
      const t = this.getHero(monster.aggroTargetId);
      if (t && t.alive && t.team !== monster.team) {
        const leashLimit = monster.homePos;
        if (distance(monster.pos, leashLimit) > monster.leashRange + 2 || distance(t.pos, leashLimit) > monster.leashRange + 5) {
          // Leash broken: drop aggro and return home.
          monster.aggroTargetId = null;
          monster.attackTargetId = null;
        } else {
          target = t;
        }
      } else {
        monster.aggroTargetId = null;
        monster.attackTargetId = null;
      }
    }

    // Proximity aggro when idle.
    if (!target) {
      const aggroRadius = monster.isBoss ? BOSS_PROXIMITY_AGGRO : MONSTER_PROXIMITY_AGGRO;
      let bestDist = aggroRadius;
      let best: Hero | null = null;
      for (const h of this.state.heroes) {
        if (!h.alive || hasStatusKind(h, 'untargetable')) continue;
        const d = distance(h.pos, monster.pos);
        if (d <= aggroRadius + h.radius && d < bestDist) {
          bestDist = d;
          best = h;
        }
      }
      if (best) {
        monster.aggroTargetId = best.id;
        target = best;
      }
    }

    if (target) {
      monster.attackTargetId = target.id;
      // Bosses enrage below 30% HP: faster, harder hits and a quicker slam.
      if (monster.isBoss && !monster.enraged && monster.hp / Math.max(1, monster.maxHp) < 0.3) {
        monster.enraged = true;
        monster.specialCooldown = Math.min(monster.specialCooldown, 1.2);
        this.announce(`${monster.name}进入狂暴状态！`, 'boss', '攻击与砸地频率提升');
        this.emitSfx('boss', monster.pos, 0.8);
      }
      // Boss special slam.
      if (monster.isBoss) {
        monster.specialCooldown = Math.max(0, monster.specialCooldown - dt);
        if (!stunned && monster.specialCooldown <= 0) {
          this.bossSlam(monster);
          monster.specialCooldown = monster.enraged ? 5.5 : MATCH.bossSlamInterval;
        }
      }
      if (stunned || hasStatusKind(target, 'untargetable')) return;
      const range = monster.attackRange + target.radius + 0.1;
      const dist = distance(monster.pos, target.pos);
      if (dist > range) {
        const ms = this.effectiveMoveSpeed(monster);
        this.moveUnitTowardUnit(monster, target, ms, dt, range * 0.9);
      } else {
        monster.facing = angleOf(sub(target.pos, monster.pos));
        if (monster.attackCooldown <= 0) this.monsterAttack(monster, target, time);
      }
      return;
    }

    // No target: return home / regenerate.
    monster.attackTargetId = null;
    const homeDist = distance(monster.pos, monster.homePos);
    if (homeDist > 0.75) {
      const ms = this.effectiveMoveSpeed(monster) * 1.15;
      this.moveDirectToward(monster, monster.homePos, ms, dt);
    }
    if (homeDist <= 2.5) {
      // Regenerate quickly when out of combat.
      if (monster.hp < monster.maxHp) monster.hp = Math.min(monster.maxHp, monster.hp + monster.maxHp * 0.25 * dt);
      if (monster.hp >= monster.maxHp - 1e-6) {
        if (monster.enraged) monster.enraged = false;
        monster.hp = monster.maxHp;
      }
    }
  }

  private bossSlam(monster: Monster): void {
    const raw = monster.attackDamage * MATCH.bossSlamMultiplier * (monster.enraged ? 1.2 : 1);
    const radius = MATCH.bossSlamRadius;
    const pos = copyUnitPos(monster);
    const team: Team = monster.monsterType === 'tyrant' ? 'red' : 'blue';
    this.spawnArea({
      sourceId: monster.id,
      team,
      skillId: 'boss_slam',
      pos,
      radius,
      color: '#ff5d5d',
      shape: 'circle',
      delay: 0.75,
      ticks: 1,
      tickInterval: 1,
      duration: 0.95,
      onTick: (area) => {
        const targets: Unit[] = [];
        for (const h of this.state.heroes) if (h.alive) targets.push(h);
        for (const m of this.state.minions) if (m.alive && !m.removed) targets.push(m);
        for (const t of targets) {
          if (!t.alive) continue;
          if (hasStatusKind(t, 'untargetable') || hasStatusKind(t, 'invulnerable')) continue;
          if (distance(t.pos, area.pos) > radius + t.radius * 0.5) continue;
          this.dealDamage(monster, t, raw, { damageType: 'physical', isSkill: true, skillId: 'boss_slam' });
          if (t.kind === 'hero' && t.alive) {
            this.applyStatus(t, { kind: 'knockup', duration: 0.5, sourceId: monster.id, key: 'boss_slam' });
          }
        }
      },
    });
    this.emitSfx('boss', monster.pos, 0.8);
  }

  private monsterAttack(monster: Monster, target: Hero, time: number): void {
    const interval = monster.attackInterval * (monster.enraged ? 0.85 : 1);
    monster.attackCooldown = interval;
    monster.lastAttackTime = time;
    const raw = monster.attackDamage * (monster.enraged ? 1.25 : 1);
    this.emit({
      type: 'basicAttack',
      time,
      sourceId: monster.id,
      targetId: target.id,
      from: copyUnitPos(monster),
      to: copyUnitPos(target),
      team: target.team === 'blue' ? 'red' : 'blue',
      ranged: monster.attackRange > 3.2,
    });
    this.dealDamage(monster, target, raw, { damageType: 'physical', isSkill: false });
  }

  // =========================================================================
  // Towers
  // =========================================================================

  private updateTower(tower: Tower, dt: number, time: number): void {
    tower.attackCooldown = Math.max(0, tower.attackCooldown - dt);
    if (tower.aggroTimer > 0) {
      tower.aggroTimer -= dt;
      if (tower.aggroTimer <= 0) {
        tower.aggroTimer = 0;
        tower.aggroHeroId = null;
      }
    }
    const target = this.selectTowerTarget(tower);
    if (!target) {
      tower.targetId = null;
      tower.attackTargetId = null;
      if (tower.lastTargetId !== null) {
        tower.consecutiveHits = 0;
        tower.lastTargetId = null;
      }
      return;
    }
    tower.targetId = target.id;
    tower.attackTargetId = target.id;
    tower.facing = angleOf(sub(target.pos, tower.pos));
    if (tower.attackCooldown > 0) return;

    if (tower.lastTargetId !== target.id) {
      tower.consecutiveHits = 0;
      tower.lastTargetId = target.id;
    }
    const ramp = 1 + MATCH.towerRamp * Math.min(tower.consecutiveHits, MATCH.towerRampMax);
    tower.consecutiveHits += 1;
    tower.attackCooldown = tower.attackInterval;
    tower.lastAttackTime = time;
    const raw = tower.attackDamage * ramp;
    const from = copyUnitPos(tower);
    const to = copyUnitPos(target);
    this.emit({ type: 'towerShot', time, towerId: tower.id, targetId: target.id, from, to, team: tower.team as Team });
    this.emitSfx('tower', tower.pos, 0.45);
    this.dealDamage(tower, target, raw, { damageType: 'physical', isSkill: false, skillId: 'tower' });
  }

  private selectTowerTarget(tower: Tower): Unit | null {
    const inRange = (u: Unit): boolean => {
      if (!u.alive || u.removed) return false;
      if (u.team === tower.team) return false;
      if (hasStatusKind(u, 'untargetable')) return false;
      if (distance(tower.pos, u.pos) > tower.range + u.radius) return false;
      return true;
    };
    // 1. Aggro on an enemy hero who attacked an allied hero under this tower.
    if (tower.aggroHeroId != null && tower.aggroTimer > 0) {
      const hero = this.getHero(tower.aggroHeroId);
      if (hero && inRange(hero)) return hero;
    }
    // 2. Minions first.
    let best: Unit | null = null;
    let bestDist = Infinity;
    for (const m of this.state.minions) {
      if (!inRange(m)) continue;
      const d = distance(tower.pos, m.pos);
      if (d < bestDist) {
        bestDist = d;
        best = m;
      }
    }
    if (best) return best;
    // 3. Then heroes.
    bestDist = Infinity;
    for (const h of this.state.heroes) {
      if (!inRange(h)) continue;
      const d = distance(tower.pos, h.pos);
      if (d < bestDist) {
        bestDist = d;
        best = h;
      }
    }
    return best;
  }

  // =========================================================================
  // Team buffs
  // =========================================================================

  private applyTeamBuff(team: Team, kind: 'tyrant' | 'overlord'): void {
    const duration = kind === 'tyrant' ? MATCH.tyrantBuffDuration : MATCH.overlordBuffDuration;
    for (const h of this.state.heroes) {
      if (h.team !== team) continue;
      this.addBuff(h, kind, duration);
    }
    this.teamBuffRemaining[team][kind] = duration;
    this.state.teamBuffs[team][kind] = duration;
    if (kind === 'overlord') {
      const now = this.state.time;
      for (let i = 0; i < MATCH.overlordSuperWaves; i++) {
        this.pendingSuperWaves.push({ team, at: now + 2 + i * 12 });
      }
    }
  }

  // =========================================================================
  // Debug helpers
  // =========================================================================

  debugWin(team: Team): void {
    if (this.state.phase === 'ended') return;
    const enemyTeam: Team = team === 'blue' ? 'red' : 'blue';
    const crystal = this.getCrystal(enemyTeam);
    if (crystal && crystal.alive) {
      this.killUnit(crystal, null, {});
    } else {
      this.endMatch(team, 'crystal');
    }
  }

  debugDamage(unitId: number, amount: number): void {
    if (this.state.phase === 'ended') return;
    const target = this.entityMap.get(unitId);
    if (!target || !target.alive) return;
    if (target.kind === 'tower' && (target as Tower).protected) return;
    if (target.kind === 'crystal' && (target as Crystal).protected) return;
    if (!(amount > 0)) return;
    this.dealDamage(null, target, amount, { damageType: 'true', ignoreShield: true, isSkill: false, isDebug: true });
  }

  debugAdvance(seconds: number): void {
    if (!Number.isFinite(seconds) || seconds <= 0) return;
    if (this.state.phase === 'ended') return;
    const stepSize = 1 / 30;
    let remaining = Math.min(seconds, 60 * 60);
    let guard = 0;
    while (remaining > 1e-9 && this.state.phase === 'playing' && guard++ < 200000) {
      const d = Math.min(stepSize, remaining);
      this.step(d);
      remaining -= d;
    }
  }

  /** Debug: jumps the clock forward without simulating the skipped time. */
  debugSetTime(seconds: number): void {
    if (this.state.phase !== 'playing') return;
    const t = Math.max(this.state.time, seconds);
    this.state.time = t;
    const first = MATCH.firstWaveTime;
    const interval = MATCH.waveInterval;
    let wave = 0;
    let next = first;
    if (t >= first) {
      wave = Math.floor((t - first) / interval) + 1;
      next = first + wave * interval;
    }
    this.state.wave = Math.max(this.state.wave, wave);
    this.state.nextWaveTime = Math.max(this.state.nextWaveTime, next);
    for (const hero of this.state.heroes) {
      for (let i = 0; i < 4; i++) hero.skillCooldowns[i] = Math.max(0, hero.skillCooldowns[i]);
    }
    for (const m of this.state.monsters) {
      if (!m.alive && m.nextSpawnTime > 0 && m.nextSpawnTime < t) m.nextSpawnTime = t;
    }
  }

  debugSetLevel(heroId: number, level: number, heal = true): void {
    const hero = this.getHero(heroId);
    if (!hero) return;
    const newLevel = clamp(Math.floor(level), 1, MATCH.maxLevel);
    const delta = newLevel - hero.level;
    if (delta === 0) return;
    hero.level = newLevel;
    hero.xpToNext = newLevel >= MATCH.maxLevel ? 0 : MATCH.xpForLevel(newLevel);
    hero.xp = 0;
    if (delta > 0) hero.skillPoints += delta;
    this.computeHeroStats(hero);
    if (hero.autoLevel) this.autoSpendSkillPoints(hero);
    if (heal && hero.alive) {
      hero.hp = hero.maxHp;
      hero.mp = hero.maxMp;
    }
  }

  debugAddGold(heroId: number, amount: number): void {
    const hero = this.getHero(heroId);
    if (hero) this.addGold(hero, amount, 'debug');
  }

  debugResetCooldowns(heroId?: number): void {
    const heroes = heroId != null ? [this.getHero(heroId)].filter(Boolean) as Hero[] : this.state.heroes;
    for (const h of heroes) {
      h.skillCooldowns = [0, 0, 0, 0];
      h.itemCooldowns = {};
      h.recallCooldown = 0;
      h.passiveCooldown = 0;
      h.attackCooldown = 0;
      this.echoReadyAt.delete(h.id);
    }
    if (heroId == null) this.recasts.clear();
  }

  debugSpawnMonster(campId: string): Monster | null {
    const m = this.state.monsters.find((x) => x.campId === campId);
    if (!m || m.alive) return null;
    this.spawnMonster(m);
    return m;
  }

  debugSpawnMinion(lane: Lane, team: Team, type: MinionType = 'melee'): Minion | null {
    const waypoints = this.laneWaypoints[team][lane];
    if (!waypoints || waypoints.length < 2) return null;
    const spawn = waypoints[0];
    const dir = normalize(sub(waypoints[1], spawn));
    const pos = this.nav.nearestWalkable({ x: spawn.x + dir.x * 2, z: spawn.z + dir.z * 2 }, 0.5);
    return this.spawnMinion(team, lane, type, pos, this.state.wave, 1, false);
  }

  /** Debug: force-kills a unit, bypassing protection and survival passives. */
  debugKill(unitId: number): void {
    if (this.state.phase === 'ended') return;
    const target = this.entityMap.get(unitId);
    if (!target || !target.alive) return;
    this.killUnit(target, null, {});
  }

  // =========================================================================
  // Snapshot
  // =========================================================================

  getSnapshot(): MatchSnapshot {
    const st = this.state;
    const heroSnapshots = st.heroes.map((h) => ({
      id: h.id,
      heroId: h.heroId,
      name: h.name,
      team: h.team as Team,
      role: h.role,
      isPlayer: h.isPlayer,
      level: h.level,
      hp: h.hp,
      maxHp: h.maxHp,
      mp: h.mp,
      maxMp: h.maxMp,
      shield: h.shield,
      xp: h.xp,
      xpToNext: h.xpToNext,
      gold: h.gold,
      items: h.items.slice(),
      skillLevels: [h.skillLevels[0], h.skillLevels[1], h.skillLevels[2], h.skillLevels[3]] as [number, number, number, number],
      skillCooldowns: [h.skillCooldowns[0], h.skillCooldowns[1], h.skillCooldowns[2], h.skillCooldowns[3]] as [number, number, number, number],
      skillPoints: h.skillPoints,
      kills: h.kills,
      deaths: h.deaths,
      assists: h.assists,
      cs: h.cs,
      damageDealt: h.damageDealt,
      damageTaken: h.damageTaken,
      healingDone: h.healingDone,
      respawnTimer: h.respawnTimer,
      alive: h.alive,
      pos: { x: h.pos.x, z: h.pos.z },
      facing: h.facing,
      recall: { active: h.recall.active, elapsed: h.recall.elapsed, duration: h.recall.duration },
      passiveStacks: h.passiveStacks,
      passiveCooldown: h.passiveCooldown,
      buffs: h.buffs.map((b) => ({ ...b, ...(b.stats ? { stats: { ...b.stats } } : {}) })),
      statuses: h.statuses.map((s) => ({ ...s, ...(s.data ? { data: { ...s.data } } : {}) })),
      attackCooldown: h.attackCooldown,
      attackSpeed: h.stats.attackSpeed,
      attackDamage: h.stats.attackDamage,
      abilityPower: h.stats.abilityPower,
      armor: h.stats.armor,
      magicResist: h.stats.magicResist,
      moveSpeed: h.stats.moveSpeed,
      attackRange: h.stats.attackRange,
      critChance: h.stats.critChance,
      cooldownReduction: h.stats.cooldownReduction,
      autoLevel: h.autoLevel,
      autoAttack: h.autoAttack,
      autoBuy: h.autoBuy,
      channel: h.channel ? { ...h.channel, aim: { ...h.channel.aim }, data: h.channel.data ? { ...h.channel.data } : undefined } : null,
      dash: h.dash ? { ...h.dash, from: { ...h.dash.from }, to: { ...h.dash.to }, hitIds: h.dash.hitIds.slice() } : null,
    }));

    const towerSnapshots = st.towers.map((t) => ({
      id: t.id,
      team: t.team as Team,
      lane: t.lane,
      tier: t.tier,
      hp: t.hp,
      maxHp: t.maxHp,
      alive: t.alive,
      protected: t.protected,
      pos: { x: t.pos.x, z: t.pos.z },
    }));

    const monsterSnapshots = st.monsters.map((m) => ({
      id: m.id,
      monsterType: m.monsterType,
      campId: m.campId,
      hp: m.hp,
      maxHp: m.maxHp,
      alive: m.alive,
      active: m.active,
      isBoss: m.isBoss,
      pos: { x: m.pos.x, z: m.pos.z },
      respawnTimer: m.alive ? 0 : m.respawnTimer,
    }));

    const minimap: MatchSnapshot['minimap'] = [];
    for (const h of st.heroes) {
      minimap.push({
        id: h.id,
        kind: 'hero',
        team: h.team,
        x: h.pos.x,
        z: h.pos.z,
        alive: h.alive,
        heroId: h.heroId,
        isPlayer: h.isPlayer,
      });
    }
    for (const m of st.minions) {
      if (!m.alive || m.removed) continue;
      minimap.push({ id: m.id, kind: 'minion', team: m.team, x: m.pos.x, z: m.pos.z, alive: true, lane: m.lane });
    }
    for (const t of st.towers) {
      minimap.push({ id: t.id, kind: 'tower', team: t.team, x: t.pos.x, z: t.pos.z, alive: t.alive, lane: t.lane, tier: t.tier });
    }
    for (const c of st.crystals) {
      minimap.push({ id: c.id, kind: 'crystal', team: c.team, x: c.pos.x, z: c.pos.z, alive: c.alive });
    }
    for (const m of st.monsters) {
      minimap.push({ id: m.id, kind: 'monster', team: 'neutral', x: m.pos.x, z: m.pos.z, alive: m.alive, monsterType: m.monsterType, isBoss: m.isBoss });
    }

    const bossOf = (type: MonsterType): { alive: boolean; respawnTimer: number; nextSpawnTime: number } => {
      const m = st.monsters.find((x) => x.monsterType === type);
      if (!m) return { alive: false, respawnTimer: 0, nextSpawnTime: 0 };
      return { alive: m.alive, respawnTimer: m.alive ? 0 : m.respawnTimer, nextSpawnTime: m.alive ? 0 : m.nextSpawnTime };
    };

    return {
      time: st.time,
      phase: st.phase,
      winner: st.winner,
      endReason: st.endReason,
      blueKills: st.blueKills,
      redKills: st.redKills,
      blueGold: st.blueGold,
      redGold: st.redGold,
      wave: st.wave,
      nextWaveTime: st.nextWaveTime,
      firstBlood: st.firstBlood,
      playerEntityId: st.playerEntityId,
      heroes: heroSnapshots,
      towers: towerSnapshots,
      monsters: monsterSnapshots,
      minimap,
      bosses: { tyrant: bossOf('tyrant'), overlord: bossOf('overlord') },
      teamBuffs: {
        blue: { tyrant: st.teamBuffs.blue.tyrant, overlord: st.teamBuffs.blue.overlord },
        red: { tyrant: st.teamBuffs.red.tyrant, overlord: st.teamBuffs.red.overlord },
      },
    };
  }
}
