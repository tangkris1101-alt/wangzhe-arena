import type {
  BaseDef,
  CampDef,
  Faction,
  Lane,
  LaneDef,
  MapObstacle,
  Role,
  Team,
  TowerDef,
  Vec2,
} from '../sim/types';
import { distance, distToPolyline, distToSegment } from '../sim/math';
import { mulberry32 } from '../sim/rng';

/**
 * 王者峡谷 · 重燃 — 160 x 160 对战地图。
 *
 * Coordinate convention: x grows east, z grows south. Blue base is south-west
 * (-64, 64), red base is north-east (64, -64). The river runs from north-west
 * (-64, -64) to south-east (64, 64); the mid lane runs from south-west to
 * north-east and crosses the river at the origin.
 *
 * This file is the single source of truth for both the simulation (nav grid,
 * tower/camp placement) and the renderer (terrain, props, bases).
 */

export const MAP_BOUNDS = { minX: -78, maxX: 78, minZ: -78, maxZ: 78 };
export const PLAYABLE_BOUNDS = { minX: -75, maxX: 75, minZ: -75, maxZ: 75 };
export const MAP_SIZE = 160;
export const LANE_WIDTH = 6.4;
export const RIVER_WIDTH = 9.5;
export const BASE_WALL_RADIUS = 12.5;
export const BASE_WALL_THICKNESS = 1.6;
export const BASE_GATE_HALF_ANGLE = 0.32;
export const TOWER_RADIUS = 1.75;
export const CRYSTAL_RADIUS = 2.4;
export const BOSS_PIT_RADIUS = 8.5;
export const NAV_CELL_SIZE = 2;
export const NAV_COLS = 78;
export const NAV_ROWS = 78;

export const BLUE_BASE: Vec2 = { x: -64, z: 64 };
export const RED_BASE: Vec2 = { x: 64, z: -64 };

export const LANES: Record<Lane, LaneDef> = {
  top: {
    id: 'top',
    name: '对抗路',
    short: '上路',
    color: '#e8a15c',
    path: [
      { x: -64, z: 64 },
      { x: -64, z: 48 },
      { x: -64, z: 0 },
      { x: -64, z: -64 },
      { x: 0, z: -64 },
      { x: 48, z: -64 },
      { x: 64, z: -64 },
    ],
  },
  mid: {
    id: 'mid',
    name: '中路',
    short: '中路',
    color: '#b18cff',
    path: [
      { x: -64, z: 64 },
      { x: -52, z: 52 },
      { x: -32, z: 32 },
      { x: 0, z: 0 },
      { x: 32, z: -32 },
      { x: 52, z: -52 },
      { x: 64, z: -64 },
    ],
  },
  bottom: {
    id: 'bottom',
    name: '发育路',
    short: '下路',
    color: '#ffcf6b',
    path: [
      { x: -64, z: 64 },
      { x: -48, z: 64 },
      { x: 0, z: 64 },
      { x: 64, z: 64 },
      { x: 64, z: 0 },
      { x: 64, z: -48 },
      { x: 64, z: -64 },
    ],
  },
};

export const RIVER_PATH: Vec2[] = [
  { x: -76, z: -76 },
  { x: -38, z: -38 },
  { x: 0, z: 0 },
  { x: 38, z: 38 },
  { x: 76, z: 76 },
];

export const BASES: Record<Team, BaseDef> = {
  blue: {
    team: 'blue',
    center: BLUE_BASE,
    radius: BASE_WALL_RADIUS,
    gates: [-Math.PI / 2, -Math.PI / 4, 0],
    spawnPoints: [
      { x: -70, z: 57.5 },
      { x: -64, z: 56.5 },
      { x: -58, z: 57.5 },
      { x: -70, z: 65.5 },
      { x: -58, z: 65.5 },
    ],
  },
  red: {
    team: 'red',
    center: RED_BASE,
    radius: BASE_WALL_RADIUS,
    gates: [Math.PI, (Math.PI * 3) / 4, Math.PI / 2],
    spawnPoints: [
      { x: 70, z: -57.5 },
      { x: 64, z: -56.5 },
      { x: 58, z: -57.5 },
      { x: 70, z: -65.5 },
      { x: 58, z: -65.5 },
    ],
  },
};

