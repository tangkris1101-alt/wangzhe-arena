/**
 * Tiny animation runtime shared by all monsters and crystals.
 *
 * It implements the AnimatedModel contract (types.ts):
 *  - action state machine driven both by playAction() and by ModelUpdate.action
 *  - one-shot actions (attack / cast / hit / spawn) that automatically settle
 *    back to idle, a looping block (run / recall / stunned) and a held `dead`
 *    pose that stays at progress 1 until another action is requested
 *  - hit flash that stays compatible with pose-driven emissive pulses
 *  - full GPU resource disposal
 */
import * as THREE from 'three';
import { disposeObject3D } from '../materials';
import type { AnimatedModel, ModelAction, ModelUpdate } from '../types';
import type { Faction } from '../../../sim/types';
import { clamp01 } from './kit';

export interface PoseContext {
  /** Seconds since the model was created. */
  time: number;
  /** Clamped frame delta (seconds). */
  dt: number;
  /** Currently playing action. */
  action: ModelAction;
  /** Seconds spent in the current action. */
  actionTime: number;
  /** 0..1 progress of the current action (0 for idle/run, loops for hold-loop, 1 at dead end). */
  progress: number;
  /** Telegraph / charge hint 0..1 from ModelUpdate. */
  charge: number;
  /** Health fraction 0..1 (defaults to 1). */
  hpPct: number;
}

export type PoseFn = (ctx: PoseContext) => void;
export type TeamFn = (team: Faction) => void;

export interface RigOptions {
  group: THREE.Group;
  height: number;
  radius: number;
  pose: PoseFn;
  /** Standard materials that should flare when flash()/hit is triggered. */
  flashMaterials?: THREE.MeshStandardMaterial[];
  onTeam?: TeamFn;
  /** Optional per-action duration overrides (seconds). */
  durations?: Partial<Record<ModelAction, number>>;
  onDispose?: () => void;
}

interface FlashEntry {
  material: THREE.MeshStandardMaterial;
  baseEmissive: THREE.Color;
  savedIntensity: number;
}

const ONE_SHOT = new Set<ModelAction>(['attack', 'cast', 'hit', 'spawn']);
const LOOPING = new Set<ModelAction>(['run', 'recall', 'stunned']);

const BASE_DURATION: Record<string, number> = {
  attack: 0.78,
  cast: 0.72,
  hit: 0.36,
  dead: 1.15,
  spawn: 1.15,
  recall: 1.4,
  stunned: 0.8,
};

export class ModelRuntime implements AnimatedModel {
  readonly group: THREE.Group;
  readonly height: number;
  readonly radius: number;

  private readonly pose: PoseFn;
  private readonly onTeam?: TeamFn;
  private readonly onDispose?: () => void;
  private readonly durations: Partial<Record<ModelAction, number>>;
  private readonly flashEntries: FlashEntry[];
  private readonly flashColor = new THREE.Color('#ffffff');

  private action: ModelAction = 'idle';
  private actionElapsed = 0;
  private actionDuration = 0;
  private finished = false;
  private lastStateAction: ModelAction = 'idle';

  private time = 0;
  private flashTime = 0;
  private flashDuration = 0.18;
  private flashDirty = false;
  private disposed = false;

  constructor(options: RigOptions) {
    this.group = options.group;
    this.height = options.height;
    this.radius = options.radius;
    this.pose = options.pose;
    this.onTeam = options.onTeam;
    this.durations = options.durations ?? {};
    this.onDispose = options.onDispose;
    this.flashEntries = (options.flashMaterials ?? []).map((material) => ({
      material,
      baseEmissive: material.emissive.clone(),
      savedIntensity: material.emissiveIntensity,
    }));
  }

