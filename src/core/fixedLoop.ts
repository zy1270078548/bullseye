export interface FixedStepperOptions {
  stepSec?: number;
  maxFrameDtSec?: number;
  maxStepsPerFrame?: number;
}

export interface AdvanceResult {
  steps: number;
  alpha: number;
  dropped: boolean;
}

/**
 * Fixed-timestep accumulator (default 60Hz).
 * Time scaling increases step count per frame rather than scaling dt,
 * preserving simulation determinism and collision accuracy.
 */
export class FixedStepper {
  readonly stepSec: number;
  readonly maxFrameDtSec: number;
  readonly maxStepsPerFrame: number;

  private acc = 0;
  timeScale = 1;
  paused = false;

  constructor(options: FixedStepperOptions = {}) {
    this.stepSec = options.stepSec ?? 1 / 60;
    this.maxFrameDtSec = options.maxFrameDtSec ?? 0.1;
    this.maxStepsPerFrame = options.maxStepsPerFrame ?? 8;
  }

  get accumulator(): number {
    return this.acc;
  }

  reset(): void {
    this.acc = 0;
  }

  advance(realDtSec: number, onStep: (dt: number) => void): AdvanceResult {
    const clampedDt =
      realDtSec <= 0 ? 0 : realDtSec > this.maxFrameDtSec ? this.maxFrameDtSec : realDtSec;
    let steps = 0;
    let dropped = false;

    if (!this.paused && clampedDt > 0) {
      const scale = this.timeScale > 0 ? this.timeScale : 0;
      this.acc += clampedDt * scale;
      while (this.acc >= this.stepSec && steps < this.maxStepsPerFrame) {
        onStep(this.stepSec);
        this.acc -= this.stepSec;
        steps++;
      }
      if (steps === this.maxStepsPerFrame && this.acc >= this.stepSec) {
        this.acc = 0;
        dropped = true;
      }
    }

    return {
      steps,
      alpha: this.acc / this.stepSec,
      dropped,
    };
  }
}
