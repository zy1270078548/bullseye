import type { FusionId, SkillId } from '../sim/types';

export interface FusionDef {
  id: FusionId;
  name: string;
  skills: readonly [SkillId, SkillId];
  minTalentsEach: number;
  desc: string;
}

/**
 * 6 Dual-Skill Element Fusion Ultimates (Phase A-2).
 * Unlocked during a run once the player owns both skills (with >= minTalentsEach talents each).
 */
export const FUSIONS: readonly FusionDef[] = [
  {
    id: 'flame_tornado',
    name: '烈焰风暴',
    skills: ['tornado', 'fireball'],
    minTalentsEach: 1,
    desc: '龙卷风变为烈焰风暴：每跳点燃敌人（55% 火伤/秒），每 1 秒引爆 95 范围 140% 火伤',
  },
  {
    id: 'superconduct',
    name: '超导碎冰',
    skills: ['thunder', 'ice'],
    minTalentsEach: 1,
    desc: '雷击命中冻结/减速目标伤害 +80%，并触发 110 范围 150% 超导雷爆（可对空）',
  },
  {
    id: 'blazing_log',
    name: '烈焰战车',
    skills: ['log', 'fireball'],
    minTalentsEach: 1,
    desc: '滚木附带烈焰：命中点燃目标（60% 火伤/秒）并触发 75 范围 120% 火焰溅射与灼烧地带',
  },
  {
    id: 'prism_gale',
    name: '棱镜风刃',
    skills: ['hurricane', 'pulse'],
    minTalentsEach: 1,
    desc: '飓风风刃伤害 +50%，命中时向 160 内最多 2 名敌人折射 80% 光属性激光（可对空）',
  },
  {
    id: 'frost_thunder',
    name: '极寒雷狱',
    skills: ['nova', 'chain'],
    minTalentsEach: 1,
    desc: '冰霜新星每波对至多 3 名命中目标自动触发闪电链；闪电链对冻结/减速目标伤害 +60%',
  },
  {
    id: 'cluster_meteor',
    name: '天降集束',
    skills: ['meteor', 'grenade'],
    minTalentsEach: 1,
    desc: '陨石落地时向四周抛出 4 枚集束爆弹，各造成 65 范围 120% 物理爆炸伤害',
  },
];

export function getFusionDef(id: FusionId): FusionDef | undefined {
  for (let i = 0; i < FUSIONS.length; i++) {
    if (FUSIONS[i]!.id === id) return FUSIONS[i]!;
  }
  return undefined;
}
