import type { MonsterPoolEntry, StageDef, StageModifierId } from '../sim/types';
import { getAscensionPowerBonus } from './ascension';
import type { StageTheme } from './balance';
import { getBossDef } from './bosses';

export const MAX_CAMPAIGN_STAGE = 30;

export interface ChapterInfo {
  id: number;
  name: string;
  stageStart: number;
  stageEnd: number;
}

export const CHAPTERS: readonly ChapterInfo[] = [
  { id: 1, name: '第1章 · 翠绿边疆', stageStart: 1, stageEnd: 6 },
  { id: 2, name: '第2章 · 苍穹迷林', stageStart: 7, stageEnd: 12 },
  { id: 3, name: '第3章 · 霜火炼狱', stageStart: 13, stageEnd: 18 },
  { id: 4, name: '第4章 · 苍穹神殿', stageStart: 19, stageEnd: 24 },
  { id: 5, name: '第5章 · 深渊王座', stageStart: 25, stageEnd: 30 },
];

const FULL_MONSTER_POOL: readonly MonsterPoolEntry[] = [
  { id: 'slime', weight: 22, unlockWave: 1 },
  { id: 'big', weight: 14, unlockWave: 1 },
  { id: 'bat', weight: 12, unlockWave: 2 },
  { id: 'splitter', weight: 10, unlockWave: 2 },
  { id: 'archer', weight: 8, unlockWave: 3 },
  { id: 'bomber', weight: 9, unlockWave: 4 },
  { id: 'armor', weight: 8, unlockWave: 5 },
  { id: 'red', weight: 7, unlockWave: 6 },
  { id: 'shaman', weight: 6, unlockWave: 7 },
  { id: 'horn', weight: 6, unlockWave: 7 },
  { id: 'ghost', weight: 7, unlockWave: 8 },
  { id: 'golem', weight: 5, unlockWave: 10 },
  { id: 'drake', weight: 5, unlockWave: 12 },
];

// Keep the existing spawn budget. Each chapter trains a different response before its finale.
const CHAPTER_POOLS = [[], [], ['splitter', 'shaman'], ['armor', 'bomber'],
  ['bat', 'drake'], ['ghost', 'horn', 'golem']].map((favored) =>
  FULL_MONSTER_POOL.map((m) =>
    favored.includes(m.id) ? { ...m, weight: Math.round(m.weight * 1.5) } : m,
  ),
);

export function getWaveWarning(stage: StageDef, wave: number) {
  if (stage.endless) return;
  if (stage.id === 5 && wave === 2) {
    return {
      title: '飞行潮 · 提前准备对空',
      body: '冰晶骑士和它召来的飞龙都免疫冰伤。先补雷击或激光，飞弹也可以走火焰路线。',
    };
  }
  if (stage.id === 28 && wave === 2) {
    return {
      title: '双王守城 · 兼顾地面与空中',
      body: '大地领主拦截弹道并免疫雷伤，冰晶骑士在空中免疫冰伤。激光或飓风能同时应付两位。',
    };
  }
  const encounter = stage.encounter;
  if (encounter?.waves.includes(wave + 1)) {
    return { title: `第 ${wave + 1} 波 · ${encounter.name}`, body: encounter.tip };
  }
  if (stage.id > 1 && wave === stage.waves - 1) {
    const boss = getBossDef(stage.bossId)!;
    const second = stage.boss2Id && getBossDef(stage.boss2Id);
    return {
      title: `下一波 · ${boss.name}${second ? ` + ${second.name}` : ''}`,
      body: second ? `${boss.tip} ${second.tip}` : boss.tip,
    };
  }
  return undefined;
}

