import type { AudioManager } from './audio';

export type BgmMode = 'stopped' | 'normal' | 'boss';

export const BGM_STEPS_PER_LOOP = 64; // 8 bars * 8 eighth-notes per bar

export interface BgmStepNotes {
  bassHz: number;
  melodyHz: number;
  kick: boolean;
  hat: boolean;
  accent: boolean;
}

// MIDI note -> frequency helper (A4 = 440Hz)
function midiHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// 8-bar Normal Battle loop (A minor / C major pentatonic doodle adventure, 118 BPM)
// 0 = rest; values are MIDI note numbers
const NORMAL_BASS_8BARS: readonly number[] = [
  // Bar 1 (Am)
  45, 0, 52, 0, 45, 0, 52, 0,
  // Bar 2 (F)
  41, 0, 48, 0, 41, 0, 48, 0,
  // Bar 3 (C)
  48, 0, 55, 0, 48, 0, 55, 0,
  // Bar 4 (G)
  43, 0, 50, 0, 43, 0, 50, 0,
  // Bar 5 (Am)
  45, 0, 52, 0, 45, 0, 52, 0,
  // Bar 6 (F)
  41, 0, 48, 0, 41, 0, 48, 0,
  // Bar 7 (Dm)
  50, 0, 45, 0, 50, 0, 45, 0,
  // Bar 8 (E)
  40, 0, 47, 0, 44, 0, 47, 0,
];

const NORMAL_MELODY_8BARS: readonly number[] = [
  // Bar 1: playful whistle motif
  69, 0, 72, 74, 76, 0, 72, 0,
  // Bar 2
  74, 0, 72, 69, 67, 0, 0, 0,
  // Bar 3
  72, 0, 74, 76, 79, 0, 76, 0,
  // Bar 4
  74, 0, 72, 74, 72, 0, 0, 0,
  // Bar 5: climb higher
  76, 0, 79, 81, 79, 0, 76, 0,
  // Bar 6
  74, 76, 74, 72, 69, 0, 0, 0,
  // Bar 7
  74, 0, 72, 69, 72, 0, 74, 0,
  // Bar 8: cadence resolve
  76, 0, 71, 0, 69, 0, 0, 0,
];

// 8-bar Boss Battle loop (A Phrygian / harmonic minor tension march, 144 BPM)
const BOSS_BASS_8BARS: readonly number[] = [
  // Bar 1 (Am driving ostinato)
  45, 45, 45, 46, 45, 45, 43, 45,
  // Bar 2
  45, 45, 48, 45, 46, 45, 43, 40,
  // Bar 3 (F -> E tension)
  41, 41, 41, 43, 41, 41, 40, 41,
  // Bar 4
  40, 40, 44, 40, 47, 44, 40, 0,
  // Bar 5 (Dm)
  50, 50, 50, 52, 50, 50, 48, 45,
  // Bar 6 (C -> Bb)
  48, 48, 46, 46, 45, 45, 43, 41,
  // Bar 7 (E7 pedal)
  40, 40, 47, 40, 44, 40, 47, 44,
  // Bar 8 (turnaround)
  46, 46, 45, 44, 40, 40, 40, 0,
];

const BOSS_MELODY_8BARS: readonly number[] = [
  // Bar 1
  69, 0, 70, 0, 69, 67, 69, 0,
  // Bar 2
  72, 0, 70, 0, 69, 0, 0, 0,
  // Bar 3
  74, 0, 72, 70, 69, 0, 68, 0,
  // Bar 4
  71, 0, 68, 0, 64, 0, 0, 0,
  // Bar 5
  76, 0, 77, 0, 76, 74, 72, 0,
  // Bar 6
  74, 0, 72, 70, 69, 0, 67, 0,
  // Bar 7
  76, 74, 72, 71, 74, 72, 71, 68,
  // Bar 8
  70, 0, 68, 0, 69, 0, 0, 0,
];

export function getBgmStepDurationSec(mode: Exclude<BgmMode, 'stopped'>): number {
  const bpm = mode === 'boss' ? 144 : 118;
  // Eighth-note duration = 60 / bpm / 2
  return 30 / bpm;
}

/**
 * Pure deterministic lookup for a given bar-step in the 8-bar procedural BGM loop.
 */
export function getBgmStepNotes(mode: Exclude<BgmMode, 'stopped'>, rawStep: number): BgmStepNotes {
  const step = ((rawStep % BGM_STEPS_PER_LOOP) + BGM_STEPS_PER_LOOP) % BGM_STEPS_PER_LOOP;
  const barStep = step & 7;
  const bassMidi = mode === 'boss' ? BOSS_BASS_8BARS[step]! : NORMAL_BASS_8BARS[step]!;
  const melMidi = mode === 'boss' ? BOSS_MELODY_8BARS[step]! : NORMAL_MELODY_8BARS[step]!;

  const kick =
    mode === 'boss'
      ? barStep === 0 || barStep === 3 || barStep === 4 || barStep === 6
      : barStep === 0 || barStep === 4;
  const hat = mode === 'boss' ? barStep % 2 === 1 : barStep === 2 || barStep === 6;
  const accent = barStep === 0;

  return {
    bassHz: bassMidi > 0 ? midiHz(bassMidi) : 0,
    melodyHz: melMidi > 0 ? midiHz(melMidi) : 0,
    kick,
    hat,
    accent,
  };
}

