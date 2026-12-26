import { SIM_LIMITS } from '../../../config/quality';
import { clamp, lerp } from '../../../core/math';
import { SKILL_RANGES } from '../../../data/skillRanges';
import { PULSE_EVO_SEAR } from '../../../data/skills/pulse';
import { getTalentDef } from '../../../data/skills';
import type { SkillInstance } from '../SkillInstance';
import type { Area, Monster } from '../../types';
import type { World } from '../../World';
import { applyDamage } from '../../systems/damageSystem';
import { applyKnockback, applyVuln } from '../../systems/statusSystem';
import { findDensestColumnX, findRandomTarget } from '../targeting';

export const AFLAG_PULSE_SEAR = 1 << 20;
export const AFLAG_PULSE_VULN = 1 << 13;
export const AFLAG_PULSE_FLASH = 1 << 14;
export const AFLAG_PULSE_SWEEPING = 1 << 15;
export const AFLAG_PULSE_SWEEP_BONUS = 1 << 16;
export const AFLAG_PULSE_WAVE_FINALE = 1 << 17;
export const AFLAG_PULSE_WAVE_TILT_L = 1 << 18;
export const AFLAG_PULSE_WAVE_TILT_R = 1 << 19;

function spawnPulseColumn(
  world: World,
  inst: SkillInstance,
  x: number,
  delaySec: number,
  sweeping: boolean,
  reverseSweep = false,
  isBonusSweep = false,
): void {
  if (world.areas.length >= SIM_LIMITS.maxAreas) return;
  const s = inst.stats;
  const hitsTotal = Math.max(1, Math.round(s.hits));
  const sweepDur = getTalentDef('pulse', 'sweeping')?.params?.sweepDur ?? 2.0;
  const tickSec = s.tick > 0 ? s.tick : 0.1;
  const dur = sweeping ? sweepDur : Math.max(0.5, hitsTotal * tickSec);

  const a = world.acquireArea();
  a.kind = 'pulse_beam';
  a.skillId = 'pulse';
  a.element = 'light';
  const leftEdge = world.layout.FIELD_LEFT + s.width * 0.25;
  const rightEdge = world.layout.FIELD_RIGHT - s.width * 0.25;
  a.sweepStartX = reverseSweep ? rightEdge : leftEdge;
  a.sweepEndX = reverseSweep ? leftEdge : rightEdge;
  a.x = sweeping ? a.sweepStartX : clamp(x, world.layout.FIELD_LEFT, world.layout.FIELD_RIGHT);
  a.y = world.layout.WALL_Y * 0.5;
  a.width = isBonusSweep ? s.width * 0.78 : s.width;
  a.duration = dur;
  a.tickInterval = dur / hitsTotal;
  a.hitsLeft = hitsTotal;
  a.hitsTotal = hitsTotal;
  a.coef = s.coef;
  a.skillAmp = inst.skillAmp;
  a.canHitAir = true;
  a.auxTimer = delaySec; // wait before activating (for side columns)
  a.auxTimer2 = 0; // flash ray timer
  a.vx = a.sweepStartX; // prevTickX for gapless sweeping strip
  a.vy = 0; // pass index for back-and-forth sweeping (0 = outbound, 1 = return)
  a.tickAcc = sweeping ? 0 : a.tickInterval; // fire first hit immediately once active for stationary beam
  a.evolved = inst.evolved;

  let flags = 0;
  if (inst.flags.has('pulse.vuln')) flags |= AFLAG_PULSE_VULN;
  if (inst.flags.has('pulse.flash')) flags |= AFLAG_PULSE_FLASH;
  if (inst.flags.has('pulse.evoSear')) flags |= AFLAG_PULSE_SEAR;
  if (sweeping) flags |= AFLAG_PULSE_SWEEPING;
  if (isBonusSweep) flags |= AFLAG_PULSE_SWEEP_BONUS;
  a.flags = flags;
}

