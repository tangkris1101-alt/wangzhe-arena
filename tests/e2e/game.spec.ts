import { expect, test, type Page } from '@playwright/test';

/**
 * End-to-end coverage of the real production build in headless Chromium:
 * menu → codex/guide/settings → hero select → match → shop / pause / scoreboard
 * → movement / recall / skills / basic attack → surrender → postgame → menu,
 * plus a debug-win victory, restart and return-to-menu flow.
 *
 * The app auto-detects SwiftShader and falls back to the low quality preset,
 * so CI does not need a GPU. Gameplay assertions use the public debug API
 * (`window.__HONOR_ARENA__`) to observe the authoritative simulation state.
 * `npm run test:e2e:gpu` runs the same suite on the host GPU and additionally
 * asserts that WebGL is hardware-backed (not a silent SwiftShader fallback).
 * Match start shows a host loading overlay; it must disappear once the match
 * is ready, and returning to the lobby must keep the renderer reusable.
 */

test.describe.configure({ mode: 'serial' });
test.setTimeout(300_000);

async function assertHardwareRenderer(page: Page): Promise<void> {
  if (process.env.PW_GPU !== '1') return;
  const info = await page.evaluate(() => {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') ?? c.getContext('webgl');
    if (!gl) return { renderer: 'no WebGL context', vendor: 'none' };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      renderer: String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)),
      vendor: String(ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR)),
    };
  });
  console.log(`[gpu-e2e] WebGL: ${info.renderer} · ${info.vendor}`);
  expect(info.renderer).not.toMatch(/swiftshader|llvmpipe|software|basic render/i);
}

async function waitForGameReady(page: Page): Promise<void> {
  await page.waitForSelector('.screen-game.is-active', { timeout: 30_000 });
  await page.waitForFunction(() => window.__HONOR_ARENA__?.getSnapshot()?.heroes?.length === 10, null, { timeout: 40_000 });
}

async function expectImagesLoaded(page: Page, selector: string): Promise<void> {
  const locator = page.locator(selector);
  await expect
    .poll(
      () =>
        locator.evaluateAll((nodes) =>
          nodes.length > 0 &&
          nodes.every((node) => {
            const img = node as HTMLImageElement;
            return img.complete && img.naturalWidth > 0;
          }),
        ),
      { timeout: 15_000 },
    )
    .toBe(true);
}

async function startMatchFromMenu(page: Page, heroId?: string): Promise<void> {
  await page.locator('[data-menu="start"]').click();
  await page.waitForSelector('.screen-hero-select.is-active');
  if (heroId) {
    await page.locator(`[data-hero-card="${heroId}"]`).click();
    await page.waitForFunction((id) => window.__HONOR_ARENA__?.getUI()?.getSelectedHeroId() === id, heroId);
  }
  await page.locator('[data-hs="start"]').click();
  await expect(page.locator('#match-loading.is-visible')).toBeVisible({ timeout: 10_000 });
  await waitForGameReady(page);
  await expect(page.locator('#match-loading.is-visible')).toHaveCount(0);
}

