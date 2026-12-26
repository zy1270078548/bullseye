import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, evaluateNewAchievements, formatAchievementReward } from '../src/data/achievements';
import { REGULAR_MONSTER_IDS } from '../src/data/monsters';
import { MemoryStorageBackend, SaveManager } from '../src/meta/save';
import {
  AudioManager,
  mapCastSfx,
  mapExplosionSfx,
  mapHitSfx,
} from '../src/platform/audio';
import {
  BGM_STEPS_PER_LOOP,
  BgmPlayer,
  getBgmStepDurationSec,
  getBgmStepNotes,
} from '../src/platform/bgm';

describe('M6-3 Procedural BGM, Tutorial Flags & Achievements', () => {
  it('generates valid 8-bar (64-step) BGM patterns with faster tempo in Boss mode and clean state transitions', () => {
    expect(BGM_STEPS_PER_LOOP).toBe(64);
    const menuDur = getBgmStepDurationSec('menu');
    const normalDur = getBgmStepDurationSec('normal');
    const bossDur = getBgmStepDurationSec('boss');
    expect(normalDur).toBeLessThan(menuDur); // Battle is faster than Menu camp theme
    expect(bossDur).toBeLessThan(normalDur); // Boss tempo is faster & tenser

    // Verify 5-track arpeggio & downbeat pad/organ notes across all 3 themes
    const menuDownbeat = getBgmStepNotes('menu', 0);
    expect(menuDownbeat.arpHz).toBeGreaterThan(0);
    expect(menuDownbeat.padHz.length).toBe(3);
    const normalDownbeat = getBgmStepNotes('normal', 0);
    expect(normalDownbeat.arpHz).toBeGreaterThan(0);
    expect(normalDownbeat.arp2Hz).toBeGreaterThan(0);
    expect(normalDownbeat.padHz.length).toBe(3);

    let normalBassNotes = 0;
    let normalMelodyNotes = 0;
    let bossBassNotes = 0;
    let bossMelodyNotes = 0;

    for (let s = 0; s < BGM_STEPS_PER_LOOP; s++) {
      const n = getBgmStepNotes('normal', s);
      const b = getBgmStepNotes('boss', s);
      if (n.bassHz > 0) normalBassNotes++;
      if (n.melodyHz > 0) normalMelodyNotes++;
      if (b.bassHz > 0) bossBassNotes++;
      if (b.melodyHz > 0) bossMelodyNotes++;
    }

    expect(normalBassNotes).toBeGreaterThanOrEqual(16);
    expect(normalMelodyNotes).toBeGreaterThanOrEqual(20);
    expect(bossBassNotes).toBeGreaterThan(normalBassNotes); // Driving 8th-note boss ostinato
    expect(bossMelodyNotes).toBeGreaterThanOrEqual(20);

    // Wrap-around determinism
    expect(getBgmStepNotes('normal', 0)).toEqual(getBgmStepNotes('normal', 64));
    expect(getBgmStepNotes('boss', 7)).toEqual(getBgmStepNotes('boss', 71));

    // Player mode/pause transitions without DOM AudioContext
    const audio = new AudioManager();
    const bgm = new BgmPlayer(audio);
    expect(bgm.currentMode).toBe('stopped');
    bgm.start('normal');
    expect(bgm.currentMode).toBe('normal');
    expect(bgm.isPaused).toBe(false);
    bgm.setMode('boss');
    expect(bgm.currentMode).toBe('boss');
    bgm.pause();
    expect(bgm.isPaused).toBe(true);
    bgm.resume();
    expect(bgm.isPaused).toBe(false);
    bgm.stop();
    expect(bgm.currentMode).toBe('stopped');
  });

  it('persists Stage 1 tutorial flags (firstPick & flyingHint) cleanly across reloads', () => {
    const storage = new MemoryStorageBackend();
    const save1 = new SaveManager(storage);
    expect(save1.getTutorialFlag('firstPick')).toBe(false);
    expect(save1.getTutorialFlag('flyingHint')).toBe(false);

    save1.setTutorialFlag('firstPick', true);
    save1.setTutorialFlag('flyingHint', true);
    save1.flush();

    const save2 = new SaveManager(storage);
    expect(save2.getTutorialFlag('firstPick')).toBe(true);
    expect(save2.getTutorialFlag('flyingHint')).toBe(true);
  });

  it('evaluates and awards achievements idempotently with Coin & Runestone rewards', () => {
    expect(ACHIEVEMENTS.length).toBe(27);
    const storage = new MemoryStorageBackend();
    const save = new SaveManager(storage);

    // Fresh save unlocks nothing
    expect(save.checkAchievements(false)).toEqual([]);

    // 1. Evolution in run
    const evoUnlocked = save.checkAchievements(true);
    expect(evoUnlocked.map((a) => a.id)).toEqual(['first_evo']);
    expect(save.current.coins).toBe(250);
    expect(save.current.runestones).toBe(1);
    // Calling again is strictly idempotent (no double rewards!)
    expect(save.checkAchievements(true)).toEqual([]);
    expect(save.current.coins).toBe(250);

    // 2. First clear + 3-star + kills_500
    save.settleRun({
      stageId: 1,
      endless: false,
      won: true,
      wave: 20,
      kills: 520,
      stars: 3,
      durationSec: 180,
    });
    const afterStage1 = save.checkAchievements(false).map((a) => a.id);
    expect(afterStage1).toContain('first_win');
    expect(afterStage1).toContain('three_star');
    expect(afterStage1).toContain('kills_500');

    // 3. Evaluate all remaining achievements via full progress snapshot
    const unlockedSet = new Set(save.current.progress.achievements);
    const allRemaining = evaluateNewAchievements({
      clearedStage: 30,
      maxStars: 3,
      totalStars: 90,
      bestAscension: 10,
      endlessBest: 100,
      totalKills: 3500,
      totalWins: 12,
      seenMonsterCount: REGULAR_MONSTER_IDS.length,
      maxSpellbookLevel: 15,
      ownedGemCount: 4,
      playerPower: 65,
      unlockedIds: unlockedSet,
      hasEvolvedInRun: true,
    });

    const ids = allRemaining.map((a) => a.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'clear_5',
        'clear_10',
        'endless_20',
        'kills_3000',
        'spellbook_max',
        'gem_collector',
        'codex_half',
        'power_50',
        'chapter_5',
        'stars_90',
        'ascension_10',
        'endless_100',
        'spellbook_15',
      ]),
    );
    expect(ids.length + unlockedSet.size).toBe(ACHIEVEMENTS.length);

    // Reward formatting check
    expect(formatAchievementReward(ACHIEVEMENTS[0]!)).toBe('+200 金币');
    expect(formatAchievementReward(ACHIEVEMENTS[1]!)).toBe('+300 金币 +1 符石');
  });

  it('maps every skill and element to distinct cast, impact, and explosion SFX', () => {
    expect(mapCastSfx('nova')).toBe('nova');
    expect(mapCastSfx('ice')).toBe('ice');
    expect(mapCastSfx('thunder')).toBe('zap');
    expect(mapCastSfx('chain')).toBe('chain');
    expect(mapCastSfx('tornado')).toBe('wind');
    expect(mapCastSfx('hurricane')).toBe('hurricane');
    expect(mapCastSfx('pulse')).toBe('laser');
    expect(mapCastSfx('focus')).toBe('focus');
    expect(mapCastSfx('log')).toBe('log');
    expect(mapCastSfx('fireball')).toBe('fire');
    expect(mapCastSfx('missile')).toBe('shoot');

    expect(mapHitSfx('thunder', 'lightning')).toBe('hit_elec');
    expect(mapHitSfx('chain', 'lightning')).toBe('hit_elec');
    expect(mapHitSfx('tornado', 'wind')).toBe('hit_wind');
    expect(mapHitSfx('hurricane', 'wind')).toBe('hit_wind');
    expect(mapHitSfx('nova', 'ice')).toBe('hit_ice');
    expect(mapHitSfx('ice', 'ice')).toBe('hit_ice');
    expect(mapHitSfx('fireball', 'fire')).toBe('hit_fire');
    expect(mapHitSfx('pulse', 'light')).toBe('hit_laser');
    expect(mapHitSfx('log', 'physical')).toBe('hit_log');
    expect(mapHitSfx('missile', 'arcane')).toBe('hit_arcane');

    expect(mapExplosionSfx('nova', 'ice')).toBe('nova');
    expect(mapExplosionSfx('thunder', 'lightning')).toBe('zap');
    expect(mapExplosionSfx('tornado', 'wind')).toBe('hurricane');
    expect(mapExplosionSfx('fireball', 'fire')).toBe('boom');

    const audio = new AudioManager();
    expect(audio.totalSampleCount).toBe(27);
  });
});
