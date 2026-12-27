import { DIFFICULTY_INFO, GAME_SUBTITLE, GAME_TITLE, GAME_VERSION } from '../game/data/constants';
import { ICONS, cloudSvg, icon, ornament, scaleWaveSvg, seal, sealIcon } from './art';
import type { UIHost } from './types';
import { ParticleField } from './particles';

/**
 * Main menu — transparent overlay designed to sit on top of the host's 3D
 * showcase scene. Left column: title + actions; right edge: vertical poem +
 * seal; bottom: version + non-official disclaimer.
 */
export class MenuScreen {
  readonly el: HTMLElement;
  private readonly particles: ParticleField;
  private readonly version: string;

  constructor(private readonly host: UIHost) {
    this.version = host.options.version ?? GAME_VERSION;
    this.el = document.createElement('section');
    this.el.className = 'ui-screen screen-menu';
    this.el.dataset.ui = 'menu';
    this.el.setAttribute('aria-label', '主菜单');

    this.el.innerHTML = `
      <canvas class="menu-particles" aria-hidden="true"></canvas>
      <div class="menu-shade" aria-hidden="true"></div>
      <div class="menu-grain" aria-hidden="true"></div>
      <div class="menu-scales" aria-hidden="true">${scaleWaveSvg(9, 4)}</div>
      <div class="menu-cloud menu-cloud--tl" aria-hidden="true">${cloudSvg()}</div>
      <div class="menu-cloud menu-cloud--br" aria-hidden="true">${cloudSvg()}</div>
      <div class="menu-watermark" aria-hidden="true">燃</div>

      <header class="menu-top">
        <div class="menu-brand">
          ${seal('王', 'seal--sm seal--gold')}
          <div class="menu-brand__txt">
            <b>${GAME_TITLE.replace(/\s*·\s*/, ' · ')}</b>
            <span>${GAME_SUBTITLE}</span>
          </div>
        </div>
        <div class="menu-top__chips">
          <span class="menu-chip"><i class="menu-chip__dot menu-chip__dot--cyan"></i>5V5 东方幻想 MOBA</span>
          <span class="menu-chip" data-menu-difficulty><i class="menu-chip__dot menu-chip__dot--gold"></i>当前难度 · 普通</span>
        </div>
      </header>

      <main class="menu-main">
        <div class="menu-hero">
          <div class="menu-eyebrow menu-anim" style="--i:0">
            <i class="menu-eyebrow__line"></i>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8 21.2 12 12 21.2 2.8 12 12 2.8Z" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M12 8.3 15.7 12 12 15.7 8.3 12 12 8.3Z" fill="currentColor"/></svg>
            <span>东方幻想 · 五人竞技 · 峡谷重燃</span>
            <i class="menu-eyebrow__line menu-eyebrow__line--r"></i>
          </div>

          <h1 class="menu-title menu-anim" style="--i:1" aria-label="${GAME_TITLE}">
            <span class="menu-title__main">王者峡谷</span>
            <span class="menu-title__dot" aria-hidden="true">·</span>
            <span class="menu-title__fate">重燃</span>
            <span class="menu-title__spark menu-title__spark--a" aria-hidden="true">${ICONS.spark}</span>
            <span class="menu-title__spark menu-title__spark--b" aria-hidden="true">${ICONS.spark}</span>
          </h1>

          <div class="menu-en menu-anim" style="--i:2">
            <i></i><span>HONOR ARENA : REFORGED</span><i></i>
          </div>

          <p class="menu-tagline menu-anim" style="--i:3">
            执刃入峡谷，以荣耀之名，<em>重燃</em>这一局。
          </p>

          <nav class="menu-actions menu-anim" style="--i:4" aria-label="主菜单操作">
            <button type="button" class="menu-start" data-menu="start">
              <span class="menu-start__emblem">${sealIcon('play', 'seal--gold')}</span>
              <span class="menu-start__txt">
                <b>开始对局</b>
                <em>START MATCH · 5V5</em>
              </span>
              <span class="menu-start__chev">${ICONS.chevronRight}</span>
            </button>

            <div class="menu-links">
              <button type="button" class="menu-link" data-menu="codex">
                <span class="menu-link__emblem" style="--ec:#6fe6ff">${ICONS.book}</span>
                <span class="menu-link__txt"><b>英雄图鉴</b><em>HERO CODEX</em></span>
                <span class="menu-link__chev">${ICONS.chevronRight}</span>
              </button>
              <button type="button" class="menu-link" data-menu="guide">
                <span class="menu-link__emblem" style="--ec:#e8c477">${ICONS.compass}</span>
                <span class="menu-link__txt"><b>玩法说明</b><em>HOW TO PLAY</em></span>
                <span class="menu-link__chev">${ICONS.chevronRight}</span>
              </button>
              <button type="button" class="menu-link" data-menu="settings">
                <span class="menu-link__emblem" style="--ec:#b18cff">${ICONS.gear}</span>
                <span class="menu-link__txt"><b>设置</b><em>SETTINGS</em></span>
                <span class="menu-link__chev">${ICONS.chevronRight}</span>
              </button>
            </div>
          </nav>

          <div class="menu-facts menu-anim" style="--i:5">
            <span><b>10</b> 位英雄</span><i></i>
            <span><b>24</b> 件装备</span><i></i>
            <span><b>5</b> 套铭文</span><i></i>
            <span><b>3</b> 路兵线</span><i></i>
            <span><b>5V5</b> 人机对决</span>
          </div>
        </div>
      </main>

      <aside class="menu-side" aria-hidden="true">
        <span class="menu-side__tag">王者峡谷 · 重燃</span>
        <span class="menu-side__poem">十步杀一人 · 千里不留行</span>
        <i class="menu-side__stroke"></i>
        ${seal('重燃', 'seal--gold seal--vertical')}
      </aside>

      <footer class="menu-foot">
        <span class="menu-foot__ver">v${this.version}</span>
        <i></i>
        <span>非官方同人作品 · 与腾讯及《王者荣耀》官方无关</span>
        <i></i>
        <span>原创代码与程序化美术 · 图标 Game Icons (CC BY 3.0) · 仅供学习交流</span>
      </footer>
    `;

    const canvas = this.el.querySelector<HTMLCanvasElement>('.menu-particles');
    this.particles = new ParticleField(canvas as HTMLCanvasElement);

    this.el.addEventListener('click', this.onClick);
    this.refresh();
  }

