import { ROLE_INFO, ROLE_ORDER, TEAM_LABEL } from '../game/data/constants';
import { HEROES } from '../game/data/heroes';
import type { HeroSnapshot, MatchSnapshot, Team } from '../game/sim/types';
import { cornerOrbs, heroAva, itemEmblem, sealIcon } from './art';
import { fmtNum, fmtTime } from './helpers';
import type { HudScreen } from './hud';
import type { UIHost } from './types';

function playerTeamOf(snapshot: MatchSnapshot): Team {
  const hero = snapshot.heroes.find((h) => h.id === snapshot.playerEntityId) ?? snapshot.heroes.find((h) => h.isPlayer);
  return hero?.team ?? 'blue';
}

function sortByRole(list: HeroSnapshot[]): HeroSnapshot[] {
  return list.slice().sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
}

/**
 * Hold-Tab scoreboard: two team tables (player team first) with KDA, CS,
 * gold, damage dealt / taken / healed and 6 item slots per hero.
 */
export class Scoreboard {
  readonly el: HTMLElement;
  private openFlag = false;
  private sig = '';
  private timeEl!: HTMLElement;
  private summaryEl!: HTMLElement;
  private tablesEl!: HTMLElement;

  constructor(
    private readonly host: UIHost,
    private readonly hud: HudScreen,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'hud-overlay score-layer';
    this.el.hidden = true;
    this.el.innerHTML = `
      <div class="hud-overlay__backdrop hud-overlay__backdrop--soft"></div>
      <div class="score-panel glass-panel" role="dialog" aria-modal="true" aria-label="战况总览">
        ${cornerOrbs('pn-corners--bright')}
        <header class="score-head">
          <div class="score-head__title">
            ${sealIcon('trophy', 'seal--sm seal--gold')}
            <div><span class="modal-kicker">SCOREBOARD · 战况总览</span><h2>峡谷战报</h2></div>
          </div>
          <div class="score-head__meta">
            <span class="score-head__time">对局时间 <b data-score-time>00:00</b></span>
            <span class="score-head__hint"><kbd class="kbd">Tab</kbd> 按住查看 · 松开关闭</span>
          </div>
        </header>
        <div class="score-summary" data-score-summary></div>
        <div class="score-tables" data-score-tables></div>
      </div>
    `;
    this.timeEl = this.el.querySelector<HTMLElement>('[data-score-time]') as HTMLElement;
    this.summaryEl = this.el.querySelector<HTMLElement>('[data-score-summary]') as HTMLElement;
    this.tablesEl = this.el.querySelector<HTMLElement>('[data-score-tables]') as HTMLElement;
  }

  isOpen(): boolean {
    return this.openFlag;
  }

  show(snapshot: MatchSnapshot | null): void {
    this.openFlag = true;
    this.el.hidden = false;
    this.sig = '';
    this.refresh(snapshot);
  }

  hide(): void {
    this.openFlag = false;
    this.el.hidden = true;
  }

  refresh(snapshot: MatchSnapshot | null): void {
    if (!this.openFlag || !snapshot) return;
    this.timeEl.textContent = fmtTime(snapshot.time);
    const playerTeam = playerTeamOf(snapshot);
    const teamOrder: Team[] = [playerTeam, playerTeam === 'blue' ? 'red' : 'blue'];

    const sig = teamOrder
      .map((team) => {
        const list = sortByRole(snapshot.heroes.filter((h) => h.team === team));
        return [
          team,
          snapshot.blueKills,
          snapshot.redKills,
          snapshot.blueGold,
          snapshot.redGold,
          ...list.map((h) => [h.id, h.level, h.kills, h.deaths, h.assists, h.cs, h.gold, h.damageDealt, h.damageTaken, h.healingDone, h.items.join(',')].join(':')),
        ].join('|');
      })
      .join('||');
    if (sig === this.sig) return;
    this.sig = sig;

    this.summaryEl.innerHTML = `
      <div class="score-sum score-sum--blue">
        <span class="score-sum__team"><i></i>蓝方${playerTeam === 'blue' ? '<em>我方</em>' : ''}</span>
        <b class="score-sum__kills">${snapshot.blueKills}</b>
        <span class="score-sum__sub">击杀 · 经济 ${fmtNum(snapshot.blueGold)}</span>
      </div>
      <div class="score-sum__vs"><span>VS</span><em>${fmtTime(snapshot.time)}</em></div>
      <div class="score-sum score-sum--red">
        <span class="score-sum__team"><i></i>红方${playerTeam === 'red' ? '<em>我方</em>' : ''}</span>
        <b class="score-sum__kills">${snapshot.redKills}</b>
        <span class="score-sum__sub">击杀 · 经济 ${fmtNum(snapshot.redGold)}</span>
      </div>
    `;

    this.tablesEl.innerHTML = teamOrder
      .map((team) => {
        const list = sortByRole(snapshot.heroes.filter((h) => h.team === team));
        const kills = team === 'blue' ? snapshot.blueKills : snapshot.redKills;
        const gold = team === 'blue' ? snapshot.blueGold : snapshot.redGold;
        const rows = list
          .map((h) => {
            const def = HEROES[h.heroId];
            const items = h.items
              .map((id) => (id ? `<span class="score-item" data-tip="item:${id}">${itemEmblem(id, 'emblem--xs')}</span>` : '<i class="score-item-empty"></i>'))
              .join('');
            return `<div class="score-row ${h.isPlayer ? 'is-player' : ''}">
              <span class="score-hero">
                ${heroAva(h.heroId, 'sm', `ava--team-${h.team}`)}
                <span class="score-hero__txt"><b>${def.name}${h.isPlayer ? '<em>你</em>' : ''}</b><small>${ROLE_INFO[h.role]?.name ?? ''} · Lv.${h.level}</small></span>
              </span>
              <span class="score-kda"><b>${h.kills}</b><i>/</i><b>${h.deaths}</b><i>/</i><b>${h.assists}</b></span>
              <span>${h.cs}</span>
              <span class="score-gold">${fmtNum(h.gold)}</span>
              <span>${fmtNum(h.damageDealt)}</span>
              <span>${fmtNum(h.damageTaken)}</span>
              <span>${fmtNum(h.healingDone)}</span>
              <span class="score-items">${items}</span>
            </div>`;
          })
          .join('');
        return `<section class="score-team score-team--${team} ${team === playerTeam ? 'is-ally' : ''}">
          <header class="score-team__head">
            <div class="score-team__name"><i></i><b>${team === playerTeam ? '我方' : '敌方'} · ${TEAM_LABEL[team]}</b><span>${team === 'blue' ? 'BLUE SIDE' : 'RED SIDE'}</span></div>
            <div class="score-team__totals"><span>击杀 <b>${kills}</b></span><span>团队经济 <b>${fmtNum(gold)}</b></span></div>
          </header>
          <div class="score-row score-row--head"><span>英雄</span><span>K / D / A</span><span>补刀</span><span>经济</span><span>输出</span><span>承伤</span><span>治疗</span><span>装备</span></div>
          <div class="score-rows">${rows}</div>
        </section>`;
      })
      .join('');
  }
}

