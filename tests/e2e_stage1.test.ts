import { describe, expect, it } from 'vitest';
import { getSkillDef } from '../src/data/skills';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import type { Offer } from '../src/sim/types';

function pickGreedyIndex(offers: readonly Offer[]): number {
  // Prefer evolution > cross > strong recommended talent > learn new skill > fallback > negative
  let bestIdx = 0;
  let bestScore = -1e9;
  for (let i = 0; i < offers.length; i++) {
    const o = offers[i]!;
    let score = 1;
    if (o.isEvolution) score = 165;
    else if (o.kind === 'learn') score = 48;
    else if (o.kind === 'talent' && o.talentKind === 'negative') score = -60;
    else if (o.kind === 'talent') {
      const def = getSkillDef(o.skillId);
      const recIdx = def ? def.recommended.indexOf(o.talentId) : -1;
      const recScore = recIdx >= 0 ? 45 - recIdx * 2.5 : 5;
      score = (o.talentKind === 'cross' ? 80 : 35) + recScore;
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

describe('M1 End-to-End Stage 1 Determinism & Playability', () => {
  it('runs a full deterministic Stage 1 playthrough with zero NaNs and identical state hash across identical seeds', () => {
    const runOnce = () => {
      const w = createBattleWorld({
        seed: 202601,
        stageId: 1,
        meta: {
          spellbook: { missile: 1, fireball: 1, ice: 1, thunder: 1, log: 1 },
        },
      });
      const maxSteps = 60 * 60 * 14; // up to 14 min sim time
      let picks = 0;

      for (let i = 0; i < maxSteps; i++) {
        if (w.state === 'choosing' && w.progression.offers) {
          const idx = pickGreedyIndex(w.progression.offers);
          w.chooseOffer(idx);
          picks++;
          continue;
        }
        if (w.state !== 'playing') break;
        w.step(1 / 60);
      }

      return {
        state: w.state,
        wave: w.wave.current,
        level: w.progression.level,
        kills: w.stats.kills,
        picks,
        wallHp: w.wall.hp,
        hash: w.computeStateHash(),
        skills: w.skills.length,
        totalPoolMonsters: w.monsterPool.totalCreated,
        totalPoolProjectiles: w.projectilePool.totalCreated,
      };
    };

    const a = runOnce();
    const b = runOnce();

    // 100% deterministic full-game replay
    expect(a.hash).toBe(b.hash);
    expect(a.state).toBe(b.state);
    expect(a.wave).toBe(b.wave);
    expect(a.kills).toBe(b.kills);
    expect(a.wallHp).toBe(b.wallHp);

    // Playability sanity: reached deep into Stage 1 (or cleared it!), filled skill slots, leveled up well
    expect(a.skills).toBeGreaterThanOrEqual(3);
    expect(a.skills).toBeLessThanOrEqual(5);
    expect(a.level).toBeGreaterThanOrEqual(15);
    expect(a.kills).toBeGreaterThan(100);
    expect(a.wave).toBe(20);
    expect(a.state).toBe('won');
    expect(Number.isFinite(a.wallHp)).toBe(true);

    // Object pool reuse stays tightly bounded (no runaway allocations)
    expect(a.totalPoolMonsters).toBeLessThan(200);
    expect(a.totalPoolProjectiles).toBeLessThan(200);
  });
});
