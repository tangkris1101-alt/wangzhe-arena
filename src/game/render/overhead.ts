import type { CameraController } from './camera';
import type {
  Crystal,
  Hero,
  MatchSimulationApi,
  Minion,
  Monster,
  Team,
  Tower,
} from '../sim/types';

/**
 * Minimal per-entity state the renderer exposes to the overhead HUD.
 * `overheadY` is the world-space height (model top + a small gap) that the
 * screen-space nameplate is anchored to. `group.position` is deliberately the
 * rendered (interpolated) model position instead of the raw simulation
 * position, so names follow the same smooth motion as the 3D units rather than
 * stepping at the 30 Hz simulation rate.
 */
export interface OverheadAnchor {
  visible: boolean;
  overheadY: number;
  group: { position: { x: number; z: number } };
}

type OverheadKind = 'minion' | 'monster' | 'tower' | 'crystal' | 'hero';
type OverheadEntity = Hero | Minion | Monster | Tower | Crystal;

interface OverheadEntry {
  kind: OverheadKind;
  /** Screen position in unscaled base units (the 2D context applies DPR + UI scale). */
  x: number;
  y: number;
  /** Anchored position before collision avoidance pushes the group upward. */
  naturalY: number;
  priority: number;
  entity: OverheadEntity;
}

interface OverheadBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface BarColors {
  top: string;
  mid: string;
  bottom: string;
}

interface BarOptions {
  boss?: boolean;
  compact?: boolean;
  enraged?: boolean;
  shadow?: boolean;
}

const TAU = Math.PI * 2;
const BODY_FONT = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Segoe UI", sans-serif';
const NUM_FONT = '"Bahnschrift", "DIN Alternate", "Segoe UI", "Microsoft YaHei", sans-serif';

// Palette: self/ally heroes are green, enemies red; ally structures and
// minions blue, enemy ones red; neutral camps gold. This follows the colour
// language of Honor of Kings while keeping this project's dark/gold finish.
const HP_SELF: BarColors = { top: '#c9ff9c', mid: '#6fe665', bottom: '#2b9b3f' };
const HP_ALLY: BarColors = { top: '#a8ffd3', mid: '#3fd996', bottom: '#187d57' };
const HP_ENEMY: BarColors = { top: '#ffc498', mid: '#ff624a', bottom: '#aa2824' };
const STRUCT_ALLY: BarColors = { top: '#bde6ff', mid: '#4ea9ff', bottom: '#1d61c5' };
const NEUTRAL: BarColors = { top: '#ffe9ad', mid: '#e5b55d', bottom: '#95631f' };
const BOSS: BarColors = { top: '#ffe0a0', mid: '#f2a934', bottom: '#985a13' };
const BOSS_ENRAGED: BarColors = { top: '#ffc49a', mid: '#ff6e4a', bottom: '#a52d1e' };
const MANA: BarColors = { top: '#b9e6ff', mid: '#449fff', bottom: '#1f5bc4' };
const MINION_ALLY: BarColors = { top: '#b3dcff', mid: '#4b9eff', bottom: '#2468c7' };
const MINION_ENEMY: BarColors = { top: '#ffb6a3', mid: '#ff6250', bottom: '#a8302b' };

const HERO_UI = {
  badge: 24,
  badgeGap: 2,
  barW: 84,
  hp: 9,
  manaGap: 2,
  mana: 3.5,
  segments: 6,
  nameSize: 12.5,
  labelGap: 5,
};

const TOWER_UI = { barW: 112, hp: 9, segments: 5 };
const CRYSTAL_UI = { barW: 122, hp: 10, segments: 5 };
const MONSTER_UI = { barW: 66, hp: 6, segments: 4, nameSize: 11.5, labelGap: 4 };
const BOSS_UI = { barW: 126, hp: 10, segments: 5, nameSize: 12.5, labelGap: 5 };
const SHIELD_ICON_W = 11.2;
const SHIELD_GAP = 5;
const COLLISION_GAP = 6;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/**
 * Screen-space nameplates for heroes, structures, monsters and minions.
 *
 * Earlier header UI lived in the 3D scene as small CanvasTexture sprites and
 * plane meshes: the 512px label atlas was minified to a few dozen CSS pixels
 * (and passed through bloom + ACES), which turned names into unreadable
 * smears. This layer draws vector text and bars directly onto a DPR-aware 2D
 * canvas above the WebGL canvas, anchored to projected world positions. Text
 * stays crisp, levels are real badges, and health bars use the segmented
 * hero layout with a separate mana track.
 */
