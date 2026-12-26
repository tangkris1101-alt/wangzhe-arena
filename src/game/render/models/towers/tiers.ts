/**
 * 防御塔三档蓝图与装配。
 *
 * 三档造型（原创设计，「星穹圣塔」体系）：
 *   tier 1 外塔 · 哨戒塔：四扶壁 + 单层锥身 + 四爪托起悬浮水晶 + 四旗，简洁挺拔（高约 5.4）。
 *   tier 2 内塔 · 镇魂塔：八扶壁 + 重檐露台 + 四角灯楼 + 环抱式八爪冠冕 + 双环法阵（高约 6.7）。
 *   tier 3 高地塔 · 天穹圣塔：四层台基 + 四道石阶 + 八扶壁 + 四尊持戟守卫 +
 *           重檐塔身 + 飞檐翘角 + 八芒日冕 + 三重星环 + 日耀核心，最宏伟（高约 8.0）。
 *
 * 所有几何坐标以塔脚中心为原点、Y 向上、+Z 为正面；渲染器只需摆放 group。
 * 上层结构（露台/塔冠/旗杆）挂在可倾倒的 upper 组上，死亡时与核心、碎片一起崩塌。
 */
import * as THREE from 'three';
import type { Team } from '../../../sim/types';
import { createCrystalGeometry } from '../materials';
import {
  MeshBatch,
  OCT_APOTHEM,
  TAU,
  type Vec3,
  buttressGeometry,
  clamp01,
  clothPanelGeometry,
  countTriangles,
  crackGeometry,
  createTowerMaterialPack,
  crystalShard,
  emblemGeometry,
  embossedShape,
  facetedGeometry,
  facingMatrix,
  flatGlyphMatrix,
  groundRuneGeometry,
  hash01,
  lancetShape,
  localAdder,
  octLathe,
  octPrism,
  octRing,
  radialXMatrix,
  runeGlyphGeometry,
  taperedTube,
  type TowerMaterials,
  type TowerMaterialPack,
  trsMatrix,
} from './kit';

/* -------------------------------------------------------------------------- */
/* 蓝图类型                                                                    */
/* -------------------------------------------------------------------------- */

export interface BannerSpec {
  theta: number;
  radius: number;
  topY: number;
  width: number;
  height: number;
  phase: number;
  notch?: number;
  point?: number;
  taper?: number;
  cloth?: 'team' | 'dark';
  emblem?: 'diamond' | 'star' | 'sun' | 'moon';
}

export interface DebrisSpec {
  kind: 'stone' | 'stoneLight' | 'gold' | 'crystal';
  size: number;
  start: Vec3;
  vel: Vec3;
  spin: Vec3;
  delay: number;
  seed?: number;
}

export interface CrackSpec {
  theta: number;
  radius: number;
  y: number;
  length: number;
  width: number;
  seed: number;
  /** 可选的向内倾斜（贴合锥形塔身；弧度，顶部向内为负）。 */
  rx?: number;
}

export interface RingSpec {
  radius: number;
  tube: number;
  tilt: Vec3;
  speed: number;
  studs?: number;
  phase?: number;
}

export interface OrbitSpec {
  radius: number;
  count: number;
  shardRadius: number;
  shardHeight: number;
  yJitter: number;
  tilt: number;
}

export interface CoreSpec {
  radius: number;
  height: number;
  sides: number;
  satellites: { pos: Vec3; radius: number; height: number; rot?: Vec3 }[];
}

interface TowerBlueprint {
  height: number;
  radius: number;
  coreY: number;
  core: CoreSpec;
  auraScale: number;
  halo: RingSpec[];
  orbit: OrbitSpec;
  upperPivotY: number;
  /** 上层倾倒方向（平面向量，不必归一化；+X 为右、+Z 为前）。 */
  fallDir: [number, number];
  fallAngle: number;
  fallDrop: number;
  fallSlide: number;
  ground: { radius: number; glyphs: number; style: 0 | 1 | 2; ticks?: number; glyphScale?: number };
  banners: BannerSpec[];
  debris: DebrisSpec[];
  cracks: { mid: CrackSpec[]; heavy: CrackSpec[] };
  shockRadius: number;
  buildBase: (batch: MeshBatch) => void;
  buildUpper: (batch: MeshBatch) => void;
}

/* -------------------------------------------------------------------------- */
/* 装配结果                                                                    */
/* -------------------------------------------------------------------------- */

export interface TowerBannerRig {
  pivot: THREE.Group;
  basePos: THREE.Vector3;
  baseRotY: number;
  phase: number;
  length: number;
}

export interface TowerRingRig {
  tilt: THREE.Group;
  spin: THREE.Group;
  speed: number;
  phase: number;
}

export interface TowerDebrisRig {
  mesh: THREE.Mesh;
  start: THREE.Vector3;
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
  restY: number;
  delay: number;
  euler0: THREE.Euler;
}

export interface TowerRigConfig {
  tier: 1 | 2 | 3;
  team: Team;
  height: number;
  radius: number;
  coreY: number;
  coreRadius: number;
  auraScale: number;
  shockRadius: number;
  upperPivotY: number;
  fallAxis: THREE.Vector3;
  fallAngle: number;
  fallDrop: number;
  fallSlide: number;
  seed: number;
}

export interface TowerRig {
  group: THREE.Group;
  rig: THREE.Group;
  upper: THREE.Group;
  core: THREE.Group;
  aura: THREE.Mesh;
  halo: THREE.Group;
  rings: TowerRingRig[];
  orbit: THREE.Group;
  muzzle: THREE.Group;
  chargeOrb: THREE.Mesh;
  flare: THREE.Mesh;
  shockRing: THREE.Mesh;
  groundRune: THREE.Mesh;
  banners: TowerBannerRig[];
  cracksMid: THREE.Mesh[];
  cracksHeavy: THREE.Mesh[];
  debris: TowerDebrisRig[];
  materials: TowerMaterialPack;
  config: TowerRigConfig;
  triangleCount: number;
}

/* -------------------------------------------------------------------------- */
/* 通用构件                                                                    */
/* -------------------------------------------------------------------------- */

/** 居中的多面水晶（createCrystalGeometry 的原点偏下，这里把几何中心移到原点）。 */
function centeredCrystal(radius: number, height: number, sides = 6): THREE.BufferGeometry {
  return createCrystalGeometry(radius, height, sides).translate(0, -0.36 * height, 0);
}

function addStep(
  batch: MeshBatch,
  rTop: number,
  rBottom: number,
  yBase: number,
  height: number,
  bodyKey: 'stone' | 'stoneLight' = 'stone',
  lipKey: 'stone' | 'stoneLight' = 'stoneLight',
): void {
  batch.add(bodyKey, octPrism(rTop, rBottom, height, yBase));
  batch.add(lipKey, octPrism(rTop + 0.03, rTop + 0.036, 0.06, yBase + height - 0.05));
}

/** 在八边形平面中心贴符文（radius 为符文中心到塔轴的距离）。 */
function addFaceGlyphs(
  batch: MeshBatch,
  count: number,
  radius: number,
  y: number,
  size: number,
  opts: { key?: string; start?: number; offset?: number; orient?: 'out' | 'tangent' } = {},
): void {
  for (let i = 0; i < count; i++) {
    const theta = (opts.start ?? 0) + (i / count) * TAU;
    const geo = runeGlyphGeometry(i + (opts.offset ?? 0));
    batch.add(opts.key ?? 'glowRune', geo, {
      matrix: facingMatrix(theta, radius, y, { scale: size }),
    });
  }
}

/** 黑暗符文带：深色石箍 + 上下金边 + 一圈发光符文（8 个面）。 */
function addRuneBand(
  batch: MeshBatch,
  circumRadius: number,
  yBottom: number,
  height: number,
  glyphSize: number,
  opts: { glyphs?: number; start?: number; offset?: number; key?: string } = {},
): void {
  batch.add('stoneDark', octPrism(circumRadius, circumRadius * 1.03, height, yBottom));
  batch.add('gold', octPrism(circumRadius + 0.055, circumRadius + 0.06, 0.06, yBottom - 0.03));
  batch.add('gold', octPrism(circumRadius + 0.03, circumRadius + 0.045, 0.06, yBottom + height - 0.03));
  const glyphR = circumRadius * 1.01 * OCT_APOTHEM + 0.035;
  addFaceGlyphs(batch, opts.glyphs ?? 8, glyphR, yBottom + height * 0.52, glyphSize, {
    key: opts.key,
    start: opts.start,
    offset: opts.offset,
  });
}

function addButtress(
  batch: MeshBatch,
  theta: number,
  shaftRadius: number,
  yBase: number,
  height: number,
  reach: number,
  thickness: number,
  opts: { bodyKey?: 'stone' | 'stoneLight' | 'stoneDark'; gem?: boolean } = {},
): void {
  const M = radialXMatrix(theta, shaftRadius, yBase);
  const put = localAdder(batch, M);
  put(opts.bodyKey ?? 'stone', buttressGeometry(height, reach, thickness, { waist: 0.36, footHeight: 0.2, curve: 4 }));
  // 顶部压顶石 + 金边
  put('stoneLight', new THREE.BoxGeometry(0.5, 0.16, thickness + 0.14), [0.2, height + 0.02, 0]);
  put('gold', new THREE.BoxGeometry(0.56, 0.055, thickness + 0.2), [0.2, height + 0.115, 0]);
  // 底部外沿垫石
  put('stoneLight', new THREE.BoxGeometry(reach * 0.36, 0.2, thickness + 0.12), [reach * 0.8, 0.1, 0]);
  if (opts.gem !== false) {
    put('rune', new THREE.OctahedronGeometry(0.075, 0), [reach * 0.8, 0.36, 0], [0, 0, 0], [1, 1.5, 1]);
    put('gold', new THREE.OctahedronGeometry(0.1, 0), [reach * 0.8, 0.36, 0], [0, 0, 0], [1, 1.5, 0.7]);
  }
}

