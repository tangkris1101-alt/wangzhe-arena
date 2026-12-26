/**
 * heroParts.ts — procedural modelling toolkit shared by the 10 hero models.
 *
 * Coordinate convention (also used by heroRig.ts / heroes.ts):
 *   - Model space: feet on y = 0, +Y up, the hero faces +Z.
 *   - The hero's LEFT side is +X, so right-hand weapons live on -X.
 *   - Geometric parts are authored directly in model space (absolute coordinates)
 *     for intuitive "sculpting"; `assembleHero` re-bases them onto rig nodes using
 *     the node pivots (joint positions declared in model space).
 *
 * Rendering approach:
 *   - Every rigid node merges its parts per "surface" (skin / hair / cloth / metal /
 *     glow / teamGlow) into ONE vertex-coloured BufferGeometry. That keeps draw calls
 *     low while allowing rich layered colour work (gradients, trims, team colour).
 *   - Colours are baked as linear vertex colours; the four PBR surfaces use white
 *     vertex-coloured `MeshStandardMaterial`s built via materials.createPBRMaterial
 *     (rim light included). Emissive ornaments use materials.createGlowMaterial.
 *   - Primitives are shared through a module-level geometry cache; merged per-node
 *     geometry is cached by heroRig.ts per hero/team so repeated instances share it.
 */
import * as THREE from 'three';
import {
  createBladeGeometry,
  createCapeGeometry,
  createCrystalGeometry,
  createGlowMaterial,
  createPBRMaterial,
  createRockGeometry,
  createStarShape,
  paletteFor,
} from './materials';
import { HEROES } from '../../data/heroes';
import type { HeroId, Team } from '../../sim/types';

export type Vec3 = [number, number, number];
export type ColorInput = string | THREE.Color;

/** Material families used by hero geometry. */
export type HeroSurface = 'skin' | 'hair' | 'cloth' | 'metal' | 'glow' | 'teamGlow';
export const HERO_SURFACES: readonly HeroSurface[] = ['skin', 'hair', 'cloth', 'metal', 'glow', 'teamGlow'];

export interface HeroMaterialSet {
  skin: THREE.MeshStandardMaterial;
  hair: THREE.MeshStandardMaterial;
  cloth: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  glow: THREE.MeshStandardMaterial;
  teamGlow: THREE.MeshStandardMaterial;
}

/**
 * Materials are created per model instance so `flash()` can safely tint them
 * without leaking into another model that shares the same cached geometry.
 */
export function createHeroMaterials(glowHex: string, teamGlowHex: string, rimHex: string): HeroMaterialSet {
  const skin = createPBRMaterial({
    color: '#ffffff',
    metalness: 0.02,
    roughness: 0.54,
    rimColor: rimHex,
    rimIntensity: 0.34,
    rimPower: 2.5,
  });
  const hair = createPBRMaterial({
    color: '#ffffff',
    metalness: 0.14,
    roughness: 0.4,
    rimColor: rimHex,
    rimIntensity: 0.56,
    rimPower: 2.3,
  });
  const cloth = createPBRMaterial({
    color: '#ffffff',
    metalness: 0.04,
    roughness: 0.76,
    rimColor: rimHex,
    rimIntensity: 0.42,
    rimPower: 2.6,
    side: THREE.DoubleSide,
  });
  const metal = createPBRMaterial({
    color: '#ffffff',
    metalness: 0.52,
    roughness: 0.31,
    rimColor: rimHex,
    rimIntensity: 0.72,
    rimPower: 2.0,
  });
  metal.envMapIntensity = 1.1;
  skin.vertexColors = true;
  hair.vertexColors = true;
  cloth.vertexColors = true;
  metal.vertexColors = true;
  const glow = createGlowMaterial(glowHex, 2.1);
  const teamGlow = createGlowMaterial(teamGlowHex, 2.4);
  return { skin, hair, cloth, metal, glow, teamGlow };
}

export function disposeHeroMaterials(set: HeroMaterialSet): void {
  set.skin.dispose();
  set.hair.dispose();
  set.cloth.dispose();
  set.metal.dispose();
  set.glow.dispose();
  set.teamGlow.dispose();
}

/* ------------------------------------------------------------------ */
/* Palette                                                             */
/* ------------------------------------------------------------------ */

export interface HeroBuildParams {
  id: HeroId;
  team: Team;
  /** Optional override for the hero-coloured emissive glow (defaults to HEROES[id].accent). */
  glow?: string;
}

export interface HeroPalette {
  id: HeroId;
  team: Team;
  /** Identity colours from data/heroes.ts. */
  hero: THREE.Color;
  accent: THREE.Color;
  /** Team palette from materials.ts — drives capes, sashes, banners and runes. */
  teamMain: THREE.Color;
  teamLight: THREE.Color;
  teamDark: THREE.Color;
  teamMetal: THREE.Color;
  teamGlow: THREE.Color;
  /** Emissive colours. */
  glow: THREE.Color;
  glowHex: string;
  teamGlowHex: string;
  teamLightHex: string;
}

/* ------------------------------------------------------------------ */
/* Primitive caches                                                    */
/* ------------------------------------------------------------------ */