export class OverheadUI {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private width = 1;
  private height = 1;
  private dpr = 1;
  private uiScale = 1;
  /** Device pixels per base canvas unit (DPR × UI scale). */
  private renderScale = 1;
  private disposed = false;

  constructor(host: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'host-overhead-canvas';
    this.canvas.dataset.overheadUi = 'true';
    this.canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(this.canvas);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable for overhead UI');
    this.ctx = ctx;
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, Math.floor(width));
    this.height = Math.max(1, Math.floor(height));
    // Crisp at 2× on ordinary desktops, but cap the backing store at 4096px
    // per axis so a DPR-2 4K/8K canvas cannot balloon into hundreds of MB.
    const maxBacking = 4096;
    const dprCap = Math.max(0.5, Math.min(2, maxBacking / this.width, maxBacking / this.height));
    this.dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    // Follow the viewport like a game HUD, but never let labels get smaller
    // than a readable size on compact windows.
    this.uiScale = Math.max(0.92, Math.min(2, Math.min(this.width / 1440, this.height / 900)));
    this.renderScale = this.dpr * this.uiScale;
    this.canvas.width = Math.max(1, Math.round(this.width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(this.height * this.dpr));
    this.clear();
  }

  clear(): void {
    if (this.disposed) return;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  /** Snap a base-space coordinate to a whole physical (device) pixel. */
  private snap(value: number): number {
    const unit = this.renderScale;
    return Math.round(value * unit) / unit;
  }

  /** Round a base-space font size so its physical size is a whole pixel. */
  private fontPx(size: number): number {
    const unit = this.renderScale;
    return Math.max(1, Math.round(size * unit)) / unit;
  }

  render(
    sim: MatchSimulationApi,
    views: ReadonlyMap<number, OverheadAnchor>,
    camera: CameraController,
  ): void {
    if (this.disposed) return;
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    const scale = this.uiScale;
    ctx.setTransform(this.dpr * scale, 0, 0, this.dpr * scale, 0, 0);

    const player = sim.getPlayer();
    const playerTeam: Team = player?.team === 'red' ? 'red' : 'blue';
    const entries: OverheadEntry[] = [];
    const baseW = this.width / scale;
    const baseH = this.height / scale;

    const push = (entity: OverheadEntity, kind: OverheadKind, priority: number): void => {
      const view = views.get(entity.id);
      if (!view || !view.visible) return;
      // Anchor to the interpolated 3D model, not the raw 30 Hz sim position.
      const anchor = view.group.position;
      const point = camera.worldToScreen({ x: anchor.x, z: anchor.z }, view.overheadY);
      if (!point.visible) return;
      // Snap the whole nameplate to the physical pixel grid. Canvas text is
      // re-rasterised every frame; half-pixel anchors make glyphs shimmer and
      // look blurred while a unit moves. On-screen movement still stays smooth
      // because the anchor itself follows the interpolated model position.
      const x = this.snap(point.x / scale);
      const y = this.snap(point.y / scale);
      // Labels extend upward and sideways; keep a generous margin so names
      // entering from the edge are not clipped prematurely.
      if (x < -90 || x > baseW + 90 || y < -70 || y > baseH + 70) return;
      entries.push({ kind, x, y, naturalY: y, priority, entity });
    };

    for (const minion of sim.state.minions) {
      if (minion.alive) push(minion, 'minion', 0);
    }
    for (const monster of sim.state.monsters) {
      if (monster.active && monster.alive) push(monster, 'monster', 1);
    }
    for (const tower of sim.state.towers) {
      if (tower.alive) push(tower, 'tower', 2);
    }
    for (const crystal of sim.state.crystals) {
      if (crystal.alive) push(crystal, 'crystal', 2);
    }
    for (const hero of sim.state.heroes) {
      if (hero.alive) push(hero, 'hero', 3);
    }

    // Names and hero medallions are much larger than the 3D heroes at this
    // camera distance, so two heroes standing next to each other would paint
    // one name/badge across the other's bar. Stack colliding nameplates upward
    // instead (own hero keeps the natural anchor; the rest keep their relative
    // top-to-bottom order). A faint connector ties a raised group to its unit.
    this.resolveNameplateCollisions(entries, player?.id);
    this.drawCollisionConnectors(entries);

    // Draw from top to bottom so lower (nearer) units paint over units behind
    // them; ties favour heroes over minions at the same screen height.
    entries.sort((a, b) => a.y - b.y || a.priority - b.priority);
    for (const entry of entries) {
      switch (entry.kind) {
        case 'minion':
          this.drawMinion(entry.entity as Minion, entry.x, entry.y, playerTeam);
          break;
        case 'monster':
          this.drawMonster(entry.entity as Monster, entry.x, entry.y);
          break;
        case 'tower':
          this.drawStructure(entry.entity as Tower, entry.x, entry.y, playerTeam, TOWER_UI);
          break;
        case 'crystal':
          this.drawStructure(entry.entity as Crystal, entry.x, entry.y, playerTeam, CRYSTAL_UI);
          break;
        case 'hero':
          this.drawHero(entry.entity as Hero, entry.x, entry.y, playerTeam);
          break;
      }
    }
  }

  private resolveNameplateCollisions(entries: OverheadEntry[], playerId: number | undefined): void {
    const named = entries.filter((entry) => entry.kind === 'hero' || entry.kind === 'monster');
    if (named.length < 2) return;
    const own = playerId == null ? undefined : named.find((entry) => entry.kind === 'hero' && entry.entity.id === playerId);
    const others = named.filter((entry) => entry !== own);
    // Bottom-to-top keeps the natural vertical order: a lower unit stays put
    // and pushes groups above it further upward instead of jumping over them.
    others.sort((a, b) => b.naturalY - a.naturalY || b.priority - a.priority);
    const ordered = own ? [own, ...others] : others;

    const placed: OverheadBox[] = [];
    for (const entry of ordered) {
      const naturalBox = this.nameplateBox(entry, entry.naturalY);
      const topExtent = entry.naturalY - naturalBox.top;
      const bottomExtent = naturalBox.bottom - entry.naturalY;
      let anchor = entry.naturalY;
      for (let attempt = 0; attempt < 16; attempt++) {
        const box = this.nameplateBox(entry, anchor);
        const hit = placed.find(
          (other) =>
            box.left < other.right + COLLISION_GAP &&
            box.right > other.left - COLLISION_GAP &&
            box.top < other.bottom + COLLISION_GAP &&
            box.bottom > other.top - COLLISION_GAP,
        );
        if (!hit) break;
        const next = hit.top - COLLISION_GAP - bottomExtent;
        if (!Number.isFinite(next) || next >= anchor - 0.5) break;
        const clamped = Math.max(8 + topExtent, next);
        if (clamped >= anchor - 0.5) break;
        anchor = clamped;
      }
      entry.y = anchor;
      placed.push(this.nameplateBox(entry, anchor));
    }
  }

  private drawCollisionConnectors(entries: OverheadEntry[]): void {
    const ctx = this.ctx;
    for (const entry of entries) {
      if (entry.kind !== 'hero' && entry.kind !== 'monster') continue;
      const shift = entry.naturalY - entry.y;
      if (shift < 10) continue;
      const isHero = entry.kind === 'hero';
      const bottomExtent = isHero ? 7 : (entry.entity as Monster).isBoss ? 3 : 2;
      const startY = entry.y + bottomExtent;
      const endY = entry.naturalY - 2;
      if (endY <= startY + 2) continue;
      ctx.save();
      ctx.strokeStyle = isHero ? 'rgba(228, 240, 255, 0.34)' : 'rgba(240, 228, 200, 0.28)';
      ctx.lineWidth = 1.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(entry.x, startY);
      ctx.lineTo(entry.x, endY);
      ctx.stroke();
      ctx.fillStyle = isHero ? 'rgba(228, 240, 255, 0.5)' : 'rgba(240, 228, 200, 0.42)';
      ctx.beginPath();
      ctx.arc(entry.x, endY, 1.05, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  private nameplateBox(entry: OverheadEntry, anchorY: number): OverheadBox {
    if (entry.kind === 'hero') {
      return { left: entry.x - 61, right: entry.x + 61, top: anchorY - 38, bottom: anchorY + 9 };
    }
    if (entry.kind === 'monster') {
      const boss = (entry.entity as Monster).isBoss;
      return boss
        ? { left: entry.x - 76, right: entry.x + 76, top: anchorY - 34, bottom: anchorY + 5 }
        : { left: entry.x - 41, right: entry.x + 41, top: anchorY - 25, bottom: anchorY + 4 };
    }
    return { left: entry.x, right: entry.x, top: anchorY, bottom: anchorY };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.canvas.remove();
  }

  /* ------------------------------- heroes -------------------------------- */

  private drawHero(hero: Hero, x: number, y: number, playerTeam: Team): void {
    const isSelf = hero.isPlayer;
    const isAlly = hero.team === playerTeam;
    const hasMana = hero.maxMp > 0.5;
    const { badge, badgeGap, barW, hp, manaGap, mana, segments, nameSize, labelGap } = HERO_UI;
    const totalW = badge + badgeGap + barW;
    const blockH = hp + (hasMana ? manaGap + mana : 0);
    const barX = x - totalW / 2 + badge + badgeGap;
    const hpY = y - blockH;
    const nameColor = isSelf ? '#ffe7a8' : isAlly ? '#e6f2ff' : '#ffe0d8';
    const name = isSelf ? `你 · ${hero.name}` : hero.name;

    this.drawLabel(name, x, hpY - labelGap, nameColor, nameSize, '600', 0.98);
    this.drawHealthBar(
      barX,
      hpY,
      barW,
      hp,
      hero.hp / Math.max(1, hero.maxHp),
      hero.shield / Math.max(1, hero.maxHp),
      isSelf ? HP_SELF : isAlly ? HP_ALLY : HP_ENEMY,
      segments,
    );
    if (hasMana) {
      this.drawManaBar(barX, hpY + hp + manaGap, barW, mana, hero.mp / Math.max(1, hero.maxMp));
    }
    this.drawLevelBadge(x - totalW / 2 + badge / 2, hpY + blockH / 2, badge / 2, hero.level, isSelf);
  }

  /* ----------------------------- structures ------------------------------ */

  private drawStructure(
    entity: Tower | Crystal,
    x: number,
    y: number,
    playerTeam: Team,
    metrics: { barW: number; hp: number; segments: number },
  ): void {
    const isAlly = entity.team === playerTeam;
    const showShield = entity.protected;
    const iconW = showShield ? SHIELD_ICON_W + SHIELD_GAP : 0;
    const totalW = metrics.barW + iconW;
    const barX = x - totalW / 2;
    const hpY = y - metrics.hp;
    this.drawHealthBar(
      barX,
      hpY,
      metrics.barW,
      metrics.hp,
      entity.hp / Math.max(1, entity.maxHp),
      0,
      isAlly ? STRUCT_ALLY : HP_ENEMY,
      metrics.segments,
    );
    if (showShield) {
      this.drawShieldIcon(barX + metrics.barW + SHIELD_GAP + SHIELD_ICON_W / 2, hpY + metrics.hp / 2, isAlly ? '#3f9dff' : '#ff5a48');
    }
  }

  /* ------------------------------ monsters ------------------------------- */

  private drawMonster(monster: Monster, x: number, y: number): void {
    const boss = monster.isBoss;
    const metrics = boss ? BOSS_UI : MONSTER_UI;
    const hpY = y - metrics.hp;
    const palette = boss ? (monster.enraged ? BOSS_ENRAGED : BOSS) : NEUTRAL;
    const nameColor = boss ? '#ffe7a8' : '#f2e9d6';
    const nameSize = metrics.nameSize;

    this.drawLabel(monster.name || '野怪', x, hpY - metrics.labelGap, nameColor, nameSize, boss ? '700' : '600', boss ? 0.98 : 0.9);
    this.drawHealthBar(
      x - metrics.barW / 2,
      hpY,
      metrics.barW,
      metrics.hp,
      monster.hp / Math.max(1, monster.maxHp),
      monster.shield / Math.max(1, monster.maxHp),
      palette,
      metrics.segments,
      { boss, enraged: monster.enraged, shadow: true },
    );
  }

  /* ------------------------------- minions ------------------------------- */

  private drawMinion(minion: Minion, x: number, y: number, playerTeam: Team): void {
    const isAlly = minion.team === playerTeam;
    const barW = minion.isSuper ? 36 : 26;
    const hp = minion.isSuper ? 5.5 : 4.5;
    const hpY = y - hp;
    this.drawHealthBar(
      x - barW / 2,
      hpY,
      barW,
      hp,
      minion.hp / Math.max(1, minion.maxHp),
      minion.shield / Math.max(1, minion.maxHp),
      isAlly ? MINION_ALLY : MINION_ENEMY,
      0,
      { compact: true, shadow: false },
    );
  }

  /* ------------------------------ primitives ----------------------------- */

  private drawHealthBar(
    x: number,
    y: number,
    w: number,
    h: number,
    hpPct: number,
    shieldPct: number,
    colors: BarColors,
    segments: number,
    options: BarOptions = {},
  ): void {
    const ctx = this.ctx;
    const compact = options.compact === true;
    const border = compact ? 0.9 : options.boss ? 1.6 : 1.25;
    const radius = compact ? 1.4 : 2;
    const pct = clamp01(hpPct);
    const fillW = w * pct;

    // Dark outer frame + soft drop shadow keep the bar readable over grass,
    // lane, river and bright spell effects.
    ctx.save();
    if (options.shadow !== false) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
      ctx.shadowBlur = compact ? 2 : 4;
      ctx.shadowOffsetY = 1;
    }
    ctx.fillStyle = options.boss ? 'rgba(10, 7, 3, 0.96)' : 'rgba(4, 8, 13, 0.95)';
    ctx.beginPath();
    ctx.roundRect(x - border, y - border, w + border * 2, h + border * 2, radius + 0.8);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#0b1118';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.clip();

    if (fillW > 0.05) {
      const grad = ctx.createLinearGradient(0, y, 0, y + h);
      grad.addColorStop(0, colors.top);
      grad.addColorStop(0.46, colors.mid);
      grad.addColorStop(1, colors.bottom);
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, fillW, h);
      // Bevel highlight along the top, as on HoK's lacquered health bars.
      ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.fillRect(x, y + Math.max(0.6, h * 0.12), fillW, Math.max(0.8, h * 0.22));
    }

    // Shields extend the bar beyond current health; white/pale-blue so they
    // read differently from normal HP.
    const shieldW = Math.max(0, Math.min(w * (1 - pct), w * clamp01(shieldPct)));
    if (shieldW > 0.4) {
      const grad = ctx.createLinearGradient(0, y, 0, y + h);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.5, '#c2f2ff');
      grad.addColorStop(1, '#6cc9ef');
      ctx.fillStyle = grad;
      ctx.fillRect(x + fillW, y, shieldW, h);
    }

    // Segment ticks: short dark notches hanging from the top edge, rather
    // than hard gaps, so the bar still reads as one continuous health pool.
    if (segments > 1) {
      const tickW = compact ? 1 : 1.5;
      ctx.fillStyle = 'rgba(4, 8, 13, 0.82)';
      for (let i = 1; i < segments; i++) {
        const tx = x + (w * i) / segments;
        ctx.fillRect(tx - tickW / 2, y, tickW, h * 0.68);
      }
    }
    ctx.restore();

    // Very subtle inner highlight along the rim.
    ctx.save();
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.beginPath();
    ctx.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, Math.max(0.8, radius - 0.5));
    ctx.stroke();
    ctx.restore();

    if (options.boss) {
      ctx.save();
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = options.enraged ? 'rgba(255, 196, 166, 0.9)' : 'rgba(232, 196, 119, 0.9)';
      ctx.beginPath();
      ctx.roundRect(x - border - 0.8, y - border - 0.8, w + (border + 0.8) * 2, h + (border + 0.8) * 2, radius + 1.6);
      ctx.stroke();
      this.drawDiamond(x - 5.5, y + h / 2, 3.6, '#f7d994', '#2a1b08');
      this.drawDiamond(x + w + 5.5, y + h / 2, 3.6, '#f7d994', '#2a1b08');
      ctx.restore();
    }
  }

