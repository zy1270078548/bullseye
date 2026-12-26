import { SIM_LIMITS } from '../../../config/quality';
import { clamp } from '../../../core/math';
import { SKILL_RANGES } from '../../../data/skillRanges';
import { BALL_EVO_WEB } from '../../../data/skills/ball';
import { getTalentDef } from '../../../data/skills';
import type { SkillInstance } from '../SkillInstance';
import type { Area, Monster } from '../../types';
import type { World } from '../../World';
import { applyDamage } from '../../systems/damageSystem';
import { applyHardCC, applyPull } from '../../systems/statusSystem';
import { findDensestPoint, isTargetable, threatWeight } from '../targeting';

export const AFLAG_BALL_WEB = 1 << 20;
export const AFLAG_BALL_PULL = 1 << 13;
export const AFLAG_BALL_HIGH_VOLT = 1 << 14;
export const AFLAG_BALL_SPLIT = 1 << 15;
export const AFLAG_BALL_STRIKE = 1 << 16;
export const AFLAG_BALL_EVO_SINGULARITY = 1 << 17;
export const AFLAG_BALL_IS_SPLIT = 1 << 18;
export const AFLAG_BALL_HAS_SPLIT = 1 << 19;

const WALL_PAD_X = 32;
const WALL_PAD_TOP = 38;
const WALL_PAD_BOT = 32;

export function spawnBallLightningAt(
  world: World,
  inst: SkillInstance,
  x: number,
  y: number,
  angle: number,
  scale = 1,
  durOverride?: number,
  isSplitChild = false,
  depth = 0,
): Area | null {
  if (world.areas.length >= SIM_LIMITS.maxAreas) return null;
  const s = inst.stats;
  const a = world.acquireArea();
  a.kind = 'ball_lightning';
  a.skillId = 'ball';
  a.element = 'lightning';
  a.x = clamp(x, world.layout.FIELD_LEFT + WALL_PAD_X, world.layout.FIELD_RIGHT - WALL_PAD_X);
  a.y = clamp(y, world.layout.SPAWN_Y + WALL_PAD_TOP, world.layout.WALL_Y - WALL_PAD_BOT);

  const speed = Math.max(80, s.moveSpeed || 215);
  a.vx = Math.cos(angle) * speed;
  a.vy = Math.sin(angle) * speed;
  a.r = Math.max(44, s.radius * scale);
  a.width = Math.max(0.75, (s.size || 1) * scale); // visual size scale multiplier
  a.duration = Math.max(0.8, durOverride ?? s.duration);
  a.tickInterval = Math.max(0.14, s.tick || 0.25);
  a.tickAcc = a.tickInterval * 0.85; // rapid initial discharge right after appearing
  a.coef = s.coef * (isSplitChild ? 0.82 : 1);
  a.skillAmp = inst.skillAmp;
  a.canHitAir = true;
  a.depth = depth;
  a.paralyzeDur = s.paralyze;
  a.pullRadius = s.pullRadius > 0 ? s.pullRadius * scale : 0;
  a.pullForce = s.pullForce;
  a.auxTimer = 0; // wall-bounce flash pulse timer
  a.evolved = inst.evolved;

  let flags = 0;
  if (inst.flags.has('ball.pull')) flags |= AFLAG_BALL_PULL;
  if (inst.flags.has('ball.highVolt')) flags |= AFLAG_BALL_HIGH_VOLT;
  if (inst.flags.has('ball.split')) flags |= AFLAG_BALL_SPLIT;
  if (inst.flags.has('ball.strike')) flags |= AFLAG_BALL_STRIKE;
  if (inst.flags.has('ball.evoSingularity')) flags |= AFLAG_BALL_EVO_SINGULARITY;
  if (inst.flags.has('ball.evoWeb')) flags |= AFLAG_BALL_WEB;
  if (isSplitChild) {
    flags |= AFLAG_BALL_IS_SPLIT | AFLAG_BALL_HAS_SPLIT;
  }
  a.flags = flags;
  return a;
}

