import { describe, expect, it } from 'vitest';
import { MATCH } from '../../src/game/data/constants';
import { MatchSimulation } from '../../src/game/sim';
import { ITEM_PASSIVE } from '../../src/game/sim/items';
import type { Hero, SimEvent } from '../../src/game/sim/types';

type Ev<T extends SimEvent['type']> = Extract<SimEvent, { type: T }>;

function evsOf<T extends SimEvent['type']>(events: SimEvent[], type: T): Ev<T>[] {
  return events.filter((e): e is Ev<T> => e.type === type);
}

function makeSim(overrides: Partial<ConstructorParameters<typeof MatchSimulation>[0]> = {}): MatchSimulation {
  return new MatchSimulation({
    playerHeroId: 'daji',
    playerRole: 'mid',
    playerArcana: 'arcane',
    difficulty: 'normal',
    seed: 42,
    ...overrides,
  });
}

function place(sim: MatchSimulation, id: number, x: number, z: number): void {
  const u = sim.getEntity(id);
  if (!u) throw new Error(`no entity ${id}`);
  u.pos.x = x;
  u.pos.z = z;
  u.prevPos.x = x;
  u.prevPos.z = z;
  if (u.kind === 'hero') {
    const h = u as Hero;
    h.moveTarget = null;
    h.movePath = null;
    h.moveDir = null;
  }
}

/**
 * Continuous HP recovery (fountain, natural regen, Warmog's passive) feeds the
 * same green "+N" float as skill heals, but with its own `regen` event so the
 * existing `heal` semantics (SFX, healingDone, tests) stay untouched.
 */
describe('continuous healing "+N" feedback', () => {
  it('aggregates fountain regeneration into one regen event per interval, not heal events', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    hero.hp = 100;
    hero.mp = 0;
    sim.drainEvents();
    const t0 = sim.state.time;
    sim.debugAdvance(1.25);
    const events = sim.drainEvents();

    const regens = evsOf(events, 'regen').filter((e) => e.targetId === hero.id);
    expect(hero.inFountain).toBe(true);
    expect(regens).toHaveLength(1);
    const elapsed = regens[0].time - t0;
    // One interval (allow float drift in the accumulated simulation clock).
    expect(elapsed).toBeGreaterThan(0.99);
    expect(elapsed).toBeLessThan(1.1);
    // Emitted amount is the HP actually restored in that window (natural + 7% fountain).
    const expected = (hero.stats.hpRegen + hero.maxHp * MATCH.fountainHealPct) * elapsed;
    expect(regens[0].amount).toBeGreaterThan(expected * 0.95);
    expect(regens[0].amount).toBeLessThan(expected * 1.05);
    expect(regens[0].amount).toBeGreaterThan(hero.maxHp * MATCH.fountainHealPct * 0.8);
    expect(regens[0].amount).toBeLessThanOrEqual(hero.maxHp);
    expect(regens[0].pos.x).toBeCloseTo(hero.pos.x, 5);
    expect(regens[0].pos.z).toBeCloseTo(hero.pos.z, 5);

    // Regen is visual-only: it must not masquerade as a skill heal / heal SFX
    // or inflate the post-game healing stat.
    expect(evsOf(events, 'heal').filter((e) => e.targetId === hero.id)).toHaveLength(0);
    expect(evsOf(events, 'sfx').filter((e) => e.name === 'heal')).toHaveLength(0);
    expect(hero.healingDone).toBe(0);
  });

  it('emits regen events for natural out-of-fountain regeneration with the restored amount', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    place(sim, hero.id, 0, -28);
    hero.hp = Math.round(hero.maxHp * 0.5);
    hero.mp = hero.maxMp;
    sim.drainEvents();
    const t0 = sim.state.time;
    sim.debugAdvance(1.2);
    const events = sim.drainEvents();

    const regens = evsOf(events, 'regen').filter((e) => e.targetId === hero.id);
    expect(hero.inFountain).toBe(false);
    expect(regens).toHaveLength(1);
    const elapsed = regens[0].time - t0;
    expect(regens[0].amount).toBeCloseTo(hero.stats.hpRegen * elapsed, 3);
    expect(regens[0].amount).toBeGreaterThanOrEqual(0.5);
    expect(evsOf(events, 'heal').filter((e) => e.targetId === hero.id)).toHaveLength(0);
    expect(hero.healingDone).toBe(0);
  });

  it("includes Warmog's out-of-combat regeneration in the '+N' tally", () => {
    const sim = makeSim({ playerHeroId: 'houyi', playerRole: 'adc', playerArcana: 'crit' });
    const hero = sim.getPlayer();
    place(sim, hero.id, 0, -28);
    sim.debugAddGold(hero.id, 2500);
    expect(sim.buyItem(hero.id, 'warmog')).toBe(true);
    hero.hp = Math.round(hero.maxHp * 0.5);
    hero.mp = hero.maxMp;
    sim.drainEvents();
    const t0 = sim.state.time;
    sim.debugAdvance(1.2);
    const regens = evsOf(sim.drainEvents(), 'regen').filter((e) => e.targetId === hero.id);

    expect(regens).toHaveLength(1);
    const elapsed = regens[0].time - t0;
    const perSecond = hero.stats.hpRegen + hero.maxHp * ITEM_PASSIVE.warmogRegenPct;
    expect(regens[0].amount).toBeCloseTo(perSecond * elapsed, 2);
    // The item passive adds a meaningful chunk on top of natural regen.
    expect(regens[0].amount).toBeGreaterThan(hero.stats.hpRegen * elapsed + 10);
  });

  it('never emits a +0 regen float when full HP or nearly full', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    hero.hp = hero.maxHp;
    hero.mp = hero.maxMp;
    sim.drainEvents();
    sim.debugAdvance(1.5);
    let events = sim.drainEvents();
    expect(evsOf(events, 'regen').filter((e) => e.targetId === hero.id)).toHaveLength(0);

    hero.hp = hero.maxHp - 0.2;
    sim.drainEvents();
    sim.debugAdvance(1.5);
    events = sim.drainEvents();
    expect(evsOf(events, 'regen').filter((e) => e.targetId === hero.id)).toHaveLength(0);
    for (const r of evsOf(events, 'regen')) expect(r.amount).toBeGreaterThanOrEqual(0.5);
    expect(hero.hp).toBeCloseTo(hero.maxHp, 5);
  });

  it('keeps existing heal events, healingDone and the heal SFX mapping intact', () => {
    const sim = makeSim();
    const hero = sim.getPlayer();
    hero.hp = Math.round(hero.maxHp * 0.4);
    sim.drainEvents();
    const healed = sim.healUnit(hero, 120, hero, {});
    const events = sim.drainEvents();

    expect(healed).toBeCloseTo(120, 5);
    const heals = evsOf(events, 'heal');
    expect(heals).toHaveLength(1);
    expect(heals[0].targetId).toBe(hero.id);
    expect(heals[0].sourceId).toBe(hero.id);
    expect(heals[0].amount).toBeCloseTo(120, 5);
    expect(evsOf(events, 'regen')).toHaveLength(0);
    expect(hero.healingDone).toBeCloseTo(120, 5);
  });
});
