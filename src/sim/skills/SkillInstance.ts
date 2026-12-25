import { SKILL_SCHEDULE } from '../../data/balance';
import type { SkillDef, SkillId, SkillInstanceView, SkillStats } from '../types';
import { computeSkillStats, createZeroStats } from './statCalc';

export class SkillInstance implements SkillInstanceView {
  readonly id: SkillId;
  readonly def: SkillDef;
  readonly stats: SkillStats = createZeroStats();
  readonly talents = new Map<string, number>();
  readonly flags = new Set<string>();

  skillAmp = 1;
  cdLeft: number;
  finalCd: number;
  totalTalents = 0;
  evolved = false;
  castCount = 0;
  retryTimer = 0;
  channeling = false;
  reserveCdLeft = 0;
  reserveUsedThisWave = 0;
  lastColumnX = -1;
  dirty = true;

  constructor(def: SkillDef, initialCd: number = SKILL_SCHEDULE.newSkillInitialCd) {
    this.id = def.id;
    this.def = def;
    this.cdLeft = initialCd;
    this.finalCd = def.base.cd ?? 1;
    this.recompute([this], 0);
  }

  addTalent(talentId: string): number {
    const next = (this.talents.get(talentId) ?? 0) + 1;
    this.talents.set(talentId, next);
    this.dirty = true;
    return next;
  }

  getTalentStacks(talentId: string): number {
    return this.talents.get(talentId) ?? 0;
  }

  hasTalent(talentId: string): boolean {
    return (this.talents.get(talentId) ?? 0) > 0;
  }

  recompute(
    allSkills: readonly SkillInstance[],
    globalCdrPct: number,
    spellbookDmgBonus = 0,
    hasMulticastGem = false,
    multicastPenalty = 0.15,
    starterDmgBonus = 0,
    spellbookCdr = 0,
  ): void {
    const res = computeSkillStats(
      this,
      allSkills,
      globalCdrPct,
      this.stats,
      this.flags,
      spellbookDmgBonus,
      hasMulticastGem,
      multicastPenalty,
      starterDmgBonus,
      spellbookCdr,
    );
    this.skillAmp = res.skillAmp;
    this.finalCd = res.finalCd;
    this.evolved = res.evolved;
    this.totalTalents = res.totalTalents;
    this.dirty = false;
  }
}