export const TOWER_DEFS: TowerDef[] = [
  // Blue — top lane (outer -> inner -> high ground)
  { id: 'blue-top-1', team: 'blue', lane: 'top', tier: 1, order: 1, pos: { x: -64, z: -16 } },
  { id: 'blue-top-2', team: 'blue', lane: 'top', tier: 2, order: 2, pos: { x: -64, z: 16 } },
  { id: 'blue-top-3', team: 'blue', lane: 'top', tier: 3, order: 3, pos: { x: -64, z: 44 } },
  // Blue — mid lane
  { id: 'blue-mid-1', team: 'blue', lane: 'mid', tier: 1, order: 1, pos: { x: -10, z: 10 } },
  { id: 'blue-mid-2', team: 'blue', lane: 'mid', tier: 2, order: 2, pos: { x: -30, z: 30 } },
  { id: 'blue-mid-3', team: 'blue', lane: 'mid', tier: 3, order: 3, pos: { x: -50, z: 50 } },
  // Blue — bottom lane
  { id: 'blue-bottom-1', team: 'blue', lane: 'bottom', tier: 1, order: 1, pos: { x: 16, z: 64 } },
  { id: 'blue-bottom-2', team: 'blue', lane: 'bottom', tier: 2, order: 2, pos: { x: -16, z: 64 } },
  { id: 'blue-bottom-3', team: 'blue', lane: 'bottom', tier: 3, order: 3, pos: { x: -44, z: 64 } },
  // Red — top lane
  { id: 'red-top-1', team: 'red', lane: 'top', tier: 1, order: 1, pos: { x: -16, z: -64 } },
  { id: 'red-top-2', team: 'red', lane: 'top', tier: 2, order: 2, pos: { x: 16, z: -64 } },
  { id: 'red-top-3', team: 'red', lane: 'top', tier: 3, order: 3, pos: { x: 44, z: -64 } },
  // Red — mid lane
  { id: 'red-mid-1', team: 'red', lane: 'mid', tier: 1, order: 1, pos: { x: 10, z: -10 } },
  { id: 'red-mid-2', team: 'red', lane: 'mid', tier: 2, order: 2, pos: { x: 30, z: -30 } },
  { id: 'red-mid-3', team: 'red', lane: 'mid', tier: 3, order: 3, pos: { x: 50, z: -50 } },
  // Red — bottom lane
  { id: 'red-bottom-1', team: 'red', lane: 'bottom', tier: 1, order: 1, pos: { x: 64, z: 16 } },
  { id: 'red-bottom-2', team: 'red', lane: 'bottom', tier: 2, order: 2, pos: { x: 64, z: -16 } },
  { id: 'red-bottom-3', team: 'red', lane: 'bottom', tier: 3, order: 3, pos: { x: 64, z: -44 } },
];

export const CAMP_DEFS: CampDef[] = [
  // Blue side upper jungle (between top lane and mid lane)
  { id: 'blue-blueBuff', type: 'blueBuff', team: 'blue', pos: { x: -44, z: 0 }, respawn: 90, firstSpawn: 20, isBoss: false },
  { id: 'blue-boar', type: 'boar', team: 'blue', pos: { x: -34, z: -22 }, respawn: 65, firstSpawn: 20, isBoss: false },
  // Blue side lower jungle (between mid lane and bottom lane)
  { id: 'blue-redBuff', type: 'redBuff', team: 'blue', pos: { x: 0, z: 44 }, respawn: 90, firstSpawn: 20, isBoss: false },
  { id: 'blue-beetle', type: 'beetle', team: 'blue', pos: { x: 22, z: 34 }, respawn: 65, firstSpawn: 20, isBoss: false },
  // Red side upper jungle
  { id: 'red-redBuff', type: 'redBuff', team: 'red', pos: { x: 0, z: -44 }, respawn: 90, firstSpawn: 20, isBoss: false },
  { id: 'red-beetle', type: 'beetle', team: 'red', pos: { x: -22, z: -34 }, respawn: 65, firstSpawn: 20, isBoss: false },
  // Red side lower jungle
  { id: 'red-blueBuff', type: 'blueBuff', team: 'red', pos: { x: 44, z: 0 }, respawn: 90, firstSpawn: 20, isBoss: false },
  { id: 'red-boar', type: 'boar', team: 'red', pos: { x: 34, z: 22 }, respawn: 65, firstSpawn: 20, isBoss: false },
  // River bosses
  { id: 'overlord', type: 'overlord', team: 'neutral', pos: { x: -38, z: -38 }, respawn: 120, firstSpawn: 60, isBoss: true },
  { id: 'tyrant', type: 'tyrant', team: 'neutral', pos: { x: 38, z: 38 }, respawn: 120, firstSpawn: 60, isBoss: true },
];