/**
 * Procedural WebAudio 8-bar BGM scheduler (05 §9):
 * Routes through AudioManager's musicGain bus (default 40%), supports seamless Normal <-> Boss switching,
 * pauses cleanly on pause/background, and allocates zero long-lived buffers.
 */
export class BgmPlayer {
  private mode: BgmMode = 'stopped';
  private paused = false;
  private stepIndex = 0;
  private nextNoteTime = 0;
  private timerId: number | null = null;

  constructor(private readonly audio: AudioManager) {}

  get currentMode(): BgmMode {
    return this.mode;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  start(mode: Exclude<BgmMode, 'stopped'>): void {
    const modeChanged = this.mode !== mode;
    this.mode = mode;
    this.paused = false;

    if (modeChanged) {
      // Align Boss switch on bar boundary (or reset smoothly from step 0)
      this.stepIndex = 0;
      const bus = this.audio.getMusicBus();
      if (bus) {
        this.nextNoteTime = bus.ctx.currentTime + 0.05;
      }
    }

    this.ensureTimer();
  }

  setMode(mode: Exclude<BgmMode, 'stopped'>): void {
    if (this.mode === 'stopped') {
      this.start(mode);
      return;
    }
    if (this.mode === mode) return;
    this.mode = mode;
    this.stepIndex = 0;
    const bus = this.audio.getMusicBus();
    if (bus) {
      this.nextNoteTime = Math.max(this.nextNoteTime, bus.ctx.currentTime + 0.04);
    }
  }

  pause(): void {
    this.paused = true;
    this.clearTimer();
  }

  resume(): void {
    if (this.mode === 'stopped') return;
    this.paused = false;
    const bus = this.audio.getMusicBus();
    if (bus) {
      this.nextNoteTime = bus.ctx.currentTime + 0.05;
    }
    this.ensureTimer();
  }

  stop(): void {
    this.mode = 'stopped';
    this.paused = false;
    this.stepIndex = 0;
    this.clearTimer();
  }

  private ensureTimer(): void {
    if (this.timerId !== null || typeof window === 'undefined') return;
    this.timerId = window.setInterval(() => this.tick(), 75);
  }

  private clearTimer(): void {
    if (this.timerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private tick(): void {
    if (this.mode === 'stopped' || this.paused) return;
    if (!this.audio.isMusicAudible) return;
    const bus = this.audio.getMusicBus();
    if (!bus || bus.ctx.state !== 'running') return;

    const now = bus.ctx.currentTime;
    if (this.nextNoteTime < now - 0.1) {
      this.nextNoteTime = now + 0.04;
    }

    const stepDur = getBgmStepDurationSec(this.mode);
    const lookahead = 0.22;

    while (this.nextNoteTime < now + lookahead) {
      const notes = getBgmStepNotes(this.mode, this.stepIndex);
      this.scheduleStep(bus.ctx, bus.gain, bus.noiseBuffer, this.nextNoteTime, stepDur, notes);
      this.nextNoteTime += stepDur;
      this.stepIndex = (this.stepIndex + 1) % BGM_STEPS_PER_LOOP;
    }
  }

  private scheduleStep(
    ctx: AudioContext,
    dest: GainNode,
    noiseBuffer: AudioBuffer | null,
    t: number,
    stepDur: number,
    notes: BgmStepNotes,
  ): void {
    const isBoss = this.mode === 'boss';

    // 1. Bass voice
    if (notes.bassHz > 0) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isBoss ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(notes.bassHz, t);

      const vol = isBoss ? 0.14 : 0.18;
      const dur = stepDur * (isBoss ? 0.72 : 1.15);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      if (isBoss) {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(520, t);
        osc.connect(filter);
        filter.connect(gain);
      } else {
        osc.connect(gain);
      }
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }

    // 2. Whistle / Tension lead voice
    if (notes.melodyHz > 0) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isBoss ? 'square' : 'sine';
      osc.frequency.setValueAtTime(notes.melodyHz, t);
      if (!isBoss) {
        // Gentle whistle pitch scoop
        osc.frequency.setValueAtTime(notes.melodyHz * 0.985, t);
        osc.frequency.exponentialRampToValueAtTime(notes.melodyHz, t + 0.03);
      }

      const vol = isBoss ? 0.075 : 0.11;
      const dur = stepDur * (isBoss ? 0.7 : 1.3);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      if (isBoss) {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1400, t);
        osc.connect(filter);
        filter.connect(gain);
      } else {
        osc.connect(gain);
      }
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }

    // 3. Soft kick pulse
    if (notes.kick) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const startFreq = isBoss ? 128 : 108;
      osc.frequency.setValueAtTime(startFreq, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.09);

      const vol = notes.accent ? 0.22 : 0.16;
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + 0.12);
    }

    // 4. Light paper-brush percussion
    if (notes.hat && noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(isBoss ? 3600 : 4800, t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(isBoss ? 0.065 : 0.045, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      src.start(t, (this.stepIndex * 0.13) % 0.7, 0.05);
    }
  }
}
