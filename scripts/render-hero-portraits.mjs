#!/usr/bin/env node
/**
 * scripts/render-hero-portraits.mjs
 *
 * Reproducible hero portrait renderer.
 *
 *   node scripts/render-hero-portraits.mjs                # render all 10 heroes + contact sheet
 *   node scripts/render-hero-portraits.mjs --only=daji   # re-render one hero, rebuild the sheet from disk for the rest
 *   node scripts/render-hero-portraits.mjs --no-sheet     # skip the contact sheet
 *
 * Pipeline
 *   1. Vite programmatic dev server on a free port starting at 5190 (never the app's 5173).
 *   2. Headless Chrome driven by Playwright with hardware WebGL
 *      (--enable-gpu --ignore-gpu-blocklist --use-angle=d3d11); the renderer string is logged
 *      and the run fails if WebGL silently fell back to software.
 *   3. scripts/portraits.html + scripts/portraits.js load the project's own hero models via
 *      createHeroModel(heroId, 'blue'), settle the idle pose, frame head-and-shoulders,
 *      render 1024² with three.js and composite a transparent portrait.
 *   4. Writes:
 *        src/assets/heroes/<heroId>.webp        256×256 RGBA WebP (shipped asset)
 *        artifacts/portrait-<heroId>.png        512×512 RGBA PNG (debug render)
 *        artifacts/hero-portraits-contact.png   contact sheet (large + in-game sizes)
 *
 * Only the files listed above (plus the two scripts + portraits.html) are written.
 */
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ASSET_DIR = path.join(ROOT, 'src', 'assets', 'heroes');
const ARTIFACT_DIR = path.join(ROOT, 'artifacts');
const SHEET_FILE = path.join(ARTIFACT_DIR, 'hero-portraits-contact.png');
const HERO_IDS = ['arthur', 'houyi', 'daji', 'hanxin', 'caiwenji', 'lianpo', 'libai', 'diaochan', 'wukong', 'luban'];

/* ------------------------------ args ------------------------------ */
const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const opt = (name) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : undefined;
};
const only = (opt('only') ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
if (only.some((id) => !HERO_IDS.includes(id))) {
  console.error(`Unknown --only id(s): ${only.filter((id) => !HERO_IDS.includes(id)).join(', ')}`);
  process.exit(2);
}
const renderIds = only.length ? HERO_IDS.filter((id) => only.includes(id)) : [...HERO_IDS];
const skipSheet = flag('no-sheet');
const allowSoftware = flag('allow-software');
const saveRaw = flag('save-raw');
const START_PORT = Number(opt('port') ?? 5190);

/* ------------------------------ utils ------------------------------ */
const dataUrlToBuffer = (dataUrl) => Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
const bufferToDataUrl = (buf, mime) => `data:${mime};base64,${buf.toString('base64')}`;
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
const pad = (s, n) => String(s).padEnd(n, ' ');
const padL = (s, n) => String(s).padStart(n, ' ');

function isPortFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => srv.close(() => resolve(true)));
    srv.listen(port, '127.0.0.1');
  });
}

async function pickPort(start) {
  for (let p = start; p < start + 40; p++) {
    if (await isPortFree(p)) return p;
  }
  throw new Error(`No free port found in ${start}..${start + 39}`);
}

