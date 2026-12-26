import { SIM_LIMITS } from '../../config/quality';
import { angle, clamp, DEG2RAD, dist2, lerp, normalizeAngle, TAU } from '../../core/math';
import { FIREBALL_EVO_BLAZE } from '../../data/skills/fireball';
import { GRENADE_EVO_MINE } from '../../data/skills/grenade';
import { ICE_EVO_SHATTER } from '../../data/skills/ice';
import { getFireballSparkParams } from '../skills/behaviors/fireball';
import {
  getGrenadeBounceParams,
  getGrenadeDoomParams,
  PFLAG_GRENADE_DOOM,
} from '../skills/behaviors/grenade';
import { updateHurricaneProjectile } from '../skills/behaviors/hurricane';
import { getIceFrostbiteMul, getIceImpactParams } from '../skills/behaviors/ice';
import {
  getLogMaimMul,
  getLogReturnDmgMul,
  getLogShatterMul,
  PFLAG_LOG_EVO_CHAIN,
  PFLAG_LOG_IGNITE,
  PFLAG_LOG_MAIM,
  PFLAG_LOG_SHATTER,
} from '../skills/behaviors/log';
import {
  getEvoStormBonusChance,
  getSplitBlastMul,
  PFLAG_FIREBALL_BLAZE,
  PFLAG_FIREBALL_SPARKS,
  PFLAG_ICE_SHATTER,
  PFLAG_MISSILE_LANCE,
  PFLAG_ICE_FROSTBITE,
  PFLAG_ICE_IMPACT,
  PFLAG_ICE_SPLIT,
  PFLAG_MISSILE_BLAST,
  PFLAG_MISSILE_EVO_STORM,
  PFLAG_MISSILE_FIRE,
  PFLAG_MISSILE_IS_BONUS,
  PFLAG_MISSILE_SPLIT,
  PFLAG_MISSILE_SPLIT_BLAST,
  spawnSingleMissile,
} from '../skills/behaviors/missile';
import { findNearestTarget, isTargetable } from '../skills/targeting';
import type { Element, Monster, Projectile, SkillId } from '../types';
import type { World } from '../World';
import { applyDamage } from './damageSystem';
import {
  applyBurn,
  applyHardCC,
  applyKnockback,
  applySlow,
  isSlowedOrFrozen,
} from './statusSystem';

function triggerInstantExplosion(
  world: World,
  x: number,
  y: number,
  radius: number,
  coef: number,
  skillAmp: number,
  skillId: SkillId,
  source: string,
  element: Element,
  canHitAir: boolean,
  depth: number,
  burnCoef: number,
  burnDur: number,
  stunDur: number,
  visualKind: 'explosion' | 'ice_burst' = 'explosion',
): void {
  if (radius <= 0 || coef <= 0) return;

  world.events.emit('explosion', { x, y, r: radius, element, skillId });

  if (world.areas.length < SIM_LIMITS.maxAreas) {
    const area = world.acquireArea();
    area.kind = visualKind;
    area.skillId = skillId;
    area.element = element;
    area.x = x;
    area.y = y;
    area.r = radius;
    area.duration = 0.28;
    area.canHitAir = canHitAir;
    area.depth = depth;
  }

  // Kill hooks may reuse both scratch lists while the blast is still resolving.
  for (const m of world.monsterGrid.queryCircle(x, y, radius)) {
    if (!m.alive || (m.flying && !canHitAir)) continue;
    const res = applyDamage(world, m, {
      skillId,
      source,
      element,
      delivery: 'instant',
      canHitAir,
      isDot: false,
      isPrimary: false,
      coef,
      skillAmp,
      depth,
    });
    if (res.hit && m.alive) {
      if (burnCoef > 0 && burnDur > 0) {
        applyBurn(world, m, burnCoef, burnDur, skillId, skillAmp, element);
      }
      if (stunDur > 0) {
        applyHardCC(world, m, 'stun', stunDur);
      }
    }
  }
}