/** 小型符灯：石座 + 金柱 + 金灯盏 + 悬浮晶焰。 */
function addLantern(batch: MeshBatch, theta: number, radius: number, baseY: number, scale = 1): void {
  const put = localAdder(batch, facingMatrix(theta, radius, baseY, { scale }));
  put('stoneDark', octPrism(0.13, 0.18, 0.16, 0));
  put('gold', octPrism(0.12, 0.15, 0.07, 0.14));
  put('goldDark', octPrism(0.055, 0.075, 0.3, 0.2));
  put('gold', new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.06, 0.48),
      new THREE.Vector2(0.13, 0.52),
      new THREE.Vector2(0.21, 0.59),
      new THREE.Vector2(0.225, 0.65),
      new THREE.Vector2(0.16, 0.66),
    ],
    12,
  ));
  put('core', centeredCrystal(0.085, 0.34, 5), [0, 0.83, 0], [0.1, 0.3, 0.08]);
  put('core', centeredCrystal(0.045, 0.2, 5), [0.13, 0.75, 0.03], [0.2, 0.5, 0.4]);
  put('core', centeredCrystal(0.045, 0.2, 5), [-0.13, 0.75, -0.03], [-0.2, 0.1, -0.35]);
}

/** 大型火盆：石座 + 金盆 + 三簇晶焰。 */
function addBrazier(batch: MeshBatch, theta: number, radius: number, baseY: number, scale = 1): void {
  const put = localAdder(batch, facingMatrix(theta, radius, baseY, { scale }));
  put('stone', octPrism(0.22, 0.28, 0.28, 0));
  put('stoneLight', octPrism(0.28, 0.3, 0.07, 0.26));
  put('gold', octPrism(0.2, 0.25, 0.1, 0.31));
  put(
    'gold',
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.1, 0.38),
        new THREE.Vector2(0.24, 0.42),
        new THREE.Vector2(0.38, 0.54),
        new THREE.Vector2(0.48, 0.68),
        new THREE.Vector2(0.52, 0.74),
        new THREE.Vector2(0.45, 0.76),
        new THREE.Vector2(0.34, 0.64),
        new THREE.Vector2(0.18, 0.5),
      ],
      14,
    ),
  );
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.4;
    put('gold', new THREE.ConeGeometry(0.055, 0.26, 5), [Math.cos(a) * 0.42, 0.82, Math.sin(a) * 0.42], [Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35]);
  }
  put('core', centeredCrystal(0.13, 0.56, 5), [0, 0.92, 0], [0.12, 0.2, 0.06]);
  put('core', centeredCrystal(0.075, 0.36, 5), [0.19, 0.8, 0.08], [0.3, 0.6, 0.35]);
  put('core', centeredCrystal(0.075, 0.36, 5), [-0.18, 0.8, -0.06], [-0.25, 0.1, -0.3]);
  put('core', centeredCrystal(0.06, 0.3, 5), [0.02, 0.82, -0.2], [0.45, 0.2, -0.2]);
}

/** 塔身转角处的贴墙小圆柱（带金础金冠）。 */
function addCornerColumns(
  batch: MeshBatch,
  opts: {
    count: number;
    startAngle: number;
    yBottom: number;
    yTop: number;
    rBottom: number;
    rTop: number;
    radiusBottom: number;
    radiusTop: number;
    key?: 'stone' | 'stoneLight';
  },
): void {
  const { count, startAngle, yBottom, yTop, rBottom, rTop, radiusBottom, radiusTop } = opts;
  const len = yTop - yBottom;
  const ym = (yBottom + yTop) * 0.5;
  const rm = (rBottom + rTop) * 0.5;
  const tilt = Math.atan2(rBottom - rTop, len);
  for (let i = 0; i < count; i++) {
    const theta = startAngle + (i / count) * TAU;
    const g = new THREE.CylinderGeometry(radiusTop, radiusBottom, len, 5, 1);
    g.rotateX(-tilt);
    g.translate(0, ym, rm);
    g.rotateY(theta);
    batch.addRaw(opts.key ?? 'stoneLight', g);
    batch.add(opts.key ?? 'stoneLight', octPrism(radiusBottom * 1.5, radiusBottom * 1.8, 0.14, 0), {
      matrix: facingMatrix(theta, rBottom, yBottom - 0.07),
    });
    batch.add('gold', octPrism(radiusTop * 1.75, radiusTop * 1.4, 0.14, 0), {
      matrix: facingMatrix(theta, rTop, yTop - 0.07),
    });
  }
}

/** 尖拱窗：金框 + 发光窗芯 + 竖棂 + 窗台。 */
function addLancetWindow(
  batch: MeshBatch,
  theta: number,
  faceRadius: number,
  yBottom: number,
  width: number,
  height: number,
  opts: { frameKey?: 'gold' | 'goldDark'; paneKey?: 'rune' | 'core' } = {},
): void {
  const frame = embossedShape(lancetShape(width + 0.12, height + 0.14, 0.32), 0.07, 0.018);
  batch.add(opts.frameKey ?? 'gold', frame, { matrix: facingMatrix(theta, faceRadius + 0.025, yBottom - 0.04) });
  const pane = embossedShape(lancetShape(width, height, 0.32), 0.045, 0.008);
  batch.add(opts.paneKey ?? 'rune', pane, { matrix: facingMatrix(theta, faceRadius + 0.07, yBottom) });
  // 竖棂与横档
  batch.add('goldDark', new THREE.BoxGeometry(0.032, height * 0.8, 0.035), {
    matrix: facingMatrix(theta, faceRadius + 0.105, yBottom + height * 0.42),
  });
  batch.add('goldDark', new THREE.BoxGeometry(width * 0.82, 0.03, 0.035), {
    matrix: facingMatrix(theta, faceRadius + 0.105, yBottom + height * 0.34),
  });
  batch.add('gold', new THREE.BoxGeometry(width + 0.24, 0.075, 0.14), {
    matrix: facingMatrix(theta, faceRadius + 0.06, yBottom - 0.07),
  });
}

/** 静态燕尾小旗（并入上层批次，不参与摆动）。 */
function addStaticPennant(
  batch: MeshBatch,
  theta: number,
  radius: number,
  topY: number,
  width: number,
  height: number,
  clothKey: 'cloth' | 'clothDark' = 'cloth',
): void {
  const M = facingMatrix(theta, radius, topY);
  const put = localAdder(batch, M);
  put(clothKey, clothPanelGeometry(width, height, { segX: 3, segY: 6, notch: height * 0.18, wave: 0.025, billow: 0.06, phase: theta * 3.1 }));
  put('gold', new THREE.CylinderGeometry(0.022, 0.022, width + 0.16, 6), [0, 0.02, 0], [0, 0, Math.PI / 2]);
  put('gold', emblemGeometry('diamond'), [0, -height * 0.42, 0.075], [0, 0, 0], width * 0.3);
}

