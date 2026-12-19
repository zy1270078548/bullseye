import type { QualityPreset } from '../config/quality';
import type { SafeStorage } from '../platform/storage';

export interface GameSettings {
  sfxVol: number; // 0..1
  musicVol: number; // 0..1
  haptics: boolean;
  screenShake: boolean;
  damageNumbers: boolean;
  quality: QualityPreset; // 'auto' | 'high' | 'low'
  fpsCap: 60 | 30;
  confirmPick: boolean;
}

export const DEFAULT_SETTINGS: Readonly<GameSettings> = {
  sfxVol: 0.8,
  musicVol: 0.4,
  haptics: true,
  screenShake: true,
  damageNumbers: true,
  quality: 'auto',
  fpsCap: 60,
  confirmPick: false,
};

const SETTINGS_KEY = 'settings';
const SETTINGS_VERSION = 1;

function clamp01(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback;
}

function sanitizeSettings(raw: Partial<GameSettings> | null): GameSettings {
  const q = raw?.quality;
  return {
    sfxVol: clamp01(raw?.sfxVol, DEFAULT_SETTINGS.sfxVol),
    musicVol: clamp01(raw?.musicVol, DEFAULT_SETTINGS.musicVol),
    haptics: typeof raw?.haptics === 'boolean' ? raw.haptics : DEFAULT_SETTINGS.haptics,
    screenShake:
      typeof raw?.screenShake === 'boolean' ? raw.screenShake : DEFAULT_SETTINGS.screenShake,
    damageNumbers:
      typeof raw?.damageNumbers === 'boolean' ? raw.damageNumbers : DEFAULT_SETTINGS.damageNumbers,
    quality: q === 'high' || q === 'low' || q === 'auto' ? q : DEFAULT_SETTINGS.quality,
    fpsCap: raw?.fpsCap === 30 ? 30 : 60,
    confirmPick:
      typeof raw?.confirmPick === 'boolean' ? raw.confirmPick : DEFAULT_SETTINGS.confirmPick,
  };
}

/**
 * Persists user audio, visual, performance, and control settings via SafeStorage (05 §8 / 06 §5).
 */
export class SettingsStore {
  private readonly storage: SafeStorage;
  private data: GameSettings;

  constructor(storage: SafeStorage) {
    this.storage = storage;
    const raw = this.storage.readJson<Partial<GameSettings>>(SETTINGS_KEY, SETTINGS_VERSION);
    this.data = sanitizeSettings(raw);
  }

  get current(): Readonly<GameSettings> {
    return this.data;
  }

  update(patch: Partial<GameSettings>): Readonly<GameSettings> {
    this.data = sanitizeSettings({ ...this.data, ...patch });
    this.storage.writeJson(SETTINGS_KEY, SETTINGS_VERSION, this.data);
    return this.data;
  }

  resetDefaults(): Readonly<GameSettings> {
    this.data = { ...DEFAULT_SETTINGS };
    this.storage.writeJson(SETTINGS_KEY, SETTINGS_VERSION, this.data);
    return this.data;
  }
}
