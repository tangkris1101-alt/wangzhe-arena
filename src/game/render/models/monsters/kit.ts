/**
 * Shared procedural modelling toolkit for the neutral monsters, bosses and
 * base crystals. Everything here is deterministic (seeded) and pure geometry /
 * material construction — no DOM, no canvas textures, no per-frame allocation.
 *
 * Convention: +Y is up, +Z is the model's forward direction and the origin is
 * on the ground at the centre of the footprint / base.
 */
import * as THREE from 'three';
import {
  createBasicGlowMaterial,
  createGlowMaterial,
  createPBRMaterial,
  type PBRMaterialOptions,
} from '../materials';

export type Vec3 = [number, number, number];

export const TAU = Math.PI * 2;
export const PI = Math.PI;

/* ------------------------------------------------------------------ */
/* Scalar helpers                                                      */
/* ------------------------------------------------------------------ */

export const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
export const clamp01 = (v: number): number => clamp(v, 0, 1);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const easeOutCubic = (t: number): number => 1 - Math.pow(1 - clamp01(t), 3);
export const easeInCubic = (t: number): number => Math.pow(clamp01(t), 3);
export const easeInOutCubic = (t: number): number => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
export const easeOutBack = (t: number, s = 1.7): number => {
  const x = clamp01(t);
  return 1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2);
};
/** Smooth 0 → 1 → 0 window inside [a, b]; zero outside. */
export const bell = (x: number, a: number, b: number): number => {
  if (x <= a || x >= b) return 0;
  return Math.sin(Math.PI * ((x - a) / (b - a)));
};
/** Deterministic 0..1 hash. */
export const hash01 = (n: number): number => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
};

/** Small fast deterministic PRNG (mulberry32). */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------ */
/* Value noise (smooth, deterministic, position based)                  */
/* ------------------------------------------------------------------ */

function ihash(ix: number, iy: number, iz: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(iz, 1440662683) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Trilinear value noise in [-1, 1]. */
export function valueNoise(x: number, y: number, z: number, seed = 0): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const z0 = Math.floor(z);
  const fx = x - x0;
  const fy = y - y0;
  const fz = z - z0;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);
  const c000 = ihash(x0, y0, z0, seed);
  const c100 = ihash(x0 + 1, y0, z0, seed);
  const c010 = ihash(x0, y0 + 1, z0, seed);
  const c110 = ihash(x0 + 1, y0 + 1, z0, seed);
  const c001 = ihash(x0, y0, z0 + 1, seed);
  const c101 = ihash(x0 + 1, y0, z0 + 1, seed);
  const c011 = ihash(x0, y0 + 1, z0 + 1, seed);
  const c111 = ihash(x0 + 1, y0 + 1, z0 + 1, seed);
  const x00 = lerp(c000, c100, ux);
  const x10 = lerp(c010, c110, ux);
  const x01 = lerp(c001, c101, ux);
  const x11 = lerp(c011, c111, ux);
  return lerp(lerp(x00, x10, uy), lerp(x01, x11, uy), uz) * 2 - 1;
}

/* ------------------------------------------------------------------ */
/* Geometry transforms / merging / vertex painting                      */
/* ------------------------------------------------------------------ */

const _euler = new THREE.Euler();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _mat = new THREE.Matrix4();

/** Apply position / XYZ euler rotation / uniform-or-vector scale in place. */
export function place<T extends THREE.BufferGeometry>(
  geo: T,
  pos: Vec3 = [0, 0, 0],
  rot: Vec3 = [0, 0, 0],
  scale: Vec3 | number = 1,
): T {
  _euler.set(rot[0], rot[1], rot[2], 'XYZ');
  _quat.setFromEuler(_euler);
  _pos.set(pos[0], pos[1], pos[2]);
  if (typeof scale === 'number') _scale.set(scale, scale, scale);
  else _scale.set(scale[0], scale[1], scale[2]);
  _mat.compose(_pos, _quat, _scale);
  geo.applyMatrix4(_mat);
  return geo;
}

export type PaintColor = THREE.ColorRepresentation | THREE.Color;
export type PaintFn = (x: number, y: number, z: number) => PaintColor;

