import { ROLE_INFO, TEAM_LABEL } from '../game/data/constants';
import { HEROES } from '../game/data/heroes';
import type { HeroSnapshot, MatchSnapshot, Team } from '../game/sim/types';
import { ICONS, cornerOrbs, heroAva, sealIcon } from './art';
import { esc, fmtTime } from './helpers';
import type { HudScreen } from './hud';
import type { UIHost } from './types';

type ConfirmKind = 'surrender' | 'return' | null;

function playerHeroOf(snapshot: MatchSnapshot | null): HeroSnapshot | null {
  if (!snapshot) return null;
  return snapshot.heroes.find((h) => h.id === snapshot.playerEntityId) ?? snapshot.heroes.find((h) => h.isPlayer) ?? null;
}

function playerTeamOf(snapshot: MatchSnapshot | null): Team {
  return playerHeroOf(snapshot)?.team ?? 'blue';
}

/**
 * Esc pause menu: resume / settings / surrender (with confirm) / return to
 * lobby (with confirm). Opening & closing is driven by HudScreen so the paused
 * state is synchronised with the host.
 */
export class PauseMenu {
  readonly el: HTMLElement;
  private openFlag = false;
  private confirm: ConfirmKind = null;
  private sig = '';
  private panelEl: HTMLElement;
  private bodyEl: HTMLElement;

  constructor(
    private readonly host: UIHost,
    private readonly hud: HudScreen,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'hud-overlay pause-layer';
    this.el.hidden = true;
    this.el.innerHTML = `
      <div class="hud-overlay__backdrop pause-backdrop" data-pause-action="resume"></div>
      <div class="pause-panel glass-panel" role="dialog" aria-modal="true" aria-label="对局暂停" tabindex="-1">
        ${cornerOrbs('pn-corners--bright')}
        <header class="pause-head">
          ${sealIcon('pause', 'seal--gold pause-head__seal')}
          <span class="modal-kicker">PAUSED · 对局暂停</span>
          <h2>峡谷暂歇</h2>
          <p>暂停期间对局不会推进，可调整设置，或选择继续、投降与返回大厅。</p>
        </header>
        <div class="pause-body" data-pause-body></div>
        <footer class="pause-foot">
          <span>${ICONS.info} 按 <kbd class="kbd">Esc</kbd> 继续对局</span>
          <span>键位：WASD 移动 · 左键普攻 · Q/E/R/F 技能 · B 回城 · P 商店</span>
        </footer>
      </div>
    `;
    this.panelEl = this.el.querySelector<HTMLElement>('.pause-panel') as HTMLElement;
    this.bodyEl = this.el.querySelector<HTMLElement>('[data-pause-body]') as HTMLElement;
    this.el.addEventListener('click', this.onClick);
  }

  isOpen(): boolean {
    return this.openFlag;
  }

  openMenu(snapshot: MatchSnapshot | null): void {
    this.openFlag = true;
    this.confirm = null;
    this.sig = '';
    this.el.hidden = false;
    this.refresh(snapshot, true);
    this.panelEl.focus({ preventScroll: true });
  }

  close(): void {
    this.openFlag = false;
    this.confirm = null;
    this.el.hidden = true;
  }

