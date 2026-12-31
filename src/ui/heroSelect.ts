import { ARCANA, ARCANA_IDS } from '../game/data/arcana';
import { DIFFICULTY_INFO, ROLE_INFO, ROLE_ORDER, GAME_VERSION } from '../game/data/constants';
import { HEROES } from '../game/data/heroes';
import { ITEMS } from '../game/data/items';
import type { Difficulty, HeroId, Role } from '../game/sim/types';
import { buildLineup, type Lineup } from '../game/data/lineup';
import type { ArcanaId, MatchConfig } from '../game/sim/types';
import {
  ICONS,
  SKILL_KEYS,
  arcanaEmblem,
  cornerOrbs,
  difficultyPips,
  heroAva,
  heroCrest,
  heroStatBarsHtml,
  icon,
  itemEmblem,
  roleChip,
  roleGlyph,
  sealIcon,
  skillEmblem,
  passiveEmblem,
} from './art';
import { fmtNum, remapSkillKeys } from './helpers';
import type { TooltipContent, UIHost } from './types';

const HERO_ORDER: HeroId[] = ['arthur', 'houyi', 'daji', 'hanxin', 'caiwenji', 'lianpo', 'libai', 'diaochan', 'wukong', 'luban'];
export const DEFAULT_HERO_ID: HeroId = 'houyi';

/**
 * Hero select screen: roster (10 cards), 3D showcase placeholder,
 * stat bars, skills & passive, recommended build, tips, lane / arcana /
 * difficulty selectors, live ally & enemy lineup, start button.
 */
export class HeroSelectScreen {
  readonly el: HTMLElement;
  private heroId: HeroId;
  private role: Role;
  private arcana: ArcanaId;
  private seed = 1;
  private lineup: Lineup;
  private pinnedSkill = 0;
  private hoverSkill: number | null = null;
  private tipIndex = 0;

  private cardsEl!: HTMLElement;
  private rolesEl!: HTMLElement;
  private recoArcanaEl!: HTMLElement;
  private nameEl!: HTMLElement;
  private titleEl!: HTMLElement;
  private quoteEl!: HTMLElement;
  private showcaseEl!: HTMLElement;
  private holoEl!: HTMLElement;
  private statsEl!: HTMLElement;
  private skillTabsEl!: HTMLElement;
  private skillDetailEl!: HTMLElement;
  private buildEl!: HTMLElement;
  private tipEl!: HTMLElement;
  private roleChipsEl!: HTMLElement;
  private roleInfoEl!: HTMLElement;
  private arcanaChipsEl!: HTMLElement;
  private arcanaInfoEl!: HTMLElement;
  private diffEl!: HTMLElement;
  private diffDescEl!: HTMLElement;
  private lineupEl!: HTMLElement;
  private startSummaryEl!: HTMLElement;
  private previewSlotEl!: HTMLElement;
  private internalHost: HTMLElement;
  private externalHost: HTMLElement | null = null;
  private externalOrigin: { parent: Node; next: Node | null } | null = null;

