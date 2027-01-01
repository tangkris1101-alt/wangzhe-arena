/**
 * Shared contracts for the deterministic MOBA simulation, renderer, UI and AI.
 *
 * The simulation is intentionally framework-free: no DOM, no Three.js, no
 * wall-clock time. Every gameplay rule lives behind `MatchSimulation`, which
 * makes the match testable and lets the renderer/UI consume the same state.
 */

export type Team = 'blue' | 'red';
export type Faction = Team | 'neutral';
export type Role = 'top' | 'jungle' | 'mid' | 'adc' | 'support';
export type Lane = 'top' | 'mid' | 'bottom';
export type Difficulty = 'easy' | 'normal' | 'hard';
export type DamageType = 'physical' | 'magic' | 'true';
export type EntityKind = 'hero' | 'minion' | 'tower' | 'crystal' | 'monster';
export type MinionType = 'melee' | 'ranged' | 'siege';
export type MonsterType = 'blueBuff' | 'redBuff' | 'boar' | 'beetle' | 'tyrant' | 'overlord';
export type HeroId =
  | 'arthur'
  | 'houyi'
  | 'daji'
  | 'hanxin'
  | 'caiwenji'
  | 'lianpo'
  | 'libai'
  | 'diaochan'
  | 'wukong'
  | 'luban';
export type ItemId =
  | 'boots'
  | 'ironSword'
  | 'dagger'
  | 'ruby'
  | 'sapphire'
  | 'clothArmor'
  | 'cloak'
  | 'bloodweeper'
  | 'infinityEdge'
  | 'siegeBreaker'
  | 'echoStaff'
  | 'rabadon'
  | 'holyGrail'
  | 'voidStaff'
  | 'starbreaker'
  | 'glacial'
  | 'omen'
  | 'witchCloak'
  | 'warmog'
  | 'guardianAngel'
  | 'bladeOfExile'
  | 'lightningDagger'
  | 'sunChaser'
  | 'guardianGlory';
export type ArcanaId = 'conquest' | 'crit' | 'arcane' | 'guardian' | 'support';

export interface Vec2 {
  x: number;
  z: number;
}

export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** All numeric combat stats. Percent-like fields are fractions (0.15 = 15%). */
export interface Stats {
  maxHp: number;
  maxMp: number;
  hpRegen: number;
  mpRegen: number;
  attackDamage: number;
  abilityPower: number;
  armor: number;
  magicResist: number;
  /** Basic attacks per second. */
  attackSpeed: number;
  /** World units per second. */
  moveSpeed: number;
  /** World units. */
  attackRange: number;
  critChance: number;
  /** Multiplier, e.g. 1.5 = 150% damage. */
  critDamage: number;
  cooldownReduction: number;
  lifesteal: number;
  /** Percent armor penetration (0.3 = 30%). */
  armorPen: number;
  /** Percent magic penetration (0.3 = 30%). */
  magicPen: number;
  tenacity: number;
  /** Additive outgoing damage bonus (0.1 = +10%). */
  damageDealtPct: number;
  /** Additive incoming damage reduction (0.1 = -10%). */
  damageTakenPct: number;
  healPower: number;
  shieldPower: number;
  goldPerSec: number;
  xpBonus: number;
}

export type StatBlock = Partial<Stats>;

export type StatusKind =
  | 'stun'
  | 'charm'
  | 'slow'
  | 'root'
  | 'silence'
  | 'knockup'
  | 'shield'
  | 'speed'
  | 'attackSpeed'
  | 'damageBuff'
  | 'damageReduction'
  | 'healOverTime'
  | 'burn'
  | 'mark'
  | 'untargetable'
  | 'invulnerable'
  | 'armorShred'
  | 'magicShred'
  | 'critBuff'
  | 'lifestealBuff'
  | 'cooldownBuff'
  | 'taunt'
  | 'grounded'
  | 'reveal';

export interface StatusEffect {
  id: number;
  kind: StatusKind;
  sourceId: number | null;
  /** Total duration in seconds. */
  duration: number;
  remaining: number;
  /** Magnitude: slow fraction, shield amount, speed bonus, etc. */
  value: number;
  stacks: number;
  maxStacks?: number;
  tickInterval?: number;
  tickTimer?: number;
  tickDamage?: number;
  tickDamageType?: DamageType;
  tickSourceId?: number | null;
  /** Free-form payload for skill-specific statuses (e.g. mark owner). */
  data?: Record<string, number | string | boolean>;
}

