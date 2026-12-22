import { describe, expect, it } from 'vitest';
import { FIREBALL_SKILL } from '../src/data/skills/fireball';
import { GRENADE_SKILL } from '../src/data/skills/grenade';
import { ICE_SKILL } from '../src/data/skills/ice';
import { LOG_SKILL } from '../src/data/skills/log';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { generateOffers } from '../src/sim/offers/offerGenerator';
import { spawnMonster } from '../src/sim/systems/spawnSystem';
import { applyHardCC } from '../src/sim/systems/statusSystem';
import { startWave } from '../src/sim/systems/waveSystem';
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

describe('M2-2 Rolling Log (all 12 talents)', () => {
  it('base log rolls vertically upward from WALL_Y-20, hits ground once with knockback & slow, skips flying, shatters on intercept', () => {
    const w = createSkillWorld(LOG_SKILL);
    const ground = addDummy(w, 270, 560, 5000, false);
    const bat = addDummy(w, 270, 520, 5000, true);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    expect(w.projectiles[0]!.vy).toBeLessThan(0); // rolls upward!

    stepSec(w, 1.5);
    expect(ground.hp).toBe(5000 - 150);
    expect(ground.y).toBeLessThan(560);
    expect(ground.slowPct).toBeCloseTo(0.3, 4);
    expect(bat.hp).toBe(5000); // ground-only

    // Intercepting boss shatters log
    const wInt = createSkillWorld(LOG_SKILL);
    const earth = addDummy(wInt, 270, 620, 5000);
    earth.interceptProjectile = true;
    const behind = addDummy(wInt, 270, 420, 5000);
    wInt.step(1 / 60);
    wInt.skills[0]!.cdLeft = 99;
    stepSec(wInt, 1.8);
    expect(earth.hp).toBe(5000);
    expect(behind.hp).toBe(5000);
  });

  it('multicast & multicast2 roll 2 and 3 logs sequentially across columns', () => {
    const w = createSkillWorld(LOG_SKILL, ['multicast', 'multicast2']);
    const d1 = addDummy(w, 150, 520, 5000);
    const d2 = addDummy(w, 390, 520, 5000);
    let casts = 0;
    w.events.on('cast', () => casts++);
    stepSec(w, 1.6);
    expect(casts).toBe(3);
    expect(d1.hp).toBeLessThan(5000);
    expect(d2.hp).toBeLessThan(5000);
  });

  it('extend, giant, amp, cdr, cripple, and maim scale stats and conditional damage properly', () => {
    const w = createSkillWorld(LOG_SKILL, ['extend', 'giant', 'amp', 'cdr', 'cripple', 'maim']);
    const inst = w.skills[0]!;
    expect(inst.finalCd).toBeCloseTo(LOG_SKILL.base.cd! * 0.8, 4);
    expect(inst.stats.length).toBeCloseTo(110 * 1.4 * 1.6, 4);
    expect(inst.stats.width).toBeCloseTo(22 * 1.6, 4);
    expect(inst.stats.slowPct).toBeCloseTo(0.4, 4);
    expect(inst.stats.slowDur).toBeCloseTo(6.0, 4);

    const elite = addDummy(w, 270, 600, 5000);
    elite.rank = 'elite';
    w.step(1 / 60);
    inst.cdLeft = 99;
    stepSec(w, 1.2);
    // coef 1.5 * 1.6 = 2.4 -> raw 240 * skillAmp 1.4 * maim 2 = 672
    expect(elite.hp).toBe(5000 - 672);
  });

  it('shatter deals x5 conditional damage to frozen targets', () => {
    const w = createSkillWorld(LOG_SKILL, ['shatter']);
    const frozen = addDummy(w, 270, 600, 5000);
    applyHardCC(w, frozen, 'freeze', 3.0);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSec(w, 1.2);
    // 150 * 5 = 750
    expect(frozen.hp).toBe(5000 - 750);
  });

  it('ignite burns hit enemies for 5s at 0.3 coef/s', () => {
    const w = createSkillWorld(LOG_SKILL, ['extend', 'ignite']);
    const d = addDummy(w, 270, 620, 5000);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSec(w, 1.0);
    expect(d.burnT).toBeGreaterThan(4.0);
    expect(d.burnDps).toBeCloseTo(0.3, 4);
  });

  it('enforces 3-way mutual exclusion among giant, shatter, and ignite in offerGenerator', () => {
    const w = createBattleWorld({ seed: 9, bare: true });
    w.learnSkill(LOG_SKILL, 0);
    w.learnSkill(FIREBALL_SKILL, 0);
    w.learnSkill(ICE_SKILL, 0);
    w.addSkillTalent('ice', 'frost');
    w.addSkillTalent('log', 'extend');
    w.addSkillTalent('log', 'giant');

    for (let i = 0; i < 300; i++) {
      const offers = generateOffers(w);
      for (const o of offers) {
        if (o.kind === 'talent' && o.skillId === 'log') {
          expect(o.talentId).not.toBe('shatter');
          expect(o.talentId).not.toBe('ignite');
        }
      }
    }
  });

  it('reserve auto-triggers when ground enemy enters 200px of wall, max 3 times per wave with 3s CD', () => {
    const w = createSkillWorld(LOG_SKILL, ['extend', 'cripple', 'reserve']);
    const inst = w.skills[0]!;
    inst.cdLeft = 999; // disable normal cast so ONLY reserve can fire

    // Enemy far from wall (> 200px) -> does NOT trigger
    const d = addDummy(w, 270, w.layout.WALL_Y - 350, 50000);
    stepSec(w, 0.5);
    expect(inst.reserveUsedThisWave).toBe(0);

    // Move enemy within 200px of wall -> triggers 1st immediately, 2nd at +3s, 3rd at +6s, capped at 3!
    d.y = w.layout.WALL_Y - 120;
    w.monsterGrid.rebuild(w.monsters);
    for (let t = 0; t < 12; t++) {
      d.y = w.layout.WALL_Y - 120; // keep near wall against knockback
      stepSec(w, 1.0);
    }
    expect(inst.reserveUsedThisWave).toBe(3);

    // Next wave resets the per-wave counter
    startWave(w, 2);
    expect(inst.reserveUsedThisWave).toBe(0);
  });

  it('evo_chain adds +1 log per cast and reverses downward from SPAWN_Y for 70% damage without knockback', () => {
    const w = createSkillWorld(LOG_SKILL, ['multicast', 'multicast2', 'amp', 'evo_chain']);
    expect(w.skills[0]!.evolved).toBe(true);
    const d = addDummy(w, 270, 500, 5000);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    expect(w.projectiles.length).toBe(2);

    // Let logs roll up to SPAWN_Y and return down through d (~5.5s total)
    stepSec(w, 5.5);
    // 1st leg hits (210 dmg), return leg hits again (147 dmg) -> total > 350 (both logs hit if same col)
    expect(d.hp).toBeLessThanOrEqual(5000 - 357);
  });
});

