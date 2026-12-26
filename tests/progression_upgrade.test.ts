import { describe, it, expect } from 'vitest';
import { BATTLE_EVENTS } from '../src/data/battleEvents';
import { evolutionPaths } from '../src/data/evolutions';
import { ALL_SKILLS, SKILL_DEFS } from '../src/data/skills';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { generateOffers, meetsRequires } from '../src/sim/offers/offerGenerator';
import { updateProgressionSystem } from '../src/sim/systems/progressionSystem';
import { updateMonsterAISystem } from '../src/sim/systems/monsterAISystem';
import { applyDamage } from '../src/sim/systems/damageSystem';
import { spawnMonster } from '../src/sim/systems/spawnSystem';
import { spawnEnemyProjectile, updateWallSystem } from '../src/sim/systems/wallSystem';
import { startWave } from '../src/sim/systems/waveSystem';
import { cardHint, fusionHints, prerequisites, routeHint } from '../src/ui/routeGuide';

describe('Player-facing evolution requirements and choices', () => {
  for (const def of ALL_SKILLS) {
    for (const route of [0, 1] as const) {
      it(def.id + ' uses one Lv4 entrance and keeps only route ' + route, () => {
        const w = createBattleWorld({ bare: true, meta: { spellbook: { [def.id]: 3 } } });
        const skill = w.learnSkill(def)!;
        const paths = evolutionPaths(def);
        expect(paths).toHaveLength(2);
        expect(paths[0]!.requires).toEqual(paths[1]!.requires);
        expect(routeHint(w, skill)).toContain('Lv.4');
        for (const t of prerequisites(def)) {
          expect(t.tier).toBeLessThanOrEqual(4);
          expect(meetsRequires(w, def.id, t.requires)).toBe(true);
          expect(w.addSkillTalent(def.id, t.id)).toBe(true);
        }
        expect(generateOffers(w).some((o) => o.isEvolution)).toBe(false);
        w.spellbookLevel.set(def.id, 4);
        expect(routeHint(w, skill)).toContain('条件已齐');
        w.progression.pendingPicks = 5;
        w.openOffers();
        const cards = w.progression.offers!;
        expect(cards.filter((o) => o.isEvolution)).toHaveLength(1);
        const idx = cards.findIndex((o) => o.isEvolution);
        w.progression.previewIndex = idx;
        expect(w.reroll()).toBe(false);
        expect(w.progression.pendingPicks).toBe(5);
        expect(w.chooseOffer(idx, route)).toBe(true);
        expect(w.progression.pendingPicks).toBe(4);
        expect(w.progression.previewIndex).toBe(-1);
        expect(skill.hasTalent(paths[route]!.id)).toBe(true);
        expect(routeHint(w, skill)).toContain(paths[route]!.name);
        expect(w.addSkillTalent(def.id, paths[1 - route]!.id)).toBe(false);
        for (let i = 0; i < 15; i++) {
          expect(generateOffers(w).some((o) => o.isEvolution)).toBe(false);
        }
      });
    }
  }

  it('offers an unlocked anti-air option after a ground-only opening, without forcing the pick', () => {
    for (const id of ['fire_starter', 'log_starter'] as const) {
      const w = createBattleWorld({
        seed: 21,
        stageId: 4,
        meta: { gems: [id], spellbook: { log: 1, fireball: 1, ice: 1 } },
      });
      for (let i = 0; i < 20; i++) {
        const offers = generateOffers(w);
        expect(offers).toHaveLength(3);
        expect(
          offers.some(
            (o) => o.kind === 'learn' && o.skillId === 'ice' && cardHint(w, o) === '补齐对空',
          ),
        ).toBe(true);
        expect(w.skills).toHaveLength(1);
      }
    }
  });

  it('shows the real next action for unlocked, locked and ready fusions', () => {
    const w = createBattleWorld({
      stageId: 2,
      meta: { spellbook: { missile: 4, fireball: 1, log: 1 } },
    });
    const s = w.learnSkill(SKILL_DEFS.fireball)!;
    const hints = fusionHints(w, s);
    expect(hints[0]).toContain('通关第 2 关');
    expect(hints[1]).toContain('学习滚木');
    const cards = Array.from({ length: 20 }, () => generateOffers(w)).flat();
    expect(cards.some((o) => cardHint(w, o) === '进化前置')).toBe(true);
    expect(cards.some((o) => cardHint(w, o).includes('可与火球术融合'))).toBe(true);
    w.learnSkill(SKILL_DEFS.log);
    w.addSkillTalent('log', 'amp');
    w.addSkillTalent('fireball', 'amp');
    expect(fusionHints(w, s)[1]).toContain('等待融合卡');
    w.unlockFusion('blazing_log');
    expect(fusionHints(w, s)).toHaveLength(1);
  });
});

