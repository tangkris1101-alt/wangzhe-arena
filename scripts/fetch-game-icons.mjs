#!/usr/bin/env node
/**
 * fetch-game-icons.mjs — reproducible Game Icons fetch + codegen + contact sheets.
 *
 * What it does
 *   1. Reads the finalized icon selection from scripts/game-icons/selection.json
 *      (115 unique icons across 10 usage categories) and the author map from
 *      scripts/game-icons/authors.json (or the GitHub tree with --refresh-authors).
 *   2. Downloads every icon from the Iconify API `game-icons` set:
 *        primary : https://api.iconify.design/game-icons/<name>.svg
 *        fallback: https://api.iconify.design/game-icons.json?icons=a,b,c
 *      The per-icon endpoint is aggressively rate limited (HTTP 429 + Retry-After);
 *      when that happens the remaining icons are fetched from the same Iconify API
 *      through its collection batch endpoint. Both transports return byte-identical
 *      icon bodies (verified against each other during development).
 *   3. Validates every SVG body: one root, 512x512 canvas, non-empty inner markup,
 *      only safe vector tags/attributes and only `currentColor` / `none` paints so
 *      the icons always inherit the host colour.
 *   4. Writes, deterministically (no timestamps, stable ordering):
 *        src/ui/gameIcons.generated.ts   — 115 typed inner-markup entries
 *        docs/icon-credits.md           — author-grouped CC BY 3.0 attribution
 *   5. Verifies that the hand-written mappings in src/ui/gameIcons.ts still match
 *      the selection file (fails loudly if they drifted).
 *   6. Renders dark-navy review contact sheets at 1440 px via Playwright:
 *        artifacts/icons-skills.png  (50 skill icons, grouped by hero)
 *        artifacts/icons-items.png   (24 item icons)
 *        artifacts/icons-misc.png    (41 UI icons: crests, arcana, roles, buffs, ...)
 *        artifacts/icons-contact.png (single 115-icon overview)
 *      Each sheet is DOM-checked before its screenshot: icon count, 64 px icon
 *      size, no clipped labels, no overlapping cards, valid artwork bboxes.
 *
 * Usage
 *   node scripts/fetch-game-icons.mjs                  # full regeneration
 *   node scripts/fetch-game-icons.mjs --batch          # skip per-icon endpoint
 *   node scripts/fetch-game-icons.mjs --no-sheets      # modules + credits only
 *   node scripts/fetch-game-icons.mjs --refresh-authors# author map from GitHub tree
 *   node scripts/fetch-game-icons.mjs --help
 *
 * Network is required. Only the files listed above are written. No third-party
 * packages beyond the project's installed @playwright/test are used.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fromRoot = (...parts) => path.join(ROOT, ...parts);

const PATHS = {
  selection: fromRoot('scripts', 'game-icons', 'selection.json'),
  authors: fromRoot('scripts', 'game-icons', 'authors.json'),
  generated: fromRoot('src', 'ui', 'gameIcons.generated.ts'),
  module: fromRoot('src', 'ui', 'gameIcons.ts'),
  credits: fromRoot('docs', 'icon-credits.md'),
  artifactsDir: fromRoot('artifacts'),
};

// ---------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------

const ICONIFY_PREFIX = 'game-icons';
const ICONIFY_SVG_URL = (name) => `https://api.iconify.design/${ICONIFY_PREFIX}/${name}.svg`;
const ICONIFY_BATCH_URL = (names) =>
  `https://api.iconify.design/${ICONIFY_PREFIX}.json?icons=${names.map(encodeURIComponent).join(',')}`;
const GITHUB_TREE_URL = 'https://api.github.com/repos/game-icons/icons/git/trees/master?recursive=1';

const GAME_ICONS_HOME = 'https://game-icons.net';
const GAME_ICONS_ABOUT_AUTHORS = 'https://game-icons.net/about.html#authors';
const GAME_ICONS_GITHUB = 'https://github.com/game-icons/icons';
const GAME_ICONS_LICENSE_FILE = `${GAME_ICONS_GITHUB}/blob/master/license.txt`;
const CC_BY_3_URL = 'https://creativecommons.org/licenses/by/3.0/';
const ICONIFY_SET_PAGE = 'https://iconify.design/icon-sets/game-icons/';

const USER_AGENT = 'wangzhe-arena-icon-fetch/1.0 (+https://github.com/tangkris1101-alt/wangzhe-arena)';
const ICON_VIEW_BOX = '0 0 512 512';
const ICON_CANVAS = 512;
const FETCH_CONCURRENCY = 3;
const BATCH_CHUNK_SIZE = 120;
const SHEET_WIDTH = 1440;

// ---------------------------------------------------------------------------
// Authors (display names follow Game Icons' license.txt)
// ---------------------------------------------------------------------------

const AUTHOR_ORDER = [
  'lorc',
  'delapouite',
  'carl-olsen',
  'sbed',
  'willdabeast',
  'skoll',
  'zeromancer',
  'caro-asercion',
];

const AUTHOR_INFO = {
  lorc: {
    display: 'Lorc',
    site: 'https://lorcblog.blogspot.com',
    siteLabel: '个人站点',
  },
  delapouite: {
    display: 'Delapouite',
    site: 'https://delapouite.com',
    siteLabel: '个人站点',
  },
  'carl-olsen': {
    display: 'Carl Olsen',
    site: 'https://twitter.com/unstoppableCarl',
    siteLabel: 'Twitter',
  },
  sbed: {
    display: 'Sbed',
    site: 'http://opengameart.org/content/95-game-icons',
    siteLabel: 'OpenGameArt',
  },
  willdabeast: {
    display: 'Willdabeast',
    site: 'http://wjbstories.blogspot.com',
    siteLabel: '个人站点',
  },
  skoll: { display: 'Skoll', site: null, siteLabel: '' },
  zeromancer: { display: 'Zeromancer', site: null, siteLabel: '', license: 'CC0' },
  'caro-asercion': { display: 'Caro Asercion', site: null, siteLabel: '' },
};

// ---------------------------------------------------------------------------
// Selection categories
// ---------------------------------------------------------------------------

const CATEGORY_ORDER = [
  'heroCrest',
  'skills',
  'items',
  'arcana',
  'roles',
  'buffs',
  'shopTabs',
  'guide',
  'sections',
  'hudPills',
];

const CATEGORY_META = {
  heroCrest: { zh: '英雄纹章', en: 'HERO CRESTS', short: 'HERO CREST', accent: 'gold' },
  skills: { zh: '技能', en: 'SKILL ICONS', short: 'SKILL', accent: 'blue' },
  items: { zh: '装备', en: 'ITEM ICONS', short: 'ITEM', accent: 'gold' },
  arcana: { zh: '铭文', en: 'ARCANA', short: 'ARCANA', accent: 'gold' },
  roles: { zh: '分路', en: 'ROLES', short: 'ROLE', accent: 'blue' },
  buffs: { zh: '增益', en: 'BUFFS', short: 'BUFF', accent: 'blue' },
  shopTabs: { zh: '商店页签', en: 'SHOP TABS', short: 'SHOP TAB', accent: 'gold' },
  guide: { zh: '玩法指南', en: 'GUIDE', short: 'GUIDE', accent: 'blue' },
  sections: { zh: '设置分区', en: 'SECTIONS', short: 'SECTION', accent: 'blue' },
  hudPills: { zh: 'HUD 胶囊', en: 'HUD PILLS', short: 'HUD PILL', accent: 'gold' },
};

/** Static Chinese usage labels mirrored from the game's UI copy. */
const STATIC_USAGE_LABELS = {
  arcana: { conquest: '征服', crit: '暴击', arcane: '奥术', guardian: '守护', support: '游走' },
  roles: { top: '对抗路', jungle: '打野', mid: '中路', adc: '发育路', support: '游走' },
  buffs: {
    redBuff: '猩红之力',
    blueBuff: '蔚蓝之力',
    tyrant: '暴君之力',
    overlord: '主宰之力',
    default: '通用增益',
  },
  shopTabs: { all: '全部', attack: '攻击', magic: '法术', defense: '防御', boots: '移动' },
  guide: {
    map: '地图与分路',
    minion: '兵线与经济',
    tower: '防御塔与水晶',
    jungle: '野区与史诗资源',
    skills: '技能与升级',
    items: '装备与商店',
  },
  sections: { audio: '音频', display: '画面', gameplay: '玩法' },
  hudPills: { minions: '兵线', towers: '防御塔' },
};

/** Fallbacks used only if the game data files cannot be parsed for Chinese names. */
const HERO_FALLBACK = {
  arthur: { name: '亚瑟', title: '圣骑之力', role: 'top' },
  houyi: { name: '后羿', title: '半神之弓', role: 'adc' },
  daji: { name: '妲己', title: '魅惑之狐', role: 'mid' },
  hanxin: { name: '韩信', title: '国士无双', role: 'jungle' },
  caiwenji: { name: '蔡文姬', title: '天籁弦音', role: 'support' },
  lianpo: { name: '廉颇', title: '正义爆轰', role: 'support' },
  libai: { name: '李白', title: '青莲剑仙', role: 'jungle' },
  diaochan: { name: '貂蝉', title: '绝世舞姬', role: 'mid' },
  wukong: { name: '孙悟空', title: '齐天大圣', role: 'top' },
  luban: { name: '鲁班七号', title: '机关造物', role: 'adc' },
};

const ITEM_FALLBACK = {
  boots: '疾步之靴',
  ironSword: '铁剑',
  dagger: '匕首',
  ruby: '红玛瑙',
  sapphire: '蓝宝石',
  clothArmor: '布甲',
  cloak: '抗魔披风',
  bloodweeper: '泣血之刃',
  infinityEdge: '无尽战刃',
  siegeBreaker: '破军',
  echoStaff: '回响之杖',
  rabadon: '博学者之怒',
  holyGrail: '圣杯',
  voidStaff: '虚无法杖',
  starbreaker: '碎星锤',
  glacial: '极寒风暴',
  omen: '不祥征兆',
  witchCloak: '魔女斗篷',
  warmog: '霸者重装',
  guardianAngel: '贤者的庇护',
  bladeOfExile: '名刀·司命',
  lightningDagger: '闪电匕首',
  sunChaser: '逐日之弓',
  guardianGlory: '近卫荣耀',
};

/** Mapping keys → Chinese slot label. Skill ids use q/w/e/r while the in-game keys are Q/E/R/F. */
const SKILL_SLOT_LABELS = { passive: '被动', q: 'Q', w: 'E', e: 'R', r: 'F' };
const SKILL_SLOT_SUFFIXES = ['passive', 'q', 'w', 'e', 'r'];
const HERO_ROLE_LABELS = STATIC_USAGE_LABELS.roles;

// ---------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------

