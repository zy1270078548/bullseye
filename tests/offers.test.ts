import { describe, expect, it } from 'vitest';
import { xpNeedForLevel } from '../src/data/balance';
import { generateFallbackDesc, generateTalentDesc } from '../src/data/descTemplates';
import { FUSIONS } from '../src/data/fusions';
import { ALL_SKILLS } from '../src/data/skills';
import { FIREBALL_SKILL } from '../src/data/skills/fireball';
import { ICE_SKILL } from '../src/data/skills/ice';
import { MISSILE_SKILL } from '../src/data/skills/missile';
import { FALLBACK_TALENTS } from '../src/data/talentsGlobal';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { applyOffer, generateOffers, meetsRequires } from '../src/sim/offers/offerGenerator';
import type { SkillDef } from '../src/sim/types';

describe('M1-5 XP curve & progression', () => {
  it('matches XP curve monotonicity and milestone scaling', () => {
    expect(xpNeedForLevel(1)).toBe(5);
    expect(xpNeedForLevel(5)).toBeGreaterThan(xpNeedForLevel(1));
    expect(xpNeedForLevel(10)).toBeGreaterThan(xpNeedForLevel(5));
    expect(xpNeedForLevel(20)).toBeGreaterThan(xpNeedForLevel(10));
    expect(xpNeedForLevel(30)).toBeGreaterThan(xpNeedForLevel(20));
  });

  it('queues multi-level pendingPicks and keeps choosing until exhausted', () => {
    const w = createBattleWorld({ seed: 10 });
    // Grant enough XP to jump Lv1 -> Lv3
    w.progression.xp = xpNeedForLevel(1) + xpNeedForLevel(2) + 2;
    for (let i = 0; i < 15; i++) w.step(1 / 60);

    expect(w.progression.level).toBe(3);
    expect(w.progression.pendingPicks).toBe(2);
    expect(w.state).toBe('choosing');
    expect(w.progression.offers?.length).toBe(3);

    // Pick 1 -> stays choosing for pick 2
    expect(w.chooseOffer(0)).toBe(true);
    expect(w.progression.pendingPicks).toBe(1);
    expect(w.state).toBe('choosing');

    // Pick 2 -> returns to playing
    expect(w.chooseOffer(0)).toBe(true);
    expect(w.progression.pendingPicks).toBe(0);
    expect(w.state).toBe('playing');
  });
});

describe('M1-5 descGen templates', () => {
  it('renders every talent and fallback description cleanly with zero unresolved placeholders', () => {
    for (const skill of ALL_SKILLS) {
      for (const t of skill.talents) {
        const desc = generateTalentDesc(t);
        expect(desc, `${skill.id}:${t.id}`).not.toMatch(/\{.*\}/);
        expect(desc.length, `${skill.id}:${t.id}`).toBeGreaterThan(4);
      }
    }
    for (const fb of FALLBACK_TALENTS) {
      const desc = generateFallbackDesc(fb);
      expect(desc).not.toMatch(/\{.*\}/);
    }

    // Spot-check exact values
    const evoStorm = MISSILE_SKILL.talents.find((t) => t.id === 'evo_storm')!;
    expect(generateTalentDesc(evoStorm)).toContain('×0.95');
    expect(generateTalentDesc(evoStorm)).toContain('+2');
    expect(generateTalentDesc(evoStorm)).toContain('15%');

    const multicast = MISSILE_SKILL.talents.find((t) => t.id === 'multicast')!;
    expect(generateTalentDesc(multicast)).toContain('70%');

    const heavy = ICE_SKILL.talents.find((t) => t.id === 'heavy')!;
    expect(generateTalentDesc(heavy)).toContain('×0.8');
    expect(generateTalentDesc(heavy)).toContain('×1.5');
  });
});

