/**
 * scripts/portraits.js — reproducible hero portrait renderer (render harness page).
 *
 * Driven by scripts/render-hero-portraits.mjs through Playwright. It loads the
 * project's OWN 3D hero models through the public factory
 *   createHeroModel(heroId, 'blue')   (src/game/render/models/heroes.ts)
 * settles the idle pose, frames a head-and-shoulders portrait, renders it with
 * three.js (hardware WebGL, ACES tone mapping, PBR + IBL, 3-point lighting and
 * self-shadowing) and composites a transparent 1024² portrait:
 *
 *   hero-coloured soft backlight (feathered to alpha 0, never an opaque bg)
 *   + colour-matched silhouette rim halo
 *   + the WebGL model render
 *   + a light halation pass for jewellery / metal / eyes
 *
 * Exports: 512² RGBA PNG (debug) and 256² RGBA WebP (shipped asset), plus the
 * HTML contact sheet that previews the shipped WebPs inside circular `.ava`
 * style frames at 140 / 88 / 56 / 44 / 34 / 26 px.
 *
 * Nothing here touches production code: it only imports it.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createHeroModel } from '../src/game/render/models/heroes.ts';
import { HEROES, HERO_IDS } from '../src/game/data/heroes.ts';

const RENDER_SIZE = 1024;
const DEBUG_SIZE = 512;
const EXPORT_SIZE = 256;
const TAU = Math.PI * 2;
const Y_AXIS = new THREE.Vector3(0, 1, 0);

/* ------------------------------------------------------------------ */
/* Per-hero art direction                                              */
/* ------------------------------------------------------------------ */

/** Head sphere centre above the `head` rig joint (model units), from hero builders. */
const FACE_OFFSET_Y = {
  arthur: 0.21,
  houyi: 0.2,
  daji: 0.18,
  hanxin: 0.21,
  caiwenji: 0.18,
  lianpo: 0.22,
  libai: 0.21,
  diaochan: 0.2,
  wukong: 0.24,
  luban: 0.3,
};

/**
 * `span` is how many world units fit across the square at the face plane,
 * `faceY` where the eye line sits (fraction from the top of the square).
 * Everything else falls back to DEFAULT_PORTRAIT.
 */
const DEFAULT_PORTRAIT = {
  yaw: -0.2, // hero turned slightly toward the key light (3/4 view)
  span: 1.6,
  faceY: 0.44,
  faceDx: 0,
  fov: 23,
  idle: 2.4, // seconds of idle animation stepped at 60 Hz (deterministic pose)
  exposure: 1.08,
  envIntensity: 0.3,
  key: 1.95,
  fill: 0.42,
  rimA: 2.25,
  rimB: 1.3,
  top: 0.45,
  hemi: 0.36,
  glow: 0, // optional 2D radial backlight multiplier (kept off: the avatar frame supplies the hero gradient)
  bloom: 0.0, // optional light halation strength (kept off: the clean WebGL render reads better at 26–44 px)
  halo: 0.0, // optional silhouette rim glow (kept off: no outline/halo around the portrait)
  shadows: true,
  webpQuality: 0.9,
  hide: [],
};

const HERO_PORTRAIT = {
  arthur: { span: 1.48, faceY: 0.415, yaw: -0.24, exposure: 1.0, key: 2.1, fill: 0.33, hemi: 0.34, envIntensity: 0.28, rimBColor: '#3f7fe8' },
  houyi: { span: 1.54, faceY: 0.435 },
  daji: { span: 1.6, faceY: 0.435, exposure: 1.04, fill: 0.4 },
  hanxin: { span: 1.6, faceY: 0.43 },
  caiwenji: { span: 1.54, faceY: 0.43, yaw: -0.17 },
  lianpo: { span: 1.52, faceY: 0.405, exposure: 1.05 },
  libai: { span: 1.52, faceY: 0.43, yaw: -0.21, exposure: 1.0, key: 2.0, fill: 0.34, hemi: 0.34, rimBColor: '#3aa2dc' },
  diaochan: { span: 1.56, faceY: 0.43, yaw: -0.19 },
  wukong: { span: 1.86, faceY: 0.485 },
  luban: { span: 1.6, faceY: 0.445 },
};

