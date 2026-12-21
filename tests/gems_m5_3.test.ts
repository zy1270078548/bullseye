import { describe, expect, it } from 'vitest';
import { getSkillDef } from '../src/data/skills';
import { GEMS, getGemSlotCount } from '../src/data/upgrades';
import { MemoryStorageBackend, SaveManager } from '../src/meta/save';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { applyDamage } from '../src/sim/systems/damageSystem';
import { spawnMonster } from '../src/sim/systems/spawnSystem';
import { applyBurn, applyHardCC } from '../src/sim/systems/statusSystem';
import type { GemId } from '../src/sim/types';

function makeGemWorld(gems: GemId[], bare = true) {
  const w = createBattleWorld(
    { seed: 42, stageId: 1, bare, meta: { gems } },
    { updateWave: undefined, updateSpawn: undefined, updateSkills: undefined },
  );
  w.player.critRate = 0;
  return w;
}

describe('M5-3 Gem System & All 10 Gem Effects (03 §15 & 06 §4)', () => {
  it('enforces gem slot unlocks (1 -> 2 at Stage 5 -> 3 at Stage 6) and Runestone unlock/equip', () => {
    expect(GEMS.length).toBe(28);
    expect(getGemSlotCount(0)).toBe(1);
    expect(getGemSlotCount(4)).toBe(1);
    expect(getGemSlotCount(5)).toBe(2);
    expect(getGemSlotCount(6)).toBe(3);

    const sm = new SaveManager(new MemoryStorageBackend());
    sm.devUnlockOverride = false;
    sm.debugGrantCurrency(0, 15);
    expect(sm.unlockGem('first_strike')).toBe(true);
    expect(sm.current.runestones).toBe(10);
    expect(sm.current.gems.equipped).toEqual(['first_strike']);
    // Second initial gem unlocks but cannot auto-equip because slot cap is 1
    expect(sm.unlockGem('last_stand')).toBe(true);
    expect(sm.current.gems.equipped).toEqual(['first_strike']);
    expect(sm.toggleEquipGem('last_stand')).toBe(false);
    // Swap freely
    expect(sm.toggleEquipGem('first_strike')).toBe(true);
    expect(sm.toggleEquipGem('last_stand')).toBe(true);
    expect(sm.current.gems.equipped).toEqual(['last_stand']);
    // Stage-gated gem rejected before clearing stage
    expect(sm.unlockGem('fortress')).toBe(false);
  });

  it('first_strike (+30% waves 1-5) and last_stand (+25% Boss wave)', () => {
    const w = makeGemWorld(['first_strike', 'last_stand']);
    const m = spawnMonster(w, 'golem', 270, 400);

    w.wave.current = 3;
    const rEarly = applyDamage(w, m, {
      skillId: 'missile',
      source: 'missile',
      element: 'arcane',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 1,
    });
    expect(rEarly.dealt).toBe(130);

    w.wave.current = 10;
    const rMid = applyDamage(w, m, {
      skillId: 'missile',
      source: 'missile',
      element: 'arcane',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 1,
    });
    expect(rMid.dealt).toBe(100);

    w.wave.current = 20;
    const rBoss = applyDamage(w, m, {
      skillId: 'missile',
      source: 'missile',
      element: 'arcane',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 1,
    });
    expect(rBoss.dealt).toBe(125);
  });

  it('fortress heals 5% max wall HP when killing an Elite', () => {
    const wWith = makeGemWorld(['fortress']);
    const wWithout = makeGemWorld([]);
    wWith.wall.max = 2000;
    wWith.wall.hp = 1000;
    wWithout.wall.max = 2000;
    wWithout.wall.hp = 1000;

    for (const w of [wWith, wWithout]) {
      const el = spawnMonster(w, 'slime', 270, 400, { elite: true, affixes: ['swift'] });
      applyDamage(w, el, {
        skillId: 'meteor',
        source: 'test',
        element: 'physical',
        delivery: 'instant',
        canHitAir: true,
        isDot: false,
        isPrimary: true,
        coef: 500,
      });
    }
    expect(wWith.wall.hp - wWithout.wall.hp).toBe(100);
  });

  it('ice_starter replaces starter Arcane Missile with Ice Shard', () => {
    const w = createBattleWorld({ seed: 1, meta: { gems: ['ice_starter'] } });
    expect(w.skills.length).toBe(1);
    expect(w.skills[0]!.id).toBe('ice');
  });

  it('frost_heart summons 4s Frost Storm after 36 Ice hits', () => {
    const w = makeGemWorld(['frost_heart']);
    const boss = spawnMonster(w, 'golem', 270, 400, { hpOverride: 50000 });
    w.monsterGrid.rebuild(w.monsters);

    for (let i = 0; i < 36; i++) {
      applyDamage(w, boss, {
        skillId: 'ice',
        source: 'ice',
        element: 'ice',
        delivery: 'projectile',
        canHitAir: true,
        isDot: false,
        isPrimary: true,
        coef: 0.5,
      });
    }
    const storms = w.areas.filter((a) => a.alive && a.kind === 'frost_storm');
    expect(storms.length).toBe(1);
    expect(storms[0]!.r).toBe(110);
    expect(storms[0]!.duration).toBe(4.0);

    const hpBefore = boss.hp;
    w.step(1 / 60);
    expect(boss.hp).toBeLessThan(hpBefore);
    expect(boss.slowPct).toBeCloseTo(0.5, 4);
  });

  it('thunder_resonance triggers base Chain Lightning on Thunder strike without owning Chain', () => {
    const w = makeGemWorld(['thunder_resonance']);
    expect(w.getSkill('chain')).toBeUndefined();
    const m1 = spawnMonster(w, 'big', 250, 400);
    const m2 = spawnMonster(w, 'big', 320, 400);
    w.monsterGrid.rebuild(w.monsters);

    applyDamage(w, m1, {
      skillId: 'thunder',
      source: 'thunder.direct',
      element: 'lightning',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 1,
    });
    expect(m2.hp).toBeLessThan(m2.maxHp);
    expect(m2.paralyzeT).toBeGreaterThan(0);
  });

  it('volt_cloak adds 0.5 coef lightning shock on Hurricane primary hit', () => {
    const w = makeGemWorld(['volt_cloak']);
    const m = spawnMonster(w, 'golem', 270, 400); // lightning x1.5!
    const hpBefore = m.hp;
    applyDamage(w, m, {
      skillId: 'hurricane',
      source: 'hurricane',
      element: 'wind',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 1,
    });
    // Base wind 100 + volt_cloak lightning 50 * 1.5 = 175 total
    expect(hpBefore - m.hp).toBe(175);
  });

  it('ember boosts burn DoT by +50% and enables burn crits', () => {
    const w = makeGemWorld(['ember']);
    w.player.critRate = 1.0; // guaranteed crit
    w.player.critDmg = 2.0;
    const m = spawnMonster(w, 'big', 270, 400, { hpOverride: 5000 });
    applyBurn(w, m, 2.0, 2.0, 'fireball', 1, 'fire');
    // 0.5s tick -> raw = 100 * 1.0 = 100 * 1.5 (ember) * 2.0 (crit) = 300
    for (let i = 0; i < 30; i++) w.step(1 / 60);
    expect(m.maxHp - m.hp).toBe(300);
  });

  it('winter raises Elite hard-CC scale from 0.5 to 0.7', () => {
    const w = makeGemWorld(['winter']);
    const el = spawnMonster(w, 'big', 270, 400, { elite: true, affixes: ['swift'] });
    const dur = applyHardCC(w, el, 'freeze', 2.0);
    expect(dur).toBeCloseTo(1.4, 4); // 2.0 * 0.7
  });

  it('multicast_gem adds +1 extra cast to skills with extraCasts and reduces skillAmp by 15%', () => {
    const w = makeGemWorld(['multicast_gem']);
    const m = w.learnSkill(getSkillDef('missile')!)!;
    // Without extraCasts talent -> unaffected
    expect(m.stats.extraCasts).toBe(0);
    expect(m.skillAmp).toBeCloseTo(1.0, 4);

    // Add multicast (+1 extraCast) -> gem boosts to 2 extraCasts at x0.85 skillAmp!
    w.addSkillTalent('missile', 'multicast');
    expect(m.stats.extraCasts).toBe(2);
    expect(m.skillAmp).toBeCloseTo(0.85, 4);
  });
});