function detonateFireball(world: World, p: Projectile, x: number, y: number): void {
  triggerInstantExplosion(
    world,
    x,
    y,
    p.explodeRadius,
    p.explodeCoef,
    p.skillAmp,
    'fireball',
    'fireball.explosion',
    'fire',
    false,
    p.depth,
    p.burnCoef,
    p.burnDur,
    p.stunDur,
  );
  if ((p.flags & PFLAG_FIREBALL_SPARKS) !== 0) spawnFireballSparks(world, p, x, y);
  if ((p.flags & PFLAG_FIREBALL_BLAZE) !== 0 && world.areas.length < SIM_LIMITS.maxAreas) {
    const z = world.acquireArea();
    z.kind = 'fire_zone';
    z.skillId = 'fireball';
    z.element = 'fire';
    z.x = x;
    z.y = y;
    z.r = p.explodeRadius;
    z.duration = FIREBALL_EVO_BLAZE.zoneDur;
    z.tickInterval = 0.5;
    z.coef = p.explodeCoef * FIREBALL_EVO_BLAZE.ratio;
    z.skillAmp = p.skillAmp;
    z.burnCoef = p.burnCoef;
    z.burnDur = p.burnDur;
    z.depth = p.depth + 1;
    z.canHitAir = false;
  }
}

function spawnFireballSparks(world: World, p: Projectile, x: number, y: number): void {
  const cfg = getFireballSparkParams();
  const baseA = world.rng.combat.range(0, TAU);
  for (let i = 0; i < cfg.count; i++) {
    if (world.projectiles.length >= SIM_LIMITS.maxProjectiles) break;
    const dir = baseA + (i / cfg.count) * TAU;
    const sp = world.acquireProjectile();
    sp.kind = 'fireball_spark';
    sp.skillId = 'fireball';
    sp.source = 'fireball.sparks';
    sp.element = 'fire';
    sp.delivery = 'projectile';
    sp.canHitAir = false;
    sp.isPrimary = false;
    sp.depth = p.depth + 1;
    sp.x = x;
    sp.y = y;
    sp.prevX = x;
    sp.prevY = y;
    sp.speed = 480;
    sp.angle = dir;
    sp.vx = Math.cos(dir) * sp.speed;
    sp.vy = Math.sin(dir) * sp.speed;
    sp.r = 5;
    sp.maxRange = cfg.range;
    sp.life = 0.5;
    sp.maxLife = 0.5;
    sp.coef = cfg.coef;
    sp.skillAmp = p.skillAmp;
    sp.pierceLeft = 0;
  }
}

function spawnMissileSplits(world: World, p: Projectile, hitTarget: Monster): void {
  const count = p.splitCount;
  if (count <= 0) return;

  // Pick distinct other enemies to home onto
  let excluded = hitTarget.id;
  for (let i = 0; i < count; i++) {
    if (world.projectiles.length >= SIM_LIMITS.maxProjectiles) break;
    const nextTarget =
      findNearestTarget(world, hitTarget.x, hitTarget.y, true, excluded) ??
      findNearestTarget(world, hitTarget.x, hitTarget.y, true, hitTarget.id);
    if (nextTarget) excluded = nextTarget.id;

    const dir = nextTarget
      ? angle(hitTarget.x, hitTarget.y, nextTarget.x, nextTarget.y) + (i === 0 ? -0.3 : 0.3)
      : p.angle + (i === 0 ? -0.7 : 0.7);

    const sp = world.acquireProjectile();
    sp.kind = 'missile_split';
    sp.skillId = 'missile';
    sp.source = 'missile.split';
    sp.element = 'arcane';
    sp.delivery = 'projectile';
    sp.canHitAir = true;
    sp.isPrimary = false;
    sp.depth = p.depth + 1;

    sp.x = hitTarget.x;
    sp.y = hitTarget.y;
    sp.prevX = hitTarget.x;
    sp.prevY = hitTarget.y;
    sp.speed = p.speed * 0.95;
    sp.angle = dir;
    sp.vx = Math.cos(dir) * sp.speed;
    sp.vy = Math.sin(dir) * sp.speed;
    sp.r = Math.max(4.5, p.r * 0.72);
    sp.life = 1.8;
    sp.maxLife = 1.8;

    sp.coef = p.splitCoef;
    sp.skillAmp = p.skillAmp;
    sp.pierceLeft = 0;
    sp.targetId = nextTarget ? nextTarget.id : 0;
    sp.turnRate = 10;
    sp.explodeRadius = p.explodeRadius;
    sp.explodeCoef = p.explodeCoef;
    sp.explodeElement = p.explodeElement;
    sp.burnCoef = p.burnCoef;
    sp.burnDur = p.burnDur;
    sp.flags = p.flags & (PFLAG_MISSILE_SPLIT_BLAST | PFLAG_MISSILE_FIRE);
    sp.evolved = p.evolved;
    sp.hitIds.add(hitTarget.id);
  }
}

