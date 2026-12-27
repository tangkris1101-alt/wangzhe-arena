import { ROLE_INFO, ROLE_ORDER, TEAM_LABEL } from '../game/data/constants';
import { HEROES } from '../game/data/heroes';
import type { HeroSnapshot, MatchSnapshot, Team } from '../game/sim/types';
import type { PostgameMeta } from './types';
import { ICONS, cornerOrbs, heroAva, itemEmblem, scaleWaveSvg, seal, sealIcon } from './art';
import { clamp, esc, fmtNum, fmtTime } from './helpers';
import type { UIHost } from './types';

/** Simple, transparent MVP rating formula (higher is better). */
export function computeHeroRating(h: HeroSnapshot): number {
  return (
    h.kills * 3 +
    h.assists * 1.5 -
    h.deaths * 1.2 +
    h.cs * 0.04 +
    h.damageDealt / 1200 +
    h.damageTaken / 2200 +
    h.healingDone / 1600 +
    h.level * 0.4
  );
}

export interface MvpResult {
  hero: HeroSnapshot;
  rating: number;
  team: Team;
}

/** Pick the MVP: best rating on the winning team (falls back to all heroes). */
export function computeMvp(snapshot: MatchSnapshot, forcedId?: number): MvpResult | null {
  if (!snapshot.heroes.length) return null;
  if (typeof forcedId === 'number') {
    const forced = snapshot.heroes.find((h) => h.id === forcedId);
    if (forced) return { hero: forced, rating: computeHeroRating(forced), team: forced.team };
  }
  const winners = snapshot.winner ? snapshot.heroes.filter((h) => h.team === snapshot.winner) : [];
  const pool = winners.length ? winners : snapshot.heroes.slice();
  let best = pool[0];
  let bestRating = computeHeroRating(best);
  for (const h of pool.slice(1)) {
    const r = computeHeroRating(h);
    if (r > bestRating || (r === bestRating && (h.kills > best.kills || (h.kills === best.kills && h.damageDealt > best.damageDealt)))) {
      best = h;
      bestRating = r;
    }
  }
  return { hero: best, rating: bestRating, team: best.team };
}

export function playerTeamFromSnapshot(snapshot: MatchSnapshot): Team {
  const hero = snapshot.heroes.find((h) => h.id === snapshot.playerEntityId) ?? snapshot.heroes.find((h) => h.isPlayer);
  return hero?.team ?? 'blue';
}

function sortByRole(list: HeroSnapshot[]): HeroSnapshot[] {
  return list.slice().sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
}

/**
 * Postgame / settlement screen: result headline, MVP showcase, both teams'
 * full score sheets and restart / return-to-lobby actions.
 */
export class PostgameScreen {
  readonly el: HTMLElement;
  private snap: MatchSnapshot | null = null;
  private playerTeam: Team = 'blue';
  private meta: PostgameMeta = {};

  constructor(private readonly host: UIHost) {
    this.el = document.createElement('section');
    this.el.className = 'ui-screen screen-postgame';
    this.el.dataset.ui = 'postgame';
    this.el.setAttribute('aria-label', '对局结算');
    this.el.innerHTML = '<div class="pg-empty">正在整理战报…</div>';
    this.el.addEventListener('click', this.onClick);
  }

  setData(snapshot: MatchSnapshot, playerTeam?: Team, meta?: PostgameMeta): void {
    this.snap = snapshot;
    this.playerTeam = playerTeam ?? playerTeamFromSnapshot(snapshot);
    this.meta = meta ?? {};
    if (this.el.classList.contains('is-active')) this.render();
  }

  onShow(): void {
    this.render();
  }