test('完整流程：菜单/图鉴/设置/选人/商店/暂停/计分板/战斗/投降/结算', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.stack ?? err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') pageErrors.push(msg.text());
  });

  await page.goto('/');
  await page.waitForSelector('#dsh-ui-root');
  await assertHardwareRenderer(page);
  await expect(page.locator('.screen-menu.is-active')).toBeVisible();
  // Navigation emblems are real SVG icons now (no single-character stand-ins).
  await expect(page.locator('.menu-start__emblem .seal--ico svg')).toHaveCount(1);
  await expect(page.locator('.menu-link__emblem svg')).toHaveCount(3);
  expect(
    await page.locator('.menu-link__emblem, .menu-start__emblem').evaluateAll((nodes) =>
      nodes.every((node) => (node.textContent ?? '').trim() === ''),
    ),
  ).toBe(true);

  // --- codex / guide / settings -------------------------------------------
  await page.locator('[data-menu="codex"]').click();
  await expect(page.locator('.modal-layer')).toBeVisible();
  expect(await page.locator('[data-codex-hero]').count()).toBeGreaterThanOrEqual(8);
  await expectImagesLoaded(page, '.codex-rail__ava img');
  await expect(page.locator('.codex-rail__ava img')).toHaveCount(10);
  await expect(page.locator('.codex-rail__ava .gico')).toHaveCount(0);
  await expect(page.locator('.skill-row__icon .gico')).toHaveCount(5);
  await expect(page.locator('.codex-item .gico')).toHaveCount(6);
  await expect(page.locator('.modal-head__seal .seal--ico svg')).toHaveCount(1);
  await page.locator('[data-modal-close]').first().click();
  await expect(page.locator('.modal-layer')).toBeHidden();

  await page.locator('[data-menu="guide"]').click();
  await expect(page.locator('.modal-layer')).toBeVisible();
  const guideText = await page.locator('.modal-layer').innerText();
  expect(guideText).toMatch(/Q\s*\/\s*E\s*\/\s*R\s*\/\s*F|Q\/E\/R\/F/);
  await expect(page.locator('.guide-card__glyph .gico')).toHaveCount(6);
  await expect(page.locator('.guide-goal__seal .seal--ico svg')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.modal-layer')).toBeHidden();

  await page.locator('[data-menu="settings"]').click();
  await expect(page.locator('.modal-layer')).toBeVisible();
  await expect(page.locator('.set-section__glyph .gico')).toHaveCount(3);
  await expect(page.locator('.set-credits')).toContainText('Game Icons');
  await page.locator('[data-set-toggle="showDamageNumbers"]').click();
  expect((await page.evaluate(() => window.__HONOR_ARENA__!.getUI()!.getSettings())).showDamageNumbers).toBe(false);
  await page.locator('[data-set-toggle="showDamageNumbers"]').click();
  await page.locator('[data-modal-close]').first().click();
  await expect(page.locator('.modal-layer')).toBeHidden();

  // --- hero select: pick Daji, verify lineup & 3D preview ----------------
  await page.locator('[data-menu="start"]').click();
  await expect(page.locator('.screen-hero-select.is-active')).toBeVisible();
  await page.locator('[data-hero-card="daji"]').click();
  await page.waitForFunction(() => window.__HONOR_ARENA__?.getUI()?.getSelectedHeroId() === 'daji');
  await expectImagesLoaded(page, '.hero-card .ava__img');
  await expect(page.locator('.hero-card .ava__img')).toHaveCount(10);
  await expect(page.locator('.hs-skill__emblem .gico')).toHaveCount(5);
  await expect(page.locator('.lane-chip__glyph .gico')).toHaveCount(5);
  await expect(page.locator('.arcana-chip__emblem .gico')).toHaveCount(5);
  await expect(page.locator('.hs-start__seal .seal--ico svg')).toHaveCount(1);
  expect(
    await page.locator('.hero-card .ava__img').evaluateAll((nodes) => nodes.every((node) => (node as HTMLImageElement).dataset.portrait)),
  ).toBe(true);
  const config = await page.evaluate(() => window.__HONOR_ARENA__!.getUI()!.getSelectedConfig());
  expect(config.playerHeroId).toBe('daji');
  expect(config.playerRole).toBe('mid');
  expect(config.allies ?? []).toHaveLength(5);
  expect(config.enemies ?? []).toHaveLength(5);
  expect(new Set([...(config.allies ?? []), ...(config.enemies ?? [])].map((p) => p.heroId)).size).toBe(10);
  // The 3D showcase canvas is mounted inside the preview host.
  await expect(page.locator('#hero-preview-host canvas')).toHaveCount(1);
  await page.screenshot({ path: 'test-results/hero-select.png' });

  // --- start match ---------------------------------------------------------
  await page.locator('[data-hs="start"]').click();
  await expect(page.locator('#match-loading.is-visible')).toBeVisible({ timeout: 10_000 });
  await waitForGameReady(page);
  await expect(page.locator('#match-loading.is-visible')).toHaveCount(0);
  const initial = await page.evaluate(() => window.__HONOR_ARENA__!.getSnapshot()!);
  expect(initial.heroes).toHaveLength(10);
  expect(initial.towers).toHaveLength(18);
  expect(initial.monsters).toHaveLength(10);
  const crystalCount = await page.evaluate(() => window.__HONOR_ARENA__!.getSim()!.state.crystals.length);
  expect(crystalCount).toBe(2);
  const playerId = initial.playerEntityId;
  expect(initial.heroes.find((h) => h.id === playerId)?.heroId).toBe('daji');
  await expect(page.locator('.hud-team__crest .gico')).toHaveCount(2);
  await expect(page.locator('.hud-infopill__glyph .gico')).toHaveCount(2);
  await expect(page.locator('.hc-ability__emblem .gico')).toHaveCount(5);
  await expectImagesLoaded(page, '.hc-avatar .ava__img');

  // --- shop: P opens, buys boots, P closes --------------------------------
  await page.keyboard.press('p');
  await expect(page.locator('.shop-layer')).toBeVisible();
  await expect(page.locator('.shop-tab__glyph .gico')).toHaveCount(5);
  await expect(page.locator('.shop-card__icon .gico')).toHaveCount(24);
  await expect(page.locator('.shop-head__title .seal--ico svg')).toHaveCount(1);
  expect((await page.evaluate(() => window.__HONOR_ARENA__!.getAppState())).paused).toBe(true);
  const goldBefore = await page.evaluate((id) => window.__HONOR_ARENA__!.getSim()!.getEntity(id)!.hp, playerId);
  void goldBefore;
  const playerGoldBefore = await page.evaluate(() => {
    const s = window.__HONOR_ARENA__!.getSim()!;
    return s.getPlayer().gold;
  });
  await page.locator('[data-shop-buy="boots"]').click();
  await page.waitForFunction(() => window.__HONOR_ARENA__!.getSim()!.getPlayer().items.includes('boots'));
  const playerAfterBuy = await page.evaluate(() => {
    const p = window.__HONOR_ARENA__!.getSim()!.getPlayer();
    return { gold: p.gold, items: [...p.items] };
  });
  expect(playerAfterBuy.items[0]).toBe('boots');
  expect(playerAfterBuy.gold).toBeLessThan(playerGoldBefore);
  await page.screenshot({ path: 'test-results/shop.png' });
  await page.keyboard.press('p');
  await expect(page.locator('.shop-layer')).toBeHidden();
  await page.waitForFunction(() => window.__HONOR_ARENA__!.getAppState().paused === false);

  // --- pause & resume ------------------------------------------------------
  await page.keyboard.press('Escape');
  await expect(page.locator('.pause-layer')).toBeVisible();
  await expect(page.locator('.pause-head__seal svg')).toHaveCount(1);
  await expectImagesLoaded(page, '.pause-summary__hero .ava__img');
  expect((await page.evaluate(() => window.__HONOR_ARENA__!.getAppState())).paused).toBe(true);
  await page.locator('button[data-pause-action="resume"]').click();
  await expect(page.locator('.pause-layer')).toBeHidden();
  await page.waitForFunction(() => window.__HONOR_ARENA__!.getAppState().paused === false);

  // --- scoreboard (hold Tab) ----------------------------------------------
  await page.keyboard.down('Tab');
  await expect(page.locator('.score-layer')).toBeVisible();
  expect(await page.locator('.score-layer').innerText()).toContain('妲己');
  await expectImagesLoaded(page, '.score-layer .score-hero .ava__img');
  await expect(page.locator('.score-head .seal--ico svg')).toHaveCount(1);
  await page.keyboard.up('Tab');
  await expect(page.locator('.score-layer')).toBeHidden();
  await page.waitForFunction(() => window.__HONOR_ARENA__!.getAppState().paused === false);

  // --- WASD movement -------------------------------------------------------
  const p0 = await page.evaluate(() => {
    const p = window.__HONOR_ARENA__!.getSim()!.getPlayer();
    return { x: p.pos.x, z: p.pos.z };
  });
  await page.keyboard.down('w');
  await page.keyboard.down('d');
  await page.waitForTimeout(2400);
  await page.keyboard.up('w');
  await page.keyboard.up('d');
  await page.waitForTimeout(500);
  const p1 = await page.evaluate(() => {
    const p = window.__HONOR_ARENA__!.getSim()!.getPlayer();
    return { x: p.pos.x, z: p.pos.z };
  });
  expect(Math.hypot(p1.x - p0.x, p1.z - p0.z)).toBeGreaterThan(1);

  // --- right-click move ----------------------------------------------------
  await page.mouse.click(880, 330, { button: 'right' });
  await page.waitForFunction(() => {
    const p = window.__HONOR_ARENA__!.getSim()!.getPlayer();
    return !!p.moveTarget || (p.movePath?.length ?? 0) > 0;
  });

  // --- recall (B) and debug-advance completion -----------------------------
  await page.keyboard.press('b');
  await page.waitForFunction(() => window.__HONOR_ARENA__!.getSim()!.getPlayer().recall.active === true, null, { timeout: 10_000 });
  await page.evaluate(() => window.__HONOR_ARENA__!.debugAdvance(4.5));
  await page.waitForFunction(() => window.__HONOR_ARENA__!.getSim()!.getPlayer().recall.active === false);

  // --- skill cast (Q) ------------------------------------------------------
  await page.evaluate(() => {
    const s = window.__HONOR_ARENA__!.getSim()!;
    const p = s.getPlayer();
    p.pos.x = 0;
    p.pos.z = 6;
    p.facing = 0;
    (s as unknown as { debugResetCooldowns?: (id: number) => void }).debugResetCooldowns?.(p.id);
  });
  await page.waitForTimeout(500);
  await page.keyboard.press('q');
  await page.waitForFunction(() => window.__HONOR_ARENA__!.getSim()!.getPlayer().skillCooldowns[0] > 0, null, { timeout: 10_000 });

  // --- left-click basic attack on a nearby enemy hero ---------------------
  const enemyBefore = await page.evaluate(() => {
    const s = window.__HONOR_ARENA__!.getSim()!;
    const p = s.getPlayer();
    const enemy = s.state.heroes.find((h) => h.team === 'red' && h.alive)!;
    enemy.pos.x = p.pos.x + 2.2;
    enemy.pos.z = p.pos.z;
    (s as unknown as { debugResetCooldowns?: (id: number) => void }).debugResetCooldowns?.(enemy.id);
    return { id: enemy.id, hp: enemy.hp };
  });
  await page.waitForTimeout(450);
  const enemyScreen = await page.evaluate((id) => {
    const e = window.__HONOR_ARENA__!.getSim()!.getEntity(id)!;
    return window.__HONOR_ARENA__!.getRenderer()!.projectToScreen(e.pos, 1.5);
  }, enemyBefore.id);
  await page.mouse.click(Math.round(enemyScreen.x), Math.round(enemyScreen.y));
  await page.waitForFunction(
    ({ id, hp }) => {
      const e = window.__HONOR_ARENA__!.getSim()!.getEntity(id);
      return !!e && e.hp < hp;
    },
    enemyBefore,
    { timeout: 10_000 },
  );
  await page.screenshot({ path: 'test-results/gameplay.png' });

  // --- surrender → defeat postgame → menu ---------------------------------
  await page.keyboard.press('Escape');
  await expect(page.locator('.pause-layer')).toBeVisible();
  await page.locator('[data-pause-action="surrender"]').click();
  await page.locator('[data-pause-action="confirm-surrender"]').click();
  await expect(page.locator('.screen-postgame.is-active')).toBeVisible({ timeout: 30_000 });
  const postgameText = await page.locator('.screen-postgame').innerText();
  expect(postgameText).toMatch(/失败|惜败/);
  await expectImagesLoaded(page, '.screen-postgame .ava__img');
  await expect(page.locator('.pg-mvp__seal .seal--ico svg')).toHaveCount(1);
  await page.screenshot({ path: 'test-results/postgame-defeat.png' });
  await page.locator('[data-pg="menu"]').click();
  await expect(page.locator('.screen-menu.is-active')).toBeVisible();
  expect((await page.evaluate(() => window.__HONOR_ARENA__!.getAppState())).screen).toBe('menu');

  expect(pageErrors, pageErrors.join('\n')).toEqual([]);
});

