/**
 * 孙悟空 · 齐天大圣 — 从花果山一路打到峡谷的齐天大圣。
 * 视觉：金甲红袍、虎皮战裙、凤翅紫金冠（两根长雉翎）、金箍、猴脸雷公嘴、
 * 如意金箍棒（红金两段 + 发光箍环）、卷尾、脚下筋斗云、队色披风。身高约 2.82。
 */
import type { HeroAssembler, Vec3 } from '../heroParts';
import { starShape } from '../heroParts';
import { SIDE_SIGNS } from './common';

/** Furry chain (tail / tufts): overlapping ellipsoids along a curve. */
function furChain(b: HeroAssembler, node: string, pts: Vec3[], radii: number[], colors: [string, string][]): void {
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const prev = pts[Math.max(0, i - 1)];
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const dz = next[2] - prev[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const r = radii[i];
    const [top, bottom] = colors[Math.min(colors.length - 1, i)];
    b.sphere(node, 'hair', top, {
      p,
      r: [-Math.asin(Math.max(-1, Math.min(1, dy / len))), Math.atan2(dx, dz), 0],
      s: [r * 1.05, r * 1.4, r * 1.05],
      ws: 16,
      hs: 10,
      grad: bottom,
    });
  }
}

export function buildWukong(b: HeroAssembler): void {
  const P = b.pal;
  const team = P.teamMain;
  const teamHi = P.teamLight;
  const teamDk = P.teamDark;
  const gold = '#e8b23c';
  const goldHi = '#ffe7a0';
  const goldLo = '#8f5e1d';
  const red = '#c93a3a';
  const redDk = '#7e1f24';
  const tiger = '#e8923a';
  const tigerDk = '#a85a1c';
  const stripe = '#3a2418';
  const fur = '#8a5a2e';
  const furHi = '#b47a3e';
  const furDk = '#4e2f16';
  const peach = '#f2c69c';
  const peachDk = '#d69a6f';
  const iron = '#4b4f5c';

  /* --------------------------- rig joints --------------------------- */
  b.node('body', 'root', [0, 1.3, 0]);
  b.node('spine', 'body', [0, 1.52, 0]);
  b.node('chest', 'spine', [0, 1.74, 0]);
  b.node('neck', 'chest', [0, 2.28, 0]);
  b.node('head', 'neck', [0, 2.4, 0]);
  b.node('upperArmL', 'chest', [0.48, 2.2, 0.02]);
  b.node('forearmL', 'upperArmL', [0.62, 1.8, 0.06]);
  b.node('handL', 'forearmL', [0.7, 1.4, 0.1]);
  b.node('upperArmR', 'chest', [-0.48, 2.2, 0.02]);
  b.node('forearmR', 'upperArmR', [-0.62, 1.8, 0.06]);
  b.node('handR', 'forearmR', [-0.7, 1.4, 0.1]);
  b.node('weapon', 'handR', [-0.74, 1.38, 0.16]);
  b.node('thighL', 'body', [0.23, 1.28, 0]);
  b.node('shinL', 'thighL', [0.25, 0.72, 0.02]);
  b.node('footL', 'shinL', [0.26, 0.16, 0.03]);
  b.node('thighR', 'body', [-0.23, 1.28, 0]);
  b.node('shinR', 'thighR', [-0.25, 0.72, 0.02]);
  b.node('footR', 'shinR', [-0.26, 0.16, 0.03]);
  b.node('cape1', 'chest', [0, 2.24, -0.26]);
  b.node('cape2', 'cape1', [0, 1.5, -0.4]);
  b.node('skirtF', 'body', [0, 1.36, 0.24]);
  b.node('skirtB', 'body', [0, 1.36, -0.24]);
  b.node('skirtL', 'body', [0.32, 1.36, 0]);
  b.node('skirtR', 'body', [-0.32, 1.36, 0]);
  b.node('tail1', 'body', [0, 1.28, -0.24]);
  b.node('tail2', 'tail1', [0.12, 1.56, -0.64]);
  b.node('tail3', 'tail2', [0.08, 1.98, -0.68]);
  b.node('plumeL', 'head', [0.1, 2.94, 0.02]);
  b.node('plumeR', 'head', [-0.1, 2.94, 0.02]);
  b.node('cloud', 'root', [0, 0.05, 0]);
  b.node('orbitA', 'root', [0, 1.5, 0]);
  b.node('orbitB', 'root', [0, 1.5, 0]);
  b.node('orbitC', 'root', [0, 1.5, 0]);

  /* ------------------------------ legs ------------------------------ */
  for (const s of SIDE_SIGNS) {
    const thigh = s === 1 ? 'thighL' : 'thighR';
    const shin = s === 1 ? 'shinL' : 'shinR';
    const foot = s === 1 ? 'footL' : 'footR';
    // fur legs
    b.rod(thigh, 'hair', fur, [s * 0.24, 0.78, 0.02], [s * 0.23, 1.28, 0.0], 0.17, 0.22, { radial: 14, grad: furDk });
    b.rod(shin, 'hair', fur, [s * 0.255, 0.24, 0.02], [s * 0.25, 0.74, 0.02], 0.13, 0.17, { radial: 12, grad: furDk });
    // gold thigh guards
    b.sphere(thigh, 'metal', gold, { p: [s * 0.24, 1.08, 0.09], s: [0.19, 0.25, 0.19], ws: 18, hs: 12, grad: goldLo });
    b.sphere(thigh, 'metal', goldHi, { p: [s * 0.34, 1.06, 0.0], s: [0.12, 0.23, 0.19], r: [0, 0, -s * 0.1], ws: 16, hs: 10, grad: gold });
    b.torus(thigh, 'metal', red, { p: [s * 0.24, 0.98, 0.02], r: [Math.PI / 2, 0, s * 0.06], R: 0.21, tube: 0.032, radial: 20, grad: redDk });
    b.leaf(thigh, 'metal', goldHi, { p: [s * 0.4, 1.18, 0.08], r: [0.05, 0, -s * 0.75], width: 0.12, height: 0.28, depth: 0.045, grad: gold });
    b.octa(thigh, 'teamGlow', '#ffffff', { p: [s * 0.34, 1.08, 0.17], s: [0.032, 0.052, 0.022] });
    // gold greaves with cloud knee
    b.rod(shin, 'metal', gold, [s * 0.255, 0.24, 0.045], [s * 0.25, 0.68, 0.05], 0.145, 0.185, { radial: 16, grad: goldLo, cap: 'both' });
    b.rod(shin, 'metal', red, [s * 0.255, 0.26, 0.18], [s * 0.25, 0.64, 0.2], 0.026, 0.034, { radial: 8, grad: redDk });
    b.sphere(shin, 'metal', goldHi, { p: [s * 0.25, 0.74, 0.085], s: [0.175, 0.165, 0.19], ws: 18, hs: 10, grad: gold });
    b.torus(shin, 'metal', red, { p: [s * 0.25, 0.73, 0.13], r: [1.05, 0, 0], R: 0.135, tube: 0.03, radial: 18, grad: redDk });
    b.leaf(shin, 'metal', goldHi, { p: [s * 0.33, 0.86, 0.06], r: [0.06, 0, s * 0.55], width: 0.13, height: 0.3, depth: 0.045, grad: gold });
    b.torus(shin, 'metal', gold, { p: [s * 0.255, 0.3, 0.035], r: [Math.PI / 2, 0, 0], R: 0.15, tube: 0.03, radial: 18 });
    // tiger-striped boots
    b.box(foot, 'cloth', stripe, { p: [s * 0.26, 0.045, 0.09], s: [0.26, 0.07, 0.5], grad: '#1e120c' });
    b.sphere(foot, 'hair', fur, { p: [s * 0.26, 0.15, 0.0], s: [0.16, 0.16, 0.19], ws: 16, hs: 10, grad: furDk });
    b.sphere(foot, 'metal', gold, { p: [s * 0.26, 0.12, 0.27], s: [0.16, 0.12, 0.26], ws: 18, hs: 10, grad: goldLo });
    b.torus(foot, 'metal', red, { p: [s * 0.26, 0.12, 0.13], r: [Math.PI / 2, 0, 0], R: 0.155, tube: 0.03, s: [1, 1.62, 1], radial: 18, grad: redDk });
    b.leaf(foot, 'metal', goldHi, { p: [s * 0.26, 0.18, 0.48], r: [1.05, 0, 0], width: 0.12, height: 0.22, depth: 0.035, grad: gold });
    b.octa(foot, 'glow', '#ffffff', { p: [s * 0.26, 0.17, 0.53], s: [0.03, 0.05, 0.025] });
  }

  /* ------------------------- tiger-skin skirt ----------------------- */
  b.lathe('body', 'cloth', tiger, {
    profile: [
      [0.46, 0.62],
      [0.42, 0.82],
      [0.36, 1.06],
      [0.3, 1.26],
      [0.27, 1.38],
    ],
    seg: 24,
    grad: tigerDk,
  });
  // dark tiger stripes around the skirt
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.2;
    const rr = 0.4;
    b.rod('body', 'cloth', stripe, [Math.cos(a) * rr, 0.86, Math.sin(a) * rr], [Math.cos(a + 0.16) * rr * 0.92, 1.08, Math.sin(a + 0.16) * rr * 0.92], 0.03, 0.018, { radial: 6, grad: '#1e120c' });
  }
  b.torus('body', 'metal', gold, { p: [0, 0.64, 0], r: [Math.PI / 2, 0, 0], R: 0.46, tube: 0.026, radial: 28 });
  // front / back / side panels with pointed hems
  b.cape('skirtF', 'cloth', tiger, {
    p: [0, 1.42, 0.3],
    r: [-0.08, 0, 0],
    width: 0.42,
    height: 0.82,
    seg: 8,
    wave: 0.04,
    flare: 0.12,
    point: 0.2,
    folds: 2,
    foldDepth: 0.035,
    grad: tigerDk,
    trim: stripe,
    trimSize: 0.12,
  });
  for (let i = 0; i < 3; i++) {
    b.rod('skirtF', 'cloth', stripe, [-0.13 + i * 0.02, 1.14 - i * 0.16, 0.37], [0.1 - i * 0.02, 1.08 - i * 0.16, 0.38], 0.028, 0.016, { radial: 6, grad: '#1e120c' });
  }
  b.extrude('skirtF', 'metal', goldHi, { shape: starShape(8, 0.12, 0.052), depth: 0.035, p: [0, 0.92, 0.42], r: [0.07, 0, 0] });
  b.octa('skirtF', 'teamGlow', '#ffffff', { p: [0, 0.92, 0.455], s: [0.045, 0.07, 0.028] });
  b.cape('skirtB', 'cloth', tiger, {
    p: [0, 1.42, -0.28],
    r: [0.1, 0, 0],
    width: 0.56,
    height: 0.9,
    seg: 8,
    wave: 0.05,
    flare: 0.16,
    point: 0.24,
    folds: 3,
    foldDepth: 0.045,
    grad: tigerDk,
    trim: stripe,
    trimSize: 0.1,
  });
  b.cape('skirtL', 'cloth', tiger, {
    p: [0.34, 1.4, 0.0],
    r: [0, 1.0, -0.14],
    width: 0.36,
    height: 0.72,
    seg: 6,
    wave: 0.04,
    flare: 0.16,
    point: 0.16,
    folds: 2,
    foldDepth: 0.035,
    grad: tigerDk,
    trim: stripe,
    trimSize: 0.1,
  });
  b.cape('skirtR', 'cloth', tiger, {
    p: [-0.34, 1.4, 0.0],
    r: [0, -1.0, 0.14],
    width: 0.36,
    height: 0.72,
    seg: 6,
    wave: 0.04,
    flare: 0.16,
    point: 0.16,
    folds: 2,
    foldDepth: 0.035,
    grad: tigerDk,
    trim: stripe,
    trimSize: 0.1,
  });
  // red sash + gold belt
  b.torus('body', 'cloth', red, { p: [0, 1.46, 0.01], r: [Math.PI / 2, 0, 0], R: 0.4, tube: 0.065, radial: 26, tubular: 8, grad: redDk });
  b.torus('body', 'metal', gold, { p: [0, 1.5, 0.01], r: [Math.PI / 2, 0, 0], R: 0.41, tube: 0.03, radial: 26, tubular: 6 });
  b.sphere('body', 'metal', goldHi, { p: [0, 1.48, 0.4], s: [0.15, 0.13, 0.06], ws: 16, hs: 8, grad: gold });
  b.extrude('body', 'metal', gold, { shape: starShape(8, 0.19, 0.085), depth: 0.05, p: [0, 1.48, 0.43] });
  b.octa('body', 'teamGlow', '#ffffff', { p: [0, 1.48, 0.49], s: [0.07, 0.105, 0.04] });
  // team sash tails at the hip
  b.ribbon('body', 'cloth', team, {
    points: [
      [0.34, 1.44, 0.16],
      [0.46, 1.22, 0.2],
      [0.52, 0.96, 0.16],
      [0.46, 0.72, 0.08],
    ],
    width: 0.15,
    widthEnd: 0.05,
    grad: teamHi,
  });
  b.ribbon('body', 'cloth', team, {
    points: [
      [-0.34, 1.44, 0.16],
      [-0.46, 1.22, 0.2],
      [-0.52, 0.96, 0.16],
      [-0.46, 0.72, 0.08],
    ],
    width: 0.15,
    widthEnd: 0.05,
    grad: teamHi,
  });

  /* ------------------------------ torso ----------------------------- */
  b.sphere('spine', 'cloth', red, { p: [0, 1.64, 0.02], s: [0.34, 0.27, 0.25], ws: 18, hs: 10, grad: redDk });
  // golden scale cuirass
  b.sphere('chest', 'metal', gold, { p: [0, 1.98, 0.05], s: [0.46, 0.37, 0.34], ws: 24, hs: 16, grad: goldLo });
  b.sphere('chest', 'metal', goldHi, { p: [0.18, 2.08, 0.27], s: [0.2, 0.16, 0.13], ws: 18, hs: 10, grad: gold });
  b.sphere('chest', 'metal', goldHi, { p: [-0.18, 2.08, 0.27], s: [0.2, 0.16, 0.13], ws: 18, hs: 10, grad: gold });
  // scale rows (small overlapping golden scales)
  for (let row = 0; row < 3; row++) {
    const y = 1.82 + row * 0.13;
    const n = 5 - row;
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 0.14;
      b.sphere('chest', 'metal', row % 2 === 0 ? goldHi : gold, { p: [x, y, 0.34 - Math.abs(x) * 0.25], s: [0.075, 0.06, 0.045], ws: 10, hs: 6, grad: goldLo });
    }
  }
  // heart-protecting mirror (护心镜) with team gem
  b.torus('chest', 'metal', goldHi, { p: [0, 2.02, 0.39], R: 0.16, tube: 0.036, radial: 24, tubular: 8 });
  b.sphere('chest', 'metal', goldHi, { p: [0, 2.02, 0.37], s: [0.15, 0.15, 0.05], ws: 18, hs: 10, grad: gold });
  b.octa('chest', 'teamGlow', '#ffffff', { p: [0, 2.02, 0.43], s: [0.075, 0.11, 0.04] });
  b.torus('chest', 'glow', '#ffffff', { p: [0, 2.02, 0.42], R: 0.11, tube: 0.014, radial: 22, tubular: 6 });
  // red collar & gold gorget
  b.cyl('chest', 'metal', gold, { p: [0, 2.32, 0.01], rBot: 0.25, rTop: 0.18, h: 0.16, radial: 20, grad: goldLo });
  b.torus('chest', 'metal', goldHi, { p: [0, 2.4, 0.01], r: [Math.PI / 2, 0, 0], R: 0.19, tube: 0.032, radial: 24 });
  b.torus('chest', 'cloth', red, { p: [0, 2.26, 0.02], r: [1.3, 0, 0], R: 0.27, tube: 0.06, radial: 24, tubular: 8, grad: redDk });
  // backplate
  b.sphere('chest', 'metal', gold, { p: [0, 2.0, -0.14], s: [0.4, 0.34, 0.22], ws: 20, hs: 12, grad: goldLo });
  b.rod('chest', 'metal', goldHi, [0, 1.78, -0.32], [0, 2.28, -0.29], 0.035, 0.05, { radial: 8 });
  for (let i = 0; i < 3; i++) {
    b.sphere('chest', 'metal', goldHi, { p: [0, 1.88 + i * 0.14, -0.34 - i * 0.01], s: [0.075, 0.035, 0.05], ws: 10, hs: 6 });
  }

  /* ----------------------------- pauldrons -------------------------- */
  for (const s of SIDE_SIGNS) {
    b.sphere('chest', 'cloth', red, { p: [s * 0.48, 2.24, 0.0], s: [0.25, 0.21, 0.27], ws: 14, hs: 10 });
    b.sphere('chest', 'metal', goldHi, { p: [s * 0.6, 2.34, 0.02], s: [0.31, 0.25, 0.33], r: [0, 0, -s * 0.26], ws: 22, hs: 14, grad: gold });
    b.sphere('chest', 'metal', gold, { p: [s * 0.7, 2.18, 0.02], s: [0.24, 0.17, 0.29], r: [0, 0, -s * 0.4], ws: 18, hs: 10, grad: goldLo });
    b.sphere('chest', 'metal', goldLo, { p: [s * 0.65, 2.2, 0.21], s: [0.19, 0.15, 0.16], r: [0, 0, -s * 0.3], ws: 14, hs: 10, grad: '#6a4414' });
    b.torus('chest', 'metal', red, { p: [s * 0.61, 2.27, 0.02], r: [1.22, 0, -s * 0.28], R: 0.29, tube: 0.036, radial: 24, tubular: 8, grad: redDk });
    b.rod('chest', 'metal', goldHi, [s * 0.46, 2.42, 0.25], [s * 0.8, 2.24, 0.21], 0.032, 0.036, { radial: 8 });
    // cloud-shaped crest blades
    b.leaf('chest', 'metal', goldHi, { p: [s * 0.68, 2.58, -0.02], r: [0.1, 0, -s * 0.45], width: 0.19, height: 0.38, depth: 0.055, grad: gold });
    b.leaf('chest', 'metal', gold, { p: [s * 0.8, 2.5, 0.0], r: [0.1, 0, -s * 0.88], width: 0.13, height: 0.26, depth: 0.045, grad: goldLo });
    b.octa('chest', 'teamGlow', '#ffffff', { p: [s * 0.68, 2.3, 0.26], s: [0.06, 0.09, 0.035] });
    b.torus('chest', 'glow', '#ffffff', { p: [s * 0.68, 2.3, 0.25], R: 0.1, tube: 0.014, radial: 20, tubular: 6 });
    // team ribbon under the pauldron
    b.ribbon('chest', 'cloth', team, {
      points: [
        [s * 0.68, 2.22, -0.2],
        [s * 0.8, 1.98, -0.44],
        [s * 0.84, 1.64, -0.56],
        [s * 0.74, 1.3, -0.56],
      ],
      width: 0.15,
      widthEnd: 0.045,
      grad: teamHi,
    });
  }

  /* --------------------------- cape & tail -------------------------- */
  b.cape('cape1', 'cloth', team, {
    p: [0, 2.24, -0.27],
    r: [0.16, 0, 0],
    width: 0.96,
    height: 0.76,
    seg: 10,
    wave: 0.1,
    flare: 0.14,
    point: 0.12,
    folds: 3,
    foldDepth: 0.055,
    grad: teamDk,
    trim: gold,
    trimSize: 0.08,
  });
  b.cape('cape2', 'cloth', team, {
    p: [0, 1.52, -0.42],
    r: [0.2, 0, 0],
    width: 1.1,
    height: 0.86,
    seg: 10,
    wave: 0.13,
    flare: 0.16,
    point: 0.26,
    folds: 3,
    foldDepth: 0.065,
    grad: teamDk,
    trim: gold,
    trimSize: 0.08,
  });
  // golden cloud crest on the cape
  b.torus('cape1', 'metal', goldHi, { p: [0, 1.94, -0.43], R: 0.13, tube: 0.03, arc: Math.PI * 1.5, r: [0.16, Math.PI, 0.5], radial: 20, tubular: 6 });
  b.torus('cape1', 'metal', gold, { p: [0.09, 1.86, -0.45], R: 0.08, tube: 0.024, arc: Math.PI * 1.4, r: [0.16, Math.PI, 2.4], radial: 18, tubular: 6 });
  b.octa('cape1', 'teamGlow', '#ffffff', { p: [0, 1.94, -0.46], s: [0.05, 0.08, 0.028], r: [0.16, 0, 0] });

  // curling monkey tail (three chained segments)
  furChain(b, 'tail1', [[0, 1.3, -0.26], [0.04, 1.32, -0.48], [0.1, 1.5, -0.64]], [0.1, 0.095, 0.085], [[furHi, fur], [fur, furDk], [fur, furDk]]);
  furChain(b, 'tail2', [[0.1, 1.5, -0.64], [0.14, 1.76, -0.74], [0.1, 2.02, -0.7]], [0.085, 0.075, 0.065], [[fur, furDk], [furHi, fur], [fur, furDk]]);
  furChain(b, 'tail3', [[0.1, 2.02, -0.7], [0.02, 2.22, -0.58], [-0.06, 2.32, -0.44]], [0.065, 0.055, 0.04], [[fur, furDk], [gold, fur], [goldHi, gold]]);
  b.octa('tail3', 'glow', '#ffffff', { p: [-0.08, 2.36, -0.4], s: [0.04, 0.065, 0.04] });

  /* ------------------------------- arms ----------------------------- */
  for (const s of SIDE_SIGNS) {
    const upper = s === 1 ? 'upperArmL' : 'upperArmR';
    const fore = s === 1 ? 'forearmL' : 'forearmR';
    const hand = s === 1 ? 'handL' : 'handR';
    // furry upper arm + gold arm ring
    b.rod(upper, 'hair', fur, [s * 0.48, 2.18, 0.02], [s * 0.62, 1.82, 0.06], 0.16, 0.135, { radial: 14, grad: furDk, cap: 'both' });
    b.torus(upper, 'metal', gold, { p: [s * 0.55, 2.02, 0.04], r: [Math.PI / 2 - 0.2, 0, s * 0.36], R: 0.15, tube: 0.03, radial: 20 });
    b.sphere(upper, 'metal', gold, { p: [s * 0.62, 1.82, 0.06], s: [0.15, 0.15, 0.17], ws: 14, hs: 8, grad: goldLo });
    // golden bracers with red wraps
    b.rod(fore, 'hair', fur, [s * 0.62, 1.8, 0.06], [s * 0.7, 1.42, 0.1], 0.13, 0.11, { radial: 12, grad: furDk });
    b.rod(fore, 'metal', gold, [s * 0.625, 1.79, 0.06], [s * 0.7, 1.44, 0.1], 0.16, 0.13, { radial: 16, grad: goldLo, cap: 'both' });
    b.sphere(fore, 'metal', goldHi, { p: [s * 0.7, 1.62, 0.075], s: [0.1, 0.2, 0.16], r: [0, 0, s * 0.16], ws: 14, hs: 10, grad: gold });
    b.rod(fore, 'metal', goldHi, [s * 0.65, 1.74, 0.19], [s * 0.73, 1.46, 0.2], 0.026, 0.03, { radial: 8 });
    b.torus(fore, 'metal', red, { p: [s * 0.7, 1.46, 0.1], r: [Math.PI / 2 - 0.15, 0, s * 0.24], R: 0.13, tube: 0.03, radial: 18, grad: redDk });
    b.torus(fore, 'metal', red, { p: [s * 0.66, 1.72, 0.07], r: [Math.PI / 2 - 0.2, 0, s * 0.3], R: 0.15, tube: 0.026, radial: 18, grad: redDk });
    b.octa(fore, 'teamGlow', '#ffffff', { p: [s * 0.75, 1.62, 0.14], s: [0.032, 0.052, 0.025] });
    b.leaf(fore, 'metal', goldHi, { p: [s * 0.78, 1.8, 0.05], r: [0.2, 0, -s * 0.9], width: 0.1, height: 0.26, depth: 0.04, grad: gold });
    // monkey paw: fur back + peach fingers
    b.sphere(hand, 'hair', fur, { p: [s * 0.71, 1.36, 0.12], s: [0.115, 0.14, 0.125], ws: 14, hs: 10, grad: furDk });
    b.sphere(hand, 'skin', peach, { p: [s * 0.72, 1.34, 0.21], s: [0.09, 0.1, 0.075], ws: 14, hs: 8, grad: peachDk });
    for (let k = 0; k < 3; k++) {
      b.sphere(hand, 'skin', peach, { p: [s * (0.66 + k * 0.05), 1.26, 0.23], s: [0.04, 0.075, 0.06], ws: 10, hs: 6, grad: peachDk });
    }
    b.torus(hand, 'metal', gold, { p: [s * 0.7, 1.44, 0.11], r: [Math.PI / 2 - 0.2, 0, s * 0.25], R: 0.1, tube: 0.026, radial: 16 });
  }

  /* ------------------------- Ruyi Jingu Bang ------------------------ */
  // red shaft with gold bands & glowing end hoops
  b.rod('weapon', 'cloth', red, [-0.78, 0.26, 0.24], [-0.78, 2.9, 0.24], 0.045, 0.045, { radial: 12, grad: redDk });
  for (const y of [0.34, 0.8, 1.24, 1.7, 2.16, 2.62, 2.84]) {
    b.torus('weapon', 'metal', gold, { p: [-0.78, y, 0.24], r: [Math.PI / 2, 0, 0], R: 0.056, tube: 0.022, radial: 16, tubular: 6 });
  }
  // gold end caps (the iconic thick golden hoops)
  for (const [y0, y1] of [
    [0.06, 0.44],
    [2.74, 3.12],
  ] as [number, number][]) {
    b.cyl('weapon', 'metal', goldHi, { p: [-0.78, (y0 + y1) / 2, 0.24], rBot: 0.085, rTop: 0.085, h: y1 - y0, radial: 16, grad: gold });
    b.torus('weapon', 'metal', gold, { p: [-0.78, y0 + 0.03, 0.24], r: [Math.PI / 2, 0, 0], R: 0.088, tube: 0.026, radial: 20, tubular: 8 });
    b.torus('weapon', 'metal', gold, { p: [-0.78, y1 - 0.03, 0.24], r: [Math.PI / 2, 0, 0], R: 0.088, tube: 0.026, radial: 20, tubular: 8 });
    b.torus('weapon', 'glow', '#ffffff', { p: [-0.78, (y0 + y1) / 2, 0.24], r: [Math.PI / 2, 0, 0], R: 0.09, tube: 0.016, radial: 22, tubular: 6 });
    b.octa('weapon', 'teamGlow', '#ffffff', { p: [-0.78, (y0 + y1) / 2, 0.33], s: [0.04, 0.065, 0.03] });
  }
  // glowing runes along the shaft
  for (let i = 0; i < 4; i++) {
    b.octa('weapon', 'glow', '#ffffff', { p: [-0.78, 0.98 + i * 0.42, 0.29], s: [0.026, 0.06, 0.02] });
  }
  // red tassel under the top cap
  b.ribbon('weapon', 'cloth', red, {
    points: [
      [-0.78, 2.74, 0.24],
      [-0.84, 2.56, 0.2],
      [-0.92, 2.36, 0.12],
      [-0.9, 2.16, 0.04],
    ],
    width: 0.11,
    widthEnd: 0.035,
    grad: redDk,
  });
  b.ribbon('weapon', 'cloth', team, {
    points: [
      [-0.72, 2.74, 0.24],
      [-0.66, 2.56, 0.22],
      [-0.6, 2.38, 0.16],
      [-0.62, 2.2, 0.1],
    ],
    width: 0.09,
    widthEnd: 0.03,
    grad: teamHi,
  });

  /* ------------------------------- head ----------------------------- */
  b.cyl('neck', 'hair', fur, { p: [0, 2.34, 0.01], rBot: 0.15, rTop: 0.13, h: 0.18, radial: 16, grad: furDk });
  // furry skull
  b.sphere('head', 'hair', fur, { p: [0, 2.62, 0.02], s: [0.25, 0.26, 0.245], ws: 24, hs: 16, grad: furDk });
  // peach face mask (heart-shaped monkey face)
  b.sphere('head', 'skin', peach, { p: [0, 2.64, 0.15], s: [0.185, 0.2, 0.14], ws: 22, hs: 14, grad: peachDk });
  b.sphere('head', 'skin', peach, { p: [0, 2.52, 0.22], s: [0.13, 0.105, 0.11], ws: 18, hs: 12, grad: peachDk });
  // brow ridge, eyes & fierce brows
  for (const s of SIDE_SIGNS) {
    // eye socket shadow
    b.sphere('head', 'skin', '#c98a5e', { p: [s * 0.085, 2.675, 0.262], s: [0.068, 0.046, 0.035], ws: 14, hs: 8 });
    // glowing golden eye (narrow, fierce)
    b.sphere('head', 'glow', '#ffffff', { p: [s * 0.085, 2.675, 0.285], s: [0.036, 0.024, 0.02], ws: 14, hs: 8 });
    // pupil slit
    b.sphere('head', 'cloth', '#3a1c0c', { p: [s * 0.085, 2.675, 0.303], s: [0.011, 0.021, 0.011], ws: 10, hs: 6 });
    // catchlight
    b.sphere('head', 'cloth', '#ffffff', { p: [s * 0.073, 2.685, 0.312], s: 0.009, ws: 8, hs: 6 });
    // dark upper lid
    b.rod('head', 'cloth', '#3a1c0c', [s * 0.035, 2.7, 0.298], [s * 0.15, 2.705, 0.272], 0.012, 0.008, { radial: 6 });
    // fierce golden brow, angled down toward the nose
    b.rod('head', 'hair', goldHi, [s * 0.02, 2.725, 0.3], [s * 0.16, 2.765, 0.255], 0.022, 0.034, { radial: 8, grad: gold });
    b.rod('head', 'hair', gold, [s * 0.16, 2.765, 0.255], [s * 0.23, 2.82, 0.2], 0.03, 0.012, { radial: 8, grad: goldLo });
    // cheek fur tufts
    b.leaf('head', 'hair', furHi, { p: [s * 0.24, 2.58, 0.1], r: [0.1, 0, -s * 1.2], width: 0.11, height: 0.24, depth: 0.045, grad: fur });
    // round monkey ears
    b.sphere('head', 'hair', fur, { p: [s * 0.255, 2.66, 0.0], s: [0.075, 0.095, 0.06], ws: 14, hs: 10, grad: furDk });
    b.sphere('head', 'skin', peach, { p: [s * 0.27, 2.66, 0.035], s: [0.045, 0.06, 0.035], ws: 12, hs: 8, grad: peachDk });
  }
  // nose & cheeky grin
  b.sphere('head', 'skin', '#b8744e', { p: [0, 2.6, 0.315], s: [0.045, 0.03, 0.03], ws: 12, hs: 8 });
  b.sphere('head', 'skin', '#a85a44', { p: [0, 2.535, 0.315], s: [0.08, 0.024, 0.03], ws: 14, hs: 8 });
  b.sphere('head', 'cloth', '#f6ead8', { p: [0, 2.545, 0.335], s: [0.05, 0.011, 0.018], ws: 12, hs: 6 });
  for (const s of SIDE_SIGNS) {
    b.cone('head', 'cloth', '#fff8ec', [s * 0.045, 2.548, 0.33], [s * 0.05, 2.505, 0.34], 0.016, { radial: 6 });
  }
  // golden headband (Jingu) with curled ends
  b.torus('head', 'metal', goldHi, { p: [0, 2.82, 0.03], r: [1.3, 0, 0], R: 0.25, tube: 0.032, radial: 28, tubular: 8, grad: gold });
  for (const s of SIDE_SIGNS) {
    b.torus('head', 'metal', goldHi, { p: [s * 0.055, 2.9, 0.22], R: 0.055, tube: 0.022, arc: Math.PI * 1.6, r: [0.2, 0, s * 0.7], radial: 18, tubular: 6 });
  }
  b.octa('head', 'teamGlow', '#ffffff', { p: [0, 2.86, 0.26], s: [0.045, 0.07, 0.03] });
  // golden crown base + phoenix-wing crest
  b.torus('head', 'metal', gold, { p: [0, 2.94, 0.0], r: [1.35, 0, 0], R: 0.17, tube: 0.03, radial: 24, tubular: 8, grad: goldLo });
  b.extrude('head', 'metal', goldHi, { shape: starShape(6, 0.12, 0.05), depth: 0.045, p: [0, 3.04, 0.1], r: [0.15, 0, 0] });
  b.octa('head', 'teamGlow', '#ffffff', { p: [0, 3.04, 0.15], s: [0.045, 0.075, 0.03] });
  for (const s of SIDE_SIGNS) {
    b.leaf('head', 'metal', goldHi, { p: [s * 0.13, 3.04, 0.02], r: [0.1, 0, -s * 0.6], width: 0.1, height: 0.26, depth: 0.04, grad: gold });
    b.sphere('head', 'hair', furHi, { p: [s * 0.16, 2.86, 0.06], s: [0.07, 0.1, 0.08], ws: 12, hs: 8, grad: fur });
  }
  // top fur tuft
  b.sphere('head', 'hair', furHi, { p: [0, 2.9, -0.04], s: [0.13, 0.1, 0.13], ws: 16, hs: 10, grad: fur });

  // two long pheasant plumes (phoenix-wing crown) — long curved ribbons
  b.ribbon('plumeL', 'cloth', '#ffb347', {
    points: [
      [0.1, 2.96, 0.02],
      [0.26, 3.3, -0.16],
      [0.4, 3.48, -0.52],
      [0.4, 3.36, -0.94],
      [0.26, 3.02, -1.2],
      [0.1, 2.62, -1.26],
    ],
    width: 0.14,
    widthEnd: 0.035,
    grad: '#e8542e',
  });
  b.ribbon('plumeR', 'cloth', '#ffb347', {
    points: [
      [-0.1, 2.96, 0.02],
      [-0.26, 3.3, -0.16],
      [-0.4, 3.48, -0.52],
      [-0.4, 3.36, -0.94],
      [-0.26, 3.02, -1.2],
      [-0.1, 2.62, -1.26],
    ],
    width: 0.14,
    widthEnd: 0.035,
    grad: '#e8542e',
  });
  for (const s of SIDE_SIGNS) {
    const node = s === 1 ? 'plumeL' : 'plumeR';
    b.sphere(node, 'metal', goldHi, { p: [s * 0.1, 2.96, 0.02], s: [0.055, 0.055, 0.055], ws: 10, hs: 8, grad: gold });
    b.octa(node, 'glow', '#ffffff', { p: [s * 0.1, 2.64, -1.26], s: [0.035, 0.06, 0.035] });
    b.octa(node, 'teamGlow', '#ffffff', { p: [s * 0.4, 3.5, -0.54], s: [0.03, 0.05, 0.03] });
  }

  /* ----------------------- cloud & orbiting motes ------------------- */
  for (const [x, z, sc] of [
    [0, 0.06, 1.0],
    [0.32, 0.02, 0.82],
    [-0.32, 0.02, 0.82],
    [0.18, -0.24, 0.72],
    [-0.18, -0.24, 0.72],
    [0.5, -0.1, 0.58],
    [-0.5, -0.1, 0.58],
  ] as [number, number, number][]) {
    b.sphere('cloud', 'cloth', '#fff8ec', { p: [x, 0.1, z], s: [0.23 * sc, 0.09 * sc, 0.19 * sc], ws: 16, hs: 10, grad: '#ffd9a0' });
  }
  b.torus('cloud', 'glow', '#ffffff', { p: [0, 0.05, 0], r: [Math.PI / 2, 0, 0], R: 0.44, tube: 0.016, radial: 28, tubular: 6 });
  const motes: { node: string; p: [number, number, number]; s: number }[] = [
    { node: 'orbitA', p: [0.86, 1.3, 0.18], s: 1 },
    { node: 'orbitB', p: [-0.82, 1.86, -0.2], s: 0.85 },
    { node: 'orbitC', p: [0.14, 2.2, -0.86], s: 0.9 },
  ];
  for (const o of motes) {
    b.sphere(o.node, 'cloth', '#fff3dc', { p: o.p, s: [0.1 * o.s, 0.07 * o.s, 0.08 * o.s], ws: 12, hs: 8, grad: '#ffcf8a' });
    b.sphere(o.node, 'cloth', '#fff3dc', { p: [o.p[0] + 0.08 * o.s, o.p[1] + 0.04 * o.s, o.p[2]], s: [0.07 * o.s, 0.055 * o.s, 0.06 * o.s], ws: 10, hs: 6, grad: '#ffcf8a' });
    b.octa(o.node, 'glow', '#ffffff', { p: [o.p[0], o.p[1] - 0.1 * o.s, o.p[2]], s: [0.035, 0.06, 0.035] });
    b.torus(o.node, 'metal', gold, { p: o.p, r: [0.5, 0.3, 0], R: 0.14 * o.s, tube: 0.016, radial: 18, tubular: 6 });
    b.octa(o.node, 'teamGlow', '#ffffff', { p: [o.p[0] + 0.14 * o.s, o.p[1] - 0.12 * o.s, o.p[2] + 0.06], s: [0.028, 0.045, 0.028] });
  }

  // tiny extra: gold cloud ornaments on the boots' toes
  for (const s of SIDE_SIGNS) {
    b.torus('footL', 'metal', goldHi, { p: [s * 0.26, 0.16, 0.36], r: [1.1, 0, 0], R: 0.06, tube: 0.016, arc: Math.PI * 1.5, radial: 16, tubular: 6 });
  }
  void iron;
}
