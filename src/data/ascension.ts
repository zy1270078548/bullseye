export const MAX_ASCENSION = 10;

export interface AscensionTierDef {
  level: number;
  title: string;
  desc: string;
}

/**
 * Cumulative Ascension difficulty levels 1..10 (Phase B-2 + Long-Term Progression Sync).
 */
export const ASCENSION_TIERS: readonly AscensionTierDef[] = [
  { level: 1, title: '进阶 I', desc: '怪物生命 +15%，通关稳定产出符石与更高金币' },
  { level: 2, title: '进阶 II', desc: '怪物伤害 +15%，金币倍率进一步提高' },
  { level: 3, title: '进阶 III', desc: '全体怪物移速 +8%' },
  { level: 4, title: '进阶 IV', desc: '精英怪额外 +1 条词缀，刷新本关苦难纪录额外获得 2 符石' },
  { level: 5, title: '进阶 V', desc: '城墙最大耐久 -15%，首次达标解锁 1 个宝石槽' },
  { level: 6, title: '进阶 VI', desc: 'Boss 生命 +20%，且 65% 血量提前狂暴' },
  { level: 7, title: '进阶 VII', desc: '全体怪物入场自带 10% 护盾' },
  { level: 8, title: '进阶 VIII', desc: '波次推进加快（26 秒/波），每次通关额外 +3 符石' },
  { level: 9, title: '进阶 IX', desc: '第 5/10/15 波额外多刷 1 只精英怪' },
  { level: 10, title: '进阶 X · 深渊极限', desc: '怪物生命再 +25%，金币 ×3，有掉落时首颗宝石至少为史诗' },
];

export interface AscensionModifiers {
  hpMul: number;
  dmgMul: number;
  speedMul: number;
  extraAffixes: number;
  wallHpMul: number;
  bossHpMul: number;
  bossEnrageThreshold: number;
  entryShieldPct: number;
  waveDurationSec: number | null;
  extraElitePerMilestone: number;
  coinMul: number;
  bonusRunestones: number;
  repeatableRunestones: number;
}

export function getAscensionPowerBonus(ascension: number): number {
  const a = Math.max(0, Math.min(MAX_ASCENSION, Math.floor(ascension)));
  if (a <= 0) return 0;
  return a * 7 + (a >= 6 ? 3 : 0) + (a >= 10 ? 2 : 0);
}

export function computeAscensionModifiers(ascension: number): AscensionModifiers {
  const a = Math.max(0, Math.min(MAX_ASCENSION, Math.floor(ascension)));
  let hpMul = 1;
  if (a >= 1) hpMul *= 1.15;
  if (a >= 10) hpMul *= 1.25;

  return {
    hpMul,
    dmgMul: a >= 2 ? 1.15 : 1,
    speedMul: a >= 3 ? 1.08 : 1,
    extraAffixes: a >= 4 ? 1 : 0,
    wallHpMul: a >= 5 ? 0.85 : 1,
    bossHpMul: a >= 6 ? 1.2 : 1,
    bossEnrageThreshold: a >= 6 ? 0.65 : 0.5,
    entryShieldPct: a >= 7 ? 0.1 : 0,
    waveDurationSec: a >= 8 ? 26 : null,
    extraElitePerMilestone: a >= 9 ? 1 : 0,
    coinMul: a >= 10 ? 3.0 : 1 + a * 0.18,
    bonusRunestones: a >= 8 ? 3 : a >= 4 ? 2 : a >= 1 ? 1 : 0,
    repeatableRunestones: a >= 8 ? 3 : a >= 5 ? 2 : a >= 1 ? 1 : 0,
  };
}
