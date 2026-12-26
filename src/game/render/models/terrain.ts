import * as THREE from 'three';
import { QUALITY_PRESETS, type QualityLevel } from '../../data/constants';
import {
  BASES,
  BOSS_PITS,
  CAMP_DEFS,
  LANES,
  LANE_WIDTH,
  OBSTACLES,
  TOWER_DEFS,
} from '../../data/map';
import { nearestPointOnPolyline } from '../../sim/math';
import { mulberry32 } from '../../sim/rng';
import {
  createCanvasTexture,
  createGlowTexture,
  createPBRMaterial,
  disposeObject3D,
} from './materials';

/* -------------------------------------------------------------------------------------------------
 * 王者峡谷 · 重燃 — terrain layer
 * Ground, river water shader, stone lanes, bridges, base platforms, tower pads, camp clearings,
 * boss pits. All art is procedural (canvas textures + generated geometry).
 * ----------------------------------------------------------------------------------------------- */

export const TAU = Math.PI * 2;
export const GROUND_HALF = 88;
export const BASE_PLATFORM_RADIUS = 15.0;
export const SUN_DIRECTION = new THREE.Vector3(-0.55, 0.74, 0.39).normalize();

export interface WorldLayer {
  group: THREE.Group;
  update(dt: number, time: number): void;
  dispose(): void;
}

export interface PartSpec {
  geometry: THREE.BufferGeometry;
  matrix?: THREE.Matrix4;
  color?: THREE.Color;
}

export interface TeamArt {
  stoneA: string;
  stoneB: string;
  stoneC: string;
  enamel: string;
  enamelDark: string;
  gold: string;
  edge: string;
  pale: string;
  glowHex: number;
  primaryHex: number;
  secondaryHex: number;
}

export const TEAM_ART: Record<'blue' | 'red', TeamArt> = {
  blue: {
    stoneA: '#5e7392',
    stoneB: '#4b5e7c',
    stoneC: '#7c94b4',
    enamel: '#2e63bd',
    enamelDark: '#1a3b80',
    gold: '#f3cd82',
    edge: '#34435d',
    pale: '#d3dfea',
    glowHex: 0x5fd8ff,
    primaryHex: 0x3b8cff,
    secondaryHex: 0x7fe7ff,
  },
  red: {
    stoneA: '#8b6359',
    stoneB: '#74504a',
    stoneC: '#a87d70',
    enamel: '#b53a31',
    enamelDark: '#6d201d',
    gold: '#ffd18a',
    edge: '#4e332e',
    pale: '#efdacd',
    glowHex: 0xff8a52,
    primaryHex: 0xff5d5d,
    secondaryHex: 0xffb36b,
  },
};

export interface BossTheme {
  id: 'overlord' | 'tyrant';
  primary: number;
  secondary: number;
  glow: number;
  pool: number;
  cssPrimary: string;
  cssSecondary: string;
  cssGlow: string;
  cssBanner: [string, string, string];
}

export const BOSS_THEMES: Record<'overlord' | 'tyrant', BossTheme> = {
  overlord: {
    id: 'overlord',
    primary: 0x8a63ff,
    secondary: 0x5fe3ff,
    glow: 0x9c7bff,
    pool: 0x6b62ff,
    cssPrimary: '#8a63ff',
    cssSecondary: '#5fe3ff',
    cssGlow: '#b9a4ff',
    cssBanner: ['#2a2161', '#5b43c9', '#7fe6ff'],
  },
  tyrant: {
    id: 'tyrant',
    primary: 0xff5638,
    secondary: 0xffb347,
    glow: 0xff8342,
    pool: 0xff6b35,
    cssPrimary: '#ff5638',
    cssSecondary: '#ffb347',
    cssGlow: '#ffb37a',
    cssBanner: ['#4d1712', '#b33222', '#ffd27a'],
  },
};

/* -------------------------------------------------------------------------------------------------
 * Small math / noise helpers
 * ----------------------------------------------------------------------------------------------- */

export function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function hash2(ix: number, iz: number, seed = 0): number {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function valueNoise2(x: number, z: number, seed = 0): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2(x: number, z: number, octaves = 3, seed = 0): number {
  let v = 0;
  let amp = 0.5;
  let norm = 0;
  let px = x;
  let pz = z;
  for (let i = 0; i < octaves; i++) {
    v += amp * valueNoise2(px, pz, seed + i * 17);
    norm += amp;
    px = px * 2.03 + 13.1;
    pz = pz * 2.03 - 7.7;
    amp *= 0.5;
  }
  return v / norm;
}

/* -------------------------------------------------------------------------------------------------
 * Geometry helpers
 * ----------------------------------------------------------------------------------------------- */

export function composeMatrix(
  x: number,
  y: number,
  z: number,
  ry = 0,
  sx = 1,
  sy = sx,
  sz = sx,
  rx = 0,
  rz = 0,
): THREE.Matrix4 {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
}

export function makePart(
  geometry: THREE.BufferGeometry,
  x = 0,
  y = 0,
  z = 0,
  ry = 0,
  scale: number | [number, number, number] = 1,
  color?: THREE.ColorRepresentation,
  rx = 0,
  rz = 0,
): PartSpec {
  const [sx, sy, sz] = typeof scale === 'number' ? [scale, scale, scale] : scale;
  return {
    geometry,
    matrix: composeMatrix(x, y, z, ry, sx, sy, sz, rx, rz),
    color: color !== undefined ? new THREE.Color(color) : undefined,
  };
}

/**
 * Merge arbitrary transformed geometries into one non-indexed BufferGeometry, preserving
 * uv, normals and per-part vertex colors (parts without color are filled white).
 */
export function mergeParts(parts: PartSpec[]): THREE.BufferGeometry {
  let total = 0;
  for (const p of parts) {
    const g = p.geometry;
    const count = g.index ? g.index.count : g.attributes.position.count;
    total += count;
  }
  const positions = new Float32Array(total * 3);
  const normals = new Float32Array(total * 3);
  const uvs = new Float32Array(total * 2);
  const colors = new Float32Array(total * 3);
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  let o = 0;
  for (const part of parts) {
    const g = part.geometry;
    const pos = g.attributes.position;
    const nrm = g.attributes.normal;
    const uv = g.attributes.uv;
    const col = g.attributes.color;
    const idx = g.index;
    const count = idx ? idx.count : pos.count;
    const m = part.matrix;
    if (m) nm.getNormalMatrix(m);
    const base = part.color;
    for (let i = 0; i < count; i++) {
      const vi = idx ? idx.getX(i) : i;
      v.fromBufferAttribute(pos, vi);
      if (m) v.applyMatrix4(m);
      positions[(o + i) * 3] = v.x;
      positions[(o + i) * 3 + 1] = v.y;
      positions[(o + i) * 3 + 2] = v.z;
      if (nrm) {
        n.fromBufferAttribute(nrm, vi);
        if (m) n.applyMatrix3(nm).normalize();
      } else {
        n.set(0, 1, 0);
      }
      normals[(o + i) * 3] = n.x;
      normals[(o + i) * 3 + 1] = n.y;
      normals[(o + i) * 3 + 2] = n.z;
      if (uv) {
        uvs[(o + i) * 2] = uv.getX(vi);
        uvs[(o + i) * 2 + 1] = uv.getY(vi);
      }
      let r = 1;
      let gg = 1;
      let b = 1;
      if (base) {
        r = base.r;
        gg = base.g;
        b = base.b;
      }
      if (col) {
        r *= col.getX(vi);
        gg *= col.getY(vi);
        b *= col.getZ(vi);
      }
      colors[(o + i) * 3] = r;
      colors[(o + i) * 3 + 1] = gg;
      colors[(o + i) * 3 + 2] = b;
    }
    o += count;
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

export function buildGeometry(
  positions: number[],
  indices: number[],
  uvs?: number[] | null,
  normals?: number[] | null,
  colors?: number[] | null,
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (normals) geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  if (uvs) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (colors) geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  if (!normals) geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function addMesh(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  opts: { cast?: boolean; receive?: boolean; order?: number; name?: string } = {},
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = opts.cast ?? false;
  mesh.receiveShadow = opts.receive ?? false;
  if (opts.order !== undefined) mesh.renderOrder = opts.order;
  if (opts.name) mesh.name = opts.name;
  parent.add(mesh);
  return mesh;
}

/* -------------------------------------------------------------------------------------------------
 * Terrain height (flat arena bowl, forested rim, outer highlands)
 * ----------------------------------------------------------------------------------------------- */

export function terrainHeight(x: number, z: number): number {
  const e = Math.max(Math.abs(x), Math.abs(z));
  if (e <= 82.5) return 0;
  const t = smoothstep(82.5, 88, e);
  const n = fbm2(x * 0.11 + 7.3, z * 0.11 - 2.1, 3, 5) - 0.5;
  let h = t * (1.35 + n * 0.9 * t);
  if (e > 88) {
    const o = e - 88;
    const slope = smoothstep(0, 100, o);
    const n2 = fbm2(x * 0.028 + 1.7, z * 0.028 + 5.2, 4, 19);
    h += Math.pow(Math.min(1, o / 100), 0.82) * (12 + 9 * slope) + n2 * (2.5 + slope * 12) * Math.min(1, o / 16);
  }
  return h;
}

/* -------------------------------------------------------------------------------------------------
 * River helpers — RIVER_PATH is the diagonal z = x; work in (s, d) river coordinates.
 * ----------------------------------------------------------------------------------------------- */

const INV_SQRT2 = Math.SQRT1_2;

export function riverHalfWidth(s: number): number {
  return 5.45 + 0.55 * Math.sin(s * 0.105 + 0.6) + 0.32 * Math.sin(s * 0.27 + 1.9) + 0.18 * Math.sin(s * 0.52 - 0.4);
}

export function riverCoords(x: number, z: number): { s: number; d: number } {
  return { s: (x + z) * INV_SQRT2, d: (x - z) * INV_SQRT2 };
}

export function riverPoint(s: number, d: number): { x: number; z: number } {
  return { x: (s + d) * INV_SQRT2, z: (s - d) * INV_SQRT2 };
}

/* -------------------------------------------------------------------------------------------------
 * Additive glow batch — camera-facing halo billboards, all in one InstancedMesh.
 * ----------------------------------------------------------------------------------------------- */

interface GlowSpec {
  x: number;
  y: number;
  z: number;
  size: number;
  color: THREE.Color;
  phase: number;
}

const GLOW_VERT = `
attribute float aPhase;
varying vec2 vUvG;
varying vec3 vColorG;
varying float vTw;
void main() {
  vUvG = uv;
  vec3 center = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float size = length(instanceMatrix[0].xyz);
  vec4 mv = modelViewMatrix * vec4(center, 1.0);
  mv.xy += position.xy * size;
  gl_Position = projectionMatrix * mv;
  vColorG = instanceColor;
  vTw = 0.8 + 0.2 * sin(uTime * 2.3 + aPhase);
}
`;

const GLOW_FRAG = `
uniform float uIntensity;
varying vec2 vUvG;
varying vec3 vColorG;
varying float vTw;
void main() {
  vec2 q = vUvG - 0.5;
  float d = length(q) * 2.0;
  float halo = smoothstep(1.0, 0.0, d);
  halo = pow(halo, 2.6);
  float core = smoothstep(0.34, 0.0, d);
  vec3 col = vColorG * (halo * 0.85 + core * 0.7) * uIntensity * vTw;
  gl_FragColor = vec4(col, clamp(halo * 0.9 + core, 0.0, 1.0) * vTw);
  #include <colorspace_fragment>
}
`;

export class GlowBatch {
  private items: GlowSpec[] = [];
  private mesh: THREE.InstancedMesh | null = null;
  private material: THREE.ShaderMaterial | null = null;
  private geometry: THREE.PlaneGeometry | null = null;

  add(x: number, y: number, z: number, size: number, color: THREE.ColorRepresentation, phase = 0): void {
    this.items.push({ x, y, z, size, color: new THREE.Color(color), phase });
  }

  build(intensity = 0.85): THREE.InstancedMesh | null {
    if (this.items.length === 0) return null;
    const n = this.items.length;
    const geo = new THREE.PlaneGeometry(1, 1);
    const phases = new Float32Array(n);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uIntensity: { value: intensity } },
      vertexShader: `uniform float uTime;\n${GLOW_VERT}`,
      fragmentShader: GLOW_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const it = this.items[i];
      p.set(it.x, it.y, it.z);
      s.set(it.size, it.size, it.size);
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, it.color);
      phases[i] = it.phase;
    }
    geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.renderOrder = 14;
    mesh.name = 'glow-halos';
    this.mesh = mesh;
    this.material = mat;
    this.geometry = geo;
    return mesh;
  }

  update(time: number): void {
    if (this.material) this.material.uniforms.uTime.value = time;
  }

  dispose(): void {
    this.geometry?.dispose();
    this.material?.dispose();
  }
}

/* -------------------------------------------------------------------------------------------------
 * Ground light pool batch — additive horizontal radial glows under lanterns / braziers.
 * ----------------------------------------------------------------------------------------------- */

interface PoolSpec {
  x: number;
  z: number;
  size: number;
  color: THREE.Color;
}

export class LightPoolBatch {
  private items: PoolSpec[] = [];
  private mesh: THREE.InstancedMesh | null = null;
  private material: THREE.MeshBasicMaterial | null = null;
  private geometry: THREE.PlaneGeometry | null = null;
  private texture: THREE.Texture | null = null;
  private baseOpacity = 0.4;

  add(x: number, z: number, size: number, color: THREE.ColorRepresentation): void {
    this.items.push({ x, z, size, color: new THREE.Color(color) });
  }

  build(opacity = 0.42): THREE.InstancedMesh | null {
    if (this.items.length === 0) return null;
    this.baseOpacity = opacity;
    const n = this.items.length;
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const tex = createGlowTexture('#ffffff', 128);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const it = this.items[i];
      p.set(it.x, 0.12, it.z);
      s.set(it.size, 1, it.size);
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, it.color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.renderOrder = 2;
    mesh.name = 'light-pools';
    this.mesh = mesh;
    this.material = mat;
    this.geometry = geo;
    this.texture = tex;
    return mesh;
  }

  update(time: number): void {
    if (this.material) this.material.opacity = this.baseOpacity * (0.88 + 0.16 * Math.sin(time * 1.7));
  }

  dispose(): void {
    this.geometry?.dispose();
    this.material?.dispose();
    this.texture?.dispose();
  }
}

/* -------------------------------------------------------------------------------------------------
 * Canvas art helpers
 * ----------------------------------------------------------------------------------------------- */

type Palette3 = [number, number, number];

function mix3(a: Palette3, b: Palette3, t: number): Palette3 {
  const k = clamp(t, 0, 1);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

function ringSector(ctx: CanvasRenderingContext2D, cx: number, cy: number, r0: number, r1: number, a0: number, a1: number): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r1, a0, a1);
  ctx.arc(cx, cy, r0, a1, a0, true);
  ctx.closePath();
}

export function drawRuneGlyph(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  seed: number,
  color: string,
  lineWidth = 3,
  rotation = 0,
): void {
  const r = mulberry32(seed);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(0, size);
  const n = 3 + Math.floor(r() * 2);
  for (let i = 0; i < n; i++) {
    const yy = -size + ((i + 0.5) / n) * 2 * size;
    const dir = i % 2 === 0 ? 1 : -1;
    const len = size * (0.5 + r() * 0.55);
    ctx.moveTo(0, yy);
    ctx.lineTo(dir * len, yy - size * (0.15 + r() * 0.35));
  }
  if (r() > 0.55) {
    ctx.moveTo(-size * 0.55, -size);
    ctx.lineTo(size * 0.55, -size);
  }
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, size * 0.78, Math.max(1, size * 0.12), 0, TAU);
  ctx.fill();
  ctx.restore();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/* -------------------------------------------------------------------------------------------------
 * Procedural textures
 * ----------------------------------------------------------------------------------------------- */

