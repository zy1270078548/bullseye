import { SIM_LIMITS } from '../../../config/quality';
import { angle, clamp, TAU } from '../../../core/math';
import { getSkillEffectiveRange } from '../../../data/skillRanges';
import { NOVA_EVO_TUNDRA, NOVA_HEART } from '../../../data/skills/nova';
import { getTalentDef } from '../../../data/skills';
import type { SkillInstance } from '../SkillInstance';
import type { Area, Monster } from '../../types';
import type { World } from '../../World';
import { applyDamage } from '../../systems/damageSystem';
import { handleFrostThunderOnNovaHit } from '../../systems/fusionSystem';
import { applyHardCC, applySlow, applyVuln } from '../../systems/statusSystem';
import { findDensestPoint, findNearestTarget } from '../targeting';

export const AFLAG_NOVA_HEART = 1 << 6;
export const AFLAG_NOVA_EVO_ZERO = 1 << 7;

export const NOVA_Y_SCALE = 0.82;

export function novaRingRadius(a: Area): number {
  const eruptDur = Math.min(0.28, Math.max(0.12, a.duration * 0.42));
  return a.r * clamp(a.age / eruptDur, 0, 1);
}

export function castNova(world: World, inst: SkillInstance): boolean {
  const s = inst.stats;
  const maxRange = getSkillEffectiveRange(inst);
  const pt = findDensestPoint(world, false, maxRange, s.radius);
  if (!pt) {
    return false;
  }

  if (world.areas.length >= SIM_LIMITS.maxAreas) return false;

  const a = world.acquireArea();
  a.kind = 'nova_ring';
  a.skillId = 'nova';
  a.element = 'ice';
  a.x = pt.x;
  a.y = pt.y;
  a.r = s.radius;
  a.duration = Math.max(0.45, s.duration || 0.72);
  a.coef = s.coef;
  a.skillAmp = inst.skillAmp;
  a.canHitAir = false;
  a.slowPct = s.slowPct;
  a.slowDur = s.slowDur;
  a.freezeDur = s.freeze;
  a.evolved = inst.evolved;

  let flags = 0;
  if (inst.flags.has('nova.heart')) flags |= AFLAG_NOVA_HEART;
  if (inst.flags.has('nova.evoZero')) flags |= AFLAG_NOVA_EVO_ZERO;
  a.flags = flags;
  if (inst.flags.has('nova.evoTundra') && world.areas.length < SIM_LIMITS.maxAreas) {
    const ground = world.acquireArea();
    ground.kind = 'frost_ground';
    ground.skillId = 'nova';
    ground.element = 'ice';
    ground.x = a.x;
    ground.y = a.y;
    ground.r = a.r;
    ground.duration = NOVA_EVO_TUNDRA.groundDur;
    ground.tickInterval = 0.5;
    ground.coef = NOVA_EVO_TUNDRA.coef;
    ground.skillAmp = a.skillAmp;
    ground.slowPct = NOVA_EVO_TUNDRA.slow;
    ground.slowDur = 0.65;
    ground.canHitAir = false;
    ground.depth = 1;
  }
  return true;
}

/**
 * Erupting Ice Crystal Cluster: sweeps outward rapidly during the crystal eruption burst
 * (first 0.28s) and hits each ground monster once, with inner-spire core bonuses.
 */
export function updateNovaRing(world: World, a: Area): void {
  const curR = novaRingRadius(a);
  const zeroParams = getTalentDef('nova', 'evo_zero')?.params;
  const innerR = a.r * NOVA_HEART.innerRatio;
  const innerFreezeMul = zeroParams?.innerFreezeMul ?? 2;
  const zeroVuln = zeroParams?.vulnPct ?? 0.25;

  const hits = world.monsterGrid.queryCircle(a.x, a.y, curR, world.scratchMonstersB, true);
  const snap: Monster[] = [];
  for (let i = 0; i < hits.length; i++) {
    const m = hits[i]!;
    if (!m.alive || m.flying || a.hitIds.has(m.id)) continue;
    const dx = m.x - a.x;
    const dy = (m.y - a.y) / NOVA_Y_SCALE;
    const effDist = Math.hypot(dx, dy) - m.r;
    if (effDist <= curR) {
      a.hitIds.add(m.id);
      snap.push(m);
    }
  }

  for (let i = 0; i < snap.length; i++) {
    const m = snap[i]!;
    if (!m.alive) continue;
    const dx = m.x - a.x;
    const dy = (m.y - a.y) / NOVA_Y_SCALE;
    const ellipDist = Math.hypot(dx, dy);
    const inInner = ellipDist <= innerR;

    const condMul = (a.flags & AFLAG_NOVA_HEART) !== 0 && inInner ? NOVA_HEART.innerDmgMul : 1;
    const res = applyDamage(world, m, {
      skillId: 'nova',
      source: 'nova',
      element: 'ice',
      delivery: 'instant',
      canHitAir: false,
      isDot: false,
      isPrimary: true,
      coef: a.coef,
      skillAmp: a.skillAmp,
      condMul,
      depth: a.depth,
    });

    if (res.hit && m.alive) {
      if (a.slowPct > 0 && a.slowDur > 0) {
        applySlow(world, m, a.slowPct, a.slowDur);
      }
      if (a.freezeDur > 0) {
        const baseFreeze =
          (a.flags & AFLAG_NOVA_EVO_ZERO) !== 0 && inInner
            ? a.freezeDur * innerFreezeMul
            : a.freezeDur;
        const applied = applyHardCC(world, m, 'freeze', baseFreeze);
        if (applied > 0 && (a.flags & AFLAG_NOVA_EVO_ZERO) !== 0) {
          applyVuln(m, 'nova.evoZero', zeroVuln, applied);
        }
      }
      handleFrostThunderOnNovaHit(world, m, a);
    }
  }
}

