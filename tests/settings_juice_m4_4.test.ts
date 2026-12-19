import { describe, expect, it } from 'vitest';
import { ProgressStore } from '../src/app/progressStore';
import { DEFAULT_SETTINGS, SettingsStore } from '../src/app/settingsStore';
import { SafeStorage } from '../src/platform/storage';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { exportRunSnapshot } from '../src/sim/snapshot';
import { spawnMonster } from '../src/sim/systems/spawnSystem';
import { startWave } from '../src/sim/systems/waveSystem';

describe('M4-4 Settings Persistence, Progress Reset & Juice Timing', () => {
  it('persists and sanitizes all GameSettings fields via SafeStorage', () => {
    const storage = new SafeStorage();
    const store = new SettingsStore(storage);
    expect(store.current).toEqual(DEFAULT_SETTINGS);

    const updated = store.update({
      sfxVol: 1.5, // clamps to 1
      musicVol: -0.2, // clamps to 0
      haptics: false,
      screenShake: false,
      damageNumbers: false,
      quality: 'low',
      fpsCap: 30,
      confirmPick: true,
    });
    expect(updated.sfxVol).toBe(1);
    expect(updated.musicVol).toBe(0);
    expect(updated.haptics).toBe(false);
    expect(updated.screenShake).toBe(false);
    expect(updated.damageNumbers).toBe(false);
    expect(updated.quality).toBe('low');
    expect(updated.fpsCap).toBe(30);
    expect(updated.confirmPick).toBe(true);

    // Reloading from same SafeStorage restores exact settings
    const reloaded = new SettingsStore(storage);
    expect(reloaded.current).toEqual(updated);
  });

  it('resets stage stars, endless best, and mid-run snapshot cleanly', () => {
    const storage = new SafeStorage();
    const prog = new ProgressStore(storage);
    prog.recordStageWin(1, 3);
    prog.recordEndlessWave(24);
    const w = createBattleWorld({ seed: 12, stageId: 1 });
    startWave(w, 4);
    prog.saveRunSnapshot(exportRunSnapshot(w, 100));

    expect(prog.getStageStars(1)).toBe(3);
    expect(prog.getEndlessBestWave()).toBe(24);
    expect(prog.getRunSnapshot()?.wave).toBe(4);

    prog.resetAll();
    expect(prog.getStageStars(1)).toBe(0);
    expect(prog.getEndlessBestWave()).toBe(0);
    expect(prog.getRunSnapshot()).toBeNull();
  });

  it('sets wizard castAnimT to 0.3s on skill cast per 05 §6 juice spec', () => {
    const w = createBattleWorld({ seed: 5, stageId: 1 });
    spawnMonster(w, 'slime', 270, 400);
    w.monsterGrid.rebuild(w.monsters);
    w.skills[0]!.cdLeft = 0;

    w.step(1 / 60);
    expect(w.castAnimT).toBeCloseTo(0.3, 4);
  });
});
