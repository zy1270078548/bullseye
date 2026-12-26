import { describe, expect, it } from 'vitest';
import { FIREBALL_SKILL } from '../src/data/skills/fireball';
import { FOCUS_SKILL } from '../src/data/skills/focus';
import { METEOR_SKILL } from '../src/data/skills/meteor';
import { MISSILE_SKILL } from '../src/data/skills/missile';
import { PULSE_SKILL } from '../src/data/skills/pulse';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { generateOffers } from '../src/sim/offers/offerGenerator';
import { spawnMonster } from '../src/sim/systems/spawnSystem';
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

describe('M2-4 Pulse Laser (all 10 talents)', () => {
  it('base pulse laser hits air & ground enemies in column 18 times over 1.8s', () => {
    const w = createSkillWorld(PULSE_SKILL);
    const ground = addDummy(w, 270, 500, 5000, false);
    const drake = spawnMonster(w, 'drake', 270, 320, { hpOverride: 5000 });
    drake.baseSpeed = 0;
    w.monsterGrid.rebuild(w.monsters);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSec(w, 2.0);
    // 18 hits * 34 dmg = 612
    expect(ground.hp).toBe(5000 - 612);
    expect(drake.hp).toBe(5000 - 612);
  });

  it('sweep spawns 2 side columns at ±120, amp/wide/overload/range/hits/vuln/flash all take effect', () => {
    const w = createSkillWorld(PULSE_SKILL, [
      'sweep',
      'amp',
      'wide',
      'overload',
      'range',
      'hits',
      'vuln',
      'flash',
    ]);
    const inst = w.skills[0]!;
    expect(inst.finalCd).toBeCloseTo(PULSE_SKILL.base.cd! * 1.25, 4);
    expect(inst.stats.width).toBeCloseTo(26 * 2.5 * 1.3, 4);
    expect(inst.stats.hits).toBe((18 + 5) * 2); // add before mul = 46 hits

    const center = addDummy(w, 270, 500, 10000);
    const side = addDummy(w, 150, 500, 10000);
    const far = addDummy(w, 480, 300, 10000); // target for flash thin rays

    w.step(1 / 60);
    inst.cdLeft = 99;
    expect(w.areas.filter((a) => a.kind === 'pulse_beam').length).toBe(3);

    stepSec(w, 1.8);
    expect(center.vulns.some((v) => v.source === 'pulse.vuln' && v.pct === 0.15)).toBe(true);
    expect(side.hp).toBeLessThan(10000);
    expect(far.hp).toBeLessThan(10000); // hit by flash rays!
  });

  it('evo_wave unleashes 3 crescent slashes + charged finale dealing > normal beam damage, inherits sweep/flash/vuln/wide and combines with sweeping', () => {
    // Compare normal overloaded beam vs evolved multi-wave barrage + charged finale on identical single target
    const wNorm = createSkillWorld(PULSE_SKILL, ['amp', 'wide', 'overload']);
    const normTarget = addDummy(wNorm, 270, 500, 50000);
    wNorm.step(1 / 60);
    wNorm.skills[0]!.cdLeft = 99;
    stepSec(wNorm, 4.0);
    const normDmg = 50000 - normTarget.hp;

    const w = createSkillWorld(PULSE_SKILL, ['amp', 'wide', 'overload', 'evo_wave']);
    expect(w.skills[0]!.evolved).toBe(true);
    const left = addDummy(w, 80, 500, 50000);
    const right = addDummy(w, 460, 400, 50000);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    const waves = w.areas.filter((a) => a.kind === 'pulse_wave');
    expect(waves.length).toBe(4); // 3 crescent slashes + 1 charged finale

    stepSec(w, 3.2);
    const evoDmgLeft = 50000 - left.hp;
    const evoDmgRight = 50000 - right.hp;
    // Full-screen barrage + charged finale must strictly outdamage stationary overloaded beam (~131%)
    expect(evoDmgLeft).toBeGreaterThan(normDmg * 1.25);
    expect(evoDmgRight).toBeGreaterThan(normDmg * 1.25);
    expect(left.y).toBeLessThan(500); // knocked back by slashes + heavy finale push

    // Synergy check: sweep adds 4th slash (5 total waves), flash fires extra rays, range thickens finale
    const wSyn = createSkillWorld(PULSE_SKILL, [
      'amp',
      'wide',
      'range',
      'overload',
      'sweep',
      'flash',
      'vuln',
      'evo_wave',
    ]);
    const synTarget = addDummy(wSyn, 270, 450, 50000);
    let flashBolts = 0;
    wSyn.events.on('lightning', () => flashBolts++);
    wSyn.step(1 / 60);
    wSyn.skills[0]!.cdLeft = 99;
    const synWaves = wSyn.areas.filter((a) => a.kind === 'pulse_wave');
    expect(synWaves.length).toBe(5); // 4 slashes + 1 finale
    const finaleWave = synWaves[synWaves.length - 1]!;
    expect(finaleWave.height).toBeGreaterThan(72); // scaled up by wide + range
    stepSec(wSyn, 3.5);
    expect(flashBolts).toBeGreaterThanOrEqual(15);
    expect(synTarget.vulns.some((v) => v.source === 'pulse.vuln')).toBe(true);
    expect(50000 - synTarget.hp).toBeGreaterThan(evoDmgLeft * 1.15);

    // The T5 sweep stays available after the evolution and fires alongside the slashes.
    w.spellbookLevel.set('pulse', 5);
    const offered = new Set<string>();
    for (let i = 0; i < 200; i++) {
      for (const o of generateOffers(w)) {
        if (o.kind === 'talent' && o.skillId === 'pulse') offered.add(o.talentId);
      }
    }
    expect(offered.has('sweeping')).toBe(true);
    expect(offered.has('evo_sear')).toBe(false);
    w.addSkillTalent('pulse', 'sweeping');
    w.skills[0]!.cdLeft = 0;
    w.step(1 / 60);
    expect(w.areas.some((a) => a.kind === 'pulse_beam')).toBe(true);
    expect(w.areas.some((a) => a.kind === 'pulse_wave')).toBe(true);
  });

  it('sweeping widens beam x1.5 and sweeps back-and-forth over 2.0s dealing >= stationary damage to whole field', () => {
    const w = createSkillWorld(PULSE_SKILL, ['sweeping']);
    expect(w.skills[0]!.stats.coef).toBeCloseTo(0.34, 4);
    expect(w.skills[0]!.stats.width).toBeCloseTo(26 * 1.5, 4);
    const left = addDummy(w, 70, 500, 5000);
    const right = addDummy(w, 470, 500, 5000);
    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSec(w, 2.15);
    // 2 passes = 9 + 10 = 19 hits * 34 = 646 (> stationary 612!) on EVERY enemy across the field
    expect(left.hp).toBe(5000 - 646);
    expect(right.hp).toBe(5000 - 646);

    // Synergy: sweep + sweeping spawns a counter-sweeping 2nd cross beam!
    const wCross = createSkillWorld(PULSE_SKILL, ['sweep', 'sweeping']);
    addDummy(wCross, 270, 500, 5000);
    wCross.step(1 / 60);
    expect(wCross.areas.filter((a) => a.kind === 'pulse_beam').length).toBe(2);
  });
});

