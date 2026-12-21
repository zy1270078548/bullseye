import { STATUS_BALANCE } from '../../data/balance';
import {
  STATUS_BITS,
  type Element,
  type HardCcKind,
  type Monster,
  type SkillId,
} from '../types';
import type { World } from '../World';
import { tickNovaBitingFrost } from '../skills/behaviors/nova';
import { applyDamage } from './damageSystem';

export function isHardCCed(m: Monster): boolean {
  return m.freezeT > 0 || m.paralyzeT > 0 || m.stunT > 0;
}

export function isSlowedOrFrozen(m: Monster): boolean {
  return m.slowT > 0 || m.freezeT > 0;
}

export function computeTotalVuln(m: Monster): number {
  let sum = 0;
  for (let i = 0; i < m.vulns.length; i++) {
    const v = m.vulns[i]!;
    if (v.remaining > 0) sum += v.pct;
  }
  return sum;
}

export function applySlow(world: World, target: Monster, pct: number, dur: number): boolean {
  if (!target.alive || pct <= 0 || dur <= 0) return false;
  if (target.immuneAll || (target.immuneMask & STATUS_BITS.slow) !== 0) {
    world.events.emit('immune', {
      targetId: target.id,
      x: target.x,
      y: target.y,
      reason: 'status',
    });
    return false;
  }
  if (pct > target.slowPct) target.slowPct = pct;
  if (dur > target.slowT) target.slowT = dur;
  return true;
}

/**
 * Applies freeze / paralyze / stun with shared hard-CC diminishing returns (02 §5.1).
 * Effective duration = baseDur * target.ccScale * DR[drCount].
 * Returns applied effective duration (0 if immune).
 */
export function applyHardCC(
  world: World,
  target: Monster,
  kind: HardCcKind,
  baseDur: number,
): number {
  if (!target.alive || baseDur <= 0) return 0;
  if (target.immuneAll || target.ccScale <= 0 || (target.immuneMask & STATUS_BITS[kind]) !== 0) {
    world.events.emit('immune', {
      targetId: target.id,
      x: target.x,
      y: target.y,
      reason: 'status',
    });
    return 0;
  }

  const table = STATUS_BALANCE.hardCcDrTable;
  const idx = Math.min(target.hardCcDrCount, table.length - 1);
  const drMul = table[idx]!;
  // Winter Gem (寒冬): raises Elite hard-CC scale from 0.5 -> rarity tier (default 0.7) (06 §4)
  const effectiveCcScale =
    target.rank === 'elite' && target.ccScale > 0 && world.hasGem('winter')
      ? Math.max(target.ccScale, world.getGemValue('winter', 0.7))
      : target.ccScale;
  const effDur = baseDur * effectiveCcScale * drMul;

  if (target.hardCcDrCount < table.length - 1) {
    target.hardCcDrCount++;
  }
  target.hardCcActive = true;
  target.hardCcDrResetT = STATUS_BALANCE.hardCcDrWindowSec;

  if (kind === 'freeze') {
    if (effDur > target.freezeT) target.freezeT = effDur;
  } else if (kind === 'paralyze') {
    if (effDur > target.paralyzeT) target.paralyzeT = effDur;
  } else {
    if (effDur > target.stunT) target.stunT = effDur;
  }

  return effDur;
}

/**
 * Applies fire DoT burn (02 §5). Keeps highest DPS (coef/sec * skillAmp) instance and refreshes duration to max.
 */
export function applyBurn(
  world: World,
  target: Monster,
  coefPerSec: number,
  dur: number,
  skillId: SkillId,
  skillAmp = 1,
  element: Element = 'fire',
): boolean {
  if (!target.alive || coefPerSec <= 0 || dur <= 0) return false;
  if (target.immuneAll || (target.immuneMask & STATUS_BITS.burn) !== 0) {
    world.events.emit('immune', {
      targetId: target.id,
      x: target.x,
      y: target.y,
      reason: 'status',
    });
    return false;
  }

  const incomingPower = coefPerSec * skillAmp;
  const currentPower = target.burnT > 0 ? target.burnDps * target.burnSkillAmp : 0;
  if (incomingPower >= currentPower) {
    target.burnDps = coefPerSec;
    target.burnSkillId = skillId;
    target.burnSkillAmp = skillAmp;
    target.burnElement = element;
  }
  if (dur > target.burnT) {
    target.burnT = dur;
  }
  return true;
}

/**
 * Applies vulnerability debuff (02 §5): same source takes max pct & duration; different sources add.
 */
export function applyVuln(target: Monster, source: string, pct: number, dur: number): void {
  if (!target.alive || pct <= 0 || dur <= 0) return;
  for (let i = 0; i < target.vulns.length; i++) {
    const entry = target.vulns[i]!;
    if (entry.source === source) {
      if (pct > entry.pct) entry.pct = pct;
      if (dur > entry.remaining) entry.remaining = dur;
      return;
    }
  }
  target.vulns.push({ source, pct, remaining: dur });
}

/**
 * Applies upward knockback impulse away from the wall (02 §5.2).
 */
export function applyKnockback(world: World, target: Monster, force: number): boolean {
  if (!target.alive || force <= 0) return false;
  if (target.immuneAll || (target.immuneMask & STATUS_BITS.knockback) !== 0) {
    world.events.emit('immune', {
      targetId: target.id,
      x: target.x,
      y: target.y,
      reason: 'status',
    });
    return false;
  }

  const heavyMul =
    target.mass >= STATUS_BALANCE.heavyMassThreshold ? STATUS_BALANCE.heavyMassKnockbackMul : 1;
  const deltaV = (force * heavyMul) / Math.sqrt(Math.max(0.25, target.mass));
  target.kbVy -= deltaV;
  return true;
}