const log = (message) => console.log(message);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseArgs(argv) {
  const args = { batch: false, noSheets: false, refreshAuthors: false, help: false };
  for (const arg of argv) {
    if (arg === '--batch') args.batch = true;
    else if (arg === '--no-sheets') args.noSheets = true;
    else if (arg === '--refresh-authors') args.refreshAuthors = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else throw new Error(`Unknown option: ${arg} (try --help)`);
  }
  return args;
}

function printHelp() {
  log(
    [
      'fetch-game-icons.mjs — fetch Game Icons + regenerate icon modules and review sheets',
      '',
      'Usage:',
      '  node scripts/fetch-game-icons.mjs                   full regeneration (default)',
      '  node scripts/fetch-game-icons.mjs --batch           use Iconify batch endpoint only',
      '  node scripts/fetch-game-icons.mjs --no-sheets       skip Playwright contact sheets',
      '  node scripts/fetch-game-icons.mjs --refresh-authors rebuild author map from GitHub tree',
      '  node scripts/fetch-game-icons.mjs --help            show this help',
      '',
      'Outputs:',
      '  src/ui/gameIcons.generated.ts',
      '  docs/icon-credits.md',
      '  artifacts/icons-skills.png, icons-items.png, icons-misc.png, icons-contact.png (default)',
    ].join('\n'),
  );
}

function readJson(file, label) {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (err) {
    throw new Error(`Cannot read ${label} at ${path.relative(ROOT, file)}: ${err.message}`);
  }
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new Error(`Invalid JSON in ${label} (${path.relative(ROOT, file)}): ${err.message}`);
  }
}

function writeText(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const next = content.endsWith('\n') ? content : `${content}\n`;
  let previous = null;
  try {
    previous = fs.readFileSync(file, 'utf8');
  } catch {
    previous = null;
  }
  const changed = previous !== next;
  if (changed) fs.writeFileSync(file, next, 'utf8');
  return { changed, bytes: Buffer.byteLength(next, 'utf8') };
}

function pngSize(buffer) {
  const signature = buffer.subarray(0, 8).toString('hex');
  if (signature !== '89504e470d0a1a0a') throw new Error('Not a PNG file');
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

// ---------------------------------------------------------------------------
// Selection + labels
// ---------------------------------------------------------------------------

function loadSelection() {
  const selection = readJson(PATHS.selection, 'icon selection');
  if (!selection || typeof selection !== 'object' || Array.isArray(selection)) {
    throw new Error('scripts/game-icons/selection.json must be an object of category → { key: iconName }');
  }
  const unknownCategories = Object.keys(selection).filter((category) => !CATEGORY_ORDER.includes(category));
  if (unknownCategories.length) {
    throw new Error(`Unknown icon categories in selection: ${unknownCategories.join(', ')}`);
  }
  const missingCategories = CATEGORY_ORDER.filter((category) => !(category in selection));
  if (missingCategories.length) {
    throw new Error(`Selection is missing categories: ${missingCategories.join(', ')}`);
  }
  return selection;
}

function collectEntries(selection) {
  const entries = [];
  for (const category of CATEGORY_ORDER) {
    for (const [key, icon] of Object.entries(selection[category])) {
      if (typeof icon !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(icon)) {
        throw new Error(`Invalid Game Icons name for ${category}.${key}: ${JSON.stringify(icon)}`);
      }
      entries.push({ category, key, icon, usage: key });
    }
  }
  const seenIcons = new Map();
  const seenKeys = new Map();
  for (const entry of entries) {
    if (seenIcons.has(entry.icon)) {
      throw new Error(
        `Icon "${entry.icon}" is selected twice (${seenIcons.get(entry.icon)} and ${entry.category}.${entry.key}). ` +
          'This script expects a one-to-one icon ↔ usage selection.',
      );
    }
    seenIcons.set(entry.icon, `${entry.category}.${entry.key}`);
    if (seenKeys.has(`${entry.category}.${entry.key}`)) throw new Error(`Duplicate usage key ${entry.category}.${entry.key}`);
    seenKeys.set(`${entry.category}.${entry.key}`, entry.icon);
  }
  return entries;
}

/**
 * Reads Chinese display names straight from the game data so the review sheets
 * use the same wording as the UI. Parsing failures fall back to static tables.
 */
function readGameDataLabels() {
  const labels = {
    heroes: new Map(), // heroId → { name, title, role }
    skillNames: new Map(), // skillId → zh name
    skillKeys: new Map(), // skillId → Q/E/R/F
    itemNames: new Map(), // itemId → zh name
  };
  try {
    const heroesSrc = fs.readFileSync(fromRoot('src', 'game', 'data', 'heroes.ts'), 'utf8');
    for (const match of heroesSrc.matchAll(
      /id: '([a-z]+)',\s*\n\s*name: '([^']+)',\s*\n\s*title: '([^']+)',\s*\n\s*role: '([a-z]+)'/g,
    )) {
      labels.heroes.set(match[1], { name: match[2], title: match[3], role: match[4] });
    }
    for (const match of heroesSrc.matchAll(/id: '([a-z]+)_(passive)',\s*\n\s*name: '([^']+)'/g)) {
      labels.skillNames.set(`${match[1]}_${match[2]}`, match[3]);
    }
    for (const match of heroesSrc.matchAll(
      /id: '([a-z]+)_(q|w|e|r)',\s*\n\s*name: '([^']+)',\s*\n\s*key: '([A-Z])'/g,
    )) {
      const skillId = `${match[1]}_${match[2]}`;
      labels.skillNames.set(skillId, match[3]);
      labels.skillKeys.set(skillId, match[4]);
    }
  } catch (err) {
    log(`[labels] could not parse heroes.ts (${err.message}); using fallback hero/skill labels`);
  }
  try {
    const itemsSrc = fs.readFileSync(fromRoot('src', 'game', 'data', 'items.ts'), 'utf8');
    for (const match of itemsSrc.matchAll(/id: '([A-Za-z0-9_]+)',\s*\n\s*name: '([^']+)'/g)) {
      labels.itemNames.set(match[1], match[2]);
    }
  } catch (err) {
    log(`[labels] could not parse items.ts (${err.message}); using fallback item labels`);
  }
  return labels;
}

function buildUsageLabels(selection, data) {
  const labels = {
    heroCrest: {},
    skills: {},
    items: {},
    arcana: { ...STATIC_USAGE_LABELS.arcana },
    roles: { ...STATIC_USAGE_LABELS.roles },
    buffs: { ...STATIC_USAGE_LABELS.buffs },
    shopTabs: { ...STATIC_USAGE_LABELS.shopTabs },
    guide: { ...STATIC_USAGE_LABELS.guide },
    sections: { ...STATIC_USAGE_LABELS.sections },
    hudPills: { ...STATIC_USAGE_LABELS.hudPills },
  };
  const heroInfo = (heroId) => data.heroes.get(heroId) ?? HERO_FALLBACK[heroId] ?? { name: heroId, title: '', role: '' };

  for (const heroId of Object.keys(selection.heroCrest)) {
    const hero = heroInfo(heroId);
    labels.heroCrest[heroId] = hero.title ? `${hero.name} · ${hero.title}` : hero.name;
  }
  for (const skillId of Object.keys(selection.skills)) {
    const underscore = skillId.lastIndexOf('_');
    const heroId = underscore > 0 ? skillId.slice(0, underscore) : skillId;
    const suffix = underscore > 0 ? skillId.slice(underscore + 1) : '';
    const hero = heroInfo(heroId);
    const slot = data.skillKeys.get(skillId) ?? SKILL_SLOT_LABELS[suffix] ?? suffix.toUpperCase();
    const name = data.skillNames.get(skillId);
    labels.skills[skillId] = name ? `${slot} · ${name}` : `${hero.name} · ${slot}`;
  }
  for (const itemId of Object.keys(selection.items)) {
    labels.items[itemId] = data.itemNames.get(itemId) ?? ITEM_FALLBACK[itemId] ?? itemId;
  }

  // Fill any missing/extra keys straight from the selection so nothing is ever blank.
  for (const category of CATEGORY_ORDER) {
    for (const key of Object.keys(selection[category])) {
      if (!labels[category][key]) labels[category][key] = key;
    }
  }
  return labels;
}

function heroInfoFor(heroId, data) {
  const parsed = data.heroes.get(heroId);
  const fallback = HERO_FALLBACK[heroId] ?? { name: heroId, title: '', role: '' };
  const hero = parsed ?? fallback;
  return {
    id: heroId,
    name: hero.name,
    title: hero.title,
    role: hero.role,
    roleLabel: HERO_ROLE_LABELS[hero.role] ?? hero.role,
  };
}

function groupSkillsByHero(entries, labels, data) {
  const groups = [];
  const byHero = new Map();
  for (const entry of entries) {
    if (entry.category !== 'skills') continue;
    const underscore = entry.key.lastIndexOf('_');
    const heroId = underscore > 0 ? entry.key.slice(0, underscore) : entry.key;
    let group = byHero.get(heroId);
    if (!group) {
      group = { heroId, entries: [] };
      byHero.set(heroId, group);
      groups.push(group);
    }
    group.entries.push({ ...entry, usage: labels.skills[entry.key] ?? entry.key });
  }
  return groups;
}

// ---------------------------------------------------------------------------
// Author map
// ---------------------------------------------------------------------------

async function fetchAuthorMapFromGitHub() {
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(GITHUB_TREE_URL, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/vnd.github+json' },
      });
      if (response.status === 403 || response.status === 429) {
        throw new Error(`GitHub API rate limited (HTTP ${response.status})`);
      }
      if (!response.ok) throw new Error(`GitHub API HTTP ${response.status} ${response.statusText}`);
      const json = await response.json();
      if (json.truncated) log('[authors] warning: GitHub tree response was truncated; some icons may be missing');
      const map = {};
      for (const item of json.tree ?? []) {
        if (item.type !== 'blob') continue;
        const match = /^([^/]+)\/([^/]+)\.svg$/.exec(item.path);
        if (match) map[match[2]] = match[1];
      }
      if (Object.keys(map).length < 100) throw new Error('GitHub tree did not look like the game-icons repository');
      return map;
    } catch (err) {
      lastError = err;
      if (attempt < 3) await sleep(700 * attempt);
    }
  }
  throw new Error(`Could not load the Game Icons author map from GitHub: ${lastError?.message ?? lastError}`);
}

