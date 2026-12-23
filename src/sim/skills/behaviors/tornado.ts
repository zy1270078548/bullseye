import { SIM_LIMITS } from '../../../config/quality';
import { clamp, dist2 } from '../../../core/math';
import { SKILL_RANGES } from '../../../data/skillRanges';
import { getTalentDef } from '../../../data/skills';
import type { SkillInstance } from '../SkillInstance';
import type { Area, Monster } from '../../types';
import type { World } from '../../World';
import { applyDamage } from '../../systems/damageSystem';
import { handleFlameTornadoTick } from '../../systems/fusionSystem';
import { applyHardCC, applyPull } from '../../systems/statusSystem';
import { findDensestPoint, isTargetable, isWallRedlineThreat, threatWeight } from '../targeting';

export const AFLAG_TORNADO_CONVERGE = 1 << 8;
export const AFLAG_TORNADO_ASSAULT = 1 << 9;
export const AFLAG_TORNADO_LIGHTNING = 1 << 10;
export const AFLAG_TORNADO_EVO_SUPER = 1 << 11;
export const AFLAG_TORNADO_IS_MINI = 1 << 12;

export function spawnTornadoAt(
  world: World,
  inst: SkillInstance,
  x: number,
  y: number,
  scale = 1,
  durOverride?: number,
  isMini = false,
): Area | null {
  if (world.areas.length >= SIM_LIMITS.maxAreas) return null;
  const s = inst.stats;
  const a = world.acquireArea();
  a.kind = 'tornado';
  a.skillId = 'tornado';
  a.element = 'wind';
  a.x = clamp(x, world.layout.FIELD_LEFT + 36, world.layout.FIELD_RIGHT - 36);
  a.y = clamp(y, world.layout.SPAWN_Y + 30, world.layout.WALL_Y - 14);
  a.r = s.radius * scale;
  a.pullRadius = s.pullRadius * scale;
  a.pullForce = s.pullForce;
  a.width = s.moveSpeed; // store base moveSpeed for dynamic threat-seeking steering
  a.vx = 0;
  a.vy = 0;
  a.targetId = 0;
  a.tuneTime = 0; // retarget cadence timer (leaves auxTimer2 free for Flame Tornado fusion!)
  a.duration = durOverride ?? s.duration;
  a.tickInterval = Math.max(0.1, s.tick || 0.25);
  a.coef = s.coef;
  a.skillAmp = inst.skillAmp;
  a.canHitAir = false;
  a.evolved = inst.evolved && !isMini;
  a.auxTimer = 0; // lightning zap timer

  let flags = 0;
  if (inst.flags.has('tornado.converge')) flags |= AFLAG_TORNADO_CONVERGE;
  if (inst.flags.has('tornado.assault')) flags |= AFLAG_TORNADO_ASSAULT;
  if (inst.flags.has('tornado.lightning')) flags |= AFLAG_TORNADO_LIGHTNING;
  if (inst.flags.has('tornado.evoSuper') && !isMini) flags |= AFLAG_TORNADO_EVO_SUPER;
  if (isMini) flags |= AFLAG_TORNADO_IS_MINI;
  a.flags = flags;
  return a;
}

export function castTornado(world: World, inst: SkillInstance): boolean {
  const dest = findDensestPoint(world, false, SKILL_RANGES.tornado.baseRange, inst.stats.pullRadius);
  if (!dest) return false;

  const count = Math.max(1, Math.round(inst.stats.count));
  for (let i = 0; i < count; i++) {
    const offX = count > 1 ? (i - (count - 1) * 0.5) * 90 : 0;
    spawnTornadoAt(world, inst, dest.x + offX, dest.y + 10, 1, undefined, false);
  }
  return true;
}

