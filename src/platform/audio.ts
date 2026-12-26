import type { Element, SkillId } from '../sim/types';
import { SFX_SAMPLE_URLS } from './sfxAssets';

export type SfxName =
  // Cast / weapon fire
  | 'shoot'
  | 'ice'
  | 'nova'
  | 'fire'
  | 'boom'
  | 'zap'
  | 'chain'
  | 'laser'
  | 'focus'
  | 'log'
  | 'wind'
  | 'hurricane'
  // Impact / hit feedback
  | 'hit_arcane'
  | 'hit_ice'
  | 'hit_elec'
  | 'hit_wind'
  | 'hit_fire'
  | 'hit_laser'
  | 'hit_log'
  | 'crit'
  | 'immune'
  // Combat & UI state
  | 'hurt'
  | 'kill'
  | 'kill_big'
  | 'levelup'
  | 'select'
  | 'win'
  | 'lose'
  | 'boss'
  | 'heartbeat';

const SFX_THROTTLE_MS: Record<SfxName, number> = {
  shoot: 75,
  ice: 75,
  nova: 120,
  fire: 95,
  boom: 80,
  zap: 80,
  chain: 75,
  laser: 115,
  focus: 150,
  log: 140,
  wind: 220,
  hurricane: 170,
  hit_arcane: 85,
  hit_ice: 70,
  hit_elec: 70,
  hit_wind: 105,
  hit_fire: 80,
  hit_laser: 80,
  hit_log: 90,
  crit: 150,
  immune: 240,
  hurt: 130,
  kill: 60,
  kill_big: 110,
  levelup: 0,
  select: 0,
  win: 0,
  lose: 0,
  boss: 0,
  heartbeat: 850,
};

/** Per-sample mix balance so frequent casts stay pleasant while signature skills & hits punch through. */
const SAMPLE_GAIN: Record<SfxName, number> = {
  shoot: 0.42,
  ice: 0.78,
  nova: 1.05,
  fire: 0.85,
  boom: 1.05,
  zap: 1.0,
  chain: 0.86,
  laser: 0.8,
  focus: 0.72,
  log: 0.9,
  wind: 0.95,
  hurricane: 0.92,
  hit_arcane: 0.62,
  hit_ice: 0.86,
  hit_elec: 0.92,
  hit_wind: 0.82,
  hit_fire: 0.84,
  hit_laser: 0.78,
  hit_log: 0.9,
  crit: 0.62,
  immune: 0.5,
  hurt: 0.95,
  kill: 0.68,
  kill_big: 1.0,
  levelup: 0.92,
  select: 0.65,
  win: 0.95,
  lose: 0.9,
  boss: 1.05,
  heartbeat: 0.85,
};

const TIGHT_PITCH_SFX = new Set<SfxName>(['levelup', 'select', 'boss', 'win', 'lose', 'heartbeat']);

const HIGH_PRIORITY_SFX = new Set<SfxName>([
  'nova',
  'boom',
  'zap',
  'wind',
  'crit',
  'hurt',
  'kill_big',
  'levelup',
  'select',
  'win',
  'lose',
  'boss',
  'heartbeat',
]);

const MAX_CONCURRENT_PER_SFX = 3;
const MAX_TOTAL_VOICES = 16;

interface WebkitWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

/** Map skill cast event to its distinct signature cast SFX. */
export function mapCastSfx(skillId: SkillId): SfxName {
  switch (skillId) {
    case 'ice':
      return 'ice';
    case 'nova':
      return 'nova';
    case 'fireball':
    case 'meteor':
    case 'grenade':
      return 'fire';
    case 'thunder':
      return 'zap';
    case 'chain':
    case 'ball':
      return 'chain';
    case 'pulse':
      return 'laser';
    case 'focus':
      return 'focus';
    case 'log':
      return 'log';
    case 'tornado':
      return 'wind';
    case 'hurricane':
      return 'hurricane';
    case 'missile':
    default:
      return 'shoot';
  }
}

/** Map combat hit event to its distinct elemental/weapon impact SFX. */
export function mapHitSfx(skillId: SkillId, element: Element): SfxName {
  if (skillId === 'log') return 'hit_log';
  if (skillId === 'pulse' || skillId === 'focus') return 'hit_laser';
  if (skillId === 'tornado' || skillId === 'hurricane') return 'hit_wind';
  if (skillId === 'thunder' || skillId === 'chain' || skillId === 'ball') return 'hit_elec';
  if (skillId === 'ice' || skillId === 'nova') return 'hit_ice';
  if (skillId === 'fireball' || skillId === 'meteor' || skillId === 'grenade') return 'hit_fire';

  switch (element) {
    case 'ice':
      return 'hit_ice';
    case 'lightning':
      return 'hit_elec';
    case 'wind':
      return 'hit_wind';
    case 'fire':
      return 'hit_fire';
    case 'light':
      return 'hit_laser';
    case 'physical':
      return 'hit_log';
    default:
      return 'hit_arcane';
  }
}

