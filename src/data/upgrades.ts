import type { GemId, GemLoadoutEntry, GemRarity, MetaTalentId, SkillId } from '../sim/types';
import { computeAscensionModifiers } from './ascension';

/**
 * Meta-progression constants matching 06 §1-§4 & Phase B/C long-term progression.
 */
export const INITIAL_UNLOCKED_SKILLS: readonly SkillId[] = [
  'missile',
  'fireball',
  'ice',
  'thunder',
  'log',
];

export const STAGE_UNLOCK_SKILLS: Readonly<Record<number, readonly SkillId[]>> = {
  1: ['nova', 'grenade'],
  2: ['chain', 'tornado'],
  3: ['pulse', 'meteor', 'ball'],
  4: ['focus', 'hurricane'],
};

/** Spellbook upgrade costs (Lv1->2 .. Lv14->15) aligned with 30-stage x 10-Ascension economy. */
export const SPELLBOOK_COSTS: readonly number[] = [
  300, 600, 1100, 1600, 2100, 2600, 3200, 3800, 4500, 5200, 6000, 6800, 7700, 8600,
];
export const SPELLBOOK_MAX_LEVEL = 15;
export const SPELLBOOK_DMG_PER_LEVEL = 0.08; // Lv1->5: +8%/lv (0..+32%); Lv6->15: +6%/lv (+32%..+92% independent)
export const SPELLBOOK_HIGH_DMG_PER_LEVEL = 0.06;

export function getSpellbookUpgradeCost(currentLevel: number): number | null {
  if (currentLevel < 1 || currentLevel >= SPELLBOOK_MAX_LEVEL) return null;
  return SPELLBOOK_COSTS[currentLevel - 1] ?? null;
}

/** Independent skill damage multiplier bonus (Lv1=0, Lv5=+32%, Lv10=+62%, Lv15=+92%). */
export function getSpellbookDmgBonus(level: number): number {
  const lv = Math.max(1, Math.min(SPELLBOOK_MAX_LEVEL, Math.floor(level)));
  if (lv <= 5) return (lv - 1) * SPELLBOOK_DMG_PER_LEVEL;
  return 4 * SPELLBOOK_DMG_PER_LEVEL + (lv - 5) * SPELLBOOK_HIGH_DMG_PER_LEVEL;
}

/** Spellbook mastery CD milestones: Lv8 -5%, Lv12 -10%, Lv15 -12% independent skill CD. */
export function getSpellbookCdReduction(level: number): number {
  if (level >= 15) return 0.12;
  if (level >= 12) return 0.1;
  if (level >= 8) return 0.05;
  return 0;
}

export interface MetaTalentDef {
  id: MetaTalentId;
  name: string;
  desc: string;
  maxLevel: number;
  perLevel: number;
  unit: string;
  cost: (currentLevel: number) => number;
}

export const META_TALENTS: readonly MetaTalentDef[] = [
  {
    id: 'atk',
    name: '攻击强化',
    desc: '基础攻击力每级 +6%',
    maxLevel: 30,
    perLevel: 0.06,
    unit: '%',
    cost: (lv) => Math.round(100 + 85 * lv + 8 * lv * lv),
  },
  {
    id: 'wallHp',
    name: '城墙加固',
    desc: '城墙最大耐久每级 +8%',
    maxLevel: 25,
    perLevel: 0.08,
    unit: '%',
    cost: (lv) => Math.round(100 + 80 * lv + 7 * lv * lv),
  },
  {
    id: 'wallArmor',
    name: '城墙护甲',
    desc: '城墙所受伤害每级降低 2.5%',
    maxLevel: 15,
    perLevel: 0.025,
    unit: '%',
    cost: (lv) => Math.round(150 + 130 * lv + 14 * lv * lv),
  },
  {
    id: 'critRate',
    name: '致命一击',
    desc: '暴击率每级 +1%',
    maxLevel: 20,
    perLevel: 0.01,
    unit: '%',
    cost: (lv) => Math.round(140 + 110 * lv + 11 * lv * lv),
  },
  {
    id: 'critDmg',
    name: '暴击伤害',
    desc: '暴击伤害每级 +6%',
    maxLevel: 20,
    perLevel: 0.06,
    unit: '%',
    cost: (lv) => Math.round(140 + 110 * lv + 11 * lv * lv),
  },
  {
    id: 'cdr',
    name: '冥想',
    desc: '全局冷却缩减每级 +1%',
    maxLevel: 15,
    perLevel: 0.01,
    unit: '%',
    cost: (lv) => Math.round(180 + 150 * lv + 16 * lv * lv),
  },
  {
    id: 'wallRegen',
    name: '修复符文',
    desc: '每波开始回复城墙 +0.5% 最大耐久',
    maxLevel: 15,
    perLevel: 0.005,
    unit: '%',
    cost: (lv) => Math.round(160 + 120 * lv + 13 * lv * lv),
  },
  {
    id: 'reroll',
    name: '预言',
    desc: '每局免费刷新次数 +1',
    maxLevel: 3,
    perLevel: 1,
    unit: '次',
    cost: (lv) => (lv === 0 ? 1200 : lv === 1 ? 3000 : 6000),
  },
  {
    id: 'xpGain',
    name: '学识',
    desc: '局内经验获取每级 +3%',
    maxLevel: 15,
    perLevel: 0.03,
    unit: '%',
    cost: (lv) => Math.round(160 + 120 * lv + 13 * lv * lv),
  },
];

