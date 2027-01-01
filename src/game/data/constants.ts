import type { Difficulty, Lane, Role, Team } from '../sim/types';

export const GAME_TITLE = '王者峡谷 · 重燃';
export const GAME_SUBTITLE = 'HONOR ARENA: REFORGED';
export const GAME_VERSION = '1.3.1';

export const TEAM_LABEL: Record<Team, string> = {
  blue: '蓝方',
  red: '红方',
};

export const TEAM_COLORS: Record<Team, { primary: string; secondary: string; glow: string; dark: string }> = {
  blue: { primary: '#3b8cff', secondary: '#7fe7ff', glow: '#61d8ff', dark: '#0c2a4a' },
  red: { primary: '#ff5d5d', secondary: '#ffb36b', glow: '#ff7a59', dark: '#4a1414' },
};

export const ROLE_INFO: Record<Role, { name: string; short: string; lane: Lane; glyph: string; description: string; color: string }> = {
  top: {
    name: '对抗路',
    short: '上单',
    lane: 'top',
    glyph: '战',
    description: '单人对抗，牵制敌方后排，争夺边线资源。',
    color: '#e8a15c',
  },
  jungle: {
    name: '打野',
    short: '打野',
    lane: 'mid',
    glyph: '野',
    description: '清理野区、掌控 Buff 与 Boss，游走支援三路。',
    color: '#7bd88f',
  },
  mid: {
    name: '中路',
    short: '中单',
    lane: 'mid',
    glyph: '法',
    description: '镇守中央河道，快速支援边路与团战。',
    color: '#b18cff',
  },
  adc: {
    name: '发育路',
    short: '射手',
    lane: 'bottom',
    glyph: '射',
    description: '稳定发育，持续输出，推塔与收割的核心。',
    color: '#ffcf6b',
  },
  support: {
    name: '游走',
    short: '辅助',
    lane: 'bottom',
    glyph: '辅',
    description: '保护队友、提供控制与视野，串联团队节奏。',
    color: '#6fe6ff',
  },
};

export const ROLE_ORDER: Role[] = ['top', 'jungle', 'mid', 'adc', 'support'];

export const DIFFICULTY_INFO: Record<
  Difficulty,
  { name: string; short: string; description: string; reaction: number; skillAccuracy: number; aggression: number; lastHit: number }
> = {
  easy: {
    name: '简单',
    short: '轻松体验',
    description: '人机反应较慢、技能命中率较低，适合熟悉操作与英雄。',
    reaction: 0.55,
    skillAccuracy: 0.55,
    aggression: 0.7,
    lastHit: 0.55,
  },
  normal: {
    name: '普通',
    short: '标准对局',
    description: '人机会正常对线、游走、控龙与团战，推荐首次正式对局。',
    reaction: 0.3,
    skillAccuracy: 0.78,
    aggression: 0.9,
    lastHit: 0.8,
  },
  hard: {
    name: '困难',
    short: '巅峰挑战',
    description: '人机反应迅速、集火明确，会主动控龙、越塔与抱团推进。',
    reaction: 0.14,
    skillAccuracy: 0.94,
    aggression: 1.1,
    lastHit: 0.95,
  },
};

