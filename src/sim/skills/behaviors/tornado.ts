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

export const AFLAG_TORNADO_ANCHOR = 1 << 21;
export const AFLAG_TORNADO_CONVERGE = 1 << 8;
export const AFLAG_TORNADO_ASSAULT = 1 << 9;
export const AFLAG_TORNADO_LIGHTNING = 1 << 10;
export const AFLAG_TORNADO_EVO_SUPER = 1 << 11;
export const AFLAG_TORNADO_IS_MINI = 1 << 12;
export const AFLAG_TORNADO_CHANNEL_OWNED = 1 << 20;

export function spawnTornadoAt(
  world: World,
  inst: SkillInstance,
  x: number,
  y: number,
  scale = 1,
  durOverride?: number,
  isMini = false,
  channelOwned = true,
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
  a.width = s.moveSpeed; // store base moveSpeed for active battlefield roaming
  a.vx = 0;
  a.vy = 0;
  a.targetId = 0;
  a.prevTargetId = 0;
  a.sweepStartX = a.x; // current roam waypoint X
  a.sweepEndX = a.y; // current roam waypoint Y
  a.tuneTime = 0.28; // brief initial sweep before picking next roam pack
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
  if (inst.flags.has('tornado.evoAnchor')) {
    flags |= AFLAG_TORNADO_ANCHOR;
    a.pullForce *= s.moveSpeed / inst.def.base.moveSpeed!;
  }
  if (isMini) flags |= AFLAG_TORNADO_IS_MINI;
  if (channelOwned) flags |= AFLAG_TORNADO_CHANNEL_OWNED;
  a.flags = flags;
  return a;
}

function maybeFinishTornadoChannel(world: World): void {
  for (let i = 0; i < world.areas.length; i++) {
    const ar = world.areas[i]!;
    if (ar.alive && ar.kind === 'tornado' && (ar.flags & AFLAG_TORNADO_CHANNEL_OWNED) !== 0) {
      return;
    }
  }
  const inst = world.getSkill('tornado');
  if (inst && inst.channeling) {
    inst.channeling = false;
    inst.cdLeft = inst.finalCd;
  }
}

