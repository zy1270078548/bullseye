import { DEFAULT_SETTINGS, type GameSettings } from '../app/settingsStore';
import {
  evaluateNewAchievements,
  type AchievementDef,
} from '../data/achievements';
import { MAX_ASCENSION } from '../data/ascension';
import { DEV_UNLOCK_ALL } from '../data/balance';
import { ALL_SKILLS } from '../data/skills';
import { MAX_CAMPAIGN_STAGE } from '../data/stages';
import {
  computeRunRewards,
  GEM_CRAFT_COUNT,
  GEM_FORGE_COST,
  GEM_RARITY_INDEX,
  GEM_RARITY_META,
  getGemDef,
  getGemSlotCount,
  getMetaTalentDef,
  getNextGemRarity,
  getSpellbookUpgradeCost,
  INITIAL_UNLOCKED_SKILLS,
  META_TALENTS,
  rollRunGemDrops,
  SPELLBOOK_MAX_LEVEL,
  STAGE_UNLOCK_SKILLS,
  type RunRewardBreakdown,
} from '../data/upgrades';
import { isRunSnapshot } from '../sim/snapshot';
import type {
  GemId,
  GemLoadoutEntry,
  GemRarity,
  MetaTalentId,
  MonsterId,
  RunSnapshot,
  SkillId,
} from '../sim/types';

export const SAVE_STORAGE_KEY = 'bullseye.save';
export const SAVE_BACKUP_KEY = 'bullseye.save.bak';
export const SAVE_VERSION = 2;

export interface GemBagItem {
  id: GemId;
  rarity: GemRarity;
  count: number;
}

export type GemPresetIndex = 0 | 1 | 2;

export interface SaveData {
  version: 2;
  createdAt: number;
  updatedAt: number;
  coins: number;
  runestones: number;
  progress: {
    clearedStage: number;
    stars: Record<number, 0 | 1 | 2 | 3>;
    maxAscensionUnlocked: number;
    bestAscension: Record<number, number>;
    endlessBest: number;
    seenMonsters: MonsterId[];
    tutorialFlags: Record<string, boolean>;
    achievements: string[];
  };
  spellbook: Record<SkillId, number>;
  talents: Record<MetaTalentId, number>;
  gems: {
    owned: GemId[];
    equipped: GemId[];
    bag: GemBagItem[];
    presets: [GemLoadoutEntry[], GemLoadoutEntry[], GemLoadoutEntry[]];
    activePreset: GemPresetIndex;
  };
  settings: GameSettings;
  runSnapshot?: RunSnapshot;
  stats: {
    runs: number;
    wins: number;
    kills: number;
    playTimeSec: number;
  };
}

export type SaveMigrationFn = (raw: Record<string, unknown>) => Record<string, unknown>;

function isGemRarity(v: unknown): v is GemRarity {
  return v === 'common' || v === 'rare' || v === 'epic' || v === 'legendary';
}

/**
 * Versioned migration registry (06 §5 + Phase B/C v1 -> v2):
 * Upgrades older save versions step-by-step to SAVE_VERSION without data loss.
 */
export const SAVE_MIGRATIONS: Record<number, SaveMigrationFn> = {
  0: (old) => {
    const oldProg = (old.progress ?? {}) as Record<string, unknown>;
    return {
      ...old,
      version: 1,
      progress: {
        ...oldProg,
        achievements: Array.isArray(oldProg.achievements) ? oldProg.achievements : [],
        tutorialFlags:
          oldProg.tutorialFlags && typeof oldProg.tutorialFlags === 'object'
            ? (oldProg.tutorialFlags as Record<string, boolean>)
            : {},
      },
    };
  },
  1: (old) => {
    const oldProg = (old.progress ?? {}) as Record<string, unknown>;
    const cleared = typeof oldProg.clearedStage === 'number' ? Math.floor(oldProg.clearedStage) : 0;
    const oldGems = (old.gems ?? {}) as Record<string, unknown>;
    const ownedIds = Array.isArray(oldGems.owned)
      ? oldGems.owned.filter((g): g is GemId => typeof g === 'string' && Boolean(getGemDef(g as GemId)))
      : [];
    const equippedIds = Array.isArray(oldGems.equipped)
      ? oldGems.equipped.filter((g): g is GemId => typeof g === 'string' && ownedIds.includes(g as GemId))
      : [];

    const bag: GemBagItem[] = ownedIds.map((id) => ({ id, rarity: 'rare', count: 1 }));
    const preset0: GemLoadoutEntry[] = equippedIds.map((id) => ({ id, rarity: 'rare' }));

    return {
      ...old,
      version: 2,
      progress: {
        ...oldProg,
        maxAscensionUnlocked: cleared >= 1 ? 1 : 0,
        bestAscension: {},
      },
      gems: {
        owned: ownedIds,
        equipped: equippedIds,
        bag,
        presets: [preset0, [], []],
        activePreset: 0,
      },
    };
  },
};

