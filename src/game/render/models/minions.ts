/**
 * 小兵模型（近战剑士 / 远程星术师 / 攻城星弩战车 / 主宰先锋）—— 原创「星穹军团」系列。
 *
 * ── 坐标 / 朝向约定 ─────────────────────────────────────────────
 *  · 模型以脚底（战车/巨兽为触地中心）为原点，Y 轴向上，+Z 为正面（前进方向）。
 *  · 模型不修改外层 group 的位移与朝向；渲染器直接设置 group.position 与
 *    group.rotation.y。若模拟层 facing 为 f（0 指向 +X、π/2 指向 +Z），
 *    令模型 +Z 朝向目标：group.rotation.y = Math.PI / 2 - f。
 *  · 四类模型均面向 +Z；左侧为 -X、右侧为 +X。
 *
 * ── 造型与规模 ─────────────────────────────────────────────────
 *  · melee  「玄甲剑士」：重甲步兵，鸢盾 + 阔剑 + 羽饰头盔 + 披风+战裙，高约 1.86。
 *  · ranged 「星术师」：兜帽长袍法师，月牙法杖 + 悬浮星晶 + 掌心灵球，高约 2.2（含杖）。
 *  · siege  「星弩战车」：木铁底盘 + 双辐条巨轮 + 回旋弩臂 + 星晶巨矢 + 符文引擎 +
 *            小工匠车组 + 战旗，高约 2.2，带转向/后坐/上弦/装填动画。
 *  · super  「主宰先锋」：龙裔重甲战将，龙首巨盔+双角、胸口星核、巨盾、晶刃巨剑、
 *            龙尾、披风、背旗与环绕晶屑，高约 3.0；由 isSuper=true 触发（与 type 无关）。
 *
 * ── 动画（全部程序化，update 或 playAction 均可驱动）──────────────
 *  · idle：呼吸/悬浮、披风与战袍摆动、星晶脉动、车轮静止、旗帜飘动、晶屑环绕。
 *  · run ：速度来自 state.speed（0..1）：步态/摆臂/披风拖尾；战车车轮滚动、车身起伏；
 *          先锋沉重踏步；法师袍摆飘动。
 *  · attack / cast：前摇蓄力 → hitAt 处命中/发射（近战与先锋出现剑光弧，法师与战车出现
 *          星爆；战车弩臂回弹、箭矢离弦、车身压缩后坐；法师法杖前倾、星晶爆亮）；
 *          支持 duration 覆盖与 state.actionTime 外部计时，也支持 state.charge 蓄力表现。
 *  · hit   ：叠加式受击（不打断攻击）：后仰抖动 + 闪白（flash() 可单独调用）。
 *  · dead  ：向后倾倒、四肢松脱、武器/盾牌垂下；战车侧翻、旗帜垂落；先锋轰然倒地；
 *            地面光环熄灭；随后保持倒地状态（对象池复用时可复位）。
 *  · spawn ：从地面升起并回弹放大（复活/召唤）。
 *  · stunned：失衡摇晃。
 *  · hpPct：低血量时星晶/符文变暗（< 35% 更明显）。
 *
 * ── 实现要点 ───────────────────────────────────────────────────
 *  · 骨架蒙皮（THREE.SkinnedMesh）：每个部位的几何按“单骨骼权重 1”合并，每个材质 1 个
 *    draw call；四类小兵分别为 6–8 个蒙皮网格 + 地面光环 + 特效片（共 8–10 个网格）。
 *  · 几何按 kind 在模块级缓存并在实例间复用（引用计数，最后一个实例 dispose 时释放），
 *    材质/骨架/受击状态按实例独立，因此同屏大量小兵创建/销毁开销很低。
 *  · 不依赖 DOM / 纹理；三角形规模：melee ≈ 3k，ranged ≈ 2.4k，siege ≈ 4k，super ≈ 5k。
 *  · 若 type === 'super'（类型断言传入）或 isSuper 为真，都会返回主宰先锋。
 */
import * as THREE from 'three';
import type { MinionType, Team } from '../../sim/types';
import type { AnimatedModel, ModelAction, ModelUpdate } from './types';
import { createBladeGeometry, createCrystalGeometry } from './materials';
import {
  FlashController,
  MeshBatch,
  SkinnedBatch,
  TAU,
  type BoneSpec,
  type MinionMaterialPack,
  type MinionMaterials,
  type Vec3,
  clamp,
  clamp01,
  clothPanelGeometry,
  createBoneRig,
  createMinionMaterialPack,
  damp,
  easeInQuad,
  easeOutBack,
  easeOutCubic,
  emblemGeometry,
  embossedShape,
  facingMatrix,
  flatGlyphMatrix,
  groundRuneGeometry,
  hash01,
  lerp,
  pulse,
  radialXMatrix,
  runeGlyphGeometry,
  smoothstep,
  taperedTube,
  trsMatrix,
} from './towers/kit';

export type MinionKind = 'melee' | 'ranged' | 'siege' | 'super';

/* -------------------------------------------------------------------------- */
/* 几何小工具                                                                  */
/* -------------------------------------------------------------------------- */

function centeredCrystal(radius: number, height: number, sides = 6): THREE.BufferGeometry {
  return createCrystalGeometry(radius, height, sides).translate(0, -0.36 * height, 0);
}

function geoTriCount(geo: THREE.BufferGeometry): number {
  return Math.floor((geo.index ? geo.index.count : geo.attributes.position.count) / 3);
}

function hTorus(radius: number, tube: number, radial = 5, tubular = 12): THREE.BufferGeometry {
  return new THREE.TorusGeometry(radius, tube, radial, tubular).rotateX(Math.PI / 2);
}

/** 在 SkinnedBatch 的某个局部坐标系里增量添加构件（矩阵 M 由调用方给出）。 */
function localSb(
  sb: SkinnedBatch,
  bone: number,
  matrix: THREE.Matrix4,
): (key: string, geometry: THREE.BufferGeometry, pos?: Vec3, rot?: Vec3, scale?: Vec3 | number) => void {
  const tmp = new THREE.Matrix4();
  return (key, geometry, pos = [0, 0, 0], rot = [0, 0, 0], scale = 1) => {
    tmp.copy(matrix).multiply(trsMatrix(pos, rot, scale));
    sb.add(key, bone, geometry, { matrix: tmp });
  };
}

function shapeFrom(points: [number, number][]): THREE.Shape {
  const s = new THREE.Shape();
  points.forEach(([x, y], i) => (i === 0 ? s.moveTo(x, y) : s.lineTo(x, y)));
  s.closePath();
  return s;
}

/** 骑士鸢盾 / 龙盾轮廓（顶部微拱、底部收尖），中心在原点，宽 w、高 h。 */
function heaterShape(w: number, h: number): THREE.Shape {
  const hw = w / 2;
  const s = new THREE.Shape();
  s.moveTo(-hw, h * 0.42);
  s.quadraticCurveTo(0, h * 0.52, hw, h * 0.42);
  s.lineTo(hw * 1.02, h * 0.1);
  s.quadraticCurveTo(hw * 0.96, -h * 0.28, 0, -h * 0.58);
  s.quadraticCurveTo(-hw * 0.96, -h * 0.28, -hw * 1.02, h * 0.1);
  s.closePath();
  return s;
}

interface ShieldOpts {
  w: number;
  h: number;
  emblem?: 'diamond' | 'star' | 'sun' | 'moon';
  rivets?: boolean;
}

/** 多层盾牌：金边 + 钢胎 + 队伍色盾面 + 金徽 + 发光晶石。局部 XY 平面朝 +Z。 */
function buildShield(sb: SkinnedBatch, bone: number, M: THREE.Matrix4, opts: ShieldOpts): void {
  const put = localSb(sb, bone, M);
  const { w, h } = opts;
  put('gold', embossedShape(heaterShape(w * 1.09, h * 1.07), 0.035, 0.014), [0, 0, -0.05]);
  put('steel', embossedShape(heaterShape(w, h), 0.075, 0.02), [0, 0, -0.005]);
  put('team', embossedShape(heaterShape(w * 0.82, h * 0.84), 0.04, 0.012), [0, h * 0.01, 0.042]);
  put('gold', new THREE.BoxGeometry(w * 0.74, Math.max(0.045, h * 0.055), 0.04), [0, h * 0.33, 0.075]);
  put('gold', new THREE.BoxGeometry(w * 0.46, Math.max(0.04, h * 0.042), 0.04), [0, -h * 0.25, 0.08]);
  const em = emblemGeometry(opts.emblem ?? 'diamond');
  const es = w * 0.44;
  put('gold', em, [0, h * 0.06, 0.09], [0, 0, 0], [es, es, 1]);
  put('glow', new THREE.OctahedronGeometry(w * 0.09, 0), [0, h * 0.06, 0.125], [0, 0, 0], [0.9, 1.35, 0.55]);
  if (opts.rivets !== false) {
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        put('gold', new THREE.OctahedronGeometry(w * 0.048, 0), [sx * w * 0.35, h * (0.06 + sy * 0.25), 0.075], [0, 0, 0], [1.1, 1.1, 0.6]);
      }
    }
  }
}

interface SwordOpts {
  length: number;
  width: number;
  thickness: number;
  guard: number;
  tilt: number;
  hilt?: 'wood' | 'dark';
  great?: boolean;
}

/** 剑：以握持点（hand）为局部原点，剑身沿局部 +Z 前伸并上仰 tilt 角。 */
function addSword(sb: SkinnedBatch, bone: number, hand: Vec3, opts: SwordOpts): void {
  const put = localSb(sb, bone, trsMatrix(hand, [opts.tilt, 0, 0]));
  const great = opts.great === true;
  put(opts.hilt ?? 'wood', new THREE.CylinderGeometry(great ? 0.048 : 0.036, great ? 0.042 : 0.032, great ? 0.42 : 0.3, 8).rotateX(Math.PI / 2), [0, 0, 0.02]);
  for (const z of great ? [-0.1, 0.08] : [-0.08, 0.06, 0.14]) {
    put('gold', new THREE.TorusGeometry(great ? 0.056 : 0.042, 0.016, 4, 8), [0, 0, z]);
  }
  put('gold', new THREE.OctahedronGeometry(great ? 0.105 : 0.062, 0), [0, 0, great ? -0.24 : -0.15], [0, 0, 0], [1, 1, 1.5]);
  // 护手
  put('gold', new THREE.BoxGeometry(opts.guard, great ? 0.11 : 0.068, great ? 0.15 : 0.09), [0, 0, great ? 0.25 : 0.2]);
  for (const s of [-1, 1]) {
    if (great) {
      put(
        'gold',
        taperedTube(
          [
            [s * opts.guard * 0.45, 0, 0.25],
            [s * opts.guard * 0.68, 0.06, 0.17],
            [s * opts.guard * 0.8, 0.2, 0.04],
          ],
          0.058,
          0.016,
          { tubular: 6, radial: 4 },
        ),
      );
    } else {
      put('gold', new THREE.OctahedronGeometry(0.058, 0), [s * opts.guard * 0.52, 0, 0.2], [0, 0, 0], [1, 1.35, 1]);
    }
  }
  put('core', new THREE.OctahedronGeometry(great ? 0.085 : 0.052, 0), [0, 0.04, great ? 0.25 : 0.2], [0, 0, 0], [1, 1.1, 0.6]);
  // 剑身（createBladeGeometry 沿 +Y，转 +90° 后指向 +Z）
  const baseZ = great ? 0.3 : 0.24;
  const blade = createBladeGeometry(opts.length, opts.width, opts.thickness).rotateX(Math.PI / 2).translate(0, 0, baseZ);
  put('blade', blade);
  // 血槽 / 符文线（双面可见）
  for (const sy of [1, -1]) {
    put('glow', new THREE.BoxGeometry(opts.width * 0.115, opts.thickness * 0.35, opts.length * 0.56), [0, sy * opts.thickness * 0.62, baseZ + opts.length * 0.37]);
    if (great) {
      for (let i = 0; i < 3; i++) {
        put('glow', new THREE.OctahedronGeometry(0.06, 0), [0, sy * opts.thickness * 0.55, baseZ + 0.36 + i * 0.46], [0, 0, 0], [1, 0.4, 1.9]);
      }
    }
  }
  if (great) {
    // 剑脊金饰
    put('gold', new THREE.BoxGeometry(opts.width * 0.1, opts.thickness * 0.6, opts.length * 0.2), [0, 0, baseZ + opts.length * 0.12]);
  }
}

/* ------------------------------ 地面光环 / 特效 ------------------------------ */

function addRingBatch(eb: MeshBatch, build: (rb: MeshBatch) => void): void {
  const rb = new MeshBatch();
  build(rb);
  const g = rb.merge('ring');
  if (g) eb.addRaw('ring', g);
}

function addFxBatch(eb: MeshBatch, build: (fb: MeshBatch) => void): void {
  const fb = new MeshBatch();
  build(fb);
  const g = fb.merge('fx');
  if (g) eb.addRaw('fx', g);
}

function addRingCircle(rb: MeshBatch, radius: number, width: number, y: number, segments = 44): void {
  rb.addRaw('ring', new THREE.RingGeometry(radius - width, radius + width, segments, 1).rotateX(-Math.PI / 2).translate(0, y, 0));
}

function addRingArc(rb: MeshBatch, radius: number, width: number, thetaStart: number, thetaLength: number, y: number): void {
  const segs = Math.max(4, Math.ceil((thetaLength / TAU) * 48));
  rb.addRaw(
    'ring',
    new THREE.RingGeometry(radius - width, radius + width, segs, 1, thetaStart, thetaLength).rotateX(-Math.PI / 2).translate(0, y, 0),
  );
}

function addFlatGlyph(rb: MeshBatch, variant: number, theta: number, radius: number, y: number, scale: number): void {
  rb.add('ring', runeGlyphGeometry(variant), { matrix: flatGlyphMatrix(theta, radius, y, scale, 'out') });
}

/** 剑光弧：XZ 平面内、朝 +Z 的弧形刀光（内径 inner、外径 outer、张角 arc）。 */
function slashArcGeometry(inner: number, outer: number, arc: number, segments = 18): THREE.BufferGeometry {
  const mb = new MeshBatch();
  mb.addRaw('fx', new THREE.RingGeometry(inner, outer, segments, 1, -Math.PI / 2 - arc / 2, arc).rotateX(-Math.PI / 2));
  return mb.merge('fx') as THREE.BufferGeometry;
}

/** 星爆：中心环 + 四芒星 + 八向晶屑，用于法术/弩矢发射瞬间。 */
function burstGeometry(): THREE.BufferGeometry {
  const mb = new MeshBatch();
  mb.addRaw('fx', new THREE.RingGeometry(0.14, 0.36, 18, 1).rotateX(-Math.PI / 2));
  mb.addRaw('fx', new THREE.RingGeometry(0.5, 0.55, 24, 1).rotateX(-Math.PI / 2));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    const g = runeGlyphGeometry(4).clone();
    mb.addRaw('fx', g.applyMatrix4(flatGlyphMatrix(a, 0.52, 0, 0.36, 'out')));
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const d = runeGlyphGeometry(0).clone();
    mb.addRaw('fx', d.applyMatrix4(flatGlyphMatrix(a, 0.86, 0, 0.24, 'out')));
  }
  return mb.merge('fx') as THREE.BufferGeometry;
}

/* -------------------------------------------------------------------------- */
/* 骨架定义                                                                    */
/* -------------------------------------------------------------------------- */

interface MinionRigSpec {
  kind: MinionKind;
  bones: BoneSpec[];
  height: number;
  radius: number;
  /** 整体外观缩放（骨骼与蒙皮一起缩放；地面光环不缩放）。 */
  baseScale: number;
  attackDur: number;
  hitAt: number;
  fxPos: Vec3;
  /** 地面光环半径（用于 document / 调试）。 */
  ringRadius: number;
  walkRate: number;
  build: (sb: SkinnedBatch, eb: MeshBatch, b: Record<string, number>) => void;
}

/* ----------------------------- 1. 近战剑士 ----------------------------- */

