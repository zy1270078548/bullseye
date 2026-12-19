import type { EliteAffixId } from '../sim/types';

export interface EliteAffixDef {
  id: EliteAffixId;
  name: string;
  desc: string;
}

export const ELITE_AFFIXES: Readonly<Record<EliteAffixId, EliteAffixDef>> = {
  tough: { id: 'tough', name: '坚韧', desc: '额外获得 30% 最大生命护盾' },
  swift: { id: 'swift', name: '迅捷', desc: '移速 +40%' },
  regen: { id: 'regen', name: '再生', desc: '每秒回复 2% 最大生命' },
  unyielding: { id: 'unyielding', name: '不屈', desc: '免疫冻结、麻痹与眩晕' },
  split: { id: 'split', name: '分裂', desc: '死亡时分裂出 3 只普通模板怪' },
  frenzy: { id: 'frenzy', name: '狂怒', desc: '血量低于 50% 后城墙伤害 ×2、移速 +30%' },
  absorb: { id: 'absorb', name: '吸收', desc: '弹道伤害减免 50%' },
};

export const ELITE_AFFIX_POOL: readonly EliteAffixId[] = [
  'tough',
  'swift',
  'regen',
  'unyielding',
  'split',
  'frenzy',
  'absorb',
];
