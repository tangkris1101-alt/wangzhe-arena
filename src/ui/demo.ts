/**
 * Standalone preview page for the game UI (`demo.html`).
 * Simulates the host application: a synthetic backdrop, a tiny fake match
 * (gold, cooldowns, respawn, recall, shop, MVP score sheet) and URL params
 * for jumping straight to any screen / overlay for screenshots.
 *
 *   /src/ui/demo.html?screen=menu
 *   /src/ui/demo.html?screen=menu&panel=codex
 *   /src/ui/demo.html?screen=heroSelect&hero=daji
 *   /src/ui/demo.html?screen=game&scenario=combat
 *   /src/ui/demo.html?screen=game&panel=shop|tab|pause|settings
 *   /src/ui/demo.html?screen=postgame&result=win|lose
 */
import '../styles/main.css';
import '../styles/demo.css';
import { createUI } from './index';
import type { DamageNumberKind, GameUI, ScreenName } from './types';
import { HEROES } from '../game/data/heroes';
import { ITEMS, getItemSellValue } from '../game/data/items';
import { MATCH } from '../game/data/constants';
import { LANES, TOWER_DEFS } from '../game/data/map';
import type {
  Buff,
  HeroId,
  HeroSnapshot,
  ItemId,
  Lane,
  MatchConfig,
  MatchSnapshot,
  MinimapUnit,
  MonsterSnapshot,
  MonsterType,
  Role,
  SimEvent,
  Team,
  TowerSnapshot,
} from '../game/sim/types';

/* ----------------------------- synthetic stage ---------------------------- */

const FAR_PEAKS = `<svg viewBox="0 0 1440 520" preserveAspectRatio="none" aria-hidden="true">
  <defs>
    <linearGradient id="demoFar" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1a3c5a"/><stop offset=".55" stop-color="#0e2339"/><stop offset="1" stop-color="#081524"/>
    </linearGradient>
  </defs>
  <path d="M0 520V392l92-48 70 30 96-74 78 42 104-92 86 58 96-104 92 78 88-84 104 92 96-74 92 70 96-58 84 56 96-44 90 44 90-34v300Z" fill="url(#demoFar)"/>
  <path d="M0 392l92-48 70 30 96-74 78 42 104-92 86 58 96-104 92 78 88-84 104 92 96-74 92 70 96-58 84 56 96-44 90 44 90-34" fill="none" stroke="rgba(255,214,150,.32)" stroke-width="1.4"/>
</svg>`;

const NEAR_PEAKS = `<svg viewBox="0 0 1440 520" preserveAspectRatio="none" aria-hidden="true">
  <defs>
    <linearGradient id="demoNear" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0d2233"/><stop offset=".5" stop-color="#081420"/><stop offset="1" stop-color="#040a12"/>
    </linearGradient>
  </defs>
  <path d="M0 520V448l120-52 104 44 116-86 112 66 120-96 128 88 112-60 120 76 116-98 132 82 104-58 96 52v114Z" fill="url(#demoNear)"/>
  <path d="M0 448l120-52 104 44 116-86 112 66 120-96 128 88 112-60 120 76 116-98 132 82 104-58 96 52" fill="none" stroke="rgba(255,200,130,.22)" stroke-width="1.2"/>
</svg>`;

const TEMPLE = `<svg viewBox="0 0 240 350" aria-hidden="true">
  <g fill="#07101c" stroke="#e8c477" stroke-opacity=".55" stroke-width="1.4" stroke-linejoin="round">
    <path d="M120 6 125 52h-10Z"/>
    <path d="M74 96Q120 64 166 96L152 105Q120 88 88 105Z"/>
    <rect x="98" y="104" width="44" height="28"/>
    <path d="M58 154Q120 114 182 154L164 165Q120 142 76 165Z"/>
    <rect x="86" y="164" width="68" height="40"/>
    <path d="M40 222Q120 174 200 222L178 235Q120 206 62 235Z"/>
    <rect x="72" y="234" width="96" height="54"/>
    <path d="M20 300Q120 246 220 300L192 314Q120 282 48 314Z"/>
    <rect x="58" y="313" width="124" height="37"/>
  </g>
  <g fill="#ffcf7a" filter="drop-shadow(0 0 6px rgba(255,190,110,.85))">
    <rect x="110" y="114" width="8" height="12" opacity=".85"/>
    <rect x="106" y="176" width="7" height="14"/><rect x="127" y="176" width="7" height="14"/>
    <rect x="96" y="250" width="8" height="18"/><rect x="116" y="250" width="8" height="18"/><rect x="136" y="250" width="8" height="18"/>
    <rect x="84" y="325" width="9" height="14"/><rect x="108" y="325" width="9" height="14"/><rect x="132" y="325" width="9" height="14"/>
  </g>
</svg>`;

function stageHtml(): string {
  return `<div class="demo-stage" id="demo-stage" data-scene="menu" aria-hidden="true">
    <div class="demo-battlefield"></div>
    <div class="demo-scenery">
      <div class="demo-sky"></div>
      <div class="demo-rays"></div>
      <div class="demo-sun"></div>
      <svg class="demo-birds" viewBox="0 0 220 90" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
        <path d="M20 30q8-8 16 0M36 30q8-8 16 0M80 54q7-7 14 0M94 54q7-7 14 0M150 20q6-6 12 0M162 20q6-6 12 0M180 66q5-5 10 0M190 66q5-5 10 0"/>
      </svg>
      <div class="demo-peaks demo-peaks--far">${FAR_PEAKS}</div>
      <div class="demo-peaks demo-peaks--near">${NEAR_PEAKS}</div>
      <div class="demo-temple">${TEMPLE}</div>
      <div class="demo-mist"></div>
    </div>
  </div>`;
}

