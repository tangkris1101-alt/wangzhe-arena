/**
 * Neutral jungle monsters & river bosses.
 *
 * Public entry point: createMonsterModel(type, team) -> AnimatedModel.
 * Models face +Z with their origin on the ground at the centre of the
 * footprint; the renderer owns group.position / group.rotation.
 * (For the sim facing convention — 0 = +X, PI/2 = +Z — use
 *  group.rotation.y = Math.PI / 2 - facing.)
 */
import type { Faction, MonsterType } from '../../sim/types';
import type { AnimatedModel } from './types';
import { createBlueBuffModel } from './monsters/blueBuff';
import { createRedBuffModel } from './monsters/redBuff';
import { createBoarModel } from './monsters/boar';
import { createBeetleModel } from './monsters/beetle';
import { createTyrantModel } from './monsters/tyrant';
import { createOverlordModel } from './monsters/overlord';

export function createMonsterModel(type: MonsterType, team: Faction = 'neutral'): AnimatedModel {
  switch (type) {
    case 'redBuff':
      return createRedBuffModel(team);
    case 'boar':
      return createBoarModel(team);
    case 'beetle':
      return createBeetleModel(team);
    case 'tyrant':
      return createTyrantModel(team);
    case 'overlord':
      return createOverlordModel(team);
    case 'blueBuff':
    default:
      return createBlueBuffModel(team);
  }
}

export const MONSTER_TYPES: MonsterType[] = ['blueBuff', 'redBuff', 'boar', 'beetle', 'tyrant', 'overlord'];
