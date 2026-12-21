import type { AudioManager } from './audio';

export type BgmMode = 'stopped' | 'menu' | 'normal' | 'boss';
export type ActiveBgmMode = Exclude<BgmMode, 'stopped'>;

export const BGM_STEPS_PER_LOOP = 64; // 8 bars * 8 eighth-notes per bar

export interface BgmStepNotes {
  bassHz: number;
  melodyHz: number;
  /** Primary 16th-note chord arpeggio voice (triggers on step start). */
  arpHz: number;
  /** Secondary 16th-note chord arpeggio voice (triggers halfway through the 8th-note step). */
  arp2Hz: number;
  /** Bar-downbeat chord pad / gothic organ triad frequencies (empty on non-downbeats). */
  padHz: readonly number[];
  kick: boolean;
  snare: boolean;
  hat: boolean;
  accent: boolean;
}

// MIDI note -> frequency helper (A4 = 440Hz)
function midiHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// ---------- Theme 1: Menu / Arcane Camp (96 BPM, Am -> Fmaj7 -> Dm9 -> E7sus4 -> Am -> C -> F -> E7) ----------
const MENU_BASS_8BARS: readonly number[] = [
  45, 0, 0, 0, 52, 0, 0, 0, // Bar 1: Am
  41, 0, 0, 0, 48, 0, 0, 0, // Bar 2: Fmaj7
  50, 0, 0, 0, 45, 0, 0, 0, // Bar 3: Dm
  40, 0, 0, 0, 47, 0, 44, 0, // Bar 4: E7
  45, 0, 0, 0, 52, 0, 0, 0, // Bar 5: Am
  48, 0, 0, 0, 55, 0, 0, 0, // Bar 6: C
  41, 0, 0, 0, 48, 0, 45, 0, // Bar 7: F
  40, 0, 0, 0, 44, 0, 47, 0, // Bar 8: E7
];

const MENU_MELODY_8BARS: readonly number[] = [
  0, 0, 76, 0, 72, 0, 71, 0, // Bar 1: gentle arcane celesta motif
  69, 0, 0, 0, 72, 0, 0, 0, // Bar 2
  74, 0, 76, 0, 77, 0, 76, 0, // Bar 3
  71, 0, 0, 0, 0, 0, 68, 0, // Bar 4
  69, 0, 72, 0, 76, 0, 81, 0, // Bar 5: rise to A5
  79, 0, 0, 0, 76, 0, 72, 0, // Bar 6
  74, 0, 72, 0, 69, 0, 71, 0, // Bar 7
  68, 0, 71, 0, 76, 0, 0, 0, // Bar 8: smooth turnaround
];

const MENU_CHORDS_8BARS: readonly (readonly [number, number, number])[] = [
  [57, 60, 64], // Am
  [53, 57, 60], // F
  [50, 53, 57], // Dm
  [52, 56, 59], // E
  [57, 60, 64], // Am
  [60, 64, 67], // C
  [53, 57, 60], // F
  [52, 56, 59], // E
];

// ---------- Theme 2: Normal Battle (128 BPM, Dark Indie Pixel Roguelike — Vampire Survivors / Castlevania vibe) ----------
const NORMAL_BASS_8BARS: readonly number[] = [
  45, 0, 57, 0, 45, 0, 52, 0, // Bar 1: Am octave bounce
  41, 0, 53, 0, 41, 0, 48, 0, // Bar 2: F
  48, 0, 60, 0, 48, 0, 55, 0, // Bar 3: C
  43, 0, 55, 0, 43, 0, 50, 0, // Bar 4: G
  45, 0, 57, 0, 45, 0, 52, 0, // Bar 5: Am
  41, 0, 53, 0, 41, 0, 48, 0, // Bar 6: F
  50, 0, 62, 0, 50, 0, 57, 0, // Bar 7: Dm
  40, 0, 52, 0, 44, 0, 47, 0, // Bar 8: E7 turnaround
];

const NORMAL_MELODY_8BARS: readonly number[] = [
  // Bar 1: bold heroic minor hook
  69, 0, 72, 76, 81, 0, 79, 76,
  // Bar 2: answer phrase
  77, 0, 76, 72, 74, 0, 69, 0,
  // Bar 3: uplifting climb
  72, 0, 74, 76, 79, 0, 84, 79,
  // Bar 4: tension pause
  74, 0, 76, 74, 71, 0, 67, 0,
  // Bar 5: soaring high peak
  69, 0, 76, 81, 84, 0, 83, 81,
  // Bar 6: cascading 16-bit run
  77, 79, 77, 76, 72, 0, 69, 0,
  // Bar 7: dramatic minor push
  74, 0, 77, 81, 79, 77, 76, 74,
  // Bar 8: harmonic minor cadence into loop
  76, 0, 71, 74, 76, 0, 68, 0,
];

