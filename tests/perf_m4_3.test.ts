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

    // Warm up JIT for 30 ticks
    for (let i = 0; i < 30; i++) w.step(1 / 60);

    const ticks = 120;
    let peakMonsters = 0;
    let peakProjectiles = 0;
    let peakAreas = 0;

    const t0 = performance.now();
    for (let i = 0; i < ticks; i++) {
      w.step(1 / 60);
      if (w.monsters.length > peakMonsters) peakMonsters = w.monsters.length;
      if (w.projectiles.length > peakProjectiles) peakProjectiles = w.projectiles.length;
      if (w.areas.length > peakAreas) peakAreas = w.areas.length;
    }
    const avgMs = (performance.now() - t0) / ticks;

    expect(peakMonsters).toBeLessThanOrEqual(SIM_LIMITS.maxMonsters);
    expect(peakProjectiles).toBeLessThanOrEqual(SIM_LIMITS.maxProjectiles);
    expect(peakAreas).toBeLessThanOrEqual(SIM_LIMITS.maxAreas);

    // 01 §7 & 07 M4-3 budget: < 3ms locally; allow higher wall-clock margin on shared 2-vCPU CI runners
    const isCI = Boolean(
      (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.CI,
    );
    expect(avgMs).toBeLessThan(isCI ? 10.0 : 3.0);
  });
});
