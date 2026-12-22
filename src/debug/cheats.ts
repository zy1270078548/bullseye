import { SKILL_SCHEDULE } from '../data/balance';
import { getSkillDef, getTalentDef } from '../data/skills';
import { spawnMonster } from '../sim/systems/spawnSystem';
import { startWave } from '../sim/systems/waveSystem';
import type { MonsterId, Requires, SkillId } from '../sim/types';
import type { World } from '../sim/World';

export function cheatLearnSkill(world: World, skillId: SkillId): boolean {
  const def = getSkillDef(skillId);
  if (!def) return false;
  return world.learnSkill(def, SKILL_SCHEDULE.newSkillInitialCd) !== null;
}

export function cheatAddTalent(world: World, skillId: SkillId, talentId: string): boolean {
  if (!world.getSkill(skillId)) {
    cheatLearnSkill(world, skillId);
  }
  return world.addSkillTalent(skillId, talentId);
}

function satisfyRequires(
  world: World,
  skillId: SkillId,
  req: Requires | undefined,
  visited: Set<string>,
): void {
  if (!req) return;
  if (req.skills) {
    for (const sid of req.skills) {
      cheatLearnSkill(world, sid);
    }
  }
  if (req.talents) {
    for (const tid of req.talents) {
      addTalentWithPrereqs(world, skillId, tid, visited);
    }
  }
  if (req.otherTalents) {
    for (const ot of req.otherTalents) {
      addTalentWithPrereqs(world, ot.skill, ot.talent, visited);
    }
  }
  if (req.anyOf && req.anyOf.length > 0) {
    satisfyRequires(world, skillId, req.anyOf[0], visited);
  }
}

function addTalentWithPrereqs(
  world: World,
  skillId: SkillId,
  talentId: string,
  visited: Set<string>,
): void {
  const key = `${skillId}:${talentId}`;
  if (visited.has(key)) return;
  visited.add(key);

  const inst = world.getSkill(skillId) ?? world.learnSkill(getSkillDef(skillId)!, 0);
  if (!inst) return;
  if (inst.hasTalent(talentId)) return;

  const tDef = getTalentDef(skillId, talentId);
  if (!tDef) return;
  satisfyRequires(world, skillId, tDef.requires, visited);
  world.addSkillTalent(skillId, talentId);
}

/**
 * Debug helper: equips a single skill fully evolved (all prereqs + evolution/capstone talent).
 * When `solo` is true, clears other skills & active projectiles/areas so its VFX can be inspected cleanly.
 */
export function cheatEquipEvolvedSkill(world: World, skillId: SkillId, solo = true): boolean {
  const def = getSkillDef(skillId);
  if (!def) return false;

  if (solo) {
    world.skills.length = 0;
    for (let i = 0; i < world.projectiles.length; i++) world.projectiles[i]!.alive = false;
    for (let i = 0; i < world.areas.length; i++) world.areas[i]!.alive = false;
    for (let i = 0; i < world.pendingCasts.length; i++) world.pendingCasts[i]!.alive = false;
  }

  const inst = world.getSkill(skillId) ?? world.learnSkill(def, 0);
  if (!inst) return false;

  const visited = new Set<string>();
  const evoTalents = def.talents.filter((t) => t.kind === 'evolution');
  if (evoTalents.length > 0) {
    for (const evo of evoTalents) {
      addTalentWithPrereqs(world, skillId, evo.id, visited);
    }
  } else {
    // Skills without an explicit evolution talent (e.g. grenade/focus): unlock highest-tier signature talents
    let maxTier = 1;
    for (const t of def.talents) {
      if (t.kind !== 'negative' && t.tier > maxTier) maxTier = t.tier;
    }
    const capstones = def.talents.filter((t) => t.tier >= maxTier && t.kind !== 'negative');
    for (const cap of capstones) {
      addTalentWithPrereqs(world, skillId, cap.id, visited);
    }
  }

  world.recomputeAllSkills();
  inst.channeling = false;
  inst.cdLeft = 0;
  inst.retryTimer = 0;
  return true;
}

