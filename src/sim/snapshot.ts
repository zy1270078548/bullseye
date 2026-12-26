import type { Layout } from '../config/layout';
import { PLAYER_BASE, SKILL_SCHEDULE, xpNeedForLevel } from '../data/balance';
import { getFusionDef } from '../data/fusions';
import { MONSTERS } from '../data/monsters';
import { getSkillDef, getTalentDef, SKILL_DEFS } from '../data/skills';
import { MAX_CAMPAIGN_STAGE } from '../data/stages';
import { GEM_RARITIES } from '../data/upgrades';
import { createBattleWorld } from './createBattleWorld';
import { offerHistoryKey, restoreOffer } from './offers/offerGenerator';
import { startWave } from './systems/waveSystem';
import type { RunSnapshot, SkillId } from './types';
import type { World } from './World';

function validList<T>(list: readonly T[], valid: (item: T) => boolean): boolean {
  return Array.isArray(list) && list.every((item) => item != null && valid(item));
}

function knownSkill(id: SkillId): boolean {
  return typeof id === 'string' && Object.hasOwn(SKILL_DEFS, id);
}

function validDamageTable(table: object, defs: object): boolean {
  return (
    !!table &&
    Object.entries(table).every(([id, n]) => Object.hasOwn(defs, id) && Number.isFinite(n))
  );
}

/** Validate a persisted run separately so a broken checkpoint never invalidates permanent progress. */
export function isRunSnapshot(value: unknown): value is RunSnapshot {
  const s = value as RunSnapshot | null;
  if (!s || (s.version !== 1 && s.version !== 2)) return false;
  if (
    !Number.isInteger(s.stage) ||
    (s.endless ? s.stage !== 0 : s.stage < 1 || s.stage > MAX_CAMPAIGN_STAGE) ||
    (s.speed !== undefined && ![1, 2, 3].includes(s.speed)) ||
    !Number.isInteger(s.wave) ||
    s.wave < 1 ||
    ![
      s.seed,
      s.time,
      s.wall?.hp,
      s.wall?.max,
      s.level,
      s.xp,
      s.rerolls,
      s.pendingPicks,
      s.runStats?.kills,
    ].every(Number.isFinite) ||
    !Array.isArray(s.seedState) ||
    s.seedState.length !== 3 ||
    !s.seedState.every(Number.isInteger) ||
    !validDamageTable(s.runStats.damageBySkill, SKILL_DEFS) ||
    !validDamageTable(s.runStats.wallDamageByMonster ?? {}, MONSTERS) ||
    !s.offerSeenWithoutPick ||
    !Array.isArray(s.evoGuaranteedShown) ||
    (s.meta?.gems !== undefined && !Array.isArray(s.meta.gems)) ||
    (s.meta?.gemEntries !== undefined &&
      !validList(
        s.meta.gemEntries,
        (g) => typeof g.id === 'string' && GEM_RARITIES.includes(g.rarity),
      ))
  )
    return false;

  if (!Array.isArray(s.skills) || !s.skills.length || s.skills.length > PLAYER_BASE.maxSkills)
    return false;
  const stacks = new Map<SkillId, number>();
  for (const sk of s.skills) {
    if (!knownSkill(sk?.id) || stacks.has(sk.id) || !sk.talents) return false;
    if (s.version === 2 && !Number.isFinite(sk.timers?.cdLeft)) return false;
    let evolved = false;
    let total = 0;
    for (const [id, n] of Object.entries(sk.talents)) {
      const talent = getTalentDef(sk.id, id);
      if (!talent || !Number.isInteger(n) || n <= 0 || n > (talent.maxStacks ?? 1)) return false;
      if (talent.kind === 'evolution') {
        if (evolved) return false;
        evolved = true;
      }
      total += n;
    }
    stacks.set(sk.id, total);
  }
  if (
    !validList(s.fusions ?? [], (id) => {
      const fusion = getFusionDef(id);
      return (
        !!fusion &&
        fusion.skills.every((skill) => (stacks.get(skill) ?? 0) >= fusion.minTalentsEach)
      );
    })
  )
    return false;
  if (s.version === 1) return true;

  const r = s.runtime;
  return (
    !!r &&
    Number.isInteger(r.tick) &&
    Number.isInteger(r.entitySeq) &&
    [r.layout?.W, r.layout?.H, r.layout?.WALL_Y, r.player?.atk].every(Number.isFinite) &&
    r.wave?.current === s.wave &&
    Number.isFinite(r.wave.elapsed) &&
    validList(
      r.wave.queue,
      (t) => typeof t.defId === 'string' && Object.hasOwn(MONSTERS, t.defId),
    ) &&
    Number.isInteger(r.wave.queueIndex) &&
    r.wave.queueIndex >= 0 &&
    r.wave.queueIndex <= r.wave.queue.length &&
    validList(
      r.monsters,
      (m) =>
        typeof m.defId === 'string' &&
        Object.hasOwn(MONSTERS, m.defId) &&
        knownSkill(m.burnSkillId) &&
        Array.isArray(m.affixes) &&
        Array.isArray(m.vulns) &&
        Array.isArray(m.bossTimers) &&
        !!m.resist,
    ) &&
    validList(r.projectiles, (p) => knownSkill(p.skillId) && Array.isArray(p.hitIds)) &&
    validList(
      r.areas,
      (a) => knownSkill(a.skillId) && Array.isArray(a.hitIds) && Array.isArray(a.segments),
    ) &&
    validList(r.enemyProjectiles, (p) => Number.isFinite(p.elapsed)) &&
    validList(r.pendingCasts, (c) => knownSkill(c.skillId) && Number.isFinite(c.delayLeft)) &&
    validList(r.offerKeys, (key) => typeof key === 'string')
  );
}