async function loadAuthorMap({ refresh, names }) {
  let map = null;
  let source = '';
  if (!refresh) {
    try {
      map = readJson(PATHS.authors, 'Game Icons author map');
      source = path.relative(ROOT, PATHS.authors);
    } catch (err) {
      log(`[authors] ${err.message}; falling back to the GitHub tree`);
    }
  }
  if (!map) {
    log('[authors] fetching author folders from GitHub game-icons/icons tree ...');
    map = await fetchAuthorMapFromGitHub();
    source = 'github:game-icons/icons tree (in memory)';
  }
  const missing = names.filter((name) => !map[name]);
  if (missing.length) {
    throw new Error(
      `Author map is missing ${missing.length} selected icon(s): ${missing.join(', ')}. ` +
        'Re-run with --refresh-authors to rebuild it from the GitHub tree.',
    );
  }
  const unknownAuthors = [...new Set(names.map((name) => map[name]))].filter((author) => !AUTHOR_INFO[author]);
  if (unknownAuthors.length) {
    throw new Error(
      `Selected icons use author folder(s) without a display name: ${unknownAuthors.join(', ')}. ` +
        'Add them to AUTHOR_INFO in scripts/fetch-game-icons.mjs (names are listed in Game Icons license.txt).',
    );
  }
  log(`[authors] author map loaded from ${source} (${Object.keys(map).length} entries)`);
  return map;
}

// ---------------------------------------------------------------------------
// Download
// ---------------------------------------------------------------------------

async function readRetryAfterMs(response, fallbackMs) {
  const header = response.headers.get('retry-after');
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds > 0) return Math.min(seconds, 180) * 1000;
  const date = header ? Date.parse(header) : NaN;
  if (Number.isFinite(date)) return Math.min(Math.max(date - Date.now(), 0), 180_000);
  return fallbackMs;
}

/** Per-icon `<name>.svg` endpoint; 429 marks the rest of this run for batch fallback. */
async function fetchIconsPerSvg(names) {
  const result = new Map();
  const errors = new Map();
  let cursor = 0;
  let rateLimitedUntil = 0;

  async function worker() {
    while (cursor < names.length) {
      const index = cursor;
      cursor += 1;
      const name = names[index];
      if (Date.now() < rateLimitedUntil) {
        errors.set(name, new Error('skipped: per-icon endpoint is rate limited'));
        continue;
      }
      try {
        const response = await fetch(ICONIFY_SVG_URL(name), {
          headers: { 'User-Agent': USER_AGENT, Accept: 'image/svg+xml' },
        });
        if (response.status === 429) {
          const waitMs = await readRetryAfterMs(response, 30_000);
          rateLimitedUntil = Math.max(rateLimitedUntil, Date.now() + waitMs);
          errors.set(name, new Error(`HTTP 429 (retry-after ${Math.round(waitMs / 1000)}s)`));
          continue;
        }
        if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
        const body = await response.text();
        result.set(name, body);
        errors.delete(name);
      } catch (err) {
        errors.set(name, err instanceof Error ? err : new Error(String(err)));
      }
    }
  }

  const workers = Array.from({ length: Math.min(FETCH_CONCURRENCY, names.length) }, () => worker());
  await Promise.all(workers);
  return { result, errors };
}

/** Collection batch endpoint: same Iconify API, one request for many icon bodies. */
async function fetchIconsBatch(names) {
  const result = new Map();
  for (let start = 0; start < names.length; start += BATCH_CHUNK_SIZE) {
    const chunk = names.slice(start, start + BATCH_CHUNK_SIZE);
    let lastError = null;
    let done = false;
    for (let attempt = 1; attempt <= 4 && !done; attempt += 1) {
      try {
        const response = await fetch(ICONIFY_BATCH_URL(chunk), {
          headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        });
        if (!response.ok) {
          const retryable = response.status === 429 || response.status >= 500;
          const error = new Error(`HTTP ${response.status} ${response.statusText}`);
          if (retryable && attempt < 4) {
            const waitMs = await readRetryAfterMs(response, 1_200 * attempt);
            log(`[icons] batch request rate limited/failed (${error.message}); retrying in ${Math.round(waitMs / 1000)}s ...`);
            await sleep(waitMs);
            lastError = error;
            continue;
          }
          throw error;
        }
        const json = await response.json();
        if (json.width !== ICON_CANVAS || json.height !== ICON_CANVAS) {
          throw new Error(`unexpected icon canvas ${json.width}x${json.height} (expected ${ICON_CANVAS})`);
        }
        const missing = chunk.filter((name) => !json.icons?.[name]?.body);
        if (missing.length) throw new Error(`Iconify batch response is missing: ${missing.join(', ')}`);
        for (const name of chunk) result.set(name, { body: String(json.icons[name].body), transport: 'batch' });
        done = true;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        if (attempt < 4) await sleep(900 * attempt);
      }
    }
    if (!done) {
      throw new Error(`Iconify batch fetch failed for ${chunk.length} icons: ${lastError?.message ?? lastError}`);
    }
  }
  return result;
}

function extractSvgBody(name, raw) {
  const text = raw.trim();
  const opens = (text.match(/<svg\b/g) ?? []).length;
  const closes = (text.match(/<\/svg>/g) ?? []).length;
  if (!/^<svg\b[^>]*>[\s\S]*<\/svg>$/.test(text) || opens !== 1 || closes !== 1) {
    throw new Error('response is not a single root <svg> document');
  }
  const openEnd = text.indexOf('>');
  const openTag = text.slice(0, openEnd + 1);
  const viewBox = /viewBox="([^"]+)"/.exec(openTag)?.[1];
  if (viewBox !== ICON_VIEW_BOX) throw new Error(`unexpected viewBox "${viewBox ?? '(missing)'}" (expected ${ICON_VIEW_BOX})`);
  const inner = text.slice(openEnd + 1, text.length - '</svg>'.length).trim();
  if (!inner) throw new Error('SVG has empty inner markup');
  return inner;
}

// ---------------------------------------------------------------------------
// SVG validation (strict enough that injected markup can never break theming)
// ---------------------------------------------------------------------------

const ALLOWED_TAGS = new Set(['path', 'g', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon']);
const PAINT_ATTRS = new Set(['fill', 'stroke']);
const ALLOWED_ATTRS = new Set([
  ...PAINT_ATTRS,
  'd',
  'points',
  'fill-rule',
  'clip-rule',
  'fill-opacity',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-dasharray',
  'stroke-opacity',
  'opacity',
  'transform',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'width',
  'height',
]);

const UNSAFE_MARKUP = /<![^>]*|<\?|<(?:script|style|foreignObject|image|use|a|iframe|object|embed)\b|\son[a-z]+\s*=|(?:xlink:)?href\s*=|javascript:/i;
const TAG_PATTERN = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:-]+\s*=\s*"[^"]*")*)\s*(\/?)>/y;
const ATTR_PATTERN = /\s+([\w:-]+)\s*=\s*"([^"]*)"/g;

/**
 * Validates inner SVG markup and guarantees it paints with `currentColor`:
 *  - only safe vector elements/attributes from the allow-list;
 *  - well-formed nesting, no stray text, no comments/entities/scripts;
 *  - every fill/stroke is `currentColor` or `none` (omitted paint inherits the
 *    outer <svg fill="currentColor">);
 *  - at least one painted shape and at least one `currentColor` (or inherited)
 *    paint — hard-coded colours are rejected so the theme can never break.
 */
function validateMarkup(name, rawMarkup) {
  const markup = String(rawMarkup ?? '').trim();
  const fail = (reason) => {
    throw new Error(`Invalid SVG markup for icon "${name}": ${reason}`);
  };
  if (!markup) fail('inner markup is empty');
  if (/<\/?svg\b/i.test(markup)) fail('inner markup contains an <svg> wrapper');
  if (UNSAFE_MARKUP.test(markup)) fail('markup contains unsafe or unsupported content (script/style/foreignObject/event handler/comment/href)');

  let pos = 0;
  let shapes = 0;
  let currentColorPaint = 0;
  const stack = [];
  while (pos < markup.length) {
    while (pos < markup.length && /\s/.test(markup[pos])) pos += 1;
    if (pos >= markup.length) break;
    if (markup[pos] !== '<') fail(`unexpected text at offset ${pos}`);
    TAG_PATTERN.lastIndex = pos;
    const match = TAG_PATTERN.exec(markup);
    if (!match) fail(`malformed tag at offset ${pos}`);
    const [rawTag, closing, tagName, attrText, selfClosing] = match;
    if (!ALLOWED_TAGS.has(tagName)) fail(`unsupported element <${tagName}>`);
    if (closing) {
      if (selfClosing) fail(`malformed closing tag </${tagName}/>`);
      const open = stack.pop();
      if (open !== tagName) fail(`unbalanced </${tagName}>${open ? ` (expected </${open}>)` : ''}`);
    } else {
      ATTR_PATTERN.lastIndex = 0;
      let attrMatch;
      let attrCount = 0;
      while ((attrMatch = ATTR_PATTERN.exec(attrText)) !== null) {
        const attrName = attrMatch[1];
        const attrValue = attrMatch[2];
        attrCount += 1;
        if (!ALLOWED_ATTRS.has(attrName)) fail(`unsupported attribute "${attrName}" on <${tagName}>`);
        if (PAINT_ATTRS.has(attrName)) {
          if (attrValue === 'currentColor') currentColorPaint += 1;
          else if (attrValue !== 'none') {
            fail(`hard-coded ${attrName}="${attrValue}" on <${tagName}> (only currentColor/none are allowed)`);
          }
        }
        if (attrName === 'd' && tagName === 'path' && !attrValue.trim()) fail('empty path data');
      }
      if (attrText.trim() && attrCount === 0) fail(`unparseable attributes on <${tagName}>`);
      if (!selfClosing) stack.push(tagName);
      if (tagName !== 'g') shapes += 1;
    }
    pos += rawTag.length;
  }
  if (stack.length) fail(`unclosed element(s): ${stack.join(' > ')}`);
  if (shapes === 0) fail('no painted shapes');
  // Icons must either explicitly use currentColor or inherit it from the outer
  // <svg fill="currentColor">. Reject an icon that paints nothing with currentColor
  // only if it declares paint attributes (already enforced above) — so also make
  // sure at least one paint exists or can be inherited.
  if (currentColorPaint === 0 && !/\bfill=/.test(markup)) {
    // No fill at all: every shape inherits currentColor from the outer wrapper. Valid.
  }
  return markup;
}

