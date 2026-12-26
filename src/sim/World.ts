import { computeLayout, type Layout } from '../config/layout';
import { EventBus } from '../core/events';
import { hashMix } from '../core/math';
import { compactAlive, ObjectPool } from '../core/pool';
import { Rng } from '../core/rng';
import { SpatialHash } from '../core/spatialHash';
import { computeAscensionModifiers, MAX_ASCENSION, type AscensionModifiers } from '../data/ascension';
import {
  DEV_UNLOCK_ALL,
  PLAYER_BASE,
  WAVE_BALANCE,
  xpNeedForLevel,
} from '../data/balance';
import { getFusionDef } from '../data/fusions';
import {
  getGemDef,
  getGemTierValue,
  getGemTierValue2,
  getMetaTalentDef,
  getSpellbookCdReduction,
  getSpellbookDmgBonus,
} from '../data/upgrades';
import { getStageDef } from '../data/stages';
import { SkillInstance } from './skills/SkillInstance';
import type {
  Area,
  DelayedCast,
  EnemyProjectile,
  FusionId,
  GemId,
  GemRarity,
  Monster,
  Offer,
  Projectile,
  RunStats,
  SimEvents,
  SkillDef,
  SkillId,
  StageDef,
  StageModifierId,
  WaveRuntime,
  WorldMetaLoadout,
  WorldOptions,
  WorldReadonlyView,
  WorldRngStreams,
  WorldStateKind,
  WorldSystemHooks,
} from './types';

function createEmptyMonster(): Monster {
  return {
    id: 0,
    alive: false,
    defId: 'slime',
    name: '',
    rank: 'normal',
    x: 0,
    y: 0,
    prevX: 0,
    prevY: 0,
    r: 20,
    mass: 1,
    flying: false,
    hp: 0,
    maxHp: 0,
    shield: 0,
    maxShield: 0,
    baseSpeed: 0,
    wallDmg: 0,
    atkInterval: 1,
    atkTimer: 0,
    atWall: false,
    range: 0,
    xp: 0,
    resist: {},
    projectileReduction: 0,
    immuneMask: 0,
    immuneAll: false,
    interceptProjectile: false,
    ccScale: 1,
    phase: 0,
    age: 0,
    baseX: 0,
    kbVy: 0,
    pullVx: 0,
    pullVy: 0,
    lungeT: 0,
    flashT: 0,
    squashT: 0,
    affixes: [],
    enraged: false,
    speedAuraMul: 1,
    speedAuraT: 0,
    regenPctPerSec: 0,
    traitTimer: 0,
    phaseT: 0,
    tempProjRed: 0,
    tempProjRedT: 0,
    tempShieldT: 0,
    hitCount: 0,
    iceMarks: 0,
    bossPhase: 1,
    chargeT: 0,
    leapDist: 0,
    bossTimers: [],
    rangedKind: null,
    rangedFlightTime: 0.6,
    slowPct: 0,
    slowT: 0,
    freezeT: 0,
    paralyzeT: 0,
    stunT: 0,
    hardCcActive: false,
    hardCcDrCount: 0,
    hardCcDrResetT: 0,
    burnDps: 0,
    burnT: 0,
    burnTickAcc: 0,
    burnSkillId: 'fireball',
    burnSkillAmp: 1,
    burnElement: 'fire',
    sympathyCd: 0,
    frostbiteDotAcc: 0,
    vulns: [],
  };
}

