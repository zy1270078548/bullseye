import { describe, expect, it } from 'vitest';
import { generateTalentDesc } from '../src/data/descTemplates';
import { ALL_SKILLS, getSkillDef } from '../src/data/skills';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { meetsRequires } from '../src/sim/offers/offerGenerator';
import type { SkillId } from '../src/sim/types';

interface ClassicBuildSpec {
  name: string;
  skills: readonly SkillId[];
  steps: ReadonlyArray<{ skill: SkillId; talent: string }>;
}

// All 6 classic builds from 重构方案/03_技能全表.md §14
const CLASSIC_BUILDS: readonly ClassicBuildSpec[] = [
  {
    name: '奥弹流',
    skills: ['missile', 'fireball', 'ice', 'focus'],
    steps: [
      { skill: 'missile', talent: 'multicast' },
      { skill: 'missile', talent: 'multicast2' },
      { skill: 'missile', talent: 'volley' },
      { skill: 'missile', talent: 'amp' },
      { skill: 'missile', talent: 'blast' },
      { skill: 'fireball', talent: 'impact' },
      { skill: 'missile', talent: 'fireMissile' },
      { skill: 'missile', talent: 'pierce' },
      { skill: 'missile', talent: 'evo_storm' },
      { skill: 'focus', talent: 'arcaneAmp' },
      { skill: 'focus', talent: 'focal' },
      { skill: 'focus', talent: 'guided' },
    ],
  },
  {
    name: '冰控流',
    skills: ['ice', 'nova', 'log', 'tornado'],
    steps: [
      { skill: 'ice', talent: 'amp' },
      { skill: 'ice', talent: 'pierce' },
      { skill: 'ice', talent: 'frost' },
      { skill: 'ice', talent: 'evo_tri' },
      { skill: 'nova', talent: 'deepFreeze' },
      { skill: 'nova', talent: 'heart' },
      { skill: 'nova', talent: 'evo_zero' },
      { skill: 'nova', talent: 'bite' },
      { skill: 'nova', talent: 'crystal' },
      { skill: 'nova', talent: 'mastery' },
      { skill: 'log', talent: 'shatter' },
    ],
  },
  {
    name: '雷电流',
    skills: ['thunder', 'chain', 'tornado'],
    steps: [
      { skill: 'thunder', talent: 'amp' },
      { skill: 'thunder', talent: 'highVolt' },
      { skill: 'thunder', talent: 'sanction' },
      { skill: 'thunder', talent: 'evo_judge' },
      { skill: 'chain', talent: 'highVolt' },
      { skill: 'chain', talent: 'ion' },
      { skill: 'chain', talent: 'ionAmp' },
      { skill: 'chain', talent: 'sympathy' },
      { skill: 'chain', talent: 'thunderAmp' },
      { skill: 'tornado', talent: 'size' },
      { skill: 'tornado', talent: 'amp' },
      { skill: 'tornado', talent: 'assault' },
      { skill: 'tornado', talent: 'lightning' },
    ],
  },
  {
    name: '双风流',
    skills: ['tornado', 'hurricane', 'nova'],
    steps: [
      { skill: 'tornado', talent: 'double' },
      { skill: 'tornado', talent: 'size' },
      { skill: 'tornado', talent: 'evo_super' },
      { skill: 'hurricane', talent: 'multicast' },
      { skill: 'hurricane', talent: 'gather' },
      { skill: 'hurricane', talent: 'vacuum' },
      { skill: 'hurricane', talent: 'collapse' },
      { skill: 'hurricane', talent: 'turbulence' },
      { skill: 'hurricane', talent: 'evo_gale' },
    ],
  },
  {
    name: '火焰流',
    skills: ['fireball', 'meteor', 'log', 'grenade'],
    steps: [
      { skill: 'fireball', talent: 'blast' },
      { skill: 'fireball', talent: 'burst' },
      { skill: 'fireball', talent: 'impact' },
      { skill: 'fireball', talent: 'evo_pyro' },
      { skill: 'fireball', talent: 'ignite' },
      { skill: 'fireball', talent: 'spread' },
      { skill: 'meteor', talent: 'amp' },
      { skill: 'meteor', talent: 'range' },
      { skill: 'meteor', talent: 'precise' },
      { skill: 'meteor', talent: 'burning' },
      { skill: 'log', talent: 'extend' },
      { skill: 'log', talent: 'ignite' },
    ],
  },
  {
    name: '激光流',
    skills: ['pulse', 'focus', 'missile'],
    steps: [
      { skill: 'pulse', talent: 'amp' },
      { skill: 'pulse', talent: 'wide' },
      { skill: 'pulse', talent: 'overload' },
      { skill: 'pulse', talent: 'evo_wave' },
      { skill: 'focus', talent: 'focal' },
      { skill: 'focus', talent: 'focalBlast' },
      { skill: 'focus', talent: 'tune' },
      { skill: 'focus', talent: 'arcaneAmp' },
    ],
  },
];

describe('M2 All 13 Skills Integrity & 6 Classic Builds (03 §14)', () => {
  it('registers all 13 skills and renders every talent description cleanly', () => {
    expect(ALL_SKILLS.length).toBe(13);
    let totalTalents = 0;
    for (const def of ALL_SKILLS) {
      expect(def.talents.length).toBeGreaterThanOrEqual(8);
      for (const t of def.talents) {
        totalTalents++;
        const desc = generateTalentDesc(t);
        expect(desc, `${def.id}:${t.id}`).not.toMatch(/\{.*\}/);
      }
    }
    expect(totalTalents).toBeGreaterThanOrEqual(130);
  });

  it('can assemble all 6 classic builds cleanly respecting every prerequisite chain', () => {
    for (const build of CLASSIC_BUILDS) {
      const w = createBattleWorld({ seed: 100, bare: true });
      for (const sid of build.skills) {
        const def = getSkillDef(sid)!;
        expect(w.learnSkill(def, 0), `${build.name} learn ${sid}`).not.toBeNull();
      }
      for (const step of build.steps) {
        const def = getSkillDef(step.skill)!;
        const tDef = def.talents.find((t) => t.id === step.talent)!;
        expect(tDef, `${build.name} missing ${step.skill}:${step.talent}`).toBeDefined();
        expect(
          meetsRequires(w, step.skill, tDef.requires),
          `${build.name} unmet prereq for ${step.skill}:${step.talent}`,
        ).toBe(true);
        w.addSkillTalent(step.skill, step.talent);
      }
    }
  });
});
