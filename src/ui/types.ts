import type {
  ArcanaId,
  Difficulty,
  HeroDef,
  HeroId,
  ItemId,
  MatchConfig,
  MatchSnapshot,
  MinimapUnit,
  PingKind,
  Role,
  SimEvent,
  Team,
  TowerSnapshot,
} from '../game/sim/types';
import type { GameSettings } from '../game/data/constants';

export type ScreenName = 'menu' | 'heroSelect' | 'game' | 'postgame';
export type ModalName = 'settings' | 'codex' | 'guide';
export type ToastTone = 'info' | 'gold' | 'success' | 'danger';
export type UiSoundName = 'click' | 'confirm' | 'cancel' | 'open' | 'error' | 'hover';

/** Visual families accepted by `spawnDamageNumber` (unknown kinds fall back to `physical`). */
export type DamageNumberKind =
  | 'physical'
  | 'magic'
  | 'true'
  | 'crit'
  | 'heal'
  | 'shield'
  | 'gold'
  | 'xp'
  | 'info'
  | 'miss'
  | 'absorb';

export interface KeyHints {
  move: string;
  aim: string;
  attack: string;
  moveClick: string;
  skill: string;
  recall: string;
  shop: string;
  scoreboard: string;
  pause: string;
  recenter: string;
  levelUp: string;
  /** Key that requests a gather ping at the cursor. */
  ping: string;
}

/** Aiming state pushed by the host while a skill key is held. */
export interface SkillAimUiState {
  slot: number;
  key: string;
  name: string;
  color: string;
}

/** World-space viewport rectangle drawn on the minimap (optional). */
export interface MinimapViewport {
  x: number;
  z: number;
  w: number;
  h: number;
}

export interface MinimapDataObject {
  units: MinimapUnit[];
  towers?: TowerSnapshot[];
  bosses?: MatchSnapshot['bosses'];
  viewport?: MinimapViewport;
}

/**
 * Accepted by `updateMinimap` / `updateHud`:
 *  - `MatchSnapshot` (recommended; includes minimap units and boss state)
 *  - raw `MinimapUnit[]` (e.g. `snapshot.minimap`)
 *  - `{ units, towers?, bosses?, viewport? }`
 */
export type MinimapData = MinimapUnit[] | MatchSnapshot | MinimapDataObject;

export interface PostgameMeta {
  /** Force a specific MVP entity id (otherwise computed from the score sheet). */
  mvpId?: number;
  /** Optional override for the result headline (e.g. "胜利"). */
  title?: string;
  /** Optional override for the result sub line. */
  subtitle?: string;
}

export interface TooltipMetaRow {
  label: string;
  value: string;
}

export interface TooltipContent {
  kicker?: string;
  title: string;
  subtitle?: string;
  accent?: string;
  iconHtml?: string;
  body?: string;
  meta?: TooltipMetaRow[];
  tip?: string;
  footer?: string;
}

export interface TooltipApi {
  show(target: HTMLElement, key: string): void;
  hide(): void;
  refresh(): void;
}

/**
 * Callbacks + configuration for `createUI`.
 * Every callback is optional: when omitted the UI falls back to its own local
 * state transitions (useful for the standalone demo page).
 */
export interface UIOptions {
  /** Mount point for the UI root. Default: `#app`, then `document.body`. */
  container?: HTMLElement | string;
  initialScreen?: ScreenName;
  initialSettings?: Partial<GameSettings>;
  /** Version string shown in the footer. Default: `GAME_VERSION`. */
  version?: string;
  /** Hero selected when the UI boots (hero select). Default: `houyi`. */
  initialHeroId?: HeroId;
  /** External element used as the 3D hero preview host. Defaults to the built-in `#hero-preview-host`. */
  heroPreviewHost?: HTMLElement | null;
  /** Override individual key labels shown across the UI. */
  keyHints?: Partial<KeyHints>;