  private drawManaBar(x: number, y: number, w: number, h: number, pct: number): void {
    const ctx = this.ctx;
    const fillW = w * clamp01(pct);
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
    ctx.shadowBlur = 3;
    ctx.shadowOffsetY = 1;
    ctx.fillStyle = 'rgba(4, 8, 13, 0.94)';
    ctx.beginPath();
    ctx.roundRect(x - 1, y - 0.8, w + 2, h + 1.6, 1.9);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#08111b';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 1.2);
    ctx.fill();

    if (fillW > 0.05) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 1.2);
      ctx.clip();
      const grad = ctx.createLinearGradient(0, y, 0, y + h);
      grad.addColorStop(0, MANA.top);
      grad.addColorStop(0.45, MANA.mid);
      grad.addColorStop(1, MANA.bottom);
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, fillW, h);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.fillRect(x, y + 0.4, fillW, Math.max(0.6, h * 0.3));
      ctx.restore();
    }
  }

  private drawLevelBadge(cx: number, cy: number, r: number, rawLevel: number, isSelf: boolean): void {
    const ctx = this.ctx;
    const level = Math.max(1, Math.floor(rawLevel));
    const digits = String(level);
    const ring = isSelf ? '#ffe6a8' : '#d8b672';

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fillStyle = 'rgba(3, 7, 12, 0.97)';
    ctx.fill();
    ctx.restore();

    const body = ctx.createRadialGradient(cx - r * 0.32, cy - r * 0.38, r * 0.12, cx, cy, r * 1.08);
    body.addColorStop(0, '#34404f');
    body.addColorStop(0.55, '#121b26');
    body.addColorStop(1, '#060a10');
    ctx.beginPath();
    ctx.arc(cx, cy, r - 0.8, 0, TAU);
    ctx.fillStyle = body;
    ctx.fill();

    // Bronze/gold ring with a dark groove, plus a warm top gleam and a tiny
    // crown stud at 12 o'clock: the recognisable HoK level medallion.
    ctx.lineWidth = 1.9;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.beginPath();
    ctx.arc(cx, cy, r - 1.3, 0, TAU);
    ctx.stroke();
    ctx.lineWidth = 1.35;
    ctx.strokeStyle = ring;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 1.3, 0, TAU);
    ctx.stroke();
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = 'rgba(2, 6, 11, 0.82)';
    ctx.beginPath();
    ctx.arc(cx, cy, r - 2.8, 0, TAU);
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255, 246, 214, 0.95)';
    ctx.beginPath();
    ctx.arc(cx, cy, r - 1.3, -Math.PI / 2 - 0.34, -Math.PI / 2 + 0.34);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy - r + 1.3, 1.05, 0, TAU);
    ctx.fillStyle = ring;
    ctx.fill();

    ctx.font = `700 ${this.fontPx(digits.length >= 2 ? r * 0.96 : r * 1.08)}px ${NUM_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.lineWidth = 2.2;
    const tx = this.snap(cx);
    const ty = this.snap(cy + 0.7);
    ctx.strokeText(digits, tx, ty);
    ctx.fillStyle = isSelf ? '#fff8e8' : '#f4f2eb';
    ctx.fillText(digits, tx, ty);
  }

  private drawLabel(
    text: string,
    x: number,
    baselineY: number,
    color: string,
    size: number,
    weight = '600',
    alpha = 1,
  ): void {
    if (!text) return;
    const ctx = this.ctx;
    const sx = this.snap(x);
    const sy = this.snap(baselineY);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `${weight} ${this.fontPx(size)}px ${BODY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(2, 6, 11, 0.92)';
    ctx.lineWidth = Math.max(2.2, size * 0.24);
    ctx.strokeText(text, sx, sy);
    ctx.fillStyle = color;
    ctx.fillText(text, sx, sy);
    ctx.restore();
  }

  private drawShieldIcon(cx: number, cy: number, color: string): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(cx, cy);
    const path = (): void => {
      ctx.beginPath();
      ctx.moveTo(0, -6.6);
      ctx.bezierCurveTo(2.4, -5.7, 4.6, -5.2, 5.6, -4.7);
      ctx.lineTo(5.4, 0.3);
      ctx.bezierCurveTo(5, 3.6, 2.6, 5.8, 0, 7);
      ctx.bezierCurveTo(-2.6, 5.8, -5, 3.6, -5.4, 0.3);
      ctx.lineTo(-5.6, -4.7);
      ctx.bezierCurveTo(-4.6, -5.2, -2.4, -5.7, 0, -6.6);
      ctx.closePath();
    };
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 3;
    ctx.shadowOffsetY = 1;
    path();
    ctx.fillStyle = '#d9efff';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = '#0a2238';
    path();
    ctx.stroke();
    ctx.save();
    ctx.scale(0.58, 0.58);
    path();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  private drawDiamond(cx: number, cy: number, r: number, fill: string, stroke: string): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r, cy);
    ctx.lineTo(cx, cy + r);
    ctx.lineTo(cx - r, cy);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = stroke;
    ctx.stroke();
    ctx.restore();
  }
}
