import { angle, DEG2RAD } from '../../../core/math';
import { SKILL_SCHEDULE } from '../../../data/balance';
import { SKILL_RANGES } from '../../../data/skillRanges';
import { getTalentDef } from '../../../data/skills';
import type { SkillInstance } from '../SkillInstance';
import type { World } from '../../World';
import { findThreatTarget } from '../targeting';
import {
  PFLAG_ICE_FROSTBITE,
  PFLAG_ICE_IMPACT,
  PFLAG_ICE_SHATTER,
  PFLAG_ICE_SPLIT,
} from './missile';

const ICE_RADIUS = 8;

function buildIceFlags(inst: SkillInstance): number {
  let flags = 0;
  if (inst.flags.has('ice.impact')) flags |= PFLAG_ICE_IMPACT;
  if (inst.flags.has('ice.frostbite')) flags |= PFLAG_ICE_FROSTBITE;
  if (inst.flags.has('ice.split')) flags |= PFLAG_ICE_SPLIT;
  if (inst.flags.has('ice.evoShatter')) flags |= PFLAG_ICE_SHATTER;
  return flags;
}

function spawnIceShard(
  world: World,
  inst: SkillInstance,
  x: number,
  y: number,
  dir: number,
  flags: number,
  coefMul = 1,
): void {
  const s = inst.stats;
  const p = world.acquireProjectile();
  p.kind = 'ice';
  p.skillId = 'ice';
  p.source = 'ice';
  p.element = 'ice';
  p.delivery = 'projectile';
  p.canHitAir = true;
  p.isPrimary = true;
  p.depth = 0;

  p.x = x;
  p.y = y;
  p.prevX = x;
  p.prevY = y;
  p.speed = s.speed;
  p.angle = dir;
  p.vx = Math.cos(dir) * s.speed;
  p.vy = Math.sin(dir) * s.speed;
  p.r = ICE_RADIUS * s.size;
  p.life = s.duration;
  p.maxLife = s.duration;

  p.coef = s.coef * coefMul;
  p.skillAmp = inst.skillAmp;
  p.pierceLeft = Math.max(0, Math.round(s.pierce));
  p.knockback = s.knockback;
  p.slowPct = s.slowPct;
  p.slowDur = s.slowDur;
  p.freezeDur = s.freeze;
  p.splitCount = Math.round(s.splitCount);
  p.splitCoef = s.splitCoef;
  p.flags = flags;
  p.evolved = inst.evolved;
}

export function castIce(world: World, inst: SkillInstance): boolean {
  const target = findThreatTarget(world, true, SKILL_RANGES.ice.baseRange);
  if (!target) return false;

  const s = inst.stats;
  const ox = world.layout.CAST_ORIGIN_X;
  const oy = world.layout.CAST_ORIGIN_Y;
  const baseAngle = angle(ox, oy, target.x, target.y);

  const count = Math.max(1, Math.round(s.count));
  const totalSpreadDeg = Math.min(
    SKILL_SCHEDULE.volleyMaxSpreadDeg,
    SKILL_SCHEDULE.volleyAngleStepDeg * (count - 1),
  );
  const startAngle = baseAngle - (totalSpreadDeg * 0.5) * DEG2RAD;
  const stepAngle = count > 1 ? (totalSpreadDeg / (count - 1)) * DEG2RAD : 0;

  const flags = buildIceFlags(inst);
  const isEvoTri = inst.flags.has('ice.evoTri');
  const triParams = isEvoTri ? getTalentDef('ice', 'evo_tri')?.params : undefined;
  const parallelCount = isEvoTri ? (triParams?.parallelCount ?? 3) : 1;
  const spacing = triParams?.parallelSpacing ?? 18;
  const parallelCoefMul = isEvoTri ? (triParams?.parallelCoefMul ?? 0.78) : 1;

  for (let i = 0; i < count; i++) {
    const dir = startAngle + stepAngle * i;
    if (parallelCount <= 1) {
      spawnIceShard(world, inst, ox, oy, dir, flags, 1);
    } else {
      const perpX = -Math.sin(dir);
      const perpY = Math.cos(dir);
      const half = (parallelCount - 1) * 0.5;
      for (let k = 0; k < parallelCount; k++) {
        const off = (k - half) * spacing;
        spawnIceShard(world, inst, ox + perpX * off, oy + perpY * off, dir, flags, parallelCoefMul);
      }
    }
  }
  return true;
}

export function getIceImpactParams(): { radius: number; coef: number } {
  const params = getTalentDef('ice', 'impact')?.params;
  return {
    radius: params?.iceBurstRadius ?? 40,
    coef: params?.iceBurstCoef ?? 0.5,
  };
}

export function getIceFrostbiteMul(): number {
  return getTalentDef('ice', 'frostbite')?.params?.frostbiteMul ?? 1.5;
}
