import { describe, expect, it } from 'vitest';
import { FIREBALL_SKILL } from '../src/data/skills/fireball';
import { ICE_SKILL } from '../src/data/skills/ice';
import { MISSILE_SKILL } from '../src/data/skills/missile';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { spawnMonster } from '../src/sim/systems/spawnSystem';
import { applyHardCC, applySlow } from '../src/sim/systems/statusSystem';
import type { Monster, SkillDef } from '../src/sim/types';
import type { World } from '../src/sim/World';

function createTestWorld(skill: SkillDef, talents: string[] = [], seed = 42): World {
  const w = createBattleWorld(
    { seed, bare: true },
    {
      // Disable wave spawning & wall death in isolated skill tests
      updateWave: undefined,
      updateSpawn: undefined,
    },
  );
  w.player.critRate = 0; // exact deterministic damage verification
  const inst = w.learnSkill(skill, 0)!;
  for (const t of talents) {
    inst.addTalent(t);
  }
  w.recomputeAllSkills();
  return w;
}

function addDummy(
  w: World,
  x: number,
  y: number,
  hp = 5000,
  opts: { flying?: boolean; r?: number } = {},
): Monster {
  const m = spawnMonster(w, opts.flying ? 'bat' : 'slime', x, y, { hpOverride: hp });
  m.baseSpeed = 0;
  if (opts.r) m.r = opts.r;
  w.monsterGrid.rebuild(w.monsters);
  return m;
}

function stepSeconds(w: World, sec: number): void {
  const steps = Math.round(sec * 60);
  for (let i = 0; i < steps; i++) w.step(1 / 60);
}

describe('M1-4 Skill Engine Scheduling', () => {
  it('keeps skill off cooldown when no valid target exists and casts once target enters', () => {
    const w = createTestWorld(FIREBALL_SKILL);
    // Only flying bat -> fireball cannot hit air -> stays ready (cdLeft === 0)
    addDummy(w, 270, 400, 1000, { flying: true });
    stepSeconds(w, 0.5);
    expect(w.skills[0]!.cdLeft).toBe(0);
    expect(w.skills[0]!.castCount).toBe(0);

    // Add ground dummy -> casts within 0.15s and enters CD
    addDummy(w, 270, 400, 1000);
    stepSeconds(w, 0.15);
    expect(w.skills[0]!.castCount).toBe(1);
    expect(w.skills[0]!.cdLeft).toBeGreaterThan(0);
  });

  it('staggers simultaneous ready skills by 3 ticks (0.05s)', () => {
    const w = createTestWorld(MISSILE_SKILL);
    w.learnSkill(ICE_SKILL, 0);
    addDummy(w, 270, 400, 5000);

    const castTicks: Array<{ id: string; tick: number }> = [];
    w.events.on('cast', (ev) => castTicks.push({ id: ev.skillId, tick: w.tick }));

    stepSeconds(w, 0.1);
    expect(castTicks.length).toBeGreaterThanOrEqual(2);
    expect(castTicks[0]!.id).toBe('missile');
    expect(castTicks[1]!.id).toBe('ice');
    expect(castTicks[1]!.tick - castTicks[0]!.tick).toBe(3);
  });
});

