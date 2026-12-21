import { describe, expect, it } from 'vitest';
import { HURRICANE_SKILL } from '../src/data/skills/hurricane';
import { ICE_SKILL } from '../src/data/skills/ice';
import { NOVA_SKILL } from '../src/data/skills/nova';
import { TORNADO_SKILL } from '../src/data/skills/tornado';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { applyDamage } from '../src/sim/systems/damageSystem';
import { spawnMonster } from '../src/sim/systems/spawnSystem';
import { applyHardCC } from '../src/sim/systems/statusSystem';
import type { Monster, SkillDef } from '../src/sim/types';
import type { World } from '../src/sim/World';

function createSkillWorld(skill: SkillDef, talents: string[] = [], seed = 42): World {
  const w = createBattleWorld(
    { seed, bare: true },
    { updateWave: undefined, updateSpawn: undefined },
  );
  w.player.critRate = 0;
  const inst = w.learnSkill(skill, 0)!;
  for (const t of talents) inst.addTalent(t);
  w.recomputeAllSkills();
  return w;
}

function addDummy(w: World, x: number, y: number, hp = 5000, flying = false): Monster {
  const m = spawnMonster(w, flying ? 'bat' : 'slime', x, y, { hpOverride: hp });
  m.baseSpeed = 0;
  w.monsterGrid.rebuild(w.monsters);
  return m;
}

function stepSec(w: World, sec: number): void {
  const n = Math.round(sec * 60);
  for (let i = 0; i < n; i++) w.step(1 / 60);
}

describe('M2-3 Frost Nova (all 10 talents)', () => {
  it('casts Ice Crystal Cluster on densest ground enemy within mid-long range (~580), freezes & slows, ignores air', () => {
    const w = createSkillWorld(NOVA_SKILL);
    const far = addDummy(w, 270, w.layout.WALL_Y - 680, 5000, false); // outside 580 range
    const airNear = addDummy(w, 270, w.layout.WALL_Y - 300, 5000, true);
    stepSec(w, 0.3);
    expect(w.skills[0]!.castCount).toBe(0);
    expect(w.skills[0]!.cdLeft).toBe(0);

    // Ground target at mid-long range (420px from wall, well within 580 range like Thunder!)
    const target = addDummy(w, 270, w.layout.WALL_Y - 420, 5000, false);
    stepSec(w, 0.5);
    expect(w.skills[0]!.castCount).toBe(1);
    expect(target.hp).toBe(4900);
    expect(target.freezeT).toBeGreaterThan(0.5);
    expect(target.slowPct).toBeCloseTo(0.4, 4);
    expect(far.hp).toBe(5000);
    expect(airNear.hp).toBe(5000);
  });

  it('amp, range, multicast, cdr, deepFreeze, heart, and evo_zero scale inner dmg x2.5, freeze x2, and +25% vuln', () => {
    const w = createSkillWorld(NOVA_SKILL, [
      'amp',
      'range',
      'multicast',
      'cdr',
      'deepFreeze',
      'heart',
      'evo_zero',
    ]);
    const inst = w.skills[0]!;
    expect(inst.evolved).toBe(true);
    expect(inst.finalCd).toBeCloseTo(NOVA_SKILL.base.cd! * 0.75, 4);
    expect(inst.stats.radius).toBeCloseTo(120 * 1.8, 4);

    // Place a tight cluster at (270, WALL_Y - 300) so nova erupts right on `inner`, with `outer` 145px away (within 216 radius, outside 40% = 86.4 inner core)
    const inner = addDummy(w, 270, w.layout.WALL_Y - 300, 10000);
    addDummy(w, 276, w.layout.WALL_Y - 300, 10000); // anchor densest center on inner
    const outer = addDummy(w, 270 + 145, w.layout.WALL_Y - 300, 10000);
    w.step(1 / 60);
    inst.cdLeft = 99;
    w.pendingCasts.length = 0; // inspect single wave cleanly
    stepSec(w, 0.45);

    // Inner: 100 * 1.8 (amp+deepFreeze) * 2.5 (heart) = 450
    expect(inner.hp).toBe(10000 - 450);
    // Outer: 100 * 1.8 = 180
    expect(outer.hp).toBe(10000 - 180);
    // Evo Zero: inner freeze 3.0 * 2 = 6.0s vs outer 3.0s, and +25% vuln applied!
    expect(inner.freezeT).toBeGreaterThan(5.0);
    expect(outer.freezeT).toBeLessThan(3.1);
    expect(inner.vulns.some((v) => v.source === 'nova.evoZero' && v.pct === 0.25)).toBe(true);
  });

  it('bite deals 1%/s maxHp ice DoT to frozen normal enemies and 0.3%/s to Boss', () => {
    const w = createSkillWorld(NOVA_SKILL, ['bite']);
    w.skills[0]!.cdLeft = 99;
    const m = addDummy(w, 270, 400, 10000);
    const boss = addDummy(w, 350, 400, 100000);
    boss.rank = 'boss';
    boss.ccScale = 1; // let test hold freeze cleanly for 1s
    applyHardCC(w, m, 'freeze', 2.0);
    applyHardCC(w, boss, 'freeze', 2.0);

    stepSec(w, 1.0);
    // Normal: 1% of 10000 = 100; Boss: 0.3% of 100000 = 300
    expect(m.hp).toBe(10000 - 100);
    expect(boss.hp).toBe(100000 - 300);
  });

  it('crystal spawns 2 small ice shards on frozen kill, and mastery cuts both ice and nova CD x0.75', () => {
    const w = createSkillWorld(NOVA_SKILL, ['crystal', 'mastery']);
    const ice = w.learnSkill(ICE_SKILL, 99)!;
    w.recomputeAllSkills();
    expect(w.skills[0]!.finalCd).toBeCloseTo(NOVA_SKILL.base.cd! * 0.75, 4);
    expect(ice.finalCd).toBeCloseTo(ICE_SKILL.base.cd! * 0.75, 4);

    const frozen = addDummy(w, 270, 400, 50);
    addDummy(w, 340, 400, 5000);
    applyHardCC(w, frozen, 'freeze', 2.0);
    applyDamage(w, frozen, {
      skillId: 'ice',
      source: 'ice',
      element: 'ice',
      delivery: 'projectile',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 1,
    });
    expect(w.projectiles.filter((p) => p.source === 'nova.crystal').length).toBe(2);
  });
});

