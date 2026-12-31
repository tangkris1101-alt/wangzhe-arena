import { HEROES } from './heroes';
import { ITEMS } from './items';
import { MAX_ITEMS } from '../sim/items';
import type { HeroId, ItemId } from '../sim/types';

/**
 * Recommended-build helpers shared by the shop panel, the HUD quick-buy
 * button, the auto-buy logic in the simulation and the unit tests.
 *
 * `HEROES[id].recommendedItems` is the single source of truth for the order;
 * this module only derives progress from the hero's current inventory + gold.
 */

export interface RecommendedBuildStep {
  /** 1-based position in the recommended order. */
  order: number;
  itemId: ItemId;
  name: string;
  cost: number;
  /** Already in the hero's inventory. */
  owned: boolean;
  /** First recommended item that is not owned yet (the purchase target). */
  next: boolean;
}

export interface RecommendedBuildState {
  steps: RecommendedBuildStep[];
  /** The next item to buy, or null when the build is complete. */
  nextItem: RecommendedBuildStep | null;
  nextItemId: ItemId | null;
  /** How many of the recommended items the hero already owns. */
  ownedCount: number;
  total: number;
  /** Empty inventory slots (0..6). */
  emptySlots: number;
  /** Every recommended item is owned. */
  complete: boolean;
  /** Inventory is full but the recommended build is not complete. */
  full: boolean;
  /** The next item is affordable and there is room for it. */
  canBuyNext: boolean;
  /** Gold still missing for the next item (0 when affordable or complete). */
  shortfall: number;
}

/**
 * Derive recommended-build progress for a hero.
 *
 * @param heroId  Hero whose recommended build should be evaluated.
 * @param items   Current inventory (`Hero.items` / `HeroSnapshot.items`).
 * @param gold    Current gold (`Hero.gold` / `HeroSnapshot.gold`).
 */
export function recommendedBuildState(
  heroId: HeroId,
  items: readonly (ItemId | null | undefined)[],
  gold: number,
): RecommendedBuildState {
  const owned = new Set<ItemId>();
  let occupied = 0;
  for (const it of items) {
    if (it) {
      owned.add(it);
      occupied++;
    }
  }
  // An omitted/partial inventory is treated as an empty 6-slot bag.
  const emptySlots = Math.max(0, MAX_ITEMS - occupied);

  const seen = new Set<ItemId>();
  const steps: RecommendedBuildStep[] = [];
  for (const raw of HEROES[heroId]?.recommendedItems ?? []) {
    const itemId = raw as ItemId;
    if (seen.has(itemId)) continue;
    const def = ITEMS[itemId];
    if (!def) continue;
    seen.add(itemId);
    steps.push({
      order: steps.length + 1,
      itemId,
      name: def.name,
      cost: def.cost,
      owned: owned.has(itemId),
      next: false,
    });
  }

  let nextItem: RecommendedBuildStep | null = null;
  for (const step of steps) {
    if (!step.owned) {
      step.next = true;
      nextItem = step;
      break;
    }
  }

  const complete = steps.length > 0 && !nextItem;
  const full = !complete && emptySlots <= 0;
  const affordable = !!nextItem && Number.isFinite(gold) && gold + 1e-6 >= nextItem.cost;
  const canBuyNext = !!nextItem && !full && affordable;
  const shortfall = nextItem && !affordable ? Math.max(0, Math.ceil(nextItem.cost - (Number.isFinite(gold) ? gold : 0))) : 0;
  const ownedCount = steps.filter((s) => s.owned).length;

  return {
    steps,
    nextItem,
    nextItemId: nextItem ? nextItem.itemId : null,
    ownedCount,
    total: steps.length,
    emptySlots,
    complete,
    full,
    canBuyNext,
    shortfall,
  };
}
