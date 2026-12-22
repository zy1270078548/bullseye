import { describe, expect, it } from 'vitest';
import { getSkillEffectiveRange, SKILL_RANGES } from '../src/data/skillRanges';
import { ALL_SKILLS, getSkillDef } from '../src/data/skills';
import { cheatEquipEvolvedSkill, cheatStressTest } from '../src/debug/cheats';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { castGrenade } from '../src/sim/skills/behaviors/grenade';
import { castHurricane } from '../src/sim/skills/behaviors/hurricane';
import { castLog } from '../src/sim/skills/behaviors/log';
import { castMissile } from '../src/sim/skills/behaviors/missile';
import { castTornado } from '../src/sim/skills/behaviors/tornado';
import {
  findDensestColumnX,
  findDensestPoint,
  pickThreatWeightedMonster,
} from '../src/sim/skills/targeting';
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

  it('cheatEquipEvolvedSkill cleanly equips and evolves every single one of the 14 skills', () => {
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

  it('prioritizes wall-chewing monsters over large distant clusters (10 far mobs) across AoE, column, random, hurricane, log, missile, and tornado', () => {
    const w = createBattleWorld(
      { seed: 21, bare: true },
      { updateWave: undefined, updateSpawn: undefined, updateSkills: undefined },
    );
    w.player.critRate = 0;

    // 1 lone monster inside wall redline on the left vs 10 tightly stacked distant monsters on the right
    const wallBiter = spawnMonster(w, 'slime', 110, w.layout.WALL_Y - 6, { hpOverride: 5000 });
    wallBiter.baseSpeed = 0;
    wallBiter.atWall = true;
    for (let i = 0; i < 10; i++) {
      const far = spawnMonster(w, 'slime', 420 + (i % 3) * 14, w.layout.WALL_Y - 400 + Math.floor(i / 3) * 14, {
        hpOverride: 5000,
      });
      far.baseSpeed = 0;
    }
    w.monsterGrid.rebuild(w.monsters);

    // 1. Densest point, column, AND weighted random (Thunder/Chain) MUST lock onto the redline wall-biter even vs 10 distant mobs!
    const pt = findDensestPoint(w, false, 560);
    expect(pt).not.toBeNull();
    expect(Math.abs(pt!.x - 110)).toBeLessThan(30);
    expect(pt!.y).toBeGreaterThan(w.layout.WALL_Y - 40);

    const colX = findDensestColumnX(w, true, 60, 560);
    expect(colX).not.toBeNull();
    expect(Math.abs(colX! - 110)).toBeLessThan(35);

    for (let k = 0; k < 20; k++) {
      expect(pickThreatWeightedMonster(w, w.monsters)?.id).toBe(wallBiter.id);
    }

    // 2. Hurricane ray aims at and hits the wall biter
    const hur = w.learnSkill(getSkillDef('hurricane')!, 0)!;
    expect(castHurricane(w, hur)).toBe(true);
    for (let i = 0; i < 60; i++) w.step(1 / 60);
    expect(wallBiter.hp).toBeLessThan(5000);

    // 3. Log emerges from wall base and hits tiny monsters flush against the wall (r=12, y=WALL_Y-4)
    const wLog = createBattleWorld(
      { seed: 22, bare: true },
      { updateWave: undefined, updateSpawn: undefined, updateSkills: undefined },
    );
    const tiny = spawnMonster(wLog, 'slime', 200, wLog.layout.WALL_Y - 4, { hpOverride: 1000 });
    tiny.baseSpeed = 0;
    tiny.r = 12;
    wLog.monsterGrid.rebuild(wLog.monsters);
    const logInst = wLog.learnSkill(getSkillDef('log')!, 0)!;
    expect(castLog(wLog, logInst)).toBe(true);
    for (let i = 0; i < 20; i++) wLog.step(1 / 60);
    expect(tiny.hp).toBeLessThan(1000);

    // 4. Arcane Missile reliably hits a far-left corner wall-chewing monster without overshooting
    const wMis = createBattleWorld(
      { seed: 23, bare: true },
      { updateWave: undefined, updateSpawn: undefined, updateSkills: undefined },
    );
    const corner = spawnMonster(wMis, 'slime', 45, wMis.layout.WALL_Y - 6, { hpOverride: 1000 });
    corner.baseSpeed = 0;
    wMis.monsterGrid.rebuild(wMis.monsters);
    const misInst = wMis.learnSkill(getSkillDef('missile')!, 0)!;
    expect(castMissile(wMis, misInst)).toBe(true);
    for (let i = 0; i < 45; i++) wMis.step(1 / 60);
    expect(corner.hp).toBeLessThan(1000);

    // 5. Tornado lingers near the wall and cuts a pull-immune Boss for >= 4 ticks in 1.2s
    const wTor = createBattleWorld(
      { seed: 24, bare: true },
      { updateWave: undefined, updateSpawn: undefined, updateSkills: undefined },
    );
    wTor.player.critRate = 0;
    const boss = spawnMonster(wTor, 'slime', 270, wTor.layout.WALL_Y - 12, { hpOverride: 50000 });
    boss.rank = 'boss';
    boss.baseSpeed = 0;
    wTor.monsterGrid.rebuild(wTor.monsters);
    const torInst = wTor.learnSkill(getSkillDef('tornado')!, 0)!;
    expect(castTornado(wTor, torInst)).toBe(true);
    for (let i = 0; i < 72; i++) wTor.step(1 / 60);
    // At least 4 ticks * 21 dmg = 84 dmg on wall-chewing Boss
    expect(50000 - boss.hp).toBeGreaterThanOrEqual(84);
  });
});
