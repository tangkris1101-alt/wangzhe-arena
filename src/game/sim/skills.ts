/**
 * Hero skill execution for the deterministic simulation.
 *
 * Every one of the 10 heroes has 4 active skills (40 handlers, keyed by the
 * skill ids from data/heroes.ts) plus passives wired into match.ts. Numbers,
 * radii, durations and rider effects mirror the description strings shown in
 * the UI; where a description is ambiguous the interpretation is documented
 * in docs or in the final report.
 */
import { HEROES } from '../data/heroes';
import { clamp, distance, normalize, scale, sub } from './math';
import type { DamageResult, MatchSimulation, ProjectileHooks, SkillCastContext } from './match';
import type {
  AreaShape,
  ChannelState,
  DamageType,
  Hero,
  SkillDef,
  Team,
  Unit,
  Vec2,
} from './types';

type Handler = (sim: MatchSimulation, hero: Hero, ctx: SkillCastContext) => void;

function idx(level: number, arr: readonly number[]): number {
  return Math.max(0, Math.min(arr.length - 1, level - 1));
}

function defOf(hero: Hero, slot: number): SkillDef {
  return HEROES[hero.heroId].skills[slot];
}

function dirOf(hero: Hero, ctx: SkillCastContext): Vec2 {
  const dx = ctx.aim.x - hero.pos.x;
  const dz = ctx.aim.z - hero.pos.z;
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) return { x: Math.cos(hero.facing), z: Math.sin(hero.facing) };
  return { x: dx / len, z: dz / len };
}

/** Base skill damage from data/heroes.ts (base + scaling) without crit/defense. */
function baseDamage(hero: Hero, slot: number, level: number, target?: Unit | null): number {
  const def = defOf(hero, slot);
  let dmg = 0;
  if (def.baseDamage && def.baseDamage.length > 0) dmg += def.baseDamage[idx(level, def.baseDamage)] ?? 0;
  const sc = def.scaling;
  if (sc) {
    if (sc.ad) dmg += sc.ad * hero.stats.attackDamage;
    if (sc.bonusAd) dmg += sc.bonusAd * hero.stats.attackDamage;
    if (sc.ap) dmg += sc.ap * hero.stats.abilityPower;
    if (sc.maxHp) dmg += sc.maxHp * hero.maxHp;
    if (target) {
      if (sc.targetMaxHp) dmg += sc.targetMaxHp * target.maxHp;
      if (sc.targetMissingHp) dmg += sc.targetMissingHp * Math.max(0, target.maxHp - target.hp);
    }
  }
  return dmg;
}

interface HitOpts {
  type?: DamageType;
  skillId?: string;
  bonus?: number;
  noOnHit?: boolean;
  raw?: number;
}

function hit(sim: MatchSimulation, hero: Hero, slot: number, level: number, target: Unit, opts: HitOpts = {}): DamageResult {
  const def = defOf(hero, slot);
  const raw = (opts.raw ?? baseDamage(hero, slot, level, target)) * (opts.bonus ?? 1);
  return sim.dealDamage(hero, target, raw, {
    damageType: opts.type ?? def.damageType ?? 'physical',
    isSkill: true,
    skillId: opts.skillId ?? def.id,
    noOnHit: opts.noOnHit,
  });
}

function areaHit(sim: MatchSimulation, hero: Hero, slot: number, level: number, pos: Vec2, radius: number, opts: HitOpts = {}): number {
  const targets = sim.enemiesInRadius(hero.team as Team, pos, radius);
  let n = 0;
  for (const t of targets) {
    if (!t.alive) continue;
    hit(sim, hero, slot, level, t, opts);
    n++;
  }
  return n;
}

function healValue(hero: Hero, slot: number, level: number): number {
  const def = defOf(hero, slot);
  if (!def.heal) return 0;
  return (def.heal.base[idx(level, def.heal.base)] ?? 0) + (def.heal.ap ?? 0) * hero.stats.abilityPower + (def.heal.maxHp ?? 0) * hero.maxHp;
}

function shieldValue(hero: Hero, slot: number, level: number): number {
  const def = defOf(hero, slot);
  if (!def.shield) return 0;
  return (
    (def.shield.base[idx(level, def.shield.base)] ?? 0) +
    (def.shield.ap ?? 0) * hero.stats.abilityPower +
    (def.shield.ad ?? 0) * hero.stats.attackDamage +
    (def.shield.maxHp ?? 0) * hero.maxHp
  );
}

/** Short-lived visual AoE pulse (emits the `aoe` event + 0.3s ground marker). */
function flash(
  sim: MatchSimulation,
  hero: Hero,
  skillId: string,
  pos: Vec2,
  radius: number,
  color: string,
  shape: AreaShape = 'circle',
  duration = 0.32,
): void {
  sim.spawnArea({
    sourceId: hero.id,
    team: hero.team as Team,
    skillId,
    pos: { x: pos.x, z: pos.z },
    radius,
    color,
    shape,
    delay: 0.02,
    ticks: 1,
    tickInterval: 1,
    duration,
  });
}

/** Applies `onHit` to every enemy passed through during a dash (once each). */
function dashHitAlong(
  sim: MatchSimulation,
  hero: Hero,
  hitIds: number[],
  radius: number,
  onHit: (target: Unit) => void,
): void {
  const units = sim.enemiesInRadius(hero.team as Team, hero.pos, radius);
  for (const u of units) {
    if (hitIds.includes(u.id)) continue;
    if (!u.alive || !sim.canBeHitByAbility(u)) continue;
    hitIds.push(u.id);
    onHit(u);
  }
}

function nearestEnemy(sim: MatchSimulation, hero: Hero, from: Vec2, radius: number): Unit | null {
  const list = sim.enemiesInRadius(hero.team as Team, from, radius);
  return list.length > 0 ? list[0] : null;
}

// ===========================================================================
// Arthur — 亚瑟
// ===========================================================================

const arthurQ: Handler = (sim, hero, ctx) => {
  const def = defOf(hero, 0);
  let sh = shieldValue(hero, 0, ctx.level);
  if (!(sh > 0)) sh = 150;
  sim.addShield(hero, sh, def.shield?.duration ?? 3, hero);
  sim.applyStatus(hero, { kind: 'speed', duration: 2, value: 0.3, sourceId: hero.id, key: 'arthur_q' });
  sim.setEmpowered(hero, 'arthur_q', 4);
};