const NORMAL_CHORDS_8BARS: readonly (readonly [number, number, number])[] = [
  [57, 60, 64], // Am
  [53, 57, 60], // F
  [60, 64, 67], // C
  [55, 59, 62], // G
  [57, 60, 64], // Am
  [53, 57, 60], // F
  [50, 53, 57], // Dm
  [52, 56, 59], // E
];

// ---------- Theme 3: Boss Battle (150 BPM, Gothic Castlevania Organ & Driving Phrygian Ostinato) ----------
const BOSS_BASS_8BARS: readonly number[] = [
  45, 45, 45, 46, 45, 45, 43, 45, // Bar 1: Am Phrygian gallop
  45, 45, 48, 45, 46, 45, 43, 40, // Bar 2
  41, 41, 41, 43, 41, 41, 40, 41, // Bar 3: F -> E
  40, 40, 44, 40, 47, 44, 40, 0, // Bar 4: E7
  50, 50, 50, 52, 50, 50, 48, 45, // Bar 5: Dm
  46, 46, 46, 48, 46, 45, 43, 41, // Bar 6: Bb -> F
  40, 40, 47, 40, 44, 40, 47, 44, // Bar 7: E7 pedal
  46, 46, 45, 44, 40, 40, 40, 0, // Bar 8: intense turnaround
];

const BOSS_MELODY_8BARS: readonly number[] = [
  // Bar 1: menacing gothic fanfare
  69, 0, 70, 0, 69, 67, 69, 72,
  // Bar 2
  76, 0, 74, 72, 70, 0, 69, 0,
  // Bar 3: descending fury
  77, 0, 76, 74, 72, 0, 69, 68,
  // Bar 4: dominant shriek
  71, 0, 76, 0, 74, 71, 68, 0,
  // Bar 5: climax surge
  74, 0, 77, 81, 82, 0, 81, 77,
  // Bar 6
  82, 0, 81, 79, 77, 0, 74, 72,
  // Bar 7: shredding harmonic minor run
  76, 74, 72, 71, 76, 74, 72, 71,
  // Bar 8: dramatic resolve
  76, 0, 80, 0, 81, 0, 0, 0,
];

const BOSS_CHORDS_8BARS: readonly (readonly [number, number, number])[] = [
  [57, 60, 64], // Am
  [57, 58, 64], // Am(b9)
  [53, 57, 60], // F
  [52, 56, 59], // E
  [50, 53, 57], // Dm
  [58, 62, 65], // Bb
  [52, 56, 59], // E
  [52, 56, 62], // E7
];

export function getBgmStepDurationSec(mode: ActiveBgmMode): number {
  const bpm = mode === 'boss' ? 150 : mode === 'menu' ? 96 : 128;
  // Eighth-note duration = 60 / bpm / 2
  return 30 / bpm;
}

/**
 * Pure deterministic lookup for a given 8th-note step in our 5-track 16-bit dark pixel BGM engine.
 */