function fireTornadoLightning(world: World, a: Area): void {
  const params = getTalentDef('tornado', 'lightning')?.params;
  const range = params?.range ?? 150;
  const coef = params?.zapCoef ?? 1.0;
  const para = params?.zapPara ?? 0.2;
  const bounces = params?.zapBounces ?? 2;
  const r2 = range * range;

  const candidates: Monster[] = [];
  for (let i = 0; i < world.monsters.length; i++) {
    const m = world.monsters[i]!;
    if (!isTargetable(world, m, true)) continue;
    if (dist2(a.x, a.y, m.x, m.y) <= r2) candidates.push(m);
  }
  if (candidates.length === 0) return;

  const first = world.rng.combat.pick(candidates)!;
  const visited = new Set<number>();
  let cur: Monster | null = first;
  let fromX = a.x;
  let fromY = a.y;

  for (let hop = 0; hop <= bounces && cur; hop++) {
    visited.add(cur.id);
    const tx: number = cur.x;
    const ty: number = cur.y;
    world.events.emit('lightning', { x1: fromX, y1: fromY, x2: tx, y2: ty, isSkyBolt: false });

    const res = applyDamage(world, cur, {
      skillId: 'tornado',
      source: 'tornado.lightning',
      element: 'lightning',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: false,
      coef,
      skillAmp: a.skillAmp,
      depth: a.depth + 1,
    });
    if (res.hit && cur.alive && para > 0) {
      applyHardCC(world, cur, 'paralyze', para);
    }

    // Next bounce within range
    let next: Monster | null = null;
    let bestD2 = r2;
    for (let i = 0; i < world.monsters.length; i++) {
      const m = world.monsters[i]!;
      if (!isTargetable(world, m, true) || visited.has(m.id)) continue;
      const d2 = dist2(tx, ty, m.x, m.y);
      if (d2 <= bestD2) {
        bestD2 = d2;
        next = m;
      }
    }
    fromX = tx;
    fromY = ty;
    cur = next;
  }
}

/**
 * Picks the highest-priority ground monster for a live Tornado to steer toward:
 * - Always prioritizes wall-redline ground threats (<=130px from wall) over distant spawns.
 * - Outside redline, balances proximity-to-wall threatWeight against distance from this tornado
 *   so tornadoes actively hunt & grind approaching waves instead of marching blindly to SPAWN_Y!
 */
