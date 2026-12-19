import { describe, expect, it } from 'vitest';
import { BattleController } from '../src/app/BattleController';
import { World } from '../src/sim/World';

describe('M1-1 World determinism & BattleController', () => {
  it('produces identical state hash after 3000 fixed steps with same seed', () => {
    const dt = 1 / 60;
    const makeWorld = () => {
      const w = new World({ seed: 20261220, stageId: 1 });
      w.setHooks({
        updateWave: (world) => {
          if (world.tick % 60 === 0) {
            const m = world.acquireMonster();
            m.x = world.rng.spawn.range(40, 500);
            m.y = world.layout.SPAWN_Y;
            m.hp = 100;
            m.maxHp = 100;
          }
        },
        updateMovement: (world, stepDt) => {
          for (let i = 0; i < world.monsters.length; i++) {
            const m = world.monsters[i]!;
            m.y += 30 * stepDt;
            if (m.y > world.layout.WALL_Y) {
              m.alive = false;
            }
          }
        },
      });
      return w;
    };

    const a = makeWorld();
    const b = makeWorld();

    for (let i = 0; i < 3000; i++) {
      a.step(dt);
      b.step(dt);
    }

    expect(a.tick).toBe(3000);
    expect(b.tick).toBe(3000);
    expect(a.computeStateHash()).toBe(b.computeStateHash());

    // Different seed diverges
    const c = new World({ seed: 999999, stageId: 1 });
    for (let i = 0; i < 3000; i++) c.step(dt);
    expect(c.computeStateHash()).not.toBe(a.computeStateHash());
  });

  it('BattleController executes fixed 1/60s steps at 1x/2x and freezes on pause or choosing', () => {
    const w = new World({ seed: 42 });
    const ctrl = new BattleController(w);

    // 1x: 0.1s -> 6 steps
    ctrl.update(0.1);
    expect(w.tick).toBe(6);

    // 2x: 0.05s -> 6 steps
    ctrl.setSpeed(2);
    ctrl.update(0.05);
    expect(w.tick).toBe(12);

    // Paused: no steps
    ctrl.setPaused(true);
    expect(w.state).toBe('paused');
    ctrl.update(0.1);
    expect(w.tick).toBe(12);

    // Resume
    ctrl.setPaused(false);
    expect(w.state).toBe('playing');
    ctrl.update(0.05);
    expect(w.tick).toBe(18);

    // Choosing freezes sim
    w.state = 'choosing';
    ctrl.update(0.1);
    expect(w.tick).toBe(18);
  });
});
