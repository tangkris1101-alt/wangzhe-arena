import { MATCH, ROLE_INFO, TEAM_LABEL } from '../game/data/constants';
import { recommendedBuildState } from '../game/data/build';
import { HEROES } from '../game/data/heroes';
import { ITEMS, getItemSellValue } from '../game/data/items';
import { multiKillTitle, streakTitleFor } from '../game/data/titles';
import type { HeroDef, HeroId, HeroSnapshot, ItemId, MatchSnapshot, MinimapUnit, PingKind, SimEvent, Team } from '../game/sim/types';
import {
  ICONS,
  SKILL_KEYS,
  cornerOrbs,
  heroAva,
  itemEmblem,
  passiveEmblem,
  skillEmblem,
} from './art';
import { BUFF_ICONS, HUD_PILL_ICONS, gameIconSvg, type GameIconId } from './gameIcons';
import {
  clamp,
  esc,
  fmtCd,
  fmtCountdown,
  fmtNum,
  fmtTime,
  laneLabel,
  remapSkillKeys,
  towerTierLabel,
} from './helpers';
import { MinimapRenderer } from './minimap';
import { ShopPanel } from './hudShop';
import { Scoreboard } from './hudScoreboard';
import { PauseMenu } from './hudPause';
import { buildItemTooltip } from './tooltips';
import type { DamageNumberKind, KeyHints, MinimapData, SkillAimUiState, TooltipContent, UIHost } from './types';

type BannerTone = 'gold' | 'ally' | 'enemy' | 'victory' | 'defeat' | 'info';
type PingTone = 'info' | 'gold' | 'warn' | 'danger';

interface Banner {
  kicker: string;
  title: string;
  sub: string;
  tone: BannerTone;
  duration: number;
}

interface SkillRefs {
  root: HTMLButtonElement;
  slot: number;
  cd: HTMLElement;
  cdText: HTMLElement;
  cost: HTMLElement;
  pips: HTMLElement;
  plus: HTMLElement;
}

interface PassiveRefs {
  root: HTMLElement;
  cd: HTMLElement;
  cdText: HTMLElement;
  stacks: HTMLElement;
}

export const DEFAULT_KEY_HINTS: KeyHints = {
  move: 'WASD',
  aim: '鼠标',
  attack: '左键',
  moveClick: '右键',
  skill: 'Q/E/R/F',
  recall: 'B',
  shop: 'P',
  scoreboard: 'Tab',
  pause: 'Esc',
  recenter: '空格',
  levelUp: 'Ctrl+Q/E/R/F',
  ping: 'G',
};

const SKILL_FAIL_TEXT: Record<string, string> = {
  cooldown: '技能冷却中',
  mana: '法力不足',
  dead: '已阵亡，无法施放',
  stun: '被控制，无法施放',
  silence: '被沉默，无法施放',
  stacks: '层数不足，无法施放',
  range: '距离过远',
  invalid: '当前无法施放',
  channel: '正在引导其他技能',
};

const PING_LABELS: Record<PingKind, string> = {
  attack: '进攻',
  retreat: '撤退',
  help: '请求支援',
  onMyWay: '请求集合',
};

const BUFF_META: Record<string, { icon: GameIconId; color: string }> = {
  redBuff: { icon: BUFF_ICONS.redBuff, color: '#ff7a5c' },
  blueBuff: { icon: BUFF_ICONS.blueBuff, color: '#6fb6ff' },
  tyrant: { icon: BUFF_ICONS.tyrant, color: '#ffb347' },
  overlord: { icon: BUFF_ICONS.overlord, color: '#c9a2ff' },
};

const DEFAULT_BUFF_META: { icon: GameIconId; color: string } = { icon: BUFF_ICONS.default, color: '#e8c477' };

const DAMAGE_KINDS: Record<string, DamageNumberKind> = {
  physical: 'physical',
  normal: 'physical',
  damage: 'physical',
  ad: 'physical',
  magic: 'magic',
  ap: 'magic',
  true: 'true',
  crit: 'crit',
  heal: 'heal',
  shield: 'shield',
  absorb: 'shield',
  gold: 'gold',
  xp: 'xp',
  exp: 'xp',
  info: 'info',
  miss: 'miss',
  dodge: 'miss',
};

const ROLE_LIST: HeroId[] = ['arthur', 'houyi', 'daji', 'hanxin', 'caiwenji', 'lianpo', 'libai', 'diaochan', 'wukong', 'luban'];

function playerOf(snapshot: MatchSnapshot | null): HeroSnapshot | null {
  if (!snapshot) return null;
  return (
    snapshot.heroes.find((h) => h.id === snapshot.playerEntityId) ?? snapshot.heroes.find((h) => h.isPlayer) ?? snapshot.heroes[0] ?? null
  );
}

function teamOf(snapshot: MatchSnapshot | null): Team {
  return playerOf(snapshot)?.team ?? 'blue';
}

/** Synthetic snapshot used before the first real one arrives, so the HUD never looks empty. */
function placeholderSnapshot(def: HeroDef): MatchSnapshot {
  const base = def.stats.base;
  const hero: HeroSnapshot = {
    id: 1,
    heroId: def.id,
    name: def.name,
    team: 'blue',
    role: def.role,
    isPlayer: true,
    level: 1,
    hp: base.maxHp,
    maxHp: base.maxHp,
    mp: base.maxMp,
    maxMp: base.maxMp,
    shield: 0,
    xp: 0,
    xpToNext: MATCH.xpForLevel(1),
    gold: MATCH.startingGold,
    items: [null, null, null, null, null, null],
    skillLevels: [0, 0, 0, 0],
    skillCooldowns: [0, 0, 0, 0],
    skillPoints: 0,
    kills: 0,
    deaths: 0,
    assists: 0,
    cs: 0,
    damageDealt: 0,
    damageTaken: 0,
    healingDone: 0,
    respawnTimer: 0,
    alive: true,
    pos: { x: -64, z: 64 },
    facing: 0,
    recall: { active: false, elapsed: 0, duration: MATCH.recallDuration },
    passiveStacks: 0,
    passiveCooldown: 0,
    buffs: [],
    statuses: [],
    attackCooldown: 0,
    attackSpeed: base.attackSpeed,
    attackDamage: base.attackDamage,
    abilityPower: base.abilityPower,
    armor: base.armor,
    magicResist: base.magicResist,
    moveSpeed: base.moveSpeed,
    attackRange: base.attackRange,
    critChance: base.critChance,
    cooldownReduction: base.cooldownReduction,
    autoLevel: true,
    autoAttack: true,
    autoBuy: false,
    channel: null,
    dash: null,
  };
  const units: MinimapUnit[] = [{ id: 1, kind: 'hero', team: 'blue', x: -64, z: 64, alive: true, heroId: def.id, isPlayer: true }];
  return {
    time: 0,
    phase: 'countdown',
    winner: null,
    endReason: null,
    blueKills: 0,
    redKills: 0,
    blueGold: MATCH.startingGold * 5,
    redGold: MATCH.startingGold * 5,
    wave: 0,
    nextWaveTime: MATCH.firstWaveTime,
    firstBlood: false,
    playerEntityId: 1,
    heroes: [hero],
    towers: [],
    monsters: [],
    minimap: units,
    bosses: {
      tyrant: { alive: false, respawnTimer: MATCH.firstBossTime, nextSpawnTime: MATCH.firstBossTime },
      overlord: { alive: false, respawnTimer: MATCH.firstBossTime, nextSpawnTime: MATCH.firstBossTime },
    },
    teamBuffs: { blue: { tyrant: 0, overlord: 0 }, red: { tyrant: 0, overlord: 0 } },
  };
}

/**
 * In-match HUD. Transparent overlay above the host's 3D canvas: top score bar,
 * minimap, bottom hero console (vitals, skills Q/E/R/F, equipment, gold,
 * shop & recall), kill feed, central banners, damage numbers, death / recall
 * overlays and the three overlays (pause menu, Tab scoreboard, P shop).
 */
export class HudScreen {
  readonly el: HTMLElement;
  readonly shop: ShopPanel;
  readonly scoreboard: Scoreboard;
  readonly pause: PauseMenu;
  snap: MatchSnapshot | null = null;
  private active = false;
  private team: Team = 'blue';
  private hints: KeyHints;

  private readonly minimap: MinimapRenderer;
  private readonly cache = new Map<string, string>();
  private heroDefId: HeroId | null = null;
  private skillRefs: SkillRefs[] = [];
  private passiveRefs: PassiveRefs | null = null;
  private lastLevel: number | null = null;

  // transient timers
  private feedTimers: number[] = [];
  private bannerQueue: Banner[] = [];
  private bannerBusy = false;
  private bannerTimer = 0;
  private bannerGapTimer = 0;
  private pingTimer = 0;
  private portraitTimer = 0;

  // element refs
  private elKillsBlue!: HTMLElement;
  private elKillsRed!: HTMLElement;
  private elGoldBlue!: HTMLElement;
  private elGoldRed!: HTMLElement;
  private elTeamBlue!: HTMLElement;
  private elTeamRed!: HTMLElement;
  private elTagBlue!: HTMLElement;
  private elTagRed!: HTMLElement;
  private elTime!: HTMLElement;
  private elPhase!: HTMLElement;
  private elClock!: HTMLElement;
  private elWave!: HTMLElement;
  private elNextWave!: HTMLElement;
  private elTowersBlue!: HTMLElement;
  private elTowersRed!: HTMLElement;
  private elObjectives!: HTMLElement;
  private elFeed!: HTMLElement;
  private elBanner!: HTMLElement;
  private elPing!: HTMLElement;
  private elLowHp!: HTMLElement;
  private elDamage!: HTMLElement;
  private elHints!: HTMLElement;
  private elRecall!: HTMLElement;
  private elRecallFill!: HTMLElement;
  private elRecallPct!: HTMLElement;
  private elDeath!: HTMLElement;
  private elRespawn!: HTMLElement;

  // console refs
  private elPortrait!: HTMLElement;
  private elAvatar!: HTMLElement;
  private elLevel!: HTMLElement;
  private elDeadMark!: HTMLElement;
  private elName!: HTMLElement;
  private elRole!: HTMLElement;
  private elKda!: HTMLElement;
  private elCs!: HTMLElement;
  private elHpBar!: HTMLElement;
  private elHpFill!: HTMLElement;
  private elShieldFill!: HTMLElement;
  private elHpText!: HTMLElement;
  private elMpFill!: HTMLElement;
  private elMpText!: HTMLElement;
  private elXpFill!: HTMLElement;
  private elXpText!: HTMLElement;
  private elBuffs!: HTMLElement;
  private elSkills!: HTMLElement;
  private elAttack!: HTMLElement;
  private elItems!: HTMLElement;
  private elGold!: HTMLElement;
  private elRecallBtn!: HTMLButtonElement;
  private elConsole!: HTMLElement;
  private elAssist!: HTMLElement;
  private elAssistToggle!: HTMLButtonElement;
  private elAssistAuto!: HTMLElement;
  private elAssistBuy!: HTMLButtonElement;
  private elAssistIcon!: HTMLElement;
  private elAssistProgress!: HTMLElement;
  private elAssistName!: HTMLElement;
  private elAssistCost!: HTMLElement;
  private elAssistNote!: HTMLElement;
  private elAim!: HTMLElement;
  private elTarget!: HTMLElement;
  private elMinimapCanvas!: HTMLCanvasElement;
  private aimState: SkillAimUiState | null = null;
  private hoveredEnemyId: number | null = null;

