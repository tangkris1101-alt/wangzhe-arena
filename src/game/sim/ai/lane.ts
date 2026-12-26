/**
 * Lane snapshot + laner brain (top / mid / adc).
 *
 * Laners last-hit (discipline scales with difficulty), shove waves with
 * farming skills, trade/harass when favourable, never walk into tower fire
 * without minion cover, hit towers only while the wave is tanking and fall
 * back to their own tower when a fight turns bad.
 */
import type { Hero, Lane, Minion, Tower, Vec2 } from '../types';
import { clamp, distance } from '../math';
import type { Battlefield, LanePath } from './shared';
import {
  canDiveTarget,
  crystalUp,
  enemyTowerRiskAt,
  estimateBasicDamage,
  heroHpPct,
  heroMpPct,
  heroRawHpPct,
  isMelee,
  isTargetable,
  laneForRole,
  lanePathFor,
  localBalance,
  nearestEnemyHero,
  pathProgress,
  pointOnPath,
  progressDelta,
} from './shared';
import type { BotController } from './bot';
import { runCombat } from './combat';
import { tryCastSkills } from './skills';

// ---------------------------------------------------------------------------
// Lane snapshot
// ---------------------------------------------------------------------------

export interface LaneSnapshot {
  lane: Lane;
  lp: LanePath;
  ownMinions: Minion[];
  enemyMinions: Minion[];
  ownLeadT: number | null;
  enemyLeadT: number | null;
  ownLead: Minion | null;
  enemyLead: Minion | null;
  ownFrontTower: Tower | null;
  enemyFrontTower: Tower | null;
  ownTowerT: number;
  enemyTowerT: number;
  /** Number of our minions currently inside the enemy front tower's range. */
  enemyTanking: number;
  heroT: number;
  /** Furthest lane progress that is safe without minions tanking. */
  safeT: number;
  /** Where the bot should hover to farm / push. */
  actionT: number;
  actionPoint: Vec2;
  /** Our front tower is being attacked (minions or heroes nearby, or losing HP). */
  ownTowerUnderAttack: boolean;
  enemyCrystalExposed: boolean;
}

