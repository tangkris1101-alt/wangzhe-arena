import type { Vec2 } from './types';
import {
  BASE_WALL_RADIUS,
  BASE_WALL_THICKNESS,
  CRYSTAL_RADIUS,
  NAV_CELL_SIZE,
  NAV_COLS,
  NAV_ROWS,
  OBSTACLES,
  PLAYABLE_BOUNDS,
  TOWER_DEFS,
  TOWER_RADIUS,
  isInBaseGate,
} from '../data/map';
import { distance } from './math';

interface Blocker {
  id: string;
  pos: Vec2;
  radius: number;
  alive: boolean;
}

const CELL_STRIDE = NAV_COLS;
// Grid clearance must accommodate the largest regular walker (super minions
// have radius 1.05) so that A* waypoints are always collision-free for them.
const CLEARANCE = 1.15;

/**
 * Grid navigation for the 160x160 canyon.
 *
 * The grid is built from the static obstacle field in data/map.ts plus the
 * base walls, towers and crystals. Towers are dynamic blockers: destroy one
 * and the cells around it open up (call `unblockAt`). A* runs on an 8-way grid
 * with corner-cutting protection and the resulting path is string-pulled with
 * line-of-sight checks. Movement collision (`blocked`) uses the exact
 * obstacle circles, not the grid.
 */
export class NavGrid {
  readonly cellSize = NAV_CELL_SIZE;
  readonly cols = NAV_COLS;
  readonly rows = NAV_ROWS;
  readonly originX = -(NAV_COLS * NAV_CELL_SIZE) / 2;
  readonly originZ = -(NAV_ROWS * NAV_CELL_SIZE) / 2;

  private walkable: Uint8Array;
  private blockers: Blocker[] = [];
  private cache = new Map<number, number[]>();

  constructor() {
    this.walkable = new Uint8Array(this.cols * this.rows);
    for (const t of TOWER_DEFS) {
      this.blockers.push({ id: `tower:${t.id}`, pos: { x: t.pos.x, z: t.pos.z }, radius: TOWER_RADIUS, alive: true });
    }
    this.blockers.push({ id: 'crystal:blue', pos: { x: -64, z: 64 }, radius: CRYSTAL_RADIUS, alive: true });
    this.blockers.push({ id: 'crystal:red', pos: { x: 64, z: -64 }, radius: CRYSTAL_RADIUS, alive: true });
    this.rebuild();
  }

  /** Exact collision test for a circle of `radius` at `pos`. */
  blocked(pos: Vec2, radius = 0.8): boolean {
    if (!Number.isFinite(pos.x) || !Number.isFinite(pos.z)) return true;
    if (pos.x < PLAYABLE_BOUNDS.minX + radius || pos.x > PLAYABLE_BOUNDS.maxX - radius) return true;
    if (pos.z < PLAYABLE_BOUNDS.minZ + radius || pos.z > PLAYABLE_BOUNDS.maxZ - radius) return true;
    for (const team of ['blue', 'red'] as const) {
      const cx = team === 'blue' ? -64 : 64;
      const cz = team === 'blue' ? 64 : -64;
      const d = Math.hypot(pos.x - cx, pos.z - cz);
      if (d >= BASE_WALL_RADIUS - BASE_WALL_THICKNESS - radius && d <= BASE_WALL_RADIUS + BASE_WALL_THICKNESS + radius) {
        if (!isInBaseGate(pos, team)) return true;
      }
    }
    for (const o of OBSTACLES) {
      if (!o.blocking) continue;
      if (distance(pos, o.pos) < o.radius + radius) return true;
    }
    for (const b of this.blockers) {
      if (!b.alive) continue;
      if (distance(pos, b.pos) < b.radius + radius) return true;
    }
    return false;
  }

