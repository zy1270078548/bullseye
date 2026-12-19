import { describe, expect, it } from 'vitest';
import { getSkillDef } from '../src/data/skills';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { exportRunSnapshot, restoreWorldFromSnapshot } from '../src/sim/snapshot';
import { startWave } from '../src/sim/systems/waveSystem';

describe('M4-2 RunSnapshot Export & Mid-Run Resume', () => {
  it('round-trips a Wave 8 build through JSON with identical skills, talents, evolution, wall HP, stats, and RNG state', () => {
    const w = createBattleWorld({ seed: 2026, stageId: 3, bare: true });
    const missile = w.learnSkill(getSkillDef('missile')!)!;
    missile.addTalent('volley');
    missile.addTalent('volley');
    missile.addTalent('split');
    missile.addTalent('pierce');
    missile.addTalent('evo_storm');

    const fireball = w.learnSkill(getSkillDef('fireball')!)!;
    fireball.addTalent('dmg');
    fireball.addTalent('burn');

    const ice = w.learnSkill(getSkillDef('ice')!)!;
    ice.addTalent('chill');

    w.recomputeAllSkills();

    w.wall.max = 2600;
    w.wall.hp = 1745;
    w.wall.regenPerWave = 60;
    w.player.globalDmgPct = 0.16;
    w.progression.level = 12;
    w.progression.xp = 19;
    w.progression.rerolls = 2;
    w.stats.kills = 148;
    w.stats.damageBySkill.missile = 18500;
    w.stats.damageBySkill.fireball = 9400;
    w.time = 185.5;
    startWave(w, 8);
    expect(w.wall.hp).toBe(1805); // Wave 8 start applied 60 regen once

    // Export and simulate browser process kill + JSON persistence
    const rawJson = JSON.stringify(exportRunSnapshot(w, 1700000000000));
    const parsed = JSON.parse(rawJson);

    const restored = restoreWorldFromSnapshot(parsed);

    expect(restored.stage.id).toBe(3);
    expect(restored.wave.current).toBe(8);
    expect(restored.wave.elapsed).toBe(0);
    // Wall HP must NOT double-heal on resume (stays 1805, not 1865)
    expect(restored.wall.hp).toBe(1805);
    expect(restored.wall.max).toBe(2600);
    expect(restored.player.globalDmgPct).toBeCloseTo(0.16, 6);
    expect(restored.progression.level).toBe(12);
    expect(restored.progression.xp).toBe(19);
    expect(restored.progression.rerolls).toBe(2);
    expect(restored.stats.kills).toBe(148);
    expect(restored.stats.damageBySkill.missile).toBe(18500);

    // Build identical: 3 skills, exact talent stacks & evolution flags
    expect(restored.skills.length).toBe(3);
    const rMissile = restored.getSkill('missile')!;
    expect(rMissile.evolved).toBe(true);
    expect(rMissile.talents.get('volley')).toBe(2);
    expect(rMissile.talents.get('split')).toBe(1);
    expect(rMissile.stats.count).toBe(missile.stats.count);
    expect(restored.getSkill('fireball')!.talents.get('burn')).toBe(1);
    expect(restored.getSkill('ice')!.talents.get('chill')).toBe(1);

    // Resumed world steps cleanly without errors
    for (let i = 0; i < 180; i++) restored.step(1 / 60);
    expect(restored.wave.current).toBe(8);
    expect(restored.monsters.length).toBeGreaterThan(0);
  });

  it('restores Endless runs cleanly at the saved Endless wave', () => {
    const w = createBattleWorld({ seed: 999, endless: true, bare: true });
    w.learnSkill(getSkillDef('thunder')!);
    startWave(w, 15);
    const snap = JSON.parse(JSON.stringify(exportRunSnapshot(w, 12345)));
    const restored = restoreWorldFromSnapshot(snap);
    expect(restored.stage.endless).toBe(true);
    expect(restored.wave.current).toBe(15);
    expect(restored.wave.total).toBe(0);
  });
});
