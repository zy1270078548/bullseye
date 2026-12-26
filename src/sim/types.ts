import type { Layout } from '../config/layout';
import type { EventBus } from '../core/events';
import type { Rng } from '../core/rng';
import type { StageTheme } from '../data/balance';
import type { World } from './World';

export type Element = 'arcane' | 'fire' | 'ice' | 'lightning' | 'wind' | 'physical' | 'light';
export type Delivery = 'projectile' | 'instant';
export type Tier = 1 | 2 | 3 | 4 | 5;
export type MonsterRank = 'normal' | 'elite' | 'boss';

export type SkillId =
  | 'missile'
  | 'fireball'
  | 'ice'
  | 'thunder'
  | 'log'
  | 'pulse'
  | 'focus'
  | 'nova'
  | 'chain'
  | 'meteor'
  | 'tornado'
  | 'grenade'
  | 'hurricane'
  | 'ball';

export type MetaTalentId =
  | 'atk'
  | 'wallHp'
  | 'wallArmor'
  | 'critRate'
  | 'critDmg'
  | 'cdr'
  | 'wallRegen'
  | 'reroll'
  | 'xpGain';

export type GemId =
  | 'first_strike'
  | 'last_stand'
  | 'fortress'
  | 'ice_starter'
  | 'frost_heart'
  | 'thunder_resonance'
  | 'volt_cloak'
  | 'ember'
  | 'winter'
  | 'multicast_gem'
  | 'fire_starter'
  | 'thunder_starter'
  | 'log_starter'
  | 'opening_draft'
  | 'lucky_reroll'
  | 'executioner'
  | 'giant_slayer'
  | 'finisher'
  | 'shield_breaker'
  | 'air_hunter'
  | 'wall_aegis'
  | 'wall_thorns'
  | 'emergency_nova'
  | 'kill_haste'
  | 'crit_surge'
  | 'cooldown_core'
  | 'scholar_eye'
  | 'crate_magnet';

export type GemRarity = 'common' | 'rare' | 'epic' | 'legendary';

export interface GemLoadoutEntry {
  id: GemId;
  rarity: GemRarity;
}

export type StageModifierId =
  | 'air_raid'
  | 'iron_wall'
  | 'swift_march'
  | 'twin_elites'
  | 'shielded_horde'
  | 'regen_mist'
  | 'glass_cannon'
  | 'arcane_surge'
  | 'vanguard_rush'
  | 'boss_frenzy';

export type FusionId =
  | 'flame_tornado'
  | 'superconduct'
  | 'blazing_log'
  | 'prism_gale'
  | 'frost_thunder'
  | 'cluster_meteor';

export type FusionIconId = `fusion_${FusionId}`;

export type IconId = SkillId | FusionIconId | 'repair' | 'fortify' | 'star';

export type TargetingKind = 'threat' | 'densest' | 'column' | 'random' | 'elite' | 'nearWall';

export type StatusType =
  | 'slow'
  | 'freeze'
  | 'paralyze'
  | 'stun'
  | 'burn'
  | 'knockback'
  | 'pull';

export type HardCcKind = 'freeze' | 'paralyze' | 'stun';

export type StatKey =
  | 'cd'
  | 'coef'
  | 'count'
  | 'extraCasts'
  | 'castGap'
  | 'speed'
  | 'pierce'
  | 'size'
  | 'radius'
  | 'width'
  | 'length'
  | 'duration'
  | 'tick'
  | 'hits'
  | 'slowPct'
  | 'slowDur'
  | 'freeze'
  | 'stun'
  | 'paralyze'
  | 'knockback'
  | 'burnCoef'
  | 'burnDur'
  | 'bounces'
  | 'bounceRange'
  | 'splitCount'
  | 'splitCoef'
  | 'explodeRadius'
  | 'explodeCoef'
  | 'pullRadius'
  | 'pullForce'
  | 'moveSpeed';