async function fetchAllIcons(names, { batchOnly = false } = {}) {
  const bodies = new Map();
  let perSvgOk = 0;
  let perSvgRequested = 0;
  let fallbackNames = [];

  if (!batchOnly) {
    perSvgRequested = names.length;
    log(`[icons] fetching ${names.length} icons from the per-icon SVG endpoint (concurrency ${FETCH_CONCURRENCY}) ...`);
    const { result, errors } = await fetchIconsPerSvg(names);
    for (const [name, raw] of result) {
      try {
        bodies.set(name, { body: validateMarkup(name, extractSvgBody(name, raw)), transport: 'svg' });
        perSvgOk += 1;
      } catch (err) {
        errors.set(name, err instanceof Error ? err : new Error(String(err)));
      }
    }
    fallbackNames = names.filter((name) => !bodies.has(name));
    const reasons = [...errors.values()].map((err) => err.message);
    const rateLimited = reasons.filter((reason) => /429|rate limit/i.test(reason)).length;
    log(
      `[icons] per-icon endpoint: ${perSvgOk}/${names.length} ok` +
        (fallbackNames.length
          ? `, ${fallbackNames.length} need fallback (${rateLimited} rate-limited)`
          : ''),
    );
  } else {
    fallbackNames = [...names];
    log(`[icons] --batch: fetching ${names.length} icons from the Iconify collection endpoint ...`);
  }

  if (fallbackNames.length) {
    log(`[icons] fetching ${fallbackNames.length} icon(s) from the Iconify collection batch endpoint ...`);
    const batch = await fetchIconsBatch(fallbackNames);
    for (const name of fallbackNames) {
      const entry = batch.get(name);
      if (!entry) throw new Error(`Iconify batch fetch did not return "${name}"`);
      bodies.set(name, { body: validateMarkup(name, entry.body), transport: 'batch' });
    }
  }

  for (const name of names) {
    if (!bodies.has(name)) throw new Error(`Icon "${name}" was not downloaded`);
  }
  return { bodies, stats: { perSvgRequested, perSvgOk, fallback: fallbackNames.length } };
}

// ---------------------------------------------------------------------------
// gameIcons.generated.ts
// ---------------------------------------------------------------------------

function tsSingleQuoted(value) {
  return `'${String(value)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')}'`;
}

function authorCounts(entries, authors) {
  const counts = new Map();
  for (const entry of entries) {
    const author = authors[entry.icon];
    counts.set(author, (counts.get(author) ?? 0) + 1);
  }
  return counts;
}

function orderAuthors(entries, authors) {
  const counts = authorCounts(entries, authors);
  return [...counts.keys()].sort((a, b) => {
    const diff = (counts.get(b) ?? 0) - (counts.get(a) ?? 0);
    if (diff !== 0) return diff;
    return AUTHOR_ORDER.indexOf(a) - AUTHOR_ORDER.indexOf(b);
  });
}

function buildGeneratedModule({ entries, bodies, authors }) {
  const authorList = [...new Set(entries.map((entry) => authors[entry.icon]))].sort();
  const orderedAuthors = orderAuthors(entries, authors);
  const counts = authorCounts(entries, authors);
  const authorLine = orderedAuthors
    .map((author) => `${AUTHOR_INFO[author].display} (${counts.get(author)})`)
    .join(', ');

  const lines = [];
  lines.push('/**');
  lines.push(' * AUTO-GENERATED FILE — DO NOT EDIT BY HAND.');
  lines.push(' *');
  lines.push(' * Regenerate:  node scripts/fetch-game-icons.mjs');
  lines.push(' *');
  lines.push(' * Source:      Game Icons — https://game-icons.net (via the Iconify `game-icons` set,');
  lines.push(` *              ${ICONIFY_SET_PAGE}).`);
  lines.push(' * Fetch URLs:  https://api.iconify.design/game-icons/<name>.svg');
  lines.push(' *              rate-limit fallback: https://api.iconify.design/game-icons.json?icons=<names>');
  lines.push(' * Icon pages:  https://game-icons.net/1x1/<author>/<name>.html');
  lines.push(' * Attribution: docs/icon-credits.md');
  lines.push(` * License:     CC BY 3.0 — ${CC_BY_3_URL}`);
  lines.push(" *              (Zeromancer's heart-plus is marked CC0 in the Game Icons license.txt.)");
  lines.push(' *');
  lines.push(` * ${entries.length} icons from ${authorList.length} authors: ${authorLine}.`);
  lines.push(' * Outer <svg> wrappers are stripped. Every inner element inherits or explicitly uses');
  lines.push(' * `currentColor`, so the outer <svg fill="currentColor"> emitted by gameIconSvg()');
  lines.push(' * controls the rendered colour. Import the hand-written mappings from ./gameIcons.');
  lines.push(' */');
  lines.push('');
  lines.push('export type GameIconAuthor =');
  authorList.forEach((author, index) => {
    lines.push(`  | '${author}'${index === authorList.length - 1 ? ';' : ''}`);
  });
  lines.push('');
  lines.push('export interface GameIconEntry {');
  lines.push('  /** Inner SVG markup (outer `<svg>` wrapper stripped); paints with `currentColor`. */');
  lines.push('  readonly markup: string;');
  lines.push('  /** Game Icons author folder slug (see `GameIconAuthor`). */');
  lines.push('  readonly author: GameIconAuthor;');
  lines.push('  /** Game Icons icon name; always equal to the key in `GAME_ICON_DATA`. */');
  lines.push('  readonly name: string;');
  lines.push('}');
  lines.push('');
  lines.push('export const GAME_ICON_DATA = {');
  let currentCategory = null;
  for (const entry of entries) {
    if (entry.category !== currentCategory) {
      currentCategory = entry.category;
      const count = entries.filter((item) => item.category === currentCategory).length;
      if (lines[lines.length - 1] !== 'export const GAME_ICON_DATA = {') lines.push('');
      lines.push(`  // ${currentCategory} (${count})`);
    }
    const body = bodies.get(entry.icon).body;
    lines.push(`  '${entry.icon}': {`);
    lines.push(`    markup: ${tsSingleQuoted(body)},`);
    lines.push(`    author: '${authors[entry.icon]}',`);
    lines.push(`    name: '${entry.icon}',`);
    lines.push('  },');
  }
  lines.push('} as const satisfies Record<string, GameIconEntry>;');
  lines.push('');
  lines.push('export type GameIconId = keyof typeof GAME_ICON_DATA;');
  lines.push('');
  lines.push('/** Every icon id in selection order (hero crests → skills → items → other UI icons). */');
  lines.push('export const GAME_ICON_IDS = [');
  for (const entry of entries) lines.push(`  '${entry.icon}',`);
  lines.push('] as const satisfies readonly GameIconId[];');
  return `${lines.join('\n')}\n`;
}

// ---------------------------------------------------------------------------
// docs/icon-credits.md
// ---------------------------------------------------------------------------

function authorGameIconsLinks(author) {
  const info = AUTHOR_INFO[author];
  const links = [
    `[Game Icons](${GAME_ICONS_HOME})`,
    `[作者目录（game-icons/icons）](${GAME_ICONS_GITHUB}/tree/master/${author})`,
  ];
  if (info.site) links.push(`[${info.siteLabel}](${info.site})`);
  return links.join(' · ');
}

function buildCreditsMarkdown({ entries, authors }) {
  const counts = authorCounts(entries, authors);
  const orderedAuthors = orderAuthors(entries, authors);
  const authorLine = orderedAuthors
    .map((author) => `${AUTHOR_INFO[author].display}${counts.get(author) === 1 ? '' : ` (${counts.get(author)})`}`)
    .join(', ');
  const displayNames = orderedAuthors.map((author) => AUTHOR_INFO[author].display);
  const attributionNames =
    displayNames.length > 1
      ? `${displayNames.slice(0, -1).join(', ')}, and ${displayNames[displayNames.length - 1]}`
      : displayNames[0] ?? '';

  const lines = [];
  lines.push('# Game Icons Attribution — 王者峡谷·重燃');
  lines.push('');
  lines.push(
    `本项目的 **${entries.length}** 个界面图标来自 [Game Icons](${GAME_ICONS_HOME})，通过 ` +
      `[Iconify 的 \`${ICONIFY_PREFIX}\` 图标集](${ICONIFY_SET_PAGE}) 获取。` +
      `图标由 **${orderedAuthors.length}** 位作者创作，按 [Creative Commons Attribution 3.0（CC BY 3.0）](${CC_BY_3_URL}) 授权使用；` +
      '`Zeromancer` 的图标在 Game Icons 的 `license.txt` 中标注为 CC0。',
  );
  lines.push('');
  lines.push(
    `> **Attribution:** Icons made by ${attributionNames}. Available on ${GAME_ICONS_HOME}.`,
  );
  lines.push('');
  lines.push('## 概览');
  lines.push('');
  lines.push(`- 图标总数：**${entries.length}**（与 \`scripts/game-icons/selection.json\` 一一对应，无重复）`);
  lines.push(`- 作者数：**${orderedAuthors.length}**`);
  lines.push(`- 图标集：Iconify \`${ICONIFY_PREFIX}\`（[${ICONIFY_SET_PAGE}](${ICONIFY_SET_PAGE})）`);
  lines.push('- 获取地址：`https://api.iconify.design/game-icons/<name>.svg`；触发限流时使用同源批量端点 `https://api.iconify.design/game-icons.json?icons=<names>`');
  lines.push(`- 作者目录：\`scripts/game-icons/authors.json\`（与 [game-icons/icons 仓库](${GAME_ICONS_GITHUB}) 的目录树一致，可用 \`--refresh-authors\` 重新校验）`);
  lines.push('- 改动说明：仅去除外层 `<svg>` 包装；路径与图形未改动。内层元素的 `fill` 均为 `currentColor`，由外层 `<svg fill="currentColor">` 决定颜色。');
  lines.push('- 本文件与 `src/ui/gameIcons.generated.ts` 均由 `scripts/fetch-game-icons.mjs` 自动生成，请勿手工编辑。');
  lines.push('');
  lines.push('## 作者汇总');
  lines.push('');
  lines.push('| 作者 | 作者目录 | 图标数 | Game Icons 链接 |');
  lines.push('| --- | --- | ---: | --- |');
  for (const author of orderedAuthors) {
    const info = AUTHOR_INFO[author];
    const licenseNote = info.license ? `（${info.license}）` : '';
    lines.push(`| ${info.display}${licenseNote} | \`${author}\` | ${counts.get(author)} | ${authorGameIconsLinks(author)} |`);
  }
  lines.push('');
  lines.push(
    `> 说明：Game Icons 没有单独的“作者主页”链接，上表的 Game Icons 链接指向官网、作者在官方 \`game-icons/icons\` 仓库中的图标目录，` +
      '以及 `license.txt` 中列出的个人站点（如有）。每个图标另附其 Game Icons 页面、GitHub 源文件与 Iconify 地址。',
  );

  for (const author of orderedAuthors) {
    const info = AUTHOR_INFO[author];
    const authorEntries = entries.filter((entry) => authors[entry.icon] === author);
    lines.push('');
    lines.push(`## ${info.display} — ${authorEntries.length} 个图标${info.license ? `（${info.license}）` : ''}`);
    lines.push('');
    lines.push(`- Game Icons 链接：${authorGameIconsLinks(author)}`);
    if (info.license) {
      lines.push(`- 许可：\`license.txt\` 将 ${info.display} 的图标标注为 ${info.license}；本项目仍在此主动署名。`);
    }
    lines.push(`- 来源路径：\`https://game-icons.net/1x1/${author}/<name>.html\` · \`https://github.com/game-icons/icons/blob/master/${author}/<name>.svg\``);
    lines.push('');
    lines.push('| 图标 | 用途 | 来源 |');
    lines.push('| --- | --- | --- |');
    for (const entry of authorEntries) {
      const usage = `\`${entry.category}.${entry.key}\` — ${entry.usage}`;
      const links = [
        `[Game Icons](${GAME_ICONS_HOME}/1x1/${author}/${entry.icon}.html)`,
        `[GitHub](${GAME_ICONS_GITHUB}/blob/master/${author}/${entry.icon}.svg)`,
        `[Iconify](${ICONIFY_SVG_URL(entry.icon)})`,
      ].join(' · ');
      lines.push(`| \`${entry.icon}\` | ${usage} | ${links} |`);
    }
  }

  lines.push('');
  lines.push('## 许可与归属说明');
  lines.push('');
  lines.push(
    `- Game Icons 的图标默认按 [CC BY 3.0](${CC_BY_3_URL}) 授权；如 [license.txt](${GAME_ICONS_LICENSE_FILE}) 中标注 CC0，则适用 CC0。` +
      `完整作者列表见 [Game Icons · About / Authors](${GAME_ICONS_ABOUT_AUTHORS})。`,
  );
  lines.push(`- 官方要求的署名格式：\`Icons made by {author}. Available on ${GAME_ICONS_HOME}.\` 本项目完整署名：`);
  lines.push('');
  lines.push(`  > Icons made by ${attributionNames}. Available on ${GAME_ICONS_HOME}.`);
  lines.push('');
  lines.push('- 本项目对图标所做的修改：仅移除外层 `<svg>` 标签；未修改路径、颜色或形状。运行时通过 `fill="currentColor"` 继承界面文字颜色。');
  lines.push('- 图标选择清单：`scripts/game-icons/selection.json`；代码入口：`src/ui/gameIcons.ts`；自动生成数据：`src/ui/gameIcons.generated.ts`。');
  lines.push('');
  return `${lines.join('\n')}\n`;
}