  update(dt: number, state: ModelUpdate): void {
    if (this.disposed) return;
    const step = Math.min(Math.max(dt || 0, 0), 0.1);
    this.time += step;

    // State-driven action changes (only on transitions, so a persistent
    // `state.action` never overrides an event-driven playAction call).
    const stateAction: ModelAction = state?.action ?? 'idle';
    if (stateAction !== this.lastStateAction) {
      this.lastStateAction = stateAction;
      if (stateAction !== this.action) {
        // A renderer that switches back to idle/run a beat early must not cut a
        // one-shot (attack/slam/hit/spawn) mid-swing: let it finish naturally.
        const letOneShotFinish =
          (stateAction === 'idle' || stateAction === 'run') &&
          ONE_SHOT.has(this.action) &&
          this.actionElapsed < this.actionDuration;
        if (!letOneShotFinish) this.begin(stateAction);
      }
    }

    this.actionElapsed += step;
    if (
      ONE_SHOT.has(this.action) &&
      this.actionDuration > 0 &&
      this.actionElapsed >= this.actionDuration
    ) {
      this.finished = true;
      this.begin('idle');
      this.actionElapsed = 0;
    }

    let progress = 0;
    if (this.action === 'dead') {
      progress = clamp01(this.actionElapsed / Math.max(0.001, this.actionDuration));
    } else if (LOOPING.has(this.action)) {
      const dur = Math.max(0.001, this.actionDuration);
      progress = (this.actionElapsed % dur) / dur;
    } else if (ONE_SHOT.has(this.action)) {
      progress = clamp01(this.actionElapsed / Math.max(0.001, this.actionDuration));
    }

    this.restoreFlash();

    this.pose({
      time: this.time,
      dt: step,
      action: this.action,
      actionTime: this.actionElapsed,
      progress,
      charge: clamp01(state?.charge ?? 0),
      hpPct: clamp01(state?.hpPct ?? 1),
    });

    if (this.flashTime > 0) {
      this.applyFlash();
      this.flashTime = Math.max(0, this.flashTime - step);
    }
  }

  playAction(action: ModelAction, duration?: number): void {
    if (this.disposed) return;
    if (action === this.action) {
      if (action === 'idle' || action === 'dead') return;
      if (LOOPING.has(action)) {
        if (duration !== undefined) this.actionDuration = Math.max(0.05, duration);
        return;
      }
      // Same one-shot: allow explicit re-trigger once it is nearly finished,
      // but ignore per-frame repeat calls during the first third.
      if (this.finished || this.actionElapsed > this.actionDuration * 0.38) {
        this.begin(action, duration);
      } else if (duration !== undefined) {
        this.actionDuration = Math.max(0.05, duration);
      }
      return;
    }
    this.begin(action, duration);
  }

  flash(color = '#ffffff', duration = 0.18): void {
    if (this.disposed) return;
    this.flashColor.set(color);
    this.flashDuration = Math.max(0.03, duration);
    this.flashTime = this.flashDuration;
  }

  setTeam(team: Faction): void {
    this.onTeam?.(team);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    disposeObject3D(this.group);
    this.onDispose?.();
    this.group.removeFromParent();
    this.group.clear();
  }

  /** Current action, mostly useful for debugging / previews. */
  get currentAction(): ModelAction {
    return this.action;
  }

  private begin(action: ModelAction, duration?: number): void {
    this.action = action;
    this.actionElapsed = 0;
    this.finished = false;
    if (ONE_SHOT.has(action) || action === 'dead') {
      this.actionDuration = Math.max(0.05, duration ?? this.durations[action] ?? BASE_DURATION[action] ?? 0.7);
    } else if (LOOPING.has(action)) {
      this.actionDuration = Math.max(0.05, duration ?? this.durations[action] ?? BASE_DURATION[action] ?? 0.8);
    } else {
      this.actionDuration = 0;
    }
  }

  private restoreFlash(): void {
    if (!this.flashDirty) return;
    for (const entry of this.flashEntries) {
      entry.material.emissive.copy(entry.baseEmissive);
      entry.material.emissiveIntensity = entry.savedIntensity;
    }
    this.flashDirty = false;
  }

  private applyFlash(): void {
    const k = Math.pow(clamp01(this.flashTime / Math.max(0.001, this.flashDuration)), 1.15);
    for (const entry of this.flashEntries) {
      entry.savedIntensity = entry.material.emissiveIntensity;
      entry.material.emissive.copy(entry.baseEmissive).lerp(this.flashColor, k * 0.9);
      entry.material.emissiveIntensity = entry.savedIntensity + k * 2.4;
    }
    this.flashDirty = true;
  }
}