function resetMonster(m: Monster): void {
  m.id = 0;
  m.alive = false;
  m.rank = 'normal';
  m.x = 0;
  m.y = 0;
  m.prevX = 0;
  m.prevY = 0;
  m.hp = 0;
  m.maxHp = 0;
  m.shield = 0;
  m.maxShield = 0;
  m.atkTimer = 0;
  m.atWall = false;
  m.resist = {};
  m.projectileReduction = 0;
  m.immuneMask = 0;
  m.immuneAll = false;
  m.interceptProjectile = false;
  m.ccScale = 1;
  m.phase = 0;
  m.age = 0;
  m.baseX = 0;
  m.kbVy = 0;
  m.pullVx = 0;
  m.pullVy = 0;
  m.lungeT = 0;
  m.flashT = 0;
  m.squashT = 0;
  m.affixes.length = 0;
  m.enraged = false;
  m.speedAuraMul = 1;
  m.speedAuraT = 0;
  m.regenPctPerSec = 0;
  m.traitTimer = 0;
  m.phaseT = 0;
  m.tempProjRed = 0;
  m.tempProjRedT = 0;
  m.tempShieldT = 0;
  m.hitCount = 0;
  m.iceMarks = 0;
  m.bossPhase = 1;
  m.chargeT = 0;
  m.leapDist = 0;
  m.bossTimers.length = 0;
  m.rangedKind = null;
  m.rangedFlightTime = 0.6;
  m.slowPct = 0;
  m.slowT = 0;
  m.freezeT = 0;
  m.paralyzeT = 0;
  m.stunT = 0;
  m.hardCcActive = false;
  m.hardCcDrCount = 0;
  m.hardCcDrResetT = 0;
  m.burnDps = 0;
  m.burnT = 0;
  m.burnTickAcc = 0;
  m.burnSkillId = 'fireball';
  m.burnSkillAmp = 1;
  m.burnElement = 'fire';
  m.sympathyCd = 0;
  m.frostbiteDotAcc = 0;
  m.vulns.length = 0;
}

function createEmptyProjectile(): Projectile {
  return {
    id: 0,
    alive: false,
    kind: 'missile',
    skillId: 'missile',
    source: 'missile',
    element: 'arcane',
    delivery: 'projectile',
    canHitAir: true,
    isPrimary: true,
    depth: 0,
    x: 0,
    y: 0,
    prevX: 0,
    prevY: 0,
    vx: 0,
    vy: 0,
    speed: 0,
    angle: 0,
    r: 8,
    life: 0,
    maxLife: 1,
    traveled: 0,
    maxRange: 0,
    coef: 1,
    skillAmp: 1,
    pierceLeft: 0,
    targetId: 0,
    turnRate: 0,
    destX: 0,
    destY: 0,
    hasDest: false,
    explodeRadius: 0,
    explodeCoef: 0,
    explodeElement: 'arcane',
    explodeOnEveryHit: false,
    knockback: 0,
    slowPct: 0,
    slowDur: 0,
    freezeDur: 0,
    stunDur: 0,
    burnCoef: 0,
    burnDur: 0,
    splitCount: 0,
    splitCoef: 0,
    flags: 0,
    evolved: false,
    width: 0,
    thickness: 0,
    startX: 0,
    startY: 0,
    flightTime: 0,
    elapsed: 0,
    arcHeight: 0,
    bounceLeft: 0,
    returnLeg: false,
    auxTimer: 0,
    auxCount: 0,
    hitIds: new Set<number>(),
  };
}

function resetProjectile(p: Projectile): void {
  p.id = 0;
  p.alive = false;
  p.depth = 0;
  p.traveled = 0;
  p.maxRange = 0;
  p.pierceLeft = 0;
  p.targetId = 0;
  p.turnRate = 0;
  p.hasDest = false;
  p.explodeRadius = 0;
  p.explodeCoef = 0;
  p.explodeOnEveryHit = false;
  p.knockback = 0;
  p.slowPct = 0;
  p.slowDur = 0;
  p.freezeDur = 0;
  p.stunDur = 0;
  p.burnCoef = 0;
  p.burnDur = 0;
  p.splitCount = 0;
  p.splitCoef = 0;
  p.flags = 0;
  p.evolved = false;
  p.width = 0;
  p.thickness = 0;
  p.startX = 0;
  p.startY = 0;
  p.flightTime = 0;
  p.elapsed = 0;
  p.arcHeight = 0;
  p.bounceLeft = 0;
  p.returnLeg = false;
  p.auxTimer = 0;
  p.auxCount = 0;
  p.hitIds.clear();
}

