/**
 * 绯红石像 (redBuff) — 熔岩魔像.
 * A hunched, top-heavy obsidian brute: dark basalt hide veined with molten
 * cracks, a blazing furnace heart in an iron ring, bronze-trimmed shoulder
 * slabs and a crown of literal fire plumes.
 * Height ≈ 3.05, footprint radius ≈ 1.45.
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
  hotMat,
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
  red: '#ff8a66',
  neutral: '#ffcf6b',
};

const OBSIDIAN: [number, string][] = [
  [0, '#120809'],
  [0.4, '#281214'],
  [0.75, '#4a1a17'],
  [1, '#7c2e20'],
];
const CRIMSON: [number, string][] = [
  [0, '#240c0e'],
  [0.4, '#4c1715'],
  [0.78, '#842a1c'],
  [1, '#c8462a'],
];
const HORN_STOPS: [number, string][] = [
  [0, '#1c0c0e'],
  [0.32, '#4a1614'],
  [0.64, '#8e2a18'],
  [0.88, '#e8641f'],
  [1, '#ffcf6a'],
];
const FLAME_STOPS: [number, string][] = [
  [0, '#fff4c0'],
  [0.22, '#ffd25a'],
  [0.5, '#ff8a22'],
  [0.8, '#e8401a'],
  [1, '#6e1208'],
];

function makeRock(
  radius: number,
  detail: number,
  seed: number,
  squash: Vec3,
  pos: Vec3,
  stops: [number, string][] = OBSIDIAN,
  rot: Vec3 = [0, 0, 0],
): THREE.BufferGeometry {
  const g = rockGeo(radius, detail, seed, squash);
  place(g, pos, rot);
  return paintBoundsGradientY(g, stops);
}

function makeCrystal(
  radius: number,
  height: number,
  sides: number,
  seed: number,
  pos: Vec3,
  rot: Vec3 = [0, 0, 0],
  stops: [number, string][] = CRIMSON,
): THREE.BufferGeometry {
  const g = gemGeo({ radius, height, sides, seed, irregular: 0.16 });
  place(g, pos, rot);
  return paintBoundsGradientY(g, stops);
}

function makeFlameGeo(points: Vec3[], r0: number, rMid: number): THREE.BufferGeometry {
  const g = tubeGeo(points, radiusProfile(r0, rMid, 0.012, 0.32), { segments: 10, radial: 7, flatten: [0.62, 1.2] });
  return paintBoundsGradientY(g, FLAME_STOPS);
}

export function createRedBuffModel(team: Faction = 'neutral'): AnimatedModel {
  const group = new THREE.Group();
  group.name = 'monster:redBuff';

  /* ---------------------------------------------------------------- */
  /* Materials                                                         */
  /* ---------------------------------------------------------------- */
  const obsidianMat = vcPbr({ roughness: 0.52, metalness: 0.24, emissive: '#3a0d05', emissiveIntensity: 0.32, ...RIM.warm });
  const crimsonMat = vcPbr({ roughness: 0.46, metalness: 0.3, emissive: '#4a1208', emissiveIntensity: 0.4, ...RIM.warm });
  const hornMat = vcPbr({ roughness: 0.32, metalness: 0.3, emissive: '#541506', emissiveIntensity: 0.45, ...RIM.warm });
  const ironMat = pbr({ color: '#2f2729', roughness: 0.36, metalness: 0.86, emissive: '#210a08', emissiveIntensity: 0.25, ...RIM.warm });
  const bronzeMat = pbr({ color: '#c78a46', roughness: 0.26, metalness: 0.92, emissive: '#4a2408', emissiveIntensity: 0.3, ...RIM.warm });
  const boneMat = pbr({ color: '#f0e2c6', roughness: 0.48, metalness: 0.08, ...RIM.warm });
  const coreMat = glowMat('#ff8a2a', 2.2);
  const coreHotMat = glowMat('#fff0b0', 3.0);
  const eyeMat = glowMat('#ffd36b', 2.9);
  const lavaMat = glowMat('#ff6a1f', 2.3);
  const lavaHotMat = glowMat('#ffd66a', 2.9);
  const coreHaloMat = additiveMat('#ff8a3a', 0.34);
  const coreHaloBigMat = additiveMat('#ff5a1f', 0.16);
  const eyeHaloMat = additiveMat('#ffb347', 0.36);
  const auraFillMat = additiveMat('#ffffff', 0.46, { vertexColors: true });
  const auraGlyphMat = glowMat('#ff8a3a', 1.55);
  const poolMat = additiveMat('#ffffff', 0.32, { vertexColors: true });
  const accentMat = additiveMat(ACCENT[team], 0.62);
  const accentGlowMat = glowMat(ACCENT[team], 1.25);
  const flameMat = hotMat();
  const emberMat = additiveMat('#ffb057', 0.95);
  const shardMat = glowMat('#ff8a2a', 1.8);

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
  const flamesRoot = new THREE.Group();
  flamesRoot.name = 'flame-mane';

  const UPPER_Y = 1.12;
  upper.position.set(0, UPPER_Y, 0);
  armL.position.set(-1.12, 1.02, 0.02);
  armR.position.set(1.12, 1.02, 0.02);
  head.position.set(0, 1.22, 0.42);
  upper.add(flamesRoot);

  group.add(root, auraGroup, orbit);
  root.add(upper);
  upper.add(head, armL, armR, coreGroup);

  /* ---------------------------------------------------------------- */
  /* Lower body                                                        */
  /* ---------------------------------------------------------------- */
  const lowerObsidian: THREE.BufferGeometry[] = [];
  const lowerCrimson: THREE.BufferGeometry[] = [];
  const lowerBronze: THREE.BufferGeometry[] = [];
  const lowerLava: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const sx = side;
    lowerObsidian.push(makeRock(0.43, 1, 11 + sx, [1.18, 0.6, 1.34], [sx * 0.62, 0.26, 0.1]));
    lowerObsidian.push(makeRock(0.33, 1, 15 + sx, [0.95, 1.06, 0.95], [sx * 0.62, 0.68, 0.02]));
    lowerCrimson.push(makeRock(0.24, 1, 17 + sx, [1.0, 0.76, 0.62], [sx * 0.62, 0.94, 0.28]));
    // dark obsidian toe claws
    for (let k = -1; k <= 1; k++) {
      const cx = sx * 0.62 + k * 0.19;
      const claw = tubeGeo(
        [
          [cx, 0.2, 0.5],
          [cx + k * 0.03, 0.13, 0.74],
          [cx + k * 0.05, 0.05, 0.94],
        ],
        radiusProfile(0.085, 0.07, 0.01, 0.3),
        { segments: 5, radial: 5 },
      );
      paintBoundsGradientY(claw, HORN_STOPS);
      lowerObsidian.push(claw);
    }
    // molten knee shard
    lowerCrimson.push(makeCrystal(0.075, 0.3, 4, 19 + sx, [sx * 0.62, 0.94, 0.42], [0.95, 0, -sx * 0.1], HORN_STOPS));
  }
  lowerObsidian.push(makeRock(0.58, 2, 21, [1.16, 0.72, 0.92], [0, 0.98, 0.0]));
  // armor belt: iron plate + bronze buckle, molten seam
  lowerObsidian.push(makeRock(0.26, 1, 23, [1.12, 0.76, 0.5], [0, 0.96, 0.44], CRIMSON));
  const beltBand = new THREE.TorusGeometry(0.5, 0.06, 6, 18);
  beltBand.rotateX(Math.PI / 2);
  beltBand.translate(0, 1.12, 0);
  lowerBronze.push(beltBand);
  lowerLava.push(
    tubeGeo(
      [
        [-0.46, 1.14, 0.18],
        [-0.32, 1.08, 0.36],
        [0, 1.1, 0.46],
        [0.32, 1.08, 0.36],
        [0.46, 1.14, 0.18],
      ],
      radiusProfile(0.04, 0.03, 0.012),
      { segments: 10, radial: 5 },
    ),
  );
  for (const side of [-1, 1] as const) {
    lowerLava.push(
      tubeGeo(
        [
          [side * 0.4, 0.88, 0.32],
          [side * 0.62, 0.84, 0.4],
          [side * 0.8, 0.88, 0.28],
        ],
        radiusProfile(0.034, 0.026, 0.01),
        { segments: 7, radial: 5 },
      ),
    );
  }
  root.add(
    mesh(mergeGeo(lowerObsidian), obsidianMat, { name: 'lower-obsidian' }),
    mesh(mergeGeo(lowerCrimson), crimsonMat, { name: 'lower-crimson' }),
    mesh(mergeGeo(lowerBronze), bronzeMat, { name: 'lower-bronze' }),
    mesh(mergeGeo(lowerLava), lavaMat, { name: 'lower-lava', shadow: false }),
  );

  /* ---------------------------------------------------------------- */
  /* Upper body (upper-local coordinates)                              */
  /* ---------------------------------------------------------------- */
  const upperObsidian: THREE.BufferGeometry[] = [];
  const upperCrimson: THREE.BufferGeometry[] = [];
  const upperIron: THREE.BufferGeometry[] = [];
  const upperBronze: THREE.BufferGeometry[] = [];
  const upperLava: THREE.BufferGeometry[] = [];

  upperObsidian.push(makeRock(0.56, 2, 31, [1.0, 0.9, 0.86], [0, 0.25, 0.03]));
  upperObsidian.push(makeRock(0.82, 2, 32, [1.32, 1.0, 0.92], [0, 0.72, 0.06]));
  upperObsidian.push(makeRock(0.58, 1, 33, [1.2, 0.92, 0.86], [0, 0.86, -0.38]));

  // Shoulders: obsidian boulders + crimson plate + iron cap + bronze rim + spikes
  for (const side of [-1, 1] as const) {
    const sx = side;
    upperObsidian.push(makeRock(0.52, 2, 51 + sx, [1.08, 0.92, 1.05], [sx * 1.0, 1.04, 0.0]));
    upperCrimson.push(makeRock(0.4, 2, 53 + sx, [1.06, 0.62, 0.98], [sx * 1.08, 1.32, -0.02]));
    upperIron.push(makeRock(0.3, 1, 55 + sx, [1.08, 0.52, 0.92], [sx * 1.06, 1.6, -0.04]));
    const rim = new THREE.TorusGeometry(0.45, 0.055, 6, 16);
    rim.rotateX(Math.PI / 2);
    rim.rotateZ(sx * 0.28);
    rim.translate(sx * 1.04, 1.18, 0.0);
    upperBronze.push(rim);
    // big horn-like pauldron spike + secondary
    upperCrimson.push(makeCrystal(0.15, 0.66, 5, 57 + sx, [sx * 1.16, 1.34, -0.02], [-0.12, 0, -sx * 0.56], CRIMSON));
    upperCrimson.push(makeCrystal(0.105, 0.46, 5, 59 + sx, [sx * 0.88, 1.44, -0.1], [-0.2, 0, -sx * 0.26], CRIMSON));
    // bronze studs
    for (let k = 0; k < 3; k++) {
      const stud = new THREE.SphereGeometry(0.055, 6, 5);
      stud.translate(sx * (0.72 + k * 0.22), 1.14 - k * 0.02, 0.46 - Math.abs(k - 1) * 0.06);
      upperBronze.push(stud);
    }
    // shoulder crack
    upperLava.push(
      tubeGeo(
        [
          [sx * 0.82, 1.22, 0.34],
          [sx * 0.98, 1.3, 0.26],
          [sx * 1.12, 1.22, 0.14],
          [sx * 1.18, 1.08, 0.06],
        ],
        radiusProfile(0.04, 0.03, 0.01),
        { segments: 8, radial: 5 },
      ),
    );
  }

  // Dorsal spines
  upperCrimson.push(makeCrystal(0.14, 0.56, 5, 71, [0, 1.08, -0.52], [-0.78, 0, 0], CRIMSON));
  upperCrimson.push(makeCrystal(0.11, 0.44, 5, 72, [0, 0.84, -0.62], [-0.98, 0, 0], CRIMSON));
  for (const side of [-1, 1] as const) {
    upperCrimson.push(makeCrystal(0.1, 0.4, 5, 73 + side, [side * 0.32, 0.98, -0.48], [-0.82, 0, -side * 0.34], CRIMSON));
  }

  // Lava veins hugging the chest / belly surface (upper-local).
  const chestFront = (x: number, y: number, lift = 0.075): number => {
    const nx = x / 1.1;
    const ny = (y - 0.72) / 0.84;
    const q = Math.max(0.05, 1 - nx * nx - ny * ny);
    return 0.06 + (0.76 + lift) * Math.sqrt(q);
  };
  const onChest = (pts: [number, number][], lift = 0.075): Vec3[] =>
    pts.map(([x, y]) => [x, y, chestFront(x, y, lift) + (y < 0.3 ? -0.03 : 0)] as Vec3);
  const chestCracks: Vec3[][] = [
    onChest([
      [-0.28, 0.88],
      [-0.46, 1.02],
      [-0.68, 1.08],
      [-0.86, 1.08],
    ]),
    onChest([
      [0.28, 0.88],
      [0.46, 1.02],
      [0.68, 1.08],
      [0.86, 1.08],
    ]),
    onChest([
      [-0.27, 0.56],
      [-0.4, 0.42],
      [-0.53, 0.3],
    ]),
    onChest([
      [0.27, 0.56],
      [0.4, 0.42],
      [0.53, 0.3],
    ]),
    onChest([
      [0.02, 0.5],
      [0.08, 0.34],
      [-0.04, 0.16],
    ]),
    onChest([
      [-0.3, 0.14],
      [-0.08, 0.06],
      [0.18, 0.1],
      [0.36, 0.04],
    ]),
    [
      [0.0, 1.14, -0.62],
      [0.07, 0.98, -0.8],
      [0.03, 0.8, -0.92],
      [-0.05, 0.6, -0.86],
    ],
  ];
  for (const path of chestCracks) {
    upperLava.push(tubeGeo(path, radiusProfile(0.042, 0.032, 0.008), { segments: 9, radial: 5 }));
  }

  // Neck collar (iron ring + bronze front studs)
  const collar = new THREE.TorusGeometry(0.44, 0.085, 6, 18);
  collar.rotateX(Math.PI / 2);
  collar.translate(0, 1.18, 0.03);
  upperIron.push(collar);

  upper.add(
    mesh(mergeGeo(upperObsidian), obsidianMat, { name: 'upper-obsidian' }),
    mesh(mergeGeo(upperCrimson), crimsonMat, { name: 'upper-crimson' }),
    mesh(mergeGeo(upperIron), ironMat, { name: 'upper-iron' }),
    mesh(mergeGeo(upperBronze), bronzeMat, { name: 'upper-bronze' }),
    mesh(mergeGeo(upperLava), lavaMat, { name: 'upper-lava', shadow: false }),
  );

  /* ---------------------------------------------------------------- */
  /* Furnace core (upper-local; group sits in front of the chest)      */
  /* ---------------------------------------------------------------- */
  coreGroup.position.set(0, 0.72, 0.72);
  const coreOrb = makeGlowOrb(0.2, coreMat, coreHaloMat, 1.95, 16);
  const coreHotMesh = mesh(new THREE.SphereGeometry(0.095, 12, 8), coreHotMat, { shadow: false, name: 'core-heart' });
  const coreHaloBig = mesh(new THREE.SphereGeometry(0.4, 14, 8), coreHaloBigMat, { shadow: false, name: 'core-halo-big', renderOrder: 2 });
  coreGroup.add(coreOrb, coreHotMesh, coreHaloBig);

  const coreRingParts: THREE.BufferGeometry[] = [];
  const coreRing = new THREE.TorusGeometry(0.32, 0.062, 7, 22);
  coreRing.translate(0, 0, -0.02);
  coreRingParts.push(coreRing);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.26;
    const bolt = new THREE.SphereGeometry(0.066, 6, 5);
    bolt.translate(Math.cos(a) * 0.32, Math.sin(a) * 0.32, 0.04);
    coreRingParts.push(bolt);
  }
  const coreRingMesh = mesh(mergeGeo(coreRingParts), ironMat, { name: 'core-ring', shadow: false });
  const coreSpikeGeos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.52;
    const long = i % 2 === 0;
    const spike = makeCrystal(0.065, long ? 0.3 : 0.22, 4, 140 + i, [Math.cos(a) * 0.35, Math.sin(a) * 0.35, -0.02], [0, 0, a - Math.PI / 2], CRIMSON);
    coreSpikeGeos.push(spike);
  }
  const coreSpikeMesh = mesh(mergeGeo(coreSpikeGeos), crimsonMat, { name: 'core-spikes', shadow: false });
  coreGroup.add(coreRingMesh, coreSpikeMesh);

  /* ---------------------------------------------------------------- */
  /* Arms (arm-local, pivot at shoulder)                               */
  /* ---------------------------------------------------------------- */
  for (const side of [-1, 1] as const) {
    const arm = side < 0 ? armL : armR;
    const obs: THREE.BufferGeometry[] = [];
    const crim: THREE.BufferGeometry[] = [];
    const iron: THREE.BufferGeometry[] = [];
    const bronze: THREE.BufferGeometry[] = [];
    const lava: THREE.BufferGeometry[] = [];

    obs.push(makeRock(0.37, 1, 81 + side, [0.95, 1.15, 0.95], [side * 0.12, -0.34, 0.02]));
    obs.push(makeRock(0.41, 2, 83 + side, [1.02, 0.98, 1.05], [side * 0.22, -0.8, 0.18]));
    obs.push(makeRock(0.47, 2, 85 + side, [1.1, 0.9, 1.16], [side * 0.26, -1.16, 0.42]));
    // knuckle rocks
    obs.push(makeRock(0.15, 0, 86 + side, [1, 1, 1], [side * 0.08, -1.4, 0.6]));
    obs.push(makeRock(0.16, 0, 87 + side, [1, 1, 1], [side * 0.27, -1.42, 0.66]));
    obs.push(makeRock(0.14, 0, 88 + side, [1, 1, 1], [side * 0.46, -1.38, 0.58]));

    // iron bracer plate on outer forearm
    iron.push(makeRock(0.28, 1, 89 + side, [0.72, 0.6, 1.0], [side * 0.5, -0.8, 0.2]));
    // bronze bands
    const bracer = new THREE.TorusGeometry(0.32, 0.05, 6, 14);
    bracer.rotateX(Math.PI / 2);
    bracer.translate(side * 0.23, -0.68, 0.16);
    bronze.push(bracer);
    const knuckleBand = new THREE.TorusGeometry(0.3, 0.048, 6, 14);
    knuckleBand.rotateX(Math.PI / 2);
    knuckleBand.rotateZ(side * 0.2);
    knuckleBand.translate(side * 0.26, -1.1, 0.4);
    bronze.push(knuckleBand);
    // elbow spike + forearm crystal
    crim.push(makeCrystal(0.11, 0.48, 5, 91 + side, [side * 0.32, -0.5, -0.06], [0, 0, -side * 1.82], CRIMSON));
    crim.push(makeCrystal(0.085, 0.34, 5, 93 + side, [side * 0.5, -1.02, 0.28], [0.1, 0, -side * 1.25], CRIMSON));
    // lava cracks hugging the fist top, forearm and upper arm
    lava.push(
      tubeGeo(
        [
          [side * 0.1, -0.86, 0.86],
          [side * 0.22, -0.96, 0.84],
          [side * 0.34, -1.02, 0.68],
        ],
        radiusProfile(0.038, 0.028, 0.01),
        { segments: 8, radial: 5 },
      ),
    );
    lava.push(
      tubeGeo(
        [
          [side * 0.18, -0.68, 0.62],
          [side * 0.3, -0.6, 0.54],
          [side * 0.4, -0.5, 0.42],
        ],
        radiusProfile(0.036, 0.026, 0.01),
        { segments: 8, radial: 5 },
      ),
    );
    lava.push(
      tubeGeo(
        [
          [side * 0.1, -0.16, 0.42],
          [side * 0.22, -0.3, 0.42],
          [side * 0.32, -0.46, 0.34],
        ],
        radiusProfile(0.032, 0.024, 0.008),
        { segments: 7, radial: 5 },
      ),
    );

    arm.add(
      mesh(mergeGeo(obs), obsidianMat, { name: `arm-obsidian-${side}` }),
      mesh(mergeGeo(crim), crimsonMat, { name: `arm-crimson-${side}` }),
      mesh(mergeGeo(iron), ironMat, { name: `arm-iron-${side}` }),
      mesh(mergeGeo(bronze), bronzeMat, { name: `arm-bronze-${side}` }),
      mesh(mergeGeo(lava), lavaMat, { name: `arm-lava-${side}`, shadow: false }),
    );
  }

  /* ---------------------------------------------------------------- */
  /* Head (head-local, pivot at neck)                                  */
  /* ---------------------------------------------------------------- */
  const headObsidian: THREE.BufferGeometry[] = [];
  const headCrimson: THREE.BufferGeometry[] = [];
  const headHorns: THREE.BufferGeometry[] = [];
  const headIron: THREE.BufferGeometry[] = [];

  headObsidian.push(makeRock(0.36, 2, 101, [1.02, 0.9, 0.95], [0, 0.14, 0.06]));
  headObsidian.push(makeRock(0.26, 1, 102, [1.2, 0.44, 0.72], [0, 0.28, 0.24]));
  for (const side of [-1, 1] as const) {
    headObsidian.push(makeRock(0.16, 1, 103 + side, [1.0, 0.82, 0.86], [side * 0.28, 0.05, 0.22]));
  }
  headCrimson.push(makeRock(0.27, 1, 105, [0.98, 0.62, 0.96], [0, -0.08, 0.22]));

  // sweeping horns
  for (const side of [-1, 1] as const) {
    const sx = side;
    headHorns.push(
      tubeGeo(
        [
          [sx * 0.29, 0.31, 0.0],
          [sx * 0.46, 0.41, 0.0],
          [sx * 0.61, 0.51, 0.05],
          [sx * 0.71, 0.62, 0.14],
          [sx * 0.69, 0.74, 0.22],
        ],
        radiusProfile(0.12, 0.1, 0.008, 0.36),
        { segments: 12, radial: 7 },
      ),
    );
    paintBoundsGradientY(headHorns[headHorns.length - 1], HORN_STOPS);
    headHorns.push(
      tubeGeo(
        [
          [sx * 0.3, 0.17, 0.12],
          [sx * 0.42, 0.26, 0.18],
          [sx * 0.52, 0.38, 0.26],
        ],
        radiusProfile(0.062, 0.045, 0.008),
        { segments: 8, radial: 6 },
      ),
    );
    paintBoundsGradientY(headHorns[headHorns.length - 1], HORN_STOPS);
    headHorns.push(
      tubeGeo(
        [
          [sx * 0.34, 0.04, 0.1],
          [sx * 0.48, 0.08, 0.2],
          [sx * 0.58, 0.18, 0.3],
        ],
        radiusProfile(0.052, 0.036, 0.008),
        { segments: 8, radial: 6 },
      ),
    );
    paintBoundsGradientY(headHorns[headHorns.length - 1], HORN_STOPS);
  }
  // brow crest plate
  headIron.push(makeRock(0.17, 1, 107, [1.25, 0.62, 0.5], [0, 0.36, 0.27]));

  const headObsMesh = mesh(mergeGeo(headObsidian), obsidianMat, { name: 'head-obsidian' });
  const headCrimMesh = mesh(mergeGeo(headCrimson), crimsonMat, { name: 'head-crimson' });
  const headHornMesh = mesh(mergeGeo(headHorns), hornMat, { name: 'head-horns' });
  const headIronMesh = mesh(mergeGeo(headIron), ironMat, { name: 'head-iron' });

  // eyes
  const eyeGeos: THREE.BufferGeometry[] = [];
  const eyeHaloGeos: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const eye = new THREE.SphereGeometry(0.074, 10, 8);
    place(eye, [side * 0.155, 0.15, 0.43], [0, side * 0.12, side * 0.34], [1.28, 0.52, 0.42]);
    eyeGeos.push(eye);
    const halo = new THREE.SphereGeometry(0.12, 8, 6);
    place(halo, [side * 0.16, 0.155, 0.445], [0, side * 0.12, side * 0.34], [1.2, 0.58, 0.42]);
    eyeHaloGeos.push(halo);
  }
  const eyesMesh = mesh(mergeGeo(eyeGeos), eyeMat, { name: 'eyes', shadow: false });
  const eyeHaloMesh = mesh(mergeGeo(eyeHaloGeos), eyeHaloMat, { name: 'eye-halos', shadow: false, renderOrder: 3 });

  // molten mouth + fangs + forehead gem
  const mouth = new THREE.SphereGeometry(0.11, 12, 8);
  place(mouth, [0, -0.02, 0.5], [0, 0, 0], [1.25, 0.42, 0.42]);
  const mouthMesh = mesh(mouth, lavaHotMat, { name: 'mouth-glow', shadow: false });
  const fangGeos: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const fang = gemGeo({ radius: 0.036, height: 0.16, sides: 4, seed: 111 + side, irregular: 0.05 });
    place(fang, [side * 0.14, 0.06, 0.52], [Math.PI - 0.16, 0, side * 0.08]);
    fangGeos.push(fang);
  }
  const fangMesh = mesh(mergeGeo(fangGeos), boneMat, { name: 'fangs' });
  const foreheadGem = gemGeo({ radius: 0.058, height: 0.17, sides: 4, seed: 115, irregular: 0.08 });
  place(foreheadGem, [0, 0.36, 0.4], [-0.42, 0, 0]);
  const foreheadMesh = mesh(foreheadGem, lavaHotMat, { name: 'forehead-gem', shadow: false });

  head.add(headObsMesh, headCrimMesh, headHornMesh, headIronMesh, eyesMesh, eyeHaloMesh, mouthMesh, fangMesh, foreheadMesh);

  /* ---------------------------------------------------------------- */
  /* Flame mane (upper-local; each plume flickers individually)        */
  /* ---------------------------------------------------------------- */
  interface Plume {
    mesh: THREE.Mesh;
    phase: number;
    baseRx: number;
    baseRz: number;
  }
  const plumes: Plume[] = [];
  const plumeSpecs: { base: Vec3; pts: Vec3[]; r0: number; rMid: number; rz: number; rx: number }[] = [
    { base: [0.16, 1.18, -0.34], pts: [[0, 0, 0], [0.04, 0.2, -0.06], [0.12, 0.4, -0.16], [0.18, 0.58, -0.26], [0.15, 0.74, -0.36]], r0: 0.16, rMid: 0.21, rz: 0.18, rx: -0.12 },
    { base: [-0.16, 1.16, -0.36], pts: [[0, 0, 0], [-0.05, 0.22, -0.07], [-0.14, 0.42, -0.18], [-0.2, 0.58, -0.3], [-0.16, 0.72, -0.42]], r0: 0.16, rMid: 0.2, rz: -0.18, rx: -0.14 },
    { base: [-0.82, 1.24, -0.28], pts: [[-0.04, 0, 0], [-0.14, 0.2, -0.08], [-0.28, 0.38, -0.2], [-0.38, 0.52, -0.32], [-0.36, 0.64, -0.42]], r0: 0.13, rMid: 0.17, rz: -0.42, rx: -0.16 },
    { base: [0.84, 1.22, -0.28], pts: [[0.04, 0, 0], [0.16, 0.16, -0.08], [0.3, 0.32, -0.18], [0.42, 0.44, -0.28], [0.42, 0.56, -0.38]], r0: 0.12, rMid: 0.16, rz: 0.46, rx: -0.16 },
    { base: [-0.56, 1.08, -0.44], pts: [[-0.04, 0, 0], [-0.1, 0.14, -0.1], [-0.2, 0.28, -0.22], [-0.24, 0.42, -0.34]], r0: 0.11, rMid: 0.14, rz: -0.3, rx: -0.3 },
    { base: [0.54, 1.06, -0.46], pts: [[0.03, 0, 0], [0.1, 0.16, -0.1], [0.2, 0.3, -0.22], [0.26, 0.44, -0.34]], r0: 0.11, rMid: 0.14, rz: 0.3, rx: -0.3 },
    { base: [0.0, 1.08, -0.5], pts: [[0, 0, 0], [0.02, 0.18, -0.1], [0.06, 0.36, -0.24], [0.04, 0.54, -0.38]], r0: 0.12, rMid: 0.15, rz: 0, rx: -0.34 },
  ];
  for (let i = 0; i < plumeSpecs.length; i++) {
    const spec = plumeSpecs[i];
    const g = makeFlameGeo(spec.pts, spec.r0, spec.rMid);
    const m = mesh(g, flameMat, { name: `flame-${i}`, shadow: false });
    m.position.set(spec.base[0], spec.base[1], spec.base[2]);
    m.rotation.set(spec.rx, 0, spec.rz);
    flamesRoot.add(m);
    plumes.push({ mesh: m, phase: i * 1.37 + 0.4, baseRx: spec.rx, baseRz: spec.rz });
  }

  /* ---------------------------------------------------------------- */
  /* Aura, team accent, orbit shards, embers                           */
  /* ---------------------------------------------------------------- */
  const fillGeo = ringGeo(0.86, 1.84, 48, 2);
  paintRadial(fillGeo, 0.86, 1.84, [
    [0, '#000000'],
    [0.24, '#5c1c0c'],
    [0.5, '#d2521c'],
    [0.8, '#3a1208'],
    [1, '#000000'],
  ]);
  const innerFillGeo = ringGeo(0.88, 0.99, 44, 1);
  paintRadial(innerFillGeo, 0.88, 0.99, [
    [0, '#000000'],
    [0.5, '#ffb45a'],
    [1, '#c2441c'],
  ]);
  const poolGeo = ringGeo(0.02, 1.26, 40, 2);
  paintRadial(poolGeo, 0.02, 1.26, [
    [0, '#5a1c0a'],
    [0.6, '#2c0d06'],
    [1, '#000000'],
  ]);
  const auraFill = mesh(mergeGeo([fillGeo, innerFillGeo]), auraFillMat, { name: 'aura-fill', shadow: false, renderOrder: 1 });
  const auraPool = mesh(poolGeo, poolMat, { name: 'aura-pool', shadow: false, renderOrder: 0 });
  const glyphGeo = mergeGeo([
    runeRingGeo({ count: 8, radius: 1.28, size: 0.26, y: 0.032, seed: 7, barWidth: 0.06 }),
    dashesGeo({ count: 24, radius: 1.48, length: 0.1, width: 0.034, y: 0.03, longEvery: 4, longScale: 1.75 }),
    dashesGeo({ count: 12, radius: 1.06, length: 0.075, width: 0.03, y: 0.03 }),
  ]);
  const auraGlyph = mesh(glyphGeo, auraGlyphMat, { name: 'aura-glyphs', shadow: false, renderOrder: 1 });
  auraSpin.add(auraGlyph);
  const accentRing = ringGeo(1.58, 1.625, 48, 1);
  const accentDashes = dashesGeo({ count: 16, radius: 1.68, length: 0.1, width: 0.036, y: 0.028, longEvery: 4, longScale: 1.8 });
  const accentMesh = mesh(mergeGeo([accentRing, accentDashes]), accentMat, { name: 'team-accent', shadow: false, renderOrder: 1 });
  const accentRunes = mesh(runeRingGeo({ count: 6, radius: 1.82, size: 0.21, y: 0.028, seed: 17, barWidth: 0.06 }), accentGlowMat, {
    name: 'team-accent-runes',
    shadow: false,
    renderOrder: 1,
  });
  auraGroup.add(auraPool, auraFill, auraSpin, accentMesh, accentRunes);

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
    [0.5, 1.32, 1.7, 0.065, 1.0],
    [2.1, 1.55, 2.15, 0.08, 0.84],
    [3.7, 1.25, 2.55, 0.06, 1.1],
    [5.1, 1.62, 1.5, 0.07, 0.92],
  ];
  for (const [angle, radius, baseY, size, speed] of shardSpecs) {
    const g = gemGeo({ radius: size, height: size * 3.0, sides: 4, seed: 200 + shards.length, irregular: 0.16 });
    const m = mesh(g, shardMat, { name: 'ember-shard', shadow: false });
    orbit.add(m);
    shards.push({ mesh: m, angle, radius, baseY, speed, phase: shards.length * 1.7 });
  }

  const rng = createRng(0x1a7a);
  const emberCount = 12;
  const embers = new Swarm(moteGeo(0.052), emberMat, emberCount, 'embers');
  orbit.add(embers.mesh);
  const emberSeeds = Array.from({ length: emberCount }, () => ({
    angle: rng() * TAU,
    radius: 0.75 + rng() * 1.05,
    speed: 0.2 + rng() * 0.22,
    swirl: 0.4 + rng() * 0.6,
    rise: 2.0 + rng() * 1.5,
    size: 0.42 + rng() * 0.55,
    phase: rng(),
  }));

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
    const breathe = Math.sin(t * 1.32);
    const breathe2 = Math.sin(t * 1.32 + 0.5);
    let rootY = 0;
    let rootPitch = 0;
    let rootRoll = 0;
    const rootYaw = 0;
    let rootZ = 0;
    let upperY = UPPER_Y + breathe * 0.04;
    let upperPitch = 0.08 + breathe * 0.016;
    let upperRoll = Math.sin(t * 0.6) * 0.025;
    const upperYaw = Math.sin(t * 0.42) * 0.04;
    let upperS = 1 + breathe * 0.02;
    let headPitch = 0.05 + Math.sin(t * 1.32 + 0.9) * 0.04;
    let headYaw = Math.sin(t * 0.52 + 0.3) * 0.12;
    let headRoll = Math.sin(t * 0.8) * 0.03;
    let armRaise = 0;
    let armXL = Math.sin(t * 1.32 + 0.7) * 0.045;
    let armXR = Math.sin(t * 1.32 + 1.1) * 0.045;
    let armZL = -(0.19 + breathe2 * 0.02);
    let armZR = 0.19 + breathe2 * 0.02;
    let coreBoost = 1 + 0.18 * Math.sin(t * 3.2) + 0.08 * Math.sin(t * 6.4 + 0.6);
    let eyeBoost = 1 + 0.12 * Math.sin(t * 3.6 + 0.8);
    let flameBoost = 1 + 0.12 * Math.sin(t * 4.3);
    let auraVis = 1;
    let orbitSpeed = 0.5;
    let shardSpread = 1;
    let shardLift = 0;
    let shardVis = 1;
    let emberSpeed = 1;

    /* ---- actions ---- */
    if (act === 'attack') {
      const wind = smoothstep(0, 0.3, p) * (1 - smoothstep(0.3, 0.48, p));
      const slam = smoothstep(0.3, 0.5, p) * (1 - smoothstep(0.58, 1, p));
      const shake = Math.sin(p * 58) * 0.03 * bell(p, 0.5, 0.82);
      armRaise += 2.62 * wind + 1.05 * slam;
      armZL += 0.24 * wind;
      armZR -= 0.24 * wind;
      upperPitch += -0.24 * wind + 0.38 * slam;
      rootZ += 0.36 * slam;
      rootY += 0.09 * wind - 0.15 * slam;
      rootPitch += 0.1 * slam;
      headPitch += -0.2 * wind + 0.28 * slam;
      coreBoost += 0.8 * wind + 2.5 * slam;
      eyeBoost += 1.3 * slam;
      flameBoost += 0.22 * wind + 1.0 * slam;
      orbitSpeed += 4.6 * wind + 3.4 * slam;
      emberSpeed += 2.2 * slam;
      auraVis *= 1 + 0.5 * slam;
      rootRoll += shake;
    } else if (act === 'cast') {
      const w = bell(p, 0, 1);
      armRaise += 1.4 * w;
      armZL -= 0.3 * w;
      armZR += 0.3 * w;
      rootY += 0.12 * w;
      upperPitch += -0.14 * w;
      coreBoost += 1.4 * w;
      flameBoost += 0.5 * w;
      orbitSpeed += 2.8 * w;
      auraVis *= 1 + 0.45 * w;
    } else if (act === 'hit') {
      const w = Math.sin(Math.min(1, p / 0.26) * Math.PI * 0.5) * (1 - smoothstep(0.26, 1, p));
      upperPitch += -0.3 * w;
      upperRoll += Math.sin(p * 40) * 0.04 * w;
      rootZ += -0.2 * w;
      rootRoll += Math.sin(p * 34) * 0.034 * w;
      headPitch += -0.22 * w;
      armZL -= 0.36 * w;
      armZR += 0.36 * w;
      armXL -= 0.24 * w;
      armXR -= 0.24 * w;
      coreBoost *= 1 - 0.55 * w;
      eyeBoost *= 1 - 0.55 * w;
      flameBoost *= 1 - 0.45 * w;
      auraVis *= 1 - 0.4 * w;
    } else if (act === 'dead') {
      const e = easeInOutCubic(p);
      rootY += -0.72 * e;
      rootPitch += 0.46 * e;
      rootRoll += 0.14 * e;
      upperPitch += 0.36 * e;
      upperY += -0.1 * e;
      upperS *= 1 - 0.06 * e;
      headPitch += 0.52 * e;
      headYaw = headYaw * (1 - e) + 0.22 * e;
      armXL = lerp(armXL, 0.22, e);
      armXR = lerp(armXR, 0.16, e);
      armZL = lerp(armZL, -0.62, e);
      armZR = lerp(armZR, 0.56, e);
      coreBoost *= Math.max(0, 1 - e * 1.15);
      eyeBoost *= Math.max(0, 1 - e * 1.3);
      flameBoost *= Math.max(0, 1 - e * 1.65);
      auraVis *= Math.max(0, 1 - e * 1.2);
      orbitSpeed *= 1 - e;
      emberSpeed *= 1 - e;
      shardSpread *= 1 - 0.65 * e;
      shardLift -= 0.85 * e;
      shardVis = Math.max(0, 1 - e * 1.4);
    } else if (act === 'spawn') {
      const e = easeOutCubic(p);
      rootY += lerp(-2.8, 0, e);
      rootPitch += lerp(0.42, 0, e);
      rootRoll += Math.sin(p * 9) * 0.06 * (1 - p);
      upperS *= lerp(0.86, 1, e);
      armRaise += 1.55 * bell(p, 0.18, 0.86);
      headPitch += -0.24 * bell(p, 0.1, 0.8);
      coreBoost *= lerp(0.05, 1, smoothstep(0.06, 0.5, p)) + 1.2 * bell(p, 0.26, 0.9);
      eyeBoost *= lerp(0, 1, smoothstep(0.18, 0.55, p)) + 0.6 * bell(p, 0.3, 0.82);
      flameBoost *= smoothstep(0.05, 0.5, p) * (1 + 0.7 * bell(p, 0.25, 0.9));
      auraVis *= smoothstep(0.08, 0.6, p) * (0.8 + 0.55 * bell(p, 0.3, 0.92));
      orbitSpeed += 4.2 * (1 - p);
      emberSpeed += 2.4 * (1 - p);
      shardVis = smoothstep(0.16, 0.66, p);
      shardSpread *= lerp(1.8, 1, easeOutBack(p, 1.4));
    } else if (act === 'stunned') {
      rootRoll += Math.sin(t * 27) * 0.026;
      upperRoll += Math.sin(t * 31) * 0.032;
      headRoll += Math.sin(t * 23) * 0.09;
      coreBoost *= 0.55 + 0.25 * Math.sin(t * 17);
      flameBoost *= 0.6;
      auraVis *= 0.55;
    }

    /* ---- apply transforms ---- */
    root.position.set(0, rootY, rootZ);
    root.rotation.set(rootPitch, rootYaw, rootRoll);
    upper.position.set(0, upperY, 0);
    upper.rotation.set(upperPitch, upperYaw, upperRoll);
    upper.scale.set(upperS, upperS, upperS);
    head.rotation.set(headPitch, headYaw, headRoll);
    armL.rotation.set(-0.26 - armRaise + armXL, 0, armZL);
    armR.rotation.set(-0.26 - armRaise + armXR, 0, armZR);

    /* ---- glow pulses ---- */
    const coreClamp = Math.max(0, coreBoost);
    const eyeClamp = Math.max(0, eyeBoost);
    const flameClamp = Math.max(0, flameBoost);
    coreMat.emissiveIntensity = 2.2 * coreClamp;
    coreHotMat.emissiveIntensity = 3.0 * coreClamp;
    lavaMat.emissiveIntensity = 2.3 * coreClamp;
    lavaHotMat.emissiveIntensity = 2.9 * coreClamp;
    eyeMat.emissiveIntensity = 2.9 * eyeClamp;
    obsidianMat.emissiveIntensity = 0.3 + 0.07 * Math.sin(t * 2.1);
    crimsonMat.emissiveIntensity = 0.38 + 0.08 * Math.sin(t * 2.1 + 0.4);
    hornMat.emissiveIntensity = 0.42 + 0.1 * Math.sin(t * 2.4 + 0.8);
    coreHaloMat.opacity = clamp(0.32 * coreClamp, 0, 0.85);
    coreHaloBigMat.opacity = clamp(0.15 * coreClamp, 0, 0.6);
    eyeHaloMat.opacity = clamp(0.34 * eyeClamp, 0, 0.8);
    const coreScale = 1 + 0.045 * Math.sin(t * 2.6) + 0.05 * clamp(coreClamp - 1, -1, 2.4);
    coreGroup.scale.setScalar(Math.max(0.2, coreScale));

    // flame plumes: independent flicker + flare
    for (const pl of plumes) {
      const f1 = Math.sin(t * 7.2 + pl.phase);
      const f2 = Math.sin(t * 12.7 + pl.phase * 2.1);
      const sy = clamp(flameClamp, 0, 3) * (1 + 0.16 * f1 + 0.07 * f2);
      const sxz = (0.55 + 0.45 * clamp(flameClamp, 0, 2.2)) * (1 + 0.08 * Math.sin(t * 9.1 + pl.phase));
      pl.mesh.scale.set(Math.max(0.001, sxz), Math.max(0.001, sy), Math.max(0.001, sxz));
      pl.mesh.rotation.set(pl.baseRx + 0.09 * Math.sin(t * 6.6 + pl.phase), 0, pl.baseRz + 0.12 * Math.sin(t * 5.8 + pl.phase * 1.3));
    }

    /* ---- aura & orbit ---- */
    const auraClamped = Math.max(0, auraVis);
    orbitAngle += dt * orbitSpeed;
    auraAngle += dt * (0.13 + 0.24 * clamp(coreClamp - 1, 0, 2));
    auraSpin.rotation.y = auraAngle;
    const auraScale = 0.62 + 0.38 * clamp(auraClamped, 0, 1.25);
    auraGroup.scale.set(auraScale, 1, auraScale);
    auraFillMat.opacity = clamp(0.46 * auraClamped, 0, 1);
    poolMat.opacity = clamp(0.32 * auraClamped, 0, 1);
    accentMat.opacity = clamp(0.62 * auraClamped, 0, 1);
    auraGlyphMat.emissiveIntensity = clamp(1.55 * auraClamped, 0, 3.2);
    accentGlowMat.emissiveIntensity = clamp(1.25 * auraClamped, 0, 3);

    for (const s of shards) {
      const a = s.angle + orbitAngle * s.speed;
      const r = s.radius * shardSpread + Math.sin(t * 1.3 + s.phase) * 0.08;
      s.mesh.position.set(Math.cos(a) * r, s.baseY + shardLift + Math.sin(t * 1.7 + s.phase) * 0.14, Math.sin(a) * r);
      s.mesh.rotation.set(t * 0.6 + s.phase, -a, Math.sin(t * 0.9 + s.phase) * 0.4);
      s.mesh.scale.setScalar(Math.max(0.0001, shardVis * (0.86 + 0.14 * Math.sin(t * 2.1 + s.phase))));
    }

    for (let i = 0; i < emberSeeds.length; i++) {
      const s = emberSeeds[i];
      const life = (((t * s.speed * emberSpeed + s.phase) % 1) + 1) % 1;
      const a = s.angle + t * s.swirl + Math.sin(t * 0.9 + i) * 0.35;
      const r = s.radius * (0.72 + 0.55 * life) + Math.sin(t * 2.2 + i * 1.7) * 0.06;
      const y = 0.2 + life * s.rise + shardLift * 0.25;
      const sc = Math.max(0.0001, s.size * Math.sin(Math.PI * life) * shardVis * (0.85 + 0.2 * Math.sin(t * 8 + i)));
      embers.set(i, Math.cos(a) * r, y, Math.sin(a) * r, sc, sc * 1.35, sc, t * 0.8 + i, a, 0);
    }
    embers.commit();
  };

  /* ---------------------------------------------------------------- */
  /* Runtime                                                           */
  /* ---------------------------------------------------------------- */
  const flashMats = [
    obsidianMat,
    crimsonMat,
    hornMat,
    ironMat,
    bronzeMat,
    coreMat,
    coreHotMat,
    eyeMat,
    lavaMat,
    lavaHotMat,
    auraGlyphMat,
    accentGlowMat,
    shardMat,
  ];
  const rig = new ModelRuntime({
    group,
    height: 3.05,
    radius: 1.45,
    pose,
    flashMaterials: flashMats,
    onTeam: setAccent,
    durations: { attack: 0.85, hit: 0.36, dead: 1.1, spawn: 1.25, cast: 0.78 },
  });
  rig.update(0, { action: 'idle' });

  group.userData = { modelKind: 'monster', monsterType: 'redBuff', facing: '+Z', team };
  return rig;
}
