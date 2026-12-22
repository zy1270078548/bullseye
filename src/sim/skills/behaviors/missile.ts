import { angle, DEG2RAD } from '../../../core/math';
import { SKILL_RANGES } from '../../../data/skillRanges';
import { getTalentDef } from '../../../data/skills';
import type { SkillInstance } from '../SkillInstance';
import type { Monster, Projectile } from '../../types';
import type { World } from '../../World';
import { findTopThreatTargets } from '../targeting';

export const PFLAG_MISSILE_BLAST = 1 << 0;
export const PFLAG_MISSILE_FIRE = 1 << 1;
export const PFLAG_MISSILE_SPLIT = 1 << 2;
export const PFLAG_MISSILE_SPLIT_BLAST = 1 << 3;
export const PFLAG_MISSILE_EVO_STORM = 1 << 4;
export const PFLAG_MISSILE_IS_BONUS = 1 << 5;
export const PFLAG_FIREBALL_SPARKS = 1 << 6;
export const PFLAG_FIREBALL_PIERCE_EXPLODE = 1 << 7;
export const PFLAG_ICE_IMPACT = 1 << 8;
export const PFLAG_ICE_FROSTBITE = 1 << 9;
export const PFLAG_ICE_SPLIT = 1 << 10;

const MISSILE_TURN_RATE = 13.5; // rad/s (tight enough to track corner wall-biters reliably)
const MISSILE_LAUNCH_SPREAD = 18 * DEG2RAD;
const MISSILE_RADIUS = 7;

export function buildMissileFlags(inst: SkillInstance, isBonus = false): number {
  let flags = 0;
  if (inst.flags.has('missile.blast')) flags |= PFLAG_MISSILE_BLAST;
  if (inst.flags.has('missile.fireMissile')) flags |= PFLAG_MISSILE_FIRE;
  if (inst.flags.has('missile.split')) flags |= PFLAG_MISSILE_SPLIT;
  if (inst.flags.has('missile.splitBlast')) flags |= PFLAG_MISSILE_SPLIT_BLAST;
  if (inst.flags.has('missile.evoStorm')) flags |= PFLAG_MISSILE_EVO_STORM;
  if (isBonus) flags |= PFLAG_MISSILE_IS_BONUS;
  return flags;
}

export function spawnSingleMissile(
  world: World,
  inst: SkillInstance,
  target: Monster | null,
  isBonus = false,
): Projectile {
  const s = inst.stats;
  const p = world.acquireProjectile();
  const ox = world.layout.CAST_ORIGIN_X + world.rng.combat.range(-6, 6);
  const oy = world.layout.CAST_ORIGIN_Y;
  const baseAim = target ? angle(ox, oy, target.x, target.y) : -Math.PI * 0.5;
  const launchAngle =
    baseAim + world.rng.combat.range(-MISSILE_LAUNCH_SPREAD, MISSILE_LAUNCH_SPREAD);

  p.kind = 'missile';
  p.skillId = 'missile';
  p.source = isBonus ? 'missile.bonus' : 'missile';
  p.element = 'arcane';
  p.delivery = 'projectile';
  p.canHitAir = true;
  p.isPrimary = true;
  p.depth = isBonus ? 1 : 0;

  p.x = ox;
  p.y = oy;
  p.prevX = ox;
  p.prevY = oy;
  p.speed = s.speed;
  p.angle = launchAngle;
  p.vx = Math.cos(launchAngle) * s.speed;
  p.vy = Math.sin(launchAngle) * s.speed;
  p.r = MISSILE_RADIUS * s.size;
  p.life = s.duration;
  p.maxLife = s.duration;

  p.coef = s.coef;
  p.skillAmp = inst.skillAmp;
  p.pierceLeft = Math.max(0, Math.round(s.pierce));
  p.targetId = target ? target.id : 0;
  p.turnRate = MISSILE_TURN_RATE;

  p.explodeRadius = s.explodeRadius;
  p.explodeCoef = s.explodeCoef;
  p.explodeElement = inst.flags.has('missile.fireMissile') ? 'fire' : 'arcane';
  p.burnCoef = s.burnCoef;
  p.burnDur = s.burnDur;
  p.splitCount = Math.round(s.splitCount);
  p.splitCoef = s.splitCoef;
  p.flags = buildMissileFlags(inst, isBonus);
  p.evolved = inst.evolved;

  return p;
}

export function castMissile(world: World, inst: SkillInstance): boolean {
  const count = Math.max(1, Math.round(inst.stats.count));
  const targets = findTopThreatTargets(
    world,
    true,
    count,
    world.scratchMonstersB,
    SKILL_RANGES.missile.baseRange,
  );
  if (targets.length === 0) return false;

  for (let i = 0; i < count; i++) {
    const target = targets[i % targets.length]!;
    spawnSingleMissile(world, inst, target, false);
  }
  return true;
}

export function getEvoStormBonusChance(): number {
  return getTalentDef('missile', 'evo_storm')?.params?.bonusChance ?? 0.15;
}

export function getSplitBlastMul(): number {
  return getTalentDef('missile', 'splitBlast')?.params?.splitBlastMul ?? 0.5;
}