  /** Hero select: player pressed "开始对局". Receives the full MatchConfig (lineups included). */
  onStartMatch?: (config: MatchConfig) => void;
  /** Postgame: "再来一局". */
  onRestart?: () => void;
  /** Postgame / pause menu: "返回大厅". */
  onReturnMenu?: () => void;
  /** Settings changed (also fired when the difficulty is changed in hero select). Persisted to localStorage. */
  onSettingsChange?: (settings: GameSettings) => void;
  /** Pause menu: "确认投降". */
  onSurrender?: () => void;
  /** Any pause-state change while on the game screen. `true` whenever shop / scoreboard / pause menu / modal is open. */
  onPauseChange?: (paused: boolean) => void;
  /** Shop: buy an item with the player's hero. Refresh the HUD via `updateHud(snapshot)` afterwards. */
  onBuyItem?: (itemId: ItemId) => void;
  /** Shop: sell the item in the given inventory slot (0-5). Refresh HUD afterwards. */
  onSellItem?: (slot: number) => void;
  /** HUD: level up a skill slot (0-3). Refresh HUD afterwards. */
  onLevelUpSkill?: (slot: number) => void;
  /** HUD: recall button (B). */
  onRecall?: () => void;
  /** HUD: tactical ping (minimap left/right click, G key, etc.). */
  onPing?: (pos: { x: number; z: number }, kind: PingKind) => void;
  /** Hero select: selected hero changed (fire whenever the preview should switch hero). */
  onHeroPreviewChange?: (heroId: HeroId) => void;
  /** Fired after `showScreen` switches screen. */
  onScreenChange?: (screen: ScreenName) => void;
  /** Fired when a global modal opens/closes. */
  onModalChange?: (modal: ModalName | null) => void;
  /** Optional hook so the host can play UI feedback sounds. */
  onUiSound?: (name: UiSoundName) => void;
}

/** Everything a screen module needs from the controller. */
export interface UIHost {
  readonly root: HTMLElement;
  readonly options: UIOptions;
  readonly tooltip: TooltipApi;
  getSettings(): GameSettings;
  patchSettings(patch: Partial<GameSettings>): void;
  getSnapshot(): MatchSnapshot | null;
  getPlayerTeam(): Team;
  getSelectedHero(): HeroDef;
  getSelectedHeroId(): HeroId;
  selectHero(heroId: HeroId): void;
  showScreen(screen: ScreenName): void;
  openModal(name: ModalName): void;
  closeModal(): void;
  showToast(text: string, tone?: ToastTone): void;
  startMatch(): void;
  restart(): void;
  returnMenu(): void;
  surrender(): void;
  recall(): void;
  buyItem(itemId: ItemId): void;
  sellItem(slot: number): void;
  levelUpSkill(slot: number): void;
  openShop(open?: boolean): void;
  /** Recompute the paused state and notify `onPauseChange` when it changed. */
  syncPause(): void;
  resolveTooltip(key: string): TooltipContent | null;
  /** Show the aiming hint + highlight the held skill button (null clears). */
  setAimState(state: SkillAimUiState | null): void;
  /** Show/hide the hovered enemy info panel (null clears). */
  setHoveredEnemy(id: number | null): void;
}

/** Public controller returned by `createUI`. */
export interface GameUI {
  readonly root: HTMLElement;
  readonly options: Readonly<UIOptions>;
  /** Switch the visible screen ('menu' | 'heroSelect' | 'game' | 'postgame'). */
  showScreen(screen: ScreenName): void;
  getScreen(): ScreenName;
  /** Push a fresh simulation snapshot. Cheap to call every frame (DOM updates are memoised). */
  updateHud(snapshot: MatchSnapshot): void;
  /** Feed simulation events: kill feed, banners, level-up / skill fail feedback. */
  handleEvents(events: SimEvent[]): void;
  /** Update minimap units (also called automatically by `updateHud`). */
  updateMinimap(data: MinimapData): void;
  /** Spawn a floating combat text at viewport pixel coordinates. */
  spawnDamageNumber(x: number, y: number, text: string, kind?: DamageNumberKind | string): void;
  /** Show the postgame screen for a finished (or in-progress) snapshot. */
  showPostgame(snapshot: MatchSnapshot, playerTeam?: Team, meta?: PostgameMeta): void;
  /** Current hero-select configuration (lineups are rebuilt live via `buildLineup`). */
  getSelectedConfig(): MatchConfig;
  getSelectedHeroId(): HeroId;
  setSelectedHero(heroId: HeroId): void;
  getSettings(): GameSettings;
  /** Partial settings update (persisted, emits onSettingsChange). */
  updateSettings(patch: Partial<GameSettings>): void;
  /** Provide an external element for the 3D hero preview (or `null` to restore the built-in host). */
  setHeroPreviewHost(el: HTMLElement | null): void;
  openModal(name: ModalName): void;
  closeModal(): void;
  openShop(open?: boolean): void;
  setPauseMenu(open: boolean): void;
  /** Host-driven skill aiming feedback (null when no skill is held). */
  setAimState(state: SkillAimUiState | null): void;
  /** Host-driven enemy target panel; pass null when nothing is hovered. */
  setHoveredEnemy(id: number | null): void;
  /** True while the simulation should be paused (shop / scoreboard / pause / modal open on the game screen). */
  isPaused(): boolean;
  /** True if any overlay or global modal is currently open. */
  isModalOpen(): boolean;
  showToast(text: string, tone?: ToastTone): void;
  destroy(): void;
}

export type { ArcanaId, Difficulty, HeroId, ItemId, MatchConfig, MatchSnapshot, Role, SimEvent, Team };
