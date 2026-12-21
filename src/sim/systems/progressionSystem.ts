import { JUICE_TIMING, xpNeedForLevel } from '../../data/balance';
import type { World } from '../World';

// Sim time corresponding to 0.25s real-time under 0.4x level-up slow-mo
const LEVEL_UP_SIM_DELAY_SEC = JUICE_TIMING.levelUpSlowMoSec * JUICE_TIMING.levelUpTimeScale;

/**
 * Checks XP threshold, increments level & pendingPicks (supports multi-level jumps),
 * and opens three-choice offers after brief level-up slow-mo (02 §10).
 */
export function updateProgressionSystem(world: World, dt: number): void {
  if (world.suppressOffers) return;
  const prog = world.progression;
  let gained = 0;

  while (prog.xp >= prog.xpNeed) {
    prog.xp -= prog.xpNeed;
    prog.level++;
    prog.xpNeed = xpNeedForLevel(prog.level);
    prog.pendingPicks++;
    gained++;
  }

  if (gained > 0) {
    world.events.emit('levelUp', {
      level: prog.level,
      pendingPicks: prog.pendingPicks,
    });
    if (prog.levelUpDelayT <= 0) {
      prog.levelUpDelayT = LEVEL_UP_SIM_DELAY_SEC;
    }
  }

  if (prog.pendingPicks > 0 && world.state === 'playing' && !world.suppressOffers) {
    if (prog.levelUpDelayT > 0) {
      prog.levelUpDelayT = Math.max(0, prog.levelUpDelayT - dt);
    }
    if (prog.levelUpDelayT <= 1e-6) {
      prog.levelUpDelayT = 0;
      world.openOffers();
    }
  }
}
