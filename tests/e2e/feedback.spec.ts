import { expect, test, type Page } from '@playwright/test';

/**
 * Regression coverage for combat feedback and audio pausing:
 *  - continuous healing (fountain / natural / item regen) shows the same green
 *    "+N" float as skill heals, without emitting heal events, heal SFX or
 *    inflating the post-game healing stat;
 *  - every paused state (Esc menu, shop, held Tab scoreboard, settings modal)
 *    fully silences the procedural score and resumes it afterwards, including
 *    returning to the lobby from the pause menu;
 *  - UI/SFX feedback keeps working while the score is silent.
 *
 * Music is observed through a small Web Audio probe installed before page load.
 * The first gain created is the master bus; long-lived gains wired straight
 * into master are the SFX and music buses (per-note gains connect to those,
 * never to master), so `buses` drops to 1 exactly when the score is detached.
 */

test.describe.configure({ mode: 'serial' });
test.setTimeout(300_000);

type AudioSnapshot = { oscs: number; buses: number };

async function installAudioProbe(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const probe: {
      rec: { oscs: number; gains: { index: number; connectedTo: (number | string)[]; disconnects: number }[] } | null;
    } = { rec: null };
    (window as unknown as { __audioProbe: typeof probe }).__audioProbe = probe;
    const RealAudioContext = window.AudioContext;
    window.AudioContext = class AudioContextProbe extends RealAudioContext {
      constructor(...args: ConstructorParameters<typeof AudioContext>) {
        super(...args);
        const rec = { oscs: 0, gains: [] as { index: number; connectedTo: (number | string)[]; disconnects: number }[] };
        probe.rec = rec;
        const nodeRecord = new WeakMap<AudioNode, (typeof rec.gains)[number]>();
        const createGain = this.createGain.bind(this);
        this.createGain = (): GainNode => {
          const gain = createGain();
          const item = { index: rec.gains.length, connectedTo: [] as (number | string)[], disconnects: 0 };
          rec.gains.push(item);
          nodeRecord.set(gain, item);
          const connect = gain.connect.bind(gain);
          gain.connect = ((destination: AudioNode, ...rest: unknown[]) => {
            const dest = nodeRecord.get(destination);
            item.connectedTo.push(dest ? dest.index : destination === this.destination ? 'dest' : 'other');
            return (connect as (...a: unknown[]) => unknown)(destination, ...rest);
          }) as GainNode['connect'];
          const disconnect = gain.disconnect.bind(gain);
          gain.disconnect = ((...rest: unknown[]) => {
            item.disconnects++;
            item.connectedTo = [];
            return (disconnect as (...a: unknown[]) => unknown)(...rest);
          }) as GainNode['disconnect'];
          return gain;
        };
        const createOscillator = this.createOscillator.bind(this);
        this.createOscillator = (): OscillatorNode => {
          rec.oscs++;
          return createOscillator();
        };
      }
    };
  });
}

type HealFloatRecord = { text: string; t: number };

/**
 * Record every floating combat text node as soon as it is appended. Reading
 * the live DOM is racy under SwiftShader: a stalled frame can outlive the
 * 1.25s float lifetime before the next poll runs, so the persistent history
 * (still real DOM nodes with the real `.dmg--heal` class) is the evidence.
 */
async function installFloatProbe(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const probe: { added: { cls: string; text: string; t: number }[] } = { added: [] };
    (window as unknown as { __floatProbe: typeof probe }).__floatProbe = probe;
    const start = (): void => {
      const root = document.body;
      if (!root) return;
      const observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
          for (const node of Array.from(mutation.addedNodes)) {
            if (!(node instanceof HTMLElement) || !node.classList.contains('dmg')) continue;
            probe.added.push({ cls: node.className, text: node.textContent ?? '', t: performance.now() });
          }
        }
      });
      observer.observe(root, { childList: true, subtree: true });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
  });
}

async function audioState(page: Page): Promise<AudioSnapshot> {
  return page.evaluate(() => {
    const probe = (window as unknown as { __audioProbe?: { rec: { oscs: number; gains: { index: number; connectedTo: (number | string)[] }[] } | null } })
      .__audioProbe;
    const rec = probe?.rec;
    if (!rec) return { oscs: 0, buses: 0 };
    return {
      oscs: rec.oscs,
      buses: rec.gains.filter((g) => g.index !== 0 && g.connectedTo.includes(0)).length,
    };
  });
}