/** 四角守卫：持戟镇塔石像（面向塔外）。 */
function addSentinel(batch: MeshBatch, theta: number, centerRadius: number, baseY: number, scale: number): void {
  const put = localAdder(batch, facingMatrix(theta, centerRadius, baseY, { scale }));

  // —— 基座 ——
  put('stoneLight', octPrism(0.46, 0.56, 0.34, 0));
  put('stoneLight', octPrism(0.58, 0.62, 0.07, 0.31));
  put('gold', octPrism(0.48, 0.52, 0.08, 0.36));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    put('gold', new THREE.OctahedronGeometry(0.07, 0), [Math.cos(a) * 0.5, 0.27, Math.sin(a) * 0.5], [0, 0, 0], [1, 1.2, 0.8]);
  }

  // —— 下摆甲裙 ——
  put('stone', octLathe([[0.45, 0.42], [0.4, 0.62], [0.33, 0.9], [0.36, 0.98]], 8));
  put('gold', octPrism(0.395, 0.42, 0.085, 0.94));
  // 前垂布 + 徽记
  put(
    'cloth',
    clothPanelGeometry(0.34, 0.6, { segX: 3, segY: 6, notch: 0.08, wave: 0.025, billow: 0.075, taper: 0.08 }),
    [0, 0.94, 0.35],
    [-0.06, 0, 0],
  );
  put('gold', emblemGeometry('diamond'), [0, 0.65, 0.47], [0, 0, 0], 0.16);

  // —— 胸甲 ——
  put('stoneLight', octPrism(0.34, 0.4, 0.2, 0.98));
  put('stoneLight', octPrism(0.38, 0.34, 0.42, 1.12));
  put('gold', octPrism(0.4, 0.4, 0.06, 1.4));
  put('gold', new THREE.OctahedronGeometry(0.15, 0), [0, 1.34, 0.33], [0, 0, 0], [1, 1.35, 0.5]);
  put('core', new THREE.OctahedronGeometry(0.07, 0), [0, 1.34, 0.39], [0, 0, 0], [1, 1.4, 0.5]);
  // 肩甲
  for (const s of [-1, 1]) {
    put('stoneLight', new THREE.SphereGeometry(0.22, 10, 8), [s * 0.38, 1.58, 0], [0, 0, 0], [1.05, 0.72, 1.1]);
    put('gold', new THREE.TorusGeometry(0.2, 0.035, 5, 12), [s * 0.38, 1.54, 0], [Math.PI / 2, 0, 0], [1, 1, 1]);
    put('gold', new THREE.ConeGeometry(0.07, 0.24, 5), [s * 0.5, 1.76, -0.02], [0, 0, -s * 0.42]);
  }

  // —— 头盔与龙角 ——
  put('stoneLight', new THREE.SphereGeometry(0.235, 12, 10), [0, 1.9, 0.02], [0, 0, 0], [0.94, 1.02, 0.96]);
  put('stoneDark', new THREE.BoxGeometry(0.26, 0.2, 0.12), [0, 1.86, 0.16]);
  put('gold', new THREE.BoxGeometry(0.34, 0.075, 0.2), [0, 2.05, 0.1]);
  put('core', new THREE.OctahedronGeometry(0.042, 0), [-0.095, 1.9, 0.235], [0, 0, 0], [1.5, 0.6, 0.5]);
  put('core', new THREE.OctahedronGeometry(0.042, 0), [0.095, 1.9, 0.235], [0, 0, 0], [1.5, 0.6, 0.5]);
  for (const s of [-1, 1]) {
    put(
      'gold',
      taperedTube(
        [
          [s * 0.13, 2.08, 0.02],
          [s * 0.28, 2.26, -0.02],
          [s * 0.34, 2.48, -0.12],
          [s * 0.24, 2.64, -0.2],
        ],
        0.062,
        0.012,
        { tubular: 10, radial: 5 },
      ),
    );
  }
  put('gold', new THREE.ConeGeometry(0.07, 0.32, 5), [0, 2.3, -0.02], [-0.18, 0, 0]);
  put('core', new THREE.OctahedronGeometry(0.06, 0), [0, 2.49, -0.07], [0.2, 0, 0], [0.8, 1.5, 0.8]);

  // —— 左臂垂于身侧 ——
  put(
    'stoneDark',
    taperedTube(
      [
        [-0.4, 1.56, 0.04],
        [-0.5, 1.3, 0.08],
        [-0.5, 1.08, 0.16],
        [-0.46, 0.96, 0.22],
      ],
      0.11,
      0.08,
      { tubular: 8, radial: 6 },
    ),
  );
  put('gold', new THREE.SphereGeometry(0.1, 8, 6), [-0.46, 0.94, 0.23]);

  // —— 右臂持戟 ——
  put(
    'stoneDark',
    taperedTube(
      [
        [0.4, 1.56, 0.02],
        [0.55, 1.38, 0.1],
        [0.56, 1.2, 0.22],
        [0.52, 1.12, 0.28],
      ],
      0.11,
      0.08,
      { tubular: 8, radial: 6 },
    ),
  );
  put('gold', new THREE.SphereGeometry(0.1, 8, 6), [0.52, 1.1, 0.29]);
  // 戟杆
  put('goldDark', new THREE.CylinderGeometry(0.034, 0.042, 2.36, 8), [0.54, 1.72, 0.3]);
  put('gold', octPrism(0.075, 0.06, 0.12, 2.86).translate(0, 0, 0), [0.54, 0, 0.3]);
  put('gold', new THREE.CylinderGeometry(0.07, 0.05, 0.08, 8), [0.54, 0.56, 0.3]);
  // 戟头：水晶刃 + 月牙侧刃
  put('core', centeredCrystal(0.105, 0.56, 5), [0.54, 3.1, 0.3], [0, 0, 0.02]);
  put('gold', new THREE.ConeGeometry(0.085, 0.36, 5), [0.7, 2.86, 0.3], [0, 0, -0.95]);
  put('gold', new THREE.ConeGeometry(0.065, 0.28, 5), [0.38, 2.86, 0.3], [0, 0, 0.95]);
  // 小旗
  put(
    'cloth',
    clothPanelGeometry(0.3, 0.34, { segX: 2, segY: 4, point: 0.08, taper: 0.35, wave: 0.015, billow: 0.04 }),
    [0.58, 2.8, 0.3],
    [0, 0, 0],
  );
}

/* -------------------------------------------------------------------------- */
/* Tier 1 · 外塔「哨戒塔」                                                     */
/* -------------------------------------------------------------------------- */

function tier1(): TowerBlueprint {
  return {
    height: 5.42,
    radius: 2.5,
    coreY: 4.62,
    core: {
      radius: 0.36,
      height: 1.16,
      sides: 6,
      satellites: [
        { pos: [0.42, 0.2, 0.1], radius: 0.11, height: 0.44, rot: [0.2, 0.3, 0.3] },
        { pos: [-0.38, -0.28, 0.16], radius: 0.09, height: 0.36, rot: [-0.3, 0.2, -0.35] },
        { pos: [0.05, 0.62, -0.18], radius: 0.08, height: 0.32, rot: [0.35, 0.1, 0.2] },
      ],
    },
    auraScale: 0.72,
    halo: [
      { radius: 0.7, tube: 0.05, tilt: [Math.PI / 2 - 0.42, 0, 0.15], speed: 0.7, studs: 8 },
      { radius: 0.5, tube: 0.032, tilt: [0.72, 0.32, 0.4], speed: -0.95, studs: 5, phase: 0.6 },
    ],
    orbit: { radius: 0.86, count: 4, shardRadius: 0.075, shardHeight: 0.36, yJitter: 0.36, tilt: 0.2 },
    upperPivotY: 1.86,
    fallDir: [-0.82, 0.57],
    fallAngle: 1.25,
    fallDrop: 1.05,
    fallSlide: 0.6,
    ground: { radius: 2.86, glyphs: 8, style: 1, ticks: 8, glyphScale: 0.3 },
    banners: [0, 1, 2, 3].map((i) => ({
      theta: (i / 4) * TAU,
      radius: 1.46,
      topY: 4.03,
      width: 0.5,
      height: 1.14,
      notch: 0.15,
      emblem: 'diamond' as const,
      phase: i * 1.37,
    })),
    debris: [
      { kind: 'stoneLight', size: 0.19, start: [0.55, 4.25, 0.35], vel: [1.6, 1.0, 1.1], spin: [3.1, 1.7, 2.2], delay: 0.38, seed: 1 },
      { kind: 'stone', size: 0.2, start: [-0.5, 3.95, -0.25], vel: [-1.5, 1.1, -1.0], spin: [2.2, 3.4, 1.1], delay: 0.46, seed: 2 },
      { kind: 'gold', size: 0.2, start: [0.15, 4.45, 0.5], vel: [0.9, 1.8, 1.5], spin: [4.0, 2.5, 1.3], delay: 0.32, seed: 3 },
      { kind: 'crystal', size: 0.15, start: [-0.1, 4.6, 0.45], vel: [1.4, 1.4, 1.6], spin: [2.5, 2.0, 3.2], delay: 0.42, seed: 4 },
    ],
    cracks: {
      mid: [
        { theta: 0, radius: 1.63, y: 0.56, length: 0.44, width: 0.04, seed: 3 },
        { theta: Math.PI * 0.75, radius: 1.235, y: 1.08, length: 0.56, width: 0.036, seed: 7 },
      ],
      heavy: [
        { theta: Math.PI / 2, radius: 1.72, y: 0.5, length: 0.5, width: 0.046, seed: 11 },
        { theta: Math.PI / 4, radius: 1.24, y: 1.14, length: 0.6, width: 0.04, seed: 13 },
      ],
    },
    shockRadius: 1.9,
    buildBase(B) {
      // —— 两级台基 ——
      addStep(B, 2.34, 2.46, 0, 0.22, 'stone', 'stoneLight');
      addStep(B, 1.96, 2.1, 0.2, 0.22, 'stoneLight', 'stone');
      // 台基金钉
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i / 8) * TAU;
        B.add('gold', new THREE.OctahedronGeometry(0.08, 0), {
          pos: [Math.sin(a) * 2.2, 0.27, Math.cos(a) * 2.2],
          rot: [0, a, 0],
          scale: [1, 0.7, 1],
        });
      }
      // —— 塔座 ——
      B.add('stone', octPrism(1.64, 1.8, 0.62, 0.42));
      B.add('gold', octPrism(1.83, 1.86, 0.1, 0.42));
      B.add('gold', octPrism(1.65, 1.69, 0.11, 0.94));
      // 八角金棱
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i / 8) * TAU;
        B.add('goldDark', new THREE.BoxGeometry(0.085, 0.42, 0.075), { matrix: facingMatrix(a, 1.75, 0.74) });
      }
      // 四面主符文
      addFaceGlyphs(B, 4, 1.63, 0.74, 0.28, { offset: 3 });
      // —— 四扶壁（对角） ——
      for (let i = 0; i < 4; i++) {
        addButtress(B, Math.PI / 4 + (i / 4) * TAU, 1.28, 0, 1.96, 1.24, 0.46);
      }
      // —— 下段鼓身（断裂线以下保留为塔墩） ——
      B.add('stone', octPrism(1.2, 1.34, 0.78, 1.04));
      B.add('gold', octPrism(1.25, 1.28, 0.1, 1.79));
      // 四盏符灯（台基上）
      for (let i = 0; i < 4; i++) {
        addLantern(B, Math.PI / 4 + (i / 4) * TAU, 2.16, 0.225, 0.92);
      }
    },
    buildUpper(B) {
      // —— 断裂线以上的符文带与主锥身 ——
      // —— 符文带 ——
      addRuneBand(B, 1.1, 1.9, 0.52, 0.25, { offset: 1 });
      // —— 主锥身 ——
      B.add(
        'stone',
        octLathe([
          [1.08, 2.42],
          [1.02, 2.72],
          [0.94, 3.18],
          [0.87, 3.62],
          [0.9, 3.78],
        ]),
      );
      B.add('gold', octPrism(1.015, 1.035, 0.06, 2.87));
      B.add('gold', octPrism(0.95, 0.975, 0.12, 3.68));
      // 锥身斜向符文与金钉
      addFaceGlyphs(B, 4, 0.9, 3.04, 0.22, { start: Math.PI / 4, offset: 2 });
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + (i / 4) * TAU;
        B.add('gold', new THREE.OctahedronGeometry(0.065, 0), { matrix: facingMatrix(a, 0.965, 2.72, { scale: [1, 1.5, 0.6] }) });
      }
      // 锥身四面的金色垂饰
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU;
        B.add('gold', new THREE.OctahedronGeometry(0.09, 0), {
          matrix: facingMatrix(a, 0.99, 3.06, { scale: [1, 1.8, 0.55] }),
        });
        B.add('rune', new THREE.OctahedronGeometry(0.05, 0), {
          matrix: facingMatrix(a, 1.005, 3.06, { scale: [1, 1.8, 0.6] }),
        });
      }
      // —— 露台 ——
      B.add('stoneLight', octPrism(1.36, 1.02, 0.22, 3.78));
      B.add('gold', octRing(1.28, 1.42, 4.0, 4.09));
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i / 8) * TAU;
        B.add('goldDark', new THREE.BoxGeometry(0.15, 0.17, 0.28), { matrix: facingMatrix(a, 1.22, 3.85) });
        // 垛口
        B.add('stoneLight', new THREE.BoxGeometry(0.3, 0.24, 0.18), { matrix: facingMatrix(a, 1.29, 4.19) });
        B.add('gold', new THREE.BoxGeometry(0.34, 0.05, 0.22), { matrix: facingMatrix(a, 1.29, 4.33) });
        B.add('core', new THREE.OctahedronGeometry(0.055, 0), { matrix: facingMatrix(a, 1.29, 4.42, { scale: [0.85, 1.45, 0.85] }) });
      }
      // —— 四爪托冠 ——
      for (let i = 0; i < 4; i++) {
        const theta = Math.PI / 4 + (i / 4) * TAU;
        B.add('goldDark', octPrism(0.15, 0.19, 0.18, 0), { matrix: facingMatrix(theta, 0.86, 4.03) });
        const put = localAdder(B, radialXMatrix(theta, 0, 0));
        put(
          'gold',
          taperedTube(
            [
              [0.84, 4.1, 0],
              [1.1, 4.44, 0],
              [1.2, 4.82, 0],
              [1.06, 5.1, 0],
              [0.78, 5.22, 0],
            ],
            0.115,
            0.028,
            { tubular: 14, radial: 5 },
          ),
        );
        put('gold', new THREE.TorusGeometry(0.085, 0.03, 5, 10), [0.94, 4.32, 0], [0, 0, 0.1], [1, 1, 1.65]);
        put('gold', new THREE.TorusGeometry(0.1, 0.032, 5, 10), [0.95, 4.34, 0], [0, 0, 0], [1, 1, 1.6]);
        B.add('core', new THREE.OctahedronGeometry(0.07, 0), {
          pos: [Math.sin(theta) * 0.76, 5.25, Math.cos(theta) * 0.76],
          scale: [0.85, 1.5, 0.85],
        });
      }
      // 背后的两枚小旗（静态）
      addStaticPennant(B, Math.PI, 0.96, 4.95, 0.34, 0.5, 'cloth');
      addStaticPennant(B, Math.PI * 0.62, 1.02, 4.86, 0.28, 0.42, 'clothDark');
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Tier 2 · 内塔「镇魂塔」                                                     */
/* -------------------------------------------------------------------------- */

