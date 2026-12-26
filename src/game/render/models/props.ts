import * as THREE from 'three';
import { QUALITY_PRESETS, type QualityLevel } from '../../data/constants';
import {
  BASES,
  BASE_GATE_HALF_ANGLE,
  BASE_WALL_RADIUS,
  BOSS_PITS,
  CAMP_DEFS,
  LANES,
  LANE_WIDTH,
  OBSTACLES,
  TOWER_DEFS,
  getBaseWallSegments,
  getBorderTrees,
} from '../../data/map';
import { distToPolyline, nearestPointOnPolyline } from '../../sim/math';
import { mulberry32 } from '../../sim/rng';
import {
  createCanvasTexture,
  createPBRMaterial,
  disposeObject3D,
} from './materials';
import {
  BASE_PLATFORM_RADIUS,
  BOSS_THEMES,
  GlowBatch,
  LightPoolBatch,
  TAU,
  TEAM_ART,
  type PartSpec,
  type WorldLayer,
  buildGeometry,
  clamp,
  composeMatrix,
  drawRuneGlyph,
  hash2,
  lerp,
  makeAshlarTexture,
  makePart,
  makeRuneRingTexture,
  mergeParts,
  riverCoords,
  riverHalfWidth,
  riverPoint,
  smoothstep,
  terrainHeight,
  valueNoise2,
} from './terrain';

/* -------------------------------------------------------------------------------------------------
 * 王者峡谷 · 重燃 — props layer
 * Instanced trees / grass / flowers / rocks / ruins, base walls & paifang gates, banners, torches,
 * boss-pit shrines, floating shards and ambient particles. All original procedural art.
 * ----------------------------------------------------------------------------------------------- */

const INV_SQRT2 = Math.SQRT1_2;

function yawForDir(dx: number, dz: number): number {
  return Math.atan2(-dz, dx);
}

/* -------------------------------------------------------------------------------------------------
 * Small geometry helpers
 * ----------------------------------------------------------------------------------------------- */

function scaleGeometryUv(geo: THREE.BufferGeometry, su: number, sv: number): THREE.BufferGeometry {
  const uv = geo.attributes.uv as THREE.BufferAttribute | undefined;
  if (uv) {
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    uv.needsUpdate = true;
  }
  return geo;
}

function makeClothGeometry(w: number, h: number, segX: number, segY: number, wave: number, seed: number, anchorLeft = false): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let iy = 0; iy <= segY; iy++) {
    for (let ix = 0; ix <= segX; ix++) {
      const tx = ix / segX;
      const ty = iy / segY;
      const x = anchorLeft ? tx * w : (tx - 0.5) * w;
      const y = -ty * h;
      const z = Math.sin(ty * 4.8 + tx * 2.3 + seed) * wave * (0.25 + ty * 0.75) + Math.sin(tx * 6.0 + seed * 1.7) * wave * 0.3 * ty;
      pos.push(x, y, z);
      uv.push(tx, 1 - ty);
    }
  }
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * (segX + 1) + ix;
      const b = a + 1;
      const c = a + segX + 1;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  return buildGeometry(pos, idx, uv, null, null);
}

function mergeGeoLists(list: { geo: THREE.BufferGeometry; matrix: THREE.Matrix4 }[]): THREE.BufferGeometry {
  return mergeParts(list.map((it) => ({ geometry: it.geo, matrix: it.matrix })));
}

/* -------------------------------------------------------------------------------------------------
 * Banner / flag / plaque / emblem canvas art
 * ----------------------------------------------------------------------------------------------- */

type EmblemKind = 'blue' | 'red' | 'overlord' | 'tyrant';

interface EmblemPalette {
  main: string;
  light: string;
  dark: string;
  line: string;
}

const EMBLEM_PALETTES: Record<EmblemKind, EmblemPalette> = {
  blue: { main: '#3b8cff', light: '#bff4ff', dark: '#0e2f66', line: '#ffe2a0' },
  red: { main: '#ff5d4a', light: '#ffd08a', dark: '#5e1612', line: '#ffe9b8' },
  overlord: { main: '#8a63ff', light: '#9ff1ff', dark: '#241a58', line: '#e2d6ff' },
  tyrant: { main: '#ff5a34', light: '#ffd26b', dark: '#4d130e', line: '#ffe6b5' },
};

function drawEmblem(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, kind: EmblemKind): void {
  const pal = EMBLEM_PALETTES[kind];
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (kind === 'blue') {
    // 苍蓝之翼： crescent + sweeping wing feathers + star core
    ctx.fillStyle = pal.dark;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = r * 0.07;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.9, 0, TAU);
    ctx.stroke();
    // crescent
    ctx.fillStyle = pal.light;
    ctx.beginPath();
    ctx.arc(-r * 0.05, 0, r * 0.62, Math.PI * 0.32, Math.PI * 1.68, false);
    ctx.arc(r * 0.26, 0, r * 0.5, Math.PI * 1.5, Math.PI * 0.5, true);
    ctx.closePath();
    ctx.fill();
    // wings
    ctx.fillStyle = pal.main;
    for (const s of [-1, 1]) {
      ctx.save();
      ctx.scale(s, 1);
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.moveTo(r * 0.22, -r * 0.15 + k * r * 0.2);
        ctx.quadraticCurveTo(r * 0.72, -r * (0.62 - k * 0.06), r * (0.9 - k * 0.08), -r * (0.72 - k * 0.3));
        ctx.quadraticCurveTo(r * 0.62, -r * (0.38 - k * 0.12), r * 0.32, r * 0.08 + k * r * 0.16);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    // star core
    ctx.fillStyle = pal.line;
    starPath(ctx, 0, 0, r * 0.22, r * 0.09, 4, Math.PI / 4);
    ctx.fill();
  } else if (kind === 'red') {
    // 赤炎凤羽： sun disc + curling flame petals + phoenix crest
    ctx.fillStyle = pal.dark;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = r * 0.07;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.9, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = pal.main;
    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.rotate((i / 8) * TAU);
      ctx.beginPath();
      ctx.moveTo(-r * 0.17, -r * 0.18);
      ctx.quadraticCurveTo(-r * 0.42, -r * 0.68, -r * 0.08, -r * 0.86);
      ctx.quadraticCurveTo(r * 0.02, -r * 0.55, r * 0.2, -r * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = pal.light;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.38, 0, TAU);
    ctx.fill();
    ctx.fillStyle = pal.main;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.2, 0, TAU);
    ctx.fill();
    // crest / beak
    ctx.fillStyle = pal.line;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.64);
    ctx.lineTo(r * 0.15, -r * 0.32);
    ctx.lineTo(0, -r * 0.2);
    ctx.lineTo(-r * 0.15, -r * 0.32);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'overlord') {
    // 主宰之瞳： horned serpent eye with coiled crown
    ctx.fillStyle = pal.dark;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = r * 0.065;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.9, 0, TAU);
    ctx.stroke();
    // horns
    ctx.strokeStyle = pal.main;
    ctx.lineWidth = r * 0.14;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * r * 0.36, -r * 0.34);
      ctx.quadraticCurveTo(s * r * 0.86, -r * 0.42, s * r * 0.7, -r * 0.92);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(s * r * 0.5, -r * 0.12);
      ctx.quadraticCurveTo(s * r * 0.92, -r * 0.02, s * r * 0.98, -r * 0.4);
      ctx.stroke();
    }
    // dragon eye
    ctx.fillStyle = pal.light;
    ctx.beginPath();
    ctx.moveTo(-r * 0.66, r * 0.08);
    ctx.quadraticCurveTo(0, -r * 0.46, r * 0.66, r * 0.08);
    ctx.quadraticCurveTo(0, r * 0.5, -r * 0.66, r * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = pal.main;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.06, r * 0.17, r * 0.3, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = pal.dark;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.06, r * 0.07, r * 0.25, 0, 0, TAU);
    ctx.fill();
    // scales
    ctx.strokeStyle = pal.main;
    ctx.lineWidth = r * 0.06;
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath();
      ctx.arc(k * r * 0.2, r * 0.66, r * 0.1, 0.2, Math.PI - 0.2);
      ctx.stroke();
    }
    // forehead gem
    ctx.fillStyle = pal.line;
    starPath(ctx, 0, -r * 0.6, r * 0.12, r * 0.05, 4, 0);
    ctx.fill();
  } else {
    // 暴君之角： horned crown / demon mask
    ctx.fillStyle = pal.dark;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = r * 0.065;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.9, 0, TAU);
    ctx.stroke();
    // horns
    ctx.fillStyle = pal.main;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * r * 0.26, -r * 0.2);
      ctx.quadraticCurveTo(s * r * 0.52, -r * 0.72, s * r * 0.9, -r * 0.82);
      ctx.quadraticCurveTo(s * r * 0.72, -r * 0.36, s * r * 0.56, r * 0.02);
      ctx.closePath();
      ctx.fill();
    }
    // mask
    ctx.fillStyle = pal.light;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.44);
    ctx.lineTo(r * 0.52, -r * 0.1);
    ctx.lineTo(r * 0.34, r * 0.46);
    ctx.lineTo(0, r * 0.68);
    ctx.lineTo(-r * 0.34, r * 0.46);
    ctx.lineTo(-r * 0.52, -r * 0.1);
    ctx.closePath();
    ctx.fill();
    // eyes & fangs
    ctx.fillStyle = pal.dark;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * r * 0.12, r * 0.02);
      ctx.lineTo(s * r * 0.38, -r * 0.08);
      ctx.lineTo(s * r * 0.3, r * 0.14);
      ctx.closePath();
      ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(0, r * 0.3);
    ctx.lineTo(r * 0.12, r * 0.56);
    ctx.lineTo(0, r * 0.44);
    ctx.lineTo(-r * 0.12, r * 0.56);
    ctx.closePath();
    ctx.fill();
    // crown gem
    ctx.fillStyle = pal.main;
    ctx.beginPath();
    ctx.arc(0, -r * 0.24, r * 0.11, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function starPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, outer: number, inner: number, points: number, rot: number): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rr = i % 2 === 0 ? outer : inner;
    const a = (i / (points * 2)) * TAU + rot;
    const x = cx + Math.cos(a) * rr;
    const y = cy + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

interface BannerPalette {
  top: string;
  bottom: string;
  trim: string;
  accent: string;
  emblem: EmblemKind;
}

function makeBannerTexture(palette: BannerPalette): THREE.CanvasTexture {
  // 256 x 256 vertical hanging banner with pointed bottom & transparent corners
  return createCanvasTexture(
    (ctx, size) => {
      ctx.clearRect(0, 0, size, size);
      const path = new Path2D();
      path.moveTo(24, 8);
      path.lineTo(232, 8);
      path.lineTo(232, 190);
      path.lineTo(128, 250);
      path.lineTo(24, 190);
      path.closePath();
      ctx.save();
      ctx.clip(path);
      const g = ctx.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, palette.top);
      g.addColorStop(0.55, palette.bottom);
      g.addColorStop(1, palette.top);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 256);
      // diagonal silk sheen
      const sheen = ctx.createLinearGradient(0, 0, 256, 256);
      sheen.addColorStop(0, 'rgba(255,255,255,0.16)');
      sheen.addColorStop(0.35, 'rgba(255,255,255,0.02)');
      sheen.addColorStop(0.6, 'rgba(0,0,0,0.12)');
      sheen.addColorStop(1, 'rgba(255,255,255,0.08)');
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 0, 256, 256);
      // side bands
      ctx.fillStyle = palette.accent;
      ctx.globalAlpha = 0.5;
      ctx.fillRect(36, 0, 12, 256);
      ctx.fillRect(208, 0, 12, 256);
      ctx.globalAlpha = 1;
      // gold inner border
      ctx.strokeStyle = palette.trim;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(34, 54);
      ctx.lineTo(34, 184);
      ctx.lineTo(128, 234);
      ctx.lineTo(222, 184);
      ctx.lineTo(222, 54);
      ctx.stroke();
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(44, 62);
      ctx.lineTo(44, 178);
      ctx.lineTo(128, 222);
      ctx.lineTo(212, 178);
      ctx.lineTo(212, 62);
      ctx.stroke();
      // top sleeve
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(24, 8, 208, 30);
      ctx.fillStyle = palette.trim;
      ctx.fillRect(24, 38, 208, 6);
      ctx.fillRect(24, 8, 208, 4);
      // emblem
      drawEmblem(ctx, 128, 114, 58, palette.emblem);
      // rune column
      drawRuneGlyph(ctx, 78, 176, 9, 801, palette.trim, 2.6, -0.08);
      drawRuneGlyph(ctx, 178, 176, 9, 802, palette.trim, 2.6, 0.08);
      drawRuneGlyph(ctx, 128, 196, 10, 803, palette.trim, 3, 0);
      // bottom fringe
      ctx.fillStyle = palette.trim;
      ctx.fillRect(24, 182, 208, 4);
      // little sparkles
      ctx.fillStyle = 'rgba(255,240,200,0.8)';
      for (const [sx, sy] of [
        [66, 66],
        [190, 68],
        [128, 56],
        [92, 152],
        [164, 150],
      ] as const) {
        starPath(ctx, sx, sy, 4.5, 1.8, 4, 0);
        ctx.fill();
      }
      ctx.restore();
      // outline
      ctx.strokeStyle = palette.trim;
      ctx.lineWidth = 5;
      ctx.stroke(path);
    },
    256,
    { srgb: true },
  );
}

function makeFlagTexture(team: 'blue' | 'red'): THREE.CanvasTexture {
  const art = TEAM_ART[team];
  const p: BannerPalette = team === 'blue'
    ? { top: art.enamel, bottom: art.enamelDark, trim: art.gold, accent: art.secondaryHex ? '#8fe8ff' : '#8fe8ff', emblem: 'blue' }
    : { top: art.enamel, bottom: art.enamelDark, trim: art.gold, accent: '#ffb36b', emblem: 'red' };
  return createCanvasTexture(
    (ctx, size) => {
      ctx.clearRect(0, 0, size, size);
      const path = new Path2D();
      path.moveTo(18, 34);
      path.lineTo(238, 34);
      path.lineTo(196, 128);
      path.lineTo(238, 222);
      path.lineTo(18, 222);
      path.closePath();
      ctx.save();
      ctx.clip(path);
      const g = ctx.createLinearGradient(0, 34, 0, 222);
      g.addColorStop(0, p.top);
      g.addColorStop(0.55, p.bottom);
      g.addColorStop(1, p.top);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
      const sheen = ctx.createLinearGradient(0, 0, size, size);
      sheen.addColorStop(0, 'rgba(255,255,255,0.2)');
      sheen.addColorStop(0.45, 'rgba(255,255,255,0.02)');
      sheen.addColorStop(0.7, 'rgba(0,0,0,0.14)');
      sheen.addColorStop(1, 'rgba(255,255,255,0.06)');
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = p.trim;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(24, 44);
      ctx.lineTo(216, 44);
      ctx.lineTo(182, 128);
      ctx.lineTo(216, 212);
      ctx.lineTo(24, 212);
      ctx.closePath();
      ctx.stroke();
      // sleeve
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(18, 34, 24, 188);
      ctx.fillStyle = p.trim;
      ctx.fillRect(40, 34, 6, 188);
      drawEmblem(ctx, 112, 128, 50, p.emblem);
      ctx.restore();
      ctx.strokeStyle = p.trim;
      ctx.lineWidth = 4;
      ctx.stroke(path);
    },
    256,
  );
}