export function getMetaTalentDef(id: MetaTalentId): MetaTalentDef {
  return META_TALENTS.find((t) => t.id === id) ?? META_TALENTS[0]!;
}

// ---- Gem Rarities & 28-Gem Roster (Phase C-1) ----

export const GEM_RARITIES: readonly GemRarity[] = ['common', 'rare', 'epic', 'legendary'];

export const GEM_RARITY_INDEX: Readonly<Record<GemRarity, number>> = {
  common: 0,
  rare: 1,
  epic: 2,
  legendary: 3,
};

export interface GemRarityMeta {
  id: GemRarity;
  label: string;
  color: string;
  bg: string;
  powerBonus: number;
}

export const GEM_RARITY_META: Readonly<Record<GemRarity, GemRarityMeta>> = {
  common: { id: 'common', label: '普通', color: '#4a4a4a', bg: '#f2f2ee', powerBonus: 1 },
  rare: { id: 'rare', label: '稀有', color: '#1b6ca8', bg: '#e3f2fd', powerBonus: 2 },
  epic: { id: 'epic', label: '史诗', color: '#7b2cbf', bg: '#f3e5f5', powerBonus: 4 },
  legendary: { id: 'legendary', label: '传说', color: '#b56e00', bg: '#fff3bf', powerBonus: 7 },
};

export function getNextGemRarity(rarity: GemRarity): GemRarity | null {
  if (rarity === 'common') return 'rare';
  if (rarity === 'rare') return 'epic';
  if (rarity === 'epic') return 'legendary';
  return null;
}

export const GEM_CRAFT_COUNT = 3; // 3 identical gems of same rarity -> 1 next rarity

export type GemCategory = 'starter' | 'offense' | 'defense' | 'utility';

export interface GemDef {
  id: GemId;
  name: string;
  category: GemCategory;
  desc: string;
  unlockStage: number; // 0 = initial, 2 = cleared stage 2, etc.
  costRunestones: number;
  badge: string;
  /** Per-rarity numeric tiers [common, rare, epic, legendary]. */
  tiers: readonly [number, number, number, number];
  /** Optional secondary tier values (e.g. critDmg alongside critRate). */
  tiers2?: readonly [number, number, number, number];
}

export const GEM_UNLOCK_COST = 5;
/** Targeted Runestone craft cost for an extra Rare copy of an owned gem (fuels 3-to-1 Epic/Legendary crafting). */
export const GEM_FORGE_COST = 4;

export function getGemTierValue(def: GemDef, rarity: GemRarity): number {
  return def.tiers[GEM_RARITY_INDEX[rarity]]!;
}

export function getGemTierValue2(def: GemDef, rarity: GemRarity): number {
  return def.tiers2 ? def.tiers2[GEM_RARITY_INDEX[rarity]]! : 0;
}

