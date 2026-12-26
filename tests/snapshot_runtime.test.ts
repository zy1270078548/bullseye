import { describe, expect, it } from 'vitest';
import { computeLayout } from '../src/config/layout';
import { getSkillDef } from '../src/data/skills';
import { MemoryStorageBackend, SAVE_STORAGE_KEY, SaveManager } from '../src/meta/save';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { exportRunSnapshot, restoreWorldFromSnapshot } from '../src/sim/snapshot';
import { spawnMonster } from '../src/sim/systems/spawnSystem';
import { spawnEnemyProjectile } from '../src/sim/systems/wallSystem';
import { startWave } from '../src/sim/systems/waveSystem';
import type { World } from '../src/sim/World';

function resume(w: World) {
  const storage = new MemoryStorageBackend();
  new SaveManager(storage).saveRunSnapshot(exportRunSnapshot(w, 12345));
  const restored = new SaveManager(storage).getRunSnapshot();
  expect(restored).toBeTruthy();
  return restoreWorldFromSnapshot(restored!);
}

describe('Mid-wave checkpoints', () => {
  it('continues a natural run from the same tick without spawning or rewarding a second time', () => {
    const w = createBattleWorld({ seed: 1, stageId: 1, layout: computeLayout(540, 1170) });
    for (let i = 0; i < 1800 && w.stats.kills < 5; i++) {
      if (w.state === 'choosing') w.chooseOffer(0);
      w.step(1 / 60);
    }
    expect(w.stats.kills).toBe(5);
    const restored = resume(w);
    expect(restored.layout).toEqual(w.layout);
    expect(restored.wave).toEqual(w.wave);
    expect(restored.computeStateHash()).toBe(w.computeStateHash());

    for (let i = 0; i < 3600 && w.wave.current < 3; i++) {
      if (w.state === 'choosing') {
        expect(restored.progression.offers).toEqual(w.progression.offers);
        w.chooseOffer(0);
        restored.chooseOffer(0);
      }
      w.step(1 / 60);
      restored.step(1 / 60);
    }
    expect(w.wave.current).toBe(3);
    expect(restored.computeStateHash()).toBe(w.computeStateHash());
    expect(restored.stats).toEqual(w.stats);
  });

  it('continues a charging pulse with the same wing release and hits after reloading', () => {
    const w = createBattleWorld({ seed: 7, stageId: 5, meta: { spellbook: { pulse: 4 } } });
    w.learnSkill(getSkillDef('pulse')!, 0);
    for (const t of ['amp', 'wide', 'overload', 'evo_wave']) w.addSkillTalent('pulse', t);
    const target = spawnMonster(w, 'slime', 270, w.layout.WALL_Y - 200, { hpOverride: 50000 });
    for (let i = 0; i < 52; i++) w.step(1 / 60);
    const finale = w.areas.find((a) => a.kind === 'pulse_wave' && a.tuneTime > 0)!;
    expect(finale.auxTimer).toBeGreaterThan(0);
    expect(finale.auxTimer).toBeLessThan(finale.tuneTime);
    const restored = resume(w);
    expect(restored.areas.find((a) => a.id === finale.id)).toEqual(finale);
    const finish = (world: World) => {
      const hits: number[] = [];
      world.events.on('hit', (ev) => {
        if (ev.source === 'pulse.waveFinale' && ev.targetId === target.id) hits.push(world.tick);
      });
      for (let i = 0; i < 150; i++) world.step(1 / 60);
      return hits;
    };
    const expectedHits = finale.hitsTotal;
    const hits = finish(w);
    expect(hits).toHaveLength(expectedHits);
    expect(new Set(hits).size).toBe(1);
    expect(finish(restored)).toEqual(hits);
    expect(restored.computeStateHash()).toBe(w.computeStateHash());
  });

  it('treats newly split allies identically before and after restoring the movement grid', () => {
    const w = createBattleWorld({ seed: 9, stageId: 30 });
    startWave(w, 15);
    spawnMonster(w, 'horn', 100, 150);
    spawnMonster(w, 'shaman', 160, 150).traitTimer = 0;
    w.monsterGrid.rebuild(w.monsters);
    // A splitter can create children after movement and immediately trigger a card choice.
    const child = spawnMonster(w, 'slime', 220, 150);
    child.hp = 1;
    const restored = resume(w);
    w.step(1 / 60);
    restored.step(1 / 60);
    expect(w.monsters).toEqual(restored.monsters);
    expect(child.hp).toBeGreaterThan(1);
    expect(child.speedAuraMul).toBe(1.3);
  });

  it('preserves open cards, rerolls and chained picks even within a single tick', () => {
    let w = createBattleWorld({ seed: 2 });
    startWave(w, 5);
    w.progression.pendingPicks = 5;
    w.openOffers();
    w.reroll();
    for (let count = 5; count > 0; count--) {
      const restored = resume(w);
      expect(restored.state).toBe('choosing');
      expect(restored.progression).toEqual(w.progression);
      expect(restored.rng.offer.getState()).toBe(w.rng.offer.getState());
      expect(restored.progression.pendingPicks).toBe(count);
      expect(restored.chooseOffer(0)).toBe(true);
      w = restored;
    }
    expect(w.state).toBe('playing');
    expect(w.progression.rerolls).toBe(0);
  });

  it('returns to the same evolution preview, then commits only the chosen route once', () => {
    const w = createBattleWorld({ seed: 123, meta: { spellbook: { missile: 4 } } });
    startWave(w, 5);
    for (const id of ['multicast', 'multicast2', 'volley', 'amp']) w.addSkillTalent('missile', id);
    w.progression.pendingPicks = 3;
    w.openOffers();
    const index = w.progression.offers!.findIndex((o) => o.kind === 'talent' && o.isEvolution);
    expect(index).toBeGreaterThanOrEqual(0);
    w.progression.previewIndex = index;

    const preview = resume(w);
    expect(preview.progression).toEqual(w.progression);
    expect(preview.reroll()).toBe(false);
    expect(preview.chooseOffer(index, 1)).toBe(true);
    const next = resume(preview);
    expect(next.skills[0]!.hasTalent('evo_lance')).toBe(true);
    expect(next.skills[0]!.hasTalent('evo_storm')).toBe(false);
    expect(next.progression.pendingPicks).toBe(2);
    expect(next.progression.previewIndex).toBe(-1);
    expect(next.progression.offers).toEqual(preview.progression.offers);
    expect(next.progression.offers!.some((o) => o.isEvolution)).toBe(false);
  });

  it('resumes a two-card event even when there are no queued level-ups, without granting it again', () => {
    const w = createBattleWorld({ seed: 27, stageId: 2 });
    startWave(w, 7);
    w.wave.elapsed = 2;
    w.step(1 / 60);
    const event = resume(w);
    expect(event.progression.pendingPicks).toBe(0);
    expect(event.progression.offers).toEqual(w.progression.offers);
    expect(event.progression.offers?.[0]?.kind).toBe('event');
    expect(event.reroll()).toBe(false);
    event.chooseOffer(0);
    const played = resume(event);
    expect(played.lastEventWave).toBe(7);
    played.step(1 / 60);
    expect(played.state).toBe('playing');
    expect(played.progression.offers).toBeNull();
  });

  it('keeps Boss timers, in-flight entities, hit sets and once-per-run effects isolated from the live world', () => {
    const w = createBattleWorld({ seed: 99, stageId: 10, ascension: 3 });
    startWave(w, 20);
    const m = spawnMonster(w, 'ice_knight', 150, 250, { boss: true });
    m.vulns.push({ source: 'test', pct: 0.2, remaining: 3 });
    m.freezeT = 0.5;
    const missile = w.skills[0]!;
    missile.cdLeft = 1.23;
    missile.castCount = 5;
    w.learnSkill(getSkillDef('tornado')!)!.channeling = true;
    const projectile = w.acquireProjectile();
    projectile.hitIds.add(m.id);
    projectile.targetId = m.id;
    spawnEnemyProjectile(w, 'arrow', 180, 250, 1, 12);
    const a = w.acquireArea();
    a.kind = 'tornado';
    a.hitIds.add(m.id);
    const dc = w.acquireDelayedCast();
    dc.delayLeft = 0.2;
    w.nextEntityId();
    w.iceHitCounter = 23;
    w.killHasteCounter = 4;
    w.wallThornsCd = 0.75;
    w.emergencyNovaUsed = true;
    w.overdriveT = 12.1;
    w.stats.wallDamageByMonster = { ice_knight: 30 };
    const snap = exportRunSnapshot(w, 100);
    const restored = resume(w);
    expect(restored.wave.duration).toBe(Infinity);
    expect(restored.monsters).toEqual(w.monsters);
    expect(restored.projectiles).toEqual(w.projectiles);
    expect(restored.enemyProjectiles).toEqual(w.enemyProjectiles);
    expect(restored.areas).toEqual(w.areas);
    expect(restored.pendingCasts).toEqual(w.pendingCasts);
    expect(restored.skills[1]!.channeling).toBe(true);
    expect(restored.skills[0]!.castCount).toBe(5);
    expect(restored.emergencyNovaUsed).toBe(true);
    expect(restored.stats.wallDamageByMonster).toEqual({ ice_knight: 30 });
    expect(restored.nextEntityId()).toBe(w.nextEntityId());
    expect(exportRunSnapshot(restored, 100)).toEqual(exportRunSnapshot(w, 100));
    m.vulns.length = 0;
    a.hitIds.clear();
    const second = restoreWorldFromSnapshot(snap);
    expect(second.monsters[0]!.vulns).toHaveLength(1);
    second.monsters[0]!.vulns.pop();
    expect(restoreWorldFromSnapshot(snap).monsters[0]!.vulns).toHaveLength(1);
    expect(second.areas[0]!.hitIds.has(m.id)).toBe(true);
  });

  it('reads legacy wave-start snapshots once and drops only a malformed run from a valid player save', () => {
    const w = createBattleWorld({ seed: 5 });
    startWave(w, 7);
    w.wall.hp = 635;
    w.wall.regenPerWave = 100;
    const snapshot = exportRunSnapshot(w);
    const storage = new MemoryStorageBackend();
    const save = new SaveManager(storage);
    save.debugGrantCurrency(321, 4);
    const original = JSON.stringify(save.current);
    for (const raw of [
      { ...snapshot, version: 1, runtime: undefined },
      { version: 1, skills: [{}] },
      { ...snapshot, version: 2, runtime: {} },
    ]) {
      storage.setItem(
        SAVE_STORAGE_KEY,
        JSON.stringify({ ...JSON.parse(original), runSnapshot: raw }),
      );
      const loaded = new SaveManager(storage);
      expect(loaded.current.coins).toBe(321);
      expect(loaded.current.runestones).toBe(4);
      if ('seedState' in raw && raw.version === 1) {
        const resumed = restoreWorldFromSnapshot(loaded.getRunSnapshot()!);
        expect(resumed.wall.hp).toBe(635);
        expect(resumed.wave.current).toBe(7);
        expect(exportRunSnapshot(resumed).version).toBe(2);
      } else {
        expect(loaded.getRunSnapshot()).toBeNull();
      }
    }
  });

  it('imports permanent progress without accepting conflicting skills, invalid fusions or unknown damage labels', () => {
    const w = createBattleWorld({ seed: 15 });
    startWave(w, 4);
    w.addSkillTalent('missile', 'evo_storm');
    const snap = exportRunSnapshot(w);
    const source = new SaveManager(new MemoryStorageBackend());
    source.debugGrantCurrency(421, 10);
    const receiver = new SaveManager(new MemoryStorageBackend());
    for (const patch of [
      { skills: [{ ...snap.skills[0]!, talents: { evo_storm: 1, evo_lance: 1 } }] },
      { skills: [...snap.skills, { ...snap.skills[0]!, talents: { evo_lance: 1 } }] },
      { fusions: ['unknown'] },
      { fusions: ['superconduct'] },
      { runStats: { ...snap.runStats, damageBySkill: { unknown: 5 } } },
    ]) {
      source.saveRunSnapshot({ ...snap, ...patch } as typeof snap);
      expect(receiver.importBase64(source.exportBase64()).ok).toBe(true);
      expect(receiver.current.coins).toBe(421);
      expect(receiver.getRunSnapshot()).toBeNull();
    }
  });

  it('replaces a paused run with the imported checkpoint and clears it on reset', () => {
    const storage = new MemoryStorageBackend();
    const receiver = new SaveManager(storage);
    const old = createBattleWorld({ seed: 75 });
    old.step(1 / 60);
    old.setPaused(true);
    receiver.saveRunSnapshot(exportRunSnapshot(old));
    const source = new SaveManager(new MemoryStorageBackend());
    const w = createBattleWorld({ seed: 98 });
    w.step(1 / 60);
    source.saveRunSnapshot({ ...exportRunSnapshot(w), speed: 2 });
    expect(receiver.importBase64(source.exportBase64()).ok).toBe(true);
    expect(new SaveManager(storage).getRunSnapshot()).toMatchObject({ seed: 98, speed: 2 });
    receiver.resetAll();
    expect(new SaveManager(storage).getRunSnapshot()).toBeNull();
  });
});