describe('M2-2 Grenade (all 8 talents)', () => {
  it('base grenade flies parabolically (cannot be intercepted), explodes at densest ground point with knockback', () => {
    const w = createSkillWorld(GRENADE_SKILL);
    const boss = addDummy(w, 270, 500, 5000);
    boss.interceptProjectile = true; // grenade is instant delivery, NOT intercepted!
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSec(w, 0.7);
    expect(boss.hp).toBe(5000 - 185);
    expect(boss.y).toBeLessThan(500);
  });

  it('multicast throws extra delayed grenades, cdr x0.8, amp +40%, range x1.4, stun 0.8s', () => {
    const w = createSkillWorld(GRENADE_SKILL, ['multicast', 'cdr', 'amp', 'range', 'stun']);
    expect(w.skills[0]!.finalCd).toBeCloseTo(GRENADE_SKILL.base.cd! * 0.8, 4);
    expect(w.skills[0]!.stats.explodeRadius).toBeCloseTo(70 * 1.4, 4);

    const d = addDummy(w, 270, 500, 5000);
    let casts = 0;
    w.events.on('cast', () => casts++);
    stepSec(w, 0.9);
    expect(casts).toBe(2);
    expect(d.stunT).toBeGreaterThan(0);
    expect(d.hp).toBe(5000 - Math.round(185 * 1.4) * 2);
  });

  it('bounce hops forward 80px and detonates a second time at 60% damage and 80% radius', () => {
    const w = createSkillWorld(GRENADE_SKILL, ['bounce']);
    const front = addDummy(w, 270, 500, 5000);
    front.rank = 'elite'; // densest targets front at y=500
    const back = addDummy(w, 270, 420, 5000); // 80px upward -> caught by bounce!
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;

    let explosions = 0;
    w.events.on('explosion', () => explosions++);
    stepSec(w, 1.1);
    expect(explosions).toBe(2);
    // back hit by 2nd explosion (185 * 0.6 = 111)
    expect(back.hp).toBeLessThanOrEqual(5000 - 111);
  });

  it('doom adds +100% dmgPct and emits 6 shrapnel pieces on explosion', () => {
    const w = createSkillWorld(GRENADE_SKILL, ['range', 'bounce', 'doom']);
    addDummy(w, 270, 500, 5000);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;

    let maxShrapnel = 0;
    for (let i = 0; i < 60; i++) {
      w.step(1 / 60);
      const cnt = w.projectiles.filter((p) => p.kind === 'grenade_shrapnel').length;
      if (cnt > maxShrapnel) maxShrapnel = cnt;
    }
    expect(maxShrapnel).toBe(6);
    expect(w.skills[0]!.skillAmp).toBeCloseTo(2.0, 4);
  });

  it('heavy negative talent increases dmgPct +150%, radius x1.5, and cooldown x1.8', () => {
    const w = createSkillWorld(GRENADE_SKILL, ['heavy']);
    const inst = w.skills[0]!;
    expect(inst.skillAmp).toBeCloseTo(2.5, 4);
    expect(inst.stats.explodeRadius).toBeCloseTo(70 * 1.5, 4);
    expect(inst.finalCd).toBeCloseTo(GRENADE_SKILL.base.cd! * 1.8, 4);
  });
});
