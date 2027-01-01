import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '../../src/game/audio';

/**
 * Minimal Web Audio stand-in: enough graph bookkeeping to tell the long-lived
 * master / SFX / music buses apart from the per-note gain nodes the score
 * creates, so tests can prove the music bus is really silent while paused.
 */

class FakeParam {
  value = 0;
  setValueAtTime(v: number): this {
    this.value = v;
    return this;
  }
  exponentialRampToValueAtTime(): this {
    return this;
  }
  setTargetAtTime(v: number): this {
    this.value = v;
    return this;
  }
  cancelScheduledValues(): this {
    return this;
  }
}

class FakeNode {
  connected: FakeNode[] = [];
  disconnected = false;
  connect<T extends FakeNode>(dest: T): T {
    this.connected.push(dest);
    return dest;
  }
  disconnect(): void {
    this.disconnected = true;
    for (const dest of this.connected) dest.connected = dest.connected.filter((n) => n !== this);
    this.connected = [];
  }
}

class FakeGain extends FakeNode {
  gain = new FakeParam();
}

class FakeFilter extends FakeNode {
  type = 'lowpass';
  frequency = new FakeParam();
  Q = { value: 1 };
}

class FakeOscillator extends FakeNode {
  type = 'sine';
  frequency = new FakeParam();
  detune = { value: 0 };
  start(): void {}
  stop(): void {}
}

class FakeBufferSource extends FakeNode {
  buffer: unknown = null;
  loop = false;
  start(): void {}
  stop(): void {}
}

class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  static reset(): void {
    FakeAudioContext.instances = [];
  }
  currentTime = 0;
  state = 'running';
  sampleRate = 48_000;
  destination = new FakeNode();
  gains: FakeGain[] = [];
  oscillators: FakeOscillator[] = [];
  sources: FakeBufferSource[] = [];
  constructor() {
    FakeAudioContext.instances.push(this);
  }
  createGain(): FakeGain {
    const g = new FakeGain();
    this.gains.push(g);
    return g;
  }
  createOscillator(): FakeOscillator {
    const o = new FakeOscillator();
    this.oscillators.push(o);
    return o;
  }
  createBiquadFilter(): FakeFilter {
    return new FakeFilter();
  }
  createBuffer(_channels: number, length: number): { getChannelData: () => Float32Array } {
    return { getChannelData: () => new Float32Array(length) };
  }
  createBufferSource(): FakeBufferSource {
    const s = new FakeBufferSource();
    this.sources.push(s);
    return s;
  }
  resume(): Promise<void> {
    return Promise.resolve();
  }
  close(): Promise<void> {
    return Promise.resolve();
  }
}

function installFakeWindow(): void {
  vi.stubGlobal('window', {
    AudioContext: FakeAudioContext,
    setInterval: (fn: () => void, ms?: number): number => globalThis.setInterval(fn, ms) as unknown as number,
    clearInterval: (id: number): void => globalThis.clearInterval(id as unknown as ReturnType<typeof setInterval>),
  });
}

/** Advance both the scheduler timer and the audio clock together. */
function advance(ctx: FakeAudioContext, ms: number): void {
  ctx.currentTime += ms / 1000;
  vi.advanceTimersByTime(ms);
}

/** Long-lived gains wired straight into master: [sfx] or [sfx, music]. */
function buses(ctx: FakeAudioContext): FakeGain[] {
  const master = ctx.gains[0];
  return ctx.gains.filter((g) => g !== master && g.connected.includes(master));
}

