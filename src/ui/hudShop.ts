import { ROLE_INFO } from '../game/data/constants';
import { HEROES } from '../game/data/heroes';
import { ITEM_LIST, ITEMS, getItemSellValue } from '../game/data/items';
import type { HeroSnapshot, ItemDef, ItemId, MatchSnapshot } from '../game/sim/types';
import { ICONS, cornerOrbs, heroAva, itemEmblem, sealIcon } from './art';
import { SHOP_TAB_ICONS, gameIconSvg } from './gameIcons';
import { esc, fmtNum } from './helpers';
import { tierName } from './tooltips';
import type { HudScreen } from './hud';
import type { UIHost } from './types';

export type ShopCategory = 'all' | 'attack' | 'magic' | 'defense' | 'boots';

const CATEGORIES: { id: ShopCategory; label: string; hint: string }[] = [
  { id: 'all', label: '全部', hint: '全部 24 件装备' },
  { id: 'attack', label: '攻击', hint: '普攻、暴击、吸血与穿透' },
  { id: 'magic', label: '法术', hint: '法术强度、法力与法穿' },
  { id: 'defense', label: '防御', hint: '生命、双抗与保命装' },
  { id: 'boots', label: '移动', hint: '提升移动速度' },
];

function itemCategory(item: ItemDef): Exclude<ShopCategory, 'all'> {
  if (item.tags.includes('boots')) return 'boots';
  if (item.tags.includes('magic')) return 'magic';
  if (item.tags.includes('defense')) return 'defense';
  return 'attack';
}

function playerHeroOf(snapshot: MatchSnapshot | null): HeroSnapshot | null {
  if (!snapshot) return null;
  return (
    snapshot.heroes.find((h) => h.id === snapshot.playerEntityId) ?? snapshot.heroes.find((h) => h.isPlayer) ?? snapshot.heroes[0] ?? null
  );
}

/**
 * In-match item shop (toggled with P / Esc / HUD 商店 button).
 * 24 items with category tabs, affordability / owned states, passives and a
 * 6-slot sell panel. Purchases are delegated to `options.onBuyItem`, sales to
 * `options.onSellItem`; the panel re-renders from the next `updateHud` call.
 */
export class ShopPanel {
  readonly el: HTMLElement;
  private openFlag = false;
  private category: ShopCategory = 'all';
  private sig = '';
  private gridEl!: HTMLElement;
  private tabsEl!: HTMLElement;
  private ownedEl!: HTMLElement;
  private ownedCountEl!: HTMLElement;
  private heroEl!: HTMLElement;
  private goldEl!: HTMLElement;
  private recoEl!: HTMLElement;
  private panelEl!: HTMLElement;
  private counts = new Map<ShopCategory, number>();

  constructor(
    private readonly host: UIHost,
    private readonly hud: HudScreen,
  ) {
    for (const c of CATEGORIES) {
      this.counts.set(
        c.id,
        c.id === 'all' ? ITEM_LIST.length : ITEM_LIST.filter((it) => itemCategory(it) === c.id).length,
      );
    }
    this.el = document.createElement('div');
    this.el.className = 'hud-overlay shop-layer';
    this.el.hidden = true;
    this.el.innerHTML = `
      <div class="hud-overlay__backdrop" data-shop-close></div>
      <div class="shop-panel glass-panel" role="dialog" aria-modal="true" aria-label="峡谷商店" tabindex="-1">
        ${cornerOrbs('pn-corners--bright')}
        <header class="shop-head">
          <div class="shop-head__title">
            ${sealIcon('bag', 'seal--sm seal--gold')}
            <div><span class="modal-kicker">ARMORY · 装备商店</span><h2>峡谷商店</h2></div>
          </div>
          <div class="shop-head__meta">
            <div class="shop-head__hero" data-shop-hero></div>
            <div class="shop-head__gold" data-tip="gold-info">
              <span class="coin">${ICONS.coin}</span>
              <div><em>当前金币</em><b data-shop-gold>0</b></div>
            </div>
            <button type="button" class="modal-close" data-shop-close aria-label="关闭商店">${ICONS.close}</button>
          </div>
        </header>
        <div class="shop-tabs" role="tablist" aria-label="装备分类" data-shop-tabs></div>
        <div class="shop-body">
          <div class="shop-grid-wrap">
            <div class="shop-grid" data-shop-grid></div>
          </div>
          <aside class="shop-owned" aria-label="已购装备">
            <header class="shop-owned__head">
              <div><h3>已购装备</h3><em>INVENTORY</em></div>
              <span data-shop-owned-count>0 / 6</span>
            </header>
            <div class="shop-owned__list" data-shop-owned></div>
            <p class="shop-owned__hint">出售装备返还 <b>60%</b> 金币；每个英雄最多携带 6 件装备。</p>
          </aside>
        </div>
        <footer class="shop-foot">
          <span class="shop-foot__keys"><kbd class="kbd">P</kbd><kbd class="kbd">Esc</kbd> 关闭商店 · 点击装备卡片购买</span>
          <span class="shop-foot__reco">推荐出装：<b data-shop-reco>—</b></span>
        </footer>
      </div>
    `;
    this.panelEl = this.el.querySelector<HTMLElement>('.shop-panel') as HTMLElement;
    this.gridEl = this.el.querySelector<HTMLElement>('[data-shop-grid]') as HTMLElement;
    this.tabsEl = this.el.querySelector<HTMLElement>('[data-shop-tabs]') as HTMLElement;
    this.ownedEl = this.el.querySelector<HTMLElement>('[data-shop-owned]') as HTMLElement;
    this.ownedCountEl = this.el.querySelector<HTMLElement>('[data-shop-owned-count]') as HTMLElement;
    this.heroEl = this.el.querySelector<HTMLElement>('[data-shop-hero]') as HTMLElement;
    this.goldEl = this.el.querySelector<HTMLElement>('[data-shop-gold]') as HTMLElement;
    this.recoEl = this.el.querySelector<HTMLElement>('[data-shop-reco]') as HTMLElement;
    this.el.addEventListener('click', this.onClick);
  }

