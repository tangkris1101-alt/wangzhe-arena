/**
 * 后羿 · 半神之弓 — 射落九日的半神射手。
 * 视觉：金橙日曜轻甲 + 白袍、赤金凤凰羽翼披风、金色巨弓、背负箭壶、
 * 高马尾与日轮头冠、环绕的凤羽流火。身高约 2.72。
 */
import type { HeroAssembler } from '../heroParts';
import { starShape } from '../heroParts';
import { addHeroFace, C, SIDE_SIGNS } from './common';

export function buildHouyi(b: HeroAssembler): void {
  const P = b.pal;
  const team = P.teamMain;
  const teamHi = P.teamLight;
  const teamDk = P.teamDark;
  const gold = C.gold;
  const goldHi = C.goldHi;
  const goldLo = C.goldLo;
  const cream = '#f7efe0';
  const creamShade = '#d9c7ac';
  const leather = '#7a4a2c';
  const leatherDk = '#452716';
  const fire = '#ff8a3d';
  const fireHi = '#ffd77a';
  const ember = '#e8542e';
  const crimson = '#b8322f';
  const hair = '#5c2f1e';
  const hairHi = '#8a4a28';
  const hairTip = '#ffb347';

  /* --------------------------- rig joints --------------------------- */
  b.node('body', 'root', [0, 1.22, 0]);
  b.node('spine', 'body', [0, 1.44, 0]);
  b.node('chest', 'spine', [0, 1.66, 0]);
  b.node('neck', 'chest', [0, 2.16, 0]);
  b.node('head', 'neck', [0, 2.28, 0]);
  b.node('upperArmL', 'chest', [0.42, 2.08, 0.02]);
  b.node('forearmL', 'upperArmL', [0.54, 1.7, 0.06]);
  b.node('handL', 'forearmL', [0.62, 1.32, 0.1]);
  b.node('weapon', 'handL', [0.64, 1.32, 0.14]);
  b.node('upperArmR', 'chest', [-0.42, 2.08, 0.02]);
  b.node('forearmR', 'upperArmR', [-0.54, 1.7, 0.06]);
  b.node('handR', 'forearmR', [-0.62, 1.32, 0.1]);
  b.node('thighL', 'body', [0.19, 1.2, 0]);
  b.node('shinL', 'thighL', [0.2, 0.68, 0.02]);
  b.node('footL', 'shinL', [0.21, 0.15, 0.03]);
  b.node('thighR', 'body', [-0.19, 1.2, 0]);
  b.node('shinR', 'thighR', [-0.2, 0.68, 0.02]);
  b.node('footR', 'shinR', [-0.21, 0.15, 0.03]);
  b.node('cape1', 'chest', [0, 2.12, -0.26]);
  b.node('cape2', 'cape1', [0, 1.52, -0.38]);
  b.node('cape3', 'cape2', [0, 0.92, -0.5]);
  b.node('wingL', 'chest', [0.3, 2.12, -0.24]);
  b.node('wingR', 'chest', [-0.3, 2.12, -0.24]);
  b.node('skirtF', 'body', [0, 1.26, 0.2]);
  b.node('skirtB', 'body', [0, 1.26, -0.2]);
  b.node('skirtL', 'body', [0.27, 1.26, 0]);
  b.node('skirtR', 'body', [-0.27, 1.26, 0]);
  b.node('ponytail1', 'head', [0, 2.62, -0.14]);
  b.node('ponytail2', 'ponytail1', [0, 2.3, -0.3]);
  b.node('ponytail3', 'ponytail2', [0, 1.96, -0.36]);
  b.node('hairBack', 'head', [0, 2.42, -0.12]);
  b.node('halo', 'chest', [0, 2.42, -0.52]);
  b.node('orbitA', 'root', [0, 1.5, 0]);
  b.node('orbitB', 'root', [0, 1.5, 0]);
  b.node('orbitC', 'root', [0, 1.5, 0]);

  /* ------------------------------ legs ------------------------------ */
  for (const s of SIDE_SIGNS) {
    const thigh = s === 1 ? 'thighL' : 'thighR';
    const shin = s === 1 ? 'shinL' : 'shinR';
    const foot = s === 1 ? 'footL' : 'footR';
    // cream trousers
    b.rod(thigh, 'cloth', cream, [s * 0.2, 0.76, 0.02], [s * 0.19, 1.2, 0.0], 0.15, 0.19, { radial: 14, grad: creamShade });
    b.rod(shin, 'cloth', cream, [s * 0.205, 0.22, 0.02], [s * 0.2, 0.7, 0.02], 0.115, 0.145, { radial: 12, grad: creamShade });
    // leather thigh wrap + gold sun guard on the left thigh
    b.torus(thigh, 'cloth', leather, { p: [s * 0.2, 0.9, 0.02], r: [Math.PI / 2, 0, s * 0.06], R: 0.175, tube: 0.035, radial: 20, grad: leatherDk });
    b.sphere(thigh, 'metal', gold, { p: [s * 0.2, 1.04, 0.09], s: [0.16, 0.22, 0.15], ws: 18, hs: 12, grad: goldLo });
    b.torus(thigh, 'metal', goldHi, { p: [s * 0.2, 1.04, 0.19], R: 0.085, tube: 0.02, radial: 18, tubular: 6 });
    b.octa(thigh, 'teamGlow', '#ffffff', { p: [s * 0.2, 1.04, 0.235], s: [0.035, 0.055, 0.025] });
    b.leaf(thigh, 'metal', gold, { p: [s * 0.34, 1.14, 0.08], r: [0.05, 0, -s * 0.8], width: 0.11, height: 0.26, depth: 0.04, grad: goldLo });
    // greaves & knee guards
    b.rod(shin, 'metal', gold, [s * 0.205, 0.22, 0.04], [s * 0.2, 0.64, 0.05], 0.12, 0.155, { radial: 16, grad: goldLo, cap: 'both' });
    b.rod(shin, 'cloth', leather, [s * 0.205, 0.24, 0.15], [s * 0.2, 0.6, 0.17], 0.028, 0.034, { radial: 8, grad: leatherDk });
    b.sphere(shin, 'metal', goldHi, { p: [s * 0.2, 0.7, 0.075], s: [0.15, 0.145, 0.165], ws: 18, hs: 10, grad: gold });
    b.torus(shin, 'metal', goldLo, { p: [s * 0.2, 0.69, 0.12], r: [1.05, 0, 0], R: 0.115, tube: 0.026, radial: 18 });
    b.leaf(shin, 'metal', fireHi, { p: [s * 0.27, 0.82, 0.06], r: [0.06, 0, s * 0.55], width: 0.11, height: 0.26, depth: 0.04, grad: gold });
    b.torus(shin, 'metal', gold, { p: [s * 0.205, 0.28, 0.035], r: [Math.PI / 2, 0, 0], R: 0.125, tube: 0.026, radial: 18 });
    // boots
    b.box(foot, 'cloth', leatherDk, { p: [s * 0.21, 0.045, 0.09], s: [0.23, 0.07, 0.46], grad: '#2a160c' });
    b.sphere(foot, 'cloth', leather, { p: [s * 0.21, 0.14, 0.0], s: [0.14, 0.145, 0.17], ws: 16, hs: 10, grad: leatherDk });
    b.sphere(foot, 'metal', gold, { p: [s * 0.21, 0.115, 0.25], s: [0.14, 0.105, 0.23], ws: 18, hs: 10, grad: goldLo });
    b.torus(foot, 'metal', goldHi, { p: [s * 0.21, 0.115, 0.12], r: [Math.PI / 2, 0, 0], R: 0.135, tube: 0.026, s: [1, 1.55, 1], radial: 18 });
    b.leaf(foot, 'metal', fireHi, { p: [s * 0.21, 0.16, 0.43], r: [1.05, 0, 0], width: 0.1, height: 0.19, depth: 0.03, grad: gold });
  }

  /* --------------------------- hips & skirt ------------------------- */
  b.sphere('body', 'cloth', cream, { p: [0, 1.26, 0.0], s: [0.33, 0.25, 0.26], ws: 20, hs: 12, grad: creamShade });
  b.torus('body', 'cloth', leather, { p: [0, 1.36, 0.01], r: [Math.PI / 2, 0, 0], R: 0.335, tube: 0.055, radial: 26, tubular: 8, grad: leatherDk });
  b.torus('body', 'metal', gold, { p: [0, 1.4, 0.01], r: [Math.PI / 2, 0, 0], R: 0.345, tube: 0.026, radial: 26, tubular: 6 });
  b.sphere('body', 'metal', gold, { p: [0, 1.38, 0.33], s: [0.13, 0.12, 0.055], ws: 16, hs: 8 });
  b.extrude('body', 'metal', goldHi, { shape: starShape(8, 0.17, 0.075), depth: 0.045, p: [0, 1.38, 0.36] });
  b.octa('body', 'teamGlow', '#ffffff', { p: [0, 1.38, 0.41], s: [0.06, 0.095, 0.04] });
  // team sash tails at the left hip
  b.ribbon('body', 'cloth', team, {
    points: [
      [0.3, 1.36, 0.14],
      [0.4, 1.14, 0.18],
      [0.44, 0.9, 0.14],
      [0.38, 0.68, 0.06],
    ],
    width: 0.14,
    widthEnd: 0.05,
    grad: teamHi,
  });
  for (const s of SIDE_SIGNS) {
    // layered leather + gold hip plates
    b.sphere('body', 'cloth', leather, { p: [s * 0.36, 1.22, 0.05], s: [0.1, 0.22, 0.24], r: [0, 0, -s * 0.12], ws: 16, hs: 10, grad: leatherDk });
    b.sphere('body', 'metal', gold, { p: [s * 0.41, 1.06, 0.06], s: [0.08, 0.18, 0.21], r: [0, 0, -s * 0.22], ws: 16, hs: 10, grad: goldLo });
    b.rod('body', 'metal', goldHi, [s * 0.38, 0.94, 0.24], [s * 0.4, 0.98, 0.0], 0.026, 0.03, { radial: 8 });
    for (let k = 0; k < 2; k++) {
      b.sphere('body', 'metal', goldHi, { p: [s * (0.42 + k * 0.004), 1.24 - k * 0.12, 0.2], s: 0.032, ws: 8, hs: 6, grad: gold });
    }
  }
  // flame tabard (front & back) + side cloth
  b.cape('skirtF', 'cloth', fire, {
    p: [0, 1.38, 0.28],
    r: [-0.08, 0, 0],
    width: 0.38,
    height: 0.76,
    seg: 8,
    wave: 0.03,
    flare: 0.1,
    point: 0.18,
    folds: 2,
    foldDepth: 0.03,
    grad: ember,
    trim: gold,
    trimSize: 0.12,
  });
  b.extrude('skirtF', 'metal', goldHi, { shape: starShape(8, 0.11, 0.05), depth: 0.03, p: [0, 1.1, 0.37], r: [0.07, 0, 0] });
  b.octa('skirtF', 'teamGlow', '#ffffff', { p: [0, 1.1, 0.4], s: [0.042, 0.066, 0.025] });
  b.cape('skirtB', 'cloth', fire, {
    p: [0, 1.38, -0.26],
    r: [0.1, 0, 0],
    width: 0.5,
    height: 0.86,
    seg: 8,
    wave: 0.04,
    flare: 0.16,
    point: 0.22,
    folds: 3,
    foldDepth: 0.04,
    grad: ember,
    trim: gold,
    trimSize: 0.1,
  });
  b.cape('skirtL', 'cloth', cream, {
    p: [0.29, 1.36, 0.0],
    r: [0, 1.0, -0.14],
    width: 0.3,
    height: 0.6,
    seg: 6,
    wave: 0.04,
    flare: 0.14,
    point: 0.12,
    folds: 2,
    foldDepth: 0.03,
    grad: creamShade,
    trim: team,
    trimSize: 0.12,
  });
  b.cape('skirtR', 'cloth', cream, {
    p: [-0.29, 1.36, 0.0],
    r: [0, -1.0, 0.14],
    width: 0.3,
    height: 0.6,
    seg: 6,
    wave: 0.04,
    flare: 0.14,
    point: 0.12,
    folds: 2,
    foldDepth: 0.03,
    grad: creamShade,
    trim: team,
    trimSize: 0.12,
  });

  /* ------------------------------ torso ----------------------------- */
  b.sphere('spine', 'cloth', cream, { p: [0, 1.58, 0.02], s: [0.29, 0.26, 0.22], ws: 18, hs: 10, grad: creamShade });
  b.sphere('chest', 'cloth', cream, { p: [0, 1.88, 0.03], s: [0.35, 0.31, 0.24], ws: 22, hs: 14, grad: creamShade });
  // V-neck collar
  b.rod('chest', 'cloth', team, [0.16, 2.12, 0.13], [0.0, 1.86, 0.25], 0.036, 0.03, { radial: 8, grad: teamDk });
  b.rod('chest', 'cloth', team, [-0.16, 2.12, 0.13], [0.0, 1.86, 0.25], 0.036, 0.03, { radial: 8, grad: teamDk });
  b.rod('chest', 'metal', gold, [0.2, 2.14, 0.15], [0.0, 1.84, 0.275], 0.02, 0.022, { radial: 6 });
  b.rod('chest', 'metal', gold, [-0.2, 2.14, 0.15], [0.0, 1.84, 0.275], 0.02, 0.022, { radial: 6 });
  // sun-gold breastplate over the left chest
  b.sphere('chest', 'metal', gold, { p: [0.15, 1.98, 0.22], s: [0.21, 0.19, 0.13], ws: 20, hs: 12, grad: goldLo });
  b.sphere('chest', 'metal', goldHi, { p: [0.15, 2.04, 0.28], s: [0.15, 0.1, 0.07], ws: 16, hs: 10, grad: gold });
  b.extrude('chest', 'metal', goldHi, { shape: starShape(8, 0.15, 0.066), depth: 0.04, p: [0.15, 1.99, 0.34] });
  b.octa('chest', 'teamGlow', '#ffffff', { p: [0.15, 1.99, 0.39], s: [0.055, 0.085, 0.035] });
  // leather strap across the right chest
  b.ribbon('chest', 'cloth', leather, {
    points: [
      [-0.32, 2.14, 0.12],
      [-0.2, 2.02, 0.25],
      [-0.02, 1.86, 0.29],
      [0.16, 1.7, 0.24],
      [0.3, 1.56, 0.14],
    ],
    width: 0.11,
    widthEnd: 0.09,
    grad: leatherDk,
    ref: [0, 0, 1],
  });
  b.sphere('chest', 'metal', gold, { p: [-0.08, 1.9, 0.31], s: [0.06, 0.06, 0.035], ws: 10, hs: 6 });
  b.octa('chest', 'teamGlow', '#ffffff', { p: [-0.08, 1.9, 0.34], s: [0.032, 0.05, 0.022] });
  // gold cloud embroidery on the right side
  b.torus('chest', 'metal', gold, { p: [-0.2, 1.78, 0.25], R: 0.07, tube: 0.018, arc: Math.PI * 1.5, r: [0, 0, 0.7], radial: 16, tubular: 6 });
  b.torus('chest', 'metal', goldHi, { p: [-0.14, 1.72, 0.25], R: 0.045, tube: 0.014, arc: Math.PI * 1.4, r: [0, 0, 2.5], radial: 14, tubular: 6 });
  // gorget
  b.cyl('chest', 'metal', gold, { p: [0, 2.21, 0.01], rBot: 0.22, rTop: 0.165, h: 0.14, radial: 20, grad: goldLo });
  b.torus('chest', 'metal', goldHi, { p: [0, 2.28, 0.01], r: [Math.PI / 2, 0, 0], R: 0.17, tube: 0.028, radial: 24 });
  // backplate
  b.sphere('chest', 'metal', gold, { p: [0, 1.92, -0.12], s: [0.34, 0.3, 0.19], ws: 20, hs: 12, grad: goldLo });
  b.rod('chest', 'metal', goldHi, [0, 1.74, -0.28], [0, 2.2, -0.25], 0.03, 0.042, { radial: 8 });

  /* ----------------------------- pauldrons -------------------------- */
  // left (bow) shoulder: radiant sun pauldron
  b.sphere('chest', 'cloth', cream, { p: [0.44, 2.06, 0.0], s: [0.21, 0.18, 0.23], ws: 14, hs: 10 });
  b.sphere('chest', 'metal', goldHi, { p: [0.54, 2.16, 0.02], s: [0.26, 0.2, 0.28], r: [0, 0, -0.28], ws: 22, hs: 14, grad: gold });
  b.sphere('chest', 'metal', gold, { p: [0.63, 2.02, 0.02], s: [0.2, 0.13, 0.25], r: [0, 0, -0.42], ws: 18, hs: 10, grad: goldLo });
  b.torus('chest', 'metal', goldHi, { p: [0.55, 2.09, 0.02], r: [1.22, 0, -0.3], R: 0.25, tube: 0.032, radial: 24, tubular: 8 });
  for (let i = 0; i < 5; i++) {
    const a = 0.25 + i * 0.42;
    b.leaf('chest', 'metal', i % 2 === 0 ? fireHi : gold, {
      p: [0.56 + Math.cos(a) * 0.3, 2.2 + Math.sin(a) * 0.26, 0.0],
      r: [0.1, 0, a - Math.PI / 2 - 0.2],
      width: 0.11,
      height: 0.32,
      depth: 0.04,
      grad: i % 2 === 0 ? gold : goldLo,
    });
  }
  b.octa('chest', 'teamGlow', '#ffffff', { p: [0.6, 2.12, 0.23], s: [0.055, 0.085, 0.035] });
  // right shoulder: leather guard with gold ring
  b.sphere('chest', 'cloth', cream, { p: [-0.44, 2.06, 0.0], s: [0.2, 0.17, 0.22], ws: 14, hs: 10 });
  b.sphere('chest', 'cloth', leather, { p: [-0.52, 2.14, 0.02], s: [0.21, 0.15, 0.24], r: [0, 0, 0.3], ws: 18, hs: 10, grad: leatherDk });
  b.torus('chest', 'metal', gold, { p: [-0.52, 2.08, 0.02], r: [1.25, 0, 0.3], R: 0.2, tube: 0.03, radial: 20, tubular: 8 });
  b.leaf('chest', 'metal', gold, { p: [-0.6, 2.3, -0.02], r: [0.1, 0, 0.55], width: 0.12, height: 0.26, depth: 0.04, grad: goldLo });
  b.octa('chest', 'teamGlow', '#ffffff', { p: [-0.52, 2.12, 0.2], s: [0.04, 0.06, 0.028] });

  /* -------------------- phoenix-wing cape & wings ------------------- */
  b.cape('cape1', 'cloth', fireHi, {
    p: [0, 2.12, -0.27],
    r: [0.16, 0, 0],
    width: 0.8,
    height: 0.64,
    seg: 10,
    wave: 0.08,
    flare: 0.14,
    point: 0.1,
    folds: 3,
    foldDepth: 0.05,
    grad: fire,
    trim: gold,
    trimSize: 0.08,
  });
  b.cape('cape2', 'cloth', fire, {
    p: [0, 1.52, -0.39],
    r: [0.2, 0, 0],
    width: 0.94,
    height: 0.64,
    seg: 10,
    wave: 0.1,
    flare: 0.18,
    point: 0.18,
    folds: 3,
    foldDepth: 0.06,
    grad: ember,
    trim: gold,
    trimSize: 0.08,
  });
  b.cape('cape3', 'cloth', ember, {
    p: [0, 0.92, -0.5],
    r: [0.24, 0, 0],
    width: 0.86,
    height: 0.56,
    seg: 10,
    wave: 0.12,
    flare: 0.22,
    point: 0.32,
    folds: 3,
    foldDepth: 0.07,
    grad: crimson,
    trim: gold,
    trimSize: 0.08,
  });
  // phoenix eye crest on the cape
  b.torus('cape1', 'metal', goldHi, { p: [0, 1.88, -0.42], R: 0.12, tube: 0.028, arc: Math.PI * 1.5, r: [0.16, Math.PI, 0.5], radial: 20, tubular: 6 });
  b.octa('cape1', 'glow', '#ffffff', { p: [0, 1.88, -0.45], s: [0.045, 0.07, 0.025], r: [0.16, 0, 0] });

  // wings: layered phoenix feathers fanning from the shoulder blades
  const wingFeathers: [number, number, number, string, string, number][] = [
    [0.12, 0.98, 0.2, fireHi, fire, -0.05],
    [0.4, 1.04, 0.2, '#ffc45e', '#f26a2e', -0.04],
    [0.68, 0.96, 0.19, fire, ember, -0.03],
    [0.96, 0.86, 0.18, '#ff9a3d', crimson, -0.02],
    [1.24, 0.74, 0.16, fire, '#b02a3a', -0.01],
    [1.5, 0.6, 0.14, fireHi, ember, 0.0],
  ];
  const coverts: [number, number, number, string, string][] = [
    [0.28, 0.46, 0.15, goldHi, gold],
    [0.62, 0.48, 0.15, fireHi, gold],
    [0.96, 0.44, 0.14, fireHi, fire],
    [1.28, 0.38, 0.12, goldHi, gold],
  ];
  for (const s of SIDE_SIGNS) {
    const node = s === 1 ? 'wingL' : 'wingR';
    const px = s * 0.3;
    for (const [a, len, w, cTop, cBot, zOff] of wingFeathers) {
      const cx = px + s * Math.cos(a) * len * 0.5;
      const cy = 2.12 + Math.sin(a) * len * 0.5;
      b.leaf(node, 'cloth', cTop, {
        p: [cx, cy, -0.24 + zOff],
        r: [0.22, 0, s * (a - Math.PI / 2)],
        width: w,
        height: len,
        depth: 0.04,
        grad: cBot,
      });
      // glowing quill tip
      b.octa(node, 'glow', '#ffffff', {
        p: [px + s * Math.cos(a) * (len + 0.02), 2.12 + Math.sin(a) * (len + 0.02), -0.24 + zOff],
        s: [0.028, 0.05, 0.02],
        r: [0, 0, s * (a - Math.PI / 2)],
      });
    }
    for (const [a, len, w, cTop, cBot] of coverts) {
      const cx = px + s * Math.cos(a) * len * 0.5;
      const cy = 2.12 + Math.sin(a) * len * 0.5;
      b.leaf(node, 'cloth', cTop, {
        p: [cx, cy, -0.17],
        r: [0.22, 0, s * (a - Math.PI / 2)],
        width: w,
        height: len,
        depth: 0.045,
        grad: cBot,
      });
    }
    b.sphere(node, 'metal', gold, { p: [px, 2.12, -0.22], s: [0.1, 0.1, 0.08], ws: 14, hs: 8, grad: goldLo });
    b.octa(node, 'teamGlow', '#ffffff', { p: [px, 2.12, -0.16], s: [0.045, 0.07, 0.03] });
  }

  /* --------------------------- sun halo ----------------------------- */
  const hy = 2.42;
  const hz = -0.52;
  b.torus('halo', 'metal', gold, { p: [0, hy, hz], R: 0.34, tube: 0.024, radial: 28, tubular: 8, grad: goldLo });
  b.torus('halo', 'glow', '#ffffff', { p: [0, hy, hz + 0.02], R: 0.27, tube: 0.012, radial: 26, tubular: 6 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const long = i % 2 === 0;
    const r0 = 0.37;
    const r1 = long ? 0.54 : 0.46;
    b.rod('halo', 'metal', goldHi, [Math.cos(a) * r0, hy + Math.sin(a) * r0, hz], [Math.cos(a) * r1, hy + Math.sin(a) * r1, hz], long ? 0.026 : 0.02, 0.007, { radial: 6, grad: gold });
    if (long) b.sphere('halo', 'glow', '#ffffff', { p: [Math.cos(a) * (r1 + 0.03), hy + Math.sin(a) * (r1 + 0.03), hz], s: 0.024, ws: 8, hs: 6 });
  }
  b.octa('halo', 'teamGlow', '#ffffff', { p: [0, hy, hz + 0.03], s: [0.06, 0.09, 0.03] });

  /* ------------------------------- arms ----------------------------- */
  for (const s of SIDE_SIGNS) {
    const upper = s === 1 ? 'upperArmL' : 'upperArmR';
    const fore = s === 1 ? 'forearmL' : 'forearmR';
    const hand = s === 1 ? 'handL' : 'handR';
    b.rod(upper, 'cloth', cream, [s * 0.42, 2.06, 0.02], [s * 0.54, 1.71, 0.06], 0.14, 0.115, { radial: 14, grad: creamShade });
    b.sphere(upper, 'metal', gold, { p: [s * 0.5, 1.92, 0.03], s: [0.135, 0.17, 0.15], ws: 16, hs: 10, grad: goldLo });
    b.torus(upper, 'metal', goldHi, { p: [s * 0.52, 1.82, 0.045], r: [Math.PI / 2 - 0.2, 0, s * 0.36], R: 0.125, tube: 0.024, radial: 18 });
    b.sphere(upper, 'cloth', leather, { p: [s * 0.54, 1.72, 0.055], s: [0.115, 0.115, 0.13], ws: 14, hs: 8, grad: leatherDk });
    // bracer
    b.rod(fore, 'cloth', cream, [s * 0.54, 1.7, 0.06], [s * 0.62, 1.36, 0.1], 0.11, 0.09, { radial: 12, grad: creamShade });
    b.rod(fore, 'metal', gold, [s * 0.545, 1.69, 0.06], [s * 0.62, 1.38, 0.1], 0.13, 0.105, { radial: 16, grad: goldLo, cap: 'both' });
    b.sphere(fore, 'metal', goldHi, { p: [s * 0.62, 1.55, 0.075], s: [0.08, 0.17, 0.13], r: [0, 0, s * 0.16], ws: 14, hs: 10, grad: gold });
    b.torus(fore, 'metal', goldHi, { p: [s * 0.62, 1.4, 0.1], r: [Math.PI / 2 - 0.15, 0, s * 0.24], R: 0.105, tube: 0.024, radial: 18 });
    b.octa(fore, 'teamGlow', '#ffffff', { p: [s * 0.67, 1.56, 0.13], s: [0.028, 0.048, 0.022] });
    b.leaf(fore, 'metal', fireHi, { p: [s * 0.68, 1.72, 0.05], r: [0.2, 0, -s * 0.9], width: 0.09, height: 0.24, depth: 0.035, grad: gold });
    // hand
    b.sphere(hand, 'skin', C.skin, { p: [s * 0.63, 1.28, 0.12], s: [0.085, 0.105, 0.095], ws: 14, hs: 10, grad: C.skinWarm });
    b.sphere(hand, 'skin', C.skin, { p: [s * 0.6, 1.2, 0.16], s: [0.05, 0.07, 0.06], ws: 10, hs: 8, grad: C.skinWarm });
    b.torus(hand, 'cloth', leather, { p: [s * 0.63, 1.36, 0.11], r: [Math.PI / 2 - 0.2, 0, s * 0.25], R: 0.082, tube: 0.022, radial: 16, grad: leatherDk });
  }

  /* --------------------------- golden bow --------------------------- */
  // authored in the left hand, upright; the weapon node counter-rotates in attackBow.
  const bx = 0.82;
  const bz = 0.3;
  const limbPts: [number, number][] = [
    [0.36, 0.78],
    [0.5, 0.86],
    [0.7, 0.9],
    [0.94, 0.86],
    [1.16, 0.88],
    [1.36, 0.82],
    [1.5, 0.8],
    [1.66, 0.86],
    [1.86, 0.9],
    [2.08, 0.88],
    [2.22, 0.8],
  ];
  // lower limb (mirror of upper around y = 1.32)
  for (let i = 0; i < limbPts.length - 1; i++) {
    const [y0, x0] = limbPts[i];
    const [y1, x1] = limbPts[i + 1];
    const yA = 1.32 - (y0 - 1.32) * 1.0;
    const yB = 1.32 - (y1 - 1.32) * 1.0;
    b.rod('weapon', 'metal', i < 2 ? goldHi : gold, [bx + (x0 - 0.8), yA, bz], [bx + (x1 - 0.8), yB, bz], 0.036, 0.03, { radial: 10, grad: goldLo });
    b.rod('weapon', 'metal', i < 2 ? goldHi : gold, [bx + (x0 - 0.8), y0, bz], [bx + (x1 - 0.8), y1, bz], 0.036, 0.03, { radial: 10, grad: goldLo });
  }
  // grip
  b.rod('weapon', 'cloth', leather, [bx, 1.16, bz], [bx, 1.48, bz], 0.055, 0.055, { radial: 12, grad: leatherDk, cap: 'both' });
  for (const y of [1.2, 1.32, 1.44]) {
    b.torus('weapon', 'metal', goldHi, { p: [bx, y, bz], r: [Math.PI / 2, 0, 0], R: 0.058, tube: 0.014, radial: 16, tubular: 6 });
  }
  // string
  b.rod('weapon', 'cloth', '#f6ecd8', [bx + 0.02, 0.36, bz], [bx + 0.02, 2.28, bz], 0.009, 0.009, { radial: 6 });
  // sun disc ornament at the upper limb
  b.torus('weapon', 'metal', goldHi, { p: [bx + 0.14, 1.98, bz + 0.02], R: 0.13, tube: 0.026, radial: 22, tubular: 8 });
  b.extrude('weapon', 'metal', gold, { shape: starShape(8, 0.16, 0.07), depth: 0.035, p: [bx + 0.14, 1.98, bz + 0.02] });
  b.octa('weapon', 'teamGlow', '#ffffff', { p: [bx + 0.14, 1.98, bz + 0.06], s: [0.05, 0.075, 0.03] });
  // limb tip ornaments + ribbons
  for (const [y, dir] of [
    [2.26, 1],
    [0.38, -1],
  ] as [number, number][]) {
    b.sphere('weapon', 'metal', goldHi, { p: [bx + 0.02, y, bz], s: [0.05, 0.06, 0.05], ws: 12, hs: 8, grad: gold });
    b.octa('weapon', 'glow', '#ffffff', { p: [bx + 0.02, y + dir * 0.06, bz], s: [0.03, 0.055, 0.03] });
    b.ribbon('weapon', 'cloth', team, {
      points: [
        [bx + 0.02, y, bz],
        [bx + 0.1, y + dir * 0.16, bz - 0.08],
        [bx + 0.2, y + dir * 0.26, bz - 0.2],
        [bx + 0.24, y + dir * 0.24, bz - 0.34],
      ],
      width: 0.08,
      widthEnd: 0.03,
      grad: teamHi,
    });
  }
  // glowing arrow nocked on the string (visual flourish)
  b.rod('weapon', 'glow', '#ffffff', [bx + 0.02, 1.32, bz + 0.02], [bx + 0.02, 1.32, bz + 0.62], 0.014, 0.01, { radial: 6 });
  b.leaf('weapon', 'metal', goldHi, { p: [bx + 0.02, 1.32, bz + 0.68], r: [Math.PI / 2, 0, 0], width: 0.07, height: 0.16, depth: 0.025, grad: gold });
  b.octa('weapon', 'teamGlow', '#ffffff', { p: [bx + 0.02, 1.32, bz + 0.76], s: [0.035, 0.035, 0.06] });

  /* ------------------------------ quiver ---------------------------- */
  b.cyl('chest', 'cloth', leather, { p: [-0.27, 1.92, -0.34], r: [0.28, 0, -0.32], rBot: 0.085, rTop: 0.11, h: 0.62, radial: 14, grad: leatherDk });
  b.torus('chest', 'metal', gold, { p: [-0.33, 2.2, -0.38], r: [0.28 + Math.PI / 2, 0, -0.32], R: 0.11, tube: 0.026, radial: 18 });
  b.torus('chest', 'metal', gold, { p: [-0.21, 1.66, -0.29], r: [0.28 + Math.PI / 2, 0, -0.32], R: 0.085, tube: 0.022, radial: 18 });
  b.ribbon('chest', 'cloth', team, {
    points: [
      [-0.34, 2.16, -0.4],
      [-0.44, 1.94, -0.46],
      [-0.46, 1.68, -0.44],
      [-0.4, 1.46, -0.38],
    ],
    width: 0.1,
    widthEnd: 0.035,
    grad: teamHi,
  });
  for (let i = 0; i < 4; i++) {
    const ox = -0.36 + i * 0.055;
    const oy = 2.2 + (i % 2) * 0.04;
    b.rod('chest', 'cloth', '#d9c7a4', [ox, oy, -0.38], [ox - 0.02, oy + 0.34, -0.46], 0.014, 0.014, { radial: 6 });
    b.leaf('chest', 'cloth', i % 2 === 0 ? fire : team, { p: [ox - 0.02, oy + 0.36, -0.46], r: [0.25, 0, 0.2 + i * 0.1], width: 0.07, height: 0.17, depth: 0.025, grad: i % 2 === 0 ? ember : teamDk });
    b.sphere('chest', 'metal', goldHi, { p: [ox - 0.02, oy + 0.46, -0.48], s: 0.026, ws: 8, hs: 6 });
  }

  /* ------------------------------- head ----------------------------- */
  b.cyl('neck', 'skin', C.skinWarm, { p: [0, 2.23, 0.01], rBot: 0.13, rTop: 0.11, h: 0.18, radial: 16, grad: C.skinShadow });
  b.sphere('head', 'skin', C.skin, { p: [0, 2.48, 0.04], s: [0.212, 0.238, 0.218], ws: 24, hs: 16, grad: C.skinWarm });
  b.sphere('head', 'skin', C.skin, { p: [0, 2.395, 0.08], s: [0.165, 0.13, 0.17], ws: 20, hs: 12, grad: C.skinWarm });
  addHeroFace(b, 'head', {
    head: [0, 2.48, 0.04],
    radius: 0.218,
    skin: C.skin,
    shadow: C.skinShadow,
    eyeSurface: 'cloth',
    eyeColor: '#c9822a',
    pupil: '#2a160c',
    eyeScale: 0.98,
    browColor: '#3a2014',
    browSurface: 'hair',
    lashColor: '#2a160c',
    lip: '#a85652',
    style: 'hero',
  });

  // auburn hair with flame-gold tips
  b.sphere('head', 'hair', hair, { p: [0, 2.57, 0.0], s: [0.238, 0.18, 0.245], ws: 22, hs: 14, grad: '#3a1c10' });
  b.sphere('head', 'hair', hair, { p: [0, 2.47, -0.1], s: [0.22, 0.24, 0.16], ws: 20, hs: 12, grad: '#3a1c10' });
  for (const s of SIDE_SIGNS) {
    b.sphere('head', 'hair', hair, { p: [s * 0.205, 2.45, 0.07], s: [0.042, 0.13, 0.07], ws: 12, hs: 8, grad: hairTip });
    b.ribbon('head', 'hair', hair, {
      points: [
        [s * 0.21, 2.41, 0.08],
        [s * 0.235, 2.23, 0.12],
        [s * 0.22, 2.03, 0.14],
        [s * 0.18, 1.85, 0.12],
      ],
      width: 0.075,
      widthEnd: 0.025,
      grad: hairTip,
    });
  }
  const bangs: [number, number, number, number][] = [
    [-0.15, 2.63, 0.175, 0.35],
    [-0.055, 2.65, 0.21, 0.12],
    [0.05, 2.65, 0.21, -0.1],
    [0.15, 2.63, 0.175, -0.35],
  ];
  for (const [x, y, z, tilt] of bangs) {
    b.leaf('head', 'hair', hairHi, { p: [x, y, z], r: [0.26, 0, Math.PI + tilt], width: 0.1, height: 0.23, depth: 0.04, grad: hairTip });
  }
  // golden sun circlet with a flame feather
  b.torus('head', 'metal', gold, { p: [0, 2.69, 0.02], r: [1.3, 0, 0], R: 0.232, tube: 0.026, radial: 28, tubular: 8, grad: goldLo });
  b.extrude('head', 'metal', goldHi, { shape: starShape(8, 0.12, 0.05), depth: 0.04, p: [0, 2.79, 0.16], r: [0.15, 0, 0] });
  b.octa('head', 'teamGlow', '#ffffff', { p: [0, 2.79, 0.205], s: [0.045, 0.075, 0.03] });
  b.leaf('head', 'metal', fireHi, { p: [0.2, 2.86, 0.02], r: [0.2, 0, -0.85], width: 0.12, height: 0.36, depth: 0.04, grad: ember });
  b.leaf('head', 'metal', gold, { p: [-0.19, 2.84, 0.02], r: [0.2, 0, 0.8], width: 0.1, height: 0.3, depth: 0.04, grad: goldLo });
  // team headband tails
  b.ribbon('head', 'cloth', team, {
    points: [
      [0.15, 2.66, -0.14],
      [0.28, 2.5, -0.32],
      [0.34, 2.24, -0.44],
      [0.3, 1.98, -0.46],
    ],
    width: 0.085,
    widthEnd: 0.03,
    grad: teamHi,
  });
  b.ribbon('head', 'cloth', team, {
    points: [
      [-0.13, 2.66, -0.14],
      [-0.24, 2.52, -0.34],
      [-0.28, 2.28, -0.46],
      [-0.22, 2.04, -0.48],
    ],
    width: 0.08,
    widthEnd: 0.03,
    grad: teamHi,
  });

  // high ponytail
  b.sphere('ponytail1', 'hair', hair, { p: [0, 2.66, -0.16], s: [0.115, 0.12, 0.115], ws: 16, hs: 10, grad: '#3a1c10' });
  b.ribbon('ponytail1', 'hair', hair, {
    points: [
      [0, 2.66, -0.16],
      [0, 2.74, -0.36],
      [0, 2.62, -0.52],
    ],
    width: 0.19,
    widthEnd: 0.15,
    grad: hairTip,
  });
  b.torus('ponytail1', 'metal', gold, { p: [0, 2.64, -0.2], r: [1.25, 0, 0], R: 0.105, tube: 0.028, radial: 18, tubular: 8 });
  b.ribbon('ponytail2', 'hair', hair, {
    points: [
      [0, 2.62, -0.52],
      [0, 2.38, -0.62],
      [0, 2.1, -0.6],
    ],
    width: 0.15,
    widthEnd: 0.11,
    grad: hairTip,
  });
  b.sphere('ponytail2', 'hair', hair, { p: [0, 2.1, -0.6], s: [0.075, 0.1, 0.075], ws: 12, hs: 8, grad: hairTip });
  b.ribbon('ponytail3', 'hair', hair, {
    points: [
      [0, 2.1, -0.6],
      [0, 1.82, -0.54],
      [0, 1.56, -0.42],
    ],
    width: 0.11,
    widthEnd: 0.03,
    grad: '#ffe7a8',
  });
  b.ribbon('hairBack', 'hair', hair, {
    points: [
      [0, 2.52, -0.16],
      [0.04, 2.32, -0.22],
      [0.02, 2.12, -0.2],
    ],
    width: 0.24,
    widthEnd: 0.1,
    grad: hairTip,
  });

  /* --------------------- orbiting phoenix feathers ------------------ */
  const orbitFeathers: { node: string; p: [number, number, number]; rz: number; len: number; glow: boolean }[] = [
    { node: 'orbitA', p: [0.86, 1.28, 0.16], rz: -0.5, len: 0.62, glow: false },
    { node: 'orbitB', p: [-0.82, 1.86, -0.2], rz: 0.55, len: 0.56, glow: false },
    { node: 'orbitC', p: [0.1, 2.2, -0.86], rz: 0.1, len: 0.5, glow: true },
  ];
  for (const f of orbitFeathers) {
    if (f.glow) {
      b.octa(f.node, 'glow', '#ffffff', { p: f.p, s: [0.085, 0.14, 0.085] });
      b.torus(f.node, 'metal', gold, { p: f.p, r: [0.4, 0.3, 0], R: 0.13, tube: 0.018, radial: 18, tubular: 6 });
      b.torus(f.node, 'glow', '#ffffff', { p: f.p, r: [1.2, 0.2, 0.4], R: 0.19, tube: 0.012, arc: Math.PI * 1.3, radial: 18, tubular: 6 });
    } else {
      b.leaf(f.node, 'cloth', fireHi, { p: f.p, r: [0.2, 0, f.rz], width: 0.16, height: f.len, depth: 0.035, grad: ember });
      b.octa(f.node, 'glow', '#ffffff', { p: [f.p[0] + Math.sin(-f.rz) * f.len * 0.5, f.p[1] + Math.cos(f.rz) * f.len * 0.5, f.p[2]], s: [0.035, 0.06, 0.03] });
      b.octa(f.node, 'teamGlow', '#ffffff', { p: [f.p[0], f.p[1] - f.len * 0.45, f.p[2]], s: [0.035, 0.055, 0.03] });
    }
  }
}
