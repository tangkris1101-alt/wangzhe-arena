import { ARCANA } from '../game/data/arcana';
import { DEFAULT_SETTINGS, DIFFICULTY_INFO, GAME_SUBTITLE, GAME_VERSION, MATCH, QUALITY_PRESETS, ROLE_INFO, ROLE_ORDER } from '../game/data/constants';
import type { QualityLevel } from '../game/data/constants';
import { HERO_IDS, HEROES } from '../game/data/heroes';
import { ITEMS } from '../game/data/items';
import type { ArcanaId, Difficulty, HeroId } from '../game/sim/types';
import type { GameSettings } from '../game/data/constants';
import {
  ICONS,
  SKILL_KEYS,
  arcanaEmblem,
  heroAva,
  heroStatBarsHtml,
  icon,
  itemEmblem,
  ornament,
  passiveEmblem,
  roleChip,
  sealIcon,
  skillEmblem,
  difficultyPips,
} from './art';
import { GUIDE_ICONS, SECTION_ICONS, gameIconSvg } from './gameIcons';
import { esc, fmtTime, remapSkillKeys } from './helpers';
import type { ModalName, UIHost } from './types';

const QUALITY_DESC: Record<QualityLevel, string> = {
  low: '关闭部分光影与粒子，优先保证帧率',
  medium: '均衡画质，适合大多数电脑',
  high: '完整光影、粒子与高分辨率渲染',
};

function kbd(text: string): string {
  return `<kbd class="kbd">${esc(text)}</kbd>`;
}

function switchRow(label: string, hint: string, key: keyof GameSettings, value: boolean): string {
  return `<div class="set-row">
    <div class="set-row__txt"><b>${esc(label)}</b><span>${esc(hint)}</span></div>
    <button type="button" class="switch ${value ? 'is-on' : ''}" role="switch" aria-checked="${value}" aria-label="${esc(label)}" data-set-toggle="${key}"><i></i></button>
  </div>`;
}

function sliderRow(label: string, hint: string, key: 'masterVolume' | 'musicVolume' | 'sfxVolume', value: number): string {
  const v = Math.round(value * 100);
  return `<div class="set-row set-row--slider">
    <div class="set-row__txt"><b>${esc(label)}</b><span>${esc(hint)}</span></div>
    <div class="set-slider">
      <input type="range" min="0" max="100" step="1" value="${v}" data-set-range="${key}" aria-label="${esc(label)}" style="--val:${v}%" />
      <output data-set-output="${key}">${v}</output>
    </div>
  </div>`;
}

