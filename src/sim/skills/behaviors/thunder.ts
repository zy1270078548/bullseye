import { SIM_LIMITS } from '../../../config/quality';
import { SKILL_RANGES } from '../../../data/skillRanges';
import { THUNDER_EVO_TRAP } from '../../../data/skills/thunder';
import { getTalentDef } from '../../../data/skills';
import type { SkillInstance } from '../SkillInstance';
import type { Area, Monster } from '../../types';
import type { World } from '../../World';
import { applyDamage } from '../../systems/damageSystem';
import { applyHardCC } from '../../systems/statusSystem';
import {
  findEliteTarget,
  findNearestTarget,
  findRandomTarget,
  isTargetable,
  pickThreatWeightedMonster,
} from '../targeting';

const AFLAG_THUNDER_TRAP = 1 << 6;
export const AFLAG_THUNDER_STORM = 1 << 0;
export const AFLAG_THUNDER_SANCTION = 1 << 1;
export const AFLAG_THUNDER_NO_SANCTION = 1 << 2;
export const AFLAG_THUNDER_FIELD = 1 << 3;
export const AFLAG_THUNDER_ORB = 1 << 4;
export const AFLAG_THUNDER_JUDGMENT_FLASH = 1 << 5;

function computeDirectBonusPct(inst: SkillInstance): number {
  let bonus = 0;
  if (inst.flags.has('thunder.highVolt')) {
    bonus += getTalentDef('thunder', 'highVolt')?.params?.directBonusPct ?? 0.6;
  }
  if (inst.flags.has('thunder.sanction')) {
    bonus += getTalentDef('thunder', 'sanction')?.params?.directBonusPct ?? 1.0;
  }
  if (inst.flags.has('thunder.evoJudge')) {
    bonus += getTalentDef('thunder', 'evo_judge')?.params?.directBonusPct ?? 2.0;
  }
  return bonus;
}

export function spawnThunderStrike(
  world: World,
  inst: SkillInstance,
  target: Monster,
  noSanction = false,
  flash = false,
  depth = 0,
): void {
  if (world.areas.length >= SIM_LIMITS.maxAreas) return;
  const s = inst.stats;
  const a = world.acquireArea();
  a.kind = 'thunder_strike';
  a.skillId = 'thunder';
  a.element = 'lightning';
  a.x = target.x;
  a.y = target.y;
  a.r = 22;
  a.duration = Math.max(0.05, s.duration || 0.1);
  a.targetId = target.id;
  a.coef = s.coef;
  a.skillAmp = inst.skillAmp + computeDirectBonusPct(inst);
  a.canHitAir = true;
  a.depth = depth;
  a.paralyzeDur = s.paralyze;
  a.explodeRadius = s.explodeRadius;
  a.explodeCoef = s.explodeCoef;
  a.evolved = inst.evolved;

  let flags = 0;
  if (inst.flags.has('thunder.storm')) flags |= AFLAG_THUNDER_STORM;
  if (inst.flags.has('thunder.sanction')) flags |= AFLAG_THUNDER_SANCTION;
  if (!noSanction && inst.flags.has('thunder.evoTrap')) flags |= AFLAG_THUNDER_TRAP;
  if (noSanction) flags |= AFLAG_THUNDER_NO_SANCTION;
  if (inst.flags.has('thunder.field')) flags |= AFLAG_THUNDER_FIELD;
  if (inst.flags.has('thunder.orb')) flags |= AFLAG_THUNDER_ORB;
  if (flash) flags |= AFLAG_THUNDER_JUDGMENT_FLASH;
  a.flags = flags;
}