  constructor(private readonly host: UIHost, initialHeroId?: HeroId) {
    this.heroId = initialHeroId && HERO_ORDER.includes(initialHeroId) ? initialHeroId : DEFAULT_HERO_ID;
    this.role = this.hero().role;
    this.arcana = this.hero().recommendedArcana;
    this.lineup = buildLineup(this.heroId, this.role, this.seed);

    this.el = document.createElement('section');
    this.el.className = 'ui-screen screen-hero-select';
    this.el.dataset.ui = 'heroSelect';
    this.el.setAttribute('aria-label', '英雄选择');

    this.el.innerHTML = `
      <div class="hs-backdrop" aria-hidden="true">
        <div class="hs-backdrop__glow hs-backdrop__glow--a"></div>
        <div class="hs-backdrop__glow hs-backdrop__glow--b"></div>
        <div class="hs-backdrop__grid"></div>
      </div>
      <header class="hs-top">
        <button type="button" class="btn btn--ghost btn--sm hs-back" data-hs="back">${icon('back')}<span>返回主菜单</span></button>
        <div class="hs-heading">
          <span class="hs-heading__kicker">SELECT YOUR HERO</span>
          <h2 class="hs-heading__title">选择英雄<span>·</span>备战峡谷</h2>
        </div>
        <div class="hs-top__right">
          <span class="hs-top__meta">${sealIcon('users', 'seal--xs seal--gold')} 10 位英雄 · 实时阵容</span>
          <button type="button" class="icon-btn" data-hs="settings" aria-label="打开设置" data-tip="设置">${ICONS.gear}</button>
        </div>
      </header>

      <div class="hs-grid">
        <aside class="hs-roster glass-panel" aria-label="英雄名录">
          ${cornerOrbs()}
          <header class="pn-head">
            <div><h3>英雄名录</h3><em>ROSTER · 10 HEROES</em></div>
            <span class="pn-head__badge">${icon('users')} 5V5</span>
          </header>
          <div class="hs-cards" id="hs-cards" role="listbox" aria-label="选择英雄"></div>
          <p class="hs-roster__hint">${icon('info')} 点击卡片切换英雄 · 定位与技能随之更新</p>
        </aside>

        <section class="hs-center" aria-label="英雄展示">
          <div class="hs-showcase glass-panel" id="hs-showcase">
            <div class="hs-holo" id="hs-holo" aria-hidden="true"></div>
            <div class="hs-preview-slot" id="hs-preview-slot">
              <div class="hs-preview-host" id="hero-preview-host" data-preview-host="internal"></div>
            </div>
            <div class="hs-showcase__vignette" aria-hidden="true"></div>
            ${cornerOrbs('pn-corners--bright')}
            <div class="hs-showcase__top">
              <div class="hs-hero-roles" id="hs-roles"></div>
              <div class="hs-reco-arcana" id="hs-reco-arcana"></div>
            </div>
            <div class="hs-showcase__bottom">
              <div class="hs-hero-name">
                <h3 id="hs-hero-name">—</h3>
                <span id="hs-hero-title">—</span>
              </div>
              <p class="hs-quote" id="hs-quote"></p>
            </div>
          </div>

          <div class="hs-stats glass-panel" id="hs-stats" aria-label="英雄属性"></div>

          <div class="hs-skills glass-panel">
            <div class="hs-skills__tabs" id="hs-skill-tabs" role="tablist" aria-label="技能与被动"></div>
            <div class="hs-skills__detail" id="hs-skill-detail"></div>
          </div>

          <div class="hs-build glass-panel" id="hs-build" aria-label="推荐出装"></div>
          <div class="hs-tip glass-panel" id="hs-tip"></div>
        </section>

        <aside class="hs-side">
          <div class="hs-config glass-panel">
            ${cornerOrbs()}
            <div class="hs-field">
              <div class="hs-field__head"><h4>分路</h4><em>LANE</em><span class="hs-field__hint">默认推荐，可更改</span></div>
              <div class="hs-role-chips" id="hs-role-chips"></div>
              <p class="hs-field__info" id="hs-role-info"></p>
            </div>
            <div class="hs-field">
              <div class="hs-field__head"><h4>铭文</h4><em>ARCANA</em><span class="hs-field__hint">5 套可选</span></div>
              <div class="hs-arcana-chips" id="hs-arcana-chips"></div>
              <p class="hs-field__info hs-field__info--arcana" id="hs-arcana-info"></p>
            </div>
            <div class="hs-field">
              <div class="hs-field__head"><h4>人机难度</h4><em>DIFFICULTY</em></div>
              <div class="hs-diff" id="hs-diff"></div>
              <p class="hs-field__info" id="hs-diff-info"></p>
            </div>
          </div>

          <div class="hs-lineup glass-panel">
            ${cornerOrbs()}
            <header class="pn-head pn-head--tight">
              <div><h3>阵容预览</h3><em>LINEUP · 5 VS 5</em></div>
              <button type="button" class="btn btn--tiny" data-hs="shuffle">${ICONS.refresh}<span>换一批</span></button>
            </header>
            <div id="hs-lineup"></div>
          </div>

          <button type="button" class="hs-start" data-hs="start">
            <span class="hs-start__seal">${sealIcon('play', 'seal--gold')}</span>
            <span class="hs-start__txt"><b>开始对局</b><em id="hs-start-summary">—</em></span>
            <span class="hs-start__chev">${ICONS.chevronRight}</span>
          </button>
        </aside>
      </div>

      <footer class="hs-foot">
        <span>${icon('sword')} 技能键位：Q / E / R / F · 自动升级可在设置中调整</span>
        <span class="hs-foot__dot"></span>
        <span>v${this.host.options.version ?? GAME_VERSION} · 非官方同人作品 · 原创代码与程序化美术 · 图标 Game Icons (CC BY 3.0)</span>
      </footer>
    `;

    this.cacheRefs();
    this.internalHost = this.el.querySelector<HTMLElement>('#hero-preview-host') as HTMLElement;
    this.previewSlotEl = this.el.querySelector<HTMLElement>('#hs-preview-slot') as HTMLElement;
    this.el.addEventListener('click', this.onClick);
    this.el.addEventListener('mouseover', this.onMouseOver);
    this.el.addEventListener('mouseout', this.onMouseOut);
    this.el.addEventListener('focusin', this.onFocusIn);
    this.el.addEventListener('focusout', this.onFocusOut);

    if (this.host.options.heroPreviewHost) this.setPreviewHost(this.host.options.heroPreviewHost);
    this.renderAll();
  }