export const BOSS_PITS: { id: 'tyrant' | 'overlord'; name: string; pos: Vec2; radius: number }[] = [
  { id: 'overlord', name: '主宰', pos: { x: -38, z: -38 }, radius: BOSS_PIT_RADIUS },
  { id: 'tyrant', name: '暴君', pos: { x: 38, z: 38 }, radius: BOSS_PIT_RADIUS },
];

export const RIVER_SPIRIT_POS: Vec2 = { x: 0, z: 0 };

export function getBase(team: Team): BaseDef {
  return BASES[team];
}

export function getSpawnPoint(team: Team, slot: number): Vec2 {
  const points = BASES[team].spawnPoints;
  return { ...points[Math.abs(slot) % points.length] };
}

export function getLanePath(lane: Lane, team: Team): Vec2[] {
  const path = LANES[lane].path;
  return team === 'blue' ? path.map((p) => ({ ...p })) : path.slice().reverse().map((p) => ({ ...p }));
}

export function getLaneForRole(role: Role): Lane {
  if (role === 'top') return 'top';
  if (role === 'mid' || role === 'jungle') return 'mid';
  return 'bottom';
}

export function getTowerDefs(team: Team, lane?: Lane): TowerDef[] {
  return TOWER_DEFS.filter((t) => t.team === team && (!lane || t.lane === lane));
}

export function getCampDefs(team?: Team): CampDef[] {
  return CAMP_DEFS.filter((c) => !team || c.team === team);
}

export function getBossDef(id: 'tyrant' | 'overlord'): CampDef {
  return CAMP_DEFS.find((c) => c.id === id)!;
}

export function isInsideBase(pos: Vec2, team: Team, margin = 0): boolean {
  return distance(pos, BASES[team].center) <= BASES[team].radius + margin;
}

export function isInBaseGate(pos: Vec2, team: Team): boolean {
  const base = BASES[team];
  const dx = pos.x - base.center.x;
  const dz = pos.z - base.center.z;
  const angle = Math.atan2(dz, dx);
  for (const gate of base.gates) {
    let diff = Math.abs(angle - gate);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    if (diff <= BASE_GATE_HALF_ANGLE) return true;
  }
  return false;
}

/** True if a point lies on the base wall ring (not in a gate). */
export function isOnBaseWall(pos: Vec2, team: Team): boolean {
  const d = distance(pos, BASES[team].center);
  if (d < BASE_WALL_RADIUS - BASE_WALL_THICKNESS || d > BASE_WALL_RADIUS + BASE_WALL_THICKNESS) return false;
  return !isInBaseGate(pos, team);
}

export function isInRiver(pos: Vec2, margin = 0): boolean {
  return distToPolyline(pos, RIVER_PATH) <= RIVER_WIDTH / 2 + margin;
}

export function isInBossPit(pos: Vec2, margin = 0): boolean {
  return BOSS_PITS.some((pit) => distance(pos, pit.pos) <= pit.radius + margin);
}

export function laneDistance(pos: Vec2, lane: Lane): number {
  return distToPolyline(pos, LANES[lane].path);
}

export function nearestLane(pos: Vec2): Lane {
  let best: Lane = 'mid';
  let bestDist = Infinity;
  for (const lane of ['top', 'mid', 'bottom'] as Lane[]) {
    const d = laneDistance(pos, lane);
    if (d < bestDist) {
      bestDist = d;
      best = lane;
    }
  }
  return best;
}