export const RECOMMENDED_POWER: Readonly<Record<number, number>> = {
  1: 5,
  2: 14,
  3: 26,
  4: 38,
  5: 52,
  6: 65,
  7: 75,
  8: 85,
  9: 95,
  10: 105,
  11: 113,
  12: 121,
  13: 129,
  14: 137,
  15: 145,
  16: 152,
  17: 159,
  18: 166,
  19: 173,
  20: 180,
  21: 186,
  22: 192,
  23: 198,
  24: 204,
  25: 210,
  26: 214,
  27: 218,
  28: 222,
  29: 226,
  30: 230,
  0: 95,
};

export function getRecommendedPower(stageId: number, ascension = 0): number {
  const base = RECOMMENDED_POWER[stageId] ?? 0;
  if (stageId === 0 || ascension <= 0) return base;
  return base + getAscensionPowerBonus(ascension);
}

export const STAGE_1: StageDef = {
  id: 1,
  chapter: 1,
  chapterName: '第1章 · 翠绿边疆',
  name: '第1关 · 翠绿草原',
  shortName: '第1关',
  theme: 'grass',
  waves: 20,
  hpMul: 1.0,
  dmgMul: 1.0,
  budgetMul: 1.0,
  bossId: 'slime_king',
  bossHpMul: 0.55,
  unlockNote: '通关解锁：冰霜新星、榴弹',
  monsterPool: [
    { id: 'slime', weight: 40, unlockWave: 1 },
    { id: 'big', weight: 24, unlockWave: 2 },
    { id: 'bat', weight: 20, unlockWave: 3 },
    { id: 'red', weight: 12, unlockWave: 6 },
  ],
  waveOverrides: {
    1: {
      surges: 2,
      groups: [{ id: 'slime', count: 8, formation: 'scatter' }],
    },
    2: {
      surges: 3,
      groups: [
        { id: 'slime', count: 10, formation: 'scatter' },
        { id: 'big', count: 2, formation: 'line' },
      ],
    },
    3: {
      surges: 3,
      groups: [
        { id: 'slime', count: 8, formation: 'scatter' },
        { id: 'bat', count: 5, formation: 'vee' },
      ],
    },
    5: {
      additive: true,
      groups: [{ id: 'big', count: 1, elite: true, affixes: ['tough'], formation: 'line' }],
    },
    6: {
      additive: true,
      groups: [{ id: 'red', count: 2, formation: 'pincer' }],
    },
    10: {
      surges: 2,
      groups: [
        { id: 'big', count: 2, elite: true, formation: 'pincer' },
        { id: 'slime', count: 12, formation: 'line' },
      ],
    },
    15: {
      additive: true,
      groups: [{ id: 'red', count: 1, elite: true, formation: 'line' }],
    },
    20: {
      surges: 2,
      groups: [
        { id: 'slime_king', count: 1, boss: true, formation: 'line' },
        { id: 'slime', count: 6, formation: 'scatter' },
        { id: 'bat', count: 4, formation: 'vee' },
      ],
    },
  },
};

export const STAGE_2: StageDef = {
  id: 2,
  chapter: 1,
  chapterName: '第1章 · 翠绿边疆',
  name: '第2关 · 黄沙遗迹',
  shortName: '第2关',
  theme: 'sand',
  waves: 20,
  hpMul: 1.25,
  dmgMul: 1.15,
  budgetMul: 1.08,
  bossId: 'demon_slime',
  bossHpMul: 0.42,
  unlockNote: '通关解锁：闪电链、龙卷风',
  monsterPool: [
    { id: 'slime', weight: 32, unlockWave: 1 },
    { id: 'big', weight: 18, unlockWave: 2 },
    { id: 'bat', weight: 16, unlockWave: 3 },
    { id: 'splitter', weight: 14, unlockWave: 3 },
    { id: 'archer', weight: 10, unlockWave: 4 },
    { id: 'red', weight: 8, unlockWave: 7 },
  ],
};

