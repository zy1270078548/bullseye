import { describe, expect, it } from 'vitest';
import { spawnBallLightningAt } from '../src/sim/skills/behaviors/ball';
import { advance, cast, evolve, field, target } from './evolutionField';

describe('Branch effects in combat', () => {
  it('破阵星矛 focuses the high-HP target through a blocker', () => {
    const w = field('missile');
    evolve(w, 'missile', 1);
    const blocker = target(w, 300, 605, 10000);
    const back = target(w, 300, 340);
    cast(w);
    expect(w.projectiles.length).toBeGreaterThan(1);
    advance(w, 0.35);
    expect(blocker.hp).toBeLessThan(10000);
    expect(w.projectiles.every((p) => p.targetId === back.id)).toBe(true);
    advance(w, 0.6);
    expect(back.hp).toBeLessThan(50000);
  });

  it('燎原火海 keeps damaging new ground enemies, credited to fireball', () => {
    const w = field('fireball');
    evolve(w, 'fireball', 1);
    target(w);
    cast(w);
    advance(w, 1);
    const zone = w.areas.find((a) => a.kind === 'fire_zone')!;
    expect(zone.skillId).toBe('fireball');
    const entrant = target(w, zone.x, zone.y);
    const before = w.stats.damageBySkill.fireball!;
    advance(w, 0.5);
    expect(entrant.hp).toBeLessThan(50000);
    expect(w.stats.damageBySkill.fireball).toBeGreaterThan(before);
    expect(w.stats.damageBySkill.meteor ?? 0).toBe(0);
    advance(w, 2.5);
    expect(w.areas.some((a) => a.kind === 'fire_zone')).toBe(false);
  });

  it('冰晶碎爆 consumes exactly three marks on the same enemy to hit its neighbors', () => {
    const w = field('ice');
    evolve(w, 'ice', 1);
    const front = target(w);
    const neighbor = target(w, 390, 470);
    cast(w);
    cast(w);
    advance(w, 0.6);
    expect(front.iceMarks).toBe(2);
    expect(neighbor.hp).toBe(50000);
    cast(w);
    advance(w, 0.6);
    expect(front.iceMarks).toBe(0);
    expect(neighbor.hp).toBeLessThan(50000);
  });

  it('伏雷阵 waits in front of the strike and discharges once on entry', () => {
    const w = field('thunder');
    evolve(w, 'thunder', 1);
    const first = target(w);
    cast(w);
    advance(w, 0.6);
    const trap = w.areas.find((a) => a.kind === 'thunder_trap')!;
    expect(trap.y).toBeGreaterThan(first.y);
    const entrant = target(w, trap.x, trap.y, 50000, true);
    advance(w, 0.05);
    expect(entrant.hp).toBeLessThan(50000);
    expect(entrant.paralyzeT).toBeGreaterThan(0);
    expect(w.areas.some((a) => a.kind === 'thunder_trap')).toBe(false);
  });

  it('横断防线 sweeps one row and pushes both ends back', () => {
    const w = field('log');
    evolve(w, 'log', 1);
    const left = target(w, 100, 680);
    const right = target(w, 400, 680);
    const rear = target(w, 300, 490);
    cast(w);
    advance(w, 1.3);
    expect(left.y).toBeLessThan(680);
    expect(right.y).toBeLessThan(680);
    expect(rear.hp).toBe(50000);
  });

  it('熔光烙印 builds vulnerability, caps and expires', () => {
    const w = field('pulse');
    evolve(w, 'pulse', 1);
    const m = target(w);
    cast(w);
    advance(w, 0.5);
    expect(m.vulns[0]?.pct).toBeCloseTo(0.18);
    advance(w, 2);
    expect(m.vulns[0]?.pct).toBeCloseTo(0.54);
    advance(w, 2.5);
    expect(m.vulns).toHaveLength(0);
  });

  it.each([0, 1] as const)('a pre-existing T5 sweep survives pulse route %i', (route) => {
    const w = field('pulse');
    w.addSkillTalent('pulse', 'sweeping');
    evolve(w, 'pulse', route);
    target(w);
    cast(w);
    const sweep = w.areas.find((a) => a.kind === 'pulse_beam')!;
    const start = sweep.x;
    advance(w, 0.5);
    expect(sweep.x).toBeGreaterThan(start);
    if (route === 0) expect(w.areas.some((a) => a.kind === 'pulse_wave')).toBe(true);
    else expect(w.monsters[0]!.vulns.some((v) => v.source === 'pulse.sear')).toBe(true);
  });

  it('聚能贯星 rewards each second locked on one enemy', () => {
    const w = field('focus');
    evolve(w, 'focus', 0);
    target(w);
    const bursts: number[] = [];
    w.events.on('hit', ({ amount }) => {
      if (amount >= 500) bursts.push(amount);
    });
    cast(w);
    advance(w, 0.95);
    expect(bursts).toHaveLength(0);
    advance(w, 2.6);
    expect(bursts).toHaveLength(3);
  });

  it('跃迁光束 extends on kills and spends its burst on the new target', () => {
    const w = field('focus');
    evolve(w, 'focus', 1);
    target(w, 300, 620, 1);
    const next = target(w, 300, 450);
    cast(w);
    const beam = w.areas[0]!;
    const base = beam.hitsTotal;
    advance(w, 0.12);
    expect(beam.hitsTotal).toBe(base + 4);
    expect(beam.targetId).toBe(next.id);
    const burst = 50000 - next.hp;
    const before = next.hp;
    advance(w, 0.1);
    expect(burst).toBe(6 * (before - next.hp));
  });

  it('跃迁光束 caps its duration even through a long kill streak', () => {
    const w = field('focus');
    evolve(w, 'focus', 1);
    for (let i = 0; i < 8; i++) target(w, 300, 660 - i * 26, 1);
    target(w, 300, 400);
    cast(w);
    const beam = w.areas[0]!;
    const base = beam.hitsTotal;
    advance(w, 1);
    expect(w.stats.kills).toBe(8);
    expect(beam.hitsTotal).toBe(base + 16);
  });

  it('极地冰原 slows ground enemies after the original wave is gone', () => {
    const w = field('nova');
    evolve(w, 'nova', 1);
    target(w);
    cast(w);
    advance(w, 0.8);
    const grounded = target(w);
    const air = target(w, 300, 500, 50000, true);
    advance(w, 0.25);
    expect(grounded.hp).toBeLessThan(50000);
    expect(grounded.slowPct).toBe(0.6);
    expect(air.hp).toBe(50000);
  });

  it('回流雷链 sends each chain back to damage its first target', () => {
    const w = field('chain');
    evolve(w, 'chain', 1);
    const first = target(w, 300, 520);
    const last = target(w, 315, 405);
    target(w, 250, 440);
    cast(w);
    expect(w.areas).toHaveLength(2);
    for (const { segments } of w.areas) {
      expect(segments).toHaveLength(4);
      expect(segments.at(-1)).toMatchObject({ x2: segments[0]!.x2, y2: segments[0]!.y2 });
    }
    expect(first.hp).toBeLessThan(last.hp);
  });

  it('震地陨星 converts extra meteors to damage and pushes enemies outside the core', () => {
    const w = field('meteor');
    evolve(w, 'meteor', 1);
    const core = target(w);
    cast(w);
    expect(w.areas).toHaveLength(1);
    const impact = w.areas[0]!;
    expect(impact.coef).toBeGreaterThan(w.skills[0]!.stats.coef);
    const y = impact.y - (impact.r + impact.explodeRadius) / 2;
    const outer = target(w, 300, y);
    advance(w, 0.75);
    expect(core.hp).toBeLessThan(outer.hp);
    expect(outer.hp).toBeLessThan(50000);
    expect(outer.y).toBeLessThan(y);
  });

  it('定风眼 anchors both funnels and converts haste to suction', () => {
    const w = field('tornado');
    w.addSkillTalent('tornado', 'haste');
    evolve(w, 'tornado', 1);
    const m = target(w);
    cast(w);
    const positions = w.areas.map((a) => [a.x, a.y]);
    expect(positions).toHaveLength(2);
    expect(w.areas[0]!.pullForce).toBeGreaterThan(w.skills[0]!.stats.pullForce);
    advance(w, 3);
    expect(w.areas.map((a) => [a.x, a.y])).toEqual(positions);
    expect(m.hp).toBeLessThan(50000);
  });

  it('深袭重弹 bypasses the front and delays its first explosion before bouncing', () => {
    const w = field('grenade');
    evolve(w, 'grenade', 0);
    const front = target(w, 300, 680);
    const rear = target(w, 300, 440);
    cast(w);
    advance(w, 1);
    expect(w.projectiles[0]!.y).toBe(rear.y);
    expect(rear.hp).toBe(50000);
    advance(w, 0.45);
    expect(rear.hp).toBeLessThan(50000);
    expect(front.hp).toBe(50000);
    expect(w.projectiles[0]!.source).toBe('grenade.bounce');
  });

  it('守城地雷 ignores fliers and stuns the first ground enemy to approach', () => {
    const w = field('grenade');
    evolve(w, 'grenade', 1);
    target(w, 300, 440);
    cast(w);
    advance(w, 0.9);
    const mine = w.projectiles[0]!;
    expect(w.layout.WALL_Y - mine.y).toBeLessThanOrEqual(110);
    const air = target(w, mine.x, mine.y, 50000, true);
    advance(w, 0.2);
    expect(mine.source).toBe('grenade.mine');
    const entrant = target(w, mine.x, mine.y);
    advance(w, 0.05);
    expect(air.hp).toBe(50000);
    expect(entrant.stunT).toBeGreaterThan(0);
    expect(mine.source).toBe('grenade.bounce');
  });

  it('守城地雷 explodes after five seconds on the ground even without a trigger', () => {
    const w = field('grenade');
    evolve(w, 'grenade', 1);
    target(w, 300, 440);
    cast(w);
    const mine = w.projectiles[0]!;
    advance(w, mine.flightTime + 4.9);
    expect(mine.source).toBe('grenade.mine');
    advance(w, 0.15);
    expect(mine.source).toBe('grenade.bounce');
  });

  it('回旋风刃 hits the same enemy once more on return', () => {
    const w = field('hurricane');
    evolve(w, 'hurricane', 1);
    const m = target(w);
    cast(w);
    advance(w, 2.5);
    const before = m.hp;
    expect(before).toBeLessThan(50000);
    expect(w.projectiles[0]!.returnLeg).toBe(true);
    advance(w, 2.5);
    expect(m.hp).toBeLessThan(before);
    expect(w.projectiles).toHaveLength(0);
  });

  it('连锁电网 connects successive bounces and hits independently of its orb', () => {
    const w = field('ball');
    evolve(w, 'ball', 1);
    const orb = spawnBallLightningAt(w, w.skills[0]!, 60, 420, Math.PI)!;
    advance(w, 2.15);
    const web = w.areas.find((a) => a.kind === 'lightning_web')!;
    expect(web.segments[0]!.x2 - web.segments[0]!.x1).toBeGreaterThan(400);
    orb.alive = false;
    const middle = target(w, 270, 420);
    const far = target(w, 270, 500);
    advance(w, 0.43);
    expect(middle.hp).toBeLessThan(50000);
    expect(middle.paralyzeT).toBeGreaterThan(0);
    expect(far.hp).toBe(50000);
  });
});
