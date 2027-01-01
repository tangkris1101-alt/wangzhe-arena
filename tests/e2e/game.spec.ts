import { expect, test, type Page } from '@playwright/test';

/**
 * End-to-end coverage of the real production build in headless Chromium:
 * menu → codex/guide/settings → hero select → match → shop (recommended build,
 * quick-buy, auto-buy) / pause / scoreboard → movement / recall / skills /
 * basic attack → auto-attack toggle → surrender → postgame → menu,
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

async function expectOverheadUiReady(page: Page): Promise<void> {
  const canvas = page.locator('.host-overhead-canvas');
  await expect(canvas).toHaveCount(1);
  await expect(canvas).toHaveAttribute('data-overhead-ui', 'true');
  // The screen-space nameplates must cover the game canvas, ignore pointer
  // input (so clicks still reach #game-canvas), and contain painted pixels.
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const el = document.querySelector<HTMLCanvasElement>('.host-overhead-canvas');
          const game = document.querySelector<HTMLCanvasElement>('#game-canvas');
          if (!el || !game) return 0;
          const box = el.getBoundingClientRect();
          const gameBox = game.getBoundingClientRect();
          const coversScene = Math.abs(box.width - gameBox.width) < 2 && Math.abs(box.height - gameBox.height) < 2;
          if (!coversScene || getComputedStyle(el).pointerEvents !== 'none') return 0;
          const ctx = el.getContext('2d');
          if (!ctx) return 0;
          const { data } = ctx.getImageData(0, 0, el.width, el.height);
          let painted = 0;
          for (let i = 3; i < data.length; i += 16) if (data[i] > 16) painted++;
          return painted;
        }),
      { timeout: 15_000 },
    )
    .toBeGreaterThan(400);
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
  expect(await page.locator('.codex-item__no').allTextContents()).toEqual(['1', '2', '3', '4', '5', '6']);
  await expect(page.locator('.modal-head__seal .seal--ico svg')).toHaveCount(1);
  await page.locator('[data-modal-close]').first().click();
  await expect(page.locator('.modal-layer')).toBeHidden();

  await page.locator('[data-menu="guide"]').click();
  await expect(page.locator('.modal-layer')).toBeVisible();
  const guideText = await page.locator('.modal-layer').innerText();
  expect(guideText).toMatch(/Q\s*\/\s*E\s*\/\s*R\s*\/\s*F|Q\/E\/R\/F/);
  expect(guideText).toContain('自动普攻');
  expect(guideText).toContain('推荐出装');
  expect(guideText).toContain('一键购买');
  expect(guideText).toContain('按住瞄准');
  expect(guideText).toContain('右键取消');
  expect(guideText).toContain('请求集合');
  await expect(page.locator('.guide-key')).toHaveCount(12);
  await expect(page.locator('.guide-card__glyph .gico')).toHaveCount(6);
  await expect(page.locator('.guide-goal__seal .seal--ico svg')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.modal-layer')).toBeHidden();

  await page.locator('[data-menu="settings"]').click();
  await expect(page.locator('.modal-layer')).toBeVisible();
  await expect(page.locator('.set-section__glyph .gico')).toHaveCount(3);
  await expect(page.locator('.set-credits')).toContainText('Game Icons');
  // New v1.2 automation toggles: auto-attack on by default, auto-buy off by default.
  await expect(page.locator('[data-set-toggle="autoAttack"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('[data-set-toggle="autoBuy"]')).toHaveAttribute('aria-checked', 'false');
  expect((await page.evaluate(() => window.__HONOR_ARENA__!.getUI()!.getSettings())).autoAttack).toBe(true);
  expect((await page.evaluate(() => window.__HONOR_ARENA__!.getUI()!.getSettings())).autoBuy).toBe(false);
  await page.locator('[data-set-toggle="autoBuy"]').click();
  expect((await page.evaluate(() => window.__HONOR_ARENA__!.getUI()!.getSettings())).autoBuy).toBe(true);
  await expect(page.locator('[data-set-toggle="autoBuy"]')).toHaveAttribute('aria-checked', 'true');
  await page.locator('[data-set-toggle="autoBuy"]').click();
  expect((await page.evaluate(() => window.__HONOR_ARENA__!.getUI()!.getSettings())).autoBuy).toBe(false);
  await page.locator('[data-set-toggle="autoAttack"]').click();
  expect((await page.evaluate(() => window.__HONOR_ARENA__!.getUI()!.getSettings())).autoAttack).toBe(false);
  await expect(page.locator('[data-set-toggle="autoAttack"]')).toHaveAttribute('aria-checked', 'false');
  await page.locator('[data-set-toggle="autoAttack"]').click();
  expect((await page.evaluate(() => window.__HONOR_ARENA__!.getUI()!.getSettings())).autoAttack).toBe(true);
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
  expect(await page.locator('.build-chip__no').allTextContents()).toEqual(['1', '2', '3', '4', '5', '6']);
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
  // v1.2 automation defaults and the HUD assist bar.
  const initialPlayer = initial.heroes.find((h) => h.id === playerId)!;
  expect(initialPlayer.autoAttack).toBe(true);
  expect(initialPlayer.autoBuy).toBe(false);
  expect(initial.heroes.filter((h) => !h.isPlayer).every((h) => h.autoAttack && !h.autoBuy)).toBe(true);
  await expect(page.locator('.hud-assist')).toBeVisible();
  await expect(page.locator('[data-hud="toggle-auto-attack"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-hud-assist-auto]')).toHaveText('开');
  await expect(page.locator('[data-hud-assist-progress]')).toHaveText('0/6');
  await expect(page.locator('[data-hud="quick-buy"]')).toHaveClass(/is-ok/);
  await expect(page.locator('[data-hud-assist-name]')).not.toHaveText('—');
  await expect(page.locator('[data-hud-assist-cost]')).not.toHaveText('—');
  await expect(page.locator('[data-hud-hints]')).toContainText('信号');
  await expect(page.locator('[data-hud-aim]')).not.toHaveClass(/is-on/);
  await expect(page.locator('.hud-team__crest .gico')).toHaveCount(2);
  await expect(page.locator('.hud-infopill__glyph .gico')).toHaveCount(2);
  await expect(page.locator('.hc-ability__emblem .gico')).toHaveCount(5);
  // v1.4 HUD: Q/E/R/F + passive + attack live in the bottom-right arc wheel;
  // the bottom console keeps hero identity, XP and equipment but drops the
  // duplicate HP/MP bars (those are drawn above each hero in world space).
  await expect(page.locator('.hud-skillwheel .hc-skill')).toHaveCount(4);
  await expect(page.locator('.hud-skillwheel .hc-passive')).toHaveCount(1);
  await expect(page.locator('.hud-skillwheel .hc-attack')).toHaveCount(1);
  await expect(page.locator('.hud-console [data-hud-skill], .hud-console .hc-attack')).toHaveCount(0);
  await expect(page.locator('[data-hud-hpbar], [data-hud-mpfill], .hc-bar--hp, .hc-bar--mp')).toHaveCount(0);
  await expect(page.locator('.hud-console .hc-bar--xp')).toBeVisible();
  const hudLayout = await page.evaluate(() => {
    const box = (sel: string) => {
      const el = document.querySelector<HTMLElement>(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom, cx: r.x + r.width / 2, cy: r.y + r.height / 2 };
    };
    return {
      vw: innerWidth,
      vh: innerHeight,
      wheel: box('.hud-skillwheel'),
      attack: box('.hc-attack'),
      skills: Array.from(document.querySelectorAll<HTMLElement>('.hc-skill')).map((el) => {
        const r = el.getBoundingClientRect();
        return { slot: Number(el.dataset.hudSkill), x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom, cx: r.x + r.width / 2, cy: r.y + r.height / 2 };
      }),
      console: box('.hud-console'),
      hints: box('.hud-hints'),
      minimap: box('.hud-minimap'),
    };
  });
  const { wheel, attack, skills, console: consoleBox, hints, minimap: minimapHud } = hudLayout;
  expect(wheel && attack && consoleBox && hints && minimapHud).toBeTruthy();
  expect(skills).toHaveLength(4);
  // Wheel hugs the bottom-right corner; attack key is the innermost corner.
  expect(wheel!.right).toBeGreaterThan(hudLayout.vw - 24);
  expect(wheel!.bottom).toBeGreaterThan(hudLayout.vh - 24);
  expect(attack!.right).toBeGreaterThan(hudLayout.vw - 24);
  expect(attack!.bottom).toBeGreaterThan(hudLayout.vh - 24);
  // Skills form a quarter arc around the attack key: Q left → E upper-left →
  // R upper-left → F above, each to the upper-left of the attack center.
  for (const s of skills) {
    expect(s.cx).toBeLessThanOrEqual(attack!.cx + 1);
    expect(s.cy).toBeLessThanOrEqual(attack!.cy + 1);
    const dist = Math.hypot(s.cx - attack!.cx, s.cy - attack!.cy);
    expect(dist).toBeGreaterThan((attack!.w + s.w) / 2 - 2);
  }
  expect(skills[0].cx).toBeLessThan(skills[1].cx);
  expect(skills[1].cx).toBeLessThan(skills[2].cx);
  expect(skills[2].cx).toBeLessThan(skills[3].cx);
  expect(Math.abs(skills[3].cx - attack!.cx)).toBeLessThan(2);
  // The slim console and the operation hints no longer collide with the wheel
  // or each other; hints sit directly above the minimap.
  expect(consoleBox!.right).toBeLessThan(wheel!.x);
  expect(hints!.right).toBeLessThan(wheel!.x);
  expect(hints!.bottom).toBeLessThanOrEqual(minimapHud!.y - 2);
  expect(hints!.bottom).toBeLessThanOrEqual(consoleBox!.y - 2);
  await expectImagesLoaded(page, '.hc-avatar .ava__img');
  await expectOverheadUiReady(page);

  // --- pings: minimap left/right click + G gather ping ----------------------
  const minimapBox = await page.locator('[data-hud-minimap]').boundingBox();
  expect(minimapBox).not.toBeNull();
  const mm = minimapBox!;
  await page.mouse.click(Math.round(mm.x + mm.width * 0.68), Math.round(mm.y + mm.height * 0.32));
  await expect(page.locator('[data-hud-ping]')).toContainText('已发送信号：进攻');
  const pingAttack = await page.evaluate(() => window.__HONOR_ARENA__!.getSim()!.getLastPing());
  expect(pingAttack).toMatchObject({ heroId: playerId, team: 'blue', kind: 'attack' });
  expect(Math.abs(pingAttack!.pos.x)).toBeGreaterThan(5);
  await page.mouse.click(Math.round(mm.x + mm.width * 0.3), Math.round(mm.y + mm.height * 0.7), { button: 'right' });
  await expect(page.locator('[data-hud-ping]')).toContainText('已发送信号：撤退');
  const pingRetreat = await page.evaluate(() => window.__HONOR_ARENA__!.getSim()!.getLastPing());
  expect(pingRetreat).toMatchObject({ heroId: playerId, team: 'blue', kind: 'retreat' });
  await page.mouse.move(900, 420);
  await page.keyboard.press('g');
  await expect(page.locator('[data-hud-ping]')).toContainText('已发送信号：请求集合');
  const pingGather = await page.evaluate(() => {
    const api = window.__HONOR_ARENA__!;
    const sim = api.getSim()!;
    return { last: sim.getLastPing(), moveTarget: sim.getPlayer().moveTarget, commandAttack: sim.getPlayer().commandAttackTargetId };
  });
  expect(pingGather.last).toMatchObject({ heroId: playerId, team: 'blue', kind: 'onMyWay' });
  expect(pingGather.moveTarget).toBeNull();
  expect(pingGather.commandAttack).toBeNull();

  // --- shop: P opens, buys boots, P closes --------------------------------
  await page.keyboard.press('p');
  await expect(page.locator('.shop-layer')).toBeVisible();
  await expect(page.locator('.shop-tab__glyph .gico')).toHaveCount(5);
  await expect(page.locator('.shop-card__icon .gico')).toHaveCount(24);
  await expect(page.locator('.shop-head__title .seal--ico svg')).toHaveCount(1);
  // Recommended-build column: 6 ordered steps, first one is next and highlighted.
  await expect(page.locator('.reco-step')).toHaveCount(6);
  await expect(page.locator('.reco-step__order')).toHaveText(['1', '2', '3', '4', '5', '6']);
  expect(await page.locator('.shop-reco__head h3').innerText()).toBe('推荐出装');
  await expect(page.locator('[data-shop-reco-count]')).toHaveText('0 / 6');
  await expect(page.locator('.reco-step.is-next')).toHaveCount(1);
  await expect(page.locator('.reco-step.is-next')).toContainText('疾步之靴');
  await expect(page.locator('[data-shop-buy-next]')).toHaveClass(/is-ok/);
  await expect(page.locator('[data-shop-buy-next-label]')).toContainText('疾步之靴');
  await expect(page.locator('[data-shop-buy-next-note]')).toContainText('点击购买');
  await expect(page.locator('.shop-card.is-next')).toHaveCount(1);
  await expect(page.locator('.shop-card.is-next')).toHaveAttribute('data-shop-buy', 'boots');
  await expect(page.locator('.shop-card__tag--next')).toHaveText('下一件');
  await expect(page.locator('[data-shop-reco]')).toContainText('下一件：疾步之靴');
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
  // Build progress updates after the purchase: step 1 owned, step 2 is next.
  await expect(page.locator('[data-shop-reco-count]')).toHaveText('1 / 6');
  await expect(page.locator('.reco-step').first()).toHaveClass(/is-owned/);
  await expect(page.locator('.reco-step.is-next')).toContainText('回响之杖');
  await expect(page.locator('[data-shop-buy-next]')).toHaveClass(/is-poor/);
  await expect(page.locator('[data-shop-buy-next-label]')).toContainText('回响之杖');
  await expect(page.locator('[data-shop-buy-next-note]')).toContainText('还差');
  // Clicking while poor explains the shortfall instead of buying.
  await page.locator('[data-shop-buy-next]').click();
  await expect(page.locator('.ui-toast').last()).toContainText('金币不足');
  expect((await page.evaluate(() => window.__HONOR_ARENA__!.getSim()!.getPlayer().items.filter(Boolean)))).toEqual(['boots']);
  // Fund the second item and use the one-click "buy next" button.
  await page.evaluate((id) => {
    const api = window.__HONOR_ARENA__!;
    api.getSim()!.debugAddGold(id, 1800);
    api.debugAdvance(0.05);
  }, playerId);
  await expect(page.locator('[data-shop-buy-next]')).toHaveClass(/is-ok/);
  await page.locator('[data-shop-buy-next]').click();
  await page.waitForFunction(() => window.__HONOR_ARENA__!.getSim()!.getPlayer().items.includes('echoStaff'));
  await expect(page.locator('[data-shop-reco-count]')).toHaveText('2 / 6');
  await expect(page.locator('[data-shop-buy-next-label]')).toContainText('博学者之怒');
  await expect(page.locator('[data-shop-buy="rabadon"]')).toHaveClass(/is-next/);
  await page.screenshot({ path: 'test-results/shop.png' });

  // --- auto-buy: opt-in via the shop switch, then purchases after closing ---
  await expect(page.locator('[data-shop-toggle="auto-buy"]')).toHaveAttribute('aria-checked', 'false');
  await page.locator('[data-shop-toggle="auto-buy"]').click();
  await expect(page.locator('[data-shop-toggle="auto-buy"]')).toHaveAttribute('aria-checked', 'true');
  const autoFlagsOn = await page.evaluate(() => {
    const api = window.__HONOR_ARENA__!;
    const p = api.getSim()!.getPlayer();
    return { settings: api.getUI()!.getSettings().autoBuy, hero: p.autoBuy, snapshot: api.getSnapshot()!.heroes.find((h) => h.id === p.id)!.autoBuy };
  });
  expect(autoFlagsOn).toEqual({ settings: true, hero: true, snapshot: true });
  await page.keyboard.press('p');
  await expect(page.locator('.shop-layer')).toBeHidden();
  await page.waitForFunction(() => window.__HONOR_ARENA__!.getAppState().paused === false);
  await page.evaluate((id) => window.__HONOR_ARENA__!.getSim()!.debugAddGold(id, 5000), playerId);
  // 5000 gold buys the 3rd (2,300) and 4th (2,000) recommended items in order.
  await page.waitForFunction(
    () => {
      const p = window.__HONOR_ARENA__!.getSim()!.getPlayer();
      return p.items.includes('rabadon') && p.items.includes('voidStaff') && p.gold < 1500;
    },
    null,
    { timeout: 15_000 },
  );
  const afterAutoBuy = await page.evaluate(() => {
    const api = window.__HONOR_ARENA__!;
    const p = api.getSim()!.getPlayer();
    return { items: p.items.filter(Boolean), gold: p.gold, autoBuy: p.autoBuy };
  });
  expect(afterAutoBuy.items).toEqual(['boots', 'echoStaff', 'rabadon', 'voidStaff']);
  expect(afterAutoBuy.autoBuy).toBe(true);
  await expect(page.locator('[data-hud-assist-progress]')).toHaveText('4/6');
  await expect(page.locator('[data-hud-assist-name]')).toHaveText('圣杯');
  await expect(page.locator('[data-hud="quick-buy"]')).toHaveClass(/is-auto/);
  // Turn auto-buy off again from the shop.
  await page.keyboard.press('p');
  await expect(page.locator('.shop-layer')).toBeVisible();
  await expect(page.locator('[data-shop-reco-count]')).toHaveText('4 / 6');
  await expect(page.locator('.reco-step.is-owned')).toHaveCount(4);
  await page.locator('[data-shop-toggle="auto-buy"]').click();
  await expect(page.locator('[data-shop-toggle="auto-buy"]')).toHaveAttribute('aria-checked', 'false');
  const autoFlagsOff = await page.evaluate(() => {
    const api = window.__HONOR_ARENA__!;
    return { settings: api.getUI()!.getSettings().autoBuy, hero: api.getSim()!.getPlayer().autoBuy };
  });
  expect(autoFlagsOff).toEqual({ settings: false, hero: false });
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

  // --- skill aim & cast (Q): hold shows preview, release casts --------------
  await page.evaluate(() => {
    const s = window.__HONOR_ARENA__!.getSim()!;
    const p = s.getPlayer();
    p.pos.x = 0;
    p.pos.z = 6;
    p.facing = 0;
    s.stop(p.id);
    (s as unknown as { debugResetCooldowns?: (id: number) => void }).debugResetCooldowns?.(p.id);
  });
  await page.waitForTimeout(500);
  await page.mouse.move(900, 480);
  await page.keyboard.down('q');
  await expect(page.locator('.hc-skill[data-hud-skill="0"]')).toHaveClass(/is-aiming/);
  await expect(page.locator('[data-hud-aim]')).toHaveClass(/is-on/);
  await expect(page.locator('[data-hud-aim]')).toContainText('松开施放');
  await expect(page.locator('[data-hud-aim]')).toContainText('右键取消');
  const beforeRelease = await page.evaluate(() => {
    const p = window.__HONOR_ARENA__!.getSim()!.getPlayer();
    return { cd: p.skillCooldowns[0], mp: p.mp };
  });
  expect(beforeRelease.cd).toBe(0);
  await page.screenshot({ path: 'test-results/aim.png' });
  await page.keyboard.up('q');
  await page.waitForFunction(() => window.__HONOR_ARENA__!.getSim()!.getPlayer().skillCooldowns[0] > 0, null, { timeout: 10_000 });
  await expect(page.locator('[data-hud-aim]')).not.toHaveClass(/is-on/);
  const afterRelease = await page.evaluate(() => {
    const p = window.__HONOR_ARENA__!.getSim()!.getPlayer();
    return { mp: p.mp };
  });
  expect(afterRelease.mp).toBeLessThan(beforeRelease.mp);

  // --- skill aim cancel: right click cancels without casting or moving -----
  await page.evaluate(() => {
    const s = window.__HONOR_ARENA__!.getSim()!;
    s.stop(s.getPlayer().id);
    s.debugResetCooldowns(s.getPlayer().id);
  });
  await page.waitForTimeout(300);
  await page.mouse.move(860, 470);
  await page.keyboard.down('e');
  await expect(page.locator('.hc-skill[data-hud-skill="1"]')).toHaveClass(/is-aiming/);
  await expect(page.locator('[data-hud-aim]')).toHaveClass(/is-on/);
  await page.mouse.click(1000, 520, { button: 'right' });
  await page.waitForTimeout(180);
  await page.keyboard.up('e');
  await page.waitForTimeout(280);
  const cancelState = await page.evaluate(() => {
    const p = window.__HONOR_ARENA__!.getSim()!.getPlayer();
    return {
      cd: p.skillCooldowns[1],
      moveTarget: p.moveTarget,
      movePath: p.movePath?.length ?? 0,
      commandAttack: p.commandAttackTargetId,
      aiming: document.querySelector('.hc-skill[data-hud-skill="1"]')?.classList.contains('is-aiming') ?? null,
      hintOn: document.querySelector('[data-hud-aim]')?.classList.contains('is-on') ?? null,
    };
  });
  expect(cancelState).toEqual({ cd: 0, moveTarget: null, movePath: 0, commandAttack: null, aiming: false, hintOn: false });

  // --- left-click basic attack on a nearby enemy hero ---------------------
  const enemyBefore = await page.evaluate(() => {
    const s = window.__HONOR_ARENA__!.getSim()!;
    const p = s.getPlayer();
    const enemy = s.state.heroes.find((h) => h.team === 'red' && h.alive)!;
    s.stop(enemy.id);
    enemy.pos.x = p.pos.x + 2.2;
    enemy.pos.z = p.pos.z;
    enemy.prevPos.x = enemy.pos.x;
    enemy.prevPos.z = enemy.pos.z;
    s.applyStatus(enemy, { kind: 'stun', duration: 8, sourceId: null });
    (s as unknown as { debugResetCooldowns?: (id: number) => void }).debugResetCooldowns?.(enemy.id);
    return { id: enemy.id, hp: enemy.hp, name: enemy.name };
  });
  await page.waitForTimeout(450);
  const enemyScreen = await page.evaluate((id) => {
    const e = window.__HONOR_ARENA__!.getSim()!.getEntity(id)!;
    return window.__HONOR_ARENA__!.getRenderer()!.projectToScreen(e.pos, 1.5);
  }, enemyBefore.id);
  await page.mouse.move(Math.round(enemyScreen.x), Math.round(enemyScreen.y));
  await expect(page.locator('[data-hud-target]')).toHaveClass(/is-on/, { timeout: 10_000 });
  await expect(page.locator('[data-hud-target]')).toContainText(enemyBefore.name);
  await expect(page.locator('[data-hud-target]')).toContainText('KDA');
  await page.screenshot({ path: 'test-results/target-panel.png' });
  await page.mouse.click(Math.round(enemyScreen.x), Math.round(enemyScreen.y));
  await page.waitForFunction(
    ({ id, hp }) => {
      const e = window.__HONOR_ARENA__!.getSim()!.getEntity(id);
      return !!e && e.hp < hp;
    },
    enemyBefore,
    { timeout: 10_000 },
  );
  await page.mouse.move(500, 360);
  await expect(page.locator('[data-hud-target]')).not.toHaveClass(/is-on/, { timeout: 10_000 });
  await page.screenshot({ path: 'test-results/gameplay.png' });

  // --- auto-attack toggle: HUD switch drives the sim; idle attacks hit only in range ---
  const duel = await page.evaluate(() => {
    const api = window.__HONOR_ARENA__!;
    const sim = api.getSim()!;
    const p = sim.getPlayer();
    const enemy = sim.state.heroes.find((h) => h.team === 'red' && h.alive)!;
    // This toggle check runs on slow SwiftShader too; keep the staged player
    // alive through incidental bot/tower damage while we wait on the harness.
    p.maxHp = Math.max(p.maxHp, 999_999);
    p.hp = p.maxHp;
    sim.stop(p.id);
    sim.stop(enemy.id);
    sim.debugResetCooldowns(p.id);
    p.pos.x = 0;
    p.pos.z = -28;
    p.prevPos.x = 0;
    p.prevPos.z = -28;
    enemy.pos.x = 3;
    enemy.pos.z = -28;
    enemy.prevPos.x = 3;
    enemy.prevPos.z = -28;
    sim.applyStatus(enemy, { kind: 'stun', duration: 30, sourceId: null });
    enemy.hp = enemy.maxHp;
    return { enemyId: enemy.id, fullHp: enemy.maxHp };
  });
  // Auto-attack is on by default: the idle hero shoots the stunned enemy in range.
  await page.waitForFunction(
    ({ enemyId, fullHp }) => {
      const e = window.__HONOR_ARENA__!.getSim()!.getEntity(enemyId);
      return !!e && e.hp < fullHp;
    },
    duel,
    { timeout: 15_000 },
  );
  // Toggle it off from the HUD; once in-flight projectiles land, HP stops dropping.
  await page.locator('[data-hud="toggle-auto-attack"]').click();
  await expect(page.locator('[data-hud="toggle-auto-attack"]')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('[data-hud-assist-auto]')).toHaveText('关');
  const flagsOff = await page.evaluate(() => {
    const api = window.__HONOR_ARENA__!;
    const p = api.getSim()!.getPlayer();
    return {
      settings: api.getUI()!.getSettings().autoAttack,
      hero: p.autoAttack,
      snapshot: api.getSnapshot()!.heroes.find((h) => h.id === p.id)!.autoAttack,
      pressed: document.querySelector('[data-hud="toggle-auto-attack"]')?.getAttribute('aria-pressed'),
    };
  });
  expect(flagsOff).toEqual({ settings: false, hero: false, snapshot: false, pressed: 'false' });
  await page.waitForTimeout(1200);
  await page.evaluate(({ enemyId }) => {
    const api = window.__HONOR_ARENA__!;
    const e = api.getSim()!.getEntity(enemyId)!;
    e.hp = e.maxHp;
    api.debugAdvance(0.05);
  }, duel);
  const hpOffStart = await page.evaluate((id) => window.__HONOR_ARENA__!.getSim()!.getEntity(id)!.hp, duel.enemyId);
  await page.waitForTimeout(1600);
  const hpOffEnd = await page.evaluate((id) => window.__HONOR_ARENA__!.getSim()!.getEntity(id)!.hp, duel.enemyId);
  expect(hpOffEnd).toBe(hpOffStart);
  // Turn it back on: idle auto-attacks resume.
  await page.locator('[data-hud="toggle-auto-attack"]').click();
  await expect(page.locator('[data-hud="toggle-auto-attack"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-hud-assist-auto]')).toHaveText('开');
  await page.waitForFunction(
    ({ enemyId }) => {
      const e = window.__HONOR_ARENA__!.getSim()!.getEntity(enemyId);
      return !!e && e.hp < e.maxHp;
    },
    duel,
    { timeout: 15_000 },
  );
  const flagsOn = await page.evaluate(() => {
    const api = window.__HONOR_ARENA__!;
    return { settings: api.getUI()!.getSettings().autoAttack, hero: api.getSim()!.getPlayer().autoAttack };
  });
  expect(flagsOn).toEqual({ settings: true, hero: true });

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
  // A rematch starts clean: the build is empty and auto-buy is off again.
  const rematch = await page.evaluate(() => {
    const sim = window.__HONOR_ARENA__!.getSim()!;
    const p = sim.getPlayer();
    return { items: p.items.filter(Boolean), autoAttack: p.autoAttack, autoBuy: p.autoBuy, lastPing: sim.getLastPing() };
  });
  expect(rematch).toEqual({ items: [], autoAttack: true, autoBuy: false, lastPing: null });
  await expect(page.locator('[data-hud-assist-progress]')).toHaveText('0/6');
  await expect(page.locator('[data-hud="toggle-auto-attack"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-hud-target]')).not.toHaveClass(/is-on/);
  await expect(page.locator('[data-hud-aim]')).not.toHaveClass(/is-on/);

  expect(pageErrors, pageErrors.join('\n')).toEqual([]);
});