export type SkillStats = Record<StatKey, number>;

export interface Requires {
  talents?: readonly string[];
  skills?: readonly SkillId[];
  otherTalents?: ReadonlyArray<{ skill: SkillId; talent: string }>;
  anyOf?: readonly Requires[];
}

export type Effect =
  | {
      stat: StatKey;
      op: 'add' | 'mul' | 'set';
      value: number;
      target?: SkillId;
      /** Optional label key for descTpl substitution when multiple effects touch the same stat. */
      tplKey?: string;
    }
  | {
      stat: 'dmgPct';
      op: 'add';
      value: number;
      target?: SkillId;
      tplKey?: string;
    };

export type TalentKind = 'normal' | 'cross' | 'evolution' | 'negative';

export interface TalentDef {
  id: string;
  name: string;
  tier: Tier;
  kind: TalentKind;
  maxStacks?: number;
  requires?: Requires;
  excludes?: readonly string[];
  effects: readonly Effect[];
  flags?: readonly string[];
  /** Extra named numeric parameters used both by behavior logic and descTpl. */
  params?: Readonly<Record<string, number>>;
  descTpl: string;
}

export interface SkillDef {
  id: SkillId;
  name: string;
  icon: IconId;
  element: Element;
  delivery: Delivery;
  canHitAir: boolean;
  targeting: TargetingKind;
  unlockStage: number;
  base: Partial<SkillStats>;
  desc: string;
  talents: readonly TalentDef[];
  recommended: readonly string[];
}

export type FallbackCardId = 'wall_repair' | 'wall_fortify' | 'arcane_study';

export interface FallbackTalentDef {
  id: FallbackCardId;
  name: string;
  icon: IconId;
  value: number;
  descTpl: string;
}

export type MonsterId =
  | 'slime'
  | 'big'
  | 'bat'
  | 'red'
  | 'splitter'
  | 'archer'
  | 'bomber'
  | 'armor'
  | 'shaman'
  | 'horn'
  | 'ghost'
  | 'golem'
  | 'drake'
  | 'waterdrop'
  | 'pebble'
  | 'slime_king'
  | 'slime_prince'
  | 'demon_slime'
  | 'storm_lord'
  | 'water_lord'
  | 'ice_knight'
  | 'earth_lord';

export type EnemyProjectileKind = 'arrow' | 'ice_breath' | 'acid' | 'water';

export interface EnemyProjectile {
  sourceId?: MonsterId;
  id: number;
  alive: boolean;
  kind: EnemyProjectileKind;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  startX: number;
  startY: number;
  destX: number;
  destY: number;
  elapsed: number;
  flightTime: number;
  damage: number;
}

export type EliteAffixId =
  | 'tough'
  | 'swift'
  | 'regen'
  | 'unyielding'
  | 'split'
  | 'frenzy'
  | 'absorb';

export type TraitDef =
  | { kind: 'enrageAtHalf'; speedMul: number }
  | { kind: 'sineSway'; amp: number; period: number }
  | { kind: 'splitOnDeath'; childId: MonsterId; count: number; hpPct: number }
  | { kind: 'ranged'; flightTime: number; projectileKind: string }
  | { kind: 'selfDestruct'; deathBlastRadius: number; deathBlastPct: number }
  | { kind: 'healPulse'; interval: number; radius: number; pct: number }
  | { kind: 'speedAura'; radius: number; pct: number }
  | { kind: 'blink'; interval: number; distance: number; phaseTime: number }
  | { kind: 'regen'; pctPerSec: number };

export interface MonsterDef {
  id: MonsterId;
  name: string;
  hp: number;
  speed: number;
  radius: number;
  mass: number;
  wallDmg: number;
  atkInterval: number;
  range: number;
  flying: boolean;
  cost: number;
  xp: number;
  rank?: MonsterRank;
  resist?: Partial<Record<Element, number>>;
  projectileReduction?: number;
  immune?: readonly StatusType[];
  ccScale?: number;
  traits?: readonly TraitDef[];
}