/* ------------------------------- mock match ------------------------------- */

const BLUE_SLOTS: { heroId: HeroId; role: Role }[] = [
  { heroId: 'arthur', role: 'top' },
  { heroId: 'hanxin', role: 'jungle' },
  { heroId: 'daji', role: 'mid' },
  { heroId: 'houyi', role: 'adc' },
  { heroId: 'caiwenji', role: 'support' },
];
const RED_SLOTS: { heroId: HeroId; role: Role }[] = [
  { heroId: 'wukong', role: 'top' },
  { heroId: 'libai', role: 'jungle' },
  { heroId: 'diaochan', role: 'mid' },
  { heroId: 'luban', role: 'adc' },
  { heroId: 'lianpo', role: 'support' },
];
const BLUE_POS = [
  { x: -40, z: -18 },
  { x: -26, z: 12 },
  { x: -8, z: 6 },
  { x: 14, z: 26 },
  { x: 20, z: 30 },
];
const RED_POS = [
  { x: -24, z: -34 },
  { x: 14, z: -18 },
  { x: 4, z: -4 },
  { x: 27, z: 29 },
  { x: 25, z: 33 },
];
const BLUE_IDS = [101, 102, 103, 104, 105];
const RED_IDS = [201, 202, 203, 204, 205];
const PLAYER_ID = 104;

function buff(id: string, name: string, remaining: number, source: Buff['source'], description: string): Buff {
  return { id, name, remaining, duration: 70, source, description };
}

interface HeroOpts {
  id: number;
  team: Team;
  heroId: HeroId;
  role: Role;
  level: number;
  pos: { x: number; z: number };
  items: (ItemId | null)[];
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  gold: number;
  isPlayer?: boolean;
  hpPct?: number;
  mpPct?: number;
  skillLevels?: [number, number, number, number];
  skillCooldowns?: [number, number, number, number];
  skillPoints?: number;
  damageDealt?: number;
  damageTaken?: number;
  healingDone?: number;
  buffs?: Buff[];
  passiveStacks?: number;
  passiveCooldown?: number;
  alive?: boolean;
  respawnTimer?: number;
  recall?: { active: boolean; elapsed: number; duration: number };
  attackCooldown?: number;
}

function makeHero(o: HeroOpts): HeroSnapshot {
  const def = HEROES[o.heroId];
  const lv = o.level;
  const hpGrow = def.stats.growth;
  const base = def.stats.base;
  const maxHp = Math.round(base.maxHp + hpGrow.maxHp * (lv - 1));
  const maxMp = Math.round(base.maxMp + hpGrow.maxMp * (lv - 1));
  const alive = o.alive !== false;
  return {
    id: o.id,
    heroId: o.heroId,
    name: def.name,
    team: o.team,
    role: o.role,
    isPlayer: !!o.isPlayer,
    level: lv,
    hp: Math.round(maxHp * (o.hpPct ?? 0.8)),
    maxHp,
    mp: Math.round(maxMp * (o.mpPct ?? 0.7)),
    maxMp,
    shield: 0,
    xp: Math.round(MATCH.xpForLevel(lv) * 0.55),
    xpToNext: MATCH.xpForLevel(lv),
    gold: o.gold,
    items: [...o.items],
    skillLevels: o.skillLevels ?? [4, 3, 2, 2],
    skillCooldowns: o.skillCooldowns ?? [0, 0, 0, 0],
    skillPoints: o.skillPoints ?? 0,
    kills: o.kills,
    deaths: o.deaths,
    assists: o.assists,
    cs: o.cs,
    damageDealt: o.damageDealt ?? 18000,
    damageTaken: o.damageTaken ?? 14000,
    healingDone: o.healingDone ?? 0,
    respawnTimer: o.respawnTimer ?? 0,
    alive,
    pos: { ...o.pos },
    facing: 0,
    recall: o.recall ?? { active: false, elapsed: 0, duration: MATCH.recallDuration },
    passiveStacks: o.passiveStacks ?? 0,
    passiveCooldown: o.passiveCooldown ?? 0,
    buffs: o.buffs ?? [],
    statuses: [],
    attackCooldown: o.attackCooldown ?? 0,
    attackSpeed: base.attackSpeed + (hpGrow.attackSpeed ?? 0) * (lv - 1),
    attackDamage: Math.round(base.attackDamage + hpGrow.attackDamage * (lv - 1)),
    abilityPower: Math.round(o.heroId === 'daji' || o.heroId === 'diaochan' ? 260 + lv * 20 : 0),
    armor: Math.round(base.armor + hpGrow.armor * (lv - 1)),
    magicResist: Math.round(base.magicResist + hpGrow.magicResist * (lv - 1)),
    moveSpeed: base.moveSpeed,
    attackRange: base.attackRange,
    critChance: base.critChance + (o.items.includes('infinityEdge') ? 0.2 : 0),
    cooldownReduction: 0.2,
    autoLevel: true,
    autoAttack: true,
    autoBuy: false,
    channel: null,
    dash: null,
  };
}