  private readonly onClick = (ev: MouseEvent): void => {
    const btn = (ev.target as Element | null)?.closest<HTMLElement>('[data-menu]');
    if (!btn) return;
    const action = btn.dataset.menu;
    if (action === 'start') {
      this.host.showScreen('heroSelect');
    } else if (action === 'codex') {
      this.host.openModal('codex');
    } else if (action === 'guide') {
      this.host.openModal('guide');
    } else if (action === 'settings') {
      this.host.openModal('settings');
    }
  };

  /** Update difficulty chip / version text after settings change. */
  refresh(): void {
    const settings = this.host.getSettings();
    const chip = this.el.querySelector<HTMLElement>('[data-menu-difficulty]');
    if (chip) {
      const info = DIFFICULTY_INFO[settings.difficulty];
      chip.innerHTML = `<i class="menu-chip__dot menu-chip__dot--gold"></i>当前难度 · ${info.name}`;
    }
    const ver = this.el.querySelector<HTMLElement>('.menu-foot__ver');
    if (ver) ver.textContent = `v${this.version}`;
  }

  onShow(): void {
    this.refresh();
    const settings = this.host.getSettings();
    this.particles.setDensity(settings.quality === 'low' ? 0.55 : settings.quality === 'medium' ? 0.8 : 1);
    this.particles.start();
  }

  onHide(): void {
    this.particles.stop();
  }

  destroy(): void {
    this.el.removeEventListener('click', this.onClick);
    this.particles.destroy();
  }
}

/** Section divider exposed for reuse in modal headers. */
export function menuOrnament(): string {
  return ornament('orn--sm');
}