function buildMelee(sb: SkinnedBatch, eb: MeshBatch, b: Record<string, number>): void {
  const H = b.hips;
  const T = b.torso;
  const HD = b.head;
  const AL = b.armL;
  const AR = b.armR;
  const LL = b.legL;
  const LR = b.legR;
  const C = b.cape;

  // —— 双腿 ——
  for (const [bone, side] of [
    [LL, -1],
    [LR, 1],
  ] as [number, number][]) {
    const x = side * 0.155;
    sb.add('dark', bone, new THREE.CylinderGeometry(0.1, 0.086, 0.3, 6), { pos: [x, 0.56, 0.005] });
    sb.add('steel', bone, new THREE.CylinderGeometry(0.108, 0.092, 0.2, 6), { pos: [x, 0.6, 0.012], scale: [1.06, 1, 1.1] });
    sb.add('gold', bone, new THREE.OctahedronGeometry(0.095, 0), { pos: [x, 0.41, 0.085], scale: [1, 0.95, 0.8] });
    sb.add('steel', bone, new THREE.CylinderGeometry(0.094, 0.074, 0.3, 6), { pos: [x, 0.25, 0.006] });
    sb.add('team', bone, new THREE.BoxGeometry(0.06, 0.21, 0.03), { pos: [x, 0.25, 0.088] });
    sb.add('dark', bone, new THREE.BoxGeometry(0.19, 0.14, 0.3), { pos: [x, 0.078, 0.06] });
    sb.add('steel', bone, new THREE.BoxGeometry(0.205, 0.095, 0.15), { pos: [x, 0.08, 0.18] });
    sb.add('gold', bone, new THREE.BoxGeometry(0.215, 0.045, 0.075), { pos: [x, 0.125, 0.225] });
  }

  // —— 腰胯：骨盆、腰带、战裙、垂布 ——
  sb.add('dark', H, new THREE.CylinderGeometry(0.27, 0.24, 0.22, 8), { pos: [0, 0.82, 0] });
  sb.add('gold', H, new THREE.CylinderGeometry(0.295, 0.305, 0.095, 10), { pos: [0, 0.9, 0] });
  sb.add('gold', H, new THREE.OctahedronGeometry(0.1, 0), { pos: [0, 0.9, 0.29], scale: [1, 1.2, 0.55] });
  sb.add('glow', H, new THREE.OctahedronGeometry(0.055, 0), { pos: [0, 0.9, 0.33], scale: [1, 1.3, 0.6] });
  const putH = localSb(sb, H, new THREE.Matrix4());
  // 前垂布（战袍）
  putH('team', clothPanelGeometry(0.3, 0.5, { segX: 3, segY: 6, notch: 0.09, wave: 0.025, billow: 0.06, taper: 0.05 }), [0, 0.9, 0.27], [0.08, 0, 0]);
  putH('gold', emblemGeometry('diamond'), [0, 0.68, 0.345], [0, 0, 0], [0.15, 0.15, 1]);
  // 侧甲裙（4 片，前后各二）
  for (const theta of [Math.PI * 0.28, Math.PI * 0.72, Math.PI * 1.28, Math.PI * 1.72]) {
    sb.add('steel', H, new THREE.BoxGeometry(0.25, 0.34, 0.06), { matrix: facingMatrix(theta, 0.3, 0.75, { rx: 0.13 }) });
    sb.add('gold', H, new THREE.BoxGeometry(0.26, 0.055, 0.075), { matrix: facingMatrix(theta, 0.345, 0.6, { rx: 0.13 }) });
    sb.add('team', H, new THREE.BoxGeometry(0.07, 0.26, 0.07), { matrix: facingMatrix(theta, 0.33, 0.76, { rx: 0.13 }) });
  }
  // 后垂布
  putH('team', clothPanelGeometry(0.3, 0.46, { segX: 3, segY: 5, notch: 0.1, wave: 0.03, billow: 0.05, taper: 0.06 }), [0, 0.9, -0.27], [-0.08, Math.PI, 0]);

  // —— 胸甲 ——
  sb.add(
    'steel',
    T,
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.27, 0.92),
        new THREE.Vector2(0.32, 1.02),
        new THREE.Vector2(0.35, 1.15),
        new THREE.Vector2(0.33, 1.27),
        new THREE.Vector2(0.24, 1.33),
      ],
      8,
      Math.PI / 8,
      TAU,
    ),
  );
  sb.add('dark', T, new THREE.CylinderGeometry(0.145, 0.17, 0.12, 8), { pos: [0, 1.31, 0.01] });
  sb.add('gold', T, hTorus(0.26, 0.032, 5, 12), { pos: [0, 1.29, 0.01], scale: [1, 1, 0.92] });
  // 胸口金徽 + 星晶
  sb.add('gold', T, new THREE.OctahedronGeometry(0.145, 0), { pos: [0, 1.15, 0.325], scale: [1, 1.25, 0.45] });
  sb.add('glow', T, new THREE.OctahedronGeometry(0.062, 0), { pos: [0, 1.15, 0.37], scale: [1, 1.35, 0.6] });
  // 腹甲金边
  for (const y of [0.98, 1.06]) {
    sb.add('gold', T, hTorus(y === 0.98 ? 0.29 : 0.31, 0.018, 4, 12), { pos: [0, y, 0] });
  }
  // 肩甲（左右各一）：队伍色衬垫 + 钢穹 + 金边 + 尖刺
  for (const s of [-1, 1]) {
    sb.add('team', T, new THREE.SphereGeometry(0.17, 8, 6), { pos: [s * 0.37, 1.18, 0], scale: [1, 0.52, 1.08] });
    sb.add('steel', T, new THREE.SphereGeometry(0.21, 10, 7), { pos: [s * 0.37, 1.24, 0], scale: [1.04, 0.72, 1.12] });
    sb.add('gold', T, hTorus(0.18, 0.03, 5, 12), { pos: [s * 0.37, 1.2, 0], scale: [1.02, 1, 1.1] });
    sb.add('gold', T, new THREE.ConeGeometry(0.055, 0.22, 5), { pos: [s * 0.48, 1.37, -0.02], rot: [0, 0, -s * 0.55] });
    sb.add('gold', T, new THREE.OctahedronGeometry(0.07, 0), { pos: [s * 0.37, 1.335, 0.02], scale: [0.85, 0.55, 0.85] });
  }
  // 背甲护板
  sb.add('steel', T, new THREE.BoxGeometry(0.34, 0.34, 0.08), { pos: [0, 1.16, -0.29], rot: [0.06, 0, 0] });
  sb.add('gold', T, new THREE.BoxGeometry(0.38, 0.055, 0.09), { pos: [0, 1.31, -0.29] });

  // —— 头盔 ——
  sb.add('dark', HD, new THREE.CylinderGeometry(0.1, 0.12, 0.12, 8), { pos: [0, 1.35, 0.02] });
  sb.add('steel', HD, new THREE.SphereGeometry(0.2, 11, 8), { pos: [0, 1.5, 0.02], scale: [0.98, 1.02, 1.02] });
  sb.add('gold', HD, hTorus(0.2, 0.034, 5, 12), { pos: [0, 1.44, 0.02], scale: [1.02, 1, 1.02] });
  sb.add('dark', HD, new THREE.BoxGeometry(0.25, 0.17, 0.12), { pos: [0, 1.43, 0.17] });
  for (const s of [-1, 1]) {
    sb.add('glow', HD, new THREE.BoxGeometry(0.062, 0.026, 0.022), { pos: [s * 0.062, 1.455, 0.236] });
    sb.add('gold', HD, new THREE.BoxGeometry(0.055, 0.17, 0.13), { pos: [s * 0.185, 1.43, 0.1], rot: [0, -s * 0.25, 0] });
    sb.add('gold', HD, new THREE.ConeGeometry(0.05, 0.2, 5), { pos: [s * 0.2, 1.62, 0.0], rot: [-0.15, 0, -s * 0.72] });
  }
  sb.add('gold', HD, new THREE.OctahedronGeometry(0.06, 0), { pos: [0, 1.52, 0.23], scale: [0.9, 1.35, 0.6] });
  // 羽饰（队伍色）：自盔顶向后下方垂落
  sb.add(
    'team',
    HD,
    taperedTube(
      [
        [0, 1.68, 0.06],
        [0.02, 1.8, -0.04],
        [0.02, 1.82, -0.2],
        [0, 1.68, -0.34],
        [0, 1.52, -0.4],
      ],
      0.085,
      0.018,
      { tubular: 12, radial: 5 },
    ),
  );
  sb.add('gold', HD, new THREE.ConeGeometry(0.065, 0.2, 5), { pos: [0, 1.68, 0.03], rot: [-0.32, 0, 0] });

  // —— 右臂 + 长剑 ——
  sb.add('dark', AR, new THREE.SphereGeometry(0.1, 8, 6), { pos: [0.35, 1.19, 0.01] });
  sb.add(
    'dark',
    AR,
    taperedTube(
      [
        [0.35, 1.19, 0.01],
        [0.41, 1.07, 0.05],
        [0.44, 0.99, 0.11],
      ],
      0.09,
      0.075,
      { tubular: 8, radial: 6 },
    ),
  );
  sb.add('gold', AR, new THREE.SphereGeometry(0.075, 8, 6), { pos: [0.44, 0.98, 0.11] });
  sb.add(
    'steel',
    AR,
    taperedTube(
      [
        [0.44, 0.98, 0.11],
        [0.46, 0.88, 0.17],
        [0.47, 0.81, 0.22],
      ],
      0.082,
      0.068,
      { tubular: 8, radial: 6 },
    ),
  );
  sb.add('gold', AR, hTorus(0.075, 0.022, 5, 10), { pos: [0.465, 0.85, 0.19], rot: [0.75, 0, 0] });
  sb.add('dark', AR, new THREE.SphereGeometry(0.088, 8, 6), { pos: [0.47, 0.77, 0.235] });
  sb.add('gold', AR, new THREE.BoxGeometry(0.11, 0.055, 0.09), { pos: [0.47, 0.795, 0.29] });
  addSword(sb, AR, [0.47, 0.77, 0.24], { length: 0.98, width: 0.175, thickness: 0.05, guard: 0.34, tilt: -0.34, hilt: 'wood' });

  // —— 左臂 + 鸢盾 ——
  sb.add('dark', AL, new THREE.SphereGeometry(0.1, 8, 6), { pos: [-0.35, 1.19, 0.01] });
  sb.add(
    'dark',
    AL,
    taperedTube(
      [
        [-0.35, 1.19, 0.01],
        [-0.42, 1.07, 0.07],
        [-0.43, 0.99, 0.15],
      ],
      0.09,
      0.075,
      { tubular: 8, radial: 6 },
    ),
  );
  sb.add('gold', AL, new THREE.SphereGeometry(0.075, 8, 6), { pos: [-0.43, 0.98, 0.15] });
  sb.add(
    'steel',
    AL,
    taperedTube(
      [
        [-0.43, 0.98, 0.15],
        [-0.44, 0.88, 0.25],
        [-0.43, 0.82, 0.32],
      ],
      0.083,
      0.07,
      { tubular: 8, radial: 6 },
    ),
  );
  sb.add('dark', AL, new THREE.SphereGeometry(0.088, 8, 6), { pos: [-0.43, 0.81, 0.35] });
  buildShield(sb, AL, trsMatrix([-0.47, 1.04, 0.43], [-0.06, -0.3, 0.04]), { w: 0.58, h: 0.84, emblem: 'diamond' });
  // 盾后绑带
  sb.add('dark', AL, new THREE.BoxGeometry(0.06, 0.36, 0.08), { pos: [-0.4, 1.05, 0.36], rot: [0, -0.3, 0] });

  // —— 披风 ——
  const putC = localSb(sb, C, new THREE.Matrix4());
  putC(
    'team',
    clothPanelGeometry(0.52, 0.78, { segX: 4, segY: 9, notch: 0.1, wave: 0.055, billow: 0.075, taper: 0.1, phase: 0.5 }),
    [0, 1.24, -0.255],
    [0.06, 0, 0],
  );
  putC('gold', new THREE.BoxGeometry(0.56, 0.06, 0.05), [0, 1.245, -0.245]);
  putC('gold', emblemGeometry('diamond'), [0, 0.74, -0.345], [0, Math.PI, 0], [0.16, 0.16, 1]);
  for (const s of [-1, 1]) {
    putC('gold', new THREE.OctahedronGeometry(0.062, 0), [s * 0.25, 1.24, -0.24], [0, 0, 0], [1, 1, 0.7]);
  }

  // —— 地面光环 ——
  addRingBatch(eb, (rb) => {
    addRingCircle(rb, 0.58, 0.034, 0.038);
    addRingCircle(rb, 0.44, 0.014, 0.038, 28);
    for (let i = 0; i < 4; i++) addFlatGlyph(rb, i % 2 === 0 ? 0 : 1, Math.PI / 4 + (i / 4) * TAU, 0.515, 0.04, 0.13);
  });

  // —— 剑光弧 ——
  addFxBatch(eb, (fb) => {
    fb.addRaw('fx', slashArcGeometry(0.72, 1.2, 2.05, 20));
    fb.addRaw('fx', slashArcGeometry(0.45, 0.52, 1.5, 12));
  });
}

/* ----------------------------- 2. 远程星术师 ----------------------------- */