export type BuffSource = 'redBuff' | 'blueBuff' | 'tyrant' | 'overlord' | 'item' | 'skill' | 'arcana';

export interface Buff {
  id: string;
  name: string;
  remaining: number;
  duration: number;
  source: BuffSource;
  stats?: StatBlock;
  description?: string;
}

export interface Unit {
  id: number;
  kind: EntityKind;
  team: Faction;
  name: string;
  pos: Vec2;
  prevPos: Vec2;
  /** Radians; 0 points along +X, PI/2 points along +Z. */
  facing: number;
  radius: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  shield: number;
  alive: boolean;
  level: number;
  stats: Stats;
  statuses: StatusEffect[];
  buffs: Buff[];
  attackCooldown: number;
  attackTargetId: number | null;
  lastDamagedBy: number | null;
  lastDamagedTime: number;
  lastAttackTime: number;
  /** Seconds remaining of a white hit flash; renderer only. */
  hitFlash: number;
  /** Set by sim when a unit is removed from play. */
  removed?: boolean;
}

export interface DashState {
  id: string;
  skillId: string;
  from: Vec2;
  to: Vec2;
  elapsed: number;
  duration: number;
  hitIds: number[];
  /** Whether the dash passes through terrain (most dashes do not). */
  ignoreCollision?: boolean;
}

export interface ChannelState {
  id: string;
  skillId: string;
  slot: number;
  elapsed: number;
  duration: number;
  tickTimer: number;
  tickInterval: number;
  aim: Vec2;
  targetId: number | null;
  data?: Record<string, number | string | boolean>;
}

export interface RecallState {
  active: boolean;
  elapsed: number;
  duration: number;
}

export interface Hero extends Unit {
  kind: 'hero';
  heroId: HeroId;
  role: Role;
  isPlayer: boolean;
  /** 0-4 within its team. */
  slot: number;
  xp: number;
  xpToNext: number;
  gold: number;
  totalGold: number;
  items: (ItemId | null)[];
  itemCooldowns: Record<string, number>;
  skillLevels: [number, number, number, number];
  skillCooldowns: [number, number, number, number];
  skillPoints: number;
  autoLevel: boolean;
  /** Idle auto-attack: strike enemies already inside attack range when no order is active. */
  autoAttack: boolean;
  /** Auto-buy: purchase the next recommended item once it is affordable. */
  autoBuy: boolean;
  passiveCooldown: number;
  passiveStacks: number;
  passiveTimer: number;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  damageDealt: number;
  damageTaken: number;
  healingDone: number;
  respawnTimer: number;
  recall: RecallState;
  recallCooldown: number;
  moveTarget: Vec2 | null;
  movePath: Vec2[] | null;
  moveDir: Vec2 | null;
  /** Set by commandAttack; sim walks into range and auto-attacks. */
  commandAttackTargetId: number | null;
  castLock: number;
  castSlot: number | null;
  castAim: Vec2 | null;
  dash: DashState | null;
  channel: ChannelState | null;
  /** hero entity id -> expiry timestamp for assist credit. */
  assisters: Record<number, number>;
  arcana: ArcanaId;
  /** Timestamp of the last time this hero was hit by an enemy hero. */
  lastHeroDamageTime: number;
  /** Timestamp of the last time this hero damaged an enemy hero. */
  lastHeroAttackTime: number;
  /** Number of consecutive basic attacks (for passives such as Luban). */
  attackCounter: number;
  /** Whether the next basic attack is empowered by a skill/passive. */
  empoweredAttack: string | null;
  /** Timestamp until which the hero is in the fountain heal zone. */
  inFountain: boolean;
  /** Total damage mitigated by shields, for post-game stats. */
  damageShielded: number;
}

export interface Minion extends Unit {
  kind: 'minion';
  minionType: MinionType;
  lane: Lane;
  wave: number;
  waypointIndex: number;
  goldValue: number;
  xpValue: number;
  towerDamageMultiplier: number;
  isSuper: boolean;
}

