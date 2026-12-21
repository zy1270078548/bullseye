import type { Element, SkillId } from '../sim/types';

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
  shoot: 65,
  ice: 65,
  nova: 110,
  fire: 85,
  boom: 75,
  zap: 70,
  chain: 70,
  laser: 110,
  focus: 140,
  log: 130,
  wind: 150,
  hurricane: 130,
  hit_arcane: 65,
  hit_ice: 65,
  hit_elec: 65,
  hit_wind: 95,
  hit_fire: 75,
  hit_laser: 75,
  hit_log: 85,
  crit: 80,
  immune: 150,
  hurt: 120,
  kill: 55,
  kill_big: 100,
  levelup: 0,
  select: 0,
  win: 0,
  lose: 0,
  boss: 0,
  heartbeat: 850,
};

const HIGH_PRIORITY_SFX = new Set<SfxName>([
  'nova',
  'boom',
  'zap',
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

type NoiseKind = 'white' | 'pink' | 'crackle';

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
  if (skillId === 'thunder' || skillId === 'chain') return 'hit_elec';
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
  if (skillId === 'thunder' || skillId === 'chain' || element === 'lightning') return 'zap';
  if (skillId === 'tornado' || skillId === 'hurricane' || element === 'wind') return 'hurricane';
  return 'boom';
}

/**
 * Layered procedural WebAudio SFX & mastering engine with iOS touch unlock,
 * dedicated compressed/soft-clipped SFX & Music buses, precomputed noise/crackle buffers,
 * priority-aware voice capping, throttling, and pitch jitter.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private sfxInputGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicInputGain: GainNode | null = null;

  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private crackleBuffer: AudioBuffer | null = null;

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
        this.sfxInputGain.gain.setValueAtTime(1.45, t);
        let sfxHead: AudioNode = this.sfxInputGain;
        if (typeof this.ctx.createWaveShaper === 'function') {
          const shaper = this.ctx.createWaveShaper();
          shaper.curve = this.buildSoftClipCurve(1.55);
          shaper.oversample = '2x';
          sfxHead.connect(shaper);
          sfxHead = shaper;
        }
        if (typeof this.ctx.createDynamicsCompressor === 'function') {
          const sfxComp = this.ctx.createDynamicsCompressor();
          sfxComp.threshold.setValueAtTime(-11, t);
          sfxComp.knee.setValueAtTime(10, t);
          sfxComp.ratio.setValueAtTime(5.0, t);
          sfxComp.attack.setValueAtTime(0.002, t);
          sfxComp.release.setValueAtTime(0.09, t);
          sfxHead.connect(sfxComp);
          sfxComp.connect(this.sfxGain);
        } else {
          sfxHead.connect(this.sfxGain);
        }

        // Music mastering chain: full & clear on phone speakers while leaving headroom for SFX transients
        this.musicInputGain.gain.setValueAtTime(1.55, t);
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
        this.pinkNoiseBuffer = this.buildPinkNoiseBuffer(this.ctx);
        this.crackleBuffer = this.buildCrackleBuffer(this.ctx);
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
    if (!this.ctx || !this.sfxInputGain) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    const nowMs = performance.now();
    const minGap = SFX_THROTTLE_MS[name];
    const prev = this.lastPlayed.get(name) ?? 0;
    if (minGap > 0 && nowMs - prev < minGap) return;

    const active = this.activeVoices.get(name) ?? 0;
    if (active >= MAX_CONCURRENT_PER_SFX) return;
    if (this.totalVoices >= MAX_TOTAL_VOICES && !HIGH_PRIORITY_SFX.has(name)) return;

    this.lastPlayed.set(name, nowMs);
    const pj = 0.94 + Math.random() * 0.12;

    let totalDur = 0.14;
    switch (name) {
      // ===== CAST / SKILL LAUNCH =====
      case 'shoot': {
        // Arcane Missile: snappy magical dart "咻!"
        this.tone(980 * pj, 0.065, 'triangle', 0.24, 460 * pj);
        this.tone(1480 * pj, 0.04, 'sine', 0.12, 820 * pj);
        this.sweepNoise('white', 0.045, 0.1, 'highpass', 3000, 4800, 1.0);
        totalDur = 0.08;
        break;
      }
      case 'ice': {
        // Ice Shard cast: crisp crystalline whoosh "嗖—叮!"
        this.sweepNoise('white', 0.085, 0.18, 'bandpass', 2200, 5200, 2.2);
        this.crystalBurst([1880 * pj, 2820 * pj], 0.075, 0.15, 0.014);
        this.tone(620 * pj, 0.055, 'triangle', 0.14, 280 * pj);
        totalDur = 0.11;
        break;
      }
      case 'nova': {
        // Frost Nova (Ice Crystal Cluster): "欻！咔嚓！" erupting ice spires + ground thud
        // 1. Sharp frost rush "欻!"
        this.sweepNoise('white', 0.16, 0.34, 'highpass', 1500, 5800, 1.2, 0, 0.01);
        // 2. Brittle staggered crystal spire eruption "咔嚓咔嚓!"
        this.crystalBurst(
          [1760 * pj, 2540 * pj, 3380 * pj, 4520 * pj],
          0.11,
          0.22,
          0.022,
          0.01,
        );
        // 3. Solid frozen ground crack punch
        this.tone(165 * pj, 0.14, 'sine', 0.34, 46 * pj);
        this.sweepNoise('pink', 0.13, 0.24, 'lowpass', 900, 260, 0.9);
        totalDur = 0.24;
        break;
      }
      case 'fire': {
        // Fireball / Meteor / Grenade launch: warm fiery ignition "呼噗!"
        this.sweepNoise('pink', 0.15, 0.32, 'bandpass', 480, 1450, 1.4, 0, 0.012);
        this.tone(185 * pj, 0.12, 'triangle', 0.28, 68 * pj);
        totalDur = 0.17;
        break;
      }
      case 'boom': {
        // Heavy explosion "轰嘭!!"
        this.tone(150 * pj, 0.24, 'sine', 0.44, 34 * pj);
        this.tone(95 * pj, 0.2, 'triangle', 0.24, 38 * pj);
        this.sweepNoise('pink', 0.28, 0.42, 'lowpass', 1350, 210, 0.9, 0, 0.004);
        this.sweepNoise('white', 0.045, 0.24, 'highpass', 1700, 900, 1.0);
        totalDur = 0.3;
        break;
      }
      case 'zap': {
        // Thunder / Sky Bolt: sharp crack + high-voltage "滋啦噼啪!" + low thunder punch
        this.sweepNoise('crackle', 0.04, 0.32, 'highpass', 1600, 3200, 1.0);
        this.electricArc(0.18, 0.34, 2400 * pj, 74, 0.008);
        this.electricArc(0.08, 0.2, 3600 * pj, 95, 0.065);
        this.tone(145 * pj, 0.17, 'triangle', 0.28, 44 * pj);
        totalDur = 0.22;
        break;
      }
      case 'chain': {
        // Chain Lightning: brisk snappy electric whip "噼滋!"
        this.electricArc(0.12, 0.3, 3000 * pj, 92, 0);
        this.tone(1280 * pj, 0.065, 'sawtooth', 0.12, 340 * pj);
        totalDur = 0.14;
        break;
      }
      case 'laser': {
        // Pulse Laser: piercing high-energy "咻滋——!"
        this.tone(1320 * pj, 0.15, 'sawtooth', 0.18, 440 * pj);
        this.tone(660 * pj, 0.16, 'triangle', 0.18, 260 * pj);
        this.sweepNoise('white', 0.14, 0.2, 'bandpass', 2800, 1400, 3.0);
        totalDur = 0.18;
        break;
      }
      case 'focus': {
        // Focus Beam: concentrated searing energy hum "嗡滋—"
        this.tone(240 * pj, 0.18, 'sawtooth', 0.16, 265 * pj);
        this.tone(486 * pj, 0.18, 'triangle', 0.14, 510 * pj);
        this.sweepNoise('white', 0.16, 0.18, 'bandpass', 2200, 3200, 3.5);
        totalDur = 0.2;
        break;
      }
      case 'log': {
        // Rolling Log launch: weighty timber drop "咚隆!"
        this.tone(135 * pj, 0.16, 'sine', 0.36, 48 * pj);
        this.tone(285 * pj, 0.065, 'triangle', 0.22, 130 * pj);
        this.sweepNoise('pink', 0.2, 0.26, 'lowpass', 480, 180, 1.0);
        totalDur = 0.22;
        break;
      }
      case 'wind': {
        // Tornado: swirling dual-bandpass gust "呼——呜——"
        this.sweepNoise('pink', 0.32, 0.34, 'bandpass', 280, 1180, 3.6, 0, 0.055);
        this.sweepNoise('white', 0.26, 0.16, 'bandpass', 720, 1950, 4.8, 0.04, 0.05);
        totalDur = 0.34;
        break;
      }
      case 'hurricane': {
        // Hurricane: fierce gale-blade sweep "呼唰——!"
        this.sweepNoise('pink', 0.24, 0.36, 'bandpass', 360, 1850, 3.0, 0, 0.03);
        this.sweepNoise('white', 0.12, 0.24, 'highpass', 2400, 4600, 1.4, 0.02, 0.015);
        totalDur = 0.26;
        break;
      }

      // ===== IMPACT / MONSTER HIT FEEDBACK =====
      case 'hit_arcane': {
        // Snappy crisp pop-thud "噗啪!"
        this.tone(440 * pj, 0.052, 'triangle', 0.28, 155 * pj);
        this.sweepNoise('white', 0.032, 0.18, 'bandpass', 2400, 1200, 1.8);
        totalDur = 0.065;
        break;
      }
      case 'hit_ice': {
        // Crisp ice strike "欻咔!"
        this.sweepNoise('white', 0.068, 0.24, 'highpass', 2400, 5600, 1.2);
        this.crystalBurst([2450 * pj, 3580 * pj], 0.055, 0.2, 0.012);
        this.tone(310 * pj, 0.045, 'triangle', 0.2, 125 * pj);
        totalDur = 0.085;
        break;
      }
      case 'hit_elec': {
        // Electric shock on monster "滋啦!"
        this.electricArc(0.11, 0.32, 2850 * pj, 86, 0);
        this.tone(520 * pj, 0.04, 'sawtooth', 0.14, 170 * pj);
        totalDur = 0.12;
        break;
      }
      case 'hit_wind': {
        // Tornado / Hurricane chewing through monsters "呼唰!"
        this.sweepNoise('pink', 0.13, 0.28, 'bandpass', 460, 1650, 3.2, 0, 0.018);
        this.sweepNoise('white', 0.07, 0.16, 'bandpass', 1800, 3400, 2.4, 0.012, 0.01);
        totalDur = 0.14;
        break;
      }
      case 'hit_fire': {
        // Fiery scorch impact "噗哧!"
        this.sweepNoise('pink', 0.1, 0.28, 'bandpass', 1200, 480, 1.3);
        this.tone(215 * pj, 0.065, 'sine', 0.28, 78 * pj);
        totalDur = 0.11;
        break;
      }
      case 'hit_laser': {
        // Plasma sear tick "滋哧!"
        this.sweepNoise('white', 0.075, 0.22, 'bandpass', 3200, 1500, 2.8);
        this.tone(1180 * pj, 0.05, 'triangle', 0.18, 680 * pj);
        totalDur = 0.085;
        break;
      }
      case 'hit_log': {
        // Solid heavy wooden crunch "咚!"
        this.tone(175 * pj, 0.08, 'sine', 0.36, 62 * pj);
        this.sweepNoise('pink', 0.055, 0.24, 'lowpass', 720, 240, 1.0);
        totalDur = 0.095;
        break;
      }
      case 'crit': {
        // Bright rewarding metallic chime layered over hit "锵!"
        this.crystalBurst([1760 * pj, 2637 * pj, 3520 * pj], 0.105, 0.22, 0.008);
        this.tone(880 * pj, 0.06, 'triangle', 0.18, 1320 * pj);
        totalDur = 0.13;
        break;
      }
      case 'immune': {
        // Hollow metallic ricochet "铛!" indicating immunity/block
        this.tone(860 * pj, 0.075, 'triangle', 0.2, 790 * pj);
        this.tone(1320 * pj, 0.065, 'sine', 0.18, 1240 * pj);
        totalDur = 0.09;
        break;
      }

      // ===== COMBAT & UI STATE =====
      case 'hurt': {
        // Wall damaged: heavy crunching alarm thud
        this.tone(150 * pj, 0.18, 'sawtooth', 0.32, 62 * pj);
        this.sweepNoise('pink', 0.14, 0.3, 'lowpass', 950, 260, 1.0);
        totalDur = 0.2;
        break;
      }
      case 'kill': {
        // Crisp rewarding pop-shatter on monster death
        this.tone(360 * pj, 0.055, 'triangle', 0.22, 620 * pj);
        this.tone(185 * pj, 0.05, 'sine', 0.2, 82 * pj);
        this.sweepNoise('white', 0.04, 0.14, 'bandpass', 2200, 3800, 1.8);
        totalDur = 0.075;
        break;
      }
      case 'kill_big': {
        // Elite / Boss takedown: deep boom + bright triumphant burst
        this.tone(140 * pj, 0.24, 'sine', 0.4, 42 * pj);
        this.sweepNoise('pink', 0.2, 0.3, 'lowpass', 1200, 260, 1.0);
        this.crystalBurst([880, 1318.5, 1760], 0.18, 0.22, 0.035, 0.02);
        totalDur = 0.3;
        break;
      }
      case 'levelup': {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        for (let i = 0; i < notes.length; i++) {
          this.tone(notes[i]!, 0.15, 'triangle', 0.26, 0, i * 0.065);
        }
        totalDur = 0.42;
        break;
      }
      case 'select': {
        this.tone(860 * pj, 0.075, 'triangle', 0.22, 1340 * pj);
        this.tone(1720 * pj, 0.04, 'sine', 0.1, 2100 * pj);
        totalDur = 0.095;
        break;
      }
      case 'win': {
        const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
        for (let i = 0; i < notes.length; i++) {
          this.tone(notes[i]!, 0.24, 'triangle', 0.28, 0, i * 0.1);
        }
        totalDur = 0.72;
        break;
      }
      case 'lose': {
        const notes = [392, 329.63, 261.63, 196];
        for (let i = 0; i < notes.length; i++) {
          this.tone(notes[i]!, 0.28, 'sawtooth', 0.2, 0, i * 0.14);
        }
        totalDur = 0.75;
        break;
      }
      case 'boss': {
        this.tone(92, 0.52, 'sawtooth', 0.3, 48);
        this.tone(138, 0.52, 'square', 0.14, 68, 0.05);
        this.sweepNoise('pink', 0.42, 0.24, 'lowpass', 520, 180, 1.0);
        totalDur = 0.56;
        break;
      }
      case 'heartbeat': {
        this.tone(72, 0.11, 'sine', 0.3, 42, 0);
        this.tone(60, 0.13, 'sine', 0.24, 38, 0.18);
        totalDur = 0.35;
        break;
      }
    }

    this.activeVoices.set(name, active + 1);
    this.totalVoices++;
    window.setTimeout(() => {
      const cur = this.activeVoices.get(name) ?? 1;
      this.activeVoices.set(name, Math.max(0, cur - 1));
      this.totalVoices = Math.max(0, this.totalVoices - 1);
    }, Math.ceil(totalDur * 1000));
  }

  private syncVolumes(): void {
    if (!this.masterGain || !this.sfxGain || !this.musicGain || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.masterGain.gain.setValueAtTime(this.muted || this.bgSuspended ? 0 : 1, t);
    // Boost SFX bus makeup gain (1.35x) so combat impacts cut clearly above BGM on mobile speakers
    this.sfxGain.gain.setValueAtTime(this.sfxVolume * 1.35, t);
    // Keep music loud & present on mobile while sitting cleanly under SFX hits
    this.musicGain.gain.setValueAtTime(this.musicVolume * 1.35, t);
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
    const length = Math.max(1, Math.floor(ctx.sampleRate * 1.5));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private buildPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * 1.5));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      const out = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.14;
      b6 = white * 0.115926;
      data[i] = Math.max(-1, Math.min(1, out));
    }
    return buffer;
  }

  /** Sparse sharp electrical impulses + grit for authentic crackling "滋啦" arcs. */
  private buildCrackleBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      const r = Math.random();
      if (r < 0.045) {
        data[i] = (Math.random() < 0.5 ? -1 : 1) * (0.65 + Math.random() * 0.35);
      } else {
        data[i] = (Math.random() * 2 - 1) * 0.22;
      }
    }
    return buffer;
  }

  private getNoiseBuffer(kind: NoiseKind): AudioBuffer | null {
    if (kind === 'pink') return this.pinkNoiseBuffer ?? this.whiteNoiseBuffer;
    if (kind === 'crackle') return this.crackleBuffer ?? this.whiteNoiseBuffer;
    return this.whiteNoiseBuffer;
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

  private sweepNoise(
    kind: NoiseKind,
    dur: number,
    vol: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q = 1.0,
    delay = 0,
    attackSec = 0.005,
  ): void {
    const buf = this.getNoiseBuffer(kind);
    if (!this.ctx || !this.sfxInputGain || !buf) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, t0);
    filter.frequency.setValueAtTime(Math.max(40, freqStart), t0);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + dur);
    }

    const gain = this.ctx.createGain();
    const peak = Math.max(0.0001, vol);
    const atk = Math.min(attackSec, dur * 0.45);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + atk);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxInputGain);
    src.start(t0, Math.random() * 0.6, dur + 0.03);
  }

  /** High-voltage electric arc using crackle buffer + bandpass + rapid AM buzz ("滋啦!"). */
  private electricArc(
    dur: number,
    vol: number,
    centerFreq: number,
    amRateHz: number,
    delay = 0,
  ): void {
    const buf = this.getNoiseBuffer('crackle');
    if (!this.ctx || !this.sfxInputGain || !buf) return;
    const t0 = this.ctx.currentTime + delay;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(Math.max(400, centerFreq), t0);
    bp.frequency.exponentialRampToValueAtTime(Math.max(300, centerFreq * 0.68), t0 + dur);
    bp.Q.setValueAtTime(2.0, t0);

    // Envelope gain
    const env = this.ctx.createGain();
    const peak = Math.max(0.0001, vol);
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(peak, t0 + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    // Rapid AM buzz modulation so the arc crackles & sizzles ("滋啦滋啦")
    const amGain = this.ctx.createGain();
    amGain.gain.setValueAtTime(0.65, t0);
    const lfo = this.ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.setValueAtTime(amRateHz, t0);
    const lfoDepth = this.ctx.createGain();
    lfoDepth.gain.setValueAtTime(0.35, t0);
    lfo.connect(lfoDepth);
    lfoDepth.connect(amGain.gain);

    src.connect(bp);
    bp.connect(amGain);
    amGain.connect(env);
    env.connect(this.sfxInputGain);

    src.start(t0, Math.random() * 0.5, dur + 0.03);
    lfo.start(t0);
    lfo.stop(t0 + dur + 0.03);
  }

  /** Staggered brittle crystalline/metallic partials for Ice Nova "咔嚓!" and Crit "锵!". */
  private crystalBurst(
    freqs: readonly number[],
    dur: number,
    vol: number,
    stepDelay: number,
    delay = 0,
  ): void {
    for (let i = 0; i < freqs.length; i++) {
      const f = freqs[i]!;
      const scale = 1 - i * 0.12;
      this.tone(f, dur * (0.8 + i * 0.1), 'sine', vol * scale, f * 0.94, delay + i * stepDelay);
      this.tone(
        f * 1.49,
        dur * 0.45,
        'triangle',
        vol * scale * 0.42,
        f * 1.38,
        delay + i * stepDelay,
      );
    }
  }
}