export function castPulse(world: World, inst: SkillInstance): boolean {
  const s = inst.stats;
  const colX = findDensestColumnX(world, true, s.width, SKILL_RANGES.pulse.baseRange);
  if (colX === null) return false;

  // Evolution: Dynasty-Warriors style multi-wave crescent slash barrage -> charged finale mega-wave!
  // Fully inherits sweep (+1 extra slash), flash (rays throughout barrage & finale), wide/range (thicker waves), and vuln.
  if (inst.flags.has('pulse.evoWave')) {
    if (world.areas.length >= SIM_LIMITS.maxAreas) return false;
    const params = getTalentDef('pulse', 'evo_wave')?.params;
    const baseSlashes = Math.round(params?.slashCount ?? 3);
    const slashCount = baseSlashes + (inst.flags.has('pulse.sweep') ? 1 : 0);
    const slashGap = params?.slashGap ?? 0.24;
    const slashSpeed = params?.slashSpeed ?? 680;
    const baseSlashH = params?.slashHeight ?? 38;
    const slashRatio = params?.slashRatio ?? 0.22;
    const slashKb = params?.slashKb ?? 22;
    const chargeSec = params?.chargeSec ?? 0.55;
    const finaleSpeed = params?.finaleSpeed ?? 420;
    const baseFinaleH = params?.finaleHeight ?? 72;
    const finaleRatio = params?.finaleRatio ?? 0.65;
    const finaleKb = params?.finaleKb ?? 68;

    const widthScale = clamp(s.width / 65, 1.0, 1.55);
    const baseFlags = inst.flags.has('pulse.vuln') ? AFLAG_PULSE_VULN : 0;
    const hasFlash = inst.flags.has('pulse.flash');

    // 1. Rapid crescent sword-energy slashes (alternating subtle left/right tilt)
    const slashHits = Math.max(1, Math.round(s.hits * slashRatio));
    for (let i = 0; i < slashCount; i++) {
      if (world.areas.length >= SIM_LIMITS.maxAreas) break;
      const a = world.acquireArea();
      a.kind = 'pulse_wave';
      a.skillId = 'pulse';
      a.element = 'light';
      a.x = world.layout.W * 0.5;
      a.y = world.layout.WALL_Y;
      a.vy = -slashSpeed;
      a.width = world.layout.W;
      a.height = Math.round(baseSlashH * (0.88 + 0.12 * widthScale));
      a.duration = 2.0;
      a.hitsTotal = slashHits;
      a.coef = s.coef;
      a.skillAmp = inst.skillAmp;
      a.knockback = slashKb;
      a.canHitAir = true;
      a.evolved = true;
      a.auxTimer = i * slashGap;
      a.tuneTime = 0;
      a.auxTimer2 = 0;
      const tiltFlag = i % 2 === 0 ? AFLAG_PULSE_WAVE_TILT_L : AFLAG_PULSE_WAVE_TILT_R;
      a.flags = baseFlags | tiltFlag;
    }

    // 2. Charged Finale Mega-Wave (charges along wall right after last slash, then blasts full field)
    if (world.areas.length < SIM_LIMITS.maxAreas) {
      const waitBeforeCharge = Math.max(0.12, (slashCount - 1) * slashGap + 0.12);
      const a = world.acquireArea();
      a.kind = 'pulse_wave';
      a.skillId = 'pulse';
      a.element = 'light';
      a.x = world.layout.W * 0.5;
      a.y = world.layout.WALL_Y;
      a.vy = -finaleSpeed;
      a.width = world.layout.W;
      a.height = Math.round(baseFinaleH * widthScale);
      a.duration = 2.8;
      a.hitsTotal = Math.max(2, Math.round(s.hits * finaleRatio));
      a.coef = s.coef;
      a.skillAmp = inst.skillAmp;
      a.knockback = finaleKb;
      a.canHitAir = true;
      a.evolved = true;
      a.auxTimer = waitBeforeCharge + chargeSec;
      a.tuneTime = chargeSec;
      a.auxTimer2 = 0;
      a.flags = baseFlags | AFLAG_PULSE_WAVE_FINALE | (hasFlash ? AFLAG_PULSE_FLASH : 0);
    }

    if (inst.flags.has('pulse.sweeping')) {
      spawnPulseColumn(world, inst, world.layout.FIELD_LEFT, 0, true);
    }
    return true;
  }

  const sweeping = inst.flags.has('pulse.sweeping');
  spawnPulseColumn(world, inst, sweeping ? world.layout.FIELD_LEFT : colX, 0, sweeping, false, false);

  // Sweep talent: 2 additional side columns at ±120 (stationary) OR counter-sweeping cross beam (sweeping)
  if (inst.flags.has('pulse.sweep')) {
    const params = getTalentDef('pulse', 'sweep')?.params;
    const delay = params?.sideDelay ?? 0.1;
    if (sweeping) {
      spawnPulseColumn(world, inst, world.layout.FIELD_RIGHT, delay, true, true, true);
    } else {
      const off = params?.sideOffset ?? 120;
      spawnPulseColumn(world, inst, colX - off, delay, false, false, false);
      spawnPulseColumn(world, inst, colX + off, delay, false, false, false);
    }
  }

  return true;
}