export type FormationKind = 'scatter' | 'line' | 'vee' | 'pincer' | 'column' | 'blob';

export interface MonsterPoolEntry {
  id: MonsterId;
  weight: number;
  unlockWave: number;
}

export interface SurgeGroupSpec {
  id: MonsterId;
  count: number;
  formation?: FormationKind;
  elite?: boolean;
  affixes?: readonly EliteAffixId[];
  boss?: boolean;
}

export interface WaveOverrideSpec {
  /** If true, adds these groups on top of the budget generator; otherwise replaces it. */
  additive?: boolean;
  surges?: number;
  groups: readonly SurgeGroupSpec[];
}

export interface BossTimelineAction {
  every: number;
  firstAt?: number;
  phase?: 1 | 2;
  action:
    | 'summon'
    | 'leap'
    | 'spit_acid'
    | 'wind_shield'
    | 'ice_armor'
    | 'earthquake';
  monsterId?: MonsterId;
  count?: number;
  distance?: number;
  chargeSec?: number;
  damage?: number;
  duration?: number;
  shieldPct?: number;
  speedBonus?: number;
}

export interface BossDef {
  id: MonsterId;
  name: string;
  tip: string;
  hp: number;
  speed: number;
  radius: number;
  wallDmg: number;
  atkInterval: number;
  range: number;
  flying?: boolean;
  resist?: Partial<Record<Element, number>>;
  projectileReduction?: number;
  immune?: readonly StatusType[];
  interceptProjectile?: boolean;
  hitShieldThreshold?: [number, number]; // [p1, p2] e.g. [15, 10] for demon_slime
  hitShieldPct?: number;
  hitShieldDur?: number;
  lightningSplashRange?: number;
  lightningSplashPct?: number;
  splitPrinceCount?: number;
  splitPrinceHpPct?: number;
  p2SpeedMul?: number;
  timeline: readonly BossTimelineAction[];
}

export interface StageDef {
  id: number;
  chapter: number;
  chapterName: string;
  name: string;
  shortName: string;
  theme: StageTheme;
  waves: number;
  endless?: boolean;
  hpMul: number;
  dmgMul: number;
  budgetMul: number;
  bossId: MonsterId;
  bossHpMul: number;
  boss2Id?: MonsterId;
  boss2HpMul?: number;
  encounter?: {
    name: string;
    tip: string;
    waves: readonly number[];
    bossGapSec?: number;
    /** Reserve a share of the normal wave budget for each timed formation. */
    squads?: readonly {
      id: MonsterId;
      formation: FormationKind;
      at: number;
      share: number;
    }[];
  };
  modifiers?: readonly StageModifierId[];
  unlockNote?: string;
  monsterPool: readonly MonsterPoolEntry[];
  waveOverrides?: Readonly<Record<number, WaveOverrideSpec>>;
}

export interface VulnEntry {
  source: string;
  pct: number;
  remaining: number;
}

export interface Monster {
  id: number;
  alive: boolean;
  defId: MonsterId;
  name: string;
  rank: MonsterRank;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  r: number;
  mass: number;
  flying: boolean;

  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  baseSpeed: number;
  wallDmg: number;
  atkInterval: number;
  atkTimer: number;
  atWall: boolean;
  range: number;
  xp: number;

  // Resistances & immunities
  resist: Partial<Record<Element, number>>;
  projectileReduction: number;
  immuneMask: number;
  immuneAll: boolean;
  interceptProjectile: boolean;
  ccScale: number;

  // Motion & animation state
  phase: number;
  age: number;
  baseX: number;
  kbVy: number;
  pullVx: number;
  pullVy: number;
  lungeT: number;
  flashT: number;
  squashT: number;