export interface Tower extends Unit {
  kind: 'tower';
  lane: Lane;
  /** 1 = outer, 2 = inner, 3 = high-ground. */
  tier: 1 | 2 | 3;
  order: number;
  range: number;
  attackInterval: number;
  attackDamage: number;
  targetId: number | null;
  /** Protected until the previous tower in this lane has fallen. */
  protected: boolean;
  aggroHeroId: number | null;
  aggroTimer: number;
  consecutiveHits: number;
  lastTargetId: number | null;
  destroyedAt: number | null;
}

export interface Crystal extends Unit {
  kind: 'crystal';
  protected: boolean;
  destroyedAt: number | null;
}

export interface Monster extends Unit {
  kind: 'monster';
  monsterType: MonsterType;
  campId: string;
  homePos: Vec2;
  leashRange: number;
  aggroTargetId: number | null;
  respawnTimer: number;
  respawnDuration: number;
  isBoss: boolean;
  active: boolean;
  nextSpawnTime: number;
  buffReward: 'red' | 'blue' | 'tyrant' | 'overlord' | null;
  goldValue: number;
  xpValue: number;
  attackRange: number;
  attackInterval: number;
  attackDamage: number;
  specialCooldown: number;
  enraged: boolean;
  hitIds: number[];
}

export type ProjectileShape =
  | 'arrow'
  | 'orb'
  | 'wave'
  | 'rocket'
  | 'heart'
  | 'note'
  | 'flame'
  | 'spear'
  | 'petal'
  | 'bomb'
  | 'bullet'
  | 'beam';

export interface Projectile {
  id: number;
  sourceId: number;
  team: Team;
  skillId: string;
  pos: Vec2;
  prevPos: Vec2;
  dir: Vec2;
  speed: number;
  range: number;
  traveled: number;
  radius: number;
  pierce: boolean;
  hitIds: number[];
  color: string;
  shape: ProjectileShape;
  size: number;
  homingTargetId: number | null;
  bounceRemaining: number;
  alive: boolean;
  data?: Record<string, number | string | boolean>;
}

export type AreaShape =
  | 'circle'
  | 'ring'
  | 'field'
  | 'meteor'
  | 'heal'
  | 'burn'
  | 'petal'
  | 'gold'
  | 'ice'
  | 'void'
  | 'storm'
  | 'airstrike';

export interface AreaEffect {
  id: number;
  sourceId: number | null;
  team: Team;
  skillId: string;
  pos: Vec2;
  radius: number;
  /** Seconds before the first tick/impact. */
  delay: number;
  elapsed: number;
  duration: number;
  tickInterval: number;
  tickTimer: number;
  color: string;
  shape: AreaShape;
  followSource: boolean;
  hitIds: number[];
  alive: boolean;
  data?: Record<string, number | string | boolean>;
}

export type SfxName =
  | 'click'
  | 'hover'
  | 'error'
  | 'attack'
  | 'hit'
  | 'skill'
  | 'arrow'
  | 'magic'
  | 'sword'
  | 'punch'
  | 'fire'
  | 'ice'
  | 'lightning'
  | 'explosion'
  | 'heal'
  | 'shield'
  | 'stun'
  | 'dash'
  | 'tower'
  | 'towerDestroy'
  | 'death'
  | 'levelUp'
  | 'buy'
  | 'coin'
  | 'recall'
  | 'respawn'
  | 'boss'
  | 'firstBlood'
  | 'ping'
  | 'victory'
  | 'defeat'
  | 'announce';

/** Tactical ping kinds emitted by `MatchSimulation.ping()` / `SimEvent('ping')`. */
export type PingKind = 'attack' | 'retreat' | 'help' | 'onMyWay';

/** Latest ping record kept by the simulation for HUD / AI reactions. */
export interface PingRecord {
  heroId: number;
  team: Team;
  pos: Vec2;
  kind: PingKind;
  time: number;
}

export type VfxShape =
  | 'slash'
  | 'spin'
  | 'leap'
  | 'field'
  | 'arrow'
  | 'sun'
  | 'phoenix'
  | 'orb'
  | 'heart'
  | 'foxfire'
  | 'storm'
  | 'dash'
  | 'spear'
  | 'dragon'
  | 'notes'
  | 'noteField'
  | 'heal'
  | 'quake'
  | 'lava'
  | 'meteor'
  | 'ink'
  | 'swordStorm'
  | 'petal'
  | 'flowerField'
  | 'moon'
  | 'shield'
  | 'staff'
  | 'cloud'
  | 'bomb'
  | 'rocket'
  | 'barrage'
  | 'airstrike'
  | 'buff';

