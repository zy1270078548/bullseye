import { SIM_LIMITS } from '../../../config/quality';
import { clamp, dist2 } from '../../../core/math';
import { WAVE_BALANCE } from '../../../data/balance';
import { SKILL_RANGES } from '../../../data/skillRanges';
import { METEOR_EVO_CRATER } from '../../../data/skills/meteor';
import { getTalentDef } from '../../../data/skills';
import type { SkillInstance } from '../SkillInstance';
import type { Area, Monster } from '../../types';
import type { World } from '../../World';
import { applyDamage } from '../../systems/damageSystem';
import { handleClusterMeteorOnImpact } from '../../systems/fusionSystem';
import { applyBurn, applyHardCC, applyKnockback, isHardCCed } from '../../systems/statusSystem';
import { findDensestPoint, isTargetable } from '../targeting';

export const AFLAG_METEOR_PRECISE = 1 << 21;
export const AFLAG_METEOR_BURNING = 1 << 22;
export const AFLAG_METEOR_IS_MINI = 1 << 23;

function spawnMeteorAt(
  world: World,
  inst: SkillInstance,
  x: number,
  y: number,
  isMini: boolean,
  delayExtra = 0,
): void {
  if (world.areas.length >= SIM_LIMITS.maxAreas) return;
  const s = inst.stats;
  const isBurning = inst.flags.has('meteor.burning');
  const miniParams = isMini ? getTalentDef('meteor', 'evo_rain')?.params : undefined;

  const a = world.acquireArea();
  a.kind = 'meteor_fall';
  a.skillId = 'meteor';
  a.element = isBurning ? 'fire' : 'physical';
  a.x = clamp(x, world.layout.FIELD_LEFT + 20, world.layout.FIELD_RIGHT - 20);
  a.y = clamp(y, world.layout.SPAWN_Y + 30, world.layout.WALL_Y - 16);
  a.r = isMini ? (miniParams?.miniRadius ?? 40) : s.radius;
  a.duration = Math.max(0.15, (s.duration || 0.7) + delayExtra);
  a.coef = isMini ? (miniParams?.miniCoef ?? 1.0) : s.coef;
  if (inst.flags.has('meteor.evoCrater')) {
    a.coef *= 1 + (s.count - 1) * METEOR_EVO_CRATER.bonus;
    a.explodeRadius = a.r * 1.55;
    a.explodeCoef = METEOR_EVO_CRATER.shock;
    a.knockback = 110;
  }
  a.skillAmp = inst.skillAmp;
  a.stunDur = isMini ? 0 : s.stun;
  a.canHitAir = false;
  a.evolved = inst.evolved;

  let flags = 0;
  if (!isMini && inst.flags.has('meteor.precise')) flags |= AFLAG_METEOR_PRECISE;
  if (!isMini && isBurning) flags |= AFLAG_METEOR_BURNING;
  if (isMini) flags |= AFLAG_METEOR_IS_MINI;
  a.flags = flags;
}

export function castMeteor(world: World, inst: SkillInstance): boolean {
  const range = SKILL_RANGES.meteor.baseRange;
  const firstDest = findDensestPoint(world, false, range, inst.stats.radius);
  if (!firstDest) return false;

  const fallDur = Math.max(0.15, inst.stats.duration || 0.7);
  const anchor = firstDest.anchor;
  let impactY = firstDest.y;
  if (!anchor.atWall && anchor.baseSpeed > 0 && !isHardCCed(anchor)) {
    const moveSpeed = anchor.baseSpeed * Math.max(0.1, 1 - anchor.slowPct) * anchor.speedAuraMul;
    const stopY =
      anchor.range > 0
        ? world.layout.WALL_Y - anchor.range
        : world.layout.WALL_Y - anchor.r * WAVE_BALANCE.wallStopRadiusFactor;
    impactY = Math.min(stopY, firstDest.y + moveSpeed * fallDur * 0.65);
  }

  const count = Math.max(1, Math.round(inst.stats.count));
  spawnMeteorAt(world, inst, firstDest.x, impactY, false, 0);

  if (inst.flags.has('meteor.evoCrater')) return true;

  // Additional meteors from Meteor Rain target other ground enemies within range away from firstDest
  for (let i = 1; i < count; i++) {
    let best: Monster | null = null;
    let bestScore = -1;
    for (let k = 0; k < world.monsters.length; k++) {
      const m = world.monsters[k]!;
      if (!isTargetable(world, m, false, range)) continue;
      const d = Math.hypot(m.x - firstDest.x, m.y - firstDest.y);
      const score = (d > 80 ? 10 : 1) + (m.rank === 'boss' ? 5 : m.rank === 'elite' ? 3 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = m;
      }
    }
    const tx = best ? best.x : clamp(firstDest.x + 110, 60, world.layout.W - 60);
    const ty = best ? best.y : firstDest.y;
    spawnMeteorAt(world, inst, tx, ty, false, i * 0.12);
  }

  // Evo Rain (流星火雨): drop 6 small meteors at random battlefield positions (r=40, coef=1.0, no stun)
  if (inst.flags.has('meteor.evoRain')) {
    const params = getTalentDef('meteor', 'evo_rain')?.params;
    const miniCount = params?.miniCount ?? 6;
    for (let i = 0; i < miniCount; i++) {
      const rx = world.rng.combat.range(world.layout.FIELD_LEFT + 30, world.layout.FIELD_RIGHT - 30);
      const ry = world.rng.combat.range(
        Math.max(world.layout.SPAWN_Y + 60, world.layout.WALL_Y - 560),
        world.layout.WALL_Y - 30,
      );
      spawnMeteorAt(world, inst, rx, ry, true, 0.08 * i);
    }
  }

  return true;
}