export const MATCH = {
  /** Seconds before the first minion wave. */
  firstWaveTime: 10,
  waveInterval: 30,
  /** Every Nth wave includes a siege minion. */
  siegeEvery: 3,
  /** Seconds before the first jungle camps spawn. */
  firstCampTime: 20,
  /** Seconds before the two river bosses spawn. */
  firstBossTime: 60,
  /** Starting gold for every hero. */
  startingGold: 500,
  /** Passive gold income per second. */
  passiveGoldPerSec: 2.5,
  /** Base healing per second as a fraction of max HP/MP. */
  fountainHealPct: 0.07,
  /** Radius around the base crystal where fountain healing applies. */
  fountainRadius: 10,
  /**
   * Continuous HP regeneration (fountain / natural / item) is accumulated per
   * hero and flushed as one `regen` event per interval so the HUD can show a
   * readable "+N" float instead of a per-tick stream.
   */
  regenFloatInterval: 1,
  /** Recall channel duration. */
  recallDuration: 4,
  /** Recall cooldown after completing or cancelling. */
  recallCooldown: 8,
  /** Max hero level. */
  maxLevel: 15,
  /** XP required to go from level N to N+1. */
  xpForLevel: (level: number) => 180 + (level - 1) * 90,
  /** Respawn time in seconds for a hero of the given level. */
  respawnTime: (level: number) => 7 + level * 1.9,
  /** Gold for killing a hero. */
  heroKillGold: (victimLevel: number) => 180 + victimLevel * 22,
  /** XP for killing a hero. */
  heroKillXp: (victimLevel: number) => 110 + victimLevel * 28,
  /** Assist gold share (split among assisters). */
  assistGoldShare: 0.5,
  /** Assist XP share. */
  assistXpShare: 0.5,
  /** Nearby allied heroes share this fraction of minion gold. */
  minionGoldShare: 0.35,
  /** Nearby allied heroes share this fraction of minion XP. */
  minionXpShare: 0.65,
  /** Radius for sharing minion rewards. */
  shareRadius: 11,
  /** Radius for assist credit. */
  assistRadius: 18,
  /** Seconds after which assist credit expires. */
  assistWindow: 10,
  /** Tower gold to the killer and to each teammate. */
  towerKillGold: 260,
  towerTeamGold: 80,
  towerKillXp: 140,
  /** Boss rewards. */
  bossKillGold: 320,
  bossTeamGold: 120,
  bossKillXp: 220,
  /** Buff durations. */
  redBuffDuration: 70,
  blueBuffDuration: 70,
  tyrantBuffDuration: 70,
  overlordBuffDuration: 70,
  /** Max attack speed. */
  maxAttackSpeed: 2.5,
  /** Max cooldown reduction. */
  maxCooldownReduction: 0.4,
  /** Max tenacity. */
  maxTenacity: 0.8,
  /** Armor/MR constant in the mitigation formula: armor / (armor + K). */
  armorConstant: 600,
  /** Maximum match length before sudden death (both crystals exposed). */
  suddenDeathTime: 20 * 60,
  /** Gold/XP values for minions. */
  minionGold: { melee: 42, ranged: 32, siege: 65, super: 80 } as Record<string, number>,
  minionXp: { melee: 58, ranged: 46, siege: 92, super: 110 } as Record<string, number>,
  /** Jungle camp rewards. */
  campGold: { blueBuff: 90, redBuff: 90, boar: 55, beetle: 55, tyrant: 320, overlord: 320 } as Record<string, number>,
  campXp: { blueBuff: 110, redBuff: 110, boar: 70, beetle: 70, tyrant: 220, overlord: 220 } as Record<string, number>,
  /** Respawn timers for camps. */
  campRespawn: { blueBuff: 90, redBuff: 90, boar: 65, beetle: 65, tyrant: 120, overlord: 120 } as Record<string, number>,
  /** Tower stats by tier. */
  tower: {
    1: { hp: 3000, armor: 110, mr: 110, attack: 150, range: 9.6, interval: 0.95 },
    2: { hp: 3600, armor: 150, mr: 150, attack: 185, range: 9.8, interval: 0.9 },
    3: { hp: 4200, armor: 190, mr: 190, attack: 220, range: 10.0, interval: 0.85 },
  } as Record<number, { hp: number; armor: number; mr: number; attack: number; range: number; interval: number }>,
  crystal: { hp: 6500, armor: 220, mr: 220, attack: 0, range: 0, interval: 1 },
  /** Tower damage ramp per consecutive hit on the same hero. */
  towerRamp: 0.3,
  towerRampMax: 3,
  /** Tower aggro duration after an enemy hero attacks an allied hero. */
  towerAggroDuration: 3,
  /** Minion stats. */
  minion: {
    melee: { hp: 720, ad: 46, armor: 35, mr: 20, as: 0.8, range: 2.0, ms: 4.2, radius: 0.62, towerMult: 1.6 },
    ranged: { hp: 520, ad: 58, armor: 20, mr: 20, as: 0.85, range: 5.8, ms: 4.2, radius: 0.55, towerMult: 1.4 },
    siege: { hp: 1350, ad: 82, armor: 50, mr: 30, as: 0.55, range: 7.2, ms: 3.9, radius: 0.9, towerMult: 2.2 },
    super: { hp: 2400, ad: 110, armor: 70, mr: 50, as: 0.7, range: 2.6, ms: 4.4, radius: 1.05, towerMult: 2.8 },
  } as Record<string, { hp: number; ad: number; armor: number; mr: number; as: number; range: number; ms: number; radius: number; towerMult: number }>,
  /** Monster stats. */
  monster: {
    blueBuff: { hp: 2600, ad: 95, armor: 70, mr: 70, as: 0.7, range: 2.4, ms: 4.0, radius: 1.25, gold: 90, xp: 110 },
    redBuff: { hp: 2600, ad: 105, armor: 70, mr: 70, as: 0.7, range: 2.4, ms: 4.0, radius: 1.25, gold: 90, xp: 110 },
    boar: { hp: 1500, ad: 70, armor: 45, mr: 35, as: 0.75, range: 2.2, ms: 4.2, radius: 1.0, gold: 55, xp: 70 },
    beetle: { hp: 1400, ad: 62, armor: 55, mr: 35, as: 0.8, range: 2.2, ms: 4.2, radius: 0.95, gold: 55, xp: 70 },
    tyrant: { hp: 9000, ad: 180, armor: 120, mr: 120, as: 0.65, range: 3.4, ms: 4.0, radius: 2.2, gold: 320, xp: 220 },
    overlord: { hp: 10000, ad: 195, armor: 130, mr: 130, as: 0.62, range: 3.6, ms: 4.0, radius: 2.4, gold: 320, xp: 220 },
  } as Record<string, { hp: number; ad: number; armor: number; mr: number; as: number; range: number; ms: number; radius: number; gold: number; xp: number }>,
  /** Boss special attack interval and radius. */
  bossSlamInterval: 7,
  bossSlamRadius: 5.5,
  bossSlamMultiplier: 1.35,
  /** Overlord spawns super minions in each lane. */
  overlordSuperWaves: 2,
  /** Sudden death: after this time, crystals lose protection. */
  suddenDeathEnabled: true,
  /** Max active minions per team to protect performance. */
  maxMinionsPerTeam: 45,
  /** Max projectiles / area effects. */
  maxProjectiles: 160,
  maxAreaEffects: 80,
} as const;

