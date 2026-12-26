/**
 * heroes/common.ts — shared colours and reusable sculpting helpers for the ten
 * hero art files. Everything is authored in model space: feet y=0, +Y up, +Z
 * forward, hero's left = +X.
 */
import * as THREE from 'three';
import type { HeroAssembler, ColorInput, HeroSurface, Vec3 } from '../heroParts';

/** Shared paint-box used across the roster (keeps materials/finishes coherent). */
export const C = {
  // precious metals
  gold: '#d59a33',
  goldHi: '#f6d47c',
  goldLo: '#7f5319',
  roseGold: '#e8a07a',
  // steel / iron
  steel: '#aebdd2',
  steelHi: '#d8e3f1',
  steelLo: '#4f5f77',
  iron: '#3f4857',
  ironDark: '#222731',
  // bronze / leather / wood
  bronze: '#b4763c',
  bronzeHi: '#e0a35f',
  bronzeDark: '#6c4420',
  leather: '#6c4630',
  leatherDark: '#3a261b',
  wood: '#7a4f2e',
  woodDark: '#4a2c18',
  // skin & face
  skin: '#edbb94',
  skinWarm: '#dba279',
  skinTan: '#c98f65',
  skinShadow: '#a56d4d',
  lip: '#b8524c',
  blush: '#ea9f97',
  // cloth
  white: '#fbf5ea',
  ivory: '#f0e4cf',
  cream: '#f8ead2',
  ink: '#1b1c2a',
  inkSoft: '#2b2c42',
  navy: '#1c2a46',
  rose: '#ec7fa2',
  red: '#d13f3f',
  crimson: '#8e1f2a',
  jade: '#79d9ad',
  teal: '#2f8f89',
  violet: '#7b4fc9',
  // misc
  bone: '#e9ddc2',
  silver: '#d6e0ec',
  obsidian: '#20222e',
} as const;

/** Mix two hex colours (used for tiny per-hero shade variations). */
export function mixHex(a: string, b: string, t: number): string {
  const ca = new THREE.Color(a);
  const cb = new THREE.Color(b);
  return `#${ca.lerp(cb, t).getHexString()}`;
}

/* ------------------------------------------------------------------ */
/* Stylised face generator                                             */
/* ------------------------------------------------------------------ */

export interface FaceOptions {
  /** Head centre in model space. */
  head: Vec3;
  /** Approximate head radius (0.22 is the humanoid baseline). */
  radius: number;
  skin: ColorInput;
  shadow?: ColorInput;
  /** Surface used for the iris (glow = luminous eyes, cloth = painted eyes). */
  eyeSurface?: HeroSurface;
  eyeColor?: ColorInput;
  eyeWhite?: ColorInput;
  browColor?: ColorInput;
  browSurface?: HeroSurface;
  lip?: ColorInput;
  blush?: ColorInput;
  style?: 'hero' | 'sharp' | 'soft' | 'cute' | 'old';
  /** Eye glow scale multiplier (bigger = more anime / magical). */
  eyeScale?: number;
  /** Hide the mouth (e.g. when a beard/mask covers it). */
  noMouth?: boolean;
  /** Vertical gaze offset as a fraction of head radius (positive = looking up). */
  gaze?: number;
  /** Pupil colour for painted (non-glowing) eyes; undefined skips the pupil. */
  pupil?: ColorInput;
  /** Optional surface override for brows/lashes (defaults to 'hair'). */
  lashColor?: ColorInput;
}

/**
 * Adds stylised anime-inspired facial features on the +Z side of a head sphere:
 * eye whites, luminous irises + catchlights, lashes, brows, nose, lips, blush,
 * and small ears. All parts belong to the given head rig node.
 */
