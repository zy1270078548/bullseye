export type CrateRewardId =
  | 'double_pick'
  | 'triple_pick'
  | 'wall_bastion'
  | 'arcane_overdrive';

export interface CrateRewardDef {
  id: CrateRewardId;
  name: string;
  icon: string;
  weight: number;
  desc: string;
}

/**
 * Elite Supply Crate loot table (Phase A-1):
 * Dropped automatically when defeating Elite monsters (e.g. waves 5/10/15).
 */
export const CRATE_REWARDS: readonly CrateRewardDef[] = [
  {
    id: 'double_pick',
    name: '双倍补给',
    icon: '[补给]',
    weight: 40,
    desc: '获得 2 次技能三选一机会！',
  },
  {
    id: 'triple_pick',
    name: '超级空投',
    icon: '[空投]',
    weight: 18,
    desc: '连抽狂欢！获得 3 次技能三选一机会！',
  },
  {
    id: 'wall_bastion',
    name: '应急城防',
    icon: '[护盾]',
    weight: 24,
    desc: '城墙回复 30% 耐久，并获得 25% 城墙护盾！',
  },
  {
    id: 'arcane_overdrive',
    name: '奥术过载',
    icon: '[过载]',
    weight: 18,
    desc: '全技能冷却立即清零，15 秒内冷却速度 ×1.6！',
  },
];

export const CRATE_CONSTANTS = {
  wallHealPct: 0.3,
  wallShieldPct: 0.25,
  overdriveDurationSec: 15,
  overdriveCdSpeedMul: 1.6,
} as const;

export function getCrateRewardDef(id: CrateRewardId): CrateRewardDef {
  for (let i = 0; i < CRATE_REWARDS.length; i++) {
    if (CRATE_REWARDS[i]!.id === id) return CRATE_REWARDS[i]!;
  }
  return CRATE_REWARDS[0]!;
}
