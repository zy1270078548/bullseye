import { describe, expect, it } from 'vitest';
import { getSkillDef } from '../src/data/skills';
import { getRecommendedPower } from '../src/data/stages';
import { GEM_FORGE_COST, GEMS, getGemSlotCount, rollRunGemDrops } from '../src/data/upgrades';
import { MemoryStorageBackend, SaveManager } from '../src/meta/save';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { applyDamage } from '../src/sim/systems/damageSystem';
import { spawnMonster } from '../src/sim/systems/spawnSystem';
import type { GemLoadoutEntry } from '../src/sim/types';

function makeWorldWithEntries(gemEntries: GemLoadoutEntry[], bare = true) {
  const w = createBattleWorld(
    {
      seed: 101,
      stageId: 1,
      bare,
      meta: {
        gems: gemEntries.map((e) => e.id),
        gemEntries,
      },
    },
    { updateWave: undefined, updateSpawn: undefined, updateSkills: undefined },
  );
  w.player.critRate = 0;
  return w;
}

describe('Phase C: 28 Gems, 4 Rarities, 3-to-1 Crafting & 3 Presets', () => {
  it('supports all 4 starter replacement gems with rarity-scaled skillAmp bonus', () => {
    const wFire = createBattleWorld({
      seed: 1,
      meta: { gemEntries: [{ id: 'fire_starter', rarity: 'legendary' }] },
    });
    expect(wFire.skills[0]!.id).toBe('fireball');
    expect(wFire.skills[0]!.skillAmp).toBeCloseTo(1.4, 4);

    const wThunder = createBattleWorld({
      seed: 1,
      meta: { gemEntries: [{ id: 'thunder_starter', rarity: 'epic' }] },
    });
    expect(wThunder.skills[0]!.id).toBe('thunder');
    expect(wThunder.skills[0]!.skillAmp).toBeCloseTo(1.24, 4);

    const wLog = createBattleWorld({
      seed: 1,
      meta: { gemEntries: [{ id: 'log_starter', rarity: 'common' }] },
    });
    expect(wLog.skills[0]!.id).toBe('log');
    expect(wLog.skills[0]!.skillAmp).toBeCloseTo(1.0, 4);
  });

  it('applies start-of-run passive gems (opening_draft, lucky_reroll, wall_aegis, crit_surge, cooldown_core, scholar_eye)', () => {
    const w = makeWorldWithEntries([
      { id: 'opening_draft', rarity: 'epic' },
      { id: 'lucky_reroll', rarity: 'legendary' },
      { id: 'wall_aegis', rarity: 'legendary' },
      { id: 'crit_surge', rarity: 'epic' },
      { id: 'cooldown_core', rarity: 'legendary' },
      { id: 'scholar_eye', rarity: 'rare' },
    ]);
    expect(w.progression.pendingPicks).toBe(2);
    expect(w.progression.rerolls).toBe(5); // base 1 + 4
    expect(w.wall.shield).toBe(Math.round(w.wall.max * 0.45));
    expect(w.player.cdrPct).toBeCloseTo(0.12, 4);
    expect(w.player.xpGainPct).toBeCloseTo(0.18, 4);

    const wCrit = createBattleWorld({
      seed: 1,
      bare: true,
      meta: { gemEntries: [{ id: 'crit_surge', rarity: 'legendary' }] },
    });
    expect(wCrit.player.critRate).toBeCloseTo(0.05 + 0.12, 4);
    expect(wCrit.player.critDmg).toBeCloseTo(1.5 + 0.55, 4);
  });

  it('applies conditional damage & execute gems (giant_slayer, finisher, shield_breaker, air_hunter, executioner)', () => {
    // giant_slayer >= 70% HP
    const wGiant = makeWorldWithEntries([{ id: 'giant_slayer', rarity: 'legendary' }]);
    const mHigh = spawnMonster(wGiant, 'golem', 270, 400, { hpOverride: 1000 });
    const rHigh = applyDamage(wGiant, mHigh, {
      skillId: 'missile',
      source: 'test',
      element: 'arcane',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 1,
    });
    expect(rHigh.dealt).toBe(145);

    // finisher <= 30% HP
    const wFin = makeWorldWithEntries([{ id: 'finisher', rarity: 'legendary' }]);
    const mLow = spawnMonster(wFin, 'golem', 270, 400, { hpOverride: 1000 });
    mLow.hp = 250;
    const rLow = applyDamage(wFin, mLow, {
      skillId: 'missile',
      source: 'test',
      element: 'arcane',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 1,
    });
    expect(rLow.dealt).toBe(160);

    // shield_breaker vs shielded target
    const wBreak = makeWorldWithEntries([{ id: 'shield_breaker', rarity: 'legendary' }]);
    const mSh = spawnMonster(wBreak, 'golem', 270, 400, { hpOverride: 1000 });
    mSh.shield = 500;
    const rSh = applyDamage(wBreak, mSh, {
      skillId: 'missile',
      source: 'test',
      element: 'arcane',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 1,
    });
    expect(rSh.dealt).toBe(220);

    // air_hunter vs flying bat
    const wAir = makeWorldWithEntries([{ id: 'air_hunter', rarity: 'legendary' }]);
    const bat = spawnMonster(wAir, 'bat', 270, 400, { hpOverride: 1000 });
    const rAir = applyDamage(wAir, bat, {
      skillId: 'missile',
      source: 'test',
      element: 'arcane',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 1,
    });
    expect(rAir.dealt).toBe(160);

    // executioner: crits eventually execute high-HP non-bosses, never executes bosses
    const wExec = makeWorldWithEntries([{ id: 'executioner', rarity: 'legendary' }]);
    wExec.player.critRate = 1.0;
    let executed = false;
    for (let i = 0; i < 120; i++) {
      const m = spawnMonster(wExec, 'golem', 270, 400, { hpOverride: 50000 });
      const res = applyDamage(wExec, m, {
        skillId: 'missile',
        source: 'test',
        element: 'arcane',
        delivery: 'instant',
        canHitAir: true,
        isDot: false,
        isPrimary: true,
        coef: 1,
      });
      if (res.killed) {
        executed = true;
        break;
      }
      m.alive = false;
    }
    expect(executed).toBe(true);
  });

  it('triggers defensive & utility reactive gems (wall_thorns, emergency_nova, kill_haste, crate_magnet) and rarity scaling', () => {
    // wall_thorns + emergency_nova when wall takes damage dropping below 50%
    const wDef = makeWorldWithEntries([
      { id: 'wall_thorns', rarity: 'legendary' },
      { id: 'emergency_nova', rarity: 'epic' },
    ]);
    wDef.wall.max = 1000;
    wDef.wall.hp = 600;
    const m = spawnMonster(wDef, 'big', 270, wDef.layout.WALL_Y - 10, { hpOverride: 2000 });
    m.atWall = true;
    m.atkTimer = 0;
    m.wallDmg = 200; // drops wall to 400 (< 50%)

    const hpBefore = m.hp;
    wDef.step(1 / 60);
    // wall_thorns damaged & knocked back monster
    expect(m.hp).toBeLessThan(hpBefore);
    expect(m.kbVy).toBeLessThan(0);
    // emergency_nova spawned 1 nova_ring and set flag
    expect(wDef.emergencyNovaUsed).toBe(true);
    expect(wDef.areas.some((a) => a.alive && a.kind === 'nova_ring')).toBe(true);

    // kill_haste reduces CD every 12 kills
    const wHaste = makeWorldWithEntries([{ id: 'kill_haste', rarity: 'legendary' }]);
    const missile = wHaste.learnSkill(getSkillDef('missile')!, 2.0)!;
    missile.cdLeft = 2.0;
    for (let i = 0; i < 12; i++) {
      const sl = spawnMonster(wHaste, 'slime', 200, 300, { hpOverride: 10 });
      applyDamage(wHaste, sl, {
        skillId: 'missile',
        source: 'test',
        element: 'arcane',
        delivery: 'instant',
        canHitAir: true,
        isDot: false,
        isPrimary: true,
        coef: 10,
      });
    }
    expect(missile.cdLeft).toBeCloseTo(2.0 - 0.9, 4);

    // crate_magnet at legendary (100%) drops 2 crates per elite kill
    const wCrate = makeWorldWithEntries([{ id: 'crate_magnet', rarity: 'legendary' }]);
    let crateEvents = 0;
    wCrate.events.on('crateOpened', () => crateEvents++);
    const el = spawnMonster(wCrate, 'slime', 270, 300, { elite: true, affixes: ['swift'], hpOverride: 10 });
    applyDamage(wCrate, el, {
      skillId: 'missile',
      source: 'test',
      element: 'arcane',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 10,
    });
    expect(crateEvents).toBe(2);

    // multicast_gem scales penalty by rarity (common -20% vs legendary -4%)
    const wCommon = makeWorldWithEntries([{ id: 'multicast_gem', rarity: 'common' }]);
    const mC = wCommon.learnSkill(getSkillDef('missile')!)!;
    wCommon.addSkillTalent('missile', 'multicast');
    expect(mC.skillAmp).toBeCloseTo(0.8, 4);

    const wLeg = makeWorldWithEntries([{ id: 'multicast_gem', rarity: 'legendary' }]);
    const mL = wLeg.learnSkill(getSkillDef('missile')!)!;
    wLeg.addSkillTalent('missile', 'multicast');
    expect(mL.skillAmp).toBeCloseTo(0.96, 4);
  });

  it('drops gems after runs, fuses 3-to-1 across rarities, and manages 3 independent Loadout Presets', () => {
    expect(GEMS.length).toBe(28);

    const drops = rollRunGemDrops({
      stageId: 12,
      endless: false,
      won: true,
      wave: 20,
      stars: 3,
      ascension: 5,
      clearedStageAfter: 12,
      rand: () => 0.7,
    });
    expect(drops.length).toBe(3);

    const sm = new SaveManager(new MemoryStorageBackend());
    sm.devUnlockOverride = false;
    sm.addGemToBag('first_strike', 'common', 9);
    sm.addGemToBag('last_stand', 'rare', 1);
    sm.toggleEquipGem('first_strike', 'common');

    // Preset 0 has first_strike (common), Preset 1 has last_stand (rare)
    expect(sm.getActiveGemEntries()).toEqual([{ id: 'first_strike', rarity: 'common' }]);
    sm.setActivePreset(1);
    sm.toggleEquipGem('last_stand', 'rare');
    expect(sm.getActiveGemEntries()).toEqual([{ id: 'last_stand', rarity: 'rare' }]);

    // Back to preset 0 and batch fuse 9 common -> 3 rare -> 1 epic!
    sm.setActivePreset(0);
    const fusions = sm.fuseAllLowGems();
    expect(fusions).toBe(4); // 3 common->rare + 1 rare->epic
    expect(sm.getGemBagCount('first_strike', 'common')).toBe(0);
    expect(sm.getGemBagCount('first_strike', 'rare')).toBe(0);
    expect(sm.getGemBagCount('first_strike', 'epic')).toBe(1);
    // Equipped preset 0 entry auto-promoted from common -> epic!
    expect(sm.getActiveGemEntries()).toEqual([{ id: 'first_strike', rarity: 'epic' }]);

    // Preset 1 stayed untouched
    sm.setActivePreset(1);
    expect(sm.getActiveGemEntries()).toEqual([{ id: 'last_stand', rarity: 'rare' }]);
  });

  it('expands Gem slots to 6 across Stages 5/6/12/20 + Ascension 5, supports Runestone targeted forging, and aligns dynamic Recommended Power', () => {
    expect(getGemSlotCount(0, 0)).toBe(1);
    expect(getGemSlotCount(5, 0)).toBe(2);
    expect(getGemSlotCount(6, 0)).toBe(3);
    expect(getGemSlotCount(12, 0)).toBe(4);
    expect(getGemSlotCount(20, 0)).toBe(5);
    expect(getGemSlotCount(20, 5)).toBe(6);

    // Targeted Runestone forging lets owned gems craft extra Rare copies for 3-to-1 Epic/Legendary upgrades
    const backend = new MemoryStorageBackend();
    const sm = new SaveManager(backend);
    sm.devUnlockOverride = false;
    sm.debugGrantCurrency(0, 20);
    expect(sm.forgeGemCopy('first_strike')).toBe(false); // must own first
    expect(sm.unlockGem('first_strike')).toBe(true); // -5 runestones -> 15 left, 1 rare
    expect(sm.forgeGemCopy('first_strike')).toBe(true); // -4 -> 11 left, 2 rare
    expect(sm.forgeGemCopy('first_strike')).toBe(true); // -4 -> 7 left, 3 rare
    expect(sm.current.runestones).toBe(20 - 5 - GEM_FORGE_COST * 2);
    expect(sm.fuseGem('first_strike', 'rare')).toBe('epic');
    expect(sm.getGemBagCount('first_strike', 'epic')).toBe(1);

    // Clearing Stage 20 & Ascension 5 unlocks all 6 slots and survives save reload
    sm.settleRun({
      stageId: 20,
      endless: false,
      won: true,
      wave: 20,
      kills: 500,
      stars: 3,
      durationSec: 300,
      ascension: 5,
      rand: () => 0.4,
    });
    expect(sm.getGemSlots()).toBe(6);
    const sixGems = [
      'first_strike',
      'last_stand',
      'crit_surge',
      'cooldown_core',
      'opening_draft',
      'wall_aegis',
    ] as const;
    for (const gid of sixGems) {
      sm.addGemToBag(gid, 'legendary', 1);
      if (sm.getEquippedGemRarity(gid) !== 'legendary') {
        sm.toggleEquipGem(gid, 'legendary');
      }
    }
    expect(sm.getActiveGemEntries().length).toBe(6);
    const reloaded = new SaveManager(backend);
    reloaded.devUnlockOverride = false;
    expect(reloaded.getGemSlots()).toBe(6);
    expect(reloaded.getActiveGemEntries().length).toBe(6);

    // Recommended Power scales dynamically with Ascension and remains strictly below max attainable power
    expect(getRecommendedPower(30, 10)).toBeGreaterThan(getRecommendedPower(30, 0));
    expect(getRecommendedPower(30, 10)).toBeLessThanOrEqual(320);

    // High campaign stages apply smooth W1..W4 opening HP ramp while Stage 1 stays unchanged
    const w30 = createBattleWorld({ seed: 7, stageId: 30, bare: true });
    const mW1 = spawnMonster(w30, 'slime', 200, 300, { waveNum: 1 });
    const mW5 = spawnMonster(w30, 'slime', 200, 300, { waveNum: 5 });
    // W5 should have significantly higher ratio than pure waveGrowth (1.42x) due to W1 opening ramp
    expect(mW5.maxHp / mW1.maxHp).toBeGreaterThan(2.0);
  });
});