export interface SimEventBase {
  /** Simulation time when the event was emitted. */
  time: number;
}

export type SimEvent =
  | (SimEventBase & {
      type: 'damage';
      targetId: number;
      sourceId: number | null;
      amount: number;
      rawAmount: number;
      absorbed: number;
      damageType: DamageType;
      crit: boolean;
      pos: Vec2;
      isSkill: boolean;
      skillId?: string;
    })
  | (SimEventBase & {
      type: 'heal';
      targetId: number;
      sourceId: number | null;
      amount: number;
      pos: Vec2;
    })
  | (SimEventBase & {
      /**
       * HP restored by continuous regeneration (fountain, natural regen, item
       * regen), aggregated per interval for the floating "+N" readout. Unlike
       * `heal` this is not a skill/passive heal: it never plays a heal sound or
       * counts towards `healingDone`.
       */
      type: 'regen';
      targetId: number;
      amount: number;
      pos: Vec2;
    })
  | (SimEventBase & {
      type: 'shield';
      targetId: number;
      sourceId: number | null;
      amount: number;
      pos: Vec2;
    })
  | (SimEventBase & {
      type: 'status';
      targetId: number;
      sourceId: number | null;
      kind: StatusKind;
      duration: number;
      pos: Vec2;
    })
  | (SimEventBase & {
      type: 'basicAttack';
      sourceId: number;
      targetId: number;
      from: Vec2;
      to: Vec2;
      team: Team;
      ranged: boolean;
      heroId?: HeroId;
      minionType?: MinionType;
      tower?: boolean;
    })
  | (SimEventBase & {
      type: 'skillCast';
      casterId: number;
      heroId: HeroId;
      slot: number;
      skillId: string;
      aim: Vec2;
      targetId: number | null;
      pos: Vec2;
      color: string;
      shape: VfxShape;
    })
  | (SimEventBase & {
      type: 'skillFail';
      casterId: number;
      slot: number;
      reason: 'cooldown' | 'mana' | 'dead' | 'stun' | 'silence' | 'stacks' | 'range' | 'invalid' | 'channel';
    })
  | (SimEventBase & {
      type: 'projectileSpawn';
      projectile: Projectile;
    })
  | (SimEventBase & {
      type: 'projectileHit';
      projectileId: number;
      targetId: number;
      pos: Vec2;
      color: string;
      shape: ProjectileShape;
    })
  | (SimEventBase & {
      type: 'aoe';
      pos: Vec2;
      radius: number;
      color: string;
      shape: AreaShape;
      sourceId: number | null;
      skillId: string;
    })
  | (SimEventBase & {
      type: 'dash';
      unitId: number;
      from: Vec2;
      to: Vec2;
      color: string;
      skillId: string;
    })
  | (SimEventBase & {
      type: 'death';
      unitId: number;
      kind: EntityKind;
      team: Faction;
      pos: Vec2;
      killerId: number | null;
      heroId?: HeroId;
      monsterType?: MonsterType;
    })
  | (SimEventBase & {
      type: 'respawn';
      unitId: number;
      pos: Vec2;
    })
  | (SimEventBase & {
      type: 'towerShot';
      towerId: number;
      targetId: number;
      from: Vec2;
      to: Vec2;
      team: Team;
    })
  | (SimEventBase & {
      type: 'towerDestroyed';
      towerId: number;
      team: Team;
      lane: Lane;
      tier: number;
      pos: Vec2;
    })
  | (SimEventBase & {
      type: 'crystalDestroyed';
      crystalId: number;
      team: Team;
      pos: Vec2;
    })
  | (SimEventBase & {
      type: 'kill';
      killerId: number | null;
      victimId: number;
      killerHeroId?: HeroId;
      victimHeroId: HeroId;
      killerName?: string;
      victimName: string;
      team: Team;
      pos: Vec2;
      firstBlood: boolean;
      streak: number;
      /** Number of kills in the current multi-kill chain (>= 2 when set). */
      multiKill?: number;
      /** Streak title awarded on this kill (threshold 3-8 only). */
      streakTitle?: string;
    })
  | (SimEventBase & {
      type: 'assist';
      heroId: number;
      victimId: number;
      gold: number;
    })
  | (SimEventBase & {
      type: 'levelUp';
      heroId: number;
      level: number;
      pos: Vec2;
    })
  | (SimEventBase & {
      type: 'itemBought';
      heroId: number;
      itemId: ItemId;
    })
  | (SimEventBase & {
      type: 'itemSold';
      heroId: number;
      itemId: ItemId;
    })
  | (SimEventBase & {
      type: 'gold';
      heroId: number;
      amount: number;
      reason: string;
      total: number;
    })
  | (SimEventBase & {
      type: 'xp';
      heroId: number;
      amount: number;
    })
  | (SimEventBase & {
      type: 'recallStart';
      heroId: number;
      pos: Vec2;
    })
  | (SimEventBase & {
      type: 'recallCancel';
      heroId: number;
      pos: Vec2;
    })
  | (SimEventBase & {
      type: 'recallComplete';
      heroId: number;
      pos: Vec2;
    })
  | (SimEventBase & {
      type: 'buff';
      heroId: number;
      buffId: string;
      name: string;
      duration: number;
      pos: Vec2;
    })
  | (SimEventBase & {
      type: 'announcement';
      text: string;
      subtext?: string;
      kind:
        | 'info'
        | 'kill'
        | 'objective'
        | 'victory'
        | 'defeat'
        | 'wave'
        | 'boss'
        | 'tower'
        | 'firstBlood'
        | 'multiKill'
        | 'streak';
      team?: Team;
    })
  | (SimEventBase & {
      type: 'matchEnd';
      winner: Team;
      reason: 'crystal' | 'surrender';
      duration: number;
    })
  | (SimEventBase & {
      type: 'sfx';
      name: SfxName;
      pos?: Vec2;
      volume?: number;
    })
  | (SimEventBase & {
      type: 'ping';
      heroId: number;
      pos: Vec2;
      kind: PingKind;
    })
  | (SimEventBase & {
      type: 'minionSpawn';
      wave: number;
    })
  | (SimEventBase & {
      type: 'monsterSpawn';
      monsterId: number;
      monsterType: MonsterType;
      pos: Vec2;
    })
  | (SimEventBase & {
      type: 'monsterKilled';
      monsterId: number;
      monsterType: MonsterType;
      killerId: number | null;
      team: Team;
      pos: Vec2;
    })
  | (SimEventBase & {
      type: 'surrender';
      team: Team;
    });

