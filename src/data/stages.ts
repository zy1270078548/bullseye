import type { MonsterPoolEntry, StageDef } from '../sim/types';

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

export const RECOMMENDED_POWER: Readonly<Record<number, number>> = {
  1: 0,
  2: 12,
  3: 20,
  4: 28,
  5: 36,
  6: 44,
  7: 50,
  8: 56,
  9: 64,
  10: 72,
  0: 55,
};

/**
 * All 10 campaign stages matching 04 §5 + Stage 1 handwritten pacing (04 §5.3).
 */
export const STAGE_1: StageDef = {
  id: 1,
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
  name: '第3关 · 幽暗森林',
  shortName: '第3关',
  theme: 'forest',
  waves: 20,
  hpMul: 1.6,
  dmgMul: 1.28,
  budgetMul: 1.15,
  bossId: 'storm_lord',
  bossHpMul: 0.48,
  unlockNote: '通关解锁：脉冲激光、陨石术',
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
  name: '第4关 · 雾雨沼泽',
  shortName: '第4关',
  theme: 'swamp',
  waves: 20,
  hpMul: 1.95,
  dmgMul: 1.4,
  budgetMul: 1.22,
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
  name: '第5关 · 极寒雪原',
  shortName: '第5关',
  theme: 'snow',
  waves: 20,
  hpMul: 2.3,
  dmgMul: 1.52,
  budgetMul: 1.28,
  bossId: 'ice_knight',
  bossHpMul: 0.3,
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
  name: '第6关 · 熔岩山脉',
  shortName: '第6关',
  theme: 'lava',
  waves: 20,
  hpMul: 2.75,
  dmgMul: 1.65,
  budgetMul: 1.34,
  bossId: 'earth_lord',
  bossHpMul: 0.26,
  unlockNote: '通关解锁：宝石槽 3',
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
  name: '第7关 · 天空神殿',
  shortName: '第7关',
  theme: 'sky',
  waves: 20,
  hpMul: 3.2,
  dmgMul: 1.78,
  budgetMul: 1.4,
  bossId: 'slime_king',
  bossHpMul: 0.5,
  boss2Id: 'demon_slime',
  boss2HpMul: 0.38,
  monsterPool: FULL_MONSTER_POOL,
};

export const STAGE_8: StageDef = {
  id: 8,
  name: '第8关 · 风暴峡谷',
  shortName: '第8关',
  theme: 'storm',
  waves: 20,
  hpMul: 3.7,
  dmgMul: 1.92,
  budgetMul: 1.45,
  bossId: 'storm_lord',
  bossHpMul: 0.55,
  monsterPool: FULL_MONSTER_POOL,
};

export const STAGE_9: StageDef = {
  id: 9,
  name: '第9关 · 冰水深渊',
  shortName: '第9关',
  theme: 'abyss',
  waves: 20,
  hpMul: 4.1,
  dmgMul: 2.06,
  budgetMul: 1.5,
  bossId: 'water_lord',
  bossHpMul: 0.42,
  boss2Id: 'ice_knight',
  boss2HpMul: 0.36,
  monsterPool: FULL_MONSTER_POOL,
};

export const STAGE_10: StageDef = {
  id: 10,
  name: '第10关 · 深渊王座',
  shortName: '第10关',
  theme: 'throne',
  waves: 20,
  hpMul: 4.5,
  dmgMul: 2.2,
  budgetMul: 1.55,
  bossId: 'earth_lord',
  bossHpMul: 0.28,
  boss2Id: 'slime_king',
  boss2HpMul: 0.4,
  unlockNote: '通关解锁：无尽模式',
  monsterPool: FULL_MONSTER_POOL,
};

export const ENDLESS_STAGE: StageDef = {
  id: 0,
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
];

export const STAGES: readonly StageDef[] = [...CAMPAIGN_STAGES, ENDLESS_STAGE];

export function getStageDef(stageId: number): StageDef {
  if (stageId === 0) return ENDLESS_STAGE;
  for (let i = 0; i < CAMPAIGN_STAGES.length; i++) {
    if (CAMPAIGN_STAGES[i]!.id === stageId) return CAMPAIGN_STAGES[i]!;
  }
  return STAGE_1;
}
