import { SIM_LIMITS } from '../../../config/quality';
import { dist2, pointToSegmentDist2 } from '../../../core/math';
import { SKILL_RANGES } from '../../../data/skillRanges';
import { getTalentDef } from '../../../data/skills';
import { CHAIN_EVO_RETURN, CHAIN_SKILL } from '../../../data/skills/chain';
import type { SkillInstance } from '../SkillInstance';
import type { DamageEvent, Monster } from '../../types';
import type { World } from '../../World';
import { applyDamage } from '../../systems/damageSystem';
import { applyHardCC } from '../../systems/statusSystem';
import { findNearestTarget, isTargetable, pickThreatWeightedMonster } from '../targeting';

const HOP_DECAY = 0.9;
const CHAIN_VISUAL_DUR = 0.46;

function findNextBounceTarget(
  world: World,
  fromX: number,
  fromY: number,
  range: number,
  visited: Set<number>,
): Monster | null {
  let best: Monster | null = null;
  let bestD2 = range * range;
  const list = world.monsters;
  for (let i = 0; i < list.length; i++) {
    const m = list[i]!;
    if (!isTargetable(world, m, true)) continue;
    if (visited.has(m.id)) continue;
    const d2 = dist2(fromX, fromY, m.x, m.y);
    if (d2 <= bestD2) {
      bestD2 = d2;
      best = m;
    }
  }
  return best;
}

