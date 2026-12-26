import { SIM_LIMITS } from '../../../config/quality';
import { angle, DEG2RAD, TAU } from '../../../core/math';
import { SKILL_RANGES } from '../../../data/skillRanges';
import { HURRICANE_EVO_RECALL } from '../../../data/skills/hurricane';
import { getTalentDef } from '../../../data/skills';
import type { SkillInstance } from '../SkillInstance';
import type { Monster, Projectile } from '../../types';
import type { World } from '../../World';
import { applyDamage } from '../../systems/damageSystem';
import { applyHardCC, applyKnockback, applyPull, applySlow } from '../../systems/statusSystem';
import { isTargetable, isWallRedlineThreat, threatWeight } from '../targeting';
import { spawnTornadoAt } from './tornado';

export const PFLAG_HURRICANE_GATHER = 1 << 17;
export const PFLAG_HURRICANE_PIERCE = 1 << 18;
export const PFLAG_HURRICANE_VACUUM = 1 << 19;
export const PFLAG_HURRICANE_COLLAPSE = 1 << 20;
export const PFLAG_HURRICANE_TURBULENCE = 1 << 21;
export const PFLAG_HURRICANE_ASSAULT = 1 << 22;
export const PFLAG_HURRICANE_EVO_GALE = 1 << 23;
export const PFLAG_HURRICANE_GATHER_DONE = 1 << 24;

/**
 * Finds the piercing ray direction from (ox, oy) that skewers the maximum weighted enemies
 * within `maxRange` (ties prefer targets closer to the wall). Fixes both off-center near-wall
 * misses and multi-target alignment along the piercing path.
 */
function findBestHurricaneRayAngle(
  world: World,
  ox: number,
  oy: number,
  hitR: number,
  maxRange: number,
): number | null {
  const cands = world.scratchMonstersA;
  cands.length = 0;
  const list = world.monsters;
  for (let i = 0; i < list.length; i++) {
    const m = list[i]!;
    if (isTargetable(world, m, true, maxRange)) {
      cands.push(m);
    }
  }
  const n = cands.length;
  if (n === 0) return null;

  // Ensure near-wall & redline threats are always evaluated first even when >32 monsters exist
  let nearCount = 0;
  let anyRedline = false;
  const nearWallY = world.layout.WALL_Y - 220;
  for (let i = 0; i < n; i++) {
    const m = cands[i]!;
    if (isWallRedlineThreat(world, m)) anyRedline = true;
    if ((m.atWall && m.range <= 0) || m.y >= nearWallY) {
      if (i !== nearCount) {
        cands[i] = cands[nearCount]!;
        cands[nearCount] = m;
      }
      nearCount++;
    }
  }

  const sampleCap = Math.min(n, Math.max(32, nearCount));
  let bestScore = -1;
  let bestPerpErr = Infinity;
  let bestY = -1e9;
  let bestDir = -Math.PI * 0.5;

  for (let i = 0; i < sampleCap; i++) {
    const c = cands[i]!;
    if (anyRedline && !isWallRedlineThreat(world, c)) continue;
    const cx = c.defId === 'bat' ? c.baseX : c.x;
    const dx = cx - ox;
    const dy = c.y - oy;
    const len = Math.hypot(dx, dy);
    if (len < 1e-3) continue;
    const ux = dx / len;
    const uy = dy / len;

    let score = 0;
    let perpSum = 0;
    let sumX = 0;
    let sumY = 0;
    let hitsRedline = false;
    for (let j = 0; j < n; j++) {
      const m = cands[j]!;
      const mxPos = m.defId === 'bat' ? m.baseX : m.x;
      const mx = mxPos - ox;
      const my = m.y - oy;
      const proj = mx * ux + my * uy;
      if (proj < 0) continue;
      const perp = Math.abs(mx * -uy + my * ux);
      if (perp <= hitR + m.r) {
        if (isWallRedlineThreat(world, m)) hitsRedline = true;
        const w = threatWeight(world, m);
        score += w;
        perpSum += perp;
        sumX += mxPos * w;
        sumY += m.y * w;
      }
    }
    if (anyRedline && !hitsRedline) continue;

    if (
      score > bestScore ||
      (score === bestScore && perpSum < bestPerpErr - 1) ||
      (score === bestScore && Math.abs(perpSum - bestPerpErr) <= 1 && c.y > bestY)
    ) {
      bestScore = score;
      bestPerpErr = perpSum;
      bestY = c.y;
      const tx = score > 0 ? sumX / score : cx;
      const ty = score > 0 ? sumY / score : c.y;
      bestDir = angle(ox, oy, tx, ty);
    }
  }

  return bestDir;
}