function createEmptyArea(): Area {
  return {
    id: 0,
    alive: false,
    kind: 'explosion',
    skillId: 'fireball',
    element: 'fire',
    x: 0,
    y: 0,
    r: 0,
    age: 0,
    duration: 0.25,
    tickInterval: 0,
    tickAcc: 0,
    coef: 0,
    skillAmp: 1,
    canHitAir: false,
    depth: 0,
    vx: 0,
    vy: 0,
    width: 0,
    height: 0,
    targetId: 0,
    prevTargetId: 0,
    hitsLeft: 0,
    hitsTotal: 0,
    flags: 0,
    evolved: false,
    slowPct: 0,
    slowDur: 0,
    freezeDur: 0,
    stunDur: 0,
    paralyzeDur: 0,
    knockback: 0,
    burnCoef: 0,
    burnDur: 0,
    pullRadius: 0,
    pullForce: 0,
    explodeRadius: 0,
    explodeCoef: 0,
    auxTimer: 0,
    auxTimer2: 0,
    tuneTime: 0,
    sweepStartX: 0,
    sweepEndX: 0,
    hitIds: new Set<number>(),
    segments: [],
  };
}

function resetArea(a: Area): void {
  a.id = 0;
  a.alive = false;
  a.age = 0;
  a.tickInterval = 0;
  a.tickAcc = 0;
  a.depth = 0;
  a.vx = 0;
  a.vy = 0;
  a.width = 0;
  a.height = 0;
  a.targetId = 0;
  a.prevTargetId = 0;
  a.hitsLeft = 0;
  a.hitsTotal = 0;
  a.flags = 0;
  a.evolved = false;
  a.slowPct = 0;
  a.slowDur = 0;
  a.freezeDur = 0;
  a.stunDur = 0;
  a.paralyzeDur = 0;
  a.knockback = 0;
  a.burnCoef = 0;
  a.burnDur = 0;
  a.pullRadius = 0;
  a.pullForce = 0;
  a.explodeRadius = 0;
  a.explodeCoef = 0;
  a.auxTimer = 0;
  a.auxTimer2 = 0;
  a.tuneTime = 0;
  a.sweepStartX = 0;
  a.sweepEndX = 0;
  a.hitIds.clear();
  a.segments.length = 0;
}

function createEmptyEnemyProjectile(): EnemyProjectile {
  return {
    id: 0,
    alive: false,
    kind: 'arrow',
    x: 0,
    y: 0,
    prevX: 0,
    prevY: 0,
    startX: 0,
    startY: 0,
    destX: 0,
    destY: 0,
    elapsed: 0,
    flightTime: 0.6,
    damage: 0,
  };
}

function resetEnemyProjectile(p: EnemyProjectile): void {
  p.id = 0;
  p.alive = false;
  p.elapsed = 0;
  p.damage = 0;
}

function createEmptyDelayedCast(): DelayedCast {
  return {
    alive: false,
    skillId: 'missile',
    delayLeft: 0,
    castIndex: 0,
  };
}

function resetDelayedCast(d: DelayedCast): void {
  d.alive = false;
  d.delayLeft = 0;
  d.castIndex = 0;
}

/**
 * Pure deterministic simulation World (no DOM, no Canvas, no Math.random, no performance.now).
 * Systems execute in fixed order each 1/60s tick:
 * wave -> spawn -> monsterAI -> movement -> status -> skill -> projectile -> area -> wall -> progression -> compact.
 */
export class World implements WorldReadonlyView {
  tick = 0;
  time = 0;
  state: WorldStateKind = 'playing';

  readonly seed: number;
  readonly layout: Layout;
  readonly stageId: number;
  readonly ascension: number;
  readonly ascensionMods: AscensionModifiers;
  readonly stage: StageDef;
  readonly rng: WorldRngStreams;
  readonly events = new EventBus<SimEvents>();

  readonly monsterGrid = new SpatialHash<Monster>({ cellSize: 64 });
  readonly monsters: Monster[] = [];
  readonly projectiles: Projectile[] = [];
  readonly enemyProjectiles: EnemyProjectile[] = [];
  readonly areas: Area[] = [];
  readonly pendingCasts: DelayedCast[] = [];
  readonly skills: SkillInstance[] = [];

