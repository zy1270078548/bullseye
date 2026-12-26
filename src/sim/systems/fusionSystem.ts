import { SIM_LIMITS } from '../../config/quality';
import { STATUS_BALANCE } from '../../data/balance';
import { triggerBaseChainFromTarget } from '../skills/behaviors/chain';
import type { Area, DamageEvent, DamageResult, Monster } from '../types';
import type { World } from '../World';
import { applyDamage } from './damageSystem';
import { applyBurn } from './statusSystem';

/**
 * Handles hit-triggered Dual-Skill Element Fusions (Phase A-2):
 * - superconduct (thunder + ice): AoE shockwave when thunder hits frozen/slowed targets
 * - blazing_log (log + fireball): fiery splash + burn + fire_zone on log hit
 * - prism_gale (hurricane + pulse): refracted light beams to up to 2 nearby enemies on hurricane hit
 */
export function handleFusionsOnHit(
  world: World,
  target: Monster,
  ev: DamageEvent,
  res: DamageResult,
): void {
  if (!res.hit || world.fusions.size === 0) return;
  const depth = ev.depth ?? 0;
  if (depth >= STATUS_BALANCE.maxDerivedDepth) return;

  if (ev.skillId === 'tornado' && ev.isPrimary && world.hasFusion('flame_tornado')) {
    const amp = world.getSkill('fireball')?.skillAmp ?? ev.skillAmp;
    applyBurn(world, target, 0.55, 4, 'tornado', amp);
  }

  // 1. Superconduct (thunder + ice): thunder hitting slowed/frozen target triggers 110px 150% lightning blast
  if (
    world.hasFusion('superconduct') &&
    ev.skillId === 'thunder' &&
    ev.isPrimary &&
    (target.freezeT > 0 || target.slowT > 0)
  ) {
    const thunder = world.getSkill('thunder');
    const skillAmp = thunder ? thunder.skillAmp : (ev.skillAmp ?? 1);
    const localBuf: Monster[] = [];
    const near = world.monsterGrid.queryCircle(target.x, target.y, 110, localBuf, true);
    world.events.emit('explosion', {
      x: target.x,
      y: target.y,
      r: 110,
      element: 'lightning',
      skillId: 'thunder',
    });
    for (let i = 0; i < near.length; i++) {
      const m = near[i]!;
      if (!m.alive) continue;
      applyDamage(world, m, {
        skillId: 'thunder',
        source: 'fusion.superconduct',
        element: 'lightning',
        delivery: 'instant',
        canHitAir: true,
        isDot: false,
        isPrimary: false,
        coef: 1.5,
        skillAmp,
        depth: depth + 1,
      });
    }
  }

  // 2. Blazing Log (log + fireball): log hit ignites, splashes 75px 120% fire, and leaves a short fire zone
  if (world.hasFusion('blazing_log') && ev.skillId === 'log' && ev.isPrimary) {
    const logSkill = world.getSkill('log');
    const skillAmp = logSkill ? logSkill.skillAmp : (ev.skillAmp ?? 1);
    if (target.alive) {
      applyBurn(world, target, 0.6, 4.0, 'log', skillAmp);
    }
    const localBuf: Monster[] = [];
    const near = world.monsterGrid.queryCircle(target.x, target.y, 75, localBuf, false);
    world.events.emit('explosion', {
      x: target.x,
      y: target.y,
      r: 75,
      element: 'fire',
      skillId: 'log',
    });
    for (let i = 0; i < near.length; i++) {
      const m = near[i]!;
      if (!m.alive) continue;
      applyDamage(world, m, {
        skillId: 'log',
        source: 'fusion.blazing_log',
        element: 'fire',
        delivery: 'instant',
        canHitAir: false,
        isDot: false,
        isPrimary: false,
        coef: 1.2,
        skillAmp,
        depth: depth + 1,
      });
    }
    // Spawn a short burning patch (cap fire_zone count cleanly)
    let zoneCount = 0;
    for (const zone of world.areas) {
      if (zone.alive && zone.kind === 'fire_zone' && zone.skillId === 'log') zoneCount++;
    }
    if (zoneCount < 6 && world.areas.length < SIM_LIMITS.maxAreas) {
      const z = world.acquireArea();
      z.kind = 'fire_zone';
      z.skillId = 'log';
      z.element = 'fire';
      z.x = target.x;
      z.y = target.y;
      z.r = 55;
      z.duration = 2.5;
      z.tickInterval = 0.5;
      z.coef = 0.45;
      z.skillAmp = skillAmp;
      z.canHitAir = false;
      z.depth = depth + 1;
    }
  }

  // 3. Prism Gale (hurricane + pulse): hurricane hit refracts light beams to up to 2 nearby enemies within 160px
  if (world.hasFusion('prism_gale') && ev.skillId === 'hurricane' && ev.isPrimary) {
    const pulse = world.getSkill('pulse');
    const skillAmp = pulse ? pulse.skillAmp : (ev.skillAmp ?? 1);
    const localBuf: Monster[] = [];
    const near = world.monsterGrid.queryCircle(target.x, target.y, 160, localBuf, true);
    let struck = 0;
    for (let i = 0; i < near.length && struck < 2; i++) {
      const m = near[i]!;
      if (!m.alive || m.id === target.id) continue;
      struck++;
      world.events.emit('lightning', {
        x1: target.x,
        y1: target.y,
        x2: m.x,
        y2: m.y,
        isSkyBolt: false,
        flash: true,
      });
      applyDamage(world, m, {
        skillId: 'pulse',
        source: 'fusion.prism_gale',
        element: 'light',
        delivery: 'instant',
        canHitAir: true,
        isDot: false,
        isPrimary: false,
        coef: 0.8,
        skillAmp,
        depth: depth + 1,
      });
    }
  }
}

