import { clamp } from '../../core/math';
import { WAVE_BALANCE } from '../../data/balance';
import type { Monster, TargetingKind } from '../types';
import type { World } from '../World';

// Pre-allocated 48px density grid (12 x 17 covers 540 x 780 battlefield, 02 §6)
const DENS_CELL = 48;
const DENS_COLS = 12;
const DENS_ROWS = 17;
const densityWeights = new Float32Array(DENS_COLS * DENS_ROWS);
const densitySumX = new Float32Array(DENS_COLS * DENS_ROWS);
const densitySumY = new Float32Array(DENS_COLS * DENS_ROWS);
const colBuckets = new Float32Array(32);
const colSumX = new Float32Array(32);
const colMaxY = new Float32Array(32);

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
 * Urgency-adjusted targeting weight: monsters actively chewing on the wall or inside the
 * near-wall danger zone (<180px) receive a strong priority boost so AoE/column/random skills
 * defend the wall instead of ignoring close threats to chase distant spawns.
 */
export function threatWeight(world: World, m: Monster): number {
  const base = monsterWeight(m);
  const dist = world.layout.WALL_Y - m.y;
  if (m.atWall || dist <= 75) return base * 3.5;
  if (dist < 180) {
    const t = (180 - dist) / 105;
    return base * (1 + t * 1.4);
  }
  return base;
}

/**
 * Picks a weighted-random target from `candidates` favoring monsters closer to the wall
 * (wall-chewing 4x, near-wall <=180px 2x, mid/far 1x).
 */
export function pickThreatWeightedMonster(world: World, candidates: readonly Monster[]): Monster | null {
  const n = candidates.length;
  if (n === 0) return null;
  if (n === 1) return candidates[0]!;

  let totalW = 0;
  for (let i = 0; i < n; i++) {
    const m = candidates[i]!;
    const dist = world.layout.WALL_Y - m.y;
    totalW += m.atWall || dist <= 90 ? 4 : dist <= 180 ? 2 : 1;
  }

  let r = world.rng.combat.next() * totalW;
  for (let i = 0; i < n; i++) {
    const m = candidates[i]!;
    const dist = world.layout.WALL_Y - m.y;
    r -= m.atWall || dist <= 90 ? 4 : dist <= 180 ? 2 : 1;
    if (r <= 0) return m;
  }
  return candidates[n - 1]!;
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

/**
 * Densest cluster center using 48px grid 3x3 convolution (O(n + 204), zero allocation, 02 §6).
 */
export function findDensestPoint(
  world: World,
  canHitAir: boolean,
  maxDistFromWall = Number.POSITIVE_INFINITY,
): { x: number; y: number } | null {
  densityWeights.fill(0);
  densitySumX.fill(0);
  densitySumY.fill(0);

  const originY = world.layout.SPAWN_Y;
  const minY = world.layout.WALL_Y - maxDistFromWall;
  const list = world.monsters;
  let validCount = 0;

  for (let i = 0; i < list.length; i++) {
    const m = list[i]!;
    if (!isTargetable(world, m, canHitAir)) continue;
    if (m.y < minY) continue;
    validCount++;

    const col = clamp(Math.floor(m.x / DENS_CELL), 0, DENS_COLS - 1);
    const row = clamp(Math.floor((m.y - originY) / DENS_CELL), 0, DENS_ROWS - 1);
    const idx = row * DENS_COLS + col;
    const w = threatWeight(world, m);
    densityWeights[idx] = densityWeights[idx]! + w;
    densitySumX[idx] = densitySumX[idx]! + m.x * w;
    densitySumY[idx] = densitySumY[idx]! + m.y * w;
  }

  if (validCount === 0) return null;

  let bestScore = -1;
  let bestCol = 0;
  let bestRow = 0;

  for (let r = 0; r < DENS_ROWS; r++) {
    const r0 = r > 0 ? r - 1 : 0;
    const r1 = r < DENS_ROWS - 1 ? r + 1 : DENS_ROWS - 1;
    for (let c = 0; c < DENS_COLS; c++) {
      const c0 = c > 0 ? c - 1 : 0;
      const c1 = c < DENS_COLS - 1 ? c + 1 : DENS_COLS - 1;

      let score = 0;
      for (let rr = r0; rr <= r1; rr++) {
        const rowOff = rr * DENS_COLS;
        for (let cc = c0; cc <= c1; cc++) {
          score += densityWeights[rowOff + cc]!;
        }
      }
      // Slight tie-break preference for clusters closer to the wall (higher row)
      if (score > bestScore || (score === bestScore && score > 0 && r > bestRow)) {
        bestScore = score;
        bestCol = c;
        bestRow = r;
      }
    }
  }

  if (bestScore <= 0) return null;

  let totalW = 0;
  let sumX = 0;
  let sumY = 0;
  const r0 = Math.max(0, bestRow - 1);
  const r1 = Math.min(DENS_ROWS - 1, bestRow + 1);
  const c0 = Math.max(0, bestCol - 1);
  const c1 = Math.min(DENS_COLS - 1, bestCol + 1);
  for (let rr = r0; rr <= r1; rr++) {
    const rowOff = rr * DENS_COLS;
    for (let cc = c0; cc <= c1; cc++) {
      const idx = rowOff + cc;
      totalW += densityWeights[idx]!;
      sumX += densitySumX[idx]!;
      sumY += densitySumY[idx]!;
    }
  }

  if (totalW <= 0) return null;
  return { x: sumX / totalW, y: sumY / totalW };
}

/**
 * Column with highest monster weight (02 §6).
 */
export function findDensestColumnX(
  world: World,
  canHitAir: boolean,
  columnWidth: number,
  maxDistFromWall = Number.POSITIVE_INFINITY,
): number | null {
  const fieldW = world.layout.FIELD_RIGHT - world.layout.FIELD_LEFT;
  const bw = Math.max(24, columnWidth);
  const bins = clamp(Math.ceil(fieldW / bw), 1, colBuckets.length);
  for (let i = 0; i < bins; i++) {
    colBuckets[i] = 0;
    colSumX[i] = 0;
    colMaxY[i] = -1e9;
  }

  let found = false;
  const list = world.monsters;
  for (let i = 0; i < list.length; i++) {
    const m = list[i]!;
    if (!isTargetable(world, m, canHitAir, maxDistFromWall)) continue;
    found = true;
    const idx = clamp(Math.floor(((m.x - world.layout.FIELD_LEFT) / fieldW) * bins), 0, bins - 1);
    const w = threatWeight(world, m);
    colBuckets[idx] = colBuckets[idx]! + w;
    colSumX[idx] = colSumX[idx]! + m.x * w;
    if (m.y > colMaxY[idx]!) colMaxY[idx] = m.y;
  }
  if (!found) return null;

  let bestIdx = 0;
  let bestW = -1;
  let bestY = -1e9;
  for (let i = 0; i < bins; i++) {
    const w = colBuckets[i]!;
    const my = colMaxY[i]!;
    if (w > bestW || (w === bestW && w > 0 && my > bestY)) {
      bestW = w;
      bestY = my;
      bestIdx = i;
    }
  }
  return bestW > 0
    ? colSumX[bestIdx]! / bestW
    : world.layout.FIELD_LEFT + ((bestIdx + 0.5) / bins) * fieldW;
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