test('胜利结算、再来一局与暂停返回大厅', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.stack ?? err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') pageErrors.push(msg.text());
  });
  await page.goto('/');
  await page.waitForSelector('#dsh-ui-root');
  await assertHardwareRenderer(page);
  await startMatchFromMenu(page, 'houyi');
  await page.evaluate(() => window.__HONOR_ARENA__!.debugWin('blue'));
  await expect(page.locator('.screen-postgame.is-active')).toBeVisible({ timeout: 30_000 });
  expect(await page.locator('.screen-postgame').innerText()).toContain('胜利');
  await expectImagesLoaded(page, '.screen-postgame .ava__img');
  await expect(page.locator('.pg-mvp__seal .seal--ico svg')).toHaveCount(1);
  await page.screenshot({ path: 'test-results/postgame-victory.png' });

  await page.locator('[data-pg="restart"]').click();
  await waitForGameReady(page);
  await expect(page.locator('#match-loading.is-visible')).toHaveCount(0);
  const state = await page.evaluate(() => window.__HONOR_ARENA__!.getAppState());
  expect(state.screen).toBe('game');
  expect(state.paused).toBe(false);

  // Pause → return to lobby (with confirmation)
  await page.keyboard.press('Escape');
  await expect(page.locator('.pause-layer')).toBeVisible();
  await page.locator('[data-pause-action="return"]').click();
  await page.locator('[data-pause-action="confirm-return"]').click();
  await expect(page.locator('.screen-menu.is-active')).toBeVisible();
  await page.waitForTimeout(600);

  // Lobby → second match reuses the warm renderer (no page reload) and must
  // still mount a fresh match with a visible canvas/HUD.
  await page.locator('[data-menu="start"]').click();
  await expect(page.locator('.screen-hero-select.is-active')).toBeVisible();
  await page.locator('[data-hs="start"]').click();
  await waitForGameReady(page);
  await expect(page.locator('#match-loading.is-visible')).toHaveCount(0);
  const secondMatch = await page.evaluate(() => ({
    state: window.__HONOR_ARENA__!.getAppState(),
    heroes: window.__HONOR_ARENA__!.getSnapshot()!.heroes.length,
    stageActive: document.querySelector('#game-stage')?.classList.contains('is-active') ?? false,
  }));
  expect(secondMatch.state.screen).toBe('game');
  expect(secondMatch.state.loading).toBe(false);
  expect(secondMatch.heroes).toBe(10);
  expect(secondMatch.stageActive).toBe(true);

  expect(pageErrors, pageErrors.join('\n')).toEqual([]);
});