function runChainFrom(
  world: World,
  inst: SkillInstance,
  startX: number,
  startY: number,
  firstTarget: Monster,
  maxBounces: number,
  allowFork: boolean,
  depth: number,
  visited: Set<number>,
): void {
  const s = inst.stats;
  const hasHighVolt = inst.flags.has('chain.highVolt');
  const paraMul = getTalentDef('chain', 'highVolt')?.params?.paraDmgMul ?? 1.5;
  const hasIon = inst.flags.has('chain.ion') && s.explodeRadius > 0 && s.explodeCoef > 0;
  const hasConduct = inst.flags.has('chain.conduct');
  const lineHalfW = (getTalentDef('chain', 'conduct')?.params?.lineWidth ?? 24) * 0.5;
  const hasEvoFork = allowFork && inst.flags.has('chain.evoStorm');
  const forkChance = getTalentDef('chain', 'evo_storm')?.params?.forkChance ?? 0.3;

  const arc = world.areas.length < SIM_LIMITS.maxAreas ? world.acquireArea() : null;
  if (arc) {
    arc.kind = 'chain_arc';
    arc.skillId = 'chain';
    arc.element = 'lightning';
    arc.x = startX;
    arc.y = startY;
    arc.duration = CHAIN_VISUAL_DUR;
    arc.evolved = inst.evolved;
  }

  let curX = startX;
  let curY = startY;
  let curTarget: Monster | null = firstTarget;
  const totalHops = 1 + Math.max(0, Math.round(maxBounces));

  for (let hop = 0; hop < totalHops && curTarget; hop++) {
    visited.add(curTarget.id);
    const tx: number = curTarget.x;
    const ty: number = curTarget.y;
    const hopCoef = s.coef * Math.pow(HOP_DECAY, hop);

    if (arc) {
      arc.segments.push({
        x1: curX,
        y1: curY,
        x2: tx,
        y2: ty,
        revealAt: Math.min(0.16, hop * 0.032),
      });
    }

    // Hit current hop target
    const condMul = hasHighVolt && curTarget.paralyzeT > 0 ? paraMul : 1;
    const res = applyDamage(world, curTarget, {
      skillId: 'chain',
      source: hop === 0 ? 'chain.primary' : 'chain.bounce',
      element: 'lightning',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: hop === 0,
      coef: hopCoef,
      skillAmp: inst.skillAmp,
      condMul,
      depth,
    });
    if (res.hit && curTarget.alive && s.paralyze > 0) {
      applyHardCC(world, curTarget, 'paralyze', s.paralyze);
    }

    // Current conduction (电流传导): damage all enemies intersecting segment (width 24)
    if (hasConduct) {
      const minX = Math.min(curX, tx) - lineHalfW;
      const maxX = Math.max(curX, tx) + lineHalfW;
      const minY = Math.min(curY, ty) - lineHalfW;
      const maxY = Math.max(curY, ty) + lineHalfW;
      const segHits = world.monsterGrid.queryRect(minX, minY, maxX, maxY, world.scratchMonstersB, true);
      const snap: Monster[] = [];
      for (let i = 0; i < segHits.length; i++) {
        const m = segHits[i]!;
        if (!m.alive || m.id === curTarget.id) continue;
        const limit = lineHalfW + m.r;
        if (pointToSegmentDist2(m.x, m.y, curX, curY, tx, ty) <= limit * limit) {
          snap.push(m);
        }
      }
      for (let i = 0; i < snap.length; i++) {
        const m = snap[i]!;
        if (!m.alive) continue;
        const cMul = hasHighVolt && m.paralyzeT > 0 ? paraMul : 1;
        applyDamage(world, m, {
          skillId: 'chain',
          source: 'chain.conduct',
          element: 'lightning',
          delivery: 'instant',
          canHitAir: true,
          isDot: false,
          isPrimary: false,
          coef: hopCoef,
          skillAmp: inst.skillAmp,
          condMul: cMul,
          depth: depth + 1,
        });
      }
    }

    // Ion Blast on every hop hit
    if (hasIon) {
      world.events.emit('explosion', {
        x: tx,
        y: ty,
        r: s.explodeRadius,
        element: 'lightning',
        skillId: 'chain',
      });
      const ionHits = world.monsterGrid.queryCircle(tx, ty, s.explodeRadius, world.scratchMonstersB, true);
      const snap: Monster[] = [];
      for (let i = 0; i < ionHits.length; i++) {
        if (ionHits[i]!.alive) snap.push(ionHits[i]!);
      }
      for (let i = 0; i < snap.length; i++) {
        const m = snap[i]!;
        if (!m.alive) continue;
        applyDamage(world, m, {
          skillId: 'chain',
          source: 'chain.ion',
          element: 'lightning',
          delivery: 'instant',
          canHitAir: true,
          isDot: false,
          isPrimary: false,
          coef: s.explodeCoef,
          skillAmp: inst.skillAmp,
          depth: depth + 1,
        });
      }
    }

    // Find next bounce target
    const nextTarget: Monster | null =
      hop + 1 < totalHops
        ? findNextBounceTarget(world, tx, ty, s.bounceRange, visited)
        : null;

    // Evo Storm: 30% chance to fork 1 extra non-forking chain on each bounce
    if (hasEvoFork && nextTarget && world.rng.combat.chance(forkChance)) {
      const forkVisited = new Set<number>(visited);
      forkVisited.add(nextTarget.id);
      const forkTarget = findNextBounceTarget(world, tx, ty, s.bounceRange, forkVisited);
      if (forkTarget) {
        runChainFrom(
          world,
          inst,
          tx,
          ty,
          forkTarget,
          Math.max(1, totalHops - hop - 2),
          false,
          depth + 1,
          forkVisited,
        );
      }
    }

    curX = tx;
    curY = ty;
    curTarget = nextTarget;
  }

  if (inst.flags.has('chain.evoReturn')) {
    const target = firstTarget.alive
      ? firstTarget
      : findNearestTarget(world, curX, curY, true, 0, s.bounceRange);
    if (!target) return;
    const samePoint = curX === target.x && curY === target.y;
    arc?.segments.push({
      x1: samePoint ? startX : curX,
      y1: samePoint ? startY : curY,
      x2: target.x,
      y2: target.y,
      revealAt: 0.2,
    });
    world.events.emit('explosion', {
      x: target.x,
      y: target.y,
      r: 40,
      element: 'lightning',
      skillId: 'chain',
    });
    applyDamage(world, target, {
      skillId: 'chain',
      source: 'chain.return',
      element: 'lightning',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: false,
      coef: s.coef * CHAIN_EVO_RETURN.ratioMul,
      skillAmp: inst.skillAmp,
      condMul: hasHighVolt && target.paralyzeT > 0 ? paraMul : 1,
      depth: depth + 1,
    });
  }
}

export function castChain(world: World, inst: SkillInstance): boolean {
  const count = Math.max(1, Math.round(inst.stats.count));
  const range = SKILL_RANGES.chain.baseRange;
  const candidates: Monster[] = [];
  for (let i = 0; i < world.monsters.length; i++) {
    const m = world.monsters[i]!;
    if (isTargetable(world, m, true, range)) candidates.push(m);
  }
  if (candidates.length === 0) return false;

  const ox = world.layout.CAST_ORIGIN_X;
  const oy = world.layout.CAST_ORIGIN_Y;
  const remaining = candidates.slice();

  for (let i = 0; i < count; i++) {
    const pool = remaining.length > 0 ? remaining : candidates;
    const first = pickThreatWeightedMonster(world, pool) ?? candidates[i % candidates.length]!;
    const idx = remaining.indexOf(first);
    if (idx >= 0) remaining.splice(idx, 1);
    runChainFrom(world, inst, ox, oy, first, inst.stats.bounces, true, 0, new Set<number>());
  }
  return true;
}

