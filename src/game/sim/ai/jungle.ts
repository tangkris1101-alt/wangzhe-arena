/**
 * Jungler brain.
 *
 * Clear order per team: own blue/red buff → small camps → other buff → small
 * camp; when camps are down (or respawning) look for an overextended side
 * lane to gank, then fall back to covering mid. River bosses are called by
 * the team coordinator; the jungler is always the first member of a boss call.
 */
import type { Hero, Lane, Monster, Vec2 } from '../types';
import { clamp, distance, normalize } from '../math';
import type { Battlefield } from './shared';
import {
  JUNGLE_ROUTES,
  baseCenter,
  campInfo,
  campMonster,
  canDiveTarget,
  enemyTowerRiskAt,
  heroHpPct,
  heroMpPct,
  heroRawHpPct,
  isTargetable,
  lanePathFor,
  monsterUp,
  pathProgress,
  pointOnPath,
} from './shared';
import type { BotController } from './bot';
import { runCombat } from './combat';
import { tryCastSkills } from './skills';
import { runLaner } from './lane';

function campRemaining(m: Monster | null, now: number): number {
  if (!m) return 99;
  if (monsterUp(m)) return 0;
  const a = m.respawnTimer > 0 ? m.respawnTimer : 0;
  const b = m.nextSpawnTime > now ? m.nextSpawnTime - now : 0;
  // When both are zero the camp has simply never spawned; first spawn is 20s.
  if (a <= 0 && b <= 0) return Math.max(0, 20 - now);
  return Math.max(a, b);
}

interface GankPlan {
  target: Hero;
  lane: Lane;
  point: Vec2;
  score: number;
}

/** Pick the best overextended enemy hero to gank. */
export function findGankTarget(bot: BotController, bf: Battlefield): GankPlan | null {
  const hero = bot.hero;
  const params = bot.params;
  const now = bf.time;
  if (now < bot.mem.roamCooldownUntil) return null;
  if (heroHpPct(hero) < 0.55 || heroMpPct(hero) < 0.3) return null;
  const threshold = params.difficulty === 'hard' ? 32 : params.difficulty === 'normal' ? 40 : 68;

  let best: GankPlan | null = null;
  for (const e of bf.enemiesAlive) {
    if (!isTargetable(e)) continue;
    if (mapBaseDist(e, bf.enemyTeam) < 16) continue; // hiding at home
    // nearest lane from the enemy's perspective (their base at t=0)
    let bestLane: Lane = 'mid';
    let prog = { t: 0.5, dist: 99 };
    for (const lane of ['top', 'mid', 'bottom'] as Lane[]) {
      const p = pathProgress(e.pos, lanePathFor(bf.enemyTeam, lane));
      if (p.dist < prog.dist) {
        prog = p;
        bestLane = lane;
      }
    }
    if (prog.dist > 8.5) continue;
    if (prog.t < 0.53) continue; // still on their side of the river
    const dHero = distance(hero.pos, e.pos);
    if (dHero > 52) continue;
    const risk = enemyTowerRiskAt(bf, e.pos, 0.8);
    if (risk && !canDiveTarget(bot, bf, e, risk)) continue;
    const allyNear = bf.alliesAlive.some(
      (a) => a.id !== hero.id && a.role !== 'jungle' && a.role !== 'support' && distance(a.pos, e.pos) <= 11,
    );
    const allyProg = bf.alliesAlive.some((a) => {
      if (a.id === hero.id) return false;
      const p = pathProgress(a.pos, lanePathFor(bf.enemyTeam, bestLane));
      return p.dist < 9 && p.t > 0.3;
    });
    const hpBonus = (1 - heroRawHpPct(e)) * 34;
    const sideBonus = bestLane === 'mid' ? 0 : 8;
    const score =
      (prog.t - 0.5) * 68 + hpBonus + (e.role === 'adc' ? 12 : e.role === 'mid' ? 8 : 0) + (allyNear || allyProg ? 15 : 0) + sideBonus - dHero * 0.34;
    if (score < threshold) continue;
    if (!best || score > best.score) {
      const lanePoint = pointOnPath(lanePathFor(bf.enemyTeam, bestLane), clamp(prog.t - 0.02, 0.05, 0.95));
      best = { target: e, lane: bestLane, point: dHero > 12 ? lanePoint : { x: e.pos.x, z: e.pos.z }, score };
    }
  }
  return best;
}

function mapBaseDist(h: Hero, team: 'blue' | 'red'): number {
  return distance(h.pos, baseCenter(team));
}

