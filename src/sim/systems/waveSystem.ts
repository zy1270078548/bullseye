import { clamp } from '../../core/math';
import { RESULT_STARS, WAVE_BALANCE } from '../../data/balance';
import { BOSS_IDS, getMonsterDef } from '../../data/monsters';
import type {
  EliteAffixId,
  FormationKind,
  MonsterId,
  MonsterPoolEntry,
  SpawnTask,
  SurgeGroupSpec,
} from '../types';
import type { World } from '../World';

const FORMATIONS: readonly FormationKind[] = ['scatter', 'line', 'vee', 'pincer', 'column', 'blob'];

function generateFormationTasks(
  world: World,
  defId: MonsterId,
  count: number,
  formation: FormationKind,
  surgeStartSec: number,
  surgeSpanSec: number,
  elite: boolean,
  affixes: readonly EliteAffixId[],
  boss: boolean,
  out: SpawnTask[],
  bossHpMul?: number,
): void {
  const left = world.layout.FIELD_LEFT + 28;
  const right = world.layout.FIELD_RIGHT - 28;
  const spanX = right - left;
  const baseY = world.layout.SPAWN_Y;
  const rng = world.rng.spawn;

  if (boss) {
    out.push({
      time: surgeStartSec,
      defId,
      x: world.layout.W * 0.5,
      y: baseY - 24,
      elite: false,
      affixes: [],
      boss: true,
      bossHpMul,
    });
    return;
  }

  const blobCx = rng.range(left + 60, right - 60);
  const colX = rng.range(left + 40, right - 40);

  for (let i = 0; i < count; i++) {
    const frac = count > 1 ? i / (count - 1) : 0.5;
    let x = world.layout.W * 0.5;
    let y = baseY - rng.range(0, WAVE_BALANCE.spawnAboveLineMax);
    let tOffset = frac * surgeSpanSec;

    switch (formation) {
      case 'scatter':
        x = rng.range(left, right);
        y = baseY - rng.range(0, WAVE_BALANCE.spawnAboveLineMax);
        tOffset = rng.range(0, surgeSpanSec);
        break;
      case 'line':
        x = left + frac * spanX;
        y = baseY - 12;
        tOffset = 0.08 * i;
        break;
      case 'vee': {
        x = left + frac * spanX;
        const distFromMid = Math.abs(frac - 0.5) * 2;
        y = baseY - 10 - distFromMid * 55;
        tOffset = distFromMid * Math.min(1.0, surgeSpanSec * 0.5);
        break;
      }
      case 'pincer': {
        const isLeft = i % 2 === 0;
        x = isLeft ? rng.range(left, Math.min(140, right)) : rng.range(Math.max(400, left), right);
        y = baseY - rng.range(0, 40);
        tOffset = (Math.floor(i / 2) / Math.max(1, Math.ceil(count / 2))) * surgeSpanSec;
        break;
      }
      case 'column':
        x = clamp(colX + rng.range(-10, 10), left, right);
        y = baseY - 10 - (i % 3) * 16;
        tOffset = i * Math.min(0.45, surgeSpanSec / Math.max(1, count));
        break;
      case 'blob': {
        const ang = rng.range(0, Math.PI * 2);
        const rad = Math.sqrt(rng.next()) * 60;
        x = clamp(blobCx + Math.cos(ang) * rad, left, right);
        y = baseY - 25 + Math.sin(ang) * rad * 0.4;
        tOffset = rng.range(0, Math.min(0.8, surgeSpanSec));
        break;
      }
    }

    out.push({
      time: Math.max(0, surgeStartSec + tOffset),
      defId,
      x,
      y,
      elite,
      affixes: affixes.length > 0 ? [...affixes] : [],
      boss: false,
    });
  }
}

