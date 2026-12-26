import { FixedStepper } from '../core/fixedLoop';
import { SIM_LIMITS } from '../config/quality';
import { JUICE_TIMING } from '../data/balance';
import type { World } from '../sim/World';

export interface BattlePerfMetrics {
  fps: number;
  simStepMs: number;
  lastSteps: number;
}

/**
 * Coordinates fixed-timestep execution of World with speed scaling (1x/2x/3x),
 * slow-motion juice, hit-stop, and pause/choice freezing.
 */
export class BattleController {
  readonly world: World;
  readonly stepper: FixedStepper;

  private userSpeed: 1 | 2 | 3 = 1;
  private hitStopLeft = 0;
  private slowMoLeft = 0;
  private slowMoScale = 1;

  // Rolling perf telemetry for ?debug=1
  private frameAccMs = 0;
  private frameCount = 0;
  private simAccMs = 0;
  private simSamples = 0;
  readonly perf: BattlePerfMetrics = { fps: 60, simStepMs: 0, lastSteps: 0 };

  constructor(world: World) {
    this.world = world;
    this.stepper = new FixedStepper({
      stepSec: SIM_LIMITS.fixedStepSec,
      maxFrameDtSec: SIM_LIMITS.maxFrameDtSec,
      maxStepsPerFrame: SIM_LIMITS.maxStepsPerFrame,
    });

    this.world.events.on('kill', (ev) => {
      if (ev.rank === 'elite' || ev.rank === 'boss') {
        this.triggerHitStop(JUICE_TIMING.eliteKillHitStopSec);
      }
    });
    this.world.events.on('levelUp', () => {
      this.triggerSlowMo(JUICE_TIMING.levelUpSlowMoSec, JUICE_TIMING.levelUpTimeScale);
    });
    this.world.events.on('bossIntro', () => {
      this.triggerSlowMo(JUICE_TIMING.bossIntroSec, JUICE_TIMING.bossIntroTimeScale);
    });
    this.world.events.on('runEnd', () => {
      this.triggerSlowMo(JUICE_TIMING.endSlowMoSec, JUICE_TIMING.endTimeScale);
    });
  }

  get speed(): 1 | 2 | 3 {
    return this.userSpeed;
  }

  setSpeed(speed: 1 | 2 | 3): void {
    this.userSpeed = speed;
  }

  toggleSpeed(): 1 | 2 | 3 {
    this.userSpeed = this.userSpeed === 1 ? 2 : 1;
    return this.userSpeed;
  }

  setPaused(paused: boolean): void {
    this.world.setPaused(paused);
    if (paused) {
      this.stepper.reset();
    }
  }

  chooseOffer(index: number, route: 0 | 1 = 0): boolean {
    const ok = this.world.chooseOffer(index, route);
    if (ok && this.world.state === 'playing') {
      this.stepper.reset();
    }
    return ok;
  }

  reroll(): boolean {
    return this.world.reroll();
  }

  triggerHitStop(sec: number): void {
    if (sec > this.hitStopLeft) this.hitStopLeft = sec;
  }

  triggerSlowMo(sec: number, scale: number): void {
    if (sec > this.slowMoLeft) {
      this.slowMoLeft = sec;
      this.slowMoScale = scale;
    }
  }

  /**
   * Advances simulation for one render frame (`realDtSec`) and returns interpolation alpha.
   */
  update(realDtSec: number, nowMs = 0): { alpha: number; steps: number } {
    const clampedDt = Math.min(Math.max(0, realDtSec), SIM_LIMITS.maxFrameDtSec);

    if (clampedDt > 0) {
      this.frameAccMs += clampedDt * 1000;
      this.frameCount++;
      if (this.frameAccMs >= 400) {
        this.perf.fps = Math.round((this.frameCount * 1000) / this.frameAccMs);
        this.perf.simStepMs =
          this.simSamples > 0 ? Math.round((this.simAccMs / this.simSamples) * 100) / 100 : 0;
        this.frameAccMs = 0;
        this.frameCount = 0;
        this.simAccMs = 0;
        this.simSamples = 0;
      }
    }

    if (this.world.state !== 'playing') {
      this.stepper.paused = true;
      return { alpha: 0, steps: 0 };
    }

    if (this.hitStopLeft > 0) {
      this.hitStopLeft = Math.max(0, this.hitStopLeft - clampedDt);
      return { alpha: this.stepper.accumulator / this.stepper.stepSec, steps: 0 };
    }

    let effectiveScale: number = this.userSpeed;
    if (this.slowMoLeft > 0) {
      this.slowMoLeft = Math.max(0, this.slowMoLeft - clampedDt);
      effectiveScale = this.slowMoScale;
    }

    this.stepper.paused = false;
    this.stepper.timeScale = effectiveScale;

    const hasPerf = nowMs >= 0 && typeof performance !== 'undefined';
    const res = this.stepper.advance(clampedDt, (dt) => {
      const t0 = hasPerf ? performance.now() : 0;
      this.world.step(dt);
      if (hasPerf) {
        this.simAccMs += performance.now() - t0;
        this.simSamples++;
      }
    });

    this.perf.lastSteps = res.steps;
    return { alpha: res.alpha, steps: res.steps };
  }
}