function tier2(): TowerBlueprint {
  return {
    height: 6.7,
    radius: 2.9,
    coreY: 5.62,
    core: {
      radius: 0.46,
      height: 1.44,
      sides: 6,
      satellites: [
        { pos: [0.56, 0.22, 0.12], radius: 0.13, height: 0.5, rot: [0.2, 0.3, 0.35] },
        { pos: [-0.52, -0.3, 0.18], radius: 0.11, height: 0.44, rot: [-0.3, 0.2, -0.35] },
        { pos: [0.1, 0.68, -0.2], radius: 0.09, height: 0.36, rot: [0.35, 0.1, 0.2] },
      ],
    },
    auraScale: 0.94,
    halo: [
      { radius: 0.98, tube: 0.058, tilt: [Math.PI / 2 - 0.42, 0.25, 0], speed: 0.62, studs: 8 },
      { radius: 0.76, tube: 0.042, tilt: [0.95, 0.3, 0.35], speed: -0.86, studs: 6, phase: 1.2 },
    ],
    orbit: { radius: 0.98, count: 5, shardRadius: 0.095, shardHeight: 0.42, yJitter: 0.42, tilt: 0.24 },
    upperPivotY: 1.94,
    fallDir: [0.84, -0.54],
    fallAngle: 1.24,
    fallDrop: 1.12,
    fallSlide: 0.68,
    ground: { radius: 3.38, glyphs: 12, style: 1, ticks: 12, glyphScale: 0.3 },
    banners: [0, 1, 2, 3].map((i) => ({
      theta: (i / 4) * TAU,
      radius: 1.93,
      topY: 3.66,
      width: 0.62,
      height: 1.55,
      notch: 0.2,
      emblem: 'star' as const,
      phase: i * 1.31 + 0.4,
    })),
    debris: [
      { kind: 'stoneLight', size: 0.22, start: [0.6, 5.2, 0.35], vel: [1.7, 1.1, 1.2], spin: [3.1, 1.7, 2.2], delay: 0.4, seed: 11 },
      { kind: 'stone', size: 0.24, start: [-0.55, 4.9, -0.3], vel: [-1.6, 1.2, -1.1], spin: [2.2, 3.4, 1.1], delay: 0.48, seed: 12 },
      { kind: 'stoneLight', size: 0.18, start: [0.25, 5.6, 0.6], vel: [1.3, 1.5, 1.6], spin: [1.8, 2.7, 3.1], delay: 0.36, seed: 13 },
      { kind: 'gold', size: 0.24, start: [0.1, 5.6, 0.5], vel: [0.9, 1.9, 1.6], spin: [4.0, 2.5, 1.3], delay: 0.34, seed: 14 },
      { kind: 'crystal', size: 0.18, start: [-0.15, 5.7, 0.5], vel: [1.3, 1.6, 1.9], spin: [2.5, 2.0, 3.2], delay: 0.46, seed: 15 },
    ],
    cracks: {
      mid: [
        { theta: 0, radius: 1.86, y: 0.72, length: 0.5, width: 0.042, seed: 5 },
        { theta: Math.PI * 0.75, radius: 1.52, y: 1.46, length: 0.42, width: 0.036, seed: 9 },
        { theta: Math.PI / 2, radius: 1.86, y: 1.04, length: 0.3, width: 0.034, seed: 15 },
      ],
      heavy: [
        { theta: Math.PI, radius: 1.86, y: 0.72, length: 0.56, width: 0.05, seed: 17 },
        { theta: Math.PI / 4, radius: 1.52, y: 1.46, length: 0.46, width: 0.044, seed: 19 },
      ],
    },
    shockRadius: 2.45,
    buildBase(B) {
      // —— 三级台基 ——
      addStep(B, 2.76, 2.88, 0, 0.22, 'stone', 'stoneLight');
      addStep(B, 2.42, 2.56, 0.2, 0.22, 'stoneLight', 'stone');
      addStep(B, 2.08, 2.2, 0.4, 0.22, 'stone', 'stoneLight');
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i / 8) * TAU;
        B.add('gold', new THREE.OctahedronGeometry(0.09, 0), {
          pos: [Math.sin(a) * 2.64, 0.285, Math.cos(a) * 2.64],
          rot: [0, a, 0],
          scale: [1, 0.75, 1],
        });
      }
      // 台基侧面的小符文
      addFaceGlyphs(B, 8, 2.376, 0.335, 0.2, { offset: 2 });
      // —— 塔座 ——
      B.add('stone', octPrism(1.88, 2.04, 0.76, 0.62));
      B.add('gold', octPrism(2.08, 2.11, 0.11, 0.62));
      B.add('gold', octPrism(1.91, 1.95, 0.12, 1.28));
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i / 8) * TAU;
        B.add('goldDark', new THREE.BoxGeometry(0.09, 0.5, 0.075), { matrix: facingMatrix(a, 2.02, 0.97) });
      }
      addFaceGlyphs(B, 4, 1.875, 0.96, 0.34, { offset: 2 });
      // —— 四火盆（台基上） ——
      for (let i = 0; i < 4; i++) {
        addBrazier(B, (i / 4) * TAU, 2.63, 0.225, 0.82);
      }
      // —— 八扶壁 ——
      for (let i = 0; i < 8; i++) {
        addButtress(B, Math.PI / 8 + (i / 8) * TAU, 1.32, 0.2, 2.62, 1.36, 0.46);
      }
      // —— 下段鼓身（断裂线以下塔墩） ——
      B.add('stone', octPrism(1.46, 1.64, 0.54, 1.38));
      B.add('gold', octPrism(1.5, 1.54, 0.1, 1.84));
      addFaceGlyphs(B, 4, 1.5, 1.63, 0.22, { offset: 1 });
    },
    buildUpper(B) {
      // —— 符文带 ——
      addRuneBand(B, 1.56, 1.96, 0.46, 0.27, { offset: 3 });
      // —— 主塔身 ——
      B.add(
        'stone',
        octLathe([
          [1.55, 1.96],
          [1.5, 2.24],
          [1.4, 2.64],
          [1.29, 3.02],
          [1.25, 3.28],
        ]),
      );
      B.add('gold', octPrism(1.44, 1.47, 0.07, 2.46));
      B.add('gold', octPrism(1.335, 1.36, 0.07, 2.84));
      B.add('gold', octPrism(1.29, 1.32, 0.13, 3.16));
      // 四面菱形晶徽
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU;
        B.add('gold', new THREE.OctahedronGeometry(0.22, 0), { matrix: facingMatrix(a, 1.345, 2.68, { scale: [1, 1.35, 0.5] }) });
        B.add('crystal', new THREE.OctahedronGeometry(0.11, 0), { matrix: facingMatrix(a, 1.4, 2.68, { scale: [1, 1.45, 0.55] }) });
      }
      // 转角贴柱
      addCornerColumns(B, {
        count: 8,
        startAngle: Math.PI / 8,
        yBottom: 2.56,
        yTop: 3.16,
        rBottom: 1.45,
        rTop: 1.29,
        radiusBottom: 0.14,
        radiusTop: 0.12,
        key: 'stoneLight',
      });
      // —— 露台 ——
      B.add('stoneLight', octPrism(1.84, 1.26, 0.3, 3.28));
      B.add('gold', octRing(1.7, 1.9, 3.58, 3.69));
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i / 8) * TAU;
        B.add('goldDark', new THREE.BoxGeometry(0.17, 0.18, 0.32), { matrix: facingMatrix(a, 1.62, 3.44) });
        B.add('stoneLight', new THREE.BoxGeometry(0.36, 0.28, 0.2), { matrix: facingMatrix(a, 1.72, 3.83) });
        B.add('gold', new THREE.BoxGeometry(0.4, 0.06, 0.24), { matrix: facingMatrix(a, 1.72, 3.99) });
        B.add('core', new THREE.OctahedronGeometry(0.052, 0), { matrix: facingMatrix(a, 1.72, 4.075, { scale: [0.85, 1.4, 0.85] }) });
      }
      // —— 四角灯楼 ——
      for (let i = 0; i < 4; i++) {
        const put = localAdder(B, facingMatrix(Math.PI / 4 + (i / 4) * TAU, 1.62, 3.64));
        put('stoneDark', octPrism(0.34, 0.42, 0.18, 0));
        put('gold', octPrism(0.36, 0.38, 0.07, 0.15));
        put('stoneLight', octPrism(0.26, 0.32, 0.48, 0.2));
        put('gold', octPrism(0.3, 0.32, 0.07, 0.62));
        put('rune', new THREE.BoxGeometry(0.08, 0.2, 0.03), [0, 0.43, 0.3]);
        put('rune', new THREE.BoxGeometry(0.03, 0.2, 0.08), [0.28, 0.43, 0]);
        put('rune', new THREE.BoxGeometry(0.03, 0.2, 0.08), [-0.28, 0.43, 0]);
        put('goldDark', new THREE.BoxGeometry(0.12, 0.025, 0.045), [0, 0.55, 0.3]);
        put('gold', octPrism(0.47, 0.48, 0.06, 0.68));
        put('stoneDark', octLathe([[0.44, 0.68], [0.36, 0.78], [0.18, 1.0], [0.05, 1.14], [0.02, 1.17]], 8));
        put('gold', new THREE.OctahedronGeometry(0.075, 0), [0, 1.22, 0], [0, 0, 0], [1, 1.4, 1]);
        put('core', centeredCrystal(0.085, 0.36, 5), [0, 1.4, 0]);
      }
      // —— 上层灯身 ——
      B.add(
        'stone',
        octLathe([
          [1.06, 3.62],
          [1.0, 3.9],
          [0.92, 4.34],
          [0.86, 4.72],
          [0.9, 4.9],
        ]),
      );
      B.add('gold', octPrism(1.07, 1.1, 0.1, 3.7));
      B.add('gold', octPrism(0.91, 0.935, 0.09, 4.66));
      B.add('gold', octPrism(0.92, 0.94, 0.1, 4.84));
      // 四面尖拱窗 + 斜向符文
      for (let i = 0; i < 4; i++) addLancetWindow(B, (i / 4) * TAU, 0.88, 3.94, 0.46, 0.7);
      addFaceGlyphs(B, 4, 0.905, 4.25, 0.28, { start: Math.PI / 4, offset: 1 });
      addCornerColumns(B, {
        count: 8,
        startAngle: Math.PI / 8,
        yBottom: 3.74,
        yTop: 4.84,
        rBottom: 1.02,
        rTop: 0.9,
        radiusBottom: 0.09,
        radiusTop: 0.075,
        key: 'stoneLight',
      });
      // —— 冠座 / 垛口 ——
      B.add('stoneLight', octPrism(1.3, 0.88, 0.24, 4.9));
      B.add('gold', octPrism(1.36, 1.36, 0.09, 5.1));
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i / 8) * TAU;
        B.add('stoneLight', new THREE.BoxGeometry(0.28, 0.22, 0.16), { matrix: facingMatrix(a, 1.18, 5.25) });
        B.add('gold', new THREE.BoxGeometry(0.32, 0.055, 0.2), { matrix: facingMatrix(a, 1.18, 5.39) });
        B.add('core', new THREE.OctahedronGeometry(0.052, 0), { matrix: facingMatrix(a, 1.18, 5.47, { scale: [0.85, 1.45, 0.85] }) });
      }
      // —— 环抱式八爪冠冕（长短相间） ——
      for (let i = 0; i < 8; i++) {
        const theta = (i / 8) * TAU;
        const isLong = i % 2 === 0;
        B.add('goldDark', octPrism(0.13, 0.16, 0.16, 0), { matrix: facingMatrix(theta, 0.95, 5.06) });
        const put = localAdder(B, radialXMatrix(theta, 0, 0));
        if (isLong) {
          put(
            'gold',
            taperedTube(
              [
                [0.94, 5.12, 0],
                [1.2, 5.46, 0],
                [1.36, 5.86, 0],
                [1.32, 6.16, 0],
              [1.08, 6.4, 0],
              [0.84, 6.5, 0],
            ],
            0.105,
            0.026,
            { tubular: 15, radial: 5 },
            ),
          );
          put('gold', new THREE.TorusGeometry(0.085, 0.03, 5, 10), [1.02, 6.02, 0], [0, 0, 0.1], [1, 1, 1.7]);
        } else {
          put(
            'gold',
            taperedTube(
              [
                [0.94, 5.12, 0],
                [1.14, 5.38, 0],
                [1.25, 5.66, 0],
              [1.17, 5.88, 0],
              [0.96, 6.0, 0],
            ],
            0.085,
            0.022,
            { tubular: 12, radial: 5 },
            ),
          );
        }
        const tipR = isLong ? 0.82 : 0.94;
        const tipY = isLong ? 6.54 : 6.04;
        B.add('core', new THREE.OctahedronGeometry(isLong ? 0.062 : 0.05, 0), {
          pos: [Math.sin(theta) * tipR, tipY, Math.cos(theta) * tipR],
          rot: [0.4, theta, 0.2],
          scale: [0.85, 1.55, 0.85],
        });
      }
      // —— 冠上静态小旗 ——
      for (let i = 0; i < 4; i++) {
        addStaticPennant(B, (i / 4) * TAU, 1.34, 6.12, 0.32, 0.6, i % 2 === 0 ? 'cloth' : 'clothDark');
      }
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Tier 3 · 高地塔「天穹圣塔」                                                 */
/* -------------------------------------------------------------------------- */

