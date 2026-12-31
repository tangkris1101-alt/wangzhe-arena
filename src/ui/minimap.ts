import {
  BLUE_BASE,
  BOSS_PITS,
  CAMP_DEFS,
  LANES,
  MAP_BOUNDS,
  RED_BASE,
  RIVER_PATH,
  RIVER_WIDTH,
  LANE_WIDTH,
  BASE_WALL_RADIUS,
  TOWER_DEFS,
} from '../game/data/map';
import type { MinimapUnit, PingKind, Team, TowerSnapshot } from '../game/sim/types';
import type { MinimapData, MinimapDataObject, MinimapViewport } from './types';
import { HERO_PORTRAITS } from './art';

interface NormalizedMinimap {
  units: MinimapUnit[];
  towers?: TowerSnapshot[];
  bosses?: { tyrant: { alive: boolean }; overlord: { alive: boolean } };
  viewport?: MinimapViewport;
}

const TEAM_COLOR: Record<string, string> = { blue: '#4f9bff', red: '#ff6262' };
const TEAM_LIGHT: Record<string, string> = { blue: '#b7e4ff', red: '#ffc2b3' };
const PING_LIFETIME = 2600;
const PING_COLORS: Record<PingKind, string> = {
  attack: '#ff8a5c',
  retreat: '#7fe7ff',
  help: '#9be8a8',
  onMyWay: '#ffd77a',
};

function normalizeMinimap(data: MinimapData): NormalizedMinimap {
  if (Array.isArray(data)) return { units: data };
  if (data && typeof data === 'object') {
    if ('minimap' in data && Array.isArray((data as { minimap?: unknown }).minimap)) {
      const snap = data as unknown as { minimap: MinimapUnit[]; towers?: TowerSnapshot[]; bosses?: NormalizedMinimap['bosses'] };
      return { units: snap.minimap, towers: snap.towers, bosses: snap.bosses };
    }
    const obj = data as MinimapDataObject;
    return { units: Array.isArray(obj.units) ? obj.units : [], towers: obj.towers, bosses: obj.bosses, viewport: obj.viewport };
  }
  return { units: [] };
}

/**
 * Canvas minimap: static terrain (lanes, river, jungle camps, boss pits,
 * bases) cached on an offscreen canvas; live units from `MinimapUnit[]`
 * rendered on top at ~20 fps for the player-pulse animation.
 *
 * Coordinate system: world x → right, world z → down (blue base bottom-left,
 * red base top-right), matching `src/game/data/map.ts`.
 */
