/**
 * Teamfight / skirmish execution shared by every role.
 *
 * Target choice follows the team focus target on hard, prefers low-HP and
 * squishy enemies, avoids unsupported tower dives, and kites with ranged
 * carries. Skills are delegated to `skills.ts` (hint-driven).
 */
import type { Hero, Vec2 } from '../types';
import { clamp, distance, normalize } from '../math';
import type { Battlefield } from './shared';
import {
  baseCenter,
  canDiveTarget,
  enemyTowerRiskAt,
  heroHpPct,
  heroRawHpPct,
  isCrowdControlled,
  isMelee,
  isTargetable,
  localBalance,
  nearestEnemyHero,
  roleCarryScore,
} from './shared';
import { tryCastSkills } from './skills';
import type { BotController } from './bot';

export type CombatMode = 'teamfight' | 'gank' | 'trade' | 'defend' | 'skirmish' | 'peel';

export interface CombatOptions {
  mode: CombatMode;
  /** Max distance from the hero to chase a target. */
  chaseRange?: number;
  /** Ally to protect (support). */
  protectId?: number | null;
  /** Preferred area (objective / defend point / lane front). */
  anchor?: Vec2 | null;
  /** Defending base: never disengage due to numbers. */
  defensive?: boolean;
}

export type CombatResult = 'fighting' | 'none' | 'disengage';

const DEFAULT_CHASE: Record<CombatMode, number> = {
  teamfight: 16,
  skirmish: 14,
  gank: 17,
  trade: 8.5,
  defend: 21,
  peel: 11,
};

/** Pick the enemy hero this bot should hit right now, or null when none is reachable. */
export function chooseCombatTarget(bot: BotController, bf: Battlefield, opts: CombatOptions): Hero | null {
  const hero = bot.hero;
  const params = bot.params;
  const chase = opts.chaseRange ?? DEFAULT_CHASE[opts.mode];
  const reach = chase + (isMelee(hero) ? 1.6 : 0.6);
  const enemyBase = baseCenter(bf.enemyTeam);
  const cands: { e: Hero; score: number }[] = [];

  for (const e of bf.enemiesAlive) {
    if (!isTargetable(e)) continue;
    const d = distance(hero.pos, e.pos);
    if (d > reach) continue;
    // Never chase into the enemy fountain (outside of an all-in push on the crystal).
    if (opts.mode !== 'defend' && distance(e.pos, enemyBase) < 13 && distance(hero.pos, enemyBase) > 15) continue;
    const risk = enemyTowerRiskAt(bf, e.pos, 0.8);
    if (risk && !canDiveTarget(bot, bf, e, risk)) continue;
    const effPct = clamp((e.hp + e.shield) / Math.max(1, e.maxHp), 0, 1.5);

    let score: number;
    if (params.difficulty === 'easy') {
      // Easy bots mostly whack whoever is closest and sometimes get distracted.
      score = 100 - d * 9 - effPct * 12 + bot.rng.float() * 22;
    } else {
      score = 100 - effPct * 55 + roleCarryScore(e.role) * (0.7 + params.aggression * 0.5) - d * 1.5;
      if (effPct < 0.32) score += 26;
      if (effPct < 0.18) score += 22;
      if (isCrowdControlled(e)) score += 10;
      if (e.channel) score += 9;
      const focusId = bot.plan.focusTargetId;
      if (focusId != null && e.id === focusId) score += 30 + params.focusFire * 35;
      if (opts.protectId != null) {
        const ally = bf.alliesAlive.find((a) => a.id === opts.protectId);
        if (ally) {
          const da = distance(e.pos, ally.pos);
          if (da < 7) score += (7 - da) * 4;
        }
      }
      if (opts.anchor) {
        const da = distance(e.pos, opts.anchor);
        if (da < 9) score += (9 - da) * 1.8;
      }
    }
    cands.push({ e, score });
  }
  if (cands.length === 0) return null;
  cands.sort((a, b) => b.score - a.score);

  if (params.difficulty === 'easy' && cands.length > 1 && bot.rng.float() < 0.3) {
    const pool = cands.slice(0, Math.min(2, cands.length));
    return pool[Math.floor(bot.rng.float() * pool.length) % pool.length].e;
  }
  // Hard bots commit to the team's called focus target whenever it is in reach.
  if (params.difficulty === 'hard' && bot.plan.focusTargetId != null) {
    const f = cands.find((c) => c.e.id === bot.plan.focusTargetId);
    if (f) return f.e;
  }
  return cands[0].e;
}

