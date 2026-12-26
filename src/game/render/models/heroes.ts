/**
 * heroes.ts — public entry for the 10 playable hero models.
 *
 * ── Conventions (must match the renderer) ────────────────────────────────────
 *  • Model space: feet on y = 0, +Y up, the hero faces +Z, hero's left = +X.
 *  • `group` carries no facing rotation of its own; the renderer owns
 *    `group.rotation.y`. With the simulation's facing angle (0 → +X, PI/2 → +Z)
 *    set `group.rotation.y = Math.PI / 2 - facing`.
 *  • `update(dt, state)` supports idle / run / attack / cast / hit / dead /
 *    recall / stunned / spawn. One-shots are driven by `playAction(action,
 *    duration)` and/or `state.actionTime` (both elapsed-time and remaining-time
 *    conventions are auto-detected). `flash(color?, duration?)` tints the
 *    per-instance materials white; `dispose()` releases materials and, once the
 *    last instance of a hero/team is gone, the shared merged geometry.
 *  • Geometry is merged per rig node & surface (vertex-coloured PBR + emissive
 *    glow) and cached per (heroId, team), so repeated instances share geometry
 *    while each instance keeps its own six materials for isolated hit flashes.
 *
 * ── Roster ───────────────────────────────────────────────────────────────────
 *  arthur 亚瑟 · houyi 后羿 · daji 妲己 · hanxin 韩信 · caiwenji 蔡文姬
 *  lianpo 廉颇 · libai 李白 · diaochan 貂蝉 · wukong 孙悟空 · luban 鲁班七号
 */
import type { AnimatedModel } from './types';
import type { HeroId, Team } from '../../sim/types';
import { createRiggedHero, type HeroModel, type HeroRigSpec } from './heroRig';
import { buildArthur } from './heroes/arthur';
import { buildHouyi } from './heroes/houyi';
import { buildDaji } from './heroes/daji';
import { buildHanxin } from './heroes/hanxin';
import { buildCaiwenji } from './heroes/caiwenji';
import { buildLianpo } from './heroes/lianpo';
import { buildLibai } from './heroes/libai';
import { buildDiaochan } from './heroes/diaochan';
import { buildWukong } from './heroes/wukong';
import { buildLuban } from './heroes/luban';

export type { HeroModel } from './heroRig';

type HeroSpecBase = Omit<HeroRigSpec, 'team'>;

/**
 * Per-hero rig configuration: weapon/cast animation families, physical size,
 * emissive identity colour and locomotion tuning. Team colours are applied by
 * `createHeroModel(heroId, team)` through materials.ts' TEAM_PALETTE.
 */
const HERO_SPECS: Record<HeroId, HeroSpecBase> = {
  arthur: {
    id: 'arthur',
    weapon: 'sword',
    castStyle: 'guard',
    height: 3.0,
    radius: 0.68,
    glow: '#ffcf5e',
    run: { freq: 5.8, stride: 0.6, bounce: 0.055, lean: 0.12, armSwing: 0.42 },
    craft: buildArthur,
  },
  houyi: {
    id: 'houyi',
    weapon: 'bow',
    castStyle: 'phoenix',
    height: 2.74,
    radius: 0.56,
    glow: '#ffb347',
    run: { freq: 7.8, stride: 0.7, bounce: 0.04, lean: 0.14, armSwing: 0.45 },
    craft: buildHouyi,
  },
  daji: {
    id: 'daji',
    weapon: 'fan',
    castStyle: 'foxfire',
    height: 2.42,
    radius: 0.62,
    glow: '#ff7ad9',
    run: { freq: 8.6, stride: 0.62, bounce: 0.04, lean: 0.12, armSwing: 0.4 },
    craft: buildDaji,
  },
  hanxin: {
    id: 'hanxin',
    weapon: 'spear',
    castStyle: 'dragon',
    height: 2.8,
    radius: 0.52,
    glow: '#66e0ff',
    run: { freq: 8.2, stride: 0.74, bounce: 0.04, lean: 0.16, armSwing: 0.5 },
    craft: buildHanxin,
  },
  caiwenji: {
    id: 'caiwenji',
    weapon: 'harp',
    castStyle: 'melody',
    height: 2.28,
    radius: 0.52,
    glow: '#8ff0b8',
    run: { freq: 9.0, stride: 0.58, bounce: 0.05, lean: 0.1, armSwing: 0.3 },
    craft: buildCaiwenji,
  },
  lianpo: {
    id: 'lianpo',
    weapon: 'heavy',
    castStyle: 'quake',
    height: 3.1,
    radius: 0.8,
    glow: '#ff8a3d',
    run: { freq: 5.2, stride: 0.58, bounce: 0.06, lean: 0.12, armSwing: 0.4 },
    craft: buildLianpo,
  },
  libai: {
    id: 'libai',
    weapon: 'sword',
    castStyle: 'swordDance',
    height: 2.8,
    radius: 0.5,
    glow: '#9feaff',
    run: { freq: 7.6, stride: 0.72, bounce: 0.04, lean: 0.15, armSwing: 0.5 },
    craft: buildLibai,
  },
  diaochan: {
    id: 'diaochan',
    weapon: 'dance',
    castStyle: 'moonDance',
    height: 2.52,
    radius: 0.6,
    glow: '#ff8fc4',
    run: { freq: 7.4, stride: 0.6, bounce: 0.035, lean: 0.1, armSwing: 0.35 },
    craft: buildDiaochan,
  },
  wukong: {
    id: 'wukong',
    weapon: 'staff',
    castStyle: 'heaven',
    height: 2.82,
    radius: 0.62,
    glow: '#ffcf5a',
    run: { freq: 7.8, stride: 0.7, bounce: 0.05, lean: 0.16, armSwing: 0.5 },
    craft: buildWukong,
  },
  luban: {
    id: 'luban',
    weapon: 'cannon',
    castStyle: 'overdrive',
    height: 2.04,
    radius: 0.56,
    glow: '#5fd4ff',
    run: { freq: 9.6, stride: 0.62, bounce: 0.055, lean: 0.12, armSwing: 0.45 },
    craft: buildLuban,
  },
};