function renderSettings(settings: GameSettings): string {
  const qualityOrder: QualityLevel[] = ['low', 'medium', 'high'];
  const diffOrder: Difficulty[] = ['easy', 'normal', 'hard'];
  return `
    <div class="modal-panel glass-panel modal-panel--settings" role="dialog" aria-modal="true" aria-labelledby="modal-title-settings">
      <header class="modal-head">
        <div class="modal-head__seal">${sealIcon('gear', 'seal--sm seal--gold')}</div>
        <div class="modal-head__txt">
          <span class="modal-kicker">SYSTEM · 系统设置</span>
          <h2 class="modal-title" id="modal-title-settings">设置</h2>
        </div>
        <button type="button" class="modal-close" data-modal-close aria-label="关闭设置">${ICONS.close}</button>
      </header>
      ${ornament('orn--sm')}
      <div class="modal-body settings-body">
        <section class="set-section">
          <div class="set-section__head"><span class="set-section__glyph">${gameIconSvg(SECTION_ICONS.audio)}</span><div><h3>音频</h3><em>AUDIO</em></div></div>
          ${sliderRow('主音量', '全局音量总开关', 'masterVolume', settings.masterVolume)}
          ${sliderRow('音乐', '大厅与对局背景音乐', 'musicVolume', settings.musicVolume)}
          ${sliderRow('音效', '技能、播报与界面音效', 'sfxVolume', settings.sfxVolume)}
        </section>

        <section class="set-section">
          <div class="set-section__head"><span class="set-section__glyph">${gameIconSvg(SECTION_ICONS.display)}</span><div><h3>画面</h3><em>DISPLAY</em></div></div>
          <div class="set-block">
            <div class="set-block__label"><b>画质</b><span>影响渲染精度、阴影、泛光与粒子密度</span></div>
            <div class="seg seg--3" role="group" aria-label="画质">
              ${qualityOrder
                .map(
                  (q) => `<button type="button" class="seg__btn ${settings.quality === q ? 'is-active' : ''}" data-set-quality="${q}" aria-pressed="${settings.quality === q}">
                    <b>${esc(QUALITY_PRESETS[q].label)}</b><em>${q.toUpperCase()}</em>
                  </button>`,
                )
                .join('')}
            </div>
            <p class="set-block__hint">${esc(QUALITY_DESC[settings.quality])}</p>
          </div>
          ${switchRow('镜头震动', '受到重击、技能命中时轻微晃动镜头', 'cameraShake', settings.cameraShake)}
          ${switchRow('伤害数字', '在战场中显示飘字伤害与治疗数值', 'showDamageNumbers', settings.showDamageNumbers)}
          ${switchRow('显示帧率', '在画面角落显示实时 FPS', 'showFps', settings.showFps)}
        </section>

        <section class="set-section">
          <div class="set-section__head"><span class="set-section__glyph">${gameIconSvg(SECTION_ICONS.gameplay)}</span><div><h3>玩法</h3><em>GAMEPLAY</em></div></div>
          ${switchRow('自动普通攻击', '站立不动时自动攻击射程内敌人；不追击，泉水内不触发', 'autoAttack', settings.autoAttack)}
          ${switchRow('自动升级', '开启后升级自动加点；关闭后用 Ctrl+Q/E/R/F 手动升级', 'autoLevel', settings.autoLevel)}
          ${switchRow('自动购买推荐装', '金币足够时按推荐顺序自动买入下一件（默认关闭）', 'autoBuy', settings.autoBuy)}
          <div class="set-block">
            <div class="set-block__label"><b>人机难度</b><span>影响人机反应速度、技能命中率与进攻欲望</span></div>
            <div class="seg seg--3" role="group" aria-label="人机难度">
              ${diffOrder
                .map(
                  (d) => `<button type="button" class="seg__btn ${settings.difficulty === d ? 'is-active' : ''}" data-set-difficulty="${d}" aria-pressed="${settings.difficulty === d}">
                    <b>${esc(DIFFICULTY_INFO[d].name)}</b><em>${esc(DIFFICULTY_INFO[d].short)}</em>
                  </button>`,
                )
                .join('')}
            </div>
            <p class="set-block__hint">${esc(DIFFICULTY_INFO[settings.difficulty].description)}</p>
          </div>
        </section>
        <p class="set-credits"><b>素材与致谢</b> 图标来自 <a href="https://game-icons.net/" target="_blank" rel="noopener noreferrer">Game Icons</a>（CC BY 3.0，作者：Lorc、Delapouite、Skoll、Carl Olsen、Sbed、Willdabeast、Zeromancer、Caro Asercion）；英雄头像由本项目 3D 模型渲染，其余美术与音频为原创程序化生成。</p>
      </div>
      <footer class="modal-foot">
        <span class="modal-foot__note">${icon('check')} 更改即时生效，并已保存到本地</span>
        <div class="modal-foot__btns">
          <button type="button" class="btn btn--ghost" data-set-reset>恢复默认</button>
          <button type="button" class="btn btn--gold" data-modal-close>完成</button>
        </div>
      </footer>
    </div>`;
}

