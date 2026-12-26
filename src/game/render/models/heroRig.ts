/**
 * heroRig.ts — rig blueprint cache, instancing and procedural animation for the
 * 10 playable heroes.
 *
 * Facing convention (must match the renderer):
 *   - The model faces +Z, feet at the origin, +Y up, hero's left = +X.
 *   - `group.rotation.y` is owned by the renderer. With the simulation's facing
 *     angle (0 → +X, PI/2 → +Z) the renderer should set
 *     `group.rotation.y = Math.PI / 2 - facing`.
 *   - `root` is an internal child node; it never touches the group transform.
 *
 * Architecture:
 *   - Hero art is authored once per (heroId, team) into a cached `AssembledHero`
 *     blueprint (merged, vertex-coloured geometry per rig node & surface).
 *     All model instances of the same hero/team share that geometry through a
 *     reference count; the last `dispose()` frees it.
 *   - Materials are created per instance (6 shared-in-instance MeshStandard
 *     materials) so `flash()` can tint one hero without affecting another.
 *   - Animation is 100% procedural: each frame evaluates a target pose (joint
 *     rotations/offsets/scale) and cross-fades from the previous pose. No
 *     geometry/material/object is allocated per frame.
 */
import * as THREE from 'three';
import type { AnimatedModel, ModelAction, ModelUpdate } from './types';
import type { HeroId, Team } from '../../sim/types';
import {
  assembleHero,
  createHeroMaterials,
  disposeHeroMaterials,
  HeroAssembler,
  type HeroMaterialSet,
  type HeroPalette,
} from './heroParts';

/* ------------------------------------------------------------------ */
/* Public types                                                        */
/* ------------------------------------------------------------------ */

export type WeaponStyle = 'sword' | 'heavy' | 'bow' | 'fan' | 'spear' | 'harp' | 'dance' | 'staff' | 'cannon';

export type CastStyle =
  | 'guard'
  | 'phoenix'
  | 'foxfire'
  | 'dragon'
  | 'melody'
  | 'quake'
  | 'swordDance'
  | 'moonDance'
  | 'heaven'
  | 'overdrive';

export interface RunTuning {
  /** Stride cycles per second in radians. */
  freq: number;
  /** Thigh swing amplitude in radians. */
  stride: number;
  /** Vertical bounce amplitude in world units. */
  bounce: number;
  /** Forward torso lean in radians. */
  lean: number;
  /** Arm swing amplitude in radians. */
  armSwing: number;
}

export interface HeroRigSpec {
  id: HeroId;
  team: Team;
  weapon: WeaponStyle;
  castStyle: CastStyle;
  height: number;
  radius: number;
  /** Override for the hero-coloured emissive glow (defaults to HEROES[id].accent). */
  glow?: string;
  run?: Partial<RunTuning>;
  craft: (b: HeroAssembler) => void;
}

/** Extra handle exposed by createHeroModel beyond the AnimatedModel contract. */
export interface HeroModel extends AnimatedModel {
  readonly heroId: HeroId;
  readonly team: Team;
  /** Triangle count of the merged hero geometry (shared across same hero/team instances). */
  readonly triangles: number;
  /** Access a rig node (e.g. handR, weapon, head, offhand) — useful for attaching VFX. */
  getNode(name: string): THREE.Object3D | null;
  /** World-space position of a rig node (calls updateMatrixWorld, so use sparingly). */
  getAnchor(name: string, target?: THREE.Vector3): THREE.Vector3 | null;
}

/* ------------------------------------------------------------------ */
/* Blueprint cache                                                     */
/* ------------------------------------------------------------------ */

interface BlueprintEntry {
  key: string;
  assembled: ReturnType<typeof assembleHero>;
  palette: HeroPalette;
  spec: HeroRigSpec;
  refs: number;
}

const blueprintCache = new Map<string, BlueprintEntry>();

/** Test/diagnostics helper: number of live cached blueprints. */
export function getHeroBlueprintCacheSize(): number {
  return blueprintCache.size;
}

/** Dispose every cached hero blueprint (only for tests / hard teardown). */
export function clearHeroBlueprintCache(): void {
  for (const entry of blueprintCache.values()) {
    for (const node of entry.assembled.nodes) {
      for (const bucket of node.buckets) bucket.geometry.dispose();
    }
  }
  blueprintCache.clear();
}

/* ------------------------------------------------------------------ */
/* Math helpers                                                        */
/* ------------------------------------------------------------------ */

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

function smooth(x: number): number {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
}

/** Trapezoid envelope: 0 → 1 between a..b, held until c, back to 0 by d. */
function pulse(u: number, a: number, b: number, c: number, d: number): number {
  if (u <= a || u >= d) return 0;
  if (u < b) return smooth((u - a) / Math.max(1e-5, b - a));
  if (u <= c) return 1;
  return 1 - smooth((u - c) / Math.max(1e-5, d - c));
}

/* ------------------------------------------------------------------ */
/* Pose buffer                                                         */
/* ------------------------------------------------------------------ */

/**
 * Sparse-by-name pose storage. Values are ADDITIVE deltas on top of the rig's
 * rest pose: `rot` = Euler XYZ (rad), `pos` = local offset, `scl` = uniform
 * scale delta (final scale = 1 + scl).
 */
class PoseBuffer {
  readonly rot: Float32Array;
  readonly pos: Float32Array;
  readonly scl: Float32Array;
  private readonly index: Map<string, number>;

  constructor(count: number, index: Map<string, number>) {
    this.index = index;
    this.rot = new Float32Array(count * 3);
    this.pos = new Float32Array(count * 3);
    this.scl = new Float32Array(count);
  }

  clear(): void {
    this.rot.fill(0);
    this.pos.fill(0);
    this.scl.fill(0);
  }

  copyFrom(o: PoseBuffer): void {
    this.rot.set(o.rot);
    this.pos.set(o.pos);
    this.scl.set(o.scl);
  }

  lerp(a: PoseBuffer, b: PoseBuffer, k: number): void {
    const ra = a.rot;
    const rb = b.rot;
    const ro = this.rot;
    for (let i = 0; i < ro.length; i++) ro[i] = ra[i] + (rb[i] - ra[i]) * k;
    const pa = a.pos;
    const pb = b.pos;
    const po = this.pos;
    for (let i = 0; i < po.length; i++) po[i] = pa[i] + (pb[i] - pa[i]) * k;
    const sa = a.scl;
    const sb = b.scl;
    const so = this.scl;
    for (let i = 0; i < so.length; i++) so[i] = sa[i] + (sb[i] - sa[i]) * k;
  }

  addRot(name: string, x: number, y: number, z: number): void {
    const i = this.index.get(name);
    if (i === undefined) return;
    this.rot[i * 3] += x;
    this.rot[i * 3 + 1] += y;
    this.rot[i * 3 + 2] += z;
  }

  addPos(name: string, x: number, y: number, z: number): void {
    const i = this.index.get(name);
    if (i === undefined) return;
    this.pos[i * 3] += x;
    this.pos[i * 3 + 1] += y;
    this.pos[i * 3 + 2] += z;
  }

  addScl(name: string, v: number): void {
    const i = this.index.get(name);
    if (i === undefined) return;
    this.scl[i] += v;
  }
}

/* ------------------------------------------------------------------ */
/* Pose vocabulary helpers                                             */
/* ------------------------------------------------------------------ */

/** Swing a leg: forward = thigh toward +Z, bend = knee flex, foot = toe pitch (+ = toe down). */
function poseLeg(p: PoseBuffer, side: 'L' | 'R', forward: number, bend: number, foot = 0): void {
  p.addRot(side === 'L' ? 'thighL' : 'thighR', -forward, 0, 0);
  p.addRot(side === 'L' ? 'shinL' : 'shinR', bend, 0, 0);
  p.addRot(side === 'L' ? 'footL' : 'footR', foot, 0, 0);
}

/* ------------------------------------------------------------------ */
/* Secondary motion (cloth, hair, ribbons, tails, ornaments)           */
/* ------------------------------------------------------------------ */

interface ExtraParams {
  run: number;
  air: number;
  energy: number;
}

