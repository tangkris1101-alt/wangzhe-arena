/**
 * Skill casting brain.
 *
 * Every decision is driven by the `SkillDef.ai` hints from `data/heroes.ts`:
 *   engage / burst / finish / poke / peel / heal / shield / buff / farm / mobility
 * combined with minEnemies / enemyHpBelow / allyHpBelow / maxRange and the
 * skill's targeting type. Difficulty affects aim error, target leading and how
 * eagerly the bot commits to a cast.
 */
import type { Hero, SkillDef, Unit, Vec2 } from '../types';
import { HEROES } from '../../data/heroes';
import { clamp, distance, normalize } from '../math';
import type { Battlefield } from './shared';
import {
  baseCenter,
  canDiveTarget,
  clampPointToRange,
  dirTo,
  effectRadius,
  enemyTowerRiskAt,
  hasStatus,
  heroHpPct,
  heroRawHpPct,
  isMelee,
  isSquishyRole,
  isTargetable,
  monsterUp,
  roleCarryScore,
} from './shared';
import type { BotController } from './bot';

export type CastMode = 'fight' | 'gank' | 'lane' | 'peel' | 'defend' | 'boss' | 'jungle' | 'push' | 'retreat';

export interface SkillCastContext {
  mode: CastMode;
  /** Enemy hero the bot is currently trading with / focusing, if any. */
  targetHeroId?: number | null;
  /** Monster / objective the bot is attacking (jungle, boss). */
  objectiveId?: number | null;
  /** Allow poking enemy heroes with poke skills (lane / harass). */
  allowPoke?: boolean;
  /** Allow spending clear skills on minion waves. */
  farmMinions?: boolean;
  /** True during teamfights / objective dances. */
  teamfight?: boolean;
  /** Bot is retreating: only defensive skills. */
  retreating?: boolean;
  /** Ally the support is protecting (ADC). */
  protectId?: number | null;
}

/** Cast order per hero. One successful cast per think keeps combos readable. */
const SKILL_ORDERS: Record<string, number[]> = {
  arthur: [0, 1, 2, 3],
  houyi: [0, 2, 1, 3],
  daji: [1, 0, 2, 3],
  hanxin: [0, 1, 2, 3],
  caiwenji: [0, 3, 1, 2],
  lianpo: [0, 1, 2, 3],
  libai: [3, 2, 0, 1],
  diaochan: [2, 0, 1, 3],
  wukong: [0, 1, 2, 3],
  luban: [0, 1, 2, 3],
};

function isCombatMode(mode: CastMode): boolean {
  return mode === 'fight' || mode === 'gank' || mode === 'defend' || mode === 'peel' || mode === 'boss' || mode === 'push';
}

// ---------------------------------------------------------------------------
// Prediction / aim
// ---------------------------------------------------------------------------

function trackVelocity(bot: BotController, bf: Battlefield, unit: Hero): Vec2 {
  const track = bot.mem.tracks.get(unit.id);
  if (!track || bf.time - track.t > 0.95 || unit.recall.active || unit.channel) return { x: 0, z: 0 };
  const cap = unit.stats.moveSpeed * 1.55 + 2.5;
  let vx = track.vx;
  let vz = track.vz;
  const sp = Math.hypot(vx, vz);
  if (sp > cap) {
    vx *= cap / sp;
    vz *= cap / sp;
  }
  return { x: vx, z: vz };
}

/** Predicted position of a hero after `lookAhead` seconds, with speed capped. */
function predictedPos(bot: BotController, bf: Battlefield, unit: Hero, lookAhead: number): Vec2 {
  const v = trackVelocity(bot, bf, unit);
  return { x: unit.pos.x + v.x * lookAhead, z: unit.pos.z + v.z * lookAhead };
}

function leadFactor(bot: BotController): number {
  return clamp((bot.params.accuracy - 0.35) / 0.55, 0, 1.05);
}

/** Random aim offset; radius shrinks with accuracy. */
function aimError(bot: BotController, radius: number, point: Vec2, scale = 1): Vec2 {
  const spread = (1 - bot.params.accuracy) * radius * 1.2 * scale;
  if (spread <= 0.01) return { x: point.x, z: point.z };
  const a = bot.rng.float() * Math.PI * 2;
  const r = Math.sqrt(bot.rng.float()) * spread;
  return { x: point.x + Math.cos(a) * r + 0, z: point.z + Math.sin(a) * r };
}

interface AimSolution {
  aim: Vec2;
  targetId: number | null;
}

function rotateAim(origin: Vec2, point: Vec2, maxDist: number, angleError: number): Vec2 {
  let d = distance(origin, point);
  if (d < 1e-3) d = 1;
  const dir = dirTo(origin, point);
  const ang = Math.atan2(dir.z, dir.x) + angleError;
  const len = Math.min(d, maxDist);
  return { x: origin.x + Math.cos(ang) * len, z: origin.z + Math.sin(ang) * len };
}

/** Aim a direction skill at a hero, leading movement and applying accuracy spread. */
function aimDirectionAtHero(bot: BotController, bf: Battlefield, skill: SkillDef, target: Hero): Vec2 {
  const hero = bot.hero;
  const d = distance(hero.pos, target.pos);
  const isDash = !!skill.dash;
  const speed = skill.vfx.projectileSpeed ?? 0;
  const leadTime = isDash ? 0.06 : speed > 0 ? d / speed : skill.castTime + 0.12;
  const pd = isDash
    ? { x: target.pos.x + trackVelocity(bot, bf, target).x * leadTime, z: target.pos.z + trackVelocity(bot, bf, target).z * leadTime }
    : predictedPos(bot, bf, target, leadTime * leadFactor(bot));
  const rear = { x: hero.pos.x, z: hero.pos.z };
  const angularSpread = (1 - bot.params.accuracy) * (isDash ? 0.45 : 0.8);
  const angErr = (bot.rng.float() * 2 - 1) * angularSpread;
  return rotateAim(rear, pd, skill.range, angErr);
}

