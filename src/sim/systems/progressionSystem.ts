import { Rng } from '../../core/rng';
import { BATTLE_EVENTS } from '../../data/battleEvents';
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

  // Roll events separately so accepting one cannot reroll the next upgrade.
  const wave = world.wave.current;
  if (
    prog.pendingPicks === 0 &&
    world.lastEventWave < wave &&
    world.wave.elapsed >= 2 &&
    (world.stage.endless ? wave % 10 === 7 : world.stage.id >= 2 && (wave === 7 || wave === 14))
  ) {
    const first = new Rng(world.seed).fork('event').int(0, BATTLE_EVENTS.length - 1);
    const offset = world.stage.endless ? Math.floor(wave / 10) : wave === 7 ? 0 : 1;
    const offers = BATTLE_EVENTS[(first + offset) % BATTLE_EVENTS.length]!;
    world.lastEventWave = wave;
    prog.offers = offers;
    world.state = 'choosing';
    world.events.emit('offersReady', { offers, rerolls: 0 });
    return;
  }
  if (prog.pendingPicks > 0) {
    if (prog.levelUpDelayT > 0) {
      prog.levelUpDelayT = Math.max(0, prog.levelUpDelayT - dt);
    }
    if (prog.levelUpDelayT <= 1e-6) {
      prog.levelUpDelayT = 0;
      world.openOffers();
    }
  }
}
