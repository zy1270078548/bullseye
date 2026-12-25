import type { Layout } from '../config/layout';
import { SKILL_SCHEDULE, xpNeedForLevel } from '../data/balance';
import { getSkillDef } from '../data/skills';
import { createBattleWorld } from './createBattleWorld';
import { startWave } from './systems/waveSystem';
import type { RunSnapshot, RunSnapshotSkill, SkillId } from './types';
import type { World } from './World';

/**
 * Pure serializer capturing the current run state for mid-run resume (06 §5).
 * Caller supplies wall-clock `savedAt` timestamp so `src/sim/**` stays 100% deterministic.
 */
export function exportRunSnapshot(world: World, savedAt = 0): RunSnapshot {
  const skills: RunSnapshotSkill[] = [];
  for (let i = 0; i < world.skills.length; i++) {
    const s = world.skills[i]!;
    const talents: Record<string, number> = {};
    for (const [tid, stacks] of s.talents.entries()) {
      talents[tid] = stacks;
    }
    skills.push({ id: s.id, talents });
  }

  const offerSeenWithoutPick: Record<string, number> = {};
  for (const [k, v] of world.offerSeenWithoutPick.entries()) {
    offerSeenWithoutPick[k] = v;
  }

  const damageBySkill: Partial<Record<SkillId, number>> = {};
  for (const [k, v] of Object.entries(world.stats.damageBySkill)) {
    if (v !== undefined) damageBySkill[k as SkillId] = v;
  }

  return {
    version: 1,
    stage: world.stage.id,
    ascension: world.ascension,
    endless: Boolean(world.stage.endless),
    wave: Math.max(1, world.wave.current),
    time: world.time,
    seed: world.seed,
    seedState: [
      world.rng.spawn.getState(),
      world.rng.combat.getState(),
      world.rng.offer.getState(),
    ],
    wall: {
      hp: world.wall.hp,
      max: world.wall.max,
      shield: world.wall.shield,
      armorPct: world.wall.armorPct,
      regenPerWave: world.wall.regenPerWave,
    },
    level: world.progression.level,
    xp: world.progression.xp,
    rerolls: world.progression.rerolls,
    pendingPicks: world.progression.pendingPicks,
    globalAmpPct: world.player.globalDmgPct,
    skills,
    fusions: Array.from(world.fusions),
    offerSeenWithoutPick,
    evoGuaranteedShown: Array.from(world.evoGuaranteedShown),
    meta: world.metaLoadout,
    runStats: {
      kills: world.stats.kills,
      elitesKilled: world.stats.elitesKilled,
      bossesKilled: world.stats.bossesKilled,
      damageTaken: world.stats.damageTaken,
      damageBySkill,
    },
    savedAt,
  };
}

/**
 * Restores a pure battle `World` at the start of `snap.wave` with identical build,
 * progression, wall HP, stats, and RNG sub-stream states (01 §6.4 & 06 §5).
 */
export function restoreWorldFromSnapshot(
  snap: RunSnapshot,
  layout?: Layout,
  devUnlockAll?: boolean,
): World {
  const world = createBattleWorld({
    seed: snap.seed,
    stageId: snap.stage,
    ascension: snap.ascension ?? 0,
    endless: snap.endless,
    layout,
    devUnlockAll,
    meta: snap.meta,
    bare: true,
  });

  world.time = Math.max(0, snap.time);
  world.wall.max = Math.max(1, snap.wall.max);
  world.wall.hp = Math.min(world.wall.max, Math.max(1, snap.wall.hp));
  world.wall.shield = Math.max(0, snap.wall.shield ?? 0);
  if (snap.wall.armorPct !== undefined) {
    world.wall.armorPct = Math.max(0, Math.min(0.6, snap.wall.armorPct));
  }
  world.wall.regenPerWave = snap.wall.regenPerWave ?? 0;
  world.player.globalDmgPct = snap.globalAmpPct ?? 0;

  world.progression.level = Math.max(1, snap.level);
  world.progression.xp = Math.max(0, snap.xp);
  world.progression.xpNeed = xpNeedForLevel(world.progression.level);
  world.progression.rerolls = Math.max(0, snap.rerolls);
  world.progression.pendingPicks = Math.max(0, snap.pendingPicks);

  world.stats.kills = snap.runStats.kills;
  world.stats.elitesKilled = snap.runStats.elitesKilled;
  world.stats.bossesKilled = snap.runStats.bossesKilled;
  world.stats.damageTaken = snap.runStats.damageTaken;
  for (const [k, v] of Object.entries(snap.runStats.damageBySkill)) {
    if (v !== undefined) world.stats.damageBySkill[k as SkillId] = v;
  }

  for (const [k, v] of Object.entries(snap.offerSeenWithoutPick)) {
    world.offerSeenWithoutPick.set(k, v);
  }
  for (let i = 0; i < snap.evoGuaranteedShown.length; i++) {
    world.evoGuaranteedShown.add(snap.evoGuaranteedShown[i]!);
  }

  // Restore exact skill & talent stack build
  for (let i = 0; i < snap.skills.length; i++) {
    const sk = snap.skills[i]!;
    const def = getSkillDef(sk.id);
    if (!def) continue;
    const inst = world.learnSkill(def, SKILL_SCHEDULE.starterInitialCd);
    if (!inst) continue;
    for (const [tid, stacks] of Object.entries(sk.talents)) {
      const count = Math.max(0, Math.floor(stacks));
      for (let c = 0; c < count; c++) {
        inst.addTalent(tid);
      }
    }
  }
  if (snap.fusions) {
    for (let i = 0; i < snap.fusions.length; i++) {
      world.fusions.add(snap.fusions[i]!);
    }
  }
  world.recomputeAllSkills();

  // Restore RNG stream states before initializing the wave
  if (snap.seedState.length === 3) {
    world.rng.spawn.setState(snap.seedState[0]);
    world.rng.combat.setState(snap.seedState[1]);
    world.rng.offer.setState(snap.seedState[2]);
  }

  // Restart cleanly at the beginning of the saved wave (skip wave regen to prevent heal exploits)
  startWave(world, Math.max(1, snap.wave), true);
  return world;
}
