/**
 * 鲁班七号 · 机关造物 — 机关大师鲁班打造的第七号机关人偶。
 * 视觉：大头小身的木偶机关人、黄铜护目镜 + 青色发光镜片、橙色夹克与奶油色脸盘、
 * 鲨嘴手炮、发条钥匙与齿轮背包、队色围巾与小旗、悬浮齿轮。身高约 2.04（最矮）。
 */
import type { HeroAssembler } from '../heroParts';
import { gearShape, starShape } from '../heroParts';
import { C, SIDE_SIGNS } from './common';

export function buildLuban(b: HeroAssembler): void {
  const P = b.pal;
  const team = P.teamMain;
  const teamHi = P.teamLight;
  const teamDk = P.teamDark;
  const gold = C.gold;
  const brass = '#d9a441';
  const brassHi = '#f6d27e';
  const brassDk = '#8a5c1e';
  const orange = '#ff9a3d';
  const orangeDk = '#b85a1c';
  const cream = '#fff2dc';
  const creamShade = '#e6cba6';
  const wood = '#b07a45';
  const woodDk = '#6e4526';
  const iron = '#4b5362';
  const ironDk = '#272c37';
  /* --------------------------- rig joints --------------------------- */
  b.node('body', 'root', [0, 0.86, 0]);
  b.node('spine', 'body', [0, 1.02, 0]);
  b.node('chest', 'spine', [0, 1.18, 0]);
  b.node('neck', 'chest', [0, 1.56, 0]);
  b.node('head', 'neck', [0, 1.64, 0]);
  b.node('upperArmL', 'chest', [0.36, 1.48, 0.02]);
  b.node('forearmL', 'upperArmL', [0.48, 1.16, 0.06]);
  b.node('handL', 'forearmL', [0.56, 0.86, 0.12]);
  b.node('upperArmR', 'chest', [-0.36, 1.48, 0.02]);
  b.node('forearmR', 'upperArmR', [-0.48, 1.16, 0.06]);
  b.node('handR', 'forearmR', [-0.56, 0.86, 0.12]);
  b.node('weapon', 'handR', [-0.6, 0.88, 0.18]);
  b.node('thighL', 'body', [0.18, 0.84, 0]);
  b.node('shinL', 'thighL', [0.2, 0.46, 0.02]);
  b.node('footL', 'shinL', [0.21, 0.12, 0.03]);
  b.node('thighR', 'body', [-0.18, 0.84, 0]);
  b.node('shinR', 'thighR', [-0.2, 0.46, 0.02]);
  b.node('footR', 'shinR', [-0.21, 0.12, 0.03]);
  b.node('skirtF', 'body', [0, 0.92, 0.22]);
  b.node('skirtB', 'body', [0, 0.92, -0.22]);
  b.node('ribbonL', 'chest', [0.2, 1.52, 0.08]);
  b.node('ribbonL2', 'ribbonL', [0.44, 1.24, 0.1]);
  b.node('ribbonR', 'chest', [-0.2, 1.52, 0.08]);
  b.node('ribbonR2', 'ribbonR', [-0.44, 1.24, 0.1]);
  b.node('cape1', 'chest', [0.2, 1.74, -0.34]);
  b.node('orbitA', 'root', [0, 1.2, 0]);
  b.node('orbitB', 'root', [0, 1.2, 0]);

  /* ------------------------------ legs ------------------------------ */
  for (const s of SIDE_SIGNS) {
    const thigh = s === 1 ? 'thighL' : 'thighR';
    const shin = s === 1 ? 'shinL' : 'shinR';
    const foot = s === 1 ? 'footL' : 'footR';
    // striped toy trousers
    b.rod(thigh, 'cloth', orange, [s * 0.19, 0.5, 0.02], [s * 0.18, 0.84, 0.0], 0.115, 0.145, { radial: 14, grad: orangeDk });
    b.torus(thigh, 'cloth', cream, { p: [s * 0.185, 0.66, 0.02], r: [Math.PI / 2, 0, 0], R: 0.13, tube: 0.03, radial: 18, grad: creamShade });
    // brass hip & knee joints
    b.sphere(thigh, 'metal', brass, { p: [s * 0.18, 0.84, 0.0], s: [0.11, 0.11, 0.11], ws: 14, hs: 10, grad: brassDk });
    b.sphere(thigh, 'metal', brassHi, { p: [s * 0.3, 0.84, 0.0], s: [0.055, 0.055, 0.055], ws: 10, hs: 8, grad: brass });
    b.sphere(shin, 'metal', brass, { p: [s * 0.2, 0.46, 0.02], s: [0.1, 0.1, 0.1], ws: 14, hs: 10, grad: brassDk });
    b.torus(shin, 'metal', brassHi, { p: [s * 0.2, 0.46, 0.02], r: [0, Math.PI / 2, 0], R: 0.1, tube: 0.022, radial: 18, tubular: 6 });
    // cream shin tube with brass bands
    b.rod(shin, 'cloth', cream, [s * 0.205, 0.16, 0.02], [s * 0.2, 0.44, 0.02], 0.1, 0.115, { radial: 14, grad: creamShade });
    b.torus(shin, 'metal', brass, { p: [s * 0.2, 0.36, 0.02], r: [Math.PI / 2, 0, 0], R: 0.112, tube: 0.026, radial: 18 });
    b.torus(shin, 'metal', brass, { p: [s * 0.2, 0.22, 0.02], r: [Math.PI / 2, 0, 0], R: 0.105, tube: 0.026, radial: 18 });
    // chunky boots
    b.box(foot, 'cloth', orangeDk, { p: [s * 0.21, 0.045, 0.08], s: [0.26, 0.08, 0.46], grad: '#6e3410' });
    b.sphere(foot, 'cloth', orange, { p: [s * 0.21, 0.14, 0.0], s: [0.15, 0.15, 0.17], ws: 16, hs: 10, grad: orangeDk });
    b.sphere(foot, 'metal', brass, { p: [s * 0.21, 0.12, 0.25], s: [0.15, 0.115, 0.25], ws: 18, hs: 10, grad: brassDk });
    b.torus(foot, 'metal', brassHi, { p: [s * 0.21, 0.12, 0.12], r: [Math.PI / 2, 0, 0], R: 0.15, tube: 0.03, s: [1, 1.55, 1], radial: 18 });
    b.leaf(foot, 'metal', brassHi, { p: [s * 0.21, 0.17, 0.46], r: [1.05, 0, 0], width: 0.11, height: 0.2, depth: 0.03, grad: brass });
    b.octa(foot, 'glow', '#ffffff', { p: [s * 0.21, 0.16, 0.52], s: [0.03, 0.05, 0.025] });
    b.box(foot, 'glow', '#ffffff', { p: [s * 0.21, 0.03, 0.14], s: [0.16, 0.02, 0.3] });
  }

  /* --------------------------- hips & jacket ------------------------ */
  b.sphere('body', 'cloth', orange, { p: [0, 0.9, 0.0], s: [0.3, 0.22, 0.25], ws: 20, hs: 12, grad: orangeDk });
  b.torus('body', 'cloth', woodDk, { p: [0, 0.98, 0.01], r: [Math.PI / 2, 0, 0], R: 0.29, tube: 0.05, radial: 26, tubular: 8, grad: '#3a2414' });
  // gear belt buckle
  b.extrude('body', 'metal', brassHi, { shape: gearShape(10, 0.14, 0.105, 0.045), depth: 0.045, p: [0, 0.98, 0.28] });
  b.octa('body', 'teamGlow', '#ffffff', { p: [0, 0.98, 0.33], s: [0.05, 0.075, 0.03] });
  // little tool pouch & wrench at the hip
  b.sphere('body', 'cloth', wood, { p: [0.3, 0.9, 0.12], s: [0.1, 0.12, 0.09], ws: 14, hs: 10, grad: woodDk });
  b.rod('body', 'metal', brass, [0.34, 0.82, 0.16], [0.42, 1.06, 0.14], 0.022, 0.026, { radial: 8, grad: brassDk });
  b.torus('body', 'metal', brassHi, { p: [0.43, 1.1, 0.14], R: 0.05, tube: 0.02, arc: Math.PI * 1.5, r: [0, 0, 0.6], radial: 16, tubular: 6 });
  // jacket tails (front & back)
  b.cape('skirtF', 'cloth', orange, {
    p: [0, 0.94, 0.22],
    r: [-0.1, 0, 0],
    width: 0.36,
    height: 0.42,
    seg: 8,
    wave: 0.03,
    flare: 0.12,
    point: 0.1,
    folds: 2,
    foldDepth: 0.025,
    grad: orangeDk,
    trim: cream,
    trimSize: 0.14,
  });
  b.cape('skirtB', 'cloth', orange, {
    p: [0, 0.94, -0.22],
    r: [0.12, 0, 0],
    width: 0.44,
    height: 0.46,
    seg: 8,
    wave: 0.04,
    flare: 0.14,
    point: 0.12,
    folds: 2,
    foldDepth: 0.03,
    grad: orangeDk,
    trim: cream,
    trimSize: 0.14,
  });

  /* ------------------------------ torso ----------------------------- */
  b.sphere('spine', 'cloth', orange, { p: [0, 1.12, 0.02], s: [0.3, 0.24, 0.25], ws: 20, hs: 12, grad: orangeDk });
  b.sphere('chest', 'cloth', orange, { p: [0, 1.36, 0.03], s: [0.34, 0.28, 0.28], ws: 22, hs: 14, grad: orangeDk });
  // cream chest panel with brass buttons & a glowing pressure gauge
  b.sphere('chest', 'cloth', cream, { p: [0, 1.36, 0.2], s: [0.22, 0.22, 0.12], ws: 18, hs: 12, grad: creamShade });
  b.torus('chest', 'metal', brass, { p: [0, 1.37, 0.3], R: 0.1, tube: 0.026, radial: 22, tubular: 8 });
  b.sphere('chest', 'glow', '#ffffff', { p: [0, 1.37, 0.3], s: [0.075, 0.075, 0.03], ws: 16, hs: 10 });
  b.rod('chest', 'metal', brassHi, [0, 1.37, 0.335], [0.045, 1.42, 0.335], 0.012, 0.008, { radial: 6 });
  for (const s of SIDE_SIGNS) {
    b.sphere('chest', 'metal', brassHi, { p: [s * 0.13, 1.5, 0.28], s: [0.035, 0.035, 0.025], ws: 10, hs: 6, grad: brass });
    b.sphere('chest', 'metal', brassHi, { p: [s * 0.13, 1.26, 0.3], s: [0.035, 0.035, 0.025], ws: 10, hs: 6, grad: brass });
  }
  // brass collar ring
  b.torus('chest', 'metal', brass, { p: [0, 1.58, 0.02], r: [Math.PI / 2, 0, 0], R: 0.2, tube: 0.045, radial: 24, tubular: 8, grad: brassDk });
  // team scarf around the neck
  b.torus('chest', 'cloth', team, { p: [0, 1.6, 0.02], r: [1.32, 0, 0], R: 0.22, tube: 0.07, radial: 24, tubular: 8, grad: teamDk });
  b.torus('chest', 'cloth', teamHi, { p: [0, 1.65, 0.02], r: [1.32, 0, 0], R: 0.21, tube: 0.03, radial: 24, tubular: 6 });
  b.sphere('chest', 'metal', brassHi, { p: [0.2, 1.6, 0.14], s: [0.05, 0.05, 0.04], ws: 10, hs: 6, grad: brass });

  /* --------------------------- scarf tails -------------------------- */
  b.ribbon('ribbonL', 'cloth', team, {
    points: [
      [0.2, 1.54, 0.06],
      [0.36, 1.48, -0.14],
      [0.48, 1.34, -0.36],
      [0.5, 1.2, -0.52],
    ],
    width: 0.17,
    widthEnd: 0.14,
    grad: teamHi,
  });
  b.ribbon('ribbonL2', 'cloth', teamHi, {
    points: [
      [0.5, 1.22, -0.52],
      [0.52, 1.04, -0.66],
      [0.44, 0.86, -0.72],
      [0.34, 0.72, -0.7],
    ],
    width: 0.14,
    widthEnd: 0.045,
    grad: '#e8f8ff',
  });
  b.ribbon('ribbonR', 'cloth', team, {
    points: [
      [-0.2, 1.54, 0.06],
      [-0.36, 1.48, -0.14],
      [-0.48, 1.34, -0.36],
      [-0.5, 1.2, -0.52],
    ],
    width: 0.17,
    widthEnd: 0.14,
    grad: teamHi,
  });
  b.ribbon('ribbonR2', 'cloth', teamHi, {
    points: [
      [-0.5, 1.22, -0.52],
      [-0.52, 1.04, -0.66],
      [-0.44, 0.86, -0.72],
      [-0.34, 0.72, -0.7],
    ],
    width: 0.14,
    widthEnd: 0.045,
    grad: '#e8f8ff',
  });

  /* ---------------------- backpack & wind-up key -------------------- */
  // wooden/brass pack
  b.box('chest', 'cloth', wood, { p: [0, 1.32, -0.34], s: [0.56, 0.52, 0.28], grad: woodDk });
  b.box('chest', 'metal', brass, { p: [0, 1.56, -0.34], s: [0.6, 0.07, 0.32], grad: brassDk });
  b.box('chest', 'metal', brass, { p: [0, 1.08, -0.34], s: [0.6, 0.07, 0.32], grad: brassDk });
  for (const s of SIDE_SIGNS) {
    b.box('chest', 'metal', iron, { p: [s * 0.24, 1.32, -0.34], s: [0.06, 0.54, 0.3], grad: ironDk });
    // exhaust pipes
    b.cyl('chest', 'metal', iron, { p: [s * 0.2, 1.72, -0.4], rBot: 0.055, rTop: 0.07, h: 0.32, radial: 12, grad: ironDk });
    b.torus('chest', 'metal', brass, { p: [s * 0.2, 1.86, -0.4], r: [Math.PI / 2, 0, 0], R: 0.07, tube: 0.022, radial: 16 });
    b.octa('chest', 'glow', '#ffffff', { p: [s * 0.2, 1.9, -0.4], s: [0.04, 0.06, 0.04] });
  }
  // big brass gear on the back
  b.extrude('chest', 'metal', brassHi, { shape: gearShape(12, 0.24, 0.18, 0.06), depth: 0.05, p: [0, 1.34, -0.5] });
  b.extrude('chest', 'metal', iron, { shape: gearShape(8, 0.13, 0.09, 0.035), depth: 0.05, p: [0.2, 1.16, -0.51] });
  b.sphere('chest', 'metal', brass, { p: [0, 1.34, -0.53], s: [0.07, 0.07, 0.05], ws: 12, hs: 8, grad: brassDk });
  b.octa('chest', 'teamGlow', '#ffffff', { p: [0, 1.34, -0.57], s: [0.045, 0.07, 0.03] });
  // wind-up key
  b.rod('chest', 'metal', brassHi, [0, 1.34, -0.54], [0, 1.34, -0.78], 0.04, 0.036, { radial: 10, grad: brass });
  for (const s of SIDE_SIGNS) {
    b.torus('chest', 'metal', brassHi, { p: [s * 0.12, 1.34, -0.82], R: 0.11, tube: 0.032, radial: 22, tubular: 8, grad: brass });
  }
  b.sphere('chest', 'metal', brass, { p: [0, 1.34, -0.8], s: [0.055, 0.055, 0.055], ws: 12, hs: 8, grad: brassDk });
  // little team pennant on the pack
  b.rod('chest', 'metal', brass, [0.26, 1.56, -0.36], [0.26, 2.02, -0.4], 0.022, 0.018, { radial: 8, grad: brassDk });
  b.sphere('chest', 'metal', brassHi, { p: [0.26, 2.05, -0.4], s: [0.04, 0.04, 0.04], ws: 10, hs: 6, grad: brass });
  b.cape('cape1', 'cloth', team, {
    p: [0.28, 2.0, -0.4],
    r: [0.04, -0.3, 0.06],
    width: 0.32,
    height: 0.4,
    seg: 8,
    wave: 0.06,
    flare: 0.06,
    point: 0.12,
    folds: 2,
    foldDepth: 0.03,
    grad: teamDk,
    trim: gold,
    trimSize: 0.12,
  });
  b.octa('cape1', 'teamGlow', '#ffffff', { p: [0.4, 1.82, -0.47], s: [0.03, 0.05, 0.02] });

  /* ------------------------------- arms ----------------------------- */
  for (const s of SIDE_SIGNS) {
    const upper = s === 1 ? 'upperArmL' : 'upperArmR';
    const fore = s === 1 ? 'forearmL' : 'forearmR';
    const hand = s === 1 ? 'handL' : 'handR';
    // orange sleeve + brass shoulder ball
    b.sphere(upper, 'metal', brass, { p: [s * 0.37, 1.48, 0.02], s: [0.13, 0.13, 0.13], ws: 16, hs: 10, grad: brassDk });
    b.torus(upper, 'metal', brassHi, { p: [s * 0.37, 1.48, 0.02], r: [0, Math.PI / 2, 0], R: 0.13, tube: 0.026, radial: 20, tubular: 6 });
    b.rod(upper, 'cloth', orange, [s * 0.38, 1.44, 0.03], [s * 0.48, 1.18, 0.06], 0.115, 0.1, { radial: 14, grad: orangeDk });
    b.torus(upper, 'cloth', cream, { p: [s * 0.43, 1.31, 0.045], r: [Math.PI / 2 - 0.2, 0, s * 0.36], R: 0.105, tube: 0.026, radial: 18, grad: creamShade });
    // brass elbow joint + cream forearm
    b.sphere(fore, 'metal', brass, { p: [s * 0.48, 1.16, 0.06], s: [0.1, 0.1, 0.1], ws: 14, hs: 10, grad: brassDk });
    b.rod(fore, 'cloth', cream, [s * 0.49, 1.14, 0.07], [s * 0.56, 0.88, 0.12], 0.095, 0.11, { radial: 14, grad: creamShade });
    b.torus(fore, 'metal', brass, { p: [s * 0.54, 0.94, 0.11], r: [Math.PI / 2 - 0.2, 0, s * 0.3], R: 0.108, tube: 0.026, radial: 18 });
    b.torus(fore, 'metal', brass, { p: [s * 0.5, 1.1, 0.075], r: [Math.PI / 2 - 0.2, 0, s * 0.3], R: 0.1, tube: 0.022, radial: 18 });
    // big toy glove
    b.sphere(hand, 'cloth', cream, { p: [s * 0.57, 0.84, 0.14], s: [0.13, 0.14, 0.13], ws: 16, hs: 10, grad: creamShade });
    b.sphere(hand, 'cloth', cream, { p: [s * 0.57, 0.76, 0.2], s: [0.09, 0.08, 0.09], ws: 12, hs: 8, grad: creamShade });
    b.sphere(hand, 'cloth', cream, { p: [s * 0.47, 0.86, 0.18], s: [0.055, 0.075, 0.07], ws: 10, hs: 8, grad: creamShade });
    b.torus(hand, 'metal', brass, { p: [s * 0.57, 0.92, 0.13], r: [Math.PI / 2 - 0.2, 0, s * 0.25], R: 0.1, tube: 0.026, radial: 16 });
    b.octa(hand, 'teamGlow', '#ffffff', { p: [s * 0.64, 0.86, 0.2], s: [0.026, 0.042, 0.022] });
  }

  /* -------------------------- shark-mouth cannon -------------------- */
  // held in the right hand, barrel pointing +Z; the weapon node recoils on fire.
  const cx = -0.6;
  const cy = 0.9;
  const cz = 0.18;
  b.rod('weapon', 'metal', brass, [cx, cy - 0.02, cz - 0.12], [cx, cy, cz + 0.1], 0.11, 0.13, { radial: 16, grad: brassDk, cap: 'start' });
  b.cyl('weapon', 'metal', orange, { p: [cx, cy, cz + 0.28], r: [Math.PI / 2, 0, 0], rBot: 0.145, rTop: 0.17, h: 0.46, radial: 18, grad: orangeDk });
  b.torus('weapon', 'metal', brassHi, { p: [cx, cy, cz + 0.1], r: [0, 0, 0], R: 0.15, tube: 0.032, radial: 22, tubular: 8 });
  b.torus('weapon', 'metal', brassHi, { p: [cx, cy, cz + 0.44], r: [0, 0, 0], R: 0.175, tube: 0.036, radial: 22, tubular: 8 });
  // iron muzzle with glowing bore
  b.cyl('weapon', 'metal', iron, { p: [cx, cy, cz + 0.54], r: [Math.PI / 2, 0, 0], rBot: 0.19, rTop: 0.2, h: 0.16, radial: 20, grad: ironDk });
  b.cyl('weapon', 'glow', '#ffffff', { p: [cx, cy, cz + 0.62], r: [Math.PI / 2, 0, 0], rBot: 0.13, rTop: 0.13, h: 0.03, radial: 18 });
  b.torus('weapon', 'metal', brass, { p: [cx, cy, cz + 0.63], R: 0.16, tube: 0.026, radial: 22, tubular: 8 });
  // shark teeth around the muzzle
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const px = cx + Math.cos(a) * 0.17;
    const py = cy + Math.sin(a) * 0.17;
    b.cone('weapon', 'cloth', '#fff8ec', [px, py, cz + 0.62], [px + Math.cos(a) * 0.03, py + Math.sin(a) * 0.03, cz + 0.76], 0.035, { radial: 6, grad: '#e6d6bc' });
  }
  // pressure tank & pipes on top of the barrel
  b.cyl('weapon', 'metal', brass, { p: [cx, cy + 0.17, cz + 0.24], r: [Math.PI / 2, 0, 0], rBot: 0.065, rTop: 0.065, h: 0.34, radial: 12, grad: brassDk });
  b.torus('weapon', 'metal', brassHi, { p: [cx, cy + 0.17, cz + 0.1], R: 0.07, tube: 0.02, radial: 16, tubular: 6 });
  b.torus('weapon', 'metal', brassHi, { p: [cx, cy + 0.17, cz + 0.38], R: 0.07, tube: 0.02, radial: 16, tubular: 6 });
  b.octa('weapon', 'glow', '#ffffff', { p: [cx, cy + 0.25, cz + 0.24], s: [0.035, 0.05, 0.035] });
  // team ribbon tied to the barrel
  b.ribbon('weapon', 'cloth', team, {
    points: [
      [cx + 0.1, cy + 0.05, cz + 0.2],
      [cx + 0.2, cy - 0.04, cz + 0.12],
      [cx + 0.26, cy - 0.18, cz + 0.02],
      [cx + 0.22, cy - 0.32, cz - 0.06],
    ],
    width: 0.075,
    widthEnd: 0.028,
    grad: teamHi,
  });
  // little sight & gear on the side
  b.torus('weapon', 'metal', brassHi, { p: [cx - 0.16, cy + 0.06, cz + 0.3], r: [0, Math.PI / 2, 0], R: 0.07, tube: 0.022, radial: 18, tubular: 6 });
  b.octa('weapon', 'teamGlow', '#ffffff', { p: [cx - 0.16, cy + 0.06, cz + 0.3], s: [0.03, 0.05, 0.03] });

  /* ------------------------------- head ----------------------------- */
  b.cyl('neck', 'metal', brass, { p: [0, 1.6, 0.01], rBot: 0.11, rTop: 0.1, h: 0.14, radial: 14, grad: brassDk });
  b.torus('neck', 'metal', brassHi, { p: [0, 1.66, 0.01], r: [Math.PI / 2, 0, 0], R: 0.12, tube: 0.028, radial: 20, tubular: 6 });
  // big round puppet head (cream face plate + orange helmet shell)
  b.sphere('head', 'cloth', cream, { p: [0, 1.94, 0.05], s: [0.36, 0.34, 0.33], ws: 26, hs: 18, grad: creamShade });
  b.sphere('head', 'cloth', orange, { p: [0, 2.02, -0.04], s: [0.385, 0.31, 0.35], ws: 24, hs: 16, grad: orangeDk });
  b.torus('head', 'metal', brass, { p: [0, 2.02, 0.02], r: [1.28, 0, 0], R: 0.37, tube: 0.04, radial: 30, tubular: 8, grad: brassDk });
  // rivets around the helmet rim
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.2;
    b.sphere('head', 'metal', brassHi, { p: [Math.cos(a) * 0.36, 2.02 + Math.sin(a) * 0.07, 0.02 + Math.sin(a) * 0.3], s: 0.028, ws: 8, hs: 6, grad: brass });
  }
  // brass goggle frames + glowing cyan lenses
  for (const s of SIDE_SIGNS) {
    b.torus('head', 'metal', brassHi, { p: [s * 0.145, 1.99, 0.335], R: 0.115, tube: 0.036, radial: 26, tubular: 10, grad: brass });
    b.torus('head', 'metal', brass, { p: [s * 0.145, 1.99, 0.36], R: 0.085, tube: 0.018, radial: 22, tubular: 6 });
    b.sphere('head', 'glow', '#ffffff', { p: [s * 0.145, 1.99, 0.34], s: [0.095, 0.095, 0.04], ws: 18, hs: 12 });
    // pupil ring + catchlight
    b.torus('head', 'cloth', '#1c3a4a', { p: [s * 0.145, 1.99, 0.378], R: 0.042, tube: 0.014, radial: 18, tubular: 6 });
    b.sphere('head', 'cloth', '#ffffff', { p: [s * 0.12, 2.02, 0.385], s: 0.022, ws: 8, hs: 6 });
    // brass brow bolts
    b.rod('head', 'metal', brass, [s * 0.06, 2.14, 0.31], [s * 0.24, 2.1, 0.27], 0.026, 0.032, { radial: 8, grad: brassDk });
    b.sphere('head', 'metal', brassHi, { p: [s * 0.25, 2.1, 0.265], s: 0.04, ws: 10, hs: 6, grad: brass });
    // rosy cheek discs
    b.sphere('head', 'cloth', '#ffb08a', { p: [s * 0.24, 1.86, 0.27], s: [0.06, 0.045, 0.03], ws: 12, hs: 8, grad: '#f08a6a' });
    // ear bolts / wind-up cogs
    b.cyl('head', 'metal', brass, { p: [s * 0.37, 1.94, 0.02], r: [0, 0, Math.PI / 2], rBot: 0.085, rTop: 0.085, h: 0.07, radial: 16, grad: brassDk });
    b.extrude('head', 'metal', brassHi, { shape: gearShape(8, 0.075, 0.055, 0.02), depth: 0.035, p: [s * 0.42, 1.94, 0.02], r: [0, s * Math.PI / 2, 0] });
    b.octa('head', 'teamGlow', '#ffffff', { p: [s * 0.44, 1.94, 0.02], s: [0.022, 0.04, 0.022] });
  }
  // nose bolt & stitched smile
  b.sphere('head', 'metal', brass, { p: [0, 1.9, 0.36], s: [0.045, 0.045, 0.04], ws: 12, hs: 8, grad: brassDk });
  b.torus('head', 'cloth', '#5a3a2a', { p: [0, 1.83, 0.33], R: 0.1, tube: 0.018, arc: Math.PI * 0.9, r: [0.15, 0, Math.PI + 0.15], radial: 22, tubular: 6 });
  for (const x of [-0.08, -0.03, 0.03, 0.08]) {
    b.rod('head', 'cloth', '#5a3a2a', [x, 1.79, 0.345], [x, 1.75, 0.34], 0.01, 0.01, { radial: 6 });
  }
  // forehead plate with a star & team gem
  b.extrude('head', 'metal', brassHi, { shape: starShape(5, 0.09, 0.04), depth: 0.035, p: [0, 2.2, 0.25], r: [0.35, 0, 0] });
  b.octa('head', 'teamGlow', '#ffffff', { p: [0, 2.2, 0.29], s: [0.04, 0.065, 0.028] });
  // antenna with spring & glowing bulb
  b.rod('head', 'metal', brass, [0, 2.32, -0.02], [0, 2.58, -0.06], 0.022, 0.016, { radial: 8, grad: brassDk });
  for (let i = 0; i < 3; i++) {
    b.torus('head', 'metal', brassHi, { p: [0, 2.38 + i * 0.06, -0.03 - i * 0.01], r: [Math.PI / 2, 0, 0], R: 0.045, tube: 0.014, radial: 16, tubular: 6 });
  }
  b.sphere('head', 'glow', '#ffffff', { p: [0, 2.64, -0.07], s: [0.065, 0.065, 0.065], ws: 16, hs: 10 });
  b.torus('head', 'metal', brassHi, { p: [0, 2.6, -0.065], r: [Math.PI / 2, 0, 0], R: 0.05, tube: 0.018, radial: 18, tubular: 6 });
  // little propeller on the side of the helmet
  b.rod('head', 'metal', brass, [0.28, 2.26, -0.1], [0.44, 2.3, -0.12], 0.02, 0.02, { radial: 8 });
  for (const s of SIDE_SIGNS) {
    b.leaf('head', 'cloth', teamHi, { p: [0.46, 2.3 + s * 0.09, -0.12], r: [0.2, 0, s * 0.4], width: 0.07, height: 0.22, depth: 0.025, grad: team });
  }
  b.sphere('head', 'metal', brassHi, { p: [0.45, 2.3, -0.12], s: 0.035, ws: 10, hs: 6, grad: brass });

  /* --------------------- orbiting gears & bolts -------------------- */
  const orbitDefs: { node: string; p: [number, number, number]; s: number; gear: boolean }[] = [
    { node: 'orbitA', p: [0.78, 1.24, 0.16], s: 1, gear: true },
    { node: 'orbitB', p: [-0.76, 1.62, -0.2], s: 0.8, gear: false },
  ];
  for (const o of orbitDefs) {
    if (o.gear) {
      b.extrude(o.node, 'metal', brassHi, { shape: gearShape(10, 0.14 * o.s, 0.1 * o.s, 0.04 * o.s), depth: 0.04, p: o.p, r: [0.3, 0.4, 0] });
      b.octa(o.node, 'glow', '#ffffff', { p: [o.p[0], o.p[1], o.p[2] + 0.04], s: [0.04, 0.06, 0.03] });
    } else {
      b.octa(o.node, 'glow', '#ffffff', { p: o.p, s: [0.07, 0.11, 0.07] });
      b.torus(o.node, 'metal', brass, { p: o.p, r: [0.5, 0.3, 0], R: 0.13, tube: 0.02, radial: 18, tubular: 6 });
    }
    b.torus(o.node, 'glow', '#ffffff', { p: o.p, r: [1.2, 0.2, 0.4], R: 0.2 * o.s, tube: 0.012, arc: Math.PI * 1.3, radial: 18, tubular: 6 });
    b.octa(o.node, 'teamGlow', '#ffffff', { p: [o.p[0] + 0.16 * o.s, o.p[1] - 0.12 * o.s, o.p[2] + 0.08], s: [0.03, 0.05, 0.03] });
  }
}