export function castHurricane(world: World, inst: SkillInstance): boolean {
  const s = inst.stats;
  const ox = world.layout.CAST_ORIGIN_X;
  const oy = world.layout.CAST_ORIGIN_Y;
  const hitR = Math.max(46, s.width * 0.68);
  const dir = findBestHurricaneRayAngle(world, ox, oy, hitR, SKILL_RANGES.hurricane.baseRange);
  if (dir === null) return false;

  const p = world.acquireProjectile();
  p.kind = 'hurricane';
  p.startY = oy;
  p.skillId = 'hurricane';
  p.source = inst.flags.has('hurricane.evoRecall') ? 'hurricane.recall' : 'hurricane';
  p.element = 'wind';
  p.delivery = 'instant'; // Non-interceptable wind blade (02 §3 / 03 §13)
  p.canHitAir = true;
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
  p.width = s.width;
  p.r = Math.max(46, s.width * 0.68);
  p.life = 4.0;
  p.maxLife = 4.0;

  p.coef = s.coef;
  p.skillAmp = inst.skillAmp;
  p.knockback = s.knockback;
  p.slowPct = s.slowPct;
  p.slowDur = s.slowDur;
  p.stunDur = s.stun;
  p.evolved = inst.evolved;
  p.auxTimer = 0; // evo_gale side blade interval
  p.auxCount = 0; // turbulence spawned count (cap 6)

  let flags = 0;
  if (inst.flags.has('hurricane.gather')) flags |= PFLAG_HURRICANE_GATHER;
  if (inst.flags.has('hurricane.pierce')) flags |= PFLAG_HURRICANE_PIERCE;
  if (inst.flags.has('hurricane.vacuum')) flags |= PFLAG_HURRICANE_VACUUM;
  if (inst.flags.has('hurricane.collapse')) flags |= PFLAG_HURRICANE_COLLAPSE;
  if (inst.flags.has('hurricane.turbulence')) flags |= PFLAG_HURRICANE_TURBULENCE;
  if (inst.flags.has('hurricane.assault')) flags |= PFLAG_HURRICANE_ASSAULT;
  if (inst.flags.has('hurricane.evoGale')) flags |= PFLAG_HURRICANE_EVO_GALE;
  p.flags = flags;
  return true;
}

export function spawnMiniHurricane(
  world: World,
  parent: Projectile,
  x: number,
  y: number,
  dir: number,
  coef: number,
  width: number,
  excludeId = 0,
): void {
  if (world.projectiles.length >= SIM_LIMITS.maxProjectiles) return;
  const p = world.acquireProjectile();
  p.kind = 'hurricane_mini';
  p.skillId = 'hurricane';
  p.source = 'hurricane.mini';
  p.element = 'wind';
  p.delivery = 'instant';
  p.canHitAir = true;
  p.isPrimary = false;
  p.depth = parent.depth + 1;

  p.x = x;
  p.y = y;
  p.prevX = x;
  p.prevY = y;
  p.speed = parent.speed * 0.9;
  p.angle = dir;
  p.vx = Math.cos(dir) * p.speed;
  p.vy = Math.sin(dir) * p.speed;
  p.width = width;
  p.r = Math.max(26, width * 0.65);
  p.life = 1.6;
  p.maxLife = 1.6;
  p.coef = coef;
  p.skillAmp = parent.skillAmp;
  p.knockback = parent.knockback * 0.5;
  p.slowPct = parent.slowPct;
  p.slowDur = parent.slowDur;
  p.flags = parent.flags & PFLAG_HURRICANE_ASSAULT;
  if (excludeId > 0) p.hitIds.add(excludeId);
}