function tier3(): TowerBlueprint {
  return {
    height: 8.0,
    radius: 3.18,
    coreY: 6.98,
    core: {
      radius: 0.52,
      height: 1.5,
      sides: 6,
      satellites: [
        { pos: [0.8, 0.18, 0.14], radius: 0.14, height: 0.56, rot: [0.2, 0.3, 0.35] },
        { pos: [-0.74, -0.24, 0.2], radius: 0.12, height: 0.48, rot: [-0.3, 0.2, -0.35] },
        { pos: [0.12, 0.74, -0.22], radius: 0.1, height: 0.4, rot: [0.35, 0.1, 0.2] },
      ],
    },
    auraScale: 1.08,
    halo: [
      { radius: 1.38, tube: 0.07, tilt: [Math.PI / 2 - 0.34, 0, 0.1], speed: 0.46, studs: 10 },
      { radius: 1.12, tube: 0.055, tilt: [Math.PI / 2 - 0.82, 0.45, 0.25], speed: -0.7, studs: 8, phase: 0.8 },
      { radius: 0.9, tube: 0.045, tilt: [0.55, 0.5, 0.2], speed: 0.94, studs: 7, phase: 1.7 },
    ],
    orbit: { radius: 1.36, count: 6, shardRadius: 0.105, shardHeight: 0.48, yJitter: 0.48, tilt: 0.22 },
    upperPivotY: 3.24,
    fallDir: [-0.68, 0.73],
    fallAngle: 1.22,
    fallDrop: 1.5,
    fallSlide: 0.85,
    ground: { radius: 3.62, glyphs: 16, style: 2, ticks: 16, glyphScale: 0.32 },
    banners: [0, 1, 2, 3].map((i) => ({
      theta: (i / 4) * TAU,
      radius: 2.4,
      topY: 3.72,
      width: 0.72,
      height: 1.85,
      notch: 0.24,
      emblem: 'sun' as const,
      phase: i * 1.23 + 0.7,
    })),
    debris: [
      { kind: 'stoneLight', size: 0.26, start: [0.65, 7.1, 0.4], vel: [1.9, 1.1, 1.2], spin: [3.1, 1.7, 2.2], delay: 0.45, seed: 21 },
      { kind: 'stone', size: 0.3, start: [-0.6, 6.7, -0.35], vel: [-1.8, 1.3, -1.2], spin: [2.2, 3.1, 1.3], delay: 0.55, seed: 22 },
      { kind: 'stoneLight', size: 0.24, start: [0.25, 6.4, -0.55], vel: [0.8, 1.6, -1.4], spin: [1.8, 2.4, 2.9], delay: 0.5, seed: 23 },
      { kind: 'stoneLight', size: 0.2, start: [0.8, 6.6, 0.1], vel: [2.4, 1.4, 0.4], spin: [2.8, 1.2, 2.1], delay: 0.58, seed: 24 },
      { kind: 'gold', size: 0.3, start: [0.1, 7.0, 0.55], vel: [0.9, 1.9, 1.8], spin: [4.0, 2.5, 1.3], delay: 0.4, seed: 25 },
      { kind: 'crystal', size: 0.24, start: [-0.2, 7.1, 0.55], vel: [1.2, 1.8, 2.0], spin: [2.5, 2.0, 3.2], delay: 0.5, seed: 26 },
      { kind: 'crystal', size: 0.17, start: [0.3, 6.9, 0.6], vel: [2.2, 1.3, 2.1], spin: [3.0, 1.7, 2.4], delay: 0.56, seed: 27 },
    ],
    cracks: {
      mid: [
        { theta: 0, radius: 1.85, y: 0.88, length: 0.46, width: 0.042, seed: 31 },
        { theta: Math.PI, radius: 1.85, y: 0.9, length: 0.4, width: 0.038, seed: 32 },
        { theta: Math.PI * 0.75, radius: 1.37, y: 2.56, length: 0.32, width: 0.036, seed: 33, rx: -0.16 },
      ],
      heavy: [
        { theta: Math.PI / 2, radius: 1.87, y: 0.84, length: 0.58, width: 0.05, seed: 35 },
        { theta: Math.PI / 4, radius: 1.37, y: 2.52, length: 0.38, width: 0.042, seed: 37, rx: -0.16 },
      ],
    },
    shockRadius: 3.0,
    buildBase(B) {
      // —— 四层台基 ——
      addStep(B, 3.1, 3.24, 0, 0.22, 'stone', 'stoneLight');
      addStep(B, 2.76, 2.92, 0.2, 0.24, 'stoneLight', 'stone');
      addStep(B, 2.42, 2.58, 0.42, 0.24, 'stone', 'stoneLight');
      addStep(B, 2.06, 2.2, 0.64, 0.22, 'stoneLight', 'stone');
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i / 8) * TAU;
        B.add('gold', new THREE.OctahedronGeometry(0.09, 0), {
          pos: [Math.sin(a) * 2.97, 0.29, Math.cos(a) * 2.97],
          rot: [0, a, 0],
          scale: [1, 0.75, 1],
        });
        B.add('gold', new THREE.OctahedronGeometry(0.07, 0), {
          pos: [Math.sin(a) * 2.36, 0.61, Math.cos(a) * 2.36],
          rot: [0, a, 0],
          scale: [1, 0.75, 1],
        });
      }
      // —— 四向石阶 ——
      const treads: [number, number, number, number][] = [
        [3.03, 0.36, 1.08, 0.26],
        [2.77, 0.52, 1.02, 0.26],
        [2.51, 0.68, 0.96, 0.28],
        [2.25, 0.8, 0.9, 0.3],
      ];
      for (let s = 0; s < 4; s++) {
        const put = localAdder(B, facingMatrix((s / 4) * TAU, 0, 0));
        for (const [r, top, w, d] of treads) {
          put('stoneLight', new THREE.BoxGeometry(w, 0.16, d), [0, top - 0.08, r]);
          put('gold', new THREE.BoxGeometry(w * 0.94, 0.03, 0.055), [0, top + 0.012, r + d * 0.42]);
        }
        for (const sgn of [-1, 1]) {
          put('stone', octPrism(0.075, 0.095, 0.36, 0), [sgn * 0.64, 0.22, 3.0]);
          put('gold', new THREE.OctahedronGeometry(0.07, 0), [sgn * 0.64, 0.63, 3.0], [0, 0, 0], [1, 1.3, 1]);
        }
      }
      // —— 四角棱堡 + 守卫石像 ——
      for (let i = 0; i < 4; i++) {
        const theta = Math.PI / 4 + (i / 4) * TAU;
        B.add('stone', octPrism(0.5, 0.6, 0.64, 0), { matrix: facingMatrix(theta, 2.64, 0) });
        B.add('stoneLight', octPrism(0.56, 0.6, 0.09, 0), { matrix: facingMatrix(theta, 2.64, 0.62) });
        B.add('gold', octPrism(0.52, 0.56, 0.08, 0), { matrix: facingMatrix(theta, 2.64, 0.71) });
        addSentinel(B, theta, 2.64, 0.79, 0.88);
      }
      // —— 塔座 ——
      B.add('stone', octPrism(1.78, 2.0, 0.96, 0.86));
      B.add('gold', octPrism(2.06, 2.1, 0.12, 0.86));
      addRuneBand(B, 1.97, 1.0, 0.44, 0.3, { offset: 2 });
      B.add('gold', octPrism(1.82, 1.86, 0.14, 1.68));
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU;
        B.add('gold', new THREE.OctahedronGeometry(0.23, 0), { matrix: facingMatrix(a, 1.76, 1.58, { scale: [1, 1.3, 0.5] }) });
        B.add('crystal', new THREE.OctahedronGeometry(0.115, 0), { matrix: facingMatrix(a, 1.82, 1.58, { scale: [1, 1.4, 0.55] }) });
      }
      // —— 下段塔身 ——
      B.add(
        'stone',
        octLathe([
          [1.66, 1.82],
          [1.62, 2.08],
          [1.5, 2.52],
          [1.36, 3.04],
          [1.4, 3.24],
        ]),
      );
      B.add('gold', octPrism(1.72, 1.76, 0.12, 1.82));
      addRuneBand(B, 1.64, 1.98, 0.44, 0.3, { offset: 1 });
      B.add('gold', octPrism(1.54, 1.57, 0.08, 2.66));
      B.add('gold', octPrism(1.42, 1.46, 0.12, 3.1));
      // 四面菱形晶徽（避开符文带）
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU;
        B.add('gold', new THREE.OctahedronGeometry(0.25, 0), { matrix: facingMatrix(a, 1.39, 2.86, { scale: [1, 1.3, 0.5] }) });
        B.add('crystal', new THREE.OctahedronGeometry(0.125, 0), { matrix: facingMatrix(a, 1.45, 2.86, { scale: [1, 1.4, 0.55] }) });
      }
      addCornerColumns(B, {
        count: 8,
        startAngle: Math.PI / 8,
        yBottom: 2.56,
        yTop: 3.16,
        rBottom: 1.5,
        rTop: 1.39,
        radiusBottom: 0.15,
        radiusTop: 0.125,
        key: 'stoneLight',
      });
      // —— 八扶壁（斜向） ——
      for (let i = 0; i < 8; i++) {
        addButtress(B, Math.PI / 8 + (i / 8) * TAU, 1.44, 0.44, 2.68, 1.34, 0.5, { bodyKey: 'stone' });
      }
    },
    buildUpper(B) {
      // —— 重檐露台 ——
      B.add('stoneLight', octPrism(2.36, 1.56, 0.36, 3.24));
      B.add('gold', octRing(2.2, 2.44, 3.6, 3.71));
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i / 8) * TAU;
        B.add('goldDark', new THREE.BoxGeometry(0.18, 0.2, 0.36), { matrix: facingMatrix(a, 2.08, 3.42) });
        B.add('stoneLight', new THREE.BoxGeometry(0.46, 0.32, 0.22), { matrix: facingMatrix(a, 2.2, 3.88) });
        B.add('gold', new THREE.BoxGeometry(0.52, 0.07, 0.28), { matrix: facingMatrix(a, 2.2, 4.08) });
        B.add('core', new THREE.OctahedronGeometry(0.08, 0), { matrix: facingMatrix(a, 2.2, 4.19, { scale: [0.85, 1.45, 0.85] }) });
      }
      // —— 四角灯楼（重檐尖顶） ——
      for (let i = 0; i < 4; i++) {
        const put = localAdder(B, facingMatrix(Math.PI / 4 + (i / 4) * TAU, 2.06, 3.68));
        put('stone', octPrism(0.46, 0.56, 0.2, 0));
        put('gold', octPrism(0.52, 0.54, 0.07, 0.14));
        put('stoneLight', octPrism(0.42, 0.5, 0.56, 0.16));
        put('gold', octPrism(0.44, 0.46, 0.08, 0.68));
        put('rune', new THREE.BoxGeometry(0.1, 0.24, 0.03), [0, 0.44, 0.44]);
        put('rune', new THREE.BoxGeometry(0.03, 0.24, 0.1), [0.42, 0.44, 0]);
        put('rune', new THREE.BoxGeometry(0.03, 0.24, 0.1), [-0.42, 0.44, 0]);
        put('goldDark', new THREE.BoxGeometry(0.16, 0.03, 0.05), [0, 0.58, 0.44]);
        put('gold', octPrism(0.6, 0.54, 0.08, 0.74));
        put('stoneDark', octLathe([[0.6, 0.8], [0.52, 0.9], [0.3, 1.12], [0.1, 1.26], [0.04, 1.3]], 8));
        put('gold', octPrism(0.32, 0.26, 0.1, 1.18));
        put('core', centeredCrystal(0.095, 0.44, 5), [0, 1.46, 0]);
        for (let j = 0; j < 4; j++) {
          const a = Math.PI / 4 + (j / 4) * TAU;
          put('gold', new THREE.ConeGeometry(0.05, 0.24, 5), [Math.cos(a) * 0.56, 0.92, Math.sin(a) * 0.56], [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9]);
        }
      }
      // —— 上层塔身 ——
      B.add(
        'stone',
        octLathe([
          [1.4, 3.72],
          [1.34, 4.0],
          [1.24, 4.46],
          [1.12, 5.04],
          [1.04, 5.56],
          [1.08, 5.74],
        ]),
      );
      B.add('gold', octPrism(1.44, 1.47, 0.12, 3.72));
      B.add('gold', octPrism(1.2, 1.22, 0.08, 4.9));
      B.add('gold', octPrism(1.08, 1.12, 0.14, 5.58));
      for (let i = 0; i < 4; i++) addLancetWindow(B, (i / 4) * TAU, 1.15, 4.02, 0.56, 0.94);
      addFaceGlyphs(B, 4, 1.19, 4.44, 0.32, { start: Math.PI / 4, offset: 4 });
      addRuneBand(B, 1.14, 5.12, 0.34, 0.2, { offset: 3 });
      addCornerColumns(B, {
        count: 8,
        startAngle: Math.PI / 8,
        yBottom: 3.8,
        yTop: 5.6,
        rBottom: 1.36,
        rTop: 1.07,
        radiusBottom: 0.13,
        radiusTop: 0.095,
        key: 'stoneLight',
      });
      // —— 八道飞梁（飞扶壁） ——
      for (let i = 0; i < 8; i++) {
        const put = localAdder(B, radialXMatrix(Math.PI / 8 + (i / 8) * TAU, 0, 0));
        put(
          'gold',
          taperedTube(
            [
              [2.3, 3.74, 0],
              [2.1, 4.04, 0],
              [1.78, 4.36, 0],
              [1.46, 4.56, 0],
              [1.26, 4.72, 0],
            ],
            0.07,
            0.03,
            { tubular: 9, radial: 5 },
          ),
        );
      }
      // —— 飞檐大屋顶 ——
      B.add('stoneDark', octLathe([[1.1, 5.74], [1.24, 5.8], [1.62, 5.94], [1.9, 6.0], [2.0, 6.04]], 8));
      B.add('gold', octRing(1.86, 2.06, 6.0, 6.085));
      for (let i = 0; i < 8; i++) {
        const theta = Math.PI / 8 + (i / 8) * TAU;
        const put = localAdder(B, radialXMatrix(theta, 0, 0));
        // 屋脊
        put('gold', taperedTube([[0.66, 5.86, 0], [1.2, 5.93, 0], [1.9, 6.04, 0]], 0.06, 0.028, { tubular: 7, radial: 4 }));
        // 飞檐翘角
        put(
          'gold',
          taperedTube(
            [
              [1.88, 6.02, 0],
              [2.14, 6.05, 0],
              [2.32, 6.14, 0],
              [2.4, 6.3, 0],
            ],
            0.085,
            0.022,
            { tubular: 9, radial: 5 },
          ),
        );
        B.add('core', new THREE.OctahedronGeometry(0.085, 0), {
          pos: [Math.sin(theta) * 2.42, 6.36, Math.cos(theta) * 2.42],
          scale: [0.9, 1.55, 0.9],
        });
      }
      // 檐下静态垂旗（四正向）
      for (let i = 0; i < 4; i++) {
        addStaticPennant(B, (i / 4) * TAU, 2.12, 6.08, 0.38, 0.86, i % 2 === 0 ? 'cloth' : 'clothDark');
      }
      // —— 日冕冠座 ——
      B.add('stone', octPrism(1.12, 0.88, 0.32, 6.06));
      B.add('gold', octPrism(1.06, 1.1, 0.08, 6.04));
      B.add('gold', octPrism(1.0, 1.05, 0.08, 6.33));
      addFaceGlyphs(B, 8, 0.912, 6.21, 0.2, { offset: 2 });
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i / 8) * TAU;
        B.add('stoneLight', new THREE.BoxGeometry(0.25, 0.2, 0.16), { matrix: facingMatrix(a, 0.86, 6.48) });
        B.add('gold', new THREE.BoxGeometry(0.29, 0.055, 0.2), { matrix: facingMatrix(a, 0.86, 6.6) });
      }
      // —— 八道日冕金芒（长短相间） ——
      for (let i = 0; i < 8; i++) {
        const theta = (i / 8) * TAU;
        const isLong = i % 2 === 0;
        B.add('goldDark', octPrism(0.12, 0.16, 0.18, 0), { matrix: facingMatrix(theta, 0.7, 6.3) });
        const put = localAdder(B, radialXMatrix(theta, 0, 0));
        if (isLong) {
          put(
            'gold',
            taperedTube(
              [
                [0.68, 6.36, 0],
                [0.96, 6.64, 0],
                [1.24, 7.04, 0],
                [1.24, 7.42, 0],
                [1.02, 7.68, 0],
                [0.82, 7.76, 0],
              ],
              0.115,
              0.026,
              { tubular: 14, radial: 5 },
            ),
          );
          put('gold', new THREE.TorusGeometry(0.092, 0.032, 5, 10), [1.1, 7.22, 0], [0, 0, 0], [1, 1, 1.6]);
        } else {
          put(
            'gold',
            taperedTube(
              [
                [0.68, 6.36, 0],
                [0.9, 6.58, 0],
                [1.08, 6.9, 0],
                [1.0, 7.16, 0],
                [0.8, 7.28, 0],
              ],
              0.09,
              0.022,
              { tubular: 11, radial: 5 },
            ),
          );
        }
        const tipR = isLong ? 0.8 : 0.78;
        const tipY = isLong ? 7.8 : 7.31;
        B.add('core', new THREE.OctahedronGeometry(isLong ? 0.075 : 0.06, 0), {
          pos: [Math.sin(theta) * tipR, tipY, Math.cos(theta) * tipR],
          rot: [0.45, theta, 0.22],
          scale: [0.85, 1.55, 0.85],
        });
      }
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 装配                                                                        */
/* -------------------------------------------------------------------------- */