  /**
   * Move a circle from `from` toward `to`, sliding along blocking surfaces
   * instead of stopping dead. A blocked candidate is pushed out along the
   * obstacle normal; the tangential component of the movement is kept, so the
   * unit follows a wall/rim in the direction of input instead of axis-locking.
   * Head-on movement has no tangent component and therefore stops naturally.
   *
   * Short substeps keep the tangent accurate on curved obstacles and prevent
   * tunnelling through the base wall. If `from` is valid, the returned point
   * is guaranteed not to be blocked.
   */
  moveWithSlide(from: Vec2, to: Vec2, radius = 0.8): Vec2 {
    if (
      !Number.isFinite(from.x) ||
      !Number.isFinite(from.z) ||
      !Number.isFinite(to.x) ||
      !Number.isFinite(to.z)
    ) {
      return { x: from.x, z: from.z };
    }
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1e-7) return { x: from.x, z: from.z };
    if (!this.blocked(to, radius)) return { x: to.x, z: to.z };

    const steps = Math.max(1, Math.ceil(dist / 0.12));
    const stepX = dx / steps;
    const stepZ = dz / steps;
    let px = from.x;
    let pz = from.z;

    for (let s = 0; s < steps; s++) {
      let cx = px + stepX;
      let cz = pz + stepZ;
      let resolved = !this.blocked({ x: cx, z: cz }, radius);
      // Resolve the deepest overlapping collider first, then re-check: this
      // handles curved rims and corners without sticking to the first contact.
      for (let attempt = 0; !resolved && attempt < 6; attempt++) {
        const contacts = this.blockingContacts({ x: cx, z: cz }, radius, stepX, stepZ);
        if (contacts.length === 0) {
          resolved = true;
          break;
        }
        let deepest = contacts[0];
        for (const contact of contacts) {
          if (contact.depth > deepest.depth) deepest = contact;
        }
        cx += deepest.nx * (deepest.depth + 1e-4);
        cz += deepest.nz * (deepest.depth + 1e-4);
        resolved = !this.blocked({ x: cx, z: cz }, radius);
      }
      if (!resolved || this.blocked({ x: cx, z: cz }, radius)) break;
      if (Math.hypot(cx - px, cz - pz) < 1e-5) break;
      px = cx;
      pz = cz;
    }