function spawnIceSplits(world: World, p: Projectile, excludeId = 0): void {
  const count = p.splitCount;
  if (count <= 0) return;

  const spreadRad = 60 * DEG2RAD;
  const start = p.angle - spreadRad * 0.5;
  const step = count > 1 ? spreadRad / (count - 1) : 0;

  for (let i = 0; i < count; i++) {
    if (world.projectiles.length >= SIM_LIMITS.maxProjectiles) break;
    const dir = start + step * i;
    const sp = world.acquireProjectile();
    sp.kind = 'ice_split';
    sp.skillId = 'ice';
    sp.source = 'ice.split';
    sp.element = 'ice';
    sp.delivery = 'projectile';
    sp.canHitAir = true;
    sp.isPrimary = false;
    sp.depth = p.depth + 1;

    sp.x = p.x;
    sp.y = p.y;
    sp.prevX = p.x;
    sp.prevY = p.y;
    sp.speed = p.speed * 0.85;
    sp.angle = dir;
    sp.vx = Math.cos(dir) * sp.speed;
    sp.vy = Math.sin(dir) * sp.speed;
    sp.r = Math.max(4.5, p.r * 0.65);
    sp.life = 1.0;
    sp.maxLife = 1.0;

    sp.coef = p.splitCoef;
    sp.skillAmp = p.skillAmp;
    sp.pierceLeft = 0;
    sp.slowPct = p.slowPct;
    sp.slowDur = p.slowDur;
    sp.freezeDur = p.freezeDur;
    sp.flags = p.flags & (PFLAG_ICE_FROSTBITE | PFLAG_ICE_IMPACT);
    if (excludeId > 0) sp.hitIds.add(excludeId);
  }
}

function spawnGrenadeShrapnel(world: World, p: Projectile, x: number, y: number): void {
  const cfg = getGrenadeDoomParams();
  const baseA = world.rng.combat.range(0, TAU);
  for (let i = 0; i < cfg.count; i++) {
    if (world.projectiles.length >= SIM_LIMITS.maxProjectiles) break;
    const dir = baseA + (i / cfg.count) * TAU;
    const sp = world.acquireProjectile();
    sp.kind = 'grenade_shrapnel';
    sp.skillId = 'grenade';
    sp.source = 'grenade.shrapnel';
    sp.element = 'physical';
    sp.delivery = 'instant';
    sp.canHitAir = false;
    sp.isPrimary = false;
    sp.depth = p.depth + 1;
    sp.x = x;
    sp.y = y;
    sp.prevX = x;
    sp.prevY = y;
    sp.speed = 520;
    sp.angle = dir;
    sp.vx = Math.cos(dir) * sp.speed;
    sp.vy = Math.sin(dir) * sp.speed;
    sp.r = 5;
    sp.maxRange = cfg.range;
    sp.life = 0.45;
    sp.maxLife = 0.45;
    sp.coef = cfg.coef;
    sp.skillAmp = p.skillAmp;
    sp.pierceLeft = 0;
  }
}

