/**
 * Support brain.
 *
 *  - Enchanter (蔡文姬): stays behind the ADC, heals/shields the lowest ally,
 *    charms divers off the carry, never touches farm.
 *  - Tank (廉颇 / 亚瑟): stands between the ADC and the enemy, initiates when
 *    the enemy comes into range with follow-up nearby, peels for the carry.
 *  - When the ADC is dead or back at base, the support covers the bottom lane
 *    (or joins the team's objective calls, handled before this brain runs).
 */
import type { Hero, Vec2 } from '../types';
import { clamp, distance, normalize } from '../math';
import type { Battlefield } from './shared';
import { baseCenter, enemyTowerRiskAt, heroHpPct, isTargetable, lanePathFor, pathProgress, pointOnPath } from './shared';
import type { BotController } from './bot';
import { runCombat } from './combat';
import { tryCastSkills } from './skills';
import { buildLaneSnapshot, runLaner } from './lane';

function findCarry(bot: BotController, bf: Battlefield): Hero | null {
  const hero = bot.hero;
  const adc = bf.alliesAlive.find((a) => a.id !== hero.id && a.role === 'adc');
  if (adc) return adc;
  // ADC dead: follow the healthiest remaining core (mid > jungle > top).
  const order: Record<string, number> = { mid: 0, jungle: 1, top: 2, support: 9, adc: 0 };
  const candidates = bf.alliesAlive
    .filter((a) => a.id !== hero.id)
    .sort((a, b) => (order[a.role] ?? 5) - (order[b.role] ?? 5) || heroHpPct(b) - heroHpPct(a));
  return candidates[0] ?? null;
}

export function runSupport(bot: BotController, bf: Battlefield): void {
  const hero = bot.hero;
  const mem = bot.mem;
  const isEnchanter = hero.heroId === 'caiwenji';
  const ownBase = baseCenter(bot.team);

  const adc = bf.alliesAlive.find((a) => a.id !== hero.id && a.role === 'adc') ?? null;
  // Treat the ADC as "away" while healing at base, or when it lingers in the
  // fountain for a long time (e.g. an AFK / idle player carry): the support
  // should cover bottom lane instead of hugging the fountain forever.
  let adcAtBase = false;
  if (adc && distance(adc.pos, ownBase) <= 13) {
    if (bot.mem.adcInBaseSince <= 0) bot.mem.adcInBaseSince = Math.max(0.001, bf.time);
    adcAtBase = heroHpPct(adc) < 0.9 || bf.time - bot.mem.adcInBaseSince > 7;
  } else {
    bot.mem.adcInBaseSince = 0;
  }
  const carry = adc && !adcAtBase ? adc : findCarry(bot, bf);
  const guardingCarry = !!carry && carry.id !== hero.id;

  // --- 1. Threats around the carry / self ----------------------------------
  const enemiesNearCarry = carry
    ? bf.enemiesAlive.filter((e) => isTargetable(e) && distance(e.pos, carry.pos) <= 10.5)
    : [];
  const enemiesNearSelf = bf.enemiesAlive.filter((e) => isTargetable(e) && distance(e.pos, hero.pos) <= 10.5);
  const threatened = enemiesNearCarry.length > 0 || enemiesNearSelf.length > 0;

  if (threatened) {
    // First, spend healing / peel / engage skills according to hints.
    const threatEnemy = enemiesNearCarry[0] ?? enemiesNearSelf[0] ?? null;
    const castSlot = tryCastSkills(bot, bf, {
      mode: 'peel',
      targetHeroId: threatEnemy ? threatEnemy.id : null,
      protectId: carry?.id ?? null,
      teamfight: enemiesNearCarry.length >= 2 || enemiesNearSelf.length >= 2,
      allowPoke: false,
    });
    if (castSlot >= 0) {
      mem.lastCastSlot = castSlot;
      // Casting a heal or peel usually means we should keep following up next tick.
    }

    if (!isEnchanter) {
      // Tank: engage/peel when the enemy is in our reach and the carry can follow.
      const reachable = enemiesNearCarry.length > 0 || enemiesNearSelf.length > 0;
      if (reachable) {
        const mode = enemiesNearCarry.length >= 1 && carry ? 'peel' : 'skirmish';
        const res = runCombat(bot, bf, {
          mode,
          chaseRange: 10.5,
          protectId: carry?.id ?? null,
          anchor: carry ? carry.pos : null,
        });
        if (res === 'fighting') return;
        if (res === 'disengage') {
          // Fall back to the carry and body-block.
          if (carry) moveBehindCarry(bot, bf, carry);
          return;
        }
      }
    } else {
      // Enchanter: only fight from behind the carry; otherwise keep position.
      const res = runCombat(bot, bf, {
        mode: 'peel',
        chaseRange: 9,
        protectId: carry?.id ?? null,
        anchor: carry ? carry.pos : null,
      });
      if (res === 'fighting') return;
      if (res === 'disengage' && carry) {
        moveBehindCarry(bot, bf, carry);
        return;
      }
    }
  }

  // --- 2. No ADC in lane: cover bottom / follow the team ---------------------
  if (!guardingCarry || !adc || adcAtBase) {
    // If a gank / skirmish is happening next to us, the generic laner logic joins it.
    runLaner(bot, bf);
    return;
  }

  // --- 3. Follow the carry at a role-appropriate offset ----------------------
  const ls = buildLaneSnapshot(bot, bf, 'bottom');
  const lp = lanePathFor(bot.team, 'bottom');
  const carryT = pathProgress(carry.pos, lp).t;
  const forwardPoint = pointOnPath(lp, clamp(carryT + 0.035, 0, 1));
  let forward = normalize({ x: forwardPoint.x - carry.pos.x, z: forwardPoint.z - carry.pos.z });
  if (Math.hypot(forward.x, forward.z) < 0.01) forward = normalize({ x: -carry.pos.x, z: -carry.pos.z });

  let followPoint: Vec2;
  if (isEnchanter) {
    followPoint = { x: carry.pos.x - forward.x * 2.9, z: carry.pos.z - forward.z * 2.9 };
    // If the ADC dove deep into tower range, do not follow blindly without minions.
    const risk = enemyTowerRiskAt(bf, followPoint, 1.0);
    if (risk && risk.tankingMinions < 1) {
      followPoint = pointOnPath(lp, ls.safeT);
    }
  } else {
    followPoint = { x: carry.pos.x + forward.x * 2.1, z: carry.pos.z + forward.z * 2.1 };
    const risk = enemyTowerRiskAt(bf, followPoint, 0.8);
    if (risk && risk.tankingMinions < 1) {
      followPoint = { x: carry.pos.x - forward.x * 1.2, z: carry.pos.z - forward.z * 1.2 };
    }
  }
  // Never idle inside our own basic-attack range of the enemy wave: the sim's
  // idle auto-acquire would make the support steal last hits from the carry.
  // Slide the follow point back toward our own base until it is clear.
  followPoint = keepOutOfMinionRange(bf, hero, followPoint, ownBase);

  // While walking to the follow point, heal / shield / buff as needed.
  const castSlot = tryCastSkills(bot, bf, {
    mode: 'lane',
    targetHeroId: null,
    protectId: carry.id,
    allowPoke: false,
    farmMinions: false,
  });
  if (castSlot >= 0) {
    mem.mode = 'roam';
    mem.tag = 'support-cast';
    return;
  }

  const dFollow = distance(hero.pos, followPoint);
  if (dFollow > 1.5) {
    bot.moveTo(followPoint);
    mem.mode = 'roam';
    mem.tag = 'support-follow';
  } else {
    bot.holdPosition();
    mem.mode = 'roam';
    mem.tag = 'support-hold';
  }
}