/**
 * Sympathy Shock (交感电击): when any paralyzed monster takes damage, zap 1 random enemy
 * within 500 (0.3 coef, per-monster 0.5s internal CD, depth + 1).
 */
export function handleChainSympathyOnHit(
  world: World,
  target: Monster,
  ev: DamageEvent,
): void {
  if (target.paralyzeT <= 0 || target.sympathyCd > 0) return;
  const chainInst = world.getSkill('chain');
  if (!chainInst || !chainInst.flags.has('chain.sympathy')) return;

  const params = getTalentDef('chain', 'sympathy')?.params;
  const range = params?.sympRange ?? 500;
  const coef = params?.sympCoef ?? 0.3;
  const cd = params?.sympCd ?? 0.5;
  const range2 = range * range;

  // Reservoir sample 1 random other enemy within 500 (zero allocation)
  let chosen: Monster | null = null;
  let seen = 0;
  for (let i = 0; i < world.monsters.length; i++) {
    const m = world.monsters[i]!;
    if (!m.alive || m.id === target.id) continue;
    if (dist2(target.x, target.y, m.x, m.y) <= range2) {
      seen++;
      if (world.rng.combat.next() * seen < 1) {
        chosen = m;
      }
    }
  }
  if (!chosen) return;

  target.sympathyCd = cd;
  world.events.emit('lightning', {
    x1: target.x,
    y1: target.y,
    x2: chosen.x,
    y2: chosen.y,
    isSkyBolt: false,
  });

  applyDamage(world, chosen, {
    skillId: 'chain',
    source: 'chain.sympathy',
    element: 'lightning',
    delivery: 'instant',
    canHitAir: true,
    isDot: false,
    isPrimary: false,
    coef,
    skillAmp: chainInst.skillAmp,
    depth: (ev.depth ?? 0) + 1,
  });
}

/**
 * Thunder Resonance Gem (雷霆共鸣): triggers a base-stat Chain Lightning starting from
 * the thunder-struck target without requiring the player to own Chain Lightning (03 §15).
 */
export function triggerBaseChainFromTarget(
  world: World,
  startTarget: Monster,
  depth: number,
  coefMul = 1,
  source = 'gem.thunderResonance',
): void {
  const baseCoef = (CHAIN_SKILL.base.coef ?? 1.5) * coefMul;
  const maxBounces = CHAIN_SKILL.base.bounces ?? 4;
  const bounceRange = CHAIN_SKILL.base.bounceRange ?? 170;
  const paraDur = CHAIN_SKILL.base.paralyze ?? 0.3;

  const visited = new Set<number>();
  visited.add(startTarget.id);

  const arc = world.areas.length < SIM_LIMITS.maxAreas ? world.acquireArea() : null;
  if (arc) {
    arc.kind = 'chain_arc';
    arc.skillId = 'chain';
    arc.element = 'lightning';
    arc.x = startTarget.x;
    arc.y = startTarget.y;
    arc.duration = CHAIN_VISUAL_DUR;
    arc.evolved = false;
  }

  let curX = startTarget.x;
  let curY = startTarget.y;
  let curTarget: Monster | null = findNextBounceTarget(world, curX, curY, bounceRange, visited);
  if (!curTarget && startTarget.alive) {
    applyDamage(world, startTarget, {
      skillId: 'chain',
      source,
      element: 'lightning',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: false,
      coef: baseCoef,
      skillAmp: 1,
      depth,
    });
    return;
  }

  for (let hop = 0; hop < maxBounces && curTarget; hop++) {
    visited.add(curTarget.id);
    const tx: number = curTarget.x;
    const ty: number = curTarget.y;
    const hopCoef = baseCoef * Math.pow(HOP_DECAY, hop);

    if (arc) {
      arc.segments.push({
        x1: curX,
        y1: curY,
        x2: tx,
        y2: ty,
        revealAt: Math.min(0.16, hop * 0.032),
      });
    }

    const res = applyDamage(world, curTarget, {
      skillId: 'chain',
      source,
      element: 'lightning',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: false,
      coef: hopCoef,
      skillAmp: 1,
      depth,
    });
    if (res.hit && curTarget.alive && paraDur > 0) {
      applyHardCC(world, curTarget, 'paralyze', paraDur);
    }

    curX = tx;
    curY = ty;
    const next: Monster | null = findNextBounceTarget(world, curX, curY, bounceRange, visited);
    curTarget = next;
  }
}
