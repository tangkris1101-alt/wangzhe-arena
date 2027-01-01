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
const footerVersion = (await page.locator('.menu-foot').innerText()).split('\n')[0];
console.log('footer version:', footerVersion);
if (!footerVersion.includes('v1.3.1')) errors.push(`unexpected footer version: ${footerVersion}`);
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
const v13 = await page.evaluate(() => {
  const q = (sel) => document.querySelector(sel);
  return {
    hintsSignal: (q('[data-hud-hints]')?.textContent ?? '').includes('信号'),
    aimHint: !!q('[data-hud-aim]'),
    targetPanel: !!q('[data-hud-target]'),
    minimap: !!q('[data-hud-minimap]'),
  };
});
console.log('hud v1.3 elements:', JSON.stringify(v13));
const v131 = await page.evaluate(() => {
  const rect = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, right: r.right, bottom: r.bottom };
  };
  return {
    skills: document.querySelectorAll('.hud-skillwheel .hc-skill').length,
    passive: document.querySelectorAll('.hud-skillwheel .hc-passive').length,
    attack: document.querySelectorAll('.hud-skillwheel .hc-attack').length,
    consoleSkills: document.querySelectorAll('.hud-console [data-hud-skill], .hud-console .hc-attack').length,
    hpMpBars: document.querySelectorAll('[data-hud-hpbar], [data-hud-mpfill], .hc-bar--hp, .hc-bar--mp').length,
    xpBar: !!document.querySelector('.hud-console .hc-bar--xp'),
    wheel: rect('.hud-skillwheel'),
    hints: rect('.hud-hints'),
    minimap: rect('.hud-minimap'),
    vw: innerWidth,
    vh: innerHeight,
  };
});
console.log('hud v1.3.1 layout:', JSON.stringify(v131));
if (
  v131.skills !== 4 ||
  v131.passive !== 1 ||
  v131.attack !== 1 ||
  v131.consoleSkills !== 0 ||
  v131.hpMpBars !== 0 ||
  !v131.xpBar ||
  !v131.wheel ||
  !v131.hints ||
  !v131.minimap ||
  v131.wheel.right < v131.vw - 24 ||
  v131.wheel.bottom < v131.vh - 24 ||
  v131.hints.bottom > v131.minimap.y
) {
  errors.push('HUD v1.3.1 layout check failed');
}
const mm = await page.locator('[data-hud-minimap]').boundingBox();
if (mm) {
  await page.mouse.click(Math.round(mm.x + mm.width * 0.65), Math.round(mm.y + mm.height * 0.35));
  await page.waitForTimeout(250);
  const ping = await page.evaluate(() => ({
    last: window.__HONOR_ARENA__.getSim().getLastPing(),
    text: document.querySelector('[data-hud-ping]')?.textContent,
  }));
  console.log('minimap ping:', JSON.stringify(ping));
}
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