describe('M2-3 Tornado (all 10 talents)', () => {
  it('base tornado spawns in densest area within 400 of wall, ticks wind dmg, pulls normal but NOT elite/boss', () => {
    const w = createSkillWorld(TORNADO_SKILL);
    const norm = addDummy(w, 220, w.layout.WALL_Y - 180, 5000);
    const boss = addDummy(w, 330, w.layout.WALL_Y - 180, 50000);
    boss.rank = 'boss';
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    expect(w.areas.some((a) => a.kind === 'tornado')).toBe(true);

    const normX0 = norm.x;
    const bossX0 = boss.x;
    stepSec(w, 0.4);
    expect(norm.x).not.toBe(normX0); // pulled!
    expect(boss.x).toBe(bossX0); // boss immune to pull
    expect(boss.hp).toBeLessThan(50000); // still takes wind cutting damage
  });

  it('double, time, suction, size, amp, assault (pulls elites), haste, converge, lightning, and evo_super split', () => {
    const w = createSkillWorld(TORNADO_SKILL, [
      'double',
      'time',
      'suction',
      'size',
      'amp',
      'assault',
      'haste',
      'converge',
      'lightning',
      'evo_super',
    ]);
    const inst = w.skills[0]!;
    expect(inst.evolved).toBe(true);
    expect(inst.stats.count).toBe(2);
    expect(inst.stats.duration).toBeCloseTo(7.0, 4); // 4 + 2 time + 1 evo
    expect(inst.stats.moveSpeed).toBeCloseTo(45 * 2.5, 4);

    // Elite pulled when assault is active
    const elite = addDummy(w, 210, w.layout.WALL_Y - 150, 50000);
    elite.rank = 'elite';
    addDummy(w, 300, w.layout.WALL_Y - 150, 50000);

    let sawLightning = false;
    w.events.on('lightning', () => {
      sawLightning = true;
    });

    w.step(1 / 60);
    inst.cdLeft = 99;
    expect(w.areas.filter((a) => a.kind === 'tornado').length).toBe(2);

    const ex0 = elite.x;
    stepSec(w, 0.7);
    expect(elite.x).not.toBe(ex0);
    expect(sawLightning).toBe(true);

    // Fast-forward to expiry -> triggers converge burst AND splits each primary into 2 mini tornadoes!
    const tornados = w.areas.filter((a) => a.kind === 'tornado');
    for (const tn of tornados) tn.age = tn.duration - 0.02;
    stepSec(w, 0.06);
    const minis = w.areas.filter((a) => a.kind === 'tornado' && a.alive);
    expect(minis.length).toBe(4); // 2 primaries * 2 minis
  });
});

