/**
 * 基地水晶 (blue / red team crystal).
 *
 * A hovering faceted crystal cluster (main spire + companion shards + glowing
 * heart) above a stepped, rune-carved plinth with four gold-trimmed claws,
 * tilted armillary rings, a floating rune halo, twin additive light pillars,
 * orbiting crystal splinters and rising motes.
 *
 * Colors come from the team palette (materials.ts) so blue reads as
 * azure/cyan crystal + silver-gold and red as crimson/amber + gold.
 * Height ≈ 6.4, footprint radius ≈ 2.8. Origin at the base bottom.
 */
import * as THREE from 'three';
import type { Team } from '../../sim/types';
import type { AnimatedModel } from './types';
import { paletteFor } from './materials';
import {
  additiveMat,
  bell,
  clamp,
  clamp01,
  createRng,
  dashesGeo,
  easeInOutCubic,
  easeOutBack,
  easeOutCubic,
  gemGeo,
  glowMat,
  lerp,
  mergeGeo,
  mesh,
  paint,
  paintBoundsGradientY,
  paintRadial,
  pbr,
  place,
  radiusProfile,
  RIM,
  ringGeo,
  rockGeo,
  runeRingGeo,
  sampleGradient,
  smoothstep,
  TAU,
  tubeGeo,
  vcPbr,
  type Vec3,
} from './monsters/kit';
import { Swarm, moteGeo } from './monsters/fx';
import { ModelRuntime, type PoseContext } from './monsters/rig';

function lathe(profile: [number, number][], segments = 48): THREE.BufferGeometry {
  const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, segments);
  geo.computeVertexNormals();
  return geo;
}

/** Paint an additive beam geometry with a vertical gradient that fades to black at both ends. */
function paintBeam(
  geo: THREE.BufferGeometry,
  minY: number,
  maxY: number,
  stops: [number, string][],
): THREE.BufferGeometry {
  const span = maxY - minY || 1;
  return paint(geo, (_x, y) => sampleGradient(stops, (y - minY) / span));
}