const primitiveCache = new Map<string, THREE.BufferGeometry>();

/**
 * Global mid-poly tessellation factor. Hero art files request ideal segment
 * counts; this trims them uniformly so each hero lands in the 8k–30k triangle
 * budget with smooth shading and without visible silhouette loss. (A hero's
 * merged triangle count is reported by HERO_MODEL_INFO and `model.triangles`.)
 */
const SEG_FACTOR = 0.72;

function segRound(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value * SEG_FACTOR)));
}

function cached<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let geo = primitiveCache.get(key) as T | undefined;
  if (!geo) {
    geo = make();
    primitiveCache.set(key, geo);
  }
  return geo;
}

const round3 = (v: number): number => Math.round(v * 1000) / 1000;

export function sphereGeo(ws = 16, hs = 10): THREE.BufferGeometry {
  return cached(`sph:${ws}:${hs}`, () => new THREE.SphereGeometry(1, ws, hs));
}
export function boxGeo(): THREE.BufferGeometry {
  return cached('box', () => new THREE.BoxGeometry(1, 1, 1));
}
export function octaGeo(): THREE.BufferGeometry {
  return cached('octa', () => new THREE.OctahedronGeometry(1, 0));
}
export function torusGeo(radius: number, tube: number, radial: number, tubular: number, arc: number): THREE.BufferGeometry {
  return cached(`tor:${round3(radius)}:${round3(tube)}:${radial}:${tubular}:${round3(arc)}`, () =>
    new THREE.TorusGeometry(radius, tube, tubular, radial, arc),
  );
}
export function cylinderGeo(rTop: number, rBot: number, h: number, radial: number, hSeg: number, open: boolean): THREE.BufferGeometry {
  return cached(`cyl:${round3(rTop)}:${round3(rBot)}:${round3(h)}:${radial}:${hSeg}:${open ? 1 : 0}`, () =>
    new THREE.CylinderGeometry(rTop, rBot, h, radial, hSeg, open),
  );
}

/* ------------------------------------------------------------------ */
/* Reusable 2D shapes (for extruded ornaments)                         */
/* ------------------------------------------------------------------ */

/** Symmetric leaf / feather / petal pointing up. Width is the full belly width. */
export function petalShape(width = 0.3, height = 0.7): THREE.Shape {
  const w = width * 0.5;
  const h = height * 0.5;
  const s = new THREE.Shape();
  s.moveTo(0, h);
  s.bezierCurveTo(w * 0.95, h * 0.62, w * 1.05, -h * 0.2, 0, -h);
  s.bezierCurveTo(-w * 1.05, -h * 0.2, -w * 0.95, h * 0.62, 0, h);
  return s;
}

/** Long curved feather (blade-like), tip up. */
export function featherShape(width = 0.2, height = 0.9, bend = 0.25): THREE.Shape {
  const w = width * 0.5;
  const h = height * 0.5;
  const s = new THREE.Shape();
  s.moveTo(bend * h, h);
  s.bezierCurveTo(bend * h + w * 1.3, h * 0.35, w * 0.8, -h * 0.45, -bend * h * 0.3, -h);
  s.bezierCurveTo(-w * 0.9, -h * 0.2, -w * 0.8 + bend * h * 0.5, h * 0.45, bend * h, h);
  return s;
}

/** Heater / kite shield silhouette, top at +height/2, point at -height/2. */
export function shieldShape(width = 0.8, height = 1.05): THREE.Shape {
  const w = width * 0.5;
  const h = height * 0.5;
  const s = new THREE.Shape();
  s.moveTo(0, h);
  s.bezierCurveTo(w * 0.7, h, w, h * 0.72, w, h * 0.38);
  s.bezierCurveTo(w, -h * 0.15, w * 0.62, -h * 0.62, 0, -h);
  s.bezierCurveTo(-w * 0.62, -h * 0.62, -w, -h * 0.15, -w, h * 0.38);
  s.bezierCurveTo(-w, h * 0.72, -w * 0.7, h, 0, h);
  return s;
}

/** Folding-fan sector: origin at the pivot (handle), fan opens toward +Y. */
export function fanShape(radius = 0.45, angle = (140 * Math.PI) / 180): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  const a0 = Math.PI / 2 - angle / 2;
  const a1 = Math.PI / 2 + angle / 2;
  s.lineTo(Math.cos(a0) * radius * 0.24, Math.sin(a0) * radius * 0.24);
  s.lineTo(Math.cos(a0) * radius, Math.sin(a0) * radius);
  s.absarc(0, 0, radius, a0, a1, false);
  s.lineTo(Math.cos(a1) * radius * 0.24, Math.sin(a1) * radius * 0.24);
  s.closePath();
  return s;
}

/** Gear silhouette with teeth, for clockwork ornaments. */
export function gearShape(teeth = 10, outer = 0.5, root = 0.38, hole = 0.14): THREE.Shape {
  const s = new THREE.Shape();
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const pts: [number, number][] = [
      [root, a],
      [outer, a + step * 0.18],
      [outer, a + step * 0.42],
      [root, a + step * 0.6],
    ];
    for (let k = 0; k < pts.length; k++) {
      const [r, ang] = pts[k];
      const x = Math.cos(ang) * r;
      const y = Math.sin(ang) * r;
      if (i === 0 && k === 0) s.moveTo(x, y);
      else s.lineTo(x, y);
    }
  }
  s.closePath();
  if (hole > 0) {
    const h = new THREE.Path();
    h.absarc(0, 0, hole, 0, Math.PI * 2, true);
    s.holes.push(h);
  }
  return s;
}

