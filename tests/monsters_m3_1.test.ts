import { describe, expect, it } from 'vitest';
import { MONSTERS, REGULAR_MONSTER_IDS } from '../src/data/monsters';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { applyDamage } from '../src/sim/systems/damageSystem';
import { spawnMonster } from '../src/sim/systems/spawnSystem';
import { applyHardCC, applyKnockback } from '../src/sim/systems/statusSystem';
import type { World } from '../src/sim/World';

function bareWorld(seed = 42): World {
  const w = createBattleWorld(
    { seed, bare: true },
    { updateWave: undefined, updateSpawn: undefined },
  );
  w.player.critRate = 0;
  return w;
}

function stepSec(w: World, sec: number): void {
  const n = Math.round(sec * 60);
  for (let i = 0; i < n; i++) w.step(1 / 60);
}

describe('M3-1 All 13 Monsters & Traits', () => {
  it('defines all 13 regular monster types', () => {
    expect(REGULAR_MONSTER_IDS.length).toBe(13);
  });

  it('splitter spawns 2 small slimes at 50% HP on death', () => {
    const w = bareWorld();
    const sp = spawnMonster(w, 'splitter', 270, 400);
    applyDamage(w, sp, {
      skillId: 'missile',
      source: 'missile',
      element: 'arcane',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 100,
    });
    w.step(1 / 60);
    const slimes = w.monsters.filter((m) => m.defId === 'slime');
    expect(slimes.length).toBe(2);
    expect(slimes[0]!.maxHp).toBe(Math.round(MONSTERS.slime.hp * 0.5));
  });

  it('archer stops at range 260 and shoots visible arrow projectile that damages wall', () => {
    const w = bareWorld();
    const arch = spawnMonster(w, 'archer', 270, w.layout.WALL_Y - 260);
    w.step(1 / 60);
    expect(arch.atWall).toBe(true);
    expect(w.enemyProjectiles.length).toBe(1);
    expect(w.enemyProjectiles[0]!.kind).toBe('arrow');

    const wallBefore = w.wall.hp;
    stepSec(w, 0.7);
    expect(w.wall.hp).toBe(wallBefore - 20);
  });

  it('bomber self-destructs on wall AND damages nearby monsters for 30% maxHp when killed by player', () => {
    // 1. Killed by player -> 30% maxHp blast to neighbors
    const w = bareWorld();
    const bomb = spawnMonster(w, 'bomber', 270, 400);
    const tank = spawnMonster(w, 'golem', 310, 400, { hpOverride: 10000 });
    w.monsterGrid.rebuild(w.monsters);

    applyDamage(w, bomb, {
      skillId: 'missile',
      source: 'missile',
      element: 'arcane',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 50,
    });
    expect(bomb.alive).toBe(false);
    // Tank lost 30% of 10000 = 3000 HP
    expect(tank.hp).toBe(7000);

    // 2. Wall self-destruct
    const w2 = bareWorld();
    const bomb2 = spawnMonster(w2, 'bomber', 270, w2.layout.WALL_Y - 4);
    const hpBefore = w2.wall.hp;
    stepSec(w2, 0.1);
    expect(bomb2.alive).toBe(false);
    expect(w2.wall.hp).toBe(hpBefore - 125);
  });

  it('armor slime reduces projectile damage by 70% and is immune to knockback', () => {
    const w = bareWorld();
    const arm = spawnMonster(w, 'armor', 270, 400);
    const resProj = applyDamage(w, arm, {
      skillId: 'missile',
      source: 'missile',
      element: 'arcane',
      delivery: 'projectile',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 1,
    });
    expect(resProj.dealt).toBe(30); // 70% reduction

    const resInst = applyDamage(w, arm, {
      skillId: 'thunder',
      source: 'thunder',
      element: 'lightning',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 1,
    });
    expect(resInst.dealt).toBe(100);
    expect(applyKnockback(w, arm, 100)).toBe(false);
  });

  it('shaman heals nearby allies 6% every 3s, and horn buffs speed +30% within 150', () => {
    const w = bareWorld();
    const shaman = spawnMonster(w, 'shaman', 270, 400);
    const injured = spawnMonster(w, 'big', 320, 400, { hpOverride: 1000 });
    injured.hp = 500;
    shaman.baseSpeed = 0;
    injured.baseSpeed = 0;
    w.monsterGrid.rebuild(w.monsters);

    let healed = 0;
    w.events.on('heal', (e) => {
      if (e.targetId === injured.id) healed += e.amount;
    });

    stepSec(w, 3.1);
    expect(healed).toBe(60); // 6% of 1000
    expect(injured.hp).toBe(560);

    // Horn goblin speed aura
    const horn = spawnMonster(w, 'horn', 270, 400);
    horn.baseSpeed = 0;
    w.step(1 / 60);
    expect(injured.speedAuraMul).toBeCloseTo(1.3, 4);
  });

  it('ghost blinks +90 every 4s and becomes projectile-immune for 0.5s (physical 0.5x, light 1.5x)', () => {
    const w = bareWorld();
    const ghost = spawnMonster(w, 'ghost', 270, 300);
    ghost.baseSpeed = 0;
    stepSec(w, 4.05);
    expect(ghost.y).toBeGreaterThanOrEqual(389);
    expect(ghost.phaseT).toBeGreaterThan(0.3);

    // Projectile immune during phaseT
    const rProj = applyDamage(w, ghost, {
      skillId: 'missile',
      source: 'missile',
      element: 'arcane',
      delivery: 'projectile',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 1,
    });
    expect(rProj.immune).toBe(true);

    // Instant light hits for 1.5x even during phaseT
    const rLight = applyDamage(w, ghost, {
      skillId: 'pulse',
      source: 'pulse',
      element: 'light',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 1,
    });
    expect(rLight.dealt).toBe(150);
  });

  it('golem regens 1% per 3s with 0.5 ccScale and physical 0.5x / lightning 1.5x; drake is flying ranged ice-immune fire-weak', () => {
    const w = bareWorld();
    const golem = spawnMonster(w, 'golem', 270, 400);
    golem.hp = 2000;
    stepSec(w, 3.0);
    expect(Math.round(golem.hp)).toBe(2000 + Math.round(MONSTERS.golem.hp * 0.01));
    expect(applyHardCC(w, golem, 'stun', 1.0)).toBeCloseTo(0.5, 4);

    const drake = spawnMonster(w, 'drake', 270, w.layout.WALL_Y - 220);
    expect(drake.flying).toBe(true);
    const rIce = applyDamage(w, drake, {
      skillId: 'ice',
      source: 'ice',
      element: 'ice',
      delivery: 'projectile',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 1,
    });
    expect(rIce.immune).toBe(true);

    const rFire = applyDamage(w, drake, {
      skillId: 'missile',
      source: 'missile',
      element: 'fire',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 1,
    });
    expect(rFire.dealt).toBe(150);

    w.step(1 / 60);
    expect(w.enemyProjectiles.some((p) => p.kind === 'ice_breath')).toBe(true);
  });
});
