import type { SkillDef, SkillId, TalentDef } from '../../sim/types';
import { BALL_SKILL } from './ball';
import { CHAIN_SKILL } from './chain';
import { FIREBALL_SKILL } from './fireball';
import { FOCUS_SKILL } from './focus';
import { GRENADE_SKILL } from './grenade';
import { HURRICANE_SKILL } from './hurricane';
import { ICE_SKILL } from './ice';
import { LOG_SKILL } from './log';
import { METEOR_SKILL } from './meteor';
import { MISSILE_SKILL } from './missile';
import { NOVA_SKILL } from './nova';
import { PULSE_SKILL } from './pulse';
import { THUNDER_SKILL } from './thunder';
import { TORNADO_SKILL } from './tornado';

export const SKILL_DEFS: Readonly<Record<SkillId, SkillDef>> = {
  missile: MISSILE_SKILL,
  fireball: FIREBALL_SKILL,
  ice: ICE_SKILL,
  thunder: THUNDER_SKILL,
  log: LOG_SKILL,
  pulse: PULSE_SKILL,
  focus: FOCUS_SKILL,
  nova: NOVA_SKILL,
  chain: CHAIN_SKILL,
  meteor: METEOR_SKILL,
  tornado: TORNADO_SKILL,
  grenade: GRENADE_SKILL,
  hurricane: HURRICANE_SKILL,
  ball: BALL_SKILL,
};

export const ALL_SKILLS: readonly SkillDef[] = [
  MISSILE_SKILL,
  FIREBALL_SKILL,
  ICE_SKILL,
  THUNDER_SKILL,
  LOG_SKILL,
  PULSE_SKILL,
  FOCUS_SKILL,
  NOVA_SKILL,
  CHAIN_SKILL,
  METEOR_SKILL,
  TORNADO_SKILL,
  GRENADE_SKILL,
  HURRICANE_SKILL,
  BALL_SKILL,
];

export function getSkillDef(id: SkillId): SkillDef | undefined {
  return SKILL_DEFS[id];
}

export function getTalentDef(skillId: SkillId, talentId: string): TalentDef | undefined {
  const def = SKILL_DEFS[skillId];
  if (!def) return undefined;
  for (let i = 0; i < def.talents.length; i++) {
    const t = def.talents[i]!;
    if (t.id === talentId) return t;
  }
  return undefined;
}
