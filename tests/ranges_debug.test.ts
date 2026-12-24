import { describe, expect, it } from 'vitest';
import { getSkillEffectiveRange, SKILL_RANGES } from '../src/data/skillRanges';
import { ALL_SKILLS, getSkillDef } from '../src/data/skills';
import { cheatEquipEvolvedSkill, cheatStressTest } from '../src/debug/cheats';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { castFireball } from '../src/sim/skills/behaviors/fireball';
import { castGrenade } from '../src/sim/skills/behaviors/grenade';
import { castHurricane } from '../src/sim/skills/behaviors/hurricane';
import { castLog } from '../src/sim/skills/behaviors/log';
import { castMeteor } from '../src/sim/skills/behaviors/meteor';
import { castMissile } from '../src/sim/skills/behaviors/missile';
import { castTornado } from '../src/sim/skills/behaviors/tornado';
import {
  findDensestColumnX,
  findDensestPoint,
  isWallRedlineThreat,
  pickThreatWeightedMonster,
  threatWeight,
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

  it('prevents ranged atWall hijack, empty-air centroids, rigid-bin splits, and moving-target misses', () => {
    // 1. Ranged archer stopped at 260px with atWall=true MUST NOT hijack targeting from a closer slime at 140px
    const wRanged = createBattleWorld(
      { seed: 31, bare: true },
      { updateWave: undefined, updateSpawn: undefined, updateSkills: undefined },
    );
    const archer = spawnMonster(wRanged, 'archer', 400, wRanged.layout.WALL_Y - 260, { hpOverride: 5000 });
    archer.atWall = true;
    archer.baseSpeed = 0;
    const closerSlime = spawnMonster(wRanged, 'slime', 140, wRanged.layout.WALL_Y - 140, { hpOverride: 5000 });
    closerSlime.baseSpeed = 0;
    wRanged.monsterGrid.rebuild(wRanged.monsters);

    expect(isWallRedlineThreat(wRanged, archer)).toBe(false);
    expect(threatWeight(wRanged, closerSlime)).toBeGreaterThan(threatWeight(wRanged, archer));
    const ptRanged = findDensestPoint(wRanged, false, 560, 60, true);
    expect(ptRanged?.anchor.id).toBe(closerSlime.id);
    const colRanged = findDensestColumnX(wRanged, false, 60, 560);
    expect(colRanged).toBeCloseTo(140, 1);

    // 2. Fireball MUST NOT aim into empty air midpoint between 2 monsters 110px apart
    const wAir = createBattleWorld(
      { seed: 32, bare: true },
      { updateWave: undefined, updateSpawn: undefined, updateSkills: undefined },
    );
    wAir.player.critRate = 0;
    const mA = spawnMonster(wAir, 'slime', 120, wAir.layout.WALL_Y - 220, { hpOverride: 5000 });
    const mB = spawnMonster(wAir, 'slime', 230, wAir.layout.WALL_Y - 220, { hpOverride: 5000 });
    mA.baseSpeed = 0;
    mB.baseSpeed = 0;
    wAir.monsterGrid.rebuild(wAir.monsters);
    const fb = wAir.learnSkill(getSkillDef('fireball')!, 0)!;
    expect(castFireball(wAir, fb)).toBe(true);
    for (let i = 0; i < 60; i++) wAir.step(1 / 60);
    // Must land a FULL direct (120) + explosion (85) = 205 hit on a real monster (not empty midpoint 175!)
    expect(Math.min(mA.hp, mB.hp)).toBe(5000 - 205);

    // 3. Narrow Pulse column (26px) never splits two monsters standing 4px apart across a bin boundary
    const wCol = createBattleWorld(
      { seed: 33, bare: true },
      { updateWave: undefined, updateSpawn: undefined, updateSkills: undefined },
    );
    const pair1 = spawnMonster(wCol, 'slime', 100, wCol.layout.WALL_Y - 300, { hpOverride: 5000 });
    const pair2 = spawnMonster(wCol, 'slime', 104, wCol.layout.WALL_Y - 300, { hpOverride: 5000 });
    const lone = spawnMonster(wCol, 'slime', 300, wCol.layout.WALL_Y - 260, { hpOverride: 5000 });
    pair1.baseSpeed = 0;
    pair2.baseSpeed = 0;
    lone.baseSpeed = 0;
    wCol.monsterGrid.rebuild(wCol.monsters);
    const pulseX = findDensestColumnX(wCol, true, 26, 560);
    expect(pulseX).not.toBeNull();
    expect(Math.abs(pulseX! - 102)).toBeLessThanOrEqual(4);

    // 4. Grenade & Meteor predictive lead hits fast-moving bombers instead of landing behind them
    const wLead = createBattleWorld(
      { seed: 34, bare: true },
      { updateWave: undefined, updateSpawn: undefined, updateSkills: undefined },
    );
    wLead.player.critRate = 0;
    const runner = spawnMonster(wLead, 'bomber', 270, wLead.layout.WALL_Y - 300, { hpOverride: 5000 });
    wLead.monsterGrid.rebuild(wLead.monsters);
    const gren = wLead.learnSkill(getSkillDef('grenade')!, 0)!;
    const met = wLead.learnSkill(getSkillDef('meteor')!, 0)!;
    expect(castGrenade(wLead, gren)).toBe(true);
    expect(castMeteor(wLead, met)).toBe(true);
    for (let i = 0; i < 60; i++) wLead.step(1 / 60);
    // Both grenade (185) and meteor (300) must connect on the sprinting bomber!
    expect(5000 - runner.hp).toBeGreaterThanOrEqual(485);
  });

  it('roams both normal and evolved tornadoes across multiple spread-out packs instead of parking on one target or camping SPAWN_Y', () => {
    for (const evolved of [false, true]) {
      const w = createBattleWorld(
        { seed: evolved ? 45 : 44, bare: true },
        { updateWave: undefined, updateSpawn: undefined, updateSkills: undefined },
      );
      w.player.critRate = 0;
      const torInst = w.learnSkill(getSkillDef('tornado')!, 0)!;
      if (evolved) {
        torInst.addTalent('double');
        torInst.addTalent('size');
        torInst.addTalent('haste');
        torInst.addTalent('evo_super');
        w.recomputeAllSkills();
      }
      // Fresh spawn hugging top border vs 3 spread-out ground packs across mid-lower arena
      const fresh = spawnMonster(w, 'slime', 120, w.layout.SPAWN_Y + 32, { hpOverride: 5000 });
      fresh.baseSpeed = 0;
      const packL = spawnMonster(w, 'golem', 140, w.layout.WALL_Y - 120, { hpOverride: 50000 });
      const packM = spawnMonster(w, 'golem', 270, w.layout.WALL_Y - 160, { hpOverride: 50000 });
      const packR = spawnMonster(w, 'golem', 390, w.layout.WALL_Y - 110, { hpOverride: 50000 });
      packL.baseSpeed = 0;
      packM.baseSpeed = 0;
      packR.baseSpeed = 0;
      w.monsterGrid.rebuild(w.monsters);

      expect(castTornado(w, torInst)).toBe(true);
      // Simulate 3.5s: tornado must roam across at least 2 distinct spread-out packs without camping SPAWN_Y!
      for (let i = 0; i < 210; i++) w.step(1 / 60);

      const aliveTornados = w.areas.filter((a) => a.kind === 'tornado' && a.alive);
      expect(aliveTornados.length).toBeGreaterThan(0);
      for (const t of aliveTornados) {
        expect(t.y).toBeGreaterThanOrEqual(w.layout.SPAWN_Y + 75);
      }
      expect(fresh.hp).toBe(5000);
      const packsHit = [packL, packM, packR].filter((m) => m.hp < 50000).length;
      expect(packsHit).toBeGreaterThanOrEqual(2);
    }
  });

  it('concentrates multi-volley Arcane Missiles onto close wall-biters with zero overshoot misses, and defers Tornado CD until expiry', () => {
    // 1. Multi-volley Arcane Missile (5 bolts) vs 1 close wall-biter + 5 distant mobs -> ALL 5 hit the close wall-biter!
    const wMis = createBattleWorld(
      { seed: 88, bare: true },
      { updateWave: undefined, updateSpawn: undefined, updateSkills: undefined },
    );
    wMis.player.critRate = 0;
    const misInst = wMis.learnSkill(getSkillDef('missile')!, 0)!;
    misInst.addTalent('volley');
    misInst.addTalent('volley');
    misInst.addTalent('amp');
    misInst.addTalent('multicast');
    misInst.addTalent('multicast2');
    misInst.addTalent('evo_storm');
    wMis.recomputeAllSkills();

    const closeMob = spawnMonster(wMis, 'bomber', 285, wMis.layout.WALL_Y - 8, { hpOverride: 50000 });
    closeMob.baseSpeed = 0;
    closeMob.atWall = true;
    const farMobs = [];
    for (let i = 0; i < 5; i++) {
      const fm = spawnMonster(wMis, 'slime', 100 + i * 80, wMis.layout.WALL_Y - 450, { hpOverride: 5000 });
      fm.baseSpeed = 0;
      farMobs.push(fm);
    }
    wMis.monsterGrid.rebuild(wMis.monsters);

    expect(castMissile(wMis, misInst)).toBe(true);
    expect(wMis.projectiles.length).toBe(5);
    for (const p of wMis.projectiles) {
      expect(p.targetId).toBe(closeMob.id);
    }
    for (let i = 0; i < 30; i++) wMis.step(1 / 60);
    // All 5 bolts connect cleanly on the close wall-biter, leaving distant mobs completely untouched!
    expect(closeMob.hp).toBeLessThan(50000 - 300);
    for (const fm of farMobs) {
      expect(fm.hp).toBe(5000);
    }

    // 2. Tornado defers CD while active (including evo_super split minis) and starts CD only after all finish
    const wTor = createBattleWorld(
      { seed: 89, bare: true },
      { updateWave: undefined, updateSpawn: undefined },
    );
    const torInst = wTor.learnSkill(getSkillDef('tornado')!, 0)!;
    const dummy = spawnMonster(wTor, 'golem', 270, wTor.layout.WALL_Y - 120, { hpOverride: 999999 });
    dummy.baseSpeed = 0;
    wTor.step(1 / 60);
    expect(torInst.channeling).toBe(true);
    expect(torInst.cdLeft).toBe(0);

    // Mid-duration (2.0s in): still active -> channeling stays true, CD has NOT started
    for (let i = 0; i < 120; i++) wTor.step(1 / 60);
    expect(torInst.channeling).toBe(true);
    expect(torInst.cdLeft).toBe(0);

    // Past 4.0s duration: tornado expires -> channeling ends and full CD begins
    for (let i = 0; i < 130; i++) wTor.step(1 / 60);
    expect(torInst.channeling).toBe(false);
    expect(torInst.cdLeft).toBeGreaterThan(torInst.finalCd - 0.35);
  });
});
