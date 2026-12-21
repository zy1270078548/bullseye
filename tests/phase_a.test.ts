import { describe, expect, it } from 'vitest';
import { CRATE_CONSTANTS, getCrateRewardDef } from '../src/data/crates';
import { FUSIONS } from '../src/data/fusions';
import { getSkillDef } from '../src/data/skills';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { applyOffer, generateOffers } from '../src/sim/offers/offerGenerator';
import { exportRunSnapshot, restoreWorldFromSnapshot } from '../src/sim/snapshot';
import { applyCrateReward } from '../src/sim/systems/crateSystem';
import { applyDamage } from '../src/sim/systems/damageSystem';
import { spawnMonster } from '../src/sim/systems/spawnSystem';
import { applyHardCC } from '../src/sim/systems/statusSystem';
import type { World } from '../src/sim/World';

function bareWorld(seed = 42): World {
  const w = createBattleWorld(
    { seed, bare: true, devUnlockAll: true },
    { updateWave: undefined, updateSpawn: undefined, updateProgression: undefined },
  );
  w.player.critRate = 0;
  return w;
}

function stepSec(w: World, sec: number): void {
  const n = Math.round(sec * 60);
  for (let i = 0; i < n; i++) w.step(1 / 60);
}

describe('Phase A-1: Elite Supply Crates', () => {
  it('killing an elite drops a crate deterministically and emits crateOpened', () => {
    const w = bareWorld(101);
    const opened: string[] = [];
    w.events.on('crateOpened', (ev) => opened.push(ev.rewardId));

    const el = spawnMonster(w, 'slime', 270, 400, { elite: true, affixes: ['swift'] });
    applyDamage(w, el, {
      skillId: 'missile',
      source: 'missile',
      element: 'arcane',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 500,
    });

    expect(el.alive).toBe(false);
    expect(opened.length).toBe(1);

    // Regression: Elite killed by a deeply chained derived effect (depth >= 3) must STILL drop a supply crate!
    const el2 = spawnMonster(w, 'big', 270, 380, { elite: true, affixes: ['tough'] });
    applyDamage(w, el2, {
      skillId: 'chain',
      source: 'chain.ion',
      element: 'lightning',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: false,
      coef: 800,
      depth: 3,
    });
    expect(el2.alive).toBe(false);
    expect(opened.length).toBe(2);
  });

  it('applies all 4 supply crate rewards accurately (double_pick, triple_pick, wall_bastion shield absorption, arcane_overdrive 1.6x CD)', () => {
    const w = bareWorld(102);
    applyCrateReward(w, getCrateRewardDef('double_pick'), 270, 400);
    expect(w.progression.pendingPicks).toBe(2);

    applyCrateReward(w, getCrateRewardDef('triple_pick'), 270, 400);
    expect(w.progression.pendingPicks).toBe(5);

    // Wall bastion heals 30% + grants 25% shield that absorbs incoming damage first
    w.wall.hp = 500;
    applyCrateReward(w, getCrateRewardDef('wall_bastion'), 270, 400);
    expect(w.wall.hp).toBe(800);
    expect(w.wall.shield).toBe(250);

    // Enemy hits wall for 100 -> absorbed by shield, wall HP untouched
    const m = spawnMonster(w, 'slime', 270, w.layout.WALL_Y - 5);
    m.wallDmg = 100;
    m.atWall = true;
    m.atkTimer = 0;
    w.step(1 / 60);
    expect(w.wall.shield).toBe(150);
    expect(w.wall.hp).toBe(800);

    // Arcane overdrive clears CDs and speeds cooldown recovery x1.6 for 15s
    const mis = w.learnSkill(getSkillDef('missile')!, 0)!;
    mis.cdLeft = 5.0;
    applyCrateReward(w, getCrateRewardDef('arcane_overdrive'), 270, 400);
    expect(mis.cdLeft).toBe(0);
    expect(w.overdriveT).toBe(CRATE_CONSTANTS.overdriveDurationSec);

    mis.cdLeft = 4.0;
    stepSec(w, 1.0);
    // 1.0s * 1.6 = 1.6s CD burned -> ~2.4s left
    expect(mis.cdLeft).toBeCloseTo(4.0 - 1.6, 1);
  });
});

