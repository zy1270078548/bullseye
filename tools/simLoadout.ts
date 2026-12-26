import { MAX_ASCENSION } from '../src/data/ascension';
import { getRecommendedPower, MAX_CAMPAIGN_STAGE } from '../src/data/stages';
import {
  GEM_RARITY_META,
  getGemDef,
  getGemSlotCount,
  INITIAL_UNLOCKED_SKILLS,
  META_TALENTS,
  SPELLBOOK_MAX_LEVEL,
  STAGE_UNLOCK_SKILLS,
} from '../src/data/upgrades';
import type { GemId, MetaTalentId, SkillId, WorldMetaLoadout } from '../src/sim/types';

export type Policy =
  | 'random'
  | 'greedy'
  | 'all-builds'
  | 'build:arcane'
  | 'build:ice'
  | 'build:thunder'
  | 'build:wind'
  | 'build:fire'
  | 'build:ice-mix'
  | 'build:fire-mix'
  | 'build:laser';

export type MetaMode = 'none' | 'stage' | 'max';

interface BuildPreset {
  name: string;
  skills: readonly SkillId[];
  gems: readonly GemId[];
}

export const BUILD_PRESETS: Record<string, BuildPreset> = {
  arcane: {
    name: '奥弹流',
    skills: ['missile', 'fireball', 'ice', 'focus'],
    gems: ['first_strike', 'last_stand', 'multicast_gem'],
  },
  ice: {
    name: '冰控流',
    skills: ['missile', 'ice', 'nova', 'log', 'tornado'],
    gems: ['ice_starter', 'frost_heart', 'winter'],
  },
  thunder: {
    name: '雷电流',
    skills: ['thunder', 'chain', 'ball', 'ice', 'nova'],
    gems: ['thunder_starter', 'thunder_resonance', 'first_strike'],
  },
  wind: {
    name: '双风流',
    skills: ['missile', 'tornado', 'hurricane', 'pulse', 'fireball'],
    gems: ['volt_cloak', 'last_stand', 'first_strike'],
  },
  fire: {
    name: '火焰流',
    skills: ['missile', 'fireball', 'meteor', 'log', 'grenade'],
    gems: ['fire_starter', 'ember', 'first_strike'],
  },
  'ice-mix': {
    name: '冰雷协同',
    skills: ['ice', 'nova', 'chain', 'thunder', 'pulse'],
    gems: ['ice_starter', 'frost_heart', 'winter'],
  },
  'fire-mix': {
    name: '火风协同',
    skills: ['fireball', 'tornado', 'chain', 'hurricane', 'pulse'],
    gems: ['fire_starter', 'ember', 'first_strike'],
  },
  laser: {
    name: '激光流',
    skills: ['pulse', 'focus', 'missile', 'hurricane'],
    gems: ['last_stand', 'first_strike', 'fortress'],
  },
};

export const ALL_BUILD_POLICIES: readonly Policy[] = [
  'build:arcane',
  'build:ice',
  'build:thunder',
  'build:wind',
  'build:fire',
  'build:laser',
];

export const GEM_PRIORITY: readonly GemId[] = [
  'first_strike',
  'last_stand',
  'multicast_gem',
  'giant_slayer',
  'crit_surge',
  'cooldown_core',
  'fortress',
];

// Fixed reference loadouts at the displayed recommended power. A fresh save uses actual purchases instead.
export function buildMetaForStage(
  stage: number,
  mode: MetaMode,
  policy: Policy,
  ascension = 0,
): WorldMetaLoadout {
  const spellbook: Partial<Record<SkillId, number>> = {};
  const talents: Partial<Record<MetaTalentId, number>> = {};
  const max = mode === 'max';
  const cleared = max
    ? MAX_CAMPAIGN_STAGE
    : mode === 'none'
      ? 0
      : Math.max(ascension > 0 ? 1 : 0, stage - 1);
  const skills = [...INITIAL_UNLOCKED_SKILLS];
  for (let i = 1; i <= cleared; i++) skills.push(...(STAGE_UNLOCK_SKILLS[i] ?? []));
  for (const id of skills) spellbook[id] = 1;
  if (mode === 'none' || (!max && !cleared && !ascension)) return { spellbook, talents, gems: [] };

  const preset = BUILD_PRESETS[policy.slice(6)];
  const slots = getGemSlotCount(cleared, max ? MAX_ASCENSION : ascension - 1);
  const rarity = max ? 'legendary' : cleared >= 20 ? 'epic' : 'rare';
  const gems = [...new Set([...(preset?.gems ?? []), ...GEM_PRIORITY])]
    .filter((id) => getGemDef(id)!.unlockStage <= cleared)
    .slice(0, slots);
  const gemEntries = gems.map((id) => ({ id, rarity }) as const);
  const budget =
    getRecommendedPower(stage, ascension) - gems.length * GEM_RARITY_META[rarity].powerBonus;

  // Split points between books and talents, funding core books first.
  const core = preset?.skills ?? ['missile', 'thunder', 'fireball', 'ice'];
  skills.sort((a, b) => Number(core.includes(b)) - Number(core.includes(a)));
  const bookPoints = max ? skills.length * SPELLBOOK_MAX_LEVEL : Math.ceil(budget * 0.48);
  let remaining = budget;
  for (let i = 0; i < skills.length; i++) {
    const level = Math.min(
      SPELLBOOK_MAX_LEVEL,
      Math.max(1, Math.ceil((bookPoints - i) / skills.length)),
    );
    spellbook[skills[i]!] = level;
    remaining -= level;
  }
  for (const t of META_TALENTS) talents[t.id] = max ? t.maxLevel : 0;
  while (!max && remaining > 0) {
    const available = META_TALENTS.filter((t) => talents[t.id]! < t.maxLevel);
    if (!available.length) break;
    for (const t of available) {
      const n = Math.min(
        remaining,
        t.maxLevel - talents[t.id]!,
        t.id === 'atk' || t.id === 'wallHp' ? 2 : 1,
      );
      talents[t.id]! += n;
      remaining -= n;
    }
  }
  return { spellbook, talents, gems, gemEntries };
}