async function healFloatHistory(page: Page): Promise<HealFloatRecord[]> {
  return page.evaluate(() => {
    const probe = (window as unknown as { __floatProbe?: { added: { cls: string; text: string; t: number }[] } }).__floatProbe;
    if (!probe) return [];
    return probe.added.filter((f) => String(f.cls).split(/\s+/).includes('dmg--heal')).map((f) => ({ text: f.text, t: f.t }));
  });
}

async function healFloatTexts(page: Page): Promise<string[]> {
  return (await healFloatHistory(page)).map((f) => f.text);
}

async function isPaused(page: Page): Promise<boolean> {
  return page.evaluate(() => window.__HONOR_ARENA__?.getAppState().paused === true);
}

/** The score is silent: the music bus is detached, only the SFX bus remains. */
async function expectSilentScore(page: Page): Promise<void> {
  await expect.poll(async () => (await audioState(page)).buses, { timeout: 5_000 }).toBe(1);
}

/** The score is playing again: a fresh music bus is attached to master. */
async function expectMusicResumed(page: Page): Promise<void> {
  await expect.poll(async () => (await audioState(page)).buses, { timeout: 5_000 }).toBe(2);
}

/**
 * Wait until the score actually schedules fresh notes. SwiftShader can stall a
 * frame for longer than one music step, so a fixed sleep is not reliable here;
 * the audible/created-oscillator evidence is what matters.
 */
async function expectMusicScheduling(page: Page): Promise<void> {
  const before = await audioState(page);
  await expect
    .poll(async () => (await audioState(page)).oscs, { timeout: 10_000, message: 'music should keep scheduling notes' })
    .toBeGreaterThan(before.oscs);
}

