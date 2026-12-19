import { describe, expect, it } from 'vitest';
import { QualityGovernor } from '../src/app/perfMonitor';
import { SIM_LIMITS } from '../src/config/quality';
import { cheatStressTest } from '../src/debug/cheats';
import { createBattleWorld } from '../src/sim/createBattleWorld';

describe('M4-3 Performance Governor & 300-Monster Stress Benchmark', () => {
  it('auto-downgrades quality to low only after 3 consecutive seconds averaging > 20ms', () => {
    const changes: string[] = [];
    const gov = new QualityGovernor('auto', (q) => changes.push(q));
    expect(gov.currentQuality).toBe('high');

    // 2 seconds of slow frames (25ms) -> not downgraded yet
    for (let i = 0; i < 80; i++) gov.recordFrame(25);
    expect(gov.currentQuality).toBe('high');

    // 1 good second (16ms) resets consecutive streak
    for (let i = 0; i < 65; i++) gov.recordFrame(16);
    expect(gov.currentQuality).toBe('high');

    // 3 consecutive slow seconds (25ms each -> 40 frames = 1000ms -> 120 frames = 3s)
    for (let i = 0; i < 120; i++) gov.recordFrame(25);
    expect(gov.currentQuality).toBe('low');
    expect(changes).toEqual(['low']);

    // Manual high lock ignores slow frames
    gov.setPreset('high');
    expect(gov.currentQuality).toBe('high');
    for (let i = 0; i < 200; i++) gov.recordFrame(35);
    expect(gov.currentQuality).toBe('high');
  });

  it('300 monsters + 5 fully evolved skills runs under < 3ms average sim step and respects all entity caps', () => {
    const w = createBattleWorld({ seed: 777, stageId: 6, bare: true }, { updateProgression: undefined });
    cheatStressTest(w);

    expect(w.monsters.length).toBe(300);
    expect(w.skills.length).toBe(5);
    expect(w.skills.every((s) => s.evolved)).toBe(true);

    // Warm up JIT for 15 ticks
    for (let i = 0; i < 15; i++) w.step(1 / 60);

    const ticks = 120;
    const t0 = performance.now();
    for (let i = 0; i < ticks; i++) {
      w.step(1 / 60);
      expect(w.monsters.length).toBeLessThanOrEqual(SIM_LIMITS.maxMonsters);
      expect(w.projectiles.length).toBeLessThanOrEqual(SIM_LIMITS.maxProjectiles);
      expect(w.areas.length).toBeLessThanOrEqual(SIM_LIMITS.maxAreas);
    }
    const avgMs = (performance.now() - t0) / ticks;

    // 01 §7 & 07 M4-3 budget: sim single step < 3ms even at 300 monsters + 5 evolved skills
    expect(avgMs).toBeLessThan(3.0);
  });
});
