import type * as THREE from 'three';
import type { Faction, HeroId, MinionType, MonsterType, Team } from '../../sim/types';

export type ModelAction = 'idle' | 'run' | 'attack' | 'cast' | 'hit' | 'dead' | 'recall' | 'spawn' | 'stunned';

export interface ModelUpdate {
  action: ModelAction;
  /** 0..1 locomotion blend, used by run/idle transitions. */
  speed?: number;
  /** World facing angle in radians. */
  facing?: number;
  /** Seconds since the action started, for one-shot timing. */
  actionTime?: number;
  /** 0..1 charge/telegraph progress. */
  charge?: number;
  /** 0..1 health fraction, for subtle damage-state changes. */
  hpPct?: number;
  /** Whether this model belongs to the player's team. */
  isPlayer?: boolean;
}

/**
 * Every animated model exposes the same tiny contract so the renderer can
 * drive heroes, minions, monsters, towers and crystals uniformly.
 */
export interface AnimatedModel {
  group: THREE.Group;
  /** Approximate visual height in world units (used for health bars). */
  height: number;
  /** Collision/selection radius hint. */
  radius: number;
  update(dt: number, state: ModelUpdate): void;
  playAction(action: ModelAction, duration?: number): void;
  /** Optional one-shot hit flash. */
  flash?(color?: string, duration?: number): void;
  /** Optional team tint update for neutral/team-swapped models. */
  setTeam?(team: Faction): void;
  dispose(): void;
}

export type HeroModelFactory = (heroId: HeroId, team: Team) => AnimatedModel;
export type MonsterModelFactory = (type: MonsterType, team?: Faction) => AnimatedModel;
export type TowerModelFactory = (team: Team, tier: 1 | 2 | 3) => AnimatedModel;
export type CrystalModelFactory = (team: Team) => AnimatedModel;
export type MinionModelFactory = (type: MinionType, team: Team, isSuper?: boolean) => AnimatedModel;