function renderCodex(heroId: HeroId): string {
  const hero = HEROES[heroId];
  const arcana = ARCANA[hero.recommendedArcana];
  const rail = HERO_IDS.map((id) => {
    const h = HEROES[id];
    const active = id === hero.id;
    return `<button type="button" class="codex-rail__item ${active ? 'is-active' : ''}" data-codex-hero="${id}" style="--hc:${h.color}" aria-pressed="${active}">
      <span class="codex-rail__ava">${heroAva(id, 'sm')}</span>
      <span class="codex-rail__name">${esc(h.name)}</span>
      <span class="codex-rail__role">${esc(ROLE_INFO[h.role].name)}</span>
    </button>`;
  }).join('');

  const skillRows: string[] = [];
  skillRows.push(`<div class="skill-row skill-row--passive">
      <div class="skill-row__icon" style="--ec:${hero.accent}">${passiveEmblem(hero)}</div>
      <div class="skill-row__body">
        <div class="skill-row__name"><b>${esc(hero.passive.name)}</b><span class="skill-row__badge skill-row__badge--passive">被动</span></div>
        <p>${esc(remapSkillKeys(hero.passive.description))}</p>
        <em>${esc(remapSkillKeys(hero.passive.tip))}</em>
      </div>
    </div>`);
  hero.skills.forEach((skill, slot) => {
    skillRows.push(`<div class="skill-row">
      <div class="skill-row__icon" style="--ec:${skill.color}">${skillEmblem(skill)}<span class="skill-row__key">${SKILL_KEYS[slot]}</span></div>
      <div class="skill-row__body">
        <div class="skill-row__name"><b>${esc(skill.name)}</b><span class="skill-row__badge">${SKILL_KEYS[slot]} 键</span><span class="skill-row__meta">冷却 ${skill.cooldown.join(' / ')} 秒${skill.manaCost ? ` · 法力 ${skill.manaCost.join(' / ')}` : ''}</span></div>
        <p>${esc(remapSkillKeys(skill.description))}</p>
        <em>${esc(remapSkillKeys(skill.tip))}</em>
      </div>
    </div>`);
  });

  const items = hero.recommendedItems
    .map((id, i) => {
      const it = ITEMS[id];
      return `<div class="codex-item"><i class="codex-item__no">${i + 1}</i>${itemEmblem(id)}<div><b>${esc(it.name)}</b><span>${esc(it.description)}</span></div></div>`;
    })
    .join('');

  const tips = hero.tips.map((t) => `<li>${esc(remapSkillKeys(t))}</li>`).join('');

  return `
    <div class="modal-panel glass-panel modal-panel--codex" role="dialog" aria-modal="true" aria-labelledby="modal-title-codex">
      <header class="modal-head">
        <div class="modal-head__seal">${sealIcon('book', 'seal--sm seal--gold')}</div>
        <div class="modal-head__txt">
          <span class="modal-kicker">HERO CODEX · 英雄图鉴</span>
          <h2 class="modal-title" id="modal-title-codex">峡谷群英</h2>
        </div>
        <button type="button" class="modal-close" data-modal-close aria-label="关闭英雄图鉴">${ICONS.close}</button>
      </header>
      <div class="codex-body">
        <nav class="codex-rail" aria-label="英雄列表">${rail}</nav>
        <div class="codex-detail" data-codex-detail style="--hc:${hero.color};--ha:${hero.accent}">
          <div class="codex-hero">
            <div class="codex-hero__ava">${heroAva(hero.id, 'xl')}</div>
            <div class="codex-hero__head">
              <div class="codex-hero__kicker">
                ${hero.roles.map((r) => roleChip(r, 'role-chip--sm')).join('')}
                <span class="codex-hero__diff">难度 ${difficultyPips(hero.difficulty)}</span>
                <span class="codex-hero__atk">${hero.attackType === 'ranged' ? '远程' : '近战'}</span>
              </div>
              <h3 class="codex-hero__name">${esc(hero.name)}<span>${esc(hero.title)}</span></h3>
              <blockquote class="codex-hero__quote">“${esc(hero.quote)}”</blockquote>
              <p class="codex-hero__lore">${esc(hero.lore)}</p>
            </div>
            <div class="codex-hero__stats">${heroStatBarsHtml(hero)}</div>
          </div>
          <div class="codex-cols">
            <div class="codex-skills">
              <h4 class="codex-h4"><i></i>技能与被动<i></i></h4>
              ${skillRows.join('')}
            </div>
            <aside class="codex-aside">
              <h4 class="codex-h4"><i></i>推荐出装<i></i></h4>
              <div class="codex-items">${items}</div>
              <h4 class="codex-h4"><i></i>推荐铭文<i></i></h4>
              <div class="codex-arcana" style="--ec:${arcana.color}">
                ${arcanaEmblem(arcana.id, 'codex-arcana__emblem')}
                <div><b>${esc(arcana.name)}</b><span>${esc(arcana.description)}</span></div>
              </div>
              <h4 class="codex-h4"><i></i>对局要点<i></i></h4>
              <ul class="codex-tips">${tips}</ul>
            </aside>
          </div>
        </div>
      </div>
    </div>`;
}

