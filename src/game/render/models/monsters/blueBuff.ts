/**
 * 蔚蓝石像 (blueBuff) — 冰晶魔像.
 * A hulking glacier golem built from deep-blue faceted rock and pale ice
 * crystals: glowing frost core in a crystal-toothed frame, crystal pauldrons,
 * a crown of ice shards and a slow orbit of floating ice fragments.
 * Height ≈ 3.05, footprint radius ≈ 1.35.
 */
import * as THREE from 'three';
import type { Faction } from '../../../sim/types';
import type { AnimatedModel } from '../types';
import {
  additiveMat,
  bell,
  clamp,
  createRng,
  dashesGeo,
  easeInOutCubic,
  easeOutBack,
  easeOutCubic,
  gemGeo,
  glowMat,
  lerp,
  makeGlowOrb,
  mergeGeo,
  mesh,
  paintBoundsGradientY,
  paintRadial,
  pbr,
  place,
  radiusProfile,
  RIM,
  ringGeo,
  rockGeo,
  runeRingGeo,
  smoothstep,
  TAU,
  tubeGeo,
  vcPbr,
  type Vec3,
} from './kit';
import { Swarm, moteGeo } from './fx';
import { ModelRuntime, type PoseContext } from './rig';

const ACCENT: Record<Faction, string> = {
  blue: '#69c4ff',
  red: '#ff7a66',
  neutral: '#ffcf6b',
};

const ROCK_STOPS: [number, string][] = [
  [0, '#081a36'],
  [0.35, '#102c55'],
  [0.72, '#1f4a82'],
  [1, '#3f77b8'],
];
const ICE_STOPS: [number, string][] = [
  [0, '#0f3f86'],
  [0.3, '#2575d8'],
  [0.62, '#5dbdff'],
  [0.86, '#b4ecff'],
  [1, '#ecfbff'],
];
const PALE_STOPS: [number, string][] = [
  [0, '#2f7fd0'],
  [0.45, '#8fd8ff'],
  [1, '#f2fdff'],
];

function makeCrystal(
  radius: number,
  height: number,
  sides: number,
  seed: number,
  pos: Vec3,
  rot: Vec3 = [0, 0, 0],
  stops: [number, string][] = ICE_STOPS,
): THREE.BufferGeometry {
  const g = gemGeo({ radius, height, sides, seed, irregular: 0.15 });
  place(g, pos, rot);
  return paintBoundsGradientY(g, stops);
}

function makeRock(
  radius: number,
  detail: number,
  seed: number,
  squash: Vec3,
  pos: Vec3,
  rot: Vec3 = [0, 0, 0],
): THREE.BufferGeometry {
  const g = rockGeo(radius, detail, seed, squash);
  place(g, pos, rot);
  return paintBoundsGradientY(g, ROCK_STOPS);
}