  // Traits & affixes
  affixes: EliteAffixId[];
  enraged: boolean;
  speedAuraMul: number;
  speedAuraT: number;
  regenPctPerSec: number;
  traitTimer: number;
  phaseT: number; // ghost post-blink projectile immunity
  tempProjRed: number;
  tempProjRedT: number;
  tempShieldT: number;
  hitCount: number;
  iceMarks: number;
  bossPhase: 1 | 2;
  chargeT: number;
  leapDist: number;
  bossTimers: number[];
  rangedKind: EnemyProjectileKind | null;
  rangedFlightTime: number;

  // Status effects
  slowPct: number;
  slowT: number;
  freezeT: number;
  paralyzeT: number;
  stunT: number;
  hardCcActive: boolean;
  hardCcDrCount: number;
  hardCcDrResetT: number;

  burnDps: number;
  burnT: number;
  burnTickAcc: number;
  burnSkillId: SkillId;
  burnSkillAmp: number;
  burnElement: Element;

  sympathyCd: number;
  frostbiteDotAcc: number;

  vulns: VulnEntry[];
}

export type ProjectileKind =
  | 'missile'
  | 'missile_split'
  | 'fireball'
  | 'fireball_spark'
  | 'ice'
  | 'ice_split'
  | 'log'
  | 'grenade'
  | 'grenade_shrapnel'
  | 'hurricane'
  | 'hurricane_mini';

export interface Projectile {
  id: number;
  alive: boolean;
  kind: ProjectileKind;
  skillId: SkillId;
  source: string;
  element: Element;
  delivery: Delivery;
  canHitAir: boolean;
  isPrimary: boolean;
  depth: number;

  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  speed: number;
  angle: number;
  r: number;
  life: number;
  maxLife: number;
  traveled: number;
  maxRange: number;

  coef: number;
  skillAmp: number;
  pierceLeft: number;
  targetId: number; // 0 = none
  turnRate: number; // rad/s (0 = straight)
  destX: number;
  destY: number;
  hasDest: boolean;

  // Behavior parameters snapshotted at cast time
  explodeRadius: number;
  explodeCoef: number;
  explodeElement: Element;
  explodeOnEveryHit: boolean;
  knockback: number;
  slowPct: number;
  slowDur: number;
  freezeDur: number;
  stunDur: number;
  burnCoef: number;
  burnDur: number;
  splitCount: number;
  splitCoef: number;
  flags: number; // bitmask for fast hot-path checks
  evolved: boolean;

  // Extended params for M2 projectiles (log, grenade, hurricane)
  width: number;
  thickness: number;
  startX: number;
  startY: number;
  flightTime: number;
  elapsed: number;
  arcHeight: number;
  bounceLeft: number;
  returnLeg: boolean;
  auxTimer: number;
  auxCount: number;
  hitIds: Set<number>;
}

export type AreaKind =
  | 'thunder_trap'
  | 'lightning_web'
  | 'frost_ground'
  | 'explosion'
  | 'ice_burst'
  | 'thunder_strike'
  | 'electric_field'
  | 'lightning_orb'
  | 'chain_arc'
  | 'nova_ring'
  | 'tornado'
  | 'pulse_beam'
  | 'pulse_wave'
  | 'focus_beam'
  | 'meteor_fall'
  | 'fire_zone'
  | 'frost_storm'
  | 'ball_lightning'
  | 'singularity';

export interface ChainSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  revealAt: number;
}

export interface Area {
  id: number;
  alive: boolean;
  kind: AreaKind;
  skillId: SkillId;
  element: Element;
  x: number;
  y: number;
  r: number;
  age: number;
  duration: number;
  tickInterval: number;
  tickAcc: number;
  coef: number;
  skillAmp: number;
  canHitAir: boolean;
  depth: number;