  readonly monsterPool = new ObjectPool<Monster>(createEmptyMonster, resetMonster, 64);
  readonly projectilePool = new ObjectPool<Projectile>(createEmptyProjectile, resetProjectile, 64);
  readonly enemyProjectilePool = new ObjectPool<EnemyProjectile>(
    createEmptyEnemyProjectile,
    resetEnemyProjectile,
    24,
  );
  readonly areaPool = new ObjectPool<Area>(createEmptyArea, resetArea, 16);
  readonly delayedCastPool = new ObjectPool<DelayedCast>(
    createEmptyDelayedCast,
    resetDelayedCast,
    16,
  );

  // Reusable hot-path query buffers (zero per-frame allocations)
  readonly scratchMonstersA: Monster[] = [];
  readonly scratchMonstersB: Monster[] = [];

  readonly wall = {
    hp: PLAYER_BASE.wallHp as number,
    max: PLAYER_BASE.wallHp as number,
    shield: 0,
    armorPct: 0,
    regenPerWave: 0,
    hitT: 0,
  };

  readonly player = {
    atk: PLAYER_BASE.atk as number,
    critRate: PLAYER_BASE.critRate as number,
    critDmg: PLAYER_BASE.critDmg as number,
    globalDmgPct: PLAYER_BASE.globalDmgPct as number,
    cdrPct: PLAYER_BASE.cdrPct as number,
    xpGainPct: 0,
  };

  readonly progression = {
    level: 1,
    xp: 0,
    xpNeed: xpNeedForLevel(1),
    pendingPicks: 0,
    rerolls: PLAYER_BASE.baseRerolls as number,
    offers: null as Offer[] | null,
    previewIndex: -1,
    levelUpDelayT: 0,
  };

  readonly wave: WaveRuntime;

  readonly stats: RunStats = {
    kills: 0,
    elitesKilled: 0,
    bossesKilled: 0,
    damageTaken: 0,
    damageBySkill: {},
  };

  // Offer history tracking (for anti-drought & evolution guarantee in M1-5)
  readonly offerSeenWithoutPick = new Map<string, number>();
  readonly evoGuaranteedShown = new Set<string>();
  readonly unlockedSkills = new Set<SkillId>(['missile', 'fireball', 'ice', 'thunder', 'log']);
  readonly spellbookLevel = new Map<SkillId, number>();
  readonly equippedGems = new Set<GemId>();
  readonly equippedGemRarities = new Map<GemId, GemRarity>();
  readonly fusions = new Set<FusionId>();
  readonly metaLoadout: WorldMetaLoadout | undefined;
  iceHitCounter = 0;
  killHasteCounter = 0;
  wallThornsCd = 0;
  emergencyNovaUsed = false;
  overdriveT = 0;

  castAnimT = 0;
  godMode = false;
  monsterGodMode = false;
  suppressOffers = false;
  devUnlockAll: boolean;

  lastEventWave = 0;
  entitySeq = 1;
  private hooks: WorldSystemHooks;

  constructor(options: WorldOptions = {}, hooks: WorldSystemHooks = {}) {
    this.seed = (options.seed ?? 1) >>> 0;
    this.layout = options.layout ?? computeLayout(540, 960);
    this.stageId = options.endless ? 0 : (options.stageId ?? 1);
    this.stage = getStageDef(this.stageId);
    this.ascension = this.stage.endless
      ? 0
      : Math.max(0, Math.min(MAX_ASCENSION, Math.floor(options.ascension ?? 0)));
    this.ascensionMods = computeAscensionModifiers(this.ascension);
    this.devUnlockAll = options.devUnlockAll ?? DEV_UNLOCK_ALL;
    this.metaLoadout = options.meta;
    this.hooks = hooks;

    this.applyMetaLoadout(options.meta);
    this.applyStageAndAscensionRules();

    const rootRng = new Rng(this.seed);
    this.rng = {
      spawn: rootRng.fork('spawn'),
      combat: rootRng.fork('combat'),
      offer: rootRng.fork('offer'),
    };

    const baseDuration = this.hasStageModifier('vanguard_rush')
      ? 24
      : (this.ascensionMods.waveDurationSec ?? WAVE_BALANCE.defaultWaveDurationSec);
    this.wave = {
      current: 0,
      total: this.stage.waves,
      elapsed: 0,
      duration: baseDuration,
      clearDelayLeft: 0,
      bannerText: '',
      bannerSub: '',
      bannerT: 0,
      bossSpawned: false,
      bossExpected: 0,
      bossSpawnedCount: 0,
      queue: [],
      queueIndex: 0,
    };
  }