  private render(): void {
    const snap = this.snap;
    if (!snap) {
      this.el.innerHTML = '<div class="pg-empty">正在整理战报…</div>';
      return;
    }
    const playerTeam = this.playerTeam;
    const enemyTeam: Team = playerTeam === 'blue' ? 'red' : 'blue';
    const victory = snap.winner === playerTeam;
    const mvp = computeMvp(snap, this.meta.mvpId);
    const hero = snap.heroes.find((h) => h.id === snap.playerEntityId) ?? snap.heroes.find((h) => h.isPlayer) ?? snap.heroes[0];
    const blueKills = snap.blueKills;
    const redKills = snap.redKills;
    const duration = snap.time;
    const title = this.meta.title ?? (victory ? '胜利' : '失败');
    const en = victory ? 'VICTORY' : 'DEFEAT';
    const subEn = victory ? 'GLORY TO THE VICTORS' : 'RISE AGAIN · THE VALLEY AWAITS';
    let reason = this.meta.subtitle ?? '';
    if (!reason) {
      if (snap.endReason === 'surrender') reason = victory ? '敌方选择投降 · 荣耀属于你们' : '我方选择投降 · 重整旗鼓再战';
      else if (snap.endReason === 'crystal') reason = victory ? '敌方水晶已被摧毁 · 荣耀属于你们' : '我方水晶已被摧毁 · 胜败乃兵家常事';
      else reason = victory ? '对局结束 · 胜利属于你们' : '对局结束 · 下次再战';
    }

    const maxDmg = Math.max(1, ...snap.heroes.map((h) => h.damageDealt));
    const maxTaken = Math.max(1, ...snap.heroes.map((h) => h.damageTaken));
    const maxHeal = Math.max(1, ...snap.heroes.map((h) => h.healingDone));

    const teamBlock = (team: Team): string => {
      const list = sortByRole(snap.heroes.filter((h) => h.team === team));
      const isAlly = team === playerTeam;
      const kills = team === 'blue' ? blueKills : redKills;
      const gold = team === 'blue' ? snap.blueGold : snap.redGold;
      const rows = list
        .map((h) => {
          const def = HEROES[h.heroId];
          const items = h.items
            .map((id) =>
              id
                ? `<span class="pg-item" data-tip="item:${id}">${itemEmblem(id, 'emblem--xs')}</span>`
                : '<i class="pg-item pg-item--empty"></i>',
            )
            .join('');
          const isMvp = mvp?.hero.id === h.id;
          const barCell = (value: number, max: number) =>
            `<span class="pg-cell pg-cell--bar ${value > 0 ? '' : 'is-zero'}" style="--w:${Math.round(clamp(value / max, 0, 1) * 100)}%"><em>${fmtNum(value)}</em></span>`;
          return `<div class="pg-row ${h.isPlayer ? 'is-player' : ''} ${isMvp ? 'is-mvp' : ''}">
            <span class="pg-hero">
              ${heroAva(h.heroId, 'sm', `ava--team-${team}`)}
              <span class="pg-hero__txt">
                <b>${def.name}${h.isPlayer ? '<em class="pg-you">你</em>' : ''}${isMvp ? '<i class="pg-mvpmini">MVP</i>' : ''}</b>
                <small>${ROLE_INFO[h.role]?.name ?? ''} · Lv.${h.level}</small>
              </span>
            </span>
            <span class="pg-kda"><b>${h.kills}</b><i>/</i><b>${h.deaths}</b><i>/</i><b>${h.assists}</b></span>
            <span class="pg-cell">${h.cs}</span>
            <span class="pg-cell">${fmtNum(h.gold)}</span>
            ${barCell(h.damageDealt, maxDmg)}
            ${barCell(h.damageTaken, maxTaken)}
            ${barCell(h.healingDone, maxHeal)}
            <span class="pg-items">${items}</span>
          </div>`;
        })
        .join('');
      return `<section class="pg-team pg-team--${team} ${isAlly ? 'is-ally' : ''}">
        <header class="pg-team__head">
          <div class="pg-team__name"><i></i><b>${isAlly ? '我方' : '敌方'} · ${TEAM_LABEL[team]}</b><em>${isAlly ? 'ALLIED FORCES' : 'ENEMY FORCES'}</em></div>
          <div class="pg-team__totals">
            <span>击杀 <b>${kills}</b></span><span>团队经济 <b>${fmtNum(gold)}</b></span>
            ${snap.winner === team ? `<em class="pg-team__win">${ICONS.crown} 获胜</em>` : ''}
          </div>
        </header>
        <div class="pg-row pg-row--head"><span>英雄</span><span>K / D / A</span><span>补刀</span><span>经济</span><span>输出</span><span>承伤</span><span>治疗</span><span>装备</span></div>
        <div class="pg-rows">${rows}</div>
      </section>`;
    };

    const mvpHtml = mvp
      ? (() => {
          const m = mvp.hero;
          const mdef = HEROES[m.heroId];
          const teamKills = m.team === 'blue' ? blueKills : redKills;
          const participation = teamKills > 0 ? Math.round(clamp((m.kills + m.assists) / teamKills, 0, 1) * 100) : 0;
          return `<aside class="pg-mvp glass-panel" aria-label="全场最佳">
            ${cornerOrbs('pn-corners--bright')}
            <div class="pg-mvp__head"><span class="pg-mvp__tag">${ICONS.crown} MVP</span><em>全场最佳 · MOST VALUABLE</em></div>
            <div class="pg-mvp__main">
              <div class="pg-mvp__ava">
                ${heroAva(m.heroId, 'xl', `ava--team-${m.team}`)}
                <span class="pg-mvp__seal">${sealIcon('crown', 'seal--gold seal--xs')}</span>
              </div>
              <div class="pg-mvp__info">
                <h2>${mdef.name}<span>${mdef.title}</span></h2>
                <p>${ROLE_INFO[m.role]?.name ?? ''} · Lv.${m.level} · ${TEAM_LABEL[m.team]}${m.isPlayer ? ' · 你' : ''}</p>
                <div class="pg-mvp__chips">
                  <span><em>KDA</em><b>${m.kills} / ${m.deaths} / ${m.assists}</b></span>
                  <span><em>输出</em><b>${fmtNum(m.damageDealt)}</b></span>
                  <span><em>参团率</em><b>${participation}%</b></span>
                  <span><em>评分</em><b>${mvp.rating.toFixed(1)}</b></span>
                </div>
              </div>
            </div>
          </aside>`;
        })()
      : '';

    const playerHeroName = hero ? HEROES[hero.heroId].name : '—';

    this.el.innerHTML = `
      <div class="pg-backdrop" aria-hidden="true">
        <div class="pg-backdrop__glow pg-backdrop__glow--a"></div>
        <div class="pg-backdrop__glow pg-backdrop__glow--b"></div>
        <div class="pg-backdrop__scales">${scaleWaveSvg(10, 4)}</div>
        <div class="pg-backdrop__mark">${victory ? '胜' : '败'}</div>
      </div>
      <div class="pg-content" data-result="${victory ? 'victory' : 'defeat'}" data-team="${playerTeam}">
        <header class="pg-head">
          <div class="pg-result">
            <span class="pg-result__stamp" aria-hidden="true">${seal(victory ? '荣耀' : '再战', 'seal--gold seal--vertical')}</span>
            <div class="pg-result__kicker"><i></i><span>${en}</span><i></i></div>
            <h1 class="pg-result__title">${esc(title)}</h1>
            <div class="pg-result__en">${subEn}</div>
            <p class="pg-result__reason">${esc(reason)}</p>
            <div class="pg-result__score">
              <div class="pg-result__side pg-result__side--blue ${playerTeam === 'blue' ? 'is-ally' : ''}">
                <span class="pg-result__team"><i></i>${TEAM_LABEL.blue}${playerTeam === 'blue' ? '<em>我方</em>' : ''}</span>
                <b>${blueKills}</b><em>击杀</em>
              </div>
              <div class="pg-result__mid"><em>对局时长</em><b>${fmtTime(duration)}</b></div>
              <div class="pg-result__side pg-result__side--red ${playerTeam === 'red' ? 'is-ally' : ''}">
                <b>${redKills}</b><em>击杀</em><span class="pg-result__team">${TEAM_LABEL.red}${playerTeam === 'red' ? '<em>我方</em>' : ''}<i></i></span>
              </div>
            </div>
          </div>
          ${mvpHtml}
        </header>

        <div class="pg-tables">
          ${teamBlock(playerTeam)}
          ${teamBlock(enemyTeam)}
        </div>

        <footer class="pg-foot">
          <div class="pg-foot__summary">
            <span class="pg-foot__hero">${hero ? heroAva(hero.heroId, 'xs') : ''}${esc(playerHeroName)} · 本局战报</span>
            <span>${ICONS.clock} 时长 <b>${fmtTime(duration)}</b></span>
            <span>${ICONS.sword} 总击杀 <b>${blueKills + redKills}</b></span>
            <span>${ICONS.coin} 团队经济 <b>${fmtNum(snap.blueGold)} : ${fmtNum(snap.redGold)}</b></span>
          </div>
          <div class="pg-foot__btns">
            <button type="button" class="pg-btn pg-btn--ghost" data-pg="menu">${ICONS.exit}<span>返回大厅</span><kbd class="kbd">Esc</kbd></button>
            <button type="button" class="pg-btn pg-btn--gold" data-pg="restart">${ICONS.refresh}<span>再来一局</span><em>PLAY AGAIN</em></button>
          </div>
        </footer>
      </div>
    `;
  }

  private readonly onClick = (ev: MouseEvent): void => {
    const target = ev.target as Element | null;
    const btn = target?.closest<HTMLElement>('[data-pg]');
    if (!btn || !this.el.contains(btn)) return;
    const action = btn.dataset.pg;
    if (action === 'restart') {
      this.host.options.onUiSound?.('confirm');
      this.host.restart();
    } else if (action === 'menu') {
      this.host.options.onUiSound?.('cancel');
      this.host.returnMenu();
    }
  };

  destroy(): void {
    this.el.removeEventListener('click', this.onClick);
    this.el.remove();
  }
}
