import { describe, expect, it } from 'vitest';
import { ASCENSION_TIERS, computeAscensionModifiers, MAX_ASCENSION } from '../src/data/ascension';
import { STAGE_MODIFIERS } from '../src/data/modifiers';
import { CAMPAIGN_STAGES, CHAPTERS, getStageDef, MAX_CAMPAIGN_STAGE } from '../src/data/stages';
import { MemoryStorageBackend, SaveManager } from '../src/meta/save';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { exportRunSnapshot, restoreWorldFromSnapshot } from '../src/sim/snapshot';
import { spawnMonster } from '../src/sim/systems/spawnSystem';
import { startWave } from '../src/sim/systems/waveSystem';
import type { StageModifierId } from '../src/sim/types';

function stageWithModifier(mod: StageModifierId): number {
  const st = CAMPAIGN_STAGES.find((s) => s.modifiers?.includes(mod));
  if (!st) throw new Error(`No stage uses modifier ${mod}`);
  return st.id;
}

describe('Phase B: 30 Stages, 10 Stage Modifiers & 10 Ascension Tiers', () => {
  it('defines 30 stages across 5 chapters using all 10 stage modifiers', () => {
    expect(CAMPAIGN_STAGES.length).toBe(MAX_CAMPAIGN_STAGE);
    expect(MAX_CAMPAIGN_STAGE).toBe(30);
    expect(CHAPTERS.length).toBe(5);
    expect(Object.keys(STAGE_MODIFIERS).length).toBe(10);

    const usedMods = new Set<StageModifierId>();
    for (const st of CAMPAIGN_STAGES) {
      expect(st.chapter).toBeGreaterThanOrEqual(1);
      expect(st.chapter).toBeLessThanOrEqual(5);
      for (const m of st.modifiers ?? []) usedMods.add(m);
    }
    expect(usedMods.size).toBe(10);
  });

  it('applies wall/player modifiers (glass_cannon, arcane_surge, vanguard_rush)', () => {
    const wGlass = createBattleWorld({ seed: 1, stageId: stageWithModifier('glass_cannon'), bare: true });
    expect(wGlass.wall.max).toBe(750); // 1000 * 0.75
    expect(wGlass.player.globalDmgPct).toBeCloseTo(0.25, 4);

    const wArcane = createBattleWorld({ seed: 1, stageId: stageWithModifier('arcane_surge'), bare: true });
    expect(wArcane.player.cdrPct).toBeCloseTo(0.15, 4);

    const wRush = createBattleWorld({ seed: 1, stageId: stageWithModifier('vanguard_rush'), bare: true });
    startWave(wRush, 1);
    expect(wRush.wave.duration).toBe(24);
  });

  it('applies monster spawn modifiers (iron_wall, swift_march, shielded_horde, regen_mist, boss_frenzy)', () => {
    const wBase = createBattleWorld({ seed: 2, stageId: 1, bare: true });
    const mBase = spawnMonster(wBase, 'slime', 200, 200, { waveNum: 1 });

    // iron_wall: +15% projectile reduction
    const wIron = createBattleWorld({ seed: 2, stageId: stageWithModifier('iron_wall'), bare: true });
    const mIron = spawnMonster(wIron, 'slime', 200, 200, { waveNum: 1 });
    expect(mIron.projectileReduction).toBeCloseTo(mBase.projectileReduction + 0.15, 4);

    // swift_march: +18% speed
    const wSwift = createBattleWorld({ seed: 2, stageId: stageWithModifier('swift_march'), bare: true });
    const mSwift = spawnMonster(wSwift, 'slime', 200, 200, { waveNum: 1 });
    expect(mSwift.baseSpeed).toBeCloseTo(mBase.baseSpeed * 1.18, 2);

    // shielded_horde: 15% maxHp shield on entry
    const wShield = createBattleWorld({ seed: 2, stageId: stageWithModifier('shielded_horde'), bare: true });
    const mShield = spawnMonster(wShield, 'slime', 200, 200, { waveNum: 1 });
    expect(mShield.shield).toBeGreaterThanOrEqual(Math.round(mShield.maxHp * 0.15));

    // regen_mist: +0.8%/s HP regen
    const wRegen = createBattleWorld({ seed: 2, stageId: stageWithModifier('regen_mist'), bare: true });
    const mRegen = spawnMonster(wRegen, 'slime', 200, 200, { waveNum: 1 });
    expect(mRegen.regenPctPerSec).toBeCloseTo(0.008, 4);

    // boss_frenzy: Boss enters Phase 2 early at <= 65% HP
    const wFrenzy = createBattleWorld(
      { seed: 2, stageId: stageWithModifier('boss_frenzy'), bare: true },
      { updateWave: undefined, updateSpawn: undefined, updateSkills: undefined },
    );
    const boss = spawnMonster(wFrenzy, 'slime_king', 270, 300, { boss: true, hpOverride: 10000 });
    expect(boss.bossPhase).toBe(1);
    boss.hp = 6000; // 60% HP (> 50%, <= 65%)
    wFrenzy.step(1 / 60);
    expect(boss.bossPhase).toBe(2);
  });

  it('applies wave composition modifiers (air_raid, twin_elites)', () => {
    // air_raid boosts flying monsters in wave queue
    const wAir = createBattleWorld({ seed: 9, stageId: stageWithModifier('air_raid'), bare: true });
    startWave(wAir, 12);
    const airCount = wAir.wave.queue.filter((t) => t.defId === 'bat' || t.defId === 'drake').length;
    expect(airCount).toBeGreaterThan(0);

    // twin_elites spawns at least 2 elites on elite milestone waves (e.g. wave 5)
    const wTwin = createBattleWorld({ seed: 9, stageId: stageWithModifier('twin_elites'), bare: true });
    startWave(wTwin, 5);
    const eliteTasks = wTwin.wave.queue.filter((t) => t.elite);
    expect(eliteTasks.length).toBeGreaterThanOrEqual(2);
  });

  it('applies cumulative Ascension 1..10 modifiers in simulation, snapshots, and SaveManager', () => {
    expect(ASCENSION_TIERS.length).toBe(MAX_ASCENSION);
    const m0 = computeAscensionModifiers(0);
    const m5 = computeAscensionModifiers(5);
    const m10 = computeAscensionModifiers(10);

    expect(m0.hpMul).toBe(1);
    expect(m5.hpMul).toBeGreaterThan(m0.hpMul);
    expect(m5.extraAffixes).toBe(1);
    expect(m5.wallHpMul).toBeLessThan(1);
    expect(m10.bossEnrageThreshold).toBeCloseTo(0.65, 4);
    expect(m10.entryShieldPct).toBeCloseTo(0.1, 4);
    expect(m10.coinMul).toBeGreaterThan(m5.coinMul);
    expect(m10.bonusRunestones).toBeGreaterThanOrEqual(m5.bonusRunestones);

    // In-battle effects at Ascension 10 on Stage 1
    const wA0 = createBattleWorld({ seed: 42, stageId: 1, ascension: 0, bare: true });
    const wA10 = createBattleWorld({ seed: 42, stageId: 1, ascension: 10, bare: true });
    expect(wA10.wall.max).toBe(Math.round(wA0.wall.max * m10.wallHpMul));

    const s0 = spawnMonster(wA0, 'golem', 200, 300, { waveNum: 1 });
    const s10 = spawnMonster(wA10, 'golem', 200, 300, { waveNum: 1 });
    expect(s10.maxHp).toBeGreaterThan(s0.maxHp * 1.4);
    expect(s10.baseSpeed).toBeCloseTo(s0.baseSpeed * m10.speedMul, 2);
    expect(s10.shield).toBeGreaterThan(0);

    // Boss at Ascension 10 has boosted HP + entry shield
    const b0 = spawnMonster(wA0, 'slime_king', 270, 300, { boss: true });
    const b10 = spawnMonster(wA10, 'slime_king', 270, 300, { boss: true });
    expect(b10.maxHp).toBeGreaterThan(b0.maxHp * 1.6);
    expect(b10.shield).toBeGreaterThan(0);

    // Snapshot preserves Ascension level
    startWave(wA10, 4);
    const snap = exportRunSnapshot(wA10, 1000);
    expect(snap.ascension).toBe(10);
    const restored = restoreWorldFromSnapshot(snap);
    expect(restored.ascension).toBe(10);

    // SaveManager unlocks Ascension 1 on first clear and increments on clearing current max Ascension
    const sm = new SaveManager(new MemoryStorageBackend());
    sm.devUnlockOverride = false;
    expect(sm.getMaxAscensionUnlocked()).toBe(0);
    sm.settleRun({
      stageId: 1,
      endless: false,
      won: true,
      wave: 20,
      kills: 150,
      stars: 3,
      durationSec: 200,
      ascension: 0,
      rand: () => 0.4,
    });
    expect(sm.getMaxAscensionUnlocked()).toBe(1);

    const rAsc1 = sm.settleRun({
      stageId: 1,
      endless: false,
      won: true,
      wave: 20,
      kills: 150,
      stars: 3,
      durationSec: 200,
      ascension: 1,
      rand: () => 0.4,
    });
    expect(sm.getMaxAscensionUnlocked()).toBe(2);
    expect(sm.getStageBestAscension(1)).toBe(1);
    expect(rAsc1.runestones).toBeGreaterThanOrEqual(computeAscensionModifiers(1).bonusRunestones);
    expect(getStageDef(30).id).toBe(30);
  });
});