const arthurW: Handler = (sim, hero, ctx) => {
  const radius = 4.5;
  flash(sim, hero, 'arthur_w', hero.pos, radius, '#7fb8ff');
  for (const t of sim.enemiesInRadius(hero.team as Team, hero.pos, radius)) {
    if (!t.alive) continue;
    hit(sim, hero, 1, ctx.level, t);
    if (t.alive) sim.applyStatus(t, { kind: 'slow', duration: 1.5, value: 0.3, sourceId: hero.id, key: 'arthur_w' });
  }
};

const arthurE: Handler = (sim, hero, ctx) => {
  const dir = dirOf(hero, ctx);
  const to = { x: hero.pos.x + dir.x * 6.5, z: hero.pos.z + dir.z * 6.5 };
  const level = ctx.level;
  sim.startDash(hero, {
    skillId: 'arthur_e',
    to,
    speed: 22,
    color: '#ffe7a8',
    onArrive: (h, dash) => {
      const center = dash ? dash.to : { x: h.pos.x, z: h.pos.z };
      flash(sim, h, 'arthur_e', center, 4, '#ffe7a8');
      for (const t of sim.enemiesInRadius(h.team as Team, center, 4)) {
        if (!t.alive) continue;
        const low = t.hp / Math.max(1, t.maxHp) < 0.3;
        hit(sim, h, 2, level, t, { bonus: low ? 1.3 : 1 });
        if (t.alive) sim.applyStatus(t, { kind: 'knockup', duration: 0.75, sourceId: h.id, key: 'arthur_e' });
      }
    },
  });
};

const arthurR: Handler = (sim, hero, ctx) => {
  const pos = { x: ctx.aim.x, z: ctx.aim.z };
  const level = ctx.level;
  const heal = healValue(hero, 3, level);
  sim.spawnArea({
    sourceId: hero.id,
    team: hero.team as Team,
    skillId: 'arthur_r',
    pos,
    radius: 7,
    color: '#ffcf6b',
    shape: 'field',
    delay: 0.2,
    ticks: 5,
    tickInterval: 1,
    duration: 5.25,
    onTick: (area) => {
      for (const t of sim.enemiesInRadius(hero.team as Team, area.pos, 7)) {
        if (!t.alive) continue;
        hit(sim, hero, 3, level, t);
        if (t.alive) sim.applyStatus(t, { kind: 'slow', duration: 1, value: 0.2, sourceId: hero.id, key: 'arthur_r' });
      }
      for (const a of sim.getAllyHeroes(hero.team as Team)) {
        if (!a.alive) continue;
        if (distance(a.pos, area.pos) <= 7 + a.radius) sim.healUnit(a, heal, hero, {});
      }
    },
  });
};

// ===========================================================================
// Houyi — 后羿
// ===========================================================================

const houyiQ: Handler = (sim, hero) => {
  sim.addBuff(hero, 'houyi_q', 5);
};

const houyiW: Handler = (sim, hero, ctx) => {
  const pos = { x: ctx.aim.x, z: ctx.aim.z };
  const level = ctx.level;
  sim.spawnArea({
    sourceId: hero.id,
    team: hero.team as Team,
    skillId: 'houyi_w',
    pos,
    radius: 4.5,
    color: '#ff9d4d',
    shape: 'meteor',
    delay: 1.0,
    ticks: 1,
    tickInterval: 1,
    duration: 1.2,
    onTick: (area) => {
      for (const t of sim.enemiesInRadius(hero.team as Team, area.pos, 4.5)) {
        if (!t.alive) continue;
        const center = distance(t.pos, area.pos) <= 1.8;
        hit(sim, hero, 1, level, t, { bonus: center ? 1.3 : 1 });
        if (t.alive) sim.applyStatus(t, { kind: 'slow', duration: 2, value: 0.4, sourceId: hero.id, key: 'houyi_w' });
      }
      sim.emitSfx('explosion', area.pos, 0.45);
    },
  });
};

const houyiE: Handler = (sim, hero, ctx) => {
  const dir = dirOf(hero, ctx);
  const level = ctx.level;
  sim.spawnProjectile({
    sourceId: hero.id,
    team: hero.team as Team,
    skillId: 'houyi_e',
    pos: { x: hero.pos.x, z: hero.pos.z },
    dir,
    speed: 22,
    range: 16,
    radius: 0.8,
    pierce: true,
    color: '#ffcf6b',
    shape: 'arrow',
    size: 1.1,
    hooks: {
      onHit: (proj, target) => {
        hit(sim, hero, 2, level, target);
        if (target.alive && target.kind === 'hero') {
          const stunned = Number(proj.data?.stunned ?? 0);
          if (!stunned) {
            proj.data = { ...(proj.data ?? {}), stunned: 1 };
            const dur = proj.traveled > 12 ? 2.0 : 1.2;
            sim.applyStatus(target, { kind: 'stun', duration: dur, sourceId: hero.id, key: 'houyi_e' });
          }
        }
      },
    },
  });
};

const houyiR: Handler = (sim, hero, ctx) => {
  const pos = { x: ctx.aim.x, z: ctx.aim.z };
  const level = ctx.level;
  sim.spawnArea({
    sourceId: hero.id,
    team: hero.team as Team,
    skillId: 'houyi_r',
    pos,
    radius: 6,
    color: '#ff6b3d',
    shape: 'meteor',
    delay: 0.35,
    ticks: 1,
    tickInterval: 1,
    duration: 0.6,
    onTick: (area) => {
      for (const t of sim.enemiesInRadius(hero.team as Team, area.pos, 6)) {
        if (!t.alive) continue;
        hit(sim, hero, 3, level, t);
        if (t.alive) {
          sim.knockback(t, area.pos, 2);
          sim.applyStatus(t, { kind: 'knockup', duration: 0.5, sourceId: hero.id, key: 'houyi_r' });
        }
      }
    },
  });
  sim.applyStatus(hero, { kind: 'attackSpeed', duration: 3, value: 0.3, sourceId: hero.id, key: 'houyi_r' });
  sim.applyStatus(hero, { kind: 'speed', duration: 3, value: 0.2, sourceId: hero.id, key: 'houyi_r' });
};

// ===========================================================================
// Daji — 妲己
// ===========================================================================

const dajiQ: Handler = (sim, hero, ctx) => {
  const dir = dirOf(hero, ctx);
  const level = ctx.level;
  sim.spawnProjectile({
    sourceId: hero.id,
    team: hero.team as Team,
    skillId: 'daji_q',
    pos: { x: hero.pos.x, z: hero.pos.z },
    dir,
    speed: 18,
    range: 9,
    radius: 0.9,
    pierce: true,
    color: '#c77dff',
    shape: 'orb',
    size: 1.15,
    hooks: {
      onHit: (_proj, target) => {
        hit(sim, hero, 0, level, target);
      },
    },
  });
};