function detonateGrenade(world: World, p: Projectile): void {
  const gx = p.destX;
  const gy = p.destY;

  world.events.emit('explosion', {
    x: gx,
    y: gy,
    r: p.explodeRadius,
    element: 'physical',
    skillId: 'grenade',
  });

  if (world.areas.length < SIM_LIMITS.maxAreas) {
    const area = world.acquireArea();
    area.kind = 'explosion';
    area.skillId = 'grenade';
    area.element = 'physical';
    area.x = gx;
    area.y = gy;
    area.r = p.explodeRadius;
    area.duration = 0.28;
    area.canHitAir = false;
  }

  const hits = world.monsterGrid.queryCircle(gx, gy, p.explodeRadius, world.scratchMonstersB, true);
  const snap: Monster[] = [];
  for (let i = 0; i < hits.length; i++) {
    const m = hits[i]!;
    if (m.alive && !m.flying) snap.push(m);
  }

  for (let i = 0; i < snap.length; i++) {
    const m = snap[i]!;
    if (!m.alive) continue;
    const res = applyDamage(world, m, {
      skillId: 'grenade',
      source: p.source,
      element: 'physical',
      delivery: 'instant',
      canHitAir: false,
      isDot: false,
      isPrimary: p.isPrimary,
      coef: p.explodeCoef,
      skillAmp: p.skillAmp,
      depth: p.depth,
    });
    if (res.hit && m.alive) {
      if (p.knockback > 0) applyKnockback(world, m, p.knockback);
      if (p.stunDur > 0) applyHardCC(world, m, 'stun', p.stunDur);
    }
  }

  if ((p.flags & PFLAG_GRENADE_DOOM) !== 0) {
    spawnGrenadeShrapnel(world, p, gx, gy);
  }

  // Bounce forward (upward toward SPAWN_Y) if bounces remain
  if (p.bounceLeft > 0) {
    const bCfg = getGrenadeBounceParams();
    p.bounceLeft--;
    p.startX = gx;
    p.startY = gy;
    p.x = gx;
    p.y = gy;
    p.prevX = gx;
    p.prevY = gy;
    p.destX = gx;
    p.destY = Math.max(world.layout.SPAWN_Y + 24, gy - bCfg.dist);
    p.flightTime = 0.28;
    p.elapsed = 0;
    p.arcHeight = 56;
    p.life = p.flightTime + 0.04;
    p.maxLife = p.life;
    p.explodeCoef *= bCfg.dmgMul;
    p.explodeRadius *= bCfg.radMul;
    p.isPrimary = false;
    p.source = 'grenade.bounce';
  } else {
    p.alive = false;
  }
}

function updateLogProjectile(world: World, p: Projectile, dt: number): void {
  p.prevX = p.x;
  p.prevY = p.y;
  p.x += p.vx * dt;
  p.y += p.vy * dt;

  const horizontal = p.vx !== 0;
  const halfW = (horizontal ? p.thickness : p.width) * 0.5;
  const halfH = (horizontal ? p.width : p.thickness) * 0.5;
  const hits = world.monsterGrid.queryRect(
    p.x - halfW,
    p.y - halfH,
    p.x + halfW,
    p.y + halfH,
    world.scratchMonstersA,
    true,
  );

  for (let i = 0; i < hits.length && p.alive; i++) {
    const m = hits[i]!;
    if (!m.alive || m.flying || p.hitIds.has(m.id)) continue;
    p.hitIds.add(m.id);

    let condMul = 1;
    if ((p.flags & PFLAG_LOG_SHATTER) !== 0 && m.freezeT > 0) {
      condMul *= getLogShatterMul();
    }
    if ((p.flags & PFLAG_LOG_MAIM) !== 0 && (m.rank === 'elite' || m.rank === 'boss')) {
      condMul *= getLogMaimMul();
    }

    const res = applyDamage(world, m, {
      skillId: 'log',
      source: p.returnLeg ? 'log.return' : 'log',
      element: 'physical',
      delivery: 'projectile',
      canHitAir: false,
      isDot: false,
      isPrimary: !p.returnLeg,
      coef: p.coef,
      skillAmp: p.skillAmp,
      condMul,
      depth: p.depth,
    });

    if (res.intercepted) {
      p.alive = false;
      return;
    }

    if (res.hit && m.alive) {
      if (p.knockback > 0) applyKnockback(world, m, p.knockback);
      if (p.slowPct > 0 && p.slowDur > 0) applySlow(world, m, p.slowPct, p.slowDur);
      if ((p.flags & PFLAG_LOG_IGNITE) !== 0 && p.burnCoef > 0 && p.burnDur > 0) {
        applyBurn(world, m, p.burnCoef, p.burnDur, 'log', p.skillAmp, 'fire');
      }
    }
  }

  if (!p.alive) return;

  if (horizontal) {
    if (p.x < world.layout.FIELD_LEFT - halfW || p.x > world.layout.FIELD_RIGHT + halfW)
      p.alive = false;
    return;
  }
  if (!p.returnLeg && p.y <= world.layout.SPAWN_Y) {
    if ((p.flags & PFLAG_LOG_EVO_CHAIN) !== 0) {
      // Reverse direction for 2nd leg: 70% damage, no knockback, applies slow
      p.returnLeg = true;
      p.vy = Math.abs(p.speed);
      p.coef *= getLogReturnDmgMul();
      p.knockback = 0;
      p.hitIds.clear();
    } else {
      p.alive = false;
    }
  } else if (p.returnLeg && p.y >= world.layout.WALL_Y - 10) {
    p.alive = false;
  }
}