export function addHeroFace(b: HeroAssembler, node: string, o: FaceOptions): void {
  const s = o.radius / 0.22;
  const [hx, hy, hz] = o.head;
  const style = o.style ?? 'hero';
  const eyeSurface: HeroSurface = o.eyeSurface ?? 'glow';
  const eyeColor: ColorInput = o.eyeColor ?? '#ffe7a8';
  const eyeWhite: ColorInput = o.eyeWhite ?? '#f3ebde';
  const browColor: ColorInput = o.browColor ?? C.inkSoft;
  const browSurface: HeroSurface = o.browSurface ?? 'hair';
  const lip: ColorInput = o.lip ?? (style === 'soft' || style === 'cute' ? '#c4525b' : '#9c4d47');
  const shadow = o.shadow ?? C.skinShadow;
  const lash = o.lashColor ?? C.ink;
  const es = o.eyeScale ?? (style === 'cute' ? 1.18 : style === 'soft' ? 1.04 : 1.0);
  const gaze = (o.gaze ?? 0) * 0.03 * s;

  // Face plane sits slightly inside the head sphere so features hug its curvature.
  const faceZ = hz + o.radius * 0.925;
  const eyeX = (style === 'cute' ? 0.086 : 0.084) * s;
  const eyeY = hy + (style === 'cute' ? 0.002 : 0.02) * s;
  const eyeW = (style === 'cute' ? 0.054 : style === 'soft' ? 0.048 : style === 'old' ? 0.044 : 0.044) * s * es;
  const eyeH = (style === 'cute' ? 0.044 : style === 'soft' ? 0.035 : style === 'old' ? 0.022 : 0.028) * s * es;

  // Ears.
  for (const sign of [1, -1]) {
    b.sphere(node, 'skin', o.skin, {
      p: [hx + sign * o.radius * 0.96, hy - 0.005 * s, hz - 0.01 * s],
      s: [0.035 * s, 0.07 * s, 0.045 * s],
      ws: 10,
      hs: 8,
      grad: shadow,
    });
  }

  for (const sign of [1, -1]) {
    const ex = hx + sign * eyeX;
    // eye white
    b.sphere(node, 'cloth', eyeWhite, {
      p: [ex, eyeY, faceZ],
      s: [eyeW, eyeH, 0.019 * s],
      ws: 14,
      hs: 8,
      grad: '#cdc0ae',
    });
    // iris (luminous)
    b.sphere(node, eyeSurface, eyeColor, {
      p: [ex + sign * 0.002 * s, eyeY + gaze, faceZ + 0.02 * s],
      s: [eyeW * 0.6, eyeH * 0.98, 0.017 * s],
      ws: 12,
      hs: 8,
    });
    // dark pupil for painted eyes (gives depth and a clear gaze direction)
    if (o.pupil !== undefined && eyeSurface !== 'glow') {
      b.sphere(node, 'cloth', o.pupil, {
        p: [ex + sign * 0.002 * s, eyeY + gaze, faceZ + 0.032 * s],
        s: [eyeW * 0.3, eyeH * 0.56, 0.012 * s],
        ws: 10,
        hs: 6,
      });
    }
    // catchlight
    b.sphere(node, 'cloth', '#ffffff', {
      p: [ex + sign * 0.011 * s, eyeY + eyeH * 0.36 + gaze, faceZ + 0.034 * s],
      s: 0.012 * s * es,
      ws: 8,
      hs: 6,
    });
    // upper lash / eyeliner
    b.rod(
      node,
      browSurface,
      lash,
      [ex - sign * eyeW * 0.98, eyeY + eyeH * 0.7, faceZ + 0.022 * s],
      [ex + sign * eyeW * 1.22, eyeY + eyeH * 0.92, faceZ + 0.012 * s],
      0.0095 * s,
      0.0135 * s,
      { radial: 6, grad: lash },
    );
    if (style === 'soft' || style === 'cute') {
      // outer lash flick

      b.rod(
        node,
        browSurface,
        lash,
        [ex + sign * eyeW * 1.06, eyeY + eyeH * 0.9, faceZ + 0.014 * s],
        [ex + sign * eyeW * 1.52, eyeY + eyeH * 1.24, faceZ + 0.006 * s],
        0.0085 * s,
        0.003 * s,
        { radial: 6 },
      );
    }
    // brow
    const innerX = ex - sign * 0.048 * s;
    const outerX = ex + sign * 0.072 * s;
    let innerY = eyeY + 0.092 * s;
    let outerY = eyeY + 0.1 * s;
    if (style === 'sharp' || style === 'hero') {
      innerY = eyeY + 0.074 * s;
      outerY = eyeY + 0.108 * s;
    } else if (style === 'soft') {
      innerY = eyeY + 0.09 * s;
      outerY = eyeY + 0.098 * s;
    } else if (style === 'cute') {
      innerY = eyeY + 0.09 * s;
      outerY = eyeY + 0.102 * s;
    } else if (style === 'old') {
      innerY = eyeY + 0.088 * s;
      outerY = eyeY + 0.122 * s;
    }
    const browR = (style === 'old' ? 0.017 : style === 'soft' || style === 'cute' ? 0.0075 : 0.0115) * s;
    b.rod(
      node,
      browSurface,
      browColor,
      [innerX, innerY, faceZ + 0.027 * s],
      [outerX, outerY, faceZ + 0.008 * s],
      browR * 0.8,
      browR,
      { radial: 6, grad: browColor },
    );
    // blush
    if (o.blush !== undefined) {
      b.sphere(node, 'skin', o.blush, {
        p: [hx + sign * 0.128 * s, eyeY - 0.062 * s, faceZ - 0.014 * s],
        s: [0.048 * s, 0.026 * s, 0.014 * s],
        ws: 10,
        hs: 6,
      });
    }
  }

  // Nose: a small warm shadow ellipsoid + tip highlight.
  b.sphere(node, 'skin', shadow, {
    p: [hx, hy - 0.028 * s, faceZ + 0.012 * s],
    s: [0.014 * s, 0.028 * s, 0.024 * s],
    ws: 10,
    hs: 8,
  });
  b.sphere(node, 'skin', o.skin, {
    p: [hx, hy - 0.034 * s, faceZ + 0.034 * s],
    s: [0.015 * s, 0.016 * s, 0.018 * s],
    ws: 8,
    hs: 6,
  });

  if (!o.noMouth) {
    if (style === 'soft' || style === 'cute') {
      // fuller upper lip + a hint of lower lip
      b.sphere(node, 'skin', lip, {
        p: [hx, hy - 0.104 * s, faceZ + 0.014 * s],
        s: [(style === 'cute' ? 0.032 : 0.042) * s, 0.017 * s, 0.02 * s],
        ws: 12,
        hs: 6,
      });
      b.sphere(node, 'skin', mixHex(String(lip), '#ffd4c4', 0.35), {
        p: [hx, hy - 0.122 * s, faceZ + 0.016 * s],
        s: [(style === 'cute' ? 0.024 : 0.032) * s, 0.011 * s, 0.016 * s],
        ws: 10,
        hs: 6,
      });
    } else {
      b.rod(
        node,
        'skin',
        lip,
        [hx - 0.044 * s, hy - 0.105 * s, faceZ + 0.022 * s],
        [hx + 0.044 * s, hy - 0.105 * s, faceZ + 0.022 * s],
        0.0085 * s,
        0.0085 * s,
        { radial: 6, grad: lip },
      );
      b.sphere(node, 'skin', mixHex(String(lip), '#000000', 0.2), {
        p: [hx, hy - 0.118 * s, faceZ + 0.012 * s],
        s: [0.03 * s, 0.008 * s, 0.014 * s],
        ws: 8,
        hs: 5,
      });
    }
  }
}

/** Convenience for symmetric placement loops: left (+X) then right (-X). */
export const SIDE_SIGNS: readonly (1 | -1)[] = [1, -1];