function lanePoint(lane: Lane, t: number): { x: number; z: number } {
  const path = LANES[lane].path;
  const f = Math.max(0, Math.min(0.999, t)) * (path.length - 1);
  const i = Math.floor(f);
  const k = f - i;
  const a = path[i];
  const b = path[i + 1];
  return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
}

interface CampDef {
  id: string;
  type: MonsterType;
  pos: { x: number; z: number };
  hp: number;
  isBoss: boolean;
}

const CAMPS: CampDef[] = [
  { id: 'blue-blueBuff', type: 'blueBuff', pos: { x: -44, z: 0 }, hp: 1800, isBoss: false },
  { id: 'blue-redBuff', type: 'redBuff', pos: { x: 0, z: 44 }, hp: 2100, isBoss: false },
  { id: 'blue-boar', type: 'boar', pos: { x: -34, z: -22 }, hp: 1500, isBoss: false },
  { id: 'blue-beetle', type: 'beetle', pos: { x: 22, z: 34 }, hp: 1400, isBoss: false },
  { id: 'red-redBuff', type: 'redBuff', pos: { x: 0, z: -44 }, hp: 2000, isBoss: false },
  { id: 'red-blueBuff', type: 'blueBuff', pos: { x: 44, z: 0 }, hp: 1700, isBoss: false },
  { id: 'red-boar', type: 'boar', pos: { x: 34, z: 22 }, hp: 1500, isBoss: false },
  { id: 'red-beetle', type: 'beetle', pos: { x: -22, z: -34 }, hp: 1400, isBoss: false },
  { id: 'overlord', type: 'overlord', pos: { x: -38, z: -38 }, hp: 0, isBoss: true },
  { id: 'tyrant', type: 'tyrant', pos: { x: 38, z: 38 }, hp: 6200, isBoss: true },
];

type Scenario = 'combat' | 'levelup' | 'dead' | 'lowhp' | 'recall';

class DemoMatch {
  time = 872;
  phase: 'countdown' | 'playing' | 'ended' = 'playing';
  winner: Team | null = null;
  endReason: 'crystal' | 'surrender' | null = null;
  blueKills = 23;
  redKills = 15;
  blueGold = 41850;
  redGold = 38620;
  wave = 29;
  nextWaveTime = 872 + 13;
  firstBlood = true;
  playerId = PLAYER_ID;
  readonly scenario: Scenario;

  heroes: HeroSnapshot[] = [];
  towers: TowerSnapshot[] = [];
  monsters: MonsterSnapshot[] = [];
  minions: { id: number; team: Team; lane: Lane; x: number; z: number }[] = [];
  bosses = {
    tyrant: { alive: true, respawnTimer: 0, nextSpawnTime: 60 },
    overlord: { alive: false, respawnTimer: 41, nextSpawnTime: 872 + 41 },
  };
  teamBuffs: MatchSnapshot['teamBuffs'] = { blue: { tyrant: 31, overlord: 0 }, red: { tyrant: 0, overlord: 0 } };

  constructor(scenario: Scenario = 'combat', playerHeroId: HeroId = 'houyi', playerRole: Role = 'adc') {
    this.scenario = scenario;
    this.build(playerHeroId, playerRole);
  }