/**
 * Flame Tornado (tornado + fireball): ignites targets on tick and blasts 95px 140% fire every 1.0s.
 */
export function handleFlameTornadoTick(world: World, a: Area, dt: number): void {
  if (!world.hasFusion('flame_tornado') || a.depth >= STATUS_BALANCE.maxDerivedDepth) return;
  a.auxTimer2 += dt;
  if (a.auxTimer2 < 1.0 - 1e-6) return;
  a.auxTimer2 -= 1.0;

  const fb = world.getSkill('fireball');
  const amp = fb ? fb.skillAmp : a.skillAmp;
  const near = world.monsterGrid.queryCircle(a.x, a.y, 95, world.scratchMonstersB, false);
  world.events.emit('explosion', {
    x: a.x,
    y: a.y,
    r: 95,
    element: 'fire',
    skillId: 'tornado',
  });
  for (let i = 0; i < near.length; i++) {
    const m = near[i]!;
    if (!m.alive) continue;
    applyDamage(world, m, {
      skillId: 'tornado',
      source: 'fusion.flame_tornado',
      element: 'fire',
      delivery: 'instant',
      canHitAir: false,
      isDot: false,
      isPrimary: false,
      coef: 1.4,
      skillAmp: amp,
      depth: a.depth + 1,
    });
    if (m.alive) {
      applyBurn(world, m, 0.55, 4.0, 'tornado', amp);
    }
  }
}

/**
 * Frost Thunder (nova + chain): nova triggers base chain lightning on up to 3 hit targets.
 */
export function handleFrostThunderOnNovaHit(world: World, target: Monster, a: Area): void {
  if (
    !world.hasFusion('frost_thunder') ||
    a.hitsTotal >= 3 ||
    a.depth >= STATUS_BALANCE.maxDerivedDepth ||
    !target.alive
  ) {
    return;
  }
  // One expanding nova can hit enemies across several simulation steps.
  a.hitsTotal++;
  triggerBaseChainFromTarget(world, target, a.depth + 1, 1, 'fusion.frost_thunder');
}

/**
 * Cluster Meteor (meteor + grenade): meteor impact scatters 4 cluster explosions around impact point.
 */
export function handleClusterMeteorOnImpact(world: World, a: Area): void {
  if (!world.hasFusion('cluster_meteor') || a.depth >= STATUS_BALANCE.maxDerivedDepth) return;
  const gren = world.getSkill('grenade');
  const amp = gren ? gren.skillAmp : a.skillAmp;

  const offsets: ReadonlyArray<readonly [number, number]> = [
    [-68, -44],
    [68, -44],
    [-68, 44],
    [68, 44],
  ];
  for (let k = 0; k < offsets.length; k++) {
    const ox = offsets[k]![0];
    const oy = offsets[k]![1];
    const cx = Math.max(world.layout.FIELD_LEFT + 20, Math.min(world.layout.FIELD_RIGHT - 20, a.x + ox));
    const cy = Math.max(world.layout.SPAWN_Y, Math.min(world.layout.WALL_Y - 12, a.y + oy));
    world.events.emit('explosion', {
      x: cx,
      y: cy,
      r: 65,
      element: 'physical',
      skillId: 'grenade',
    });
    const localBuf: Monster[] = [];
    const near = world.monsterGrid.queryCircle(cx, cy, 65, localBuf, false);
    for (let i = 0; i < near.length; i++) {
      const m = near[i]!;
      if (!m.alive) continue;
      applyDamage(world, m, {
        skillId: 'grenade',
        source: 'fusion.cluster_meteor',
        element: 'physical',
        delivery: 'instant',
        canHitAir: false,
        isDot: false,
        isPrimary: false,
        coef: 1.2,
        skillAmp: amp,
        depth: a.depth + 1,
      });
    }
  }
}