describe('Battle events', () => {
  it('exempts the tutorial, waits for level-up cards, and never spends an offer roll', () => {
    for (const stageId of [1, 2, 0]) {
      const w = createBattleWorld({ stageId, endless: stageId === 0, seed: 31 });
      const initial = w.rng.offer.getState();
      let first = '';
      for (const wave of stageId === 0 ? [7, 17] : [7, 14]) {
        startWave(w, wave);
        w.wave.elapsed = 2;
        w.progression.pendingPicks = 1;
        w.progression.levelUpDelayT = 0.1;
        updateProgressionSystem(w, 1 / 60);
        expect(w.progression.offers).toBeNull();
        w.progression.pendingPicks = 0;
        updateProgressionSystem(w, 1 / 60);
        if (stageId === 1) {
          expect(w.state).toBe('playing');
          continue;
        }
        const cards = w.progression.offers!;
        expect(cards).toHaveLength(2);
        expect(cards[0]!.ribbon).not.toBe(first);
        first = cards[0]!.ribbon;
        expect(w.reroll()).toBe(false);
        expect(w.chooseOffer(0)).toBe(true);
        updateProgressionSystem(w, 1 / 60);
        expect(w.state).toBe('playing');
        expect(w.rng.offer.getState()).toBe(initial);
      }
    }
  });

  it('gives a useful alternative if a defensive event would be entirely wasted', () => {
    for (const pair of BATTLE_EVENTS.slice(0, 2)) {
      const w = createBattleWorld({ stageId: 2 });
      w.state = 'choosing';
      w.wall.shield = w.wall.max;
      const p = w.progression;
      const before = p.rerolls;
      p.offers = pair;
      w.chooseOffer(pair.findIndex((o) => o.eventId === 'ward' || o.eventId === 'repair'));
      expect(p.rerolls).toBe(before + 1);
      expect(w.wall.shield).toBe(w.wall.max);
    }
  });
  for (const pair of BATTLE_EVENTS) {
    for (const [index, card] of pair.entries()) {
      it('resolves ' + card.eventId + ' once and leaves the upgrade queue intact', () => {
        const w = createBattleWorld({ stageId: 2 });
        w.state = 'choosing';
        const p = w.progression;
        p.offers = pair;
        const before = p.rerolls;
        w.wall.hp = w.wall.max - 1;
        w.skills[0]!.cdLeft = 10;
        expect(w.chooseOffer(index)).toBe(true);
        expect(p.pendingPicks).toBe(card.eventId === 'insight' ? 1 : 0);
        expect(w.wall.shield).toBe(
          card.eventId === 'ward' ? 200 : card.eventId === 'repair' ? 199 : 0,
        );
        expect(w.player.globalDmgPct).toBe(card.eventId === 'study' ? 0.08 : 0);
        expect(p.rerolls).toBe(before + (card.eventId === 'focus' ? 2 : 0));
        if (card.eventId === 'overload') {
          expect(w.overdriveT).toBe(20);
          expect(w.skills[0]!.cdLeft).toBe(0);
        }
        if (card.eventId === 'insight') {
          expect(w.state).toBe('choosing');
          expect(p.offers).toHaveLength(3);
          expect(w.chooseOffer(0)).toBe(true);
        }
        expect(w.state).toBe('playing');
        expect(w.chooseOffer(index)).toBe(false);
      });
    }
  }
});

