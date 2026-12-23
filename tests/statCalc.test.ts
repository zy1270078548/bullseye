import { describe, expect, it } from 'vitest';
import { FIREBALL_SKILL } from '../src/data/skills/fireball';
import { ICE_SKILL } from '../src/data/skills/ice';
import { MISSILE_SKILL } from '../src/data/skills/missile';
import { SkillInstance } from '../src/sim/skills/SkillInstance';
import { computeSkillStats } from '../src/sim/skills/statCalc';
import type { SkillDef } from '../src/sim/types';

describe('M1-4 statCalc', () => {
  it('applies base -> add -> mul -> set order, dmgPct amp, global CDR cap, and min CD floor', () => {
    const inst = new SkillInstance(MISSILE_SKILL, 0);
    // blast (+45 radius, +0.5 coef) + blastAmp (*1.3 radius, *1.8 coef)
    inst.addTalent('blast');
    inst.addTalent('blastAmp');
    // amp x2 => dmgPct +0.8 => skillAmp 1.8
    inst.addTalent('amp');
    inst.addTalent('amp');
    // multicast (+1 extraCast, coef *0.7) + volley x2 (+2 count, coef *0.9 *0.9)
    inst.addTalent('multicast');
    inst.addTalent('volley');
    inst.addTalent('volley');
    // evo_storm (cd *0.95, count +2)
    inst.addTalent('evo_storm');

    inst.recompute([inst], 0.25);

    expect(inst.stats.explodeRadius).toBeCloseTo(45 * 1.3, 4);
    expect(inst.stats.explodeCoef).toBeCloseTo(0.5 * 1.8, 4);
    expect(inst.skillAmp).toBeCloseTo(1.8, 4);
    expect(inst.stats.extraCasts).toBe(1);
    expect(inst.stats.count).toBe(5); // 1 base + 2 volley + 2 evo
    expect(inst.stats.coef).toBeCloseTo(1.0 * 0.7 * 0.9 * 0.9, 5);
    expect(inst.evolved).toBe(true);
    // finalCd = base.cd * 0.95 * (1 - 0.25)
    expect(inst.finalCd).toBeCloseTo(MISSILE_SKILL.base.cd! * 0.95 * 0.75, 4);

    // Global CDR capped at 50% and minSkillCd floored at 0.25s
    const fastSkill: SkillDef = {
      ...MISSILE_SKILL,
      base: { ...MISSILE_SKILL.base, cd: 0.3 },
    };
    const fastInst = new SkillInstance(fastSkill, 0);
    fastInst.recompute([fastInst], 0.9); // capped to 0.5 -> 0.15 -> floored to 0.25
    expect(fastInst.finalCd).toBe(0.25);
  });

  it('collects cross-skill target effects from other owned skills', () => {
    const fakeMasterySkill: SkillDef = {
      ...FIREBALL_SKILL,
      talents: [
        ...FIREBALL_SKILL.talents,
        {
          id: 'cross_test',
          name: '跨技能测试',
          tier: 1,
          kind: 'cross',
          effects: [
            { stat: 'cd', op: 'mul', value: 0.75, target: 'ice' },
            { stat: 'dmgPct', op: 'add', value: 0.6, target: 'ice' },
          ],
          descTpl: 'test',
        },
      ],
    };

    const fb = new SkillInstance(fakeMasterySkill, 0);
    const ice = new SkillInstance(ICE_SKILL, 0);
    fb.addTalent('cross_test');

    const res = computeSkillStats(ice, [fb, ice], 0);
    expect(res.finalCd).toBeCloseTo(ICE_SKILL.base.cd! * 0.75, 4);
    expect(res.skillAmp).toBeCloseTo(1.6, 4);
  });
});