function renderGuide(): string {
  const cards: { icon: keyof typeof GUIDE_ICONS; color: string; title: string; en: string; body: string }[] = [
    {
      icon: 'map',
      color: '#6fe6ff',
      title: '地图与分路',
      en: 'MAP & LANES',
      body: `王者峡谷为三路对称战场：<b>对抗路</b>（上路）、<b>中路</b>与<b>发育路</b>（下路），河道从左下斜贯右上。五人各司其职：对抗路牵制、打野控野游走、中路支援、发育路输出、游走保护。<br/>蓝方基地位于左下，红方基地位于右上。`,
    },
    {
      icon: 'minion',
      color: '#e8c477',
      title: '兵线与经济',
      en: 'MINIONS & GOLD',
      body: `首波兵线在 <b>${fmtTime(MATCH.firstWaveTime)}</b> 出发，此后每 <b>${MATCH.waveInterval} 秒</b>一波；每 ${MATCH.siegeEvery} 波附带一辆攻城车。补刀与小兵附近的队友共享金币和经验，另有每秒被动金币。击杀英雄、推塔、清野都能拉开经济差。`,
    },
    {
      icon: 'tower',
      color: '#ffcf6b',
      title: '防御塔与水晶',
      en: 'TOWERS & CRYSTAL',
      body: `每方三路各三座塔：<b>外塔 → 内塔 → 高地塔</b>，需按顺序击破；任一路高地塔告破后，敌方水晶才会解除保护。防御塔优先攻击小兵，但若你在塔下攻击敌方英雄，防御塔会立刻转火。连续命中同一英雄伤害会递增。`,
    },
    {
      icon: 'jungle',
      color: '#7bd88f',
      title: '野区与史诗资源',
      en: 'JUNGLE & BOSSES',
      body: `野区营地于 <b>${fmtTime(MATCH.firstCampTime)}</b> 首次刷新：蔚蓝石像、绯红石像、山豪与赤甲。河道两处首领在 <b>${fmtTime(MATCH.firstBossTime)}</b> 登场：<b>暴君</b>与<b>主宰</b>，击杀后为全队提供持续增益，主宰还会召唤先锋推进兵线。`,
    },
    {
      icon: 'skills',
      color: '#b18cff',
      title: '技能与升级',
      en: 'SKILLS & LEVELS',
      body: `每位英雄拥有 1 个被动与 4 个主动技能，对应按键 <b>Q / E / R / F</b>（槽位 0-3），终极技能需要达到相应等级并投入技能点。等级上限 ${MATCH.maxLevel} 级。开启自动升级后，升级时自动分配技能点；关闭后按 <b>Ctrl+Q/E/R/F</b> 手动升级，升级后别忘记分配技能点。<br/>站立不动时会自动普攻射程内敌人（不追击，泉水内不触发），可在 <b>设置</b> 中关闭。`,
    },
    {
      icon: 'items',
      color: '#ff8a6b',
      title: '装备与商店',
      en: 'ITEMS & SHOP',
      body: `对局中按 <b>P</b> 打开商店，共有 24 件装备：初始装、进阶装与传说装。右侧<b>推荐出装</b>按顺序列出该英雄的 6 件推荐装，可一键购买下一件，也可开启<b>自动购买推荐装</b>（默认关闭）。HUD 底部同样有快捷购买与自动普攻开关。每个英雄最多携带 6 件，出售返还 60% 金币；金币不足时无法购买。`,
    },
  ];

  return `
    <div class="modal-panel glass-panel modal-panel--guide" role="dialog" aria-modal="true" aria-labelledby="modal-title-guide">
      <header class="modal-head">
        <div class="modal-head__seal">${sealIcon('compass', 'seal--sm seal--gold')}</div>
        <div class="modal-head__txt">
          <span class="modal-kicker">HOW TO PLAY · 玩法说明</span>
          <h2 class="modal-title" id="modal-title-guide">峡谷生存指南</h2>
        </div>
        <button type="button" class="modal-close" data-modal-close aria-label="关闭玩法说明">${ICONS.close}</button>
      </header>
      ${ornament('orn--sm')}
      <div class="modal-body guide-body">
        <div class="guide-goal">
          <div class="guide-goal__seal">${sealIcon('trophy', 'seal--gold')}</div>
          <div class="guide-goal__txt">
            <h3>胜负目标</h3>
            <p>5V5 团队对抗。与队友协作，沿三路推进并摧毁敌方防御塔，最终击碎敌方<b>水晶</b>即可获胜；自己的水晶被摧毁或全队投降则失败。<br/>对局进行到 <b>${fmtTime(MATCH.suddenDeathTime)}</b> 进入终局时刻，双方水晶保护解除，比赛必定分出胜负。</p>
          </div>
          <div class="guide-goal__score"><span>蓝方</span><b>5</b><i>VS</i><b>5</b><span>红方</span></div>
        </div>
        <div class="guide-cards">
          ${cards
            .map(
              (c) => `<article class="guide-card" style="--ec:${c.color}">
                <div class="guide-card__head"><span class="guide-card__glyph">${gameIconSvg(GUIDE_ICONS[c.icon])}</span><div><h4>${esc(c.title)}</h4><em>${esc(c.en)}</em></div></div>
                <p>${c.body}</p>
              </article>`,
            )
            .join('')}
        </div>
        <div class="guide-controls">
          <h4 class="codex-h4"><i></i>操作方式<i></i></h4>
          <div class="guide-keys">
            <span class="guide-key">${kbd('W')}${kbd('A')}${kbd('S')}${kbd('D')}<em>移动（方向键同样可用）</em></span>
            <span class="guide-key">${kbd('鼠标')}<em>瞄准方向</em></span>
            <span class="guide-key">${kbd('左键')}<em>普攻（按住连击）</em></span>
            <span class="guide-key">${kbd('右键')}<em>点地移动 / 点敌攻击</em></span>
            <span class="guide-key">${kbd('Q')}${kbd('E')}${kbd('R')}${kbd('F')}<em>按住瞄准 · 松开施放（右键取消）</em></span>
            <span class="guide-key">${kbd('G')}<em>请求集合（小地图左键进攻 / 右键撤退）</em></span>
            <span class="guide-key">${kbd('B')}<em>回城</em></span>
            <span class="guide-key">${kbd('P')}<em>商店 · 推荐出装 / 一键购买</em></span>
            <span class="guide-key">${kbd('Tab')}<em>计分板（按住）</em></span>
            <span class="guide-key">${kbd('空格')}<em>镜头回中</em></span>
            <span class="guide-key">${kbd('Esc')}<em>暂停 / 关闭界面</em></span>
            <span class="guide-key">${kbd('Ctrl')}+${kbd('Q')}${kbd('E')}${kbd('R')}${kbd('F')}<em>关闭自动升级后手动加点</em></span>
          </div>
        </div>
        <div class="guide-diffs">
          ${(['easy', 'normal', 'hard'] as Difficulty[])
            .map(
              (d) => `<div class="guide-diff guide-diff--${d}">
                <b>${esc(DIFFICULTY_INFO[d].name)}<em>${esc(DIFFICULTY_INFO[d].short)}</em></b>
                <span>${esc(DIFFICULTY_INFO[d].description)}</span>
              </div>`,
            )
            .join('')}
        </div>
      </div>
      <footer class="modal-foot">
        <span class="modal-foot__note">${icon('info')} 键位可在对局中随时用 Esc 查看暂停菜单</span>
        <div class="modal-foot__btns">
          <button type="button" class="btn btn--ghost" data-modal-close>关闭</button>
          <button type="button" class="btn btn--gold" data-guide-start>${icon('play')} 前往英雄选择</button>
        </div>
      </footer>
    </div>`;
}

