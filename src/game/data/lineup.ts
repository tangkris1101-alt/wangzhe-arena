import type { HeroId, LineupSlot, Role } from '../sim/types';
import { HERO_IDS, HEROES } from './heroes';
import { ROLE_ORDER } from './constants';
import { hashString, Rng } from '../sim/rng';

export interface Lineup {
  allies: LineupSlot[];
  enemies: LineupSlot[];
  seed: number;
}

const ROLE_SCARCITY: Record<Role, number> = {
  adc: 0,
  support: 1,
  mid: 2,
  jungle: 3,
  top: 4,
};

function preferenceScore(heroId: HeroId, role: Role): number {
  const hero = HEROES[heroId];
  if (hero.role === role) return 100;
  if (hero.roles.includes(role)) return 62;
  return 0;
}

/**
 * Assigns all 10 heroes to two 5-player teams with one hero per role on each
 * team. The player's hero/role is fixed; the remaining 9 heroes are matched to
 * the 9 remaining role slots by a small branch-and-bound search that maximises
 * role preference. Deterministic for a given (hero, role, seed).
 */
export function buildLineup(playerHeroId: HeroId, playerRole: Role, seed = 1): Lineup {
  const rng = new Rng(hashString(`${playerHeroId}:${playerRole}:${seed}`));
  const tieBreak: Record<string, number> = {};
  for (const id of HERO_IDS) tieBreak[id] = rng.range(0, 6);

  const remainingHeroes = HERO_IDS.filter((id) => id !== playerHeroId);
  const allyRoles = ROLE_ORDER.filter((r) => r !== playerRole).sort((a, b) => ROLE_SCARCITY[a] - ROLE_SCARCITY[b]);
  const enemyRoles = ROLE_ORDER.slice().sort((a, b) => ROLE_SCARCITY[a] - ROLE_SCARCITY[b]);

  type Slot = { team: 'ally' | 'enemy'; role: Role };
  const slots: Slot[] = [
    ...allyRoles.map((role) => ({ team: 'ally' as const, role })),
    ...enemyRoles.map((role) => ({ team: 'enemy' as const, role })),
  ];

  const scoreOf = (heroId: HeroId, role: Role): number => preferenceScore(heroId, role) + tieBreak[heroId];
  const maxScore = 106;

  let bestScore = -Infinity;
  let bestAssignment: HeroId[] | null = null;
  const used = new Set<HeroId>();
  const current: HeroId[] = [];

  const dfs = (index: number, score: number): void => {
    if (score + (slots.length - index) * maxScore <= bestScore) return;
    if (index === slots.length) {
      if (score > bestScore) {
        bestScore = score;
        bestAssignment = current.slice();
      }
      return;
    }
    const slot = slots[index];
    const candidates = remainingHeroes
      .filter((id) => !used.has(id))
      .sort((a, b) => scoreOf(b, slot.role) - scoreOf(a, slot.role) || a.localeCompare(b));
    for (const heroId of candidates) {
      used.add(heroId);
      current.push(heroId);
      dfs(index + 1, score + scoreOf(heroId, slot.role));
      current.pop();
      used.delete(heroId);
    }
  };
  dfs(0, 0);

  if (!bestAssignment) {
    // Extremely defensive fallback: greedy assignment.
    const fallback: HeroId[] = [];
    const pool = remainingHeroes.slice();
    for (const slot of slots) {
      let bestIdx = 0;
      let bestVal = -Infinity;
      for (let i = 0; i < pool.length; i++) {
        const val = scoreOf(pool[i], slot.role);
        if (val > bestVal) {
          bestVal = val;
          bestIdx = i;
        }
      }
      fallback.push(pool.splice(bestIdx, 1)[0]);
    }
    bestAssignment = fallback;
  }

  const assignment = bestAssignment as HeroId[];
  const allies: LineupSlot[] = [{ heroId: playerHeroId, role: playerRole, isPlayer: true, slot: 0 }];
  const enemies: LineupSlot[] = [];
  let allySlot = 1;
  let enemySlot = 0;
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const heroId = assignment[i];
    if (slot.team === 'ally') {
      allies.push({ heroId, role: slot.role, isPlayer: false, slot: allySlot++ });
    } else {
      enemies.push({ heroId, role: slot.role, isPlayer: false, slot: enemySlot++ });
    }
  }
  allies.sort((a, b) => a.slot - b.slot);
  enemies.sort((a, b) => a.slot - b.slot);
  return { allies, enemies, seed };
}

export function validateLineup(lineup: Lineup): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const all = [...lineup.allies, ...lineup.enemies];
  if (all.length !== 10) errors.push(`expected 10 players, got ${all.length}`);
  const heroIds = all.map((p) => p.heroId);
  if (new Set(heroIds).size !== heroIds.length) errors.push('duplicate hero in lineup');
  for (const team of ['allies', 'enemies'] as const) {
    const roles = lineup[team].map((p) => p.role).sort();
    if (roles.join(',') !== ROLE_ORDER.slice().sort().join(',')) errors.push(`${team} roles are not one-per-role`);
  }
  if (!lineup.allies.some((p) => p.isPlayer)) errors.push('player missing from allies');
  return { ok: errors.length === 0, errors };
}

export function getRecommendedRole(heroId: HeroId): Role {
  return HEROES[heroId].role;
}

export function getHeroesForRole(role: Role): HeroId[] {
  return HERO_IDS.filter((id) => HEROES[id].roles.includes(role));
}

export function getLineupTeamPower(lineup: Lineup, team: 'allies' | 'enemies'): number {
  return lineup[team].reduce((sum, p) => {
    const h = HEROES[p.heroId];
    return sum + h.stats.base.maxHp / 100 + h.stats.base.attackDamage + h.stats.base.armor * 0.5;
  }, 0);
}

export function getRoleLabel(role: Role): string {
  const labels: Record<Role, string> = {
    top: '对抗路',
    jungle: '打野',
    mid: '中路',
    adc: '发育路',
    support: '游走',
  };
  return labels[role];
}