function pickTornadoTarget(world: World, a: Area): Monster | null {
  const list = world.monsters;
  const ceilingY = world.layout.SPAWN_Y + 60;
  let hasRedline = false;

  for (let i = 0; i < list.length; i++) {
    const m = list[i]!;
    if (!isTargetable(world, m, false)) continue;
    if (isWallRedlineThreat(world, m)) {
      hasRedline = true;
      break;
    }
  }

  let best: Monster | null = null;
  let bestScore = -1;
  for (let i = 0; i < list.length; i++) {
    const m = list[i]!;
    if (!isTargetable(world, m, false)) continue;
    if (hasRedline && !isWallRedlineThreat(world, m)) continue;
    // Skip freshly-entered monsters hugging the very top spawn line unless nothing else is lower
    const topPenalty = m.y < ceilingY ? 0.35 : 1.0;
    const d = Math.hypot(m.x - a.x, m.y - a.y);
    // Keep slight stickiness on current target to prevent jittering between equidistant mobs
    const sticky = m.id === a.targetId ? 1.18 : 1.0;
    const score = (threatWeight(world, m) * topPenalty * sticky) / (1 + d / 220);
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

export function updateTornadoArea(world: World, a: Area, dt: number): void {
  const moveSpeed = Math.max(20, a.width || 45);
  const minY = world.layout.SPAWN_Y + 72; // never camp directly on top of the spawn border!
  const maxY = world.layout.WALL_Y - 14;

  // Periodically re-evaluate locked ground threat (or immediately if dead / out of redline)
  a.tuneTime -= dt;
  let target = world.getMonsterById(a.targetId);
  if (target && !isTargetable(world, target, false)) {
    target = null;
  }
  if (!target || a.tuneTime <= 0) {
    target = pickTornadoTarget(world, a);
    a.targetId = target ? target.id : 0;
    a.tuneTime = 0.25;
  }

  if (target) {
    const tx = clamp(target.x, world.layout.FIELD_LEFT + 32, world.layout.FIELD_RIGHT - 32);
    const ty = clamp(target.y, minY, maxY);
    const dx = tx - a.x;
    const dy = ty - a.y;
    const dist = Math.hypot(dx, dy);
    const orbitR = Math.max(16, a.r * 0.45);

    if (dist > orbitR) {
      // Smoothly pursue the ground threat with subtle vortex sway
      const ux = dx / dist;
      const uy = dy / dist;
      const sway = Math.sin(a.age * 4.2 + a.id) * 16;
      a.vx = ux * moveSpeed - uy * sway;
      a.vy = uy * moveSpeed + ux * sway;
    } else {
      // Locked directly over the target/cluster: tighten into a slow grinding swirl instead of running past!
      const swirlAng = a.age * 3.6 + a.id * 1.7;
      a.vx = Math.cos(swirlAng) * moveSpeed * 0.28 + dx * 0.8;
      a.vy = Math.sin(swirlAng) * moveSpeed * 0.22 + dy * 0.8;
    }
  } else {
    // No ground monsters present: drift gently toward lower-mid patrol line instead of flying to spawn
    const patrolY = clamp(world.layout.WALL_Y - 220, minY, maxY);
    const dy = patrolY - a.y;
    a.vx = Math.sin(a.age * 2.8 + a.id) * moveSpeed * 0.35;
    a.vy = Math.abs(dy) > 12 ? Math.sign(dy) * moveSpeed * 0.45 : 0;
  }

  a.x = clamp(a.x + a.vx * dt, world.layout.FIELD_LEFT + 32, world.layout.FIELD_RIGHT - 32);
  a.y = clamp(a.y + a.vy * dt, minY, maxY);

  // Pull ground monsters inside pullRadius toward center (Boss always immune; Elites pulled only with assault)
  const affectsElites = (a.flags & AFLAG_TORNADO_ASSAULT) !== 0;
  const pullTargets = world.monsterGrid.queryCircle(
    a.x,
    a.y,
    a.pullRadius,
    world.scratchMonstersA,
    true,
  );
  for (let i = 0; i < pullTargets.length; i++) {
    applyPull(pullTargets[i]!, a.x, a.y, a.pullForce, affectsElites);
  }

  // Core damage tick every 0.25s
  a.tickAcc += dt;
  while (a.tickAcc >= a.tickInterval - 1e-6) {
    a.tickAcc = Math.max(0, a.tickAcc - a.tickInterval);
    const coreHits = world.monsterGrid.queryCircle(a.x, a.y, a.r, world.scratchMonstersB, true);
    const snap: Monster[] = [];
    for (let i = 0; i < coreHits.length; i++) {
      const m = coreHits[i]!;
      if (m.alive && !m.flying) snap.push(m);
    }
    for (let i = 0; i < snap.length; i++) {
      const m = snap[i]!;
      if (!m.alive) continue;
      applyDamage(world, m, {
        skillId: 'tornado',
        source: 'tornado',
        element: 'wind',
        delivery: 'instant',
        canHitAir: false,
        isDot: false,
        isPrimary: true,
        coef: a.coef,
        skillAmp: a.skillAmp,
        depth: a.depth,
      });
    }
  }

  // Lightning Tornado cross-skill zap every 0.5s
  if ((a.flags & AFLAG_TORNADO_LIGHTNING) !== 0) {
    const tickSec = getTalentDef('tornado', 'lightning')?.params?.tickSec ?? 0.5;
    a.auxTimer += dt;
    while (a.auxTimer >= tickSec - 1e-6) {
      a.auxTimer = Math.max(0, a.auxTimer - tickSec);
      fireTornadoLightning(world, a);
    }
  }

  // Flame Tornado fusion (tornado + fireball): periodic fire explosion + burn
  handleFlameTornadoTick(world, a, dt);

  // Expiration: converge burst + evo_super split
  if (a.age >= a.duration) {
    a.alive = false;

    if ((a.flags & AFLAG_TORNADO_CONVERGE) !== 0) {
      const burstCoef = getTalentDef('tornado', 'converge')?.params?.burstCoef ?? 2.0;
      const targets = world.monsterGrid.queryCircle(
        a.x,
        a.y,
        a.pullRadius,
        world.scratchMonstersB,
        true,
      );
      const snap: Monster[] = [];
      for (let i = 0; i < targets.length; i++) {
        const m = targets[i]!;
        if (m.alive && !m.flying) snap.push(m);
      }
      world.events.emit('explosion', {
        x: a.x,
        y: a.y,
        r: a.pullRadius * 0.75,
        element: 'wind',
        skillId: 'tornado',
      });
      for (let i = 0; i < snap.length; i++) {
        const m = snap[i]!;
        if (!m.alive) continue;
        if (m.rank !== 'boss' && (m.rank !== 'elite' || affectsElites)) {
          m.x = a.x + (m.x - a.x) * 0.2;
          m.y = a.y + (m.y - a.y) * 0.2;
        }
        applyDamage(world, m, {
          skillId: 'tornado',
          source: 'tornado.converge',
          element: 'wind',
          delivery: 'instant',
          canHitAir: false,
          isDot: false,
          isPrimary: false,
          coef: burstCoef,
          skillAmp: a.skillAmp,
          depth: a.depth + 1,
        });
      }
    }

    if ((a.flags & AFLAG_TORNADO_EVO_SUPER) !== 0 && (a.flags & AFLAG_TORNADO_IS_MINI) === 0) {
      const inst = world.getSkill('tornado');
      if (inst) {
        const params = getTalentDef('tornado', 'evo_super')?.params;
        const cnt = params?.splitCount ?? 2;
        const scale = params?.splitScale ?? 0.5;
        const dur = params?.splitDur ?? 2;
        for (let i = 0; i < cnt; i++) {
          const offX = (i === 0 ? -1 : 1) * 48;
          spawnTornadoAt(world, inst, a.x + offX, a.y, scale, dur, true);
        }
      }
    }
  }
}
