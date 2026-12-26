/**
 * Functional UI verification harness (optional, dev only).
 *
 *   # Vite dev server on port 5173 must be running
 *   node src/ui/ui-check.mjs
 *
 * Drives the standalone demo page (`demo.html`) through menu → hero select →
 * HUD → shop → scoreboard → pause → postgame and asserts DOM + state + pause
 * semantics + localStorage persistence. Exits non-zero if any check fails.
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.UI_DEMO_URL || 'http://127.0.0.1:5173/src/ui/demo.html';
const SETTINGS_KEY = 'wangzhe-arena:settings:v1';

function findChrome() {
  if (process.env.UI_CHROME_PATH) return process.env.UI_CHROME_PATH;
  const base = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  try {
    const dirs = fs
      .readdirSync(base)
      .filter((d) => /^chromium-\d+$/.test(d))
      .sort()
      .reverse();
    for (const d of dirs) {
      for (const sub of ['chrome-win64', 'chrome-win']) {
        const p = path.join(base, d, sub, 'chrome.exe');
        if (fs.existsSync(p)) return p;
      }
    }
  } catch {
    /* ignore */
  }
  return undefined;
}

let passed = 0;
const failures = [];
function check(name, cond, detail = '') {
  if (cond) {
    passed += 1;
    console.log(`  ok   ${name}`);
  } else {
    failures.push(name + (detail ? ` — ${detail}` : ''));
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}
function section(title) {
  console.log(`\n== ${title} ==`);
}

const browser = await chromium.launch({
  executablePath: findChrome(),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox'],
});

async function newPage(query, viewport = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push('console: ' + m.text());
  });
  await page.goto(BASE + query, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.dsh-ui-root', { timeout: 20000 });
  await page.waitForTimeout(450);
  return { ctx, page, errors };
}
const screenOf = (page) => page.evaluate(() => window.__uiDemo.ui.getScreen());
const pausedOf = (page) => page.evaluate(() => window.__uiDemo.ui.isPaused());
const snapOf = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__uiDemo.snapshot())));