  isOpen(): boolean {
    return this.openFlag;
  }

  open(): void {
    this.openFlag = true;
    this.el.hidden = false;
    this.sig = '';
    this.refresh(this.hud.snapshot ?? this.host.getSnapshot());
    this.panelEl.focus({ preventScroll: true });
  }

  close(): void {
    this.openFlag = false;
    this.el.hidden = true;
  }

  /** Render from the latest snapshot (memoised while nothing relevant changed). */
  refresh(snapshot: MatchSnapshot | null): void {
    if (!this.openFlag) return;
    const hero = playerHeroOf(snapshot);
    const sig = hero
      ? [this.category, hero.id, hero.heroId, hero.level, hero.gold, hero.items.join(','), hero.kills, hero.deaths, hero.assists].join('|')
      : `none|${this.category}`;
    if (sig === this.sig) return;
    this.sig = sig;
    this.render(hero);
  }

  private stateOf(hero: HeroSnapshot, item: ItemDef): 'owned' | 'full' | 'poor' | 'ok' {
    const owned = hero.items.includes(item.id);
    if (owned) return 'owned';
    if (hero.items.filter(Boolean).length >= 6) return 'full';
    if (hero.gold < item.cost) return 'poor';
    return 'ok';
  }

  private render(hero: HeroSnapshot | null): void {
    // Tabs (always)
    this.tabsEl.innerHTML = CATEGORIES.map((c) => {
      const active = c.id === this.category;
      return `<button type="button" role="tab" aria-selected="${active}" class="shop-tab ${active ? 'is-active' : ''}" data-shop-tab="${c.id}">
        <span class="shop-tab__glyph">${gameIconSvg(SHOP_TAB_ICONS[c.id])}</span><span class="shop-tab__label">${c.label}</span><em class="shop-tab__count">${this.counts.get(c.id) ?? 0}</em>
      </button>`;
    }).join('');

    if (!hero) {
      this.heroEl.innerHTML = '';
      this.goldEl.textContent = '0';
      this.gridEl.innerHTML = `<div class="shop-empty">${ICONS.info}<b>尚未收到对局数据</b><span>对局开始后即可在此购买装备。</span></div>`;
      this.ownedEl.innerHTML = `<div class="shop-owned__empty">— 空 —</div>`;
      this.ownedCountEl.textContent = '0 / 6';
      this.recoEl.textContent = '—';
      return;
    }

    const def = HEROES[hero.heroId];
    this.heroEl.innerHTML = `${heroAva(hero.heroId, 'sm', `ava--team-${hero.team}`)}
      <div><b>${esc(def.name)}</b><em>Lv.${hero.level} · ${ROLE_INFO[hero.role]?.name ?? ''}</em></div>`;
    this.goldEl.textContent = fmtNum(hero.gold);
    this.recoEl.textContent = def.recommendedItems.map((id) => ITEMS[id].name).join(' · ');

    const list = ITEM_LIST.filter((it) => this.category === 'all' || itemCategory(it) === this.category);
    this.gridEl.innerHTML = list
      .map((it) => {
        const state = this.stateOf(hero, it);
        const recommended = def.recommendedItems.includes(it.id);
        const stateText =
          state === 'owned' ? '已拥有' : state === 'full' ? '装备栏已满' : state === 'poor' ? `还差 ${fmtNum(it.cost - hero.gold)}` : '点击购买';
        return `<button type="button" class="shop-card is-${state} ${recommended ? 'is-recommended' : ''}" data-shop-buy="${it.id}" aria-disabled="${state !== 'ok'}" data-tip="shop-item:${it.id}" style="--ec:${it.color}">
          <span class="shop-card__icon">${itemEmblem(it.id, 'emblem--lg')}<span class="shop-card__tier">${tierName(it.tier)}</span></span>
          <span class="shop-card__body">
            <span class="shop-card__top">
              <b class="shop-card__name">${esc(it.name)}</b>
              ${recommended ? '<em class="shop-card__tag shop-card__tag--reco">推荐</em>' : ''}
              ${state === 'owned' ? '<em class="shop-card__tag shop-card__tag--owned">已拥有</em>' : ''}
            </span>
            <span class="shop-card__desc">${esc(it.description)}</span>
            ${it.passive ? `<span class="shop-card__passive"><i>${esc(it.passive.name)}</i>${esc(it.passive.description)}</span>` : ''}
            <span class="shop-card__bottom">
              <span class="shop-card__price">${ICONS.coin}<b>${fmtNum(it.cost)}</b></span>
              <span class="shop-card__state">${stateText}</span>
            </span>
          </span>
        </button>`;
      })
      .join('');

    // Owned / sell list
    const rows: string[] = [];
    hero.items.forEach((id, slot) => {
      if (!id) return;
      const it = ITEMS[id];
      if (!it) return;
      rows.push(`<div class="owned-row" data-tip="shop-equip:${slot}" style="--ec:${it.color}">
        ${itemEmblem(id)}
        <div class="owned-row__info"><b>${esc(it.name)}</b><span>${esc(it.description)}</span></div>
        <div class="owned-row__act">
          <em>+${fmtNum(getItemSellValue(id))}</em>
          <button type="button" class="owned-row__sell" data-shop-sell="${slot}" aria-label="出售 ${esc(it.name)}">出售</button>
        </div>
      </div>`);
    });
    if (rows.length === 0) {
      this.ownedEl.innerHTML = `<div class="shop-owned__empty">${ICONS.bag}<b>还没有装备</b><span>从左侧挑选装备，点击即可购买。</span></div>`;
    } else {
      const ownedCount = hero.items.filter(Boolean).length;
      this.ownedEl.innerHTML = rows.join('') + (ownedCount < 6 ? `<div class="shop-owned__free">剩余 ${6 - ownedCount} 个空位</div>` : '');
    }
    this.ownedCountEl.textContent = `${hero.items.filter(Boolean).length} / 6`;
  }

