import { describe, expect, it } from 'vitest';
import { CHAIN_SKILL } from '../src/data/skills/chain';
import { THUNDER_SKILL } from '../src/data/skills/thunder';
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

describe('M2-1 Thunder (all 13 talents)', () => {
  it('base thunder hits flying/ground after 0.1s delay for 2.0 coef and paralyzes 0.5s', () => {
    const w = createSkillWorld(THUNDER_SKILL);
    const bat = addDummy(w, 270, 400, 1000, true);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    expect(bat.hp).toBe(1000); // 0.1s pre-flash delay
    stepSec(w, 0.12);
    expect(bat.hp).toBe(800);
    expect(bat.paralyzeT).toBeGreaterThan(0.35);
  });

  it('multicast & multicast2 strike 2 and 3 distinct targets simultaneously', () => {
    const w = createSkillWorld(THUNDER_SKILL, ['multicast', 'multicast2']);
    const m1 = addDummy(w, 150, 400);
    const m2 = addDummy(w, 270, 400);
    const m3 = addDummy(w, 390, 400);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSec(w, 0.15);
    expect(m1.hp).toBe(4800);
    expect(m2.hp).toBe(4800);
    expect(m3.hp).toBe(4800);
  });

  it('cdr reduces cooldown x0.8, amp adds +40% dmgPct, and paraExt adds +0.5s paralyze', () => {
    const w = createSkillWorld(THUNDER_SKILL, ['cdr', 'amp', 'paraExt']);
    expect(w.skills[0]!.finalCd).toBeCloseTo(THUNDER_SKILL.base.cd! * 0.8, 4);
    const m = addDummy(w, 270, 400);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSec(w, 0.12);
    expect(m.hp).toBe(5000 - 280); // 200 * 1.4
    expect(m.paralyzeT).toBeGreaterThan(0.85);
  });

  it('storm, stormRange, and stormAmp add AoE damage & 50% paralyze to nearby monsters', () => {
    const w = createSkillWorld(THUNDER_SKILL, ['storm', 'stormRange', 'stormAmp']);
    const primary = addDummy(w, 270, 400);
    // dist 95 <= 60*1.5 + 20 = 110
    const neighbor = addDummy(w, 365, 400);
    primary.rank = 'elite'; // not relevant, just keep single target
    // Only 1 strike: make neighbor outside targetable? No, lock seed or check total dmg
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSec(w, 0.15);
    const stormDmg = Math.round(100 * 0.6 * 1.8); // 108
    expect(primary.hp + neighbor.hp).toBe(10000 - 200 - stormDmg * 2);
    expect(neighbor.paralyzeT).toBeGreaterThan(0.15);
  });

  it('highVolt boosts direct dmg +60% and prioritizes Boss/Elite', () => {
    const w = createSkillWorld(THUNDER_SKILL, ['highVolt']);
    const norm = addDummy(w, 200, 600);
    const elite = addDummy(w, 300, 300);
    elite.rank = 'elite';
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSec(w, 0.15);
    expect(norm.hp).toBe(5000);
    // 200 * (1 + 0.6) = 320
    expect(elite.hp).toBe(5000 - 320);
  });

  it('sanction boosts direct +100% and triggers 1 non-recursive follow-up bolt on kill within 120', () => {
    const w = createSkillWorld(THUNDER_SKILL, ['amp', 'sanction']);
    const weak = addDummy(w, 270, 400, 100);
    const near1 = addDummy(w, 340, 400, 100);
    const near2 = addDummy(w, 400, 400, 5000);
    // Ensure weak is struck first by placing near1/near2 temporarily untargetable? No, just use highVolt or weak as only initial target, wait: spawn near1 right after cast!
    near1.y = w.layout.SPAWN_Y - 30;
    near2.y = w.layout.SPAWN_Y - 30;
    w.monsterGrid.rebuild(w.monsters);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    // Move near1 & near2 into range before 0.1s strike lands
    near1.y = 400;
    near2.y = 400;
    w.monsterGrid.rebuild(w.monsters);
    stepSec(w, 0.35);
    expect(weak.alive).toBe(false);
    expect(near1.alive).toBe(false); // killed by sanction follow-up
    expect(near2.hp).toBe(5000); // sanction bolt must NOT chain again!
  });

  it('field leaves 3s electric field ticking every 0.5s with paralyze', () => {
    const w = createSkillWorld(THUNDER_SKILL, ['field']);
    const d = addDummy(w, 270, 400, 5000);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSec(w, 0.15);
    expect(w.areas.some((a) => a.kind === 'electric_field')).toBe(true);
    const hpAfterStrike = d.hp;
    stepSec(w, 1.1); // 2 ticks * 25 = 50
    expect(hpAfterStrike - d.hp).toBe(50);
  });

  it('orb spawns drifting lightning orb (25% chance) that zaps enemies within 120', () => {
    const w = createSkillWorld(THUNDER_SKILL, ['orb'], 7);
    const d = addDummy(w, 270, 450, 50000);
    let sawOrb = false;
    for (let i = 0; i < 600; i++) {
      w.step(1 / 60);
      if (w.areas.some((a) => a.kind === 'lightning_orb')) {
        sawOrb = true;
        break;
      }
    }
    expect(sawOrb).toBe(true);
    w.skills[0]!.cdLeft = 99;
    const hpBefore = d.hp;
    stepSec(w, 0.7);
    expect(d.hp).toBeLessThan(hpBefore);
  });

  it('evo_judge adds +200% direct dmg and fires Judgment on every 5th cast with flash', () => {
    const w = createSkillWorld(THUNDER_SKILL, ['amp', 'highVolt', 'sanction', 'evo_judge']);
    expect(w.skills[0]!.evolved).toBe(true);
    const boss = addDummy(w, 270, 300, 50000);
    boss.rank = 'boss';
    const m1 = addDummy(w, 120, 400, 50000);
    const m2 = addDummy(w, 420, 400, 50000);

    let sawFlash = false;
    w.events.on('lightning', (ev) => {
      if (ev.flash) sawFlash = true;
    });

    // Advance castCount to 4 so the very next cast is #5 (Judgment)
    w.skills[0]!.castCount = 4;
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSec(w, 0.15);
    expect(sawFlash).toBe(true);
    // All 3 struck simultaneously! Direct skillAmp = 1.4 + 0.6 + 1.0 + 2.0 = 5.0 -> 200 * 5 = 1000
    expect(boss.hp).toBe(50000 - 1000);
    expect(m1.hp).toBe(50000 - 1000);
    expect(m2.hp).toBe(50000 - 1000);
  });
});