/** Aim a point (ground-targeted) skill at a hero, leading movement + error. */
function aimPointAtHero(bot: BotController, bf: Battlefield, skill: SkillDef, target: Hero): Vec2 {
  const hero = bot.hero;
  const radius = effectRadius(skill);
  let leadTime: number;
  switch (skill.vfx.shape) {
    case 'sun':
      leadTime = 1.0; // 后羿 W falls after 1s
      break;
    case 'airstrike':
      leadTime = 0.45;
      break;
    case 'meteor':
      leadTime = 0.3;
      break;
    default:
      leadTime = skill.castTime + 0.2;
  }
  let p = predictedPos(bot, bf, target, leadTime * leadFactor(bot));
  p = clampPointToRange(hero.pos, p, Math.max(0.5, skill.range - 0.2));
  p = aimError(bot, radius, p, 1.2);
  p = clampPointToRange(hero.pos, p, Math.max(0.5, skill.range - 0.1));
  return p;
}

// ---------------------------------------------------------------------------
// Readiness
// ---------------------------------------------------------------------------

function skillCost(hero: Hero, skill: SkillDef, level: number): number {
  if (!skill.manaCost || skill.manaCost.length === 0) return 0;
  return skill.manaCost[Math.min(level, skill.manaCost.length) - 1] ?? 0;
}

