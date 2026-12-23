import { describe, expect, it } from 'vitest';
import { generateTalentDesc } from '../src/data/descTemplates';
import { BALL_SKILL } from '../src/data/skills/ball';
import { getSkillDef } from '../src/data/skills';
import { SKILL_RANGES } from '../src/data/skillRanges';
import { mapCastSfx, mapExplosionSfx, mapHitSfx } from '../src/platform/audio';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import { castBallLightning, spawnBallLightningAt } from '../src/sim/skills/behaviors/ball';
import { spawnMonster } from '../src/sim/systems/spawnSystem';

function makeStaticWorld(seed = 42) {
  return createBattleWorld(
    { seed, bare: true },
    {
      updateWave: undefined,
      updateSpawn: undefined,
      updateSkills: undefined,
    },
  );
}

describe('Ball Lightning (闪电球) — Complete Behavior & Evolution Tests', () => {
  it('registers cleanly with valid descTemplates, range, and lightning SFX mappings', () => {
    expect(getSkillDef('ball')).toBe(BALL_SKILL);
    expect(SKILL_RANGES.ball.baseRange).toBeGreaterThanOrEqual(SKILL_RANGES.ball.minRange);
    expect(mapCastSfx('ball')).toBe('chain');
    expect(mapHitSfx('ball', 'lightning')).toBe('hit_elec');
    expect(mapExplosionSfx('ball', 'lightning')).toBe('zap');

    for (const t of BALL_SKILL.talents) {
      const desc = generateTalentDesc(t);
      expect(desc, `ball:${t.id}`).not.toMatch(/\{.*\}/);
    }
  });

  it('roams in crisp DVD-bounce straight lines for 12s+, bounces off borders with flash pulse, and shocks air & ground', () => {
    const w = makeStaticWorld(11);
    const inst = w.learnSkill(BALL_SKILL, 99)!;
    expect(inst.stats.duration).toBeGreaterThanOrEqual(12);
    expect(inst.stats.moveSpeed).toBeGreaterThanOrEqual(200);
    expect(inst.stats.coef).toBeGreaterThanOrEqual(0.5);
    expect(inst.stats.radius).toBeGreaterThanOrEqual(95);

    const slime = spawnMonster(w, 'slime', 270, 500, { hpOverride: 5000 });
    const bat = spawnMonster(w, 'bat', 290, 480, { hpOverride: 5000 });
    slime.baseSpeed = 0;
    bat.baseSpeed = 0;

    expect(castBallLightning(w, inst)).toBe(true);
    const orb = w.areas.find((a) => a.alive && a.kind === 'ball_lightning');
    expect(orb).toBeDefined();

    // Verify pure DVD straight-line cruise (constant velocity vector while away from borders)
    orb!.x = 270;
    orb!.y = 400;
    orb!.vx = 160;
    orb!.vy = -140;
    w.step(0.1);
    expect(orb!.vx).toBeCloseTo(160, 4);
    expect(orb!.vy).toBeCloseTo(-140, 4);

    // Place orb near right edge moving right to verify elastic mirror bounce + bounce flash timer
    orb!.x = w.layout.FIELD_RIGHT - 34;
    orb!.vx = 180;
    orb!.vy = -120;
    w.step(0.1);
    expect(orb!.vx).toBeLessThan(0);
    expect(orb!.auxTimer).toBeGreaterThan(0);

    // Move orb onto slime & bat and tick electric discharge
    orb!.x = 278;
    orb!.y = 492;
    orb!.vx = 0;
    orb!.vy = 0;
    let lightningEvents = 0;
    w.events.on('lightning', () => lightningEvents++);
    let sawSlimePara = false;
    let sawBatPara = false;
    for (let i = 0; i < 30; i++) {
      w.step(1 / 60);
      if (slime.paralyzeT > 0) sawSlimePara = true;
      if (bat.paralyzeT > 0) sawBatPara = true;
    }

    expect(slime.hp).toBeLessThan(5000);
    expect(bat.hp).toBeLessThan(5000);
    expect(sawSlimePara).toBe(true);
    expect(sawBatPara).toBe(true);
    expect(lightningEvents).toBeGreaterThan(0);
  });

  it('respects range gating and supports double cast, extend, cdr, range, speed, and pull talents', () => {
    const w = makeStaticWorld(12);
    const inst = w.learnSkill(BALL_SKILL, 99)!;

    // Out-of-range monster should not trigger cast
    const far = spawnMonster(w, 'golem', 270, w.layout.WALL_Y - 700, { hpOverride: 5000 });
    expect(castBallLightning(w, inst)).toBe(false);

    // Move into range & apply stat talents
    far.y = w.layout.WALL_Y - 350;
    far.baseSpeed = 0;
    const baseCd = inst.finalCd;
    const baseDur = inst.stats.duration;
    const baseRadius = inst.stats.radius;
    const baseTick = inst.stats.tick;
    const baseSpeed = inst.stats.moveSpeed;

    w.addSkillTalent('ball', 'cdr');
    w.addSkillTalent('ball', 'extend');
    w.addSkillTalent('ball', 'range');
    w.addSkillTalent('ball', 'speed');
    w.addSkillTalent('ball', 'pull');
    w.addSkillTalent('ball', 'double');

    expect(inst.finalCd).toBeLessThan(baseCd);
    expect(inst.stats.duration).toBeGreaterThan(baseDur);
    expect(inst.stats.radius).toBeGreaterThan(baseRadius);
    expect(inst.stats.tick).toBeLessThan(baseTick);
    expect(inst.stats.moveSpeed).toBeGreaterThan(baseSpeed);
    expect(inst.stats.pullRadius).toBeGreaterThan(0);

    expect(castBallLightning(w, inst)).toBe(true);
    const activeBalls = w.areas.filter((a) => a.alive && a.kind === 'ball_lightning');
    expect(activeBalls.length).toBe(2);

    // Verify electromagnetic pull pulls a nearby ground slime inward
    const slime = spawnMonster(w, 'slime', activeBalls[0]!.x + 85, activeBalls[0]!.y, {
      hpOverride: 5000,
    });
    slime.baseSpeed = 0;
    const startX = slime.x;
    w.step(1 / 60);
    w.step(1 / 60);
    expect(slime.x).toBeLessThan(startX);
  });

  it('highVolt increases paralyze and deals bonus damage to already paralyzed targets', () => {
    const wBase = makeStaticWorld(21);
    const instBase = wBase.learnSkill(BALL_SKILL, 99)!;
    const mBase = spawnMonster(wBase, 'big', 270, 500, { hpOverride: 10000 });
    mBase.baseSpeed = 0;
    mBase.paralyzeT = 2.0;
    spawnBallLightningAt(wBase, instBase, 270, 500, -Math.PI / 2);
    for (let i = 0; i < 15; i++) wBase.step(1 / 60);
    const baseDmg = 10000 - mBase.hp;

    const wHv = makeStaticWorld(21);
    const instHv = wHv.learnSkill(BALL_SKILL, 99)!;
    wHv.addSkillTalent('ball', 'highVolt');
    const mHv = spawnMonster(wHv, 'big', 270, 500, { hpOverride: 10000 });
    mHv.baseSpeed = 0;
    mHv.paralyzeT = 2.0;
    spawnBallLightningAt(wHv, instHv, 270, 500, -Math.PI / 2);
    for (let i = 0; i < 15; i++) wHv.step(1 / 60);
    const hvDmg = 10000 - mHv.hp;

    expect(baseDmg).toBeGreaterThan(0);
    expect(hvDmg).toBeGreaterThan(baseDmg * 1.3);
  });

  it('split talent forks into 2 roaming balls at 50% duration without infinite re-splitting', () => {
    const w = makeStaticWorld(33);
    const inst = w.learnSkill(BALL_SKILL, 99)!;
    w.addSkillTalent('ball', 'amp');
    w.addSkillTalent('ball', 'split');

    spawnBallLightningAt(w, inst, 270, 500, -Math.PI / 2, 1, 2.0, false, 0);
    expect(w.areas.filter((a) => a.alive && a.kind === 'ball_lightning').length).toBe(1);

    // Step past 50% duration (1.05s) -> splits into 2!
    for (let i = 0; i < 66; i++) w.step(1 / 60);
    expect(w.areas.filter((a) => a.alive && a.kind === 'ball_lightning').length).toBe(2);

    // Step another 0.8s -> child must NOT infinitely re-split (still <= 2)
    for (let i = 0; i < 48; i++) w.step(1 / 60);
    expect(w.areas.filter((a) => a.alive && a.kind === 'ball_lightning').length).toBeLessThanOrEqual(2);
  });

  it('strike cross-talent triggers sky lightning bolts when thunder is learned', () => {
    const w = makeStaticWorld(44);
    w.learnSkill(getSkillDef('thunder')!, 99);
    const inst = w.learnSkill(BALL_SKILL, 99)!;
    w.addSkillTalent('ball', 'strike');

    let skyBolts = 0;
    w.events.on('lightning', (ev) => {
      if (ev.isSkyBolt) skyBolts++;
    });

    // Pack 10 high-HP enemies right under the orb so 14% proc triggers reliably over several ticks
    for (let i = 0; i < 10; i++) {
      const m = spawnMonster(w, 'big', 250 + (i % 5) * 10, 485 + Math.floor(i / 5) * 10, {
        hpOverride: 50000,
      });
      m.baseSpeed = 0;
    }
    spawnBallLightningAt(w, inst, 270, 490, -Math.PI / 2, 1, 4.0);
    for (let i = 0; i < 180; i++) w.step(1 / 60);

    expect(skyBolts).toBeGreaterThan(0);
  });

  it('evo_singularity collapses into a black-hole singularity that pulls and stuns on detonation', () => {
    const w = makeStaticWorld(55);
    const inst = w.learnSkill(BALL_SKILL, 99)!;
    w.addSkillTalent('ball', 'amp');
    w.addSkillTalent('ball', 'split');
    w.addSkillTalent('ball', 'pull');
    w.addSkillTalent('ball', 'evo_singularity');
    expect(inst.evolved).toBe(true);

    const elite = spawnMonster(w, 'big', 350, 500, {
      hpOverride: 50000,
      elite: true,
      affixes: ['swift'],
    });
    elite.baseSpeed = 0;

    // Short 0.85s evolved ball expires quickly and collapses into a Singularity right at (270, 500)
    const orb = spawnBallLightningAt(w, inst, 270, 500, -Math.PI / 2, 1, 0.85, true, 0)!;
    orb.vx = 0;
    orb.vy = 0;

    for (let i = 0; i < 60; i++) w.step(1 / 60);
    const hole = w.areas.find((a) => a.alive && a.kind === 'singularity');
    expect(hole).toBeDefined();

    // Elite within pullRadius should be pulled inward toward the singularity center
    const startDist = Math.hypot(elite.x - hole!.x, elite.y - hole!.y);
    for (let i = 0; i < 30; i++) w.step(1 / 60);
    const midDist = Math.hypot(elite.x - hole!.x, elite.y - hole!.y);
    expect(midDist).toBeLessThan(startDist);

    // Step until the exact detonation frame so we observe the applied stun before it decays
    const hpBeforeBlast = elite.hp;
    for (let i = 0; i < 120 && hole!.alive; i++) w.step(1 / 60);
    expect(hole!.alive).toBe(false);
    expect(elite.hp).toBeLessThan(hpBeforeBlast);
    expect(elite.stunT).toBeGreaterThan(0);
  });

  it('defers cooldown until all active balls and singularity black holes finish (no infinite recasting)', () => {
    const w = createBattleWorld(
      { seed: 77, bare: true },
      { updateWave: undefined, updateSpawn: undefined },
    );
    const inst = w.learnSkill(BALL_SKILL, 0)!;
    const dummy = spawnMonster(w, 'golem', 270, 500, { hpOverride: 999999 });
    dummy.baseSpeed = 0;

    let castCount = 0;
    w.events.on('cast', (ev) => {
      if (ev.skillId === 'ball') castCount++;
    });

    // Step 1 frame -> Ball Lightning casts and enters channeling state
    w.step(1 / 60);
    expect(castCount).toBe(1);
    expect(inst.channeling).toBe(true);
    expect(inst.cdLeft).toBe(0);

    // Step 11 seconds (still < 12s duration) -> must NOT recast while ball is active on field!
    for (let i = 0; i < 660; i++) w.step(1 / 60);
    expect(castCount).toBe(1);
    expect(inst.channeling).toBe(true);

    // Step 1.5 more seconds -> ball expires at 12s, releases channel and enters full cooldown!
    for (let i = 0; i < 90; i++) w.step(1 / 60);
    expect(inst.channeling).toBe(false);
    expect(inst.cdLeft).toBeGreaterThan(inst.finalCd - 1.0);
    expect(castCount).toBe(1);

    // Step through remaining cooldown (~9.24s) -> cleanly casts 2nd time!
    for (let i = 0; i < 600; i++) w.step(1 / 60);
    expect(castCount).toBe(2);
    expect(inst.channeling).toBe(true);
  });
});
