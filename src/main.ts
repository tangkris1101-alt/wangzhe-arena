import './styles/main.css';
import './styles/host.css';
import { createUI } from './ui';
import type { GameUI, ScreenName, UiSoundName } from './ui';
import { resolveInitialSettings } from './ui/storage';
import { MatchSimulation } from './game/sim';
import { createAIController, type AIControllerHandle } from './game/sim/ai';
import type {
  Hero,
  HeroId,
  MatchConfig,
  MatchSnapshot,
  Role,
  SimEvent,
  Team,
} from './game/sim/types';
import { GameRenderer } from './game/render/renderer';
import { ShowcaseRenderer } from './game/render/showcase';
import { InputManager } from './game/input';
import { AudioManager } from './game/audio';
import { DEFAULT_SETTINGS, FLOATING_GOLD_REASONS, QUALITY_PRESETS, type GameSettings, type QualityLevel } from './game/data/constants';
import { getHeroDef } from './game/data/heroes';
import { buildSkillAimPreview } from './game/data/aim';
import { formatTime } from './game/sim/math';

const FIXED_DT = 1 / 30;
const MAX_CATCHUP_STEPS = 12;
const HUD_INTERVAL = 0.08;
const MATCH_END_DELAY = 2.4;

interface DebugApi {
  getSnapshot(): MatchSnapshot | null;
  getSim(): MatchSimulation | null;
  getRenderer(): GameRenderer | null;
  getUI(): GameUI | null;
  getAIController(): AIControllerHandle | null;
  getAppState(): {
    screen: ScreenName | null;
    paused: boolean;
    fps: number;
    quality: QualityLevel;
    loading: boolean;
    matchEnded: boolean;
    loop?: { frames: number; pausedFrames: number; steps: number; dtSum: number; lastDt: number; accumulator: number };
  };
  startMatch(overrides?: Partial<MatchConfig>): Promise<void>;
  debugAdvance(seconds: number): void;
  debugWin(team: Team): void;
  finishMatch(): void;
  returnToMenu(): void;
  showScreen(screen: ScreenName): void;
}

declare global {
  interface Window {
    __HONOR_ARENA__?: DebugApi;
  }
}

function uiSoundToSfx(name: UiSoundName): 'click' | 'hover' | 'error' {
  if (name === 'hover') return 'hover';
  if (name === 'error') return 'error';
  return 'click';
}

function detectSoftwareRenderer(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) ?? '');
    return /swiftshader|llvmpipe|software|basic render/i.test(name);
  } catch {
    return false;
  }
}

class HonorArenaApp {
  private ui!: GameUI;
  private input = new InputManager();
  private audio = new AudioManager();
  private settings: GameSettings = resolveInitialSettings();
  private menuShowcase: ShowcaseRenderer | null = null;
  private menuStage: HTMLElement | null = null;
  private selectShowcase: ShowcaseRenderer | null = null;
  private selectStage: HTMLElement | null = null;
  private selectQuality: QualityLevel | null = null;
  private gameStage: HTMLElement | null = null;
  private gameCanvas: HTMLCanvasElement | null = null;
  private gameRenderer: GameRenderer | null = null;
  private sim: MatchSimulation | null = null;
  private ai: AIControllerHandle | null = null;
  private lastMatchConfig: MatchConfig | null = null;
  private screen: ScreenName = 'menu';
  private loopRunning = false;
  private raf = 0;
  private lastFrame = 0;
  private accumulator = 0;
  private hudTimer = 0;
  private matchEnded = false;
  private matchEndDelay = 0;
  private postgameShown = false;
  private inputEnabled = false;
  private lastMoveActive = false;
  private aimSlot: number | null = null;
  private lastHoverId: number | null = null;
  private disposed = false;
  private pendingScreen: ScreenName | null = null;
  private loopStats = { frames: 0, pausedFrames: 0, steps: 0, dtSum: 0, lastDt: 0, accumulator: 0 };
  private realFps = 0;
  private realFpsFrames = 0;
  private realFpsTime = 0;
  private softwareRenderer = false;
  private gameWorldQuality: QualityLevel | null = null;
  private matchStarting = false;
  private matchLoadToken = 0;
  private matchReadyAt = 0;
  private autoQualityMonitorEnabled = true;
  private autoQualitySupported = true;
  private autoQualityChange = false;
  private autoQualityStrikes = 0;
  private lastPerfCheck = 0;
  private loadingEl: HTMLElement | null = null;
  private loadingTitleEl: HTMLElement | null = null;
  private loadingDetailEl: HTMLElement | null = null;
  private loadingBarEl: HTMLElement | null = null;

  constructor() {
    try {
      this.softwareRenderer = detectSoftwareRenderer();
      const params = new URLSearchParams(window.location.search);
      const requestedQuality = params.get('quality');
      const requestedDifficulty = params.get('difficulty');
      // Benchmarks and diagnostics can pin a preset via ?autoQuality=0 so a
      // transient dip is not silently downgraded during measurement.
      if (params.get('autoQuality') === '0') this.autoQualitySupported = false;
      const overrides: Partial<GameSettings> = {};
      if (requestedQuality === 'low' || requestedQuality === 'medium' || requestedQuality === 'high') overrides.quality = requestedQuality;
      if (requestedDifficulty === 'easy' || requestedDifficulty === 'normal' || requestedDifficulty === 'hard') overrides.difficulty = requestedDifficulty;
      this.settings = resolveInitialSettings(overrides);
      if (!overrides.quality && this.softwareRenderer) {
        this.settings = { ...this.settings, quality: 'low' };
      }
      this.audio.setVolumes(this.settings.masterVolume, this.settings.musicVolume, this.settings.sfxVolume);
      this.audio.startMusic('menu');
      this.setupUI();
      this.setupMenuShowcase();
      this.bindGlobalEvents();
      this.screen = this.ui.getScreen();
      this.handleScreenChange(this.screen);
      this.exposeDebugApi();
      this.hideBootScreen();
    } catch (err) {
      console.error('[app] initialization failed', err);
      this.showFatalError(err);
    }
  }