test('回血 +n 飘字与暂停静音（Esc / 商店 / 计分板 / 设置 / 返回大厅）', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.stack ?? err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await installAudioProbe(page);
  await installFloatProbe(page);

  await page.goto('/');
  await page.waitForSelector('[data-menu="start"]', { timeout: 60_000 });
  await page.locator('[data-menu="start"]').click();
  await page.waitForSelector('.screen-hero-select.is-active');
  await page.locator('[data-hero-card="caiwenji"]').click();
  await page.waitForFunction(() => window.__HONOR_ARENA__?.getUI()?.getSelectedHeroId() === 'caiwenji');
  await page.locator('[data-hs="start"]').click();
  // Shader precompilation under SwiftShader can be slow, especially when the
  // host is also running other browser work; give the match generous time.
  await page.waitForSelector('.screen-game.is-active', { timeout: 180_000 });
  await page.waitForFunction(() => window.__HONOR_ARENA__?.getSnapshot()?.heroes?.length === 10, null, { timeout: 180_000 });
  await expect(page.locator('#match-loading.is-visible')).toHaveCount(0, { timeout: 60_000 });
  await page.waitForTimeout(1500);
  const floatBaseline = (await healFloatHistory(page)).length;

  // --- 1. continuous healing: green +N floats without touching heal stats ----
  const setup = await page.evaluate(() => {
    const sim = window.__HONOR_ARENA__!.getSim()!;
    const p = sim.getPlayer();
    p.hp = Math.max(50, Math.round(p.maxHp * 0.3));
    return { maxHp: p.maxHp, healingDone: p.healingDone };
  });
  await expect
    .poll(
      async () => {
        const texts = (await healFloatTexts(page)).slice(floatBaseline);
        return texts.some((t) => /^\+\d+$/.test(t) && Number(t.slice(1)) > 100);
      },
      { timeout: 15_000, message: 'fountain regeneration should float a green +N' },
    )
    .toBe(true);
  for (const text of (await healFloatTexts(page)).slice(floatBaseline)) {
    expect(text).toMatch(/^\+\d+$/);
    expect(Number(text.slice(1))).toBeGreaterThan(0);
  }
  const afterRegen = await page.evaluate(() => {
    const p = window.__HONOR_ARENA__!.getSim()!.getPlayer();
    return { hp: p.hp, healingDone: p.healingDone, inFountain: p.inFountain };
  });
  expect(afterRegen.inFountain).toBe(true);
  expect(afterRegen.hp).toBeGreaterThan(setup.maxHp * 0.3);
  // Regen floats are visual-only: no healingDone / heal-event accounting.
  expect(afterRegen.healingDone).toBe(setup.healingDone);

  // Existing skill/passive heal path still floats its exact amount and counts.
  await page.evaluate(() => {
    const sim = window.__HONOR_ARENA__!.getSim()!;
    const p = sim.getPlayer();
    sim.healUnit(p, 500, p, { applyHealPower: false });
  });
  await expect
    .poll(async () => (await healFloatTexts(page)).slice(floatBaseline).includes('+500'), {
      timeout: 10_000,
      message: 'healUnit should still float +500',
    })
    .toBe(true);
  const afterHeal = await page.evaluate(() => {
    const p = window.__HONOR_ARENA__!.getSim()!.getPlayer();
    return { healingDone: p.healingDone, hp: p.hp, maxHp: p.maxHp };
  });
  expect(afterHeal.healingDone).toBeCloseTo(setup.healingDone + 500, 3);
  expect(afterHeal.hp).toBeLessThan(afterHeal.maxHp);
  for (const text of (await healFloatTexts(page)).slice(floatBaseline)) {
    expect(text).toMatch(/^\+\d+$/);
    expect(Number(text.slice(1))).toBeGreaterThan(0);
  }

  // --- 2. music runs during normal play --------------------------------------
  const play = await audioState(page);
  expect(play.buses).toBe(2);
  await expectMusicScheduling(page);

  // --- 3. Esc pause menu: score goes completely silent -----------------------
  await page.keyboard.press('Escape');
  await expect(page.locator('.pause-layer')).toBeVisible();
  await expect.poll(() => isPaused(page)).toBe(true);
  await expectSilentScore(page);
  const pauseA = await audioState(page);
  await page.waitForTimeout(1400);
  const pauseB = await audioState(page);
  expect(pauseB.oscs).toBe(pauseA.oscs);
  expect(pauseB.buses).toBe(1);

  await page.locator('button[data-pause-action="resume"]').click();
  await expect(page.locator('.pause-layer')).toBeHidden();
  await expect.poll(() => isPaused(page)).toBe(false);
  await expectMusicResumed(page);
  await expectMusicScheduling(page);

  // --- 4. shop (P) pauses and silences too -----------------------------------
  await page.keyboard.press('p');
  await expect(page.locator('.shop-layer')).toBeVisible();
  await expect.poll(() => isPaused(page)).toBe(true);
  await expectSilentScore(page);
  const shopA = await audioState(page);
  await page.waitForTimeout(1200);
  const shopB = await audioState(page);
  expect(shopB.oscs).toBe(shopA.oscs);
  await page.keyboard.press('p');
  await expect(page.locator('.shop-layer')).toBeHidden();
  await expect.poll(() => isPaused(page)).toBe(false);
  await expectMusicResumed(page);
  await expectMusicScheduling(page);

  // --- 5. held Tab scoreboard pauses and silences ----------------------------
  await page.keyboard.down('Tab');
  await expect.poll(() => isPaused(page)).toBe(true);
  await expectSilentScore(page);
  const tabA = await audioState(page);
  await page.waitForTimeout(1200);
  const tabB = await audioState(page);
  expect(tabB.oscs).toBe(tabA.oscs);
  await page.keyboard.up('Tab');
  await expect.poll(() => isPaused(page)).toBe(false);
  await expectMusicResumed(page);
  await expectMusicScheduling(page);

  // --- 6. settings modal above the pause menu stays silent -------------------
  await page.keyboard.press('Escape');
  await expect(page.locator('.pause-layer')).toBeVisible();
  await page.locator('[data-pause-action="settings"]').click();
  await expect(page.locator('.modal-layer:not([hidden])')).toBeVisible();
  await expect.poll(() => isPaused(page)).toBe(true);
  await expectSilentScore(page);
  const settingsA = await audioState(page);
  await page.waitForTimeout(1200);
  const settingsB = await audioState(page);
  expect(settingsB.oscs).toBe(settingsA.oscs);
  await page.keyboard.press('Escape');
  await expect(page.locator('.modal-layer:not([hidden])')).toHaveCount(0);
  await expect.poll(() => isPaused(page)).toBe(true);
  expect((await audioState(page)).buses).toBe(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.pause-layer')).toBeHidden();
  await expect.poll(() => isPaused(page)).toBe(false);
  await expectMusicResumed(page);
  await expectMusicScheduling(page);

  // --- 7. pause -> return to lobby: the menu score must come back ------------
  await page.keyboard.press('Escape');
  await expect(page.locator('.pause-layer')).toBeVisible();
  await page.locator('[data-pause-action="return"]').click();
  await page.locator('[data-pause-action="confirm-return"]').click();
  await expect(page.locator('.screen-menu.is-active')).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => isPaused(page)).toBe(false);
  await expectMusicResumed(page);
  await expectMusicScheduling(page);

  expect(errors, errors.join('\n')).toEqual([]);
});