  private build(playerHeroId: HeroId, playerRole: Role): void {
    const blueDefs: { id: number; heroId: HeroId; role: Role; player?: boolean }[] = BLUE_SLOTS.map((s, i) => ({
      id: BLUE_IDS[i],
      heroId: s.heroId,
      role: s.role,
      player: i === 3,
    }));
    blueDefs[3].heroId = playerHeroId;
    blueDefs[3].role = playerRole;
    const redDefs = RED_SLOTS.map((s, i) => ({ id: RED_IDS[i], heroId: s.heroId, role: s.role }));

    const blueItems: (ItemId | null)[][] = [
      ['boots', 'omen', 'witchCloak', 'warmog', 'glacial', null],
      ['boots', 'bloodweeper', 'starbreaker', 'infinityEdge', 'bladeOfExile', 'guardianAngel'],
      ['boots', 'echoStaff', 'rabadon', 'voidStaff', 'holyGrail', null],
      [null, null, null, null, null, null],
      ['boots', 'holyGrail', 'guardianGlory', 'warmog', 'omen', null],
    ];
    const blueBase = [3, 8, 5, 6, 1];
    const blueDeaths = [3, 3, 2, 3, 4];
    const blueAssists = [9, 4, 8, 5, 12];
    const blueCS = [86, 132, 109, 118, 24];
    const blueGoldHeld = [920, 1240, 760, 2380, 540];
    const blueHp = [0.72, 0.8, 0.64, 0.68, 0.78];
    const blueLv = [11, 12, 12, 12, 10];
    const blueDmg = [16200, 41200, 39800, 48600, 12800];
    const blueTaken = [51200, 38400, 22800, 19200, 24600];
    const blueHeal = [0, 0, 0, 0, 28400];

    const redItems: (ItemId | null)[][] = [
      ['boots', 'bloodweeper', 'infinityEdge', 'starbreaker', 'bladeOfExile', null],
      ['boots', 'bloodweeper', 'starbreaker', 'infinityEdge', 'bladeOfExile', 'guardianAngel'],
      ['boots', 'echoStaff', 'rabadon', 'voidStaff', 'holyGrail', null],
      ['boots', 'lightningDagger', 'infinityEdge', 'bloodweeper', 'sunChaser', null],
      ['boots', 'omen', 'witchCloak', 'warmog', 'glacial', 'guardianGlory'],
    ];
    const redBase = [4, 5, 2, 4, 0];
    const redDeaths = [5, 5, 4, 5, 4];
    const redAssists = [2, 3, 6, 4, 8];
    const redCS = [104, 126, 97, 111, 31];
    const redGoldHeld = [880, 1020, 640, 900, 500];
    const redHp = [0.66, 0.5, 0.7, 0.42, 0.74];
    const redLv = [12, 12, 11, 11, 10];
    const redDmg = [28400, 39600, 33200, 36800, 11200];
    const redTaken = [44200, 26800, 21400, 17600, 49400];
    const redHeal = [0, 0, 0, 0, 0];

    const playerDef = HEROES[playerHeroId];
    const playerRecommended = playerDef.recommendedItems;
    const playerItems: (ItemId | null)[] = [playerRecommended[0] ?? 'boots', playerRecommended[1] ?? null, playerRecommended[2] ?? null, playerRecommended[3] ?? null, playerRecommended[4] ?? null, null];

    let playerLevel = 12;
    let playerHp = 0.68;
    let playerMp = 0.62;
    let playerSkills: [number, number, number, number] = [4, 3, 2, 2];
    let playerCds: [number, number, number, number] = [0, 3.4, 0, 21.6];
    let playerPoints = 0;
    let playerAlive = true;
    let respawn = 0;
    let recall = { active: false, elapsed: 0, duration: MATCH.recallDuration };
    let playerBuffs: Buff[] = [
      buff('redBuff', '猩红之力', 42, 'redBuff', '普攻附带灼烧与减速，持续 70 秒。'),
      buff('tyrant', '暴君之力', 31, 'tyrant', '全队获得攻击与伤害增益，持续 70 秒。'),
    ];
    let playerStacks = 3;
    let playerGold = 2380;

    if (this.scenario === 'levelup') {
      playerLevel = 12;
      playerSkills = [2, 1, 1, 0];
      playerPoints = 2;
      playerCds = [0, 0, 0, 0];
      playerHp = 0.86;
      playerGold = 1640;
      playerItems[5] = null;
      playerItems[4] = null;
    } else if (this.scenario === 'dead') {
      playerAlive = false;
      respawn = 8.4;
      playerHp = 0;
      playerMp = 0.2;
      playerCds = [1.2, 4.8, 0, 12.3];
      playerBuffs = [];
    } else if (this.scenario === 'lowhp') {
      playerHp = 0.13;
      playerMp = 0.34;
      playerSkills = [4, 3, 2, 1];
      playerCds = [0, 0, 0, 58];
      playerBuffs = [buff('redBuff', '猩红之力', 18, 'redBuff', '普攻附带灼烧与减速，持续 70 秒。')];
      playerGold = 3120;
    } else if (this.scenario === 'recall') {
      playerHp = 0.52;
      playerMp = 0.3;
      recall = { active: true, elapsed: 2.1, duration: MATCH.recallDuration };
      playerBuffs = [];
      playerCds = [0, 5.2, 0, 32.4];
    }

    this.heroes = [
      ...blueDefs.map((d, i) => {
        if (d.player) {
          return makeHero({
            id: d.id,
            team: 'blue',
            heroId: d.heroId,
            role: d.role,
            level: playerLevel,
            pos: BLUE_POS[i],
            items: playerItems,
            kills: 6,
            deaths: 3,
            assists: 5,
            cs: 118,
            gold: playerGold,
            isPlayer: true,
            hpPct: playerHp,
            mpPct: playerMp,
            skillLevels: playerSkills,
            skillCooldowns: playerCds,
            skillPoints: playerPoints,
            damageDealt: 48600,
            damageTaken: 19200,
            healingDone: 0,
            buffs: playerBuffs,
            passiveStacks: playerStacks,
            alive: playerAlive,
            respawnTimer: respawn,
            recall,
            attackCooldown: 0.2,
          });
        }
        return makeHero({
          id: d.id,
          team: 'blue',
          heroId: d.heroId,
          role: d.role,
          level: blueLv[i],
          pos: BLUE_POS[i],
          items: blueItems[i],
          kills: blueBase[i],
          deaths: blueDeaths[i],
          assists: blueAssists[i],
          cs: blueCS[i],
          gold: blueGoldHeld[i],
          hpPct: blueHp[i],
          mpPct: 0.64,
          damageDealt: blueDmg[i],
          damageTaken: blueTaken[i],
          healingDone: blueHeal[i],
          skillLevels: [4, 3, 2, 2],
          skillCooldowns: [0, 0, 0, i === 4 ? 12 : 0],
          passiveCooldown: 0,
          buffs: i === 1 ? [buff('blueBuff', '蔚蓝之力', 51, 'blueBuff', '技能冷却缩减并持续回复法力，持续 70 秒。')] : [],
        });
      }),
      ...redDefs.map((d, i) =>
        makeHero({
          id: d.id,
          team: 'red',
          heroId: d.heroId,
          role: d.role,
          level: redLv[i],
          pos: RED_POS[i],
          items: redItems[i],
          kills: redBase[i],
          deaths: redDeaths[i],
          assists: redAssists[i],
          cs: redCS[i],
          gold: redGoldHeld[i],
          hpPct: redHp[i],
          mpPct: 0.6,
          damageDealt: redDmg[i],
          damageTaken: redTaken[i],
          healingDone: redHeal[i],
          skillLevels: [4, 3, 2, 1],
          skillCooldowns: [0, 2.2, 0, 18],
          buffs: i === 3 ? [buff('blueBuff', '蔚蓝之力', 26, 'blueBuff', '技能冷却缩减并持续回复法力，持续 70 秒。')] : [],
        }),
      ),
    ];

    // towers: a few have already fallen
    const deadTowerIds = new Set(['blue-top-1', 'red-mid-1', 'red-bottom-1']);
    this.towers = TOWER_DEFS.map((t) => {
      const alive = !deadTowerIds.has(t.id);
      return {
        id: 500 + TOWER_DEFS.indexOf(t),
        team: t.team,
        lane: t.lane,
        tier: t.tier,
        hp: alive ? Math.round(MATCH.tower[t.tier].hp * (0.55 + (TOWER_DEFS.indexOf(t) % 3) * 0.16)) : 0,
        maxHp: MATCH.tower[t.tier].hp,
        alive,
        protected: false,
        pos: { ...t.pos },
      };
    });

    this.monsters = CAMPS.map((c, i) => {
      const alive = c.id !== 'overlord';
      return {
        id: 600 + i,
        monsterType: c.type,
        campId: c.id,
        hp: alive ? c.hp : 0,
        maxHp: c.isBoss ? (c.type === 'tyrant' ? 9000 : 10000) : 2600,
        alive,
        active: true,
        isBoss: c.isBoss,
        pos: { ...c.pos },
        respawnTimer: alive ? 0 : 41,
      };
    });

    // minions: 3 lanes, 3 blue + 3 red each, clashing mid-lane
    this.minions = [];
    let mid = 700;
    (['top', 'mid', 'bottom'] as Lane[]).forEach((lane) => {
      for (let k = 0; k < 3; k++) {
        const pb = lanePoint(lane, 0.45 + k * 0.012);
        const pr = lanePoint(lane, 0.535 - k * 0.012);
        this.minions.push({ id: mid++, team: 'blue', lane, x: pb.x + (k - 1) * 1.4, z: pb.z + (k - 1) * 1.2 });
        this.minions.push({ id: mid++, team: 'red', lane, x: pr.x + (k - 1) * 1.4, z: pr.z + (k - 1) * 1.2 });
      }
    });
  }

