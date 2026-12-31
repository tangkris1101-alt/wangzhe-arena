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
const buildOrder = await page.locator('.build-chip__no').allTextContents();
console.log('hero select recommended order:', buildOrder.join(','));
await page.locator('[data-hs="start"]').click();
await page.waitForSelector('.screen-game.is-active', { timeout: 60000 });
await page.waitForFunction(() => window.__HONOR_ARENA__?.getSnapshot()?.heroes?.length === 10, null, { timeout: 60000 });
const snap = await page.evaluate(() => {
  const s = window.__HONOR_ARENA__.getSnapshot();
  const p = s.heroes.find((h) => h.id === s.playerEntityId);
  return { time: s.time, heroes: s.heroes.length, towers: s.towers.length, player: p?.name, screen: window.__HONOR_ARENA__.getAppState().screen };
});
console.log('online match ready:', JSON.stringify(snap));
const assist = await page.evaluate(() => {
  const q = (sel) => document.querySelector(sel);
  const p = window.__HONOR_ARENA__.getSim().getPlayer();
  return {
    autoAttack: p.autoAttack,
    autoBuy: p.autoBuy,
    toggle: q('[data-hud="toggle-auto-attack"]')?.getAttribute('aria-pressed'),
    progress: q('[data-hud-assist-progress]')?.textContent,
    next: q('[data-hud-assist-name]')?.textContent,
    quickBuy: !!q('[data-hud="quick-buy"]'),
  };
});
console.log('hud assist:', JSON.stringify(assist));
await page.keyboard.press('p');
await page.waitForSelector('.shop-layer:not([hidden])', { timeout: 15000 });
const shop = await page.evaluate(() => ({
  steps: document.querySelectorAll('.reco-step').length,
  orders: [...document.querySelectorAll('.reco-step__order')].map((e) => e.textContent),
  nextCard: document.querySelectorAll('.shop-card.is-next').length,
  nextLabel: document.querySelector('[data-shop-buy-next-label]')?.textContent,
  autoBuySwitch: document.querySelector('[data-shop-toggle="auto-buy"]')?.getAttribute('aria-checked'),
  foot: document.querySelector('[data-shop-reco]')?.textContent,
}));
console.log('shop build panel:', JSON.stringify(shop));
await page.keyboard.press('p');
await page.waitForSelector('.shop-layer', { state: 'hidden' });
await page.evaluate(() => window.__HONOR_ARENA__.debugWin('blue'));
await page.waitForSelector('.screen-postgame.is-active', { timeout: 60000 });
console.log('postgame reached:', (await page.locator('.screen-postgame').innerText()).includes('胜利'));
console.log('errors:', errors.length ? errors.slice(0, 10).join('\n') : '(none)');
await browser.close();