function portraitConfig(id) {
  return { ...DEFAULT_PORTRAIT, ...(HERO_PORTRAIT[id] ?? {}) };
}

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function parseHex(hex) {
  const h = String(hex).replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Mix two hex colours; returns [r,g,b]. */
function mixRgb(a, b, t) {
  const ca = parseHex(a);
  const cb = parseHex(b);
  return [
    Math.round(ca[0] + (cb[0] - ca[0]) * t),
    Math.round(ca[1] + (cb[1] - ca[1]) * t),
    Math.round(ca[2] + (cb[2] - ca[2]) * t),
  ];
}

function rgba(rgb, a) {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Math.max(0, Math.min(1, a))})`;
}

function cssRgb(hex) {
  const c = parseHex(hex);
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error(`canvas.toBlob failed for ${type}`))),
      type,
      quality,
    );
  });
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error ?? new Error('FileReader failed'));
    reader.readAsDataURL(blob);
  });
}

function resizeCanvas(src, size) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const x = c.getContext('2d');
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = 'high';
  x.clearRect(0, 0, size, size);
  x.drawImage(src, 0, 0, src.width, src.height, 0, 0, size, size);
  return c;
}

/* ------------------------------------------------------------------ */
/* WebGL renderer + scene                                              */
/* ------------------------------------------------------------------ */

const glCanvas = document.getElementById('portrait-gl');
glCanvas.width = RENDER_SIZE;
glCanvas.height = RENDER_SIZE;

const renderer = new THREE.WebGLRenderer({
  canvas: glCanvas,
  antialias: true,
  alpha: true,
  preserveDrawingBuffer: true,
  powerPreference: 'high-performance',
  stencil: false,
});
renderer.setPixelRatio(1);
renderer.setSize(RENDER_SIZE, RENDER_SIZE, false);
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = DEFAULT_PORTRAIT.exposure;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const gl = renderer.getContext();
const dbgInfo = gl.getExtension('WEBGL_debug_renderer_info');
const GPU = {
  vendor: dbgInfo ? gl.getParameter(dbgInfo.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
  renderer: dbgInfo ? gl.getParameter(dbgInfo.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
  version: gl.getParameter(gl.VERSION),
  webgl2: typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext,
  maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
};

const scene = new THREE.Scene();
scene.background = null;

// Image-based lighting so the metals / jewels have life without the showcase's bloom rig.
const pmrem = new THREE.PMREMGenerator(renderer);
const roomEnv = new RoomEnvironment();
const envTarget = pmrem.fromScene(roomEnv, 0.04, 0.1, 100);
scene.environment = envTarget.texture;
scene.environmentIntensity = DEFAULT_PORTRAIT.envIntensity;
roomEnv.dispose?.();
pmrem.dispose();

const camera = new THREE.PerspectiveCamera(DEFAULT_PORTRAIT.fov, 1, 0.1, 100);

/** Build the light rig around the hero's face and return the key light. */
function setupLights(cfg, def, face) {
  const tx = face.x;
  const ty = face.y - 0.18;
  const tz = 0.05;

  const hemi = new THREE.HemisphereLight('#dceeff', '#2c2030', cfg.hemi);
  scene.add(hemi);

  const makeDir = (color, intensity, pos) => {
    const l = new THREE.DirectionalLight(color, intensity);
    l.position.set(pos[0], pos[1], pos[2]);
    l.target.position.set(tx, ty, tz);
    scene.add(l);
    scene.add(l.target);
    return l;
  };

  // Key: warm, camera-left, high — classic Rembrandt-ish portrait key.
  const key = makeDir('#fff0dc', cfg.key, [tx - 4.0, ty + 3.5, tz + 6.2]);
  // Fill: cool, camera-right, soft — lifts the shadow side without flattening.
  makeDir('#bfdcff', cfg.fill, [tx + 4.6, ty + 0.5, tz + 5.6]);
  // Rim A: hero accent from behind-right (separates hair / armour from the background).
  makeDir(cfg.rimAColor ?? parseHexToHex(mixRgb(def.accent, '#ffffff', 0.15)), cfg.rimA, [tx + 3.2, ty + 2.7, tz - 4.8]);
  // Rim B: hero identity colour from behind-left.
  makeDir(cfg.rimBColor ?? def.color, cfg.rimB, [tx - 3.8, ty + 0.9, tz - 4.2]);
  // Top kicker for crown / hat / plume highlights.
  makeDir('#ffffff', cfg.top, [tx + 0.2, ty + 6.0, tz + 2.2]);

  key.castShadow = cfg.shadows;
  if (cfg.shadows) {
    key.shadow.mapSize.set(1536, 1536);
    const sc = key.shadow.camera;
    sc.left = -1.9;
    sc.right = 1.9;
    sc.top = 1.9;
    sc.bottom = -1.9;
    sc.near = 1;
    sc.far = 24;
    sc.updateProjectionMatrix();
    key.shadow.bias = -0.0007;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 2.5;
  }
  return key;
}

function parseHexToHex(rgb) {
  // rgb is [r,g,b]; turn back into #rrggbb for makeDir(mixRgb(...)) convenience.
  return `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** Aim the camera so the face sits at (0.5 + faceDx, faceY) and `span` world units fill the square. */