function addExtras(p: PoseBuffer, t: number, e: ExtraParams): void {
  const run = e.run;
  const air = e.air;
  const energy = e.energy;
  const amp = 0.45 + run * 0.55 + energy * 0.35;

  // Capes (two or three chained segments) — swing back with speed / magic, ripple over time.
  p.addRot(
    'cape1',
    0.07 + run * 0.42 + energy * 0.26 + air * 0.55 + Math.sin(t * 2.1) * 0.04 + Math.sin(t * 5.2 + 0.5) * 0.05 * run,
    Math.sin(t * 1.8 + 0.2) * 0.045 * (0.4 + run),
    Math.sin(t * 1.55 + 0.4) * (0.025 + 0.07 * run + 0.07 * energy),
  );
  p.addRot(
    'cape2',
    0.05 + run * 0.34 + energy * 0.22 + air * 0.42 + Math.sin(t * 2.4 - 0.7) * (0.055 + 0.045 * run) + Math.sin(t * 5.9 + 0.4) * 0.07 * run,
    Math.sin(t * 2.0 - 0.5) * 0.055 * (0.5 + run),
    Math.sin(t * 1.85 - 0.8) * (0.035 + 0.08 * run + 0.07 * energy),
  );
  p.addRot(
    'cape3',
    0.03 + run * 0.28 + energy * 0.18 + air * 0.35 + Math.sin(t * 2.7 - 1.4) * (0.07 + 0.05 * run) + Math.sin(t * 6.4 - 0.4) * 0.08 * run,
    Math.sin(t * 2.2 - 1.1) * 0.06 * (0.5 + run),
    Math.sin(t * 2.15 - 1.6) * (0.045 + 0.09 * run + 0.07 * energy),
  );

  // Hair: back sheet + two-segment ponytail + loose side strands.
  p.addRot(
    'hairBack',
    0.04 + run * 0.32 + energy * 0.22 + air * 0.4 + Math.sin(t * 2.3 - 0.4) * 0.035,
    Math.sin(t * 1.75 + 0.5) * 0.045 * (0.5 + run),
    Math.sin(t * 2.05 + 0.6) * (0.03 + 0.07 * run + 0.05 * energy),
  );
  p.addRot(
    'ponytail1',
    0.05 + run * 0.42 + energy * 0.24 + air * 0.5 + Math.sin(t * 2.5 - 0.2) * 0.05,
    Math.sin(t * 1.9 + 0.8) * 0.08 * (0.45 + run + energy * 0.4),
    Math.sin(t * 2.2 + 0.3) * (0.05 + 0.09 * run + 0.08 * energy),
  );
  p.addRot(
    'ponytail2',
    0.02 + run * 0.3 + energy * 0.2 + air * 0.35 + Math.sin(t * 2.8 - 0.9) * 0.09,
    Math.sin(t * 2.2 + 0.2) * 0.1 * (0.4 + run + energy * 0.5),
    Math.sin(t * 2.6 - 0.3) * (0.07 + 0.11 * run + 0.1 * energy),
  );
  p.addRot(
    'ponytail3',
    0.01 + run * 0.22 + energy * 0.16 + air * 0.3 + Math.sin(t * 3.1 - 1.6) * 0.12,
    Math.sin(t * 2.5 - 0.4) * 0.12 * (0.4 + run + energy * 0.6),
    Math.sin(t * 2.9 - 1.0) * (0.08 + 0.12 * run + 0.12 * energy),
  );

  // Celestial ribbons / sashes (two chained segments per side).
  const rflow = 0.14 + run * 0.3 + energy * 0.4 + air * 0.3;
  p.addRot(
    'ribbonL',
    Math.sin(t * 2.5) * 0.09 * (0.4 + amp),
    Math.sin(t * 2.0 + 0.4) * 0.1,
    rflow * 0.85 + Math.sin(t * 2.7 + 0.5) * 0.14 * (0.4 + amp),
  );
  p.addRot(
    'ribbonR',
    Math.sin(t * 2.5 + 1.2) * 0.09 * (0.4 + amp),
    Math.sin(t * 2.0 + 1.7) * 0.1,
    -rflow * 0.85 - Math.sin(t * 2.7 + 1.4) * 0.14 * (0.4 + amp),
  );
  p.addRot(
    'ribbonL2',
    Math.sin(t * 2.8 - 0.7) * 0.12 * (0.4 + amp),
    Math.sin(t * 2.3 - 0.2) * 0.13,
    0.08 + Math.sin(t * 3.0 + 0.2) * 0.3 * (0.5 + amp),
  );
  p.addRot(
    'ribbonR2',
    Math.sin(t * 2.8 + 0.5) * 0.12 * (0.4 + amp),
    Math.sin(t * 2.3 + 1.2) * 0.13,
    -0.08 - Math.sin(t * 3.0 + 1.1) * 0.3 * (0.5 + amp),
  );

  // Skirt / robe panels.
  const flare = 0.035 + run * 0.16 + energy * 0.14 + air * 0.28;
  p.addRot('skirtF', -flare - Math.abs(Math.sin(t * 5.4)) * 0.05 * run, Math.sin(t * 2.4) * 0.04 * (0.4 + amp), 0);
  p.addRot('skirtB', flare + run * 0.12 + Math.sin(t * 2.2 + 0.7) * 0.06 * (0.4 + amp), Math.sin(t * 2.1 + 1.1) * 0.05 * (0.4 + amp), 0);
  p.addRot('skirtL', 0, 0, flare + run * 0.08 + Math.sin(t * 2.35 + 0.3) * 0.06 * (0.4 + amp));
  p.addRot('skirtR', 0, 0, -flare - run * 0.08 - Math.sin(t * 2.35 + 1.1) * 0.06 * (0.4 + amp));

  // Beast tails.
  for (let i = 1; i <= 6; i++) {
    const ph = i * 0.62;
    p.addRot(
      `tail${i}`,
      Math.sin(t * 2.05 + ph) * 0.06 + 0.05 * energy,
      Math.sin(t * 2.45 + ph) * (0.14 + run * 0.1 + energy * 0.16),
      Math.sin(t * 2.75 + ph) * 0.05,
    );
  }

  // Wings, feathers, orbits, halo, cloud.
  const flap = Math.sin(t * 2.3) * 0.06 + energy * 0.16 + run * 0.08;
  p.addRot('wingL', 0, 0, flap);
  p.addRot('wingR', 0, 0, -flap);
  p.addRot('plumeL', Math.sin(t * 2.35) * 0.07 + run * 0.16 + energy * 0.16, Math.sin(t * 1.9 + 0.3) * 0.09, Math.sin(t * 2.7 + 0.6) * 0.06);
  p.addRot('plumeR', Math.sin(t * 2.35 + 0.9) * 0.07 + run * 0.16 + energy * 0.16, Math.sin(t * 1.9 + 1.3) * 0.09, Math.sin(t * 2.7 + 1.7) * 0.06);
  const orbitSpeed = 1.45 + energy * 2.4 + run * 0.5;
  p.addRot('orbitA', Math.sin(t * 1.3) * 0.07, t * orbitSpeed, 0);
  p.addRot('orbitB', Math.sin(t * 1.3 + 1.2) * 0.07, -t * orbitSpeed * 0.86 + 2.1, 0);
  p.addRot('orbitC', Math.sin(t * 1.3 + 2.4) * 0.07, t * orbitSpeed * 1.12 + 4.2, 0);
  p.addRot('orbitD', Math.sin(t * 1.3 + 3.6) * 0.07, -t * orbitSpeed * 0.94 + 0.7, 0);
  p.addScl('orbitA', Math.sin(t * 3.1) * 0.05 + energy * 0.22);
  p.addScl('orbitB', Math.sin(t * 3.1 + 1.5) * 0.05 + energy * 0.22);
  p.addScl('orbitC', Math.sin(t * 3.1 + 3.0) * 0.05 + energy * 0.22);
  p.addScl('orbitD', Math.sin(t * 3.1 + 4.2) * 0.05 + energy * 0.22);
  p.addRot('halo', 0, 0, t * 0.5 + energy * 0.8);
  p.addScl('halo', Math.sin(t * 2.1) * 0.025 + energy * 0.1);
  p.addRot('cloud', 0, t * 0.22, 0);
  p.addScl('cloud', Math.sin(t * 2.4) * 0.035 + energy * 0.06);
}

/* ------------------------------------------------------------------ */
/* Locomotion: idle ↔ run blended continuously                         */
/* ------------------------------------------------------------------ */

function evalLocomotion(p: PoseBuffer, spec: HeroRigSpec, t: number, rw: number): void {
  const tuning = spec.run ?? {};
  const freq = tuning.freq ?? 7.2;
  const stride = tuning.stride ?? 0.68;
  const bounce = tuning.bounce ?? 0.045;
  const lean = tuning.lean ?? 0.14;
  const armSwing = tuning.armSwing ?? 0.55;

  const idle = 1 - rw * 0.72;
  const phase = t * freq;
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  const breath = Math.sin(t * 1.9);
  const sway = Math.sin(t * 1.15);
  const sway2 = Math.sin(t * 0.83 + 1.1);
  const weapon = spec.weapon;

  // Torso & head.
  p.addPos('body', sway * 0.017 * idle, breath * 0.016 * idle + Math.abs(s) * bounce * rw, -lean * 0.18 * rw + sway2 * 0.012 * idle);
  p.addRot(
    'body',
    0.015 + lean * 0.32 * rw + breath * 0.016 * idle,
    -s * 0.09 * rw + sway * 0.04 * idle,
    sway2 * 0.032 * idle + c * 0.03 * rw,
  );
  p.addRot('spine', 0.02 - breath * 0.015 * idle + lean * 0.36 * rw, s * 0.1 * rw + sway * 0.036 * idle, -sway2 * 0.022 * idle);
  p.addRot('chest', -0.035 + breath * 0.042 * idle - lean * 0.18 * rw, s * 0.12 * rw, sway * 0.036 * idle);
  p.addRot('neck', breath * 0.016 * idle, -s * 0.04 * rw, 0);
  p.addRot('head', -0.02 - breath * 0.02 * idle - lean * 0.34 * rw, sway2 * 0.14 * idle + s * 0.05 * rw, -sway * 0.055 * idle);

  // Legs (left leads on positive s, right mirrors).
  for (const side of ['L', 'R'] as const) {
    const ss = side === 'L' ? s : -s;
    const forward = ss * stride * rw;
    const bend = (0.05 + Math.max(0, -ss) * 0.95 + Math.max(0, ss) * 0.3) * rw + 0.03 * idle;
    const foot = -bend * 0.45 + (ss < 0 ? 0.2 : 0) * rw;
    poseLeg(p, side, forward, bend, foot);
  }

  // Arms counter-swing; the weapon arm swings less.
  const wMul = weapon === 'harp' ? 0.15 : weapon === 'bow' ? 0.45 : weapon === 'heavy' || weapon === 'staff' ? 0.5 : 0.7;
  const armS = armSwing * rw;
  p.addRot('upperArmL', s * armS + breath * 0.032 * idle, 0, 0.05 * rw + 0.025 * idle + sway * 0.045 * idle);
  p.addRot('forearmL', -0.12 * rw - Math.max(0, -s) * 0.4 * armS, 0, 0);
  p.addRot('upperArmR', -s * armS * wMul + breath * 0.032 * idle, 0, -0.05 * rw - 0.025 * idle - sway * 0.045 * idle);
  p.addRot('forearmR', -0.1 * rw - Math.max(0, s) * 0.3 * armS * wMul, 0, 0);

  // Per-weapon idle flavour (kept subtle because the rest pose already carries attitude).
  switch (weapon) {
    case 'harp': {
      const pluck = 0.5 + 0.5 * Math.sin(t * 2.6);
      p.addRot('upperArmL', -0.06 * idle + pluck * 0.04 * idle, 0, 0.04 * idle);
      p.addRot('upperArmR', Math.sin(t * 2.6 + 1.5) * 0.05 * idle, 0, -0.04 * idle);
      p.addRot('handL', Math.sin(t * 3.1) * 0.16 * idle, 0, 0.22 * idle);
      p.addRot('handR', Math.sin(t * 3.1 + 1.3) * 0.16 * idle, 0, -0.22 * idle);
      p.addRot('weapon', Math.sin(t * 1.4) * 0.03 * idle, 0, Math.sin(t * 1.7) * 0.02 * idle);
      break;
    }
    case 'bow': {
      p.addRot('upperArmL', -0.04 * idle + breath * 0.02 * idle, 0, 0.05 * idle);
      p.addRot('forearmL', -0.06 * idle, 0, 0);
      p.addRot('upperArmR', -0.1 * idle + breath * 0.02 * idle, 0, 0.16 * idle);
      p.addRot('forearmR', -0.32 * idle, 0, 0);
      break;
    }
    case 'fan':
    case 'dance': {
      p.addRot('body', 0, 0, sway * 0.05 * idle);
      p.addRot('upperArmR', Math.sin(t * 1.6 + 0.5) * 0.08 * idle, 0, 0);
      p.addRot('forearmR', Math.sin(t * 1.6) * 0.12 * idle, 0, 0);
      p.addRot('handR', Math.sin(t * 2.2) * 0.14 * idle, 0, 0);
      p.addRot('upperArmL', -0.05 * idle + Math.sin(t * 1.5 + 0.8) * 0.05 * idle, 0, 0.05 * idle);
      break;
    }
    case 'heavy': {
      p.addRot('chest', breath * 0.022 * idle, 0, 0);
      p.addRot('upperArmL', breath * 0.02 * idle, 0, 0.03 * idle);
      p.addRot('weapon', Math.sin(t * 1.2) * 0.02 * idle, 0, 0);
      break;
    }
    case 'staff': {
      p.addRot('weapon', Math.sin(t * 1.5) * 0.035 * idle + Math.sin(t * 2.3) * 0.02 * idle, 0, 0);
      p.addRot('upperArmR', Math.sin(t * 1.5) * 0.03 * idle, 0, 0);
      break;
    }
    case 'cannon': {
      p.addRot('weapon', Math.sin(t * 2.1) * 0.03 * idle, 0, 0);
      p.addRot('head', 0, Math.sin(t * 0.9) * 0.12 * idle, 0);
      p.addRot('upperArmL', Math.sin(t * 2.1) * 0.04 * idle, 0, 0);
      break;
    }
    case 'spear': {
      p.addRot('weapon', Math.sin(t * 1.4) * 0.025 * idle, 0, 0);
      break;
    }
    default:
      break;
  }

  addExtras(p, t, { run: rw, air: 0, energy: 0.04 });
}