export interface HeroSnapshot {
  id: number;
  heroId: HeroId;
  name: string;
  team: Team;
  role: Role;
  isPlayer: boolean;
  level: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  shield: number;
  xp: number;
  xpToNext: number;
  gold: number;
  items: (ItemId | null)[];
  skillLevels: [number, number, number, number];
  skillCooldowns: [number, number, number, number];
  skillPoints: number;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  damageDealt: number;
  damageTaken: number;
  healingDone: number;
  respawnTimer: number;
  alive: boolean;
  pos: Vec2;
  facing: number;
  recall: RecallState;
  passiveStacks: number;
  passiveCooldown: number;
  buffs: Buff[];
  statuses: StatusEffect[];
  attackCooldown: number;
  attackSpeed: number;
  attackDamage: number;
  abilityPower: number;
  armor: number;
  magicResist: number;
  moveSpeed: number;
  attackRange: number;
  critChance: number;
  cooldownReduction: number;
  autoLevel: boolean;
  autoAttack: boolean;
  autoBuy: boolean;
  channel: ChannelState | null;
  dash: DashState | null;
}

export interface TowerSnapshot {
  id: number;
  team: Team;
  lane: Lane;
  tier: 1 | 2 | 3;
  hp: number;
  maxHp: number;
  alive: boolean;
  protected: boolean;
  pos: Vec2;
}

export interface MonsterSnapshot {
  id: number;
  monsterType: MonsterType;
  campId: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  active: boolean;
  isBoss: boolean;
  pos: Vec2;
  respawnTimer: number;
}