export function diamondShape(width = 0.4, height = 0.6): THREE.Shape {
  const w = width * 0.5;
  const h = height * 0.5;
  const s = new THREE.Shape();
  s.moveTo(0, h);
  s.lineTo(w * 0.72, h * 0.2);
  s.lineTo(w, 0);
  s.lineTo(w * 0.6, -h * 0.42);
  s.lineTo(0, -h);
  s.lineTo(-w * 0.6, -h * 0.42);
  s.lineTo(-w, 0);
  s.lineTo(-w * 0.72, h * 0.2);
  s.closePath();
  return s;
}

export function heartShape(size = 0.3): THREE.Shape {
  const s = new THREE.Shape();
  const x = 0;
  const y = 0;
  s.moveTo(x, y + size * 0.72);
  s.bezierCurveTo(x + size * 0.08, y + size * 1.08, x + size * 0.82, y + size * 0.95, x + size * 0.86, y + size * 0.42);
  s.bezierCurveTo(x + size * 0.92, y - size * 0.08, x + size * 0.34, y - size * 0.62, x, y - size);
  s.bezierCurveTo(x - size * 0.34, y - size * 0.62, x - size * 0.92, y - size * 0.08, x - size * 0.86, y + size * 0.42);
  s.bezierCurveTo(x - size * 0.82, y + size * 0.95, x - size * 0.08, y + size * 1.08, x, y + size * 0.72);
  return s;
}

/** Star shape re-exported so hero files only need to import heroParts. */
export function starShape(points = 5, outer = 1, inner = 0.45): THREE.Shape {
  return createStarShape(points, outer, inner);
}

/* ------------------------------------------------------------------ */
/* Low-level geometry helpers                                          */
/* ------------------------------------------------------------------ */