const dajiW: Handler = (sim, hero, ctx) => {
  const dir = dirOf(hero, ctx);
  const level = ctx.level;
  sim.spawnProjectile({
    sourceId: hero.id,
    team: hero.team as Team,
    skillId: 'daji_w',
    pos: { x: hero.pos.x, z: hero.pos.z },
    dir,
    speed: 16,
    range: 8,
    radius: 0.7,
    pierce: false,
    color: '#ff8fd8',
    shape: 'heart',
    size: 1.05,
    hooks: {
      onHit: (_proj, target) => {
        hit(sim, hero, 1, level, target);
        if (target.alive) sim.applyStatus(target, { kind: 'charm', duration: 1.5, sourceId: hero.id, key: 'daji_w' });
      },
    },
  });
};

const dajiE: Handler = (sim, hero, ctx) => {
  const level = ctx.level;
  const pool = sim.enemiesInRadius(hero.team as Team, hero.pos, 8);
  const sorted = pool
    .slice()
    .sort((a, b) => {
      const ah = a.kind === 'hero' ? 0 : 1;
      const bh = b.kind === 'hero' ? 0 : 1;
      return ah - bh || distance(hero.pos, a.pos) - distance(hero.pos, b.pos) || a.id - b.id;
    });
  const count = 3;
  for (let i = 0; i < count; i++) {
    const target = sorted.length > 0 ? sorted[i % Math.min(sorted.length, 3)] : null;
    const ang = hero.facing + (i - 1) * 0.5;
    const spawn = { x: hero.pos.x + Math.cos(ang) * 0.5, z: hero.pos.z + Math.sin(ang) * 0.5 };
    let dir = { x: Math.cos(ang), z: Math.sin(ang) };
    if (target) {
      const dx = target.pos.x - spawn.x;
      const dz = target.pos.z - spawn.z;
      const len = Math.hypot(dx, dz);
      if (len > 1e-4) dir = { x: dx / len, z: dz / len };
    }
    const hooks: ProjectileHooks = {
      onHit: (_proj, t) => {
        hit(sim, hero, 2, level, t);
      },
      onTargetLost: (proj) => {
        const next = nearestEnemy(sim, hero, proj.pos, 5.5);
        if (next) {
          proj.homingTargetId = next.id;
          return true;
        }
        return false;
      },
    };
    sim.spawnProjectile({
      sourceId: hero.id,
      team: hero.team as Team,
      skillId: 'daji_e',
      pos: spawn,
      dir,
      speed: 14,
      range: 16,
      radius: 0.5,
      pierce: false,
      color: '#ff9de2',
      shape: 'flame',
      size: 0.95,
      homingTargetId: target ? target.id : null,
      hooks: target ? hooks : undefined,
    });
  }
};

const dajiR: Handler = (sim, hero, ctx) => {
  const pos = { x: ctx.aim.x, z: ctx.aim.z };
  const area = sim.spawnArea({
    sourceId: hero.id,
    team: hero.team as Team,
    skillId: 'daji_r',
    pos,
    radius: 5,
    color: '#ff6bd6',
    shape: 'storm',
    delay: 0.4,
    ticks: 5,
    tickInterval: 0.4,
    duration: 2.06,
  });
  sim.startChannel(hero, {
    skillId: 'daji_r',
    slot: 3,
    aim: pos,
    duration: 2.0,
    tickInterval: 0.4,
    ticks: 5,
    data: { level: ctx.level, areaId: area.id, radius: 5 },
  });
};

// ===========================================================================
// Hanxin — 韩信
// ===========================================================================

const hanxinQ: Handler = (sim, hero, ctx) => {
  const level = ctx.level;
  const dir = dirOf(hero, ctx);
  const speed = 24;
  if (ctx.recast) {
    // Second stage: no knock-up.
    const to = { x: hero.pos.x + dir.x * 6.5, z: hero.pos.z + dir.z * 6.5 };
    sim.startDash(hero, {
      skillId: 'hanxin_q',
      to,
      speed,
      color: '#5fd4ff',
      onUpdate: (dash, h) => {
        dashHitAlong(sim, h, dash.hitIds, 1.9, (t) => {
          hit(sim, h, 0, level, t);
        });
      },
    });
    return;
  }
  const origin = { x: hero.pos.x, z: hero.pos.z };
  sim.setRecast(hero, 0, 'hanxin_q', origin, 3);
  const to = { x: hero.pos.x + dir.x * 6.5, z: hero.pos.z + dir.z * 6.5 };
  sim.startDash(hero, {
    skillId: 'hanxin_q',
    to,
    speed,
    color: '#5fd4ff',
    onUpdate: (dash, h) => {
      dashHitAlong(sim, h, dash.hitIds, 1.9, (t) => {
        hit(sim, h, 0, level, t);
        if (t.alive) sim.applyStatus(t, { kind: 'knockup', duration: 0.6, sourceId: h.id, key: 'hanxin_q' });
      });
    },
  });
};

const hanxinW: Handler = (sim, hero, ctx) => {
  const dir = dirOf(hero, ctx);
  sim.addBuff(hero, 'hanxin_w', 3);
  sim.startDash(hero, {
    skillId: 'hanxin_w',
    to: { x: hero.pos.x + dir.x * 5.5, z: hero.pos.z + dir.z * 5.5 },
    speed: 24,
    color: '#9be8ff',
  });
};

const hanxinE: Handler = (sim, hero, ctx) => {
  sim.startChannel(hero, {
    skillId: 'hanxin_e',
    slot: 2,
    aim: { x: hero.pos.x, z: hero.pos.z },
    duration: 1.2,
    tickInterval: 0.3,
    ticks: 4,
    data: { level: ctx.level },
  });
};

const hanxinR: Handler = (sim, hero, ctx) => {
  const level = ctx.level;
  const from = { x: hero.pos.x, z: hero.pos.z };
  const to = { x: ctx.aim.x, z: ctx.aim.z };
  if (distance(from, to) < 0.05) {
    // Leap in place: resolve immediately through a tiny dash-less callback.
    sim.startDash(hero, {
      skillId: 'hanxin_r',
      to: from,
      speed: 26,
      color: '#66e0ff',
      onArrive: (h) => resolveHanxinR(sim, h, level),
    });
    return;
  }
  sim.startDash(hero, {
    skillId: 'hanxin_r',
    to,
    speed: 26,
    color: '#66e0ff',
    onArrive: (h) => resolveHanxinR(sim, h, level),
  });
};

