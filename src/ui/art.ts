import { ARCANA, ARCANA_IDS } from '../game/data/arcana';
import { HEROES } from '../game/data/heroes';
import { ITEMS } from '../game/data/items';
import { ROLE_INFO } from '../game/data/constants';
import type { ArcanaId, HeroDef, HeroId, ItemId, Role, SkillDef, Team } from '../game/sim/types';
import { esc } from './helpers';
import {
  ARCANA_ICONS,
  HERO_CREST_ICONS,
  ITEM_ICONS,
  ROLE_ICONS,
  SKILL_ICONS,
  gameIconSvg,
} from './gameIcons';

import arthurPortrait from '../assets/heroes/arthur.webp';
import houyiPortrait from '../assets/heroes/houyi.webp';
import dajiPortrait from '../assets/heroes/daji.webp';
import hanxinPortrait from '../assets/heroes/hanxin.webp';
import caiwenjiPortrait from '../assets/heroes/caiwenji.webp';
import lianpoPortrait from '../assets/heroes/lianpo.webp';
import libaiPortrait from '../assets/heroes/libai.webp';
import diaochanPortrait from '../assets/heroes/diaochan.webp';
import wukongPortrait from '../assets/heroes/wukong.webp';
import lubanPortrait from '../assets/heroes/luban.webp';

/** Gameplay skill bindings (slot 0-3): Q / E / R / F — identical to the data files in `heroes.ts`. */
export const SKILL_KEYS: readonly string[] = ['Q', 'E', 'R', 'F'];
export const SKILL_KEYS_CTRL: readonly string[] = ['Ctrl+Q', 'Ctrl+E', 'Ctrl+R', 'Ctrl+F'];

export const TEAM_TEXT: Record<Team, { name: string; short: string; color: string; soft: string }> = {
  blue: { name: '蓝方', short: '蓝', color: '#4f9bff', soft: 'rgba(79,155,255,.18)' },
  red: { name: '红方', short: '红', color: '#ff6262', soft: 'rgba(255,98,98,.18)' },
};

/**
 * Hero portraits rendered from this project's own 3D models (see
 * scripts/render-hero-portraits.mjs). Bundled through Vite so the relative
 * base path used on GitHub Pages keeps working.
 */
export const HERO_PORTRAITS: Record<HeroId, string> = {
  arthur: arthurPortrait,
  houyi: houyiPortrait,
  daji: dajiPortrait,
  hanxin: hanxinPortrait,
  caiwenji: caiwenjiPortrait,
  lianpo: lianpoPortrait,
  libai: libaiPortrait,
  diaochan: diaochanPortrait,
  wukong: wukongPortrait,
  luban: lubanPortrait,
};

