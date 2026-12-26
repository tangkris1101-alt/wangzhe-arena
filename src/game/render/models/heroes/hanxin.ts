/**
 * 韩信 · 国士无双 — 兵贵神速的年轻将军。
 * 视觉：银青轻甲 + 深蓝战袍、高马尾、龙纹长枪（青金枪缨）、队色披风与长围巾、
 * 龙鳞肩甲、环绕的青色龙息晶刃。身高约 2.78。
 */
import type { HeroAssembler } from '../heroParts';
import { starShape } from '../heroParts';
import { addHeroFace, C, SIDE_SIGNS } from './common';

export function buildHanxin(b: HeroAssembler): void {
  const P = b.pal;
  const team = P.teamMain;
  const teamHi = P.teamLight;
  const teamDk = P.teamDark;
  const gold = C.gold;
  const goldHi = C.goldHi;
  const goldLo = C.goldLo;
  const steel = C.steel;
  const steelHi = C.steelHi;
  const steelLo = C.steelLo;
  const navy = '#1b2a44';
  const navyHi = '#2c4266';
  const hair = '#243247';
  const hairHi = '#3f5c7c';
  const hairTip = '#6fd8f0';

  /* --------------------------- rig joints --------------------------- */
  b.node('body', 'root', [0, 1.26, 0]);
  b.node('spine', 'body', [0, 1.48, 0]);
  b.node('chest', 'spine', [0, 1.7, 0]);
  b.node('neck', 'chest', [0, 2.22, 0]);
  b.node('head', 'neck', [0, 2.34, 0]);
  b.node('upperArmL', 'chest', [0.44, 2.14, 0.02]);
  b.node('forearmL', 'upperArmL', [0.56, 1.74, 0.06]);
  b.node('handL', 'forearmL', [0.64, 1.34, 0.1]);
  b.node('upperArmR', 'chest', [-0.44, 2.14, 0.02]);
  b.node('forearmR', 'upperArmR', [-0.56, 1.74, 0.06]);
  b.node('handR', 'forearmR', [-0.64, 1.34, 0.1]);
  b.node('weapon', 'handR', [-0.68, 1.32, 0.16]);
  b.node('thighL', 'body', [0.2, 1.24, 0]);
  b.node('shinL', 'thighL', [0.21, 0.7, 0.02]);
  b.node('footL', 'shinL', [0.22, 0.15, 0.03]);
  b.node('thighR', 'body', [-0.2, 1.24, 0]);
  b.node('shinR', 'thighR', [-0.21, 0.7, 0.02]);
  b.node('footR', 'shinR', [-0.22, 0.15, 0.03]);
  b.node('cape1', 'chest', [0, 2.18, -0.24]);
  b.node('cape2', 'cape1', [0, 1.5, -0.38]);
  b.node('ribbonL', 'chest', [0.16, 2.18, -0.14]);
  b.node('ribbonL2', 'ribbonL', [0.44, 1.74, -0.48]);
  b.node('ribbonR', 'chest', [-0.16, 2.18, -0.14]);
  b.node('ribbonR2', 'ribbonR', [-0.44, 1.74, -0.48]);
  b.node('skirtF', 'body', [0, 1.3, 0.2]);
  b.node('skirtB', 'body', [0, 1.3, -0.2]);
  b.node('skirtL', 'body', [0.28, 1.3, 0]);
  b.node('skirtR', 'body', [-0.28, 1.3, 0]);
  b.node('ponytail1', 'head', [0, 2.68, -0.14]);
  b.node('ponytail2', 'ponytail1', [0, 2.36, -0.3]);
  b.node('ponytail3', 'ponytail2', [0, 2.0, -0.36]);
  b.node('hairBack', 'head', [0, 2.48, -0.12]);
  b.node('orbitA', 'root', [0, 1.5, 0]);
  b.node('orbitB', 'root', [0, 1.5, 0]);

  /* ------------------------------ legs ------------------------------ */
  for (const s of SIDE_SIGNS) {
    const thigh = s === 1 ? 'thighL' : 'thighR';
    const shin = s === 1 ? 'shinL' : 'shinR';
    const foot = s === 1 ? 'footL' : 'footR';
    // trousers
    b.rod(thigh, 'cloth', navy, [s * 0.21, 0.78, 0.02], [s * 0.2, 1.24, 0.0], 0.155, 0.2, { radial: 14, grad: '#0e1829' });
    b.rod(shin, 'cloth', navy, [s * 0.215, 0.22, 0.02], [s * 0.21, 0.72, 0.02], 0.115, 0.15, { radial: 12, grad: '#0e1829' });
    // cuisse plates
    b.sphere(thigh, 'metal', steel, { p: [s * 0.21, 1.06, 0.08], s: [0.18, 0.25, 0.18], ws: 18, hs: 12, grad: steelLo });
    b.sphere(thigh, 'metal', steelHi, { p: [s * 0.3, 1.04, 0.0], s: [0.12, 0.23, 0.18], r: [0, 0, -s * 0.1], ws: 16, hs: 10, grad: steel });
    b.torus(thigh, 'metal', gold, { p: [s * 0.212, 0.99, 0.02], r: [Math.PI / 2, 0, s * 0.06], R: 0.195, tube: 0.03, radial: 20 });
    b.leaf(thigh, 'metal', gold, { p: [s * 0.36, 1.16, 0.08], r: [0.05, 0, -s * 0.75], width: 0.11, height: 0.26, depth: 0.04, grad: goldLo });
    b.octa(thigh, 'teamGlow', '#ffffff', { p: [s * 0.3, 1.06, 0.16], s: [0.03, 0.05, 0.02] });
    // greaves
    b.rod(shin, 'metal', steel, [s * 0.215, 0.22, 0.045], [s * 0.21, 0.66, 0.05], 0.125, 0.165, { radial: 16, grad: steelLo, cap: 'both' });
    b.rod(shin, 'metal', gold, [s * 0.215, 0.24, 0.165], [s * 0.21, 0.64, 0.19], 0.02, 0.032, { radial: 8 });
    b.sphere(shin, 'metal', steelHi, { p: [s * 0.21, 0.72, 0.075], s: [0.155, 0.15, 0.17], ws: 18, hs: 10, grad: steel });
    b.torus(shin, 'metal', gold, { p: [s * 0.21, 0.71, 0.12], r: [1.05, 0, 0], R: 0.12, tube: 0.028, radial: 18 });
    b.leaf(shin, 'metal', gold, { p: [s * 0.28, 0.84, 0.06], r: [0.06, 0, s * 0.55], width: 0.12, height: 0.28, depth: 0.045, grad: goldLo });
    b.octa(shin, 'teamGlow', '#ffffff', { p: [s * 0.21, 0.52, 0.2], s: [0.028, 0.05, 0.02] });
    b.torus(shin, 'metal', gold, { p: [s * 0.215, 0.28, 0.035], r: [Math.PI / 2, 0, 0], R: 0.13, tube: 0.026, radial: 18 });
    // boots
    b.box(foot, 'cloth', '#101a2a', { p: [s * 0.22, 0.045, 0.09], s: [0.24, 0.07, 0.48], grad: '#070c14' });
    b.sphere(foot, 'metal', steelLo, { p: [s * 0.22, 0.14, 0.0], s: [0.145, 0.15, 0.18], ws: 16, hs: 10, grad: C.iron });
    b.sphere(foot, 'metal', steel, { p: [s * 0.22, 0.115, 0.25], s: [0.145, 0.11, 0.24], ws: 18, hs: 10, grad: steelLo });
    b.torus(foot, 'metal', gold, { p: [s * 0.22, 0.115, 0.12], r: [Math.PI / 2, 0, 0], R: 0.14, tube: 0.028, s: [1, 1.6, 1], radial: 18 });
    b.leaf(foot, 'metal', gold, { p: [s * 0.22, 0.165, 0.44], r: [1.05, 0, 0], width: 0.11, height: 0.2, depth: 0.03, grad: goldLo });
  }

  /* --------------------------- hips & tassets ----------------------- */
  b.sphere('body', 'cloth', navy, { p: [0, 1.3, 0.0], s: [0.34, 0.25, 0.27], ws: 20, hs: 12, grad: '#0e1829' });
  b.torus('body', 'cloth', team, { p: [0, 1.42, 0.01], r: [Math.PI / 2, 0, 0], R: 0.34, tube: 0.06, radial: 26, tubular: 8, grad: teamDk });
  b.torus('body', 'metal', gold, { p: [0, 1.45, 0.01], r: [Math.PI / 2, 0, 0], R: 0.35, tube: 0.024, radial: 26, tubular: 6 });
  b.sphere('body', 'metal', gold, { p: [0, 1.44, 0.33], s: [0.13, 0.11, 0.055], ws: 16, hs: 8 });
  b.extrude('body', 'metal', goldHi, { shape: starShape(8, 0.16, 0.07), depth: 0.045, p: [0, 1.44, 0.36] });
  b.octa('body', 'teamGlow', '#ffffff', { p: [0, 1.44, 0.41], s: [0.06, 0.095, 0.04] });
  for (const s of SIDE_SIGNS) {
    b.sphere('body', 'metal', steel, { p: [s * 0.37, 1.24, 0.05], s: [0.095, 0.23, 0.24], r: [0, 0, -s * 0.12], ws: 16, hs: 10, grad: steelLo });
    b.sphere('body', 'metal', steelHi, { p: [s * 0.42, 1.06, 0.06], s: [0.08, 0.19, 0.21], r: [0, 0, -s * 0.22], ws: 16, hs: 10, grad: steel });
    b.sphere('body', 'cloth', teamDk, { p: [s * 0.34, 1.2, -0.14], s: [0.11, 0.22, 0.18], ws: 12, hs: 8, grad: '#0e1829' });
    b.rod('body', 'metal', gold, [s * 0.39, 0.93, 0.24], [s * 0.41, 0.97, 0.0], 0.026, 0.03, { radial: 8 });
    for (let k = 0; k < 2; k++) {
      b.sphere('body', 'metal', goldHi, { p: [s * (0.43 + k * 0.004), 1.26 - k * 0.12, 0.2], s: 0.032, ws: 8, hs: 6, grad: gold });
    }
  }
  // front / back / side cloth panels
  b.cape('skirtF', 'cloth', team, {
    p: [0, 1.42, 0.28],
    r: [-0.08, 0, 0],
    width: 0.36,
    height: 0.72,
    seg: 8,
    wave: 0.03,
    flare: 0.08,
    point: 0.16,
    folds: 2,
    foldDepth: 0.025,
    grad: teamDk,
    trim: gold,
    trimSize: 0.12,
  });
  b.extrude('skirtF', 'metal', gold, { shape: starShape(8, 0.1, 0.045), depth: 0.03, p: [0, 1.14, 0.36], r: [0.07, 0, 0] });
  b.octa('skirtF', 'teamGlow', '#ffffff', { p: [0, 1.14, 0.39], s: [0.04, 0.062, 0.025] });
  b.cape('skirtB', 'cloth', team, {
    p: [0, 1.42, -0.26],
    r: [0.1, 0, 0],
    width: 0.48,
    height: 0.86,
    seg: 8,
    wave: 0.04,
    flare: 0.14,
    point: 0.2,
    folds: 3,
    foldDepth: 0.035,
    grad: teamDk,
    trim: gold,
    trimSize: 0.1,
  });
  b.cape('skirtL', 'cloth', team, {
    p: [0.3, 1.4, 0.0],
    r: [0, 1.0, -0.14],
    width: 0.3,
    height: 0.62,
    seg: 6,
    wave: 0.04,
    flare: 0.14,
    point: 0.12,
    folds: 2,
    foldDepth: 0.03,
    grad: teamDk,
    trim: gold,
    trimSize: 0.1,
  });
  b.cape('skirtR', 'cloth', team, {
    p: [-0.3, 1.4, 0.0],
    r: [0, -1.0, 0.14],
    width: 0.3,
    height: 0.62,
    seg: 6,
    wave: 0.04,
    flare: 0.14,
    point: 0.12,
    folds: 2,
    foldDepth: 0.03,
    grad: teamDk,
    trim: gold,
    trimSize: 0.1,
  });

  /* ------------------------------ torso ----------------------------- */
  b.sphere('spine', 'cloth', navy, { p: [0, 1.62, 0.02], s: [0.3, 0.26, 0.22], ws: 18, hs: 10, grad: '#0e1829' });
  // segmented abdominal plates
  for (let i = 0; i < 2; i++) {
    b.sphere('spine', 'metal', steel, { p: [0, 1.56 + i * 0.1, 0.2 + i * 0.008], s: [0.24 - i * 0.015, 0.07, 0.11], ws: 18, hs: 8, grad: steelLo });
    b.rod('spine', 'metal', gold, [-0.14, 1.52 + i * 0.1, 0.29], [0.14, 1.52 + i * 0.1, 0.29], 0.013, 0.013, { radial: 6 });
  }
  for (const s of SIDE_SIGNS) {
    b.sphere('spine', 'metal', steelLo, { p: [s * 0.27, 1.62, 0.05], s: [0.1, 0.19, 0.2], ws: 14, hs: 10, grad: C.iron });
  }
  // cuirass: asymmetric silver breastplate with a dragon-scale motif
  b.sphere('chest', 'metal', steelHi, { p: [0, 1.94, 0.05], s: [0.4, 0.33, 0.3], ws: 24, hs: 16, grad: steel });
  b.sphere('chest', 'metal', steelHi, { p: [0.14, 2.02, 0.225], s: [0.19, 0.15, 0.12], ws: 18, hs: 10, grad: steel });
  b.sphere('chest', 'cloth', navyHi, { p: [-0.2, 1.98, 0.19], s: [0.17, 0.2, 0.12], ws: 16, hs: 10, grad: navy });
  // diagonal team sash across the chest
  b.ribbon('chest', 'cloth', team, {
    points: [
      [-0.34, 2.16, 0.14],
      [-0.16, 2.06, 0.27],
      [0.06, 1.9, 0.31],
      [0.28, 1.72, 0.24],
      [0.36, 1.56, 0.14],
    ],
    width: 0.13,
    widthEnd: 0.11,
    grad: teamHi,
    ref: [0, 0, 1],
  });
  b.rod('chest', 'metal', gold, [-0.36, 2.17, 0.16], [0.36, 1.55, 0.16], 0.018, 0.018, { radial: 6 });
  b.sphere('chest', 'metal', gold, { p: [0.04, 1.9, 0.34], s: [0.075, 0.075, 0.04], ws: 12, hs: 8 });
  b.octa('chest', 'teamGlow', '#ffffff', { p: [0.04, 1.9, 0.38], s: [0.045, 0.07, 0.03] });
  // dragon-scale chest emblem (layered gold arcs)
  b.torus('chest', 'metal', gold, { p: [0.14, 2.0, 0.33], R: 0.09, tube: 0.022, arc: Math.PI * 1.5, r: [0, 0, 0.7], radial: 18, tubular: 6 });
  b.torus('chest', 'metal', goldHi, { p: [0.2, 1.94, 0.33], R: 0.055, tube: 0.018, arc: Math.PI * 1.4, r: [0, 0, 2.5], radial: 16, tubular: 6 });
  b.octa('chest', 'teamGlow', '#ffffff', { p: [0.14, 2.0, 0.36], s: [0.035, 0.055, 0.025] });
  // gold collar / gorget
  b.cyl('chest', 'metal', steel, { p: [0, 2.27, 0.01], rBot: 0.23, rTop: 0.17, h: 0.15, radial: 20, grad: steelLo });
  b.torus('chest', 'metal', gold, { p: [0, 2.34, 0.01], r: [Math.PI / 2, 0, 0], R: 0.175, tube: 0.03, radial: 24 });
  b.octa('chest', 'teamGlow', '#ffffff', { p: [0, 2.28, 0.225], s: [0.05, 0.07, 0.03], r: [0.2, 0, 0] });
  // backplate
  b.sphere('chest', 'metal', steel, { p: [0, 1.96, -0.12], s: [0.36, 0.32, 0.2], ws: 20, hs: 12, grad: steelLo });
  b.rod('chest', 'metal', gold, [0, 1.76, -0.29], [0, 2.24, -0.26], 0.032, 0.045, { radial: 8 });
  for (let i = 0; i < 3; i++) {
    b.sphere('chest', 'metal', gold, { p: [0, 1.86 + i * 0.13, -0.31 - i * 0.01], s: [0.07, 0.032, 0.045], ws: 10, hs: 6 });
  }

  /* ----------------------------- pauldrons -------------------------- */
  // left (leading) pauldron: large layered dragon-scale guard
  b.sphere('chest', 'cloth', navy, { p: [0.46, 2.1, 0.0], s: [0.22, 0.19, 0.24], ws: 14, hs: 10 });
  b.sphere('chest', 'metal', steelHi, { p: [0.55, 2.2, 0.02], s: [0.27, 0.21, 0.29], r: [0, 0, -0.28], ws: 22, hs: 14, grad: steel });
  b.sphere('chest', 'metal', steel, { p: [0.64, 2.06, 0.02], s: [0.21, 0.14, 0.26], r: [0, 0, -0.42], ws: 18, hs: 10, grad: steelLo });
  b.sphere('chest', 'metal', steelLo, { p: [0.6, 2.08, 0.19], s: [0.16, 0.13, 0.14], r: [0, 0, -0.3], ws: 14, hs: 10, grad: C.iron });
  b.torus('chest', 'metal', gold, { p: [0.56, 2.13, 0.02], r: [1.22, 0, -0.3], R: 0.26, tube: 0.034, radial: 24, tubular: 8, grad: goldLo });
  b.rod('chest', 'metal', gold, [0.42, 2.27, 0.22], [0.72, 2.1, 0.19], 0.028, 0.032, { radial: 8 });
  b.leaf('chest', 'metal', gold, { p: [0.62, 2.42, -0.02], r: [0.1, 0, -0.5], width: 0.17, height: 0.36, depth: 0.05, grad: goldLo });
  b.leaf('chest', 'metal', goldHi, { p: [0.73, 2.35, 0.0], r: [0.1, 0, -0.9], width: 0.12, height: 0.25, depth: 0.04, grad: gold });
  b.octa('chest', 'teamGlow', '#ffffff', { p: [0.62, 2.16, 0.23], s: [0.05, 0.075, 0.03] });
  // right (weapon) shoulder: lighter leather + steel cap
  b.sphere('chest', 'cloth', navy, { p: [-0.45, 2.1, 0.0], s: [0.2, 0.18, 0.22], ws: 14, hs: 10 });
  b.sphere('chest', 'metal', steel, { p: [-0.52, 2.2, 0.02], s: [0.22, 0.16, 0.25], r: [0, 0, 0.3], ws: 18, hs: 10, grad: steelLo });
  b.torus('chest', 'metal', gold, { p: [-0.52, 2.14, 0.02], r: [1.25, 0, 0.3], R: 0.21, tube: 0.03, radial: 20, tubular: 8 });
  b.leaf('chest', 'metal', gold, { p: [-0.6, 2.35, -0.02], r: [0.1, 0, 0.55], width: 0.13, height: 0.28, depth: 0.045, grad: goldLo });
  b.octa('chest', 'teamGlow', '#ffffff', { p: [-0.52, 2.18, 0.21], s: [0.04, 0.06, 0.028] });

  /* ---------------------- cape, scarf & streamers ------------------- */
  b.cape('cape1', 'cloth', team, {
    p: [0, 2.18, -0.25],
    r: [0.16, 0, 0],
    width: 0.86,
    height: 0.72,
    seg: 10,
    wave: 0.09,
    flare: 0.14,
    point: 0.1,
    folds: 3,
    foldDepth: 0.05,
    grad: teamDk,
    trim: gold,
    trimSize: 0.08,
  });
  b.cape('cape2', 'cloth', team, {
    p: [0, 1.52, -0.39],
    r: [0.2, 0, 0],
    width: 0.98,
    height: 0.82,
    seg: 10,
    wave: 0.12,
    flare: 0.16,
    point: 0.24,
    folds: 3,
    foldDepth: 0.06,
    grad: teamDk,
    trim: gold,
    trimSize: 0.08,
  });
  // dragon crest on the cape
  b.torus('cape1', 'metal', gold, { p: [0, 1.92, -0.41], R: 0.13, tube: 0.028, arc: Math.PI * 1.5, r: [0.16, Math.PI, 0.5], radial: 20, tubular: 6 });
  b.torus('cape1', 'metal', goldHi, { p: [0.08, 1.84, -0.43], R: 0.08, tube: 0.022, arc: Math.PI * 1.4, r: [0.16, Math.PI, 2.4], radial: 18, tubular: 6 });
  b.octa('cape1', 'teamGlow', '#ffffff', { p: [0, 1.92, -0.44], s: [0.045, 0.07, 0.025], r: [0.16, 0, 0] });
  // thick scarf around the neck
  b.torus('chest', 'cloth', team, { p: [0, 2.3, 0.02], r: [1.32, 0, 0], R: 0.25, tube: 0.075, radial: 24, tubular: 8, grad: teamDk });
  b.torus('chest', 'cloth', teamHi, { p: [0, 2.35, 0.02], r: [1.32, 0, 0], R: 0.24, tube: 0.035, radial: 24, tubular: 6 });
  b.sphere('chest', 'metal', gold, { p: [0.24, 2.3, 0.14], s: [0.055, 0.055, 0.04], ws: 10, hs: 6 });
  // long scarf tails streaming behind (two chained segments per side)
  b.ribbon('ribbonL', 'cloth', team, {
    points: [
      [0.16, 2.2, -0.16],
      [0.3, 2.08, -0.36],
      [0.44, 1.9, -0.5],
      [0.48, 1.72, -0.56],
    ],
    width: 0.2,
    widthEnd: 0.17,
    grad: teamHi,
  });
  b.ribbon('ribbonL2', 'cloth', teamHi, {
    points: [
      [0.48, 1.74, -0.56],
      [0.52, 1.5, -0.64],
      [0.46, 1.24, -0.62],
      [0.36, 1.02, -0.54],
    ],
    width: 0.17,
    widthEnd: 0.05,
    grad: '#e6f8ff',
  });
  b.ribbon('ribbonR', 'cloth', team, {
    points: [
      [-0.16, 2.2, -0.16],
      [-0.3, 2.08, -0.36],
      [-0.44, 1.9, -0.5],
      [-0.48, 1.72, -0.56],
    ],
    width: 0.2,
    widthEnd: 0.17,
    grad: teamHi,
  });
  b.ribbon('ribbonR2', 'cloth', teamHi, {
    points: [
      [-0.48, 1.74, -0.56],
      [-0.52, 1.5, -0.64],
      [-0.46, 1.24, -0.62],
      [-0.36, 1.02, -0.54],
    ],
    width: 0.17,
    widthEnd: 0.05,
    grad: '#e6f8ff',
  });

  /* ------------------------------- arms ----------------------------- */
  for (const s of SIDE_SIGNS) {
    const upper = s === 1 ? 'upperArmL' : 'upperArmR';
    const fore = s === 1 ? 'forearmL' : 'forearmR';
    const hand = s === 1 ? 'handL' : 'handR';
    b.rod(upper, 'cloth', navy, [s * 0.44, 2.12, 0.02], [s * 0.56, 1.75, 0.06], 0.14, 0.115, { radial: 14, grad: '#0e1829' });
    b.sphere(upper, 'metal', steel, { p: [s * 0.51, 1.96, 0.03], s: [0.14, 0.18, 0.155], ws: 16, hs: 10, grad: steelLo });
    b.torus(upper, 'metal', gold, { p: [s * 0.535, 1.84, 0.045], r: [Math.PI / 2 - 0.2, 0, s * 0.36], R: 0.13, tube: 0.026, radial: 18 });
    b.sphere(upper, 'metal', steelLo, { p: [s * 0.56, 1.74, 0.055], s: [0.12, 0.12, 0.135], ws: 14, hs: 8, grad: C.iron });
    // forearm bracer
    b.rod(fore, 'cloth', navy, [s * 0.56, 1.73, 0.06], [s * 0.64, 1.36, 0.1], 0.11, 0.09, { radial: 12, grad: '#0e1829' });
    b.rod(fore, 'metal', steel, [s * 0.565, 1.72, 0.06], [s * 0.64, 1.38, 0.1], 0.135, 0.11, { radial: 16, grad: steelLo, cap: 'both' });
    b.sphere(fore, 'metal', steelHi, { p: [s * 0.64, 1.56, 0.075], s: [0.085, 0.18, 0.14], r: [0, 0, s * 0.16], ws: 14, hs: 10, grad: steel });
    b.rod(fore, 'metal', gold, [s * 0.59, 1.68, 0.165], [s * 0.67, 1.4, 0.18], 0.022, 0.026, { radial: 8 });
    b.torus(fore, 'metal', gold, { p: [s * 0.642, 1.4, 0.1], r: [Math.PI / 2 - 0.15, 0, s * 0.24], R: 0.11, tube: 0.026, radial: 18 });
    b.octa(fore, 'teamGlow', '#ffffff', { p: [s * 0.69, 1.58, 0.13], s: [0.03, 0.05, 0.025] });
    b.leaf(fore, 'metal', gold, { p: [s * 0.7, 1.74, 0.05], r: [0.2, 0, -s * 0.9], width: 0.09, height: 0.24, depth: 0.035, grad: goldLo });
    // gloved hand
    b.sphere(hand, 'cloth', '#1c2a3e', { p: [s * 0.65, 1.3, 0.12], s: [0.1, 0.125, 0.11], ws: 14, hs: 10, grad: '#0c1420' });
    b.sphere(hand, 'metal', steelHi, { p: [s * 0.665, 1.32, 0.19], s: [0.08, 0.09, 0.06], ws: 12, hs: 8, grad: steel });
    for (let k = 0; k < 3; k++) {
      b.sphere(hand, 'cloth', '#1c2a3e', { p: [s * (0.6 + k * 0.045), 1.22, 0.19], s: [0.035, 0.065, 0.05], ws: 8, hs: 6, grad: '#0c1420' });
    }
    b.torus(hand, 'metal', gold, { p: [s * 0.64, 1.38, 0.11], r: [Math.PI / 2 - 0.2, 0, s * 0.25], R: 0.09, tube: 0.022, radial: 16 });
  }

  /* -------------------------- dragon spear -------------------------- */
  // shaft (dark teal lacquer with gold bands)
  b.rod('weapon', 'cloth', '#1d3b4a', [-0.72, 0.1, 0.22], [-0.72, 2.98, 0.22], 0.036, 0.04, { radial: 12, grad: '#0d2029' });
  for (const y of [0.22, 0.62, 1.02, 1.5, 1.92, 2.34, 2.72, 2.94]) {
    b.torus('weapon', 'metal', gold, { p: [-0.72, y, 0.22], r: [Math.PI / 2, 0, 0], R: 0.046, tube: 0.018, radial: 16, tubular: 6 });
  }
  // butt spike
  b.cone('weapon', 'metal', steel, [-0.72, 0.1, 0.22], [-0.72, 0.02, 0.22], 0.05, { radial: 8, grad: steelHi });
  b.sphere('weapon', 'metal', gold, { p: [-0.72, 0.12, 0.22], s: [0.06, 0.05, 0.06], ws: 10, hs: 8, grad: goldLo });
  // glowing runes along the shaft
  for (let i = 0; i < 4; i++) {
    b.octa('weapon', 'teamGlow', '#ffffff', { p: [-0.72, 0.86 + i * 0.44, 0.258], s: [0.022, 0.055, 0.016] });
  }
  // dragon-coil below the spearhead
  for (let i = 0; i < 3; i++) {
    b.torus('weapon', 'metal', gold, { p: [-0.72, 2.62 + i * 0.1, 0.22], r: [Math.PI / 2 + 0.25, 0.5, 0], R: 0.075 - i * 0.008, tube: 0.026, arc: Math.PI * 1.5, radial: 18, tubular: 6, grad: goldLo });
  }
  b.sphere('weapon', 'metal', goldHi, { p: [-0.72, 2.98, 0.22], s: [0.085, 0.07, 0.085], ws: 14, hs: 10, grad: gold });
  b.octa('weapon', 'teamGlow', '#ffffff', { p: [-0.72, 3.02, 0.26], s: [0.04, 0.065, 0.03] });
  // spearhead: long leaf blade with cyan edge glow
  b.leaf('weapon', 'metal', steelHi, { p: [-0.72, 3.22, 0.22], width: 0.24, height: 0.62, depth: 0.06, grad: '#e9fbff' });
  b.leaf('weapon', 'glow', '#ffffff', { p: [-0.72, 3.2, 0.252], width: 0.07, height: 0.42, depth: 0.02, grad: '#ffffff' });
  for (const s of SIDE_SIGNS) {
    b.leaf('weapon', 'metal', gold, { p: [-0.72 + s * 0.11, 3.02, 0.22], r: [0, 0, -s * 0.95], width: 0.08, height: 0.24, depth: 0.04, grad: goldLo });
  }
  // crimson/team tassel under the head
  b.torus('weapon', 'cloth', '#c23a3a', { p: [-0.72, 2.96, 0.22], r: [Math.PI / 2, 0, 0], R: 0.07, tube: 0.03, radial: 16, tubular: 6 });
  b.ribbon('weapon', 'cloth', '#c23a3a', {
    points: [
      [-0.72, 2.94, 0.22],
      [-0.78, 2.76, 0.18],
      [-0.86, 2.56, 0.1],
      [-0.84, 2.36, 0.02],
    ],
    width: 0.11,
    widthEnd: 0.035,
    grad: '#7e1f24',
  });
  b.ribbon('weapon', 'cloth', team, {
    points: [
      [-0.68, 2.94, 0.22],
      [-0.62, 2.76, 0.2],
      [-0.56, 2.58, 0.14],
      [-0.58, 2.4, 0.08],
    ],
    width: 0.09,
    widthEnd: 0.03,
    grad: teamHi,
  });

  /* ------------------------------- head ----------------------------- */
  b.cyl('neck', 'skin', C.skinWarm, { p: [0, 2.29, 0.01], rBot: 0.135, rTop: 0.115, h: 0.18, radial: 16, grad: C.skinShadow });
  b.sphere('head', 'skin', C.skin, { p: [0, 2.55, 0.04], s: [0.215, 0.24, 0.22], ws: 24, hs: 16, grad: C.skinWarm });
  b.sphere('head', 'skin', C.skin, { p: [0, 2.465, 0.08], s: [0.165, 0.13, 0.17], ws: 20, hs: 12, grad: C.skinWarm });
  addHeroFace(b, 'head', {
    head: [0, 2.55, 0.04],
    radius: 0.22,
    skin: C.skin,
    shadow: C.skinShadow,
    eyeSurface: 'cloth',
    eyeColor: '#2f9fc4',
    pupil: '#0f2230',
    eyeScale: 0.96,
    browColor: '#1e2c3e',
    browSurface: 'hair',
    lashColor: '#16212e',
    lip: '#a85652',
    style: 'sharp',
  });

  // dark navy hair with cyan tips
  b.sphere('head', 'hair', hair, { p: [0, 2.64, 0.0], s: [0.24, 0.185, 0.248], ws: 22, hs: 14, grad: '#16202f' });
  b.sphere('head', 'hair', hair, { p: [0, 2.54, -0.1], s: [0.22, 0.24, 0.16], ws: 20, hs: 12, grad: '#16202f' });
  for (const s of SIDE_SIGNS) {
    b.sphere('head', 'hair', hair, { p: [s * 0.208, 2.52, 0.07], s: [0.042, 0.13, 0.07], ws: 12, hs: 8, grad: hairTip });
    b.ribbon('head', 'hair', hair, {
      points: [
        [s * 0.21, 2.48, 0.08],
        [s * 0.235, 2.3, 0.12],
        [s * 0.22, 2.1, 0.14],
        [s * 0.18, 1.92, 0.12],
      ],
      width: 0.075,
      widthEnd: 0.025,
      grad: hairTip,
    });
  }
  const bangs: [number, number, number, number][] = [
    [-0.15, 2.7, 0.175, 0.35],
    [-0.055, 2.72, 0.21, 0.12],
    [0.05, 2.72, 0.21, -0.1],
    [0.15, 2.7, 0.175, -0.35],
  ];
  for (const [x, y, z, tilt] of bangs) {
    b.leaf('head', 'hair', hairHi, { p: [x, y, z], r: [0.26, 0, Math.PI + tilt], width: 0.1, height: 0.23, depth: 0.04, grad: hairTip });
  }
  // gold/cyan crown band + dragon horn crest
  b.torus('head', 'metal', gold, { p: [0, 2.76, 0.02], r: [1.3, 0, 0], R: 0.235, tube: 0.026, radial: 28, tubular: 8, grad: goldLo });
  b.extrude('head', 'metal', goldHi, { shape: starShape(6, 0.11, 0.045), depth: 0.04, p: [0, 2.86, 0.16], r: [0.15, 0, 0] });
  b.octa('head', 'teamGlow', '#ffffff', { p: [0, 2.86, 0.205], s: [0.045, 0.075, 0.03] });
  for (const s of SIDE_SIGNS) {
    b.cone('head', 'metal', gold, [s * 0.1, 2.84, 0.06], [s * 0.24, 3.0, -0.08], 0.045, { radial: 8, grad: goldHi });
    b.octa('head', 'glow', '#ffffff', { p: [s * 0.245, 3.01, -0.085], s: [0.022, 0.04, 0.022] });
  }
  // team headband tails
  b.ribbon('head', 'cloth', team, {
    points: [
      [0.16, 2.72, -0.14],
      [0.3, 2.56, -0.32],
      [0.36, 2.3, -0.44],
      [0.32, 2.04, -0.46],
    ],
    width: 0.085,
    widthEnd: 0.03,
    grad: teamHi,
  });
  b.ribbon('head', 'cloth', team, {
    points: [
      [-0.14, 2.72, -0.14],
      [-0.26, 2.58, -0.34],
      [-0.3, 2.34, -0.46],
      [-0.24, 2.1, -0.48],
    ],
    width: 0.08,
    widthEnd: 0.03,
    grad: teamHi,
  });

  // high ponytail (three chained segments)
  b.sphere('ponytail1', 'hair', hair, { p: [0, 2.72, -0.16], s: [0.115, 0.12, 0.115], ws: 16, hs: 10, grad: '#16202f' });
  b.ribbon('ponytail1', 'hair', hair, {
    points: [
      [0, 2.72, -0.16],
      [0, 2.8, -0.36],
      [0, 2.68, -0.52],
    ],
    width: 0.19,
    widthEnd: 0.15,
    grad: hairTip,
  });
  b.torus('ponytail1', 'metal', gold, { p: [0, 2.7, -0.2], r: [1.25, 0, 0], R: 0.105, tube: 0.028, radial: 18, tubular: 8 });
  b.ribbon('ponytail2', 'hair', hair, {
    points: [
      [0, 2.68, -0.52],
      [0, 2.44, -0.62],
      [0, 2.16, -0.6],
    ],
    width: 0.15,
    widthEnd: 0.11,
    grad: hairTip,
  });
  b.sphere('ponytail2', 'hair', hair, { p: [0, 2.16, -0.6], s: [0.075, 0.1, 0.075], ws: 12, hs: 8, grad: hairTip });
  b.ribbon('ponytail3', 'hair', hair, {
    points: [
      [0, 2.16, -0.6],
      [0, 1.88, -0.54],
      [0, 1.62, -0.42],
    ],
    width: 0.11,
    widthEnd: 0.03,
    grad: '#c8f4ff',
  });
  b.ribbon('hairBack', 'hair', hair, {
    points: [
      [0, 2.58, -0.16],
      [0.04, 2.38, -0.22],
      [0.02, 2.18, -0.2],
    ],
    width: 0.24,
    widthEnd: 0.1,
    grad: hairTip,
  });

  /* --------------------- orbiting dragon-energy orbs ---------------- */
  const orbs: { node: string; p: [number, number, number]; s: number }[] = [
    { node: 'orbitA', p: [0.82, 1.5, 0.16], s: 1 },
    { node: 'orbitB', p: [-0.78, 2.02, -0.24], s: 0.85 },
  ];
  for (const o of orbs) {
    b.octa(o.node, 'glow', '#ffffff', { p: o.p, s: [0.085 * o.s, 0.14 * o.s, 0.085 * o.s] });
    b.torus(o.node, 'metal', gold, { p: o.p, r: [0.4, 0.3, 0], R: 0.13 * o.s, tube: 0.018, radial: 18, tubular: 6 });
    b.torus(o.node, 'glow', '#ffffff', { p: o.p, r: [1.2, 0.2, 0.4], R: 0.19 * o.s, tube: 0.012, arc: Math.PI * 1.3, radial: 18, tubular: 6 });
    b.octa(o.node, 'teamGlow', '#ffffff', { p: [o.p[0] + 0.16, o.p[1] - 0.1, o.p[2] + 0.08], s: [0.03, 0.05, 0.03] });
  }
}