export const STAGE_3: StageDef = {
  id: 3,
  chapter: 1,
  chapterName: '第1章 · 翠绿边疆',
  name: '第3关 · 幽暗森林',
  shortName: '第3关',
  theme: 'forest',
  waves: 20,
  hpMul: 1.55,
  dmgMul: 1.25,
  budgetMul: 1.15,
  bossId: 'storm_lord',
  bossHpMul: 0.48,
  encounter: {
    name: '林间空袭',
    tip: '两队蝙蝠从两翼突入。飞弹、冰锥能对空，闪电链还能同时清掉多只。',
    waves: [6, 12, 18],
    squads: [
      { id: 'bat', formation: 'pincer', at: 2, share: 0.11 },
      { id: 'bat', formation: 'vee', at: 11, share: 0.12 },
    ],
  },
  unlockNote: '通关解锁：脉冲激光、陨石术、闪电球',
  monsterPool: [
    { id: 'slime', weight: 30, unlockWave: 1 },
    { id: 'big', weight: 16, unlockWave: 2 },
    { id: 'bat', weight: 14, unlockWave: 3 },
    { id: 'splitter', weight: 10, unlockWave: 3 },
    { id: 'archer', weight: 8, unlockWave: 4 },
    { id: 'bomber', weight: 10, unlockWave: 4 },
    { id: 'armor', weight: 8, unlockWave: 6 },
    { id: 'red', weight: 6, unlockWave: 7 },
  ],
};

export const STAGE_4: StageDef = {
  id: 4,
  chapter: 1,
  chapterName: '第1章 · 翠绿边疆',
  name: '第4关 · 雾雨沼泽',
  shortName: '第4关',
  theme: 'swamp',
  waves: 20,
  hpMul: 1.85,
  dmgMul: 1.36,
  budgetMul: 1.2,
  bossId: 'water_lord',
  bossHpMul: 0.48,
  unlockNote: '通关解锁：聚焦激光、飓风术',
  monsterPool: [
    { id: 'slime', weight: 26, unlockWave: 1 },
    { id: 'big', weight: 14, unlockWave: 2 },
    { id: 'bat', weight: 12, unlockWave: 2 },
    { id: 'splitter', weight: 10, unlockWave: 3 },
    { id: 'archer', weight: 8, unlockWave: 4 },
    { id: 'bomber', weight: 8, unlockWave: 4 },
    { id: 'armor', weight: 8, unlockWave: 5 },
    { id: 'shaman', weight: 9, unlockWave: 5 },
    { id: 'horn', weight: 9, unlockWave: 6 },
    { id: 'red', weight: 6, unlockWave: 8 },
  ],
};

export const STAGE_5: StageDef = {
  id: 5,
  chapter: 1,
  chapterName: '第1章 · 翠绿边疆',
  name: '第5关 · 极寒雪原',
  shortName: '第5关',
  theme: 'snow',
  waves: 20,
  hpMul: 2.15,
  dmgMul: 1.48,
  budgetMul: 1.25,
  bossId: 'ice_knight',
  bossHpMul: 0.25,
  modifiers: ['air_raid'],
  unlockNote: '通关解锁：宝石槽 2',
  monsterPool: [
    { id: 'slime', weight: 22, unlockWave: 1 },
    { id: 'big', weight: 14, unlockWave: 1 },
    { id: 'bat', weight: 12, unlockWave: 2 },
    { id: 'splitter', weight: 9, unlockWave: 2 },
    { id: 'archer', weight: 8, unlockWave: 3 },
    { id: 'bomber', weight: 8, unlockWave: 4 },
    { id: 'armor', weight: 8, unlockWave: 5 },
    { id: 'shaman', weight: 7, unlockWave: 6 },
    { id: 'horn', weight: 7, unlockWave: 6 },
    { id: 'ghost', weight: 10, unlockWave: 6 },
    { id: 'golem', weight: 7, unlockWave: 8 },
    { id: 'red', weight: 6, unlockWave: 9 },
  ],
};