/** Attach (or replace) a vertex colour attribute; colours are converted to linear. */
export function paint<T extends THREE.BufferGeometry>(geo: T, color: PaintColor | PaintFn): T {
  const pos = geo.attributes.position;
  const arr = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const fn = typeof color === 'function' ? color : null;
  if (!fn) c.set(color as THREE.ColorRepresentation);
  for (let i = 0; i < pos.count; i++) {
    if (fn) c.set(fn(pos.getX(i), pos.getY(i), pos.getZ(i)) as THREE.ColorRepresentation);
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

/** Sample a [t, colour] gradient list (t clamped to 0..1). */
export function sampleGradient(stops: [number, THREE.ColorRepresentation][], t: number): THREE.Color {
  const x = clamp01(t);
  let a = stops[0];
  let b = stops[stops.length - 1];
  for (let i = 0; i < stops.length - 1; i++) {
    if (x >= stops[i][0] && x <= stops[i + 1][0]) {
      a = stops[i];
      b = stops[i + 1];
      break;
    }
  }
  const span = b[0] - a[0] || 1;
  return new THREE.Color(a[1]).lerp(new THREE.Color(b[1]), clamp01((x - a[0]) / span));
}

/** Paint a vertical gradient over [minY, maxY] with stops in 0..1. */
export function paintGradientY<T extends THREE.BufferGeometry>(
  geo: T,
  minY: number,
  maxY: number,
  stops: [number, THREE.ColorRepresentation][],
): T {
  const span = maxY - minY || 1;
  return paint(geo, (_x, y) => sampleGradient(stops, (y - minY) / span));
}

/** Paint a vertical gradient stretched over the geometry's current bounding box. */
export function paintBoundsGradientY<T extends THREE.BufferGeometry>(
  geo: T,
  stops: [number, THREE.ColorRepresentation][],
): T {
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  if (!bb) return geo;
  return paintGradientY(geo, bb.min.y, bb.max.y, stops);
}

/** Merge geometries (indexed or not) into a single non-indexed geometry. Keeps vertex colours. */
export function mergeGeo(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  let total = 0;
  let hasColor = false;
  for (const src of geos) {
    if (!src.attributes.normal) src.computeVertexNormals();
    const g = src.index ? src.toNonIndexed() : src;
    if (g.attributes.color) hasColor = true;
    parts.push(g);
    total += g.attributes.position.count;
  }
  const positions = new Float32Array(total * 3);
  const normals = new Float32Array(total * 3);
  const colors = hasColor ? new Float32Array(total * 3) : null;
  let offset = 0;
  for (const g of parts) {
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const c = g.attributes.color;
    for (let i = 0; i < p.count; i++) {
      const o = offset + i;
      positions[o * 3] = p.getX(i);
      positions[o * 3 + 1] = p.getY(i);
      positions[o * 3 + 2] = p.getZ(i);
      if (n) {
        normals[o * 3] = n.getX(i);
        normals[o * 3 + 1] = n.getY(i);
        normals[o * 3 + 2] = n.getZ(i);
      }
      if (colors) {
        if (c) {
          colors[o * 3] = c.getX(i);
          colors[o * 3 + 1] = c.getY(i);
          colors[o * 3 + 2] = c.getZ(i);
        } else {
          colors[o * 3] = 1;
          colors[o * 3 + 1] = 1;
          colors[o * 3 + 2] = 1;
        }
      }
    }
    offset += p.count;
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (colors) merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

/* ------------------------------------------------------------------ */
/* Materials                                                           */
/* ------------------------------------------------------------------ */

/** Canonical rim-light presets so shaders are shared between models. */
export const RIM = {
  cool: { rimColor: '#9fd8ff', rimIntensity: 0.35, rimPower: 2.6 },
  warm: { rimColor: '#ffd08a', rimIntensity: 0.35, rimPower: 2.6 },
  violet: { rimColor: '#c3a6ff', rimIntensity: 0.4, rimPower: 2.6 },
  neutral: { rimColor: '#ffffff', rimIntensity: 0.25, rimPower: 2.6 },
  none: { rimIntensity: 0 },
} as const;

/** Standard PBR material with our preferred defaults. */
export function pbr(options: PBRMaterialOptions = {}): THREE.MeshStandardMaterial {
  return createPBRMaterial({ roughness: 0.62, metalness: 0.18, ...options });
}

/** Vertex-coloured PBR material (colour must be white; per-vertex colours supply albedo). */
export function vcPbr(options: PBRMaterialOptions = {}): THREE.MeshStandardMaterial {
  const mat = createPBRMaterial({ roughness: 0.55, metalness: 0.15, color: '#ffffff', ...options });
  mat.vertexColors = true;
  return mat;
}

/** Emissive standard material (hot cores, eyes, lava, runes). */
export function glowMat(color: THREE.ColorRepresentation, intensity = 2.0): THREE.MeshStandardMaterial {
  return createGlowMaterial(color, intensity);
}

/** Additive unlit glow material (halos, rings, beams, sparks). */
export function additiveMat(
  color: THREE.ColorRepresentation = '#ffffff',
  opacity = 1,
  options: { vertexColors?: boolean; side?: THREE.Side } = {},
): THREE.MeshBasicMaterial {
  const mat = createBasicGlowMaterial(color, opacity, THREE.AdditiveBlending);
  mat.side = options.side ?? THREE.DoubleSide;
  mat.fog = false;
  if (options.vertexColors) {
    mat.vertexColors = true;
    mat.color.set('#ffffff');
  }
  return mat;
}

/** Unlit vertex-coloured material for painted flames / hot gradients. */
export function hotMat(options: { opacity?: number; depthWrite?: boolean; side?: THREE.Side } = {}): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: '#ffffff',
    vertexColors: true,
    transparent: (options.opacity ?? 1) < 1,
    opacity: options.opacity ?? 1,
    depthWrite: options.depthWrite ?? true,
    side: options.side ?? THREE.FrontSide,
    toneMapped: false,
    fog: false,
  });
}

/* ------------------------------------------------------------------ */
/* Mesh helpers                                                        */
/* ------------------------------------------------------------------ */

export interface MeshOptions {
  /** Cast shadows (default true). Glow/FX meshes should pass false. */
  shadow?: boolean;
  receive?: boolean;
  name?: string;
  renderOrder?: number;
  frustumCulled?: boolean;
}

export function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, options: MeshOptions = {}): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = options.shadow ?? true;
  m.receiveShadow = options.receive ?? false;
  if (options.name) m.name = options.name;
  if (options.renderOrder !== undefined) m.renderOrder = options.renderOrder;
  if (options.frustumCulled !== undefined) m.frustumCulled = options.frustumCulled;
  return m;
}