describe('AudioManager music pause', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeAudioContext.reset();
    installFakeWindow();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('stops music scheduling and detaches the music bus while paused, then resumes', () => {
    const audio = new AudioManager();
    audio.unlock();
    const ctx = FakeAudioContext.instances[0];
    audio.startMusic('battle');
    advance(ctx, 1000);

    expect(buses(ctx)).toHaveLength(2);
    const firstMusic = buses(ctx)[1];
    expect(firstMusic.gain.value).toBeCloseTo(0.45, 5);
    const playing = ctx.oscillators.length;
    expect(playing).toBeGreaterThan(0);

    audio.setMusicPaused(true);
    expect(audio.isMusicPaused).toBe(true);
    expect(firstMusic.disconnected).toBe(true);
    expect(buses(ctx)).toHaveLength(1); // SFX bus only; music detached
    const pausedAt = ctx.oscillators.length;
    advance(ctx, 2500);
    // No new notes were scheduled while paused, even after 2.5 seconds.
    expect(ctx.oscillators.length).toBe(pausedAt);

    // UI / SFX feedback still works while the score is silent.
    audio.play('click');
    expect(ctx.oscillators.length).toBeGreaterThan(pausedAt);
    const afterSfx = ctx.oscillators.length;

    // A volume change while paused must not resurrect the old bus; the new
    // music volume is applied when playback resumes.
    audio.setVolumes(0.7, 0.9, 0.6);
    audio.setMusicPaused(false);
    expect(audio.isMusicPaused).toBe(false);
    expect(buses(ctx)).toHaveLength(2);
    const resumedMusic = buses(ctx)[1];
    expect(resumedMusic).not.toBe(firstMusic);
    expect(resumedMusic.gain.value).toBeCloseTo(0.9, 5);
    advance(ctx, 1000);
    expect(ctx.oscillators.length).toBeGreaterThan(afterSfx);

    // Regen events are visual-only: they must not trigger a heal SFX.
    const beforeRegen = ctx.oscillators.length;
    audio.handleEvents([{ type: 'regen', time: 1, targetId: 1, amount: 12, pos: { x: 0, z: 0 } }]);
    expect(ctx.oscillators.length).toBe(beforeRegen);

    audio.dispose();
  });

  it('respects a pause set before the first gesture unlocks audio', () => {
    const audio = new AudioManager();
    audio.setMusicPaused(true);
    audio.unlock();
    const ctx = FakeAudioContext.instances[0];

    // Only the SFX bus exists; the score never starts while paused.
    expect(buses(ctx)).toHaveLength(1);
    advance(ctx, 1500);
    expect(ctx.oscillators).toHaveLength(0);

    audio.setMusicPaused(false);
    expect(buses(ctx)).toHaveLength(2);
    advance(ctx, 1000);
    expect(ctx.oscillators.length).toBeGreaterThan(0);
    audio.dispose();
  });

  it('remembers a mood change requested while paused and plays it on resume', () => {
    const audio = new AudioManager();
    audio.unlock();
    const ctx = FakeAudioContext.instances[0];
    audio.startMusic('battle');
    advance(ctx, 800);

    audio.setMusicPaused(true);
    const pausedAt = ctx.oscillators.length;
    audio.startMusic('victory');
    advance(ctx, 800);
    expect(ctx.oscillators.length).toBe(pausedAt);
    expect((audio as unknown as { musicMood: string }).musicMood).toBe('victory');

    audio.setMusicPaused(false);
    advance(ctx, 800);
    expect(ctx.oscillators.length).toBeGreaterThan(pausedAt);
    expect(buses(ctx)).toHaveLength(2);
    audio.dispose();
  });

  it('ignores repeated pause/unpause requests and resumes with the menu score', () => {
    const audio = new AudioManager();
    audio.unlock();
    const ctx = FakeAudioContext.instances[0];
    audio.startMusic('menu');
    advance(ctx, 500);
    audio.setMusicPaused(true);
    audio.setMusicPaused(true);
    advance(ctx, 500);
    const pausedAt = ctx.oscillators.length;
    advance(ctx, 500);
    expect(ctx.oscillators.length).toBe(pausedAt);
    audio.setMusicPaused(false);
    audio.setMusicPaused(false);
    advance(ctx, 500);
    expect(ctx.oscillators.length).toBeGreaterThan(pausedAt);
    expect(buses(ctx)).toHaveLength(2);
    audio.dispose();
  });
});