    // Never end a step inside a collider (e.g. if a caller started blocked).
    if (!this.blocked(from, radius) && this.blocked({ x: px, z: pz }, radius)) {
      return { x: from.x, z: from.z };
    }
    return { x: px, z: pz };
  }

  /**
   * Overlapping contacts for a circle at `pos`: each normal points away from
   * the collider into free space, and `depth` is the penetration distance.
   * Mirrors `blocked()` for bounds, both base walls, static obstacles and
   * living dynamic blockers.
   */
  private blockingContacts(
    pos: Vec2,
    radius: number,
    stepX = 0,
    stepZ = 0,
  ): { nx: number; nz: number; depth: number }[] {
    const contacts: { nx: number; nz: number; depth: number }[] = [];
    if (pos.x < PLAYABLE_BOUNDS.minX + radius) {
      contacts.push({ nx: 1, nz: 0, depth: PLAYABLE_BOUNDS.minX + radius - pos.x });
    } else if (pos.x > PLAYABLE_BOUNDS.maxX - radius) {
      contacts.push({ nx: -1, nz: 0, depth: pos.x - (PLAYABLE_BOUNDS.maxX - radius) });
    }
    if (pos.z < PLAYABLE_BOUNDS.minZ + radius) {
      contacts.push({ nx: 0, nz: 1, depth: PLAYABLE_BOUNDS.minZ + radius - pos.z });
    } else if (pos.z > PLAYABLE_BOUNDS.maxZ - radius) {
      contacts.push({ nx: 0, nz: -1, depth: pos.z - (PLAYABLE_BOUNDS.maxZ - radius) });
    }

    for (const team of ['blue', 'red'] as const) {
      const cx = team === 'blue' ? -64 : 64;
      const cz = team === 'blue' ? 64 : -64;
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const d = Math.hypot(dx, dz);
      const inner = BASE_WALL_RADIUS - BASE_WALL_THICKNESS - radius;
      const outer = BASE_WALL_RADIUS + BASE_WALL_THICKNESS + radius;
      if (d >= inner && d <= outer && !isInBaseGate(pos, team)) {
        if (d > 1e-6) {
          // Push to the nearer rim: outward from the outer half, inward from
          // the inner half. Either way the tangential motion is preserved.
          if (d >= BASE_WALL_RADIUS) {
            contacts.push({ nx: dx / d, nz: dz / d, depth: outer - d });
          } else {
            contacts.push({ nx: -dx / d, nz: -dz / d, depth: d - inner });
          }
        } else {
          contacts.push({ nx: 1, nz: 0, depth: outer });
        }
      }
    }

    const addCircle = (cx: number, cz: number, collisionRadius: number): void => {
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const d = Math.hypot(dx, dz);
      if (d >= collisionRadius) return;
      if (d > 1e-6) {
        contacts.push({ nx: dx / d, nz: dz / d, depth: collisionRadius - d });
      } else {
        const len = Math.hypot(stepX, stepZ);
        contacts.push({
          nx: len > 1e-6 ? -stepX / len : 1,
          nz: len > 1e-6 ? -stepZ / len : 0,
          depth: collisionRadius,
        });
      }
    };
    for (const o of OBSTACLES) {
      if (!o.blocking) continue;
      addCircle(o.pos.x, o.pos.z, o.radius + radius);
    }
    for (const b of this.blockers) {
      if (!b.alive) continue;
      addCircle(b.pos.x, b.pos.z, b.radius + radius);
    }
    return contacts;
  }

  /** Grid variant used while building the static walkability bitmap. */
  private blockedForGrid(pos: Vec2): boolean {
    if (pos.x < PLAYABLE_BOUNDS.minX + CLEARANCE || pos.x > PLAYABLE_BOUNDS.maxX - CLEARANCE) return true;
    if (pos.z < PLAYABLE_BOUNDS.minZ + CLEARANCE || pos.z > PLAYABLE_BOUNDS.maxZ - CLEARANCE) return true;
    for (const team of ['blue', 'red'] as const) {
      const cx = team === 'blue' ? -64 : 64;
      const cz = team === 'blue' ? 64 : -64;
      const d = Math.hypot(pos.x - cx, pos.z - cz);
      if (
        d >= BASE_WALL_RADIUS - BASE_WALL_THICKNESS - CLEARANCE &&
        d <= BASE_WALL_RADIUS + BASE_WALL_THICKNESS + CLEARANCE
      ) {
        if (!isInBaseGate(pos, team)) return true;
      }
    }
    for (const o of OBSTACLES) {
      if (!o.blocking) continue;
      if (distance(pos, o.pos) < o.radius + CLEARANCE) return true;
    }
    for (const b of this.blockers) {
      if (!b.alive) continue;
      if (distance(pos, b.pos) < b.radius + CLEARANCE) return true;
    }
    return false;
  }

  private rebuild(): void {
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const p = this.cellCenter(c, r);
        this.walkable[r * CELL_STRIDE + c] = this.blockedForGrid(p) ? 0 : 1;
      }
    }
    this.cache.clear();
  }

  cellCenter(c: number, r: number): Vec2 {
    return { x: this.originX + (c + 0.5) * this.cellSize, z: this.originZ + (r + 0.5) * this.cellSize };
  }

  worldToCell(pos: Vec2): { c: number; r: number } {
    return {
      c: Math.max(0, Math.min(this.cols - 1, Math.floor((pos.x - this.originX) / this.cellSize))),
      r: Math.max(0, Math.min(this.rows - 1, Math.floor((pos.z - this.originZ) / this.cellSize))),
    };
  }

  private cellWalkable(c: number, r: number): boolean {
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return false;
    return this.walkable[r * CELL_STRIDE + c] === 1;
  }

  /** Remove a dynamic blocker near `pos` (destroyed tower). Rebuilds the grid. */
  unblockAt(pos: Vec2, tolerance = 0.75): void {
    let changed = false;
    for (const b of this.blockers) {
      if (b.alive && distance(b.pos, pos) <= tolerance) {
        b.alive = false;
        changed = true;
      }
    }
    if (changed) this.rebuild();
  }

  private nearestWalkableCell(c: number, r: number, maxRing = 20): { c: number; r: number } | null {
    if (this.cellWalkable(c, r)) return { c, r };
    for (let ring = 1; ring <= maxRing; ring++) {
      for (let dr = -ring; dr <= ring; dr++) {
        for (let dc = -ring; dc <= ring; dc++) {
          if (Math.abs(dr) !== ring && Math.abs(dc) !== ring) continue;
          const nc = c + dc;
          const nr = r + dr;
          if (this.cellWalkable(nc, nr)) return { c: nc, r: nr };
        }
      }
    }
    return null;
  }

  /** Nearest non-colliding world position for a circle of `radius`. */
  nearestWalkable(pos: Vec2, radius = 0.8): Vec2 {
    if (!this.blocked(pos, radius)) return { x: pos.x, z: pos.z };
    for (let ring = 1; ring <= 14; ring++) {
      const steps = Math.max(8, ring * 8);
      for (let i = 0; i < steps; i++) {
        const angle = (i / steps) * Math.PI * 2;
        const d = ring * 0.75;
        const p = { x: pos.x + Math.cos(angle) * d, z: pos.z + Math.sin(angle) * d };
        if (!this.blocked(p, radius)) return p;
      }
    }
    return { x: pos.x, z: pos.z };
  }

  hasLineOfSight(a: Vec2, b: Vec2, radius = 0.6): boolean {
    const d = distance(a, b);
    if (d < 1e-6) return true;
    const steps = Math.max(1, Math.ceil(d / 0.35));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const p = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
      if (this.blocked(p, radius)) return false;
    }
    return true;
  }

  /**
   * A* path from `from` to `to`. Returns world-space waypoints excluding the
   * starting position. The final waypoint is the exact target when walkable,
   * otherwise the nearest walkable position to it.
   */
  findPath(from: Vec2, to: Vec2, radius = 0.8): Vec2[] {
    const goalWorld = this.nearestWalkable(to, radius);
    if (distance(from, goalWorld) < 0.25) return [];
    if (this.hasLineOfSight(from, goalWorld, Math.max(0.45, radius * 0.8))) return [goalWorld];

    const sc = this.worldToCell(from);
    const gc = this.worldToCell(goalWorld);
    const startCell = this.nearestWalkableCell(sc.c, sc.r);
    const goalCell = this.nearestWalkableCell(gc.c, gc.r);
    if (!startCell || !goalCell) return [goalWorld];
    const startIdx = startCell.r * CELL_STRIDE + startCell.c;
    const goalIdx = goalCell.r * CELL_STRIDE + goalCell.c;
    const cacheKey = startIdx * 100000 + goalIdx;
    let cellPath: number[] | undefined = this.cache.get(cacheKey);
    if (!cellPath) {
      const found = this.astar(startIdx, goalIdx);
      if (found) {
        cellPath = found;
        if (this.cache.size > 160) this.cache.clear();
        this.cache.set(cacheKey, found);
      }
    }
    if (!cellPath || cellPath.length === 0) {
      if (this.hasLineOfSight(from, goalWorld, Math.max(0.45, radius * 0.8))) return [goalWorld];
      return [goalWorld];
    }

    // Convert cells to world points and append the exact goal.
    const raw: Vec2[] = [];
    for (const idx of cellPath) {
      const c = idx % CELL_STRIDE;
      const r = Math.floor(idx / CELL_STRIDE);
      raw.push(this.cellCenter(c, r));
    }
    // Drop cell centers that equal the goal cell; replace with exact goal.
    if (raw.length > 0) raw.pop();
    raw.push(goalWorld);

    // String pulling with line of sight (more conservative radius to account
    // for the grid's clearance).
    const smoothRadius = Math.max(0.45, radius * 0.9);
    const out: Vec2[] = [];
    let anchor = from;
    let i = 0;
    while (i < raw.length) {
      let far = i;
      for (let j = raw.length - 1; j > i; j--) {
        if (this.hasLineOfSight(anchor, raw[j], smoothRadius)) {
          far = j;
          break;
        }
      }
      out.push(raw[far]);
      anchor = raw[far];
      i = far + 1;
    }
    return out;
  }

  private astar(startIdx: number, goalIdx: number): number[] | null {
    if (startIdx === goalIdx) return [startIdx];
    const total = this.cols * this.rows;
    const gScore = new Float32Array(total);
    gScore.fill(Infinity);
    const fScore = new Float32Array(total);
    fScore.fill(Infinity);
    const cameFrom = new Int32Array(total);
    cameFrom.fill(-1);
    const closed = new Uint8Array(total);
    const inOpen = new Uint8Array(total);
    const heap: number[] = [];
    const heapF: number[] = [];

    const push = (idx: number, f: number): void => {
      heap.push(idx);
      heapF.push(f);
      inOpen[idx] = 1;
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heapF[p] <= heapF[i]) break;
        const ti = heap[i];
        heap[i] = heap[p];
        heap[p] = ti;
        const tf = heapF[i];
        heapF[i] = heapF[p];
        heapF[p] = tf;
        i = p;
      }
    };
    const pop = (): number => {
      const top = heap[0];
      const lastIdx = heap.pop() as number;
      const lastF = heapF.pop() as number;
      if (heap.length > 0) {
        heap[0] = lastIdx;
        heapF[0] = lastF;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1;
          const r = l + 1;
          let small = i;
          if (l < heap.length && heapF[l] < heapF[small]) small = l;
          if (r < heap.length && heapF[r] < heapF[small]) small = r;
          if (small === i) break;
          const ti = heap[i];
          heap[i] = heap[small];
          heap[small] = ti;
          const tf = heapF[i];
          heapF[i] = heapF[small];
          heapF[small] = tf;
          i = small;
        }
      }
      return top;
    };

    const gc = goalIdx % CELL_STRIDE;
    const gr = Math.floor(goalIdx / CELL_STRIDE);
    const heuristic = (idx: number): number => {
      const c = idx % CELL_STRIDE;
      const r = Math.floor(idx / CELL_STRIDE);
      const dx = Math.abs(c - gc);
      const dz = Math.abs(r - gr);
      return dx + dz + (Math.SQRT2 - 2) * Math.min(dx, dz);
    };

    gScore[startIdx] = 0;
    fScore[startIdx] = heuristic(startIdx);
    push(startIdx, fScore[startIdx]);
    const dirs = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, Math.SQRT2],
      [1, -1, Math.SQRT2],
      [-1, 1, Math.SQRT2],
      [-1, -1, Math.SQRT2],
    ];
    let guard = 0;
    while (heap.length > 0 && guard++ < 20000) {
      const cur = pop();
      if (closed[cur]) continue;
      closed[cur] = 1;
      inOpen[cur] = 0;
      if (cur === goalIdx) {
        const path: number[] = [];
        let node = cur;
        while (node !== -1) {
          path.push(node);
          node = cameFrom[node];
        }
        path.reverse();
        return path;
      }
      const cc = cur % CELL_STRIDE;
      const cr = Math.floor(cur / CELL_STRIDE);
      for (const [dc, dr, cost] of dirs) {
        const nc = cc + dc;
        const nr = cr + dr;
        if (!this.cellWalkable(nc, nr)) continue;
        if (dc !== 0 && dr !== 0) {
          // No corner cutting: both orthogonals must be walkable.
          if (!this.cellWalkable(cc + dc, cr) || !this.cellWalkable(cc, cr + dr)) continue;
        }
        const ni = nr * CELL_STRIDE + nc;
        if (closed[ni]) continue;
        const tentative = gScore[cur] + cost;
        if (tentative < gScore[ni] - 1e-9) {
          cameFrom[ni] = cur;
          gScore[ni] = tentative;
          fScore[ni] = tentative + heuristic(ni);
          push(ni, fScore[ni]);
        }
      }
    }
    return null;
  }
}