function svg(inner: string, extra = ''): string {
  return `<svg class="ico ${extra}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}

export const ICONS: Record<string, string> = {
  play: svg('<path d="M8 5.2v13.6L19.4 12 8 5.2Z" fill="currentColor" stroke="none"/>'),
  book: svg('<path d="M4 5.6c2.7-.9 5.3-.7 8 1 2.7-1.7 5.3-1.9 8-1v13c-2.7-.9-5.3-.7-8 1-2.7-1.7-5.3-1.9-8-1v-13Z"/><path d="M12 6.6v13"/>'),
  compass: svg('<circle cx="12" cy="12" r="8.5"/><path d="m15.6 8.4-2.1 5.1-5.1 2.1 2.1-5.1 5.1-2.1Z"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/>'),
  gear: svg('<circle cx="12" cy="12" r="3.1"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7"/>'),
  back: svg('<path d="M14.5 5 7.5 12l7 7"/><path d="M8 12h11"/>'),
  close: svg('<path d="m6 6 12 12M18 6 6 18"/>'),
  coin: svg('<circle cx="12" cy="12" r="8.4"/><path d="M12 7.1 15.3 12 12 16.9 8.7 12 12 7.1Z" fill="currentColor" stroke="none"/>'),
  sword: svg('<path d="M20 4 9.4 14.6"/><path d="M14.6 4.4 19.6 4l-.4 5"/><path d="m6.6 12.2 5.2 5.2"/><path d="m4.8 14.2 5 5-2.6 1.2-3.6-3.6 1.2-2.6Z"/>'),
  shield: svg('<path d="M12 3.2 19 6v5.5c0 4.4-2.8 7.5-7 9.3-4.2-1.8-7-4.9-7-9.3V6l7-2.8Z"/>'),
  crown: svg('<path d="M4 17.5 3 7.5l5.2 4L12 5l3.8 6.5L21 7.5l-1 10H4Z"/><path d="M5 20h14"/>'),
  star: svg('<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8L12 3.5Z"/>'),
  spark: svg('<path d="M12 2.8 13.9 9l6.3 1.9-6.3 1.9L12 19l-1.9-6.2L3.8 10.9 10.1 9 12 2.8Z" fill="currentColor" stroke="none"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  lock: svg('<rect x="5" y="10.5" width="14" height="9.5" rx="1.6"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5"/>'),
  clock: svg('<circle cx="12" cy="12" r="8.4"/><path d="M12 7.4V12l3.2 2"/>'),
  chevronRight: svg('<path d="m9 5.5 6.5 6.5L9 18.5"/>'),
  chevronDown: svg('<path d="m5.5 9 6.5 6.5L18.5 9"/>'),
  sound: svg('<path d="M4 9.5v5h3.4L12 18.5v-13L7.4 9.5H4Z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/>'),
  music: svg('<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>'),
  eye: svg('<path d="M2.8 12S6.2 5.8 12 5.8 21.2 12 21.2 12 17.8 18.2 12 18.2 2.8 12 2.8 12Z"/><circle cx="12" cy="12" r="2.8"/>'),
  pause: svg('<path d="M8 5v14M16 5v14" stroke-width="2.6"/>'),
  exit: svg('<path d="M10 4H5.5v16H10"/><path d="M14.5 8 19 12l-4.5 4M19 12H9.5"/>'),
  flag: svg('<path d="M6 21V4M6 5c4-2 7 1.5 12 0v8c-5 1.5-8-2-12 0"/>'),
  refresh: svg('<path d="M20 11a8 8 0 0 0-14.3-4.2L4 8.5"/><path d="M4 4v4.5h4.5"/><path d="M4 13a8 8 0 0 0 14.3 4.2L20 15.5"/><path d="M20 20v-4.5h-4.5"/>'),
  info: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.6v.6"/>'),
  heart: svg('<path d="M12 20s-7-4.4-7-9.5A4 4 0 0 1 12 7.5 4 4 0 0 1 19 10.5C19 15.6 12 20 12 20Z"/>'),
  bolt: svg('<path d="M13 2.5 5 13.5h5.5L10 21.5l8-11h-5.5l.5-8Z"/>'),
  target: svg('<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'),
  map: svg('<path d="m3.5 6 5.5-2 6 2 5.5-2v14l-5.5 2-6-2-5.5 2V6Z"/><path d="M9 4v14M15 6v14"/>'),
  trophy: svg('<path d="M8 4h8v5a4 4 0 0 1-8 0V4Z"/><path d="M8 5.5H5V8a3 3 0 0 0 3 3M16 5.5h3V8a3 3 0 0 1-3 3"/><path d="M12 13v4M8.5 20h7M10 17h4"/>'),
  users: svg('<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 20c.4-3.4 2.6-5.5 5.5-5.5s5.1 2.1 5.5 5.5"/><path d="M16 5.6a3.2 3.2 0 0 1 0 6M17.5 14.8c1.7.7 2.8 2.4 3 5.2"/>'),
  diamond: svg('<path d="m12 3 7 9-7 9-7-9 7-9Z"/>'),
  bag: svg('<path d="M5 8h14l-1.2 12H6.2L5 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>'),
  minus: svg('<path d="M5 12h14"/>'),
  swap: svg('<path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5"/>'),
  arrowRight: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  flame: svg('<path d="M12 21c-3.6 0-6-2.5-6-5.6 0-2.7 2-4.4 3.1-6.4.6 1.5 1.4 2.2 2.1 2.6C11 8.4 12.6 5.6 14.3 3c.3 2.6 1.4 4.2 2.5 5.8 1 1.5 1.7 2.9 1.7 4.8 0 3.7-2.8 7.4-6.5 7.4Z"/>'),
  tower: svg('<path d="M6 21h12M8.5 21V9h7v12M6.5 9h11M9.5 9V5l2.5-1.8L14.5 5v4M11 21v-5h2v5"/>'),
  crystal: svg('<path d="m12 2.5 5 6-5 13-5-13 5-6Z"/><path d="m7 8.5 5 3 5-3M12 11.5v10"/>'),
  dot: svg('<circle cx="12" cy="12" r="4" fill="currentColor" stroke="none"/>'),
  mouse: svg('<rect x="6.5" y="3" width="11" height="18" rx="5.5"/><path d="M12 7v3M12 3v4"/>'),
  refreshCw: svg('<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v4.5h-4.5"/>'),
};

export function icon(name: keyof typeof ICONS | string, extra = ''): string {
  return `<span class="icon ${extra}">${ICONS[name] ?? ICONS.diamond}</span>`;
}

/* ------------------------------------------------------------------ */
/* Emblems: avatars, items, arcana, skills                             */
/* ------------------------------------------------------------------ */

export function heroAva(heroId: HeroId, size: 'xs' | 'sm' | 'md' | 'lg' | 'xl' = 'md', extraClass = ''): string {
  const hero = HEROES[heroId];
  return `<span class="ava ava--${size} ${extraClass}" style="--hc:${hero.color};--ha:${hero.accent}" aria-hidden="true"><span class="ava__ring"></span><img class="ava__img" src="${HERO_PORTRAITS[heroId]}" alt="" draggable="false" decoding="async" data-portrait="${heroId}"></span>`;
}

export function heroAvaByTeam(heroId: HeroId, team: Team, size: 'xs' | 'sm' | 'md' | 'lg' = 'sm'): string {
  return heroAva(heroId, size, `ava--team-${team}`);
}

export function itemEmblem(itemId: ItemId, extraClass = ''): string {
  const item = ITEMS[itemId];
  return `<span class="emblem emblem--item ${extraClass}" style="--ec:${item.color}" aria-hidden="true"><span class="emblem__sheen"></span><span class="emblem__glyph">${gameIconSvg(ITEM_ICONS[itemId])}</span></span>`;
}

export function arcanaEmblem(arcanaId: ArcanaId, extraClass = ''): string {
  const arcana = ARCANA[arcanaId];
  return `<span class="emblem emblem--arcana ${extraClass}" style="--ec:${arcana.color}" aria-hidden="true"><span class="emblem__glyph">${gameIconSvg(ARCANA_ICONS[arcanaId])}</span></span>`;
}

export function skillEmblem(skill: SkillDef, extraClass = ''): string {
  return `<span class="emblem emblem--skill ${extraClass}" style="--ec:${skill.color}" aria-hidden="true"><span class="emblem__sheen"></span><span class="emblem__glyph">${gameIconSvg(SKILL_ICONS[skill.id])}</span></span>`;
}

export function passiveEmblem(hero: HeroDef, extraClass = ''): string {
  return `<span class="emblem emblem--passive ${extraClass}" style="--ec:${hero.accent}" aria-hidden="true"><span class="emblem__glyph">${gameIconSvg(SKILL_ICONS[hero.passive.id])}</span></span>`;
}

export function roleChip(role: Role, cls = ''): string {
  const info = ROLE_INFO[role];
  return `<span class="role-chip ${cls}" style="--rc:${info.color}"><span class="role-chip__glyph" aria-hidden="true">${gameIconSvg(ROLE_ICONS[role])}</span>${esc(info.name)}</span>`;
}

export function roleGlyph(role: Role, cls = ''): string {
  const info = ROLE_INFO[role];
  return `<span class="role-glyph ${cls}" style="--rc:${info.color}" aria-hidden="true">${gameIconSvg(ROLE_ICONS[role])}</span>`;
}

/** Large decorative hero crest (used behind the 3D showcase). */
export function heroCrest(heroId: HeroId, cls = ''): string {
  return gameIconSvg(HERO_CREST_ICONS[heroId], cls);
}

/** 5 pips showing hero difficulty 1-5. */
export function difficultyPips(level: number, cls = ''): string {
  let out = `<span class="pips ${cls}" aria-label="难度 ${level}/5">`;
  for (let i = 1; i <= 5; i++) out += `<i class="pip ${i <= level ? 'is-on' : ''}"></i>`;
  return `${out}</span>`;
}

/** Lozenge seal used as a recurring motif. */
export function seal(text: string, cls = ''): string {
  return `<span class="seal ${cls}" aria-hidden="true"><span class="seal__txt">${esc(text)}</span></span>`;
}

/** Seal-shaped tile that carries a line icon instead of a text glyph. */
export function sealIcon(iconName: keyof typeof ICONS | string, cls = ''): string {
  return `<span class="seal seal--ico ${cls}" aria-hidden="true"><span class="seal__ico">${ICONS[iconName] ?? ICONS.diamond}</span></span>`;
}

export function ornament(cls = ''): string {
  return `<div class="orn ${cls}" aria-hidden="true"><i class="orn__line"></i><svg class="orn__gem" viewBox="0 0 24 24"><path d="M12 2.6 21.4 12 12 21.4 2.6 12 12 2.6Z" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M12 8.2 15.8 12 12 15.8 8.2 12 12 8.2Z" fill="currentColor"/></svg><i class="orn__line orn__line--r"></i></div>`;
}

