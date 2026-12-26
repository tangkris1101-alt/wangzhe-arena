import type { Vec2 } from './types';

export const TAU = Math.PI * 2;

export function vec(x: number, z: number): Vec2 {
  return { x, z };
}

export function add(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x + b.x, z: a.z + b.z };
}

export function sub(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, z: a.z - b.z };
}

export function scale(a: Vec2, s: number): Vec2 {
  return { x: a.x * s, z: a.z * s };
}

export function length(a: Vec2): number {
  return Math.hypot(a.x, a.z);
}

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function distanceSq(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return dx * dx + dz * dz;
}

export function normalize(a: Vec2): Vec2 {
  const len = Math.hypot(a.x, a.z);
  if (len < 1e-8) return { x: 0, z: 0 };
  return { x: a.x / len, z: a.z / len };
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpVec(a: Vec2, b: Vec2, t: number): Vec2 {
  return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t) };
}

export function angleOf(dir: Vec2): number {
  return Math.atan2(dir.z, dir.x);
}

export function dirFromAngle(angle: number): Vec2 {
  return { x: Math.cos(angle), z: Math.sin(angle) };
}

export function rotate(a: Vec2, angle: number): Vec2 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: a.x * c - a.z * s, z: a.x * s + a.z * c };
}

export function dot(a: Vec2, b: Vec2): number {
  return a.x * b.x + a.z * b.z;
}

export function cross(a: Vec2, b: Vec2): number {
  return a.x * b.z - a.z * b.x;
}

export function clampToRange(origin: Vec2, target: Vec2, maxRange: number): Vec2 {
  const d = sub(target, origin);
  const len = length(d);
  if (len <= maxRange || len < 1e-8) return { x: target.x, z: target.z };
  return add(origin, scale(d, maxRange / len));
}

export function distToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const ab = sub(b, a);
  const ap = sub(p, a);
  const denom = dot(ab, ab);
  if (denom < 1e-8) return distance(p, a);
  const t = clamp01(dot(ap, ab) / denom);
  return distance(p, add(a, scale(ab, t)));
}

export function distToPolyline(p: Vec2, points: Vec2[]): number {
  let best = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    best = Math.min(best, distToSegment(p, points[i], points[i + 1]));
  }
  return best;
}

export function pointOnPolyline(points: Vec2[], t: number): Vec2 {
  if (points.length === 0) return { x: 0, z: 0 };
  if (points.length === 1) return { ...points[0] };
  let total = 0;
  const segs: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const d = distance(points[i], points[i + 1]);
    segs.push(d);
    total += d;
  }
  let target = clamp01(t) * total;
  for (let i = 0; i < segs.length; i++) {
    if (target <= segs[i] || i === segs.length - 1) {
      const local = segs[i] < 1e-8 ? 0 : target / segs[i];
      return lerpVec(points[i], points[i + 1], clamp01(local));
    }
    target -= segs[i];
  }
  return { ...points[points.length - 1] };
}

export function nearestPointOnPolyline(p: Vec2, points: Vec2[]): { point: Vec2; index: number; distance: number } {
  let best = { point: points[0] ?? { x: 0, z: 0 }, index: 0, distance: Infinity };
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const ab = sub(b, a);
    const denom = dot(ab, ab);
    const t = denom < 1e-8 ? 0 : clamp01(dot(sub(p, a), ab) / denom);
    const point = add(a, scale(ab, t));
    const d = distance(p, point);
    if (d < best.distance) best = { point, index: i, distance: d };
  }
  return best;
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function formatNumber(n: number): string {
  if (n >= 10000) return `${(n / 10000).toFixed(1)}万`;
  return String(Math.round(n));
}