export function updateHurricaneProjectile(world: World, p: Projectile, dt: number): void {
  p.prevX = p.x;
  p.prevY = p.y;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.life -= dt;

  // Evo Gale: every 0.2s emit 1 side mini blade left & right (0.3 coef)
  if (p.kind === 'hurricane' && (p.flags & PFLAG_HURRICANE_EVO_GALE) !== 0) {
    const params = getTalentDef('hurricane', 'evo_gale')?.params;
    const interval = params?.sideInterval ?? 0.2;
    const sideCoef = params?.sideCoef ?? 0.3;
    p.auxTimer += dt;
    while (p.auxTimer >= interval - 1e-6) {
      p.auxTimer = Math.max(0, p.auxTimer - interval);
      spawnMiniHurricane(world, p, p.x, p.y, p.angle - 75 * DEG2RAD, sideCoef, 36);
      spawnMiniHurricane(world, p, p.x, p.y, p.angle + 75 * DEG2RAD, sideCoef, 36);
    }
  }

  // Snapshot query results BEFORE applyDamage so nested onHit/fusion queries never overwrite scratchMonstersA!
  const hits = world.monsterGrid.queryCircle(p.x, p.y, p.r, world.scratchMonstersA, true);
  const hitSnap: Monster[] = [];
  for (let i = 0; i < hits.length; i++) {
    const m = hits[i]!;
    if (m.alive && !p.hitIds.has(m.id)) {
      hitSnap.push(m);
    }
  }
  const eliteMul = getTalentDef('hurricane', 'assault')?.params?.eliteMul ?? 2;

  for (let i = 0; i < hitSnap.length; i++) {
    const m = hitSnap[i]!;
    if (!m.alive || p.hitIds.has(m.id)) continue;
    p.hitIds.add(m.id);

    const condMul =
      (p.flags & PFLAG_HURRICANE_ASSAULT) !== 0 && (m.rank === 'elite' || m.rank === 'boss')
        ? eliteMul
        : 1;

    const res = applyDamage(world, m, {
      skillId: 'hurricane',
      source: p.source,
      element: 'wind',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: p.isPrimary,
      coef: p.coef,
      skillAmp: p.skillAmp,
      condMul,
      depth: p.depth,
    });

    if (!res.hit) continue;

    if (m.alive) {
      if (p.knockback > 0) {
        const force =
          (p.flags & PFLAG_HURRICANE_PIERCE) !== 0 && m.rank === 'elite'
            ? p.knockback * 1.6
            : p.knockback;
        applyKnockback(world, m, force);
      }
      if (p.slowPct > 0 && p.slowDur > 0) {
        applySlow(world, m, p.slowPct, p.slowDur);
      }
    }

    if (p.kind !== 'hurricane') continue;

    // Storm Gather (风暴汇聚): spawn mini tornado on first enemy hit
    if (
      (p.flags & PFLAG_HURRICANE_GATHER) !== 0 &&
      (p.flags & PFLAG_HURRICANE_GATHER_DONE) === 0
    ) {
      p.flags |= PFLAG_HURRICANE_GATHER_DONE;
      const tornadoInst = world.getSkill('tornado');
      if (tornadoInst) {
        const params = getTalentDef('hurricane', 'gather')?.params;
        spawnTornadoAt(
          world,
          tornadoInst,
          m.x,
          m.y,
          params?.miniScale ?? 0.5,
          params?.miniDur ?? 2,
          true,
          false,
        );
      }
    }

    // Vacuum & Collapse
    if ((p.flags & PFLAG_HURRICANE_VACUUM) !== 0) {
      const vParams = getTalentDef('hurricane', 'vacuum')?.params;
      const vRad = vParams?.vacRadius ?? 60;
      const vCoef = vParams?.vacCoef ?? 0.5;
      const vPull = vParams?.vacPull ?? 220;
      const stun = (p.flags & PFLAG_HURRICANE_COLLAPSE) !== 0 ? p.stunDur : 0;

      const vHits = world.monsterGrid.queryCircle(m.x, m.y, vRad, world.scratchMonstersB, true);
      const snap: Monster[] = [];
      for (let k = 0; k < vHits.length; k++) {
        if (vHits[k]!.alive) snap.push(vHits[k]!);
      }
      for (let k = 0; k < snap.length; k++) {
        const nb = snap[k]!;
        if (!nb.alive) continue;
        applyPull(nb, m.x, m.y, vPull, false);
        const vr = applyDamage(world, nb, {
          skillId: 'hurricane',
          source: 'hurricane.vacuum',
          element: 'wind',
          delivery: 'instant',
          canHitAir: true,
          isDot: false,
          isPrimary: false,
          coef: vCoef,
          skillAmp: p.skillAmp,
          depth: p.depth + 1,
        });
        if (vr.hit && nb.alive && stun > 0) {
          applyHardCC(world, nb, 'stun', stun);
        }
      }
    }

    // Turbulence: spawn 1 random mini hurricane per hit (max 6 per cast)
    if ((p.flags & PFLAG_HURRICANE_TURBULENCE) !== 0) {
      const tParams = getTalentDef('hurricane', 'turbulence')?.params;
      const cap = tParams?.maxPerCast ?? 6;
      if (p.auxCount < cap) {
        p.auxCount++;
        const dir = world.rng.combat.range(0, TAU);
        spawnMiniHurricane(
          world,
          p,
          m.x,
          m.y,
          dir,
          tParams?.miniCoef ?? 0.4,
          tParams?.miniWidth ?? 40,
          m.id,
        );
      }
    }
  }

  if (p.source === 'hurricane.recall') {
    if (p.returnLeg) {
      if (p.y >= p.startY || p.life <= 0) p.alive = false;
    } else if (
      p.x <= world.layout.FIELD_LEFT ||
      p.x >= world.layout.FIELD_RIGHT ||
      p.y <= world.layout.SPAWN_Y
    ) {
      p.returnLeg = true;
      p.isPrimary = false;
      p.angle += Math.PI;
      p.vx *= -1;
      p.vy *= -1;
      p.life = p.maxLife;
      p.coef *= HURRICANE_EVO_RECALL.ratio;
      p.hitIds.clear();
    }
    return;
  }

  const outOfBounds =
    p.x < -80 ||
    p.x > world.layout.W + 80 ||
    p.y < world.layout.SPAWN_Y - 120 ||
    p.y > world.layout.H + 80;
  if (p.life <= 0 || outOfBounds) {
    p.alive = false;
  }
}