export interface HeroModelInfo {
  name: string;
  title: string;
  /** Weapon / signature prop. */
  weapon: string;
  /** Short list of the silhouette-defining visual features. */
  features: string[];
  /** Approximate visual height in world units (health-bar anchor uses this). */
  height: number;
  /** Collision / selection radius hint. */
  radius: number;
  /** Triangle count of the merged hero geometry (measured at build time). */
  triangles: number;
}

/**
 * Roster metadata for UI / hero-select / docs. Triangle counts are the measured
 * merged counts of the final geometry (identical for blue & red team variants).
 */
export const HERO_MODEL_INFO: Record<HeroId, HeroModelInfo> = {
  arthur: {
    name: '亚瑟',
    title: '圣骑之力',
    weapon: '圣光巨剑 + 鸢盾',
    features: ['银金重板甲', '日轮圣印光环', '队色披风与战袍', '狮鹫肩甲', '白毛领'],
    height: 3.0,
    radius: 0.68,
    triangles: 25658,
  },
  houyi: {
    name: '后羿',
    title: '半神之弓',
    weapon: '日曜巨弓 + 箭壶',
    features: ['凤凰羽翼披风', '金橙日曜轻甲', '日轮头冠', '高马尾', '流火凤羽'],
    height: 2.74,
    radius: 0.56,
    triangles: 21298,
  },
  daji: {
    name: '妲己',
    title: '魅惑之狐',
    weapon: '折扇 + 狐火灵珠',
    features: ['巨大狐耳', '五条蓬松狐尾', '紫粉和风短裙', '队色大蝴蝶结', '狐火环绕'],
    height: 2.42,
    radius: 0.62,
    triangles: 22502,
  },
  hanxin: {
    name: '韩信',
    title: '国士无双',
    weapon: '龙纹长枪',
    features: ['银青轻甲', '高马尾', '队色披风与长围巾', '龙鳞肩甲', '龙息晶刃'],
    height: 2.8,
    radius: 0.52,
    triangles: 20620,
  },
  caiwenji: {
    name: '蔡文姬',
    title: '天籁弦音',
    weapon: '悬浮古琴（七弦）',
    features: ['青玉汉服长裙', '双丸子头', '环绕音符', '祥云光环', '脚下小云朵'],
    height: 2.28,
    radius: 0.52,
    triangles: 19942,
  },
  lianpo: {
    name: '廉颇',
    title: '正义爆轰',
    weapon: '熔岩战锤 + 队色战旗',
    features: ['巨型重甲', '熔岩裂纹', '白须白眉老将', '兽首肩甲', '毛皮披肩'],
    height: 3.1,
    radius: 0.8,
    triangles: 25346,
  },
  libai: {
    name: '李白',
    title: '青莲剑仙',
    weapon: '青莲长剑 + 酒葫芦',
    features: ['月白青莲长袍', '宽袖飘带', '银白高马尾', '斗笠', '环绕剑气飞剑'],
    height: 2.8,
    radius: 0.5,
    triangles: 17146,
  },
  diaochan: {
    name: '貂蝉',
    title: '绝世舞姬',
    weapon: '粉金莲花扇',
    features: ['粉白花瓣长裙', '队色飞天飘带', '深紫高髻金步摇', '闭月弯月圣环', '环绕花瓣'],
    height: 2.52,
    radius: 0.6,
    triangles: 18234,
  },
  wukong: {
    name: '孙悟空',
    title: '齐天大圣',
    weapon: '如意金箍棒',
    features: ['金甲红袍', '虎皮战裙', '凤翅紫金冠长雉翎', '金箍猴脸', '筋斗云与卷尾'],
    height: 2.82,
    radius: 0.62,
    triangles: 24804,
  },
  luban: {
    name: '鲁班七号',
    title: '机关造物',
    weapon: '鲨嘴手炮 + 齿轮背包',
    features: ['大头机关木偶', '黄铜护目镜', '发条钥匙', '队色围巾与小旗', '悬浮齿轮'],
    height: 2.04,
    radius: 0.56,
    triangles: 18376,
  },
};

/**
 * Create the animated 3D model for a hero.
 *
 * @param heroId one of the 10 playable heroes
 * @param team   'blue' | 'red' — drives capes, sashes, banners, gems & team glow
 */
export function createHeroModel(heroId: HeroId, team: Team): HeroModel {
  const base = HERO_SPECS[heroId];
  if (!base) throw new Error(`createHeroModel: unknown heroId "${String(heroId)}"`);
  return createRiggedHero({ ...base, team });
}

/** All hero ids in roster order (mirrors data/heroes.ts HERO_IDS). */
export const HERO_MODEL_IDS: HeroId[] = [
  'arthur',
  'houyi',
  'daji',
  'hanxin',
  'caiwenji',
  'lianpo',
  'libai',
  'diaochan',
  'wukong',
  'luban',
];

/** Convenience for callers that only need the AnimatedModel contract. */
export type HeroModelFactory = (heroId: HeroId, team: Team) => AnimatedModel;