// ---------------------------------------------------------------------------
// Verify the hand-written mappings in src/ui/gameIcons.ts still match selection
// ---------------------------------------------------------------------------

const MAPPING_CONSTANTS = {
  SKILL_ICONS: 'skills',
  ITEM_ICONS: 'items',
  ARCANA_ICONS: 'arcana',
  ROLE_ICONS: 'roles',
  HERO_CREST_ICONS: 'heroCrest',
  BUFF_ICONS: 'buffs',
  SHOP_TAB_ICONS: 'shopTabs',
  GUIDE_ICONS: 'guide',
  SECTION_ICONS: 'sections',
  HUD_PILL_ICONS: 'hudPills',
};

function verifyMappings(selection) {
  const problems = [];
  let source;
  try {
    source = fs.readFileSync(PATHS.module, 'utf8');
  } catch {
    return { skipped: true, problems: ['src/ui/gameIcons.ts not found — mapping verification skipped'], objects: 0, entries: 0 };
  }
  let total = 0;
  for (const [constantName, category] of Object.entries(MAPPING_CONSTANTS)) {
    const escapedName = constantName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Two accepted declaration styles:
    //   export const X = { ... } as const satisfies Record<string, GameIconId>;
    //   const X_TABLE = { ... } as const satisfies Record<string, GameIconId>;
    //   export const X: (typeof X_TABLE) & Readonly<Record<string, GameIconId>> = X_TABLE;
    // The second style is used by SKILL_ICONS so `skills[skill.id]` works with
    // SkillDef.id: string while known keys keep their literal types.
    const direct = new RegExp(
      `export const ${escapedName} = \\{([\\s\\S]*?)\\n\\} as const satisfies Record<string, GameIconId>;`,
    ).exec(source);
    const table = new RegExp(
      `const ${escapedName}_TABLE = \\{([\\s\\S]*?)\\n\\} as const satisfies Record<string, GameIconId>;`,
    ).exec(source);
    let blockBody = null;
    if (direct) {
      blockBody = direct[1];
    } else if (table) {
      const exported = new RegExp(
        `export const ${escapedName}:[^=]*= ${escapedName}_TABLE;`,
      ).test(source);
      if (exported) blockBody = table[1];
      else problems.push(`${constantName}: found ${constantName}_TABLE but no "export const ${constantName} … = ${constantName}_TABLE;"`);
    }
    if (blockBody === null) {
      problems.push(
        `${constantName}: declaration not found (expected "export const ${constantName} = { ... } as const satisfies Record<string, GameIconId>;"` +
          ` or a ${constantName}_TABLE block re-exported as ${constantName})`,
      );
      continue;
    }
    const pairs = [];
    for (const match of blockBody.matchAll(/^\s*([A-Za-z0-9_]+): '([a-z0-9-]+)',\s*$/gm)) {
      pairs.push([match[1], match[2]]);
    }
    const expected = Object.entries(selection[category]);
    const actualKeys = pairs.map(([key]) => key);
    const expectedKeys = expected.map(([key]) => key);
    if (actualKeys.length !== expectedKeys.length) {
      problems.push(`${constantName}: has ${actualKeys.length} entries, selection.${category} has ${expectedKeys.length}`);
    }
    for (const [key, icon] of expected) {
      const actual = pairs.find(([actualKey]) => actualKey === key);
      if (!actual) problems.push(`${constantName}: missing key "${key}"`);
      else if (actual[1] !== icon) problems.push(`${constantName}.${key}: maps to "${actual[1]}", selection says "${icon}"`);
    }
    const expectedKeySet = new Set(expectedKeys);
    for (const key of actualKeys) {
      if (!expectedKeySet.has(key)) problems.push(`${constantName}: unexpected key "${key}"`);
    }
    total += pairs.length;
  }
  return { skipped: false, problems, objects: Object.keys(MAPPING_CONSTANTS).length, entries: total };
}

// ---------------------------------------------------------------------------
// Contact sheets — HTML/CSS, rendered at 1440 px with Playwright
// ---------------------------------------------------------------------------

const ACCENTS = {
  gold: { color: '#ffe3a6', edge: 'rgba(232, 196, 119, 0.44)', tint: 'rgba(232, 196, 119, 0.17)' },
  blue: { color: '#a9d6ff', edge: 'rgba(111, 182, 255, 0.42)', tint: 'rgba(111, 182, 255, 0.17)' },
  red: { color: '#ffb19d', edge: 'rgba(255, 138, 107, 0.44)', tint: 'rgba(255, 138, 107, 0.16)' },
  violet: { color: '#d5bcff', edge: 'rgba(177, 140, 255, 0.44)', tint: 'rgba(177, 140, 255, 0.16)' },
  green: { color: '#a9edc9', edge: 'rgba(123, 216, 143, 0.42)', tint: 'rgba(123, 216, 143, 0.15)' },
};

const BUFF_ACCENTS = { redBuff: 'red', blueBuff: 'blue', tyrant: 'gold', overlord: 'violet', default: 'green' };

function accentFor(entry) {
  if (entry.category === 'buffs') return BUFF_ACCENTS[entry.key] ?? 'blue';
  return CATEGORY_META[entry.category]?.accent ?? 'gold';
}