function makePlaqueTexture(team: 'blue' | 'red'): THREE.CanvasTexture {
  const art = TEAM_ART[team];
  return createCanvasTexture(
    (ctx, size) => {
      const w = size;
      const h = size * 0.375;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = art.enamelDark;
      ctx.fillRect(0, 0, w, h);
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, art.enamel);
      g.addColorStop(1, art.enamelDark);
      ctx.fillStyle = g;
      ctx.fillRect(7, 7, w - 14, h - 14);
      ctx.strokeStyle = art.gold;
      ctx.lineWidth = 6;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.strokeStyle = 'rgba(255,240,205,0.65)';
      ctx.lineWidth = 2;
      ctx.strokeRect(18, 18, w - 36, h - 36);
      // corner rivets
      ctx.fillStyle = art.gold;
      for (const [x, y] of [
        [14, 14],
        [w - 14, 14],
        [14, h - 14],
        [w - 14, h - 14],
      ] as const) {
        ctx.beginPath();
        ctx.arc(x, y, 4.5, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = '#ffe8b5';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 46px "KaiTi","STKaiti","Kaiti SC","SimSun","Songti SC",serif';
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 2;
      ctx.fillText(team === 'blue' ? '苍蓝圣域' : '赤炎王庭', w / 2, h / 2 + 2);
      ctx.shadowColor = 'transparent';
    },
    512,
    { srgb: true },
  );
}

function makeEmblemDiscTexture(team: 'blue' | 'red'): THREE.CanvasTexture {
  const art = TEAM_ART[team];
  return createCanvasTexture(
    (ctx, size) => {
      ctx.clearRect(0, 0, size, size);
      const c = size / 2;
      const g = ctx.createRadialGradient(c, c, size * 0.05, c, c, size * 0.48);
      g.addColorStop(0, team === 'blue' ? '#1c3f86' : '#7a211b');
      g.addColorStop(0.75, team === 'blue' ? '#12264f' : '#4a1410');
      g.addColorStop(1, '#0a0d16');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(c, c, size * 0.47, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = art.gold;
      ctx.lineWidth = size * 0.035;
      ctx.beginPath();
      ctx.arc(c, c, size * 0.45, 0, TAU);
      ctx.stroke();
      ctx.lineWidth = size * 0.012;
      ctx.beginPath();
      ctx.arc(c, c, size * 0.4, 0, TAU);
      ctx.setLineDash([size * 0.03, size * 0.022]);
      ctx.stroke();
      ctx.setLineDash([]);
      drawEmblem(ctx, c, c, size * 0.32, team);
    },
    256,
    { srgb: true },
  );
}

function makePetalTexture(): THREE.CanvasTexture {
  return createCanvasTexture(
    (ctx, s) => {
      ctx.clearRect(0, 0, s, s);
      const g = ctx.createRadialGradient(s * 0.5, s * 0.55, 2, s * 0.5, s * 0.5, s * 0.46);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.55, '#ececec');
      g.addColorStop(1, '#b4b4b4');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(s * 0.5, s * 0.05);
      ctx.bezierCurveTo(s * 0.98, s * 0.26, s * 0.94, s * 0.78, s * 0.5, s * 0.97);
      ctx.bezierCurveTo(s * 0.06, s * 0.78, s * 0.02, s * 0.26, s * 0.5, s * 0.05);
      ctx.fill();
      ctx.strokeStyle = 'rgba(110,110,110,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(s * 0.5, s * 0.14);
      ctx.lineTo(s * 0.5, s * 0.88);
      ctx.stroke();
    },
    64,
    { srgb: true },
  );
}

function makeWallTopTexture(team: 'blue' | 'red'): THREE.CanvasTexture {
  const art = TEAM_ART[team];
  return createCanvasTexture(
    (ctx, size) => {
      ctx.fillStyle = art.enamelDark;
      ctx.fillRect(0, 0, size, size);
      const rows = 4;
      const cols = 4;
      const rh = size / rows;
      const cw = size / cols;
      for (let r = 0; r < rows; r++) {
        for (let c = -1; c <= cols; c++) {
          const cx = c * cw + (r % 2 === 0 ? 0 : cw * 0.5) + cw * 0.5;
          const yBase = (r + 1) * rh;
          const g = ctx.createLinearGradient(0, yBase - rh, 0, yBase);
          g.addColorStop(0, art.enamel);
          g.addColorStop(1, team === 'blue' ? '#16306b' : '#5a1714');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(cx - cw * 0.56, yBase - rh * 0.05);
          ctx.arc(cx, yBase - rh * 0.05, cw * 0.56, Math.PI, 0);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,232,180,0.75)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(cx, yBase - rh * 0.05, cw * 0.56, Math.PI, 0);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(255,255,255,0.18)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(cx, yBase - rh * 0.05, cw * 0.4, Math.PI * 1.12, Math.PI * 1.7);
          ctx.stroke();
        }
      }
      // gold seam between rows
      ctx.strokeStyle = 'rgba(246,208,138,0.55)';
      ctx.lineWidth = 4;
      for (let r = 0; r <= rows; r++) {
        ctx.beginPath();
        ctx.moveTo(0, r * rh);
        ctx.lineTo(size, r * rh);
        ctx.stroke();
      }
    },
    256,
    { repeat: [1, 1] },
  );
}

function makeRuinGlyphTexture(): THREE.CanvasTexture {
  return createCanvasTexture(
    (ctx, size) => {
      ctx.clearRect(0, 0, size, size);
      ctx.strokeStyle = '#ffffff';
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 8;
      ctx.lineCap = 'round';
      drawRuneGlyph(ctx, size * 0.5, size * 0.28, size * 0.17, 417, '#ffffff', 5, 0);
      drawRuneGlyph(ctx, size * 0.5, size * 0.66, size * 0.15, 418, '#ffffff', 5, 0);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(size * 0.16, size * 0.06);
      ctx.lineTo(size * 0.84, size * 0.06);
      ctx.moveTo(size * 0.16, size * 0.94);
      ctx.lineTo(size * 0.84, size * 0.94);
      ctx.stroke();
      ctx.shadowBlur = 0;
    },
    128,
    { srgb: false },
  );
}

/* -------------------------------------------------------------------------------------------------
 * Foliage / tree geometry
 * ----------------------------------------------------------------------------------------------- */

function makeFoliageBlob(radius: number, squash: number, seed: number, cx: number, cy: number, cz: number, detail: 'main' | 'hi'): THREE.BufferGeometry {
  const geo = detail === 'main' ? new THREE.SphereGeometry(1, 9, 7) : new THREE.SphereGeometry(1, 7, 5);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const ny = pos.getY(i);
    const nz = pos.getZ(i);
    const h = hash2(Math.round(nx * 131) + seed * 17, Math.round(ny * 97) + Math.round(nz * 67) * 3, 7);
    const f = 0.83 + 0.32 * h;
    pos.setXYZ(i, nx * f * radius + cx, ny * f * radius * squash + cy, nz * f * radius + cz);
    const k = smoothstep(-0.85, 0.9, ny * 0.85 + (h - 0.5) * 0.25);
    const l = lerp(0.4, detail === 'main' ? 1.08 : 1.22, k);
    colors[i * 3] = l * (0.95 + 0.08 * k);
    colors[i * 3 + 1] = l;
    colors[i * 3 + 2] = l * (0.84 + 0.12 * (1 - k));
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  // Keep the original smooth sphere normals: they are seamless across the UV seam and poles,
  // and give the canopy its soft painted-foliage shading.
  return geo;
}

type BlobDef = [number, number, number, number, number, number]; // radius, squash, x, y, z, seed

const TREE_MAIN_BLOBS: BlobDef[][] = [
  // 0 — 阔叶古树 ancient broadleaf
  [
    [1.85, 0.82, 0, 4.55, 0, 1],
    [1.3, 0.8, 1.35, 4.0, 0.35, 2],
    [1.25, 0.82, -1.3, 4.1, -0.3, 3],
    [1.2, 0.8, 0.25, 4.05, 1.3, 4],
    [1.2, 0.82, -0.2, 4.15, -1.3, 5],
    [1.05, 0.86, 0.35, 5.45, 0.1, 6],
  ],
  // 1 — 层叠灵杉 layered spirit fir
  [
    [1.95, 0.52, 0, 3.25, 0, 21],
    [1.55, 0.55, 0, 4.25, 0, 22],
    [1.15, 0.6, 0, 5.15, 0, 23],
    [0.72, 0.74, 0.05, 5.92, 0, 24],
  ],
  // 2 — 金叶菩提 golden ginkgo
  [
    [1.5, 0.8, 0, 4.5, 0, 41],
    [1.1, 0.82, 1.05, 4.15, 0.4, 42],
    [1.05, 0.8, -1.0, 4.2, -0.3, 43],
    [1.0, 0.8, 0.15, 4.95, 0.85, 44],
    [0.95, 0.82, -0.2, 4.1, -0.95, 45],
    [0.85, 0.85, 0.25, 5.35, 0.15, 46],
  ],
  // 3 — 绯花灵樱 crimson blossom spirit
  [
    [1.45, 0.78, 0, 4.35, 0, 61],
    [1.05, 0.8, 1.1, 4.05, 0.35, 62],
    [1.0, 0.8, -1.05, 4.1, -0.25, 63],
    [0.95, 0.8, 0.15, 4.25, 0.95, 64],
    [0.95, 0.8, -0.1, 4.65, -0.9, 65],
    [0.85, 0.82, 0.2, 5.05, 0.1, 66],
  ],
  // 4 — 古榕垂荫 banyan umbrella
  [
    [1.8, 0.72, 0, 4.75, 0, 81],
    [1.15, 0.72, 1.6, 4.25, 0.4, 82],
    [1.15, 0.72, -1.55, 4.3, -0.35, 83],
    [1.1, 0.72, 0.2, 4.25, 1.55, 84],
    [1.1, 0.72, -0.15, 4.2, -1.55, 85],
    [1.0, 0.72, 0.9, 4.3, -1.2, 86],
    [1.0, 0.72, -0.85, 4.35, 1.2, 87],
  ],
];

const TREE_HI_BLOBS: BlobDef[][] = [
  [
    [0.95, 0.7, 0.75, 5.25, 0.5, 11],
    [0.8, 0.72, -0.85, 5.0, -0.35, 12],
    [0.75, 0.7, 0.1, 5.75, -0.5, 13],
    [0.65, 0.72, 1.25, 4.75, -0.45, 15],
  ],
  [
    [1.1, 0.5, 0.5, 3.75, 0.3, 31],
    [0.95, 0.5, -0.5, 4.65, 0.2, 32],
    [0.7, 0.58, 0.15, 5.55, -0.2, 33],
  ],
  [
    [0.8, 0.7, 0.55, 5.35, 0.45, 51],
    [0.7, 0.72, -0.6, 5.15, -0.2, 52],
    [0.62, 0.7, 0.1, 5.75, 0.0, 53],
    [0.6, 0.72, 1.1, 4.7, 0.25, 54],
  ],
  [
    [0.82, 0.72, 0.6, 5.05, 0.5, 71],
    [0.72, 0.72, -0.65, 4.9, -0.35, 72],
    [0.62, 0.72, 0.15, 5.55, -0.15, 73],
    [0.55, 0.7, 1.1, 4.55, 0.1, 74],
  ],
  [
    [0.95, 0.65, 0.35, 5.3, 0.2, 91],
    [0.8, 0.65, -0.9, 5.0, -0.3, 92],
    [0.8, 0.65, 1.15, 4.85, 0.55, 93],
    [0.75, 0.65, 0.1, 5.0, 1.25, 94],
  ],
];

const TREE_SPECIES: { main: number; hi: number }[] = [
  { main: 0x4d8a3a, hi: 0x86bb4f },
  { main: 0x2c7b5c, hi: 0x57ab7d },
  { main: 0xb8962e, hi: 0xf7d55c },
  { main: 0xd06f97, hi: 0xffb5cb },
  { main: 0x2f8c70, hi: 0x64c8a1 },
];

function makeTreeGeometries(): { main: THREE.BufferGeometry[]; hi: THREE.BufferGeometry[] } {
  const main = TREE_MAIN_BLOBS.map((blobs) => mergeParts(blobs.map((b) => ({ geometry: makeFoliageBlob(b[0], b[1], b[5], b[2], b[3], b[4], 'main') }))));
  const hi = TREE_HI_BLOBS.map((blobs) => mergeParts(blobs.map((b) => ({ geometry: makeFoliageBlob(b[0], b[1], b[5], b[2], b[3], b[4], 'hi') }))));
  return { main, hi };
}

function makeTrunkGeometry(): THREE.BufferGeometry {
  const P: PartSpec[] = [];
  P.push(makePart(new THREE.CylinderGeometry(0.27, 0.46, 2.9, 7), 0, 1.45, 0, 0, 1, '#6e5238'));
  P.push(makePart(new THREE.CylinderGeometry(0.42, 0.62, 0.5, 7), 0, 0.24, 0, 0, 1, '#5a4430'));
  // roots
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * TAU + 0.4;
    P.push(makePart(new THREE.ConeGeometry(0.16, 0.8, 5), Math.cos(a) * 0.42, 0.16, Math.sin(a) * 0.42, -a, 1, '#57412e', 0, -1.05));
  }
  // branches
  P.push(makePart(new THREE.CylinderGeometry(0.09, 0.2, 1.7, 5), 0.62, 2.95, 0.3, 0, 1, '#664c35', 0.35, -0.62));
  P.push(makePart(new THREE.CylinderGeometry(0.09, 0.2, 1.7, 5), -0.62, 2.95, -0.25, 0, 1, '#664c35', -0.3, 0.62));
  P.push(makePart(new THREE.CylinderGeometry(0.07, 0.16, 1.4, 5), 0.05, 3.05, -0.6, 0, 1, '#6a5038', -0.65, 0.05));
  return mergeParts(P);
}

interface TreeInstance {
  x: number;
  y: number;
  z: number;
  scale: number;
  rot: number;
  species: number;
  bright: number;
  hueShift: [number, number, number];
}

function collectTreeInstances(): TreeInstance[] {
  const rng = mulberry32(0x7ee5);
  const list: TreeInstance[] = [];
  const tintVar = (): { bright: number; hue: [number, number, number] } => {
    const v = rng();
    return {
      bright: 0.84 + rng() * 0.32,
      hue: v < 0.3 ? [1.06, 1.0, 0.86] : v < 0.6 ? [0.92, 1.0, 0.94] : v < 0.85 ? [1.0, 1.02, 0.9] : [1.08, 0.96, 0.9],
    };
  };
  for (const ob of OBSTACLES) {
    if (ob.kind !== 'tree') continue;
    const t = tintVar();
    list.push({
      x: ob.pos.x,
      y: 0,
      z: ob.pos.z,
      scale: ob.scale,
      rot: rng() * TAU,
      species: ob.variant % 5,
      bright: t.bright,
      hueShift: t.hue,
    });
  }
  for (const bt of getBorderTrees()) {
    const t = tintVar();
    list.push({
      x: bt.pos.x,
      y: terrainHeight(bt.pos.x, bt.pos.z) - 0.18,
      z: bt.pos.z,
      scale: bt.scale * 1.12,
      rot: rng() * TAU,
      species: bt.variant % 5,
      bright: t.bright,
      hueShift: t.hue,
    });
  }
  return list;
}

function addOuterForest(scene: TreeInstance[], count: number): void {
  const rng = mulberry32(0x0f0e);
  let placed = 0;
  let guard = 0;
  while (placed < count && guard < count * 8) {
    guard++;
    const side = Math.floor(rng() * 4);
    const t = -150 + rng() * 300;
    const off = 92 + Math.pow(rng(), 1.25) * 66;
    let x: number;
    let z: number;
    if (side === 0) {
      x = t;
      z = -off;
    } else if (side === 1) {
      x = off;
      z = t;
    } else if (side === 2) {
      x = t;
      z = off;
    } else {
      x = -off;
      z = t;
    }
    // keep the river corridor at the far corners mostly open
    if (Math.abs(x - z) * INV_SQRT2 < 9 && Math.abs(x + z) > 180) continue;
    const v = 0.85 + rng() * 0.34;
    const hueRoll = rng();
    scene.push({
      x,
      y: terrainHeight(x, z) - 0.45,
      z,
      scale: 1.75 + rng() * 1.15,
      rot: rng() * TAU,
      species: rng() < 0.38 ? 2 : rng() < 0.45 ? 1 : rng() < 0.5 ? 4 : rng() < 0.4 ? 3 : 0,
      bright: v,
      hueShift: hueRoll < 0.35 ? [1.04, 1.0, 0.88] : hueRoll < 0.7 ? [0.92, 1.0, 0.95] : [1.0, 1.0, 0.94],
    });
    placed++;
  }
}

function buildTrees(scene: THREE.Group, quality: QualityLevel): void {
  const instances = collectTreeInstances();
  addOuterForest(instances, quality === 'low' ? 40 : quality === 'medium' ? 84 : 136);
  const { main, hi } = makeTreeGeometries();
  const trunkGeo = makeTrunkGeometry();
  const canopyMat = createPBRMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0.0, rimColor: '#e3f8c8', rimIntensity: 0.2, rimPower: 2.4 });
  canopyMat.vertexColors = true;
  const barkMat = createPBRMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.0, rimIntensity: 0 });
  barkMat.vertexColors = true;
  const cast = quality !== 'low';

  // trunks (all species in one instanced mesh)
  const trunkInst = new THREE.InstancedMesh(trunkGeo, barkMat, instances.length);
  {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const col = new THREE.Color();
    instances.forEach((t, i) => {
      e.set(0, t.rot, 0);
      q.setFromEuler(e);
      p.set(t.x, t.y, t.z);
      s.set(t.scale, t.scale, t.scale);
      m.compose(p, q, s);
      trunkInst.setMatrixAt(i, m);
      const b = t.bright;
      col.setRGB(0.95 * b, 0.92 * b, 0.86 * b);
      trunkInst.setColorAt(i, col);
    });
    trunkInst.instanceMatrix.needsUpdate = true;
    if (trunkInst.instanceColor) trunkInst.instanceColor.needsUpdate = true;
    trunkInst.castShadow = cast;
    trunkInst.receiveShadow = true;
    trunkInst.name = 'tree-trunks';
    scene.add(trunkInst);
  }

  // per-species canopy layers
  for (let sp = 0; sp < 5; sp++) {
    const subset = instances.filter((t) => t.species === sp);
    if (subset.length === 0) continue;
    const mainInst = new THREE.InstancedMesh(main[sp], canopyMat, subset.length);
    const hiInst = new THREE.InstancedMesh(hi[sp], canopyMat, subset.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const col = new THREE.Color();
    const mainCol = new THREE.Color(TREE_SPECIES[sp].main);
    const hiCol = new THREE.Color(TREE_SPECIES[sp].hi);
    subset.forEach((t, i) => {
      e.set(0, t.rot, 0);
      q.setFromEuler(e);
      p.set(t.x, t.y, t.z);
      s.set(t.scale, t.scale, t.scale);
      m.compose(p, q, s);
      mainInst.setMatrixAt(i, m);
      hiInst.setMatrixAt(i, m);
      col.copy(mainCol).multiplyScalar(t.bright);
      col.r *= t.hueShift[0];
      col.g *= t.hueShift[1];
      col.b *= t.hueShift[2];
      mainInst.setColorAt(i, col);
      col.copy(hiCol).multiplyScalar(t.bright * 1.02);
      col.r *= t.hueShift[0];
      col.g *= t.hueShift[1];
      col.b *= t.hueShift[2];
      hiInst.setColorAt(i, col);
    });
    for (const inst of [mainInst, hiInst]) {
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.castShadow = cast;
      inst.receiveShadow = false;
      scene.add(inst);
    }
    mainInst.name = `tree-canopy-${sp}`;
    hiInst.name = `tree-highlight-${sp}`;
  }
}

/* -------------------------------------------------------------------------------------------------
 * Grass, flowers, reeds, lilies, mushrooms, shrubs
 * ----------------------------------------------------------------------------------------------- */

const windUniform = { value: 0 };

