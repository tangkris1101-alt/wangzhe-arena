/**
 * 防御塔 / 小兵模型共用的程序化几何与材质工具（kit）。
 *
 * 说明：
 * - 所有几何体均在构建期生成、按材质合并，运行期不创建任何几何/材质对象。
 * - 不依赖 DOM / Canvas 纹理，因此可在 Node 测试环境里构建与统计。
 * - 坐标约定：Y 轴向上、地面 y = 0；模型面向 +Z（朝敌方向）。渲染器设置
 *   group.position / group.rotation.y 来摆放，模型本身不改写外层 group 的变换。
 * - 小兵部分使用 THREE.SkinnedMesh 骨架蒙皮：每个部位按骨骼权重 1 合并成
 *   少量网格（每种材质 1 个 draw call），动画只改骨骼旋转。
 */
import * as THREE from 'three';
import type { Team } from '../../../sim/types';
import {
  createBasicGlowMaterial,
  createCrystalGeometry,
  createGlowMaterial,
  createPBRMaterial,
  mergeGeometries,
} from '../materials';

export const TAU = Math.PI * 2;
/** 正八边形外接圆半径 → 边心距（用于把符文/匾额贴在塔的平面上）。 */
export const OCT_APOTHEM = Math.cos(Math.PI / 8);

export type Vec3 = readonly [number, number, number];

/* -------------------------------------------------------------------------- */
/* 数学工具                                                                    */
/* -------------------------------------------------------------------------- */

export const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);
export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const invLerp = (a: number, b: number, v: number): number => clamp01((v - a) / (b - a));
export const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Framerate-independent exponential approach. */
export const damp = (current: number, target: number, lambda: number, dt: number): number =>
  current + (target - current) * (1 - Math.exp(-lambda * dt));
export const easeOutCubic = (t: number): number => 1 - Math.pow(1 - clamp01(t), 3);
export const easeInCubic = (t: number): number => Math.pow(clamp01(t), 3);
export const easeInOutCubic = (t: number): number => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
export const easeOutQuad = (t: number): number => 1 - (1 - clamp01(t)) * (1 - clamp01(t));
export const easeInQuad = (t: number): number => {
  const x = clamp01(t);
  return x * x;
};
export const easeOutBack = (t: number): number => {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
/** 0..1 的呼吸波，用于能量脉动。 */
export const pulse = (time: number, speed = 1, phase = 0): number => 0.5 + 0.5 * Math.sin(time * speed + phase);
/** 确定性伪随机 0..1（避免 Math.random 破坏可复现性）。 */
export function hash01(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/* -------------------------------------------------------------------------- */
/* 变换辅助                                                                    */
/* -------------------------------------------------------------------------- */

export interface AddOptions {
  pos?: Vec3;
  rot?: Vec3;
  scale?: Vec3 | number;
  matrix?: THREE.Matrix4;
}

function toVec3(v: Vec3 | number | undefined, fallback = 1): THREE.Vector3 {
  if (v === undefined) return new THREE.Vector3(fallback, fallback, fallback);
  return typeof v === 'number' ? new THREE.Vector3(v, v, v) : new THREE.Vector3(v[0], v[1], v[2]);
}

/** 生成 T * R * S 矩阵；默认欧拉顺序 XYZ。 */
export function trsMatrix(
  pos: Vec3 = [0, 0, 0],
  rot: Vec3 = [0, 0, 0],
  scale: Vec3 | number = 1,
  order: THREE.EulerOrder = 'XYZ',
): THREE.Matrix4 {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], order));
  return new THREE.Matrix4().compose(new THREE.Vector3(pos[0], pos[1], pos[2]), q, toVec3(scale));
}

/**
 * 「面向 +Z」的摆放矩阵：把本地 +Z 朝外的几何体放到绕 Y 角 theta 的径向位置。
 * 局部绕 X/Z 的倾斜先应用，再绕 Y 旋转到朝向（欧拉 YXZ = Ry * Rx * Rz）。
 */
export function facingMatrix(
  theta: number,
  radius: number,
  y: number,
  opts: { rx?: number; rz?: number; scale?: Vec3 | number; tangentOffset?: number } = {},
): THREE.Matrix4 {
  const pos = new THREE.Vector3(Math.sin(theta) * radius, y, Math.cos(theta) * radius);
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(opts.rx ?? 0, theta, opts.rz ?? 0, 'YXZ'));
  return new THREE.Matrix4().compose(pos, q, toVec3(opts.scale));
}

/** 把本地 +X 朝外的几何体（如扶壁）放到径向位置。 */
export function radialXMatrix(theta: number, radius: number, y: number, scale: Vec3 | number = 1): THREE.Matrix4 {
  const pos = new THREE.Vector3(Math.sin(theta) * radius, y, Math.cos(theta) * radius);
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, theta - Math.PI / 2, 0, 'YXZ'));
  return new THREE.Matrix4().compose(pos, q, toVec3(scale));
}

/** 平铺在地面的符文：本地 XY 形状 → 水平放置后绕 Y 旋转到径向/切向。 */
export function flatGlyphMatrix(
  theta: number,
  radius: number,
  y: number,
  scale: number | Vec3 = 1,
  orientation: 'out' | 'in' | 'tangent' = 'out',
): THREE.Matrix4 {
  const phi = orientation === 'out' ? theta + Math.PI : orientation === 'in' ? theta : theta - Math.PI / 2;
  const pos = new THREE.Vector3(Math.sin(theta) * radius, y, Math.cos(theta) * radius);
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, phi, 0, 'YXZ'));
  return new THREE.Matrix4().compose(pos, q, toVec3(scale));
}

/**
 * 局部坐标系叠加器：先在某一摆放矩阵（如 facingMatrix）定义的局部空间里
 * 增量添加构件，再统一进入批处理。用于守卫石像、灯楼、火盆等组合体。
 */
export type LocalAdder = (
  key: string,
  geometry: THREE.BufferGeometry,
  pos?: Vec3,
  rot?: Vec3,
  scale?: Vec3 | number,
) => void;