export function getBgmStepNotes(mode: ActiveBgmMode, rawStep: number): BgmStepNotes {
  const step = ((rawStep % BGM_STEPS_PER_LOOP) + BGM_STEPS_PER_LOOP) % BGM_STEPS_PER_LOOP;
  const barIdx = (step >> 3) & 7;
  const barStep = step & 7;

  const bassTable =
    mode === 'boss' ? BOSS_BASS_8BARS : mode === 'menu' ? MENU_BASS_8BARS : NORMAL_BASS_8BARS;
  const melTable =
    mode === 'boss' ? BOSS_MELODY_8BARS : mode === 'menu' ? MENU_MELODY_8BARS : NORMAL_MELODY_8BARS;
  const chordTable =
    mode === 'boss' ? BOSS_CHORDS_8BARS : mode === 'menu' ? MENU_CHORDS_8BARS : NORMAL_CHORDS_8BARS;

  const bassMidi = bassTable[step]!;
  const melMidi = melTable[step]!;
  const chord = chordTable[barIdx]!;

  // Sparkling 16th-note arpeggio pattern cycling cleanly through chord triad + octave
  const arpPattern =
    mode === 'menu'
      ? [0, 1, 2, 1, 2, 3, 2, 1]
      : mode === 'boss'
        ? [0, 2, 1, 3, 2, 1, 3, 2]
        : [0, 1, 2, 3, 2, 1, 2, 3];
  const noteFromIdx = (idx: number): number => (idx === 3 ? chord[0] + 12 : chord[idx]!);
  const arp1Midi = noteFromIdx(arpPattern[barStep]!);
  const arp2Midi = noteFromIdx(arpPattern[(barStep + 1) & 7]!);

  // Downbeat pad / gothic organ triad
  const padHz: number[] =
    barStep === 0 ? [midiHz(chord[0]), midiHz(chord[1]), midiHz(chord[2])] : [];

  const kick =
    mode === 'boss'
      ? barStep === 0 || barStep === 3 || barStep === 4 || barStep === 6
      : mode === 'menu'
        ? barStep === 0
        : barStep === 0 || barStep === 4 || (barIdx % 2 === 1 && barStep === 6);
  const snare =
    mode === 'boss'
      ? barStep === 2 || barStep === 6 || (barIdx === 7 && barStep === 7)
      : mode === 'menu'
        ? false
        : barStep === 2 || barStep === 6;
  const hat = mode === 'boss' ? true : mode === 'menu' ? barStep === 4 : barStep % 2 === 1;
  const accent = barStep === 0;

  return {
    bassHz: bassMidi > 0 ? midiHz(bassMidi) : 0,
    melodyHz: melMidi > 0 ? midiHz(melMidi) : 0,
    arpHz: midiHz(arp1Midi + (mode === 'menu' ? 12 : 0)),
    arp2Hz: mode === 'menu' ? 0 : midiHz(arp2Midi),
    padHz,
    kick,
    snare,
    hat,
    accent,
  };
}

/**
 * 5-Track 16-bit Dark Pixel Chiptune BGM Player with built-in atmospheric delay echo
 * and seamless optional custom MP3/OGG track hook (`setCustomTrackUrl`).
 */
export class BgmPlayer {
  private mode: BgmMode = 'stopped';
  private paused = false;
  private stepIndex = 0;
  private nextNoteTime = 0;
  private timerId: number | null = null;

  // Lightweight shared delay echo send attached lazily once per AudioContext
  private echoCtxRef: AudioContext | null = null;
  private echoSend: GainNode | null = null;

  // Optional custom MP3/OGG track URLs (drop-in upgrade path if user adds custom audio files later)
  private readonly customTrackUrls = new Map<ActiveBgmMode, string>();
  private readonly customBuffers = new Map<ActiveBgmMode, AudioBuffer>();
  private customSource: AudioBufferSourceNode | null = null;

  constructor(private readonly audio: AudioManager) {}