  private readonly onClick = (ev: MouseEvent): void => {
    const target = ev.target as Element | null;
    if (!target) return;

    if (target.closest('[data-shop-close]')) {
      this.hud.closeShop();
      return;
    }

    const tab = target.closest<HTMLElement>('[data-shop-tab]');
    if (tab) {
      const next = tab.dataset.shopTab as ShopCategory;
      if (next && next !== this.category) {
        this.category = next;
        this.sig = '';
        this.host.options.onUiSound?.('click');
        this.refresh(this.hud.snapshot ?? this.host.getSnapshot());
      }
      return;
    }

    const sellBtn = target.closest<HTMLElement>('[data-shop-sell]');
    if (sellBtn) {
      const slot = Number(sellBtn.dataset.shopSell);
      const snap = this.hud.snapshot ?? this.host.getSnapshot();
      const hero = playerHeroOf(snap);
      if (!hero || !hero.items[slot]) return;
      this.host.options.onUiSound?.('click');
      this.host.sellItem(slot);
      return;
    }

    const card = target.closest<HTMLElement>('[data-shop-buy]');
    if (card) {
      const itemId = card.dataset.shopBuy as ItemId;
      const item = ITEMS[itemId];
      const snap = this.hud.snapshot ?? this.host.getSnapshot();
      const hero = playerHeroOf(snap);
      if (!item || !hero) return;
      const state = this.stateOf(hero, item);
      if (state === 'owned') {
        this.host.options.onUiSound?.('error');
        this.host.showToast(`已拥有「${item.name}」`, 'info');
        this.shake(card);
        return;
      }
      if (state === 'full') {
        this.host.options.onUiSound?.('error');
        this.host.showToast('装备栏已满，请先出售一件装备', 'danger');
        this.shake(card);
        return;
      }
      if (state === 'poor') {
        this.host.options.onUiSound?.('error');
        this.host.showToast(`金币不足，还差 ${fmtNum(item.cost - hero.gold)} 金币`, 'danger');
        this.shake(card);
        return;
      }
      this.host.options.onUiSound?.('click');
      this.host.buyItem(itemId);
    }
  };

  private shake(card: HTMLElement): void {
    card.classList.remove('is-shake');
    // Force reflow so the animation can restart on rapid clicks.
    void card.offsetWidth;
    card.classList.add('is-shake');
    window.setTimeout(() => card.classList.remove('is-shake'), 420);
  }

  destroy(): void {
    this.el.removeEventListener('click', this.onClick);
    this.el.remove();
  }
}