export function cheatSpawn(
  world: World,
  defId: MonsterId,
  count: number,
  opts: { elite?: boolean; boss?: boolean } = {},
): void {
  const left = world.layout.FIELD_LEFT + 32;
  const right = world.layout.FIELD_RIGHT - 32;
  for (let i = 0; i < count; i++) {
    const x = count === 1 ? world.layout.W * 0.5 : left + ((right - left) * i) / (count - 1);
    const y = world.layout.SPAWN_Y + 35 + (i % 3) * 18;
    spawnMonster(world, defId, x, y, opts);
  }
  world.monsterGrid.rebuild(world.monsters);
}

export function cheatJumpWave(world: World, targetWave: number): void {
  const clamped = world.stage.endless
    ? Math.max(1, targetWave)
    : Math.max(1, Math.min(world.stage.waves, targetWave));
  startWave(world, clamped);
}

export function cheatSkipWave(world: World): void {
  cheatJumpWave(world, world.wave.current + 1);
}

export function cheatTriggerLevelUp(world: World): void {
  world.suppressOffers = false;
  world.progression.xp += world.progression.xpNeed;
}

export function cheatHealWall(world: World): void {
  world.wall.hp = world.wall.max;
}

export function cheatClearMonsters(world: World): void {
  for (let i = 0; i < world.monsters.length; i++) {
    world.monsters[i]!.alive = false;
  }
}

/**
 * M4-3 Stress Test Scenario: 300 zero-XP monsters + 5 fully evolved skills + godMode.
 * Stress-test monsters award 0 XP and clear pending offers so level-up modals never interrupt FPS testing.
 */
export function cheatStressTest(world: World): void {
  world.setGodMode(true);
  world.suppressOffers = true;
  world.progression.pendingPicks = 0;
  world.progression.offers = null;
  if (world.state === 'choosing') {
    world.state = 'playing';
  }

  const fullBuild: ReadonlyArray<{ skill: SkillId; talents: readonly string[] }> = [
    { skill: 'missile', talents: ['volley', 'volley', 'split', 'pierce', 'blast', 'evo_storm'] },
    { skill: 'fireball', talents: ['burst', 'blast', 'impact', 'ignite', 'sparks', 'evo_pyro'] },
    { skill: 'ice', talents: ['amp', 'pierce', 'frost', 'volley', 'split', 'evo_tri'] },
    { skill: 'thunder', talents: ['highVolt', 'sanction', 'multicast', 'field', 'orb', 'evo_judge'] },
    { skill: 'tornado', talents: ['double', 'size', 'time', 'suction', 'evo_super'] },
  ];

  for (let i = 0; i < fullBuild.length; i++) {
    const entry = fullBuild[i]!;
    if (!world.getSkill(entry.skill)) {
      cheatLearnSkill(world, entry.skill);
    }
    for (let t = 0; t < entry.talents.length; t++) {
      world.addSkillTalent(entry.skill, entry.talents[t]!);
    }
  }
  world.recomputeAllSkills();

  const pool: readonly MonsterId[] = [
    'slime',
    'big',
    'bat',
    'red',
    'splitter',
    'archer',
    'armor',
    'ghost',
  ];
  const left = world.layout.FIELD_LEFT + 24;
  const right = world.layout.FIELD_RIGHT - 24;
  const top = Math.max(80, world.layout.SPAWN_Y + 20);
  const bottom = world.layout.WALL_Y - 60;

  const needed = Math.max(0, 300 - world.monsters.length);
  for (let i = 0; i < needed; i++) {
    const id = pool[i % pool.length]!;
    const x = left + ((i * 73) % Math.max(1, Math.floor(right - left)));
    const y = top + ((i * 41) % Math.max(1, Math.floor(bottom - top)));
    const m = spawnMonster(world, id, x, y, { waveNum: Math.max(10, world.wave.current) });
    m.xp = 0;
  }
  for (let i = 0; i < world.monsters.length; i++) {
    world.monsters[i]!.xp = 0;
  }
  world.monsterGrid.rebuild(world.monsters);
}
