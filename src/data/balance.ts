/**
 * Global combat & progression balance constants (see 重构方案/02_战斗核心机制.md).
 */
/** Officially disabled in M5-2 so Spellbook tier & stage unlock progression take effect (06 §6). */
export const DEV_UNLOCK_ALL = false;

export type StageTheme =
  | 'grass'
  | 'sand'
  | 'forest'
  | 'swamp'
  | 'snow'
  | 'lava'
  | 'sky'
  | 'storm'
  | 'abyss'
  | 'throne';

export const PLAYER_BASE = {
  atk: 100,
  critRate: 0.05,
  critDmg: 1.5,
  globalDmgPct: 0,
  cdrPct: 0,
  maxGlobalCdr: 0.5,
  minSkillCd: 0.25,
  wallHp: 1000,
  maxSkills: 5,
  baseRerolls: 1,
} as const;

export const SKILL_SCHEDULE = {
  noTargetRetrySec: 0.1,
  staggerTicks: 3, // 0.05s at 60Hz
  starterInitialCd: 0.5,
  newSkillInitialCd: 0.3,
  defaultCastGap: 0.15,
  volleyAngleStepDeg: 12,
  volleyMaxSpreadDeg: 60,
} as const;

export const STATUS_BALANCE = {
  burnTickSec: 0.5,
  hardCcDrWindowSec: 2.0,
  hardCcDrTable: [1.0, 0.6, 0.35, 0.2] as readonly number[],
  ccScaleByTier: {
    normal: 1.0,
    elite: 0.5,
    boss: 0.25,
  },
  knockbackDamping: 600,
  heavyMassThreshold: 10,
  heavyMassKnockbackMul: 0.3,
  pullMaxSpeed: 160,
  separationRadiusFactor: 0.8,
  separationStrength: 0.5,
  maxDerivedDepth: 3,
} as const;

export const WAVE_BALANCE = {
  mainStageWaves: 20,
  defaultWaveDurationSec: 32,
  waveSpawnFraction: 0.7,
  waveClearAdvanceDelaySec: 1.5,
  budgetBase: 10,
  budgetPerWave: 4.2,
  hpGrowthPerWave: 0.105,
  spawnAboveLineMax: 60,
  targetableMarginBelowSpawn: 20,
  maxMonstersOnScreen: 300,
  eliteHpMul: 6.0,
  eliteRadiusMul: 1.25,
  eliteDmgMul: 2.0,
  eliteXpMul: 5.0,
  eliteXpBonus: 20,
  eliteShieldPct: 0.3,
  wallStopRadiusFactor: 0.3,
} as const;

export const OFFER_BALANCE = {
  choicesPerPick: 3,
  maxPerSkill: 2,
  weights: {
    learn: 10,
    earlyLearnMul: 2,
    earlyLearnMaxSkills: 2,
    earlyLearnMaxWave: 4,
    normal: 12,
    cross: 14,
    evolution: 30,
    negative: 6,
  },
  droughtThreshold: 3,
  droughtWeightMul: 0.5,
  inputLockMs: 350,
} as const;

export const JUICE_TIMING = {
  levelUpSlowMoSec: 0.25,
  levelUpTimeScale: 0.4,
  endSlowMoSec: 0.6,
  endTimeScale: 0.35,
  bossIntroSec: 1.2,
  bossIntroTimeScale: 0.3,
  eliteKillHitStopSec: 0.06,
  bigDamageHpRatio: 0.2,
} as const;

export const RESULT_STARS = {
  threeStarWallRatio: 0.7,
  twoStarWallRatio: 0.3,
} as const;

/** XP needed to advance from level L to L+1 (tuned for ~20-25 level-ups per 20-wave stage). */
export function xpNeedForLevel(level: number): number {
  const n = Math.max(0, level - 1);
  return Math.floor(5 + 4.2 * n + 0.32 * n * n);
}