function buildRanged(sb: SkinnedBatch, eb: MeshBatch, b: Record<string, number>): void {
  const H = b.hips;
  const T = b.torso;
  const HD = b.head;
  const AL = b.armL;
  const AR = b.armR;
  const R = b.robe;
  const O = b.orbit;

  // —— 长袍下摆（robe 骨，可摆动/拖尾） ——
  sb.add(
    'team',
    R,
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.44, 0.055),
        new THREE.Vector2(0.41, 0.14),
        new THREE.Vector2(0.35, 0.38),
        new THREE.Vector2(0.285, 0.66),
        new THREE.Vector2(0.25, 0.88),
      ],
      14,
    ),
  );
  sb.add('dark', R, new THREE.LatheGeometry([new THREE.Vector2(0.35, 0.04), new THREE.Vector2(0.38, 0.1), new THREE.Vector2(0.36, 0.24)], 12));
  // 袍底封口（倒地时不会露出空心袍筒）
  sb.add('dark', R, new THREE.CircleGeometry(0.435, 18).rotateX(Math.PI / 2), { pos: [0, 0.06, 0] });
  sb.add('gold', R, hTorus(0.425, 0.032, 5, 22), { pos: [0, 0.1, 0] });
  sb.add('glow', R, hTorus(0.395, 0.015, 4, 22), { pos: [0, 0.2, 0] });
  // 袍面金饰与符纹
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i / 4) * TAU;
    sb.add('gold', R, new THREE.OctahedronGeometry(0.085, 0), { matrix: facingMatrix(a, 0.325, 0.46, { scale: [1, 3.1, 0.42] }) });
    sb.add('glow', R, new THREE.OctahedronGeometry(0.05, 0), { matrix: facingMatrix(a, 0.35, 0.5, { scale: [1, 2.6, 0.5] }) });
  }
  // 前襟垂布
  const putR = localSb(sb, R, new THREE.Matrix4());
  putR('team', clothPanelGeometry(0.3, 0.66, { segX: 3, segY: 8, notch: 0.1, wave: 0.03, billow: 0.07, taper: 0.06, phase: 0.7 }), [0, 0.9, 0.32], [0.14, 0, 0]);
  putR('gold', emblemGeometry('sun'), [0, 0.46, 0.43], [0.14, 0, 0], [0.2, 0.2, 1]);
  putR('glow', new THREE.OctahedronGeometry(0.06, 0), [0, 0.46, 0.46], [0.14, 0, 0], [1, 1.3, 0.6]);
  putR('gold', new THREE.BoxGeometry(0.24, 0.045, 0.035), [0, 0.88, 0.345], [0.14, 0, 0]);
  // 侧飘带（两条）
  for (const s of [-1, 1]) {
    putR('team', clothPanelGeometry(0.13, 0.62, { segX: 2, segY: 7, point: 0.16, taper: 0.3, wave: 0.035, billow: 0.05, phase: s * 0.8 }), [s * 0.33, 0.9, 0.08], [0.05, s * 0.25, s * 0.05]);
    putR('gold', new THREE.OctahedronGeometry(0.05, 0), [s * 0.38, 0.36, 0.16], [0, 0, 0], [0.8, 1.5, 0.8]);
  }

  // —— 腰胯与腰带 ——
  sb.add('dark', H, new THREE.CylinderGeometry(0.235, 0.26, 0.22, 10), { pos: [0, 0.94, 0] });
  sb.add('gold', H, hTorus(0.255, 0.036, 5, 16), { pos: [0, 0.97, 0] });
  sb.add('gold', H, new THREE.OctahedronGeometry(0.085, 0), { pos: [0, 0.96, 0.27], scale: [1, 1.3, 0.55] });
  sb.add('glow', H, new THREE.OctahedronGeometry(0.052, 0), { pos: [0, 0.96, 0.31], scale: [1, 1.3, 0.6] });
  // 腰间垂坠
  sb.add('gold', H, hTorus(0.05, 0.014, 4, 8), { pos: [0.2, 0.86, 0.24], rot: [Math.PI / 2, 0, 0] });
  sb.add('glow', H, centeredCrystal(0.04, 0.16, 5), { pos: [0.2, 0.72, 0.26] });

  // —— 上身法袍 ——
  sb.add(
    'team',
    T,
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.245, 0.94),
        new THREE.Vector2(0.28, 1.08),
        new THREE.Vector2(0.3, 1.22),
        new THREE.Vector2(0.26, 1.32),
        new THREE.Vector2(0.17, 1.38),
      ],
      10,
    ),
  );
  // 披肩（深色）与金边
  sb.add('dark', T, new THREE.LatheGeometry([new THREE.Vector2(0.37, 1.24), new THREE.Vector2(0.36, 1.32), new THREE.Vector2(0.24, 1.4)], 10));
  sb.add('gold', T, hTorus(0.355, 0.03, 5, 16), { pos: [0, 1.265, 0] });
  // 肩头金饰
  for (const s of [-1, 1]) {
    sb.add('gold', T, new THREE.SphereGeometry(0.14, 8, 6), { pos: [s * 0.33, 1.3, 0], scale: [1, 0.7, 1.05] });
    sb.add('team', T, new THREE.SphereGeometry(0.1, 7, 5), { pos: [s * 0.35, 1.34, 0], scale: [1, 0.55, 1] });
    sb.add('glow', T, new THREE.OctahedronGeometry(0.05, 0), { pos: [s * 0.36, 1.39, 0.02], scale: [1, 1.4, 1] });
  }
  // 胸口星徽
  sb.add('gold', T, emblemGeometry('sun'), { pos: [0, 1.16, 0.315], rot: [0, 0, 0], scale: [0.24, 0.24, 1] });
  sb.add('glow', T, new THREE.OctahedronGeometry(0.06, 0), { pos: [0, 1.16, 0.35], scale: [1, 1.3, 0.6] });
  // 背后披风
  sb.add('dark', T, clothPanelGeometry(0.54, 0.92, { segX: 4, segY: 9, notch: 0.16, wave: 0.07, billow: 0.09, taper: 0.16, phase: 1.2 }), { pos: [0, 1.36, -0.22], rot: [0.07, 0, 0] });
  sb.add('gold', T, new THREE.BoxGeometry(0.58, 0.06, 0.05), { pos: [0, 1.365, -0.21] });
  sb.add('gold', T, emblemGeometry('moon'), { pos: [0, 0.86, -0.33], rot: [0.07, Math.PI, 0], scale: [0.22, 0.22, 1] });

  // —— 兜帽与面庞 ——
  sb.add('dark', HD, new THREE.CylinderGeometry(0.1, 0.13, 0.12, 8), { pos: [0, 1.37, 0.01] });
  sb.add(
    'team',
    HD,
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.275, 1.34),
        new THREE.Vector2(0.3, 1.44),
        new THREE.Vector2(0.29, 1.56),
        new THREE.Vector2(0.23, 1.68),
        new THREE.Vector2(0.14, 1.78),
        new THREE.Vector2(0.06, 1.86),
        new THREE.Vector2(0.015, 1.9),
      ],
      10,
    ),
  );
  sb.add('dark', HD, new THREE.SphereGeometry(0.16, 10, 8), { pos: [0, 1.52, 0.17], scale: [1, 1.1, 0.72] });
  for (const s of [-1, 1]) {
    sb.add('glow', HD, new THREE.OctahedronGeometry(0.048, 0), { pos: [s * 0.062, 1.54, 0.275], scale: [1.35, 0.85, 0.5] });
  }
  // 兜帽金边 / 额前月徽
  sb.add('gold', HD, hTorus(0.262, 0.026, 5, 16), { pos: [0, 1.56, 0.03], scale: [1, 1, 0.86] });
  sb.add('gold', HD, new THREE.TorusGeometry(0.2, 0.024, 5, 12, Math.PI), { pos: [0, 1.55, 0.235], rot: [0, 0, 0], scale: [1, 0.98, 1] });
  sb.add('gold', HD, emblemGeometry('moon'), { pos: [0, 1.71, 0.245], rot: [-0.25, 0, 0], scale: [0.19, 0.19, 1] });
  sb.add('glow', HD, new THREE.OctahedronGeometry(0.045, 0), { pos: [0, 1.79, 0.24], scale: [1, 1.4, 0.7] });
  for (const s of [-1, 1]) {
    sb.add('gold', HD, new THREE.OctahedronGeometry(0.05, 0), { pos: [s * 0.27, 1.38, 0.08], scale: [0.8, 1.5, 0.8] });
    sb.add('gold', HD, new THREE.ConeGeometry(0.035, 0.16, 5), { pos: [s * 0.3, 1.45, 0.1], rot: [0, 0, -s * 0.4] });
  }

  // —— 右臂 + 月牙法杖 ——
  sb.add('team', AR, new THREE.SphereGeometry(0.11, 8, 6), { pos: [0.3, 1.28, 0.02] });
  sb.add(
    'team',
    AR,
    taperedTube(
      [
        [0.3, 1.27, 0.02],
        [0.39, 1.14, 0.1],
        [0.46, 1.02, 0.22],
      ],
      0.105,
      0.135,
      { tubular: 8, radial: 6 },
    ),
  );
  sb.add('gold', AR, hTorus(0.135, 0.028, 5, 12), { pos: [0.46, 1.02, 0.22], rot: [0.65, 0, 0] });
  sb.add('dark', AR, new THREE.SphereGeometry(0.07, 8, 6), { pos: [0.48, 0.99, 0.27] });
  // 杖身（握点在约 y=0.99, z=0.31）
  sb.add('wood', AR, new THREE.CylinderGeometry(0.036, 0.046, 1.66, 8), { pos: [0.5, 0.89, 0.31] });
  for (const y of [0.32, 0.99, 1.48]) {
    sb.add('gold', AR, hTorus(y === 0.99 ? 0.056 : 0.052, 0.018, 4, 10), { pos: [0.5, y, 0.31] });
  }
  sb.add('gold', AR, new THREE.ConeGeometry(0.055, 0.16, 6), { pos: [0.5, 0.1, 0.31], rot: [Math.PI, 0, 0] });
  const putStaff = localSb(sb, AR, trsMatrix([0.5, 1.66, 0.31], [0, 0, 0]));
  for (const s of [-1, 1]) {
    putStaff(
      'gold',
      taperedTube(
        [
          [0, 0, 0],
          [s * 0.13, 0.08, 0],
          [s * 0.2, 0.22, 0],
          [s * 0.155, 0.36, 0],
        ],
        0.05,
        0.014,
        { tubular: 10, radial: 5 },
      ),
    );
    putStaff('glow', new THREE.OctahedronGeometry(0.045, 0), [s * 0.16, 0.38, 0], [0, 0, 0], [1.1, 1.3, 0.7]);
  }
  putStaff('gold', new THREE.CylinderGeometry(0.075, 0.055, 0.12, 8), [0, 0.0, 0]);
  putStaff('gold', new THREE.ConeGeometry(0.05, 0.24, 5), [0, 0.26, 0]);
  putStaff('core', centeredCrystal(0.105, 0.42, 5), [0, 0.2, 0], [0.12, 0.3, 0.08]);
  putStaff('glow', new THREE.OctahedronGeometry(0.045, 0), [-0.13, 0.1, 0.06], [0.3, 0.4, 0.2], [1, 1.3, 0.8]);
  putStaff('glow', new THREE.OctahedronGeometry(0.045, 0), [0.13, 0.08, -0.04], [0.1, 0.4, 0.3], [1, 1.3, 0.8]);
  const putStaffRing = localSb(sb, AR, trsMatrix([0.5, 1.86, 0.31], [0.4, 0.35, 1.15]));
  putStaffRing('glow', new THREE.TorusGeometry(0.2, 0.014, 4, 16));
  putStaffRing('glow', new THREE.OctahedronGeometry(0.05, 0), [0.2, 0, 0], [0, 0, 0], [1, 1, 0.8]);
  putStaffRing('glow', new THREE.OctahedronGeometry(0.04, 0), [-0.2, 0, 0], [0, 0, 0], [1, 1, 0.8]);

  // —— 左臂 + 掌心灵球 ——
  sb.add('team', AL, new THREE.SphereGeometry(0.11, 8, 6), { pos: [-0.3, 1.28, 0.02] });
  sb.add(
    'team',
    AL,
    taperedTube(
      [
        [-0.3, 1.27, 0.02],
        [-0.38, 1.16, 0.1],
        [-0.36, 1.06, 0.24],
      ],
      0.105,
      0.14,
      { tubular: 8, radial: 6 },
    ),
  );
  sb.add('gold', AL, hTorus(0.14, 0.028, 5, 12), { pos: [-0.36, 1.06, 0.24], rot: [0.95, 0, 0] });
  sb.add('dark', AL, new THREE.SphereGeometry(0.07, 8, 6), { pos: [-0.35, 1.04, 0.33] });
  sb.add('glow', AL, hTorus(0.11, 0.018, 4, 14), { pos: [-0.35, 1.09, 0.36], rot: [1.15, 0, 0] });
  sb.add('core', AL, centeredCrystal(0.09, 0.3, 6), { pos: [-0.35, 1.2, 0.43], rot: [0.2, 0.5, 0.15] });
  sb.add('glow', AL, centeredCrystal(0.045, 0.16, 5), { pos: [-0.24, 1.25, 0.42], rot: [0.3, 0.2, 0.6] });
  sb.add('glow', AL, centeredCrystal(0.045, 0.16, 5), { pos: [-0.46, 1.27, 0.4], rot: [-0.2, 0.4, -0.65] });
  // 左肩小符牌
  sb.add('gold', AL, new THREE.OctahedronGeometry(0.06, 0), { pos: [-0.32, 1.19, 0.12], scale: [1, 1.3, 0.6] });

  // —— 环绕晶屑 ——
  for (let i = 0; i < 3; i++) {
    const a = 0.5 + i * 2.1;
    sb.add('core', O, centeredCrystal(0.055, 0.24, 5), { pos: [Math.cos(a) * 0.52, 1.18 + (i - 1) * 0.14, Math.sin(a) * 0.52], rot: [0.3, -a, 0.2], scale: [1, 1.15, 1] });
    sb.add('glow', O, new THREE.OctahedronGeometry(0.04, 0), { pos: [Math.cos(a + 1.2) * 0.44, 1.3 + (i - 1) * 0.1, Math.sin(a + 1.2) * 0.44], scale: [1, 1.3, 0.7] });
  }

  // —— 地面法阵 ——
  addRingBatch(eb, (rb) => {
    addRingCircle(rb, 0.68, 0.03, 0.038);
    addRingCircle(rb, 0.52, 0.013, 0.038, 32);
    for (let i = 0; i < 6; i++) addFlatGlyph(rb, i, (i / 6) * TAU + Math.PI / 6, 0.86, 0.04, 0.14);
    for (let i = 0; i < 4; i++) addFlatGlyph(rb, 0, (i / 4) * TAU + Math.PI / 4, 0.6, 0.04, 0.09);
  });

  // —— 法术星爆 ——
  addFxBatch(eb, (fb) => {
    fb.addRaw('fx', burstGeometry());
  });
}

/* ----------------------------- 3. 攻城星弩战车 ----------------------------- */