function tierBlueprint(tier: 1 | 2 | 3, team: Team): TowerBlueprint {
  void team;
  if (tier === 1) return tier1();
  if (tier === 2) return tier2();
  return tier3();
}

function buildBanner(spec: BannerSpec, mats: TowerMaterials): TowerBannerRig {
  const pivot = new THREE.Group();
  pivot.name = 'banner';
  pivot.position.set(Math.sin(spec.theta) * spec.radius, spec.topY, Math.cos(spec.theta) * spec.radius);
  pivot.rotation.order = 'YXZ';
  pivot.rotation.y = spec.theta;
  const clothKey = spec.cloth === 'dark' ? 'clothDark' : 'cloth';
  const clothGeo = clothPanelGeometry(spec.width, spec.height, {
    segX: 5,
    segY: 12,
    notch: spec.notch ?? 0.15,
    point: spec.point ?? 0,
    wave: 0.07,
    billow: 0.1,
    taper: spec.taper ?? 0.05,
    phase: spec.phase,
  });
  clothGeo.translate(0, -0.02, 0);
  const cloth = new THREE.Mesh(clothGeo, mats[clothKey]);
  cloth.castShadow = true;
  cloth.name = 'banner-cloth';
  pivot.add(cloth);

  const b = new MeshBatch();
  const rodLen = spec.width + 0.32;
  b.add('gold', new THREE.CylinderGeometry(0.032, 0.032, rodLen, 8), { rot: [0, 0, Math.PI / 2] });
  for (const s of [-1, 1]) {
    b.add('gold', new THREE.OctahedronGeometry(0.075, 0), { pos: [s * (rodLen / 2 + 0.03), 0, 0], scale: [1, 1.4, 1] });
  }
  b.add('gold', new THREE.BoxGeometry(spec.width * 0.97, 0.055, 0.035), { pos: [0, -0.085, 0.09] });
  const em = emblemGeometry(spec.emblem ?? 'diamond');
  const es = spec.width * 0.38;
  b.add('gold', em, { pos: [0, -spec.height * 0.43, 0.13], scale: [es, es, 1] });
  b.add('rune', new THREE.OctahedronGeometry(0.05, 0), { pos: [0, -spec.height * 0.43, 0.15], scale: [1, 1.5, 0.6] });
  b.build(pivot, mats);
  return {
    pivot,
    basePos: pivot.position.clone(),
    baseRotY: spec.theta,
    phase: spec.phase,
    length: spec.height,
  };
}