export const QUALITY_PRESETS = {
  low: { label: '流畅', pixelRatio: 0.65, shadows: false, bloom: false, particles: 0.32, grass: 0.25, antialias: false },
  medium: { label: '均衡', pixelRatio: 1.25, shadows: true, bloom: true, particles: 0.75, grass: 0.65, antialias: true },
  high: { label: '极致', pixelRatio: 2, shadows: true, bloom: true, particles: 1, grass: 1, antialias: true },
} as const;

export type QualityLevel = keyof typeof QUALITY_PRESETS;

export const STORAGE_KEYS = {
  settings: 'wangzhe-arena:settings:v1',
  tutorialSeen: 'wangzhe-arena:tutorial:v1',
  bestRecord: 'wangzhe-arena:record:v1',
} as const;

export const DEFAULT_SETTINGS = {
  masterVolume: 0.8,
  musicVolume: 0.45,
  sfxVolume: 0.8,
  quality: 'high' as QualityLevel,
  cameraShake: true,
  autoLevel: true,
  autoAttack: true,
  autoBuy: false,
  showDamageNumbers: true,
  showFps: false,
  difficulty: 'normal' as Difficulty,
};

export type GameSettings = typeof DEFAULT_SETTINGS;

/**
 * Positive gold events that deserve a floating "+N 金币" combat text for the
 * player. Passive income, purchases and debug grants stay silent.
 */
export const FLOATING_GOLD_REASONS: readonly string[] = [
  'minion',
  'minionShare',
  'monster',
  'kill',
  'assist',
  'tower',
  'towerTeam',
  'bossTeam',
  'sell',
];