export const GEMS: readonly GemDef[] = [
  // ---- Original 10 Gems (Rare tier matches original M5-3 baseline values!) ----
  {
    id: 'first_strike',
    name: '先发制人',
    category: 'offense',
    desc: '前 5 波全部伤害提升（随品质 +24% / +30% / +38% / +50%）',
    unlockStage: 0,
    costRunestones: GEM_UNLOCK_COST,
    badge: '前5波增伤',
    tiers: [0.24, 0.3, 0.38, 0.5],
  },
  {
    id: 'last_stand',
    name: '背水一战',
    category: 'offense',
    desc: 'Boss 波全部伤害提升（随品质 +20% / +25% / +33% / +45%）',
    unlockStage: 0,
    costRunestones: GEM_UNLOCK_COST,
    badge: 'Boss增伤',
    tiers: [0.2, 0.25, 0.33, 0.45],
  },
  {
    id: 'fortress',
    name: '坚城',
    category: 'defense',
    desc: '击杀精英怪时回复城墙最大耐久（4% / 5% / 7% / 10%）',
    unlockStage: 2,
    costRunestones: GEM_UNLOCK_COST,
    badge: '精英回墙',
    tiers: [0.04, 0.05, 0.07, 0.1],
  },
  {
    id: 'ice_starter',
    name: '冰锥替身',
    category: 'starter',
    desc: '开局初始技能替换为冰锥，并附加冰锥增伤（0% / +12% / +24% / +40%）',
    unlockStage: 2,
    costRunestones: GEM_UNLOCK_COST,
    badge: '开局冰锥',
    tiers: [0, 0.12, 0.24, 0.4],
  },
  {
    id: 'frost_heart',
    name: '冰风暴之心',
    category: 'offense',
    desc: '冰锥累计命中 36 次召唤 4s 冰风暴（单跳 32% / 40% / 52% / 70% 冰伤并减速 50%）',
    unlockStage: 3,
    costRunestones: GEM_UNLOCK_COST,
    badge: '36击冰暴',
    tiers: [0.32, 0.4, 0.52, 0.7],
  },
  {
    id: 'thunder_resonance',
    name: '雷霆共鸣',
    category: 'offense',
    desc: '雷击命中目标时触发基础闪电链（无需先学习闪电链，高品额外增伤）',
    unlockStage: 3,
    costRunestones: GEM_UNLOCK_COST,
    badge: '雷击电链',
    tiers: [0.85, 1.0, 1.25, 1.55],
  },
  {
    id: 'volt_cloak',
    name: '电风衣',
    category: 'offense',
    desc: '飓风术命中时化为闪电飓风，额外附加雷伤（40% / 50% / 65% / 85%）',
    unlockStage: 4,
    costRunestones: GEM_UNLOCK_COST,
    badge: '雷电飓风',
    tiers: [0.4, 0.5, 0.65, 0.85],
  },
  {
    id: 'ember',
    name: '余烬',
    category: 'offense',
    desc: '所有燃烧伤害提升（+35% / +50% / +70% / +95%），且燃烧可暴击',
    unlockStage: 4,
    costRunestones: GEM_UNLOCK_COST,
    badge: '燃伤暴击',
    tiers: [0.35, 0.5, 0.7, 0.95],
  },
  {
    id: 'winter',
    name: '寒冬',
    category: 'utility',
    desc: '硬控对精英怪的时长系数由 0.5 提升至（0.65 / 0.70 / 0.78 / 0.88）',
    unlockStage: 5,
    costRunestones: GEM_UNLOCK_COST,
    badge: '精英强控',
    tiers: [0.65, 0.7, 0.78, 0.88],
  },
  {
    id: 'multicast_gem',
    name: '多重施法',
    category: 'offense',
    desc: '拥有额外施放的技能再 +1 次，伤害惩罚随品质减轻（-20% / -15% / -10% / -4%）',
    unlockStage: 6,
    costRunestones: GEM_UNLOCK_COST,
    badge: '连发+1',
    tiers: [0.2, 0.15, 0.1, 0.04],
  },

  // ---- 18 New Long-Term Loot Gems (Phase C-1) ----
  {
    id: 'fire_starter',
    name: '火球替身',
    category: 'starter',
    desc: '开局初始技能替换为火球术，并附加火球增伤（0% / +12% / +24% / +40%）',
    unlockStage: 1,
    costRunestones: GEM_UNLOCK_COST,
    badge: '开局火球',
    tiers: [0, 0.12, 0.24, 0.4],
  },
  {
    id: 'thunder_starter',
    name: '雷击替身',
    category: 'starter',
    desc: '开局初始技能替换为雷击，并附加雷击增伤（0% / +12% / +24% / +40%）',
    unlockStage: 2,
    costRunestones: GEM_UNLOCK_COST,
    badge: '开局雷击',
    tiers: [0, 0.12, 0.24, 0.4],
  },
  {
    id: 'log_starter',
    name: '滚木替身',
    category: 'starter',
    desc: '开局初始技能替换为滚木，并附加滚木增伤（0% / +12% / +24% / +40%）',
    unlockStage: 2,
    costRunestones: GEM_UNLOCK_COST,
    badge: '开局滚木',
    tiers: [0, 0.12, 0.24, 0.4],
  },
  {
    id: 'opening_draft',
    name: '先手筹谋',
    category: 'utility',
    desc: '开局立即额外赠送技能三选一机会（1 / 1 / 2 / 2 次）',
    unlockStage: 1,
    costRunestones: GEM_UNLOCK_COST,
    badge: '开局选卡',
    tiers: [1, 1, 2, 2],
  },
  {
    id: 'lucky_reroll',
    name: '命运骰子',
    category: 'utility',
    desc: '每局免费刷新卡牌次数额外增加（+1 / +2 / +3 / +4 次）',
    unlockStage: 1,
    costRunestones: GEM_UNLOCK_COST,
    badge: '刷新+N',
    tiers: [1, 2, 3, 4],
  },
  {
    id: 'executioner',
    name: '处决者',
    category: 'offense',
    desc: '暴击命中非 Boss 怪物时有概率直接秒杀（1.5% / 2.5% / 4% / 6%）',
    unlockStage: 3,
    costRunestones: GEM_UNLOCK_COST,
    badge: '暴击秒杀',
    tiers: [0.015, 0.025, 0.04, 0.06],
  },
  {
    id: 'giant_slayer',
    name: '巨人杀手',
    category: 'offense',
    desc: '对当前血量 ≥ 70% 的敌人伤害提升（+15% / +22% / +32% / +45%）',
    unlockStage: 1,
    costRunestones: GEM_UNLOCK_COST,
    badge: '高血增伤',
    tiers: [0.15, 0.22, 0.32, 0.45],
  },
  {
    id: 'finisher',
    name: '收割者',
    category: 'offense',
    desc: '对当前血量 ≤ 30% 的敌人伤害提升（+20% / +30% / +42% / +60%）',
    unlockStage: 1,
    costRunestones: GEM_UNLOCK_COST,
    badge: '残血斩杀',
    tiers: [0.2, 0.3, 0.42, 0.6],
  },
  {
    id: 'shield_breaker',
    name: '破盾先锋',
    category: 'offense',
    desc: '对拥有护盾的敌人造成额外伤害（+40% / +60% / +85% / +120%）',
    unlockStage: 2,
    costRunestones: GEM_UNLOCK_COST,
    badge: '破盾增伤',
    tiers: [0.4, 0.6, 0.85, 1.2],
  },
  {
    id: 'air_hunter',
    name: '防空专家',
    category: 'offense',
    desc: '对所有飞行怪物伤害提升（+20% / +30% / +42% / +60%）',
    unlockStage: 2,
    costRunestones: GEM_UNLOCK_COST,
    badge: '对空增伤',
    tiers: [0.2, 0.3, 0.42, 0.6],
  },
  {
    id: 'wall_aegis',
    name: '初始壁垒',
    category: 'defense',
    desc: '开局城墙自带护盾（15% / 22% / 32% / 45% 最大耐久）',
    unlockStage: 1,
    costRunestones: GEM_UNLOCK_COST,
    badge: '开局护盾',
    tiers: [0.15, 0.22, 0.32, 0.45],
  },
  {
    id: 'wall_thorns',
    name: '荆棘反震',
    category: 'defense',
    desc: '城墙受击时反弹近墙震荡波（80% / 120% / 170% / 240% 攻击力，冷却 1.5s）并击退敌群',
    unlockStage: 3,
    costRunestones: GEM_UNLOCK_COST,
    badge: '受击反震',
    tiers: [0.8, 1.2, 1.7, 2.4],
  },
  {
    id: 'emergency_nova',
    name: '绝境霜环',
    category: 'defense',
    desc: '每局首次城墙跌破 50% 血量时自动释放强力冰霜新星冻结近墙敌群（冻结 2 / 2.5 / 3.2 / 4s）',
    unlockStage: 3,
    costRunestones: GEM_UNLOCK_COST,
    badge: '半血霜环',
    tiers: [2.0, 2.5, 3.2, 4.0],
  },
  {
    id: 'kill_haste',
    name: '杀戮律动',
    category: 'utility',
    desc: '每击杀 12 名敌人，所有技能当前冷却立即缩减（0.3s / 0.45s / 0.65s / 0.9s）',
    unlockStage: 4,
    costRunestones: GEM_UNLOCK_COST,
    badge: '击杀减CD',
    tiers: [0.3, 0.45, 0.65, 0.9],
  },
  {
    id: 'crit_surge',
    name: '暴击大师',
    category: 'offense',
    desc: '暴击率提升（+4% / +6% / +9% / +12%）且暴击伤害提升（+15% / +25% / +38% / +55%）',
    unlockStage: 3,
    costRunestones: GEM_UNLOCK_COST,
    badge: '双暴强化',
    tiers: [0.04, 0.06, 0.09, 0.12],
    tiers2: [0.15, 0.25, 0.38, 0.55],
  },
  {
    id: 'cooldown_core',
    name: '奥术核心',
    category: 'utility',
    desc: '全局冷却缩减额外提升（+4% / +6% / +9% / +12%）',
    unlockStage: 4,
    costRunestones: GEM_UNLOCK_COST,
    badge: '冷却缩减',
    tiers: [0.04, 0.06, 0.09, 0.12],
  },
  {
    id: 'scholar_eye',
    name: '博学之眼',
    category: 'utility',
    desc: '局内经验获取额外提升（+12% / +18% / +26% / +38%）',
    unlockStage: 1,
    costRunestones: GEM_UNLOCK_COST,
    badge: '经验加速',
    tiers: [0.12, 0.18, 0.26, 0.38],
  },
  {
    id: 'crate_magnet',
    name: '空投信标',
    category: 'utility',
    desc: '击杀精英怪时有概率额外再掉落 1 个战地补给箱（25% / 40% / 65% / 100%）',
    unlockStage: 5,
    costRunestones: GEM_UNLOCK_COST,
    badge: '双倍空投',
    tiers: [0.25, 0.4, 0.65, 1.0],
  },
];

