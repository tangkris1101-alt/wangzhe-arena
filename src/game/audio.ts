import type { SfxName, SimEvent } from './sim/types';

type MusicMood = 'menu' | 'battle' | 'victory' | 'defeat';

/**
 * Fully procedural audio: every SFX and the ambient score are synthesised with
 * the Web Audio API, so the game ships with zero third-party audio assets.
 * Audio is unlocked on the first user gesture to respect autoplay policies.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private unlocked = false;
  private masterVolume = 0.8;
  private musicVolume = 0.45;
  private sfxVolume = 0.8;
  private musicMood: MusicMood = 'menu';
  private musicTimer: number | null = null;
  private musicStep = 0;
  private nextNoteTime = 0;
  /** While true the score is fully stopped (covers any paused game overlay). */
  private musicPaused = false;
  private lastPlayed = new Map<string, number>();
  private disposed = false;

  get isUnlocked(): boolean {
    return this.unlocked;
  }

  get isMusicPaused(): boolean {
    return this.musicPaused;
  }

  setVolumes(master: number, music: number, sfx: number): void {
    this.masterVolume = Math.max(0, Math.min(1, master));
    this.musicVolume = Math.max(0, Math.min(1, music));
    this.sfxVolume = Math.max(0, Math.min(1, sfx));
    if (this.masterGain && this.ctx) {
      const t = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime(this.masterVolume, t, 0.03);
      // While paused the music bus is detached; the new volume is applied when
      // playback resumes and the bus is rebuilt.
      if (!this.musicPaused) this.musicGain?.gain.setTargetAtTime(this.musicVolume, t, 0.03);
      this.sfxGain?.gain.setTargetAtTime(this.sfxVolume, t, 0.03);
    }
  }

  /** Must be called from a user gesture (click/keydown). */
  unlock(): void {
    if (this.unlocked || this.disposed) return;
    try {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.masterGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.masterGain.gain.value = this.masterVolume;
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer();
      this.unlocked = true;
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      this.startMusic(this.musicMood);
    } catch (err) {
      console.warn('[audio] unlock failed', err);
    }
  }

  private createNoiseBuffer(): AudioBuffer | null {
    if (!this.ctx) return null;
    const length = Math.floor(this.ctx.sampleRate * 1.2);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  // ---------------------------------------------------------------------------
  // SFX synthesis
  // ---------------------------------------------------------------------------

  private tone(
    freq: number,
    duration: number,
    opts: {
      type?: OscillatorType;
      gain?: number;
      slideTo?: number;
      delay?: number;
      attack?: number;
      filter?: number;
      detune?: number;
    } = {},
  ): void {
    if (!this.ctx || !this.sfxGain) return;
    const t0 = this.ctx.currentTime + (opts.delay ?? 0);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (opts.slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.slideTo), t0 + duration);
    if (opts.detune) osc.detune.value = opts.detune;
    const peak = Math.max(0.0001, opts.gain ?? 0.18);
    const attack = opts.attack ?? 0.008;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    let node: AudioNode = osc;
    if (opts.filter) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = opts.filter;
      osc.connect(filter);
      node = filter;
    }
    node.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  }

  private noise(
    duration: number,
    opts: { gain?: number; filter?: number; filterType?: BiquadFilterType; delay?: number; slideTo?: number; q?: number } = {},
  ): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const t0 = this.ctx.currentTime + (opts.delay ?? 0);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = opts.filterType ?? 'lowpass';
    filter.frequency.setValueAtTime(opts.filter ?? 1200, t0);
    if (opts.slideTo) filter.frequency.exponentialRampToValueAtTime(Math.max(30, opts.slideTo), t0 + duration);
    filter.Q.value = opts.q ?? 0.8;
    const gain = this.ctx.createGain();
    const peak = Math.max(0.0001, opts.gain ?? 0.15);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(t0);
    src.stop(t0 + duration + 0.03);
  }

  play(name: SfxName, volume = 1): void {
    if (!this.unlocked || !this.ctx || this.disposed) return;
    const now = performance.now();
    const throttleMs: Partial<Record<SfxName, number>> = {
      hit: 45,
      attack: 55,
      arrow: 60,
      sword: 70,
      punch: 70,
      magic: 80,
      fire: 90,
      ice: 90,
      lightning: 100,
      explosion: 90,
      tower: 120,
      skill: 70,
      heal: 120,
      shield: 120,
      stun: 120,
      dash: 90,
      coin: 50,
      click: 30,
      hover: 40,
    };
    const minGap = throttleMs[name] ?? 0;
    const last = this.lastPlayed.get(name) ?? 0;
    if (minGap > 0 && now - last < minGap) return;
    this.lastPlayed.set(name, now);
    const v = Math.max(0, Math.min(1.5, volume));
    switch (name) {
      case 'click':
        this.tone(880, 0.07, { type: 'sine', gain: 0.12 * v, slideTo: 620 });
        this.tone(1320, 0.04, { type: 'triangle', gain: 0.05 * v, delay: 0.01 });
        break;
      case 'hover':
        this.tone(1180, 0.035, { type: 'sine', gain: 0.045 * v });
        break;
      case 'error':
        this.tone(170, 0.14, { type: 'square', gain: 0.08 * v, slideTo: 110 });
        break;
      case 'attack':
        this.noise(0.09, { gain: 0.12 * v, filter: 1800, slideTo: 500 });
        this.tone(150, 0.1, { type: 'sine', gain: 0.12 * v, slideTo: 70 });
        break;
      case 'hit':
        this.noise(0.08, { gain: 0.14 * v, filter: 2200, slideTo: 700 });
        this.tone(190, 0.09, { type: 'triangle', gain: 0.1 * v, slideTo: 90 });
        break;
      case 'sword':
        this.noise(0.12, { gain: 0.13 * v, filter: 5200, filterType: 'bandpass', slideTo: 1600, q: 2 });
        this.tone(1760, 0.16, { type: 'triangle', gain: 0.07 * v, slideTo: 880 });
        break;
      case 'punch':
        this.tone(110, 0.16, { type: 'sine', gain: 0.24 * v, slideTo: 45 });
        this.noise(0.08, { gain: 0.12 * v, filter: 700 });
        break;
      case 'arrow':
        this.noise(0.14, { gain: 0.1 * v, filter: 3600, filterType: 'bandpass', slideTo: 900, q: 2 });
        this.tone(980, 0.12, { type: 'triangle', gain: 0.08 * v, slideTo: 420 });
        break;
      case 'magic':
        this.tone(520, 0.22, { type: 'sine', gain: 0.1 * v, slideTo: 1040 });
        this.tone(780, 0.26, { type: 'triangle', gain: 0.07 * v, slideTo: 1560, delay: 0.04 });
        this.noise(0.2, { gain: 0.04 * v, filter: 4200, filterType: 'highpass' });
        break;
      case 'fire':
        this.noise(0.35, { gain: 0.16 * v, filter: 900, slideTo: 200 });
        this.tone(90, 0.3, { type: 'sawtooth', gain: 0.08 * v, slideTo: 50 });
        break;
      case 'ice':
        this.tone(1560, 0.18, { type: 'sine', gain: 0.08 * v, slideTo: 2100 });
        this.tone(2090, 0.22, { type: 'triangle', gain: 0.06 * v, slideTo: 2600, delay: 0.03 });
        break;
      case 'lightning':
        this.noise(0.16, { gain: 0.16 * v, filter: 5200, filterType: 'highpass', slideTo: 1800 });
        this.tone(220, 0.1, { type: 'sawtooth', gain: 0.08 * v, slideTo: 880 });
        break;
      case 'explosion':
        this.noise(0.55, { gain: 0.28 * v, filter: 900, slideTo: 80 });
        this.tone(70, 0.5, { type: 'sine', gain: 0.25 * v, slideTo: 30 });
        break;
      case 'heal':
        [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.32, { type: 'sine', gain: 0.075 * v, delay: i * 0.07 }));
        break;
      case 'shield':
        this.tone(660, 0.3, { type: 'triangle', gain: 0.1 * v, slideTo: 990 });
        this.tone(1320, 0.35, { type: 'sine', gain: 0.06 * v, delay: 0.04 });
        break;
      case 'stun':
        this.tone(420, 0.3, { type: 'square', gain: 0.07 * v, slideTo: 260 });
        this.tone(520, 0.3, { type: 'sine', gain: 0.07 * v, slideTo: 320, delay: 0.08 });
        break;
      case 'dash':
        this.noise(0.22, { gain: 0.14 * v, filter: 2600, filterType: 'bandpass', slideTo: 600, q: 1.4 });
        break;
      case 'tower':
        this.tone(240, 0.22, { type: 'sawtooth', gain: 0.1 * v, slideTo: 720 });
        this.noise(0.16, { gain: 0.08 * v, filter: 3200, filterType: 'highpass' });
        break;
      case 'towerDestroy':
        this.noise(0.9, { gain: 0.32 * v, filter: 1100, slideTo: 70 });
        this.tone(85, 0.8, { type: 'sine', gain: 0.28 * v, slideTo: 28 });
        this.tone(220, 0.5, { type: 'sawtooth', gain: 0.08 * v, slideTo: 60, delay: 0.08 });
        break;
      case 'death':
        this.tone(330, 0.5, { type: 'triangle', gain: 0.13 * v, slideTo: 82 });
        this.noise(0.3, { gain: 0.08 * v, filter: 800, slideTo: 200 });
        break;
      case 'levelUp':
        [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.35, { type: 'triangle', gain: 0.085 * v, delay: i * 0.075 }));
        break;
      case 'buy':
        this.tone(1319, 0.12, { type: 'triangle', gain: 0.1 * v });
        this.tone(1760, 0.2, { type: 'sine', gain: 0.09 * v, delay: 0.07 });
        break;
      case 'coin':
        this.tone(1568, 0.08, { type: 'triangle', gain: 0.07 * v });
        this.tone(2093, 0.12, { type: 'sine', gain: 0.06 * v, delay: 0.04 });
        break;
      case 'recall':
        [392, 523, 659, 784].forEach((f, i) => this.tone(f, 0.5, { type: 'sine', gain: 0.06 * v, delay: i * 0.12 }));
        break;
      case 'respawn':
        [392, 523, 659].forEach((f, i) => this.tone(f, 0.6, { type: 'triangle', gain: 0.08 * v, delay: i * 0.08 }));
        break;
      case 'boss':
        this.tone(65, 1.2, { type: 'sawtooth', gain: 0.2 * v, slideTo: 42 });
        this.tone(98, 1.0, { type: 'triangle', gain: 0.12 * v, slideTo: 65, delay: 0.12 });
        this.noise(0.8, { gain: 0.1 * v, filter: 400, slideTo: 100 });
        break;
      case 'firstBlood':
        this.tone(196, 0.5, { type: 'sawtooth', gain: 0.12 * v, slideTo: 392 });
        this.tone(392, 0.7, { type: 'triangle', gain: 0.12 * v, delay: 0.12 });
        this.tone(587, 0.8, { type: 'sine', gain: 0.1 * v, delay: 0.22 });
        this.noise(0.3, { gain: 0.12 * v, filter: 1600, slideTo: 300 });
        break;
      case 'victory':
        [392, 523, 659, 784, 1047, 1319].forEach((f, i) => {
          this.tone(f, 0.9, { type: 'triangle', gain: 0.12 * v, delay: i * 0.13 });
          this.tone(f / 2, 0.9, { type: 'sine', gain: 0.08 * v, delay: i * 0.13 });
        });
        break;
      case 'defeat':
        [392, 349, 311, 262, 196].forEach((f, i) => {
          this.tone(f, 1.0, { type: 'triangle', gain: 0.12 * v, delay: i * 0.16 });
          this.tone(f / 2, 1.0, { type: 'sine', gain: 0.08 * v, delay: i * 0.16 });
        });
        break;
      case 'announce':
        this.tone(523, 0.6, { type: 'sine', gain: 0.08 * v });
        this.tone(784, 0.7, { type: 'triangle', gain: 0.06 * v, delay: 0.06 });
        break;
      case 'ping':
        this.tone(988, 0.12, { type: 'sine', gain: 0.1 * v, slideTo: 1175 });
        this.tone(1319, 0.16, { type: 'triangle', gain: 0.09 * v, delay: 0.08 });
        break;
      case 'skill':
      default:
        this.tone(440, 0.18, { type: 'triangle', gain: 0.09 * v, slideTo: 880 });
        this.noise(0.16, { gain: 0.07 * v, filter: 2600, filterType: 'bandpass', slideTo: 900 });
        break;
    }
  }

  // ---------------------------------------------------------------------------
  // Procedural music
  // ---------------------------------------------------------------------------

  /**
   * Pause or resume the background score. Pausing clears the scheduler and
   * detaches the music bus, so already-scheduled notes (sustained pads can
   * ring for seconds) fall silent immediately. Resuming restarts the current
   * mood; SFX stay available throughout.
   */
  setMusicPaused(paused: boolean): void {
    if (this.musicPaused === paused) return;
    this.musicPaused = paused;
    if (!this.unlocked || !this.ctx || this.disposed) return;
    if (paused) this.stopMusic();
    else this.startMusic(this.musicMood);
  }

  private ensureMusicGain(): void {
    if (this.musicGain || !this.ctx || !this.masterGain) return;
    const gain = this.ctx.createGain();
    gain.gain.value = this.musicVolume;
    gain.connect(this.masterGain);
    this.musicGain = gain;
  }

  private releaseMusicGain(): void {
    const gain = this.musicGain;
    if (!gain) return;
    this.musicGain = null;
    try {
      gain.disconnect();
    } catch {
      /* Node already detached. */
    }
  }

  startMusic(mood: MusicMood): void {
    this.musicMood = mood;
    if (!this.unlocked || !this.ctx || this.disposed) return;
    // Rebuild the bus for every mood change so notes scheduled for the
    // previous mood cannot bleed into the new one.
    this.stopMusic();
    if (this.musicPaused) return;
    this.ensureMusicGain();
    if (!this.musicGain) return;
    this.musicStep = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.1;
    this.musicTimer = window.setInterval(() => this.scheduleMusic(), 90);
  }

  stopMusic(): void {
    if (this.musicTimer != null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    this.releaseMusicGain();
  }

  private scheduleMusic(): void {
    if (!this.ctx || !this.musicGain || this.disposed) return;
    const lookahead = 0.25;
    while (this.nextNoteTime < this.ctx.currentTime + lookahead) {
      this.scheduleStep(this.musicStep, this.nextNoteTime);
      const bpm = this.musicMood === 'battle' ? 104 : this.musicMood === 'victory' ? 112 : this.musicMood === 'defeat' ? 66 : 72;
      const stepDur = 60 / bpm / 2;
      this.nextNoteTime += stepDur;
      this.musicStep++;
    }
  }

  private scheduleStep(step: number, time: number): void {
    if (!this.ctx || !this.musicGain) return;
    const mood = this.musicMood;
    // Chord progressions (MIDI notes) — D minor / F major colour.
    const progressions: Record<MusicMood, number[][]> = {
      menu: [
        [50, 57, 62, 65],
        [46, 53, 58, 62],
        [43, 50, 55, 58],
        [45, 52, 57, 60],
      ],
      battle: [
        [50, 57, 62, 65],
        [48, 55, 60, 64],
        [46, 53, 58, 62],
        [45, 52, 57, 60],
      ],
      victory: [
        [50, 57, 62, 65],
        [53, 60, 65, 69],
        [55, 62, 67, 71],
        [57, 64, 69, 73],
      ],
      defeat: [
        [50, 57, 62, 65],
        [46, 53, 58, 62],
        [43, 50, 55, 58],
        [45, 52, 57, 60],
      ],
    };
    const prog = progressions[mood];
    const bar = Math.floor(step / 8) % prog.length;
    const chord = prog[bar];
    const beat = step % 8;
    const midiToFreq = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
    const isBattle = mood === 'battle';
    const isVictory = mood === 'victory';
    const isDefeat = mood === 'defeat';
    // Pad: soft sustained chord at the start of each bar.
    if (beat === 0) {
      for (const note of chord) {
        this.musicTone(midiToFreq(note), 2.4, 'triangle', 0.035, time, 900);
        this.musicTone(midiToFreq(note - 12), 2.6, 'sine', 0.045, time, 500);
      }
    }
    // Arpeggio / pluck.
    const arpPattern = isBattle ? [0, 2, 1, 3, 2, 1, 3, 2] : isVictory ? [0, 1, 2, 3, 2, 1, 2, 3] : [0, 2, 1, 3, 0, 2, 3, 1];
    const arpNote = chord[arpPattern[beat] % chord.length] + 12;
    const arpGain = isBattle ? 0.055 : isDefeat ? 0.035 : 0.045;
    this.musicTone(midiToFreq(arpNote), 0.42, isBattle ? 'triangle' : 'sine', arpGain, time, 2400);
    if (isBattle && beat % 2 === 0) {
      // Low pulse / drum.
      this.musicNoise(0.12, 0.11, 180, time);
      this.musicTone(midiToFreq(chord[0] - 24), 0.22, 'sine', 0.11, time, 160);
    }
    if (isBattle && beat === 4) {
      this.musicNoise(0.16, 0.07, 1600, time, 'bandpass');
    }
    if (isVictory && beat % 2 === 0) {
      this.musicTone(midiToFreq(chord[0] + 24), 0.5, 'sine', 0.04, time, 3000);
    }
    if (isDefeat && beat === 0) {
      this.musicTone(midiToFreq(chord[0] - 12), 2.8, 'sawtooth', 0.025, time, 300);
    }
  }

  private musicTone(freq: number, duration: number, type: OscillatorType, gainValue: number, time: number, filterFreq = 1200): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainValue), time + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + duration + 0.05);
  }

  private musicNoise(duration: number, gainValue: number, filterFreq: number, time: number, type: BiquadFilterType = 'lowpass'): void {
    if (!this.ctx || !this.musicGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainValue, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    src.start(time);
    src.stop(time + duration + 0.03);
  }

  // ---------------------------------------------------------------------------
  // Event mapping
  // ---------------------------------------------------------------------------

  handleEvents(events: SimEvent[]): void {
    if (!this.unlocked) return;
    for (const event of events) {
      switch (event.type) {
        case 'sfx':
          this.play(event.name, event.volume ?? 1);
          break;
        case 'basicAttack':
          if (event.tower) this.play('tower', 0.7);
          else if (event.heroId) this.play(event.ranged ? 'arrow' : 'sword', 0.75);
          else this.play('attack', 0.35);
          break;
        case 'damage':
          this.play('hit', event.crit ? 0.9 : 0.45);
          break;
        case 'skillCast':
          this.play('skill', 0.8);
          break;
        case 'aoe':
          this.play('explosion', 0.55);
          break;
        case 'heal':
          this.play('heal', 0.55);
          break;
        case 'shield':
          this.play('shield', 0.55);
          break;
        case 'status':
          if (event.kind === 'stun' || event.kind === 'charm' || event.kind === 'knockup') this.play('stun', 0.6);
          break;
        case 'dash':
          this.play('dash', 0.55);
          break;
        case 'death':
          this.play('death', event.kind === 'hero' ? 0.9 : 0.5);
          break;
        case 'towerShot':
          this.play('tower', 0.55);
          break;
        case 'towerDestroyed':
          this.play('towerDestroy', 1);
          break;
        case 'crystalDestroyed':
          this.play('explosion', 1.2);
          break;
        case 'kill':
          this.play(event.firstBlood ? 'firstBlood' : 'death', 1);
          break;
        case 'ping':
          this.play('ping', 0.8);
          break;
        case 'levelUp':
          this.play('levelUp', 0.8);
          break;
        case 'itemBought':
          this.play('buy', 0.8);
          break;
        case 'recallStart':
          this.play('recall', 0.7);
          break;
        case 'respawn':
          this.play('respawn', 0.7);
          break;
        case 'monsterSpawn':
          if (event.monsterType === 'tyrant' || event.monsterType === 'overlord') this.play('boss', 0.9);
          break;
        case 'monsterKilled':
          this.play('coin', 0.7);
          break;
        case 'buff':
          this.play('coin', 0.6);
          break;
        case 'matchEnd':
          this.play(event.winner === 'blue' ? 'victory' : 'defeat', 1);
          break;
        case 'announcement':
          if (
            event.kind === 'firstBlood' ||
            event.kind === 'objective' ||
            event.kind === 'boss' ||
            event.kind === 'tower' ||
            event.kind === 'multiKill' ||
            event.kind === 'streak'
          ) {
            this.play('announce', event.kind === 'multiKill' ? 0.9 : 0.75);
          }
          break;
        default:
          break;
      }
    }
  }

  dispose(): void {
    this.disposed = true;
    this.stopMusic();
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
    this.unlocked = false;
  }
}
