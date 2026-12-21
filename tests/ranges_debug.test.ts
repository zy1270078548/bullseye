import { describe, expect, it } from 'vitest';
import { getSkillEffectiveRange, SKILL_RANGES } from '../src/data/skillRanges';
import { ALL_SKILLS, getSkillDef } from '../src/data/skills';
import { cheatEquipEvolvedSkill, cheatStressTest } from '../src/debug/cheats';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { castGrenade } from '../src/sim/skills/behaviors/grenade';
import { castLog } from '../src/sim/skills/behaviors/log';
import { castMissile } from '../src/sim/skills/behaviors/missile';
import { applyDamage } from '../src/sim/systems/damageSystem';
import { spawnMonster } from '../src/sim/systems/spawnSystem';

describe('Skill Attack Ranges & Debug Cheats (Monster God Mode, Solo Evolution, Zero-XP Stress Test)', () => {
  it('defines attack ranges for all 13 skills with clear tiers and >= 200px floor', () => {
    for (const def of ALL_SKILLS) {
      const rDef = SKILL_RANGES[def.id];
      expect(rDef).toBeDefined();
      expect(rDef.minRange).toBeGreaterThanOrEqual(200);
      expect(rDef.baseRange).toBeGreaterThanOrEqual(rDef.minRange);
    }
    expect(SKILL_RANGES.missile.baseRange).toBeGreaterThan(SKILL_RANGES.meteor.baseRange);
    expect(SKILL_RANGES.meteor.baseRange).toBeGreaterThan(SKILL_RANGES.log.baseRange);

    // Nova matches Thunder's mid-long defense range (~580) while radius talent expands crystal burst AoE
    const w = createBattleWorld({ seed: 1, bare: true });
    const nova = w.learnSkill(getSkillDef('nova')!)!;
    expect(getSkillEffectiveRange(nova)).toBe(SKILL_RANGES.nova.baseRange);
    expect(Math.abs(SKILL_RANGES.nova.baseRange - SKILL_RANGES.thunder.baseRange)).toBeLessThanOrEqual(40);
    const baseRadius = nova.stats.radius;
    w.addSkillTalent('nova', 'range');
    expect(nova.stats.radius).toBeGreaterThan(baseRadius);
  });

  it('enforces per-skill attack range when acquiring targets', () => {
    const w = createBattleWorld(
      { seed: 7, bare: true },
      { updateWave: undefined, updateSpawn: undefined, updateSkills: undefined },
    );
    const missile = w.learnSkill(getSkillDef('missile')!)!;
    const grenade = w.learnSkill(getSkillDef('grenade')!)!;
    const log = w.learnSkill(getSkillDef('log')!)!;

    // Far monster (620px from wall): missile (740) can hit, grenade (450) & log (360) cannot
    const farY = w.layout.WALL_Y - 620;
    const m = spawnMonster(w, 'golem', 270, farY);
    expect(castMissile(w, missile)).toBe(true);
    expect(castGrenade(w, grenade)).toBe(false);
    expect(castLog(w, log)).toBe(false);

    // Mid-near monster (400px from wall): grenade (450) can hit, log (360) still cannot
    m.y = w.layout.WALL_Y - 400;
    expect(castGrenade(w, grenade)).toBe(true);
    expect(castLog(w, log)).toBe(false);

    // Near-wall monster (300px from wall): log (360) now triggers!
    m.y = w.layout.WALL_Y - 300;
    expect(castLog(w, log)).toBe(true);
  });

  it('monsterGodMode preserves hits/damage numbers while keeping monsters alive at >= 1 HP', () => {
    const w = createBattleWorld(
      { seed: 12, bare: true, meta: { gemEntries: [{ id: 'executioner', rarity: 'legendary' }] } },
      { updateWave: undefined, updateSpawn: undefined, updateSkills: undefined },
    );
    w.player.critRate = 1.0;
    w.setMonsterGodMode(true);

    let hitEvents = 0;
    w.events.on('hit', () => hitEvents++);

    const m = spawnMonster(w, 'slime', 270, 400, { hpOverride: 50 });
    for (let i = 0; i < 20; i++) {
      const res = applyDamage(w, m, {
        skillId: 'missile',
        source: 'test',
        element: 'arcane',
        delivery: 'instant',
        canHitAir: true,
        isDot: false,
        isPrimary: true,
        coef: 100,
      });
      expect(res.hit).toBe(true);
      expect(res.killed).toBe(false);
    }
    expect(hitEvents).toBe(20);
    expect(m.alive).toBe(true);
    expect(m.hp).toBe(1);
  });

  it('cheatStressTest spawns zero-XP monsters and never triggers level-up choice popups', () => {
    const w = createBattleWorld({ seed: 99, stageId: 1 });
    cheatStressTest(w);
    expect(w.monsters.length).toBeGreaterThanOrEqual(300);
    expect(w.progression.pendingPicks).toBe(0);
    for (const m of w.monsters) {
      expect(m.xp).toBe(0);
    }

    // Run 3 seconds of full 5-evolved-skill carnage -> should NEVER enter 'choosing' state
    for (let i = 0; i < 180; i++) {
      w.step(1 / 60);
      expect(w.state).toBe('playing');
    }
    expect(w.progression.pendingPicks).toBe(0);
  });

  it('cheatEquipEvolvedSkill cleanly equips and evolves every single one of the 13 skills', () => {
    for (const def of ALL_SKILLS) {
      const w = createBattleWorld({ seed: 5, bare: true });
      const ok = cheatEquipEvolvedSkill(w, def.id, true);
      expect(ok).toBe(true);
      const inst = w.getSkill(def.id);
      expect(inst).toBeDefined();
      expect(inst!.cdLeft).toBe(0);
      const hasEvoDef = def.talents.some((t) => t.kind === 'evolution');
      if (hasEvoDef) {
        expect(inst!.evolved).toBe(true);
      } else {
        expect(inst!.totalTalents).toBeGreaterThan(0);
      }
    }
  });
});
