/**
 * Combat call-out titles (v1.3.0): multi-kill and kill-streak announcements.
 * Pure data/helpers shared by the simulation, HUD and unit tests. They do not
 * change any gold, XP or assist rules.
 */

/** Kills by the same hero within this rolling window count as a multi-kill. */
export const MULTI_KILL_WINDOW = 10;

export const MULTI_KILL_TITLES: Record<number, string> = {
  2: '双杀',
  3: '三杀',
  4: '四杀',
  5: '五杀',
};

/** Streak title awarded at an exact kill-streak threshold (3-8). */
export const STREAK_TITLES: Record<number, string> = {
  3: '大杀特杀',
  4: '主宰比赛',
  5: '无人能挡',
  6: '横扫千军',
  7: '天下无双',
  8: '超神',
};

/** Title for a multi-kill count, or null outside 2-5 (five enemies max). */
export function multiKillTitle(count: number): string | null {
  if (!Number.isFinite(count)) return null;
  const n = Math.floor(count);
  return MULTI_KILL_TITLES[n] ?? null;
}

/** Title announced only when the streak first reaches a threshold (3-8). */
export function streakTitleAt(streak: number): string | null {
  if (!Number.isFinite(streak)) return null;
  return STREAK_TITLES[Math.floor(streak)] ?? null;
}

/** Title shown in the kill feed for any streak >= 3 (8+ stays 超神). */
export function streakTitleFor(streak: number): string | null {
  if (!Number.isFinite(streak) || streak < 3) return null;
  const n = Math.floor(streak);
  if (n >= 8) return STREAK_TITLES[8];
  return STREAK_TITLES[n] ?? null;
}