export function castThunder(world: World, inst: SkillInstance): boolean {
  const range = SKILL_RANGES.thunder.baseRange;
  const isJudgment =
    inst.flags.has('thunder.evoJudge') &&
    (inst.castCount + 1) % (getTalentDef('thunder', 'evo_judge')?.params?.everyNthCast ?? 5) === 0;

  if (isJudgment) {
    const picked = new Set<number>();
    const list = world.monsters;
    let struckAny = false;

    // Strike every elite/Boss within range
    for (let i = 0; i < list.length; i++) {
      const m = list[i]!;
      if (!isTargetable(world, m, true, range)) continue;
      if (m.rank === 'boss' || m.rank === 'elite') {
        picked.add(m.id);
        spawnThunderStrike(world, inst, m, false, !struckAny, 0);
        struckAny = true;
      }
    }

    // Plus up to 6 random other enemies within range
    const extraCount = getTalentDef('thunder', 'evo_judge')?.params?.extraTargets ?? 6;
    const pool: Monster[] = [];
    for (let i = 0; i < list.length; i++) {
      const m = list[i]!;
      if (isTargetable(world, m, true, range) && !picked.has(m.id)) {
        pool.push(m);
      }
    }
    world.rng.combat.shuffle(pool);
    const take = Math.min(extraCount, pool.length);
    for (let i = 0; i < take; i++) {
      spawnThunderStrike(world, inst, pool[i]!, false, !struckAny, 0);
      struckAny = true;
    }
    return struckAny;
  }

  const count = Math.max(1, Math.round(inst.stats.count));
  const useElite = inst.flags.has('thunder.highVolt');
  const chosen: Monster[] = [];
  const chosenIds = new Set<number>();

  for (let i = 0; i < count; i++) {
    let target: Monster | null = null;
    if (useElite && i === 0) {
      target = findEliteTarget(world, true, range);
    }
    if (!target || chosenIds.has(target.id)) {
      // Pick random distinct target within range
      const candidates: Monster[] = [];
      for (let k = 0; k < world.monsters.length; k++) {
        const m = world.monsters[k]!;
        if (isTargetable(world, m, true, range) && !chosenIds.has(m.id)) {
          candidates.push(m);
        }
      }
      if (candidates.length > 0) {
        target = pickThreatWeightedMonster(world, candidates);
      } else if (chosen.length > 0) {
        target = chosen[i % chosen.length]!;
      }
    }
    if (!target) break;
    chosen.push(target);
    chosenIds.add(target.id);
  }

  if (chosen.length === 0) return false;
  for (let i = 0; i < chosen.length; i++) {
    spawnThunderStrike(world, inst, chosen[i]!, false, false, 0);
  }
  return true;
}

/**
 * Resolves a thunder_strike once its 0.1s pre-flash finishes.
 */
