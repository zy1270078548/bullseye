import type { StageModifierId } from '../sim/types';

export interface StageModifierDef {
  id: StageModifierId;
  name: string;
  badge: string;
  desc: string;
  /** Positive modifiers help the player; negative increase challenge; mixed does both. */
  tone: 'challenge' | 'mixed';
}

/**
 * 10 reusable battlefield environment modifiers giving Stages 5-30 distinct tactical identities (Phase B-1).
 */
export const STAGE_MODIFIERS: Readonly<Record<StageModifierId, StageModifierDef>> = {
  air_raid: {
    id: 'air_raid',
    name: '飞行潮',
    badge: '🦇 飞行×2',
    desc: '飞行怪刷出权重翻倍，请务必携带对空技能',
    tone: 'challenge',
  },
  iron_wall: {
    id: 'iron_wall',
    name: '铁甲推进',
    badge: '🛡 弹道减伤',
    desc: '所有非 Boss 怪物额外获得 15% 弹道减伤',
    tone: 'challenge',
  },
  swift_march: {
    id: 'swift_march',
    name: '疾风行军',
    badge: '💨 移速+18%',
    desc: '全体怪物移动速度 +18%',
    tone: 'challenge',
  },
  twin_elites: {
    id: 'twin_elites',
    name: '双倍精英',
    badge: '👑 双精英',
    desc: '第 5/10/15 波额外增派 1 只精英怪（也掉落更多补给箱）',
    tone: 'mixed',
  },
  shielded_horde: {
    id: 'shielded_horde',
    name: '符文护甲',
    badge: '🔷 入场护盾',
    desc: '全体怪物入场自带 15% 最大生命值护盾',
    tone: 'challenge',
  },
  regen_mist: {
    id: 'regen_mist',
    name: '再生迷雾',
    badge: '🌿 持续回血',
    desc: '所有非 Boss 怪物每秒回复 0.8% 最大生命值',
    tone: 'challenge',
  },
  glass_cannon: {
    id: 'glass_cannon',
    name: '破釜沉舟',
    badge: '⚔ 伤+25% 墙-25%',
    desc: '城墙耐久上限 -25%，但玩家全局伤害 +25%',
    tone: 'mixed',
  },
  arcane_surge: {
    id: 'arcane_surge',
    name: '奥术潮汐',
    badge: '⚡ 冷却-15% 怪血+15%',
    desc: '全技能冷却 -15%，但怪物生命 +15%',
    tone: 'mixed',
  },
  vanguard_rush: {
    id: 'vanguard_rush',
    name: '先锋突袭',
    badge: '⏱ 快节奏',
    desc: '波次强制推进间隔缩短至 24 秒，节奏更紧凑',
    tone: 'challenge',
  },
  boss_frenzy: {
    id: 'boss_frenzy',
    name: '狂怒首领',
    badge: '🔥 Boss提前狂暴',
    desc: 'Boss 在 65% 生命值时即提前进入二阶段狂暴',
    tone: 'challenge',
  },
};

export function getStageModifierDef(id: StageModifierId): StageModifierDef {
  return STAGE_MODIFIERS[id];
}