function buildSiege(sb: SkinnedBatch, eb: MeshBatch, b: Record<string, number>): void {
  const CH = b.chassis;
  const WL = b.wheelL;
  const WR = b.wheelR;
  const TU = b.turret;
  const BW = b.bow;
  const BT = b.bolt;
  const DR = b.driver;
  const DH = b.driverHead;
  const DA = b.driverArm;
  const BN = b.banner;

  // —— 车架与甲板 ——
  sb.add('dark', CH, new THREE.CylinderGeometry(0.07, 0.07, 1.58, 8).rotateZ(Math.PI / 2), { pos: [0, 0.52, -0.05] });
  for (const s of [-1, 1]) {
    sb.add('wood', CH, new THREE.BoxGeometry(0.11, 0.15, 1.92), { pos: [s * 0.34, 0.56, 0.02] });
    sb.add('gold', CH, new THREE.BoxGeometry(0.045, 0.055, 1.96), { pos: [s * 0.43, 0.68, 0.02] });
    sb.add('gold', CH, new THREE.OctahedronGeometry(0.07, 0), { pos: [s * 0.4, 0.56, -0.92], scale: [1, 1.2, 1] });
    // 侧甲板（队伍色）+ 金边 + 徽记
    sb.add('team', CH, new THREE.BoxGeometry(0.055, 0.4, 0.62), { pos: [s * 0.47, 0.66, 0.32], rot: [0, 0, s * 0.08] });
    sb.add('gold', CH, new THREE.BoxGeometry(0.065, 0.055, 0.66), { pos: [s * 0.48, 0.86, 0.32] });
    sb.add('gold', CH, new THREE.BoxGeometry(0.065, 0.055, 0.66), { pos: [s * 0.48, 0.46, 0.32] });
    sb.add('gold', CH, new THREE.OctahedronGeometry(0.13, 0), { pos: [s * 0.505, 0.66, 0.32], scale: [0.35, 1.15, 1] });
    sb.add('glow', CH, new THREE.OctahedronGeometry(0.06, 0), { pos: [s * 0.52, 0.66, 0.32], scale: [0.35, 1.3, 1] });
    sb.add('team', CH, new THREE.BoxGeometry(0.055, 0.32, 0.42), { pos: [s * 0.455, 0.67, -0.5], rot: [0, 0, s * 0.08] });
    sb.add('gold', CH, new THREE.BoxGeometry(0.065, 0.05, 0.46), { pos: [s * 0.465, 0.83, -0.5] });
    // 车头前伸支撑 + 小前轮（固定）
    sb.add('dark', CH, new THREE.BoxGeometry(0.08, 0.24, 0.24), { pos: [s * 0.34, 0.32, 0.72] });
    sb.add('wood', CH, new THREE.CylinderGeometry(0.15, 0.15, 0.1, 12).rotateZ(Math.PI / 2), { pos: [s * 0.42, 0.16, 0.76] });
    sb.add('gold', CH, new THREE.CylinderGeometry(0.065, 0.065, 0.12, 8).rotateZ(Math.PI / 2), { pos: [s * 0.42, 0.16, 0.76] });
  }
  for (const z of [-0.86, -0.3, 0.3, 0.84]) {
    sb.add('dark', CH, new THREE.BoxGeometry(0.74, 0.1, 0.12), { pos: [0, 0.55, z] });
  }
  sb.add('wood', CH, new THREE.BoxGeometry(0.86, 0.1, 1.62), { pos: [0, 0.67, 0.0] });
  sb.add('steel', CH, new THREE.BoxGeometry(0.8, 0.06, 0.32), { pos: [0, 0.725, 0.7] });
  // 车头撞角（队伍色 + 金边 + 星徽）
  sb.add('steel', CH, new THREE.BoxGeometry(0.66, 0.3, 0.12), { pos: [0, 0.62, 1.0], rot: [-0.42, 0, 0] });
  sb.add('team', CH, new THREE.BoxGeometry(0.56, 0.24, 0.06), { pos: [0, 0.66, 1.065], rot: [-0.42, 0, 0] });
  sb.add('gold', CH, new THREE.BoxGeometry(0.66, 0.055, 0.08), { pos: [0, 0.8, 1.02], rot: [-0.42, 0, 0] });
  sb.add('gold', CH, emblemGeometry('star'), { pos: [0, 0.66, 1.12], rot: [-0.42, 0, 0], scale: [0.24, 0.24, 1] });
  sb.add('glow', CH, new THREE.OctahedronGeometry(0.06, 0), { pos: [0, 0.66, 1.15], rot: [-0.42, 0, 0], scale: [1, 1.3, 0.6] });
  // 车尾配重与踏板
  sb.add('wood', CH, new THREE.BoxGeometry(0.7, 0.22, 0.26), { pos: [0, 0.62, -0.94] });
  sb.add('gold', CH, new THREE.BoxGeometry(0.74, 0.06, 0.28), { pos: [0, 0.74, -0.94] });
  sb.add('steel', CH, new THREE.BoxGeometry(0.56, 0.06, 0.3), { pos: [0, 0.46, -0.98] });
  for (const s of [-1, 1]) {
    sb.add('dark', CH, new THREE.CylinderGeometry(0.032, 0.036, 0.3, 6), { pos: [s * 0.3, 0.36, -0.94] });
  }
  // 前部星核灯座
  sb.add('gold', CH, new THREE.LatheGeometry([new THREE.Vector2(0.06, 0.75), new THREE.Vector2(0.16, 0.79), new THREE.Vector2(0.21, 0.88), new THREE.Vector2(0.17, 0.9), new THREE.Vector2(0.1, 0.84)], 10), { pos: [0, 0, 0.92] });
  sb.add('core', CH, centeredCrystal(0.095, 0.34, 5), { pos: [0, 1.0, 0.92] });
  sb.add('glow', CH, hTorus(0.17, 0.016, 4, 14), { pos: [0, 0.92, 0.92] });

  // 战旗杆（旗布在 banner 骨上）
  sb.add('gold', CH, new THREE.CylinderGeometry(0.028, 0.038, 1.4, 6), { pos: [-0.5, 1.42, -0.86] });
  sb.add('gold', CH, hTorus(0.055, 0.022, 4, 10), { pos: [-0.5, 1.0, -0.86] });
  sb.add('gold', CH, hTorus(0.05, 0.02, 4, 10), { pos: [-0.5, 1.9, -0.86] });
  sb.add('gold', CH, new THREE.OctahedronGeometry(0.075, 0), { pos: [-0.5, 2.14, -0.86], scale: [1, 1.4, 1] });
  sb.add('glow', CH, centeredCrystal(0.045, 0.16, 5), { pos: [-0.5, 2.24, -0.86] });

  // —— 车轮（巨轮，轴心在 ±0.74, 0.52, -0.05） ——
  for (const [bone, side] of [
    [WL, -1],
    [WR, 1],
  ] as [number, number][]) {
    const x = side * 0.74;
    sb.add('wood', bone, new THREE.TorusGeometry(0.42, 0.088, 6, 14).rotateY(Math.PI / 2), { pos: [x, 0.52, -0.05] });
    sb.add('gold', bone, new THREE.TorusGeometry(0.5, 0.036, 4, 14).rotateY(Math.PI / 2), { pos: [x, 0.52, -0.05] });
    sb.add('wood', bone, new THREE.CylinderGeometry(0.37, 0.37, 0.09, 14).rotateZ(Math.PI / 2), { pos: [x, 0.52, -0.05] });
    sb.add('steel', bone, new THREE.CylinderGeometry(0.13, 0.13, 0.2, 8).rotateZ(Math.PI / 2), { pos: [x, 0.52, -0.05] });
    sb.add('gold', bone, new THREE.OctahedronGeometry(0.1, 0), { pos: [x + side * 0.13, 0.52, -0.05], scale: [0.5, 1.25, 1.25] });
    sb.add('glow', bone, new THREE.OctahedronGeometry(0.055, 0), { pos: [x + side * 0.17, 0.52, -0.05], scale: [0.4, 1.25, 1.25] });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.26;
      sb.add('wood', bone, new THREE.BoxGeometry(0.085, 0.3, 0.075), { pos: [x, 0.52 + Math.cos(a) * 0.2, -0.05 + Math.sin(a) * 0.2], rot: [a, 0, 0] });
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      sb.add('gold', bone, new THREE.BoxGeometry(0.13, 0.075, 0.09), { pos: [x, 0.52 + Math.cos(a) * 0.495, -0.05 + Math.sin(a) * 0.495], rot: [a, 0, 0] });
    }
  }

  // —— 弩台（turret 骨） ——
  sb.add('steel', TU, new THREE.CylinderGeometry(0.32, 0.4, 0.16, 8), { pos: [0, 0.82, 0.1] });
  sb.add('gold', TU, hTorus(0.36, 0.032, 5, 16), { pos: [0, 0.9, 0.1] });
  sb.add('gold', TU, new THREE.BoxGeometry(0.2, 0.24, 0.4), { pos: [0, 0.96, 0.12] });
  for (const s of [-1, 1]) {
    sb.add('gold', TU, new THREE.BoxGeometry(0.07, 0.28, 0.16), { pos: [s * 0.21, 1.0, 0.12] });
  }
  // 弩身纵梁
  sb.add('wood', TU, new THREE.BoxGeometry(0.22, 0.17, 1.44), { pos: [0, 1.02, 0.3] });
  sb.add('steel', TU, new THREE.BoxGeometry(0.09, 0.055, 1.3), { pos: [0, 1.125, 0.32] });
  for (const z of [-0.22, 0.2, 0.62, 0.9]) {
    sb.add('gold', TU, new THREE.BoxGeometry(0.27, 0.21, 0.06), { pos: [0, 1.02, z] });
  }
  for (const s of [-1, 1]) {
    sb.add('steel', TU, new THREE.BoxGeometry(0.055, 0.28, 0.62), { pos: [s * 0.15, 1.02, 0.28] });
    sb.add('gold', TU, new THREE.OctahedronGeometry(0.06, 0), { pos: [s * 0.185, 1.06, 0.12], scale: [0.5, 1, 1] });
  }
  // 绞盘
  sb.add('wood', TU, new THREE.CylinderGeometry(0.1, 0.1, 0.36, 10).rotateZ(Math.PI / 2), { pos: [0, 0.98, -0.4] });
  for (const s of [-1, 1]) sb.add('gold', TU, new THREE.CylinderGeometry(0.13, 0.13, 0.05, 10).rotateZ(Math.PI / 2), { pos: [s * 0.19, 0.98, -0.4] });
  sb.add('gold', TU, new THREE.BoxGeometry(0.08, 0.24, 0.07), { pos: [0.27, 1.06, -0.36], rot: [0.3, 0, -0.35] });
  sb.add('dark', TU, new THREE.SphereGeometry(0.055, 7, 5), { pos: [0.32, 1.16, -0.32] });
  // 前盾（队伍色圆盾）
  buildShield(sb, TU, trsMatrix([0, 0.99, 0.95], [0.12, 0, 0]), { w: 0.48, h: 0.52, emblem: 'star', rivets: true });

  // —— 回旋弩臂（bow 骨；可做蓄力拉伸） ——
  for (const s of [-1, 1]) {
    sb.add(
      'wood',
      BW,
      taperedTube(
        [
          [0, 1.16, 0.64],
          [s * 0.3, 1.18, 0.74],
          [s * 0.6, 1.2, 0.68],
          [s * 0.82, 1.22, 0.5],
          [s * 0.88, 1.22, 0.32],
        ],
        0.072,
        0.03,
        { tubular: 10, radial: 5 },
      ),
    );
    sb.add(
      'gold',
      BW,
      taperedTube(
        [
          [s * 0.55, 1.2, 0.7],
          [s * 0.72, 1.21, 0.6],
          [s * 0.88, 1.22, 0.36],
        ],
        0.05,
        0.02,
        { tubular: 7, radial: 4 },
      ),
    );
    sb.add('gold', BW, new THREE.OctahedronGeometry(0.07, 0), { pos: [s * 0.88, 1.22, 0.3], scale: [1, 1.3, 1.3] });
    sb.add('glow', BW, new THREE.OctahedronGeometry(0.055, 0), { pos: [s * 0.56, 1.22, 0.73], scale: [1, 1.3, 0.8] });
    // 弦（发光能量弦）
    sb.add('glow', BW, taperedTube([[s * 0.88, 1.22, 0.3], [s * 0.44, 1.18, 0.16], [0, 1.14, 0.1]], 0.013, 0.013, { tubular: 4, radial: 3 }));
  }
  sb.add('gold', BW, new THREE.BoxGeometry(0.24, 0.19, 0.18), { pos: [0, 1.16, 0.64] });
  sb.add('team', BW, new THREE.BoxGeometry(0.17, 0.2, 0.06), { pos: [0, 1.16, 0.75] });
  sb.add('glow', BW, new THREE.OctahedronGeometry(0.065, 0), { pos: [0, 1.16, 0.79], scale: [1, 1.3, 0.7] });

  // —— 巨矢（bolt 骨；发射时后移并收缩隐藏） ——
  sb.add('wood', BT, new THREE.CylinderGeometry(0.03, 0.038, 1.32, 7).rotateX(Math.PI / 2), { pos: [0, 1.1, 0.72] });
  sb.add('core', BT, centeredCrystal(0.105, 0.46, 5), { pos: [0, 1.1, 1.5], rot: [Math.PI / 2, 0, 0] });
  sb.add('gold', BT, hTorus(0.07, 0.02, 4, 12), { pos: [0, 1.1, 1.22] });
  sb.add('glow', BT, new THREE.OctahedronGeometry(0.055, 0), { pos: [0, 1.1, 1.2], scale: [1, 1.2, 1.7] });
  // 尾羽
  sb.add('team', BT, new THREE.BoxGeometry(0.016, 0.2, 0.32), { pos: [0, 1.2, 0.16] });
  sb.add('team', BT, new THREE.BoxGeometry(0.2, 0.016, 0.32), { pos: [0, 1.1, 0.16] });
  sb.add('team', BT, new THREE.BoxGeometry(0.016, 0.14, 0.28), { pos: [0, 1.1, 0.16], rot: [0, 0, Math.PI / 4] });
  sb.add('gold', BT, hTorus(0.045, 0.015, 4, 10), { pos: [0, 1.1, 0.34] });

  // —— 小工匠车组 ——
  sb.add('team', DR, new THREE.CylinderGeometry(0.17, 0.21, 0.34, 8), { pos: [0, 0.98, -0.72] });
  sb.add('gold', DR, hTorus(0.185, 0.03, 5, 12), { pos: [0, 1.14, -0.72] });
  sb.add('dark', DR, new THREE.BoxGeometry(0.28, 0.14, 0.22), { pos: [0, 0.82, -0.72] });
  sb.add('team', DR, clothPanelGeometry(0.3, 0.32, { segX: 3, segY: 4, notch: 0.08, wave: 0.03, billow: 0.05 }), { pos: [0, 1.14, -0.54], rot: [0.16, 0, 0] });
  sb.add('gold', DR, new THREE.OctahedronGeometry(0.08, 0), { pos: [0, 1.12, -0.535], scale: [1, 1.25, 0.5] });
  for (const s of [-1, 1]) {
    sb.add('gold', DR, new THREE.SphereGeometry(0.095, 8, 6), { pos: [s * 0.23, 1.12, -0.72], scale: [1, 0.75, 1] });
    // 左臂扶手
    if (s < 0) {
      sb.add('team', DR, taperedTube([[-0.22, 1.1, -0.72], [-0.3, 1.02, -0.6], [-0.28, 0.95, -0.46]], 0.062, 0.05, { tubular: 7, radial: 5 }));
      sb.add('dark', DR, new THREE.SphereGeometry(0.062, 7, 5), { pos: [-0.28, 0.94, -0.44] });
    }
  }
  // 背包/星核罐
  sb.add('steel', DR, new THREE.CylinderGeometry(0.1, 0.11, 0.32, 8), { pos: [-0.16, 0.99, -0.9] });
  sb.add('gold', DR, hTorus(0.105, 0.022, 4, 10), { pos: [-0.16, 1.12, -0.9] });
  sb.add('glow', DR, hTorus(0.108, 0.015, 4, 10), { pos: [-0.16, 0.94, -0.9] });
  sb.add('core', DR, centeredCrystal(0.05, 0.18, 5), { pos: [0.2, 1.03, -0.9] });
  // 头（driverHead 骨）
  sb.add('dark', DH, new THREE.SphereGeometry(0.16, 8, 6), { pos: [0, 1.3, -0.68], scale: [1, 1.05, 1] });
  sb.add('team', DH, new THREE.SphereGeometry(0.185, 8, 5), { pos: [0, 1.37, -0.71], scale: [1, 0.72, 1.05] });
  sb.add('gold', DH, hTorus(0.17, 0.022, 4, 12), { pos: [0, 1.4, -0.69] });
  sb.add('gold', DH, new THREE.OctahedronGeometry(0.065, 0), { pos: [0, 1.52, -0.68], scale: [0.8, 1.6, 0.8] });
  for (const s of [-1, 1]) {
    sb.add('gold', DH, new THREE.TorusGeometry(0.058, 0.02, 4, 8), { pos: [s * 0.066, 1.32, -0.535] });
    sb.add('glow', DH, new THREE.CylinderGeometry(0.04, 0.04, 0.02, 8).rotateX(Math.PI / 2), { pos: [s * 0.066, 1.32, -0.525] });
  }
  sb.add('team', DH, new THREE.BoxGeometry(0.22, 0.085, 0.1), { pos: [0, 1.22, -0.56] });
  // 右臂（可摇绞盘）
  sb.add('team', DA, taperedTube([[0.22, 1.08, -0.68], [0.34, 1.02, -0.52], [0.36, 1.0, -0.36]], 0.065, 0.052, { tubular: 7, radial: 5 }));
  sb.add('dark', DA, new THREE.SphereGeometry(0.07, 7, 5), { pos: [0.36, 1.0, -0.33] });
  sb.add('gold', DA, hTorus(0.062, 0.018, 4, 10), { pos: [0.34, 1.03, -0.5], rot: [1.2, 0, 0.5] });

  // —— 战旗（banner 骨，顶边枢轴） ——
  const putB = localSb(sb, BN, new THREE.Matrix4());
  putB('team', clothPanelGeometry(0.46, 0.96, { segX: 4, segY: 9, notch: 0.2, wave: 0.065, billow: 0.09, taper: 0.08, phase: 0.6 }), [-0.5, 2.04, -0.86], [0, 0, 0]);
  putB('gold', new THREE.CylinderGeometry(0.028, 0.028, 0.62, 6), [-0.5, 2.04, -0.86], [0, 0, Math.PI / 2]);
  for (const s of [-1, 1]) putB('gold', new THREE.OctahedronGeometry(0.06, 0), [-0.5 + s * 0.34, 2.04, -0.86], [0, 0, 0], [1, 1.4, 1]);
  putB('gold', emblemGeometry('diamond'), [-0.5, 1.64, -0.745], [0, 0, 0], [0.19, 0.19, 1]);
  putB('glow', new THREE.OctahedronGeometry(0.05, 0), [-0.5, 1.64, -0.72], [0, 0, 0], [1, 1.3, 0.7]);

  // —— 地面光环（四段弧 + 内环） ——
  addRingBatch(eb, (rb) => {
    for (let i = 0; i < 4; i++) {
      addRingArc(rb, 1.24, 0.045, i * (Math.PI / 2) + 0.24, Math.PI / 2 - 0.48, 0.038);
    }
    addRingCircle(rb, 0.98, 0.016, 0.038, 36);
    for (let i = 0; i < 4; i++) addFlatGlyph(rb, 0, (i / 4) * TAU + Math.PI / 4, 1.08, 0.04, 0.14);
    for (let i = 0; i < 4; i++) addFlatGlyph(rb, 4, (i / 4) * TAU, 1.37, 0.04, 0.16);
  });

  // —— 发射星爆 ——
  addFxBatch(eb, (fb) => {
    fb.addRaw('fx', burstGeometry());
  });
}

/* ----------------------------- 4. 主宰先锋 ----------------------------- */

