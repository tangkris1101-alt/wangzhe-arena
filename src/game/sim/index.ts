/**
 * Deterministic 5v5 MOBA simulation — public entry point.
 *
 * Usage:
 *   const sim = new MatchSimulation({ playerHeroId, playerRole, playerArcana, difficulty, seed });
 *   // per frame: sim.step(dt); const events = sim.drainEvents();
 *   // renderer/UI read sim.state or sim.getSnapshot(); AI uses MatchSimulationApi.
 */
export { MatchSimulation, isEnemyFaction } from './match';
export type {
  AreaConfig,
  ChannelConfig,
  DamageOptions,
  DamageResult,
  DashConfig,
  HealOptions,
  ProjectileConfig,
  ProjectileHooks,
  RecastState,
  SkillCastContext,
  StatusInput,
} from './match';
export { NavGrid } from './nav';
export { executeSkill, tickChannel, endChannel } from './skills';
export {
  ITEM_PASSIVE,
  MAX_ITEMS,
  collectItemStats,
  firstEmptySlot,
  hasItem,
  itemCount,
  sellValue,
} from './items';
export type {
  ArcanaId,
  AreaEffect,
  Buff,
  ChannelState,
  Crystal,
  Difficulty,
  Hero,
  HeroId,
  ItemId,
  Lane,
  MatchConfig,
  MatchSimulationApi,
  MatchSnapshot,
  MatchState,
  Minion,
  Monster,
  MonsterType,
  Projectile,
  SimEvent,
  Stats,
  Team,
  Tower,
  Unit,
  Vec2,
} from './types';