/** A checkpoint owns its arrays, including nested effect data reused by the entity pools. */
export function exportRunSnapshot(world: World, savedAt = 0): RunSnapshot {
  const { progression, wave } = world;
  return structuredClone<RunSnapshot>({
    version: 2,
    stage: world.stage.id,
    ascension: world.ascension,
    endless: Boolean(world.stage.endless),
    wave: Math.max(1, wave.current),
    time: world.time,
    seed: world.seed,
    seedState: [
      world.rng.spawn.getState(),
      world.rng.combat.getState(),
      world.rng.offer.getState(),
    ],
    wall: world.wall,
    level: progression.level,
    xp: progression.xp,
    rerolls: progression.rerolls,
    pendingPicks: progression.pendingPicks,
    globalAmpPct: world.player.globalDmgPct,
    skills: world.skills.map((s) => ({
      id: s.id,
      talents: Object.fromEntries(s.talents),
      timers: {
        cdLeft: s.cdLeft,
        retryTimer: s.retryTimer,
        channeling: s.channeling,
        castCount: s.castCount,
        reserveCdLeft: s.reserveCdLeft,
        reserveUsedThisWave: s.reserveUsedThisWave,
        lastColumnX: s.lastColumnX,
      },
    })),
    fusions: [...world.fusions],
    offerSeenWithoutPick: Object.fromEntries(world.offerSeenWithoutPick),
    evoGuaranteedShown: [...world.evoGuaranteedShown],
    meta: world.metaLoadout,
    runStats: world.stats,
    savedAt,
    runtime: {
      tick: world.tick,
      layout: world.layout,
      entitySeq: world.entitySeq,
      player: world.player,
      iceHitCounter: world.iceHitCounter,
      killHasteCounter: world.killHasteCounter,
      wallThornsCd: world.wallThornsCd,
      emergencyNovaUsed: world.emergencyNovaUsed,
      overdriveT: world.overdriveT,
      castAnimT: world.castAnimT,
      lastEventWave: world.lastEventWave,
      offerKeys: progression.offers?.map(offerHistoryKey) ?? [],
      previewIndex: progression.previewIndex,
      levelUpDelayT: progression.levelUpDelayT,
      // JSON has no Infinity. Boss waves have no timeout.
      wave: { ...wave, duration: Number.isFinite(wave.duration) ? wave.duration : null },
      monsters: world.monsters,
      projectiles: world.projectiles.map((p) => ({ ...p, hitIds: [...p.hitIds] })),
      areas: world.areas.map((a) => ({ ...a, hitIds: [...a.hitIds] })),
      enemyProjectiles: world.enemyProjectiles,
      pendingCasts: world.pendingCasts,
    },
  });
}