  private cacheRefs(): void {
    const q = <T extends HTMLElement>(sel: string) => this.el.querySelector(sel) as T;
    this.cardsEl = q('#hs-cards');
    this.rolesEl = q('#hs-roles');
    this.recoArcanaEl = q('#hs-reco-arcana');
    this.nameEl = q('#hs-hero-name');
    this.titleEl = q('#hs-hero-title');
    this.quoteEl = q('#hs-quote');
    this.showcaseEl = q('#hs-showcase');
    this.holoEl = q('#hs-holo');
    this.statsEl = q('#hs-stats');
    this.skillTabsEl = q('#hs-skill-tabs');
    this.skillDetailEl = q('#hs-skill-detail');
    this.buildEl = q('#hs-build');
    this.tipEl = q('#hs-tip');
    this.roleChipsEl = q('#hs-role-chips');
    this.roleInfoEl = q('#hs-role-info');
    this.arcanaChipsEl = q('#hs-arcana-chips');
    this.arcanaInfoEl = q('#hs-arcana-info');
    this.diffEl = q('#hs-diff');
    this.diffDescEl = q('#hs-diff-info');
    this.lineupEl = q('#hs-lineup');
    this.startSummaryEl = q('#hs-start-summary');
  }

  /* ----------------------------- data helpers ---------------------------- */

  private hero() {
    return HEROES[this.heroId];
  }

  private activeSkillSlot(): number {
    return this.hoverSkill !== null ? this.hoverSkill : this.pinnedSkill;
  }

  getSelectedHeroId(): HeroId {
    return this.heroId;
  }

  getConfig(): MatchConfig {
    const settings = this.host.getSettings();
    return {
      playerHeroId: this.heroId,
      playerRole: this.role,
      playerArcana: this.arcana,
      difficulty: settings.difficulty,
      seed: this.seed,
      autoLevel: settings.autoLevel,
      autoAttack: settings.autoAttack,
      autoBuy: settings.autoBuy,
      allies: this.lineup.allies.map((p) => ({ ...p })),
      enemies: this.lineup.enemies.map((p) => ({ ...p })),
    };
  }

  /* ------------------------------ public API ----------------------------- */

  /** Select a hero programmatically (no-op if already selected). */
  selectHero(heroId: HeroId): void {
    if (!HEROES[heroId] || heroId === this.heroId) return;
    this.heroId = heroId;
    const def = HEROES[heroId];
    this.role = def.role;
    this.arcana = def.recommendedArcana;
    this.pinnedSkill = 0;
    this.hoverSkill = null;
    this.tipIndex = 0;
    this.rebuildLineup();
    this.renderAll();
    this.host.options.onHeroPreviewChange?.(heroId);
  }

