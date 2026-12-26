import { clamp } from '../../../core/math';
import { SKILL_RANGES } from '../../../data/skillRanges';
import { getTalentDef } from '../../../data/skills';
import type { SkillInstance } from '../SkillInstance';
import type { World } from '../../World';
import { findDensestColumnX, isTargetable, threatWeight } from '../targeting';

export const PFLAG_LOG_SHATTER = 1 << 11;
export const PFLAG_LOG_IGNITE = 1 << 12;
export const PFLAG_LOG_MAIM = 1 << 13;
export const PFLAG_LOG_EVO_CHAIN = 1 << 14;
export const PFLAG_LOG_GIANT = 1 << 15;

export function spawnLogAtX(world: World, inst: SkillInstance, colX: number): void {
  const s = inst.stats;
  const halfLen = s.length * 0.5;
  const x = clamp(colX, world.layout.FIELD_LEFT + halfLen * 0.4, world.layout.FIELD_RIGHT - halfLen * 0.4);
  const startY = world.layout.WALL_Y + 4;

  const p = world.acquireProjectile();
  p.kind = 'log';
  p.skillId = 'log';
  p.source = 'log';
  p.element = 'physical';
  p.delivery = 'projectile';
  p.canHitAir = false;
  p.isPrimary = true;
  p.depth = 0;

  p.x = x;
  p.y = startY;
  p.prevX = x;
  p.prevY = startY;
  p.speed = s.speed;
  p.vx = 0;
  p.vy = -s.speed;
  p.angle = -Math.PI * 0.5;
  p.width = s.length;
  p.thickness = Math.max(14, s.width);
  p.r = Math.max(p.width, p.thickness) * 0.5;
  p.life = 10;
  p.maxLife = 10;

  p.coef = s.coef;
  p.skillAmp = inst.skillAmp;
  p.knockback = s.knockback;
  p.slowPct = s.slowPct;
  p.slowDur = s.slowDur;
  p.burnCoef = s.burnCoef;
  p.burnDur = s.burnDur;
  p.evolved = inst.evolved;
  p.returnLeg = false;

  let flags = 0;
  if (inst.flags.has('log.shatter')) flags |= PFLAG_LOG_SHATTER;
  if (inst.flags.has('log.ignite')) flags |= PFLAG_LOG_IGNITE;
  if (inst.flags.has('log.maim')) flags |= PFLAG_LOG_MAIM;
  if (inst.flags.has('log.evoChain')) flags |= PFLAG_LOG_EVO_CHAIN;
  if (inst.flags.has('log.giant')) flags |= PFLAG_LOG_GIANT;
  if (inst.flags.has('log.evoBarrier')) {
    // Roll across the foremost occupied lane. The long side is perpendicular to travel.
    let front = world.layout.WALL_Y - SKILL_RANGES.log.baseRange;
    for (const m of world.monsters) {
      if (m.alive && !m.flying && m.y > front) front = m.y;
    }
    const fromLeft = colX < world.layout.W / 2;
    p.x = p.prevX = fromLeft ? world.layout.FIELD_LEFT : world.layout.FIELD_RIGHT;
    p.y = p.prevY = Math.min(world.layout.WALL_Y - halfLen * 0.45, front + 18);
    p.vx = (fromLeft ? 1 : -1) * s.speed * 1.6;
    p.vy = 0;
    p.angle = fromLeft ? 0 : Math.PI;
  }
  p.flags = flags;
}

function pickNonOverlappingColumn(
  world: World,
  logWidth: number,
  avoidX: number,
): number | null {
  const range = SKILL_RANGES.log.baseRange;
  if (avoidX < 0) {
    return findDensestColumnX(world, false, logWidth, range);
  }

  // Pick densest column that does not overlap the previous log's footprint
  let bestX = -1;
  let bestWeight = -1;
  const minSep = Math.max(80, logWidth * 0.95);
  const left = world.layout.FIELD_LEFT;
  const right = world.layout.FIELD_RIGHT;
  const fieldW = right - left;
  const bins = Math.max(3, Math.ceil(fieldW / Math.max(40, logWidth * 0.6)));
  for (let b = 0; b < bins; b++) {
    const cx = left + ((b + 0.5) / bins) * fieldW;
    if (Math.abs(cx - avoidX) < minSep) continue;
    let w = 0;
    for (let i = 0; i < world.monsters.length; i++) {
      const m = world.monsters[i]!;
      if (!isTargetable(world, m, false, range)) continue;
      if (Math.abs(m.x - cx) <= logWidth * 0.5) {
        w += threatWeight(world, m);
      }
    }
    if (w > bestWeight) {
      bestWeight = w;
      bestX = cx;
    }
  }
  if (bestWeight > 0 && bestX >= 0) return bestX;
  return findDensestColumnX(world, false, logWidth, range);
}

export function castLog(world: World, inst: SkillInstance, isExtraCast = false): boolean {
  const count = Math.max(1, Math.round(inst.stats.count));
  const firstAvoid = isExtraCast ? inst.lastColumnX : -1;
  const firstX = pickNonOverlappingColumn(world, inst.stats.length, firstAvoid);
  if (firstX === null) return false;

  spawnLogAtX(world, inst, firstX);
  inst.lastColumnX = firstX;

  let prevX = firstX;
  for (let i = 1; i < count; i++) {
    const nextX = pickNonOverlappingColumn(world, inst.stats.length, prevX) ?? firstX;
    spawnLogAtX(world, inst, nextX);
    prevX = nextX;
    inst.lastColumnX = nextX;
  }
  return true;
}

/**
 * Reserve Log (备用滚木): auto-rolls 1 log when any ground enemy enters within 200px of WALL_Y
 * (independent 3s CD, max 3 uses per wave).
 */
export function updateLogReserve(world: World, inst: SkillInstance, dt: number): void {
  if (!inst.flags.has('log.reserve')) return;
  if (inst.reserveCdLeft > 0) {
    inst.reserveCdLeft = Math.max(0, inst.reserveCdLeft - dt);
  }
  if (inst.reserveCdLeft > 0) return;

  const params = getTalentDef('log', 'reserve')?.params;
  const maxPerWave = params?.maxPerWave ?? 3;
  if (inst.reserveUsedThisWave >= maxPerWave) return;

  const triggerDist = params?.triggerDist ?? 200;
  const thresholdY = world.layout.WALL_Y - triggerDist;
  let nearestX = -1;
  let maxY = -Infinity;

  for (let i = 0; i < world.monsters.length; i++) {
    const m = world.monsters[i]!;
    if (!m.alive || m.flying) continue;
    if (m.y >= thresholdY && m.y > maxY) {
      maxY = m.y;
      nearestX = m.x;
    }
  }

  if (nearestX >= 0) {
    inst.reserveUsedThisWave++;
    inst.reserveCdLeft = params?.reserveCd ?? 3;
    spawnLogAtX(world, inst, nearestX);
    world.castAnimT = 0.2;
    world.events.emit('cast', {
      skillId: 'log',
      x: world.layout.CAST_ORIGIN_X,
      y: world.layout.CAST_ORIGIN_Y,
    });
  }
}

export function getLogShatterMul(): number {
  return getTalentDef('log', 'shatter')?.params?.shatterMul ?? 5;
}

export function getLogMaimMul(): number {
  return getTalentDef('log', 'maim')?.params?.eliteMul ?? 2;
}

export function getLogReturnDmgMul(): number {
  return getTalentDef('log', 'evo_chain')?.params?.returnDmgMul ?? 0.7;
}
