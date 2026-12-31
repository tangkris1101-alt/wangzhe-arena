import '../styles/ui.css';
import '../styles/menu.css';
import '../styles/hero-select.css';
import '../styles/hud.css';
import '../styles/overlays.css';
import '../styles/postgame.css';

import { GAME_VERSION } from '../game/data/constants';
import type { GameSettings } from '../game/data/constants';
import { HEROES } from '../game/data/heroes';
import type { ArcanaId, HeroDef, HeroId, ItemId, MatchConfig, MatchSnapshot, SimEvent, Team } from '../game/sim/types';
import { MenuScreen } from './menu';
import { HeroSelectScreen } from './heroSelect';
import { HudScreen } from './hud';
import { PostgameScreen, playerTeamFromSnapshot } from './postgame';
import { ModalLayer } from './modals';
import { TooltipManager } from './tooltip';
import { buildArcanaTooltip, buildItemTooltip } from './tooltips';
import { applySettingsPatch, cloneSettings, resolveInitialSettings, saveStoredSettings } from './storage';
import { esc } from './helpers';
import type {
  DamageNumberKind,
  GameUI,
  ModalName,
  PostgameMeta,
  ScreenName,
  ToastTone,
  TooltipContent,
  UIOptions,
  UIHost,
} from './types';

export * from './types';
export { DEFAULT_HERO_ID } from './heroSelect';
export { DEFAULT_KEY_HINTS } from './hud';
export { computeMvp, computeHeroRating, playerTeamFromSnapshot } from './postgame';
export { loadStoredSettings, normalizeSettings } from './storage';
export { buildArcanaTooltip, buildItemTooltip } from './tooltips';

const SCREEN_NAMES: ScreenName[] = ['menu', 'heroSelect', 'game', 'postgame'];
const MODAL_NAMES: ModalName[] = ['settings', 'codex', 'guide'];

function resolveContainer(container: UIOptions['container']): HTMLElement {
  if (container && typeof container !== 'string') return container;
  if (typeof container === 'string') {
    const found = document.querySelector<HTMLElement>(container);
    if (found) return found;
  }
  return document.getElementById('app') ?? document.body;
}

/**
 * Create the complete game UI (pure TypeScript + DOM/CSS).
 *
 * The UI root is appended to `options.container` (default `#app`) as
 * `#dsh-ui-root` (`.dsh-ui-root`) and overlays the host's 3D layers. It never
 * renders into a canvas owned by the host, except the minimap and ambient
 * menu particles which live inside the UI itself.
 */
export function createUI(options: UIOptions = {}): GameUI {
  return new UIController(options);
}

class UIController implements GameUI, UIHost {
  readonly root: HTMLElement;
  readonly options: UIOptions;
  readonly tooltip: TooltipManager;

  private readonly menu: MenuScreen;
  private readonly heroSelect: HeroSelectScreen;
  private readonly hud: HudScreen;
  private readonly postgame: PostgameScreen;
  private readonly modalLayer: ModalLayer;
  private readonly toastLayer: HTMLElement;

  private screen: ScreenName = 'menu';
  private settings: GameSettings;
  private lastSnapshot: MatchSnapshot | null = null;
  private lastPaused = false;
  private destroyed = false;

  constructor(options: UIOptions) {
    this.options = options ?? {};
    const container = resolveContainer(this.options.container);

    this.root = document.createElement('div');
    this.root.id = 'dsh-ui-root';
    this.root.className = 'dsh-ui-root';
    this.root.dataset.screen = 'menu';
    container.appendChild(this.root);

    this.settings = resolveInitialSettings(this.options.initialSettings);

    this.menu = new MenuScreen(this);
    this.heroSelect = new HeroSelectScreen(this, this.options.initialHeroId);
    this.hud = new HudScreen(this);
    this.postgame = new PostgameScreen(this);
    this.modalLayer = new ModalLayer(this);

    this.root.append(this.menu.el, this.heroSelect.el, this.hud.el, this.postgame.el);

    this.toastLayer = document.createElement('div');
    this.toastLayer.className = 'ui-toast-layer';
    this.toastLayer.setAttribute('aria-live', 'polite');
    this.root.appendChild(this.toastLayer);
    this.root.appendChild(this.modalLayer.el);

    this.tooltip = new TooltipManager(this.root, (key) => this.resolveTooltip(key));

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);