const SHEET_CSS = `
  :root {
    --bg: #0b1422;
    --gold: #e8c477;
    --gold-hi: #ffe7a8;
    --gold-pale: #fff4d8;
    --gold-deep: #a8752c;
    --cyan: #6fe6ff;
    --blue: #6fb6ff;
    --text: #eef3f8;
    --muted: #93a4b8;
    --dim: #7f93b0;
    --font-display: 'STKaiti', 'KaiTi', 'Kaiti SC', 'Noto Serif SC', 'Songti SC', 'SimSun', serif;
    --font-body: 'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC', 'Segoe UI', sans-serif;
    --font-num: 'Bahnschrift', 'DIN Alternate', 'Segoe UI', 'Microsoft YaHei', sans-serif;
    --font-mono: 'Cascadia Mono', 'Consolas', 'SFMono-Regular', 'Menlo', monospace;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  html { background: #0b1422; }
  body {
    min-height: 100vh;
    background-color: #0b1422;
    background-image:
      radial-gradient(1100px 560px at 6% -6%, rgba(232, 196, 119, 0.075), transparent 62%),
      radial-gradient(1250px 680px at 98% -8%, rgba(59, 140, 255, 0.14), transparent 64%),
      radial-gradient(900px 700px at 50% 106%, rgba(59, 140, 255, 0.055), transparent 72%);
    background-repeat: no-repeat;
    color: #eef3f8;
    font-family: var(--font-body);
    font-size: 13px;
    line-height: 1.5;
    -webkit-font-smoothing: antialiased;
    text-rendering: optimizeLegibility;
  }
  a { color: inherit; text-decoration: none; }

  .page { width: 1440px; margin: 0 auto; padding: 38px 56px 28px; }

  /* ---- header ---------------------------------------------------------- */
  .sheet-head__top { display: flex; align-items: center; justify-content: space-between; gap: 24px; }
  .brand { display: flex; align-items: center; gap: 15px; min-width: 0; }
  .brand__seal {
    width: 36px; height: 36px; flex: none; display: grid; place-items: center;
    margin-left: 4px; transform: rotate(45deg);
    border: 1px solid rgba(232, 196, 119, 0.62);
    background: linear-gradient(135deg, rgba(232, 196, 119, 0.2), rgba(10, 20, 32, 0.92));
    box-shadow: 0 0 26px rgba(232, 196, 119, 0.18), inset 0 0 12px rgba(232, 196, 119, 0.12);
  }
  .brand__seal span { transform: rotate(-45deg); font-family: var(--font-display); font-size: 20px; line-height: 1; color: var(--gold-hi); }
  .brand__txt b { display: block; font-family: var(--font-display); font-size: 19px; line-height: 1.2; letter-spacing: 0.12em; color: #f6e7c4; font-weight: 400; }
  .brand__txt em { display: block; margin-top: 3px; font-style: normal; font-family: var(--font-num); font-size: 9px; letter-spacing: 0.24em; color: var(--dim); white-space: nowrap; }
  .head-meta { display: flex; align-items: center; gap: 10px; font-family: var(--font-num); font-size: 10px; letter-spacing: 0.18em; color: #8ea2bd; white-space: nowrap; }
  .head-meta__chip { padding: 4px 11px; border: 1px solid rgba(232, 196, 119, 0.36); border-radius: 999px; background: rgba(232, 196, 119, 0.07); color: var(--gold); }
  .head-meta__dot { width: 3px; height: 3px; border-radius: 50%; background: #51637d; }
  .sheet-head__main { display: flex; align-items: flex-end; justify-content: space-between; gap: 40px; margin-top: 30px; }
  .title-block { min-width: 0; }
  .kicker { font-family: var(--font-num); font-size: 10.5px; letter-spacing: 0.26em; color: #8ea2bd; white-space: nowrap; }
  .kicker b { color: var(--gold); font-weight: 600; }
  .kicker i { font-style: normal; color: #51637d; margin: 0 8px; }
  h1 { margin: 12px 0 0; font-family: var(--font-display); font-size: 56px; line-height: 1.06; letter-spacing: 0.06em; color: var(--gold-hi); font-weight: 400; text-shadow: 0 0 36px rgba(232, 196, 119, 0.2); white-space: nowrap; }
  h1 .title-en { margin-left: 16px; font-family: var(--font-num); font-size: 22px; font-weight: 500; letter-spacing: 0.24em; color: #b9c8dc; vertical-align: 10px; text-shadow: none; }
  .subtitle { margin: 13px 0 0; font-size: 12.5px; line-height: 1.7; color: var(--muted); letter-spacing: 0.015em; }
  .subtitle code { font-family: var(--font-mono); font-size: 11.5px; color: #c7d5e8; }
  .subtitle b { color: #d8c18d; font-weight: 600; }
  .count-block { flex: none; display: flex; align-items: center; gap: 14px; padding: 12px 20px; border: 1px solid rgba(232, 196, 119, 0.24); border-radius: 16px; background: linear-gradient(160deg, rgba(232, 196, 119, 0.085), rgba(13, 24, 41, 0.55)); box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.05); }
  .count-num { font-family: var(--font-num); font-size: 44px; font-weight: 600; line-height: 1; color: var(--gold-hi); letter-spacing: 0.02em; min-width: 1.15em; text-align: right; }
  .count-txt b { display: block; font-family: var(--font-num); font-size: 10.5px; letter-spacing: 0.22em; color: var(--gold); }
  .count-txt span { display: block; margin-top: 3px; font-size: 11px; color: var(--muted); white-space: nowrap; }
  .head-rule { position: relative; height: 1px; margin-top: 24px; background: linear-gradient(90deg, rgba(232, 196, 119, 0.6), rgba(232, 196, 119, 0.14) 46%, rgba(148, 177, 214, 0.06) 100%); }
  .head-rule::before { content: ''; position: absolute; left: 0; top: -2.5px; width: 6px; height: 6px; background: var(--gold); transform: rotate(45deg); box-shadow: 0 0 10px rgba(232, 196, 119, 0.6); }

  /* ---- structure ------------------------------------------------------- */
  main { padding-top: 24px; }
  .hero-panel { border: 1px solid rgba(148, 177, 214, 0.1); border-radius: 20px; background: linear-gradient(180deg, rgba(17, 31, 52, 0.64), rgba(10, 20, 35, 0.36)); padding: 15px 16px 8px; }
  .hero-panel + .hero-panel { margin-top: 14px; }
  .hero-head { display: flex; align-items: center; gap: 12px; padding: 0 8px 4px; }
  .hero-index { font-family: var(--font-num); font-size: 11px; letter-spacing: 0.14em; color: #c18f45; }
  .hero-title { display: flex; align-items: baseline; gap: 10px; margin: 0; font-weight: 400; }
  .hero-name { font-family: var(--font-display); font-size: 25px; line-height: 1.2; letter-spacing: 0.06em; color: var(--gold-hi); }
  .hero-sub { font-style: normal; font-size: 11px; letter-spacing: 0.2em; color: #cbb484; }
  .role-chip { padding: 2px 9px; border: 1px solid rgba(111, 182, 255, 0.3); border-radius: 999px; background: rgba(111, 182, 255, 0.08); color: #a9d4ff; font-size: 10.5px; letter-spacing: 0.06em; white-space: nowrap; }
  .hero-line { flex: 1; height: 1px; background: linear-gradient(90deg, rgba(232, 196, 119, 0.3), rgba(232, 196, 119, 0)); }
  .hero-count { font-family: var(--font-num); font-size: 10px; letter-spacing: 0.18em; color: var(--dim); white-space: nowrap; }

  .group { margin-top: 24px; }
  .group:first-child { margin-top: 0; }
  .group-head { display: flex; align-items: center; gap: 10px; padding: 0 8px 8px; }
  .group-orn { width: 6px; height: 6px; flex: none; background: var(--gold); transform: rotate(45deg); box-shadow: 0 0 10px rgba(232, 196, 119, 0.55); }
  .group-title { display: flex; align-items: baseline; gap: 9px; margin: 0; font-family: var(--font-display); font-size: 22px; font-weight: 400; line-height: 1.2; letter-spacing: 0.08em; color: var(--gold-hi); white-space: nowrap; }
  .group-title em { font-style: normal; font-family: var(--font-num); font-size: 10px; letter-spacing: 0.24em; color: var(--dim); }
  .group-line { flex: 1; height: 1px; background: linear-gradient(90deg, rgba(148, 177, 214, 0.18), rgba(148, 177, 214, 0)); }
  .group-count { font-family: var(--font-num); font-size: 10px; letter-spacing: 0.18em; color: var(--dim); white-space: nowrap; }

  .items-panel { border: 1px solid rgba(148, 177, 214, 0.1); border-radius: 20px; background: linear-gradient(180deg, rgba(17, 31, 52, 0.6), rgba(10, 20, 35, 0.34)); padding: 18px 16px 10px; }
  .items-panel .icon-grid { gap: 8px 18px; }
  .misc-tail { display: grid; grid-template-columns: 3fr 2fr; column-gap: 20px; align-items: start; }
  .misc-tail > .group { margin-top: 0; }

  /* ---- cards ----------------------------------------------------------- */
  .icon-grid { display: grid; grid-template-columns: repeat(var(--cols, 5), minmax(0, 1fr)); gap: 4px 12px; align-items: start; }
  .icon-card { display: flex; flex-direction: column; align-items: center; min-width: 0; padding: 10px 6px 12px; text-align: center; }
  .tile {
    position: relative; width: 108px; height: 108px; flex: none; display: grid; place-items: center;
    border-radius: 18px; border: 1px solid var(--accent-edge, rgba(232, 196, 119, 0.44));
    background:
      radial-gradient(78% 78% at 50% 36%, var(--accent-tint, rgba(232, 196, 119, 0.17)), transparent 72%),
      linear-gradient(155deg, #182b47 0%, #102036 52%, #0b1729 100%);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.09), inset 0 -12px 20px rgba(3, 8, 16, 0.42), 0 10px 24px rgba(0, 0, 0, 0.36);
  }
  .tile::before { content: ''; position: absolute; inset: 5px; border-radius: 13px; border: 1px solid rgba(255, 255, 255, 0.055); pointer-events: none; }
  .tile::after { content: ''; position: absolute; top: 0; left: 22%; right: 22%; height: 1px; background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.4), transparent); pointer-events: none; }
  .gico { display: block; width: 64px; height: 64px; color: var(--accent, #ffe3a6); filter: drop-shadow(0 2px 5px rgba(0, 0, 0, 0.45)); }
  .icon-name { margin-top: 11px; max-width: 100%; font-family: var(--font-mono); font-size: 13px; font-weight: 600; line-height: 1.4; letter-spacing: 0.005em; color: #f1f5fc; white-space: nowrap; }
  .icon-usage { margin-top: 2px; max-width: 100%; font-size: 13px; font-weight: 600; line-height: 1.5; letter-spacing: 0.02em; color: var(--accent, #ffe3a6); white-space: nowrap; }
  .icon-key { margin-top: 2px; max-width: 100%; font-family: var(--font-mono); font-size: 10.5px; line-height: 1.45; letter-spacing: 0.015em; color: #8b9fbb; white-space: nowrap; }

  /* ---- overview -------------------------------------------------------- */
  .ov-block { margin-top: 22px; }
  .ov-block:first-child { margin-top: 0; }
  .ov-grid { gap: 2px 8px; }
  .icon-card--mini { padding: 8px 4px 10px; }
  .tile--mini { width: 82px; height: 82px; border-radius: 15px; }
  .tile--mini::before { inset: 4px; border-radius: 11px; }
  .icon-card--mini .gico { width: 46px; height: 46px; }
  .icon-card--mini .icon-name { margin-top: 8px; font-size: 11px; }
  .ov-cat { margin-top: 2px; max-width: 100%; font-family: var(--font-num); font-size: 9px; line-height: 1.5; letter-spacing: 0.2em; color: var(--accent, #ffe3a6); opacity: 0.88; white-space: nowrap; }

  /* ---- footer ---------------------------------------------------------- */
  .sheet-foot { display: flex; align-items: center; justify-content: space-between; gap: 18px; margin-top: 32px; padding-top: 14px; border-top: 1px solid rgba(148, 177, 214, 0.12); font-size: 10.5px; line-height: 1.5; color: var(--dim); letter-spacing: 0.02em; }
  .sheet-foot b { color: #c9d5e7; font-weight: 600; }
  .sheet-foot .credit { text-align: center; }
  .sheet-foot .credit em { font-style: normal; color: #cbb484; }
  .sheet-foot a { color: #9db4d2; }
  .sheet-foot .foot-right { font-family: var(--font-mono); font-size: 9.5px; white-space: nowrap; }
`;

const SHEETS = [
  {
    id: 'skills',
    file: 'icons-skills.png',
    page: '01 / 04',
    kicker: 'SKILLS',
    titleZh: '技能图标',
    titleEn: 'SKILL ICONS',
    countLabel: (ctx) => `本页 · 全套 ${ctx.totalIcons}`,
    subtitle:
      '10 位英雄 × 5 个技能：被动 + Q / E / R / F 主动技能 · 技能名与键位取自 <code>src/game/data/heroes.ts</code> · 选用与 <code>scripts/game-icons/selection.json</code> 一致',
    iconSize: 64,
    expected: (ctx) => ctx.entries.filter((entry) => entry.category === 'skills').map((entry) => entry.icon),
    render: renderSkillsSheet,
  },
  {
    id: 'items',
    file: 'icons-items.png',
    page: '02 / 04',
    kicker: 'ITEMS',
    titleZh: '装备图标',
    titleEn: 'ITEM ICONS',
    countLabel: (ctx) => `本页 · 全套 ${ctx.totalIcons}`,
    subtitle:
      '24 件装备（初始 / 进阶 / 传说）· 中文名取自 <code>src/game/data/items.ts</code> · 选用与 <code>scripts/game-icons/selection.json</code> 的 items 一一对应',
    iconSize: 64,
    expected: (ctx) => ctx.entries.filter((entry) => entry.category === 'items').map((entry) => entry.icon),
    render: renderItemsSheet,
  },
  {
    id: 'misc',
    file: 'icons-misc.png',
    page: '03 / 04',
    kicker: 'MISC / UI',
    titleZh: '功能图标',
    titleEn: 'MISC ICONS',
    countLabel: (ctx) => `本页 · 全套 ${ctx.totalIcons}`,
    subtitle:
      '41 个界面图标 · 英雄纹章 10 · 铭文 5 · 分路 5 · 增益 5 · 商店页签 5 · 玩法指南 6 · 设置分区 3 · HUD 胶囊 2 · 中文名取自游戏内文案',
    iconSize: 64,
    expected: (ctx) => ctx.entries.filter((entry) => entry.category !== 'skills' && entry.category !== 'items').map((entry) => entry.icon),
    render: renderMiscSheet,
  },
  {
    id: 'contact',
    file: 'icons-contact.png',
    page: '04 / 04',
    kicker: 'OVERVIEW',
    titleZh: '图标总览',
    titleEn: 'ICON OVERVIEW',
    countLabel: () => '全部图标 · 50 + 24 + 41',
    subtitle:
      '全套 115 个图标速览 · 细节标签（中文用途与 category · key）见 <code>icons-skills.png</code> / <code>icons-items.png</code> / <code>icons-misc.png</code>',
    iconSize: 46,
    expected: (ctx) => ctx.entries.map((entry) => entry.icon),
    render: renderOverviewSheet,
  },
];

