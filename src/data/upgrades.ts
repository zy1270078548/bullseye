import type { GemId, MetaTalentId, SkillId } from '../sim/types';

/**
 * Meta-progression constants matching 06 §1-§4 & 03 §0/§15.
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
  3: ['pulse', 'meteor'],
  4: ['focus', 'hurricane'],
};

/** Spellbook upgrade costs (Lv1->2, Lv2->3, Lv3->4, Lv4->5) per 06 §2. */
export const SPELLBOOK_COSTS: readonly number[] = [300, 900, 2400, 6000];
export const SPELLBOOK_MAX_LEVEL = 5;
export const SPELLBOOK_DMG_PER_LEVEL = 0.08; // +8% per level above Lv1 (Lv5 = +32%)

export function getSpellbookUpgradeCost(currentLevel: number): number | null {
  if (currentLevel < 1 || currentLevel >= SPELLBOOK_MAX_LEVEL) return null;
  return SPELLBOOK_COSTS[currentLevel - 1] ?? null;
}

export function getSpellbookDmgBonus(level: number): number {
  return Math.max(0, level - 1) * SPELLBOOK_DMG_PER_LEVEL;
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
    maxLevel: 20,
    perLevel: 0.06,
    unit: '%',
    cost: (lv) => Math.round(100 * Math.pow(1.35, lv)),
  },
  {
    id: 'wallHp',
    name: '城墙加固',
    desc: '城墙最大耐久每级 +8%',
    maxLevel: 20,
    perLevel: 0.08,
    unit: '%',
    cost: (lv) => Math.round(100 * Math.pow(1.35, lv)),
  },
  {
    id: 'critRate',
    name: '致命一击',
    desc: '暴击率每级 +1%',
    maxLevel: 15,
    perLevel: 0.01,
    unit: '%',
    cost: (lv) => Math.round(150 * Math.pow(1.4, lv)),
  },
  {
    id: 'critDmg',
    name: '暴击伤害',
    desc: '暴击伤害每级 +6%',
    maxLevel: 15,
    perLevel: 0.06,
    unit: '%',
    cost: (lv) => Math.round(150 * Math.pow(1.4, lv)),
  },
  {
    id: 'cdr',
    name: '冥想',
    desc: '全局冷却缩减每级 +1%',
    maxLevel: 10,
    perLevel: 0.01,
    unit: '%',
    cost: (lv) => Math.round(200 * Math.pow(1.45, lv)),
  },
  {
    id: 'wallRegen',
    name: '修复符文',
    desc: '每波开始回复城墙 +0.5% 最大耐久',
    maxLevel: 10,
    perLevel: 0.005,
    unit: '%',
    cost: (lv) => Math.round(200 * Math.pow(1.45, lv)),
  },
  {
    id: 'reroll',
    name: '预言',
    desc: '每局免费刷新次数 +1',
    maxLevel: 2,
    perLevel: 1,
    unit: '次',
    cost: (lv) => (lv === 0 ? 1500 : 5000),
  },
  {
    id: 'xpGain',
    name: '学识',
    desc: '局内经验获取每级 +3%',
    maxLevel: 10,
    perLevel: 0.03,
    unit: '%',
    cost: (lv) => Math.round(200 * Math.pow(1.45, lv)),
  },
];

export function getMetaTalentDef(id: MetaTalentId): MetaTalentDef {
  return META_TALENTS.find((t) => t.id === id) ?? META_TALENTS[0]!;
}

export interface GemDef {
  id: GemId;
  name: string;
  desc: string;
  unlockStage: number; // 0 = initial, 2 = cleared stage 2, etc.
  costRunestones: number;
  badge: string;
}

export const GEM_UNLOCK_COST = 5;