export function getGemDef(id: GemId): GemDef | undefined {
  return GEMS.find((g) => g.id === id);
}

/**
 * Max equippable gem slots scaled across campaign & Ascension (up to 6):
 * 1 initial -> +1 Stage 5 -> +1 Stage 6 -> +1 Stage 12 -> +1 Stage 20 -> +1 clearing Ascension 5.
 */
export function getGemSlotCount(clearedStage: number, bestAscensionCleared = 0): number {
  let slots = 1;
  if (clearedStage >= 5) slots++;
  if (clearedStage >= 6) slots++;
  if (clearedStage >= 12) slots++;
  if (clearedStage >= 20) slots++;
  if (bestAscensionCleared >= 5) slots++;
  return slots;
}

export interface RunRewardBreakdown {
  coins: number;
  baseCoins: number;
  firstClearDouble: boolean;
  runestones: number;
  unlockedSkills: SkillId[];
  unlockedGemSlot: boolean;
  stage1FreeGift: boolean;
  gemDrops: GemLoadoutEntry[];
}

/**
 * Deterministic-compatible loot roll for post-run Gem drops (Phase C-2).
 * Zero monetization: every stage win (or deep wave >= 10) drops 1-3 gems scaled by stage & Ascension.
 */
export function rollRunGemDrops(params: {
  stageId: number;
  endless: boolean;
  won: boolean;
  wave: number;
  stars: number;
  ascension: number;
  clearedStageAfter: number;
  rand: () => number;
}): GemLoadoutEntry[] {
  const { stageId, endless, won, wave, stars, ascension, clearedStageAfter, rand } = params;
  if (!won && wave < 10) return [];

  let count = 1;
  if (won && stars >= 3) count++;
  if (won && (stageId >= 10 || ascension >= 5)) count++;
  if (endless && wave >= 20) count = Math.min(3, Math.floor(wave / 10));

  const pool = GEMS.filter((g) => g.unlockStage <= Math.max(clearedStageAfter, stageId));
  if (pool.length === 0) return [];

  // Endless mode uses stage ID 0. Every ten waves add five stages of quality,
  // capped at wave 100 so long runs can reach legendary without making it automatic.
  const qualityStage = endless ? Math.min(50, Math.floor(wave / 10) * 5) : stageId;
  const drops: GemLoadoutEntry[] = [];
  for (let i = 0; i < count; i++) {
    const def = pool[Math.floor(rand() * pool.length)] ?? pool[0]!;
    const r = rand();
    let rarity: GemRarity;
    const score = r + qualityStage * 0.016 + ascension * 0.052;
    if (ascension >= 10 && i === 0) {
      rarity = r > 0.5 || score >= 1.12 ? 'legendary' : 'epic';
    } else if (score >= 1.12) {
      rarity = 'legendary';
    } else if (score >= 0.84) {
      rarity = 'epic';
    } else if (score >= 0.48) {
      rarity = 'rare';
    } else {
      rarity = 'common';
    }
    drops.push({ id: def.id, rarity });
  }
  return drops;
}