/**
 * Deterministic obstacle field. Trees/rocks are rejected from lanes, river,
 * bases, camps, towers and boss pits so the map stays readable and bots can
 * path around them. The renderer places the matching 3D props from this list.
 */
function generateObstacles(): MapObstacle[] {
  const rng = mulberry32(0x0a11ce);
  const obstacles: MapObstacle[] = [];
  const lanes = Object.values(LANES).map((l) => l.path);
  const towers = TOWER_DEFS.map((t) => t.pos);
  const camps = CAMP_DEFS.map((c) => c.pos);
  const bases = [BLUE_BASE, RED_BASE];
  const bosses = BOSS_PITS.map((b) => b.pos);

  const isClear = (p: Vec2, radius: number, laneClearance: number, riverClearance: number): boolean => {
    if (p.x < PLAYABLE_BOUNDS.minX + 3 || p.x > PLAYABLE_BOUNDS.maxX - 3) return false;
    if (p.z < PLAYABLE_BOUNDS.minZ + 3 || p.z > PLAYABLE_BOUNDS.maxZ - 3) return false;
    for (const path of lanes) {
      if (distToPolyline(p, path) < laneClearance + radius) return false;
    }
    if (distToPolyline(p, RIVER_PATH) < riverClearance + radius) return false;
    for (const b of bases) {
      if (distance(p, b) < 16 + radius) return false;
    }
    for (const c of camps) {
      if (distance(p, c) < 5.5 + radius) return false;
    }
    for (const t of towers) {
      if (distance(p, t) < 4.2 + radius) return false;
    }
    for (const b of bosses) {
      if (distance(p, b) < BOSS_PIT_RADIUS + 2.5 + radius) return false;
    }
    for (const o of obstacles) {
      if (distance(p, o.pos) < o.radius + radius + 1.6) return false;
    }
    return true;
  };

  // Hand-placed jungle rocks create recognisable walls around camps.
  const handPlaced: { kind: 'rock' | 'ruin'; pos: Vec2; radius: number; scale: number }[] = [
    { kind: 'rock', pos: { x: -52, z: -8 }, radius: 1.8, scale: 1.2 },
    { kind: 'rock', pos: { x: -24, z: -48 }, radius: 1.7, scale: 1.1 },
    { kind: 'rock', pos: { x: 8, z: 52 }, radius: 1.9, scale: 1.25 },
    { kind: 'rock', pos: { x: 48, z: 24 }, radius: 1.7, scale: 1.1 },
    { kind: 'rock', pos: { x: 52, z: -8 }, radius: 1.8, scale: 1.2 },
    { kind: 'rock', pos: { x: 24, z: 48 }, radius: 1.7, scale: 1.1 },
    { kind: 'rock', pos: { x: -8, z: -52 }, radius: 1.9, scale: 1.25 },
    { kind: 'rock', pos: { x: -48, z: -24 }, radius: 1.7, scale: 1.1 },
    { kind: 'ruin', pos: { x: -54, z: 30 }, radius: 1.2, scale: 1.0 },
    { kind: 'ruin', pos: { x: 30, z: -54 }, radius: 1.2, scale: 1.0 },
    { kind: 'ruin', pos: { x: 54, z: -30 }, radius: 1.2, scale: 1.0 },
    { kind: 'ruin', pos: { x: -30, z: 54 }, radius: 1.2, scale: 1.0 },
  ];
  for (let i = 0; i < handPlaced.length; i++) {
    const h = handPlaced[i];
    if (isClear(h.pos, h.radius, 4.6, 3.2)) {
      obstacles.push({
        id: `hand-${i}`,
        kind: h.kind,
        pos: h.pos,
        radius: h.radius,
        scale: h.scale,
        variant: i % 4,
        blocking: true,
      });
    }
  }

  // Trees: dense along the outer rim and scattered through the jungle.
  let attempts = 0;
  let treeCount = 0;
  while (treeCount < 74 && attempts < 4000) {
    attempts++;
    const p = { x: rng() * 150 - 75, z: rng() * 150 - 75 };
    const edge = Math.min(75 - Math.abs(p.x), 75 - Math.abs(p.z));
    const nearEdge = edge < 9;
    const radius = nearEdge ? 1.25 : 1.05;
    if (!isClear(p, radius, nearEdge ? 4.2 : 5.2, 4.0)) continue;
    obstacles.push({
      id: `tree-${treeCount}`,
      kind: 'tree',
      pos: p,
      radius,
      scale: 0.85 + rng() * 0.55,
      variant: Math.floor(rng() * 5),
      blocking: true,
    });
    treeCount++;
  }

  // Rocks scattered through the jungle.
  let rockCount = 0;
  attempts = 0;
  while (rockCount < 30 && attempts < 3000) {
    attempts++;
    const p = { x: rng() * 146 - 73, z: rng() * 146 - 73 };
    const radius = 1.1 + rng() * 0.8;
    if (!isClear(p, radius, 4.8, 3.6)) continue;
    obstacles.push({
      id: `rock-${rockCount}`,
      kind: 'rock',
      pos: p,
      radius,
      scale: 0.8 + rng() * 0.8,
      variant: Math.floor(rng() * 4),
      blocking: true,
    });
    rockCount++;
  }

  return obstacles;
}