function skillReady(bot: BotController, bf: Battlefield, slot: number, skill: SkillDef): boolean {
  const hero = bot.hero;
  const level = hero.skillLevels[slot] ?? 0;
  if (level <= 0) return false;
  // Cooldowns are stored as remaining seconds.
  if ((hero.skillCooldowns[slot] ?? 0) > 0.02) return false;
  if (bot.mem.castFailUntil[slot] > bf.time) return false;
  if (skill.requiresStacks && hero.passiveStacks < skill.requiresStacks) return false;
  if (hero.mp + 0.001 < skillCost(hero, skill, level)) return false;
  if (hero.channel || hero.recall.active || hero.dash) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Context helpers
// ---------------------------------------------------------------------------

interface CastCtx {
  bot: BotController;
  bf: Battlefield;
  skill: SkillDef;
  slot: number;
  ctx: SkillCastContext;
  hero: Hero;
  R: number;
  minE: number;
  hpPct: number;
  acc: number;
  enemies: Hero[];
  combat: boolean;
}

function dashEndSafe(c: CastCtx, end: Vec2, target: Hero): boolean {
  const risk = enemyTowerRiskAt(c.bf, end, 0.9);
  if (!risk) return true;
  if (!canDiveTarget(c.bot, c.bf, target, risk)) return false;
  // Do not dash deep into a collapsing fight.
  const alliesNear = c.bf.alliesAlive.filter((a) => a.id !== c.hero.id && distance(a.pos, end) <= 10).length;
  const enemiesNear = c.bf.enemiesAlive.filter((e) => isTargetable(e) && distance(e.pos, end) <= 10).length;
  return alliesNear + 1 >= enemiesNear;
}

function commitToEngage(c: CastCtx, center: Vec2, count: number, alliesNear: number, hurt: boolean): boolean {
  const { ctx, bot, skill } = c;
  const hp = c.hpPct;
  if (hp < 0.34 && ctx.mode !== 'defend' && ctx.mode !== 'gank') return false;
  if (ctx.mode === 'gank' || ctx.mode === 'defend') return true;
  if (ctx.mode === 'fight' || ctx.mode === 'peel' || ctx.mode === 'boss') {
    if (alliesNear >= 1) return true;
    if (hurt) return true;
    if (bot.params.aggression >= 1.05 && hp > 0.5) return true;
    return count >= (skill.ai.minEnemies ?? 2);
  }
  // lane / push: only commit with a follow-up or a clearly losing target
  if (ctx.mode === 'lane' && ctx.targetHeroId != null && hp > 0.48) {
    return alliesNear >= 1 || hurt || bot.params.aggression >= 1.05 || ctx.teamfight === true;
  }
  if (bot.params.aggression < 0.8) return false;
  if (alliesNear >= 1 && hp > 0.48) return true;
  if (hurt && hp > 0.55) return true;
  return bot.params.aggression >= 1.05 && count >= 2 && hp > 0.6;
}

// ---------------------------------------------------------------------------
// Role handlers
// ---------------------------------------------------------------------------

function decideHeal(c: CastCtx): AimSolution | null {
  const { bot, bf, skill, hero, R } = c;
  const threshold = skill.ai.allyHpBelow ?? 0.7;
  const alliesIn = bf.alliesAlive.filter((a) => distance(a.pos, hero.pos) <= R + 0.25);
  const low = alliesIn.filter((a) => heroHpPct(a) < threshold);
  const veryLow = alliesIn.filter((a) => heroHpPct(a) < 0.42);
  const enemyNear = bf.enemiesAlive.some((e) => isTargetable(e) && distance(e.pos, hero.pos) < Math.max(R, skill.range) + 2.5);

  if (skill.targeting === 'self') {
    if ((skill.ai.minEnemies ?? 0) >= 1) {
      // Group heal / shield ult: require enemies nearby unless someone is in real danger.
      if (veryLow.length >= 1 && (enemyNear || veryLow.some((a) => heroHpPct(a) < 0.32))) {
        return { aim: { ...hero.pos }, targetId: null };
      }
      if (low.length >= 2 && enemyNear) return { aim: { ...hero.pos }, targetId: null };
      if (low.length >= 1 && enemyNear && heroHpPct(hero) < threshold) return { aim: { ...hero.pos }, targetId: null };
      return null;
    }
    if (low.length >= 1) return { aim: { ...hero.pos }, targetId: null };
    return null;
  }

  if (skill.targeting === 'point') {
    // E: area heal + damage. Prefer a spot that covers low allies and enemies.
    const enemyCandidates = bf.enemiesAlive.filter((e) => isTargetable(e) && distance(e.pos, hero.pos) <= skill.range - 0.15);
    const centers: { p: Vec2; kind: 'enemy' | 'ally' }[] = [];
    for (const e of enemyCandidates) centers.push({ p: predictedPos(bot, bf, e, 0.35), kind: 'enemy' });
    for (const a of low) if (distance(a.pos, hero.pos) <= skill.range) centers.push({ p: a.pos, kind: 'ally' });
    let best: { p: Vec2; score: number; enemiesHit: number; lowAllies: number } | null = null;
    for (const center of centers) {
      let lowAllies = 0;
      let hpGain = 0;
      let enemiesHit = 0;
      for (const a of alliesIn) {
        if (distance(a.pos, center.p) <= R + 0.25 && heroHpPct(a) < threshold) {
          lowAllies++;
          hpGain += 1 - heroHpPct(a);
        }
      }
      for (const e of enemyCandidates) {
        if (distance(e.pos, center.p) <= R + 0.2) enemiesHit++;
      }
      // Emergency: a very low ally can justify E even without an enemy in range.
      const emergency = lowAllies > 0 && low.some((a) => heroHpPct(a) < 0.36 && distance(a.pos, hero.pos) <= skill.range);
      if (lowAllies < 1) continue;
      if (enemiesHit < 1 && !emergency) continue;
      const score = lowAllies * 12 + hpGain * 10 + enemiesHit * 5 + (enemiesHit > 0 ? 6 : 0);
      if (!best || score > best.score) best = { p: center.p, score, enemiesHit, lowAllies };
    }
    if (!best) return null;
    let p = clampPointToRange(hero.pos, best.p, Math.max(0.5, skill.range - 0.15));
    p = aimError(bot, R * 0.55, p, 0.85);
    p = clampPointToRange(hero.pos, p, Math.max(0.5, skill.range - 0.1));
    return { aim: p, targetId: null };
  }

  return null;
}

function decideShield(c: CastCtx): AimSolution | null {
  const { bf, ctx, hero, hpPct } = c;
  const danger = bf.enemiesAlive.filter((e) => isTargetable(e) && distance(e.pos, hero.pos) <= 9);
  if (danger.length === 0) return null;
  const closeThreat = danger.some((e) => distance(e.pos, hero.pos) <= 6.8);
  if (ctx.mode === 'retreat') return closeThreat ? { aim: { ...hero.pos }, targetId: null } : null;
  if (hpPct < 0.84 || closeThreat || ctx.mode === 'gank' || ctx.teamfight === true || ctx.mode === 'fight' || ctx.mode === 'defend') {
    return { aim: { ...hero.pos }, targetId: null };
  }
  return null;
}

function decideBuff(c: CastCtx): AimSolution | null {
  const { bf, ctx, hero, hpPct } = c;
  const enemyNear = bf.enemiesAlive.some((e) => isTargetable(e) && distance(e.pos, hero.pos) <= 9.5);
  if (hero.heroId === 'libai') {
    // E: heal + 2 sword stacks + attack speed.
    if (hero.passiveStacks >= 4) return null;
    const obj = ctx.objectiveId != null ? bf.monsters.find((m) => m.id === ctx.objectiveId) : null;
    const objNear = !!obj && monsterUp(obj) && distance(obj.pos, hero.pos) <= 6.5;
    if (hero.passiveStacks <= 2 && (enemyNear || ctx.mode === 'boss' || ctx.mode === 'gank')) {
      return { aim: { ...hero.pos }, targetId: null };
    }
    if (hpPct < 0.72 && enemyNear) return { aim: { ...hero.pos }, targetId: null };
    if (objNear && hero.passiveStacks <= 1) return { aim: { ...hero.pos }, targetId: null };
    return null;
  }
  // 后羿 Q: attack steroid — cast when an enemy is actually in reach.
  if (!enemyNear) return null;
  if (ctx.mode === 'retreat') return null;
  const inReach = bf.enemiesAlive.some((e) => isTargetable(e) && distance(e.pos, hero.pos) <= hero.stats.attackRange + 2.2);
  if (inReach && (isCombatMode(ctx.mode) || ctx.allowPoke)) return { aim: { ...hero.pos }, targetId: null };
  return null;
}

function decideFarm(c: CastCtx): AimSolution | null {
  const { bf, ctx, hero, R } = c;
  const heroesInR = bf.enemiesAlive.filter((e) => isTargetable(e) && distance(e.pos, hero.pos) <= R + 0.35);
  if (heroesInR.length >= 1) {
    if (ctx.mode !== 'lane') return { aim: { ...hero.pos }, targetId: null };
    if (ctx.targetHeroId != null) return { aim: { ...hero.pos }, targetId: null };
    if (heroRawHpPct(heroesInR[0]) < 0.62 && heroHpPct(hero) > 0.5) return { aim: { ...hero.pos }, targetId: null };
    return null;
  }
  if (ctx.farmMinions) {
    const minions = bf.enemyMinions.filter((m) => distance(m.pos, hero.pos) <= R + 0.2);
    if (minions.length >= 2 || (minions.length === 1 && minions[0].minionType === 'siege')) {
      return { aim: { ...hero.pos }, targetId: null };
    }
  }
  if (ctx.objectiveId != null) {
    const obj = bf.monsters.find((m) => m.id === ctx.objectiveId);
    if (obj && monsterUp(obj) && distance(obj.pos, hero.pos) <= R + 0.2) return { aim: { ...hero.pos }, targetId: null };
  }
  return null;
}

function decideEngage(c: CastCtx): AimSolution | null {
  const { bot, bf, skill, ctx, hero, R, minE, hpPct } = c;
  if (ctx.mode === 'retreat') return null;
  // Engages are only cast when the laner/team has actually committed to a target;
  // merely poking or holding a lane must not trigger a dash-in.
  if (ctx.mode === 'lane' && ctx.targetHeroId == null) return null;
  if (hpPct < 0.3 && ctx.mode !== 'defend' && ctx.mode !== 'gank') return null;
  const enemyHpBelow = skill.ai.enemyHpBelow ?? 1;

  if (skill.targeting === 'self') {
    const inR = bf.enemiesAlive.filter((e) => isTargetable(e) && distance(e.pos, hero.pos) <= R + 0.35);
    if (inR.length < minE) return null;
    const alliesNear = bf.alliesAlive.filter((a) => a.id !== hero.id && distance(a.pos, hero.pos) <= 10).length;
    const hurt = inR.some((e) => heroRawHpPct(e) < enemyHpBelow + 0.1);
    if (!commitToEngage(c, hero.pos, inR.length, alliesNear, hurt)) return null;
    return { aim: { ...hero.pos }, targetId: null };
  }

  if (skill.targeting === 'direction') {
    const dashDist = skill.dash?.distance ?? Math.min(skill.range, 6);
    const candidates = bf.enemiesAlive.filter(
      (e) =>
        isTargetable(e) &&
        distance(e.pos, hero.pos) <= skill.range - 0.15 &&
        heroRawHpPct(e) <= enemyHpBelow + 0.14,
    );
    if (candidates.length === 0) return null;
    let best: { e: Hero; score: number; count: number; end: Vec2 } | null = null;
    for (const e of candidates) {
      const dir = dirTo(hero.pos, e.pos);
      const end = { x: hero.pos.x + dir.x * dashDist * 0.94, z: hero.pos.z + dir.z * dashDist * 0.94 };
      if (!dashEndSafe(c, end, e)) continue;
      const count = bf.enemiesAlive.filter((o) => isTargetable(o) && distance(o.pos, end) <= R + 1.8).length;
      if (count < minE) continue;
      const score =
        count * 14 +
        (1 - heroRawHpPct(e)) * 18 +
        (isSquishyRole(e.role) ? 6 : 0) +
        roleCarryScore(e.role) * 0.3 -
        distance(hero.pos, e.pos) * 0.6;
      if (!best || score > best.score) best = { e, score, count, end };
    }
    if (!best) return null;
    const alliesNear = bf.alliesAlive.filter((a) => a.id !== hero.id && distance(a.pos, best!.e.pos) <= 11).length;
    if (!commitToEngage(c, best.e.pos, best.count, alliesNear, heroRawHpPct(best.e) < enemyHpBelow + 0.05)) return null;
    const angularSpread = (1 - bot.params.accuracy) * 0.42;
    const angErr = (bot.rng.float() * 2 - 1) * angularSpread;
    const target = best.e;
    // Dash toward where the target will be; slightly overshoot so the dash path crosses them.
    const lead = predictedPos(bot, bf, target, 0.08 * leadFactor(bot));
    const d = clamp(distance(hero.pos, target.pos) + 0.4, 1.2, skill.range);
    return { aim: rotateAim(hero.pos, lead, d, angErr), targetId: null };
  }

  if (skill.targeting === 'point') {
    const inRange = bf.enemiesAlive.filter((e) => isTargetable(e) && distance(e.pos, hero.pos) <= skill.range - 0.15);
    if (inRange.length === 0) return null;
    const look = 0.3;
    const pred = inRange.map((e) => ({ e, p: predictedPos(bot, bf, e, look) }));
    let best: { center: Vec2; count: number; hp: number; primary: Hero; score: number } | null = null;
    for (const cand of pred) {
      const center = clampPointToRange(hero.pos, cand.p, Math.max(0.5, skill.range - 0.2));
      let count = 0;
      let containsPrimary = false;
      for (const o of pred) {
        if (distance(o.p, center) <= R + 0.3) {
          count++;
          if (o.e.id === cand.e.id) containsPrimary = true;
        }
      }
      if (!containsPrimary) continue;
      const score =
        count * 16 +
        (1 - heroRawHpPct(cand.e)) * 12 +
        roleCarryScore(cand.e.role) * 0.35 -
        distance(hero.pos, center) * 0.4;
      if (!best || score > best.score) best = { center, count, hp: heroRawHpPct(cand.e), primary: cand.e, score };
    }
    if (!best || best.count < minE) return null;
    const alliesNear = bf.alliesAlive.filter((a) => a.id !== hero.id && distance(a.pos, best!.center) <= 11).length;
    if (!commitToEngage(c, best.center, best.count, alliesNear, best.hp < enemyHpBelow + 0.05)) return null;
    // On non-hard difficulties, avoid dropping the engage ult into a healthy tower cluster while laning.
    const risk = enemyTowerRiskAt(bf, best.center, 0.6);
    if (risk && ctx.mode === 'lane' && hpPct < 0.72 && !canDiveTarget(bot, bf, best.primary, risk)) return null;
    let p = aimError(bot, R, best.center, 1.1);
    p = clampPointToRange(hero.pos, p, Math.max(0.5, skill.range - 0.12));
    return { aim: p, targetId: null };
  }

  return null;
}

function decideBurst(c: CastCtx): AimSolution | null {
  const { bot, bf, skill, ctx, hero, R, minE, hpPct } = c;
  if (ctx.mode === 'retreat') return null;
  if (hpPct < 0.26 && ctx.mode !== 'defend') return null;
  const hard = bot.params.aggression >= 1.05;
  const lane = ctx.mode === 'lane';
  const targetId = ctx.targetHeroId ?? null;

  if (skill.targeting === 'self') {
    const inR = bf.enemiesAlive.filter((e) => isTargetable(e) && distance(e.pos, hero.pos) <= R + 0.35);
    if (inR.length === 0) return null;
    const hurt = inR.some((e) => heroRawHpPct(e) < 0.42);
    if (inR.length < minE && !(hard && hurt)) return null;
    if (lane) {
      // In lane, self-AoE nukes are for trades (targetHeroId) or finishing a low enemy.
      if (targetId == null && !inR.some((e) => heroRawHpPct(e) < 0.5)) return null;
      if (targetId != null && !inR.some((e) => e.id === targetId) && !inR.some((e) => heroRawHpPct(e) < 0.45)) return null;
      if (hpPct < 0.4) return null;
    } else if (minE >= 2) {
      const alliesNear = bf.alliesAlive.filter((a) => a.id !== hero.id && distance(a.pos, hero.pos) <= 11).length;
      if (!(alliesNear >= 1 || hurt || hard || ctx.teamfight === true || ctx.mode === 'defend' || ctx.mode === 'gank')) return null;
    }
    return { aim: { ...hero.pos }, targetId: null };
  }

  if (skill.targeting === 'point') {
    const inRange = bf.enemiesAlive.filter((e) => isTargetable(e) && distance(e.pos, hero.pos) <= skill.range - 0.15);
    if (inRange.length === 0) return null;
    const look = 0.28;
    const pred = inRange.map((e) => ({ e, p: predictedPos(bot, bf, e, look) }));
    let best: { center: Vec2; count: number; hp: number; primary: Hero; hurt: boolean; score: number } | null = null;
    for (const cand of pred) {
      const center = clampPointToRange(hero.pos, cand.p, Math.max(0.5, skill.range - 0.2));
      let count = 0;
      let hurt = false;
      let containsPrimary = false;
      for (const o of pred) {
        if (distance(o.p, center) <= R + 0.3) {
          count++;
          if (heroRawHpPct(o.e) < 0.45) hurt = true;
          if (o.e.id === cand.e.id) containsPrimary = true;
        }
      }
      if (!containsPrimary) continue;
      const score = count * 16 + (1 - heroRawHpPct(cand.e)) * 14 + roleCarryScore(cand.e.role) * 0.35 - distance(hero.pos, center) * 0.35;
      if (!best || score > best.score) best = { center, count, hp: heroRawHpPct(cand.e), primary: cand.e, hurt, score };
    }
    if (!best) return null;
    if (best.count < minE) {
      if (!(hard && (best.hurt || best.hp < 0.35))) return null;
    }
    if (lane) {
      if (hpPct < 0.4) return null;
      const alliesNear = bf.alliesAlive.filter((a) => a.id !== hero.id && distance(a.pos, best!.center) <= 10).length;
      if (ctx.targetHeroId == null && !best.hurt && alliesNear === 0) return null;
      if (ctx.targetHeroId == null && minE >= 2 && !best.hurt) return null;
    } else if (minE >= 2) {
      const alliesNear = bf.alliesAlive.filter((a) => a.id !== hero.id && distance(a.pos, best!.center) <= 11).length;
      if (!(alliesNear >= 1 || best.hurt || ctx.mode === 'defend' || ctx.mode === 'gank' || ctx.teamfight === true)) return null;
    }
    let p = aimError(bot, R, best.center, 1.1);
    p = clampPointToRange(hero.pos, p, Math.max(0.5, skill.range - 0.12));
    return { aim: p, targetId: null };
  }

  if (skill.targeting === 'direction') {
    const inRange = bf.enemiesAlive.filter((e) => isTargetable(e) && distance(e.pos, hero.pos) <= skill.range - 0.3);
    if (inRange.length === 0) return null;
    // Prefer the trade target / lowest HP enemy; require an actual cluster for minEnemies > 1.
    const sorted = inRange.slice().sort((a, b) => {
      const ta = a.id === targetId ? -1 : 0;
      const tb = b.id === targetId ? -1 : 0;
      return ta - tb || heroRawHpPct(a) - heroRawHpPct(b);
    });
    const primary = sorted[0];
    if (lane) {
      if (hpPct < 0.42) return null;
      if (targetId == null && heroRawHpPct(primary) > 0.55) return null;
      if (targetId == null && primary.id !== targetId) {
        const near = distance(primary.pos, hero.pos);
        if (near > hero.stats.attackRange + 1.5) return null;
      }
      if (targetId != null && heroRawHpPct(primary) > 0.8 && botsAgree(c, primary)) return null;
    } else if (minE >= 2) {
      const dir = dirTo(hero.pos, primary.pos);
      const count = bf.enemiesAlive.filter((e) => {
        if (!isTargetable(e)) return false;
        const rel = { x: e.pos.x - hero.pos.x, z: e.pos.z - hero.pos.z };
        const proj = rel.x * dir.x + rel.z * dir.z;
        if (proj < 0 || proj > skill.range) return false;
        return Math.abs(rel.x * dir.z - rel.z * dir.x) <= 2.6;
      }).length;
      if (count < minE && !(hard && heroRawHpPct(primary) < 0.4 && count >= 1)) return null;
    }
    // Channelled cone: avoid standing still as a sitting duck when badly outnumbered.
    if (skill.duration && skill.duration >= 1.5 && hpPct < 0.42) {
      const closeEnemies = bf.enemiesAlive.filter((e) => isTargetable(e) && distance(e.pos, hero.pos) <= 8).length;
      if (closeEnemies >= 2) return null;
    }
    const aim = aimDirectionAtHero(bot, bf, skill, primary);
    return { aim, targetId: null };
  }

  return null;
}

function botsAgree(c: CastCtx, primary: Hero): boolean {
  // Tiny helper to keep the lane branch readable: only hold the cone when
  // there is no follow-up and the target is still healthy.
  const alliesNear = c.bf.alliesAlive.filter((a) => a.id !== c.hero.id && distance(a.pos, primary.pos) <= 9).length;
  return alliesNear === 0 && c.bot.params.aggression < 1.05;
}

function decideFinish(c: CastCtx): AimSolution | null {
  const { bot, bf, skill, ctx, hero, R } = c;
  if (ctx.mode === 'retreat') return null;
  const threshold = skill.ai.enemyHpBelow ?? 0.55;
  const inRange = bf.enemiesAlive.filter((e) => isTargetable(e) && distance(e.pos, hero.pos) <= skill.range - 0.1);
  if (inRange.length === 0) return null;
  let candidates = inRange.filter((e) => heroRawHpPct(e) <= threshold + 0.05);
  if (candidates.length === 0 && (isCombatMode(ctx.mode) || ctx.allowPoke)) {
    // Still a reasonable execute target if the enemy is clearly hurt / squishy in a fight.
    candidates = inRange.filter((e) => heroRawHpPct(e) <= 0.85 && (isCombatMode(ctx.mode) || ctx.targetHeroId === e.id));
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    const ta = a.id === ctx.targetHeroId ? -0.12 : 0;
    const tb = b.id === ctx.targetHeroId ? -0.12 : 0;
    return heroRawHpPct(a) + ta - (heroRawHpPct(b) + tb);
  });
  const primary = candidates[0];
  if (ctx.mode === 'lane' && ctx.targetHeroId == null && heroRawHpPct(primary) > 0.46) return null;
  const risk = enemyTowerRiskAt(bf, primary.pos, 0.7);
  if (risk && !canDiveTarget(bot, bf, primary, risk)) return null;
  let p = predictedPos(bot, bf, primary, 0.22 * leadFactor(bot));
  p = aimError(bot, R * 0.6, p, 0.9);
  p = clampPointToRange(hero.pos, p, Math.max(0.5, skill.range - 0.12));
  return { aim: p, targetId: null };
}