function frameCamera(cfg, faceWorld) {
  const fovRad = THREE.MathUtils.degToRad(cfg.fov);
  const tanHalf = Math.tan(fovRad / 2);
  const planeZ = 0.05;
  const halfSpan = cfg.span / 2;
  const distinct = halfSpan / tanHalf;
  const camZ = planeZ + distinct;

  const targetX = 0.5 + (cfg.faceDx ?? 0);
  const targetY = cfg.faceY;

  let camX = faceWorld.x;
  let camY = faceWorld.y + (targetY - 0.5) * cfg.span;

  camera.fov = cfg.fov;
  camera.aspect = 1;
  camera.near = 0.1;
  camera.far = 100;

  for (let pass = 0; pass < 4; pass++) {
    camera.position.set(camX, camY, camZ);
    camera.lookAt(camX, camY, planeZ);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    const ndc = faceWorld.clone().project(camera);
    const fx = ndc.x * 0.5 + 0.5;
    const fy = 0.5 - ndc.y * 0.5;
    // World units per unit of screen at the face plane.
    const visibleH = 2 * (camZ - faceWorld.z) * tanHalf;
    camX += (fx - targetX) * visibleH;
    camY -= (fy - targetY) * visibleH;
  }

  camera.position.set(camX, camY, camZ);
  camera.lookAt(camX, camY, planeZ);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
}

function projectToScreen(v) {
  const ndc = v.clone().project(camera);
  return [ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5];
}

/* ------------------------------------------------------------------ */
/* 2D compositing                                                      */
/* ------------------------------------------------------------------ */

/* ---- clean (Skia-filter-free) 2D glow helpers: separable box blur ≈ Gaussian on a 256² mip ---- */

/** Separable box blur (repeat passes ≈ Gaussian) on a single float channel. Returns a new Float32Array. */
function boxBlurChannel(input, w, h, radius, passes = 3) {
  const R = Math.max(1, Math.round(radius));
  const src = Float32Array.from(input);
  const tmp = new Float32Array(w * h);
  const inv = 1 / (2 * R + 1);
  for (let p = 0; p < passes; p++) {
    // horizontal: src -> tmp
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let sum = 0;
      for (let k = -R; k <= R; k++) sum += src[row + Math.min(w - 1, Math.max(0, k))];
      for (let x = 0; x < w; x++) {
        tmp[row + x] = sum * inv;
        sum += src[row + Math.min(w - 1, x + R + 1)] - src[row + Math.max(0, x - R)];
      }
    }
    // vertical: tmp -> src
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = -R; k <= R; k++) sum += tmp[Math.min(h - 1, Math.max(0, k)) * w + x];
      for (let y = 0; y < h; y++) {
        src[y * w + x] = sum * inv;
        sum += tmp[Math.min(h - 1, y + R + 1) * w + x] - tmp[Math.max(0, y - R) * w + x];
      }
    }
  }
  return src;
}

/** Downsample the GL canvas to a small RGBA mip for glow math. */
function downsamplePixels(src, size) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = 'high';
  x.clearRect(0, 0, size, size);
  x.drawImage(src, 0, 0, size, size);
  return { canvas: c, ctx: x, img: x.getImageData(0, 0, size, size) };
}

/**
 * Soft hero-coloured silhouette glow: blur the render's alpha at 256², then paint it as a flat
 * colour layer. Additive-drawn behind the model it acts as a soft coloured rim light.
 */
function buildRimGlow(glSource, rgb, gain, radius = 5, passes = 3) {
  const G = 256;
  const { canvas, ctx, img } = downsamplePixels(glSource, G);
  const n = G * G;
  const alpha = new Float32Array(n);
  for (let i = 0; i < n; i++) alpha[i] = img.data[i * 4 + 3] / 255;
  const blurred = boxBlurChannel(alpha, G, G, radius, passes);
  const out = ctx.createImageData(G, G);
  for (let i = 0; i < n; i++) {
    out.data[i * 4] = rgb[0];
    out.data[i * 4 + 1] = rgb[1];
    out.data[i * 4 + 2] = rgb[2];
    out.data[i * 4 + 3] = Math.round(Math.min(1, blurred[i] * gain) * 255);
  }
  ctx.putImageData(out, 0, 0);
  return canvas;
}

/**
 * Soft light halation (bloom stand-in): blur the premultiplied render at 256² and add it back with
 * 'lighter'. Only adds light where the model already has bright pixels, so alpha stays clean.
 */
