import { clamp } from '../../core/math';
import { WAVE_BALANCE } from '../../data/balance';
import type { Monster, TargetingKind } from '../types';
import type { World } from '../World';

// Pre-allocated scratch arrays for zero-allocation exact monster-centered targeting
const candMonsters: Monster[] = [];
const nearBuf: Monster[] = [];

/**
 * Wall redline threshold (px from WALL_Y): whenever any targetable enemy physically enters
 * this emergency zone (or a melee enemy is chewing on the wall), AoE/column/random skills
 * pivot immediately to defend the wall instead of chasing distant spawns.
 * Note: Ranged enemies (archer at 260px, drake at 220px) stop far from the wall with
 * `m.atWall = true` to fire projectiles — they MUST NOT hijack near-wall redline defense!
 */
export const WALL_REDLINE_DIST = 130;

export function isMeleeAtWall(m: Monster): boolean {
  return m.atWall && m.range <= 0;
}

export function isWallRedlineThreat(world: World, m: Monster): boolean {
  return isMeleeAtWall(m) || world.layout.WALL_Y - m.y <= WALL_REDLINE_DIST;
}

export function isTargetable(
  world: World,
  m: Monster,
  canHitAir: boolean,
  maxDistFromWall = Number.POSITIVE_INFINITY,
): boolean {
  if (!m.alive) return false;
  if (m.flying && !canHitAir) return false;
  if (m.y < world.layout.SPAWN_Y + WAVE_BALANCE.targetableMarginBelowSpawn) return false;
  if (maxDistFromWall < Number.POSITIVE_INFINITY && m.y < world.layout.WALL_Y - maxDistFromWall) {
    return false;
  }
  return true;
}

function monsterWeight(m: Monster): number {
  if (m.rank === 'boss') return 5;
  if (m.rank === 'elite') return 3;
  return 1;
}

/**
 * Smooth monotonic proximity-adjusted weight: closer to the city wall always weighs more
 * (1.0x near spawn -> ~2.9x at 250px -> ~4.2x at 120px -> 5.5x-6.5x when melee-biting wall).
 * Ranged attackers stopped at 220-260px use their true distance instead of stealing 6.5x wall weight.
 */
export function threatWeight(world: World, m: Monster): number {
  const base = monsterWeight(m);
  const dist = Math.max(0, world.layout.WALL_Y - m.y);
  const depth = Math.max(1, world.layout.WALL_Y - world.layout.SPAWN_Y);
  const progress = clamp(1 - dist / depth, 0, 1);
  const distMul = 1 + 4.5 * Math.pow(progress, 2.2);
  return isMeleeAtWall(m) ? base * 6.5 : base * distMul;
}

/**
 * Picks a weighted-random target from `candidates`.
 * Layer 2 (Wall Redline): if any candidate is inside WALL_REDLINE_DIST (<=130px) or chewing
 * on the wall, selection locks exclusively onto redline threats (weighted by proximity).
 * Layer 1 (Open Field): otherwise weights all candidates along the smooth threatWeight curve.
 */
export function pickThreatWeightedMonster(world: World, candidates: readonly Monster[]): Monster | null {
  const n = candidates.length;
  if (n === 0) return null;
  if (n === 1) return candidates[0]!;

  let hasRedline = false;
  for (let i = 0; i < n; i++) {
    if (isWallRedlineThreat(world, candidates[i]!)) {
      hasRedline = true;
      break;
    }
  }

  let totalW = 0;
  for (let i = 0; i < n; i++) {
    const m = candidates[i]!;
    if (hasRedline && !isWallRedlineThreat(world, m)) continue;
    totalW += threatWeight(world, m);
  }
  if (totalW <= 0) return candidates[0]!;

  let r = world.rng.combat.next() * totalW;
  let lastValid: Monster = candidates[0]!;
  for (let i = 0; i < n; i++) {
    const m = candidates[i]!;
    if (hasRedline && !isWallRedlineThreat(world, m)) continue;
    lastValid = m;
    r -= threatWeight(world, m);
    if (r <= 0) return m;
  }
  return lastValid;
}

/**
 * Closest to wall (max y); tie-break lowest hp (02 §6).
 */
