export const MAX_ASCENSION = 10;

export interface AscensionTierDef {
  level: number;
  title: string;
  desc: string;
}

/**
 * Cumulative Ascension difficulty levels 1..10 (Phase B-2).
 */
export const ASCENSION_TIERS: readonly AscensionTierDef[] = [
  { level: 1, title: '进阶 I', desc: '怪物生命 +15%，金币与高阶宝石掉率提升' },
  { level: 2, title: '进阶 II', desc: '怪物伤害 +15%，金币奖励再 +15%' },
  { level: 3, title: '进阶 III', desc: '全体怪物移速 +8%' },
  { level: 4, title: '进阶 IV', desc: '精英怪额外 +1 条词缀' },
  { level: 5, title: '进阶 V', desc: '城墙最大耐久 -15%，宝石掉落品质大幅提高' },
  { level: 6, title: '进阶 VI', desc: 'Boss 生命 +20%，且 65% 血量提前狂暴' },
  { level: 7, title: '进阶 VII', desc: '全体怪物入场自带 10% 护盾' },
  { level: 8, title: '进阶 VIII', desc: '波次推进节奏加快（26 秒/波）' },
  { level: 9, title: '进阶 IX', desc: '第 5/10/15 波额外多刷 1 只精英怪' },
  { level: 10, title: '进阶 X · 深渊极限', desc: '怪物生命再 +25%，奖励翻倍且必掉高阶宝石' },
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
    coinMul: a >= 10 ? 2.0 : 1 + a * 0.1,
    bonusRunestones: a >= 5 ? 2 : a >= 1 ? 1 : 0,
  };
}
