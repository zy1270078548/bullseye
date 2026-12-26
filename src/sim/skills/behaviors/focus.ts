import { SIM_LIMITS } from '../../../config/quality';
import { dist2 } from '../../../core/math';
import { SKILL_RANGES } from '../../../data/skillRanges';
import { FOCUS_EVO_CHARGE, FOCUS_EVO_RELAY } from '../../../data/skills/focus';
import { getTalentDef } from '../../../data/skills';
import type { SkillInstance } from '../SkillInstance';
import type { Area, Monster } from '../../types';
import type { World } from '../../World';
import { applyDamage } from '../../systems/damageSystem';
import { findEliteTarget, findThreatTarget, isTargetable } from '../targeting';
import { spawnSingleMissile } from './missile';

export const AFLAG_FOCUS_CHARGE = 1 << 21;
export const AFLAG_FOCUS_RELAY = 1 << 22;
const AFLAG_RELAY_READY = 1 << 23;
export const AFLAG_FOCUS_FOCAL = 1 << 16;
export const AFLAG_FOCUS_BLAST = 1 << 17;
export const AFLAG_FOCUS_REFRACT = 1 << 18;
export const AFLAG_FOCUS_TUNE = 1 << 19;
export const AFLAG_FOCUS_GUIDED = 1 << 20;

function pickFocusTarget(world: World, useElite: boolean): Monster | null {
  const range = SKILL_RANGES.focus.baseRange;
  return useElite ? findEliteTarget(world, true, range) : findThreatTarget(world, true, range);
}

export function castFocus(world: World, inst: SkillInstance): boolean {
  const useElite = inst.flags.has('focus.focal');
  const target = pickFocusTarget(world, useElite);
  if (!target) return false;

  if (world.areas.length >= SIM_LIMITS.maxAreas) return false;
  const s = inst.stats;
  const totalHits = Math.max(1, Math.round(s.hits));
  const tickSec = s.tick > 0 ? s.tick : 0.1;

  const a = world.acquireArea();
  a.kind = 'focus_beam';
  a.skillId = 'focus';
  a.element = 'light';
  a.x = target.x;
  a.y = target.y;
  a.targetId = target.id;
  a.prevTargetId = target.id;
  a.hitsTotal = totalHits;
  a.hitsLeft = totalHits;
  a.tickInterval = tickSec;
  a.tickAcc = tickSec; // immediate first tick
  a.duration = totalHits * tickSec + 0.05;
  a.coef = s.coef;
  a.skillAmp = inst.skillAmp;
  a.canHitAir = true;
  a.tuneTime = 0;
  a.auxTimer = 0; // guided missile interval

  let flags = 0;
  if (useElite) flags |= AFLAG_FOCUS_FOCAL;
  if (inst.flags.has('focus.focalBlast')) flags |= AFLAG_FOCUS_BLAST;
  if (inst.flags.has('focus.refract')) flags |= AFLAG_FOCUS_REFRACT;
  if (inst.flags.has('focus.tune')) flags |= AFLAG_FOCUS_TUNE;
  if (inst.flags.has('focus.guided')) flags |= AFLAG_FOCUS_GUIDED;
  if (inst.flags.has('focus.evoCharge')) flags |= AFLAG_FOCUS_CHARGE;
  if (inst.flags.has('focus.evoRelay')) flags |= AFLAG_FOCUS_RELAY;
  a.evolved = inst.evolved;
  a.flags = flags;

  // Channeled skill: pause cooldown until beam ends (03 §7)
  inst.channeling = true;
  return true;
}

function triggerFocalBlast(world: World, a: Area, x: number, y: number): void {
  const params = getTalentDef('focus', 'focalBlast')?.params;
  const radius = params?.blastRadius ?? 70;
  const coef = params?.blastCoef ?? 3.0;

  world.events.emit('explosion', {
    x,
    y,
    r: radius,
    element: 'light',
    skillId: 'focus',
  });

  const hits = world.monsterGrid.queryCircle(x, y, radius, world.scratchMonstersB, true);
  const snap: Monster[] = [];
  for (let i = 0; i < hits.length; i++) {
    if (hits[i]!.alive) snap.push(hits[i]!);
  }
  for (let i = 0; i < snap.length; i++) {
    const m = snap[i]!;
    if (!m.alive) continue;
    applyDamage(world, m, {
      skillId: 'focus',
      source: 'focus.focalBlast',
      element: 'light',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: false,
      coef,
      skillAmp: a.skillAmp,
      depth: a.depth + 1,
    });
  }
}

function endFocusChannel(world: World, a: Area): void {
  a.alive = false;
  const inst = world.getSkill('focus');
  if (inst && inst.channeling) {
    inst.channeling = false;
    inst.cdLeft = inst.finalCd;
  }
}

