import { clamp, lerp } from '../../core/math';
import type { EnemyProjectileKind, MonsterId } from '../types';
import type { World } from '../World';
import { handleGemsOnWallHit } from './gemSystem';
import { isHardCCed } from './statusSystem';

function damageWall(world: World, rawDmg: number, sourceId?: MonsterId): void {
  const mitigated = rawDmg > 0 ? Math.max(1, Math.round(rawDmg * (1 - world.wall.armorPct))) : 0;
  const dmg = world.godMode ? 0 : mitigated;
  let hpLost = dmg;
  if (dmg > 0) {
    if (world.wall.shield > 0) {
      const absorbed = Math.min(world.wall.shield, dmg);
      world.wall.shield -= absorbed;
      hpLost = dmg - absorbed;
    }
    if (hpLost > 0) {
      hpLost = Math.min(world.wall.hp, hpLost);
      world.wall.hp -= hpLost;
      if (sourceId) {
        const totals = (world.stats.wallDamageByMonster ??= {});
        totals[sourceId] = (totals[sourceId] ?? 0) + hpLost;
      }
      world.stats.damageTaken += hpLost;
    }
  }
  world.wall.hitT = 0.22;

  const ratio = world.wall.max > 0 ? world.wall.hp / world.wall.max : 0;
  world.events.emit('wallHit', {
    damage: hpLost,
    hp: world.wall.hp,
    maxHp: world.wall.max,
    ratio,
  });

  if (world.wall.hp <= 0) {
    world.state = 'lost';
    world.events.emit('runEnd', { won: false, wave: world.wave.current, stars: 0 });
  } else if (dmg > 0) {
    handleGemsOnWallHit(world);
  }
}

export function spawnEnemyProjectile(
  world: World,
  kind: EnemyProjectileKind,
  fromX: number,
  fromY: number,
  flightTime: number,
  damage: number,
  sourceId?: MonsterId,
): void {
  const ep = world.acquireEnemyProjectile();
  ep.kind = kind;
  ep.sourceId = sourceId;
  ep.x = fromX;
  ep.y = fromY;
  ep.prevX = fromX;
  ep.prevY = fromY;
  ep.startX = fromX;
  ep.startY = fromY;
  ep.destX = fromX;
  ep.destY = world.layout.WALL_Y;
  ep.elapsed = 0;
  ep.flightTime = Math.max(0.15, flightTime);
  ep.damage = damage;
}

/**
 * Handles melee wall attacks, bomber wall self-destruct, ranged enemy shots,
 * and enemy projectile impact on the wall (02 §8).
 */
export function updateWallSystem(world: World, dt: number): void {
  if (world.wallThornsCd > 0) {
    world.wallThornsCd = Math.max(0, world.wallThornsCd - dt);
  }

  // 1. Advance flying enemy projectiles toward wall
  const eProjs = world.enemyProjectiles;
  for (let i = 0; i < eProjs.length; i++) {
    const ep = eProjs[i]!;
    if (!ep.alive) continue;
    ep.prevX = ep.x;
    ep.prevY = ep.y;
    ep.elapsed += dt;
    const t = clamp(ep.elapsed / ep.flightTime, 0, 1);
    ep.x = lerp(ep.startX, ep.destX, t);
    ep.y = lerp(ep.startY, ep.destY, t);
    if (ep.elapsed >= ep.flightTime - 1e-6) {
      ep.alive = false;
      damageWall(world, ep.damage, ep.sourceId);
      if (world.state !== 'playing') return;
    }
  }

  // 2. Monster wall contact / ranged firing
  const monsters = world.monsters;
  for (let i = 0; i < monsters.length; i++) {
    const m = monsters[i]!;
    if (!m.alive || !m.atWall) continue;
    if (isHardCCed(m)) continue;

    // Bomber self-destructs immediately upon touching the wall
    if (m.defId === 'bomber') {
      m.alive = false;
      world.events.emit('explosion', {
        x: m.x,
        y: world.layout.WALL_Y,
        r: 45,
        element: 'fire',
        skillId: 'fireball',
      });
      damageWall(world, m.wallDmg, m.defId);
      if (world.state !== 'playing') return;
      continue;
    }

    if (m.atkTimer <= 0) {
      m.atkTimer = m.atkInterval;
      m.lungeT = 0.22;

      if (m.range > 0 && m.rangedKind) {
        // Ranged monster shoots visible enemy projectile toward wall
        spawnEnemyProjectile(world, m.rangedKind, m.x, m.y, m.rangedFlightTime, m.wallDmg, m.defId);
      } else {
        damageWall(world, m.wallDmg, m.defId);
        if (world.state !== 'playing') return;
      }
    } else {
      m.atkTimer -= dt;
    }
  }
}