  private setupUI(): void {
    this.ui = createUI({
      container: '#app',
      initialScreen: 'menu',
      initialHeroId: 'houyi',
      initialSettings: this.settings,
      onStartMatch: (config) => {
        void this.startMatch(config);
      },
      onRestart: () => this.restart(),
      onReturnMenu: () => this.returnToMenu(),
      onSettingsChange: (settings) => this.applySettings(settings),
      onSurrender: () => this.surrender(),
      onPauseChange: (paused) => this.handlePauseChange(paused),
      onBuyItem: (itemId) => this.buyItem(itemId),
      onSellItem: (slot) => this.sellItem(slot),
      onLevelUpSkill: (slot) => this.levelUpSkill(slot),
      onRecall: () => this.toggleRecall(),
      onPing: (pos, kind) => {
        const sim = this.sim;
        if (!sim) return;
        const player = sim.getPlayer();
        if (player) sim.ping(player.id, pos, kind);
      },
      onHeroPreviewChange: (heroId) => this.handleHeroPreviewChange(heroId),
      onScreenChange: (screen) => {
        if (!this.ui) {
          this.pendingScreen = screen;
          return;
        }
        this.handleScreenChange(screen);
      },
      onUiSound: (name) => this.audio.play(uiSoundToSfx(name)),
    });
    if (this.pendingScreen) {
      const pending = this.pendingScreen;
      this.pendingScreen = null;
      this.handleScreenChange(pending);
    }
  }

  private setupMenuShowcase(): void {
    const app = document.getElementById('app');
    if (!app) return;
    const stage = document.createElement('div');
    stage.id = 'menu-showcase';
    stage.className = 'host-showcase';
    const canvas = document.createElement('canvas');
    canvas.className = 'host-showcase__canvas';
    canvas.setAttribute('aria-hidden', 'true');
    stage.appendChild(canvas);
    app.appendChild(stage);
    this.menuStage = stage;
    try {
      this.menuShowcase = new ShowcaseRenderer(canvas, this.settings.quality);
      this.menuShowcase.setMode('menu');
      this.menuShowcase.setHero('houyi', 'blue');
    } catch (err) {
      console.error('[app] menu showcase failed', err);
      stage.style.display = 'none';
      return;
    }
  }

  private ensureSelectShowcase(): void {
    if (this.selectShowcase) return;
    if (!this.ui) return;
    const host = document.querySelector<HTMLElement>('#hero-preview-host');
    if (!host) return;
    try {
      host.innerHTML = '';
      const canvas = document.createElement('canvas');
      canvas.className = 'host-preview-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      host.appendChild(canvas);
      const showcase = new ShowcaseRenderer(canvas, this.settings.quality);
      showcase.setMode('select');
      showcase.setHero(this.ui.getSelectedHeroId(), 'blue');
      this.selectShowcase = showcase;
      this.selectStage = host;
      this.selectQuality = this.settings.quality;
    } catch (err) {
      console.error('[app] hero showcase failed', err);
    }
  }

  private disposeSelectShowcase(): void {
    this.selectShowcase?.dispose();
    this.selectShowcase = null;
    this.selectStage = null;
    this.selectQuality = null;
  }

  private handleHeroPreviewChange(heroId: HeroId): void {
    if (!this.selectShowcase) return;
    this.selectShowcase.setHero(heroId, 'blue');
  }

  private startMenuShowcase(): void {
    this.menuShowcase?.start();
  }

