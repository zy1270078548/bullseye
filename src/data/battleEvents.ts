import { CRATE_CONSTANTS } from './crates';
import type { Offer, WorldReadonlyView } from '../sim/types';

type EventCard = Extract<Offer, { kind: 'event' }>;

export const EVENT_EFFECTS = {
  wallPct: 0.2,
  speedSeconds: 20,
  damagePct: 0.08,
  rerolls: 2,
} as const;
const { wallPct, speedSeconds, damagePct, rerolls } = EVENT_EFFECTS;
const speed = Math.round((CRATE_CONSTANTS.overdriveCdSpeedMul - 1) * 100);

export function wallBenefit(wall: WorldReadonlyView['wall'], id: 'ward' | 'repair') {
  const total = Math.round(wall.max * wallPct);
  const hp = id === 'repair' ? Math.min(total, wall.max - wall.hp) : 0;
  const shield = Math.min(total - hp, Math.max(0, wall.max - wall.shield));
  return { hp, shield };
}

export const BATTLE_EVENTS: readonly EventCard[][] = [
  [
    {
      kind: 'event',
      eventId: 'ward',
      icon: 'fortify',
      ribbon: '遗迹补给',
      tag: '防守',
      title: '守护铭文',
      desc: `立即获得相当于城墙最大耐久 ${wallPct * 100}% 的护盾。`,
      isEvolution: false,
    },
    {
      kind: 'event',
      eventId: 'overload',
      icon: 'thunder',
      ribbon: '遗迹补给',
      tag: '爆发',
      title: '法力潮汐',
      desc: `正在冷却的技能立即就绪，接下来 ${speedSeconds} 秒冷却速度提高 ${speed}%。`,
      isEvolution: false,
    },
  ],
  [
    {
      kind: 'event',
      eventId: 'study',
      icon: 'star',
      ribbon: '星火祭坛',
      tag: '进攻',
      title: '汲取星火',
      desc: `本局所有技能伤害加成提高 ${damagePct * 100}%。`,
      isEvolution: false,
    },
    {
      kind: 'event',
      eventId: 'repair',
      icon: 'repair',
      ribbon: '星火祭坛',
      tag: '续航',
      title: '重铸城墙',
      desc: `立即修复 ${wallPct * 100}% 最大耐久，溢出的修复量转为护盾。`,
      isEvolution: false,
    },
  ],
  [
    {
      kind: 'event',
      eventId: 'focus',
      icon: 'focus',
      ribbon: '先知来访',
      tag: '定向构筑',
      title: '窥见未来',
      desc: `获得 ${rerolls} 次刷新机会，用来寻找需要的强化。`,
      isEvolution: false,
    },
    {
      kind: 'event',
      eventId: 'insight',
      icon: 'star',
      ribbon: '先知来访',
      tag: '立即成长',
      title: '领悟法术',
      desc: '立即额外进行一次技能三选一。',
      isEvolution: false,
    },
  ],
];
