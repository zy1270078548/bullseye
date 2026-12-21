export type SfxName =
  | 'shoot'
  | 'ice'
  | 'fire'
  | 'boom'
  | 'zap'
  | 'laser'
  | 'log'
  | 'wind'
  | 'hurt'
  | 'kill'
  | 'levelup'
  | 'select'
  | 'win'
  | 'lose'
  | 'boss'
  | 'heartbeat';

const SFX_THROTTLE_MS: Record<SfxName, number> = {
  shoot: 60,
  ice: 60,
  fire: 80,
  boom: 80,
  zap: 80,
  laser: 120,
  log: 140,
  wind: 120,
  hurt: 120,
  kill: 50,
  levelup: 0,
  select: 0,
  win: 0,
  lose: 0,
  boss: 0,
  heartbeat: 850,
};

const MAX_CONCURRENT_PER_SFX = 4;

interface WebkitWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

/**
 * Procedural WebAudio synthesizer with iOS touch unlock, master/sfx/music buses,
 * reusable 1s white-noise buffer, throttling, concurrency cap, and ±4% pitch jitter.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicInputGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private sfxVolume = 0.8;
  private musicVolume = 0.4;
  private muted = false;
  private bgSuspended = false;

  private readonly lastPlayed = new Map<SfxName, number>();
  private readonly activeVoices = new Map<SfxName, number>();

  get isUnlocked(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  get isMuted(): boolean {
    return this.muted;
  }

  get isMusicAudible(): boolean {
    return !this.muted && !this.bgSuspended && this.musicVolume > 0.001;
  }

  getMusicBus(): { ctx: AudioContext; gain: GainNode; noiseBuffer: AudioBuffer | null } | null {
    if (!this.ctx || !this.musicInputGain) return null;
    return { ctx: this.ctx, gain: this.musicInputGain, noiseBuffer: this.noiseBuffer };
  }

  unlock(): boolean {
    if (!this.ctx) {
      const AudioCtor = window.AudioContext ?? (window as WebkitWindow).webkitAudioContext;
      if (!AudioCtor) return false;
      try {
        this.ctx = new AudioCtor();
        this.masterGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();
        this.musicGain = this.ctx.createGain();
        this.musicInputGain = this.ctx.createGain();
        // Drive music into a clean studio limiter/compressor so mobile phone speakers sound full & loud without clipping
        this.musicInputGain.gain.setValueAtTime(1.65, this.ctx.currentTime);
        if (typeof this.ctx.createDynamicsCompressor === 'function') {
          const comp = this.ctx.createDynamicsCompressor();
          comp.threshold.setValueAtTime(-14, this.ctx.currentTime);
          comp.knee.setValueAtTime(12, this.ctx.currentTime);
          comp.ratio.setValueAtTime(4.5, this.ctx.currentTime);
          comp.attack.setValueAtTime(0.005, this.ctx.currentTime);
          comp.release.setValueAtTime(0.14, this.ctx.currentTime);
          this.musicInputGain.connect(comp);
          comp.connect(this.musicGain);
        } else {
          this.musicInputGain.connect(this.musicGain);
        }
        this.sfxGain.connect(this.masterGain);
        this.musicGain.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
        this.syncVolumes();
        this.noiseBuffer = this.buildNoiseBuffer(this.ctx);
      } catch {
        this.ctx = null;
        return false;
      }
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return true;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncVolumes();
  }

  setSfxVolume(vol: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, vol));
    this.syncVolumes();
  }

  setMusicVolume(vol: number): void {
    this.musicVolume = Math.max(0, Math.min(1, vol));
    this.syncVolumes();
  }

  suspendForBackground(): void {
    this.bgSuspended = true;
    this.syncVolumes();
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => {});
    }
  }

  resumeFromBackground(): void {
    this.bgSuspended = false;
    this.syncVolumes();
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  play(name: SfxName): void {
    if (this.muted || this.bgSuspended || this.sfxVolume <= 0) return;
    if (!this.ctx || !this.sfxGain) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    const nowMs = performance.now();
    const minGap = SFX_THROTTLE_MS[name];
    const prev = this.lastPlayed.get(name) ?? 0;
    if (minGap > 0 && nowMs - prev < minGap) return;

    const active = this.activeVoices.get(name) ?? 0;
    if (active >= MAX_CONCURRENT_PER_SFX) return;

    this.lastPlayed.set(name, nowMs);
    const pitchJitter = 0.96 + Math.random() * 0.08;

    let totalDur = 0.12;
    switch (name) {
      case 'shoot':
        this.tone(720 * pitchJitter, 0.06, 'square', 0.08, 420 * pitchJitter);
        totalDur = 0.08;
        break;
      case 'ice':
        this.tone(1100 * pitchJitter, 0.07, 'triangle', 0.1, 700 * pitchJitter);
        this.noise(0.05, 0.04, 0, 2600);
        totalDur = 0.09;
        break;
      case 'fire':
      case 'boom':
        this.noise(0.24, 0.22, 0, 700);
        this.tone(110 * pitchJitter, 0.22, 'sine', 0.2, 45 * pitchJitter);
        totalDur = 0.26;
        break;
      case 'zap':
        this.noise(0.1, 0.14, 0, 1800);
        this.tone(190 * pitchJitter, 0.12, 'sawtooth', 0.1, 60 * pitchJitter);
        totalDur = 0.14;
        break;
      case 'laser':
        this.tone(400 * pitchJitter, 0.18, 'sawtooth', 0.08, 430 * pitchJitter);
        totalDur = 0.2;
        break;
      case 'log':
        this.noise(0.18, 0.14, 0, 320);
        this.tone(95 * pitchJitter, 0.16, 'triangle', 0.14, 65 * pitchJitter);
        totalDur = 0.2;
        break;
      case 'wind':
        this.noise(0.2, 0.12, 0, 1200);
        this.tone(260 * pitchJitter, 0.18, 'sine', 0.06, 420 * pitchJitter);
        totalDur = 0.22;
        break;
      case 'hurt':
        this.tone(140 * pitchJitter, 0.16, 'sawtooth', 0.2, 70 * pitchJitter);
        this.noise(0.1, 0.15, 0, 900);
        totalDur = 0.18;
        break;
      case 'kill':
        this.tone(300 * pitchJitter, 0.055, 'triangle', 0.11, 180 * pitchJitter);
        totalDur = 0.07;
        break;
      case 'levelup': {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        for (let i = 0; i < notes.length; i++) {
          this.tone(notes[i]!, 0.14, 'triangle', 0.18, 0, i * 0.07);
        }
        totalDur = 0.4;
        break;
      }
      case 'select':
        this.tone(880 * pitchJitter, 0.08, 'square', 0.14, 1320 * pitchJitter);
        totalDur = 0.1;
        break;
      case 'win': {
        const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
        for (let i = 0; i < notes.length; i++) {
          this.tone(notes[i]!, 0.22, 'triangle', 0.2, 0, i * 0.11);
        }
        totalDur = 0.7;
        break;
      }
      case 'lose': {
        const notes = [392, 329.63, 261.63, 196];
        for (let i = 0; i < notes.length; i++) {
          this.tone(notes[i]!, 0.28, 'sawtooth', 0.16, 0, i * 0.15);
        }
        totalDur = 0.75;
        break;
      }
      case 'boss':
        this.tone(90, 0.5, 'sawtooth', 0.24, 50);
        this.tone(140, 0.5, 'square', 0.1, 70, 0.05);
        totalDur = 0.55;
        break;
      case 'heartbeat':
        this.tone(68, 0.11, 'sine', 0.2, 42, 0);
        this.tone(58, 0.13, 'sine', 0.16, 38, 0.18);
        totalDur = 0.35;
        break;
    }

    this.activeVoices.set(name, active + 1);
    window.setTimeout(() => {
      const cur = this.activeVoices.get(name) ?? 1;
      this.activeVoices.set(name, Math.max(0, cur - 1));
    }, Math.ceil(totalDur * 1000));
  }

  private syncVolumes(): void {
    if (!this.masterGain || !this.sfxGain || !this.musicGain || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.masterGain.gain.setValueAtTime(this.muted || this.bgSuspended ? 0 : 1, t);
    this.sfxGain.gain.setValueAtTime(this.sfxVolume, t);
    // Boost music bus makeup gain (1.45x) so mobile speakers sound clearly audible even at low media volume
    this.musicGain.gain.setValueAtTime(this.musicVolume * 1.45, t);
  }

  private buildNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private tone(
    freq: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    slideTo = 0,
    delay = 0,
  ): void {
    if (!this.ctx || !this.sfxGain) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (slideTo > 0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    }
    gain.gain.setValueAtTime(Math.max(0.0001, vol), t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  private noise(dur: number, vol: number, delay = 0, filterFreq = 0): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.0001, vol), t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    if (filterFreq > 0) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterFreq, t0);
      src.connect(filter);
      filter.connect(gain);
    } else {
      src.connect(gain);
    }

    gain.connect(this.sfxGain);
    src.start(t0, Math.random() * 0.5, dur + 0.02);
  }
}