function buildBloom(glSource, gain, radius = 2, passes = 2) {
  const G = 256;
  const { canvas, ctx, img } = downsamplePixels(glSource, G);
  const n = G * G;
  const pr = new Float32Array(n);
  const pg = new Float32Array(n);
  const pb = new Float32Array(n);
  const pa = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = img.data[i * 4 + 3] / 255;
    pa[i] = a;
    pr[i] = (img.data[i * 4] / 255) * a;
    pg[i] = (img.data[i * 4 + 1] / 255) * a;
    pb[i] = (img.data[i * 4 + 2] / 255) * a;
  }
  const br = boxBlurChannel(pr, G, G, radius, passes);
  const bg = boxBlurChannel(pg, G, G, radius, passes);
  const bb = boxBlurChannel(pb, G, G, radius, passes);
  const ba = boxBlurChannel(pa, G, G, radius, passes);
  const out = ctx.createImageData(G, G);
  for (let i = 0; i < n; i++) {
    const a = Math.min(1, ba[i] * gain);
    out.data[i * 4 + 3] = Math.round(a * 255);
    if (ba[i] > 1e-4) {
      out.data[i * 4] = Math.round(Math.min(1, br[i] / ba[i]) * 255);
      out.data[i * 4 + 1] = Math.round(Math.min(1, bg[i] / ba[i]) * 255);
      out.data[i * 4 + 2] = Math.round(Math.min(1, bb[i] / ba[i]) * 255);
    }
  }
  ctx.putImageData(out, 0, 0);
  return canvas;
}

/**
 * Layered over a transparent 1024² canvas:
 *  1. optional hero-coloured radial backlight (off by default — the avatar frame already has the hero gradient)
 *  2. subtle additively-blurred silhouette rim glow behind the model (alpha-derived, clean 256² mip)
 *  3. the WebGL model render (transparent background, untouched edges)
 *  4. light halation of the bright parts (premultiplied blur, 'lighter')
 * No Skia `ctx.filter` blur is used anywhere: it left coloured speckle fringes on alpha edges.
 */
function composePortrait(glSource, meta, cfg, def) {
  const S = RENDER_SIZE;
  const out = document.createElement('canvas');
  out.width = S;
  out.height = S;
  const ctx = out.getContext('2d');
  ctx.clearRect(0, 0, S, S);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const [fx, fy] = meta.faceScreen;
  const hx = fx * S;
  const hy = fy * S;

  // 1) optional soft hero backlight (default off).
  const glow = cfg.glow ?? 0;
  if (glow > 0) {
    ctx.save();
    ctx.translate(hx, hy + S * 0.05);
    ctx.scale(1, 0.96);
    const R = S * 0.5;
    const g = ctx.createRadialGradient(0, 0, S * 0.015, 0, 0, R);
    g.addColorStop(0, rgba(mixRgb(def.accent, '#ffffff', 0.22), 0.16 * glow));
    g.addColorStop(0.32, rgba(parseHex(def.color), 0.1 * glow));
    g.addColorStop(0.64, rgba(parseHex(def.color), 0.04 * glow));
    g.addColorStop(0.86, rgba(parseHex(def.color), 0.012 * glow));
    g.addColorStop(1, rgba(parseHex(def.color), 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // 2) subtle silhouette rim glow behind the model (near = accent rim, far = hero-colour air glow).
  const halo = cfg.halo ?? 0;
  if (halo > 0) {
    const nearGlow = buildRimGlow(glSource, mixRgb(def.accent, '#ffffff', 0.22), halo * 1.1, 4, 3);
    const farGlow = buildRimGlow(glSource, parseHex(def.color), halo * 0.6, 10, 3);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(farGlow, 0, 0, S, S);
    ctx.drawImage(nearGlow, 0, 0, S, S);
    ctx.restore();
  }

  // 3) the model itself, untouched.
  ctx.drawImage(glSource, 0, 0, S, S);

  // 4) soft halation of the bright parts.
  const bloom = cfg.bloom ?? 0;
  if (bloom > 0) {
    const bloomCanvas = buildBloom(glSource, bloom * 2.2, 3, 2);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(bloomCanvas, 0, 0, S, S);
    ctx.restore();
  }

  return out;
}

/* ------------------------------------------------------------------ */
/* Public render API                                                   */
/* ------------------------------------------------------------------ */

const state = { lastModel: null };

async function renderHero(id, overrides = {}) {
  if (!HERO_IDS.includes(id)) throw new Error(`Unknown hero id "${id}"`);
  const def = HEROES[id];
  const cfg = { ...portraitConfig(id), ...overrides };

  // Clear previous scene children (lights, targets, model group).
  for (const child of [...scene.children]) scene.remove(child);
  state.lastModel?.dispose?.();
  state.lastModel = null;

  const model = createHeroModel(id, 'blue');
  state.lastModel = model;
  for (const name of cfg.hide ?? []) {
    const node = model.getNode(name);
    if (node) node.visible = false;
  }
  model.group.position.set(0, 0, 0);
  model.group.rotation.set(0, cfg.yaw, 0);
  model.group.scale.setScalar(1);
  scene.add(model.group);

  // Settle a deterministic idle pose.
  const idleState = { action: 'idle', facing: 0, hpPct: 1, isPlayer: true, speed: 0 };
  const steps = Math.max(1, Math.round(cfg.idle * 60));
  for (let i = 0; i < steps; i++) model.update(1 / 60, idleState);
  model.group.updateMatrixWorld(true);

  // Face centre in world space: head joint anchor + head-centre offset (rotated by yaw).
  const headAnchor = model.getAnchor('head');
  if (!headAnchor) throw new Error(`${id}: no "head" anchor`);
  const faceWorld = headAnchor
    .clone()
    .add(new THREE.Vector3(0, cfg.faceOffsetY ?? FACE_OFFSET_Y[id] ?? 0.2, 0.05).applyAxisAngle(Y_AXIS, cfg.yaw));

  frameCamera(cfg, faceWorld);
  const faceScreen = projectToScreen(faceWorld);

  // Shadows on every mesh (cheap: one key light, merged geometry).
  model.group.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = cfg.shadows;
      o.receiveShadow = cfg.shadows;
      o.frustumCulled = false;
    }
  });

  // Light rig depends on the (yaw-corrected) face position.
  setupLights(cfg, def, faceWorld);

  scene.environmentIntensity = cfg.envIntensity ?? DEFAULT_PORTRAIT.envIntensity;
  renderer.toneMappingExposure = cfg.exposure ?? DEFAULT_PORTRAIT.exposure;
  renderer.setClearColor(0x000000, 0);

  const t0 = performance.now();
  renderer.render(scene, camera);
  gl.finish();
  const renderMs = performance.now() - t0;

  const meta = {
    faceScreen,
    cam: camera.position.toArray().map((v) => +v.toFixed(3)),
    span: cfg.span,
    fov: cfg.fov,
    yaw: cfg.yaw,
    worldTop: +(camera.position.y + cfg.span / 2).toFixed(3),
    worldBottom: +(camera.position.y - cfg.span / 2).toFixed(3),
    faceWorld: faceWorld.toArray().map((v) => +v.toFixed(3)),
    triangles: model.triangles ?? 0,
    renderMs: +renderMs.toFixed(1),
  };

  const composed = composePortrait(glCanvas, meta, cfg, def);
  const debug512 = resizeCanvas(composed, DEBUG_SIZE);
  const export256 = resizeCanvas(debug512, EXPORT_SIZE);

  const [pngBlob, webpBlob] = await Promise.all([
    canvasToBlob(debug512, 'image/png'),
    canvasToBlob(export256, 'image/webp', cfg.webpQuality ?? 0.9),
  ]);
  const [png, webp] = await Promise.all([blobToDataUrl(pngBlob), blobToDataUrl(webpBlob)]);

  return {
    id,
    png,
    webp,
    glPng: await blobToDataUrl(await canvasToBlob(glCanvas, 'image/png')),
    pngBytes: pngBlob.size,
    webpBytes: webpBlob.size,
    meta,
    cfg: { span: cfg.span, faceY: cfg.faceY, yaw: cfg.yaw, exposure: cfg.exposure, webpQuality: cfg.webpQuality },
  };
}