function asColor(c: ColorInput): THREE.Color {
  return c instanceof THREE.Color ? c : new THREE.Color(c);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _pos = new THREE.Vector3();
const _scl = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _mid = new THREE.Vector3();

function composeMatrix(p: Vec3 = [0, 0, 0], r: Vec3 = [0, 0, 0], s: Vec3 | number = 1): THREE.Matrix4 {
  _e.set(r[0], r[1], r[2], 'XYZ');
  _q.setFromEuler(_e);
  _pos.set(p[0], p[1], p[2]);
  if (typeof s === 'number') _scl.set(s, s, s);
  else _scl.set(s[0], s[1], s[2]);
  return _m.compose(_pos, _q, _scl);
}

/**
 * Paint a linear-space vertex colour gradient along local Y.
 * `top` is used at max Y, `bottom` at min Y. Optional trim recolours the bottom band.
 */
function paintGeometry(
  geo: THREE.BufferGeometry,
  top: THREE.Color,
  bottom: THREE.Color,
  trim?: { color: THREE.Color; size: number },
): void {
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const minY = bb ? bb.min.y : 0;
  const maxY = bb ? bb.max.y : 1;
  const span = Math.max(1e-5, maxY - minY);
  const pos = geo.attributes.position;
  const count = pos.count;
  const arr = new Float32Array(count * 3);
  const trimSize = trim ? clamp01(trim.size) : 0;
  const tc = trim ? trim.color : top;
  for (let i = 0; i < count; i++) {
    const t = clamp01((pos.getY(i) - minY) / span);
    let r: number;
    let g: number;
    let b: number;
    if (trim && trimSize > 0 && t < trimSize) {
      // solid trim band at the bottom edge
      r = tc.r;
      g = tc.g;
      b = tc.b;
    } else {
      const k = trim && trimSize > 0 ? (t - trimSize) / (1 - trimSize) : t;
      r = bottom.r + (top.r - bottom.r) * k;
      g = bottom.g + (top.g - bottom.g) * k;
      b = bottom.b + (top.b - bottom.b) * k;
    }
    arr[i * 3] = r;
    arr[i * 3 + 1] = g;
    arr[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
}

/** Merge already-transformed, non-indexed-compatible part geometries into one buffer. */
export function mergePaintedGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let total = 0;
  for (const g of geos) total += g.index ? g.index.count : g.attributes.position.count;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  const col = new Float32Array(total * 3);
  let o = 0;
  for (const g of geos) {
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const u = g.attributes.uv;
    const c = g.attributes.color;
    const idx = g.index;
    const count = idx ? idx.count : p.count;
    for (let k = 0; k < count; k++) {
      const i = idx ? idx.getX(k) : k;
      pos[(o + k) * 3] = p.getX(i);
      pos[(o + k) * 3 + 1] = p.getY(i);
      pos[(o + k) * 3 + 2] = p.getZ(i);
      if (n) {
        nor[(o + k) * 3] = n.getX(i);
        nor[(o + k) * 3 + 1] = n.getY(i);
        nor[(o + k) * 3 + 2] = n.getZ(i);
      } else {
        nor[(o + k) * 3 + 1] = 1;
      }
      if (u) {
        uv[(o + k) * 2] = u.getX(i);
        uv[(o + k) * 2 + 1] = u.getY(i);
      }
      if (c) {
        col[(o + k) * 3] = c.getX(i);
        col[(o + k) * 3 + 1] = c.getY(i);
        col[(o + k) * 3 + 2] = c.getZ(i);
      } else {
        col[(o + k) * 3] = 1;
        col[(o + k) * 3 + 1] = 1;
        col[(o + k) * 3 + 2] = 1;
      }
    }
    o += count;
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  merged.setAttribute('color', new THREE.BufferAttribute(col, 3));
  merged.computeBoundingSphere();
  return merged;
}

/* ------------------------------------------------------------------ */
/* Painter methods (optional mixin used by HeroAssembler)              */
/* ------------------------------------------------------------------ */

export interface SphereOptions {
  p?: Vec3;
  r?: Vec3;
  s: number | Vec3;
  ws?: number;
  hs?: number;
  /** Lower (bottom) colour of the vertical gradient; main `color` sits at the top. */
  grad?: ColorInput;
}
export interface BoxOptions {
  p?: Vec3;
  r?: Vec3;
  s: number | Vec3;
  grad?: ColorInput;
}
export interface CylOptions {
  p?: Vec3;
  r?: Vec3;
  rBot: number;
  rTop?: number;
  h: number;
  radial?: number;
  hSeg?: number;
  open?: boolean;
  grad?: ColorInput;
}
export interface RodOptions {
  radial?: number;
  hSeg?: number;
  /** Add rounded sphere caps at the ends. */
  cap?: 'none' | 'start' | 'end' | 'both';
  /** Colour at the `from` end (the `to` end uses the main colour). */
  grad?: ColorInput;
}
export interface ConeOptions {
  radial?: number;
  /** Colour at the tip (base uses the main colour). */
  grad?: ColorInput;
  cap?: boolean;
}
export interface TorusOptions {
  p?: Vec3;
  r?: Vec3;
  R: number;
  tube: number;
  arc?: number;
  radial?: number;
  tubular?: number;
  s?: Vec3 | number;
  grad?: ColorInput;
}
export interface LatheOptions {
  profile: [number, number][];
  p?: Vec3;
  r?: Vec3;
  s?: Vec3 | number;
  seg?: number;
  /** Colour at the bottom of the profile (top uses the main colour). */
  grad?: ColorInput;
}
export interface ExtrudeOptions {
  shape: THREE.Shape;
  depth?: number;
  bevel?: boolean;
  curveSegments?: number;
  p?: Vec3;
  r?: Vec3;
  s?: Vec3 | number;
  /** Lower colour of the local-Y gradient (main colour at the top). */
  grad?: ColorInput;
}
export interface LeafOptions {
  width: number;
  height: number;
  depth?: number;
  p?: Vec3;
  r?: Vec3;
  s?: Vec3 | number;
  grad?: ColorInput;
  shape?: THREE.Shape;
  curveSegments?: number;
}
export interface BladeOptions {
  length: number;
  width: number;
  thickness: number;
  p?: Vec3;
  r?: Vec3;
  s?: Vec3 | number;
  /** Colour near the tip (base uses the main colour). */
  grad?: ColorInput;
}
export interface CrystalOptions {
  radius?: number;
  height?: number;
  sides?: number;
  p?: Vec3;
  r?: Vec3;
  s?: Vec3 | number;
  /** Colour at the bottom tip (top uses the main colour). */
  grad?: ColorInput;
}
export interface RockOptions {
  p?: Vec3;
  r?: Vec3;
  s?: Vec3 | number;
  seed?: number;
  detail?: number;
  grad?: ColorInput;
}
export interface OctaOptions {
  p: Vec3;
  r?: Vec3;
  s: Vec3 | number;
  grad?: ColorInput;
}
export interface CapeOptions {
  /** Top-centre attachment point of the cape. The cape hangs toward -Y. */
  p: Vec3;
  r?: Vec3;
  width: number;
  height: number;
  seg?: number;
  wave?: number;
  /** Colour at the bottom hem (the top uses the main colour). */
  grad?: ColorInput;
  trim?: ColorInput;
  trimSize?: number;
  /** How much the hem flares outward relative to the shoulders (0.2 = +20%). */
  flare?: number;
  /** Extra length at the centre of the hem, creating a heraldic pointed cape. */
  point?: number;
  /** Number of soft vertical folds carved into the cloth (default 0 = use raw wave). */
  folds?: number;
  foldDepth?: number;
}
export interface RibbonOptions {
  /** Model-space centre line, ordered from attachment → trailing end. */
  points: Vec3[];
  width: number;
  widthEnd?: number;
  /** Colour at the far end (the attachment uses the main colour). */
  grad?: ColorInput;
  /** Reference vector used to orient the strip width (default +Z → ribbon lies in the vertical plane). */
  ref?: Vec3;
  twist?: number;
  /** Catmull-Rom subdivisions per segment (default 4; 0/1 keeps the polyline). */
  smooth?: number;
}

/* ------------------------------------------------------------------ */
/* Assembler                                                           */
/* ------------------------------------------------------------------ */

interface Bucket {
  surface: HeroSurface;
  parts: THREE.BufferGeometry[];
}

interface NodeDecl {
  name: string;
  parent: string | null;
  pivot: Vec3;
}

export interface AssembledBucket {
  surface: HeroSurface;
  geometry: THREE.BufferGeometry;
}

export interface AssembledNode {
  name: string;
  parent: string | null;
  /** Node rest position relative to its parent (pivot chain), in parent-local space. */
  localPos: Vec3;
  buckets: AssembledBucket[];
}

export interface AssembledHero {
  nodes: AssembledNode[];
  triangles: number;
  /** Absolute model-space joint positions (handy for VFX anchors / debugging). */
  pivots: Record<string, Vec3>;
}

/**
 * Authoring façade: declare joints, then sculpt parts in model space.
 * Calling the same primitive hundreds of times stays cheap because primitives are
 * cached and only merged at blueprint finalisation (once per hero & team).
 */
export class HeroAssembler {
  readonly pal: HeroPalette;
  private readonly decls = new Map<string, NodeDecl>();
  private readonly order: string[] = [];
  private readonly nodes = new Map<string, Map<HeroSurface, Bucket>>();

  constructor(params: HeroBuildParams) {
    const heroDef = HEROES[params.id];
    const teamPal = paletteFor(params.team);
    const glowHex = params.glow ?? heroDef.accent;
    this.pal = {
      id: params.id,
      team: params.team,
      hero: new THREE.Color(heroDef.color),
      accent: new THREE.Color(heroDef.accent),
      teamMain: new THREE.Color(teamPal.main),
      teamLight: new THREE.Color(teamPal.light),
      teamDark: new THREE.Color(teamPal.dark),
      teamMetal: new THREE.Color(teamPal.metal),
      teamGlow: new THREE.Color(teamPal.glow),
      glow: new THREE.Color(glowHex),
      glowHex,
      teamGlowHex: teamPal.glow,
      teamLightHex: teamPal.light,
    };
    this.declare('root', null, [0, 0, 0]);
  }

  /** Declare a joint at an absolute model-space position. IDEMPOTENT. */
  node(name: string, parent: string | null, pivot: Vec3): this {
    if (this.decls.has(name)) return this;
    if (parent !== null && !this.decls.has(parent)) {
      throw new Error(`HeroAssembler: node "${name}" declared before parent "${parent}"`);
    }
    this.declare(name, parent, pivot);
    return this;
  }

  /** Alias to make rig declarations read nicely. */
  joint(name: string, parent: string | null, pivot: Vec3): this {
    return this.node(name, parent, pivot);
  }

  private declare(name: string, parent: string | null, pivot: Vec3): void {
    this.decls.set(name, { name, parent, pivot });
    this.order.push(name);
    this.nodes.set(name, new Map());
  }

  private bucket(node: string, surface: HeroSurface): Bucket {
    const nodeBuckets = this.nodes.get(node);
    if (!nodeBuckets) throw new Error(`HeroAssembler: unknown node "${node}"`);
    let b = nodeBuckets.get(surface);
    if (!b) {
      b = { surface, parts: [] };
      nodeBuckets.set(surface, b);
    }
    return b;
  }

  /** Clone a cached primitive, paint it, transform it to model space and store it. */
  private push(
    node: string,
    surface: HeroSurface,
    base: THREE.BufferGeometry,
    color: ColorInput,
    grad: ColorInput | undefined,
    p: Vec3 = [0, 0, 0],
    r: Vec3 = [0, 0, 0],
    s: Vec3 | number = 1,
  ): void {
    const g = base.clone();
    const top = asColor(color);
    paintGeometry(g, top, grad === undefined ? top : asColor(grad));
    g.applyMatrix4(composeMatrix(p, r, s));
    this.bucket(node, surface).parts.push(g);
  }

  /** Store an already model-space, already painted geometry. */
  private pushRaw(node: string, surface: HeroSurface, geometry: THREE.BufferGeometry): void {
    this.bucket(node, surface).parts.push(geometry);
  }

  /* ---------------------------- primitives ---------------------------- */

  sphere(node: string, surface: HeroSurface, color: ColorInput, o: SphereOptions): this {
    const ws = segRound(o.ws ?? 16, 8, 24);
    const hs = segRound(o.hs ?? 10, 5, 16);
    this.push(node, surface, sphereGeo(ws, hs), color, o.grad, o.p ?? [0, 0, 0], o.r ?? [0, 0, 0], o.s);
    return this;
  }

  box(node: string, surface: HeroSurface, color: ColorInput, o: BoxOptions): this {
    this.push(node, surface, boxGeo(), color, o.grad, o.p ?? [0, 0, 0], o.r ?? [0, 0, 0], o.s);
    return this;
  }

  /** Vertical (or rotated) cylinder centred at `p`; `rBot` is the radius at the bottom. */
  cyl(node: string, surface: HeroSurface, color: ColorInput, o: CylOptions): this {
    const rTop = o.rTop ?? o.rBot;
    const radial = segRound(o.radial ?? 14, 8, 22);
    const hSeg = o.hSeg ?? 1;
    const base = cylinderGeo(rTop, o.rBot, o.h, radial, hSeg, o.open ?? false);
    this.push(node, surface, base, color, o.grad, o.p ?? [0, 0, 0], o.r ?? [0, 0, 0], 1);
    return this;
  }

  /** Tapered rod from `from` to `to`. Main colour sits at `to`, optional `grad` at `from`. */
  rod(
    node: string,
    surface: HeroSurface,
    color: ColorInput,
    from: Vec3,
    to: Vec3,
    rFrom: number,
    rTo = rFrom,
    o: RodOptions = {},
  ): this {
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const dz = to[2] - from[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-5) return this;
    const radial = segRound(o.radial ?? 12, 6, 16);
    const hSeg = o.hSeg ?? 1;
    const base = cylinderGeo(Math.max(0, rTo), Math.max(0, rFrom), len, radial, hSeg, false);
    const g = base.clone();
    const top = asColor(color);
    const bottom = o.grad === undefined ? top : asColor(o.grad);
    paintGeometry(g, top, bottom);
    _dir.set(dx / len, dy / len, dz / len);
    _q.setFromUnitVectors(_up, _dir);
    _mid.set((from[0] + to[0]) * 0.5, (from[1] + to[1]) * 0.5, (from[2] + to[2]) * 0.5);
    _m.compose(_mid, _q, _scl.set(1, 1, 1));
    g.applyMatrix4(_m);
    this.pushRaw(node, surface, g);
    const cap = o.cap ?? 'none';
    if (cap === 'start' || cap === 'both') {
      this.sphere(node, surface, o.grad ?? color, { p: from, s: rFrom, ws: 11, hs: 6 });
    }
    if (cap === 'end' || cap === 'both') {
      this.sphere(node, surface, color, { p: to, s: rTo, ws: 11, hs: 6 });
    }
    return this;
  }

  /** Cone with base colour = main colour, tip colour = `grad`. */
  cone(
    node: string,
    surface: HeroSurface,
    color: ColorInput,
    base: Vec3,
    tip: Vec3,
    radius: number,
    o: ConeOptions = {},
  ): this {
    const radial = segRound(o.radial ?? 12, 6, 16);
    const dx = tip[0] - base[0];
    const dy = tip[1] - base[1];
    const dz = tip[2] - base[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-5) return this;
    const g = cylinderGeo(0.0005, radius, len, radial, 1, false).clone();
    paintGeometry(g, asColor(o.grad ?? color), asColor(color));
    _dir.set(dx / len, dy / len, dz / len);
    _q.setFromUnitVectors(_up, _dir);
    _mid.set((base[0] + tip[0]) * 0.5, (base[1] + tip[1]) * 0.5, (base[2] + tip[2]) * 0.5);
    _m.compose(_mid, _q, _scl.set(1, 1, 1));
    g.applyMatrix4(_m);
    this.pushRaw(node, surface, g);
    if (o.cap) this.sphere(node, surface, color, { p: base, s: radius, ws: 11, hs: 6 });
    return this;
  }

  torus(node: string, surface: HeroSurface, color: ColorInput, o: TorusOptions): this {
    const base = torusGeo(o.R, o.tube, segRound(o.radial ?? 20, 12, 26), segRound(o.tubular ?? 6, 5, 8), o.arc ?? Math.PI * 2);
    this.push(node, surface, base, color, o.grad, o.p ?? [0, 0, 0], o.r ?? [0, 0, 0], o.s ?? 1);
    return this;
  }

  lathe(node: string, surface: HeroSurface, color: ColorInput, o: LatheOptions): this {
    const pts = o.profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y));
    const seg = segRound(o.seg ?? 22, 12, 28);
    const key = `lathe:${seg}:${pts.map((p) => `${round3(p.x)},${round3(p.y)}`).join(';')}`;
    const base = cached(key, () => new THREE.LatheGeometry(pts, seg));
    this.push(node, surface, base, color, o.grad, o.p ?? [0, 0, 0], o.r ?? [0, 0, 0], o.s ?? 1);
    return this;
  }

  extrude(node: string, surface: HeroSurface, color: ColorInput, o: ExtrudeOptions): this {
    const depth = o.depth ?? 0.05;
    const bevel = o.bevel ?? false;
    const curveSegments = Math.max(3, Math.round((o.curveSegments ?? 6) * 0.75));
    const key = `ext:${o.shape.uuid}:${round3(depth)}:${bevel ? 1 : 0}:${curveSegments}`;
    const base = cached(key, () => {
      const g = new THREE.ExtrudeGeometry(o.shape, {
        depth,
        bevelEnabled: bevel,
        bevelThickness: depth * 0.35,
        bevelSize: depth * 0.35,
        bevelSegments: 1,
        curveSegments,
        steps: 1,
      });
      g.translate(0, 0, -depth * 0.5);
      g.computeVertexNormals();
      return g;
    });
    this.push(node, surface, base, color, o.grad, o.p ?? [0, 0, 0], o.r ?? [0, 0, 0], o.s ?? 1);
    return this;
  }

  /** Extruded petal / feather / leaf. Main colour at the tip, `grad` at the base. */
  leaf(node: string, surface: HeroSurface, color: ColorInput, o: LeafOptions): this {
    const shape = o.shape ?? petalShape(o.width, o.height);
    const depth = o.depth ?? 0.035;
    const curveSegments = Math.max(3, Math.round((o.curveSegments ?? 5) * 0.75));
    const key = `leaf:${shape.uuid}:${round3(depth)}:${curveSegments}`;
    const base = cached(key, () => {
      const g = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: false,
        curveSegments,
        steps: 1,
      });
      g.translate(0, 0, -depth * 0.5);
      g.computeVertexNormals();
      return g;
    });
    this.push(node, surface, base, color, o.grad, o.p ?? [0, 0, 0], o.r ?? [0, 0, 0], o.s ?? 1);
    return this;
  }

  /** Double-edged sword blade built with materials.createBladeGeometry. */
  blade(node: string, surface: HeroSurface, color: ColorInput, o: BladeOptions): this {
    const key = `blade:${round3(o.length)}:${round3(o.width)}:${round3(o.thickness)}`;
    const base = cached(key, () => createBladeGeometry(o.length, o.width, o.thickness));
    // main colour at the base, `grad` at the tip
    this.push(node, surface, base, o.grad ?? color, color, o.p ?? [0, 0, 0], o.r ?? [0, 0, 0], o.s ?? 1);
    return this;
  }

  crystal(node: string, surface: HeroSurface, color: ColorInput, o: CrystalOptions = {}): this {
    const radius = o.radius ?? 0.2;
    const height = o.height ?? 0.6;
    const sides = o.sides ?? 6;
    const key = `crystal:${round3(radius)}:${round3(height)}:${sides}`;
    const base = cached(key, () => createCrystalGeometry(radius, height, sides));
    this.push(node, surface, base, color, o.grad, o.p ?? [0, 0, 0], o.r ?? [0, 0, 0], o.s ?? 1);
    return this;
  }

  rock(node: string, surface: HeroSurface, color: ColorInput, o: RockOptions = {}): this {
    const seed = o.seed ?? 1;
    const detail = o.detail ?? 1;
    const key = `rock:${seed}:${detail}`;
    const base = cached(key, () => createRockGeometry(1, detail, seed));
    this.push(node, surface, base, color, o.grad, o.p ?? [0, 0, 0], o.r ?? [0, 0, 0], o.s ?? 1);
    return this;
  }

  octa(node: string, surface: HeroSurface, color: ColorInput, o: OctaOptions): this {
    this.push(node, surface, octaGeo(), color, o.grad, o.p, o.r ?? [0, 0, 0], o.s);
    return this;
  }

  /** Cloth cape (materials.createCapeGeometry) anchored at its top edge. */
  cape(node: string, surface: HeroSurface, color: ColorInput, o: CapeOptions): this {
    const g = createCapeGeometry(o.width, o.height, o.seg ?? 10, o.wave ?? 0.16);
    // Sculpt the flat wave sheet into a more regal silhouette: flared hem,
    // optional centre point and soft vertical folds (all deterministic).
    const flare = o.flare ?? 0;
    const point = o.point ?? 0;
    const folds = o.folds ?? 0;
    const foldDepth = o.foldDepth ?? 0.05;
    if (flare !== 0 || point !== 0 || folds > 0) {
      const pos = g.attributes.position;
      const halfW = o.width * 0.5;
      for (let i = 0; i < pos.count; i++) {
        const x0 = pos.getX(i);
        const y0 = pos.getY(i);
        const t = clamp01((o.height * 0.5 - y0) / o.height);
        const nx = clamp01(Math.abs(x0) / Math.max(1e-5, halfW));
        let x = x0 * (1 + flare * t);
        let y = y0;
        if (folds > 0) {
          const f = Math.sin((x0 / Math.max(1e-5, halfW)) * Math.PI * folds + t * 2.4);
          x += f * foldDepth * 0.35 * t;
          pos.setZ(i, pos.getZ(i) + f * foldDepth * t);
        }
        if (point !== 0) y -= point * t * Math.pow(1 - nx, 1.4);
        pos.setX(i, x);
        pos.setY(i, y);
      }
      g.computeVertexNormals();
    }
    g.translate(0, -o.height * 0.5, 0);
    const top = asColor(color);
    paintGeometry(
      g,
      top,
      o.grad === undefined ? top : asColor(o.grad),
      o.trim !== undefined ? { color: asColor(o.trim), size: o.trimSize ?? 0.1 } : undefined,
    );
    g.applyMatrix4(composeMatrix(o.p, o.r ?? [0, 0, 0], 1));
    this.pushRaw(node, surface, g);
    return this;
  }

  /** Free-flowing cloth strip (ribbons, sashes, streamers, tassels). */
  ribbon(node: string, surface: HeroSurface, color: ColorInput, o: RibbonOptions): this {
    const raw = o.points;
    if (raw.length < 2) return this;
    const sub = o.smooth ?? 4;
    const pts: Vec3[] = [];
    if (sub > 1 && raw.length >= 3) {
      // Catmull-Rom resample so hand-placed control points become silky strands.
      for (let i = 0; i < raw.length - 1; i++) {
        const p0 = raw[Math.max(0, i - 1)];
        const p1 = raw[i];
        const p2 = raw[i + 1];
        const p3 = raw[Math.min(raw.length - 1, i + 2)];
        for (let k = 0; k < sub; k++) {
          const t = k / sub;
          const t2 = t * t;
          const t3 = t2 * t;
          const out: Vec3 = [0, 0, 0];
          for (let d = 0; d < 3; d++) {
            out[d] =
              0.5 *
              (2 * p1[d] +
                (-p0[d] + p2[d]) * t +
                (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 +
                (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3);
          }
          pts.push(out);
        }
      }
      pts.push([raw[raw.length - 1][0], raw[raw.length - 1][1], raw[raw.length - 1][2]]);
    } else {
      for (const p of raw) pts.push([p[0], p[1], p[2]]);
    }
    const n = pts.length;
    if (n < 2) return this;
    const refV = new THREE.Vector3(...(o.ref ?? [0, 0, 1]));
    if (refV.lengthSq() < 1e-6) refV.set(0, 0, 1);
    refV.normalize();
    const tangent = new THREE.Vector3();
    const side = new THREE.Vector3();
    const top = asColor(color);
    const bottom = o.grad === undefined ? top : asColor(o.grad);
    const pos = new Float32Array(n * 2 * 3);
    const uv = new Float32Array(n * 2 * 2);
    const col = new Float32Array(n * 2 * 3);
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = pts[i === 0 ? 0 : i - 1];
      const b = pts[i === n - 1 ? n - 1 : i + 1];
      tangent.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      if (tangent.lengthSq() < 1e-8) tangent.set(0, -1, 0);
      tangent.normalize();
      side.crossVectors(tangent, refV);
      if (side.lengthSq() < 1e-5) side.set(1, 0, 0);
      side.normalize();
      const t = i / (n - 1);
      if (o.twist) side.applyAxisAngle(tangent, o.twist * t);
      const w = (o.width + ((o.widthEnd ?? o.width) - o.width) * t) * 0.5;
      const cx = pts[i][0];
      const cy = pts[i][1];
      const cz = pts[i][2];
      for (let k = 0; k < 2; k++) {
        const sign = k === 0 ? -1 : 1;
        const vi = i * 2 + k;
        pos[vi * 3] = cx + side.x * w * sign;
        pos[vi * 3 + 1] = cy + side.y * w * sign;
        pos[vi * 3 + 2] = cz + side.z * w * sign;
        uv[vi * 2] = k;
        uv[vi * 2 + 1] = t * 3;
        col[vi * 3] = bottom.r + (top.r - bottom.r) * (1 - t);
        col[vi * 3 + 1] = bottom.g + (top.g - bottom.g) * (1 - t);
        col[vi * 3 + 2] = bottom.b + (top.b - bottom.b) * (1 - t);
      }
      if (i < n - 1) {
        const a0 = i * 2;
        const a1 = i * 2 + 1;
        const b0 = (i + 1) * 2;
        const b1 = (i + 1) * 2 + 1;
        idx.push(a0, a1, b0, a1, b1, b0);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.pushRaw(node, surface, g);
    return this;
  }

  /* ------------------------------ finish ------------------------------ */

  /** @internal */
  assemble(): AssembledHero {
    // Resolve pivots (declared absolute) and emit nodes parent-first.
    const ordered = this.topoOrder();
    const nodes: AssembledNode[] = [];
    let triangles = 0;
    const pivots: Record<string, Vec3> = {};
    for (const name of ordered) {
      const decl = this.decls.get(name)!;
      pivots[name] = [decl.pivot[0], decl.pivot[1], decl.pivot[2]];
      const parentPivot = decl.parent ? this.decls.get(decl.parent)!.pivot : [0, 0, 0];
      const localPos: Vec3 = [
        decl.pivot[0] - parentPivot[0],
        decl.pivot[1] - parentPivot[1],
        decl.pivot[2] - parentPivot[2],
      ];
      const nodeBuckets = this.nodes.get(name)!;
      const buckets: AssembledBucket[] = [];
      for (const surface of HERO_SURFACES) {
        const b = nodeBuckets.get(surface);
        if (!b || b.parts.length === 0) continue;
        for (const part of b.parts) part.translate(-decl.pivot[0], -decl.pivot[1], -decl.pivot[2]);
        const merged = mergePaintedGeometries(b.parts);
        for (const part of b.parts) part.dispose();
        triangles += merged.attributes.position.count / 3;
        buckets.push({ surface, geometry: merged });
      }
      nodes.push({ name, parent: decl.parent, localPos, buckets });
    }
    return { nodes, triangles, pivots };
  }

  private topoOrder(): string[] {
    // Declaration order is already parent-first because `node` requires an existing parent.
    return this.order;
  }
}

/** Finalise an assembler into a merged, node-grouped hero blueprint. */
export function assembleHero(assembler: HeroAssembler): AssembledHero {
  return assembler.assemble();
}
