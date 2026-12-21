import { describe, expect, it } from 'vitest';
import { ELITE_AFFIX_POOL } from '../src/data/affixes';
import { MONSTERS } from '../src/data/monsters';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { applyDamage } from '../src/sim/systems/damageSystem';
import { affixCountForStage, spawnMonster } from '../src/sim/systems/spawnSystem';
import { applyHardCC } from '../src/sim/systems/statusSystem';
import type { World } from '../src/sim/World';

function bareWorld(seed = 42): World {
  const w = createBattleWorld(
    { seed, bare: true },
    { updateWave: undefined, updateSpawn: undefined },
  );
  w.player.critRate = 0;
  return w;
}

function stepSec(w: World, sec: number): void {
  const n = Math.round(sec * 60);
  for (let i = 0; i < n; i++) w.step(1 / 60);
}

describe('M3-2 Elites & All 7 Affixes', () => {
  it('assigns 1 / 2 / 3 affixes based on stage number and applies elite stat scaling', () => {
    expect(ELITE_AFFIX_POOL.length).toBe(7);
    expect(affixCountForStage(1)).toBe(1);
    expect(affixCountForStage(3)).toBe(1);
    expect(affixCountForStage(4)).toBe(2);
    expect(affixCountForStage(7)).toBe(2);
    expect(affixCountForStage(8)).toBe(3);
    expect(affixCountForStage(10)).toBe(3);

    const w = bareWorld();
    const el = spawnMonster(w, 'big', 270, 400, { elite: true, affixes: ['tough'] });
    expect(el.rank).toBe('elite');
    expect(el.maxHp).toBe(MONSTERS.big.hp * 6);
    expect(el.wallDmg).toBe(MONSTERS.big.wallDmg * 2);
    expect(el.xp).toBe(MONSTERS.big.xp * 5 + 20);
    expect(el.ccScale).toBe(0.5);
  });

  it('verifies tough (30% shield), swift (+40% spd), regen (2%/s), unyielding (cc immune), absorb (50% proj red)', () => {
    const w = bareWorld();
    const tough = spawnMonster(w, 'slime', 100, 400, { elite: true, affixes: ['tough'] });
    expect(tough.shield).toBe(Math.round(tough.maxHp * 0.3));

    const swift = spawnMonster(w, 'slime', 180, 400, { elite: true, affixes: ['swift'] });
    expect(swift.baseSpeed).toBeCloseTo(42 * 1.4, 4);

    const regen = spawnMonster(w, 'slime', 260, 400, { elite: true, affixes: ['regen'] });
    regen.hp = regen.maxHp * 0.5;
    stepSec(w, 1.0);
    expect(Math.round(regen.hp)).toBe(Math.round(regen.maxHp * 0.52));

    const uny = spawnMonster(w, 'slime', 340, 400, { elite: true, affixes: ['unyielding'] });
    expect(applyHardCC(w, uny, 'freeze', 2.0)).toBe(0);
    expect(applyHardCC(w, uny, 'stun', 2.0)).toBe(0);
    expect(applyHardCC(w, uny, 'paralyze', 2.0)).toBe(0);

    const abs = spawnMonster(w, 'slime', 420, 400, { elite: true, affixes: ['absorb'] });
    const r = applyDamage(w, abs, {
      skillId: 'missile',
      source: 'missile',
      element: 'arcane',
      delivery: 'projectile',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 1,
    });
    expect(r.dealt).toBe(50);
  });

  it('verifies frenzy (<50% HP: wallDmg x2 & speed +30%) and split (death spawns 3 template copies)', () => {
    const w = bareWorld();
    const fr = spawnMonster(w, 'slime', 200, 400, { elite: true, affixes: ['frenzy'] });
    const baseSpd = fr.baseSpeed;
    const baseDmg = fr.wallDmg;
    fr.hp = fr.maxHp * 0.4;
    w.step(1 / 60);
    expect(fr.enraged).toBe(true);
    expect(fr.wallDmg).toBe(baseDmg * 2);
    expect(fr.baseSpeed).toBeCloseTo(baseSpd * 1.3, 4);

    const sp = spawnMonster(w, 'big', 320, 400, { elite: true, affixes: ['split'] });
    applyDamage(w, sp, {
      skillId: 'missile',
      source: 'missile',
      element: 'arcane',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 500,
    });
    w.step(1 / 60);
    const copies = w.monsters.filter((m) => m.defId === 'big' && m.rank === 'normal');
    expect(copies.length).toBe(3);
  });
});