export interface MinimapUnit {
  id: number;
  kind: EntityKind;
  team: Faction;
  x: number;
  z: number;
  alive: boolean;
  heroId?: HeroId;
  monsterType?: MonsterType;
  lane?: Lane;
  tier?: number;
  isPlayer?: boolean;
  isBoss?: boolean;
}

export interface MatchSnapshot {
  time: number;
  phase: 'countdown' | 'playing' | 'ended';
  winner: Team | null;
  endReason: 'crystal' | 'surrender' | null;
  blueKills: number;
  redKills: number;
  blueGold: number;
  redGold: number;
  wave: number;
  nextWaveTime: number;
  firstBlood: boolean;
  playerEntityId: number;
  heroes: HeroSnapshot[];
  towers: TowerSnapshot[];
  monsters: MonsterSnapshot[];
  minimap: MinimapUnit[];
  bosses: {
    tyrant: { alive: boolean; respawnTimer: number; nextSpawnTime: number };
    overlord: { alive: boolean; respawnTimer: number; nextSpawnTime: number };
  };
  teamBuffs: {
    blue: { tyrant: number; overlord: number };
    red: { tyrant: number; overlord: number };
  };
}

/** Mutable live match state. Renderer/UI may read it; only the simulation writes it. */
export interface MatchState {
  time: number;
  phase: 'countdown' | 'playing' | 'ended';
  winner: Team | null;
  endReason: 'crystal' | 'surrender' | null;
  heroes: Hero[];
  minions: Minion[];
  towers: Tower[];
  crystals: Crystal[];
  monsters: Monster[];
  projectiles: Projectile[];
  areaEffects: AreaEffect[];
  blueKills: number;
  redKills: number;
  blueGold: number;
  redGold: number;
  wave: number;
  nextWaveTime: number;
  firstBlood: boolean;
  playerEntityId: number;
  teamBuffs: {
    blue: { tyrant: number; overlord: number };
    red: { tyrant: number; overlord: number };
  };
  /** Internal event queue drained by the host loop. */
  events: SimEvent[];
}

/**
 * Public simulation surface used by the AI, renderer, UI and tests.
 * `MatchSimulation` implements this interface.
 */
export interface MatchSimulationApi {
  state: MatchState;
  step(dt: number): void;
  drainEvents(): SimEvent[];
  getHero(id: number): Hero | undefined;
  getEntity(id: number): Unit | undefined;
  getPlayer(): Hero;
  getHeroes(team?: Team): Hero[];
  getEnemyHeroes(team: Team): Hero[];
  getAllyHeroes(team: Team): Hero[];
  getMinions(team?: Team): Minion[];
  getTowers(team?: Team): Tower[];
  getMonsters(): Monster[];
  getCrystal(team: Team): Crystal;
  commandMove(heroId: number, target: Vec2 | null): void;
  commandAttack(heroId: number, targetId: number | null): void;
  setMoveDirection(heroId: number, dir: Vec2 | null): void;
  stop(heroId: number): void;
  basicAttack(heroId: number, targetId?: number | null): boolean;
  castSkill(heroId: number, slot: number, aim: Vec2, targetId?: number | null): boolean;
  levelUpSkill(heroId: number, slot: number): boolean;
  buyItem(heroId: number, itemId: ItemId): boolean;
  sellItem(heroId: number, slot: number): boolean;
  startRecall(heroId: number): void;
  cancelRecall(heroId: number): void;
  setAutoLevel(heroId: number, auto: boolean): void;
  setAutoAttack(heroId: number, auto: boolean): void;
  setAutoBuy(heroId: number, auto: boolean): void;
  /** Latest tactical ping (optionally filtered by team). */
  getLastPing(team?: Team): PingRecord | null;
  surrender(team: Team): void;
  getSnapshot(): MatchSnapshot;
  debugWin(team: Team): void;
  debugDamage(unitId: number, amount: number): void;
  debugAdvance(seconds: number): void;
}

export interface LineupSlot {
  heroId: HeroId;
  role: Role;
  isPlayer: boolean;
  slot: number;
}

export interface MatchConfig {
  playerHeroId: HeroId;
  playerRole: Role;
  playerArcana: ArcanaId;
  difficulty: Difficulty;
  seed?: number;
  autoLevel?: boolean;
  /** Player idle auto-attack toggle (default true). Bots always auto-attack. */
  autoAttack?: boolean;
  /** Player auto-buy toggle (default false). */
  autoBuy?: boolean;
  allies?: LineupSlot[];
  enemies?: LineupSlot[];
}