export function findThreatTarget(
  world: World,
  canHitAir: boolean,
  maxDistFromWall = Number.POSITIVE_INFINITY,
): Monster | null {
  let best: Monster | null = null;
  const list = world.monsters;
  for (let i = 0; i < list.length; i++) {
    const m = list[i]!;
    if (!isTargetable(world, m, canHitAir, maxDistFromWall)) continue;
    if (
      !best ||
      m.y > best.y + 0.5 ||
      (Math.abs(m.y - best.y) <= 0.5 && m.hp < best.hp)
    ) {
      best = m;
    }
  }
  return best;
}

/**
 * Top K threat targets into caller-provided `out` buffer (zero allocations).
 */
export function findTopThreatTargets(
  world: World,
  canHitAir: boolean,
  maxCount: number,
  out: Monster[],
  maxDistFromWall = Number.POSITIVE_INFINITY,
): Monster[] {
  out.length = 0;
  if (maxCount <= 0) return out;
  const list = world.monsters;

  for (let i = 0; i < list.length; i++) {
    const m = list[i]!;
    if (!isTargetable(world, m, canHitAir, maxDistFromWall)) continue;

    let pos = out.length;
    while (pos > 0) {
      const prev = out[pos - 1]!;
      const better =
        m.y > prev.y + 0.5 || (Math.abs(m.y - prev.y) <= 0.5 && m.hp < prev.hp);
      if (!better) break;
      pos--;
    }

    if (pos < maxCount) {
      if (out.length < maxCount) out.push(m);
      for (let k = out.length - 1; k > pos; k--) {
        out[k] = out[k - 1]!;
      }
      out[pos] = m;
    }
  }
  return out;
}

export interface DensestTargetResult {
  x: number;
  y: number;
  anchor: Monster;
}

/**
 * Exact monster-centered AoE cluster search (replaces coarse 144x144 grid averaging that aimed
 * into empty air between scattered monsters).
 * - Uses each skill's real `aoeRadius` via `world.monsterGrid.queryCircle` to score real coverage.
 * - Enforces WALL_REDLINE_DIST (130px): when any targetable monster is inside the redline, only
 *   redline anchors compete so wall-biters are NEVER ignored for distant spawns.
 * - When `snapToMonster` is true (e.g. Fireball with direct-hit damage), returns the winning
 *   anchor monster's exact coordinates (100% direct hit + max splash).
 * - Otherwise returns a tight weighted centroid within `aoeRadius * 0.65` of the anchor so the
 *   anchor is guaranteed inside the core AoE while still centering over dense micro-clusters.
 */
