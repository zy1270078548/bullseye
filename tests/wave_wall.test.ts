import { describe, expect, it } from 'vitest';
import { applyDamage } from '../src/sim/systems/damageSystem';
import { updateMonsterAISystem } from '../src/sim/systems/monsterAISystem';
import { updateMovementSystem } from '../src/sim/systems/movementSystem';
import { spawnMonster, updateSpawnSystem } from '../src/sim/systems/spawnSystem';
import { updateStatusSystem } from '../src/sim/systems/statusSystem';
import { updateWallSystem } from '../src/sim/systems/wallSystem';
import { startWave, updateWaveSystem } from '../src/sim/systems/waveSystem';
import { World } from '../src/sim/World';

function wireBasicWorld(seed = 101): World {
  const w = new World({ seed, stageId: 1 });
  w.setHooks({
    updateWave: updateWaveSystem,
    updateSpawn: updateSpawnSystem,
    updateMonsterAI: updateMonsterAISystem,
    updateMovement: updateMovementSystem,
    updateStatus: updateStatusSystem,
    updateWall: updateWallSystem,
  });
  return w;
}

describe('M1-3 waves, monsters, flying, enrage, and wall', () => {
  it('follows Stage 1 handwritten overrides across waves 1, 2, 3, 5, 10, and 20', () => {
    const w = wireBasicWorld(777);

    // Wave 1: 8 slimes
    startWave(w, 1);
    expect(w.wave.queue.length).toBe(8);
    expect(w.wave.queue.every((t) => t.defId === 'slime')).toBe(true);

    // Wave 2: 10 slimes + 2 big
    startWave(w, 2);
    expect(w.wave.queue.filter((t) => t.defId === 'slime').length).toBe(10);
    expect(w.wave.queue.filter((t) => t.defId === 'big').length).toBe(2);

    // Wave 3: 8 slimes + 5 bats
    startWave(w, 3);
    expect(w.wave.queue.filter((t) => t.defId === 'slime').length).toBe(8);
    expect(w.wave.queue.filter((t) => t.defId === 'bat').length).toBe(5);

    // Wave 5: includes 1 tough big slime elite
    startWave(w, 5);
    const w5Elites = w.wave.queue.filter((t) => t.elite);
    expect(w5Elites.length).toBe(1);
    expect(w5Elites[0]!.defId).toBe('big');
    expect(w5Elites[0]!.affixes).toContain('tough');

    // Wave 10: 2 elites + 12 slimes
    startWave(w, 10);
    expect(w.wave.queue.filter((t) => t.elite).length).toBe(2);
    expect(w.wave.queue.filter((t) => t.defId === 'slime').length).toBe(12);

    // Wave 20: Boss + 6 slimes + 4 bats
    startWave(w, 20);
    expect(w.wave.queue.filter((t) => t.boss).length).toBe(1);
    expect(w.wave.queue.filter((t) => t.defId === 'slime').length).toBe(6);
    expect(w.wave.queue.filter((t) => t.defId === 'bat').length).toBe(4);
  });

  it('advances waves both on clear-acceleration (1.5s) and on 32s timeout', () => {
    const w = wireBasicWorld(55);
    w.setGodMode(true);

    // Run until all wave 1 monsters spawn (~20s) then clear them -> should advance in 1.5s
    startWave(w, 1);
    while (w.wave.queueIndex < w.wave.queue.length) {
      w.step(1 / 60);
    }
    expect(w.wave.current).toBe(1);
    for (const m of w.monsters) m.alive = false;
    for (let i = 0; i < 100; i++) w.step(1 / 60); // > 1.5s
    expect(w.wave.current).toBe(2);

    // Timeout force-push: don't kill anything -> after 32s moves to wave 3 while old monsters stay
    for (let i = 0; i < 32 * 60 + 5; i++) w.step(1 / 60);
    expect(w.wave.current).toBe(3);
    expect(w.monsters.length).toBeGreaterThan(0);
  });

  it('monsters stop at wall, attack immediately, line up, and kill wall to lose', () => {
    const w = wireBasicWorld(12);
    // Start wave 1 manually cleared so only our test slimes exist
    startWave(w, 1);
    w.wave.queueIndex = w.wave.queue.length;
    w.wall.hp = 60;
    w.wall.max = 60;

    // Spawn 2 overlapping slimes close to wall
    const s1 = spawnMonster(w, 'slime', 270, w.layout.WALL_Y - 12);
    const s2 = spawnMonster(w, 'slime', 271, w.layout.WALL_Y - 12);

    // Step until they reach wall -> immediate first attack (16 dmg each = 32 dmg)
    for (let i = 0; i < 20; i++) w.step(1 / 60);
    expect(s1.atWall).toBe(true);
    expect(s2.atWall).toBe(true);
    expect(w.wall.hp).toBe(28);
    // Lateral queuing separates them along X
    expect(Math.abs(s1.x - s2.x)).toBeGreaterThan(8);

    // Wait 1.1s for next attack -> wall drops to 0 -> state 'lost'
    for (let i = 0; i < 70; i++) w.step(1 / 60);
    expect(w.wall.hp).toBe(0);
    expect(w.state).toBe('lost');
  });

  it('flying bat ignores ground-only hits, accepts anti-air, and red slime enrages below 50% HP', () => {
    const w = wireBasicWorld(34);
    w.player.critRate = 0;
    startWave(w, 1);
    w.wave.queueIndex = w.wave.queue.length;

    const bat = spawnMonster(w, 'bat', 270, 300);
    const hpBefore = bat.hp;
    applyDamage(w, bat, {
      skillId: 'fireball',
      source: 'fireball',
      element: 'fire',
      delivery: 'projectile',
      canHitAir: false,
      isDot: false,
      isPrimary: true,
      coef: 2,
    });
    expect(bat.hp).toBe(hpBefore);

    applyDamage(w, bat, {
      skillId: 'missile',
      source: 'missile',
      element: 'arcane',
      delivery: 'projectile',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 1,
    });
    expect(bat.hp).toBe(hpBefore - 100);

    // Red slime enrages under 50% HP and moves 1.5x faster
    const red = spawnMonster(w, 'red', 270, 300);
    const y0 = red.y;
    w.step(1 / 60);
    const normalStepDy = red.y - y0;
    expect(red.enraged).toBe(false);

    red.hp = red.maxHp * 0.4;
    w.step(1 / 60);
    expect(red.enraged).toBe(true);
    const y1 = red.y;
    w.step(1 / 60);
    const enragedStepDy = red.y - y1;
    expect(enragedStepDy / normalStepDy).toBeCloseTo(1.5, 2);
  });

  it('killing Boss on Wave 20 dissolves remaining minions and wins the run', () => {
    const w = wireBasicWorld(88);
    startWave(w, 20);
    // Spawn Boss and minions
    for (let i = 0; i < 600; i++) {
      w.step(1 / 60);
      if (w.wave.bossSpawned && w.monsters.length >= 3) break;
    }
    const boss = w.monsters.find((m) => m.rank === 'boss');
    expect(boss).toBeDefined();

    applyDamage(w, boss!, {
      skillId: 'missile',
      source: 'missile',
      element: 'arcane',
      delivery: 'instant',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 10000,
    });
    w.step(1 / 60);
    expect(w.state).toBe('won');
    expect(w.monsters.length).toBe(0);
  });
});