/* ------------------------------------------------------------------ */
/* Attack routines (one per weapon style)                              */
/* ------------------------------------------------------------------ */

function attackSword(p: PoseBuffer, spec: HeroRigSpec, u: number, gt: number): void {
  const wind = pulse(u, 0, 0.26, 0.28, 0.52);
  const strike = pulse(u, 0.24, 0.44, 0.62, 1.0);
  const shield = spec.id === 'arthur';
  // Coil to the right, then sweep across to the left.
  p.addRot('body', -0.1 * wind + 0.24 * strike, -0.34 * wind + 0.44 * strike, 0.05 * strike);
  p.addRot('spine', -0.08 * wind + 0.16 * strike, -0.22 * wind + 0.34 * strike, 0);
  p.addRot('chest', 0.05 * wind - 0.08 * strike, -0.26 * wind + 0.4 * strike, -0.05 * strike);
  p.addPos('body', 0, -0.05 * strike - 0.015 * wind, 0.11 * strike - 0.03 * wind);
  p.addRot('head', 0.04 * strike, 0.4 * wind - 0.52 * strike, 0.05 * wind);
  // Sword arm: raised to the right/back → diagonal downward slash.
  p.addRot('upperArmR', 0.36 * wind - 1.05 * strike, 0.12 * wind - 0.08 * strike, -1.2 * wind - 0.3 * strike);
  p.addRot('forearmR', -0.55 * wind - 0.25 * strike, 0, 0);
  p.addRot('handR', -0.2 * wind + 0.35 * strike, 0, 0);
  p.addRot('weapon', -0.55 * wind + 2.6 * strike, 0, 0.45 * wind - 0.3 * strike);
  if (shield) {
    // Arthur braces the kite shield and drives it forward with the step.
    p.addRot('upperArmL', 0.15 * wind - 0.45 * strike, 0, 0.2 * wind + 0.2 * strike);
    p.addRot('forearmL', -0.1 * wind - 0.2 * strike, 0, 0);
  } else {
    // Li Bai's off hand forms a sword-finger seal and sweeps back for balance.
    p.addRot('upperArmL', -0.1 * wind + 0.35 * strike, 0, 0.35 * wind + 0.3 * strike);
    p.addRot('forearmL', -0.3 * wind - 0.15 * strike, 0, 0);
    p.addRot('handL', -0.15 * wind - 0.2 * strike, 0, 0.2 * wind);
  }
  poseLeg(p, 'L', 0.36 * strike - 0.08 * wind, 0.42 * strike + 0.04 + 0.06 * wind, -0.18 * strike);
  poseLeg(p, 'R', -0.3 * strike + 0.05 * wind, 0.22 * strike + 0.08 + 0.04 * wind, 0.2 * strike);
  addExtras(p, gt, { run: 0, air: 0, energy: wind * 0.6 + strike * 0.9 });
}

function attackHeavy(p: PoseBuffer, _spec: HeroRigSpec, u: number, gt: number): void {
  const wind = pulse(u, 0.0, 0.34, 0.36, 0.6);
  const strike = pulse(u, 0.34, 0.52, 0.7, 1.0);
  const quake = pulse(u, 0.52, 0.58, 0.66, 0.9);
  p.addRot('body', -0.2 * wind + 0.44 * strike, -0.24 * wind + 0.18 * strike, 0.05 * wind);
  p.addRot('spine', -0.12 * wind + 0.28 * strike, -0.14 * wind + 0.24 * strike, 0);
  p.addRot('chest', -0.08 * wind + 0.2 * strike, -0.14 * wind + 0.28 * strike, 0);
  p.addPos('body', 0, 0.05 * wind - 0.14 * strike - 0.02 * quake, -0.05 * wind + 0.2 * strike);
  p.addRot('head', 0.1 * wind - 0.12 * strike, 0.22 * wind - 0.14 * strike, 0);
  // Warhammer: hoisted overhead (chain pitch ≈ -2.3) then slammed down (+2.5).
  p.addRot('upperArmR', -1.9 * wind - 0.5 * strike, 0, -0.35 * wind - 0.12 * strike);
  p.addRot('forearmR', -0.75 * wind + 0.3 * strike, 0, 0);
  p.addRot('handR', -0.25 * wind + 0.3 * strike, 0, 0);
  p.addRot('weapon', 0.65 * wind + 2.45 * strike, 0, 0.15 * wind - 0.1 * strike);
  // Off-hand drives the swing.
  p.addRot('upperArmL', -1.7 * wind - 0.1 * strike, 0, 0.55 * wind + 0.2 * strike);
  p.addRot('forearmL', -0.8 * wind + 0.45 * strike, 0, 0);
  p.addRot('handL', -0.2 * wind + 0.25 * strike, 0, 0);
  poseLeg(p, 'L', 0.28 * strike - 0.08 * wind, 0.5 * strike + 0.12 * wind + 0.07, -0.2 * strike);
  poseLeg(p, 'R', 0.06 * strike - 0.12 * wind, 0.46 * strike + 0.08 * wind + 0.07, -0.15 * strike);
  addExtras(p, gt, { run: 0, air: 0, energy: wind * 0.7 + strike * 1.1 + quake * 0.4 });
}

function attackBow(p: PoseBuffer, _spec: HeroRigSpec, u: number, gt: number): void {
  const aim = pulse(u, 0.0, 0.36, 0.68, 0.96);
  const draw = smooth((u - 0.08) / 0.36) * (1 - smooth((u - 0.66) / 0.08));
  const kick = pulse(u, 0.66, 0.72, 0.78, 1.0);
  // Side-on stance: bow shoulder leads, torso coils, string hand pulls to the cheek.
  p.addRot('body', 0.06 * aim - 0.08 * kick, -0.42 * aim + 0.12 * kick, 0.04 * aim);
  p.addRot('spine', 0.02 * aim, -0.22 * aim + 0.1 * kick, 0);
  p.addRot('chest', -0.04 * aim + 0.08 * kick, -0.3 * aim + 0.14 * kick, 0);
  p.addPos('body', 0, -0.035 * aim, -0.05 * aim + 0.07 * kick);
  p.addRot('head', 0.04 * aim, 0.42 * aim - 0.14 * kick, 0.05 * aim);
  // Bow arm raises and holds; the wrist counter-rotates so the bow stays upright.
  p.addRot('upperArmL', -1.22 * aim + 0.12 * kick, 0, 0.28 * aim);
  p.addRot('forearmL', -0.16 * aim - 0.1 * kick, 0, 0);
  p.addRot('handL', 0.1 * aim, 0, 0.15 * aim);
  p.addRot('weapon', 1.12 * aim - 0.15 * kick, 0, 0.2 * aim);
  // Draw arm.
  p.addRot('upperArmR', -0.85 * aim - 0.25 * draw + 0.3 * kick, 0, 0.62 * aim + 0.25 * draw - 0.18 * kick);
  p.addRot('forearmR', -0.55 * aim - 1.05 * draw + 0.5 * kick, 0, 0);
  p.addRot('handR', 0.2 * aim + 0.35 * draw, 0, 0.2 * aim - 0.2 * kick);
  poseLeg(p, 'L', 0.24 * aim, 0.22 * aim + 0.03, -0.1 * aim);
  poseLeg(p, 'R', -0.2 * aim, 0.2 * aim + 0.03, 0.1 * aim);
  addExtras(p, gt, { run: 0, air: 0, energy: aim * 0.5 + draw * 0.8 + kick * 0.9 });
}

function attackFan(p: PoseBuffer, _spec: HeroRigSpec, u: number, gt: number): void {
  const wind = pulse(u, 0, 0.24, 0.26, 0.5);
  const strike = pulse(u, 0.22, 0.42, 0.6, 1.0);
  p.addRot('root', 0, -0.32 * wind + 0.36 * strike, 0);
  p.addRot('body', -0.05 * wind + 0.1 * strike, -0.26 * wind + 0.3 * strike, 0.1 * wind - 0.08 * strike);
  p.addRot('spine', 0.02 * strike, -0.16 * wind + 0.2 * strike, 0.06 * wind);
  p.addRot('chest', -0.04 * wind + 0.1 * strike, -0.22 * wind + 0.3 * strike, 0);
  p.addPos('body', 0.03 * wind, 0.02 * wind - 0.02 * strike, 0.06 * strike);
  p.addRot('head', -0.04 * wind + 0.06 * strike, 0.3 * wind - 0.4 * strike, 0.12 * wind - 0.06 * strike);
  // Fan hand flicks outward; the other hand floats up like a charm seal.
  p.addRot('upperArmR', -0.35 * wind - 0.85 * strike, 0, -0.5 * wind - 0.35 * strike);
  p.addRot('forearmR', -0.95 * wind - 0.2 * strike, 0, 0);
  p.addRot('handR', -0.2 * wind - 0.3 * strike, 0, 0.3 * wind - 0.45 * strike);
  p.addRot('weapon', 0.15 * wind + 0.55 * strike, 0, 0.35 * wind - 0.5 * strike);
  p.addRot('upperArmL', 0.15 * wind - 0.3 * strike, 0, 0.45 * wind + 0.45 * strike);
  p.addRot('forearmL', -0.55 * wind - 0.15 * strike, 0, 0);
  p.addRot('handL', -0.15 * wind, 0, -0.35 * wind - 0.15 * strike);
  poseLeg(p, 'L', 0.14 * strike - 0.04 * wind, 0.3 * strike + 0.04 + 0.05 * wind, -0.08 * strike);
  poseLeg(p, 'R', -0.1 * strike + 0.06 * wind, 0.24 * strike + 0.04 + 0.06 * wind, 0.08 * strike);
  addExtras(p, gt, { run: 0, air: 0, energy: wind * 0.6 + strike * 0.9 });
}