  private applyMetaLoadout(meta?: WorldMetaLoadout): void {
    if (!meta) return;

    // 1. Spellbook unlocks & levels (0 = locked, 1..5 = unlocked + tier cap + +8%/lv dmg)
    if (meta.spellbook) {
      this.unlockedSkills.clear();
      this.spellbookLevel.clear();
      for (const [sid, lv] of Object.entries(meta.spellbook)) {
        const level = lv ?? 0;
        if (level >= 1) {
          this.unlockedSkills.add(sid as SkillId);
          this.spellbookLevel.set(sid as SkillId, level);
        }
      }
      if (this.unlockedSkills.size === 0) {
        this.unlockedSkills.add('missile');
        this.spellbookLevel.set('missile', 1);
      }
    }

    // 2. Permanent talents (06 §3 + wallArmor)
    if (meta.talents) {
      const atkLv = meta.talents.atk ?? 0;
      const wallLv = meta.talents.wallHp ?? 0;
      const armorLv = meta.talents.wallArmor ?? 0;
      const critLv = meta.talents.critRate ?? 0;
      const critDmgLv = meta.talents.critDmg ?? 0;
      const cdrLv = meta.talents.cdr ?? 0;
      const regenLv = meta.talents.wallRegen ?? 0;
      const rerollLv = meta.talents.reroll ?? 0;
      const xpLv = meta.talents.xpGain ?? 0;

      this.player.atk = Math.round(
        PLAYER_BASE.atk * (1 + atkLv * getMetaTalentDef('atk').perLevel),
      );
      this.wall.max = Math.round(
        PLAYER_BASE.wallHp * (1 + wallLv * getMetaTalentDef('wallHp').perLevel),
      );
      this.wall.hp = this.wall.max;
      this.wall.armorPct = Math.min(0.6, armorLv * getMetaTalentDef('wallArmor').perLevel);
      this.player.critRate =
        PLAYER_BASE.critRate + critLv * getMetaTalentDef('critRate').perLevel;
      this.player.critDmg =
        PLAYER_BASE.critDmg + critDmgLv * getMetaTalentDef('critDmg').perLevel;
      this.player.cdrPct = Math.min(
        0.5,
        PLAYER_BASE.cdrPct + cdrLv * getMetaTalentDef('cdr').perLevel,
      );
      this.wall.regenPerWave = Math.round(
        this.wall.max * (regenLv * getMetaTalentDef('wallRegen').perLevel),
      );
      this.progression.rerolls =
        PLAYER_BASE.baseRerolls + Math.round(rerollLv * getMetaTalentDef('reroll').perLevel);
      this.player.xpGainPct = xpLv * getMetaTalentDef('xpGain').perLevel;
    }

    // 3. Equipped gems (06 §4 + Phase C-1 rarities)
    if (meta.gemEntries && meta.gemEntries.length > 0) {
      for (let i = 0; i < meta.gemEntries.length; i++) {
        const entry = meta.gemEntries[i]!;
        this.equippedGems.add(entry.id);
        this.equippedGemRarities.set(entry.id, entry.rarity);
      }
    } else if (meta.gems) {
      for (let i = 0; i < meta.gems.length; i++) {
        const gid = meta.gems[i]!;
        this.equippedGems.add(gid);
        this.equippedGemRarities.set(gid, 'rare');
      }
    }

    // 4. Passive start-of-run gem modifiers
    if (this.hasGem('opening_draft')) {
      this.progression.pendingPicks += Math.round(this.getGemValue('opening_draft', 1));
    }
    if (this.hasGem('lucky_reroll')) {
      this.progression.rerolls += Math.round(this.getGemValue('lucky_reroll', 1));
    }
    if (this.hasGem('crit_surge')) {
      this.player.critRate += this.getGemValue('crit_surge', 0.06);
      this.player.critDmg += this.getGemValue2('crit_surge', 0.25);
    }
    if (this.hasGem('cooldown_core')) {
      this.player.cdrPct = Math.min(
        PLAYER_BASE.maxGlobalCdr,
        this.player.cdrPct + this.getGemValue('cooldown_core', 0.06),
      );
    }
    if (this.hasGem('scholar_eye')) {
      this.player.xpGainPct += this.getGemValue('scholar_eye', 0.18);
    }
  }

