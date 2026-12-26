import { ITEMS, getItemSellValue } from '../data/items';
import type { Hero, ItemId, StatBlock } from './types';

/** Numerical tuning for item passives (description strings live in data/items.ts). */
export const ITEM_PASSIVE = {
  // 泣血之刃
  lifestealAppliesToSkills: true,
  // 破军
  siegeHpThreshold: 0.5,
  siegeBonus: 0.2,
  // 回响之杖
  echoRadius: 3,
  echoApRatio: 0.08,
  echoInternalCooldown: 0.6,
  // 博学者之怒
  rabadonApMultiplier: 1.25,
  // 霸者重装
  warmogOutOfCombatDelay: 3,
  warmogRegenPct: 0.01,
  // 贤者的庇护
  guardianAngelRevivePct: 0.4,
  guardianAngelCooldown: 180,
  // 名刀·司命
  bladeOfExileCooldown: 120,
  bladeOfExileInvulnerable: 1.0,
  bladeOfExileHp: 1,
  // 闪电匕首
  lightningEvery: 3,
  lightningBase: 80,
  lightningAdRatio: 0.3,
  lightningRadius: 5,
  lightningMaxTargets: 3,
  // 近卫荣耀
  guardianAuraRadius: 8,
  guardianAuraArmor: 20,
  guardianAuraMagicResist: 20,
} as const;

export const MAX_ITEMS = 6;

export function hasItem(hero: Hero, itemId: ItemId): boolean {
  return hero.items.includes(itemId);
}

export function itemCount(hero: Hero): number {
  let n = 0;
  for (const it of hero.items) if (it) n++;
  return n;
}

export function firstEmptySlot(hero: Hero): number {
  for (let i = 0; i < hero.items.length; i++) {
    if (!hero.items[i]) return i;
  }
  return -1;
}

/** Sum of the stat blocks of every item currently held by the hero. */
export function collectItemStats(hero: Hero): StatBlock {
  const out: StatBlock = {};
  for (const id of hero.items) {
    if (!id) continue;
    const stats = ITEMS[id].stats;
    for (const key of Object.keys(stats) as (keyof StatBlock)[]) {
      const value = stats[key];
      if (typeof value === 'number') out[key] = (out[key] ?? 0) + value;
    }
  }
  return out;
}

export function sellValue(itemId: ItemId): number {
  return getItemSellValue(itemId);
}
