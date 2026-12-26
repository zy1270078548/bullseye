import { expect } from 'vitest';
import { evolutionPaths } from '../src/data/evolutions';
import { getSkillDef } from '../src/data/skills';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { applyOffer, generateOffers } from '../src/sim/offers/offerGenerator';
import { castSkillBehavior } from '../src/sim/skills/behaviors';
import { spawnMonster } from '../src/sim/systems/spawnSystem';
import type { SkillId } from '../src/sim/types';
import type { World } from '../src/sim/World';

export function field(...skills: SkillId[]) {
  const w = createBattleWorld(
    { bare: true, seed: 5, devUnlockAll: true },
    { updateWave: undefined },
  );
  w.suppressOffers = true;
  w.player.critRate = 0;
  for (const id of skills) w.learnSkill(getSkillDef(id)!, 99);
  return w;
}

// Learn only the route's prerequisite tree. Pick the evolution from the real shared card.
export function evolve(w: World, id: SkillId, route: 0 | 1) {
  const skill = w.getSkill(id)!;
  const path = evolutionPaths(skill.def)[route]!;
  function learnPrereqs(talentId: string) {
    const t = skill.def.talents.find((t) => t.id === talentId)!;
    for (const key of t.requires?.talents ?? []) {
      if (skill.hasTalent(key)) continue;
      learnPrereqs(key);
      w.addSkillTalent(id, key);
    }
  }
  learnPrereqs(path.id);
  const card = generateOffers(w).find(
    (o) => o.kind === 'talent' && o.skillId === id && o.isEvolution,
  );
  expect(card, id).toBeDefined();
  applyOffer(w, card!, route);
  expect(skill.hasTalent(path.id)).toBe(true);
}

export function target(w: World, x = 300, y = 500, hp = 50000, flying = false) {
  const m = spawnMonster(w, flying ? 'bat' : 'slime', x, y, { hpOverride: hp });
  m.baseSpeed = 0;
  w.monsterGrid.rebuild(w.monsters);
  return m;
}

export function cast(w: World, id: SkillId = w.skills[0]!.id) {
  expect(castSkillBehavior(w, w.getSkill(id)!), id).toBe(true);
}

export function advance(w: World, seconds: number) {
  for (let i = 0; i < Math.round(seconds * 60); i++) w.step(1 / 60);
}