  get player(): HeroSnapshot {
    return this.heroes.find((h) => h.id === this.playerId) as HeroSnapshot;
  }

  snapshot(): MatchSnapshot {
    const minimap: MinimapUnit[] = [];
    for (const h of this.heroes) {
      if (!h.alive) continue;
      minimap.push({ id: h.id, kind: 'hero', team: h.team, x: h.pos.x, z: h.pos.z, alive: true, heroId: h.heroId, isPlayer: h.isPlayer });
    }
    for (const m of this.minions) minimap.push({ id: m.id, kind: 'minion', team: m.team, x: m.x, z: m.z, alive: true, lane: m.lane });
    for (const t of this.towers) {
      if (t.alive) minimap.push({ id: t.id, kind: 'tower', team: t.team, x: t.pos.x, z: t.pos.z, alive: true, lane: t.lane, tier: t.tier });
    }
    minimap.push({ id: 901, kind: 'crystal', team: 'blue', x: -64, z: 64, alive: true });
    minimap.push({ id: 902, kind: 'crystal', team: 'red', x: 64, z: -64, alive: true });
    for (const m of this.monsters) {
      if (!m.alive) continue;
      minimap.push({ id: m.id, kind: 'monster', team: 'neutral', x: m.pos.x, z: m.pos.z, alive: true, monsterType: m.monsterType, isBoss: m.isBoss });
    }
    return {
      time: this.time,
      phase: this.phase,
      winner: this.winner,
      endReason: this.endReason,
      blueKills: this.blueKills,
      redKills: this.redKills,
      blueGold: Math.round(this.blueGold),
      redGold: Math.round(this.redGold),
      wave: this.wave,
      nextWaveTime: this.nextWaveTime,
      firstBlood: this.firstBlood,
      playerEntityId: this.playerId,
      heroes: this.heroes,
      towers: this.towers,
      monsters: this.monsters,
      minimap,
      bosses: {
        tyrant: { ...this.bosses.tyrant },
        overlord: { ...this.bosses.overlord },
      },
      teamBuffs: {
        blue: { ...this.teamBuffs.blue },
        red: { ...this.teamBuffs.red },
      },
    };
  }