  private rebuildLineup(): void {
    this.lineup = buildLineup(this.heroId, this.role, this.seed);
  }

  onShow(): void {
    // Settings may have changed while away (e.g. difficulty or autoLevel).
    this.renderSideSelectors();
    this.renderSkills();
    this.renderLineup();
    this.host.options.onHeroPreviewChange?.(this.heroId);
  }

  onSettingsChange(): void {
    this.renderSideSelectors();
  }

  setPreviewHost(el: HTMLElement | null): void {
    const next = el && el !== this.internalHost ? el : null;
    if (next === this.externalHost) return;
    if (this.externalHost) {
      const prev = this.externalHost;
      prev.classList.remove('hs-preview-host');
      prev.removeAttribute('data-preview-host');
      // Put the external host back where it came from (or detach it entirely).
      const origin = this.externalOrigin;
      if (origin && origin.parent.isConnected) {
        const ref = origin.next && origin.next.parentNode === origin.parent ? origin.next : null;
        origin.parent.insertBefore(prev, ref);
      } else {
        prev.remove();
      }
      this.externalHost = null;
      this.externalOrigin = null;
    }
    if (next) {
      this.externalOrigin = { parent: next.parentNode ?? this.previewSlotEl, next: next.nextSibling };
      next.classList.add('hs-preview-host');
      next.dataset.previewHost = 'external';
      this.internalHost.hidden = true;
      this.previewSlotEl.appendChild(next);
      this.externalHost = next;
    } else {
      this.internalHost.hidden = false;
      this.previewSlotEl.appendChild(this.internalHost);
    }
  }

  /* ------------------------------- rendering ------------------------------ */

  private renderAll(): void {
    this.renderRoster();
    this.renderShowcase();
    this.renderSkills();
    this.renderBuild();
    this.renderTip();
    this.renderSideSelectors();
    this.renderLineup();
  }

  private renderRoster(): void {
    this.cardsEl.innerHTML = HERO_ORDER.map((id, i) => {
      const h = HEROES[id];
      const active = id === this.heroId;
      const info = ROLE_INFO[h.role];
      return `<button type="button" role="option" aria-selected="${active}" class="hero-card ${active ? 'is-active' : ''}" data-hero-card="${id}" style="--hc:${h.color};--ha:${h.accent};--i:${i}" data-tip="hero:${id}">
        <span class="hero-card__glow" aria-hidden="true"></span>
        <span class="hero-card__ava">${heroAva(id, 'md')}</span>
        <span class="hero-card__info">
          <span class="hero-card__name">${h.name}</span>
          <span class="hero-card__title">${h.title}</span>
          <span class="hero-card__tags"><span class="hero-card__role" style="--rc:${info.color}">${info.name}</span>${difficultyPips(h.difficulty, 'pips--xs')}</span>
        </span>
        <span class="hero-card__mark" aria-hidden="true">${ICONS.spark}</span>
      </button>`;
    }).join('');
  }

  private renderShowcase(): void {
    const hero = this.hero();
    const showcase = this.showcaseEl;
    showcase.style.setProperty('--hc', hero.color);
    showcase.style.setProperty('--ha', hero.accent);
    this.el.style.setProperty('--hc', hero.color);
    this.el.style.setProperty('--ha', hero.accent);

    this.rolesEl.innerHTML = `${hero.roles.map((r) => roleChip(r, 'role-chip--sm')).join('')}
      <span class="hs-hero-meta"><i class="hs-hero-meta__dot"></i>${hero.attackType === 'ranged' ? '远程' : '近战'} · 难度 <b>${hero.difficulty}/5</b></span>`;
    const reco = ARCANA[hero.recommendedArcana];
    this.recoArcanaEl.innerHTML = `<span class="hs-reco-label">推荐铭文</span>${arcanaEmblem(reco.id, 'emblem--xs')}<b style="color:${reco.color}">${reco.name}</b>`;

    this.nameEl.textContent = hero.name;
    this.titleEl.textContent = hero.title;
    this.quoteEl.textContent = `“${hero.quote}”`;

    this.holoEl.innerHTML = `
      <div class="hs-holo__glow"></div>
      <div class="hs-holo__pillar"></div>
      <div class="hs-holo__ring hs-holo__ring--outer"></div>
      <div class="hs-holo__ring hs-holo__ring--mid"></div>
      <div class="hs-holo__ring hs-holo__ring--inner"></div>
      <div class="hs-holo__glyph" aria-hidden="true">${heroCrest(hero.id)}</div>
      <div class="hs-holo__floor"></div>
      <span class="hs-holo__mote hs-holo__mote--1"></span>
      <span class="hs-holo__mote hs-holo__mote--2"></span>
      <span class="hs-holo__mote hs-holo__mote--3"></span>
      <span class="hs-holo__mote hs-holo__mote--4"></span>
    `;

    this.statsEl.innerHTML = heroStatBarsHtml(hero);
  }

