import type { SkillDef, Vec2 } from '../sim/types';

/**
 * Skill aiming preview helpers (v1.3.0).
 *
 * Pure functions shared by the host loop, renderer and unit tests: derive the
 * ground range ring / AoE circle / direction line shown while a skill key is
 * held, and clamp the cursor aim point to the skill's maximum range.
 */

export interface SkillAimShape {
  /** Self skills cast instantly and never enter aim mode. */
  mode: 'self' | 'direction' | 'point';
  /** Maximum cast distance in world units (0 for self skills). */
  range: number;
  /** Ground AoE radius shown at the target (0 = no circle). */
  radius: number;
  /** Whether a ground AoE circle should be drawn at the aim point. */
  showAoe: boolean;
  color: string;
}

export interface SkillAimPreview {
  mode: 'direction' | 'point';
  color: string;
  range: number;
  radius: number;
  showAoe: boolean;
  origin: Vec2;
  /** Clamped aim point in world coordinates. */
  target: Vec2;
}

export function skillAimShape(def: SkillDef): SkillAimShape {
  const color = def.vfx?.color ?? '#8fe8ff';
  if (def.targeting === 'direction') {
    const radius = typeof def.vfx?.radius === 'number' ? def.vfx.radius : 0;
    // Dashes with a landing radius (Arthur E) show an AoE circle at the
    // landing point; projectile/dash skills without a landing radius only show
    // the range ring + direction line.
    const landingAoe = !!def.dash && radius > 0;
    return { mode: 'direction', range: Math.max(0, def.range || 0), radius: landingAoe ? radius : 0, showAoe: landingAoe, color };
  }
  if (def.targeting === 'point') {
    const radius = typeof def.vfx?.radius === 'number' && def.vfx.radius > 0 ? def.vfx.radius : 2.5;
    return { mode: 'point', range: Math.max(0, def.range || 0), radius, showAoe: true, color };
  }
  return { mode: 'self', range: 0, radius: 0, showAoe: false, color };
}

/** Clamp `aim` to `range` around `origin`; invalid inputs fall back to the origin. */
export function clampAimPoint(origin: Vec2, aim: Vec2, range: number): Vec2 {
  const ox = Number.isFinite(origin.x) ? origin.x : 0;
  const oz = Number.isFinite(origin.z) ? origin.z : 0;
  if (!Number.isFinite(aim.x) || !Number.isFinite(aim.z)) return { x: ox, z: oz };
  if (!Number.isFinite(range) || range <= 0) return { x: ox, z: oz };
  const dx = aim.x - ox;
  const dz = aim.z - oz;
  const dist = Math.hypot(dx, dz);
  if (dist <= range) return { x: aim.x, z: aim.z };
  const k = range / dist;
  return { x: ox + dx * k, z: oz + dz * k };
}

/**
 * Build the renderer preview for a skill, or null for self skills.
 * `origin` is the hero position and `aim` is the raw cursor ground point.
 */
export function buildSkillAimPreview(def: SkillDef, origin: Vec2, aim: Vec2): SkillAimPreview | null {
  const shape = skillAimShape(def);
  if (shape.mode === 'self') return null;
  const target = clampAimPoint(origin, aim, shape.range);
  return {
    mode: shape.mode,
    color: shape.color,
    range: shape.range,
    radius: shape.radius,
    showAoe: shape.showAoe,
    origin: { x: origin.x, z: origin.z },
    target,
  };
}