/** Small glowing orb: emissive core + additive halo shell. */
export function makeGlowOrb(
  radius: number,
  core: THREE.Material,
  halo: THREE.Material,
  haloScale = 2.1,
  segments = 16,
): THREE.Group {
  const g = new THREE.Group();
  const coreMesh = mesh(new THREE.SphereGeometry(radius, segments, Math.max(8, Math.round(segments * 0.62))), core, {
    shadow: false,
    name: 'orb-core',
  });
  const haloMesh = mesh(
    new THREE.SphereGeometry(radius * haloScale, Math.max(10, segments - 2), 10),
    halo,
    { shadow: false, name: 'orb-halo', renderOrder: 3 },
  );
  g.add(coreMesh, haloMesh);
  return g;
}

/* ------------------------------------------------------------------ */
/* Primitive builders                                                  */
/* ------------------------------------------------------------------ */

/**
 * Faceted cut-gem / crystal column. Base tip at y=0, top tip at y=height.
 * Flat-shaded with deterministic per-side asymmetry so every crystal is unique.
 */
export interface GemOptions {
  radius?: number;
  height?: number;
  sides?: number;
  /** Fraction of height taken by the lower point. */
  bottomTip?: number;
  /** Fraction of height taken by the upper point. */
  topTip?: number;
  /** Height fraction of the widest shoulder. */
  shoulder?: number;
  twist?: number;
  irregular?: number;
  seed?: number;
}