export function localAdder(batch: MeshBatch, matrix: THREE.Matrix4): LocalAdder {
  const tmp = new THREE.Matrix4();
  return (key, geometry, pos = [0, 0, 0], rot = [0, 0, 0], scale = 1) => {
    tmp.copy(matrix).multiply(trsMatrix(pos, rot, scale));
    batch.add(key, geometry, { matrix: tmp });
  };
}

/* -------------------------------------------------------------------------- */
/* 几何批处理（静态 / 蒙皮）                                                    */
/* -------------------------------------------------------------------------- */

function cloneWithNormals(geometry: THREE.BufferGeometry, options: AddOptions): THREE.BufferGeometry {
  const g = geometry.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (options.matrix) {
    g.applyMatrix4(options.matrix);
  } else if (options.pos || options.rot || options.scale) {
    g.applyMatrix4(trsMatrix(options.pos, options.rot, options.scale ?? 1));
  }
  return g;
}

function rawTriCount(geometry: THREE.BufferGeometry): number {
  const count = geometry.index ? geometry.index.count : geometry.attributes.position ? geometry.attributes.position.count : 0;
  return Math.floor(count / 3);
}

/**
 * 需要「逐面法线」的材质键。
 *
 * 说明：materials.ts 的 rim 注入在 Three r188 下与 `flatShading: true` 不兼容
 * （FLAT_SHADED 时没有 vNormal 变量），因此这里不设置材质 flatShading，
 * 而是在合并后对非索引几何体重算顶点法线，得到同样的硬朗切面效果，
 * 同时保留 rim 光。见 kit 顶部注释。
 */
const FLAT_KEYS = new Set(['stone', 'stoneLight', 'stoneDark', 'goldDark', 'crystal', 'core', 'wood']);

/** 转为非索引几何体并重算逐面法线（切面质感）。会释放原几何体（若发生转换）。 */
export function facetedGeometry(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geometry;
  if (g.index) {
    const nonIndexed = g.toNonIndexed();
    g.dispose();
    g = nonIndexed;
  }
  g.computeVertexNormals();
  return g;
}

/**
 * 按材质键收集几何体并合并，静态模型每个材质键输出 1 个 Mesh。
 * add() 会克隆传入几何体并接管克隆体，调用方可以安全复用源几何体。
 */
export class MeshBatch {
  private buckets = new Map<string, THREE.BufferGeometry[]>();

  add(key: string, geometry: THREE.BufferGeometry, options: AddOptions = {}): this {
    const g = cloneWithNormals(geometry, options);
    let list = this.buckets.get(key);
    if (!list) {
      list = [];
      this.buckets.set(key, list);
    }
    list.push(g);
    return this;
  }

  /** 添加一个已经处于最终坐标的几何体（会被接管并释放）。 */
  addRaw(key: string, geometry: THREE.BufferGeometry): this {
    if (!geometry.attributes.normal) geometry.computeVertexNormals();
    let list = this.buckets.get(key);
    if (!list) {
      list = [];
      this.buckets.set(key, list);
    }
    list.push(geometry);
    return this;
  }

  has(key: string): boolean {
    return this.buckets.has(key);
  }

  merge(key: string): THREE.BufferGeometry | null {
    const list = this.buckets.get(key);
    if (!list || list.length === 0) return null;
    let merged: THREE.BufferGeometry;
    if (list.length === 1) {
      merged = list[0];
    } else {
      merged = mergeGeometries(list);
      for (const g of list) g.dispose();
    }
    if (FLAT_KEYS.has(key)) merged = facetedGeometry(merged);
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    this.buckets.delete(key);
    return merged;
  }

  mergeAll(): Map<string, THREE.BufferGeometry> {
    const out = new Map<string, THREE.BufferGeometry>();
    for (const key of [...this.buckets.keys()]) {
      const geo = this.merge(key);
      if (geo) out.set(key, geo);
    }
    return out;
  }

  /** 合并并挂到 parent 上；basic 材质（无光照）不投射阴影。 */
  build(parent: THREE.Object3D, materials: { [key: string]: THREE.Material }, receiveShadow = true): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = [];
    for (const key of [...this.buckets.keys()]) {
      const material = materials[key];
      if (!material) throw new Error(`MeshBatch: missing material "${key}"`);
      const geo = this.merge(key);
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, material);
      const lit = (material as THREE.MeshStandardMaterial).isMeshStandardMaterial === true;
      mesh.castShadow = lit;
      mesh.receiveShadow = lit && receiveShadow;
      mesh.name = key;
      parent.add(mesh);
      meshes.push(mesh);
    }
    return meshes;
  }
}

export interface SkinnedPiece {
  geometry: THREE.BufferGeometry;
  bone: number;
}

/**
 * 骨架蒙皮批处理：按材质键 + 骨骼索引收集几何体，合并时写入 skinIndex / skinWeight。
 * 适用于小兵这类「多骨架部位、少 draw call」的角色。
 */
export class SkinnedBatch {
  private buckets = new Map<string, SkinnedPiece[]>();

  add(key: string, bone: number, geometry: THREE.BufferGeometry, options: AddOptions = {}): this {
    const g = cloneWithNormals(geometry, options);
    let list = this.buckets.get(key);
    if (!list) {
      list = [];
      this.buckets.set(key, list);
    }
    list.push({ geometry: g, bone });
    return this;
  }

  merge(key: string): THREE.BufferGeometry | null {
    const pieces = this.buckets.get(key);
    if (!pieces || pieces.length === 0) return null;
    let merged = mergeSkinnedPieces(pieces);
    if (FLAT_KEYS.has(key)) merged = facetedGeometry(merged);
    for (const p of pieces) p.geometry.dispose();
    this.buckets.delete(key);
    return merged;
  }

  mergeAll(): Map<string, THREE.BufferGeometry> {
    const out = new Map<string, THREE.BufferGeometry>();
    for (const key of [...this.buckets.keys()]) {
      const geo = this.merge(key);
      if (geo) out.set(key, geo);
    }
    return out;
  }
}