  tick(dt: number): void {
    if (this.phase === 'ended') return;
    this.time += dt;
    this.blueGold += 2.5 * 5 * dt;
    this.redGold += 2.5 * 5 * dt;
    this.teamBuffs.blue.tyrant = Math.max(0, this.teamBuffs.blue.tyrant - dt);
    this.teamBuffs.red.tyrant = Math.max(0, this.teamBuffs.red.tyrant - dt);
    if (!this.bosses.overlord.alive) {
      this.bosses.overlord.respawnTimer = Math.max(0, this.bosses.overlord.respawnTimer - dt);
      this.bosses.overlord.nextSpawnTime = this.time + this.bosses.overlord.respawnTimer;
    }
    if (this.time >= this.nextWaveTime) {
      this.wave += 1;
      this.nextWaveTime += 30;
    }
    for (const h of this.heroes) {
      if (h.alive) {
        h.gold += 2.5 * dt;
        h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.005 * dt);
        h.mp = Math.min(h.maxMp, h.mp + h.maxMp * 0.012 * dt);
        h.skillCooldowns = h.skillCooldowns.map((c) => Math.max(0, c - dt)) as [number, number, number, number];
        h.attackCooldown = Math.max(0, h.attackCooldown - dt);
        if (h.passiveCooldown > 0) h.passiveCooldown = Math.max(0, h.passiveCooldown - dt);
        for (const b of h.buffs) b.remaining = Math.max(0, b.remaining - dt);
        h.buffs = h.buffs.filter((b) => b.remaining > 0);
        if (h.recall.active) {
          h.recall.elapsed += dt;
          if (h.recall.elapsed >= h.recall.duration) {
            h.recall.active = false;
            h.recall.elapsed = 0;
            h.hp = h.maxHp;
            h.mp = h.maxMp;
            h.pos = { x: -64, z: 60 };
          }
        }
      } else {
        h.respawnTimer = Math.max(0, h.respawnTimer - dt);
        if (h.respawnTimer <= 0) {
          h.alive = true;
          h.hp = Math.round(h.maxHp * 0.85);
          h.mp = Math.round(h.maxMp * 0.8);
        }
      }
    }
  }

  end(winner: Team, reason: 'crystal' | 'surrender'): void {
    this.winner = winner;
    this.endReason = reason;
    this.phase = 'ended';
  }

  buyPlayer(itemId: ItemId): boolean {
    const p = this.player;
    const item = ITEMS[itemId];
    if (!item || p.gold < item.cost || p.items.includes(itemId)) return false;
    const slot = p.items.indexOf(null);
    if (slot < 0) return false;
    p.gold -= item.cost;
    p.items[slot] = itemId;
    return true;
  }

  sellPlayer(slot: number): ItemId | null {
    const p = this.player;
    const id = p.items[slot];
    if (!id) return null;
    p.items[slot] = null;
    p.gold += getItemSellValue(id);
    return id;
  }

  levelUpPlayerSkill(slot: number): boolean {
    const p = this.player;
    const def = HEROES[p.heroId];
    const skill = def.skills[slot];
    if (!skill || p.skillPoints <= 0 || p.skillLevels[slot] >= skill.maxLevel) return false;
    const next = [...p.skillLevels] as [number, number, number, number];
    next[slot] += 1;
    p.skillLevels = next;
    p.skillPoints -= 1;
    return true;
  }

  toggleRecall(): void {
    const p = this.player;
    if (!p.alive) return;
    if (p.recall.active) {
      p.recall.active = false;
      p.recall.elapsed = 0;
    } else {
      p.recall.active = true;
      p.recall.elapsed = 0;
    }
  }

  killVictim(): void {
    const victim = this.heroes.find((h) => h.id === 204);
    this.player.kills += 1;
    this.blueKills += 1;
    if (victim) {
      victim.alive = false;
      victim.hp = 0;
      victim.respawnTimer = 8.8;
      victim.deaths += 1;
    }
  }
}

/* ----------------------------- postgame fixture --------------------------- */

function buildPostgame(winner: Team): MatchSnapshot {
  const win = winner === 'blue';
  const blueKills = win ? 28 : 17;
  const redKills = win ? 13 : 28;
  const blueStats = win
    ? [
        [4, 4, 15],
        [8, 2, 6],
        [5, 3, 8],
        [10, 1, 7],
        [1, 3, 18],
      ]
    : [
        [3, 6, 8],
        [5, 6, 3],
        [3, 5, 6],
        [6, 5, 4],
        [0, 6, 10],
      ];
  const redStats = win
    ? [
        [4, 6, 2],
        [5, 6, 3],
        [2, 5, 5],
        [2, 7, 4],
        [0, 4, 7],
      ]
    : [
        [6, 3, 8],
        [9, 2, 6],
        [5, 3, 7],
        [7, 4, 5],
        [1, 5, 14],
      ];
  const blueDmg = win ? [21400, 42600, 39800, 68420, 11200] : [18200, 31200, 28800, 46200, 9600];
  const redDmg = win ? [32400, 35600, 31200, 29800, 10400] : [38200, 49200, 44800, 52400, 13600];
  const blueTaken = [62800, 44200, 26400, 21600, 31800];
  const redTaken = win ? [58400, 41200, 26400, 22600, 63200] : [48600, 32400, 22800, 20400, 54200];
  const blueHeal = [0, 0, 0, 0, 38600];
  const redHeal = [0, 0, 0, 0, 6200];
  const blueCs = [88, 142, 118, 168, 26];
  const redCs = [112, 138, 104, 132, 30];
  const blueGolds = [11240, 14680, 12920, 16840, 8620];
  const redGolds = [12480, 13920, 11460, 13240, 8420];

  const maker = (
    team: Team,
    idx: number,
    id: number,
    heroId: HeroId,
    role: Role,
    kda: number[],
    dmg: number,
    taken: number,
    heal: number,
    cs: number,
    gold: number,
    isPlayer: boolean,
  ): HeroSnapshot => {
    const def = HEROES[heroId];
    const level = 15;
    return makeHero({
      id,
      team,
      heroId,
      role,
      level,
      pos: { x: 0, z: 0 },
      items: def.recommendedItems.slice(0, 6),
      kills: kda[0],
      deaths: kda[1],
      assists: kda[2],
      cs,
      gold,
      isPlayer,
      hpPct: 0.7,
      mpPct: 0.6,
      skillLevels: [5, 5, 5, 3],
      damageDealt: dmg,
      damageTaken: taken,
      healingDone: heal,
      buffs: [],
    });
  };

  const heroes: HeroSnapshot[] = [
    ...BLUE_SLOTS.map((s, i) => maker('blue', i, BLUE_IDS[i], s.heroId, s.role, blueStats[i], blueDmg[i], blueTaken[i], blueHeal[i], blueCs[i], blueGolds[i], i === 3)),
    ...RED_SLOTS.map((s, i) => maker('red', i, RED_IDS[i], s.heroId, s.role, redStats[i], redDmg[i], redTaken[i], redHeal[i], redCs[i], redGolds[i], false)),
  ];

  return {
    time: 1002,
    phase: 'ended',
    winner,
    endReason: 'crystal',
    blueKills,
    redKills,
    blueGold: win ? 64380 : 51240,
    redGold: win ? 52860 : 66120,
    wave: 33,
    nextWaveTime: 1030,
    firstBlood: true,
    playerEntityId: PLAYER_ID,
    heroes,
    towers: [],
    monsters: [],
    minimap: [],
    bosses: {
      tyrant: { alive: false, respawnTimer: 0, nextSpawnTime: 60 },
      overlord: { alive: false, respawnTimer: 0, nextSpawnTime: 60 },
    },
    teamBuffs: { blue: { tyrant: 0, overlord: 0 }, red: { tyrant: 0, overlord: 0 } },
  };
}