export function createBlueBuffModel(team: Faction = 'neutral'): AnimatedModel {
  const group = new THREE.Group();
  group.name = 'monster:blueBuff';

  /* ---------------------------------------------------------------- */
  /* Materials                                                         */
  /* ---------------------------------------------------------------- */
  const rockMat = vcPbr({ roughness: 0.68, metalness: 0.16, emissive: '#081c3c', emissiveIntensity: 0.22, ...RIM.cool });
  const iceMat = vcPbr({ roughness: 0.14, metalness: 0.1, emissive: '#1866c0', emissiveIntensity: 0.25, ...RIM.cool });
  const metalMat = pbr({ color: '#9db9d8', roughness: 0.3, metalness: 0.88, emissive: '#0c2a4a', emissiveIntensity: 0.15, ...RIM.cool });
  const coreMat = glowMat('#4fd8ff', 2.0);
  const coreHotMat = glowMat('#d8fbff', 2.7);
  const eyeMat = glowMat('#b6f6ff', 2.6);
  const crackMat = glowMat('#49d4ff', 1.9);
  const coreHaloMat = additiveMat('#4fd6ff', 0.32);
  const coreHaloBigMat = additiveMat('#2f9cff', 0.14);
  const eyeHaloMat = additiveMat('#8fe9ff', 0.34);
  const auraFillMat = additiveMat('#ffffff', 0.42, { vertexColors: true });
  const auraGlyphMat = glowMat('#4fc8f2', 1.55);
  const poolMat = additiveMat('#ffffff', 0.28, { vertexColors: true });
  const accentMat = additiveMat(ACCENT[team], 0.62);
  const accentGlowMat = glowMat(ACCENT[team], 1.25);
  const snowMat = additiveMat('#c9f4ff', 0.9);
  const shardMat = vcPbr({ roughness: 0.14, metalness: 0.1, emissive: '#3198e8', emissiveIntensity: 0.55, ...RIM.cool });

  /* ---------------------------------------------------------------- */
  /* Hierarchy                                                         */
  /* ---------------------------------------------------------------- */
  const root = new THREE.Group();
  root.name = 'body-root';
  const upper = new THREE.Group();
  upper.name = 'upper';
  const head = new THREE.Group();
  head.name = 'head';
  const armL = new THREE.Group();
  armL.name = 'arm-left';
  const armR = new THREE.Group();
  armR.name = 'arm-right';
  const coreGroup = new THREE.Group();
  coreGroup.name = 'core';
  const auraGroup = new THREE.Group();
  auraGroup.name = 'aura';
  const auraSpin = new THREE.Group();
  auraSpin.name = 'aura-spin';
  const orbit = new THREE.Group();
  orbit.name = 'orbit';

  const UPPER_Y = 1.02;
  upper.position.set(0, UPPER_Y, 0);
  armL.position.set(-1.04, 0.9, 0.03);
  armR.position.set(1.04, 0.9, 0.03);
  head.position.set(0, 1.32, 0.12);

  group.add(root, auraGroup, orbit);
  root.add(upper);
  upper.add(head, armL, armR, coreGroup);

  /* ---------------------------------------------------------------- */
  /* Lower body (root space, model coordinates)                        */
  /* ---------------------------------------------------------------- */
  const lowerRocks: THREE.BufferGeometry[] = [];
  const lowerIce: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const sx = side;
    lowerRocks.push(makeRock(0.37, 2, 11 + sx, [1.08, 0.66, 1.32], [sx * 0.46, 0.24, 0.08]));
    lowerRocks.push(makeRock(0.29, 1, 15 + sx, [0.95, 1.06, 0.95], [sx * 0.46, 0.62, 0.0]));
    // crystal toe claws
    lowerIce.push(makeCrystal(0.095, 0.3, 5, 13 + sx, [sx * 0.46 - 0.15, 0.1, 0.5], [1.12, 0, 0.08], PALE_STOPS));
    lowerIce.push(makeCrystal(0.085, 0.28, 5, 14 + sx, [sx * 0.46 + 0.16, 0.1, 0.5], [1.12, 0, -0.08], PALE_STOPS));
    // knee shard
    lowerIce.push(makeCrystal(0.1, 0.36, 5, 17 + sx, [sx * 0.46, 0.64, 0.22], [0.92, 0, -sx * 0.12]));
    // hip shard pointing outward
    lowerIce.push(makeCrystal(0.085, 0.4, 5, 25 + sx, [sx * 0.5, 0.66, 0.04], [0.05, 0, -sx * 0.9], PALE_STOPS));
  }
  lowerRocks.push(makeRock(0.5, 2, 19, [1.12, 0.68, 0.88], [0, 0.9, 0.0]));
  lowerIce.push(makeCrystal(0.12, 0.5, 5, 23, [0, 0.88, 0.4], [Math.PI * 0.96, 0, 0]));
  const lowerRockMesh = mesh(mergeGeo(lowerRocks), rockMat, { name: 'lower-rocks' });
  const lowerIceMesh = mesh(mergeGeo(lowerIce), iceMat, { name: 'lower-ice' });
  root.add(lowerRockMesh, lowerIceMesh);

  const waistBand = mesh(new THREE.TorusGeometry(0.42, 0.055, 8, 22), metalMat, { name: 'waist-band' });
  waistBand.rotation.x = Math.PI / 2;
  waistBand.position.set(0, 1.03, 0);
  root.add(waistBand);

  /* ---------------------------------------------------------------- */
  /* Upper body: rocks, ice, metal, cracks (upper-local coordinates)   */
  /* ---------------------------------------------------------------- */
  const upperRocks: THREE.BufferGeometry[] = [];
  const upperIce: THREE.BufferGeometry[] = [];
  const upperMetal: THREE.BufferGeometry[] = [];
  const upperCracks: THREE.BufferGeometry[] = [];

  // abdomen & chest
  upperRocks.push(makeRock(0.54, 2, 21, [1.02, 0.95, 0.84], [0, 0.24, 0.02]));
  upperRocks.push(makeRock(0.74, 3, 22, [1.26, 1.0, 0.84], [0, 0.66, 0.04]));
  upperRocks.push(makeRock(0.5, 2, 24, [1.25, 0.9, 0.82], [0, 0.84, -0.32]));
  // collar traps
  for (const side of [-1, 1] as const) {
    upperRocks.push(makeRock(0.25, 1, 25 + side, [1.25, 0.72, 1.05], [side * 0.43, 1.12, 0.0]));
  }
  // chest ice slabs framing the core
  for (const side of [-1, 1] as const) {
    upperIce.push(makeCrystal(0.14, 0.64, 5, 31 + side, [side * 0.38, 0.6, 0.48], [-0.12, 0, -side * 0.4], PALE_STOPS));
    upperIce.push(makeCrystal(0.1, 0.42, 5, 35 + side, [side * 0.24, 0.98, 0.44], [-0.72, 0, -side * 0.26], PALE_STOPS));
    upperIce.push(makeCrystal(0.09, 0.36, 5, 37 + side, [side * 0.55, 0.4, 0.34], [-0.1, 0, -side * 1.02], PALE_STOPS));
  }

  // shoulder boulders + crystal clusters
  for (const side of [-1, 1] as const) {
    upperRocks.push(makeRock(0.46, 2, 51 + side, [1.06, 0.86, 1.0], [side * 0.92, 0.93, 0.0]));
    upperRocks.push(makeRock(0.3, 1, 55 + side, [1.0, 0.9, 0.9], [side * 1.02, 1.08, -0.22]));
    upperIce.push(makeCrystal(0.17, 0.94, 6, 61 + side, [side * 1.0, 1.0, -0.06], [-0.1, 0, -side * 0.34]));
    upperIce.push(makeCrystal(0.115, 0.62, 6, 63 + side, [side * 1.16, 1.06, 0.08], [0.15, 0, -side * 0.62], PALE_STOPS));
    upperIce.push(makeCrystal(0.095, 0.5, 5, 65 + side, [side * 0.8, 1.08, -0.2], [-0.3, 0, -side * 0.08], PALE_STOPS));
    const band = new THREE.TorusGeometry(0.215, 0.042, 7, 18);
    band.rotateX(Math.PI / 2);
    band.translate(side * 0.99, 1.06, -0.03);
    upperMetal.push(band);
  }

  // back crystal fan
  upperIce.push(makeCrystal(0.17, 0.92, 6, 71, [0, 0.8, -0.52], [-0.62, 0, 0.04]));
  for (const side of [-1, 1] as const) {
    upperIce.push(makeCrystal(0.13, 0.72, 6, 72 + side, [side * 0.28, 0.78, -0.48], [-0.72, 0, -side * 0.3]));
    upperIce.push(makeCrystal(0.1, 0.52, 5, 75 + side, [side * 0.52, 0.68, -0.36], [-0.85, 0, -side * 0.62], PALE_STOPS));
  }

  // frost cracks radiating from the chest core
  const crackPaths: Vec3[][] = [
    [
      [0.24, 0.86, 0.57],
      [0.4, 1.0, 0.5],
      [0.6, 1.06, 0.36],
      [0.74, 0.98, 0.2],
    ],
    [
      [-0.24, 0.86, 0.57],
      [-0.4, 1.0, 0.5],
      [-0.6, 1.06, 0.36],
      [-0.74, 0.98, 0.2],
    ],
    [
      [0.24, 0.5, 0.6],
      [0.4, 0.36, 0.54],
      [0.58, 0.28, 0.4],
    ],
    [
      [-0.24, 0.5, 0.6],
      [-0.4, 0.36, 0.54],
      [-0.58, 0.28, 0.4],
    ],
    [
      [0.02, 0.42, 0.66],
      [0.08, 0.28, 0.6],
      [-0.03, 0.13, 0.52],
    ],
  ];
  for (const path of crackPaths) {
    upperCracks.push(tubeGeo(path, radiusProfile(0.034, 0.026, 0.007), { segments: 10, radial: 6 }));
  }

  const upperRocksMesh = mesh(mergeGeo(upperRocks), rockMat, { name: 'upper-rocks' });
  const upperIceMesh = mesh(mergeGeo(upperIce), iceMat, { name: 'upper-ice' });
  const upperMetalMesh = mesh(mergeGeo(upperMetal), metalMat, { name: 'upper-metal' });
  const cracksMesh = mesh(mergeGeo(upperCracks), crackMat, { name: 'frost-cracks', shadow: false });
  upper.add(upperRocksMesh, upperIceMesh, upperMetalMesh, cracksMesh);

  /* ---------------------------------------------------------------- */
  /* Frost core                                                        */
  /* ---------------------------------------------------------------- */
  coreGroup.position.set(0, 0.68, 0.62);
  const coreOrb = makeGlowOrb(0.155, coreMat, coreHaloMat, 1.95, 18);
  const coreHotMesh = mesh(new THREE.SphereGeometry(0.07, 14, 10), coreHotMat, { shadow: false, name: 'core-heart' });
  const coreHaloBig = mesh(new THREE.SphereGeometry(0.33, 16, 10), coreHaloBigMat, {
    shadow: false,
    name: 'core-halo-big',
    renderOrder: 2,
  });
  coreGroup.add(coreOrb, coreHotMesh, coreHaloBig);

  const ringGeoParts: THREE.BufferGeometry[] = [];
  const ringTorus = new THREE.TorusGeometry(0.3, 0.05, 9, 24);
  ringTorus.translate(0, 0, -0.02);
  ringGeoParts.push(ringTorus);
  const ringTeeth: THREE.BufferGeometry[] = [];
  const toothCount = 8;
  for (let i = 0; i < toothCount; i++) {
    const a = (i / toothCount) * TAU + 0.2;
    const long = i % 2 === 0;
    const tooth = gemGeo({ radius: long ? 0.06 : 0.045, height: long ? 0.25 : 0.17, sides: 4, seed: 120 + i, irregular: 0.12 });
    const rot: Vec3 = [0, 0, a - Math.PI / 2];
    place(tooth, [Math.cos(a) * 0.33, Math.sin(a) * 0.33, -0.02], rot);
    paintBoundsGradientY(tooth, PALE_STOPS);
    ringTeeth.push(tooth);
  }
  const ringMesh = mesh(mergeGeo(ringGeoParts), metalMat, { name: 'core-ring', shadow: false });
  const teethMesh = mesh(mergeGeo(ringTeeth), iceMat, { name: 'core-teeth', shadow: false });
  coreGroup.add(ringMesh, teethMesh);

  /* ---------------------------------------------------------------- */
  /* Arms (arm-local coordinates, pivot at shoulder)                   */
  /* ---------------------------------------------------------------- */
  for (const side of [-1, 1] as const) {
    const arm = side < 0 ? armL : armR;
    const rocks: THREE.BufferGeometry[] = [];
    const ice: THREE.BufferGeometry[] = [];
    const metal: THREE.BufferGeometry[] = [];
    rocks.push(makeRock(0.3, 1, 81 + side, [0.95, 1.2, 0.95], [side * 0.1, -0.3, 0.0]));
    rocks.push(makeRock(0.33, 2, 85 + side, [1.0, 0.95, 1.0], [side * 0.22, -0.76, 0.14]));
    rocks.push(makeRock(0.39, 2, 87 + side, [1.08, 0.9, 1.14], [side * 0.24, -1.08, 0.34]));
    // chunky stone knuckles
    rocks.push(rockGeo(0.12, 0, 89 + side, [1, 1, 1]));
    place(rocks[rocks.length - 1], [side * 0.08, -1.27, 0.52]);
    paintBoundsGradientY(rocks[rocks.length - 1], ROCK_STOPS);
    rocks.push(rockGeo(0.13, 0, 90 + side, [1, 1, 1]));
    place(rocks[rocks.length - 1], [side * 0.25, -1.29, 0.58]);
    paintBoundsGradientY(rocks[rocks.length - 1], ROCK_STOPS);
    rocks.push(rockGeo(0.11, 0, 91 + side, [1, 1, 1]));
    place(rocks[rocks.length - 1], [side * 0.42, -1.25, 0.5]);
    paintBoundsGradientY(rocks[rocks.length - 1], ROCK_STOPS);
    // elbow spike
    ice.push(makeCrystal(0.1, 0.42, 5, 83 + side, [side * 0.26, -0.42, -0.04], [0, 0, -side * 1.9], PALE_STOPS));
    // fist crystal knuckles
    ice.push(makeCrystal(0.09, 0.34, 5, 92 + side, [side * 0.12, -0.92, 0.56], [0.95, 0, -side * 0.2]));
    ice.push(makeCrystal(0.08, 0.3, 5, 93 + side, [side * 0.36, -0.94, 0.55], [0.9, 0, -side * 0.35], PALE_STOPS));
    ice.push(makeCrystal(0.105, 0.42, 5, 94 + side, [side * 0.24, -0.88, 0.34], [0.55, 0, -side * 0.1]));
    // bracer band
    const band = new THREE.TorusGeometry(0.29, 0.04, 7, 18);
    band.rotateX(Math.PI / 2);
    band.translate(side * 0.23, -0.72, 0.13);
    metal.push(band);

    const rockMesh = mesh(mergeGeo(rocks), rockMat, { name: `arm-rocks-${side}` });
    const iceMesh = mesh(mergeGeo(ice), iceMat, { name: `arm-ice-${side}` });
    const metalMesh = mesh(mergeGeo(metal), metalMat, { name: `arm-metal-${side}` });
    arm.add(rockMesh, iceMesh, metalMesh);
  }

  /* ---------------------------------------------------------------- */
  /* Head (head-local coordinates, pivot at neck)                      */
  /* ---------------------------------------------------------------- */
  const headRocks: THREE.BufferGeometry[] = [];
  const headIce: THREE.BufferGeometry[] = [];
  headRocks.push(makeRock(0.34, 2, 91, [0.92, 0.98, 0.9], [0, 0.16, 0.04]));
  headRocks.push(makeRock(0.26, 1, 92, [1.15, 0.42, 0.7], [0, 0.24, 0.28]));
  headRocks.push(makeRock(0.24, 1, 93, [1.05, 0.62, 0.95], [0, -0.06, 0.18]));

  // crown of ice
  headIce.push(makeCrystal(0.115, 0.36, 6, 95, [0, 0.32, -0.04], [-0.16, 0, 0]));
  for (const side of [-1, 1] as const) {
    headIce.push(makeCrystal(0.085, 0.32, 5, 96 + side, [side * 0.17, 0.3, -0.06], [-0.2, 0, -side * 0.42]));
    headIce.push(makeCrystal(0.07, 0.23, 5, 98 + side, [side * 0.3, 0.22, -0.1], [-0.25, 0, -side * 0.75], PALE_STOPS));
    // temple fins swept back
    headIce.push(makeCrystal(0.07, 0.3, 5, 101 + side, [side * 0.33, 0.12, -0.06], [-0.55, 0, -side * 1.15], PALE_STOPS));
    // frozen chin icicles
    headIce.push(makeCrystal(0.055, 0.24, 4, 103 + side, [side * 0.07, 0.04, 0.3], [Math.PI - 0.18, 0, side * 0.06], PALE_STOPS));
    headIce.push(makeCrystal(0.05, 0.19, 4, 105 + side, [side * 0.17, 0.06, 0.26], [Math.PI - 0.2, 0, side * 0.18], PALE_STOPS));
  }
  headIce.push(makeCrystal(0.06, 0.22, 4, 107, [0, 0.02, 0.32], [Math.PI - 0.14, 0, 0], PALE_STOPS));

  const headRocksMesh = mesh(mergeGeo(headRocks), rockMat, { name: 'head-rocks' });
  const headIceMesh = mesh(mergeGeo(headIce), iceMat, { name: 'head-ice' });

  // eyes (merged pair) + halos (merged pair)
  const eyeGeos: THREE.BufferGeometry[] = [];
  const eyeHaloGeos: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const eye = new THREE.SphereGeometry(0.07, 10, 8);
    place(eye, [side * 0.15, 0.15, 0.35], [0, side * 0.15, side * 0.3], [1.18, 0.55, 0.5]);
    eyeGeos.push(eye);
    const halo = new THREE.SphereGeometry(0.125, 8, 6);
    place(halo, [side * 0.155, 0.155, 0.365], [0, side * 0.15, side * 0.3], [1.18, 0.6, 0.5]);
    eyeHaloGeos.push(halo);
  }
  const eyesMesh = mesh(mergeGeo(eyeGeos), eyeMat, { name: 'eyes', shadow: false });
  const eyeHaloMesh = mesh(mergeGeo(eyeHaloGeos), eyeHaloMat, { name: 'eye-halos', shadow: false, renderOrder: 3 });
  // glowing forehead gem
  const foreheadGemGeo = gemGeo({ radius: 0.062, height: 0.2, sides: 5, seed: 111 });
  place(foreheadGemGeo, [0, 0.34, 0.3], [-0.5, 0, 0]);
  const foreheadMesh = mesh(foreheadGemGeo, coreHotMat, { name: 'forehead-gem', shadow: false });
  head.add(headRocksMesh, headIceMesh, eyesMesh, eyeHaloMesh, foreheadMesh);

  /* ---------------------------------------------------------------- */
  /* Ground aura, rune ring, team accent                               */
  /* ---------------------------------------------------------------- */
  const fillGeo = ringGeo(0.82, 1.72, 64, 2);
  paintRadial(fillGeo, 0.82, 1.72, [
    [0, '#000000'],
    [0.24, '#0c3f7a'],
    [0.5, '#1c7fc8'],
    [0.8, '#0a2e5c'],
    [1, '#000000'],
  ]);
  const innerFillGeo = ringGeo(0.84, 0.95, 56, 1);
  paintRadial(innerFillGeo, 0.84, 0.95, [
    [0, '#000000'],
    [0.5, '#6fd6ff'],
    [1, '#1f8fd8'],
  ]);
  const poolGeo = ringGeo(0.02, 1.2, 40, 2);
  paintRadial(poolGeo, 0.02, 1.2, [
    [0, '#0d3a6e'],
    [0.6, '#082848'],
    [1, '#000000'],
  ]);
  const auraFill = mesh(mergeGeo([fillGeo, innerFillGeo]), auraFillMat, { name: 'aura-fill', shadow: false, renderOrder: 1 });
  const auraPool = mesh(poolGeo, poolMat, { name: 'aura-pool', shadow: false, renderOrder: 0 });
  const glyphGeo = mergeGeo([
    runeRingGeo({ count: 10, radius: 1.22, size: 0.25, y: 0.032, seed: 3, barWidth: 0.06 }),
    dashesGeo({ count: 24, radius: 1.4, length: 0.095, width: 0.032, y: 0.03, longEvery: 4, longScale: 1.75 }),
    dashesGeo({ count: 12, radius: 1.02, length: 0.07, width: 0.028, y: 0.03 }),
  ]);
  const auraGlyph = mesh(glyphGeo, auraGlyphMat, { name: 'aura-glyphs', shadow: false, renderOrder: 1 });
  auraSpin.add(auraGlyph);
  const accentRing = ringGeo(1.5, 1.545, 64, 1);
  const accentDashes = dashesGeo({ count: 16, radius: 1.6, length: 0.1, width: 0.036, y: 0.028, longEvery: 4, longScale: 1.8 });
  const accentMesh = mesh(mergeGeo([accentRing, accentDashes]), accentMat, { name: 'team-accent', shadow: false, renderOrder: 1 });
  const accentRunes = mesh(runeRingGeo({ count: 8, radius: 1.74, size: 0.2, y: 0.028, seed: 21, barWidth: 0.06 }), accentGlowMat, {
    name: 'team-accent-runes',
    shadow: false,
    renderOrder: 1,
  });
  auraGroup.add(auraPool, auraFill, auraSpin, accentMesh, accentRunes);

  /* ---------------------------------------------------------------- */
  /* Floating ice shards + snow motes                                  */
  /* ---------------------------------------------------------------- */
  const rng = createRng(0xb1e0);
  interface Shard {
    mesh: THREE.Mesh;
    angle: number;
    radius: number;
    baseY: number;
    speed: number;
    phase: number;
  }
  const shards: Shard[] = [];
  const shardSpecs: [number, number, number, number, number][] = [
    [0.2, 1.42, 1.05, 0.08, 1.0],
    [1.45, 1.55, 1.55, 0.095, 0.82],
    [2.8, 1.34, 2.05, 0.07, 1.12],
    [4.1, 1.6, 1.28, 0.085, 0.9],
    [5.3, 1.3, 2.34, 0.065, 1.06],
  ];
  for (const [angle, radius, baseY, size, speed] of shardSpecs) {
    const g = gemGeo({ radius: size, height: size * 3.1, sides: 5, seed: 300 + shards.length, irregular: 0.16 });
    paintBoundsGradientY(g, PALE_STOPS);
    const m = mesh(g, shardMat, { name: 'orbit-shard', shadow: false });
    orbit.add(m);
    shards.push({ mesh: m, angle, radius, baseY, speed, phase: rng() * TAU });
  }

  const snowCount = 10;
  const snow = new Swarm(moteGeo(0.06), snowMat, snowCount, 'snow-motes');
  orbit.add(snow.mesh);
  const snowSeeds = Array.from({ length: snowCount }, () => ({
    angle: rng() * TAU,
    radius: 0.9 + rng() * 1.15,
    speed: 0.16 + rng() * 0.18,
    swirl: 0.35 + rng() * 0.5,
    rise: 1.8 + rng() * 1.6,
    size: 0.55 + rng() * 0.7,
    phase: rng(),
  }));

  /* ---------------------------------------------------------------- */
  /* Team accent                                                       */
  /* ---------------------------------------------------------------- */
  function setAccent(t: Faction): void {
    const c = ACCENT[t] ?? ACCENT.neutral;
    accentMat.color.set(c);
    accentGlowMat.emissive.set(c);
  }
  setAccent(team);

  /* ---------------------------------------------------------------- */
  /* Animation                                                         */
  /* ---------------------------------------------------------------- */
  let orbitAngle = 0;
  let auraAngle = 0;

  const pose = (ctx: PoseContext): void => {
    const t = ctx.time;
    const p = ctx.progress;
    const act = ctx.action;
    const dt = ctx.dt;

    /* ---- idle base ---- */
    const breathe = Math.sin(t * 1.55);
    let rootY = 0;
    let rootPitch = 0;
    let rootRoll = 0;
    const rootYaw = 0;
    let rootZ = 0;
    let upperY = UPPER_Y + breathe * 0.032;
    let upperPitch = breathe * 0.012;
    let upperRoll = Math.sin(t * 0.72) * 0.02;
    let upperYaw = Math.sin(t * 0.45) * 0.035;
    let upperS = 1 + breathe * 0.014;
    let headPitch = Math.sin(t * 1.55 + 0.5) * 0.035 - 0.03;
    let headYaw = Math.sin(t * 0.62 + 0.4) * 0.13;
    let headRoll = Math.sin(t * 0.9) * 0.025;
    let armRaise = 0;
    let armXL = Math.sin(t * 1.55 + 0.8) * 0.05;
    let armXR = Math.sin(t * 1.55 + 1.3) * 0.05;
    let armZL = -(0.13 + Math.sin(t * 1.55) * 0.025);
    let armZR = 0.13 + Math.sin(t * 1.55 + 0.3) * 0.025;
    let coreBoost = 1 + 0.16 * Math.sin(t * 2.7) + 0.07 * Math.sin(t * 5.3);
    let eyeBoost = 1 + 0.1 * Math.sin(t * 3.1 + 0.7);
    let auraVis = 1;
    let orbitSpeed = 0.55;
    let shardSpread = 1;
    let shardLift = 0;
    let shardVis = 1;

    /* ---- actions ---- */
    if (act === 'attack') {
      const wind = smoothstep(0, 0.3, p) * (1 - smoothstep(0.3, 0.5, p));
      const slam = smoothstep(0.3, 0.5, p) * (1 - smoothstep(0.58, 1, p));
      const shake = Math.sin(p * 62) * 0.024 * bell(p, 0.5, 0.8);
      armRaise += 2.62 * wind + 1.08 * slam;
      armZL += 0.22 * wind;
      armZR -= 0.22 * wind;
      upperPitch += -0.2 * wind + 0.34 * slam;
      rootZ += 0.28 * slam;
      rootY += 0.06 * wind - 0.1 * slam;
      rootPitch += 0.1 * slam;
      headPitch += -0.18 * wind + 0.22 * slam;
      coreBoost += 0.7 * wind + 2.3 * slam;
      eyeBoost += 1.2 * slam;
      orbitSpeed += 4.4 * wind + 3.2 * slam;
      shardSpread += 0.36 * wind - 0.16 * slam;
      auraVis *= 1 + 0.45 * slam;
      rootRoll += shake;
    } else if (act === 'cast') {
      const w = bell(p, 0, 1);
      armRaise += 1.35 * w;
      armZL -= 0.28 * w;
      armZR += 0.28 * w;
      upperPitch += -0.1 * w;
      rootY += 0.1 * w;
      coreBoost += 1.3 * w;
      eyeBoost += 0.8 * w;
      orbitSpeed += 2.6 * w;
      shardSpread += 0.3 * w;
      auraVis *= 1 + 0.4 * w;
    } else if (act === 'hit') {
      const w = Math.sin(Math.min(1, p / 0.26) * Math.PI * 0.5) * (1 - smoothstep(0.26, 1, p));
      upperPitch += -0.26 * w;
      upperRoll += Math.sin(p * 42) * 0.035 * w;
      rootZ += -0.16 * w;
      rootRoll += Math.sin(p * 36) * 0.03 * w;
      headPitch += -0.2 * w;
      armZL -= 0.34 * w;
      armZR += 0.34 * w;
      armXL -= 0.22 * w;
      armXR -= 0.22 * w;
      coreBoost *= 1 - 0.55 * w;
      eyeBoost *= 1 - 0.55 * w;
      auraVis *= 1 - 0.45 * w;
    } else if (act === 'dead') {
      const e = easeInOutCubic(p);
      rootY += -0.66 * e;
      rootPitch += 0.5 * e;
      rootRoll += 0.1 * e;
      upperPitch += 0.32 * e;
      upperY += -0.08 * e;
      upperS *= 1 - 0.05 * e;
      headPitch += 0.55 * e;
      headYaw = headYaw * (1 - e) + 0.26 * e;
      armXL = lerp(armXL, 0.28, e);
      armXR = lerp(armXR, 0.16, e);
      armZL = lerp(armZL, -0.58, e);
      armZR = lerp(armZR, 0.52, e);
      coreBoost *= Math.max(0, 1 - e * 1.12);
      eyeBoost *= Math.max(0, 1 - e * 1.25);
      auraVis *= Math.max(0, 1 - e * 1.15);
      orbitSpeed *= 1 - e;
      shardSpread *= 1 - 0.7 * e;
      shardLift -= 0.9 * e;
      shardVis = Math.max(0, 1 - e * 1.45);
      upperYaw *= 1 - 0.6 * e;
    } else if (act === 'spawn') {
      const e = easeOutCubic(p);
      rootY += lerp(-2.7, 0, e);
      rootPitch += lerp(0.44, 0, e);
      rootRoll += Math.sin(p * 9) * 0.055 * (1 - p);
      upperS *= lerp(0.86, 1, e);
      armRaise += 1.55 * bell(p, 0.18, 0.86);
      headPitch += -0.26 * bell(p, 0.1, 0.8);
      coreBoost *= lerp(0.06, 1, smoothstep(0.06, 0.5, p)) + 1.15 * bell(p, 0.26, 0.9);
      eyeBoost *= lerp(0.0, 1, smoothstep(0.18, 0.55, p)) + 0.6 * bell(p, 0.3, 0.82);
      auraVis *= smoothstep(0.1, 0.62, p) * (0.8 + 0.55 * bell(p, 0.3, 0.92));
      orbitSpeed += 4.2 * (1 - p);
      shardVis = smoothstep(0.16, 0.66, p);
      shardSpread *= lerp(1.8, 1, easeOutBack(p, 1.4));
      upperYaw += Math.sin(p * 12) * 0.08 * (1 - p);
    } else if (act === 'stunned') {
      rootRoll += Math.sin(t * 27) * 0.025;
      upperRoll += Math.sin(t * 31) * 0.03;
      headRoll += Math.sin(t * 23) * 0.08;
      coreBoost *= 0.55 + 0.25 * Math.sin(t * 17);
      auraVis *= 0.55;
    }

    /* ---- apply transforms ---- */
    root.position.set(0, rootY, rootZ);
    root.rotation.set(rootPitch, rootYaw, rootRoll);
    upper.position.set(0, upperY, 0);
    upper.rotation.set(upperPitch, upperYaw, upperRoll);
    upper.scale.set(upperS, upperS, upperS);
    head.rotation.set(headPitch, headYaw, headRoll);
    armL.rotation.set(-0.05 - armRaise + armXL, 0, armZL);
    armR.rotation.set(-0.05 - armRaise + armXR, 0, armZR);

    /* ---- glow pulses ---- */
    const coreClamp = Math.max(0, coreBoost);
    const eyeClamp = Math.max(0, eyeBoost);
    coreMat.emissiveIntensity = 2.0 * coreClamp;
    coreHotMat.emissiveIntensity = 2.7 * coreClamp;
    crackMat.emissiveIntensity = 1.9 * coreClamp;
    eyeMat.emissiveIntensity = 2.6 * eyeClamp;
    iceMat.emissiveIntensity = 0.22 + 0.07 * Math.sin(t * 1.9);
    coreHaloMat.opacity = clamp(0.32 * coreClamp, 0, 0.85);
    coreHaloBigMat.opacity = clamp(0.14 * coreClamp, 0, 0.6);
    eyeHaloMat.opacity = clamp(0.32 * eyeClamp, 0, 0.8);
    const coreScale = 1 + 0.04 * Math.sin(t * 2.3) + 0.05 * clamp(coreClamp - 1, -1, 2.4);
    coreGroup.scale.setScalar(Math.max(0.2, coreScale));

    /* ---- aura & orbit ---- */
    const auraClamped = Math.max(0, auraVis);
    orbitAngle += dt * orbitSpeed;
    auraAngle += dt * (0.14 + 0.25 * clamp(coreClamp - 1, 0, 2));
    auraSpin.rotation.y = auraAngle;
    const auraScale = 0.62 + 0.38 * clamp(auraClamped, 0, 1.25);
    auraGroup.scale.set(auraScale, 1, auraScale);
    auraFillMat.opacity = clamp(0.42 * auraClamped, 0, 1);
    poolMat.opacity = clamp(0.28 * auraClamped, 0, 1);
    accentMat.opacity = clamp(0.62 * auraClamped, 0, 1);
    auraGlyphMat.emissiveIntensity = clamp(1.55 * auraClamped, 0, 3.2);
    accentGlowMat.emissiveIntensity = clamp(1.25 * auraClamped, 0, 3);

    for (const s of shards) {
      const a = s.angle + orbitAngle * s.speed;
      const r = s.radius * shardSpread + Math.sin(t * 1.3 + s.phase) * 0.08;
      s.mesh.position.set(Math.cos(a) * r, s.baseY + shardLift + Math.sin(t * 1.7 + s.phase) * 0.14, Math.sin(a) * r);
      s.mesh.rotation.set(t * 0.5 + s.phase, -a, Math.sin(t * 0.9 + s.phase) * 0.4);
      const sc = Math.max(0.0001, shardVis * (0.86 + 0.14 * Math.sin(t * 2.1 + s.phase)));
      s.mesh.scale.setScalar(sc);
    }

    for (let i = 0; i < snowSeeds.length; i++) {
      const s = snowSeeds[i];
      const life = (((t * s.speed + s.phase) % 1) + 1) % 1;
      const a = s.angle + t * s.swirl + Math.sin(t * 0.8 + i) * 0.3;
      const r = s.radius * (0.72 + 0.5 * life);
      const y = 0.25 + life * s.rise + shardLift * 0.25;
      const sc = Math.max(0.0001, s.size * Math.sin(Math.PI * life) * shardVis);
      snow.set(i, Math.cos(a) * r, y, Math.sin(a) * r, sc, sc * 1.3, sc, t * 0.6 + i, a, 0);
    }
    snow.commit();
  };

  /* ---------------------------------------------------------------- */
  /* Runtime                                                           */
  /* ---------------------------------------------------------------- */
  const flashMats = [rockMat, iceMat, metalMat, coreMat, coreHotMat, eyeMat, crackMat, auraGlyphMat, accentGlowMat, shardMat];
  const rig = new ModelRuntime({
    group,
    height: 3.05,
    radius: 1.35,
    pose,
    flashMaterials: flashMats,
    onTeam: setAccent,
    durations: { attack: 0.8, hit: 0.36, dead: 1.1, spawn: 1.2, cast: 0.75 },
  });

  // Warm the pose once so emissive materials start at their designed levels.
  rig.update(0, { action: 'idle' });

  group.userData = { modelKind: 'monster', monsterType: 'blueBuff', facing: '+Z', team };
  return rig;
}