describe('M2-4 Focus Laser (all 9 talents)', () => {
  it('base focus beam channels 20 ticks over 2.0s, auto-switches on kill, and ONLY starts 4s CD after beam ends', () => {
    const w = createSkillWorld(FOCUS_SKILL);
    const inst = w.skills[0]!;
    const weak = addDummy(w, 270, 550, 60);
    const second = addDummy(w, 320, 450, 5000);

    w.step(1 / 60);
    expect(inst.channeling).toBe(true);
    expect(inst.cdLeft).toBe(0); // CD does NOT start while channeling!

    stepSec(w, 1.0);
    expect(weak.alive).toBe(false);
    expect(second.hp).toBeLessThan(5000); // auto-switched to second!
    expect(inst.channeling).toBe(true);

    // Finish remaining 1.0s of channel -> channeling ends and base CD begins!
    stepSec(w, 1.1);
    expect(inst.channeling).toBe(false);
    expect(inst.cdLeft).toBeGreaterThan(FOCUS_SKILL.base.cd! - 0.5);
  });

  it('amp, extend, cdr, focal (elite x2), focalBlast, refract, tune (+15%/0.5s), arcaneAmp, and guided missiles', () => {
    const w = createSkillWorld(FOCUS_SKILL, [
      'amp',
      'extend',
      'cdr',
      'focal',
      'focalBlast',
      'refract',
      'tune',
      'arcaneAmp',
      'guided',
    ]);
    const missile = w.learnSkill(MISSILE_SKILL, 99)!;
    missile.addTalent('blast'); // verify guided missiles inherit missile's blast!
    w.recomputeAllSkills();

    const inst = w.skills[0]!;
    expect(inst.finalCd).toBeCloseTo(FOCUS_SKILL.base.cd! * 0.8, 4);
    expect(inst.stats.hits).toBe(35); // 20 + 15
    expect(inst.skillAmp).toBeCloseTo(1 + 0.5 + 0.6, 4); // amp + arcaneAmp
    expect(missile.skillAmp).toBeCloseTo(1.6, 4); // arcaneAmp cross-skill!

    const elite = addDummy(w, 270, 450, 1200);
    elite.rank = 'elite';
    const near1 = addDummy(w, 330, 450, 10000);
    const near2 = addDummy(w, 210, 450, 10000);

    let sawGuidedMissile = false;
    let sawGuidedBlast = false;
    w.events.on('explosion', (ev) => {
      if (ev.skillId === 'missile') sawGuidedBlast = true;
    });

    for (let i = 0; i < 150; i++) {
      w.step(1 / 60);
      if (w.projectiles.some((p) => p.source === 'focus.guided')) sawGuidedMissile = true;
    }

    expect(sawGuidedMissile).toBe(true);
    expect(sawGuidedBlast).toBe(true); // inherited missile.blast!
    expect(elite.alive).toBe(false); // killed by focal + tune ramped beam -> triggers focalBlast!
    expect(near1.hp).toBeLessThan(10000 - 300); // hit by refract + focalBlast!
    expect(near2.hp).toBeLessThan(10000 - 300);
  });
});