export function updatePulseBeam(world: World, a: Area, dt: number): void {
  if (a.auxTimer > 0) {
    a.auxTimer = Math.max(0, a.auxTimer - dt);
    a.age = 0; // don't consume active duration during pre-delay
    return;
  }

  const isSweep = (a.flags & AFLAG_PULSE_SWEEPING) !== 0;

  // Flash thin ray every 0.1s (0.2 coef, unaffected by other talents per 03 §6)
  if ((a.flags & AFLAG_PULSE_FLASH) !== 0) {
    const params = getTalentDef('pulse', 'flash')?.params;
    const fTick = params?.flashTick ?? 0.1;
    const fCoef = params?.flashCoef ?? 0.2;
    a.auxTimer2 += dt;
    while (a.auxTimer2 >= fTick - 1e-6) {
      a.auxTimer2 = Math.max(0, a.auxTimer2 - fTick);
      const randTarget = findRandomTarget(world, true);
      if (randTarget) {
        world.events.emit('lightning', {
          x1: a.x,
          y1: world.layout.WALL_Y - 120,
          x2: randTarget.x,
          y2: randTarget.y,
          isSkyBolt: false,
        });
        applyDamage(world, randTarget, {
          skillId: 'pulse',
          source: 'pulse.flash',
          element: 'light',
          delivery: 'instant',
          canHitAir: true,
          isDot: false,
          isPrimary: false,
          coef: fCoef,
          skillAmp: 1, // intentionally unaffected by other talents
          depth: a.depth + 1,
        });
      }
    }
  }

  // Beam damage ticks
  const hasVuln = (a.flags & AFLAG_PULSE_VULN) !== 0;
  const vulnParams = hasVuln ? getTalentDef('pulse', 'vuln')?.params : undefined;
  const vulnPct = vulnParams?.vulnPct ?? 0.15;
  const vulnDur = vulnParams?.vulnDur ?? 3;

  const hitBeam = (m: Monster): void => {
    const res = applyDamage(world, m, {
      skillId: 'pulse',
      source: isSweep ? 'pulse.sweep' : 'pulse',
      element: 'light',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: a.coef,
      skillAmp: a.skillAmp,
      depth: a.depth,
    });
    if (!res.hit || !m.alive) return;
    if (hasVuln) applyVuln(m, 'pulse.vuln', vulnPct, vulnDur);
    if ((a.flags & AFLAG_PULSE_SEAR) !== 0) {
      const mark = m.vulns.find((v) => v.source === 'pulse.sear');
      const { cap, step, linger } = PULSE_EVO_SEAR;
      applyVuln(m, 'pulse.sear', Math.min(cap, (mark?.pct ?? 0) + step), linger);
    }
  };

  // Sweeping mode: gapless back-and-forth sweep (left->right->left) delivering full multi-tick sear per pass
  if (isSweep) {
    const halfW = a.width * 0.5;
    const sParams = getTalentDef('pulse', 'sweeping')?.params;
    const bonusScale = (a.flags & AFLAG_PULSE_SWEEP_BONUS) !== 0 ? 0.5 : 1;
    const searStrip = (x0: number, x1: number, passIdx: number): void => {
      const passRatio = passIdx === 0 ? (sParams?.pass1Ratio ?? 0.5) : (sParams?.pass2Ratio ?? 0.55);
      const passTicks = Math.max(2, Math.round(a.hitsTotal * passRatio * bonusScale));
      const minX = Math.min(x0, x1) - halfW;
      const maxX = Math.max(x0, x1) + halfW;
      const hits = world.monsterGrid.queryRect(
        minX,
        world.layout.SPAWN_Y - 30,
        maxX,
        world.layout.WALL_Y + 20,
        world.scratchMonstersB,
        true,
      );
      const snap: Monster[] = [];
      for (let i = 0; i < hits.length; i++) {
        const m = hits[i]!;
        if (m.alive && !a.hitIds.has(m.id)) {
          a.hitIds.add(m.id);
          snap.push(m);
        }
      }
      for (let i = 0; i < snap.length; i++) {
        const m = snap[i]!;
        if (!m.alive) continue;
        for (let t = 0; t < passTicks && m.alive; t++) {
          hitBeam(m);
        }
      }
    };

    const rawFrac = clamp(a.age / Math.max(0.01, a.duration), 0, 1);
    let prevX = a.vx;
    if (rawFrac < 0.5) {
      a.x = lerp(a.sweepStartX, a.sweepEndX, rawFrac * 2);
      searStrip(prevX, a.x, 0);
    } else {
      if (a.vy === 0) {
        // Finish the tail end of Pass 0 right up to sweepEndX before flipping to Pass 1
        searStrip(prevX, a.sweepEndX, 0);
        a.vy = 1;
        a.hitIds.clear();
        prevX = a.sweepEndX;
      }
      a.x = lerp(a.sweepEndX, a.sweepStartX, (rawFrac - 0.5) * 2);
      searStrip(prevX, a.x, 1);
    }
    a.vx = a.x;

    if (a.age >= a.duration) {
      searStrip(a.vx, a.sweepStartX, 1);
      a.alive = false;
    }
    return;
  }

  a.tickAcc += dt;
  while (a.hitsLeft > 0 && a.tickAcc >= a.tickInterval - 1e-6) {
    a.tickAcc = Math.max(0, a.tickAcc - a.tickInterval);
    a.hitsLeft--;

    const halfW = a.width * 0.5;
    const minX = a.x - halfW;
    const maxX = a.x + halfW;

    const hits = world.monsterGrid.queryRect(
      minX,
      world.layout.SPAWN_Y - 30,
      maxX,
      world.layout.WALL_Y + 20,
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
      hitBeam(m);
    }
  }

  if (a.age >= a.duration && a.hitsLeft <= 0) {
    a.alive = false;
  }
}

