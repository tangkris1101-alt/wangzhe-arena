import { describe, expect, it } from 'vitest';
import { buildSkillAimPreview, clampAimPoint, skillAimShape } from '../../src/game/data/aim';
import { FLOATING_GOLD_REASONS } from '../../src/game/data/constants';
import { HEROES, HERO_IDS } from '../../src/game/data/heroes';
import { MULTI_KILL_TITLES, STREAK_TITLES, multiKillTitle, streakTitleAt, streakTitleFor } from '../../src/game/data/titles';
import type { SkillDef } from '../../src/game/sim/types';

function findSkill(id: string): SkillDef {
  for (const heroId of HERO_IDS) {
    const found = HEROES[heroId].skills.find((s) => s.id === id);
    if (found) return found;
  }
  throw new Error(`missing skill ${id}`);
}

describe('skill aim preview', () => {
  it('covers all 40 active skills with a valid preview shape', () => {
    let total = 0;
    for (const heroId of HERO_IDS) {
      for (const skill of HEROES[heroId].skills) {
        total++;
        const shape = skillAimShape(skill);
        if (skill.targeting === 'self') {
          expect(shape.mode, skill.id).toBe('self');
          expect(buildSkillAimPreview(skill, { x: 0, z: 0 }, { x: 5, z: 5 }), skill.id).toBeNull();
        } else if (skill.targeting === 'direction') {
          expect(shape.mode, skill.id).toBe('direction');
          expect(shape.range, skill.id).toBeGreaterThan(0);
        } else if (skill.targeting === 'point') {
          expect(shape.mode, skill.id).toBe('point');
          expect(shape.range, skill.id).toBeGreaterThan(0);
          expect(shape.radius, skill.id).toBeGreaterThan(0);
          expect(shape.showAoe, skill.id).toBe(true);
        }
        expect(shape.color, skill.id).toMatch(/^#/);
      }
    }
    expect(total).toBe(40);
  });

  it('marks dash landing AoE for Arthur E and shows no AoE for pure projectiles', () => {
    const arthurE = findSkill('arthur_e');
    const arthurEShape = skillAimShape(arthurE);
    expect(arthurEShape).toMatchObject({ mode: 'direction', range: 6.5, radius: 4, showAoe: true });
    const dajiQ = findSkill('daji_q');
    expect(skillAimShape(dajiQ)).toMatchObject({ mode: 'direction', radius: 0, showAoe: false });
  });

  it('clamps the aim point to the skill range and handles invalid input', () => {
    expect(clampAimPoint({ x: 0, z: 0 }, { x: 3, z: 4 }, 10)).toEqual({ x: 3, z: 4 });
    const clamped = clampAimPoint({ x: 0, z: 0 }, { x: 3, z: 4 }, 2);
    expect(clamped.x).toBeCloseTo(1.2, 6);
    expect(clamped.z).toBeCloseTo(1.6, 6);
    expect(clampAimPoint({ x: 5, z: 5 }, { x: 100, z: 5 }, 0)).toEqual({ x: 5, z: 5 });
    expect(clampAimPoint({ x: 5, z: 5 }, { x: Number.NaN, z: 7 }, 6)).toEqual({ x: 5, z: 5 });
    expect(clampAimPoint({ x: 0, z: 0 }, { x: 0, z: 0 }, 6)).toEqual({ x: 0, z: 0 });
    expect(clampAimPoint({ x: Number.NaN, z: 0 }, { x: 9, z: 0 }, 2)).toEqual({ x: 2, z: 0 });
  });

  it('builds a clamped preview with the origin preserved', () => {
    const dajiR = findSkill('daji_r');
    const origin = { x: 10, z: -4 };
    const preview = buildSkillAimPreview(dajiR, origin, { x: 110, z: -4 });
    expect(preview).not.toBeNull();
    expect(preview!.mode).toBe('point');
    expect(preview!.range).toBe(8);
    expect(preview!.radius).toBe(5);
    expect(preview!.origin).toEqual(origin);
    expect(preview!.target.x).toBeCloseTo(18, 6);
    expect(preview!.target.z).toBeCloseTo(-4, 6);
    // origin object is copied, not shared
    preview!.origin.x = 99;
    expect(origin.x).toBe(10);
  });
});

describe('combat call-out titles', () => {
  it('maps multi-kill counts 2-5 only', () => {
    expect(MULTI_KILL_TITLES[2]).toBe('双杀');
    expect(MULTI_KILL_TITLES[5]).toBe('五杀');
    expect(multiKillTitle(2)).toBe('双杀');
    expect(multiKillTitle(3)).toBe('三杀');
    expect(multiKillTitle(4)).toBe('四杀');
    expect(multiKillTitle(5)).toBe('五杀');
    expect(multiKillTitle(1)).toBeNull();
    expect(multiKillTitle(6)).toBeNull();
    expect(multiKillTitle(Number.NaN)).toBeNull();
  });

  it('awards streak titles at thresholds 3-8 and keeps 超神 for longer streaks', () => {
    expect(Object.keys(STREAK_TITLES).map(Number).sort((a, b) => a - b)).toEqual([3, 4, 5, 6, 7, 8]);
    expect(streakTitleAt(2)).toBeNull();
    expect(streakTitleAt(3)).toBe('大杀特杀');
    expect(streakTitleAt(4)).toBe('主宰比赛');
    expect(streakTitleAt(5)).toBe('无人能挡');
    expect(streakTitleAt(6)).toBe('横扫千军');
    expect(streakTitleAt(7)).toBe('天下无双');
    expect(streakTitleAt(8)).toBe('超神');
    expect(streakTitleAt(9)).toBeNull();
    expect(streakTitleFor(2)).toBeNull();
    expect(streakTitleFor(3)).toBe('大杀特杀');
    expect(streakTitleFor(8)).toBe('超神');
    expect(streakTitleFor(12)).toBe('超神');
  });
});

describe('floating gold reasons', () => {
  it('floats last-hit, kill and objective gold but stays silent for passive/debug/buy', () => {
    for (const reason of ['minion', 'minionShare', 'monster', 'kill', 'assist', 'tower', 'towerTeam', 'bossTeam', 'sell']) {
      expect(FLOATING_GOLD_REASONS, reason).toContain(reason);
    }
    for (const reason of ['passive', 'debug', 'buy']) {
      expect(FLOATING_GOLD_REASONS, reason).not.toContain(reason);
    }
  });
});
