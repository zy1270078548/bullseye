import { PLAYER_BASE } from '../../data/balance';
import { clamp } from '../../core/math';
import type { Effect, SkillDef, SkillId, SkillStats, StatKey, TalentDef } from '../types';

export const ALL_STAT_KEYS: readonly StatKey[] = [
  'cd',
  'coef',
  'count',
  'extraCasts',
  'castGap',
  'speed',
  'pierce',
  'size',
  'radius',
  'width',
  'length',
  'duration',
  'tick',
  'hits',
  'slowPct',
  'slowDur',
  'freeze',
  'stun',
  'paralyze',
  'knockback',
  'burnCoef',
  'burnDur',
  'bounces',
  'bounceRange',
  'splitCount',
  'splitCoef',
  'explodeRadius',
  'explodeCoef',
  'pullRadius',
  'pullForce',
  'moveSpeed',
];

export function createZeroStats(): SkillStats {
  return {
    cd: 1,
    coef: 1,
    count: 1,
    extraCasts: 0,
    castGap: 0.15,
    speed: 0,
    pierce: 0,
    size: 1,
    radius: 0,
    width: 0,
    length: 0,
    duration: 0,
    tick: 0,
    hits: 1,
    slowPct: 0,
    slowDur: 0,
    freeze: 0,
    stun: 0,
    paralyze: 0,
    knockback: 0,
    burnCoef: 0,
    burnDur: 0,
    bounces: 0,
    bounceRange: 0,
    splitCount: 0,
    splitCoef: 0,
    explodeRadius: 0,
    explodeCoef: 0,
    pullRadius: 0,
    pullForce: 0,
    moveSpeed: 0,
  };
}

export interface StatCalcSource {
  id: SkillId;
  def: SkillDef;
  talents: ReadonlyMap<string, number>;
}

export interface StatCalcOutput {
  stats: SkillStats;
  skillAmp: number;
  finalCd: number;
  flags: Set<string>;
  evolved: boolean;
  totalTalents: number;
}

/**
 * Recomputes final stats for `targetSkill` across all owned skills (collecting cross-skill
 * `effect.target === targetSkill.id` modifiers).
 * Order per 03 §0: base -> all add -> all mul -> all set; dmgPct summed into skillAmp.
 */
export function computeSkillStats(
  targetSkill: StatCalcSource,
  allSkills: readonly StatCalcSource[],
  globalCdrPct: number,
  outStats?: SkillStats,
  outFlags?: Set<string>,
  spellbookDmgBonus = 0,
  hasMulticastGem = false,
  multicastPenalty = 0.15,
  starterDmgBonus = 0,
  spellbookCdr = 0,
): StatCalcOutput {
  const stats = outStats ?? createZeroStats();
  const defaults = createZeroStats();
  const base = targetSkill.def.base;
  for (let i = 0; i < ALL_STAT_KEYS.length; i++) {
    const k = ALL_STAT_KEYS[i]!;
    stats[k] = base[k] ?? defaults[k];
  }

  const flags = outFlags ?? new Set<string>();
  flags.clear();

  let evolved = false;
  let totalTalents = 0;
  let dmgPctSum = 0;

  // Collect matching (effect, stacks) without extra allocations by doing 3 passes:
  // pass 0: add + dmgPct + flags/meta; pass 1: mul; pass 2: set
  for (let pass = 0; pass < 3; pass++) {
    for (let sIdx = 0; sIdx < allSkills.length; sIdx++) {
      const src = allSkills[sIdx]!;
      const isSelf = src.id === targetSkill.id;
      const defs = src.def.talents;

      for (let tIdx = 0; tIdx < defs.length; tIdx++) {
        const tDef: TalentDef = defs[tIdx]!;
        const stacks = src.talents.get(tDef.id) ?? 0;
        if (stacks <= 0) continue;

        if (pass === 0 && isSelf) {
          totalTalents += stacks;
          if (tDef.kind === 'evolution') {
            evolved = true;
          }
          if (tDef.flags) {
            for (let f = 0; f < tDef.flags.length; f++) {
              flags.add(tDef.flags[f]!);
            }
          }
        }

        const effects: readonly Effect[] = tDef.effects;
        for (let eIdx = 0; eIdx < effects.length; eIdx++) {
          const eff = effects[eIdx]!;
          const effTarget = eff.target ?? src.id;
          if (effTarget !== targetSkill.id) continue;

          if (eff.stat === 'dmgPct') {
            if (pass === 0) {
              dmgPctSum += eff.value * stacks;
            }
            continue;
          }

          if (pass === 0 && eff.op === 'add') {
            stats[eff.stat] += eff.value * stacks;
          } else if (pass === 1 && eff.op === 'mul') {
            for (let st = 0; st < stacks; st++) {
              stats[eff.stat] *= eff.value;
            }
          } else if (pass === 2 && eff.op === 'set') {
            stats[eff.stat] = eff.value;
          }
        }
      }
    }
  }

  const clampedGlobalCdr = clamp(globalCdrPct, 0, PLAYER_BASE.maxGlobalCdr);
  const clampedBookCdr = clamp(spellbookCdr, 0, 0.3);
  const finalCd = Math.max(
    PLAYER_BASE.minSkillCd,
    stats.cd * (1 - clampedGlobalCdr) * (1 - clampedBookCdr),
  );

  // Spellbook damage acts as an independent multiplier so late-game Spellbook levels (Lv1..15)
  // never get diluted out by in-run dmgPct talents.
  let skillAmp = Math.max(
    0.1,
    (1 + dmgPctSum + starterDmgBonus) * (1 + Math.max(0, spellbookDmgBonus)),
  );
  // Multicast Gem (06 §4 + Phase C-1): skills with extraCasts gain +1 extra cast at rarity-scaled penalty
  if (hasMulticastGem && stats.extraCasts > 0) {
    stats.extraCasts += 1;
    skillAmp = Math.max(0.1, skillAmp * (1 - multicastPenalty));
  }

  return {
    stats,
    skillAmp,
    finalCd,
    flags,
    evolved,
    totalTalents,
  };
}
