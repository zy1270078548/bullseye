import { describe, expect, it } from 'vitest';
import { applyDamage } from '../src/sim/systems/damageSystem';
import { updateMovementSystem } from '../src/sim/systems/movementSystem';
import {
  applyBurn,
  applyHardCC,
  applyKnockback,
  applyPull,
  applySlow,
  applyVuln,
  updateStatusSystem,
} from '../src/sim/systems/statusSystem';
import { buildImmuneMask, type DamageEvent, type Monster } from '../src/sim/types';
import { World } from '../src/sim/World';

function makeDummy(world: World, overrides: Partial<Monster> = {}): Monster {
  const m = world.acquireMonster();
  m.x = 270;
  m.baseX = 270;
  m.y = 400;
  m.r = 20;
  m.mass = 1;
  m.hp = 10000;
  m.maxHp = 10000;
  m.baseSpeed = 40;
  Object.assign(m, overrides);
  return m;
}

describe('M1-2 damageSystem', () => {
  it('computes every independent damage multiplier accurately', () => {
    const world = new World({ seed: 100 });
    world.player.atk = 100;
    world.player.critRate = 0; // disable crit for exact math
    world.player.globalDmgPct = 0.25; // globalAmp = 1.25

    const m = makeDummy(world, {
      resist: { fire: 1.5 }, // elem = 1.5
      projectileReduction: 0.4, // proj = 0.6
    });
    applyVuln(m, 'pulse', 0.15, 5);
    applyVuln(m, 'pulse', 0.1, 5); // same source -> stays 0.15
    applyVuln(m, 'nova', 0.25, 5); // different source -> adds to 0.40 (vuln = 1.4)

    const ev: DamageEvent = {
      skillId: 'fireball',
      source: 'fireball',
      element: 'fire',
      delivery: 'projectile',
      canHitAir: false,
      isDot: false,
      isPrimary: true,
      coef: 2.0, // raw = 200
      skillAmp: 1.4,
      condMul: 1.5,
    };

    const res = applyDamage(world, m, ev);
    // 200 * 1.4 * 1.25 * 1.5 * 1.5 * 1.4 * 1.0 * 0.6 = 661.5 -> 662
    expect(res.dealt).toBe(662);
    expect(m.hp).toBe(10000 - 662);
    expect(world.stats.damageBySkill.fireball).toBe(662);

    // Non-projectile ignores projectileReduction
    const resInstant = applyDamage(world, m, { ...ev, delivery: 'instant' });
    // 200 * 1.4 * 1.25 * 1.5 * 1.5 * 1.4 * 1.0 * 1.0 = 1102.5 -> 1103
    expect(resInstant.dealt).toBe(1103);
  });

  it('crit rate over 10000 hits stays within 1% error and DoT never crits', () => {
    const world = new World({ seed: 2026 });
    world.player.critRate = 0.25;
    world.player.critDmg = 1.5;

    const m = makeDummy(world, { hp: 1e9, maxHp: 1e9 });
    let crits = 0;
    for (let i = 0; i < 10000; i++) {
      const r = applyDamage(world, m, {
        skillId: 'missile',
        source: 'missile',
        element: 'arcane',
        delivery: 'projectile',
        canHitAir: true,
        isDot: false,
        isPrimary: true,
        coef: 1,
      });
      if (r.isCrit) crits++;
    }
    const rate = crits / 10000;
    expect(Math.abs(rate - 0.25)).toBeLessThan(0.01);

    // DoT never crits even with 100% critRate
    world.player.critRate = 1.0;
    const dotRes = applyDamage(world, m, {
      skillId: 'fireball',
      source: 'fireball.burn',
      element: 'fire',
      delivery: 'instant',
      canHitAir: true,
      isDot: true,
      isPrimary: false,
      coef: 1,
    });
    expect(dotRes.isCrit).toBe(false);
    expect(dotRes.dealt).toBe(100);
  });

  it('handles immunity, projectile interception, flying check, shield absorption, and depth>=3 guard', () => {
    const world = new World({ seed: 7 });
    world.player.critRate = 0;

    let immuneCount = 0;
    let interceptCount = 0;
    world.events.on('immune', () => immuneCount++);
    world.events.on('intercept', () => interceptCount++);

    // Element immunity -> immune event, 0 dmg
    const fireImmune = makeDummy(world, { resist: { fire: 0 } });
    const rImm = applyDamage(world, fireImmune, {
      skillId: 'fireball',
      source: 'fireball',
      element: 'fire',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 2,
    });
    expect(rImm.immune).toBe(true);
    expect(rImm.dealt).toBe(0);
    expect(immuneCount).toBe(1);

    // Projectile interception
    const earthBoss = makeDummy(world, { interceptProjectile: true });
    const rInt = applyDamage(world, earthBoss, {
      skillId: 'missile',
      source: 'missile',
      element: 'arcane',
      delivery: 'projectile',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 2,
    });
    expect(rInt.intercepted).toBe(true);
    expect(interceptCount).toBe(1);

    // Flying ignores ground-only skill
    const bat = makeDummy(world, { flying: true, hp: 200, maxHp: 200 });
    const rAirMiss = applyDamage(world, bat, {
      skillId: 'fireball',
      source: 'fireball',
      element: 'fire',
      delivery: 'projectile',
      canHitAir: false,
      isDot: false,
      isPrimary: true,
      coef: 5,
    });
    expect(rAirMiss.hit).toBe(false);
    expect(bat.hp).toBe(200);

    // Shield absorbs before HP
    const shielded = makeDummy(world, { hp: 500, maxHp: 500, shield: 120, maxShield: 120 });
    const rSh = applyDamage(world, shielded, {
      skillId: 'missile',
      source: 'missile',
      element: 'arcane',
      delivery: 'projectile',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 2, // 200 dmg
    });
    expect(rSh.shieldAbsorbed).toBe(120);
    expect(rSh.hpLost).toBe(80);
    expect(shielded.shield).toBe(0);
    expect(shielded.hp).toBe(420);

    // Recursion depth >= 3 stops derived onHit / onKill hooks
    let derivedCalls = 0;
    world.setHooks({
      onDamageHit: () => derivedCalls++,
      onMonsterKilled: () => derivedCalls++,
    });
    const fragile = makeDummy(world, { hp: 10, maxHp: 10 });
    applyDamage(world, fragile, {
      skillId: 'fireball',
      source: 'fireball.spread',
      element: 'fire',
      delivery: 'instant',
      canHitAir: false,
      isDot: false,
      isPrimary: false,
      coef: 1,
      depth: 3,
    });
    expect(fragile.alive).toBe(false);
    expect(derivedCalls).toBe(0);
  });
});

