/**
 * 蔡文姬 · 天籁弦音 — 怀抱古琴游历四方的天才乐师。
 * 视觉：青玉/奶白汉服长裙、宽袖、双丸子头与长辫、悬浮古琴（七弦 + 金徽 + 玉饰）、
 * 环绕的青玉音符、祥云光环与脚下小云朵。身高约 2.28（萝莉体型）。
 */
import type { HeroAssembler, Vec3 } from '../heroParts';
import { starShape } from '../heroParts';
import { addHeroFace, C, SIDE_SIGNS } from './common';

export function buildCaiwenji(b: HeroAssembler): void {
  const P = b.pal;
  const team = P.teamMain;
  const teamHi = P.teamLight;
  const teamDk = P.teamDark;
  const gold = C.gold;
  const goldHi = C.goldHi;
  const goldLo = C.goldLo;
  const jade = '#7be8b0';
  const jadeHi = '#c8fbe0';
  const jadeDk = '#2f9f7f';
  const mint = '#a9f0cf';
  const cream = '#fff7e8';
  const creamShade = '#ecdcc0';
  const wood = '#6a4630';
  const woodDk = '#3e2618';
  const hair = '#4a3228';
  const hairHi = '#6e4a36';
  const hairTip = '#8fe8c0';

  /* --------------------------- rig joints --------------------------- */
  b.node('body', 'root', [0, 0.98, 0]);
  b.node('spine', 'body', [0, 1.16, 0]);
  b.node('chest', 'spine', [0, 1.34, 0]);
  b.node('neck', 'chest', [0, 1.8, 0]);
  b.node('head', 'neck', [0, 1.9, 0]);
  b.node('upperArmL', 'chest', [0.34, 1.72, 0.02]);
  b.node('forearmL', 'upperArmL', [0.43, 1.46, 0.2]);
  b.node('handL', 'forearmL', [0.4, 1.3, 0.46]);
  b.node('upperArmR', 'chest', [-0.34, 1.72, 0.02]);
  b.node('forearmR', 'upperArmR', [-0.43, 1.46, 0.2]);
  b.node('handR', 'forearmR', [-0.4, 1.3, 0.46]);
  b.node('weapon', 'chest', [0, 1.22, 0.46]);
  b.node('thighL', 'body', [0.15, 0.96, 0]);
  b.node('shinL', 'thighL', [0.16, 0.54, 0.02]);
  b.node('footL', 'shinL', [0.17, 0.13, 0.03]);
  b.node('thighR', 'body', [-0.15, 0.96, 0]);
  b.node('shinR', 'thighR', [-0.16, 0.54, 0.02]);
  b.node('footR', 'shinR', [-0.17, 0.13, 0.03]);
  b.node('skirtF', 'body', [0, 1.02, 0.18]);
  b.node('skirtB', 'body', [0, 1.02, -0.18]);
  b.node('skirtL', 'body', [0.23, 1.02, 0]);
  b.node('skirtR', 'body', [-0.23, 1.02, 0]);
  b.node('ribbonL', 'body', [0.24, 1.06, 0.1]);
  b.node('ribbonL2', 'ribbonL', [0.42, 0.74, 0.12]);
  b.node('ribbonR', 'body', [-0.24, 1.06, 0.1]);
  b.node('ribbonR2', 'ribbonR', [-0.42, 0.74, 0.12]);
  b.node('ponytail1', 'head', [0, 2.14, -0.14]);
  b.node('ponytail2', 'ponytail1', [0, 1.86, -0.26]);
  b.node('hairBack', 'head', [0, 2.04, -0.12]);
  b.node('halo', 'chest', [0, 2.02, -0.44]);
  b.node('cloud', 'root', [0, 0.06, 0]);
  b.node('orbitA', 'root', [0, 1.2, 0]);
  b.node('orbitB', 'root', [0, 1.2, 0]);
  b.node('orbitC', 'root', [0, 1.2, 0]);

  /* ------------------------------ legs ------------------------------ */
  for (const s of SIDE_SIGNS) {
    const thigh = s === 1 ? 'thighL' : 'thighR';
    const shin = s === 1 ? 'shinL' : 'shinR';
    const foot = s === 1 ? 'footL' : 'footR';
    b.rod(thigh, 'cloth', cream, [s * 0.16, 0.6, 0.02], [s * 0.15, 0.96, 0.0], 0.105, 0.14, { radial: 14, grad: creamShade });
    b.rod(shin, 'cloth', cream, [s * 0.165, 0.2, 0.02], [s * 0.16, 0.56, 0.02], 0.08, 0.105, { radial: 12, grad: creamShade });
    // mint stockings with cloud cuff
    b.rod(shin, 'cloth', mint, [s * 0.165, 0.2, 0.03], [s * 0.16, 0.44, 0.03], 0.086, 0.1, { radial: 12, grad: jade });
    b.torus(shin, 'cloth', cream, { p: [s * 0.16, 0.46, 0.02], r: [Math.PI / 2, 0, 0], R: 0.1, tube: 0.028, radial: 18, grad: creamShade });
    b.torus(shin, 'metal', gold, { p: [s * 0.16, 0.44, 0.02], r: [Math.PI / 2, 0, 0], R: 0.105, tube: 0.014, radial: 18 });
    // jade shoes with gold cloud toes
    b.box(foot, 'cloth', jadeDk, { p: [s * 0.17, 0.04, 0.08], s: [0.19, 0.065, 0.38], grad: '#1c5a48' });
    b.sphere(foot, 'cloth', jade, { p: [s * 0.17, 0.12, 0.0], s: [0.11, 0.125, 0.14], ws: 16, hs: 10, grad: jadeDk });
    b.sphere(foot, 'cloth', jade, { p: [s * 0.17, 0.1, 0.2], s: [0.11, 0.09, 0.2], ws: 18, hs: 10, grad: jadeDk });
    b.torus(foot, 'metal', gold, { p: [s * 0.17, 0.105, 0.1], r: [Math.PI / 2, 0, 0], R: 0.11, tube: 0.022, s: [1, 1.5, 1], radial: 18 });
    b.leaf(foot, 'metal', goldHi, { p: [s * 0.17, 0.15, 0.38], r: [1.05, 0, 0], width: 0.09, height: 0.17, depth: 0.028, grad: gold });
    b.sphere(foot, 'cloth', cream, { p: [s * 0.17, 0.2, 0.1], s: [0.06, 0.05, 0.06], ws: 10, hs: 6, grad: creamShade });
    b.octa(foot, 'teamGlow', '#ffffff', { p: [s * 0.17, 0.22, 0.15], s: [0.026, 0.042, 0.02] });
  }

  /* --------------------------- layered skirt ------------------------ */
  b.lathe('body', 'cloth', cream, {
    profile: [
      [0.34, 0.16],
      [0.31, 0.46],
      [0.27, 0.78],
      [0.23, 1.0],
      [0.21, 1.1],
    ],
    seg: 24,
    grad: mint,
  });
  b.torus('body', 'metal', gold, { p: [0, 0.17, 0], r: [Math.PI / 2, 0, 0], R: 0.34, tube: 0.022, radial: 28 });
  b.torus('body', 'cloth', jade, { p: [0, 0.32, 0], r: [Math.PI / 2, 0, 0], R: 0.32, tube: 0.02, radial: 26 });
  // short jade peplum
  b.lathe('body', 'cloth', jade, {
    profile: [
      [0.37, 0.72],
      [0.33, 0.86],
      [0.27, 0.98],
      [0.22, 1.08],
    ],
    seg: 24,
    grad: jadeDk,
  });
  b.torus('body', 'metal', goldHi, { p: [0, 0.74, 0], r: [Math.PI / 2, 0, 0], R: 0.37, tube: 0.02, radial: 28 });
  // long petal panels
  for (const s of SIDE_SIGNS) {
    b.cape('skirtF', 'cloth', '#e6fbf1', {
      p: [s * 0.11, 1.04, 0.19],
      r: [-0.08, 0, s * 0.05],
      width: 0.28,
      height: 0.86,
      seg: 8,
      wave: 0.04,
      flare: 0.28,
      point: 0.14,
      folds: 2,
      foldDepth: 0.035,
      grad: jade,
      trim: team,
      trimSize: 0.11,
    });
  }
  b.cape('skirtL', 'cloth', '#e6fbf1', {
    p: [0.25, 1.04, 0.0],
    r: [0, 1.05, -0.12],
    width: 0.42,
    height: 0.88,
    seg: 8,
    wave: 0.05,
    flare: 0.28,
    point: 0.14,
    folds: 2,
    foldDepth: 0.04,
    grad: jade,
    trim: gold,
    trimSize: 0.08,
  });
  b.cape('skirtR', 'cloth', '#e6fbf1', {
    p: [-0.25, 1.04, 0.0],
    r: [0, -1.05, 0.12],
    width: 0.42,
    height: 0.88,
    seg: 8,
    wave: 0.05,
    flare: 0.28,
    point: 0.14,
    folds: 2,
    foldDepth: 0.04,
    grad: jade,
    trim: gold,
    trimSize: 0.08,
  });
  b.cape('skirtB', 'cloth', '#e6fbf1', {
    p: [0, 1.04, -0.19],
    r: [0.1, 0, 0],
    width: 0.58,
    height: 0.88,
    seg: 10,
    wave: 0.06,
    flare: 0.28,
    point: 0.14,
    folds: 3,
    foldDepth: 0.045,
    grad: jade,
    trim: team,
    trimSize: 0.1,
  });
  // cloud embroidery on the front panels
  for (const s of SIDE_SIGNS) {
    b.torus('skirtF', 'metal', goldHi, { p: [s * 0.12, 0.56, 0.3], R: 0.055, tube: 0.016, arc: Math.PI * 1.5, r: [0.08, 0, 0.6], radial: 16, tubular: 6 });
    b.octa('skirtF', 'teamGlow', '#ffffff', { p: [s * 0.12, 0.56, 0.33], s: [0.025, 0.04, 0.02] });
  }

  /* ------------------------------ torso ----------------------------- */
  b.sphere('body', 'cloth', cream, { p: [0, 1.04, 0.02], s: [0.23, 0.18, 0.18], ws: 18, hs: 10, grad: creamShade });
  b.sphere('spine', 'cloth', cream, { p: [0, 1.24, 0.02], s: [0.23, 0.2, 0.18], ws: 18, hs: 10, grad: creamShade });
  b.sphere('chest', 'cloth', cream, { p: [0, 1.46, 0.03], s: [0.26, 0.23, 0.19], ws: 20, hs: 12, grad: creamShade });
  // crossed hanfu collar (jade + team trim)
  for (const s of SIDE_SIGNS) {
    b.ribbon('chest', 'cloth', jadeHi, {
      points: [
        [s * 0.17, 1.66, 0.1],
        [s * 0.14, 1.56, 0.19],
        [s * 0.06, 1.42, 0.21],
        [s * -0.04, 1.3, 0.18],
      ],
      width: 0.11,
      widthEnd: 0.085,
      grad: mint,
      ref: [0, 0, 1],
    });
    b.rod('chest', 'cloth', team, [s * 0.19, 1.66, 0.12], [s * 0.0, 1.36, 0.22], 0.026, 0.022, { radial: 8, grad: teamHi });
    b.rod('chest', 'metal', gold, [s * 0.21, 1.67, 0.13], [s * 0.02, 1.37, 0.235], 0.013, 0.013, { radial: 6 });
  }
  // jade pendant at the collar
  b.torus('chest', 'metal', gold, { p: [0.02, 1.52, 0.25], R: 0.045, tube: 0.014, radial: 16, tubular: 6 });
  b.octa('chest', 'teamGlow', '#ffffff', { p: [0.02, 1.49, 0.27], s: [0.035, 0.06, 0.025] });
  // little cloud shoulder shawl
  for (const s of SIDE_SIGNS) {
    b.sphere('chest', 'cloth', cream, { p: [s * 0.3, 1.66, 0.02], s: [0.16, 0.11, 0.17], ws: 16, hs: 10, grad: creamShade });
    b.sphere('chest', 'cloth', jadeHi, { p: [s * 0.36, 1.7, 0.02], s: [0.11, 0.08, 0.12], ws: 14, hs: 8, grad: mint });
    b.torus('chest', 'metal', gold, { p: [s * 0.34, 1.64, 0.02], r: [1.25, 0, s * 0.4], R: 0.13, tube: 0.024, radial: 20, tubular: 8 });
    b.sphere('chest', 'metal', goldHi, { p: [s * 0.3, 1.72, 0.14], s: [0.04, 0.04, 0.03], ws: 10, hs: 6, grad: gold });
  }
  // waist sash (team colour) with a front bow & jade tassel
  b.torus('body', 'cloth', team, { p: [0, 1.12, 0.01], r: [Math.PI / 2, 0, 0], R: 0.245, tube: 0.062, radial: 26, tubular: 8, grad: teamDk });
  b.torus('body', 'metal', gold, { p: [0, 1.16, 0.01], r: [Math.PI / 2, 0, 0], R: 0.255, tube: 0.02, radial: 26, tubular: 6 });
  b.torus('body', 'metal', goldHi, { p: [0, 1.08, 0.01], r: [Math.PI / 2, 0, 0], R: 0.25, tube: 0.014, radial: 26, tubular: 6 });
  for (const s of SIDE_SIGNS) {
    b.sphere('body', 'cloth', team, { p: [s * 0.11, 1.1, 0.25], s: [0.1, 0.075, 0.05], r: [0.1, 0, s * 0.3], ws: 14, hs: 8, grad: teamHi });
    b.ribbon('body', 'cloth', team, {
      points: [
        [s * 0.08, 1.06, 0.27],
        [s * 0.14, 0.9, 0.28],
        [s * 0.14, 0.72, 0.25],
        [s * 0.08, 0.58, 0.2],
      ],
      width: 0.08,
      widthEnd: 0.03,
      grad: teamHi,
    });
  }
  b.sphere('body', 'metal', goldHi, { p: [0, 1.1, 0.29], s: [0.06, 0.06, 0.045], ws: 12, hs: 8, grad: gold });
  b.octa('body', 'teamGlow', '#ffffff', { p: [0, 1.1, 0.33], s: [0.035, 0.055, 0.025] });
  // jade bell at the waist
  b.sphere('body', 'metal', goldHi, { p: [0.2, 1.0, 0.2], s: [0.05, 0.06, 0.05], ws: 12, hs: 8, grad: gold });
  b.octa('body', 'teamGlow', '#ffffff', { p: [0.2, 0.94, 0.2], s: [0.028, 0.045, 0.028] });

  // waist ribbons (team → mint)
  b.ribbon('ribbonL', 'cloth', team, {
    points: [
      [0.24, 1.06, 0.1],
      [0.36, 0.9, 0.14],
      [0.44, 0.72, 0.12],
      [0.46, 0.6, 0.06],
    ],
    width: 0.13,
    widthEnd: 0.1,
    grad: teamHi,
  });
  b.ribbon('ribbonL2', 'cloth', teamHi, {
    points: [
      [0.46, 0.62, 0.06],
      [0.5, 0.44, 0.0],
      [0.46, 0.28, -0.08],
      [0.38, 0.16, -0.12],
    ],
    width: 0.1,
    widthEnd: 0.035,
    grad: jadeHi,
  });
  b.ribbon('ribbonR', 'cloth', team, {
    points: [
      [-0.24, 1.06, 0.1],
      [-0.36, 0.9, 0.14],
      [-0.44, 0.72, 0.12],
      [-0.46, 0.6, 0.06],
    ],
    width: 0.13,
    widthEnd: 0.1,
    grad: teamHi,
  });
  b.ribbon('ribbonR2', 'cloth', teamHi, {
    points: [
      [-0.46, 0.62, 0.06],
      [-0.5, 0.44, 0.0],
      [-0.46, 0.28, -0.08],
      [-0.38, 0.16, -0.12],
    ],
    width: 0.1,
    widthEnd: 0.035,
    grad: jadeHi,
  });

  /* ------------------------------- arms ----------------------------- */
  for (const s of SIDE_SIGNS) {
    const upper = s === 1 ? 'upperArmL' : 'upperArmR';
    const fore = s === 1 ? 'forearmL' : 'forearmR';
    const hand = s === 1 ? 'handL' : 'handR';
    // puffed short sleeve + bare forearm inside a wide bell sleeve
    b.sphere(upper, 'cloth', cream, { p: [s * 0.35, 1.68, 0.03], s: [0.14, 0.14, 0.15], ws: 16, hs: 10, grad: creamShade });
    b.rod(upper, 'cloth', jadeHi, [s * 0.35, 1.66, 0.04], [s * 0.43, 1.46, 0.2], 0.12, 0.13, { radial: 14, grad: mint });
    b.torus(upper, 'cloth', team, { p: [s * 0.39, 1.56, 0.12], r: [Math.PI / 2 - 0.75, 0, s * 0.25], R: 0.125, tube: 0.028, radial: 20, tubular: 8 });
    // wide bell sleeve (mint → cream) with team cuff
    b.rod(fore, 'cloth', jadeHi, [s * 0.43, 1.46, 0.2], [s * 0.4, 1.3, 0.46], 0.13, 0.2, { radial: 16, grad: cream, cap: 'start' });
    b.torus(fore, 'cloth', team, { p: [s * 0.4, 1.3, 0.46], r: [0.55, 0, s * 0.12], R: 0.19, tube: 0.03, radial: 22, tubular: 8 });
    b.torus(fore, 'metal', gold, { p: [s * 0.4, 1.32, 0.455], r: [0.55, 0, s * 0.12], R: 0.2, tube: 0.015, radial: 22, tubular: 6 });
    // hanging sleeve tail
    b.ribbon(fore, 'cloth', cream, {
      points: [
        [s * 0.46, 1.34, 0.36],
        [s * 0.54, 1.1, 0.3],
        [s * 0.56, 0.86, 0.22],
        [s * 0.5, 0.64, 0.14],
      ],
      width: 0.22,
      widthEnd: 0.1,
      grad: mint,
    });
    b.ribbon(fore, 'cloth', team, {
      points: [
        [s * 0.54, 1.3, 0.32],
        [s * 0.6, 1.06, 0.26],
        [s * 0.6, 0.84, 0.18],
        [s * 0.54, 0.64, 0.12],
      ],
      width: 0.055,
      widthEnd: 0.022,
      grad: teamHi,
    });
    // hand hovering over the strings
    b.sphere(hand, 'skin', C.skin, { p: [s * 0.38, 1.3, 0.52], s: [0.075, 0.08, 0.09], ws: 14, hs: 10, grad: C.skinWarm });
    b.sphere(hand, 'skin', C.skin, { p: [s * 0.33, 1.27, 0.57], s: [0.045, 0.05, 0.06], ws: 10, hs: 8, grad: C.skinWarm });
    b.torus(hand, 'metal', gold, { p: [s * 0.39, 1.36, 0.5], r: [1.0, 0, s * 0.2], R: 0.07, tube: 0.02, radial: 16 });
    b.octa(hand, 'teamGlow', '#ffffff', { p: [s * 0.42, 1.34, 0.52], s: [0.024, 0.04, 0.02] });
  }

  /* ------------------------ floating guqin -------------------------- */
  // Body (long along X), tilted so the strings face up toward the viewer and
  // her hands hover above them. `top()` maps a point on the soundboard.
  const gx = 0;
  const gy = 1.18;
  const gz = 0.5;
  const tilt = 0.5;
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  const top = (x: number, yOff: number, zOff: number): Vec3 => [gx + x, gy + yOff * ct - zOff * st, gz + yOff * st + zOff * ct];
  b.box('weapon', 'cloth', wood, { p: [gx, gy, gz], r: [tilt, 0, 0], s: [1.26, 0.1, 0.34], grad: woodDk });
  b.box('weapon', 'cloth', '#e9f5e4', { p: top(0, 0.055, -0.012), r: [tilt, 0, 0], s: [1.16, 0.035, 0.27], grad: '#bfe3d2' });
  // rounded ends
  for (const s of SIDE_SIGNS) {
    b.sphere('weapon', 'cloth', wood, { p: [s * 0.63, gy, gz], r: [tilt, 0, 0], s: [0.07, 0.075, 0.17], ws: 14, hs: 10, grad: woodDk });
    b.sphere('weapon', 'metal', gold, { p: [s * 0.66, gy + 0.02, gz], r: [tilt, 0, 0], s: [0.05, 0.06, 0.12], ws: 12, hs: 8, grad: goldLo });
    // gold rim along the top edge
    b.rod('weapon', 'metal', gold, top(s * 0.58, 0.075, 0.14), top(s * 0.58, 0.075, -0.14), 0.02, 0.02, { radial: 6 });
  }
  // seven glowing strings
  for (let i = 0; i < 7; i++) {
    const z = -0.1 + i * 0.033;
    b.rod('weapon', 'glow', '#ffffff', top(-0.52, 0.085, z), top(0.52, 0.085, z), 0.007, 0.007, { radial: 5 });
  }
  // bridge, tuning pegs & jade inlays
  b.box('weapon', 'metal', goldHi, { p: top(-0.42, 0.09, 0), r: [tilt, 0, 0], s: [0.05, 0.035, 0.26], grad: gold });
  for (let i = 0; i < 7; i++) {
    b.sphere('weapon', 'metal', goldHi, { p: top(0.56, 0.09, -0.1 + i * 0.033), s: [0.022, 0.022, 0.022], ws: 8, hs: 6, grad: gold });
  }
  for (let i = 0; i < 5; i++) {
    b.octa('weapon', 'teamGlow', '#ffffff', { p: top(-0.3 + i * 0.15, 0.09, 0.12), s: [0.022, 0.012, 0.03] });
  }
  b.torus('weapon', 'metal', goldHi, { p: top(0.02, 0.09, -0.02), r: [tilt + Math.PI / 2, 0, 0.6], R: 0.07, tube: 0.018, arc: Math.PI * 1.5, radial: 18, tubular: 6 });
  b.octa('weapon', 'teamGlow', '#ffffff', { p: top(0.02, 0.1, -0.02), s: [0.035, 0.02, 0.05] });
  // tassels at both ends
  for (const s of SIDE_SIGNS) {
    b.ribbon('weapon', 'cloth', team, {
      points: [
        [s * 0.68, gy - 0.02, gz],
        [s * 0.74, gy - 0.2, gz - 0.04],
        [s * 0.72, gy - 0.4, gz - 0.1],
        [s * 0.66, gy - 0.56, gz - 0.14],
      ],
      width: 0.08,
      widthEnd: 0.03,
      grad: teamHi,
    });
    b.sphere('weapon', 'metal', gold, { p: [s * 0.68, gy - 0.02, gz], s: [0.04, 0.04, 0.04], ws: 10, hs: 6, grad: goldLo });
  }

  /* ------------------------------- head ----------------------------- */
  b.cyl('neck', 'skin', C.skinWarm, { p: [0, 1.86, 0.01], rBot: 0.095, rTop: 0.08, h: 0.15, radial: 14, grad: C.skinShadow });
  // choker with jade bead
  b.torus('neck', 'cloth', team, { p: [0, 1.86, 0.01], r: [1.35, 0, 0], R: 0.095, tube: 0.024, radial: 20, tubular: 6 });
  b.octa('neck', 'teamGlow', '#ffffff', { p: [0, 1.81, 0.12], s: [0.03, 0.048, 0.025] });
  b.sphere('head', 'skin', C.skin, { p: [0, 2.08, 0.04], s: [0.205, 0.222, 0.205], ws: 24, hs: 16, grad: C.skinWarm });
  b.sphere('head', 'skin', C.skin, { p: [0, 2.0, 0.075], s: [0.16, 0.12, 0.16], ws: 20, hs: 12, grad: C.skinWarm });
  addHeroFace(b, 'head', {
    head: [0, 2.08, 0.04],
    radius: 0.21,
    skin: C.skin,
    shadow: C.skinShadow,
    eyeSurface: 'cloth',
    eyeColor: '#2f9f7a',
    pupil: '#12261f',
    eyeScale: 1.12,
    browColor: '#5a3a2a',
    browSurface: 'hair',
    lashColor: '#3a2620',
    lip: '#d06a72',
    blush: '#f29aa0',
    style: 'cute',
  });

  // warm brown hair with mint tips
  b.sphere('head', 'hair', hair, { p: [0, 2.17, 0.0], s: [0.232, 0.18, 0.238], ws: 22, hs: 14, grad: '#2e1e18' });
  b.sphere('head', 'hair', hair, { p: [0, 2.08, -0.1], s: [0.215, 0.23, 0.155], ws: 20, hs: 12, grad: '#2e1e18' });
  for (const s of SIDE_SIGNS) {
    b.sphere('head', 'hair', hair, { p: [s * 0.2, 2.06, 0.07], s: [0.042, 0.13, 0.07], ws: 12, hs: 8, grad: hairTip });
    b.ribbon('head', 'hair', hair, {
      points: [
        [s * 0.205, 2.02, 0.08],
        [s * 0.23, 1.84, 0.12],
        [s * 0.215, 1.66, 0.14],
        [s * 0.175, 1.5, 0.12],
      ],
      width: 0.075,
      widthEnd: 0.025,
      grad: hairTip,
    });
    // big round twin buns with team ribbons & gold bells
    b.sphere('head', 'hair', hair, { p: [s * 0.2, 2.34, -0.02], s: [0.135, 0.13, 0.135], ws: 18, hs: 12, grad: '#2e1e18' });
    b.torus('head', 'cloth', team, { p: [s * 0.2, 2.3, -0.02], r: [1.2, 0, s * 0.35], R: 0.13, tube: 0.03, radial: 20, tubular: 8, grad: teamDk });
    b.torus('head', 'metal', gold, { p: [s * 0.2, 2.32, -0.02], r: [1.2, 0, s * 0.35], R: 0.14, tube: 0.016, radial: 20, tubular: 6 });
    b.sphere('head', 'metal', goldHi, { p: [s * 0.28, 2.26, 0.08], s: [0.045, 0.05, 0.045], ws: 10, hs: 8, grad: gold });
    b.octa('head', 'teamGlow', '#ffffff', { p: [s * 0.3, 2.22, 0.1], s: [0.026, 0.042, 0.022] });
    // mint ribbon tails from the buns
    b.ribbon('head', 'cloth', team, {
      points: [
        [s * 0.3, 2.28, -0.06],
        [s * 0.4, 2.12, -0.2],
        [s * 0.42, 1.9, -0.28],
        [s * 0.36, 1.7, -0.28],
      ],
      width: 0.075,
      widthEnd: 0.028,
      grad: teamHi,
    });
    // little flower ornaments
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      b.leaf('head', 'cloth', jadeHi, { p: [s * 0.28 + Math.cos(a) * 0.035, 2.4 + Math.sin(a) * 0.035, 0.06], r: [0.1, 0, a - Math.PI / 2], width: 0.045, height: 0.085, depth: 0.018, grad: jade });
    }
    b.octa('head', 'glow', '#ffffff', { p: [s * 0.28, 2.4, 0.085], s: [0.022, 0.036, 0.018] });
  }
  const bangs: [number, number, number, number][] = [
    [-0.14, 2.22, 0.17, 0.35],
    [-0.05, 2.24, 0.2, 0.12],
    [0.05, 2.24, 0.2, -0.1],
    [0.14, 2.22, 0.17, -0.35],
  ];
  for (const [x, y, z, tilt] of bangs) {
    b.leaf('head', 'hair', hairHi, { p: [x, y, z], r: [0.26, 0, Math.PI + tilt], width: 0.095, height: 0.22, depth: 0.04, grad: hairTip });
  }
  // little gold cloud hairpin
  b.torus('head', 'metal', goldHi, { p: [0, 2.42, 0.1], R: 0.055, tube: 0.018, arc: Math.PI * 1.5, r: [0.2, 0, 0.6], radial: 16, tubular: 6 });
  b.octa('head', 'teamGlow', '#ffffff', { p: [0, 2.42, 0.14], s: [0.03, 0.048, 0.022] });

  // long back hair (two chained segments)
  b.sphere('ponytail1', 'hair', hair, { p: [0, 2.14, -0.16], s: [0.115, 0.115, 0.105], ws: 16, hs: 10, grad: '#2e1e18' });
  b.ribbon('ponytail1', 'hair', hair, {
    points: [
      [0, 2.14, -0.16],
      [0, 2.04, -0.32],
      [0, 1.86, -0.42],
    ],
    width: 0.22,
    widthEnd: 0.18,
    grad: hairTip,
  });
  b.ribbon('ponytail2', 'hair', hair, {
    points: [
      [0, 1.86, -0.42],
      [0, 1.66, -0.46],
      [0, 1.44, -0.42],
      [0, 1.26, -0.34],
    ],
    width: 0.18,
    widthEnd: 0.05,
    grad: '#c8fbe0',
  });
  b.torus('ponytail1', 'cloth', team, { p: [0, 2.1, -0.2], r: [1.25, 0, 0], R: 0.1, tube: 0.026, radial: 18, tubular: 8 });
  b.ribbon('hairBack', 'hair', hair, {
    points: [
      [0, 2.04, -0.16],
      [0.04, 1.86, -0.22],
      [0.02, 1.68, -0.2],
    ],
    width: 0.24,
    widthEnd: 0.1,
    grad: hairTip,
  });

  /* --------------------- cloud halo & foot cloud -------------------- */
  const hy = 2.02;
  const hz = -0.44;
  b.torus('halo', 'metal', gold, { p: [0, hy, hz], R: 0.4, tube: 0.024, radial: 30, tubular: 8, grad: goldLo });
  b.torus('halo', 'glow', '#ffffff', { p: [0, hy, hz + 0.02], R: 0.3, tube: 0.014, radial: 28, tubular: 6 });
  // ruyi cloud swirls around the ring
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    b.torus('halo', 'metal', goldHi, {
      p: [Math.cos(a) * 0.46, hy + Math.sin(a) * 0.46, hz],
      r: [0, 0, a + 0.8],
      R: 0.085,
      tube: 0.028,
      arc: Math.PI * 1.45,
      radial: 18,
      tubular: 6,
    });
    b.sphere('halo', 'glow', '#ffffff', { p: [Math.cos(a) * 0.58, hy + Math.sin(a) * 0.58, hz], s: 0.026, ws: 8, hs: 6 });
  }
  b.octa('halo', 'teamGlow', '#ffffff', { p: [0, hy, hz + 0.03], s: [0.06, 0.09, 0.03] });
  // little cloud under her feet
  for (const [x, z, sc] of [
    [0, 0.06, 1.0],
    [0.3, 0.02, 0.8],
    [-0.3, 0.02, 0.8],
    [0.16, -0.22, 0.7],
    [-0.16, -0.22, 0.7],
    [0.46, -0.1, 0.55],
    [-0.46, -0.1, 0.55],
  ] as [number, number, number][]) {
    b.sphere('cloud', 'cloth', '#fff8ec', { p: [x, 0.1, z], s: [0.22 * sc, 0.09 * sc, 0.18 * sc], ws: 16, hs: 10, grad: '#bfe9d8' });
  }
  b.torus('cloud', 'glow', '#ffffff', { p: [0, 0.05, 0], r: [Math.PI / 2, 0, 0], R: 0.42, tube: 0.016, radial: 28, tubular: 6 });

  /* ----------------------- orbiting musical notes ------------------- */
  const noteOrbits: { node: string; p: [number, number, number]; s: number; team: boolean }[] = [
    { node: 'orbitA', p: [0.76, 1.2, 0.16], s: 1, team: false },
    { node: 'orbitB', p: [-0.74, 1.62, -0.2], s: 0.85, team: true },
    { node: 'orbitC', p: [0.14, 1.94, -0.76], s: 0.9, team: false },
  ];
  for (const o of noteOrbits) {
    const surf = o.team ? 'teamGlow' : 'glow';
    // eighth note: head + stem + flag
    b.sphere(o.node, surf, '#ffffff', { p: [o.p[0] - 0.06 * o.s, o.p[1] - 0.12 * o.s, o.p[2]], s: [0.085 * o.s, 0.065 * o.s, 0.05 * o.s], r: [0, 0, 0.35], ws: 14, hs: 10 });
    b.rod(o.node, surf, '#ffffff', [o.p[0] + 0.01 * o.s, o.p[1] - 0.1 * o.s, o.p[2]], [o.p[0] + 0.01 * o.s, o.p[1] + 0.24 * o.s, o.p[2]], 0.022 * o.s, 0.018 * o.s, { radial: 6 });
    b.leaf(o.node, surf, '#ffffff', { p: [o.p[0] + 0.1 * o.s, o.p[1] + 0.2 * o.s, o.p[2]], r: [0.1, 0, -0.7], width: 0.11 * o.s, height: 0.24 * o.s, depth: 0.025 });
    b.torus(o.node, 'metal', gold, { p: o.p, r: [0.5, 0.3, 0], R: 0.17 * o.s, tube: 0.016, radial: 18, tubular: 6 });
    b.octa(o.node, 'teamGlow', '#ffffff', { p: [o.p[0] + 0.14 * o.s, o.p[1] - 0.14 * o.s, o.p[2] + 0.06], s: [0.028, 0.045, 0.028] });
  }

  // tiny gold star accents
  b.extrude('chest', 'metal', goldHi, { shape: starShape(5, 0.055, 0.024), depth: 0.02, p: [0, 1.52, 0.22] });
  b.octa('chest', 'teamGlow', '#ffffff', { p: [0, 1.52, 0.245], s: [0.024, 0.04, 0.018] });
}