export function resolveThunderStrike(world: World, a: Area): void {
  const target = world.getMonsterById(a.targetId);
  const strikeX = target ? target.x : a.x;
  const strikeY = target ? target.y : a.y;

  world.events.emit('lightning', {
    x1: strikeX,
    y1: world.layout.SPAWN_Y - 40,
    x2: strikeX,
    y2: strikeY,
    isSkyBolt: true,
    flash: (a.flags & AFLAG_THUNDER_JUDGMENT_FLASH) !== 0,
  });

  const inst = world.getSkill('thunder');
  const baseSkillAmp = inst ? inst.skillAmp : 1;

  // 1. Direct hit on target
  if (target && target.alive) {
    const res = applyDamage(world, target, {
      skillId: 'thunder',
      source: 'thunder.direct',
      element: 'lightning',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: a.coef,
      skillAmp: a.skillAmp,
      depth: a.depth,
    });
    if (res.hit && target.alive && a.paralyzeDur > 0) {
      applyHardCC(world, target, 'paralyze', a.paralyzeDur);
    }

    // Sanction: on kill by a non-sanction strike, strike 1 enemy within 120 (no further sanction)
    if (
      res.killed &&
      inst &&
      (a.flags & AFLAG_THUNDER_SANCTION) !== 0 &&
      (a.flags & AFLAG_THUNDER_NO_SANCTION) === 0
    ) {
      const range = getTalentDef('thunder', 'sanction')?.params?.sanctionRange ?? 120;
      const next = findNearestTarget(world, strikeX, strikeY, true, target.id, range);
      if (next) {
        spawnThunderStrike(world, inst, next, true, false, a.depth + 1);
      }
    }
  }

  if ((a.flags & AFLAG_THUNDER_TRAP) !== 0 && world.areas.length < SIM_LIMITS.maxAreas) {
    const trap = world.acquireArea();
    trap.kind = 'thunder_trap';
    trap.skillId = 'thunder';
    trap.element = 'lightning';
    trap.x = strikeX;
    trap.y = Math.min(
      world.layout.WALL_Y - 30,
      strikeY + (target?.atWall ? 0 : THUNDER_EVO_TRAP.radius),
    );
    trap.duration = THUNDER_EVO_TRAP.trapDur;
    trap.r = THUNDER_EVO_TRAP.radius;
    trap.coef = THUNDER_EVO_TRAP.coef;
    trap.skillAmp = baseSkillAmp;
    trap.paralyzeDur = a.paralyzeDur;
    trap.canHitAir = true;
    trap.depth = a.depth + 1;
  }

  // 2. Magnetic Storm AoE (uses baseSkillAmp + explodeCoef, 50% paralyze duration)
  if ((a.flags & AFLAG_THUNDER_STORM) !== 0 && a.explodeRadius > 0 && a.explodeCoef > 0) {
    world.events.emit('explosion', {
      x: strikeX,
      y: strikeY,
      r: a.explodeRadius,
      element: 'lightning',
      skillId: 'thunder',
    });
    const hits = world.monsterGrid.queryCircle(
      strikeX,
      strikeY,
      a.explodeRadius,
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
        skillId: 'thunder',
        source: 'thunder.storm',
        element: 'lightning',
        delivery: 'instant',
        canHitAir: true,
        isDot: false,
        isPrimary: false,
        coef: a.explodeCoef,
        skillAmp: baseSkillAmp,
        depth: a.depth + 1,
      });
      if (res.hit && m.alive && a.paralyzeDur > 0) {
        applyHardCC(world, m, 'paralyze', a.paralyzeDur * 0.5);
      }
    }
  }

  // 3. Electric field (3s zone, r=55, tick 0.5s, 0.25 coef, 0.2s paralyze)
  if ((a.flags & AFLAG_THUNDER_FIELD) !== 0 && world.areas.length < SIM_LIMITS.maxAreas) {
    const params = getTalentDef('thunder', 'field')?.params;
    const f = world.acquireArea();
    f.kind = 'electric_field';
    f.skillId = 'thunder';
    f.element = 'lightning';
    f.x = strikeX;
    f.y = strikeY;
    f.r = params?.fieldRadius ?? 55;
    f.duration = params?.fieldDur ?? 3;
    f.tickInterval = params?.fieldTick ?? 0.5;
    f.coef = params?.fieldCoef ?? 0.25;
    f.paralyzeDur = params?.fieldPara ?? 0.2;
    f.skillAmp = baseSkillAmp;
    f.canHitAir = true;
    f.depth = a.depth + 1;
  }

  // 4. Lightning Orb (25% chance, drifts upward 4s, zaps 1 enemy in 120 every 0.5s for 0.4 coef)
  if ((a.flags & AFLAG_THUNDER_ORB) !== 0 && world.areas.length < SIM_LIMITS.maxAreas) {
    const params = getTalentDef('thunder', 'orb')?.params;
    const chance = params?.orbChance ?? 0.25;
    if (world.rng.combat.chance(chance)) {
      const orb = world.acquireArea();
      orb.kind = 'lightning_orb';
      orb.skillId = 'thunder';
      orb.element = 'lightning';
      orb.x = strikeX;
      orb.y = strikeY;
      orb.vy = -48;
      orb.r = params?.orbRange ?? 120;
      orb.duration = params?.orbDur ?? 4;
      orb.tickInterval = params?.orbTick ?? 0.5;
      orb.coef = params?.orbCoef ?? 0.4;
      orb.skillAmp = baseSkillAmp;
      orb.canHitAir = true;
      orb.depth = a.depth + 1;
    }
  }
}

export function tickElectricField(world: World, a: Area): void {
  const hits = world.monsterGrid.queryCircle(a.x, a.y, a.r, world.scratchMonstersB, true);
  const snap: Monster[] = [];
  for (let i = 0; i < hits.length; i++) {
    if (hits[i]!.alive) snap.push(hits[i]!);
  }
  for (let i = 0; i < snap.length; i++) {
    const m = snap[i]!;
    if (!m.alive) continue;
    const res = applyDamage(world, m, {
      skillId: 'thunder',
      source: a.kind === 'thunder_trap' ? 'thunder.trap' : 'thunder.field',
      element: 'lightning',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: false,
      coef: a.coef,
      skillAmp: a.skillAmp,
      depth: a.depth,
    });
    if (res.hit && m.alive && a.paralyzeDur > 0) {
      applyHardCC(world, m, 'paralyze', a.paralyzeDur);
    }
  }
}

export function tickLightningOrb(world: World, a: Area): void {
  const target = findNearestTarget(world, a.x, a.y, true, 0, a.r) ?? findRandomTarget(world, true);
  if (!target) return;
  const dx = target.x - a.x;
  const dy = target.y - a.y;
  if (dx * dx + dy * dy > (a.r + target.r) * (a.r + target.r)) return;

  world.events.emit('lightning', {
    x1: a.x,
    y1: a.y,
    x2: target.x,
    y2: target.y,
    isSkyBolt: false,
  });

  applyDamage(world, target, {
    skillId: 'thunder',
    source: 'thunder.orb',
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