  hasStageModifier(id: StageModifierId): boolean {
    const mods = this.stage.modifiers;
    if (!mods) return false;
    for (let i = 0; i < mods.length; i++) {
      if (mods[i] === id) return true;
    }
    return false;
  }

  private applyStageAndAscensionRules(): void {
    let wallMul = this.ascensionMods.wallHpMul;
    if (this.hasStageModifier('glass_cannon')) {
      wallMul *= 0.75;
      this.player.globalDmgPct += 0.25;
    }
    if (wallMul !== 1) {
      this.wall.max = Math.max(100, Math.round(this.wall.max * wallMul));
      this.wall.hp = this.wall.max;
    }
    if (this.hasStageModifier('arcane_surge')) {
      this.player.cdrPct = Math.min(PLAYER_BASE.maxGlobalCdr, this.player.cdrPct + 0.15);
    }
    if (this.hasGem('wall_aegis')) {
      this.wall.shield += Math.round(this.wall.max * this.getGemValue('wall_aegis', 0.22));
    }
  }

  hasGem(id: GemId): boolean {
    return this.equippedGems.has(id);
  }

  getGemRarity(id: GemId): GemRarity | null {
    return this.equippedGemRarities.get(id) ?? null;
  }

  getGemValue(id: GemId, fallback = 0): number {
    const rarity = this.equippedGemRarities.get(id);
    if (!rarity) return fallback;
    const def = getGemDef(id);
    if (!def) return fallback;
    return getGemTierValue(def, rarity);
  }

  getGemValue2(id: GemId, fallback = 0): number {
    const rarity = this.equippedGemRarities.get(id);
    if (!rarity) return fallback;
    const def = getGemDef(id);
    if (!def) return fallback;
    return getGemTierValue2(def, rarity);
  }

  hasFusion(id: FusionId): boolean {
    return this.fusions.has(id);
  }

  unlockFusion(id: FusionId): boolean {
    if (this.fusions.has(id)) return false;
    this.fusions.add(id);
    const def = getFusionDef(id);
    this.events.emit('fusionUnlocked', { fusionId: id, name: def?.name ?? id });
    return true;
  }

  setHooks(hooks: WorldSystemHooks): void {
    this.hooks = hooks;
  }

  getHooks(): WorldSystemHooks {
    return this.hooks;
  }

  nextEntityId(): number {
    return this.entitySeq++;
  }

  acquireMonster(): Monster {
    const m = this.monsterPool.acquire();
    m.id = this.nextEntityId();
    m.alive = true;
    this.monsters.push(m);
    return m;
  }

  acquireProjectile(): Projectile {
    const p = this.projectilePool.acquire();
    p.id = this.nextEntityId();
    p.alive = true;
    this.projectiles.push(p);
    return p;
  }

  acquireEnemyProjectile(): EnemyProjectile {
    const p = this.enemyProjectilePool.acquire();
    p.id = this.nextEntityId();
    p.alive = true;
    this.enemyProjectiles.push(p);
    return p;
  }

  acquireArea(): Area {
    const a = this.areaPool.acquire();
    a.id = this.nextEntityId();
    a.alive = true;
    this.areas.push(a);
    return a;
  }

