import { SIM_LIMITS } from '../../config/quality';
import { triggerBaseChainFromTarget } from '../skills/behaviors/chain';
import { findDensestPoint } from '../skills/targeting';
import type { Area, DamageEvent, DamageResult, Monster } from '../types';
import type { World } from '../World';
import { applyDamage } from './damageSystem';
import { applyKnockback, applySlow } from './statusSystem';

const FROST_HEART_HITS = 36;
const FROST_STORM_DUR = 4.0;
const FROST_STORM_RADIUS = 110;
const FROST_STORM_TICK = 0.25;
const FROST_STORM_COEF = 0.4;
const FROST_STORM_SLOW = 0.5;

/**
 * Ticks a Frost Storm area spawned by the Frost Heart gem (03 §15).
 */
export function tickFrostStorm(world: World, area: Area): void {
  const hits = world.monsterGrid.queryCircle(area.x, area.y, area.r, world.scratchMonstersB, true);
  const len = hits.length;
  for (let i = 0; i < len; i++) {
    const m = hits[i]!;
    if (!m.alive) continue;
    const res = applyDamage(world, m, {
      skillId: 'ice',
      source: 'gem.frostStorm',
      element: 'ice',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: false,
      coef: area.coef,
      skillAmp: area.skillAmp,
      depth: area.depth,
    });
    if (res.hit && m.alive) {
      applySlow(world, m, area.slowPct, area.slowDur);
    }
  }
}

/**
 * Evaluates reactive Gem triggers on non-DoT damage hits:
 * - frost_heart: every 36 Ice hits spawns a 4s Frost Storm at densest cluster
 * - thunder_resonance: Thunder primary hit triggers a base Chain Lightning
 * - volt_cloak: Hurricane primary hit deals an extra 0.5 coef lightning shock
 */
export function handleGemsOnHit(
  world: World,
  target: Monster,
  ev: DamageEvent,
  res: DamageResult,
): void {
  if (!res.hit) return;
  const nextDepth = (ev.depth ?? 0) + 1;

  // 1. Frost Heart (冰风暴之心): every 36 Ice Shard hits -> summon Frost Storm
  if (
    world.hasGem('frost_heart') &&
    ev.skillId === 'ice' &&
    (ev.source === 'ice' || ev.source === 'ice.split')
  ) {
    world.iceHitCounter++;
    if (world.iceHitCounter >= FROST_HEART_HITS) {
      world.iceHitCounter -= FROST_HEART_HITS;
      if (world.areas.length < SIM_LIMITS.maxAreas) {
        const pt = findDensestPoint(world, true, FROST_STORM_RADIUS) ?? {
          x: target.x,
          y: target.y,
        };
        const storm = world.acquireArea();
        storm.kind = 'frost_storm';
        storm.skillId = 'ice';
        storm.element = 'ice';
        storm.x = pt.x;
        storm.y = pt.y;
        storm.r = FROST_STORM_RADIUS;
        storm.duration = FROST_STORM_DUR;
        storm.tickInterval = FROST_STORM_TICK;
        storm.tickAcc = FROST_STORM_TICK; // Immediate first pulse
        storm.coef = world.getGemValue('frost_heart', FROST_STORM_COEF);
        storm.skillAmp = ev.skillAmp ?? 1;
        storm.slowPct = FROST_STORM_SLOW;
        storm.slowDur = 2.0;
        storm.canHitAir = true;
        storm.depth = nextDepth;
      }
    }
  }

  // 2. Thunder Resonance (雷霆共鸣): Thunder primary strike triggers base Chain Lightning
  if (world.hasGem('thunder_resonance') && ev.skillId === 'thunder' && ev.isPrimary) {
    triggerBaseChainFromTarget(world, target, nextDepth, world.getGemValue('thunder_resonance', 1));
  }

  // 3. Volt Cloak (电风衣): Hurricane primary hit triggers lightning shock
  if (world.hasGem('volt_cloak') && ev.skillId === 'hurricane' && ev.isPrimary && target.alive) {
    world.events.emit('lightning', {
      x1: target.x,
      y1: target.y - 36,
      x2: target.x,
      y2: target.y,
      isSkyBolt: false,
    });
    applyDamage(world, target, {
      skillId: 'hurricane',
      source: 'gem.voltCloak',
      element: 'lightning',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: false,
      coef: world.getGemValue('volt_cloak', 0.5),
      skillAmp: ev.skillAmp ?? 1,
      depth: nextDepth,
    });
  }
}