/** Decode a WebP/PNG data URL and report dimensions + alpha distribution. */
async function inspectImage(dataUrl) {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, w, h).data;
  let transparent = 0;
  let opaque = 0;
  let partial = 0;
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  const cr = 0.48 * w;
  const ccx = w / 2;
  const ccy = h / 2;
  let circleTotal = 0;
  let circleTransparent = 0;
  let topTotal = 0;
  let topTransparent = 0;
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const a = d[(py * w + px) * 4 + 3];
      const inCircle = (px + 0.5 - ccx) ** 2 + (py + 0.5 - ccy) ** 2 <= cr * cr;
      if (inCircle) {
        circleTotal++;
        if (a < 8) circleTransparent++;
        if (py < h * 0.3) {
          topTotal++;
          if (a < 8) topTransparent++;
        }
      }
      if (a < 8) transparent++;
      else {
        if (a > 247) opaque++;
        else partial++;
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
    }
  }
  const corner = (px, py) => d[(py * w + px) * 4 + 3];
  return {
    width: w,
    height: h,
    corners: [corner(0, 0), corner(w - 1, 0), corner(0, h - 1), corner(w - 1, h - 1)],
    transparentPct: +(100 * (transparent / (w * h))).toFixed(1),
    circleTransparentPct: +(100 * (circleTransparent / Math.max(1, circleTotal))).toFixed(1),
    topTransparentPct: +(100 * (topTransparent / Math.max(1, topTotal))).toFixed(1),
    partialPct: +(100 * (partial / (w * h))).toFixed(1),
    opaquePct: +(100 * (opaque / (w * h))).toFixed(1),
    contentBox: maxX >= 0 ? [minX, minY, maxX, maxY] : null,
  };
}

/** Read-only catalog for the runner. */
function catalog() {
  return HERO_IDS.map((id) => {
    const h = HEROES[id];
    return { id, name: h.name, title: h.title, color: h.color, accent: h.accent, glyph: h.glyph };
  });
}