function resolveHanxinR(sim: MatchSimulation, hero: Hero, level: number): void {
  const center = { x: hero.pos.x, z: hero.pos.z };
  flash(sim, hero, 'hanxin_r', center, 5, '#66e0ff');
  let heroKill = false;
  for (const t of sim.enemiesInRadius(hero.team as Team, center, 5)) {
    if (!t.alive) continue;
    const wasHero = t.kind === 'hero';
    const low = t.hp / Math.max(1, t.maxHp) < 0.4;
    const res = hit(sim, hero, 3, level, t, { bonus: low ? 1.25 : 1 });
    if (res.killed && wasHero) heroKill = true;
    if (t.alive) sim.applyStatus(t, { kind: 'knockup', duration: 1, sourceId: hero.id, key: 'hanxin_r' });
  }
  if (heroKill && hero.alive) {
    hero.skillCooldowns[0] = 0;
    sim.clearRecast(hero.id);
  }
}

// ===========================================================================
// Caiwenji — 蔡文姬
// ===========================================================================

const caiwenjiQ: Handler = (sim, hero, ctx) => {
  const radius = 6;
  const base = healValue(hero, 0, ctx.level);
  for (const a of sim.getAllyHeroes(hero.team as Team)) {
    if (!a.alive) continue;
    if (distance(a.pos, hero.pos) > radius + a.radius) continue;
    let amt = base;
    if (a.hp / Math.max(1, a.maxHp) < 0.5) amt *= 1.3;
    sim.healUnit(a, amt, hero, {});
    sim.applyStatus(a, { kind: 'speed', duration: 2, value: 0.2, sourceId: hero.id, key: 'caiwenji_q' });
  }
};

const caiwenjiW: Handler = (sim, hero, ctx) => {
  const level = ctx.level;
  const dir = dirOf(hero, ctx);
  const radius = 0.7;
  const hooks: ProjectileHooks = {
    onHit: (proj, target) => {
      hit(sim, hero, 1, level, target);
      if (target.alive) sim.applyStatus(target, { kind: 'stun', duration: 0.75, sourceId: hero.id, key: 'caiwenji_w' });
      const key = `h${target.id}`;
      proj.data = { ...(proj.data ?? {}) };
      const count = Number(proj.data[key] ?? 0) + 1;
      proj.data[key] = count;
      if ((proj.bounceRemaining ?? 0) > 0) {
        const cands = sim
          .enemiesInRadius(hero.team as Team, target.pos, 5.5 + 1.5)
          .filter((u) => {
            if (u.id === target.id || !u.alive) return false;
            if (Number(proj.data?.[`h${u.id}`] ?? 0) >= 2) return false;
            return distance(u.pos, target.pos) <= 5.5 + u.radius;
          });
        if (cands.length > 0) {
          const next = cands[0];
          proj.bounceRemaining = (proj.bounceRemaining ?? 0) - 1;
          proj.homingTargetId = next.id;
          proj.traveled = 0;
          proj.range = 24;
          proj.hitIds = proj.hitIds.filter((id) => id !== next.id);
          return;
        }
      }
      proj.alive = false;
    },
  };
  sim.spawnProjectile({
    sourceId: hero.id,
    team: hero.team as Team,
    skillId: 'caiwenji_w',
    pos: { x: hero.pos.x, z: hero.pos.z },
    dir,
    speed: 15,
    range: 8,
    radius,
    pierce: false,
    color: '#6fe6ff',
    shape: 'note',
    size: 1.0,
    bounceRemaining: 3,
    data: {},
    hooks,
  });
};

const caiwenjiE: Handler = (sim, hero, ctx) => {
  const level = ctx.level;
  const pos = { x: ctx.aim.x, z: ctx.aim.z };
  const heal = healValue(hero, 2, level);
  sim.spawnArea({
    sourceId: hero.id,
    team: hero.team as Team,
    skillId: 'caiwenji_e',
    pos,
    radius: 5,
    color: '#a8ffd0',
    shape: 'field',
    delay: 0.05,
    ticks: 3,
    tickInterval: 1,
    duration: 3.08,
    onTick: (area) => {
      for (const t of sim.enemiesInRadius(hero.team as Team, area.pos, 5)) {
        if (!t.alive) continue;
        hit(sim, hero, 2, level, t);
        if (t.alive) sim.applyStatus(t, { kind: 'slow', duration: 1, value: 0.25, sourceId: hero.id, key: 'caiwenji_e' });
      }
      for (const a of sim.getAllyHeroes(hero.team as Team)) {
        if (!a.alive) continue;
        if (distance(a.pos, area.pos) <= 5 + a.radius) sim.healUnit(a, heal, hero, {});
      }
    },
  });
};

const caiwenjiR: Handler = (sim, hero, ctx) => {
  const level = ctx.level;
  const heal = healValue(hero, 3, level);
  const sh = shieldValue(hero, 3, level);
  flash(sim, hero, 'caiwenji_r', hero.pos, 8, '#b8ffcf', 'heal', 0.5);
  for (const a of sim.getAllyHeroes(hero.team as Team)) {
    if (!a.alive) continue;
    if (distance(a.pos, hero.pos) > 8 + a.radius) continue;
    sim.healUnit(a, heal, hero, {});
    if (sh > 0) sim.addShield(a, sh, 4, hero);
  }
  sim.applyStatus(hero, { kind: 'damageReduction', duration: 4, value: 0.3, sourceId: hero.id, key: 'caiwenji_r' });
};

// ===========================================================================
// Lianpo — 廉颇
// ===========================================================================

const lianpoQ: Handler = (sim, hero, ctx) => {
  const level = ctx.level;
  const dir = dirOf(hero, ctx);
  sim.startDash(hero, {
    skillId: 'lianpo_q',
    to: { x: hero.pos.x + dir.x * 6.5, z: hero.pos.z + dir.z * 6.5 },
    speed: 22,
    color: '#ff9d5c',
    onUpdate: (dash, h) => {
      dashHitAlong(sim, h, dash.hitIds, 1.9, (t) => {
        hit(sim, h, 0, level, t);
        if (t.alive) sim.applyStatus(t, { kind: 'knockup', duration: 0.75, sourceId: h.id, key: 'lianpo_q' });
      });
    },
  });
};

