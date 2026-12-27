import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve('docs/screenshots');
fs.mkdirSync(outDir, { recursive: true });
const url = process.env.SHOT_URL ?? 'http://127.0.0.1:4173/?quality=high&autoQuality=0';

const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});

async function shot(name, wait = 800) {
  await page.waitForTimeout(wait);
  const file = path.join(outDir, name);
  await page.screenshot({ path: file });
  console.log('saved', path.relative(process.cwd(), file));
}

await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForSelector('#dsh-ui-root', { timeout: 60000 });
await page.waitForTimeout(4500);
await shot('menu.png', 500);

// Codex modal
await page.locator('[data-menu="codex"]').click();
await page.waitForSelector('.modal-layer:not([hidden])');
await shot('codex.png', 1700);
await page.locator('[data-modal-close]').first().click();
await page.waitForTimeout(500);

// Hero select
await page.locator('[data-menu="start"]').click();
await page.waitForSelector('.screen-hero-select.is-active');
await page.waitForTimeout(1500);
await page.locator('[data-hero-card="daji"]').click();
await page.waitForTimeout(2500);
await page.mouse.move(1300, 300);
await shot('hero-select.png', 800);

// Start match
await page.locator('[data-hs="start"]').click();
await page.waitForSelector('.screen-game.is-active', { timeout: 30000 });
await page.waitForFunction(() => window.__HONOR_ARENA__?.getSnapshot()?.heroes?.length === 10, null, { timeout: 60000 });
await page.waitForTimeout(5000);
await shot('game-start.png', 500);

// Shop
await page.keyboard.press('p');
await page.waitForSelector('.shop-layer:not([hidden])');
await shot('shop.png', 5000);
await page.keyboard.press('p');
await page.waitForSelector('.shop-layer', { state: 'hidden' });
await page.waitForTimeout(800);

// Advance the real simulation + AI to a mid-lane skirmish, then let the app render.
await page.evaluate(() => {
  const api = window.__HONOR_ARENA__;
  const s = api.getSim();
  const ai = api.getAIController();
  const p = s.getPlayer();
  p.pos.x = -14;
  p.pos.z = 14;
  const dt = 1 / 30;
  for (let i = 0; i < 34 * 30; i++) {
    s.step(dt);
    ai?.update(dt);
    if (s.state.phase !== 'playing') break;
  }
});
await page.waitForTimeout(6000);
await shot('gameplay.png', 800);

// Pause menu
await page.keyboard.press('Escape');
await page.waitForSelector('.pause-layer:not([hidden])');
await shot('pause.png', 800);
await page.locator('button[data-pause-action="resume"]').click();
await page.waitForSelector('.pause-layer', { state: 'hidden' });
await page.waitForTimeout(600);

// Postgame (debug win for a deterministic victory screenshot)
await page.evaluate(() => {
  const api = window.__HONOR_ARENA__;
  api.debugWin('blue');
  api.finishMatch();
});
await page.waitForSelector('.screen-postgame.is-active', { timeout: 30000 });
await shot('postgame.png', 2200);

console.log('page errors:', errors.length ? errors.slice(0, 10).join('\n') : '(none)');
await browser.close();
