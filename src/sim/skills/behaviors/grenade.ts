import { SKILL_RANGES } from '../../../data/skillRanges';
import { getTalentDef } from '../../../data/skills';
import type { SkillInstance } from '../SkillInstance';
import type { World } from '../../World';
import { findDensestPoint } from '../targeting';

export const PFLAG_GRENADE_DOOM = 1 << 16;

const GRENADE_ARC_HEIGHT = 120;
const GRENADE_FUSE_DELAY = 0.05;

export function castGrenade(world: World, inst: SkillInstance): boolean {
  const dest = findDensestPoint(world, false, SKILL_RANGES.grenade.baseRange);
  if (!dest) return false;

  const s = inst.stats;
  const ox = world.layout.CAST_ORIGIN_X;
  const oy = world.layout.CAST_ORIGIN_Y;

  const p = world.acquireProjectile();
  p.kind = 'grenade';
  p.skillId = 'grenade';
  p.source = 'grenade';
  p.element = 'physical';
  p.delivery = 'instant'; // Parabolic arc cannot be intercepted (02 §3 / 03 §12)
  p.canHitAir = false;
  p.isPrimary = true;
  p.depth = 0;

  p.x = ox;
  p.y = oy;
  p.prevX = ox;
  p.prevY = oy;
  p.startX = ox;
  p.startY = oy;
  p.destX = dest.x;
  p.destY = dest.y;
  p.hasDest = true;
  p.flightTime = Math.max(0.2, s.duration || 0.55);
  p.elapsed = 0;
  p.arcHeight = GRENADE_ARC_HEIGHT;
  p.life = p.flightTime + GRENADE_FUSE_DELAY;
  p.maxLife = p.life;
  p.r = 10;

  p.coef = s.coef;
  p.skillAmp = inst.skillAmp;
  p.explodeRadius = s.explodeRadius;
  p.explodeCoef = s.coef;
  p.explodeElement = 'physical';
  p.knockback = s.knockback;
  p.stunDur = s.stun;
  p.bounceLeft = Math.max(0, Math.round(s.bounces));
  p.flags = inst.flags.has('grenade.doom') ? PFLAG_GRENADE_DOOM : 0;

  return true;
}

export function getGrenadeBounceParams(): { dist: number; dmgMul: number; radMul: number } {
  const params = getTalentDef('grenade', 'bounce')?.params;
  return {
    dist: params?.bounceDist ?? 80,
    dmgMul: params?.bounceDmgMul ?? 0.6,
    radMul: params?.bounceRadMul ?? 0.8,
  };
}

export function getGrenadeDoomParams(): { count: number; coef: number; range: number } {
  const params = getTalentDef('grenade', 'doom')?.params;
  return {
    count: params?.shrapnelCount ?? 6,
    coef: params?.shrapnelCoef ?? 0.3,
    range: params?.shrapnelRange ?? 100,
  };
}
