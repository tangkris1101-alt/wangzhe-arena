import { chromium } from '@playwright/test';

/**
 * Headless performance probe.
 *
 * Default: SwiftShader (CPU WebGL) at ?quality=low — suitable for CI and A/B
 * optimisation, but absolute FPS is far below a real GPU.
 *
 * `--gpu` (or BENCH_GPU=1): hardware WebGL through ANGLE (D3D11 on Windows),
 * defaulting to ?quality=high. Useful for real GPU acceptance and for proving
 * the renderer is not silently falling back to software. The script fails if
 * a GPU run still reports SwiftShader/llvmpipe.
 *
 * Flags: --gpu, --quality=low|medium|high, --angle=d3d11|gl|metal
 * Env: BENCH_URL, BENCH_MS, BENCH_GPU, BENCH_ANGLE, BENCH_QUALITY,
 *      BENCH_VIEWPORT (e.g. 1920x1080), BENCH_DPR (e.g. 2)
 */
function flag(name) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : undefined;
}

const gpu = process.argv.includes('--gpu') || process.env.BENCH_GPU === '1';
const angle = flag('angle') ?? process.env.BENCH_ANGLE ?? (process.platform === 'win32' ? 'd3d11' : 'gl');
const target = new URL(process.env.BENCH_URL ?? 'http://127.0.0.1:4173/');
const quality = flag('quality') ?? process.env.BENCH_QUALITY ?? target.searchParams.get('quality') ?? (gpu ? 'high' : 'low');
target.searchParams.set('quality', quality);
target.searchParams.set('autoQuality', '0');
const url = target.toString();
const sampleMs = Number(process.env.BENCH_MS ?? 12000);
const [vw, vh] = (process.env.BENCH_VIEWPORT ?? '1440x900').split('x').map(Number);
const viewport = { width: vw || 1440, height: vh || 900 };
const deviceScaleFactor = Number(process.env.BENCH_DPR ?? 1) || 1;
const browser = await chromium.launch({
  headless: true,
  args: gpu
    ? ['--enable-gpu', '--ignore-gpu-blocklist', `--use-angle=${angle}`]
    : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox'],
});
const page = await browser.newPage({ viewport, deviceScaleFactor });
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForSelector('#dsh-ui-root', { timeout: 60000 });
const webglRenderer = await page.evaluate(() => {
  const c = document.createElement('canvas');
  const gl = c.getContext('webgl2') ?? c.getContext('webgl');
  if (!gl) return null;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
});
await page.waitForTimeout(1200);
await page.locator('[data-menu="start"]').click();
await page.waitForSelector('.screen-hero-select.is-active', { timeout: 60000 });
await page.waitForTimeout(600);
await page.locator('[data-hs="start"]').click();
await page.waitForSelector('.screen-game.is-active', { timeout: 60000 });
await page.waitForFunction(() => window.__HONOR_ARENA__?.getSnapshot()?.heroes?.length === 10, null, { timeout: 60000 });
await page.waitForTimeout(4000);
const before = await page.evaluate(() => {
  const api = window.__HONOR_ARENA__;
  const r = api.getRenderer();
  // Accumulate render stats across every pass of a presented frame (scene,
  // bloom, tonemap, …) instead of reading only the last composer pass.
  r.renderer.info.autoReset = false;
  r.renderer.info.reset();
  return {
    state: api.getAppState(),
    simTime: api.getSnapshot().time,
    memory: { ...r.renderer.info.memory },
    pixelRatio: r.renderer.getPixelRatio(),
    size: { width: r.renderer.domElement.width, height: r.renderer.domElement.height },
  };
});
const t0 = Date.now();
await page.waitForTimeout(sampleMs);
const after = await page.evaluate(() => {
  const api = window.__HONOR_ARENA__;
  const r = api.getRenderer().renderer;
  const info = { ...r.info.render };
  r.info.autoReset = true;
  return { state: api.getAppState(), simTime: api.getSnapshot().time, info };
});
const elapsed = (Date.now() - t0) / 1000;
const frames = after.state.loop.frames - before.state.loop.frames;
const fps = frames / elapsed;
const simDelta = after.simTime - before.simTime;
const software = !webglRenderer || /swiftshader|llvmpipe|software|basic render/i.test(webglRenderer);
const perFrame = (n) => Math.round(n / Math.max(1, frames));
console.log(JSON.stringify({
  backend: gpu ? 'gpu' : 'swiftshader',
  angle: gpu ? angle : 'swiftshader',
  url,
  quality,
  webglRenderer,
  viewport: `${viewport.width}x${viewport.height}@${deviceScaleFactor}x`,
  deviceScaleFactor,
  sampleSeconds: elapsed,
  frames,
  actualQuality: after.state.quality,
  realFps: Number(fps.toFixed(2)),
  simSeconds: Number(simDelta.toFixed(2)),
  simSpeed: Number((simDelta / elapsed).toFixed(2)),
  frameMs: Number((1000 / Math.max(0.01, fps)).toFixed(1)),
  pixelRatio: before.pixelRatio,
  canvas: before.size,
  render: {
    callsPerFrame: perFrame(after.info.calls),
    trianglesPerFrame: perFrame(after.info.triangles),
    pointsPerFrame: perFrame(after.info.points),
    linesPerFrame: perFrame(after.info.lines),
  },
  memory: before.memory,
  loop: after.state.loop,
}, null, 2));
await browser.close();

if (gpu && software) {
  console.error(`[benchmark] --gpu was requested but WebGL is still software: ${webglRenderer ?? 'no WebGL context'}`);
  process.exitCode = 1;
}
