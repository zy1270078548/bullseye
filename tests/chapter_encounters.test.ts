import { describe, expect, it } from 'vitest';
import { CAMPAIGN_STAGES, getRecommendedPower, getStageDef, getWaveWarning } from '../src/data/stages';
import { computeRunRewards, rollRunGemDrops } from '../src/data/upgrades';
import { MemoryStorageBackend, SaveManager } from '../src/meta/save';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { exportRunSnapshot, restoreWorldFromSnapshot } from '../src/sim/snapshot';
import { applyDamage } from '../src/sim/systems/damageSystem';
import { updateMonsterAISystem } from '../src/sim/systems/monsterAISystem';
import { spawnMonster, updateSpawnSystem } from '../src/sim/systems/spawnSystem';
import { computeTotalVuln, updateStatusSystem } from '../src/sim/systems/statusSystem';
import { startWave } from '../src/sim/systems/waveSystem';
import type { DamageEvent } from '../src/sim/types';

function bossWave(stageId: number) {
  const world = createBattleWorld({ seed: 42, stageId });
  world.player.critRate = 0;
  startWave(world, 20);
  const bosses = world.wave.queue.filter((m) => m.boss);
  expect(bosses.length).toBe(world.wave.bossExpected);
  world.wave.elapsed = bosses[bosses.length - 1]!.time;
  updateSpawnSystem(world, 0);
  return world;
}

const bolt: DamageEvent = {
  skillId: 'thunder', source: 'test', element: 'lightning', delivery: 'instant',
  canHitAir: true, isDot: false, isPrimary: true, coef: 1,
};

describe('Chapter encounters', () => {
  it('warns before special waves, skips first-stage tutorials and previews the actual boss pair', () => {
    expect(CAMPAIGN_STAGES.filter((s) => s.encounter).map((s) => s.id))
      .toEqual([3, 6, 9, 12, 15, 18, 21, 24, 27, 30]);
    expect(getWaveWarning(getStageDef(1), 19)).toBeUndefined();
    expect(getWaveWarning(getStageDef(0), 19)).toBeUndefined();
    expect(getWaveWarning(getStageDef(2), 19)?.body).toContain('雷击或榴弹');
    expect(getWaveWarning(getStageDef(3), 19)?.body).toContain('闪电链');
    expect(getWaveWarning(getStageDef(5), 2)?.body).toContain('免疫冰伤');
    expect(getWaveWarning(getStageDef(28), 2)?.body).toContain('飓风');
    expect(getWaveWarning(getStageDef(28), 19)?.title).toContain('大地领主 + 冰晶骑士');
    for (const stage of CAMPAIGN_STAGES) {
      if (!stage.encounter) continue;
      for (const wave of stage.encounter.waves) {
        expect(getWaveWarning(stage, wave - 1)?.body).toBe(stage.encounter.tip);
      }
    }
  });

  it('matches the opening recommendation to the starting books and introduces a lighter flying knight', () => {
    const save = new SaveManager(new MemoryStorageBackend());
    expect(getRecommendedPower(1)).toBe(save.getPlayerPower());
    const w = bossWave(5);
    const rider = w.monsters.find((m) => m.defId === 'ice_knight')!;
    expect(rider.maxHp).toBe(96750);
    expect(rider.flying).toBe(true);
    expect(applyDamage(w, rider, { ...bolt, element: 'ice' }).immune).toBe(true);
    expect(applyDamage(w, rider, bolt).dealt).toBe(100);
  });

  it.each([12, 15, 27])('defers armor until wave 6 without removing stage %i elite rewards', (stageId) => {
    const w = createBattleWorld({ stageId, seed: 42 });
    expect(w.stage.monsterPool.find((m) => m.id === 'armor')?.unlockWave).toBe(6);
    startWave(w, 5);
    expect(w.wave.queue.filter((m) => m.elite)).toHaveLength(stageId === 12 ? 2 : 1);
  });

  it.each([3, 9, 15, 21, 27])('schedules the timed formations on stage %i without overwriting elite waves', (stageId) => {
    const world = createBattleWorld({ stageId, seed: 77 });
    const encounter = world.stage.encounter!;
    for (const wave of [6, 12, 18]) {
      startWave(world, wave);
      expect(world.wave.bannerSub).toBe(encounter.name);
      for (const squad of encounter.squads!) {
        const group = world.wave.queue.filter((m) =>
          m.defId === squad.id && m.time >= squad.at && m.time <= squad.at + 1.5);
        expect(group.length).toBeGreaterThan(0);
      }
    }
    startWave(world, 10);
    expect(world.wave.queue.filter((t) => t.elite).length).toBeGreaterThanOrEqual(2);
  });

  it('opens a five-second lightning and projectile window only on Stage 6', () => {
    const w = bossWave(6);
    const boss = w.monsters.find((m) => m.rank === 'boss')!;
    const shot: DamageEvent = { ...bolt, skillId: 'missile', element: 'arcane', delivery: 'projectile' };
    expect(applyDamage(w, boss, shot).intercepted).toBe(true);
    expect(applyDamage(w, boss, bolt).immune).toBe(true);
    boss.age = 7;
    updateMonsterAISystem(w, 1 / 60);
    expect(applyDamage(w, boss, shot).dealt).toBe(100);
    expect(applyDamage(w, boss, bolt).dealt).toBe(100);
    boss.age = 12;
    updateMonsterAISystem(w, 1 / 60);
    expect(boss.interceptProjectile).toBe(true);
    expect(boss.resist.lightning).toBe(0);
  });

  it('keeps the elite count but limits the heavy front line to one leader', () => {
    const w = createBattleWorld({ stageId: 30, ascension: 9, seed: 42 });
    for (const wave of [5, 10, 15]) {
      startWave(w, wave);
      const elites = w.wave.queue.filter((t) => t.elite);
      expect(elites).toHaveLength(wave === 10 ? 4 : 3);
      for (const escort of elites.slice(1)) {
        expect(['slime', 'big', 'splitter']).toContain(escort.defId);
        expect(escort.defId).not.toBe(elites[0]!.defId);
      }
    }
  });

  it('Stage 12 shield loss briefly exposes both bosses without refreshing each frame', () => {
    const w = bossWave(12);
    const bosses = w.monsters.filter((m) => m.rank === 'boss');
    expect(bosses.every((m) => m.shield === Math.round(m.maxHp * 0.08))).toBe(true);
    applyDamage(w, bosses[0]!, { ...bolt, coef: bosses[0]!.shield / 100 + 1 });
    updateMonsterAISystem(w, 1 / 60);
    expect(bosses.map(computeTotalVuln)).toEqual([0.35, 0.35]);
    updateStatusSystem(w, 5);
    updateMonsterAISystem(w, 1 / 60);
    expect(bosses.map(computeTotalVuln)).toEqual([0, 0]);
  });

  it('Stage 18 alternates escorts, with no extra summons on resume', () => {
    const w = bossWave(18);
    updateMonsterAISystem(w, 1 / 60);
    expect(w.wave.bannerText).toBe('炸弹虫突袭');
    const resumed = restoreWorldFromSnapshot(JSON.parse(JSON.stringify(exportRunSnapshot(w))));
    updateMonsterAISystem(resumed, 1 / 60);
    expect(resumed.monsters.length).toBe(w.monsters.length);
    resumed.wave.elapsed += 8;
    updateMonsterAISystem(resumed, 1 / 60);
    expect(resumed.wave.bannerText).toBe('碎石兵推进');
    expect(resumed.monsters.filter((m) => m.defId === 'pebble')).toHaveLength(3);
  });

  it('Stage 24 uses actual air cover to maintain the rock armor', () => {
    const w = bossWave(24);
    const earth = w.monsters.find((m) => m.defId === 'earth_lord')!;
    spawnMonster(w, 'bat', 260, 300);
    updateMonsterAISystem(w, 1 / 60);
    expect(earth.interceptProjectile).toBe(true);
    for (const m of w.monsters) if (m.flying) m.alive = false;
    updateMonsterAISystem(w, 1 / 60);
    expect(earth.interceptProjectile).toBe(false);
    spawnMonster(w, 'drake', 240, 300);
    updateMonsterAISystem(w, 1 / 60);
    expect(earth.interceptProjectile).toBe(true);
  });

  it('Stage 30 rotates ground and air weaknesses, while Stage 28 keeps both natural defenses', () => {
    const hp: number[] = [];
    for (const id of [28, 30]) {
      const w = bossWave(id);
      const earth = w.monsters.find((m) => m.defId === 'earth_lord')!;
      const ice = w.monsters.find((m) => m.defId === 'ice_knight')!;
      hp.push(earth.maxHp + ice.maxHp);
      updateMonsterAISystem(w, 1 / 60);
      expect(earth.interceptProjectile).toBe(id === 28);
      expect(ice.flying).toBe(true);
      w.wave.elapsed += 8;
      updateMonsterAISystem(w, 1 / 60);
      expect(earth.interceptProjectile).toBe(true);
      expect(ice.flying).toBe(id === 28);
      const hit = applyDamage(w, ice, { ...bolt, element: 'ice', canHitAir: false });
      expect(hit.dealt).toBe(id === 28 ? 0 : 135);
    }
    expect(hp[0]!).toBeLessThan(hp[1]! * 0.6);
  });
});