export function resolveMeteorImpact(world: World, a: Area): void {
  const isMini = (a.flags & AFLAG_METEOR_IS_MINI) !== 0;
  const hasPrecise = (a.flags & AFLAG_METEOR_PRECISE) !== 0;
  const hasBurning = (a.flags & AFLAG_METEOR_BURNING) !== 0;

  world.events.emit('explosion', {
    x: a.x,
    y: a.y,
    r: a.r,
    element: a.element,
    skillId: 'meteor',
  });
  if (!isMini) {
    world.events.emit('shake', { amount: 6 });
  }

  const pParams = hasPrecise ? getTalentDef('meteor', 'precise')?.params : undefined;
  const centerR = a.r * (pParams?.centerRatio ?? 0.3);
  const centerR2 = centerR * centerR;
  const centerMul = pParams?.centerMul ?? 2.5;

  const hits = world.monsterGrid.queryCircle(a.x, a.y, a.r, world.scratchMonstersB, true);
  const snap: Monster[] = [];
  for (let i = 0; i < hits.length; i++) {
    const m = hits[i]!;
    if (m.alive && !m.flying) snap.push(m);
  }

  for (let i = 0; i < snap.length; i++) {
    const m = snap[i]!;
    if (!m.alive) continue;
    const inCenter = hasPrecise && dist2(a.x, a.y, m.x, m.y) <= centerR2;
    const condMul = inCenter ? centerMul : 1;

    const res = applyDamage(world, m, {
      skillId: 'meteor',
      source: isMini ? 'meteor.mini' : 'meteor',
      element: a.element,
      delivery: 'instant',
      canHitAir: false,
      isDot: false,
      isPrimary: !isMini,
      coef: a.coef,
      skillAmp: a.skillAmp,
      condMul,
      depth: a.depth,
    });
    if (res.hit && m.alive && a.stunDur > 0) {
      applyHardCC(world, m, 'stun', a.stunDur);
    }
  }

  if (a.explodeRadius > 0) {
    world.events.emit('explosion', {
      x: a.x,
      y: a.y,
      r: a.explodeRadius,
      element: a.element,
      skillId: 'meteor',
    });
    for (const m of world.monsterGrid.queryCircle(a.x, a.y, a.explodeRadius)) {
      if (!m.alive || m.flying) continue;
      const result = applyDamage(world, m, {
        skillId: 'meteor',
        source: 'meteor.shock',
        element: a.element,
        delivery: 'instant',
        canHitAir: false,
        isDot: false,
        isPrimary: false,
        coef: a.explodeCoef,
        skillAmp: a.skillAmp,
        depth: a.depth + 1,
      });
      if (result.hit) applyKnockback(world, m, a.knockback);
    }
  }

  // Cluster Meteor fusion (meteor + grenade): scatter 4 cluster blasts on primary meteor landing
  if (!isMini) {
    handleClusterMeteorOnImpact(world, a);
  }

  // Burning Meteor: leave 4s fire_zone (r * 0.8, every 0.5s 0.3 coef fire + ignite)
  if (hasBurning && world.areas.length < SIM_LIMITS.maxAreas) {
    const bParams = getTalentDef('meteor', 'burning')?.params;
    const z = world.acquireArea();
    z.kind = 'fire_zone';
    z.skillId = 'meteor';
    z.element = 'fire';
    z.x = a.x;
    z.y = a.y;
    z.r = a.r * (bParams?.zoneRadMul ?? 0.8);
    z.duration = bParams?.zoneDur ?? 4;
    z.tickInterval = bParams?.zoneTick ?? 0.5;
    z.coef = bParams?.zoneCoef ?? 0.3;
    z.burnCoef = bParams?.burnCoef ?? 0.25;
    z.burnDur = bParams?.burnDur ?? 4;
    z.skillAmp = a.skillAmp;
    z.canHitAir = false;
    z.depth = a.depth + 1;
  }
}

export function tickFireZone(world: World, a: Area): void {
  const hits = world.monsterGrid.queryCircle(a.x, a.y, a.r, world.scratchMonstersB, true);
  const snap: Monster[] = [];
  for (let i = 0; i < hits.length; i++) {
    const m = hits[i]!;
    if (m.alive && !m.flying) snap.push(m);
  }
  for (let i = 0; i < snap.length; i++) {
    const m = snap[i]!;
    if (!m.alive) continue;
    const res = applyDamage(world, m, {
      skillId: a.skillId,
      source: a.skillId + '.fireZone',
      element: 'fire',
      delivery: 'instant',
      canHitAir: false,
      isDot: false,
      isPrimary: false,
      coef: a.coef,
      skillAmp: a.skillAmp,
      depth: a.depth,
    });
    if (res.hit && m.alive && a.burnCoef > 0 && a.burnDur > 0) {
      applyBurn(world, m, a.burnCoef, a.burnDur, a.skillId, a.skillAmp, 'fire');
    }
  }
}
