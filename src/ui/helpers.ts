/** Small DOM / formatting helpers shared by every UI module. */

export function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function pad2(value: number): string {
  return value < 10 ? `0${Math.floor(value)}` : String(Math.floor(value));
}

/** mm:ss, clamped at zero. Accepts fractional seconds. */
export function fmtTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds + 1e-6));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${pad2(m)}:${pad2(s)}`;
}

/** Rounded-up countdown in mm:ss (00:00 when already elapsed). */
export function fmtCountdown(seconds: number): string {
  return fmtTime(Math.max(0, Math.ceil(seconds - 1e-6)));
}

/** 12345 -> "12,345" */
export function fmtNum(value: number): string {
  const n = Math.round(Number.isFinite(value) ? value : 0);
  return n.toLocaleString('en-US');
}

/** Compact gold: 985 -> "985", 12345 -> "1.2万" */
export function fmtGold(value: number): string {
  const n = Math.round(Number.isFinite(value) ? value : 0);
  if (Math.abs(n) >= 10000) return `${(n / 10000).toFixed(1)}万`;
  return fmtNum(n);
}

/** Cooldown display: 8.4 -> "8.4", 12.2 -> "13" */
export function fmtCd(seconds: number): string {
  if (seconds <= 0) return '';
  if (seconds < 10) return (Math.ceil(seconds * 10) / 10).toFixed(1);
  return String(Math.ceil(seconds));
}

export function pct(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return '0%';
  return `${(value * 100).toFixed(digits)}%`;
}

export function qs<T extends Element = HTMLElement>(parent: ParentNode, selector: string): T {
  const found = parent.querySelector(selector);
  if (!found) throw new Error(`[ui] missing element: ${selector}`);
  return found as T;
}

export function qsa<T extends Element = HTMLElement>(parent: ParentNode, selector: string): T[] {
  return Array.from(parent.querySelectorAll(selector)) as T[];
}

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Kept for backwards compatibility with earlier data files.
 *
 * `src/game/data/heroes.ts` now labels skills and writes every description /
 * tip directly with the gameplay bindings Q/E/R/F (slots 0-3), so this helper
 * is an identity function: text is displayed exactly as authored and must NOT
 * be remapped a second time.
 */
export function remapSkillKeys(text: string): string {
  return text;
}

/** Human readable tier label for towers. */
export function towerTierLabel(tier: number | undefined): string {
  if (tier === 1) return '外塔';
  if (tier === 2) return '内塔';
  return '高地塔';
}

export function laneLabel(lane: string | undefined): string {
  if (lane === 'top') return '上路';
  if (lane === 'mid') return '中路';
  if (lane === 'bottom') return '下路';
  return '';
}

export function monsterLabel(type: string | undefined): string {
  switch (type) {
    case 'blueBuff':
      return '蔚蓝石像';
    case 'redBuff':
      return '绯红石像';
    case 'boar':
      return '山豪';
    case 'beetle':
      return '赤甲';
    case 'tyrant':
      return '暴君';
    case 'overlord':
      return '主宰';
    default:
      return '野怪';
  }
}

export function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/** Trailing-edge throttle helper. */
export function throttle(fn: () => void, ms: number): () => void {
  let last = 0;
  return () => {
    const t = nowMs();
    if (t - last >= ms) {
      last = t;
      fn();
    }
  };
}

/** Strip HTML tags (used for tooltip text extraction if ever needed). */
export function stripTags(html: string): string {
  return html.replace(/<[^>]*>/g, '');
}