describe('M1-4 Arcane Missile (all 12 talents)', () => {
  it('base missile homes onto flying or ground targets and deals 1.0 coef arcane damage', () => {
    const w = createTestWorld(MISSILE_SKILL);
    const bat = addDummy(w, 270, 520, 1000, { flying: true });
    stepSeconds(w, 0.6);
    expect(bat.hp).toBe(900);
  });

  it('multicast & multicast2 fire 1 and 2 extra delayed casts with 0.7 coef', () => {
    const w1 = createTestWorld(MISSILE_SKILL, ['multicast']);
    const d1 = addDummy(w1, 270, 520, 5000);
    stepSeconds(w1, 0.7);
    // 2 casts * 70 dmg = 140
    expect(d1.hp).toBe(5000 - 140);

    const w2 = createTestWorld(MISSILE_SKILL, ['multicast', 'multicast2']);
    const d2 = addDummy(w2, 270, 520, 5000);
    stepSeconds(w2, 0.8);
    // 3 casts * 70 dmg = 210
    expect(d2.hp).toBe(5000 - 210);
  });

  it('volley adds +1 projectile per stack at 0.9 coef', () => {
    const w = createTestWorld(MISSILE_SKILL, ['volley', 'volley']);
    const d = addDummy(w, 270, 520, 5000);
    w.step(1 / 60);
    expect(w.projectiles.length).toBe(3);
    stepSeconds(w, 0.6);
    // 3 * round(100 * 0.81) = 243
    expect(d.hp).toBe(5000 - 243);
  });

  it('amp adds +40% dmgPct per stack', () => {
    const w = createTestWorld(MISSILE_SKILL, ['amp', 'amp']);
    const d = addDummy(w, 270, 520, 5000);
    stepSeconds(w, 0.6);
    expect(d.hp).toBe(5000 - 180);
  });

  it('blast deals 0.5 coef AoE to nearby second dummy within radius 45', () => {
    const w = createTestWorld(MISSILE_SKILL, ['blast']);
    const primary = addDummy(w, 270, 540, 5000);
    const nearby = addDummy(w, 305, 540, 5000); // dist 35 <= 45 + r
    const far = addDummy(w, 420, 540, 5000); // far away
    stepSeconds(w, 0.6);
    expect(primary.hp).toBe(5000 - 150); // 100 direct + 50 blast
    expect(nearby.hp).toBe(5000 - 50);
    expect(far.hp).toBe(5000);
  });

  it('blastAmp increases blast coef x1.8 and radius x1.3', () => {
    const w = createTestWorld(MISSILE_SKILL, ['blast', 'blastAmp']);
    const primary = addDummy(w, 270, 540, 5000);
    const nearby = addDummy(w, 340, 540, 5000); // dist 70 <= 58.5 + 20 (r)
    stepSeconds(w, 0.6);
    expect(primary.hp).toBe(5000 - 190); // 100 + 90
    expect(nearby.hp).toBe(5000 - 90);
  });

  it('fireMissile turns blast to fire element and ignites for 3s at 0.2 coef/s', () => {
    const w = createTestWorld(MISSILE_SKILL, ['blast', 'fireMissile']);
    const d = addDummy(w, 270, 540, 5000);
    d.resist = { fire: 1.5 }; // verifies fire element multiplier applies to blast
    stepSeconds(w, 0.6);
    expect(d.burnT).toBeGreaterThan(2.0);
    // Wait full burn duration (3s -> 6 ticks of 0.1 coef * 1.5 fire weak = 15 each = 90)
    const hpAfterHit = d.hp;
    // Prevent a second cast while observing burn
    w.skills[0]!.cdLeft = 99;
    stepSeconds(w, 3.2);
    expect(d.hp).toBeLessThan(hpAfterHit - 60);
  });

  it('pierce allows missile to pass through first enemy and hit second', () => {
    const w = createTestWorld(MISSILE_SKILL, ['pierce']);
    const m1 = addDummy(w, 270, 560, 5000);
    const m2 = addDummy(w, 270, 480, 5000);
    w.skills[0]!.cdLeft = 0;
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99; // single cast only
    stepSeconds(w, 0.9);
    expect(m1.hp).toBe(4900);
    expect(m2.hp).toBe(4900);
  });

  it('split spawns 2 secondary homing missiles (0.4 coef) that hit another enemy', () => {
    const w = createTestWorld(MISSILE_SKILL, ['amp', 'split']);
    const m1 = addDummy(w, 270, 560, 5000);
    const m2 = addDummy(w, 330, 500, 5000);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSeconds(w, 0.9);
    // m1: 100 * 1.4 = 140; m2: 2 * round(40 * 1.4) = 112
    expect(m1.hp).toBe(5000 - 140);
    expect(m2.hp).toBe(5000 - 112);
  });

  it('splitBlast makes secondary missiles explode at 50% blast dmg, and splitAmp doubles split coef', () => {
    const w = createTestWorld(MISSILE_SKILL, ['amp', 'blast', 'split', 'splitBlast', 'splitAmp']);
    const m1 = addDummy(w, 270, 560, 5000);
    const m2 = addDummy(w, 350, 500, 5000);
    const m3 = addDummy(w, 380, 500, 5000); // within blast radius 45 of m2
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSeconds(w, 1.0);
    // m1 hit by primary (140 + 70 blast = 210); m2 hit by secondary missiles (coef 0.8 * 1.4 = 112 each); m3 takes secondary blast splash!
    expect(m1.hp).toBeLessThan(5000);
    expect(m2.hp).toBeLessThan(4800);
    expect(m3.hp).toBeLessThan(5000);
  });

  it('evo_storm trims CD x0.95, adds +2 count, evolves trail, and triggers 15% non-recursive bonus missile', () => {
    const w = createTestWorld(MISSILE_SKILL, ['multicast', 'multicast2', 'volley', 'amp', 'evo_storm'], 7);
    const inst = w.skills[0]!;
    expect(inst.evolved).toBe(true);
    expect(inst.finalCd).toBeCloseTo(MISSILE_SKILL.base.cd! * 0.95, 4);
    expect(inst.stats.count).toBe(4); // 1 + 1 volley + 2 evo

    let bonusSpawned = 0;
    addDummy(w, 270, 520, 500000);
    for (let i = 0; i < 600; i++) {
      w.step(1 / 60);
      for (const p of w.projectiles) {
        if (p.source === 'missile.bonus' && p.traveled < 15) bonusSpawned++;
      }
    }
    expect(bonusSpawned).toBeGreaterThan(0);
  });
});