describe('M1-2 statusSystem & CC diminishing returns', () => {
  it('applies Boss freeze DR 0.25 x (1 / 0.6 / 0.35 / 0.2) and resets after 2s without CC', () => {
    const world = new World({ seed: 11 });
    const boss = makeDummy(world, { rank: 'boss', ccScale: 0.25 });

    // 1st freeze (base 2s): 2 * 0.25 * 1.0 = 0.5s
    const d1 = applyHardCC(world, boss, 'freeze', 2.0);
    expect(d1).toBeCloseTo(0.5, 5);

    // Advance 0.6s so freeze finishes, still well inside 2s DR window
    for (let i = 0; i < 36; i++) updateStatusSystem(world, 1 / 60);
    expect(boss.freezeT).toBe(0);

    // 2nd freeze: 2 * 0.25 * 0.6 = 0.3s
    const d2 = applyHardCC(world, boss, 'freeze', 2.0);
    expect(d2).toBeCloseTo(0.3, 5);
    for (let i = 0; i < 24; i++) updateStatusSystem(world, 1 / 60);

    // 3rd freeze: 2 * 0.25 * 0.35 = 0.175s
    const d3 = applyHardCC(world, boss, 'freeze', 2.0);
    expect(d3).toBeCloseTo(0.175, 5);
    for (let i = 0; i < 18; i++) updateStatusSystem(world, 1 / 60);

    // 4th freeze: 2 * 0.25 * 0.2 = 0.1s
    const d4 = applyHardCC(world, boss, 'freeze', 2.0);
    expect(d4).toBeCloseTo(0.1, 5);

    // 5th freeze stays floored at 0.2
    for (let i = 0; i < 12; i++) updateStatusSystem(world, 1 / 60);
    const d5 = applyHardCC(world, boss, 'freeze', 2.0);
    expect(d5).toBeCloseTo(0.1, 5);

    // Wait 2.5s after CC ends -> DR resets to 1.0
    for (let i = 0; i < 160; i++) updateStatusSystem(world, 1 / 60);
    const dReset = applyHardCC(world, boss, 'freeze', 2.0);
    expect(dReset).toBeCloseTo(0.5, 5);
  });

  it('emits immune event on status immunity and keeps highest burn DPS', () => {
    const world = new World({ seed: 22 });
    world.player.critRate = 0;

    let immuneEvents = 0;
    world.events.on('immune', (ev) => {
      if (ev.reason === 'status') immuneEvents++;
    });

    const immuneMob = makeDummy(world, { immuneMask: buildImmuneMask(['freeze', 'burn']) });
    expect(applyHardCC(world, immuneMob, 'freeze', 1.0)).toBe(0);
    expect(applyBurn(world, immuneMob, 0.5, 3, 'fireball')).toBe(false);
    expect(immuneEvents).toBe(2);

    // Burn keeps higher DPS and ticks every 0.5s
    const normalMob = makeDummy(world, { hp: 1000, maxHp: 1000 });
    applyBurn(world, normalMob, 0.2, 2.0, 'fireball', 1);
    applyBurn(world, normalMob, 0.5, 1.0, 'fireball', 1); // higher DPS kept, dur stays 2.0s
    expect(normalMob.burnDps).toBe(0.5);
    expect(normalMob.burnT).toBe(2.0);

    // 1.0s => 2 ticks of 0.5s * 0.5 coef * 100 ATK = 50 total damage
    for (let i = 0; i < 60; i++) updateStatusSystem(world, 1 / 60);
    expect(normalMob.hp).toBe(950);

    // Slow takes max pct & max dur
    applySlow(world, normalMob, 0.3, 2.0);
    applySlow(world, normalMob, 0.2, 4.0);
    expect(normalMob.slowPct).toBe(0.3);
    expect(normalMob.slowT).toBe(4.0);
  });

  it('handles knockback mass scaling, pull Boss immunity, and ground separation', () => {
    const world = new World({ seed: 33 });
    const light = makeDummy(world, { x: 200, y: 400, mass: 1, baseSpeed: 0 });
    const heavy = makeDummy(world, { x: 350, y: 400, mass: 16, baseSpeed: 0 });
    const boss = makeDummy(world, { x: 450, y: 400, rank: 'boss', mass: 20, baseSpeed: 0 });

    applyKnockback(world, light, 100);
    applyKnockback(world, heavy, 100);
    // heavy mass >= 10 -> 0.3x / sqrt(16) = 7.5 vs light 100 / 1 = 100
    expect(light.kbVy).toBeCloseTo(-100, 4);
    expect(heavy.kbVy).toBeCloseTo(-7.5, 4);

    // Boss immune to pull
    expect(applyPull(boss, 270, 300, 300, true)).toBe(false);
    expect(applyPull(light, 270, 300, 300, false)).toBe(true);

    // Step movement and check light moved upward from knockback
    updateMovementSystem(world, 1 / 60);
    expect(light.y).toBeLessThan(400);

    // Overlapping ground monsters separate cleanly
    const a = makeDummy(world, { x: 120, y: 500, r: 20, baseSpeed: 0 });
    const b = makeDummy(world, { x: 122, y: 500, r: 20, baseSpeed: 0 });
    updateMovementSystem(world, 1 / 60);
    expect(Math.abs(b.x - a.x)).toBeGreaterThan(2);
  });
});