describe('Long-term progression', () => {
  it('uses best stage results to grant chapter, ascension and star rewards exactly once', () => {
    const storage = new MemoryStorageBackend();
    const save = new SaveManager(storage);
    const run = { won: true, endless: false, wave: 20, kills: 1, stars: 3, durationSec: 150 };
    for (let stageId = 1; stageId <= 10; stageId++) save.settleRun({ ...run, stageId, ascension: 1 });
    const achievements = save.checkAchievements().map((a) => a.id);
    expect(achievements).toEqual(expect.arrayContaining(['chapter_1', 'stars_30', 'ascension_1']));
    expect(achievements).not.toContain('chapter_2');
    const loaded = new SaveManager(storage);
    expect(loaded.checkAchievements()).toEqual([]);
    expect(loaded.current.coins).toBe(save.current.coins);
    expect(loaded.current.runestones).toBe(save.current.runestones);
  });

  it('rewards repeat late clears and improves endless gem rarity under the same roll', () => {
    const run = { won: true, endless: false, wave: 20, kills: 200, stars: 2, prevClearedStage: 30, prevBestStars: 3 };
    expect([1, 12, 24].map((stageId) => computeRunRewards({ ...run, stageId }).runestones))
      .toEqual([0, 1, 2]);
    const roll = { stageId: 0, won: false, endless: true, stars: 0, ascension: 0, clearedStageAfter: 10, rand: () => 0.75 };
    expect(rollRunGemDrops({ ...roll, wave: 10 })[0]!.rarity).toBe('rare');
    expect(rollRunGemDrops({ ...roll, wave: 30 })[0]!.rarity).toBe('epic');
    expect(rollRunGemDrops({ ...roll, wave: 60 })[0]!.rarity).toBe('legendary');
  });
});