function shortGpuLabel(renderer) {
  let s = String(renderer || 'unknown');
  const m = s.match(/^ANGLE \(([^,]+),\s*(.*?)(?: \(0x[0-9a-f]+\))?(?:,\s*(Direct3D11[^,]*))?/i);
  if (m) {
    s = [m[1], m[2], m[3]].filter(Boolean).join(' · ');
  }
  return s.length > 64 ? `${s.slice(0, 61)}…` : s;
}

/* ------------------------------ main ------------------------------ */
let server;
let browser;
let exitCode = 0;
const pageErrors = [];

try {
  fs.mkdirSync(ASSET_DIR, { recursive: true });
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

  /* 1. Vite dev server (programmatic, free port >= 5190) */
  const port = await pickPort(START_PORT);
  server = await createServer({
    root: ROOT,
    configFile: path.join(ROOT, 'vite.config.ts'),
    logLevel: 'error',
    clearScreen: false,
    server: { host: '127.0.0.1', port, strictPort: true },
  });
  await server.listen();
  const base = server.resolvedUrls?.local?.[0] ?? `http://127.0.0.1:${port}/`;
  const pageUrl = new URL('scripts/portraits.html', base).href;
  console.log(`[vite]    ${pageUrl}`);

  /* 2. Headless Chrome with hardware WebGL */
  const launchArgs = [
    '--enable-gpu',
    '--ignore-gpu-blocklist',
    '--use-angle=d3d11',
    '--enable-webgl',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
  ];
  let launchNote = '';
  for (const candidate of [{ label: 'chrome', opts: { channel: 'chrome' } }, { label: 'playwright-chromium', opts: {} }]) {
    try {
      browser = await chromium.launch({ ...candidate.opts, headless: true, args: launchArgs });
      launchNote = candidate.label;
      break;
    } catch (err) {
      console.warn(`[browser] ${candidate.label} launch failed: ${String(err.message || err).split('\n')[0]}`);
    }
  }
  if (!browser) throw new Error('Could not launch Chrome or Playwright Chromium');

  const page = await browser.newPage({ viewport: { width: 1280, height: 1280 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(180_000);
  page.on('pageerror', (err) => pageErrors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') pageErrors.push(`console.error: ${msg.text()}`);
    else if (msg.type() === 'warning' && /webgl|shader|three/i.test(msg.text())) console.warn(`[page:warn] ${msg.text()}`);
  });

  await page.goto(pageUrl, { waitUntil: 'load', timeout: 90_000 });
  await page.waitForFunction(() => window.__portraits?.ready === true, null, { timeout: 90_000 });

  const gpu = await page.evaluate(() => window.__portraits.gpu);
  const software = /swiftshader|llvmpipe|basic render driver|software/i.test(String(gpu.renderer));
  console.log(`[browser] ${launchNote} (headless)`);
  console.log(`[webgl]   vendor: ${gpu.vendor}`);
  console.log(`[webgl]   renderer: ${gpu.renderer}`);
  console.log(`[webgl]   ${gpu.webgl2 ? 'WebGL2' : 'WebGL1'} · maxTextureSize ${gpu.maxTextureSize} · ${software ? 'SOFTWARE (!!)' : 'hardware ✓'}`);
  if (software && !allowSoftware) {
    throw new Error('WebGL fell back to software rendering; refusing to render portraits (pass --allow-software to override).');
  }

  const catalog = await page.evaluate(() => window.__portraits.catalog());
  const catById = new Map(catalog.map((h) => [h.id, h]));

  /* 3. Render requested heroes */
  const fresh = new Map();
  const metaById = new Map();
  const tStart = Date.now();
  for (const id of renderIds) {
    const res = await page.evaluate((heroId) => window.__portraits.renderHero(heroId), id);
    const webpBuf = dataUrlToBuffer(res.webp);
    const pngBuf = dataUrlToBuffer(res.png);
    const webpFile = path.join(ASSET_DIR, `${id}.webp`);
    const pngFile = path.join(ARTIFACT_DIR, `portrait-${id}.png`);
    fs.writeFileSync(webpFile, webpBuf);
    fs.writeFileSync(pngFile, pngBuf);
    if (saveRaw) fs.writeFileSync(path.join(ARTIFACT_DIR, `portrait-${id}-raw-gl.png`), dataUrlToBuffer(res.glPng));
    fresh.set(id, { webpDataUrl: bufferToDataUrl(webpBuf, 'image/webp'), webpBytes: webpBuf.length });
    metaById.set(id, res.meta);
    console.log(
      `[render]  ${pad(id, 9)} webp ${padL(kb(webpBuf.length), 8)} (${res.meta.triangles} tris, ${res.meta.renderMs} ms) · png ${padL(kb(pngBuf.length), 8)} · ` +
        `face@(${(res.meta.faceScreen[0] * 100).toFixed(1)}%, ${(res.meta.faceScreen[1] * 100).toFixed(1)}%) · span ${res.meta.span} · y ${res.meta.worldBottom}..${res.meta.worldTop}`,
    );
  }
  console.log(`[render]  ${renderIds.length} hero(es) rendered in ${((Date.now() - tStart) / 1000).toFixed(1)} s`);

  /* 4. Verify the shipped WebPs (all 10 if available) */
  console.log('\n[verify]  shipped WebP files (decoded in-browser):');
  const verifyRows = [];
  const sheetItems = [];
  let totalBytes = 0;
  let missing = [];
  for (const id of HERO_IDS) {
    const file = path.join(ASSET_DIR, `${id}.webp`);
    if (!fs.existsSync(file)) {
      missing.push(id);
      continue;
    }
    const buf = fs.readFileSync(file);
    const dataUrl = bufferToDataUrl(buf, 'image/webp');
    const info = await page.evaluate((u) => window.__portraits.inspectImage(u), dataUrl);
    totalBytes += buf.length;
    const h = catById.get(id);
    verifyRows.push({ id, bytes: buf.length, info, name: h?.name });
    sheetItems.push({ id, name: h?.name ?? id, title: h?.title ?? '', color: h?.color ?? '#4f8bff', accent: h?.accent ?? '#ffd77a', webp: dataUrl, webpBytes: buf.length });
    console.log(
      `          ${pad(id, 9)} ${info.width}×${info.height} · ${padL(kb(buf.length), 8)} · alpha transparent ${padL(info.transparentPct + '%', 6)} (circle ${padL(info.circleTransparentPct + '%', 5)}, headroom ${padL(info.topTransparentPct + '%', 5)}) / partial ${padL(info.partialPct + '%', 5)} / opaque ${padL(info.opaquePct + '%', 5)} · corners α=[${info.corners.join(',')}] · content box [${info.contentBox?.join(', ')}]`,
    );
    if (info.width !== 256 || info.height !== 256) {
      console.error(`          !! ${id}: expected 256×256, got ${info.width}×${info.height}`);
      exitCode = 1;
    }
    if (info.corners[1] > 8) {
      console.error(`          !! ${id}: top-right corner alpha is not transparent (${info.corners.join(',')})`);
      exitCode = 1;
    }
    if (info.circleTransparentPct < 10 || info.topTransparentPct < 15) {
      console.error(`          !! ${id}: background looks filled in (transparent inside circle ${info.circleTransparentPct}%, upper headroom ${info.topTransparentPct}%)`);
      exitCode = 1;
    }
    if (buf.length > 40 * 1024) console.warn(`          !! ${id}: ${kb(buf.length)} exceeds the 40 KB budget`);
  }
  if (missing.length) console.warn(`[verify]  missing WebP file(s) for: ${missing.join(', ')}`);
  console.log(`[verify]  total shipped WebP size: ${kb(totalBytes)} across ${verifyRows.length} files (${totalBytes < 400 * 1024 ? 'under' : 'OVER'} 400 KB budget)`);

  /* 5. Contact sheet */
  if (!skipSheet && sheetItems.length === HERO_IDS.length) {
    const gpuLabel = shortGpuLabel(gpu.renderer);
    const minKb = kb(Math.min(...verifyRows.map((r) => r.bytes)));
    const maxKb = kb(Math.max(...verifyRows.map((r) => r.bytes)));
    const notes = [
      '10 / 10 英雄头像：均由现有蓝方 3D 模型（createHeroModel(heroId, \'blue\')）待机姿态稳定后渲染，取景约 10°–14° 的 3/4 侧脸。',
      '流程：1024² WebGL（MSAA · ACES · PBR+IBL · 主光/补光/双轮廓光 · 自阴影）→ 透明底直接输出（无背光圆盘、无外圈描边、无滤镜）→ 512² PNG / 256² WebP。',
      '圆形裁切安全：无地板、底座、UI 或不透明背景；模型边缘直接落在圆形头像框内，冠冕 / 狐耳 / 雉翎均单独取景，圆内保留透明留白。',
      '画幅 span：亚瑟 1.48 · 后羿 1.54 · 妲己 1.60 · 韩信 1.60 · 蔡文姬 1.54 · 廉颇 1.52 · 李白 1.52 · 貂蝉 1.56 · 悟空 1.86 · 鲁班 1.60；脸部中心 40.5%–48.5%。',
      `WebGL：${gpuLabel}（硬件）· 导出 256×256 WebP q90 · 10 张合计 ${kb(totalBytes)}，单张 ${minKb}–${maxKb}。`,
    ];
    const sheet = await page.evaluate((payload) => window.__portraits.buildContactSheet(payload), { items: sheetItems, notes });
    const sheetBuf = dataUrlToBuffer(sheet.sheet);
    fs.writeFileSync(SHEET_FILE, sheetBuf);
    console.log(`\n[sheet]   ${path.relative(ROOT, SHEET_FILE)} · ${sheet.width}×${sheet.height} · ${kb(sheetBuf.length)}`);
  } else if (!skipSheet) {
    console.warn(`\n[sheet]   skipped: missing portrait(s) ${missing.join(', ')}`);
  }

  /* 6. Summary table */
  console.log('\n[summary]');
  console.log('  id         name      webp bytes   png bytes   dimensions   face@top-left');
  for (const id of renderIds) {
    const f = fresh.get(id);
    const m = metaById.get(id);
    const pngFile = path.join(ARTIFACT_DIR, `portrait-${id}.png`);
    const pngBytes = fs.existsSync(pngFile) ? fs.statSync(pngFile).size : 0;
    console.log(
      `  ${pad(id, 10)} ${pad(catById.get(id)?.name ?? '', 8)}  ${padL(kb(f.webpBytes), 10)}  ${padL(kb(pngBytes), 10)}   ${f.webpBytes ? '256×256' : '?'}      ${(m.faceScreen[0] * 100).toFixed(1)}%, ${(m.faceScreen[1] * 100).toFixed(1)}%`,
    );
  }

  if (pageErrors.length) {
    console.error(`\n[page errors] (${pageErrors.length})`);
    for (const e of pageErrors.slice(0, 12)) console.error('  ' + e);
    exitCode = 1;
  } else {
    console.log('\n[done]    no page errors');
  }
} catch (err) {
  console.error('\n[fatal]', err?.stack || err);
  exitCode = 1;
} finally {
  try {
    await browser?.close();
  } catch {}
  try {
    await server?.close();
  } catch {}
}
process.exit(exitCode);