    this.showScreen(this.options.initialScreen ?? 'menu');
  }

  /* ------------------------------ screens -------------------------------- */

  showScreen(screen: ScreenName): void {
    if (this.destroyed || !SCREEN_NAMES.includes(screen)) return;
    const prev = this.screen;
    if (prev !== screen) {
      if (this.modalLayer.isOpen()) this.modalLayer.close();
      this.hideScreen(prev);
      this.screen = screen;
    }
    this.root.dataset.screen = screen;
    for (const name of SCREEN_NAMES) {
      const el = this.screenElement(name);
      const active = name === screen;
      el.classList.toggle('is-active', active);
      el.setAttribute('aria-hidden', String(!active));
    }
    this.tooltip.hide();
    this.showScreenHook(screen);
    this.syncPause();
    this.options.onScreenChange?.(screen);
  }

  private screenElement(name: ScreenName): HTMLElement {
    switch (name) {
      case 'menu':
        return this.menu.el;
      case 'heroSelect':
        return this.heroSelect.el;
      case 'game':
        return this.hud.el;
      case 'postgame':
        return this.postgame.el;
    }
  }

  private hideScreen(name: ScreenName): void {
    if (name === 'menu') this.menu.onHide();
    else if (name === 'game') this.hud.onHide();
  }

  private showScreenHook(name: ScreenName): void {
    switch (name) {
      case 'menu':
        this.menu.onShow();
        break;
      case 'heroSelect':
        this.heroSelect.onShow();
        break;
      case 'game':
        this.hud.onShow();
        break;
      case 'postgame':
        this.postgame.onShow();
        break;
    }
  }

  getScreen(): ScreenName {
    return this.screen;
  }

  /* ------------------------------ snapshots ------------------------------ */

  updateHud(snapshot: MatchSnapshot): void {
    this.lastSnapshot = snapshot;
    this.hud.updateHud(snapshot);
  }

  handleEvents(events: SimEvent[]): void {
    if (this.screen !== 'game') return;
    this.hud.handleEvents(events);
  }

  updateMinimap(data: import('./types').MinimapData): void {
    this.hud.updateMinimap(data);
  }

  spawnDamageNumber(x: number, y: number, text: string, kind: DamageNumberKind | string = 'physical'): void {
    if (this.screen !== 'game') return;
    if (!this.settings.showDamageNumbers) return;
    this.hud.spawnDamageNumber(x, y, text, kind);
  }

  showPostgame(snapshot: MatchSnapshot, playerTeam?: Team, meta?: PostgameMeta): void {
    this.lastSnapshot = snapshot;
    this.postgame.setData(snapshot, playerTeam, meta);
    this.showScreen('postgame');
  }

  /* ----------------------------- hero select ----------------------------- */

  getSelectedConfig(): MatchConfig {
    return this.heroSelect.getConfig();
  }

  getSelectedHeroId(): HeroId {
    return this.heroSelect.getSelectedHeroId();
  }

  setSelectedHero(heroId: HeroId): void {
    this.heroSelect.selectHero(heroId);
  }

  getSelectedHero(): HeroDef {
    return HEROES[this.heroSelect.getSelectedHeroId()];
  }

  selectHero(heroId: HeroId): void {
    this.heroSelect.selectHero(heroId);
  }

  setHeroPreviewHost(el: HTMLElement | null): void {
    this.heroSelect.setPreviewHost(el);
  }

  /* ------------------------------- settings ------------------------------ */

  getSettings(): GameSettings {
    return cloneSettings(this.settings);
  }

  updateSettings(patch: Partial<GameSettings>): void {
    this.patchSettings(patch);
  }

  patchSettings(patch: Partial<GameSettings>): void {
    this.settings = applySettingsPatch(this.settings, patch);
    saveStoredSettings(this.settings);
    this.heroSelect.onSettingsChange();
    this.menu.refresh();
    this.options.onSettingsChange?.(cloneSettings(this.settings));
  }

  /* ------------------------------- modals -------------------------------- */

  openModal(name: ModalName): void {
    if (!MODAL_NAMES.includes(name)) return;
    this.tooltip.hide();
    this.modalLayer.open(name);
    this.syncPause();
  }

  closeModal(): void {
    if (!this.modalLayer.isOpen()) return;
    this.modalLayer.close();
    this.syncPause();
  }

  openShop(open = true): void {
    this.hud.openShop(open);
  }

  setPauseMenu(open: boolean): void {
    this.hud.setPauseMenu(open);
  }

  setAimState(state: import('./types').SkillAimUiState | null): void {
    this.hud.setAimState(state);
  }

  setHoveredEnemy(id: number | null): void {
    this.hud.setHoveredEnemy(id);
  }

  /* -------------------------- pause bookkeeping -------------------------- */

  private computePaused(): boolean {
    return this.screen === 'game' && (this.hud.isAnyOverlayOpen() || this.modalLayer.isOpen());
  }

  syncPause(): void {
    const paused = this.computePaused();
    if (paused === this.lastPaused) return;
    this.lastPaused = paused;
    this.options.onPauseChange?.(paused);
  }

  isPaused(): boolean {
    return this.computePaused();
  }

  isModalOpen(): boolean {
    return this.modalLayer.isOpen() || this.hud.isAnyOverlayOpen();
  }

  /* --------------------------- host actions ------------------------------ */

  getSnapshot(): MatchSnapshot | null {
    return this.lastSnapshot;
  }

  getPlayerTeam(): Team {
    return this.lastSnapshot ? playerTeamFromSnapshot(this.lastSnapshot) : 'blue';
  }

  startMatch(): void {
    const config = this.heroSelect.getConfig();
    this.tooltip.hide();
    if (this.options.onStartMatch) this.options.onStartMatch(config);
    else this.showScreen('game');
  }

  restart(): void {
    this.tooltip.hide();
    if (this.options.onRestart) this.options.onRestart();
    else this.showScreen('game');
  }

  returnMenu(): void {
    this.tooltip.hide();
    this.hud.closePause();
    if (this.options.onReturnMenu) this.options.onReturnMenu();
    else this.showScreen('menu');
  }

  surrender(): void {
    this.tooltip.hide();
    if (this.options.onSurrender) this.options.onSurrender();
    else this.showToast('当前未接入投降回调', 'info');
  }

  recall(): void {
    if (this.options.onRecall) this.options.onRecall();
  }

  buyItem(itemId: ItemId): void {
    if (this.options.onBuyItem) this.options.onBuyItem(itemId);
    else this.showToast('当前未接入商店购买回调', 'info');
  }

  sellItem(slot: number): void {
    if (this.options.onSellItem) this.options.onSellItem(slot);
    else this.showToast('当前未接入商店出售回调', 'info');
  }

  levelUpSkill(slot: number): void {
    if (this.options.onLevelUpSkill) this.options.onLevelUpSkill(slot);
    else this.showToast('当前未接入技能升级回调', 'info');
  }

  /* ------------------------------- tooltip ------------------------------- */

  resolveTooltip(key: string): TooltipContent | null {
    if (key.startsWith('shop-item:')) {
      return buildItemTooltip(key.slice(10) as ItemId, {
        kicker: '峡谷商店 · 装备详情',
        footer: '点击卡片即可购买（金币足够且装备栏未满时）',
      });
    }
    if (key.startsWith('item:')) {
      return buildItemTooltip(key.slice(5) as ItemId, { footer: '可在商店（P）中购买' });
    }
    if (key.startsWith('arcana:')) {
      return buildArcanaTooltip(key.slice(7) as ArcanaId);
    }
    const fromHud = this.hud.resolveTooltip(key);
    if (fromHud) return fromHud;
    return this.heroSelect.resolveTooltip(key);
  }

  /* -------------------------------- toast -------------------------------- */

  showToast(text: string, tone: ToastTone = 'info'): void {
    if (this.destroyed) return;
    const el = document.createElement('div');
    el.className = `ui-toast ui-toast--${tone}`;
    el.innerHTML = `<i class="ui-toast__gem" aria-hidden="true"></i><span>${esc(text)}</span>`;
    this.toastLayer.appendChild(el);
    while (this.toastLayer.childElementCount > 4) this.toastLayer.firstElementChild?.remove();
    window.setTimeout(() => el.classList.add('is-out'), 2200);
    window.setTimeout(() => el.remove(), 2580);
  }

  /* ------------------------------- keyboard ------------------------------ */

  private readonly onKeyDown = (ev: KeyboardEvent): void => {
    if (this.destroyed) return;
    if (this.modalLayer.isOpen()) {
      if (ev.key === 'Escape' || ev.key === 'Esc') {
        ev.preventDefault();
        this.modalLayer.close();
        this.syncPause();
      }
      return;
    }
    if (this.screen === 'game') {
      this.hud.handleKeyDown(ev);
      return;
    }
    if ((ev.key === 'Escape' || ev.key === 'Esc') && !ev.repeat) {
      if (this.screen === 'heroSelect') {
        ev.preventDefault();
        this.showScreen('menu');
      } else if (this.screen === 'postgame') {
        ev.preventDefault();
        this.returnMenu();
      }
    }
  };

  private readonly onKeyUp = (ev: KeyboardEvent): void => {
    if (this.destroyed) return;
    if (this.screen === 'game' && !this.modalLayer.isOpen()) this.hud.handleKeyUp(ev);
  };

  /* ------------------------------- destroy ------------------------------- */

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.tooltip.destroy();
    this.modalLayer.destroy();
    this.menu.destroy();
    this.heroSelect.destroy();
    this.hud.destroy();
    this.postgame.destroy();
    this.root.remove();
  }
}

export { GAME_VERSION };
