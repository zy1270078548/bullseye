import { SIM_LIMITS } from '../../../config/quality';
import { clamp, lerp } from '../../../core/math';
import { SKILL_RANGES } from '../../../data/skillRanges';
import { getTalentDef } from '../../../data/skills';
import type { SkillInstance } from '../SkillInstance';
import type { Area, Monster } from '../../types';
import type { World } from '../../World';
import { applyDamage } from '../../systems/damageSystem';
import { applyKnockback, applyVuln } from '../../systems/statusSystem';
import { findDensestColumnX, findRandomTarget } from '../targeting';

export const AFLAG_PULSE_VULN = 1 << 13;
export const AFLAG_PULSE_FLASH = 1 << 14;
export const AFLAG_PULSE_SWEEPING = 1 << 15;

function spawnPulseColumn(
  world: World,
  inst: SkillInstance,
  x: number,
  delaySec: number,
  sweeping: boolean,
): void {
  if (world.areas.length >= SIM_LIMITS.maxAreas) return;
  const s = inst.stats;
  const hitsTotal = Math.max(1, Math.round(s.hits));
  const sweepDur = getTalentDef('pulse', 'sweeping')?.params?.sweepDur ?? 1.0;
  const tickSec = s.tick > 0 ? s.tick : 0.1;
  const dur = sweeping ? sweepDur : Math.max(0.5, hitsTotal * tickSec);

  const a = world.acquireArea();
  a.kind = 'pulse_beam';
  a.skillId = 'pulse';
  a.element = 'light';
  a.x = clamp(x, world.layout.FIELD_LEFT, world.layout.FIELD_RIGHT);
  a.y = world.layout.WALL_Y * 0.5;
  a.width = s.width;
  a.duration = dur;
  a.tickInterval = dur / hitsTotal;
  a.tickAcc = a.tickInterval; // fire first hit immediately once active
  a.hitsLeft = hitsTotal;
  a.hitsTotal = hitsTotal;
  a.coef = s.coef;
  a.skillAmp = inst.skillAmp;
  a.canHitAir = true;
  a.auxTimer = delaySec; // wait before activating (for side columns)
  a.auxTimer2 = 0; // flash ray timer
  a.sweepStartX = world.layout.FIELD_LEFT + s.width * 0.3;
  a.sweepEndX = world.layout.FIELD_RIGHT - s.width * 0.3;
  a.vx = a.sweepStartX; // stores prevTickX for gapless sweeping strip
  a.tickAcc = sweeping ? 0 : a.tickInterval; // sweeping ticks evenly from 0..dur covering full width
  a.evolved = inst.evolved;

  let flags = 0;
  if (inst.flags.has('pulse.vuln')) flags |= AFLAG_PULSE_VULN;
  if (inst.flags.has('pulse.flash')) flags |= AFLAG_PULSE_FLASH;
  if (sweeping) flags |= AFLAG_PULSE_SWEEPING;
  a.flags = flags;
}

export function castPulse(world: World, inst: SkillInstance): boolean {
  const s = inst.stats;
  const colX = findDensestColumnX(world, true, s.width, SKILL_RANGES.pulse.baseRange);
  if (colX === null) return false;

  // Evolution: full-width advancing pulse wave from wall upward
  if (inst.flags.has('pulse.evoWave')) {
    if (world.areas.length >= SIM_LIMITS.maxAreas) return false;
    const params = getTalentDef('pulse', 'evo_wave')?.params;
    const waveH = params?.waveHeight ?? 60;
    const waveSpeed = params?.waveSpeed ?? 900;
    const waveKb = params?.waveKb ?? 40;

    const a = world.acquireArea();
    a.kind = 'pulse_wave';
    a.skillId = 'pulse';
    a.element = 'light';
    a.x = world.layout.W * 0.5;
    a.y = world.layout.WALL_Y;
    a.vy = -waveSpeed;
    a.width = world.layout.W;
    a.height = waveH;
    a.duration = 2.0;
    a.hitsTotal = Math.max(1, Math.round(s.hits * 0.5));
    a.coef = s.coef;
    a.skillAmp = inst.skillAmp;
    a.knockback = waveKb;
    a.canHitAir = true;
    a.evolved = true;
    a.flags = inst.flags.has('pulse.vuln') ? AFLAG_PULSE_VULN : 0;
    return true;
  }

  const sweeping = inst.flags.has('pulse.sweeping');
  spawnPulseColumn(world, inst, sweeping ? world.layout.FIELD_LEFT : colX, 0, sweeping);

  // Sweep talent: 2 additional side columns at ±120 after 0.1s delay
  if (inst.flags.has('pulse.sweep') && !sweeping) {
    const params = getTalentDef('pulse', 'sweep')?.params;
    const off = params?.sideOffset ?? 120;
    const delay = params?.sideDelay ?? 0.1;
    spawnPulseColumn(world, inst, colX - off, delay, false);
    spawnPulseColumn(world, inst, colX + off, delay, false);
  }

  return true;
}

export function updatePulseBeam(world: World, a: Area, dt: number): void {
  if (a.auxTimer > 0) {
    a.auxTimer = Math.max(0, a.auxTimer - dt);
    a.age = 0; // don't consume active duration during pre-delay
    return;
  }

  if ((a.flags & AFLAG_PULSE_SWEEPING) !== 0) {
    const frac = clamp(a.age / Math.max(0.01, a.duration), 0, 1);
    a.x = lerp(a.sweepStartX, a.sweepEndX, frac);
  }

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

  a.tickAcc += dt;
  while (a.hitsLeft > 0 && a.tickAcc >= a.tickInterval - 1e-6) {
    a.tickAcc = Math.max(0, a.tickAcc - a.tickInterval);
    a.hitsLeft--;

    const halfW = a.width * 0.5;
    const isSweep = (a.flags & AFLAG_PULSE_SWEEPING) !== 0;
    const minX = isSweep ? Math.min(a.vx, a.x) - halfW : a.x - halfW;
    const maxX = isSweep ? Math.max(a.vx, a.x) + halfW : a.x + halfW;
    if (isSweep) a.vx = a.x;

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
      const res = applyDamage(world, m, {
        skillId: 'pulse',
        source: 'pulse',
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
  }

  if (a.age >= a.duration && a.hitsLeft <= 0) {
    a.alive = false;
  }
}

export function updatePulseWave(world: World, a: Area, dt: number): void {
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
    // Each enemy hit by wave receives hits/2 ticks of damage + knockback 40 (03 §6)
    const ticks = Math.max(1, a.hitsTotal);
    for (let t = 0; t < ticks && m.alive; t++) {
      const res = applyDamage(world, m, {
        skillId: 'pulse',
        source: 'pulse.wave',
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
