import { DEFAULT_SETTINGS, type GameSettings } from '../app/settingsStore';
import {
  evaluateNewAchievements,
  type AchievementDef,
} from '../data/achievements';
import { DEV_UNLOCK_ALL } from '../data/balance';
import {
  computeRunRewards,
  getGemDef,
  getGemSlotCount,
  getMetaTalentDef,
  getSpellbookUpgradeCost,
  INITIAL_UNLOCKED_SKILLS,
  META_TALENTS,
  SPELLBOOK_MAX_LEVEL,
  STAGE_UNLOCK_SKILLS,
  type RunRewardBreakdown,
} from '../data/upgrades';
import { ALL_SKILLS } from '../data/skills';
import type { GemId, MetaTalentId, MonsterId, RunSnapshot, SkillId } from '../sim/types';

export const SAVE_STORAGE_KEY = 'bullseye.save';
export const SAVE_BACKUP_KEY = 'bullseye.save.bak';
export const SAVE_VERSION = 1;

export interface SaveData {
  version: 1;
  createdAt: number;
  updatedAt: number;
  coins: number;
  runestones: number;
  progress: {
    clearedStage: number;
    stars: Record<number, 0 | 1 | 2 | 3>;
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

/**
 * Versioned migration registry (06 §5): upgrades older save versions step-by-step to SAVE_VERSION.
 */
export const SAVE_MIGRATIONS: Record<number, SaveMigrationFn> = {
  0: (old) => {
    const base = createFreshSave(typeof old.createdAt === 'number' ? old.createdAt : Date.now());
    const oldProg = (old.progress ?? {}) as Record<string, unknown>;
    return {
      ...base,
      ...old,
      version: 1,
      progress: {
        ...base.progress,
        ...oldProg,
        achievements: Array.isArray(oldProg.achievements) ? oldProg.achievements : [],
        tutorialFlags:
          oldProg.tutorialFlags && typeof oldProg.tutorialFlags === 'object'
            ? (oldProg.tutorialFlags as Record<string, boolean>)
            : {},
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
    version: 1,
    createdAt: nowMs,
    updatedAt: nowMs,
    coins: 0,
    runestones: 0,
    progress: {
      clearedStage: 0,
      stars: {},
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

function sanitizeSaveData(raw: unknown): SaveData | null {
  if (!raw || typeof raw !== 'object') return null;
  let obj = raw as Record<string, unknown>;
  let ver = typeof obj.version === 'number' ? Math.floor(obj.version) : 0;

  // Apply step-by-step migrations if needed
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
    fresh.progress.clearedStage = clampInt(p.clearedStage, 0, 10, 0);
    fresh.progress.endlessBest = clampInt(p.endlessBest, 0, 10000, 0);
    if (p.stars && typeof p.stars === 'object') {
      for (const [k, v] of Object.entries(p.stars as Record<string, unknown>)) {
        const sid = Number(k);
        if (sid >= 1 && sid <= 10) {
          fresh.progress.stars[sid] = clampInt(v, 0, 3, 0) as 0 | 1 | 2 | 3;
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
  // Ensure skills unlocked by clearedStage are at least Lv1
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

  // Gems
  if (obj.gems && typeof obj.gems === 'object') {
    const gm = obj.gems as Record<string, unknown>;
    if (Array.isArray(gm.owned)) {
      const seen = new Set<GemId>();
      for (const g of gm.owned) {
        if (typeof g === 'string' && getGemDef(g as GemId) && !seen.has(g as GemId)) {
          seen.add(g as GemId);
          fresh.gems.owned.push(g as GemId);
        }
      }
    }
    const maxSlots = getGemSlotCount(fresh.progress.clearedStage);
    if (Array.isArray(gm.equipped)) {
      const seen = new Set<GemId>();
      for (const g of gm.equipped) {
        if (
          typeof g === 'string' &&
          fresh.gems.owned.includes(g as GemId) &&
          !seen.has(g as GemId) &&
          fresh.gems.equipped.length < maxSlots
        ) {
          seen.add(g as GemId);
          fresh.gems.equipped.push(g as GemId);
        }
      }
    }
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
  if (obj.runSnapshot && typeof obj.runSnapshot === 'object') {
    const snap = obj.runSnapshot as RunSnapshot;
    if (snap.version === 1 && Array.isArray(snap.skills) && snap.skills.length > 0) {
      fresh.runSnapshot = snap;
    }
  }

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
 * Unified persistent SaveManager (06 §5):
 * - Stores in `bullseye.save` with pre-write backup `bullseye.save.bak`
 * - 500ms debounced persistence + immediate flush for critical lifecycle/purchase events
 * - Automatic backup recovery on corruption & step-by-step version migrations
 * - Base64 export / import for iOS/cross-device backup
 * - Authoritative meta progression methods (Spellbook, Talents, Gems, Rewards, Achievements)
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

    // Primary corrupted or missing -> try backup
    const bakRaw = this.backend.getItem(SAVE_BACKUP_KEY);
    const backup = this.parseStored(bakRaw);
    if (backup) {
      if (primaryRaw !== null) this.recoveredFromBackup = true;
      return backup;
    }

    if (primaryRaw !== null || bakRaw !== null) {
      this.resetDueToCorruption = true;
    }

    // Attempt one-time import from M3/M4 legacy keys if present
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
              if (sid >= 1 && sid <= 10 && v > 0) {
                target.progress.stars[sid] = Math.min(3, Math.floor(v)) as 0 | 1 | 2 | 3;
                if (sid > target.progress.clearedStage) target.progress.clearedStage = sid;
              }
            }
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

  /** Schedules a 500ms debounced save (06 §5). */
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

  /** Immediately writes `.bak` backup then primary save JSON. */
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
      // Back up current save before overwriting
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
    return sum;
  }

  getStageStars(stageId: number): number {
    return this.data.progress.stars[stageId] ?? 0;
  }

  getEndlessBestWave(): number {
    return this.data.progress.endlessBest;
  }

  isStageUnlocked(stageId: number): boolean {
    if (this.devUnlockOverride) return true;
    if (stageId === 1) return true;
    if (stageId === 0) return this.data.progress.clearedStage >= 10;
    return stageId <= this.data.progress.clearedStage + 1;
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
    for (const st of Object.values(this.data.progress.stars)) {
      if (st > maxStars) maxStars = st;
    }
    let maxSpellbookLevel = 0;
    for (const lv of Object.values(this.data.spellbook)) {
      if (lv > maxSpellbookLevel) maxSpellbookLevel = lv;
    }

    const newly = evaluateNewAchievements({
      clearedStage: this.data.progress.clearedStage,
      maxStars,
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

  // ---- Run End Settlement (06 §1 & §2) ----

  settleRun(params: {
    stageId: number;
    endless: boolean;
    won: boolean;
    wave: number;
    kills: number;
    stars: number;
    durationSec: number;
  }): RunRewardBreakdown {
    const prevCleared = this.data.progress.clearedStage;
    const prevStars = params.endless ? 0 : (this.data.progress.stars[params.stageId] ?? 0);

    const reward = computeRunRewards({
      stageId: params.stageId,
      endless: params.endless,
      won: params.won,
      wave: params.wave,
      kills: params.kills,
      stars: params.stars,
      prevClearedStage: prevCleared,
      prevBestStars: prevStars,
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
        this.data.progress.clearedStage = params.stageId;
      }
      if (params.stars > prevStars) {
        this.data.progress.stars[params.stageId] = Math.min(3, Math.max(1, params.stars)) as
          | 0
          | 1
          | 2
          | 3;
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

    // Stage 1 clear gift: free upgrade of any Lv1 spellbook to Lv2!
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

  // ---- Gems (06 §4) ----

  getGemSlots(): number {
    if (this.devUnlockOverride) return 3;
    return getGemSlotCount(this.data.progress.clearedStage);
  }

  isGemUnlockable(gemId: GemId): boolean {
    const def = getGemDef(gemId);
    if (!def) return false;
    if (this.devUnlockOverride) return true;
    return this.data.progress.clearedStage >= def.unlockStage;
  }

  unlockGem(gemId: GemId): boolean {
    const def = getGemDef(gemId);
    if (!def) return false;
    if (this.data.gems.owned.includes(gemId)) return false;
    if (!this.isGemUnlockable(gemId)) return false;
    if (this.data.runestones < def.costRunestones) return false;
    this.data.runestones -= def.costRunestones;
    this.data.gems.owned.push(gemId);
    // Auto-equip if a free slot is available
    if (this.data.gems.equipped.length < this.getGemSlots()) {
      this.data.gems.equipped.push(gemId);
    }
    this.flush();
    return true;
  }

  toggleEquipGem(gemId: GemId): boolean {
    if (!this.data.gems.owned.includes(gemId)) return false;
    const idx = this.data.gems.equipped.indexOf(gemId);
    if (idx !== -1) {
      this.data.gems.equipped.splice(idx, 1);
      this.flush();
      return true;
    }
    const maxSlots = this.getGemSlots();
    if (this.data.gems.equipped.length >= maxSlots) return false;
    this.data.gems.equipped.push(gemId);
    this.flush();
    return true;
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
    this.flush();
  }
}