/** Corner brackets for glass panels: <span class="pn-corners"><i></i>...</span> */
export function corners(): string {
  return '<span class="pn-corners" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';
}

/** Alias with an extra class (bright corners for showcase panels). */
export function cornerOrbs(cls = ''): string {
  return `<span class="pn-corners ${cls}" aria-hidden="true"><i></i><i></i><i></i><i></i></span>`;
}

/**
 * Repeating "海水纹" scale arcs for decorative backgrounds (returns an SVG string).
 * `cols`/`rows` control how many scallops are drawn inside the viewBox.
 */
export function scaleWaveSvg(cols = 8, rows = 5, cls = ''): string {
  const w = cols * 80;
  const h = rows * 56 + 40;
  let paths = '';
  for (let r = 0; r < rows; r++) {
    for (let c = -1; c <= cols; c++) {
      const x = c * 80 + (r % 2 === 0 ? 0 : 40);
      const y = 30 + r * 56;
      for (let k = 0; k < 3; k++) {
        const rad = 38 - k * 11;
        paths += `<path d="M${x + (40 - rad)} ${y} a${rad} ${rad} 0 0 1 ${rad * 2} 0"/>`;
      }
    }
  }
  return `<svg class="scale-wave ${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true">${paths}</svg>`;
}

/** Decorative auspicious-cloud strokes (subtle, low opacity backgrounds). */
export function cloudSvg(cls = ''): string {
  return `<svg class="cloud-art ${cls}" viewBox="0 0 520 220" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" aria-hidden="true">
    <path d="M18 178h128c18 0 20-22 4-24-3-22-30-25-38-8-19-6-31 8-27 21-22-4-40 5-67 5"/>
    <path d="M60 178h96c9 0 10-12 2-13-2-11-15-13-20-4-10-3-16 4-14 10-11-2-21 3-35 3" opacity=".7"/>
    <path d="M332 128h128c18 0 20-22 4-24-3-22-30-25-38-8-19-6-31 8-27 21-22-4-40 5-67 5"/>
    <path d="M374 128h96c9 0 10-12 2-13-2-11-15-13-20-4-10-3-16 4-14 10-11-2-21 3-35 3" opacity=".7"/>
    <path d="M430 202c22-8 24-34 6-42 12-20-8-38-26-26-16-18-46-6-42 18-20 2-24 34-2 42 14 6 34 6 64 8Z" opacity=".55"/>
    <circle cx="410" cy="164" r="5" opacity=".6"/><circle cx="440" cy="180" r="3" opacity=".5"/><circle cx="150" cy="64" r="4" opacity=".5"/>
  </svg>`;
}