export function buildLaneSnapshot(bot: BotController, bf: Battlefield, lane: Lane): LaneSnapshot {
  const hero = bot.hero;
  const team = bot.team;
  const lp = lanePathFor(team, lane);

  const ownMinions: Minion[] = [];
  for (const m of bf.ownMinions) if (m.lane === lane) ownMinions.push(m);
  const enemyMinions: Minion[] = [];
  for (const m of bf.enemyMinions) if (m.lane === lane) enemyMinions.push(m);

  let ownLeadT: number | null = null;
  let ownLead: Minion | null = null;
  for (const m of ownMinions) {
    const t = pathProgress(m.pos, lp).t;
    if (ownLeadT === null || t > ownLeadT) {
      ownLeadT = t;
      ownLead = m;
    }
  }
  let enemyLeadT: number | null = null;
  let enemyLead: Minion | null = null;
  for (const m of enemyMinions) {
    const t = pathProgress(m.pos, lp).t;
    if (enemyLeadT === null || t < enemyLeadT) {
      enemyLeadT = t;
      enemyLead = m;
    }
  }

  const ownFrontTower = bf.ownTowers.filter((t) => t.lane === lane).sort((a, b) => a.tier - b.tier)[0] ?? null;
  const enemyFrontTower = bf.enemyTowers.filter((t) => t.lane === lane).sort((a, b) => a.tier - b.tier)[0] ?? null;
  const ownTowerT = ownFrontTower ? pathProgress(ownFrontTower.pos, lp).t : 0;
  const enemyTowerT = enemyFrontTower ? pathProgress(enemyFrontTower.pos, lp).t : 1;
  const heroT = pathProgress(hero.pos, lp).t;

  let enemyTanking = 0;
  if (enemyFrontTower) {
    for (const m of ownMinions) {
      if (distance(m.pos, enemyFrontTower.pos) <= enemyFrontTower.range + 0.4) enemyTanking++;
    }
  }

  const towerPad = enemyFrontTower ? (enemyFrontTower.range + 1.7) / lp.total : 0.01;
  const safeT = enemyFrontTower ? clamp(enemyTowerT - towerPad, 0.015, 0.985) : 0.98;
  const unitT = (u: number) => u / lp.total;
  const limitT = enemyFrontTower
    ? enemyTanking > 0
      ? clamp(enemyTowerT + unitT(enemyFrontTower.range * 0.45), 0.02, 0.985)
      : safeT
    : 0.985;

  let actionT: number;
  if (enemyLeadT !== null && ownLeadT !== null) {
    // Both waves are in lane. If they are about to clash / already clashing,
    // hover just behind the meeting point; if there is still a gap, stay with
    // our own wave instead of walking ahead of it alone.
    const gapWorld = Math.abs(ownLeadT - enemyLeadT) * lp.total;
    if (ownLeadT >= enemyLeadT || gapWorld <= 7) {
      actionT = Math.min(ownLeadT, enemyLeadT) - unitT(1.0);
      if (ownLeadT >= enemyLeadT) actionT = (ownLeadT + enemyLeadT) / 2 - unitT(1.0);
    } else {
      actionT = ownLeadT - unitT(2.4);
    }
  } else if (enemyLeadT !== null) {
    // Only the enemy wave is in lane: farm under the protection of our front
    // tower (or the crystal when no tower is left).
    if (ownFrontTower) {
      const inTowerRange = enemyLeadT >= ownTowerT - unitT(ownFrontTower.range + 1.5);
      const atTower = enemyLeadT <= ownTowerT + unitT(1.5);
      actionT = inTowerRange || atTower ? ownTowerT - unitT(3.4) : ownTowerT + unitT(2.6);
    } else {
      actionT = ownTowerT + unitT(2.2);
    }
  } else if (ownLeadT !== null) {
    // Only our wave: push with it, two units behind the lead minion.
    actionT = ownLeadT - unitT(2.3);
  } else {
    // No minions at all: wait near our front tower.
    actionT = ownTowerT + unitT(2.2);
  }
  actionT = clamp(actionT, 0.02, limitT);
  if (enemyLeadT === null && ownLeadT !== null && enemyTanking === 0) actionT = Math.min(actionT, safeT);

  let ownTowerUnderAttack = false;
  if (ownFrontTower) {
    const tRange = ownFrontTower.range + 2.2;
    for (const m of enemyMinions) if (distance(m.pos, ownFrontTower.pos) <= tRange) { ownTowerUnderAttack = true; break; }
    if (!ownTowerUnderAttack) {
      for (const e of bf.enemiesAlive) if (isTargetable(e) && distance(e.pos, ownFrontTower.pos) <= tRange + 1) { ownTowerUnderAttack = true; break; }
    }
  } else if (crystalUp(bf.ownCrystal)) {
    for (const e of bf.enemiesAlive) if (isTargetable(e) && distance(e.pos, bf.ownCrystal.pos) <= 16) { ownTowerUnderAttack = true; break; }
    if (!ownTowerUnderAttack) {
      for (const m of enemyMinions) if (distance(m.pos, bf.ownCrystal.pos) <= 11) { ownTowerUnderAttack = true; break; }
    }
  }

  return {
    lane,
    lp,
    ownMinions,
    enemyMinions,
    ownLeadT,
    enemyLeadT,
    ownLead,
    enemyLead,
    ownFrontTower,
    enemyFrontTower,
    ownTowerT,
    enemyTowerT,
    enemyTanking,
    heroT,
    safeT,
    actionT,
    actionPoint: pointOnPath(lp, actionT),
    ownTowerUnderAttack,
    enemyCrystalExposed: crystalUp(bf.enemyCrystal) && !bf.enemyCrystal.protected,
  };
}

// ---------------------------------------------------------------------------
// Minion farming
// ---------------------------------------------------------------------------

function minionFarmSafe(bot: BotController, bf: Battlefield, pos: Vec2, hpPct: number): boolean {
  const risk = enemyTowerRiskAt(bf, pos, 0.7);
  if (!risk) return true;
  if (risk.tankingMinions >= 1) return hpPct > 0.42;
  return false;
}

