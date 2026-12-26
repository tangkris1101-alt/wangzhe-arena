/**
 * 暴君 (tyrant) — 巨型金角熔核魔龙 / 恶魔暴君.
 * A colossal hunched demon-dragon: obsidian-crimson hide, a blazing furnace
 * heart caged in gold, molten cracks spidering across the chest and pauldrons,
 * a crown of gold horns and brow spikes, furnace-fire plumes roaring off the
 * back, massive clawed arms and a heavy spiked tail.
 * Height ≈ 5.9 (horn tips), footprint radius ≈ 2.8.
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
  easeOutCubic,
  gemGeo,
  glowMat,
  hotMat,
  lerp,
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
  blobGeo,
} from './kit';
import { Swarm, moteGeo } from './fx';
import { ModelRuntime, type PoseContext } from './rig';

const ACCENT: Record<Faction, string> = {
  blue: '#69c4ff',
  red: '#ff8a66',
  neutral: '#ffcf6b',
};

const HIDE_STOPS: [number, string][] = [
  [0, '#140a0c'],
  [0.3, '#2a0f13'],
  [0.6, '#511819'],
  [0.85, '#74231c'],
  [1, '#9c3620'],
];
const DARK_STOPS: [number, string][] = [
  [0, '#0e0708'],
  [0.4, '#1f0d10'],
  [0.78, '#3d1418'],
  [1, '#6b211d'],
];
const IRON_STOPS: [number, string][] = [
  [0, '#141012'],
  [0.5, '#2e2629'],
  [0.85, '#574a45'],
  [1, '#8a7362'],
];
const BONE_STOPS: [number, string][] = [
  [0, '#9a8058'],
  [0.4, '#d6c093'],
  [0.8, '#f5ebd2'],
  [1, '#fffaec'],
];
const HORN_GOLD: [number, string][] = [
  [0, '#1e0c0e'],
  [0.28, '#4a1912'],
  [0.52, '#8e4a1a'],
  [0.76, '#e0a23e'],
  [0.92, '#ffe08a'],
  [1, '#fff6cf'],
];
const FLAME_STOPS: [number, string][] = [
  [0, '#fff8d6'],
  [0.2, '#ffd766'],
  [0.46, '#ff8f26'],
  [0.76, '#e8421a'],
  [1, '#641008'],
];

function blobPart(
  radius: number,
  wSeg: number,
  hSeg: number,
  noise: number,
  seed: number,
  squash: Vec3,
  pos: Vec3,
  stops: [number, string][],
  rot: Vec3 = [0, 0, 0],
  freq = 1.6,
): THREE.BufferGeometry {
  const g = blobGeo(radius, wSeg, hSeg, noise, seed, squash, freq);
  place(g, pos, rot);
  return paintBoundsGradientY(g, stops);
}

function rockPart(
  radius: number,
  detail: number,
  seed: number,
  squash: Vec3,
  pos: Vec3,
  stops: [number, string][] = IRON_STOPS,
  rot: Vec3 = [0, 0, 0],
): THREE.BufferGeometry {
  const g = rockGeo(radius, detail, seed, squash);
  place(g, pos, rot);
  return paintBoundsGradientY(g, stops);
}

function hornPart(
  points: Vec3[],
  r0: number,
  rMid: number,
  stops: [number, string][] = HORN_GOLD,
  radial = 8,
  segments = 12,
  flatten: [number, number] = [1, 1],
): THREE.BufferGeometry {
  const g = tubeGeo(points, radiusProfile(r0, rMid, 0.01, 0.34), { segments, radial, flatten });
  return paintBoundsGradientY(g, stops);
}

function gemPart(
  radius: number,
  height: number,
  sides: number,
  seed: number,
  pos: Vec3,
  rot: Vec3,
  stops: [number, string][] = HORN_GOLD,
  irregular = 0.14,
): THREE.BufferGeometry {
  const g = gemGeo({ radius, height, sides, seed, irregular });
  place(g, pos, rot);
  return paintBoundsGradientY(g, stops);
}

function flameGeo(points: Vec3[], r0: number, rMid: number): THREE.BufferGeometry {
  const g = tubeGeo(points, radiusProfile(r0, rMid, 0.02, 0.32), { segments: 12, radial: 8, flatten: [0.66, 1.15] });
  return paintBoundsGradientY(g, FLAME_STOPS);
}

export function createTyrantModel(team: Faction = 'neutral'): AnimatedModel {
  const group = new THREE.Group();
  group.name = 'monster:tyrant';

  /* ---------------------------------------------------------------- */
  /* Materials                                                         */
  /* ---------------------------------------------------------------- */
  const hideMat = vcPbr({ roughness: 0.62, metalness: 0.2, emissive: '#2a0a05', emissiveIntensity: 0.3, ...RIM.warm });
  const darkMat = vcPbr({ roughness: 0.46, metalness: 0.34, emissive: '#2c0a06', emissiveIntensity: 0.32, ...RIM.warm });
  const ironMat = vcPbr({ roughness: 0.36, metalness: 0.82, emissive: '#1a0808', emissiveIntensity: 0.2, ...RIM.warm });
  const goldMat = pbr({ color: '#e6b04a', roughness: 0.24, metalness: 0.92, emissive: '#4a2a08', emissiveIntensity: 0.3, ...RIM.warm });
  const hornMat = vcPbr({ roughness: 0.26, metalness: 0.42, emissive: '#3c1006', emissiveIntensity: 0.4, ...RIM.warm });
  const boneMat = vcPbr({ roughness: 0.3, metalness: 0.06, emissive: '#2a1e0c', emissiveIntensity: 0.15, ...RIM.warm });
  const coreMat = glowMat('#ff8a2a', 2.3);
  const coreHotMat = glowMat('#fff0b0', 3.0);
  const eyeMat = glowMat('#ffd36b', 3.0);
  const lavaMat = glowMat('#ff6a1f', 2.3);
  const lavaHotMat = glowMat('#ffd66a', 2.9);
  const coreHaloMat = additiveMat('#ff8a3a', 0.32);
  const coreHaloBigMat = additiveMat('#ff5a1f', 0.14);
  const eyeHaloMat = additiveMat('#ffb347', 0.34);
  const flameMat = hotMat();
  const auraFillMat = additiveMat('#ffffff', 0.46, { vertexColors: true });
  const auraGlyphMat = glowMat('#ff8a3a', 1.55);
  const poolMat = additiveMat('#ffffff', 0.3, { vertexColors: true });
  const accentMat = additiveMat(ACCENT[team], 0.6);
  const accentGlowMat = glowMat(ACCENT[team], 1.25);
  const emberMat = additiveMat('#ffb057', 0.95);
  const shardMat = glowMat('#ff8a2a', 1.8);

  /* ---------------------------------------------------------------- */
  /* Hierarchy                                                         */
  /* ---------------------------------------------------------------- */
  const root = new THREE.Group();
  root.name = 'body-root';
  const UPPER_PIVOT: Vec3 = [0, 2.32, -0.1];
  const HEAD_PIVOT: Vec3 = [0, 4.62, 1.12];
  const upper = new THREE.Group();
  upper.name = 'upper';
  upper.position.set(UPPER_PIVOT[0], UPPER_PIVOT[1], UPPER_PIVOT[2]);
  const upperModel = new THREE.Group();
  upperModel.name = 'upper-model';
  upperModel.position.set(-UPPER_PIVOT[0], -UPPER_PIVOT[1], -UPPER_PIVOT[2]);
  upper.add(upperModel);

  const coreGroup = new THREE.Group();
  coreGroup.name = 'core';
  coreGroup.position.set(0 - UPPER_PIVOT[0], 3.35 - UPPER_PIVOT[1], 1.64 - UPPER_PIVOT[2]);
  upper.add(coreGroup);

  const headPivot = new THREE.Group();
  headPivot.name = 'head';
  headPivot.position.set(HEAD_PIVOT[0] - UPPER_PIVOT[0], HEAD_PIVOT[1] - UPPER_PIVOT[1], HEAD_PIVOT[2] - UPPER_PIVOT[2]);
  upper.add(headPivot);
  const jaw = new THREE.Group();
  jaw.name = 'jaw';
  jaw.position.set(0, -0.1, 0.14);
  headPivot.add(jaw);

  const armL = new THREE.Group();
  armL.name = 'arm-left';
  const armR = new THREE.Group();
  armR.name = 'arm-right';
  armL.position.set(-1.72 - UPPER_PIVOT[0], 4.05 - UPPER_PIVOT[1], 0.2 - UPPER_PIVOT[2]);
  armR.position.set(1.72 - UPPER_PIVOT[0], 4.05 - UPPER_PIVOT[1], 0.2 - UPPER_PIVOT[2]);
  upper.add(armL, armR);

  const flamesRoot = new THREE.Group();
  flamesRoot.name = 'flame-crests';
  upper.add(flamesRoot);

  const legL = new THREE.Group();
  legL.name = 'leg-left';
  const legR = new THREE.Group();
  legR.name = 'leg-right';
  legL.position.set(-1.12, 2.15, -0.3);
  legR.position.set(1.12, 2.15, -0.3);
  const tail = new THREE.Group();
  tail.name = 'tail';
  tail.position.set(0, 2.05, -1.25);
  const auraGroup = new THREE.Group();
  auraGroup.name = 'aura';
  const auraSpin = new THREE.Group();
  auraSpin.name = 'aura-spin';
  const orbit = new THREE.Group();
  orbit.name = 'orbit';

  group.add(root, auraGroup, orbit);
  root.add(legL, legR, tail, upper);

  /* ---------------------------------------------------------------- */
  /* Lower body: pelvis, legs, tail                                    */
  /* ---------------------------------------------------------------- */
  const lowerStatic: THREE.BufferGeometry[] = [];
  lowerStatic.push(blobPart(0.84, 16, 10, 0.055, 21, [1.0, 0.88, 0.92], [0, 2.08, -0.82], DARK_STOPS, [0, 0, 0], 1.8));
  root.add(mesh(mergeGeo(lowerStatic), hideMat, { name: 'pelvis' }));

  // legs
  for (const side of [-1, 1] as const) {
    const s = side;
    const grp = side < 0 ? legL : legR;
    const hideGeos: THREE.BufferGeometry[] = [];
    const ironGeos: THREE.BufferGeometry[] = [];
    const hornGeos: THREE.BufferGeometry[] = [];
    const goldGeos: THREE.BufferGeometry[] = [];
    const lavaGeos: THREE.BufferGeometry[] = [];
    hideGeos.push(blobPart(0.64, 16, 11, 0.05, 31 + s, [1.0, 1.1, 1.06], [-s * 0.08, -0.4, 0.02], DARK_STOPS, [0, 0, 0], 1.8));
    hideGeos.push(blobPart(0.42, 14, 10, 0.05, 33 + s, [0.95, 0.9, 0.95], [0, -0.92, 0.44], DARK_STOPS, [0, 0, 0], 2.0));
    hideGeos.push(blobPart(0.46, 14, 10, 0.05, 35 + s, [1.0, 0.58, 1.35], [0, -1.84, 0.55], HIDE_STOPS, [0, 0, 0], 2.0));
    hideGeos.push(
      paintBoundsGradientY(
        tubeGeo(
          [
            [0, -0.92, 0.44],
            [0, -1.32, 0.2],
            [0, -1.8, 0.16],
          ],
          radiusProfile(0.32, 0.27, 0.25, 0.4),
          { segments: 10, radial: 10 },
        ),
        DARK_STOPS,
      ),
    );
    ironGeos.push(rockPart(0.46, 1, 37 + s, [0.86, 0.96, 0.52], [0, -0.26, 0.6], IRON_STOPS, [0.12, 0, 0]));
    ironGeos.push(rockPart(0.36, 1, 39 + s, [0.6, 0.9, 0.95], [s * 0.6, -0.42, 0.1], IRON_STOPS, [0, 0, s * 0.2]));
    // knee spike + toe claws + heel spur
    hornGeos.push(gemPart(0.13, 0.52, 5, 41 + s, [0, -0.9, 0.74], [0.95, 0, 0]));
    for (const dx of [-0.26, 0, 0.26]) {
      hornGeos.push(
        hornPart(
          [
            [dx, -1.93, 0.98],
            [dx * 1.25, -2.0, 1.3],
            [dx * 1.45, -2.04, 1.6],
          ],
          0.135,
          0.1,
          HORN_GOLD,
          7,
          8,
        ),
      );
    }
    hornGeos.push(
      hornPart(
        [
          [0, -1.9, 0.04],
          [0, -2.0, -0.2],
          [0, -2.04, -0.44],
        ],
        0.11,
        0.08,
        HORN_GOLD,
        7,
        7,
      ),
    );
    // gold anklet + thigh studs
    const anklet = new THREE.TorusGeometry(0.3, 0.065, 7, 14);
    anklet.rotateX(1.35);
    anklet.translate(0, -1.56, 0.17);
    goldGeos.push(anklet);
    for (const k of [-1, 1] as const) {
      const stud = new THREE.SphereGeometry(0.06, 6, 5);
      stud.translate(k * 0.18, -0.28, 0.9);
      goldGeos.push(stud);
    }
    // lava cracks on thigh
    lavaGeos.push(
      tubeGeo(
        [
          [s * -0.24, -0.2, 0.52],
          [s * 0.08, -0.1, 0.66],
          [s * 0.32, -0.22, 0.6],
        ],
        radiusProfile(0.05, 0.038, 0.012),
        { segments: 8, radial: 5 },
      ),
    );
    grp.add(
      mesh(mergeGeo(hideGeos), hideMat, { name: `leg-hide-${s}` }),
      mesh(mergeGeo(ironGeos), ironMat, { name: `leg-iron-${s}` }),
      mesh(mergeGeo(hornGeos), hornMat, { name: `leg-claws-${s}` }),
      mesh(mergeGeo(goldGeos), goldMat, { name: `leg-gold-${s}` }),
      mesh(mergeGeo(lavaGeos), lavaMat, { name: `leg-lava-${s}`, shadow: false }),
    );
  }

  // tail
  const tailHide: THREE.BufferGeometry[] = [];
  const tailHorn: THREE.BufferGeometry[] = [];
  const tailGold: THREE.BufferGeometry[] = [];
  tailHide.push(
    paintBoundsGradientY(
      tubeGeo(
        [
          [0, 0.05, 0.15],
          [0.04, -0.12, -0.45],
          [0.2, -0.32, -1.05],
          [0.48, -0.68, -1.62],
          [0.72, -1.12, -2.02],
          [0.78, -1.48, -2.3],
        ],
        radiusProfile(0.62, 0.46, 0.07, 0.38),
        { segments: 18, radial: 11 },
      ),
      HIDE_STOPS,
    ),
  );
  const tailSpines: [Vec3, Vec3, number][] = [
    [[0.02, 0.44, -0.12], [-0.5, 0, 0], 0.72],
    [[0.08, 0.22, -0.66], [-0.72, 0, 0.05], 0.64],
    [[0.24, 0.05, -1.16], [-0.9, 0, 0.12], 0.56],
    [[0.5, -0.28, -1.66], [-1.05, 0, 0.2], 0.48],
    [[0.72, -0.74, -2.0], [-1.2, 0, 0.22], 0.4],
  ];
  for (let i = 0; i < tailSpines.length; i++) {
    const [pos, rot, h] = tailSpines[i];
    tailHorn.push(gemPart(0.14 + h * 0.08, h, 5, 130 + i, pos, rot));
  }
  const ring1 = new THREE.TorusGeometry(0.43, 0.07, 7, 18);
  ring1.rotateX(-0.22);
  ring1.translate(0.1, -0.24, -0.86);
  const ring2 = new THREE.TorusGeometry(0.34, 0.062, 7, 16);
  ring2.rotateX(-0.55);
  ring2.rotateY(0.22);
  ring2.translate(0.32, -0.56, -1.46);
  tailGold.push(ring1, ring2);
  tail.add(
    mesh(mergeGeo(tailHide), hideMat, { name: 'tail-hide' }),
    mesh(mergeGeo(tailHorn), hornMat, { name: 'tail-spines' }),
    mesh(mergeGeo(tailGold), goldMat, { name: 'tail-rings' }),
  );
  const tailTipGem = mesh(
    paintBoundsGradientY(gemGeo({ radius: 0.13, height: 0.5, sides: 4, seed: 139, irregular: 0.12 }), FLAME_STOPS),
    flameMat,
    { name: 'tail-flame', shadow: false },
  );
  tailTipGem.position.set(0.78, -1.5, -2.36);
  tailTipGem.rotation.set(-2.35, 0.1, 0.18);
  tail.add(tailTipGem);

  /* ---------------------------------------------------------------- */
  /* Upper static body (authored in model coordinates)                 */
  /* ---------------------------------------------------------------- */
  const upperHide: THREE.BufferGeometry[] = [];
  const upperIron: THREE.BufferGeometry[] = [];
  const upperHorn: THREE.BufferGeometry[] = [];
  const upperGold: THREE.BufferGeometry[] = [];
  const upperLava: THREE.BufferGeometry[] = [];

  // torso, back girdle, neck
  upperHide.push(blobPart(1.35, 26, 17, 0.055, 31, [1.3, 1.08, 1.12], [0, 3.15, 0.12], HIDE_STOPS, [0.05, 0, 0], 1.5));
  upperHide.push(blobPart(0.95, 18, 12, 0.055, 33, [1.55, 0.78, 0.86], [0, 4.05, -0.14], DARK_STOPS, [0, 0, 0], 1.7));
  upperHide.push(blobPart(0.62, 16, 11, 0.05, 35, [0.95, 1.0, 1.12], [0, 4.45, 0.72], HIDE_STOPS, [0, 0, 0], 1.8));

  const torsoFront = (x: number, y: number, lift = 0.06): number => {
    const nx = x / 1.755;
    const ny = (y - 3.15) / 1.458;
    const q = Math.max(0.04, 1 - nx * nx - ny * ny);
    return 0.12 + (1.512 + lift) * Math.sqrt(q);
  };
  const onTorso = (pts: [number, number][], lift = 0.07): Vec3[] =>
    pts.map(([x, y]) => [x, y, torsoFront(x, y, lift)] as Vec3);

  // belly rib plates
  upperIron.push(rockPart(0.6, 1, 41, [1.22, 0.26, 0.42], [0, 2.3, 1.24], IRON_STOPS, [0.32, 0, 0]));
  upperIron.push(rockPart(0.64, 1, 42, [1.18, 0.26, 0.42], [0, 2.66, 1.44], IRON_STOPS, [0.12, 0, 0]));
  upperIron.push(rockPart(0.6, 1, 43, [1.05, 0.24, 0.4], [0, 2.98, 1.54], IRON_STOPS, [-0.06, 0, 0]));
  // rib gold studs
  for (const [x, y] of [
    [-0.44, 2.33],
    [0.44, 2.33],
    [-0.46, 2.68],
    [0.46, 2.68],
    [-0.38, 2.99],
    [0.38, 2.99],
  ] as [number, number][]) {
    const stud = new THREE.SphereGeometry(0.065, 6, 5);
    stud.translate(x, y, torsoFront(x, y, 0.16));
    upperGold.push(stud);
  }

  // shoulder pauldrons
  for (const side of [-1, 1] as const) {
    const s = side;
    upperHorn.push(rockPart(0.72, 2, 51 + s, [1.04, 0.9, 1.0], [s * 1.66, 4.08, 0.1], DARK_STOPS));
    upperIron.push(rockPart(0.58, 2, 53 + s, [1.06, 0.56, 0.96], [s * 1.72, 4.44, 0.04], IRON_STOPS));
    upperIron.push(rockPart(0.46, 1, 55 + s, [0.95, 0.62, 0.9], [s * 1.96, 3.82, 0.12], IRON_STOPS));
    const rim = new THREE.TorusGeometry(0.52, 0.065, 7, 18);
    rim.rotateX(Math.PI / 2);
    rim.rotateZ(s * 0.2);
    rim.translate(s * 1.74, 4.44, 0.05);
    upperGold.push(rim);
    for (const [dx, dy, dz] of [
      [1.3, 4.28, 0.66],
      [1.68, 4.36, 0.6],
      [2.02, 4.2, 0.48],
    ] as Vec3[]) {
      const stud = new THREE.SphereGeometry(0.07, 6, 5);
      stud.translate(s * dx, dy, dz);
      upperGold.push(stud);
    }
    // huge out-swept shoulder horns
    upperHorn.push(
      hornPart(
        [
          [s * 1.68, 4.5, 0.02],
          [s * 1.98, 4.78, -0.02],
          [s * 2.22, 5.08, -0.12],
          [s * 2.34, 5.34, -0.26],
        ],
        0.17,
        0.14,
        HORN_GOLD,
        8,
        12,
      ),
    );
    upperHorn.push(
      hornPart(
        [
          [s * 1.98, 4.3, 0.2],
          [s * 2.24, 4.5, 0.18],
          [s * 2.44, 4.72, 0.08],
        ],
        0.11,
        0.085,
        HORN_GOLD,
        7,
        10,
      ),
    );
    // shoulder lava cracks
    upperLava.push(
      tubeGeo(
        [
          [s * 1.36, 4.32, 0.64],
          [s * 1.58, 4.5, 0.68],
          [s * 1.82, 4.56, 0.58],
          [s * 2.0, 4.42, 0.42],
        ],
        radiusProfile(0.055, 0.042, 0.012),
        { segments: 10, radial: 6 },
      ),
    );
    upperLava.push(
      tubeGeo(
        [
          [s * 1.48, 4.0, 0.76],
          [s * 1.74, 3.94, 0.68],
          [s * 1.96, 3.82, 0.52],
        ],
        radiusProfile(0.05, 0.036, 0.012),
        { segments: 8, radial: 5 },
      ),
    );
  }

  // dorsal spines
  const dorsalSpecs: [Vec3, Vec3, number, number][] = [
    [[0, 4.62, -0.12], [-0.42, 0, 0], 0.24, 0.95],
    [[0, 4.68, -0.55], [-0.62, 0, 0], 0.26, 1.0],
    [[0, 4.48, -0.98], [-0.82, 0, 0], 0.23, 0.86],
    [[0, 4.15, -1.28], [-1.02, 0, 0], 0.2, 0.72],
    [[-0.46, 4.42, -0.74], [-0.7, 0, 0.3], 0.14, 0.52],
    [[0.46, 4.42, -0.74], [-0.7, 0, -0.3], 0.14, 0.52],
  ];
  for (let i = 0; i < dorsalSpecs.length; i++) {
    const [pos, rot, r, h] = dorsalSpecs[i];
    upperHorn.push(gemPart(r, h, 5, 150 + i, pos, rot));
  }

  // neck collar
  const collar = new THREE.TorusGeometry(0.68, 0.09, 8, 20);
  collar.rotateX(1.02);
  collar.translate(0, 4.38, 0.74);
  upperGold.push(collar);

  // chest lava veins
  const chestCracks: Vec3[][] = [
    onTorso([
      [-0.42, 3.9],
      [-0.62, 4.1],
      [-0.9, 4.22],
      [-1.22, 4.18],
      [-1.46, 4.0],
    ]),
    onTorso([
      [0.42, 3.9],
      [0.62, 4.1],
      [0.9, 4.22],
      [1.22, 4.18],
      [1.46, 4.0],
    ]),
    onTorso([
      [-0.6, 3.42],
      [-0.86, 3.36],
      [-1.08, 3.18],
      [-1.3, 2.92],
    ]),
    onTorso([
      [0.6, 3.42],
      [0.86, 3.36],
      [1.08, 3.18],
      [1.3, 2.92],
    ]),
    onTorso([
      [-0.36, 2.94],
      [-0.54, 2.76],
      [-0.66, 2.52],
    ]),
    onTorso([
      [0.36, 2.94],
      [0.54, 2.76],
      [0.66, 2.52],
    ]),
    onTorso([
      [0.03, 2.92],
      [0.08, 2.7],
      [-0.04, 2.46],
      [-0.02, 2.26],
    ]),
  ];
  for (const path of chestCracks) {
    upperLava.push(tubeGeo(path, radiusProfile(0.06, 0.05, 0.014), { segments: 10, radial: 6 }));
  }

  upperModel.add(
    mesh(mergeGeo(upperHide), hideMat, { name: 'upper-hide' }),
    mesh(mergeGeo(upperIron), ironMat, { name: 'upper-iron' }),
    mesh(mergeGeo(upperHorn), hornMat, { name: 'upper-horns' }),
    mesh(mergeGeo(upperGold), goldMat, { name: 'upper-gold' }),
    mesh(mergeGeo(upperLava), lavaMat, { name: 'upper-lava', shadow: false }),
  );

  /* ---------------------------------------------------------------- */
  /* Furnace core (core-local, faces +Z)                               */
  /* ---------------------------------------------------------------- */
  const coreOrb = makeCoreOrb();
  function makeCoreOrb(): THREE.Group {
    const g = new THREE.Group();
    const outer = mesh(new THREE.SphereGeometry(0.36, 18, 12), coreMat, { shadow: false, name: 'core-orb' });
    const inner = mesh(new THREE.SphereGeometry(0.18, 14, 10), coreHotMat, { shadow: false, name: 'core-heart' });
    const halo = mesh(new THREE.SphereGeometry(0.56, 16, 10), coreHaloMat, { shadow: false, name: 'core-halo', renderOrder: 3 });
    const haloBig = mesh(new THREE.SphereGeometry(0.84, 16, 10), coreHaloBigMat, { shadow: false, name: 'core-halo-big', renderOrder: 2 });
    g.add(outer, inner, halo, haloBig);
    return g;
  }
  coreGroup.add(coreOrb);

  const coreIronGeos: THREE.BufferGeometry[] = [];
  const coreRing = new THREE.TorusGeometry(0.68, 0.08, 8, 26);
  coreRing.translate(0, 0, -0.12);
  coreIronGeos.push(coreRing);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.19;
    const rivet = new THREE.SphereGeometry(0.06, 6, 5);
    rivet.translate(Math.cos(a) * 0.68, Math.sin(a) * 0.68, -0.04);
    coreIronGeos.push(rivet);
  }
  coreGroup.add(mesh(mergeGeo(coreIronGeos), ironMat, { name: 'core-iron-ring', shadow: false }));

  const coreGoldGeos: THREE.BufferGeometry[] = [];
  const cage = new THREE.TorusGeometry(0.55, 0.1, 9, 26);
  cage.translate(0, 0, 0.04);
  coreGoldGeos.push(cage);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + Math.PI / 6;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    coreGoldGeos.push(
      tubeGeo(
        [
          [ca * 0.66, sa * 0.66, 0.06],
          [ca * 0.52, sa * 0.52, 0.2],
          [ca * 0.36, sa * 0.36, 0.28],
        ],
        radiusProfile(0.075, 0.06, 0.016, 0.4),
        { segments: 7, radial: 6 },
      ),
    );
    const bolt = new THREE.SphereGeometry(0.055, 6, 5);
    bolt.translate(ca * 0.55, sa * 0.55, 0.13);
    coreGoldGeos.push(bolt);
  }
  coreGroup.add(mesh(mergeGeo(coreGoldGeos), goldMat, { name: 'core-gold-cage', shadow: false }));

  /* ---------------------------------------------------------------- */
  /* Flame crests (upper-local, individually flickering)               */
  /* ---------------------------------------------------------------- */
  interface Plume {
    mesh: THREE.Mesh;
    phase: number;
    baseRx: number;
    baseRz: number;
  }
  const plumes: Plume[] = [];
  const plumeSpecs: { base: Vec3; pts: Vec3[]; r0: number; rMid: number; rz: number; rx: number }[] = [
    {
      base: [0, 2.2, -0.62],
      pts: [[0, 0, 0], [0.03, 0.24, -0.1], [0.1, 0.5, -0.24], [0.14, 0.78, -0.42], [0.08, 1.0, -0.58]],
      r0: 0.26,
      rMid: 0.32,
      rz: 0.04,
      rx: -0.14,
    },
    {
      base: [-0.56, 2.14, -0.54],
      pts: [[-0.03, 0, 0], [-0.12, 0.22, -0.1], [-0.26, 0.46, -0.24], [-0.38, 0.68, -0.4], [-0.4, 0.86, -0.54]],
      r0: 0.22,
      rMid: 0.28,
      rz: -0.3,
      rx: -0.16,
    },
    {
      base: [0.58, 2.12, -0.52],
      pts: [[0.04, 0, 0], [0.14, 0.2, -0.1], [0.3, 0.4, -0.22], [0.46, 0.6, -0.36], [0.5, 0.78, -0.5]],
      r0: 0.21,
      rMid: 0.27,
      rz: 0.34,
      rx: -0.16,
    },
    {
      base: [-1.14, 1.96, -0.42],
      pts: [[-0.04, 0, 0], [-0.14, 0.18, -0.08], [-0.3, 0.36, -0.2], [-0.42, 0.52, -0.34], [-0.46, 0.64, -0.44]],
      r0: 0.17,
      rMid: 0.21,
      rz: -0.56,
      rx: -0.14,
    },
    {
      base: [1.12, 1.94, -0.42],
      pts: [[0.04, 0, 0], [0.14, 0.16, -0.08], [0.3, 0.32, -0.2], [0.44, 0.48, -0.32], [0.5, 0.58, -0.42]],
      r0: 0.17,
      rMid: 0.21,
      rz: 0.58,
      rx: -0.14,
    },
    {
      base: [0.08, 2.0, -0.86],
      pts: [[0, 0, 0], [0.03, 0.2, -0.1], [0.08, 0.4, -0.24], [0.1, 0.58, -0.4], [0.06, 0.7, -0.52]],
      r0: 0.16,
      rMid: 0.2,
      rz: 0.06,
      rx: -0.3,
    },
  ];
  for (let i = 0; i < plumeSpecs.length; i++) {
    const spec = plumeSpecs[i];
    const m = mesh(flameGeo(spec.pts, spec.r0, spec.rMid), flameMat, { name: `flame-crest-${i}`, shadow: false });
    m.position.set(spec.base[0], spec.base[1], spec.base[2]);
    m.rotation.set(spec.rx, 0, spec.rz);
    flamesRoot.add(m);
    plumes.push({ mesh: m, phase: i * 1.27 + 0.35, baseRx: spec.rx, baseRz: spec.rz });
  }

  /* ---------------------------------------------------------------- */
  /* Arms (arm-local, pivot at shoulder)                               */
  /* ---------------------------------------------------------------- */
  for (const side of [-1, 1] as const) {
    const s = side;
    const arm = side < 0 ? armL : armR;
    const hideGeos: THREE.BufferGeometry[] = [];
    const ironGeos: THREE.BufferGeometry[] = [];
    const hornGeos: THREE.BufferGeometry[] = [];
    const goldGeos: THREE.BufferGeometry[] = [];
    const lavaGeos: THREE.BufferGeometry[] = [];

    hideGeos.push(blobPart(0.52, 14, 10, 0.05, 61 + s, [0.95, 1.15, 0.98], [s * 0.14, -0.3, 0.06], HIDE_STOPS, [0, 0, 0], 1.9));
    hideGeos.push(blobPart(0.42, 14, 10, 0.05, 63 + s, [0.92, 1.18, 0.95], [s * 0.3, -0.66, 0.16], HIDE_STOPS, [0, 0, 0], 1.9));
    hideGeos.push(blobPart(0.36, 12, 9, 0.05, 67 + s, [0.95, 0.92, 0.98], [s * 0.38, -1.02, 0.28], DARK_STOPS, [0, 0, 0], 2.0));
    hideGeos.push(blobPart(0.46, 14, 10, 0.05, 69 + s, [0.95, 1.25, 1.02], [s * 0.46, -1.42, 0.56], HIDE_STOPS, [0, 0, 0], 1.9));
    hideGeos.push(blobPart(0.5, 14, 10, 0.05, 73 + s, [1.0, 0.84, 1.12], [s * 0.46, -1.94, 0.92], HIDE_STOPS, [0, 0, 0], 1.9));

    ironGeos.push(rockPart(0.36, 1, 65 + s, [0.82, 0.95, 0.6], [s * 0.36, -0.64, 0.46], IRON_STOPS));
    ironGeos.push(rockPart(0.4, 1, 71 + s, [0.86, 0.78, 0.9], [s * 0.62, -1.42, 0.6], IRON_STOPS));
    ironGeos.push(rockPart(0.34, 1, 75 + s, [1.06, 0.52, 0.62], [s * 0.46, -1.76, 1.3], IRON_STOPS));

    hornGeos.push(
      hornPart(
        [
          [s * 0.36, -0.98, 0.14],
          [s * 0.62, -1.0, -0.06],
          [s * 0.82, -0.9, -0.26],
        ],
        0.14,
        0.11,
        HORN_GOLD,
        7,
        9,
      ),
    );
    for (const dx of [-0.22, 0, 0.22]) {
      const cx = s * 0.46 + dx;
      hornGeos.push(
        hornPart(
          [
            [cx, -2.05, 1.36],
            [cx + dx * 0.35, -2.22, 1.64],
            [cx + dx * 0.5, -2.34, 1.88],
          ],
          0.125,
          0.095,
          HORN_GOLD,
          7,
          8,
        ),
      );
    }
    const band1 = new THREE.TorusGeometry(0.4, 0.06, 6, 14);
    band1.rotateX(Math.PI / 2);
    band1.rotateZ(s * 0.12);
    band1.translate(s * 0.32, -0.86, 0.2);
    goldGeos.push(band1);
    const band2 = new THREE.TorusGeometry(0.36, 0.065, 6, 14);
    band2.rotateX(Math.PI / 2);
    band2.rotateZ(s * 0.12);
    band2.translate(s * 0.48, -1.17, 0.46);
    goldGeos.push(band2);
    const band3 = new THREE.TorusGeometry(0.38, 0.06, 6, 14);
    band3.rotateX(Math.PI / 2);
    band3.rotateZ(s * 0.1);
    band3.translate(s * 0.5, -1.62, 0.64);
    goldGeos.push(band3);
    for (let i = 0; i < 3; i++) {
      const stud = new THREE.SphereGeometry(0.06, 6, 5);
      stud.translate(s * 0.46 + (i - 1) * 0.2, -1.72, 1.55 + Math.abs(i - 1) * -0.06);
      goldGeos.push(stud);
    }
    lavaGeos.push(
      tubeGeo(
        [
          [s * 0.24, -1.82, 1.02],
          [s * 0.42, -1.9, 0.98],
          [s * 0.6, -1.94, 0.84],
        ],
        radiusProfile(0.05, 0.04, 0.012),
        { segments: 8, radial: 5 },
      ),
    );
    lavaGeos.push(
      tubeGeo(
        [
          [s * 0.4, -1.22, 0.8],
          [s * 0.52, -1.3, 0.86],
          [s * 0.64, -1.44, 0.86],
        ],
        radiusProfile(0.048, 0.036, 0.012),
        { segments: 8, radial: 5 },
      ),
    );

    arm.add(
      mesh(mergeGeo(hideGeos), hideMat, { name: `arm-hide-${s}` }),
      mesh(mergeGeo(ironGeos), ironMat, { name: `arm-iron-${s}` }),
      mesh(mergeGeo(hornGeos), hornMat, { name: `arm-horns-${s}` }),
      mesh(mergeGeo(goldGeos), goldMat, { name: `arm-gold-${s}` }),
      mesh(mergeGeo(lavaGeos), lavaMat, { name: `arm-lava-${s}`, shadow: false }),
    );
  }

  /* ---------------------------------------------------------------- */
  /* Head (head-local, pivot at neck) + jaw (jaw-local)                */
  /* ---------------------------------------------------------------- */
  const headHide: THREE.BufferGeometry[] = [];
  const headHorn: THREE.BufferGeometry[] = [];
  const headGold: THREE.BufferGeometry[] = [];
  const headBone: THREE.BufferGeometry[] = [];

  headHide.push(blobPart(0.52, 18, 12, 0.05, 81, [1.04, 0.88, 1.08], [0, 0.12, 0.1], HIDE_STOPS, [0, 0, 0], 1.9));
  headHide.push(blobPart(0.42, 16, 10, 0.045, 83, [0.96, 0.6, 1.3], [0, 0.06, 0.72], HIDE_STOPS, [0, 0, 0], 1.9));
  for (const side of [-1, 1] as const) {
    const s = side;
    headHide.push(blobPart(0.24, 12, 8, 0.045, 85 + s, [1.0, 0.86, 0.96], [s * 0.32, 0.08, 0.36], DARK_STOPS, [0, 0, 0], 2.0));
  }
  headHorn.push(rockPart(0.28, 1, 87, [0.86, 0.52, 0.95], [0, 0.22, 0.86], DARK_STOPS));
  for (const side of [-1, 1] as const) {
    const s = side;
    // brow plates
    headHorn.push(rockPart(0.2, 1, 89 + s, [1.1, 0.48, 0.72], [s * 0.34, 0.38, 0.48], DARK_STOPS, [0.1, 0, s * 0.32]));
    // main gold horns
    headHorn.push(
      hornPart(
        [
          [s * 0.38, 0.36, 0.18],
          [s * 0.68, 0.54, 0.12],
          [s * 0.94, 0.76, 0.06],
          [s * 1.06, 1.0, 0.08],
          [s * 1.0, 1.22, 0.2],
        ],
        0.2,
        0.17,
        HORN_GOLD,
        9,
        14,
      ),
    );
    // secondary horns and cheek spikes
    headHorn.push(
      hornPart(
        [
          [s * 0.4, 0.14, 0.02],
          [s * 0.66, 0.24, -0.14],
          [s * 0.86, 0.44, -0.3],
        ],
        0.11,
        0.085,
        HORN_GOLD,
        6,
        10,
      ),
    );
    headHorn.push(
      hornPart(
        [
          [s * 0.34, -0.08, 0.3],
          [s * 0.56, -0.14, 0.14],
          [s * 0.7, -0.1, -0.1],
        ],
        0.1,
        0.075,
        HORN_GOLD,
        6,
        8,
      ),
    );
    // upper teeth (ivory)
    const upperTeethSpecs: [number, number, number, number][] = [
      [0.2, -0.06, 1.24, 0.4],
      [0.27, -0.07, 1.06, 0.28],
      [0.3, -0.05, 0.88, 0.22],
      [0.27, -0.03, 0.72, 0.18],
      [0.16, -0.07, 1.12, 0.24],
    ];
    for (let k = 0; k < upperTeethSpecs.length; k++) {
      const [tx, ty, tz, th] = upperTeethSpecs[k];
      const tooth = gemGeo({ radius: 0.045 + th * 0.09, height: th, sides: 4, seed: 200 + k + s * 7, irregular: 0.08 });
      place(tooth, [s * tx, ty, tz], [Math.PI - 0.1, 0, s * 0.06]);
      headBone.push(paintBoundsGradientY(tooth, BONE_STOPS));
    }
  }
  // gold crown diadem + 3 spikes
  headGold.push(rockPart(0.24, 1, 91, [1.18, 0.42, 0.52], [0, 0.46, 0.34], IRON_STOPS, [-0.35, 0, 0]));
  headGold.push(gemPart(0.095, 0.5, 4, 191, [0, 0.5, 0.34], [-0.28, 0, 0], BONE_STOPS));
  for (const side of [-1, 1] as const) {
    const s = side;
    headGold.push(gemPart(0.075, 0.36, 4, 193 + s, [s * 0.2, 0.46, 0.3], [-0.24, 0, -s * 0.28], BONE_STOPS));
  }

  headPivot.add(
    mesh(mergeGeo(headHide), hideMat, { name: 'head-hide' }),
    mesh(mergeGeo(headHorn), hornMat, { name: 'head-horns' }),
    mesh(mergeGeo(headGold), goldMat, { name: 'head-crown' }),
    mesh(mergeGeo(headBone), boneMat, { name: 'head-teeth' }),
  );

  // eyes + halos + forehead gem
  const eyeGeos: THREE.BufferGeometry[] = [];
  const eyeHaloGeos: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const s = side;
    const eye = new THREE.SphereGeometry(0.105, 10, 8);
    place(eye, [s * 0.34, 0.25, 0.6], [0, s * 0.2, s * 0.3], [1.18, 0.55, 0.42]);
    eyeGeos.push(eye);
    const halo = new THREE.SphereGeometry(0.21, 8, 6);
    place(halo, [s * 0.345, 0.255, 0.62], [0, s * 0.2, s * 0.3], [1.18, 0.6, 0.42]);
    eyeHaloGeos.push(halo);
    const small = new THREE.SphereGeometry(0.06, 8, 6);
    place(small, [s * 0.26, 0.42, 0.52], [0, s * 0.15, s * 0.25], [1.1, 0.6, 0.5]);
    eyeGeos.push(small);
  }
  headPivot.add(
    mesh(mergeGeo(eyeGeos), eyeMat, { name: 'eyes', shadow: false }),
    mesh(mergeGeo(eyeHaloGeos), eyeHaloMat, { name: 'eye-halos', shadow: false, renderOrder: 4 }),
  );
  const foreheadGem = mesh(new THREE.SphereGeometry(0.085, 12, 9), coreHotMat, { name: 'forehead-gem', shadow: false });
  foreheadGem.position.set(0, 0.56, 0.56);
  const foreheadHalo = mesh(new THREE.SphereGeometry(0.19, 10, 8), coreHaloMat, { name: 'forehead-halo', shadow: false, renderOrder: 4 });
  foreheadHalo.position.set(0, 0.56, 0.59);
  headPivot.add(foreheadGem, foreheadHalo);

  // mouth glow (inside the head, visible when the jaw opens)
  const mouthGlow = mesh(new THREE.SphereGeometry(0.24, 14, 10), lavaHotMat, { name: 'mouth-glow', shadow: false });
  mouthGlow.position.set(0, -0.06, 0.78);
  mouthGlow.scale.set(0.84, 0.36, 1.18);
  headPivot.add(mouthGlow);

  // jaw (jaw-local coordinates; pivot at head-local (0,-0.1,0.14))
  const jawHide: THREE.BufferGeometry[] = [];
  const jawBone: THREE.BufferGeometry[] = [];
  const jawHorn: THREE.BufferGeometry[] = [];
  jawHide.push(blobPart(0.36, 14, 9, 0.045, 95, [0.9, 0.4, 1.32], [0, -0.14, 0.52], HIDE_STOPS, [0, 0, 0], 2.0));
  jawHorn.push(rockPart(0.22, 1, 97, [0.88, 0.4, 0.86], [0, -0.2, 0.74], DARK_STOPS));
  const lowerTeethSpecs: [number, number, number, number][] = [
    [0.16, -0.02, 0.98, 0.3],
    [0.24, -0.03, 0.82, 0.24],
    [0.27, -0.02, 0.64, 0.2],
    [0.22, -0.01, 0.46, 0.16],
  ];
  for (const side of [-1, 1] as const) {
    const s = side;
    for (let k = 0; k < lowerTeethSpecs.length; k++) {
      const [tx, ty, tz, th] = lowerTeethSpecs[k];
      const tooth = gemGeo({ radius: 0.04 + th * 0.085, height: th, sides: 4, seed: 220 + k + s * 11, irregular: 0.08 });
      place(tooth, [s * tx, ty, tz], [0.08, 0, -s * 0.05]);
      jawBone.push(paintBoundsGradientY(tooth, BONE_STOPS));
    }
  }
  jaw.add(
    mesh(mergeGeo(jawHide), hideMat, { name: 'jaw-hide' }),
    mesh(mergeGeo(jawBone), boneMat, { name: 'jaw-teeth' }),
    mesh(mergeGeo(jawHorn), hornMat, { name: 'jaw-plate' }),
  );

  /* ---------------------------------------------------------------- */
  /* Aura, runes, team accent                                          */
  /* ---------------------------------------------------------------- */
  const fillGeo = ringGeo(1.3, 3.15, 72, 2);
  paintRadial(fillGeo, 1.3, 3.15, [
    [0, '#000000'],
    [0.22, '#5a1a0c'],
    [0.48, '#d0541c'],
    [0.78, '#3a1208'],
    [1, '#000000'],
  ]);
  const innerGeo = ringGeo(1.32, 1.48, 56, 1);
  paintRadial(innerGeo, 1.32, 1.48, [
    [0, '#000000'],
    [0.5, '#ffc06a'],
    [1, '#c2441c'],
  ]);
  const poolGeo = ringGeo(0.02, 2.2, 48, 3);
  paintRadial(poolGeo, 0.02, 2.2, [
    [0, '#5a1c0a'],
    [0.55, '#2a0d07'],
    [1, '#000000'],
  ]);
  const auraFill = mesh(mergeGeo([fillGeo, innerGeo]), auraFillMat, { name: 'aura-fill', shadow: false, renderOrder: 1 });
  const auraPool = mesh(poolGeo, poolMat, { name: 'aura-pool', shadow: false, renderOrder: 0 });
  const glyphGeo = mergeGeo([
    runeRingGeo({ count: 12, radius: 2.1, size: 0.44, y: 0.04, seed: 23, barWidth: 0.06 }),
    dashesGeo({ count: 32, radius: 2.46, length: 0.17, width: 0.06, y: 0.036, longEvery: 4, longScale: 1.8 }),
    dashesGeo({ count: 16, radius: 1.7, length: 0.13, width: 0.05, y: 0.036 }),
  ]);
  auraSpin.add(mesh(glyphGeo, auraGlyphMat, { name: 'aura-glyphs', shadow: false, renderOrder: 1 }));
  const accentRing = ringGeo(2.66, 2.73, 64, 1);
  const accentDashes = dashesGeo({ count: 24, radius: 2.86, length: 0.17, width: 0.06, y: 0.034, longEvery: 4, longScale: 1.8 });
  const accentRunes = runeRingGeo({ count: 10, radius: 3.06, size: 0.32, y: 0.034, seed: 43, barWidth: 0.06 });
  auraGroup.add(
    auraPool,
    auraFill,
    auraSpin,
    mesh(mergeGeo([accentRing, accentDashes]), accentMat, { name: 'team-accent', shadow: false, renderOrder: 1 }),
    mesh(accentRunes, accentGlowMat, { name: 'team-accent-runes', shadow: false, renderOrder: 1 }),
  );

  /* ---------------------------------------------------------------- */
  /* Embers + orbiting cinders                                         */
  /* ---------------------------------------------------------------- */
  const rng = createRng(0x7a3a17);
  const emberCount = 16;
  const embers = new Swarm(moteGeo(0.08), emberMat, emberCount, 'embers');
  orbit.add(embers.mesh);
  const emberSeeds = Array.from({ length: emberCount }, () => ({
    angle: rng() * TAU,
    radius: 1.3 + rng() * 1.9,
    speed: 0.16 + rng() * 0.16,
    swirl: 0.3 + rng() * 0.4,
    rise: 3.4 + rng() * 2.2,
    size: 0.55 + rng() * 0.85,
    phase: rng(),
  }));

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
    [0.2, 2.3, 3.0, 0.11, 1.0],
    [1.5, 2.65, 3.7, 0.13, 0.84],
    [2.8, 2.2, 4.3, 0.1, 1.08],
    [4.0, 2.75, 3.2, 0.12, 0.92],
    [5.2, 2.35, 4.0, 0.1, 1.02],
  ];
  for (const [angle, radius, baseY, size, speed] of shardSpecs) {
    const g = gemGeo({ radius: size, height: size * 3.2, sides: 4, seed: 400 + shards.length, irregular: 0.16 });
    const m = mesh(g, shardMat, { name: 'cinder-shard', shadow: false });
    orbit.add(m);
    shards.push({ mesh: m, angle, radius, baseY, speed, phase: shards.length * 1.6 });
  }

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
    const breathe = Math.sin(t * 1.15);
    let rootY = 0;
    let rootPitch = 0;
    let rootRoll = 0;
    const rootYaw = 0;
    let rootZ = 0;
    let upperY = UPPER_PIVOT[1] + breathe * 0.045;
    let upperPitch = 0.05 + breathe * 0.018;
    let upperRoll = Math.sin(t * 0.52) * 0.02;
    let upperYaw = Math.sin(t * 0.36) * 0.035;
    let upperS = 1 + breathe * 0.016;
    let headX = 0.02 + Math.sin(t * 0.9 + 0.4) * 0.055;
    let headY = Math.sin(t * 0.5 + 0.2) * 0.13;
    let headZ = Math.sin(t * 0.7) * 0.035;
    let jawOpen = 0.06 + 0.055 * Math.sin(t * 0.86 + 0.4);
    let armRaise = 0;
    let armXL = Math.sin(t * 1.15 + 0.8) * 0.05;
    let armXR = Math.sin(t * 1.15 + 1.2) * 0.05;
    let armZL = -(0.24 + Math.sin(t * 1.15) * 0.025);
    let armZR = 0.24 + Math.sin(t * 1.15 + 0.3) * 0.025;
    let legLx = Math.sin(t * 1.0) * 0.018;
    let legRx = Math.sin(t * 1.0 + 0.5) * 0.018;
    let legLz = 0.04;
    let legRz = -0.04;
    let tailY = Math.sin(t * 0.62 + 0.3) * 0.22;
    let tailX = -0.04 + Math.sin(t * 0.8) * 0.06;
    const tailZ = Math.sin(t * 0.5 + 1.0) * 0.05;
    let coreBoost = 1 + 0.16 * Math.sin(t * 2.5) + 0.07 * Math.sin(t * 5.1 + 0.4);
    let eyeBoost = 1 + 0.12 * Math.sin(t * 2.9 + 0.6);
    let flameBoost = 1 + 0.12 * Math.sin(t * 3.8);
    let auraVis = 1;
    let orbitSpeed = 0.42;
    let shardSpread = 1;
    let shardLift = 0;
    let shardVis = 1;
    let emberSpeed = 1;

    /* ---- actions ---- */
    if (act === 'attack') {
      const wind = smoothstep(0, 0.3, p) * (1 - smoothstep(0.3, 0.47, p));
      const slam = smoothstep(0.3, 0.5, p) * (1 - smoothstep(0.6, 1, p));
      const shake = Math.sin(p * 54) * 0.035 * bell(p, 0.5, 0.84);
      armRaise += 2.5 * wind + 1.0 * slam;
      armZL += 0.26 * wind;
      armZR -= 0.26 * wind;
      upperPitch += -0.24 * wind + 0.34 * slam;
      upperY += 0.1 * wind - 0.18 * slam;
      rootZ += 0.56 * slam - 0.12 * wind;
      rootY += -0.16 * slam + 0.04 * wind;
      rootPitch += 0.08 * slam;
      rootRoll += shake;
      headX += -0.26 * wind + 0.34 * slam;
      headY += Math.sin(p * 22) * 0.08 * slam;
      jawOpen += 0.5 * wind + 0.1 * slam;
      legLx += 0.16 * wind - 0.26 * slam;
      legRx += 0.16 * wind - 0.26 * slam;
      legLz += 0.08 * slam;
      legRz -= 0.08 * slam;
      tailX += -0.3 * wind + 0.22 * slam;
      tailY += 0.45 * slam;
      coreBoost += 0.8 * wind + 2.6 * slam;
      eyeBoost += 1.1 * wind + 0.9 * slam;
      flameBoost += 0.25 * wind + 1.05 * slam;
      orbitSpeed += 3.6 * wind + 3.0 * slam;
      emberSpeed += 2.0 * slam;
      shardSpread += 0.3 * wind - 0.12 * slam;
      auraVis *= 1 + 0.5 * slam;
    } else if (act === 'cast') {
      const w = bell(p, 0, 1);
      armRaise += 1.25 * w;
      armZL -= 0.32 * w;
      armZR += 0.32 * w;
      upperPitch += -0.2 * w;
      upperY += 0.14 * w;
      headX += -0.34 * w;
      headY += Math.sin(p * 14) * 0.12 * w;
      jawOpen += 0.55 * w;
      coreBoost += 1.5 * w;
      eyeBoost += 0.9 * w;
      flameBoost += 0.55 * w;
      orbitSpeed += 2.6 * w;
      shardSpread += 0.25 * w;
      auraVis *= 1 + 0.55 * w;
    } else if (act === 'hit') {
      const w = Math.sin(Math.min(1, p / 0.24) * Math.PI * 0.5) * (1 - smoothstep(0.24, 1, p));
      upperPitch += -0.26 * w;
      upperRoll += Math.sin(p * 36) * 0.04 * w;
      rootZ += -0.26 * w;
      rootRoll += Math.sin(p * 30) * 0.03 * w;
      headX += -0.3 * w + Math.sin(p * 40) * 0.08 * w;
      headY += Math.sin(p * 34) * 0.16 * w;
      jawOpen += 0.3 * w;
      armZL -= 0.3 * w;
      armZR += 0.3 * w;
      armXL -= 0.24 * w;
      armXR -= 0.24 * w;
      legLx += -0.12 * w;
      legRx += -0.12 * w;
      coreBoost *= 1 - 0.55 * w;
      eyeBoost *= 1 - 0.55 * w;
      flameBoost *= 1 - 0.42 * w;
      auraVis *= 1 - 0.42 * w;
    } else if (act === 'dead') {
      const e = easeInOutCubic(p);
      rootPitch += 0.12 * e;
      rootRoll += 0.1 * e;
      rootZ += 0.06 * e;
      upperPitch += 0.56 * e;
      upperY += -0.5 * e;
      upperS *= 1 - 0.05 * e;
      headX += 0.55 * e;
      headZ += 0.2 * e;
      headY = headY * (1 - e) + 0.2 * e;
      jawOpen = lerp(jawOpen, 0.46, e);
      armXL = lerp(armXL, 0.28, e);
      armXR = lerp(armXR, 0.24, e);
      armZL = lerp(armZL, -0.34, e);
      armZR = lerp(armZR, 0.32, e);
      legLx += 0.08 * e;
      legRx += 0.08 * e;
      legLz += -0.14 * e;
      legRz += 0.14 * e;
      tailX += 0.5 * e;
      tailY *= 1 - 0.85 * e;
      coreBoost *= Math.max(0, 1 - e * 1.15);
      eyeBoost *= Math.max(0, 1 - e * 1.3);
      flameBoost *= Math.max(0, 1 - e * 1.7);
      auraVis *= Math.max(0, 1 - e * 1.2);
      orbitSpeed *= 1 - e;
      emberSpeed *= 1 - e;
      shardVis = Math.max(0, 1 - e * 1.45);
      shardSpread *= 1 - 0.6 * e;
      shardLift -= 1.1 * e;
      upperYaw *= 1 - 0.5 * e;
    } else if (act === 'spawn') {
      const e = easeOutCubic(p);
      rootY += lerp(-3.8, 0, e);
      rootPitch += lerp(0.36, 0, e);
      rootRoll += Math.sin(p * 8) * 0.05 * (1 - p);
      upperPitch += lerp(0.34, 0, e);
      upperS *= lerp(0.88, 1, e);
      armRaise += 1.7 * bell(p, 0.16, 0.86);
      headX += -0.42 * bell(p, 0.1, 0.82);
      jawOpen += 0.55 * bell(p, 0.16, 0.9);
      coreBoost *= lerp(0.05, 1, smoothstep(0.06, 0.5, p)) + 1.3 * bell(p, 0.24, 0.9);
      eyeBoost *= lerp(0, 1, smoothstep(0.16, 0.52, p)) + 0.7 * bell(p, 0.28, 0.84);
      flameBoost *= smoothstep(0.05, 0.5, p) * (1 + 0.75 * bell(p, 0.24, 0.9));
      auraVis *= smoothstep(0.08, 0.6, p) * (0.8 + 0.6 * bell(p, 0.3, 0.92));
      orbitSpeed += 4.2 * (1 - p);
      emberSpeed += 2.2 * (1 - p);
      shardVis = smoothstep(0.16, 0.66, p);
      shardSpread *= lerp(1.7, 1, easeOutCubic(p));
      legLx += 0.3 * bell(p, 0.1, 0.8);
      legRx += 0.3 * bell(p, 0.1, 0.8);
      upperYaw += Math.sin(p * 11) * 0.08 * (1 - p);
    } else if (act === 'stunned') {
      rootRoll += Math.sin(t * 20) * 0.022;
      upperRoll += Math.sin(t * 24) * 0.03;
      headZ += Math.sin(t * 19) * 0.1;
      jawOpen = lerp(jawOpen, 0.3 + 0.15 * Math.sin(t * 12), 0.7);
      coreBoost *= 0.55 + 0.25 * Math.sin(t * 15);
      flameBoost *= 0.6;
      auraVis *= 0.55;
    }

    /* ---- apply transforms ---- */
    root.position.set(0, rootY, rootZ);
    root.rotation.set(rootPitch, rootYaw, rootRoll);
    upper.position.set(0, upperY, 0);
    upper.rotation.set(upperPitch, upperYaw, upperRoll);
    upper.scale.set(upperS, upperS, upperS);
    headPivot.rotation.set(headX, headY, headZ);
    jaw.rotation.set(0.06 + jawOpen, 0, 0);
    armL.rotation.set(-0.34 - armRaise + armXL, 0.06, armZL);
    armR.rotation.set(-0.34 - armRaise + armXR, -0.06, armZR);
    legL.rotation.set(legLx, 0, legLz);
    legR.rotation.set(legRx, 0, legRz);
    tail.rotation.set(tailX, tailY, tailZ);

    /* ---- glow ---- */
    const coreClamp = Math.max(0, coreBoost);
    const eyeClamp = Math.max(0, eyeBoost);
    const flameClamp = Math.max(0, flameBoost);
    const auraClamped = Math.max(0, auraVis);
    coreMat.emissiveIntensity = 2.3 * coreClamp;
    coreHotMat.emissiveIntensity = 3.0 * coreClamp;
    lavaMat.emissiveIntensity = 2.3 * coreClamp;
    lavaHotMat.emissiveIntensity = 2.9 * coreClamp;
    eyeMat.emissiveIntensity = 3.0 * eyeClamp;
    hideMat.emissiveIntensity = 0.28 + 0.06 * Math.sin(t * 2.0);
    darkMat.emissiveIntensity = 0.3 + 0.07 * Math.sin(t * 2.0 + 0.5);
    hornMat.emissiveIntensity = 0.38 + 0.09 * Math.sin(t * 2.2 + 0.8);
    coreHaloMat.opacity = clamp(0.25 * coreClamp, 0, 0.85);
    coreHaloBigMat.opacity = clamp(0.1 * coreClamp, 0, 0.6);
    eyeHaloMat.opacity = clamp(0.32 * eyeClamp, 0, 0.8);
    const coreScale = 1 + 0.045 * Math.sin(t * 2.4) + 0.05 * clamp(coreClamp - 1, -1, 2.4);
    coreGroup.scale.setScalar(Math.max(0.2, coreScale));

    // flames
    for (const pl of plumes) {
      const f1 = Math.sin(t * 6.4 + pl.phase);
      const f2 = Math.sin(t * 11.3 + pl.phase * 2.1);
      const sy = clamp(flameClamp, 0, 3) * (1 + 0.15 * f1 + 0.07 * f2);
      const sxz = (0.55 + 0.45 * clamp(flameClamp, 0, 2.2)) * (1 + 0.08 * Math.sin(t * 8.3 + pl.phase));
      pl.mesh.scale.set(Math.max(0.001, sxz), Math.max(0.001, sy), Math.max(0.001, sxz));
      pl.mesh.rotation.set(pl.baseRx + 0.08 * Math.sin(t * 5.9 + pl.phase), 0, pl.baseRz + 0.12 * Math.sin(t * 5.1 + pl.phase * 1.3));
    }

    // aura, orbit, embers
    orbitAngle += dt * orbitSpeed;
    auraAngle += dt * (0.1 + 0.22 * clamp(coreClamp - 1, 0, 2));
    auraSpin.rotation.y = auraAngle;
    const auraScale = 0.62 + 0.38 * clamp(auraClamped, 0, 1.25);
    auraGroup.scale.set(auraScale, 1, auraScale);
    auraFillMat.opacity = clamp(0.46 * auraClamped, 0, 1);
    poolMat.opacity = clamp(0.3 * auraClamped, 0, 1);
    accentMat.opacity = clamp(0.6 * auraClamped, 0, 1);
    auraGlyphMat.emissiveIntensity = clamp(1.55 * auraClamped, 0, 3.2);
    accentGlowMat.emissiveIntensity = clamp(1.25 * auraClamped, 0, 3);

    for (const s of shards) {
      const a = s.angle + orbitAngle * s.speed;
      const r = s.radius * shardSpread + Math.sin(t * 1.2 + s.phase) * 0.14;
      s.mesh.position.set(Math.cos(a) * r, s.baseY + shardLift + Math.sin(t * 1.6 + s.phase) * 0.2, Math.sin(a) * r);
      s.mesh.rotation.set(t * 0.5 + s.phase, -a, Math.sin(t * 0.8 + s.phase) * 0.4);
      s.mesh.scale.setScalar(Math.max(0.0001, shardVis * (0.86 + 0.14 * Math.sin(t * 2.0 + s.phase))));
    }
    for (let i = 0; i < emberSeeds.length; i++) {
      const s = emberSeeds[i];
      const life = (((t * s.speed * emberSpeed + s.phase) % 1) + 1) % 1;
      const a = s.angle + t * s.swirl + Math.sin(t * 0.8 + i) * 0.35;
      const r = s.radius * (0.7 + 0.55 * life) + Math.sin(t * 2.0 + i * 1.7) * 0.1;
      const y = 0.3 + life * s.rise + shardLift * 0.25;
      const sc = Math.max(0.0001, s.size * Math.sin(Math.PI * life) * shardVis * (0.85 + 0.2 * Math.sin(t * 7 + i)));
      embers.set(i, Math.cos(a) * r, y, Math.sin(a) * r, sc, sc * 1.35, sc, t * 0.8 + i, a, 0);
    }
    embers.commit();
  };

  /* ---------------------------------------------------------------- */
  /* Runtime                                                           */
  /* ---------------------------------------------------------------- */
  const rig = new ModelRuntime({
    group,
    height: 5.9,
    radius: 2.8,
    pose,
    flashMaterials: [
      hideMat,
      darkMat,
      ironMat,
      goldMat,
      hornMat,
      boneMat,
      coreMat,
      coreHotMat,
      eyeMat,
      lavaMat,
      lavaHotMat,
      auraGlyphMat,
      accentGlowMat,
      shardMat,
    ],
    onTeam: setAccent,
    durations: { attack: 0.95, hit: 0.4, dead: 1.15, spawn: 1.25, cast: 0.9 },
  });
  rig.update(0, { action: 'idle' });

  group.userData = { modelKind: 'monster', monsterType: 'tyrant', facing: '+Z', team };
  return rig;
}