  private bindGlobalEvents(): void {
    const unlock = (): void => {
      this.audio.unlock();
      if (this.ui) {
        const settings = this.ui.getSettings();
        this.audio.setVolumes(settings.masterVolume, settings.musicVolume, settings.sfxVolume);
      }
    };
    window.addEventListener('pointerdown', unlock.bind(this));
    window.addEventListener('keydown', unlock.bind(this));
    this.input.onGesture = unlock.bind(this);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.ui && this.ui.getScreen() === 'game' && !this.ui.isPaused() && !this.matchEnded) {
        this.ui.setPauseMenu(true);
      }
    });
    window.addEventListener('beforeunload', () => this.cleanup());
  }

  private hideBootScreen(): void {
    const boot = document.getElementById('boot-screen');
    if (!boot) return;
    const bar = document.getElementById('boot-progress');
    if (bar) bar.style.width = '100%';
    window.setTimeout(() => boot.classList.add('is-hidden'), 350);
    window.setTimeout(() => boot.remove(), 1000);
  }

  private showFatalError(err: unknown): void {
    const app = document.getElementById('app');
    if (!app) return;
    const message = err instanceof Error ? err.message : String(err);
    const overlay = document.createElement('div');
    overlay.className = 'host-fatal';
    overlay.innerHTML = `
      <div class="host-fatal__panel">
        <h1>王者峡谷 · 重燃</h1>
        <p>未能启动 3D 渲染器。请使用支持 WebGL 2 的现代桌面浏览器（Chrome / Edge / Firefox），并确认已开启硬件加速。</p>
        <code>${message.replace(/[<>&]/g, '')}</code>
        <button type="button" onclick="location.reload()">重新加载</button>
      </div>
    `;
    app.appendChild(overlay);
  }

  private handleScreenChange(screen: ScreenName): void {
    this.screen = screen;
    if (screen !== 'game') {
      this.clearAim();
      this.setHoveredEnemy(null);
    }
    if (this.gameStage && screen !== 'game') this.gameStage.classList.remove('is-active');
    if (this.menuStage) this.menuStage.style.display = screen === 'menu' ? 'block' : 'none';
    if (screen === 'menu') {
      this.menuShowcase?.start();
      this.audio.startMusic('menu');
    } else {
      this.menuShowcase?.stop();
    }
    if (screen === 'heroSelect') {
      this.ensureSelectShowcase();
      this.selectShowcase?.start();
      this.audio.startMusic('menu');
      const host = this.selectStage;
      if (host && this.selectShowcase) {
        requestAnimationFrame(() => {
          if (host && this.selectShowcase && host.clientWidth > 0) {
            this.selectShowcase.resize(host.clientWidth, host.clientHeight);
          }
        });
      }
    } else {
      this.selectShowcase?.stop();
    }
    if (screen === 'game') {
      this.gameStage?.classList.add('is-active');
      this.gameRenderer?.resize(window.innerWidth, window.innerHeight);
      this.input.setEnabled(!this.ui.isPaused());
      this.inputEnabled = !this.ui.isPaused();
      this.audio.startMusic('battle');
      this.startLoop();
    } else if (screen === 'postgame') {
      this.stopLoop();
      this.input.detach();
      this.inputEnabled = false;
      if (this.gameStage) this.gameStage.classList.remove('is-active');
    } else {
      this.stopLoop();
      this.input.detach();
      this.inputEnabled = false;
    }
  }

  private async startMatch(config: MatchConfig): Promise<void> {
    if (this.matchStarting) return;
    this.matchStarting = true;
    const token = ++this.matchLoadToken;
    this.clearAim();
    this.setHoveredEnemy(null);
    try {
      this.audio.unlock();
      this.showMatchLoading('正在进入王者峡谷', '整理战场…', 8);
      await this.nextPaint();
      if (token !== this.matchLoadToken) return;

      const seed = config.seed ?? Math.floor(Math.random() * 1_000_000) + 1;
      this.lastMatchConfig = { ...config, seed };

      // Reuse the world, geometry caches and compiled shader programs when the
      // renderer was built for the current quality. Rematches and menu → match
      // are then nearly instant; a quality change still rebuilds the world.
      const keepRenderer = !!this.gameRenderer && this.gameWorldQuality === this.settings.quality;
      this.teardownMatch(keepRenderer);
      this.setMatchLoading('模拟对局与 AI…', 20);
      this.sim = new MatchSimulation(this.lastMatchConfig);
      {
        const player = this.sim.getPlayer();
        this.sim.setAutoLevel(player.id, this.settings.autoLevel);
        this.sim.setAutoAttack(player.id, this.settings.autoAttack);
        this.sim.setAutoBuy(player.id, this.settings.autoBuy);
      }
      try {
        this.ai = createAIController(this.sim, this.lastMatchConfig.difficulty, seed);
      } catch (err) {
        console.error('[app] AI controller failed to start', err);
        this.ai = null;
        this.ui.showToast('人机 AI 启动异常，对局仍可继续', 'danger');
      }

      this.setMatchLoading(keepRenderer ? '恢复战场与英雄…' : '构建峡谷与场景模型…', 36);
      await this.nextPaint();
      if (token !== this.matchLoadToken) return;
      this.ensureGameRenderer();
      this.gameStage?.classList.add('is-active');
      this.gameRenderer?.resize(window.innerWidth, window.innerHeight);
      this.gameRenderer?.setCameraShakeEnabled(this.settings.cameraShake);

      this.setMatchLoading('部署英雄、防御塔与野怪…', 55);
      await this.nextPaint();
      if (token !== this.matchLoadToken) return;
      this.gameRenderer?.setMatch(this.sim);

      if (this.gameRenderer && !this.gameRenderer.isPrecompiled()) {
        this.setMatchLoading('编译着色器并预热画面…', 72);
        await this.nextPaint();
        if (token !== this.matchLoadToken) return;
        await this.gameRenderer.precompile();
        if (token !== this.matchLoadToken) return;
      }

      this.setMatchLoading('进入战场…', 96);
      await this.nextPaint();
      if (token !== this.matchLoadToken) return;

      if (this.gameCanvas) this.input.attach(this.gameCanvas);
      this.input.setEnabled(true);
      this.inputEnabled = true;
      this.accumulator = 0;
      this.hudTimer = 0;
      this.lastMoveActive = false;
      this.matchEnded = false;
      this.matchEndDelay = 0;
      this.postgameShown = false;
      this.autoQualityMonitorEnabled = this.autoQualitySupported;
      this.autoQualityStrikes = 0;
      this.lastPerfCheck = 0;
      this.matchReadyAt = performance.now();
      this.stopLoop();
      this.ui.showScreen('game');
      this.startLoop();
      this.refreshHud();
      this.audio.startMusic('battle');
      window.setTimeout(() => {
        if (this.ui.getScreen() === 'game') {
          this.ui.showToast('WASD 移动 · 左键普攻 · Q/E/R/F 技能 · 右键移动/攻击 · B 回城', 'info');
        }
      }, 500);
    } catch (err) {
      console.error('[app] startMatch failed', err);
      this.ui?.showToast(`对局启动失败：${err instanceof Error ? err.message : '未知错误'}`, 'danger');
      this.gameRenderer?.clearMatch();
      this.gameStage?.classList.remove('is-active');
      this.stopLoop();
      this.ai?.dispose?.();
      this.ai = null;
      this.sim = null;
    } finally {
      this.matchStarting = false;
      this.hideMatchLoading();
    }
  }

  private restart(): void {
    const config = this.lastMatchConfig ?? this.ui.getSelectedConfig();
    void this.startMatch({ ...config, seed: Math.floor(Math.random() * 1_000_000) + 1 });
  }

  private ensureGameRenderer(): void {
    if (this.gameRenderer && this.gameCanvas && this.gameStage) return;
    const app = document.getElementById('app');
    if (!app) throw new Error('missing #app');
    const stage = document.createElement('div');
    stage.id = 'game-stage';
    stage.className = 'host-game-stage is-active';
    const canvas = document.createElement('canvas');
    canvas.id = 'game-canvas';
    canvas.className = 'host-game-canvas';
    stage.appendChild(canvas);
    app.appendChild(stage);
    const renderer = new GameRenderer({
      canvas,
      quality: this.settings.quality,
      cameraShake: this.settings.cameraShake,
      softwareMode: this.softwareRenderer,
    });
    this.gameStage = stage;
    this.gameCanvas = canvas;
    this.gameRenderer = renderer;
    this.gameWorldQuality = this.settings.quality;
  }

  private teardownMatch(keepRenderer: boolean): void {
    this.stopLoop();
    this.input.detach();
    this.inputEnabled = false;
    this.lastMoveActive = false;
    this.ai?.dispose?.();
    this.ai = null;
    this.sim = null;
    this.matchEnded = false;
    this.matchEndDelay = 0;
    this.postgameShown = false;
    this.autoQualityStrikes = 0;
    if (keepRenderer) {
      this.gameRenderer?.clearMatch();
      this.gameStage?.classList.remove('is-active');
    } else {
      this.disposeGameRenderer();
    }
  }

  private disposeGameRenderer(): void {
    this.gameRenderer?.dispose();
    this.gameRenderer = null;
    this.gameWorldQuality = null;
    this.gameCanvas = null;
    this.gameStage?.remove();
    this.gameStage = null;
  }

  private returnToMenu(): void {
    this.matchLoadToken++;
    this.teardownMatch(true);
    this.ui.showScreen('menu');
    this.audio.startMusic('menu');
  }

  private ensureLoadingOverlay(): void {
    if (this.loadingEl) return;
    const el = document.createElement('div');
    el.id = 'match-loading';
    el.className = 'host-loading';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    const panel = document.createElement('div');
    panel.className = 'host-loading__panel';
    const seal = document.createElement('div');
    seal.className = 'host-loading__seal';
    seal.textContent = '王';
    seal.setAttribute('aria-hidden', 'true');
    const title = document.createElement('h2');
    title.className = 'host-loading__title';
    title.textContent = '正在进入王者峡谷';
    const detail = document.createElement('p');
    detail.className = 'host-loading__detail';
    const bar = document.createElement('div');
    bar.className = 'host-loading__bar';
    const fill = document.createElement('span');
    fill.className = 'host-loading__bar-fill';
    bar.appendChild(fill);
    const hint = document.createElement('p');
    hint.className = 'host-loading__hint';
    hint.textContent = '首次进入会编译场景着色器，可能需要几秒；之后的重新开局会复用缓存。';
    panel.append(seal, title, detail, bar, hint);
    el.appendChild(panel);
    document.body.appendChild(el);
    this.loadingEl = el;
    this.loadingTitleEl = title;
    this.loadingDetailEl = detail;
    this.loadingBarEl = fill;
  }

  private showMatchLoading(title: string, detail: string, progress: number): void {
    this.ensureLoadingOverlay();
    if (!this.loadingEl) return;
    if (this.loadingTitleEl) this.loadingTitleEl.textContent = title;
    if (this.loadingDetailEl) this.loadingDetailEl.textContent = detail;
    if (this.loadingBarEl) this.loadingBarEl.style.width = `${progress}%`;
    this.loadingEl.classList.add('is-visible');
    this.loadingEl.setAttribute('aria-busy', 'true');
  }

  private setMatchLoading(detail: string, progress: number): void {
    if (this.loadingDetailEl) this.loadingDetailEl.textContent = detail;
    if (this.loadingBarEl) this.loadingBarEl.style.width = `${progress}%`;
  }

  private hideMatchLoading(): void {
    if (!this.loadingEl) return;
    this.loadingEl.classList.remove('is-visible');
    this.loadingEl.setAttribute('aria-busy', 'false');
    if (this.loadingBarEl) this.loadingBarEl.style.width = '0%';
  }

  private removeLoadingOverlay(): void {
    this.loadingEl?.remove();
    this.loadingEl = null;
    this.loadingTitleEl = null;
    this.loadingDetailEl = null;
    this.loadingBarEl = null;
  }

  /** Yield long enough for the browser to paint the loading overlay / spinner. */
  private nextPaint(): Promise<void> {
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      requestAnimationFrame(() => window.setTimeout(done, 0));
      window.setTimeout(done, 120);
    });
  }

  private samplePerformance(now: number, paused: boolean): void {
    if (paused) {
      this.autoQualityStrikes = 0;
      return;
    }
    if (!this.autoQualityMonitorEnabled || this.matchStarting) return;
    if (this.settings.quality === 'low') return;
    if (now - this.matchReadyAt < 5000) return;
    if (now - this.lastPerfCheck < 500) return;
    this.lastPerfCheck = now;
    if (document.visibilityState !== 'visible') return;
    if (this.realFps > 0 && this.realFps < 35) {
      this.autoQualityStrikes++;
      if (this.autoQualityStrikes >= 3) this.downgradeQualityForPerformance();
    } else {
      this.autoQualityStrikes = 0;
    }
  }

  private downgradeQualityForPerformance(): void {
    const current = this.settings.quality;
    if (current === 'low') return;
    const next: QualityLevel = current === 'high' ? 'medium' : 'low';
    this.autoQualityStrikes = 0;
    this.autoQualityChange = true;
    try {
      this.ui.updateSettings({ quality: next });
    } finally {
      this.autoQualityChange = false;
    }
    const label = QUALITY_PRESETS[next].label;
    this.ui.showToast(
      `检测到帧率偏低（约 ${Math.max(1, Math.round(this.realFps))} FPS），已自动切换为「${label}」画质；可在设置中改回`,
      'gold',
    );
  }

  private surrender(): void {
    if (!this.sim || this.sim.state.phase !== 'playing') return;
    this.sim.surrender('blue');
    this.flushEvents();
    this.refreshHud();
    this.queueMatchEnd();
  }

  private buyItem(itemId: Parameters<MatchSimulation['buyItem']>[1]): void {
    if (!this.sim) return;
    const player = this.sim.getPlayer();
    const ok = this.sim.buyItem(player.id, itemId);
    if (!ok) this.audio.play('error');
    this.flushEvents();
    this.refreshHud();
  }

  private sellItem(slot: number): void {
    if (!this.sim) return;
    const player = this.sim.getPlayer();
    const ok = this.sim.sellItem(player.id, slot);
    if (!ok) this.audio.play('error');
    this.flushEvents();
    this.refreshHud();
  }

  private levelUpSkill(slot: number): void {
    if (!this.sim) return;
    const player = this.sim.getPlayer();
    const ok = this.sim.levelUpSkill(player.id, slot);
    if (!ok) this.audio.play('error');
    this.flushEvents();
    this.refreshHud();
  }

  private toggleRecall(): void {
    if (!this.sim) return;
    const player = this.sim.getPlayer();
    if (!player.alive) return;
    if (player.recall.active) this.sim.cancelRecall(player.id);
    else this.sim.startRecall(player.id);
    this.flushEvents();
    this.refreshHud();
  }

  private handlePauseChange(paused: boolean): void {
    if (!this.ui) return;
    const shouldEnable = !paused && this.ui.getScreen() === 'game';
    if (this.screen === 'game' && shouldEnable !== this.inputEnabled) {
      this.input.setEnabled(shouldEnable);
      this.inputEnabled = shouldEnable;
      if (!shouldEnable) {
        this.lastMoveActive = false;
        this.gameRenderer?.setAimIndicator(null);
        this.gameRenderer?.setHoveredEntity(null);
        this.clearAim();
        this.setHoveredEnemy(null);
      }
    }
    // Pausing (Esc menu, shop, scoreboard, settings, hidden tab) silences the
    // score completely; resuming picks the current mood back up. SFX / UI
    // clicks stay available so menus still feel responsive. The paused flag
    // is cleared unconditionally because syncing happens while leaving the
    // match screen too (e.g. returning to the lobby from the pause menu).
    this.audio.setMusicPaused(paused);
  }

  private applySettings(settings: GameSettings): void {
    const qualityChanged = settings.quality !== this.settings.quality;
    const userQualityChange = qualityChanged && !this.autoQualityChange;
    this.settings = { ...settings };
    this.audio.setVolumes(
      settings.masterVolume,
      settings.musicVolume,
      settings.sfxVolume,
    );
    if (this.gameRenderer) {
      this.gameRenderer.setQuality(settings.quality);
      this.gameRenderer.setCameraShakeEnabled(settings.cameraShake);
    }
    if (this.sim) {
      const player = this.sim.getPlayer();
      if (player) {
        this.sim.setAutoLevel(player.id, settings.autoLevel);
        this.sim.setAutoAttack(player.id, settings.autoAttack);
        this.sim.setAutoBuy(player.id, settings.autoBuy);
      }
    }
    if (qualityChanged) {
      if (this.screen === 'game') {
        if (userQualityChange) {
          // Respect a manual choice for the rest of this match instead of
          // immediately auto-downgrading it again.
          this.autoQualityMonitorEnabled = false;
          this.ui.showToast('画质已切换，场景细节将在下一局完全生效', 'info');
        }
      } else {
        // The cached game world was built for the old preset; rebuild it on
        // the next match so grass density and small decorations match.
        this.disposeGameRenderer();
        if (this.screen === 'menu') {
          this.menuShowcase?.dispose();
          this.menuShowcase = null;
          this.menuStage?.remove();
          this.menuStage = null;
          this.setupMenuShowcase();
          this.startMenuShowcase();
        } else if (this.screen === 'heroSelect') {
          this.disposeSelectShowcase();
          this.ensureSelectShowcase();
          this.selectShowcase?.start();
        }
      }
    }
  }

  private startLoop(): void {
    if (this.loopRunning || this.disposed) return;
    this.loopRunning = true;
    this.lastFrame = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  private stopLoop(): void {
    this.loopRunning = false;
    cancelAnimationFrame(this.raf);
  }

  private readonly loop = (now: number): void => {
    if (!this.loopRunning || this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    if (this.ui?.getScreen() !== 'game' || !this.sim || !this.gameRenderer) return;
    const rawDt = Math.max(0.001, (now - this.lastFrame) / 1000);
    const dt = Math.min(0.05, rawDt);
    this.lastFrame = now;
    this.realFpsFrames++;
    this.realFpsTime += rawDt;
    if (this.realFpsTime >= 0.5) {
      this.realFps = this.realFpsFrames / this.realFpsTime;
      this.realFpsFrames = 0;
      this.realFpsTime = 0;
    }
    this.loopStats.frames++;
    this.loopStats.dtSum += dt;
    this.loopStats.lastDt = dt;
    const paused = this.ui.isPaused();
    if (paused) this.loopStats.pausedFrames++;
    this.samplePerformance(now, paused);
    if (paused !== !this.inputEnabled) {
      this.input.setEnabled(!paused);
      this.inputEnabled = !paused;
    }
    if (!paused) {
      this.processInput();
      // Drop any unconsumed one-frame presses (e.g. keys pressed while dead).
      this.input.endFrame();
      this.accumulator += Math.min(rawDt, 0.75);
      let steps = 0;
      while (this.accumulator >= FIXED_DT && steps < MAX_CATCHUP_STEPS && this.sim.state.phase === 'playing') {
        this.sim.step(FIXED_DT);
        this.ai?.update(FIXED_DT);
        this.accumulator -= FIXED_DT;
        steps++;
      }
      this.loopStats.steps += steps;
      this.loopStats.accumulator = this.accumulator;
      if (this.accumulator > FIXED_DT * 24) this.accumulator = 0;
      this.flushEvents();
      if (this.sim.state.phase === 'ended') this.queueMatchEnd();
    } else {
      this.clearAim();
      this.flushEvents();
    }
    if (this.matchEnded && !this.postgameShown && !paused) {
      this.matchEndDelay -= Math.min(rawDt, 0.25);
      if (this.matchEndDelay <= 0) {
        this.finishMatch();
        return;
      }
    }
    const mouse = this.input.getMouse();
    this.gameRenderer.update(paused ? 0 : dt, this.sim, { x: mouse.ndcX, y: mouse.ndcY });
    this.hudTimer -= rawDt;
    if (this.hudTimer <= 0) {
      this.refreshHud();
      this.hudTimer = HUD_INTERVAL;
    }
  };

  private clearAim(): void {
    if (this.aimSlot == null) return;
    this.aimSlot = null;
    this.gameRenderer?.setSkillPreview(null);
    this.ui?.setAimState(null);
  }

  private setHoveredEnemy(id: number | null): void {
    if (this.lastHoverId === id) return;
    this.lastHoverId = id;
    this.ui?.setHoveredEnemy(id);
  }

  /** Cheap pre-check so blocked skills give their real failure feedback immediately. */
  private canBeginAim(player: Hero, slot: number): boolean {
    const def = getHeroDef(player.heroId)?.skills[slot];
    if (!def || !player.alive) return false;
    if (player.channel || player.dash) return false;
    if (player.skillLevels[slot] <= 0 || player.skillCooldowns[slot] > 0.001) return false;
    if (def.requiresStacks && player.passiveStacks < def.requiresStacks) return false;
    const lvl = Math.min(player.skillLevels[slot], def.manaCost.length);
    const cost = def.manaCost[Math.max(0, lvl - 1)] ?? 0;
    if (player.mp + 1e-6 < cost) return false;
    return !player.statuses.some(
      (s) => s.kind === 'stun' || s.kind === 'knockup' || s.kind === 'charm' || s.kind === 'taunt' || s.kind === 'silence',
    );
  }

  private castSkillSlot(slot: number, aim: { x: number; z: number }, hoverId: number | null, player: Hero): void {
    const sim = this.sim;
    if (!sim) return;
    const ok = sim.castSkill(player.id, slot, aim, hoverId);
    if (!ok) this.audio.play('error');
    this.flushEvents();
    this.refreshHud();
  }

  private handleSkillPress(slot: number, aim: { x: number; z: number }, hoverId: number | null, player: Hero): void {
    const sim = this.sim;
    if (!sim) return;
    const def = getHeroDef(player.heroId)?.skills[slot];
    if (!def) return;
    // Self skills cast on press; blocked skills run the real castSkill path so
    // the player gets the usual skillFail feedback instead of an aim ring.
    if (def.targeting === 'self' || !this.canBeginAim(player, slot)) {
      this.castSkillSlot(slot, aim, hoverId, player);
      return;
    }
    this.aimSlot = slot;
    this.gameRenderer?.setSkillPreview(buildSkillAimPreview(def, player.pos, aim));
    this.ui?.setAimState({ slot, key: def.key, name: def.name, color: def.color });
  }

  private processInput(): void {
    const sim = this.sim;
    const renderer = this.gameRenderer;
    if (!sim || !renderer) return;
    const player = sim.getPlayer();
    if (!player) return;
    const input = this.input;
    const mouse = input.getMouse();
    const aim = renderer.screenToWorld(mouse.x, mouse.y);

    if (sim.state.phase !== 'playing') {
      this.clearAim();
      renderer.setAimIndicator(null);
      renderer.setHoveredEntity(null);
      this.setHoveredEnemy(null);
      return;
    }

    const hoverId = renderer.pickEnemyAt(mouse.x, mouse.y, sim, player.team as Team);
    renderer.setAimIndicator(aim);
    renderer.setHoveredEntity(hoverId);
    this.setHoveredEnemy(hoverId);

    const wheel = input.consumeWheel();
    if (wheel) renderer.cameraController.zoomBy(wheel * 0.0007);
    if (input.consumeKey('Space')) renderer.cameraController.snapTo(player.pos);

    // Tactical gather ping at the cursor (allowed while dead / in fountain).
    if (input.consumeKey('KeyG')) {
      sim.ping(player.id, aim, 'onMyWay');
      this.flushEvents();
      this.refreshHud();
    }

    if (!player.alive) {
      this.clearAim();
      if (this.lastMoveActive) {
        sim.setMoveDirection(player.id, null);
        this.lastMoveActive = false;
      }
      return;
    }

    // Movement: WASD / arrows. Right-click paths are left intact when no key is held.
    const move = input.getMoveVector();
    if (move.x !== 0 || move.z !== 0) {
      sim.setMoveDirection(player.id, move);
      this.lastMoveActive = true;
    } else if (this.lastMoveActive) {
      sim.setMoveDirection(player.id, null);
      this.lastMoveActive = false;
    }

    const pressedSlot = input.consumeSkillPress();
    const releasedSlot = input.consumeSkillRelease();
    const rightPressed = input.consumeMousePressed(2);

    // Skills: Q/E/R/F or 1/2/3/4; Ctrl+key levels the skill manually.
    if (pressedSlot !== null && input.isCtrlDown()) {
      this.clearAim();
      if (!sim.levelUpSkill(player.id, pressedSlot)) this.audio.play('error');
      this.flushEvents();
      this.refreshHud();
    } else if (pressedSlot !== null) {
      this.clearAim();
      this.handleSkillPress(pressedSlot, aim, hoverId, player);
    }

    // Held skill: preview follows the cursor; release casts; right click cancels.
    let rightConsumedByAim = false;
    if (this.aimSlot != null) {
      const slot = this.aimSlot;
      if (rightPressed) {
        this.clearAim();
        rightConsumedByAim = true;
      } else {
        const def = getHeroDef(player.heroId)?.skills[slot];
        if (!def) {
          this.clearAim();
        } else if (releasedSlot === slot || !input.isSkillDown(slot)) {
          this.castSkillSlot(slot, aim, hoverId, player);
          this.clearAim();
        } else {
          renderer.setSkillPreview(buildSkillAimPreview(def, player.pos, aim));
        }
      }
    }

    // Basic attack: left click on enemy or nearest enemy in range; hold to repeat.
    // Left clicks are ignored while aiming a skill to avoid accidental attacks.
    if (this.aimSlot == null) {
      if (input.consumeMousePressed(0)) {
        sim.basicAttack(player.id, hoverId);
      } else if (input.isMouseDown(0) && player.attackCooldown <= 0) {
        sim.basicAttack(player.id, hoverId);
      }
    }

    // Right click: attack enemy under cursor, otherwise move to ground point.
    if (rightPressed && !rightConsumedByAim && this.aimSlot == null) {
      if (hoverId) sim.commandAttack(player.id, hoverId);
      else sim.commandMove(player.id, aim);
    }

    // Recall (B).
    if (input.consumeKey('KeyB')) {
      this.clearAim();
      if (player.recall.active) sim.cancelRecall(player.id);
      else sim.startRecall(player.id);
      this.refreshHud();
    }
  }

  private flushEvents(): void {
    if (!this.sim) return;
    const events = this.sim.drainEvents();
    if (events.length === 0) return;
    this.gameRenderer?.handleEvents(events);
    this.ui?.handleEvents(events);
    this.audio.handleEvents(events);
    this.spawnFloatingNumbers(events);
    for (const event of events) {
      if (event.type === 'matchEnd') {
        this.matchEnded = true;
        if (this.matchEndDelay <= 0) this.matchEndDelay = MATCH_END_DELAY;
      } else if (event.type === 'crystalDestroyed') {
        this.matchEnded = true;
        if (this.matchEndDelay <= 0) this.matchEndDelay = MATCH_END_DELAY;
      }
    }
  }

  private spawnFloatingNumbers(events: SimEvent[]): void {
    const renderer = this.gameRenderer;
    const sim = this.sim;
    if (!renderer || !sim || !this.ui) return;
    const playerId = sim.state.playerEntityId;
    for (const event of events) {
      if (event.type === 'damage') {
        const target = sim.getEntity(event.targetId);
        const y = target?.kind === 'hero' ? 2.3 : target?.kind === 'tower' || target?.kind === 'crystal' ? 3.2 : target?.kind === 'monster' ? 2.0 : 1.3;
        const p = renderer.projectToScreen(event.pos, y);
        if (!p.visible) continue;
        const jitter = (Math.random() - 0.5) * 26;
        if (event.absorbed > 0 && event.amount <= 0) {
          this.ui.spawnDamageNumber(p.x + jitter, p.y - 10, `护盾 -${Math.round(event.absorbed)}`, 'absorb');
        } else {
          const kind = event.crit ? 'crit' : event.damageType;
          const text = event.crit ? `暴击 -${Math.round(event.amount)}` : `-${Math.round(event.amount)}`;
          this.ui.spawnDamageNumber(p.x + jitter, p.y - 10, text, kind);
        }
      } else if (event.type === 'heal' || event.type === 'regen') {
        const p = renderer.projectToScreen(event.pos, 2.0);
        if (p.visible) {
          this.ui.spawnDamageNumber(p.x + (Math.random() - 0.5) * 24, p.y - 12, `+${Math.round(event.amount)}`, 'heal');
        }
      } else if (event.type === 'shield') {
        const p = renderer.projectToScreen(event.pos, 2.0);
        if (p.visible) {
          this.ui.spawnDamageNumber(p.x + (Math.random() - 0.5) * 24, p.y - 14, `+${Math.round(event.amount)} 护盾`, 'shield');
        }
      } else if (
        event.type === 'gold' &&
        event.heroId === playerId &&
        event.amount > 0 &&
        FLOATING_GOLD_REASONS.includes(event.reason)
      ) {
        const recipient = sim.getEntity(event.heroId);
        const p = renderer.projectToScreen(recipient?.pos ?? sim.getPlayer().pos, 2.6);
        if (p.visible) this.ui.spawnDamageNumber(p.x + 16, p.y - 18, `+${Math.round(event.amount)} 金币`, 'gold');
      }
    }
  }

  private refreshHud(): void {
    if (!this.sim || !this.ui) return;
    const snapshot = this.sim.getSnapshot();
    this.ui.updateHud(snapshot);
    const bounds = this.gameRenderer?.getViewBounds();
    this.ui.updateMinimap({
      units: snapshot.minimap,
      towers: snapshot.towers,
      bosses: snapshot.bosses,
      viewport: bounds
        ? { x: bounds.minX, z: bounds.minZ, w: bounds.maxX - bounds.minX, h: bounds.maxZ - bounds.minZ }
        : undefined,
    });
  }

  private queueMatchEnd(): void {
    if (!this.sim || this.sim.state.phase !== 'ended') return;
    if (!this.matchEnded) this.matchEnded = true;
    if (this.matchEndDelay <= 0) this.matchEndDelay = MATCH_END_DELAY;
  }

  private finishMatch(): void {
    if (!this.sim || this.postgameShown) return;
    this.postgameShown = true;
    this.matchEnded = true;
    const snapshot = this.sim.getSnapshot();
    const winner = snapshot.winner;
    const playerTeam: Team = 'blue';
    const victory = winner === playerTeam;
    this.audio.startMusic(victory ? 'victory' : 'defeat');
    const elapsed = formatTime(snapshot.time);
    this.ui.showPostgame(snapshot, playerTeam, {
      title: victory ? '胜利' : '失败',
      subtitle: victory
        ? `敌方水晶已在 ${elapsed} 被摧毁 · 恭喜拿下本局`
        : `我方水晶在 ${elapsed} 被摧毁 · 调整阵容再战一场`,
    });
  }

  private exposeDebugApi(): void {
    window.__HONOR_ARENA__ = {
      getSnapshot: () => (this.sim ? this.sim.getSnapshot() : null),
      getSim: () => this.sim,
      getRenderer: () => this.gameRenderer,
      getUI: () => this.ui,
      getAIController: () => this.ai,
      getAppState: () => ({
        screen: this.screen,
        paused: this.ui ? this.ui.isPaused() : false,
        fps: this.realFps,
        quality: this.settings.quality,
        loading: this.matchStarting,
        matchEnded: this.matchEnded,
        loop: { ...this.loopStats },
      }),
      startMatch: (overrides = {}) => {
        const base = this.ui.getSelectedConfig();
        return this.startMatch({ ...base, ...overrides });
      },
      debugAdvance: (seconds: number) => {
        if (!this.sim) return;
        this.sim.debugAdvance(seconds);
        this.flushEvents();
        this.refreshHud();
        if (this.sim.state.phase === 'ended') this.queueMatchEnd();
      },
      debugWin: (team: Team) => {
        if (!this.sim) return;
        this.sim.debugWin(team);
        this.flushEvents();
        this.refreshHud();
        if (this.sim.state.phase === 'ended') this.queueMatchEnd();
      },
      finishMatch: () => {
        if (this.sim?.state.phase === 'ended') {
          this.matchEndDelay = 0;
          this.finishMatch();
        }
      },
      returnToMenu: () => this.returnToMenu(),
      showScreen: (screen: ScreenName) => this.ui?.showScreen(screen),
    };
  }

  private cleanup(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.matchLoadToken++;
    this.stopLoop();
    this.input.detach();
    this.audio.dispose();
    this.disposeGameRenderer();
    this.removeLoadingOverlay();
    this.menuShowcase?.dispose();
    this.selectShowcase?.dispose();
    this.ui?.destroy();
  }
}

window.addEventListener('DOMContentLoaded', () => {
  void new HonorArenaApp();
});