/**
 * Attempt to last-hit (or shove) lane minions. Returns true when an attack
 * command was issued (or deliberately held this tick).
 */
export function farmMinions(bot: BotController, bf: Battlefield, ls: LaneSnapshot, hpPct: number): boolean {
  const hero = bot.hero;
  const params = bot.params;
  const ranged = !isMelee(hero);
  const atk = hero.stats.attackRange;
  const leash = atk + (ranged ? 4.6 : 4.0);
  const lane = ls.lane;

  const candidates: Minion[] = [];
  for (const m of bf.enemyMinions) {
    if (m.lane !== lane || !m.alive || m.hp <= 0) continue;
    const d = distance(hero.pos, m.pos);
    if (d > leash) continue;
    if (!minionFarmSafe(bot, bf, m.pos, hpPct)) continue;
    candidates.push(m);
  }
  if (candidates.length === 0) return false;

  const dmgOf = (m: Minion): number => estimateBasicDamage(hero, m);
  const current = bot.mem.attackTargetId != null ? candidates.find((m) => m.id === bot.mem.attackTargetId) ?? null : null;

  // Continue a last-hit already in progress.
  if (current && current.hp <= dmgOf(current) * 1.42) {
    bot.attack(current.id);
    return true;
  }

  // Last-hit factor scales with difficulty (bad timing / greed on easy).
  const factor = params.lastHit >= 0.92 ? 1.04 : params.lastHit >= 0.75 ? 0.95 : 0.78;
  let lastHit: Minion | null = null;
  let bestScore = -Infinity;
  for (const m of candidates) {
    const dmg = dmgOf(m);
    if (m.hp > dmg * factor) continue;
    const d = distance(hero.pos, m.pos);
    // Prefer the minion that dies soonest; value siege minions a little higher.
    const score = -(m.hp / Math.max(1, dmg)) * 10 + (m.minionType === 'siege' ? 1.5 : 0) - d * 0.05;
    if (score > bestScore) {
      bestScore = score;
      lastHit = m;
    }
  }

  if (lastHit) {
    const d = distance(hero.pos, lastHit.pos);
    const travelTime = Math.max(0, d - atk) / Math.max(1, hero.stats.moveSpeed);
    // Discipline roll: easy bots often fail to convert (and sometimes hit the wrong minion).
    const disciplined = current?.id === lastHit.id || bot.rng.float() <= params.lastHit;
    if (!disciplined) {
      const wrong = candidates.slice().sort((a, b) => b.hp - a.hp)[0];
      if (ranged || distance(hero.pos, wrong.pos) <= atk + 0.4) bot.attack(wrong.id);
      return true;
    }
    if (ranged) {
      bot.attack(lastHit.id);
      return true;
    }
    // Melee: only walk up when we can actually reach in time (risk of losing it to our minions).
    const dmg = dmgOf(lastHit);
    const urgent = lastHit.hp <= dmg && travelTime <= 0.75 + params.lastHit * 0.35;
    if (d <= atk + 0.5 || urgent) {
      bot.attack(lastHit.id);
      return true;
    }
    // Otherwise keep chipping the lowest minion in reach and try again next think.
  }

  // Shove / chip: attack the weakest minion in melee range (ranged can start from afar).
  const inRange = candidates.filter((m) => distance(hero.pos, m.pos) <= atk + (ranged ? 0.5 : 0.9));
  if (inRange.length > 0) {
    if (params.difficulty === 'easy' && !lastHit && bot.rng.float() < 0.22) return false;
    inRange.sort((a, b) => a.hp - b.hp);
    bot.attack(inRange[0].id);
    return true;
  }
  // Melee with no target in reach: walk toward the weakest nearby minion if it is safe.
  if (!ranged) {
    const sorted = candidates.slice().sort((a, b) => a.hp - b.hp);
    const target = sorted[0];
    const d = distance(hero.pos, target.pos);
    if (d < atk + 3.4 && minionFarmSafe(bot, bf, target.pos, hpPct)) {
      bot.attack(target.id);
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Structure pressure (towers / crystal)
// ---------------------------------------------------------------------------

function structurePush(bot: BotController, bf: Battlefield, ls: LaneSnapshot, hpPct: number): boolean {
  const hero = bot.hero;
  if (hpPct < 0.44) return false;
  if (nearestEnemyHero(bf, hero.pos, true, 11.5) && !isMelee(hero)) return false;

  // Exposed enemy crystal: hit it with the wave.
  const crystal = bf.enemyCrystal;
  if (crystalUp(crystal) && !crystal.protected) {
    const dC = distance(hero.pos, crystal.pos);
    const minionsAtCrystal = bf.ownMinions.filter((m) => distance(m.pos, crystal.pos) <= 10).length;
    // Only approach when the lane is fully open (or the crystal is nearly dead).
    if ((!ls.enemyFrontTower || crystal.hp < crystal.maxHp * 0.4) && dC < 22) {
      if (minionsAtCrystal >= 1 && dC <= hero.stats.attackRange + 9) {
        bot.attack(crystal.id);
        return true;
      }
      if (minionsAtCrystal === 0 && dC <= 8 && hero.team === 'blue' && bf.ownMinions.some((m) => distance(m.pos, crystal.pos) <= 14)) {
        bot.attack(crystal.id);
        return true;
      }
    }
  }

  const tower = ls.enemyFrontTower;
  if (!tower || !tower.alive || tower.hp <= 0) return false;
  if (tower.protected) return false;
  if (ls.enemyTanking < 1) return false; // never tank the tower alone
  if (hpPct < 0.5 && hero.role === 'adc') return false;
  const d = distance(hero.pos, tower.pos);
  // Only commit when the tower is actually the current objective of this lane.
  if (d > tower.range + 6.5) return false;
  // Other enemy heroes lurking near the tower make a siege too risky (combat code handles fights).
  for (const e of bf.enemiesAlive) {
    if (!isTargetable(e)) continue;
    if (distance(e.pos, tower.pos) <= tower.range + 1.5 && distance(e.pos, hero.pos) > 11.5) return false;
  }
  bot.attack(tower.id);
  return true;
}

// ---------------------------------------------------------------------------
// Roaming (mid)
// ---------------------------------------------------------------------------

interface RoamPlan {
  lane: Lane;
  enemy: Hero;
  point: Vec2;
}

/** Look for an overextended enemy in a side lane that the mid laner can punish. */
export function findRoamOpportunity(bot: BotController, bf: Battlefield): RoamPlan | null {
  const hero = bot.hero;
  const params = bot.params;
  if (params.roam <= 0.5) return null;
  if (hero.role !== 'mid') return null;
  if (heroHpPct(hero) < 0.6 || heroMpPct(hero) < 0.34) return null;
  const now = bf.time;
  if (now < bot.mem.roamCooldownUntil) return null;

  let best: { plan: RoamPlan; score: number } | null = null;
  for (const lane of ['top', 'bottom'] as Lane[]) {
    const lp = lanePathFor(bf.enemyTeam, lane); // enemy base -> our base
    for (const e of bf.enemiesAlive) {
      if (!isTargetable(e)) continue;
      if (e.role === 'jungle') continue;
      const prog = pathProgress(e.pos, lp);
      if (prog.dist > 7.5) continue;
      if (prog.t < 0.56) continue; // still on their half of the lane
      const dHero = distance(hero.pos, e.pos);
      if (dHero > 48) continue;
      const risk = enemyTowerRiskAt(bf, e.pos, 0.8);
      if (risk && !canDiveTarget(bot, bf, e, risk)) continue;
      const ally = bf.alliesAlive.find(
        (a) => a.id !== hero.id && a.role !== 'support' && a.role !== 'jungle' && pathProgress(a.pos, lp).dist < 9,
      );
      const hpBonus = (1 - heroRawHpPct(e)) * 34;
      const score = (prog.t - 0.5) * 70 + hpBonus + (e.role === 'adc' ? 12 : 0) + (ally ? 14 : 0) - dHero * 0.35;
      const threshold = params.difficulty === 'hard' ? 34 : params.difficulty === 'normal' ? 40 : 70;
      if (score < threshold) continue;
      if (!best || score > best.score) {
        best = { plan: { lane, enemy: e, point: { x: e.pos.x, z: e.pos.z } }, score };
      }
    }
  }
  return best?.plan ?? null;
}

// ---------------------------------------------------------------------------
// Laner brain
// ---------------------------------------------------------------------------

/** Move back to the safe side of our own front tower. */
export function disengageToTower(bot: BotController, bf: Battlefield, ls: LaneSnapshot): void {
  if (ls.ownFrontTower) {
    const back = clamp(ls.ownTowerT - progressDelta(bot.team, ls.lane, ls.ownFrontTower.range * 0.35 + 2.2), 0.02, 0.95);
    bot.moveTo(pointOnPath(ls.lp, back));
  } else {
    // No tower left: fall back toward the crystal.
    bot.moveTo(pointOnPath(ls.lp, 0.025));
  }
  bot.mem.mode = 'lane';
  bot.mem.tag = 'fallback';
}

/** Should this laner commit to a fight against `e`? */
function evaluateTrade(bot: BotController, bf: Battlefield, ls: LaneSnapshot, e: Hero): boolean {
  const hero = bot.hero;
  const params = bot.params;
  const d = distance(hero.pos, e.pos);
  const eHp = heroRawHpPct(e);
  const myHp = heroHpPct(hero);
  const now = bf.time;
  const risk = enemyTowerRiskAt(bf, e.pos, 0.9);
  if (risk && !canDiveTarget(bot, bf, e, risk)) return false;

  const allySupport = bf.alliesAlive.filter((a) => a.id !== hero.id && distance(a.pos, e.pos) <= 9.5).length;
  const enemySupport = bf.enemiesAlive.filter((o) => o.id !== e.id && isTargetable(o) && distance(o.pos, e.pos) <= 9.5).length;
  const balance = localBalance(bf, hero, 12);
  const outnumbered = balance.enemyCount > balance.allyCount;
  const enemyUnderOurTower =
    (ls.ownFrontTower && distance(e.pos, ls.ownFrontTower.pos) <= ls.ownFrontTower.range + 1.5) ||
    ls.ownTowerUnderAttack;
  const plannedGank = bot.mem.gankUntil > now && bot.mem.gankTargetId === e.id;
  const enemyEngagedWithAlly = allySupport >= 1 && distance(e.pos, hero.pos) <= 12;

  if (enemyUnderOurTower && myHp > 0.45 && !outnumbered) return true;
  if (plannedGank) return myHp > 0.46 && allySupport + 1 >= enemySupport;
  if (outnumbered && myHp < 0.72) return false;

  if (params.difficulty === 'easy') {
    // Easy bots are passive: only finish clearly losing enemies or follow up an ally.
    if (eHp < 0.3 && myHp > 0.55) return true;
    if (enemyEngagedWithAlly && allySupport > enemySupport && eHp < 0.6 && myHp > 0.58) return true;
    return false;
  }

  if (params.difficulty === 'hard') {
    // Hard bots are more willing to trade when slightly ahead, but still avoid
    // brawling at full HP against a healthy opponent while the wave is up.
    if (eHp < 0.55 && myHp > eHp + 0.1) return true;
    if (allySupport >= 1 && allySupport >= enemySupport && myHp > 0.5 && (eHp < 0.8 || d <= 8)) return true;
    if (enemyEngagedWithAlly && allySupport >= enemySupport && myHp > 0.46) return true;
    if (d <= hero.stats.attackRange + 0.9 && eHp <= myHp - 0.02 && enemySupport === 0) return true;
    if (isMelee(hero) && d <= 5.8 && myHp > 0.62 && eHp < myHp - 0.06 && eHp < 0.68 && enemySupport === 0) return true;
    if (hero.role === 'top' && d <= 6.0 && myHp > 0.68 && eHp < myHp - 0.04 && enemySupport === 0) return true;
    return false;
  }

  // normal
  if (eHp < 0.42 && myHp > eHp + 0.12) return true;
  if (enemyEngagedWithAlly && allySupport >= enemySupport && myHp > 0.5) return true;
  if (allySupport >= 1 && enemySupport <= allySupport && myHp > 0.52 && (d <= 8.5 || eHp < 0.7)) return true;
  if (!isMelee(hero) && d <= hero.stats.attackRange + 0.9 && eHp <= myHp + 0.06 && enemySupport === 0) return true;
  if (isMelee(hero) && d <= 5.6 && myHp > 0.68 && eHp < myHp - 0.07 && enemySupport === 0) return true;
  return false;
}

export function runLaner(bot: BotController, bf: Battlefield): void {
  const hero = bot.hero;
  const params = bot.params;
  const role = hero.role;
  const lane = laneForRole(role);
  const ls = buildLaneSnapshot(bot, bf, lane);
  const hpPct = heroHpPct(hero);
  const now = bf.time;

  // --- 1. Fight / trade decision ------------------------------------------
  const nearEnemies = bf.enemiesAlive.filter((e) => isTargetable(e) && distance(e.pos, hero.pos) <= 13);
  if (nearEnemies.length > 0) {
    let engageTarget: Hero | null = null;
    if (nearEnemies.length >= 2) {
      // Skirmish / teamfight in lane: let runCombat decide whether to stay.
      const res = runCombat(bot, bf, {
        mode: 'teamfight',
        chaseRange: 11.5,
        anchor: ls.actionPoint,
      });
      if (res === 'fighting') return;
      if (res === 'disengage') {
        disengageToTower(bot, bf, ls);
        return;
      }
    } else {
      const e = nearEnemies[0];
      if (evaluateTrade(bot, bf, ls, e)) engageTarget = e;
    }

    if (engageTarget) {
      const unplannedSupport = bf.enemiesAlive.filter((o) => o.id !== engageTarget!.id && isTargetable(o) && distance(o.pos, engageTarget!.pos) <= 9.5).length;
      const mode = unplannedSupport > 0 || nearEnemies.length >= 2 ? 'teamfight' : 'trade';
      const res = runCombat(bot, bf, {
        mode,
        chaseRange: mode === 'trade' ? 8.2 : 11.5,
        anchor: ls.actionPoint,
      });
      if (res === 'fighting') return;
      if (res === 'disengage') {
        disengageToTower(bot, bf, ls);
        return;
      }
    }
  }

  // --- 2. Mid-lane roam window --------------------------------------------
  if (role === 'mid') {
    const occupied = bf.enemiesAlive.some((e) => isTargetable(e) && distance(e.pos, hero.pos) <= 14);
    if (!occupied) {
      const roam = findRoamOpportunity(bot, bf);
      if (roam) {
        bot.mem.roamCooldownUntil = now + (params.difficulty === 'hard' ? 11 : 15);
        bot.mem.gankTargetId = roam.enemy.id;
        bot.mem.gankUntil = now + 9;
        bot.moveTo(roam.point);
        bot.mem.mode = 'roam';
        bot.mem.tag = `gank-${roam.lane}`;
        return;
      }
    }
  }

  // --- 3. Skills (poke / heal / wave clear) --------------------------------
  const castSlot = tryCastSkills(bot, bf, {
    mode: 'lane',
    targetHeroId: null,
    allowPoke: true,
    farmMinions: true,
    protectId: null,
  });
  if (castSlot >= 0) {
    bot.mem.mode = 'lane';
    bot.mem.tag = `cast-${castSlot}`;
    return;
  }

  // --- 4. Last hit / shove minions ----------------------------------------
  if (farmMinions(bot, bf, ls, hpPct)) {
    bot.mem.mode = 'lane';
    bot.mem.tag = 'farm';
    return;
  }

  // --- 5. Pressure structures with the wave --------------------------------
  if (structurePush(bot, bf, ls, hpPct)) {
    bot.mem.mode = 'lane';
    bot.mem.tag = 'siege';
    return;
  }

  // --- 6. Hold / advance with the lane --------------------------------------
  const dAction = distance(hero.pos, ls.actionPoint);
  const risk = enemyTowerRiskAt(bf, hero.pos, 0.4);
  if (risk && risk.tankingMinions < 1) {
    // Pull out of tower range first.
    bot.moveTo(pointOnPath(ls.lp, ls.safeT));
  } else if (dAction > 2.1) {
    bot.moveTo(ls.actionPoint);
  }
  bot.mem.mode = 'lane';
  bot.mem.tag = 'hold';
}