describe('Phase A-2: 6 Dual-Skill Element Fusions', () => {
  it('offers fusion card with first-time guarantee once both prerequisite skills have >=1 talent and persists in RunSnapshot', () => {
    expect(FUSIONS.length).toBe(6);
    const w = bareWorld(201);
    const th = w.learnSkill(getSkillDef('thunder')!, 99)!;
    const ice = w.learnSkill(getSkillDef('ice')!, 99)!;
    th.addTalent('amp');
    ice.addTalent('amp');
    w.recomputeAllSkills();

    const offers = generateOffers(w);
    const fusionOffer = offers.find((o) => o.kind === 'fusion' && o.fusionId === 'superconduct');
    expect(fusionOffer).toBeDefined();

    applyOffer(w, fusionOffer!);
    expect(w.hasFusion('superconduct')).toBe(true);

    // Snapshot preserves fusions & wall shield
    w.wall.shield = 180;
    w.wave.current = 4;
    const snap = exportRunSnapshot(w, 12345);
    const restored = restoreWorldFromSnapshot(snap, w.layout, true);
    expect(restored.hasFusion('superconduct')).toBe(true);
    expect(restored.wall.shield).toBe(180);
  });

  it('verifies all 6 fusion combat behaviors (flame_tornado, superconduct, blazing_log, prism_gale, frost_thunder, cluster_meteor)', () => {
    // 1. Flame Tornado (tornado + fireball)
    {
      const w = bareWorld(301);
      w.learnSkill(getSkillDef('tornado')!, 0);
      w.learnSkill(getSkillDef('fireball')!, 99);
      w.unlockFusion('flame_tornado');
      const m = spawnMonster(w, 'golem', 270, w.layout.WALL_Y - 120, { hpOverride: 10000 });
      stepSec(w, 1.2);
      expect(m.burnT).toBeGreaterThan(0);
      expect(m.hp).toBeLessThan(10000);
    }

    // 2. Superconduct (thunder + ice): +80% dmg + 110px AoE shockwave on frozen target
    {
      const w = bareWorld(302);
      w.learnSkill(getSkillDef('thunder')!, 99);
      w.learnSkill(getSkillDef('ice')!, 99);
      w.unlockFusion('superconduct');
      const m1 = spawnMonster(w, 'golem', 270, 450, { hpOverride: 10000 });
      const m2 = spawnMonster(w, 'golem', 330, 450, { hpOverride: 10000 });
      applyHardCC(w, m1, 'freeze', 3.0);
      w.monsterGrid.rebuild(w.monsters);

      const res = applyDamage(w, m1, {
        skillId: 'thunder',
        source: 'thunder',
        element: 'lightning',
        delivery: 'instant',
        canHitAir: true,
        isDot: false,
        isPrimary: true,
        coef: 1.0,
      });
      // golem is 1.5x weak to lightning * 1.8 superconduct = 270 primary
      expect(res.dealt).toBe(270);
      expect(m2.hp).toBeLessThan(10000); // hit by 110px superconduct blast!
    }

    // 3. Blazing Log (log + fireball): log hit ignites, splashes fire, and spawns fire_zone
    {
      const w = bareWorld(303);
      w.learnSkill(getSkillDef('log')!, 99);
      w.learnSkill(getSkillDef('fireball')!, 99);
      w.unlockFusion('blazing_log');
      const m1 = spawnMonster(w, 'big', 270, 500, { hpOverride: 10000 });
      const m2 = spawnMonster(w, 'big', 310, 500, { hpOverride: 10000 });
      w.monsterGrid.rebuild(w.monsters);

      applyDamage(w, m1, {
        skillId: 'log',
        source: 'log',
        element: 'physical',
        delivery: 'projectile',
        canHitAir: false,
        isDot: false,
        isPrimary: true,
        coef: 1.0,
      });
      expect(m1.burnT).toBeGreaterThan(0);
      expect(m2.hp).toBeLessThan(10000);
      expect(w.areas.some((a) => a.kind === 'fire_zone')).toBe(true);
    }

    // 4. Prism Gale (hurricane + pulse): +50% dmg & refracts light bolts to nearby enemies
    {
      const w = bareWorld(304);
      w.learnSkill(getSkillDef('hurricane')!, 99);
      w.learnSkill(getSkillDef('pulse')!, 99);
      w.unlockFusion('prism_gale');
      const m1 = spawnMonster(w, 'big', 270, 500, { hpOverride: 10000 });
      const m2 = spawnMonster(w, 'big', 360, 500, { hpOverride: 10000 });
      w.monsterGrid.rebuild(w.monsters);

      const res = applyDamage(w, m1, {
        skillId: 'hurricane',
        source: 'hurricane',
        element: 'wind',
        delivery: 'instant',
        canHitAir: true,
        isDot: false,
        isPrimary: true,
        coef: 1.0,
      });
      expect(res.dealt).toBe(150); // +50% prism gale
      expect(m2.hp).toBe(10000 - 80); // 80% refracted light damage
    }

    // 5. Frost Thunder (nova + chain): nova triggers chain lightning + chain deals +60% vs frozen
    {
      const w = bareWorld(305);
      w.learnSkill(getSkillDef('nova')!, 0);
      w.learnSkill(getSkillDef('chain')!, 99);
      w.unlockFusion('frost_thunder');
      const m1 = spawnMonster(w, 'big', 270, w.layout.NOVA_Y - 60, { hpOverride: 10000 });
      spawnMonster(w, 'big', 330, w.layout.NOVA_Y - 60, { hpOverride: 10000 });
      stepSec(w, 0.12);
      expect(w.areas.some((a) => a.kind === 'chain_arc')).toBe(true);

      applyHardCC(w, m1, 'freeze', 2.0);
      const chainRes = applyDamage(w, m1, {
        skillId: 'chain',
        source: 'chain',
        element: 'lightning',
        delivery: 'instant',
        canHitAir: true,
        isDot: false,
        isPrimary: true,
        coef: 1.0,
      });
      expect(chainRes.dealt).toBe(160);
    }

    // 6. Cluster Meteor (meteor + grenade): meteor landing scatters 4 cluster explosions
    {
      const w = bareWorld(306);
      w.learnSkill(getSkillDef('meteor')!, 0);
      w.learnSkill(getSkillDef('grenade')!, 99);
      w.unlockFusion('cluster_meteor');
      spawnMonster(w, 'big', 270, 500, { hpOverride: 10000 });
      const offsetTarget = spawnMonster(w, 'big', 270 + 70, 500 + 44, { hpOverride: 10000 });
      let grenadeBlasts = 0;
      w.events.on('explosion', (ev) => {
        if (ev.skillId === 'grenade') grenadeBlasts++;
      });
      stepSec(w, 0.9);
      expect(grenadeBlasts).toBe(4);
      expect(offsetTarget.hp).toBeLessThan(10000);
    }
  });
});
