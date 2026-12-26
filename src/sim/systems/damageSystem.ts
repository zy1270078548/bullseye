import { JUICE_TIMING, STATUS_BALANCE } from '../../data/balance';
import type { DamageEvent, DamageResult, Monster } from '../types';
import type { World } from '../World';
import { computeTotalVuln } from './statusSystem';

const EMPTY_RESULT: DamageResult = {
  hit: false,
  dealt: 0,
  shieldAbsorbed: 0,
  hpLost: 0,
  isCrit: false,
  isBig: false,
  killed: false,
  immune: false,
  intercepted: false,
};

/**
 * Single authoritative damage pipeline (02 §4).
 * Computes raw * skillAmp * globalAmp * cond * elem * vuln * crit * proj,
 * handles immunity, projectile interception, shield absorption, hit/kill events,
 * recursion depth cap (depth >= 3), and per-skill damage stats.
 */
export function applyDamage(world: World, target: Monster, ev: DamageEvent): DamageResult {
  // A lethal hit may trigger splash before the outer hit has dispatched its kill.
  if (!target.alive || target.hp <= 0) return EMPTY_RESULT;

  // Flying monsters can only be damaged by anti-air attacks
  if (target.flying && !ev.canHitAir) {
    return EMPTY_RESULT;
  }

  const elemMul = target.resist[ev.element] ?? 1;

  // 1. Immunity (invulnerable phase, ghost blink phase vs projectiles, or 0 element multiplier)
  const ghostProjImmune = target.phaseT > 0 && ev.delivery === 'projectile';
  if (target.immuneAll || elemMul === 0 || ghostProjImmune) {
    world.events.emit('immune', {
      targetId: target.id,
      x: target.x,
      y: target.y,
      reason: 'damage',
    });
    return {
      hit: false,
      dealt: 0,
      shieldAbsorbed: 0,
      hpLost: 0,
      isCrit: false,
      isBig: false,
      killed: false,
      immune: true,
      intercepted: false,
    };
  }

  // 2. Projectile interception (e.g. Earth Lord boss)
  if (target.interceptProjectile && ev.delivery === 'projectile') {
    world.events.emit('intercept', {
      targetId: target.id,
      x: target.x,
      y: target.y,
    });
    return {
      hit: false,
      dealt: 0,
      shieldAbsorbed: 0,
      hpLost: 0,
      isCrit: false,
      isBig: false,
      killed: false,
      immune: false,
      intercepted: true,
    };
  }

  // Negative element multiplier (e.g. Water Elemental healed by ice)
  if (elemMul < 0) {
    const heal = Math.max(
      1,
      Math.round(
        world.player.atk * ev.coef * (ev.skillAmp ?? 1) * (1 + world.player.globalDmgPct) * -elemMul,
      ),
    );
    target.hp = Math.min(target.maxHp, target.hp + heal);
    world.events.emit('heal', {
      targetId: target.id,
      x: target.x,
      y: target.y,
      amount: heal,
    });
    return {
      hit: true,
      dealt: 0,
      shieldAbsorbed: 0,
      hpLost: 0,
      isCrit: false,
      isBig: false,
      killed: false,
      immune: false,
      intercepted: false,
    };
  }

  // 3. Damage formula across all independent multipliers + Gem conditional bonuses (06 §4)
  const raw = world.player.atk * ev.coef;
  const skillAmp = ev.skillAmp ?? 1;
  let gemGlobalBonus = 0;
  if (world.hasGem('first_strike') && world.wave.current >= 1 && world.wave.current <= 5) {
    gemGlobalBonus += world.getGemValue('first_strike', 0.3);
  }
  const isBossWave = world.stage.endless
    ? world.wave.current > 0 && world.wave.current % 10 === 0
    : world.wave.current >= world.stage.waves;
  if (world.hasGem('last_stand') && isBossWave) {
    gemGlobalBonus += world.getGemValue('last_stand', 0.25);
  }
  const globalAmp = 1 + world.player.globalDmgPct + gemGlobalBonus;
  const isEmberBurn = world.hasGem('ember') && ev.isDot && ev.source.endsWith('.burn');
  let gemCondMul = 1;
  if (world.equippedGems.size > 0) {
    if (
      world.hasGem('giant_slayer') &&
      target.maxHp > 0 &&
      target.hp / target.maxHp >= 0.7
    ) {
      gemCondMul *= 1 + world.getGemValue('giant_slayer', 0.22);
    }
    if (
      world.hasGem('finisher') &&
      target.maxHp > 0 &&
      target.hp / target.maxHp <= 0.3
    ) {
      gemCondMul *= 1 + world.getGemValue('finisher', 0.3);
    }
    if (world.hasGem('shield_breaker') && target.shield > 0) {
      gemCondMul *= 1 + world.getGemValue('shield_breaker', 0.6);
    }
    if (world.hasGem('air_hunter') && target.flying) {
      gemCondMul *= 1 + world.getGemValue('air_hunter', 0.3);
    }
  }
  let fusionCondMul = 1;
  if (world.fusions.size > 0) {
    if (
      world.hasFusion('superconduct') &&
      ev.skillId === 'thunder' &&
      ev.isPrimary &&
      (target.freezeT > 0 || target.slowT > 0)
    ) {
      fusionCondMul *= 1.8;
    }
    if (world.hasFusion('prism_gale') && ev.skillId === 'hurricane' && ev.isPrimary) {
      fusionCondMul *= 1.5;
    }
    if (
      world.hasFusion('frost_thunder') &&
      ev.skillId === 'chain' &&
      (target.freezeT > 0 || target.slowT > 0)
    ) {
      fusionCondMul *= 1.6;
    }
  }
  const emberMul = isEmberBurn ? 1 + world.getGemValue('ember', 0.5) : 1;
  const cond = (ev.condMul ?? 1) * emberMul * gemCondMul * fusionCondMul;
  const vuln = 1 + computeTotalVuln(target);
  const canCrit = !ev.isDot || isEmberBurn;
  const isCrit = canCrit && world.rng.combat.chance(world.player.critRate);
  const crit = isCrit ? world.player.critDmg : 1;
  const effProjRed = Math.min(0.95, target.projectileReduction + target.tempProjRed);
  const proj = ev.delivery === 'projectile' ? Math.max(0, 1 - effProjRed) : 1;

  const final = Math.max(
    1,
    Math.round(raw * skillAmp * globalAmp * cond * elemMul * vuln * crit * proj),
  );

  // 4. Shield absorbs first, then HP
  const before = target.hp + target.shield;
  let shieldAbsorbed = 0;
  let hpLost = final;
  if (target.shield > 0) {
    shieldAbsorbed = Math.min(target.shield, final);
    target.shield -= shieldAbsorbed;
    hpLost = final - shieldAbsorbed;
  }
  target.hp -= hpLost;

  // Executioner gem (处决者): crits have a chance to instantly execute non-Boss enemies
  let executed = false;
  if (
    !world.monsterGodMode &&
    !ev.isDot &&
    isCrit &&
    target.rank !== 'boss' &&
    target.hp > 0 &&
    world.hasGem('executioner') &&
    world.rng.combat.chance(world.getGemValue('executioner', 0.025))
  ) {
    target.shield = 0;
    target.hp = 0;
    executed = true;
  }

  // Debug Monster God Mode: preserve all damage numbers, crits & effects, never die
  if (world.monsterGodMode && target.hp <= 0) {
    target.hp = 1;
  }

  // Hit visual flash & squash (not triggered by DoT)
  if (!ev.isDot) {
    target.flashT = 0.1;
    target.squashT = 0.08;
  }

  // Count actual shield and health removed, including an execution, without overkill.
  world.stats.damageBySkill[ev.skillId] =
    (world.stats.damageBySkill[ev.skillId] ?? 0) + (before - target.shield - Math.max(0, target.hp));

  const isBig = executed || (!ev.isDot && final >= target.maxHp * JUICE_TIMING.bigDamageHpRatio);
  world.events.emit('hit', {
    targetId: target.id,
    source: ev.source,
    x: target.x,
    y: target.y,
    amount: final,
    isCrit,
    isBig,
    isDot: ev.isDot,
    element: ev.element,
    skillId: ev.skillId,
  });

  const depth = ev.depth ?? 0;
  const killed = target.hp <= 0;

  const result: DamageResult = {
    hit: true,
    dealt: final,
    shieldAbsorbed,
    hpLost,
    isCrit,
    isBig,
    killed,
    immune: false,
    intercepted: false,
  };

  // onHit hooks (non-DoT and guarded by recursion depth < 3)
  if (!ev.isDot && depth < STATUS_BALANCE.maxDerivedDepth) {
    world.getHooks().onDamageHit?.(world, target, ev, result);
  }

  if (killed && target.alive) {
    killMonster(world, target, ev);
  }

  return result;
}

export function killMonster(world: World, target: Monster, ev: DamageEvent): void {
  if (!target.alive) return;
  target.alive = false;
  target.hp = 0;

  world.stats.kills++;
  if (target.rank === 'elite') world.stats.elitesKilled++;
  if (target.rank === 'boss') world.stats.bossesKilled++;

  const gainedXp = target.xp * (1 + world.player.xpGainPct);
  world.progression.xp += gainedXp;

  world.events.emit('kill', {
    targetId: target.id,
    defId: target.defId,
    rank: target.rank,
    x: target.x,
    y: target.y,
    r: target.r,
    xp: target.xp,
  });

  const depth = ev.depth ?? 0;
  if (depth < STATUS_BALANCE.maxDerivedDepth || target.rank === 'elite') {
    world.getHooks().onMonsterKilled?.(world, target, ev);
  }
}