export function restoreWorldFromSnapshot(
  snapshot: RunSnapshot,
  layout?: Layout,
  devUnlockAll?: boolean,
): World {
  const snap = structuredClone(snapshot);
  const runtime = snap.version === 2 ? snap.runtime : undefined;
  const world = createBattleWorld({
    seed: snap.seed,
    stageId: snap.stage,
    ascension: snap.ascension ?? 0,
    endless: snap.endless,
    layout: runtime?.layout ?? layout,
    devUnlockAll,
    meta: snap.meta,
    bare: true,
  });

  world.time = snap.time;
  Object.assign(world.wall, snap.wall);
  Object.assign(world.stats, snap.runStats);
  if (runtime) Object.assign(world.player, runtime.player);
  world.player.globalDmgPct = snap.globalAmpPct ?? 0;
  const prog = world.progression;
  prog.level = snap.level;
  prog.xp = snap.xp;
  prog.xpNeed = xpNeedForLevel(snap.level);
  prog.rerolls = snap.rerolls;
  prog.pendingPicks = snap.pendingPicks;
  for (const [key, count] of Object.entries(snap.offerSeenWithoutPick)) {
    world.offerSeenWithoutPick.set(key, count);
  }
  for (const key of snap.evoGuaranteedShown) world.evoGuaranteedShown.add(key);
  for (const id of snap.fusions ?? []) world.fusions.add(id);
  for (const sk of snap.skills) {
    const inst = world.learnSkill(getSkillDef(sk.id)!, SKILL_SCHEDULE.starterInitialCd)!;
    for (const [id, count] of Object.entries(sk.talents)) inst.talents.set(id, count);
    if (runtime && sk.timers) {
      inst.cdLeft = sk.timers.cdLeft;
      inst.retryTimer = sk.timers.retryTimer;
      inst.channeling = sk.timers.channeling;
      inst.castCount = sk.timers.castCount;
      inst.reserveCdLeft = sk.timers.reserveCdLeft;
      inst.reserveUsedThisWave = sk.timers.reserveUsedThisWave;
      inst.lastColumnX = sk.timers.lastColumnX;
    }
  }
  world.recomputeAllSkills();

  world.rng.spawn.setState(snap.seedState[0]);
  world.rng.combat.setState(snap.seedState[1]);
  world.rng.offer.setState(snap.seedState[2]);
  if (!runtime) {
    // v1 did not save combat entities or shown offers. Keep its original wave-start semantics.
    startWave(world, snap.wave, true);
    return world;
  }

  world.tick = runtime.tick;
  world.iceHitCounter = runtime.iceHitCounter;
  world.killHasteCounter = runtime.killHasteCounter;
  world.wallThornsCd = runtime.wallThornsCd;
  world.emergencyNovaUsed = runtime.emergencyNovaUsed;
  world.overdriveT = runtime.overdriveT;
  world.castAnimT = runtime.castAnimT;
  world.lastEventWave = runtime.lastEventWave;
  Object.assign(world.wave, runtime.wave, { duration: runtime.wave.duration ?? Infinity });
  for (const m of runtime.monsters) Object.assign(world.acquireMonster(), m);
  for (const p of runtime.projectiles) {
    Object.assign(world.acquireProjectile(), p, { hitIds: new Set(p.hitIds) });
  }
  for (const a of runtime.areas) {
    Object.assign(world.acquireArea(), a, { hitIds: new Set(a.hitIds) });
  }
  for (const p of runtime.enemyProjectiles) Object.assign(world.acquireEnemyProjectile(), p);
  for (const c of runtime.pendingCasts) Object.assign(world.acquireDelayedCast(), c);
  world.entitySeq = runtime.entitySeq;
  world.monsterGrid.rebuild(world.monsters);

  // Rebuild the displayed cards from local definitions without drawing or consuming a guarantee.
  prog.levelUpDelayT = runtime.levelUpDelayT;
  if (runtime.offerKeys.length) {
    const offers = runtime.offerKeys.map((key) => restoreOffer(world, key));
    if (offers.every((o) => o !== undefined)) {
      world.state = 'choosing';
      prog.offers = offers;
      const preview = offers[runtime.previewIndex];
      if (preview?.kind === 'talent' && preview.isEvolution)
        prog.previewIndex = runtime.previewIndex;
    }
  }
  return world;
}
