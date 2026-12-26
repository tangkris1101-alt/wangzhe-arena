import { ARCANA } from '../game/data/arcana';
import { ITEMS, getItemSellValue } from '../game/data/items';
import { arcanaEmblem, itemEmblem } from './art';
import { esc, fmtNum } from './helpers';
import type { ArcanaId, ItemId, TooltipContent } from './types';

export function tierName(tier: 1 | 2 | 3): string {
  return tier === 1 ? '初始' : tier === 2 ? '进阶' : '传说';
}

export interface ItemTooltipOptions {
  kicker?: string;
  footer?: string;
  /** Show sell value in subtitle (equipment slots in the HUD). */
  sell?: boolean;
}

export function buildItemTooltip(itemId: ItemId, opts: ItemTooltipOptions = {}): TooltipContent | null {
  const it = ITEMS[itemId];
  if (!it) return null;
  const passive = it.passive
    ? `<div class="tip-passive"><span class="tip-passive__tag">被动 · ${esc(it.passive.name)}</span>${esc(it.passive.description)}</div>`
    : '';
  return {
    kicker: opts.kicker ?? `装备 · ${tierName(it.tier)}`,
    title: it.name,
    subtitle: `${tierName(it.tier)}装备 · 售价 ${fmtNum(it.cost)} 金币${opts.sell ? ` · 出售返还 ${fmtNum(getItemSellValue(itemId))}` : ''}`,
    accent: it.color,
    iconHtml: itemEmblem(itemId),
    body: `<div>${esc(it.description)}</div>${passive}`,
    footer: opts.footer ?? `售价 ${fmtNum(it.cost)} 金币`,
  };
}

export function buildArcanaTooltip(arcanaId: ArcanaId): TooltipContent | null {
  const a = ARCANA[arcanaId];
  if (!a) return null;
  return {
    kicker: '铭文',
    title: `${a.name}铭文`,
    subtitle: '开局即生效的被动加成',
    accent: a.color,
    iconHtml: arcanaEmblem(arcanaId),
    body: esc(a.description),
    footer: '可在英雄选择中更换铭文',
  };
}