/** 合并带单骨骼权重的几何体，输出非索引 BufferGeometry（含 skinIndex/skinWeight）。 */
export function mergeSkinnedPieces(pieces: SkinnedPiece[]): THREE.BufferGeometry {
  const parts = pieces.map((p) => {
    const converted = p.geometry.index ? p.geometry.toNonIndexed() : null;
    return { geo: converted ?? p.geometry, converted, bone: p.bone };
  });
  let total = 0;
  for (const p of parts) total += p.geo.attributes.position.count;
  const positions = new Float32Array(total * 3);
  const normals = new Float32Array(total * 3);
  const uvs = new Float32Array(total * 2);
  const skinIndices = new Uint16Array(total * 4);
  const skinWeights = new Float32Array(total * 4);
  let vOffset = 0;
  for (const part of parts) {
    const { geo, bone } = part;
    const pos = geo.attributes.position;
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const nor = geo.attributes.normal;
    const uv = geo.attributes.uv as THREE.BufferAttribute | undefined;
    const count = pos.count;
    for (let i = 0; i < count; i++) {
      const vi = vOffset + i;
      positions[vi * 3] = pos.getX(i);
      positions[vi * 3 + 1] = pos.getY(i);
      positions[vi * 3 + 2] = pos.getZ(i);
      normals[vi * 3] = nor.getX(i);
      normals[vi * 3 + 1] = nor.getY(i);
      normals[vi * 3 + 2] = nor.getZ(i);
      if (uv) {
        uvs[vi * 2] = uv.getX(i);
        uvs[vi * 2 + 1] = uv.getY(i);
      }
      skinIndices[vi * 4] = bone;
      skinWeights[vi * 4] = 1;
    }
    vOffset += count;
    // toNonIndexed() 生成的新几何体在这里释放；源几何体由调用方释放。
    part.converted?.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  merged.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

export interface BoneSpec {
  name: string;
  /** 骨架静止姿态下该关节在模型空间的绝对位置（脚底原点）。 */
  rest: Vec3;
  parent?: string;
}

export interface BoneRig {
  bones: Record<string, THREE.Bone>;
  list: THREE.Bone[];
  index: Record<string, number>;
  rest: Record<string, THREE.Vector3>;
  dispose: () => void;
}

/** 按静止姿态绝对坐标创建骨骼层级；骨骼位置会换算成相对父骨骼的偏移。 */
export function createBoneRig(specs: BoneSpec[]): BoneRig {
  const bones: Record<string, THREE.Bone> = {};
  const order: THREE.Bone[] = [];
  const index: Record<string, number> = {};
  const rest: Record<string, THREE.Vector3> = {};
  for (const spec of specs) {
    const bone = new THREE.Bone();
    bone.name = spec.name;
    const abs = new THREE.Vector3(spec.rest[0], spec.rest[1], spec.rest[2]);
    rest[spec.name] = abs;
    const parent = spec.parent ? bones[spec.parent] : undefined;
    if (parent) {
      const pAbs = rest[spec.parent!];
      bone.position.set(abs.x - pAbs.x, abs.y - pAbs.y, abs.z - pAbs.z);
      parent.add(bone);
    } else {
      bone.position.copy(abs);
    }
    bone.rotation.order = 'YXZ';
    bones[spec.name] = bone;
    index[spec.name] = order.length;
    order.push(bone);
  }
  return {
    bones,
    list: order,
    index,
    rest,
    dispose: () => {
      for (const b of order) b.removeFromParent();
    },
  };
}

/** 统计对象树（或单个几何体）的三角形数量。 */
export function countTriangles(root: THREE.Object3D | THREE.BufferGeometry): number {
  if ((root as THREE.BufferGeometry).isBufferGeometry) return rawTriCount(root as THREE.BufferGeometry);
  let total = 0;
  (root as THREE.Object3D).traverse((obj) => {
    const mesh = obj as THREE.Mesh & { isSkinnedMesh?: boolean };
    if (mesh.isMesh && mesh.geometry) total += rawTriCount(mesh.geometry);
  });
  return total;
}

/* -------------------------------------------------------------------------- */
/* 基础几何构件                                                                */
/* -------------------------------------------------------------------------- */

/** 正八边形棱柱：面心朝向 0°/45°/90°…（便于在平面中心贴符文）。 */
export function octPrism(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  yBase = 0,
  openEnded = false,
): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(radiusTop, radiusBottom, height, 8, 1, openEnded, Math.PI / 8, TAU).translate(
    0,
    yBase + height / 2,
    0,
  );
}

/** 正八边形旋转体（LatheGeometry），面心对齐同上。profile 为 [半径, y] 数组（y 从小到大）。 */
export function octLathe(profile: [number, number][], segments = 8, phiStart = Math.PI / 8): THREE.BufferGeometry {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y));
  return new THREE.LatheGeometry(pts, segments, phiStart, TAU);
}

/**
 * 正八边形环带：带外壁、内壁与上下环面（不是实心柱帽）。
 * 用于露台/屋檐的金边，使其在塔冠倾倒时不会露出巨大的实心圆盘。
 */
export function octRing(rInner: number, rOuter: number, yBottom: number, yTop: number): THREE.BufferGeometry {
  return octLathe(
    [
      [rInner, yBottom],
      [rOuter, yBottom],
      [rOuter, yTop],
      [rInner, yTop],
      [rInner, yBottom],
    ],
    8,
  );
}

/** 任意段数旋转体（圆顶、碗、塔身）。 */
export function lathe(profile: [number, number][], segments = 16, phiStart = 0): THREE.BufferGeometry {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y));
  return new THREE.LatheGeometry(pts, segments, phiStart, TAU);
}

/**
 * 变径弯管（角、爪、弧形梁、尾巴、弓臂）：沿 Catmull-Rom 曲线扫掠并线性变径。
 * 两端默认开口；把末端半径设为接近 0 即为尖角。
 */
