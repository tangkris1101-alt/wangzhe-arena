/**
 * 主宰 (overlord) — 深渊金甲蛇龙 / 幽焰主宰.
 * A towering eastern serpent-dragon rising from an armored coil: indigo-violet
 * scales, gilded belly plates, gold pauldrons and branching antlers, a ghost
 * core burning cyan-violet in a gold harness, luminous star-speckled dragon
 * wings, a gold crescent staff and drifting ghost-fire orbs.
 * Height ≈ 6.2 (antler tips), wingspan ≈ 6.0, footprint radius ≈ 2.9.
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
  extrudeShapeGeo,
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

const SCALE_STOPS: [number, string][] = [
  [0, '#080b28'],
  [0.3, '#121744'],
  [0.62, '#232a6e'],
  [0.85, '#3a449c'],
  [1, '#5b68cc'],
];
const SCALE_DARK: [number, string][] = [
  [0, '#060818'],
  [0.45, '#0e1236'],
  [0.8, '#1c2260'],
  [1, '#333d90'],
];
const ARMOR_STOPS: [number, string][] = [
  [0, '#0c1036'],
  [0.4, '#1c2468'],
  [0.75, '#3644a4'],
  [1, '#6d7ae0'],
];
const BELLY_STOPS: [number, string][] = [
  [0, '#6a5632'],
  [0.35, '#b99656'],
  [0.72, '#efd28e'],
  [1, '#fff3cf'],
];
const GOLD_HORN: [number, string][] = [
  [0, '#3a220c'],
  [0.26, '#8a5a1c'],
  [0.5, '#c89232'],
  [0.74, '#f0c25a'],
  [0.9, '#ffe79c'],
  [1, '#fff8d8'],
];
const GHOST_FIN: [number, string][] = [
  [0, '#1a1352'],
  [0.3, '#3a2a9a'],
  [0.55, '#6f5ce0'],
  [0.8, '#8fd8ff'],
  [1, '#e8fdff'],
];
const GHOST_FLAME: [number, string][] = [
  [0, '#f0fdff'],
  [0.22, '#9fe6ff'],
  [0.48, '#7a74ff'],
  [0.76, '#3f2fb0'],
  [1, '#160e4e'],
];
const WING_STOPS: [number, string][] = [
  [0, '#080b30'],
  [0.35, '#161a58'],
  [0.62, '#2c267e'],
  [0.84, '#4a3cb4'],
  [1, '#7c6ce4'],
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
  stops: [number, string][] = ARMOR_STOPS,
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
  stops: [number, string][] = GOLD_HORN,
  radial = 7,
  segments = 10,
  flatten: [number, number] = [1, 1],
): THREE.BufferGeometry {
  const g = tubeGeo(points, radiusProfile(r0, rMid, 0.01, 0.36), { segments, radial, flatten });
  return paintBoundsGradientY(g, stops);
}

function gemPart(
  radius: number,
  height: number,
  sides: number,
  seed: number,
  pos: Vec3,
  rot: Vec3,
  stops: [number, string][] = GOLD_HORN,
  irregular = 0.12,
): THREE.BufferGeometry {
  const g = gemGeo({ radius, height, sides, seed, irregular });
  place(g, pos, rot);
  return paintBoundsGradientY(g, stops);
}

export function createOverlordModel(team: Faction = 'neutral'): AnimatedModel {
  const group = new THREE.Group();
  group.name = 'monster:overlord';

  /* ---------------------------------------------------------------- */
  /* Materials                                                         */
  /* ---------------------------------------------------------------- */
  const scaleMat = vcPbr({ roughness: 0.34, metalness: 0.46, emissive: '#101a5a', emissiveIntensity: 0.36, ...RIM.violet });
  const armorMat = vcPbr({ roughness: 0.26, metalness: 0.74, emissive: '#101a5a', emissiveIntensity: 0.34, ...RIM.violet });
  const wingMat = vcPbr({ roughness: 0.42, metalness: 0.28, emissive: '#2a207a', emissiveIntensity: 0.48, side: THREE.DoubleSide, ...RIM.violet });
  const goldMat = pbr({ color: '#eabc55', roughness: 0.22, metalness: 0.93, emissive: '#4a3208', emissiveIntensity: 0.3, ...RIM.warm });
  const hornMat = vcPbr({ roughness: 0.24, metalness: 0.55, emissive: '#3a2606', emissiveIntensity: 0.4, ...RIM.warm });
  const bellyMat = vcPbr({ roughness: 0.34, metalness: 0.42, emissive: '#3a2c10', emissiveIntensity: 0.22, ...RIM.warm });
  const finMat = vcPbr({ roughness: 0.3, metalness: 0.36, emissive: '#201a70', emissiveIntensity: 0.5, ...RIM.violet });
  const ghostMat = hotMat();
  const coreMat = glowMat('#7a6cff', 2.3);
  const coreHotMat = glowMat('#d6fbff', 3.0);
  const eyeMat = glowMat('#9fe8ff', 3.0);
  const ghostGlowMat = glowMat('#a99bff', 2.1);
  const ghostCyanMat = glowMat('#8fe8ff', 2.1);
  const coreHaloMat = additiveMat('#7f6cff', 0.34);
  const coreHaloBigMat = additiveMat('#4a3cff', 0.15);
  const eyeHaloMat = additiveMat('#8fbcff', 0.34);
  const orbHaloMat = additiveMat('#7a6cff', 0.42);
  const auraFillMat = additiveMat('#ffffff', 0.46, { vertexColors: true });
  const auraGlyphMat = glowMat('#a99bff', 1.55);
  const poolMat = additiveMat('#ffffff', 0.3, { vertexColors: true });
  const accentMat = additiveMat(ACCENT[team], 0.6);
  const accentGlowMat = glowMat(ACCENT[team], 1.25);
  const moteMat = additiveMat('#a9a0ff', 0.9);
  const sparkMat = additiveMat('#8fe8ff', 0.85);

  /* ---------------------------------------------------------------- */
  /* Hierarchy                                                         */
  /* ---------------------------------------------------------------- */
  const root = new THREE.Group();
  root.name = 'body-root';
  const UPPER_PIVOT: Vec3 = [0, 1.45, -0.12];
  const HEAD_PIVOT: Vec3 = [0.02, 4.82, 0.68];
  const upper = new THREE.Group();
  upper.name = 'upper';
  upper.position.set(UPPER_PIVOT[0], UPPER_PIVOT[1], UPPER_PIVOT[2]);
  const upperModel = new THREE.Group();
  upperModel.name = 'upper-model';
  upperModel.position.set(-UPPER_PIVOT[0], -UPPER_PIVOT[1], -UPPER_PIVOT[2]);
  upper.add(upperModel);

  const coreGroup = new THREE.Group();
  coreGroup.name = 'core';
  coreGroup.position.set(0 - UPPER_PIVOT[0], 4.0 - UPPER_PIVOT[1], 0.98 - UPPER_PIVOT[2]);
  upper.add(coreGroup);

  const headPivot = new THREE.Group();
  headPivot.name = 'head';
  headPivot.position.set(HEAD_PIVOT[0] - UPPER_PIVOT[0], HEAD_PIVOT[1] - UPPER_PIVOT[1], HEAD_PIVOT[2] - UPPER_PIVOT[2]);
  upper.add(headPivot);
  const jaw = new THREE.Group();
  jaw.name = 'jaw';
  jaw.position.set(0, -0.06, 0.24);
  headPivot.add(jaw);
  headPivot.scale.setScalar(1.1);

  const armL = new THREE.Group();
  armL.name = 'arm-left';
  const armR = new THREE.Group();
  armR.name = 'arm-right';
  armL.position.set(-1.02 - UPPER_PIVOT[0], 4.16 - UPPER_PIVOT[1], 0.3 - UPPER_PIVOT[2]);
  armR.position.set(1.02 - UPPER_PIVOT[0], 4.16 - UPPER_PIVOT[1], 0.3 - UPPER_PIVOT[2]);
  upper.add(armL, armR);

  const wingL = new THREE.Group();
  wingL.name = 'wing-left';
  const wingR = new THREE.Group();
  wingR.name = 'wing-right';
  wingL.position.set(-0.52 - UPPER_PIVOT[0], 4.36 - UPPER_PIVOT[1], -0.24 - UPPER_PIVOT[2]);
  wingR.position.set(0.52 - UPPER_PIVOT[0], 4.36 - UPPER_PIVOT[1], -0.24 - UPPER_PIVOT[2]);
  upper.add(wingL, wingR);

  const staff = new THREE.Group();
  staff.name = 'staff';
  staff.position.set(1.98 - UPPER_PIVOT[0], 3.3 - UPPER_PIVOT[1], 1.32 - UPPER_PIVOT[2]);
  upper.add(staff);

  const coilGroup = new THREE.Group();
  coilGroup.name = 'coil';
  const auraGroup = new THREE.Group();
  auraGroup.name = 'aura';
  const auraSpin = new THREE.Group();
  auraSpin.name = 'aura-spin';
  const orbit = new THREE.Group();
  orbit.name = 'orbit';

  group.add(root, auraGroup, orbit);
  root.add(coilGroup, upper);

  /* ---------------------------------------------------------------- */
  /* Coiled serpent base                                               */
  /* ---------------------------------------------------------------- */
  const coilCurve = new THREE.CatmullRomCurve3(
    [
      [2.25, 0.36, 0.95],
      [2.48, 0.42, 0.05],
      [2.1, 0.46, -0.9],
      [1.2, 0.52, -1.52],
      [0.12, 0.58, -1.64],
      [-0.9, 0.64, -1.24],
      [-1.58, 0.7, -0.48],
      [-1.68, 0.78, 0.36],
      [-1.2, 0.86, 1.06],
      [-0.36, 0.94, 1.34],
      [0.3, 1.0, 1.02],
      [0.42, 1.08, 0.52],
    ].map((p) => new THREE.Vector3(p[0], p[1], p[2])),
    false,
    'catmullrom',
    0.5,
  );
  const coilRadius = (t: number): number => {
    if (t < 0.08) return lerp(0.1, 0.24, smoothstep(0, 0.08, t));
    if (t < 0.3) return lerp(0.24, 0.4, smoothstep(0.08, 0.3, t));
    if (t < 0.62) return lerp(0.4, 0.52, smoothstep(0.3, 0.62, t));
    return lerp(0.52, 0.6, smoothstep(0.62, 1, t));
  };
  const coilGeo = paintBoundsGradientY(tubeGeo(coilCurve, coilRadius, { segments: 46, radial: 12 }), SCALE_STOPS);
  coilGroup.add(mesh(coilGeo, scaleMat, { name: 'coil-body' }));

  // gold hoops around the coil
  const coilHoops: THREE.BufferGeometry[] = [];
  const hoopsT = [0.13, 0.3, 0.47, 0.64, 0.8];
  for (const t of hoopsT) {
    const p = coilCurve.getPointAt(t);
    const tan = coilCurve.getTangentAt(t).normalize();
    const ring = new THREE.TorusGeometry(coilRadius(t) + 0.025, 0.062, 7, 18);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan);
    ring.applyQuaternion(q);
    ring.translate(p.x, p.y, p.z);
    coilHoops.push(ring);
  }
  coilGroup.add(mesh(mergeGeo(coilHoops), goldMat, { name: 'coil-hoops' }));

  // dorsal armor plates along the coil
  const coilPlates: THREE.BufferGeometry[] = [];
  const coilStuds: THREE.BufferGeometry[] = [];
  const coilPlateT = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
  for (let i = 0; i < coilPlateT.length; i++) {
    const t = coilPlateT[i];
    const p = coilCurve.getPointAt(t);
    const tan = coilCurve.getTangentAt(t);
    const r = coilRadius(t);
    const yaw = Math.atan2(tan.x, tan.z);
    const plate = rockPart(0.3, 1, 300 + i, [0.72, 0.46, 1.12], [p.x, p.y + r * 0.86, p.z], ARMOR_STOPS, [0, yaw, 0]);
    coilPlates.push(plate);
    const stud = new THREE.SphereGeometry(0.06, 6, 5);
    stud.translate(p.x, p.y + r * 0.86 + 0.16, p.z);
    coilStuds.push(stud);
  }
  coilGroup.add(mesh(mergeGeo(coilPlates), armorMat, { name: 'coil-plates' }), mesh(mergeGeo(coilStuds), goldMat, { name: 'coil-studs' }));

  // tail tip fins
  const tailFinGeos: THREE.BufferGeometry[] = [
    hornPart(
      [
        [2.32, 0.42, 0.9],
        [2.72, 0.66, 0.98],
        [3.06, 0.94, 0.8],
        [3.26, 1.14, 0.5],
      ],
      0.17,
      0.13,
      GHOST_FIN,
      7,
      10,
      [0.6, 1.15],
    ),
    hornPart(
      [
        [2.3, 0.4, 0.88],
        [2.64, 0.5, 0.56],
        [2.92, 0.62, 0.2],
        [3.04, 0.72, -0.14],
      ],
      0.13,
      0.1,
      GHOST_FIN,
      6,
      9,
      [0.6, 1.1],
    ),
    hornPart(
      [
        [2.28, 0.38, 0.9],
        [2.6, 0.3, 1.12],
        [2.86, 0.26, 1.36],
      ],
      0.1,
      0.07,
      GOLD_HORN,
      6,
      8,
    ),
  ];
  coilGroup.add(mesh(mergeGeo(tailFinGeos), finMat, { name: 'tail-fins' }));

  /* ---------------------------------------------------------------- */
  /* Serpent column + armor + body details (model coords, in upper)    */
  /* ---------------------------------------------------------------- */
  const columnCurve = new THREE.CatmullRomCurve3(
    [
      [0.1, 0.7, 0.22],
      [0.08, 1.45, -0.2],
      [-0.06, 2.2, -0.5],
      [0.02, 2.95, -0.4],
      [0.1, 3.55, -0.08],
      [0.03, 4.1, 0.16],
      [0.0, 4.48, 0.32],
      [0.02, 4.82, 0.66],
    ].map((p) => new THREE.Vector3(p[0], p[1], p[2])),
    false,
    'catmullrom',
    0.5,
  );
  const columnRadius = (t: number): number => {
    if (t < 0.3) return lerp(0.66, 0.76, smoothstep(0, 0.3, t));
    if (t < 0.6) return lerp(0.76, 0.9, smoothstep(0.3, 0.6, t));
    if (t < 0.78) return lerp(0.9, 0.76, smoothstep(0.6, 0.78, t));
    return lerp(0.76, 0.54, smoothstep(0.78, 1, t));
  };
  const columnGeo = paintBoundsGradientY(tubeGeo(columnCurve, columnRadius, { segments: 36, radial: 14 }), SCALE_STOPS);
  upperModel.add(mesh(columnGeo, scaleMat, { name: 'serpent-column' }));

  // belly plates
  const bellyGeos: THREE.BufferGeometry[] = [];
  const bellyT = [0.16, 0.27, 0.38, 0.49, 0.6, 0.69, 0.77, 0.85];
  for (let i = 0; i < bellyT.length; i++) {
    const t = bellyT[i];
    const p = columnCurve.getPointAt(t);
    const r = columnRadius(t);
    const plate = rockGeo(0.33, 1, 320 + i, [1.18, 0.6, 0.34]);
    place(plate, [p.x, p.y - 0.02, p.z + r * 0.94], [0.1 + (0.5 - t) * 0.5, 0, 0]);
    bellyGeos.push(paintBoundsGradientY(plate, BELLY_STOPS));
  }
  upperModel.add(mesh(mergeGeo(bellyGeos), bellyMat, { name: 'belly-plates' }));

  // back fins along the column
  const finGeos: THREE.BufferGeometry[] = [];
  const finT = [0.2, 0.31, 0.42, 0.53, 0.64, 0.75];
  for (let i = 0; i < finT.length; i++) {
    const t = finT[i];
    const p = columnCurve.getPointAt(t);
    const r = columnRadius(t);
    const h = 0.52 + (i < 3 ? 0.2 : 0.04);
    finGeos.push(gemPart(0.15, h, 4, 340 + i, [p.x, p.y + 0.05, p.z - r * 0.82], [-(0.72 + t * 0.35), 0, 0.06 * (i % 2 === 0 ? 1 : -1)], GHOST_FIN, 0.16));
  }
  upperModel.add(mesh(mergeGeo(finGeos), finMat, { name: 'back-fins' }));

  // chest harness: dark plates, gold arcs, collar, studs
  const chestArmor: THREE.BufferGeometry[] = [];
  const chestGold: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const s = side;
    chestArmor.push(rockPart(0.34, 1, 360 + s, [0.86, 1.0, 0.46], [s * 0.62, 3.86, 0.52], ARMOR_STOPS, [0.2, s * 0.4, s * 0.3]));
    chestGold.push(
      hornPart(
        [
          [s * 0.14, 4.3, 0.9],
          [s * 0.4, 4.26, 0.88],
          [s * 0.66, 4.12, 0.74],
          [s * 0.86, 3.9, 0.56],
          [s * 0.96, 3.62, 0.42],
        ],
        0.085,
        0.065,
        GOLD_HORN,
        7,
        12,
      ),
    );
    chestGold.push(
      hornPart(
        [
          [s * 0.2, 3.66, 0.86],
          [s * 0.42, 3.56, 0.8],
          [s * 0.62, 3.4, 0.66],
          [s * 0.76, 3.2, 0.48],
        ],
        0.07,
        0.055,
        GOLD_HORN,
        7,
        10,
      ),
    );
    for (const [sx, sy, sz] of [
      [0.52, 4.05, 0.82],
      [0.76, 3.86, 0.66],
      [0.42, 3.6, 0.86],
      [0.66, 3.46, 0.68],
    ] as Vec3[]) {
      const stud = new THREE.SphereGeometry(0.055, 6, 5);
      stud.translate(s * sx, sy, sz);
      chestGold.push(stud);
    }
  }
  // collar gorget
  const collar = new THREE.TorusGeometry(0.6, 0.1, 8, 22);
  collar.rotateX(1.08);
  collar.translate(0, 4.5, 0.34);
  chestGold.push(collar);
  const collarGem = new THREE.SphereGeometry(0.09, 8, 6);
  collarGem.translate(0, 4.62, 0.86);
  chestGold.push(collarGem);
  upperModel.add(mesh(mergeGeo(chestArmor), armorMat, { name: 'chest-armor' }), mesh(mergeGeo(chestGold), goldMat, { name: 'chest-gold' }));

  // gold seams running down both flanks of the serpent column
  const seamGeos: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const pts: Vec3[] = [];
    for (let i = 0; i <= 7; i++) {
      const t = 0.16 + i * 0.092;
      const p = columnCurve.getPointAt(t);
      const r = columnRadius(t);
      pts.push([p.x + side * r * 0.95, p.y, p.z + 0.04]);
    }
    seamGeos.push(tubeGeo(pts, radiusProfile(0.045, 0.06, 0.035, 0.5), { segments: 20, radial: 6 }));
  }
  upperModel.add(mesh(mergeGeo(seamGeos), goldMat, { name: 'column-seams' }));

  // shoulder pauldrons with gold rims and spikes
  const pauldronGeos: THREE.BufferGeometry[] = [];
  const pauldronGold: THREE.BufferGeometry[] = [];
  const pauldronSpikes: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const s = side;
    pauldronGeos.push(rockPart(0.48, 2, 370 + s, [1.04, 0.64, 0.94], [s * 1.02, 4.4, 0.22], ARMOR_STOPS, [0, 0, -s * 0.22]));
    pauldronGeos.push(rockPart(0.34, 1, 372 + s, [0.9, 0.56, 0.86], [s * 1.22, 4.16, 0.2], ARMOR_STOPS, [0, 0, -s * 0.5]));
    const rim = new THREE.TorusGeometry(0.42, 0.055, 7, 16);
    rim.rotateX(Math.PI / 2);
    rim.rotateZ(s * 0.3);
    rim.translate(s * 1.04, 4.44, 0.24);
    pauldronGold.push(rim);
    for (const [dx, dy, dz] of [
      [0.82, 4.56, 0.6],
      [1.06, 4.66, 0.54],
      [1.3, 4.54, 0.42],
    ] as Vec3[]) {
      const stud = new THREE.SphereGeometry(0.055, 6, 5);
      stud.translate(s * dx, dy, dz);
      pauldronGold.push(stud);
    }
    pauldronSpikes.push(gemPart(0.12, 0.66, 4, 380 + s, [s * 1.3, 4.62, 0.14], [0.05, 0, -s * 0.82], GHOST_FIN, 0.16));
    pauldronSpikes.push(gemPart(0.085, 0.44, 4, 382 + s, [s * 1.08, 4.76, 0.08], [0.0, 0, -s * 0.3], GHOST_FIN, 0.16));
  }
  upperModel.add(
    mesh(mergeGeo(pauldronGeos), armorMat, { name: 'pauldrons' }),
    mesh(mergeGeo(pauldronGold), goldMat, { name: 'pauldron-gold' }),
    mesh(mergeGeo(pauldronSpikes), finMat, { name: 'pauldron-spikes' }),
  );

  /* ---------------------------------------------------------------- */
  /* Ghost core (core-local, faces +Z)                                 */
  /* ---------------------------------------------------------------- */
  const coreOuter = mesh(new THREE.SphereGeometry(0.26, 16, 11), coreMat, { shadow: false, name: 'core-orb' });
  const coreInner = mesh(new THREE.SphereGeometry(0.095, 12, 8), coreHotMat, { shadow: false, name: 'core-heart' });
  const coreHalo = mesh(new THREE.SphereGeometry(0.46, 14, 10), coreHaloMat, { shadow: false, name: 'core-halo', renderOrder: 3 });
  const coreHaloBig = mesh(new THREE.SphereGeometry(0.64, 14, 8), coreHaloBigMat, { shadow: false, name: 'core-halo-big', renderOrder: 2 });
  coreGroup.add(coreOuter, coreInner, coreHalo, coreHaloBig);

  const coreGoldGeos: THREE.BufferGeometry[] = [];
  const coreRing = new THREE.TorusGeometry(0.42, 0.075, 8, 24);
  coreRing.translate(0, 0, -0.06);
  coreGoldGeos.push(coreRing);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const long = i % 2 === 0;
    coreGoldGeos.push(
      hornPart(
        [
          [ca * 0.42, sa * 0.42, -0.05],
          [ca * 0.6, sa * 0.6, -0.1],
          [ca * (long ? 0.82 : 0.7), sa * (long ? 0.82 : 0.7), long ? -0.22 : -0.14],
        ],
        0.075,
        0.055,
        GOLD_HORN,
        6,
        7,
      ),
    );
    const stud = new THREE.SphereGeometry(0.05, 6, 5);
    stud.translate(ca * 0.42, sa * 0.42, 0.02);
    coreGoldGeos.push(stud);
  }
  coreGroup.add(mesh(mergeGeo(coreGoldGeos), goldMat, { name: 'core-harness', shadow: false }));

  /* ---------------------------------------------------------------- */
  /* Wings (wing-local; side mirror)                                    */
  /* ---------------------------------------------------------------- */
  function buildWing(side: 1 | -1): THREE.Group {
    const wg = new THREE.Group();
    wg.name = `wing-${side}`;
    const s = side;
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(s * 0.55, 0.6);
    shape.quadraticCurveTo(s * 1.0, 0.9, s * 1.45, 0.97);
    shape.quadraticCurveTo(s * 2.2, 1.18, s * 3.0, 1.05);
    shape.quadraticCurveTo(s * 2.72, 0.72, s * 2.52, 0.44);
    shape.quadraticCurveTo(s * 2.3, 0.62, s * 2.08, 0.62);
    shape.quadraticCurveTo(s * 1.98, 0.32, s * 1.92, 0.1);
    shape.quadraticCurveTo(s * 1.66, 0.34, s * 1.44, 0.32);
    shape.quadraticCurveTo(s * 1.3, 0.02, s * 1.2, -0.26);
    shape.quadraticCurveTo(s * 0.96, 0.02, s * 0.8, -0.02);
    shape.quadraticCurveTo(s * 0.64, -0.34, s * 0.5, -0.58);
    shape.quadraticCurveTo(s * 0.32, -0.36, s * 0.2, -0.34);
    shape.lineTo(0, 0);
    const membrane = extrudeShapeGeo(shape, 0.07, 0.028, 6);
    // subtle membrane wave
    const pos = membrane.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const bulge = Math.sin(Math.min(1, Math.abs(x) / 2.6) * Math.PI) * 0.16 * Math.sign(x || 1) * s;
      pos.setZ(i, pos.getZ(i) + bulge);
    }
    membrane.computeVertexNormals();
    const membranePainted = paintBoundsGradientY(membrane, WING_STOPS);
    wg.add(mesh(membranePainted, wingMat, { name: 'wing-membrane' }));

    // bones
    const boneGeos: THREE.BufferGeometry[] = [];
    boneGeos.push(
      hornPart(
        [
          [0, 0, 0],
          [s * 0.55, 0.62, 0.03],
          [s * 1.45, 0.98, 0.02],
          [s * 2.25, 1.16, 0.0],
          [s * 3.0, 1.05, -0.02],
        ],
        0.12,
        0.09,
        GOLD_HORN,
        7,
        14,
      ),
    );
    boneGeos.push(
      hornPart(
        [
          [s * 1.45, 0.98, 0.03],
          [s * 1.98, 0.74, 0.02],
          [s * 2.52, 0.44, 0.0],
        ],
        0.075,
        0.05,
        GOLD_HORN,
        6,
        8,
      ),
    );
    boneGeos.push(
      hornPart(
        [
          [s * 1.45, 0.98, 0.03],
          [s * 1.72, 0.56, 0.02],
          [s * 1.92, 0.1, 0.0],
        ],
        0.07,
        0.046,
        GOLD_HORN,
        6,
        8,
      ),
    );
    boneGeos.push(
      hornPart(
        [
          [s * 1.42, 0.96, 0.03],
          [s * 1.34, 0.46, 0.02],
          [s * 1.2, -0.26, 0.0],
        ],
        0.065,
        0.042,
        GOLD_HORN,
        6,
        8,
      ),
    );
    boneGeos.push(
      hornPart(
        [
          [0, 0, 0.02],
          [s * 0.38, 0.34, 0.03],
          [s * 0.72, -0.22, 0.0],
          [s * 0.5, -0.58, -0.02],
        ],
        0.085,
        0.055,
        GOLD_HORN,
        6,
        9,
      ),
    );
    const joint = new THREE.SphereGeometry(0.16, 10, 8);
    boneGeos.push(joint);
    wg.add(mesh(mergeGeo(boneGeos), hornMat, { name: 'wing-bones' }));

    // starry inlays
    const starGeos: THREE.BufferGeometry[] = [];
    const stars: Vec3[] = [
      [0.92, 0.5, 0.14],
      [1.46, 0.7, 0.14],
      [2.0, 0.74, 0.14],
      [2.38, 0.92, 0.14],
      [1.72, 0.36, 0.14],
      [1.16, 0.12, 0.14],
      [0.62, 0.24, 0.14],
      [2.66, 0.86, 0.14],
    ];
    for (let i = 0; i < stars.length; i++) {
      const [x, y, z] = stars[i];
      const star = new THREE.OctahedronGeometry(i % 3 === 0 ? 0.07 : 0.045, 0);
      place(star, [s * x, y, z], [0, 0, i * 0.7]);
      starGeos.push(star);
    }
    wg.add(mesh(mergeGeo(starGeos), ghostGlowMat, { name: 'wing-stars', shadow: false }));
    return wg;
  }
  wingL.add(buildWing(-1));
  wingR.add(buildWing(1));

  /* ---------------------------------------------------------------- */
  /* Arms (arm-local; pivots at shoulder)                              */
  /* ---------------------------------------------------------------- */
  for (const side of [-1, 1] as const) {
    const s = side;
    const arm = side < 0 ? armL : armR;
    const scaleGeos: THREE.BufferGeometry[] = [];
    const goldGeos: THREE.BufferGeometry[] = [];
    const clawGeos: THREE.BufferGeometry[] = [];
    const armorGeos: THREE.BufferGeometry[] = [];
    scaleGeos.push(blobPart(0.27, 12, 9, 0.04, 61 + s, [0.95, 1.45, 0.95], [s * 0.16, -0.36, 0.1], SCALE_DARK, [0, 0, 0], 1.9));
    scaleGeos.push(blobPart(0.23, 10, 8, 0.04, 63 + s, [0.95, 0.95, 0.98], [s * 0.26, -0.74, 0.22], SCALE_STOPS, [0, 0, 0], 2.0));
    scaleGeos.push(blobPart(0.25, 12, 8, 0.04, 65 + s, [0.95, 1.35, 1.0], [s * 0.34, -1.04, 0.42], SCALE_DARK, [0, 0, 0], 1.9));
    scaleGeos.push(blobPart(0.24, 12, 8, 0.04, 67 + s, [1.0, 0.82, 1.05], [s * 0.38, -1.34, 0.64], SCALE_STOPS, [0, 0, 0], 2.0));
    // gold bands + bracer plate
    const band1 = new THREE.TorusGeometry(0.215, 0.045, 6, 14);
    band1.rotateX(1.35);
    band1.translate(s * 0.25, -0.72, 0.22);
    goldGeos.push(band1);
    const band2 = new THREE.TorusGeometry(0.2, 0.045, 6, 14);
    band2.rotateX(1.35);
    band2.translate(s * 0.35, -1.0, 0.4);
    goldGeos.push(band2);
    armorGeos.push(rockPart(0.2, 1, 69 + s, [0.86, 0.8, 0.92], [s * 0.44, -1.0, 0.46], ARMOR_STOPS, [0.2, 0, s * 0.2]));
    // shoulder cap gem
    const cap = gemPart(0.11, 0.36, 4, 71 + s, [s * 0.06, -0.02, 0.02], [0.1, 0, -s * 0.3], GHOST_FIN);
    armorGeos.push(cap);
    // claws
    for (const dx of [-0.15, -0.05, 0.05, 0.15]) {
      const cx = s * 0.38 + dx;
      clawGeos.push(
        hornPart(
          [
            [cx, -1.36, 0.74],
            [cx + dx * 0.5, -1.48, 0.98],
            [cx + dx * 0.8, -1.62, 1.18],
          ],
          0.062,
          0.046,
          GOLD_HORN,
          6,
          7,
        ),
      );
    }
    arm.add(
      mesh(mergeGeo(scaleGeos), scaleMat, { name: `arm-scale-${s}` }),
      mesh(mergeGeo(goldGeos), goldMat, { name: `arm-gold-${s}` }),
      mesh(mergeGeo(armorGeos), armorMat, { name: `arm-armor-${s}` }),
      mesh(mergeGeo(clawGeos), hornMat, { name: `arm-claws-${s}` }),
    );
  }

  /* ---------------------------------------------------------------- */
  /* Crescent staff (staff-local; origin at the grip)                  */
  /* ---------------------------------------------------------------- */
  {
    const shaft = paintBoundsGradientY(
      tubeGeo(
        [
          [0, -2.62, 0],
          [0, -1.4, 0],
          [0, 0.0, 0],
          [0, 1.5, 0],
        ],
        radiusProfile(0.06, 0.072, 0.062, 0.5),
        { segments: 14, radial: 8 },
      ),
      ARMOR_STOPS,
    );
    const goldParts: THREE.BufferGeometry[] = [];
    for (const y of [-2.05, -1.0, 0.15, 1.25]) {
      const band = new THREE.TorusGeometry(0.088, 0.032, 6, 12);
      band.rotateX(Math.PI / 2);
      band.translate(0, y, 0);
      goldParts.push(band);
    }
    // butt spike
    goldParts.push(gemPart(0.085, 0.52, 4, 231, [0, -2.7, 0], [Math.PI, 0, 0], GOLD_HORN));
    // crescent blades
    const bladeGeos: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1] as const) {
      bladeGeos.push(
        hornPart(
          [
            [s * 0.0, 1.42, 0],
            [s * 0.2, 1.7, 0],
            [s * 0.46, 1.96, 0],
            [s * 0.72, 2.1, 0],
            [s * 0.88, 2.26, 0],
          ],
          0.14,
          0.1,
          GOLD_HORN,
          7,
          11,
          [1.4, 0.7],
        ),
      );
      bladeGeos.push(gemPart(0.06, 0.34, 4, 233 + s, [s * 0.52, 2.02, 0.02], [0, 0, -s * 0.86], GHOST_FIN));
    }
    const centerBlade = gemPart(0.13, 0.95, 4, 235, [0, 1.5, 0], [0, 0, 0], GOLD_HORN);
    const topRing = new THREE.TorusGeometry(0.29, 0.038, 6, 20);
    topRing.translate(0, 2.02, 0.02);
    const staffGold = mergeGeo([...goldParts, ...bladeGeos, centerBlade, topRing]);
    staff.add(mesh(shaft, armorMat, { name: 'staff-shaft' }), mesh(staffGold, goldMat, { name: 'staff-gold' }));
    const orb = mesh(new THREE.SphereGeometry(0.15, 14, 10), coreMat, { shadow: false, name: 'staff-orb' });
    orb.position.set(0, 2.02, 0.05);
    const orbHalo = mesh(new THREE.SphereGeometry(0.34, 12, 8), orbHaloMat, { shadow: false, name: 'staff-orb-halo', renderOrder: 4 });
    orbHalo.position.set(0, 2.02, 0.08);
    const tipGem = mesh(gemGeo({ radius: 0.07, height: 0.26, sides: 4, seed: 237 }), ghostCyanMat, { shadow: false, name: 'staff-tip-gem' });
    tipGem.position.set(0, 2.86, 0.02);
    staff.add(orb, orbHalo, tipGem);
  }

  /* ---------------------------------------------------------------- */
  /* Head (head-local, pivot at neck top)                              */
  /* ---------------------------------------------------------------- */
  const headScale: THREE.BufferGeometry[] = [];
  const headHorn: THREE.BufferGeometry[] = [];
  const headGold: THREE.BufferGeometry[] = [];
  const headFin: THREE.BufferGeometry[] = [];
  const headBone: THREE.BufferGeometry[] = [];

  headScale.push(blobPart(0.42, 16, 11, 0.045, 81, [1.0, 0.88, 1.08], [0, 0.22, 0.18], SCALE_STOPS, [0, 0, 0], 1.9));
  headScale.push(blobPart(0.32, 14, 9, 0.04, 83, [0.9, 0.62, 1.42], [0, 0.16, 0.76], SCALE_DARK, [0, 0, 0], 2.0));
  headScale.push(blobPart(0.2, 10, 7, 0.03, 85, [1.08, 0.7, 0.72], [0, 0.2, 1.2], SCALE_STOPS, [0, 0, 0], 2.0));
  for (const side of [-1, 1] as const) {
    const s = side;
    headScale.push(blobPart(0.2, 10, 8, 0.04, 87 + s, [0.9, 0.86, 1.0], [s * 0.3, 0.08, 0.38], SCALE_DARK, [0, 0, 0], 2.0));
    headHorn.push(rockPart(0.16, 1, 89 + s, [1.15, 0.46, 0.8], [s * 0.26, 0.38, 0.56], ARMOR_STOPS, [0.05, 0, s * 0.34]));
    // gold antlers: main beam + three tines
    headHorn.push(
      hornPart(
        [
          [s * 0.24, 0.46, 0.18],
          [s * 0.44, 0.72, 0.12],
          [s * 0.66, 0.98, 0.06],
          [s * 0.86, 1.22, 0.02],
          [s * 0.92, 1.46, 0.08],
        ],
        0.115,
        0.092,
        GOLD_HORN,
        7,
        13,
      ),
    );
    headHorn.push(
      hornPart(
        [
          [s * 0.5, 0.8, 0.1],
          [s * 0.62, 1.0, 0.26],
          [s * 0.6, 1.2, 0.42],
        ],
        0.062,
        0.046,
        GOLD_HORN,
        6,
        8,
      ),
    );
    headHorn.push(
      hornPart(
        [
          [s * 0.78, 1.12, 0.03],
          [s * 1.04, 1.28, 0.1],
          [s * 1.2, 1.44, 0.14],
        ],
        0.058,
        0.042,
        GOLD_HORN,
        6,
        8,
      ),
    );
    headHorn.push(
      hornPart(
        [
          [s * 0.36, 0.62, 0.14],
          [s * 0.36, 0.84, -0.04],
          [s * 0.3, 1.0, -0.16],
        ],
        0.052,
        0.038,
        GOLD_HORN,
        6,
        7,
      ),
    );
    // cheek fins
    headFin.push(
      hornPart(
        [
          [s * 0.32, 0.06, 0.3],
          [s * 0.58, 0.0, 0.14],
          [s * 0.82, -0.12, -0.12],
        ],
        0.08,
        0.06,
        GHOST_FIN,
        6,
        8,
        [0.7, 1.1],
      ),
    );
    // fangs & teeth (ivory)
    for (const [tx, ty, tz, th] of [
      [0.14, 0.04, 1.32, 0.3],
      [0.22, 0.06, 1.12, 0.2],
      [0.25, 0.07, 0.92, 0.17],
      [0.2, 0.08, 0.72, 0.15],
    ] as [number, number, number, number][]) {
      const tooth = gemGeo({ radius: 0.032 + th * 0.09, height: th, sides: 4, seed: 240 + Math.round(tz * 10) + s * 5, irregular: 0.08 });
      place(tooth, [s * tx, ty, tz], [Math.PI - 0.1, 0, s * 0.05]);
      headBone.push(paintBoundsGradientY(tooth, GOLD_HORN));
    }
  }
  // diadem + crown spikes
  headGold.push(rockPart(0.2, 1, 91, [1.15, 0.42, 0.5], [0, 0.47, 0.42], ARMOR_STOPS, [-0.3, 0, 0]));
  headGold.push(gemPart(0.055, 0.26, 4, 193, [0, 0.52, 0.44], [-0.25, 0, 0], GOLD_HORN));
  for (const side of [-1, 1] as const) {
    headGold.push(gemPart(0.045, 0.2, 4, 195 + side, [side * 0.13, 0.5, 0.42], [-0.22, 0, -side * 0.26], GOLD_HORN));
  }
  // flowing whiskers
  for (const side of [-1, 1] as const) {
    const s = side;
    headFin.push(
      hornPart(
        [
          [s * 0.3, 0.18, 1.06],
          [s * 0.62, 0.2, 1.2],
          [s * 0.96, 0.06, 1.06],
          [s * 1.22, -0.2, 0.72],
          [s * 1.34, -0.44, 0.28],
        ],
        0.055,
        0.04,
        GHOST_FIN,
        6,
        14,
        [0.8, 1.0],
      ),
    );
  }
  // ghost mane: glowing violet-cyan hair plumes sweeping back from the crown
  const maneSpecs: { base: Vec3; pts: Vec3[]; r0: number; rMid: number }[] = [
    { base: [0, 0.36, -0.06], pts: [[0, 0, 0], [0.02, 0.16, -0.22], [0.06, 0.34, -0.5], [0.1, 0.46, -0.8], [0.08, 0.5, -1.04]], r0: 0.11, rMid: 0.14 },
    { base: [-0.18, 0.3, 0.0], pts: [[-0.02, 0, 0], [-0.08, 0.14, -0.2], [-0.14, 0.28, -0.46], [-0.16, 0.36, -0.74], [-0.12, 0.38, -0.96]], r0: 0.1, rMid: 0.13 },
    { base: [0.18, 0.3, 0.0], pts: [[0.02, 0, 0], [0.08, 0.14, -0.2], [0.14, 0.28, -0.46], [0.16, 0.36, -0.74], [0.12, 0.38, -0.96]], r0: 0.1, rMid: 0.13 },
    { base: [-0.32, 0.18, 0.08], pts: [[-0.03, 0, 0], [-0.1, 0.1, -0.18], [-0.18, 0.18, -0.4], [-0.22, 0.22, -0.62]], r0: 0.085, rMid: 0.1 },
    { base: [0.32, 0.18, 0.08], pts: [[0.03, 0, 0], [0.1, 0.1, -0.18], [0.18, 0.18, -0.4], [0.22, 0.22, -0.62]], r0: 0.085, rMid: 0.1 },
  ];
  const maneGeos: THREE.BufferGeometry[] = [];
  for (const spec of maneSpecs) {
    const g = tubeGeo(spec.pts, radiusProfile(spec.r0, spec.rMid, 0.012, 0.34), { segments: 10, radial: 7, flatten: [0.7, 1.1] });
    g.translate(spec.base[0], spec.base[1], spec.base[2]);
    maneGeos.push(paintBoundsGradientY(g, GHOST_FLAME));
  }
  headPivot.add(
    mesh(mergeGeo(headScale), scaleMat, { name: 'head-scale' }),
    mesh(mergeGeo(headHorn), hornMat, { name: 'head-antlers' }),
    mesh(mergeGeo(headGold), goldMat, { name: 'head-crown' }),
    mesh(mergeGeo(headFin), finMat, { name: 'head-fin' }),
    mesh(mergeGeo(headBone), bellyMat, { name: 'head-teeth' }),
    mesh(mergeGeo(maneGeos), ghostMat, { name: 'ghost-mane', shadow: false }),
  );

  // eyes + halo + forehead ghost gem
  const eyeGeos: THREE.BufferGeometry[] = [];
  const eyeHaloGeos: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const s = side;
    const eye = new THREE.SphereGeometry(0.1, 10, 8);
    place(eye, [s * 0.27, 0.3, 0.62], [0, s * 0.2, s * 0.32], [1.25, 0.55, 0.42]);
    eyeGeos.push(eye);
    const halo = new THREE.SphereGeometry(0.2, 8, 6);
    place(halo, [s * 0.275, 0.305, 0.64], [0, s * 0.2, s * 0.32], [1.22, 0.6, 0.42]);
    eyeHaloGeos.push(halo);
  }
  headPivot.add(
    mesh(mergeGeo(eyeGeos), eyeMat, { name: 'eyes', shadow: false }),
    mesh(mergeGeo(eyeHaloGeos), eyeHaloMat, { name: 'eye-halos', shadow: false, renderOrder: 4 }),
  );
  const foreheadGem = mesh(gemGeo({ radius: 0.065, height: 0.24, sides: 4, seed: 251 }), ghostGlowMat, { name: 'forehead-gem', shadow: false });
  foreheadGem.position.set(0, 0.44, 0.58);
  foreheadGem.rotation.set(-0.42, 0, 0);
  const foreheadHalo = mesh(new THREE.SphereGeometry(0.15, 10, 8), orbHaloMat, { name: 'forehead-halo', shadow: false, renderOrder: 4 });
  foreheadHalo.position.set(0, 0.45, 0.62);
  headPivot.add(foreheadGem, foreheadHalo);

  // jaw (jaw-local; pivot at head-local (0,-0.06,0.24))
  const jawScale: THREE.BufferGeometry[] = [];
  const jawBone: THREE.BufferGeometry[] = [];
  const jawFin: THREE.BufferGeometry[] = [];
  jawScale.push(blobPart(0.25, 12, 8, 0.04, 95, [0.86, 0.34, 1.42], [0, -0.12, 0.58], SCALE_DARK, [0, 0, 0], 2.0));
  for (const side of [-1, 1] as const) {
    const s = side;
    for (const [tx, ty, tz, th] of [
      [0.14, -0.04, 0.98, 0.22],
      [0.21, -0.03, 0.82, 0.17],
      [0.2, -0.02, 0.62, 0.14],
    ] as [number, number, number, number][]) {
      const tooth = gemGeo({ radius: 0.03 + th * 0.09, height: th, sides: 4, seed: 260 + Math.round(tz * 10) + s * 3, irregular: 0.08 });
      place(tooth, [s * tx, ty, tz], [0.08, 0, -s * 0.05]);
      jawBone.push(paintBoundsGradientY(tooth, GOLD_HORN));
    }
    // ghost chin tendrils
    jawFin.push(
      hornPart(
        [
          [s * 0.16, -0.18, 0.52],
          [s * 0.24, -0.34, 0.68],
          [s * 0.3, -0.46, 0.52],
          [s * 0.34, -0.5, 0.24],
        ],
        0.06,
        0.045,
        GHOST_FIN,
        6,
        9,
      ),
    );
  }
  jawFin.push(
    hornPart(
      [
        [0, -0.2, 0.74],
        [0, -0.42, 0.86],
        [0.02, -0.62, 0.74],
        [0.03, -0.72, 0.48],
      ],
      0.075,
      0.055,
      GHOST_FIN,
      6,
      9,
    ),
  );
  jaw.add(mesh(mergeGeo(jawScale), scaleMat, { name: 'jaw-scale' }), mesh(mergeGeo(jawBone), bellyMat, { name: 'jaw-teeth' }), mesh(mergeGeo(jawFin), finMat, { name: 'jaw-tendrils' }));

  // mouth glow (palate)
  const mouthGlow = mesh(new THREE.SphereGeometry(0.2, 12, 8), ghostCyanMat, { name: 'mouth-glow', shadow: false });
  mouthGlow.position.set(0, 0.02, 0.78);
  mouthGlow.scale.set(0.82, 0.32, 1.15);
  headPivot.add(mouthGlow);

  /* ---------------------------------------------------------------- */
  /* Aura, runes, team accent                                          */
  /* ---------------------------------------------------------------- */
  const fillGeo = ringGeo(1.3, 3.1, 72, 2);
  paintRadial(fillGeo, 1.3, 3.1, [
    [0, '#000000'],
    [0.22, '#121a5c'],
    [0.48, '#3a3cc0'],
    [0.72, '#6a4fd8'],
    [0.88, '#1c1450'],
    [1, '#000000'],
  ]);
  const innerGeo = ringGeo(1.32, 1.48, 56, 1);
  paintRadial(innerGeo, 1.32, 1.48, [
    [0, '#000000'],
    [0.5, '#a8e6ff'],
    [1, '#5a58e0'],
  ]);
  const poolGeo = ringGeo(0.02, 2.2, 48, 3);
  paintRadial(poolGeo, 0.02, 2.2, [
    [0, '#141a5a'],
    [0.55, '#0a0e36'],
    [1, '#000000'],
  ]);
  const auraFill = mesh(mergeGeo([fillGeo, innerGeo]), auraFillMat, { name: 'aura-fill', shadow: false, renderOrder: 1 });
  const auraPool = mesh(poolGeo, poolMat, { name: 'aura-pool', shadow: false, renderOrder: 0 });
  const glyphGeo = mergeGeo([
    runeRingGeo({ count: 12, radius: 2.06, size: 0.44, y: 0.04, seed: 51, barWidth: 0.06 }),
    dashesGeo({ count: 32, radius: 2.44, length: 0.17, width: 0.06, y: 0.036, longEvery: 4, longScale: 1.8 }),
    dashesGeo({ count: 16, radius: 1.68, length: 0.13, width: 0.05, y: 0.036 }),
  ]);
  auraSpin.add(mesh(glyphGeo, auraGlyphMat, { name: 'aura-glyphs', shadow: false, renderOrder: 1 }));
  const accentRing = ringGeo(2.62, 2.69, 64, 1);
  const accentDashes = dashesGeo({ count: 24, radius: 2.82, length: 0.17, width: 0.06, y: 0.034, longEvery: 4, longScale: 1.8 });
  const accentRunes = runeRingGeo({ count: 10, radius: 3.02, size: 0.32, y: 0.034, seed: 61, barWidth: 0.06 });
  auraGroup.add(
    auraPool,
    auraFill,
    auraSpin,
    mesh(mergeGeo([accentRing, accentDashes]), accentMat, { name: 'team-accent', shadow: false, renderOrder: 1 }),
    mesh(accentRunes, accentGlowMat, { name: 'team-accent-runes', shadow: false, renderOrder: 1 }),
  );

  /* ---------------------------------------------------------------- */
  /* Ghost orbs, rising motes, cyan sparks                             */
  /* ---------------------------------------------------------------- */
  const orbSpecs: { angle: number; radius: number; baseY: number; speed: number; phase: number; size: number }[] = [
    { angle: 0.3, radius: 1.55, baseY: 3.5, speed: 0.7, phase: 0.2, size: 0.13 },
    { angle: 1.9, radius: 1.85, baseY: 4.5, speed: 0.55, phase: 1.6, size: 0.1 },
    { angle: 3.5, radius: 1.5, baseY: 4.1, speed: 0.8, phase: 3.1, size: 0.12 },
    { angle: 5.0, radius: 1.95, baseY: 5.1, speed: 0.6, phase: 4.4, size: 0.09 },
  ];
  const orbMat = glowMat('#a48cff', 2.4);
  const orbs: { core: THREE.Mesh; halo: THREE.Mesh }[] = [];
  for (let i = 0; i < orbSpecs.length; i++) {
    const o = orbSpecs[i];
    const core = mesh(new THREE.SphereGeometry(o.size, 12, 8), orbMat, { name: `ghost-orb-${i}`, shadow: false });
    const halo = mesh(new THREE.SphereGeometry(o.size * 2.4, 10, 6), orbHaloMat, { name: `ghost-orb-halo-${i}`, shadow: false, renderOrder: 4 });
    orbit.add(core, halo);
    orbs.push({ core, halo });
  }

  const rng = createRng(0x0ae710);
  const moteCount = 14;
  const motes = new Swarm(moteGeo(0.07), moteMat, moteCount, 'ghost-motes');
  orbit.add(motes.mesh);
  const moteSeeds = Array.from({ length: moteCount }, () => ({
    angle: rng() * TAU,
    radius: 1.2 + rng() * 1.9,
    speed: 0.14 + rng() * 0.16,
    swirl: 0.3 + rng() * 0.45,
    rise: 3.6 + rng() * 2.2,
    size: 0.5 + rng() * 0.85,
    phase: rng(),
  }));
  const sparkCount = 7;
  const sparks = new Swarm(moteGeo(0.055), sparkMat, sparkCount, 'ghost-sparks');
  orbit.add(sparks.mesh);
  const sparkSeeds = Array.from({ length: sparkCount }, () => ({
    angle: rng() * TAU,
    radius: 1.1 + rng() * 1.6,
    speed: 0.2 + rng() * 0.22,
    swirl: 0.4 + rng() * 0.5,
    rise: 3.0 + rng() * 2.0,
    size: 0.45 + rng() * 0.65,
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
    const breathe = Math.sin(t * 1.0);
    const sway = Math.sin(t * 0.62);
    const sway2 = Math.sin(t * 0.62 + 0.7);
    let rootY = 0;
    const rootPitch = 0;
    let rootRoll = 0;
    let rootZ = 0;
    let upperY = UPPER_PIVOT[1] + breathe * 0.04;
    let upperPitch = 0.02 + Math.sin(t * 0.72 + 0.3) * 0.022;
    let upperRoll = sway * 0.035;
    const upperYaw = Math.sin(t * 0.4) * 0.035;
    let upperS = 1 + breathe * 0.012;
    let headX = 0.06 + Math.sin(t * 0.95 + 0.4) * 0.06;
    let headY = sway2 * 0.16;
    let headZ = Math.sin(t * 0.8) * 0.04;
    let jawOpen = 0.04 + 0.05 * Math.sin(t * 0.9 + 0.5);
    let armLX = -0.16 + Math.sin(t * 1.0 + 0.6) * 0.05;
    let armLZ = -0.34 - Math.sin(t * 1.0) * 0.03;
    let armRX = -0.5 + Math.sin(t * 1.0 + 0.2) * 0.025;
    let armRZ = 0.56 + Math.sin(t * 1.0 + 0.5) * 0.02;
    let armRY = -0.18;
    let wingLift = 0.22 + Math.sin(t * 1.1) * 0.07;
    let wingSweep = 0.42 + Math.sin(t * 0.7 + 0.4) * 0.06;
    let staffX = -0.08 + Math.sin(t * 1.0 + 0.2) * 0.02;
    let staffLift = Math.sin(t * 1.0 + 0.3) * 0.03;
    let staffPush = 0;
    let coreBoost = 1 + 0.16 * Math.sin(t * 2.3) + 0.08 * Math.sin(t * 4.7 + 0.5);
    let eyeBoost = 1 + 0.12 * Math.sin(t * 2.7 + 0.6);
    let orbBoost = 1 + 0.2 * Math.sin(t * 2.1 + 1.0);
    let auraVis = 1;
    let orbitSpeed = 0.42;
    let orbSpread = 1;
    let orbLift = 0;
    let orbVis = 1;
    let emberSpeed = 1;

    /* ---- actions ---- */
    if (act === 'attack') {
      const wind = smoothstep(0, 0.32, p) * (1 - smoothstep(0.32, 0.5, p));
      const slam = smoothstep(0.32, 0.52, p) * (1 - smoothstep(0.62, 1, p));
      const shake = Math.sin(p * 54) * 0.03 * bell(p, 0.52, 0.84);
      upperPitch += -0.22 * wind + 0.3 * slam;
      upperRoll += -0.06 * wind + 0.1 * slam;
      upperY += 0.1 * wind - 0.14 * slam;
      rootZ += 0.34 * slam - 0.1 * wind;
      rootRoll += shake;
      headX += -0.28 * wind + 0.36 * slam;
      headY += Math.sin(p * 22) * 0.1 * slam;
      jawOpen += 0.5 * wind + 0.12 * slam;
      armLX += -1.3 * wind - 0.65 * slam;
      armLZ += 0.22 * wind - 0.15 * slam;
      armRX += -1.45 * wind - 0.25 * slam;
      armRY += 0.2 * wind;
      armRZ += -0.18 * wind + 0.1 * slam;
      wingLift += 0.36 * wind + 0.38 * slam;
      wingSweep += 0.16 * wind - 0.08 * slam;
      staffX += -0.82 * wind + 1.18 * slam;
      staffLift += 0.34 * wind - 0.2 * slam;
      staffPush += -0.1 * wind + 0.5 * slam;
      coreBoost += 0.9 * wind + 2.6 * slam;
      eyeBoost += 1.1 * wind + 0.9 * slam;
      orbBoost += 0.9 * wind + 1.5 * slam;
      orbitSpeed += 3.4 * wind + 3.2 * slam;
      orbSpread += 0.5 * wind + 0.2 * slam;
      orbLift += 0.2 * wind - 0.25 * slam;
      emberSpeed += 2.0 * slam;
      auraVis *= 1 + 0.5 * slam;
    } else if (act === 'cast') {
      const w = bell(p, 0, 1);
      upperPitch += -0.16 * w;
      upperY += 0.12 * w;
      headX += -0.32 * w;
      headY += Math.sin(p * 14) * 0.1 * w;
      jawOpen += 0.52 * w;
      armLX += -0.5 * w;
      armLZ += -0.25 * w;
      armRX += -0.6 * w;
      armRZ += 0.2 * w;
      wingLift += 0.4 * w;
      staffX += -0.4 * w;
      staffLift += 0.25 * w;
      coreBoost += 1.5 * w;
      eyeBoost += 0.9 * w;
      orbBoost += 1.3 * w;
      orbitSpeed += 2.8 * w;
      orbSpread += 0.45 * w;
      auraVis *= 1 + 0.55 * w;
    } else if (act === 'hit') {
      const w = Math.sin(Math.min(1, p / 0.24) * Math.PI * 0.5) * (1 - smoothstep(0.24, 1, p));
      upperPitch += -0.24 * w;
      upperRoll += Math.sin(p * 34) * 0.07 * w;
      rootZ += -0.2 * w;
      rootRoll += Math.sin(p * 30) * 0.028 * w;
      headX += -0.3 * w + Math.sin(p * 40) * 0.08 * w;
      headY += Math.sin(p * 34) * 0.18 * w;
      jawOpen += 0.26 * w;
      armLX += 0.25 * w;
      armRX += 0.2 * w;
      wingLift += 0.28 * w;
      wingSweep += 0.14 * w;
      staffX += 0.18 * w;
      coreBoost *= 1 - 0.55 * w;
      eyeBoost *= 1 - 0.55 * w;
      orbBoost *= 1 - 0.45 * w;
      auraVis *= 1 - 0.42 * w;
    } else if (act === 'dead') {
      const e = easeInOutCubic(p);
      rootY += -0.28 * e;
      upperPitch += 0.5 * e;
      upperRoll += 0.14 * e;
      upperY += -0.52 * e;
      upperS *= 1 - 0.05 * e;
      headX += 0.55 * e;
      headZ += 0.2 * e;
      headY = headY * (1 - e) + 0.24 * e;
      jawOpen = lerp(jawOpen, 0.42, e);
      armLX += 0.5 * e;
      armLZ += -0.3 * e;
      armRX += 0.45 * e;
      armRZ += 0.2 * e;
      wingLift = lerp(wingLift, -0.42, e);
      wingSweep = lerp(wingSweep, 0.95, e);
      staffX += 0.95 * e;
      staffLift += -0.55 * e;
      staffPush += 0.15 * e;
      coreBoost *= Math.max(0, 1 - e * 1.15);
      eyeBoost *= Math.max(0, 1 - e * 1.3);
      orbBoost *= Math.max(0, 1 - e * 1.2);
      auraVis *= Math.max(0, 1 - e * 1.2);
      orbitSpeed *= 1 - e;
      emberSpeed *= 1 - e;
      orbVis = Math.max(0, 1 - e * 1.45);
      orbSpread *= 1 - 0.7 * e;
      orbLift -= 0.9 * e;
    } else if (act === 'spawn') {
      const e = easeOutCubic(p);
      rootY += lerp(-3.2, 0, e);
      upperPitch += lerp(0.42, 0, e);
      upperY += lerp(-0.7, 0, e);
      upperS *= lerp(0.86, 1, e);
      upperRoll += Math.sin(p * 8) * 0.06 * (1 - p);
      headX += -0.38 * bell(p, 0.12, 0.86);
      jawOpen += 0.55 * bell(p, 0.18, 0.9);
      armLX += -0.7 * bell(p, 0.14, 0.86);
      armRX += -0.8 * bell(p, 0.14, 0.86);
      wingLift += 0.75 * bell(p, 0.14, 0.9);
      wingSweep += -0.2 * bell(p, 0.14, 0.9);
      staffX += -0.45 * bell(p, 0.14, 0.86);
      staffLift += 0.25 * bell(p, 0.14, 0.86);
      coreBoost *= lerp(0.05, 1, smoothstep(0.06, 0.5, p)) + 1.3 * bell(p, 0.24, 0.9);
      eyeBoost *= lerp(0, 1, smoothstep(0.16, 0.52, p)) + 0.7 * bell(p, 0.28, 0.84);
      orbBoost *= lerp(0.1, 1, smoothstep(0.2, 0.62, p)) + 1.0 * bell(p, 0.28, 0.9);
      auraVis *= smoothstep(0.08, 0.6, p) * (0.8 + 0.6 * bell(p, 0.3, 0.92));
      orbitSpeed += 4.0 * (1 - p);
      emberSpeed += 2.2 * (1 - p);
      orbVis = smoothstep(0.2, 0.7, p);
      orbSpread *= lerp(1.7, 1, easeOutCubic(p));
      orbLift += lerp(-0.8, 0, e);
    } else if (act === 'stunned') {
      rootRoll += Math.sin(t * 19) * 0.02;
      upperRoll += Math.sin(t * 23) * 0.04;
      headZ += Math.sin(t * 18) * 0.1;
      jawOpen = lerp(jawOpen, 0.3 + 0.14 * Math.sin(t * 11), 0.7);
      wingLift += -0.18;
      coreBoost *= 0.55 + 0.25 * Math.sin(t * 14);
      auraVis *= 0.55;
    }

    /* ---- apply transforms ---- */
    root.position.set(0, rootY, rootZ);
    root.rotation.set(rootPitch, 0, rootRoll);
    upper.position.set(0, upperY, 0);
    upper.rotation.set(upperPitch, upperYaw, upperRoll);
    upper.scale.set(upperS, upperS, upperS);
    headPivot.rotation.set(headX, headY, headZ);
    jaw.rotation.set(0.05 + jawOpen, 0, 0);
    armL.rotation.set(armLX, 0, armLZ);
    armR.rotation.set(armRX, armRY, armRZ);
    wingL.rotation.set(0.08, -wingSweep, -wingLift);
    wingR.rotation.set(0.08, wingSweep, wingLift);
    staff.rotation.set(staffX, 0, -0.06);
    staff.position.set(1.98 - UPPER_PIVOT[0], 3.3 - UPPER_PIVOT[1] + staffLift, 1.32 - UPPER_PIVOT[2] + staffPush);

    /* ---- glow ---- */
    const coreClamp = Math.max(0, coreBoost);
    const eyeClamp = Math.max(0, eyeBoost);
    const orbClamp = Math.max(0, orbBoost);
    const auraClamped = Math.max(0, auraVis);
    coreMat.emissiveIntensity = 2.3 * coreClamp;
    coreHotMat.emissiveIntensity = 3.0 * coreClamp;
    eyeMat.emissiveIntensity = 3.0 * eyeClamp;
    ghostGlowMat.emissiveIntensity = 2.1 * (0.7 + 0.3 * orbClamp);
    ghostCyanMat.emissiveIntensity = 2.1 * coreClamp;
    orbMat.emissiveIntensity = 2.4 * orbClamp;
    scaleMat.emissiveIntensity = 0.34 + 0.07 * Math.sin(t * 1.9);
    armorMat.emissiveIntensity = 0.32 + 0.07 * Math.sin(t * 1.9 + 0.4);
    wingMat.emissiveIntensity = 0.46 + 0.12 * Math.sin(t * 2.2 + 0.7);
    finMat.emissiveIntensity = 0.48 + 0.13 * Math.sin(t * 2.4);
    coreHaloMat.opacity = clamp(0.26 * coreClamp, 0, 0.85);
    coreHaloBigMat.opacity = clamp(0.11 * coreClamp, 0, 0.6);
    eyeHaloMat.opacity = clamp(0.32 * eyeClamp, 0, 0.8);
    orbHaloMat.opacity = clamp(0.3 * orbClamp * orbVis, 0, 0.9);
    const coreScale = 1 + 0.045 * Math.sin(t * 2.2) + 0.05 * clamp(coreClamp - 1, -1, 2.4);
    coreGroup.scale.setScalar(Math.max(0.2, coreScale));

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

    // ghost orbs orbit the torso and bob independently
    for (let i = 0; i < orbs.length; i++) {
      const o = orbSpecs[i];
      const a = o.angle + orbitAngle * o.speed * 1.6;
      const r = o.radius * orbSpread + Math.sin(t * 1.1 + o.phase) * 0.14;
      const x = Math.cos(a) * r;
      const y = o.baseY + orbLift + Math.sin(t * 1.5 + o.phase) * 0.22;
      const z = Math.sin(a) * r;
      const sc = Math.max(0.0001, orbVis * (0.86 + 0.14 * Math.sin(t * 2.1 + o.phase)));
      orbs[i].core.position.set(x, y, z);
      orbs[i].halo.position.set(x, y, z);
      orbs[i].core.scale.setScalar(sc);
      orbs[i].halo.scale.setScalar(sc);
      orbs[i].core.visible = orbVis > 0.02;
      orbs[i].halo.visible = orbVis > 0.02;
    }

    for (let i = 0; i < moteSeeds.length; i++) {
      const s = moteSeeds[i];
      const life = (((t * s.speed * emberSpeed + s.phase) % 1) + 1) % 1;
      const a = s.angle + t * s.swirl + Math.sin(t * 0.8 + i) * 0.35;
      const r = s.radius * (0.7 + 0.55 * life) + Math.sin(t * 2.0 + i * 1.7) * 0.1;
      const y = 0.3 + life * s.rise;
      const sc = Math.max(0.0001, s.size * Math.sin(Math.PI * life) * orbVis * (0.85 + 0.2 * Math.sin(t * 7 + i)));
      motes.set(i, Math.cos(a) * r, y, Math.sin(a) * r, sc, sc * 1.35, sc, t * 0.8 + i, a, 0);
    }
    motes.commit();
    for (let i = 0; i < sparkSeeds.length; i++) {
      const s = sparkSeeds[i];
      const life = (((t * s.speed * emberSpeed + s.phase) % 1) + 1) % 1;
      const a = s.angle - t * s.swirl * 1.2 + Math.sin(t * 1.1 + i) * 0.3;
      const r = s.radius * (0.8 + 0.4 * life);
      const y = 1.0 + life * s.rise;
      const tw = 0.5 + 0.5 * Math.sin(t * 5.2 + i * 1.9);
      const sc = Math.max(0.0001, s.size * (0.35 + 0.65 * tw) * orbVis);
      sparks.set(i, Math.cos(a) * r, y, Math.sin(a) * r, sc, sc, sc, 0, a, 0);
    }
    sparks.commit();
  };

  /* ---------------------------------------------------------------- */
  /* Runtime                                                           */
  /* ---------------------------------------------------------------- */
  const rig = new ModelRuntime({
    group,
    height: 6.2,
    radius: 2.9,
    pose,
    flashMaterials: [scaleMat, armorMat, wingMat, goldMat, hornMat, bellyMat, finMat, coreMat, coreHotMat, eyeMat, ghostGlowMat, ghostCyanMat, orbMat, auraGlyphMat, accentGlowMat],
    onTeam: setAccent,
    durations: { attack: 1.0, hit: 0.4, dead: 1.15, spawn: 1.25, cast: 0.95 },
  });
  rig.update(0, { action: 'idle' });

  group.userData = { modelKind: 'monster', monsterType: 'overlord', facing: '+Z', team };
  return rig;
}
