import { describe, expect, it } from 'vitest';
import { HERO_IDS, HEROES } from '../../src/game/data/heroes';
import { ROLE_ORDER } from '../../src/game/data/constants';
import { buildLineup, getHeroesForRole, getRecommendedRole, validateLineup } from '../../src/game/data/lineup';

describe('lineup builder', () => {
  it('builds a valid 5v5 lineup for every hero and role', () => {
    for (const heroId of HERO_IDS) {
      for (const role of ROLE_ORDER) {
        const lineup = buildLineup(heroId, role, 7);
        const validation = validateLineup(lineup);
        expect(validation.ok, `${heroId}/${role}: ${validation.errors.join('; ')}`).toBe(true);
        expect(lineup.allies).toHaveLength(5);
        expect(lineup.enemies).toHaveLength(5);
        expect(lineup.allies[0]).toMatchObject({ heroId, role, isPlayer: true, slot: 0 });
        const allHeroes = [...lineup.allies, ...lineup.enemies].map((p) => p.heroId);
        expect(new Set(allHeroes).size).toBe(10);
        expect(new Set(allHeroes)).toEqual(new Set(HERO_IDS));
        for (const team of ['allies', 'enemies'] as const) {
          expect(lineup[team].map((p) => p.role).sort()).toEqual(ROLE_ORDER.slice().sort());
          expect(lineup[team].map((p) => p.slot).sort()).toEqual([0, 1, 2, 3, 4]);
        }
      }
    }
  });

  it('is deterministic for a seed and varies across seeds', () => {
    const a = buildLineup('arthur', 'top', 42);
    const b = buildLineup('arthur', 'top', 42);
    expect(a).toEqual(b);
    const variants = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const lineup = buildLineup('arthur', 'top', seed);
      variants.add(lineup.enemies.map((p) => p.heroId).join(','));
    }
    expect(variants.size).toBeGreaterThan(1);
  });

  it('prefers heroes on their recommended roles', () => {
    const lineup = buildLineup('houyi', 'adc', 3);
    const allyAdc = lineup.allies.find((p) => p.role === 'adc');
    expect(allyAdc?.heroId).toBe('houyi');
    const enemyAdc = lineup.enemies.find((p) => p.role === 'adc');
    expect(HEROES[enemyAdc!.heroId].roles).toContain('adc');
    const enemySupport = lineup.enemies.find((p) => p.role === 'support');
    expect(HEROES[enemySupport!.heroId].roles).toContain('support');
  });

  it('exposes role helpers', () => {
    for (const role of ROLE_ORDER) {
      expect(getHeroesForRole(role).length).toBeGreaterThanOrEqual(2);
    }
    for (const heroId of HERO_IDS) {
      expect(HEROES[heroId].roles).toContain(getRecommendedRole(heroId));
    }
  });
});