export function taperedTube(
  points: Vec3[],
  radiusStart: number,
  radiusEnd: number,
  opts: { tubular?: number; radial?: number; closed?: boolean; profile?: (t: number) => number } = {},
): THREE.BufferGeometry {
  const tubular = Math.max(2, opts.tubular ?? 14);
  const radial = Math.max(3, opts.radial ?? 6);
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
    opts.closed ?? false,
    'centripetal',
  );
  const frames = curve.computeFrenetFrames(tubular, opts.closed ?? false);
  const ring = radial + 1;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular;
    const p = curve.getPointAt(t);
    const n = frames.normals[i];
    const b = frames.binormals[i];
    const radius = opts.profile ? opts.profile(t) : lerp(radiusStart, radiusEnd, t);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * TAU;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const nx = n.x * ca + b.x * sa;
      const ny = n.y * ca + b.y * sa;
      const nz = n.z * ca + b.z * sa;
      positions.push(p.x + nx * radius, p.y + ny * radius, p.z + nz * radius);
      normals.push(nx, ny, nz);
      uvs.push(j / radial, t);
    }
  }
  for (let i = 0; i < tubular; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * ring + j;
      const b = (i + 1) * ring + j;
      const c = (i + 1) * ring + j + 1;
      const d = i * ring + j + 1;
      // 朝外绕序（N × B = T）。
      indices.push(a, d, b, d, c, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/** 五/六棱水晶（复用 materials.ts 的 createCrystalGeometry 形状），底部位于 y=0 附近。 */
export function crystalShard(radius: number, height: number, sides = 6): THREE.BufferGeometry {
  return createCrystalGeometry(radius, height, sides);
}

/** 带凹槽的弧形扶壁（局部 +X 指向塔外，Y 向上，沿 Z 挤出厚度）。 */
export function buttressGeometry(
  height: number,
  reach: number,
  thickness = 0.42,
  opts: { waist?: number; footHeight?: number; curve?: number; bevel?: number } = {},
): THREE.BufferGeometry {
  const waist = opts.waist ?? 0.34;
  const foot = opts.footHeight ?? 0.2;
  const curve = opts.curve ?? 6;
  const bevel = opts.bevel ?? 0.035;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(reach, 0);
  shape.lineTo(reach, foot);
  shape.quadraticCurveTo(reach * 0.7, foot + 0.06, waist, height * 0.9);
  shape.lineTo(waist, height);
  shape.lineTo(0, height);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: bevel > 0,
    bevelSegments: 1,
    bevelSize: bevel,
    bevelThickness: bevel,
    steps: 1,
    curveSegments: curve,
  });
  geo.translate(0, 0, -thickness / 2);
  geo.computeVertexNormals();
  return geo;
}

/** 带尖拱顶的窗/龛 2D 轮廓（底边在 y=0，向上生长，宽 w、高 h）。 */
export function lancetShape(w: number, h: number, arch = 0.34): THREE.Shape {
  const half = w / 2;
  const shoulder = h * (1 - arch);
  const s = new THREE.Shape();
  s.moveTo(-half, 0);
  s.lineTo(half, 0);
  s.lineTo(half, shoulder);
  s.quadraticCurveTo(half * 0.92, h * 0.86, 0, h);
  s.quadraticCurveTo(-half * 0.92, h * 0.86, -half, shoulder);
  s.closePath();
  return s;
}

/** 把若干 2D 轮廓挤出成薄浮雕板（沿 +Z 挤出并居中），可用作窗框、盾牌、徽记。 */
export function embossedShape(
  shape: THREE.Shape,
  depth = 0.06,
  bevel = 0.015,
  curveSegments = 4,
): THREE.BufferGeometry {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelSegments: 1,
    bevelSize: bevel,
    bevelThickness: bevel,
    steps: 1,
    curveSegments,
  });
  geo.translate(0, 0, -depth / 2);
  geo.computeVertexNormals();
  return geo;
}

/* -------------------------------------------------------------------------- */
/* 符文 / 徽记                                                                 */
/* -------------------------------------------------------------------------- */

function shapeFrom(points: [number, number][]): THREE.Shape {
  const s = new THREE.Shape();
  points.forEach(([x, y], i) => {
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  });
  s.closePath();
  return s;
}

function mergeShapes(shapes: THREE.Shape[]): THREE.BufferGeometry {
  const geos = shapes.map((s) => {
    const g = new THREE.ShapeGeometry(s);
    if (!g.attributes.normal) g.computeVertexNormals();
    return g;
  });
  const merged = mergeGeometries(geos);
  for (const g of geos) g.dispose();
  return merged;
}

const runeGlyphCache: THREE.BufferGeometry[] = [];

/**
 * 符文符号几何体（本地 XY 平面，约 1 单位高，+Z 朝外）。
 * variant: 0 菱形环 / 1 山形箭 / 2 三角 / 3 天眼 / 4 四芒星。
 */