/**
 * Applies continuous pull force toward (cx, cy) (02 §5.2).
 * Flying units and Bosses are immune; Elites only pulled if `affectsElites` is true.
 */
export function applyPull(
  target: Monster,
  cx: number,
  cy: number,
  force: number,
  affectsElites = false,
): boolean {
  if (!target.alive || force <= 0 || target.flying) return false;
  if (target.rank === 'boss') return false;
  if (target.rank === 'elite' && !affectsElites) return false;
  if (target.immuneAll || (target.immuneMask & STATUS_BITS.pull) !== 0) return false;

  const dx = cx - target.x;
  const dy = cy - target.y;
  const d = Math.hypot(dx, dy);
  if (d <= 1e-3) return false;

  const accel = force / Math.max(0.5, target.mass);
  target.pullVx += (dx / d) * accel;
  target.pullVy += (dy / d) * accel;

  const speed = Math.hypot(target.pullVx, target.pullVy);
  if (speed > STATUS_BALANCE.pullMaxSpeed) {
    const s = STATUS_BALANCE.pullMaxSpeed / speed;
    target.pullVx *= s;
    target.pullVy *= s;
  }
  return true;
}

/**
 * Advances all status timers, hard-CC DR decay, DoT burn ticks, and monster regen.
 */
export function updateStatusSystem(world: World, dt: number): void {
  const monsters = world.monsters;
  for (let i = 0; i < monsters.length; i++) {
    const m = monsters[i]!;
    if (!m.alive) continue;

    if (m.flashT > 0) m.flashT = Math.max(0, m.flashT - dt);
    if (m.squashT > 0) m.squashT = Math.max(0, m.squashT - dt);
    if (m.lungeT > 0) m.lungeT = Math.max(0, m.lungeT - dt);
    if (m.sympathyCd > 0) m.sympathyCd = Math.max(0, m.sympathyCd - dt);
    if (m.phaseT > 0) m.phaseT = Math.max(0, m.phaseT - dt);
    if (m.tempProjRedT > 0) {
      m.tempProjRedT -= dt;
      if (m.tempProjRedT <= 0) {
        m.tempProjRedT = 0;
        m.tempProjRed = 0;
      }
    }
    if (m.tempShieldT > 0) {
      m.tempShieldT -= dt;
      if (m.tempShieldT <= 0) {
        m.tempShieldT = 0;
        m.shield = 0;
      }
    }

    if (m.speedAuraT > 0) {
      m.speedAuraT -= dt;
      if (m.speedAuraT <= 0) {
        m.speedAuraT = 0;
        m.speedAuraMul = 1;
      }
    }

    if (m.slowT > 0) {
      m.slowT -= dt;
      if (m.slowT <= 0) {
        m.slowT = 0;
        m.slowPct = 0;
      }
    }

    if (m.freezeT > 0) m.freezeT = Math.max(0, m.freezeT - dt);
    if (m.paralyzeT > 0) m.paralyzeT = Math.max(0, m.paralyzeT - dt);
    if (m.stunT > 0) m.stunT = Math.max(0, m.stunT - dt);

    const nowHardCc = isHardCCed(m);
    if (m.hardCcActive && !nowHardCc) {
      m.hardCcActive = false;
      m.hardCcDrResetT = STATUS_BALANCE.hardCcDrWindowSec;
    } else if (!nowHardCc && m.hardCcDrResetT > 0) {
      m.hardCcDrResetT -= dt;
      if (m.hardCcDrResetT <= 0) {
        m.hardCcDrResetT = 0;
        m.hardCcDrCount = 0;
      }
    }

    // Decay vulnerabilities in-place without allocations
    let vIdx = 0;
    while (vIdx < m.vulns.length) {
      const v = m.vulns[vIdx]!;
      v.remaining -= dt;
      if (v.remaining <= 0) {
        const last = m.vulns.pop()!;
        if (vIdx < m.vulns.length) m.vulns[vIdx] = last;
      } else {
        vIdx++;
      }
    }

    // Burn DoT ticks every 0.5s
    if (m.burnT > 0) {
      m.burnT -= dt;
      m.burnTickAcc += dt;
      while (m.burnTickAcc >= STATUS_BALANCE.burnTickSec - 1e-6 && m.alive) {
        m.burnTickAcc = Math.max(0, m.burnTickAcc - STATUS_BALANCE.burnTickSec);
        applyDamage(world, m, {
          skillId: m.burnSkillId,
          source: `${m.burnSkillId}.burn`,
          element: m.burnElement,
          delivery: 'instant',
          canHitAir: true,
          isDot: true,
          isPrimary: false,
          coef: m.burnDps * STATUS_BALANCE.burnTickSec,
          skillAmp: m.burnSkillAmp,
          depth: 0,
        });
      }
      if (m.burnT <= 0) {
        m.burnT = 0;
        m.burnDps = 0;
        m.burnTickAcc = 0;
      }
    }

    // Biting Frost passive (frozen enemies take % maxHp ice DoT when player owns nova.bite)
    if (m.alive) {
      tickNovaBitingFrost(world, m, dt);
    }

    // Monster HP regeneration (e.g. regen elite affix / golem)
    if (m.alive && m.regenPctPerSec > 0 && m.hp < m.maxHp) {
      m.hp = Math.min(m.maxHp, m.hp + m.maxHp * m.regenPctPerSec * dt);
    }
  }
}