describe('M1-5 offerGenerator rules', () => {
  it('never offers talents with unmet prerequisites across 10,000 draws', () => {
    const w = createBattleWorld({ seed: 2026 });
    // Owns only missile with 0 talents -> multicast2, blast, fireMissile, pierce, split, evo_storm etc. are all locked
    for (let i = 0; i < 10000; i++) {
      const offers = generateOffers(w);
      expect(offers.length).toBe(3);

      // Verify max 2 cards per skill
      const perSkill = new Map<string, number>();
      for (const o of offers) {
        if (o.kind === 'talent') {
          perSkill.set(o.skillId, (perSkill.get(o.skillId) ?? 0) + 1);
          const def = ALL_SKILLS.find((s) => s.id === o.skillId)!;
          const tDef = def.talents.find((t) => t.id === o.talentId)!;
          expect(meetsRequires(w, o.skillId, tDef.requires)).toBe(true);
        } else if (o.kind === 'learn') {
          perSkill.set(o.skillId, (perSkill.get(o.skillId) ?? 0) + 1);
        }
      }
      for (const cnt of perSkill.values()) {
        expect(cnt).toBeLessThanOrEqual(2);
      }
    }
  });

  it('enforces mutual exclusions cleanly', () => {
    const w = createBattleWorld({ seed: 99, bare: true });
    const dummySkill: SkillDef = {
      ...MISSILE_SKILL,
      talents: [
        {
          id: 'route_a',
          name: '路线A',
          tier: 1,
          kind: 'normal',
          excludes: ['route_b'],
          effects: [],
          descTpl: 'A',
        },
        {
          id: 'route_b',
          name: '路线B',
          tier: 1,
          kind: 'normal',
          excludes: ['route_a'],
          effects: [],
          descTpl: 'B',
        },
        {
          id: 'other',
          name: '其他',
          tier: 1,
          kind: 'normal',
          maxStacks: 5,
          effects: [],
          descTpl: 'C',
        },
      ],
    };
    w.learnSkill(dummySkill, 0);
    w.addSkillTalent('missile', 'route_a');

    for (let i = 0; i < 500; i++) {
      const offers = generateOffers(w);
      for (const o of offers) {
        if (o.kind === 'talent') {
          expect(o.talentId).not.toBe('route_b');
        }
      }
    }
  });

  it('never offers learn cards when skill bar is full (5 skills)', () => {
    const w = createBattleWorld({ seed: 55, bare: true });
    // Fill all 5 skill slots
    const ids = ['missile', 'fireball', 'ice', 'thunder', 'log'] as const;
    for (const id of ids) {
      w.learnSkill({ ...MISSILE_SKILL, id }, 0);
    }
    expect(w.skills.length).toBe(5);

    for (let i = 0; i < 200; i++) {
      const offers = generateOffers(w);
      expect(offers.every((o) => o.kind !== 'learn')).toBe(true);
    }
  });

  it('guarantees evolution on first eligibility, then returns to normal weight if skipped', () => {
    const w = createBattleWorld({ seed: 123, devUnlockAll: true });
    // Satisfy evo_storm prerequisites: multicast2 + volley + amp
    w.addSkillTalent('missile', 'multicast');
    w.addSkillTalent('missile', 'multicast2');
    w.addSkillTalent('missile', 'volley');
    w.addSkillTalent('missile', 'amp');

    // First draw MUST contain evo_storm!
    const firstDraw = generateOffers(w);
    const hasEvoFirst = firstDraw.some((o) => o.kind === 'talent' && o.talentId === 'evo_storm');
    expect(hasEvoFirst).toBe(true);

    // Subsequent draws are no longer forced (at least one out of 50 draws omits it)
    let omittedOnce = false;
    for (let i = 0; i < 50; i++) {
      const offers = generateOffers(w);
      if (!offers.some((o) => o.kind === 'talent' && o.talentId === 'evo_storm')) {
        omittedOnce = true;
        break;
      }
    }
    expect(omittedOnce).toBe(true);
  });

  it('enforces relevance guarantee (>=2 skills => >=1 owned-skill talent), reroll, and fallback cards', () => {
    const w = createBattleWorld({ seed: 321 });
    w.learnSkill(FIREBALL_SKILL, 0);

    for (let i = 0; i < 200; i++) {
      const offers = generateOffers(w);
      expect(offers.some((o) => o.kind === 'talent')).toBe(true);
    }

    // Reroll consumes 1 reroll and yields fresh offers
    w.openOffers();
    expect(w.progression.rerolls).toBe(1);
    expect(w.reroll()).toBe(true);
    expect(w.progression.rerolls).toBe(0);
    expect(w.reroll()).toBe(false);

    // Exhaust all talents across 5 owned skills -> fallback cards fill remaining slots
    const wFull = createBattleWorld({ seed: 444, bare: true });
    for (let s = 0; s < 5 && s < ALL_SKILLS.length; s++) {
      wFull.learnSkill(ALL_SKILLS[s]!, 0);
    }
    // If fewer than 5 skills exist, pad remaining slots with clones so learn cards cannot appear
    let pad = 0;
    while (wFull.skills.length < 5) {
      wFull.learnSkill({ ...MISSILE_SKILL, id: (['thunder', 'log', 'pulse', 'nova', 'meteor'] as const)[pad++]! }, 0);
    }
    for (const inst of wFull.skills) {
      for (const t of inst.def.talents) {
        const max = t.maxStacks ?? 1;
        for (let k = 0; k < max; k++) inst.addTalent(t.id);
      }
    }
    for (const f of FUSIONS) wFull.fusions.add(f.id);
    wFull.recomputeAllSkills();

    const fbOffers = generateOffers(wFull);
    expect(fbOffers.length).toBe(3);
    expect(fbOffers.every((o) => o.kind === 'fallback')).toBe(true);

    // Apply fallback arcane_study boosts globalDmgPct +8%
    const arcaneCard = fbOffers.find((o) => o.kind === 'fallback' && o.fallbackId === 'arcane_study')!;
    applyOffer(wFull, arcaneCard);
    expect(wFull.player.globalDmgPct).toBeCloseTo(0.08, 5);
  });
});