export function gemGeo(options: GemOptions = {}): THREE.BufferGeometry {
  const radius = options.radius ?? 0.5;
  const height = options.height ?? 1.6;
  const sides = Math.max(4, Math.round(options.sides ?? 6));
  const bottomTip = options.bottomTip ?? 0.16;
  const shoulder = clamp(options.shoulder ?? 0.6, bottomTip + 0.08, 0.94);
  const twist = options.twist ?? 0;
  const irregular = options.irregular ?? 0.12;
  const rng = createRng((options.seed ?? 1) * 7919 + 17);
  const sideFactor: number[] = [];
  for (let j = 0; j < sides; j++) sideFactor.push(1 + (rng() * 2 - 1) * irregular);

  const lowerMid = bottomTip + (shoulder - bottomTip) * 0.55;
  const upperShoulder = shoulder + (1 - shoulder) * 0.22;
  const upperMid = upperShoulder + (1 - upperShoulder) * 0.5;
  const profile: [number, number][] = [
    [0.0, 0.035],
    [bottomTip * 0.58, 0.6],
    [bottomTip, 0.965],
    [lowerMid, 1.0],
    [upperShoulder, 0.85],
    [upperMid, 0.5],
    [1.0, 0.025],
  ];

  const rings: THREE.Vector3[][] = [];
  for (const [t, rf] of profile) {
    const ring: THREE.Vector3[] = [];
    const y = t * height;
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * TAU + twist * (t - 0.5);
      const r = radius * rf * sideFactor[j];
      ring.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    rings.push(ring);
  }

  const positions: number[] = [];
  const push = (p: THREE.Vector3): void => {
    positions.push(p.x, p.y, p.z);
  };
  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[i];
    const r1 = rings[i + 1];
    for (let j = 0; j < sides; j++) {
      const jn = (j + 1) % sides;
      const a = r0[j];
      const b = r1[j];
      const c = r1[jn];
      const d = r0[jn];
      if ((i + j) % 2 === 0) {
        push(a);
        push(b);
        push(d);
        push(b);
        push(c);
        push(d);
      } else {
        push(a);
        push(b);
        push(c);
        push(a);
        push(c);
        push(d);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/** Faceted, noise-displaced rock (flat shaded). */
export function rockGeo(
  radius = 1,
  detail = 1,
  seed = 1,
  squash: Vec3 = [1, 1, 1],
  rough = 0.24,
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;
    const n1 = valueNoise(nx * 1.7 + seed * 3.13, ny * 1.7 - seed * 1.71, nz * 1.7 + seed * 0.93, seed);
    const n2 = valueNoise(nx * 3.4 - seed * 0.77, ny * 3.4 + seed * 2.31, nz * 3.4 - seed * 1.19, seed + 7);
    const f = 1 + rough * (n1 * 0.8 + n2 * 0.35);
    pos.setXYZ(i, nx * len * f * squash[0], ny * len * f * squash[1], nz * len * f * squash[2]);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/** Smooth noise-displaced organic blob (indexed, smooth normals). */
export function blobGeo(
  radius = 1,
  widthSegments = 24,
  heightSegments = 16,
  noise = 0.06,
  seed = 1,
  squash: Vec3 = [1, 1, 1],
  frequency = 1.6,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, widthSegments, heightSegments);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;
    const n1 = valueNoise(nx * frequency + seed * 2.17, ny * frequency - seed * 1.33, nz * frequency + seed * 0.71, seed);
    const n2 = valueNoise(nx * frequency * 2.3 - seed, ny * frequency * 2.3 + seed * 0.5, nz * frequency * 2.3 + seed * 1.9, seed + 3);
    const f = 1 + noise * (n1 * 0.8 + n2 * 0.35);
    pos.setXYZ(i, nx * len * f * squash[0], ny * len * f * squash[1], nz * len * f * squash[2]);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export type RadiusFn = (t: number) => number | [number, number];

/** Radius profile with an optional mid bulge. */
export function radiusProfile(r0: number, rMid: number, r1: number, midAt = 0.5): (t: number) => number {
  return (t: number) => {
    if (t <= midAt) return lerp(r0, rMid, smoothstep(0, midAt, t));
    return lerp(rMid, r1, smoothstep(midAt, 1, t));
  };
}

export interface TubeOptions {
  segments?: number;
  radial?: number;
  closed?: boolean;
  tension?: number;
  /** Elliptical cross-section: [scale along normal, scale along binormal]. */
  flatten?: [number, number];
}

/**
 * Tapered tube swept along a Catmull-Rom curve. End radii should approach 0
 * for pointed tips (horns, claws, tails, flame plumes, limbs).
 */
export function tubeGeo(
  points: Vec3[] | THREE.Curve<THREE.Vector3>,
  radiusFn: RadiusFn,
  options: TubeOptions = {},
): THREE.BufferGeometry {
  const isCurve = points instanceof THREE.Curve;
  const closed = options.closed ?? false;
  const curve = isCurve
    ? points
    : new THREE.CatmullRomCurve3(
        points.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
        closed,
        'catmullrom',
        options.tension ?? 0.5,
      );
  const segments = Math.max(2, Math.round(options.segments ?? 22));
  const radial = Math.max(3, Math.round(options.radial ?? 10));
  const frames = curve.computeFrenetFrames(segments, closed);
  const flat = options.flatten ?? [1, 1];
  const count = (segments + 1) * radial;
  const positions = new Float32Array(count * 3);
  const center = new THREE.Vector3();
  let v = 0;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const u = closed && i === segments ? 0 : Math.min(0.999999, t);
    curve.getPointAt(u, center);
    const n = frames.normals[i];
    const b = frames.binormals[i];
    const rr = radiusFn(t);
    const rn = (Array.isArray(rr) ? rr[0] : rr) * flat[0];
    const rb = (Array.isArray(rr) ? rr[1] : rr) * flat[1];
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * TAU;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      positions[v++] = center.x + n.x * ca * rn + b.x * sa * rb;
      positions[v++] = center.y + n.y * ca * rn + b.y * sa * rb;
      positions[v++] = center.z + n.z * ca * rn + b.z * sa * rb;
    }
  }
  const indices: number[] = [];
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < radial; j++) {
      const jn = (j + 1) % radial;
      const a = i * radial + j;
      const b = (i + 1) * radial + j;
      const c = (i + 1) * radial + jn;
      const d = i * radial + jn;
      indices.push(a, b, d, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/** Flat ring lying in the XZ plane facing +Y. */
export function ringGeo(inner: number, outer: number, thetaSegments = 56, phiSegments = 1): THREE.BufferGeometry {
  const geo = new THREE.RingGeometry(Math.max(0.0001, inner), outer, thetaSegments, phiSegments);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/** Paint a radial gradient across an XZ-plane ring / disc (r0 → r1). */
export function paintRadial<T extends THREE.BufferGeometry>(
  geo: T,
  r0: number,
  r1: number,
  stops: [number, THREE.ColorRepresentation][],
): T {
  const span = r1 - r0 || 1;
  return paint(geo, (x, _y, z) => sampleGradient(stops, (Math.hypot(x, z) - r0) / span));
}

/** Ring of small flat dashes (rune ticks) in the XZ plane. */
export function dashesGeo(options: {
  count: number;
  radius: number;
  length: number;
  width?: number;
  thickness?: number;
  y?: number;
  arc?: number;
  offset?: number;
  longEvery?: number;
  longScale?: number;
}): THREE.BufferGeometry {
  const {
    count,
    radius,
    length,
    width = 0.08,
    thickness = 0.03,
    y = 0,
    arc = TAU,
    offset = 0,
    longEvery = 0,
    longScale = 1.8,
  } = options;
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < count; i++) {
    const a = offset + (i / count) * arc;
    const len = longEvery > 0 && i % longEvery === 0 ? length * longScale : length;
    const box = new THREE.BoxGeometry(len, thickness, width);
    place(box, [Math.cos(a) * radius, y, Math.sin(a) * radius], [0, -(a + Math.PI / 2), 0], 1);
    parts.push(box);
  }
  return mergeGeo(parts);
}

/** Angular glyph strokes on a normalised [-0.7, 0.7] × [-1, 1] grid. */
const RUNE_STROKES: [number, number, number, number][][] = [
  [
    [-0.55, 0.85, 0.55, 0.85],
    [0, 0.85, 0, -0.7],
    [-0.5, 0.15, 0.5, 0.15],
    [0, -0.7, 0.5, -0.95],
  ],
  [
    [-0.55, 0.9, -0.55, -0.4],
    [-0.55, 0.35, 0.55, 0.75],
    [0.55, 0.75, 0.55, -0.85],
    [-0.2, -0.85, 0.55, -0.85],
  ],
  [
    [0, 0.95, 0.6, 0.35],
    [0.6, 0.35, 0, -0.25],
    [0, -0.25, -0.6, 0.35],
    [-0.6, 0.35, 0, 0.95],
    [0, 0.1, 0, -0.95],
  ],
  [
    [-0.6, 0.8, 0.6, 0.8],
    [-0.6, 0.8, -0.6, -0.8],
    [0.6, 0.8, 0.6, -0.8],
    [-0.6, -0.8, 0.6, -0.8],
    [-0.25, 0.35, 0.25, -0.35],
  ],
  [
    [0, 0.95, 0, -0.9],
    [-0.6, 0.45, 0.6, 0.45],
    [-0.5, -0.35, 0, -0.9],
    [0.5, -0.35, 0, -0.9],
  ],
  [
    [-0.6, 0.9, 0.6, 0.9],
    [0.6, 0.9, 0, 0.1],
    [0, 0.1, -0.6, 0.9],
    [0, 0.1, 0, -0.95],
    [-0.45, -0.55, 0.45, -0.55],
  ],
  [
    [-0.55, 0.9, -0.55, -0.9],
    [-0.55, 0.5, 0.55, 0.9],
    [0.55, 0.9, 0.55, 0.05],
    [0.55, 0.05, -0.3, -0.5],
    [-0.3, -0.5, -0.3, -0.9],
  ],
  [
    [0.5, 0.95, -0.5, 0.4],
    [-0.5, 0.4, 0.5, -0.15],
    [0.5, -0.15, -0.5, -0.9],
    [-0.6, 0.1, 0.6, 0.1],
  ],
  [
    [-0.6, 0.9, 0, 0.35],
    [0, 0.35, 0.6, 0.9],
    [0, 0.35, 0, -0.9],
    [-0.4, -0.45, 0.4, -0.45],
    [0.4, -0.45, 0.4, -0.9],
  ],
  [
    [-0.6, 0.85, 0.6, 0.85],
    [-0.6, 0.85, 0, -0.1],
    [0.6, 0.85, 0, -0.1],
    [0, -0.1, 0, -0.9],
    [-0.4, -0.55, 0.4, -0.55],
  ],
];

/** Build one flat angular glyph (facing +Y after rotation) centred at the origin. */
export function runeGlyphGeo(seed: number, size: number, thickness = 0.035, barWidth = 0.075): THREE.BufferGeometry {
  const pattern = RUNE_STROKES[Math.abs(Math.floor(seed)) % RUNE_STROKES.length];
  const parts: THREE.BufferGeometry[] = [];
  for (const [x1, y1, x2, y2] of pattern) {
    const dx = (x2 - x1) * size * 0.5;
    const dy = (y2 - y1) * size * 0.5;
    const len = Math.hypot(dx, dy);
    const bar = new THREE.BoxGeometry(len + barWidth * size, barWidth * size, thickness);
    const ang = Math.atan2(dy, dx);
    bar.rotateZ(ang);
    bar.translate(((x1 + x2) / 2) * size * 0.5, ((y1 + y2) / 2) * size * 0.5, 0);
    parts.push(bar);
  }
  return mergeGeo(parts);
}

/**
 * Ring of flat runes in the XZ plane, each glyph pointing outward from the centre.
 * Returns merged geometry so a whole rune circle costs a single draw call.
 */
export function runeRingGeo(options: {
  count: number;
  radius: number;
  size: number;
  y?: number;
  seed?: number;
  offset?: number;
  thickness?: number;
  barWidth?: number;
  arc?: number;
}): THREE.BufferGeometry {
  const { count, radius, size, y = 0, seed = 1, offset = 0, thickness = 0.035, barWidth = 0.075, arc = TAU } = options;
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < count; i++) {
    const a = offset + (i / count) * arc;
    const glyph = runeGlyphGeo(seed + i * 3, size, thickness, barWidth);
    glyph.rotateX(-Math.PI / 2);
    glyph.rotateY(-(a + Math.PI / 2));
    glyph.translate(Math.cos(a) * radius, y, Math.sin(a) * radius);
    parts.push(glyph);
  }
  return mergeGeo(parts);
}

/** Extrude a 2D shape (centred on Z=0) with a small bevel. */
export function extrudeShapeGeo(
  shape: THREE.Shape,
  depth: number,
  bevel = 0.025,
  curveSegments = 10,
): THREE.BufferGeometry {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    steps: 1,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
    curveSegments,
  });
  geo.translate(0, 0, -depth / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Triangle count of a geometry (index aware). */
export function triangleCount(geo: THREE.BufferGeometry): number {
  if (geo.index) return Math.floor(geo.index.count / 3);
  const pos = geo.attributes.position;
  return pos ? Math.floor(pos.count / 3) : 0;
}

/** Total triangles rendered under an object (including instanced instances). */
export function countTriangles(root: THREE.Object3D): number {
  let total = 0;
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    const tris = triangleCount(m.geometry);
    const inst = m as THREE.InstancedMesh;
    total += tris * (inst.isInstancedMesh ? inst.count : 1);
  });
  return total;
}

/** Make a seeded random [min, max] helper. */
export function range(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min);
}
