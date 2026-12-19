import type { QualityPreset, ResolvedQuality } from '../config/quality';

/**
 * Monitors frame times and automatically downgrades rendering quality to 'low'
 * if average frame time exceeds 20ms for 3 consecutive seconds in 'auto' mode (01 §7).
 */
export class QualityGovernor {
  private preset: QualityPreset = 'auto';
  private resolved: ResolvedQuality = 'high';
  private bucketMs = 0;
  private bucketFrames = 0;
  private badSeconds = 0;
  private readonly onChange?: (q: ResolvedQuality) => void;

  constructor(initialPreset: QualityPreset = 'auto', onChange?: (q: ResolvedQuality) => void) {
    this.onChange = onChange;
    this.setPreset(initialPreset);
  }

  get currentPreset(): QualityPreset {
    return this.preset;
  }

  get currentQuality(): ResolvedQuality {
    return this.resolved;
  }

  setPreset(preset: QualityPreset): ResolvedQuality {
    this.preset = preset;
    this.bucketMs = 0;
    this.bucketFrames = 0;
    this.badSeconds = 0;
    const next: ResolvedQuality = preset === 'low' ? 'low' : 'high';
    if (next !== this.resolved) {
      this.resolved = next;
      this.onChange?.(this.resolved);
    }
    return this.resolved;
  }

  /**
   * Feeds a measured frame duration in milliseconds.
   * Returns true if an automatic quality downgrade occurred on this sample.
   */
  recordFrame(frameDtMs: number): boolean {
    if (this.preset !== 'auto' || this.resolved === 'low') return false;
    if (frameDtMs <= 0 || frameDtMs > 250) return false;

    this.bucketMs += frameDtMs;
    this.bucketFrames++;

    if (this.bucketMs >= 1000) {
      const avgMs = this.bucketMs / Math.max(1, this.bucketFrames);
      this.bucketMs = 0;
      this.bucketFrames = 0;

      if (avgMs > 20) {
        this.badSeconds++;
        if (this.badSeconds >= 3) {
          this.resolved = 'low';
          this.badSeconds = 0;
          this.onChange?.('low');
          return true;
        }
      } else {
        this.badSeconds = 0;
      }
    }
    return false;
  }
}