function buildBudgetGroups(
  world: World,
  waveNum: number,
  includeAutoElite: boolean,
  budgetScale = 1,
): SurgeGroupSpec[] {
  const stage = world.stage;
  const rng = world.rng.spawn;
  const earlyBudgetRamp =
    !stage.endless && waveNum < 4 && stage.budgetMul > 1
      ? 0.5 + 0.17 * (waveNum - 1)
      : 1;
  const effBudgetMul = 1 + (stage.budgetMul - 1) * earlyBudgetRamp;
  const budget =
    (WAVE_BALANCE.budgetBase + WAVE_BALANCE.budgetPerWave * waveNum) *
    effBudgetMul *
    budgetScale;

  const unlocked: MonsterPoolEntry[] = [];
  for (let i = 0; i < stage.monsterPool.length; i++) {
    const entry = stage.monsterPool[i]!;
    if (entry.unlockWave <= waveNum) unlocked.push(entry);
  }
  if (unlocked.length === 0) {
    unlocked.push({ id: 'slime', weight: 10, unlockWave: 1 });
  }

  const airRaid = world.hasStageModifier('air_raid');
  const weights = unlocked.map((e) => {
    if (airRaid && getMonsterDef(e.id).flying) return e.weight * 2;
    return e.weight;
  });
  const counts = new Map<MonsterId, number>();
  let remaining = budget;
  let guard = 0;
  let rangedCount = 0;
  const rangedCap = 2 + Math.floor(waveNum / 5);

  while (remaining >= 1 && guard < 200) {
    guard++;
    const pick = rng.weighted(unlocked, weights);
    if (!pick) break;
    const def = getMonsterDef(pick.id);
    const cost = Math.max(1, def.cost);
    if (cost > remaining && remaining >= 1) {
      const fallbackId = unlocked[0]!.id;
      counts.set(fallbackId, (counts.get(fallbackId) ?? 0) + 1);
      remaining -= Math.max(1, getMonsterDef(fallbackId).cost);
      continue;
    }
    if (def.range > 0 && rangedCount >= rangedCap) {
      continue;
    }
    if (def.range > 0) rangedCount++;
    counts.set(pick.id, (counts.get(pick.id) ?? 0) + 1);
    remaining -= cost;
  }

  const groups: SurgeGroupSpec[] = [];
  for (const [id, count] of counts.entries()) {
    groups.push({ id, count });
  }

  // Auto-inject elites on Waves 5, 10, 15 (and every 5th non-Boss wave in endless) (02 §9.2 / 04 §3)
  if (includeAutoElite) {
    const mod10 = waveNum % 10;
    const baseElites = mod10 === 0 ? 2 : mod10 === 5 ? 1 : 0;
    const extraElites =
      baseElites > 0
        ? (world.hasStageModifier('twin_elites') ? 1 : 0) +
          world.ascensionMods.extraElitePerMilestone
        : 0;
    const eliteCount = baseElites + extraElites;
    if (eliteCount > 0) {
      const groundPool: MonsterPoolEntry[] = [];
      for (let i = 0; i < unlocked.length; i++) {
        const e = unlocked[i]!;
        const d = getMonsterDef(e.id);
        if (!d.flying && d.range === 0 && d.id !== 'bomber') {
          groundPool.push(e);
        }
      }
      const chosenId = (rng.pick(groundPool) ?? unlocked[0]!).id;
      groups.push({ id: chosenId, count: eliteCount, elite: true, formation: 'pincer' });
    }
  }

  return groups;
}

export function getEndlessBossForWave(waveNum: number): MonsterId {
  const idx = Math.max(0, Math.floor(waveNum / 10) - 1) % BOSS_IDS.length;
  return BOSS_IDS[idx] ?? 'slime_king';
}

/**
 * Initializes wave `waveNum`, populating `world.wave.queue` with surges, formations,
 * single/dual Bosses, and Endless rotating Bosses (02 §9 / 04 §4-5).
 */