export function castTornado(world: World, inst: SkillInstance): boolean {
  const dest = findDensestPoint(world, false, SKILL_RANGES.tornado.baseRange, inst.stats.pullRadius);
  if (!dest) return false;

  const count = Math.max(1, Math.round(inst.stats.count));
  let spawned = 0;
  for (let i = 0; i < count; i++) {
    const offX = count > 1 ? (i - (count - 1) * 0.5) * 90 : 0;
    if (spawnTornadoAt(world, inst, dest.x + offX, dest.y + 10, 1, undefined, false, true)) {
      spawned++;
    }
  }
  if (spawned === 0) return false;

  // Defer cooldown until all primary tornadoes (and evo_super split minis) finish!
  inst.channeling = true;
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
 * Picks the next roaming destination across the battlefield so Tornado actively sweeps through
 * multiple monster packs instead of stopping on the first enemy OR marching straight to SPAWN_Y.
 */
function pickNextRoamWaypoint(
  world: World,
  a: Area,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
): void {
  const list = world.monsters;
  const ceilingY = world.layout.SPAWN_Y + 65;
  const skipDist = Math.max(58, a.r * 1.45);

  let best: Monster | null = null;
  let bestScore = -1;
  let candidateCount = 0;

  for (let i = 0; i < list.length; i++) {
    const m = list[i]!;
    if (!isTargetable(world, m, false)) continue;
    candidateCount++;

    const d = Math.hypot(m.x - a.x, m.y - a.y);
    // Strongly deprioritize monsters we just swept over so tornado keeps roaming across packs!
    const recentlyVisited = m.id === a.targetId || m.id === a.prevTargetId || d < skipDist;
    const revisitMul = recentlyVisited ? 0.06 : 1.0;

    // Favor mid-hop distances (85..300px) for brisk pack-to-pack sweeping without stalling
    const distMul =
      d < 60 ? 0.35 : d <= 300 ? 1.35 : 1.35 / (1 + (d - 300) / 260);

    // Stay in active combat zone (avoid darting up to fresh spawns hugging the top edge)
    const topPenalty = m.y < ceilingY ? 0.25 : 1.0;
    const redlineBonus = isWallRedlineThreat(world, m) ? 1.35 : 1.0;
    const spreadJitter = world.rng.combat.range(0.84, 1.16);

    const score =
      (1 + Math.sqrt(threatWeight(world, m))) *
      revisitMul *
      distMul *
      topPenalty *
      redlineBonus *
      spreadJitter;

    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }

  if (best && (candidateCount > 1 || Math.hypot(best.x - a.x, best.y - a.y) > skipDist)) {
    a.prevTargetId = a.targetId;
    a.targetId = best.id;
    // Aim slightly past the target center along our sweep vector so we carve straight through the pack
    const dx = best.x - a.x;
    const dy = best.y - a.y;
    const d = Math.hypot(dx, dy) || 1;
    const overshoot = Math.min(34, a.r * 0.7);
    a.sweepStartX = clamp(best.x + (dx / d) * overshoot, minX, maxX);
    a.sweepEndX = clamp(best.y + (dy / d) * overshoot * 0.5, minY, maxY);
    a.tuneTime = 1.25;
    return;
  }

  // Lone target (e.g. solo Boss) or empty field: roam in lively sweeping arcs across the active lane
  const anchorX = best ? best.x : world.layout.W * 0.5;
  const anchorY = best ? clamp(best.y, minY, maxY) : clamp(world.layout.WALL_Y - 210, minY, maxY);
  const swingSide = a.x <= anchorX ? 1 : -1;
  const swingDist = best ? Math.max(46, Math.min(72, a.r * 1.45)) : 120;
  a.prevTargetId = a.targetId;
  a.targetId = best ? best.id : 0;
  a.sweepStartX = clamp(anchorX + swingSide * swingDist, minX, maxX);
  a.sweepEndX = clamp(anchorY + world.rng.combat.range(-24, 24), minY, maxY);
  a.tuneTime = 1.05;
}

export function updateTornadoArea(world: World, a: Area, dt: number): void {
  if ((a.flags & AFLAG_TORNADO_ANCHOR) === 0) {
    // Active roaming speed: noticeably brisker than old static climb so it sweeps across multiple packs
    const roamSpeed = Math.max(60, (a.width || 45) * 1.65);
    const minX = world.layout.FIELD_LEFT + 36;
    const maxX = world.layout.FIELD_RIGHT - 36;
    const minY = world.layout.SPAWN_Y + 76; // never camp directly on top of the spawn border
    const maxY = world.layout.WALL_Y - 16;

    // Live-track current roam target while heading toward it, then immediately hop to a NEW pack on arrival!
    if (a.targetId > 0) {
      const live = world.getMonsterById(a.targetId);
      if (!live || !isTargetable(world, live, false)) {
        a.tuneTime = 0; // target died -> pivot right away to next roaming pack
      }
    }

    const distToWaypoint = Math.hypot(a.sweepStartX - a.x, a.sweepEndX - a.y);
    a.tuneTime -= dt;
    if (a.tuneTime <= 0 || distToWaypoint <= Math.max(22, a.r * 0.55)) {
      pickNextRoamWaypoint(world, a, minX, maxX, minY, maxY);
    }

    // Smooth curved vortex steering at full continuous roaming speed (NEVER stalls on one enemy!)
    const dx = a.sweepStartX - a.x;
    const dy = a.sweepEndX - a.y;
    const dist = Math.hypot(dx, dy) || 1;
    const ux = dx / dist;
    const uy = dy / dist;
    const sway = Math.sin(a.age * 4.4 + a.id * 1.7) * (roamSpeed * 0.24);
    const desVx = ux * roamSpeed - uy * sway;
    const desVy = uy * roamSpeed + ux * sway;

    const steer = Math.min(1, dt * 6.5);
    a.vx += (desVx - a.vx) * steer;
    a.vy += (desVy - a.vy) * steer;

    a.x = clamp(a.x + a.vx * dt, minX, maxX);
    a.y = clamp(a.y + a.vy * dt, minY, maxY);
  }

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
          spawnTornadoAt(
            world,
            inst,
            a.x + offX,
            a.y,
            scale,
            dur,
            true,
            (a.flags & AFLAG_TORNADO_CHANNEL_OWNED) !== 0,
          );
        }
      }
    }

    if ((a.flags & AFLAG_TORNADO_CHANNEL_OWNED) !== 0) {
      maybeFinishTornadoChannel(world);
    }
  }
}