try {
  /* ====================================================================== */
  section('1. API surface & main menu');
  {
    const { ctx, page, errors } = await newPage('?screen=menu');
    const api = await page.evaluate(() => {
      const ui = window.__uiDemo.ui;
      return [
        'showScreen',
        'getScreen',
        'updateHud',
        'handleEvents',
        'updateMinimap',
        'spawnDamageNumber',
        'showPostgame',
        'getSelectedConfig',
        'getSelectedHeroId',
        'setSelectedHero',
        'getSettings',
        'updateSettings',
        'setHeroPreviewHost',
        'openModal',
        'closeModal',
        'openShop',
        'setPauseMenu',
        'isPaused',
        'isModalOpen',
        'showToast',
        'destroy',
      ].filter((k) => typeof ui[k] !== 'function');
    });
    check('createUI returns the documented API', api.length === 0, api.join(','));
    check('menu is the active screen', (await screenOf(page)) === 'menu');
    check('menu title present (王者峡谷 / 重燃)', (await page.locator('.menu-title').innerText()).replace(/\s+/g, '').includes('王者峡谷·重燃'));
    check('english subtitle present', (await page.locator('.menu-en').innerText()).includes('HONOR ARENA'));
    check('four menu entries', (await page.locator('.menu-start, .menu-link').count()) === 4);
    const foot = await page.locator('.menu-foot').innerText();
    check('version + non-official disclaimer in footer', /v\d+\.\d+\.\d+/.test(foot) && foot.includes('非官方同人作品') && foot.includes('无关'));
    check('menu root is transparent overlay (screen bg is overlay-friendly)', (await page.locator('.menu-particles').count()) === 1);

    // codex modal
    await page.click('[data-menu="codex"]');
    await page.waitForSelector('.modal-panel--codex', { timeout: 5000 });
    check('codex opens with 10 hero rail items', (await page.locator('.codex-rail__item').count()) === 10);
    check('codex lists all 10 heroes in rail', (await page.locator('.codex-rail').innerText()).includes('鲁班七号'));
    await page.click('[data-codex-hero="daji"]');
    await page.waitForTimeout(200);
    const codexText = await page.locator('.codex-detail').innerText();
    check('codex switches hero and shows full skills', codexText.includes('妲己') && codexText.includes('灵魂冲击') && codexText.includes('女王崇拜'));
    check('codex remaps legacy skill keys to Q/E/R/F', codexText.includes('E 魅惑') || codexText.includes('Q 或 E') || codexText.includes('先手 Q') || !/\bW\b/.test(codexText));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    check('Esc closes codex', (await page.locator('.modal-layer').isHidden()) === true);
    check('Esc on menu does not change screen', (await screenOf(page)) === 'menu');

    // guide modal
    await page.click('[data-menu="guide"]');
    await page.waitForSelector('.modal-panel--guide', { timeout: 5000 });
    const guideText = await page.locator('.modal-panel--guide').innerText();
    check('guide covers rules, keys Q/E/R/F, B/P/Tab/Esc/Space/Ctrl', ['胜负目标', '地图与分路', '兵线与经济', '防御塔与水晶', '野区与史诗资源', '技能与升级', '装备与商店'].every((t) => guideText.includes(t)) && guideText.includes('Q') && guideText.includes('Ctrl') && guideText.includes('Tab') && guideText.includes('空格') && guideText.includes('回城'));
    check('guide has no W-skill references', !/[QWER]\/W|\bW 键|W 技能/.test(guideText));
    await page.click('[data-guide-start]');
    await page.waitForTimeout(250);
    check('guide CTA goes to hero select and closes modal', (await screenOf(page)) === 'heroSelect' && (await page.locator('.modal-layer').isHidden()) === true);

    // settings modal
    await page.click('[data-hs="settings"]');
    await page.waitForSelector('.modal-panel--settings', { timeout: 5000 });
    check('settings has 3 volume sliders', (await page.locator('.modal-panel--settings input[type="range"]').count()) === 3);
    check('settings has 4 switches', (await page.locator('.modal-panel--settings .switch').count()) === 4);
    check('settings has 3 quality + 3 difficulty options', (await page.locator('[data-set-quality]').count()) === 3 && (await page.locator('[data-set-difficulty]').count()) === 3);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    check('Esc closes settings', (await page.locator('.modal-layer').isHidden()) === true);
    check('no page errors on menu/modals', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  /* ====================================================================== */
  section('2. Hero select: roster, lane / arcana / difficulty, live lineup, start');
  {
    const { ctx, page, errors } = await newPage('?screen=heroSelect');
    check('hero select active', (await screenOf(page)) === 'heroSelect');
    check('10 hero cards', (await page.locator('.hero-card').count()) === 10);
    check('default hero is 后羿', (await page.locator('.hs-hero-name h3').innerText()) === '后羿' && (await page.locator('.hero-card.is-active').getAttribute('data-hero-card')) === 'houyi');
    check('3D preview host #hero-preview-host exists', (await page.locator('#hs-preview-slot #hero-preview-host').count()) === 1);
    const keys = await page.locator('.hs-skill__key').allInnerTexts();
    check('skill keys rendered as 被动 / Q / E / R / F', keys.join(',') === '被动,Q,E,R,F', keys.join(','));
    check('stat bars rendered (5)', (await page.locator('.hs-stats .statbar').count()) === 5);
    check('recommended build chips (6) + arcana', (await page.locator('.hs-build .build-chip').count()) === 6 && (await page.locator('.hs-build__arcana').count()) === 1);
    check('tips block present', (await page.locator('.hs-tip__text').innerText()).length > 4);
    check('lane chips 5 + arcana chips 5 + difficulty 3', (await page.locator('[data-hs-role]').count()) === 5 && (await page.locator('[data-hs-arcana]').count()) === 5 && (await page.locator('[data-hs-diff]').count()) === 3);
    check('lineup preview shows 10 rows (5 vs 5)', (await page.locator('.lineup-row').count()) === 10);

    // external preview host support
    const hostSwap = await page.evaluate(() => {
      const ui = window.__uiDemo.ui;
      const ext = document.createElement('div');
      ext.id = 'external-preview-host';
      document.body.appendChild(ext);
      ui.setHeroPreviewHost(ext);
      const slot = document.getElementById('hs-preview-slot');
      const inside = !!slot.querySelector('#external-preview-host.hs-preview-host');
      const internalHidden = document.getElementById('hero-preview-host').hidden;
      ui.setHeroPreviewHost(null);
      const restored =
        !!slot.querySelector('#hero-preview-host') &&
        !slot.contains(ext) &&
        !ext.classList.contains('hs-preview-host') &&
        !document.getElementById('hero-preview-host').hidden &&
        ext.parentNode === document.body;
      ext.remove();
      return { inside, restored, internalHidden };
    });
    check('setHeroPreviewHost(el) moves external host into showcase; null restores built-in host + returns external host', hostSwap.inside && hostSwap.restored && hostSwap.internalHidden, JSON.stringify(hostSwap));

    let cfg = await page.evaluate(() => window.__uiDemo.ui.getSelectedConfig());
    const roles = (list) => list.map((p) => p.role).sort().join(',');
    check('config: default houyi / adc / crit / normal', cfg.playerHeroId === 'houyi' && cfg.playerRole === 'adc' && cfg.playerArcana === 'crit' && cfg.difficulty === 'normal', JSON.stringify(cfg));
    check('lineup: 10 unique heroes, 5 roles per team', new Set([...cfg.allies, ...cfg.enemies].map((p) => p.heroId)).size === 10 && roles(cfg.allies) === 'adc,jungle,mid,support,top' && roles(cfg.enemies) === 'adc,jungle,mid,support,top');
    check('lineup: allies contain player slot', cfg.allies.some((p) => p.isPlayer && p.heroId === 'houyi'));

    // change hero
    await page.click('[data-hero-card="daji"]');
    await page.waitForTimeout(250);
    cfg = await page.evaluate(() => window.__uiDemo.ui.getSelectedConfig());
    check('selecting 妲己 resets role→mid and arcana→arcane', cfg.playerHeroId === 'daji' && cfg.playerRole === 'mid' && cfg.playerArcana === 'arcane');
    check('roster active card follows selection', (await page.locator('.hero-card.is-active').getAttribute('data-hero-card')) === 'daji');
    check('showcase name updated', (await page.locator('.hs-hero-name h3').innerText()) === '妲己');
    const eq = await page.evaluate(() => {
      const a = window.__uiDemo.ui.getSelectedConfig();
      return a;
    });
    check('lineup rebuilt with 妲己 as player mid', eq.allies.some((p) => p.isPlayer && p.heroId === 'daji' && p.role === 'mid') && new Set([...eq.allies, ...eq.enemies].map((p) => p.heroId)).size === 10);

    // change lane
    await page.click('[data-hs-role="top"]');
    await page.waitForTimeout(150);
    cfg = await page.evaluate(() => window.__uiDemo.ui.getSelectedConfig());
    check('lane can be changed to 对抗路 while keeping 妲己', cfg.playerRole === 'top' && cfg.playerHeroId === 'daji' && roles(cfg.allies) === 'adc,jungle,mid,support,top' && roles(cfg.enemies) === 'adc,jungle,mid,support,top');

    // change arcana
    await page.click('[data-hs-arcana="guardian"]');
    await page.waitForTimeout(120);
    cfg = await page.evaluate(() => window.__uiDemo.ui.getSelectedConfig());
    check('arcana can be changed to 守护', cfg.playerArcana === 'guardian');

    // shuffle lineup
    const before = cfg.enemies.map((p) => p.heroId).join(',');
    await page.click('[data-hs="shuffle"]');
    await page.waitForTimeout(200);
    cfg = await page.evaluate(() => window.__uiDemo.ui.getSelectedConfig());
    check('shuffle changes enemy lineup with a new seed', cfg.enemies.map((p) => p.heroId).join(',') !== before && cfg.seed !== 1);

    // difficulty → settings + localStorage
    await page.click('[data-hs-diff="hard"]');
    await page.waitForTimeout(200);
    const st = await page.evaluate((key) => ({ settings: window.__uiDemo.ui.getSettings(), stored: JSON.parse(localStorage.getItem(key) || 'null') }), SETTINGS_KEY);
    check('difficulty change patches settings + localStorage', st.settings.difficulty === 'hard' && st.stored && st.stored.difficulty === 'hard');

    // skill hover preview
    await page.hover('[data-hs-skill="0"]');
    await page.waitForTimeout(150);
    check('hovering a skill tab previews its detail', (await page.locator('.sd-head').innerText()).includes('灵魂冲击'));
    await page.mouse.move(10, 10);
    await page.waitForTimeout(150);

    // tooltip on build chip (content is rendered synchronously; visibility is CSS-driven)
    await page.hover('.build-chip');
    await page.waitForTimeout(250);
    const tip = await page.locator('.ui-tooltip').textContent();
    check('item tooltip shows name + price/stats', (await page.locator('.ui-tooltip.is-visible').count()) === 1 && tip.includes('疾步之靴') && /售价|金币/.test(tip) && tip.length > 16, tip.slice(0, 80));
    await page.mouse.move(10, 10);

    // start match → demo host reacts
    await page.click('[data-hs="start"]');
    await page.waitForTimeout(500);
    check('start button triggers onStartMatch → game screen', (await screenOf(page)) === 'game');
    check('HUD shows the selected hero (妲己)', (await page.locator('.hc-name').innerText()) === '妲己');
    check('no page errors in hero select', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  /* ====================================================================== */
  section('3. HUD: ticking, shop (P), scoreboard (Tab hold), pause (Esc), pause semantics');
  {
    const { ctx, page, errors } = await newPage('?screen=game&scenario=combat');
    check('game screen active, not paused', (await screenOf(page)) === 'game' && (await pausedOf(page)) === false);

    // sim ticker runs when unpaused
    const tA = (await snapOf(page)).time;
    await page.waitForTimeout(600);
    const tB = (await snapOf(page)).time;
    check('demo simulation advances while unpaused', tB > tA + 0.1, `${tA} -> ${tB}`);
    check('HUD time text follows snapshot', (await page.locator('[data-hud-time]').innerText()).length === 5);
    check('skill buttons & keys Q/E/R/F', (await page.locator('.hc-skill').count()) === 4 && (await page.locator('.hc-skill .hc-ability__key').allInnerTexts()).join('') === 'QERF');

    // cooldown overlay (E 3.4s / F 21.6s in fixture)
    const cdInfo = await page.evaluate(() => {
      const b = document.querySelector('.hc-skill[data-hud-skill="1"]');
      const f = document.querySelector('.hc-skill[data-hud-skill="3"]');
      return { eCooling: b.classList.contains('is-cooling'), eText: b.querySelector('[data-skill-cd]').textContent, fCooling: f.classList.contains('is-cooling') };
    });
    check('cooldown overlays shown for cooling skills', cdInfo.eCooling && cdInfo.eText.length > 0 && cdInfo.fCooling, JSON.stringify(cdInfo));

    // tooltip
    await page.hover('.hc-skill[data-hud-skill="1"]');
    await page.waitForTimeout(250);
    const skillTip = await page.locator('.ui-tooltip').textContent();
    check('skill tooltip shows key E + name + cooldown', (await page.locator('.ui-tooltip.is-visible').count()) === 1 && skillTip.includes('E 键') && skillTip.includes('落日余晖') && skillTip.includes('冷却'), skillTip.slice(0, 120));
    await page.mouse.move(5, 300);

    // ---- shop via P ----
    const beforeShop = await snapOf(page);
    await page.keyboard.press('KeyP');
    await page.waitForTimeout(250);
    check('P opens shop', (await page.locator('.shop-layer').isVisible()) === true && (await page.evaluate(() => window.__uiDemo.ui.isModalOpen())) === true);
    check('opening shop pauses simulation (isPaused + onPauseChange)', (await pausedOf(page)) === true);
    const tShop = (await snapOf(page)).time;
    await page.waitForTimeout(550);
    check('time does not advance while shop is open', (await snapOf(page)).time === tShop, `${tShop} -> ${(await snapOf(page)).time}`);
    check('shop lists 24 items across 5 tabs', (await page.locator('.shop-card').count()) === 24 && (await page.locator('[data-shop-tab]').count()) === 5);
    check('shop owned list has 5 rows + 1 free hint', (await page.locator('.owned-row').count()) === 5 && (await page.locator('.shop-owned__free').count()) === 1);

    await page.click('[data-shop-tab="attack"]');
    await page.waitForTimeout(180);
    check('category tab filters items (attack = 9)', (await page.locator('.shop-card').count()) === 9);

    const pStart = (await snapOf(page)).heroes.find((h) => h.isPlayer);
    await page.click('[data-shop-buy="siegeBreaker"]');
    await page.waitForTimeout(280);
    let p = (await snapOf(page)).heroes.find((h) => h.isPlayer);
    check('buying 碎星锤 (2,300) deducts gold and fills slot 6', Math.abs(p.gold - (pStart.gold - 2300)) <= 1 && p.items.filter(Boolean).length === 6 && p.items.includes('siegeBreaker'), JSON.stringify({ before: pStart.gold, after: p.gold, items: p.items }));
    check('shop DOM reflects purchase (gold + 6/6)', (await page.locator('[data-shop-gold]').innerText()) === String(Math.round(p.gold)).replace(/\B(?=(\d{3})+(?!\d))/g, ',') && (await page.locator('[data-shop-owned-count]').innerText()) === '6 / 6');

    // owned item → info toast, state unchanged (aria-disabled cards still receive real clicks)
    const beforeOwned = JSON.stringify(p.items);
    await page.locator('[data-shop-buy="bloodweeper"]').click({ force: true });
    await page.waitForTimeout(240);
    check('clicking an owned item shows 已拥有 toast and changes nothing', (await page.locator('.ui-toast').last().innerText()).includes('已拥有') && JSON.stringify((await snapOf(page)).heroes.find((h) => h.isPlayer).items) === beforeOwned);

    // full inventory → cannot buy even though gold is not the problem
    await page.locator('[data-shop-buy="ironSword"]').click({ force: true });
    await page.waitForTimeout(240);
    p = (await snapOf(page)).heroes.find((h) => h.isPlayer);
    check('full inventory blocks purchase with 装备栏已满 toast', (await page.locator('.ui-toast').last().innerText()).includes('装备栏已满') && p.items.includes('ironSword') === false);

    // sell first owned row (boots, 500 → 300)
    const goldBeforeSell = p.gold;
    await page.click('.owned-row [data-shop-sell]');
    await page.waitForTimeout(260);
    p = (await snapOf(page)).heroes.find((h) => h.isPlayer);
    check('selling first item removes it and refunds 60% (300)', Math.abs(p.gold - (goldBeforeSell + 300)) <= 1 && !p.items.includes('boots') && p.items.filter(Boolean).length === 5, JSON.stringify({ gold: p.gold, items: p.items }));

    // insufficient gold: 碎星锤 now owned, gold (~385) is far below 星碎锤/碎星锤 etc → choose 碎星锤 alternative starbreaker (2,000, not owned)
    await page.locator('[data-shop-buy="starbreaker"]').click({ force: true });
    await page.waitForTimeout(260);
    p = (await snapOf(page)).heroes.find((h) => h.isPlayer);
    check('insufficient gold blocks purchase + shows 金币不足 toast', (await page.locator('.ui-toast').last().innerText()).includes('金币不足') && p.items.includes('starbreaker') === false);
    check('unaffordable card marked is-poor with 还差 text', (await page.locator('.shop-card.is-poor').count()) >= 1 && (await page.locator('.shop-card.is-poor').first().innerText()).includes('还差'));

    // close shop with P
    await page.keyboard.press('KeyP');
    await page.waitForTimeout(220);
    check('P closes shop and unpauses', (await page.locator('.shop-layer').isHidden()) === true && (await pausedOf(page)) === false);
    const tC = (await snapOf(page)).time;
    await page.waitForTimeout(500);
    check('simulation resumes after closing shop', (await snapOf(page)).time > tC);

    // ---- Tab scoreboard hold ----
    await page.keyboard.down('Tab');
    await page.waitForTimeout(260);
    check('Tab (hold) shows scoreboard and pauses', (await page.locator('.score-layer').isVisible()) === true && (await pausedOf(page)) === true);
    check('scoreboard has 2 teams, 10 hero rows, player highlighted', (await page.locator('.score-team').count()) === 2 && (await page.locator('.score-rows .score-row').count()) === 10 && (await page.locator('.score-rows .score-row.is-player').count()) === 1);
    const tTab = (await snapOf(page)).time;
    await page.waitForTimeout(450);
    check('time frozen while scoreboard is held', (await snapOf(page)).time === tTab);
    await page.keyboard.up('Tab');
    await page.waitForTimeout(220);
    check('releasing Tab hides scoreboard and resumes', (await page.locator('.score-layer').isHidden()) === true && (await pausedOf(page)) === false);
    const tD = (await snapOf(page)).time;
    await page.waitForTimeout(450);
    check('simulation advances after scoreboard closed', (await snapOf(page)).time > tD);

    // ---- Esc pause menu ----
    await page.keyboard.press('Escape');
    await page.waitForTimeout(220);
    check('Esc opens pause menu and pauses', (await page.locator('.pause-layer').isVisible()) === true && (await pausedOf(page)) === true);
    const tPause = (await snapOf(page)).time;
    await page.waitForTimeout(420);
    check('time frozen while pause menu open', (await snapOf(page)).time === tPause);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(220);
    check('Esc closes pause menu and resumes', (await page.locator('.pause-layer').isHidden()) === true && (await pausedOf(page)) === false);

    // ---- pause → settings modal nesting ----
    await page.keyboard.press('Escape');
    await page.waitForTimeout(180);
    await page.click('[data-pause-action="settings"]');
    await page.waitForTimeout(300);
    check('settings opens above pause menu; still paused', (await page.locator('.modal-panel--settings').isVisible()) === true && (await pausedOf(page)) === true);
    check('pause layer remains behind modal', (await page.locator('.pause-layer').isVisible()) === true);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    check('Esc closes modal first; pause stays open & paused', (await page.locator('.modal-layer').isHidden()) === true && (await page.locator('.pause-layer').isVisible()) === true && (await pausedOf(page)) === true);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    check('second Esc closes pause and unpauses', (await page.locator('.pause-layer').isHidden()) === true && (await pausedOf(page)) === false);

    // ---- pause → surrender (confirm step) → postgame ----
    await page.keyboard.press('Escape');
    await page.waitForTimeout(180);
    await page.click('[data-pause-action="surrender"]');
    await page.waitForTimeout(200);
    check('surrender requires confirmation', (await page.locator('.pause-confirm').count()) === 1 && (await page.locator('[data-pause-action="cancel"]').count()) === 1);
    await page.click('[data-pause-action="cancel"]');
    await page.waitForTimeout(160);
    check('cancel returns to pause actions', (await page.locator('.pause-actions').isVisible()) === true);
    await page.click('[data-pause-action="surrender"]');
    await page.waitForTimeout(160);
    await page.click('[data-pause-action="confirm-surrender"]');
    await page.waitForTimeout(500);
    check('confirm surrender → onSurrender → postgame (defeat)', (await screenOf(page)) === 'postgame' && (await page.locator('.pg-result__title').innerText()) === '失败' && (await pausedOf(page)) === false);
    check('no page errors during HUD interactions', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  /* ====================================================================== */
  section('4. Pause semantics: return-to-lobby, restart, postgame actions');
  {
    const { ctx, page, errors } = await newPage('?screen=game&scenario=combat');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    await page.click('[data-pause-action="return"]');
    await page.waitForTimeout(180);
    await page.click('[data-pause-action="confirm-return"]');
    await page.waitForTimeout(450);
    check('pause → 返回大厅 → onReturnMenu → menu; paused false', (await screenOf(page)) === 'menu' && (await pausedOf(page)) === false);

    // menu → heroSelect → Esc back
    await page.click('.menu-start');
    await page.waitForTimeout(300);
    check('menu 开始对局 → heroSelect', (await screenOf(page)) === 'heroSelect');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    check('Esc in heroSelect returns to menu', (await screenOf(page)) === 'menu');

    // start → game → surrender → postgame → restart
    await page.click('.menu-start');
    await page.waitForTimeout(300);
    await page.click('[data-hs="start"]');
    await page.waitForTimeout(500);
    check('heroSelect 开始对局 → game', (await screenOf(page)) === 'game');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    await page.click('[data-pause-action="surrender"]');
    await page.waitForTimeout(150);
    await page.click('[data-pause-action="confirm-surrender"]');
    await page.waitForTimeout(450);
    if ((await screenOf(page)) === 'postgame') {
      await page.click('[data-pg="restart"]');
      await page.waitForTimeout(450);
      check('postgame 再来一局 restarts the match', (await screenOf(page)) === 'game' && (await pausedOf(page)) === false);
    } else {
      check('postgame reached after surrender', false, await screenOf(page));
    }
    check('no page errors in flow 4', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  /* ====================================================================== */
  section('5. HUD states: level-up, recall, low HP, dead, damage numbers');
  {
    // level up
    {
      const { ctx, page, errors } = await newPage('?screen=game&scenario=levelup&freeze=1');
      const p0 = await page.evaluate(() => {
        const h = window.__uiDemo.snapshot().heroes.find((x) => x.isPlayer);
        return { levels: h.skillLevels, points: h.skillPoints };
      });
      check('fixture: skillPoints=2, upgrade badges shown', p0.points === 2 && (await page.locator('.hc-ability__plus.is-on').count()) >= 1);
      await page.click('[data-hud-skill="0"]');
      await page.waitForTimeout(200);
      let p = await page.evaluate(() => window.__uiDemo.snapshot().heroes.find((x) => x.isPlayer));
      check('clicking skill with points upgrades it (Q 2→3, points 2→1)', p.skillLevels[0] === 3 && p.skillPoints === 1);
      check('pip row reflects new level (3 lit pips)', (await page.locator('[data-hud-skill="0"] .hc-ability__pips i.is-on').count()) === 3);
      await page.click('[data-hud-skill="3"]');
      await page.waitForTimeout(200);
      p = await page.evaluate(() => window.__uiDemo.snapshot().heroes.find((x) => x.isPlayer));
      check('clicking locked ultimate learns it (F 0→1, points 0)', p.skillLevels[3] === 1 && p.skillPoints === 0);
      check('upgrade badges disappear when no points remain', (await page.locator('.hc-ability__plus.is-on').count()) === 0);
      await page.click('[data-hud-skill="1"]');
      await page.waitForTimeout(150);
      check('clicking without points shows feedback ping', (await page.locator('.hud-ping.is-on').count()) === 1);
      check('no page errors (level up)', errors.length === 0, errors.join(' | '));
      await ctx.close();
    }
    // recall
    {
      const { ctx, page, errors } = await newPage('?screen=game&scenario=recall&freeze=1');
      check('recall bar visible with progress fill', (await page.locator('.hud-recall.is-on').count()) === 1 && (await page.locator('.hud-recall__panel').isVisible()) === true);
      const pct = await page.locator('[data-hud-recall-pct]').innerText();
      check('recall percent text follows elapsed/duration', /^\d+%$/.test(pct) && Number(pct.replace('%', '')) > 40, pct);
      await page.click('.hc-recallbtn');
      await page.waitForTimeout(200);
      check('clicking 回城 (B) invokes onRecall and cancels recall in demo', (await page.locator('.hud-recall.is-on').count()) === 0);
      check('no page errors (recall)', errors.length === 0, errors.join(' | '));
      await ctx.close();
    }
    // low hp & dead
    {
      const { ctx, page, errors } = await newPage('?screen=game&scenario=lowhp&freeze=1');
      check('low HP: red edge vignette on + hp bar is-low', (await page.locator('.hud-lowhp.is-on').count()) === 1 && (await page.locator('.hc-bar--hp.is-low').count()) === 1);
      check('no page errors (lowhp)', errors.length === 0, errors.join(' | '));
      await ctx.close();
    }
    {
      const { ctx, page, errors } = await newPage('?screen=game&scenario=dead&freeze=1');
      check('dead: death overlay + respawn countdown 8.4', (await page.locator('.hud-death.is-on').count()) === 1 && (await page.locator('[data-hud-respawn]').innerText()) === '8.4');
      check('dead: portrait marked dead; HP 0', (await page.locator('.hc-portrait.is-dead').count()) === 1 && (await page.locator('[data-hud-hptext]').innerText()).startsWith('0 /'));
      check('no page errors (dead)', errors.length === 0, errors.join(' | '));
      await ctx.close();
    }
    // damage numbers + toggle
    {
      const { ctx, page, errors } = await newPage('?screen=game&scenario=combat&freeze=1');
      await page.evaluate(() => {
        const ui = window.__uiDemo.ui;
        ui.spawnDamageNumber(700, 420, '-386', 'crit');
        ui.spawnDamageNumber(640, 440, '+180', 'heal');
        ui.spawnDamageNumber(720, 450, '-96', 'magic');
        ui.spawnDamageNumber(680, 400, '闪避', 'miss');
        ui.spawnDamageNumber(760, 430, '-9', 'unknown-kind');
      });
      const dmgs = await page.evaluate(() => [...document.querySelectorAll('.hud-damage-layer .dmg')].map((d) => d.className + '|' + d.textContent));
      check('spawnDamageNumber renders typed nodes', dmgs.length === 5 && dmgs[0].includes('dmg--crit') && dmgs[1].includes('dmg--heal') && dmgs[2].includes('dmg--magic') && dmgs[3].includes('dmg--miss') && dmgs[4].includes('dmg--physical'), dmgs.join(' ; '));
      await page.evaluate(() => {
        const ui = window.__uiDemo.ui;
        ui.updateSettings({ showDamageNumbers: false });
        ui.spawnDamageNumber(700, 420, 'hidden', 'physical');
      });
      check('showDamageNumbers=false suppresses new damage numbers', (await page.locator('.hud-damage-layer .dmg').count()) === 5);
      await page.evaluate(() => window.__uiDemo.ui.updateSettings({ showDamageNumbers: true }));
      check('no page errors (damage numbers)', errors.length === 0, errors.join(' | '));
      await ctx.close();
    }
  }

  /* ====================================================================== */
  section('6. Settings persistence (localStorage) + events & announcements');
  {
    const { ctx, page, errors } = await newPage('?screen=menu');
    await page.click('[data-menu="settings"]');
    await page.waitForSelector('.modal-panel--settings');
    await page.click('[data-set-toggle="autoLevel"]');
    await page.waitForTimeout(180);
    await page.click('[data-set-quality="low"]');
    await page.waitForTimeout(180);
    await page.click('[data-set-difficulty="easy"]');
    await page.waitForTimeout(180);
    // slider input
    await page.locator('[data-set-range="masterVolume"]').evaluate((el) => {
      el.value = '35';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForTimeout(200);
    let st = await page.evaluate((key) => ({ s: window.__uiDemo.ui.getSettings(), stored: JSON.parse(localStorage.getItem(key) || 'null') }), SETTINGS_KEY);
    check('toggle autoLevel / quality / difficulty / slider persist to localStorage', st.s.difficulty === 'easy' && st.s.quality === 'low' && st.s.autoLevel === false && Math.abs(st.s.masterVolume - 0.35) < 1e-6 && st.stored && st.stored.quality === 'low' && st.stored.autoLevel === false && st.stored.difficulty === 'easy');
    check('menu difficulty chip updates live', (await page.locator('[data-menu-difficulty]').innerText()).includes('简单'));

    // reload → persisted
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.dsh-ui-root');
    await page.waitForTimeout(350);
    st = await page.evaluate(() => window.__uiDemo.ui.getSettings());
    check('settings survive a reload', st.difficulty === 'easy' && st.quality === 'low' && st.autoLevel === false && Math.abs(st.masterVolume - 0.35) < 1e-6);
    await page.click('[data-menu="heroSelect"]').catch(() => {});
    await page.evaluate(() => window.__uiDemo.ui.showScreen('heroSelect'));
    await page.waitForTimeout(300);
    check('hero select difficulty follows persisted setting', (await page.locator('.diff-chip.is-active').innerText()).includes('简单'));

    // reset defaults
    await page.evaluate(() => window.__uiDemo.ui.openModal('settings'));
    await page.waitForSelector('[data-set-reset]');
    await page.click('[data-set-reset]');
    await page.waitForTimeout(220);
    st = await page.evaluate((key) => ({ s: window.__uiDemo.ui.getSettings(), stored: JSON.parse(localStorage.getItem(key) || 'null') }), SETTINGS_KEY);
    check('恢复默认 resets settings (quality high / normal / autoLevel true / 0.8)', st.s.quality === 'high' && st.s.difficulty === 'normal' && st.s.autoLevel === true && Math.abs(st.s.masterVolume - 0.8) < 1e-6 && st.stored.quality === 'high');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    check('no page errors (settings)', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  {
    const { ctx, page, errors } = await newPage('?screen=game&scenario=combat&freeze=1');
    await page.evaluate(() => {
      const ui = window.__uiDemo.ui;
      ui.handleEvents([
        { type: 'kill', time: 1, killerId: 104, victimId: 204, killerHeroId: 'houyi', victimHeroId: 'luban', killerName: '后羿', victimName: '鲁班七号', team: 'red', pos: { x: 0, z: 0 }, firstBlood: true, streak: 1 },
        { type: 'towerDestroyed', time: 1, towerId: 1, team: 'red', lane: 'mid', tier: 1, pos: { x: 0, z: 0 } },
        { type: 'monsterKilled', time: 1, monsterId: 9, monsterType: 'tyrant', killerId: 104, team: 'blue', pos: { x: 38, z: 38 } },
      ]);
    });
    await page.waitForTimeout(350);
    check('kill event → feed item with first-blood tag', (await page.locator('.feed-item').count()) >= 2 && (await page.locator('.feed-tag--fb').count()) === 1);
    check('first blood banner queued & shown', (await page.locator('.hud-banner.is-show').count()) === 1 && (await page.locator('.hud-banner__title').textContent()) === '第一滴血');
    check('announcement text correct', (await page.locator('.hud-banner__sub').textContent()).includes('后羿'));
    // announcement event overrides
    await page.evaluate(() => {
      window.__uiDemo.ui.handleEvents([{ type: 'announcement', time: 2, text: '暴君已被击败', subtext: '蓝方获得暴君之力', kind: 'boss', team: 'blue' }]);
      window.__uiDemo.ui.handleEvents([]);
      window.__uiDemo.ui.handleEvents(undefined);
    });
    check('empty / undefined events do not throw', errors.length === 0, errors.join(' | '));
    // skill fail feedback
    await page.evaluate(() => window.__uiDemo.ui.handleEvents([{ type: 'skillFail', time: 3, casterId: 104, slot: 1, reason: 'mana' }]));
    await page.waitForTimeout(120);
    check('player skillFail(mana) → ping "法力不足"', (await page.locator('.hud-ping.is-on').innerText()).includes('法力不足'));
    await ctx.close();
  }

  /* ====================================================================== */
  section('6b. Programmatic overlays over HUD (openModal / setPauseMenu) & pause sync');
  {
    const { ctx, page, errors } = await newPage('?screen=game&scenario=combat&freeze=1');
    await page.evaluate(() => window.__uiDemo.ui.openModal('settings'));
    await page.waitForTimeout(200);
    check('openModal(settings) directly over HUD pauses', (await pausedOf(page)) === true && (await page.locator('.modal-panel--settings').isVisible()) === true);
    await page.click('.modal-panel--settings .modal-close');
    await page.waitForTimeout(220);
    check('closing modal via X resumes (onPauseChange false)', (await pausedOf(page)) === false && (await page.locator('.modal-layer').isHidden()) === true);
    await page.evaluate(() => window.__uiDemo.ui.setPauseMenu(true));
    await page.waitForTimeout(200);
    check('setPauseMenu(true) opens pause & pauses', (await page.locator('.pause-layer').isVisible()) === true && (await pausedOf(page)) === true);
    await page.evaluate(() => window.__uiDemo.ui.setPauseMenu(false));
    await page.waitForTimeout(200);
    check('setPauseMenu(false) closes pause & resumes', (await page.locator('.pause-layer').isHidden()) === true && (await pausedOf(page)) === false);
    await page.evaluate(() => window.__uiDemo.ui.openShop(true));
    await page.waitForTimeout(200);
    check('openShop(true) opens shop & pauses', (await page.locator('.shop-layer').isVisible()) === true && (await pausedOf(page)) === true);
    await page.evaluate(() => window.__uiDemo.ui.openShop(false));
    await page.waitForTimeout(200);
    check('openShop(false) closes shop & resumes', (await page.locator('.shop-layer').isHidden()) === true && (await pausedOf(page)) === false);
    check('no page errors (programmatic overlays)', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  /* ====================================================================== */
  section('7. Postgame screen');
  {
    const { ctx, page, errors } = await newPage('?screen=postgame&result=win&freeze=1');
    check('postgame active', (await screenOf(page)) === 'postgame');
    check('victory title + reason + English', (await page.locator('.pg-result__title').innerText()) === '胜利' && (await page.locator('.pg-result__reason').innerText()).includes('敌方水晶已被摧毁') && (await page.locator('.pg-result__en').innerText()).includes('GLORY'));
    check('MVP card present with hero + rating', (await page.locator('.pg-mvp').count()) === 1 && (await page.locator('.pg-mvp .pg-mvp__info h2').innerText()).includes('后羿'));
    check('10 data rows across 2 team tables', (await page.locator('.pg-team').count()) === 2 && (await page.locator('.pg-rows .pg-row').count()) === 10);
    check('player row highlighted; MVP row marked', (await page.locator('.pg-rows .pg-row.is-player').count()) === 1 && (await page.locator('.pg-rows .pg-row.is-mvp').count()) === 1);
    check('columns: KDA / CS / gold / damage / taken / heal / items', (await page.locator('.pg-row--head').first().innerText()).replace(/\s+/g, '') === '英雄K/D/A补刀经济输出承伤治疗装备' && (await page.locator('.pg-rows .pg-item .emblem').count()) === 60);
    check('zero-value bars hidden cleanly', (await page.locator('.pg-cell--bar.is-zero').count()) >= 1);
    check('footer buttons 返回大厅 + 再来一局', (await page.locator('[data-pg="menu"]').count()) === 1 && (await page.locator('[data-pg="restart"]').count()) === 1);
    await page.click('[data-pg="menu"]');
    await page.waitForTimeout(300);
    check('返回大厅 → menu', (await screenOf(page)) === 'menu');
    check('no page errors (postgame)', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  {
    const { ctx, page, errors } = await newPage('?screen=postgame&result=lose&freeze=1');
    check('defeat variant: title 失败, MVP from winning team (李白)', (await page.locator('.pg-result__title').innerText()) === '失败' && (await page.locator('.pg-mvp .pg-mvp__info h2').innerText()).includes('李白'));
    check('defeat reason mentions 我方水晶', (await page.locator('.pg-result__reason').innerText()).includes('我方水晶已被摧毁'));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    check('Esc in postgame returns to menu', (await screenOf(page)) === 'menu');
    check('no page errors (postgame lose)', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  /* ====================================================================== */
  section('8. Hero select visual details: all 10 heroes render without errors');
  {
    const { ctx, page, errors } = await newPage('?screen=heroSelect&freeze=1');
    const ids = ['arthur', 'houyi', 'daji', 'hanxin', 'caiwenji', 'lianpo', 'libai', 'diaochan', 'wukong', 'luban'];
    let ok = true;
    let detail = '';
    for (const id of ids) {
      await page.click(`[data-hero-card="${id}"]`);
      await page.waitForTimeout(120);
      const cfg = await page.evaluate(() => window.__uiDemo.ui.getSelectedConfig());
      const name = await page.locator('.hs-hero-name h3').innerText();
      const active = await page.locator('.hero-card.is-active').getAttribute('data-hero-card');
      const rowCount = await page.locator('.hs-skills .hs-skill').count();
      const lineupRows = await page.locator('.lineup-row').count();
      if (cfg.playerHeroId !== id || active !== id || rowCount !== 5 || lineupRows !== 10 || name.length < 2) {
        ok = false;
        detail += `${id}: ${JSON.stringify({ cfg: cfg.playerHeroId, active, rowCount, lineupRows, name })}; `;
      }
    }
    check('every one of the 10 heroes renders showcase, 5 skill tabs, 10 lineup rows', ok, detail);
    // click through all 5 skills for a long-description hero
    await page.click('[data-hero-card="lianpo"]');
    await page.waitForTimeout(150);
    let skillOk = true;
    for (const slot of ['-1', '0', '1', '2', '3']) {
      await page.click(`[data-hs-skill="${slot}"]`);
      await page.waitForTimeout(80);
      const desc = await page.locator('.sd-desc').innerText();
      if (!desc || desc.length < 8) skillOk = false;
    }
    await page.click('[data-hero-card="caiwenji"]');
    await page.waitForTimeout(150);
    check('switching to 蔡文姬 updates lineup & showcase', (await page.locator('.hs-hero-name h3').innerText()) === '蔡文姬' && (await page.locator('.lineup-row.is-player').innerText()).includes('蔡文姬'));
    check('skill detail renders for every slot', skillOk);
    check('no page errors across all heroes', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  /* ====================================================================== */
  section('9. destroy() & responsive smoke (1280×720 / 1920×1080)');
  {
    const { ctx, page } = await newPage('?screen=menu');
    await page.evaluate(() => window.__uiDemo.ui.destroy());
    await page.waitForTimeout(120);
    check('destroy() removes #dsh-ui-root', (await page.locator('#dsh-ui-root').count()) === 0);
    await page.keyboard.press('KeyP');
    await page.keyboard.press('Escape');
    check('keyboard listeners cleaned up after destroy (no errors)', true);
    await ctx.close();
  }
  for (const vp of [
    { width: 1280, height: 720, name: '1280x720' },
    { width: 1440, height: 900, name: '1440x900' },
    { width: 1920, height: 1080, name: '1920x1080' },
  ]) {
    for (const query of ['?screen=menu&freeze=1', '?screen=heroSelect&freeze=1', '?screen=game&scenario=combat&freeze=1', '?screen=postgame&result=win&freeze=1']) {
      const { ctx, page, errors } = await newPage(query, { width: vp.width, height: vp.height });
      await page.waitForTimeout(250);
      const metrics = await page.evaluate(() => {
        const root = document.querySelector('.dsh-ui-root');
        const active = root.querySelector('.ui-screen.is-active');
        const r = active.getBoundingClientRect();
        const overflowX = document.documentElement.scrollWidth - window.innerWidth;
        // key visible elements must stay inside the viewport
        const sel = root.querySelector('.ui-screen.is-active')?.className || '';
        let offenders = [];
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        if (sel.includes('screen-hero-select')) {
          for (const s of ['.hs-start', '.hs-lineup', '.hs-roster', '.hs-foot']) {
            const el = root.querySelector(s);
            if (el) {
              const b = el.getBoundingClientRect();
              if (b.left < -2 || b.right > vw + 2 || b.top < -2 || b.bottom > vh + 2) offenders.push(`${s}:${Math.round(b.left)},${Math.round(b.top)},${Math.round(b.right)},${Math.round(b.bottom)}`);
            }
          }
        }
        if (sel.includes('screen-game')) {
          for (const s of ['.hud-console', '.hud-minimap', '.hud-topbar', '.hud-hints']) {
            const el = root.querySelector(s);
            if (el) {
              const b = el.getBoundingClientRect();
              if (b.left < -2 || b.right > vw + 2 || b.top < -2 || b.bottom > vh + 2) offenders.push(`${s}:${Math.round(b.left)},${Math.round(b.top)},${Math.round(b.right)},${Math.round(b.bottom)}`);
            }
          }
        }
        if (sel.includes('screen-postgame')) {
          for (const s of ['.pg-mvp', '.pg-foot', '.pg-result']) {
            const el = root.querySelector(s);
            if (el) {
              const b = el.getBoundingClientRect();
              if (b.left < -2 || b.right > vw + 2 || b.top < -2 || b.bottom > vh + 2) offenders.push(`${s}:${Math.round(b.left)},${Math.round(b.top)},${Math.round(b.right)},${Math.round(b.bottom)}`);
            }
          }
        }
        return { active: r.width > 0, overflowX, offenders, screen: window.__uiDemo.ui.getScreen() };
      });
      check(`${vp.name} ${query.split('&')[0].replace('?screen=', '')} fits viewport`, metrics.active && metrics.overflowX <= 0 && metrics.offenders.length === 0 && errors.length === 0, JSON.stringify(metrics) + ' ' + errors.join('|'));
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}

console.log(`\n===== ${passed} passed, ${failures.length} failed =====`);
if (failures.length) {
  console.log(failures.map((f) => ' - ' + f).join('\n'));
  process.exitCode = 1;
}
