import { describe, expect, it } from 'vitest';
import { getBossDef } from '../src/data/bosses';
import { getSkillDef } from '../src/data/skills';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { castFireball } from '../src/sim/skills/behaviors/fireball';
import { castIce } from '../src/sim/skills/behaviors/ice';
import { castLog } from '../src/sim/skills/behaviors/log';
import { castMissile } from '../src/sim/skills/behaviors/missile';
import { applyDamage } from '../src/sim/systems/damageSystem';
import { spawnMonster } from '../src/sim/systems/spawnSystem';
import {
  applyBurn,
  applyHardCC,
  applyKnockback,
  applyPull,
  applySlow,
} from '../src/sim/systems/statusSystem';
import { startWave } from '../src/sim/systems/waveSystem';
import type { StageDef } from '../src/sim/types';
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

describe('M3-3 All 6 Bosses & Dual Boss Mechanics', () => {
  it('Slime King: summons slimes, charges+leaps 80px, P2 speed x1.5, splits into 2 Slime Princes and wins only after both die', () => {
    const w = createBattleWorld({ seed: 10, bare: true }, { updateSpawn: undefined });
    w.player.critRate = 0;
    w.wave.current = 20;
    w.wave.total = 20;
    w.wave.bossExpected = 1;
    w.wave.bossSpawnedCount = 0;

    const king = spawnMonster(w, 'slime_king', 270, 260, { boss: true });
    const kingMaxHp = king.maxHp;
    expect(w.wave.bossSpawnedCount).toBe(1);

    let shakes = 0;
    let phase2Count = 0;
    w.events.on('shake', () => shakes++);
    w.events.on('bossPhase', () => phase2Count++);

    // Step 6.1s -> first summon triggers (4 slimes)
    stepSec(w, 6.1);
    const slimes = w.monsters.filter((m) => m.defId === 'slime');
    expect(slimes.length).toBeGreaterThanOrEqual(4);

    // Step through leap charge (firstAt = 9s, charge = 1s -> completes around t=10s)
    const yBeforeLeap = king.y;
    stepSec(w, 4.2);
    expect(shakes).toBeGreaterThan(0);
    expect(king.y).toBeGreaterThanOrEqual(yBeforeLeap + 75);

    // Trigger P2 (<= 50% HP) -> speed x1.5 & bossPhase event
    const p1Speed = king.baseSpeed;
    king.hp = king.maxHp * 0.45;
    w.step(1 / 60);
    expect(king.bossPhase).toBe(2);
    expect(phase2Count).toBe(1);
    expect(king.baseSpeed).toBeCloseTo(p1Speed * 1.5, 4);

    // Kill Slime King -> splits into 2 Slime Princes (10% maxHp, r=45, rank=boss), run NOT yet won!
    applyDamage(w, king, {
      skillId: 'meteor',
      source: 'test',
      element: 'physical',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 2000,
    });
    w.step(1 / 60);

    const princes = w.monsters.filter((m) => m.alive && m.defId === 'slime_prince');
    expect(princes.length).toBe(2);
    expect(princes[0]!.maxHp).toBe(Math.round(kingMaxHp * 0.1));
    expect(princes[0]!.r).toBe(45);
    expect(princes[0]!.rank).toBe('boss');
    expect(w.state).toBe('playing');

    // Kill 1st prince -> still playing!
    applyDamage(w, princes[0]!, {
      skillId: 'meteor',
      source: 'test',
      element: 'physical',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 500,
    });
    w.step(1 / 60);
    expect(w.state).toBe('playing');

    // Kill 2nd prince -> NOW victory triggers!
    applyDamage(w, princes[1]!, {
      skillId: 'meteor',
      source: 'test',
      element: 'physical',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 500,
    });
    w.step(1 / 60);
    expect(w.state).toBe('won');
  });

  it('Demon Slime: 40% proj red, temporary hit-count shield, spits acid within range 180', () => {
    const w = bareWorld();
    const demon = spawnMonster(w, 'demon_slime', 270, w.layout.WALL_Y - 150, { boss: true });
    const def = getBossDef('demon_slime')!;
    const threshold = def.hitShieldThreshold![0];
    const shieldPct = def.hitShieldPct!;
    const shieldDur = def.hitShieldDur!;

    // 40% projectile reduction
    const projHit = applyDamage(w, demon, {
      skillId: 'missile',
      source: 'missile',
      element: 'arcane',
      delivery: 'projectile',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 1,
    });
    expect(projHit.dealt).toBe(60);

    // Remaining hits -> reaches threshold -> gains temporary shield
    for (let i = 0; i < threshold - 1; i++) {
      applyDamage(w, demon, {
        skillId: 'missile',
        source: 'missile',
        element: 'arcane',
        delivery: 'instant',
        canHitAir: true,
        isDot: false,
        isPrimary: true,
        coef: 1,
      });
    }
    expect(demon.shield).toBe(Math.round(demon.maxHp * shieldPct));
    expect(demon.tempShieldT).toBeCloseTo(shieldDur, 2);

    // Shield expires after shieldDur
    stepSec(w, shieldDur + 0.1);
    expect(demon.shield).toBe(0);

    // Acid spit hits wall after firstAt=6s
    const wallBefore = w.wall.hp;
    stepSec(w, Math.max(0.5, 6.8 - shieldDur));
    expect(w.wall.hp).toBeLessThan(wallBefore);

    // P2 threshold drops to def.hitShieldThreshold[1] hits
    demon.hp = demon.maxHp * 0.45;
    w.step(1 / 60);
    expect(demon.bossPhase).toBe(2);
    demon.hitCount = 0;
    demon.shield = 0;
    const p2Threshold = def.hitShieldThreshold![1];
    for (let i = 0; i < p2Threshold; i++) {
      applyDamage(w, demon, {
        skillId: 'thunder',
        source: 'thunder',
        element: 'lightning',
        delivery: 'instant',
        canHitAir: true,
        isDot: false,
        isPrimary: true,
        coef: 1,
      });
    }
    expect(demon.shield).toBe(Math.round(demon.maxHp * shieldPct));
  });

  it('Storm Lord: immune to hard CC/burn/kb/pull but slow works; summons 6 bats (9 in P2) & Wind Shield (-80% proj)', () => {
    const w = bareWorld();
    const storm = spawnMonster(w, 'storm_lord', 270, 300, { boss: true });

    expect(applyBurn(w, storm, 1, 3, 'fireball')).toBe(false);
    expect(applyHardCC(w, storm, 'freeze', 2)).toBe(0);
    expect(applyHardCC(w, storm, 'stun', 2)).toBe(0);
    expect(applyHardCC(w, storm, 'paralyze', 2)).toBe(0);
    expect(applyKnockback(w, storm, 300)).toBe(false);
    expect(applyPull(storm, 270, 200, 300, true)).toBe(false);
    expect(applySlow(w, storm, 0.35, 2)).toBe(true);

    // Step 6.1s -> summons 6 bats
    stepSec(w, 6.1);
    expect(w.monsters.filter((m) => m.defId === 'bat').length).toBe(6);

    // Step to 10.1s -> Wind Shield activates (tempProjRed = 0.8)
    stepSec(w, 4.1);
    expect(storm.tempProjRed).toBeCloseTo(0.8, 3);
    const dmgShielded = applyDamage(w, storm, {
      skillId: 'missile',
      source: 'missile',
      element: 'arcane',
      delivery: 'projectile',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 1,
    });
    expect(dmgShielded.dealt).toBe(20);

    // P2 summons 9 bats
    storm.hp = storm.maxHp * 0.4;
    w.step(1 / 60);
    expect(storm.bossPhase).toBe(2);
    const batsBeforeP2 = w.monsters.filter((m) => m.defId === 'bat').length;
    stepSec(w, 3.2);
    expect(w.monsters.filter((m) => m.defId === 'bat').length).toBe(batsBeforeP2 + 9);
  });

  it('Water Lord: fire immune, ice HEALS 50%, lightning x1.5 + splashes 30% within 120px, summons waterdrops', () => {
    const w = bareWorld();
    const water = spawnMonster(w, 'water_lord', 270, 360, { boss: true });
    const nearby = spawnMonster(w, 'big', 330, 360);
    const far = spawnMonster(w, 'big', 460, 360);
    w.monsterGrid.rebuild(w.monsters);

    // Fire immune
    const fireRes = applyDamage(w, water, {
      skillId: 'fireball',
      source: 'fireball',
      element: 'fire',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 2,
    });
    expect(fireRes.immune).toBe(true);

    // Ice heals Water Lord instead of damaging
    water.hp = water.maxHp - 500;
    const iceRes = applyDamage(w, water, {
      skillId: 'ice',
      source: 'ice',
      element: 'ice',
      delivery: 'projectile',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 2, // raw 200 -> heals 100 (50%)
    });
    expect(iceRes.dealt).toBe(0);
    expect(water.hp).toBe(water.maxHp - 400);

    // Lightning x1.5 (raw 200 -> 300) AND splashes 30% (90) to nearby within 120px, NOT far
    const nearHpBefore = nearby.hp;
    const farHpBefore = far.hp;
    const lightRes = applyDamage(w, water, {
      skillId: 'thunder',
      source: 'thunder',
      element: 'lightning',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 2,
    });
    expect(lightRes.dealt).toBe(300);
    expect(nearHpBefore - nearby.hp).toBe(90);
    expect(far.hp).toBe(farHpBefore);

    // Summons 2 waterdrops
    stepSec(w, 7.2);
    expect(w.monsters.filter((m) => m.defId === 'waterdrop').length).toBe(2);
  });

  it('Ice Knight: flying (immune to ground-only skills), ice immune, fire x1.5, gains 8% Ice Armor & summons drakes', () => {
    const w = bareWorld();
    const knight = spawnMonster(w, 'ice_knight', 270, 340, { boss: true });
    expect(knight.flying).toBe(true);

    // Ground-only attack cannot hit Ice Knight
    const groundRes = applyDamage(w, knight, {
      skillId: 'log',
      source: 'log',
      element: 'physical',
      delivery: 'projectile',
      canHitAir: false,
      isDot: false,
      isPrimary: true,
      coef: 3,
    });
    expect(groundRes.hit).toBe(false);
    expect(knight.hp).toBe(knight.maxHp);

    // Anti-air fire deals x1.5
    const airFireRes = applyDamage(w, knight, {
      skillId: 'missile',
      source: 'missile.fire',
      element: 'fire',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 2,
    });
    expect(airFireRes.dealt).toBe(300);

    // Ice immune
    const iceRes = applyDamage(w, knight, {
      skillId: 'ice',
      source: 'ice',
      element: 'ice',
      delivery: 'projectile',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 2,
    });
    expect(iceRes.immune).toBe(true);

    // Timeline: 8s Ice Armor (8% maxHp shield) + 12s summon 2 drakes
    stepSec(w, 8.2);
    expect(knight.shield).toBe(Math.round(knight.maxHp * 0.08));
    stepSec(w, 4.2);
    expect(w.monsters.filter((m) => m.defId === 'drake').length).toBe(2);
  });

  it('Earth Lord: intercepts missile/ice/fireball/log with intercept event, takes non-projectile damage, summons pebbles & casts earthquake', () => {
    const w = createBattleWorld(
      { seed: 42, bare: true },
      { updateWave: undefined, updateSpawn: undefined, updateSkills: undefined },
    );
    w.player.critRate = 0;
    const earth = spawnMonster(w, 'earth_lord', 270, 520, { boss: true });
    const ally = spawnMonster(w, 'slime', 140, 300);
    w.monsterGrid.rebuild(w.monsters);

    let intercepts = 0;
    w.events.on('intercept', () => intercepts++);

    const missile = w.learnSkill(getSkillDef('missile')!)!;
    const ice = w.learnSkill(getSkillDef('ice')!)!;
    const fireball = w.learnSkill(getSkillDef('fireball')!)!;
    const log = w.learnSkill(getSkillDef('log')!)!;

    // Fire each of the 4 projectile skills at Earth Lord
    castMissile(w, missile);
    castIce(w, ice);
    castFireball(w, fireball);
    castLog(w, log);

    stepSec(w, 2.0);
    // All 4 projectiles intercepted & disappeared, zero damage dealt
    expect(intercepts).toBe(4);
    expect(earth.hp).toBe(earth.maxHp);
    expect(w.projectiles.length).toBe(0);

    // Non-projectile instant damage (e.g. meteor/pulse/grenade) DOES damage Earth Lord
    const instantRes = applyDamage(w, earth, {
      skillId: 'meteor',
      source: 'meteor',
      element: 'physical',
      delivery: 'instant',
      canHitAir: false,
      isDot: false,
      isPrimary: true,
      coef: 5,
    });
    expect(instantRes.dealt).toBe(500);

    // Immune to lightning and all statuses
    const lightningRes = applyDamage(w, earth, {
      skillId: 'thunder',
      source: 'thunder',
      element: 'lightning',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 5,
    });
    expect(lightningRes.immune).toBe(true);
    expect(applySlow(w, earth, 0.5, 3)).toBe(false);

    // Summons 2 pebbles at 6s and casts earthquake (+30% speed aura to all monsters) at 12s
    stepSec(w, 4.2);
    expect(w.monsters.filter((m) => m.defId === 'pebble').length).toBe(2);
    stepSec(w, 6.2);
    expect(ally.speedAuraMul).toBeCloseTo(1.3, 3);
    expect(ally.speedAuraT).toBeGreaterThan(0);
  });

  it('Dual Boss wave spawns 2nd Boss 15s later and only wins after both Bosses are defeated', () => {
    const w = createBattleWorld({ seed: 99, bare: true }, { updateProgression: undefined });
    w.player.critRate = 0;

    // Configure a dual-Boss stage (like Stage 7: demon_slime + storm_lord, avoiding prince split for clarity)
    const dualStage: StageDef = {
      ...w.stage,
      id: 7,
      waves: 20,
      bossId: 'demon_slime',
      bossHpMul: 1.5,
      boss2Id: 'storm_lord',
      boss2HpMul: 1.2,
      waveOverrides: undefined,
    };
    (w as unknown as { stage: StageDef }).stage = dualStage;

    startWave(w, 20);
    expect(w.wave.bossExpected).toBe(2);

    // At t=1.2s, Boss 1 has spawned; Boss 2 has not
    stepSec(w, 1.2);
    const boss1 = w.monsters.find((m) => m.alive && m.defId === 'demon_slime');
    expect(boss1).toBeDefined();
    expect(w.wave.bossSpawnedCount).toBe(1);

    // Kill Boss 1 early -> must NOT win yet!
    applyDamage(w, boss1!, {
      skillId: 'meteor',
      source: 'test',
      element: 'physical',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 10000,
    });
    stepSec(w, 0.5);
    expect(w.state).toBe('playing');

    // Advance 14.5s -> Boss 2 (storm_lord) arrives at t=15.8s
    stepSec(w, 14.6);
    const boss2 = w.monsters.find((m) => m.alive && m.defId === 'storm_lord');
    expect(boss2).toBeDefined();
    expect(w.wave.bossSpawnedCount).toBe(2);
    expect(w.state).toBe('playing');

    // Kill Boss 2 -> NOW win!
    applyDamage(w, boss2!, {
      skillId: 'meteor',
      source: 'test',
      element: 'physical',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 10000,
    });
    w.step(1 / 60);
    expect(w.state).toBe('won');
  });
});