export const OBSTACLES: MapObstacle[] = generateObstacles();

/** Decorative trees outside the playable area (no collision, renderer only). */
export function getBorderTrees(): { pos: Vec2; scale: number; variant: number }[] {
  const rng = mulberry32(0xb0de2);
  const result: { pos: Vec2; scale: number; variant: number }[] = [];
  for (let i = 0; i < 90; i++) {
    const side = i % 4;
    const t = rng() * 156 - 78;
    const offset = 80 + rng() * 10;
    let pos: Vec2;
    if (side === 0) pos = { x: t, z: -offset };
    else if (side === 1) pos = { x: offset, z: t };
    else if (side === 2) pos = { x: t, z: offset };
    else pos = { x: -offset, z: t };
    result.push({ pos, scale: 1.1 + rng() * 0.9, variant: Math.floor(rng() * 5) });
  }
  return result;
}

export const MAP_META = {
  name: '王者峡谷',
  size: MAP_SIZE,
  blueBase: BLUE_BASE,
  redBase: RED_BASE,
  lanes: LANES,
  river: RIVER_PATH,
  bosses: BOSS_PITS,
  towers: TOWER_DEFS,
  camps: CAMP_DEFS,
  obstacles: OBSTACLES,
} as const;

export function isObstacleBlocking(pos: Vec2, radius = 0): boolean {
  for (const o of OBSTACLES) {
    if (!o.blocking) continue;
    if (distance(pos, o.pos) < o.radius + radius) return true;
  }
  return false;
}

export function isTowerBlocking(pos: Vec2, radius = 0): boolean {
  for (const t of TOWER_DEFS) {
    if (distance(pos, t.pos) < TOWER_RADIUS + radius) return true;
  }
  return false;
}

export function isCrystalBlocking(pos: Vec2, radius = 0): boolean {
  return distance(pos, BLUE_BASE) < CRYSTAL_RADIUS + radius || distance(pos, RED_BASE) < CRYSTAL_RADIUS + radius;
}

export function isBaseWallBlocking(pos: Vec2, radius = 0): boolean {
  for (const team of ['blue', 'red'] as Team[]) {
    const d = distance(pos, BASES[team].center);
    if (d >= BASE_WALL_RADIUS - BASE_WALL_THICKNESS - radius && d <= BASE_WALL_RADIUS + BASE_WALL_THICKNESS + radius) {
      if (!isInBaseGate(pos, team)) return true;
    }
  }
  return false;
}

export function isBlockedForMovement(pos: Vec2, radius = 0): boolean {
  if (pos.x < PLAYABLE_BOUNDS.minX + radius || pos.x > PLAYABLE_BOUNDS.maxX - radius) return true;
  if (pos.z < PLAYABLE_BOUNDS.minZ + radius || pos.z > PLAYABLE_BOUNDS.maxZ - radius) return true;
  return (
    isBaseWallBlocking(pos, radius) ||
    isObstacleBlocking(pos, radius) ||
    isTowerBlocking(pos, radius) ||
    isCrystalBlocking(pos, radius)
  );
}

