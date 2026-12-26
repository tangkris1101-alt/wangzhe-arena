/**
 * 廉颇 · 正义爆轰 — 老当益壮的边关守将。
 * 视觉：巨型重甲 + 熔岩裂纹、白须白眉老将、兽首肩甲与毛皮披肩、熔岩战锤、
 * 队色战旗与破旧披风、环绕的熔岩碎岩。身高约 3.1（全队最高大）。
 */
import type { HeroAssembler } from '../heroParts';
import { starShape } from '../heroParts';
import { addHeroFace, C, SIDE_SIGNS } from './common';

export function buildLianpo(b: HeroAssembler): void {
  const P = b.pal;
  const team = P.teamMain;
  const teamHi = P.teamLight;
  const teamDk = P.teamDark;
  const gold = C.gold;
  const goldHi = C.goldHi;
  const bronze = '#b4763c';
  const bronzeHi = '#e0a35f';
  const bronzeDk = '#5e3c1c';
  const iron = '#565b69';
  const ironHi = '#8a92a4';
  const ironDk = '#2a2e39';
  const fur = '#e6d8bd';
  const furDk = '#a68a64';
  const clothDk = '#3a2420';
  const hair = '#f2eee6';
  const hairDk = '#b9b2a6';

  /* --------------------------- rig joints --------------------------- */
  b.node('body', 'root', [0, 1.36, 0]);
  b.node('spine', 'body', [0, 1.6, 0]);
  b.node('chest', 'spine', [0, 1.84, 0]);
  b.node('neck', 'chest', [0, 2.42, 0]);
  b.node('head', 'neck', [0, 2.54, 0]);
  b.node('upperArmL', 'chest', [0.58, 2.34, 0.02]);
  b.node('forearmL', 'upperArmL', [0.76, 1.88, 0.08]);
  b.node('handL', 'forearmL', [0.86, 1.44, 0.14]);
  b.node('upperArmR', 'chest', [-0.58, 2.34, 0.02]);
  b.node('forearmR', 'upperArmR', [-0.76, 1.88, 0.08]);
  b.node('handR', 'forearmR', [-0.86, 1.44, 0.14]);
  b.node('weapon', 'handR', [-0.92, 1.42, 0.2]);
  b.node('thighL', 'body', [0.28, 1.34, 0]);
  b.node('shinL', 'thighL', [0.3, 0.74, 0.02]);
  b.node('footL', 'shinL', [0.31, 0.18, 0.03]);
  b.node('thighR', 'body', [-0.28, 1.34, 0]);
  b.node('shinR', 'thighR', [-0.3, 0.74, 0.02]);
  b.node('footR', 'shinR', [-0.31, 0.18, 0.03]);
  b.node('cape1', 'chest', [0, 2.36, -0.32]);
  b.node('cape2', 'cape1', [0, 1.5, -0.5]);
  b.node('banner', 'chest', [0.42, 2.4, -0.36]);
  b.node('skirtF', 'body', [0, 1.44, 0.3]);
  b.node('skirtB', 'body', [0, 1.44, -0.3]);
  b.node('skirtL', 'body', [0.42, 1.44, 0]);
  b.node('skirtR', 'body', [-0.42, 1.44, 0]);
  b.node('orbitA', 'root', [0, 1.6, 0]);
  b.node('orbitB', 'root', [0, 1.6, 0]);
  b.node('orbitC', 'root', [0, 1.6, 0]);

  /* ------------------------------ legs ------------------------------ */
  for (const s of SIDE_SIGNS) {
    const thigh = s === 1 ? 'thighL' : 'thighR';
    const shin = s === 1 ? 'shinL' : 'shinR';
    const foot = s === 1 ? 'footL' : 'footR';
    // padded trousers
    b.rod(thigh, 'cloth', clothDk, [s * 0.3, 0.8, 0.02], [s * 0.28, 1.32, 0.0], 0.2, 0.26, { radial: 14, grad: '#1e1210' });
    b.rod(shin, 'cloth', clothDk, [s * 0.305, 0.24, 0.02], [s * 0.3, 0.76, 0.02], 0.15, 0.2, { radial: 12, grad: '#1e1210' });
    // heavy cuisse plates
    b.sphere(thigh, 'metal', iron, { p: [s * 0.29, 1.12, 0.1], s: [0.24, 0.3, 0.24], ws: 18, hs: 12, grad: ironDk });
    b.sphere(thigh, 'metal', ironHi, { p: [s * 0.4, 1.1, 0.0], s: [0.16, 0.28, 0.24], r: [0, 0, -s * 0.1], ws: 16, hs: 10, grad: iron });
    b.torus(thigh, 'metal', bronze, { p: [s * 0.29, 1.04, 0.02], r: [Math.PI / 2, 0, s * 0.06], R: 0.26, tube: 0.04, radial: 22, grad: bronzeDk });
    b.leaf(thigh, 'metal', bronzeHi, { p: [s * 0.47, 1.22, 0.08], r: [0.05, 0, -s * 0.75], width: 0.14, height: 0.32, depth: 0.05, grad: bronze });
    // lava crack on the thigh plate
    b.rod(thigh, 'glow', '#ffffff', [s * 0.3, 1.24, 0.31], [s * 0.34, 1.1, 0.33], 0.022, 0.012, { radial: 6 });
    b.rod(thigh, 'glow', '#ffffff', [s * 0.34, 1.1, 0.33], [s * 0.27, 0.98, 0.3], 0.014, 0.008, { radial: 6 });
    // greaves
    b.rod(shin, 'metal', iron, [s * 0.305, 0.24, 0.05], [s * 0.3, 0.7, 0.06], 0.17, 0.22, { radial: 16, grad: ironDk, cap: 'both' });
    b.rod(shin, 'metal', bronze, [s * 0.305, 0.26, 0.2], [s * 0.3, 0.68, 0.23], 0.03, 0.045, { radial: 8, grad: bronzeDk });
    b.sphere(shin, 'metal', ironHi, { p: [s * 0.3, 0.76, 0.09], s: [0.21, 0.19, 0.22], ws: 18, hs: 10, grad: iron });
    b.torus(shin, 'metal', bronze, { p: [s * 0.3, 0.75, 0.15], r: [1.05, 0, 0], R: 0.16, tube: 0.036, radial: 20 });
    b.cone(shin, 'metal', bronzeHi, [s * 0.34, 0.88, 0.12], [s * 0.46, 1.06, 0.06], 0.07, { radial: 8, grad: bronze });
    b.torus(shin, 'metal', bronze, { p: [s * 0.305, 0.3, 0.04], r: [Math.PI / 2, 0, 0], R: 0.18, tube: 0.034, radial: 20 });
    b.rod(shin, 'glow', '#ffffff', [s * 0.31, 0.62, 0.255], [s * 0.34, 0.48, 0.26], 0.02, 0.01, { radial: 6 });
    // massive boots
    b.box(foot, 'cloth', '#1c1210', { p: [s * 0.31, 0.05, 0.1], s: [0.34, 0.09, 0.58], grad: '#0c0807' });
    b.sphere(foot, 'metal', iron, { p: [s * 0.31, 0.17, 0.0], s: [0.2, 0.19, 0.23], ws: 16, hs: 10, grad: ironDk });
    b.sphere(foot, 'metal', ironHi, { p: [s * 0.31, 0.14, 0.3], s: [0.2, 0.14, 0.3], ws: 18, hs: 10, grad: iron });
    b.torus(foot, 'metal', bronze, { p: [s * 0.31, 0.14, 0.15], r: [Math.PI / 2, 0, 0], R: 0.195, tube: 0.036, s: [1, 1.65, 1], radial: 20 });
    b.leaf(foot, 'metal', bronzeHi, { p: [s * 0.31, 0.21, 0.55], r: [1.05, 0, 0], width: 0.15, height: 0.26, depth: 0.04, grad: bronze });
    b.octa(foot, 'glow', '#ffffff', { p: [s * 0.31, 0.2, 0.6], s: [0.035, 0.055, 0.03] });
  }

  /* --------------------------- hips & tassets ----------------------- */
  b.sphere('body', 'cloth', clothDk, { p: [0, 1.38, 0.0], s: [0.48, 0.34, 0.36], ws: 20, hs: 12, grad: '#1e1210' });
  b.torus('body', 'metal', bronze, { p: [0, 1.54, 0.01], r: [Math.PI / 2, 0, 0], R: 0.5, tube: 0.075, radial: 28, tubular: 10, grad: bronzeDk });
  b.torus('body', 'metal', gold, { p: [0, 1.58, 0.01], r: [Math.PI / 2, 0, 0], R: 0.51, tube: 0.028, radial: 28, tubular: 6 });
  // demon-face belt buckle
  b.sphere('body', 'metal', bronzeHi, { p: [0, 1.54, 0.48], s: [0.2, 0.17, 0.08], ws: 18, hs: 10, grad: bronze });
  b.extrude('body', 'metal', goldHi, { shape: starShape(8, 0.23, 0.1), depth: 0.055, p: [0, 1.54, 0.52] });
  b.octa('body', 'teamGlow', '#ffffff', { p: [0, 1.54, 0.59], s: [0.08, 0.12, 0.05] });
  for (const s of SIDE_SIGNS) {
    b.cone('body', 'metal', bronzeHi, [s * 0.15, 1.68, 0.5], [s * 0.24, 1.82, 0.44], 0.045, { radial: 8, grad: bronze });
    b.sphere('body', 'glow', '#ffffff', { p: [s * 0.1, 1.56, 0.58], s: [0.03, 0.022, 0.02], ws: 8, hs: 6 });
  }
  for (const s of SIDE_SIGNS) {
    // layered hip plates
    b.sphere('body', 'metal', iron, { p: [s * 0.52, 1.32, 0.06], s: [0.14, 0.3, 0.32], r: [0, 0, -s * 0.12], ws: 16, hs: 10, grad: ironDk });
    b.sphere('body', 'metal', ironHi, { p: [s * 0.58, 1.08, 0.07], s: [0.11, 0.25, 0.28], r: [0, 0, -s * 0.22], ws: 16, hs: 10, grad: iron });
    b.sphere('body', 'cloth', teamDk, { p: [s * 0.46, 1.28, -0.18], s: [0.15, 0.28, 0.24], ws: 12, hs: 8, grad: '#1e1210' });
    b.rod('body', 'metal', bronze, [s * 0.5, 0.9, 0.32], [s * 0.52, 0.94, 0.0], 0.036, 0.04, { radial: 8 });
    for (let k = 0; k < 3; k++) {
      b.sphere('body', 'metal', bronzeHi, { p: [s * (0.58 + k * 0.004), 1.36 - k * 0.14, 0.27], s: 0.042, ws: 8, hs: 6, grad: bronze });
    }
    b.rod('body', 'glow', '#ffffff', [s * 0.56, 1.2, 0.3], [s * 0.6, 1.04, 0.3], 0.02, 0.01, { radial: 6 });
  }
  // front tabard (team colour, pointed, gold trim)
  b.cape('skirtF', 'cloth', team, {
    p: [0, 1.46, 0.36],
    r: [-0.08, 0, 0],
    width: 0.56,
    height: 0.9,
    seg: 10,
    wave: 0.04,
    flare: 0.1,
    point: 0.2,
    folds: 3,
    foldDepth: 0.035,
    grad: teamDk,
    trim: gold,
    trimSize: 0.11,
  });
  b.extrude('skirtF', 'metal', goldHi, { shape: starShape(8, 0.16, 0.07), depth: 0.04, p: [0, 1.12, 0.47], r: [0.07, 0, 0] });
  b.octa('skirtF', 'teamGlow', '#ffffff', { p: [0, 1.12, 0.51], s: [0.055, 0.085, 0.03] });
  b.cape('skirtB', 'cloth', team, {
    p: [0, 1.46, -0.34],
    r: [0.1, 0, 0],
    width: 0.68,
    height: 1.0,
    seg: 10,
    wave: 0.05,
    flare: 0.16,
    point: 0.24,
    folds: 3,
    foldDepth: 0.05,
    grad: teamDk,
    trim: gold,
    trimSize: 0.1,
  });
  b.cape('skirtL', 'cloth', team, {
    p: [0.44, 1.44, 0.0],
    r: [0, 1.0, -0.14],
    width: 0.36,
    height: 0.7,
    seg: 6,
    wave: 0.04,
    flare: 0.14,
    point: 0.14,
    folds: 2,
    foldDepth: 0.035,
    grad: teamDk,
    trim: gold,
    trimSize: 0.1,
  });
  b.cape('skirtR', 'cloth', team, {
    p: [-0.44, 1.44, 0.0],
    r: [0, -1.0, 0.14],
    width: 0.36,
    height: 0.7,
    seg: 6,
    wave: 0.04,
    flare: 0.14,
    point: 0.14,
    folds: 2,
    foldDepth: 0.035,
    grad: teamDk,
    trim: gold,
    trimSize: 0.1,
  });

  /* ------------------------------ torso ----------------------------- */
  b.sphere('spine', 'cloth', clothDk, { p: [0, 1.66, 0.02], s: [0.42, 0.32, 0.32], ws: 18, hs: 10, grad: '#1e1210' });
  // heavy segmented belly plates
  for (let i = 0; i < 3; i++) {
    b.sphere('spine', 'metal', iron, { p: [0, 1.58 + i * 0.12, 0.29 + i * 0.01], s: [0.36 - i * 0.02, 0.09, 0.16], ws: 18, hs: 8, grad: ironDk });
    b.rod('spine', 'metal', bronze, [-0.22, 1.53 + i * 0.12, 0.42 + i * 0.01], [0.22, 1.53 + i * 0.12, 0.42 + i * 0.01], 0.02, 0.02, { radial: 8 });
    b.rod('spine', 'glow', '#ffffff', [-0.1, 1.6 + i * 0.12, 0.44 + i * 0.01], [0.08, 1.6 + i * 0.12, 0.44 + i * 0.01], 0.012, 0.008, { radial: 6 });
  }
  for (const s of SIDE_SIGNS) {
    b.sphere('spine', 'metal', iron, { p: [s * 0.38, 1.68, 0.06], s: [0.14, 0.26, 0.28], ws: 14, hs: 10, grad: ironDk });
  }
  // massive cuirass
  b.sphere('chest', 'metal', iron, { p: [0, 2.02, 0.06], s: [0.58, 0.44, 0.42], ws: 24, hs: 16, grad: ironDk });
  b.sphere('chest', 'metal', ironHi, { p: [0.22, 2.12, 0.3], s: [0.25, 0.2, 0.16], ws: 18, hs: 10, grad: iron });
  b.sphere('chest', 'metal', ironHi, { p: [-0.22, 2.12, 0.3], s: [0.25, 0.2, 0.16], ws: 18, hs: 10, grad: iron });
  // bronze trim & glowing lava fissures across the chest
  b.rod('chest', 'metal', bronze, [0, 1.84, 0.44], [0, 2.3, 0.38], 0.03, 0.05, { radial: 10, grad: bronzeDk });
  for (const s of SIDE_SIGNS) {
    b.rod('chest', 'metal', bronze, [s * 0.05, 2.36, 0.34], [s * 0.44, 2.28, 0.22], 0.036, 0.044, { radial: 8 });
    b.rod('chest', 'metal', bronze, [s * 0.48, 2.02, 0.3], [s * 0.54, 1.82, 0.18], 0.028, 0.036, { radial: 8 });
    b.rod('chest', 'glow', '#ffffff', [s * 0.12, 2.24, 0.42], [s * 0.3, 2.12, 0.4], 0.026, 0.012, { radial: 6 });
    b.rod('chest', 'glow', '#ffffff', [s * 0.3, 2.12, 0.4], [s * 0.38, 1.94, 0.36], 0.016, 0.008, { radial: 6 });
    b.sphere('chest', 'metal', bronzeHi, { p: [s * 0.42, 2.3, 0.24], s: 0.055, ws: 10, hs: 6, grad: bronze });
  }
  // chest emblem: molten war-sun
  b.extrude('chest', 'metal', bronzeHi, { shape: starShape(8, 0.23, 0.1), depth: 0.055, p: [0, 2.06, 0.44] });
  b.octa('chest', 'glow', '#ffffff', { p: [0, 2.06, 0.5], s: [0.085, 0.125, 0.05] });
  b.torus('chest', 'glow', '#ffffff', { p: [0, 2.06, 0.485], R: 0.17, tube: 0.016, radial: 24, tubular: 6 });
  // gorget & collar
  b.cyl('chest', 'metal', iron, { p: [0, 2.42, 0.01], rBot: 0.32, rTop: 0.24, h: 0.2, radial: 20, grad: ironDk });
  b.torus('chest', 'metal', bronze, { p: [0, 2.52, 0.01], r: [Math.PI / 2, 0, 0], R: 0.25, tube: 0.04, radial: 24 });
  // backplate
  b.sphere('chest', 'metal', iron, { p: [0, 2.02, -0.16], s: [0.5, 0.42, 0.26], ws: 20, hs: 12, grad: ironDk });
  b.rod('chest', 'metal', bronze, [0, 1.8, -0.38], [0, 2.32, -0.34], 0.045, 0.06, { radial: 8 });
  // fur mantle around the shoulders
  for (let i = -3; i <= 3; i++) {
    b.sphere('chest', 'cloth', fur, {
      p: [i * 0.17, 2.5 - Math.abs(i) * 0.035, -0.2 - Math.abs(i) * 0.025],
      s: [0.19, 0.14, 0.18],
      ws: 14,
      hs: 8,
      grad: furDk,
    });
  }
  for (const s of SIDE_SIGNS) {
    b.sphere('chest', 'cloth', fur, { p: [s * 0.42, 2.44, -0.06], s: [0.2, 0.14, 0.2], ws: 14, hs: 8, grad: furDk });
    b.sphere('chest', 'cloth', fur, { p: [s * 0.56, 2.36, 0.04], s: [0.17, 0.13, 0.18], ws: 14, hs: 8, grad: furDk });
  }

  /* ----------------------------- pauldrons -------------------------- */
  for (const s of SIDE_SIGNS) {
    const big = s === 1 ? 1.12 : 1.0;
    b.sphere('chest', 'cloth', clothDk, { p: [s * 0.58, 2.3, 0.0], s: [0.3, 0.24, 0.32], ws: 14, hs: 10 });
    // layered iron plates
    b.sphere('chest', 'metal', ironHi, { p: [s * 0.72, 2.4, 0.02], s: [0.36 * big, 0.28 * big, 0.38 * big], r: [0, 0, -s * 0.26], ws: 22, hs: 14, grad: iron });
    b.sphere('chest', 'metal', iron, { p: [s * 0.84, 2.22, 0.02], s: [0.28 * big, 0.19 * big, 0.34 * big], r: [0, 0, -s * 0.42], ws: 18, hs: 10, grad: ironDk });
    b.sphere('chest', 'metal', ironDk, { p: [s * 0.78, 2.24, 0.25], s: [0.22, 0.17, 0.18], r: [0, 0, -s * 0.3], ws: 14, hs: 10, grad: '#1a1d24' });
    b.torus('chest', 'metal', bronze, { p: [s * 0.72, 2.32, 0.02], r: [1.22, 0, -s * 0.28], R: 0.34 * big, tube: 0.045, radial: 24, tubular: 8, grad: bronzeDk });
    b.rod('chest', 'metal', bronze, [s * 0.56, 2.5, 0.28], [s * 0.94, 2.3, 0.24], 0.04, 0.046, { radial: 8 });
    // spikes & crest
    b.cone('chest', 'metal', bronzeHi, [s * 0.82, 2.56, -0.02], [s * 1.02, 2.92, -0.1], 0.075, { radial: 10, grad: bronze });
    b.cone('chest', 'metal', bronzeHi, [s * 0.94, 2.44, 0.0], [s * 1.2, 2.66, -0.04], 0.06, { radial: 10, grad: bronze });
    b.leaf('chest', 'metal', bronze, { p: [s * 0.76, 2.68, 0.02], r: [0.1, 0, -s * 0.5], width: 0.2, height: 0.4, depth: 0.06, grad: bronzeDk });
    b.octa('chest', 'glow', '#ffffff', { p: [s * 0.78, 2.34, 0.3], s: [0.065, 0.095, 0.04] });
    b.torus('chest', 'glow', '#ffffff', { p: [s * 0.78, 2.34, 0.29], R: 0.11, tube: 0.014, radial: 20, tubular: 6 });
    // tattered team ribbons under the pauldrons
    b.ribbon('chest', 'cloth', team, {
      points: [
        [s * 0.8, 2.2, -0.2],
        [s * 0.92, 1.96, -0.44],
        [s * 0.96, 1.62, -0.58],
        [s * 0.86, 1.26, -0.58],
      ],
      width: 0.16,
      widthEnd: 0.05,
      grad: teamHi,
    });
  }

  /* ------------------------ cape & war banner ----------------------- */
  b.cape('cape1', 'cloth', team, {
    p: [0, 2.36, -0.34],
    r: [0.16, 0, 0],
    width: 1.24,
    height: 0.86,
    seg: 12,
    wave: 0.12,
    flare: 0.14,
    point: 0.12,
    folds: 4,
    foldDepth: 0.07,
    grad: teamDk,
  });
  b.cape('cape2', 'cloth', team, {
    p: [0, 1.54, -0.5],
    r: [0.2, 0, 0],
    width: 1.34,
    height: 0.9,
    seg: 12,
    wave: 0.15,
    flare: 0.12,
    point: 0.26,
    folds: 4,
    foldDepth: 0.09,
    grad: teamDk,
    trim: gold,
    trimSize: 0.08,
  });
  // banner pole & flag
  b.rod('banner', 'cloth', '#3a2a1e', [0.42, 1.58, -0.36], [0.42, 3.42, -0.44], 0.045, 0.038, { radial: 10, grad: '#1e140e' });
  b.sphere('banner', 'metal', goldHi, { p: [0.42, 3.46, -0.44], s: [0.08, 0.1, 0.08], ws: 12, hs: 8, grad: gold });
  b.cone('banner', 'metal', goldHi, [0.42, 3.52, -0.44], [0.42, 3.74, -0.46], 0.055, { radial: 8, grad: gold });
  b.rod('banner', 'metal', bronze, [0.42, 3.28, -0.43], [1.06, 3.24, -0.5], 0.035, 0.03, { radial: 8 });
  b.cape('banner', 'cloth', team, {
    p: [0.46, 3.26, -0.45],
    r: [0.06, -0.42, 0.08],
    width: 0.62,
    height: 0.92,
    seg: 10,
    wave: 0.1,
    flare: 0.08,
    point: 0.24,
    folds: 3,
    foldDepth: 0.05,
    grad: teamDk,
    trim: gold,
    trimSize: 0.1,
  });
  b.extrude('banner', 'metal', goldHi, { shape: starShape(8, 0.15, 0.065), depth: 0.035, p: [0.66, 2.92, -0.56], r: [0.06, -0.42, 0.08] });
  b.octa('banner', 'teamGlow', '#ffffff', { p: [0.67, 2.92, -0.59], s: [0.05, 0.08, 0.03], r: [0.06, -0.42, 0.08] });
  b.torus('banner', 'metal', bronze, { p: [0.42, 2.56, -0.38], r: [Math.PI / 2, 0, 0], R: 0.07, tube: 0.024, radial: 16 });
  b.torus('banner', 'metal', bronze, { p: [0.42, 2.0, -0.36], r: [Math.PI / 2, 0, 0], R: 0.07, tube: 0.024, radial: 16 });

  /* ------------------------------- arms ----------------------------- */
  for (const s of SIDE_SIGNS) {
    const upper = s === 1 ? 'upperArmL' : 'upperArmR';
    const fore = s === 1 ? 'forearmL' : 'forearmR';
    const hand = s === 1 ? 'handL' : 'handR';
    b.rod(upper, 'cloth', clothDk, [s * 0.58, 2.32, 0.02], [s * 0.76, 1.9, 0.08], 0.2, 0.17, { radial: 14, grad: '#1e1210' });
    b.sphere(upper, 'metal', iron, { p: [s * 0.68, 2.12, 0.04], s: [0.2, 0.24, 0.22], ws: 16, hs: 10, grad: ironDk });
    b.torus(upper, 'metal', bronze, { p: [s * 0.72, 1.98, 0.06], r: [Math.PI / 2 - 0.2, 0, s * 0.36], R: 0.185, tube: 0.036, radial: 20 });
    b.sphere(upper, 'metal', ironHi, { p: [s * 0.76, 1.88, 0.08], s: [0.17, 0.17, 0.19], ws: 14, hs: 8, grad: iron });
    // vambrace
    b.rod(fore, 'cloth', clothDk, [s * 0.76, 1.86, 0.08], [s * 0.86, 1.46, 0.14], 0.16, 0.14, { radial: 12, grad: '#1e1210' });
    b.rod(fore, 'metal', iron, [s * 0.765, 1.85, 0.08], [s * 0.86, 1.48, 0.14], 0.2, 0.17, { radial: 16, grad: ironDk, cap: 'both' });
    b.sphere(fore, 'metal', ironHi, { p: [s * 0.86, 1.66, 0.1], s: [0.13, 0.24, 0.2], r: [0, 0, s * 0.16], ws: 16, hs: 10, grad: iron });
    b.rod(fore, 'metal', bronze, [s * 0.8, 1.8, 0.24], [s * 0.9, 1.5, 0.27], 0.032, 0.036, { radial: 8 });
    b.torus(fore, 'metal', bronze, { p: [s * 0.86, 1.5, 0.14], r: [Math.PI / 2 - 0.15, 0, s * 0.24], R: 0.17, tube: 0.036, radial: 20 });
    b.rod(fore, 'glow', '#ffffff', [s * 0.9, 1.72, 0.22], [s * 0.94, 1.58, 0.24], 0.022, 0.01, { radial: 6 });
    b.cone(fore, 'metal', bronzeHi, [s * 0.94, 1.84, 0.08], [s * 1.1, 2.04, 0.04], 0.065, { radial: 8, grad: bronze });
    // huge gauntlet
    b.sphere(hand, 'metal', iron, { p: [s * 0.88, 1.38, 0.16], s: [0.19, 0.21, 0.2], ws: 16, hs: 10, grad: ironDk });
    b.sphere(hand, 'metal', ironHi, { p: [s * 0.9, 1.4, 0.28], s: [0.15, 0.16, 0.11], ws: 14, hs: 8, grad: iron });
    for (let k = 0; k < 3; k++) {
      b.sphere(hand, 'metal', iron, { p: [s * (0.8 + k * 0.075), 1.27, 0.28], s: [0.06, 0.1, 0.085], ws: 10, hs: 6, grad: ironDk });
      b.cone(hand, 'metal', bronzeHi, [s * (0.8 + k * 0.075), 1.3, 0.33], [s * (0.8 + k * 0.075), 1.24, 0.44], 0.035, { radial: 6, grad: bronze });
    }
    b.torus(hand, 'metal', bronze, { p: [s * 0.88, 1.5, 0.15], r: [Math.PI / 2 - 0.2, 0, s * 0.25], R: 0.17, tube: 0.036, radial: 20 });
    b.octa(hand, 'glow', '#ffffff', { p: [s * 0.98, 1.42, 0.3], s: [0.04, 0.06, 0.03] });
  }

  /* --------------------------- lava warhammer ----------------------- */
  // shaft
  b.rod('weapon', 'cloth', '#3a2a1e', [-0.95, 0.08, 0.26], [-0.95, 2.72, 0.26], 0.055, 0.06, { radial: 12, grad: '#1e140e' });
  for (const y of [0.2, 0.7, 1.15, 1.6, 2.05, 2.5]) {
    b.torus('weapon', 'metal', bronze, { p: [-0.95, y, 0.26], r: [Math.PI / 2, 0, 0], R: 0.068, tube: 0.026, radial: 16, tubular: 6 });
  }
  b.cone('weapon', 'metal', ironHi, [-0.95, 0.1, 0.26], [-0.95, 0.02, 0.26], 0.075, { radial: 8, grad: iron });
  b.sphere('weapon', 'metal', bronze, { p: [-0.95, 0.12, 0.26], s: [0.085, 0.07, 0.085], ws: 12, hs: 8, grad: bronzeDk });
  for (let i = 0; i < 4; i++) {
    b.octa('weapon', 'glow', '#ffffff', { p: [-0.95, 0.9 + i * 0.42, 0.32], s: [0.028, 0.06, 0.02] });
  }
  // hammer head: heavy iron block with bronze bands, embedded lava rocks & molten core
  b.box('weapon', 'metal', iron, { p: [-0.95, 2.86, 0.26], s: [0.74, 0.58, 0.64], grad: ironDk });
  b.box('weapon', 'metal', ironHi, { p: [-0.95, 2.86, 0.26], s: [0.8, 0.12, 0.7], grad: iron });
  b.box('weapon', 'metal', bronze, { p: [-0.95, 3.16, 0.26], s: [0.82, 0.075, 0.72], grad: bronzeDk });
  b.box('weapon', 'metal', bronze, { p: [-0.95, 2.56, 0.26], s: [0.82, 0.075, 0.72], grad: bronzeDk });
  for (const s of SIDE_SIGNS) {
    b.box('weapon', 'metal', bronze, { p: [-0.95 + s * 0.39, 2.86, 0.26], s: [0.085, 0.64, 0.72], grad: bronzeDk });
    // rock chunks wedged into the striking faces
    b.rock('weapon', 'metal', iron, { p: [-0.95 + s * 0.44, 2.86, 0.26], s: [0.16, 0.25, 0.28], seed: 3 + s, detail: 1, grad: ironDk });
    b.cone('weapon', 'metal', bronzeHi, [-0.95 + s * 0.46, 2.86, 0.26], [-0.95 + s * 0.7, 2.86, 0.26], 0.085, { radial: 8, grad: bronze });
    b.rock('weapon', 'metal', iron, { p: [-0.95 + s * 0.28, 3.2, 0.26], s: [0.17, 0.13, 0.22], seed: 7 + s, detail: 1, grad: ironDk });
    b.rock('weapon', 'metal', iron, { p: [-0.95 + s * 0.28, 2.52, 0.26], s: [0.17, 0.13, 0.22], seed: 11 + s, detail: 1, grad: ironDk });
  }
  b.rock('weapon', 'metal', iron, { p: [-0.95, 3.26, 0.26], s: [0.26, 0.14, 0.26], seed: 5, detail: 1, grad: ironDk });
  b.rock('weapon', 'metal', iron, { p: [-0.95, 2.46, 0.26], s: [0.24, 0.13, 0.24], seed: 9, detail: 1, grad: ironDk });
  // molten cracks & glowing core on the hammer faces
  b.octa('weapon', 'glow', '#ffffff', { p: [-0.95, 2.86, 0.6], s: [0.17, 0.22, 0.055] });
  b.octa('weapon', 'glow', '#ffffff', { p: [-0.95, 2.86, -0.08], s: [0.17, 0.22, 0.055] });
  b.torus('weapon', 'glow', '#ffffff', { p: [-0.95, 2.86, 0.6], R: 0.25, tube: 0.022, radial: 24, tubular: 6 });
  for (const s of SIDE_SIGNS) {
    b.rod('weapon', 'glow', '#ffffff', [-0.95 + s * 0.16, 3.04, 0.58], [-0.95 + s * 0.3, 2.92, 0.6], 0.028, 0.012, { radial: 6 });
    b.rod('weapon', 'glow', '#ffffff', [-0.95 + s * 0.3, 2.92, 0.6], [-0.95 + s * 0.24, 2.74, 0.6], 0.016, 0.008, { radial: 6 });
    b.rod('weapon', 'glow', '#ffffff', [-0.95 + s * 0.16, 2.68, 0.58], [-0.95 + s * 0.28, 2.8, 0.6], 0.024, 0.01, { radial: 6 });
    // glowing seams on the side faces
    b.rod('weapon', 'glow', '#ffffff', [-0.95 + s * 0.56, 3.0, 0.44], [-0.95 + s * 0.58, 2.86, 0.5], 0.02, 0.01, { radial: 6 });
    b.rod('weapon', 'glow', '#ffffff', [-0.95 + s * 0.58, 2.86, 0.5], [-0.95 + s * 0.56, 2.72, 0.42], 0.012, 0.008, { radial: 6 });
  }
  // grip wrap & pommel tassel
  b.rod('weapon', 'cloth', '#6a2a22', [-0.95, 1.26, 0.26], [-0.95, 1.58, 0.26], 0.075, 0.075, { radial: 12, grad: '#3a1410' });
  b.ribbon('weapon', 'cloth', team, {
    points: [
      [-0.95, 1.24, 0.26],
      [-1.02, 1.06, 0.22],
      [-1.1, 0.86, 0.14],
      [-1.06, 0.66, 0.06],
    ],
    width: 0.1,
    widthEnd: 0.035,
    grad: teamHi,
  });

  /* ------------------------------- head ----------------------------- */
  b.cyl('neck', 'skin', C.skinTan, { p: [0, 2.5, 0.01], rBot: 0.19, rTop: 0.16, h: 0.2, radial: 16, grad: C.skinShadow });
  b.sphere('head', 'skin', C.skinTan, { p: [0, 2.76, 0.05], s: [0.245, 0.265, 0.245], ws: 24, hs: 16, grad: C.skinWarm });
  b.sphere('head', 'skin', C.skinTan, { p: [0, 2.65, 0.1], s: [0.2, 0.16, 0.2], ws: 20, hs: 12, grad: C.skinWarm });
  addHeroFace(b, 'head', {
    head: [0, 2.76, 0.05],
    radius: 0.245,
    skin: C.skinTan,
    shadow: C.skinShadow,
    eyeSurface: 'cloth',
    eyeColor: '#8a5a2a',
    pupil: '#1e120a',
    eyeScale: 0.86,
    browColor: hair,
    browSurface: 'hair',
    lashColor: '#3a2a1e',
    lip: '#8a4a40',
    style: 'old',
  });
  // scar across the right brow
  b.rod('head', 'skin', '#c47a6a', [-0.14, 2.86, 0.255], [-0.2, 2.72, 0.25], 0.012, 0.008, { radial: 6 });
  // white hair, topknot & bronze war crown
  b.sphere('head', 'hair', hair, { p: [0, 2.86, 0.0], s: [0.255, 0.19, 0.26], ws: 22, hs: 14, grad: hairDk });
  b.sphere('head', 'hair', hairDk, { p: [0, 2.76, -0.1], s: [0.24, 0.24, 0.17], ws: 20, hs: 12, grad: '#8a8378' });
  for (const s of SIDE_SIGNS) {
    b.sphere('head', 'hair', hair, { p: [s * 0.225, 2.74, 0.07], s: [0.05, 0.13, 0.08], ws: 12, hs: 8, grad: hairDk });
    b.ribbon('head', 'hair', hair, {
      points: [
        [s * 0.23, 2.7, 0.08],
        [s * 0.26, 2.5, 0.12],
        [s * 0.24, 2.3, 0.14],
        [s * 0.2, 2.12, 0.12],
      ],
      width: 0.085,
      widthEnd: 0.03,
      grad: hairDk,
    });
  }
  // topknot
  b.sphere('head', 'hair', hair, { p: [0, 3.04, -0.04], s: [0.12, 0.12, 0.12], ws: 16, hs: 10, grad: hairDk });
  b.torus('head', 'metal', bronze, { p: [0, 2.98, -0.04], r: [Math.PI / 2, 0, 0], R: 0.115, tube: 0.03, radial: 20, tubular: 8 });
  b.rod('head', 'metal', goldHi, [-0.24, 3.04, -0.04], [0.26, 3.08, -0.06], 0.02, 0.026, { radial: 8, grad: gold });
  b.octa('head', 'teamGlow', '#ffffff', { p: [0.28, 3.08, -0.06], s: [0.035, 0.06, 0.03] });
  // bronze war crown band
  b.torus('head', 'metal', bronze, { p: [0, 2.9, 0.03], r: [1.3, 0, 0], R: 0.26, tube: 0.036, radial: 28, tubular: 8, grad: bronzeDk });
  b.extrude('head', 'metal', bronzeHi, { shape: starShape(6, 0.13, 0.055), depth: 0.05, p: [0, 3.0, 0.18], r: [0.15, 0, 0] });
  b.octa('head', 'teamGlow', '#ffffff', { p: [0, 3.0, 0.23], s: [0.05, 0.08, 0.035] });
  for (const s of SIDE_SIGNS) {
    b.cone('head', 'metal', bronzeHi, [s * 0.14, 2.96, 0.06], [s * 0.3, 3.16, -0.06], 0.05, { radial: 8, grad: bronze });
    b.octa('head', 'glow', '#ffffff', { p: [s * 0.305, 3.17, -0.065], s: [0.024, 0.042, 0.024] });
  }
  // bushy white moustache & long beard
  for (const s of SIDE_SIGNS) {
    b.ribbon('head', 'hair', hair, {
      points: [
        [s * 0.02, 2.66, 0.27],
        [s * 0.1, 2.64, 0.28],
        [s * 0.18, 2.58, 0.25],
        [s * 0.22, 2.48, 0.2],
      ],
      width: 0.075,
      widthEnd: 0.025,
      grad: hairDk,
    });
    b.sphere('head', 'hair', hair, { p: [s * 0.19, 2.6, 0.2], s: [0.075, 0.055, 0.06], ws: 12, hs: 8, grad: hairDk });
  }
  b.sphere('head', 'hair', hair, { p: [0, 2.56, 0.22], s: [0.13, 0.1, 0.1], ws: 16, hs: 10, grad: hairDk });
  b.cone('head', 'hair', hair, [0, 2.54, 0.24], [0, 2.08, 0.3], 0.14, { radial: 12, grad: hairDk });
  b.cone('head', 'hair', hair, [0.07, 2.5, 0.22], [0.12, 2.14, 0.26], 0.075, { radial: 10, grad: hairDk });
  b.cone('head', 'hair', hair, [-0.07, 2.5, 0.22], [-0.12, 2.14, 0.26], 0.075, { radial: 10, grad: hairDk });
  b.sphere('head', 'hair', hair, { p: [0, 2.12, 0.3], s: [0.075, 0.11, 0.06], ws: 12, hs: 8, grad: hairDk });
  // gold beard ring
  b.torus('head', 'metal', gold, { p: [0, 2.3, 0.27], r: [1.35, 0, 0], R: 0.1, tube: 0.022, radial: 18, tubular: 6 });

  /* ---------------------- orbiting lava rocks ----------------------- */
  const rocks: { node: string; p: [number, number, number]; s: number; seed: number }[] = [
    { node: 'orbitA', p: [0.98, 1.5, 0.2], s: 0.16, seed: 21 },
    { node: 'orbitB', p: [-0.94, 2.02, -0.24], s: 0.13, seed: 22 },
    { node: 'orbitC', p: [0.2, 2.34, -0.94], s: 0.14, seed: 23 },
  ];
  for (const r of rocks) {
    b.rock(r.node, 'metal', ironHi, { p: r.p, s: [r.s, r.s * 0.9, r.s], seed: r.seed, detail: 1, grad: ironDk });
    b.octa(r.node, 'glow', '#ffffff', { p: [r.p[0], r.p[1], r.p[2] + r.s * 0.7], s: [r.s * 0.45, r.s * 0.55, r.s * 0.25] });
    b.torus(r.node, 'glow', '#ffffff', { p: r.p, r: [0.5, 0.3, 0], R: r.s * 1.5, tube: 0.014, radial: 18, tubular: 6 });
    b.octa(r.node, 'teamGlow', '#ffffff', { p: [r.p[0] + r.s * 1.4, r.p[1] - r.s, r.p[2] + r.s * 0.6], s: [0.03, 0.05, 0.03] });
  }
}