export function createFreshSave(nowMs = Date.now()): SaveData {
  const spellbook = {} as Record<SkillId, number>;
  for (let i = 0; i < ALL_SKILLS.length; i++) {
    const sid = ALL_SKILLS[i]!.id;
    spellbook[sid] = INITIAL_UNLOCKED_SKILLS.includes(sid) ? 1 : 0;
  }

  const talents = {} as Record<MetaTalentId, number>;
  for (let i = 0; i < META_TALENTS.length; i++) {
    talents[META_TALENTS[i]!.id] = 0;
  }

  return {
    version: 2,
    createdAt: nowMs,
    updatedAt: nowMs,
    coins: 0,
    runestones: 0,
    progress: {
      clearedStage: 0,
      stars: {},
      maxAscensionUnlocked: 0,
      bestAscension: {},
      endlessBest: 0,
      seenMonsters: [],
      tutorialFlags: {},
      achievements: [],
    },
    spellbook,
    talents,
    gems: {
      owned: [],
      equipped: [],
      bag: [],
      presets: [[], [], []],
      activePreset: 0,
    },
    settings: { ...DEFAULT_SETTINGS },
    stats: {
      runs: 0,
      wins: 0,
      kills: 0,
      playTimeSec: 0,
    },
  };
}

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(v)));
}

function syncGemViews(save: SaveData, maxSlots: number): void {
  // Rebuild unique owned GemIds from bag (count > 0)
  const bagCounts = new Map<string, number>();
  const ownedSet = new Set<GemId>();
  const cleanedBag: GemBagItem[] = [];

  for (let i = 0; i < save.gems.bag.length; i++) {
    const item = save.gems.bag[i]!;
    if (!getGemDef(item.id) || !isGemRarity(item.rarity) || item.count <= 0) continue;
    const key = `${item.id}:${item.rarity}`;
    bagCounts.set(key, (bagCounts.get(key) ?? 0) + item.count);
  }

  for (const [key, count] of bagCounts.entries()) {
    const [id, rarity] = key.split(':') as [GemId, GemRarity];
    cleanedBag.push({ id, rarity, count });
    ownedSet.add(id);
  }
  save.gems.bag = cleanedBag;
  save.gems.owned = Array.from(ownedSet);

  // Sanitize all 3 presets against bag + slot cap + 1 per GemId
  for (let p = 0; p < 3; p++) {
    const rawPreset = save.gems.presets[p] ?? [];
    const seen = new Set<GemId>();
    const cleaned: GemLoadoutEntry[] = [];
    for (let i = 0; i < rawPreset.length; i++) {
      const entry = rawPreset[i]!;
      if (cleaned.length >= maxSlots) break;
      if (seen.has(entry.id)) continue;
      if ((bagCounts.get(`${entry.id}:${entry.rarity}`) ?? 0) <= 0) continue;
      seen.add(entry.id);
      cleaned.push({ id: entry.id, rarity: entry.rarity });
    }
    save.gems.presets[p] = cleaned;
  }

  const active = save.gems.presets[save.gems.activePreset] ?? [];
  save.gems.equipped = active.map((e) => e.id);
}