  constructor(private readonly host: UIHost) {
    this.hints = { ...DEFAULT_KEY_HINTS, ...(host.options.keyHints ?? {}) };
    this.el = document.createElement('section');
    this.el.className = 'ui-screen screen-game';
    this.el.dataset.ui = 'game';
    this.el.setAttribute('aria-label', '对局界面');
    this.el.innerHTML = this.template();
    this.el.addEventListener('click', this.onClick);

    this.cacheRefs();
    this.minimap = new MinimapRenderer(this.el.querySelector<HTMLCanvasElement>('[data-hud-minimap]') as HTMLCanvasElement);
    this.shop = new ShopPanel(host, this);
    this.scoreboard = new Scoreboard(host, this);
    this.pause = new PauseMenu(host, this);
    this.el.appendChild(this.pause.el);
    this.el.appendChild(this.scoreboard.el);
    this.el.appendChild(this.shop.el);

    this.elMinimapCanvas.addEventListener('click', this.onMinimapClick);
    this.elMinimapCanvas.addEventListener('contextmenu', this.onMinimapContext);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  /* ------------------------------ templates ------------------------------ */

  private template(): string {
    const h = this.hints;
    const k = (keys: string[]) => keys.map((x) => `<kbd class="kbd">${esc(x)}</kbd>`).join('');
    return `
      <div class="hud-vignette" aria-hidden="true"></div>
      <div class="hud-lowhp" data-hud-lowhp aria-hidden="true"></div>
      <div class="hud-damage-layer" data-hud-damage aria-hidden="true"></div>

      <header class="hud-topbar" aria-label="比分与时间">
        <div class="hud-team hud-team--blue" data-hud-team="blue">
          <span class="hud-team__crest" aria-hidden="true">${gameIconSvg('checked-shield')}</span>
          <div class="hud-team__main">
            <span class="hud-team__tag" data-hud-tag="blue">蓝方</span>
            <b class="hud-team__kills" data-hud-kills="blue">0</b>
          </div>
          <div class="hud-team__gold">${ICONS.coin}<span data-hud-gold="blue">0</span></div>
        </div>
        <div class="hud-clock" data-hud-clock>
          <span class="hud-clock__phase" data-hud-phase>部署阶段</span>
          <b class="hud-clock__time" data-hud-time>00:00</b>
          <span class="hud-clock__cap" aria-hidden="true"></span>
        </div>
        <div class="hud-team hud-team--red" data-hud-team="red">
          <div class="hud-team__gold">${ICONS.coin}<span data-hud-gold="red">0</span></div>
          <div class="hud-team__main">
            <span class="hud-team__tag" data-hud-tag="red">红方</span>
            <b class="hud-team__kills" data-hud-kills="red">0</b>
          </div>
          <span class="hud-team__crest" aria-hidden="true">${gameIconSvg('checked-shield')}</span>
        </div>
      </header>
      <div class="hud-objectives" data-hud-objectives aria-label="史诗资源"></div>

      <div class="hud-topleft">
        <div class="hud-infopill glass-pill">
          <span class="hud-infopill__glyph" aria-hidden="true">${gameIconSvg(HUD_PILL_ICONS.minions)}</span>
          <div><em>兵线 · 第 <b data-hud-wave>1</b> 波</em><span>距下一波 <b data-hud-nextwave>00:10</b></span></div>
        </div>
        <div class="hud-infopill glass-pill">
          <span class="hud-infopill__glyph" aria-hidden="true">${gameIconSvg(HUD_PILL_ICONS.towers)}</span>
          <div><em>防御塔</em><span><i class="dot dot--blue"></i>蓝 <b data-hud-towers="blue">9</b><i class="dot-sep">·</i><i class="dot dot--red"></i>红 <b data-hud-towers="red">9</b></span></div>
        </div>
      </div>

      <div class="hud-feed" data-hud-feed aria-live="polite"></div>
      <aside class="hud-target glass-pill" data-hud-target aria-hidden="true" aria-label="目标信息"></aside>

      <div class="hud-banner" data-hud-banner aria-live="assertive">
        <span class="hud-banner__wing hud-banner__wing--l" aria-hidden="true"></span>
        <div class="hud-banner__core">
          <span class="hud-banner__kicker"></span>
          <b class="hud-banner__title"></b>
          <span class="hud-banner__sub"></span>
        </div>
        <span class="hud-banner__wing hud-banner__wing--r" aria-hidden="true"></span>
      </div>

      <div class="hud-ping" data-hud-ping role="status"></div>

      <div class="hud-recall" data-hud-recall aria-hidden="true">
        <div class="hud-recall__panel glass-panel">
          <div class="hud-recall__head"><span>${ICONS.refresh} 回城引导中</span><b data-hud-recall-pct>0%</b></div>
          <div class="hud-recall__bar"><i data-hud-recall-fill></i></div>
          <em>保持静止 · 传送回己方泉水</em>
        </div>
      </div>

      <div class="hud-death" data-hud-death aria-hidden="true">
        <div class="hud-death__panel">
          <span class="hud-death__kicker">YOU HAVE FALLEN</span>
          <b class="hud-death__title">已 阵 亡</b>
          <div class="hud-death__timer">
            <span class="hud-death__ring" aria-hidden="true"></span>
            <div><em>复活倒计时</em><b data-hud-respawn>0.0</b><i>秒</i></div>
          </div>
          <p>等待复活期间可按 <kbd class="kbd">P</kbd> 打开商店，或按住 <kbd class="kbd">Tab</kbd> 查看战况</p>
        </div>
      </div>

      <aside class="hud-minimap glass-panel" aria-label="小地图">
        ${cornerOrbs()}
        <header class="hud-minimap__head"><span>峡谷战图</span><em>MINIMAP</em></header>
        <div class="hud-minimap__canvas">
          <canvas data-hud-minimap aria-label="峡谷小地图（左键进攻 / 右键撤退）"></canvas>
        </div>
      </aside>

      <div class="hud-console glass-panel" role="region" aria-label="英雄状态与技能">
        ${cornerOrbs('pn-corners--bright')}
        <div class="hud-aim" data-hud-aim role="status" aria-live="polite"></div>
        <div class="hud-assist" data-hud-assist>
          <button type="button" class="hud-assist__toggle is-on" data-hud="toggle-auto-attack" data-tip="auto-attack" aria-pressed="true" aria-label="自动普通攻击：开">
            <span class="hud-assist__dot" aria-hidden="true"></span>
            <span class="hud-assist__lbl">自动普攻</span>
            <b data-hud-assist-auto>开</b>
          </button>
          <button type="button" class="hud-assist__buy" data-hud="quick-buy" data-tip="quick-buy" aria-label="快捷购买推荐装">
            <span class="hud-assist__emblem" data-hud-assist-icon></span>
            <span class="hud-assist__info">
              <em>推荐出装 <i data-hud-assist-progress>0 / 6</i></em>
              <b data-hud-assist-name>—</b>
            </span>
            <span class="hud-assist__price">
              <span class="hud-assist__cost"><i class="hud-assist__coin">${ICONS.coin}</i><b data-hud-assist-cost>—</b></span>
              <em data-hud-assist-note></em>
            </span>
          </button>
        </div>
        <div class="hc-left">
          <div class="hc-portrait" data-hud-portrait data-tip="player-summary" aria-label="英雄信息">
            <div class="hc-avatar" data-hud-avatar></div>
            <span class="hc-level"><em>Lv</em><b data-hud-level>1</b></span>
            <span class="hc-deadmark" data-hud-deadmark>阵亡</span>
          </div>
          <div class="hc-vitals">
            <div class="hc-topline">
              <b class="hc-name" data-hud-name>—</b>
              <span class="hc-role" data-hud-role></span>
              <span class="hc-kda" data-hud-kda>0 / 0 / 0</span>
              <span class="hc-cs" data-hud-cs>补刀 0</span>
            </div>
            <div class="hc-bar hc-bar--hp" data-hud-hpbar>
              <div class="hc-bar__fill" data-hud-hpfill></div>
              <div class="hc-bar__shield" data-hud-shieldfill></div>
              <div class="hc-bar__ticks" aria-hidden="true"></div>
              <span class="hc-bar__text" data-hud-hptext>0 / 0</span>
            </div>
            <div class="hc-bar hc-bar--mp">
              <div class="hc-bar__fill" data-hud-mpfill></div>
              <span class="hc-bar__text" data-hud-mptext>0 / 0</span>
            </div>
            <div class="hc-bar hc-bar--xp">
              <div class="hc-bar__fill" data-hud-xpfill></div>
              <span class="hc-bar__text hc-bar__text--xp" data-hud-xptext>经验 0%</span>
            </div>
            <div class="hc-buffs" data-hud-buffs></div>
          </div>
        </div>
        <div class="hc-skills" data-hud-skills></div>
        <div class="hc-right">
          <div class="hc-items" data-hud-items></div>
          <div class="hc-economy">
            <div class="hc-gold" data-tip="gold-info">${ICONS.coin}<b data-hud-gold>0</b></div>
            <button type="button" class="hc-shopbtn" data-hud="open-shop" aria-label="打开商店（P）">${ICONS.bag}<span>商店</span><kbd class="kbd">${esc(h.shop)}</kbd></button>
            <button type="button" class="hc-recallbtn" data-hud="recall" data-tip="recall" aria-label="回城（${esc(h.recall)}）">${ICONS.refresh}<span>回城</span><kbd class="kbd">${esc(h.recall)}</kbd></button>
          </div>
        </div>
      </div>

      <div class="hud-hints glass-pill" data-hud-hints aria-label="操作提示"></div>
    `;
  }

  private cacheRefs(): void {
    const q = <T extends HTMLElement>(sel: string) => this.el.querySelector(sel) as T;
    this.elKillsBlue = q('[data-hud-kills="blue"]');
    this.elKillsRed = q('[data-hud-kills="red"]');
    this.elGoldBlue = q('[data-hud-gold="blue"]');
    this.elGoldRed = q('[data-hud-gold="red"]');
    this.elTeamBlue = q('[data-hud-team="blue"]');
    this.elTeamRed = q('[data-hud-team="red"]');
    this.elTagBlue = q('[data-hud-tag="blue"]');
    this.elTagRed = q('[data-hud-tag="red"]');
    this.elTime = q('[data-hud-time]');
    this.elPhase = q('[data-hud-phase]');
    this.elClock = q('[data-hud-clock]');
    this.elWave = q('[data-hud-wave]');
    this.elNextWave = q('[data-hud-nextwave]');
    this.elTowersBlue = q('[data-hud-towers="blue"]');
    this.elTowersRed = q('[data-hud-towers="red"]');
    this.elObjectives = q('[data-hud-objectives]');
    this.elFeed = q('[data-hud-feed]');
    this.elBanner = q('[data-hud-banner]');
    this.elPing = q('[data-hud-ping]');
    this.elLowHp = q('[data-hud-lowhp]');
    this.elDamage = q('[data-hud-damage]');
    this.elHints = q('[data-hud-hints]');
    this.elRecall = q('[data-hud-recall]');
    this.elRecallFill = q('[data-hud-recall-fill]');
    this.elRecallPct = q('[data-hud-recall-pct]');
    this.elDeath = q('[data-hud-death]');
    this.elRespawn = q('[data-hud-respawn]');
    this.elPortrait = q('[data-hud-portrait]');
    this.elAvatar = q('[data-hud-avatar]');
    this.elLevel = q('[data-hud-level]');
    this.elDeadMark = q('[data-hud-deadmark]');
    this.elName = q('[data-hud-name]');
    this.elRole = q('[data-hud-role]');
    this.elKda = q('[data-hud-kda]');
    this.elCs = q('[data-hud-cs]');
    this.elHpBar = q('[data-hud-hpbar]');
    this.elHpFill = q('[data-hud-hpfill]');
    this.elShieldFill = q('[data-hud-shieldfill]');
    this.elHpText = q('[data-hud-hptext]');
    this.elMpFill = q('[data-hud-mpfill]');
    this.elMpText = q('[data-hud-mptext]');
    this.elXpFill = q('[data-hud-xpfill]');
    this.elXpText = q('[data-hud-xptext]');
    this.elBuffs = q('[data-hud-buffs]');
    this.elSkills = q('[data-hud-skills]');
    this.elAttack = q('.hc-attack');
    this.elItems = q('[data-hud-items]');
    this.elGold = q('[data-hud-gold]:not([data-hud-gold="blue"]):not([data-hud-gold="red"])');
    this.elRecallBtn = q('.hc-recallbtn');
    this.elConsole = q('.hud-console');
    this.elAssist = q('[data-hud-assist]');
    this.elAssistToggle = q('[data-hud="toggle-auto-attack"]');
    this.elAssistAuto = q('[data-hud-assist-auto]');
    this.elAssistBuy = q('[data-hud="quick-buy"]');
    this.elAssistIcon = q('[data-hud-assist-icon]');
    this.elAssistProgress = q('[data-hud-assist-progress]');
    this.elAssistName = q('[data-hud-assist-name]');
    this.elAssistCost = q('[data-hud-assist-cost]');
    this.elAssistNote = q('[data-hud-assist-note]');
    this.elAim = q('[data-hud-aim]');
    this.elTarget = q('[data-hud-target]');
    this.elMinimapCanvas = q('[data-hud-minimap]');
  }

  /* --------------------------- cache primitives -------------------------- */

  private text(key: string, el: Element | null, value: string): void {
    if (!el) return;
    if (this.cache.get(key) === value) return;
    this.cache.set(key, value);
    el.textContent = value;
  }

  private html(key: string, el: Element | null, value: string): void {
    if (!el) return;
    if (this.cache.get(key) === value) return;
    this.cache.set(key, value);
    el.innerHTML = value;
  }

  private attr(key: string, el: Element | null, name: string, value: string): void {
    if (!el) return;
    if (this.cache.get(key) === value) return;
    this.cache.set(key, value);
    el.setAttribute(name, value);
  }

  private cls(key: string, el: Element | null, name: string, on: boolean): void {
    if (!el) return;
    const v = on ? '1' : '0';
    if (this.cache.get(key) === v) return;
    this.cache.set(key, v);
    el.classList.toggle(name, on);
  }

  private style(key: string, el: HTMLElement | null, prop: string, value: string): void {
    if (!el) return;
    if (this.cache.get(key) === value) return;
    this.cache.set(key, value);
    el.style.setProperty(prop, value);
  }

  /* ------------------------------ lifecycle ------------------------------ */

  onShow(): void {
    this.active = true;
    this.cache.clear();
    this.lastLevel = null;
    this.heroDefId = null;
    this.resetTransient();
    this.aimState = null;
    this.hoveredEnemyId = null;
    this.updateAimUi();
    this.minimap.clearPings();
    const real = this.host.getSnapshot();
    this.snap = real;
    const def = HEROES[playerOf(real)?.heroId ?? this.host.getSelectedHeroId()] ?? HEROES[this.host.getSelectedHeroId()];
    this.applyHeroStatic(def);
    const effective = real ?? placeholderSnapshot(def);
    this.team = teamOf(effective);
    this.renderHints();
    this.apply(effective);
    this.minimap.setData(effective, effective.playerEntityId, this.team);
    this.minimap.resize();
    this.minimap.start();
  }

  onHide(): void {
    this.active = false;
    this.minimap.stop();
    this.shop.close();
    this.scoreboard.hide();
    this.pause.close();
    this.resetTransient();
    this.setAimState(null);
    this.setHoveredEnemy(null);
    this.minimap.clearPings();
    this.snap = null;
    this.el.dataset.team = '';
  }

  isAnyOverlayOpen(): boolean {
    return this.shop.isOpen() || this.scoreboard.isOpen() || this.pause.isOpen();
  }

  get isShopOpen(): boolean {
    return this.shop.isOpen();
  }

  get snapshot(): MatchSnapshot | null {
    return this.snap;
  }

  /* ------------------------- aim state & target panel -------------------- */

  /** Host pushes the held-skill aiming state; null clears the hint + highlight. */
  setAimState(state: SkillAimUiState | null): void {
    this.aimState = state;
    this.updateAimUi();
  }

  /** Host pushes the currently hovered enemy hero id (null clears). */
  setHoveredEnemy(id: number | null): void {
    if (this.hoveredEnemyId === id) return;
    this.hoveredEnemyId = id;
    this.updateTargetPanel(this.snap);
  }

  private updateAimUi(): void {
    const st = this.aimState;
    const el = this.elAim;
    if (el) {
      if (st) {
        el.innerHTML = `<span class="hud-aim__key">${esc(st.key)}</span><b>${esc(st.name)}</b><em>松开施放 · 右键取消</em>`;
        el.style.setProperty('--ac', st.color);
        el.classList.add('is-on');
      } else {
        el.classList.remove('is-on');
        el.innerHTML = '';
      }
    }
    for (const refs of this.skillRefs) refs.root.classList.toggle('is-aiming', !!st && refs.slot === st.slot);
  }

  private updateTargetPanel(snapshot: MatchSnapshot | null): void {
    const el = this.elTarget;
    if (!el) return;
    const player = playerOf(snapshot);
    const hero = snapshot && this.hoveredEnemyId != null ? snapshot.heroes.find((h) => h.id === this.hoveredEnemyId) : undefined;
    if (!hero || !player || hero.team === player.team || !hero.alive) {
      this.cls('target-on', el, 'is-on', false);
      this.attr('target-aria', el, 'aria-hidden', 'true');
      return;
    }
    const def = HEROES[hero.heroId];
    const hpPct = hero.maxHp > 0 ? clamp((hero.hp / hero.maxHp) * 100, 0, 100) : 0;
    const mpPct = hero.maxMp > 0 ? clamp((hero.mp / hero.maxMp) * 100, 0, 100) : 0;
    const items = hero.items.map((id) => (id ? itemEmblem(id) : '<span class="hud-target__slot"></span>')).join('');
    const html = `<div class="hud-target__ava">${heroAva(hero.heroId, 'md')}</div>
      <div class="hud-target__main">
        <div class="hud-target__top"><b>${esc(def.name)}</b><em>Lv.${hero.level}</em><span>${esc(ROLE_INFO[hero.role]?.name ?? '')}</span></div>
        <div class="hud-target__bar hud-target__bar--hp"><i style="width:${hpPct.toFixed(1)}%"></i><span>${fmtNum(Math.max(0, Math.ceil(hero.hp)))} / ${fmtNum(Math.round(hero.maxHp))}${hero.shield > 0.5 ? ` +${fmtNum(Math.ceil(hero.shield))}` : ''}</span></div>
        <div class="hud-target__bar hud-target__bar--mp"><i style="width:${mpPct.toFixed(1)}%"></i></div>
      </div>
      <div class="hud-target__foot"><span>KDA <b>${hero.kills}/${hero.deaths}/${hero.assists}</b></span><span>补刀 <b>${hero.cs}</b></span><span class="hud-target__items">${items}</span></div>`;
    this.html('target-panel', el, html);
    this.cls('target-on', el, 'is-on', true);
    this.attr('target-aria', el, 'aria-hidden', 'false');
  }

  /* ----------------------------- public actions -------------------------- */

  openShop(open = true): void {
    if (open) {
      if (!this.active || this.shop.isOpen() || this.pause.isOpen()) return;
      if (this.scoreboard.isOpen()) this.scoreboard.hide();
      this.shop.open();
      this.host.syncPause();
    } else {
      this.closeShop();
    }
  }

  closeShop(): void {
    if (!this.shop.isOpen()) return;
    this.shop.close();
    this.host.syncPause();
  }

  openPause(): void {
    if (!this.active || this.pause.isOpen()) return;
    if (this.shop.isOpen()) this.shop.close();
    if (this.scoreboard.isOpen()) this.scoreboard.hide();
    this.pause.openMenu(this.host.getSnapshot() ?? this.snap);
    this.host.syncPause();
  }

  closePause(): void {
    if (!this.pause.isOpen()) return;
    this.pause.close();
    this.host.syncPause();
  }

  setPauseMenu(open: boolean): void {
    if (open) this.openPause();
    else this.closePause();
  }

  private showScoreboard(): void {
    if (!this.active || this.scoreboard.isOpen() || this.pause.isOpen() || this.shop.isOpen()) return;
    this.scoreboard.show(this.host.getSnapshot() ?? this.snap);
    this.host.syncPause();
  }

  private hideScoreboard(): void {
    if (!this.scoreboard.isOpen()) return;
    this.scoreboard.hide();
    this.host.syncPause();
  }

  /* ------------------------------ keyboard ------------------------------- */

  handleKeyDown(ev: KeyboardEvent): void {
    const key = ev.key;
    const code = ev.code;
    if (key === 'Escape' || key === 'Esc') {
      if (this.shop.isOpen()) {
        ev.preventDefault();
        this.closeShop();
        return;
      }
      if (this.scoreboard.isOpen()) return; // Tab is still held; wait for keyup
      if (ev.repeat) return;
      ev.preventDefault();
      if (this.pause.isOpen()) this.closePause();
      else this.openPause();
      return;
    }
    const isP = code === 'KeyP' || key === 'p' || key === 'P';
    if (isP) {
      if (ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (this.pause.isOpen()) return;
      ev.preventDefault();
      if (this.shop.isOpen()) this.closeShop();
      else if (!this.scoreboard.isOpen()) this.openShop(true);
      return;
    }
    const isTab = key === 'Tab' || code === 'Tab';
    if (isTab) {
      if (this.pause.isOpen() || this.shop.isOpen()) return; // allow focus navigation inside dialogs
      if (ev.ctrlKey || ev.altKey || ev.metaKey) return;
      ev.preventDefault();
      if (ev.repeat) return;
      if (!this.scoreboard.isOpen()) this.showScoreboard();
    }
  }

  handleKeyUp(ev: KeyboardEvent): void {
    if (ev.key === 'Tab' || ev.code === 'Tab') {
      if (this.scoreboard.isOpen()) this.hideScoreboard();
    }
  }

  private readonly onWindowBlur = (): void => {
    if (this.scoreboard.isOpen()) {
      this.scoreboard.hide();
      this.host.syncPause();
    }
  };

  private readonly onVisibility = (): void => {
    if (document.hidden) this.onWindowBlur();
  };

  /* -------------------------------- update ------------------------------- */

  updateHud(snapshot: MatchSnapshot): void {
    this.snap = snapshot;
    if (!this.active) return;
    this.apply(snapshot);
  }

  updateMinimap(data: MinimapData): void {
    this.minimap.setData(data, this.snap?.playerEntityId ?? this.host.getSnapshot()?.playerEntityId, this.team);
  }

  private apply(snapshot: MatchSnapshot): void {
    const player = playerOf(snapshot);
    if (!player) return;
    const def = HEROES[player.heroId];
    if (!def) return;
    if (this.heroDefId !== player.heroId) {
      this.heroDefId = player.heroId;
      this.cache.clear();
      this.lastLevel = null;
      this.applyHeroStatic(def);
    }
    this.team = player.team;
    this.el.dataset.team = player.team;
    this.updateTopbar(snapshot, player.team);
    this.updateConsole(snapshot, def, player);
    this.updateAssist(player);
    this.updateTargetPanel(snapshot);
    this.updateOverlays(snapshot);
    this.minimap.setData(snapshot, snapshot.playerEntityId, player.team);
    this.updateVitals(player);
    this.updateLowHp(player);
    this.updateDeath(player);
    this.updateRecall(player);
  }

  private updateOverlays(snapshot: MatchSnapshot): void {
    if (this.shop.isOpen()) this.shop.refresh(snapshot);
    if (this.scoreboard.isOpen()) this.scoreboard.refresh(snapshot);
    if (this.pause.isOpen()) this.pause.refresh(snapshot);
  }

  private renderHints(): void {
    const h = this.hints;
    const k = (keys: string[]) => keys.map((x) => `<kbd class="kbd">${esc(x)}</kbd>`).join('');
    const items: [string[], string][] = [
      [h.move.split('/'), '移动'],
      [h.aim.split('/'), '瞄准'],
      [h.attack.split('/'), '普攻'],
      [h.moveClick.split('/'), '移动/攻击'],
      [h.skill.split('/'), '技能'],
      [h.recall.split('/'), '回城'],
      [h.shop.split('/'), '商店'],
      [h.ping.split('/'), '信号'],
      [h.scoreboard.split('/'), '计分板'],
      [h.pause.split('/'), '暂停'],
      [h.recenter.split('/'), '回中'],
    ];
    this.elHints.innerHTML = items.map(([keys, label]) => `<span class="hud-hint">${k(keys)}<em>${esc(label)}</em></span>`).join('');
  }

  private applyHeroStatic(def: HeroDef): void {
    this.elName.textContent = def.name;
    this.elAvatar.innerHTML = heroAva(def.id, 'lg');
    this.elPortrait.style.setProperty('--hc', def.color);
    this.elConsole.style.setProperty('--hc', def.color);
    this.elConsole.style.setProperty('--ha', def.accent);

    const passive = `<div class="hc-ability hc-passive" data-tip="passive" aria-label="被动技能 ${esc(def.passive.name)}">
        <span class="hc-ability__emblem" style="--ec:${def.accent}">${passiveEmblem(def)}</span>
        <span class="hc-ability__key hc-ability__key--passive">被动</span>
        <span class="hc-ability__stacks" data-passive-stacks></span>
        <span class="hc-skill__cd"><span data-passive-cd></span></span>
      </div>`;

    const skills = def.skills
      .map(
        (s, slot) => `<button type="button" class="hc-ability hc-skill" data-hud-skill="${slot}" data-tip="skill:${slot}" aria-label="${SKILL_KEYS[slot]} ${esc(s.name)}">
          <span class="hc-ability__emblem" style="--ec:${s.color}">${skillEmblem(s)}</span>
          <span class="hc-ability__key">${SKILL_KEYS[slot]}</span>
          <span class="hc-ability__cost" data-skill-cost></span>
          <span class="hc-skill__cd"><span data-skill-cd></span></span>
          <span class="hc-ability__pips" data-skill-pips></span>
          <span class="hc-ability__plus" data-skill-plus aria-hidden="true">${ICONS.plus}</span>
        </button>`,
      )
      .join('');

    const attack = `<div class="hc-attack" data-tip="attack" role="img" aria-label="普通攻击（${esc(this.hints.attack)}）">
        <span class="hc-attack__ring" aria-hidden="true"></span>
        <span class="hc-attack__body">${ICONS.sword}<em>普攻</em></span>
        <span class="hc-attack__key">${esc(this.hints.attack)}</span>
      </div>`;

    this.elSkills.innerHTML = passive + skills + attack;
    this.elAttack = this.elSkills.querySelector<HTMLElement>('.hc-attack') as HTMLElement;

    const pRoot = this.elSkills.querySelector<HTMLElement>('.hc-passive') as HTMLElement;
    this.passiveRefs = {
      root: pRoot,
      cd: pRoot.querySelector<HTMLElement>('.hc-skill__cd') as HTMLElement,
      cdText: pRoot.querySelector<HTMLElement>('[data-passive-cd]') as HTMLElement,
      stacks: pRoot.querySelector<HTMLElement>('[data-passive-stacks]') as HTMLElement,
    };
    this.skillRefs = Array.from(this.elSkills.querySelectorAll<HTMLButtonElement>('.hc-skill')).map((root) => ({
      root,
      slot: Number(root.dataset.hudSkill),
      cd: root.querySelector<HTMLElement>('.hc-skill__cd') as HTMLElement,
      cdText: root.querySelector<HTMLElement>('[data-skill-cd]') as HTMLElement,
      cost: root.querySelector<HTMLElement>('[data-skill-cost]') as HTMLElement,
      pips: root.querySelector<HTMLElement>('[data-skill-pips]') as HTMLElement,
      plus: root.querySelector<HTMLElement>('[data-skill-plus]') as HTMLElement,
    }));
    // Reset caches related to the previous hero's dynamic console content.
    this.cache.set('items', '');
    this.cache.set('buffs', '');
  }

  /* ------------------------------- top bar ------------------------------- */

  private updateTopbar(snap: MatchSnapshot, team: Team): void {
    this.text('k-blue', this.elKillsBlue, String(snap.blueKills));
    this.text('k-red', this.elKillsRed, String(snap.redKills));
    this.text('g-blue', this.elGoldBlue, fmtNum(snap.blueGold));
    this.text('g-red', this.elGoldRed, fmtNum(snap.redGold));
    this.text('tag-blue', this.elTagBlue, team === 'blue' ? '我方 · 蓝方' : '敌方 · 蓝方');
    this.text('tag-red', this.elTagRed, team === 'red' ? '我方 · 红方' : '敌方 · 红方');
    this.cls('ally-blue', this.elTeamBlue, 'is-ally', team === 'blue');
    this.cls('ally-red', this.elTeamRed, 'is-ally', team === 'red');
    this.text('time', this.elTime, fmtTime(snap.time));
    const phaseText = snap.phase === 'countdown' ? '部署阶段' : snap.phase === 'ended' ? '对局结束' : '对局进行中';
    this.text('phase', this.elPhase, phaseText);
    this.cls('phase-count', this.elClock, 'is-countdown', snap.phase === 'countdown');
    this.cls('phase-ended', this.elClock, 'is-ended', snap.phase === 'ended');

    this.text('wave', this.elWave, String(snap.wave));
    const nextIn = snap.phase === 'ended' ? Number.NaN : Math.max(0, snap.nextWaveTime - snap.time);
    this.text('nextwave', this.elNextWave, Number.isFinite(nextIn) ? fmtCountdown(nextIn) : '—');

    if (snap.towers && snap.towers.length) {
      const blue = snap.towers.filter((t) => t.team === 'blue' && t.alive).length;
      const red = snap.towers.filter((t) => t.team === 'red' && t.alive).length;
      this.text('towers-blue', this.elTowersBlue, String(blue));
      this.text('towers-red', this.elTowersRed, String(red));
    } else {
      this.text('towers-blue', this.elTowersBlue, '—');
      this.text('towers-red', this.elTowersRed, '—');
    }

    const bosses = snap.bosses;
    if (bosses) {
      const chip = (kind: 'tyrant' | 'overlord', b: { alive: boolean; respawnTimer: number; nextSpawnTime: number }, name: string): string => {
        let status: string;
        let cls = 'is-wait';
        if (b.alive) {
          status = '已刷新';
          cls = 'is-alive';
        } else {
          const rem = b.nextSpawnTime > snap.time ? b.nextSpawnTime - snap.time : b.respawnTimer;
          status = fmtCountdown(rem);
          if (rem <= 10) cls = 'is-soon';
        }
        return `<span class="obj-chip obj-chip--${kind} ${cls}"><i class="obj-chip__gem" aria-hidden="true"></i><em>${name}</em><b>${status}</b></span>`;
      };
      let html = chip('tyrant', bosses.tyrant, '暴君') + chip('overlord', bosses.overlord, '主宰');
      const tb = snap.teamBuffs;
      if (tb) {
        (['blue', 'red'] as Team[]).forEach((tm) => {
          if (tb[tm].tyrant > 0) html += `<span class="obj-chip obj-chip--buff obj-chip--${tm}"><i class="obj-chip__gem" aria-hidden="true"></i><em>${TEAM_LABEL[tm]}·暴君</em><b>${fmtCountdown(tb[tm].tyrant)}</b></span>`;
          if (tb[tm].overlord > 0) html += `<span class="obj-chip obj-chip--buff obj-chip--${tm}"><i class="obj-chip__gem" aria-hidden="true"></i><em>${TEAM_LABEL[tm]}·主宰</em><b>${fmtCountdown(tb[tm].overlord)}</b></span>`;
        });
      }
      this.html('objectives', this.elObjectives, html);
    } else {
      this.html('objectives', this.elObjectives, '');
    }
  }

  /* -------------------------------- console ------------------------------ */

  private updateConsole(snap: MatchSnapshot, def: HeroDef, hero: HeroSnapshot): void {
    this.text('level', this.elLevel, String(hero.level));
    this.text('name', this.elName, def.name);
    this.text('role', this.elRole, ROLE_INFO[hero.role]?.name ?? ROLE_INFO[def.role]?.name ?? '');
    this.text('kda', this.elKda, `${hero.kills} / ${hero.deaths} / ${hero.assists}`);
    this.text('cs', this.elCs, `补刀 ${hero.cs}`);
    this.text('gold', this.elGold, fmtNum(hero.gold));
    this.cls('avatar-dead', this.elPortrait, 'is-dead', !hero.alive);
    this.cls('deadmark', this.elDeadMark, 'is-on', !hero.alive);
    this.style('avatarc', this.elPortrait, '--hc', def.color);

    // level up detection
    if (this.lastLevel !== null && hero.level > this.lastLevel) {
      this.ping(`升级！Lv.${hero.level} · 获得技能点`, 'gold');
      this.elPortrait.classList.remove('is-levelup');
      void this.elPortrait.offsetWidth;
      this.elPortrait.classList.add('is-levelup');
      if (this.portraitTimer) window.clearTimeout(this.portraitTimer);
      this.portraitTimer = window.setTimeout(() => this.elPortrait.classList.remove('is-levelup'), 950);
    }
    this.lastLevel = hero.level;

    // items
    const itemsSig = hero.items.join(',');
    if (this.cache.get('items') !== itemsSig) {
      this.cache.set('items', itemsSig);
      this.elItems.innerHTML = hero.items
        .map((id, slot) => {
          if (id) {
            const it = ITEMS[id];
            return `<button type="button" class="hc-item" data-hud-item="${slot}" data-tip="equip:${slot}" aria-label="装备栏 ${slot + 1}：${esc(it.name)}">${itemEmblem(id)}</button>`;
          }
          return `<span class="hc-item hc-item--empty" data-tip="equip:${slot}" aria-label="空装备栏 ${slot + 1}"></span>`;
        })
        .join('');
    }

    // recall button depends on callback availability
    const hasRecall = typeof this.host.options.onRecall === 'function';
    this.cls('recallbtn', this.elRecallBtn, 'is-hidden', !hasRecall);
    if (!hasRecall) this.elRecallBtn.setAttribute('tabindex', '-1');

    this.updateSkills(def, hero);
  }

  /** HUD assist bar: auto-attack toggle + quick-buy for the next recommended item. */
  private updateAssist(hero: HeroSnapshot): void {
    const build = recommendedBuildState(hero.heroId, hero.items, hero.gold);

    // Auto-attack toggle.
    const autoOn = hero.autoAttack !== false;
    this.cls('assist-toggle-on', this.elAssistToggle, 'is-on', autoOn);
    this.attr('assist-toggle-pressed', this.elAssistToggle, 'aria-pressed', String(autoOn));
    this.attr('assist-toggle-aria', this.elAssistToggle, 'aria-label', `自动普通攻击：${autoOn ? '开' : '关'}`);
    this.text('assist-auto', this.elAssistAuto, autoOn ? '开' : '关');

    // Quick-buy button.
    let mode: 'ok' | 'poor' | 'full' | 'complete';
    let note: string;
    let aria: string;
    if (build.complete) {
      mode = 'complete';
      note = '已集齐';
      aria = '推荐出装已集齐';
    } else if (build.full) {
      mode = 'full';
      note = '栏已满';
      aria = `快捷购买推荐装：${build.nextItem?.name ?? ''}，装备栏已满，请先出售一件装备`;
    } else if (build.nextItem) {
      const can = build.canBuyNext;
      mode = can ? 'ok' : 'poor';
      note = can ? (hero.autoBuy ? '自动购买' : '点击购买') : `还差 ${fmtNum(build.shortfall)}`;
      aria = can
        ? `快捷购买推荐装：${build.nextItem.name}，价格 ${fmtNum(build.nextItem.cost)}`
        : `快捷购买推荐装：${build.nextItem.name}，金币不足，还差 ${fmtNum(build.shortfall)}`;
    } else {
      mode = 'poor';
      note = '';
      aria = '快捷购买推荐装';
    }
    this.cls('assist-buy-ok', this.elAssistBuy, 'is-ok', mode === 'ok');
    this.cls('assist-buy-poor', this.elAssistBuy, 'is-poor', mode === 'poor');
    this.cls('assist-buy-full', this.elAssistBuy, 'is-full', mode === 'full');
    this.cls('assist-buy-complete', this.elAssistBuy, 'is-complete', mode === 'complete');
    this.cls('assist-buy-auto', this.elAssistBuy, 'is-auto', !!hero.autoBuy && !build.complete);
    // Poor is still clickable (it explains how much gold is missing); only
    // full / complete states have no further action.
    this.attr('assist-buy-disabled', this.elAssistBuy, 'aria-disabled', String(build.complete || build.full));
    this.attr('assist-buy-aria', this.elAssistBuy, 'aria-label', aria);

    // Rebuild the emblem only when the target changes.
    const iconKey = build.nextItemId ?? (build.complete ? 'complete' : 'none');
    if (this.cache.get('assist-icon') !== iconKey) {
      this.cache.set('assist-icon', iconKey);
      this.elAssistIcon.innerHTML = build.nextItemId
        ? itemEmblem(build.nextItemId)
        : build.complete
          ? `<span class="hud-assist__done">${ICONS.check}</span>`
          : '';
    }
    this.text('assist-name', this.elAssistName, build.nextItem ? build.nextItem.name : build.complete ? '推荐装已集齐' : '—');
    this.text('assist-progress', this.elAssistProgress, `${build.ownedCount}/${build.total}`);
    this.text('assist-cost', this.elAssistCost, build.nextItem ? fmtNum(build.nextItem.cost) : '—');
    this.text('assist-note', this.elAssistNote, note);
  }

  private updateSkills(def: HeroDef, hero: HeroSnapshot | null): void {
    // passive
    const p = this.passiveRefs;
    if (p) {
      const stacks = hero?.passiveStacks ?? 0;
      const required = def.skills.find((s) => typeof s.requiresStacks === 'number')?.requiresStacks ?? 0;
      const stackText = stacks > 0 ? (required > 0 ? `${Math.min(stacks, required)}/${required}` : `×${stacks}`) : '';
      this.text('passive-stacks', p.stacks, stackText);
      this.cls('passive-stackson', p.root, 'has-stacks', stackText !== '');
      this.style('passive-ec', p.root, '--ec', def.accent);
      const cd = hero?.passiveCooldown ?? 0;
      this.cls('passive-cd', p.root, 'is-cooling', cd > 0);
      this.style('passive-cdvar', p.root, '--cd', cd > 0 ? '100%' : '0%');
      this.text('passive-cdt', p.cdText, cd > 0 ? (cd < 10 ? cd.toFixed(1) : String(Math.ceil(cd))) : '');
    }

    // active skills
    for (const refs of this.skillRefs) {
      const slot = refs.slot;
      const s = def.skills[slot];
      if (!s) continue;
      const lvl = hero?.skillLevels?.[slot] ?? 0;
      const maxLvl = s.maxLevel;
      const cd = hero?.skillCooldowns?.[slot] ?? 0;
      const cooling = cd > 0.001;
      const manaIdx = Math.min(Math.max(lvl - 1, 0), s.manaCost.length - 1);
      const mana = s.manaCost[manaIdx] ?? 0;
      const cdBase = s.cooldown[Math.min(Math.max(lvl - 1, 0), s.cooldown.length - 1)] ?? 1;
      const canUp = (hero?.skillPoints ?? 0) > 0 && lvl < maxLvl;
      const nomana = !cooling && lvl > 0 && !!hero && hero.mp < mana;
      const locked = lvl <= 0;

      this.cls(`sk${slot}-cool`, refs.root, 'is-cooling', cooling);
      this.cls(`sk${slot}-lock`, refs.root, 'is-locked', locked);
      this.cls(`sk${slot}-nomana`, refs.root, 'is-nomana', nomana);
      this.cls(`sk${slot}-up`, refs.root, 'can-upgrade', canUp);
      this.cls(`sk${slot}-max`, refs.root, 'is-maxed', lvl >= maxLvl);
      this.cls(`sk${slot}-aim`, refs.root, 'is-aiming', this.aimState?.slot === slot);
      this.style(`sk${slot}-cdp`, refs.root, '--cd', cooling ? `${Math.round(clamp(cd / cdBase, 0, 1) * 100)}%` : '0%');
      this.style(`sk${slot}-glow`, refs.root, '--ec', s.color);
      this.text(`sk${slot}-cdt`, refs.cdText, cooling ? fmtCd(cd) : '');
      this.text(`sk${slot}-cost`, refs.cost, lvl > 0 && mana > 0 ? String(mana) : '');
      this.cls(`sk${slot}-coston`, refs.cost, 'is-on', lvl > 0 && mana > 0);
      this.style(`sk${slot}-pipsv`, refs.pips, '--n', String(maxLvl));
      this.html(
        `sk${slot}-pips`,
        refs.pips,
        Array.from({ length: maxLvl }, (_, i) => `<i class="${i < lvl ? 'is-on' : ''}"></i>`).join(''),
      );
      this.cls(`sk${slot}-plus`, refs.plus, 'is-on', canUp);
      let aria = `${SKILL_KEYS[slot]} ${s.name} · 等级 ${lvl}/${maxLvl}`;
      if (canUp) aria += ' · 可升级';
      else if (locked) aria += ' · 未学习';
      else if (cooling) aria += ` · 冷却 ${fmtCd(cd)} 秒`;
      else if (nomana) aria += ' · 法力不足';
      this.attr(`sk${slot}-aria`, refs.root, 'aria-label', aria);
      this.attr(`sk${slot}-disabled`, refs.root, 'aria-disabled', String(locked && !canUp));
    }

    // basic attack cooldown ring
    if (hero && hero.attackSpeed > 0) {
      const progress = clamp(1 - (hero.attackCooldown ?? 0) * hero.attackSpeed, 0, 1);
      this.style('atk-p', this.elAttack, '--p', `${Math.round(progress * 100)}%`);
      this.cls('atk-ready', this.elAttack, 'is-ready', progress >= 0.999);
    } else {
      this.style('atk-p', this.elAttack, '--p', '100%');
      this.cls('atk-ready', this.elAttack, 'is-ready', true);
    }
  }

  /* ------------------------------- vitals -------------------------------- */

  private updateVitals(hero: HeroSnapshot): void {
    // HP + shield
    const hpPct = hero.maxHp > 0 ? clamp((hero.hp / hero.maxHp) * 100, 0, 100) : 0;
    const shieldPct = hero.maxHp > 0 ? clamp((hero.shield / hero.maxHp) * 100, 0, 100 - hpPct) : 0;
    this.style('hp-w', this.elHpFill, 'width', `${hpPct.toFixed(1)}%`);
    this.style('sh-w', this.elShieldFill, 'width', `${shieldPct.toFixed(1)}%`);
    this.style('sh-l', this.elShieldFill, 'left', `${hpPct.toFixed(1)}%`);
    this.cls('hp-low', this.elHpBar, 'is-low', hpPct < 30);
    this.text(
      'hp-text',
      this.elHpText,
      `${fmtNum(Math.max(0, Math.ceil(hero.hp)))} / ${fmtNum(Math.round(hero.maxHp))}${hero.shield > 0.5 ? `  +${fmtNum(Math.ceil(hero.shield))}` : ''}`,
    );
    const mpPct = hero.maxMp > 0 ? clamp((hero.mp / hero.maxMp) * 100, 0, 100) : 0;
    this.style('mp-w', this.elMpFill, 'width', `${mpPct.toFixed(1)}%`);
    this.text('mp-text', this.elMpText, `${fmtNum(Math.max(0, Math.floor(hero.mp)))} / ${fmtNum(Math.round(hero.maxMp))}`);
    const xpPct = hero.xpToNext > 0 ? clamp((hero.xp / hero.xpToNext) * 100, 0, 100) : 0;
    this.style('xp-w', this.elXpFill, 'width', `${xpPct.toFixed(1)}%`);
    this.text('xp-text', this.elXpText, `经验 ${Math.floor(xpPct)}%`);

    // buffs
    const buffs = hero.buffs ?? [];
    const buffSig = buffs.map((b) => `${b.id}:${Math.ceil(b.remaining)}`).join('|');
    if (this.cache.get('buffs') !== buffSig) {
      this.cache.set('buffs', buffSig);
      this.elBuffs.innerHTML = buffs
        .map((b, i) => {
          const meta = BUFF_META[b.id] ?? BUFF_META[b.source] ?? DEFAULT_BUFF_META;
          const label = (b.name || b.id).replace(/之力$/, '');
          const short = label.length > 4 ? label.slice(0, 4) : label;
          return `<span class="hc-buff" data-tip="buff:${i}" style="--bc:${meta.color}"><i>${gameIconSvg(meta.icon)}</i><b>${esc(short)}</b><em>${Math.max(0, Math.ceil(b.remaining))}s</em></span>`;
        })
        .join('');
    }
  }

  /* ------------------------------ overlays ------------------------------- */

  private updateLowHp(hero: HeroSnapshot): void {
    const low = hero.alive && hero.maxHp > 0 && hero.hp / hero.maxHp < 0.3;
    this.cls('lowhp', this.elLowHp, 'is-on', low);
  }

  private updateDeath(hero: HeroSnapshot): void {
    const dead = !hero.alive;
    this.cls('death', this.elDeath, 'is-on', dead);
    this.attr('death-aria', this.elDeath, 'aria-hidden', String(!dead));
    if (dead) {
      this.text('respawn', this.elRespawn, Math.max(0, hero.respawnTimer).toFixed(1));
    }
  }

  private updateRecall(hero: HeroSnapshot): void {
    const active = hero.alive && !!hero.recall && hero.recall.active;
    this.cls('recall', this.elRecall, 'is-on', active);
    if (active) {
      const dur = hero.recall.duration > 0 ? hero.recall.duration : MATCH.recallDuration;
      const p = clamp(hero.recall.elapsed / dur, 0, 1);
      this.style('recall-w', this.elRecallFill, 'width', `${(p * 100).toFixed(1)}%`);
      this.text('recall-pct', this.elRecallPct, `${Math.round(p * 100)}%`);
    }
  }

  /* --------------------------- transient helpers ------------------------- */

  private ping(text: string, tone: PingTone = 'info'): void {
    const el = this.elPing;
    el.className = `hud-ping hud-ping--${tone} is-on`;
    el.textContent = text;
    if (this.pingTimer) window.clearTimeout(this.pingTimer);
    this.pingTimer = window.setTimeout(() => el.classList.remove('is-on'), 1500);
  }

  private resetTransient(): void {
    for (const t of this.feedTimers) window.clearTimeout(t);
    this.feedTimers = [];
    if (this.bannerTimer) window.clearTimeout(this.bannerTimer);
    if (this.bannerGapTimer) window.clearTimeout(this.bannerGapTimer);
    if (this.pingTimer) window.clearTimeout(this.pingTimer);
    if (this.portraitTimer) window.clearTimeout(this.portraitTimer);
    this.bannerTimer = 0;
    this.bannerGapTimer = 0;
    this.pingTimer = 0;
    this.portraitTimer = 0;
    this.bannerQueue = [];
    this.bannerBusy = false;
    if (this.elFeed) this.elFeed.innerHTML = '';
    if (this.elBanner) this.elBanner.className = 'hud-banner';
    if (this.elPing) this.elPing.className = 'hud-ping';
    if (this.elDamage) this.elDamage.innerHTML = '';
    if (this.elLowHp) this.elLowHp.classList.remove('is-on');
    if (this.elDeath) this.elDeath.classList.remove('is-on');
    if (this.elRecall) this.elRecall.classList.remove('is-on');
    if (this.elPortrait) this.elPortrait.classList.remove('is-levelup');
  }

  pushFeed(inner: string, tone: 'ally' | 'enemy' | 'neutral' | 'gold' = 'neutral', ttl = 7000): void {
    const el = document.createElement('div');
    el.className = `feed-item feed-item--${tone}`;
    el.innerHTML = inner;
    this.elFeed.prepend(el);
    while (this.elFeed.childElementCount > 6) this.elFeed.lastElementChild?.remove();
    const timer = window.setTimeout(() => {
      el.classList.add('is-out');
      const t2 = window.setTimeout(() => el.remove(), 320);
      this.feedTimers.push(t2);
    }, ttl);
    this.feedTimers.push(timer);
  }

  private announce(b: Banner): void {
    this.bannerQueue.push(b);
    if (!this.bannerBusy) this.nextBanner();
  }

  private nextBanner(): void {
    if (!this.active) {
      this.bannerBusy = false;
      return;
    }
    const b = this.bannerQueue.shift();
    const el = this.elBanner;
    if (!b) {
      this.bannerBusy = false;
      el.classList.remove('is-show');
      return;
    }
    this.bannerBusy = true;
    el.className = `hud-banner hud-banner--${b.tone}`;
    const kicker = el.querySelector<HTMLElement>('.hud-banner__kicker');
    const title = el.querySelector<HTMLElement>('.hud-banner__title');
    const sub = el.querySelector<HTMLElement>('.hud-banner__sub');
    if (kicker) kicker.textContent = b.kicker;
    if (title) title.textContent = b.title;
    if (sub) {
      sub.textContent = b.sub;
      sub.style.display = b.sub ? '' : 'none';
    }
    void el.offsetWidth;
    el.classList.add('is-show');
    this.bannerTimer = window.setTimeout(() => {
      el.classList.remove('is-show');
      this.bannerGapTimer = window.setTimeout(() => this.nextBanner(), 340);
    }, b.duration);
  }

  /* ----------------------------- damage numbers -------------------------- */

  spawnDamageNumber(x: number, y: number, text: string, kind: string = 'physical'): void {
    if (!this.elDamage) return;
    const k = DAMAGE_KINDS[kind] ?? 'physical';
    const node = document.createElement('div');
    node.className = `dmg dmg--${k}`;
    node.textContent = text;
    const jx = (Math.random() - 0.5) * 30;
    const jy = (Math.random() - 0.5) * 12;
    node.style.left = `${Math.round(x + jx)}px`;
    node.style.top = `${Math.round(y + jy)}px`;
    this.elDamage.appendChild(node);
    while (this.elDamage.childElementCount > 90) this.elDamage.firstElementChild?.remove();
    window.setTimeout(() => node.remove(), 1250);
  }

  /* ------------------------------- events -------------------------------- */

  handleEvents(events: SimEvent[]): void {
    if (!this.active || !Array.isArray(events) || events.length === 0) return;
    const snap = this.host.getSnapshot() ?? this.snap;
    const player = playerOf(snap);
    const playerId = snap?.playerEntityId ?? player?.id ?? -1;
    const playerTeam = snap ? teamOf(snap) : this.team;

    const kinds = new Set<string>();
    for (const ev of events) if (ev.type === 'announcement') kinds.add(ev.kind);

    const banners: Banner[] = [];
    for (const ev of events) {
      switch (ev.type) {
        case 'kill': {
          const victim = snap?.heroes.find((h) => h.id === ev.victimId);
          const killerTeam: Team | null = victim ? (victim.team === 'blue' ? 'red' : 'blue') : null;
          const tone: 'ally' | 'enemy' | 'neutral' = killerTeam ? (killerTeam === playerTeam ? 'ally' : 'enemy') : 'neutral';
          const killerName = ev.killerName || (ev.killerId == null ? '防御塔' : '英雄');
          const killerCrest = ev.killerHeroId
            ? heroAva(ev.killerHeroId, 'xs')
            : `<span class="feed-crest">${gameIconSvg(ev.killerId == null ? HUD_PILL_ICONS.towers : HUD_PILL_ICONS.minions)}</span>`;
          const victimCrest = heroAva(ev.victimHeroId, 'xs');
          const multiTag = ev.multiKill && ev.multiKill >= 2 ? multiKillTitle(ev.multiKill) : null;
          const streakTag = ev.streakTitle ?? streakTitleFor(ev.streak);
          const tag = ev.firstBlood
            ? '<span class="feed-tag feed-tag--fb">第一滴血</span>'
            : multiTag
              ? `<span class="feed-tag feed-tag--multi">${esc(multiTag)}</span>`
              : streakTag
                ? `<span class="feed-tag feed-tag--streak">${esc(streakTag)}</span>`
                : ev.streak >= 3
                  ? `<span class="feed-tag">${ev.streak} 连杀</span>`
                  : '';
          this.pushFeed(
            `${killerCrest}<span class="feed-item__text"><b class="feed-killer">${esc(killerName)}</b><i class="feed-sword">${ICONS.sword}</i><b class="feed-victim">${esc(ev.victimName)}</b></span>${victimCrest}${tag}`,
            tone,
            7500,
          );
          if (ev.firstBlood && !kinds.has('firstBlood')) {
            banners.push({
              kicker: 'FIRST BLOOD',
              title: '第一滴血',
              sub: `${killerName} 击败 ${ev.victimName}`,
              tone: 'gold',
              duration: 2500,
            });
          }
          break;
        }
        case 'towerDestroyed': {
          const lane = laneLabel(ev.lane);
          const tier = towerTierLabel(ev.tier);
          const own = ev.team === playerTeam;
          this.pushFeed(
            `<span class="feed-item__ico feed-item__ico--tower">${ICONS.tower}</span><span class="feed-item__text"><b>${TEAM_LABEL[ev.team]}${lane}${tier}</b> 被摧毁</span>`,
            own ? 'enemy' : 'ally',
          );
          if (!kinds.has('tower') && !kinds.has('objective') && !kinds.has('boss')) {
            banners.push({
              kicker: 'TOWER DESTROYED',
              title: '防御塔被摧毁',
              sub: `${TEAM_LABEL[ev.team]} · ${lane}${tier}`,
              tone: own ? 'enemy' : 'ally',
              duration: 2200,
            });
          }
          break;
        }
        case 'crystalDestroyed': {
          const own = ev.team === playerTeam;
          this.pushFeed(
            `<span class="feed-item__ico feed-item__ico--tower">${ICONS.crystal}</span><span class="feed-item__text"><b>${TEAM_LABEL[ev.team]}水晶</b> 被摧毁</span>`,
            own ? 'enemy' : 'ally',
          );
          if (!kinds.has('victory') && !kinds.has('defeat') && !kinds.has('info') && !kinds.has('objective')) {
            banners.push({
              kicker: 'CRYSTAL DESTROYED',
              title: `${TEAM_LABEL[ev.team]}水晶被摧毁`,
              sub: own ? '我方防线告急' : '胜利在望',
              tone: own ? 'enemy' : 'victory',
              duration: 2600,
            });
          }
          break;
        }
        case 'monsterKilled': {
          if (ev.monsterType === 'tyrant' || ev.monsterType === 'overlord') {
            const boss = ev.monsterType === 'tyrant' ? '暴君' : '主宰';
            const own = ev.team === playerTeam;
            this.pushFeed(
              `<span class="feed-item__ico feed-item__ico--boss">${gameIconSvg(ev.monsterType === 'tyrant' ? BUFF_ICONS.tyrant : BUFF_ICONS.overlord)}</span><span class="feed-item__text"><b>${boss}</b> 被 ${TEAM_LABEL[ev.team]}击败</span>`,
              own ? 'ally' : 'enemy',
              8000,
            );
            if (!kinds.has('boss') && !kinds.has('objective')) {
              banners.push({
                kicker: 'EPIC MONSTER',
                title: `${boss}已被击败`,
                sub: `${TEAM_LABEL[ev.team]}获得${boss}之力`,
                tone: own ? 'ally' : 'enemy',
                duration: 2600,
              });
            }
          }
          break;
        }
        case 'announcement': {
          banners.push({
            kicker: this.announcementKicker(ev.kind),
            title: ev.text,
            sub: ev.subtext ?? '',
            tone: this.announcementTone(ev.kind, ev.team, playerTeam),
            duration:
              ev.kind === 'victory' || ev.kind === 'defeat' || ev.kind === 'firstBlood' || ev.kind === 'boss'
                ? 2900
                : ev.kind === 'multiKill'
                  ? 2800
                  : ev.kind === 'streak'
                    ? 2500
                    : 2300,
          });
          break;
        }
        case 'ping': {
          this.minimap.addPing({ x: ev.pos.x, z: ev.pos.z, kind: ev.kind });
          const own = ev.heroId === playerId;
          const label = PING_LABELS[ev.kind] ?? '信号';
          this.ping(`${own ? '已发送信号' : '队友信号'}：${label}`, ev.kind === 'retreat' ? 'info' : 'gold');
          break;
        }
        case 'surrender': {
          this.pushFeed(
            `<span class="feed-item__ico">${ICONS.flag}</span><span class="feed-item__text"><b>${TEAM_LABEL[ev.team]}</b> 发起投降</span>`,
            ev.team === playerTeam ? 'ally' : 'enemy',
          );
          break;
        }
        case 'skillFail': {
          if (ev.casterId === playerId) {
            const msg = SKILL_FAIL_TEXT[ev.reason] ?? '无法施放技能';
            this.ping(`${SKILL_KEYS[ev.slot] ?? ''} · ${msg}`.trim(), 'warn');
          }
          break;
        }
        case 'itemBought': {
          if (ev.heroId === playerId) {
            const it = ITEMS[ev.itemId];
            if (it) this.host.showToast(`已购买「${it.name}」`, 'gold');
          }
          break;
        }
        case 'itemSold': {
          if (ev.heroId === playerId) {
            const it = ITEMS[ev.itemId];
            if (it) this.host.showToast(`已出售「${it.name}」 · +${fmtNum(getItemSellValue(ev.itemId))} 金币`, 'info');
          }
          break;
        }
        case 'buff': {
          if (ev.heroId === playerId) this.ping(`获得增益 · ${ev.name}`, 'gold');
          break;
        }
        case 'recallComplete': {
          if (ev.heroId === playerId) this.ping('已回到泉水', 'info');
          break;
        }
        case 'respawn': {
          if (ev.unitId === playerId) this.ping('重返战场！', 'gold');
          break;
        }
        case 'levelUp': {
          if (ev.heroId === playerId && this.lastLevel !== null && ev.level <= this.lastLevel) {
            this.ping(`升级！Lv.${ev.level} · 获得技能点`, 'gold');
            this.lastLevel = ev.level;
          }
          break;
        }
        default:
          break;
      }
    }
    for (const b of banners) this.announce(b);
  }

  private announcementKicker(kind: string): string {
    switch (kind) {
      case 'firstBlood':
        return 'FIRST BLOOD';
      case 'victory':
        return 'VICTORY';
      case 'defeat':
        return 'DEFEAT';
      case 'boss':
      case 'objective':
        return 'EPIC MONSTER';
      case 'tower':
        return 'TOWER';
      case 'wave':
        return 'MINION WAVE';
      case 'kill':
        return 'KILL';
      case 'multiKill':
        return 'MULTI KILL';
      case 'streak':
        return 'KILLING SPREE';
      case 'info':
      default:
        return 'NOTICE';
    }
  }

  private announcementTone(kind: string, team: Team | undefined, playerTeam: Team): BannerTone {
    switch (kind) {
      case 'victory':
        return team && team !== playerTeam ? 'defeat' : 'victory';
      case 'defeat':
        return 'defeat';
      case 'firstBlood':
      case 'boss':
      case 'objective':
        return 'gold';
      case 'tower':
      case 'kill':
      case 'multiKill':
      case 'streak':
        return team ? (team === playerTeam ? 'ally' : 'enemy') : 'gold';
      case 'wave':
        return 'info';
      case 'info':
      default:
        return team ? (team === playerTeam ? 'ally' : 'enemy') : 'info';
    }
  }

  /* ------------------------------- clicks -------------------------------- */

  private readonly onMinimapClick = (ev: MouseEvent): void => {
    if (!this.active || this.isAnyOverlayOpen()) return;
    const pos = this.minimap.clientToWorld(ev.clientX, ev.clientY);
    if (pos) this.sendPing(pos, 'attack');
  };

  private readonly onMinimapContext = (ev: MouseEvent): void => {
    ev.preventDefault();
    if (!this.active || this.isAnyOverlayOpen()) return;
    const pos = this.minimap.clientToWorld(ev.clientX, ev.clientY);
    if (pos) this.sendPing(pos, 'retreat');
  };

  private sendPing(pos: { x: number; z: number }, kind: PingKind): void {
    if (!this.host.options.onPing) {
      this.host.showToast('当前未接入信号回调', 'info');
      return;
    }
    this.host.options.onUiSound?.('click');
    this.host.options.onPing(pos, kind);
  }

  private readonly onClick = (ev: MouseEvent): void => {
    const target = ev.target as Element | null;
    if (!target) return;

    const skillBtn = target.closest<HTMLElement>('[data-hud-skill]');
    if (skillBtn && this.el.contains(skillBtn)) {
      this.onSkillClick(Number(skillBtn.dataset.hudSkill));
      return;
    }

    const equip = target.closest<HTMLElement>('[data-hud-item]');
    if (equip && this.el.contains(equip)) {
      this.host.options.onUiSound?.('open');
      this.openShop(true);
      return;
    }

    const btn = target.closest<HTMLElement>('[data-hud]');
    if (!btn || !this.el.contains(btn)) return;
    switch (btn.dataset.hud) {
      case 'open-shop':
        this.host.options.onUiSound?.('open');
        if (this.shop.isOpen()) this.closeShop();
        else this.openShop(true);
        break;
      case 'recall':
        if (this.host.options.onRecall) {
          this.host.options.onUiSound?.('click');
          this.host.options.onRecall();
        } else {
          this.host.showToast('当前未接入回城回调', 'info');
        }
        break;
      case 'toggle-auto-attack': {
        const cur = this.host.getSettings().autoAttack;
        const next = !cur;
        this.host.options.onUiSound?.('click');
        this.host.patchSettings({ autoAttack: next });
        this.host.showToast(
          next ? '自动普通攻击：开（仅攻击射程内目标，不自动追击）' : '自动普通攻击：关',
          'info',
        );
        break;
      }
      case 'quick-buy': {
        const snap = this.host.getSnapshot() ?? this.snap;
        const hero = playerOf(snap);
        if (!hero) break;
        const build = recommendedBuildState(hero.heroId, hero.items, hero.gold);
        if (build.complete) {
          this.host.options.onUiSound?.('error');
          this.host.showToast('推荐出装已集齐，无需再购买', 'info');
          break;
        }
        if (build.full) {
          this.host.options.onUiSound?.('error');
          this.host.showToast('装备栏已满，请先出售一件装备', 'danger');
          break;
        }
        if (!build.nextItemId || !build.nextItem) break;
        if (!build.canBuyNext) {
          this.host.options.onUiSound?.('error');
          this.host.showToast(`金币不足，还差 ${fmtNum(build.shortfall)} 金币`, 'danger');
          break;
        }
        this.host.options.onUiSound?.('click');
        this.host.buyItem(build.nextItemId);
        break;
      }
      default:
        break;
    }
  };

  private onSkillClick(slot: number): void {
    const snap = this.host.getSnapshot() ?? this.snap;
    const hero = playerOf(snap);
    if (!hero) return;
    const def = HEROES[hero.heroId];
    const skill = def?.skills[slot];
    if (!skill) return;
    const lvl = hero.skillLevels[slot] ?? 0;
    const maxLvl = skill.maxLevel;
    const cd = hero.skillCooldowns[slot] ?? 0;
    const mana = skill.manaCost[Math.min(Math.max(lvl - 1, 0), skill.manaCost.length - 1)] ?? 0;
    if (hero.skillPoints > 0 && lvl < maxLvl) {
      this.host.options.onUiSound?.('click');
      this.host.levelUpSkill(slot);
      return;
    }
    if (lvl <= 0) {
      this.ping('需要技能点解锁该技能（升级获得技能点）', 'warn');
    } else if (cd > 0) {
      this.ping(`${SKILL_KEYS[slot]} · 冷却中 ${fmtCd(cd)} 秒`, 'info');
    } else if (hero.mp < mana) {
      this.ping(`${SKILL_KEYS[slot]} · 法力不足（需要 ${mana}）`, 'warn');
    } else if (lvl < maxLvl) {
      this.ping('暂无技能点 · 升级后可提升技能', 'info');
    }
  }

  /* ------------------------------ tooltips ------------------------------- */

  resolveTooltip(key: string): TooltipContent | null {
    const snap = this.host.getSnapshot() ?? this.snap;
    const hero = playerOf(snap);
    const def = HEROES[(hero?.heroId ?? this.heroDefId ?? this.host.getSelectedHeroId()) as HeroId];
    if (!def) return null;

    if (key.startsWith('skill:')) {
      const slot = Number(key.slice(6));
      const s = def.skills[slot];
      if (!s) return null;
      const lvl = hero?.skillLevels?.[slot] ?? 0;
      const maxLvl = s.maxLevel;
      const canUp = (hero?.skillPoints ?? 0) > 0 && lvl < maxLvl;
      const keyName = SKILL_KEYS[slot] ?? s.key;
      return {
        kicker: `主动技能 · ${keyName} 键`,
        title: s.name,
        subtitle: `${def.name} · 技能等级 ${lvl}/${maxLvl}`,
        accent: s.color,
        iconHtml: skillEmblem(s),
        body: remapSkillKeys(s.description),
        meta: [
          { label: '冷却', value: s.cooldown.map((v) => `${v}s`).join(' / ') },
          { label: '法力', value: s.manaCost && s.manaCost.length ? s.manaCost.join(' / ') : '无消耗' },
          { label: '当前等级', value: lvl > 0 ? `冷却 ${s.cooldown[Math.min(lvl - 1, s.cooldown.length - 1)]}s · 法力 ${s.manaCost[Math.min(lvl - 1, s.manaCost.length - 1)] ?? 0}` : '尚未学习' },
        ],
        tip: remapSkillKeys(s.tip),
        footer: canUp
          ? `点击技能图标升级（剩余技能点 ${hero?.skillPoints ?? 0}）`
          : lvl >= maxLvl
            ? '该技能已满级'
            : `按 ${keyName} 键施放 · 升级后可获得技能点`,
      };
    }

    if (key === 'passive') {
      const stacks = hero?.passiveStacks ?? 0;
      const required = def.skills.find((s) => typeof s.requiresStacks === 'number')?.requiresStacks ?? 0;
      const cd = hero?.passiveCooldown ?? 0;
      const meta = [{ label: '技能类型', value: '被动' }];
      if (required > 0) meta.push({ label: '层数', value: `${Math.min(stacks, required)} / ${required}` });
      if (cd > 0) meta.push({ label: '冷却', value: `${cd.toFixed(1)} 秒` });
      return {
        kicker: '被动技能',
        title: def.passive.name,
        subtitle: `${def.name} · 天生被动`,
        accent: def.accent,
        iconHtml: passiveEmblem(def),
        body: remapSkillKeys(def.passive.description),
        meta,
        tip: remapSkillKeys(def.passive.tip),
      };
    }

    if (key.startsWith('equip:') || key.startsWith('shop-equip:')) {
      const slot = Number(key.slice(key.indexOf(':') + 1));
      const id = hero?.items?.[slot];
      if (!id) {
        return {
          kicker: `装备栏 · 槽位 ${slot + 1}`,
          title: '空装备槽',
          subtitle: '未装备',
          accent: '#93a4b8',
          body: '在商店中购买装备，最多可携带 6 件。击杀小兵、英雄与推塔都能获得金币。',
          footer: '按 P 或点击商店按钮打开商店',
        };
      }
      return buildItemTooltip(id, {
        kicker: `装备栏 · 槽位 ${slot + 1}`,
        sell: true,
        footer: '按 P 打开商店可出售该装备',
      });
    }

    if (key.startsWith('buff:')) {
      const idx = Number(key.slice(5));
      const b = hero?.buffs?.[idx];
      if (!b) return null;
      const meta = BUFF_META[b.id] ?? BUFF_META[b.source] ?? DEFAULT_BUFF_META;
      return {
        kicker: '增益效果',
        title: b.name || b.id,
        subtitle: `剩余 ${Math.max(0, b.remaining).toFixed(1)} 秒`,
        accent: meta.color,
        iconHtml: `<span class="emblem emblem--buff" style="--ec:${meta.color}" aria-hidden="true"><span class="emblem__sheen"></span><span class="emblem__glyph">${gameIconSvg(meta.icon)}</span></span>`,
        body: b.description ?? '击杀野怪或史诗资源获得的临时增益。',
        meta: [{ label: '剩余时间', value: `${Math.max(0, b.remaining).toFixed(1)} 秒` }],
      };
    }

    if (key === 'player-summary') {
      if (!hero) return null;
      return {
        kicker: '英雄状态',
        title: `${def.name} · ${def.title}`,
        subtitle: `Lv.${hero.level} · ${ROLE_INFO[hero.role]?.name ?? ''} · ${hero.alive ? '存活' : '阵亡'}`,
        accent: def.color,
        iconHtml: heroAva(hero.heroId, 'md'),
        body: `${esc(def.quote)}<div class="tip-grid">
          <span><em>生命</em><b>${fmtNum(hero.hp)} / ${fmtNum(hero.maxHp)}</b></span>
          <span><em>法力</em><b>${fmtNum(hero.mp)} / ${fmtNum(hero.maxMp)}</b></span>
          <span><em>攻击</em><b>${Math.round(hero.attackDamage)}</b></span>
          <span><em>法强</em><b>${Math.round(hero.abilityPower)}</b></span>
          <span><em>护甲</em><b>${Math.round(hero.armor)}</b></span>
          <span><em>魔抗</em><b>${Math.round(hero.magicResist)}</b></span>
          <span><em>攻速</em><b>${hero.attackSpeed.toFixed(2)}</b></span>
          <span><em>移速</em><b>${hero.moveSpeed.toFixed(1)}</b></span>
          <span><em>暴击</em><b>${Math.round(hero.critChance * 100)}%</b></span>
          <span><em>冷却缩减</em><b>${Math.round(hero.cooldownReduction * 100)}%</b></span>
        </div>`,
        meta: [
          { label: '战绩', value: `${hero.kills} / ${hero.deaths} / ${hero.assists}` },
          { label: '补刀', value: String(hero.cs) },
          { label: '金币', value: fmtNum(hero.gold) },
        ],
        footer: '技能点可在底部技能栏分配',
      };
    }

    if (key === 'gold-info') {
      return {
        kicker: '经济',
        title: hero ? `金币 ${fmtNum(hero.gold)}` : '金币',
        subtitle: '购买装备的唯一货币',
        accent: '#e8c477',
        body: '补刀小兵、击杀英雄、推塔与击杀野怪均可获得金币；同时每秒获得少量被动金币。金币不足时无法购买装备。',
        footer: '按 P 或点击商店按钮打开商店',
      };
    }

    if (key === 'recall') {
      return {
        kicker: '回城',
        title: `回城 · ${this.hints.recall} 键`,
        subtitle: `引导 ${MATCH.recallDuration} 秒后传送回泉水`,
        accent: '#6fe6ff',
        body: '原地引导一段时间后传送回己方泉水；引导期间保持静止，受到敌方攻击或主动移动会被打断。也可以在商店购买装备后快速回城补给。',
        footer: `按 ${this.hints.recall} 键开始回城`,
      };
    }

    if (key === 'attack') {
      return {
        kicker: '普通攻击',
        title: '普攻',
        subtitle: `按键 ${this.hints.attack}（按住可连击）`,
        accent: '#ffd77a',
        body: '对最近或指定的敌方单位进行普通攻击；也可以右键点击目标进行攻击。普攻是补刀、推塔与持续输出的主要手段。开启自动普攻后，站立不动且未下达指令时会自动攻击射程内敌人（不自动追击，泉水内不触发）。',
        meta: hero
          ? [
              { label: '攻击力', value: String(Math.round(hero.attackDamage)) },
              { label: '攻速', value: `${hero.attackSpeed.toFixed(2)} / 秒` },
              { label: '暴击率', value: `${Math.round(hero.critChance * 100)}%` },
            ]
          : undefined,
        footer: '合理穿插普攻与技能，伤害更高',
      };
    }

    if (key === 'auto-attack') {
      const on = hero?.autoAttack ?? true;
      return {
        kicker: '操作设置',
        title: '自动普通攻击',
        subtitle: on ? '当前：开启' : '当前：关闭',
        accent: '#7fe7ff',
        body: '英雄站立不动、且没有移动/攻击/施法指令时，会自动普攻射程内最近的敌方单位（优先英雄，其次小兵、野怪、防御塔与水晶）。不会自动追击射程外的目标，泉水内不触发。关闭后仅能通过左键或右键手动普攻，手动普攻不受开关影响。',
        footer: '点击切换，或前往 设置 → 玩法 调整',
      };
    }

    if (key === 'quick-buy') {
      const build = hero ? recommendedBuildState(hero.heroId, hero.items, hero.gold) : null;
      const title = build?.nextItem ? `快捷购买 · ${build.nextItem.name}` : build?.complete ? '推荐出装已集齐' : '快捷购买推荐装';
      const state = !build
        ? '等待对局数据'
        : build.complete
          ? '已拥有全部推荐装'
          : build.full
            ? '装备栏已满，请先出售一件装备'
            : build.canBuyNext
              ? `价格 ${fmtNum(build.nextItem?.cost ?? 0)} 金币 · 可购买`
              : `价格 ${fmtNum(build.nextItem?.cost ?? 0)} 金币 · 还差 ${fmtNum(build.shortfall)}`;
      return {
        kicker: '推荐出装',
        title,
        subtitle: state,
        accent: '#e8c477',
        iconHtml: build?.nextItemId ? itemEmblem(build.nextItemId, 'emblem--lg') : undefined,
        body: '按英雄的推荐顺序（共 6 件）一键购买下一件；也可在商店右侧查看完整顺序，或开启「自动购买推荐装」在金币足够时自动买入。',
        meta: build ? [{ label: '推荐进度', value: `${build.ownedCount} / ${build.total}` }] : undefined,
        footer: '按 P 打开商店查看完整推荐出装',
      };
    }

    if (key === 'auto-buy') {
      const on = hero?.autoBuy ?? this.host.getSettings().autoBuy;
      return {
        kicker: '推荐出装',
        title: '自动购买推荐装',
        subtitle: on ? '当前：开启' : '当前：关闭',
        accent: '#e8c477',
        body: '开启后，只要金币足够且装备栏有空位，就会按推荐顺序自动买入下一件推荐装（每 tick 最多一件，死亡或回城时同样生效）。默认关闭，可在 设置 → 玩法 中调整。',
        footer: '关闭后可用「购买下一件」或 HUD 快捷购买手动购买',
      };
    }

    return null;
  }

  /* ------------------------------- destroy ------------------------------- */

  destroy(): void {
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.el.removeEventListener('click', this.onClick);
    this.elMinimapCanvas.removeEventListener('click', this.onMinimapClick);
    this.elMinimapCanvas.removeEventListener('contextmenu', this.onMinimapContext);
    this.resetTransient();
    this.minimap.destroy();
    this.shop.destroy();
    this.pause.destroy();
    this.el.remove();
  }
}