export class MinimapRenderer {
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly base: HTMLCanvasElement;
  private readonly baseCtx: CanvasRenderingContext2D | null;
  private size = 0;
  private dpr = 1;
  private units: MinimapUnit[] = [];
  private towers: TowerSnapshot[] | undefined;
  private bosses: NormalizedMinimap['bosses'];
  private viewport: MinimapViewport | undefined;
  private pings: { x: number; z: number; kind: PingKind; at: number }[] = [];
  private playerId = 0;
  private playerTeam: Team = 'blue';
  private readonly portraits = new Map<string, HTMLImageElement>();
  private running = false;
  private raf = 0;
  private lastDraw = 0;
  private ro: ResizeObserver | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d');
    this.base = document.createElement('canvas');
    this.baseCtx = this.base.getContext('2d');
    for (const [heroId, src] of Object.entries(HERO_PORTRAITS)) {
      const img = new Image();
      img.decoding = 'async';
      img.src = src;
      this.portraits.set(heroId, img);
    }
    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => {
        this.resize();
        if (this.running) this.draw(performance.now());
      });
      this.ro.observe(canvas);
    }
  }

  /* ----------------------------- public API ----------------------------- */

  setData(data: MinimapData, playerEntityId?: number, playerTeam?: Team): void {
    const norm = normalizeMinimap(data);
    this.units = norm.units;
    this.towers = norm.towers;
    this.bosses = norm.bosses;
    this.viewport = norm.viewport;
    if (typeof playerEntityId === 'number' && playerEntityId >= 0) this.playerId = playerEntityId;
    if (playerTeam) this.playerTeam = playerTeam;
    if (this.running) this.draw(performance.now());
    else if (this.size > 0) this.draw(performance.now());
  }

  setPlayer(entityId: number, team: Team): void {
    this.playerId = entityId;
    this.playerTeam = team;
  }

  /** Add a tactical ping marker (auto-expires, capped at 8). */
  addPing(ping: { x: number; z: number; kind: PingKind }): void {
    this.pings.push({ x: ping.x, z: ping.z, kind: ping.kind, at: performance.now() });
    if (this.pings.length > 8) this.pings.splice(0, this.pings.length - 8);
  }

  clearPings(): void {
    this.pings = [];
  }

  /** Convert a DOM pointer position over the minimap canvas to world coordinates. */
  clientToWorld(clientX: number, clientY: number): { x: number; z: number } | null {
    if (this.size <= 0) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null;
    const px = ((clientX - rect.left) / rect.width) * this.size;
    const py = ((clientY - rect.top) / rect.height) * this.size;
    const p = this.pad();
    const inner = Math.max(1, this.size - p * 2);
    const xr = Math.min(1, Math.max(0, (px - p) / inner));
    const zr = Math.min(1, Math.max(0, (py - p) / inner));
    return {
      x: MAP_BOUNDS.minX + xr * (MAP_BOUNDS.maxX - MAP_BOUNDS.minX),
      z: MAP_BOUNDS.minZ + zr * (MAP_BOUNDS.maxZ - MAP_BOUNDS.minZ),
    };
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.resize();
    this.lastDraw = 0;
    this.raf = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.running = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const css = Math.max(0, Math.min(rect.width, rect.height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (css <= 0) return;
    const px = Math.round(css * dpr);
    if (this.canvas.width !== px || this.canvas.height !== px || this.size !== css || this.dpr !== dpr) {
      this.size = css;
      this.dpr = dpr;
      this.canvas.width = px;
      this.canvas.height = px;
      this.buildBase();
    }
  }

  destroy(): void {
    this.stop();
    this.ro?.disconnect();
    this.ro = null;
  }

  /* ------------------------------ lifecycle ------------------------------ */

  private readonly tick = (now: number): void => {
    if (!this.running) return;
    if (now - this.lastDraw >= 45) {
      this.lastDraw = now;
      this.draw(now);
    }
    this.raf = requestAnimationFrame(this.tick);
  };

  /* ------------------------------ projection ----------------------------- */

  private pad(): number {
    return Math.max(3, this.size * 0.03);
  }

  private mx(x: number): number {
    const p = this.pad();
    const span = MAP_BOUNDS.maxX - MAP_BOUNDS.minX;
    return p + ((x - MAP_BOUNDS.minX) / span) * (this.size - p * 2);
  }

  private mz(z: number): number {
    const p = this.pad();
    const span = MAP_BOUNDS.maxZ - MAP_BOUNDS.minZ;
    return p + ((z - MAP_BOUNDS.minZ) / span) * (this.size - p * 2);
  }

  private unit(): number {
    const p = this.pad();
    return (this.size - p * 2) / (MAP_BOUNDS.maxX - MAP_BOUNDS.minX);
  }

  /* ------------------------------- base map ------------------------------ */

  private pathOn(ctx: CanvasRenderingContext2D, pts: { x: number; z: number }[]): void {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const px = this.mx(pts[i].x);
      const py = this.mz(pts[i].z);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  }

  private buildBase(): void {
    const ctx = this.baseCtx;
    const s = this.size;
    if (!ctx || s <= 0) return;
    const d = this.dpr;
    this.base.width = Math.round(s * d);
    this.base.height = Math.round(s * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.clearRect(0, 0, s, s);
    const u = this.unit();

    // 1. ink-blue ground with warm centre glow
    const bg = ctx.createLinearGradient(0, 0, s, s);
    bg.addColorStop(0, '#0b1a2b');
    bg.addColorStop(0.5, '#0a1524');
    bg.addColorStop(1, '#0c1b2c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, s, s);
    const glow = ctx.createRadialGradient(s * 0.5, s * 0.5, 0, s * 0.5, s * 0.5, s * 0.62);
    glow.addColorStop(0, 'rgba(60, 130, 170, 0.22)');
    glow.addColorStop(1, 'rgba(60, 130, 170, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, s, s);

    // 2. jungle texture: soft dark-green blotches
    ctx.save();
    for (const camp of CAMP_DEFS) {
      if (camp.isBoss) continue;
      const cx = this.mx(camp.pos.x);
      const cy = this.mz(camp.pos.z);
      const r = 7.2 * u;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, 'rgba(44, 92, 74, 0.34)');
      g.addColorStop(1, 'rgba(44, 92, 74, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 3. river (diagonal blue ribbon)
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    this.pathOn(ctx, RIVER_PATH);
    ctx.strokeStyle = 'rgba(38, 112, 168, 0.34)';
    ctx.lineWidth = RIVER_WIDTH * u;
    ctx.stroke();
    this.pathOn(ctx, RIVER_PATH);
    ctx.strokeStyle = 'rgba(90, 190, 240, 0.30)';
    ctx.lineWidth = RIVER_WIDTH * u * 0.52;
    ctx.stroke();
    this.pathOn(ctx, RIVER_PATH);
    ctx.strokeStyle = 'rgba(200, 240, 255, 0.16)';
    ctx.lineWidth = Math.max(1, 0.7 * u);
    ctx.setLineDash([2 * u, 3.4 * u]);
    ctx.stroke();
    ctx.setLineDash([]);

    // 4. lanes: dark bed + lighter road + dashed gold centre line
    for (const lane of Object.values(LANES)) {
      this.pathOn(ctx, lane.path);
      ctx.strokeStyle = 'rgba(8, 14, 24, 0.65)';
      ctx.lineWidth = LANE_WIDTH * u + 2.4;
      ctx.stroke();
      this.pathOn(ctx, lane.path);
      ctx.strokeStyle = 'rgba(96, 118, 142, 0.5)';
      ctx.lineWidth = LANE_WIDTH * u;
      ctx.stroke();
      this.pathOn(ctx, lane.path);
      ctx.strokeStyle = 'rgba(232, 196, 119, 0.34)';
      ctx.lineWidth = Math.max(0.8, 0.55 * u);
      ctx.setLineDash([2.4 * u, 3 * u]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 5. boss pits
    for (const pit of BOSS_PITS) {
      const cx = this.mx(pit.pos.x);
      const cy = this.mz(pit.pos.z);
      const r = pit.radius * u;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, 'rgba(232, 196, 119, 0.22)');
      g.addColorStop(0.75, 'rgba(232, 196, 119, 0.08)');
      g.addColorStop(1, 'rgba(232, 196, 119, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(232, 196, 119, 0.38)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 6. static camp sockets
    for (const camp of CAMP_DEFS) {
      if (camp.isBoss) continue;
      const cx = this.mx(camp.pos.x);
      const cy = this.mz(camp.pos.z);
      const color = camp.type === 'blueBuff' ? '#6fb6ff' : camp.type === 'redBuff' ? '#ff8a6b' : '#b8a57c';
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.52;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(1.1, 1.05 * u), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // 7. static tower sockets (filled dynamically when alive)
    for (const t of TOWER_DEFS) {
      const cx = this.mx(t.pos.x);
      const cy = this.mz(t.pos.z);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.PI / 4);
      const r = Math.max(1.4, 1.5 * u);
      ctx.fillStyle = 'rgba(3, 8, 14, 0.72)';
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.strokeStyle = 'rgba(180, 200, 220, 0.2)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(-r, -r, r * 2, r * 2);
      ctx.restore();
    }

    // 8. bases
    for (const [team, base] of [
      ['blue', BLUE_BASE],
      ['red', RED_BASE],
    ] as const) {
      const cx = this.mx(base.x);
      const cy = this.mz(base.z);
      const r = BASE_WALL_RADIUS * u;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 1.35);
      g.addColorStop(0, team === 'blue' ? 'rgba(79, 155, 255, 0.36)' : 'rgba(255, 98, 98, 0.36)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = team === 'blue' ? 'rgba(79, 155, 255, 0.18)' : 'rgba(255, 98, 98, 0.18)';
      ctx.fill();
      ctx.strokeStyle = team === 'blue' ? 'rgba(127, 200, 255, 0.72)' : 'rgba(255, 150, 140, 0.72)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // gate arcs
      ctx.strokeStyle = 'rgba(10, 16, 26, 0.9)';
      ctx.lineWidth = 2.2;
      const gates = team === 'blue' ? [-Math.PI / 2, -Math.PI / 4, 0] : [Math.PI, (Math.PI * 3) / 4, Math.PI / 2];
      for (const gate of gates) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, gate - 0.32, gate + 0.32);
        ctx.stroke();
      }
    }

    // 9. subtle outer frame + corner ticks
    ctx.strokeStyle = 'rgba(232, 196, 119, 0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(2.5, 2.5, s - 5, s - 5);
    ctx.strokeStyle = 'rgba(255, 231, 168, 0.6)';
    ctx.lineWidth = 1.4;
    const tick = Math.max(8, s * 0.05);
    const corners: [number, number, number, number][] = [
      [4, 4, 1, 1],
      [s - 4, 4, -1, 1],
      [4, s - 4, 1, -1],
      [s - 4, s - 4, -1, -1],
    ];
    for (const [x, y, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(x + tick * dx, y);
      ctx.lineTo(x, y);
      ctx.lineTo(x, y + tick * dy);
      ctx.stroke();
    }
  }

  /* ------------------------------ live layer ----------------------------- */

  private draw(now: number): void {
    const ctx = this.ctx;
    const s = this.size;
    if (!ctx || s <= 0) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.drawImage(this.base, 0, 0);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const u = this.unit();
    const scale = Math.max(0.86, s / 220);

    // optional camera viewport
    if (this.viewport) {
      const vx = this.mx(this.viewport.x - this.viewport.w / 2);
      const vz = this.mz(this.viewport.z - this.viewport.h / 2);
      const vw = this.viewport.w * u;
      const vh = this.viewport.h * u;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
      ctx.fillRect(vx, vz, vw, vh);
      ctx.strokeStyle = 'rgba(255, 244, 214, 0.75)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(vx, vz, vw, vh);
    }

    const units = this.units;
    const minions: MinimapUnit[] = [];
    const monsters: MinimapUnit[] = [];
    const heroes: MinimapUnit[] = [];

    for (const unit of units) {
      if (!unit.alive) continue;
      switch (unit.kind) {
        case 'minion':
          minions.push(unit);
          break;
        case 'monster':
          monsters.push(unit);
          break;
        case 'hero':
          heroes.push(unit);
          break;
        default:
          break;
      }
    }

    // crystals (from minimap units; fall back to static bases)
    let drewCrystalBlue = false;
    let drewCrystalRed = false;
    for (const unit of units) {
      if (unit.kind !== 'crystal' || !unit.alive) continue;
      if (unit.team === 'blue') drewCrystalBlue = true;
      if (unit.team === 'red') drewCrystalRed = true;
      this.drawCrystal(ctx, this.mx(unit.x), this.mz(unit.z), unit.team, scale);
    }
    if (!drewCrystalBlue) this.drawCrystal(ctx, this.mx(BLUE_BASE.x), this.mz(BLUE_BASE.z), 'blue', scale);
    if (!drewCrystalRed) this.drawCrystal(ctx, this.mx(RED_BASE.x), this.mz(RED_BASE.z), 'red', scale);

    // towers: prefer snapshot.towers, otherwise minimap units
    const towerUnits = units.filter((unit) => unit.kind === 'tower' && unit.alive);
    if (this.towers && this.towers.length) {
      for (const t of this.towers) {
        if (!t.alive) continue;
        this.drawTower(ctx, this.mx(t.pos.x), this.mz(t.pos.z), t.team, t.tier, scale);
      }
    } else if (towerUnits.length) {
      for (const t of towerUnits) this.drawTower(ctx, this.mx(t.x), this.mz(t.z), t.team, t.tier ?? 1, scale);
    } else {
      for (const t of TOWER_DEFS) this.drawTower(ctx, this.mx(t.pos.x), this.mz(t.pos.z), t.team, t.tier, scale);
    }

    // monsters / bosses
    const bossUnits = monsters.filter((m) => m.isBoss || m.monsterType === 'tyrant' || m.monsterType === 'overlord');
    for (const m of monsters) {
      if (bossUnits.includes(m)) continue;
      const x = this.mx(m.x);
      const y = this.mz(m.z);
      const col = m.monsterType === 'blueBuff' ? '#7cc4ff' : m.monsterType === 'redBuff' ? '#ff8d72' : '#e8c477';
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = col;
      ctx.strokeStyle = 'rgba(8, 12, 20, 0.9)';
      ctx.lineWidth = 1;
      const r = 2.1 * scale;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.strokeRect(-r, -r, r * 2, r * 2);
      ctx.restore();
    }
    const drawBoss = (x: number, z: number, color: string, glow: string, pulse: number) => {
      const px = this.mx(x);
      const py = this.mz(z);
      const r = 4.3 * scale;
      const halo = ctx.createRadialGradient(px, py, 0, px, py, r * (2.2 + pulse * 0.5));
      halo.addColorStop(0, glow);
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(px, py, r * 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = color;
      ctx.strokeStyle = 'rgba(12, 8, 4, 0.95)';
      ctx.lineWidth = 1.4;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.strokeRect(-r, -r, r * 2, r * 2);
      ctx.fillStyle = 'rgba(30, 18, 6, 0.9)';
      ctx.fillRect(-r * 0.36, -r * 0.36, r * 0.72, r * 0.72);
      ctx.restore();
    };
    const pulse = 0.5 + 0.5 * Math.sin(now / 320);
    if (bossUnits.length) {
      for (const m of bossUnits) {
        const isTyrant = m.monsterType === 'tyrant';
        drawBoss(m.x, m.z, isTyrant ? '#ffb347' : '#d9a7ff', isTyrant ? 'rgba(255, 179, 71, 0.42)' : 'rgba(200, 140, 255, 0.42)', pulse);
      }
    } else if (this.bosses) {
      if (this.bosses.overlord?.alive) {
        drawBoss(BOSS_PITS[0].pos.x, BOSS_PITS[0].pos.z, '#d9a7ff', 'rgba(200, 140, 255, 0.42)', pulse);
      }
      if (this.bosses.tyrant?.alive) {
        drawBoss(BOSS_PITS[1].pos.x, BOSS_PITS[1].pos.z, '#ffb347', 'rgba(255, 179, 71, 0.42)', pulse);
      }
    }

    // minions
    for (const m of minions) {
      const x = this.mx(m.x);
      const y = this.mz(m.z);
      ctx.fillStyle = m.team === 'blue' ? '#7fb9ff' : '#ff8f8f';
      ctx.globalAlpha = 0.92;
      ctx.beginPath();
      ctx.arc(x, y, 1.55 * scale, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // heroes
    for (const h of heroes) {
      const x = this.mx(h.x);
      const y = this.mz(h.z);
      const isPlayer = h.isPlayer === true || h.id === this.playerId || (this.playerTeam === h.team && h.id === this.playerId);
      const color = h.team === 'red' ? '#ff6262' : '#4f9bff';
      const light = h.team === 'red' ? '#ffd0c4' : '#d6efff';
      const isAlly = h.team === this.playerTeam;
      const r = (isPlayer ? 6.6 : 5.2) * scale;

      if (isPlayer) {
        const pr = r + 2.6 + pulse * 2.2;
        ctx.strokeStyle = `rgba(255, 231, 168, ${0.85 - pulse * 0.45})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(x, y, pr, 0, Math.PI * 2);
        ctx.stroke();
        const halo = ctx.createRadialGradient(x, y, 0, x, y, r * 2.3);
        halo.addColorStop(0, 'rgba(255, 221, 140, 0.55)');
        halo.addColorStop(1, 'rgba(255, 221, 140, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(x, y, r * 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
      // drop shadow
      ctx.fillStyle = 'rgba(2, 6, 12, 0.8)';
      ctx.beginPath();
      ctx.arc(x, y + 0.8, r + 1.5, 0, Math.PI * 2);
      ctx.fill();
      // body
      ctx.fillStyle = isAlly ? color : '#d94848';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isPlayer ? '#ffe7a8' : light;
      ctx.lineWidth = isPlayer ? 1.8 : 1.2;
      ctx.stroke();
      // hero portrait inside the team ring
      const portrait = h.heroId ? this.portraits.get(h.heroId) : undefined;
      if (portrait && portrait.complete && portrait.naturalWidth > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, r * 0.86, 0, Math.PI * 2);
        ctx.clip();
        ctx.imageSmoothingQuality = 'high';
        const size = r * 2.2;
        ctx.drawImage(portrait, x - size / 2, y - size / 2 - r * 0.08, size, size);
        ctx.restore();
      }
      if (isPlayer) {
        ctx.fillStyle = '#fff3cf';
        ctx.beginPath();
        ctx.arc(x, y - r - 1.5, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    this.drawPings(ctx, now, scale);
  }

  private drawPings(ctx: CanvasRenderingContext2D, now: number, scale: number): void {
    if (this.pings.length === 0) return;
    this.pings = this.pings.filter((p) => now - p.at <= PING_LIFETIME);
    for (const p of this.pings) {
      const t = Math.min(1, Math.max(0, (now - p.at) / PING_LIFETIME));
      const x = this.mx(p.x);
      const y = this.mz(p.z);
      const color = PING_COLORS[p.kind];
      const alpha = t < 0.7 ? 1 : Math.max(0, (1 - t) / 0.3);
      ctx.save();
      ctx.globalAlpha = alpha;
      // expanding ring
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(x, y, 3 + (1 - Math.pow(1 - t, 2)) * 13 * scale, 0, Math.PI * 2);
      ctx.stroke();
      // dark diamond backing
      ctx.translate(x, y);
      ctx.fillStyle = 'rgba(6, 12, 22, 0.86)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -6.5 * scale);
      ctx.lineTo(6.5 * scale, 0);
      ctx.lineTo(0, 6.5 * scale);
      ctx.lineTo(-6.5 * scale, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // glyph
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 1.5;
      this.drawPingGlyph(ctx, p.kind, scale);
      ctx.restore();
    }
  }

  private drawPingGlyph(ctx: CanvasRenderingContext2D, kind: PingKind, scale: number): void {
    const s = Math.max(0.85, scale);
    ctx.beginPath();
    if (kind === 'attack') {
      // crosshair / swords
      ctx.moveTo(-3 * s, -3 * s);
      ctx.lineTo(3 * s, 3 * s);
      ctx.moveTo(3 * s, -3 * s);
      ctx.lineTo(-3 * s, 3 * s);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 1.2 * s, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'retreat') {
      // down chevron
      ctx.moveTo(-3.4 * s, -1.2 * s);
      ctx.lineTo(0, 2.6 * s);
      ctx.lineTo(3.4 * s, -1.2 * s);
      ctx.moveTo(-3.4 * s, -4 * s);
      ctx.lineTo(0, -0.2 * s);
      ctx.lineTo(3.4 * s, -4 * s);
      ctx.stroke();
    } else if (kind === 'help') {
      // exclamation mark
      ctx.moveTo(0, -4 * s);
      ctx.lineTo(0, 1.2 * s);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 3.6 * s, 1.1 * s, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // gather: diamond + dot
      ctx.moveTo(0, -4 * s);
      ctx.lineTo(4 * s, 0);
      ctx.lineTo(0, 4 * s);
      ctx.lineTo(-4 * s, 0);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 1.3 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawCrystal(ctx: CanvasRenderingContext2D, x: number, y: number, team: string, scale: number): void {
    const r = 5.2 * scale;
    const color = team === 'blue' ? '#5fb0ff' : '#ff6b6b';
    const light = team === 'blue' ? '#d6efff' : '#ffd9d0';
    const halo = ctx.createRadialGradient(x, y, 0, x, y, r * 2.4);
    halo.addColorStop(0, team === 'blue' ? 'rgba(95, 176, 255, 0.55)' : 'rgba(255, 107, 107, 0.55)');
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = color;
    ctx.strokeStyle = light;
    ctx.lineWidth = 1.3;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.strokeRect(-r, -r, r * 2, r * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillRect(-r * 0.36, -r * 0.36, r * 0.72, r * 0.72);
    ctx.restore();
  }

  private drawTower(ctx: CanvasRenderingContext2D, x: number, y: number, team: string, tier: number, scale: number): void {
    const r = (tier >= 3 ? 3.9 : tier === 2 ? 3.4 : 3.0) * scale;
    const color = team === 'blue' ? '#5ca8ff' : '#ff6b6b';
    const light = team === 'blue' ? '#cfeaff' : '#ffd4ca';
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = color;
    ctx.strokeStyle = 'rgba(5, 10, 18, 0.95)';
    ctx.lineWidth = 1.6;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.strokeRect(-r, -r, r * 2, r * 2);
    ctx.fillStyle = light;
    ctx.fillRect(-r * 0.36, -r * 0.36, r * 0.72, r * 0.72);
    ctx.restore();
  }
}