function decidePoke(c: CastCtx): AimSolution | null {
  const { bot, bf, skill, ctx, hero } = c;
  const maxRange = Math.min(skill.range, skill.ai.maxRange ?? skill.range);
  const targetId = ctx.targetHeroId ?? null;
  const candidates = bf.enemiesAlive.filter(
    (e) => isTargetable(e) && distance(e.pos, hero.pos) <= maxRange - 0.15 && distance(e.pos, hero.pos) > 0.3,
  );
  let target: Hero | null = null;
  if (candidates.length > 0) {
    if (targetId != null) target = candidates.find((e) => e.id === targetId) ?? null;
    if (!target) {
      let bestScore = -Infinity;
      for (const e of candidates) {
        const d = distance(e.pos, hero.pos);
        let score = (1 - heroRawHpPct(e)) * 26 + roleCarryScore(e.role) * 0.4 - d * 1.1;
        if (e.id === targetId) score += 30;
        if (isSquishyRole(e.role)) score += 3;
        if (score > bestScore) {
          bestScore = score;
          target = e;
        }
      }
    }
  }

  if (target && ctx.mode !== 'retreat') {
    // Do not poke while badly hurt unless it is a clear finish.
    if (c.hpPct < 0.34 && heroRawHpPct(target) > 0.35) return null;
    if (ctx.mode === 'lane' && c.hpPct < 0.42 && heroRawHpPct(target) > 0.3) return null;
    // Don't waste pokes on a target hiding under a tower when we are also in its range (unless it's low).
    if (ctx.mode === 'lane' && heroRawHpPct(target) > 0.6) {
      const selfRisk = enemyTowerRiskAt(bf, hero.pos, 0.6);
      if (selfRisk) return null;
    }
    if (skill.targeting === 'direction') return { aim: aimDirectionAtHero(bot, bf, skill, target), targetId: null };
    if (skill.targeting === 'point') return { aim: aimPointAtHero(bot, bf, skill, target), targetId: null };
    if (skill.targeting === 'self') return { aim: { ...hero.pos }, targetId: null };
    if (skill.targeting === 'enemy') return { aim: { ...target.pos }, targetId: target.id };
  }

  // Wave-clear fallback: only for skills that explicitly allow farming minions.
  if (ctx.farmMinions && skill.ai.useOnMinions) {
    const minions = bf.enemyMinions.filter((m) => distance(m.pos, hero.pos) <= maxRange - 0.5);
    if (minions.length >= 3 && skill.targeting === 'direction') {
      // Pick the line that covers the most minions.
      let best: { dir: Vec2; count: number; score: number; point: Vec2 } | null = null;
      for (const m of minions) {
        const dir = dirTo(hero.pos, m.pos);
        let count = 0;
        let hpSum = 0;
        for (const o of minions) {
          const rel = { x: o.pos.x - hero.pos.x, z: o.pos.z - hero.pos.z };
          const proj = rel.x * dir.x + rel.z * dir.z;
          if (proj < 0 || proj > maxRange) continue;
          if (Math.abs(rel.x * dir.z - rel.z * dir.x) <= 1.7) {
            count++;
            hpSum += o.hp;
          }
        }
        const score = count * 10 - hpSum * 0.002;
        if (!best || score > best.score) best = { dir, count, score, point: { x: m.pos.x, z: m.pos.z } };
      }
      if (best && best.count >= 3) {
        const angularSpread = (1 - bot.params.accuracy) * 0.3;
        const angErr = (bot.rng.float() * 2 - 1) * angularSpread;
        return { aim: rotateAim(hero.pos, best.point, maxRange - 0.6, angErr), targetId: null };
      }
    }
  }

  return null;
}