export function updateFocusBeam(world: World, a: Area, dt: number): void {
  const useElite = (a.flags & AFLAG_FOCUS_FOCAL) !== 0;
  let target = a.targetId > 0 ? world.getMonsterById(a.targetId) : null;
  if (!target || !isTargetable(world, target, true)) {
    target = pickFocusTarget(world, useElite);
    if (!target) {
      endFocusChannel(world, a);
      return;
    }
    if (target.id !== a.prevTargetId) {
      a.tuneTime = 0; // reset tune ramp on target switch
      if ((a.flags & AFLAG_FOCUS_CHARGE) !== 0) a.auxTimer2 = 0;
      a.prevTargetId = target.id;
    }
    a.targetId = target.id;
  }

  // Smooth whip visual toward current target
  const whip = Math.min(1, dt / 0.08);
  a.x += (target.x - a.x) * whip;
  a.y += (target.y - a.y) * whip;
  a.tuneTime += dt;

  // Guided Missile cross-skill: every 0.3s fire 1 Arcane Missile at 50% dmg inheriting missile talents!
  if ((a.flags & AFLAG_FOCUS_GUIDED) !== 0) {
    const gParams = getTalentDef('focus', 'guided')?.params;
    const interval = gParams?.interval ?? 0.3;
    const dmgMul = gParams?.dmgMul ?? 0.5;
    a.auxTimer += dt;
    while (a.auxTimer >= interval - 1e-6) {
      a.auxTimer = Math.max(0, a.auxTimer - interval);
      const missileInst = world.getSkill('missile');
      if (missileInst && world.projectiles.length < SIM_LIMITS.maxProjectiles) {
        const proj = spawnSingleMissile(world, missileInst, target, true);
        proj.coef *= dmgMul;
        proj.source = 'focus.guided';
      }
    }
  }

  // Beam damage ticks
  a.tickAcc += dt;
  while (a.hitsLeft > 0 && a.tickAcc >= a.tickInterval - 1e-6) {
    a.tickAcc = Math.max(0, a.tickAcc - a.tickInterval);
    a.hitsLeft--;

    if (!target || !target.alive) {
      target = pickFocusTarget(world, useElite);
      if (!target) {
        endFocusChannel(world, a);
        return;
      }
      if (target.id !== a.prevTargetId) {
        a.tuneTime = 0;
        if ((a.flags & AFLAG_FOCUS_CHARGE) !== 0) a.auxTimer2 = 0;
        a.prevTargetId = target.id;
      }
      a.targetId = target.id;
    }

    let condMul = 1;
    if (useElite) {
      condMul *= getTalentDef('focus', 'focal')?.params?.primaryMul ?? 2;
    }
    if ((a.flags & AFLAG_FOCUS_TUNE) !== 0) {
      const tParams = getTalentDef('focus', 'tune')?.params;
      const stepSec = tParams?.stepSec ?? 0.5;
      const stepBonus = tParams?.stepBonus ?? 0.15;
      const maxBonus = tParams?.maxBonus ?? 1.5;
      const stacks = Math.floor(a.tuneTime / stepSec);
      condMul *= 1 + Math.min(maxBonus, stacks * stepBonus);
    }

    let coef = a.coef * condMul;
    if (
      (a.flags & AFLAG_FOCUS_CHARGE) !== 0 &&
      a.tuneTime + 1e-6 >= a.auxTimer2 + FOCUS_EVO_CHARGE.interval
    ) {
      a.auxTimer2 += FOCUS_EVO_CHARGE.interval;
      coef += FOCUS_EVO_CHARGE.coef;
      world.events.emit('explosion', {
        x: target.x,
        y: target.y,
        r: 52,
        element: 'light',
        skillId: 'focus',
      });
    }
    if ((a.flags & AFLAG_RELAY_READY) !== 0) {
      a.flags &= ~AFLAG_RELAY_READY;
      coef *= FOCUS_EVO_RELAY.burst;
      world.events.emit('lightning', {
        x1: a.x,
        y1: a.y,
        x2: target.x,
        y2: target.y,
        isSkyBolt: false,
      });
    }
    const tx = target.x;
    const ty = target.y;
    const res = applyDamage(world, target, {
      skillId: 'focus',
      source: 'focus',
      element: 'light',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef,
      skillAmp: a.skillAmp,
      depth: a.depth,
    });

    // Refract to up to 2 nearest other enemies within 140 (50% dmg)
    if ((a.flags & AFLAG_FOCUS_REFRACT) !== 0) {
      const rParams = getTalentDef('focus', 'refract')?.params;
      const rCount = rParams?.refractCount ?? 2;
      const rRange = rParams?.refractRange ?? 140;
      const rMul = rParams?.refractDmgMul ?? 0.5;
      const r2 = rRange * rRange;

      // Find up to 2 nearest other enemies without allocating full sort
      let n1: Monster | null = null;
      let d1 = r2;
      let n2: Monster | null = null;
      let d2 = r2;
      for (let i = 0; i < world.monsters.length; i++) {
        const m = world.monsters[i]!;
        if (!m.alive || m.id === target.id) continue;
        const dd = dist2(tx, ty, m.x, m.y);
        if (dd <= d1) {
          n2 = n1;
          d2 = d1;
          n1 = m;
          d1 = dd;
        } else if (dd <= d2) {
          n2 = m;
          d2 = dd;
        }
      }
      const targets = rCount >= 2 ? [n1, n2] : [n1];
      for (let k = 0; k < targets.length; k++) {
        const nb = targets[k];
        if (!nb || !nb.alive) continue;
        world.events.emit('lightning', { x1: tx, y1: ty, x2: nb.x, y2: nb.y, isSkyBolt: false });
        applyDamage(world, nb, {
          skillId: 'focus',
          source: 'focus.refract',
          element: 'light',
          delivery: 'instant',
          canHitAir: true,
          isDot: false,
          isPrimary: false,
          coef: a.coef * rMul,
          skillAmp: a.skillAmp,
          depth: a.depth + 1,
        });
      }
    }

    if (res.killed && (a.flags & AFLAG_FOCUS_RELAY) !== 0) {
      a.flags |= AFLAG_RELAY_READY;
      const extra = Math.min(FOCUS_EVO_RELAY.extra, FOCUS_EVO_RELAY.limit - a.auxTimer2);
      a.auxTimer2 += extra;
      a.hitsLeft += extra;
      a.hitsTotal += extra;
      a.duration += extra * a.tickInterval;
    }

    // Focal Blast on beam kill
    if (res.killed && (a.flags & AFLAG_FOCUS_BLAST) !== 0) {
      triggerFocalBlast(world, a, tx, ty);
    }
  }

  if (a.hitsLeft <= 0) {
    endFocusChannel(world, a);
  }
}