  refresh(snapshot: MatchSnapshot | null, force = false): void {
    if (!this.openFlag) return;
    const hero = playerHeroOf(snapshot);
    const sig = snapshot
      ? [this.confirm ?? '-', hero?.id ?? '-', hero?.heroId ?? '-', hero?.level ?? 0, Math.floor(snapshot.time), snapshot.blueKills, snapshot.redKills, snapshot.blueGold, snapshot.redGold, hero?.kills, hero?.deaths, hero?.assists].join('|')
      : `none|${this.confirm ?? '-'}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    this.render(snapshot, hero);
  }

  private render(snapshot: MatchSnapshot | null, hero: HeroSnapshot | null): void {
    const settings = this.host.getSettings();
    const team = playerTeamOf(snapshot);
    const summary = hero && snapshot
      ? `<div class="pause-summary glass-inset">
          <div class="pause-summary__hero">
            ${heroAva(hero.heroId, 'lg', `ava--team-${hero.team}`)}
            <div><b>${esc(HEROES[hero.heroId].name)}</b><span>${esc(HEROES[hero.heroId].title)} · Lv.${hero.level} · ${ROLE_INFO[hero.role]?.name ?? ''}</span></div>
          </div>
          <div class="pause-summary__stats">
            <div><em>对局时间</em><b>${fmtTime(snapshot.time)}</b></div>
            <div><em>比分</em><b><i class="score-dot score-dot--blue"></i>${snapshot.blueKills}<span>:</span>${snapshot.redKills}<i class="score-dot score-dot--red"></i></b></div>
            <div><em>个人战绩</em><b>${hero.kills} / ${hero.deaths} / ${hero.assists}</b></div>
          </div>
        </div>`
      : `<div class="pause-summary pause-summary--empty glass-inset">${sealIcon('sword', 'seal--sm')} <span>等待对局数据…</span></div>`;

    const confirmHtml =
      this.confirm === 'surrender'
        ? `<div class="pause-confirm pause-confirm--danger">
            <div class="pause-confirm__ico">${ICONS.flag}</div>
            <div class="pause-confirm__txt"><b>确认投降？</b><span>投降将立即结束本局并记为失败，无法撤销。</span></div>
            <div class="pause-confirm__btns">
              <button type="button" class="btn btn--ghost btn--sm" data-pause-action="cancel">取消</button>
              <button type="button" class="btn btn--danger btn--sm" data-pause-action="confirm-surrender">确认投降</button>
            </div>
          </div>`
        : this.confirm === 'return'
          ? `<div class="pause-confirm">
              <div class="pause-confirm__ico">${ICONS.exit}</div>
              <div class="pause-confirm__txt"><b>放弃对局并返回大厅？</b><span>当前对局进度将不会保存，本局不会计入战绩。</span></div>
              <div class="pause-confirm__btns">
                <button type="button" class="btn btn--ghost btn--sm" data-pause-action="cancel">取消</button>
                <button type="button" class="btn btn--gold btn--sm" data-pause-action="confirm-return">返回大厅</button>
              </div>
            </div>`
          : `<div class="pause-actions">
              <button type="button" class="pause-btn pause-btn--primary" data-pause-action="resume">
                <span class="pause-btn__ico">${ICONS.play}</span>
                <span class="pause-btn__txt"><b>继续游戏</b><em>RESUME</em></span>
                <kbd class="kbd">Esc</kbd>
              </button>
              <button type="button" class="pause-btn" data-pause-action="settings">
                <span class="pause-btn__ico">${ICONS.gear}</span>
                <span class="pause-btn__txt"><b>设置</b><em>SETTINGS · 音量 / 画质 / 自动升级：${settings.autoLevel ? '开' : '关'} · 自动普攻：${settings.autoAttack ? '开' : '关'}</em></span>
                ${ICONS.chevronRight}
              </button>
              <button type="button" class="pause-btn pause-btn--danger" data-pause-action="surrender">
                <span class="pause-btn__ico">${ICONS.flag}</span>
                <span class="pause-btn__txt"><b>投降认输</b><em>SURRENDER</em></span>
                ${ICONS.chevronRight}
              </button>
              <button type="button" class="pause-btn" data-pause-action="return">
                <span class="pause-btn__ico">${ICONS.exit}</span>
                <span class="pause-btn__txt"><b>返回大厅</b><em>BACK TO LOBBY</em></span>
                ${ICONS.chevronRight}
              </button>
            </div>`;

    this.bodyEl.innerHTML = `
      ${summary}
      ${confirmHtml}
      <p class="pause-note">${ICONS.info} 当前难度：<b>${esc(settings.difficulty === 'easy' ? '简单' : settings.difficulty === 'normal' ? '普通' : '困难')}</b> · 我方为 ${TEAM_LABEL[team]} · 调整设置后立即生效</p>
    `;
  }

  private readonly onClick = (ev: MouseEvent): void => {
    const target = ev.target as Element | null;
    const btn = target?.closest<HTMLElement>('[data-pause-action]');
    if (!btn || !this.el.contains(btn)) return;
    const action = btn.dataset.pauseAction;
    const snap = this.hud.snapshot ?? this.host.getSnapshot();
    switch (action) {
      case 'resume':
        this.hud.closePause();
        break;
      case 'settings':
        this.host.options.onUiSound?.('open');
        this.host.openModal('settings');
        break;
      case 'surrender':
        this.host.options.onUiSound?.('click');
        this.confirm = 'surrender';
        this.refresh(snap, true);
        this.el.querySelector<HTMLElement>('[data-pause-action="confirm-surrender"]')?.focus({ preventScroll: true });
        break;
      case 'return':
        this.host.options.onUiSound?.('click');
        this.confirm = 'return';
        this.refresh(snap, true);
        this.el.querySelector<HTMLElement>('[data-pause-action="confirm-return"]')?.focus({ preventScroll: true });
        break;
      case 'cancel':
        this.host.options.onUiSound?.('cancel');
        this.confirm = null;
        this.refresh(snap, true);
        this.el.querySelector<HTMLElement>('[data-pause-action="return"]')?.focus({ preventScroll: true });
        break;
      case 'confirm-surrender':
        this.host.options.onUiSound?.('confirm');
        this.hud.closePause();
        this.host.surrender();
        break;
      case 'confirm-return':
        this.host.options.onUiSound?.('confirm');
        this.hud.closePause();
        this.host.returnMenu();
        break;
      default:
        break;
    }
  };

  destroy(): void {
    this.el.removeEventListener('click', this.onClick);
    this.el.remove();
  }
}