function sanitizeSaveData(raw: unknown): SaveData | null {
  if (!raw || typeof raw !== 'object') return null;
  let obj = raw as Record<string, unknown>;
  let ver = typeof obj.version === 'number' ? Math.floor(obj.version) : 0;

  let guard = 0;
  while (ver < SAVE_VERSION && guard < 10) {
    guard++;
    const fn = SAVE_MIGRATIONS[ver];
    if (!fn) break;
    obj = fn(obj);
    ver = typeof obj.version === 'number' ? Math.floor(obj.version) : ver + 1;
  }
  if (ver !== SAVE_VERSION) return null;

  const fresh = createFreshSave(typeof obj.createdAt === 'number' ? obj.createdAt : Date.now());
  fresh.updatedAt = typeof obj.updatedAt === 'number' ? obj.updatedAt : Date.now();
  fresh.coins = clampInt(obj.coins, 0, 1e9, 0);
  fresh.runestones = clampInt(obj.runestones, 0, 1e6, 0);

  // Progress
  if (obj.progress && typeof obj.progress === 'object') {
    const p = obj.progress as Record<string, unknown>;
    fresh.progress.clearedStage = clampInt(p.clearedStage, 0, MAX_CAMPAIGN_STAGE, 0);
    fresh.progress.endlessBest = clampInt(p.endlessBest, 0, 10000, 0);
    fresh.progress.maxAscensionUnlocked = clampInt(
      p.maxAscensionUnlocked,
      fresh.progress.clearedStage >= 1 ? 1 : 0,
      MAX_ASCENSION,
      fresh.progress.clearedStage >= 1 ? 1 : 0,
    );
    if (p.stars && typeof p.stars === 'object') {
      for (const [k, v] of Object.entries(p.stars as Record<string, unknown>)) {
        const sid = Number(k);
        if (sid >= 1 && sid <= MAX_CAMPAIGN_STAGE) {
          fresh.progress.stars[sid] = clampInt(v, 0, 3, 0) as 0 | 1 | 2 | 3;
        }
      }
    }
    if (p.bestAscension && typeof p.bestAscension === 'object') {
      for (const [k, v] of Object.entries(p.bestAscension as Record<string, unknown>)) {
        const sid = Number(k);
        if (sid >= 1 && sid <= MAX_CAMPAIGN_STAGE) {
          fresh.progress.bestAscension[sid] = clampInt(v, 0, MAX_ASCENSION, 0);
        }
      }
    }
    if (Array.isArray(p.seenMonsters)) {
      fresh.progress.seenMonsters = p.seenMonsters.filter(
        (m): m is MonsterId => typeof m === 'string',
      );
    }
    if (p.tutorialFlags && typeof p.tutorialFlags === 'object') {
      for (const [k, v] of Object.entries(p.tutorialFlags as Record<string, unknown>)) {
        if (typeof v === 'boolean') fresh.progress.tutorialFlags[k] = v;
      }
    }
    if (Array.isArray(p.achievements)) {
      fresh.progress.achievements = p.achievements.filter((a): a is string => typeof a === 'string');
    }
  }

  // Spellbook
  if (obj.spellbook && typeof obj.spellbook === 'object') {
    const sb = obj.spellbook as Record<string, unknown>;
    for (let i = 0; i < ALL_SKILLS.length; i++) {
      const sid = ALL_SKILLS[i]!.id;
      const minLv = INITIAL_UNLOCKED_SKILLS.includes(sid) ? 1 : 0;
      fresh.spellbook[sid] = clampInt(sb[sid], minLv, SPELLBOOK_MAX_LEVEL, minLv);
    }
  }
  for (let st = 1; st <= fresh.progress.clearedStage; st++) {
    const unlocks = STAGE_UNLOCK_SKILLS[st];
    if (!unlocks) continue;
    for (let i = 0; i < unlocks.length; i++) {
      const sid = unlocks[i]!;
      if (fresh.spellbook[sid] < 1) fresh.spellbook[sid] = 1;
    }
  }

  // Talents
  if (obj.talents && typeof obj.talents === 'object') {
    const tl = obj.talents as Record<string, unknown>;
    for (let i = 0; i < META_TALENTS.length; i++) {
      const def = META_TALENTS[i]!;
      fresh.talents[def.id] = clampInt(tl[def.id], 0, def.maxLevel, 0);
    }
  }

  // Gems (bag + 3 presets)
  let maxBestAsc = 0;
  for (const v of Object.values(fresh.progress.bestAscension)) {
    if (v > maxBestAsc) maxBestAsc = v;
  }
  const maxSlots = getGemSlotCount(fresh.progress.clearedStage, maxBestAsc);
  if (obj.gems && typeof obj.gems === 'object') {
    const gm = obj.gems as Record<string, unknown>;
    if (Array.isArray(gm.bag)) {
      for (const rawItem of gm.bag) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const rec = rawItem as Record<string, unknown>;
        const id = rec.id as GemId;
        const rarity = rec.rarity;
        const count = clampInt(rec.count, 0, 9999, 0);
        if (typeof id === 'string' && getGemDef(id) && isGemRarity(rarity) && count > 0) {
          fresh.gems.bag.push({ id, rarity, count });
        }
      }
    } else if (Array.isArray(gm.owned)) {
      // Fallback if bag missing
      for (const g of gm.owned) {
        if (typeof g === 'string' && getGemDef(g as GemId)) {
          fresh.gems.bag.push({ id: g as GemId, rarity: 'rare', count: 1 });
        }
      }
    }

    const ap = clampInt(gm.activePreset, 0, 2, 0) as GemPresetIndex;
    fresh.gems.activePreset = ap;

    if (Array.isArray(gm.presets)) {
      for (let p = 0; p < 3; p++) {
        const rawP = gm.presets[p];
        if (!Array.isArray(rawP)) continue;
        const entries: GemLoadoutEntry[] = [];
        for (const rawE of rawP) {
          if (!rawE || typeof rawE !== 'object') continue;
          const rec = rawE as Record<string, unknown>;
          if (typeof rec.id === 'string' && getGemDef(rec.id as GemId) && isGemRarity(rec.rarity)) {
            entries.push({ id: rec.id as GemId, rarity: rec.rarity });
          }
        }
        fresh.gems.presets[p] = entries;
      }
    } else if (Array.isArray(gm.equipped)) {
      const entries: GemLoadoutEntry[] = [];
      for (const g of gm.equipped) {
        if (typeof g === 'string' && getGemDef(g as GemId)) {
          entries.push({ id: g as GemId, rarity: 'rare' });
        }
      }
      fresh.gems.presets[0] = entries;
    }

    syncGemViews(fresh, maxSlots);
  }

  // Settings
  if (obj.settings && typeof obj.settings === 'object') {
    const s = obj.settings as Partial<GameSettings>;
    const q = s.quality;
    fresh.settings = {
      sfxVol: typeof s.sfxVol === 'number' ? Math.max(0, Math.min(1, s.sfxVol)) : DEFAULT_SETTINGS.sfxVol,
      musicVol:
        typeof s.musicVol === 'number' ? Math.max(0, Math.min(1, s.musicVol)) : DEFAULT_SETTINGS.musicVol,
      haptics: typeof s.haptics === 'boolean' ? s.haptics : DEFAULT_SETTINGS.haptics,
      screenShake: typeof s.screenShake === 'boolean' ? s.screenShake : DEFAULT_SETTINGS.screenShake,
      damageNumbers:
        typeof s.damageNumbers === 'boolean' ? s.damageNumbers : DEFAULT_SETTINGS.damageNumbers,
      quality: q === 'high' || q === 'low' || q === 'auto' ? q : DEFAULT_SETTINGS.quality,
      fpsCap: s.fpsCap === 30 ? 30 : 60,
      confirmPick: typeof s.confirmPick === 'boolean' ? s.confirmPick : DEFAULT_SETTINGS.confirmPick,
    };
  }

  // Run snapshot
  if (isRunSnapshot(obj.runSnapshot)) fresh.runSnapshot = obj.runSnapshot;

  // Stats
  if (obj.stats && typeof obj.stats === 'object') {
    const st = obj.stats as Record<string, unknown>;
    fresh.stats = {
      runs: clampInt(st.runs, 0, 1e9, 0),
      wins: clampInt(st.wins, 0, 1e9, 0),
      kills: clampInt(st.kills, 0, 1e9, 0),
      playTimeSec: clampInt(st.playTimeSec, 0, 1e9, 0),
    };
  }

  return fresh;
}