function buildSuper(sb: SkinnedBatch, eb: MeshBatch, b: Record<string, number>): void {
  const H = b.hips;
  const T = b.torso;
  const HD = b.head;
  const AL = b.armL;
  const AR = b.armR;
  const LL = b.legL;
  const LR = b.legR;
  const C = b.cape;
  const BN = b.banner;
  const TL = b.tail;
  const O = b.orbit;

  // —— 双腿（重甲龙裔） ——
  for (const [bone, side] of [
    [LL, -1],
    [LR, 1],
  ] as [number, number][]) {
    const x = side * 0.3;
    sb.add(
      'steel',
      bone,
      taperedTube(
        [
          [x, 1.16, 0],
          [x + side * 0.03, 0.94, 0.02],
          [x + side * 0.04, 0.72, 0.045],
        ],
        0.215,
        0.17,
        { tubular: 5, radial: 5 },
      ),
    );
    sb.add('gold', bone, hTorus(0.185, 0.032, 5, 12), { pos: [x + side * 0.035, 0.82, 0.035] });
    sb.add('team', bone, new THREE.BoxGeometry(0.08, 0.32, 0.06), { pos: [x + side * 0.2, 0.92, 0.04] });
    // 龙鳞护膝 + 尖刺
    sb.add('gold', bone, new THREE.OctahedronGeometry(0.165, 0), { pos: [x + side * 0.04, 0.68, 0.13], scale: [1, 1.15, 0.85] });
    sb.add('glow', bone, new THREE.OctahedronGeometry(0.06, 0), { pos: [x + side * 0.04, 0.68, 0.25], scale: [1, 1.3, 0.6] });
    sb.add('gold', bone, new THREE.ConeGeometry(0.07, 0.26, 5), { pos: [x + side * 0.04, 0.8, 0.22], rot: [0.9, 0, 0] });
    // 胫甲
    sb.add('steel', bone, new THREE.CylinderGeometry(0.165, 0.145, 0.42, 7), { pos: [x + side * 0.04, 0.44, 0.05] });
    sb.add('gold', bone, new THREE.BoxGeometry(0.16, 0.3, 0.06), { pos: [x + side * 0.04, 0.45, 0.185] });
    sb.add('glow', bone, new THREE.OctahedronGeometry(0.05, 0), { pos: [x + side * 0.04, 0.45, 0.22], scale: [1, 1.8, 0.6] });
    // 龙爪战靴
    sb.add('dark', bone, new THREE.BoxGeometry(0.35, 0.22, 0.46), { pos: [x + side * 0.04, 0.14, 0.1] });
    sb.add('steel', bone, new THREE.BoxGeometry(0.37, 0.17, 0.24), { pos: [x + side * 0.04, 0.135, 0.36] });
    sb.add('gold', bone, new THREE.BoxGeometry(0.39, 0.06, 0.1), { pos: [x + side * 0.04, 0.22, 0.18] });
    for (const t of [-1, 1]) {
      sb.add('gold', bone, new THREE.ConeGeometry(0.05, 0.2, 5), { pos: [x + side * 0.04 + t * 0.12, 0.11, 0.52], rot: [Math.PI / 2 - 0.15, 0, 0] });
    }
    sb.add('dark', bone, new THREE.BoxGeometry(0.38, 0.06, 0.66), { pos: [x + side * 0.04, 0.03, 0.14] });
  }

  // —— 腰胯 / 战裙 / 垂布 ——
  sb.add('dark', H, new THREE.CylinderGeometry(0.46, 0.42, 0.3, 8), { pos: [0, 1.22, 0] });
  sb.add('gold', H, new THREE.CylinderGeometry(0.52, 0.55, 0.15, 10), { pos: [0, 1.27, 0] });
  sb.add('gold', H, new THREE.OctahedronGeometry(0.19, 0), { pos: [0, 1.28, 0.53], scale: [1, 1.25, 0.5] });
  sb.add('core', H, centeredCrystal(0.095, 0.3, 6), { pos: [0, 1.3, 0.58], rot: [Math.PI / 2, 0, 0] });
  // 甲裙（六片）
  for (const [theta, w] of [
    [Math.PI * 0.22, 0.44],
    [Math.PI * 0.78, 0.44],
    [Math.PI * 1.22, 0.44],
    [Math.PI * 1.78, 0.44],
  ] as [number, number][]) {
    sb.add('steel', H, new THREE.BoxGeometry(w, 0.48, 0.08), { matrix: facingMatrix(theta, 0.5, 1.05, { rx: 0.16 }) });
    sb.add('gold', H, new THREE.BoxGeometry(w + 0.03, 0.075, 0.1), { matrix: facingMatrix(theta, 0.555, 0.84, { rx: 0.16 }) });
    sb.add('team', H, new THREE.BoxGeometry(0.11, 0.3, 0.09), { matrix: facingMatrix(theta, 0.53, 1.04, { rx: 0.16 }) });
    sb.add('gold', H, new THREE.OctahedronGeometry(0.08, 0), { matrix: facingMatrix(theta, 0.545, 1.06, { rx: 0.16, scale: [1, 1.3, 0.5] }) });
  }
  // 前战袍
  const putH = localSb(sb, H, new THREE.Matrix4());
  putH('team', clothPanelGeometry(0.42, 0.86, { segX: 4, segY: 6, notch: 0.18, wave: 0.045, billow: 0.075, taper: 0.06, phase: 0.7 }), [0, 1.26, 0.52], [0.09, 0, 0]);
  putH('gold', emblemGeometry('sun'), [0, 0.86, 0.655], [0.09, 0, 0], [0.27, 0.27, 1]);
  putH('glow', new THREE.OctahedronGeometry(0.075, 0), [0, 0.86, 0.69], [0.09, 0, 0], [1, 1.3, 0.6]);
  putH('gold', new THREE.BoxGeometry(0.36, 0.06, 0.04), [0, 1.24, 0.545], [0.09, 0, 0]);
  // 后战袍
  putH('team', clothPanelGeometry(0.42, 0.9, { segX: 4, segY: 6, notch: 0.2, wave: 0.05, billow: 0.065, taper: 0.08, phase: 2.1 }), [0, 1.26, -0.5], [-0.09, Math.PI, 0]);
  // 两侧飘带
  for (const s of [-1, 1]) {
    putH('team', clothPanelGeometry(0.15, 0.82, { segX: 2, segY: 6, point: 0.2, taper: 0.32, wave: 0.04, billow: 0.06, phase: s * 1.1 }), [s * 0.56, 1.25, 0.06], [0.05, s * 0.3, s * 0.05]);
    putH('gold', new THREE.OctahedronGeometry(0.07, 0), [s * 0.68, 0.44, 0.18], [0, 0, 0], [0.8, 1.6, 0.8]);
  }

  // —— 胸甲（龙鳞重铠） ——
  sb.add(
    'steel',
    T,
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.46, 1.2),
        new THREE.Vector2(0.56, 1.42),
        new THREE.Vector2(0.67, 1.7),
        new THREE.Vector2(0.64, 1.96),
        new THREE.Vector2(0.44, 2.14),
        new THREE.Vector2(0.28, 2.2),
      ],
      8,
      Math.PI / 8,
      TAU,
    ),
  );
  // 胸甲金边 / 腹甲层叠
  sb.add('gold', T, hTorus(0.5, 0.045, 4, 8), { pos: [0, 1.3, 0], scale: [1, 1, 0.95] });
  for (const [y, r] of [
    [1.48, 0.57],
    [1.64, 0.63],
  ] as [number, number][]) {
    sb.add('gold', T, hTorus(r, 0.026, 4, 8), { pos: [0, y, 0.02], scale: [1, 1, 0.95] });
  }
  // 胸口星核（金环 + 龙牙托 + 晶核）
  sb.add('gold', T, new THREE.TorusGeometry(0.23, 0.055, 4, 10), { pos: [0, 1.79, 0.58], rot: [-0.1, 0, 0] });
  sb.add('core', T, centeredCrystal(0.16, 0.5, 6), { pos: [0, 1.79, 0.63], rot: [0.1, 0, 0] });
  sb.add('glow', T, new THREE.OctahedronGeometry(0.08, 0), { pos: [0, 1.79, 0.7], scale: [1, 1.35, 0.6] });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    sb.add('gold', T, new THREE.ConeGeometry(0.055, 0.26, 5), { pos: [Math.cos(a) * 0.29, 1.79 + Math.sin(a) * 0.29, 0.56], rot: [0, 0, a - Math.PI / 2] });
  }
  // 胸侧龙翼金饰
  for (const s of [-1, 1]) {
    sb.add('gold', T, new THREE.OctahedronGeometry(0.2, 0), { pos: [s * 0.4, 1.92, 0.42], rot: [0.2, s * 0.4, s * 0.5], scale: [1.5, 0.6, 0.5] });
    sb.add('gold', T, new THREE.OctahedronGeometry(0.15, 0), { pos: [s * 0.52, 1.78, 0.34], rot: [0.2, s * 0.5, s * 0.9], scale: [1.5, 0.55, 0.45] });
    sb.add('team', T, new THREE.OctahedronGeometry(0.16, 0), { pos: [s * 0.56, 1.62, 0.28], rot: [0.1, s * 0.4, s * 0.7], scale: [1.4, 0.6, 0.45] });
  }
  // 颈甲
  sb.add('dark', T, new THREE.CylinderGeometry(0.24, 0.32, 0.18, 9), { pos: [0, 2.14, 0.03] });
  sb.add('gold', T, hTorus(0.3, 0.04, 4, 8), { pos: [0, 2.2, 0.03] });

  // —— 肩甲（巨型龙肩） ——
  for (const s of [-1, 1]) {
    sb.add('team', T, new THREE.SphereGeometry(0.32, 6, 4), { pos: [s * 0.66, 1.98, 0], scale: [1, 0.55, 1.08] });
    sb.add('steel', T, new THREE.SphereGeometry(0.37, 8, 5), { pos: [s * 0.68, 2.08, 0], scale: [1.05, 0.8, 1.15] });
    sb.add('gold', T, new THREE.TorusGeometry(0.32, 0.055, 4, 8), { pos: [s * 0.68, 1.99, 0], rot: [Math.PI / 2, 0, s * 0.2], scale: [1.02, 1.02, 1] });
    sb.add('gold', T, new THREE.OctahedronGeometry(0.13, 0), { pos: [s * 0.68, 2.35, 0.02], scale: [1.15, 0.7, 1.15] });
    sb.add('glow', T, new THREE.OctahedronGeometry(0.065, 0), { pos: [s * 0.68, 2.42, 0.02], scale: [1, 1.4, 1] });
    // 肩部龙角尖刺
    sb.add('blade', T, new THREE.ConeGeometry(0.085, 0.42, 5), { pos: [s * 0.92, 2.34, 0.0], rot: [0.1, 0, -s * 0.72] });
    sb.add('gold', T, new THREE.ConeGeometry(0.07, 0.32, 5), { pos: [s * 0.72, 2.4, -0.15], rot: [-0.5, 0, -s * 0.3] });
    sb.add('blade', T, new THREE.ConeGeometry(0.06, 0.28, 5), { pos: [s * 1.04, 2.18, 0.02], rot: [0.1, 0, -s * 1.25] });
  }

  // —— 右臂 + 晶刃巨剑 ——
  sb.add('dark', AR, new THREE.SphereGeometry(0.19, 7, 5), { pos: [0.64, 1.98, 0.01] });
  sb.add(
    'dark',
    AR,
    taperedTube(
      [
        [0.64, 1.98, 0.01],
        [0.74, 1.74, 0.06],
        [0.8, 1.52, 0.13],
      ],
      0.17,
      0.14,
      { tubular: 6, radial: 5 },
    ),
  );
  sb.add('gold', AR, new THREE.SphereGeometry(0.14, 7, 5), { pos: [0.8, 1.5, 0.14] });
  sb.add('blade', AR, new THREE.ConeGeometry(0.085, 0.34, 5), { pos: [0.94, 1.56, 0.06], rot: [0, 0, -1.1] });
  sb.add(
    'steel',
    AR,
    taperedTube(
      [
        [0.8, 1.5, 0.14],
        [0.83, 1.32, 0.28],
        [0.82, 1.18, 0.4],
      ],
      0.155,
      0.125,
      { tubular: 6, radial: 5 },
    ),
  );
  sb.add('gold', AR, new THREE.TorusGeometry(0.14, 0.035, 5, 12), { pos: [0.82, 1.26, 0.31], rot: [0.85, 0, 0] });
  sb.add('gold', AR, new THREE.BoxGeometry(0.18, 0.11, 0.2), { pos: [0.82, 1.19, 0.4] });
  sb.add('dark', AR, new THREE.SphereGeometry(0.145, 7, 5), { pos: [0.82, 1.13, 0.44] });
  addSword(sb, AR, [0.84, 1.12, 0.44], { length: 1.86, width: 0.37, thickness: 0.09, guard: 0.62, tilt: -1.0, hilt: 'dark', great: true });

  // —— 左臂 + 龙盾 ——
  sb.add('dark', AL, new THREE.SphereGeometry(0.19, 7, 5), { pos: [-0.64, 1.98, 0.01] });
  sb.add(
    'dark',
    AL,
    taperedTube(
      [
        [-0.64, 1.98, 0.01],
        [-0.74, 1.74, 0.08],
        [-0.8, 1.54, 0.18],
      ],
      0.17,
      0.14,
      { tubular: 6, radial: 5 },
    ),
  );
  sb.add('gold', AL, new THREE.SphereGeometry(0.14, 7, 5), { pos: [-0.8, 1.52, 0.19] });
  sb.add(
    'steel',
    AL,
    taperedTube(
      [
        [-0.8, 1.52, 0.19],
        [-0.86, 1.38, 0.33],
        [-0.87, 1.28, 0.42],
      ],
      0.16,
      0.13,
      { tubular: 6, radial: 5 },
    ),
  );
  sb.add('gold', AL, new THREE.TorusGeometry(0.145, 0.035, 5, 12), { pos: [-0.86, 1.35, 0.35], rot: [0.9, 0, -0.15] });
  sb.add('dark', AL, new THREE.SphereGeometry(0.145, 7, 5), { pos: [-0.88, 1.26, 0.46] });
  buildShield(sb, AL, trsMatrix([-0.98, 1.6, 0.66], [-0.07, -0.38, 0.05]), { w: 0.86, h: 1.12, emblem: 'sun' });
  // 盾顶龙角 / 盾侧翼
  for (const s of [-1, 1]) {
    sb.add('gold', AL, new THREE.ConeGeometry(0.07, 0.3, 5), { pos: [-0.98 + s * 0.3, 2.2, 0.56], rot: [-0.2, -0.38, -s * 0.85] });
    sb.add('team', AL, clothPanelGeometry(0.15, 0.38, { segX: 2, segY: 4, point: 0.1, taper: 0.3, wave: 0.03, billow: 0.05 }), { pos: [-0.98 + s * 0.44, 2.0, 0.56], rot: [0, -0.38, s * 0.35] });
  }

  // —— 披风（大氅 + 内衬 + 金饰） ——
  const putC = localSb(sb, C, new THREE.Matrix4());
  putC('team', clothPanelGeometry(1.12, 1.72, { segX: 4, segY: 7, notch: 0.24, wave: 0.11, billow: 0.16, taper: 0.08, phase: 0.4 }), [0, 2.12, -0.46], [0.08, 0, 0]);
  putC('dark', clothPanelGeometry(0.74, 1.98, { segX: 3, segY: 7, point: 0.26, taper: 0.2, wave: 0.1, billow: 0.14, phase: 1.3 }), [0, 2.1, -0.52], [0.1, 0, 0]);
  putC('gold', new THREE.BoxGeometry(1.12, 0.095, 0.085), [0, 2.125, -0.445]);
  for (const s of [-1, 1]) {
    putC('gold', new THREE.OctahedronGeometry(0.105, 0), [s * 0.5, 2.11, -0.43], [0, 0, 0], [1.1, 1.2, 0.8]);
  }

  // —— 背旗杆（旗布在 banner 骨上） ——
  sb.add('gold', T, new THREE.CylinderGeometry(0.042, 0.052, 1.12, 7), { pos: [0, 2.42, -0.62], rot: [-0.12, 0, 0] });
  sb.add('gold', T, hTorus(0.085, 0.03, 4, 8), { pos: [0, 2.0, -0.55] });
  sb.add('gold', T, new THREE.OctahedronGeometry(0.1, 0), { pos: [0, 3.0, -0.69], scale: [1, 1.4, 1] });

  // —— 龙首巨盔 ——
  sb.add('dark', HD, new THREE.CylinderGeometry(0.24, 0.3, 0.2, 10), { pos: [0, 2.26, 0.03] });
  sb.add('steel', HD, new THREE.SphereGeometry(0.33, 10, 7), { pos: [0, 2.44, 0.04], scale: [0.96, 1.0, 1.04] });
  sb.add('gold', HD, hTorus(0.3, 0.045, 4, 10), { pos: [0, 2.38, 0.05], scale: [1, 1, 1.02] });
  // 龙吻上颚 / 鼻端金饰
  sb.add('steel', HD, new THREE.BoxGeometry(0.32, 0.2, 0.42), { pos: [0, 2.42, 0.44] });
  sb.add('gold', HD, new THREE.BoxGeometry(0.26, 0.14, 0.1), { pos: [0, 2.44, 0.66], rot: [0.1, 0, 0] });
  sb.add('glow', HD, new THREE.OctahedronGeometry(0.055, 0), { pos: [0, 2.5, 0.69], scale: [1.2, 0.8, 0.5] });
  // 下颚 + 獠牙
  sb.add('dark', HD, new THREE.BoxGeometry(0.28, 0.11, 0.36), { pos: [0, 2.28, 0.4], rot: [0.12, 0, 0] });
  sb.add('gold', HD, new THREE.BoxGeometry(0.3, 0.055, 0.08), { pos: [0, 2.23, 0.56] });
  for (const s of [-1, 1]) {
    sb.add('blade', HD, new THREE.ConeGeometry(0.038, 0.15, 5), { pos: [s * 0.105, 2.31, 0.56], rot: [0.15, 0, 0] });
    sb.add('blade', HD, new THREE.ConeGeometry(0.032, 0.12, 5), { pos: [s * 0.16, 2.37, 0.6], rot: [Math.PI - 0.15, 0, 0] });
  }
  // 发光的龙口
  sb.add('glow', HD, new THREE.BoxGeometry(0.2, 0.035, 0.05), { pos: [0, 2.345, 0.6] });
  // 眼睛（金眉 + 发光眼）
  for (const s of [-1, 1]) {
    sb.add('glow', HD, new THREE.OctahedronGeometry(0.07, 0), { pos: [s * 0.175, 2.52, 0.31], rot: [0, s * 0.35, 0], scale: [1.5, 0.72, 0.55] });
    sb.add('gold', HD, new THREE.BoxGeometry(0.22, 0.075, 0.13), { pos: [s * 0.18, 2.6, 0.27], rot: [0.15, s * 0.3, -s * 0.32] });
    sb.add('gold', HD, new THREE.BoxGeometry(0.08, 0.26, 0.22), { pos: [s * 0.29, 2.4, 0.16], rot: [0, -s * 0.22, 0] });
    // 大龙角（向后上弯曲）
    sb.add(
      'blade',
      HD,
      taperedTube(
        [
          [s * 0.2, 2.64, 0.0],
          [s * 0.36, 2.79, -0.12],
          [s * 0.45, 2.92, -0.3],
          [s * 0.36, 3.0, -0.48],
        ],
        0.095,
        0.022,
        { tubular: 8, radial: 4 },
      ),
    );
    sb.add('gold', HD, hTorus(0.105, 0.032, 4, 8), { pos: [s * 0.275, 2.74, -0.07], rot: [0.5, 0, -s * 0.7] });
    // 侧角
    sb.add(
      'gold',
      HD,
      taperedTube(
        [
          [s * 0.3, 2.52, 0.08],
          [s * 0.5, 2.6, 0.02],
          [s * 0.62, 2.74, -0.1],
        ],
        0.065,
        0.016,
        { tubular: 6, radial: 4 },
      ),
    );
    // 盔侧鬃毛（队伍色）
    sb.add('team', HD, clothPanelGeometry(0.13, 0.6, { segX: 2, segY: 4, point: 0.14, taper: 0.36, wave: 0.035, billow: 0.06, phase: s * 0.9 }), { pos: [s * 0.19, 2.5, -0.26], rot: [0.42, s * 0.25, s * 0.12] });
  }
  // 中央冠脊（金 + 队伍色鬃）
  sb.add('gold', HD, new THREE.ConeGeometry(0.095, 0.38, 5), { pos: [0, 2.84, 0.03], rot: [-0.2, 0, 0] });
  sb.add('blade', HD, new THREE.ConeGeometry(0.06, 0.3, 5), { pos: [0, 2.92, -0.14], rot: [-0.75, 0, 0] });
  sb.add('core', HD, new THREE.OctahedronGeometry(0.07, 0), { pos: [0, 2.78, 0.2], scale: [0.85, 1.5, 0.7] });

  // —— 龙尾 ——
  sb.add(
    'team',
    TL,
    taperedTube(
      [
        [0, 1.02, -0.36],
        [0.06, 0.84, -0.68],
        [0.26, 0.66, -0.92],
        [0.52, 0.58, -1.08],
        [0.78, 0.64, -1.12],
      ],
      0.2,
      0.03,
      { tubular: 10, radial: 5 },
    ),
  );
  for (const [x, y, z, sc] of [
    [0.08, 0.98, -0.56, 1],
    [0.22, 0.8, -0.86, 0.85],
    [0.46, 0.7, -1.04, 0.7],
    [0.68, 0.73, -1.1, 0.55],
  ] as [number, number, number, number][]) {
    sb.add('gold', TL, new THREE.ConeGeometry(0.075 * sc, 0.28 * sc, 5), { pos: [x, y, z], rot: [-0.5, 0, 0.3], scale: [1, 1, 1] });
  }
  sb.add('core', TL, centeredCrystal(0.085, 0.36, 5), { pos: [0.84, 0.68, -1.12], rot: [0.3, 0, -1.1] });

  // —— 背旗（banner 骨） ——
  const putBn = localSb(sb, BN, new THREE.Matrix4());
  putBn('team', clothPanelGeometry(0.52, 0.98, { segX: 3, segY: 6, notch: 0.22, wave: 0.07, billow: 0.11, taper: 0.08, phase: 1.4 }), [0.0, 2.96, -0.69], [0, 0, 0]);
  putBn('gold', new THREE.CylinderGeometry(0.03, 0.03, 0.72, 6), [0, 2.96, -0.69], [0, 0, Math.PI / 2]);
  for (const s of [-1, 1]) putBn('gold', new THREE.OctahedronGeometry(0.068, 0), [s * 0.39, 2.96, -0.69], [0, 0, 0], [1, 1.4, 1]);
  putBn('gold', emblemGeometry('sun'), [0, 2.52, -0.57], [0, 0, 0], [0.24, 0.24, 1]);
  putBn('glow', new THREE.OctahedronGeometry(0.065, 0), [0, 2.52, -0.54], [0, 0, 0], [1, 1.3, 0.65]);

  // —— 环绕晶屑 ——
  for (let i = 0; i < 3; i++) {
    const a = 0.4 + i * 2.1;
    sb.add('core', O, centeredCrystal(0.075, 0.34, 5), { pos: [Math.cos(a) * 0.98, 1.92 + (i % 2 === 0 ? 0.25 : -0.2), Math.sin(a) * 0.98], rot: [0.3, -a, 0.2], scale: [1, 1.2, 1] });
  }

  // —— 地面大法阵 ——
  addRingBatch(eb, (rb) => {
    rb.addRaw('ring', groundRuneGeometry({ radius: 1.34, glyphs: 8, style: 1, tickCount: 8, glyphScale: 0.2, y: 0.04 }));
  });

  // —— 巨型剑光弧 ——
  addFxBatch(eb, (fb) => {
    fb.addRaw('fx', slashArcGeometry(0.95, 2.08, 2.1, 22));
    fb.addRaw('fx', slashArcGeometry(0.6, 0.7, 1.7, 14));
    fb.addRaw('fx', slashArcGeometry(1.34, 1.5, 1.8, 16));
  });
}