  private renderSkills(): void {
    const hero = this.hero();
    const tabs: { slot: number; emblem: string; key: string; name: string; color: string; isPassive?: boolean }[] = [
      { slot: -1, emblem: passiveEmblem(hero), key: '被动', name: hero.passive.name, color: hero.accent, isPassive: true },
      ...hero.skills.map((s, i) => ({ slot: i, emblem: skillEmblem(s), key: SKILL_KEYS[i], name: s.name, color: s.color })),
    ];
    const activeSlot = this.activeSkillSlot();
    this.skillTabsEl.innerHTML = tabs
      .map(
        (t) => `<button type="button" role="tab" aria-selected="${t.slot === activeSlot}" class="hs-skill ${t.slot === activeSlot ? 'is-active' : ''} ${t.isPassive ? 'hs-skill--passive' : ''}" style="--ec:${t.color}" data-hs-skill="${t.slot}">
          <span class="hs-skill__emblem">${t.emblem}<span class="hs-skill__key">${t.key}</span></span>
          <span class="hs-skill__name">${t.name}</span>
        </button>`,
      )
      .join('');
    this.renderSkillDetail();
  }

  /**
   * Update the active tab styling + detail text WITHOUT rebuilding the tab
   * DOM. Hover previews call this on every mouseover, so replacing the buttons
   * under the pointer would retrigger mouseover in a loop and swallow clicks.
   */
  private syncSkillTabState(): void {
    const activeSlot = this.activeSkillSlot();
    this.skillTabsEl.querySelectorAll<HTMLElement>('.hs-skill').forEach((btn) => {
      const on = Number(btn.dataset.hsSkill) === activeSlot;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', String(on));
    });
    this.renderSkillDetail();
  }

  private renderSkillDetail(): void {
    const hero = this.hero();
    const slot = this.activeSkillSlot();
    let kicker: string;
    let title: string;
    let desc: string;
    let tip: string;
    let accent: string;
    if (slot < 0) {
      kicker = `<span class="sd-key sd-key--passive">被动</span><span>${hero.passive.name}</span>`;
      title = hero.passive.name;
      desc = remapSkillKeys(hero.passive.description);
      tip = remapSkillKeys(hero.passive.tip);
      accent = hero.accent;
    } else {
      const s = hero.skills[slot];
      const mana = s.manaCost && s.manaCost.length ? `法力 ${s.manaCost.join(' / ')}` : '';
      kicker = `<span class="sd-key">${SKILL_KEYS[slot]}</span><span>${s.name}</span><em>冷却 ${s.cooldown.join(' / ')} 秒${mana ? ` · ${mana}` : ''}</em>`;
      title = s.name;
      desc = remapSkillKeys(s.description);
      tip = remapSkillKeys(s.tip);
      accent = s.color;
    }
    this.skillDetailEl.style.setProperty('--ec', accent);
    this.skillDetailEl.innerHTML = `
      <div class="sd-head">${kicker}</div>
      <p class="sd-desc">${desc}</p>
      <p class="sd-tip"><span>要诀</span>${tip}</p>
    `;
    this.skillDetailEl.setAttribute('aria-label', title);
  }