function buildDebris(spec: DebrisSpec, mats: TowerMaterials): TowerDebrisRig {
  const seed = spec.seed ?? 1;
  let geo: THREE.BufferGeometry;
  let material: THREE.Material;
  let restY: number;
  if (spec.kind === 'crystal') {
    geo = centeredCrystal(spec.size * 0.6, spec.size * 2.3, 5);
    geo.rotateZ(hash01(seed) * TAU * 0.4);
    geo = facetedGeometry(geo);
    material = mats.crystal;
    restY = spec.size * 0.18;
  } else if (spec.kind === 'gold') {
    geo = new THREE.TorusGeometry(spec.size, spec.size * 0.32, 6, 10, Math.PI * 1.3);
    geo.rotateZ(hash01(seed) * TAU);
    geo.rotateX(hash01(seed + 7.3) * TAU);
    geo = facetedGeometry(geo);
    material = mats.goldDark;
    restY = spec.size * 0.42;
  } else {
    geo = new THREE.DodecahedronGeometry(spec.size, 0);
    geo.scale(1.15, 0.78, 0.95);
    geo.rotateX(hash01(seed) * TAU);
    geo.rotateY(hash01(seed + 3.1) * TAU);
    geo = facetedGeometry(geo);
    material = spec.kind === 'stone' ? mats.stone : mats.stoneLight;
    restY = spec.size * 0.62;
  }
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(spec.start[0], spec.start[1], spec.start[2]);
  mesh.rotation.set(hash01(seed + 1) * TAU, hash01(seed + 2) * TAU, hash01(seed + 3) * TAU);
  mesh.castShadow = true;
  mesh.visible = false;
  mesh.name = `debris-${spec.kind}`;
  return {
    mesh,
    start: new THREE.Vector3(spec.start[0], spec.start[1], spec.start[2]),
    velocity: new THREE.Vector3(spec.vel[0], spec.vel[1], spec.vel[2]),
    spin: new THREE.Vector3(spec.spin[0], spec.spin[1], spec.spin[2]),
    restY,
    delay: spec.delay,
    euler0: new THREE.Euler(hash01(seed + 5) * TAU, hash01(seed + 6) * TAU, hash01(seed + 7) * TAU),
  };
}