function decidePeel(c: CastCtx): AimSolution | null {
  const { bot, bf, skill, ctx, hero, R, hpPct } = c;
  if (ctx.mode === 'retreat') return null;
  const protect = ctx.protectId != null ? bf.alliesAlive.find((a) => a.id === ctx.protectId) ?? null : null;
  const range = skill.targeting === 'self' ? R + 0.35 : skill.range - 0.15;
  const inRange = bf.enemiesAlive.filter((e) => isTargetable(e) && distance(e.pos, hero.pos) <= range);
  if (inRange.length === 0) return null;
  const lane = ctx.mode === 'lane';

  let best: { e: Hero; score: number; threatToAlly: boolean } | null = null;
  for (const e of inRange) {
    let score = 0;
    let threatToAlly = false;
    if (ctx.targetHeroId === e.id) score += 24;
    if (protect) {
      const dP = distance(e.pos, protect.pos);
      if (dP < 8) {
        score += (8 - dP) * 2.2;
        threatToAlly = true;
      }
    }
    for (const a of bf.alliesAlive) {
      if (a.id === hero.id) continue;
      if (a.role === 'adc' || a.role === 'mid' || heroHpPct(a) < 0.5) {
        const dA = distance(e.pos, a.pos);
        if (dA < 7) {
          score += 7 - dA;
          threatToAlly = true;
        }
      }
    }
    const dSelf = distance(e.pos, hero.pos);
    if (dSelf < 6) score += 6 - dSelf;
    if (isMelee(e)) score += 2.5;
    score += (1 - heroRawHpPct(e)) * 5;
    if (!best || score > best.score) best = { e, score, threatToAlly };
  }
  if (!best) return null;
  const selfThreatened = distance(best.e.pos, hero.pos) < 6;

  if (skill.targeting === 'self') {
    // 李白 W: AoE peel + untargetable; also builds a sword stack.
    if (lane && ctx.targetHeroId == null && !best.threatToAlly && !selfThreatened) return null;
    if (lane && hpPct < 0.36) return null;
    if (hero.heroId === 'libai' && hero.passiveStacks >= 4 && !selfThreatened && !best.threatToAlly) return null;
    return { aim: { ...hero.pos }, targetId: null };
  }

  // Ranged CC: use offensively when trading/fighting, defensively to peel for a carry.
  const combat = isCombatMode(ctx.mode);
  if (lane) {
    if (ctx.targetHeroId == null && !best.threatToAlly && !selfThreatened) return null;
    if (hpPct < 0.4 && !best.threatToAlly) return null;
    if (ctx.targetHeroId != null && !selfThreatened && !best.threatToAlly && heroRawHpPct(best.e) > 0.75 && bot.params.aggression < 1.05) {
      return null;
    }
  } else if (!combat && !best.threatToAlly) {
    return null;
  }
  if (best.e.id !== ctx.targetHeroId && !best.threatToAlly && !selfThreatened && !combat) return null;

  if (skill.targeting === 'direction') {
    // In lane, charm/stun is precious: only throw it when it is likely to matter.
    if (lane && !selfThreatened && !best.threatToAlly && ctx.targetHeroId == null) return null;
    return { aim: aimDirectionAtHero(bot, bf, skill, best.e), targetId: null };
  }
  if (skill.targeting === 'point') return { aim: aimPointAtHero(bot, bf, skill, best.e), targetId: null };
  return null;
}