function makeWindMaterial(opts: { roughness?: number; rim?: number; side?: THREE.Side; transparent?: boolean; alphaTest?: number } = {}): THREE.MeshStandardMaterial {
  const mat = createPBRMaterial({
    color: 0xffffff,
    roughness: opts.roughness ?? 0.9,
    metalness: 0.0,
    side: opts.side ?? THREE.DoubleSide,
    rimIntensity: opts.rim ?? 0,
    transparent: opts.transparent ?? false,
  });
  mat.vertexColors = true;
  if (opts.alphaTest !== undefined) mat.alphaTest = opts.alphaTest;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWindTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 wOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          float wBend = max(transformed.y, 0.0);
          float wPhase = wOrigin.x * 0.37 + wOrigin.z * 0.29;
          float wSway = sin(uWindTime * 1.7 + wPhase) * 0.55 + sin(uWindTime * 3.1 + wPhase * 1.7) * 0.22;
          transformed.x += wSway * wBend * wBend * 0.5;
          transformed.z += cos(uWindTime * 1.3 + wPhase * 0.8) * wBend * wBend * 0.26;
        #endif
        `,
      );
  };
  mat.customProgramCacheKey = () => 'world-wind-v1';
  return mat;
}

function makeGrassGeometry(blades = 4): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const rng = mulberry32(0x6a55);
  for (let b = 0; b < blades; b++) {
    const ang = (b / blades) * TAU + (rng() - 0.5) * 0.7;
    const dirX = Math.cos(ang);
    const dirZ = Math.sin(ang);
    const sideX = -dirZ;
    const sideZ = dirX;
    const h = 0.32 + rng() * 0.34;
    const w = 0.028 + rng() * 0.02;
    const lean = 0.05 + rng() * 0.15;
    const baseR = 0.03 + rng() * 0.09;
    const bx = dirX * baseR;
    const bz = dirZ * baseR;
    const midX = bx + dirX * lean * 0.4;
    const midZ = bz + dirZ * lean * 0.4;
    const tipX = bx + dirX * lean * 1.25;
    const tipZ = bz + dirZ * lean * 1.25;
    const mw = w * 0.68;
    const base = pos.length / 3;
    // 5 vertices: baseL, baseR, midL, midR, tip
    pos.push(bx - sideX * w, 0, bz - sideZ * w, bx + sideX * w, 0, bz + sideZ * w, midX - sideX * mw, h * 0.58, midZ - sideZ * mw, midX + sideX * mw, h * 0.58, midZ + sideZ * mw, tipX, h, tipZ);
    for (let k = 0; k < 5; k++) {
      const t = k < 2 ? 0 : k < 4 ? 0.58 : 1;
      const l = lerp(0.38, 1.0, Math.pow(t, 0.9));
      col.push(l * 0.86, l, l * 0.68);
      nrm.push(0, 0.92, 0.38);
    }
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  return buildGeometry(pos, idx, null, nrm, col);
}

function makeReedGeometry(): THREE.BufferGeometry {
  const P: PartSpec[] = [];
  const rng = mulberry32(0x2eed);
  for (let b = 0; b < 5; b++) {
    const ang = (b / 5) * TAU + rng() * 0.6;
    const h = 0.9 + rng() * 0.7;
    const lean = (rng() - 0.5) * 0.35;
    const g = new THREE.ConeGeometry(0.035, h, 4);
    g.translate(0, h / 2, 0);
    P.push(makePart(g, Math.cos(ang) * 0.12, 0, Math.sin(ang) * 0.12, 0, 1, '#7d9b4a', Math.sin(ang) * lean, -Math.cos(ang) * lean));
    if (b % 2 === 0) {
      const c = new THREE.CylinderGeometry(0.055, 0.045, 0.26, 6);
      P.push(makePart(c, Math.cos(ang) * 0.12 + -Math.cos(ang) * lean * h * 0.4, h * 0.82, Math.sin(ang) * 0.12 + Math.sin(ang) * lean * h * 0.4, 0, 1, '#7a5436'));
    }
  }
  return mergeParts(P);
}

function makeLilyGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CircleGeometry(1, 18, 0.32, TAU - 0.64);
  geo.rotateX(-Math.PI / 2);
  const col = new Float32Array(geo.attributes.position.count * 3);
  for (let i = 0; i < col.length; i += 3) {
    col[i] = 0.86;
    col[i + 1] = 1.06;
    col[i + 2] = 0.8;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

function makeLotusGeometry(): THREE.BufferGeometry {
  const P: PartSpec[] = [];
  for (let layer = 0; layer < 2; layer++) {
    const n = layer === 0 ? 7 : 5;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + layer * 0.3;
      const g = new THREE.ConeGeometry(0.09, 0.36, 4);
      g.scale(1, 1, 0.5);
      P.push(makePart(g, Math.cos(a) * 0.12, 0.12 - layer * 0.03, Math.sin(a) * 0.12, -a, 1, layer === 0 ? '#ffc0d6' : '#fff0f5', 0, 0));
    }
  }
  return mergeParts(P);
}

function makeMushroomGeometry(): THREE.BufferGeometry {
  const P: PartSpec[] = [];
  P.push(makePart(new THREE.CylinderGeometry(0.05, 0.08, 0.24, 6), 0, 0.12, 0, 0, 1, '#e8dcc4'));
  const cap = new THREE.SphereGeometry(0.2, 8, 5, 0, TAU, 0, Math.PI * 0.55);
  cap.scale(1, 0.72, 1);
  P.push(makePart(cap, 0, 0.24, 0, 0, 1, '#ffffff'));
  return mergeParts(P);
}

function makeFlowerGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  // stem: thin crossed quads
  const stemBase = pos.length / 3;
  pos.push(-0.018, 0, 0, 0.018, 0, 0, -0.014, 0.24, 0.02, 0.014, 0.24, 0.02, 0, 0, -0.018, 0, 0, 0.018, 0, 0.24, 0.02 - 0.014, 0, 0.24, 0.02 + 0.014);
  for (let k = 0; k < 8; k++) col.push(0.34, 0.58, 0.26);
  idx.push(stemBase, stemBase + 1, stemBase + 2, stemBase + 1, stemBase + 3, stemBase + 2, stemBase + 4, stemBase + 5, stemBase + 6, stemBase + 5, stemBase + 7, stemBase + 6);
  // 6 petals around top
  const cy = 0.26;
  const petals = 6;
  for (let p = 0; p < petals; p++) {
    const a = (p / petals) * TAU;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const px = -s;
    const pz = c;
    const base = pos.length / 3;
    const r0 = 0.025;
    const r1 = 0.15;
    const w = 0.085;
    pos.push(c * r0, cy, s * r0, c * (r0 + r1 * 0.55) - px * w, cy + 0.045, s * (r0 + r1 * 0.55) - pz * w, c * (r0 + r1 * 0.55) + px * w, cy + 0.045, s * (r0 + r1 * 0.55) + pz * w, c * (r0 + r1), cy + 0.02, s * (r0 + r1));
    col.push(0.95, 0.78, 0.55, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0);
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  // centre
  const cb = pos.length / 3;
  pos.push(0, cy + 0.055, 0, 0.035, cy + 0.03, 0, 0, cy + 0.03, 0.035, -0.035, cy + 0.03, 0, 0, cy + 0.03, -0.035);
  for (let k = 0; k < 5; k++) col.push(1.0, 0.85, 0.35);
  idx.push(cb, cb + 1, cb + 2, cb, cb + 2, cb + 3, cb, cb + 3, cb + 4);
  const geo = buildGeometry(pos, idx, null, null, col);
  // soft up-facing normals
  const nrm = geo.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, 0, 1, 0);
  return geo;
}

function distToLaneAny(x: number, z: number): number {
  let best = Infinity;
  for (const lane of Object.values(LANES)) {
    const d = distToPolyline({ x, z }, lane.path);
    if (d < best) best = d;
  }
  return best;
}

function nearBase(x: number, z: number, pad: number): boolean {
  return (
    Math.hypot(x - BASES.blue.center.x, z - BASES.blue.center.z) < BASE_PLATFORM_RADIUS + pad ||
    Math.hypot(x - BASES.red.center.x, z - BASES.red.center.z) < BASE_PLATFORM_RADIUS + pad
  );
}

function nearBossPit(x: number, z: number, pad: number): boolean {
  for (const p of BOSS_PITS) if (Math.hypot(x - p.pos.x, z - p.pos.z) < p.radius + pad) return true;
  return false;
}

function onBridgeZone(x: number, z: number, pad = 0): boolean {
  const d = Math.abs(x - z) * INV_SQRT2;
  if (d > 8.8 + pad) return false;
  return Math.abs(x + z) * INV_SQRT2 < 12.5 + pad || Math.abs(Math.abs(x + z) * INV_SQRT2 - 90.5) < 10.5 + pad;
}

function buildGroundCover(scene: THREE.Group, quality: QualityLevel, rng: () => number): void {
  const preset = QUALITY_PRESETS[quality];
  const windMat = makeWindMaterial({ roughness: 0.9 });

  // ---------- grass tufts
  {
    const target = Math.round(11800 * preset.grass);
    const geo = makeGrassGeometry(5);
    const inst = new THREE.InstancedMesh(geo, windMat, target);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const col = new THREE.Color();
    let count = 0;
    let guard = 0;
    const greens: [number, number, number][] = [
      [0.3, 0.52, 0.22],
      [0.38, 0.58, 0.24],
      [0.5, 0.62, 0.26],
      [0.24, 0.48, 0.32],
      [0.56, 0.58, 0.28],
      [0.28, 0.46, 0.2],
    ];
    while (count < target && guard < target * 12) {
      guard++;
      const x = -87 + rng() * 174;
      const z = -87 + rng() * 174;
      const edge = Math.max(Math.abs(x), Math.abs(z));
      if (edge > 86.5) continue;
      if (distToLaneAny(x, z) < LANE_WIDTH / 2 + 0.55) continue;
      if (nearBase(x, z, 0.9)) continue;
      if (onBridgeZone(x, z, 1.5)) continue;
      if (nearBossPit(x, z, 1.6)) continue;
      let bad = false;
      for (const c of CAMP_DEFS) {
        if (Math.hypot(x - c.pos.x, z - c.pos.z) < (c.isBoss ? 10.5 : 2.6)) {
          bad = true;
          break;
        }
      }
      if (bad) continue;
      for (const t of TOWER_DEFS) {
        if (Math.hypot(x - t.pos.x, z - t.pos.z) < 3.6) {
          bad = true;
          break;
        }
      }
      if (bad) continue;
      for (const ob of OBSTACLES) {
        if (Math.hypot(x - ob.pos.x, z - ob.pos.z) < ob.radius * 0.72) {
          bad = true;
          break;
        }
      }
      if (bad) continue;
      const r = riverCoords(x, z);
      if (Math.abs(r.d) < riverHalfWidth(r.s) + 0.7) continue;
      // colour by biome patch
      const patch = valueNoise2(x * 0.07 + 4.1, z * 0.07 - 2.3, 91);
      let pick: [number, number, number];
      if (edge > 82) pick = [0.26, 0.44, 0.26];
      else if (patch < 0.38) pick = greens[3];
      else if (patch > 0.66) pick = greens[rng() < 0.5 ? 2 : 4];
      else pick = greens[Math.floor(rng() * 2)];
      const shade = 0.74 + rng() * 0.36;
      col.setRGB(pick[0] * shade, pick[1] * shade, pick[2] * shade);
      const sc = 0.8 + rng() * 0.5 + (edge > 82 ? 0.22 : 0);
      e.set(0, rng() * TAU, 0);
      q.setFromEuler(e);
      p.set(x, edge > 82 ? terrainHeight(x, z) : 0, z);
      s.set(sc, sc * (0.78 + rng() * 0.48), sc);
      m.compose(p, q, s);
      inst.setMatrixAt(count, m);
      inst.setColorAt(count, col);
      count++;
    }
    inst.count = count;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.receiveShadow = true;
    inst.castShadow = false;
    inst.frustumCulled = false;
    inst.name = 'grass-tufts';
    scene.add(inst);
  }

  // ---------- wildflowers
  {
    const target = Math.round(430 * (0.45 + preset.grass * 0.55));
    const geo = makeFlowerGeometry();
    const inst = new THREE.InstancedMesh(geo, windMat, target);
    const palette = [0xfff3c4, 0xffd75e, 0xff9fc0, 0xd9b8ff, 0x9fe8ff, 0xffb98a, 0xffffff];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const col = new THREE.Color();
    let count = 0;
    let guard = 0;
    while (count < target && guard < target * 30) {
      guard++;
      const x = -84 + rng() * 168;
      const z = -84 + rng() * 168;
      if (distToLaneAny(x, z) < LANE_WIDTH / 2 + 1.0) continue;
      if (nearBase(x, z, 0.6)) continue;
      if (onBridgeZone(x, z, 2.5)) continue;
      if (nearBossPit(x, z, 2.5)) continue;
      const r = riverCoords(x, z);
      if (Math.abs(r.d) < riverHalfWidth(r.s) + 1.3) continue;
      const patch = valueNoise2(x * 0.085 + 14.2, z * 0.085 - 6.8, 111);
      if (patch < 0.5 && rng() < 0.72) continue;
      const sc = 0.8 + rng() * 0.75;
      e.set(0, rng() * TAU, 0);
      q.setFromEuler(e);
      p.set(x, 0.02, z);
      s.set(sc, sc, sc);
      m.compose(p, q, s);
      inst.setMatrixAt(count, m);
      col.set(palette[Math.floor(rng() * palette.length)]);
      inst.setColorAt(count, col);
      count++;
    }
    inst.count = count;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.receiveShadow = true;
    inst.frustumCulled = false;
    inst.name = 'wildflowers';
    scene.add(inst);
  }

  // ---------- reeds along the riverbanks + lily pads + lotus
  {
    const reedPositions: { x: number; z: number; sc: number; rot: number; col: [number, number, number] }[] = [];
    let guard = 0;
    while (reedPositions.length < 150 && guard < 3000) {
      guard++;
      const s = -84 + rng() * 168;
      const w = riverHalfWidth(s);
      const side = rng() < 0.5 ? -1 : 1;
      const dOff = w + 0.35 + rng() * 1.35;
      const p = riverPoint(s, side * dOff);
      if (Math.abs(p.x) > 82 || Math.abs(p.z) > 82) continue;
      if (onBridgeZone(p.x, p.z, 1.2)) continue;
      if (Math.abs(s) < 8.5) continue;
      if (nearBossPit(p.x, p.z, 1.6)) continue;
      if (nearBase(p.x, p.z, 0.8)) continue;
      if (distToLaneAny(p.x, p.z) < LANE_WIDTH / 2 + 1.2) continue;
      reedPositions.push({ x: p.x, z: p.z, sc: 0.75 + rng() * 0.65, rot: rng() * TAU, col: rng() < 0.5 ? [0.62, 0.72, 0.36] : [0.48, 0.66, 0.34] });
    }
    const geo = makeReedGeometry();
    const inst = new THREE.InstancedMesh(geo, windMat, reedPositions.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const col = new THREE.Color();
    reedPositions.forEach((r, i) => {
      e.set(0, r.rot, 0);
      q.setFromEuler(e);
      p.set(r.x, 0.02, r.z);
      s.set(r.sc, r.sc, r.sc);
      m.compose(p, q, s);
      inst.setMatrixAt(i, m);
      col.setRGB(r.col[0], r.col[1], r.col[2]);
      inst.setColorAt(i, col);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.receiveShadow = true;
    inst.frustumCulled = false;
    inst.name = 'river-reeds';
    scene.add(inst);
  }
  {
    const pads: { x: number; z: number; s: number; rot: number; col: [number, number, number] }[] = [];
    let guard = 0;
    while (pads.length < 74 && guard < 2000) {
      guard++;
      const s = -80 + rng() * 160;
      const w = riverHalfWidth(s);
      const side = rng() < 0.5 ? -1 : 1;
      const d = side * (w - 0.7 - rng() * 2.2);
      const p = riverPoint(s, d);
      if (Math.abs(p.x) > 79 || Math.abs(p.z) > 79) continue;
      if (onBridgeZone(p.x, p.z, 2.4)) continue;
      if (nearBossPit(p.x, p.z, 0.6)) continue;
      if (pads.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 1.25)) continue;
      pads.push({ x: p.x, z: p.z, s: 0.38 + rng() * 0.42, rot: rng() * TAU, col: rng() < 0.5 ? [0.34, 0.62, 0.42] : [0.44, 0.66, 0.34] });
    }
    const geo = makeLilyGeometry();
    const mat = createPBRMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.0, side: THREE.DoubleSide, rimIntensity: 0.15, rimColor: '#c8ffd8' });
    mat.vertexColors = true;
    const inst = new THREE.InstancedMesh(geo, mat, pads.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const col = new THREE.Color();
    pads.forEach((pd, i) => {
      e.set(0, pd.rot, 0);
      q.setFromEuler(e);
      p.set(pd.x, 0.096, pd.z);
      s.set(pd.s, 1, pd.s);
      m.compose(p, q, s);
      inst.setMatrixAt(i, m);
      col.setRGB(pd.col[0], pd.col[1], pd.col[2]);
      inst.setColorAt(i, col);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.receiveShadow = true;
    inst.name = 'lily-pads';
    scene.add(inst);

    // lotus blossoms on a subset of pads
    const lotusIdx = pads.map((_, i) => i).filter(() => rng() < 0.3).slice(0, 16);
    if (lotusIdx.length > 0) {
      const lgeo = makeLotusGeometry();
      const lmat = createPBRMaterial({ color: 0xffffff, roughness: 0.65, metalness: 0.0, side: THREE.DoubleSide, rimIntensity: 0.2, rimColor: '#ffe0ee' });
      lmat.vertexColors = true;
      const lin = new THREE.InstancedMesh(lgeo, lmat, lotusIdx.length);
      const lcols = [0xffd0dd, 0xffe9a8, 0xffffff, 0xffb7d2];
      lotusIdx.forEach((pi, i) => {
        const pd = pads[pi];
        e.set(0, rng() * TAU, 0);
        q.setFromEuler(e);
        p.set(pd.x + 0.05, 0.1, pd.z - 0.03);
        const sc = 0.78 + rng() * 0.5;
        s.set(sc, sc, sc);
        m.compose(p, q, s);
        lin.setMatrixAt(i, m);
        col.set(lcols[Math.floor(rng() * lcols.length)]);
        lin.setColorAt(i, col);
      });
      lin.instanceMatrix.needsUpdate = true;
      if (lin.instanceColor) lin.instanceColor.needsUpdate = true;
      lin.name = 'lotus-blossoms';
      scene.add(lin);
    }
  }

  // ---------- mushrooms (near trees, camps and riverbanks)
  {
    const items: { x: number; z: number; sc: number; col: number; glow: boolean }[] = [];
    const cols = [0xd85a4a, 0xe89b3c, 0x8fe6ff, 0xc890ff, 0xf2d9a8, 0x7fe0b0];
    let guard = 0;
    while (items.length < 86 && guard < 3000) {
      guard++;
      let x: number;
      let z: number;
      const mode = rng();
      if (mode < 0.55) {
        const ob = OBSTACLES[Math.floor(rng() * OBSTACLES.length)];
        if (ob.kind === 'rock') continue;
        const a = rng() * TAU;
        const rr = ob.radius + 0.7 + rng() * 1.5;
        x = ob.pos.x + Math.cos(a) * rr;
        z = ob.pos.z + Math.sin(a) * rr;
      } else if (mode < 0.8) {
        const s = -78 + rng() * 156;
        const w = riverHalfWidth(s);
        const p = riverPoint(s, (rng() < 0.5 ? -1 : 1) * (w + 1.4 + rng() * 1.6));
        x = p.x;
        z = p.z;
      } else {
        x = -72 + rng() * 144;
        z = -72 + rng() * 144;
      }
      if (Math.abs(x) > 77 || Math.abs(z) > 77) continue;
      if (distToLaneAny(x, z) < LANE_WIDTH / 2 + 1.1) continue;
      if (nearBase(x, z, 0.8) || onBridgeZone(x, z, 1.5) || nearBossPit(x, z, 1.4)) continue;
      if (nearBossPit(x, z, 0.8)) continue;
      const ci = Math.floor(rng() * cols.length);
      const glow = ci === 2 || ci === 3;
      // small cluster
      const n = 1 + Math.floor(rng() * 3);
      for (let k = 0; k < n && items.length < 86; k++) {
        items.push({ x: x + (rng() - 0.5) * 0.7, z: z + (rng() - 0.5) * 0.7, sc: 0.7 + rng() * 0.9, col: cols[ci], glow });
      }
    }
    const geo = makeMushroomGeometry();
    const mat = createPBRMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0.0, rimIntensity: 0.15, rimColor: '#fff0d8' });
    mat.vertexColors = true;
    const inst = new THREE.InstancedMesh(geo, mat, items.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const col = new THREE.Color();
    items.forEach((it, i) => {
      e.set((rng() - 0.5) * 0.25, rng() * TAU, (rng() - 0.5) * 0.25);
      q.setFromEuler(e);
      p.set(it.x, 0.02, it.z);
      s.set(it.sc, it.sc, it.sc);
      m.compose(p, q, s);
      inst.setMatrixAt(i, m);
      col.set(it.col);
      inst.setColorAt(i, col);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.castShadow = false;
    inst.receiveShadow = true;
    inst.name = 'mushrooms';
    scene.add(inst);
    // glow halos for luminous caps
    for (let i = 0; i < items.length; i++) {
      if (!items[i].glow) continue;
      propGlows.push({ x: items[i].x, y: 0.42, z: items[i].z, size: 1.5, color: items[i].col, phase: rng() * 6.28 });
    }
  }
}

// Collected glow/pool additions from ground cover, walls, and shrines, consumed by createPropsLayer.
let propGlows: { x: number; y: number; z: number; size: number; color: THREE.ColorRepresentation; phase: number }[] = [];
let propPools: { x: number; z: number; size: number; color: THREE.ColorRepresentation }[] = [];

/* -------------------------------------------------------------------------------------------------
 * Shrubs (low bushes) + rocks + river pebbles
 * ----------------------------------------------------------------------------------------------- */

function makeShrubGeometry(seed: number, variant: number): THREE.BufferGeometry {
  const defs: BlobDef[] = variant === 0
    ? [
        [0.62, 0.72, 0, 0.44, 0, seed],
        [0.46, 0.74, 0.48, 0.34, 0.18, seed + 3],
        [0.42, 0.72, -0.42, 0.32, -0.15, seed + 5],
      ]
    : [
        [0.5, 0.95, 0, 0.5, 0, seed + 11],
        [0.38, 0.9, 0.36, 0.36, 0.24, seed + 13],
        [0.34, 0.9, -0.34, 0.32, -0.2, seed + 17],
        [0.3, 0.9, 0.02, 0.42, -0.36, seed + 19],
      ];
  return mergeParts(defs.map((b) => ({ geometry: makeFoliageBlob(b[0], b[1], b[5], b[2], b[3], b[4], 'hi') })));
}

function buildShrubs(scene: THREE.Group, quality: QualityLevel, rng: () => number): void {
  const geos = [makeShrubGeometry(301, 0), makeShrubGeometry(417, 1)];
  const mat = createPBRMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.0, rimColor: '#dff8c8', rimIntensity: 0.16, rimPower: 2.3 });
  mat.vertexColors = true;
  const target = quality === 'low' ? 42 : quality === 'medium' ? 70 : 96;
  const palettes: [number, number, number][] = [
    [0.26, 0.52, 0.28],
    [0.34, 0.6, 0.3],
    [0.22, 0.5, 0.4],
    [0.58, 0.56, 0.22],
    [0.78, 0.42, 0.56],
    [0.3, 0.64, 0.52],
  ];
  const perVar: { x: number; z: number; y: number; sc: number; rot: number; col: [number, number, number] }[][] = [[], []];
  let count = 0;
  let guard = 0;
  while (count < target && guard < target * 24) {
    guard++;
    const x = -86 + rng() * 172;
    const z = -86 + rng() * 172;
    const edge = Math.max(Math.abs(x), Math.abs(z));
    if (distToLaneAny(x, z) < LANE_WIDTH / 2 + 1.5) continue;
    if (nearBase(x, z, 1.2) || nearBossPit(x, z, 2.2) || onBridgeZone(x, z, 2.0)) continue;
    const r = riverCoords(x, z);
    if (Math.abs(r.d) < riverHalfWidth(r.s) + 1.5) continue;
    let bad = false;
    for (const c of CAMP_DEFS) if (Math.hypot(x - c.pos.x, z - c.pos.z) < 3.6) bad = true;
    for (const t of TOWER_DEFS) if (Math.hypot(x - t.pos.x, z - t.pos.z) < 4.6) bad = true;
    for (const ob of OBSTACLES) if (Math.hypot(x - ob.pos.x, z - ob.pos.z) < ob.radius + 0.7) bad = true;
    if (bad) continue;
    const speciesRoll = rng();
    const rimZone = edge > 82.5;
    const base = rimZone ? palettes[Math.floor(rng() * 3)] : speciesRoll < 0.34 ? palettes[0] : speciesRoll < 0.56 ? palettes[1] : speciesRoll < 0.72 ? palettes[2] : speciesRoll < 0.82 ? palettes[3] : speciesRoll < 0.92 ? palettes[4] : palettes[5];
    const shade = 0.82 + rng() * 0.36;
    perVar[Math.floor(rng() * 2)].push({
      x,
      z,
      y: rimZone ? terrainHeight(x, z) : 0,
      sc: (rimZone ? 1.2 : 0.8) + rng() * 0.85,
      rot: rng() * TAU,
      col: [base[0] * shade, base[1] * shade, base[2] * shade],
    });
    count++;
  }
  perVar.forEach((items, vi) => {
    if (items.length === 0) return;
    const inst = new THREE.InstancedMesh(geos[vi], mat, items.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const col = new THREE.Color();
    items.forEach((it, i) => {
      e.set(0, it.rot, 0);
      q.setFromEuler(e);
      p.set(it.x, it.y, it.z);
      s.set(it.sc, it.sc * (0.85 + valueNoise2(it.x, it.z, 5) * 0.35), it.sc);
      m.compose(p, q, s);
      inst.setMatrixAt(i, m);
      col.setRGB(it.col[0], it.col[1], it.col[2]);
      inst.setColorAt(i, col);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.castShadow = quality !== 'low';
    inst.receiveShadow = false;
    inst.name = `shrubs-${vi}`;
    scene.add(inst);
  });
}

/* -------------------------------------------------------------------------------------------------
 * Rocks & pebbles
 * ----------------------------------------------------------------------------------------------- */

function makeAngularRock(radius: number, squash: number, seed: number, moss: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cStone: [number, number, number] = [0.165, 0.15, 0.125];
  const cStoneHi: [number, number, number] = [0.33, 0.29, 0.23];
  const cMoss: [number, number, number] = [0.09, 0.165, 0.058];
  void hash2;
  for (let i = 0; i < pos.count; i++) {
    let nx = pos.getX(i);
    let ny = pos.getY(i);
    let nz = pos.getZ(i);
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    const h = hash2(Math.round(nx * 113) + seed * 31, Math.round(ny * 97) + Math.round(nz * 83) * 7, 23);
    const h2 = hash2(Math.round(nx * 59) - seed * 13, Math.round(ny * 43) + Math.round(nz * 71) + seed * 5, 37);
    const f = 0.66 + 0.5 * h + 0.16 * (h2 - 0.5);
    // slight angular ridge: push faces out along a sheared axis for a more craggy, chiselled silhouette
    const ridge = 1 + 0.16 * Math.abs(nx * 0.7 + nz * 0.5) - 0.1 * Math.abs(ny);
    let y = ny * radius * squash * f * ridge;
    if (y < -radius * squash * 0.34) y = -radius * squash * 0.34;
    pos.setXYZ(i, nx * radius * f * ridge, y + radius * squash * 0.46, nz * radius * f * ridge);
    // colours
    const tone = 0.8 + 0.34 * hash2(Math.round(nx * 57) + seed, Math.round(nz * 61) - seed, 41);
    const mixK = smoothstep(0.32, 0.96, h * 0.75 + h2 * 0.35);
    let c: [number, number, number] = [
      lerp(cStone[0], cStoneHi[0], mixK) * tone,
      lerp(cStone[1], cStoneHi[1], mixK) * tone,
      lerp(cStone[2], cStoneHi[2], mixK) * tone,
    ];
    // warm sunlit facets vs. cool shadowed facets
    if (h2 > 0.56) {
      c = [c[0] * 1.12, c[1] * 1.03, c[2] * 0.9];
    } else if (h2 < 0.34) {
      c = [c[0] * 0.82, c[1] * 0.86, c[2] * 0.96];
    }
    const mossK = smoothstep(0.2, 0.82, ny + (h - 0.5) * 0.5) * moss;
    c = [lerp(c[0], cMoss[0], mossK), lerp(c[1], cMoss[1], mossK), lerp(c[2], cMoss[2], mossK)];
    if (h < 0.34) {
      const k = 0.6 + h * 0.8;
      c = [c[0] * k, c[1] * k, c[2] * k];
    }
    colors[i * 3] = c[0];
    colors[i * 3 + 1] = c[1];
    colors[i * 3 + 2] = c[2];
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function makeRockVariant(variant: number): THREE.BufferGeometry {
  if (variant === 0) return makeAngularRock(1.08, 0.86, 5, 0.6);
  if (variant === 1) {
    const a = makeAngularRock(0.94, 1.02, 11, 0.42);
    const b = makeAngularRock(0.64, 0.94, 17, 0.62);
    return mergeParts([
      { geometry: a, matrix: composeMatrix(0.15, 0, 0.05, 0.3) },
      { geometry: b, matrix: composeMatrix(-0.66, 0, 0.32, 1.1, 0.95, 0.95, 0.95, 0.1, 0.2) },
    ]);
  }
  const a = makeAngularRock(1.1, 0.54, 23, 0.64);
  const b = makeAngularRock(0.5, 0.9, 29, 0.35);
  return mergeParts([
    { geometry: a, matrix: composeMatrix(0, 0, 0, 0.5, 1.12, 1, 0.9) },
    { geometry: b, matrix: composeMatrix(0.98, 0, 0.3, 1.8) },
  ]);
}

function buildRocks(scene: THREE.Group, quality: QualityLevel, rng: () => number): void {
  const rockMat = createPBRMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.03, rimColor: '#ffe8c8', rimIntensity: 0.12, rimPower: 2.6 });
  rockMat.vertexColors = true;
  const rockGeos = [makeRockVariant(0), makeRockVariant(1), makeRockVariant(2)];
  const lists: { x: number; y: number; z: number; sc: number; rot: number; col: [number, number, number] }[][] = [[], [], []];
  const tint = (): [number, number, number] => {
    const v = 0.86 + rng() * 0.26;
    const r = rng();
    return r < 0.33 ? [v * 1.05, v, v * 0.9] : r < 0.66 ? [v * 0.96, v, v * 1.04] : [v, v, v * 0.97];
  };
  for (const ob of OBSTACLES) {
    if (ob.kind !== 'rock') continue;
    lists[ob.variant % 3].push({ x: ob.pos.x, y: -0.08 * ob.scale, z: ob.pos.z, sc: ob.radius * 0.94, rot: rng() * TAU, col: tint() });
  }
  // decorative boulders on the outer rim, riverbanks and around boss pits
  const decor: { x: number; z: number; y: number; sc: number }[] = [];
  for (let i = 0; i < 14; i++) {
    const a = rng() * TAU;
    const e = 82.7 + rng() * 4.8;
    const x = clamp(Math.cos(a) * e * 1.35, -86, 86);
    const z = clamp(Math.sin(a) * e * 1.35, -86, 86);
    if (Math.max(Math.abs(x), Math.abs(z)) < 82.4) continue;
    decor.push({ x, z, y: terrainHeight(x, z) - 0.15, sc: 0.6 + rng() * 0.9 });
  }
  for (let i = 0; i < 18; i++) {
    const s = -82 + rng() * 164;
    const w = riverHalfWidth(s);
    const p = riverPoint(s, (rng() < 0.5 ? -1 : 1) * (w + 1.9 + rng() * 1.3));
    if (Math.abs(p.x) > 82 || Math.abs(p.z) > 82) continue;
    if (onBridgeZone(p.x, p.z, 1.6) || nearBossPit(p.x, p.z, 1.4) || nearBase(p.x, p.z, 0.5)) continue;
    if (distToLaneAny(p.x, p.z) < LANE_WIDTH / 2 + 1.6) continue;
    decor.push({ x: p.x, z: p.z, y: 0, sc: 0.38 + rng() * 0.55 });
  }
  for (const pit of BOSS_PITS) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + rng() * 0.5;
      // skip near the four openings / obelisk bases
      let blocked = false;
      for (let k = 0; k < 4; k++) {
        let d = Math.abs(a - (k / 4) * TAU);
        if (d > Math.PI) d = TAU - d;
        if (d < 0.28) blocked = true;
      }
      if (blocked) continue;
      const rr = 11.7 + rng() * 1.2;
      decor.push({ x: pit.pos.x + Math.cos(a) * rr, z: pit.pos.z + Math.sin(a) * rr, y: 0, sc: 0.42 + rng() * 0.5 });
    }
  }
  for (const d of decor) {
    lists[Math.floor(rng() * 3)].push({ x: d.x, y: d.y, z: d.z, sc: d.sc, rot: rng() * TAU, col: tint() });
  }

  const cast = quality !== 'low';
  lists.forEach((items, vi) => {
    if (items.length === 0) return;
    const inst = new THREE.InstancedMesh(rockGeos[vi], rockMat, items.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const col = new THREE.Color();
    items.forEach((it, i) => {
      e.set((valueNoise2(it.x, it.z, 3) - 0.5) * 0.16, it.rot, 0);
      q.setFromEuler(e);
      p.set(it.x, it.y, it.z);
      s.set(it.sc * (0.9 + valueNoise2(it.z, it.x, 9) * 0.25), it.sc, it.sc * (0.9 + valueNoise2(it.x + 7, it.z, 4) * 0.25));
      m.compose(p, q, s);
      inst.setMatrixAt(i, m);
      col.setRGB(it.col[0], it.col[1], it.col[2]);
      inst.setColorAt(i, col);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.castShadow = cast;
    inst.receiveShadow = true;
    inst.name = `rocks-${vi}`;
    scene.add(inst);
  });

  // smooth riverbank pebbles (instanced spheres)
  {
    const pebbleGeo = new THREE.IcosahedronGeometry(1, 1);
    pebbleGeo.scale(1, 0.55, 0.85);
    const colAttr = new Float32Array(pebbleGeo.attributes.position.count * 3);
    for (let i = 0; i < colAttr.length; i += 3) {
      colAttr[i] = 0.82;
      colAttr[i + 1] = 0.8;
      colAttr[i + 2] = 0.74;
    }
    pebbleGeo.setAttribute('color', new THREE.BufferAttribute(colAttr, 3));
    const pebbleMat = createPBRMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.03, rimColor: '#e8f2e8', rimIntensity: 0.15 });
    pebbleMat.vertexColors = true;
    const target = quality === 'low' ? 90 : 180;
    const inst = new THREE.InstancedMesh(pebbleGeo, pebbleMat, target);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const col = new THREE.Color();
    const tones = [0xbdb8a8, 0x9aa398, 0x8c8f86, 0xcabfa8, 0x7f8e92, 0xa9a08e];
    let count = 0;
    let guard = 0;
    while (count < target && guard < target * 10) {
      guard++;
      const sPos = -84 + rng() * 168;
      const w = riverHalfWidth(sPos);
      const p2 = riverPoint(sPos, (rng() < 0.5 ? -1 : 1) * (w + 0.15 + rng() * 1.9));
      if (Math.abs(p2.x) > 84 || Math.abs(p2.z) > 84) continue;
      if (onBridgeZone(p2.x, p2.z, 1.2) || nearBossPit(p2.x, p2.z, 0.9) || nearBase(p2.x, p2.z, 0.3)) continue;
      if (distToLaneAny(p2.x, p2.z) < LANE_WIDTH / 2 + 0.9) continue;
      const sc = 0.14 + rng() * 0.32;
      e.set(rng() * 0.4, rng() * TAU, rng() * 0.3);
      q.setFromEuler(e);
      p.set(p2.x, 0.04 + sc * 0.18, p2.z);
      s.set(sc * (1 + rng() * 0.5), sc, sc * (0.8 + rng() * 0.3));
      m.compose(p, q, s);
      inst.setMatrixAt(count, m);
      col.set(tones[Math.floor(rng() * tones.length)]);
      inst.setColorAt(count, col);
      count++;
    }
    inst.count = count;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.receiveShadow = true;
    inst.name = 'river-pebbles';
    scene.add(inst);
  }
}

/* -------------------------------------------------------------------------------------------------
 * Ruins (OBSTACLES kind === 'ruin'): broken arch, rune stele, floating shard, glowing glyph ring.
 * ----------------------------------------------------------------------------------------------- */

function buildRuins(scene: THREE.Group, textures: THREE.Texture[], runeRingTex: THREE.Texture, floaters: FloatingItem[]): void {
  const ruins = OBSTACLES.filter((o) => o.kind === 'ruin');
  if (ruins.length === 0) return;
  const stoneParts: PartSpec[] = [];
  const coreParts: PartSpec[] = [];
  const rng = mulberry32(0x711a);
  const runeTex = makeRuinGlyphTexture();
  textures.push(runeTex);
  const runeParts: { geometry: THREE.BufferGeometry; matrix: THREE.Matrix4 }[] = [];
  const ringItems: { x: number; z: number; s: number; rot: number; col: number }[] = [];
  const runeGlyphGeo = new THREE.PlaneGeometry(0.5, 0.95, 1, 1);

  for (let ri = 0; ri < ruins.length; ri++) {
    const ob = ruins[ri];
    const yaw = hash2(ri, 3, 77) * TAU;
    const s = ob.scale;
    const baseM = composeMatrix(ob.pos.x, 0, ob.pos.z, yaw, s, s, s);
    const P: PartSpec[] = [];
    // cracked flagstone pad
    P.push(makePart(new THREE.BoxGeometry(2.5, 0.2, 2.1), 0, 0.07, 0.05, 0.15, 1, '#a39c8b'));
    P.push(makePart(new THREE.BoxGeometry(1.35, 0.16, 1.15), -0.95, 0.06, 0.75, -0.25, 1, '#8e9982'));
    P.push(makePart(new THREE.BoxGeometry(1.1, 0.15, 0.9), 1.15, 0.06, 0.72, 0.35, 1, '#99927f'));
    // intact column (right)
    P.push(makePart(new THREE.BoxGeometry(1.0, 0.3, 1.0), 0.64, 0.24, -0.18, 0.05, 1, '#bdb39c'));
    P.push(makePart(new THREE.BoxGeometry(0.82, 0.14, 0.82), 0.64, 0.44, -0.18, 0.05, 1, '#cfc5ae'));
    P.push(makePart(new THREE.CylinderGeometry(0.33, 0.39, 2.3, 10), 0.64, 1.64, -0.18, 0, 1, '#d7cdb6'));
    P.push(makePart(new THREE.CylinderGeometry(0.425, 0.425, 0.11, 10), 0.64, 0.79, -0.18, 0, 1, '#e3bf7a'));
    P.push(makePart(new THREE.CylinderGeometry(0.42, 0.42, 0.1, 10), 0.64, 2.62, -0.18, 0, 1, '#e3bf7a'));
    P.push(makePart(new THREE.BoxGeometry(0.94, 0.24, 0.94), 0.64, 2.82, -0.18, 0.08, 1, '#cbc1aa'));
    // broken column (left)
    P.push(makePart(new THREE.BoxGeometry(0.88, 0.28, 0.88), -0.62, 0.23, -0.34, 0.14, 1, '#bcb29b'));
    P.push(makePart(new THREE.CylinderGeometry(0.3, 0.38, 1.28, 10), -0.62, 1.0, -0.34, 0.14, 1, '#cec4ad'));
    P.push(makePart(new THREE.ConeGeometry(0.3, 0.56, 7), -0.6, 1.88, -0.32, 0.3, 1, '#d4cab2', 0.18, 0.22));
    // fallen drum
    P.push(makePart(new THREE.CylinderGeometry(0.3, 0.33, 1.5, 10), -0.2, 0.36, 0.86, 0.95, 1, '#c3b9a2', 0, 1.42));
    P.push(makePart(new THREE.CylinderGeometry(0.34, 0.34, 0.1, 10), 0.48, 0.62, 0.92, 0.95, 1, '#e0bd7c', 0, 1.42));
    // lintel resting on intact column, tilted into the broken side
    P.push(makePart(new THREE.BoxGeometry(1.95, 0.34, 0.84), 0.22, 3.22, -0.28, 0.07, 1, '#c8bea6', 0.07, -0.2));
    P.push(makePart(new THREE.BoxGeometry(0.7, 0.32, 0.82), -0.62, 2.22, -0.34, 0.14, 1, '#bcb29c', 0.3, 0.16));
    // tilted rune stele
    P.push(makePart(new THREE.BoxGeometry(0.66, 1.4, 0.2), -0.08, 0.87, -0.98, 0.18, 1, '#a7ae98', -0.24, 0.05));
    P.push(makePart(new THREE.BoxGeometry(1.05, 0.26, 0.66), -0.08, 0.15, -1.03, 0.18, 1, '#b5ac95'));
    P.push(makePart(new THREE.BoxGeometry(0.78, 0.12, 0.28), -0.08, 1.6, -1.0, 0.18, 1, '#e3bf7a', -0.24, 0.05));
    // mossy chunks & roots
    P.push(makePart(new THREE.BoxGeometry(0.52, 0.22, 0.44), 1.3, 0.15, 0.66, 0.5, 1, '#8d9a84', 0.1, 0.15));
    P.push(makePart(new THREE.BoxGeometry(0.46, 0.17, 0.38), 0.14, 0.11, 0.6, -0.4, 1, '#98a18a'));
    P.push(makePart(new THREE.ConeGeometry(0.14, 0.9, 5), 0.95, 0.72, -0.42, 0, 1, '#7c9a62', 0, -0.45));
    P.push(makePart(new THREE.ConeGeometry(0.12, 0.72, 5), 0.42, 0.6, -0.55, 0, 1, '#86a36b', 0.25, 0.55));

    const localMerged = mergeParts(P);
    stoneParts.push({ geometry: localMerged, matrix: baseM });

    // glowing accent embedded in the stele
    const gm = baseM.clone().multiply(composeMatrix(-0.08, 1.0, -0.86, 0, 1, 1, 1, -0.24, 0.05));
    const glyphCol = ri % 2 === 0 ? '#ffcf7a' : '#8feaff';
    coreParts.push({ geometry: new THREE.BoxGeometry(0.3, 0.62, 0.08), matrix: gm, color: new THREE.Color(glyphCol) });
    // rune plane hovering slightly proud of the stele
    const rm = baseM.clone().multiply(composeMatrix(-0.08, 1.0, -0.845, 0.18, 1, 1, 1, -0.24, 0.05));
    runeParts.push({ geometry: runeGlyphGeo, matrix: rm });
    ringItems.push({ x: ob.pos.x, z: ob.pos.z, s: 4.6 * s, rot: rng() * TAU, col: ri % 2 === 0 ? 0xffc46a : 0x7fe6ff });
    const shard = {
      x: ob.pos.x + Math.cos(yaw) * -0.08,
      y: 3.72,
      z: ob.pos.z + Math.sin(yaw) * 0.2,
      baseY: 3.72,
      phase: rng() * 6.28,
      speed: 0.55 + rng() * 0.3,
      amp: 0.14 + rng() * 0.08,
      spin: 0.5 + rng() * 0.5,
    };
    floaters.push(shard);
    propGlows.push({ x: shard.x, y: 3.7, z: shard.z, size: 3.4, color: glyphCol, phase: rng() * 6.28 });
    propPools.push({ x: ob.pos.x + Math.cos(yaw) * -0.08, z: ob.pos.z + Math.sin(yaw) * 0.2, size: 6.2, color: glyphCol });
  }

  const stoneMat = createPBRMaterial({ color: 0xffffff, roughness: 0.84, metalness: 0.05, rimColor: '#ffe8c0', rimIntensity: 0.14, rimPower: 2.5 });
  stoneMat.vertexColors = true;
  const stoneMesh = new THREE.Mesh(mergeParts(stoneParts), stoneMat);
  stoneMesh.castShadow = true;
  stoneMesh.receiveShadow = true;
  stoneMesh.name = 'ruins-stone';
  scene.add(stoneMesh);

  const coreMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const coreMesh = new THREE.Mesh(mergeParts(coreParts), coreMat);
  coreMesh.name = 'ruins-rune-cores';
  scene.add(coreMesh);

  const runeMat = new THREE.MeshBasicMaterial({ map: runeTex, color: 0xfff0c8, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  textures.push(runeTex);
  const runeMesh = new THREE.Mesh(mergeParts(runeParts), runeMat);
  runeMesh.renderOrder = 6;
  runeMesh.name = 'ruins-rune-glyphs';
  scene.add(runeMesh);

  // ground rune rings under each ruin
  const ringGeo = new THREE.PlaneGeometry(1, 1);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({ map: runeRingTex, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const ringInst = new THREE.InstancedMesh(ringGeo, ringMat, ringItems.length);
  const m = new THREE.Matrix4();
  const col = new THREE.Color();
  ringItems.forEach((it, i) => {
    m.compose(new THREE.Vector3(it.x, 0.075, it.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, it.rot, 0)), new THREE.Vector3(it.s, 1, it.s));
    ringInst.setMatrixAt(i, m);
    col.set(it.col);
    ringInst.setColorAt(i, col);
  });
  ringInst.instanceMatrix.needsUpdate = true;
  if (ringInst.instanceColor) ringInst.instanceColor.needsUpdate = true;
  ringInst.renderOrder = 3;
  ringInst.name = 'ruins-rune-rings';
  scene.add(ringInst);
  ruinRingMats.push(ringMat);
  void textures;
}

export interface FloatingItem {
  x: number;
  y: number;
  z: number;
  baseY: number;
  phase: number;
  speed: number;
  amp: number;
  spin: number;
}

let ruinRingMats: THREE.MeshBasicMaterial[] = [];

/* -------------------------------------------------------------------------------------------------
 * Arc surface helpers for the base walls
 * ----------------------------------------------------------------------------------------------- */

function arcFaceGeom(
  cx: number,
  cz: number,
  r: number,
  y0: number,
  y1: number,
  a0: number,
  a1: number,
  segs: number,
  uTile: number,
  vTile: number,
  outward: boolean,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const nrm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const sgn = outward ? 1 : -1;
  for (let i = 0; i <= segs; i++) {
    const a = a0 + (a1 - a0) * (i / segs);
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const len = (a - a0) * r;
    for (let j = 0; j < 2; j++) {
      const y = j === 0 ? y0 : y1;
      pos.push(cx + ca * r, y, cz + sa * r);
      nrm.push(ca * sgn, 0, sa * sgn);
      uv.push(len / uTile, (y - y0) / vTile);
    }
    if (i < segs) {
      const b = i * 2;
      const t = b + 1;
      const nb = (i + 1) * 2;
      const nt = nb + 1;
      if (outward) idx.push(b, t, nb, t, nt, nb);
      else idx.push(b, nb, t, t, nb, nt);
    }
  }
  return buildGeometry(pos, idx, uv, nrm);
}

function arcTopGeom(
  cx: number,
  cz: number,
  r0: number,
  r1: number,
  y: number,
  a0: number,
  a1: number,
  segs: number,
  uTile: number,
  vAcross: number,
  vStart = 0,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const nrm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const a = a0 + (a1 - a0) * (i / segs);
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const len = (a - a0) * ((r0 + r1) / 2);
    pos.push(cx + ca * r0, y, cz + sa * r0, cx + ca * r1, y, cz + sa * r1);
    nrm.push(0, 1, 0, 0, 1, 0);
    uv.push(len / uTile, vStart, len / uTile, vStart + vAcross);
    if (i < segs) {
      const b = i * 2;
      const nb = (i + 1) * 2;
      idx.push(b, nb, b + 1, b + 1, nb, nb + 1);
    }
  }
  return buildGeometry(pos, idx, uv, nrm);
}

/* -------------------------------------------------------------------------------------------------
 * Base fortifications — curved ashlar walls, merlons, pilasters, team banners, emblem discs,
 * paifang-style gates (pier, beam, plaque, glazed roof), lanterns and braziers.
 * ----------------------------------------------------------------------------------------------- */

function buildBaseFortifications(scene: THREE.Group, quality: QualityLevel, textures: THREE.Texture[]): void {
  const ashlarTex = makeAshlarTexture();
  textures.push(ashlarTex);
  const stoneParts: Record<'blue' | 'red', PartSpec[]> = { blue: [], red: [] };
  const topParts: Record<'blue' | 'red', PartSpec[]> = { blue: [], red: [] };
  const plaqueParts: Record<'blue' | 'red', { geo: THREE.BufferGeometry; matrix: THREE.Matrix4 }[]> = { blue: [], red: [] };
  const bannerCloth: Record<'blue' | 'red', { geo: THREE.BufferGeometry; matrix: THREE.Matrix4 }[]> = { blue: [], red: [] };
  const discParts: Record<'blue' | 'red', { geo: THREE.BufferGeometry; matrix: THREE.Matrix4 }[]> = { blue: [], red: [] };
  const goldParts: PartSpec[] = [];
  const coreParts: PartSpec[] = [];

  const wallTopTex: Record<'blue' | 'red', THREE.CanvasTexture> = { blue: makeWallTopTexture('blue'), red: makeWallTopTexture('red') };
  const plaqueTex: Record<'blue' | 'red', THREE.CanvasTexture> = { blue: makePlaqueTexture('blue'), red: makePlaqueTexture('red') };
  const bannerTex: Record<'blue' | 'red', THREE.CanvasTexture> = {
    blue: makeBannerTexture({ top: '#2f66c4', bottom: '#17347a', trim: '#f6d48f', accent: '#8fe8ff', emblem: 'blue' }),
    red: makeBannerTexture({ top: '#c23c32', bottom: '#6d1f1b', trim: '#ffd591', accent: '#ffb36b', emblem: 'red' }),
  };
  const discTex: Record<'blue' | 'red', THREE.CanvasTexture> = { blue: makeEmblemDiscTexture('blue'), red: makeEmblemDiscTexture('red') };
  const flagTex: Record<'blue' | 'red', THREE.CanvasTexture> = { blue: makeFlagTexture('blue'), red: makeFlagTexture('red') };
  textures.push(wallTopTex.blue, wallTopTex.red, plaqueTex.blue, plaqueTex.red, bannerTex.blue, bannerTex.red, discTex.blue, discTex.red, flagTex.blue, flagTex.red);

  const bannerGeo = makeClothGeometry(1.58, 2.2, 5, 7, 0.085, 1.3, false);
  const wallFlagGeo = makeClothGeometry(1.22, 0.88, 5, 4, 0.085, 4.2, true);
  const wallFlagParts: Record<'blue' | 'red', { geo: THREE.BufferGeometry; matrix: THREE.Matrix4 }[]> = { blue: [], red: [] };
  const plaqueGeo = new THREE.PlaneGeometry(2.56, 0.8);
  // plaque texture occupies the top 3/8 of its square canvas — crop UVs accordingly
  {
    const uv = plaqueGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 0.625 + uv.getY(i) * 0.375);
    uv.needsUpdate = true;
  }

  for (const team of ['blue', 'red'] as const) {
    const base = BASES[team];
    const bx = base.center.x;
    const bz = base.center.z;
    const art = TEAM_ART[team];
    const glowHex = art.glowHex;
    const rIn = BASE_WALL_RADIUS - 0.95;
    const rOut = BASE_WALL_RADIUS + 0.86;
    const y0 = 0.08;
    const y1 = 2.95;
    const arcs = getBaseWallSegments(team);
    const arcInfos: { a0: number; a1: number; len: number; mid: number }[] = [];

    for (const seg of arcs) {
      const a0 = Math.atan2(seg.from.z - bz, seg.from.x - bx);
      let a1 = Math.atan2(seg.to.z - bz, seg.to.x - bx);
      if (a1 <= a0 + 0.02) a1 += TAU;
      const midR = (rIn + rOut) / 2;
      const arcLen = (a1 - a0) * midR;
      arcInfos.push({ a0, a1, len: arcLen, mid: (a0 + a1) / 2 });
      const nSeg = Math.max(2, Math.ceil((a1 - a0) / 0.085));

      // body faces
      stoneParts[team].push({ geometry: arcFaceGeom(bx, bz, rOut, y0, y1, a0, a1, nSeg, 3.3, 2.7, true) });
      stoneParts[team].push({ geometry: arcFaceGeom(bx, bz, rIn, y0, y1, a0, a1, nSeg, 3.3, 2.7, false) });
      // plinth
      stoneParts[team].push({ geometry: arcFaceGeom(bx, bz, rOut + 0.17, y0, y0 + 0.56, a0, a1, nSeg, 3.3, 2.7, true) });
      stoneParts[team].push({ geometry: arcTopGeom(bx, bz, rOut - 0.04, rOut + 0.19, y0 + 0.57, a0, a1, nSeg, 3.3, 0.3) });
      // top deck
      topParts[team].push({ geometry: arcTopGeom(bx, bz, rIn + 0.05, rOut - 0.07, y1 + 0.03, a0, a1, nSeg, 1.75, 1.55) });
      // gold trim bands
      goldParts.push({ geometry: arcFaceGeom(bx, bz, rOut + 0.035, y1 - 0.34, y1 - 0.22, a0, a1, nSeg, 1, 1, true) });
      goldParts.push({ geometry: arcFaceGeom(bx, bz, rIn - 0.035, y1 - 0.34, y1 - 0.22, a0, a1, nSeg, 1, 1, false) });

      // merlons
      const merlonN = Math.max(1, Math.floor(arcLen / 1.62));
      for (let k = 0; k < merlonN; k++) {
        const frac = (k + 0.5) / merlonN;
        const a = a0 + frac * (a1 - a0);
        const r = rOut - 0.27;
        stoneParts[team].push(
          makePart(new THREE.BoxGeometry(0.92, 0.56, 0.48), bx + Math.cos(a) * r, y1 + 0.03 + 0.28, bz + Math.sin(a) * r, Math.PI / 2 - a),
        );
      }

      // pilasters
      const pCount = Math.max(1, Math.round(arcLen / 4.35));
      for (let i = 1; i <= pCount; i++) {
        const frac = i / (pCount + 1);
        if (frac * arcLen < 0.7 || (1 - frac) * arcLen < 0.7) continue;
        const a = a0 + frac * (a1 - a0);
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const ry = Math.PI / 2 - a;
        const pr = rOut + 0.25;
        stoneParts[team].push(makePart(new THREE.BoxGeometry(0.96, 2.84, 0.68), bx + ca * pr, y0 + 1.42, bz + sa * pr, ry));
        stoneParts[team].push(makePart(new THREE.BoxGeometry(1.16, 0.24, 0.88), bx + ca * pr, y1 + 0.11, bz + sa * pr, ry));
        const cap = new THREE.ConeGeometry(0.6, 0.42, 4);
        cap.rotateY(Math.PI / 4);
        stoneParts[team].push(makePart(cap, bx + ca * pr, y1 + 0.44, bz + sa * pr, ry));
        if (i % 2 === 0) {
          const gx = bx + ca * (pr + 0.42);
          const gz = bz + sa * (pr + 0.42);
          coreParts.push(makePart(new THREE.OctahedronGeometry(0.17, 0), gx, 2.36, gz, ry, 1, '#ffffff'));
          coreParts[coreParts.length - 1].color = new THREE.Color(glowHex);
          propGlows.push({ x: gx, y: 2.38, z: gz, size: 2.3, color: glowHex, phase: i * 1.3 + (team === 'blue' ? 0 : 2.1) });
          propPools.push({ x: bx + ca * (pr + 1.4), z: bz + sa * (pr + 1.4), size: 4.4, color: glowHex });
        } else {
          goldParts.push(makePart(new THREE.BoxGeometry(0.36, 0.5, 0.09), bx + ca * (pr + 0.37), 2.3, bz + sa * (pr + 0.37), ry));
          goldParts.push(makePart(new THREE.OctahedronGeometry(0.1, 0), bx + ca * (pr + 0.42), 2.3, bz + sa * (pr + 0.42), ry));
        }
        // tall flag poles with team flags on the wall top (readable from the MOBA camera)
        if (i % 3 === 0 || pCount <= 2) {
          const px = bx + ca * pr;
          const pz = bz + sa * pr;
          goldParts.push(makePart(new THREE.CylinderGeometry(0.04, 0.062, 2.35, 5), px, 4.78, pz, 0));
          goldParts.push(makePart(new THREE.SphereGeometry(0.1, 6, 5), px, 5.99, pz, 0));
          wallFlagParts[team].push({ geo: wallFlagGeo, matrix: composeMatrix(px, 5.86, pz, ry, 1, 1, 1, -0.035, 0) });
        }
      }
    }

    // ---- team banners hanging on the inner wall (visible from the base interior & MOBA camera)
    for (const arc of arcInfos) {
      const n = Math.max(1, Math.floor(arc.len / 7.4));
      for (let k = 0; k < n; k++) {
        const frac = (k + 0.5) / n;
        const a = arc.a0 + frac * (arc.a1 - arc.a0);
        const px = bx + Math.cos(a) * (rIn - 0.24);
        const pz = bz + Math.sin(a) * (rIn - 0.24);
        const ry = Math.PI / 2 - a + Math.PI;
        bannerCloth[team].push({ geo: bannerGeo, matrix: composeMatrix(px, y1 - 0.3, pz, ry, 1, 1, 1, 0.035, 0) });
        // rod + finials
        goldParts.push(makePart(new THREE.BoxGeometry(1.86, 0.09, 0.12), px, y1 - 0.34, pz, ry));
        const tx = -Math.sin(a);
        const tz = Math.cos(a);
        for (const side of [-1, 1]) {
          goldParts.push(makePart(new THREE.SphereGeometry(0.085, 6, 4), px + tx * side * 0.98, y1 - 0.33, pz + tz * side * 0.98, 0));
        }
      }
    }

    // ---- large emblem medallion on the inner face of the back wall
    const backArc = arcInfos.reduce((best, cur) => (cur.len > best.len ? cur : best), arcInfos[0]);
    const backMid = backArc.mid;
    {
      const a = backMid;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const ry = Math.PI / 2 - a + Math.PI;
      const px = bx + ca * (rIn - 0.16);
      const pz = bz + sa * (rIn - 0.16);
      const cy = 1.56;
      discParts[team].push({ geo: new THREE.PlaneGeometry(1, 1), matrix: composeMatrix(px, cy, pz, ry, 2.62, 2.62, 1) });
      const torus = new THREE.TorusGeometry(1.25, 0.09, 8, 40);
      goldParts.push({ geometry: torus, matrix: composeMatrix(px - ca * 0.05, cy, pz - sa * 0.05, ry) });
      // gold studs orbiting the medallion in its vertical plane
      const tx = -Math.sin(a);
      const tz = Math.cos(a);
      for (let k = 0; k < 8; k++) {
        const ra = (k / 8) * TAU + Math.PI / 8;
        const rx = px - ca * 0.06 + tx * Math.cos(ra) * 1.56;
        const rz = pz - sa * 0.06 + tz * Math.cos(ra) * 1.56;
        const ryv = cy + Math.sin(ra) * 1.56;
        goldParts.push({ geometry: new THREE.OctahedronGeometry(0.105, 0), matrix: composeMatrix(rx, ryv, rz, 0) });
      }
      propGlows.push({ x: px - ca * 0.5, y: cy, z: pz - sa * 0.5, size: 3.8, color: glowHex, phase: team === 'blue' ? 0.4 : 2.2 });
      propPools.push({ x: px - ca * 1.7, z: pz - sa * 1.7, size: 6.5, color: glowHex });
    }

    // ---- paifang gates at the three lane openings
    for (const g of base.gates) {
      const rdirX = Math.cos(g);
      const rdirZ = Math.sin(g);
      const pierAng = BASE_GATE_HALF_ANGLE + 0.06;
      const rPier = BASE_WALL_RADIUS - 0.05;
      const pierPts: { x: number; z: number }[] = [];
      for (const side of [-1, 1]) {
        const a = g + side * pierAng;
        const px = bx + Math.cos(a) * rPier;
        const pz = bz + Math.sin(a) * rPier;
        pierPts.push({ x: px, z: pz });
        const ryP = Math.PI / 2 - a;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        // stacked stone pier
        stoneParts[team].push(makePart(new THREE.BoxGeometry(1.26, 0.62, 1.26), px, 0.39, pz, ryP));
        stoneParts[team].push(makePart(new THREE.BoxGeometry(1.04, 0.16, 1.04), px, 0.78, pz, ryP));
        stoneParts[team].push(makePart(new THREE.BoxGeometry(0.86, 2.74, 0.86), px, 2.23, pz, ryP));
        stoneParts[team].push(makePart(new THREE.BoxGeometry(1.04, 0.22, 1.04), px, 3.66, pz, ryP));
        stoneParts[team].push(makePart(new THREE.BoxGeometry(0.86, 0.16, 0.86), px, 3.85, pz, ryP));
        // accent inlay on outer face
        topParts[team].push(makePart(new THREE.BoxGeometry(0.46, 1.15, 0.07), px + ca * 0.45, 2.0, pz + sa * 0.45, ryP));
        // brass bands
        goldParts.push(makePart(new THREE.BoxGeometry(0.97, 0.1, 0.97), px, 1.02, pz, ryP));
        goldParts.push(makePart(new THREE.BoxGeometry(0.97, 0.1, 0.97), px, 2.94, pz, ryP));
        // pier gem
        const gx = px + ca * 0.5;
        const gz = pz + sa * 0.5;
        const gem = makePart(new THREE.OctahedronGeometry(0.16, 0), gx, 3.27, gz, ryP);
        gem.color = new THREE.Color(team === 'blue' ? '#8fe8ff' : '#ffb36b');
        coreParts.push(gem);
        propGlows.push({ x: gx, y: 3.28, z: gz, size: 2.3, color: glowHex, phase: g * 2.0 + side });
        propPools.push({ x: gx + ca * 1.2, z: gz + sa * 1.2, size: 4.8, color: glowHex });
      }
      // beam between the two piers (chord across the opening)
      const dx = pierPts[1].x - pierPts[0].x;
      const dz = pierPts[1].z - pierPts[0].z;
      const chordLen = Math.hypot(dx, dz);
      const tx = dx / chordLen;
      const tz = dz / chordLen;
      const mx = (pierPts[0].x + pierPts[1].x) / 2;
      const mz = (pierPts[0].z + pierPts[1].z) / 2;
      const ryB = yawForDir(tx, tz);

      stoneParts[team].push(makePart(new THREE.BoxGeometry(chordLen + 0.95, 0.44, 0.68), mx, 4.14, mz, ryB));
      goldParts.push(makePart(new THREE.BoxGeometry(chordLen + 0.5, 0.07, 0.72), mx, 3.93, mz, ryB));
      goldParts.push(makePart(new THREE.BoxGeometry(chordLen + 1.04, 0.1, 0.74), mx, 4.37, mz, ryB));
      for (const side of [-1, 1]) {
        goldParts.push(makePart(new THREE.BoxGeometry(0.28, 0.54, 0.82), mx + tx * side * (chordLen / 2 + 0.48), 4.14, mz + tz * side * (chordLen / 2 + 0.48), ryB));
      }
      // plaques front and back
      plaqueParts[team].push({ geo: plaqueGeo, matrix: composeMatrix(mx + rdirX * 0.37, 4.17, mz + rdirZ * 0.37, Math.PI / 2 - g, 1, 1, 1) });
      plaqueParts[team].push({ geo: plaqueGeo, matrix: composeMatrix(mx - rdirX * 0.37, 4.17, mz - rdirZ * 0.37, Math.PI / 2 - g + Math.PI, 1, 1, 1) });

      // small glazed roof
      const ridgeY = 5.0;
      const roofLen = chordLen + 1.95;
      const pitch = 0.56;
      for (const side of [1, -1]) {
        const slab = new THREE.BoxGeometry(roofLen, 0.16, 1.16);
        scaleGeometryUv(slab, roofLen / 1.55, 1.45);
        const cxr = mx + rdirX * 0.49 * side;
        const czr = mz + rdirZ * 0.49 * side;
        topParts[team].push({ geometry: slab, matrix: composeMatrix(cxr, ridgeY - 0.25, czr, ryB, 1, 1, 1, pitch * side, 0) });
      }
      goldParts.push({ geometry: new THREE.BoxGeometry(chordLen + 2.25, 0.14, 0.3), matrix: composeMatrix(mx, ridgeY + 0.08, mz, ryB) });
      // upturned ridge finials
      for (const side of [-1, 1]) {
        const fx = mx + tx * side * (chordLen / 2 + 1.18);
        const fz = mz + tz * side * (chordLen / 2 + 1.18);
        goldParts.push({ geometry: new THREE.ConeGeometry(0.17, 0.86, 5), matrix: composeMatrix(fx, ridgeY + 0.28, fz, ryB, 1, 1, 1, 0, -side * 1.0) });
        goldParts.push({ geometry: new THREE.SphereGeometry(0.11, 6, 4), matrix: composeMatrix(fx - tx * side * 0.1, ridgeY + 0.02, fz - tz * side * 0.1, 0) });
      }
      // hanging team lanterns under the beam
      for (const side of [-1, 1]) {
        const lx = mx + tx * side * chordLen * 0.235;
        const lz = mz + tz * side * chordLen * 0.235;
        goldParts.push(makePart(new THREE.BoxGeometry(0.035, 0.3, 0.035), lx, 3.77, lz, 0));
        goldParts.push(makePart(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 8), lx, 3.6, lz, 0));
        goldParts.push(makePart(new THREE.CylinderGeometry(0.14, 0.14, 0.05, 8), lx, 3.3, lz, 0));
        const orb = makePart(new THREE.SphereGeometry(0.18, 8, 6), lx, 3.45, lz, 0, [0.95, 1.15, 0.95]);
        orb.color = new THREE.Color(team === 'blue' ? '#8fe8ff' : '#ffb36b');
        coreParts.push(orb);
        // tassel
        goldParts.push(makePart(new THREE.ConeGeometry(0.06, 0.26, 5), lx, 3.16, lz, 0));
        propGlows.push({ x: lx, y: 3.45, z: lz, size: 3.2, color: glowHex, phase: side * 1.7 + g });
        propPools.push({ x: lx, z: lz, size: 6.5, color: glowHex });
      }
    }

    // ---- twin braziers inside the base (flanking the back wall)
    for (const s of [-1, 1]) {
      const a = backMid + s * 0.62;
      const px = bx + Math.cos(a) * 9.25;
      const pz = bz + Math.sin(a) * 9.25;
      stoneParts[team].push(makePart(new THREE.CylinderGeometry(0.5, 0.66, 0.28, 8), px, 0.22, pz, 0, 1));
      stoneParts[team].push(makePart(new THREE.CylinderGeometry(0.2, 0.32, 0.72, 8), px, 0.72, pz, 0, 1));
      stoneParts[team].push(makePart(new THREE.CylinderGeometry(0.56, 0.3, 0.36, 10), px, 1.22, pz, 0, 1));
      const rimT = new THREE.TorusGeometry(0.55, 0.055, 6, 16);
      rimT.rotateX(Math.PI / 2);
      goldParts.push({ geometry: rimT, matrix: composeMatrix(px, 1.41, pz, 0) });
      const coal = makePart(new THREE.SphereGeometry(0.34, 8, 4), px, 1.4, pz, 0, [1, 0.42, 1]);
      coal.color = new THREE.Color('#ff8a3c');
      coreParts.push(coal);
      const flame = makePart(new THREE.ConeGeometry(0.24, 0.85, 6), px, 1.88, pz, 0.4);
      flame.color = new THREE.Color('#ffd27a');
      coreParts.push(flame);
      const flame2 = makePart(new THREE.ConeGeometry(0.13, 0.58, 5), px + 0.14, 1.8, pz - 0.1, 0.9);
      flame2.color = new THREE.Color('#ffb347');
      coreParts.push(flame2);
      propGlows.push({ x: px, y: 2.0, z: pz, size: 4.0, color: 0xffc070, phase: s * 1.4 + (team === 'blue' ? 0.3 : 2.0) });
      propPools.push({ x: px, z: pz, size: 9.0, color: 0xffa64d });
    }
  }

  // ---- build meshes
  const stoneMat = createPBRMaterial({ map: ashlarTex, color: 0xffffff, roughness: 0.86, metalness: 0.04, rimIntensity: 0.06, rimColor: '#fff0d8' });
  for (const team of ['blue', 'red'] as const) {
    const mat = stoneMat.clone();
    mat.color.set(team === 'blue' ? '#c9d4ea' : '#eccdc0');
    mat.onBeforeCompile = () => {};
    mat.customProgramCacheKey = () => `wall-stone-${team}`;
    mat.needsUpdate = true;
    const mesh = new THREE.Mesh(mergeParts(stoneParts[team]), mat);
    mesh.castShadow = quality !== 'low';
    mesh.receiveShadow = true;
    mesh.name = `base-wall-stone-${team}`;
    scene.add(mesh);

    const topMat = createPBRMaterial({ map: wallTopTex[team], roughness: 0.42, metalness: 0.25, rimIntensity: 0.2, rimColor: team === 'blue' ? '#bfe6ff' : '#ffe0b0' });
    const topMesh = new THREE.Mesh(mergeParts(topParts[team]), topMat);
    topMesh.castShadow = quality !== 'low';
    topMesh.receiveShadow = true;
    topMesh.name = `base-wall-roofs-${team}`;
    scene.add(topMesh);

    const plaqueMat = createPBRMaterial({ map: plaqueTex[team], roughness: 0.45, metalness: 0.35, rimIntensity: 0, emissive: '#ffffff', emissiveIntensity: 0.28 });
    plaqueMat.emissiveMap = plaqueTex[team];
    plaqueMat.emissive.set('#ffffff');
    plaqueMat.emissiveIntensity = 0.42;
    const plaqueMesh = new THREE.Mesh(mergeGeoLists(plaqueParts[team]), plaqueMat);
    plaqueMesh.name = `base-gate-plaques-${team}`;
    scene.add(plaqueMesh);

    const bannerMat = createPBRMaterial({ map: bannerTex[team], roughness: 0.78, metalness: 0.02, side: THREE.DoubleSide, transparent: false, rimIntensity: 0.12, rimColor: '#fff0d0' });
    bannerMat.alphaTest = 0.35;
    const bannerMesh = new THREE.Mesh(mergeGeoLists(bannerCloth[team]), bannerMat);
    bannerMesh.castShadow = quality !== 'low';
    bannerMesh.name = `base-banners-${team}`;
    scene.add(bannerMesh);

    if (wallFlagParts[team].length > 0) {
      const flagMat = createPBRMaterial({ map: flagTex[team], roughness: 0.76, metalness: 0.02, side: THREE.DoubleSide, rimIntensity: 0 });
      flagMat.alphaTest = 0.35;
      const flagMesh = new THREE.Mesh(mergeGeoLists(wallFlagParts[team]), flagMat);
      flagMesh.castShadow = quality !== 'low';
      flagMesh.name = `base-wall-flags-${team}`;
      scene.add(flagMesh);
    }

    const discMat = new THREE.MeshBasicMaterial({ map: discTex[team], transparent: true, alphaTest: 0.08, toneMapped: false, side: THREE.DoubleSide });
    const discMesh = new THREE.Mesh(mergeGeoLists(discParts[team]), discMat);
    discMesh.renderOrder = 5;
    discMesh.name = `base-emblem-${team}`;
    scene.add(discMesh);
  }
  const goldMat = createPBRMaterial({ color: '#efc981', roughness: 0.3, metalness: 0.88, rimIntensity: 0.35, rimColor: '#fff2c8', emissive: '#2e1f08', emissiveIntensity: 0.35 });
  const goldMesh = new THREE.Mesh(mergeParts(goldParts), goldMat);
  goldMesh.castShadow = quality !== 'low';
  goldMesh.name = 'base-gold-trim';
  scene.add(goldMesh);

  const coreMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const coreMesh = new THREE.Mesh(mergeParts(coreParts), coreMat);
  coreMesh.name = 'base-lantern-cores';
  scene.add(coreMesh);
}

/* -------------------------------------------------------------------------------------------------
 * Camp ownership flags
 * ----------------------------------------------------------------------------------------------- */

function buildCampFlags(scene: THREE.Group, textures: THREE.Texture[]): void {
  const flagTextures: Record<'blue' | 'red', THREE.CanvasTexture> = { blue: makeFlagTexture('blue'), red: makeFlagTexture('red') };
  textures.push(flagTextures.blue, flagTextures.red);
  const clothGeo = makeClothGeometry(1.14, 0.82, 5, 4, 0.08, 2.2, true);
  const woodParts: PartSpec[] = [];
  const goldParts: PartSpec[] = [];
  const flagParts: Record<'blue' | 'red', { geo: THREE.BufferGeometry; matrix: THREE.Matrix4 }[]> = { blue: [], red: [] };
  const rng = mulberry32(0xf1a6);
  const camps = CAMP_DEFS.filter((c) => !c.isBoss);
  for (let ci = 0; ci < camps.length; ci++) {
    const camp = camps[ci];
    const team = camp.team === 'red' ? 'red' : 'blue';
    // flag stands opposite the nearest lane
    let best = Infinity;
    let bp = { x: camp.pos.x, z: camp.pos.z };
    for (const lane of Object.values(LANES)) {
      const np = nearestPointOnPolyline(camp.pos, lane.path);
      if (np.distance < best) {
        best = np.distance;
        bp = np.point;
      }
    }
    const laneAng = Math.atan2(bp.z - camp.pos.z, bp.x - camp.pos.x);
    const a = laneAng + Math.PI + (rng() - 0.5) * 0.45;
    const rr = 4.62;
    const px = camp.pos.x + Math.cos(a) * rr;
    const pz = camp.pos.z + Math.sin(a) * rr;
    // small stone footing + wooden pole
    woodParts.push(makePart(new THREE.CylinderGeometry(0.2, 0.27, 0.22, 8), px, 0.11, pz, 0, 1, '#a59c8a'));
    woodParts.push(makePart(new THREE.CylinderGeometry(0.052, 0.075, 2.55, 6), px, 1.38, pz, 0, 1, '#6f5338'));
    goldParts.push(makePart(new THREE.SphereGeometry(0.09, 6, 5), px, 2.7, pz, 0));
    goldParts.push(makePart(new THREE.CylinderGeometry(0.085, 0.085, 0.07, 6), px, 2.59, pz, 0));
    // flag faces outward from the camp
    const yaw = Math.PI / 2 - a;
    flagParts[team].push({ geo: clothGeo, matrix: composeMatrix(px, 2.42, pz, yaw, 1, 1, 1, -0.03, 0) });
    propPools.push({ x: px, z: pz, size: 3.6, color: team === 'blue' ? 0x5fc8ff : 0xff8a5c });
  }
  const woodMat = createPBRMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.02, rimIntensity: 0 });
  woodMat.vertexColors = true;
  const woodMesh = new THREE.Mesh(mergeParts(woodParts), woodMat);
  woodMesh.castShadow = true;
  woodMesh.receiveShadow = true;
  woodMesh.name = 'camp-flag-poles';
  scene.add(woodMesh);
  const goldMat = createPBRMaterial({ color: '#eac37c', roughness: 0.32, metalness: 0.86, rimIntensity: 0.3, rimColor: '#fff0c8' });
  const goldMesh = new THREE.Mesh(mergeParts(goldParts), goldMat);
  goldMesh.name = 'camp-flag-finials';
  scene.add(goldMesh);
  for (const team of ['blue', 'red'] as const) {
    if (flagParts[team].length === 0) continue;
    const mat = createPBRMaterial({ map: flagTextures[team], roughness: 0.76, metalness: 0.02, side: THREE.DoubleSide, rimIntensity: 0.1 });
    mat.alphaTest = 0.35;
    const mesh = new THREE.Mesh(mergeGeoLists(flagParts[team]), mat);
    mesh.castShadow = true;
    mesh.name = `camp-flags-${team}`;
    scene.add(mesh);
  }
}

/* -------------------------------------------------------------------------------------------------
 * Boss pit shrines — obelisks with glowing orbs, broken pillars, banners, floating shards
 * ----------------------------------------------------------------------------------------------- */

function buildBossProps(
  scene: THREE.Group,
  quality: QualityLevel,
  textures: THREE.Texture[],
  updaters: ((dt: number, time: number) => void)[],
): void {
  const stoneParts: PartSpec[] = [];
  const coreParts: PartSpec[] = [];
  const goldParts: PartSpec[] = [];
  const woodParts: PartSpec[] = [];
  const bannerTex: Record<'overlord' | 'tyrant', THREE.CanvasTexture> = {
    overlord: makeBannerTexture({ top: '#3d2f94', bottom: '#1b144a', trim: '#d9c8ff', accent: '#77e6ff', emblem: 'overlord' }),
    tyrant: makeBannerTexture({ top: '#932c1c', bottom: '#3e120d', trim: '#ffd58f', accent: '#ffb347', emblem: 'tyrant' }),
  };
  textures.push(bannerTex.overlord, bannerTex.tyrant);
  const bannerGeo = makeClothGeometry(1.55, 2.55, 5, 7, 0.09, 3.1, false);
  const bannerParts: Record<'overlord' | 'tyrant', { geo: THREE.BufferGeometry; matrix: THREE.Matrix4 }[]> = { overlord: [], tyrant: [] };
  const rng = mulberry32(0xb055);

  for (const pit of BOSS_PITS) {
    const theme = BOSS_THEMES[pit.id];
    const { x, z } = pit.pos;
    const stoneDark = pit.id === 'overlord' ? '#5d5f86' : '#7a5a50';
    const stoneLight = pit.id === 'overlord' ? '#8789b4' : '#a67b68';
    const stoneMid = pit.id === 'overlord' ? '#6f719c' : '#8e6a5c';
    // ---- four obelisks at the cardinal points
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU;
      const rr = 10.4;
      const px = x + Math.cos(a) * rr;
      const pz = z + Math.sin(a) * rr;
      const ry = -a;
      stoneParts.push(makePart(new THREE.BoxGeometry(1.38, 0.5, 1.38), px, 0.25, pz, ry, 1, stoneDark));
      stoneParts.push(makePart(new THREE.BoxGeometry(1.12, 0.2, 1.12), px, 0.6, pz, ry, 1, stoneMid));
      const shaft = new THREE.CylinderGeometry(0.35, 0.6, 2.7, 4, 1);
      shaft.rotateY(Math.PI / 4);
      stoneParts.push({ geometry: shaft, matrix: composeMatrix(px, 2.05, pz, ry), color: new THREE.Color(stoneLight) });
      stoneParts.push(makePart(new THREE.BoxGeometry(0.92, 0.22, 0.92), px, 3.46, pz, ry, 1, stoneMid));
      const cap = new THREE.ConeGeometry(0.46, 0.36, 4);
      cap.rotateY(Math.PI / 4);
      stoneParts.push({ geometry: cap, matrix: composeMatrix(px, 3.77, pz, ry), color: new THREE.Color(stoneDark) });
      // glowing band + orb
      const band = new THREE.CylinderGeometry(0.56, 0.58, 0.11, 4);
      band.rotateY(Math.PI / 4);
      goldParts.push({ geometry: band, matrix: composeMatrix(px, 3.3, pz, ry) });
      const orb = makePart(new THREE.OctahedronGeometry(0.3, 0), px, 4.2, pz, ry, [1, 1.25, 1]);
      orb.color = new THREE.Color(theme.cssGlow);
      coreParts.push(orb);
      propGlows.push({ x: px, y: 4.2, z: pz, size: 5.6, color: theme.glow, phase: k * 1.57 + (pit.id === 'overlord' ? 0.3 : 1.9) });
      propPools.push({ x: px, z: pz, size: 8.0, color: theme.pool });
    }
    // ---- eight weathered pillars (some broken) between the gates
    const pillarAngles = [18, 72, 108, 162, 198, 252, 288, 342];
    for (let i = 0; i < pillarAngles.length; i++) {
      const a = (pillarAngles[i] * Math.PI) / 180;
      const rr = 10.05 + (i % 2) * 0.25;
      const px = x + Math.cos(a) * rr;
      const pz = z + Math.sin(a) * rr;
      const broken = i % 2 === 1;
      const h = broken ? 1.1 + hash2(i, 3, 17) * 0.55 : 1.95 + hash2(i, 5, 23) * 0.5;
      const ry = rng() * TAU;
      const tiltX = (rng() - 0.5) * 0.16;
      const tiltZ = (rng() - 0.5) * 0.16;
      stoneParts.push(makePart(new THREE.BoxGeometry(0.98, 0.34, 0.98), px, 0.17, pz, ry, 1, stoneDark));
      stoneParts.push({ geometry: new THREE.CylinderGeometry(0.3, 0.43, h, 7), matrix: composeMatrix(px, 0.34 + h / 2, pz, ry, 1, 1, 1, tiltX, tiltZ), color: new THREE.Color(i % 3 === 0 ? stoneLight : stoneMid) });
      if (broken) {
        const tip = new THREE.ConeGeometry(0.31, 0.46, 6);
        stoneParts.push({ geometry: tip, matrix: composeMatrix(px + tiltZ * 0.5, 0.34 + h + 0.14, pz - tiltX * 0.5, ry + 0.4, 1, 1, 1, tiltX + 0.2, tiltZ + 0.15), color: new THREE.Color(stoneLight) });
      } else {
        stoneParts.push({ geometry: new THREE.BoxGeometry(0.88, 0.2, 0.88), matrix: composeMatrix(px, 0.34 + h + 0.1, pz, ry), color: new THREE.Color(stoneDark) });
        const py = new THREE.ConeGeometry(0.48, 0.32, 4);
        py.rotateY(Math.PI / 4);
        stoneParts.push({ geometry: py, matrix: composeMatrix(px, 0.34 + h + 0.36, pz, ry), color: new THREE.Color(stoneMid) });
      }
      // glowing rune bar on the outward face
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const gx = px + ca * (0.32 + 0.04);
      const gz = pz + sa * (0.32 + 0.04);
      const bar = makePart(new THREE.BoxGeometry(0.15, broken ? 0.42 : 0.66, 0.06), gx, broken ? 0.82 : 1.25, gz, Math.PI / 2 - a);
      bar.color = new THREE.Color(i % 2 === 0 ? theme.cssSecondary : theme.cssGlow);
      coreParts.push(bar);
      if (!broken) {
        propGlows.push({ x: px, y: 0.34 + h + 0.42, z: pz, size: 2.2, color: theme.glow, phase: i * 0.9 });
      }
    }
    // ---- two tall theme banners
    for (const a of [0.35, Math.PI + 0.35]) {
      const rr = 11.65;
      const px = x + Math.cos(a) * rr;
      const pz = z + Math.sin(a) * rr;
      woodParts.push(makePart(new THREE.CylinderGeometry(0.24, 0.32, 0.3, 8), px, 0.15, pz, 0, 1, '#5c5750'));
      woodParts.push(makePart(new THREE.CylinderGeometry(0.065, 0.095, 4.95, 6), px, 2.6, pz, 0, 1, '#4e3828'));
      goldParts.push(makePart(new THREE.SphereGeometry(0.12, 6, 5), px, 5.12, pz, 0));
      const yaw = Math.PI / 2 - a;
      bannerParts[pit.id].push({ geo: bannerGeo, matrix: composeMatrix(px + Math.cos(a) * 0.16, 4.9, pz + Math.sin(a) * 0.16, yaw, 1, 1, 1, -0.035, 0) });
      const tx = -Math.sin(a);
      const tz = Math.cos(a);
      goldParts.push(makePart(new THREE.BoxGeometry(1.84, 0.09, 0.12), px + Math.cos(a) * 0.16, 4.93, pz + Math.sin(a) * 0.16, yaw));
      for (const side of [-1, 1]) {
        goldParts.push(makePart(new THREE.SphereGeometry(0.08, 6, 4), px + Math.cos(a) * 0.16 + tx * side * 0.98, 4.94, pz + Math.sin(a) * 0.16 + tz * side * 0.98, 0));
      }
    }
    // ---- floating shards orbiting the pit rim (animated)
    {
      const count = quality === 'low' ? 7 : 12;
      const shardGeos = new THREE.OctahedronGeometry(1, 0);
      const shardMat = createPBRMaterial({
        color: theme.cssGlow,
        emissive: theme.primary,
        emissiveIntensity: 1.0,
        roughness: 0.28,
        metalness: 0.3,
        flatShading: true,
        rimColor: theme.cssSecondary,
        rimIntensity: 0.6,
      });
      const inst = new THREE.InstancedMesh(shardGeos, shardMat, count);
      const items: { angle: number; radius: number; y: number; speed: number; phase: number; sx: number; sy: number; sz: number; rx: number; rz: number; spin: number }[] = [];
      for (let i = 0; i < count; i++) {
        const ang = rng() * TAU;
        items.push({
          angle: ang,
          radius: 8.6 + rng() * 2.6,
          y: 1.7 + rng() * 2.8,
          speed: (0.12 + rng() * 0.14) * (pit.id === 'overlord' ? 1 : -1),
          phase: rng() * TAU,
          sx: 0.16 + rng() * 0.22,
          sy: 0.22 + rng() * 0.34,
          sz: 0.13 + rng() * 0.16,
          rx: rng() * TAU,
          rz: rng() * TAU,
          spin: 0.4 + rng() * 0.8,
        });
      }
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const e = new THREE.Euler();
      const p = new THREE.Vector3();
      const s = new THREE.Vector3();
      const apply = (time: number): void => {
        for (let i = 0; i < count; i++) {
          const it = items[i];
          const ang = it.angle + it.speed * time;
          p.set(x + Math.cos(ang) * it.radius, it.y + Math.sin(time * 0.9 + it.phase) * 0.35, z + Math.sin(ang) * it.radius);
          e.set(it.rx + time * it.spin * 0.6, ang * 2 + time * it.spin, it.rz + time * it.spin * 0.4);
          q.setFromEuler(e);
          s.set(it.sx, it.sy, it.sz);
          m.compose(p, q, s);
          inst.setMatrixAt(i, m);
        }
        inst.instanceMatrix.needsUpdate = true;
      };
      apply(0);
      inst.frustumCulled = false;
      inst.name = `boss-shards-${pit.id}`;
      scene.add(inst);
      updaters.push((_dt, time) => apply(time));
    }
  }

  const stoneMat = createPBRMaterial({ color: 0xffffff, roughness: 0.84, metalness: 0.05, rimColor: '#ffe8d0', rimIntensity: 0.14, rimPower: 2.5 });
  stoneMat.vertexColors = true;
  const stoneMesh = new THREE.Mesh(mergeParts(stoneParts), stoneMat);
  stoneMesh.castShadow = quality !== 'low';
  stoneMesh.receiveShadow = true;
  stoneMesh.name = 'boss-shrine-stone';
  scene.add(stoneMesh);

  const woodMat = createPBRMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.02, rimIntensity: 0 });
  woodMat.vertexColors = true;
  const woodMesh = new THREE.Mesh(mergeParts(woodParts), woodMat);
  woodMesh.castShadow = quality !== 'low';
  woodMesh.name = 'boss-banner-poles';
  scene.add(woodMesh);

  const goldMat = createPBRMaterial({ color: '#e9c27b', roughness: 0.3, metalness: 0.88, rimIntensity: 0.35, rimColor: '#fff2c8', emissive: '#2e1f08', emissiveIntensity: 0.3 });
  const goldMesh = new THREE.Mesh(mergeParts(goldParts), goldMat);
  goldMesh.castShadow = quality !== 'low';
  goldMesh.name = 'boss-shrine-brass';
  scene.add(goldMesh);

  const coreMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const coreMesh = new THREE.Mesh(mergeParts(coreParts), coreMat);
  coreMesh.name = 'boss-shrine-orbs';
  scene.add(coreMesh);

  for (const id of ['overlord', 'tyrant'] as const) {
    if (bannerParts[id].length === 0) continue;
    const mat = createPBRMaterial({ map: bannerTex[id], roughness: 0.78, metalness: 0.02, side: THREE.DoubleSide, rimIntensity: 0.12, rimColor: '#ffe8ff' });
    mat.alphaTest = 0.35;
    const mesh = new THREE.Mesh(mergeGeoLists(bannerParts[id]), mat);
    mesh.castShadow = quality !== 'low';
    mesh.name = `boss-banners-${id}`;
    scene.add(mesh);
  }
}

/* -------------------------------------------------------------------------------------------------
 * Lane-side stone lanterns (instanced): warm light pools + halo sprites + emissive cores.
 * ----------------------------------------------------------------------------------------------- */

function buildLaneLanterns(scene: THREE.Group, quality: QualityLevel): void {
  const placed: { x: number; z: number }[] = [];
  const laneList = Object.values(LANES);
  for (let li = 0; li < laneList.length; li++) {
    const path = laneList[li].path;
    let segIdx = 0;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i];
      const b = path[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 1) continue;
      const dx = (b.x - a.x) / len;
      const dz = (b.z - a.z) / len;
      const nx = -dz;
      const nz = dx;
      const n = Math.max(1, Math.floor(len / 18));
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        const side = (k + segIdx + li) % 2 === 0 ? 1 : -1;
        const px = a.x + (b.x - a.x) * t + nx * side * 5.15;
        const pz = a.z + (b.z - a.z) * t + nz * side * 5.15;
        if (Math.abs(px) > 75 || Math.abs(pz) > 75) continue;
        if (nearBase(px, pz, 3.4)) continue;
        if (distToLaneAny(px, pz) < 4.3) continue;
        if (onBridgeZone(px, pz, 2.2)) continue;
        if (nearBossPit(px, pz, 3.2)) continue;
        let bad = false;
        for (const c of CAMP_DEFS) if (Math.hypot(px - c.pos.x, pz - c.pos.z) < 5.7) bad = true;
        for (const tDef of TOWER_DEFS) if (Math.hypot(px - tDef.pos.x, pz - tDef.pos.z) < 5.0) bad = true;
        for (const ob of OBSTACLES) if (Math.hypot(px - ob.pos.x, pz - ob.pos.z) < ob.radius + 1.5) bad = true;
        for (const p of placed) if (Math.hypot(px - p.x, pz - p.z) < 6.5) bad = true;
        if (bad) continue;
        placed.push({ x: px, z: pz });
        propGlows.push({ x: px, y: 1.68, z: pz, size: 2.7, color: 0xffcf82, phase: px * 0.31 + pz * 0.17 });
        propPools.push({ x: px, z: pz, size: 5.0, color: 0xffb65c });
      }
      segIdx++;
    }
  }
  if (placed.length === 0) return;

  // stone lantern geometry (local, base at origin)
  const P: PartSpec[] = [];
  const st = '#b3a992';
  const stLight = '#d5cab2';
  const stDark = '#6c7872';
  P.push(makePart(new THREE.BoxGeometry(0.62, 0.2, 0.62), 0, 0.1, 0, 0, 1, st));
  P.push(makePart(new THREE.BoxGeometry(0.46, 0.16, 0.46), 0, 0.28, 0, 0, 1, stLight));
  P.push(makePart(new THREE.CylinderGeometry(0.1, 0.15, 1.0, 6), 0, 0.86, 0, 0, 1, st));
  P.push(makePart(new THREE.BoxGeometry(0.58, 0.1, 0.58), 0, 1.41, 0, 0, 1, stLight));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      P.push(makePart(new THREE.BoxGeometry(0.055, 0.42, 0.055), sx * 0.17, 1.67, sz * 0.17, 0, 1, '#7c7568'));
    }
  }
  P.push(makePart(new THREE.BoxGeometry(0.62, 0.06, 0.62), 0, 1.9, 0, 0, 1, stDark));
  const roof = new THREE.ConeGeometry(0.62, 0.36, 4);
  roof.rotateY(Math.PI / 4);
  P.push({ geometry: roof, matrix: composeMatrix(0, 2.1, 0, 0), color: new THREE.Color(stDark) });
  P.push(makePart(new THREE.SphereGeometry(0.075, 6, 4), 0, 2.32, 0, 0, 1, '#f0cd86'));
  const stoneGeo = mergeParts(P);
  const stoneMat = createPBRMaterial({ color: 0xffffff, roughness: 0.84, metalness: 0.04, rimIntensity: 0.08, rimColor: '#ffe8c0' });
  stoneMat.vertexColors = true;
  const coreGeo = new THREE.BoxGeometry(0.32, 0.38, 0.32);
  const coreMat = new THREE.MeshBasicMaterial({ color: '#ffe1a6', toneMapped: false });
  const cast = quality !== 'low';
  const instStone = new THREE.InstancedMesh(stoneGeo, stoneMat, placed.length);
  const instCore = new THREE.InstancedMesh(coreGeo, coreMat, placed.length);
  const m = new THREE.Matrix4();
  placed.forEach((p, i) => {
    const rot = hash2(i, 3, 9) * 0.25 - 0.125;
    const sc = 0.92 + hash2(i, 7, 11) * 0.22;
    m.compose(new THREE.Vector3(p.x, 0.02, p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot, 0)), new THREE.Vector3(sc, sc, sc));
    instStone.setMatrixAt(i, m);
    m.makeTranslation(p.x, 1.67 * sc + 0.02, p.z);
    m.scale(new THREE.Vector3(sc, sc, sc));
    instCore.setMatrixAt(i, m);
  });
  instStone.instanceMatrix.needsUpdate = true;
  instCore.instanceMatrix.needsUpdate = true;
  instStone.castShadow = cast;
  instStone.receiveShadow = true;
  instStone.name = 'lane-lanterns-stone';
  instCore.name = 'lane-lanterns-cores';
  scene.add(instStone, instCore);
}

/* -------------------------------------------------------------------------------------------------
 * Ambient particles — drifting spirit motes & falling petals (single-draw instanced billboards)
 * ----------------------------------------------------------------------------------------------- */

const MOTE_VERT = `
uniform float uTime;
attribute float aPhase;
attribute float aAmp;
varying vec2 vUvP;
varying vec3 vColorP;
varying float vTw;
void main() {
  vec3 base = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float size = length(instanceMatrix[0].xyz);
  float ph = aPhase;
  float t = uTime * (0.55 + 0.35 * fract(ph * 1.37));
  vec3 p = base;
  p.x += sin(t * 1.3 + ph * 6.283) * aAmp + sin(t * 0.7 + ph * 17.0) * aAmp * 0.4;
  p.z += cos(t * 1.05 + ph * 5.1) * aAmp * 0.9;
  p.y += sin(t * 1.8 + ph * 9.4) * 0.55;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  mv.xy += position.xy * size;
  gl_Position = projectionMatrix * mv;
  vUvP = uv;
  vColorP = instanceColor;
  float tw = 0.5 + 0.5 * sin(uTime * (1.5 + fract(ph * 3.1) * 1.8) + ph * 23.0);
  vTw = 0.3 + 0.7 * smoothstep(-0.15, 0.9, tw);
}
`;

const MOTE_FRAG = `
varying vec2 vUvP;
varying vec3 vColorP;
varying float vTw;
void main() {
  float d = length(vUvP - 0.5) * 2.0;
  float core = smoothstep(0.3, 0.0, d);
  float halo = pow(smoothstep(1.0, 0.0, d), 2.3);
  vec3 col = vColorP * (core * 1.5 + halo * 0.55);
  float a = clamp(core + halo * 0.55, 0.0, 1.0) * vTw;
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}
`;

const PETAL_VERT = `
uniform float uTime;
attribute float aPhase;
attribute float aSpeed;
attribute float aSpin;
varying vec2 vUvP;
varying vec3 vColorP;
varying float vFade;
void main() {
  vec3 base = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float size = length(instanceMatrix[0].xyz);
  float cyc = fract(aPhase + uTime * aSpeed);
  vec3 p = base;
  p.y = base.y + 4.8 - cyc * 5.6;
  p.x += sin(cyc * 9.0 + aPhase * 31.0) * 1.6 + cyc * 2.6;
  p.z += cos(cyc * 7.0 + aPhase * 17.0) * 1.2 + cyc * 0.9;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float ang = aSpin * uTime + aPhase * 30.0 + cyc * 6.5;
  float ca = cos(ang);
  float sa = sin(ang);
  vec2 local = position.xy * vec2(size, size * 0.62);
  local = vec2(ca * local.x - sa * local.y, sa * local.x + ca * local.y);
  mv.xy += local;
  gl_Position = projectionMatrix * mv;
  vUvP = uv;
  vColorP = instanceColor;
  vFade = smoothstep(0.0, 0.07, cyc) * (1.0 - smoothstep(0.84, 1.0, cyc));
}
`;

const PETAL_FRAG = `
uniform sampler2D uMap;
varying vec2 vUvP;
varying vec3 vColorP;
varying float vFade;
void main() {
  vec4 tex = texture2D(uMap, vUvP);
  vec3 col = vColorP * (0.5 + 0.65 * tex.r);
  float a = tex.a * vFade * 0.92;
  if (a < 0.02) discard;
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}
`;

interface ParticleSystem {
  update(time: number): void;
  dispose(): void;
}

function buildParticles(scene: THREE.Group, quality: QualityLevel): ParticleSystem[] {
  const preset = QUALITY_PRESETS[quality];
  const systems: ParticleSystem[] = [];
  const rng = mulberry32(0xfa11);

  // ---------- spirit motes / fireflies
  {
    const count = Math.max(20, Math.round(150 * preset.particles));
    const colors = [0xffe08a, 0xfff3c2, 0x8ff2ff, 0xc4ff9e, 0xffb6e0, 0xa8d8ff];
    const geo = new THREE.PlaneGeometry(1, 1);
    const phases = new Float32Array(count);
    const amps = new Float32Array(count);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: MOTE_VERT,
      fragmentShader: MOTE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const col = new THREE.Color();
    const campPts = CAMP_DEFS.map((c) => c.pos).concat(OBSTACLES.filter((o) => o.kind === 'ruin').map((o) => o.pos));
    for (let i = 0; i < count; i++) {
      let x: number;
      let z: number;
      const roll = rng();
      if (roll < 0.42) {
        const sPos = -78 + rng() * 156;
        const w = riverHalfWidth(sPos);
        const pt = riverPoint(sPos, (rng() * 2 - 1) * (w + 2.6));
        x = pt.x;
        z = pt.z;
      } else if (roll < 0.68 && campPts.length > 0) {
        const cp = campPts[Math.floor(rng() * campPts.length)];
        const a = rng() * TAU;
        const rr = 2 + rng() * 6.5;
        x = cp.x + Math.cos(a) * rr;
        z = cp.z + Math.sin(a) * rr;
      } else {
        x = -74 + rng() * 148;
        z = -74 + rng() * 148;
      }
      x = clamp(x, -82, 82);
      z = clamp(z, -82, 82);
      const y = 0.5 + rng() * 3.2 + (Math.max(Math.abs(x), Math.abs(z)) > 78 ? 1.0 : 0);
      const size = 0.26 + rng() * 0.42;
      p.set(x, y, z);
      s.set(size, size, size);
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
      col.set(colors[Math.floor(rng() * colors.length)]);
      mesh.setColorAt(i, col);
      phases[i] = rng();
      amps[i] = 0.7 + rng() * 1.5;
    }
    geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
    geo.setAttribute('aAmp', new THREE.InstancedBufferAttribute(amps, 1));
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.renderOrder = 13;
    mesh.name = 'spirit-motes';
    scene.add(mesh);
    systems.push({
      update(time) {
        mat.uniforms.uTime.value = time;
      },
      dispose() {
        geo.dispose();
        mat.dispose();
      },
    });
  }

  // ---------- drifting petals / leaves
  {
    const count = Math.max(10, Math.round(86 * preset.particles));
    const petalTex = makePetalTexture();
    const colors = [0xff9fc0, 0xffc4d6, 0xffd36b, 0xffb05c, 0xc8e884, 0xffe9a8];
    const geo = new THREE.PlaneGeometry(1, 1);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);
    const spins = new Float32Array(count);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uMap: { value: petalTex } },
      vertexShader: PETAL_VERT,
      fragmentShader: PETAL_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const col = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const x = -78 + rng() * 156;
      const z = -78 + rng() * 156;
      const y = 1.4 + rng() * 2.4;
      const size = 0.3 + rng() * 0.28;
      p.set(x, y, z);
      s.set(size, size, size);
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
      col.set(colors[Math.floor(rng() * colors.length)]);
      mesh.setColorAt(i, col);
      phases[i] = rng();
      speeds[i] = 0.045 + rng() * 0.045;
      spins[i] = (rng() - 0.5) * 2.4;
    }
    geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
    geo.setAttribute('aSpeed', new THREE.InstancedBufferAttribute(speeds, 1));
    geo.setAttribute('aSpin', new THREE.InstancedBufferAttribute(spins, 1));
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.renderOrder = 11;
    mesh.name = 'drift-petals';
    scene.add(mesh);
    systems.push({
      update(time) {
        mat.uniforms.uTime.value = time;
      },
      dispose() {
        geo.dispose();
        mat.dispose();
        petalTex.dispose();
      },
    });
  }
  return systems;
}

/* -------------------------------------------------------------------------------------------------
 * Public props layer
 * ----------------------------------------------------------------------------------------------- */

export function createPropsLayer(quality: QualityLevel): WorldLayer {
  propGlows = [];
  propPools = [];
  ruinRingMats = [];
  const group = new THREE.Group();
  group.name = 'world-props-layer';
  const textures: THREE.Texture[] = [];
  const updaters: ((dt: number, time: number) => void)[] = [];
  const floaters: FloatingItem[] = [];
  const rng = mulberry32(0x5eed77);

  // 1) instanced vegetation & rocks
  buildTrees(group, quality);
  buildShrubs(group, quality, rng);
  buildGroundCover(group, quality, rng);
  buildRocks(group, quality, rng);

  // 2) ruins
  const runeRingTex = makeRuneRingTexture();
  textures.push(runeRingTex);
  buildRuins(group, textures, runeRingTex, floaters);

  // 3) base walls, paifang gates, banners, braziers
  buildBaseFortifications(group, quality, textures);

  // 4) camp flags
  buildCampFlags(group, textures);

  // 5) boss shrines
  buildBossProps(group, quality, textures, updaters);

  // 6) lane stone lanterns
  buildLaneLanterns(group, quality);

  // 7) floating ruin shards (per-ruin bobbing octahedra)
  if (floaters.length > 0) {
    const shardGeo = new THREE.OctahedronGeometry(0.17, 0);
    const shardMatA = createPBRMaterial({ color: '#fff0cc', emissive: '#ffc46a', emissiveIntensity: 0.9, roughness: 0.28, metalness: 0.3, flatShading: true, rimColor: '#ffe2a8', rimIntensity: 0.6 });
    const shardMatB = createPBRMaterial({ color: '#dff6ff', emissive: '#6fe0ff', emissiveIntensity: 0.9, roughness: 0.28, metalness: 0.3, flatShading: true, rimColor: '#c4f4ff', rimIntensity: 0.6 });
    const meshes: THREE.Mesh[] = [];
    floaters.forEach((fl, i) => {
      const mesh = new THREE.Mesh(shardGeo, i % 2 === 0 ? shardMatA : shardMatB);
      mesh.position.set(fl.x, fl.baseY, fl.z);
      mesh.scale.set(1, 1.45, 1);
      mesh.name = `ruin-shard-${i}`;
      group.add(mesh);
      meshes.push(mesh);
    });
    updaters.push((dt, time) => {
      for (let i = 0; i < floaters.length; i++) {
        const fl = floaters[i];
        const mesh = meshes[i];
        mesh.position.y = fl.baseY + Math.sin(time * fl.speed + fl.phase) * fl.amp;
        mesh.rotation.y += dt * fl.spin;
        mesh.rotation.x = Math.sin(time * 0.4 + fl.phase) * 0.25;
      }
    });
  }

  // 8) additive halo sprites + ground light pools
  const glow = new GlowBatch();
  for (const g of propGlows) glow.add(g.x, g.y, g.z, g.size, g.color, g.phase);
  const glowMesh = glow.build(0.7);
  if (glowMesh) group.add(glowMesh);
  const pools = new LightPoolBatch();
  for (const p of propPools) pools.add(p.x, p.z, p.size, p.color);
  const poolMesh = pools.build(0.22);
  if (poolMesh) group.add(poolMesh);

  // 9) ambient particles
  const particles = buildParticles(group, quality);

  const update = (dt: number, time: number): void => {
    windUniform.value = time;
    glow.update(time);
    pools.update(time);
    for (let i = 0; i < ruinRingMats.length; i++) {
      ruinRingMats[i].opacity = 0.44 + 0.2 * Math.sin(time * 1.7 + i * 1.3);
    }
    for (const fn of updaters) fn(dt, time);
    for (const ps of particles) ps.update(time);
  };

  const dispose = (): void => {
    disposeObject3D(group);
    glow.dispose();
    pools.dispose();
    for (const ps of particles) ps.dispose();
    for (const t of textures) {
      try {
        t.dispose();
      } catch {
        /* already disposed */
      }
    }
  };

  return { group, update, dispose };
}