/* --------------------------------- boot ----------------------------------- */

const params = new URLSearchParams(location.search);
const app = document.getElementById('app') as HTMLElement;
app.innerHTML = stageHtml();
const stage = document.getElementById('demo-stage') as HTMLElement;

let ui!: GameUI;
let match: DemoMatch = new DemoMatch('combat');
let lastConfig: MatchConfig | null = null;
let demoPaused = false;

function setScene(screen: ScreenName): void {
  stage.dataset.scene = screen === 'heroSelect' ? 'select' : screen === 'game' ? 'battle' : screen === 'postgame' ? 'post' : 'menu';
}

ui = createUI({
  container: app,
  initialHeroId: (params.get('hero') as HeroId) || 'houyi',
  onStartMatch: (config) => {
    lastConfig = config;
    match = new DemoMatch('combat', config.playerHeroId, config.playerRole);
    ui.updateHud(match.snapshot());
    ui.showScreen('game');
  },
  onRestart: () => {
    match = new DemoMatch('combat', lastConfig?.playerHeroId ?? 'houyi', lastConfig?.playerRole ?? 'adc');
    ui.updateHud(match.snapshot());
    ui.showScreen('game');
  },
  onReturnMenu: () => {
    ui.showScreen('menu');
  },
  onSettingsChange: () => {
    /* host would apply volumes / quality here */
  },
  onSurrender: () => {
    match.end('red', 'surrender');
    ui.showPostgame(match.snapshot(), 'blue');
  },
  onPauseChange: (paused) => {
    demoPaused = paused;
  },
  onBuyItem: (itemId) => {
    if (match.buyPlayer(itemId)) {
      ui.updateHud(match.snapshot());
      ui.handleEvents([{ type: 'itemBought', time: match.time, heroId: match.playerId, itemId } as SimEvent]);
    }
  },
  onSellItem: (slot) => {
    const sold = match.sellPlayer(slot);
    if (sold) {
      ui.updateHud(match.snapshot());
      ui.handleEvents([{ type: 'itemSold', time: match.time, heroId: match.playerId, itemId: sold } as SimEvent]);
    }
  },
  onLevelUpSkill: (slot) => {
    if (match.levelUpPlayerSkill(slot)) ui.updateHud(match.snapshot());
  },
  onRecall: () => {
    match.toggleRecall();
    ui.updateHud(match.snapshot());
  },
  onHeroPreviewChange: () => {
    /* host would mount / switch the 3D hero showcase inside #hero-preview-host */
  },
  onScreenChange: (screen) => {
    setScene(screen);
  },
});

/* ticker: only advances while the game screen is active and no overlay is open */
if (params.get('freeze') !== '1') {
  window.setInterval(() => {
    if (ui.getScreen() !== 'game' || ui.isPaused() || demoPaused) return;
    match.tick(0.12);
    ui.updateHud(match.snapshot());
  }, 120);
}

function navigate(
  screen: ScreenName,
  opts: { scenario?: Scenario; result?: 'win' | 'lose'; panel?: string; hero?: string } = {},
): void {
  const scenario = opts.scenario ?? 'combat';
  if (screen === 'game') {
    match = new DemoMatch(scenario, lastConfig?.playerHeroId ?? ((params.get('hero') as HeroId) || 'houyi'), lastConfig?.playerRole ?? 'adc');
    ui.updateHud(match.snapshot());
    ui.showScreen('game');
  } else if (screen === 'postgame') {
    ui.showPostgame(buildPostgame(opts.result === 'lose' ? 'red' : 'blue'), 'blue', undefined);
  } else if (screen === 'heroSelect') {
    ui.showScreen('heroSelect');
    if (opts.hero && HEROES[opts.hero as HeroId]) ui.setSelectedHero(opts.hero as HeroId);
  } else {
    ui.showScreen('menu');
  }
  if (screen === 'game') match.tick(0.0001);

  const panel = opts.panel;
  if (panel === 'shop' && screen === 'game') ui.openShop(true);
  else if (panel === 'tab' && screen === 'game') {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', bubbles: true, cancelable: true }));
  } else if (panel === 'pause' && screen === 'game') {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
  } else if (panel === 'settings') {
    if (screen === 'game') window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
    ui.openModal('settings');
  } else if ((panel === 'codex' || panel === 'guide') && screen !== 'game') {
    ui.openModal(panel);
  }
}