  private renderBuild(): void {
    const hero = this.hero();
    const items = hero.recommendedItems
      .map((id, i) => {
        const it = ITEMS[id];
        return `<span class="build-chip" data-tip="item:${id}" style="--ec:${it.color}"><i class="build-chip__no">${i + 1}</i>${itemEmblem(id)}<b>${it.name}</b></span>`;
      })
      .join('');
    const arc = ARCANA[hero.recommendedArcana];
    this.buildEl.innerHTML = `
      <div class="hs-build__label"><span>推荐出装</span><em>BUILD</em></div>
      <div class="hs-build__items">${items}</div>
      <div class="hs-build__arcana" style="--ec:${arc.color}" data-tip="arcana:${arc.id}">
        ${arcanaEmblem(arc.id, 'emblem--xs')}
        <div><em>推荐铭文</em><b>${arc.name}</b></div>
      </div>
    `;
  }

  private renderTip(): void {
    const hero = this.hero();
    const tips = hero.tips.map((t) => remapSkillKeys(t));
    const tip = tips[this.tipIndex % tips.length];
    this.tipEl.innerHTML = `
      <span class="hs-tip__badge">${icon('info')} 对局要诀</span>
      <span class="hs-tip__text">${tip}</span>
      <button type="button" class="hs-tip__next" data-hs="next-tip" aria-label="下一条要诀" title="下一条要诀">${ICONS.refresh}</button>
    `;
  }

  private renderSideSelectors(): void {
    const hero = this.hero();
    const difficulty = this.host.getSettings().difficulty;
    // Lanes
    this.roleChipsEl.innerHTML = ROLE_ORDER.map((r) => {
      const info = ROLE_INFO[r];
      const active = r === this.role;
      const recommended = r === hero.role;
      return `<button type="button" class="lane-chip ${active ? 'is-active' : ''}" style="--rc:${info.color}" data-hs-role="${r}" aria-pressed="${active}">
        ${roleGlyph(r, 'lane-chip__glyph')}
        <span class="lane-chip__name">${info.name}</span>
        ${recommended ? `<span class="lane-chip__reco" aria-label="推荐分路">${ICONS.spark}</span>` : ''}
      </button>`;
    }).join('');
    const roleInfo = ROLE_INFO[this.role];
    this.roleInfoEl.innerHTML = `<b style="color:${roleInfo.color}">${roleInfo.name}</b> · ${roleInfo.description}`;
    // Arcana
    this.arcanaChipsEl.innerHTML = ARCANA_IDS.map((id) => {
      const a = ARCANA[id];
      const active = id === this.arcana;
      return `<button type="button" class="arcana-chip ${active ? 'is-active' : ''}" style="--ec:${a.color}" data-hs-arcana="${id}" aria-pressed="${active}">
        ${arcanaEmblem(id, 'arcana-chip__emblem')}
        <span class="arcana-chip__name">${a.name}</span>
      </button>`;
    }).join('');
    const arc = ARCANA[this.arcana];
    this.arcanaInfoEl.innerHTML = `<b style="color:${arc.color}">${arc.name}铭文</b> · ${arc.description}`;
    // Difficulty
    this.diffEl.innerHTML = (['easy', 'normal', 'hard'] as Difficulty[])
      .map((d) => {
        const info = DIFFICULTY_INFO[d];
        return `<button type="button" class="diff-chip diff-chip--${d} ${difficulty === d ? 'is-active' : ''}" data-hs-diff="${d}" aria-pressed="${difficulty === d}">
          <b>${info.name}</b><em>${info.short}</em>
        </button>`;
      })
      .join('');
    this.diffDescEl.textContent = DIFFICULTY_INFO[difficulty].description;
  }