export function nearestWalkable(pos: Vec2, radius = 0.8): Vec2 {
  if (!isBlockedForMovement(pos, radius)) return { ...pos };
  for (let ring = 1; ring <= 12; ring++) {
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2;
      const candidate = { x: pos.x + Math.cos(angle) * ring, z: pos.z + Math.sin(angle) * ring };
      if (!isBlockedForMovement(candidate, radius)) return candidate;
    }
  }
  return { ...pos };
}

export function getLaneSpawnPoint(lane: Lane, team: Team): Vec2 {
  const path = getLanePath(lane, team);
  return { ...path[1] };
}

export function getLaneWaypoints(lane: Lane, team: Team): Vec2[] {
  const path = getLanePath(lane, team);
  return path.slice(1).map((p) => ({ ...p }));
}

export function getTowerDefById(id: string): TowerDef | undefined {
  return TOWER_DEFS.find((t) => t.id === id);
}

export function getCampDefById(id: string): CampDef | undefined {
  return CAMP_DEFS.find((c) => c.id === id);
}

export function getTeamOfFaction(faction: Faction): Team | null {
  return faction === 'neutral' ? null : faction;
}

export function isEnemyTeam(a: Faction, b: Faction): boolean {
  if (a === 'neutral' || b === 'neutral') return a !== b;
  return a !== b;
}

export function isAllyTeam(a: Faction, b: Faction): boolean {
  return a !== 'neutral' && a === b;
}

export function getDistanceToBase(pos: Vec2, team: Team): number {
  return distance(pos, BASES[team].center);
}

export function getBaseGatePoints(team: Team): Vec2[] {
  const base = BASES[team];
  return base.gates.map((angle) => ({
    x: base.center.x + Math.cos(angle) * base.radius,
    z: base.center.z + Math.sin(angle) * base.radius,
  }));
}

export function getRiverBossPit(id: 'tyrant' | 'overlord'): { pos: Vec2; radius: number } {
  const pit = BOSS_PITS.find((p) => p.id === id)!;
  return { pos: pit.pos, radius: pit.radius };
}

export function getTowerLanePath(lane: Lane, team: Team): Vec2[] {
  return getLanePath(lane, team);
}

export function getCampLane(camp: CampDef): Lane {
  if (camp.isBoss) return 'mid';
  return nearestLane(camp.pos);
}

export function getObstacleById(id: string): MapObstacle | undefined {
  return OBSTACLES.find((o) => o.id === id);
}

export function getTowerDefsByLane(lane: Lane): TowerDef[] {
  return TOWER_DEFS.filter((t) => t.lane === lane);
}

export function getBaseWallSegments(team: Team): { from: Vec2; to: Vec2 }[] {
  const base = BASES[team];
  const gates = base.gates.slice().sort((a, b) => a - b);
  const segments: { from: Vec2; to: Vec2 }[] = [];
  const half = BASE_GATE_HALF_ANGLE;
  for (let i = 0; i < gates.length; i++) {
    const start = gates[i] + half;
    const end = (i + 1 < gates.length ? gates[i + 1] : gates[0] + Math.PI * 2) - half;
    if (end > start + 0.02) {
      segments.push({
        from: { x: base.center.x + Math.cos(start) * base.radius, z: base.center.z + Math.sin(start) * base.radius },
        to: { x: base.center.x + Math.cos(end) * base.radius, z: base.center.z + Math.sin(end) * base.radius },
      });
    }
  }
  return segments;
}

export function getMapSummary() {
  return {
    bounds: MAP_BOUNDS,
    playable: PLAYABLE_BOUNDS,
    lanes: Object.values(LANES).map((l) => ({ id: l.id, name: l.name, points: l.path.length })),
    towers: TOWER_DEFS.length,
    camps: CAMP_DEFS.length,
    obstacles: OBSTACLES.length,
    river: RIVER_PATH,
    bosses: BOSS_PITS,
  };
}

// Keep tree-shaking from dropping helpers used by tests/tools.
export const MAP_DEBUG = {
  distToSegment,
  getLaneSpawnPoint,
};