function decideMobility(c: CastCtx): AimSolution | null {
  const { bot, bf, skill, ctx, hero, hpPct } = c;
  const dashDist = skill.dash?.distance ?? skill.range;
  const enemies = bf.enemiesAlive.filter((e) => isTargetable(e));

  if (ctx.retreating || ctx.mode === 'retreat') {
    const close = enemies.filter((e) => distance(e.pos, hero.pos) <= Math.max(8.5, skill.range + 2));
    if (close.length === 0) return null;
    let cx = 0;
    let cz = 0;
    for (const e of close) {
      cx += e.pos.x;
      cz += e.pos.z;
    }
    cx /= close.length;
    cz /= close.length;
    const away = dirTo({ x: cx, z: cz }, hero.pos);
    const home = dirTo(hero.pos, baseCenter(bot.team));
    let dir = normalize({ x: away.x * 0.65 + home.x * 0.35, z: away.z * 0.65 + home.z * 0.35 });
    const angErr = (bot.rng.float() * 2 - 1) * (1 - bot.params.accuracy) * 0.5;
    // Never dash into an enemy tower while fleeing.
    const probe = { x: hero.pos.x + dir.x * dashDist, z: hero.pos.z + dir.z * dashDist };
    if (enemyTowerRiskAt(bf, probe, 1.0)) dir = home;
    const len = Math.min(skill.range, dashDist);
    const rotated = rotateAim(hero.pos, { x: hero.pos.x + dir.x * len, z: hero.pos.z + dir.z * len }, len, angErr);
    return { aim: rotated, targetId: null };
  }

  // Offensive gap-close.
  const lane = ctx.mode === 'lane';
  if (lane && ctx.targetHeroId == null) return null;
  if (!isCombatMode(ctx.mode)) return null;
  const candidates = enemies
    .filter((e) => distance(e.pos, hero.pos) <= Math.min(skill.range, dashDist) - 0.15)
    .sort((a, b) => {
      const ta = a.id === ctx.targetHeroId ? -1 : 0;
      const tb = b.id === ctx.targetHeroId ? -1 : 0;
      return ta - tb || distance(a.pos, hero.pos) - distance(b.pos, hero.pos);
    });
  if (candidates.length === 0) return null;
  const target = candidates[0];
  const d = distance(target.pos, hero.pos);

  if (hero.heroId === 'hanxin') {
    // W: gap closer / chase; keep the second dash for escape when already in melee.
    if (d <= hero.stats.attackRange + 0.7) return null;
    if (hpPct < 0.38 && !ctx.teamfight) return null;
  } else if (hero.heroId === 'libai') {
    // Q: engage + sword stack. At 4 stacks the ultimate takes priority.
    if (hero.passiveStacks >= 4 && ctx.mode !== 'gank') return null;
    if (hpPct < 0.36) return null;
    if (lane && heroRawHpPct(target) > 0.78 && hero.passiveStacks >= 2) return null;
  } else if (hero.heroId === 'diaochan') {
    // W: dance into the fight; skip when already close or badly hurt.
    if (d <= 3.2) return null;
    if (hpPct < 0.36 && !ctx.teamfight) return null;
    if (lane && hpPct < 0.5) return null;
  } else if (hpPct < 0.38) {
    return null;
  }

  const dir = dirTo(hero.pos, target.pos);
  const end = { x: hero.pos.x + dir.x * dashDist * 0.94, z: hero.pos.z + dir.z * dashDist * 0.94 };
  if (!dashEndSafe(c, end, target)) return null;
  // Do not dive when heavily outnumbered.
  const alliesNear = bf.alliesAlive.filter((a) => a.id !== hero.id && distance(a.pos, end) <= 10).length;
  const enemiesNear = bf.enemiesAlive.filter((e) => isTargetable(e) && distance(e.pos, end) <= 10).length;
  if (enemiesNear > alliesNear + 1 && hpPct < 0.6) return null;
  if (lane && heroRawHpPct(target) > 0.72 && alliesNear === 0 && bot.params.aggression < 1.05) return null;

  const angErr = (bot.rng.float() * 2 - 1) * (1 - bot.params.accuracy) * 0.45;
  const lead = predictedPos(bot, bf, target, 0.07 * leadFactor(bot));
  const len = clamp(d + 0.3, 1.2, Math.min(skill.range, dashDist));
  return { aim: rotateAim(hero.pos, lead, len, angErr), targetId: null };
}