function attackSpear(p: PoseBuffer, _spec: HeroRigSpec, u: number, gt: number): void {
  const wind = pulse(u, 0.0, 0.24, 0.26, 0.5);
  const thrust = pulse(u, 0.22, 0.4, 0.56, 1.0);
  const settle = pulse(u, 0.56, 0.66, 0.74, 0.95);
  // Coil back, then explode into a long low lunge.
  p.addRot('body', -0.08 * wind + 0.3 * thrust, -0.42 * wind + 0.34 * thrust, 0.04 * wind);
  p.addRot('spine', 0.04 * thrust, -0.24 * wind + 0.2 * thrust, 0);
  p.addRot('chest', 0.05 * wind + 0.1 * thrust, -0.26 * wind + 0.3 * thrust, 0);
  p.addPos('body', 0, -0.03 * wind - 0.1 * thrust, -0.07 * wind + 0.3 * thrust);
  p.addRot('head', 0.04 * thrust, 0.42 * wind - 0.48 * thrust, 0.04 * wind);
  // Spear arm: pull back at the hip → full extension; wrist levels the spear at +1.55 rad total pitch.
  p.addRot('upperArmR', 0.5 * wind - 1.2 * thrust, 0, -0.3 * wind + 0.22 * thrust);
  p.addRot('forearmR', -1.15 * wind + 0.95 * thrust, 0, 0);
  p.addRot('handR', -0.15 * wind + 0.15 * thrust, 0, 0);
  p.addRot('weapon', 0.3 * wind + 1.65 * thrust, 0, 0.15 * wind - 0.2 * thrust);
  // Off hand guides the shaft then sweeps back for balance.
  p.addRot('upperArmL', -0.55 * wind - 0.15 * thrust, 0, 0.3 * wind + 0.55 * thrust);
  p.addRot('forearmL', -0.75 * wind - 0.15 * thrust, 0, 0);
  p.addRot('handL', -0.2 * wind, 0, 0.2 * wind);
  poseLeg(p, 'L', 0.46 * thrust - 0.06 * wind, 0.56 * thrust + 0.05 + 0.05 * wind, -0.22 * thrust);
  poseLeg(p, 'R', -0.4 * thrust + 0.06 * wind, 0.28 * thrust + 0.08 + 0.04 * wind, 0.24 * thrust);
  addExtras(p, gt, { run: 0, air: 0, energy: wind * 0.6 + thrust + settle * 0.2 });
}

function attackHarp(p: PoseBuffer, _spec: HeroRigSpec, u: number, gt: number): void {
  const wind = pulse(u, 0.0, 0.2, 0.28, 0.54);
  const wave = pulse(u, 0.28, 0.44, 0.58, 1.0);
  p.addRot('body', 0.02 + 0.08 * wave, -0.1 * wind + 0.18 * wave, 0.03 * wind);
  p.addRot('spine', 0.04 * wave, 0.06 * wave, 0.03 * wind);
  p.addRot('chest', -0.04 * wind + 0.06 * wave, 0.08 * wave, 0);
  p.addPos('body', 0, 0.02 * wave, 0.06 * wave);
  p.addRot('head', 0.04 * wind - 0.04 * wave, -0.14 * wind + 0.16 * wave, 0.08 * wind);
  // Right hand plucks a string; left palm pushes the note-wave outward.
  p.addRot('upperArmR', -0.25 * wind - 0.45 * wave, 0, -0.2 * wind);
  p.addRot('forearmR', -0.3 * wind - 0.1 * wave, 0, 0);
  p.addRot('handR', 0.45 * wind - 0.5 * wave, 0, 0);
  p.addRot('upperArmL', -0.5 * wind - 0.8 * wave, 0, 0.3 * wind + 0.5 * wave);
  p.addRot('forearmL', -0.5 * wind - 0.15 * wave, 0, 0);
  p.addRot('handL', -0.3 * wind - 0.2 * wave, 0, 0.3 * wind);
  p.addRot('weapon', 0.06 * wind - 0.12 * wave, 0, 0.04 * wind);
  poseLeg(p, 'L', 0.08 * wave, 0.18 * wave + 0.03, 0);
  poseLeg(p, 'R', -0.06 * wave, 0.15 * wave + 0.03, 0);
  addExtras(p, gt, { run: 0, air: 0, energy: wind * 0.5 + wave * 0.9 });
}

function attackDance(p: PoseBuffer, _spec: HeroRigSpec, u: number, gt: number): void {
  const wind = pulse(u, 0, 0.28, 0.3, 0.54);
  const strike = pulse(u, 0.26, 0.46, 0.62, 1.0);
  // A whirling flourish: body twists one way, then sweeps through with fan and ribbons.
  p.addRot('root', 0, -2.3 * wind + 2.1 * strike, 0);
  p.addRot('body', 0.05 * strike, -0.25 * wind + 0.25 * strike, 0.1 * wind - 0.08 * strike);
  p.addRot('spine', 0.01, -0.2 * wind + 0.2 * strike, 0.1 * wind);
  p.addRot('chest', -0.08 * wind + 0.12 * strike, -0.25 * wind + 0.25 * strike, 0);
  p.addPos('body', 0, 0.05 * wind + 0.02 * strike, 0.04 * strike);
  p.addRot('head', 0.03 * strike, 0.2 * wind - 0.15 * strike, 0.1 * wind);
  // Wide sweeping arms, wrist flourishing the flower fan.
  p.addRot('upperArmR', -0.5 * wind - 0.85 * strike, 0, -0.95 * wind - 0.55 * strike);
  p.addRot('forearmR', -0.6 * wind - 0.2 * strike, 0, 0);
  p.addRot('handR', -0.1 * wind + 0.25 * strike, 0, 0.3 * wind - 0.3 * strike);
  p.addRot('weapon', 0.2 * wind + 0.35 * strike, 0, 0.3 * wind - 0.25 * strike);
  p.addRot('upperArmL', 0.35 * wind - 0.55 * strike, 0, 1.0 * wind + 0.7 * strike);
  p.addRot('forearmL', -0.4 * wind - 0.1 * strike, 0, 0);
  p.addRot('handL', -0.15 * wind, 0, 0.3 * wind + 0.15 * strike);
  poseLeg(p, 'L', 0.15 * strike, 0.35 * strike + 0.05 + 0.06 * wind, -0.1 * strike);
  poseLeg(p, 'R', -0.12 * strike + 0.1 * wind, 0.25 * strike + 0.05 + 0.06 * wind, 0.1 * strike);
  addExtras(p, gt, { run: 0, air: 0.1 * wind, energy: wind * 0.7 + strike });
}

function attackStaff(p: PoseBuffer, _spec: HeroRigSpec, u: number, gt: number): void {
  const wind = pulse(u, 0, 0.3, 0.32, 0.56);
  const strike = pulse(u, 0.3, 0.48, 0.64, 1.0);
  const windup = pulse(u, 0.0, 0.28, 0.3, 0.52);
  p.addRot('body', -0.22 * wind + 0.45 * strike, -0.45 * wind + 0.35 * strike, 0.05 * wind);
  p.addRot('spine', -0.12 * wind + 0.24 * strike, -0.2 * wind + 0.25 * strike, 0);
  p.addRot('chest', -0.1 * wind + 0.16 * strike, -0.22 * wind + 0.3 * strike, 0);
  p.addPos('body', 0, 0.04 * wind - 0.12 * strike, -0.04 * wind + 0.16 * strike);
  p.addRot('head', 0.1 * wind - 0.12 * strike, 0.3 * wind - 0.2 * strike, 0.05 * wind);
  // Ruyi staff: overhead whirl → diagonal smash.
  p.addRot('upperArmR', -1.75 * wind - 0.55 * strike, 0, -0.4 * wind - 0.1 * strike);
  p.addRot('forearmR', -0.65 * wind + 0.25 * strike, 0, 0);
  p.addRot('handR', -0.15 * wind + 0.25 * strike, 0, 0);
  p.addRot('weapon', 0.8 * wind + 2.45 * strike, 0, 0.25 * wind - 0.3 * strike);
  p.addRot('upperArmL', -0.9 * windup + 0.45 * strike, 0, 0.55 * windup + 0.25 * strike);
  p.addRot('forearmL', -0.65 * windup - 0.15 * strike, 0, 0);
  p.addRot('handL', -0.15 * windup, 0, 0.2 * windup);
  poseLeg(p, 'L', 0.38 * strike - 0.08 * wind, 0.5 * strike + 0.08 + 0.06 * wind, -0.2 * strike);
  poseLeg(p, 'R', -0.3 * strike + 0.08 * wind, 0.3 * strike + 0.1 + 0.04 * wind, 0.2 * strike);
  addExtras(p, gt, { run: 0, air: 0, energy: wind * 0.7 + strike });
}

function attackCannon(p: PoseBuffer, _spec: HeroRigSpec, u: number, gt: number): void {
  const wind = pulse(u, 0, 0.2, 0.24, 0.42);
  const blast = pulse(u, 0.22, 0.3, 0.38, 0.82);
  const settle = pulse(u, 0.42, 0.56, 0.7, 1.0);
  p.addRot('body', -0.1 * wind - 0.14 * blast + 0.06 * settle, -0.1 * wind + 0.08 * blast, 0);
  p.addPos('body', 0, -0.04 * blast + 0.02 * wind, -0.1 * blast + 0.03 * wind);
  p.addRot('spine', -0.06 * blast, 0, 0);
  p.addRot('chest', -0.08 * blast, 0.06 * blast, 0);
  p.addRot('head', 0.08 * blast - 0.04 * wind, 0, 0);
  // Cannon arm kicks up; other arm braces the stock.
  p.addRot('upperArmR', 0.25 * wind - 0.35 * blast, 0, -0.1 * wind - 0.25 * blast);
  p.addRot('forearmR', 0.15 * wind - 0.35 * blast, 0, 0);
  p.addRot('weapon', -0.25 * blast + 0.1 * wind, 0, 0);
  p.addRot('upperArmL', 0.25 * blast - 0.1 * wind, 0, 0.35 * blast + 0.15 * wind);
  p.addRot('forearmL', -0.35 * blast, 0, 0);
  poseLeg(p, 'L', 0.18 * blast, 0.3 * blast + 0.04, -0.08 * blast);
  poseLeg(p, 'R', -0.2 * blast, 0.35 * blast + 0.06, 0.14 * blast);
  addExtras(p, gt, { run: 0, air: 0, energy: wind * 0.4 + blast });
}

/* ------------------------------------------------------------------ */
/* Cast routines (one per cast style)                                  */
/* ------------------------------------------------------------------ */