  // Extended runtime fields for M2 areas (zero-alloc pooled reuse)
  vx: number;
  vy: number;
  width: number;
  height: number;
  targetId: number;
  prevTargetId: number;
  hitsLeft: number;
  hitsTotal: number;
  flags: number;
  evolved: boolean;
  slowPct: number;
  slowDur: number;
  freezeDur: number;
  stunDur: number;
  paralyzeDur: number;
  knockback: number;
  burnCoef: number;
  burnDur: number;
  pullRadius: number;
  pullForce: number;
  explodeRadius: number;
  explodeCoef: number;
  auxTimer: number;
  auxTimer2: number;
  tuneTime: number;
  sweepStartX: number;
  sweepEndX: number;
  hitIds: Set<number>;
  segments: ChainSegment[];
}

export interface DelayedCast {
  alive: boolean;
  skillId: SkillId;
  delayLeft: number;
  castIndex: number;
}

export interface DamageEvent {
  skillId: SkillId;
  source: string;
  element: Element;
  delivery: Delivery;
  canHitAir: boolean;
  isDot: boolean;
  isPrimary: boolean;
  coef: number;
  skillAmp?: number;
  condMul?: number;
  depth?: number;
}

export interface DamageResult {
  hit: boolean;
  dealt: number;
  shieldAbsorbed: number;
  hpLost: number;
  isCrit: boolean;
  isBig: boolean;
  killed: boolean;
  immune: boolean;
  intercepted: boolean;
}

export type Offer =
  | {
      kind: 'event';
      eventId: 'ward' | 'overload' | 'study' | 'repair' | 'focus' | 'insight';
      icon: IconId;
      title: string;
      ribbon: string;
      tag: string;
      desc: string;
      isEvolution: false;
      crossSkillIcon?: never;
    }
  | {
      kind: 'learn';
      skillId: SkillId;
      icon: IconId;
      title: string;
      ribbon: string;
      tag: string;
      desc: string;
      isEvolution: false;
      crossSkillIcon?: IconId;
    }
  | {
      kind: 'talent';
      skillId: SkillId;
      talentId: string;
      talentKind: TalentKind;
      icon: IconId;
      title: string;
      ribbon: string;
      tag: string;
      desc: string;
      isEvolution: boolean;
      crossSkillIcon?: IconId;
    }
  | {
      kind: 'fusion';
      fusionId: FusionId;
      skills: readonly [SkillId, SkillId];
      icon: IconId;
      title: string;
      ribbon: string;
      tag: string;
      desc: string;
      isEvolution: true;
      crossSkillIcon: IconId;
    }
  | {
      kind: 'fallback';
      fallbackId: FallbackCardId;
      icon: IconId;
      title: string;
      ribbon: string;
      tag: string;
      desc: string;
      isEvolution: false;
      crossSkillIcon?: IconId;
    };

export interface SpawnTask {
  time: number;
  defId: MonsterId;
  x: number;
  y: number;
  elite: boolean;
  affixes: EliteAffixId[];
  boss: boolean;
  bossHpMul?: number;
}

export interface WaveRuntime {
  current: number;
  total: number;
  elapsed: number;
  duration: number;
  clearDelayLeft: number;
  bannerText: string;
  bannerSub: string;
  bannerT: number;
  bossSpawned: boolean;
  bossExpected: number;
  bossSpawnedCount: number;
  chapterPhase?: number;
  queue: SpawnTask[];
  queueIndex: number;
}

export interface RunStats {
  kills: number;
  elitesKilled: number;
  bossesKilled: number;
  damageTaken: number;
  damageBySkill: Partial<Record<SkillId, number>>;
  wallDamageByMonster?: Partial<Record<MonsterId, number>>;
}

export interface RunSnapshotSkill {
  id: SkillId;
  talents: Record<string, number>;
  timers?: Pick<
    World['skills'][number],
    'cdLeft' | 'retryTimer' | 'channeling' | 'castCount' | 'reserveCdLeft' | 'reserveUsedThisWave' | 'lastColumnX'
  >;
}