/** Compute a short kite step away from the nearest threatening enemy. */
function kitePoint(bot: BotController, bf: Battlefield, threat: Hero): Vec2 {
  const hero = bot.hero;
  const away = normalize({ x: hero.pos.x - threat.pos.x, z: hero.pos.z - threat.pos.z });
  const home = normalize({ x: baseCenter(bot.team).x - threat.pos.x, z: baseCenter(bot.team).z - threat.pos.z });
  // Blend "away from threat" with "toward home" so we never kite deeper into the jungle.
  const dir = normalize({ x: away.x * 0.75 + home.x * 0.25, z: away.z * 0.75 + home.z * 0.25 });
  let p: Vec2 = { x: hero.pos.x + dir.x * 3.3, z: hero.pos.z + dir.z * 3.3 };
  const risk = enemyTowerRiskAt(bf, p, 1.2);
  if (risk) {
    p = { x: hero.pos.x + home.x * 3.3, z: hero.pos.z + home.z * 3.3 };
  }
  return p;
}

/**
 * Execute combat against enemy heroes for this think tick.
 * Returns 'fighting' when a target was engaged, 'disengage' when the local
 * fight is lost and the caller should fall back, 'none' when no target is safe.
 */
export function runCombat(bot: BotController, bf: Battlefield, opts: CombatOptions): CombatResult {
  const hero = bot.hero;
  const params = bot.params;
  const hpPct = heroHpPct(hero);
  const role = hero.role;
  const ranged = !isMelee(hero);
  const defensive = opts.defensive === true || opts.mode === 'defend';

  // Local numbers check: bail out of hopeless fights (hard bots hang in longer).
  if (!defensive) {
    const bal = localBalance(bf, hero, 12);
    const patience = opts.mode === 'gank' ? 1.5 : opts.mode === 'trade' ? 1.32 : 1.42;
    const factor = patience + (params.aggression - 0.9) * 0.6;
    if (bal.enemyCount >= 2 && bal.enemyPower > bal.allyPower * factor && hpPct < 0.66) {
      return 'disengage';
    }
  }

  const target = chooseCombatTarget(bot, bf, opts);
  if (!target) return 'none';

  bot.mem.mode = 'combat';
  bot.mem.tag = `${opts.mode}:${target.heroId}`;

  const castMode =
    opts.mode === 'trade' ? 'lane' : opts.mode === 'teamfight' || opts.mode === 'skirmish' ? 'fight' : opts.mode;
  const castSlot = tryCastSkills(bot, bf, {
    mode: castMode,
    targetHeroId: target.id,
    teamfight: opts.mode === 'teamfight' || opts.mode === 'skirmish' || opts.mode === 'defend',
    protectId: opts.protectId ?? null,
    allowPoke: false,
  });

  const d = distance(hero.pos, target.pos);
  const attackRange = hero.stats.attackRange;

  // 1) Ranged carries / mages / the support enchanter kite melee threats.
  const fragile = role === 'adc' || role === 'mid' || hero.heroId === 'caiwenji';
  if (ranged && fragile) {
    const meleeThreat = nearestEnemyHero(bf, hero.pos, true, 7);
    const threatened = !!meleeThreat && distance(meleeThreat.pos, hero.pos) < (isMelee(meleeThreat) ? 4.6 : 3.6);
    if (threatened && meleeThreat && !(opts.mode === 'trade' && hpPct > 0.75 && heroRawHpPct(meleeThreat) < 0.35)) {
      if (!bot.mem.kiteFlip) {
        bot.mem.kiteFlip = true;
        bot.moveTo(kitePoint(bot, bf, meleeThreat));
        return 'fighting';
      }
      bot.mem.kiteFlip = false;
      bot.attack(target.id);
      return 'fighting';
    }
    bot.mem.kiteFlip = false;
  }

  // 2) The enchanter support stays glued to her carry instead of chasing.
  if (hero.heroId === 'caiwenji') {
    const protect = opts.protectId != null ? bf.alliesAlive.find((a) => a.id === opts.protectId) : null;
    if (protect && d > attackRange) {
      const dProtect = distance(hero.pos, protect.pos);
      if (dProtect > 5.5) {
        const toward = normalize({ x: target.pos.x - protect.pos.x, z: target.pos.z - protect.pos.z });
        bot.moveTo({ x: protect.pos.x - toward.x * 2.2, z: protect.pos.z - toward.z * 2.2 });
        return 'fighting';
      }
    }
    if (d <= attackRange + 0.6) {
      bot.attack(target.id);
      return 'fighting';
    }
    return 'fighting';
  }

  // 3) Everyone else: chase and hit the chosen target.
  if (castSlot >= 0 && d > attackRange + 8) {
    // A whiffed long-range cast should not cause a blind charge.
    return 'fighting';
  }
  if (d > attackRange + (ranged ? 7.5 : 6.5)) {
    // Too far for the auto-chase to be worthwhile this tick: walk toward the
    // target directly; commandAttack takes over once we are closer.
    bot.moveTo({ x: target.pos.x, z: target.pos.z });
    return 'fighting';
  }
  bot.attack(target.id);
  return 'fighting';
}