function castGuard(p: PoseBuffer, _spec: HeroRigSpec, u: number, gt: number): void {
  const rise = smooth(u / 0.4) * (1 - smooth((u - 0.7) / 0.3));
  const burst = pulse(u, 0.42, 0.54, 0.7, 0.96);
  // Sword raised to the heavens, shield thrust forward — a holy domain unfurls.
  p.addPos('body', 0, 0.055 * rise + 0.025 * burst, 0);
  p.addRot('body', -0.08 * rise + 0.1 * burst, 0.05 * rise, 0);
  p.addRot('spine', -0.1 * rise, 0, 0);
  p.addRot('chest', -0.12 * rise + 0.08 * burst, 0, 0);
  p.addRot('head', -0.16 * rise, 0.08 * rise, 0);
  p.addRot('upperArmR', -1.7 * rise - 0.15 * burst, 0, -0.45 * rise);
  p.addRot('forearmR', -0.35 * rise, 0, 0);
  p.addRot('weapon', 2.0 * rise + 0.25 * burst, 0, 0.12 * rise);
  p.addRot('upperArmL', -0.85 * rise - 0.1 * burst, 0, 0.75 * rise);
  p.addRot('forearmL', -0.45 * rise, 0, 0);
  poseLeg(p, 'L', 0.16 * rise, 0.22 * rise + 0.03, -0.1 * rise);
  poseLeg(p, 'R', -0.14 * rise, 0.2 * rise + 0.03, 0.08 * rise);
  addExtras(p, gt, { run: 0, air: 0.35 * rise, energy: rise * 0.8 + burst * 0.8 });
}

function castPhoenix(p: PoseBuffer, _spec: HeroRigSpec, u: number, gt: number): void {
  const rise = smooth(u / 0.42) * (1 - smooth((u - 0.7) / 0.3));
  const burst = pulse(u, 0.42, 0.54, 0.68, 0.95);
  // Bow drawn skyward: the sun-bird answers.
  p.addRot('body', -0.16 * rise + 0.16 * burst, -0.26 * rise + 0.26 * burst, 0);
  p.addPos('body', 0, 0.05 * rise, -0.04 * rise + 0.05 * burst);
  p.addRot('spine', -0.12 * rise, -0.1 * rise, 0);
  p.addRot('chest', -0.12 * rise + 0.06 * burst, -0.22 * rise + 0.22 * burst, 0);
  p.addRot('head', -0.32 * rise + 0.1 * burst, 0.34 * rise - 0.24 * burst, 0);
  p.addRot('upperArmL', -1.65 * rise - 0.25 * burst, 0, 0.22 * rise);
  p.addRot('forearmL', -0.15 * rise, 0, 0);
  p.addRot('weapon', 1.45 * rise + 0.15 * burst, 0, 0.12 * rise);
  p.addRot('upperArmR', -0.6 * rise + 0.25 * burst, 0, 0.55 * rise);
  p.addRot('forearmR', -1.2 * rise + 0.2 * burst, 0, 0);
  p.addRot('handR', 0.2 * rise, 0, 0);
  poseLeg(p, 'L', 0.2 * rise, 0.25 * rise + 0.03, -0.08 * rise);
  poseLeg(p, 'R', -0.2 * rise, 0.22 * rise + 0.03, 0.1 * rise);
  addExtras(p, gt, { run: 0, air: 0.4 * rise, energy: rise * 0.7 + burst * 1.0 });
}

function castFoxfire(p: PoseBuffer, _spec: HeroRigSpec, u: number, gt: number): void {
  const rise = smooth(u / 0.38) * (1 - smooth((u - 0.72) / 0.28));
  const burst = pulse(u, 0.42, 0.54, 0.68, 0.95);
  const swayU = Math.sin(u * Math.PI * 3) * 0.12 * rise;
  // A coquettish little twirl while the fox-fire orbs gather overhead.
  p.addRot('root', 0, 0.35 * rise + swayU, 0);
  p.addRot('body', -0.06 * rise + 0.08 * burst, 0.15 * rise, 0.08 * rise);
  p.addPos('body', 0, 0.035 * rise + 0.02 * burst, 0.02 * rise);
  p.addRot('spine', -0.08 * rise, 0.1 * rise, 0);
  p.addRot('chest', -0.12 * rise, 0.12 * rise, 0.05 * rise);
  p.addRot('head', -0.18 * rise, -0.2 * rise, 0.1 * rise);
  p.addRot('upperArmR', -1.15 * rise - 0.25 * burst, 0, -0.65 * rise);
  p.addRot('forearmR', -0.75 * rise, 0, 0);
  p.addRot('handR', -0.2 * rise, 0, 0);
  p.addRot('weapon', 0.4 * rise, 0, 0.3 * rise);
  p.addRot('upperArmL', -1.35 * rise - 0.15 * burst, 0, 0.95 * rise);
  p.addRot('forearmL', -0.65 * rise, 0, 0);
  p.addRot('handL', -0.25 * rise, 0, 0.4 * rise);
  poseLeg(p, 'L', 0.12 * rise, 0.2 * rise + 0.03, -0.05 * rise);
  poseLeg(p, 'R', -0.1 * rise, 0.16 * rise + 0.03, 0.05 * rise);
  addExtras(p, gt, { run: 0, air: 0.3 * rise, energy: rise * 0.8 + burst * 1.3 });
}

function castDragon(p: PoseBuffer, _spec: HeroRigSpec, u: number, gt: number): void {
  const rise = smooth(u / 0.34) * (1 - smooth((u - 0.72) / 0.28));
  const swing = pulse(u, 0.36, 0.56, 0.72, 1.0);
  // Spear raised high, then swept down in a dragon's arc; a leaping lunge sells the ultimate.
  p.addRot('root', 0, -0.9 * rise * (1 - swing) + 0.4 * swing, 0);
  p.addRot('body', -0.12 * rise + 0.25 * swing, -0.35 * rise + 0.45 * swing, 0);
  p.addPos('body', 0, 0.06 * rise - 0.1 * swing, -0.04 * rise + 0.16 * swing);
  p.addRot('spine', -0.08 * rise + 0.15 * swing, -0.2 * rise + 0.25 * swing, 0);
  p.addRot('chest', -0.1 * rise + 0.1 * swing, -0.25 * rise + 0.35 * swing, 0);
  p.addRot('head', -0.2 * rise + 0.1 * swing, 0.25 * rise - 0.35 * swing, 0);
  p.addRot('upperArmR', -2.0 * rise + 0.85 * swing, 0, -0.35 * rise - 0.2 * swing);
  p.addRot('forearmR', -0.5 * rise + 0.55 * swing, 0, 0);
  p.addRot('handR', -0.2 * rise + 0.2 * swing, 0, 0);
  p.addRot('weapon', 1.35 * rise + 1.25 * swing, 0, 0.2 * rise - 0.3 * swing);
  p.addRot('upperArmL', -0.9 * rise + 0.3 * swing, 0, 0.7 * rise + 0.35 * swing);
  p.addRot('forearmL', -0.6 * rise, 0, 0);
  poseLeg(p, 'L', 0.1 * rise + 0.4 * swing, 0.2 * rise + 0.5 * swing + 0.03, -0.15 * swing);
  poseLeg(p, 'R', -0.12 * rise - 0.3 * swing, 0.18 * rise + 0.25 * swing + 0.03, 0.15 * swing);
  addExtras(p, gt, { run: 0, air: 0.25 * rise, energy: rise * 0.7 + swing * 1.2 });
}

function castMelody(p: PoseBuffer, _spec: HeroRigSpec, u: number, gt: number): void {
  const rise = smooth(u / 0.34) * (1 - smooth((u - 0.76) / 0.24));
  // Guqin lifts and tilts; both hands ripple across the strings while she floats.
  const float = Math.sin(u * Math.PI * 4) * 0.015 * rise;
  p.addPos('body', 0, 0.065 * rise + float, 0);
  p.addRot('body', -0.06 * rise, 0.08 * Math.sin(u * Math.PI * 2) * rise, 0.04 * rise);
  p.addRot('spine', -0.08 * rise, 0.05 * rise, 0);
  p.addRot('chest', -0.1 * rise, 0.06 * rise, 0);
  p.addRot('head', -0.12 * rise, 0.12 * Math.sin(u * Math.PI * 2) * rise, 0.1 * rise);
  p.addRot('weapon', -0.35 * rise + 0.08 * Math.sin(u * Math.PI * 6) * rise, 0, 0);
  p.addPos('weapon', 0, 0.1 * rise, 0.04 * rise);
  p.addRot('upperArmR', -0.45 * rise, 0, -0.3 * rise);
  p.addRot('forearmR', -0.55 * rise + 0.12 * Math.sin(u * Math.PI * 6) * rise, 0, 0);
  p.addRot('handR', -0.2 * rise + 0.2 * Math.sin(u * Math.PI * 6 + 1) * rise, 0, 0);
  p.addRot('upperArmL', -0.55 * rise, 0, 0.35 * rise);
  p.addRot('forearmL', -0.6 * rise + 0.12 * Math.sin(u * Math.PI * 6 + 2) * rise, 0, 0);
  p.addRot('handL', -0.2 * rise + 0.2 * Math.sin(u * Math.PI * 6 + 0.5) * rise, 0, 0);
  poseLeg(p, 'L', 0.08 * rise, 0.3 * rise + 0.06, 0.15 * rise);
  poseLeg(p, 'R', 0.05 * rise, 0.28 * rise + 0.06, 0.15 * rise);
  addExtras(p, gt, { run: 0, air: 0.45 * rise, energy: rise * 0.9 });
}

function castQuake(p: PoseBuffer, _spec: HeroRigSpec, u: number, gt: number): void {
  const rise = smooth(u / 0.36) * (1 - smooth((u - 0.74) / 0.26));
  const slam = pulse(u, 0.38, 0.56, 0.7, 0.96);
  // Both hands hoist the hammer overhead, then crash it into the earth.
  p.addRot('body', -0.24 * rise + 0.48 * slam, -0.2 * rise + 0.15 * slam, 0);
  p.addPos('body', 0, 0.08 * rise - 0.16 * slam, -0.05 * rise + 0.16 * slam);
  p.addRot('spine', -0.14 * rise + 0.28 * slam, -0.1 * rise + 0.2 * slam, 0);
  p.addRot('chest', -0.12 * rise + 0.18 * slam, -0.15 * rise + 0.25 * slam, 0);
  p.addRot('head', -0.2 * rise + 0.12 * slam, 0.15 * rise, 0);
  p.addRot('upperArmR', -2.2 * rise + 1.5 * slam, 0, -0.45 * rise - 0.1 * slam);
  p.addRot('forearmR', -0.7 * rise + 1.0 * slam, 0, 0);
  p.addRot('handR', -0.2 * rise + 0.35 * slam, 0, 0);
  p.addRot('weapon', 0.75 * rise + 1.7 * slam, 0, 0.15 * rise);
  p.addRot('upperArmL', -2.0 * rise + 1.4 * slam, 0, 0.65 * rise + 0.2 * slam);
  p.addRot('forearmL', -0.8 * rise + 1.0 * slam, 0, 0);
  poseLeg(p, 'L', 0.25 * slam - 0.08 * rise, 0.55 * slam + 0.15 * rise + 0.06, -0.2 * slam);
  poseLeg(p, 'R', 0.05 * slam - 0.12 * rise, 0.5 * slam + 0.12 * rise + 0.06, -0.15 * slam);
  addExtras(p, gt, { run: 0, air: 0.2 * rise, energy: rise * 0.7 + slam * 1.4 });
}