/* -------------------------------------------------------------------------- */
/* 规格表与几何缓存                                                            */
/* -------------------------------------------------------------------------- */

const MELEE_BONES: BoneSpec[] = [
  { name: 'hips', rest: [0, 0.74, 0] },
  { name: 'torso', rest: [0, 0.9, 0], parent: 'hips' },
  { name: 'head', rest: [0, 1.32, 0.02], parent: 'torso' },
  { name: 'armL', rest: [-0.34, 1.2, 0], parent: 'torso' },
  { name: 'armR', rest: [0.34, 1.2, 0], parent: 'torso' },
  { name: 'legL', rest: [-0.155, 0.72, 0], parent: 'hips' },
  { name: 'legR', rest: [0.155, 0.72, 0], parent: 'hips' },
  { name: 'cape', rest: [0, 1.2, -0.23], parent: 'torso' },
];

const RANGED_BONES: BoneSpec[] = [
  { name: 'hips', rest: [0, 0.84, 0] },
  { name: 'torso', rest: [0, 0.98, 0], parent: 'hips' },
  { name: 'head', rest: [0, 1.42, 0.02], parent: 'torso' },
  { name: 'armL', rest: [-0.3, 1.28, 0], parent: 'torso' },
  { name: 'armR', rest: [0.3, 1.28, 0], parent: 'torso' },
  { name: 'robe', rest: [0, 0.86, 0], parent: 'hips' },
  { name: 'orbit', rest: [0, 1.18, 0], parent: 'hips' },
];

const SIEGE_BONES: BoneSpec[] = [
  { name: 'chassis', rest: [0, 0, 0] },
  { name: 'wheelL', rest: [-0.74, 0.52, -0.05], parent: 'chassis' },
  { name: 'wheelR', rest: [0.74, 0.52, -0.05], parent: 'chassis' },
  { name: 'turret', rest: [0, 1.0, 0.1], parent: 'chassis' },
  { name: 'bow', rest: [0, 1.12, 0.62], parent: 'turret' },
  { name: 'bolt', rest: [0, 1.1, 0.2], parent: 'turret' },
  { name: 'driver', rest: [0, 0.98, -0.72], parent: 'chassis' },
  { name: 'driverHead', rest: [0, 1.3, -0.68], parent: 'driver' },
  { name: 'driverArm', rest: [0.22, 1.08, -0.68], parent: 'driver' },
  { name: 'banner', rest: [-0.5, 2.04, -0.86], parent: 'chassis' },
];

const SUPER_BONES: BoneSpec[] = [
  { name: 'hips', rest: [0, 1.18, 0] },
  { name: 'torso', rest: [0, 1.34, 0], parent: 'hips' },
  { name: 'head', rest: [0, 2.3, 0.04], parent: 'torso' },
  { name: 'armL', rest: [-0.64, 1.98, 0.01], parent: 'torso' },
  { name: 'armR', rest: [0.64, 1.98, 0.01], parent: 'torso' },
  { name: 'legL', rest: [-0.3, 1.14, 0], parent: 'hips' },
  { name: 'legR', rest: [0.3, 1.14, 0], parent: 'hips' },
  { name: 'cape', rest: [0, 2.12, -0.46], parent: 'torso' },
  { name: 'banner', rest: [0, 2.96, -0.69], parent: 'torso' },
  { name: 'tail', rest: [0, 1.02, -0.36], parent: 'hips' },
  { name: 'orbit', rest: [0, 1.92, 0], parent: 'hips' },
];

const MINION_SPECS: Record<MinionKind, MinionRigSpec> = {
  melee: {
    kind: 'melee',
    bones: MELEE_BONES,
    height: 1.86,
    radius: 0.58,
    baseScale: 1,
    attackDur: 0.62,
    hitAt: 0.46,
    fxPos: [0, 1.04, 0.14],
    ringRadius: 0.58,
    walkRate: 8.2,
    build: buildMelee,
  },
  ranged: {
    kind: 'ranged',
    bones: RANGED_BONES,
    height: 2.2,
    radius: 0.52,
    baseScale: 1,
    attackDur: 0.72,
    hitAt: 0.56,
    fxPos: [0.42, 1.68, 0.86],
    ringRadius: 0.68,
    walkRate: 7.4,
    build: buildRanged,
  },
  siege: {
    kind: 'siege',
    bones: SIEGE_BONES,
    height: 2.2,
    radius: 0.95,
    baseScale: 1,
    attackDur: 0.96,
    hitAt: 0.5,
    fxPos: [0, 1.18, 1.76],
    ringRadius: 1.3,
    walkRate: 6.6,
    build: buildSiege,
  },
  super: {
    kind: 'super',
    bones: SUPER_BONES,
    height: 2.84,
    radius: 0.99,
    baseScale: 0.94,
    attackDur: 0.92,
    hitAt: 0.5,
    fxPos: [0, 1.86, 0.42],
    ringRadius: 1.34,
    walkRate: 5.4,
    build: buildSuper,
  },
};

interface MinionGeometryEntry {
  buckets: Map<string, THREE.BufferGeometry>;
  ring: THREE.BufferGeometry | null;
  fx: THREE.BufferGeometry | null;
  triangleCount: number;
  refs: number;
}

const geometryCache = new Map<MinionKind, MinionGeometryEntry>();

function buildGeometryEntry(kind: MinionKind): MinionGeometryEntry {
  const spec = MINION_SPECS[kind];
  const index: Record<string, number> = {};
  spec.bones.forEach((b, i) => {
    index[b.name] = i;
  });
  const sb = new SkinnedBatch();
  const eb = new MeshBatch();
  spec.build(sb, eb, index);
  const buckets = sb.mergeAll();
  const extras = eb.mergeAll();
  const ring = extras.get('ring') ?? null;
  const fx = extras.get('fx') ?? null;
  let tris = 0;
  for (const g of buckets.values()) tris += geoTriCount(g);
  if (ring) tris += geoTriCount(ring);
  if (fx) tris += geoTriCount(fx);
  return { buckets, ring, fx, triangleCount: tris, refs: 0 };
}

function acquireGeometryEntry(kind: MinionKind): MinionGeometryEntry {
  let entry = geometryCache.get(kind);
  if (!entry) {
    entry = buildGeometryEntry(kind);
    geometryCache.set(kind, entry);
  }
  entry.refs++;
  return entry;
}

function releaseGeometryEntry(kind: MinionKind): void {
  const entry = geometryCache.get(kind);
  if (!entry) return;
  entry.refs--;
  if (entry.refs > 0) return;
  for (const g of entry.buckets.values()) g.dispose();
  entry.ring?.dispose();
  entry.fx?.dispose();
  geometryCache.delete(kind);
}

/* -------------------------------------------------------------------------- */
/* 模型工厂与动画控制器                                                        */
/* -------------------------------------------------------------------------- */

const MINION_KIND_IDS: MinionKind[] = ['melee', 'ranged', 'siege', 'super'];

/**
 * 创建小兵模型。
 *
 * - type = 'melee' | 'ranged' | 'siege'；isSuper 为真（或 type 被断言为 'super'）时
 *   一律返回「主宰先锋」。
 * - 返回的 AnimatedModel 遵守 types.ts 契约：group / height / radius / update /
 *   playAction / flash / dispose（另附 triangleCount、kind 便于调试）。
 */
