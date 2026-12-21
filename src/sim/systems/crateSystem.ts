import { CRATE_CONSTANTS, CRATE_REWARDS, type CrateRewardDef } from '../../data/crates';
import type { Monster } from '../types';
import type { World } from '../World';

const CRATE_WEIGHTS: readonly number[] = CRATE_REWARDS.map((r) => r.weight);

/**
 * Applies a specific Supply Crate reward to `world` (deterministic, testable directly).
 */
export function applyCrateReward(
  world: World,
  reward: CrateRewardDef,
  x: number,
  y: number,
): void {
  switch (reward.id) {
    case 'double_pick': {
      world.progression.pendingPicks += 2;
      break;
    }
    case 'triple_pick': {
      world.progression.pendingPicks += 3;
      break;
    }
    case 'wall_bastion': {
      const heal = Math.round(world.wall.max * CRATE_CONSTANTS.wallHealPct);
      const shield = Math.round(world.wall.max * CRATE_CONSTANTS.wallShieldPct);
      world.wall.hp = Math.min(world.wall.max, world.wall.hp + heal);
      world.wall.shield = Math.min(world.wall.max, world.wall.shield + shield);
      break;
    }
    case 'arcane_overdrive': {
      world.overdriveT = Math.max(world.overdriveT, CRATE_CONSTANTS.overdriveDurationSec);
      for (let i = 0; i < world.skills.length; i++) {
        const s = world.skills[i]!;
        if (!s.channeling) {
          s.cdLeft = 0;
          s.retryTimer = 0;
        }
      }
      break;
    }
  }

  world.events.emit('crateOpened', {
    x,
    y,
    rewardId: reward.id,
    name: reward.name,
    icon: reward.icon,
    desc: reward.desc,
  });
}

/**
 * Elite Supply Crate trigger (Phase A-1):
 * Defeating any Elite monster drops a supply crate rolled deterministically from `world.rng.offer`.
 */
export function handleCrateOnEliteKill(world: World, dead: Monster): CrateRewardDef | null {
  if (dead.rank !== 'elite') return null;
  const picked = world.rng.offer.weighted(CRATE_REWARDS, CRATE_WEIGHTS) ?? CRATE_REWARDS[0]!;
  applyCrateReward(world, picked, dead.x, dead.y);

  // Crate Magnet gem (空投信标): chance to drop 1 extra supply crate
  if (world.hasGem('crate_magnet') && world.rng.offer.chance(world.getGemValue('crate_magnet', 0.4))) {
    const bonus = world.rng.offer.weighted(CRATE_REWARDS, CRATE_WEIGHTS) ?? CRATE_REWARDS[0]!;
    applyCrateReward(world, bonus, dead.x + 24, dead.y - 16);
  }
  return picked;
}
