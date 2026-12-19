import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/core/events';
import { FixedStepper } from '../src/core/fixedLoop';
import {
  angle,
  clamp,
  dist,
  dist2,
  easeInOutQuad,
  easeInQuad,
  easeOutBack,
  easeOutCubic,
  easeOutQuad,
  hashMix,
  invLerp,
  lerp,
  normalizeAngle,
  pointToSegmentDist2,
} from '../src/core/math';
import { compactAlive, ObjectPool } from '../src/core/pool';
import { Rng } from '../src/core/rng';
import { SpatialHash, type SpatialItem } from '../src/core/spatialHash';

describe('core/rng', () => {
  it('produces identical sequences for the same seed', () => {
    const a = new Rng(123456);
    const b = new Rng(123456);
    for (let i = 0; i < 200; i++) {
      expect(a.next()).toBe(b.next());
    }
  });

  it('produces different sequences for different seeds', () => {
    const a = new Rng(1);
    const b = new Rng(2);
    let diffs = 0;
    for (let i = 0; i < 20; i++) {
      if (a.next() !== b.next()) diffs++;
    }
    expect(diffs).toBeGreaterThan(15);
  });

  it('supports exact state export and restore', () => {
    const rng = new Rng(98765);
    for (let i = 0; i < 50; i++) rng.next();
    const saved = rng.getState();

    const expected: number[] = [];
    for (let i = 0; i < 50; i++) expected.push(rng.next());

    const restored = Rng.fromState(saved);
    const actual: number[] = [];
    for (let i = 0; i < 50; i++) actual.push(restored.next());

    expect(actual).toEqual(expected);

    rng.setState(saved);
    expect(rng.next()).toBe(expected[0]);
  });

  it('fork derives deterministic independent streams without mutating parent', () => {
    const parent1 = new Rng(42);
    const spawn1 = parent1.fork('spawn');
    const combat1 = parent1.fork('combat');
    const parentNext1 = parent1.next();

    const parent2 = new Rng(42);
    const parentNext2 = parent2.next();
    expect(parentNext1).toBe(parentNext2);

    const parent3 = new Rng(42);
    const spawn2 = parent3.fork('spawn');
    const combat2 = parent3.fork('combat');

    for (let i = 0; i < 50; i++) {
      const s1 = spawn1.next();
      const s2 = spawn2.next();
      const c1 = combat1.next();
      const c2 = combat2.next();
      expect(s1).toBe(s2);
      expect(c1).toBe(c2);
      expect(s1).not.toBe(c1);
    }
  });

  it('supports int, range, chance, pick, weighted, and shuffle', () => {
    const rng = new Rng(777);
    for (let i = 0; i < 100; i++) {
      const r = rng.range(10, 20);
      expect(r).toBeGreaterThanOrEqual(10);
      expect(r).toBeLessThan(20);
      const n = rng.int(3, 7);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(7);
    }

    expect(rng.chance(0)).toBe(false);
    expect(rng.chance(1)).toBe(true);
    expect(rng.pick([])).toBeUndefined();

    const items = ['a', 'b', 'c'] as const;
    const weights = [0, 1, 9];
    const counts = { a: 0, b: 0, c: 0 };
    for (let i = 0; i < 2000; i++) {
      const chosen = rng.weighted(items, weights)!;
      counts[chosen]++;
    }
    expect(counts.a).toBe(0);
    expect(counts.c).toBeGreaterThan(counts.b * 6);

    const arr = [1, 2, 3, 4, 5, 6, 7, 8];
    rng.shuffle(arr);
    expect([...arr].sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});

describe('core/pool', () => {
  interface Entity {
    id: number;
    alive: boolean;
    hp: number;
  }

  it('reuses objects cleanly without leaks', () => {
    let nextId = 1;
    const pool = new ObjectPool<Entity>(
      () => ({ id: nextId++, alive: false, hp: 0 }),
      (e) => {
        e.alive = false;
        e.hp = 0;
      },
      10,
    );

    expect(pool.totalCreated).toBe(10);
    expect(pool.available).toBe(10);
    expect(pool.active).toBe(0);

    const live: Entity[] = [];
    for (let round = 0; round < 50; round++) {
      for (let i = 0; i < 25; i++) {
        const e = pool.acquire();
        expect(e.hp).toBe(0);
        e.alive = true;
        e.hp = 100;
        live.push(e);
      }
      expect(pool.active).toBe(25);
      pool.releaseAll(live);
      expect(live.length).toBe(0);
      expect(pool.active).toBe(0);
    }

    expect(pool.totalCreated).toBe(25);
    expect(pool.available).toBe(25);
    expect(pool.active).toBe(0);
  });

  it('compactAlive removes dead items in-place and returns them to pool', () => {
    let nextId = 1;
    const pool = new ObjectPool<Entity>(
      () => ({ id: nextId++, alive: true, hp: 10 }),
      (e) => {
        e.alive = false;
        e.hp = 0;
      },
    );

    const list: Entity[] = [];
    for (let i = 0; i < 10; i++) {
      const e = pool.acquire();
      e.alive = i % 2 === 0;
      e.hp = 50;
      list.push(e);
    }

    const removed = compactAlive(list, pool);
    expect(removed).toBe(5);
    expect(list.length).toBe(5);
    expect(list.every((e) => e.alive)).toBe(true);
    expect(pool.active).toBe(5);
    expect(pool.available).toBe(5);

    pool.releaseAll(list);
    expect(pool.active).toBe(0);
    expect(pool.available).toBe(10);
  });
});

describe('core/spatialHash', () => {
  interface PointItem extends SpatialItem {
    id: number;
  }

  it('queryCircle matches brute-force over 500 random points x 100 queries', () => {
    const rng = new Rng(2026);
    const items: PointItem[] = [];
    for (let i = 0; i < 500; i++) {
      items.push({
        id: i,
        // Include out-of-bounds points and boss-sized radii to test edge clamping & multi-cell overlap
        x: rng.range(-180, 950),
        y: rng.range(-300, 1600),
        r: i % 25 === 0 ? rng.range(45, 80) : rng.range(0, 32),
      });
    }

    const grid = new SpatialHash<PointItem>({ cellSize: 64 });
    grid.rebuild(items);
    expect(grid.count).toBe(500);

    const out: PointItem[] = [];
    for (let q = 0; q < 100; q++) {
      const cx = rng.range(-160, 920);
      const cy = rng.range(-260, 1560);
      const radius = rng.range(5, 220);
      const includeRadius = q % 2 === 0;

      grid.queryCircle(cx, cy, radius, out, includeRadius);
      const gotIds = out.map((it) => it.id).sort((a, b) => a - b);

      // Verify no duplicates
      expect(new Set(gotIds).size).toBe(gotIds.length);

      const expectedIds = items
        .filter((it) => {
          const sumR = includeRadius ? radius + it.r : radius;
          return dist2(cx, cy, it.x, it.y) <= sumR * sumR;
        })
        .map((it) => it.id)
        .sort((a, b) => a - b);

      expect(gotIds).toEqual(expectedIds);
    }
  });

  it('queryRect and nearest match brute-force results', () => {
    const rng = new Rng(999);
    const items: PointItem[] = [];
    for (let i = 0; i < 300; i++) {
      items.push({
        id: i,
        x: rng.range(-50, 600),
        y: rng.range(-50, 1100),
        r: rng.range(5, 40),
      });
    }

    const grid = new SpatialHash<PointItem>({ cellSize: 64 });
    grid.rebuild(items);

    const out: PointItem[] = [];
    for (let q = 0; q < 40; q++) {
      const x1 = rng.range(0, 450);
      const y1 = rng.range(0, 900);
      const x2 = x1 + rng.range(10, 200);
      const y2 = y1 + rng.range(10, 250);

      grid.queryRect(x1, y1, x2, y2, out, true);
      const gotIds = out.map((it) => it.id).sort((a, b) => a - b);
      const expectedIds = items
        .filter((it) => it.x + it.r >= x1 && it.x - it.r <= x2 && it.y + it.r >= y1 && it.y - it.r <= y2)
        .map((it) => it.id)
        .sort((a, b) => a - b);
      expect(gotIds).toEqual(expectedIds);

      const cx = rng.range(0, 540);
      const cy = rng.range(0, 1000);
      const maxR = rng.range(40, 240);
      const nearest = grid.nearest(cx, cy, maxR, (it) => it.id % 2 === 0, true);
      let best: PointItem | null = null;
      let bestD2 = Infinity;
      for (const it of items) {
        if (it.id % 2 !== 0) continue;
        const d2 = dist2(cx, cy, it.x, it.y);
        const lim = maxR + it.r;
        if (d2 <= lim * lim && d2 < bestD2) {
          bestD2 = d2;
          best = it;
        }
      }
      expect(nearest?.id ?? null).toBe(best?.id ?? null);
    }

    // Clear and rebuild should not retain old items
    grid.clear();
    expect(grid.count).toBe(0);
    expect(grid.queryCircle(270, 500, 500, out)).toEqual([]);
  });
});

describe('core/events', () => {
  interface DemoEvents {
    hit: { dmg: number };
    kill: { id: number };
  }

  it('emits typed events and supports unsubscribe and clear', () => {
    const bus = new EventBus<DemoEvents>();
    const log: string[] = [];

    const unsubHit = bus.on('hit', (e) => log.push(`hit:${e.dmg}`));
    bus.on('kill', (e) => log.push(`kill:${e.id}`));

    bus.emit('hit', { dmg: 42 });
    bus.emit('kill', { id: 7 });
    unsubHit();
    bus.emit('hit', { dmg: 99 });
    bus.clear();
    bus.emit('kill', { id: 8 });

    expect(log).toEqual(['hit:42', 'kill:7']);
  });
});

describe('core/math', () => {
  it('computes geometry and interpolation helpers accurately', () => {
    expect(clamp(-5, 0, 10)).toBe(0);
    expect(clamp(15, 0, 10)).toBe(10);
    expect(lerp(10, 20, 0.25)).toBe(12.5);
    expect(invLerp(10, 20, 15)).toBe(0.5);
    expect(dist(0, 0, 3, 4)).toBe(5);
    expect(angle(0, 0, 0, 1)).toBeCloseTo(Math.PI / 2);
    expect(normalizeAngle(Math.PI * 3)).toBeCloseTo(Math.PI);
    expect(pointToSegmentDist2(5, 3, 0, 0, 10, 0)).toBeCloseTo(9);
    expect(pointToSegmentDist2(-3, 4, 0, 0, 10, 0)).toBeCloseTo(25);
    expect(easeInQuad(0.5)).toBe(0.25);
    expect(easeOutQuad(0.5)).toBe(0.75);
    expect(easeInOutQuad(0.5)).toBe(0.5);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutBack(1)).toBeCloseTo(1);
    expect(hashMix(0x811c9dc5, 123)).toBe(hashMix(0x811c9dc5, 123));
  });
});

describe('core/fixedLoop', () => {
  it('steps at fixed 1/60s dt regardless of timeScale and prevents spiral of death', () => {
    const stepper = new FixedStepper({ stepSec: 1 / 60, maxFrameDtSec: 0.1, maxStepsPerFrame: 8 });
    const dts: number[] = [];

    // 1x speed, 0.05s => 3 steps
    const r1 = stepper.advance(0.05, (dt) => dts.push(dt));
    expect(r1.steps).toBe(3);
    expect(r1.dropped).toBe(false);
    expect(dts.every((d) => d === 1 / 60)).toBe(true);

    // 2x speed, 0.05s => 6 steps, still dt = 1/60
    stepper.reset();
    stepper.timeScale = 2;
    dts.length = 0;
    const r2 = stepper.advance(0.05, (dt) => dts.push(dt));
    expect(r2.steps).toBe(6);
    expect(dts.every((d) => d === 1 / 60)).toBe(true);

    // Paused freezes simulation
    stepper.paused = true;
    const r3 = stepper.advance(0.05, () => {
      throw new Error('should not step while paused');
    });
    expect(r3.steps).toBe(0);

    // Spiral-of-death guard: huge dt clamped to 0.1s * 3x = 0.3s (18 steps), capped at 8 and acc cleared
    stepper.paused = false;
    stepper.reset();
    stepper.timeScale = 3;
    let count = 0;
    const r4 = stepper.advance(5.0, () => count++);
    expect(r4.steps).toBe(8);
    expect(r4.dropped).toBe(true);
    expect(stepper.accumulator).toBe(0);
  });
});