  private renderLineup(): void {
    const team = (side: 'ally' | 'enemy', slots: Lineup['allies'], title: string, sub: string): string => {
      const teamCls = side === 'ally' ? 'blue' : 'red';
      return `<div class="lineup-team lineup-team--${side}">
        <header class="lineup-team__head"><b>${title}</b><span>${sub}</span></header>
        <div class="lineup-team__rows">
          ${slots
            .slice()
            .sort((a, b) => a.slot - b.slot)
            .map((p) => {
              const h = HEROES[p.heroId];
              const info = ROLE_INFO[p.role];
              return `<div class="lineup-row ${p.isPlayer ? 'is-player' : ''}" data-tip="hero:${p.heroId}">
                ${heroAva(p.heroId, 'xs', `ava--team-${teamCls}`)}
                <span class="lineup-row__name">${h.name}${p.isPlayer ? '<em>你</em>' : ''}</span>
                <span class="lineup-row__role" style="--rc:${info.color}">${info.short}</span>
              </div>`;
            })
            .join('')}
        </div>
      </div>`;
    };
    this.lineupEl.innerHTML = `
      <div class="lineup-cols">
        ${team('ally', this.lineup.allies, '我方', '蓝方 · 5 人')}
        ${team('enemy', this.lineup.enemies, '敌方', '红方 · 5 人')}
      </div>
      <p class="lineup-note">${icon('spark')} 阵容由系统实时编排，随英雄与分路自动更新</p>
    `;
    const hero = this.hero();
    this.startSummaryEl.textContent = `${hero.name} · ${ROLE_INFO[this.role].name} · ${ARCANA[this.arcana].name} · ${DIFFICULTY_INFO[this.host.getSettings().difficulty].name}`;
  }

  /* ------------------------------- events -------------------------------- */

  private readonly onClick = (ev: MouseEvent): void => {
    const target = ev.target as Element | null;
    if (!target) return;

    const heroBtn = target.closest<HTMLElement>('[data-hero-card]');
    if (heroBtn && this.el.contains(heroBtn)) {
      const id = heroBtn.dataset.heroCard as HeroId;
      if (id && HEROES[id] && id !== this.heroId) {
        this.host.options.onUiSound?.('click');
        this.selectHero(id);
      }
      return;
    }

    const skillBtn = target.closest<HTMLElement>('[data-hs-skill]');
    if (skillBtn && this.el.contains(skillBtn)) {
      const slot = Number(skillBtn.dataset.hsSkill);
      this.pinnedSkill = slot;
      this.hoverSkill = null;
      this.host.options.onUiSound?.('click');
      this.syncSkillTabState();
      return;
    }

    const roleBtn = target.closest<HTMLElement>('[data-hs-role]');
    if (roleBtn && this.el.contains(roleBtn)) {
      const role = roleBtn.dataset.hsRole as Role;
      if (role && ROLE_INFO[role] && role !== this.role) {
        this.role = role;
        this.rebuildLineup();
        this.host.options.onUiSound?.('click');
        this.renderSideSelectors();
        this.renderLineup();
      }
      return;
    }

    const arcBtn = target.closest<HTMLElement>('[data-hs-arcana]');
    if (arcBtn && this.el.contains(arcBtn)) {
      const id = arcBtn.dataset.hsArcana as ArcanaId;
      if (id && ARCANA[id] && id !== this.arcana) {
        this.arcana = id;
        this.host.options.onUiSound?.('click');
        this.renderSideSelectors();
        this.renderLineup();
      }
      return;
    }

    const diffBtn = target.closest<HTMLElement>('[data-hs-diff]');
    if (diffBtn && this.el.contains(diffBtn)) {
      const d = diffBtn.dataset.hsDiff as Difficulty;
      if (d && DIFFICULTY_INFO[d] && d !== this.host.getSettings().difficulty) {
        this.host.options.onUiSound?.('click');
        this.host.patchSettings({ difficulty: d });
        this.renderSideSelectors();
        this.renderLineup();
      }
      return;
    }

    const action = target.closest<HTMLElement>('[data-hs]');
    if (!action || !this.el.contains(action)) return;
    switch (action.dataset.hs) {
      case 'back':
        this.host.options.onUiSound?.('cancel');
        this.host.showScreen('menu');
        break;
      case 'settings':
        this.host.options.onUiSound?.('open');
        this.host.openModal('settings');
        break;
      case 'shuffle':
        this.seed = this.seed >= 999 ? 1 : this.seed + 1;
        this.rebuildLineup();
        this.host.options.onUiSound?.('click');
        this.renderLineup();
        break;
      case 'next-tip':
        this.tipIndex += 1;
        this.host.options.onUiSound?.('click');
        this.renderTip();
        break;
      case 'start':
        this.host.options.onUiSound?.('confirm');
        this.host.startMatch();
        break;
      default:
        break;
    }
  };

