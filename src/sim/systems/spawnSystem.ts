import { clamp, TAU } from '../../core/math';
import { ELITE_AFFIX_POOL } from '../../data/affixes';
import { STATUS_BALANCE, WAVE_BALANCE } from '../../data/balance';
import { getBossDef } from '../../data/bosses';
import { getMonsterDef } from '../../data/monsters';
import {
  buildImmuneMask,
  STATUS_BITS,
  type EliteAffixId,
  type EnemyProjectileKind,
  type Monster,
  type MonsterId,
} from '../types';
import type { World } from '../World';

export interface SpawnMonsterOptions {
  elite?: boolean;
  affixes?: readonly EliteAffixId[];
  boss?: boolean;
  waveNum?: number;
  hpOverride?: number;
  bossHpMul?: number;
  suppressBossIntro?: boolean;
}

export function affixCountForStage(stageId: number, waveNum = 1, endless = false): number {
  if (endless) {
    if (waveNum >= 21) return 3;
    if (waveNum >= 11) return 2;
    return 1;
  }
  if (stageId >= 8) return 3;
  if (stageId >= 4) return 2;
  return 1;
}

/**
 * Instantiates a pooled Monster with stage scaling, wave HP growth, elite affixes, or Boss stats.
 */
export function spawnMonster(
  world: World,
  defId: MonsterId,
  x: number,
  y: number,
  opts: SpawnMonsterOptions = {},
): Monster {
  const def = getMonsterDef(defId);
  const stage = world.stage;
  const waveNum = Math.max(1, opts.waveNum ?? Math.max(1, world.wave.current));
  const isBoss = Boolean(opts.boss || def.rank === 'boss');
  const isElite = Boolean(!isBoss && opts.elite);

  const m = world.acquireMonster();
  m.defId = def.id;
  m.name = isElite ? `精英${def.name}` : def.name;
  m.rank = isBoss ? 'boss' : isElite ? 'elite' : 'normal';
  m.flying = def.flying;
  m.range = def.range;
  m.atkInterval = def.atkInterval;
  m.atkTimer = 0; // attacks immediately upon reaching wall
  m.atWall = false;

  const rMul = isElite ? WAVE_BALANCE.eliteRadiusMul : 1;
  m.r = Math.round(def.radius * rMul);
  m.mass = isBoss ? Math.max(20, def.mass) : isElite ? def.mass * 2 : def.mass;

  const clampedX = clamp(
    x,
    world.layout.FIELD_LEFT + m.r * 0.5,
    world.layout.FIELD_RIGHT - m.r * 0.5,
  );
  m.x = clampedX;
  m.prevX = clampedX;
  m.baseX = clampedX;
  m.y = y;
  m.prevY = y;
  m.phase = world.rng.spawn.range(0, TAU);
  m.age = 0;

  // HP scaling: Stage multiplier * wave growth (Boss uses bossHpMul; Endless uses 1.12^(w/5) per 02 §9.3)
  const waveGrowth = stage.endless
    ? Math.pow(1.12, waveNum / 5)
    : 1 + WAVE_BALANCE.hpGrowthPerWave * (waveNum - 1);

  let maxHp: number;
  if (opts.hpOverride !== undefined) {
    maxHp = opts.hpOverride;
  } else if (isBoss) {
    const bMul = opts.bossHpMul ?? stage.bossHpMul;
    const endlessBossGrowth = stage.endless ? waveGrowth : 1;
    maxHp = Math.round(def.hp * stage.hpMul * endlessBossGrowth * bMul);
  } else {
    const eliteMul = isElite ? WAVE_BALANCE.eliteHpMul : 1;
    maxHp = Math.round(def.hp * stage.hpMul * waveGrowth * eliteMul);
  }
  m.maxHp = Math.max(1, maxHp);
  m.hp = m.maxHp;

  m.baseSpeed = def.speed;
  const dmgMul = stage.dmgMul * (isElite ? WAVE_BALANCE.eliteDmgMul : 1);
  m.wallDmg = Math.max(1, Math.round(def.wallDmg * dmgMul));
  m.xp = isElite
    ? Math.round(def.xp * WAVE_BALANCE.eliteXpMul + WAVE_BALANCE.eliteXpBonus)
    : def.xp;

  m.resist = def.resist ? { ...def.resist } : {};
  m.projectileReduction = def.projectileReduction ?? 0;
  m.immuneMask = buildImmuneMask(def.immune);
  m.interceptProjectile = def.id === 'earth_lord';
  m.ccScale =
    def.ccScale ??
    (isBoss
      ? STATUS_BALANCE.ccScaleByTier.boss
      : isElite
        ? STATUS_BALANCE.ccScaleByTier.elite
        : STATUS_BALANCE.ccScaleByTier.normal);

  // Initialize passive traits from MonsterDef
  if (def.traits) {
    for (let i = 0; i < def.traits.length; i++) {
      const tr = def.traits[i]!;
      if (tr.kind === 'regen') {
        m.regenPctPerSec += tr.pctPerSec;
      } else if (tr.kind === 'ranged') {
        m.rangedKind = tr.projectileKind as EnemyProjectileKind;
        m.rangedFlightTime = tr.flightTime;
      } else if (tr.kind === 'healPulse') {
        m.traitTimer = tr.interval;
      } else if (tr.kind === 'blink') {
        m.traitTimer = tr.interval;
      }
    }
  }

  if (isBoss) {
    m.immuneMask |= STATUS_BITS.pull;
    const bossDef = getBossDef(def.id);
    m.bossTimers.length = 0;
    if (bossDef) {
      for (let i = 0; i < bossDef.timeline.length; i++) {
        const act = bossDef.timeline[i]!;
        m.bossTimers.push(act.firstAt ?? act.every);
      }
    }
  }

  // Apply elite affixes
  if (isElite) {
    const affixList: EliteAffixId[] = [];
    if (opts.affixes && opts.affixes.length > 0) {
      for (let i = 0; i < opts.affixes.length; i++) affixList.push(opts.affixes[i]!);
    } else {
      const targetCount = affixCountForStage(stage.id, waveNum, Boolean(stage.endless));
      const candidates = [...ELITE_AFFIX_POOL];
      world.rng.spawn.shuffle(candidates);
      for (let i = 0; i < targetCount && i < candidates.length; i++) {
        affixList.push(candidates[i]!);
      }
    }

    for (let i = 0; i < affixList.length; i++) {
      const af = affixList[i]!;
      m.affixes.push(af);
      if (af === 'tough') {
        const sh = Math.round(m.maxHp * WAVE_BALANCE.eliteShieldPct);
        m.maxShield += sh;
        m.shield += sh;
      } else if (af === 'swift') {
        m.baseSpeed *= 1.4;
      } else if (af === 'regen') {
        m.regenPctPerSec += 0.02;
      } else if (af === 'unyielding') {
        m.immuneMask |= STATUS_BITS.freeze | STATUS_BITS.paralyze | STATUS_BITS.stun;
        m.ccScale = 0;
      } else if (af === 'absorb') {
        m.projectileReduction = Math.min(0.9, m.projectileReduction + 0.5);
      }
    }
  }

  if (isBoss && !opts.suppressBossIntro) {
    world.wave.bossSpawned = true;
    world.wave.bossSpawnedCount++;
    world.events.emit('bossIntro', { name: m.name, monsterId: m.id });
  }

  return m;
}

/**
 * Drains ready tasks from `world.wave.queue`, deferring (never dropping) if screen hits 300 cap.
 */
export function updateSpawnSystem(world: World, _dt: number): void {
  const wave = world.wave;
  while (wave.queueIndex < wave.queue.length) {
    if (world.monsters.length >= WAVE_BALANCE.maxMonstersOnScreen) {
      break;
    }
    const task = wave.queue[wave.queueIndex]!;
    if (task.time > wave.elapsed) {
      break;
    }
    wave.queueIndex++;
    spawnMonster(world, task.defId, task.x, task.y, {
      elite: task.elite,
      affixes: task.affixes,
      boss: task.boss,
      bossHpMul: task.bossHpMul,
      waveNum: wave.current,
    });
  }
}