export interface HeroStatBar {
  label: string;
  value: number;
  display: string;
  kind: string;
}

export function heroStatBars(hero: HeroDef): HeroStatBar[] {
  const base = hero.stats.base;
  const norm = (v: number, max: number) => Math.max(0.08, Math.min(1, v / max));
  return [
    { label: '生存', value: norm(base.maxHp, 4800), display: String(Math.round(norm(base.maxHp, 4800) * 100)), kind: 'hp' },
    { label: '输出', value: norm(base.attackDamage, 200), display: String(Math.round(norm(base.attackDamage, 200) * 100)), kind: 'ad' },
    { label: '防御', value: norm(base.armor, 140), display: String(Math.round(norm(base.armor, 140) * 100)), kind: 'def' },
    { label: '机动', value: norm(base.moveSpeed, 7.1), display: String(Math.round(norm(base.moveSpeed, 7.1) * 100)), kind: 'ms' },
    { label: '难度', value: Math.max(0.12, hero.difficulty / 5), display: `${hero.difficulty}/5`, kind: 'diff' },
  ];
}

export function heroStatBarsHtml(hero: HeroDef): string {
  return heroStatBars(hero)
    .map(
      (bar) =>
        `<div class="statbar statbar--${bar.kind}" style="--v:${(bar.value * 100).toFixed(1)}%"><span class="statbar__label">${bar.label}</span><span class="statbar__val">${bar.display}</span><span class="statbar__track"><i class="statbar__fill"></i></span></div>`,
    )
    .join('');
}

/** Utility: find a hero definition safely. */
export function heroDef(heroId: HeroId): HeroDef {
  return HEROES[heroId];
}

export function arcanaListHtml(activeId: ArcanaId, attrs: (id: ArcanaId) => string): string {
  return ARCANA_IDS.map((id) => {
    const a = ARCANA[id];
    return `<button type="button" class="arcana-chip ${id === activeId ? 'is-active' : ''}" style="--ec:${a.color}" ${attrs(id)}>
      ${arcanaEmblem(id, 'arcana-chip__emblem')}
      <span class="arcana-chip__name">${esc(a.name)}</span>
      ${id === activeId ? `<span class="arcana-chip__tick">${ICONS.check}</span>` : ''}
    </button>`;
  }).join('');
}