export const GEMS: readonly GemDef[] = [
  {
    id: 'first_strike',
    name: '先发制人',
    desc: '前 5 波全部伤害 +30%',
    unlockStage: 0,
    costRunestones: GEM_UNLOCK_COST,
    badge: '前5波+30%',
  },
  {
    id: 'last_stand',
    name: '背水一战',
    desc: 'Boss 波全部伤害 +25%',
    unlockStage: 0,
    costRunestones: GEM_UNLOCK_COST,
    badge: 'Boss+25%',
  },
  {
    id: 'fortress',
    name: '坚城',
    desc: '击杀精英怪时回复 5% 城墙最大耐久',
    unlockStage: 2,
    costRunestones: GEM_UNLOCK_COST,
    badge: '精英回墙',
  },
  {
    id: 'ice_starter',
    name: '冰锥替身',
    desc: '开局初始技能由奥术飞弹替换为冰锥',
    unlockStage: 2,
    costRunestones: GEM_UNLOCK_COST,
    badge: '开局冰锥',
  },
  {
    id: 'frost_heart',
    name: '冰风暴之心',
    desc: '冰锥累计命中 36 次后，在最密敌群处召唤冰风暴 4s（半径 110，每 0.25s 40% 冰伤并减速 50%）',
    unlockStage: 3,
    costRunestones: GEM_UNLOCK_COST,
    badge: '36击冰暴',
  },
  {
    id: 'thunder_resonance',
    name: '雷霆共鸣',
    desc: '雷击命中目标时触发一次基础闪电链（无需先学习闪电链）',
    unlockStage: 3,
    costRunestones: GEM_UNLOCK_COST,
    badge: '雷击电链',
  },
  {
    id: 'volt_cloak',
    name: '电风衣',
    desc: '飓风术命中时化为闪电飓风，额外附加 50% 雷元素伤害',
    unlockStage: 4,
    costRunestones: GEM_UNLOCK_COST,
    badge: '雷电飓风',
  },
  {
    id: 'ember',
    name: '余烬',
    desc: '所有燃烧伤害 +50%，且燃烧持续伤害可以暴击',
    unlockStage: 4,
    costRunestones: GEM_UNLOCK_COST,
    badge: '燃伤暴击',
  },
  {
    id: 'winter',
    name: '寒冬',
    desc: '硬控（冻结/麻痹/眩晕）对精英怪的时长系数由 0.5 提升至 0.7',
    unlockStage: 5,
    costRunestones: GEM_UNLOCK_COST,
    badge: '精英控0.7',
  },
  {
    id: 'multicast_gem',
    name: '多重施法',
    desc: '所有拥有“额外施放”的技能额外施放次数再 +1，但伤害 -15%',
    unlockStage: 6,
    costRunestones: GEM_UNLOCK_COST,
    badge: '连发+1',
  },
];

export function getGemDef(id: GemId): GemDef | undefined {
  return GEMS.find((g) => g.id === id);
}

/** Max equippable gem slots based on clearedStage (1 initial, +1 at Stage 5, +1 at Stage 6 per 06 §4). */
export function getGemSlotCount(clearedStage: number): number {
  let slots = 1;
  if (clearedStage >= 5) slots++;
  if (clearedStage >= 6) slots++;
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
}

/**
 * Computes run-end Coins & Runestones strictly per 06 §1.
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
}): RunRewardBreakdown {
  const { stageId, endless, won, wave, kills, stars, prevClearedStage, prevBestStars } = params;
  const winBonus = !endless && won ? stageId * 80 : 0;
  const baseCoins = Math.max(0, Math.floor(wave * 10 + kills * 0.5 + winBonus));
  const firstClear = !endless && won && stageId > prevClearedStage;
  const coins = firstClear ? baseCoins * 2 : baseCoins;

  let runestones = 0;
  if (endless) {
    runestones = Math.floor(wave / 10);
  } else if (won) {
    if (firstClear) runestones += 3;
    if (stars >= 3 && prevBestStars < 3) runestones += 2;
  }

  const unlockedSkills: SkillId[] = [];
  if (firstClear && STAGE_UNLOCK_SKILLS[stageId]) {
    for (const s of STAGE_UNLOCK_SKILLS[stageId]!) unlockedSkills.push(s);
  }

  const unlockedGemSlot = firstClear && (stageId === 5 || stageId === 6);
  const stage1FreeGift = firstClear && stageId === 1;

  return {
    coins,
    baseCoins,
    firstClearDouble: firstClear,
    runestones,
    unlockedSkills,
    unlockedGemSlot,
    stage1FreeGift,
  };
}
