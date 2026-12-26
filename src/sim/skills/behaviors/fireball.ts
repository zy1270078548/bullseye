import { angle } from '../../../core/math';
import { SKILL_RANGES } from '../../../data/skillRanges';
import { getTalentDef } from '../../../data/skills';
import type { SkillInstance } from '../SkillInstance';
import type { Monster } from '../../types';
import type { World } from '../../World';
import { applyDamage } from '../../systems/damageSystem';
import { applyBurn } from '../../systems/statusSystem';
import { findDensestPoint } from '../targeting';
import {
  PFLAG_FIREBALL_BLAZE,
  PFLAG_FIREBALL_PIERCE_EXPLODE,
  PFLAG_FIREBALL_SPARKS,
} from './missile';

const FIREBALL_RADIUS = 12;

export function castFireball(world: World, inst: SkillInstance): boolean {
  const s = inst.stats;
  // Snap directly onto the highest-value cluster anchor so direct hit (1.2) + blast (0.85) never whiffs empty air
  const dest = findDensestPoint(world, false, SKILL_RANGES.fireball.baseRange, s.explodeRadius, true);
  if (!dest) return false;
  const ox = world.layout.CAST_ORIGIN_X;
  const oy = world.layout.CAST_ORIGIN_Y;
  const dir = angle(ox, oy, dest.x, dest.y);

  const p = world.acquireProjectile();
  p.kind = 'fireball';
  p.skillId = 'fireball';
  p.source = 'fireball.direct';
  p.element = 'fire';
  p.delivery = 'projectile';
  p.canHitAir = false;
  p.isPrimary = true;
  p.depth = 0;

  p.x = ox;
  p.y = oy;
  p.prevX = ox;
  p.prevY = oy;
  p.speed = s.speed;
  p.angle = dir;
  p.vx = Math.cos(dir) * s.speed;
  p.vy = Math.sin(dir) * s.speed;
  p.r = FIREBALL_RADIUS * s.size;
  p.life = s.duration;
  p.maxLife = s.duration;

  p.coef = s.coef;
  p.skillAmp = inst.skillAmp;
  p.pierceLeft = Math.max(0, Math.round(s.pierce));
  p.destX = dest.x;
  p.destY = dest.y;
  const pierceExplode = inst.flags.has('fireball.pierceExplode');
  p.hasDest = !pierceExplode;
  p.explodeOnEveryHit = pierceExplode;

  p.explodeRadius = s.explodeRadius;
  p.explodeCoef = s.explodeCoef;
  p.explodeElement = 'fire';
  p.knockback = s.knockback;
  p.stunDur = s.stun;
  p.burnCoef = s.burnCoef;
  p.burnDur = s.burnDur;
  p.evolved = inst.evolved;

  let flags = 0;
  if (inst.flags.has('fireball.sparks')) flags |= PFLAG_FIREBALL_SPARKS;
  if (inst.flags.has('fireball.evoBlaze')) flags |= PFLAG_FIREBALL_BLAZE;
  if (pierceExplode) flags |= PFLAG_FIREBALL_PIERCE_EXPLODE;
  p.flags = flags;

  return true;
}

export function getFireballSparkParams(): { count: number; coef: number; range: number } {
  const params = getTalentDef('fireball', 'sparks')?.params;
  return {
    count: params?.sparkCount ?? 3,
    coef: params?.sparkCoef ?? 0.3,
    range: params?.sparkRange ?? 90,
  };
}

/**
 * Fireball talent `spread` (传火): burning monster death triggers an AoE fire blast & re-ignites neighbors.
 */
export function handleFireballSpreadOnKill(world: World, dead: Monster, depth: number): void {
  if (dead.burnT <= 0) return;
  const fb = world.getSkill('fireball');
  if (!fb || !fb.flags.has('fireball.spread')) return;

  const params = getTalentDef('fireball', 'spread')?.params;
  const radius = params?.spreadRadius ?? 50;
  const coef = params?.spreadCoef ?? 0.6;

  world.events.emit('explosion', {
    x: dead.x,
    y: dead.y,
    r: radius,
    element: 'fire',
    skillId: 'fireball',
  });

  const a = world.acquireArea();
  a.kind = 'explosion';
  a.skillId = 'fireball';
  a.element = 'fire';
  a.x = dead.x;
  a.y = dead.y;
  a.r = radius;
  a.duration = 0.28;
  a.canHitAir = false;

  const queryBuf: Monster[] = [];
  const targets = world.monsterGrid.queryCircle(dead.x, dead.y, radius, queryBuf, true);
  const snapLen = targets.length;
  if (snapLen === 0) return;

  const burnCoef = fb.stats.burnCoef > 0 ? fb.stats.burnCoef : dead.burnDps;
  const burnDur = fb.stats.burnDur > 0 ? fb.stats.burnDur : 6;

  const snap: Monster[] = [];
  for (let i = 0; i < snapLen; i++) {
    const m = targets[i]!;
    if (m.alive && !m.flying && m.id !== dead.id) snap.push(m);
  }

  for (let i = 0; i < snap.length; i++) {
    const m = snap[i]!;
    if (!m.alive) continue;
    const res = applyDamage(world, m, {
      skillId: 'fireball',
      source: 'fireball.spread',
      element: 'fire',
      delivery: 'instant',
      canHitAir: false,
      isDot: false,
      isPrimary: false,
      coef,
      skillAmp: fb.skillAmp,
      depth: depth + 1,
    });
    if (res.hit && m.alive && burnCoef > 0 && burnDur > 0) {
      applyBurn(world, m, burnCoef, burnDur, 'fireball', fb.skillAmp, 'fire');
    }
  }
}