// Serialize only active battle data. Pools, hooks, spatial indices and computed skill stats are rebuilt.
type RunRuntime = Pick<
  World,
  | 'tick'
  | 'layout'
  | 'entitySeq'
  | 'player'
  | 'iceHitCounter'
  | 'killHasteCounter'
  | 'wallThornsCd'
  | 'emergencyNovaUsed'
  | 'overdriveT'
  | 'castAnimT'
  | 'lastEventWave'
  | 'monsters'
  | 'enemyProjectiles'
  | 'pendingCasts'
> & {
  wave: Omit<WaveRuntime, 'duration'> & { duration: number | null };
  projectiles: Array<Omit<Projectile, 'hitIds'> & { hitIds: number[] }>;
  areas: Array<Omit<Area, 'hitIds'> & { hitIds: number[] }>;
  offerKeys: string[];
  previewIndex: number;
  levelUpDelayT: number;
};

export type RunSnapshot = {
  stage: number;
  ascension?: number;
  speed?: 1 | 2 | 3;
  endless: boolean;
  wave: number;
  time: number;
  seed: number;
  seedState: [number, number, number];
  wall: { hp: number; max: number; shield?: number; armorPct?: number; regenPerWave: number; hitT?: number };
  level: number;
  xp: number;
  rerolls: number;
  pendingPicks: number;
  globalAmpPct: number;
  skills: RunSnapshotSkill[];
  fusions?: FusionId[];
  offerSeenWithoutPick: Record<string, number>;
  evoGuaranteedShown: string[];
  meta?: WorldMetaLoadout;
  runStats: RunStats;
  savedAt: number;
} & ({ version: 1 } | { version: 2; runtime: RunRuntime });

export interface SkillInstanceView {
  readonly id: SkillId;
  readonly def: SkillDef;
  readonly stats: SkillStats;
  readonly skillAmp: number;
  readonly cdLeft: number;
  readonly finalCd: number;
  readonly channeling: boolean;
  readonly totalTalents: number;
  readonly evolved: boolean;
  readonly talents: ReadonlyMap<string, number>;
  readonly flags: ReadonlySet<string>;
}

export interface SimEvents {
  hit: {
    targetId: number;
    source: string;
    x: number;
    y: number;
    amount: number;
    isCrit: boolean;
    isBig: boolean;
    isDot: boolean;
    element: Element;
    skillId: SkillId;
  };
  immune: {
    targetId: number;
    x: number;
    y: number;
    reason: 'damage' | 'status';
  };
  intercept: {
    targetId: number;
    x: number;
    y: number;
  };
  kill: {
    targetId: number;
    defId: MonsterId;
    rank: MonsterRank;
    x: number;
    y: number;
    r: number;
    xp: number;
  };
  cast: {
    skillId: SkillId;
    x: number;
    y: number;
  };
  explosion: {
    x: number;
    y: number;
    r: number;
    element: Element;
    skillId: SkillId;
  };
  lightning: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    isSkyBolt: boolean;
    flash?: boolean;
  };
  shake: {
    amount: number;
  };
  wallHit: {
    damage: number;
    hp: number;
    maxHp: number;
    ratio: number;
  };
  levelUp: {
    level: number;
    pendingPicks: number;
  };
  offersReady: {
    offers: readonly Offer[];
    rerolls: number;
  };
  waveStart: {
    wave: number;
    total: number;
    isBoss: boolean;
    bannerText: string;
    bannerSub: string;
  };
  bossIntro: {
    name: string;
    monsterId: number;
  };
  bossPhase: {
    name: string;
    monsterId: number;
    phase: 2;
    x: number;
    y: number;
  };
  heal: {
    targetId: number;
    x: number;
    y: number;
    amount: number;
  };
  crateOpened: {
    x: number;
    y: number;
    rewardId: string;
    name: string;
    icon: string;
    desc: string;
  };
  fusionUnlocked: {
    fusionId: FusionId;
    name: string;
  };
  runEnd: {
    won: boolean;
    wave: number;
    stars: number;
  };
}