export function spawnSingularityAt(
  world: World,
  x: number,
  y: number,
  skillAmp: number,
  scale = 1,
  depth = 1,
): Area | null {
  if (world.areas.length >= SIM_LIMITS.maxAreas) return null;
  const params = getTalentDef('ball', 'evo_singularity')?.params;
  const holeDur = (params?.holeDur ?? 1.8) * (scale < 1 ? 0.65 : 1);
  const holeRadius = (params?.holeRadius ?? 148) * scale;
  const holePullForce = (params?.holePullForce ?? 295) * (scale < 1 ? 0.82 : 1);
  const holeTickCoef = (params?.holeTickCoef ?? 0.45) * (scale < 1 ? 0.75 : 1);
  const blastCoef = (params?.blastCoef ?? 2.6) * (scale < 1 ? 0.65 : 1);
  const blastStun = (params?.blastStun ?? 0.8) * (scale < 1 ? 0.75 : 1);

  const hole = world.acquireArea();
  hole.kind = 'singularity';
  hole.skillId = 'ball';
  hole.element = 'lightning';
  hole.x = clamp(x, world.layout.FIELD_LEFT + 36, world.layout.FIELD_RIGHT - 36);
  hole.y = clamp(y, world.layout.SPAWN_Y + 42, world.layout.WALL_Y - 36);
  hole.r = holeRadius;
  hole.pullRadius = holeRadius * 1.18;
  hole.pullForce = holePullForce;
  hole.duration = holeDur;
  hole.tickInterval = 0.3;
  hole.tickAcc = 0.2;
  hole.coef = holeTickCoef;
  hole.explodeCoef = blastCoef;
  hole.stunDur = blastStun;
  hole.skillAmp = skillAmp;
  hole.canHitAir = true;
  hole.evolved = true;
  hole.depth = depth;
  return hole;
}

/**
 * Picks a high-value monster target for Ball Lightning to ricochet toward on a wall bounce
 * (or initial launch) while preserving crisp DVD-screensaver straight-line diagonal flight!
 */
