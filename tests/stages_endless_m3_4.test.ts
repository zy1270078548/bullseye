import { describe, expect, it } from 'vitest';
import { getBossDef } from '../src/data/bosses';
import { MONSTERS, REGULAR_MONSTER_IDS } from '../src/data/monsters';
import { CAMPAIGN_STAGES, CHAPTERS, ENDLESS_STAGE, getStageDef, MAX_CAMPAIGN_STAGE } from '../src/data/stages';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { applyDamage } from '../src/sim/systems/damageSystem';
import { affixCountForStage, spawnMonster } from '../src/sim/systems/spawnSystem';
import { getEndlessBossForWave, startWave } from '../src/sim/systems/waveSystem';

function stepSec(w: ReturnType<typeof createBattleWorld>, sec: number): void {
  const n = Math.round(sec * 60);
  for (let i = 0; i < n; i++) w.step(1 / 60);
}

describe('M3-4 Ten Stages, Dual Boss Stages & Endless Mode', () => {
  it('defines all 30 campaign stages across 5 chapters with strictly scaling multipliers, themes, dual Bosses, and Boss tips', () => {
    expect(CAMPAIGN_STAGES.length).toBe(MAX_CAMPAIGN_STAGE);
    expect(CHAPTERS.length).toBe(5);

    for (let i = 0; i < MAX_CAMPAIGN_STAGE; i++) {
      const st = CAMPAIGN_STAGES[i]!;
      expect(st.id).toBe(i + 1);
      expect(st.waves).toBe(20);
      if (i === 0) {
        expect(st.hpMul).toBeCloseTo(1.0, 4);
        expect(st.dmgMul).toBeCloseTo(1.0, 4);
      } else {
        const prev = CAMPAIGN_STAGES[i - 1]!;
        expect(st.hpMul).toBeGreaterThan(prev.hpMul);
        expect(st.dmgMul).toBeGreaterThan(prev.dmgMul);
      }
      expect(getBossDef(st.bossId)?.tip.length).toBeGreaterThan(5);
      if (st.boss2Id) {
        expect(getBossDef(st.boss2Id)?.tip.length).toBeGreaterThan(5);
      }
    }

    // Dual Boss stages: 7, 9, 10
    expect(getStageDef(7).boss2Id).toBe('demon_slime');
    expect(getStageDef(9).boss2Id).toBe('ice_knight');
    expect(getStageDef(10).boss2Id).toBe('slime_king');
    expect(getStageDef(10).theme).toBe('throne');

    // Stage 7+ includes all 13 regular monsters
    const st7Ids = new Set(getStageDef(7).monsterPool.map((m) => m.id));
    for (const id of REGULAR_MONSTER_IDS) {
      expect(st7Ids.has(id)).toBe(true);
    }

    // Dual Boss wave 20 schedules bossExpected === 2 on Stage 10
    const w10 = createBattleWorld({ seed: 10, stageId: 10, bare: true });
    startWave(w10, 20);
    expect(w10.wave.bossExpected).toBe(2);
    const bossTasks = w10.wave.queue.filter((t) => t.boss);
    expect(bossTasks.length).toBe(2);
    expect(bossTasks[1]!.time - bossTasks[0]!.time).toBeCloseTo(15, 2);
  });

  it('Endless mode uses 1.12^(w/5) HP growth, rotates 6 Bosses every 10 waves, and advances past Boss waves', () => {
    expect(ENDLESS_STAGE.endless).toBe(true);
    expect(getStageDef(0).endless).toBe(true);

    // Boss rotation every 10 waves
    expect(getEndlessBossForWave(10)).toBe('slime_king');
    expect(getEndlessBossForWave(20)).toBe('demon_slime');
    expect(getEndlessBossForWave(30)).toBe('storm_lord');
    expect(getEndlessBossForWave(40)).toBe('water_lord');
    expect(getEndlessBossForWave(50)).toBe('ice_knight');
    expect(getEndlessBossForWave(60)).toBe('earth_lord');
    expect(getEndlessBossForWave(70)).toBe('slime_king');

    // Endless affix progression
    expect(affixCountForStage(0, 5, true)).toBe(1);
    expect(affixCountForStage(0, 15, true)).toBe(2);
    expect(affixCountForStage(0, 25, true)).toBe(3);

    // Exponential HP growth: 1.12^(w/5)
    const w = createBattleWorld(
      { seed: 77, endless: true, bare: true },
      { updateProgression: undefined },
    );
    w.player.critRate = 0;

    const s5 = spawnMonster(w, 'slime', 200, 300, { waveNum: 5 });
    const s25 = spawnMonster(w, 'slime', 300, 300, { waveNum: 25 });
    expect(s5.maxHp).toBe(Math.round(MONSTERS.slime.hp * Math.pow(1.12, 1)));
    expect(s25.maxHp).toBe(Math.round(MONSTERS.slime.hp * Math.pow(1.12, 5)));

    // Clear test slimes, run Endless Wave 20 (demon_slime Boss) and defeat it -> advances to Wave 21!
    for (const m of w.monsters) m.alive = false;
    w.step(1 / 60);

    startWave(w, 20);
    expect(w.wave.bossExpected).toBe(1);
    stepSec(w, 1.2);
    const boss = w.monsters.find((m) => m.alive && m.rank === 'boss');
    expect(boss?.defId).toBe('demon_slime');

    applyDamage(w, boss!, {
      skillId: 'meteor',
      source: 'test',
      element: 'physical',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 50000,
    });
    // Wait clearDelay (1.5s) -> Endless advances to Wave 21 instead of ending with 'won'
    stepSec(w, 1.8);
    expect(w.state).toBe('playing');
    expect(w.wave.current).toBe(21);
  });
});