describe('M1-4 Fireball (all 12 talents)', () => {
  it('base fireball hits densest ground target with direct (1.2) + explosion (0.85) and splashes neighbors', () => {
    const w = createTestWorld(FIREBALL_SKILL);
    const m1 = addDummy(w, 270, 520, 5000);
    const m2 = addDummy(w, 315, 520, 5000); // inside explodeRadius 60
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSeconds(w, 1.2);
    expect(m1.hp).toBe(5000 - 205); // 120 direct + 85 explosion
    expect(m2.hp).toBe(5000 - 85);
  });

  it('multicast & multicast2 queue 1 and 2 extra fireball casts', () => {
    const w = createTestWorld(FIREBALL_SKILL, ['multicast', 'multicast2']);
    const d = addDummy(w, 270, 520, 5000);
    stepSeconds(w, 1.4);
    // 3 fireballs * 205 = 615
    expect(d.hp).toBe(5000 - 615);
  });

  it('blast expands radius x1.4 and burst boosts explosion coef x1.6', () => {
    const w = createTestWorld(FIREBALL_SKILL, ['blast', 'burst']);
    // Give m1 elite rank (weight 3) so densest targets m1 directly; m2 sits at dist 95 (> base 60+20, <= 84+20)
    const m1 = addDummy(w, 270, 520, 5000);
    m1.rank = 'elite';
    const m2 = addDummy(w, 365, 520, 5000);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSeconds(w, 1.2);
    expect(m1.hp).toBe(5000 - 256); // 120 direct + 136 burst (85 * 1.6)
    expect(m2.hp).toBe(5000 - 136);
  });

  it('impact boosts direct coef x1.5 and knocks back target', () => {
    const w = createTestWorld(FIREBALL_SKILL, ['impact']);
    const d = addDummy(w, 270, 520, 5000);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSeconds(w, 1.0);
    expect(d.hp).toBe(5000 - 265); // 180 direct + 85 explosion
    expect(d.y).toBeLessThan(520);
  });

  it('ignite applies 6s burn (0.25 coef/s) and inferno doubles burn DPS', () => {
    const w = createTestWorld(FIREBALL_SKILL, ['blast', 'ignite', 'inferno']);
    const d = addDummy(w, 270, 520, 5000);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSeconds(w, 0.9);
    expect(d.burnT).toBeGreaterThan(5.0);
    expect(d.burnDps).toBeCloseTo(0.5, 4);
    const hpAfterExplosion = d.hp;
    stepSeconds(w, 2.0);
    // 2s * 0.5 coef * 100 ATK = 100 burn dmg
    expect(hpAfterExplosion - d.hp).toBe(100);
  });

  it('spread triggers AoE explosion and ignites neighbors when burning monster dies', () => {
    const w = createTestWorld(FIREBALL_SKILL, ['blast', 'ignite', 'spread']);
    const victim = addDummy(w, 270, 520, 200);
    const neighbor = addDummy(w, 315, 520, 5000);
    // Pre-ignite victim so even direct kill triggers spread
    victim.burnT = 4;
    victim.burnDps = 0.25;
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSeconds(w, 1.0);
    expect(victim.alive).toBe(false);
    // neighbor takes fireball explosion (85) + spread explosion (60) + burn!
    expect(neighbor.hp).toBeLessThanOrEqual(5000 - 145);
    expect(neighbor.burnT).toBeGreaterThan(0);
  });

  it('sparks emits 3 fire sparks on explosion', () => {
    const w = createTestWorld(FIREBALL_SKILL, ['sparks']);
    addDummy(w, 270, 520, 5000);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;

    let maxSparks = 0;
    for (let i = 0; i < 80; i++) {
      w.step(1 / 60);
      const sp = w.projectiles.filter((p) => p.kind === 'fireball_spark').length;
      if (sp > maxSparks) maxSparks = sp;
    }
    expect(maxSparks).toBe(3);
  });

  it('amp adds +40% dmgPct per stack', () => {
    const w = createTestWorld(FIREBALL_SKILL, ['amp']);
    const d = addDummy(w, 270, 520, 5000);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSeconds(w, 1.0);
    // (120 + 85) * 1.4 = 168 + 119 = 287
    expect(d.hp).toBe(5000 - 287);
  });

  it('evo_pyro pierces +2, explodes on EVERY hit, stuns 0.5s, and penetrate adds +2 more pierce', () => {
    const w = createTestWorld(FIREBALL_SKILL, ['blast', 'burst', 'impact', 'evo_pyro', 'penetrate']);
    expect(w.skills[0]!.evolved).toBe(true);
    expect(w.skills[0]!.stats.pierce).toBe(4);
    expect(w.skills[0]!.stats.size).toBeCloseTo(1.6, 4);

    // Line up 4 enemies directly in path from cast origin (300, WALL_Y+30) upward
    const m1 = addDummy(w, 300, 620, 5000);
    const m2 = addDummy(w, 300, 500, 5000);
    const m3 = addDummy(w, 300, 380, 5000);
    const m4 = addDummy(w, 300, 260, 5000);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;

    let explosions = 0;
    w.events.on('explosion', () => explosions++);

    stepSeconds(w, 1.5);
    expect(explosions).toBeGreaterThanOrEqual(4);
    expect(m1.hp).toBeLessThan(5000);
    expect(m2.hp).toBeLessThan(5000);
    expect(m3.hp).toBeLessThan(5000);
    expect(m4.hp).toBeLessThan(5000);
    // Stun applied (at least one was stunned; check last hit still stunned or check immediate)
    expect(m4.stunT).toBeGreaterThan(0);
  });
});

