/**
 * Macro executions driven by the team coordinator's calls:
 *  - runDefend: clear waves / fight around the threatened structure
 *  - runBoss:   converge on the called river boss and burn it down
 *  - runPush:   group up, clear the wave and siege the called tower / crystal
 */
import type { Tower, Vec2 } from '../types';
import { distance, normalize } from '../math';
import type { Battlefield } from './shared';
import { baseCenter, crystalUp, heroHpPct, isTargetable, monsterUp } from './shared';
import type { BotController } from './bot';
import { runCombat } from './combat';
import { tryCastSkills } from './skills';
import type { TeamPlan } from './team';

/** Defend our threatened structure. Returns true when the think was consumed. */
export function runDefend(bot: BotController, bf: Battlefield, plan: TeamPlan): boolean {
  const d = plan.defend;
  if (!d || !d.members.includes(bot.hero.id)) return false;
  const hero = bot.hero;
  const hpPct = heroHpPct(hero);
  const isCrystal = d.targetId != null && d.targetId === bf.ownCrystal.id;

  // Enemy heroes around the threatened structure: fight them (never disengage on defense).
  const threatEnemies = bf.enemiesAlive.filter(
    (e) => isTargetable(e) && (distance(e.pos, d.pos) <= 15 || distance(e.pos, hero.pos) <= 9),
  );
  if (threatEnemies.length > 0 && !(hpPct < 0.2 && !isCrystal)) {
    const res = runCombat(bot, bf, {
      mode: 'defend',
      chaseRange: 18,
      anchor: d.pos,
      defensive: true,
    });
    if (res === 'fighting') {
      bot.mem.mode = 'defend';
      bot.mem.tag = 'defend-fight';
      return true;
    }
    if (res === 'none' && hpPct > 0.32) {
      // Enemies are visible but temporarily untargetable (e.g. 李白 R / dash): hold near the structure.
      const stand = d.pos;
      if (distance(hero.pos, stand) > 4) bot.moveTo(d.standPos);
      else bot.holdPosition();
      bot.mem.mode = 'defend';
      bot.mem.tag = 'defend-wait';
      return true;
    }
  }

  // No targetable heroes: clear enemy minions hitting the structure.
  const nearMinions = bf.enemyMinions.filter((m) => distance(m.pos, d.pos) <= (isCrystal ? 13 : 12));
  if (nearMinions.length > 0) {
    nearMinions.sort((a, b) => distance(a.pos, d.pos) - distance(b.pos, d.pos));
    const target = nearMinions[0];
    const dTarget = distance(hero.pos, target.pos);
    if (dTarget <= 24) {
      // Use clear skills only if a wave is actually on us and the hero can afford mana.
      if (nearMinions.length >= 3 && dTarget <= 9) {
        tryCastSkills(bot, bf, { mode: 'defend', targetHeroId: null, allowPoke: false, farmMinions: true });
      }
      bot.attack(target.id);
      bot.mem.mode = 'defend';
      bot.mem.tag = 'defend-clear';
      return true;
    }
  }

  // Nothing in reach: rally at the stand point.
  if (distance(hero.pos, d.standPos) > 2.3) {
    // Siege minions in our own base can block the gate path; head for the structure instead.
    bot.moveTo(d.standPos);
    bot.mem.mode = 'defend';
    bot.mem.tag = 'defend-move';
    return true;
  }
  // At the rally point: if enemies are close, let fountain heal a bit; otherwise hold.
  bot.holdPosition();
  bot.mem.mode = 'defend';
  bot.mem.tag = 'defend-hold';
  return true;
}

/** Converge on the called boss, fight contests, burn the objective. */
export function runBoss(bot: BotController, bf: Battlefield, plan: TeamPlan): boolean {
  const b = plan.boss;
  if (!b || !b.members.includes(bot.hero.id)) return false;
  const monster = bf.monsters.find((m) => m.id === b.monsterId);
  if (!monster || !monsterUp(monster)) return false;
  const hero = bot.hero;
  const dMonster = distance(hero.pos, monster.pos);

  // Contest: enemy heroes near the pit or next to us.
  const enemiesNear = bf.enemiesAlive.filter(
    (e) => isTargetable(e) && (distance(e.pos, monster.pos) <= 12 || distance(e.pos, hero.pos) <= 11),
  );
  if (enemiesNear.length > 0) {
    const res = runCombat(bot, bf, { mode: 'teamfight', chaseRange: 13, anchor: b.pos });
    if (res === 'fighting') {
      bot.mem.mode = 'boss';
      bot.mem.tag = 'boss-contest';
      return true;
    }
    if (res === 'disengage' && monster.hp > monster.maxHp * 0.45) {
      // Do not throw the fight; step back toward our side of the pit and let the call update.
      const away = normalize({ x: baseCenter(bot.team).x - b.pos.x, z: baseCenter(bot.team).z - b.pos.z });
      bot.moveTo({ x: b.pos.x + away.x * 9, z: b.pos.z + away.z * 9 });
      bot.mem.mode = 'boss';
      bot.mem.tag = 'boss-disengage';
      return true;
    }
  }

  // Burn the boss: cast damage skills and auto-attack.
  if (dMonster <= 12) {
    tryCastSkills(bot, bf, {
      mode: 'boss',
      objectiveId: monster.id,
      targetHeroId: null,
      allowPoke: false,
      farmMinions: false,
    });
    bot.attack(monster.id);
    bot.mem.mode = 'boss';
    bot.mem.tag = `boss-${b.monsterType}`;
    return true;
  }

  // Approach the pit; stop just outside the monster's body.
  const dir = normalize({ x: hero.pos.x - monster.pos.x, z: hero.pos.z - monster.pos.z });
  const approach = { x: monster.pos.x + dir.x * 2.6, z: monster.pos.z + dir.z * 2.6 };
  bot.moveTo(approach);
  bot.mem.mode = 'boss';
  bot.mem.tag = 'boss-approach';
  return true;
}