describe('End-of-run accounting', () => {
  it('counts damage to hp and shields and discards overkill on both sides', () => {
    const w = createBattleWorld();
    const m = spawnMonster(w, 'slime', 200, 300);
    m.hp = 13;
    m.shield = 7;
    applyDamage(w, m, {
      skillId: 'missile',
      source: 'missile',
      delivery: 'instant',
      element: 'arcane',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 1000,
    });
    expect(w.stats.damageBySkill.missile).toBe(20);
    w.wall.shield = 25;
    w.wall.hp = 30;
    spawnEnemyProjectile(w, 'arrow', 100, 200, 0.3, 35, 'archer');
    updateWallSystem(w, 0.3);
    const bomber = spawnMonster(w, 'bomber', 100, 300);
    bomber.atWall = true;
    updateWallSystem(w, 0.1);
    expect(w.stats.wallDamageByMonster).toEqual({ archer: 10, bomber: 20 });
    expect(w.stats.damageTaken).toBe(30);
  });

  it('never subtracts a lethal hit from the damage chart when fusion splash revisits its source', () => {
    const w = createBattleWorld();
    w.unlockFusion('superconduct');
    w.player.critRate = 0;
    const m = spawnMonster(w, 'slime', 200, 300);
    m.hp = 10;
    m.slowT = 1;
    const nearby = spawnMonster(w, 'slime', 240, 300);
    w.monsterGrid.rebuild(w.monsters);
    applyDamage(w, m, {
      skillId: 'thunder',
      source: 'thunder',
      element: 'lightning',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 2,
    });
    expect(nearby.hp).toBeLessThan(nearby.maxHp);
    expect(w.stats.damageBySkill.thunder).toBe(10 + nearby.maxHp - nearby.hp);
    expect(w.stats.kills).toBe(1);
  });

  it.each([
    [0, 115],
    [2, 132],
  ])(
    'attributes acid to the boss after recycling an arrow at ascension %i',
    (ascension, damage) => {
      const w = createBattleWorld({ stageId: 2, ascension });
      spawnEnemyProjectile(w, 'arrow', 100, 200, 0.15, 1, 'archer');
      w.step(0.2);
      const boss = spawnMonster(w, 'demon_slime', 200, w.layout.WALL_Y - 130);
      boss.bossTimers.fill(0);
      updateMonsterAISystem(w, 0.01);
      updateWallSystem(w, 0.56);
      expect(w.stats.wallDamageByMonster).toEqual({ archer: 1, demon_slime: damage });
    },
  );

  it('honors the extra Ascension IX elite in scripted stage 1 groups', () => {
    const w = createBattleWorld({ stageId: 1, ascension: 9 });
    for (const wave of [5, 10, 15]) {
      startWave(w, wave);
      expect(w.wave.queue.filter((m) => m.elite)).toHaveLength(wave === 10 ? 3 : 2);
    }
  });

  it('victory closes the tick before an incoming shot or a pending pick can overwrite it', () => {
    const w = createBattleWorld();
    startWave(w, 20);
    w.wave.bossSpawnedCount = w.wave.bossExpected;
    w.wave.bossSpawned = true;
    w.progression.pendingPicks = 1;
    spawnEnemyProjectile(w, 'arrow', 100, 300, 0.15, 2000, 'archer');
    let ended = 0;
    w.events.on('runEnd', () => ended++);
    w.step(0.2);
    expect(w.state).toBe('won');
    expect(ended).toBe(1);
    expect(w.progression.offers).toBeNull();
  });
});
