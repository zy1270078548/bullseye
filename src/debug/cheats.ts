import { SKILL_SCHEDULE } from '../data/balance';
import { getSkillDef } from '../data/skills';
import { spawnMonster } from '../sim/systems/spawnSystem';
import { startWave } from '../sim/systems/waveSystem';
import type { MonsterId, SkillId } from '../sim/types';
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
 * M4-3 Stress Test Scenario: 300 monsters + 5 fully evolved skills + godMode (07 M4-3).
 */
export function cheatStressTest(world: World): void {
  world.setGodMode(true);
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

  let needed = Math.max(0, 300 - world.monsters.length);
  for (let i = 0; i < needed; i++) {
    const id = pool[i % pool.length]!;
    const x = left + ((i * 73) % Math.max(1, Math.floor(right - left)));
    const y = top + ((i * 41) % Math.max(1, Math.floor(bottom - top)));
    spawnMonster(world, id, x, y, { waveNum: Math.max(10, world.wave.current) });
  }
  needed = 0;
  void needed;
  world.monsterGrid.rebuild(world.monsters);
}
