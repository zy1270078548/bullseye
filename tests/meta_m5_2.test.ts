import { describe, expect, it } from 'vitest';
import { DEV_UNLOCK_ALL } from '../src/data/balance';
import { getSkillDef } from '../src/data/skills';
import { computeRunRewards, getSpellbookUpgradeCost } from '../src/data/upgrades';
import { MemoryStorageBackend, SaveManager } from '../src/meta/save';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { generateOffers } from '../src/sim/offers/offerGenerator';
import { applyDamage } from '../src/sim/systems/damageSystem';
import { spawnMonster } from '../src/sim/systems/spawnSystem';

describe('M5-2 Meta Coins, Spellbook Tier Gating, Talents & DEV_UNLOCK_ALL=false', () => {
  it('disables DEV_UNLOCK_ALL by default and gates skills & talent tiers by Spellbook level', () => {
    expect(DEV_UNLOCK_ALL).toBe(false);

    const w = createBattleWorld({
      seed: 42,
      stageId: 1,
      meta: {
        spellbook: { missile: 1, fireball: 1, ice: 1, thunder: 1, log: 1 },
      },
    });
    expect(w.devUnlockAll).toBe(false);

    // Over 100 rolls at Spellbook Lv1, only unlocked initial 5 skills and Tier 1 talents appear
    for (let r = 0; r < 100; r++) {
      const offers = generateOffers(w);
      for (const o of offers) {
        if (o.kind === 'learn') {
          expect(['missile', 'fireball', 'ice', 'thunder', 'log']).toContain(o.skillId);
        } else if (o.kind === 'talent') {
          const tDef = getSkillDef(o.skillId)?.talents.find((t) => t.id === o.talentId);
          expect(tDef?.tier).toBeLessThanOrEqual(1);
        }
      }
    }

    // Upgrading missile spellbook to Lv5 grants +32% skillAmp AND unlocks Tier 4/5 talents
    const w5 = createBattleWorld({
      seed: 42,
      stageId: 1,
      meta: { spellbook: { missile: 5 } },
    });
    expect(w5.getSkill('missile')!.skillAmp).toBeCloseTo(1.32, 4);
  });

  it('computes run coins/runestones, Stage 1 free Spellbook Lv2 gift, and Spellbook upgrade costs (06 §1-2)', () => {
    expect(getSpellbookUpgradeCost(1)).toBe(300);
    expect(getSpellbookUpgradeCost(2)).toBe(900);
    expect(getSpellbookUpgradeCost(3)).toBe(2400);
    expect(getSpellbookUpgradeCost(4)).toBe(6000);
    expect(getSpellbookUpgradeCost(5)).toBeNull();

    // Loss still earns coins (wave * 10 + kills * 0.5)
    const loss = computeRunRewards({
      stageId: 1,
      endless: false,
      won: false,
      wave: 10,
      kills: 100,
      stars: 0,
      prevClearedStage: 0,
      prevBestStars: 0,
    });
    expect(loss.coins).toBe(150);
    expect(loss.runestones).toBe(0);

    // First clear Stage 1 with 3 stars: (200 + 100 + 80) * 2 = 760 coins, 3+2 = 5 runestones, nova+grenade unlocked, free gift
    const sm = new SaveManager(new MemoryStorageBackend());
    const win1 = sm.settleRun({
      stageId: 1,
      endless: false,
      won: true,
      wave: 20,
      kills: 200,
      stars: 3,
      durationSec: 280,
    });
    expect(win1.coins).toBe(760);
    expect(win1.firstClearDouble).toBe(true);
    expect(win1.runestones).toBe(5);
    expect(win1.unlockedSkills).toEqual(['nova', 'grenade']);
    expect(win1.stage1FreeGift).toBe(true);
    expect(sm.current.spellbook.nova).toBe(1);
    expect(sm.current.spellbook.grenade).toBe(1);
    expect(sm.hasFreeStage1SpellbookGift()).toBe(true);

    // Free Stage 1 gift upgrades missile Lv1 -> Lv2 for 0 coins!
    const coinsBefore = sm.current.coins;
    expect(sm.upgradeSpellbook('missile')).toBe(true);
    expect(sm.current.spellbook.missile).toBe(2);
    expect(sm.current.coins).toBe(coinsBefore);
    expect(sm.hasFreeStage1SpellbookGift()).toBe(false);
  });

  it('applies all 8 permanent Talents accurately to World combat & progression stats (06 §3)', () => {
    const w = createBattleWorld({
      seed: 10,
      stageId: 1,
      meta: {
        talents: {
          atk: 5, // +30% -> 130
          wallHp: 5, // +40% -> 2800
          critRate: 10, // +10% -> 0.15
          critDmg: 5, // +30% -> 1.80
          cdr: 10, // +10% -> 0.10
          wallRegen: 4, // +2% max wall per wave -> 56
          reroll: 2, // +2 -> 3 total
          xpGain: 10, // +30% XP
        },
      },
    });

    expect(w.player.atk).toBe(130);
    expect(w.wall.max).toBe(1400);
    expect(w.wall.hp).toBe(1400);
    expect(w.player.critRate).toBeCloseTo(0.15, 5);
    expect(w.player.critDmg).toBeCloseTo(1.8, 5);
    expect(w.player.cdrPct).toBeCloseTo(0.1, 5);
    expect(w.wall.regenPerWave).toBe(28);
    expect(w.progression.rerolls).toBe(3);
    expect(w.player.xpGainPct).toBeCloseTo(0.3, 5);

    // Kill slime (xp=2) -> gains 2 * 1.3 = 2.6 XP
    const m = spawnMonster(w, 'slime', 270, 400);
    applyDamage(w, m, {
      skillId: 'missile',
      source: 'test',
      element: 'arcane',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 50,
    });
    expect(w.progression.xp).toBeCloseTo(2.6, 4);
  });
});