describe('M2-3 Hurricane (all 10 talents)', () => {
  it('base hurricane is non-interceptable, hits air & ground with infinite pierce and knockback', () => {
    const w = createSkillWorld(HURRICANE_SKILL);
    const m1 = addDummy(w, 270, 560, 5000, false);
    m1.interceptProjectile = true; // wind blade cannot be intercepted!
    const m2 = addDummy(w, 270, 400, 5000, true);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSec(w, 1.5);
    expect(m1.hp).toBe(5000 - 120);
    expect(m2.hp).toBe(5000 - 120);
    expect(m1.y).toBeLessThan(560);

    // Regression: off-center near-wall cluster on far-left lane (x=90, y=620) must be aimed directly and hit!
    const wSide = createSkillWorld(HURRICANE_SKILL);
    const leftNear = addDummy(wSide, 90, 620, 5000, false);
    wSide.step(1 / 60);
    wSide.skills[0]!.cdLeft = 99;
    stepSec(wSide, 1.2);
    expect(leftNear.hp).toBe(5000 - 120);
  });

  it('multicast, gather (mini tornado), pierce, vacuum, collapse (stun), turbulence (cap 6), drag, assault, amp, evo_gale', () => {
    const w = createSkillWorld(HURRICANE_SKILL, [
      'multicast',
      'gather',
      'pierce',
      'vacuum',
      'collapse',
      'turbulence',
      'drag',
      'assault',
      'amp',
      'evo_gale',
    ]);
    w.learnSkill(TORNADO_SKILL, 99);
    w.recomputeAllSkills();

    const inst = w.skills[0]!;
    expect(inst.evolved).toBe(true);
    expect(inst.stats.width).toBeCloseTo(70 * 1.4 * 1.5, 4);

    // Line of enemies in center column
    const elite = addDummy(w, 290, 620, 50000);
    elite.rank = 'elite';
    for (let i = 0; i < 8; i++) {
      addDummy(w, 290 + (i % 2 === 0 ? -10 : 10), 560 - i * 40, 50000);
    }

    w.step(1 / 60);
    inst.cdLeft = 99;
    w.pendingCasts.length = 0; // inspect 1 blade cleanly

    let sawMiniTornado = false;
    let sawMiniBlade = false;
    let sawEliteStunned = false;
    for (let step = 0; step < 90; step++) {
      w.step(1 / 60);
      if (w.areas.some((a) => a.kind === 'tornado')) sawMiniTornado = true;
      if (w.projectiles.some((p) => p.kind === 'hurricane_mini')) sawMiniBlade = true;
      if (elite.stunT > 0) sawEliteStunned = true;
    }

    expect(sawMiniTornado).toBe(true); // gather
    expect(sawMiniBlade).toBe(true); // turbulence + evo_gale side blades
    expect(elite.slowPct).toBeCloseTo(0.4, 4); // drag
    expect(sawEliteStunned).toBe(true); // collapse
    expect(elite.hp).toBeLessThan(50000 - 300); // assault x2 + amp + vacuum
  });
});
