/**
 * 貂蝉 · 绝世舞姬 — 以舞入道的绝世舞姬。
 * 视觉：粉白层叠花瓣长裙、露肩宽袖、深紫长发高髻与金步摇、粉金莲花扇、
 * 两条队色→粉色飞天飘带、闭月弯月圣环、环绕花瓣。身高约 2.52。
 */
import type { HeroAssembler } from '../heroParts';
import { starShape } from '../heroParts';
import { addHeroFace, C, SIDE_SIGNS } from './common';

export function buildDiaochan(b: HeroAssembler): void {
  const P = b.pal;
  const team = P.teamMain;
  const teamHi = P.teamLight;
  const gold = C.gold;
  const goldHi = C.goldHi;
  const goldLo = C.goldLo;
  const pink = '#ff8fbf';
  const pinkHi = '#ffe7f2';
  const rose = '#e85a9a';
  const roseDk = '#a8326c';
  const white = '#fff6fa';
  const whiteShade = '#f2d7e4';
  const hair = '#2c2036';
  const hairHi = '#4a3558';
  const hairTip = '#ff8fbf';

  /* --------------------------- rig joints --------------------------- */
  b.node('body', 'root', [0, 1.14, 0]);
  b.node('spine', 'body', [0, 1.34, 0]);
  b.node('chest', 'spine', [0, 1.54, 0]);
  b.node('neck', 'chest', [0, 2.04, 0]);
  b.node('head', 'neck', [0, 2.14, 0]);
  b.node('upperArmL', 'chest', [0.36, 1.96, 0.02]);
  b.node('forearmL', 'upperArmL', [0.47, 1.6, 0.06]);
  b.node('handL', 'forearmL', [0.54, 1.24, 0.1]);
  b.node('upperArmR', 'chest', [-0.36, 1.96, 0.02]);
  b.node('forearmR', 'upperArmR', [-0.47, 1.6, 0.06]);
  b.node('handR', 'forearmR', [-0.54, 1.24, 0.1]);
  b.node('weapon', 'handR', [-0.58, 1.24, 0.16]);
  b.node('thighL', 'body', [0.16, 1.12, 0]);
  b.node('shinL', 'thighL', [0.17, 0.62, 0.02]);
  b.node('footL', 'shinL', [0.18, 0.14, 0.03]);
  b.node('thighR', 'body', [-0.16, 1.12, 0]);
  b.node('shinR', 'thighR', [-0.17, 0.62, 0.02]);
  b.node('footR', 'shinR', [-0.18, 0.14, 0.03]);
  b.node('skirtF', 'body', [0, 1.2, 0.22]);
  b.node('skirtB', 'body', [0, 1.2, -0.22]);
  b.node('skirtL', 'body', [0.27, 1.2, 0]);
  b.node('skirtR', 'body', [-0.27, 1.2, 0]);
  b.node('ribbonL', 'chest', [0.34, 2.0, -0.12]);
  b.node('ribbonL2', 'ribbonL', [0.96, 1.2, -0.42]);
  b.node('ribbonR', 'chest', [-0.34, 2.0, -0.12]);
  b.node('ribbonR2', 'ribbonR', [-0.96, 1.2, -0.42]);
  b.node('ponytail1', 'head', [0, 2.46, -0.14]);
  b.node('ponytail2', 'ponytail1', [0, 2.12, -0.28]);
  b.node('ponytail3', 'ponytail2', [0, 1.76, -0.34]);
  b.node('hairBack', 'head', [0, 2.3, -0.12]);
  b.node('halo', 'chest', [0, 2.38, -0.48]);
  b.node('orbitA', 'root', [0, 1.4, 0]);
  b.node('orbitB', 'root', [0, 1.4, 0]);
  b.node('orbitC', 'root', [0, 1.4, 0]);

  /* ------------------------------ legs ------------------------------ */
  for (const s of SIDE_SIGNS) {
    const thigh = s === 1 ? 'thighL' : 'thighR';
    const shin = s === 1 ? 'shinL' : 'shinR';
    const foot = s === 1 ? 'footL' : 'footR';
    // skin thigh + pink garter ribbon
    b.rod(thigh, 'skin', C.skin, [s * 0.17, 0.7, 0.02], [s * 0.16, 1.12, 0.0], 0.11, 0.15, { radial: 14, grad: C.skinWarm });
    b.torus(thigh, 'cloth', rose, { p: [s * 0.165, 0.96, 0.02], r: [Math.PI / 2, 0, s * 0.06], R: 0.14, tube: 0.024, radial: 20, grad: roseDk });
    b.sphere(thigh, 'metal', goldHi, { p: [s * 0.29, 0.96, 0.08], s: [0.042, 0.042, 0.032], ws: 10, hs: 6, grad: gold });
    // white thigh-high stocking with pink lace cuff
    b.rod(shin, 'cloth', white, [s * 0.175, 0.2, 0.02], [s * 0.17, 0.66, 0.02], 0.085, 0.115, { radial: 12, grad: whiteShade });
    b.torus(shin, 'cloth', pink, { p: [s * 0.17, 0.62, 0.02], r: [Math.PI / 2, 0, 0], R: 0.115, tube: 0.03, radial: 18, grad: rose });
    b.torus(shin, 'metal', gold, { p: [s * 0.17, 0.6, 0.02], r: [Math.PI / 2, 0, 0], R: 0.12, tube: 0.014, radial: 18 });
    // heeled dance shoes with ribbons
    b.box(foot, 'cloth', roseDk, { p: [s * 0.18, 0.04, 0.08], s: [0.18, 0.07, 0.36], grad: '#5c1a3a' });
    b.sphere(foot, 'cloth', rose, { p: [s * 0.18, 0.12, 0.0], s: [0.11, 0.13, 0.14], ws: 16, hs: 10, grad: roseDk });
    b.sphere(foot, 'cloth', rose, { p: [s * 0.18, 0.1, 0.2], s: [0.11, 0.085, 0.2], ws: 18, hs: 10, grad: roseDk });
    b.torus(foot, 'metal', gold, { p: [s * 0.18, 0.105, 0.1], r: [Math.PI / 2, 0, 0], R: 0.11, tube: 0.022, s: [1, 1.5, 1], radial: 18 });
    b.leaf(foot, 'metal', goldHi, { p: [s * 0.18, 0.14, 0.38], r: [1.05, 0, 0], width: 0.085, height: 0.16, depth: 0.028, grad: gold });
    // ankle ribbon
    b.torus(shin, 'cloth', pink, { p: [s * 0.175, 0.22, 0.02], r: [Math.PI / 2, 0, 0], R: 0.1, tube: 0.02, radial: 16 });
    b.ribbon(shin, 'cloth', pink, {
      points: [
        [s * 0.25, 0.24, 0.06],
        [s * 0.32, 0.16, 0.1],
        [s * 0.36, 0.08, 0.06],
      ],
      width: 0.06,
      widthEnd: 0.025,
      grad: pinkHi,
    });
  }

  /* --------------------------- layered skirt ------------------------ */
  // inner petal skirt (white → pink)
  b.lathe('body', 'cloth', white, {
    profile: [
      [0.42, 0.12],
      [0.39, 0.46],
      [0.34, 0.82],
      [0.28, 1.08],
      [0.23, 1.24],
    ],
    seg: 24,
    grad: pink,
  });
  b.torus('body', 'metal', gold, { p: [0, 0.14, 0], r: [Math.PI / 2, 0, 0], R: 0.42, tube: 0.022, radial: 28 });
  b.torus('body', 'cloth', pinkHi, { p: [0, 0.3, 0], r: [Math.PI / 2, 0, 0], R: 0.4, tube: 0.018, radial: 26 });
  // short peplum overskirt
  b.lathe('body', 'cloth', pink, {
    profile: [
      [0.43, 0.84],
      [0.38, 0.98],
      [0.3, 1.12],
      [0.24, 1.22],
    ],
    seg: 24,
    grad: rose,
  });
  b.torus('body', 'metal', goldHi, { p: [0, 0.86, 0], r: [Math.PI / 2, 0, 0], R: 0.43, tube: 0.02, radial: 28 });
  // long petal panels
  for (const s of SIDE_SIGNS) {
    b.cape('skirtF', 'cloth', white, {
      p: [s * 0.13, 1.22, 0.23],
      r: [-0.08, 0, s * 0.05],
      width: 0.3,
      height: 0.98,
      seg: 10,
      wave: 0.05,
      flare: 0.22,
      point: 0.18,
      folds: 2,
      foldDepth: 0.04,
      grad: pink,
      trim: team,
      trimSize: 0.1,
    });
    b.rod('skirtF', 'metal', gold, [s * 0.02, 0.3, 0.36], [s * 0.28, 0.32, 0.36], 0.016, 0.016, { radial: 6 });
  }
  b.cape('skirtL', 'cloth', white, {
    p: [0.3, 1.22, 0.0],
    r: [0, 1.05, -0.12],
    width: 0.46,
    height: 1.0,
    seg: 10,
    wave: 0.06,
    flare: 0.22,
    point: 0.18,
    folds: 2,
    foldDepth: 0.045,
    grad: pink,
    trim: gold,
    trimSize: 0.08,
  });
  b.cape('skirtR', 'cloth', white, {
    p: [-0.3, 1.22, 0.0],
    r: [0, -1.05, 0.12],
    width: 0.46,
    height: 1.0,
    seg: 10,
    wave: 0.06,
    flare: 0.22,
    point: 0.18,
    folds: 2,
    foldDepth: 0.045,
    grad: pink,
    trim: gold,
    trimSize: 0.08,
  });
  b.cape('skirtB', 'cloth', white, {
    p: [0, 1.22, -0.23],
    r: [0.1, 0, 0],
    width: 0.64,
    height: 1.04,
    seg: 10,
    wave: 0.07,
    flare: 0.22,
    point: 0.16,
    folds: 3,
    foldDepth: 0.055,
    grad: pink,
    trim: team,
    trimSize: 0.1,
  });
  // embroidered blossoms on the front panels
  for (const s of SIDE_SIGNS) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      b.leaf('skirtF', 'cloth', pinkHi, {
        p: [s * 0.14 + Math.cos(a) * 0.045, 0.62 + Math.sin(a) * 0.045, 0.345],
        r: [0.08, 0, a - Math.PI / 2],
        width: 0.065,
        height: 0.12,
        depth: 0.02,
        grad: pink,
      });
    }
    b.octa('skirtF', 'teamGlow', '#ffffff', { p: [s * 0.14, 0.62, 0.37], s: [0.026, 0.042, 0.02] });
  }

  /* ------------------------------ torso ----------------------------- */
  b.sphere('body', 'cloth', rose, { p: [0, 1.2, 0.02], s: [0.25, 0.2, 0.19], ws: 18, hs: 10, grad: roseDk });
  b.sphere('spine', 'cloth', rose, { p: [0, 1.42, 0.02], s: [0.24, 0.22, 0.18], ws: 18, hs: 10, grad: roseDk });
  // fitted bodice with sweetheart neckline
  b.sphere('chest', 'cloth', pink, { p: [0, 1.66, 0.03], s: [0.27, 0.24, 0.2], ws: 20, hs: 12, grad: rose });
  b.sphere('chest', 'cloth', pinkHi, { p: [0.1, 1.72, 0.17], s: [0.12, 0.1, 0.09], ws: 16, hs: 10, grad: pink });
  b.sphere('chest', 'cloth', pinkHi, { p: [-0.1, 1.72, 0.17], s: [0.12, 0.1, 0.09], ws: 16, hs: 10, grad: pink });
  // bare shoulders / collarbone
  b.sphere('chest', 'skin', C.skin, { p: [0, 1.88, 0.05], s: [0.27, 0.12, 0.17], ws: 20, hs: 10, grad: C.skinWarm });
  for (const s of SIDE_SIGNS) {
    b.sphere('chest', 'skin', C.skin, { p: [s * 0.36, 1.94, 0.02], s: [0.13, 0.12, 0.14], ws: 16, hs: 10, grad: C.skinWarm });
    // off-shoulder pink ruffle
    b.torus('chest', 'cloth', pinkHi, { p: [s * 0.35, 1.9, 0.02], r: [1.25, 0, s * 0.5], R: 0.135, tube: 0.035, radial: 20, tubular: 8, grad: pink });
    // gold shoulder chain
    b.rod('chest', 'metal', gold, [s * 0.3, 1.98, 0.1], [s * 0.14, 1.86, 0.2], 0.014, 0.014, { radial: 6 });
  }
  // sweetheart gold trim
  b.torus('chest', 'metal', gold, { p: [0, 1.74, 0.16], r: [1.15, 0, 0], R: 0.2, tube: 0.02, arc: Math.PI * 1.1, radial: 24, tubular: 6 });
  // flower embroidery on the bodice
  for (const [x, y, sc] of [
    [0.0, 1.62, 1.0],
    [0.15, 1.5, 0.7],
    [-0.14, 1.52, 0.7],
  ] as [number, number, number][]) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      b.leaf('chest', 'cloth', pinkHi, { p: [x + Math.cos(a) * 0.055 * sc, y + Math.sin(a) * 0.055 * sc, 0.225], r: [0.1, 0, a - Math.PI / 2], width: 0.07 * sc, height: 0.13 * sc, depth: 0.02, grad: pink });
    }
    b.octa('chest', 'teamGlow', '#ffffff', { p: [x, y, 0.25], s: [0.03 * sc, 0.045 * sc, 0.02] });
  }
  // waist gold belt + flower buckle
  b.torus('body', 'metal', gold, { p: [0, 1.28, 0.01], r: [Math.PI / 2, 0, 0], R: 0.265, tube: 0.036, radial: 26, tubular: 8, grad: goldLo });
  b.torus('body', 'metal', goldHi, { p: [0, 1.32, 0.01], r: [Math.PI / 2, 0, 0], R: 0.27, tube: 0.016, radial: 26, tubular: 6 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    b.leaf('body', 'cloth', pinkHi, { p: [Math.cos(a) * 0.075, 1.28 + Math.sin(a) * 0.075, 0.28], r: [0.1, 0, a - Math.PI / 2], width: 0.07, height: 0.13, depth: 0.022, grad: pink });
  }
  b.octa('body', 'teamGlow', '#ffffff', { p: [0, 1.28, 0.32], s: [0.045, 0.07, 0.03] });
  // hanging waist tassels (team colour)
  for (const s of SIDE_SIGNS) {
    b.ribbon('body', 'cloth', team, {
      points: [
        [s * 0.22, 1.26, 0.18],
        [s * 0.3, 1.06, 0.22],
        [s * 0.34, 0.84, 0.2],
        [s * 0.3, 0.64, 0.14],
      ],
      width: 0.1,
      widthEnd: 0.035,
      grad: teamHi,
    });
    b.sphere('body', 'metal', gold, { p: [s * 0.22, 1.26, 0.2], s: [0.045, 0.045, 0.035], ws: 10, hs: 6, grad: goldLo });
  }

  /* --------------------- celestial ribbons (2 chains) --------------- */
  b.ribbon('ribbonL', 'cloth', team, {
    points: [
      [0.34, 2.0, -0.12],
      [0.56, 2.1, -0.28],
      [0.82, 2.0, -0.4],
      [0.98, 1.72, -0.46],
      [0.98, 1.4, -0.44],
      [0.96, 1.2, -0.42],
    ],
    width: 0.18,
    widthEnd: 0.15,
    grad: pink,
  });
  b.ribbon('ribbonL2', 'cloth', pink, {
    points: [
      [0.96, 1.2, -0.42],
      [0.9, 0.96, -0.38],
      [0.78, 0.74, -0.32],
      [0.64, 0.56, -0.24],
      [0.5, 0.42, -0.16],
    ],
    width: 0.15,
    widthEnd: 0.04,
    grad: pinkHi,
  });
  b.ribbon('ribbonR', 'cloth', team, {
    points: [
      [-0.34, 2.0, -0.12],
      [-0.56, 2.1, -0.28],
      [-0.82, 2.0, -0.4],
      [-0.98, 1.72, -0.46],
      [-0.98, 1.4, -0.44],
      [-0.96, 1.2, -0.42],
    ],
    width: 0.18,
    widthEnd: 0.15,
    grad: pink,
  });
  b.ribbon('ribbonR2', 'cloth', pink, {
    points: [
      [-0.96, 1.2, -0.42],
      [-0.9, 0.96, -0.38],
      [-0.78, 0.74, -0.32],
      [-0.64, 0.56, -0.24],
      [-0.5, 0.42, -0.16],
    ],
    width: 0.15,
    widthEnd: 0.04,
    grad: pinkHi,
  });
  // ribbon shoulder clasps
  for (const s of SIDE_SIGNS) {
    b.sphere('chest', 'metal', goldHi, { p: [s * 0.36, 2.0, -0.1], s: [0.065, 0.065, 0.05], ws: 12, hs: 8, grad: gold });
    b.octa('chest', 'teamGlow', '#ffffff', { p: [s * 0.36, 2.0, -0.05], s: [0.035, 0.055, 0.025] });
  }

  /* ------------------------------- arms ----------------------------- */
  for (const s of SIDE_SIGNS) {
    const upper = s === 1 ? 'upperArmL' : 'upperArmR';
    const fore = s === 1 ? 'forearmL' : 'forearmR';
    const hand = s === 1 ? 'handL' : 'handR';
    // bare upper arm + gold armlet
    b.rod(upper, 'skin', C.skin, [s * 0.36, 1.94, 0.02], [s * 0.47, 1.62, 0.06], 0.085, 0.075, { radial: 14, grad: C.skinWarm, cap: 'both' });
    b.torus(upper, 'metal', gold, { p: [s * 0.42, 1.84, 0.035], r: [Math.PI / 2 - 0.2, 0, s * 0.36], R: 0.088, tube: 0.022, radial: 18 });
    b.octa(upper, 'teamGlow', '#ffffff', { p: [s * 0.46, 1.82, 0.12], s: [0.026, 0.042, 0.02] });
    // detached flowing sleeve (pink → white) with team cuff
    b.rod(fore, 'cloth', pink, [s * 0.47, 1.62, 0.06], [s * 0.55, 1.26, 0.1], 0.12, 0.21, { radial: 16, grad: pinkHi, cap: 'start' });
    b.torus(fore, 'cloth', team, { p: [s * 0.55, 1.26, 0.1], r: [Math.PI / 2 - 0.18, 0, s * 0.28], R: 0.2, tube: 0.032, radial: 22, tubular: 8 });
    b.torus(fore, 'metal', gold, { p: [s * 0.555, 1.29, 0.1], r: [Math.PI / 2 - 0.18, 0, s * 0.28], R: 0.21, tube: 0.016, radial: 22, tubular: 6 });
    // long hanging sleeve tail (white → pink) with team edge
    b.ribbon(fore, 'cloth', white, {
      points: [
        [s * 0.56, 1.28, 0.06],
        [s * 0.64, 1.04, 0.02],
        [s * 0.68, 0.76, -0.04],
        [s * 0.62, 0.5, -0.1],
      ],
      width: 0.26,
      widthEnd: 0.12,
      grad: pink,
    });
    b.ribbon(fore, 'cloth', team, {
      points: [
        [s * 0.66, 1.24, 0.02],
        [s * 0.74, 1.0, -0.02],
        [s * 0.76, 0.74, -0.08],
        [s * 0.7, 0.52, -0.12],
      ],
      width: 0.06,
      widthEnd: 0.024,
      grad: teamHi,
    });
    // hand + gold bracelet
    b.sphere(hand, 'skin', C.skin, { p: [s * 0.55, 1.2, 0.12], s: [0.075, 0.095, 0.085], ws: 14, hs: 10, grad: C.skinWarm });
    b.sphere(hand, 'skin', C.skin, { p: [s * 0.52, 1.12, 0.16], s: [0.045, 0.062, 0.055], ws: 10, hs: 8, grad: C.skinWarm });
    b.torus(hand, 'metal', gold, { p: [s * 0.55, 1.26, 0.11], r: [Math.PI / 2 - 0.2, 0, s * 0.25], R: 0.072, tube: 0.02, radial: 16 });
    b.octa(hand, 'teamGlow', '#ffffff', { p: [s * 0.6, 1.24, 0.16], s: [0.024, 0.04, 0.02] });
  }

  /* --------------------------- lotus fan ---------------------------- */
  const fx = -0.58;
  const fy = 1.26;
  const fz = 0.24;
  b.rod('weapon', 'metal', gold, [fx, 1.06, 0.2], [fx, 1.24, 0.24], 0.028, 0.034, { radial: 8, grad: goldLo });
  b.sphere('weapon', 'metal', goldHi, { p: [fx, 1.24, 0.24], s: [0.06, 0.06, 0.05], ws: 12, hs: 8, grad: gold });
  for (let i = 0; i < 7; i++) {
    const a = (i - 3) * 0.34;
    const len = i === 3 ? 0.56 : i === 2 || i === 4 ? 0.52 : i === 1 || i === 5 ? 0.44 : 0.34;
    const cx = fx + Math.sin(a) * len * 0.5;
    const cy = fy + Math.cos(a) * len * 0.5;
    b.leaf('weapon', 'cloth', pinkHi, { p: [cx, cy, fz], r: [0.12, 0.22, a], width: 0.17, height: len, depth: 0.03, grad: pink });
    b.leaf('weapon', 'cloth', white, { p: [fx + Math.sin(a) * len * 0.28, fy + Math.cos(a) * len * 0.28, fz + 0.03], r: [0.12, 0.22, a], width: 0.1, height: len * 0.55, depth: 0.025, grad: pinkHi });
    b.rod('weapon', 'metal', goldHi, [fx, fy, fz + 0.02], [fx + Math.sin(a) * len * 0.94, fy + Math.cos(a) * len * 0.94, fz + 0.02], 0.012, 0.007, { radial: 6, grad: gold });
    b.octa('weapon', 'glow', '#ffffff', { p: [fx + Math.sin(a) * (len + 0.02), fy + Math.cos(a) * (len + 0.02), fz], s: [0.022, 0.036, 0.018] });
  }
  b.octa('weapon', 'teamGlow', '#ffffff', { p: [fx, fy + 0.02, fz + 0.06], s: [0.055, 0.085, 0.035] });
  b.torus('weapon', 'glow', '#ffffff', { p: [fx, fy + 0.02, fz + 0.055], R: 0.1, tube: 0.014, radial: 20, tubular: 6 });
  b.ribbon('weapon', 'cloth', team, {
    points: [
      [fx, 1.08, 0.22],
      [fx - 0.06, 0.94, 0.18],
      [fx - 0.14, 0.8, 0.1],
      [fx - 0.12, 0.66, 0.02],
    ],
    width: 0.06,
    widthEnd: 0.025,
    grad: teamHi,
  });

  /* ------------------------------- head ----------------------------- */
  b.cyl('neck', 'skin', C.skinWarm, { p: [0, 2.1, 0.01], rBot: 0.1, rTop: 0.085, h: 0.16, radial: 14, grad: C.skinShadow });
  // choker with flower gem
  b.torus('neck', 'cloth', roseDk, { p: [0, 2.1, 0.01], r: [1.35, 0, 0], R: 0.1, tube: 0.024, radial: 20, tubular: 6 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    b.leaf('neck', 'cloth', pinkHi, { p: [Math.cos(a) * 0.035, 2.05 + Math.sin(a) * 0.035, 0.13], r: [0.1, 0, a - Math.PI / 2], width: 0.045, height: 0.085, depth: 0.018, grad: pink });
  }
  b.octa('neck', 'teamGlow', '#ffffff', { p: [0, 2.05, 0.15], s: [0.028, 0.045, 0.022] });
  b.sphere('head', 'skin', C.skin, { p: [0, 2.34, 0.04], s: [0.205, 0.228, 0.208], ws: 24, hs: 16, grad: C.skinWarm });
  b.sphere('head', 'skin', C.skin, { p: [0, 2.255, 0.075], s: [0.155, 0.12, 0.16], ws: 20, hs: 12, grad: C.skinWarm });
  addHeroFace(b, 'head', {
    head: [0, 2.34, 0.04],
    radius: 0.21,
    skin: C.skin,
    shadow: C.skinShadow,
    eyeSurface: 'cloth',
    eyeColor: '#c94a8a',
    pupil: '#3a1428',
    eyeScale: 1.04,
    browColor: '#4a2c52',
    browSurface: 'hair',
    lashColor: '#2a1a2e',
    lip: '#d85a86',
    blush: '#f08aa8',
    style: 'soft',
  });

  // dark plum hair with rose tips
  b.sphere('head', 'hair', hair, { p: [0, 2.43, 0.0], s: [0.232, 0.18, 0.238], ws: 22, hs: 14, grad: '#1a1222' });
  b.sphere('head', 'hair', hair, { p: [0, 2.34, -0.1], s: [0.215, 0.23, 0.155], ws: 20, hs: 12, grad: '#1a1222' });
  for (const s of SIDE_SIGNS) {
    b.sphere('head', 'hair', hair, { p: [s * 0.2, 2.32, 0.07], s: [0.042, 0.13, 0.07], ws: 12, hs: 8, grad: hairTip });
    b.ribbon('head', 'hair', hair, {
      points: [
        [s * 0.205, 2.28, 0.08],
        [s * 0.23, 2.1, 0.12],
        [s * 0.215, 1.92, 0.14],
        [s * 0.175, 1.76, 0.12],
      ],
      width: 0.075,
      widthEnd: 0.025,
      grad: hairTip,
    });
  }
  const bangs: [number, number, number, number][] = [
    [-0.14, 2.48, 0.17, 0.35],
    [-0.05, 2.5, 0.2, 0.12],
    [0.05, 2.5, 0.2, -0.1],
    [0.14, 2.48, 0.17, -0.35],
  ];
  for (const [x, y, z, tilt] of bangs) {
    b.leaf('head', 'hair', hairHi, { p: [x, y, z], r: [0.26, 0, Math.PI + tilt], width: 0.095, height: 0.22, depth: 0.04, grad: hairTip });
  }
  // high bun with peony & golden hairpins
  b.sphere('head', 'hair', hair, { p: [0, 2.62, -0.04], s: [0.14, 0.13, 0.14], ws: 18, hs: 12, grad: '#1a1222' });
  b.torus('head', 'metal', gold, { p: [0, 2.56, -0.04], r: [Math.PI / 2, 0, 0], R: 0.125, tube: 0.026, radial: 22, tubular: 8 });
  // peony on the left side of the bun
  for (let ring = 0; ring < 2; ring++) {
    const n = ring === 0 ? 6 : 4;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + ring * 0.4;
      b.leaf('head', 'cloth', ring === 0 ? pink : pinkHi, {
        p: [0.15 + Math.cos(a) * (0.07 + ring * 0.03), 2.62 + Math.sin(a) * (0.07 + ring * 0.03), 0.08 - ring * 0.02],
        r: [0.15, 0.2, a - Math.PI / 2],
        width: 0.11,
        height: 0.19,
        depth: 0.03,
        grad: ring === 0 ? rose : pink,
      });
    }
  }
  b.octa('head', 'glow', '#ffffff', { p: [0.15, 2.62, 0.14], s: [0.035, 0.055, 0.03] });
  b.octa('head', 'teamGlow', '#ffffff', { p: [0.15, 2.62, 0.17], s: [0.025, 0.04, 0.02] });
  // golden hairpin with dangling tassels
  b.rod('head', 'metal', goldHi, [-0.26, 2.68, -0.02], [0.3, 2.74, -0.08], 0.018, 0.024, { radial: 8, grad: gold });
  b.octa('head', 'teamGlow', '#ffffff', { p: [0.32, 2.74, -0.08], s: [0.035, 0.06, 0.03] });
  b.leaf('head', 'metal', gold, { p: [-0.28, 2.74, -0.02], r: [0.1, 0, 0.9], width: 0.1, height: 0.24, depth: 0.035, grad: goldLo });
  for (const [x, len] of [
    [0.3, 0.34],
    [0.24, 0.26],
  ] as [number, number][]) {
    b.rod('head', 'metal', gold, [x, 2.7, -0.08], [x + 0.02, 2.7 - len * 0.4, -0.1], 0.01, 0.01, { radial: 6 });
    b.octa('head', 'teamGlow', '#ffffff', { p: [x + 0.02, 2.7 - len * 0.4, -0.1], s: [0.025, 0.04, 0.025] });
    b.ribbon('head', 'cloth', team, {
      points: [
        [x + 0.02, 2.68 - len * 0.4, -0.1],
        [x + 0.05, 2.68 - len * 0.7, -0.12],
        [x + 0.02, 2.68 - len, -0.1],
      ],
      width: 0.045,
      widthEnd: 0.02,
      grad: teamHi,
    });
  }
  // small gold leaves on the right side
  for (const [x, y, rz] of [
    [-0.2, 2.58, 0.8],
    [-0.24, 2.5, 1.1],
  ] as [number, number, number][]) {
    b.leaf('head', 'metal', gold, { p: [x, y, 0.0], r: [0.1, 0, rz], width: 0.08, height: 0.2, depth: 0.03, grad: goldLo });
  }

  // long back hair (three chained segments)
  b.sphere('ponytail1', 'hair', hair, { p: [0, 2.46, -0.16], s: [0.12, 0.12, 0.11], ws: 16, hs: 10, grad: '#1a1222' });
  b.ribbon('ponytail1', 'hair', hair, {
    points: [
      [0, 2.46, -0.16],
      [0, 2.38, -0.34],
      [0, 2.16, -0.46],
    ],
    width: 0.24,
    widthEnd: 0.2,
    grad: hairTip,
  });
  b.ribbon('ponytail2', 'hair', hair, {
    points: [
      [0, 2.16, -0.46],
      [0, 1.92, -0.52],
      [0, 1.66, -0.48],
    ],
    width: 0.2,
    widthEnd: 0.15,
    grad: hairTip,
  });
  b.sphere('ponytail2', 'hair', hair, { p: [0, 1.66, -0.48], s: [0.08, 0.1, 0.08], ws: 12, hs: 8, grad: hairTip });
  b.ribbon('ponytail3', 'hair', hair, {
    points: [
      [0, 1.66, -0.48],
      [0, 1.42, -0.42],
      [0, 1.2, -0.32],
    ],
    width: 0.15,
    widthEnd: 0.04,
    grad: '#ffc4e2',
  });
  b.ribbon('hairBack', 'hair', hair, {
    points: [
      [0, 2.34, -0.16],
      [0.04, 2.14, -0.22],
      [0.02, 1.94, -0.2],
    ],
    width: 0.26,
    widthEnd: 0.1,
    grad: hairTip,
  });

  /* --------------------- crescent-moon halo ------------------------- */
  const hy = 2.38;
  const hz = -0.48;
  // outer thin ring + crescent + glow arc + stars
  b.torus('halo', 'metal', gold, { p: [0, hy, hz], R: 0.46, tube: 0.02, radial: 30, tubular: 8, grad: goldLo });
  b.torus('halo', 'metal', goldHi, { p: [0, hy, hz + 0.02], R: 0.36, tube: 0.045, arc: Math.PI * 1.35, r: [0, 0, -0.7], radial: 28, tubular: 8 });
  b.torus('halo', 'glow', '#ffffff', { p: [0, hy, hz + 0.055], R: 0.3, tube: 0.016, arc: Math.PI * 1.2, r: [0, 0, -0.7], radial: 26, tubular: 6 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.3;
    const long = i % 2 === 0;
    b.rod('halo', 'metal', goldHi, [Math.cos(a) * 0.48, hy + Math.sin(a) * 0.48, hz], [Math.cos(a) * (long ? 0.62 : 0.56), hy + Math.sin(a) * (long ? 0.62 : 0.56), hz], 0.022, 0.006, { radial: 6, grad: gold });
    if (long) b.sphere('halo', 'glow', '#ffffff', { p: [Math.cos(a) * 0.65, hy + Math.sin(a) * 0.65, hz], s: 0.024, ws: 8, hs: 6 });
  }
  b.octa('halo', 'teamGlow', '#ffffff', { p: [0, hy, hz + 0.03], s: [0.055, 0.085, 0.03] });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.6;
    b.octa('halo', 'glow', '#ffffff', { p: [Math.cos(a) * 0.24, hy + Math.sin(a) * 0.24, hz + 0.04], s: [0.022, 0.036, 0.018] });
  }

  /* ------------------------ orbiting petals ------------------------- */
  const petalOrbits: { node: string; p: [number, number, number]; rz: number; len: number; c: string }[] = [
    { node: 'orbitA', p: [0.8, 1.26, 0.18], rz: -0.6, len: 0.34, c: pinkHi },
    { node: 'orbitA', p: [0.62, 1.06, 0.44], rz: 0.3, len: 0.26, c: pink },
    { node: 'orbitB', p: [-0.78, 1.72, -0.18], rz: 0.6, len: 0.32, c: pinkHi },
    { node: 'orbitB', p: [-0.6, 1.52, -0.44], rz: -0.2, len: 0.25, c: pink },
    { node: 'orbitC', p: [0.14, 2.02, -0.8], rz: 0.1, len: 0.3, c: pinkHi },
    { node: 'orbitC', p: [-0.2, 1.86, -0.86], rz: 0.8, len: 0.24, c: pink },
  ];
  for (const f of petalOrbits) {
    b.leaf(f.node, 'cloth', f.c, { p: f.p, r: [0.2, 0, f.rz], width: 0.14, height: f.len, depth: 0.025, grad: rose });
    b.octa(f.node, 'glow', '#ffffff', { p: [f.p[0] + Math.sin(-f.rz) * f.len * 0.5, f.p[1] + Math.cos(f.rz) * f.len * 0.5, f.p[2]], s: [0.022, 0.036, 0.018] });
  }
  for (const [node, p] of [
    ['orbitA', [0.82, 1.3, 0.2]],
    ['orbitB', [-0.8, 1.76, -0.2]],
    ['orbitC', [0.16, 2.06, -0.84]],
  ] as [string, [number, number, number]][]) {
    b.octa(node, 'teamGlow', '#ffffff', { p, s: [0.04, 0.065, 0.04] });
    b.torus(node, 'glow', '#ffffff', { p, r: [0.5, 0.3, 0], R: 0.11, tube: 0.012, radial: 18, tubular: 6 });
  }

  // extra gold star ornaments at the waist & hair
  b.extrude('body', 'metal', goldHi, { shape: starShape(5, 0.06, 0.026), depth: 0.022, p: [0, 1.28, 0.33] });
}