/** Siege the called tower / crystal with the team. */
export function runPush(bot: BotController, bf: Battlefield, plan: TeamPlan): boolean {
  const p = plan.push;
  if (!p || !p.members.includes(bot.hero.id)) return false;
  const hero = bot.hero;

  // Resolve the target and make sure it is still a legal target.
  let targetPos: Vec2;
  let targetId: number;
  let isCrystal = false;
  if (p.kind === 'crystal') {
    if (!crystalUp(bf.enemyCrystal) || bf.enemyCrystal.protected) return false;
    targetPos = bf.enemyCrystal.pos;
    targetId = bf.enemyCrystal.id;
    isCrystal = true;
  } else {
    const tower: Tower | undefined = bf.enemyTowers.find((t) => t.id === p.targetId);
    if (!tower || !tower.alive || tower.hp <= 0 || tower.protected) return false;
    targetPos = tower.pos;
    targetId = tower.id;
  }

  // Fight enemies defending the objective.
  const enemiesNear = bf.enemiesAlive.filter(
    (e) => isTargetable(e) && (distance(e.pos, targetPos) <= 14 || distance(e.pos, hero.pos) <= 11),
  );
  if (enemiesNear.length > 0) {
    const res = runCombat(bot, bf, { mode: 'teamfight', chaseRange: 15, anchor: targetPos });
    if (res === 'fighting') {
      bot.mem.mode = 'push';
      bot.mem.tag = 'push-fight';
      return true;
    }
    if (res === 'disengage') {
      bot.moveTo(p.standPos);
      bot.mem.mode = 'push';
      bot.mem.tag = 'push-regroup';
      return true;
    }
  }

  const dTarget = distance(hero.pos, targetPos);

  // Clear enemy minions guarding the structure before hitting it.
  const guards = bf.enemyMinions.filter((m) => distance(m.pos, targetPos) <= 13.5 || distance(m.pos, hero.pos) <= 7.5);
  if (guards.length > 0 && dTarget > hero.stats.attackRange + 0.6) {
    guards.sort((a, b) => distance(a.pos, targetPos) - distance(b.pos, targetPos));
    const m = guards[0];
    if (distance(hero.pos, m.pos) <= 13) {
      bot.attack(m.id);
      bot.mem.mode = 'push';
      bot.mem.tag = 'push-clear';
      return true;
    }
  }

  if (isCrystal) {
    const ownNear = bf.ownMinions.filter((m) => distance(m.pos, targetPos) <= 14).length;
    const alliesNear = bf.alliesAlive.filter((a) => a.id !== hero.id && distance(a.pos, targetPos) <= 12).length;
    const cover = ownNear >= 1 || alliesNear >= 2 || dTarget <= hero.stats.attackRange + 3;
    if (cover && (dTarget <= hero.stats.attackRange + 10 || ownNear >= 1)) {
      tryCastSkills(bot, bf, { mode: 'push', targetHeroId: null, allowPoke: false, farmMinions: false });
      bot.attack(targetId);
      bot.mem.mode = 'push';
      bot.mem.tag = 'push-crystal';
      return true;
    }
    if (distance(hero.pos, p.standPos) > 2.2) bot.moveTo(p.standPos);
    else bot.holdPosition();
    bot.mem.mode = 'push';
    bot.mem.tag = 'push-wait';
    return true;
  }

  // Tower: only hit it while our minions are tanking.
  const tower = bf.enemyTowers.find((t) => t.id === targetId) as Tower;
  const tanking = bf.ownMinions.filter((m) => distance(m.pos, tower.pos) <= tower.range + 0.5).length;
  if (tanking >= 1 && dTarget <= tower.range + 10) {
    bot.attack(targetId);
    bot.mem.mode = 'push';
    bot.mem.tag = 'push-tower';
    return true;
  }

  // Wait outside tower range for the next wave (or let a tankier ally soak once minions arrive).
  if (distance(hero.pos, p.standPos) > 2.2) {
    bot.moveTo(p.standPos);
    bot.mem.mode = 'push';
    bot.mem.tag = 'push-move';
  } else {
    bot.holdPosition();
    bot.mem.mode = 'push';
    bot.mem.tag = 'push-wait';
  }
  return true;
}