const lianpoW: Handler = (sim, hero, ctx) => {
  const level = ctx.level;
  flash(sim, hero, 'lianpo_w', hero.pos, 4.5, '#ff7a3d');
  for (const t of sim.enemiesInRadius(hero.team as Team, hero.pos, 4.5)) {
    if (!t.alive) continue;
    hit(sim, hero, 1, level, t);
    if (t.alive) sim.applyStatus(t, { kind: 'slow', duration: 2, value: 0.4, sourceId: hero.id, key: 'lianpo_w' });
  }
  const sh = shieldValue(hero, 1, level);
  if (sh > 0) sim.addShield(hero, sh, 3, hero);
};

const lianpoE: Handler = (sim, hero, ctx) => {
  const level = ctx.level;
  const to = { x: ctx.aim.x, z: ctx.aim.z };
  sim.startDash(hero, {
    skillId: 'lianpo_e',
    to,
    speed: 24,
    color: '#ffb36b',
    onArrive: (h) => {
      const center = { x: h.pos.x, z: h.pos.z };
      sim.spawnArea({
        sourceId: h.id,
        team: h.team as Team,
        skillId: 'lianpo_e',
        pos: center,
        radius: 5,
        color: '#ffb36b',
        shape: 'meteor',
        delay: 0.08,
        ticks: 4,
        tickInterval: 1,
        duration: 3.12,
        onTick: (area, tick) => {
          if (tick === 0) {
            for (const t of sim.enemiesInRadius(h.team as Team, area.pos, 5)) {
              if (!t.alive) continue;
              hit(sim, h, 2, level, t);
              if (t.alive) sim.applyStatus(t, { kind: 'knockup', duration: 0.9, sourceId: h.id, key: 'lianpo_e' });
            }
          } else {
            const lavaBase = [60, 80, 100, 120, 140][idx(level, [60, 80, 100, 120, 140])] ?? 60;
            const lava = lavaBase + 0.2 * h.stats.attackDamage;
            for (const t of sim.enemiesInRadius(h.team as Team, area.pos, 5)) {
              if (!t.alive) continue;
              sim.dealDamage(h, t, lava, { damageType: 'magic', isSkill: true, skillId: 'lianpo_e' });
              if (t.alive) sim.applyStatus(t, { kind: 'slow', duration: 1, value: 0.3, sourceId: h.id, key: 'lianpo_e' });
            }
          }
        },
      });
    },
  });
};

const lianpoR: Handler = (sim, hero, ctx) => {
  sim.startChannel(hero, {
    skillId: 'lianpo_r',
    slot: 3,
    aim: { x: hero.pos.x, z: hero.pos.z },
    duration: 1.8,
    tickInterval: 0.6,
    ticks: 3,
    data: { level: ctx.level },
  });
};

// ===========================================================================
// Li Bai — 李白
// ===========================================================================

const libaiQ: Handler = (sim, hero, ctx) => {
  const level = ctx.level;
  if (ctx.recast) {
    const origin = { x: ctx.recast.origin.x, z: ctx.recast.origin.z };
    if (distance(hero.pos, origin) < 0.1) return;
    sim.startDash(hero, {
      skillId: 'libai_q',
      to: origin,
      speed: 26,
      color: '#8fe8ff',
      ignoreCollision: true,
    });
    return;
  }
  const dir = dirOf(hero, ctx);
  const origin = { x: hero.pos.x, z: hero.pos.z };
  sim.setRecast(hero, 0, 'libai_q', origin, 3);
  let hits = 0;
  sim.startDash(hero, {
    skillId: 'libai_q',
    to: { x: hero.pos.x + dir.x * 5.5, z: hero.pos.z + dir.z * 5.5 },
    speed: 26,
    color: '#8fe8ff',
    onUpdate: (dash, h) => {
      dashHitAlong(sim, h, dash.hitIds, 1.9, (t) => {
        hit(sim, h, 0, level, t);
        if (t.alive) sim.applyStatus(t, { kind: 'stun', duration: 0.5, sourceId: h.id, key: 'libai_q' });
        if (hits === 0) sim.gainLibaiStacks(h, 1);
        hits++;
      });
    },
  });
};

const libaiW: Handler = (sim, hero, ctx) => {
  const level = ctx.level;
  const center = { x: hero.pos.x, z: hero.pos.z };
  const radius = 4.5;
  sim.applyStatus(hero, { kind: 'untargetable', duration: 0.6, sourceId: hero.id, key: 'libai_w' });
  flash(sim, hero, 'libai_w', center, radius, '#c8f4ff', 'ring');
  let hits = 0;
  for (const t of sim.enemiesInRadius(hero.team as Team, center, radius)) {
    if (!t.alive) continue;
    hit(sim, hero, 1, level, t);
    hits++;
    if (t.alive) sim.applyStatus(t, { kind: 'slow', duration: 1.5, value: 0.5, sourceId: hero.id, key: 'libai_w' });
  }
  if (hits > 0) sim.gainLibaiStacks(hero, 1);
  // Lingering sword array: ticks once per second for 2 seconds.
  const tickDmg = [60, 80, 100, 120, 140][idx(level, [60, 80, 100, 120, 140])] ?? 60;
  sim.spawnArea({
    sourceId: hero.id,
    team: hero.team as Team,
    skillId: 'libai_w',
    pos: center,
    radius,
    color: '#c8f4ff',
    shape: 'field',
    delay: 1.0,
    ticks: 2,
    tickInterval: 1,
    duration: 2.08,
    onTick: (area) => {
      const dmg = tickDmg + 0.25 * hero.stats.attackDamage;
      for (const t of sim.enemiesInRadius(hero.team as Team, area.pos, radius)) {
        if (!t.alive) continue;
        sim.dealDamage(hero, t, dmg, { damageType: 'physical', isSkill: true, skillId: 'libai_w' });
      }
    },
  });
};

const libaiE: Handler = (sim, hero, ctx) => {
  sim.healUnit(hero, healValue(hero, 2, ctx.level), hero, {});
  sim.applyStatus(hero, { kind: 'attackSpeed', duration: 3, value: 0.2, sourceId: hero.id, key: 'libai_e' });
  sim.gainLibaiStacks(hero, 2);
};