export function findDensestPoint(
  world: World,
  canHitAir: boolean,
  maxDistFromWall = Number.POSITIVE_INFINITY,
  aoeRadius = 70,
  snapToMonster = false,
): DensestTargetResult | null {
  candMonsters.length = 0;
  const list = world.monsters;
  let hasRedline = false;

  for (let i = 0; i < list.length; i++) {
    const m = list[i]!;
    if (!isTargetable(world, m, canHitAir, maxDistFromWall)) continue;
    candMonsters.push(m);
    if (isWallRedlineThreat(world, m)) hasRedline = true;
  }
  const n = candMonsters.length;
  if (n === 0) return null;

  // Partition eligible anchors to front: redline threats first if active, else closest-to-wall
  let anchorCount = 0;
  if (hasRedline) {
    for (let i = 0; i < n; i++) {
      const m = candMonsters[i]!;
      if (isWallRedlineThreat(world, m)) {
        if (i !== anchorCount) {
          candMonsters[i] = candMonsters[anchorCount]!;
          candMonsters[anchorCount] = m;
        }
        anchorCount++;
      }
    }
  } else {
    anchorCount = n;
    // Cap evaluation on huge stress waves while keeping highest-y (closest) monsters sampled
    if (anchorCount > 48) {
      // Partial selection of top 48 closest to wall (zero allocation)
      for (let i = 0; i < 48; i++) {
        let bestI = i;
        let bestY = candMonsters[i]!.y;
        for (let j = i + 1; j < n; j++) {
          if (candMonsters[j]!.y > bestY) {
            bestY = candMonsters[j]!.y;
            bestI = j;
          }
        }
        if (bestI !== i) {
          const tmp = candMonsters[i]!;
          candMonsters[i] = candMonsters[bestI]!;
          candMonsters[bestI] = tmp;
        }
      }
      anchorCount = 48;
    }
  }

  const queryR = Math.max(24, aoeRadius);
  let bestAnchor: Monster | null = null;
  let bestScore = -1;
  let bestOwnW = -1;
  let bestY = -1e9;

  for (let i = 0; i < anchorCount; i++) {
    const c = candMonsters[i]!;
    const hits = world.monsterGrid.queryCircle(c.x, c.y, queryR, nearBuf, true);
    let score = 0;
    for (let j = 0; j < hits.length; j++) {
      const m = hits[j]!;
      if (!isTargetable(world, m, canHitAir, maxDistFromWall)) continue;
      score += threatWeight(world, m);
    }
    const ownW = threatWeight(world, c);
    if (
      score > bestScore + 1e-4 ||
      (Math.abs(score - bestScore) <= 1e-4 &&
        (ownW > bestOwnW + 1e-4 || (Math.abs(ownW - bestOwnW) <= 1e-4 && c.y > bestY + 0.5)))
    ) {
      bestScore = score;
      bestOwnW = ownW;
      bestY = c.y;
      bestAnchor = c;
    }
  }

  if (!bestAnchor) return null;
  if (snapToMonster) {
    return { x: bestAnchor.x, y: bestAnchor.y, anchor: bestAnchor };
  }

  // Tight centroid strictly within aoeRadius * 0.65 of bestAnchor so anchor is never left out
  const tightR = Math.max(16, queryR * 0.65);
  const tightR2 = tightR * tightR;
  const hits = world.monsterGrid.queryCircle(bestAnchor.x, bestAnchor.y, tightR, nearBuf, true);
  let totalW = 0;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < hits.length; i++) {
    const m = hits[i]!;
    if (!isTargetable(world, m, canHitAir, maxDistFromWall)) continue;
    const dx = m.x - bestAnchor.x;
    const dy = m.y - bestAnchor.y;
    if (dx * dx + dy * dy > tightR2) continue;
    const w = threatWeight(world, m);
    totalW += w;
    sumX += m.x * w;
    sumY += m.y * w;
  }

  if (totalW <= 0) {
    return { x: bestAnchor.x, y: bestAnchor.y, anchor: bestAnchor };
  }
  return { x: sumX / totalW, y: sumY / totalW, anchor: bestAnchor };
}

/**
 * Exact monster-centered column search (eliminates rigid-bin splitting and empty-middle averaging).
 * Tests vertical columns centered on real monsters using the skill's true `columnWidth`.
 * When any targetable enemy is inside WALL_REDLINE_DIST (130px), only columns intersecting at least
 * one redline threat can win, while still maximizing total full-column threat weight!
 */
