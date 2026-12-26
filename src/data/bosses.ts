import type { BossDef, MonsterId } from '../sim/types';

/**
 * Data-driven Boss definitions and skill timelines (04 §4).
 */
export const BOSSES: Readonly<Partial<Record<MonsterId, BossDef>>> = {
  slime_king: {
    id: 'slime_king',
    name: '史莱姆王',
    tip: '蓄力后向前跳跃，狂暴时加速。用范围法术清小怪，击败分裂出的两位王子。',
    hp: 80000,
    speed: 14,
    radius: 64,
    wallDmg: 125,
    atkInterval: 1.3,
    range: 0,
    p2SpeedMul: 1.5,
    splitPrinceCount: 2,
    splitPrinceHpPct: 0.1,
    timeline: [
      { every: 8, firstAt: 6, phase: 1, action: 'summon', monsterId: 'slime', count: 4 },
      { every: 4.8, firstAt: 2.5, phase: 2, action: 'summon', monsterId: 'slime', count: 4 },
      { every: 12, firstAt: 9, action: 'leap', chargeSec: 1.0, distance: 80 },
    ],
  },

  demon_slime: {
    id: 'demon_slime',
    name: '恶魔史莱姆',
    tip: '弹道减伤 40%。无盾时每受击 22 次就开盾 3 秒，狂暴后只需 16 次。用雷击或榴弹打高单次伤害。',
    hp: 110000,
    speed: 13,
    radius: 62,
    wallDmg: 150,
    atkInterval: 1.3,
    range: 0,
    projectileReduction: 0.4,
    hitShieldThreshold: [22, 16],
    hitShieldPct: 0.035,
    hitShieldDur: 3.0,
    timeline: [
      { every: 10, firstAt: 6, action: 'spit_acid', damage: 100, distance: 180 },
    ],
  },

  storm_lord: {
    id: 'storm_lord',
    name: '风暴领主',
    tip: '免疫硬控和燃烧，仍能减速。风盾持续 3 秒，弹道伤害降低 80%。用闪电链或雷击清蝙蝠。',
    hp: 140000,
    speed: 15,
    radius: 60,
    wallDmg: 165,
    atkInterval: 1.3,
    range: 0,
    immune: ['burn', 'paralyze', 'stun', 'freeze', 'knockback', 'pull'],
    timeline: [
      { every: 10, firstAt: 6, phase: 1, action: 'summon', monsterId: 'bat', count: 6 },
      { every: 10, firstAt: 3, phase: 2, action: 'summon', monsterId: 'bat', count: 9 },
      { every: 15, firstAt: 10, action: 'wind_shield', duration: 3.0 },
    ],
  },

  water_lord: {
    id: 'water_lord',
    name: '水元素领主',
    tip: '免疫火伤，冰伤会为其回血。雷伤提高 50% 并向周围溅射。推荐雷击、闪电链或榴弹。',
    hp: 150000,
    speed: 14,
    radius: 60,
    wallDmg: 100,
    atkInterval: 2.0,
    range: 200,
    resist: { fire: 0, ice: -0.5, lightning: 1.5 },
    lightningSplashRange: 120,
    lightningSplashPct: 0.3,
    timeline: [
      { every: 12, firstAt: 7, phase: 1, action: 'summon', monsterId: 'waterdrop', count: 2 },
      { every: 6, firstAt: 3, phase: 2, action: 'summon', monsterId: 'waterdrop', count: 2 },
    ],
  },

  ice_knight: {
    id: 'ice_knight',
    name: '冰晶骑士',
    tip: '飞行时地面法术打不到它。免疫冰伤和燃烧，火伤提高 50%。可选火焰飞弹、雷击或激光。',
    hp: 180000,
    speed: 16,
    radius: 58,
    wallDmg: 130,
    atkInterval: 2.0,
    range: 260,
    flying: true,
    resist: { ice: 0, fire: 1.5 },
    immune: ['burn', 'paralyze', 'stun', 'pull'],
    timeline: [
      { every: 15, firstAt: 8, phase: 1, action: 'ice_armor', shieldPct: 0.08 },
      { every: 10, firstAt: 4, phase: 2, action: 'ice_armor', shieldPct: 0.08 },
      { every: 20, firstAt: 12, action: 'summon', monsterId: 'drake', count: 2 },
    ],
  },

  earth_lord: {
    id: 'earth_lord',
    name: '大地领主',
    tip: '岩甲拦截弹道并免疫雷伤。风、光伤害提高 30%。可选飓风、龙卷风、激光或陨石。',
    hp: 145000,
    speed: 10.5,
    radius: 66,
    wallDmg: 165,
    atkInterval: 1.8,
    range: 0,
    interceptProjectile: true,
    resist: { lightning: 0, wind: 1.3, light: 1.3 },
    immune: ['slow', 'freeze', 'paralyze', 'stun', 'burn', 'knockback', 'pull'],
    timeline: [
      { every: 10, firstAt: 6, phase: 1, action: 'summon', monsterId: 'pebble', count: 2 },
      { every: 10, firstAt: 3, phase: 2, action: 'summon', monsterId: 'pebble', count: 2 },
      { every: 20, firstAt: 12, action: 'earthquake', duration: 3.0, speedBonus: 0.3 },
    ],
  },
};

export function getBossDef(id: MonsterId): BossDef | undefined {
  return BOSSES[id];
}