/**
 * Biting Frost (刺骨寒霜): called inside statusSystem; frozen enemies take 1% maxHp/s
 * (Boss 0.3% maxHp/s) as ice DoT in 0.5s ticks.
 */
export function tickNovaBitingFrost(world: World, m: Monster, dt: number): void {
  if (!m.alive || m.freezeT <= 0) {
    m.frostbiteDotAcc = 0;
    return;
  }
  const nova = world.getSkill('nova');
  if (!nova || !nova.flags.has('nova.bite')) return;

  m.frostbiteDotAcc += dt;
  const tickSec = 0.5;
  while (m.frostbiteDotAcc >= tickSec - 1e-6 && m.alive) {
    m.frostbiteDotAcc = Math.max(0, m.frostbiteDotAcc - tickSec);
    const params = getTalentDef('nova', 'bite')?.params;
    const pctPerSec =
      m.rank === 'boss' ? (params?.bossPctPerSec ?? 0.003) : (params?.pctPerSec ?? 0.01);
    const rawDmg = m.maxHp * pctPerSec * tickSec;
    const coef = rawDmg / Math.max(1, world.player.atk);
    applyDamage(world, m, {
      skillId: 'nova',
      source: 'nova.bite',
      element: 'ice',
      delivery: 'instant',
      canHitAir: true,
      isDot: true,
      isPrimary: false,
      coef,
      skillAmp: 1,
      depth: 0,
    });
  }
}

/**
 * Ice Crystal Shatter (冰晶碎裂): when a frozen monster dies, spawns 2 small ice shards
 * (0.6 coef, pierce 1) aimed at nearby enemies.
 */
export function handleNovaCrystalOnKill(world: World, dead: Monster, depth: number): void {
  if (dead.freezeT <= 0) return;
  const nova = world.getSkill('nova');
  if (!nova || !nova.flags.has('nova.crystal')) return;

  const params = getTalentDef('nova', 'crystal')?.params;
  const shardCount = params?.shardCount ?? 2;
  const shardCoef = params?.shardCoef ?? 0.6;
  const shardPierce = params?.shardPierce ?? 1;
  const iceInst = world.getSkill('ice');
  const amp = iceInst ? iceInst.skillAmp : nova.skillAmp;

  let exclude = dead.id;
  for (let i = 0; i < shardCount; i++) {
    if (world.projectiles.length >= SIM_LIMITS.maxProjectiles) break;
    const next = findNearestTarget(world, dead.x, dead.y, true, exclude);
    if (next) exclude = next.id;
    const dir = next ? angle(dead.x, dead.y, next.x, next.y) : world.rng.combat.range(0, TAU);

    const p = world.acquireProjectile();
    p.kind = 'ice_split';
    p.skillId = 'nova';
    p.source = 'nova.crystal';
    p.element = 'ice';
    p.delivery = 'projectile';
    p.canHitAir = true;
    p.isPrimary = false;
    p.depth = depth + 1;
    p.x = dead.x;
    p.y = dead.y;
    p.prevX = dead.x;
    p.prevY = dead.y;
    p.speed = 620;
    p.angle = dir;
    p.vx = Math.cos(dir) * p.speed;
    p.vy = Math.sin(dir) * p.speed;
    p.r = 6;
    p.life = 1.1;
    p.maxLife = 1.1;
    p.coef = shardCoef;
    p.skillAmp = amp;
    p.pierceLeft = shardPierce;
    p.slowPct = 0.3;
    p.slowDur = 2.0;
    p.hitIds.add(dead.id);
  }
}