function castSwordDance(p: PoseBuffer, _spec: HeroRigSpec, u: number, gt: number): void {
  const rise = smooth(u / 0.34) * (1 - smooth((u - 0.74) / 0.26));
  const burst = pulse(u, 0.4, 0.56, 0.7, 0.96);
  // Li Bai spins on the spot, sword carving a circle of sword-qi.
  p.addRot('root', 0, -2.5 * rise + 2.1 * burst, 0);
  p.addRot('body', -0.08 * rise + 0.14 * burst, -0.3 * rise + 0.45 * burst, 0.05 * rise);
  p.addPos('body', 0, 0.07 * rise, 0.03 * burst);
  p.addRot('spine', -0.08 * rise, -0.2 * rise + 0.25 * burst, 0);
  p.addRot('chest', -0.12 * rise, -0.25 * rise + 0.35 * burst, 0);
  p.addRot('head', -0.15 * rise, 0.35 * rise - 0.3 * burst, 0.08 * rise);
  p.addRot('upperArmR', -1.55 * rise - 0.45 * burst, 0, -0.8 * rise - 0.3 * burst);
  p.addRot('forearmR', -0.45 * rise, 0, 0);
  p.addRot('handR', -0.15 * rise + 0.3 * burst, 0, 0);
  p.addRot('weapon', 1.35 * rise + 1.55 * burst, 0, 0.45 * rise - 0.35 * burst);
  p.addRot('upperArmL', -0.45 * rise - 0.5 * burst, 0, 0.8 * rise + 0.5 * burst);
  p.addRot('forearmL', -0.5 * rise, 0, 0);
  p.addRot('handL', -0.2 * rise, 0, 0.4 * rise);
  poseLeg(p, 'L', 0.16 * rise + 0.15 * burst, 0.25 * rise + 0.2 * burst + 0.04, -0.1 * rise);
  poseLeg(p, 'R', -0.12 * rise - 0.1 * burst, 0.2 * rise + 0.15 * burst + 0.04, 0.1 * rise);
  addExtras(p, gt, { run: 0, air: 0.35 * rise, energy: rise * 0.8 + burst * 1.2 });
}

function castMoonDance(p: PoseBuffer, _spec: HeroRigSpec, u: number, gt: number): void {
  const rise = smooth(u / 0.36) * (1 - smooth((u - 0.76) / 0.24));
  // A full twirl out and back, arms open, ribbons and petals wheeling like a moon halo.
  const twirl = smooth((u - 0.04) / 0.56) * (1 - smooth((u - 0.62) / 0.34));
  p.addRot('root', 0, -Math.PI * 2 * twirl, 0);
  p.addPos('body', 0, 0.07 * rise, 0);
  p.addRot('body', -0.06 * rise, 0.1 * rise, 0.12 * rise);
  p.addRot('spine', -0.08 * rise, 0.15 * rise, 0.1 * rise);
  p.addRot('chest', -0.14 * rise, 0.2 * rise, 0.08 * rise);
  p.addRot('head', -0.2 * rise, -0.15 * rise, 0.14 * rise);
  p.addRot('upperArmR', -0.5 * rise, 0, -1.15 * rise);
  p.addRot('forearmR', -0.3 * rise, 0, 0.25 * rise);
  p.addRot('handR', -0.15 * rise, 0, 0.3 * rise);
  p.addRot('weapon', 0.2 * rise, 0, 0.3 * rise);
  p.addRot('upperArmL', -0.25 * rise, 0, 1.15 * rise);
  p.addRot('forearmL', -0.25 * rise, 0, -0.25 * rise);
  p.addRot('handL', -0.1 * rise, 0, -0.3 * rise);
  poseLeg(p, 'L', 0.12 * rise, 0.4 * rise + 0.06, 0.25 * rise);
  poseLeg(p, 'R', 0.05 * rise, 0.35 * rise + 0.06, 0.25 * rise);
  addExtras(p, gt, { run: 0, air: 0.5 * rise, energy: rise * 0.8 + twirl * 0.8 });
}

function castHeaven(p: PoseBuffer, _spec: HeroRigSpec, u: number, gt: number): void {
  const rise = smooth(u / 0.34) * (1 - smooth((u - 0.72) / 0.28));
  // The Great Sage leaps and whirls the staff above his head.
  const jump = Math.sin(clamp01(u / 0.78) * Math.PI);
  const twirl = smooth((u - 0.08) / 0.6) * (1 - smooth((u - 0.66) / 0.3));
  p.addRot('root', 0, -Math.PI * 2 * twirl, 0);
  p.addPos('body', 0, 0.28 * jump, 0.05 * jump);
  p.addRot('body', 0.08 * jump, 0, 0);
  p.addRot('spine', -0.06 * rise, 0.25 * rise, 0);
  p.addRot('chest', -0.12 * rise, 0.3 * rise, 0);
  p.addRot('head', -0.22 * rise, -0.2 * rise, 0.08 * rise);
  p.addRot('upperArmR', -2.0 * rise, 0, -0.5 * rise);
  p.addRot('forearmR', -0.45 * rise, 0, 0);
  p.addRot('handR', -0.15 * rise, 0, 0);
  p.addRot('weapon', 1.9 * rise + Math.sin(u * Math.PI * 6) * 0.25 * rise, 0, 0.25 * rise);
  p.addRot('upperArmL', -0.5 * rise, 0, 0.9 * rise);
  p.addRot('forearmL', -0.5 * rise, 0, 0);
  poseLeg(p, 'L', 0.55 * jump, 0.95 * jump + 0.05, 0.3 * jump);
  poseLeg(p, 'R', 0.2 * jump, 0.85 * jump + 0.05, 0.3 * jump);
  addExtras(p, gt, { run: 0, air: 0.45 * jump, energy: rise * 0.7 + jump * 0.8 + twirl * 0.4 });
}

function castOverdrive(p: PoseBuffer, _spec: HeroRigSpec, u: number, gt: number): void {
  const aimUp = pulse(u, 0.05, 0.34, 0.68, 0.94);
  const fire = pulse(u, 0.44, 0.52, 0.62, 0.86);
  const shake = Math.sin(u * Math.PI * 14) * 0.02 * fire;
  // Luban plants his feet, aims the cannon skyward and chatters out a signal volley.
  p.addPos('body', shake, -0.03 * aimUp + 0.015 * fire, -0.04 * aimUp - 0.04 * fire);
  p.addRot('body', -0.1 * aimUp - 0.08 * fire, 0.1 * aimUp, 0);
  p.addRot('spine', -0.1 * aimUp, 0.08 * aimUp, 0);
  p.addRot('chest', -0.1 * aimUp, 0.1 * aimUp, 0);
  p.addRot('head', -0.3 * aimUp + 0.1 * fire, -0.1 * aimUp, 0.06 * aimUp);
  p.addRot('upperArmR', -1.85 * aimUp + 0.15 * fire, 0, -0.25 * aimUp);
  p.addRot('forearmR', -0.45 * aimUp, 0, 0);
  p.addRot('weapon', 0.8 * aimUp + 0.3 * fire, 0, 0);
  p.addRot('upperArmL', -0.25 * aimUp, 0, 0.6 * aimUp + 0.3 * fire);
  p.addRot('forearmL', -0.5 * aimUp, 0, 0);
  poseLeg(p, 'L', 0.1 * aimUp, 0.35 * aimUp + 0.05, 0);
  poseLeg(p, 'R', 0.1 * aimUp, 0.35 * aimUp + 0.05, 0);
  addExtras(p, gt, { run: 0, air: 0.15 * aimUp, energy: aimUp * 0.7 + fire });
}

/* ------------------------------------------------------------------ */
/* Other actions                                                       */
/* ------------------------------------------------------------------ */

function evalHit(p: PoseBuffer, u: number, gt: number): void {
  const hit = u < 0.22 ? smooth(u / 0.22) : 1 - smooth((u - 0.22) / 0.78);
  p.addPos('body', 0, -0.06 * hit, -0.12 * hit);
  p.addRot('body', -0.18 * hit, 0.1 * hit, 0.07 * hit * Math.sin(u * 18));
  p.addRot('spine', -0.2 * hit, 0.08 * hit, 0);
  p.addRot('chest', -0.16 * hit, 0.1 * hit, 0);
  p.addRot('head', -0.25 * hit + 0.15 * hit * smooth((u - 0.4) / 0.6), 0.15 * hit, 0.12 * hit);
  p.addRot('upperArmR', 0.35 * hit, 0, -0.35 * hit);
  p.addRot('forearmR', -0.45 * hit, 0, 0);
  p.addRot('upperArmL', 0.25 * hit, 0, 0.45 * hit);
  p.addRot('forearmL', -0.5 * hit, 0, 0);
  poseLeg(p, 'L', -0.12 * hit, 0.32 * hit, 0);
  poseLeg(p, 'R', 0.14 * hit, 0.28 * hit, 0);
  addExtras(p, gt, { run: 0, air: 0, energy: hit * 0.7 });
}

function evalStunned(p: PoseBuffer, t: number, gt: number): void {
  const sway = Math.sin(t * 2.6);
  const sway2 = Math.sin(t * 1.7 + 0.8);
  p.addPos('body', sway * 0.035, -0.09 + Math.sin(t * 2.2) * 0.012, sway2 * 0.03);
  p.addRot('body', 0.14 + Math.sin(t * 1.7) * 0.05, sway * 0.12, sway * 0.12);
  p.addRot('spine', 0.12, sway2 * 0.08, sway * 0.1);
  p.addRot('chest', 0.1 + Math.sin(t * 2.2) * 0.03, -sway * 0.08, sway2 * 0.08);
  p.addRot('head', 0.3 + Math.sin(t * 2.4 + 0.7) * 0.08, sway * 0.3, sway * 0.26 + 0.1);
  p.addRot('upperArmR', 0.12, 0, -0.18 + sway * 0.06);
  p.addRot('forearmR', -0.35 + Math.sin(t * 2.6) * 0.12, 0, 0);
  p.addRot('handR', -0.2 + sway * 0.1, 0, 0);
  p.addRot('upperArmL', 0.1, 0, 0.2 - sway * 0.06);
  p.addRot('forearmL', -0.4 - Math.sin(t * 2.6) * 0.12, 0, 0);
  poseLeg(p, 'L', 0.1, 0.36 + Math.sin(t * 2.2) * 0.04, 0);
  poseLeg(p, 'R', -0.08, 0.36 - Math.sin(t * 2.2) * 0.04, 0);
  addExtras(p, gt, { run: 0, air: 0, energy: 0.25 });
}