export function updatePulseWave(world: World, a: Area, dt: number): void {
  const isFinale = (a.flags & AFLAG_PULSE_WAVE_FINALE) !== 0;

  // Flash thin ray runs throughout the barrage, charge-up, and finale sweep (attached to finale wave so zero overlap)
  if ((a.flags & AFLAG_PULSE_FLASH) !== 0) {
    const params = getTalentDef('pulse', 'flash')?.params;
    const fTick = params?.flashTick ?? 0.1;
    const fCoef = params?.flashCoef ?? 0.2;
    a.auxTimer2 += dt;
    while (a.auxTimer2 >= fTick - 1e-6) {
      a.auxTimer2 = Math.max(0, a.auxTimer2 - fTick);
      const randTarget = findRandomTarget(world, true);
      if (randTarget) {
        const originY = a.auxTimer > 0 ? world.layout.WALL_Y - 18 : a.y;
        world.events.emit('lightning', {
          x1: world.layout.W * 0.5,
          y1: originY,
          x2: randTarget.x,
          y2: randTarget.y,
          isSkyBolt: false,
        });
        applyDamage(world, randTarget, {
          skillId: 'pulse',
          source: 'pulse.flash',
          element: 'light',
          delivery: 'instant',
          canHitAir: true,
          isDot: false,
          isPrimary: false,
          coef: fCoef,
          skillAmp: 1,
          depth: a.depth + 1,
        });
      }
    }
  }

  // Delayed launch (for rapid slash cadence) and wall charge-up windup (for finale mega-wave)
  if (a.auxTimer > 0) {
    a.auxTimer = Math.max(0, a.auxTimer - dt);
    a.age = 0; // don't consume active sweep duration before launch
    if (a.auxTimer <= 0) {
      if (isFinale) {
        world.events.emit('cast', {
          skillId: 'pulse',
          x: world.layout.CAST_ORIGIN_X,
          y: world.layout.CAST_ORIGIN_Y,
        });
        world.events.emit('explosion', {
          x: world.layout.W * 0.5,
          y: world.layout.WALL_Y - 12,
          r: 130,
          element: 'light',
          skillId: 'pulse',
        });
        world.events.emit('shake', { amount: 6 });
      } else {
        world.events.emit('cast', {
          skillId: 'pulse',
          x: world.layout.CAST_ORIGIN_X,
          y: world.layout.CAST_ORIGIN_Y,
        });
      }
    }
    return;
  }

  const prevY = a.y;
  a.y += a.vy * dt;
  const topY = Math.min(prevY, a.y) - a.height * 0.5;
  const botY = Math.max(prevY, a.y) + a.height * 0.5;

  const hasVuln = (a.flags & AFLAG_PULSE_VULN) !== 0;
  const vulnParams = hasVuln ? getTalentDef('pulse', 'vuln')?.params : undefined;
  const vulnPct = vulnParams?.vulnPct ?? 0.15;
  const vulnDur = vulnParams?.vulnDur ?? 3;

  const hits = world.monsterGrid.queryRect(
    0,
    topY,
    world.layout.W,
    botY,
    world.scratchMonstersB,
    true,
  );
  const snap: Monster[] = [];
  for (let i = 0; i < hits.length; i++) {
    const m = hits[i]!;
    if (m.alive && !a.hitIds.has(m.id)) {
      a.hitIds.add(m.id);
      snap.push(m);
    }
  }

  for (let i = 0; i < snap.length; i++) {
    const m = snap[i]!;
    if (!m.alive) continue;
    const ticks = Math.max(1, a.hitsTotal);
    for (let t = 0; t < ticks && m.alive; t++) {
      const res = applyDamage(world, m, {
        skillId: 'pulse',
        source: isFinale ? 'pulse.waveFinale' : 'pulse.wave',
        element: 'light',
        delivery: 'instant',
        canHitAir: true,
        isDot: false,
        isPrimary: true,
        coef: a.coef,
        skillAmp: a.skillAmp,
        depth: a.depth,
      });
      if (res.hit && m.alive && hasVuln) {
        applyVuln(m, 'pulse.vuln', vulnPct, vulnDur);
      }
    }
    if (m.alive && a.knockback > 0) {
      applyKnockback(world, m, a.knockback);
    }
  }

  if (a.y + a.height * 0.5 < world.layout.SPAWN_Y - 20 || a.age >= a.duration) {
    a.alive = false;
  }
}