function makeDetailNoiseTexture(): THREE.CanvasTexture {
  const rng = mulberry32(0x51a7);
  const tex = createCanvasTexture(
    (ctx, size) => {
      const img = ctx.createImageData(size, size);
      for (let i = 0; i < size * size; i++) {
        img.data[i * 4] = 70 + Math.floor(rng() * 185);
        img.data[i * 4 + 1] = 70 + Math.floor(rng() * 185);
        img.data[i * 4 + 2] = 70 + Math.floor(rng() * 185);
        img.data[i * 4 + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    },
    256,
    { srgb: false, repeat: [1, 1] },
  );
  return tex;
}

function makeWildTexture(): THREE.CanvasTexture {
  const rng = mulberry32(0x77e1);
  return createCanvasTexture(
    (ctx, size) => {
      const g = ctx.createLinearGradient(0, 0, size, size);
      g.addColorStop(0, '#d6d0be');
      g.addColorStop(0.5, '#c6c1ad');
      g.addColorStop(1, '#d2cbb7');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
      // craggy patches
      for (let i = 0; i < 90; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const w = 18 + rng() * 70;
        const h = 14 + rng() * 54;
        const dark = rng() > 0.45;
        ctx.fillStyle = dark ? `rgba(92,84,68,${0.1 + rng() * 0.16})` : `rgba(255,248,228,${0.08 + rng() * 0.14})`;
        for (let ox = -size; ox <= size; ox += size) {
          for (let oy = -size; oy <= size; oy += size) {
            ctx.beginPath();
            ctx.ellipse(x + ox, y + oy, w, h, rng() * Math.PI, 0, TAU);
            ctx.fill();
          }
        }
      }
      // moss / cracks
      ctx.lineCap = 'round';
      for (let i = 0; i < 70; i++) {
        const x = rng() * size;
        const y = rng() * size;
        ctx.strokeStyle = rng() > 0.5 ? `rgba(84,102,72,${0.16 + rng() * 0.2})` : `rgba(62,56,46,${0.12 + rng() * 0.16})`;
        ctx.lineWidth = 1 + rng() * 2.4;
        ctx.beginPath();
        let px = x;
        let py = y;
        ctx.moveTo(px, py);
        for (let k = 0; k < 4; k++) {
          px += (rng() - 0.5) * 34;
          py += (rng() - 0.3) * 26;
          ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      for (let i = 0; i < 2400; i++) {
        const v = rng();
        ctx.fillStyle = v > 0.5 ? `rgba(255,250,235,${0.05 + rng() * 0.12})` : `rgba(40,38,30,${0.05 + rng() * 0.14})`;
        ctx.fillRect(rng() * size, rng() * size, 1 + rng() * 2, 1 + rng() * 2);
      }
    },
    256,
    { repeat: [1, 1] },
  );
}

export function makeAshlarTexture(): THREE.CanvasTexture {
  const rng = mulberry32(0xa541);
  return createCanvasTexture(
    (ctx, size) => {
      ctx.fillStyle = '#57534a';
      ctx.fillRect(0, 0, size, size);
      const rows = 6;
      const rh = size / rows;
      for (let r = -1; r <= rows; r++) {
        const cols = 3;
        const cw = size / cols;
        const off = r % 2 === 0 ? 0 : cw * 0.5;
        for (let c = -1; c <= cols; c++) {
          const x = c * cw + off + 3;
          const y = r * rh + 3;
          const w = cw - 6;
          const h = rh - 6;
          const lum = 0.82 + rng() * 0.26;
          const rr = Math.floor(184 * lum);
          const gg = Math.floor(176 * lum);
          const bb = Math.floor(162 * lum);
          ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
          ctx.fillRect(x, y, w, h);
          const gr = ctx.createLinearGradient(x, y, x, y + h);
          gr.addColorStop(0, 'rgba(255,248,232,0.24)');
          gr.addColorStop(0.25, 'rgba(255,248,232,0.04)');
          gr.addColorStop(0.8, 'rgba(30,26,22,0.02)');
          gr.addColorStop(1, 'rgba(20,18,16,0.28)');
          ctx.fillStyle = gr;
          ctx.fillRect(x, y, w, h);
          ctx.fillStyle = 'rgba(255,250,236,0.28)';
          ctx.fillRect(x + 2, y + 2, w - 4, 3);
          ctx.fillStyle = 'rgba(20,16,12,0.32)';
          ctx.fillRect(x + 2, y + h - 5, w - 4, 4);
          // chisel marks
          for (let k = 0; k < 7; k++) {
            ctx.fillStyle = rng() > 0.5 ? 'rgba(255,250,236,0.10)' : 'rgba(30,26,20,0.12)';
            ctx.fillRect(x + rng() * (w - 20), y + rng() * (h - 8), 8 + rng() * 22, 2);
          }
        }
      }
      // weather / moss streaks
      for (let i = 0; i < 46; i++) {
        const x = rng() * size;
        const y = rng() * size;
        ctx.fillStyle = rng() > 0.55 ? `rgba(70,92,58,${0.05 + rng() * 0.12})` : `rgba(40,36,30,${0.04 + rng() * 0.1})`;
        const w = 6 + rng() * 26;
        ctx.beginPath();
        ctx.ellipse(x, y, w, w * 0.5, rng() * Math.PI, 0, TAU);
        ctx.fill();
      }
      for (let i = 0; i < 1800; i++) {
        ctx.fillStyle = rng() > 0.5 ? `rgba(255,250,238,${rng() * 0.14})` : `rgba(24,20,16,${rng() * 0.16})`;
        ctx.fillRect(rng() * size, rng() * size, 1 + rng() * 2, 1 + rng() * 2);
      }
    },
    512,
    { repeat: [1, 1] },
  );
}

function makeLaneTexture(): THREE.CanvasTexture {
  const rng = mulberry32(0x1a4e);
  return createCanvasTexture(
    (ctx, size) => {
      // mortar / moss bed
      const bed = ctx.createLinearGradient(0, 0, size, 0);
      bed.addColorStop(0, '#4a4d3d');
      bed.addColorStop(0.5, '#5a5a46');
      bed.addColorStop(1, '#474a3b');
      ctx.fillStyle = bed;
      ctx.fillRect(0, 0, size, size);
      const cols = 4;
      const rows = 6;
      const cw = size / cols;
      const rh = size / rows;
      for (let r = -1; r <= rows; r++) {
        const off = r % 2 === 0 ? 0 : cw * 0.5;
        for (let c = -1; c <= cols; c++) {
          const x = c * cw + off + 4;
          const y = r * rh + 4;
          const w = cw - 8;
          const h = rh - 8;
          const lum = 0.82 + rng() * 0.28;
          const warm = rng();
          const rr = Math.floor((172 + warm * 16) * lum);
          const gg = Math.floor((158 + warm * 8) * lum);
          const bb = Math.floor((132 - warm * 6) * lum);
          ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
          roundRect(ctx, x, y, w, h, 9);
          ctx.fill();
          // bevel
          const gr = ctx.createLinearGradient(x, y, x + 14, y + h);
          gr.addColorStop(0, 'rgba(255,248,230,0.34)');
          gr.addColorStop(0.28, 'rgba(255,248,230,0.05)');
          gr.addColorStop(0.78, 'rgba(38,32,24,0.04)');
          gr.addColorStop(1, 'rgba(38,32,24,0.28)');
          ctx.fillStyle = gr;
          roundRect(ctx, x, y, w, h, 9);
          ctx.fill();
          // inner engraved border
          ctx.strokeStyle = 'rgba(60,50,38,0.20)';
          ctx.lineWidth = 2;
          roundRect(ctx, x + 9, y + 9, w - 18, h - 18, 6);
          ctx.stroke();
          // speckles & cracks
          for (let k = 0; k < 9; k++) {
            ctx.fillStyle = rng() > 0.5 ? `rgba(255,248,232,${0.06 + rng() * 0.12})` : `rgba(46,38,28,${0.06 + rng() * 0.14})`;
            ctx.beginPath();
            ctx.ellipse(x + 10 + rng() * (w - 20), y + 10 + rng() * (h - 20), 1 + rng() * 4, 1 + rng() * 2.5, rng() * Math.PI, 0, TAU);
            ctx.fill();
          }
          if (rng() > 0.7) {
            ctx.strokeStyle = 'rgba(48,40,30,0.35)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            let px = x + rng() * w;
            let py = y + 4;
            ctx.moveTo(px, py);
            for (let k = 0; k < 3; k++) {
              px += (rng() - 0.5) * 22;
              py += h * 0.3;
              ctx.lineTo(px, py);
            }
            ctx.stroke();
          }
        }
      }
      // golden inlay dots along the center lane line
      for (let i = 0; i < 6; i++) {
        const y = (i + 0.5) * rh;
        ctx.fillStyle = 'rgba(94,80,52,0.55)';
        ctx.beginPath();
        ctx.ellipse(size * 0.5, y, 8, 8, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(226,196,132,0.75)';
        ctx.beginPath();
        ctx.ellipse(size * 0.5, y, 4.5, 4.5, 0, 0, TAU);
        ctx.fill();
      }
      // moss creeping in joints
      for (let i = 0; i < 120; i++) {
        ctx.fillStyle = `rgba(72,92,56,${0.08 + rng() * 0.2})`;
        ctx.beginPath();
        ctx.ellipse(rng() * size, rng() * size, 3 + rng() * 12, 2 + rng() * 5, rng() * Math.PI, 0, TAU);
        ctx.fill();
      }
    },
    512,
    { repeat: [1, 1] },
  );
}

function makeRiverbedTexture(): THREE.CanvasTexture {
  const rng = mulberry32(0x21fe);
  return createCanvasTexture(
    (ctx, size) => {
      const g = ctx.createLinearGradient(0, 0, size, 0);
      g.addColorStop(0, '#2d5a58');
      g.addColorStop(0.5, '#1d4a52');
      g.addColorStop(1, '#2d5a58');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 260; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const rx = 5 + rng() * 18;
        const ry = rx * (0.45 + rng() * 0.3);
        const cols = ['#5f8478', '#7f9a89', '#49716e', '#94a58f', '#3b6468', '#a7b09a'];
        ctx.fillStyle = cols[Math.floor(rng() * cols.length)];
        ctx.globalAlpha = 0.35 + rng() * 0.4;
        for (let oy = -size; oy <= size; oy += size) {
          ctx.beginPath();
          ctx.ellipse(x, y + oy, rx, ry, rng() * 0.8 - 0.4, 0, TAU);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      // light ripple streaks
      for (let i = 0; i < 60; i++) {
        ctx.strokeStyle = `rgba(190,230,215,${0.06 + rng() * 0.12})`;
        ctx.lineWidth = 1 + rng() * 2.5;
        ctx.beginPath();
        const x = rng() * size;
        const y = rng() * size;
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + 20, y + (rng() - 0.5) * 14, x + 50 + rng() * 60, y + (rng() - 0.5) * 10);
        ctx.stroke();
      }
    },
    512,
    { repeat: [1, 1] },
  );
}

function makeBridgeTexture(): THREE.CanvasTexture {
  const rng = mulberry32(0xb21d);
  return createCanvasTexture(
    (ctx, size) => {
      ctx.fillStyle = '#57503f';
      ctx.fillRect(0, 0, size, size);
      // border bands
      const g = ctx.createLinearGradient(0, 0, size, 0);
      g.addColorStop(0, '#8b7a5c');
      g.addColorStop(0.5, '#b9a47c');
      g.addColorStop(1, '#8b7a5c');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = '#6d6450';
      ctx.fillRect(0, 0, 16, size);
      ctx.fillRect(size - 16, 0, 16, size);
      ctx.fillRect(0, 0, size, 16);
      ctx.fillRect(0, size - 16, size, 16);
      // golden trim lines
      ctx.strokeStyle = 'rgba(245,212,144,0.8)';
      ctx.lineWidth = 5;
      ctx.strokeRect(22, 22, size - 44, size - 44);
      ctx.strokeStyle = 'rgba(64,54,38,0.45)';
      ctx.lineWidth = 3;
      ctx.strokeRect(29, 29, size - 58, size - 58);
      // paving field
      const x0 = 36;
      const y0 = 36;
      const fw = size - 72;
      const fh = size - 72;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, y0, fw, fh);
      ctx.clip();
      ctx.fillStyle = '#5a5343';
      ctx.fillRect(x0, y0, fw, fh);
      const cols = 5;
      const rows = 5;
      const cw = fw / cols;
      const rh = fh / rows;
      for (let r = 0; r < rows; r++) {
        const off = r % 2 === 0 ? 0 : cw * 0.5;
        for (let c = -1; c <= cols; c++) {
          const x = x0 + c * cw + off + 3;
          const y = y0 + r * rh + 3;
          const w = cw - 6;
          const h = rh - 6;
          const lum = 0.84 + rng() * 0.25;
          ctx.fillStyle = `rgb(${Math.floor(192 * lum)},${Math.floor(180 * lum)},${Math.floor(154 * lum)})`;
          roundRect(ctx, x, y, w, h, 8);
          ctx.fill();
          const gr = ctx.createLinearGradient(x, y, x + 12, y + h);
          gr.addColorStop(0, 'rgba(255,248,230,0.3)');
          gr.addColorStop(0.4, 'rgba(255,248,230,0.02)');
          gr.addColorStop(1, 'rgba(30,24,18,0.28)');
          ctx.fillStyle = gr;
          roundRect(ctx, x, y, w, h, 8);
          ctx.fill();
        }
      }
      // center medallion
      const cx = size / 2;
      const cy = size / 2;
      ctx.fillStyle = 'rgba(70,62,48,0.75)';
      ctx.beginPath();
      ctx.arc(cx, cy, 66, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(244,208,138,0.9)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(cx, cy, 62, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(120,220,225,0.75)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, 44, 0, TAU);
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        ctx.strokeStyle = 'rgba(244,208,138,0.85)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 24, cy + Math.sin(a) * 24);
        ctx.lineTo(cx + Math.cos(a) * 58, cy + Math.sin(a) * 58);
        ctx.stroke();
        ctx.fillStyle = 'rgba(140,232,240,0.9)';
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a + Math.PI / 8) * 52, cy + Math.sin(a + Math.PI / 8) * 52, 4, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(244,208,138,0.95)';
      ctx.beginPath();
      ctx.arc(cx, cy, 11, 0, TAU);
      ctx.fill();
      // wear
      for (let i = 0; i < 700; i++) {
        ctx.fillStyle = rng() > 0.5 ? `rgba(255,250,236,${rng() * 0.12})` : `rgba(30,24,18,${rng() * 0.14})`;
        ctx.fillRect(x0 + rng() * fw, y0 + rng() * fh, 1 + rng() * 3, 1 + rng() * 2);
      }
      ctx.restore();
    },
    512,
  );
}

export function makeRuneRingTexture(): THREE.CanvasTexture {
  const rng = mulberry32(0x9a2e);
  return createCanvasTexture(
    (ctx, size) => {
      ctx.clearRect(0, 0, size, size);
      const c = size / 2;
      ctx.lineCap = 'round';
      // outer double ring
      ctx.strokeStyle = '#ffffff';
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 8;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(c, c, size * 0.43, 0, TAU);
      ctx.stroke();
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(c, c, size * 0.375, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(c, c, size * 0.285, 0, TAU);
      ctx.setLineDash([10, 12]);
      ctx.stroke();
      ctx.setLineDash([]);
      // radial glyphs
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        const gx = c + Math.cos(a) * size * 0.34;
        const gy = c + Math.sin(a) * size * 0.34;
        if (i % 3 === 0) {
          ctx.save();
          ctx.translate(gx, gy);
          ctx.rotate(a + Math.PI / 2);
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.moveTo(0, -11);
          ctx.lineTo(8, 0);
          ctx.lineTo(0, 11);
          ctx.lineTo(-8, 0);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        } else {
          drawRuneGlyph(ctx, gx, gy, 9, 500 + i * 7, '#ffffff', 3, a + Math.PI / 2);
        }
      }
      ctx.shadowBlur = 0;
      // tiny orbiting sparkles
      for (let i = 0; i < 16; i++) {
        const a = rng() * TAU;
        const rr = size * (0.3 + rng() * 0.1);
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.beginPath();
        ctx.arc(c + Math.cos(a) * rr, c + Math.sin(a) * rr, 1.6 + rng() * 1.6, 0, TAU);
        ctx.fill();
      }
    },
    256,
    { srgb: false },
  );
}

function makeMedallionTexture(): THREE.CanvasTexture {
  return createCanvasTexture(
    (ctx, size) => {
      ctx.clearRect(0, 0, size, size);
      const c = size / 2;
      ctx.strokeStyle = '#ffe6ad';
      ctx.fillStyle = '#ffe6ad';
      ctx.shadowColor = '#ffd27a';
      ctx.shadowBlur = 10;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(c, c, size * 0.45, 0, TAU);
      ctx.stroke();
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(c, c, size * 0.39, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(c, c, size * 0.16, 0, TAU);
      ctx.stroke();
      // eight-point compass star
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        const len = i % 2 === 0 ? size * 0.34 : size * 0.24;
        const w = size * 0.045;
        ctx.beginPath();
        ctx.moveTo(c + Math.cos(a) * len, c + Math.sin(a) * len);
        ctx.lineTo(c + Math.cos(a + Math.PI / 2) * w, c + Math.sin(a + Math.PI / 2) * w);
        ctx.lineTo(c + Math.cos(a + Math.PI) * w * 1.4, c + Math.sin(a + Math.PI) * w * 1.4);
        ctx.lineTo(c - Math.cos(a + Math.PI / 2) * w, c - Math.sin(a + Math.PI / 2) * w);
        ctx.closePath();
        ctx.fill();
      }
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#8fe8ff';
      ctx.beginPath();
      ctx.arc(c, c, size * 0.055, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(143,232,255,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(c, c, size * 0.23, 0, TAU);
      ctx.setLineDash([6, 9]);
      ctx.stroke();
      ctx.setLineDash([]);
    },
    256,
    { srgb: false },
  );
}

function makeCampDirtTexture(): THREE.CanvasTexture {
  const rng = mulberry32(0xca39);
  return createCanvasTexture(
    (ctx, size) => {
      ctx.clearRect(0, 0, size, size);
      const c = size / 2;
      const g = ctx.createRadialGradient(c, c, size * 0.08, c, c, size * 0.49);
      g.addColorStop(0, 'rgba(184,164,134,0.95)');
      g.addColorStop(0.55, 'rgba(158,140,112,0.85)');
      g.addColorStop(0.82, 'rgba(122,106,84,0.44)');
      g.addColorStop(1, 'rgba(106,92,74,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
      ctx.globalCompositeOperation = 'source-atop';
      // earth mottling
      for (let i = 0; i < 160; i++) {
        const a = rng() * TAU;
        const r = Math.sqrt(rng()) * size * 0.42;
        const x = c + Math.cos(a) * r;
        const y = c + Math.sin(a) * r;
        ctx.fillStyle = rng() > 0.5 ? `rgba(255,246,224,${0.05 + rng() * 0.12})` : `rgba(72,56,38,${0.06 + rng() * 0.14})`;
        ctx.beginPath();
        ctx.ellipse(x, y, 4 + rng() * 14, 3 + rng() * 8, rng() * Math.PI, 0, TAU);
        ctx.fill();
      }
      // pebbles & twigs
      for (let i = 0; i < 90; i++) {
        const a = rng() * TAU;
        const r = Math.sqrt(rng()) * size * 0.4;
        ctx.fillStyle = rng() > 0.45 ? 'rgba(250,240,220,0.5)' : 'rgba(70,56,42,0.45)';
        ctx.beginPath();
        ctx.ellipse(c + Math.cos(a) * r, c + Math.sin(a) * r, 1.5 + rng() * 3.5, 1 + rng() * 2.2, rng() * Math.PI, 0, TAU);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    },
    256,
  );
}

/* -------------------------------------------------------------------------------------------------
 * Ground macro texture (2048) — painted highland grass, jungle earth, river banks, trails, flowers.
 * ----------------------------------------------------------------------------------------------- */

function makeGroundTexture(): THREE.CanvasTexture {
  const rng = mulberry32(0x6a0d);
  return createCanvasTexture(
    (ctx, size) => {
      // ---- low-res colour field upscaled for organic macro variation
      const N = 512;
      const tmp = document.createElement('canvas');
      tmp.width = N;
      tmp.height = N;
      const tctx = tmp.getContext('2d');
      if (tctx) {
        const img = tctx.createImageData(N, N);
        const data = img.data;
        const deep: Palette3 = [0.14, 0.25, 0.14];
        const mid: Palette3 = [0.27, 0.42, 0.2];
        const sun: Palette3 = [0.46, 0.56, 0.25];
        const gold: Palette3 = [0.64, 0.61, 0.32];
        const earthLow: Palette3 = [0.31, 0.24, 0.16];
        const earthHigh: Palette3 = [0.51, 0.41, 0.27];
        const sand: Palette3 = [0.42, 0.36, 0.25];
        const mud: Palette3 = [0.25, 0.3, 0.24];
        const stoneDust: Palette3 = [0.5, 0.47, 0.39];
        for (let py = 0; py < N; py++) {
          for (let px = 0; px < N; px++) {
            const x = ((px + 0.5) / N) * 176 - 88;
            const z = ((py + 0.5) / N) * 176 - 88;
            const m = fbm2(x * 0.03 + 11.3, z * 0.03 - 4.7, 4, 3);
            const f = fbm2(x * 0.115 - 7.1, z * 0.115 + 12.9, 3, 11);
            const micro = valueNoise2(x * 0.62, z * 0.62, 29);
            const t1 = smoothstep(0.3, 0.6, m + (f - 0.5) * 0.3);
            let col = mix3(deep, mid, t1);
            const t2 = smoothstep(0.54, 0.82, m * 0.62 + f * 0.5);
            col = mix3(col, sun, t2 * 0.78);
            const t3 = smoothstep(0.58, 0.82, fbm2(x * 0.07 + 50.2, z * 0.07 + 21.4, 2, 37));
            col = mix3(col, gold, t3 * 0.5);
            // jungle earth patches
            const e = smoothstep(0.6, 0.77, fbm2(x * 0.085 + 31.7, z * 0.085 + 7.9, 3, 53) + (micro - 0.5) * 0.08);
            const earth = mix3(earthLow, earthHigh, smoothstep(0.25, 0.75, micro * 0.6 + f * 0.5));
            col = mix3(col, earth, e * 0.62);
            // camp halos
            for (const c of CAMP_DEFS) {
              if (c.isBoss) continue;
              const dd = Math.hypot(x - c.pos.x, z - c.pos.z);
              if (dd < 7.2) col = mix3(col, [0.43, 0.35, 0.24], smoothstep(7.2, 3.2, dd) * 0.62);
            }
            // base dust ring
            for (const b of [BASES.blue, BASES.red]) {
              const dd = Math.hypot(x - b.center.x, z - b.center.z);
              if (dd < 21) col = mix3(col, stoneDust, smoothstep(21, 15.4, dd) * 0.74);
            }
            // river bank
            const s = (x + z) * INV_SQRT2;
            const d = Math.abs(x - z) * INV_SQRT2;
            const w = riverHalfWidth(s);
            if (d < w + 5) {
              const bank = smoothstep(w + 3.6, w + 0.2, d);
              const wet = smoothstep(w + 1.5, w - 2.4, d);
              const pebble = fbm2(x * 0.9, z * 0.9, 2, 87);
              col = mix3(col, mix3(sand, [0.52, 0.45, 0.32], pebble), bank * 0.86);
              col = mix3(col, mud, wet * 0.9);
            }
            // boss pit rims (scorched/arcane earth)
            for (const pit of BOSS_PITS) {
              const dd = Math.hypot(x - pit.pos.x, z - pit.pos.z);
              if (dd < 14.5) {
                const pitCol: Palette3 = pit.id === 'overlord' ? [0.22, 0.22, 0.36] : [0.38, 0.25, 0.2];
                col = mix3(col, pitCol, smoothstep(14.5, 9.2, dd) * 0.72);
              }
            }
            // rim forest floor
            const edge = Math.max(Math.abs(x), Math.abs(z));
            if (edge > 81) col = mix3(col, [0.3, 0.4, 0.23], smoothstep(81, 87.5, edge) * 0.85);
            const shade = 0.9 + micro * 0.17 + (valueNoise2(x * 1.7, z * 1.7, 71) - 0.5) * 0.08;
            const i = (py * N + px) * 4;
            data[i] = clamp(col[0] * shade, 0, 1) * 255;
            data[i + 1] = clamp(col[1] * shade, 0, 1) * 255;
            data[i + 2] = clamp(col[2] * shade, 0, 1) * 255;
            data[i + 3] = 255;
          }
        }
        tctx.putImageData(img, 0, 0);
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(tmp, 0, 0, size, size);

      const unit = size / 176;
      const P = (x: number, z: number): [number, number] => [(x + 88) * unit, (z + 88) * unit];
      const distLane = (x: number, z: number): number => {
        let best = Infinity;
        for (const lane of Object.values(LANES)) best = Math.min(best, nearestPointOnPolyline({ x, z }, lane.path).distance);
        return best;
      };
      const isWater = (x: number, z: number, pad = 0.4): boolean => {
        const s = (x + z) * INV_SQRT2;
        return Math.abs(x - z) * INV_SQRT2 < riverHalfWidth(s) + pad;
      };
      const isBase = (x: number, z: number, pad = 0): boolean =>
        Math.hypot(x - BASES.blue.center.x, z - BASES.blue.center.z) < BASE_PLATFORM_RADIUS + pad ||
        Math.hypot(x - BASES.red.center.x, z - BASES.red.center.z) < BASE_PLATFORM_RADIUS + pad;

      // ---- soft dirt trails from camps to their nearest lane
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const camp of CAMP_DEFS) {
        if (camp.isBoss) continue;
        let bestLane = LANES.mid.path;
        let best = Infinity;
        let bestPoint = { x: 0, z: 0 };
        for (const lane of Object.values(LANES)) {
          const np = nearestPointOnPolyline(camp.pos, lane.path);
          if (np.distance < best) {
            best = np.distance;
            bestPoint = np.point;
            bestLane = lane.path;
          }
        }
        void bestLane;
        const a = P(camp.pos.x, camp.pos.z);
        const b = P(bestPoint.x, bestPoint.z);
        const mx = (a[0] + b[0]) / 2 + (rng() - 0.5) * 70;
        const my = (a[1] + b[1]) / 2 + (rng() - 0.5) * 70;
        for (const [w, alpha] of [
          [46, 0.1],
          [30, 0.13],
          [15, 0.2],
        ] as const) {
          ctx.strokeStyle = `rgba(112,90,58,${alpha})`;
          ctx.lineWidth = w;
          ctx.beginPath();
          ctx.moveTo(a[0], a[1]);
          ctx.quadraticCurveTo(mx, my, b[0], b[1]);
          ctx.stroke();
        }
      }

      // ---- soft moss / sunlit splotches
      for (let i = 0; i < 130; i++) {
        const x = -86 + rng() * 172;
        const z = -86 + rng() * 172;
        if (isWater(x, z, 1.2)) continue;
        const [px, py] = P(x, z);
        const rad = (3 + rng() * 8) * unit;
        const g = ctx.createRadialGradient(px, py, 0, px, py, rad);
        const sunny = rng() > 0.48;
        g.addColorStop(0, sunny ? 'rgba(214,198,104,0.16)' : 'rgba(22,42,24,0.22)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, rad, 0, TAU);
        ctx.fill();
      }

      // ---- riverbank pebbles
      for (let s = -86; s <= 86; s += 0.3) {
        const w = riverHalfWidth(s);
        for (const side of [-1, 1]) {
          const d = side * (w + 0.2 + rng() * 1.5);
          const x = (s + d) * INV_SQRT2;
          const z = (s - d) * INV_SQRT2;
          if (Math.abs(x) > 87 || Math.abs(z) > 87) continue;
          const [px, py] = P(x, z);
          const r = 1.2 + rng() * 3.2;
          const tone = rng();
          ctx.fillStyle = tone > 0.6 ? 'rgba(206,196,170,0.6)' : tone > 0.3 ? 'rgba(128,132,118,0.55)' : 'rgba(82,92,82,0.5)';
          ctx.beginPath();
          ctx.ellipse(px, py, r * 1.4, r, rng() * Math.PI, 0, TAU);
          ctx.fill();
        }
      }

      // ---- blade strokes for grass texture detail
      for (let i = 0; i < 6200; i++) {
        const x = -86 + rng() * 172;
        const z = -86 + rng() * 172;
        if (isWater(x, z, 0.3) || isBase(x, z, -0.5) || distLane(x, z) < 3.3) continue;
        const [px, py] = P(x, z);
        const len = (0.25 + rng() * 0.7) * unit;
        const ang = -Math.PI / 2 + (rng() - 0.5) * 1.3;
        const tone = rng();
        ctx.strokeStyle =
          tone > 0.72
            ? `rgba(196,208,120,${0.22 + rng() * 0.3})`
            : tone > 0.36
              ? `rgba(34,66,30,${0.22 + rng() * 0.32})`
              : `rgba(98,134,62,${0.25 + rng() * 0.3})`;
        ctx.lineWidth = 0.9 + rng() * 1.5;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + Math.cos(ang) * len, py + Math.sin(ang) * len);
        ctx.stroke();
      }

      // ---- wildflower clusters
      const flowerCols = ['#fff7dc', '#ffe27a', '#ffb6c9', '#d6b8ff', '#a8e6ff', '#ffd0a0'];
      for (let cIdx = 0; cIdx < 130; cIdx++) {
        const cx = -84 + rng() * 168;
        const cz = -84 + rng() * 168;
        if (isWater(cx, cz, 1.4) || isBase(cx, cz, 0.5) || distLane(cx, cz) < 4.2) continue;
        const col = flowerCols[Math.floor(rng() * flowerCols.length)];
        const count = 3 + Math.floor(rng() * 7);
        for (let k = 0; k < count; k++) {
          const x = cx + (rng() - 0.5) * 3.4;
          const z = cz + (rng() - 0.5) * 3.4;
          const [px, py] = P(x, z);
          ctx.fillStyle = col;
          ctx.globalAlpha = 0.55 + rng() * 0.4;
          ctx.beginPath();
          ctx.arc(px, py, (1.1 + rng() * 1.6) * (size / 2048), 0, TAU);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      // ---- fallen leaves around trees
      for (const ob of OBSTACLES) {
        if (ob.kind === 'tree') {
          for (let k = 0; k < 13; k++) {
            const a = rng() * TAU;
            const r = 0.9 + rng() * 3.0;
            const x = ob.pos.x + Math.cos(a) * r;
            const z = ob.pos.z + Math.sin(a) * r;
            const [px, py] = P(x, z);
            const tone = rng();
            ctx.fillStyle = tone > 0.66 ? 'rgba(206,150,72,0.5)' : tone > 0.33 ? 'rgba(150,98,48,0.45)' : 'rgba(98,64,34,0.45)';
            ctx.beginPath();
            ctx.ellipse(px, py, 2 + rng() * 3.4, 1.2 + rng() * 1.8, rng() * Math.PI, 0, TAU);
            ctx.fill();
          }
        }
      }
    },
    2048,
  );
}

/* -------------------------------------------------------------------------------------------------
 * Base floor / tower top / boss floor / glow textures
 * ----------------------------------------------------------------------------------------------- */

function makeBaseFloorTexture(team: 'blue' | 'red'): THREE.CanvasTexture {
  const art = TEAM_ART[team];
  const rng = mulberry32(team === 'blue' ? 0xb1e0 : 0x7ed0);
  return createCanvasTexture(
    (ctx, size) => {
      const c = size / 2;
      const u = size / 30; // 1 world unit in px
      const R = 15 * u;
      const gateAngles = BASES[team].gates;
      // clip to platform circle
      ctx.save();
      ctx.beginPath();
      ctx.arc(c, c, R, 0, TAU);
      ctx.clip();
      ctx.fillStyle = art.edge;
      ctx.fillRect(0, 0, size, size);
      // outer rim band
      ctx.fillStyle = art.edge;
      ctx.beginPath();
      ctx.arc(c, c, R, 0, TAU);
      ctx.fill();
      // main flagstone ring 7.5..13.5
      const ringGrad = ctx.createRadialGradient(c, c, 3.5 * u, c, c, 14 * u);
      ringGrad.addColorStop(0, art.stoneC);
      ringGrad.addColorStop(0.45, art.stoneA);
      ringGrad.addColorStop(1, art.stoneB);
      ctx.fillStyle = ringGrad;
      ctx.beginPath();
      ctx.arc(c, c, 13.55 * u, 0, TAU);
      ctx.fill();
      // polar flagstones
      const sectors = 24;
      const ringEdges = [7.45, 8.5, 9.6, 10.7, 11.8, 12.7, 13.55];
      for (let ri = 0; ri < ringEdges.length - 1; ri++) {
        const r0 = ringEdges[ri] * u;
        const r1 = ringEdges[ri + 1] * u;
        const offs = ri % 2 === 0 ? 0 : Math.PI / sectors;
        for (let s = 0; s < sectors; s++) {
          const a0 = (s / sectors) * TAU + offs;
          const a1 = ((s + 1) / sectors) * TAU + offs;
          const shade = rng();
          ctx.fillStyle = shade > 0.5 ? `rgba(255,246,224,${0.03 + rng() * 0.08})` : `rgba(16,20,34,${0.04 + rng() * 0.13})`;
          ringSector(ctx, c, c, r0 + 1.5, r1 - 1.5, a0 + 0.006, a1 - 0.006);
          ctx.fill();
        }
      }
      // joints
      ctx.strokeStyle = 'rgba(18,20,28,0.42)';
      ctx.lineWidth = 2.4;
      for (const r of ringEdges) {
        ctx.beginPath();
        ctx.arc(c, c, r * u, 0, TAU);
        ctx.stroke();
      }
      ctx.lineWidth = 1.8;
      for (let s = 0; s < sectors; s++) {
        for (let ri = 0; ri < ringEdges.length - 1; ri++) {
          const offs = ri % 2 === 0 ? 0 : Math.PI / sectors;
          const a = (s / sectors) * TAU + offs;
          ctx.beginPath();
          ctx.moveTo(c + Math.cos(a) * ringEdges[ri] * u, c + Math.sin(a) * ringEdges[ri] * u);
          ctx.lineTo(c + Math.cos(a) * ringEdges[ri + 1] * u, c + Math.sin(a) * ringEdges[ri + 1] * u);
          ctx.stroke();
        }
      }
      // golden spokes on the main ring
      ctx.strokeStyle = 'rgba(246,208,138,0.72)';
      ctx.lineWidth = 3.2;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + Math.PI / 12;
        ctx.beginPath();
        ctx.moveTo(c + Math.cos(a) * 7.55 * u, c + Math.sin(a) * 7.55 * u);
        ctx.lineTo(c + Math.cos(a) * 13.45 * u, c + Math.sin(a) * 13.45 * u);
        ctx.stroke();
      }

      // gate walkways (lighter stone + gold trim + chevrons)
      for (const ga of gateAngles) {
        const halfOuter = 0.28;
        const halfInner = 0.38;
        const rOut = 15.02 * u;
        const rIn = 7.3 * u;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(c + Math.cos(ga - halfInner) * rIn, c + Math.sin(ga - halfInner) * rIn);
        ctx.lineTo(c + Math.cos(ga - halfOuter) * rOut, c + Math.sin(ga - halfOuter) * rOut);
        ctx.arc(c, c, rOut, ga - halfOuter, ga + halfOuter);
        ctx.lineTo(c + Math.cos(ga + halfInner) * rIn, c + Math.sin(ga + halfInner) * rIn);
        ctx.arc(c, c, rIn, ga + halfInner, ga - halfInner, true);
        ctx.closePath();
        const pp = ctx.createRadialGradient(c, c, rIn, c, c, rOut);
        pp.addColorStop(0, art.stoneC);
        pp.addColorStop(1, art.stoneA);
        ctx.fillStyle = pp;
        ctx.globalAlpha = 0.5;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = art.gold;
        ctx.globalAlpha = 0.75;
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.globalAlpha = 1;
        // chevrons pointing outward
        ctx.strokeStyle = 'rgba(255,238,196,0.55)';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        for (let k = 0; k < 3; k++) {
          const rr = (8.9 + k * 1.75) * u;
          const halfA = 0.16 + (1 - (rr / u - 7.3) / 7.7) * 0.07;
          const tipA = ga;
          ctx.beginPath();
          ctx.moveTo(c + Math.cos(tipA - halfA) * (rr + 0.45 * u), c + Math.sin(tipA - halfA) * (rr + 0.45 * u));
          ctx.lineTo(c + Math.cos(tipA) * (rr - 0.35 * u), c + Math.sin(tipA) * (rr - 0.35 * u));
          ctx.lineTo(c + Math.cos(tipA + halfA) * (rr + 0.45 * u), c + Math.sin(tipA + halfA) * (rr + 0.45 * u));
          ctx.stroke();
        }
        ctx.restore();
      }

      // engraved glyph circles on main ring (between gates)
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + Math.PI / 8;
        const rr = 10.45 * u;
        const gx = c + Math.cos(a) * rr;
        const gy = c + Math.sin(a) * rr;
        ctx.fillStyle = art.enamelDark;
        ctx.beginPath();
        ctx.arc(gx, gy, 0.62 * u, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = art.gold;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(gx, gy, 0.6 * u, 0, TAU);
        ctx.stroke();
        drawRuneGlyph(ctx, gx, gy, 0.32 * u, 100 + i * 13, art.gold, 3.4, a + Math.PI / 2);
      }

      // enamel band 4.3..7.3
      const bandGrad = ctx.createRadialGradient(c, c, 4.3 * u, c, c, 7.3 * u);
      bandGrad.addColorStop(0, art.enamel);
      bandGrad.addColorStop(0.6, art.enamel);
      bandGrad.addColorStop(1, art.enamelDark);
      ctx.fillStyle = bandGrad;
      ctx.beginPath();
      ctx.arc(c, c, 7.3 * u, 0, TAU);
      ctx.fill();
      // gold rings
      for (const [rr, lw] of [
        [7.3, 0.14],
        [6.72, 0.06],
        [4.3, 0.13],
      ] as const) {
        ctx.strokeStyle = art.gold;
        ctx.lineWidth = lw * u;
        ctx.beginPath();
        ctx.arc(c, c, rr * u, 0, TAU);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(0,0,0,0.28)';
        ctx.lineWidth = lw * u * 0.35;
        ctx.beginPath();
        ctx.arc(c, c, (rr + 0.1) * u, 0, TAU);
        ctx.stroke();
      }
      // 16 enamel rune tiles
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU + Math.PI / 32;
        const gx = c + Math.cos(a) * 5.55 * u;
        const gy = c + Math.sin(a) * 5.55 * u;
        ctx.save();
        ctx.translate(gx, gy);
        ctx.rotate(a + Math.PI / 2);
        ctx.fillStyle = 'rgba(10,14,30,0.28)';
        roundRect(ctx, -0.5 * u, -0.72 * u, 1.0 * u, 1.44 * u, 0.16 * u);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,226,164,0.85)';
        ctx.lineWidth = 2.6;
        roundRect(ctx, -0.5 * u, -0.72 * u, 1.0 * u, 1.44 * u, 0.16 * u);
        ctx.stroke();
        ctx.restore();
        drawRuneGlyph(ctx, gx, gy, 0.34 * u, 300 + i * 17, art.gold, 4, a + Math.PI / 2);
      }
      // gold diamonds on band edge
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU;
        const gx = c + Math.cos(a) * 6.72 * u;
        const gy = c + Math.sin(a) * 6.72 * u;
        ctx.save();
        ctx.translate(gx, gy);
        ctx.rotate(a + Math.PI / 4);
        ctx.fillStyle = art.gold;
        ctx.fillRect(-0.15 * u, -0.15 * u, 0.3 * u, 0.3 * u);
        ctx.restore();
      }

      // centre disc r 4.3
      const cg = ctx.createRadialGradient(c, c, 0, c, c, 4.3 * u);
      cg.addColorStop(0, art.pale);
      cg.addColorStop(0.34, art.stoneC);
      cg.addColorStop(1, art.stoneA);
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(c, c, 4.3 * u, 0, TAU);
      ctx.fill();
      // sunburst rays and lotus rosette (subtle, crystal sits in the centre)
      ctx.save();
      ctx.translate(c, c);
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(20,26,44,0.12)';
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 1.5 * u, Math.sin(a) * 1.5 * u);
        ctx.lineTo(Math.cos(a - 0.07) * 4.15 * u, Math.sin(a - 0.07) * 4.15 * u);
        ctx.lineTo(Math.cos(a + 0.07) * 4.15 * u, Math.sin(a + 0.07) * 4.15 * u);
        ctx.closePath();
        ctx.fill();
      }
      // lotus petals
      for (let layer = 0; layer < 2; layer++) {
        const petals = 12;
        const rMid = layer === 0 ? 3.2 : 2.35;
        const pl = layer === 0 ? 1.25 : 0.95;
        const pw = layer === 0 ? 0.42 : 0.34;
        for (let i = 0; i < petals; i++) {
          const a = (i / petals) * TAU + (layer === 0 ? 0 : Math.PI / petals);
          ctx.save();
          ctx.rotate(a);
          ctx.fillStyle = layer === 0 ? `${art.enamelDark}cc` : `${art.enamel}dd`;
          ctx.strokeStyle = art.gold;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo((rMid - pl) * u, 0);
          ctx.quadraticCurveTo(rMid * u, -pw * 2.2 * u, (rMid + pl) * u, 0);
          ctx.quadraticCurveTo(rMid * u, pw * 2.2 * u, (rMid - pl) * u, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.fillStyle = art.gold;
      ctx.beginPath();
      ctx.arc(0, 0, 0.78 * u, 0, TAU);
      ctx.fill();
      ctx.fillStyle = art.enamelDark;
      ctx.beginPath();
      ctx.arc(0, 0, 0.52 * u, 0, TAU);
      ctx.fill();
      ctx.restore();

      // outer rim details: gold rings + rune notches
      ctx.strokeStyle = art.gold;
      ctx.lineWidth = 0.1 * u;
      ctx.beginPath();
      ctx.arc(c, c, 14.86 * u, 0, TAU);
      ctx.stroke();
      ctx.lineWidth = 0.06 * u;
      ctx.beginPath();
      ctx.arc(c, c, 13.72 * u, 0, TAU);
      ctx.stroke();
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * TAU;
        ctx.strokeStyle = i % 3 === 0 ? art.gold : 'rgba(230,220,200,0.35)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(c + Math.cos(a) * 13.86 * u, c + Math.sin(a) * 13.86 * u);
        ctx.lineTo(c + Math.cos(a) * 14.68 * u, c + Math.sin(a) * 14.68 * u);
        ctx.stroke();
      }
      // moss & wear at the edges
      for (let i = 0; i < 80; i++) {
        const a = rng() * TAU;
        const rr = (12.6 + rng() * 2.4) * u;
        ctx.fillStyle = `rgba(54,74,52,${0.1 + rng() * 0.2})`;
        ctx.beginPath();
        ctx.ellipse(c + Math.cos(a) * rr, c + Math.sin(a) * rr, 6 + rng() * 20, 4 + rng() * 10, rng() * Math.PI, 0, TAU);
        ctx.fill();
      }
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = rng() > 0.5 ? `rgba(255,250,236,${rng() * 0.1})` : `rgba(10,12,20,${rng() * 0.14})`;
        ctx.fillRect(rng() * size, rng() * size, 1 + rng() * 3, 1 + rng() * 2);
      }
      // soft edge shading
      const edgeG = ctx.createRadialGradient(c, c, R * 0.82, c, c, R);
      edgeG.addColorStop(0, 'rgba(0,0,0,0)');
      edgeG.addColorStop(1, 'rgba(0,0,0,0.32)');
      ctx.fillStyle = edgeG;
      ctx.beginPath();
      ctx.arc(c, c, R, 0, TAU);
      ctx.fill();
      ctx.restore();
    },
    1024,
  );
}

function makeTowerTopTexture(team: 'blue' | 'red'): THREE.CanvasTexture {
  const art = TEAM_ART[team];
  const rng = mulberry32(team === 'blue' ? 0x70b1 : 0x70ed);
  return createCanvasTexture(
    (ctx, size) => {
      const c = size / 2;
      const R = size * 0.49;
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.beginPath();
      ctx.arc(c, c, R, 0, TAU);
      ctx.clip();
      ctx.fillStyle = art.edge;
      ctx.fillRect(0, 0, size, size);
      // pale centre slab area
      const g = ctx.createRadialGradient(c, c, 0, c, c, R);
      g.addColorStop(0, art.pale);
      g.addColorStop(0.42, art.stoneC);
      g.addColorStop(0.68, art.stoneA);
      g.addColorStop(0.78, art.stoneB);
      g.addColorStop(0.8, art.enamelDark);
      g.addColorStop(0.94, art.enamel);
      g.addColorStop(1, art.edge);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(c, c, R, 0, TAU);
      ctx.fill();
      // radial joints in stone
      ctx.strokeStyle = 'rgba(22,24,36,0.34)';
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        ctx.beginPath();
        ctx.moveTo(c + Math.cos(a) * R * 0.16, c + Math.sin(a) * R * 0.16);
        ctx.lineTo(c + Math.cos(a) * R * 0.7, c + Math.sin(a) * R * 0.7);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(c, c, R * 0.42, 0, TAU);
      ctx.stroke();
      // gold border rings
      for (const rr of [0.705, 0.79, 0.955]) {
        ctx.strokeStyle = art.gold;
        ctx.lineWidth = rr === 0.79 ? 7 : 4;
        ctx.beginPath();
        ctx.arc(c, c, R * rr, 0, TAU);
        ctx.stroke();
      }
      // glyphs in enamel ring
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + Math.PI / 12;
        drawRuneGlyph(ctx, c + Math.cos(a) * R * 0.87, c + Math.sin(a) * R * 0.87, R * 0.055, 700 + i * 9, art.gold, 3.2, a + Math.PI / 2);
      }
      // small centre lotus
      ctx.save();
      ctx.translate(c, c);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        ctx.save();
        ctx.rotate(a);
        ctx.fillStyle = art.enamel;
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        ctx.moveTo(R * 0.06, 0);
        ctx.quadraticCurveTo(R * 0.2, -R * 0.2, R * 0.36, 0);
        ctx.quadraticCurveTo(R * 0.2, R * 0.2, R * 0.06, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
      // speckle
      for (let i = 0; i < 460; i++) {
        ctx.fillStyle = rng() > 0.5 ? `rgba(255,250,236,${rng() * 0.12})` : `rgba(10,12,20,${rng() * 0.14})`;
        ctx.fillRect(rng() * size, rng() * size, 1 + rng() * 3, 1 + rng() * 2);
      }
      ctx.restore();
    },
    512,
  );
}

function drawBossFloor(ctx: CanvasRenderingContext2D, size: number, id: 'overlord' | 'tyrant'): void {
  const theme = BOSS_THEMES[id];
  const rng = mulberry32(id === 'overlord' ? 0xb0551 : 0xb0552);
  const c = size / 2;
  const R = size * 0.487;
  const pal =
    id === 'overlord'
      ? { bg0: '#181b38', bg1: '#262b55', slate: '#3a4272', slateLight: '#56619c', dark: '#0e1024' }
      : { bg0: '#2b1612', bg1: '#45231b', slate: '#62382c', slateLight: '#8d5540', dark: '#190b08' };
  ctx.save();
  ctx.beginPath();
  ctx.arc(c, c, R, 0, TAU);
  ctx.clip();
  const g = ctx.createRadialGradient(c, c, R * 0.1, c, c, R);
  g.addColorStop(0, pal.bg1);
  g.addColorStop(0.62, pal.bg0);
  g.addColorStop(1, pal.dark);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // stone segments in the band between 0.56R and 0.74R
  const segs = 20;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * TAU;
    const a1 = ((i + 1) / segs) * TAU;
    ctx.fillStyle = i % 2 === 0 ? pal.slate : pal.slateLight;
    ctx.globalAlpha = 0.55 + rng() * 0.2;
    ringSector(ctx, c, c, R * 0.57, R * 0.76, a0 + 0.008, a1 - 0.008);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // concentric carved grooves
  const rings = [0.975, 0.9, 0.79, 0.755, 0.565, 0.53, 0.42, 0.3, 0.16];
  for (const rr of rings) {
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(c, c, R * rr + 3, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = rr > 0.75 || rr === 0.53 || rr === 0.42 ? theme.cssSecondary : theme.cssPrimary;
    ctx.globalAlpha = rr > 0.9 ? 0.5 : 0.45;
    ctx.lineWidth = rr === 0.79 || rr === 0.565 ? 7 : 3;
    ctx.beginPath();
    ctx.arc(c, c, R * rr, 0, TAU);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // outer rune band: 20 glowing sigils between 0.79R and 0.9R
  ctx.save();
  ctx.shadowColor = theme.cssPrimary;
  ctx.shadowBlur = 14;
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU;
    const rr = R * 0.845;
    drawRuneGlyph(ctx, c + Math.cos(a) * rr, c + Math.sin(a) * rr, R * 0.036, 900 + i * 11 + (id === 'overlord' ? 0 : 50), i % 2 === 0 ? theme.cssGlow : theme.cssSecondary, 5, a + Math.PI / 2);
  }
  // rune dots
  for (let i = 0; i < 40; i++) {
    const a = ((i + 0.5) / 40) * TAU;
    ctx.fillStyle = theme.cssSecondary;
    ctx.beginPath();
    ctx.arc(c + Math.cos(a) * R * 0.792, c + Math.sin(a) * R * 0.792, 4.5, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // 8 ornate diamonds in the slate band
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + Math.PI / 8;
    ctx.save();
    ctx.translate(c + Math.cos(a) * R * 0.665, c + Math.sin(a) * R * 0.665);
    ctx.rotate(a + Math.PI / 4);
    const s = R * 0.062;
    ctx.fillStyle = theme.cssPrimary;
    ctx.shadowColor = theme.cssPrimary;
    ctx.shadowBlur = 16;
    ctx.fillRect(-s, -s, s * 2, s * 2);
    ctx.strokeStyle = theme.cssGlow;
    ctx.lineWidth = 4;
    ctx.strokeRect(-s * 0.62, -s * 0.62, s * 1.24, s * 1.24);
    ctx.restore();
  }

  // centre: stylised coiled dragon / serpent swirl (engraved, low contrast)
  ctx.save();
  ctx.translate(c, c);
  ctx.lineCap = 'round';
  for (let arm = 0; arm < 3; arm++) {
    const rot = (arm / 3) * TAU + (id === 'overlord' ? 0.4 : 0);
    ctx.save();
    ctx.rotate(rot);
    // spiral body
    ctx.strokeStyle = theme.cssPrimary;
    ctx.globalAlpha = 0.38;
    ctx.lineWidth = R * 0.07;
    ctx.beginPath();
    for (let t = 0; t <= 1.001; t += 0.04) {
      const ang = t * Math.PI * 1.55;
      const rad = R * (0.07 + t * 0.43);
      const x = Math.cos(ang) * rad;
      const y = Math.sin(ang) * rad * 0.86;
      if (t === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.strokeStyle = theme.cssGlow;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = R * 0.014;
    ctx.beginPath();
    for (let t = 0; t <= 1.001; t += 0.04) {
      const ang = t * Math.PI * 1.55;
      const rad = R * (0.07 + t * 0.43);
      const x = Math.cos(ang) * rad;
      const y = Math.sin(ang) * rad * 0.86;
      if (t === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    // head / crest at spiral tip
    const tipA = Math.PI * 1.55;
    const tipX = Math.cos(tipA) * R * 0.48;
    const tipY = Math.sin(tipA) * R * 0.48 * 0.86;
    ctx.fillStyle = theme.cssPrimary;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.ellipse(tipX, tipY, R * 0.075, R * 0.045, tipA + 0.4, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = theme.cssSecondary;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.moveTo(tipX - k * 6, tipY);
      ctx.lineTo(tipX + Math.cos(tipA + 0.7 - k * 0.28) * R * 0.13, tipY + Math.sin(tipA + 0.7 - k * 0.28) * R * 0.13);
      ctx.lineTo(tipX + Math.cos(tipA + 0.2 - k * 0.28) * R * 0.06, tipY + Math.sin(tipA + 0.2 - k * 0.28) * R * 0.06);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  // central eye / core
  const cg = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.13);
  cg.addColorStop(0, theme.cssGlow);
  cg.addColorStop(0.35, theme.cssPrimary);
  cg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = 0.75;
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.13, 0, TAU);
  ctx.fill();
  ctx.restore();

  // cracks
  for (let i = 0; i < 12; i++) {
    const a = rng() * TAU;
    const rr = R * (0.55 + rng() * 0.4);
    let px = c + Math.cos(a) * rr;
    let py = c + Math.sin(a) * rr;
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 1.6 + rng() * 2;
    ctx.beginPath();
    ctx.moveTo(px, py);
    for (let k = 0; k < 5; k++) {
      const ang = a + (rng() - 0.5) * 1.8 + Math.PI;
      px += Math.cos(ang) * (14 + rng() * 26);
      py += Math.sin(ang) * (14 + rng() * 26);
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  // wear speckles
  for (let i = 0; i < 1200; i++) {
    ctx.fillStyle = rng() > 0.5 ? `rgba(255,244,226,${rng() * 0.08})` : `rgba(0,0,0,${rng() * 0.16})`;
    ctx.fillRect(rng() * size, rng() * size, 1 + rng() * 3, 1 + rng() * 2);
  }
  // edge darkening
  const eg = ctx.createRadialGradient(c, c, R * 0.82, c, c, R);
  eg.addColorStop(0, 'rgba(0,0,0,0)');
  eg.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = eg;
  ctx.beginPath();
  ctx.arc(c, c, R, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function makeBossFloorTexture(id: 'overlord' | 'tyrant'): THREE.CanvasTexture {
  return createCanvasTexture(
    (ctx, size) => {
      ctx.clearRect(0, 0, size, size);
      drawBossFloor(ctx, size, id);
    },
    1024,
  );
}

function makeBossGlowTexture(id: 'overlord' | 'tyrant', inner = false): THREE.CanvasTexture {
  const rng = mulberry32((id === 'overlord' ? 0x6101 : 0x6102) + (inner ? 31 : 0));
  return createCanvasTexture(
    (ctx, size) => {
      ctx.clearRect(0, 0, size, size);
      const c = size / 2;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#ffffff';
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 10;
      if (!inner) {
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(c, c, size * 0.455, 0, TAU);
        ctx.stroke();
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(c, c, size * 0.41, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([8, 12]);
        ctx.beginPath();
        ctx.arc(c, c, size * 0.365, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
        for (let i = 0; i < 20; i++) {
          const a = (i / 20) * TAU;
          if (i % 2 === 0) drawRuneGlyph(ctx, c + Math.cos(a) * size * 0.433, c + Math.sin(a) * size * 0.433, size * 0.024, 1300 + i * 7, '#ffffff', 3, a + Math.PI / 2);
          else {
            ctx.beginPath();
            ctx.arc(c + Math.cos(a) * size * 0.46, c + Math.sin(a) * size * 0.46, 2.8, 0, TAU);
            ctx.fill();
          }
        }
      } else {
        ctx.lineWidth = 4;
        for (let arm = 0; arm < 3; arm++) {
          ctx.save();
          ctx.translate(c, c);
          ctx.rotate((arm / 3) * TAU + 0.4);
          ctx.beginPath();
          for (let t = 0; t <= 1.001; t += 0.04) {
            const ang = t * Math.PI * 1.55;
            const rad = size * (0.04 + t * 0.42);
            const x = Math.cos(ang) * rad;
            const y = Math.sin(ang) * rad * 0.86;
            if (t === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
          ctx.restore();
        }
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(c, c, size * 0.47, 0, TAU);
        ctx.setLineDash([4, 16]);
        ctx.stroke();
        ctx.setLineDash([]);
        for (let i = 0; i < 10; i++) {
          const a = rng() * TAU;
          ctx.beginPath();
          ctx.arc(c + Math.cos(a) * size * (0.2 + rng() * 0.26), c + Math.sin(a) * size * (0.2 + rng() * 0.26), 2 + rng() * 2.5, 0, TAU);
          ctx.fill();
        }
      }
      ctx.shadowBlur = 0;
    },
    512,
    { srgb: false },
  );
}

/* -------------------------------------------------------------------------------------------------
 * Terrain & outer highland meshes
 * ----------------------------------------------------------------------------------------------- */

function createGroundMaterial(macro: THREE.Texture, detail: THREE.Texture): THREE.MeshStandardMaterial {
  const mat = createPBRMaterial({ map: macro, roughness: 0.96, metalness: 0.0, rimIntensity: 0 });
  mat.vertexColors = true;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDetailMap = { value: detail };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uDetailMap;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        #ifdef USE_MAP
          vec3 detA = texture2D(uDetailMap, vMapUv * 47.0).rgb;
          vec3 detB = texture2D(uDetailMap, vMapUv * 137.0 + vec2(0.31, 0.73)).rgb;
          float det = detA.r * 0.58 + detA.g * 0.27 + detB.b * 0.15;
          diffuseColor.rgb *= mix(0.78, 1.2, det);
        #endif
        `,
      );
  };
  mat.customProgramCacheKey = () => 'world-ground-detail-v1';
  mat.needsUpdate = true;
  return mat;
}

function buildInnerTerrain(quality: QualityLevel, detail: THREE.Texture, textures: THREE.Texture[]): THREE.Mesh {
  const macro = makeGroundTexture();
  textures.push(macro);
  const seg = quality === 'low' ? 72 : quality === 'medium' ? 96 : 120;
  const geo = new THREE.PlaneGeometry(GROUND_HALF * 2, GROUND_HALF * 2, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, terrainHeight(x, z));
    uv.setXY(i, (x + GROUND_HALF) / (GROUND_HALF * 2), 1 - (z + GROUND_HALF) / (GROUND_HALF * 2));
    const e = Math.max(Math.abs(x), Math.abs(z));
    const rim = smoothstep(82, 88, e);
    const shade = 1 - rim * 0.12;
    colors[i * 3] = shade;
    colors[i * 3 + 1] = shade;
    colors[i * 3 + 2] = shade * 0.96;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = createGroundMaterial(macro, detail);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'ground';
  return mesh;
}

function buildOuterHighlands(quality: QualityLevel, detail: THREE.Texture, textures: THREE.Texture[]): THREE.Mesh {
  const wild = makeWildTexture();
  textures.push(wild);
  const seg = quality === 'low' ? 56 : 84;
  const S = 430;
  const geo = new THREE.PlaneGeometry(S, S, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const colors = new Float32Array(pos.count * 3);
  const forestA: Palette3 = [0.15, 0.24, 0.11];
  const forestB: Palette3 = [0.22, 0.31, 0.14];
  const rockA: Palette3 = [0.62, 0.52, 0.4];
  const rockB: Palette3 = [0.9, 0.78, 0.6];
  const moss: Palette3 = [0.2, 0.3, 0.15];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const e = Math.max(Math.abs(x), Math.abs(z));
    let y = terrainHeight(x, z);
    if (e < 88) y -= 0.45 * (1 - smoothstep(85.5, 88, e));
    pos.setY(i, y);
    uv.setXY(i, x / 24, z / 24);
    // approximate slope for cliff colouring
    const hx = terrainHeight(x + 1.6, z) - terrainHeight(x - 1.6, z);
    const hz = terrainHeight(x, z + 1.6) - terrainHeight(x, z - 1.6);
    const slope = Math.hypot(hx, hz) / 3.2;
    const n = fbm2(x * 0.05 + 3.3, z * 0.05 - 8.1, 3, 23);
    let col = mix3(forestA, forestB, n);
    const rockiness = smoothstep(0.26, 0.9, slope + (n - 0.5) * 0.3);
    col = mix3(col, mix3(rockA, rockB, smoothstep(4, 30, y) * 0.7 + n * 0.3), rockiness);
    col = mix3(col, moss, smoothstep(34, 48, y) * (1 - rockiness * 0.5) * 0.7);
    // misty blue lift far away
    col = mix3(col, [0.36, 0.46, 0.46], smoothstep(120, 210, e) * 0.35);
    colors[i * 3] = col[0];
    colors[i * 3 + 1] = col[1];
    colors[i * 3 + 2] = col[2];
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = createPBRMaterial({ map: wild, roughness: 0.97, metalness: 0, rimIntensity: 0 });
  mat.vertexColors = true;
  // subtle detail reuse via map only; wild texture already has crags
  void detail;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = false;
  mesh.castShadow = false;
  mesh.name = 'outer-highlands';
  return mesh;
}

/* -------------------------------------------------------------------------------------------------
 * Riverbed + water shader
 * ----------------------------------------------------------------------------------------------- */

function buildRiverbed(quality: QualityLevel, textures: THREE.Texture[]): THREE.Mesh {
  const tex = makeRiverbedTexture();
  textures.push(tex);
  const rows = quality === 'low' ? 60 : 96;
  const cols = 5;
  const s0 = -118;
  const s1 = 118;
  const pos: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= rows; i++) {
    const s = lerp(s0, s1, i / rows);
    const w = riverHalfWidth(s) + 0.75;
    for (let j = 0; j <= cols; j++) {
      const u = j / cols;
      const d = (u * 2 - 1) * w;
      const p = riverPoint(s, d);
      pos.push(p.x, 0.022, p.z);
      uvs.push(u, s / 7.5);
      const edge = 1 - Math.abs(u * 2 - 1);
      const shade = 0.72 + 0.28 * smoothstep(0, 0.7, edge);
      colors.push(shade, shade, shade);
    }
  }
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j;
      const b = a + 1;
      const c = a + cols + 1;
      const dd = c + 1;
      idx.push(a, c, b, b, c, dd);
    }
  }
  const geo = buildGeometry(pos, idx, uvs, null, colors);
  const mat = createPBRMaterial({ map: tex, roughness: 0.78, metalness: 0.0, rimIntensity: 0 });
  mat.vertexColors = true;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'riverbed';
  return mesh;
}

const WATER_VERT = `
varying vec2 vUv;
varying vec3 vWorld;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  vWorld = worldPosition.xyz;
  vec4 mvPosition = viewMatrix * worldPosition;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const WATER_FRAG = `
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uGlow;
uniform vec3 uFoam;
varying vec2 vUv;
varying vec3 vWorld;
#include <common>
#include <fog_pars_fragment>

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 345.45));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm3(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = p * 2.07 + vec2(11.3, 5.7);
    a *= 0.5;
  }
  return v / 0.875;
}
float waterHeight(vec2 ds, float t) {
  vec2 p1 = vec2(ds.x * 0.55, ds.y * 0.34 - t * 0.62);
  vec2 p2 = vec2(ds.x * 1.35 + 5.2, ds.y * 0.86 - t * 1.15);
  return fbm3(p1) * 0.65 + fbm3(p2) * 0.35;
}
void main() {
  float u = vUv.x * 2.0 - 1.0;
  float edge = 1.0 - abs(u);
  float d = dot(vWorld.xz, vec2(0.70710678, -0.70710678));
  float s = dot(vWorld.xz, vec2(0.70710678, 0.70710678));
  float t = uTime;

  vec2 flowA = vec2(d * 0.42, s * 0.26 - t * 0.62);
  vec2 flowB = vec2(d * 1.05 + 3.7, s * 0.64 - t * 1.35);
  float nA = fbm3(flowA + vec2(0.0, sin(flowA.x * 1.4) * 0.25));
  float nB = fbm3(flowB);
  float nC = fbm3(vec2(d * 2.3 - 4.1, s * 1.25 - t * 2.1) + nB * 0.7);

  float depth = smoothstep(0.0, 0.8, edge);
  vec3 col = mix(uShallow, uDeep, clamp(depth * 0.82 + (nA - 0.5) * 0.5, 0.0, 1.0));

  // sunlit caustic veins
  float vein = smoothstep(0.6, 0.86, nB * 0.62 + nC * 0.55);
  col += uGlow * vein * 0.26;

  // long advected flow streaks
  float streak = smoothstep(0.56, 0.86, fbm3(vec2(d * 1.65, s * 0.19 - t * 0.72) + vec2(nA * 0.35, 0.0)));
  col = mix(col, uGlow * 0.95 + uShallow * 0.5, streak * 0.34);

  // bank foam
  float bankBand = smoothstep(0.6, 0.985, abs(u));
  float foamTex = fbm3(vec2(d * 2.6, s * 1.15 - t * 1.35) + vec2(0.0, nA * 1.1));
  float foam = smoothstep(0.5, 0.86, bankBand * 0.86 + (foamTex - 0.5) * 1.55) * 0.84;
  // breaking crests
  float crest = smoothstep(0.82, 0.95, fbm3(vec2(d * 1.6 + 9.0, s * 0.55 - t * 1.0)) * 0.7 + nC * 0.38);
  foam = max(foam, crest * smoothstep(0.12, 0.6, edge) * 0.6);

  // animated normal → sun specular highlights
  float eps = 0.16;
  float hC = waterHeight(vec2(d, s), t);
  float hD = waterHeight(vec2(d + eps, s), t);
  float hS = waterHeight(vec2(d, s + eps), t);
  float gd = (hD - hC) / eps;
  float gs = (hS - hC) / eps;
  float gx = (gd + gs) * 0.70710678;
  float gz = (gd - gs) * 0.70710678;
  vec3 N = normalize(vec3(-gx * 3.0, 1.0, -gz * 3.0));
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 L = normalize(uSunDir);
  vec3 H = normalize(L + V);
  float ndh = max(dot(N, H), 0.0);
  float spec = pow(ndh, 150.0) * 1.9 + pow(ndh, 22.0) * 0.2;
  float sparkle = pow(ndh, 820.0) * 2.4;
  col += uSunColor * (spec + sparkle) * (0.55 + 0.45 * streak);

  col = mix(col, uFoam, clamp(foam, 0.0, 0.86));
  col = mix(col, uGlow * 0.8 + uShallow * 0.5, smoothstep(0.88, 1.0, abs(u)) * 0.2 * (0.5 + 0.5 * foamTex));

  float alpha = clamp(mix(0.8, 0.94, depth) + foam * 0.12 + streak * 0.04, 0.0, 0.98);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

function buildWater(quality: QualityLevel, textures: THREE.Texture[]): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } {
  const rows = quality === 'low' ? 64 : 104;
  const cols = 12;
  const s0 = -117;
  const s1 = 117;
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= rows; i++) {
    const s = lerp(s0, s1, i / rows);
    const w = riverHalfWidth(s) + 0.12;
    for (let j = 0; j <= cols; j++) {
      const u = j / cols;
      const d = (u * 2 - 1) * w;
      const p = riverPoint(s, d);
      pos.push(p.x, 0.078, p.z);
      uvs.push(u, s);
    }
  }
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j;
      const b = a + 1;
      const c = a + cols + 1;
      const dd = c + 1;
      idx.push(a, c, b, b, c, dd);
    }
  }
  const geo = buildGeometry(pos, idx, uvs, null, null);
  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uTime: { value: 0 },
      uSunDir: { value: SUN_DIRECTION.clone() },
      uSunColor: { value: new THREE.Color(0xffe0a8) },
      uDeep: { value: new THREE.Color(0x0b4a66) },
      uShallow: { value: new THREE.Color(0x1a8fa0) },
      uGlow: { value: new THREE.Color(0x7ff0d8) },
      uFoam: { value: new THREE.Color(0xe2f8f1) },
    },
  ]);
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    transparent: true,
    depthWrite: false,
    fog: true,
    side: THREE.FrontSide,
    toneMapped: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'river-water';
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  void textures;
  return { mesh, material: mat };
}

/* -------------------------------------------------------------------------------------------------
 * Lanes — stone slab roads following LANES paths
 * ----------------------------------------------------------------------------------------------- */

interface RoadRow {
  cx: number;
  cz: number;
  nx: number;
  nz: number;
  miter: number;
  s: number;
}

function buildRoadRows(path: { x: number; z: number }[], step = 3.2): RoadRow[] {
  const segs: { ax: number; az: number; bx: number; bz: number; len: number; dx: number; dz: number }[] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 1e-4) continue;
    segs.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, len, dx: (b.x - a.x) / len, dz: (b.z - a.z) / len });
  }
  const rows: RoadRow[] = [];
  let acc = 0;
  const corner = (x: number, z: number, prev: (typeof segs)[number] | null, next: (typeof segs)[number] | null, s: number): void => {
    const pn = prev ? { x: -prev.dz, z: prev.dx } : { x: -next!.dz, z: next!.dx };
    const nn = next ? { x: -next.dz, z: next.dx } : pn;
    let mx = pn.x + nn.x;
    let mz = pn.z + nn.z;
    const ml = Math.hypot(mx, mz) || 1;
    mx /= ml;
    mz /= ml;
    const cos = Math.max(0.3, mx * pn.x + mz * pn.z);
    rows.push({ cx: x, cz: z, nx: mx, nz: mz, miter: 1 / cos, s });
  };
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    corner(seg.ax, seg.az, i > 0 ? segs[i - 1] : null, seg, acc);
    const nSub = Math.max(1, Math.ceil(seg.len / step));
    for (let k = 1; k < nSub; k++) {
      const t = k / nSub;
      rows.push({ cx: seg.ax + (seg.bx - seg.ax) * t, cz: seg.az + (seg.bz - seg.az) * t, nx: -seg.dz, nz: seg.dx, miter: 1, s: acc + seg.len * t });
    }
    acc += seg.len;
  }
  const last = segs[segs.length - 1];
  corner(last.bx, last.bz, last, null, acc);
  return rows;
}

function buildRoadStrip(rows: RoadRow[], w0: number, w1: number, y: number, uv: 'road' | 'solid', colorFn: (s: number, u: number) => [number, number, number], vTile = 4.2): THREE.BufferGeometry {
  const pos: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const ax = r.cx + r.nx * w0 * r.miter;
    const az = r.cz + r.nz * w0 * r.miter;
    const bx = r.cx + r.nx * w1 * r.miter;
    const bz = r.cz + r.nz * w1 * r.miter;
    pos.push(ax, y, az, bx, y, bz);
    if (uv === 'road') uvs.push(0, r.s / vTile, 1, r.s / vTile);
    else uvs.push(0, r.s / vTile, 1, r.s / vTile);
    const ca = colorFn(r.s, 0);
    const cb = colorFn(r.s, 1);
    colors.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2]);
    if (i < rows.length - 1) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      idx.push(a, b, c, b, d, c);
    }
  }
  return buildGeometry(pos, idx, uvs, null, colors);
}

interface CurbBlock {
  x: number;
  z: number;
  ry: number;
  len: number;
  tilt: number;
  shade: number;
  green: number;
}

function buildLanes(quality: QualityLevel, textures: THREE.Texture[], glow: GlowBatch, pools: LightPoolBatch): THREE.Group {
  const group = new THREE.Group();
  group.name = 'lanes';
  const laneTex = makeLaneTexture();
  textures.push(laneTex);
  const halfW = LANE_WIDTH / 2;
  const roadGeos: THREE.BufferGeometry[] = [];
  const curbGeos: THREE.BufferGeometry[] = [];
  const blocks: CurbBlock[] = [];
  const medallions: { x: number; z: number; s: number; rot: number }[] = [];
  const rng = mulberry32(0x1a4e5);
  const laneList = Object.values(LANES);

  for (let li = 0; li < laneList.length; li++) {
    const lane = laneList[li];
    const rows = buildRoadRows(lane.path, 3.0);
    // main road
    const road = buildRoadStrip(rows, -halfW, halfW, 0.05, 'road', (s, u) => {
      const n = valueNoise2(s * 0.22, li * 9.7 + 1.3, 41);
      const edge = Math.abs(u * 2 - 1);
      const b = (0.9 + n * 0.16) * (1 - 0.1 * edge * edge);
      return [b, b * 0.995, b * 0.97];
    });
    roadGeos.push(road);
    // curb strips
    const cl = buildRoadStrip(rows, halfW + 0.02, halfW + 0.64, 0.086, 'solid', (s, u) => {
      const n = valueNoise2(s * 0.3, 5.1 + li * 5, 43);
      const b = 0.42 + n * 0.14 - u * 0.05;
      return [b * 1.04, b, b * 0.9];
    });
    const cr = buildRoadStrip(rows, -(halfW + 0.64), -(halfW + 0.02), 0.086, 'solid', (s, u) => {
      const n = valueNoise2(s * 0.3, 5.1 + li * 5, 43);
      const b = 0.42 + n * 0.14 - (1 - u) * 0.05;
      return [b * 1.04, b, b * 0.9];
    });
    curbGeos.push(cl, cr);

    // curb block placement
    const totalS = rows[rows.length - 1].s;
    for (let s = 1.2; s < totalS - 1.2; s += 1.85) {
      // locate segment
      let ri = 0;
      while (ri < rows.length - 2 && rows[ri + 1].s < s) ri++;
      const a = rows[ri];
      const b = rows[ri + 1];
      const t = clamp((s - a.s) / Math.max(1e-5, b.s - a.s), 0, 1);
      const cx = lerp(a.cx, b.cx, t);
      const cz = lerp(a.cz, b.cz, t);
      const nx = lerp(a.nx, b.nx, t);
      const nz = lerp(a.nz, b.nz, t);
      const miter = lerp(a.miter, b.miter, t);
      const tx = b.cx - a.cx;
      const tz = b.cz - a.cz;
      const tl = Math.hypot(tx, tz) || 1;
      const ry = Math.atan2(-tz / tl, tx / tl);
      for (const side of [-1, 1]) {
        if (rng() < 0.12) continue;
        const off = (halfW + 0.36) * side;
        const x = cx + nx * off * miter;
        const z = cz + nz * off * miter;
        if (Math.abs(x) > 75.5 || Math.abs(z) > 75.5) continue;
        const rd = Math.abs(x - z) * INV_SQRT2;
        if (rd < 9.6) continue; // bridge / crossing zone
        let skip = false;
        for (const bd of [BASES.blue, BASES.red]) {
          if (Math.hypot(x - bd.center.x, z - bd.center.z) < 19.4) skip = true;
        }
        for (const td of TOWER_DEFS) {
          if (Math.hypot(x - td.pos.x, z - td.pos.z) < 4.25) skip = true;
        }
        if (skip) continue;
        blocks.push({
          x,
          z,
          ry: ry + (rng() - 0.5) * 0.05,
          len: 0.72 + rng() * 0.3,
          tilt: (rng() - 0.5) * 0.06,
          shade: 0.82 + rng() * 0.3,
          green: rng() > 0.72 ? 0.1 + rng() * 0.15 : 0,
        });
      }
    }

    // medallions at segment midpoints
    for (let i = 0; i < lane.path.length - 1; i++) {
      const a = lane.path[i];
      const b = lane.path[i + 1];
      const mx = (a.x + b.x) / 2;
      const mz = (a.z + b.z) / 2;
      if (Math.abs(mx - mz) * INV_SQRT2 < 9.5) continue;
      if (Math.hypot(mx - BASES.blue.center.x, mz - BASES.blue.center.z) < 19.5) continue;
      if (Math.hypot(mx - BASES.red.center.x, mz - BASES.red.center.z) < 19.5) continue;
      let tooClose = false;
      for (const td of TOWER_DEFS) if (Math.hypot(mx - td.pos.x, mz - td.pos.z) < 5.4) tooClose = true;
      if (tooClose) continue;
      medallions.push({ x: mx, z: mz, s: 2.0, rot: Math.atan2(-(b.z - a.z), b.x - a.x) });
    }
  }

  // road mesh
  const roadMat = createPBRMaterial({ map: laneTex, roughness: 0.86, metalness: 0.03, rimIntensity: 0 });
  roadMat.vertexColors = true;
  const roadMerged = mergeRawGeometries(roadGeos);
  const roadMesh = addMesh(group, roadMerged, roadMat, { receive: true, name: 'lane-roads' });
  void roadMesh;
  // curb strips
  const curbMat = createPBRMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.02, rimIntensity: 0 });
  curbMat.vertexColors = true;
  const curbMerged = mergeRawGeometries(curbGeos);
  addMesh(group, curbMerged, curbMat, { receive: true, name: 'lane-curbs' });

  // curb blocks instanced
  if (blocks.length > 0) {
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    // round the block silhouette slightly with extra bevel cap: use box with a chamfered top via scale
    const blockMat = createPBRMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.02, rimIntensity: 0 });
    const inst = new THREE.InstancedMesh(boxGeo, blockMat, blocks.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const col = new THREE.Color();
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      p.set(b.x, 0.12, b.z);
      e.set(b.tilt, b.ry, b.tilt * 0.5, 'YXZ');
      q.setFromEuler(e);
      sc.set(b.len, 0.2, 0.42);
      m.compose(p, q, sc);
      inst.setMatrixAt(i, m);
      col.setRGB(0.74 * b.shade, 0.69 * b.shade + b.green * 0.25, 0.6 * b.shade + b.green * 0.1);
      inst.setColorAt(i, col);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.castShadow = false;
    inst.receiveShadow = true;
    inst.name = 'curb-blocks';
    group.add(inst);
  }

  // lane medallions (inlaid compass stars)
  if (medallions.length > 0) {
    const medTex = makeMedallionTexture();
    textures.push(medTex);
    const medGeo = new THREE.PlaneGeometry(1, 1);
    medGeo.rotateX(-Math.PI / 2);
    const medMat = new THREE.MeshBasicMaterial({
      map: medTex,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const inst = new THREE.InstancedMesh(medGeo, medMat, medallions.length);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const e = new THREE.Euler();
    medallions.forEach((md, i) => {
      p.set(md.x, 0.066, md.z);
      e.set(0, -md.rot, 0);
      q.setFromEuler(e);
      s.set(md.s, 1, md.s);
      m.compose(p, q, s);
      inst.setMatrixAt(i, m);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.renderOrder = 2;
    inst.name = 'lane-medallions';
    group.add(inst);
  }

  // warm light pools near lane medallions? none (kept subtle)
  void glow;
  void pools;
  void quality;
  return group;
}

/** Merge geometries that already carry position/normal/uv/color (non-indexed output). */
function mergeRawGeometries(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let total = 0;
  for (const g of list) total += g.index ? g.index.count : g.attributes.position.count;
  const pos = new Float32Array(total * 3);
  const norm = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  const col = new Float32Array(total * 3);
  let o = 0;
  for (const g of list) {
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const u = g.attributes.uv;
    const c = g.attributes.color;
    const idx = g.index;
    const count = idx ? idx.count : p.count;
    for (let i = 0; i < count; i++) {
      const vi = idx ? idx.getX(i) : i;
      pos[(o + i) * 3] = p.getX(vi);
      pos[(o + i) * 3 + 1] = p.getY(vi);
      pos[(o + i) * 3 + 2] = p.getZ(vi);
      if (n) {
        norm[(o + i) * 3] = n.getX(vi);
        norm[(o + i) * 3 + 1] = n.getY(vi);
        norm[(o + i) * 3 + 2] = n.getZ(vi);
      } else {
        norm[(o + i) * 3 + 1] = 1;
      }
      if (u) {
        uv[(o + i) * 2] = u.getX(vi);
        uv[(o + i) * 2 + 1] = u.getY(vi);
      }
      if (c) {
        col[(o + i) * 3] = c.getX(vi);
        col[(o + i) * 3 + 1] = c.getY(vi);
        col[(o + i) * 3 + 2] = c.getZ(vi);
      } else {
        col[(o + i) * 3] = col[(o + i) * 3 + 1] = col[(o + i) * 3 + 2] = 1;
      }
    }
    o += count;
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  merged.setAttribute('color', new THREE.BufferAttribute(col, 3));
  merged.computeBoundingSphere();
  // keep index-free for simplicity
  return merged;
}

/* -------------------------------------------------------------------------------------------------
 * Bridges at the three lane/river crossings
 * ----------------------------------------------------------------------------------------------- */

interface BridgeStats {
  stone: PartSpec[];
  trim: PartSpec[];
  deck: PartSpec[];
}

function addParapet(
  bucket: BridgeStats,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  deckY: number,
  lamps: [boolean, boolean],
  lampColor: number,
  glow: GlowBatch,
  pools: LightPoolBatch,
  lampSize = 3.1,
): void {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  const ux = dx / len;
  const uz = dz / len;
  const ry = Math.atan2(-uz, ux);
  const mx = (x1 + x2) / 2;
  const mz = (z1 + z2) / 2;
  // bottom rail
  bucket.stone.push(makePart(new THREE.BoxGeometry(len, 0.22, 0.4), mx, deckY + 0.11, mz, ry));
  // balusters
  const count = Math.max(2, Math.floor(len / 1.18));
  for (let i = 1; i < count; i++) {
    const t = i / count;
    const bx = x1 + dx * t;
    const bz = z1 + dz * t;
    const h = i % 2 === 0 ? 0.52 : 0.42;
    bucket.stone.push(makePart(new THREE.BoxGeometry(0.22, h, 0.24), bx, deckY + 0.2 + h / 2, bz, ry));
  }
  // handrail
  bucket.stone.push(makePart(new THREE.BoxGeometry(len, 0.15, 0.48), mx, deckY + 0.86, mz, ry));
  bucket.trim.push(makePart(new THREE.BoxGeometry(len, 0.045, 0.52), mx, deckY + 0.955, mz, ry));
  // end posts
  const ends: [number, number, boolean][] = [
    [x1, z1, lamps[0]],
    [x2, z2, lamps[1]],
  ];
  for (const [px, pz, hasLamp] of ends) {
    bucket.stone.push(makePart(new THREE.BoxGeometry(0.62, 0.28, 0.62), px, deckY + 0.14, pz, ry));
    bucket.stone.push(makePart(new THREE.BoxGeometry(0.5, 0.95, 0.5), px, deckY + 0.72, pz, ry));
    bucket.trim.push(makePart(new THREE.BoxGeometry(0.6, 0.09, 0.6), px, deckY + 1.23, pz, ry));
    // cap: 4-sided pyramid
    const cap = new THREE.ConeGeometry(0.46, 0.34, 4, 1);
    cap.rotateY(Math.PI / 4);
    bucket.stone.push(makePart(cap, px, deckY + 1.44, pz, ry));
    if (hasLamp) {
      // lantern cage + light
      bucket.trim.push(makePart(new THREE.BoxGeometry(0.36, 0.44, 0.36), px, deckY + 1.86, pz, ry));
      bucket.trim.push(makePart(new THREE.BoxGeometry(0.44, 0.06, 0.44), px, deckY + 2.1, pz, ry));
      bucket.trim.push(makePart(new THREE.ConeGeometry(0.34, 0.2, 4), px, deckY + 2.23, pz, ry));
      bucket.deck.push(makePart(new THREE.BoxGeometry(0.24, 0.32, 0.24), px, deckY + 1.86, pz, ry, 1, '#ffffff'));
      glow.add(px, deckY + 1.9, pz, lampSize, lampColor, px * 0.7 + pz * 0.3);
      pools.add(px, pz, 4.6, lampColor);
    }
  }
}

function buildBridges(quality: QualityLevel, textures: THREE.Texture[], glow: GlowBatch, pools: LightPoolBatch): THREE.Group {
  const group = new THREE.Group();
  group.name = 'bridges';
  const stone: PartSpec[] = [];
  const trim: PartSpec[] = [];
  const lamps: PartSpec[] = [];
  const deckPlanes: PartSpec[] = [];
  const bridgeTex = makeBridgeTexture();
  textures.push(bridgeTex);
  const deckY = 0.085;

  // ---- central bridge across the river at origin (along mid lane, NE–SW)
  {
    const len = 16.4;
    const width = 7.5;
    const ux = INV_SQRT2;
    const uz = -INV_SQRT2;
    const ry = Math.PI / 4;
    // slab + side beams
    stone.push(makePart(new THREE.BoxGeometry(len, 0.46, width), 0, deckY - 0.23, 0, ry, 1, '#d8d0c0'));
    for (const side of [-1, 1]) {
      const ox = -uz * side * (width / 2 - 0.28);
      const oz = ux * side * (width / 2 - 0.28);
      stone.push(makePart(new THREE.BoxGeometry(len + 1.2, 0.62, 0.56), ox, deckY - 0.3, oz, ry, 1, '#9c9484'));
      // arch-ish underside ribs
      const rx = -uz * side * (width / 2 - 1.3);
      const rz = ux * side * (width / 2 - 1.3);
      stone.push(makePart(new THREE.BoxGeometry(len * 0.72, 0.42, 0.5), rx, deckY - 0.6, rz, ry, 1, '#857d6f'));
    }
    // top pavement plane (uv 0..1 across whole bridge)
    const top = new THREE.PlaneGeometry(len - 0.3, width - 0.3, 1, 1);
    top.rotateX(-Math.PI / 2);
    deckPlanes.push(makePart(top, 0, deckY + 0.008, 0, ry));
    // railings
    const halfW = width / 2 - 0.22;
    const halfL = len / 2 - 0.28;
    const lampCol = 0xffc978;
    for (const side of [-1, 1]) {
      const ox = -uz * side * halfW;
      const oz = ux * side * halfW;
      addParapet(
        { stone, trim, deck: lamps },
        ox - ux * halfL,
        oz - uz * halfL,
        ox + ux * halfL,
        oz + uz * halfL,
        deckY,
        [true, true],
        lampCol,
        glow,
        pools,
      );
    }
  }

  // ---- corner bridge plazas where top/bottom lanes bend across the river
  const cornerDefs: { cx: number; cz: number; along: 'x' | 'z'; rail: [number, number][][]; lamps: [boolean, boolean][]; label: string }[] = [
    {
      cx: -64,
      cz: -64,
      along: 'z',
      rail: [
        [
          [-57.7, -70.4],
          [-70.4, -70.4],
        ],
        [
          [-70.4, -70.4],
          [-70.4, -57.7],
        ],
      ],
      lamps: [
        [true, true],
        [false, true],
      ],
      label: 'nw',
    },
    {
      cx: 64,
      cz: 64,
      along: 'z',
      rail: [
        [
          [57.7, 70.4],
          [70.4, 70.4],
        ],
        [
          [70.4, 70.4],
          [70.4, 57.7],
        ],
      ],
      lamps: [
        [true, true],
        [false, true],
      ],
      label: 'se',
    },
  ];
  for (const cd of cornerDefs) {
    const size = 12.8;
    // slab
    stone.push(makePart(new THREE.BoxGeometry(size, 0.46, size), cd.cx, deckY - 0.23, cd.cz, 0, 1, '#d8d0c0'));
    // side beams on river-facing edges
    const edge = (ox: number, oz: number, w: number, d: number, h: number, y: number, col: string): void => {
      stone.push(makePart(new THREE.BoxGeometry(w, h, d), cd.cx + ox, y, cd.cz + oz, 0, 1, col));
    };
    if (cd.label === 'nw') {
      edge(0, -size / 2 + 0.4, size + 0.5, 0.8, 0.66, deckY - 0.3, '#9c9484');
      edge(-size / 2 + 0.4, 0, 0.8, size + 0.5, 0.66, deckY - 0.3, '#9c9484');
      edge(0, 0, size * 0.6, 0.5, 0.5, deckY - 0.62, '#857d6f');
    } else {
      edge(0, size / 2 - 0.4, size + 0.5, 0.8, 0.66, deckY - 0.3, '#9c9484');
      edge(size / 2 - 0.4, 0, 0.8, size + 0.5, 0.66, deckY - 0.3, '#9c9484');
      edge(0, 0, size * 0.6, 0.5, 0.5, deckY - 0.62, '#857d6f');
    }
    const top = new THREE.PlaneGeometry(size - 0.2, size - 0.2, 1, 1);
    top.rotateX(-Math.PI / 2);
    deckPlanes.push(makePart(top, cd.cx, deckY + 0.008, cd.cz, 0));
    for (let i = 0; i < cd.rail.length; i++) {
      const [a, b] = cd.rail[i];
      addParapet({ stone, trim, deck: lamps }, a[0], a[1], b[0], b[1], deckY, cd.lamps[i], 0xffc978, glow, pools);
    }
  }

  // merge buckets
  const stoneMat = createPBRMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.03, rimIntensity: 0 });
  stoneMat.vertexColors = true;
  addMesh(group, mergeParts(stone), stoneMat, { cast: true, receive: true, name: 'bridge-stone' });
  const trimMat = createPBRMaterial({ color: '#e9c27a', roughness: 0.34, metalness: 0.85, rimIntensity: 0.25, rimColor: '#fff0c0' });
  trimMat.vertexColors = true;
  addMesh(group, mergeParts(trim), trimMat, { cast: true, receive: false, name: 'bridge-brass' });
  const lampMat = createPBRMaterial({ color: '#3a2a1a', emissive: '#ffcf85', emissiveIntensity: 1.5, roughness: 0.45, metalness: 0.2, rimIntensity: 0 });
  lampMat.vertexColors = true;
  addMesh(group, mergeParts(lamps), lampMat, { name: 'bridge-lantern-cores' });
  const deckMat = createPBRMaterial({ map: bridgeTex, roughness: 0.84, metalness: 0.04, rimIntensity: 0 });
  addMesh(group, mergeParts(deckPlanes), deckMat, { receive: true, name: 'bridge-pavement' });

  // glowing crossing medallions on the bridge centres
  const medTex = makeMedallionTexture();
  textures.push(medTex);
  const medMat = new THREE.MeshBasicMaterial({
    map: medTex,
    transparent: true,
    opacity: 0.75,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const medGeo = new THREE.PlaneGeometry(1, 1);
  medGeo.rotateX(-Math.PI / 2);
  const meds: [number, number, number][] = [
    [0, 0, 5.6],
    [-64, -64, 4.6],
    [64, 64, 4.6],
  ];
  for (const [x, z, s] of meds) {
    const mesh = new THREE.Mesh(medGeo, medMat);
    mesh.position.set(x, deckY + 0.03, z);
    mesh.scale.set(s, 1, s);
    mesh.renderOrder = 4;
    mesh.name = 'bridge-medallion';
    group.add(mesh);
  }
  void quality;
  return group;
}

/* -------------------------------------------------------------------------------------------------
 * Base platforms (floors + gate steps + side walls)
 * ----------------------------------------------------------------------------------------------- */

function buildBasePlatforms(
  quality: QualityLevel,
  textures: THREE.Texture[],
  runeRingTex: THREE.Texture,
  glow: GlowBatch,
  pools: LightPoolBatch,
): { group: THREE.Group; updaters: ((time: number) => void)[] } {
  const group = new THREE.Group();
  group.name = 'base-platforms';
  const stoneSteps: PartSpec[] = [];
  const trimParts: PartSpec[] = [];
  const sideMat = createPBRMaterial({ color: '#4a4f5c', roughness: 0.85, metalness: 0.1, rimIntensity: 0 });
  const platforms = new THREE.Group();
  const ringMats: THREE.MeshBasicMaterial[] = [];
  const updaters: ((time: number) => void)[] = [];

  (['blue', 'red'] as const).forEach((team, ti) => {
    const base = BASES[team];
    const art = TEAM_ART[team];
    const bx = base.center.x;
    const bz = base.center.z;
    const floorTex = makeBaseFloorTexture(team);
    textures.push(floorTex);
    const floorMat = createPBRMaterial({ map: floorTex, roughness: 0.58, metalness: 0.18, rimIntensity: 0 });
    const floorGeo = new THREE.CircleGeometry(BASE_PLATFORM_RADIUS, quality === 'low' ? 64 : 96);
    floorGeo.rotateX(-Math.PI / 2);
    const floor = addMesh(platforms, floorGeo, floorMat, { receive: true, name: `base-floor-${team}` });
    floor.position.set(bx, 0.105, bz);

    // platform side ring
    const sideGeo = new THREE.CylinderGeometry(BASE_PLATFORM_RADIUS, BASE_PLATFORM_RADIUS + 0.25, 0.38, quality === 'low' ? 48 : 96, 1, true);
    const side = addMesh(platforms, sideGeo, sideMat, { receive: true });
    side.position.set(bx, 0.105 - 0.19, bz);

    // brass inlay rings
    const ringGeos: [number, number][] = [
      [14.86, 0.11],
      [13.6, 0.06],
      [7.34, 0.075],
      [4.3, 0.07],
    ];
    for (const [rr, tube] of ringGeos) {
      const tg = new THREE.TorusGeometry(rr, tube, 6, 96);
      tg.rotateX(-Math.PI / 2);
      trimParts.push(makePart(tg, bx, 0.114, bz));
    }

    // gate steps
    for (const ga of base.gates) {
      const dirX = Math.cos(ga);
      const dirZ = Math.sin(ga);
      const ry = -ga;
      const stepDefs: [number, number][] = [
        [15.42, 0.09],
        [16.28, 0.07],
        [17.12, 0.052],
      ];
      for (const [rr, top] of stepDefs) {
        stoneSteps.push(
          makePart(new THREE.BoxGeometry(0.96, 0.28, 7.5), bx + dirX * rr, top - 0.14, bz + dirZ * rr, ry, 1, '#c9bfa8'),
        );
      }
      // gold threshold line at the platform edge
      trimParts.push(makePart(new THREE.BoxGeometry(0.14, 0.06, 6.9), bx + dirX * 15.02, 0.118, bz + dirZ * 15.02, ry));
      // side cheek blocks
      for (const s of [-1, 1]) {
        const px = bx + dirX * 15.4 - dirZ * s * 3.95;
        const pz = bz + dirZ * 15.4 + dirX * s * 3.95;
        stoneSteps.push(makePart(new THREE.BoxGeometry(1.0, 0.44, 0.5), px, 0.2, pz, ry, 1, '#a79d88'));
      }
    }

    // pulsing rune ring over the enamel band
    const ringMat = new THREE.MeshBasicMaterial({
      map: runeRingTex,
      color: art.glowHex,
      transparent: true,
      opacity: 0.32,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    ringMats.push(ringMat);
    const ringGeo = new THREE.PlaneGeometry(1, 1);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(bx, 0.118, bz);
    ring.scale.set(13.4, 1, 13.4);
    ring.renderOrder = 3;
    ring.name = `base-rune-ring-${team}`;
    platforms.add(ring);

    pools.add(bx, bz, 23, art.primaryHex);
    // decorative gate light pools
    for (const ga of base.gates) {
      pools.add(bx + Math.cos(ga) * 17.2, bz + Math.sin(ga) * 17.2, 7.5, art.glowHex);
    }
    const phase = ti * Math.PI * 0.65;
    updaters.push((time) => {
      ringMat.opacity = 0.26 + 0.1 * Math.sin(time * 1.8 + phase);
    });
  });
  group.add(platforms);

  // shared steps mesh
  const stepMat = createPBRMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.03, rimIntensity: 0 });
  stepMat.vertexColors = true;
  addMesh(group, mergeParts(stoneSteps), stepMat, { receive: true, cast: false, name: 'gate-steps' });
  const trimMat = createPBRMaterial({ color: '#edc67f', roughness: 0.3, metalness: 0.88, rimIntensity: 0.3, rimColor: '#fff0c8', emissive: '#3a2a0c', emissiveIntensity: 0.25 });
  addMesh(group, mergeParts(trimParts), trimMat, { name: 'base-brass-inlays' });

  void ringMats;
  void glow;
  return { group, updaters };
}

/* -------------------------------------------------------------------------------------------------
 * Tower pedestals (18) — ground rings, rune stones, pulsing team halos. Centre stays clear.
 * ----------------------------------------------------------------------------------------------- */

function buildTowerPedestals(
  quality: QualityLevel,
  textures: THREE.Texture[],
  runeRingTex: THREE.Texture,
  glow: GlowBatch,
  pools: LightPoolBatch,
): { group: THREE.Group; ringMat: THREE.MeshBasicMaterial } {
  const group = new THREE.Group();
  group.name = 'tower-pedestals';
  const lowQ = quality === 'low';
  // top discs per team
  const discGeo = new THREE.CircleGeometry(3.3, lowQ ? 30 : 44);
  discGeo.rotateX(-Math.PI / 2);
  for (const team of ['blue', 'red'] as const) {
    const art = TEAM_ART[team];
    const tex = makeTowerTopTexture(team);
    textures.push(tex);
    const mat = createPBRMaterial({ map: tex, roughness: 0.62, metalness: 0.16, rimIntensity: 0 });
    const towers = TOWER_DEFS.filter((t) => t.team === team);
    const inst = new THREE.InstancedMesh(discGeo, mat, towers.length);
    const m = new THREE.Matrix4();
    towers.forEach((t, i) => {
      m.makeTranslation(t.pos.x, 0.104, t.pos.z);
      inst.setMatrixAt(i, m);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.receiveShadow = true;
    inst.name = `tower-disc-${team}`;
    group.add(inst);
    void art;
  }
  // stone rims (torus) for all 18
  {
    const rimGeo = new THREE.TorusGeometry(3.24, 0.14, 6, lowQ ? 26 : 40);
    rimGeo.rotateX(-Math.PI / 2);
    const rimMat = createPBRMaterial({ color: '#b3a992', roughness: 0.86, metalness: 0.04, rimIntensity: 0 });
    const inst = new THREE.InstancedMesh(rimGeo, rimMat, TOWER_DEFS.length);
    const m = new THREE.Matrix4();
    TOWER_DEFS.forEach((t, i) => {
      m.makeTranslation(t.pos.x, 0.088, t.pos.z);
      inst.setMatrixAt(i, m);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.receiveShadow = true;
    inst.name = 'tower-rims';
    group.add(inst);
  }
  // 4 rune plinths + gems per tower
  {
    const plinthParts: PartSpec[] = [
      makePart(new THREE.BoxGeometry(0.44, 0.2, 0.44), 0, 0.1, 0, 0, 1, '#fff1d6'),
      makePart(new THREE.CylinderGeometry(0.13, 0.19, 0.56, 4), 0, 0.48, 0, Math.PI / 4, 1, '#f2e4c8'),
      makePart(new THREE.BoxGeometry(0.3, 0.07, 0.3), 0, 0.79, 0, 0, 1, '#ffe2a2'),
    ];
    const plinthGeo = mergeParts(plinthParts);
    const plinthMat = createPBRMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0.06, rimIntensity: 0 });
    plinthMat.vertexColors = true;
    const gemGeo = new THREE.OctahedronGeometry(0.17, 0);
    const gemMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const count = TOWER_DEFS.length * 4;
    const plinths = new THREE.InstancedMesh(plinthGeo, plinthMat, count);
    const gems = new THREE.InstancedMesh(gemGeo, gemMat, count);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const s = new THREE.Vector3(1, 1, 1);
    const col = new THREE.Color();
    let k = 0;
    for (const t of TOWER_DEFS) {
      const art = TEAM_ART[t.team];
      col.set(art.glowHex);
      for (let j = 0; j < 4; j++) {
        const a = Math.PI / 4 + (j * Math.PI) / 2;
        const px = t.pos.x + Math.cos(a) * 2.98;
        const pz = t.pos.z + Math.sin(a) * 2.98;
        p.set(px, 0.104, pz);
        e.set(0, -a + Math.PI / 2, 0);
        q.setFromEuler(e);
        m.compose(p, q, s);
        plinths.setMatrixAt(k, m);
        p.set(px, 0.104 + 0.99, pz);
        e.set(0, -a, 0);
        q.setFromEuler(e);
        m.compose(p, q, s);
        gems.setMatrixAt(k, m);
        gems.setColorAt(k, col);
        glow.add(px, 1.11, pz, 1.9, art.glowHex, k * 1.37);
        k++;
      }
      pools.add(t.pos.x, t.pos.z, 9.6, art.primaryHex);
    }
    plinths.instanceMatrix.needsUpdate = true;
    gems.instanceMatrix.needsUpdate = true;
    if (gems.instanceColor) gems.instanceColor.needsUpdate = true;
    plinths.castShadow = true;
    plinths.receiveShadow = true;
    plinths.name = 'tower-plinths';
    gems.name = 'tower-gems';
    group.add(plinths, gems);
  }
  // pulsing team halo rings on the ground
  let ringMat: THREE.MeshBasicMaterial;
  {
    const ringGeo = new THREE.PlaneGeometry(1, 1);
    ringGeo.rotateX(-Math.PI / 2);
    ringMat = new THREE.MeshBasicMaterial({
      map: runeRingTex,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const inst = new THREE.InstancedMesh(ringGeo, ringMat, TOWER_DEFS.length);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3(9.4, 1, 9.4);
    const col = new THREE.Color();
    TOWER_DEFS.forEach((t, i) => {
      p.set(t.pos.x, 0.116, t.pos.z);
      m.compose(p, q, s);
      inst.setMatrixAt(i, m);
      col.set(TEAM_ART[t.team].glowHex);
      inst.setColorAt(i, col);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.renderOrder = 3;
    inst.name = 'tower-halos';
    group.add(inst);
  }
  return { group, ringMat };
}

/* -------------------------------------------------------------------------------------------------
 * Camp clearings (8) — dirt pad, type-coloured rune ring, 2 rune pylons, ownership handled in props.
 * ----------------------------------------------------------------------------------------------- */

const CAMP_RING_COLORS: Record<string, number> = {
  blueBuff: 0x5fdcff,
  redBuff: 0xff7d4a,
  boar: 0xffd27a,
  beetle: 0xffcf5a,
  tyrant: 0xff6b35,
  overlord: 0x9c7bff,
};

const CAMP_TINTS: Record<string, [number, number, number]> = {
  blueBuff: [0.62, 0.76, 0.94],
  redBuff: [0.94, 0.6, 0.46],
  boar: [0.78, 0.68, 0.54],
  beetle: [0.94, 0.82, 0.58],
  tyrant: [0.94, 0.6, 0.46],
  overlord: [0.64, 0.68, 0.94],
};

function buildCampClearings(
  quality: QualityLevel,
  textures: THREE.Texture[],
  runeRingTex: THREE.Texture,
): { group: THREE.Group; ringMat: THREE.MeshBasicMaterial; gems: { x: number; y: number; z: number; color: number }[] } {
  const group = new THREE.Group();
  group.name = 'camp-clearings';
  const camps = CAMP_DEFS.filter((c) => !c.isBoss);
  let ringMat!: THREE.MeshBasicMaterial;
  const gems: { x: number; y: number; z: number; color: number }[] = [];
  // dirt decals
  {
    const dirtTex = makeCampDirtTexture();
    textures.push(dirtTex);
    const geo = new THREE.CircleGeometry(4.9, quality === 'low' ? 28 : 40);
    geo.rotateX(-Math.PI / 2);
    const mat = createPBRMaterial({ map: dirtTex, roughness: 1, metalness: 0, transparent: true, depthWrite: false, rimIntensity: 0 });
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = -1;
    mat.polygonOffsetUnits = -2;
    const inst = new THREE.InstancedMesh(geo, mat, camps.length);
    const m = new THREE.Matrix4();
    const col = new THREE.Color();
    camps.forEach((c, i) => {
      const rot = hash2(i, 7, 13) * TAU;
      m.compose(new THREE.Vector3(c.pos.x, 0.032, c.pos.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot, 0)), new THREE.Vector3(1, 1, 1));
      inst.setMatrixAt(i, m);
      const t = CAMP_TINTS[c.type] ?? [1, 1, 1];
      col.setRGB(t[0], t[1], t[2]);
      inst.setColorAt(i, col);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.receiveShadow = true;
    inst.renderOrder = 1;
    inst.name = 'camp-dirt';
    group.add(inst);
  }
  // rune rings
  {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    ringMat = new THREE.MeshBasicMaterial({
      map: runeRingTex,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const inst = new THREE.InstancedMesh(geo, ringMat, camps.length);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3(6.9, 1, 6.9);
    const col = new THREE.Color();
    camps.forEach((c, i) => {
      p.set(c.pos.x, 0.062, c.pos.z);
      m.compose(p, q, s);
      inst.setMatrixAt(i, m);
      col.set(CAMP_RING_COLORS[c.type] ?? 0xffd27a);
      inst.setColorAt(i, col);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.renderOrder = 3;
    inst.name = 'camp-rune-rings';
    group.add(inst);
  }
  // rune pylons: 2 per camp placed off the lane-facing axis
  {
    const parts: PartSpec[] = [];
    for (let ci = 0; ci < camps.length; ci++) {
      const camp = camps[ci];
      // nearest lane direction
      let best = Infinity;
      let bp = { x: 0, z: 0 };
      for (const lane of Object.values(LANES)) {
        const np = nearestPointOnPolyline(camp.pos, lane.path);
        if (np.distance < best) {
          best = np.distance;
          bp = np.point;
        }
      }
      const baseAng = Math.atan2(bp.z - camp.pos.z, bp.x - camp.pos.x) + Math.PI / 2;
      const gcol = CAMP_RING_COLORS[camp.type] ?? 0xffd27a;
      for (const side of [-1, 1]) {
        const a = baseAng + side * (0.22 + hash2(ci, side + 3, 5) * 0.2);
        const rr = 4.15 + hash2(ci, side + 9, 19) * 0.35;
        const px = camp.pos.x + Math.cos(a) * rr;
        const pz = camp.pos.z + Math.sin(a) * rr;
        const ry = -a + Math.PI / 2;
        parts.push(makePart(new THREE.BoxGeometry(0.44, 0.18, 0.44), px, 0.09, pz, ry, 1, '#a89f8c'));
        parts.push(makePart(new THREE.CylinderGeometry(0.15, 0.22, 0.62, 5), px, 0.48, pz, ry, 1, '#c2b7a0'));
        parts.push(makePart(new THREE.BoxGeometry(0.34, 0.08, 0.34), px, 0.83, pz, ry, 1, '#ffe1a6'));
        gems.push({ x: px, y: 1.06, z: pz, color: gcol });
      }
    }
    const mat = createPBRMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.05, rimIntensity: 0 });
    mat.vertexColors = true;
    const mesh = addMesh(group, mergeParts(parts), mat, { cast: true, receive: true, name: 'camp-pylons' });
    void mesh;
    const gemGeo = new THREE.OctahedronGeometry(0.15, 0);
    const gemMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const inst = new THREE.InstancedMesh(gemGeo, gemMat, gems.length);
    const m = new THREE.Matrix4();
    const col = new THREE.Color();
    gems.forEach((g, i) => {
      m.makeTranslation(g.x, g.y, g.z);
      inst.setMatrixAt(i, m);
      col.set(g.color);
      inst.setColorAt(i, col);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.name = 'camp-pylon-gems';
    group.add(inst);
  }
  return { group, ringMat: ringMat!, gems };
}

/* -------------------------------------------------------------------------------------------------
 * Boss pits — ornate circular arenas at (-38,-38) overlord and (38,38) tyrant.
 * ----------------------------------------------------------------------------------------------- */

function buildBossPits(quality: QualityLevel, textures: THREE.Texture[], glow: GlowBatch, pools: LightPoolBatch): { group: THREE.Group; updaters: ((dt: number, time: number) => void)[] } {
  const group = new THREE.Group();
  group.name = 'boss-pits';
  const updaters: ((dt: number, time: number) => void)[] = [];
  const rimParts: PartSpec[] = [];
  const lowQ = quality === 'low';

  for (const pit of BOSS_PITS) {
    const theme = BOSS_THEMES[pit.id];
    const { x, z } = pit.pos;
    // floor
    const floorTex = makeBossFloorTexture(pit.id);
    textures.push(floorTex);
    const floorMat = createPBRMaterial({ map: floorTex, roughness: 0.56, metalness: 0.22, rimIntensity: 0, emissive: theme.primary, emissiveIntensity: 0.06 });
    const floorGeo = new THREE.CircleGeometry(pit.radius + 0.42, lowQ ? 48 : 80);
    floorGeo.rotateX(-Math.PI / 2);
    const floor = addMesh(group, floorGeo, floorMat, { receive: true, name: `boss-floor-${pit.id}` });
    floor.position.set(x, 0.166, z);

    // rim torus + side cylinder
    const rimGeo = new THREE.TorusGeometry(pit.radius + 0.42, 0.27, 8, lowQ ? 40 : 72);
    rimGeo.rotateX(-Math.PI / 2);
    rimParts.push(makePart(rimGeo, x, 0.16, z, 0, 1, '#6e675f'));
    const sideGeo = new THREE.CylinderGeometry(pit.radius + 0.5, pit.radius + 0.66, 0.46, lowQ ? 40 : 72, 1, true);
    rimParts.push(makePart(sideGeo, x, 0.166 - 0.23, z, 0, 1, '#4a4640'));
    // segmented stone curb blocks around the rim (leave 4 gates clear)
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * TAU;
      let open = false;
      for (let k = 0; k < 4; k++) {
        const gap = (k / 4) * TAU;
        let diff = Math.abs(a - gap);
        if (diff > Math.PI) diff = TAU - diff;
        if (diff < 0.27) open = true;
      }
      if (open) continue;
      const rr = pit.radius + 0.42;
      rimParts.push(makePart(new THREE.BoxGeometry(1.05, 0.24, 0.5), x + Math.cos(a) * rr, 0.32, z + Math.sin(a) * rr, -a + Math.PI / 2, 1, '#857c6f'));
    }

    // outer additive rune ring (slow spin)
    const ringTex = makeBossGlowTexture(pit.id, false);
    textures.push(ringTex);
    const ringMat = new THREE.MeshBasicMaterial({
      map: ringTex,
      color: theme.primary,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const ringHolder = new THREE.Group();
    ringHolder.position.set(x, 0.19, z);
    const ringGeo = new THREE.PlaneGeometry(1, 1);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.scale.set(20.6, 1, 20.6);
    ringMesh.renderOrder = 4;
    ringHolder.add(ringMesh);
    group.add(ringHolder);

    // inner swirl additive decal (counter-rotating)
    const swirlTex = makeBossGlowTexture(pit.id, true);
    textures.push(swirlTex);
    const swirlMat = new THREE.MeshBasicMaterial({
      map: swirlTex,
      color: theme.secondary,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const swirlHolder = new THREE.Group();
    swirlHolder.position.set(x, 0.2, z);
    swirlHolder.scale.setScalar(12.8);
    const swirlMesh = new THREE.Mesh(ringGeo, swirlMat);
    swirlMesh.renderOrder = 4;
    swirlHolder.add(swirlMesh);
    group.add(swirlHolder);

    const state = { ring: 0, swirl: 0, speed: pit.id === 'overlord' ? 0.07 : -0.06 };
    updaters.push((dt, time) => {
      state.ring += state.speed * dt;
      state.swirl -= state.speed * 0.8 * dt;
      ringHolder.rotation.y = state.ring;
      swirlHolder.rotation.y = state.swirl;
      ringMat.opacity = 0.66 + 0.2 * Math.sin(time * 1.4 + (pit.id === 'overlord' ? 0 : 2.1));
      swirlMat.opacity = 0.44 + 0.16 * Math.sin(time * 1.1 + (pit.id === 'overlord' ? 1.2 : 0.4));
    });

    // rims glow points
    pools.add(x, z, 27, theme.pool);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU + Math.PI / 4;
      glow.add(x + Math.cos(a) * 9.9, 0.9, z + Math.sin(a) * 9.9, 4.4, theme.glow, k * 1.7 + (pit.id === 'overlord' ? 0.5 : 2.3));
    }
  }

  const rimMat = createPBRMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0.06, rimIntensity: 0 });
  rimMat.vertexColors = true;
  addMesh(group, mergeParts(rimParts), rimMat, { cast: true, receive: true, name: 'boss-pit-rims' });
  void glow;
  return { group, updaters };
}

/* -------------------------------------------------------------------------------------------------
 * Layer assembly
 * ----------------------------------------------------------------------------------------------- */

export function createTerrainLayer(quality: QualityLevel): WorldLayer {
  const preset = QUALITY_PRESETS[quality];
  void preset;
  const group = new THREE.Group();
  group.name = 'world-terrain-layer';
  const textures: THREE.Texture[] = [];
  const glow = new GlowBatch();
  const pools = new LightPoolBatch();
  const updaters: ((dt: number, time: number) => void)[] = [];

  // ground detail noise
  const detail = makeDetailNoiseTexture();
  textures.push(detail);

  // 1) inner terrain + outer highlands
  const ground = buildInnerTerrain(quality, detail, textures);
  group.add(ground);
  const outer = buildOuterHighlands(quality, detail, textures);
  group.add(outer);

  // 2) riverbed + water
  const riverbed = buildRiverbed(quality, textures);
  group.add(riverbed);
  const water = buildWater(quality, textures);
  group.add(water.mesh);

  // 3) lanes
  const lanes = buildLanes(quality, textures, glow, pools);
  group.add(lanes);

  // 4) bridges
  const bridges = buildBridges(quality, textures, glow, pools);
  group.add(bridges);

  // shared rune ring decal texture (base rings, tower halos, camp rings)
  const runeRingTex = makeRuneRingTexture();
  textures.push(runeRingTex);

  // 5) base platforms
  const bases = buildBasePlatforms(quality, textures, runeRingTex, glow, pools);
  group.add(bases.group);
  for (const fn of bases.updaters) updaters.push((_dt, time) => fn(time));

  // 6) tower pedestals
  const towers = buildTowerPedestals(quality, textures, runeRingTex, glow, pools);
  group.add(towers.group);

  // 7) camp clearings
  const camps = buildCampClearings(quality, textures, runeRingTex);
  group.add(camps.group);
  for (const g of camps.gems) glow.add(g.x, g.y, g.z, 1.9, g.color, g.x * 0.37 + g.z * 0.21);

  // 8) boss pits
  const pits = buildBossPits(quality, textures, glow, pools);
  group.add(pits.group);
  for (const fn of pits.updaters) updaters.push(fn);

  // glow halos + light pools
  const glowMesh = glow.build(0.62);
  if (glowMesh) group.add(glowMesh);
  const poolMesh = pools.build(0.22);
  if (poolMesh) group.add(poolMesh);

  const update = (dt: number, time: number): void => {
    water.material.uniforms.uTime.value = time;
    glow.update(time);
    pools.update(time);
    towers.ringMat.opacity = 0.28 + 0.11 * Math.sin(time * 2.0);
    camps.ringMat.opacity = 0.4 + 0.12 * Math.sin(time * 1.9 + 0.8);
    for (const fn of updaters) fn(dt, time);
  };

  const dispose = (): void => {
    disposeObject3D(group);
    glow.dispose();
    pools.dispose();
    water.material.dispose();
    for (const t of textures) {
      try {
        t.dispose();
      } catch {
        /* already disposed */
      }
    }
  };

  return { group, update, dispose };
}