function evalRecall(p: PoseBuffer, t: number, gt: number): void {
  const k = smooth(Math.min(1, t / 0.6)) * (1 - 0.35 * smooth((t - 2.3) / 0.7));
  const bob = Math.sin(t * 2.6) * 0.045;
  const swirl = Math.sin(t * 1.6);
  // Levitate, arms open, slowly spiralling in a pillar of light.
  p.addPos('body', 0, 0.12 * k + bob * k, 0);
  p.addRot('root', 0, swirl * 0.28 * k, 0);
  p.addRot('body', -0.08 * k, swirl * 0.15 * k, 0);
  p.addRot('spine', -0.1 * k, 0.1 * swirl * k, 0);
  p.addRot('chest', -0.14 * k + Math.sin(t * 2.6) * 0.02, 0, 0);
  p.addRot('head', -0.26 * k, -0.12 * swirl * k, Math.sin(t * 1.3) * 0.06 * k);
  p.addRot('upperArmR', -0.15 * k, 0, -0.72 * k - 0.08 * Math.sin(t * 2.1) * k);
  p.addRot('forearmR', -0.5 * k, 0, 0);
  p.addRot('handR', -0.25 * k, 0, 0);
  p.addRot('upperArmL', -0.2 * k, 0, 0.85 * k + 0.08 * Math.sin(t * 2.1 + 1) * k);
  p.addRot('forearmL', -0.4 * k, 0, 0);
  p.addRot('handL', -0.2 * k, 0, 0.2 * k);
  poseLeg(p, 'L', 0.12 * k, 0.42 * k + 0.02, 0.25 * k);
  poseLeg(p, 'R', 0.08 * k, 0.38 * k + 0.02, 0.25 * k);
  addExtras(p, gt, { run: 0, air: 0.7 * k, energy: 0.45 * k });
}

function evalDead(p: PoseBuffer, u: number, gt: number): void {
  // Stagger → knees buckle → topples forward-left onto the ground → settles.
  const stagger = pulse(u, 0.0, 0.12, 0.2, 0.48);
  const buckle = smooth(u / 0.3) * (1 - smooth((u - 0.34) / 0.2));
  const fall = smooth((u - 0.2) / 0.5);
  const bounce = Math.sin(clamp01((u - 0.66) / 0.22) * Math.PI) * 0.03;
  p.addRot('root', 1.46 * fall + bounce * 0.4, -0.32 * fall, 0.28 * fall);
  p.addPos('root', 0, 0.22 * fall + bounce, 0.08 * fall);
  p.addPos('body', 0, -0.26 * buckle - 0.05 * fall, 0);
  p.addRot('body', 0.35 * buckle + 0.25 * stagger - 0.08 * fall, -0.12 * fall, 0);
  p.addRot('spine', 0.3 * buckle + 0.15 * stagger - 0.1 * fall, 0.1 * fall, 0);
  p.addRot('chest', 0.2 * buckle + 0.1 * stagger - 0.1 * fall, 0.15 * fall, 0);
  p.addRot('head', 0.35 * buckle + 0.25 * stagger + 0.25 * fall, 0.75 * fall, 0.25 * fall);
  p.addRot('upperArmR', 0.5 * stagger + 0.5 * fall, 0, -0.75 * fall);
  p.addRot('forearmR', -0.5 * fall, 0, 0);
  p.addRot('upperArmL', 0.4 * stagger + 0.35 * fall, 0, 1.0 * fall);
  p.addRot('forearmL', -0.7 * fall, 0, 0);
  poseLeg(p, 'L', 0.45 * buckle + 0.12 * fall, 1.0 * buckle + 0.3 * fall, 0.2 * fall);
  poseLeg(p, 'R', 0.25 * buckle - 0.15 * fall, 0.9 * buckle + 0.4 * fall, 0.25 * fall);
  addExtras(p, gt, { run: 0, air: 0.2 * fall, energy: 0.18 * fall });
}

function evalSpawn(p: PoseBuffer, u: number, gt: number): void {
  const k = 1 - smooth(u);
  p.addPos('body', 0, -0.34 * k, -0.06 * k);
  p.addRot('body', 0.35 * k, 0, 0);
  p.addRot('spine', 0.3 * k, 0, 0);
  p.addRot('chest', 0.2 * k, 0, 0);
  p.addRot('head', 0.35 * k - 0.04 * Math.sin(u * Math.PI), 0, 0);
  p.addRot('upperArmR', 0.25 * k, 0, -0.4 * k);
  p.addRot('forearmR', -0.5 * k, 0, 0);
  p.addRot('upperArmL', 0.25 * k, 0, 0.4 * k);
  p.addRot('forearmL', -0.5 * k, 0, 0);
  poseLeg(p, 'L', 0.6 * k, 1.15 * k, 0.35 * k);
  poseLeg(p, 'R', 0.35 * k, 1.0 * k, 0.35 * k);
  addExtras(p, gt, { run: 0, air: 0.5 * k, energy: 0.35 + 0.5 * k });
}

/* ------------------------------------------------------------------ */
/* Timing tables                                                       */
/* ------------------------------------------------------------------ */

const ATTACK_DURATION: Record<WeaponStyle, number> = {
  sword: 0.56,
  heavy: 0.82,
  bow: 0.72,
  fan: 0.52,
  spear: 0.54,
  harp: 0.62,
  dance: 0.66,
  staff: 0.66,
  cannon: 0.6,
};

const CAST_DURATION: Record<CastStyle, number> = {
  guard: 0.95,
  phoenix: 0.95,
  foxfire: 1.0,
  dragon: 0.95,
  melody: 1.05,
  quake: 1.05,
  swordDance: 0.95,
  moonDance: 1.15,
  heaven: 1.05,
  overdrive: 1.0,
};

function defaultDuration(action: ModelAction, spec: HeroRigSpec): number {
  switch (action) {
    case 'attack':
      return ATTACK_DURATION[spec.weapon];
    case 'cast':
      return CAST_DURATION[spec.castStyle];
    case 'hit':
      return 0.34;
    case 'dead':
      return 1.2;
    case 'spawn':
      return 0.9;
    case 'recall':
      return 3.0;
    case 'stunned':
      return 1.0;
    default:
      return 1.0;
  }
}

function transitionBlend(action: ModelAction): number {
  switch (action) {
    case 'hit':
      return 0.035;
    case 'attack':
      return 0.07;
    case 'cast':
      return 0.1;
    case 'spawn':
      return 0.1;
    case 'dead':
      return 0.12;
    case 'stunned':
      return 0.12;
    case 'recall':
      return 0.25;
    case 'run':
      return 0.14;
    default:
      return 0.16;
  }
}

function isOneShot(action: ModelAction): boolean {
  return action === 'attack' || action === 'cast' || action === 'hit' || action === 'spawn';
}

/* ------------------------------------------------------------------ */
/* Rig instance                                                        */
/* ------------------------------------------------------------------ */

const FLASH_WHITE = new THREE.Color('#ffffff');

class HeroRig implements HeroModel {
  readonly group = new THREE.Group();
  readonly height: number;
  readonly radius: number;
  readonly heroId: HeroId;
  readonly team: Team;
  readonly triangles: number;

  private readonly entry: BlueprintEntry;
  private readonly spec: HeroRigSpec;
  private readonly materials: HeroMaterialSet;
  private readonly nodeList: THREE.Group[] = [];
  private readonly restPos: THREE.Vector3[] = [];
  private readonly index = new Map<string, number>();
  private readonly nodeByName = new Map<string, THREE.Group>();

  private readonly poseFrom: PoseBuffer;
  private readonly poseTarget: PoseBuffer;
  private readonly poseOut: PoseBuffer;

  private currentAction: ModelAction = 'idle';
  private timer = 0;
  private globalTime = 0;
  private runWeight = 0;
  private durationOverride: number | null = null;
  /** One-shots triggered through playAction() keep running while idle/run is reported. */
  private impulseHold = false;
  private holdDuration = 0;
  private blendT = 1;
  private blendDuration = 0.15;
  private disposed = false;

  // External state.actionTime tracker. The contract says "seconds since the action
  // started", but the game renderer currently passes remaining time (a countdown).
  // We auto-detect which convention the caller uses and only trust elapsed time.
  private extLast: number | null = null;
  private extMode: 'unknown' | 'elapsed' | 'remaining' = 'unknown';
  private extAction: ModelAction | null = null;

  // Flash state.
  private readonly flashMats: THREE.MeshStandardMaterial[];
  private readonly flashBase: { color: THREE.Color; emissive: THREE.Color; intensity: number }[];
  private readonly flashColor = new THREE.Color('#ffffff');
  private flashTime = 0;
  private flashDuration = 0.14;

  constructor(entry: BlueprintEntry) {
    this.entry = entry;
    this.spec = entry.spec;
    this.heroId = entry.spec.id;
    this.team = entry.spec.team;
    this.height = entry.spec.height;
    this.radius = entry.spec.radius;
    this.triangles = entry.assembled.triangles;

    this.group.name = `hero:${entry.spec.id}`;
    this.group.userData.heroId = entry.spec.id;
    this.group.userData.team = entry.spec.team;
    this.group.userData.height = entry.spec.height;

    this.materials = createHeroMaterials(entry.palette.glowHex, entry.palette.teamGlowHex, entry.palette.teamLightHex);

    // Build the node hierarchy from the blueprint.
    const { nodes } = entry.assembled;
    for (let i = 0; i < nodes.length; i++) {
      const def = nodes[i];
      const node = new THREE.Group();
      node.name = def.name;
      node.position.set(def.localPos[0], def.localPos[1], def.localPos[2]);
      this.index.set(def.name, i);
      this.nodeList.push(node);
      this.restPos.push(new THREE.Vector3(def.localPos[0], def.localPos[1], def.localPos[2]));
      this.nodeByName.set(def.name, node);
      const parent = def.parent ? this.nodeByName.get(def.parent) : null;
      if (parent) parent.add(node);
      else this.group.add(node);
      for (const bucket of def.buckets) {
        const mesh = new THREE.Mesh(bucket.geometry, this.materials[bucket.surface]);
        mesh.name = `${def.name}:${bucket.surface}`;
        mesh.castShadow = bucket.surface !== 'glow' && bucket.surface !== 'teamGlow';
        mesh.receiveShadow = true;
        node.add(mesh);
      }
    }

    const count = nodes.length;
    this.poseFrom = new PoseBuffer(count, this.index);
    this.poseTarget = new PoseBuffer(count, this.index);
    this.poseOut = new PoseBuffer(count, this.index);

    this.group.userData.partTriangles = (() => {
      const counts: Record<string, number> = {};
      for (const def of nodes) {
        let t = 0;
        for (const b of def.buckets) t += b.geometry.attributes.position.count / 3;
        if (t > 0) counts[def.name] = t;
      }
      return counts;
    })();

    this.flashMats = [
      this.materials.skin,
      this.materials.hair,
      this.materials.cloth,
      this.materials.metal,
      this.materials.glow,
      this.materials.teamGlow,
    ];
    this.flashBase = this.flashMats.map((m) => ({
      color: m.color.clone(),
      emissive: m.emissive.clone(),
      intensity: m.emissiveIntensity,
    }));

    // Initial pose.
    this.evaluate(this.poseOut, 'idle', 0, 1, 0);
    this.poseFrom.copyFrom(this.poseOut);
    this.poseTarget.copyFrom(this.poseOut);
    this.applyPose(this.poseOut);
  }