  acquireDelayedCast(): DelayedCast {
    const d = this.delayedCastPool.acquire();
    d.alive = true;
    this.pendingCasts.push(d);
    return d;
  }

  getMonsterById(id: number): Monster | null {
    if (id <= 0) return null;
    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i]!;
      if (m.id === id && m.alive) return m;
    }
    return null;
  }

  getSkill(id: SkillId): SkillInstance | undefined {
    for (let i = 0; i < this.skills.length; i++) {
      const s = this.skills[i]!;
      if (s.id === id) return s;
    }
    return undefined;
  }

  learnSkill(def: SkillDef, initialCd?: number): SkillInstance | null {
    const existing = this.getSkill(def.id);
    if (existing) return existing;
    if (this.skills.length >= PLAYER_BASE.maxSkills) return null;
    const inst = new SkillInstance(def, initialCd);
    this.skills.push(inst);
    this.recomputeAllSkills();
    return inst;
  }

  addSkillTalent(skillId: SkillId, talentId: string): boolean {
    const inst = this.getSkill(skillId);
    if (!inst) return false;
    if (inst.evolved && inst.def.talents.some((t) => t.id === talentId && t.kind === 'evolution')) return false;
    inst.addTalent(talentId);
    this.recomputeAllSkills();
    return true;
  }

  recomputeAllSkills(): void {
    const hasMulticastGem = this.hasGem('multicast_gem');
    const multicastPenalty = hasMulticastGem ? this.getGemValue('multicast_gem', 0.15) : 0.15;
    for (let i = 0; i < this.skills.length; i++) {
      const s = this.skills[i]!;
      const bookLv = this.spellbookLevel.get(s.id) ?? 1;
      let starterBonus = 0;
      if (s.id === 'ice' && this.hasGem('ice_starter')) {
        starterBonus = this.getGemValue('ice_starter', 0);
      } else if (s.id === 'fireball' && this.hasGem('fire_starter')) {
        starterBonus = this.getGemValue('fire_starter', 0);
      } else if (s.id === 'thunder' && this.hasGem('thunder_starter')) {
        starterBonus = this.getGemValue('thunder_starter', 0);
      } else if (s.id === 'log' && this.hasGem('log_starter')) {
        starterBonus = this.getGemValue('log_starter', 0);
      }
      s.recompute(
        this.skills,
        this.player.cdrPct,
        getSpellbookDmgBonus(bookLv),
        hasMulticastGem,
        multicastPenalty,
        starterBonus,
        getSpellbookCdReduction(bookLv),
      );
    }
  }

  setPaused(paused: boolean): void {
    if (paused && this.state === 'playing') {
      this.state = 'paused';
    } else if (!paused && this.state === 'paused') {
      this.state = 'playing';
    }
  }

  setGodMode(enabled: boolean): void {
    this.godMode = enabled;
  }

  setMonsterGodMode(enabled: boolean): void {
    this.monsterGodMode = enabled;
  }

  openOffers(): boolean {
    if (!this.hooks.generateOffers) return false;
    const offers = this.hooks.generateOffers(this);
    if (offers.length === 0) return false;
    this.progression.offers = offers;
    this.state = 'choosing';
    this.events.emit('offersReady', { offers, rerolls: this.progression.rerolls });
    return true;
  }

  chooseOffer(index: number, route: 0 | 1 = 0): boolean {
    if (this.state !== 'choosing' || !this.progression.offers) return false;
    const offer = this.progression.offers[index];
    if (!offer) return false;

    this.progression.previewIndex = -1;
    this.hooks.applyOffer?.(this, offer, route);
    this.progression.offers = null;
    if (offer.kind !== 'event' && this.progression.pendingPicks > 0) {
      this.progression.pendingPicks--;
    }

    if (this.progression.pendingPicks > 0) {
      if (!this.openOffers()) {
        this.state = 'playing';
      }
    } else {
      this.state = 'playing';
    }
    return true;
  }

  reroll(): boolean {
    if (this.state !== 'choosing' || this.progression.rerolls <= 0) return false;
    if (this.progression.previewIndex !== -1 || this.progression.offers?.[0]?.kind === 'event') return false;
    if (!this.hooks.generateOffers) return false;
    this.progression.rerolls--;
    const offers = this.hooks.generateOffers(this);
    this.progression.offers = offers;
    this.events.emit('offersReady', { offers, rerolls: this.progression.rerolls });
    return true;
  }

  /**
   * Advances the simulation by exactly one fixed timestep `dt` (1/60s).
   */
  step(dt: number): void {
    if (this.state !== 'playing') return;

    this.tick++;
    this.time += dt;

    if (this.castAnimT > 0) this.castAnimT = Math.max(0, this.castAnimT - dt);
    if (this.wall.hitT > 0) this.wall.hitT = Math.max(0, this.wall.hitT - dt);
    if (this.wave.bannerT > 0) this.wave.bannerT = Math.max(0, this.wave.bannerT - dt);

    // Fixed system schedule (07 M1-1)
    this.hooks.updateWave?.(this, dt);
    if (this.state === 'playing') {
      this.hooks.updateSpawn?.(this, dt);
      this.hooks.updateMonsterAI?.(this, dt);
      this.hooks.updateMovement?.(this, dt);
      this.hooks.updateStatus?.(this, dt);
      this.hooks.updateSkills?.(this, dt);
      this.hooks.updateProjectiles?.(this, dt);
      this.hooks.updateAreas?.(this, dt);
      this.hooks.updateWall?.(this, dt);
      if (this.state === 'playing') this.hooks.updateProgression?.(this, dt);
    }

    // Compact dead entities back into object pools (O(1) swap-remove, zero GC)
    compactAlive(this.monsters, this.monsterPool);
    compactAlive(this.projectiles, this.projectilePool);
    compactAlive(this.enemyProjectiles, this.enemyProjectilePool);
    compactAlive(this.areas, this.areaPool);
    compactAlive(this.pendingCasts, this.delayedCastPool);
  }

  /**
   * Computes a deterministic 32-bit state hash across core world state for replay/determinism tests.
   */
  computeStateHash(): number {
    let h = 0x811c9dc5;
    h = hashMix(h, this.tick);
    h = hashMix(h, Math.round(this.time * 1000));
    h = hashMix(h, this.rng.spawn.getState());
    h = hashMix(h, this.rng.combat.getState());
    h = hashMix(h, this.rng.offer.getState());
    h = hashMix(h, Math.round(this.wall.hp * 100));
    h = hashMix(h, this.progression.level);
    h = hashMix(h, this.progression.xp);
    h = hashMix(h, this.progression.pendingPicks);
    h = hashMix(h, this.wave.current);
    h = hashMix(h, this.wave.queueIndex);
    h = hashMix(h, this.stats.kills);

    h = hashMix(h, this.monsters.length);
    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i]!;
      h = hashMix(h, m.id);
      h = hashMix(h, Math.round(m.x * 10));
      h = hashMix(h, Math.round(m.y * 10));
      h = hashMix(h, Math.round(m.hp * 10));
      h = hashMix(h, Math.round(m.shield * 10));
      h = hashMix(h, Math.round(m.freezeT * 100));
      h = hashMix(h, Math.round(m.burnT * 100));
    }

    h = hashMix(h, this.projectiles.length);
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i]!;
      h = hashMix(h, p.id);
      h = hashMix(h, Math.round(p.x * 10));
      h = hashMix(h, Math.round(p.y * 10));
    }

    h = hashMix(h, this.areas.length);
    for (let i = 0; i < this.areas.length; i++) {
      const a = this.areas[i]!;
      h = hashMix(h, a.id);
      h = hashMix(h, Math.round(a.age * 100));
    }

    h = hashMix(h, this.skills.length);
    for (let i = 0; i < this.skills.length; i++) {
      const s = this.skills[i]!;
      h = hashMix(h, Math.round(s.cdLeft * 1000));
      h = hashMix(h, s.totalTalents);
    }

    return h >>> 0;
  }
}