function handleProjectileHit(world: World, p: Projectile, target: Monster): void {
  p.hitIds.add(target.id);

  // Evaluate conditional multipliers before mutating target statuses
  let condMul = 1;
  const wasFrozen = target.freezeT > 0;
  if (
    (p.kind === 'ice' || p.kind === 'ice_split') &&
    (p.flags & PFLAG_ICE_FROSTBITE) !== 0 &&
    isSlowedOrFrozen(target)
  ) {
    condMul *= getIceFrostbiteMul();
  }

  const res = applyDamage(world, target, {
    skillId: p.skillId,
    source: p.source,
    element: p.element,
    delivery: p.delivery,
    canHitAir: p.canHitAir,
    isDot: false,
    isPrimary: p.isPrimary,
    coef: p.coef,
    skillAmp: p.skillAmp,
    condMul,
    depth: p.depth,
  });

  if (res.intercepted) {
    p.alive = false;
    return;
  }

  if (!res.hit && !res.immune) return;

  // Skill-specific hit effects
  if (p.kind === 'missile' || p.kind === 'missile_split') {
    const shouldBlast =
      (p.kind === 'missile' && (p.flags & PFLAG_MISSILE_BLAST) !== 0) ||
      (p.kind === 'missile_split' && (p.flags & PFLAG_MISSILE_SPLIT_BLAST) !== 0);

    if (shouldBlast && p.explodeRadius > 0 && p.explodeCoef > 0) {
      const blastCoef =
        p.kind === 'missile_split' ? p.explodeCoef * getSplitBlastMul() : p.explodeCoef;
      const blastElem: Element = (p.flags & PFLAG_MISSILE_FIRE) !== 0 ? 'fire' : 'arcane';
      const burnC = (p.flags & PFLAG_MISSILE_FIRE) !== 0 ? p.burnCoef : 0;
      const burnD = (p.flags & PFLAG_MISSILE_FIRE) !== 0 ? p.burnDur : 0;
      triggerInstantExplosion(
        world,
        target.x,
        target.y,
        p.explodeRadius,
        blastCoef,
        p.skillAmp,
        'missile',
        'missile.explosion',
        blastElem,
        true,
        p.depth + 1,
        burnC,
        burnD,
        0,
        'explosion',
      );
    }

    if (p.kind === 'missile' && (p.flags & PFLAG_MISSILE_SPLIT) !== 0) {
      spawnMissileSplits(world, p, target);
    }

    if (
      p.kind === 'missile' &&
      (p.flags & PFLAG_MISSILE_EVO_STORM) !== 0 &&
      (p.flags & PFLAG_MISSILE_IS_BONUS) === 0
    ) {
      if (world.rng.combat.chance(getEvoStormBonusChance())) {
        const inst = world.getSkill('missile');
        if (inst && world.projectiles.length < SIM_LIMITS.maxProjectiles) {
          const next = findNearestTarget(world, target.x, target.y, true, target.id) ?? target;
          spawnSingleMissile(world, inst, next.alive ? next : null, true);
        }
      }
    }

    if (p.pierceLeft > 0) {
      p.pierceLeft--;
      // A lance can pierce an intervening monster without losing its high-HP target.
      if ((p.flags & PFLAG_MISSILE_LANCE) !== 0 && p.targetId !== target.id) return;
      const next = findNearestTarget(world, p.x, p.y, true, target.id);
      p.targetId = next && !p.hitIds.has(next.id) ? next.id : 0;
    } else {
      p.alive = false;
    }
    return;
  }

  if (p.kind === 'fireball') {
    if (target.alive && p.knockback > 0) {
      applyKnockback(world, target, p.knockback);
    }

    detonateFireball(world, p, p.x, p.y);

    if (p.explodeOnEveryHit && p.pierceLeft > 0) {
      p.pierceLeft--;
    } else {
      p.alive = false;
    }
    return;
  }

  if (p.kind === 'fireball_spark' || p.kind === 'grenade_shrapnel') {
    p.alive = false;
    return;
  }

  if (p.kind === 'ice' || p.kind === 'ice_split') {
    if (target.alive) {
      if (p.slowPct > 0 && p.slowDur > 0) {
        applySlow(world, target, p.slowPct, p.slowDur);
      }
      if (p.freezeDur > 0) {
        applyHardCC(world, target, 'freeze', p.freezeDur);
      }
      if (p.knockback > 0) {
        applyKnockback(world, target, p.knockback);
      }
    }

    if ((p.flags & PFLAG_ICE_SHATTER) !== 0 && res.hit) {
      target.iceMarks++;
      if (target.iceMarks === ICE_EVO_SHATTER.marks) {
        target.iceMarks = 0;
        triggerInstantExplosion(
          world,
          target.x,
          target.y,
          ICE_EVO_SHATTER.radius,
          ICE_EVO_SHATTER.coef,
          p.skillAmp,
          'ice',
          'ice.shatter',
          'ice',
          true,
          p.depth + 1,
          0,
          0,
          0,
          'ice_burst',
        );
      }
    }

    if ((p.flags & PFLAG_ICE_IMPACT) !== 0 && wasFrozen) {
      const burst = getIceImpactParams();
      triggerInstantExplosion(
        world,
        target.x,
        target.y,
        burst.radius,
        burst.coef,
        p.skillAmp,
        'ice',
        'ice.burst',
        'ice',
        true,
        p.depth + 1,
        0,
        0,
        0,
        'ice_burst',
      );
    }

    if (p.pierceLeft > 0) {
      p.pierceLeft--;
    } else {
      p.alive = false;
      if (p.kind === 'ice' && (p.flags & PFLAG_ICE_SPLIT) !== 0) {
        spawnIceSplits(world, p, target.id);
      }
    }
  }
}