  /* ----------------------------- public API ----------------------------- */

  update(dt: number, state: ModelUpdate): void {
    if (this.disposed) return;
    const step = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
    this.globalTime += step;

    this.updateFlash(step);

    const reported: ModelAction = state.action ?? 'idle';
    const rawTime = state.actionTime;
    const extTime = typeof rawTime === 'number' && Number.isFinite(rawTime) ? Math.max(0, rawTime) : null;

    // A one-shot started with playAction() keeps playing while the caller keeps
    // reporting idle/run (e.g. the hero showcase calls playAction('spawn') and then
    // polls idle). Explicit actions (attack/cast/dead/stunned/...) always win.
    let action = reported;
    if (
      this.impulseHold &&
      (reported === 'idle' || reported === 'run') &&
      isOneShot(this.currentAction) &&
      this.timer < this.holdDuration
    ) {
      action = this.currentAction;
    }

    if (action !== this.currentAction) {
      this.beginAction(action, 0, transitionBlend(action));
      this.extAction = null;
      this.extLast = null;
      this.extMode = 'unknown';
    }

    // External actionTime: auto-detect elapsed vs remaining semantics.
    let synced = false;
    if (extTime !== null) {
      if (this.extAction !== action) {
        this.extAction = action;
        this.extLast = extTime;
        this.extMode = 'unknown';
      } else {
        const prev = this.extLast ?? extTime;
        const dir = extTime > prev + 1e-4 ? 1 : extTime < prev - 1e-4 ? -1 : 0;
        if (this.extMode === 'unknown') {
          if (dir > 0) this.extMode = 'elapsed';
          else if (dir < 0) this.extMode = 'remaining';
        }
        if (this.extMode === 'elapsed') {
          if (dir < 0) {
            // Same action restarted according to an elapsed-time driver.
            this.poseFrom.copyFrom(this.poseOut);
            this.blendT = 0;
            this.blendDuration = 0.06;
          }
          this.timer = extTime;
          synced = true;
        } else if (this.extMode === 'remaining' && dir > 0 && isOneShot(action)) {
          // Remaining-time driver restarted the same one-shot.
          this.poseFrom.copyFrom(this.poseOut);
          this.blendT = 0;
          this.blendDuration = 0.05;
          this.timer = 0;
        }
        this.extLast = extTime;
      }
    }
    if (!synced) this.timer += step;
    const t = this.timer;

    this.runWeight = this.computeRunWeight(action, state);
    const duration = this.durationOverride ?? defaultDuration(action, this.spec);

    this.evaluate(this.poseTarget, action, t, duration, this.runWeight);

    if (this.blendT < 1) {
      this.blendT = Math.min(1, this.blendT + step / Math.max(0.0001, this.blendDuration));
      this.poseOut.lerp(this.poseFrom, this.poseTarget, smooth(this.blendT));
    } else {
      this.poseOut.copyFrom(this.poseTarget);
    }

    this.applyPose(this.poseOut);
  }

  playAction(action: ModelAction, duration?: number): void {
    if (this.disposed) return;
    if (action !== this.currentAction) {
      this.beginAction(action, 0, transitionBlend(action));
    } else {
      this.poseFrom.copyFrom(this.poseOut);
      this.timer = 0;
      this.blendT = 0;
      this.blendDuration = 0.06;
    }
    this.durationOverride = typeof duration === 'number' && duration > 0 ? duration : null;
    this.impulseHold = isOneShot(action);
    this.holdDuration = this.durationOverride ?? defaultDuration(action, this.spec);
    this.extAction = null;
    this.extLast = null;
    this.extMode = 'unknown';
  }

  flash(color = '#ffffff', duration = 0.14): void {
    if (this.disposed) return;
    this.flashColor.set(color);
    this.flashDuration = Math.max(0.02, duration);
    this.flashTime = this.flashDuration;
    this.applyFlash(1);
  }

  getNode(name: string): THREE.Object3D | null {
    return this.nodeByName.get(name) ?? null;
  }

  getAnchor(name: string, target?: THREE.Vector3): THREE.Vector3 | null {
    const node = this.nodeByName.get(name);
    if (!node) return null;
    this.group.updateMatrixWorld(true);
    return node.getWorldPosition(target ?? new THREE.Vector3());
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    disposeHeroMaterials(this.materials);
    this.group.removeFromParent();
    this.group.clear();
    this.nodeByName.clear();
    this.nodeList.length = 0;
    this.restPos.length = 0;
    this.index.clear();

    const entry = this.entry;
    entry.refs -= 1;
    if (entry.refs <= 0) {
      if (blueprintCache.get(entry.key) === entry) blueprintCache.delete(entry.key);
      for (const node of entry.assembled.nodes) {
        for (const bucket of node.buckets) bucket.geometry.dispose();
      }
    }
  }

  /* ----------------------------- internals ----------------------------- */

  private beginAction(action: ModelAction, atTime: number, blend: number): void {
    this.poseFrom.copyFrom(this.poseOut);
    this.currentAction = action;
    this.timer = atTime;
    this.runWeight = 0;
    this.impulseHold = false;
    this.durationOverride = null;
    this.blendDuration = blend;
    this.blendT = blend <= 0 ? 1 : 0;
  }

  private computeRunWeight(action: ModelAction, state: ModelUpdate): number {
    const raw = state.speed;
    if (action === 'run') return clamp01(typeof raw === 'number' && Number.isFinite(raw) ? raw : 1);
    if (action === 'idle') return clamp01((typeof raw === 'number' && Number.isFinite(raw) ? raw : 0) * 0.8);
    return 0;
  }

  private evaluate(p: PoseBuffer, action: ModelAction, t: number, duration: number, runWeight: number): void {
    p.clear();
    const gt = this.globalTime;
    const spec = this.spec;
    switch (action) {
      case 'run':
      case 'idle':
        evalLocomotion(p, spec, gt, runWeight);
        break;
      case 'attack': {
        const u = clamp01(t / duration);
        switch (spec.weapon) {
          case 'sword':
            attackSword(p, spec, u, gt);
            break;
          case 'heavy':
            attackHeavy(p, spec, u, gt);
            break;
          case 'bow':
            attackBow(p, spec, u, gt);
            break;
          case 'fan':
            attackFan(p, spec, u, gt);
            break;
          case 'spear':
            attackSpear(p, spec, u, gt);
            break;
          case 'harp':
            attackHarp(p, spec, u, gt);
            break;
          case 'dance':
            attackDance(p, spec, u, gt);
            break;
          case 'staff':
            attackStaff(p, spec, u, gt);
            break;
          case 'cannon':
            attackCannon(p, spec, u, gt);
            break;
        }
        break;
      }
      case 'cast': {
        const u = clamp01(t / duration);
        switch (spec.castStyle) {
          case 'guard':
            castGuard(p, spec, u, gt);
            break;
          case 'phoenix':
            castPhoenix(p, spec, u, gt);
            break;
          case 'foxfire':
            castFoxfire(p, spec, u, gt);
            break;
          case 'dragon':
            castDragon(p, spec, u, gt);
            break;
          case 'melody':
            castMelody(p, spec, u, gt);
            break;
          case 'quake':
            castQuake(p, spec, u, gt);
            break;
          case 'swordDance':
            castSwordDance(p, spec, u, gt);
            break;
          case 'moonDance':
            castMoonDance(p, spec, u, gt);
            break;
          case 'heaven':
            castHeaven(p, spec, u, gt);
            break;
          case 'overdrive':
            castOverdrive(p, spec, u, gt);
            break;
        }
        break;
      }
      case 'hit':
        evalHit(p, clamp01(t / duration), gt);
        break;
      case 'dead':
        evalDead(p, clamp01(t / duration), gt);
        break;
      case 'recall':
        evalRecall(p, t, gt);
        break;
      case 'stunned':
        evalStunned(p, t, gt);
        break;
      case 'spawn':
        evalSpawn(p, clamp01(t / duration), gt);
        break;
      default:
        evalLocomotion(p, spec, gt, 0);
        break;
    }
  }

  private applyPose(pose: PoseBuffer): void {
    const count = this.nodeList.length;
    for (let i = 0; i < count; i++) {
      const node = this.nodeList[i];
      const rp = this.restPos[i];
      node.position.set(rp.x + pose.pos[i * 3], rp.y + pose.pos[i * 3 + 1], rp.z + pose.pos[i * 3 + 2]);
      node.rotation.set(pose.rot[i * 3], pose.rot[i * 3 + 1], pose.rot[i * 3 + 2]);
      const s = 1 + pose.scl[i];
      node.scale.set(s, s, s);
    }
  }

  private updateFlash(dt: number): void {
    if (this.flashTime <= 0) return;
    this.flashTime -= dt;
    if (this.flashTime <= 0) {
      this.flashTime = 0;
      this.applyFlash(0);
    } else {
      this.applyFlash(this.flashTime / this.flashDuration);
    }
  }

  private applyFlash(k: number): void {
    for (let i = 0; i < this.flashMats.length; i++) {
      const m = this.flashMats[i];
      const b = this.flashBase[i];
      if (k <= 0) {
        m.color.copy(b.color);
        m.emissive.copy(b.emissive);
        m.emissiveIntensity = b.intensity;
        continue;
      }
      const isGlow = i >= 4;
      if (!isGlow) {
        m.color.copy(b.color).lerp(FLASH_WHITE, 0.8 * k);
        m.emissive.copy(this.flashColor);
        m.emissiveIntensity = b.intensity + 1.9 * k;
      } else {
        m.emissive.copy(b.emissive).lerp(this.flashColor, k);
        m.emissiveIntensity = b.intensity + 1.3 * k;
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Factory                                                             */
/* ------------------------------------------------------------------ */

/**
 * Create an animated hero model for the given hero & team.
 * Geometry blueprints are cached per (heroId, team) and reference-counted;
 * materials are per-instance so flash() stays isolated.
 */
export function createRiggedHero(spec: HeroRigSpec): HeroModel {
  const key = `${spec.id}:${spec.team}`;
  let entry = blueprintCache.get(key);
  if (!entry) {
    const assembler = new HeroAssembler({ id: spec.id, team: spec.team, glow: spec.glow });
    spec.craft(assembler);
    const assembled = assembleHero(assembler);
    entry = { key, assembled, palette: assembler.pal, spec, refs: 0 };
    blueprintCache.set(key, entry);
  }
  entry.refs += 1;
  return new HeroRig(entry);
}