  private readonly onMouseOver = (ev: MouseEvent): void => {
    const btn = (ev.target as Element | null)?.closest<HTMLElement>('[data-hs-skill]');
    if (!btn || !this.el.contains(btn)) return;
    const slot = Number(btn.dataset.hsSkill);
    if (this.hoverSkill === slot) return;
    this.hoverSkill = slot;
    this.syncSkillTabState();
  };

  private readonly onMouseOut = (ev: MouseEvent): void => {
    if (this.hoverSkill === null) return;
    const btn = (ev.target as Element | null)?.closest<HTMLElement>('[data-hs-skill]');
    if (!btn) return;
    const to = ev.relatedTarget;
    if (to instanceof Node && btn.contains(to)) return;
    this.hoverSkill = null;
    this.syncSkillTabState();
  };

  private readonly onFocusIn = (ev: FocusEvent): void => {
    const btn = (ev.target as Element | null)?.closest<HTMLElement>('[data-hs-skill]');
    if (!btn || !this.el.contains(btn)) return;
    const slot = Number(btn.dataset.hsSkill);
    if (this.hoverSkill !== slot) {
      this.hoverSkill = slot;
      this.syncSkillTabState();
    }
  };

  private readonly onFocusOut = (ev: FocusEvent): void => {
    const btn = (ev.target as Element | null)?.closest<HTMLElement>('[data-hs-skill]');
    if (!btn || this.hoverSkill === null) return;
    const to = ev.relatedTarget;
    if (to instanceof Node && btn.contains(to)) return;
    this.hoverSkill = null;
    this.syncSkillTabState();
  };

  /* ------------------------------- tooltips ------------------------------ */

  resolveTooltip(key: string): TooltipContent | null {
    const hero = this.hero();
    if (key === `hero:${this.heroId}`) {
      return {
        kicker: '英雄',
        title: `${hero.name} · ${hero.title}`,
        subtitle: `${ROLE_INFO[hero.role].name} · 难度 ${hero.difficulty}/5 · ${hero.attackType === 'ranged' ? '远程' : '近战'}`,
        accent: hero.color,
        iconHtml: heroAva(this.heroId, 'md'),
        body: `生命 ${fmtNum(hero.stats.base.maxHp)} · 攻击 ${hero.stats.base.attackDamage} · 护甲 ${hero.stats.base.armor}<br/>${hero.quote}`,
        tip: remapSkillKeys(hero.tips[0]),
        footer: '点击卡片选择该英雄',
      };
    }
    if (key.startsWith('hero:')) {
      const id = key.slice(5) as HeroId;
      const h = HEROES[id];
      if (!h) return null;
      return {
        kicker: '英雄',
        title: `${h.name} · ${h.title}`,
        subtitle: `${ROLE_INFO[h.role].name} · 难度 ${h.difficulty}/5`,
        accent: h.color,
        iconHtml: heroAva(id, 'md'),
        body: `生命 ${fmtNum(h.stats.base.maxHp)} · 攻击 ${h.stats.base.attackDamage} · 护甲 ${h.stats.base.armor}`,
        tip: remapSkillKeys(h.tips[0]),
      };
    }
    return null;
  }

  destroy(): void {
    this.el.removeEventListener('click', this.onClick);
    this.el.removeEventListener('mouseover', this.onMouseOver);
    this.el.removeEventListener('mouseout', this.onMouseOut);
    this.el.removeEventListener('focusin', this.onFocusIn);
    this.el.removeEventListener('focusout', this.onFocusOut);
    this.el.remove();
  }
}
