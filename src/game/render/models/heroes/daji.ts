/**
 * 妲己 · 魅惑之狐 — 青丘狐族的少女。
 * 视觉：紫粉渐变和风短裙 + 宽袖、巨大狐耳、五条蓬松狐尾（紫→奶白→粉尖）、
 * 折扇、狐火灵珠环绕、队色大蝴蝶结与腰带。身高约 2.42。
 */
import type { HeroAssembler, Vec3 } from '../heroParts';
import { fanShape, starShape } from '../heroParts';
import { addHeroFace, C, mixHex, SIDE_SIGNS } from './common';

/** Fluffy fox tail: a chain of overlapping ellipsoids along a curve. */
function addTail(
  b: HeroAssembler,
  node: string,
  pts: Vec3[],
  radii: number[],
  colors: [string, string][],
): void {
  // Catmull-Rom resample the control curve so the overlapping puffs read as one
  // smooth, fluffy tail instead of separate beads.
  const samples: Vec3[] = [];
  const sub = 2;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let k = 0; k < sub; k++) {
      const t = k / sub;
      const t2 = t * t;
      const t3 = t2 * t;
      const out: Vec3 = [0, 0, 0];
      for (let d = 0; d < 3; d++) {
        out[d] =
          0.5 *
          (2 * p1[d] +
            (-p0[d] + p2[d]) * t +
            (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 +
            (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3);
      }
      samples.push(out);
    }
  }
  samples.push(pts[pts.length - 1]);
  const m = samples.length;
  for (let i = 0; i < m; i++) {
    const p = samples[i];
    const next = samples[Math.min(m - 1, i + 1)];
    const prev = samples[Math.max(0, i - 1)];
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const dz = next[2] - prev[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const tt = i / (m - 1);
    const rf = tt * (radii.length - 1);
    const ri = Math.min(radii.length - 2, Math.floor(rf));
    const r = radii[ri] + (radii[ri + 1] - radii[ri]) * (rf - ri);
    const cf = tt * (colors.length - 1);
    const ci = Math.min(colors.length - 2, Math.floor(cf));
    const ck = cf - ci;
    const top = mixHex(colors[ci][0], colors[ci + 1][0], ck);
    const bottom = mixHex(colors[ci][1], colors[ci + 1][1], ck);
    // stretch the ellipsoid along the tail direction
    const rx = r * 1.05;
    const ry = r * 1.5;
    const rz = r * 1.05;
    const yaw = Math.atan2(dx, dz);
    const pitch = -Math.asin(Math.max(-1, Math.min(1, dy / len)));
    b.sphere(node, 'cloth', top, {
      p,
      r: [pitch, yaw, 0],
      s: [rx, ry, rz],
      ws: 16,
      hs: 10,
      grad: bottom,
    });
  }
}

export function buildDaji(b: HeroAssembler): void {
  const P = b.pal;
  const team = P.teamMain;
  const teamHi = P.teamLight;
  const teamDk = P.teamDark;
  const gold = C.gold;
  const goldHi = C.goldHi;
  const goldLo = C.goldLo;
  const purple = '#7b4fc9';
  const purpleDk = '#3d2a6e';
  const lavender = '#c9a6f2';
  const pink = '#ff8fd8';
  const pinkHi = '#ffd0ee';
  const cream = '#fff1e6';
  const creamShade = '#f2d3cf';
  const hair = '#d9c8f2';
  const hairDk = '#9a7bd6';
  const hairTip = '#ff9ad8';

  /* --------------------------- rig joints --------------------------- */
  b.node('body', 'root', [0, 1.08, 0]);
  b.node('spine', 'body', [0, 1.28, 0]);
  b.node('chest', 'spine', [0, 1.48, 0]);
  b.node('neck', 'chest', [0, 1.96, 0]);
  b.node('head', 'neck', [0, 2.06, 0]);
  b.node('upperArmL', 'chest', [0.36, 1.9, 0.02]);
  b.node('forearmL', 'upperArmL', [0.46, 1.54, 0.06]);
  b.node('handL', 'forearmL', [0.52, 1.18, 0.1]);
  b.node('upperArmR', 'chest', [-0.36, 1.9, 0.02]);
  b.node('forearmR', 'upperArmR', [-0.46, 1.54, 0.06]);
  b.node('handR', 'forearmR', [-0.52, 1.18, 0.1]);
  b.node('weapon', 'handR', [-0.56, 1.18, 0.16]);
  b.node('thighL', 'body', [0.16, 1.06, 0]);
  b.node('shinL', 'thighL', [0.17, 0.6, 0.02]);
  b.node('footL', 'shinL', [0.18, 0.14, 0.03]);
  b.node('thighR', 'body', [-0.16, 1.06, 0]);
  b.node('shinR', 'thighR', [-0.17, 0.6, 0.02]);
  b.node('footR', 'shinR', [-0.18, 0.14, 0.03]);
  b.node('skirtF', 'body', [0, 1.1, 0.18]);
  b.node('skirtB', 'body', [0, 1.1, -0.18]);
  b.node('skirtL', 'body', [0.24, 1.1, 0]);
  b.node('skirtR', 'body', [-0.24, 1.1, 0]);
  b.node('ribbonL', 'body', [0.26, 1.16, 0.1]);
  b.node('ribbonL2', 'ribbonL', [0.44, 0.82, 0.12]);
  b.node('ribbonR', 'body', [-0.26, 1.16, 0.1]);
  b.node('ribbonR2', 'ribbonR', [-0.44, 0.82, 0.12]);
  b.node('ponytail1', 'head', [0, 2.3, -0.14]);
  b.node('ponytail2', 'ponytail1', [0, 2.0, -0.26]);
  b.node('hairBack', 'head', [0, 2.2, -0.12]);
  b.node('tail1', 'body', [-0.28, 1.12, -0.16]);
  b.node('tail2', 'body', [-0.14, 1.1, -0.2]);
  b.node('tail3', 'body', [0, 1.1, -0.22]);
  b.node('tail4', 'body', [0.14, 1.1, -0.2]);
  b.node('tail5', 'body', [0.28, 1.12, -0.16]);
  b.node('orbitA', 'root', [0, 1.35, 0]);
  b.node('orbitB', 'root', [0, 1.35, 0]);
  b.node('orbitC', 'root', [0, 1.35, 0]);

  /* ------------------------------ legs ------------------------------ */
  for (const s of SIDE_SIGNS) {
    const thigh = s === 1 ? 'thighL' : 'thighR';
    const shin = s === 1 ? 'shinL' : 'shinR';
    const foot = s === 1 ? 'footL' : 'footR';
    // thigh-high stockings
    b.rod(thigh, 'cloth', '#3a2a5e', [s * 0.17, 0.68, 0.02], [s * 0.16, 1.06, 0.0], 0.115, 0.155, { radial: 14, grad: '#22183c' });
    b.rod(shin, 'cloth', '#3a2a5e', [s * 0.175, 0.2, 0.02], [s * 0.17, 0.62, 0.02], 0.085, 0.115, { radial: 12, grad: '#22183c' });
    // garter band with team ribbon
    b.torus(thigh, 'cloth', team, { p: [s * 0.165, 0.92, 0.02], r: [Math.PI / 2, 0, s * 0.06], R: 0.145, tube: 0.026, radial: 20, grad: teamDk });
    b.sphere(thigh, 'metal', goldHi, { p: [s * 0.3, 0.92, 0.08], s: [0.045, 0.045, 0.035], ws: 10, hs: 6, grad: gold });
    b.octa(thigh, 'teamGlow', '#ffffff', { p: [s * 0.32, 0.92, 0.11], s: [0.028, 0.045, 0.02] });
    // white stocking cuff
    b.torus(shin, 'cloth', cream, { p: [s * 0.17, 0.6, 0.02], r: [Math.PI / 2, 0, 0], R: 0.115, tube: 0.03, radial: 18, grad: creamShade });
    // ankle boots with gold trim & pink laces
    b.box(foot, 'cloth', purpleDk, { p: [s * 0.18, 0.045, 0.08], s: [0.2, 0.07, 0.4], grad: '#1c1233' });
    b.sphere(foot, 'cloth', purple, { p: [s * 0.18, 0.13, 0.0], s: [0.12, 0.14, 0.15], ws: 16, hs: 10, grad: purpleDk });
    b.sphere(foot, 'cloth', purple, { p: [s * 0.18, 0.105, 0.22], s: [0.12, 0.095, 0.21], ws: 18, hs: 10, grad: purpleDk });
    b.torus(foot, 'metal', gold, { p: [s * 0.18, 0.11, 0.11], r: [Math.PI / 2, 0, 0], R: 0.118, tube: 0.024, s: [1, 1.55, 1], radial: 18 });
    b.leaf(foot, 'metal', goldHi, { p: [s * 0.18, 0.15, 0.4], r: [1.05, 0, 0], width: 0.09, height: 0.17, depth: 0.03, grad: gold });
    b.sphere(foot, 'cloth', pink, { p: [s * 0.18, 0.2, 0.12], s: [0.055, 0.045, 0.055], ws: 10, hs: 6, grad: pinkHi });
    b.octa(foot, 'teamGlow', '#ffffff', { p: [s * 0.18, 0.22, 0.17], s: [0.026, 0.042, 0.02] });
  }

  /* --------------------------- fox tails ---------------------------- */
  // five fluffy tails fanning out behind her (purple roots → cream body → pink tips)
  const tailCurves: { node: string; pts: Vec3[] }[] = [
    {
      node: 'tail1',
      pts: [
        [-0.3, 1.14, -0.2],
        [-0.48, 1.28, -0.44],
        [-0.66, 1.54, -0.64],
        [-0.78, 1.88, -0.72],
        [-0.78, 2.2, -0.64],
        [-0.7, 2.44, -0.5],
      ],
    },
    {
      node: 'tail2',
      pts: [
        [-0.15, 1.12, -0.22],
        [-0.26, 1.3, -0.5],
        [-0.36, 1.64, -0.78],
        [-0.4, 2.02, -0.9],
        [-0.36, 2.36, -0.84],
        [-0.26, 2.6, -0.68],
      ],
    },
    {
      node: 'tail3',
      pts: [
        [0, 1.1, -0.24],
        [0, 1.3, -0.54],
        [0, 1.66, -0.84],
        [0, 2.06, -0.98],
        [0, 2.42, -0.92],
        [0, 2.68, -0.74],
      ],
    },
    {
      node: 'tail4',
      pts: [
        [0.15, 1.12, -0.22],
        [0.26, 1.3, -0.5],
        [0.36, 1.64, -0.78],
        [0.4, 2.02, -0.9],
        [0.36, 2.36, -0.84],
        [0.26, 2.6, -0.68],
      ],
    },
    {
      node: 'tail5',
      pts: [
        [0.3, 1.14, -0.2],
        [0.48, 1.28, -0.44],
        [0.66, 1.54, -0.64],
        [0.78, 1.88, -0.72],
        [0.78, 2.2, -0.64],
        [0.7, 2.44, -0.5],
      ],
    },
  ];
  const tailRadii = [0.11, 0.16, 0.2, 0.22, 0.21, 0.18, 0.14, 0.085];
  const tailColors: [string, string][] = [
    ['#b98be6', '#8a5ad6'],
    ['#f6e7f4', '#d9b6e8'],
    ['#fff4ec', '#f6d9e2'],
    ['#fff4ec', '#f6d9e2'],
    ['#ffe4f2', '#ff9ad8'],
    ['#ffb6e6', '#ff7ad9'],
  ];
  for (const t of tailCurves) {
    addTail(b, t.node, t.pts, tailRadii, tailColors);
    const tip = t.pts[t.pts.length - 1];
    b.octa(t.node, 'glow', '#ffffff', { p: [tip[0], tip[1] + 0.08, tip[2]], s: [0.045, 0.08, 0.045] });
    b.sphere(t.node, 'cloth', pinkHi, { p: [tip[0], tip[1] + 0.02, tip[2]], s: [0.075, 0.1, 0.075], ws: 12, hs: 8, grad: pink });
  }

  /* --------------------------- skirt & obi -------------------------- */
  // flared inner skirt
  b.lathe('body', 'cloth', purple, {
    profile: [
      [0.4, 0.74],
      [0.36, 0.86],
      [0.3, 1.0],
      [0.24, 1.12],
      [0.22, 1.2],
    ],
    seg: 22,
    grad: pink,
  });
  b.torus('body', 'metal', gold, { p: [0, 0.76, 0], r: [Math.PI / 2, 0, 0], R: 0.4, tube: 0.022, radial: 26 });
  // petal-like outer skirt panels
  b.cape('skirtF', 'cloth', pink, {
    p: [0, 1.14, 0.2],
    r: [-0.1, 0, 0],
    width: 0.36,
    height: 0.46,
    seg: 8,
    wave: 0.03,
    flare: 0.2,
    point: 0.16,
    folds: 2,
    foldDepth: 0.03,
    grad: cream,
    trim: team,
    trimSize: 0.14,
  });
  b.cape('skirtB', 'cloth', pink, {
    p: [0, 1.14, -0.2],
    r: [0.12, 0, 0],
    width: 0.44,
    height: 0.5,
    seg: 8,
    wave: 0.04,
    flare: 0.22,
    point: 0.18,
    folds: 2,
    foldDepth: 0.035,
    grad: cream,
    trim: team,
    trimSize: 0.14,
  });
  b.cape('skirtL', 'cloth', pink, {
    p: [0.26, 1.14, 0.0],
    r: [0, 1.0, -0.16],
    width: 0.34,
    height: 0.46,
    seg: 6,
    wave: 0.04,
    flare: 0.22,
    point: 0.14,
    folds: 2,
    foldDepth: 0.03,
    grad: cream,
    trim: team,
    trimSize: 0.14,
  });
  b.cape('skirtR', 'cloth', pink, {
    p: [-0.26, 1.14, 0.0],
    r: [0, -1.0, 0.16],
    width: 0.34,
    height: 0.46,
    seg: 6,
    wave: 0.04,
    flare: 0.22,
    point: 0.14,
    folds: 2,
    foldDepth: 0.03,
    grad: cream,
    trim: team,
    trimSize: 0.14,
  });
  // big obi bow at the back (rides on skirtB)
  for (const s of SIDE_SIGNS) {
    b.sphere('skirtB', 'cloth', team, { p: [s * 0.24, 1.22, -0.3], s: [0.2, 0.15, 0.09], r: [0.1, 0, s * 0.35], ws: 18, hs: 10, grad: teamDk });
    b.sphere('skirtB', 'cloth', teamHi, { p: [s * 0.26, 1.24, -0.34], s: [0.12, 0.085, 0.05], r: [0.1, 0, s * 0.35], ws: 14, hs: 8, grad: team });
    b.ribbon('skirtB', 'cloth', team, {
      points: [
        [s * 0.16, 1.16, -0.34],
        [s * 0.26, 0.98, -0.42],
        [s * 0.3, 0.76, -0.44],
        [s * 0.24, 0.56, -0.38],
      ],
      width: 0.14,
      widthEnd: 0.06,
      grad: teamHi,
    });
  }
  b.sphere('skirtB', 'metal', gold, { p: [0, 1.22, -0.34], s: [0.085, 0.085, 0.06], ws: 14, hs: 8, grad: goldLo });
  b.octa('skirtB', 'teamGlow', '#ffffff', { p: [0, 1.22, -0.39], s: [0.045, 0.07, 0.03] });

  /* ------------------------------ torso ----------------------------- */
  b.sphere('body', 'cloth', purple, { p: [0, 1.14, 0.02], s: [0.25, 0.2, 0.19], ws: 18, hs: 10, grad: purpleDk });
  b.sphere('spine', 'cloth', purple, { p: [0, 1.36, 0.02], s: [0.24, 0.22, 0.18], ws: 18, hs: 10, grad: purpleDk });
  b.sphere('chest', 'cloth', purple, { p: [0, 1.6, 0.03], s: [0.27, 0.24, 0.2], ws: 20, hs: 12, grad: purpleDk });
  // kimono collar (pink/white) with a V opening
  for (const s of SIDE_SIGNS) {
    b.ribbon('chest', 'cloth', cream, {
      points: [
        [s * 0.18, 1.8, 0.1],
        [s * 0.15, 1.68, 0.2],
        [s * 0.06, 1.52, 0.22],
        [s * -0.04, 1.38, 0.19],
      ],
      width: 0.12,
      widthEnd: 0.09,
      grad: pinkHi,
      ref: [0, 0, 1],
    });
    b.rod('chest', 'cloth', pink, [s * 0.2, 1.8, 0.12], [s * 0.0, 1.46, 0.23], 0.028, 0.024, { radial: 8, grad: pinkHi });
    b.rod('chest', 'metal', gold, [s * 0.22, 1.81, 0.13], [s * 0.02, 1.47, 0.245], 0.014, 0.014, { radial: 6 });
  }
  // cream inner collar peeking through the V-neck
  b.sphere('chest', 'cloth', cream, { p: [0, 1.73, 0.12], s: [0.11, 0.1, 0.085], ws: 16, hs: 10, grad: creamShade });
  // pink chest ribbon bow
  for (const s of SIDE_SIGNS) {
    b.sphere('chest', 'cloth', pink, { p: [s * 0.1, 1.62, 0.25], s: [0.1, 0.07, 0.045], r: [0.1, 0, s * 0.3], ws: 14, hs: 8, grad: pinkHi });
  }
  b.sphere('chest', 'metal', goldHi, { p: [0, 1.62, 0.28], s: [0.05, 0.05, 0.04], ws: 10, hs: 6, grad: gold });
  b.octa('chest', 'teamGlow', '#ffffff', { p: [0, 1.62, 0.32], s: [0.03, 0.048, 0.022] });
  // obi belt (team colour) with gold cord
  b.torus('body', 'cloth', team, { p: [0, 1.24, 0.01], r: [Math.PI / 2, 0, 0], R: 0.27, tube: 0.075, radial: 26, tubular: 8, grad: teamDk });
  b.torus('body', 'metal', gold, { p: [0, 1.29, 0.01], r: [Math.PI / 2, 0, 0], R: 0.285, tube: 0.022, radial: 26, tubular: 6 });
  b.torus('body', 'metal', goldHi, { p: [0, 1.19, 0.01], r: [Math.PI / 2, 0, 0], R: 0.28, tube: 0.016, radial: 26, tubular: 6 });
  // front obi knot + hanging cord with bell
  b.sphere('body', 'cloth', pink, { p: [0.1, 1.22, 0.27], s: [0.085, 0.07, 0.05], ws: 14, hs: 8, grad: pinkHi });
  b.sphere('body', 'metal', gold, { p: [0.1, 1.22, 0.31], s: [0.04, 0.04, 0.03], ws: 10, hs: 6 });
  b.ribbon('body', 'cloth', pink, {
    points: [
      [0.1, 1.18, 0.3],
      [0.16, 1.0, 0.3],
      [0.14, 0.82, 0.27],
      [0.08, 0.68, 0.23],
    ],
    width: 0.055,
    widthEnd: 0.025,
    grad: pinkHi,
  });
  b.sphere('body', 'metal', goldHi, { p: [0.08, 0.66, 0.23], s: [0.045, 0.055, 0.045], ws: 10, hs: 8, grad: gold });
  b.octa('body', 'teamGlow', '#ffffff', { p: [0.08, 0.6, 0.23], s: [0.025, 0.04, 0.025] });

  // waist ribbons (team-coloured, two chained segments each side)
  b.ribbon('ribbonL', 'cloth', team, {
    points: [
      [0.26, 1.18, 0.1],
      [0.38, 1.0, 0.14],
      [0.46, 0.8, 0.12],
      [0.48, 0.66, 0.06],
    ],
    width: 0.14,
    widthEnd: 0.11,
    grad: teamHi,
  });
  b.ribbon('ribbonL2', 'cloth', teamHi, {
    points: [
      [0.48, 0.68, 0.06],
      [0.52, 0.48, 0.0],
      [0.48, 0.3, -0.08],
      [0.4, 0.16, -0.12],
    ],
    width: 0.11,
    widthEnd: 0.035,
    grad: '#ffe9f8',
  });
  b.ribbon('ribbonR', 'cloth', team, {
    points: [
      [-0.26, 1.18, 0.1],
      [-0.38, 1.0, 0.14],
      [-0.46, 0.8, 0.12],
      [-0.48, 0.66, 0.06],
    ],
    width: 0.14,
    widthEnd: 0.11,
    grad: teamHi,
  });
  b.ribbon('ribbonR2', 'cloth', teamHi, {
    points: [
      [-0.48, 0.68, 0.06],
      [-0.52, 0.48, 0.0],
      [-0.48, 0.3, -0.08],
      [-0.4, 0.16, -0.12],
    ],
    width: 0.11,
    widthEnd: 0.035,
    grad: '#ffe9f8',
  });

  /* ------------------------------- arms ----------------------------- */
  for (const s of SIDE_SIGNS) {
    const upper = s === 1 ? 'upperArmL' : 'upperArmR';
    const fore = s === 1 ? 'forearmL' : 'forearmR';
    const hand = s === 1 ? 'handL' : 'handR';
    // bare upper arm with a gold arm ring
    b.rod(upper, 'skin', C.skin, [s * 0.36, 1.88, 0.02], [s * 0.46, 1.56, 0.06], 0.085, 0.075, { radial: 14, grad: C.skinWarm, cap: 'both' });
    b.torus(upper, 'metal', gold, { p: [s * 0.4, 1.82, 0.03], r: [Math.PI / 2 - 0.2, 0, s * 0.36], R: 0.09, tube: 0.022, radial: 18 });
    b.sphere(upper, 'cloth', purple, { p: [s * 0.42, 1.72, 0.04], s: [0.115, 0.12, 0.12], ws: 14, hs: 8, grad: purpleDk });
    // detached wide kimono sleeve (purple → pink) with team cuff
    b.rod(fore, 'cloth', purple, [s * 0.46, 1.56, 0.06], [s * 0.53, 1.2, 0.1], 0.13, 0.2, { radial: 16, grad: pink, cap: 'start' });
    b.torus(fore, 'cloth', team, { p: [s * 0.53, 1.2, 0.1], r: [Math.PI / 2 - 0.18, 0, s * 0.28], R: 0.19, tube: 0.032, radial: 22, tubular: 8 });
    b.torus(fore, 'metal', gold, { p: [s * 0.535, 1.23, 0.1], r: [Math.PI / 2 - 0.18, 0, s * 0.28], R: 0.2, tube: 0.016, radial: 22, tubular: 6 });
    // hanging sleeve tail
    b.ribbon(fore, 'cloth', pink, {
      points: [
        [s * 0.54, 1.22, 0.06],
        [s * 0.6, 1.02, 0.02],
        [s * 0.62, 0.8, -0.04],
        [s * 0.56, 0.6, -0.08],
      ],
      width: 0.22,
      widthEnd: 0.1,
      grad: cream,
    });
    b.ribbon(fore, 'cloth', team, {
      points: [
        [s * 0.62, 1.2, 0.02],
        [s * 0.68, 0.98, -0.02],
        [s * 0.68, 0.76, -0.08],
        [s * 0.62, 0.58, -0.1],
      ],
      width: 0.055,
      widthEnd: 0.022,
      grad: teamHi,
    });
    // hand
    b.sphere(hand, 'skin', C.skin, { p: [s * 0.53, 1.14, 0.12], s: [0.075, 0.095, 0.085], ws: 14, hs: 10, grad: C.skinWarm });
    b.sphere(hand, 'skin', C.skin, { p: [s * 0.5, 1.06, 0.16], s: [0.045, 0.062, 0.055], ws: 10, hs: 8, grad: C.skinWarm });
    b.torus(hand, 'metal', gold, { p: [s * 0.53, 1.2, 0.11], r: [Math.PI / 2 - 0.2, 0, s * 0.25], R: 0.072, tube: 0.02, radial: 16 });
  }

  /* ---------------------------- folding fan ------------------------- */
  b.rod('weapon', 'metal', gold, [-0.56, 1.08, 0.2], [-0.56, 1.24, 0.24], 0.028, 0.034, { radial: 8, grad: goldLo });
  b.extrude('weapon', 'cloth', pink, {
    shape: fanShape(0.46, (140 * Math.PI) / 180),
    depth: 0.03,
    p: [-0.56, 1.22, 0.26],
    r: [0.12, 0.25, 0.35],
    grad: purple,
  });
  // fan ribs & gold edge
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6 - 0.5) * ((140 * Math.PI) / 180);
    const dx = Math.sin(a) * 0.45;
    const dy = Math.cos(a) * 0.45;
    b.rod('weapon', 'metal', i === 0 || i === 6 ? goldHi : gold, [-0.56, 1.22, 0.285], [-0.56 + dx, 1.22 + dy, 0.285], 0.012, 0.008, { radial: 6, grad: goldLo });
  }
  b.torus('weapon', 'metal', goldHi, { p: [-0.56, 1.22, 0.28], R: 0.06, tube: 0.022, radial: 18, tubular: 6 });
  b.octa('weapon', 'teamGlow', '#ffffff', { p: [-0.56, 1.22, 0.32], s: [0.04, 0.06, 0.03] });
  b.ribbon('weapon', 'cloth', team, {
    points: [
      [-0.56, 1.1, 0.24],
      [-0.6, 0.96, 0.2],
      [-0.68, 0.82, 0.12],
      [-0.66, 0.68, 0.04],
    ],
    width: 0.06,
    widthEnd: 0.025,
    grad: teamHi,
  });

  /* ------------------------------- head ----------------------------- */
  b.cyl('neck', 'skin', C.skinWarm, { p: [0, 2.02, 0.01], rBot: 0.1, rTop: 0.085, h: 0.16, radial: 14, grad: C.skinShadow });
  // choker with bell
  b.torus('neck', 'cloth', purpleDk, { p: [0, 2.02, 0.01], r: [1.35, 0, 0], R: 0.1, tube: 0.026, radial: 20, tubular: 6 });
  b.sphere('neck', 'metal', goldHi, { p: [0, 1.97, 0.13], s: [0.045, 0.05, 0.045], ws: 10, hs: 8, grad: gold });
  b.octa('neck', 'teamGlow', '#ffffff', { p: [0, 1.93, 0.14], s: [0.025, 0.04, 0.025] });
  b.sphere('head', 'skin', C.skin, { p: [0, 2.24, 0.04], s: [0.205, 0.225, 0.208], ws: 24, hs: 16, grad: C.skinWarm });
  b.sphere('head', 'skin', C.skin, { p: [0, 2.16, 0.075], s: [0.155, 0.12, 0.16], ws: 20, hs: 12, grad: C.skinWarm });
  addHeroFace(b, 'head', {
    head: [0, 2.24, 0.04],
    radius: 0.21,
    skin: C.skin,
    shadow: C.skinShadow,
    eyeSurface: 'glow',
    eyeColor: P.glow,
    eyeScale: 1.08,
    browColor: '#7a5aa8',
    browSurface: 'hair',
    lashColor: '#3c2a5a',
    lip: '#d85a86',
    blush: '#f08aa8',
    style: 'cute',
  });

  // lavender hair with pink tips
  b.sphere('head', 'hair', hair, { p: [0, 2.33, 0.0], s: [0.232, 0.18, 0.238], ws: 22, hs: 14, grad: hairDk });
  b.sphere('head', 'hair', hair, { p: [0, 2.24, -0.1], s: [0.215, 0.23, 0.155], ws: 20, hs: 12, grad: hairDk });
  for (const s of SIDE_SIGNS) {
    b.sphere('head', 'hair', hair, { p: [s * 0.2, 2.22, 0.07], s: [0.042, 0.13, 0.07], ws: 12, hs: 8, grad: hairTip });
    b.ribbon('head', 'hair', hair, {
      points: [
        [s * 0.205, 2.18, 0.08],
        [s * 0.23, 2.0, 0.12],
        [s * 0.215, 1.82, 0.14],
        [s * 0.175, 1.66, 0.12],
      ],
      width: 0.075,
      widthEnd: 0.025,
      grad: hairTip,
    });
    // side buns with pink ribbons & gold pins
    b.sphere('head', 'hair', hair, { p: [s * 0.19, 2.42, -0.02], s: [0.105, 0.1, 0.105], ws: 16, hs: 10, grad: hairDk });
    b.torus('head', 'cloth', pink, { p: [s * 0.19, 2.4, -0.02], r: [1.2, 0, s * 0.4], R: 0.1, tube: 0.024, radial: 18, tubular: 6 });
    b.leaf('head', 'metal', goldHi, { p: [s * 0.26, 2.5, 0.0], r: [0.1, 0, -s * 0.7], width: 0.08, height: 0.2, depth: 0.035, grad: gold });
    b.octa('head', 'teamGlow', '#ffffff', { p: [s * 0.25, 2.45, 0.08], s: [0.03, 0.05, 0.025] });
  }
  const bangs: [number, number, number, number][] = [
    [-0.14, 2.38, 0.17, 0.35],
    [-0.05, 2.4, 0.2, 0.12],
    [0.05, 2.4, 0.2, -0.1],
    [0.14, 2.38, 0.17, -0.35],
  ];
  for (const [x, y, z, tilt] of bangs) {
    b.leaf('head', 'hair', hair, { p: [x, y, z], r: [0.26, 0, Math.PI + tilt], width: 0.095, height: 0.22, depth: 0.04, grad: hairTip });
  }
  // fox ears (big, expressive)
  for (const s of SIDE_SIGNS) {
    b.leaf('head', 'cloth', lavender, {
      p: [s * 0.15, 2.55, 0.02],
      r: [0.1, 0, -s * 0.32],
      width: 0.22,
      height: 0.46,
      depth: 0.07,
      grad: purple,
    });
    b.leaf('head', 'cloth', pinkHi, {
      p: [s * 0.15, 2.55, 0.065],
      r: [0.1, 0, -s * 0.32],
      width: 0.13,
      height: 0.32,
      depth: 0.04,
      grad: pink,
    });
    b.leaf('head', 'glow', '#ffffff', {
      p: [s * 0.15, 2.53, 0.085],
      r: [0.1, 0, -s * 0.32],
      width: 0.055,
      height: 0.2,
      depth: 0.02,
    });
    b.sphere('head', 'cloth', cream, { p: [s * 0.15, 2.38, 0.06], s: [0.075, 0.06, 0.06], ws: 12, hs: 8, grad: creamShade });
    b.sphere('head', 'cloth', pink, { p: [s * 0.15, 2.79, 0.02], s: [0.04, 0.06, 0.04], ws: 10, hs: 6, grad: pinkHi });
  }
  // small white fox mask tucked beside the left ear
  b.leaf('head', 'cloth', '#fff8f0', { p: [0.24, 2.34, 0.1], r: [0.1, 0.5, -0.5], width: 0.17, height: 0.26, depth: 0.035, grad: '#f0d9d0' });
  b.octa('head', 'glow', '#ffffff', { p: [0.265, 2.37, 0.135], s: [0.022, 0.036, 0.015] });
  b.octa('head', 'glow', '#ffffff', { p: [0.235, 2.37, 0.15], s: [0.022, 0.036, 0.015] });
  b.rod('head', 'cloth', '#c93a5a', [0.25, 2.3, 0.15], [0.25, 2.27, 0.155], 0.012, 0.012, { radial: 6 });

  // long back hair (two chained segments)
  b.sphere('ponytail1', 'hair', hair, { p: [0, 2.34, -0.16], s: [0.12, 0.12, 0.11], ws: 16, hs: 10, grad: hairDk });
  b.ribbon('ponytail1', 'hair', hair, {
    points: [
      [0, 2.34, -0.16],
      [0, 2.26, -0.34],
      [0, 2.08, -0.46],
    ],
    width: 0.24,
    widthEnd: 0.2,
    grad: hairTip,
  });
  b.ribbon('ponytail2', 'hair', hair, {
    points: [
      [0, 2.08, -0.46],
      [0, 1.86, -0.52],
      [0, 1.62, -0.48],
      [0, 1.42, -0.4],
    ],
    width: 0.2,
    widthEnd: 0.05,
    grad: '#ffc4ec',
  });
  b.torus('ponytail1', 'cloth', pink, { p: [0, 2.3, -0.2], r: [1.25, 0, 0], R: 0.11, tube: 0.028, radial: 18, tubular: 8 });
  b.ribbon('hairBack', 'hair', hair, {
    points: [
      [0, 2.24, -0.16],
      [0.04, 2.04, -0.22],
      [0.02, 1.84, -0.2],
    ],
    width: 0.26,
    widthEnd: 0.1,
    grad: hairTip,
  });

  /* ------------------------- fox-fire orbs -------------------------- */
  const orbs: { node: string; p: [number, number, number]; s: number }[] = [
    { node: 'orbitA', p: [0.74, 1.34, 0.16], s: 1 },
    { node: 'orbitB', p: [-0.72, 1.74, -0.2], s: 0.85 },
    { node: 'orbitC', p: [0.12, 2.02, -0.78], s: 0.9 },
  ];
  for (const o of orbs) {
    b.sphere(o.node, 'glow', '#ffffff', { p: o.p, s: 0.085 * o.s, ws: 14, hs: 10 });
    b.leaf(o.node, 'glow', '#ffffff', { p: [o.p[0], o.p[1] + 0.14 * o.s, o.p[2]], r: [0.2, 0, 0.2], width: 0.1 * o.s, height: 0.26 * o.s, depth: 0.025 });
    b.leaf(o.node, 'glow', '#ffffff', { p: [o.p[0] + 0.08 * o.s, o.p[1] + 0.08 * o.s, o.p[2]], r: [0.2, 0, -0.5], width: 0.08 * o.s, height: 0.2 * o.s, depth: 0.025 });
    b.torus(o.node, 'metal', gold, { p: o.p, r: [0.5, 0.3, 0], R: 0.13 * o.s, tube: 0.018, radial: 18, tubular: 6 });
    b.octa(o.node, 'teamGlow', '#ffffff', { p: [o.p[0] + 0.14 * o.s, o.p[1] - 0.1 * o.s, o.p[2] + 0.06], s: [0.028, 0.045, 0.028] });
  }

  // extra sparkle: tiny pink hearts / stars on the obi
  b.extrude('body', 'metal', goldHi, { shape: starShape(5, 0.07, 0.03), depth: 0.025, p: [0, 1.24, 0.305] });
  b.octa('body', 'teamGlow', '#ffffff', { p: [0, 1.24, 0.33], s: [0.028, 0.045, 0.02] });
}