  get currentMode(): BgmMode {
    return this.mode;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  /** Registers an optional external MP3/OGG URL for a given BGM mode (with automatic synth fallback). */
  setCustomTrackUrl(mode: ActiveBgmMode, url: string): void {
    this.customTrackUrls.set(mode, url);
  }

  start(mode: ActiveBgmMode): void {
    const modeChanged = this.mode !== mode;
    this.mode = mode;
    this.paused = false;

    if (modeChanged) {
      this.stopCustomSource();
      this.stepIndex = 0;
      const bus = this.audio.getMusicBus();
      if (bus) {
        this.nextNoteTime = bus.ctx.currentTime + 0.05;
      }
      this.tryStartCustomTrack(mode);
    }

    this.ensureTimer();
  }

  setMode(mode: ActiveBgmMode): void {
    if (this.mode === 'stopped') {
      this.start(mode);
      return;
    }
    if (this.mode === mode) return;
    this.stopCustomSource();
    this.mode = mode;
    this.stepIndex = 0;
    const bus = this.audio.getMusicBus();
    if (bus) {
      this.nextNoteTime = Math.max(this.nextNoteTime, bus.ctx.currentTime + 0.04);
    }
    this.tryStartCustomTrack(mode);
  }

  pause(): void {
    this.paused = true;
    this.clearTimer();
    this.stopCustomSource();
  }

  resume(): void {
    if (this.mode === 'stopped') return;
    this.paused = false;
    const bus = this.audio.getMusicBus();
    if (bus) {
      this.nextNoteTime = bus.ctx.currentTime + 0.05;
    }
    this.tryStartCustomTrack(this.mode);
    this.ensureTimer();
  }

  stop(): void {
    this.mode = 'stopped';
    this.paused = false;
    this.stepIndex = 0;
    this.clearTimer();
    this.stopCustomSource();
  }

  private stopCustomSource(): void {
    if (this.customSource) {
      try {
        this.customSource.stop();
        this.customSource.disconnect();
      } catch {
        // Ignore already-stopped source
      }
      this.customSource = null;
    }
  }

  private tryStartCustomTrack(mode: ActiveBgmMode): void {
    const url = this.customTrackUrls.get(mode);
    if (!url) return;
    const bus = this.audio.getMusicBus();
    if (!bus) return;

    const cached = this.customBuffers.get(mode);
    if (cached) {
      this.playCustomBuffer(bus.ctx, bus.gain, cached);
      return;
    }
    if (typeof fetch === 'undefined') return;
    void fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((ab) => (ab ? bus.ctx.decodeAudioData(ab) : null))
      .then((decoded) => {
        if (!decoded) return;
        this.customBuffers.set(mode, decoded);
        if (this.mode === mode && !this.paused) {
          this.playCustomBuffer(bus.ctx, bus.gain, decoded);
        }
      })
      .catch(() => {
        // Stay seamlessly on 16-bit procedural chiptune synth fallback
      });
  }

  private playCustomBuffer(ctx: AudioContext, dest: GainNode, buffer: AudioBuffer): void {
    this.stopCustomSource();
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.connect(dest);
    src.start();
    this.customSource = src;
  }

  private ensureEchoBus(ctx: AudioContext, dest: GainNode): GainNode {
    if (this.echoCtxRef === ctx && this.echoSend) return this.echoSend;
    this.echoCtxRef = ctx;
    const send = ctx.createGain();
    send.gain.setValueAtTime(0.32, ctx.currentTime);

    const delay = ctx.createDelay(0.6);
    delay.delayTime.setValueAtTime(0.24, ctx.currentTime);

    const fb = ctx.createGain();
    fb.gain.setValueAtTime(0.26, ctx.currentTime);

    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.setValueAtTime(2200, ctx.currentTime);

    send.connect(delay);
    delay.connect(tone);
    tone.connect(dest);
    tone.connect(fb);
    fb.connect(delay);

    this.echoSend = send;
    return send;
  }

  private ensureTimer(): void {
    if (this.timerId !== null || typeof window === 'undefined') return;
    this.timerId = window.setInterval(() => this.tick(), 60);
  }

  private clearTimer(): void {
    if (this.timerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private tick(): void {
    if (this.mode === 'stopped' || this.paused) return;
    if (this.customSource) return; // External MP3 loop is actively playing
    if (!this.audio.isMusicAudible) return;
    const bus = this.audio.getMusicBus();
    if (!bus || bus.ctx.state !== 'running') return;

    const now = bus.ctx.currentTime;
    if (this.nextNoteTime < now - 0.12) {
      this.nextNoteTime = now + 0.04;
    }

    const stepDur = getBgmStepDurationSec(this.mode);
    const lookahead = 0.22;
    const echo = this.ensureEchoBus(bus.ctx, bus.gain);

    while (this.nextNoteTime < now + lookahead) {
      const notes = getBgmStepNotes(this.mode, this.stepIndex);
      this.scheduleStep(bus.ctx, bus.gain, echo, bus.noiseBuffer, this.nextNoteTime, stepDur, notes);
      this.nextNoteTime += stepDur;
      this.stepIndex = (this.stepIndex + 1) % BGM_STEPS_PER_LOOP;
    }
  }

  private scheduleStep(
    ctx: AudioContext,
    dest: GainNode,
    echo: GainNode,
    noiseBuffer: AudioBuffer | null,
    t: number,
    stepDur: number,
    notes: BgmStepNotes,
  ): void {
    const isBoss = this.mode === 'boss';
    const isMenu = this.mode === 'menu';

    // 1. Warm Analog Pad / Gothic Pipe Organ Chord on bar downbeats
    if (notes.padHz.length > 0) {
      const chordDur = stepDur * 7.6;
      for (let i = 0; i < notes.padHz.length; i++) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();
        osc.type = isBoss ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(notes.padHz[i]!, t);
        osc.detune.setValueAtTime((i - 1) * (isBoss ? 7 : 4), t);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(isBoss ? 1450 : isMenu ? 850 : 1050, t);

        const vol = isBoss ? 0.038 : isMenu ? 0.046 : 0.032;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(vol, t + (isBoss ? 0.03 : 0.12));
        gain.gain.setValueAtTime(vol * 0.85, t + chordDur * 0.72);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + chordDur);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(dest);
        osc.start(t);
        osc.stop(t + chordDur + 0.03);
      }
    }

    // 2. Punchy Filtered Synth Bass
    if (notes.bassHz > 0) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      osc.type = isMenu ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(notes.bassHz, t);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(isBoss ? 680 : isMenu ? 420 : 620, t);
      filter.frequency.exponentialRampToValueAtTime(isBoss ? 260 : 210, t + stepDur * 0.85);

      const vol = isBoss ? 0.14 : isMenu ? 0.14 : 0.16;
      const dur = stepDur * (isBoss ? 0.76 : isMenu ? 2.4 : 1.15);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }

    // 3. Sparkling 16th-Note Harp / Chiptune Chord Arpeggio (routed to dry + echo!)
    const playArp = (hz: number, startAt: number, amp: number): void => {
      if (hz <= 0) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      osc.type = isMenu ? 'triangle' : 'square';
      osc.frequency.setValueAtTime(hz, startAt);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(isMenu ? 2600 : isBoss ? 1900 : 2100, startAt);

      const dur = stepDur * (isMenu ? 1.45 : 0.46);
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.linearRampToValueAtTime(amp, startAt + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      gain.connect(echo);
      osc.start(startAt);
      osc.stop(startAt + dur + 0.02);
    };
    playArp(notes.arpHz, t, isMenu ? 0.068 : isBoss ? 0.038 : 0.042);
    if (notes.arp2Hz > 0) {
      playArp(notes.arp2Hz, t + stepDur * 0.5, isBoss ? 0.032 : 0.035);
    }

    // 4. Detuned Dual-Oscillator 16-bit Heroic Lead (warm console pulse + echo!)
    if (notes.melodyHz > 0) {
      const dur = stepDur * (isMenu ? 1.85 : isBoss ? 0.85 : 1.15);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(isBoss ? 2400 : isMenu ? 2800 : 2200, t);
      filter.frequency.exponentialRampToValueAtTime(isBoss ? 1150 : 1200, t + dur);

      const gain = ctx.createGain();
      const vol = isBoss ? 0.088 : isMenu ? 0.082 : 0.092;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      filter.connect(gain);
      gain.connect(dest);
      gain.connect(echo);

      const osc1 = ctx.createOscillator();
      osc1.type = isMenu ? 'sine' : 'square';
      osc1.frequency.setValueAtTime(notes.melodyHz, t);
      osc1.detune.setValueAtTime(isMenu ? 0 : 5, t);
      osc1.connect(filter);
      osc1.start(t);
      osc1.stop(t + dur + 0.02);

      const osc2 = ctx.createOscillator();
      osc2.type = isBoss ? 'sawtooth' : 'triangle';
      osc2.frequency.setValueAtTime(notes.melodyHz * (isMenu ? 2 : 1), t);
      osc2.detune.setValueAtTime(isMenu ? 3 : -5, t);
      const subGain = ctx.createGain();
      subGain.gain.setValueAtTime(isMenu ? 0.25 : 0.55, t);
      osc2.connect(subGain);
      subGain.connect(filter);
      osc2.start(t);
      osc2.stop(t + dur + 0.02);
    }

    // 5. Crisp Electronic Arcade Percussion (Kick + Snappy Snare + Hi-Hat)
    if (notes.kick) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const startFreq = isBoss ? 142 : isMenu ? 92 : 124;
      osc.frequency.setValueAtTime(startFreq, t);
      osc.frequency.exponentialRampToValueAtTime(38, t + 0.095);

      const vol = isMenu ? 0.11 : notes.accent ? 0.24 : 0.18;
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + 0.13);
    }

    if (notes.snare && noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(isBoss ? 2200 : 1850, t);
      filter.Q.setValueAtTime(1.1, t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(isBoss ? 0.12 : 0.095, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      src.start(t, (this.stepIndex * 0.17) % 0.65, 0.12);
    }

    if (notes.hat && noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(isBoss ? 4800 : 6200, t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(isMenu ? 0.022 : isBoss ? 0.055 : 0.042, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      src.start(t, (this.stepIndex * 0.13) % 0.7, 0.045);
    }
  }
}
