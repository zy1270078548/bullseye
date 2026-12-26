import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '../src/platform/audio';
import { BgmPlayer } from '../src/platform/bgm';

const slowDecode = () => new Promise((resolve) => setTimeout(() => resolve({ duration: 60 }), 500));

// Observe the audio graph at the Web Audio boundary without playing or downloading tracks.
function musicBus() {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
  const now = Date.now();
  const fetchTrack = vi
    .fn()
    .mockResolvedValue({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) });
  vi.stubGlobal('fetch', fetchTrack);
  const decodeAudioData = vi.fn().mockResolvedValue({ duration: 60 });
  const synth = vi.fn();
  const param = { setValueAtTime() {}, exponentialRampToValueAtTime() {} };
  const node = { connect() {}, disconnect() {} };
  const createGain = () => ({
    ...node,
    gain: {
      ...param,
      value: 1,
      cancelScheduledValues() {},
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
    },
  });
  const makeSource = () => ({
    ...node,
    loop: false,
    loopStart: 0,
    loopEnd: 0,
    connect: vi.fn((gain: ReturnType<typeof createGain>) => gain),
    start: vi.fn(),
    stop: vi.fn(),
  });
  const sources: ReturnType<typeof makeSource>[] = [];
  const ctx = {
    state: 'running',
    get currentTime() {
      return (Date.now() - now) / 1000;
    },
    decodeAudioData,
    createGain,
    createBufferSource() {
      const source = makeSource();
      sources.push(source);
      return source;
    },
    createDelay: () => ({ ...node, delayTime: param }),
    createBiquadFilter: () => ({ ...node, frequency: param, Q: param }),
    createOscillator: () => ({ ...node, frequency: param, detune: param, start: synth, stop() {} }),
  };
  const audio = new AudioManager();
  vi.spyOn(audio, 'getMusicBus').mockReturnValue({
    ctx: ctx as unknown as AudioContext,
    gain: createGain() as unknown as GainNode,
    noiseBuffer: null,
  });
  const player = new BgmPlayer(audio);
  return { player, sources, decodeAudioData, synth, ctx, fetchTrack };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('External BGM playback', () => {
  it('fades in and crossfades the battle loop when the boss arrives', async () => {
    const { player, sources, ctx, synth, decodeAudioData, fetchTrack } = musicBus();
    player.setCustomTrackUrl('normal', 'battle.ogg');
    player.setCustomTrackUrl('boss', 'boss.ogg');
    player.start('normal');
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchTrack.mock.calls[0]![0]).toBe('battle.ogg');
    const battle = sources[0]!;
    expect(battle.loop).toBe(true);
    const gain = battle.connect.mock.calls[0]![0].gain;
    expect(gain.setValueAtTime).toHaveBeenCalledWith(0, ctx.currentTime);
    const ramp = gain.linearRampToValueAtTime;
    expect(ramp.mock.lastCall?.[0]).toBeGreaterThan(0);
    expect(ramp.mock.lastCall?.[1]).toBeGreaterThan(ctx.currentTime);

    await vi.advanceTimersByTimeAsync(2000);
    decodeAudioData.mockImplementationOnce(slowDecode);
    player.setMode('boss');
    player.setMode('boss');
    await vi.advanceTimersByTimeAsync(250);
    expect(battle.stop).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(250);
    expect(sources).toHaveLength(2);
    const [silence, fadeEnd] = ramp.mock.lastCall!;
    expect(silence).toBe(0);
    expect(fadeEnd).toBeGreaterThan(ctx.currentTime);
    expect(battle.stop.mock.lastCall![0]).toBeGreaterThanOrEqual(fadeEnd);
    expect(sources[1]!.start).toHaveBeenCalledOnce();
    const bossGain = sources[1]!.connect.mock.calls[0]![0].gain;
    expect(bossGain.linearRampToValueAtTime.mock.lastCall?.[0]).toBeGreaterThan(0);
    expect(bossGain.linearRampToValueAtTime.mock.lastCall?.[1]).toBe(fadeEnd);
    expect(synth).not.toHaveBeenCalled();

    player.pause();
    for (const source of sources) {
      expect(source.stop).toHaveBeenCalled();
      expect(source.stop.mock.lastCall![0]).toBeCloseTo(ctx.currentTime + 0.015);
    }
  });

  it('ignores a late menu decode after starting a battle and never layers the synth over loading', async () => {
    const { player, sources, decodeAudioData, synth, fetchTrack } = musicBus();
    decodeAudioData.mockImplementationOnce(slowDecode);
    player.start('menu');
    await vi.advanceTimersByTimeAsync(250);
    expect(fetchTrack.mock.calls[0]![0]).toMatch(/bgm\/menu\.m4a$/);
    expect(synth).not.toHaveBeenCalled();
    player.stop();
    player.start('normal');
    await vi.advanceTimersByTimeAsync(0);
    expect(sources).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(500);
    expect(sources).toHaveLength(1);
    expect(sources[0]!.stop).not.toHaveBeenCalled();
  });

  it('resumes at the paused position once, even with repeated background notifications', async () => {
    const { player, sources } = musicBus();
    player.setCustomTrackUrl('normal', 'battle.ogg');
    player.start('normal');
    await vi.advanceTimersByTimeAsync(3000);
    player.pause();
    player.pause();
    await vi.advanceTimersByTimeAsync(5000);
    expect(sources[0]!.stop).toHaveBeenCalled();
    player.resume();
    player.resume();
    await vi.advanceTimersByTimeAsync(0);
    expect(sources).toHaveLength(2);
    expect(sources[1]!.start.mock.calls[0]![1]).toBeCloseTo(3);
  });

  it.each([
    ['normal', 96, 0],
    ['menu', 48, 0],
    ['boss', 48.064, 0.044],
  ] as const)(
    'loops %s on bar boundaries, skipping untrimmed AAC padding',
    async (mode, duration, start) => {
      const { player, sources, decodeAudioData } = musicBus();
      decodeAudioData.mockResolvedValueOnce({ duration });
      player.start(mode);
      await vi.advanceTimersByTimeAsync(0);
      const source = sources[0]!;
      expect(source.loopStart).toBeCloseTo(start, 6);
      expect(source.loopEnd - source.loopStart).toBe(mode === 'normal' ? 96 : 48);
      expect(source.start.mock.calls[0]![1]).toBeCloseTo(start, 6);
      await vi.advanceTimersByTimeAsync(195250);
      player.pause();
      player.resume();
      expect(sources[1]!.start.mock.calls[0]![1]).toBeCloseTo(start + 3.25, 6);
    },
  );

  it.each(['http', 'decode'])(
    'uses synth only for the scene with a %s failure',
    async (failure) => {
      const { player, sources, decodeAudioData, synth, fetchTrack } = musicBus();
      if (failure === 'http') fetchTrack.mockResolvedValueOnce({ ok: false, status: 404 });
      else decodeAudioData.mockRejectedValueOnce(new Error('Unsupported audio format'));
      player.start('normal');
      await vi.advanceTimersByTimeAsync(500);
      expect(fetchTrack).toHaveBeenCalled();
      expect(sources).toHaveLength(0);
      expect(synth).toHaveBeenCalled();
      synth.mockClear();
      player.setMode('boss');
      await vi.advanceTimersByTimeAsync(500);
      expect(sources).toHaveLength(1);
      expect(synth).not.toHaveBeenCalled();
    },
  );
});