const libaiR: Handler = (sim, hero, ctx) => {
  const level = ctx.level;
  const pos = { x: ctx.aim.x, z: ctx.aim.z };
  // Consume all 4 sword-qi stacks at cast time.
  hero.passiveStacks = 0;
  sim.computeHeroStats(hero);
  const area = sim.spawnArea({
    sourceId: hero.id,
    team: hero.team as Team,
    skillId: 'libai_r',
    pos,
    radius: 5,
    color: '#e8fbff',
    shape: 'storm',
    delay: 0.2,
    ticks: 5,
    tickInterval: 0.2,
    duration: 1.25,
  });
  sim.applyStatus(hero, { kind: 'untargetable', duration: 1.25, sourceId: hero.id, key: 'libai_r' });
  sim.startChannel(hero, {
    skillId: 'libai_r',
    slot: 3,
    aim: pos,
    duration: 1.1,
    tickInterval: 0.2,
    ticks: 5,
    data: { level, areaId: area.id, radius: 5 },
  });
};

// ===========================================================================
// Diaochan — 貂蝉
// ===========================================================================

const diaochanQ: Handler = (sim, hero, ctx) => {
  const level = ctx.level;
  const dir = dirOf(hero, ctx);
  const start = { x: hero.pos.x, z: hero.pos.z };
  let bloomed = false;
  const bloom = (): void => {
    if (bloomed) return;
    bloomed = true;
    const center = { x: start.x + dir.x * 5, z: start.z + dir.z * 5 };
    const bBase = [80, 110, 140, 170, 200][idx(level, [80, 110, 140, 170, 200])] ?? 80;
    const bDmg = bBase + 0.3 * hero.stats.abilityPower;
    sim.spawnArea({
      sourceId: hero.id,
      team: hero.team as Team,
      skillId: 'diaochan_q',
      pos: center,
      radius: 3,
      color: '#ff8fbf',
      shape: 'petal',
      delay: 0.03,
      ticks: 1,
      tickInterval: 1,
      duration: 0.35,
      onTick: (area) => {
        for (const t of sim.enemiesInRadius(hero.team as Team, area.pos, 3)) {
          if (!t.alive) continue;
          sim.dealDamage(hero, t, bDmg, { damageType: 'magic', isSkill: true, skillId: 'diaochan_q' });
        }
      },
    });
  };
  sim.spawnProjectile({
    sourceId: hero.id,
    team: hero.team as Team,
    skillId: 'diaochan_q',
    pos: start,
    dir,
    speed: 18,
    range: 8,
    radius: 0.8,
    pierce: true,
    color: '#ff8fbf',
    shape: 'petal',
    size: 1.05,
    hooks: {
      onHit: (_proj, target) => {
        hit(sim, hero, 0, level, target);
      },
      onUpdate: (proj, _prev, traveled) => {
        if (!bloomed && traveled >= 5) bloom();
        void proj;
      },
      onExpire: () => {
        bloom();
      },
    },
  });
};

const diaochanW: Handler = (sim, hero, ctx) => {
  const level = ctx.level;
  if (ctx.recast) {
    const origin = { x: ctx.recast.origin.x, z: ctx.recast.origin.z };
    if (distance(hero.pos, origin) < 0.1) return;
    sim.startDash(hero, {
      skillId: 'diaochan_w',
      to: origin,
      speed: 24,
      color: '#ffb3d6',
      ignoreCollision: true,
    });
    return;
  }
  const dir = dirOf(hero, ctx);
  sim.setRecast(hero, 1, 'diaochan_w', { x: hero.pos.x, z: hero.pos.z }, 3);
  sim.startDash(hero, {
    skillId: 'diaochan_w',
    to: { x: hero.pos.x + dir.x * 5.5, z: hero.pos.z + dir.z * 5.5 },
    speed: 24,
    color: '#ffb3d6',
    onUpdate: (dash, h) => {
      dashHitAlong(sim, h, dash.hitIds, 1.9, (t) => {
        hit(sim, h, 1, level, t);
      });
    },
  });
};

const diaochanE: Handler = (sim, hero, ctx) => {
  const level = ctx.level;
  const pos = { x: ctx.aim.x, z: ctx.aim.z };
  sim.spawnArea({
    sourceId: hero.id,
    team: hero.team as Team,
    skillId: 'diaochan_e',
    pos,
    radius: 5,
    color: '#ff6fae',
    shape: 'petal',
    delay: 0.05,
    ticks: 4,
    tickInterval: 1,
    duration: 4.08,
    onTick: (area) => {
      const base = [70, 100, 130, 160, 190][idx(level, [70, 100, 130, 160, 190])] ?? 70;
      const dmg = base + 0.25 * hero.stats.abilityPower;
      for (const t of sim.enemiesInRadius(hero.team as Team, area.pos, 5)) {
        if (!t.alive) continue;
        sim.dealDamage(hero, t, dmg, { damageType: 'magic', isSkill: true, skillId: 'diaochan_e' });
        if (t.alive) sim.applyStatus(t, { kind: 'slow', duration: 1, value: 0.3, sourceId: hero.id, key: 'diaochan_e' });
      }
      // Self buff while standing inside the flower field.
      if (hero.alive && distance(hero.pos, area.pos) <= 5 + hero.radius) {
        sim.applyStatus(hero, {
          kind: 'cooldownBuff',
          duration: 0.2,
          value: 0.15,
          sourceId: hero.id,
          key: 'diaochan_e_cdr',
          data: { type: 'cdr' },
        });
        sim.applyStatus(hero, { kind: 'speed', duration: 0.2, value: 0.1, sourceId: hero.id, key: 'diaochan_e_ms' });
      }
    },
  });
  // Immediate buff if cast under her own feet.
  if (distance(hero.pos, pos) <= 5 + hero.radius) {
    sim.applyStatus(hero, {
      kind: 'cooldownBuff',
      duration: 0.2,
      value: 0.15,
      sourceId: hero.id,
      key: 'diaochan_e_cdr',
      data: { type: 'cdr' },
    });
    sim.applyStatus(hero, { kind: 'speed', duration: 0.2, value: 0.1, sourceId: hero.id, key: 'diaochan_e_ms' });
  }
};

