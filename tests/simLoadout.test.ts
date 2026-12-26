import { describe, it, expect } from 'vitest';
import { getRecommendedPower, MAX_CAMPAIGN_STAGE } from '../src/data/stages';
import {
  computeRunRewards,
  GEM_RARITY_META,
  getGemDef,
  getGemSlotCount,
  META_TALENTS,
  SPELLBOOK_MAX_LEVEL,
} from '../src/data/upgrades';
import { ALL_SKILLS } from '../src/data/skills';
import { ALL_BUILD_POLICIES, buildMetaForStage } from '../tools/simLoadout';

describe('Reference simulation accounts', () => {
  it('uses the current caps, six slots and real rarity on a fully upgraded account', () => {
    for (const policy of ALL_BUILD_POLICIES) {
      const meta = buildMetaForStage(1, 'max', policy);
      for (const s of ALL_SKILLS) expect(meta.spellbook![s.id]).toBe(SPELLBOOK_MAX_LEVEL);
      for (const t of META_TALENTS) expect(meta.talents![t.id]).toBe(t.maxLevel);
      expect(new Set(meta.gems).size).toBe(6);
      expect(meta.gemEntries!.every((g) => g.rarity === 'legendary')).toBe(true);
    }
  });
  it('respects skill unlocks, slot counts, gem availability and recommended power in every chapter', () => {
    for (let stage = 1; stage <= MAX_CAMPAIGN_STAGE; stage++) {
      const meta = buildMetaForStage(stage, 'stage', 'build:laser');
      for (const s of ALL_SKILLS) {
        expect(!!meta.spellbook![s.id]).toBe(s.unlockStage < stage);
      }
      const entries = meta.gemEntries ?? [];
      expect(entries.length).toBe(stage === 1 ? 0 : getGemSlotCount(stage - 1));
      expect(entries.every((g) => getGemDef(g.id)!.unlockStage < stage)).toBe(true);
      const power =
        [...Object.values(meta.spellbook!), ...Object.values(meta.talents!)].reduce(
          (a, b) => a + b,
          0,
        ) + entries.reduce((a, g) => a + GEM_RARITY_META[g.rarity].powerBonus, 0);
      expect(power).toBe(getRecommendedPower(stage));
    }
    expect(buildMetaForStage(1, 'stage', 'greedy', 1).spellbook!.nova).toBe(1);
    expect(buildMetaForStage(30, 'stage', 'greedy', 6).gems).toHaveLength(6);
  });
  it('scales campaign income by waves survived while leaving the first stage and endless untouched', () => {
    const run = {
      stageId: 5,
      endless: false,
      won: false,
      wave: 1,
      kills: 0,
      stars: 0,
      prevClearedStage: 4,
      prevBestStars: 0,
    };
    expect(computeRunRewards(run).coins).toBe(10);
    expect(computeRunRewards({ ...run, wave: 10 }).coins).toBe(100 + 9 * 4 * 9);
    expect(computeRunRewards({ ...run, wave: 10, endless: true }).coins).toBe(100);
    expect(computeRunRewards({ ...run, wave: 10, stageId: 1 }).coins).toBe(100);
    const first = computeRunRewards({ ...run, won: true, wave: 20 });
    const repeat = computeRunRewards({ ...run, won: true, wave: 20, prevClearedStage: 5 });
    expect(first.coins).toBe(2 * repeat.coins);
  });
});
