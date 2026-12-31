import { DEFAULT_SETTINGS, STORAGE_KEYS } from '../game/data/constants';
import type { GameSettings, QualityLevel } from '../game/data/constants';
import type { Difficulty } from '../game/sim/types';
import { clamp } from './helpers';

const QUALITIES: QualityLevel[] = ['low', 'medium', 'high'];
const DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard'];

export function cloneSettings(settings: GameSettings): GameSettings {
  return { ...settings };
}

function asRecord(raw: unknown): Record<string, unknown> | null {
  return raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
}

/** Merge a partial / untrusted object over `base`, clamping and type-checking every field. */
export function normalizeSettings(raw: unknown, base: GameSettings = DEFAULT_SETTINGS): GameSettings {
  const input = asRecord(raw);
  const out: GameSettings = { ...base };
  if (!input) return out;

  const vol = (key: 'masterVolume' | 'musicVolume' | 'sfxVolume') => {
    const v = input[key];
    if (typeof v === 'number' && Number.isFinite(v)) out[key] = clamp(v, 0, 1);
  };
  vol('masterVolume');
  vol('musicVolume');
  vol('sfxVolume');

  if (typeof input.quality === 'string' && (QUALITIES as string[]).includes(input.quality)) {
    out.quality = input.quality as QualityLevel;
  }
  if (typeof input.difficulty === 'string' && (DIFFICULTIES as string[]).includes(input.difficulty)) {
    out.difficulty = input.difficulty as Difficulty;
  }
  const bools: (keyof GameSettings)[] = ['cameraShake', 'autoLevel', 'autoAttack', 'autoBuy', 'showDamageNumbers', 'showFps'];
  for (const key of bools) {
    const v = input[key];
    if (typeof v === 'boolean') (out as unknown as Record<string, unknown>)[key] = v;
  }
  return out;
}

/** Read persisted settings; returns `{}` when unavailable/corrupt. */
export function loadStoredSettings(): Partial<GameSettings> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(STORAGE_KEYS.settings);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return asRecord(parsed) ?? {};
  } catch {
    return {};
  }
}

/** Persist settings to localStorage (best effort; never throws). */
export function saveStoredSettings(settings: GameSettings): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
  } catch {
    /* storage unavailable (private mode / quota) — settings stay in memory */
  }
}

/** Resolve initial settings: defaults <- persisted <- explicit overrides. */
export function resolveInitialSettings(overrides?: Partial<GameSettings>): GameSettings {
  const stored = normalizeSettings(loadStoredSettings(), DEFAULT_SETTINGS);
  return normalizeSettings(overrides, stored);
}

/** Apply a partial update on top of the current settings (normalised). */
export function applySettingsPatch(current: GameSettings, patch: Partial<GameSettings>): GameSettings {
  return normalizeSettings(patch, current);
}