/** Find a nearby friendly lane to help when the jungle is empty and no gank is on. */
export function runJungler(bot: BotController, bf: Battlefield): void {
  const hero = bot.hero;
  const mem = bot.mem;
  const now = bf.time;
  const route = JUNGLE_ROUTES[bot.team];

  // --- 1. Enemy heroes on top of us (invade / gank target in reach) --------
  const gankTarget =
    mem.gankUntil > now && mem.gankTargetId != null
      ? bf.enemiesAlive.find((e) => e.id === mem.gankTargetId && isTargetable(e)) ?? null
      : null;
  const closeEnemies = bf.enemiesAlive.filter(
    (e) => isTargetable(e) && distance(e.pos, hero.pos) <= (gankTarget ? 13 : 9.5),
  );
  if (closeEnemies.length > 0) {
    const fightingGank = !!gankTarget && closeEnemies.some((e) => e.id === gankTarget.id);
    const res = runCombat(bot, bf, {
      mode: fightingGank ? 'gank' : closeEnemies.length >= 2 ? 'teamfight' : 'skirmish',
      chaseRange: fightingGank ? 14 : 10.5,
    });
    if (res === 'fighting') return;
    if (res === 'disengage' && gankTarget) {
      mem.gankUntil = 0;
      mem.gankTargetId = null;
    }
  }

  // --- 2. Choose a camp on the route ---------------------------------------
  interface CampPick {
    campId: string;
    monster: Monster;
    pos: Vec2;
  }
  let targetCamp: CampPick | null = null;
  let nextCamp: { campId: string; pos: Vec2; remaining: number } | null = null;
  for (const campId of route) {
    const info = campInfo(campId);
    const m = campMonster(bf, campId);
    if (!info || !m) continue;
    if (monsterUp(m)) {
      // Skip a camp that an enemy is already taking unless we have backup nearby.
      const enemiesThere = bf.enemiesAlive.filter((e) => isTargetable(e) && distance(e.pos, m.pos) <= 9.5).length;
      if (enemiesThere > 0 && distance(hero.pos, m.pos) > 16) {
        const alliesThere = bf.alliesAlive.filter((a) => a.id !== hero.id && distance(a.pos, m.pos) <= 10).length;
        if (alliesThere === 0) continue;
      }
      targetCamp = { campId, monster: m, pos: { x: m.pos.x, z: m.pos.z } };
      break;
    }
    const remaining = campRemaining(m, now);
    if (!nextCamp || remaining < nextCamp.remaining) nextCamp = { campId, pos: { x: info.pos.x, z: info.pos.z }, remaining };
  }

  if (targetCamp) {
    const m = targetCamp.monster;
    const d = distance(hero.pos, m.pos);
    mem.mode = 'jungle';
    mem.tag = `camp-${targetCamp.campId}`;
    if (d > 12) {
      bot.moveTo(targetCamp.pos);
      return;
    }
    // Spend damage skills on the camp when nobody is around to contest.
    tryCastSkills(bot, bf, { mode: 'jungle', objectiveId: m.id, targetHeroId: null, allowPoke: false, farmMinions: false });
    bot.attack(m.id);
    return;
  }

  // --- 3. Camps are down: gank before they respawn --------------------------
  const gank = findGankTarget(bot, bf);
  if (gank) {
    mem.gankTargetId = gank.target.id;
    mem.gankUntil = now + 10;
    mem.roamCooldownUntil = now + (bot.params.difficulty === 'hard' ? 9 : 13);
    mem.mode = 'gank';
    mem.tag = `gank-${gank.lane}`;
    bot.moveTo(gank.point);
    return;
  }

  // --- 4. Wait for the next camp when it is about to spawn ------------------
  if (nextCamp && nextCamp.remaining <= 7.5) {
    const dir = normalize({ x: baseCenter(bot.team).x - nextCamp.pos.x, z: baseCenter(bot.team).z - nextCamp.pos.z });
    const staging = { x: nextCamp.pos.x + dir.x * 2.6, z: nextCamp.pos.z + dir.z * 2.6 };
    mem.mode = 'jungle';
    mem.tag = `wait-${nextCamp.campId}`;
    if (distance(hero.pos, staging) > 1.2) bot.moveTo(staging);
    else bot.holdPosition();
    return;
  }

  // --- 5. Otherwise cover the mid lane / help push ---------------------------
  // (runLaner handles last hits, trades, tower pressure and rotation-free macro.)
  runLaner(bot, bf);
  if (mem.tag === 'hold') mem.tag = 'cover-mid';
}