/**
 * Advances all pooled projectiles, homing steering, collision detection via spatialHash,
 * arrival detonation, pierce, and split-on-expire.
 */
export function updateProjectileSystem(world: World, dt: number): void {
  const list = world.projectiles;
  const layout = world.layout;
  const candidates = world.scratchMonstersA;

  // Snapshot initial length so newly split projectiles don't double-step on their spawn tick
  const count = list.length;
  for (let i = 0; i < count; i++) {
    const p = list[i]!;
    if (!p.alive) continue;

    // Dedicated update for rolling log (vertical rectangle sweep + return leg)
    if (p.kind === 'log') {
      updateLogProjectile(world, p, dt);
      continue;
    }

    // Dedicated update for crescent hurricane wind blades
    if (p.kind === 'hurricane' || p.kind === 'hurricane_mini') {
      updateHurricaneProjectile(world, p, dt);
      continue;
    }

    // Dedicated update for parabolic grenade (arc flight + fuse + bounce)
    if (p.kind === 'grenade') {
      p.prevX = p.x;
      p.prevY = p.y;
      p.elapsed += dt;
      const t = clamp(p.elapsed / Math.max(0.01, p.flightTime), 0, 1);
      p.x = lerp(p.startX, p.destX, t);
      p.y = lerp(p.startY, p.destY, t);
      p.life -= dt;
      const tripped =
        p.source === 'grenade.mine' &&
        t === 1 &&
        world.monsterGrid
          .queryCircle(p.x, p.y, p.explodeRadius * GRENADE_EVO_MINE.triggerRatio, candidates)
          .some((m) => m.alive && !m.flying);
      if (tripped || p.life <= 1e-6) {
        detonateGrenade(world, p);
      }
      continue;
    }

    p.prevX = p.x;
    p.prevY = p.y;
    p.life -= dt;

    // Homing steering (arcane missile & secondary missiles)
    if (p.turnRate > 0) {
      let target = p.targetId > 0 ? world.getMonsterById(p.targetId) : null;
      if (!target || p.hitIds.has(target.id) || !isTargetable(world, target, p.canHitAir)) {
        target = findNearestTarget(world, p.x, p.y, p.canHitAir);
        if (target && p.hitIds.has(target.id)) {
          target = findNearestTarget(world, p.x, p.y, p.canHitAir, target.id);
        }
        p.targetId = target ? target.id : 0;
      }

      if (target) {
        const desired = angle(p.x, p.y, target.x, target.y);
        const diff = normalizeAngle(desired - p.angle);
        // Tight close-range snap steering so fast homing missiles NEVER orbit or overshoot near-wall enemies
        const d2 = dist2(p.x, p.y, target.x, target.y);
        const closeBoost = d2 < 160 * 160 ? 2.6 : 1;
        const maxTurn = p.turnRate * closeBoost * dt;
        if (Math.abs(diff) <= maxTurn) {
          p.angle = desired;
        } else {
          p.angle += diff > 0 ? maxTurn : -maxTurn;
        }
        p.vx = Math.cos(p.angle) * p.speed;
        p.vy = Math.sin(p.angle) * p.speed;
      }
    }

    const stepX = p.vx * dt;
    const stepY = p.vy * dt;
    p.x += stepX;
    p.y += stepY;
    p.traveled += Math.hypot(stepX, stepY);

    // Range cap (e.g. fireball sparks range 90)
    if (p.maxRange > 0 && p.traveled >= p.maxRange) {
      p.alive = false;
      continue;
    }

    // Spatial hash collision check
    world.monsterGrid.queryCircle(p.x, p.y, p.r, candidates, true);
    for (let j = 0; j < candidates.length && p.alive; j++) {
      const m = candidates[j]!;
      if (!m.alive || p.hitIds.has(m.id)) continue;
      if (m.flying && !p.canHitAir) continue;
      handleProjectileHit(world, p, m);
    }

    if (!p.alive) continue;

    // Fireball arrival detonation if no monster was hit along the path
    if (p.kind === 'fireball' && p.hasDest) {
      const arrivalDist = p.speed * dt + 8;
      if (dist2(p.x, p.y, p.destX, p.destY) <= arrivalDist * arrivalDist) {
        detonateFireball(world, p, p.destX, p.destY);
        p.alive = false;
        continue;
      }
    }

    // Lifetime or out-of-bounds expiration
    const outOfBounds =
      p.x < -60 ||
      p.x > layout.W + 60 ||
      p.y < layout.SPAWN_Y - 100 ||
      p.y > layout.H + 60;

    if (p.life <= 0 || outOfBounds) {
      const inField = !outOfBounds && p.y >= layout.SPAWN_Y;
      p.alive = false;
      if (inField && p.kind === 'ice' && (p.flags & PFLAG_ICE_SPLIT) !== 0) {
        spawnIceSplits(world, p, 0);
      }
    }
  }
}
