import { describe, expect, it } from 'vitest';
import { AFLAG_METEOR_IS_MINI } from '../src/sim/skills/behaviors/meteor';
import { FUSIONS } from '../src/data/fusions';
import { applyOffer, generateOffers } from '../src/sim/offers/offerGenerator';
import type { FusionId } from '../src/sim/types';
import type { World } from '../src/sim/World';
import { advance, cast, evolve, field, target } from './evolutionField';

function pickFusion(w: World, id: FusionId) {
  const card = generateOffers(w).find((o) => o.kind === 'fusion' && o.fusionId === id);
  expect(card, id).toBeDefined();
  applyOffer(w, card!);
}

function trackDamage(w: World) {
  const hits: string[] = [];
  const hooks = w.getHooks();
  const onHit = hooks.onDamageHit!;
  hooks.onDamageHit = (world, monster, event, result) => {
    if (result.hpLost > 0) hits.push(event.source);
    onHit(world, monster, event, result);
  };
  return hits;
}

const routes = [null, 0, 1] as const;
for (const fusion of FUSIONS) {
  const [main, partner] = fusion.skills;
  describe(fusion.name, () => {
    for (const first of routes) {
      for (const second of routes) {
        it(`${main} ${first ?? 'base'} + ${partner} ${second ?? 'base'} supports both pick orders`, () => {
          for (const fusionFirst of [true, false]) {
            const w = field(main, partner);
            for (const id of fusion.skills) w.addSkillTalent(id, 'amp');
            if (fusionFirst) pickFusion(w, fusion.id);
            if (first !== null) evolve(w, main, first);
            if (second !== null) evolve(w, partner, second);
            if (!fusionFirst) pickFusion(w, fusion.id);

            const hits = trackDamage(w);
            let clusterBombs = 0;
            w.events.on('explosion', (event) => {
              if (event.skillId === 'grenade' && event.r === 65) clusterBombs++;
            });
            target(w);
            if (fusion.id === 'superconduct') {
              cast(w, 'ice');
              advance(w, 0.5);
              cast(w, 'thunder');
              target(w, 380, 500);
            } else {
              for (const x of [210, 255, 345, 390]) target(w, x, 500);
              cast(w, main);
            }
            const primaryMeteors = w.areas.filter(
              (a) => a.kind === 'meteor_fall' && !(a.flags & AFLAG_METEOR_IS_MINI),
            ).length;
            advance(w, 0.35);
            if (fusion.id === 'flame_tornado') {
              expect(w.monsters.some((m) => m.burnT > 0)).toBe(true);
              expect(hits).not.toContain('fusion.flame_tornado');
            }
            if (fusion.id === 'frost_thunder') {
              expect(w.areas.filter((a) => a.kind === 'chain_arc')).toHaveLength(3);
            }
            advance(w, 1.05);
            expect(hits).toContain('fusion.' + fusion.id);
            if (fusion.id === 'cluster_meteor') {
              expect(primaryMeteors).toBeGreaterThan(0);
              expect(clusterBombs).toBe(primaryMeteors * 4);
            }
            if (fusion.id === 'blazing_log') {
              expect(w.areas.some((a) => a.skillId === 'log' && a.kind === 'fire_zone')).toBe(true);
            }
          }
        });
      }
    }
  });
}

it('极寒雷狱 caps each expanding nova at three chains across multiple frames, then resets', () => {
  const w = field('nova', 'chain');
  w.addSkillTalent('nova', 'amp');
  w.addSkillTalent('chain', 'amp');
  pickFusion(w, 'frost_thunder');
  for (const x of [154, 198, 240, 275, 335, 390]) target(w, x, 420);
  for (let i = 0; i < 2; i++) {
    cast(w, 'nova');
    advance(w, 0.3);
    expect(w.areas.find((a) => a.kind === 'nova_ring')!.hitIds.size).toBe(6);
    expect(w.areas.filter((a) => a.kind === 'chain_arc')).toHaveLength(3);
    advance(w, 0.7);
  }
});

it.each(routes)('fireball route %s can power both fire fusions in one battle', (route) => {
  const w = field('fireball', 'tornado', 'log');
  w.addSkillTalent('fireball', 'amp');
  w.addSkillTalent('tornado', 'amp');
  pickFusion(w, 'flame_tornado');
  if (route !== null) evolve(w, 'fireball', route);
  w.addSkillTalent('log', 'amp');
  pickFusion(w, 'blazing_log');
  const hits = trackDamage(w);
  for (const x of [210, 255, 300, 345, 390]) target(w, x, 500);
  cast(w, 'tornado');
  cast(w, 'log');
  cast(w, 'fireball');
  advance(w, 1.4);
  expect(hits).toContain('fusion.blazing_log');
  expect(hits).toContain('fusion.flame_tornado');
  expect(w.stats.damageBySkill.fireball).toBeGreaterThan(0);
});

it('six existing fireball zones do not consume the blazing log zone cap', () => {
  const w = field('fireball', 'log');
  w.addSkillTalent('fireball', 'amp');
  w.addSkillTalent('log', 'amp');
  pickFusion(w, 'blazing_log');
  evolve(w, 'fireball', 1);
  evolve(w, 'log', 1);
  for (let i = 0; i < 9; i++) target(w, 90 + i * 45, 550);
  for (let i = 0; i < 6; i++) cast(w, 'fireball');
  advance(w, 1);
  cast(w, 'log');
  advance(w, 1.3);
  const zones = w.areas.filter((a) => a.kind === 'fire_zone');
  expect(zones.filter((a) => a.skillId === 'log')).toHaveLength(6);
  expect(zones.filter((a) => a.skillId === 'fireball')).toHaveLength(6);
});
