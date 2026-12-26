import { chromium } from '@playwright/test';

const url = process.env.ONLINE_URL ?? 'https://tangkris1101-alt.github.io/wangzhe-arena/';
const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForSelector('#dsh-ui-root', { timeout: 60000 });
await page.waitForSelector('.screen-menu.is-active', { timeout: 60000 });
console.log('menu loaded:', await page.title());
await page.waitForTimeout(1500);
await page.locator('[data-menu="start"]').click();
await page.waitForSelector('.screen-hero-select.is-active', { timeout: 60000 });
await page.waitForFunction(() => !!document.querySelector('#hero-preview-host canvas'), null, { timeout: 30000 });
console.log('hero select + 3D preview loaded');
await page.waitForTimeout(1000);
await page.locator('[data-hs="start"]').click();
await page.waitForSelector('.screen-game.is-active', { timeout: 60000 });
await page.waitForFunction(() => window.__HONOR_ARENA__?.getSnapshot()?.heroes?.length === 10, null, { timeout: 60000 });
const snap = await page.evaluate(() => {
  const s = window.__HONOR_ARENA__.getSnapshot();
  const p = s.heroes.find((h) => h.id === s.playerEntityId);
  return { time: s.time, heroes: s.heroes.length, towers: s.towers.length, player: p?.name, screen: window.__HONOR_ARENA__.getAppState().screen };
});
console.log('online match ready:', JSON.stringify(snap));
await page.evaluate(() => window.__HONOR_ARENA__.debugWin('blue'));
await page.waitForSelector('.screen-postgame.is-active', { timeout: 60000 });
console.log('postgame reached:', (await page.locator('.screen-postgame').innerText()).includes('胜利'));
console.log('errors:', errors.length ? errors.slice(0, 10).join('\n') : '(none)');
await browser.close();