export const STAGE_6: StageDef = {
  id: 6,
  chapter: 1,
  chapterName: '第1章 · 翠绿边疆',
  name: '第6关 · 熔岩山脉',
  shortName: '第6关',
  theme: 'lava',
  waves: 20,
  hpMul: 2.45,
  dmgMul: 1.58,
  budgetMul: 1.3,
  bossId: 'earth_lord',
  bossHpMul: 0.24,
  encounter: {
    name: '岩甲裂隙',
    tip: '大地领主每 12 秒卸甲 5 秒，飞弹和雷击此时有效。风系、激光可持续输出。',
    waves: [20],
  },
  modifiers: ['iron_wall'],
  unlockNote: '通关解锁：宝石槽 3 · 第2章',
  monsterPool: [
    { id: 'slime', weight: 20, unlockWave: 1 },
    { id: 'big', weight: 14, unlockWave: 1 },
    { id: 'bat', weight: 10, unlockWave: 2 },
    { id: 'splitter', weight: 9, unlockWave: 2 },
    { id: 'archer', weight: 8, unlockWave: 3 },
    { id: 'bomber', weight: 9, unlockWave: 4 },
    { id: 'armor', weight: 8, unlockWave: 5 },
    { id: 'shaman', weight: 7, unlockWave: 5 },
    { id: 'horn', weight: 7, unlockWave: 6 },
    { id: 'ghost', weight: 8, unlockWave: 7 },
    { id: 'golem', weight: 7, unlockWave: 8 },
    { id: 'drake', weight: 8, unlockWave: 9 },
    { id: 'red', weight: 6, unlockWave: 10 },
  ],
};

export const STAGE_7: StageDef = {
  id: 7,
  chapter: 2,
  chapterName: '第2章 · 苍穹迷林',
  name: '第7关 · 天空神殿',
  shortName: '第7关',
  theme: 'sky',
  waves: 20,
  hpMul: 2.75,
  dmgMul: 1.7,
  budgetMul: 1.35,
  bossId: 'slime_king',
  bossHpMul: 0.5,
  boss2Id: 'demon_slime',
  boss2HpMul: 0.38,
  modifiers: ['twin_elites'],
  monsterPool: CHAPTER_POOLS[2]!,
};

export const STAGE_8: StageDef = {
  id: 8,
  chapter: 2,
  chapterName: '第2章 · 苍穹迷林',
  name: '第8关 · 风暴峡谷',
  shortName: '第8关',
  theme: 'storm',
  waves: 20,
  hpMul: 3.05,
  dmgMul: 1.82,
  budgetMul: 1.4,
  bossId: 'storm_lord',
  bossHpMul: 0.55,
  modifiers: ['swift_march'],
  monsterPool: CHAPTER_POOLS[2]!,
};

export const STAGE_9: StageDef = {
  id: 9,
  chapter: 2,
  chapterName: '第2章 · 苍穹迷林',
  name: '第9关 · 冰水深渊',
  shortName: '第9关',
  theme: 'abyss',
  waves: 20,
  hpMul: 3.35,
  dmgMul: 1.94,
  budgetMul: 1.44,
  bossId: 'water_lord',
  bossHpMul: 0.42,
  boss2Id: 'ice_knight',
  boss2HpMul: 0.36,
  modifiers: ['regen_mist'],
  encounter: {
    name: '虚实交替',
    tip: '铁盔减免弹道，随后幽灵抵抗物理。雷系或激光都能应付两队。',
    waves: [6, 12, 18],
    squads: [
      { id: 'armor', formation: 'line', at: 1, share: 0.24 },
      { id: 'ghost', formation: 'pincer', at: 11, share: 0.24 },
    ],
  },
  monsterPool: CHAPTER_POOLS[2]!,
};

