import { clamp, TAU } from '../../core/math';
import { STATUS_BALANCE, WAVE_BALANCE } from '../../data/balance';
import type { World } from '../World';
import { isHardCCed } from './statusSystem';

const BAT_SWAY_AMP = 60;
const BAT_SWAY_PERIOD = 2.4;
const ENRAGE_SPEED_MUL = 1.5;

/**
 * Advances monster forward walk, flying sine sway, knockback damping, pull forces,
 * soft ground separation, and wall lining. Rebuilds `world.monsterGrid` cleanly.
 */
export function updateMovementSystem(world: World, dt: number): void {
  const monsters = world.monsters;
  const layout = world.layout;

  // 1. Primary locomotion, sway, knockback, pull
  for (let i = 0; i < monsters.length; i++) {
    const m = monsters[i]!;
    if (!m.alive) continue;

    m.prevX = m.x;
    m.prevY = m.y;
    m.age += dt;

    const stopY =
      m.range > 0
        ? layout.WALL_Y - m.range
        : layout.WALL_Y - m.r * WAVE_BALANCE.wallStopRadiusFactor;

    const hardCC = isHardCCed(m);

    if (!hardCC && m.chargeT <= 0) {
      const slowMul = Math.max(0.1, 1 - m.slowPct);
      const enrageMul = m.enraged && m.defId === 'red' ? ENRAGE_SPEED_MUL : 1;
      const moveSpeed = m.baseSpeed * slowMul * enrageMul * m.speedAuraMul;
      if (m.y < stopY) {
        m.y = Math.min(stopY, m.y + moveSpeed * dt);
      }

      // Flying bat sine sway (04 §2: amp 60, period 2.4s)
      if (m.defId === 'bat') {
        const targetX = m.baseX + Math.sin(m.age * (TAU / BAT_SWAY_PERIOD) + m.phase) * BAT_SWAY_AMP;
        m.x = clamp(targetX, layout.FIELD_LEFT + m.r * 0.5, layout.FIELD_RIGHT - m.r * 0.5);
      }
    }

    // Knockback impulse + linear damping (600/s^2), never pushed above SPAWN_Y
    if (m.kbVy !== 0) {
      m.y += m.kbVy * dt;
      if (m.y < layout.SPAWN_Y) {
        m.y = layout.SPAWN_Y;
        if (m.kbVy < 0) m.kbVy = 0;
      }
      const damp = STATUS_BALANCE.knockbackDamping * dt;
      if (m.kbVy < 0) {
        m.kbVy = Math.min(0, m.kbVy + damp);
      } else {
        m.kbVy = Math.max(0, m.kbVy - damp);
      }
    }

    // Pull velocity (applied per tick, cleared after integrating so continuous pullers drive it)
    if (m.pullVx !== 0 || m.pullVy !== 0) {
      m.x += m.pullVx * dt;
      m.y += m.pullVy * dt;
      m.pullVx = 0;
      m.pullVy = 0;
    }

    if (m.y > stopY) m.y = stopY;
    m.atWall = m.y >= stopY - 1.5;
  }

  // 2. Soft ground-to-ground separation via spatial hash (zero allocations)
  world.monsterGrid.rebuild(monsters);
  const neighbors = world.scratchMonstersA;
  const sepFactor = STATUS_BALANCE.separationRadiusFactor;
  const sepStrength = STATUS_BALANCE.separationStrength;

  for (let i = 0; i < monsters.length; i++) {
    const a = monsters[i]!;
    if (!a.alive || a.flying) continue;

    world.monsterGrid.queryCircle(a.x, a.y, a.r * 2.1, neighbors, true);
    for (let j = 0; j < neighbors.length; j++) {
      const b = neighbors[j]!;
      if (!b.alive || b.flying || b.id <= a.id) continue;

      const minDist = (a.r + b.r) * sepFactor;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minDist * minDist) continue;

      let nx: number;
      let ny: number;
      let overlap: number;
      if (d2 < 1e-4) {
        nx = (a.id & 1) === 0 ? 1 : -1;
        ny = 0;
        overlap = minDist;
      } else {
        const d = Math.sqrt(d2);
        nx = dx / d;
        ny = dy / d;
        overlap = minDist - d;
      }

      const push = overlap * sepStrength * 0.5;
      if (a.atWall && b.atWall) {
        // Queue laterally along the wall face
        const signX = nx >= 0 ? 1 : -1;
        a.x -= signX * push;
        b.x += signX * push;
      } else if (a.atWall) {
        // Monster behind spreads laterally around monster at wall
        const signX = nx >= 0 ? 1 : -1;
        b.x += signX * push * 1.4;
        b.y += ny * push * 0.4;
      } else if (b.atWall) {
        const signX = nx >= 0 ? 1 : -1;
        a.x -= signX * push * 1.4;
        a.y -= ny * push * 0.4;
      } else {
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }

  // 3. Final bounds clamp + fresh spatial hash for downstream skill/projectile/area systems
  for (let i = 0; i < monsters.length; i++) {
    const m = monsters[i]!;
    if (!m.alive) continue;

    const minX = layout.FIELD_LEFT + m.r * 0.4;
    const maxX = layout.FIELD_RIGHT - m.r * 0.4;
    m.x = clamp(m.x, minX, maxX);

    const stopY =
      m.range > 0
        ? layout.WALL_Y - m.range
        : layout.WALL_Y - m.r * WAVE_BALANCE.wallStopRadiusFactor;
    if (m.y > stopY) m.y = stopY;
    m.atWall = m.y >= stopY - 1.5;
  }

  world.monsterGrid.rebuild(monsters);
}
