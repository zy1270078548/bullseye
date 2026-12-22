import type { SkillId, SkillInstanceView } from '../sim/types';

export type SkillRangeShape = 'arc' | 'band' | 'ellipse';

export interface SkillRangeDef {
  /** Base targeting distance measured upward from WALL_Y (px, battlefield depth = 780). */
  baseRange: number;
  /** Minimum guaranteed floor for range display & balance. */
  minRange: number;
  /** Visual preview geometry on the battlefield. */
  shape: SkillRangeShape;
  /** Defense tier label shown in HUD range preview & BuildPanel. */
  tierLabel: string;
  /** Accent stroke/tint color for the range overlay. */
  color: string;
}

/**
 * Attack range table for all 14 skills (battlefield depth = 780px).
 * Higher burst/control skills engage closer to the wall while keeping a minimum floor >= 200px:
 * - Long range (660-740): missile, ice, focus
 * - Mid-long range (540-600): thunder, chain, fireball, pulse, hurricane, ball
 * - Mid-short heavy burst/CC (400-480): meteor, grenade, tornado
 * - Near-wall defense (200-360): log, nova (scales dynamically with radius talents)
 */
export const SKILL_RANGES: Readonly<Record<SkillId, SkillRangeDef>> = {
  missile: {
    baseRange: 740,
    minRange: 300,
    shape: 'arc',
    tierLabel: '超远防线',
    color: '#d946ef',
  },
  ice: {
    baseRange: 680,
    minRange: 280,
    shape: 'arc',
    tierLabel: '超远防线',
    color: '#38bdf8',
  },
  focus: {
    baseRange: 660,
    minRange: 280,
    shape: 'arc',
    tierLabel: '超远防线',
    color: '#c98a00',
  },
  thunder: {
    baseRange: 600,
    minRange: 260,
    shape: 'arc',
    tierLabel: '中远防线',
    color: '#7c3aed',
  },
  chain: {
    baseRange: 580,
    minRange: 260,
    shape: 'arc',
    tierLabel: '中远防线',
    color: '#6d28d9',
  },
  fireball: {
    baseRange: 560,
    minRange: 260,
    shape: 'arc',
    tierLabel: '中远防线',
    color: '#d9480f',
  },
  pulse: {
    baseRange: 560,
    minRange: 260,
    shape: 'band',
    tierLabel: '中远防线',
    color: '#d97706',
  },
  hurricane: {
    baseRange: 540,
    minRange: 260,
    shape: 'band',
    tierLabel: '中远防线',
    color: '#0f766e',
  },
  meteor: {
    baseRange: 480,
    minRange: 260,
    shape: 'arc',
    tierLabel: '中近重炮',
    color: '#b91c1c',
  },
  grenade: {
    baseRange: 450,
    minRange: 260,
    shape: 'arc',
    tierLabel: '中近重炮',
    color: '#4d7c0f',
  },
  tornado: {
    baseRange: 320,
    minRange: 240,
    shape: 'arc',
    tierLabel: '中近控场',
    color: '#0e7490',
  },
  log: {
    baseRange: 360,
    minRange: 240,
    shape: 'band',
    tierLabel: '近墙防线',
    color: '#92400e',
  },
  nova: {
    baseRange: 580,
    minRange: 260,
    shape: 'arc',
    tierLabel: '中远防线',
    color: '#38bdf8',
  },
  ball: {
    baseRange: 560,
    minRange: 260,
    shape: 'arc',
    tierLabel: '中远防线',
    color: '#818cf8',
  },
};

export function getSkillRangeDef(id: SkillId): SkillRangeDef {
  return SKILL_RANGES[id];
}

/**
 * Returns the live effective targeting range (px from WALL_Y) for a learned skill instance.
 */
export function getSkillEffectiveRange(skill: SkillInstanceView): number {
  const def = SKILL_RANGES[skill.id];
  return Math.max(def.minRange, def.baseRange);
}