function decideObjectiveCast(c: CastCtx, monster: { pos: Vec2; hp: number; maxHp: number }): AimSolution | null {
  const { bot, bf, skill, ctx, hero, R, acc, slot } = c;
  const role = skill.ai.role;
  if (role === 'heal' || role === 'shield' || role === 'buff' || role === 'mobility') return null;
  // Only spend skills on a camp when no enemy hero is lurking to contest.
  const enemyClose = bf.enemiesAlive.some((e) => isTargetable(e) && distance(e.pos, hero.pos) < 11);
  if (enemyClose) return null;
  if (slot === 3 && ctx.mode !== 'boss') return null;

  const d = distance(hero.pos, monster.pos);
  const range = skill.targeting === 'self' ? R : skill.range;
  if (d > range + 0.35) return null;
  if (skill.targeting === 'self') return { aim: { ...hero.pos }, targetId: null };
  if (skill.targeting === 'direction') {
    const angErr = (bot.rng.float() * 2 - 1) * (1 - acc) * 0.3;
    return { aim: rotateAim(hero.pos, monster.pos, Math.max(1, Math.min(d, skill.range)), angErr), targetId: null };
  }
  if (skill.targeting === 'point') {
    let p = clampPointToRange(hero.pos, monster.pos, Math.max(0.5, skill.range - 0.2));
    p = aimError(bot, R * 0.4, p, 0.8);
    p = clampPointToRange(hero.pos, p, Math.max(0.5, skill.range - 0.1));
    return { aim: p, targetId: null };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * Attempt to cast one skill according to the hero's AI hints.
 * Returns the slot that was successfully cast, or -1 when nothing was cast.
 */
export function tryCastSkills(bot: BotController, bf: Battlefield, ctx: SkillCastContext): number {
  const hero = bot.hero;
  if (!hero.alive || hero.hp <= 0) return -1;
  if (hero.channel || hero.recall.active || hero.dash) return -1;
  if (hasStatus(hero, 'stun') || hasStatus(hero, 'charm') || hasStatus(hero, 'knockup') || hasStatus(hero, 'silence') || hasStatus(hero, 'taunt')) {
    return -1;
  }
  const def = HEROES[hero.heroId];
  if (!def) return -1;
  if (ctx.mode === 'lane' && ctx.targetHeroId != null) {
    // Never combo a target that is protected by a tower we cannot dive.
    const t = bf.enemiesAlive.find((e) => e.id === ctx.targetHeroId);
    if (t) {
      const risk = enemyTowerRiskAt(bf, t.pos, 0.7);
      if (risk && !canDiveTarget(bot, bf, t, risk)) ctx = { ...ctx, targetHeroId: null };
    }
  }
  const order = SKILL_ORDERS[hero.heroId] ?? [0, 1, 2, 3];
  const objective = ctx.objectiveId != null ? bf.monsters.find((m) => m.id === ctx.objectiveId) : null;
  const hpPct = heroHpPct(hero);

  for (const slot of order) {
    const skill = def.skills[slot];
    if (!skill) continue;
    const role = skill.ai.role;
    if (ctx.mode === 'retreat' && !(role === 'mobility' || role === 'shield' || role === 'heal' || role === 'buff')) continue;
    if (!skillReady(bot, bf, slot, skill)) continue;
    const castCtx: CastCtx = {
      bot,
      bf,
      skill,
      slot,
      ctx,
      hero,
      R: effectRadius(skill),
      minE: skill.ai.minEnemies ?? 1,
      hpPct,
      acc: bot.params.accuracy,
      enemies: bf.enemiesAlive,
      combat: isCombatMode(ctx.mode),
    };
    let sol: AimSolution | null = null;

    // Objective (camp / boss) usage first: only when it is safe to spend damage skills.
    if (objective && monsterUp(objective) && (ctx.mode === 'boss' || ctx.mode === 'jungle')) {
      sol = decideObjectiveCast(castCtx, objective);
    }

    if (!sol) {
      switch (role) {
        case 'heal':
          sol = decideHeal(castCtx);
          break;
        case 'shield':
          sol = decideShield(castCtx);
          break;
        case 'buff':
          sol = decideBuff(castCtx);
          break;
        case 'engage':
          sol = decideEngage(castCtx);
          break;
        case 'burst':
          sol = decideBurst(castCtx);
          break;
        case 'finish':
          sol = decideFinish(castCtx);
          break;
        case 'poke':
          sol = decidePoke(castCtx);
          break;
        case 'peel':
          sol = decidePeel(castCtx);
          break;
        case 'farm':
          sol = decideFarm(castCtx);
          break;
        case 'mobility':
          sol = decideMobility(castCtx);
          break;
        default:
          sol = null;
      }
    }
    if (!sol) continue;

    // Guard: targetable heroes only for targeted casts, finite aim.
    if (!isFinite(sol.aim.x) || !isFinite(sol.aim.z)) continue;
    const ok = bot.cast(slot, sol.aim, sol.targetId);
    if (ok) {
      bot.mem.lastCastAt[slot] = bf.time;
      bot.mem.lastCastSlot = slot;
      return slot;
    }
    bot.mem.castFailUntil[slot] = bf.time + 0.28;
  }
  return -1;
}

/** Exposed for tests / debugging: which slots the hero would consider right now. */
export function skillOrderFor(heroId: string): number[] {
  return (SKILL_ORDERS[heroId] ?? [0, 1, 2, 3]).slice();
}

export type { Unit };