/** Map explosion event to an appropriate burst SFX so ice/lightning explosions don't sound like fire bombs. */
export function mapExplosionSfx(skillId: SkillId, element: Element): SfxName {
  if (skillId === 'nova' || element === 'ice') return 'nova';
  if (skillId === 'thunder' || skillId === 'chain' || skillId === 'ball' || element === 'lightning') return 'zap';
  if (skillId === 'tornado' || skillId === 'hurricane' || element === 'wind') return 'hurricane';
  return 'boom';
}

/**
 * Sample-first WebAudio SFX & mastering engine:
 * - Decodes and caches 27 studio-trimmed CC0 real foley/elemental `.m4a` samples (~174 KB total)
 * - Routes SFX through a warm soft-clipper + fast DynamicsCompressor for crisp mobile punch
 * - Applies subtle playbackRate jitter, per-SFX throttling, and priority-aware voice capping
 * - Keeps minimal procedural chimes only for fanfare/heartbeat (win / lose / heartbeat)
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private sfxInputGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicInputGain: GainNode | null = null;
  private whiteNoiseBuffer: AudioBuffer | null = null;

  private readonly sampleBuffers = new Map<SfxName, AudioBuffer>();
  private preloadPromise: Promise<number> | null = null;

  private sfxVolume = 0.85;
  private musicVolume = 0.4;
  private muted = false;
  private bgSuspended = false;

  private readonly lastPlayed = new Map<SfxName, number>();
  private readonly activeVoices = new Map<SfxName, number>();
  private totalVoices = 0;

  get isUnlocked(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  get isMuted(): boolean {
    return this.muted;
  }

  get isMusicAudible(): boolean {
    return !this.muted && !this.bgSuspended && this.musicVolume > 0.001;
  }

  get loadedSampleCount(): number {
    return this.sampleBuffers.size;
  }

  get totalSampleCount(): number {
    return Object.keys(SFX_SAMPLE_URLS).length;
  }

  getMusicBus(): { ctx: AudioContext; gain: GainNode; noiseBuffer: AudioBuffer | null } | null {
    if (!this.ctx || !this.musicInputGain) return null;
    return { ctx: this.ctx, gain: this.musicInputGain, noiseBuffer: this.whiteNoiseBuffer };
  }

  unlock(): boolean {
    if (!this.ctx) {
      const AudioCtor = window.AudioContext ?? (window as WebkitWindow).webkitAudioContext;
      if (!AudioCtor) return false;
      try {
        this.ctx = new AudioCtor();
        const t = this.ctx.currentTime;
        this.masterGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();
        this.sfxInputGain = this.ctx.createGain();
        this.musicGain = this.ctx.createGain();
        this.musicInputGain = this.ctx.createGain();

        // SFX mastering chain: drive -> gentle warm soft-clip -> fast punchy limiter -> sfxGain
        this.sfxInputGain.gain.setValueAtTime(1.35, t);
        let sfxHead: AudioNode = this.sfxInputGain;
        if (typeof this.ctx.createWaveShaper === 'function') {
          const shaper = this.ctx.createWaveShaper();
          shaper.curve = this.buildSoftClipCurve(1.4);
          shaper.oversample = '2x';
          sfxHead.connect(shaper);
          sfxHead = shaper;
        }
        if (typeof this.ctx.createDynamicsCompressor === 'function') {
          const sfxComp = this.ctx.createDynamicsCompressor();
          sfxComp.threshold.setValueAtTime(-10, t);
          sfxComp.knee.setValueAtTime(10, t);
          sfxComp.ratio.setValueAtTime(5.0, t);
          sfxComp.attack.setValueAtTime(0.002, t);
          sfxComp.release.setValueAtTime(0.085, t);
          sfxHead.connect(sfxComp);
          sfxComp.connect(this.sfxGain);
        } else {
          sfxHead.connect(this.sfxGain);
        }

        // Music mastering chain: full & clear on phone speakers while leaving headroom for SFX impacts
        this.musicInputGain.gain.setValueAtTime(1.45, t);
        if (typeof this.ctx.createDynamicsCompressor === 'function') {
          const comp = this.ctx.createDynamicsCompressor();
          comp.threshold.setValueAtTime(-14, t);
          comp.knee.setValueAtTime(12, t);
          comp.ratio.setValueAtTime(4.5, t);
          comp.attack.setValueAtTime(0.005, t);
          comp.release.setValueAtTime(0.14, t);
          this.musicInputGain.connect(comp);
          comp.connect(this.musicGain);
        } else {
          this.musicInputGain.connect(this.musicGain);
        }

        this.sfxGain.connect(this.masterGain);
        this.musicGain.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
        this.syncVolumes();

        this.whiteNoiseBuffer = this.buildWhiteNoiseBuffer(this.ctx);
      } catch {
        this.ctx = null;
        return false;
      }
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    void this.preloadSamples();
    return true;
  }

  /** Fetch and decode all CC0 real audio samples into memory once (idempotent). */
  preloadSamples(): Promise<number> {
    if (!this.ctx) return Promise.resolve(0);
    if (this.preloadPromise) return this.preloadPromise;
    const ctx = this.ctx;
    const entries = Object.entries(SFX_SAMPLE_URLS) as [SfxName, string][];

    this.preloadPromise = Promise.all(
      entries.map(async ([name, url]) => {
        if (!url || this.sampleBuffers.has(name)) return;
        try {
          const res = await fetch(url);
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          const decoded = await ctx.decodeAudioData(arr.slice(0));
          this.sampleBuffers.set(name, decoded);
        } catch {
          // Graceful no-op in headless/offline-error environments
        }
      }),
    ).then(() => this.sampleBuffers.size);

    return this.preloadPromise;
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

  play(name: SfxName, opts?: { bypassThrottle?: boolean }): void {
    if (this.muted || this.bgSuspended || this.sfxVolume <= 0) return;
    if (!this.ctx || !this.sfxInputGain) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    const nowMs = performance.now();
    if (!opts?.bypassThrottle) {
      const minGap = SFX_THROTTLE_MS[name];
      const prev = this.lastPlayed.get(name) ?? 0;
      if (minGap > 0 && nowMs - prev < minGap) return;

      const active = this.activeVoices.get(name) ?? 0;
      if (active >= MAX_CONCURRENT_PER_SFX) return;
      if (this.totalVoices >= MAX_TOTAL_VOICES && !HIGH_PRIORITY_SFX.has(name)) return;
    }

    this.lastPlayed.set(name, nowMs);

    // 1. Primary path: play real decoded CC0 audio buffer!
    const sample = this.sampleBuffers.get(name);
    if (sample) {
      this.playSampleBuffer(name, sample);
      return;
    }

    // 2. Non-sampled musical cues (win / lose / heartbeat): clean procedural playback
    let totalDur = 0;
    if (name === 'win') {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      for (let i = 0; i < notes.length; i++) {
        this.tone(notes[i]!, 0.24, 'triangle', 0.26, 0, i * 0.1);
      }
      totalDur = 0.72;
    } else if (name === 'lose') {
      const notes = [392, 329.63, 261.63, 196];
      for (let i = 0; i < notes.length; i++) {
        this.tone(notes[i]!, 0.28, 'sawtooth', 0.18, 0, i * 0.14);
      }
      totalDur = 0.75;
    } else if (name === 'heartbeat') {
      this.tone(72, 0.11, 'sine', 0.3, 42, 0);
      this.tone(60, 0.13, 'sine', 0.24, 38, 0.18);
      totalDur = 0.35;
    } else {
      // Sample is still decoding in the very first milliseconds — stay silent rather than playing 8-bit beeps!
      return;
    }

    this.trackVoice(name, totalDur);
  }

  private playSampleBuffer(name: SfxName, buffer: AudioBuffer): void {
    if (!this.ctx || !this.sfxInputGain) return;
    const t0 = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    // Subtle organic pitch variation so rapid impacts never sound robotic
    const jitter = TIGHT_PITCH_SFX.has(name)
      ? 0.985 + Math.random() * 0.03
      : 0.93 + Math.random() * 0.14;
    src.playbackRate.setValueAtTime(jitter, t0);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(SAMPLE_GAIN[name] ?? 0.85, t0);

    src.connect(gain);
    gain.connect(this.sfxInputGain);
    src.start(t0);

    const dur = buffer.duration / jitter;
    this.trackVoice(name, dur);
  }

  private trackVoice(name: SfxName, durSec: number): void {
    const active = this.activeVoices.get(name) ?? 0;
    this.activeVoices.set(name, active + 1);
    this.totalVoices++;
    window.setTimeout(() => {
      const cur = this.activeVoices.get(name) ?? 1;
      this.activeVoices.set(name, Math.max(0, cur - 1));
      this.totalVoices = Math.max(0, this.totalVoices - 1);
    }, Math.ceil(Math.max(0.05, durSec) * 1000));
  }

  private syncVolumes(): void {
    if (!this.masterGain || !this.sfxGain || !this.musicGain || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.masterGain.gain.setValueAtTime(this.muted || this.bgSuspended ? 0 : 1, t);
    // Reserve mix headroom after the SFX compressor. At 80/40 the signature
    // attacks sit about 4 dB above the score without clipping the stereo sum.
    this.sfxGain.gain.setValueAtTime(this.sfxVolume * 0.59, t);
    this.musicGain.gain.setValueAtTime(this.musicVolume * 1.3, t);
  }

  private buildSoftClipCurve(drive: number): Float32Array<ArrayBuffer> {
    const samples = 512;
    const curve = new Float32Array(new ArrayBuffer(samples * 4));
    const norm = Math.tanh(drive);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / (samples - 1) - 1;
      curve[i] = Math.tanh(x * drive) / norm;
    }
    return curve;
  }

  private buildWhiteNoiseBuffer(ctx: AudioContext): AudioBuffer {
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
    if (!this.ctx || !this.sfxInputGain) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (slideTo > 0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    }
    const peak = Math.max(0.0001, vol);
    const atk = Math.min(0.004, dur * 0.2);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + atk);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(this.sfxInputGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }
}