export interface SkillScaling {
  /** Ratio of total attack damage. */
  ad?: number;
  /** Ratio of bonus attack damage. */
  bonusAd?: number;
  /** Ratio of ability power. */
  ap?: number;
  /** Ratio of caster max HP. */
  maxHp?: number;
  /** Ratio of target max HP. */
  targetMaxHp?: number;
  /** Ratio of target missing HP. */
  targetMissingHp?: number;
}

export interface SkillAiHint {
  role:
    | 'engage'
    | 'poke'
    | 'burst'
    | 'heal'
    | 'shield'
    | 'peel'
    | 'farm'
    | 'buff'
    | 'mobility'
    | 'finish';
  minRange?: number;
  maxRange?: number;
  minEnemies?: number;
  allyHpBelow?: number;
  enemyHpBelow?: number;
  useOnMinions?: boolean;
  holdForUlt?: boolean;
}

export interface SkillDef {
  id: string;
  name: string;
  key: 'Q' | 'E' | 'R' | 'F';
  glyph: string;
  color: string;
  description: string;
  tip: string;
  maxLevel: number;
  cooldown: number[];
  manaCost: number[];
  range: number;
  castTime: number;
  targeting: 'self' | 'direction' | 'point' | 'enemy' | 'ally' | 'global';
  damageType?: DamageType;
  baseDamage?: number[];
  scaling?: SkillScaling;
  hits?: number;
  tickInterval?: number;
  duration?: number;
  cc?: { kind: StatusKind; duration: number[] };
  heal?: { base: number[]; ap?: number; maxHp?: number };
  shield?: { base: number[]; ap?: number; ad?: number; maxHp?: number; duration: number };
  dash?: { distance: number; speed: number };
  vfx: {
    shape: VfxShape;
    color: string;
    radius?: number;
    projectileSpeed?: number;
    projectileRadius?: number;
    pierce?: boolean;
  };
  ai: SkillAiHint;
  requiresStacks?: number;
  stacksGranted?: number;
}

export interface PassiveDef {
  id: string;
  name: string;
  glyph: string;
  description: string;
  tip: string;
}

export interface HeroDef {
  id: HeroId;
  name: string;
  title: string;
  role: Role;
  roles: Role[];
  difficulty: 1 | 2 | 3 | 4 | 5;
  glyph: string;
  color: string;
  accent: string;
  lore: string;
  quote: string;
  attackType: 'melee' | 'ranged';
  stats: {
    base: Stats;
    growth: Stats;
  };
  skills: [SkillDef, SkillDef, SkillDef, SkillDef];
  passive: PassiveDef;
  recommendedItems: ItemId[];
  recommendedArcana: ArcanaId;
  tips: string[];
}

export interface ItemDef {
  id: ItemId;
  name: string;
  glyph: string;
  color: string;
  cost: number;
  stats: StatBlock;
  passive?: { id: string; name: string; description: string };
  description: string;
  tags: ('attack' | 'magic' | 'defense' | 'boots' | 'crit' | 'lifesteal' | 'penetration' | 'cooldown')[];
  tier: 1 | 2 | 3;
}

export interface ArcanaDef {
  id: ArcanaId;
  name: string;
  glyph: string;
  color: string;
  description: string;
  stats: StatBlock;
}

export interface MapObstacle {
  id: string;
  kind: 'tree' | 'rock' | 'ruin';
  pos: Vec2;
  radius: number;
  scale: number;
  variant: number;
  blocking: boolean;
}

export interface TowerDef {
  id: string;
  team: Team;
  lane: Lane;
  tier: 1 | 2 | 3;
  pos: Vec2;
  order: number;
}

export interface CampDef {
  id: string;
  type: MonsterType;
  team: Faction;
  pos: Vec2;
  respawn: number;
  firstSpawn: number;
  isBoss: boolean;
}

export interface LaneDef {
  id: Lane;
  name: string;
  short: string;
  color: string;
  path: Vec2[];
}

export interface BaseDef {
  team: Team;
  center: Vec2;
  radius: number;
  gates: number[];
  spawnPoints: Vec2[];
}
