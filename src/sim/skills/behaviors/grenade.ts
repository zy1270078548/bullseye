import { WAVE_BALANCE } from '../../../data/balance';
import { SKILL_RANGES } from '../../../data/skillRanges';
import { GRENADE_EVO_FUSE, GRENADE_EVO_MINE } from '../../../data/skills/grenade';
import { getTalentDef } from '../../../data/skills';
import type { SkillInstance } from '../SkillInstance';
import type { World } from '../../World';
import { isHardCCed } from '../../systems/statusSystem';
import { type DensestTargetResult, findDensestPoint, isTargetable } from '../targeting';

export const PFLAG_GRENADE_DOOM = 1 << 16;

const GRENADE_ARC_HEIGHT = 120;
const GRENADE_FUSE_DELAY = 0.05;

export function castGrenade(world: World, inst: SkillInstance): boolean {
  const s = inst.stats;
  const fuse = inst.flags.has('grenade.evoFuse');
  const mine = inst.flags.has('grenade.evoMine');
  const range = SKILL_RANGES.grenade.baseRange;
  let dest: DensestTargetResult | null = null;
  if (fuse) {
    for (const m of world.monsters) {
      if ((!dest || m.y < dest.y) && isTargetable(world, m, false, range)) {
        dest = { x: m.x, y: m.y, anchor: m };
      }
    }
  } else {
    dest = findDensestPoint(world, false, range, s.explodeRadius);
  }
  if (!dest) return false;

  const flightTime = Math.max(0.2, s.duration || 0.55);
  // Account for travel and the delayed blast when leading moving targets.
  const m = dest.anchor;
  let targetY = dest.y;
  if (!m.atWall && m.baseSpeed > 0 && !isHardCCed(m)) {
    const moveSpeed = m.baseSpeed * Math.max(0.1, 1 - m.slowPct) * m.speedAuraMul;
    const stopY =
      m.range > 0
        ? world.layout.WALL_Y - m.range
        : world.layout.WALL_Y - m.r * WAVE_BALANCE.wallStopRadiusFactor;
    const lead = fuse ? flightTime + GRENADE_EVO_FUSE.delay : flightTime;
    targetY = Math.min(stopY, dest.y + moveSpeed * lead * 0.65);
  }

  if (mine) targetY = Math.max(targetY, world.layout.WALL_Y - Math.max(110, m.range));

  const ox = world.layout.CAST_ORIGIN_X;
  const oy = world.layout.CAST_ORIGIN_Y;

  const p = world.acquireProjectile();
  p.kind = 'grenade';
  p.skillId = 'grenade';
  p.source = mine ? 'grenade.mine' : fuse ? 'grenade.fuse' : 'grenade';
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
  p.destY = targetY;
  p.hasDest = true;
  p.flightTime = flightTime;
  p.elapsed = 0;
  p.arcHeight = GRENADE_ARC_HEIGHT;
  p.life =
    p.flightTime +
    (mine ? GRENADE_EVO_MINE.mineDur : fuse ? GRENADE_EVO_FUSE.delay : GRENADE_FUSE_DELAY);
  p.evolved = inst.evolved;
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