/* ------------------------------------------------------------------ */
/* Contact sheet (shipped 256² WebPs inside CSS-like circular frames)   */
/* ------------------------------------------------------------------ */

const FONT_BODY = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Segoe UI", sans-serif';
const FONT_DISPLAY = '"STKaiti", "KaiTi", "Noto Serif SC", "SimSun", serif';
const FONT_MONO = '"Cascadia Mono", "Consolas", "SFMono-Regular", "Menlo", monospace';

function setFont(ctx, weight, size, family, spacing = 0) {
  ctx.font = `${weight} ${size}px ${family}`;
  ctx.letterSpacing = `${spacing}px`;
}

function drawText(ctx, str, x, y, opts = {}) {
  const { weight = 500, size = 14, family = FONT_BODY, fill = '#f5efe2', align = 'left', baseline = 'alphabetic', spacing = 0, alpha = 1 } = opts;
  ctx.save();
  setFont(ctx, weight, size, family, spacing);
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = fill;
  ctx.fillText(str, x, y);
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function hexToRgbaStr(hex, a) {
  return rgba(parseHex(hex), a);
}

/**
 * Circular avatar frame that mirrors the game's `.ava` CSS:
 * radial-gradient(circle at 30% 24%, hero 92% + white, hero 74% + dark 44%, #070d17),
 * inset accent ring + bottom inner shadow + drop shadow, with the shipped WebP on top.
 */
function drawAvatar(ctx, cx, cy, d, img, color, accent) {
  const r = d / 2;
  ctx.save();
  // soft drop shadow disc
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = Math.max(4, d * 0.16);
  ctx.shadowOffsetY = Math.max(1, d * 0.06);
  ctx.fillStyle = '#070d17';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.fill();
  ctx.restore();

  // clip to circle
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.clip();

  // hero-coloured radial gradient ("at 30% 24%", farthest-corner)
  const gx = cx - r + 0.3 * d;
  const gy = cy - r + 0.24 * d;
  const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, Math.hypot(0.7 * d, 0.76 * d));
  g.addColorStop(0, cssRgb(parseHexToHex(mixRgb(color, '#ffffff', 0.09))));
  g.addColorStop(0.44, cssRgb(parseHexToHex(mixRgb(color, '#0a1220', 0.3))));
  g.addColorStop(1, '#070d17');
  ctx.fillStyle = g;
  ctx.fillRect(cx - r, cy - r, d, d);

  // portrait
  if (img) ctx.drawImage(img, cx - r, cy - r, d, d);

  // inset bottom shadow
  const sh = ctx.createLinearGradient(0, cy - r * 0.05, 0, cy + r);
  sh.addColorStop(0, 'rgba(0, 0, 0, 0)');
  sh.addColorStop(1, 'rgba(0, 0, 0, 0.36)');
  ctx.fillStyle = sh;
  ctx.fillRect(cx - r, cy - r, d, d);
  ctx.restore();

  // accent ring (inset)
  const ringW = Math.max(1.25, d * 0.03);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r - ringW / 2, 0, TAU);
  ctx.strokeStyle = hexToRgbaStr(accent, 0.68);
  ctx.lineWidth = ringW;
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

