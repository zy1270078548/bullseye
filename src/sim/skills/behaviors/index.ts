import type { SkillId } from '../../types';
import type { SkillInstance } from '../SkillInstance';
import type { World } from '../../World';
import { castBallLightning } from './ball';
import { castChain } from './chain';
import { castFireball } from './fireball';
import { castFocus } from './focus';
import { castGrenade } from './grenade';
import { castHurricane } from './hurricane';
import { castIce } from './ice';
import { castLog } from './log';
import { castMeteor } from './meteor';
import { castMissile } from './missile';
import { castNova } from './nova';
import { castPulse } from './pulse';
import { castThunder } from './thunder';
import { castTornado } from './tornado';

export type SkillCastFn = (world: World, inst: SkillInstance, isExtraCast?: boolean) => boolean;

const BEHAVIORS: Record<SkillId, SkillCastFn> = {
  missile: castMissile,
  fireball: castFireball,
  ice: castIce,
  thunder: castThunder,
  log: castLog,
  pulse: castPulse,
  focus: castFocus,
  nova: castNova,
  chain: castChain,
  meteor: castMeteor,
  tornado: castTornado,
  grenade: castGrenade,
  hurricane: castHurricane,
  ball: castBallLightning,
};

export function castSkillBehavior(world: World, inst: SkillInstance, isExtraCast = false): boolean {
  return BEHAVIORS[inst.id](world, inst, isExtraCast);
}
