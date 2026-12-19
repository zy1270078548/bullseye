import { DEV_UNLOCK_ALL } from '../data/balance';
import type { SafeStorage } from '../platform/storage';
import type { MonsterId, RunSnapshot } from '../sim/types';

export interface StageProgressData {
  stageStars: Record<number, number>;
  endlessBestWave: number;
  seenMonsters: MonsterId[];
}

const STORAGE_KEY = 'progress';
const STORAGE_VERSION = 1;
const SNAPSHOT_KEY = 'run_snapshot';
const SNAPSHOT_VERSION = 1;

/**
 * Persists stage stars, Endless high score, and discovered Codex monsters via SafeStorage.
 * Full meta save migration & backup will expand this in M5-1.
 */
export class ProgressStore {
  private readonly storage: SafeStorage;
  private data: StageProgressData;
  private readonly seenSet = new Set<MonsterId>();

  constructor(storage: SafeStorage) {
    this.storage = storage;
    this.data = this.load();
    for (const id of this.data.seenMonsters) {
      this.seenSet.add(id);
    }
  }

  private load(): StageProgressData {
    const raw = this.storage.readJson<Partial<StageProgressData>>(STORAGE_KEY, STORAGE_VERSION);
    return {
      stageStars: raw?.stageStars && typeof raw.stageStars === 'object' ? { ...raw.stageStars } : {},
      endlessBestWave: typeof raw?.endlessBestWave === 'number' ? raw.endlessBestWave : 0,
      seenMonsters: Array.isArray(raw?.seenMonsters) ? [...raw.seenMonsters] : [],
    };
  }

  private save(): void {
    this.data.seenMonsters = Array.from(this.seenSet);
    this.storage.writeJson(STORAGE_KEY, STORAGE_VERSION, this.data);
  }

  getStageStars(stageId: number): number {
    return this.data.stageStars[stageId] ?? 0;
  }

  getEndlessBestWave(): number {
    return this.data.endlessBestWave;
  }

  isStageUnlocked(stageId: number): boolean {
    if (DEV_UNLOCK_ALL) return true;
    if (stageId === 1) return true;
    if (stageId === 0) return this.getStageStars(10) > 0;
    return this.getStageStars(stageId - 1) > 0;
  }

  isMonsterSeen(id: MonsterId): boolean {
    if (DEV_UNLOCK_ALL) return true;
    return this.seenSet.has(id);
  }

  markMonsterSeen(id: MonsterId): void {
    if (this.seenSet.has(id)) return;
    this.seenSet.add(id);
    this.save();
  }

  recordStageWin(stageId: number, stars: number): void {
    if (stageId <= 0) return;
    const prev = this.data.stageStars[stageId] ?? 0;
    if (stars > prev) {
      this.data.stageStars[stageId] = stars;
      this.save();
    }
  }

  recordEndlessWave(wave: number): void {
    if (wave > this.data.endlessBestWave) {
      this.data.endlessBestWave = wave;
      this.save();
    }
  }

  getRunSnapshot(): RunSnapshot | null {
    const raw = this.storage.readJson<RunSnapshot>(SNAPSHOT_KEY, SNAPSHOT_VERSION);
    if (!raw || raw.version !== 1 || !Array.isArray(raw.skills) || raw.skills.length === 0) {
      return null;
    }
    return raw;
  }

  saveRunSnapshot(snap: RunSnapshot): void {
    this.storage.writeJson(SNAPSHOT_KEY, SNAPSHOT_VERSION, snap);
  }

  clearRunSnapshot(): void {
    this.storage.remove(SNAPSHOT_KEY);
  }

  resetAll(): void {
    this.data = { stageStars: {}, endlessBestWave: 0, seenMonsters: [] };
    this.seenSet.clear();
    this.storage.remove(STORAGE_KEY);
    this.storage.remove(SNAPSHOT_KEY);
  }
}