/**
 * Modal layer: settings / hero codex / how-to-play. Sits above every screen.
 */
export class ModalLayer {
  readonly el: HTMLElement;
  private current: ModalName | null = null;
  private codexHero: HeroId = 'arthur';
  private lastFocus: HTMLElement | null = null;

  constructor(private readonly host: UIHost) {
    this.el = document.createElement('div');
    this.el.className = 'modal-layer';
    this.el.hidden = true;
    this.el.innerHTML = '<div class="modal-backdrop" data-modal-backdrop></div><div class="modal-host"></div>';
    this.el.addEventListener('click', this.onClick);
    this.el.addEventListener('input', this.onInput);
    this.el.addEventListener('change', this.onInput);
  }

  get opened(): ModalName | null {
    return this.current;
  }

  isOpen(): boolean {
    return this.current !== null;
  }

  open(name: ModalName): void {
    if (this.current === null) {
      this.lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    if (name === 'codex') this.codexHero = this.host.getSelectedHeroId();
    this.current = name;
    this.render();
    this.el.hidden = false;
    this.host.options.onModalChange?.(name);
    const panel = this.el.querySelector<HTMLElement>('.modal-panel');
    panel?.focus({ preventScroll: true });
  }

  close(): void {
    if (this.current === null) return;
    this.current = null;
    this.el.hidden = true;
    this.el.querySelector('.modal-host')!.innerHTML = '';
    this.host.options.onModalChange?.(null);
    if (this.lastFocus && this.lastFocus.isConnected) this.lastFocus.focus({ preventScroll: true });
    this.lastFocus = null;
    // Closing a modal can change the paused state (e.g. modal opened straight over the HUD).
    this.host.syncPause();
  }

  refresh(): void {
    if (this.current === null) return;
    this.render();
  }

  private render(): void {
    const hostEl = this.el.querySelector<HTMLElement>('.modal-host');
    if (!hostEl) return;
    if (this.current === 'settings') hostEl.innerHTML = renderSettings(this.host.getSettings());
    else if (this.current === 'codex') hostEl.innerHTML = renderCodex(this.codexHero);
    else if (this.current === 'guide') hostEl.innerHTML = renderGuide();
    else hostEl.innerHTML = '';
  }

  private readonly onClick = (ev: MouseEvent): void => {
    const target = ev.target as Element | null;
    if (!target) return;
    if (target.closest('[data-modal-backdrop]')) {
      this.close();
      return;
    }
    const el = target.closest<HTMLElement>(
      '[data-modal-close],[data-codex-hero],[data-set-toggle],[data-set-quality],[data-set-difficulty],[data-set-reset],[data-guide-start]',
    );
    if (!el || !this.el.contains(el)) return;

    if (el.hasAttribute('data-modal-close')) {
      this.host.options.onUiSound?.('cancel');
      this.close();
      return;
    }
    if (el.dataset.codexHero) {
      const id = el.dataset.codexHero as HeroId;
      if (HEROES[id]) {
        this.codexHero = id;
        this.render();
        this.host.options.onUiSound?.('click');
        const rail = this.el.querySelector<HTMLElement>(`[data-codex-hero="${id}"]`);
        rail?.focus({ preventScroll: true });
      }
      return;
    }
    if (el.hasAttribute('data-guide-start')) {
      this.host.options.onUiSound?.('confirm');
      this.close();
      this.host.showScreen('heroSelect');
      return;
    }
    if (el.dataset.setToggle) {
      const key = el.dataset.setToggle as 'cameraShake' | 'autoLevel' | 'autoAttack' | 'autoBuy' | 'showDamageNumbers' | 'showFps';
      const cur = this.host.getSettings()[key];
      this.host.patchSettings({ [key]: !cur } as Partial<GameSettings>);
      this.rerenderAndRefocus(`[data-set-toggle="${key}"]`);
      return;
    }
    if (el.dataset.setQuality) {
      const q = el.dataset.setQuality as QualityLevel;
      if (q in QUALITY_PRESETS) {
        this.host.patchSettings({ quality: q });
        this.rerenderAndRefocus(`[data-set-quality="${q}"]`);
      }
      return;
    }
    if (el.dataset.setDifficulty) {
      const d = el.dataset.setDifficulty as Difficulty;
      if (d in DIFFICULTY_INFO) {
        this.host.patchSettings({ difficulty: d });
        this.rerenderAndRefocus(`[data-set-difficulty="${d}"]`);
      }
      return;
    }
    if (el.hasAttribute('data-set-reset')) {
      this.host.patchSettings({ ...DEFAULT_SETTINGS });
      this.rerenderAndRefocus('[data-set-reset]');
      this.host.showToast('已恢复默认设置', 'info');
    }
  };

  private rerenderAndRefocus(selector: string): void {
    this.host.options.onUiSound?.('click');
    this.render();
    const next = this.el.querySelector<HTMLElement>(selector);
    next?.focus({ preventScroll: true });
  }

  private readonly onInput = (ev: Event): void => {
    const target = ev.target as HTMLInputElement | null;
    if (!target || !target.dataset || !target.dataset.setRange) return;
    const key = target.dataset.setRange as 'masterVolume' | 'musicVolume' | 'sfxVolume';
    const value = Math.max(0, Math.min(100, Number(target.value))) / 100;
    this.host.patchSettings({ [key]: value } as Partial<GameSettings>);
    target.style.setProperty('--val', `${Math.round(value * 100)}%`);
    const out = this.el.querySelector<HTMLElement>(`[data-set-output="${key}"]`);
    if (out) out.textContent = String(Math.round(value * 100));
  };

  destroy(): void {
    this.el.removeEventListener('click', this.onClick);
    this.el.removeEventListener('input', this.onInput);
    this.el.removeEventListener('change', this.onInput);
    this.el.remove();
  }
}

export { GAME_SUBTITLE, GAME_VERSION };