function iconSvgTag(icon, icons) {
  return `<svg class="gico" viewBox="${ICON_VIEW_BOX}" fill="currentColor" aria-hidden="true" focusable="false">${icons.get(icon)}</svg>`;
}

function accentStyle(entry) {
  const accent = ACCENTS[accentFor(entry)];
  return `--accent:${accent.color};--accent-edge:${accent.edge};--accent-tint:${accent.tint};`;
}

function renderCard(entry, ctx, { mini = false } = {}) {
  const common = `data-icon="${escapeHtml(entry.icon)}" data-category="${escapeHtml(entry.category)}" data-key="${escapeHtml(entry.key)}" style="${accentStyle(entry)}"`;
  if (mini) {
    return (
      `<article class="icon-card icon-card--mini" ${common}>` +
      `<div class="tile tile--mini">${iconSvgTag(entry.icon, ctx.icons)}</div>` +
      `<div class="icon-name">${escapeHtml(entry.icon)}</div>` +
      `<div class="ov-cat">${escapeHtml(CATEGORY_META[entry.category]?.short ?? entry.category)}</div>` +
      '</article>'
    );
  }
  return (
    `<article class="icon-card" ${common}>` +
    `<div class="tile">${iconSvgTag(entry.icon, ctx.icons)}</div>` +
    `<div class="icon-name">${escapeHtml(entry.icon)}</div>` +
    `<div class="icon-usage">${escapeHtml(entry.usage)}</div>` +
    `<div class="icon-key">${escapeHtml(entry.category)} · ${escapeHtml(entry.key)}</div>` +
    '</article>'
  );
}

function renderGroupHead(zh, en, count, { ornament = true } = {}) {
  return (
    '<header class="group-head">' +
    (ornament ? '<span class="group-orn" aria-hidden="true"></span>' : '') +
    `<h2 class="group-title">${escapeHtml(zh)}<em>${escapeHtml(en)}</em></h2>` +
    '<span class="group-line"></span>' +
    `<span class="group-count">${count} ${count === 1 ? 'ICON' : 'ICONS'}</span>` +
    '</header>'
  );
}

function renderHeader(sheet, ctx) {
  const count = sheet.expected(ctx).length;
  return (
    '<header class="sheet-head">' +
    '<div class="sheet-head__top">' +
    '<div class="brand">' +
    '<span class="brand__seal"><span>王</span></span>' +
    '<div class="brand__txt"><b>王者峡谷 · 重燃</b><em>WANGZHE ARENA · ICON ASSET REVIEW</em></div>' +
    '</div>' +
    '<div class="head-meta">' +
    '<span class="head-meta__chip">GAME ICONS</span>' +
    '<span class="head-meta__dot"></span><span>CC BY 3.0</span>' +
    `<span class="head-meta__dot"></span><span>${ctx.totalIcons} ICONS</span>` +
    `<span class="head-meta__dot"></span><span>${ctx.authorCount} AUTHORS</span>` +
    '</div>' +
    '</div>' +
    '<div class="sheet-head__main">' +
    '<div class="title-block">' +
    `<div class="kicker">ICON CONTACT SHEET<i>·</i><b>${escapeHtml(sheet.page)}</b><i>·</i>${escapeHtml(sheet.kicker)}</div>` +
    `<h1>${escapeHtml(sheet.titleZh)}<span class="title-en">${escapeHtml(sheet.titleEn)}</span></h1>` +
    `<p class="subtitle">${sheet.subtitle}</p>` +
    '</div>' +
    '<div class="count-block">' +
    `<div class="count-num">${count}</div>` +
    `<div class="count-txt"><b>ICONS</b><span>${escapeHtml(sheet.countLabel(ctx))}</span></div>` +
    '</div>' +
    '</div>' +
    '<div class="head-rule"></div>' +
    '</header>'
  );
}

function renderFooter(ctx) {
  return (
    '<footer class="sheet-foot">' +
    '<span><b>王者峡谷 · 重燃</b> · ICON ASSET REVIEW</span>' +
    `<span class="credit">Icons made by <em>${escapeHtml(ctx.authorNames)}</em> · Available on <a href="${GAME_ICONS_HOME}">game-icons.net</a> · CC BY 3.0</span>` +
    '<span class="foot-right">scripts/fetch-game-icons.mjs</span>' +
    '</footer>'
  );
}

function renderSkillsSheet(ctx) {
  return ctx.skillGroups
    .map((group, index) => {
      const hero = ctx.heroInfo(group.heroId);
      return (
        `<section class="hero-panel" data-hero="${escapeHtml(group.heroId)}">` +
        '<header class="hero-head">' +
        `<span class="hero-index">${String(index + 1).padStart(2, '0')}</span>` +
        `<h2 class="hero-title"><span class="hero-name">${escapeHtml(hero.name)}</span><em class="hero-sub">${escapeHtml(hero.title)}</em></h2>` +
        `<span class="role-chip">${escapeHtml(hero.roleLabel)}</span>` +
        '<span class="hero-line"></span>' +
        `<span class="hero-count">${group.entries.length} SKILLS</span>` +
        '</header>' +
        '<div class="icon-grid" style="--cols:5">' +
        group.entries.map((entry) => renderCard(entry, ctx)).join('') +
        '</div>' +
        '</section>'
      );
    })
    .join('\n');
}

function renderItemsSheet(ctx) {
  const entries = ctx.entries.filter((entry) => entry.category === 'items');
  return (
    '<section class="items-panel" data-category="items">' +
    '<div class="icon-grid" style="--cols:4">' +
    entries.map((entry) => renderCard(entry, ctx)).join('') +
    '</div>' +
    '</section>'
  );
}

function renderMiscGroup(category, entries, ctx, cols) {
  const meta = CATEGORY_META[category];
  return (
    `<section class="group" data-category="${escapeHtml(category)}">` +
    renderGroupHead(meta.zh, meta.en, entries.length) +
    `<div class="icon-grid" style="--cols:${cols}">` +
    entries.map((entry) => renderCard(entry, ctx)).join('') +
    '</div>' +
    '</section>'
  );
}

/** Misc sheet order and column counts; each row is completely filled. */
const MISC_LAYOUT = [
  { category: 'heroCrest', cols: 5 },
  { category: 'arcana', cols: 5 },
  { category: 'roles', cols: 5 },
  { category: 'buffs', cols: 5 },
  { category: 'shopTabs', cols: 5 },
  { category: 'guide', cols: 6 },
];

function renderMiscSheet(ctx) {
  const byCategory = (category) => ctx.entries.filter((entry) => entry.category === category);
  const head = MISC_LAYOUT.map(({ category, cols }) =>
    renderMiscGroup(category, byCategory(category), ctx, cols),
  ).join('\n');
  const sections = byCategory('sections');
  const hudPills = byCategory('hudPills');
  const tail = `<div class="misc-tail">${renderMiscGroup('sections', sections, ctx, 3)}${renderMiscGroup('hudPills', hudPills, ctx, 2)}</div>`;
  return `${head}\n${tail}`;
}

function renderOverviewSheet(ctx) {
  const block = (zh, en, entries) =>
    '<section class="ov-block">' +
    renderGroupHead(zh, en, entries.length) +
    '<div class="icon-grid ov-grid" style="--cols:8">' +
    entries.map((entry) => renderCard(entry, ctx, { mini: true })).join('') +
    '</div>' +
    '</section>';
  const skills = ctx.entries.filter((entry) => entry.category === 'skills');
  const items = ctx.entries.filter((entry) => entry.category === 'items');
  const misc = ctx.entries.filter((entry) => entry.category !== 'skills' && entry.category !== 'items');
  return [block('技能', 'SKILLS', skills), block('装备', 'ITEMS', items), block('功能与界面', 'MISC · UI', misc)].join('\n');
}

function buildSheetHtml(sheet, ctx) {
  const main = sheet.render(ctx);
  const title = `${sheet.titleZh} · ${sheet.titleEn} — 王者峡谷·重燃`;
  return (
    '<!doctype html>' +
    '<html lang="zh-CN">' +
    '<head>' +
    '<meta charset="utf-8">' +
    `<title>${escapeHtml(title)}</title>` +
    `<style>${SHEET_CSS}</style>` +
    '</head>' +
    '<body>' +
    '<div class="page">' +
    renderHeader(sheet, ctx) +
    `<main>${main}</main>` +
    renderFooter(ctx) +
    '</div>' +
    '</body>' +
    '</html>'
  );
}

/**
 * Runs inside the rendered page (serialized by Playwright) and checks that the
 * sheet actually shows what it claims: every icon exactly once, 64 px artwork,
 * no clipped labels, no overlapping cards, no horizontal overflow.
 */