export type WorldStateKind = 'playing' | 'choosing' | 'paused' | 'won' | 'lost';

export interface WorldMetaLoadout {
  spellbook?: Partial<Record<SkillId, number>>;
  talents?: Partial<Record<MetaTalentId, number>>;
  gems?: readonly GemId[];
  gemEntries?: readonly GemLoadoutEntry[];
}

export interface WorldOptions {
  seed?: number;
  stageId?: number;
  ascension?: number;
  endless?: boolean;
  layout?: Layout;
  devUnlockAll?: boolean;
  meta?: WorldMetaLoadout;
  /** Skip initial wave & starter skill when building isolated unit test worlds. */
  bare?: boolean;
}

export interface WorldRngStreams {
  spawn: Rng;
  combat: Rng;
  offer: Rng;
}

export interface WorldReadonlyView {
  readonly tick: number;
  readonly time: number;
  readonly state: WorldStateKind;
  readonly layout: Layout;
  readonly stageId: number;
  readonly ascension: number;
  readonly stage: StageDef;
  readonly monsters: readonly Monster[];
  readonly projectiles: readonly Projectile[];
  readonly enemyProjectiles: readonly EnemyProjectile[];
  readonly areas: readonly Area[];
  readonly skills: readonly SkillInstanceView[];
  readonly fusions: ReadonlySet<FusionId>;
  readonly spellbookLevel: ReadonlyMap<SkillId, number>;
  readonly unlockedSkills: ReadonlySet<SkillId>;
  readonly devUnlockAll: boolean;
  readonly wall: Readonly<{
    hp: number;
    max: number;
    shield: number;
    armorPct: number;
    regenPerWave: number;
    hitT: number;
  }>;
  readonly overdriveT: number;
  readonly player: Readonly<{
    atk: number;
    critRate: number;
    critDmg: number;
    globalDmgPct: number;
    cdrPct: number;
    xpGainPct: number;
  }>;
  readonly progression: Readonly<{
    level: number;
    xp: number;
    xpNeed: number;
    pendingPicks: number;
    rerolls: number;
    offers: readonly Offer[] | null;
    previewIndex: number;
  }>;
  readonly wave: Readonly<WaveRuntime>;
  readonly stats: Readonly<RunStats>;
  readonly events: EventBus<SimEvents>;
  readonly castAnimT: number;
  readonly godMode: boolean;
}

export type StatusBit = number;
export const STATUS_BITS: Record<StatusType, number> = {
  slow: 1 << 0,
  freeze: 1 << 1,
  paralyze: 1 << 2,
  stun: 1 << 3,
  burn: 1 << 4,
  knockback: 1 << 5,
  pull: 1 << 6,
};

export function buildImmuneMask(list?: readonly StatusType[]): number {
  if (!list || list.length === 0) return 0;
  let mask = 0;
  for (let i = 0; i < list.length; i++) {
    mask |= STATUS_BITS[list[i]!];
  }
  return mask;
}

export interface WorldSystemHooks {
  updateWave?: (world: World, dt: number) => void;
  updateSpawn?: (world: World, dt: number) => void;
  updateMonsterAI?: (world: World, dt: number) => void;
  updateMovement?: (world: World, dt: number) => void;
  updateStatus?: (world: World, dt: number) => void;
  updateSkills?: (world: World, dt: number) => void;
  updateProjectiles?: (world: World, dt: number) => void;
  updateAreas?: (world: World, dt: number) => void;
  updateWall?: (world: World, dt: number) => void;
  updateProgression?: (world: World, dt: number) => void;
  generateOffers?: (world: World) => Offer[];
  applyOffer?: (world: World, offer: Offer, route?: 0 | 1) => void;
  onDamageHit?: (world: World, target: Monster, ev: DamageEvent, result: DamageResult) => void;
  onMonsterKilled?: (world: World, target: Monster, ev: DamageEvent) => void;
}