async function loadImage(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

/**
 * Build the contact sheet. `payload = { items:[{id,name,title,color,accent,webp}], notes:[string], gpu:string }`.
 * Returns a PNG data URL.
 */
async function buildContactSheet(payload) {
  const { items, notes = [] } = payload;
  const order = HERO_IDS;
  const byId = new Map(items.map((it) => [it.id, it]));
  const list = order.map((id) => byId.get(id)).filter(Boolean);
  if (list.length === 0) throw new Error('buildContactSheet: no items');
  await Promise.all(list.map(async (it) => { it.img = await loadImage(it.webp); }));

  const W = 1760;
  const H = 1180;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  /* ---- background: deep navy with soft hero-agnostic stage light ---- */
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0c1424');
  bg.addColorStop(0.55, '#08101c');
  bg.addColorStop(1, '#050910');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  let rg = ctx.createRadialGradient(W * 0.24, -40, 40, W * 0.24, -40, 900);
  rg.addColorStop(0, 'rgba(58, 110, 190, 0.26)');
  rg.addColorStop(1, 'rgba(58, 110, 190, 0)');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, W, H);
  rg = ctx.createRadialGradient(W * 0.86, H * 0.74, 40, W * 0.86, H * 0.74, 820);
  rg.addColorStop(0, 'rgba(190, 140, 62, 0.16)');
  rg.addColorStop(1, 'rgba(190, 140, 62, 0)');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, W, H);
  // faint dot lattice
  ctx.save();
  ctx.fillStyle = 'rgba(170, 200, 255, 0.05)';
  for (let y = 20; y < H; y += 32) {
    for (let x = 20 + ((y / 32) % 2) * 16; x < W; x += 32) {
      ctx.beginPath();
      ctx.arc(x, y, 1.1, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();

  /* ---- header ---- */
  const M = 56;
  drawText(ctx, 'HONOR ARENA · REFORGED   /   HERO PORTRAIT SHEET', M, 44, {
    family: FONT_MONO, weight: 600, size: 12, fill: '#e6c27c', spacing: 2.6,
  });
  drawText(ctx, '英雄头像 · 3D 模型棚拍', M, 98, {
    family: FONT_DISPLAY, weight: 700, size: 40, fill: '#f8e9c6', spacing: 2,
  });
  ctx.save();
  setFont(ctx, 700, 40, FONT_DISPLAY, 2);
  const titleW = ctx.measureText('英雄头像 · 3D 模型棚拍').width;
  ctx.restore();
  drawText(ctx, '10 位英雄 · 透明底 256×256 WebP · 由 createHeroModel(heroId, \'blue\') 实时渲染', M + titleW + 34, 94, {
    family: FONT_BODY, weight: 500, size: 14.5, fill: '#a9b7cc', spacing: 0.4,
  });
  drawText(ctx, 'LARGE PREVIEW  ·  140 px', W - M, 42, {
    align: 'right', family: FONT_MONO, weight: 600, size: 12, fill: '#e6c27c', spacing: 2.2,
  });
  drawText(ctx, '圆形头像框预览（.ava 渐变 + accent 描边）', W - M, 66, {
    align: 'right', family: FONT_BODY, weight: 500, size: 13, fill: '#9fb0c8', spacing: 0.3,
  });

  // gold hairline
  const hair = ctx.createLinearGradient(M, 0, W - M, 0);
  hair.addColorStop(0, 'rgba(232, 196, 119, 0.78)');
  hair.addColorStop(0.5, 'rgba(232, 196, 119, 0.28)');
  hair.addColorStop(1, 'rgba(232, 196, 119, 0.06)');
  ctx.fillStyle = hair;
  ctx.fillRect(M, 122, W - 2 * M, 1);

  /* ---- left zone: 2 rows × 5 large circular previews ---- */
  const leftX0 = M;
  const leftX1 = 1150;
  const leftCols = 5;
  const leftColW = (leftX1 - leftX0) / leftCols;
  const bigSize = 190;
  const bigRows = [262, 618];
  list.slice(0, 5).forEach((it, i) => {
    const cx = leftX0 + leftColW * (i + 0.5);
    const cy = bigRows[0];
    drawAvatar(ctx, cx, cy, bigSize, it.img, it.color, it.accent);
    const ty = cy + bigSize / 2 + 38;
    drawText(ctx, it.name, cx - 4, ty, { align: 'center', weight: 700, size: 23, fill: '#f8f1e1', spacing: 3 });
    drawText(ctx, it.title, cx - 4, ty + 22, { align: 'center', weight: 500, size: 13, fill: '#e4c98f', spacing: 2 });
    drawText(ctx, it.id.toUpperCase(), cx - 4, ty + 42, { align: 'center', family: FONT_MONO, weight: 500, size: 11, fill: '#7f90a8', spacing: 2.6 });
  });
  list.slice(5, 10).forEach((it, i) => {
    const cx = leftX0 + leftColW * (i + 0.5);
    const cy = bigRows[1];
    drawAvatar(ctx, cx, cy, bigSize, it.img, it.color, it.accent);
    const ty = cy + bigSize / 2 + 38;
    drawText(ctx, it.name, cx - 4, ty, { align: 'center', weight: 700, size: 23, fill: '#f8f1e1', spacing: 3 });
    drawText(ctx, it.title, cx - 4, ty + 22, { align: 'center', weight: 500, size: 13, fill: '#e4c98f', spacing: 2 });
    drawText(ctx, it.id.toUpperCase(), cx - 4, ty + 42, { align: 'center', family: FONT_MONO, weight: 500, size: 11, fill: '#7f90a8', spacing: 2.6 });
  });

  /* ---- left-bottom: render notes panel ---- */
  if (notes.length) {
    const px = M;
    const py = 858;
    const pw = leftX1 - leftX0;
    const ph = 246;
    ctx.save();
    roundRect(ctx, px, py, pw, ph, 14);
    ctx.fillStyle = 'rgba(11, 20, 34, 0.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(232, 196, 119, 0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    // corner ticks
    ctx.save();
    ctx.strokeStyle = 'rgba(232, 196, 119, 0.55)';
    ctx.lineWidth = 1.5;
    const tick = 12;
    [[px + 8, py + 8, 1, 1], [px + pw - 8, py + 8, -1, 1], [px + 8, py + ph - 8, 1, -1], [px + pw - 8, py + ph - 8, -1, -1]].forEach(([x, y, sx, sy]) => {
      ctx.beginPath();
      ctx.moveTo(x, y + sy * tick);
      ctx.lineTo(x, y);
      ctx.lineTo(x + sx * tick, y);
      ctx.stroke();
    });
    ctx.restore();
    drawText(ctx, 'RENDER NOTES  /  制作说明', px + 26, py + 34, {
      family: FONT_MONO, weight: 600, size: 11.5, fill: '#e6c27c', spacing: 2.2,
    });
    notes.forEach((line, i) => {
      drawText(ctx, line, px + 26, py + 66 + i * 27, {
        family: FONT_BODY, weight: 500, size: 13.2, fill: i === 0 ? '#e9e2d3' : '#b5c1d3', spacing: 0.2,
      });
    });
  }

  /* ---- right zone: in-game sizes, one row per hero ---- */
  const rx0 = 1190;
  drawText(ctx, 'IN-GAME SIZES', rx0, 160, { family: FONT_MONO, weight: 600, size: 12, fill: '#e6c27c', spacing: 2.4 });
  drawText(ctx, 'HUD / 小地图 / 结算 · 实际导出的 WebP 直接缩放', rx0 + 148, 160, { family: FONT_BODY, weight: 500, size: 12, fill: '#8494a8', spacing: 0.2 });

  const sizes = [88, 56, 44, 34, 26];
  const colX = [1356, 1462, 1534, 1594, 1644]; // left edge of each size column
  sizes.forEach((s, i) => {
    const cx = colX[i] + s / 2;
    drawText(ctx, `${s}`, cx - 7, 194, { align: 'center', family: FONT_MONO, weight: 700, size: 13, fill: '#ffe7a8', spacing: 0.5 });
    drawText(ctx, 'px', cx + 10, 194, { align: 'left', family: FONT_MONO, weight: 500, size: 10, fill: '#8494a8', spacing: 0.4 });
  });

  const rowH = 92;
  const row0 = 206;
  list.forEach((it, i) => {
    const cy = row0 + rowH * i + rowH / 2;
    // label
    drawText(ctx, it.name, rx0, cy - 3, { weight: 700, size: 17, fill: '#f4edde', spacing: 1.5 });
    const nameW = ctx.measureText(it.name).width;
    drawText(ctx, it.id, rx0 + 82, cy - 2, { family: FONT_MONO, weight: 500, size: 10.5, fill: '#8494a8', spacing: 1.4 });
    // colour chip
    ctx.save();
    ctx.fillStyle = cssRgb(it.color);
    ctx.beginPath();
    ctx.arc(rx0 + 6, cy + 16, 4, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = hexToRgbaStr(it.accent, 0.9);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    drawText(ctx, `${it.webpBytes ? (it.webpBytes / 1024).toFixed(1) : '–'} KB`, rx0 + 20, cy + 20, {
      family: FONT_MONO, weight: 500, size: 10.5, fill: '#7f90a8', spacing: 0.6,
    });
    // row separator
    if (i > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(140, 170, 215, 0.07)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(rx0, row0 + rowH * i + 0.5);
      ctx.lineTo(1704, row0 + rowH * i + 0.5);
      ctx.stroke();
      ctx.restore();
    }
    sizes.forEach((s, j) => {
      drawAvatar(ctx, colX[j] + s / 2, cy, s, it.img, it.color, it.accent);
    });
    // 44px callout tick under the 44 column (row 0 only would be noisy; skip)
  });

  /* ---- footer ---- */
  ctx.fillStyle = 'rgba(232, 196, 119, 0.2)';
  ctx.fillRect(M, 1140, W - 2 * M, 1);
  drawText(ctx, 'artifacts/portrait-<id>.png  ·  512×512 RGBA debug renders', M, 1162, {
    family: FONT_MONO, weight: 500, size: 11, fill: '#7f90a8', spacing: 0.8,
  });
  drawText(ctx, 'src/assets/heroes/<id>.webp  ·  256×256 RGBA WebP  ·  regenerate: node scripts/render-hero-portraits.mjs', W - M, 1162, {
    align: 'right', family: FONT_MONO, weight: 500, size: 11, fill: '#7f90a8', spacing: 0.8,
  });

  const blob = await canvasToBlob(c, 'image/png');
  return { sheet: await blobToDataUrl(blob), bytes: blob.size, width: W, height: H };
}

/* ------------------------------------------------------------------ */
/* boot                                                                */
/* ------------------------------------------------------------------ */

window.__portraits = {
  ready: true,
  gpu: GPU,
  catalog,
  renderHero,
  inspectImage,
  buildContactSheet,
  portraitConfig: (id) => { const { hide, ...rest } = portraitConfig(id); return rest; },
};

window.dispatchEvent(new CustomEvent('portraits-ready'));