export function runeGlyphGeometry(variant: number): THREE.BufferGeometry {
  const v = ((variant % 5) + 5) % 5;
  const cached = runeGlyphCache[v];
  if (cached) return cached;
  let geo: THREE.BufferGeometry;
  switch (v) {
    case 0: {
      const outer = shapeFrom([
        [0, 0.55],
        [0.4, 0],
        [0, -0.55],
        [-0.4, 0],
      ]);
      const hole = new THREE.Path();
      hole.moveTo(0, 0.24);
      hole.lineTo(-0.16, 0);
      hole.lineTo(0, -0.24);
      hole.lineTo(0.16, 0);
      hole.closePath();
      outer.holes.push(hole);
      geo = mergeShapes([outer]);
      break;
    }
    case 1: {
      const chevron = shapeFrom([
        [0, 0.55],
        [0.48, 0.06],
        [0.48, -0.16],
        [0, 0.3],
        [-0.48, -0.16],
        [-0.48, 0.06],
      ]);
      const dot = shapeFrom([
        [0, -0.46],
        [0.16, -0.22],
        [0, 0.02],
        [-0.16, -0.22],
      ]);
      geo = mergeShapes([chevron, dot]);
      break;
    }
    case 2: {
      const tri = shapeFrom([
        [-0.46, -0.34],
        [0.46, -0.34],
        [0, 0.52],
      ]);
      const hole = new THREE.Path();
      hole.moveTo(-0.2, -0.22);
      hole.lineTo(0.2, -0.22);
      hole.lineTo(0, 0.04);
      hole.closePath();
      tri.holes.push(hole);
      const bar = shapeFrom([
        [-0.44, -0.55],
        [0.44, -0.55],
        [0.44, -0.45],
        [-0.44, -0.45],
      ]);
      geo = mergeShapes([tri, bar]);
      break;
    }
    case 3: {
      const lens = new THREE.Shape();
      lens.moveTo(-0.5, 0);
      lens.quadraticCurveTo(0, 0.48, 0.5, 0);
      lens.quadraticCurveTo(0, -0.48, -0.5, 0);
      lens.closePath();
      const pupil = shapeFrom([
        [0, 0.18],
        [0.14, 0],
        [0, -0.18],
        [-0.14, 0],
      ]);
      const top = shapeFrom([
        [-0.2, 0.58],
        [0.2, 0.58],
        [0.1, 0.48],
        [-0.1, 0.48],
      ]);
      geo = mergeShapes([lens, pupil, top]);
      break;
    }
    default: {
      const star = shapeFrom([
        [0, 0.58],
        [0.14, 0.14],
        [0.55, 0],
        [0.14, -0.14],
        [0, -0.58],
        [-0.14, -0.14],
        [-0.55, 0],
        [-0.14, 0.14],
      ]);
      geo = mergeShapes([star]);
      break;
    }
  }
  runeGlyphCache[v] = geo;
  return geo;
}

/** 四芒星 / 菱形徽记（旗帜与盾牌用），本地 XY 平面。 */
export function emblemGeometry(variant: 'diamond' | 'star' | 'sun' | 'moon' = 'diamond'): THREE.BufferGeometry {
  if (variant === 'diamond') {
    return mergeShapes([
      shapeFrom([
        [0, 0.5],
        [0.34, 0],
        [0, -0.5],
        [-0.34, 0],
      ]),
    ]);
  }
  if (variant === 'star') {
    // 返回克隆体：调用方可能会缩放/旋转徽记，不能污染共享的符文缓存。
    return runeGlyphGeometry(4).clone();
  }
  if (variant === 'sun') {
    const sun = new THREE.Shape();
    sun.absarc(0, 0, 0.26, 0, TAU, false);
    const rays: THREE.Shape[] = [sun];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const px = -s;
      const py = c;
      rays.push(
        shapeFrom([
          [c * 0.34 + px * 0.07, s * 0.34 + py * 0.07],
          [c * 0.56, s * 0.56],
          [c * 0.34 - px * 0.07, s * 0.34 - py * 0.07],
        ]),
      );
    }
    return mergeShapes(rays);
  }
  const moon = new THREE.Shape();
  moon.absarc(0, 0, 0.46, 0.5, Math.PI * 1.5 + 0.35, false);
  moon.absarc(0.2, 0.02, 0.34, Math.PI * 0.94, Math.PI * 0.82, true);
  moon.closePath();
  return mergeShapes([moon]);
}

/* -------------------------------------------------------------------------- */
/* 旗帜布料 / 披风 / 裂纹 / 地面法阵                                           */
/* -------------------------------------------------------------------------- */

export interface ClothOptions {
  segX?: number;
  segY?: number;
  /** 燕尾缺口深度（底边中心上移量，单位世界）。 */
  notch?: number;
  /** 纵向波浪振幅。 */
  wave?: number;
  /** 整体前倾/鼓起。 */
  billow?: number;
  /** 底部收窄比例（0..0.8）。 */
  taper?: number;
  phase?: number;
  /** 底边两侧的额外长度（用于尖旗）。 */
  point?: number;
}

/**
 * 悬挂布料：顶边在 y = 0 且保持平直，向下垂落 height。
 * 顶边作为旋转轴心，便于旗组绕杆摆动。
 */