/** Recurring campaign reward, separate from first-clear and star bonuses. */
export function stageRunestones(stageId: number): number {
  return Math.floor(stageId / 12);
}

/**
 * Computes run-end Coins, Runestones, unlocks & Ascension bonuses (06 §1 + Long-Term Progression Sync).
 */
export function computeRunRewards(params: {
  stageId: number;
  endless: boolean;
  won: boolean;
  wave: number;
  kills: number;
  stars: number;
  prevClearedStage: number;
  prevBestStars: number;
  ascension?: number;
  prevBestAscension?: number;
  prevMaxBestAscension?: number;
}): RunRewardBreakdown {
  const {
    stageId,
    endless,
    won,
    wave,
    kills,
    stars,
    prevClearedStage,
    prevBestStars,
    ascension = 0,
    prevBestAscension = 0,
    prevMaxBestAscension = 0,
  } = params;
  const ascMods = computeAscensionModifiers(ascension);
  const winBonus =
    !endless && won ? Math.round(stageId * 100 + Math.pow(stageId, 1.35) * 16) : 0;
  // Reward progress past each wave, even on a failed push. No bonus for retreating on wave one.
  const waveBonus = endless ? 0 : Math.max(0, stageId - 1) * 9 * Math.max(0, wave - (won ? 0 : 1));
  const baseCoins = Math.max(
    0,
    Math.floor((wave * 10 + kills * 0.5 + waveBonus + winBonus) * ascMods.coinMul),
  );
  const firstClear = !endless && won && stageId > prevClearedStage;
  const coins = firstClear ? baseCoins * 2 : baseCoins;

  let runestones = 0;
  if (endless) {
    runestones = Math.floor(wave / 10);
  } else if (won) {
    runestones += stageRunestones(stageId);
    if (firstClear) runestones += 3;
    if (stars >= 3 && prevBestStars < 3) runestones += 2;
    if (ascension > 0) {
      runestones += ascMods.repeatableRunestones;
      if (ascension > prevBestAscension) {
        runestones += ascMods.bonusRunestones;
      }
    }
  }

  const unlockedSkills: SkillId[] = [];
  if (firstClear && STAGE_UNLOCK_SKILLS[stageId]) {
    for (const s of STAGE_UNLOCK_SKILLS[stageId]!) unlockedSkills.push(s);
  }

  const unlockedStageGemSlot =
    firstClear && (stageId === 5 || stageId === 6 || stageId === 12 || stageId === 20);
  const unlockedAscGemSlot = !endless && won && ascension >= 5 && prevMaxBestAscension < 5;
  const unlockedGemSlot = unlockedStageGemSlot || unlockedAscGemSlot;
  const stage1FreeGift = firstClear && stageId === 1;

  return {
    coins,
    baseCoins,
    firstClearDouble: firstClear,
    runestones,
    unlockedSkills,
    unlockedGemSlot,
    stage1FreeGift,
    gemDrops: [],
  };
}