const diaochanR: Handler = (sim, hero, ctx) => {
  const level = ctx.level;
  const center = { x: hero.pos.x, z: hero.pos.z };
  const radius = 6;
  const def = defOf(hero, 3);
  const ap = hero.stats.abilityPower;
  const direct = (def.baseDamage?.[idx(level, def.baseDamage)] ?? 250) + 0.8 * ap;
  flash(sim, hero, 'diaochan_r', center, radius, '#ffe7f2', 'ring', 0.45);
  for (const t of sim.enemiesInRadius(hero.team as Team, center, radius)) {
    if (!t.alive) continue;
    sim.dealDamage(hero, t, direct, { damageType: 'magic', isSkill: true, skillId: 'diaochan_r' });
  }
  // Detonate every remaining flower mark on enemies within the ring.
  for (const t of sim.enemiesInRadius(hero.team as Team, center, radius)) {
    if (!t.alive) continue;
    const mark = t.statuses.find((s) => s.kind === 'mark' && s.sourceId === hero.id);
    if (!mark) continue;
    const stacks = Math.max(1, mark.stacks);
    t.statuses = t.statuses.filter((s) => s !== mark);
    const per = [40, 60, 80][idx(level, [40, 60, 80])] ?? 40;
    sim.dealDamage(hero, t, per * stacks + 0.15 * ap * stacks, {
      damageType: 'true',
      isSkill: true,
      skillId: 'diaochan_r',
      noOnHit: true,
    });
  }
  sim.applyStatus(hero, {
    kind: 'cooldownBuff',
    duration: 4,
    value: 0.3,
    sourceId: hero.id,
    key: 'diaochan_r_rate',
    data: { type: 'rate' },
  });
};

// ===========================================================================
// Wukong — 孙悟空
// ===========================================================================

const wukongQ: Handler = (sim, hero, ctx) => {
  const sh = shieldValue(hero, 0, ctx.level);
  if (sh > 0) sim.addShield(hero, sh, 3, hero);
  sim.applyStatus(hero, { kind: 'speed', duration: 2, value: 0.2, sourceId: hero.id, key: 'wukong_q' });
};

const wukongW: Handler = (sim, hero, ctx) => {
  const level = ctx.level;
  const dir = dirOf(hero, ctx);
  sim.startDash(hero, {
    skillId: 'wukong_w',
    to: { x: hero.pos.x + dir.x * 6, z: hero.pos.z + dir.z * 6 },
    speed: 26,
    color: '#ffe7a8',
    onUpdate: (dash, h) => {
      dashHitAlong(sim, h, dash.hitIds, 1.9, (t) => {
        hit(sim, h, 1, level, t);
      });
    },
  });
};

const wukongE: Handler = (sim, hero, ctx) => {
  const level = ctx.level;
  flash(sim, hero, 'wukong_e', hero.pos, 4.5, '#ffb347');
  for (const t of sim.enemiesInRadius(hero.team as Team, hero.pos, 4.5)) {
    if (!t.alive) continue;
    hit(sim, hero, 2, level, t);
    if (t.alive) sim.applyStatus(t, { kind: 'knockup', duration: 0.75, sourceId: hero.id, key: 'wukong_e' });
  }
};

const wukongR: Handler = (sim, hero, ctx) => {
  const level = ctx.level;
  const to = { x: ctx.aim.x, z: ctx.aim.z };
  sim.startDash(hero, {
    skillId: 'wukong_r',
    to,
    speed: 26,
    color: '#ffcf6b',
    onArrive: (h) => {
      const center = { x: h.pos.x, z: h.pos.z };
      flash(sim, h, 'wukong_r', center, 5.5, '#ffcf6b');
      for (const t of sim.enemiesInRadius(h.team as Team, center, 5.5)) {
        if (!t.alive) continue;
        hit(sim, h, 3, level, t);
        if (t.alive) sim.applyStatus(t, { kind: 'knockup', duration: 1, sourceId: h.id, key: 'wukong_r' });
      }
      sim.applyStatus(h, { kind: 'attackSpeed', duration: 3, value: 0.3, sourceId: h.id, key: 'wukong_r' });
      sim.applyStatus(h, { kind: 'speed', duration: 3, value: 0.2, sourceId: h.id, key: 'wukong_r' });
    },
  });
};

// ===========================================================================
// Luban No.7 — 鲁班七号
// ===========================================================================

const lubanQ: Handler = (sim, hero, ctx) => {
  const level = ctx.level;
  const pos = { x: ctx.aim.x, z: ctx.aim.z };
  sim.spawnArea({
    sourceId: hero.id,
    team: hero.team as Team,
    skillId: 'luban_q',
    pos,
    radius: 3.5,
    color: '#ffb347',
    shape: 'meteor',
    delay: 0.35,
    ticks: 1,
    tickInterval: 1,
    duration: 0.62,
    onTick: (area) => {
      for (const t of sim.enemiesInRadius(hero.team as Team, area.pos, 3.5)) {
        if (!t.alive) continue;
        const center = distance(t.pos, area.pos) <= 1.75;
        hit(sim, hero, 0, level, t, { bonus: center ? 1.25 : 1 });
        if (t.alive) sim.applyStatus(t, { kind: 'slow', duration: 2, value: 0.35, sourceId: hero.id, key: 'luban_q' });
      }
      sim.emitSfx('explosion', area.pos, 0.5);
    },
  });
};

const lubanW: Handler = (sim, hero, ctx) => {
  const level = ctx.level;
  const dir = dirOf(hero, ctx);
  sim.spawnProjectile({
    sourceId: hero.id,
    team: hero.team as Team,
    skillId: 'luban_w',
    pos: { x: hero.pos.x, z: hero.pos.z },
    dir,
    speed: 20,
    range: 11,
    radius: 0.8,
    pierce: true,
    color: '#ff7a3d',
    shape: 'rocket',
    size: 1.15,
    data: {},
    hooks: {
      onHit: (proj, target) => {
        hit(sim, hero, 1, level, target);
        if (target.kind === 'hero' && !proj.data?.heroHit) {
          proj.data = { ...(proj.data ?? {}), heroHit: 1 };
          hero.skillCooldowns[1] = Math.max(0, hero.skillCooldowns[1] - 1);
          hero.mp = Math.min(hero.maxMp, hero.mp + 30);
        }
      },
    },
  });
};

const lubanE: Handler = (sim, hero, ctx) => {
  const level = ctx.level;
  const dir = dirOf(hero, ctx);
  sim.startChannel(hero, {
    skillId: 'luban_e',
    slot: 2,
    aim: { x: hero.pos.x + dir.x * 7.5, z: hero.pos.z + dir.z * 7.5 },
    duration: 2.0,
    tickInterval: 0.25,
    ticks: 8,
    data: {
      level,
      dirX: dir.x,
      dirZ: dir.z,
      halfCos: Math.cos(0.62),
      range: 7.5,
    },
  });
  sim.applyStatus(hero, { kind: 'slow', duration: 2.08, value: 0.3, sourceId: hero.id, key: 'luban_e_self' });
};