export function createCrystalModel(team: Team): AnimatedModel {
  const group = new THREE.Group();
  group.name = `crystal:${team}`;
  const pal = paletteFor(team);
  const isBlue = team === 'blue';

  /* ---------------------------------------------------------------- */
  /* Team palette                                                      */
  /* ---------------------------------------------------------------- */
  const glow = pal.glow;
  const glow2 = isBlue ? '#3a8cff' : '#ff4a2a';
  const pale = isBlue ? '#e6fbff' : '#fff0d0';
  const runeColor = isBlue ? '#9ff1ff' : '#ffd27a';
  const beamHot = isBlue ? '#a8ecff' : '#ffe0a8';
  const beamMid = isBlue ? '#2f8ae8' : '#ee5a2a';
  const beamDim = isBlue ? '#123a7a' : '#6a1e10';
  const rim = isBlue ? RIM.cool : RIM.warm;
  const trimColor = isBlue ? '#e8d5a0' : '#f2c878';
  const stoneStops: [number, string][] = isBlue
    ? [
        [0, '#0b142a'],
        [0.4, '#182a4e'],
        [0.75, '#2c4a7a'],
        [1, '#5c82b8'],
      ]
    : [
        [0, '#1c0e10'],
        [0.4, '#3a1c1c'],
        [0.75, '#633026'],
        [1, '#9e5c42'],
      ];
  const crystalStops: [number, string][] = isBlue
    ? [
        [0, '#0a244e'],
        [0.22, '#1c56b8'],
        [0.46, pal.main],
        [0.68, '#4fa6ff'],
        [0.86, pal.light],
        [0.96, pale],
        [1, '#f4feff'],
      ]
    : [
        [0, '#360a10'],
        [0.22, '#a82a2c'],
        [0.46, pal.main],
        [0.68, '#ff7a58'],
        [0.86, pal.light],
        [0.96, pale],
        [1, '#fff6e6'],
      ];
  const goldCrystalStops: [number, string][] = isBlue
    ? [
        [0, '#2a3d66'],
        [0.4, '#7c9ac4'],
        [0.75, '#d8ecff'],
        [1, '#ffffff'],
      ]
    : [
        [0, '#5a2a16'],
        [0.4, '#d08a3a'],
        [0.75, '#ffe0a0'],
        [1, '#fffaf0'],
      ];

  /* ---------------------------------------------------------------- */
  /* Materials                                                         */
  /* ---------------------------------------------------------------- */
  const stoneMat = vcPbr({ roughness: 0.72, metalness: 0.22, emissive: pal.dark, emissiveIntensity: 0.26, ...rim });
  const crystalMat = vcPbr({ roughness: 0.08, metalness: 0.24, emissive: glow, emissiveIntensity: 0.42, ...rim });
  const trimMat = pbr({ color: trimColor, roughness: 0.24, metalness: 0.92, emissive: glow, emissiveIntensity: 0.12, ...rim });
  const metalMat = pbr({ color: pal.metal, roughness: 0.3, metalness: 0.88, emissive: pal.dark, emissiveIntensity: 0.18, ...rim });
  const heartMat = glowMat(glow, 2.2);
  const heartHotMat = glowMat(pale, 3.0);
  const runeMat = glowMat(runeColor, 2.0);
  const haloRuneMat = glowMat(runeColor, 1.9);
  const spiritMat = glowMat(glow, 2.4);
  const auraFillMat = additiveMat('#ffffff', 0.46, { vertexColors: true });
  const poolMat = additiveMat('#ffffff', 0.3, { vertexColors: true });
  const heartHaloMat = additiveMat(glow, 0.2);
  const beamWideMat = additiveMat('#ffffff', 0.62, { vertexColors: true });
  const beamCoreMat = additiveMat('#ffffff', 0.5, { vertexColors: true });
  const shellMat = additiveMat(glow, 0.1, { side: THREE.BackSide });
  const moteMat = additiveMat(pale, 0.92);
  const sparkMat = additiveMat(glow, 0.85);

  /* ---------------------------------------------------------------- */
  /* Hierarchy                                                         */
  /* ---------------------------------------------------------------- */
  const plinth = new THREE.Group();
  plinth.name = 'plinth';
  const baseRuneGroup = new THREE.Group();
  baseRuneGroup.name = 'base-runes';
  const crystalFloat = new THREE.Group();
  crystalFloat.name = 'crystal';
  const heartGroup = new THREE.Group();
  heartGroup.name = 'heart';
  const ringsGroup = new THREE.Group();
  ringsGroup.name = 'armillary-rings';
  const haloGroup = new THREE.Group();
  haloGroup.name = 'rune-halo';
  const shardOrbit = new THREE.Group();
  shardOrbit.name = 'shard-orbit';
  const beamGroup = new THREE.Group();
  beamGroup.name = 'light-pillar';
  const auraGroup = new THREE.Group();
  auraGroup.name = 'ground-aura';
  const auraSpin = new THREE.Group();
  auraSpin.name = 'ground-runes-spin';
  const orbit = new THREE.Group();
  orbit.name = 'motes';

  group.add(plinth, baseRuneGroup, auraGroup, crystalFloat, ringsGroup, haloGroup, shardOrbit, beamGroup, orbit);
  crystalFloat.add(heartGroup);
  auraGroup.add(auraSpin);

  /* ---------------------------------------------------------------- */
  /* Stepped plinth, drum, buttress claws, standing stones             */
  /* ---------------------------------------------------------------- */
  const stoneGeos: THREE.BufferGeometry[] = [];
  const metalGeos: THREE.BufferGeometry[] = [];
  const trimGeos: THREE.BufferGeometry[] = [];
  const glowGeos: THREE.BufferGeometry[] = [];

  const step1 = lathe(
    [
      [2.78, 0.0],
      [2.74, 0.12],
      [2.58, 0.2],
      [2.36, 0.24],
    ],
    48,
  );
  stoneGeos.push(paintBoundsGradientY(step1, stoneStops));
  const step2 = lathe(
    [
      [2.36, 0.24],
      [2.28, 0.36],
      [2.06, 0.46],
      [1.78, 0.5],
    ],
    48,
  );
  stoneGeos.push(paintBoundsGradientY(step2, stoneStops));
  const step3 = lathe(
    [
      [1.78, 0.5],
      [1.68, 0.58],
      [1.32, 0.64],
      [1.02, 0.68],
    ],
    48,
  );
  stoneGeos.push(paintBoundsGradientY(step3, stoneStops));
  const drum = lathe(
    [
      [1.0, 0.66],
      [0.98, 0.76],
      [0.86, 0.86],
      [0.8, 1.22],
      [0.9, 1.4],
      [1.0, 1.48],
      [0.88, 1.54],
    ],
    48,
  );
  stoneGeos.push(paintBoundsGradientY(drum, stoneStops));

  // pedestal metal bands
  for (const [r, y, tube] of [
    [0.985, 0.74, 0.05],
    [0.87, 1.42, 0.055],
  ] as [number, number, number][]) {
    const band = new THREE.TorusGeometry(r, tube, 8, 40);
    band.rotateX(Math.PI / 2);
    band.translate(0, y, 0);
    metalGeos.push(band);
  }
  // top gold lip
  const lip = new THREE.TorusGeometry(0.9, 0.045, 7, 40);
  lip.rotateX(Math.PI / 2);
  lip.translate(0, 1.55, 0);
  trimGeos.push(lip);

  // carved glowing slits around the drum
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + 0.13;
    const w = i % 3 === 0 ? 0.1 : 0.06;
    const slit = new THREE.BoxGeometry(w, i % 3 === 0 ? 0.36 : 0.24, 0.04);
    place(slit, [Math.cos(a) * 0.875, 1.05, Math.sin(a) * 0.875], [0, -(a + Math.PI / 2), 0]);
    glowGeos.push(slit);
  }

  // four buttress claws cradling the crystal
  const clawAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
  for (let i = 0; i < clawAngles.length; i++) {
    const a = clawAngles[i];
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const pts: Vec3[] = [
      [ca * 2.08, 0.28, sa * 2.08],
      [ca * 1.96, 0.82, sa * 1.96],
      [ca * 1.7, 1.42, sa * 1.7],
      [ca * 1.36, 1.86, sa * 1.36],
      [ca * 1.05, 2.08, sa * 1.05],
    ];
    const claw = tubeGeo(pts, radiusProfile(0.27, 0.21, 0.055, 0.34), { segments: 16, radial: 9 });
    stoneGeos.push(paintBoundsGradientY(claw, stoneStops));
    // gold cuff around the claw (ring aligned to the local tangent)
    const tan = new THREE.Vector3(pts[2][0] - pts[1][0], pts[2][1] - pts[1][1], pts[2][2] - pts[1][2]).normalize();
    const cuff = new THREE.TorusGeometry(0.2, 0.05, 7, 18);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan);
    cuff.applyQuaternion(q);
    cuff.translate(pts[2][0], pts[2][1], pts[2][2]);
    trimGeos.push(cuff);
    // gold talon tip aimed at the crystal
    const tipDir = new THREE.Vector3(-ca, 0.55, -sa).normalize();
    const tip = gemGeo({ radius: 0.12, height: 0.46, sides: 5, seed: 500 + i, irregular: 0.08 });
    const tq = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), tipDir);
    tip.applyQuaternion(tq);
    tip.translate(ca * 1.06, 2.1, sa * 1.06);
    trimGeos.push(tip);
  }

  // eight standing stones & scattered rubble
  const rng = createRng(isBlue ? 0xc0b1e : 0xc0b2e);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + Math.PI / 8;
    const r = 2.44;
    const h = i % 2 === 0 ? 1.0 : 0.72;
    const stone = rockGeo(0.26, 1, 520 + i, [0.78, 1.25 * h, 0.58]);
    place(stone, [Math.cos(a) * r, 0.32 + 0.1 * h, Math.sin(a) * r], [0, -a + Math.PI / 2, 0.05]);
    stoneGeos.push(paintBoundsGradientY(stone, stoneStops));
    // small glowing rune cap on every other stone
    if (i % 2 === 0) {
      const cap = gemGeo({ radius: 0.07, height: 0.18, sides: 4, seed: 540 + i });
      place(cap, [Math.cos(a) * r, 0.72 + 0.1 * h, Math.sin(a) * r], [0, -a, 0]);
      glowGeos.push(cap);
    }
  }
  for (let i = 0; i < 6; i++) {
    const a = rng() * TAU;
    const r = 2.5 + rng() * 0.42;
    const rub = rockGeo(0.13 + rng() * 0.09, 0, 560 + i, [1.0, 0.7, 0.9]);
    place(rub, [Math.cos(a) * r, 0.1, Math.sin(a) * r], [0, rng() * TAU, 0]);
    stoneGeos.push(paintBoundsGradientY(rub, stoneStops));
  }

  plinth.add(
    mesh(mergeGeo(stoneGeos), stoneMat, { name: 'plinth-stone' }),
    mesh(mergeGeo(metalGeos), metalMat, { name: 'plinth-metal' }),
    mesh(mergeGeo(trimGeos), trimMat, { name: 'plinth-gold' }),
    mesh(mergeGeo(glowGeos), spiritMat, { name: 'plinth-slits', shadow: false }),
  );

  // flat rune circle on the top step, slowly rotating
  {
    const runeGeos: THREE.BufferGeometry[] = [
      runeRingGeo({ count: 12, radius: 1.48, size: 0.33, y: 0.535, seed: isBlue ? 5 : 11, barWidth: 0.06 }),
      dashesGeo({ count: 24, radius: 1.72, length: 0.13, width: 0.045, y: 0.532, longEvery: 4, longScale: 1.8 }),
      dashesGeo({ count: 12, radius: 1.22, length: 0.09, width: 0.038, y: 0.532 }),
    ];
    baseRuneGroup.add(mesh(mergeGeo(runeGeos), runeMat, { name: 'base-rune-ring', shadow: false, renderOrder: 1 }));
  }

  /* ---------------------------------------------------------------- */
  /* Hovering crystal cluster                                          */
  /* ---------------------------------------------------------------- */
  const gemSpecs: {
    r: number;
    h: number;
    sides: number;
    seed: number;
    pos: Vec3;
    rot: Vec3;
    stops?: [number, string][];
    opts?: { bottomTip?: number; topTip?: number; shoulder?: number; twist?: number; irregular?: number };
  }[] = [
    // main spire
    { r: 0.8, h: 3.9, sides: 12, seed: 601, pos: [0, 2.52, 0], rot: [0, 0.3, 0], opts: { bottomTip: 0.2, topTip: 0.36, shoulder: 0.58, twist: 0.42, irregular: 0.05 } },
    // two large companions
    { r: 0.36, h: 2.45, sides: 8, seed: 602, pos: [-0.62, 2.6, 0.18], rot: [0.08, 0.2, 0.3], opts: { bottomTip: 0.16, topTip: 0.34, twist: 0.3 } },
    { r: 0.32, h: 2.1, sides: 8, seed: 603, pos: [0.58, 2.58, -0.28], rot: [-0.1, 0.6, -0.32], opts: { bottomTip: 0.16, topTip: 0.34, twist: -0.25 } },
    { r: 0.27, h: 1.7, sides: 7, seed: 604, pos: [0.34, 2.58, 0.62], rot: [0.26, 0.3, -0.22], opts: { bottomTip: 0.16, topTip: 0.36 } },
    // mid shards
    { r: 0.24, h: 1.35, sides: 6, seed: 605, pos: [-0.42, 2.56, -0.52], rot: [-0.3, 0.7, 0.24] },
    { r: 0.22, h: 1.2, sides: 6, seed: 606, pos: [-0.78, 2.55, -0.12], rot: [0.05, 0.3, 0.44] },
    { r: 0.2, h: 1.05, sides: 6, seed: 607, pos: [0.74, 2.54, 0.3], rot: [0.2, 0.9, -0.48] },
    // low shards hugging the pedestal
    { r: 0.17, h: 0.85, sides: 5, seed: 608, pos: [0.34, 2.46, -0.68], rot: [-0.34, 0.2, -0.18], stops: goldCrystalStops },
    { r: 0.15, h: 0.72, sides: 5, seed: 609, pos: [-0.28, 2.44, 0.72], rot: [0.36, 0.5, 0.18], stops: goldCrystalStops },
    { r: 0.13, h: 0.62, sides: 5, seed: 610, pos: [-0.72, 2.42, 0.56], rot: [0.3, 0.2, 0.62], stops: goldCrystalStops },
    { r: 0.12, h: 0.55, sides: 5, seed: 611, pos: [0.9, 2.42, -0.4], rot: [-0.26, 0.8, -0.72], stops: goldCrystalStops },
  ];
  const clusterGeos: THREE.BufferGeometry[] = [];
  let mainGemGeo: THREE.BufferGeometry | null = null;
  for (let i = 0; i < gemSpecs.length; i++) {
    const s = gemSpecs[i];
    const g = gemGeo({ radius: s.r, height: s.h, sides: s.sides, seed: s.seed, irregular: 0.06, ...(s.opts ?? {}) });
    place(g, s.pos, s.rot);
    paintBoundsGradientY(g, s.stops ?? crystalStops);
    if (i === 0) mainGemGeo = g.clone();
    clusterGeos.push(g);
  }
  const crystalCluster = mesh(mergeGeo(clusterGeos), crystalMat, { name: 'crystal-cluster' });
  crystalFloat.add(crystalCluster);

  // additive aura shell around the main spire
  if (mainGemGeo) {
    const shell = mainGemGeo.clone();
    shell.scale(1.14, 1.015, 1.14);
    crystalFloat.add(mesh(shell, shellMat, { name: 'crystal-shell', shadow: false, renderOrder: 2 }));
  }

  // glowing heart tucked inside the cluster
  {
    const heartGeo = paintBoundsGradientY(gemGeo({ radius: 0.42, height: 1.55, sides: 6, seed: 620, irregular: 0.1 }), [
      [0, glow],
      [0.5, pale],
      [1, '#ffffff'],
    ]);
    const heartMesh = mesh(heartGeo, heartMat, { name: 'heart-orb', shadow: false });
    const heartInner = mesh(new THREE.SphereGeometry(0.2, 12, 8), heartHotMat, { name: 'heart-core', shadow: false });
    heartInner.position.set(0, 0.7, 0);
    const heartHalo = mesh(new THREE.SphereGeometry(0.95, 16, 10), heartHaloMat, { name: 'heart-halo', shadow: false, renderOrder: 3 });
    heartHalo.position.set(0, 0.7, 0);
    heartGroup.position.set(0, 2.62, 0);
    heartGroup.add(heartMesh, heartInner, heartHalo);
  }

  /* ---------------------------------------------------------------- */
  /* Armillary rings                                                   */
  /* ---------------------------------------------------------------- */
  {
    const ringGeos: THREE.BufferGeometry[] = [];
    const outer = new THREE.TorusGeometry(1.32, 0.058, 8, 52);
    outer.rotateX(Math.PI / 2 + 0.32);
    ringGeos.push(outer);
    const inner = new THREE.TorusGeometry(1.02, 0.048, 8, 44);
    inner.rotateX(Math.PI / 2 - 0.58);
    inner.rotateZ(0.55);
    ringGeos.push(inner);
    const third = new THREE.TorusGeometry(1.48, 0.036, 7, 56);
    third.rotateX(Math.PI / 2 + 0.1);
    third.rotateZ(-0.2);
    ringGeos.push(third);
    ringsGroup.add(mesh(mergeGeo(ringGeos), trimMat, { name: 'gold-rings' }));

    // crystal node beads riding the rings
    const nodeGeos: THREE.BufferGeometry[] = [];
    const nodes: [number, number, number][] = [
      [1.32, 0.0, 0.0],
      [-1.32, 0.0, 0.0],
      [0.0, 0.42, 1.1],
      [0.0, -0.42, -1.1],
    ];
    for (let i = 0; i < nodes.length; i++) {
      const g = gemGeo({ radius: 0.085, height: 0.26, sides: 4, seed: 640 + i, irregular: 0.08 });
      place(g, nodes[i], [0, 0, i * 0.8]);
      paintBoundsGradientY(g, crystalStops);
      nodeGeos.push(g);
    }
    ringsGroup.add(mesh(mergeGeo(nodeGeos), crystalMat, { name: 'ring-nodes' }));
  }

  /* ---------------------------------------------------------------- */
  /* Floating rune halo                                                */
  /* ---------------------------------------------------------------- */
  {
    const haloGeos: THREE.BufferGeometry[] = [
      runeRingGeo({ count: 10, radius: 1.62, size: 0.36, y: 0.0, seed: isBlue ? 31 : 41, barWidth: 0.06 }),
      dashesGeo({ count: 24, radius: 1.84, length: 0.16, width: 0.05, y: 0.0, longEvery: 4, longScale: 1.8 }),
      ringGeo(1.92, 1.955, 64, 1),
      ringGeo(1.36, 1.385, 56, 1),
    ];
    haloGroup.add(mesh(mergeGeo(haloGeos), haloRuneMat, { name: 'halo-runes', shadow: false, renderOrder: 2 }));
    const beads: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.3;
      const g = gemGeo({ radius: 0.075, height: 0.24, sides: 4, seed: 660 + i, irregular: 0.08 });
      place(g, [Math.cos(a) * 2.02, 0.02, Math.sin(a) * 2.02], [0, -a, 0.1]);
      paintBoundsGradientY(g, crystalStops);
      beads.push(g);
    }
    haloGroup.add(mesh(mergeGeo(beads), crystalMat, { name: 'halo-beads', shadow: false, renderOrder: 2 }));
  }

  /* ---------------------------------------------------------------- */
  /* Orbiting crystal splinters                                        */
  /* ---------------------------------------------------------------- */
  {
    const splinterGeos: THREE.BufferGeometry[] = [];
    const splinterSpecs: { a: number; r: number; y: number; size: number; tilt: number; yaw: number }[] = [
      { a: 0.25, r: 1.72, y: 2.25, size: 0.095, tilt: 0.35, yaw: 0.2 },
      { a: 1.15, r: 1.95, y: 3.85, size: 0.11, tilt: -0.3, yaw: 0.8 },
      { a: 2.1, r: 1.62, y: 4.95, size: 0.085, tilt: 0.2, yaw: 1.5 },
      { a: 3.05, r: 1.88, y: 2.9, size: 0.12, tilt: -0.42, yaw: 2.1 },
      { a: 4.0, r: 1.7, y: 4.35, size: 0.09, tilt: 0.3, yaw: 2.8 },
      { a: 5.05, r: 2.02, y: 3.3, size: 0.1, tilt: -0.22, yaw: 3.5 },
      { a: 5.75, r: 1.58, y: 5.25, size: 0.075, tilt: 0.45, yaw: 4.1 },
    ];
    for (let i = 0; i < splinterSpecs.length; i++) {
      const s = splinterSpecs[i];
      const g = gemGeo({ radius: s.size, height: s.size * 3.4, sides: 5, seed: 680 + i, irregular: 0.14 });
      place(g, [Math.cos(s.a) * s.r, s.y, Math.sin(s.a) * s.r], [s.tilt, s.yaw, s.tilt * 0.6]);
      paintBoundsGradientY(g, crystalStops);
      splinterGeos.push(g);
    }
    shardOrbit.add(mesh(mergeGeo(splinterGeos), crystalMat, { name: 'orbit-splinters', shadow: false }));
  }

  /* ---------------------------------------------------------------- */
  /* Light pillars                                                     */
  /* ---------------------------------------------------------------- */
  {
    const wide = new THREE.CylinderGeometry(1.12, 0.5, 7.6, 24, 6, true);
    wide.translate(0, 2.5 + 3.8, 0);
    paintBeam(wide, 2.5, 10.1, [
      [0, '#000000'],
      [0.03, beamHot],
      [0.14, beamMid],
      [0.36, beamDim],
      [0.72, '#000000'],
      [1, '#000000'],
    ]);
    const core = new THREE.CylinderGeometry(0.34, 0.18, 7.0, 16, 5, true);
    core.translate(0, 2.55 + 3.5, 0);
    paintBeam(core, 2.55, 9.55, [
      [0, '#000000'],
      [0.04, '#ffffff'],
      [0.16, beamHot],
      [0.46, beamMid],
      [0.8, '#000000'],
      [1, '#000000'],
    ]);
    beamGroup.add(
      mesh(wide, beamWideMat, { name: 'pillar-wide', shadow: false, renderOrder: 6, frustumCulled: false }),
      mesh(core, beamCoreMat, { name: 'pillar-core', shadow: false, renderOrder: 7, frustumCulled: false }),
    );
  }

  /* ---------------------------------------------------------------- */
  /* Ground glow, ground runes, motes                                  */
  /* ---------------------------------------------------------------- */
  {
    const fill = ringGeo(2.5, 3.85, 64, 2);
    paintRadial(fill, 2.5, 3.85, [
      [0, '#000000'],
      [0.2, glow],
      [0.45, glow2],
      [0.75, pal.dark],
      [1, '#000000'],
    ]);
    // tone the additive ring down by multiplying through vertex colours: use a second darker pass
    const fillDark = addDim(fill, 0.5);
    const pool = ringGeo(0.02, 3.3, 48, 3);
    paintRadial(pool, 0.02, 3.3, [
      [0, pal.dark],
      [0.55, pal.dark],
      [1, '#000000'],
    ]);
    auraGroup.add(
      mesh(pool, poolMat, { name: 'aura-pool', shadow: false, renderOrder: 0 }),
      mesh(fillDark, auraFillMat, { name: 'aura-ring', shadow: false, renderOrder: 1 }),
    );
    const groundRunes: THREE.BufferGeometry[] = [
      runeRingGeo({ count: 16, radius: 3.18, size: 0.34, y: 0.03, seed: isBlue ? 71 : 81, barWidth: 0.06 }),
      dashesGeo({ count: 32, radius: 3.5, length: 0.17, width: 0.05, y: 0.028, longEvery: 4, longScale: 1.85 }),
      ringGeo(3.62, 3.66, 72, 1),
    ];
    auraSpin.add(mesh(mergeGeo(groundRunes), haloRuneMat, { name: 'ground-rune-circle', shadow: false, renderOrder: 1 }));
  }

  const moteCount = 14;
  const motes = new Swarm(moteGeo(0.065), moteMat, moteCount, 'crystal-motes');
  orbit.add(motes.mesh);
  const moteSeeds = Array.from({ length: moteCount }, () => ({
    angle: rng() * TAU,
    radius: 0.9 + rng() * 1.98,
    speed: 0.12 + rng() * 0.15,
    swirl: 0.3 + rng() * 0.45,
    rise: 4.2 + rng() * 1.8,
    size: 0.5 + rng() * 0.8,
    phase: rng(),
  }));
  const sparkCount = 8;
  const sparks = new Swarm(moteGeo(0.05), sparkMat, sparkCount, 'crystal-sparks');
  orbit.add(sparks.mesh);
  const sparkSeeds = Array.from({ length: sparkCount }, () => ({
    angle: rng() * TAU,
    radius: 1.1 + rng() * 1.9,
    speed: 0.24 + rng() * 0.26,
    swirl: 0.5 + rng() * 0.6,
    rise: 3.2 + rng() * 2.4,
    size: 0.5 + rng() * 0.65,
    phase: rng(),
  }));

  /* ---------------------------------------------------------------- */
  /* Animation                                                         */
  /* ---------------------------------------------------------------- */
  let spinAngle = 0.2;
  let ringAngle = 0.5;
  let haloAngle = 0.15;
  let baseAngle = 0;
  let shardAngle = 0.3;
  let beamAngle = 0;
  let auraAngle = 0;

  const pose = (ctx: PoseContext): void => {
    const t = ctx.time;
    const p = ctx.progress;
    const act = ctx.action;
    const dt = ctx.dt;

    /* ---- idle base ---- */
    const bob = Math.sin(t * 0.9) * 0.11 + Math.sin(t * 1.7 + 0.5) * 0.025;
    const swayA = Math.sin(t * 0.62);
    let spinSpeed = 0.34;
    let ringSpin = -0.48;
    let haloSpin = 0.24;
    let shardSpin = 0.42;
    const beamSpin = 0.32;
    let extraY = 0;
    let extraX = 0;
    let extraZ = 0;
    let extraRoll = swayA * 0.018;
    let extraPitch = Math.sin(t * 0.55 + 0.6) * 0.014;
    let crystalScale = 1;
    let ringScale = 1;
    let ringY = 4.05;
    let ringTiltX = 0.16 + Math.sin(t * 0.66) * 0.08;
    let ringTiltZ = Math.sin(t * 0.52 + 0.4) * 0.07;
    let haloScale = 1;
    let haloY = 3.42;
    let haloVis = 1;
    let shardScale = 1;
    let shardY = 0;
    let shardVis = 1;
    let heartBoost = 1 + 0.3 * Math.sin(t * 2.4) + 0.12 * Math.sin(t * 4.8 + 0.6);
    let runeBoost = 1 + 0.12 * Math.sin(t * 2.0 + 0.3);
    let beamBoost = 1 + 0.1 * Math.sin(t * 2.2 + 0.8);
    let beamWidth = 1 + 0.05 * Math.sin(t * 1.6);
    let auraVis = 1 + 0.08 * Math.sin(t * 2.0);
    let crystalGlow = 1;
    let orbitSpeed = 1;

    /* ---- actions ---- */
    if (act === 'attack' || act === 'cast') {
      const w = Math.sin(Math.PI * clamp01(p));
      crystalScale *= 1 + 0.065 * w;
      extraY += 0.12 * w;
      heartBoost += 1.15 * w;
      runeBoost += 0.65 * w;
      beamBoost += 0.85 * w;
      beamWidth += 0.28 * w;
      auraVis *= 1 + 0.4 * w;
      ringScale += 0.07 * w;
      haloScale += 0.07 * w;
      haloVis *= 1 + 0.25 * w;
      spinSpeed += 1.8 * w;
      ringSpin -= 1.8 * w;
      haloSpin += 1.4 * w;
      shardSpin += 1.4 * w;
      orbitSpeed += 1.6 * w;
    } else if (act === 'hit') {
      const w = Math.sin(Math.min(1, p / 0.25) * Math.PI * 0.5) * (1 - smoothstep(0.25, 1, p));
      extraX += Math.sin(p * 52) * 0.11 * w;
      extraZ += Math.cos(p * 44) * 0.07 * w;
      extraY += -0.14 * w;
      extraRoll += Math.sin(p * 40) * 0.06 * w;
      heartBoost *= 1 - 0.35 * w + 0.22 * Math.sin(p * 74) * w;
      runeBoost *= 1 - 0.3 * w + 0.25 * Math.sin(p * 60) * w;
      beamBoost *= 1 - 0.4 * w;
      beamWidth *= 1 - 0.18 * w;
      ringY += Math.sin(p * 38) * 0.07 * w;
      haloVis *= 1 - 0.4 * w;
      haloScale *= 1 + 0.06 * w;
      shardScale *= 1 + 0.14 * w;
      ringSpin += 2.2 * w;
      shardSpin += 1.8 * w;
      auraVis *= 1 - 0.4 * w;
      crystalGlow *= 1 - 0.15 * w;
    } else if (act === 'dead') {
      const e = easeInOutCubic(clamp01((p - 0.05) / 0.62));
      const flare = bell(p, 0, 0.5);
      extraX += Math.sin(p * 70) * 0.09 * bell(p, 0, 0.3);
      extraY += -0.8 * e + 0.06 * flare;
      extraRoll += 0.25 * e;
      extraPitch += -0.09 * e;
      crystalScale *= 1 + 0.09 * bell(p, 0, 0.22) - 0.13 * e;
      crystalGlow *= 1 - 0.94 * e;
      heartBoost *= Math.max(0, 1 - e * 1.25) + 0.9 * flare;
      runeBoost *= Math.max(0, 1 - e * 1.2);
      beamBoost *= Math.max(0, 1 - e * 1.35);
      beamWidth *= 1 + 0.2 * flare - 0.5 * e;
      auraVis *= Math.max(0, 1 - e * 1.2);
      ringY += -1.75 * e - 0.2 * Math.sin(e * Math.PI);
      ringScale *= 1 - 0.16 * e;
      ringTiltX += 0.5 * e;
      ringTiltZ += 0.3 * e;
      haloVis *= Math.max(0, 1 - e * 1.65);
      haloScale *= 1 + 0.28 * e;
      haloY += -1.0 * e;
      shardScale *= 1 + 0.6 * e;
      shardY += -1.25 * e;
      shardVis = Math.max(0, 1 - e * 1.3);
      spinSpeed *= 1 - 0.88 * e;
      ringSpin *= 1 - e;
      haloSpin *= 1 - e;
      shardSpin *= 1 - e;
      orbitSpeed *= 1 - 0.85 * e;
    } else if (act === 'spawn') {
      const e = easeOutCubic(p);
      const back = easeOutBack(p, 1.25);
      extraY += lerp(-2.65, 0, e);
      extraRoll += Math.sin(p * 9) * 0.07 * (1 - p);
      crystalScale *= Math.max(0.06, 0.3 + 0.7 * back);
      spinSpeed += 2.8 * (1 - p);
      heartBoost *= lerp(0.12, 1, smoothstep(0.08, 0.52, p)) + 1.35 * bell(p, 0.2, 0.92);
      runeBoost *= smoothstep(0.08, 0.6, p) * (0.8 + 0.6 * bell(p, 0.3, 0.92));
      beamBoost *= smoothstep(0.2, 0.85, p) * (0.8 + 0.7 * bell(p, 0.3, 0.92));
      beamWidth *= 0.35 + 0.65 * e;
      auraVis *= smoothstep(0.06, 0.6, p) * (0.8 + 0.55 * bell(p, 0.3, 0.92));
      ringScale *= Math.max(0.05, lerp(0.35, 1, easeOutBack(p, 1.3)));
      ringY += lerp(-0.8, 0, e);
      haloScale *= Math.max(0.05, lerp(0.3, 1, easeOutBack(p, 1.3)));
      haloY += lerp(-0.7, 0, e);
      haloVis = smoothstep(0.12, 0.62, p);
      shardScale *= Math.max(0.05, lerp(0.3, 1, e));
      shardVis = smoothstep(0.18, 0.7, p);
      shardSpin += 2.2 * (1 - p);
      ringSpin -= 2.2 * (1 - p);
      orbitSpeed += 2.0 * (1 - p);
    } else if (act === 'stunned') {
      extraX += Math.sin(t * 28) * 0.035;
      extraRoll += Math.sin(t * 23) * 0.025;
      crystalGlow *= 0.6 + 0.15 * Math.sin(t * 17);
      heartBoost *= 0.55 + 0.2 * Math.sin(t * 15);
      beamBoost *= 0.5;
      runeBoost *= 0.6;
      auraVis *= 0.6;
      ringSpin *= 0.4;
      haloSpin *= 0.4;
    }

    /* ---- accumulate rotations ---- */
    spinAngle += dt * spinSpeed;
    ringAngle += dt * ringSpin;
    haloAngle += dt * haloSpin;
    shardAngle += dt * shardSpin;
    beamAngle += dt * beamSpin;
    baseAngle += dt * 0.08;
    auraAngle += dt * 0.06;

    /* ---- apply transforms ---- */
    crystalFloat.position.set(extraX, bob + extraY, extraZ);
    crystalFloat.rotation.set(extraPitch, spinAngle, extraRoll);
    crystalFloat.scale.setScalar(Math.max(0.02, crystalScale));

    heartGroup.scale.setScalar(1 + 0.07 * Math.sin(t * 2.4 + 0.3) + 0.08 * clamp(heartBoost - 1, -0.6, 2.4));

    ringsGroup.position.set(0, ringY + bob * 0.55, 0);
    ringsGroup.rotation.set(ringTiltX, ringAngle, ringTiltZ);
    ringsGroup.scale.setScalar(Math.max(0.03, ringScale));

    haloGroup.position.set(0, haloY + bob * 0.7, 0);
    haloGroup.rotation.set(Math.sin(t * 0.8) * 0.06, haloAngle, -Math.sin(t * 0.62) * 0.05);
    haloGroup.scale.setScalar(Math.max(0.03, haloScale));

    shardOrbit.position.set(0, bob * 0.55 + shardY, 0);
    shardOrbit.rotation.y = shardAngle;
    shardOrbit.scale.setScalar(Math.max(0.001, shardScale));
    shardOrbit.visible = shardVis > 0.02;

    beamGroup.rotation.y = beamAngle;
    beamGroup.scale.set(Math.max(0.001, beamWidth), 1, Math.max(0.001, beamWidth));
    beamGroup.visible = beamBoost > 0.02;

    baseRuneGroup.rotation.y = baseAngle;
    auraSpin.rotation.y = auraAngle;

    /* ---- glow values ---- */
    const hb = Math.max(0, heartBoost);
    const rb = Math.max(0, runeBoost);
    const bb = Math.max(0, beamBoost);
    const av = Math.max(0, auraVis);
    heartMat.emissiveIntensity = 2.2 * hb;
    heartHotMat.emissiveIntensity = 3.0 * hb;
    heartHaloMat.opacity = clamp(0.2 * hb * Math.max(0, haloVis), 0, 0.9);
    heartGroup.visible = haloVis > 0.03 || hb > 0.05;
    runeMat.emissiveIntensity = clamp(2.0 * rb, 0, 3.6);
    haloRuneMat.emissiveIntensity = clamp(1.9 * rb * (0.55 + 0.45 * clamp(haloVis + 0.35, 0, 1)) * (0.8 + 0.2 * clamp(av, 0, 1.4)), 0, 3.8);
    spiritMat.emissiveIntensity = 2.4 * hb;
    crystalMat.emissiveIntensity = (0.24 + 0.09 * Math.sin(t * 2.2 + 0.3)) * Math.max(0, crystalGlow);
    crystalMat.color.setScalar(clamp(0.42 + 0.58 * clamp(crystalGlow, 0, 1), 0, 1));
    shellMat.opacity = clamp(0.1 * hb * Math.max(0, crystalGlow), 0, 0.6);
    auraFillMat.opacity = clamp(0.48 * av * (0.85 + 0.15 * Math.sin(t * 2.0)), 0, 1);
    poolMat.opacity = clamp(0.34 * av, 0, 1);
    beamWideMat.opacity = clamp(0.6 * bb * (0.88 + 0.12 * Math.sin(t * 3.1)), 0, 1.2);
    beamCoreMat.opacity = clamp(0.5 * bb * (0.85 + 0.15 * Math.sin(t * 4.3 + 0.5)), 0, 1.2);

    /* ---- particles ---- */
    const moteFade = Math.max(0, shardVis) * (0.7 + 0.3 * Math.min(1, av));
    for (let i = 0; i < moteSeeds.length; i++) {
      const s = moteSeeds[i];
      const life = (((t * s.speed * orbitSpeed + s.phase) % 1) + 1) % 1;
      const a = s.angle + t * s.swirl * orbitSpeed + Math.sin(t * 0.8 + i) * 0.3;
      const r = s.radius * (0.7 + 0.45 * life) + Math.sin(t * 1.9 + i * 1.7) * 0.1;
      const y = 0.35 + life * s.rise + bob * 0.25;
      const sc = Math.max(0.0001, s.size * Math.sin(Math.PI * life) * moteFade * (0.85 + 0.2 * Math.sin(t * 6.5 + i)));
      motes.set(i, Math.cos(a) * r, y, Math.sin(a) * r, sc, sc * 1.25, sc, t * 0.7 + i, a, 0);
    }
    motes.commit();
    for (let i = 0; i < sparkSeeds.length; i++) {
      const s = sparkSeeds[i];
      const life = (((t * s.speed * orbitSpeed + s.phase) % 1) + 1) % 1;
      const a = s.angle - t * s.swirl * orbitSpeed + Math.sin(t * 1.1 + i) * 0.35;
      const r = s.radius * (0.8 + 0.35 * life);
      const y = 1.0 + life * s.rise;
      const tw = 0.5 + 0.5 * Math.sin(t * 5.2 + i * 1.9);
      const sc = Math.max(0.0001, s.size * (0.35 + 0.65 * tw) * Math.max(0, shardVis) * clamp(hb, 0, 1.5));
      sparks.set(i, Math.cos(a) * r, y, Math.sin(a) * r, sc, sc, sc, 0, a, 0);
    }
    sparks.commit();
  };

  /* ---------------------------------------------------------------- */
  /* Runtime                                                           */
  /* ---------------------------------------------------------------- */
  const rig = new ModelRuntime({
    group,
    height: 6.4,
    radius: 2.8,
    pose,
    flashMaterials: [stoneMat, crystalMat, trimMat, metalMat, heartMat, heartHotMat, runeMat, haloRuneMat, spiritMat],
    durations: { attack: 0.72, cast: 0.72, hit: 0.38, dead: 1.55, spawn: 1.45, stunned: 0.8 },
  });
  rig.update(0, { action: 'idle' });

  group.userData = { modelKind: 'crystal', crystalTeam: team, facing: '+Z', team };
  return rig;
}

/** Multiply the vertex colours of an additive geometry by `factor` (used to tone down the aura ring). */
function addDim(geo: THREE.BufferGeometry, factor: number): THREE.BufferGeometry {
  const c = geo.attributes.color;
  if (c) {
    for (let i = 0; i < c.count; i++) {
      c.setXYZ(i, c.getX(i) * factor, c.getY(i) * factor, c.getZ(i) * factor);
    }
    c.needsUpdate = true;
  }
  return geo;
}
