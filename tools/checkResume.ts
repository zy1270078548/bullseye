import { ALL_SKILLS } from '../src/data/skills';
import { META_TALENTS, SPELLBOOK_MAX_LEVEL } from '../src/data/upgrades';
import { MemoryStorageBackend, SaveManager } from '../src/meta/save';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { exportRunSnapshot, restoreWorldFromSnapshot } from '../src/sim/snapshot';
import type { GemId, SkillId, WorldMetaLoadout } from '../src/sim/types';
import type { World } from '../src/sim/World';

// Keep this stress run independent of the balancing tool's default loadouts.
const gems: GemId[] = [
  'opening_draft',
  'scholar_eye',
  'lucky_reroll',
  'crate_magnet',
  'executioner',
  'cooldown_core',
];
const meta: WorldMetaLoadout = {
  spellbook: Object.fromEntries(ALL_SKILLS.map((s) => [s.id, SPELLBOOK_MAX_LEVEL])),
  talents: Object.fromEntries(META_TALENTS.map((t) => [t.id, t.maxLevel])),
  gemEntries: gems.map((id) => ({ id, rarity: 'legendary' })),
};
const counts = { runs: 0, steps: 0, resumes: 0, choices: 0, events: 0, previews: 0 };
const evolved = new Set<SkillId>();

function resume(w: World): World {
  const storage = new MemoryStorageBackend();
  new SaveManager(storage).saveRunSnapshot(exportRunSnapshot(w));
  const snap = new SaveManager(storage).getRunSnapshot();
  if (!snap)
    throw Error(`Checkpoint rejected at stage ${w.stage.id}, seed ${w.seed}, tick ${w.tick}`);
  counts.resumes++;
  return restoreWorldFromSnapshot(snap);
}

for (const seed of [9, 247, 42633, 2]) {
  for (const stageId of [1, 5, 10, 15, 18, 24, 30, 0]) {
    const options = {
      stageId,
      seed,
      endless: stageId === 0,
      meta: stageId === 1 ? undefined : meta,
      ascension: seed === 247 && stageId > 1 ? 10 : 0,
    };
    const control = createBattleWorld(options);
    let test = createBattleWorld(options);
    let lastResume = 0;
    counts.runs++;
    for (let i = 0; i < (options.endless ? 90000 : 54000); i++) {
      if (control.state === 'choosing') {
        const offers = control.progression.offers!;
        let index = offers.findIndex((o) => o.kind === 'talent' && o.isEvolution);
        if (index >= 0) {
          control.progression.previewIndex = test.progression.previewIndex = index;
          test = resume(test);
          counts.previews++;
        } else if (offers[0]!.kind === 'event') {
          counts.events++;
          index = seed % 2;
        } else {
          index = seed === 9 ? 0 : (i * 214013 + seed) % offers.length;
        }
        if (JSON.stringify(control.progression) !== JSON.stringify(test.progression)) {
          throw Error(`Offers diverged at stage ${stageId}, seed ${seed}, tick ${control.tick}`);
        }
        const route = seed === 9 || i % 2 ? 1 : 0;
        control.chooseOffer(index, route);
        test.chooseOffer(index, route);
        counts.choices++;
      } else if (control.state === 'playing') {
        control.step(1 / 60);
        test.step(1 / 60);
        counts.steps++;
      } else break;

      if (
        (control.tick !== lastResume && control.tick % 730 === 0) ||
        control.state === 'choosing'
      ) {
        test = resume(test);
        lastResume = control.tick;
      }
      if (control.computeStateHash() !== test.computeStateHash() || control.state !== test.state) {
        throw Error(
          `Diverged at stage ${stageId}, seed ${seed}, tick ${control.tick}, last resume ${lastResume}`,
        );
      }
    }
    if (JSON.stringify(control.stats) !== JSON.stringify(test.stats)) {
      throw Error(`Stats diverged at stage ${stageId}, seed ${seed}, tick ${control.tick}`);
    }
    for (const s of control.skills) if (s.evolved) evolved.add(s.id);
    console.log({
      stageId,
      seed,
      wave: control.wave.current,
      state: control.state,
      kills: control.stats.kills,
    });
  }
}
console.log('Resume checks passed', { ...counts, evolvedSkills: evolved.size });