const lubanR: Handler = (sim, hero, ctx) => {
  const level = ctx.level;
  const pos = { x: ctx.aim.x, z: ctx.aim.z };
  sim.spawnArea({
    sourceId: hero.id,
    team: hero.team as Team,
    skillId: 'luban_r',
    pos,
    radius: 7,
    color: '#ff6b3d',
    shape: 'airstrike',
    delay: 0.6,
    ticks: 4,
    tickInterval: 1,
    duration: 4.0,
    onTick: (area) => {
      for (const t of sim.enemiesInRadius(hero.team as Team, area.pos, 7)) {
        if (!t.alive) continue;
        hit(sim, hero, 3, level, t);
        if (t.alive) sim.applyStatus(t, { kind: 'slow', duration: 1, value: 0.25, sourceId: hero.id, key: 'luban_r' });
      }
    },
  });
};

// ===========================================================================
// Dispatch
// ===========================================================================

const SKILL_HANDLERS: Record<string, Handler> = {
  arthur_q: arthurQ,
  arthur_w: arthurW,
  arthur_e: arthurE,
  arthur_r: arthurR,
  houyi_q: houyiQ,
  houyi_w: houyiW,
  houyi_e: houyiE,
  houyi_r: houyiR,
  daji_q: dajiQ,
  daji_w: dajiW,
  daji_e: dajiE,
  daji_r: dajiR,
  hanxin_q: hanxinQ,
  hanxin_w: hanxinW,
  hanxin_e: hanxinE,
  hanxin_r: hanxinR,
  caiwenji_q: caiwenjiQ,
  caiwenji_w: caiwenjiW,
  caiwenji_e: caiwenjiE,
  caiwenji_r: caiwenjiR,
  lianpo_q: lianpoQ,
  lianpo_w: lianpoW,
  lianpo_e: lianpoE,
  lianpo_r: lianpoR,
  libai_q: libaiQ,
  libai_w: libaiW,
  libai_e: libaiE,
  libai_r: libaiR,
  diaochan_q: diaochanQ,
  diaochan_w: diaochanW,
  diaochan_e: diaochanE,
  diaochan_r: diaochanR,
  wukong_q: wukongQ,
  wukong_w: wukongW,
  wukong_e: wukongE,
  wukong_r: wukongR,
  luban_q: lubanQ,
  luban_w: lubanW,
  luban_e: lubanE,
  luban_r: lubanR,
};

export function executeSkill(sim: MatchSimulation, hero: Hero, ctx: SkillCastContext): void {
  const def = defOf(hero, ctx.slot);
  const handler = SKILL_HANDLERS[def.id];
  if (handler) handler(sim, hero, ctx);
}

// ---------------------------------------------------------------------------
// Channel ticks & cleanup
// ---------------------------------------------------------------------------

function channelLevel(ch: ChannelState): number {
  const lvl = ch.data?.level;
  return typeof lvl === 'number' ? Math.max(1, Math.min(5, Math.floor(lvl))) : 1;
}

export function tickChannel(sim: MatchSimulation, hero: Hero, ch: ChannelState, tickIndex: number): void {
  const level = channelLevel(ch);
  const total = sim.getChannelTotalTicks(ch);
  switch (ch.skillId) {
    case 'daji_r': {
      for (const t of sim.enemiesInRadius(hero.team as Team, ch.aim, 5)) {
        if (!t.alive) continue;
        hit(sim, hero, 3, level, t);
      }
      break;
    }
    case 'hanxin_e': {
      flash(sim, hero, 'hanxin_e', hero.pos, 4.5, '#d6f4ff', 'circle', 0.3);
      for (const t of sim.enemiesInRadius(hero.team as Team, hero.pos, 4.5)) {
        if (!t.alive) continue;
        hit(sim, hero, 2, level, t);
        if (tickIndex >= total - 1 && t.alive) {
          sim.applyStatus(t, { kind: 'knockup', duration: 0.75, sourceId: hero.id, key: 'hanxin_e' });
        }
      }
      break;
    }
    case 'lianpo_r': {
      const last = tickIndex >= total - 1;
      const radius = last ? 7 : 6;
      flash(sim, hero, 'lianpo_r', hero.pos, radius, '#ffd77a', 'ring', 0.5);
      for (const t of sim.enemiesInRadius(hero.team as Team, hero.pos, radius)) {
        if (!t.alive) continue;
        hit(sim, hero, 3, level, t);
        if (t.alive) sim.applyStatus(t, { kind: 'knockup', duration: last ? 1.0 : 0.5, sourceId: hero.id, key: 'lianpo_r' });
      }
      break;
    }
    case 'libai_r': {
      for (const t of sim.enemiesInRadius(hero.team as Team, ch.aim, 5)) {
        if (!t.alive) continue;
        hit(sim, hero, 3, level, t);
      }
      break;
    }
    case 'luban_e': {
      const dirX = typeof ch.data?.dirX === 'number' ? ch.data.dirX : Math.cos(hero.facing);
      const dirZ = typeof ch.data?.dirZ === 'number' ? ch.data.dirZ : Math.sin(hero.facing);
      const halfCos = typeof ch.data?.halfCos === 'number' ? ch.data.halfCos : Math.cos(0.62);
      const range = typeof ch.data?.range === 'number' ? ch.data.range : 7.5;
      const base = [35, 45, 55, 65, 75][idx(level, [35, 45, 55, 65, 75])] ?? 35;
      const dmg = base + 0.2 * hero.stats.attackDamage;
      const targets = sim.enemiesInCone(hero.team as Team, hero.pos, { x: dirX, z: dirZ }, range, halfCos);
      for (const t of targets) {
        if (!t.alive) continue;
        sim.dealDamage(hero, t, dmg, { damageType: 'physical', isSkill: true, skillId: 'luban_e' });
      }
      flash(sim, hero, 'luban_e', { x: hero.pos.x + dirX * 3.5, z: hero.pos.z + dirZ * 3.5 }, 2.6, '#ffd77a', 'circle', 0.22);
      break;
    }
    default:
      break;
  }
}

export function endChannel(sim: MatchSimulation, hero: Hero, ch: ChannelState, _interrupted: boolean): void {
  const areaId = ch.data?.areaId;
  if (typeof areaId === 'number') sim.removeArea(areaId);
  if (ch.skillId === 'luban_e') {
    let removed = false;
    const before = hero.statuses.length;
    hero.statuses = hero.statuses.filter((s) => !(s.kind === 'slow' && s.data?.key === 'luban_e_self'));
    if (hero.statuses.length !== before) removed = true;
    if (removed && hero.alive) sim.computeHeroStats(hero);
  }
  if (!hero.dash) {
    hero.castSlot = null;
    hero.castAim = null;
  }
  void sim;
}

export { flash as spawnFlashArea };
