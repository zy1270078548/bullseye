import { SIM_LIMITS } from '../../config/quality';
import { SKILL_SCHEDULE } from '../../data/balance';
import { CRATE_CONSTANTS } from '../../data/crates';
import { castSkillBehavior } from '../skills/behaviors';
import { updateLogReserve } from '../skills/behaviors/log';
import { AFLAG_TORNADO_CHANNEL_OWNED } from '../skills/behaviors/tornado';
import type { World } from '../World';

/**
 * Skill cooldown, 0.1s no-target retry (without entering CD), 3-tick stagger across skills,
 * and delayed recast queue (`pendingCasts`) per 02 §7.
 */
export function updateSkillSystem(world: World, dt: number): void {
  const skills = world.skills;

  // Tick crate arcane overdrive buff (accelerates cooldown recovery)
  let cdDt = dt;
  if (world.overdriveT > 0) {
    world.overdriveT = world.overdriveT - dt <= 1e-6 ? 0 : world.overdriveT - dt;
    cdDt = dt * CRATE_CONSTANTS.overdriveCdSpeedMul;
  }

  // 1. Drain delayed extra casts (multicast / burst chains)
  const pending = world.pendingCasts;
  for (let i = 0; i < pending.length; i++) {
    const dc = pending[i]!;
    if (!dc.alive) continue;
    dc.delayLeft -= dt;
    if (dc.delayLeft <= 1e-6) {
      dc.alive = false;
      const inst = world.getSkill(dc.skillId);
      if (inst) {
        if (castSkillBehavior(world, inst, true)) {
          world.castAnimT = 0.3;
          world.events.emit('cast', {
            skillId: inst.id,
            x: world.layout.CAST_ORIGIN_X,
            y: world.layout.CAST_ORIGIN_Y,
          });
        }
      }
    }
  }

  // 2. Tick skill cooldowns and stagger simultaneous ready skills by 3 ticks (0.05s)
  let castedThisStep = false;
  const staggerSec = SKILL_SCHEDULE.staggerTicks * SIM_LIMITS.fixedStepSec;

  for (let i = 0; i < skills.length; i++) {
    const inst = skills[i]!;
    if (inst.dirty) {
      world.recomputeAllSkills();
    }

    // Reserve log passive trigger (independent of main skill CD)
    if (inst.id === 'log') {
      updateLogReserve(world, inst, dt);
    }

    // Channeled / active-duration skills (Focus Laser, Ball Lightning) defer cooldown until effect ends.
    // Safety self-heal: if external clear/restore removed all active areas, release channel cleanly into CD.
    if (inst.channeling) {
      let hasActiveArea = false;
      for (let k = 0; k < world.areas.length; k++) {
        const ar = world.areas[k]!;
        if (!ar.alive) continue;
        if (inst.id === 'focus' && ar.kind === 'focus_beam') {
          hasActiveArea = true;
          break;
        }
        if (inst.id === 'ball' && (ar.kind === 'ball_lightning' || ar.kind === 'singularity')) {
          hasActiveArea = true;
          break;
        }
        if (
          inst.id === 'tornado' &&
          ar.kind === 'tornado' &&
          (ar.flags & AFLAG_TORNADO_CHANNEL_OWNED) !== 0
        ) {
          hasActiveArea = true;
          break;
        }
      }
      if (hasActiveArea) continue;
      inst.channeling = false;
      inst.cdLeft = inst.finalCd;
    }

    if (inst.cdLeft > 0) {
      inst.cdLeft = inst.cdLeft - cdDt <= 1e-6 ? 0 : inst.cdLeft - cdDt;
    }

    if (inst.retryTimer > 0) {
      inst.retryTimer = inst.retryTimer - dt <= 1e-6 ? 0 : inst.retryTimer - dt;
    }

    if (inst.cdLeft > 0 || inst.retryTimer > 0) continue;

    if (castedThisStep) {
      // Stagger simultaneous casts by 3 ticks (02 §7)
      inst.retryTimer = staggerSec;
      continue;
    }

    const ok = castSkillBehavior(world, inst);
    if (!ok) {
      // No valid target: stay ready (cdLeft stays 0) and retry in 0.1s (02 §6)
      inst.retryTimer = SKILL_SCHEDULE.noTargetRetrySec;
      continue;
    }

    castedThisStep = true;
    inst.castCount++;
    if (!inst.channeling) {
      inst.cdLeft = inst.finalCd;
    }
    world.castAnimT = 0.3;
    world.events.emit('cast', {
      skillId: inst.id,
      x: world.layout.CAST_ORIGIN_X,
      y: world.layout.CAST_ORIGIN_Y,
    });

    // Queue extra casts from multicast talents
    const extras = Math.max(0, Math.round(inst.stats.extraCasts));
    if (extras > 0) {
      const gap = inst.stats.castGap > 0 ? inst.stats.castGap : SKILL_SCHEDULE.defaultCastGap;
      for (let e = 1; e <= extras; e++) {
        const dc = world.acquireDelayedCast();
        dc.skillId = inst.id;
        dc.delayLeft = gap * e;
        dc.castIndex = e;
      }
    }
  }
}