export interface StorageBackend {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class MemoryStorageBackend implements StorageBackend {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

function getDefaultBackend(): StorageBackend {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const testKey = '__bullseye_probe__';
      window.localStorage.setItem(testKey, '1');
      window.localStorage.removeItem(testKey);
      return window.localStorage;
    }
  } catch {
    // Safari private mode or restricted environment
  }
  return new MemoryStorageBackend();
}

function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary);
}

function decodeUtf8Base64(b64: string): string {
  const binary = atob(b64.trim());
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Unified persistent SaveManager v2 (06 §5 + Phase B/C):
 * - Stores in `bullseye.save` with pre-write backup `bullseye.save.bak`
 * - Supports 30 stages, Ascension 0..10 progression, 28 Gems across 4 rarities,
 *   3-to-1 rarity crafting, and 3 Loadout Presets.
 */
export class SaveManager {
  private readonly backend: StorageBackend;
  private data: SaveData;
  private debounceTimer: number | null = null;
  private readonly seenSet = new Set<MonsterId>();
  private readonly achSet = new Set<string>();

  devUnlockOverride = DEV_UNLOCK_ALL;
  recoveredFromBackup = false;
  resetDueToCorruption = false;

  constructor(backend?: StorageBackend) {
    this.backend = backend ?? getDefaultBackend();
    this.data = this.loadInternal();
    this.syncSets();
  }

  get current(): Readonly<SaveData> {
    return this.data;
  }

  private syncSets(): void {
    this.seenSet.clear();
    for (const m of this.data.progress.seenMonsters) this.seenSet.add(m);
    this.achSet.clear();
    for (const a of this.data.progress.achievements) this.achSet.add(a);
  }

  private parseStored(raw: string | null): SaveData | null {
    if (!raw) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      return sanitizeSaveData(parsed);
    } catch {
      return null;
    }
  }

  private loadInternal(): SaveData {
    const primaryRaw = this.backend.getItem(SAVE_STORAGE_KEY);
    const primary = this.parseStored(primaryRaw);
    if (primary) return primary;

    const bakRaw = this.backend.getItem(SAVE_BACKUP_KEY);
    const backup = this.parseStored(bakRaw);
    if (backup) {
      if (primaryRaw !== null) this.recoveredFromBackup = true;
      return backup;
    }

    if (primaryRaw !== null || bakRaw !== null) {
      this.resetDueToCorruption = true;
    }

    const fresh = createFreshSave();
    this.importLegacyM4Keys(fresh);
    return fresh;
  }

  private importLegacyM4Keys(target: SaveData): void {
    try {
      const legProg = this.backend.getItem('bullseye_progress');
      if (legProg) {
        const env = JSON.parse(legProg) as {
          data?: {
            stageStars?: Record<string, number>;
            endlessBestWave?: number;
            seenMonsters?: MonsterId[];
          };
        };
        const d = env.data;
        if (d) {
          if (d.stageStars) {
            for (const [k, v] of Object.entries(d.stageStars)) {
              const sid = Number(k);
              if (sid >= 1 && sid <= MAX_CAMPAIGN_STAGE && v > 0) {
                target.progress.stars[sid] = Math.min(3, Math.floor(v)) as 0 | 1 | 2 | 3;
                if (sid > target.progress.clearedStage) target.progress.clearedStage = sid;
              }
            }
          }
          if (target.progress.clearedStage >= 1) {
            target.progress.maxAscensionUnlocked = Math.max(1, target.progress.maxAscensionUnlocked);
          }
          if (typeof d.endlessBestWave === 'number') {
            target.progress.endlessBest = Math.max(0, Math.floor(d.endlessBestWave));
          }
          if (Array.isArray(d.seenMonsters)) {
            target.progress.seenMonsters = d.seenMonsters;
          }
        }
      }
      const legSet = this.backend.getItem('bullseye_settings');
      if (legSet) {
        const env = JSON.parse(legSet) as { data?: Partial<GameSettings> };
        if (env.data) {
          target.settings = { ...target.settings, ...env.data };
        }
      }
    } catch {
      // Ignore legacy parse errors
    }
  }

  scheduleSave(): void {
    this.data.updatedAt = Date.now();
    if (typeof window === 'undefined') {
      this.flush();
      return;
    }
    if (this.debounceTimer !== null) {
      window.clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = window.setTimeout(() => {
      this.debounceTimer = null;
      this.flush();
    }, 500);
  }

  flush(): void {
    if (this.debounceTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    this.data.updatedAt = Date.now();
    this.data.progress.seenMonsters = Array.from(this.seenSet);
    this.data.progress.achievements = Array.from(this.achSet);

    try {
      const prev = this.backend.getItem(SAVE_STORAGE_KEY);
      if (prev) {
        this.backend.setItem(SAVE_BACKUP_KEY, prev);
      }
      this.backend.setItem(SAVE_STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore quota errors gracefully
    }
  }

  exportBase64(): string {
    this.flush();
    return encodeUtf8Base64(JSON.stringify(this.data));
  }

  importBase64(encoded: string): { ok: true } | { ok: false; error: string } {
    try {
      const jsonStr = decodeUtf8Base64(encoded);
      const parsed: unknown = JSON.parse(jsonStr);
      const sanitized = sanitizeSaveData(parsed);
      if (!sanitized) {
        return { ok: false, error: '存档格式无效或版本不受支持' };
      }
      const prev = this.backend.getItem(SAVE_STORAGE_KEY);
      if (prev) this.backend.setItem(SAVE_BACKUP_KEY, prev);
      this.data = sanitized;
      this.syncSets();
      this.flush();
      return { ok: true };
    } catch {
      return { ok: false, error: '无法解析 Base64 存档文本，请检查是否复制完整' };
    }
  }

  resetAll(): void {
    this.data = createFreshSave();
    this.syncSets();
    this.backend.removeItem(SAVE_STORAGE_KEY);
    this.backend.removeItem(SAVE_BACKUP_KEY);
    this.flush();
  }

  // ---- Power & Progress helpers ----

  getPlayerPower(): number {
    let sum = 0;
    for (const lv of Object.values(this.data.spellbook)) sum += lv;
    for (const lv of Object.values(this.data.talents)) sum += lv;
    const active = this.data.gems.presets[this.data.gems.activePreset] ?? [];
    for (let i = 0; i < active.length; i++) {
      sum += GEM_RARITY_META[active[i]!.rarity].powerBonus;
    }
    return sum;
  }

  getStageStars(stageId: number): number {
    return this.data.progress.stars[stageId] ?? 0;
  }

  getMaxAscensionUnlocked(): number {
    if (this.devUnlockOverride) return MAX_ASCENSION;
    return this.data.progress.maxAscensionUnlocked;
  }

  getStageBestAscension(stageId: number): number {
    return this.data.progress.bestAscension[stageId] ?? 0;
  }

  getMaxBestAscensionCleared(): number {
    let best = 0;
    for (const v of Object.values(this.data.progress.bestAscension)) {
      if (v > best) best = v;
    }
    return best;
  }

  getEndlessBestWave(): number {
    return this.data.progress.endlessBest;
  }

  isStageUnlocked(stageId: number): boolean {
    if (this.devUnlockOverride) return true;
    if (stageId === 1) return true;
    if (stageId === 0) return this.data.progress.clearedStage >= 10;
    return stageId >= 1 && stageId <= MAX_CAMPAIGN_STAGE && stageId <= this.data.progress.clearedStage + 1;
  }

  isMonsterSeen(id: MonsterId): boolean {
    if (this.devUnlockOverride) return true;
    return this.seenSet.has(id);
  }

  markMonsterSeen(id: MonsterId): void {
    if (this.seenSet.has(id)) return;
    this.seenSet.add(id);
    this.scheduleSave();
  }

  getTutorialFlag(flag: string): boolean {
    return Boolean(this.data.progress.tutorialFlags[flag]);
  }

  setTutorialFlag(flag: string, value = true): void {
    this.data.progress.tutorialFlags[flag] = value;
    this.scheduleSave();
  }

  hasAchievement(id: string): boolean {
    return this.achSet.has(id);
  }

  unlockAchievement(id: string, rewardCoins = 0, rewardRunestones = 0): boolean {
    if (this.achSet.has(id)) return false;
    this.achSet.add(id);
    this.data.coins += rewardCoins;
    this.data.runestones += rewardRunestones;
    this.flush();
    return true;
  }

  checkAchievements(hasEvolvedInRun = false): AchievementDef[] {
    let maxStars = 0;
    let totalStars = 0;
    for (const st of Object.values(this.data.progress.stars)) {
      if (st > maxStars) maxStars = st;
      totalStars += st;
    }
    let maxSpellbookLevel = 0;
    for (const lv of Object.values(this.data.spellbook)) {
      if (lv > maxSpellbookLevel) maxSpellbookLevel = lv;
    }

    const newly = evaluateNewAchievements({
      clearedStage: this.data.progress.clearedStage,
      maxStars,
      totalStars,
      bestAscension: this.getMaxBestAscensionCleared(),
      endlessBest: this.data.progress.endlessBest,
      totalKills: this.data.stats.kills,
      totalWins: this.data.stats.wins,
      seenMonsterCount: this.seenSet.size,
      maxSpellbookLevel,
      ownedGemCount: this.data.gems.owned.length,
      playerPower: this.getPlayerPower(),
      unlockedIds: this.achSet,
      hasEvolvedInRun,
    });

    const awarded: AchievementDef[] = [];
    for (let i = 0; i < newly.length; i++) {
      const def = newly[i]!;
      if (this.unlockAchievement(def.id, def.rewardCoins, def.rewardRunestones)) {
        awarded.push(def);
      }
    }
    return awarded;
  }

  // ---- Settings ----

  updateSettings(patch: Partial<GameSettings>): Readonly<GameSettings> {
    const q = patch.quality ?? this.data.settings.quality;
    this.data.settings = {
      sfxVol:
        patch.sfxVol !== undefined
          ? Math.max(0, Math.min(1, patch.sfxVol))
          : this.data.settings.sfxVol,
      musicVol:
        patch.musicVol !== undefined
          ? Math.max(0, Math.min(1, patch.musicVol))
          : this.data.settings.musicVol,
      haptics: patch.haptics ?? this.data.settings.haptics,
      screenShake: patch.screenShake ?? this.data.settings.screenShake,
      damageNumbers: patch.damageNumbers ?? this.data.settings.damageNumbers,
      quality: q === 'high' || q === 'low' || q === 'auto' ? q : 'auto',
      fpsCap: patch.fpsCap === 30 ? 30 : patch.fpsCap === 60 ? 60 : this.data.settings.fpsCap,
      confirmPick: patch.confirmPick ?? this.data.settings.confirmPick,
    };
    this.flush();
    return this.data.settings;
  }

  // ---- Run Snapshot ----

  getRunSnapshot(): RunSnapshot | null {
    return this.data.runSnapshot ?? null;
  }

  saveRunSnapshot(snap: RunSnapshot): void {
    this.data.runSnapshot = snap;
    this.flush();
  }

  clearRunSnapshot(): void {
    if (this.data.runSnapshot) {
      delete this.data.runSnapshot;
      this.flush();
    }
  }

  // ---- Run End Settlement (06 §1 & §2 + Phase B/C) ----

  settleRun(params: {
    stageId: number;
    endless: boolean;
    won: boolean;
    wave: number;
    kills: number;
    stars: number;
    durationSec: number;
    ascension?: number;
    rand?: () => number;
  }): RunRewardBreakdown {
    const prevCleared = this.data.progress.clearedStage;
    const prevStars = params.endless ? 0 : (this.data.progress.stars[params.stageId] ?? 0);
    const asc = params.endless ? 0 : Math.max(0, Math.min(MAX_ASCENSION, Math.floor(params.ascension ?? 0)));
    const prevBestAsc = params.endless ? 0 : (this.data.progress.bestAscension[params.stageId] ?? 0);
    const prevMaxBestAsc = this.getMaxBestAscensionCleared();

    const reward = computeRunRewards({
      stageId: params.stageId,
      endless: params.endless,
      won: params.won,
      wave: params.wave,
      kills: params.kills,
      stars: params.stars,
      prevClearedStage: prevCleared,
      prevBestStars: prevStars,
      ascension: asc,
      prevBestAscension: prevBestAsc,
      prevMaxBestAscension: prevMaxBestAsc,
    });

    this.data.coins += reward.coins;
    this.data.runestones += reward.runestones;
    this.data.stats.runs++;
    if (params.won && !params.endless) this.data.stats.wins++;
    this.data.stats.kills += params.kills;
    this.data.stats.playTimeSec += Math.max(0, Math.round(params.durationSec));

    if (params.endless) {
      if (params.wave > this.data.progress.endlessBest) {
        this.data.progress.endlessBest = params.wave;
      }
    } else if (params.won) {
      if (params.stageId > this.data.progress.clearedStage) {
        this.data.progress.clearedStage = Math.min(MAX_CAMPAIGN_STAGE, params.stageId);
      }
      if (params.stars > prevStars) {
        this.data.progress.stars[params.stageId] = Math.min(3, Math.max(1, params.stars)) as
          | 0
          | 1
          | 2
          | 3;
      }
      if (this.data.progress.clearedStage >= 1 && this.data.progress.maxAscensionUnlocked < 1) {
        this.data.progress.maxAscensionUnlocked = 1;
      }
      if (asc > prevBestAsc) {
        this.data.progress.bestAscension[params.stageId] = asc;
      }
      if (asc >= this.data.progress.maxAscensionUnlocked && asc < MAX_ASCENSION) {
        this.data.progress.maxAscensionUnlocked = asc + 1;
      }
      for (const sid of reward.unlockedSkills) {
        if (this.data.spellbook[sid] < 1) {
          this.data.spellbook[sid] = 1;
        }
      }
      if (reward.stage1FreeGift) {
        this.data.progress.tutorialFlags.stage1FreeSpellbookGift = true;
      }
    }

    // Roll post-run Gem drops (Phase C-2)
    const drops = rollRunGemDrops({
      stageId: params.stageId,
      endless: params.endless,
      won: params.won,
      wave: params.wave,
      stars: params.stars,
      ascension: asc,
      clearedStageAfter: this.data.progress.clearedStage,
      rand: params.rand ?? (() => Math.random()),
    });
    for (let i = 0; i < drops.length; i++) {
      this.addGemToBag(drops[i]!.id, drops[i]!.rarity, 1, false);
    }
    reward.gemDrops = drops;

    delete this.data.runSnapshot;
    this.flush();
    return reward;
  }

  // ---- Spellbook Upgrades (06 §2) ----

  hasFreeStage1SpellbookGift(): boolean {
    return Boolean(this.data.progress.tutorialFlags.stage1FreeSpellbookGift);
  }

  upgradeSpellbook(skillId: SkillId): boolean {
    const lv = this.data.spellbook[skillId] ?? 0;
    if (lv < 1 || lv >= SPELLBOOK_MAX_LEVEL) return false;

    if (lv === 1 && this.hasFreeStage1SpellbookGift()) {
      this.data.spellbook[skillId] = 2;
      this.data.progress.tutorialFlags.stage1FreeSpellbookGift = false;
      this.flush();
      return true;
    }

    const cost = getSpellbookUpgradeCost(lv);
    if (cost === null || this.data.coins < cost) return false;
    this.data.coins -= cost;
    this.data.spellbook[skillId] = lv + 1;
    this.flush();
    return true;
  }

  // ---- Permanent Talents (06 §3) ----

  upgradeTalent(talentId: MetaTalentId): boolean {
    const def = getMetaTalentDef(talentId);
    const lv = this.data.talents[talentId] ?? 0;
    if (lv >= def.maxLevel) return false;
    const cost = def.cost(lv);
    if (this.data.coins < cost) return false;
    this.data.coins -= cost;
    this.data.talents[talentId] = lv + 1;
    this.flush();
    return true;
  }

  // ---- Gems, Bag, 3-to-1 Crafting & 3 Loadout Presets (06 §4 + Phase C) ----

  getGemSlots(): number {
    if (this.devUnlockOverride) return 6;
    return getGemSlotCount(this.data.progress.clearedStage, this.getMaxBestAscensionCleared());
  }

  isGemUnlockable(gemId: GemId): boolean {
    const def = getGemDef(gemId);
    if (!def) return false;
    if (this.devUnlockOverride) return true;
    return this.data.progress.clearedStage >= def.unlockStage;
  }

  getActivePresetIndex(): GemPresetIndex {
    return this.data.gems.activePreset;
  }

  setActivePreset(idx: GemPresetIndex): void {
    this.data.gems.activePreset = idx;
    syncGemViews(this.data, this.getGemSlots());
    this.flush();
  }

  getActiveGemEntries(): GemLoadoutEntry[] {
    const preset = this.data.gems.presets[this.data.gems.activePreset] ?? [];
    return preset.map((e) => ({ id: e.id, rarity: e.rarity }));
  }

  getGemBagCount(id: GemId, rarity: GemRarity): number {
    for (let i = 0; i < this.data.gems.bag.length; i++) {
      const item = this.data.gems.bag[i]!;
      if (item.id === id && item.rarity === rarity) return item.count;
    }
    return 0;
  }

  getHighestOwnedRarity(id: GemId): GemRarity | null {
    let best: GemRarity | null = null;
    for (let i = 0; i < this.data.gems.bag.length; i++) {
      const item = this.data.gems.bag[i]!;
      if (item.id === id && item.count > 0) {
        if (!best || GEM_RARITY_INDEX[item.rarity] > GEM_RARITY_INDEX[best]) {
          best = item.rarity;
        }
      }
    }
    return best;
  }

  addGemToBag(id: GemId, rarity: GemRarity, count = 1, shouldFlush = true): void {
    if (!getGemDef(id) || count <= 0) return;
    let found = false;
    for (let i = 0; i < this.data.gems.bag.length; i++) {
      const item = this.data.gems.bag[i]!;
      if (item.id === id && item.rarity === rarity) {
        item.count += count;
        found = true;
        break;
      }
    }
    if (!found) {
      this.data.gems.bag.push({ id, rarity, count });
    }
    syncGemViews(this.data, this.getGemSlots());
    if (shouldFlush) this.flush();
  }

  canFuseGem(id: GemId, rarity: GemRarity): boolean {
    return getNextGemRarity(rarity) !== null && this.getGemBagCount(id, rarity) >= GEM_CRAFT_COUNT;
  }

  /**
   * Fuses 3 identical gems of `rarity` into 1 gem of the next higher rarity (Phase C-2).
   * Automatically promotes any preset slot referencing the old rarity if none remain.
   */
  fuseGem(id: GemId, rarity: GemRarity, shouldFlush = true): GemRarity | null {
    const next = getNextGemRarity(rarity);
    if (!next) return null;
    const item = this.data.gems.bag.find((b) => b.id === id && b.rarity === rarity);
    if (!item || item.count < GEM_CRAFT_COUNT) return null;

    item.count -= GEM_CRAFT_COUNT;
    const remainingOld = item.count;
    const nextItem = this.data.gems.bag.find((b) => b.id === id && b.rarity === next);
    if (nextItem) {
      nextItem.count += 1;
    } else {
      this.data.gems.bag.push({ id, rarity: next, count: 1 });
    }

    if (remainingOld <= 0) {
      for (let p = 0; p < 3; p++) {
        const preset = this.data.gems.presets[p]!;
        for (let i = 0; i < preset.length; i++) {
          if (preset[i]!.id === id && preset[i]!.rarity === rarity) {
            preset[i]!.rarity = next;
          }
        }
      }
    }

    syncGemViews(this.data, this.getGemSlots());
    if (shouldFlush) this.flush();
    return next;
  }

  /**
   * Batch-fuses every stack of >= 3 gems from Common -> Rare -> Epic -> Legendary.
   * Returns the total number of 3-to-1 upgrades performed.
   */
  fuseAllLowGems(): number {
    let totalFusions = 0;
    const tiers: readonly GemRarity[] = ['common', 'rare', 'epic'];
    for (let t = 0; t < tiers.length; t++) {
      const rarity = tiers[t]!;
      let progressed = true;
      while (progressed) {
        progressed = false;
        for (let i = 0; i < this.data.gems.bag.length; i++) {
          const item = this.data.gems.bag[i]!;
          if (item.rarity === rarity && item.count >= GEM_CRAFT_COUNT) {
            if (this.fuseGem(item.id, rarity, false)) {
              totalFusions++;
              progressed = true;
              break;
            }
          }
        }
      }
    }
    if (totalFusions > 0) this.flush();
    return totalFusions;
  }

  /**
   * Direct Runestone craft: unlocks a Rare copy of `gemId` (5 Runestones), auto-equipping if a slot is free.
   */
  unlockGem(gemId: GemId): boolean {
    const def = getGemDef(gemId);
    if (!def) return false;
    if (this.data.gems.owned.includes(gemId)) return false;
    if (!this.isGemUnlockable(gemId)) return false;
    if (this.data.runestones < def.costRunestones) return false;
    this.data.runestones -= def.costRunestones;
    this.addGemToBag(gemId, 'rare', 1, false);

    const active = this.data.gems.presets[this.data.gems.activePreset]!;
    if (active.length < this.getGemSlots() && !active.some((e) => e.id === gemId)) {
      active.push({ id: gemId, rarity: 'rare' });
    }
    syncGemViews(this.data, this.getGemSlots());
    this.flush();
    return true;
  }

  /**
   * Targeted Runestone forge: crafts an extra Rare copy of any unlocked & already-owned gem
   * (4 Runestones) so Runestones always provide deterministic progress toward Epic & Legendary 3-to-1 fusion.
   */
  forgeGemCopy(gemId: GemId): boolean {
    const def = getGemDef(gemId);
    if (!def) return false;
    if (!this.isGemUnlockable(gemId)) return false;
    if (!this.data.gems.owned.includes(gemId)) return false;
    if (this.data.runestones < GEM_FORGE_COST) return false;
    this.data.runestones -= GEM_FORGE_COST;
    this.addGemToBag(gemId, 'rare', 1, true);
    return true;
  }

  toggleEquipGem(gemId: GemId, rarity?: GemRarity): boolean {
    const active = this.data.gems.presets[this.data.gems.activePreset]!;
    const idx = active.findIndex((e) => e.id === gemId);

    if (idx !== -1) {
      if (rarity && active[idx]!.rarity !== rarity) {
        if (this.getGemBagCount(gemId, rarity) <= 0) return false;
        active[idx]!.rarity = rarity;
      } else {
        active.splice(idx, 1);
      }
      syncGemViews(this.data, this.getGemSlots());
      this.flush();
      return true;
    }

    const chosenRarity = rarity ?? this.getHighestOwnedRarity(gemId);
    if (!chosenRarity || this.getGemBagCount(gemId, chosenRarity) <= 0) return false;

    const maxSlots = this.getGemSlots();
    if (active.length >= maxSlots) return false;
    active.push({ id: gemId, rarity: chosenRarity });
    syncGemViews(this.data, maxSlots);
    this.flush();
    return true;
  }

  getEquippedGemRarity(gemId: GemId): GemRarity | null {
    const active = this.data.gems.presets[this.data.gems.activePreset] ?? [];
    const found = active.find((e) => e.id === gemId);
    return found ? found.rarity : null;
  }

  // ---- Debug helpers (06 §6) ----

  debugGrantCurrency(coins = 10000, runestones = 20): void {
    this.data.coins += coins;
    this.data.runestones += runestones;
    this.flush();
  }

  debugUnlockAllMeta(): void {
    this.devUnlockOverride = true;
    for (let i = 0; i < ALL_SKILLS.length; i++) {
      this.data.spellbook[ALL_SKILLS[i]!.id] = SPELLBOOK_MAX_LEVEL;
    }
    this.data.progress.maxAscensionUnlocked = MAX_ASCENSION;
    this.flush();
  }
}
