/**
 * 山豪 (boar) — 森林巨疣猪 / 犀角野猪.
 * A shaggy, heavy-shouldered forest boar with a golden-brown mane ridge,
 * moss-covered bark/stone back plates, sweeping ivory tusks, a large rhino
 * horn, cloven hooves and a team-coloured war collar with a glowing medallion.
 * Height ≈ 2.7 (mane), body length ≈ 3.9, footprint radius ≈ 1.5.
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
  red: '#ff7a66',
  neutral: '#ffcf6b',
};

const FUR_BODY: [number, string][] = [
  [0, '#241710'],
  [0.35, '#45301f'],
  [0.7, '#6b4829'],
  [1, '#936538'],
];
const FUR_DARK: [number, string][] = [
  [0, '#18100b'],
  [0.5, '#322115'],
  [1, '#52351f'],
];
const FUR_MANE: [number, string][] = [
  [0, '#2e1b0d'],
  [0.38, '#74451a'],
  [0.75, '#c38a36'],
  [1, '#f5cf80'],
];
const FUR_CHEST: [number, string][] = [
  [0, '#33200f'],
  [0.45, '#7a4c24'],
  [0.85, '#c4934a'],
  [1, '#f0d08a'],
];
const MOSS_PLATE: [number, string][] = [
  [0, '#2f2a22'],
  [0.4, '#5a5142'],
  [0.72, '#74794a'],
  [0.9, '#8a9c55'],
  [1, '#a9bf68'],
];
const HORN_STOPS: [number, string][] = [
  [0, '#33241a'],
  [0.35, '#6f5236'],
  [0.7, '#c9ad7c'],
  [0.92, '#f2e3bf'],
  [1, '#fff8e6'],
];
const TUSK_STOPS: [number, string][] = [
  [0, '#a08152'],
  [0.35, '#d8c193'],
  [0.72, '#f4e9cd'],
  [1, '#fffaf0'],
];
const HOOF_STOPS: [number, string][] = [
  [0, '#120e0c'],
  [0.6, '#2a211c'],
  [1, '#4a3a2e'],
];

function makeBlob(
  radius: number,
  wSeg: number,
  hSeg: number,
  noise: number,
  seed: number,
  squash: Vec3,
  pos: Vec3,
  stops: [number, string][] = FUR_BODY,
  freq = 1.6,
): THREE.BufferGeometry {
  const g = blobGeo(radius, wSeg, hSeg, noise, seed, squash, freq);
  place(g, pos);
  return paintBoundsGradientY(g, stops);
}

function makeRock(
  radius: number,
  detail: number,
  seed: number,
  squash: Vec3,
  pos: Vec3,
  stops: [number, string][] = MOSS_PLATE,
  rot: Vec3 = [0, 0, 0],
): THREE.BufferGeometry {
  const g = rockGeo(radius, detail, seed, squash);
  place(g, pos, rot);
  return paintBoundsGradientY(g, stops);
}

function makeTuft(points: Vec3[], r0: number, rMid: number, stops: [number, string][]): THREE.BufferGeometry {
  const g = tubeGeo(points, radiusProfile(r0, rMid, 0.008, 0.42), { segments: 6, radial: 5, flatten: [1.0, 0.6] });
  return paintBoundsGradientY(g, stops);
}

function makeTusk(points: Vec3[], r0: number, rMid: number, stops: [number, string][]): THREE.BufferGeometry {
  const g = tubeGeo(points, radiusProfile(r0, rMid, 0.007, 0.36), { segments: 12, radial: 8 });
  return paintBoundsGradientY(g, stops);
}

export function createBoarModel(team: Faction = 'neutral'): AnimatedModel {
  const group = new THREE.Group();
  group.name = 'monster:boar';

  /* ---------------------------------------------------------------- */
  /* Materials                                                         */
  /* ---------------------------------------------------------------- */
  const furMat = vcPbr({ roughness: 0.86, metalness: 0.02, emissive: '#1c1108', emissiveIntensity: 0.2, ...RIM.warm });
  const plateMat = vcPbr({ roughness: 0.8, metalness: 0.1, emissive: '#16140c', emissiveIntensity: 0.16, ...RIM.warm });
  const hideMat = vcPbr({ roughness: 0.5, metalness: 0.08, emissive: '#190f0b', emissiveIntensity: 0.15, ...RIM.warm });
  const tuskMat = vcPbr({ roughness: 0.28, metalness: 0.06, emissive: '#3a2c16', emissiveIntensity: 0.16, ...RIM.warm });
  const goldMat = pbr({ color: '#d9a441', roughness: 0.27, metalness: 0.9, emissive: '#3a2408', emissiveIntensity: 0.25, ...RIM.warm });
  const eyeMat = glowMat('#ffb347', 2.8);
  const eyeHaloMat = additiveMat('#ffb347', 0.36);
  const accentMat = pbr({ color: ACCENT[team], roughness: 0.45, metalness: 0.3, emissive: ACCENT[team], emissiveIntensity: 0.25, ...RIM.warm });
  const accentGlowMat = glowMat(ACCENT[team], 2.0);
  const accentHaloMat = additiveMat(ACCENT[team], 0.4);
  const auraFillMat = additiveMat('#ffffff', 0.42, { vertexColors: true });
  const auraGlyphMat = glowMat('#ffca6a', 1.45);
  const poolMat = additiveMat('#ffffff', 0.26, { vertexColors: true });
  const accentAddMat = additiveMat(ACCENT[team], 0.58);
  const fireflyMat = additiveMat('#ffd67a', 0.95);
  const leafMat = additiveMat('#b8e06a', 0.8);

  /* ---------------------------------------------------------------- */
  /* Hierarchy                                                         */
  /* ---------------------------------------------------------------- */
  const root = new THREE.Group();
  root.name = 'body-root';
  const body = new THREE.Group();
  body.name = 'body';
  const head = new THREE.Group();
  head.name = 'head';
  const tail = new THREE.Group();
  tail.name = 'tail';
  const earL = new THREE.Group();
  earL.name = 'ear-left';
  const earR = new THREE.Group();
  earR.name = 'ear-right';
  const legFL = new THREE.Group();
  const legFR = new THREE.Group();
  const legHL = new THREE.Group();
  const legHR = new THREE.Group();
  legFL.name = 'leg-front-left';
  legFR.name = 'leg-front-right';
  legHL.name = 'leg-hind-left';
  legHR.name = 'leg-hind-right';
  const auraGroup = new THREE.Group();
  auraGroup.name = 'aura';
  const auraSpin = new THREE.Group();
  auraSpin.name = 'aura-spin';
  const orbit = new THREE.Group();
  orbit.name = 'orbit';

  const BODY_Y = 1.35;
  body.position.set(0, BODY_Y, 0);
  head.position.set(0, 1.7, 0.92);
  tail.position.set(0, 1.74, -1.46);
  earL.position.set(-0.37, 0.36, 0.3);
  earR.position.set(0.37, 0.36, 0.3);
  legFL.position.set(-0.56, 1.24, 0.86);
  legFR.position.set(0.56, 1.24, 0.86);
  legHL.position.set(-0.62, 1.28, -0.92);
  legHR.position.set(0.62, 1.28, -0.92);

  group.add(root, auraGroup, orbit);
  root.add(body, head, tail, legFL, legFR, legHL, legHR);
  head.add(earL, earR);

  /* ---------------------------------------------------------------- */
  /* Body (body-local coordinates; model y = local y + 1.35)            */
  /* ---------------------------------------------------------------- */
  const bodyFur: THREE.BufferGeometry[] = [];
  bodyFur.push(makeBlob(0.86, 20, 14, 0.055, 31, [1.02, 0.98, 1.6], [0, 0.12, -0.2], FUR_BODY));
  bodyFur.push(makeBlob(0.74, 16, 11, 0.06, 33, [1.0, 0.95, 0.92], [0, 0.1, -0.94], FUR_BODY));
  bodyFur.push(makeBlob(0.68, 16, 11, 0.06, 35, [1.04, 1.06, 0.96], [0, 0.06, 0.6], FUR_CHEST));
  bodyFur.push(makeBlob(0.62, 18, 12, 0.065, 37, [1.05, 0.82, 1.0], [0, 0.62, 0.18], FUR_MANE, 1.9));

  // Spine mane tufts (body-local)
  interface TuftSpec {
    base: Vec3;
    pts: Vec3[];
    r0: number;
    rMid: number;
    stops: [number, string][];
  }
  const spineTufts: TuftSpec[] = [
    { base: [0, 1.02, 0.46], pts: [[0, 0, 0], [0, 0.2, -0.05], [0, 0.36, -0.18], [0, 0.42, -0.42]], r0: 0.17, rMid: 0.16, stops: FUR_MANE },
    { base: [-0.2, 0.98, 0.38], pts: [[-0.03, 0, 0], [-0.06, 0.16, -0.08], [-0.09, 0.27, -0.2], [-0.08, 0.3, -0.4]], r0: 0.145, rMid: 0.14, stops: FUR_MANE },
    { base: [0.2, 0.98, 0.38], pts: [[0.03, 0, 0], [0.06, 0.16, -0.08], [0.09, 0.27, -0.2], [0.08, 0.3, -0.4]], r0: 0.145, rMid: 0.14, stops: FUR_MANE },
    { base: [-0.06, 0.9, 0.08], pts: [[-0.02, 0, 0], [-0.03, 0.12, -0.1], [-0.04, 0.18, -0.26], [-0.02, 0.16, -0.44]], r0: 0.13, rMid: 0.125, stops: FUR_MANE },
    { base: [0.15, 0.87, -0.2], pts: [[0.02, 0, 0], [0.03, 0.1, -0.1], [0.03, 0.14, -0.26], [0.02, 0.12, -0.42]], r0: 0.11, rMid: 0.105, stops: FUR_MANE },
    { base: [-0.13, 0.84, -0.48], pts: [[-0.02, 0, 0], [-0.03, 0.08, -0.1], [-0.03, 0.1, -0.26], [-0.02, 0.08, -0.4]], r0: 0.1, rMid: 0.1, stops: FUR_MANE },
    { base: [0.08, 0.8, -0.76], pts: [[0.02, 0, 0], [0.03, 0.07, -0.1], [0.03, 0.08, -0.24], [0.02, 0.06, -0.38]], r0: 0.1, rMid: 0.09, stops: FUR_MANE },
    { base: [-0.05, 0.74, -1.02], pts: [[-0.01, 0, 0], [-0.02, 0.05, -0.1], [-0.02, 0.05, -0.22], [-0.01, 0.04, -0.34]], r0: 0.085, rMid: 0.08, stops: FUR_MANE },
    { base: [0.02, 0.66, -1.27], pts: [[0, 0, 0], [0.01, 0.04, -0.08], [0.01, 0.04, -0.18], [0, 0.02, -0.28]], r0: 0.075, rMid: 0.07, stops: FUR_MANE },
  ];
  // flank tufts
  for (const side of [-1, 1] as const) {
    spineTufts.push({
      base: [side * 0.76, 0.34, 0.46],
      pts: [[0, 0, 0], [side * 0.08, -0.1, 0.02], [side * 0.14, -0.22, -0.04], [side * 0.16, -0.34, -0.14]],
      r0: 0.11,
      rMid: 0.09,
      stops: FUR_DARK,
    });
    spineTufts.push({
      base: [side * 0.76, 0.3, -0.56],
      pts: [[0, 0, 0], [side * 0.07, -0.1, 0.0], [side * 0.12, -0.2, -0.06], [side * 0.13, -0.3, -0.16]],
      r0: 0.1,
      rMid: 0.085,
      stops: FUR_DARK,
    });
  }
  // chest ruff
  for (const [x, y, z] of [
    [0, 0.42, 0.94],
    [-0.24, 0.46, 0.86],
    [0.24, 0.46, 0.86],
  ] as Vec3[]) {
    spineTufts.push({
      base: [x, y, z],
      pts: [[0, 0, 0], [0, -0.14, 0.08], [x * 0.15, -0.28, 0.1], [x * 0.2, -0.42, 0.04]],
      r0: 0.11,
      rMid: 0.09,
      stops: FUR_CHEST,
    });
  }
  // Add tufts at their root positions (geometry is authored relative to the root).
  for (const t of spineTufts) {
    const tuft = makeTuft(t.pts, t.r0, t.rMid, t.stops);
    tuft.translate(t.base[0], t.base[1], t.base[2]);
    bodyFur.push(tuft);
  }
  body.add(mesh(mergeGeo(bodyFur), furMat, { name: 'body-fur' }));

  // Armor plates (bark/stone with moss), gold rivets & hump sigil
  const bodyPlates: THREE.BufferGeometry[] = [];
  bodyPlates.push(makeRock(0.42, 2, 61, [1.1, 0.34, 0.9], [0, 1.13, 0.36], MOSS_PLATE, [0.18, 0, 0]));
  bodyPlates.push(makeRock(0.44, 2, 62, [1.16, 0.36, 0.95], [0, 1.08, -0.02], MOSS_PLATE, [0.02, 0, 0]));
  bodyPlates.push(makeRock(0.38, 2, 63, [1.05, 0.32, 0.9], [0, 0.94, -0.42], MOSS_PLATE, [-0.16, 0, 0]));
  for (const side of [-1, 1] as const) {
    bodyPlates.push(makeRock(0.3, 1, 64 + side, [0.82, 0.56, 1.0], [side * 0.62, 0.64, 0.26], MOSS_PLATE, [0, 0, side * 0.25]));
    bodyPlates.push(makeRock(0.28, 1, 66 + side, [0.82, 0.52, 1.0], [side * 0.66, 0.56, -0.36], MOSS_PLATE, [0, 0, side * 0.3]));
  }
  body.add(mesh(mergeGeo(bodyPlates), plateMat, { name: 'body-plates' }));

  const bodyGold: THREE.BufferGeometry[] = [];
  const rivetPositions: Vec3[] = [
    [-0.21, 1.25, 0.36],
    [0.21, 1.25, 0.36],
    [0.0, 1.29, 0.2],
    [-0.23, 1.21, -0.02],
    [0.23, 1.21, -0.02],
    [-0.18, 1.07, -0.42],
    [0.18, 1.07, -0.42],
  ];
  for (const [x, y, z] of rivetPositions) {
    const s = new THREE.SphereGeometry(0.045, 6, 5);
    s.translate(x, y, z);
    bodyGold.push(s);
  }
  // gold sigil ring on the hump plate + accent gem
  const sigil = new THREE.TorusGeometry(0.115, 0.032, 6, 16);
  sigil.rotateX(Math.PI / 2 - 0.04);
  sigil.translate(0, 1.24, -0.03);
  bodyGold.push(sigil);
  body.add(mesh(mergeGeo(bodyGold), goldMat, { name: 'body-gold' }));

  const sigilGem = mesh(new THREE.SphereGeometry(0.058, 10, 8), accentGlowMat, { name: 'sigil-gem', shadow: false });
  sigilGem.position.set(0, 1.255, -0.03);
  const sigilGemHalo = mesh(new THREE.SphereGeometry(0.14, 10, 8), accentHaloMat, { name: 'sigil-gem-halo', shadow: false, renderOrder: 3 });
  sigilGemHalo.position.copy(sigilGem.position);
  body.add(sigilGem, sigilGemHalo);

  // War collar + chest medallion (team accent)
  const collar = mesh(new THREE.TorusGeometry(0.47, 0.075, 7, 20), accentMat, { name: 'collar' });
  collar.position.set(0, 0.36, 0.74);
  collar.rotation.x = 1.12;
  body.add(collar);
  const medallionParts: THREE.BufferGeometry[] = [];
  const medallion = new THREE.CylinderGeometry(0.13, 0.145, 0.06, 16);
  medallion.rotateX(Math.PI / 2);
  medallion.translate(0, 0.06, 1.2);
  medallionParts.push(medallion);
  for (const side of [-1, 1] as const) {
    const bead = new THREE.SphereGeometry(0.042, 7, 6);
    bead.translate(side * 0.085, -0.1, 1.17);
    medallionParts.push(bead);
  }
  body.add(mesh(mergeGeo(medallionParts), goldMat, { name: 'medallion' }));
  const medallionGem = mesh(new THREE.SphereGeometry(0.072, 12, 9), accentGlowMat, { name: 'medallion-gem', shadow: false });
  medallionGem.position.set(0, 0.06, 1.26);
  const medallionHalo = mesh(new THREE.SphereGeometry(0.19, 12, 8), accentHaloMat, { name: 'medallion-halo', shadow: false, renderOrder: 3 });
  medallionHalo.position.set(0, 0.06, 1.29);
  body.add(medallionGem, medallionHalo);

  /* ---------------------------------------------------------------- */
  /* Head (head-local coordinates; pivot at neck)                       */
  /* ---------------------------------------------------------------- */
  const headFur: THREE.BufferGeometry[] = [];
  headFur.push(makeBlob(0.44, 18, 12, 0.055, 41, [1.0, 0.95, 1.08], [0, 0.08, 0.38], FUR_BODY));
  headFur.push(makeBlob(0.3, 16, 10, 0.055, 45, [0.95, 0.78, 1.15], [0, -0.1, 0.98], FUR_DARK));
  headFur.push(makeBlob(0.26, 14, 8, 0.05, 47, [0.96, 0.62, 1.0], [0, -0.24, 0.84], FUR_DARK));
  for (const side of [-1, 1] as const) {
    headFur.push(makeBlob(0.2, 10, 7, 0.05, 49 + side, [0.95, 0.9, 1.05], [side * 0.25, -0.1, 0.86], FUR_BODY));
    // angry brow ridges
    headFur.push(makeRock(0.13, 0, 51 + side, [1.5, 0.46, 0.78], [side * 0.3, 0.27, 0.68], FUR_DARK, [0, 0, side * 0.36]));
  }
  // head crest tufts
  headFur.push(makeTuft([[0, 0, 0], [0, 0.16, -0.06], [0, 0.26, -0.2], [0, 0.26, -0.38]], 0.12, 0.11, FUR_MANE));
  headFur[headFur.length - 1].translate(0, 0.42, 0.5);
  headFur.push(makeTuft([[0, 0, 0], [-0.03, 0.12, -0.06], [-0.05, 0.18, -0.18], [-0.05, 0.16, -0.32]], 0.1, 0.09, FUR_MANE));
  headFur[headFur.length - 1].translate(-0.16, 0.4, 0.36);
  headFur.push(makeTuft([[0, 0, 0], [0.03, 0.12, -0.06], [0.05, 0.18, -0.18], [0.05, 0.16, -0.32]], 0.1, 0.09, FUR_MANE));
  headFur[headFur.length - 1].translate(0.16, 0.4, 0.36);
  // chin beard tufts
  headFur.push(makeTuft([[0, 0, 0], [0, -0.12, 0.04], [0, -0.24, 0.04], [0, -0.36, -0.02]], 0.09, 0.08, FUR_CHEST));
  headFur[headFur.length - 1].translate(0, -0.34, 0.94);
  headFur.push(makeTuft([[0, 0, 0], [-0.02, -0.1, 0.02], [-0.02, -0.2, 0.0], [-0.02, -0.28, -0.06]], 0.075, 0.065, FUR_CHEST));
  headFur[headFur.length - 1].translate(-0.15, -0.32, 0.88);
  headFur.push(makeTuft([[0, 0, 0], [0.02, -0.1, 0.02], [0.02, -0.2, 0.0], [0.02, -0.28, -0.06]], 0.075, 0.065, FUR_CHEST));
  headFur[headFur.length - 1].translate(0.15, -0.32, 0.88);
  head.add(mesh(mergeGeo(headFur), furMat, { name: 'head-fur' }));

  // snout nose pad + nostrils (dark hide)
  const headHide: THREE.BufferGeometry[] = [];
  const nosePad = new THREE.CylinderGeometry(0.2, 0.25, 0.13, 18);
  nosePad.rotateX(Math.PI / 2);
  nosePad.translate(0, -0.06, 1.3);
  place(nosePad, [0, 0, 0], [0, 0, 0], [1.1, 0.92, 1]);
  headHide.push(paintBoundsGradientY(nosePad, HOOF_STOPS));
  for (const side of [-1, 1] as const) {
    const nostril = new THREE.SphereGeometry(0.058, 8, 6);
    place(nostril, [side * 0.085, -0.05, 1.375], [0, 0, side * 0.2], [1.1, 1.25, 0.42]);
    headHide.push(paintBoundsGradientY(nostril, [[0, '#0e0907'], [1, '#2a1b14']]));
  }
  head.add(mesh(mergeGeo(headHide), hideMat, { name: 'head-hide' }));

  // Rhino horns + ivory tusks
  const hornGeos: THREE.BufferGeometry[] = [];
  hornGeos.push(
    paintBoundsGradientY(
      tubeGeo(
        [
          [0, 0.26, 0.96],
          [0, 0.52, 1.04],
          [0, 0.78, 0.96],
          [0, 1.0, 0.8],
        ],
        radiusProfile(0.2, 0.15, 0.012, 0.3),
        { segments: 14, radial: 9, flatten: [0.82, 1.0] },
      ),
      HORN_STOPS,
    ),
  );
  hornGeos.push(
    paintBoundsGradientY(
      tubeGeo(
        [
          [0, 0.3, 0.64],
          [0, 0.48, 0.62],
          [0, 0.66, 0.52],
        ],
        radiusProfile(0.1, 0.075, 0.01, 0.35),
        { segments: 10, radial: 7 },
      ),
      HORN_STOPS,
    ),
  );
  hornGeos.push(
    paintBoundsGradientY(
      tubeGeo(
        [
          [0, 0.02, 1.2],
          [0, 0.16, 1.28],
          [0, 0.3, 1.3],
        ],
        radiusProfile(0.07, 0.055, 0.008, 0.35),
        { segments: 8, radial: 6 },
      ),
      HORN_STOPS,
    ),
  );
  head.add(mesh(mergeGeo(hornGeos), tuskMat, { name: 'head-horns' }));

  const tuskGeos: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const s = side;
    tuskGeos.push(
      makeTusk(
        [
          [s * 0.29, -0.22, 0.98],
          [s * 0.46, -0.16, 1.16],
          [s * 0.62, 0.08, 1.22],
          [s * 0.72, 0.42, 1.16],
          [s * 0.7, 0.72, 1.0],
        ],
        0.115,
        0.09,
        TUSK_STOPS,
      ),
    );
    tuskGeos.push(
      makeTusk(
        [
          [s * 0.19, -0.2, 1.04],
          [s * 0.27, 0.0, 1.22],
          [s * 0.3, 0.24, 1.3],
        ],
        0.056,
        0.042,
        TUSK_STOPS,
      ),
    );
  }
  head.add(mesh(mergeGeo(tuskGeos), tuskMat, { name: 'head-tusks' }));

  // Eyes + halos
  const eyeGeos: THREE.BufferGeometry[] = [];
  const eyeHaloGeos: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const eye = new THREE.SphereGeometry(0.072, 10, 8);
    place(eye, [side * 0.3, 0.16, 0.735], [0, side * 0.22, side * 0.28], [1.15, 0.68, 0.5]);
    eyeGeos.push(eye);
    const halo = new THREE.SphereGeometry(0.128, 8, 6);
    place(halo, [side * 0.305, 0.165, 0.75], [0, side * 0.22, side * 0.28], [1.15, 0.72, 0.5]);
    eyeHaloGeos.push(halo);
  }
  head.add(
    mesh(mergeGeo(eyeGeos), eyeMat, { name: 'eyes', shadow: false }),
    mesh(mergeGeo(eyeHaloGeos), eyeHaloMat, { name: 'eye-halos', shadow: false, renderOrder: 3 }),
  );

  // forehead gold circlet + spirit gem
  const circletGeos: THREE.BufferGeometry[] = [];
  const circlet = new THREE.TorusGeometry(0.2, 0.034, 6, 16);
  circlet.rotateX(1.05);
  circlet.translate(0, 0.38, 0.56);
  circletGeos.push(circlet);
  for (const side of [-1, 1] as const) {
    const stud = new THREE.SphereGeometry(0.045, 6, 5);
    stud.translate(side * 0.19, 0.42, 0.62);
    circletGeos.push(stud);
  }
  head.add(mesh(mergeGeo(circletGeos), goldMat, { name: 'head-gold' }));
  const browGem = mesh(new THREE.SphereGeometry(0.062, 10, 8), accentGlowMat, { name: 'brow-gem', shadow: false });
  browGem.position.set(0, 0.47, 0.62);
  const browGemHalo = mesh(new THREE.SphereGeometry(0.16, 10, 8), accentHaloMat, { name: 'brow-gem-halo', shadow: false, renderOrder: 3 });
  browGemHalo.position.set(0, 0.47, 0.65);
  head.add(browGem, browGemHalo);

  // Ears (pivot at base, authored relative)
  for (const side of [-1, 1] as const) {
    const s = side;
    const earGeo = paintBoundsGradientY(
      tubeGeo(
        [
          [0, 0, 0],
          [s * 0.13, 0.15, -0.06],
          [s * 0.26, 0.34, -0.2],
          [s * 0.32, 0.48, -0.34],
        ],
        radiusProfile(0.09, 0.15, 0.012, 0.46),
        { segments: 7, radial: 6, flatten: [1.0, 0.42] },
      ),
      FUR_DARK,
    );
    const ear = side < 0 ? earL : earR;
    ear.add(mesh(earGeo, furMat, { name: `ear-${side}` }));
  }

  /* ---------------------------------------------------------------- */
  /* Tail (tail-local, pivot at rump)                                  */
  /* ---------------------------------------------------------------- */
  const tailFur: THREE.BufferGeometry[] = [];
  tailFur.push(
    paintBoundsGradientY(
      tubeGeo(
        [
          [0, 0, 0.06],
          [0, 0.12, -0.24],
          [0, 0.3, -0.46],
          [0, 0.46, -0.58],
        ],
        radiusProfile(0.12, 0.09, 0.05, 0.4),
        { segments: 10, radial: 7 },
      ),
      FUR_DARK,
    ),
  );
  const tuftBase: Vec3 = [0, 0.46, -0.58];
  const tailTufts: Vec3[][] = [
    [[0, 0, 0], [0.02, 0.14, -0.12], [0.02, 0.24, -0.28], [0.0, 0.26, -0.46]],
    [[0.06, 0.02, 0], [0.16, 0.1, -0.1], [0.24, 0.14, -0.24], [0.26, 0.12, -0.4]],
    [[-0.06, 0.02, 0], [-0.16, 0.1, -0.1], [-0.24, 0.14, -0.24], [-0.26, 0.12, -0.4]],
  ];
  for (const pts of tailTufts) {
    const g = makeTuft(pts, 0.085, 0.075, FUR_MANE);
    g.translate(tuftBase[0], tuftBase[1], tuftBase[2]);
    tailFur.push(g);
  }
  tail.add(mesh(mergeGeo(tailFur), furMat, { name: 'tail-fur' }));

  /* ---------------------------------------------------------------- */
  /* Legs (leg-local; pivot at shoulder / hip)                         */
  /* ---------------------------------------------------------------- */
  interface LegBuild {
    grp: THREE.Group;
    side: -1 | 1;
    hind: boolean;
  }
  const legs: LegBuild[] = [
    { grp: legFL, side: -1, hind: false },
    { grp: legFR, side: 1, hind: false },
    { grp: legHL, side: -1, hind: true },
    { grp: legHR, side: 1, hind: true },
  ];
  for (const leg of legs) {
    const { grp, side, hind } = leg;
    const fur: THREE.BufferGeometry[] = [];
    const hooves: THREE.BufferGeometry[] = [];
    if (hind) {
      fur.push(makeBlob(0.34, 12, 9, 0.06, 71 + side, [1.0, 1.12, 1.12], [0, -0.24, 0.08], FUR_BODY));
      fur.push(makeBlob(0.2, 10, 8, 0.05, 73 + side, [0.95, 1.35, 1.0], [0, -0.68, -0.04], FUR_DARK));
      // two-toed hoof
      for (const toe of [-1, 1] as const) {
        const h = rockGeo(0.13, 1, 75 + side + toe, [0.86, 0.62, 1.28]);
        place(h, [toe * 0.085, -1.1, 0.04]);
        hooves.push(paintBoundsGradientY(h, HOOF_STOPS));
      }
    } else {
      fur.push(makeBlob(0.3, 12, 9, 0.055, 71 + side, [0.95, 1.1, 1.05], [0, -0.22, 0.02], FUR_BODY));
      fur.push(makeBlob(0.19, 10, 8, 0.05, 73 + side, [0.92, 1.35, 1.0], [0, -0.62, 0.08], FUR_DARK));
      // shaggy fetlock tuft
      fur.push(makeTuft([[0, 0, 0], [side * 0.06, -0.1, 0.04], [side * 0.1, -0.2, 0.02], [side * 0.1, -0.28, -0.04]], 0.085, 0.07, FUR_MANE));
      fur[fur.length - 1].translate(side * 0.08, -0.66, 0.16);
      for (const toe of [-1, 1] as const) {
        const h = rockGeo(0.125, 1, 75 + side + toe, [0.84, 0.62, 1.28]);
        place(h, [toe * 0.08, -1.02, 0.16]);
        hooves.push(paintBoundsGradientY(h, HOOF_STOPS));
      }
    }
    grp.add(
      mesh(mergeGeo(fur), furMat, { name: `leg-fur-${hind ? 'h' : 'f'}${side}` }),
      mesh(mergeGeo(hooves), hideMat, { name: `leg-hoof-${hind ? 'h' : 'f'}${side}` }),
    );
  }

  /* ---------------------------------------------------------------- */
  /* Aura, runes, team accent                                          */
  /* ---------------------------------------------------------------- */
  const fillGeo = ringGeo(0.92, 1.92, 48, 2);
  paintRadial(fillGeo, 0.92, 1.92, [
    [0, '#000000'],
    [0.24, '#3a2c10'],
    [0.5, '#c08a2a'],
    [0.8, '#3a2a0e'],
    [1, '#000000'],
  ]);
  const innerGeo = ringGeo(0.94, 1.06, 44, 1);
  paintRadial(innerGeo, 0.94, 1.06, [
    [0, '#000000'],
    [0.5, '#ffe09a'],
    [1, '#c28a2a'],
  ]);
  const poolGeo = ringGeo(0.02, 1.32, 40, 2);
  paintRadial(poolGeo, 0.02, 1.32, [
    [0, '#3a2e12'],
    [0.6, '#1d1608'],
    [1, '#000000'],
  ]);
  const auraFill = mesh(mergeGeo([fillGeo, innerGeo]), auraFillMat, { name: 'aura-fill', shadow: false, renderOrder: 1 });
  const auraPool = mesh(poolGeo, poolMat, { name: 'aura-pool', shadow: false, renderOrder: 0 });
  const glyphGeo = mergeGeo([
    runeRingGeo({ count: 8, radius: 1.34, size: 0.26, y: 0.032, seed: 9, barWidth: 0.062 }),
    dashesGeo({ count: 18, radius: 1.56, length: 0.1, width: 0.034, y: 0.03, longEvery: 4, longScale: 1.75 }),
    dashesGeo({ count: 10, radius: 1.12, length: 0.08, width: 0.03, y: 0.03 }),
  ]);
  auraSpin.add(mesh(glyphGeo, auraGlyphMat, { name: 'aura-glyphs', shadow: false, renderOrder: 1 }));
  const accentRing = ringGeo(1.66, 1.705, 48, 1);
  const accentDashes = dashesGeo({ count: 12, radius: 1.76, length: 0.1, width: 0.036, y: 0.028, longEvery: 4, longScale: 1.8 });
  const accentRunes = runeRingGeo({ count: 6, radius: 1.9, size: 0.2, y: 0.028, seed: 25, barWidth: 0.06 });
  auraGroup.add(
    auraPool,
    auraFill,
    auraSpin,
    mesh(mergeGeo([accentRing, accentDashes]), accentAddMat, { name: 'team-accent', shadow: false, renderOrder: 1 }),
    mesh(accentRunes, accentGlowMat, { name: 'team-accent-runes', shadow: false, renderOrder: 1 }),
  );

  /* ---------------------------------------------------------------- */
  /* Fireflies + drifting leaves                                       */
  /* ---------------------------------------------------------------- */
  const rng = createRng(0xb0a2);
  const flyCount = 9;
  const fireflies = new Swarm(moteGeo(0.052), fireflyMat, flyCount, 'fireflies');
  orbit.add(fireflies.mesh);
  const flySeeds = Array.from({ length: flyCount }, () => ({
    angle: rng() * TAU,
    radius: 1.0 + rng() * 0.95,
    y0: 0.7 + rng() * 1.4,
    yAmp: 0.15 + rng() * 0.25,
    speed: 0.35 + rng() * 0.45,
    swirl: 0.22 + rng() * 0.3,
    size: 0.5 + rng() * 0.55,
    phase: rng() * TAU,
  }));

  const leafGeo = new THREE.ConeGeometry(0.07, 0.22, 4, 1);
  leafGeo.rotateX(Math.PI);
  const leafCount = 6;
  const leaves = new Swarm(leafGeo, leafMat, leafCount, 'leaves');
  orbit.add(leaves.mesh);
  const leafSeeds = Array.from({ length: leafCount }, () => ({
    angle: rng() * TAU,
    radius: 1.1 + rng() * 0.75,
    speed: 0.07 + rng() * 0.06,
    swirl: 0.5 + rng() * 0.5,
    phase: rng(),
    size: 0.8 + rng() * 0.5,
  }));

  function setAccent(t: Faction): void {
    const c = ACCENT[t] ?? ACCENT.neutral;
    accentMat.color.set(c);
    accentMat.emissive.set(c);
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
    const breathe = Math.sin(t * 1.5);
    const breatheH = Math.sin(t * 1.5 + 0.5);
    let rootY = 0;
    let rootPitch = 0;
    let rootRoll = 0;
    let rootYaw = 0;
    let rootZ = 0;
    let bodyY = BODY_Y + breathe * 0.028;
    let bodyPitch = breathe * 0.012;
    const bodyRoll = Math.sin(t * 0.65) * 0.02;
    let bodyScale = 1 + breathe * 0.014;
    let headX = 0.05 + Math.sin(t * 1.5 + 0.8) * 0.055;
    let headY = Math.sin(t * 0.62 + 0.3) * 0.13;
    let headZ = Math.sin(t * 0.86) * 0.03;
    let headDY = breatheH * 0.025;
    let headDZ = 0;
    let tailX = -0.18 + Math.sin(t * 2.3) * 0.2;
    let tailY = Math.sin(t * 3.0) * 0.5;
    const tailZ = Math.sin(t * 2.0 + 0.4) * 0.12;
    let earZ = 0.1 + Math.sin(t * 3.3) * 0.11;
    let legFLx = Math.sin(t * 1.5 + 0.2) * 0.022;
    let legFRx = Math.sin(t * 1.5 + 0.5) * 0.022;
    let legHLx = Math.sin(t * 1.5 + 0.9) * 0.02;
    let legHRx = Math.sin(t * 1.5 + 1.2) * 0.02;
    let legFLz = -0.04;
    let legFRz = 0.04;
    let legHLz = -0.03;
    let legHRz = 0.03;
    let eyeBoost = 1 + 0.12 * Math.sin(t * 2.8 + 0.4);
    let auraVis = 1;
    let orbitSpeed = 1;
    let flyVis = 1;

    /* ---- actions ---- */
    if (act === 'attack') {
      const wind = smoothstep(0, 0.3, p) * (1 - smoothstep(0.3, 0.46, p));
      const thrust = smoothstep(0.3, 0.48, p) * (1 - smoothstep(0.6, 1, p));
      const shake = Math.sin(p * 54) * 0.035 * bell(p, 0.48, 0.82);
      rootPitch += -0.27 * wind + 0.14 * thrust;
      rootY += 0.17 * wind - 0.06 * thrust;
      rootZ += -0.14 * wind + 0.52 * thrust;
      rootRoll += shake;
      bodyPitch += 0.02 * wind + 0.08 * thrust;
      headX += -0.38 * wind + 0.46 * thrust;
      headY += Math.sin(p * 26) * 0.14 * thrust;
      headZ += Math.sin(p * 30) * 0.12 * thrust;
      headDY += 0.1 * wind - 0.06 * thrust;
      headDZ += 0.16 * thrust;
      legFLx += -0.7 * wind + 0.3 * thrust;
      legFRx += -0.55 * wind + 0.24 * thrust;
      legHLx += 0.24 * wind - 0.16 * thrust;
      legHRx += 0.24 * wind - 0.16 * thrust;
      legFLz += -0.12 * wind;
      legFRz += 0.12 * wind;
      tailX += -0.4 * wind + 0.25 * thrust;
      tailY += 0.5 * thrust;
      earZ += 0.32 * wind - 0.2 * thrust;
      eyeBoost += 1.0 * wind + 0.8 * thrust;
      orbitSpeed += 3.2 * thrust;
      auraVis *= 1 + 0.4 * thrust;
    } else if (act === 'cast') {
      const w = bell(p, 0, 1);
      rootPitch += -0.1 * w;
      rootY += 0.08 * w;
      headX += -0.3 * w;
      headZ += Math.sin(p * 14) * 0.1 * w;
      legFLx += -0.35 * w;
      legFRx += -0.2 * w;
      earZ += 0.25 * w;
      eyeBoost += 0.9 * w;
      orbitSpeed += 2.6 * w;
      auraVis *= 1 + 0.5 * w;
    } else if (act === 'hit') {
      const w = Math.sin(Math.min(1, p / 0.25) * Math.PI * 0.5) * (1 - smoothstep(0.25, 1, p));
      rootZ += -0.2 * w;
      rootPitch += -0.07 * w;
      rootRoll += Math.sin(p * 36) * 0.035 * w;
      bodyY += -0.06 * w;
      headX += -0.3 * w + Math.sin(p * 42) * 0.08 * w;
      headY += Math.sin(p * 38) * 0.2 * w;
      earZ += 0.38 * w;
      legFLz -= 0.15 * w;
      legFRz += 0.15 * w;
      legHLx -= 0.18 * w;
      legHRx -= 0.18 * w;
      eyeBoost *= 1 - 0.55 * w;
      auraVis *= 1 - 0.42 * w;
    } else if (act === 'dead') {
      const e = easeInOutCubic(p);
      rootY += -0.64 * e;
      rootPitch += 0.2 * e;
      rootRoll += 0.3 * e;
      rootZ += 0.12 * e;
      bodyY += -0.1 * e;
      bodyScale *= 1 - 0.04 * e;
      headX += 0.5 * e;
      headZ += 0.22 * e;
      headDY += -0.36 * e;
      headDZ += 0.16 * e;
      legFLx += 0.85 * e;
      legFRx += 0.65 * e;
      legHLx += -0.55 * e;
      legHRx += -0.35 * e;
      legFLz += -0.45 * e;
      legFRz += 0.45 * e;
      legHLz += -0.4 * e;
      legHRz += 0.4 * e;
      tailX += -0.7 * e;
      tailY *= 1 - 0.8 * e;
      earZ += 0.42 * e;
      eyeBoost *= Math.max(0, 1 - e * 1.3);
      auraVis *= Math.max(0, 1 - e * 1.2);
      orbitSpeed *= 1 - e;
      flyVis = Math.max(0, 1 - e * 1.5);
    } else if (act === 'spawn') {
      const e = easeOutCubic(p);
      rootY += lerp(-2.2, 0, e);
      rootPitch += lerp(0.26, 0, e);
      rootRoll += Math.sin(p * 9) * 0.06 * (1 - p);
      bodyScale *= lerp(0.86, 1, e);
      headX += -0.34 * bell(p, 0.15, 0.86);
      headY += Math.sin(p * 16) * 0.22 * (1 - p);
      legFLx += -0.5 * bell(p, 0.12, 0.7);
      legFRx += -0.32 * bell(p, 0.18, 0.8);
      earZ += 0.3 * bell(p, 0.1, 0.7);
      eyeBoost *= lerp(0, 1, smoothstep(0.15, 0.55, p)) + 0.7 * bell(p, 0.25, 0.85);
      auraVis *= smoothstep(0.1, 0.62, p) * (0.8 + 0.55 * bell(p, 0.3, 0.92));
      orbitSpeed += 3.5 * (1 - p);
      flyVis = smoothstep(0.15, 0.65, p);
      rootYaw += Math.sin(p * 12) * 0.1 * (1 - p);
    } else if (act === 'stunned') {
      rootRoll += Math.sin(t * 24) * 0.03;
      headZ += Math.sin(t * 20) * 0.12;
      earZ += 0.32;
      eyeBoost *= 0.55 + 0.2 * Math.sin(t * 15);
      auraVis *= 0.55;
    }

    /* ---- apply transforms ---- */
    root.position.set(0, rootY, rootZ);
    root.rotation.set(rootPitch, rootYaw, rootRoll);
    body.position.set(0, bodyY, 0);
    body.rotation.set(bodyPitch, 0, bodyRoll);
    body.scale.set(bodyScale, bodyScale, bodyScale);
    head.position.set(0, 1.7 + headDY, 0.92 + headDZ);
    head.rotation.set(headX, headY, headZ);
    tail.rotation.set(tailX, tailY, tailZ);
    earL.rotation.set(-0.05 + Math.sin(t * 4.1) * 0.06, 0, -(earZ + 0.1));
    earR.rotation.set(-0.05 + Math.sin(t * 4.1 + 0.7) * 0.06, 0, earZ + 0.1);
    legFL.rotation.set(legFLx, 0, legFLz);
    legFR.rotation.set(legFRx, 0, legFRz);
    legHL.rotation.set(legHLx, 0, legHLz);
    legHR.rotation.set(legHRx, 0, legHRz);

    /* ---- glow ---- */
    const eyeClamp = Math.max(0, eyeBoost);
    eyeMat.emissiveIntensity = 2.8 * eyeClamp;
    eyeHaloMat.opacity = clamp(0.32 * eyeClamp, 0, 0.85);
    accentGlowMat.emissiveIntensity = 2.0 * Math.max(0, auraVis);
    accentHaloMat.opacity = clamp(0.38 * Math.max(0, auraVis), 0, 0.9);
    const auraClamped = Math.max(0, auraVis);
    orbitAngle += dt * 0.25 * orbitSpeed;
    auraAngle += dt * 0.12;
    auraSpin.rotation.y = auraAngle;
    const auraScale = 0.62 + 0.38 * clamp(auraClamped, 0, 1.25);
    auraGroup.scale.set(auraScale, 1, auraScale);
    auraFillMat.opacity = clamp(0.42 * auraClamped, 0, 1);
    poolMat.opacity = clamp(0.26 * auraClamped, 0, 1);
    accentAddMat.opacity = clamp(0.58 * auraClamped, 0, 1);
    auraGlyphMat.emissiveIntensity = clamp(1.45 * auraClamped, 0, 3.0);

    /* ---- fireflies ---- */
    for (let i = 0; i < flySeeds.length; i++) {
      const f = flySeeds[i];
      const a = f.angle + orbitAngle * f.speed * 2.2;
      const r = f.radius + Math.sin(t * 0.9 + f.phase) * 0.12;
      const y = f.y0 + Math.sin(t * 1.7 + f.phase) * f.yAmp;
      const tw = 0.5 + 0.5 * Math.sin(t * 4.2 + f.phase * 2.1);
      const sc = Math.max(0.0001, f.size * (0.45 + 0.55 * tw) * flyVis * (0.6 + 0.4 * auraClamped));
      fireflies.set(i, Math.cos(a) * r, y, Math.sin(a) * r, sc, sc, sc, 0, a, 0);
    }
    fireflies.commit();

    /* ---- drifting leaves ---- */
    for (let i = 0; i < leafSeeds.length; i++) {
      const s = leafSeeds[i];
      const life = (((t * s.speed + s.phase) % 1) + 1) % 1;
      const a = s.angle + t * s.swirl + Math.sin(t * 0.7 + i) * 0.4;
      const r = s.radius * (0.55 + 0.6 * life);
      const y = 2.9 - life * 2.4 + Math.sin(t * 2.1 + i) * 0.12;
      const sc = Math.max(0.0001, s.size * Math.sin(Math.PI * life) * flyVis);
      leaves.set(i, Math.cos(a) * r, y, Math.sin(a) * r, sc, sc, sc, t * 1.3 + i, a, t * 0.9 + i * 0.5);
    }
    leaves.commit();
  };

  /* ---------------------------------------------------------------- */
  /* Runtime                                                           */
  /* ---------------------------------------------------------------- */
  const rig = new ModelRuntime({
    group,
    height: 2.85,
    radius: 1.5,
    pose,
    flashMaterials: [furMat, plateMat, hideMat, tuskMat, goldMat, eyeMat, accentMat, accentGlowMat, auraGlyphMat],
    onTeam: setAccent,
    durations: { attack: 0.82, hit: 0.36, dead: 1.1, spawn: 1.2, cast: 0.8 },
  });
  rig.update(0, { action: 'idle' });

  group.userData = { modelKind: 'monster', monsterType: 'boar', facing: '+Z', team };
  return rig;
}
