import { chromium } from '@playwright/test';

/**
 * Headless performance probe. Uses SwiftShader (CPU WebGL), so absolute FPS is
 * far below a real GPU; it is useful for A/B optimisation and verifying that
 * simulation catch-up keeps real-time pace even at low frame rates.
 */
const url = process.env.BENCH_URL ?? 'http://127.0.0.1:4173/?quality=low';
const sampleMs = Number(process.env.BENCH_MS ?? 12000);
const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForSelector('#dsh-ui-root', { timeout: 60000 });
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
  return {
    state: api.getAppState(),
    simTime: api.getSnapshot().time,
    render: { ...r.renderer.info.render },
    memory: { ...r.renderer.info.memory },
    pixelRatio: r.renderer.getPixelRatio(),
    size: { width: r.renderer.domElement.width, height: r.renderer.domElement.height },
  };
});
const t0 = Date.now();
await page.waitForTimeout(sampleMs);
const after = await page.evaluate(() => {
  const api = window.__HONOR_ARENA__;
  return { state: api.getAppState(), simTime: api.getSnapshot().time };
});
const elapsed = (Date.now() - t0) / 1000;
const fps = (after.state.loop.frames - before.state.loop.frames) / elapsed;
const simDelta = after.simTime - before.simTime;
console.log(JSON.stringify({
  viewport: '1440x900',
  sampleSeconds: elapsed,
  frames: after.state.loop.frames - before.state.loop.frames,
  realFps: Number(fps.toFixed(2)),
  simSeconds: Number(simDelta.toFixed(2)),
  simSpeed: Number((simDelta / elapsed).toFixed(2)),
  frameMs: Number((1000 / Math.max(0.01, fps)).toFixed(1)),
  pixelRatio: before.pixelRatio,
  canvas: before.size,
  render: before.render,
  memory: before.memory,
  loop: after.state.loop,
}, null, 2));
await browser.close();