export function startWave(world: World, waveNum: number, skipWaveRegen = false): void {
  const stage = world.stage;
  const wave = world.wave;
  const isEndless = Boolean(stage.endless);
  const isBossWave = isEndless ? waveNum % 10 === 0 : waveNum >= stage.waves;

  // Per-wave wall regen (wave 2+) & reset per-wave skill counters (e.g. Reserve Log)
  for (let i = 0; i < world.skills.length; i++) {
    world.skills[i]!.reserveUsedThisWave = 0;
  }
  if (!skipWaveRegen && waveNum >= 2 && world.wall.regenPerWave > 0 && world.wall.hp > 0) {
    world.wall.hp = Math.min(world.wall.max, world.wall.hp + world.wall.regenPerWave);
  }

  wave.current = waveNum;
  wave.total = isEndless ? 0 : stage.waves;
  wave.elapsed = 0;
  const normalDuration = world.hasStageModifier('vanguard_rush')
    ? 24
    : (world.ascensionMods.waveDurationSec ?? WAVE_BALANCE.defaultWaveDurationSec);
  wave.duration = isBossWave ? Number.POSITIVE_INFINITY : normalDuration;
  wave.clearDelayLeft = 0;
  wave.bossSpawned = false;
  wave.bossExpected = 0;
  wave.bossSpawnedCount = 0;
  wave.chapterPhase = -1;
  wave.queue.length = 0;
  wave.queueIndex = 0;

  const override = stage.waveOverrides?.[waveNum];
  const groups: SurgeGroupSpec[] = [];
  const hasManualElite = override?.groups.some((g) => g.elite) ?? false;
  const hasManualBoss = override?.groups.some((g) => g.boss) ?? false;

  const encounter = stage.encounter?.waves.includes(waveNum) ? stage.encounter : undefined;
  if (!override) {
    let budgetScale = isBossWave ? 0.3 : 1;
    if (encounter?.squads) {
      const budget = (WAVE_BALANCE.budgetBase + WAVE_BALANCE.budgetPerWave * waveNum) * stage.budgetMul;
      for (const squad of encounter.squads) {
        const cost = getMonsterDef(squad.id).cost;
        const count = Math.max(1, Math.round(budget * squad.share / cost));
        budgetScale -= (count * cost) / budget;
        generateFormationTasks(world, squad.id, count, squad.formation, squad.at, 1.5, false, [], false, wave.queue);
      }
    }
    const generated = buildBudgetGroups(world, waveNum, !isBossWave, budgetScale);
    for (let i = 0; i < generated.length; i++) groups.push(generated[i]!);
  } else if (override.additive) {
    const generated = buildBudgetGroups(
      world,
      waveNum,
      !isBossWave && !hasManualElite,
      isBossWave ? 0.3 : 1,
    );
    for (let i = 0; i < generated.length; i++) groups.push(generated[i]!);
    for (let i = 0; i < override.groups.length; i++) groups.push(override.groups[i]!);
  } else {
    for (let i = 0; i < override.groups.length; i++) groups.push(override.groups[i]!);
  }

  // Manual tutorial formations replace automatic elites but keep the Ascension IX escort.
  if (hasManualElite && !isBossWave && waveNum % 5 === 0 && world.ascensionMods.extraElitePerMilestone) {
    groups.push({ id: 'slime', count: world.ascensionMods.extraElitePerMilestone, elite: true, formation: 'line' });
  }

  // Schedule surges over first 70% of wave duration (3~5 surges by default, 2 on wave 1 / boss)
  const rng = world.rng.spawn;
  const numSurges = override?.surges ?? (isBossWave ? 2 : rng.int(3, 5));
  const activeSpan = isBossWave
    ? 12
    : WAVE_BALANCE.defaultWaveDurationSec * WAVE_BALANCE.waveSpawnFraction;
  const surgeGap = activeSpan / Math.max(1, numSurges);

  let bossTitle = '';
  if (isBossWave && !hasManualBoss) {
    if (isEndless) {
      const bId = getEndlessBossForWave(waveNum);
      bossTitle = getMonsterDef(bId).name;
      wave.bossExpected = 1;
      generateFormationTasks(world, bId, 1, 'line', 0.8, 0.1, false, [], true, wave.queue, 1.0);
    } else {
      bossTitle = getMonsterDef(stage.bossId).name;
      wave.bossExpected = stage.boss2Id ? 2 : 1;
      generateFormationTasks(
        world,
        stage.bossId,
        1,
        'line',
        0.8,
        0.1,
        false,
        [],
        true,
        wave.queue,
        stage.bossHpMul,
      );
      if (stage.boss2Id) {
        bossTitle += ` & ${getMonsterDef(stage.boss2Id).name}`;
        // Chapter duels can bring in the second boss early.
        generateFormationTasks(
          world,
          stage.boss2Id,
          1,
          'line',
          0.8 + (encounter?.bossGapSec ?? 15),
          0.1,
          false,
          [],
          true,
          wave.queue,
          stage.boss2HpMul ?? stage.bossHpMul,
        );
      }
    }
  }

  // Separate flying groups & boss/elite from regular ground groups so formations stay clean (04 §5.1)
  for (let gIdx = 0; gIdx < groups.length; gIdx++) {
    const g = groups[gIdx]!;
    const def = getMonsterDef(g.id);
    if (g.boss) {
      wave.bossExpected++;
      if (!bossTitle) bossTitle = def.name;
      generateFormationTasks(
        world,
        g.id,
        1,
        'line',
        0.8,
        0.1,
        false,
        [],
        true,
        wave.queue,
        stage.bossHpMul,
      );
      continue;
    }

    if (g.elite) {
      const surgeIdx = Math.min(numSurges - 1, Math.floor(numSurges * 0.5));
      const tStart = 0.6 + surgeIdx * surgeGap;
      const first = wave.queue.length;
      generateFormationTasks(
        world,
        g.id,
        g.count,
        g.formation ?? 'line',
        tStart,
        0.5,
        true,
        g.affixes ?? [],
        false,
        wave.queue,
      );
      // Keep the rolled leader and pincer positions, but don't clone a heavy elite
      // across the entire formation. Each escort still rolls affixes and drops a crate.
      if (!isEndless && !hasManualElite && g.count > 1) {
        const escorts = (['slime', 'big', 'splitter'] as const).filter((id) => id !== g.id);
        for (let j = 1; j < g.count; j++) {
          wave.queue[first + j]!.defId = escorts[(j - 1) % escorts.length]!;
        }
      }
      continue;
    }

    // Split regular groups across surges
    const splits = def.flying ? Math.min(2, numSurges) : numSurges;
    let leftCount = g.count;
    for (let s = 0; s < splits && leftCount > 0; s++) {
      const take =
        s === splits - 1 ? leftCount : Math.max(1, Math.round(leftCount / (splits - s)));
      leftCount -= take;
      const surgeStart = 0.6 + (s * activeSpan) / Math.max(1, splits);
      const surgeSpan = Math.min(3.2, Math.max(1.2, surgeGap * 0.55));
      const form = g.formation ?? rng.pick(FORMATIONS) ?? 'scatter';
      generateFormationTasks(
        world,
        g.id,
        take,
        form,
        surgeStart,
        surgeSpan,
        false,
        [],
        false,
        wave.queue,
      );
    }
  }

  // Sort once at wave start (never in per-frame hot path)
  wave.queue.sort((a, b) => a.time - b.time);

  // Wave banner
  wave.bannerText = isBossWave ? `BOSS 波 · 第 ${waveNum} 波` : `第 ${waveNum} 波`;
  const bossNext = isEndless ? (waveNum + 1) % 10 === 0 : waveNum === stage.waves - 1;
  wave.bannerSub = encounter?.name ?? (isBossWave
    ? bossTitle || getMonsterDef(stage.bossId).name
    : bossNext
      ? 'BOSS 即将来袭'
      : waveNum % 10 === 0
        ? '精英强袭'
        : '');
  wave.bannerT = isBossWave ? 1.5 : 0.95;

  world.events.emit('waveStart', {
    wave: waveNum,
    total: wave.total,
    isBoss: isBossWave,
    bannerText: wave.bannerText,
    bannerSub: wave.bannerSub,
  });
}