function pickRicochetTarget(
  world: World,
  fromX: number,
  fromY: number,
  reqVxSign: number,
  reqVySign: number,
): Monster | null {
  const list = world.monsters;
  let best: Monster | null = null;
  let bestScore = -1;

  for (let i = 0; i < list.length; i++) {
    const m = list[i]!;
    if (!isTargetable(world, m, true)) continue;
    const dx = m.x - fromX;
    const dy = m.y - fromY;
    const d = Math.hypot(dx, dy);
    if (d < 45) continue;
    // Must lie on the inward side of whichever wall(s) we just bounced off
    if (reqVxSign !== 0 && dx * reqVxSign <= 12) continue;
    if (reqVySign !== 0 && dy * reqVySign <= 12) continue;

    // Favor closer threats & monsters nearer the wall so ricochets cut back through active waves
    const score = threatWeight(world, m) / (1 + d / 260);
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

export function castBallLightning(world: World, inst: SkillInstance): boolean {
  const dest = findDensestPoint(world, true, SKILL_RANGES.ball.baseRange, inst.stats.radius);
  if (!dest) return false;

  const count = Math.max(1, Math.round(inst.stats.count));
  const centerX = world.layout.W * 0.5;
  const baseSide = dest.x >= centerX ? -1 : 1;

  let spawned = 0;
  for (let i = 0; i < count; i++) {
    const offX = count > 1 ? (i - (count - 1) * 0.5) * 68 : 0;
    const sx = dest.x + offX;
    const sy = dest.y;

    let angle: number;
    const second = i === 0 ? pickRicochetTarget(world, sx, sy, 0, 0) : null;
    if (second) {
      angle = Math.atan2(second.y - sy, second.x - sx);
    } else {
      const dirSign = count > 1 ? (i % 2 === 0 ? -1 : 1) : baseSide;
      const tilt = world.rng.combat.range(0.62, 0.96); // ~35°–55° crisp DVD diagonal
      angle = -Math.PI * 0.5 + dirSign * tilt;
    }

    if (spawnBallLightningAt(world, inst, sx, sy, angle, 1, undefined, false, 0)) {
      spawned++;
    }
  }
  if (spawned === 0) return false;

  // Defer cooldown until all spawned balls, splits, and singularity collapses finish!
  inst.channeling = true;
  return true;
}

function maybeFinishBallChannel(world: World): void {
  for (let i = 0; i < world.areas.length; i++) {
    const ar = world.areas[i]!;
    if (ar.alive && (ar.kind === 'ball_lightning' || ar.kind === 'singularity')) {
      return;
    }
  }
  const inst = world.getSkill('ball');
  if (inst && inst.channeling) {
    inst.channeling = false;
    inst.cdLeft = inst.finalCd;
  }
}

function triggerBallSkyStrike(world: World, a: Area, target: Monster): void {
  const params = getTalentDef('ball', 'strike')?.params;
  const strikeCoef = params?.strikeCoef ?? 1.1;
  const strikePara = params?.strikePara ?? 0.3;

  world.events.emit('lightning', {
    x1: target.x,
    y1: world.layout.SPAWN_Y - 40,
    x2: target.x,
    y2: target.y,
    isSkyBolt: true,
    flash: false,
  });

  const res = applyDamage(world, target, {
    skillId: 'ball',
    source: 'ball.strike',
    element: 'lightning',
    delivery: 'instant',
    canHitAir: true,
    isDot: false,
    isPrimary: false,
    coef: strikeCoef,
    skillAmp: a.skillAmp,
    depth: a.depth + 1,
  });
  if (res.hit && target.alive && strikePara > 0) {
    applyHardCC(world, target, 'paralyze', strikePara);
  }
}

export function updateBallLightningArea(world: World, a: Area, dt: number): void {
  if (a.auxTimer > 0) {
    a.auxTimer = Math.max(0, a.auxTimer - dt);
  }

  // 1. Crisp DVD-screensaver straight-line cruise + smart-aimed elastic bounce off all 4 arena borders
  const minX = world.layout.FIELD_LEFT + WALL_PAD_X;
  const maxX = world.layout.FIELD_RIGHT - WALL_PAD_X;
  const minY = world.layout.SPAWN_Y + WALL_PAD_TOP;
  const maxY = world.layout.WALL_Y - WALL_PAD_BOT;

  a.x += a.vx * dt;
  a.y += a.vy * dt;

  let bounced = false;
  let reqVxSign = 0;
  let reqVySign = 0;
  if (a.x < minX) {
    a.x = minX + (minX - a.x);
    a.vx = Math.abs(a.vx);
    reqVxSign = 1;
    bounced = true;
  } else if (a.x > maxX) {
    a.x = maxX - (a.x - maxX);
    a.vx = -Math.abs(a.vx);
    reqVxSign = -1;
    bounced = true;
  }
  if (a.y < minY) {
    a.y = minY + (minY - a.y);
    a.vy = Math.abs(a.vy);
    reqVySign = 1;
    bounced = true;
  } else if (a.y > maxY) {
    a.y = maxY - (a.y - maxY);
    a.vy = -Math.abs(a.vy);
    reqVySign = -1;
    bounced = true;
  }
  a.x = clamp(a.x, minX, maxX);
  a.y = clamp(a.y, minY, maxY);
  if (bounced) {
    a.auxTimer = 0.18;
    if ((a.flags & AFLAG_BALL_WEB) !== 0) {
      // Remember the last bounce on this ball, including each independently moving child.
      if (a.sweepStartX > 0 && world.areas.length < SIM_LIMITS.maxAreas) {
        const web = world.acquireArea();
        web.kind = 'lightning_web';
        web.skillId = 'ball';
        web.element = 'lightning';
        web.x = a.sweepStartX;
        web.y = a.sweepEndX;
        web.segments.push({ x1: web.x, y1: web.y, x2: a.x, y2: a.y, revealAt: 0 });
        web.width = 34;
        web.duration = BALL_EVO_WEB.webDur;
        web.tickInterval = 0.5;
        web.coef = BALL_EVO_WEB.coef;
        web.skillAmp = a.skillAmp;
        web.paralyzeDur = a.paralyzeDur;
        web.depth = a.depth + 1;
        web.canHitAir = true;
      }
      a.sweepStartX = a.x;
      a.sweepEndX = a.y;
    }
    // Smart DVD ricochet: aim the new straight-line rebound toward the highest-priority live monster
    // so the orb cuts straight back through waves instead of bouncing in empty upper space!
    const spd = Math.hypot(a.vx, a.vy);
    if (spd > 10) {
      const target = pickRicochetTarget(world, a.x, a.y, reqVxSign, reqVySign);
      if (target) {
        const dx = target.x - a.x;
        const dy = target.y - a.y;
        const d = Math.hypot(dx, dy) || 1;
        let nx = dx / d;
        let ny = dy / d;
        // Ensure a minimum inward component off bounced walls so it never scrapes flat along a border
        if (reqVxSign !== 0 && Math.abs(nx) < 0.35) {
          nx = reqVxSign * 0.35;
          ny = (ny >= 0 ? 1 : -1) * Math.sqrt(1 - nx * nx);
        }
        if (reqVySign !== 0 && Math.abs(ny) < 0.35) {
          ny = reqVySign * 0.35;
          nx = (nx >= 0 ? 1 : -1) * Math.sqrt(1 - ny * ny);
        }
        a.vx = nx * spd;
        a.vy = ny * spd;
      }
    }
  }

  // 3. Optional Electromagnetic Pull talent (`ball.pull`)
  if (a.pullRadius > 0 && a.pullForce > 0) {
    const pullHits = world.monsterGrid.queryCircle(
      a.x,
      a.y,
      a.pullRadius,
      world.scratchMonstersA,
      true,
    );
    for (let i = 0; i < pullHits.length; i++) {
      applyPull(pullHits[i]!, a.x, a.y, a.pullForce, false);
    }
  }

  // 4. Periodic AoE electric shock ticks (hits both ground & flying!)
  const hasHighVolt = (a.flags & AFLAG_BALL_HIGH_VOLT) !== 0;
  const hasStrike = (a.flags & AFLAG_BALL_STRIKE) !== 0;
  const paraBonusPct = hasHighVolt
    ? (getTalentDef('ball', 'highVolt')?.params?.paraBonusPct ?? 0.45)
    : 0;
  const strikeChance = hasStrike
    ? (getTalentDef('ball', 'strike')?.params?.strikeChance ?? 0.14)
    : 0;

  a.tickAcc += dt;
  while (a.tickAcc >= a.tickInterval - 1e-6) {
    a.tickAcc = Math.max(0, a.tickAcc - a.tickInterval);
    const hits = world.monsterGrid.queryCircle(a.x, a.y, a.r, world.scratchMonstersB, true);
    const snap: Monster[] = [];
    for (let i = 0; i < hits.length; i++) {
      const m = hits[i]!;
      if (m.alive) snap.push(m);
    }

    let zapsEmitted = 0;
    for (let i = 0; i < snap.length; i++) {
      const m = snap[i]!;
      if (!m.alive) continue;

      if (zapsEmitted < 4) {
        world.events.emit('lightning', {
          x1: a.x,
          y1: a.y,
          x2: m.x,
          y2: m.y,
          isSkyBolt: false,
        });
        zapsEmitted++;
      }

      const condMul = hasHighVolt && m.paralyzeT > 0 ? 1 + paraBonusPct : 1;
      const res = applyDamage(world, m, {
        skillId: 'ball',
        source: 'ball',
        element: 'lightning',
        delivery: 'instant',
        canHitAir: true,
        isDot: false,
        isPrimary: true,
        coef: a.coef,
        skillAmp: a.skillAmp,
        condMul,
        depth: a.depth,
      });

      if (res.hit && m.alive && a.paralyzeDur > 0) {
        applyHardCC(world, m, 'paralyze', a.paralyzeDur);
      }

      if (
        hasStrike &&
        res.hit &&
        m.alive &&
        a.depth < 2 &&
        world.rng.combat.chance(strikeChance)
      ) {
        triggerBallSkyStrike(world, a, m);
      }
    }
  }

  // 5. Auto-split at 50% lifetime (`ball.split`) — forks 1 diverging twin ball
  if (
    (a.flags & AFLAG_BALL_SPLIT) !== 0 &&
    (a.flags & AFLAG_BALL_HAS_SPLIT) === 0
  ) {
    const params = getTalentDef('ball', 'split')?.params;
    const splitAtPct = params?.splitAtPct ?? 0.5;
    if (a.age >= a.duration * splitAtPct) {
      a.flags |= AFLAG_BALL_HAS_SPLIT;
      const inst = world.getSkill('ball');
      if (inst) {
        const curAng = Math.atan2(a.vy, a.vx);
        const curSpd = Math.hypot(a.vx, a.vy) || 215;
        // Fork into two clean diagonal DVD angles (mirror horizontally or diverge ±36°)
        const spread = 0.62;
        const angA = curAng - spread;
        const angB = curAng + spread;
        // Keep diagonal components brisk so neither orb gets stuck moving nearly axis-aligned
        const ensureDiag = (ang: number): { vx: number; vy: number } => {
          let vx = Math.cos(ang) * curSpd;
          let vy = Math.sin(ang) * curSpd;
          const minComp = curSpd * 0.42;
          if (Math.abs(vx) < minComp) vx = (vx >= 0 ? 1 : -1) * minComp;
          if (Math.abs(vy) < minComp) vy = (vy >= 0 ? 1 : -1) * minComp;
          const norm = curSpd / Math.hypot(vx, vy);
          return { vx: vx * norm, vy: vy * norm };
        };
        const velA = ensureDiag(angA);
        const velB = ensureDiag(angB);
        a.vx = velA.vx;
        a.vy = velA.vy;

        const splitScale = params?.splitScale ?? 0.82;
        const splitDurPct = params?.splitDurPct ?? 0.6;
        spawnBallLightningAt(
          world,
          inst,
          a.x,
          a.y,
          Math.atan2(velB.vy, velB.vx),
          splitScale,
          a.duration * splitDurPct,
          true,
          a.depth + 1,
        );
        world.events.emit('explosion', {
          x: a.x,
          y: a.y,
          r: a.r * 0.55,
          element: 'lightning',
          skillId: 'ball',
        });
      }
    }
  }

  // 6. Expiration: if evolved (`evo_singularity`), collapse into an electric Black-Hole Singularity!
  if (a.age >= a.duration) {
    a.alive = false;
    if ((a.flags & AFLAG_BALL_EVO_SINGULARITY) !== 0) {
      const isChild = (a.flags & AFLAG_BALL_IS_SPLIT) !== 0;
      spawnSingularityAt(world, a.x, a.y, a.skillAmp, isChild ? 0.72 : 1, Math.min(1, a.depth + 1));
    }
    maybeFinishBallChannel(world);
  }
}

export function updateSingularityArea(world: World, a: Area, dt: number): void {
  // Strong gravitational pull (includes Elites; Bosses remain immune per core rule)
  const pullTargets = world.monsterGrid.queryCircle(
    a.x,
    a.y,
    a.pullRadius,
    world.scratchMonstersA,
    true,
  );
  for (let i = 0; i < pullTargets.length; i++) {
    applyPull(pullTargets[i]!, a.x, a.y, a.pullForce, true);
  }

  // Periodic gravitational-electric crushing damage ticks
  a.tickAcc += dt;
  while (a.tickAcc >= a.tickInterval - 1e-6) {
    a.tickAcc = Math.max(0, a.tickAcc - a.tickInterval);
    const hits = world.monsterGrid.queryCircle(
      a.x,
      a.y,
      a.r * 0.85,
      world.scratchMonstersB,
      true,
    );
    const snap: Monster[] = [];
    for (let i = 0; i < hits.length; i++) {
      if (hits[i]!.alive) snap.push(hits[i]!);
    }
    for (let i = 0; i < snap.length; i++) {
      const m = snap[i]!;
      if (!m.alive) continue;
      applyDamage(world, m, {
        skillId: 'ball',
        source: 'ball.singularity_tick',
        element: 'lightning',
        delivery: 'instant',
        canHitAir: true,
        isDot: false,
        isPrimary: false,
        coef: a.coef,
        skillAmp: a.skillAmp,
        depth: a.depth,
      });
    }
  }

  // Collapse implosion blast on expiration
  if (a.age >= a.duration) {
    a.alive = false;
    world.events.emit('explosion', {
      x: a.x,
      y: a.y,
      r: a.r,
      element: 'lightning',
      skillId: 'ball',
    });
    world.events.emit('shake', { amount: 6 });

    const hits = world.monsterGrid.queryCircle(a.x, a.y, a.r, world.scratchMonstersB, true);
    const snap: Monster[] = [];
    for (let i = 0; i < hits.length; i++) {
      if (hits[i]!.alive) snap.push(hits[i]!);
    }
    for (let i = 0; i < snap.length; i++) {
      const m = snap[i]!;
      if (!m.alive) continue;
      const res = applyDamage(world, m, {
        skillId: 'ball',
        source: 'ball.singularity_blast',
        element: 'lightning',
        delivery: 'instant',
        canHitAir: true,
        isDot: false,
        isPrimary: false,
        coef: a.explodeCoef,
        skillAmp: a.skillAmp,
        depth: a.depth + 1,
      });
      if (res.hit && m.alive && a.stunDur > 0) {
        applyHardCC(world, m, 'stun', a.stunDur);
      }
    }
    maybeFinishBallChannel(world);
  }
}
