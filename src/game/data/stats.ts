import type { StatBlock, Stats } from '../sim/types';

export const ZERO_STATS: Stats = {
  maxHp: 0,
  maxMp: 0,
  hpRegen: 0,
  mpRegen: 0,
  attackDamage: 0,
  abilityPower: 0,
  armor: 0,
  magicResist: 0,
  attackSpeed: 0,
  moveSpeed: 0,
  attackRange: 0,
  critChance: 0,
  critDamage: 1.5,
  cooldownReduction: 0,
  lifesteal: 0,
  armorPen: 0,
  magicPen: 0,
  tenacity: 0,
  damageDealtPct: 0,
  damageTakenPct: 0,
  healPower: 0,
  shieldPower: 0,
  goldPerSec: 0,
  xpBonus: 0,
};

export function makeStats(partial: StatBlock = {}): Stats {
  return { ...ZERO_STATS, ...partial };
}

/** Growth blocks default to zero (including critDamage, which is a multiplier). */
export function makeGrowth(partial: StatBlock = {}): Stats {
  return { ...ZERO_STATS, critDamage: 0, ...partial };
}

export function addStats(base: Stats, bonus: StatBlock | undefined, multiplier = 1): Stats {
  if (!bonus) return { ...base };
  const out = { ...base };
  for (const key of Object.keys(bonus) as (keyof Stats)[]) {
    const value = bonus[key];
    if (typeof value === 'number') out[key] += value * multiplier;
  }
  return out;
}

export function sumStats(...blocks: (StatBlock | undefined)[]): StatBlock {
  const out: StatBlock = {};
  for (const block of blocks) {
    if (!block) continue;
    for (const key of Object.keys(block) as (keyof Stats)[]) {
      const value = block[key];
      if (typeof value === 'number') out[key] = (out[key] ?? 0) + value;
    }
  }
  return out;
}

export function scaleStats(block: StatBlock, multiplier: number): StatBlock {
  const out: StatBlock = {};
  for (const key of Object.keys(block) as (keyof Stats)[]) {
    const value = block[key];
    if (typeof value === 'number') out[key] = value * multiplier;
  }
  return out;
}

export function cloneStats(stats: Stats): Stats {
  return { ...stats };
}