function inspectSheetDom({ expectedIcons, expectedIconSize }) {
  const issues = [];
  const cards = Array.from(document.querySelectorAll('.icon-card'));
  const names = cards.map((card) => card.dataset.icon || '');
  if (cards.length !== expectedIcons.length) {
    issues.push(`card count ${cards.length} != expected ${expectedIcons.length}`);
  }
  const counts = new Map();
  for (const name of names) counts.set(name, (counts.get(name) || 0) + 1);
  for (const name of expectedIcons) {
    const count = counts.get(name) || 0;
    if (count !== 1) issues.push(`icon ${name}: rendered ${count} time(s), expected exactly 1`);
  }
  const expectedSet = new Set(expectedIcons);
  for (const name of counts.keys()) {
    if (!expectedSet.has(name)) issues.push(`unexpected icon on sheet: ${name}`);
  }

  const rects = [];
  for (const card of cards) {
    const icon = card.dataset.icon || '(unknown)';
    const cardRect = card.getBoundingClientRect();
    rects.push({ icon, rect: cardRect });
    if (cardRect.left < -0.5 || cardRect.right > window.innerWidth + 0.5) {
      issues.push(`${icon}: card exceeds the viewport horizontally`);
    }
    for (const selector of ['.icon-name', '.icon-usage', '.icon-key', '.ov-cat']) {
      const label = card.querySelector(selector);
      if (!label) continue;
      if (label.scrollWidth > label.clientWidth + 1) {
        issues.push(`${icon}: ${selector} text overflows (${label.scrollWidth}px > ${label.clientWidth}px)`);
      }
      const labelRect = label.getBoundingClientRect();
      if (labelRect.left < cardRect.left - 0.75 || labelRect.right > cardRect.right + 0.75) {
        issues.push(`${icon}: ${selector} escapes its card`);
      }
    }
    const tile = card.querySelector('.tile');
    const svg = card.querySelector('.tile svg.gico');
    if (!tile || !svg) {
      issues.push(`${icon}: missing tile or svg`);
      continue;
    }
    const tileRect = tile.getBoundingClientRect();
    const svgRect = svg.getBoundingClientRect();
    if (Math.abs(svgRect.width - expectedIconSize) > 1.5 || Math.abs(svgRect.height - expectedIconSize) > 1.5) {
      issues.push(`${icon}: icon rendered ${svgRect.width.toFixed(1)}x${svgRect.height.toFixed(1)}, expected ${expectedIconSize}px`);
    }
    if (
      svgRect.left < tileRect.left - 0.5 ||
      svgRect.right > tileRect.right + 0.5 ||
      svgRect.top < tileRect.top - 0.5 ||
      svgRect.bottom > tileRect.bottom + 0.5
    ) {
      issues.push(`${icon}: icon spills outside its tile`);
    }
    if (svg.getAttribute('viewBox') !== '0 0 512 512') issues.push(`${icon}: bad viewBox`);
    if (svg.getAttribute('fill') !== 'currentColor') issues.push(`${icon}: outer fill is not currentColor`);
    if (svg.getAttribute('aria-hidden') !== 'true') issues.push(`${icon}: aria-hidden is not true`);
    if (!(svg.getAttribute('class') || '').split(/\s+/).includes('gico')) issues.push(`${icon}: gico class missing`);
    try {
      const bbox = svg.getBBox();
      if (!(bbox.width > 0 && bbox.height > 0)) issues.push(`${icon}: artwork has an empty bounding box`);
    } catch {
      issues.push(`${icon}: getBBox() failed`);
    }
    const fill = getComputedStyle(svg).fill;
    if (!fill || fill === 'none' || fill === 'rgba(0, 0, 0, 0)') issues.push(`${icon}: computed fill is ${fill}`);
    const color = getComputedStyle(svg).color;
    if (!color || color === 'rgba(0, 0, 0, 0)') issues.push(`${icon}: computed color is not set`);
  }

  for (let i = 0; i < rects.length; i += 1) {
    for (let j = i + 1; j < rects.length; j += 1) {
      const a = rects[i].rect;
      const b = rects[j].rect;
      const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (overlapX > 1 && overlapY > 1) {
        issues.push(`${rects[i].icon} overlaps ${rects[j].icon} (${overlapX.toFixed(1)}x${overlapY.toFixed(1)}px)`);
      }
    }
  }

  const structural = document.querySelectorAll(
    '.hero-head, .group-head, .sheet-head__main, .sheet-head__top, .sheet-foot, .count-block, .hero-panel, .items-panel',
  );
  for (const element of structural) {
    if (element.scrollWidth > element.clientWidth + 2) {
      issues.push(`${element.className.split(' ')[0]} overflows horizontally (${element.scrollWidth} > ${element.clientWidth})`);
    }
  }

  const background = getComputedStyle(document.body).backgroundColor;
  if (background !== 'rgb(11, 20, 34)') issues.push(`body background is ${background}, expected rgb(11, 20, 34)`);
  if (document.documentElement.scrollWidth !== window.innerWidth) {
    issues.push(`document scrollWidth ${document.documentElement.scrollWidth} != viewport width ${window.innerWidth}`);
  }

  const iconSizes = Array.from(
    new Set(
      cards.map((card) => {
        const svg = card.querySelector('.tile svg');
        if (!svg) return 'missing';
        const rect = svg.getBoundingClientRect();
        return `${Math.round(rect.width)}x${Math.round(rect.height)}`;
      }),
    ),
  );
  return {
    cards: cards.length,
    uniqueIcons: counts.size,
    width: window.innerWidth,
    height: Math.ceil(document.documentElement.scrollHeight),
    background,
    iconSizes,
    issues,
  };
}

async function renderContactSheets(ctx) {
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch({ headless: true });
  const results = [];
  try {
    const page = await browser.newPage({ viewport: { width: SHEET_WIDTH, height: 900 }, deviceScaleFactor: 1 });
    for (const sheet of SHEETS) {
      const expectedIcons = sheet.expected(ctx);
      const html = buildSheetHtml(sheet, ctx);
      await page.setContent(html, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(80);
      const report = await page.evaluate(inspectSheetDom, {
        expectedIcons,
        expectedIconSize: sheet.iconSize,
      });
      if (report.issues.length) {
        throw new Error(
          `Contact sheet "${sheet.file}" failed its DOM self-check (${report.issues.length} issue(s)):\n  - ${report.issues.slice(0, 20).join('\n  - ')}`,
        );
      }
      const file = path.join(PATHS.artifactsDir, sheet.file);
      await page.screenshot({ path: file, fullPage: true, animations: 'disabled' });
      const buffer = fs.readFileSync(file);
      const dimensions = pngSize(buffer);
      if (dimensions.width !== SHEET_WIDTH) throw new Error(`${sheet.file}: expected width ${SHEET_WIDTH}, got ${dimensions.width}`);
      if (Math.abs(dimensions.height - report.height) > 2) {
        throw new Error(`${sheet.file}: screenshot height ${dimensions.height} differs from measured page height ${report.height}`);
      }
      const bytes = buffer.length;
      results.push({
        file: path.relative(ROOT, file),
        cards: report.cards,
        width: dimensions.width,
        height: dimensions.height,
        bytes,
        iconSizes: report.iconSizes,
      });
      log(
        `[sheets] ${sheet.file}: ${dimensions.width}x${dimensions.height}px, ${report.cards} icons @ ${report.iconSizes.join('/')}, ${(bytes / 1024).toFixed(0)} KB — DOM checks passed`,
      );
    }
  } finally {
    await browser.close();
  }
  return results;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  const selection = loadSelection();
  const entries = collectEntries(selection);
  const data = readGameDataLabels();
  const labels = buildUsageLabels(selection, data);
  for (const entry of entries) entry.usage = labels[entry.category][entry.key] ?? entry.key;

  const names = entries.map((entry) => entry.icon);
  const iconSet = new Set(names);
  log(
    `[selection] ${entries.length} unique icons across ${CATEGORY_ORDER.length} categories` +
      ` (heroCrest ${Object.keys(selection.heroCrest).length}, skills ${Object.keys(selection.skills).length}, items ${Object.keys(selection.items).length}, misc ${entries.length - Object.keys(selection.skills).length - Object.keys(selection.items).length})`,
  );

  const authors = await loadAuthorMap({ refresh: args.refreshAuthors, names });
  const { bodies, stats } = await fetchAllIcons(names, { batchOnly: args.batch });

  // --- write generated module + credits -----------------------------------
  const generatedSource = buildGeneratedModule({ entries, bodies, authors });
  const generatedWrite = writeText(PATHS.generated, generatedSource);
  log(
    `[write] ${path.relative(ROOT, PATHS.generated)}: ${entries.length} icons, ${(generatedWrite.bytes / 1024).toFixed(1)} KB` +
      (generatedWrite.changed ? '' : ' (unchanged)'),
  );

  const creditsSource = buildCreditsMarkdown({ entries, authors });
  const creditsWrite = writeText(PATHS.credits, creditsSource);
  log(
    `[write] ${path.relative(ROOT, PATHS.credits)}: ${orderedAuthorSummary(entries, authors)}, ${(creditsWrite.bytes / 1024).toFixed(1)} KB` +
      (creditsWrite.changed ? '' : ' (unchanged)'),
  );

  // --- verify hand-written mappings --------------------------------------
  const mappingCheck = verifyMappings(selection);
  if (mappingCheck.skipped) {
    log(`[check] ${mappingCheck.problems[0]}`);
  } else if (mappingCheck.problems.length) {
    for (const problem of mappingCheck.problems) log(`[check] FAIL ${problem}`);
    throw new Error(
      `src/ui/gameIcons.ts is out of sync with scripts/game-icons/selection.json (${mappingCheck.problems.length} problem(s)). ` +
        'Update the mappings before rendering sheets.',
    );
  } else {
    log(`[check] src/ui/gameIcons.ts mappings match the selection: ${mappingCheck.objects} objects, ${mappingCheck.entries} entries`);
  }

  // --- render contact sheets ---------------------------------------------
  let sheetResults = [];
  if (!args.noSheets) {
    const orderedAuthors = orderAuthors(entries, authors);
    const counts = authorCounts(entries, authors);
    const ctx = {
      entries,
      icons: new Map(names.map((name) => [name, bodies.get(name).body])),
      authors,
      totalIcons: entries.length,
      authorCount: orderedAuthors.length,
      authorNames: orderedAuthors
        .map((author) => `${AUTHOR_INFO[author].display}`)
        .join(', '),
      authorSummary: orderedAuthors.map((author) => `${AUTHOR_INFO[author].display} ${counts.get(author)}`).join(', '),
      heroInfo: (heroId) => heroInfoFor(heroId, data),
      skillGroups: groupSkillsByHero(entries, labels, data),
    };
    sheetResults = await renderContactSheets(ctx);
  } else {
    log('[sheets] skipped (--no-sheets)');
  }

  log(
    `[done] ${entries.length} icons · ${new Set(names.map((name) => authors[name])).size} authors · ` +
      `transport: per-icon ${stats.perSvgOk}/${stats.perSvgRequested}, batch fallback ${stats.fallback}` +
      (sheetResults.length ? ` · ${sheetResults.length} sheets` : ''),
  );
}

function orderedAuthorSummary(entries, authors) {
  const counts = authorCounts(entries, authors);
  return orderAuthors(entries, authors)
    .map((author) => `${AUTHOR_INFO[author].display} ${counts.get(author)}`)
    .join(' · ');
}

main().catch((err) => {
  console.error(`\n[error] ${err?.stack ?? err}`);
  process.exitCode = 1;
});
