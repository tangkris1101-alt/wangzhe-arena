/**
 * 李白 · 青莲剑仙 — 仗剑天涯的诗人剑客。
 * 视觉：月白青莲长袍、宽袖、青蓝渐变披风与腰带、银白高马尾、斗笠、酒葫芦、
 * 青莲长剑与环绕周身的剑气飞剑。身高约 2.78。
 */
import type { HeroAssembler } from '../heroParts';
import { starShape } from '../heroParts';
import { addHeroFace, C, SIDE_SIGNS } from './common';

export function buildLibai(b: HeroAssembler): void {
  const P = b.pal;
  const team = P.teamMain;
  const teamHi = P.teamLight;
  const teamDk = P.teamDark;
  const gold = C.gold;
  const goldHi = C.goldHi;
  const goldLo = C.goldLo;
  const steel = C.steel;
  const steelLo = C.steelLo;
  const robe = '#f5f2e9';
  const robeShade = '#d3e4e6';
  const cyan = '#8fd3e2';
  const cyanDeep = '#3d93a8';
  const teal = '#2c7f8c';
  const hair = '#eef2f6';
  const hairTip = '#8fc4da';
  const hairDk = '#a9c3d2';

  /* --------------------------- rig joints --------------------------- */
  b.node('body', 'root', [0, 1.24, 0]);
  b.node('spine', 'body', [0, 1.46, 0]);
  b.node('chest', 'spine', [0, 1.68, 0]);
  b.node('neck', 'chest', [0, 2.2, 0]);
  b.node('head', 'neck', [0, 2.32, 0]);
  b.node('upperArmL', 'chest', [0.42, 2.12, 0.02]);
  b.node('forearmL', 'upperArmL', [0.54, 1.72, 0.06]);
  b.node('handL', 'forearmL', [0.62, 1.32, 0.1]);
  b.node('upperArmR', 'chest', [-0.42, 2.12, 0.02]);
  b.node('forearmR', 'upperArmR', [-0.54, 1.72, 0.06]);
  b.node('handR', 'forearmR', [-0.62, 1.32, 0.1]);
  b.node('weapon', 'handR', [-0.66, 1.3, 0.14]);
  b.node('thighL', 'body', [0.19, 1.22, 0]);
  b.node('shinL', 'thighL', [0.2, 0.68, 0.02]);
  b.node('footL', 'shinL', [0.21, 0.15, 0.03]);
  b.node('thighR', 'body', [-0.19, 1.22, 0]);
  b.node('shinR', 'thighR', [-0.2, 0.68, 0.02]);
  b.node('footR', 'shinR', [-0.21, 0.15, 0.03]);
  b.node('cape1', 'chest', [0, 2.16, -0.24]);
  b.node('cape2', 'cape1', [0, 1.46, -0.38]);
  b.node('skirtF', 'body', [0, 1.28, 0.2]);
  b.node('skirtB', 'body', [0, 1.28, -0.2]);
  b.node('skirtL', 'body', [0.26, 1.28, 0]);
  b.node('skirtR', 'body', [-0.26, 1.28, 0]);
  b.node('ribbonL', 'body', [0.3, 1.34, 0.12]);
  b.node('ribbonL2', 'ribbonL', [0.52, 0.9, 0.14]);
  b.node('ribbonR', 'body', [-0.3, 1.34, 0.12]);
  b.node('ribbonR2', 'ribbonR', [-0.52, 0.9, 0.14]);
  b.node('ponytail1', 'head', [0, 2.64, -0.14]);
  b.node('ponytail2', 'ponytail1', [0, 2.34, -0.28]);
  b.node('ponytail3', 'ponytail2', [0, 2.0, -0.34]);
  b.node('hairBack', 'head', [0, 2.46, -0.12]);
  b.node('orbitA', 'root', [0, 1.5, 0]);
  b.node('orbitB', 'root', [0, 1.5, 0]);
  b.node('orbitC', 'root', [0, 1.5, 0]);

  /* ------------------------- under-robe & legs ---------------------- */
  // flowing inner robe (team-coloured, visible through the front slit)
  b.lathe('body', 'cloth', team, {
    profile: [
      [0.42, 0.1],
      [0.37, 0.46],
      [0.31, 0.86],
      [0.25, 1.2],
      [0.22, 1.36],
    ],
    seg: 22,
    grad: teamDk,
  });
  b.torus('body', 'metal', gold, { p: [0, 0.14, 0], r: [Math.PI / 2, 0, 0], R: 0.42, tube: 0.022, radial: 26 });
  b.torus('body', 'metal', goldHi, { p: [0, 0.3, 0], r: [Math.PI / 2, 0, 0], R: 0.39, tube: 0.012, radial: 24 });

  for (const s of SIDE_SIGNS) {
    const thigh = s === 1 ? 'thighL' : 'thighR';
    const shin = s === 1 ? 'shinL' : 'shinR';
    const foot = s === 1 ? 'footL' : 'footR';
    // trousers
    b.rod(thigh, 'cloth', robe, [s * 0.2, 0.76, 0.02], [s * 0.19, 1.22, 0.0], 0.15, 0.19, { radial: 14, grad: robeShade });
    b.rod(shin, 'cloth', robe, [s * 0.205, 0.22, 0.02], [s * 0.2, 0.72, 0.02], 0.12, 0.15, { radial: 12, grad: robeShade });
    // dark teal boots with gold cloud trim
    b.rod(shin, 'cloth', teal, [s * 0.205, 0.2, 0.035], [s * 0.2, 0.62, 0.04], 0.13, 0.16, { radial: 14, grad: '#173f4a', cap: 'both' });
    b.torus(shin, 'metal', gold, { p: [s * 0.2, 0.6, 0.035], r: [Math.PI / 2, 0, 0], R: 0.155, tube: 0.028, radial: 20 });
    b.torus(shin, 'metal', goldHi, { p: [s * 0.2, 0.3, 0.04], r: [Math.PI / 2, 0, 0], R: 0.135, tube: 0.018, radial: 18 });
    b.leaf(shin, 'metal', gold, { p: [s * 0.2, 0.68, 0.15], r: [0.1, 0, 0], width: 0.14, height: 0.26, depth: 0.04, grad: goldLo });
    // boot
    b.box(foot, 'cloth', '#1c3a44', { p: [s * 0.21, 0.04, 0.09], s: [0.22, 0.06, 0.44], grad: '#0e2229' });
    b.sphere(foot, 'cloth', teal, { p: [s * 0.21, 0.12, 0.24], s: [0.13, 0.105, 0.23], ws: 16, hs: 10, grad: '#173f4a' });
    b.sphere(foot, 'cloth', teal, { p: [s * 0.21, 0.14, 0.0], s: [0.135, 0.14, 0.16], ws: 14, hs: 8, grad: '#173f4a' });
    b.torus(foot, 'metal', gold, { p: [s * 0.21, 0.11, 0.12], r: [Math.PI / 2, 0, 0], R: 0.135, tube: 0.024, s: [1, 1.5, 1], radial: 18 });
    b.leaf(foot, 'metal', gold, { p: [s * 0.21, 0.16, 0.43], r: [1.05, 0, 0], width: 0.11, height: 0.2, depth: 0.03, grad: goldLo });
    b.sphere(foot, 'metal', goldHi, { p: [s * 0.21, 0.14, 0.46], s: [0.04, 0.035, 0.03], ws: 8, hs: 6 });
  }

  /* --------------------------- robe skirt --------------------------- */
  // front split panels
  for (const s of SIDE_SIGNS) {
    b.cape('skirtF', 'cloth', robe, {
      p: [s * 0.14, 1.3, 0.22],
      r: [-0.08, 0, s * 0.05],
      width: 0.3,
      height: 0.94,
      seg: 8,
      wave: 0.04,
      flare: 0.16,
      point: 0.18,
      folds: 2,
      foldDepth: 0.035,
      grad: cyan,
      trim: team,
      trimSize: 0.1,
    });
    b.rod('skirtF', 'metal', gold, [s * 0.02, 0.42, 0.3], [s * 0.27, 0.44, 0.3], 0.016, 0.016, { radial: 6 });
  }
  // side panels (turned outward)
  b.cape('skirtL', 'cloth', robe, {
    p: [0.29, 1.3, 0.0],
    r: [0, 1.05, -0.12],
    width: 0.44,
    height: 0.98,
    seg: 8,
    wave: 0.05,
    flare: 0.18,
    point: 0.2,
    folds: 2,
    foldDepth: 0.04,
    grad: cyan,
    trim: gold,
    trimSize: 0.08,
  });
  b.cape('skirtR', 'cloth', robe, {
    p: [-0.29, 1.3, 0.0],
    r: [0, -1.05, 0.12],
    width: 0.44,
    height: 0.98,
    seg: 8,
    wave: 0.05,
    flare: 0.18,
    point: 0.2,
    folds: 2,
    foldDepth: 0.04,
    grad: cyan,
    trim: gold,
    trimSize: 0.08,
  });
  // back panel
  b.cape('skirtB', 'cloth', robe, {
    p: [0, 1.3, -0.22],
    r: [0.1, 0, 0],
    width: 0.62,
    height: 1.02,
    seg: 10,
    wave: 0.06,
    flare: 0.18,
    point: 0.24,
    folds: 3,
    foldDepth: 0.05,
    grad: cyan,
    trim: team,
    trimSize: 0.1,
  });

  /* ------------------------------ torso ----------------------------- */
  b.sphere('body', 'cloth', robe, { p: [0, 1.4, 0.02], s: [0.27, 0.22, 0.21], ws: 18, hs: 10, grad: robeShade });
  b.sphere('spine', 'cloth', robe, { p: [0, 1.64, 0.02], s: [0.29, 0.27, 0.22], ws: 20, hs: 12, grad: robeShade });
  b.sphere('chest', 'cloth', robe, { p: [0, 1.92, 0.03], s: [0.34, 0.3, 0.24], ws: 22, hs: 14, grad: robeShade });
  // crossed lapels (kimono-like) with gold piping
  for (const s of SIDE_SIGNS) {
    b.ribbon('chest', 'cloth', '#fbf8f0', {
      points: [
        [s * 0.23, 2.13, 0.14],
        [s * 0.2, 1.98, 0.24],
        [s * 0.1, 1.76, 0.27],
        [s * -0.02, 1.56, 0.25],
        [s * -0.1, 1.4, 0.22],
      ],
      width: 0.17,
      widthEnd: 0.13,
      grad: '#d5e8ea',
      ref: [0, 0, 1],
    });
    b.rod('chest', 'metal', gold, [s * 0.25, 2.12, 0.17], [s * 0.11, 1.78, 0.3], 0.018, 0.02, { radial: 6 });
    b.rod('chest', 'metal', gold, [s * 0.11, 1.78, 0.3], [s * -0.1, 1.42, 0.25], 0.02, 0.018, { radial: 6 });
  }
  // teal under-collar
  b.rod('chest', 'cloth', teal, [0.16, 2.14, 0.13], [0.0, 1.86, 0.25], 0.035, 0.03, { radial: 8, grad: cyanDeep });
  b.rod('chest', 'cloth', teal, [-0.16, 2.14, 0.13], [0.0, 1.86, 0.25], 0.035, 0.03, { radial: 8, grad: cyanDeep });
  // jade pendant at the collar
  b.torus('chest', 'metal', gold, { p: [0.02, 1.98, 0.31], R: 0.045, tube: 0.014, radial: 16, tubular: 6 });
  b.octa('chest', 'teamGlow', '#ffffff', { p: [0.02, 1.95, 0.33], s: [0.035, 0.06, 0.025] });
  // gold cloud embroidery on the chest
  for (const [x, y, rr] of [
    [-0.2, 1.84, 0.07],
    [0.22, 1.72, 0.055],
  ] as [number, number, number][]) {
    b.torus('chest', 'metal', gold, { p: [x, y, 0.275], R: rr, tube: 0.016, arc: Math.PI * 1.45, r: [0, 0, 0.6], radial: 16, tubular: 6 });
    b.torus('chest', 'metal', goldHi, { p: [x + 0.04, y - 0.03, 0.27], R: rr * 0.55, tube: 0.012, arc: Math.PI * 1.3, r: [0, 0, 2.2], radial: 14, tubular: 6 });
  }
  // shoulder cloth & asymmetric left pauldron
  for (const s of SIDE_SIGNS) {
    b.sphere('chest', 'cloth', robe, { p: [s * 0.4, 2.1, 0.02], s: [0.2, 0.17, 0.22], ws: 16, hs: 10, grad: robeShade });
  }
  b.sphere('chest', 'metal', steel, { p: [0.5, 2.17, 0.02], s: [0.21, 0.15, 0.23], r: [0, 0, -0.3], ws: 18, hs: 10, grad: steelLo });
  b.torus('chest', 'metal', gold, { p: [0.5, 2.12, 0.02], r: [1.25, 0, -0.3], R: 0.2, tube: 0.028, radial: 20, tubular: 8 });
  b.leaf('chest', 'metal', gold, { p: [0.58, 2.32, 0.0], r: [0.1, 0, -0.6], width: 0.14, height: 0.3, depth: 0.045, grad: goldLo });
  b.octa('chest', 'teamGlow', '#ffffff', { p: [0.5, 2.2, 0.22], s: [0.045, 0.07, 0.03] });
  b.ribbon('chest', 'cloth', team, {
    points: [
      [0.58, 2.14, -0.16],
      [0.68, 1.9, -0.36],
      [0.7, 1.56, -0.46],
      [0.62, 1.24, -0.44],
    ],
    width: 0.12,
    widthEnd: 0.04,
    grad: teamHi,
  });
  // right shoulder gold arm ring
  b.torus('chest', 'metal', gold, { p: [-0.43, 2.02, 0.03], r: [1.35, 0, 0.3], R: 0.17, tube: 0.026, radial: 18 });

  /* ------------------------- waist sash & gourd --------------------- */
  b.torus('body', 'cloth', team, { p: [0, 1.4, 0.01], r: [Math.PI / 2, 0, 0], R: 0.3, tube: 0.068, radial: 26, tubular: 8, grad: teamDk });
  b.torus('body', 'metal', gold, { p: [0, 1.43, 0.01], r: [Math.PI / 2, 0, 0], R: 0.31, tube: 0.02, radial: 26, tubular: 6 });
  b.torus('body', 'metal', goldHi, { p: [0, 1.365, 0.01], r: [Math.PI / 2, 0, 0], R: 0.305, tube: 0.014, radial: 26, tubular: 6 });
  // sash knot + jade tassel
  b.sphere('body', 'cloth', team, { p: [0.14, 1.38, 0.27], s: [0.1, 0.075, 0.06], ws: 14, hs: 8, grad: teamDk });
  b.sphere('body', 'metal', gold, { p: [0.14, 1.38, 0.31], s: [0.045, 0.045, 0.03], ws: 10, hs: 6 });
  b.octa('body', 'teamGlow', '#ffffff', { p: [0.14, 1.38, 0.34], s: [0.03, 0.045, 0.02] });
  b.ribbon('body', 'cloth', teamHi, {
    points: [
      [0.14, 1.34, 0.3],
      [0.2, 1.14, 0.31],
      [0.18, 0.94, 0.28],
      [0.12, 0.78, 0.24],
    ],
    width: 0.06,
    widthEnd: 0.025,
    grad: team,
  });
  // wine gourd at the left hip
  b.sphere('body', 'cloth', '#d99a4a', { p: [0.36, 1.14, 0.12], s: [0.15, 0.17, 0.15], ws: 18, hs: 12, grad: '#96551f' });
  b.sphere('body', 'cloth', '#e2a856', { p: [0.38, 1.36, 0.1], s: [0.09, 0.1, 0.09], ws: 14, hs: 10, grad: '#a8642a' });
  b.torus('body', 'metal', gold, { p: [0.37, 1.26, 0.11], r: [Math.PI / 2, 0, 0.15], R: 0.085, tube: 0.022, radial: 18 });
  b.cyl('body', 'cloth', '#7a4a22', { p: [0.385, 1.47, 0.095], rBot: 0.035, rTop: 0.028, h: 0.07, radial: 10 });
  b.ribbon('body', 'cloth', '#c23a3a', {
    points: [
      [0.37, 1.27, 0.11],
      [0.44, 1.12, 0.2],
      [0.42, 0.92, 0.24],
      [0.36, 0.78, 0.22],
    ],
    width: 0.045,
    widthEnd: 0.02,
    grad: '#7e1f24',
  });

  /* --------------------- waist ribbons (team sashes) ---------------- */
  b.ribbon('ribbonL', 'cloth', team, {
    points: [
      [0.3, 1.36, 0.12],
      [0.42, 1.16, 0.16],
      [0.52, 0.92, 0.16],
      [0.58, 0.7, 0.1],
    ],
    width: 0.15,
    widthEnd: 0.12,
    grad: teamHi,
  });
  b.ribbon('ribbonL2', 'cloth', teamHi, {
    points: [
      [0.58, 0.72, 0.1],
      [0.62, 0.5, 0.04],
      [0.58, 0.3, -0.04],
      [0.5, 0.14, -0.1],
    ],
    width: 0.12,
    widthEnd: 0.035,
    grad: '#e8f8ff',
  });
  b.ribbon('ribbonR', 'cloth', team, {
    points: [
      [-0.3, 1.36, 0.12],
      [-0.42, 1.16, 0.16],
      [-0.52, 0.92, 0.16],
      [-0.58, 0.7, 0.1],
    ],
    width: 0.15,
    widthEnd: 0.12,
    grad: teamHi,
  });
  b.ribbon('ribbonR2', 'cloth', teamHi, {
    points: [
      [-0.58, 0.72, 0.1],
      [-0.62, 0.5, 0.04],
      [-0.58, 0.3, -0.04],
      [-0.5, 0.14, -0.1],
    ],
    width: 0.12,
    widthEnd: 0.035,
    grad: '#e8f8ff',
  });

  /* ---------------------- outer robe / cape ------------------------- */
  b.cape('cape1', 'cloth', '#f7f4ec', {
    p: [0, 2.16, -0.24],
    r: [0.14, 0, 0],
    width: 0.84,
    height: 0.74,
    seg: 10,
    wave: 0.08,
    flare: 0.12,
    point: 0.1,
    folds: 3,
    foldDepth: 0.05,
    grad: '#c2e2e8',
    trim: team,
    trimSize: 0.09,
  });
  b.cape('cape2', 'cloth', '#eef5f2', {
    p: [0, 1.46, -0.38],
    r: [0.18, 0, 0],
    width: 0.94,
    height: 0.96,
    seg: 10,
    wave: 0.1,
    flare: 0.16,
    point: 0.26,
    folds: 3,
    foldDepth: 0.06,
    grad: '#8fc6d6',
    trim: team,
    trimSize: 0.085,
  });
  // gold cloud crest on the lower back of the robe
  b.torus('cape2', 'metal', gold, { p: [0, 1.16, -0.52], R: 0.14, tube: 0.028, arc: Math.PI * 1.5, r: [0.18, Math.PI, 0.5], radial: 20, tubular: 6 });
  b.torus('cape2', 'metal', goldHi, { p: [0.09, 1.08, -0.53], R: 0.085, tube: 0.022, arc: Math.PI * 1.4, r: [0.18, Math.PI, 2.4], radial: 18, tubular: 6 });
  b.octa('cape2', 'teamGlow', '#ffffff', { p: [0, 1.16, -0.55], s: [0.045, 0.07, 0.025], r: [0.18, 0, 0] });

  // bamboo hat slung across the back
  b.lathe('chest', 'cloth', '#d9b97c', {
    profile: [
      [0.47, 0],
      [0.42, 0.045],
      [0.24, 0.15],
      [0.06, 0.24],
      [0.01, 0.26],
    ],
    p: [0, 2.04, -0.6],
    r: [0.42, 0, 0.14],
    seg: 24,
    grad: '#9c743c',
  });
  b.torus('chest', 'metal', gold, { p: [0, 2.04, -0.6], r: [0.42 + Math.PI / 2, 0, 0.14], R: 0.47, tube: 0.026, radial: 28, tubular: 8 });
  b.torus('chest', 'cloth', '#b48a4e', { p: [0, 2.131, -0.559], r: [0.42 + Math.PI / 2, 0, 0.14], R: 0.3, tube: 0.018, radial: 24, tubular: 6 });
  b.torus('chest', 'cloth', '#b48a4e', { p: [0, 2.222, -0.518], r: [0.42 + Math.PI / 2, 0, 0.14], R: 0.16, tube: 0.016, radial: 20, tubular: 6 });
  b.sphere('chest', 'metal', gold, { p: [0, 2.31, -0.48], s: [0.055, 0.045, 0.055], ws: 10, hs: 8, grad: goldLo });
  b.ribbon('chest', 'cloth', team, {
    points: [
      [0.1, 2.06, -0.68],
      [0.24, 1.84, -0.72],
      [0.26, 1.56, -0.68],
      [0.18, 1.3, -0.6],
    ],
    width: 0.09,
    widthEnd: 0.035,
    grad: teamHi,
  });
  b.ribbon('chest', 'cloth', team, {
    points: [
      [-0.08, 2.06, -0.68],
      [-0.22, 1.84, -0.72],
      [-0.24, 1.58, -0.68],
      [-0.18, 1.36, -0.6],
    ],
    width: 0.085,
    widthEnd: 0.035,
    grad: teamHi,
  });

  /* ------------------------------- arms ----------------------------- */
  for (const s of SIDE_SIGNS) {
    const upper = s === 1 ? 'upperArmL' : 'upperArmR';
    const fore = s === 1 ? 'forearmL' : 'forearmR';
    const hand = s === 1 ? 'handL' : 'handR';
    // wide inner sleeve
    b.rod(upper, 'cloth', robe, [s * 0.42, 2.1, 0.02], [s * 0.54, 1.73, 0.06], 0.15, 0.17, { radial: 14, grad: robeShade });
    b.rod(fore, 'cloth', robe, [s * 0.54, 1.72, 0.06], [s * 0.63, 1.36, 0.1], 0.17, 0.25, { radial: 16, grad: cyan, cap: 'start' });
    // sleeve opening + inner cuff
    b.torus(fore, 'cloth', team, { p: [s * 0.63, 1.36, 0.1], r: [Math.PI / 2 - 0.18, 0, s * 0.28], R: 0.235, tube: 0.036, radial: 22, tubular: 8 });
    b.torus(fore, 'metal', gold, { p: [s * 0.635, 1.39, 0.1], r: [Math.PI / 2 - 0.18, 0, s * 0.28], R: 0.245, tube: 0.018, radial: 22, tubular: 6 });
    // bracer inside the sleeve
    b.rod(fore, 'cloth', teal, [s * 0.55, 1.7, 0.06], [s * 0.62, 1.36, 0.1], 0.085, 0.075, { radial: 12, grad: '#173f4a' });
    b.torus(fore, 'metal', gold, { p: [s * 0.6, 1.46, 0.09], r: [Math.PI / 2 - 0.2, 0, s * 0.25], R: 0.085, tube: 0.022, radial: 16 });
    // hanging sleeve tail
    b.ribbon(fore, 'cloth', robe, {
      points: [
        [s * 0.64, 1.38, 0.06],
        [s * 0.72, 1.14, 0.02],
        [s * 0.76, 0.86, -0.04],
        [s * 0.7, 0.6, -0.1],
      ],
      width: 0.3,
      widthEnd: 0.14,
      grad: cyan,
    });
    b.ribbon(fore, 'cloth', team, {
      points: [
        [s * 0.74, 1.34, 0.02],
        [s * 0.83, 1.06, -0.04],
        [s * 0.85, 0.8, -0.1],
        [s * 0.8, 0.58, -0.14],
      ],
      width: 0.06,
      widthEnd: 0.025,
      grad: teamHi,
    });
    // hand
    b.sphere(hand, 'skin', C.skin, { p: [s * 0.63, 1.28, 0.12], s: [0.085, 0.11, 0.095], ws: 14, hs: 10, grad: C.skinWarm });
    b.sphere(hand, 'skin', C.skin, { p: [s * 0.6, 1.2, 0.16], s: [0.05, 0.07, 0.06], ws: 10, hs: 8, grad: C.skinWarm });
    b.torus(hand, 'metal', gold, { p: [s * 0.63, 1.36, 0.11], r: [Math.PI / 2 - 0.2, 0, s * 0.25], R: 0.085, tube: 0.02, radial: 16 });
  }

  /* --------------------------- sword (weapon) ----------------------- */
  b.rod('weapon', 'cloth', teal, [-0.66, 1.14, 0.2], [-0.66, 1.46, 0.2], 0.04, 0.04, { radial: 12, grad: '#173f4a', cap: 'start' });
  for (const y of [1.2, 1.3, 1.4]) {
    b.torus('weapon', 'metal', gold, { p: [-0.66, y, 0.2], r: [Math.PI / 2, 0, 0], R: 0.043, tube: 0.011, radial: 14, tubular: 6 });
  }
  b.sphere('weapon', 'metal', gold, { p: [-0.66, 1.11, 0.2], s: [0.065, 0.07, 0.065], ws: 14, hs: 10, grad: goldLo });
  b.octa('weapon', 'teamGlow', '#ffffff', { p: [-0.66, 1.04, 0.2], s: [0.032, 0.055, 0.032] });
  // cloud-shaped guard
  b.box('weapon', 'metal', gold, { p: [-0.66, 1.475, 0.2], s: [0.32, 0.055, 0.085], grad: goldLo });
  for (const s of SIDE_SIGNS) {
    b.torus('weapon', 'metal', goldHi, { p: [-0.66 + s * 0.16, 1.5, 0.2], R: 0.055, tube: 0.022, arc: Math.PI * 1.5, r: [0, 0, s * 0.8], radial: 16, tubular: 6 });
    b.leaf('weapon', 'metal', gold, { p: [-0.66 + s * 0.19, 1.55, 0.2], r: [0, 0, -s * 0.9], width: 0.07, height: 0.2, depth: 0.04, grad: goldLo });
  }
  b.octa('weapon', 'teamGlow', '#ffffff', { p: [-0.66, 1.5, 0.26], s: [0.045, 0.07, 0.035] });
  // slender jian blade with a cyan spirit fuller
  b.blade('weapon', 'metal', C.steelHi, { length: 1.56, width: 0.17, thickness: 0.045, p: [-0.66, 1.5, 0.2], grad: '#f6fdff' });
  b.rod('weapon', 'glow', '#ffffff', [-0.66, 1.6, 0.226], [-0.66, 2.92, 0.226], 0.016, 0.008, { radial: 6 });
  for (let i = 0; i < 4; i++) {
    b.octa('weapon', 'teamGlow', '#ffffff', { p: [-0.66, 1.76 + i * 0.28, 0.232], s: [0.022, 0.04, 0.018] });
  }
  // sword tassel
  b.ribbon('weapon', 'cloth', '#f4f1e8', {
    points: [
      [-0.66, 1.06, 0.2],
      [-0.7, 0.92, 0.16],
      [-0.78, 0.76, 0.06],
      [-0.74, 0.58, -0.04],
    ],
    width: 0.06,
    widthEnd: 0.025,
    grad: cyan,
  });
  b.sphere('weapon', 'metal', gold, { p: [-0.66, 1.02, 0.2], s: 0.032, ws: 8, hs: 6, grad: goldLo });

  /* ------------------------------- head ----------------------------- */
  b.cyl('neck', 'skin', C.skinWarm, { p: [0, 2.27, 0.01], rBot: 0.13, rTop: 0.11, h: 0.18, radial: 16, grad: C.skinShadow });
  b.sphere('head', 'skin', C.skin, { p: [0, 2.53, 0.04], s: [0.212, 0.238, 0.218], ws: 24, hs: 16, grad: C.skinWarm });
  b.sphere('head', 'skin', C.skin, { p: [0, 2.445, 0.08], s: [0.165, 0.13, 0.17], ws: 20, hs: 12, grad: C.skinWarm });
  addHeroFace(b, 'head', {
    head: [0, 2.53, 0.04],
    radius: 0.218,
    skin: C.skin,
    shadow: C.skinShadow,
    eyeSurface: 'cloth',
    eyeColor: '#2f97b8',
    pupil: '#10242f',
    eyeScale: 0.98,
    browColor: '#6f8ea3',
    browSurface: 'hair',
    lashColor: '#3c4c5c',
    lip: '#b25a58',
    style: 'soft',
  });

  // silver-white hair with cyan tips
  b.sphere('head', 'hair', hair, { p: [0, 2.62, 0.0], s: [0.238, 0.18, 0.245], ws: 22, hs: 14, grad: hairDk });
  b.sphere('head', 'hair', hairDk, { p: [0, 2.52, -0.1], s: [0.22, 0.24, 0.16], ws: 20, hs: 12, grad: '#7fa8bd' });
  // side locks framing the face
  for (const s of SIDE_SIGNS) {
    b.sphere('head', 'hair', hair, { p: [s * 0.205, 2.5, 0.07], s: [0.042, 0.13, 0.07], ws: 12, hs: 8, grad: hairTip });
    b.ribbon('head', 'hair', hair, {
      points: [
        [s * 0.21, 2.46, 0.08],
        [s * 0.235, 2.28, 0.12],
        [s * 0.22, 2.08, 0.14],
        [s * 0.18, 1.9, 0.12],
      ],
      width: 0.075,
      widthEnd: 0.025,
      grad: hairTip,
    });
  }
  // bangs
  const bangs: [number, number, number, number][] = [
    [-0.14, 2.68, 0.18, 0.3],
    [-0.05, 2.7, 0.21, 0.12],
    [0.05, 2.7, 0.21, -0.08],
    [0.14, 2.68, 0.18, -0.3],
  ];
  for (const [x, y, z, tilt] of bangs) {
    b.leaf('head', 'hair', hair, { p: [x, y, z], r: [0.26, 0, Math.PI + tilt], width: 0.095, height: 0.22, depth: 0.04, grad: hairTip });
  }
  // topknot & hairpin
  b.sphere('head', 'hair', hair, { p: [0, 2.8, -0.04], s: [0.11, 0.1, 0.11], ws: 16, hs: 10, grad: hairDk });
  b.torus('head', 'metal', gold, { p: [0, 2.77, -0.04], r: [Math.PI / 2, 0, 0], R: 0.1, tube: 0.026, radial: 20, tubular: 8 });
  b.rod('head', 'metal', goldHi, [-0.22, 2.82, -0.03], [0.26, 2.87, -0.07], 0.018, 0.024, { radial: 8, grad: gold });
  b.octa('head', 'teamGlow', '#ffffff', { p: [0.28, 2.87, -0.07], s: [0.035, 0.06, 0.03] });
  b.leaf('head', 'metal', gold, { p: [0.02, 2.92, 0.02], r: [0.1, 0, -0.2], width: 0.1, height: 0.22, depth: 0.04, grad: goldLo });
  b.ribbon('head', 'cloth', team, {
    points: [
      [0.26, 2.84, -0.08],
      [0.36, 2.62, -0.2],
      [0.34, 2.34, -0.28],
      [0.26, 2.1, -0.28],
    ],
    width: 0.07,
    widthEnd: 0.028,
    grad: teamHi,
  });

  // high ponytail (three chained segments)
  b.sphere('ponytail1', 'hair', hair, { p: [0, 2.68, -0.16], s: [0.115, 0.12, 0.115], ws: 16, hs: 10, grad: hairDk });
  b.ribbon('ponytail1', 'hair', hair, {
    points: [
      [0, 2.68, -0.16],
      [0, 2.74, -0.34],
      [0, 2.64, -0.5],
    ],
    width: 0.18,
    widthEnd: 0.14,
    grad: hairTip,
  });
  b.torus('ponytail1', 'metal', gold, { p: [0, 2.66, -0.2], r: [1.25, 0, 0], R: 0.105, tube: 0.026, radial: 18, tubular: 8 });
  b.ribbon('ponytail2', 'hair', hair, {
    points: [
      [0, 2.64, -0.5],
      [0, 2.42, -0.58],
      [0, 2.16, -0.56],
    ],
    width: 0.14,
    widthEnd: 0.1,
    grad: hairTip,
  });
  b.sphere('ponytail2', 'hair', hair, { p: [0, 2.16, -0.56], s: [0.07, 0.1, 0.07], ws: 12, hs: 8, grad: hairTip });
  b.ribbon('ponytail3', 'hair', hair, {
    points: [
      [0, 2.16, -0.56],
      [0, 1.9, -0.5],
      [0, 1.66, -0.4],
    ],
    width: 0.1,
    widthEnd: 0.03,
    grad: '#bfe6f2',
  });
  b.ribbon('hairBack', 'hair', hairDk, {
    points: [
      [0, 2.56, -0.16],
      [0.04, 2.36, -0.22],
      [0.02, 2.16, -0.2],
    ],
    width: 0.24,
    widthEnd: 0.1,
    grad: hairTip,
  });

  /* ---------------------- orbiting sword-qi blades ------------------ */
  const orbitDefs: { node: string; p: [number, number, number]; r: [number, number, number]; len: number }[] = [
    { node: 'orbitA', p: [0.84, 1.16, 0.12], r: [0.12, 0, -0.42], len: 0.78 },
    { node: 'orbitB', p: [-0.8, 1.66, -0.18], r: [0.16, 0, 0.5], len: 0.72 },
    { node: 'orbitC', p: [0.16, 2.02, -0.84], r: [0.28, 0, 0.12], len: 0.68 },
  ];
  for (const d of orbitDefs) {
    b.blade(d.node, 'glow', '#ffffff', { length: d.len, width: 0.11, thickness: 0.03, p: d.p, r: d.r });
    // little golden hilt + glow bead at the base of each flying blade
    const bx = d.p[0] - Math.sin(d.r[2]) * 0.16;
    const by = d.p[1] - Math.cos(d.r[2]) * 0.16;
    b.rod(d.node, 'metal', gold, [bx, by, d.p[2]], d.p, 0.022, 0.03, { radial: 6, grad: goldLo });
    b.octa(d.node, 'teamGlow', '#ffffff', { p: [bx, by, d.p[2]], s: [0.045, 0.07, 0.045] });
    b.torus(d.node, 'glow', '#ffffff', { p: [d.p[0] + 0.02, d.p[1] + d.len * 0.55, d.p[2]], r: [0, 0, d.r[2]], R: 0.16, tube: 0.012, arc: Math.PI * 1.2, radial: 18, tubular: 6 });
  }

  // subtle lotus-petal accents at the collar
  for (const s of SIDE_SIGNS) {
    b.leaf('chest', 'cloth', '#fbf8f0', { p: [s * 0.2, 2.2, 0.12], r: [0.3, 0, -s * 0.7], width: 0.1, height: 0.22, depth: 0.035, grad: cyan });
  }
  b.extrude('chest', 'metal', gold, { shape: starShape(8, 0.07, 0.03), depth: 0.025, p: [0, 2.14, 0.2], r: [0.2, 0, 0] });
  b.octa('chest', 'teamGlow', '#ffffff', { p: [0, 2.14, 0.23], s: [0.028, 0.045, 0.02] });
}