function buildCrackMeshes(specs: CrackSpec[], mats: TowerMaterials, rig: THREE.Group): THREE.Mesh[] {
  if (specs.length === 0) return [];
  const batch = new MeshBatch();
  for (const s of specs) {
    batch.add('ember', crackGeometry(s.length, s.width, s.seed), {
      matrix: facingMatrix(s.theta, s.radius + 0.028, s.y, { rx: s.rx ?? 0 }),
    });
  }
  const meshes = batch.build(rig, { ember: mats.glowEmber }, false);
  for (const m of meshes) {
    m.renderOrder = 3;
  }
  return meshes;
}

export function buildTowerRig(team: Team, tier: 1 | 2 | 3): TowerRig {
  const pack = createTowerMaterialPack(team);
  const mats = pack.mats;
  const bp = tierBlueprint(tier, team);

  const group = new THREE.Group();
  group.name = `tower-${team}-t${tier}`;
  const rig = new THREE.Group();
  rig.name = 'rig';
  group.add(rig);

  // —— 地面法阵 ——
  const groundGeo = groundRuneGeometry({
    radius: bp.ground.radius,
    glyphs: bp.ground.glyphs,
    style: bp.ground.style,
    tickCount: bp.ground.ticks,
    glyphScale: bp.ground.glyphScale,
    y: 0.042,
  });
  const groundRune = new THREE.Mesh(groundGeo, mats.glowRune);
  groundRune.name = 'ground-rune';
  groundRune.renderOrder = 2;
  group.add(groundRune);

  // —— 下层塔身 ——
  const baseBatch = new MeshBatch();
  bp.buildBase(baseBatch);
  baseBatch.build(rig, mats, true);

  // —— 上层塔身（可倾倒） ——
  const upper = new THREE.Group();
  upper.name = 'upper';
  upper.position.set(0, bp.upperPivotY, 0);
  const upperContent = new THREE.Group();
  upperContent.position.set(0, -bp.upperPivotY, 0);
  upper.add(upperContent);
  rig.add(upper);
  const upperBatch = new MeshBatch();
  bp.buildUpper(upperBatch);
  upperBatch.build(upperContent, mats, true);

  // —— 裂纹 ——
  const cracksMid = buildCrackMeshes(bp.cracks.mid, mats, rig);
  const cracksHeavy = buildCrackMeshes(bp.cracks.heavy, mats, rig);

  // —— 悬浮核心 ——
  const core = new THREE.Group();
  core.name = 'core';
  core.position.set(0, bp.coreY, 0);
  rig.add(core);
  const coreBatch = new MeshBatch();
  coreBatch.add('crystal', centeredCrystal(bp.core.radius, bp.core.height, bp.core.sides));
  for (const sat of bp.core.satellites) {
    coreBatch.add('crystal', centeredCrystal(sat.radius, sat.height, 5), {
      pos: sat.pos,
      rot: sat.rot ?? [0, 0, 0],
    });
  }
  coreBatch.build(core, mats);
  const aura = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 9), mats.glowAura);
  aura.name = 'core-aura';
  aura.scale.setScalar(bp.auraScale);
  aura.renderOrder = 4;
  core.add(aura);

  // —— 星环 ——
  const halo = new THREE.Group();
  halo.name = 'halo';
  halo.position.set(0, bp.coreY, 0);
  rig.add(halo);
  const rings: TowerRingRig[] = [];
  for (const rs of bp.halo) {
    const tilt = new THREE.Group();
    tilt.rotation.set(rs.tilt[0], rs.tilt[1], rs.tilt[2]);
    const spin = new THREE.Group();
    tilt.add(spin);
    halo.add(tilt);
    const rb = new MeshBatch();
    rb.add('gold', new THREE.TorusGeometry(rs.radius, rs.tube, 5, 28));
    const studs = rs.studs ?? 8;
    for (let i = 0; i < studs; i++) {
      const a = (i / studs) * TAU;
      rb.add('rune', new THREE.OctahedronGeometry(rs.tube * 1.6, 0), {
        pos: [Math.cos(a) * rs.radius, Math.sin(a) * rs.radius, 0],
        rot: [0, 0, a],
        scale: [1, 1.8, 1],
      });
    }
    rb.build(spin, mats);
    rings.push({ tilt, spin, speed: rs.speed, phase: rs.phase ?? 0 });
  }

  // —— 环绕晶屑 ——
  const orbit = new THREE.Group();
  orbit.name = 'orbit';
  orbit.position.set(0, bp.coreY, 0);
  rig.add(orbit);
  const ob = new MeshBatch();
  for (let i = 0; i < bp.orbit.count; i++) {
    const a = (i / bp.orbit.count) * TAU + 0.35;
    const r = bp.orbit.radius * (0.9 + hash01(i * 3.7 + 1) * 0.26);
    const y = (hash01(i * 5.3 + 2) - 0.5) * bp.orbit.yJitter;
    const s = 0.82 + hash01(i * 2.9 + 5) * 0.4;
    ob.add('crystal', centeredCrystal(bp.orbit.shardRadius * s, bp.orbit.shardHeight * s, 5), {
      pos: [Math.cos(a) * r, y, Math.sin(a) * r],
      rot: [bp.orbit.tilt * Math.sin(i * 2.1), -a, bp.orbit.tilt * Math.cos(i * 1.7)],
      scale: [1, 1.2, 1],
    });
  }
  ob.build(orbit, mats);

  // —— 蓄力/发射特效 ——
  const muzzle = new THREE.Group();
  muzzle.name = 'muzzle';
  muzzle.position.set(0, bp.coreY, 0);
  rig.add(muzzle);
  const chargeOrb = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), mats.core);
  chargeOrb.name = 'charge-orb';
  chargeOrb.visible = false;
  chargeOrb.renderOrder = 6;
  muzzle.add(chargeOrb);
  const flare = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 9), mats.glowFlare);
  flare.name = 'fire-flare';
  flare.visible = false;
  flare.renderOrder = 7;
  muzzle.add(flare);
  const shockRing = new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 5, 36).rotateX(Math.PI / 2), mats.glowFlare);
  shockRing.name = 'shock-ring';
  shockRing.visible = false;
  shockRing.renderOrder = 7;
  muzzle.add(shockRing);

  // —— 旗帜 ——
  const banners = bp.banners.map((spec) => buildBanner(spec, mats));
  for (const b of banners) rig.add(b.pivot);

  // —— 崩塌碎片 ——
  const debris = bp.debris.map((spec) => {
    const d = buildDebris(spec, mats);
    rig.add(d.mesh);
    return d;
  });

  // —— 倾倒参数 ——
  const dir = new THREE.Vector2(bp.fallDir[0], bp.fallDir[1]);
  if (dir.lengthSq() < 1e-6) dir.set(1, 0);
  dir.normalize();
  const fallAxis = new THREE.Vector3(dir.y, 0, -dir.x).normalize();

  const config: TowerRigConfig = {
    tier,
    team,
    height: bp.height,
    radius: bp.radius,
    coreY: bp.coreY,
    coreRadius: bp.core.radius,
    auraScale: bp.auraScale,
    shockRadius: bp.shockRadius,
    upperPivotY: bp.upperPivotY,
    fallAxis,
    fallAngle: bp.fallAngle,
    fallDrop: bp.fallDrop,
    fallSlide: bp.fallSlide,
    seed: hash01(tier * 7.1 + (team === 'blue' ? 1.3 : 5.9)) * 10,
  };

  return {
    group,
    rig,
    upper,
    core,
    aura,
    halo,
    rings,
    orbit,
    muzzle,
    chargeOrb,
    flare,
    shockRing,
    groundRune,
    banners,
    cracksMid,
    cracksHeavy,
    debris,
    materials: pack,
    config,
    triangleCount: countTriangles(group),
  };
}
