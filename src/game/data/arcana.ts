import type { ArcanaDef, ArcanaId } from '../sim/types';

/**
 * Five original "铭文" pages. Each page is a compact stat package chosen in
 * hero select; bots use the hero's recommended page automatically.
 */
export const ARCANA: Record<ArcanaId, ArcanaDef> = {
  conquest: {
    id: 'conquest',
    name: '征服',
    glyph: '征',
    color: '#ffb347',
    description: '物理攻击 +30，攻击速度 +8%，物理穿透 +15%。适合战士与刺客。',
    stats: { attackDamage: 30, attackSpeed: 0.08, armorPen: 0.15 },
  },
  crit: {
    id: 'crit',
    name: '暴击',
    glyph: '暴',
    color: '#ffcf6b',
    description: '物理攻击 +12，暴击率 +12%，攻击速度 +10%。适合射手。',
    stats: { attackDamage: 12, critChance: 0.12, attackSpeed: 0.1 },
  },
  arcane: {
    id: 'arcane',
    name: '奥术',
    glyph: '奥',
    color: '#c77dff',
    description: '法术强度 +45，冷却缩减 +8%，最大法力 +150。适合法师。',
    stats: { abilityPower: 45, cooldownReduction: 0.08, maxMp: 150 },
  },
  guardian: {
    id: 'guardian',
    name: '守护',
    glyph: '守',
    color: '#7bd88f',
    description: '最大生命 +500，物理防御 +40，法术防御 +30。适合坦克与辅助。',
    stats: { maxHp: 500, armor: 40, magicResist: 30 },
  },
  support: {
    id: 'support',
    name: '游走',
    glyph: '游',
    color: '#6fe6ff',
    description: '最大生命 +350，冷却缩减 +8%，移动速度 +0.4，治疗强度 +8%。适合游走辅助。',
    stats: { maxHp: 350, cooldownReduction: 0.08, moveSpeed: 0.4, healPower: 0.08 },
  },
};

export const ARCANA_IDS: ArcanaId[] = ['conquest', 'crit', 'arcane', 'guardian', 'support'];
export const ARCANA_LIST: ArcanaDef[] = ARCANA_IDS.map((id) => ARCANA[id]);

export function getArcanaDef(id: ArcanaId): ArcanaDef {
  return ARCANA[id];
}