export function createMinionModel(type: MinionType, team: Team, isSuper = false): AnimatedModel {
  const kind: MinionKind = isSuper || (type as string) === 'super' ? 'super' : (type as MinionKind);
  const spec = MINION_SPECS[kind];
  const pack: MinionMaterialPack = createMinionMaterialPack(team);
  const mats = pack.mats;
  const entry = acquireGeometryEntry(kind);
  const triangleCount = entry.triangleCount;

  // —— 骨架 ——
  const boneRig = createBoneRig(spec.bones);
  const bones = boneRig.bones;
  const basePos: Record<string, THREE.Vector3> = {};
  for (const bone of boneRig.list) basePos[bone.name] = bone.position.clone();

  // —— 场景图：group → rig（整体倾斜/缩放/抖动）→ 骨骼 + 蒙皮网格 ——
  const group = new THREE.Group();
  group.name = `minion-${team}-${kind}`;
  const rig = new THREE.Group();
  rig.name = 'rig';
  group.add(rig);
  for (const bone of boneRig.list) {
    if (!bone.parent) rig.add(bone);
  }
  rig.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(boneRig.list);
  const materialLookup = mats as unknown as Record<string, THREE.Material>;
  const skinnedMeshes: THREE.SkinnedMesh[] = [];
  for (const [key, geo] of entry.buckets) {
    const material = materialLookup[key];
    if (!material) continue;
    const mesh = new THREE.SkinnedMesh(geo, material);
    mesh.name = key;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false; // 骨骼动画会超出绑定姿态包围球；小兵数量可控，直接关闭裁剪更稳。
    rig.add(mesh);
    mesh.updateMatrixWorld(true);
    mesh.bind(skeleton);
    skinnedMeshes.push(mesh);
  }

  // —— 地面光环（不随身体倾倒） ——
  const ring = entry.ring ? new THREE.Mesh(entry.ring, mats.ring) : null;
  if (ring) {
    ring.name = 'ground-ring';
    ring.renderOrder = 2;
    group.add(ring);
  }

  // —— 攻击特效片（剑光 / 星爆，位于 rig 下随身体移动） ——
  const fx = entry.fx ? new THREE.Mesh(entry.fx, mats.fx) : null;
  if (fx) {
    fx.name = 'attack-fx';
    fx.renderOrder = 7;
    fx.visible = false;
    fx.position.set(spec.fxPos[0], spec.fxPos[1], spec.fxPos[2]);
    rig.add(fx);
  }

  const flash = new FlashController(pack.standard);
  const seed = hash01(MINION_KIND_IDS.indexOf(kind) * 3.7 + (team === 'blue' ? 1.1 : 4.3)) * 10;
  // 渲染器在死亡 1.0s 后隐藏小兵，因此倒地动作在约 0.9s 内完成（余下时间用于落定回弹）。
  const deadDur = kind === 'siege' ? 0.98 : kind === 'super' ? 0.98 : kind === 'ranged' ? 0.94 : 0.9;
  const HIT_DUR = 0.3;

  let time = 0;
  let disposed = false;
  let lastStateAction: ModelAction = 'idle';
  let baseAction: 'idle' | 'run' | 'stunned' = 'idle';
  let attackPlaying = false;
  let attackT = 0;
  let attackDur = spec.attackDur;
  let attackFired = false;
  let deadActive = false;
  let deadT = 0;
  let hitT = 0;
  let spawnT = -1;
  let walkPhase = seed * 1.7;
  let moveBlend = 0;
  let extCharge = 0;
  let hpPct = 1;
  let orbitAngle = seed * 2.3;
  let wheelSpin = seed * 1.4;
  let runeAngle = seed * 0.4;
  let stunBlend = 0;
  let deadSettleSeed = seed;

  /* ------------------------------ 状态切换 ------------------------------ */

  const triggerHit = (): void => {
    if (deadActive || disposed) return;
    hitT = HIT_DUR;
    flash.flash('#ffffff', 0.12, 1);
  };

  const startAttack = (dur?: number, cast = false): void => {
    if (deadActive || disposed) return;
    attackPlaying = true;
    attackT = 0;
    attackFired = false;
    // 渲染器 basicAttack 事件传入 0.32s 的表演时长；重击型单位（战车/先锋）保底到 0.6s
    // 以上并采用压缩前摇，避免过短的动作显得抽帧。
    const minDur = kind === 'melee' ? 0.46 : kind === 'ranged' ? 0.52 : kind === 'siege' ? 0.62 : 0.6;
    attackDur = Math.max(minDur, dur ?? (cast ? spec.attackDur * 1.15 : spec.attackDur));
  };

  const startDead = (): void => {
    if (deadActive || disposed) return;
    deadActive = true;
    deadT = 0;
    attackPlaying = false;
    hitT = 0;
    spawnT = -1;
    stunBlend = 0;
    deadSettleSeed = seed;
    flash.reset();
  };

  const revive = (): void => {
    deadActive = false;
    deadT = 0;
    attackPlaying = false;
    attackT = 0;
    hitT = 0;
    spawnT = 0;
    stunBlend = 0;
    flash.reset();
  };

  const syncStateAction = (next: ModelAction, prev: ModelAction, state: ModelUpdate): void => {
    switch (next) {
      case 'hit':
        triggerHit();
        break;
      case 'dead':
        if (!deadActive) startDead();
        break;
      case 'attack':
      case 'cast':
        if (!deadActive) {
          startAttack(next === 'cast' ? spec.attackDur * 1.15 : spec.attackDur, next === 'cast');
          if (state.actionTime !== undefined) attackT = Math.max(0, state.actionTime);
        }
        break;
      case 'spawn':
        if (deadActive) revive();
        else spawnT = 0;
        break;
      case 'stunned':
        if (deadActive && prev === 'dead') revive();
        if (!deadActive) baseAction = 'stunned';
        break;
      default:
        // idle / run / recall
        if (deadActive && prev === 'dead') revive();
        if (!deadActive) baseAction = next === 'run' ? 'run' : 'idle';
        break;
    }
  };

  const playAction = (action: ModelAction, duration?: number): void => {
    if (disposed) return;
    switch (action) {
      case 'hit':
        triggerHit();
        break;
      case 'dead':
        startDead();
        break;
      case 'attack':
      case 'cast':
        startAttack(duration ?? (action === 'cast' ? spec.attackDur * 1.15 : spec.attackDur), action === 'cast');
        break;
      case 'spawn':
        if (deadActive) revive();
        else spawnT = 0;
        break;
      case 'stunned':
        if (deadActive) revive();
        baseAction = 'stunned';
        break;
      case 'recall':
        if (deadActive) revive();
        baseAction = 'idle';
        break;
      default:
        if (deadActive) revive();
        baseAction = action === 'run' ? 'run' : 'idle';
        break;
    }
  };

  /* -------------------------------- 每帧 -------------------------------- */

  const update = (rawDt: number, state: ModelUpdate): void => {
    if (disposed) return;
    const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0, 0, 0.1);
    time += dt;
    const t = time;
    const sa: ModelAction = state.action ?? 'idle';
    if (sa !== lastStateAction) {
      const prev = lastStateAction;
      lastStateAction = sa;
      syncStateAction(sa, prev, state);
    } else if ((sa === 'attack' || sa === 'cast') && !deadActive && state.actionTime !== undefined && attackPlaying) {
      // 同一动作持续但 actionTime 归零 → 视为新的一次攻击。
      if (state.actionTime + 0.06 < attackT) startAttack(attackDur, sa === 'cast');
    }

    if (state.hpPct !== undefined && Number.isFinite(state.hpPct)) hpPct = clamp01(state.hpPct);
    extCharge = state.charge !== undefined && Number.isFinite(state.charge) ? clamp01(state.charge) : 0;
    if (state.hpPct !== undefined && hpPct <= 0.0005 && !deadActive) startDead();

    if (hitT > 0) hitT = Math.max(0, hitT - dt);
    if (spawnT >= 0) {
      spawnT += dt;
      if (spawnT > 0.46) spawnT = -1;
    }

    const moving = baseAction === 'run' && !deadActive;
    const spd = clamp01(state.speed ?? 1);
    moveBlend = damp(moveBlend, moving && spd > 0.02 ? 0.35 + 0.65 * spd : 0, 12, dt);
    if (moving && spd > 0.01) walkPhase += dt * spec.walkRate * (0.55 + 0.45 * spd);
    stunBlend = damp(stunBlend, baseAction === 'stunned' && !deadActive ? 1 : 0, 10, dt);
    if (deadActive) deadT += dt;

    // —— 攻击推进 ——
    if (attackPlaying) {
      const external = (sa === 'attack' || sa === 'cast') && state.actionTime !== undefined;
      if (external) attackT = Math.max(0, state.actionTime as number);
      else attackT = Math.min(attackDur, attackT + dt);
      const firePoint = attackDur * spec.hitAt;
      if (!attackFired && attackT >= firePoint) attackFired = true;
      if (attackT >= attackDur) attackPlaying = false;
    }

    /* --------------------------- 动画量计算 --------------------------- */
    const p = attackPlaying ? clamp01(attackT / attackDur) : 0;
    // 外部传入短时长时压缩前摇（34%），让命中/发射与渲染器的事件节奏保持接近。
    const hitAt = attackDur < spec.attackDur - 0.01 ? 0.34 : spec.hitAt;
    const windup = attackPlaying ? (p < hitAt ? smoothstep(0, hitAt * 0.82, p) : 1 - smoothstep(hitAt, hitAt + 0.14, p)) : 0;
    const hitQ = attackPlaying && p >= hitAt ? clamp01((p - hitAt) / 0.44) : 0;
    const strike = attackPlaying && p >= hitAt ? Math.sin(Math.min(1, hitQ) * Math.PI) : 0;
    const kick = attackPlaying && p >= hitAt ? Math.exp(-hitQ * 5.5) * (1 - Math.min(1, hitQ)) : 0;
    const idlePulse = pulse(t, 2.0, seed);
    const hpK = 0.62 + 0.38 * smoothstep(0, 0.45, hpPct);
    const hitK = hitT > 0 ? Math.pow(hitT / HIT_DUR, 1.4) : 0;
    const fallK = deadActive ? easeInQuad(clamp01((deadT - 0.1) / (deadDur - 0.2))) : 0;
    const deadSettle = deadActive && deadT > deadDur ? Math.exp(-(deadT - deadDur) * 5.5) * Math.sin((deadT - deadDur) * 13 + deadSettleSeed) * 0.035 : 0;
    const spawn = spawnT >= 0 ? clamp01(spawnT / 0.4) : 1;
    const spawnScale = spawnT >= 0 ? 0.72 + 0.28 * easeOutBack(spawn) : 1;
    const spawnLift = spawnT >= 0 ? -0.22 * (1 - easeOutCubic(spawn)) : 0;
    const spawnGlow = spawnT >= 0 ? 1 + 1.3 * (1 - spawn) : 1;

    orbitAngle += dt * (kind === 'ranged' ? 0.95 : kind === 'super' ? 0.55 : 0.6) * (1 + 2.4 * windup + 2.0 * strike) * (deadActive ? 0.35 : 1);
    runeAngle += dt * 0.14 * (1 + 2.5 * windup);
    if (moving) wheelSpin += dt * spec.walkRate * (0.6 + 0.4 * spd);

    /* --------------------------- 材质能量脉动 --------------------------- */
    const aliveGlow = deadActive ? Math.max(0, 1 - deadT / 0.8) : 1;
    const energyPulse = 0.4 + 0.6 * idlePulse;
    pack.glow.emissiveIntensity = (1.35 + 0.55 * energyPulse + 1.7 * windup + 2.0 * strike) * hpK * aliveGlow * spawnGlow + 0.04;
    pack.core.emissiveIntensity = (2.0 + 0.65 * energyPulse + 2.2 * windup + 2.6 * strike) * hpK * aliveGlow * spawnGlow + 0.05;
    const ringOpacity =
      0.5 * (0.72 + 0.28 * energyPulse + 0.3 * windup) * (0.72 + 0.28 * hpK) * (deadActive ? 1 - smoothstep(0, 0.85, deadT) : 1) * spawnGlow;
    pack.ring.opacity = ringOpacity;
    if (ring) {
      ring.visible = ringOpacity > 0.012;
      ring.rotation.y = runeAngle;
      const rs = deadActive ? 1 + 0.12 * fallK : 1 + 0.03 * idlePulse + 0.06 * windup + 0.05 * strike;
      ring.scale.set(rs, 1, rs);
    }

    /* ------------------------------ 姿态 ------------------------------ */
    rig.position.set(0, spawnLift, 0);
    rig.rotation.set(0, 0, 0);
    rig.scale.setScalar(spawnScale * spec.baseScale);
    if (fx) {
      fx.visible = false;
      pack.fx.opacity = 0;
    }
    const shakeX = Math.sin(t * 67) * 0.035 * hitK;
    const shakeZ = Math.cos(t * 57) * 0.03 * hitK;
    const sw = Math.sin(walkPhase);
    const cw = Math.cos(walkPhase);
    const mv = moveBlend;

    if (kind === 'melee') {
      if (!deadActive) {
        rig.position.set(shakeX, spawnLift + 0.02 * Math.abs(cw) * mv - 0.018 * mv + 0.012 * Math.sin(t * 2.1 + seed) * (1 - mv) - 0.03 * strike, shakeZ + 0.16 * strike);
        rig.rotation.set(0.03 * mv + 0.07 * strike + 0.025 * hitK, 0, 0.02 * Math.sin(t * 0.8) * (1 - mv) + Math.sin(t * 61) * 0.02 * hitK);
        bones.hips.position.set(basePos.hips.x, basePos.hips.y - 0.015 * mv + 0.025 * Math.abs(cw) * mv - 0.02 * strike, basePos.hips.z);
        bones.hips.rotation.set(0.02 * mv, sw * 0.14 * mv, -sw * 0.045 * mv);
        bones.torso.rotation.set(
          0.04 + 0.08 * mv + 0.02 * Math.sin(t * 2.1 + seed) - 0.06 * windup + 0.28 * strike + 0.06 * stunBlend,
          -sw * 0.15 * mv - 0.55 * windup + 0.85 * strike,
          sw * 0.04 * mv + 0.06 * stunBlend * Math.sin(t * 2.5),
        );
        bones.head.rotation.set(
          -0.03 - 0.04 * mv + 0.03 * Math.sin(t * 1.9 + 0.5) + 0.2 * stunBlend,
          sw * 0.08 * mv + 0.22 * windup - 0.35 * strike,
          -sw * 0.03 * mv + 0.13 * stunBlend * Math.sin(t * 2.8),
        );
        bones.cape.rotation.set(
          0.05 + 0.07 * Math.sin(t * 1.25 + 0.6) + 0.28 * mv + 0.08 * Math.sin(walkPhase * 2 + 0.3) * mv + 0.1 * strike,
          0,
          0.045 * Math.sin(t * 1.05 + 1.1) + 0.05 * sw * mv,
        );
        bones.legL.rotation.set(sw * 0.58 * mv + 0.3 * strike - 0.08 * stunBlend, 0, -0.02);
        bones.legR.rotation.set(-sw * 0.58 * mv - 0.26 * strike + 0.08 * stunBlend, 0, 0.02);
        // 右臂持剑：前摇上举 → 斜劈
        bones.armR.rotation.set(
          -0.05 + 0.02 * Math.sin(t * 2) - 0.16 * sw * mv - 1.2 * windup + 1.3 * strike + 0.16 * stunBlend,
          0.05,
          0.28 + 0.2 * windup - 0.06 * strike - 0.24 * stunBlend,
        );
        // 左臂持盾：前顶格挡
        bones.armL.rotation.set(-0.14 - 0.04 * Math.sin(t * 2 + 0.7) + 0.26 * sw * mv - 0.22 * windup - 0.52 * strike + 0.1 * stunBlend, 0, -0.12 - 0.08 * strike - 0.2 * stunBlend);
        if (fx && attackPlaying && p >= hitAt * 0.94 && hitQ < 0.92) {
          const env = Math.sin(clamp01(hitQ / 0.92) * Math.PI);
          fx.visible = true;
          fx.position.set(spec.fxPos[0], spec.fxPos[1] + 0.22 * (1 - hitQ) - 0.3 * hitQ, spec.fxPos[2] + 0.16 * hitQ);
          fx.scale.setScalar(0.72 + 0.42 * env + 0.16 * hitQ);
          fx.rotation.set(-0.28 + 0.42 * hitQ, -1.0 + 2.0 * hitQ, 0.18 * (1 - hitQ));
          pack.fx.opacity = env * 0.92;
        }
      } else {
        const fall = fallK;
        rig.position.set(shakeX, 0.13 * fall - Math.abs(deadSettle) * 0.12, -0.2 * fall + shakeZ);
        rig.rotation.set(-1.42 * fall + deadSettle, 0, 0.1 * fall);
        bones.hips.position.set(basePos.hips.x, basePos.hips.y - 0.06 * fall, basePos.hips.z);
        bones.hips.rotation.set(0.12 * fall, 0, 0.06 * fall);
        bones.torso.rotation.set(-0.14 * fall, 0.1 * fall, 0.06 * fall);
        bones.head.rotation.set(-0.28 * fall, 0.2 * fall, 0.25 * fall);
        bones.cape.rotation.set(0.55 * fall + 0.06 * Math.sin(t * 1.5) * (1 - fall), 0, 0.1 * fall);
        bones.legL.rotation.set(0.28 * fall, 0, -0.14 * fall);
        bones.legR.rotation.set(-0.12 * fall, 0, 0.16 * fall);
        bones.armR.rotation.set(0.5 * fall, 0, 0.62 * fall);
        bones.armL.rotation.set(0.42 * fall, 0, -0.6 * fall);
      }
    } else if (kind === 'ranged') {
      if (!deadActive) {
        const bob = 0.028 * Math.sin(t * 1.9 + 0.4) + 0.035 * Math.abs(cw) * mv - 0.02 * mv;
        rig.position.set(shakeX - 0.02 * windup, spawnLift + bob - 0.03 * strike, shakeZ + 0.05 * strike);
        rig.rotation.set(0.015 * Math.sin(t * 1.7) + 0.03 * mv + 0.05 * windup + 0.07 * strike, 0, 0.02 * Math.sin(t * 1.2) + 0.025 * sw * mv);
        bones.hips.position.set(basePos.hips.x, basePos.hips.y - 0.01 * mv, basePos.hips.z);
        bones.hips.rotation.set(0, 0, 0);
        bones.torso.rotation.set(
          0.02 + 0.05 * mv + 0.02 * Math.sin(t * 2 + 0.3) - 0.05 * windup + 0.12 * strike + 0.08 * stunBlend,
          -0.08 * windup + 0.18 * strike - 0.06 * sw * mv,
          0.025 * Math.sin(t * 1.4) + 0.1 * stunBlend * Math.sin(t * 2.4),
        );
        bones.head.rotation.set(
          -0.02 - 0.04 * mv + 0.03 * Math.sin(t * 1.8 + 0.7) - 0.1 * windup + 0.08 * strike + 0.16 * stunBlend,
          0.1 * windup - 0.16 * strike,
          0.06 * stunBlend * Math.sin(t * 2.7),
        );
        bones.robe.rotation.set(
          0.06 * Math.sin(t * 1.6) + 0.17 * mv + 0.05 * Math.sin(walkPhase * 1.3) * mv + 0.12 * strike - 0.04 * windup + 0.05 * stunBlend,
          0,
          0.04 * Math.sin(t * 1.3 + 0.5) + 0.07 * sw * mv,
        );
        // 右臂持杖：前摇微抬，释放时前倾
        bones.armR.rotation.set(0.06 + 0.03 * Math.sin(t * 2.1) + 0.06 * sw * mv + 0.34 * windup + 0.72 * strike + 0.08 * stunBlend, 0, 0.08 + 0.12 * windup + 0.05 * strike - 0.22 * stunBlend);
        // 左臂托灵球
        bones.armL.rotation.set(-0.32 - 0.05 * Math.sin(t * 2.1 + 0.8) + 0.05 * sw * mv - 0.32 * windup + 0.3 * strike + 0.12 * stunBlend, 0, -0.1 - 0.06 * windup + 0.22 * stunBlend);
        bones.orbit.position.set(basePos.orbit.x, basePos.orbit.y + 0.05 * Math.sin(t * 2.2 + 1) + 0.12 * windup - 0.1 * strike, basePos.orbit.z);
        bones.orbit.rotation.set(0.08 * Math.sin(t * 0.9), orbitAngle, 0.05 * Math.cos(t * 0.8));
        bones.orbit.scale.setScalar(1 + 0.05 * Math.sin(t * 1.5) + 0.16 * windup + 0.2 * strike);
        if (fx && attackPlaying && p >= hitAt * 0.96 && hitQ < 0.9) {
          const env = Math.sin(clamp01(hitQ / 0.9) * Math.PI);
          fx.visible = true;
          fx.position.set(spec.fxPos[0], spec.fxPos[1] + 0.12 * windup - 0.1 * hitQ, spec.fxPos[2] + 0.2 * hitQ);
          fx.scale.setScalar(0.72 + 0.9 * env + 0.35 * hitQ);
          fx.rotation.set(0, hitQ * 2.4 + seed, 0.25 * hitQ);
          pack.fx.opacity = env * 0.9;
        }
      } else {
        const fall = fallK;
        rig.position.set(shakeX, 0.1 * fall - Math.abs(deadSettle) * 0.1, -0.18 * fall);
        rig.rotation.set(-1.3 * fall + deadSettle, 0, 0.28 * fall);
        bones.hips.position.set(basePos.hips.x, basePos.hips.y - 0.04 * fall, basePos.hips.z);
        bones.hips.rotation.set(0, 0, 0);
        bones.torso.rotation.set(-0.1 * fall, 0.08 * fall, -0.1 * fall);
        bones.head.rotation.set(-0.22 * fall, 0.2 * fall, 0.22 * fall);
        bones.robe.rotation.set(-0.3 * fall + 0.04 * Math.sin(t * 1.8) * (1 - fall), 0, 0.12 * fall);
        bones.armR.rotation.set(0.6 * fall, 0, 0.95 * fall);
        bones.armL.rotation.set(0.45 * fall, 0, -0.8 * fall);
        bones.orbit.position.set(basePos.orbit.x, basePos.orbit.y - 0.8 * fall, basePos.orbit.z);
        bones.orbit.rotation.set(0.4 * fall, orbitAngle, 0.2 * fall);
        bones.orbit.scale.setScalar(1 - 0.45 * fall);
      }
    } else if (kind === 'siege') {
      if (!deadActive) {
        const bobY = 0.014 * Math.abs(Math.sin(walkPhase)) * mv + 0.007 * Math.sin(t * 2.3);
        rig.position.set(shakeX, spawnLift + 0.025 * kick + 0.03 * windup, shakeZ - 0.04 * kick);
        rig.rotation.set(0.03 * hitK - 0.015 * windup + 0.03 * kick, 0, Math.sin(t * 55) * 0.02 * hitK);
        bones.chassis.position.set(basePos.chassis.x, basePos.chassis.y + bobY, basePos.chassis.z);
        bones.chassis.rotation.set(
          0.02 * Math.sin(walkPhase * 2 + 0.4) * mv + 0.012 * Math.sin(t * 1.7) + 0.03 * windup + 0.03 * kick,
          0.018 * sw * mv,
          0.028 * sw * mv + 0.008 * Math.sin(t * 1.35) + 0.02 * windup * Math.sin(t * 40),
        );
        bones.wheelL.rotation.set(wheelSpin, 0, 0);
        bones.wheelR.rotation.set(wheelSpin, 0, 0);
        // 弩台：待机微扫、发射后坐
        bones.turret.position.set(basePos.turret.x, basePos.turret.y + 0.015 * windup - 0.03 * kick, basePos.turret.z + 0.04 * windup - 0.28 * kick);
        bones.turret.rotation.set(0.045 * windup - 0.035 * kick, 0.05 * Math.sin(t * 0.55 + seed) * (1 - Math.min(1, windup * 3)) + 0.03 * windup, 0.015 * Math.sin(t * 0.9));
        // 弩臂：上弦内收 → 回弹外张
        bones.bow.position.set(basePos.bow.x, basePos.bow.y, basePos.bow.z - 0.06 * windup + 0.1 * kick);
        bones.bow.scale.set(1 - 0.13 * windup + 0.1 * kick - 0.06 * extCharge, 1, 1);
        bones.bow.rotation.set(0, 0, 0);
        // 巨矢：蓄力后拉 → 离弦收缩隐藏 → 装填恢复
        const reloading = attackPlaying && p > hitAt && p < 0.86;
        bones.bolt.position.set(basePos.bolt.x, basePos.bolt.y, basePos.bolt.z - 0.15 * windup - 0.1 * extCharge + 0.5 * kick);
        bones.bolt.rotation.set(0, 0, 0);
        bones.bolt.scale.setScalar(reloading ? 0.001 : 1);
        // 车组
        bones.driver.position.set(basePos.driver.x, basePos.driver.y + 0.012 * Math.sin(walkPhase * 2 + 0.5) * mv + 0.008 * Math.sin(t * 1.7), basePos.driver.z);
        bones.driver.rotation.set(0.045 * Math.sin(t * 1.3) + 0.14 * windup + 0.08 * kick, 0, 0.025 * sw * mv + 0.03 * stunBlend * Math.sin(t * 2.6));
        bones.driverHead.rotation.set(0.05 * Math.sin(t * 1.9 + 0.3) - 0.1 * windup + 0.1 * kick + 0.16 * stunBlend, 0.12 * Math.sin(t * 0.9) * (1 - windup), 0.05 * stunBlend * Math.sin(t * 2.2));
        const crank = p < hitAt ? Math.sin(p * 22) * windup : 0;
        bones.driverArm.rotation.set(-0.2 + 0.22 * Math.sin(t * 1.6) * (1 - Math.min(1, windup * 2)) - 0.55 * windup + crank * 0.4 + 0.28 * strike + 0.15 * stunBlend, 0, 0);
        // 旗帜
        bones.banner.position.set(basePos.banner.x, basePos.banner.y + 0.02 * Math.abs(Math.sin(walkPhase * 2)) * mv, basePos.banner.z);
        bones.banner.rotation.set(0.09 * Math.sin(t * 1.6 + seed) + 0.3 * mv + 0.26 * windup + 0.38 * kick, 0, 0.07 * Math.sin(t * 1.15 + seed * 1.7) + 0.05 * sw * mv);
        if (fx && attackPlaying && p >= hitAt * 0.98 && hitQ < 0.9) {
          const env = Math.sin(clamp01(hitQ / 0.9) * Math.PI);
          fx.visible = true;
          fx.position.set(spec.fxPos[0], spec.fxPos[1], spec.fxPos[2] + 0.3 * hitQ - 0.15 * kick);
          fx.scale.setScalar(0.7 + 0.95 * env + 0.4 * hitQ);
          fx.rotation.set(0, hitQ * 2.2 + seed, 0.2 * hitQ);
          pack.fx.opacity = env * 0.92;
        }
      } else {
        const fall = fallK;
        rig.position.set(shakeX + 0.1 * fall, 0.05 * fall - Math.abs(deadSettle) * 0.08, -0.1 * fall);
        rig.rotation.set(-0.16 * fall + deadSettle, 0, 0.36 * fall);
        bones.chassis.position.set(basePos.chassis.x, basePos.chassis.y - 0.04 * fall, basePos.chassis.z);
        bones.chassis.rotation.set(-0.06 * fall, 0, 0);
        bones.wheelL.rotation.set(wheelSpin, 0, 0);
        bones.wheelR.rotation.set(wheelSpin, 0, 0);
        bones.turret.position.set(basePos.turret.x, basePos.turret.y - 0.06 * fall, basePos.turret.z);
        bones.turret.rotation.set(0.22 * fall, 0.1 * fall, 0.25 * fall);
        bones.bow.position.set(basePos.bow.x, basePos.bow.y, basePos.bow.z);
        bones.bow.scale.set(1, 1, 1);
        bones.bow.rotation.set(0, 0, 0);
        bones.bolt.position.set(basePos.bolt.x, basePos.bolt.y, basePos.bolt.z + 0.1 * fall);
        bones.bolt.rotation.set(0, 0, 0);
        bones.bolt.scale.setScalar(1);
        bones.driver.position.set(basePos.driver.x, basePos.driver.y - 0.06 * fall, basePos.driver.z);
        bones.driver.rotation.set(0.3 * fall, 0, 0.2 * fall);
        bones.driverHead.rotation.set(0.32 * fall, 0, 0.25 * fall);
        bones.driverArm.rotation.set(0.4 * fall, 0, 0.3 * fall);
        bones.banner.position.set(basePos.banner.x, basePos.banner.y - 1.45 * fall, basePos.banner.z);
        bones.banner.rotation.set(-1.32 * fall + 0.08 * Math.sin(t * 2.1) * (1 - fall), 0, 0.25 * fall);
      }
    } else {
      // —— 主宰先锋 ——
      if (!deadActive) {
        rig.position.set(
          shakeX + 0.02 * windup,
          spawnLift + 0.035 * Math.abs(cw) * mv - 0.022 * mv + 0.015 * Math.sin(t * 1.5 + 0.2) * (1 - mv) - 0.06 * windup - 0.05 * strike,
          shakeZ + 0.28 * strike + 0.06 * windup,
        );
        rig.rotation.set(0.035 * mv + 0.05 * strike + 0.03 * hitK, 0, 0.018 * Math.sin(t * 0.8) * (1 - mv) + Math.sin(t * 59) * 0.018 * hitK);
        bones.hips.position.set(basePos.hips.x, basePos.hips.y - 0.025 * mv + 0.05 * Math.abs(cw) * mv - 0.07 * windup - 0.06 * strike, basePos.hips.z);
        bones.hips.rotation.set(0.02 * mv, sw * 0.11 * mv, -sw * 0.04 * mv);
        bones.torso.rotation.set(
          0.035 + 0.09 * mv + 0.02 * Math.sin(t * 1.5 + 0.4) + 0.06 * windup + 0.3 * strike + 0.06 * stunBlend,
          -sw * 0.14 * mv - 0.36 * windup + 0.42 * strike,
          sw * 0.045 * mv + 0.06 * stunBlend * Math.sin(t * 2.2),
        );
        bones.head.rotation.set(
          -0.03 - 0.04 * mv + 0.025 * Math.sin(t * 1.5 + 0.9) - 0.16 * windup - 0.14 * strike + 0.2 * stunBlend,
          sw * 0.07 * mv + 0.22 * windup - 0.26 * strike,
          -sw * 0.03 * mv + 0.14 * stunBlend * Math.sin(t * 2.6),
        );
        bones.cape.rotation.set(
          0.12 + 0.06 * Math.sin(t * 1.25 + 0.5) + 0.36 * mv + 0.1 * Math.sin(walkPhase * 2) * mv + 0.24 * windup + 0.4 * strike,
          0,
          0.07 * Math.sin(t * 1.05 + 1.3) + 0.07 * sw * mv,
        );
        bones.banner.rotation.set(
          0.08 * Math.sin(t * 1.5 + 0.6) + 0.24 * mv + 0.12 * Math.sin(walkPhase * 2 + 0.2) * mv + 0.2 * windup + 0.3 * strike,
          0,
          0.08 * Math.sin(t * 1.1 + 2.1),
        );
        bones.tail.rotation.set(0.05 * Math.sin(t * 1.4) + 0.08 * mv, 0.26 * Math.sin(t * 1.25) + 0.17 * sw * mv + 0.15 * windup, 0.06 * Math.sin(t * 1.7 + 0.4));
        bones.legL.rotation.set(sw * 0.42 * mv - 0.1 * windup + 0.36 * strike - 0.06 * stunBlend, 0, -0.02);
        bones.legR.rotation.set(-sw * 0.42 * mv + 0.08 * windup - 0.32 * strike + 0.06 * stunBlend, 0, 0.02);
        // 右臂巨剑：前摇上举 → 劈砍
        bones.armR.rotation.set(
          -0.05 - 0.05 * sw * mv - 0.88 * windup + 1.45 * strike + 0.14 * stunBlend,
          0.04,
          0.42 + 0.22 * windup - 0.12 * strike - 0.24 * stunBlend,
        );
        // 左臂龙盾：护于身前
        bones.armL.rotation.set(-0.12 + 0.07 * sw * mv - 0.32 * windup - 0.44 * strike + 0.12 * stunBlend, 0, -0.12 - 0.08 * strike - 0.2 * stunBlend);
        bones.orbit.position.set(basePos.orbit.x, basePos.orbit.y + 0.07 * Math.sin(t * 1.7 + 0.8) + 0.14 * windup - 0.12 * strike, basePos.orbit.z);
        bones.orbit.rotation.set(0.07 * Math.sin(t * 0.8), orbitAngle, 0.05 * Math.cos(t * 0.7));
        bones.orbit.scale.setScalar(1 + 0.05 * Math.sin(t * 1.4) + 0.18 * windup + 0.22 * strike);
        if (fx && attackPlaying && p >= hitAt * 0.97 && hitQ < 0.94) {
          const env = Math.sin(clamp01(hitQ / 0.94) * Math.PI);
          fx.visible = true;
          fx.position.set(spec.fxPos[0], spec.fxPos[1] - 0.85 * hitQ, spec.fxPos[2] + 0.55 * hitQ);
          fx.scale.setScalar(0.82 + 0.36 * env + 0.2 * hitQ);
          fx.rotation.set(0.26 - 0.55 * hitQ, -0.75 + 1.5 * hitQ, -0.16 * hitQ);
          pack.fx.opacity = env * 0.82;
        }
      } else {
        const fall = fallK;
        rig.position.set(shakeX, 0.18 * fall - Math.abs(deadSettle) * 0.14, -0.3 * fall);
        rig.rotation.set(-1.3 * fall + deadSettle, 0, 0.12 * fall);
        bones.hips.position.set(basePos.hips.x, basePos.hips.y - 0.1 * fall, basePos.hips.z);
        bones.hips.rotation.set(0, 0, 0);
        bones.torso.rotation.set(-0.12 * fall, 0.08 * fall, 0.05 * fall);
        bones.head.rotation.set(-0.26 * fall, 0.18 * fall, 0.22 * fall);
        bones.cape.rotation.set(0.4 * fall + 0.05 * Math.sin(t * 1.4) * (1 - fall), 0, 0.15 * fall);
        bones.banner.position.set(basePos.banner.x, basePos.banner.y - 1.9 * fall, basePos.banner.z);
        bones.banner.rotation.set(-1.3 * fall + 0.1 * Math.sin(t * 1.9) * (1 - fall), 0, 0.3 * fall);
        bones.tail.rotation.set(0.3 * fall, 0.2 * fall, 0);
        bones.legL.rotation.set(0.32 * fall, 0, -0.18 * fall);
        bones.legR.rotation.set(-0.12 * fall, 0, 0.2 * fall);
        bones.armR.rotation.set(0.48 * fall, 0, 0.55 * fall);
        bones.armL.rotation.set(0.4 * fall, 0, -0.52 * fall);
        bones.orbit.position.set(basePos.orbit.x, basePos.orbit.y - 1.05 * fall, basePos.orbit.z);
        bones.orbit.rotation.set(0.4 * fall, orbitAngle, 0.2 * fall);
        bones.orbit.scale.setScalar(1 - 0.4 * fall);
      }
    }

    flash.update(dt);
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    flash.reset();
    skeleton.dispose();
    for (const mesh of skinnedMeshes) mesh.removeFromParent();
    fx?.removeFromParent();
    ring?.removeFromParent();
    releaseGeometryEntry(kind);
    for (const m of pack.all) m.dispose();
    if (group.parent) group.parent.remove(group);
    group.clear();
  };

  // 初始姿态同步（未调用 update 直接渲染时也处于 idle 姿态）。
  update(0, { action: 'idle', hpPct: 1, speed: 1 });

  return {
    group,
    height: spec.height,
    radius: spec.radius,
    update,
    playAction,
    flash(color = '#ffffff', duration = 0.14): void {
      if (disposed || deadActive) return;
      flash.flash(color, duration, 0.9);
      hitT = Math.max(hitT, Math.min(0.16, duration * 0.9));
    },
    dispose,
    ...({ triangleCount, kind, team } as Record<string, unknown>),
  } as AnimatedModel;
}