export const STAGE_10: StageDef = {
  id: 10,
  chapter: 2,
  chapterName: '第2章 · 苍穹迷林',
  name: '第10关 · 暗影前哨',
  shortName: '第10关',
  theme: 'throne',
  waves: 20,
  hpMul: 3.65,
  dmgMul: 2.05,
  budgetMul: 1.48,
  bossId: 'earth_lord',
  bossHpMul: 0.28,
  boss2Id: 'slime_king',
  boss2HpMul: 0.4,
  modifiers: ['boss_frenzy'],
  unlockNote: '通关解锁：无尽模式',
  monsterPool: CHAPTER_POOLS[2]!,
};

interface ExtendedStageBlueprint {
  id: number;
  chapter: number;
  chapterName: string;
  title: string;
  theme: StageTheme;
  hpMul: number;
  dmgMul: number;
  budgetMul: number;
  bossId: StageDef['bossId'];
  bossHpMul: number;
  boss2Id?: StageDef['boss2Id'];
  boss2HpMul?: number;
  modifiers: readonly StageModifierId[];
  unlockNote?: string;
  encounter?: StageDef['encounter'];
}

const EXTENDED_BLUEPRINTS: readonly ExtendedStageBlueprint[] = [
  // Chapter 2 finale (11-12)
  {
    id: 11,
    chapter: 2,
    chapterName: '第2章 · 苍穹迷林',
    title: '林海伏击',
    theme: 'forest',
    hpMul: 3.95,
    dmgMul: 2.15,
    budgetMul: 1.52,
    bossId: 'storm_lord',
    bossHpMul: 0.56,
    modifiers: ['air_raid', 'arcane_surge'],
  },
  {
    id: 12,
    chapter: 2,
    chapterName: '第2章 · 苍穹迷林',
    title: '迷林双王',
    theme: 'swamp',
    hpMul: 4.25,
    dmgMul: 2.25,
    budgetMul: 1.55,
    bossId: 'demon_slime',
    bossHpMul: 0.42,
    boss2Id: 'water_lord',
    boss2HpMul: 0.42,
    modifiers: ['twin_elites', 'regen_mist'],
    encounter: {
      name: '共鸣护盾',
      tip: '双王带盾入场。任一护盾消失后，场上双王易伤 5 秒。用雷系或激光破盾，避开冰疗。',
      waves: [20],
    },
    unlockNote: '通关解锁：宝石槽 4 · 第3章 · 霜火炼狱',
  },

  // Chapter 3 · 霜火炼狱 (13-18)
  {
    id: 13,
    chapter: 3,
    chapterName: '第3章 · 霜火炼狱',
    title: '冻土前线',
    theme: 'snow',
    hpMul: 4.55,
    dmgMul: 2.34,
    budgetMul: 1.58,
    bossId: 'ice_knight',
    bossHpMul: 0.34,
    modifiers: ['shielded_horde'],
  },
  {
    id: 14,
    chapter: 3,
    chapterName: '第3章 · 霜火炼狱',
    title: '焦土隘口',
    theme: 'lava',
    hpMul: 4.85,
    dmgMul: 2.43,
    budgetMul: 1.6,
    bossId: 'earth_lord',
    bossHpMul: 0.3,
    modifiers: ['iron_wall', 'glass_cannon'],
  },
  {
    id: 15,
    chapter: 3,
    chapterName: '第3章 · 霜火炼狱',
    title: '冰火交锋',
    theme: 'snow',
    hpMul: 5.15,
    dmgMul: 2.52,
    budgetMul: 1.62,
    bossId: 'ice_knight',
    bossHpMul: 0.27,
    boss2Id: 'demon_slime',
    boss2HpMul: 0.36,
    modifiers: ['air_raid', 'arcane_surge'],
    encounter: {
      name: '疾袭与铁阵',
      tip: '炸弹虫先冲两翼，铁盔随后列队。用减速配合范围伤害，或引爆虫群清路。',
      waves: [6, 12, 18],
      squads: [
        { id: 'bomber', formation: 'pincer', at: 1, share: 0.12 },
        { id: 'armor', formation: 'line', at: 7, share: 0.26 },
        { id: 'bomber', formation: 'column', at: 12, share: 0.08 },
      ],
    },
  },
  {
    id: 16,
    chapter: 3,
    chapterName: '第3章 · 霜火炼狱',
    title: '赤炎裂谷',
    theme: 'lava',
    hpMul: 5.5,
    dmgMul: 2.62,
    budgetMul: 1.65,
    bossId: 'slime_king',
    bossHpMul: 0.54,
    boss2Id: 'storm_lord',
    boss2HpMul: 0.46,
    modifiers: ['vanguard_rush', 'arcane_surge'],
  },
  {
    id: 17,
    chapter: 3,
    chapterName: '第3章 · 霜火炼狱',
    title: '永冻要塞',
    theme: 'abyss',
    hpMul: 5.85,
    dmgMul: 2.72,
    budgetMul: 1.68,
    bossId: 'water_lord',
    bossHpMul: 0.46,
    boss2Id: 'ice_knight',
    boss2HpMul: 0.36,
    modifiers: ['shielded_horde', 'regen_mist'],
  },
  {
    id: 18,
    chapter: 3,
    chapterName: '第3章 · 霜火炼狱',
    title: '炼狱炉心',
    theme: 'lava',
    hpMul: 6.2,
    dmgMul: 2.82,
    budgetMul: 1.7,
    bossId: 'earth_lord',
    bossHpMul: 0.32,
    boss2Id: 'demon_slime',
    boss2HpMul: 0.38,
    modifiers: ['twin_elites', 'boss_frenzy'],
    encounter: {
      name: '炉心轮战',
      tip: '双王每 8 秒轮流召来碎石兵和炸弹虫。召唤时另一位易伤，大地领主易伤时也会卸甲。',
      waves: [20],
      bossGapSec: 8,
    },
    unlockNote: '通关解锁：第4章 · 苍穹神殿',
  },

  // Chapter 4 · 苍穹神殿 (19-24)
  {
    id: 19,
    chapter: 4,
    chapterName: '第4章 · 苍穹神殿',
    title: '云端长廊',
    theme: 'sky',
    hpMul: 6.55,
    dmgMul: 2.9,
    budgetMul: 1.72,
    bossId: 'storm_lord',
    bossHpMul: 0.56,
    modifiers: ['air_raid', 'vanguard_rush'],
  },
  {
    id: 20,
    chapter: 4,
    chapterName: '第4章 · 苍穹神殿',
    title: '雷霆祭坛',
    theme: 'storm',
    hpMul: 6.95,
    dmgMul: 3.0,
    budgetMul: 1.75,
    bossId: 'water_lord',
    bossHpMul: 0.48,
    boss2Id: 'storm_lord',
    boss2HpMul: 0.48,
    modifiers: ['swift_march', 'arcane_surge'],
    unlockNote: '通关解锁：宝石槽 5',
  },
  {
    id: 21,
    chapter: 4,
    chapterName: '第4章 · 苍穹神殿',
    title: '圣殿守卫',
    theme: 'sky',
    hpMul: 7.35,
    dmgMul: 3.08,
    budgetMul: 1.76,
    bossId: 'ice_knight',
    bossHpMul: 0.36,
    boss2Id: 'slime_king',
    boss2HpMul: 0.48,
    modifiers: ['iron_wall', 'twin_elites'],
    encounter: {
      name: '铁翼护航',
      tip: '重甲列阵，飞龙和蝙蝠随后飞越前排。带能对空的雷系、飓风或激光。',
      waves: [6, 12, 18],
      squads: [
        { id: 'armor', formation: 'line', at: 1, share: 0.23 },
        { id: 'drake', formation: 'vee', at: 6, share: 0.25 },
        { id: 'bat', formation: 'pincer', at: 10, share: 0.09 },
      ],
    },
  },
  {
    id: 22,
    chapter: 4,
    chapterName: '第4章 · 苍穹神殿',
    title: '疾风尖塔',
    theme: 'storm',
    hpMul: 7.75,
    dmgMul: 3.16,
    budgetMul: 1.78,
    bossId: 'demon_slime',
    bossHpMul: 0.44,
    boss2Id: 'ice_knight',
    boss2HpMul: 0.36,
    modifiers: ['twin_elites', 'glass_cannon'],
  },
  {
    id: 23,
    chapter: 4,
    chapterName: '第4章 · 苍穹神殿',
    title: '苍穹圣坛',
    theme: 'sky',
    hpMul: 8.15,
    dmgMul: 3.24,
    budgetMul: 1.8,
    bossId: 'earth_lord',
    bossHpMul: 0.32,
    boss2Id: 'water_lord',
    boss2HpMul: 0.44,
    modifiers: ['regen_mist', 'boss_frenzy'],
  },
  {
    id: 24,
    chapter: 4,
    chapterName: '第4章 · 苍穹神殿',
    title: '天界终审',
    theme: 'storm',
    hpMul: 8.55,
    dmgMul: 3.32,
    budgetMul: 1.82,
    bossId: 'storm_lord',
    bossHpMul: 0.54,
    boss2Id: 'earth_lord',
    boss2HpMul: 0.32,
    modifiers: ['air_raid', 'shielded_horde'],
    encounter: {
      name: '风暴掩护',
      tip: '蝙蝠和飞龙掩护地面领主。清空飞行怪可解除岩甲，或用风系、激光直接穿过防御。',
      waves: [20],
      bossGapSec: 6,
    },
    unlockNote: '通关解锁：第5章 · 深渊王座',
  },

  // Chapter 5 · 深渊王座 (25-30)
  {
    id: 25,
    chapter: 5,
    chapterName: '第5章 · 深渊王座',
    title: '深渊回廊',
    theme: 'abyss',
    hpMul: 8.95,
    dmgMul: 3.4,
    budgetMul: 1.84,
    bossId: 'demon_slime',
    bossHpMul: 0.46,
    boss2Id: 'slime_king',
    boss2HpMul: 0.5,
    modifiers: ['vanguard_rush', 'twin_elites'],
  },
  {
    id: 26,
    chapter: 5,
    chapterName: '第5章 · 深渊王座',
    title: '寒渊裂隙',
    theme: 'abyss',
    hpMul: 9.35,
    dmgMul: 3.48,
    budgetMul: 1.86,
    bossId: 'ice_knight',
    bossHpMul: 0.38,
    boss2Id: 'storm_lord',
    boss2HpMul: 0.5,
    modifiers: ['air_raid', 'boss_frenzy'],
  },
  {
    id: 27,
    chapter: 5,
    chapterName: '第5章 · 深渊王座',
    title: '暗潮涌动',
    theme: 'throne',
    hpMul: 9.75,
    dmgMul: 3.56,
    budgetMul: 1.88,
    bossId: 'water_lord',
    bossHpMul: 0.48,
    boss2Id: 'demon_slime',
    boss2HpMul: 0.42,
    modifiers: ['regen_mist', 'swift_march'],
    encounter: {
      name: '回春突围',
      tip: '萨满为石头人回血，号角随后掩护炸弹虫突进。先用范围爆发清后排，或减速守住城前。',
      waves: [6, 12, 18],
      squads: [
        { id: 'golem', formation: 'column', at: 1, share: 0.23 },
        { id: 'shaman', formation: 'blob', at: 1, share: 0.11 },
        { id: 'horn', formation: 'line', at: 10, share: 0.11 },
        { id: 'bomber', formation: 'pincer', at: 11, share: 0.11 },
      ],
    },
  },
  {
    id: 28,
    chapter: 5,
    chapterName: '第5章 · 深渊王座',
    title: '黑曜堡垒',
    theme: 'throne',
    hpMul: 10.15,
    dmgMul: 3.64,
    budgetMul: 1.9,
    bossId: 'earth_lord',
    bossHpMul: 0.16,
    boss2Id: 'ice_knight',
    boss2HpMul: 0.18,
    modifiers: ['glass_cannon', 'arcane_surge'],
  },
  {
    id: 29,
    chapter: 5,
    chapterName: '第5章 · 深渊王座',
    title: '王座前殿',
    theme: 'throne',
    hpMul: 10.55,
    dmgMul: 3.72,
    budgetMul: 1.92,
    bossId: 'storm_lord',
    bossHpMul: 0.56,
    boss2Id: 'water_lord',
    boss2HpMul: 0.48,
    modifiers: ['twin_elites', 'arcane_surge'],
  },
  {
    id: 30,
    chapter: 5,
    chapterName: '第5章 · 深渊王座',
    title: '终末王座',
    theme: 'throne',
    hpMul: 11.0,
    dmgMul: 3.8,
    budgetMul: 1.95,
    bossId: 'earth_lord',
    bossHpMul: 0.34,
    boss2Id: 'ice_knight',
    boss2HpMul: 0.38,
    modifiers: ['boss_frenzy', 'twin_elites'],
    encounter: {
      name: '王座轮转',
      tip: '每 8 秒切换弱点。大地领主卸甲时可用弹道和雷，冰晶骑士落地时可用地面与冰系技能。',
      waves: [20],
      bossGapSec: 8,
    },
    unlockNote: '主线终章 · 荣耀通关！',
  },
];