/** Step directly behind the carry (toward our own base), used after a lost fight. */
function moveBehindCarry(bot: BotController, bf: Battlefield, carry: Hero): void {
  const ownBase = baseCenter(bot.team);
  const back = normalize({ x: ownBase.x - carry.pos.x, z: ownBase.z - carry.pos.z });
  const p = { x: carry.pos.x + back.x * 2.6, z: carry.pos.z + back.z * 2.6 };
  bot.moveTo(p);
  bot.mem.mode = 'roam';
  bot.mem.tag = 'support-fallback';
}

/**
 * The sim auto-attacks the nearest enemy whenever a hero is idle with a target
 * in basic-attack range. Supports must never stand in range of the enemy wave
 * while "just following", or they would steal the carry's last hits. Slide the
 * follow point back toward our own base until no enemy minion is in range.
 */
function keepOutOfMinionRange(bf: Battlefield, hero: Hero, point: Vec2, ownBase: Vec2): Vec2 {
  const safeDist = hero.stats.attackRange + hero.radius + 1.6;
  const clear = (p: Vec2): boolean => {
    for (const m of bf.enemyMinions) {
      if (distance(m.pos, p) <= safeDist + 0.4) return false;
    }
    return true;
  };
  if (clear(point)) return point;
  const back = normalize({ x: ownBase.x - point.x, z: ownBase.z - point.z });
  for (let step = 1; step <= 7; step++) {
    const p = { x: point.x + back.x * step * 1.4, z: point.z + back.z * step * 1.4 };
    if (clear(p)) return p;
  }
  // Fallback: pull all the way back toward our own tower.
  return { x: point.x + back.x * 10, z: point.z + back.z * 10 };
}
