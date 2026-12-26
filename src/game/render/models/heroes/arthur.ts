/**
 * 亚瑟 · 圣骑之力 — 圣光骑士团守望者。
 * 视觉：厚重银金板甲、狮鹫肩甲、金色日轮圣印、蓝/红队色披风与战袍、鸢盾 + 圣光巨剑。
 * 身高约 3.0，重心宽稳；所有部件在模型空间（脚底原点、+Z 朝前）直接雕塑。
 */
import type { HeroAssembler, Vec3 } from '../heroParts';
import { starShape, shieldShape } from '../heroParts';
import { addHeroFace, C, SIDE_SIGNS } from './common';

export function buildArthur(b: HeroAssembler): void {
  const P = b.pal;
  const blue = P.teamMain;
  const blueHi = P.teamLight;
  const blueDk = P.teamDark;
  const gold = C.gold;
  const goldHi = C.goldHi;
  const goldLo = C.goldLo;
  const steel = C.steel;
  const steelHi = C.steelHi;
  const steelLo = C.steelLo;
  const crestRed = '#c23a3a';

  /* --------------------------- rig joints --------------------------- */
  b.node('body', 'root', [0, 1.34, 0]);
  b.node('spine', 'body', [0, 1.56, 0]);
  b.node('chest', 'spine', [0, 1.8, 0]);
  b.node('neck', 'chest', [0, 2.36, 0]);
  b.node('head', 'neck', [0, 2.48, 0]);
  b.node('upperArmL', 'chest', [0.52, 2.28, 0.02]);
  b.node('forearmL', 'upperArmL', [0.66, 1.86, 0.06]);
  b.node('handL', 'forearmL', [0.75, 1.44, 0.1]);
  b.node('offhand', 'handL', [0.82, 1.42, 0.14]);
  b.node('upperArmR', 'chest', [-0.52, 2.28, 0.02]);
  b.node('forearmR', 'upperArmR', [-0.66, 1.86, 0.06]);
  b.node('handR', 'forearmR', [-0.75, 1.44, 0.1]);
  b.node('weapon', 'handR', [-0.78, 1.42, 0.14]);
  b.node('thighL', 'body', [0.24, 1.32, 0]);
  b.node('shinL', 'thighL', [0.26, 0.74, 0.02]);
  b.node('footL', 'shinL', [0.27, 0.17, 0.03]);
  b.node('thighR', 'body', [-0.24, 1.32, 0]);
  b.node('shinR', 'thighR', [-0.26, 0.74, 0.02]);
  b.node('footR', 'shinR', [-0.27, 0.17, 0.03]);
  b.node('cape1', 'chest', [0, 2.32, -0.34]);
  b.node('cape2', 'cape1', [0, 1.5, -0.48]);
  b.node('skirtF', 'body', [0, 1.44, 0.3]);
  b.node('skirtB', 'body', [0, 1.44, -0.28]);
  b.node('halo', 'chest', [0, 2.44, -0.6]);

  /* ------------------------------ legs ------------------------------ */
  for (const s of SIDE_SIGNS) {
    const thigh = s === 1 ? 'thighL' : 'thighR';
    const shin = s === 1 ? 'shinL' : 'shinR';
    const foot = s === 1 ? 'footL' : 'footR';
    const fx = s * 0.27;

    // ---- foot / sabaton ----
    b.box(foot, 'cloth', C.leatherDark, { p: [fx, 0.045, 0.09], s: [0.26, 0.07, 0.5], grad: '#22150f' });
    b.sphere(foot, 'metal', steelLo, { p: [fx, 0.145, 0.0], s: [0.158, 0.16, 0.19], ws: 16, hs: 10, grad: C.iron });
    b.sphere(foot, 'metal', steel, {
      p: [fx, 0.118, 0.265],
      s: [0.158, 0.118, 0.255],
      ws: 18,
      hs: 10,
      grad: steelLo,
    });
    b.torus(foot, 'metal', gold, {
      p: [fx, 0.118, 0.13],
      r: [Math.PI / 2, 0, 0],
      R: 0.152,
      tube: 0.03,
      s: [1, 1.62, 1],
      radial: 18,
      tubular: 8,
    });
    b.extrude(foot, 'metal', gold, {
      shape: starShape(8, 0.075, 0.034),
      depth: 0.03,
      p: [fx, 0.175, 0.47],
      r: [-0.55, 0, 0],
      s: [1, 1.15, 1],
    });
    b.sphere(foot, 'metal', gold, { p: [fx, 0.1, 0.5], s: [0.06, 0.045, 0.035], ws: 10, hs: 6 });

    // ---- shin / greave ----
    b.rod(shin, 'cloth', blueDk, [s * 0.265, 0.2, 0.02], [s * 0.26, 0.74, 0.02], 0.115, 0.155, {
      radial: 12,
      grad: '#0b1426',
    });
    b.rod(shin, 'metal', steel, [s * 0.265, 0.21, 0.045], [s * 0.26, 0.69, 0.055], 0.14, 0.18, {
      radial: 16,
      grad: steelLo,
      cap: 'both',
    });
    b.rod(shin, 'metal', gold, [s * 0.265, 0.23, 0.175], [s * 0.26, 0.66, 0.205], 0.022, 0.038, { radial: 8 });
    b.sphere(shin, 'metal', steelHi, { p: [s * 0.26, 0.75, 0.075], s: [0.168, 0.162, 0.182], ws: 18, hs: 10, grad: steel });
    b.torus(shin, 'metal', gold, { p: [s * 0.26, 0.74, 0.13], r: [1.05, 0, 0], R: 0.13, tube: 0.03 });
    b.leaf(shin, 'metal', gold, {
      p: [s * 0.325, 0.87, 0.06],
      r: [0.06, 0, s * 0.55],
      width: 0.14,
      height: 0.32,
      depth: 0.05,
      grad: goldLo,
    });
    b.sphere(shin, 'teamGlow', '#ffffff', { p: [s * 0.335, 0.62, 0.04], s: [0.03, 0.04, 0.025], ws: 8, hs: 6 });
    b.leaf(shin, 'metal', gold, {
      p: [s * 0.365, 0.54, 0.04],
      r: [0, 0, -s * 0.9],
      width: 0.11,
      height: 0.24,
      depth: 0.04,
      grad: goldLo,
    });
    b.torus(shin, 'metal', gold, { p: [s * 0.265, 0.27, 0.035], r: [Math.PI / 2, 0, 0], R: 0.142, tube: 0.028, radial: 18 });

    // ---- thigh / cuisse ----
    b.rod(thigh, 'cloth', blueDk, [s * 0.26, 0.78, 0.02], [s * 0.245, 1.26, 0.0], 0.17, 0.225, {
      radial: 14,
      grad: '#0b1426',
    });
    b.sphere(thigh, 'metal', steel, { p: [s * 0.25, 1.04, 0.075], s: [0.2, 0.27, 0.2], ws: 18, hs: 12, grad: steelLo });
    b.sphere(thigh, 'metal', steelHi, {
      p: [s * 0.335, 1.02, 0.0],
      s: [0.14, 0.245, 0.2],
      r: [0, 0, -s * 0.1],
      ws: 18,
      hs: 12,
      grad: steel,
    });
    b.torus(thigh, 'metal', gold, {
      p: [s * 0.252, 0.985, 0.02],
      r: [Math.PI / 2, 0, s * 0.06],
      R: 0.21,
      tube: 0.034,
      radial: 20,
    });
    b.leaf(thigh, 'metal', gold, {
      p: [s * 0.4, 1.16, 0.09],
      r: [0.05, 0, -s * 0.75],
      width: 0.12,
      height: 0.28,
      depth: 0.04,
      grad: goldLo,
    });
    b.torus(thigh, 'teamGlow', '#ffffff', {
      p: [s * 0.335, 1.02, 0.13],
      r: [0.05, s * 0.4, 0],
      R: 0.055,
      tube: 0.018,
    });
  }

  /* ---------------------- hips, belt & tassets ---------------------- */
  b.sphere('body', 'cloth', blueDk, { p: [0, 1.36, 0.0], s: [0.37, 0.28, 0.29], ws: 20, hs: 12, grad: '#0b1426' });
  b.torus('body', 'metal', gold, { p: [0, 1.5, 0.01], r: [Math.PI / 2, 0, 0], R: 0.385, tube: 0.06, radial: 28, tubular: 10, grad: goldLo });
  b.torus('body', 'cloth', C.leather, { p: [0, 1.43, 0.01], r: [Math.PI / 2, 0, 0], R: 0.395, tube: 0.04, radial: 24, tubular: 8, grad: C.leatherDark });
  b.sphere('body', 'metal', gold, { p: [0, 1.5, 0.38], s: [0.15, 0.12, 0.055], ws: 16, hs: 8 });
  b.extrude('body', 'metal', gold, { shape: starShape(8, 0.2, 0.095), depth: 0.05, p: [0, 1.5, 0.4] });
  b.octa('body', 'teamGlow', '#ffffff', { p: [0, 1.5, 0.45], s: [0.075, 0.115, 0.045] });
  b.sphere('body', 'cloth', C.white, { p: [0, 1.56, 0.33], s: [0.11, 0.07, 0.06], ws: 12, hs: 8, grad: '#cfc3ae' });

  for (const s of SIDE_SIGNS) {
    // layered hip plates
    b.sphere('body', 'metal', steel, {
      p: [s * 0.41, 1.29, 0.05],
      s: [0.105, 0.25, 0.26],
      r: [0, 0, -s * 0.12],
      ws: 16,
      hs: 10,
      grad: steelLo,
    });
    b.sphere('body', 'metal', steelHi, {
      p: [s * 0.46, 1.09, 0.06],
      s: [0.085, 0.205, 0.225],
      r: [0, 0, -s * 0.22],
      ws: 16,
      hs: 10,
      grad: steel,
    });
    b.sphere('body', 'metal', steelLo, {
      p: [s * 0.38, 1.24, -0.14],
      s: [0.115, 0.235, 0.2],
      r: [0, 0, -s * 0.1],
      ws: 14,
      hs: 10,
      grad: C.iron,
    });
    b.rod('body', 'metal', gold, [s * 0.42, 0.95, 0.26], [s * 0.44, 0.99, 0.0], 0.03, 0.034, { radial: 8 });
    b.rod('body', 'metal', gold, [s * 0.49, 1.03, 0.24], [s * 0.5, 1.07, 0.02], 0.024, 0.028, { radial: 8 });
    for (let k = 0; k < 3; k++) {
      b.sphere('body', 'metal', goldHi, {
        p: [s * (0.47 + k * 0.005), 1.32 - k * 0.115, 0.225 - k * 0.006],
        s: 0.034,
        ws: 8,
        hs: 6,
        grad: gold,
      });
    }
  }

  // front tabard (sways with skirtF)
  b.cape('skirtF', 'cloth', blue, {
    p: [0, 1.44, 0.3],
    r: [-0.07, 0, 0],
    width: 0.46,
    height: 0.8,
    seg: 10,
    wave: 0.03,
    flare: 0.06,
    point: 0.16,
    folds: 3,
    foldDepth: 0.025,
    grad: blueDk,
    trim: gold,
    trimSize: 0.13,
  });
  b.extrude('skirtF', 'metal', gold, { shape: starShape(8, 0.135, 0.062), depth: 0.035, p: [0, 1.14, 0.395], r: [0.07, 0, 0] });
  b.octa('skirtF', 'teamGlow', '#ffffff', { p: [0, 1.14, 0.43], s: [0.05, 0.075, 0.03] });
  b.rod('skirtF', 'metal', gold, [-0.2, 0.82, 0.34], [0.2, 0.82, 0.34], 0.024, 0.024, { radial: 8 });
  b.leaf('skirtF', 'metal', gold, { p: [0, 0.69, 0.36], r: [0.08, 0, Math.PI], width: 0.34, height: 0.34, depth: 0.035, grad: goldLo });
  b.octa('skirtF', 'teamGlow', '#ffffff', { p: [0, 0.77, 0.4], s: [0.035, 0.055, 0.025] });
  // back tabard
  b.cape('skirtB', 'cloth', blue, {
    p: [0, 1.44, -0.28],
    r: [0.09, 0, 0],
    width: 0.56,
    height: 0.9,
    seg: 10,
    wave: 0.04,
    flare: 0.14,
    point: 0.2,
    folds: 3,
    foldDepth: 0.035,
    grad: blueDk,
    trim: gold,
    trimSize: 0.12,
  });

  /* ------------------------------ torso ----------------------------- */
  b.sphere('spine', 'cloth', blueDk, { p: [0, 1.62, 0.02], s: [0.33, 0.26, 0.25], ws: 18, hs: 10, grad: '#0b1426' });
  for (let i = 0; i < 3; i++) {
    b.sphere('spine', 'metal', steelHi, {
      p: [0, 1.55 + i * 0.1, 0.24 + i * 0.008],
      s: [0.255 - i * 0.012, 0.074, 0.12],
      ws: 18,
      hs: 8,
      grad: steelLo,
    });
    b.rod('spine', 'metal', gold, [-0.155, 1.51 + i * 0.1, 0.335 + i * 0.008], [0.155, 1.51 + i * 0.1, 0.335 + i * 0.008], 0.014, 0.014, {
      radial: 8,
    });
  }
  for (const s of SIDE_SIGNS) {
    b.sphere('spine', 'metal', steel, { p: [s * 0.29, 1.63, 0.05], s: [0.11, 0.2, 0.22], ws: 14, hs: 10, grad: steelLo });
    b.sphere('spine', 'cloth', blueDk, { p: [s * 0.27, 1.56, -0.14], s: [0.13, 0.22, 0.14], ws: 12, hs: 8, grad: '#0b1426' });
  }
  // cuirass
  b.sphere('chest', 'metal', steelHi, { p: [0, 1.98, 0.05], s: [0.46, 0.36, 0.33], ws: 24, hs: 16, grad: steel });
  b.sphere('chest', 'metal', steelHi, { p: [0.17, 2.06, 0.245], s: [0.2, 0.155, 0.13], ws: 18, hs: 10, grad: steel });
  b.sphere('chest', 'metal', steelHi, { p: [-0.17, 2.06, 0.245], s: [0.2, 0.155, 0.13], ws: 18, hs: 10, grad: steel });
  b.rod('chest', 'metal', gold, [0, 1.8, 0.35], [0, 2.22, 0.29], 0.022, 0.038, { radial: 10 });
  for (const s of SIDE_SIGNS) {
    b.sphere('chest', 'metal', steel, { p: [s * 0.385, 1.88, 0.06], s: [0.12, 0.24, 0.24], ws: 16, hs: 10, grad: steelLo });
    b.rod('chest', 'metal', gold, [s * 0.04, 2.29, 0.275], [s * 0.33, 2.23, 0.19], 0.03, 0.036, { radial: 8 });
    b.rod('chest', 'metal', gold, [s * 0.38, 1.98, 0.25], [s * 0.42, 1.8, 0.16], 0.022, 0.028, { radial: 8 });
    b.sphere('chest', 'metal', goldHi, { p: [s * 0.31, 2.245, 0.2], s: 0.045, ws: 10, hs: 6, grad: gold });
  }
  // gorget
  b.cyl('chest', 'metal', steel, { p: [0, 2.33, 0.01], rBot: 0.25, rTop: 0.18, h: 0.16, radial: 20, grad: steelLo });
  b.torus('chest', 'metal', gold, { p: [0, 2.41, 0.01], r: [Math.PI / 2, 0, 0], R: 0.185, tube: 0.032, radial: 24 });
  b.sphere('chest', 'teamGlow', '#ffffff', { p: [0, 2.34, 0.235], s: [0.055, 0.075, 0.035], r: [0.2, 0, 0], ws: 10, hs: 8 });
  // chest sun emblem
  b.extrude('chest', 'metal', gold, { shape: starShape(8, 0.185, 0.088), depth: 0.045, p: [0, 2.01, 0.39] });
  b.octa('chest', 'teamGlow', '#ffffff', { p: [0, 2.01, 0.445], s: [0.075, 0.11, 0.045] });
  for (const s of SIDE_SIGNS) {
    b.leaf('chest', 'metal', gold, { p: [s * 0.225, 2.01, 0.34], r: [0, 0, -s * 0.95], width: 0.1, height: 0.28, depth: 0.04, grad: goldLo });
  }
  // backplate & spine ridge
  b.sphere('chest', 'metal', steel, { p: [0, 2.0, -0.13], s: [0.4, 0.34, 0.22], ws: 20, hs: 12, grad: steelLo });
  b.rod('chest', 'metal', gold, [0, 1.78, -0.31], [0, 2.27, -0.28], 0.035, 0.05, { radial: 8 });
  for (let i = 0; i < 3; i++) {
    b.sphere('chest', 'metal', gold, { p: [0, 1.88 + i * 0.14, -0.33 - i * 0.01], s: [0.075, 0.035, 0.05], ws: 10, hs: 6 });
  }
  // white fur collar / royal mantle
  for (let i = -2; i <= 2; i++) {
    b.sphere('chest', 'cloth', '#f6eddc', {
      p: [i * 0.145, 2.41 - Math.abs(i) * 0.035, -0.16 - Math.abs(i) * 0.02],
      s: [0.15, 0.115, 0.14],
      ws: 14,
      hs: 8,
      grad: '#c9bca4',
    });
  }
  for (const s of SIDE_SIGNS) {
    b.sphere('chest', 'cloth', '#f6eddc', {
      p: [s * 0.33, 2.36, -0.05],
      s: [0.15, 0.105, 0.15],
      ws: 12,
      hs: 8,
      grad: '#c9bca4',
    });
  }

  /* ----------------------------- pauldrons -------------------------- */
  for (const s of SIDE_SIGNS) {
    b.sphere('chest', 'cloth', blueDk, { p: [s * 0.46, 2.22, 0.0], s: [0.24, 0.2, 0.26], ws: 14, hs: 10 });
    // layered dome plates
    b.sphere('chest', 'metal', steelHi, {
      p: [s * 0.59, 2.3, 0.02],
      s: [0.3, 0.245, 0.32],
      r: [0, 0, -s * 0.24],
      ws: 22,
      hs: 14,
      grad: steel,
    });
    b.sphere('chest', 'metal', steel, {
      p: [s * 0.68, 2.15, 0.02],
      s: [0.23, 0.16, 0.285],
      r: [0, 0, -s * 0.4],
      ws: 18,
      hs: 10,
      grad: steelLo,
    });
    b.sphere('chest', 'metal', steelLo, {
      p: [s * 0.63, 2.18, 0.205],
      s: [0.18, 0.145, 0.15],
      r: [0, 0, -s * 0.3],
      ws: 14,
      hs: 10,
      grad: C.iron,
    });
    // gold rim swirl
    b.torus('chest', 'metal', gold, {
      p: [s * 0.6, 2.225, 0.025],
      r: [1.22, 0, -s * 0.26],
      R: 0.285,
      tube: 0.038,
      radial: 24,
      tubular: 8,
      s: [1, 1.04, 1],
      grad: goldLo,
    });
    b.rod('chest', 'metal', gold, [s * 0.46, 2.37, 0.25], [s * 0.77, 2.2, 0.215], 0.032, 0.036, { radial: 8 });
    b.rod('chest', 'metal', gold, [s * 0.77, 2.2, 0.215], [s * 0.81, 2.02, 0.16], 0.028, 0.032, { radial: 8 });
    // wing-like crest blades
    b.leaf('chest', 'metal', gold, {
      p: [s * 0.66, 2.53, -0.02],
      r: [0.1, 0, -s * 0.42],
      width: 0.18,
      height: 0.36,
      depth: 0.055,
      grad: goldLo,
    });
    b.leaf('chest', 'metal', goldHi, {
      p: [s * 0.77, 2.46, 0.0],
      r: [0.1, 0, -s * 0.85],
      width: 0.13,
      height: 0.25,
      depth: 0.045,
      grad: gold,
    });
    b.sphere('chest', 'teamGlow', '#ffffff', { p: [s * 0.66, 2.26, 0.245], s: [0.055, 0.075, 0.035], ws: 10, hs: 8 });
    // team-coloured plume ribbons trailing behind each shoulder
    b.ribbon('chest', 'cloth', blue, {
      points: [
        [s * 0.66, 2.28, -0.22],
        [s * 0.75, 2.02, -0.48],
        [s * 0.8, 1.62, -0.62],
        [s * 0.72, 1.24, -0.62],
        [s * 0.6, 0.98, -0.54],
      ],
      width: 0.17,
      widthEnd: 0.055,
      grad: blueHi,
    });
  }

  /* ------------------------------- cape ----------------------------- */
  b.cape('cape1', 'cloth', blue, {
    p: [0, 2.32, -0.35],
    r: [0.16, 0, 0],
    width: 1.24,
    height: 0.86,
    seg: 12,
    wave: 0.13,
    flare: 0.12,
    point: 0.12,
    folds: 4,
    foldDepth: 0.07,
    grad: blueDk,
  });
  b.extrude('cape1', 'metal', gold, {
    shape: starShape(10, 0.155, 0.07),
    depth: 0.03,
    p: [0, 1.94, -0.52],
    r: [0.16, Math.PI, 0],
  });
  b.octa('cape1', 'teamGlow', '#ffffff', { p: [0, 1.94, -0.555], s: [0.05, 0.078, 0.03], r: [0.16, 0, 0] });
  b.cape('cape2', 'cloth', blue, {
    p: [0, 1.53, -0.5],
    r: [0.2, 0, 0],
    width: 1.34,
    height: 0.88,
    seg: 12,
    wave: 0.16,
    flare: 0.1,
    point: 0.2,
    folds: 4,
    foldDepth: 0.09,
    grad: blueDk,
    trim: gold,
    trimSize: 0.075,
  });

  /* ------------------------------- halo ----------------------------- */
  // A sun-halo of slim rays framing the crown (reads from the front as a radiant
  // ring around the head, and from behind as an ornate halo over the cape).
  const hy = 2.44;
  const hz = -0.6;
  b.torus('halo', 'metal', gold, { p: [0, hy, hz], R: 0.42, tube: 0.028, radial: 30, tubular: 8, grad: goldLo });
  b.torus('halo', 'glow', '#ffffff', { p: [0, hy, hz + 0.022], R: 0.345, tube: 0.013, radial: 28, tubular: 6 });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const long = i % 2 === 0;
    const r0 = 0.455;
    const r1 = long ? 0.67 : 0.565;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    b.rod(
      'halo',
      'metal',
      goldHi,
      [ca * r0, hy + sa * r0, hz],
      [ca * r1, hy + sa * r1, hz],
      long ? 0.032 : 0.026,
      0.008,
      { radial: 6, grad: gold },
    );
    if (long) {
      b.sphere('halo', 'glow', '#ffffff', { p: [ca * (r1 + 0.035), hy + sa * (r1 + 0.035), hz], s: 0.028, ws: 8, hs: 6 });
    }
  }
  b.octa('halo', 'teamGlow', '#ffffff', { p: [0, hy, hz + 0.03], s: [0.075, 0.11, 0.034] });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    b.octa('halo', 'teamGlow', '#ffffff', { p: [Math.cos(a) * 0.22, hy + Math.sin(a) * 0.22, hz + 0.025], s: [0.026, 0.045, 0.018] });
  }

  /* ------------------------------- arms ----------------------------- */
  for (const s of SIDE_SIGNS) {
    const upper = s === 1 ? 'upperArmL' : 'upperArmR';
    const fore = s === 1 ? 'forearmL' : 'forearmR';
    const hand = s === 1 ? 'handL' : 'handR';

    // ---- upper arm ----
    b.rod(upper, 'cloth', blueDk, [s * 0.5, 2.26, 0.02], [s * 0.66, 1.87, 0.06], 0.155, 0.125, {
      radial: 14,
      grad: '#0b1426',
    });
    b.sphere(upper, 'metal', steel, {
      p: [s * 0.59, 2.09, 0.03],
      s: [0.165, 0.205, 0.175],
      ws: 16,
      hs: 10,
      grad: steelLo,
    });
    b.torus(upper, 'metal', gold, {
      p: [s * 0.625, 1.95, 0.045],
      r: [Math.PI / 2 - 0.2, 0, s * 0.36],
      R: 0.15,
      tube: 0.028,
      radial: 18,
    });
    b.sphere(upper, 'metal', steelLo, { p: [s * 0.66, 1.855, 0.055], s: [0.135, 0.135, 0.15], ws: 14, hs: 8, grad: C.iron });

    // ---- forearm / vambrace ----
    b.rod(fore, 'cloth', blueDk, [s * 0.66, 1.84, 0.06], [s * 0.75, 1.46, 0.1], 0.125, 0.1, { radial: 12, grad: '#0b1426' });
    b.rod(fore, 'metal', steel, [s * 0.665, 1.83, 0.06], [s * 0.75, 1.475, 0.1], 0.158, 0.125, {
      radial: 16,
      grad: steelLo,
      cap: 'both',
    });
    b.sphere(fore, 'metal', steelHi, {
      p: [s * 0.755, 1.66, 0.075],
      s: [0.105, 0.205, 0.17],
      r: [0, 0, s * 0.16],
      ws: 16,
      hs: 10,
      grad: steel,
    });
    b.rod(fore, 'metal', gold, [s * 0.69, 1.8, 0.185], [s * 0.79, 1.49, 0.2], 0.026, 0.03, { radial: 8 });
    b.torus(fore, 'metal', gold, { p: [s * 0.752, 1.485, 0.1], r: [Math.PI / 2 - 0.15, 0, s * 0.24], R: 0.126, tube: 0.03, radial: 20 });
    b.sphere(fore, 'teamGlow', '#ffffff', { p: [s * 0.815, 1.68, 0.14], s: [0.035, 0.05, 0.03], ws: 8, hs: 6 });
    b.leaf(fore, 'metal', goldLo, {
      p: [s * 0.825, 1.84, 0.05],
      r: [0.2, 0, -s * 0.9],
      width: 0.1,
      height: 0.26,
      depth: 0.04,
      grad: gold,
    });

    // ---- hand / gauntlet ----
    b.sphere(hand, 'metal', steel, { p: [s * 0.765, 1.36, 0.12], s: [0.128, 0.15, 0.14], ws: 16, hs: 10, grad: steelLo });
    b.sphere(hand, 'metal', steelHi, { p: [s * 0.78, 1.38, 0.205], s: [0.1, 0.115, 0.075], ws: 14, hs: 8, grad: steel });
    b.sphere(hand, 'metal', steelHi, { p: [s * 0.73, 1.36, 0.23], s: [0.05, 0.085, 0.065], ws: 12, hs: 8, grad: steel });
    b.sphere(hand, 'metal', gold, { p: [s * 0.76, 1.44, 0.215], s: [0.075, 0.035, 0.055], ws: 10, hs: 6, grad: goldLo });
    for (let k = 0; k < 3; k++) {
      b.sphere(hand, 'metal', steelLo, {
        p: [s * (0.7 + k * 0.055), 1.27, 0.205],
        s: [0.042, 0.078, 0.062],
        ws: 10,
        hs: 6,
        grad: C.iron,
      });
    }
    b.sphere(hand, 'metal', steelLo, { p: [s * 0.66, 1.34, 0.16], s: [0.05, 0.075, 0.06], ws: 10, hs: 6, grad: C.iron });
  }

  /* --------------------------- shield (offhand) --------------------- */
  // Note: the offhand node is parented to handL; parts are authored at rest in
  // front of the left arm facing +Z.
  // NOTE: beveled extrudes grow by depth*0.35 on each side, so the cloth face
  // sits clearly in front of the steel layer (see z values below).
  b.extrude('offhand', 'metal', gold, { shape: shieldShape(0.94, 1.3), depth: 0.07, bevel: true, p: [0.86, 1.62, 0.46], grad: goldLo });
  b.extrude('offhand', 'metal', steelHi, { shape: shieldShape(0.84, 1.18), depth: 0.07, bevel: true, p: [0.86, 1.635, 0.485], grad: steel });
  b.extrude('offhand', 'cloth', blue, { shape: shieldShape(0.72, 1.03), depth: 0.07, p: [0.86, 1.65, 0.53], grad: blueDk });
  b.rod('offhand', 'metal', gold, [0.86, 1.12, 0.575], [0.86, 2.17, 0.575], 0.026, 0.03, { radial: 8 });
  b.extrude('offhand', 'metal', gold, { shape: starShape(8, 0.27, 0.125), depth: 0.05, p: [0.86, 1.68, 0.585] });
  b.octa('offhand', 'teamGlow', '#ffffff', { p: [0.86, 1.68, 0.635], s: [0.088, 0.13, 0.05] });
  b.torus('offhand', 'glow', '#ffffff', { p: [0.86, 1.68, 0.616], R: 0.195, tube: 0.016, radial: 28, tubular: 6 });
  for (const [dx, dy] of [
    [-0.29, 0.32],
    [0.29, 0.32],
    [-0.31, -0.12],
    [0.31, -0.12],
    [-0.15, -0.42],
    [0.15, -0.42],
  ] as [number, number][]) {
    b.sphere('offhand', 'metal', goldHi, { p: [0.86 + dx, 1.66 + dy, 0.578], s: 0.038, ws: 10, hs: 6, grad: gold });
  }
  // shield top crown + team ribbon
  b.leaf('offhand', 'metal', gold, { p: [0.86, 2.33, 0.5], width: 0.22, height: 0.36, depth: 0.055, grad: goldLo });
  b.octa('offhand', 'teamGlow', '#ffffff', { p: [0.86, 2.3, 0.575], s: [0.045, 0.075, 0.03] });
  b.ribbon('offhand', 'cloth', blue, {
    points: [
      [1.26, 2.12, 0.5],
      [1.4, 1.82, 0.47],
      [1.36, 1.42, 0.42],
      [1.24, 1.08, 0.34],
    ],
    width: 0.14,
    widthEnd: 0.05,
    grad: blueHi,
  });
  // ornate back of the shield: steel plate, heraldic boss and arm straps
  b.extrude('offhand', 'metal', steel, { shape: shieldShape(0.74, 1.04), depth: 0.045, p: [0.86, 1.67, 0.405], r: [0, Math.PI, 0], grad: steelLo });
  b.extrude('offhand', 'metal', gold, { shape: starShape(8, 0.16, 0.07), depth: 0.035, p: [0.86, 1.76, 0.378], r: [0, Math.PI, 0] });
  b.octa('offhand', 'metal', goldHi, { p: [0.86, 2.04, 0.37], s: [0.07, 0.085, 0.045] });
  // back straps to the forearm
  b.rod('offhand', 'cloth', C.leather, [0.7, 1.43, 0.2], [0.74, 1.4, 0.38], 0.04, 0.04, { radial: 8, grad: C.leatherDark });
  b.rod('offhand', 'cloth', C.leather, [0.72, 1.66, 0.15], [0.78, 1.62, 0.38], 0.04, 0.04, { radial: 8, grad: C.leatherDark });
  b.sphere('offhand', 'metal', goldHi, { p: [0.77, 1.62, 0.375], s: 0.055, ws: 10, hs: 6, grad: gold });

  /* ---------------------------- sword (weapon) ---------------------- */
  b.rod('weapon', 'cloth', C.leather, [-0.78, 1.27, 0.2], [-0.78, 1.6, 0.2], 0.046, 0.046, { radial: 12, grad: C.leatherDark, cap: 'start' });
  for (const y of [1.32, 1.41, 1.5]) {
    b.torus('weapon', 'metal', gold, { p: [-0.78, y, 0.2], r: [Math.PI / 2, 0, 0], R: 0.05, tube: 0.013, radial: 16, tubular: 6 });
  }
  b.sphere('weapon', 'metal', gold, { p: [-0.78, 1.24, 0.2], s: [0.078, 0.085, 0.078], ws: 14, hs: 10, grad: goldLo });
  b.octa('weapon', 'glow', '#ffffff', { p: [-0.78, 1.17, 0.2], s: [0.038, 0.065, 0.038] });
  // crossguard & quillons
  b.box('weapon', 'metal', gold, { p: [-0.78, 1.615, 0.2], s: [0.46, 0.07, 0.1], grad: goldLo });
  for (const s of SIDE_SIGNS) {
    b.leaf('weapon', 'metal', goldHi, {
      p: [-0.78 + s * 0.25, 1.68, 0.2],
      r: [0, 0, -s * 0.95],
      width: 0.085,
      height: 0.25,
      depth: 0.045,
      grad: gold,
    });
    b.sphere('weapon', 'metal', gold, { p: [-0.78 + s * 0.235, 1.615, 0.2], s: [0.055, 0.055, 0.055], ws: 10, hs: 6 });
  }
  b.octa('weapon', 'teamGlow', '#ffffff', { p: [-0.78, 1.65, 0.27], s: [0.058, 0.085, 0.04] });
  // blade + glowing fuller + rune gems
  b.blade('weapon', 'metal', C.steel, { length: 1.48, width: 0.28, thickness: 0.06, p: [-0.78, 1.64, 0.2], grad: C.steelHi });
  b.rod('weapon', 'glow', '#ffffff', [-0.78, 1.74, 0.237], [-0.78, 2.9, 0.237], 0.02, 0.011, { radial: 6 });
  for (let i = 0; i < 3; i++) {
    b.octa('weapon', 'teamGlow', '#ffffff', { p: [-0.78, 1.95 + i * 0.25, 0.245], s: [0.03, 0.052, 0.022] });
  }
  // glowing pommel tassel
  b.ribbon('weapon', 'cloth', blue, {
    points: [
      [-0.78, 1.18, 0.2],
      [-0.83, 1.04, 0.13],
      [-0.9, 0.86, 0.02],
      [-0.86, 0.66, -0.1],
    ],
    width: 0.075,
    widthEnd: 0.03,
    grad: blueHi,
  });
  b.sphere('weapon', 'metal', gold, { p: [-0.78, 1.14, 0.2], s: 0.035, ws: 8, hs: 6, grad: goldLo });

  /* ------------------------------- head ----------------------------- */
  b.cyl('neck', 'skin', C.skinWarm, { p: [0, 2.43, 0.01], rBot: 0.15, rTop: 0.125, h: 0.2, radial: 16, grad: C.skinShadow });
  b.sphere('head', 'skin', C.skin, { p: [0, 2.69, 0.04], s: [0.222, 0.252, 0.232], ws: 24, hs: 16, grad: C.skinWarm });
  b.sphere('head', 'skin', C.skin, { p: [0, 2.6, 0.085], s: [0.178, 0.14, 0.178], ws: 20, hs: 12, grad: C.skinWarm });
  addHeroFace(b, 'head', {
    head: [0, 2.69, 0.04],
    radius: 0.23,
    skin: C.skin,
    shadow: C.skinShadow,
    eyeSurface: 'cloth',
    eyeColor: '#3f7fd6',
    pupil: '#18233a',
    eyeScale: 0.96,
    browColor: '#6d4622',
    browSurface: 'hair',
    lashColor: '#3d2a1a',
    style: 'hero',
  });

  // hair: swept-back golden brown with short fringe
  const hair = '#96622d';
  const hairDk = '#603b18';
  const hairHi = '#c08a49';
  b.sphere('head', 'hair', hair, { p: [0, 2.78, 0.0], s: [0.25, 0.195, 0.256], ws: 22, hs: 14, grad: hairDk });
  b.sphere('head', 'hair', hairDk, { p: [0, 2.68, -0.1], s: [0.23, 0.24, 0.175], ws: 20, hs: 12, grad: '#3b2410' });
  b.sphere('head', 'hair', hair, { p: [0.1, 2.52, -0.13], s: [0.09, 0.17, 0.085], ws: 12, hs: 8, grad: hairDk });
  b.sphere('head', 'hair', hair, { p: [-0.1, 2.52, -0.13], s: [0.09, 0.17, 0.085], ws: 12, hs: 8, grad: hairDk });
  b.sphere('head', 'hair', hairDk, { p: [0, 2.46, -0.16], s: [0.105, 0.19, 0.08], ws: 12, hs: 8, grad: '#3b2410' });
  b.sphere('head', 'hair', hair, { p: [0.21, 2.67, 0.07], s: [0.046, 0.12, 0.075], ws: 12, hs: 8, grad: hairDk });
  b.sphere('head', 'hair', hair, { p: [-0.21, 2.67, 0.07], s: [0.046, 0.12, 0.075], ws: 12, hs: 8, grad: hairDk });
  const fringe: [number, number, number, number, number][] = [
    [-0.15, 2.85, 0.175, 0.3, -0.2],
    [-0.055, 2.875, 0.212, 0.14, 0.18],
    [0.045, 2.875, 0.215, 0.05, 0.2],
    [0.14, 2.86, 0.185, -0.22, 0.2],
  ];
  for (const [x, y, z, tilt, h] of fringe) {
    b.leaf('head', 'hair', hairHi, {
      p: [x, y, z],
      r: [0.28, 0, Math.PI + tilt],
      width: 0.105,
      height: h,
      depth: 0.045,
      grad: hairDk,
    });
  }
  // swept crown tufts at the back
  for (const [x, rz] of [
    [-0.12, 0.3],
    [0.0, 0.0],
    [0.12, -0.3],
  ] as [number, number][]) {
    b.leaf('head', 'hair', hairHi, {
      p: [x, 2.92, -0.1],
      r: [0.7, 0, Math.PI + rz],
      width: 0.12,
      height: 0.25,
      depth: 0.055,
      grad: hair,
    });
  }
  // golden circlet + crown
  b.torus('head', 'metal', gold, { p: [0, 2.85, 0.03], r: [1.3, 0, 0], R: 0.238, tube: 0.024, radial: 28, tubular: 8, grad: goldLo });
  b.torus('head', 'metal', goldLo, { p: [0, 2.862, 0.028], r: [1.24, 0, 0], R: 0.232, tube: 0.014, radial: 26, tubular: 6 });
  b.extrude('head', 'metal', goldHi, { shape: starShape(8, 0.12, 0.05), depth: 0.045, p: [0, 2.94, 0.205], r: [0.15, 0, 0] });
  b.octa('head', 'teamGlow', '#ffffff', { p: [0, 2.94, 0.25], s: [0.052, 0.088, 0.035] });
  for (const s of SIDE_SIGNS) {
    b.leaf('head', 'metal', gold, {
      p: [s * 0.085, 2.985, 0.155],
      r: [0.12, 0, -s * 0.55],
      width: 0.09,
      height: 0.24,
      depth: 0.045,
      grad: goldLo,
    });
    b.octa('head', 'glow', '#ffffff', { p: [s * 0.2, 2.9, 0.16], s: [0.022, 0.04, 0.02] });
  }
  b.octa('head', 'glow', '#ffffff', { p: [0, 2.855, 0.245], s: [0.026, 0.048, 0.02] });
  // regal plume streaming back from the crown
  b.ribbon('head', 'cloth', blue, {
    points: [
      [0, 3.0, 0.07],
      [0, 3.04, -0.14],
      [0, 2.94, -0.36],
      [0, 2.72, -0.52],
      [0, 2.48, -0.58],
    ],
    width: 0.12,
    widthEnd: 0.045,
    grad: blueHi,
  });
  b.sphere('head', 'metal', gold, { p: [0, 2.99, 0.06], s: [0.06, 0.055, 0.06], ws: 10, hs: 8, grad: goldLo });
  b.octa('head', 'teamGlow', '#ffffff', { p: [0, 3.0, 0.1], s: [0.03, 0.05, 0.025] });

  // sword belt detail at the waist (diagonal strap)
  b.rod('body', 'cloth', C.leather, [-0.34, 1.52, 0.22], [0.28, 1.38, 0.3], 0.04, 0.035, { radial: 8, grad: C.leatherDark });
  b.sphere('body', 'metal', goldHi, { p: [0.2, 1.4, 0.33], s: 0.048, ws: 10, hs: 6, grad: gold });

  // touch of warm accent red in the crest gem / tassel knot
  b.sphere('body', 'cloth', crestRed, { p: [0, 1.55, 0.31], s: [0.05, 0.045, 0.035], ws: 10, hs: 6 });
}

/** Joins are authored in world space; exported so callers can place VFX anchors. */
export const ARTHUR_ANCHORS: Vec3[] = [
  [0, 2.12, -0.6],
  [0.86, 1.7, 0.6],
  [-0.78, 2.9, 0.2],
];
