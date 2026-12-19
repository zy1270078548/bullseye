import type { FallbackCardId, FallbackTalentDef } from '../sim/types';

export const FALLBACK_TALENTS: readonly FallbackTalentDef[] = [
  {
    id: 'wall_repair',
    name: '城墙修补',
    icon: 'repair',
    value: 0.3,
    descTpl: '立即回复城墙 {valuePct}% 最大耐久',
  },
  {
    id: 'wall_fortify',
    name: '城墙加固',
    icon: 'fortify',
    value: 0.15,
    descTpl: '城墙最大耐久 +{valuePct}%，并回复等量耐久',
  },
  {
    id: 'arcane_study',
    name: '奥术精研',
    icon: 'star',
    value: 0.08,
    descTpl: '全部技能伤害 +{valuePct}%（可无限叠加）',
  },
];

export function getFallbackTalent(id: FallbackCardId): FallbackTalentDef | undefined {
  for (let i = 0; i < FALLBACK_TALENTS.length; i++) {
    if (FALLBACK_TALENTS[i]!.id === id) return FALLBACK_TALENTS[i];
  }
  return undefined;
}
