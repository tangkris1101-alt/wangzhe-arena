import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const url = process.env.SMOKE_URL ?? 'http://127.0.0.1:4173';
const outDir = path.resolve('artifacts');
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const logs = [];
page.on('console', (msg) => {
  if (msg.type() === 'error' || msg.type() === 'warning') logs.push(`[${msg.type()}] ${msg.text()}`);
});
page.on('pageerror', (err) => logs.push(`[pageerror] ${err.stack ?? err.message}`));

async function shot(name) {
  const file = path.join(outDir, name);
  await page.screenshot({ path: file });
  console.log('screenshot:', file);
}

await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForSelector('#dsh-ui-root', { timeout: 30000 });
await page.waitForTimeout(3500);
await shot('smoke-01-menu.png');
console.log('screen:', await page.evaluate(() => window.__HONOR_ARENA__?.getAppState()));

await page.locator('[data-menu="start"]').click();
await page.waitForTimeout(2500);
await shot('smoke-02-heroselect.png');
console.log('screen:', await page.evaluate(() => window.__HONOR_ARENA__?.getAppState()));

await page.locator('[data-hero-card="daji"]').click();
await page.waitForTimeout(1800);
await shot('smoke-03-daji.png');

await page.locator('[data-hs="start"]').click();
await page.waitForTimeout(4000);
await shot('smoke-04-game.png');
const snap = await page.evaluate(() => {
  const api = window.__HONOR_ARENA__;
  return api?.getSnapshot();
});
console.log('game snapshot:', snap ? {
  time: snap.time,
  heroes: snap.heroes.length,
  towers: snap.towers.length,
  monsters: snap.monsters.length,
  player: snap.heroes.find((h) => h.isPlayer)?.name,
} : null);
console.log('state:', await page.evaluate(() => window.__HONOR_ARENA__?.getAppState()));

await page.waitForTimeout(3000);
await shot('smoke-05-game-later.png');
console.log('--- console issues ---');
console.log(logs.length ? logs.slice(0, 40).join('\n') : '(none)');
await browser.close();