describe('M1-4 Ice Shard (all 11 talents)', () => {
  it('base ice shard hits flying/ground, pierces 1 (2 enemies total), and applies 30% slow for 2s', () => {
    const w = createTestWorld(ICE_SKILL);
    const m1 = addDummy(w, 300, 560, 5000);
    const m2 = addDummy(w, 300, 440, 5000);
    const m3 = addDummy(w, 300, 320, 5000);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSeconds(w, 0.9);
    expect(m1.hp).toBe(5000 - 95);
    expect(m2.hp).toBe(5000 - 95);
    expect(m3.hp).toBe(5000); // pierce 1 exhausted on m2
    expect(m1.slowPct).toBeCloseTo(0.3, 4);
    expect(m1.slowT).toBeGreaterThan(1.0);

    // Also verify anti-air capability against a flying bat
    const wAir = createTestWorld(ICE_SKILL);
    const bat = addDummy(wAir, 300, 660, 1000, { flying: true });
    stepSeconds(wAir, 0.35);
    expect(bat.hp).toBe(1000 - 95);
  });

  it('multicast & multicast2 fire 1 and 2 extra delayed casts', () => {
    const w = createTestWorld(ICE_SKILL, ['multicast', 'multicast2']);
    const d = addDummy(w, 300, 520, 5000);
    stepSeconds(w, 0.8);
    expect(d.hp).toBe(5000 - 285);
  });

  it('volley launches 3 shards in fan at 0.8 coef', () => {
    const w = createTestWorld(ICE_SKILL, ['volley']);
    addDummy(w, 300, 520, 5000);
    w.step(1 / 60);
    expect(w.projectiles.length).toBe(3);
    expect(w.projectiles[0]!.coef).toBeCloseTo(0.95 * 0.8, 4);
  });

  it('pierce adds +2 pierce per stack', () => {
    const w = createTestWorld(ICE_SKILL, ['pierce']);
    const m1 = addDummy(w, 300, 620, 5000);
    const m2 = addDummy(w, 300, 520, 5000);
    const m3 = addDummy(w, 300, 420, 5000);
    const m4 = addDummy(w, 300, 320, 5000);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSeconds(w, 1.0);
    // base pierce 1 + 2 = 3 -> hits all 4 targets
    expect(m1.hp).toBe(4905);
    expect(m2.hp).toBe(4905);
    expect(m3.hp).toBe(4905);
    expect(m4.hp).toBe(4905);
  });

  it('frost freezes target for 0.8s', () => {
    const w = createTestWorld(ICE_SKILL, ['frost']);
    const d = addDummy(w, 300, 540, 5000);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSeconds(w, 0.5);
    expect(d.freezeT).toBeGreaterThan(0.5);
  });

  it('amp adds +40% dmgPct per stack', () => {
    const w = createTestWorld(ICE_SKILL, ['amp']);
    const d = addDummy(w, 300, 540, 5000);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSeconds(w, 0.6);
    // 95 * 1.4 = 133
    expect(d.hp).toBe(5000 - 133);
  });

  it('heavy scales size x1.5, coef x1.5, speed x0.8, and knocks back 30', () => {
    const w = createTestWorld(ICE_SKILL, ['pierce', 'heavy']);
    const inst = w.skills[0]!;
    expect(inst.stats.size).toBeCloseTo(1.5, 4);
    expect(inst.stats.speed).toBeCloseTo(700 * 0.8, 4);
    const d = addDummy(w, 300, 540, 5000);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSeconds(w, 0.7);
    // 100 * 0.95 * 1.5 = 142.49999999999997 -> Math.round = 142
    expect(d.hp).toBe(5000 - 142);
    expect(d.y).toBeLessThan(540);
  });

  it('impact knocks back 50 and triggers ice burst (r=40, 0.5 coef) on frozen target', () => {
    const w = createTestWorld(ICE_SKILL, ['impact']);
    const frozen = addDummy(w, 300, 540, 5000);
    const neighbor = addDummy(w, 335, 540, 5000);
    applyHardCC(w, frozen, 'freeze', 2.0);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSeconds(w, 0.6);
    expect(frozen.y).toBeLessThan(540);
    expect(frozen.hp).toBe(5000 - 145); // 95 direct + 50 burst
    expect(neighbor.hp).toBe(5000 - 50);
  });

  it('frostbite deals x1.5 conditional damage against slowed/frozen targets', () => {
    const w = createTestWorld(ICE_SKILL, ['frostbite']);
    const slowed = addDummy(w, 300, 540, 5000);
    applySlow(w, slowed, 0.3, 3.0);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSeconds(w, 0.6);
    // round(95 * 1.5) = 143
    expect(slowed.hp).toBe(5000 - 143);
  });

  it('split spawns 3 small ice shards in a 60 deg fan when primary ice expires', () => {
    const w = createTestWorld(ICE_SKILL, ['split']);
    addDummy(w, 300, 560, 5000);
    addDummy(w, 300, 480, 5000); // exhausts pierce 1 here
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;

    let maxSplits = 0;
    for (let i = 0; i < 60; i++) {
      w.step(1 / 60);
      const sp = w.projectiles.filter((p) => p.kind === 'ice_split').length;
      if (sp > maxSplits) maxSplits = sp;
    }
    expect(maxSplits).toBe(3);
  });

  it('evo_tri turns every cast into 3 parallel shards spaced 18px apart and adds +0.5s freeze', () => {
    const w = createTestWorld(ICE_SKILL, ['amp', 'pierce', 'frost', 'evo_tri']);
    expect(w.skills[0]!.evolved).toBe(true);
    expect(w.skills[0]!.stats.freeze).toBeCloseTo(1.3, 4);
    addDummy(w, 300, 500, 5000);
    w.step(1 / 60);
    expect(w.projectiles.length).toBe(3);
    // All 3 share the exact same flight angle (parallel)
    expect(w.projectiles[0]!.angle).toBeCloseTo(w.projectiles[1]!.angle, 5);
    expect(w.projectiles[1]!.angle).toBeCloseTo(w.projectiles[2]!.angle, 5);
  });
});