export function findDensestColumnX(
  world: World,
  canHitAir: boolean,
  columnWidth: number,
  maxDistFromWall = Number.POSITIVE_INFINITY,
): number | null {
  candMonsters.length = 0;
  const list = world.monsters;
  let anyRedline = false;

  for (let i = 0; i < list.length; i++) {
    const m = list[i]!;
    if (!isTargetable(world, m, canHitAir, maxDistFromWall)) continue;
    candMonsters.push(m);
    if (isWallRedlineThreat(world, m)) anyRedline = true;
  }
  const n = candMonsters.length;
  if (n === 0) return null;

  let anchorCount = 0;
  if (anyRedline) {
    for (let i = 0; i < n; i++) {
      const m = candMonsters[i]!;
      if (isWallRedlineThreat(world, m)) {
        if (i !== anchorCount) {
          candMonsters[i] = candMonsters[anchorCount]!;
          candMonsters[anchorCount] = m;
        }
        anchorCount++;
      }
    }
  } else {
    anchorCount = n;
    if (anchorCount > 48) {
      for (let i = 0; i < 48; i++) {
        let bestI = i;
        let bestY = candMonsters[i]!.y;
        for (let j = i + 1; j < n; j++) {
          if (candMonsters[j]!.y > bestY) {
            bestY = candMonsters[j]!.y;
            bestI = j;
          }
        }
        if (bestI !== i) {
          const tmp = candMonsters[i]!;
          candMonsters[i] = candMonsters[bestI]!;
          candMonsters[bestI] = tmp;
        }
      }
      anchorCount = 48;
    }
  }

  const halfW = Math.max(12, columnWidth * 0.5);
  let bestX = candMonsters[0]!.x;
  let bestScore = -1;
  let bestMaxY = -1e9;
  let bestOwnW = -1;

  for (let i = 0; i < anchorCount; i++) {
    const c = candMonsters[i]!;
    const cx = c.x;
    let score = 0;
    let maxY = -1e9;
    let hitsRedline = false;

    for (let j = 0; j < n; j++) {
      const m = candMonsters[j]!;
      if (Math.abs(m.x - cx) <= halfW + m.r) {
        score += threatWeight(world, m);
        if (m.y > maxY) maxY = m.y;
        if (isWallRedlineThreat(world, m)) hitsRedline = true;
      }
    }
    if (anyRedline && !hitsRedline) continue;

    const ownW = threatWeight(world, c);
    if (
      score > bestScore + 1e-4 ||
      (Math.abs(score - bestScore) <= 1e-4 &&
        (ownW > bestOwnW + 1e-4 || (Math.abs(ownW - bestOwnW) <= 1e-4 && maxY > bestMaxY + 0.5)))
    ) {
      bestScore = score;
      bestMaxY = maxY;
      bestOwnW = ownW;
      bestX = cx;
    }
  }

  return bestX;
}

export function findRandomTarget(
  world: World,
  canHitAir: boolean,
  excludeId = 0,
  maxDistFromWall = Number.POSITIVE_INFINITY,
): Monster | null {
  let chosen: Monster | null = null;
  let count = 0;
  const list = world.monsters;
  for (let i = 0; i < list.length; i++) {
    const m = list[i]!;
    if (!isTargetable(world, m, canHitAir, maxDistFromWall)) continue;
    if (m.id === excludeId) continue;
    count++;
    if (world.rng.combat.next() * count < 1) {
      chosen = m;
    }
  }
  return chosen;
}

export function findEliteTarget(
  world: World,
  canHitAir: boolean,
  maxDistFromWall = Number.POSITIVE_INFINITY,
): Monster | null {
  let best: Monster | null = null;
  let bestPriority = -1;
  const list = world.monsters;
  for (let i = 0; i < list.length; i++) {
    const m = list[i]!;
    if (!isTargetable(world, m, canHitAir, maxDistFromWall)) continue;
    const prio = m.rank === 'boss' ? 2 : m.rank === 'elite' ? 1 : 0;
    if (
      prio > bestPriority ||
      (prio === bestPriority && (!best || m.y > best.y))
    ) {
      bestPriority = prio;
      best = m;
    }
  }
  return best;
}

export function findNearestTarget(
  world: World,
  x: number,
  y: number,
  canHitAir: boolean,
  excludeId = 0,
  maxRadius = Number.POSITIVE_INFINITY,
): Monster | null {
  let best: Monster | null = null;
  let bestD2 = maxRadius * maxRadius;
  const list = world.monsters;
  for (let i = 0; i < list.length; i++) {
    const m = list[i]!;
    if (!isTargetable(world, m, canHitAir)) continue;
    if (m.id === excludeId) continue;
    const dx = m.x - x;
    const dy = m.y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = m;
    }
  }
  return best;
}

export function hasValidTargetForKind(
  world: World,
  kind: TargetingKind,
  canHitAir: boolean,
  nearRadius = 200,
): boolean {
  const list = world.monsters;
  if (kind === 'nearWall') {
    const cx = world.layout.NOVA_X;
    const cy = world.layout.NOVA_Y;
    const r2 = nearRadius * nearRadius;
    for (let i = 0; i < list.length; i++) {
      const m = list[i]!;
      if (!isTargetable(world, m, canHitAir)) continue;
      const dx = m.x - cx;
      const dy = (m.y - cy) / 0.75;
      if (dx * dx + dy * dy <= r2) return true;
    }
    return false;
  }

  for (let i = 0; i < list.length; i++) {
    if (isTargetable(world, list[i]!, canHitAir)) return true;
  }
  return false;
}
