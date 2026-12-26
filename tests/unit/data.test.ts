import { describe, expect, it } from 'vitest';
import { HEROES, HERO_IDS, HERO_LIST } from '../../src/game/data/heroes';
import { ITEMS, ITEM_IDS, ITEM_LIST, getItemSellValue } from '../../src/game/data/items';
import { ARCANA, ARCANA_IDS } from '../../src/game/data/arcana';
import { ROLE_ORDER, MATCH, DIFFICULTY_INFO, QUALITY_PRESETS } from '../../src/game/data/constants';
import {
  BASES,
  BOSS_PITS,
  CAMP_DEFS,
  LANES,
  MAP_BOUNDS,
  OBSTACLES,
  PLAYABLE_BOUNDS,
  TOWER_DEFS,
  getBaseWallSegments,
  getLanePath,
  getSpawnPoint,
  isBlockedForMovement,
  isInBaseGate,
  isOnBaseWall,
  nearestWalkable,
} from '../../src/game/data/map';
import { distance, distToPolyline, formatTime } from '../../src/game/sim/math';

describe('hero data', () => {
  it('contains 10 unique heroes with complete kits', () => {
    expect(HERO_IDS).toHaveLength(10);
    expect(new Set(HERO_IDS).size).toBe(10);
    expect(HERO_LIST).toHaveLength(10);
    for (const id of HERO_IDS) {
      const hero = HEROES[id];
      expect(hero.id).toBe(id);
      expect(hero.name.length).toBeGreaterThan(0);
      expect(hero.skills).toHaveLength(4);
      expect(hero.skills.map((s) => s.key)).toEqual(['Q', 'E', 'R', 'F']);
      expect(hero.roles.length).toBeGreaterThan(0);
      expect(hero.roles).toContain(hero.role);
      expect(hero.recommendedItems.length).toBeGreaterThanOrEqual(4);
      expect(ARCANA[hero.recommendedArcana]).toBeDefined();
      for (const skill of hero.skills) {
        expect(skill.cooldown).toHaveLength(skill.maxLevel);
        expect(skill.manaCost).toHaveLength(skill.maxLevel);
        expect(skill.description.length).toBeGreaterThan(10);
        expect(skill.range).toBeGreaterThanOrEqual(0);
        expect(skill.vfx.color).toMatch(/^#/);
      }
      for (const itemId of hero.recommendedItems) {
        expect(ITEMS[itemId]).toBeDefined();
      }
      expect(hero.stats.base.maxHp).toBeGreaterThan(2500);
      expect(hero.stats.base.attackDamage).toBeGreaterThan(100);
      expect(hero.stats.base.moveSpeed).toBeGreaterThan(5);
      expect(hero.stats.base.attackRange).toBeGreaterThan(1.5);
      expect(hero.stats.growth.maxHp).toBeGreaterThan(100);
      expect(hero.stats.growth.critDamage).toBe(0);
    }
  });

  it('covers every role with at least two heroes', () => {
    for (const role of ROLE_ORDER) {
      const heroes = HERO_LIST.filter((h) => h.roles.includes(role));
      expect(heroes.length, `role ${role}`).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('item and arcana data', () => {
  it('contains 24 items with valid costs and stats', () => {
    expect(ITEM_IDS).toHaveLength(24);
    expect(new Set(ITEM_IDS).size).toBe(24);
    expect(ITEM_LIST).toHaveLength(24);
    for (const id of ITEM_IDS) {
      const item = ITEMS[id];
      expect(item.id).toBe(id);
      expect(item.cost).toBeGreaterThan(0);
      expect(item.name.length).toBeGreaterThan(0);
      expect(Object.keys(item.stats).length).toBeGreaterThan(0);
      expect(getItemSellValue(id)).toBe(Math.floor(item.cost * 0.6));
    }
  });

  it('contains five arcana pages', () => {
    expect(ARCANA_IDS).toHaveLength(5);
    for (const id of ARCANA_IDS) {
      expect(ARCANA[id].stats).toBeDefined();
      expect(Object.keys(ARCANA[id].stats).length).toBeGreaterThan(0);
    }
  });
});

describe('map data', () => {
  it('has three lanes, two bases and 18 towers', () => {
    expect(Object.keys(LANES)).toEqual(['top', 'mid', 'bottom']);
    expect(TOWER_DEFS).toHaveLength(18);
    for (const team of ['blue', 'red'] as const) {
      expect(TOWER_DEFS.filter((t) => t.team === team)).toHaveLength(9);
      for (const lane of ['top', 'mid', 'bottom'] as const) {
        const towers = TOWER_DEFS.filter((t) => t.team === team && t.lane === lane);
        expect(towers.map((t) => t.tier).sort()).toEqual([1, 2, 3]);
        expect(towers.map((t) => t.order).sort()).toEqual([1, 2, 3]);
      }
    }
    expect(BASES.blue.center).toEqual({ x: -64, z: 64 });
    expect(BASES.red.center).toEqual({ x: 64, z: -64 });
  });

  it('has 8 jungle camps and 2 river bosses', () => {
    expect(CAMP_DEFS).toHaveLength(10);
    expect(CAMP_DEFS.filter((c) => c.isBoss)).toHaveLength(2);
    expect(CAMP_DEFS.filter((c) => c.team === 'blue')).toHaveLength(4);
    expect(CAMP_DEFS.filter((c) => c.team === 'red')).toHaveLength(4);
    expect(BOSS_PITS.map((b) => b.id).sort()).toEqual(['overlord', 'tyrant']);
    for (const camp of CAMP_DEFS) {
      expect(camp.firstSpawn).toBeGreaterThan(0);
      expect(camp.respawn).toBeGreaterThan(0);
    }
  });

  it('places obstacles away from lanes, river, bases and camps', () => {
    expect(OBSTACLES.length).toBeGreaterThan(60);
    for (const obstacle of OBSTACLES) {
      for (const lane of Object.values(LANES)) {
        expect(distToPolyline(obstacle.pos, lane.path), `${obstacle.id} lane ${lane.id}`).toBeGreaterThan(obstacle.radius + 3.2);
      }
      for (const base of [BASES.blue, BASES.red]) {
        expect(distance(obstacle.pos, base.center)).toBeGreaterThan(12);
      }
      for (const camp of CAMP_DEFS) {
        expect(distance(obstacle.pos, camp.pos)).toBeGreaterThan(4);
      }
      expect(obstacle.pos.x).toBeGreaterThan(PLAYABLE_BOUNDS.minX);
      expect(obstacle.pos.x).toBeLessThan(PLAYABLE_BOUNDS.maxX);
      expect(obstacle.pos.z).toBeGreaterThan(PLAYABLE_BOUNDS.minZ);
      expect(obstacle.pos.z).toBeLessThan(PLAYABLE_BOUNDS.maxZ);
    }
  });

  it('keeps lane paths and base gates walkable', () => {
    for (const lane of Object.values(LANES)) {
      for (const point of lane.path) {
        // The path starts/ends at the base crystal, which is intentionally solid.
        if (distance(point, BASES.blue.center) < 3 || distance(point, BASES.red.center) < 3) continue;
        expect(isBlockedForMovement(point, 0.4), `${lane.id} ${point.x},${point.z}`).toBe(false);
      }
    }
    for (const team of ['blue', 'red'] as const) {
      for (const gate of BASES[team].gates) {
        const p = {
          x: BASES[team].center.x + Math.cos(gate) * BASES[team].radius,
          z: BASES[team].center.z + Math.sin(gate) * BASES[team].radius,
        };
        expect(isInBaseGate(p, team)).toBe(true);
        expect(isOnBaseWall(p, team)).toBe(false);
      }
      expect(getBaseWallSegments(team).length).toBeGreaterThan(0);
      for (let slot = 0; slot < 5; slot++) {
        const spawn = getSpawnPoint(team, slot);
        expect(distance(spawn, BASES[team].center)).toBeLessThan(BASES[team].radius);
        expect(isBlockedForMovement(spawn, 0.5)).toBe(false);
      }
    }
  });

  it('reverses lane paths for red and provides walkable fallbacks', () => {
    const blueTop = getLanePath('top', 'blue');
    const redTop = getLanePath('top', 'red');
    expect(blueTop[0]).toEqual({ x: -64, z: 64 });
    expect(redTop[0]).toEqual({ x: 64, z: -64 });
    expect(redTop[redTop.length - 1]).toEqual({ x: -64, z: 64 });
    const fallback = nearestWalkable({ x: -64, z: 64 }, 0.8);
    expect(isBlockedForMovement(fallback, 0.8)).toBe(false);
  });

  it('has sane bounds and match constants', () => {
    expect(MAP_BOUNDS.minX).toBeLessThan(MAP_BOUNDS.maxX);
    expect(MATCH.firstWaveTime).toBe(10);
    expect(MATCH.waveInterval).toBe(30);
    expect(MATCH.maxLevel).toBe(15);
    expect(MATCH.tower[1].hp).toBeGreaterThan(0);
    expect(MATCH.tower[3].hp).toBeGreaterThan(MATCH.tower[1].hp);
    expect(DIFFICULTY_INFO.hard.reaction).toBeLessThan(DIFFICULTY_INFO.easy.reaction);
    expect(QUALITY_PRESETS.high.pixelRatio).toBeGreaterThanOrEqual(QUALITY_PRESETS.low.pixelRatio);
    expect(formatTime(125)).toBe('02:05');
  });
});
