/**
 * Haptic feedback wrapper. Silently degrades on iOS Safari and unsupported devices.
 */
export class HapticsManager {
  enabled = true;

  private vibrate(pattern: number | number[]): void {
    if (!this.enabled) return;
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore unsupported or blocked vibration calls.
    }
  }

  tap(): void {
    this.vibrate(10);
  }

  levelUp(): void {
    this.vibrate(15);
  }

  wallHit(): void {
    this.vibrate(30);
  }

  bossIntro(): void {
    this.vibrate([60, 40, 60]);
  }
}
