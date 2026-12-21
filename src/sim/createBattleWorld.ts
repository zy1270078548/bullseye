import { SKILL_SCHEDULE, STATUS_BALANCE } from '../data/balance';
import { FIREBALL_SKILL } from '../data/skills/fireball';
import { ICE_SKILL } from '../data/skills/ice';
import { LOG_SKILL } from '../data/skills/log';
import { MISSILE_SKILL } from '../data/skills/missile';
import { THUNDER_SKILL } from '../data/skills/thunder';
import { applyOffer, generateOffers } from './offers/offerGenerator';
import { handleChainSympathyOnHit } from './skills/behaviors/chain';
import { handleFireballSpreadOnKill } from './skills/behaviors/fireball';
import { handleNovaCrystalOnKill } from './skills/behaviors/nova';
import { updateAreaSystem } from './systems/areaSystem';
import { handleCrateOnEliteKill } from './systems/crateSystem';
import { handleFusionsOnHit } from './systems/fusionSystem';
import { handleGemsOnHit, handleGemsOnKill } from './systems/gemSystem';
import {
  handleBossOnDamageHit,
  handleMonsterTraitsOnKill,
  updateMonsterAISystem,
} from './systems/monsterAISystem';
import { updateMovementSystem } from './systems/movementSystem';
import { updateProgressionSystem } from './systems/progressionSystem';
import { updateProjectileSystem } from './systems/projectileSystem';
import { updateSkillSystem } from './systems/skillSystem';
import { updateSpawnSystem } from './systems/spawnSystem';
import { updateStatusSystem } from './systems/statusSystem';
import { updateWallSystem } from './systems/wallSystem';
import { updateWaveSystem } from './systems/waveSystem';
import type { WorldOptions, WorldSystemHooks } from './types';
import { World } from './World';

/**
 * Factory creating a fully wired battle World with all simulation systems attached.
 * Pass `options.bare = true` in unit tests to skip auto-learning starter Arcane Missile and wave 1.
 */
export function createBattleWorld(
  options: WorldOptions = {},
  extraHooks: Partial<WorldSystemHooks> = {},
): World {
  const world = new World(options);

  world.setHooks({
    updateWave: updateWaveSystem,
    updateSpawn: updateSpawnSystem,
    updateMonsterAI: updateMonsterAISystem,
    updateMovement: updateMovementSystem,
    updateStatus: updateStatusSystem,
    updateSkills: updateSkillSystem,
    updateProjectiles: updateProjectileSystem,
    updateAreas: updateAreaSystem,
    updateWall: updateWallSystem,
    updateProgression: updateProgressionSystem,
    generateOffers,
    applyOffer,
    onDamageHit: (w, target, ev, res) => {
      handleChainSympathyOnHit(w, target, ev);
      handleBossOnDamageHit(w, target, ev, res);
      handleGemsOnHit(w, target, ev, res);
      handleFusionsOnHit(w, target, ev, res);
    },
    onMonsterKilled: (w, dead, ev) => {
      const depth = ev.depth ?? 0;
      if (depth < STATUS_BALANCE.maxDerivedDepth) {
        handleFireballSpreadOnKill(w, dead, depth);
        handleNovaCrystalOnKill(w, dead, depth);
        handleMonsterTraitsOnKill(w, dead, ev);
        handleGemsOnKill(w, dead);
      }
      // Elite Supply Crates must ALWAYS drop even if the killing blow was a deeply chained hit
      handleCrateOnEliteKill(w, dead);
    },
    ...extraHooks,
  });

  if (!options.bare) {
    const starter = world.hasGem('ice_starter')
      ? ICE_SKILL
      : world.hasGem('fire_starter')
        ? FIREBALL_SKILL
        : world.hasGem('thunder_starter')
          ? THUNDER_SKILL
          : world.hasGem('log_starter')
            ? LOG_SKILL
            : MISSILE_SKILL;
    world.learnSkill(starter, SKILL_SCHEDULE.starterInitialCd);
  }

  return world;
}