export function clothPanelGeometry(width: number, height: number, opts: ClothOptions = {}): THREE.BufferGeometry {
  const segX = opts.segX ?? 6;
  const segY = opts.segY ?? 12;
  const notch = opts.notch ?? 0;
  const wave = opts.wave ?? 0.06;
  const billow = opts.billow ?? 0.08;
  const taper = opts.taper ?? 0;
  const phase = opts.phase ?? 0;
  const point = opts.point ?? 0;
  const geo = new THREE.PlaneGeometry(width, height, segX, segY);
  geo.translate(0, -height / 2, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x0 = pos.getX(i);
    const y0 = pos.getY(i);
    const nx = clamp(x0 / (width * 0.5), -1, 1);
    const v = clamp01(-y0 / height);
    let x = x0 * (1 - taper * v);
    let y = y0;
    if (point > 0) {
      // 尖旗：底部两侧向中心收拢并下垂成尖角。
      const tipV = smoothstep(0.55, 1, v);
      x = lerp(x0, nx * 0.03, tipV);
      y -= point * tipV;
    }
    if (notch > 0) {
      const k = smoothstep(0.76, 1, v);
      y += notch * k * (1 - Math.abs(nx));
    }
    const z =
      wave * Math.pow(v, 1.3) * Math.sin(v * Math.PI * 2.2 + nx * 1.4 + phase) +
      billow * v * (0.7 + 0.3 * Math.cos(nx * Math.PI * 0.5)) +
      wave * 0.35 * v * Math.sin(v * 5.3 + phase * 1.7);
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** 不规则能量裂纹（XY 平面，从 y=0 向上延伸 length，用于贴在石面上）。 */
export function crackGeometry(length: number, width: number, seed: number): THREE.BufferGeometry {
  const steps = 6;
  const pts: [number, number][] = [];
  let state = (seed * 2654435761) >>> 0 || 1;
  const rand = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const jitter = i === 0 || i === steps ? 0 : (rand() - 0.5) * length * 0.22;
    pts.push([jitter, t * length]);
  }
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // 两端收尖、中段粗一些。
    const w = width * (0.25 + 0.75 * Math.sin(t * Math.PI)) * (0.65 + rand() * 0.5);
    positions.push(pts[i][0] - w, pts[i][1], 0, pts[i][0] + w, pts[i][1], 0);
    normals.push(0, 0, 1, 0, 0, 1);
    uvs.push(0, t, 1, t);
  }
  for (let i = 0; i < steps; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

export interface GroundRuneOptions {
  /** 外圈半径。 */
  radius: number;
  glyphs?: number;
  /** 内圈装饰样式：0 简单 / 1 双环+刻度 / 2 星阵。 */
  style?: 0 | 1 | 2;
  y?: number;
  glyphScale?: number;
  tickCount?: number;
}

/**
 * 贴地法阵（加色混合，全部合并到一个网格）：
 * 外环 + 内环 + 符文 + 菱形刻度 + 可选八芒星阵。
 */
export function groundRuneGeometry(opts: GroundRuneOptions): THREE.BufferGeometry {
  const R = opts.radius;
  const glyphs = opts.glyphs ?? 8;
  const style = opts.style ?? 0;
  const glyphScale = opts.glyphScale ?? R * 0.14;
  const ticks = opts.tickCount ?? 8;
  const batch = new MeshBatch();
  const flat = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.rotateX(-Math.PI / 2);

  batch.addRaw('rune', flat(new THREE.RingGeometry(R - 0.04, R + 0.04, 64, 1)));
  batch.addRaw('rune', flat(new THREE.RingGeometry(R * 0.82 - 0.02, R * 0.82 + 0.02, 56, 1)));
  if (style >= 1) {
    batch.addRaw('rune', flat(new THREE.RingGeometry(R * 0.58 - 0.022, R * 0.58 + 0.022, 48, 1)));
  }
  if (style >= 2) {
    // 八芒星：两组错位 45° 的正方形细线。
    for (let k = 0; k < 2; k++) {
      const s = R * 0.7;
      const len = s * Math.SQRT2;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + Math.PI / 4 + (k * Math.PI) / 4;
        const bar = new THREE.BoxGeometry(0.035, 0.006, len);
        bar.rotateY(a);
        batch.addRaw('rune', bar);
      }
    }
  }
  for (let i = 0; i < ticks; i++) {
    const a = (i / ticks) * TAU;
    // 菱形刻度：位于外环内侧。
    const diamond = new THREE.ShapeGeometry(
      shapeFrom([
        [0, 0.16],
        [0.075, 0],
        [0, -0.16],
        [-0.075, 0],
      ]),
    );
    batch.addRaw(
      'rune',
      diamond.applyMatrix4(flatGlyphMatrix(a, R * 0.91, 0, glyphScale / 0.45, 'out')),
    );
  }
  const glyphR = R * 0.7;
  for (let i = 0; i < glyphs; i++) {
    const a = (i / glyphs) * TAU + Math.PI / glyphs;
    const g = runeGlyphGeometry(i % 5).clone();
    batch.addRaw('rune', g.applyMatrix4(flatGlyphMatrix(a, glyphR, 0, glyphScale, 'out')));
  }
  // 内圈小菱形。
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    const d = new THREE.ShapeGeometry(
      shapeFrom([
        [0, 0.08],
        [0.05, 0],
        [0, -0.08],
        [-0.05, 0],
      ]),
    );
    batch.addRaw('rune', d.applyMatrix4(flatGlyphMatrix(a, R * 0.34, 0, glyphScale / 0.5, 'out')));
  }
  const merged = batch.merge('rune');
  if (!merged) throw new Error('groundRuneGeometry: empty');
  merged.translate(0, opts.y ?? 0.035, 0);
  return merged;
}

/* -------------------------------------------------------------------------- */
/* 受击闪白控制器                                                              */
/* -------------------------------------------------------------------------- */

/**
 * 记录材质当前的自发光快照，叠加受击闪白后可在下一帧精确还原，
 * 不会破坏水晶/符文自身的脉动动画。
 */
export class FlashController {
  private mats: THREE.MeshStandardMaterial[];
  private savedColor: THREE.Color[];
  private savedIntensity: number[];
  private dirty: boolean[];
  private t = 0;
  private dur = 0.14;
  private strength = 1;
  private color = new THREE.Color('#ffffff');

  constructor(mats: THREE.MeshStandardMaterial[]) {
    this.mats = mats;
    this.savedColor = mats.map(() => new THREE.Color());
    this.savedIntensity = mats.map(() => 1);
    this.dirty = mats.map(() => false);
  }

  get active(): boolean {
    return this.t > 0;
  }

  flash(color: string | THREE.ColorRepresentation = '#ffffff', duration = 0.14, strength = 1): void {
    this.color.set(color as THREE.ColorRepresentation);
    this.t = Math.max(0.001, duration);
    this.dur = this.t;
    this.strength = strength;
  }

  update(dt: number): void {
    for (let i = 0; i < this.mats.length; i++) {
      if (this.dirty[i]) {
        this.mats[i].emissive.copy(this.savedColor[i]);
        this.mats[i].emissiveIntensity = this.savedIntensity[i];
        this.dirty[i] = false;
      }
    }
    if (this.t <= 0) return;
    this.t = Math.max(0, this.t - dt);
    if (this.t <= 0) return;
    const k = Math.pow(this.t / this.dur, 1.25) * this.strength;
    for (let i = 0; i < this.mats.length; i++) {
      const mat = this.mats[i];
      this.savedColor[i].copy(mat.emissive);
      this.savedIntensity[i] = mat.emissiveIntensity;
      this.dirty[i] = true;
      mat.emissive.lerp(this.color, clamp01(k * 0.85));
      mat.emissiveIntensity += k * 2.6;
    }
  }

  /** 立即还原并清空闪白（重置模型时使用）。 */
  reset(): void {
    for (let i = 0; i < this.mats.length; i++) {
      if (this.dirty[i]) {
        this.mats[i].emissive.copy(this.savedColor[i]);
        this.mats[i].emissiveIntensity = this.savedIntensity[i];
        this.dirty[i] = false;
      }
    }
    this.t = 0;
  }
}

/* -------------------------------------------------------------------------- */
/* 防御塔材质                                                                  */
/* -------------------------------------------------------------------------- */