describe('M2-1 Chain Lightning (all 10 talents)', () => {
  it('base chain bounces up to 5 times (6 hits) with 0.9 decay, paralyzes, and builds progressive segments', () => {
    const w = createSkillWorld(CHAIN_SKILL);
    const dummies = [0, 1, 2, 3, 4, 5].map((i) => addDummy(w, 90 + i * 70, 400, 5000));
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;

    const arc = w.areas.find((a) => a.kind === 'chain_arc');
    expect(arc).toBeDefined();
    expect(arc!.segments.length).toBe(6);
    // Segments reveal progressively over 0.2s
    expect(arc!.segments[5]!.revealAt).toBeGreaterThan(arc!.segments[0]!.revealAt);
    expect(dummies.every((d) => d.hp < 5000 && d.paralyzeT > 0)).toBe(true);
  });

  it('amp (+40%), cross (+1 initial target, *0.9 coef), and extend (+30%, +2 bounces) scale chain properly', () => {
    const w = createSkillWorld(CHAIN_SKILL, ['amp', 'cross', 'extend']);
    const dummies = [0, 1, 2, 3, 4, 5, 6].map((i) => addDummy(w, 80 + i * 60, 400, 5000));
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    const arcs = w.areas.filter((a) => a.kind === 'chain_arc');
    expect(arcs.length).toBe(2); // 1 base + 1 cross
    // Each chain hits all 7 (1 + 6 bounces)
    expect(dummies.every((d) => d.hp < 5000)).toBe(true);
  });

  it('highVolt deals x1.5 damage to paralyzed targets', () => {
    const w = createSkillWorld(CHAIN_SKILL, ['highVolt']);
    const d = addDummy(w, 270, 400, 5000);
    applyHardCC(w, d, 'paralyze', 2.0);
    w.step(1 / 60);
    // 240 * 1.5 = 360
    expect(d.hp).toBe(5000 - 360);
  });

  it('ion & ionAmp trigger explosion around each bounce hit', () => {
    const w = createSkillWorld(CHAIN_SKILL, ['highVolt', 'ion', 'ionAmp']);
    const d = addDummy(w, 270, 400, 5000);
    w.step(1 / 60);
    // 240 primary + round(100 * 0.4 * 2.0 = 80) ion = 320
    expect(d.hp).toBe(5000 - 320);
  });

  it('sympathy zaps random enemy within 500 when paralyzed target is damaged, obeying 0.5s internal CD', () => {
    const w = createSkillWorld(CHAIN_SKILL, ['highVolt', 'ion', 'ionAmp', 'sympathy']);
    w.skills[0]!.cdLeft = 99;
    const victim = addDummy(w, 200, 400, 5000);
    const other = addDummy(w, 400, 400, 5000);
    applyHardCC(w, victim, 'paralyze', 2.0);

    // Hit victim twice immediately -> sympathy triggers ONCE (0.5s internal CD blocks 2nd!)
    applyDamage(w, victim, {
      skillId: 'missile',
      source: 'missile',
      element: 'arcane',
      delivery: 'projectile',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 1,
    });
    expect(other.hp).toBe(5000 - 30);

    applyDamage(w, victim, {
      skillId: 'missile',
      source: 'missile',
      element: 'arcane',
      delivery: 'projectile',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 1,
    });
    expect(other.hp).toBe(5000 - 30); // blocked by 0.5s CD

    // After 0.55s CD expires -> triggers again!
    stepSec(w, 0.55);
    applyDamage(w, victim, {
      skillId: 'missile',
      source: 'missile',
      element: 'arcane',
      delivery: 'projectile',
      canHitAir: true,
      isDot: false,
      isPrimary: true,
      coef: 1,
    });
    expect(other.hp).toBe(5000 - 60);
  });

  it('thunderAmp boosts BOTH thunder and chain dmgPct +40%', () => {
    const w = createSkillWorld(CHAIN_SKILL, ['thunderAmp']);
    const th = w.learnSkill(THUNDER_SKILL, 99)!;
    w.recomputeAllSkills();
    expect(w.skills[0]!.skillAmp).toBeCloseTo(1.4, 4);
    expect(th.skillAmp).toBeCloseTo(1.4, 4);
  });

  it('conduct damages non-targeted enemies along the bounce line segment (width 24)', () => {
    // With bounces=0, chain only hits 1 primary target. Placing near=(300,560) directly between
    // cast origin (300,790) and far=(300,300), whenever far is targeted, near MUST take conduct damage!
    const w = createSkillWorld(CHAIN_SKILL, ['amp', 'extend', 'ion', 'conduct'], 7);
    const far = addDummy(w, 300, 300, 50000);
    const near = addDummy(w, 300, 560, 50000);
    w.skills[0]!.stats.bounces = 0;

    let hitBothInSingleCast = false;
    for (let attempt = 0; attempt < 20; attempt++) {
      const fBefore = far.hp;
      const nBefore = near.hp;
      w.skills[0]!.cdLeft = 0;
      w.step(1 / 60);
      if (far.hp < fBefore && near.hp < nBefore) {
        hitBothInSingleCast = true;
        break;
      }
    }
    expect(hitBothInSingleCast).toBe(true);
  });

  it('evo_storm adds +1 initial target, +2 bounces, and 30% chance to fork extra chain', () => {
    const w = createSkillWorld(CHAIN_SKILL, ['cross', 'extend', 'evo_storm'], 3);
    expect(w.skills[0]!.evolved).toBe(true);
    expect(w.skills[0]!.stats.count).toBe(3); // 1 + 1 cross + 1 evo
    expect(w.skills[0]!.stats.bounces).toBe(9); // 5 + 2 extend + 2 evo

    for (let i = 0; i < 10; i++) {
      addDummy(w, 100 + (i % 5) * 85, 340 + Math.floor(i / 5) * 90, 50000);
    }
    let sawFork = false;
    for (let cast = 0; cast < 10; cast++) {
      w.areas.length = 0;
      w.skills[0]!.cdLeft = 0;
      w.step(1 / 60);
      if (w.areas.filter((a) => a.kind === 'chain_arc').length > 3) {
        sawFork = true;
        break;
      }
    }
    expect(sawFork).toBe(true);
  });
});