const demo = {
  ui,
  get match() {
    return match;
  },
  snapshot: () => match.snapshot(),
  go: navigate,
  kill(firstBlood = false): void {
    match.killVictim();
    const ev = {
      type: 'kill',
      time: match.time,
      killerId: PLAYER_ID,
      victimId: 204,
      killerHeroId: match.player.heroId,
      victimHeroId: 'luban',
      killerName: match.player.name,
      victimName: HEROES.luban.name,
      team: 'red',
      pos: { x: 20, z: 30 },
      firstBlood,
      streak: firstBlood ? 1 : 3,
    } as SimEvent;
    ui.updateHud(match.snapshot());
    ui.handleEvents([ev]);
  },
  feed(): void {
    const events: SimEvent[] = [
      { type: 'announcement', time: match.time, text: '团战爆发', subtext: '主宰坑附近检测到多名英雄', kind: 'info' },
      { type: 'kill', time: match.time, killerId: 102, victimId: 203, killerHeroId: 'hanxin', victimHeroId: 'diaochan', killerName: '韩信', victimName: '貂蝉', team: 'red', pos: { x: 0, z: 0 }, firstBlood: false, streak: 3 },
      { type: 'towerDestroyed', time: match.time, towerId: 504, team: 'red', lane: 'mid', tier: 1, pos: { x: 10, z: -10 } },
      { type: 'monsterKilled', time: match.time, monsterId: 609, monsterType: 'tyrant', killerId: 102, team: 'blue', pos: { x: 38, z: 38 } },
    ];
    ui.handleEvents(events);
  },
  event(type: 'firstBlood' | 'boss' | 'tower' | 'victory' | 'defeat' | 'info' | 'announcement'): void {
    const map: Record<string, { text: string; subtext?: string; kind: 'firstBlood' | 'boss' | 'tower' | 'victory' | 'defeat' | 'info'; team?: Team }> = {
      firstBlood: { text: '第一滴血', subtext: `${match.player.name} 击败 鲁班七号`, kind: 'firstBlood' },
      boss: { text: '暴君已被击败', subtext: '蓝方获得暴君之力', kind: 'boss', team: 'blue' },
      tower: { text: '防御塔被摧毁', subtext: '红方 · 中路外塔', kind: 'tower', team: 'red' },
      victory: { text: '胜利', subtext: '敌方水晶已被摧毁', kind: 'victory' },
      defeat: { text: '失败', subtext: '我方水晶已被摧毁', kind: 'defeat' },
      info: { text: '兵线已出发', subtext: '第 30 波 · 攻城车加入推进', kind: 'info' },
      announcement: { text: '团战爆发', subtext: '主宰坑附近检测到多名英雄', kind: 'objective' as never },
    };
    const m = map[type];
    ui.handleEvents([{ type: 'announcement', time: match.time, text: m.text, subtext: m.subtext, kind: m.kind, team: m.team } as SimEvent]);
  },
  showDamage(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const list: [number, number, string, DamageNumberKind][] = [
      [w * 0.52, h * 0.5, '暴击 -386', 'crit'],
      [w * 0.46, h * 0.57, '-124', 'physical'],
      [w * 0.56, h * 0.59, '-96', 'magic'],
      [w * 0.49, h * 0.44, '-210', 'true'],
      [w * 0.41, h * 0.52, '+180', 'heal'],
      [w * 0.6, h * 0.52, '+150 护盾', 'shield'],
      [w * 0.55, h * 0.42, '+42', 'gold'],
      [w * 0.63, h * 0.47, '闪避', 'miss'],
    ];
    for (const [x, y, text, kind] of list) ui.spawnDamageNumber(x, y, text, kind);
  },
  levelUpNow(): void {
    const p = match.player;
    p.level += 1;
    p.skillPoints += 1;
    p.xp = 0;
    p.xpToNext = MATCH.xpForLevel(p.level);
    ui.updateHud(match.snapshot());
  },
  hurt(): void {
    const p = match.player;
    p.hp = Math.max(1, Math.round(p.maxHp * 0.16));
    ui.updateHud(match.snapshot());
  },
};

declare global {
  interface Window {
    __uiDemo?: typeof demo;
  }
}
window.__uiDemo = demo;

// initial route
const screenParam = params.get('screen') as ScreenName | null;
const panel = params.get('panel') ?? undefined;
const scenario = (params.get('scenario') as Scenario | null) ?? 'combat';
const result = params.get('result') === 'lose' ? 'lose' : 'win';
const hero = params.get('hero') ?? undefined;
if (screenParam && ['menu', 'heroSelect', 'game', 'postgame'].includes(screenParam)) {
  navigate(screenParam, { scenario, result, panel, hero });
}