type StandardMat = THREE.MeshStandardMaterial;
type BasicMat = THREE.MeshBasicMaterial;

export interface SoftGlowUniforms {
  uColor: { value: THREE.Color };
  uOpacity: { value: number };
}

/**
 * 无边界感的柔光球材质：加色混合 + 视角衰减（正对视线最亮、边缘趋近 0），
 * 用于核心光环与爆发闪光，避免普通加色球体出现可见的球壳轮廓。
 */
export function createSoftGlowMaterial(
  color: THREE.ColorRepresentation,
  opacity = 0.4,
): { material: THREE.ShaderMaterial; uniforms: SoftGlowUniforms } {
  const uniforms: SoftGlowUniforms = {
    uColor: { value: new THREE.Color(color) },
    uOpacity: { value: opacity },
  };
  const material = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as { [uniform: string]: THREE.IUniform },
    vertexShader: /* glsl */ `
      varying vec3 vGlowNormal;
      varying vec3 vGlowView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vGlowNormal = normalize(normalMatrix * normal);
        vGlowView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec3 vGlowNormal;
      varying vec3 vGlowView;
      void main() {
        float facing = clamp(dot(normalize(vGlowNormal), normalize(vGlowView)), 0.0, 1.0);
        float glow = pow(facing, 2.6) * 0.72 + pow(facing, 9.0) * 0.5;
        gl_FragColor = vec4(uColor, 1.0) * glow * uOpacity;
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  material.name = 'soft-glow';
  return { material, uniforms };
}

export type TowerMaterials = {
  stone: StandardMat;
  stoneLight: StandardMat;
  stoneDark: StandardMat;
  gold: StandardMat;
  goldDark: StandardMat;
  metal: StandardMat;
  crystal: StandardMat;
  core: StandardMat;
  rune: StandardMat;
  cloth: StandardMat;
  clothDark: StandardMat;
  glowRune: BasicMat;
  glowAura: THREE.ShaderMaterial;
  glowFlare: BasicMat;
  glowEmber: BasicMat;
};

export interface TowerMaterialPack {
  mats: TowerMaterials;
  all: THREE.Material[];
  standard: StandardMat[];
  /** 可随击杀/低血量整体明暗的材质（水晶、核心、符文）。 */
  crystal: StandardMat;
  core: StandardMat;
  rune: StandardMat;
  groundOpacity: number;
  auraUniforms: SoftGlowUniforms;
}

const TOWER_COLORS: Record<
  Team,
  {
    stone: string;
    stoneLight: string;
    stoneDark: string;
    gold: string;
    goldDark: string;
    metal: string;
    crystal: string;
    crystalEmissive: string;
    core: string;
    rune: string;
    cloth: string;
    clothDark: string;
    glowRune: string;
    glowAura: string;
    glowFlare: string;
    glowEmber: string;
    rim: string;
  }
> = {
  blue: {
    stone: '#7f97ae',
    stoneLight: '#b6c9da',
    stoneDark: '#384c65',
    gold: '#efc66d',
    goldDark: '#a67b36',
    metal: '#c9d7e5',
    crystal: '#3f8dff',
    crystalEmissive: '#2f7df6',
    core: '#b4f4ff',
    rune: '#61d8ff',
    cloth: '#2a54a8',
    clothDark: '#152b58',
    glowRune: '#61d8ff',
    glowAura: '#8fe8ff',
    glowFlare: '#e8fcff',
    glowEmber: '#7fe4ff',
    rim: '#c2e9ff',
  },
  red: {
    stone: '#9c7a62',
    stoneLight: '#d9b99c',
    stoneDark: '#4b322a',
    gold: '#f3c463',
    goldDark: '#aa7030',
    metal: '#e4c4a4',
    crystal: '#ff5f40',
    crystalEmissive: '#ff4728',
    core: '#ffd590',
    rune: '#ff8a4f',
    cloth: '#ab2a26',
    clothDark: '#4f1412',
    glowRune: '#ff8a4f',
    glowAura: '#ffb36b',
    glowFlare: '#fff2d8',
    glowEmber: '#ff9a55',
    rim: '#ffd2a6',
  },
};

/** 创建一座塔独有的材质（每座独立，以支持各自的受击闪白与能量脉动）。 */
export function createTowerMaterialPack(team: Team): TowerMaterialPack {
  const c = TOWER_COLORS[team];
  const stone = createPBRMaterial({
    color: c.stone,
    roughness: 0.82,
    metalness: 0.06,
    rimColor: c.rim,
    rimIntensity: 0.28,
    rimPower: 2.8,
  });
  const stoneLight = createPBRMaterial({
    color: c.stoneLight,
    roughness: 0.76,
    metalness: 0.06,
    rimColor: c.rim,
    rimIntensity: 0.34,
    rimPower: 2.6,
  });
  const stoneDark = createPBRMaterial({
    color: c.stoneDark,
    roughness: 0.88,
    metalness: 0.08,
    rimColor: c.rim,
    rimIntensity: 0.22,
    rimPower: 2.8,
  });
  const gold = createPBRMaterial({
    color: c.gold,
    roughness: 0.27,
    metalness: 0.92,
    emissive: '#3a2606',
    emissiveIntensity: 0.12,
    rimColor: '#fff1c2',
    rimIntensity: 0.6,
    rimPower: 2.2,
  });
  const goldDark = createPBRMaterial({
    color: c.goldDark,
    roughness: 0.44,
    metalness: 0.82,
    rimColor: '#ffd58a',
    rimIntensity: 0.42,
    rimPower: 2.4,
  });
  const metal = createPBRMaterial({
    color: c.metal,
    roughness: 0.34,
    metalness: 0.8,
    rimColor: c.rim,
    rimIntensity: 0.52,
    rimPower: 2.4,
  });
  const crystal = createPBRMaterial({
    color: c.crystal,
    emissive: c.crystalEmissive,
    emissiveIntensity: 1.0,
    roughness: 0.16,
    metalness: 0.25,
    rimColor: c.core,
    rimIntensity: 1.25,
    rimPower: 2.0,
  });
  const core = createGlowMaterial(c.core, 2.2);
  core.flatShading = true;
  core.roughness = 0.2;
  core.needsUpdate = true;
  const rune = createGlowMaterial(c.rune, 1.7);
  rune.roughness = 0.3;
  const cloth = createPBRMaterial({
    color: c.cloth,
    roughness: 0.86,
    metalness: 0.02,
    side: THREE.DoubleSide,
    rimColor: c.glowFlare,
    rimIntensity: 0.28,
    rimPower: 2.4,
  });
  const clothDark = createPBRMaterial({
    color: c.clothDark,
    roughness: 0.9,
    metalness: 0.02,
    side: THREE.DoubleSide,
    rimColor: c.glowRune,
    rimIntensity: 0.2,
    rimPower: 2.6,
  });
  const glowRune = createBasicGlowMaterial(c.glowRune, 0.62, THREE.AdditiveBlending);
  const aura = createSoftGlowMaterial(c.glowAura, 0.5);
  const glowAura = aura.material;
  const glowFlare = createBasicGlowMaterial(c.glowFlare, 0.0, THREE.AdditiveBlending);
  const glowEmber = createBasicGlowMaterial(c.glowEmber, 0.0, THREE.AdditiveBlending);

  const mats: TowerMaterials = {
    stone,
    stoneLight,
    stoneDark,
    gold,
    goldDark,
    metal,
    crystal,
    core,
    rune,
    cloth,
    clothDark,
    glowRune,
    glowAura,
    glowFlare,
    glowEmber,
  };
  const standard: StandardMat[] = [stone, stoneLight, stoneDark, gold, goldDark, metal, crystal, core, rune, cloth, clothDark];
  const all: THREE.Material[] = [...standard, glowRune, glowAura, glowFlare, glowEmber];
  return { mats, all, standard, crystal, core, rune, groundOpacity: 0.66, auraUniforms: aura.uniforms };
}

/* -------------------------------------------------------------------------- */
/* 小兵材质                                                                    */
/* -------------------------------------------------------------------------- */

export type MinionMaterials = {
  steel: StandardMat;
  dark: StandardMat;
  gold: StandardMat;
  team: StandardMat;
  wood: StandardMat;
  blade: StandardMat;
  glow: StandardMat;
  core: StandardMat;
  ring: BasicMat;
  fx: BasicMat;
};

export interface MinionMaterialPack {
  mats: MinionMaterials;
  all: THREE.Material[];
  standard: StandardMat[];
  glow: StandardMat;
  core: StandardMat;
  ring: BasicMat;
  fx: BasicMat;
}

const MINION_COLORS: Record<
  Team,
  {
    steel: string;
    dark: string;
    gold: string;
    team: string;
    wood: string;
    blade: string;
    glow: string;
    glowLight: string;
    ring: string;
    fx: string;
    rim: string;
  }
> = {
  blue: {
    steel: '#b9c7d8',
    dark: '#34435a',
    gold: '#efc56b',
    team: '#2f6fe6',
    wood: '#7a5634',
    blade: '#e9f3ff',
    glow: '#61d8ff',
    glowLight: '#b6f5ff',
    ring: '#61d8ff',
    fx: '#d8fbff',
    rim: '#bfe9ff',
  },
  red: {
    steel: '#d2b69c',
    dark: '#4a362d',
    gold: '#f2c260',
    team: '#d94035',
    wood: '#7d5230',
    blade: '#ffe9d2',
    glow: '#ff8a4f',
    glowLight: '#ffe0a8',
    ring: '#ff8a4f',
    fx: '#fff0d0',
    rim: '#ffd9b0',
  },
};

export function createMinionMaterialPack(team: Team): MinionMaterialPack {
  const c = MINION_COLORS[team];
  const steel = createPBRMaterial({
    color: c.steel,
    metalness: 0.72,
    roughness: 0.38,
    rimColor: c.rim,
    rimIntensity: 0.55,
    rimPower: 2.4,
  });
  const dark = createPBRMaterial({
    color: c.dark,
    metalness: 0.6,
    roughness: 0.52,
    rimColor: c.rim,
    rimIntensity: 0.32,
    rimPower: 2.6,
  });
  const gold = createPBRMaterial({
    color: c.gold,
    metalness: 0.9,
    roughness: 0.3,
    emissive: '#3a2606',
    emissiveIntensity: 0.12,
    rimColor: '#fff1c2',
    rimIntensity: 0.7,
    rimPower: 2.2,
  });
  const teamMat = createPBRMaterial({
    color: c.team,
    metalness: 0.18,
    roughness: 0.58,
    side: THREE.DoubleSide,
    rimColor: c.glow,
    rimIntensity: 0.42,
    rimPower: 2.2,
  });
  const wood = createPBRMaterial({
    color: c.wood,
    metalness: 0.05,
    roughness: 0.82,
    rimColor: c.rim,
    rimIntensity: 0.25,
    rimPower: 2.8,
  });
  const blade = createPBRMaterial({
    color: c.blade,
    metalness: 0.7,
    roughness: 0.24,
    emissive: c.glow,
    emissiveIntensity: 0.22,
    rimColor: '#ffffff',
    rimIntensity: 0.75,
    rimPower: 2.0,
  });
  const glow = createGlowMaterial(c.glow, 1.9);
  glow.roughness = 0.3;
  const core = createGlowMaterial(c.glowLight, 2.5);
  core.flatShading = true;
  core.needsUpdate = true;
  const ring = createBasicGlowMaterial(c.ring, 0.5, THREE.AdditiveBlending);
  const fx = createBasicGlowMaterial(c.fx, 0.0, THREE.AdditiveBlending);
  const mats: MinionMaterials = { steel, dark, gold, team: teamMat, wood, blade, glow, core, ring, fx };
  const standard: StandardMat[] = [steel, dark, gold, teamMat, wood, blade, glow, core];
  const all: THREE.Material[] = [...standard, ring, fx];
  return { mats, all, standard, glow, core, ring, fx };
}
