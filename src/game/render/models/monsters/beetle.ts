/**
 * 赤甲 (beetle) — 赤红重甲独角仙.
 * A glossy crimson rhinoceros/Hercules beetle: domed pronotum, split elytra
 * with a glowing molten seam and gold edge trim, a towering pair of curved
 * crimson horns, teal jewel inlays, six armored legs and amber eyes (plus a
 * smaller secondary pair). Height ≈ 3.0 (horn tip), footprint radius ≈ 1.5.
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

const SHELL_STOPS: [number, string][] = [
  [0, '#34090f'],
  [0.3, '#66121c'],
  [0.62, '#a01c27'],
  [0.86, '#d63e33'],
  [1, '#ff7c52'],
];
const PRONOTUM_STOPS: [number, string][] = [
  [0, '#3a0a10'],
  [0.38, '#6e1320'],
  [0.72, '#a61e28'],
  [1, '#e04c38'],
];
const UNDER_STOPS: [number, string][] = [
  [0, '#1c0a0a'],
  [0.5, '#3c1614'],
  [1, '#76301f'],
];
const HORN_STOPS: [number, string][] = [
  [0, '#1a0709'],
  [0.38, '#471014'],
  [0.68, '#861d1b'],
  [0.87, '#d85a2a'],
  [1, '#ffc46a'],
];
const CHITIN_STOPS: [number, string][] = [
  [0, '#1e0a09'],
  [0.5, '#451714'],
  [1, '#84351f'],
];
const JEWEL_STOPS: [number, string][] = [
  [0, '#0b3d42'],
  [0.45, '#1c8c86'],
  [0.82, '#58e0cf'],
  [1, '#d6fff8'],
];

function makeBlob(
  radius: number,
  wSeg: number,
  hSeg: number,
  noise: number,
  seed: number,
  squash: Vec3,
  pos: Vec3,
  stops: [number, string][] = SHELL_STOPS,
  rot: Vec3 = [0, 0, 0],
  freq = 1.7,
): THREE.BufferGeometry {
  const g = blobGeo(radius, wSeg, hSeg, noise, seed, squash, freq);
  place(g, pos, rot);
  return paintBoundsGradientY(g, stops);
}

function makeHorn(points: Vec3[], r0: number, rMid: number, r1 = 0.012, radial = 8, segments = 14, flatten: [number, number] = [1, 1]): THREE.BufferGeometry {
  const g = tubeGeo(points, radiusProfile(r0, rMid, r1, 0.34), { segments, radial, flatten });
  return paintBoundsGradientY(g, HORN_STOPS);
}

function makeChitinTube(points: Vec3[], r0: number, rMid: number, r1 = 0.01, radial = 6, segments = 8): THREE.BufferGeometry {
  const g = tubeGeo(points, radiusProfile(r0, rMid, r1, 0.4), { segments, radial });
  return paintBoundsGradientY(g, CHITIN_STOPS);
}

export function createBeetleModel(team: Faction = 'neutral'): AnimatedModel {
  const group = new THREE.Group();
  group.name = 'monster:beetle';

  /* ---------------------------------------------------------------- */
  /* Materials                                                         */
  /* ---------------------------------------------------------------- */
  const shellMat = vcPbr({ roughness: 0.2, metalness: 0.38, emissive: '#3a0808', emissiveIntensity: 0.22, ...RIM.warm });
  const chitinMat = vcPbr({ roughness: 0.42, metalness: 0.32, emissive: '#220807', emissiveIntensity: 0.22, ...RIM.warm });
  const hornMat = vcPbr({ roughness: 0.24, metalness: 0.4, emissive: '#3c0c05', emissiveIntensity: 0.36, ...RIM.warm });
  const goldMat = pbr({ color: '#e3ac48', roughness: 0.24, metalness: 0.92, emissive: '#4a2a08', emissiveIntensity: 0.28, ...RIM.warm });
  const jewelMat = vcPbr({ roughness: 0.08, metalness: 0.55, emissive: '#0e5a54', emissiveIntensity: 0.65, ...RIM.cool });
  const eyeMat = glowMat('#ffb347', 2.9);
  const eyeHaloMat = additiveMat('#ff9a3a', 0.34);
  const seamMat = glowMat('#ff7a2a', 2.2);
  const seamHotMat = glowMat('#ffe08a', 2.9);
  const jewelGlowMat = glowMat('#58e0cf', 1.8);
  const accentGlowMat = glowMat(ACCENT[team], 1.9);
  const accentHaloMat = additiveMat(ACCENT[team], 0.36);
  const auraFillMat = additiveMat('#ffffff', 0.44, { vertexColors: true });
  const auraGlyphMat = glowMat('#ffb347', 1.45);
  const poolMat = additiveMat('#ffffff', 0.26, { vertexColors: true });
  const accentAddMat = additiveMat(ACCENT[team], 0.56);
  const moteMat = additiveMat('#ffd27a', 0.92);
  const sparkMat = additiveMat('#7ff2df', 0.8);

  /* ---------------------------------------------------------------- */
  /* Hierarchy (bodyPivot gives the whole carapace a mid-body pivot)   */
  /* ---------------------------------------------------------------- */
  const root = new THREE.Group();
  root.name = 'body-root';
  const BP_Y = 1.05;
  const HEAD_PIVOT: Vec3 = [0, 1.32, 0.95];
  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'body-pivot';
  bodyPivot.position.set(0, BP_Y, 0);
  const bodyModel = new THREE.Group();
  bodyModel.name = 'body-model';
  bodyModel.position.set(0, -BP_Y, 0);
  const headPivot = new THREE.Group();
  headPivot.name = 'head-pivot';
  headPivot.position.set(HEAD_PIVOT[0], HEAD_PIVOT[1] - BP_Y, HEAD_PIVOT[2]);
  const headModel = new THREE.Group();
  headModel.name = 'head-model';
  headModel.position.set(-HEAD_PIVOT[0], -HEAD_PIVOT[1], -HEAD_PIVOT[2]);
  const auraGroup = new THREE.Group();
  auraGroup.name = 'aura';
  const auraSpin = new THREE.Group();
  auraSpin.name = 'aura-spin';
  const orbit = new THREE.Group();
  orbit.name = 'orbit';

  group.add(root, auraGroup, orbit);
  root.add(bodyPivot);
  bodyPivot.add(bodyModel, headPivot);
  headPivot.add(headModel);

  /* ---------------------------------------------------------------- */
  /* Carapace (model coordinates)                                      */
  /* ---------------------------------------------------------------- */
  const shellGeos: THREE.BufferGeometry[] = [];
  // pronotum dome + raised crest
  shellGeos.push(makeBlob(0.72, 22, 14, 0.035, 31, [1.12, 0.74, 0.96], [0, 1.38, 0.34], PRONOTUM_STOPS));
  shellGeos.push(makeBlob(0.5, 16, 10, 0.045, 33, [0.9, 0.62, 1.08], [0, 1.62, 0.3], PRONOTUM_STOPS));
  // two elytra (wing cases), slightly split along the spine
  for (const side of [-1, 1] as const) {
    shellGeos.push(
      makeBlob(0.72, 20, 14, 0.032, 41 + side, [0.66, 0.72, 1.62], [side * 0.43, 1.36, -0.78], SHELL_STOPS, [0.04, side * 0.05, side * 0.07]),
    );
  }
  const shellMesh = mesh(mergeGeo(shellGeos), shellMat, { name: 'carapace' });
  bodyModel.add(shellMesh);

  // chitin underside: belly, abdomen, segmented plates
  const underGeos: THREE.BufferGeometry[] = [];
  underGeos.push(makeBlob(0.62, 18, 12, 0.05, 35, [1.0, 0.72, 1.35], [0, 0.95, 0.05], UNDER_STOPS));
  underGeos.push(makeBlob(0.5, 14, 9, 0.04, 43, [0.86, 0.62, 1.2], [0, 0.86, -0.75], UNDER_STOPS));
  for (let i = 0; i < 3; i++) {
    const plate = rockGeo(0.34, 1, 45 + i, [1.0, 0.3, 0.66]);
    place(plate, [0, 0.6 - i * 0.02, -0.28 - i * 0.43], [0.12, 0, 0]);
    underGeos.push(paintBoundsGradientY(plate, CHITIN_STOPS));
  }
  bodyModel.add(mesh(mergeGeo(underGeos), chitinMat, { name: 'underbelly' }));

  // gold trims: elytra edge tubes, pronotum collar arc, studs, tail spikes
  const goldGeos: THREE.BufferGeometry[] = [];
  const goldTubes: { pts: Vec3[]; r: number }[] = [];
  for (const side of [-1, 1] as const) {
    const s = side;
    goldTubes.push({
      pts: [
        [s * 0.66, 1.58, 0.2],
        [s * 0.86, 1.46, -0.4],
        [s * 0.86, 1.34, -1.1],
        [s * 0.7, 1.22, -1.72],
        [s * 0.38, 1.2, -1.92],
      ],
      r: 0.036,
    });
  }
  for (const t of goldTubes) {
    goldGeos.push(tubeGeo(t.pts, radiusProfile(t.r, t.r * 0.9, 0.018, 0.6), { segments: 14, radial: 6 }));
  }
  // pronotum collar arc
  goldGeos.push(
    tubeGeo(
      [
        [-0.6, 1.44, 0.68],
        [-0.34, 1.7, 0.82],
        [0, 1.8, 0.88],
        [0.34, 1.7, 0.82],
        [0.6, 1.44, 0.68],
      ],
      radiusProfile(0.03, 0.042, 0.03, 0.5),
      { segments: 12, radial: 6 },
    ),
  );
  const studPositions: Vec3[] = [
    [-0.46, 1.82, -0.34],
    [0.46, 1.82, -0.34],
    [-0.43, 1.76, -0.86],
    [0.43, 1.76, -0.86],
    [-0.38, 1.64, -1.36],
    [0.38, 1.64, -1.36],
    [-0.5, 1.62, 0.72],
    [0.5, 1.62, 0.72],
  ];
  for (const [x, y, z] of studPositions) {
    const stud = new THREE.SphereGeometry(0.055, 6, 5);
    stud.scale(1, 0.8, 1);
    stud.translate(x, y, z);
    goldGeos.push(stud);
  }
  // rear gold spikes
  for (const side of [-1, 1] as const) {
    const s = side;
    const spike = gemGeo({ radius: 0.075, height: 0.32, sides: 4, seed: 130 + s, irregular: 0.1 });
    place(spike, [s * 0.3, 1.26, -1.86], [-2.08, 0, s * 0.28]);
    goldGeos.push(spike);
  }
  bodyModel.add(mesh(mergeGeo(goldGeos), goldMat, { name: 'gold-trims' }));

  // molten seam between the elytra + side vents
  const seamGeos: THREE.BufferGeometry[] = [];
  seamGeos.push(
    tubeGeo(
      [
        [0, 1.87, -1.82],
        [0, 1.905, -1.4],
        [0, 1.925, -0.9],
        [0, 1.925, -0.4],
        [0, 1.86, 0.12],
      ],
      radiusProfile(0.03, 0.044, 0.022, 0.5),
      { segments: 14, radial: 6, flatten: [1.0, 0.55] },
    ),
  );
  for (const side of [-1, 1] as const) {
    for (let i = 0; i < 2; i++) {
      const vent = new THREE.SphereGeometry(0.085, 8, 6);
      place(vent, [side * 0.56, 1.0 - i * 0.08, -0.55 - i * 0.48], [0, side * 0.2, side * 0.5], [0.55, 0.42, 1.35]);
      seamGeos.push(vent);
    }
  }
  bodyModel.add(mesh(mergeGeo(seamGeos), seamMat, { name: 'molten-seam', shadow: false }));

  // hot inner filament along the seam
  const seamHot = tubeGeo(
    [
      [0, 1.9, -1.5],
      [0, 1.935, -1.0],
      [0, 1.935, -0.5],
      [0, 1.89, -0.05],
    ],
    radiusProfile(0.012, 0.02, 0.01, 0.5),
    { segments: 10, radial: 5 },
  );
  bodyModel.add(mesh(seamHot, seamHotMat, { name: 'seam-filament', shadow: false }));

  // teal jewel inlays
  const jewelGeos: THREE.BufferGeometry[] = [];
  const jewelPos: Vec3[] = [
    [-0.62, 1.74, -0.16],
    [0.62, 1.74, -0.16],
    [-0.56, 1.66, -0.86],
    [0.56, 1.66, -0.86],
    [-0.44, 1.76, 0.36],
    [0.44, 1.76, 0.36],
  ];
  for (let i = 0; i < jewelPos.length; i++) {
    const [x, y, z] = jewelPos[i];
    const j = gemGeo({ radius: 0.07, height: 0.2, sides: 5, seed: 150 + i, irregular: 0.12 });
    place(j, [x, y, z], [-0.55, 0, x < 0 ? -0.35 : 0.35]);
    jewelGeos.push(paintBoundsGradientY(j, JEWEL_STOPS));
  }
  bodyModel.add(mesh(mergeGeo(jewelGeos), jewelMat, { name: 'teal-jewels' }));

  // accent gem on the pronotum crest
  const crestGem = mesh(new THREE.SphereGeometry(0.085, 12, 9), accentGlowMat, { name: 'crest-gem', shadow: false });
  crestGem.position.set(0, 1.86, 0.44);
  const crestHalo = mesh(new THREE.SphereGeometry(0.2, 12, 8), accentHaloMat, { name: 'crest-halo', shadow: false, renderOrder: 3 });
  crestHalo.position.set(0, 1.86, 0.47);
  bodyModel.add(crestGem, crestHalo);

  /* ---------------------------------------------------------------- */
  /* Head, horns, antennae, mandibles (headModel = model coords)       */
  /* ---------------------------------------------------------------- */
  const headShell: THREE.BufferGeometry[] = [];
  headShell.push(makeBlob(0.36, 18, 12, 0.04, 51, [1.0, 0.8, 0.95], [0, 1.3, 1.08], HORN_STOPS, [0, 0, 0], 2.0));
  headShell.push(
    (() => {
      const g = rockGeo(0.28, 1, 53, [1.12, 0.5, 0.72]);
      place(g, [0, 1.48, 1.22]);
      return paintBoundsGradientY(g, HORN_STOPS);
    })(),
  );
  const headShellMesh = mesh(mergeGeo(headShell), hornMat, { name: 'head-shell' });
  headModel.add(headShellMesh);

  // Chitin mandibles + palps
  const mouthGeos: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const s = side;
    mouthGeos.push(
      makeChitinTube(
        [
          [s * 0.22, 1.14, 1.34],
          [s * 0.34, 1.08, 1.54],
          [s * 0.26, 1.06, 1.72],
          [s * 0.1, 1.1, 1.82],
        ],
        0.085,
        0.07,
        0.01,
        7,
        9,
      ),
    );
    mouthGeos.push(
      makeChitinTube(
        [
          [s * 0.16, 1.1, 1.42],
          [s * 0.2, 0.98, 1.58],
          [s * 0.16, 0.9, 1.68],
        ],
        0.036,
        0.028,
        0.008,
        5,
        6,
      ),
    );
  }
  headModel.add(mesh(mergeGeo(mouthGeos), chitinMat, { name: 'mandibles' }));

  // Horns (merged): cephalic main horn, thorax pincer horn, lateral horns
  const hornGeos: THREE.BufferGeometry[] = [];
  hornGeos.push(
    makeHorn(
      [
        [0, 1.5, 1.2],
        [0, 1.86, 1.64],
        [0, 2.32, 1.86],
        [0, 2.74, 1.72],
        [0, 2.98, 1.42],
      ],
      0.23,
      0.2,
      0.012,
      9,
      18,
    ),
  );
  hornGeos.push(
    makeHorn(
      [
        [0, 1.36, 0.98],
        [0, 1.52, 1.46],
        [0, 1.78, 1.9],
        [0, 2.14, 2.16],
        [0, 2.5, 2.14],
      ],
      0.2,
      0.16,
      0.012,
      8,
      16,
    ),
  );
  for (const side of [-1, 1] as const) {
    const s = side;
    hornGeos.push(
      makeHorn(
        [
          [s * 0.36, 1.42, 1.16],
          [s * 0.58, 1.68, 1.42],
          [s * 0.68, 1.98, 1.5],
          [s * 0.62, 2.24, 1.42],
        ],
        0.105,
        0.08,
        0.01,
        6,
        12,
      ),
    );
  }
  headModel.add(mesh(mergeGeo(hornGeos), hornMat, { name: 'horns' }));

  // Antennae with glowing clubs
  const antennaGeos: THREE.BufferGeometry[] = [];
  const tipGeos: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const s = side;
    const ant = tubeGeo(
      [
        [s * 0.24, 1.56, 1.34],
        [s * 0.46, 1.82, 1.46],
        [s * 0.66, 2.08, 1.38],
        [s * 0.76, 2.28, 1.18],
      ],
      (t) => 0.032 + 0.05 * smoothstep(0.72, 0.92, t) - 0.03 * smoothstep(0.94, 1, t),
      { segments: 10, radial: 6 },
    );
    antennaGeos.push(paintBoundsGradientY(ant, HORN_STOPS));
    const tip = new THREE.SphereGeometry(0.062, 9, 7);
    tip.translate(s * 0.76, 2.29, 1.17);
    tipGeos.push(tip);
  }
  headModel.add(
    mesh(mergeGeo(antennaGeos), hornMat, { name: 'antennae' }),
    mesh(mergeGeo(tipGeos), jewelGlowMat, { name: 'antenna-tips', shadow: false }),
  );

  // Eyes: 2 large primary + 2 small secondary, merged, plus halos
  const eyeGeos: THREE.BufferGeometry[] = [];
  const eyeHaloGeos: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const s = side;
    const eye = new THREE.SphereGeometry(0.086, 10, 8);
    place(eye, [s * 0.31, 1.37, 1.275], [0, s * 0.26, s * 0.28], [0.92, 1.05, 0.6]);
    eyeGeos.push(eye);
    const halo = new THREE.SphereGeometry(0.165, 8, 6);
    place(halo, [s * 0.315, 1.375, 1.3], [0, s * 0.26, s * 0.28], [0.95, 1.0, 0.55]);
    eyeHaloGeos.push(halo);
    const smallEye = new THREE.SphereGeometry(0.048, 8, 6);
    place(smallEye, [s * 0.2, 1.535, 1.29], [0, s * 0.2, s * 0.25], [1.0, 0.85, 0.6]);
    eyeGeos.push(smallEye);
  }
  headModel.add(
    mesh(mergeGeo(eyeGeos), eyeMat, { name: 'eyes', shadow: false }),
    mesh(mergeGeo(eyeHaloGeos), eyeHaloMat, { name: 'eye-halos', shadow: false, renderOrder: 3 }),
  );

  /* ---------------------------------------------------------------- */
  /* Six legs (leg-local, pivot at coxa; children of bodyPivot)        */
  /* ---------------------------------------------------------------- */
  interface LegRef {
    grp: THREE.Group;
    side: -1 | 1;
    phase: number;
    front: boolean;
    hind: boolean;
  }
  const legs: LegRef[] = [];
  const legSpecs: { x: number; y: number; z: number; side: -1 | 1; front: boolean; hind: boolean }[] = [
    { x: -0.62, y: 0.96, z: 0.62, side: -1, front: true, hind: false },
    { x: 0.62, y: 0.96, z: 0.62, side: 1, front: true, hind: false },
    { x: -0.72, y: 0.94, z: 0.02, side: -1, front: false, hind: false },
    { x: 0.72, y: 0.94, z: 0.02, side: 1, front: false, hind: false },
    { x: -0.68, y: 0.94, z: -0.62, side: -1, front: false, hind: true },
    { x: 0.68, y: 0.94, z: -0.62, side: 1, front: false, hind: true },
  ];
  for (let i = 0; i < legSpecs.length; i++) {
    const spec = legSpecs[i];
    const s = spec.side;
    const grp = new THREE.Group();
    grp.name = `leg-${i}`;
    grp.position.set(spec.x, spec.y - BP_Y, spec.z);
    bodyPivot.add(grp);
    legs.push({ grp, side: s, phase: i * 0.9 + 0.3, front: spec.front, hind: spec.hind });

    const zOff = spec.front ? 0.06 : spec.hind ? -0.06 : 0;
    const chitin: THREE.BufferGeometry[] = [];
    // joint socket
    const socket = new THREE.SphereGeometry(0.145, 10, 8);
    socket.translate(0, 0, 0);
    chitin.push(paintBoundsGradientY(socket, CHITIN_STOPS));
    chitin.push(
      makeChitinTube(
        [
          [0, 0, 0],
          [s * 0.2, 0.15, zOff * 0.4],
          [s * 0.42, 0.16, zOff],
        ],
        0.13,
        0.115,
        0.075,
        7,
        8,
      ),
    );
    chitin.push(
      makeChitinTube(
        [
          [s * 0.42, 0.16, zOff],
          [s * 0.56, -0.32, zOff * 1.3],
          [s * 0.64, -0.82, zOff * 1.5],
        ],
        0.075,
        0.06,
        0.032,
        7,
        8,
      ),
    );
    grp.add(mesh(mergeGeo(chitin), chitinMat, { name: `leg-chitin-${i}` }));

    const gold: THREE.BufferGeometry[] = [];
    const knee = new THREE.SphereGeometry(0.095, 8, 6);
    knee.scale(1, 0.85, 1);
    knee.translate(s * 0.42, 0.16, zOff);
    gold.push(knee);
    // claw / tarsus
    const claw = tubeGeo(
      [
        [s * 0.64, -0.82, zOff * 1.5],
        [s * 0.7, -0.9, zOff * 1.6],
        [s * 0.78, -0.955, zOff * 1.7 + 0.04],
      ],
      radiusProfile(0.04, 0.03, 0.006, 0.3),
      { segments: 6, radial: 5 },
    );
    gold.push(claw);
    grp.add(mesh(mergeGeo(gold), goldMat, { name: `leg-gold-${i}` }));
  }

  /* ---------------------------------------------------------------- */
  /* Aura, runes, team accent                                          */
  /* ---------------------------------------------------------------- */
  const fillGeo = ringGeo(0.92, 1.92, 64, 2);
  paintRadial(fillGeo, 0.92, 1.92, [
    [0, '#000000'],
    [0.24, '#4a1410'],
    [0.5, '#d0581e'],
    [0.8, '#3a120a'],
    [1, '#000000'],
  ]);
  const innerGeo = ringGeo(0.94, 1.06, 56, 1);
  paintRadial(innerGeo, 0.94, 1.06, [
    [0, '#000000'],
    [0.5, '#ffb45a'],
    [1, '#d0521c'],
  ]);
  const poolGeo = ringGeo(0.02, 1.32, 40, 2);
  paintRadial(poolGeo, 0.02, 1.32, [
    [0, '#48160c'],
    [0.6, '#220b07'],
    [1, '#000000'],
  ]);
  const auraFill = mesh(mergeGeo([fillGeo, innerGeo]), auraFillMat, { name: 'aura-fill', shadow: false, renderOrder: 1 });
  const auraPool = mesh(poolGeo, poolMat, { name: 'aura-pool', shadow: false, renderOrder: 0 });
  const glyphGeo = mergeGeo([
    runeRingGeo({ count: 10, radius: 1.34, size: 0.26, y: 0.032, seed: 13, barWidth: 0.06 }),
    dashesGeo({ count: 24, radius: 1.55, length: 0.1, width: 0.034, y: 0.03, longEvery: 4, longScale: 1.75 }),
    dashesGeo({ count: 12, radius: 1.12, length: 0.08, width: 0.03, y: 0.03 }),
  ]);
  auraSpin.add(mesh(glyphGeo, auraGlyphMat, { name: 'aura-glyphs', shadow: false, renderOrder: 1 }));
  const accentRing = ringGeo(1.66, 1.705, 64, 1);
  const accentDashes = dashesGeo({ count: 16, radius: 1.76, length: 0.1, width: 0.036, y: 0.028, longEvery: 4, longScale: 1.8 });
  const accentRunes = runeRingGeo({ count: 8, radius: 1.9, size: 0.2, y: 0.028, seed: 31, barWidth: 0.06 });
  auraGroup.add(
    auraPool,
    auraFill,
    auraSpin,
    mesh(mergeGeo([accentRing, accentDashes]), accentAddMat, { name: 'team-accent', shadow: false, renderOrder: 1 }),
    mesh(accentRunes, accentGlowMat, { name: 'team-accent-runes', shadow: false, renderOrder: 1 }),
  );

  /* ---------------------------------------------------------------- */
  /* Motes: amber embers + teal sparkles                               */
  /* ---------------------------------------------------------------- */
  const rng = createRng(0xbee71e);
  const moteCount = 8;
  const motes = new Swarm(moteGeo(0.05), moteMat, moteCount, 'motes');
  orbit.add(motes.mesh);
  const moteSeeds = Array.from({ length: moteCount }, () => ({
    angle: rng() * TAU,
    radius: 0.95 + rng() * 0.9,
    y0: 0.7 + rng() * 1.3,
    yAmp: 0.15 + rng() * 0.25,
    speed: 0.34 + rng() * 0.4,
    swirl: 0.2 + rng() * 0.3,
    size: 0.45 + rng() * 0.55,
    phase: rng() * TAU,
  }));
  const sparkCount = 5;
  const sparks = new Swarm(moteGeo(0.042), sparkMat, sparkCount, 'sparks');
  orbit.add(sparks.mesh);
  const sparkSeeds = Array.from({ length: sparkCount }, () => ({
    angle: rng() * TAU,
    radius: 1.15 + rng() * 0.7,
    y0: 1.1 + rng() * 1.2,
    speed: 0.3 + rng() * 0.35,
    swirl: 0.35 + rng() * 0.35,
    size: 0.5 + rng() * 0.5,
    phase: rng() * TAU,
  }));

  function setAccent(t: Faction): void {
    const c = ACCENT[t] ?? ACCENT.neutral;
    accentGlowMat.emissive.set(c);
    accentHaloMat.color.set(c);
    accentAddMat.color.set(c);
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
    const breathe = Math.sin(t * 1.8);
    let rootY = 0;
    let rootPitch = 0;
    let rootRoll = 0;
    const rootYaw = 0;
    let rootZ = 0;
    let bodyY = BP_Y + breathe * 0.028;
    let bodyPitch = 0.02 + Math.sin(t * 1.8 + 0.4) * 0.022;
    let bodyRoll = Math.sin(t * 0.95) * 0.03;
    let bodyYaw = Math.sin(t * 0.65) * 0.035;
    let bodyScale = 1 + breathe * 0.012;
    let headX = 0.05 + Math.sin(t * 1.8 + 0.7) * 0.065;
    let headY = Math.sin(t * 0.75 + 0.2) * 0.13;
    let headZ = Math.sin(t * 1.1) * 0.045;
    const legX: number[] = legs.map((l) => Math.sin(t * 1.8 + l.phase) * 0.035);
    const legZ: number[] = legs.map((l) => l.side * (0.025 + Math.sin(t * 1.8 + l.phase + 0.6) * 0.03));
    let eyeBoost = 1 + 0.1 * Math.sin(t * 3.0 + 0.5);
    let seamBoost = 1 + 0.18 * Math.sin(t * 3.1) + 0.07 * Math.sin(t * 6.2 + 0.5);
    let jewelBoost = 1 + 0.16 * Math.sin(t * 2.6 + 1.1);
    let auraVis = 1;
    let orbitSpeed = 1;
    let moteVis = 1;

    /* ---- actions ---- */
    if (act === 'attack') {
      const wind = smoothstep(0, 0.3, p) * (1 - smoothstep(0.3, 0.46, p));
      const thrust = smoothstep(0.3, 0.48, p) * (1 - smoothstep(0.6, 1, p));
      const shake = Math.sin(p * 56) * 0.03 * bell(p, 0.48, 0.82);
      bodyY += 0.2 * wind - 0.1 * thrust;
      bodyPitch += -0.44 * wind + 0.26 * thrust;
      rootZ += -0.12 * wind + 0.52 * thrust;
      rootPitch += 0.05 * thrust;
      headX += -0.36 * wind + 0.48 * thrust;
      headY += Math.sin(p * 26) * 0.12 * thrust;
      for (let i = 0; i < legs.length; i++) {
        if (legs[i].front) {
          legX[i] += -0.95 * wind + 0.42 * thrust;
          legZ[i] += legs[i].side * 0.22 * wind;
        } else {
          legX[i] += 0.3 * wind - 0.2 * thrust;
        }
      }
      rootRoll += shake;
      seamBoost += 0.7 * wind + 2.4 * thrust;
      eyeBoost += 1.0 * wind + 0.9 * thrust;
      jewelBoost += 0.6 * wind + 1.0 * thrust;
      orbitSpeed += 3.4 * thrust;
      auraVis *= 1 + 0.45 * thrust;
      bodyScale *= 1 + 0.02 * wind;
    } else if (act === 'cast') {
      const w = bell(p, 0, 1);
      bodyY += 0.16 * w;
      bodyPitch += -0.2 * w;
      headX += -0.3 * w;
      headY += Math.sin(p * 16) * 0.12 * w;
      for (let i = 0; i < legs.length; i++) if (legs[i].front) legX[i] += -0.45 * w;
      seamBoost += 0.9 * w;
      jewelBoost += 0.8 * w;
      eyeBoost += 0.7 * w;
      orbitSpeed += 2.6 * w;
      auraVis *= 1 + 0.5 * w;
    } else if (act === 'hit') {
      const w = Math.sin(Math.min(1, p / 0.25) * Math.PI * 0.5) * (1 - smoothstep(0.25, 1, p));
      rootZ += -0.18 * w;
      rootRoll += Math.sin(p * 38) * 0.035 * w;
      bodyY += -0.08 * w;
      bodyRoll += Math.sin(p * 42) * 0.03 * w;
      bodyPitch += -0.1 * w;
      headX += -0.34 * w + Math.sin(p * 44) * 0.1 * w;
      headY += Math.sin(p * 38) * 0.18 * w;
      for (let i = 0; i < legs.length; i++) {
        legZ[i] += legs[i].side * 0.2 * w;
        legX[i] += (i % 2 === 0 ? 0.12 : -0.1) * w;
      }
      seamBoost *= 1 - 0.5 * w;
      eyeBoost *= 1 - 0.55 * w;
      jewelBoost *= 1 - 0.35 * w;
      auraVis *= 1 - 0.42 * w;
    } else if (act === 'dead') {
      const e = easeInOutCubic(p);
      rootY += -0.1 * e;
      bodyY += -0.56 * e;
      bodyRoll += 0.62 * e;
      bodyPitch += 0.16 * e;
      bodyYaw += 0.1 * e;
      headX += 0.5 * e;
      headZ += 0.25 * e;
      for (let i = 0; i < legs.length; i++) {
        const l = legs[i];
        legX[i] += (l.front ? 0.55 : l.hind ? -0.45 : 0.15) * e;
        legZ[i] += l.side * 0.5 * e;
      }
      eyeBoost *= Math.max(0, 1 - e * 1.3);
      seamBoost *= Math.max(0, 1 - e * 1.28);
      jewelBoost *= Math.max(0, 1 - e * 1.5);
      auraVis *= Math.max(0, 1 - e * 1.2);
      orbitSpeed *= 1 - e;
      moteVis = Math.max(0, 1 - e * 1.5);
    } else if (act === 'spawn') {
      const e = easeOutCubic(p);
      bodyY += lerp(-1.5, 0, e);
      bodyPitch += lerp(-0.4, 0, e);
      bodyRoll += Math.sin(p * 9) * 0.07 * (1 - p);
      bodyScale *= lerp(0.84, 1, e);
      headX += -0.32 * bell(p, 0.12, 0.86);
      headY += Math.sin(p * 16) * 0.2 * (1 - p);
      for (let i = 0; i < legs.length; i++) if (legs[i].front) legX[i] += -0.7 * bell(p, 0.1, 0.72);
      seamBoost *= lerp(0.08, 1, smoothstep(0.06, 0.5, p)) + 1.2 * bell(p, 0.24, 0.9);
      eyeBoost *= lerp(0, 1, smoothstep(0.16, 0.54, p)) + 0.7 * bell(p, 0.28, 0.84);
      jewelBoost *= lerp(0.1, 1, smoothstep(0.1, 0.55, p)) + 0.6 * bell(p, 0.3, 0.85);
      auraVis *= smoothstep(0.08, 0.6, p) * (0.8 + 0.55 * bell(p, 0.3, 0.92));
      orbitSpeed += 3.6 * (1 - p);
      moteVis = smoothstep(0.15, 0.65, p);
      bodyYaw += Math.sin(p * 13) * 0.1 * (1 - p);
    } else if (act === 'stunned') {
      bodyRoll += Math.sin(t * 26) * 0.035;
      bodyPitch += Math.sin(t * 22) * 0.025;
      headZ += Math.sin(t * 24) * 0.12;
      headX += Math.sin(t * 19) * 0.08;
      seamBoost *= 0.55 + 0.2 * Math.sin(t * 16);
      eyeBoost *= 0.6;
      auraVis *= 0.55;
    }
    /* ---- apply transforms ---- */
    root.position.set(0, rootY, rootZ);
    root.rotation.set(rootPitch, rootYaw, rootRoll);
    bodyPivot.position.set(0, bodyY, 0);
    bodyPivot.rotation.set(bodyPitch, bodyYaw, bodyRoll);
    bodyPivot.scale.set(bodyScale, bodyScale, bodyScale);
    headPivot.rotation.set(headX, headY, headZ);
    for (let i = 0; i < legs.length; i++) {
      legs[i].grp.rotation.set(legX[i], 0, legZ[i]);
    }

    /* ---- glow ---- */
    const seamClamp = Math.max(0, seamBoost);
    const eyeClamp = Math.max(0, eyeBoost);
    const jewelClamp = Math.max(0, jewelBoost);
    const auraClamped = Math.max(0, auraVis);
    seamMat.emissiveIntensity = 2.2 * seamClamp;
    seamHotMat.emissiveIntensity = 2.9 * seamClamp;
    eyeMat.emissiveIntensity = 2.9 * eyeClamp;
    eyeHaloMat.opacity = clamp(0.34 * eyeClamp, 0, 0.85);
    jewelMat.emissiveIntensity = 0.65 * jewelClamp;
    jewelGlowMat.emissiveIntensity = 1.8 * jewelClamp;
    shellMat.emissiveIntensity = 0.22 + 0.05 * Math.sin(t * 2.2);
    accentGlowMat.emissiveIntensity = clamp(1.9 * auraClamped, 0, 3.2);
    accentHaloMat.opacity = clamp(0.36 * auraClamped, 0, 0.85);

    orbitAngle += dt * 0.26 * orbitSpeed;
    auraAngle += dt * 0.12;
    auraSpin.rotation.y = auraAngle;
    const auraScale = 0.62 + 0.38 * clamp(auraClamped, 0, 1.25);
    auraGroup.scale.set(auraScale, 1, auraScale);
    auraFillMat.opacity = clamp(0.44 * auraClamped, 0, 1);
    poolMat.opacity = clamp(0.26 * auraClamped, 0, 1);
    accentAddMat.opacity = clamp(0.56 * auraClamped, 0, 1);
    auraGlyphMat.emissiveIntensity = clamp(1.45 * auraClamped, 0, 3.0);

    for (let i = 0; i < moteSeeds.length; i++) {
      const f = moteSeeds[i];
      const a = f.angle + orbitAngle * f.speed * 2.1;
      const r = f.radius + Math.sin(t * 0.9 + f.phase) * 0.12;
      const y = f.y0 + Math.sin(t * 1.7 + f.phase) * f.yAmp;
      const tw = 0.5 + 0.5 * Math.sin(t * 4.2 + f.phase * 2.1);
      const sc = Math.max(0.0001, f.size * (0.45 + 0.55 * tw) * moteVis * (0.6 + 0.4 * auraClamped));
      motes.set(i, Math.cos(a) * r, y, Math.sin(a) * r, sc, sc, sc, 0, a, 0);
    }
    motes.commit();
    for (let i = 0; i < sparkSeeds.length; i++) {
      const f = sparkSeeds[i];
      const a = f.angle - orbitAngle * f.speed * 1.7;
      const r = f.radius + Math.sin(t * 1.1 + f.phase) * 0.1;
      const y = f.y0 + Math.sin(t * 1.9 + f.phase) * 0.22;
      const tw = 0.5 + 0.5 * Math.sin(t * 3.6 + f.phase * 1.7);
      const sc = Math.max(0.0001, f.size * (0.4 + 0.6 * tw) * moteVis * (0.55 + 0.45 * jewelClamp));
      sparks.set(i, Math.cos(a) * r, y, Math.sin(a) * r, sc, sc, sc, 0, a, 0);
    }
    sparks.commit();
  };

  /* ---------------------------------------------------------------- */
  /* Runtime                                                           */
  /* ---------------------------------------------------------------- */
  const rig = new ModelRuntime({
    group,
    height: 3.0,
    radius: 1.5,
    pose,
    flashMaterials: [
      shellMat,
      chitinMat,
      hornMat,
      goldMat,
      jewelMat,
      eyeMat,
      seamMat,
      seamHotMat,
      jewelGlowMat,
      accentGlowMat,
      auraGlyphMat,
    ],
    onTeam: setAccent,
    durations: { attack: 0.82, hit: 0.36, dead: 1.1, spawn: 1.2, cast: 0.8 },
  });
  rig.update(0, { action: 'idle' });

  group.userData = { modelKind: 'monster', monsterType: 'beetle', facing: '+Z', team };
  return rig;
}