/**
 * Evaluates on-kill Gem triggers:
 * - fortress (坚城): killing an Elite restores % max wall HP
 * - kill_haste (杀戮律动): every 12 kills reduces all active skill CDs
 */
export function handleGemsOnKill(world: World, dead: Monster): void {
  if (world.hasGem('fortress') && dead.rank === 'elite' && world.wall.hp > 0) {
    const heal = Math.max(1, Math.round(world.wall.max * world.getGemValue('fortress', 0.05)));
    world.wall.hp = Math.min(world.wall.max, world.wall.hp + heal);
    world.events.emit('heal', {
      targetId: -1,
      x: world.layout.W * 0.5,
      y: world.layout.WALL_Y - 10,
      amount: heal,
    });
  }

  if (world.hasGem('kill_haste')) {
    world.killHasteCounter++;
    if (world.killHasteCounter >= 12) {
      world.killHasteCounter -= 12;
      const reduce = world.getGemValue('kill_haste', 0.45);
      for (let i = 0; i < world.skills.length; i++) {
        const s = world.skills[i]!;
        if (!s.channeling && s.cdLeft > 0) {
          s.cdLeft = Math.max(0, s.cdLeft - reduce);
        }
      }
    }
  }
}

/**
 * Evaluates defensive Gem triggers when the wall takes a hit:
 * - wall_thorns (荆棘反震): 1.5s CD shockwave dealing physical damage & knockback to near-wall monsters
 * - emergency_nova (绝境霜环): once per run when wall drops below 50% HP, fires a free Frost Nova
 */
export function handleGemsOnWallHit(world: World): void {
  if (world.wall.hp <= 0) return;

  if (world.hasGem('wall_thorns') && world.wallThornsCd <= 0) {
    world.wallThornsCd = 1.5;
    const coef = world.getGemValue('wall_thorns', 1.2);
    const minY = world.layout.WALL_Y - 180;
    const list = world.monsters;
    for (let i = 0; i < list.length; i++) {
      const m = list[i]!;
      if (!m.alive || m.y < minY) continue;
      const res = applyDamage(world, m, {
        skillId: 'log',
        source: 'gem.wallThorns',
        element: 'physical',
        delivery: 'instant',
        canHitAir: true,
        isDot: false,
        isPrimary: false,
        coef,
        skillAmp: 1,
        depth: 1,
      });
      if (res.hit && m.alive) {
        applyKnockback(world, m, 65);
      }
    }
    world.events.emit('explosion', {
      x: world.layout.W * 0.5,
      y: world.layout.WALL_Y - 12,
      r: 140,
      element: 'physical',
      skillId: 'log',
    });
    world.events.emit('shake', { amount: 4 });
  }

  if (
    world.hasGem('emergency_nova') &&
    !world.emergencyNovaUsed &&
    world.wall.hp < world.wall.max * 0.5
  ) {
    world.emergencyNovaUsed = true;
    if (world.areas.length < SIM_LIMITS.maxAreas) {
      const a = world.acquireArea();
      a.kind = 'nova_ring';
      a.skillId = 'nova';
      a.element = 'ice';
      a.x = world.layout.NOVA_X;
      a.y = world.layout.NOVA_Y;
      a.r = 260;
      a.duration = 0.45;
      a.coef = 2.0;
      a.skillAmp = 1;
      a.canHitAir = false;
      a.slowPct = 0.4;
      a.slowDur = 4.0;
      a.freezeDur = world.getGemValue('emergency_nova', 2.5);
      a.evolved = false;
      a.flags = 0;
    }
    world.events.emit('shake', { amount: 5 });
  }
}