const EXTENDED_STAGES: readonly StageDef[] = EXTENDED_BLUEPRINTS.map((b) => ({
  id: b.id,
  chapter: b.chapter,
  chapterName: b.chapterName,
  name: `第${b.id}关 · ${b.title}`,
  shortName: `第${b.id}关`,
  theme: b.theme,
  waves: 20,
  hpMul: b.hpMul,
  dmgMul: b.dmgMul,
  budgetMul: b.budgetMul,
  bossId: b.bossId,
  bossHpMul: b.bossHpMul,
  boss2Id: b.boss2Id,
  boss2HpMul: b.boss2HpMul,
  modifiers: b.modifiers,
  encounter: b.encounter,
  unlockNote: b.unlockNote,
  // Keep armored elites out of the first double-elite wave or the lead-in to a scripted attack.
  monsterPool: [12, 15, 27].includes(b.id)
    ? CHAPTER_POOLS[b.chapter]!.map((m) => m.id === 'armor' ? { ...m, unlockWave: 6 } : m)
    : CHAPTER_POOLS[b.chapter]!,
}));

export const ENDLESS_STAGE: StageDef = {
  id: 0,
  chapter: 0,
  chapterName: '无尽模式',
  name: '无尽模式 · 永夜防线',
  shortName: '无尽',
  theme: 'storm',
  waves: 0,
  endless: true,
  hpMul: 1.0,
  dmgMul: 1.0,
  budgetMul: 1.05,
  bossId: 'slime_king',
  bossHpMul: 0.55,
  unlockNote: '无上限波次 · 每 10 波轮换 Boss · 指数成长',
  monsterPool: FULL_MONSTER_POOL,
};

export const CAMPAIGN_STAGES: readonly StageDef[] = [
  STAGE_1,
  STAGE_2,
  STAGE_3,
  STAGE_4,
  STAGE_5,
  STAGE_6,
  STAGE_7,
  STAGE_8,
  STAGE_9,
  STAGE_10,
  ...EXTENDED_STAGES,
];

export const STAGES: readonly StageDef[] = [...CAMPAIGN_STAGES, ENDLESS_STAGE];

export function getStageDef(stageId: number): StageDef {
  if (stageId === 0) return ENDLESS_STAGE;
  for (let i = 0; i < CAMPAIGN_STAGES.length; i++) {
    if (CAMPAIGN_STAGES[i]!.id === stageId) return CAMPAIGN_STAGES[i]!;
  }
  return STAGE_1;
}