function hasAliveBoss(world: World): boolean {
  for (let i = 0; i < world.monsters.length; i++) {
    const m = world.monsters[i]!;
    if (m.alive && m.rank === 'boss') return true;
  }
  return false;
}

function hasAnyAliveMonster(world: World): boolean {
  for (let i = 0; i < world.monsters.length; i++) {
    if (world.monsters[i]!.alive) return true;
  }
  return false;
}

function dissolveRemainingMinions(world: World): void {
  for (let i = 0; i < world.monsters.length; i++) {
    const m = world.monsters[i]!;
    if (!m.alive) continue;
    m.alive = false;
    world.stats.kills++;
    world.progression.xp += m.xp * (1 + world.player.xpGainPct);
    world.events.emit('kill', {
      targetId: m.id,
      defId: m.defId,
      rank: m.rank,
      x: m.x,
      y: m.y,
      r: m.r,
      xp: m.xp,
    });
  }
}

/**
 * Advances wave timers, triggers clear-acceleration or 32s timeout push, and checks Boss victory.
 */
export function updateWaveSystem(world: World, dt: number): void {
  const wave = world.wave;

  if (wave.current === 0) {
    startWave(world, 1);
    return;
  }

  wave.elapsed += dt;

  const isEndless = Boolean(world.stage.endless);
  const isBossWave = isEndless ? wave.current % 10 === 0 : wave.current >= wave.total;

  if (isBossWave) {
    const allBossesSpawned =
      wave.bossExpected > 0 ? wave.bossSpawnedCount >= wave.bossExpected : wave.bossSpawned;

    if (allBossesSpawned && !hasAliveBoss(world)) {
      if (isEndless) {
        // Endless Boss defeated -> dissolve escorts and advance to next wave after short pause
        if (wave.clearDelayLeft <= 0) {
          dissolveRemainingMinions(world);
          wave.clearDelayLeft = WAVE_BALANCE.waveClearAdvanceDelaySec;
        } else {
          wave.clearDelayLeft -= dt;
          if (wave.clearDelayLeft <= 0) {
            startWave(world, wave.current + 1);
          }
        }
        return;
      }

      // Standard stage victory (02 §9.1)
      dissolveRemainingMinions(world);

      const wallRatio = world.wall.max > 0 ? world.wall.hp / world.wall.max : 0;
      const stars =
        wallRatio >= RESULT_STARS.threeStarWallRatio
          ? 3
          : wallRatio >= RESULT_STARS.twoStarWallRatio
            ? 2
            : 1;
      world.state = 'won';
      world.events.emit('runEnd', { won: true, wave: wave.current, stars });
    }
    return;
  }

  const allSpawned = wave.queueIndex >= wave.queue.length;
  if (allSpawned && !hasAnyAliveMonster(world)) {
    if (wave.clearDelayLeft <= 0) {
      wave.clearDelayLeft = WAVE_BALANCE.waveClearAdvanceDelaySec;
    } else {
      wave.clearDelayLeft -= dt;
      if (wave.clearDelayLeft <= 0) {
        startWave(world, wave.current + 1);
      }
    }
    return;
  }

  wave.clearDelayLeft = 0;

  if (wave.elapsed >= wave.duration) {
    startWave(world, wave.current + 1);
  }
}