describe('M2-4 Meteor (all 10 talents)', () => {
  it('base meteor warns for 0.7s, deals 3.0 coef ground AoE + 1.0s stun + screen shake 6', () => {
    const w = createSkillWorld(METEOR_SKILL);
    const d = addDummy(w, 270, 500, 5000);
    let shake = 0;
    w.events.on('shake', (ev) => {
      shake = Math.max(shake, ev.amount);
    });

    w.step(1 / 60);
    w.skills[0]!.cdLeft = 99;
    stepSec(w, 0.3);
    expect(d.hp).toBe(5000); // still warning
    stepSec(w, 0.5);
    expect(d.hp).toBe(5000 - 300);
    expect(d.stunT).toBeGreaterThan(0.7);
    expect(shake).toBe(6);
  });

  it('rain, multicast/2, fall (0.5x delay), precise (center x2.5), range, heavy, amp, burning (fire zone), evo_rain (6 minis)', () => {
    const w = createSkillWorld(METEOR_SKILL, [
      'rain',
      'multicast',
      'multicast2',
      'fall',
      'precise',
      'range',
      'heavy',
      'amp',
      'burning',
      'evo_rain',
    ]);
    w.learnSkill(FIREBALL_SKILL, 99);
    w.recomputeAllSkills();

    const inst = w.skills[0]!;
    expect(inst.evolved).toBe(true);
    expect(inst.stats.extraCasts).toBe(3); // 1 + 2
    expect(inst.stats.duration).toBeCloseTo(0.35, 4); // 0.7 * 0.5
    expect(inst.stats.radius).toBeCloseTo(80 * 1.4, 4);
    expect(inst.stats.stun).toBeCloseTo(2.0, 4);

    const center = addDummy(w, 270, 500, 50000);
    center.resist = { fire: 1.5 }; // verifies burning converts meteor element to fire!
    const edge = addDummy(w, 345, 500, 50000); // outside 30% center (33.6), inside 112+20, within 80px rain spread

    w.step(1 / 60);
    inst.cdLeft = 99;
    w.pendingCasts.length = 0; // inspect 1 cast cleanly

    // 2 primary meteors (rain) + 6 mini meteors (evo_rain) = 8 meteor_fall areas!
    expect(w.areas.filter((a) => a.kind === 'meteor_fall').length).toBe(8);

    stepSec(w, 0.55);
    // Center got x2.5 precise + fire weakness x1.5, much higher than edge!
    expect(50000 - center.hp).toBeGreaterThan((50000 - edge.hp) * 2);
    // Burning meteor left a fire_zone that burns enemies
    expect(w.areas.some((a) => a.kind === 'fire_zone')).toBe(true);
    stepSec(w, 0.6);
    expect(center.burnT).toBeGreaterThan(0);
  });
});
