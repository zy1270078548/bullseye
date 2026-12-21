export interface LifecycleCallbacks {
  onBackground?: () => void;
  onForeground?: () => void;
  onPageHide?: () => void;
}

/**
 * Handles mobile browser backgrounding (visibilitychange / pagehide) and Screen Wake Lock.
 */
export class LifecycleManager {
  private readonly callbacks: LifecycleCallbacks;
  private wakeLockWanted = false;
  private wakeLock: WakeLockSentinel | null = null;

  constructor(callbacks: LifecycleCallbacks = {}) {
    this.callbacks = callbacks;
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    window.addEventListener('pagehide', this.onPageHide);
    window.addEventListener('pageshow', this.onPageShow);
  }

  async setWakeLock(active: boolean): Promise<void> {
    this.wakeLockWanted = active;
    if (active) {
      await this.requestWakeLock();
    } else {
      await this.releaseWakeLock();
    }
  }

  dispose(): void {
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('pagehide', this.onPageHide);
    window.removeEventListener('pageshow', this.onPageShow);
    void this.releaseWakeLock();
  }

  private async requestWakeLock(): Promise<void> {
    if (document.hidden || this.wakeLock) return;
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator) || !navigator.wakeLock) {
      return;
    }
    try {
      this.wakeLock = await navigator.wakeLock.request('screen');
    } catch {
      this.wakeLock = null;
    }
  }

  private async releaseWakeLock(): Promise<void> {
    if (!this.wakeLock) return;
    const current = this.wakeLock;
    this.wakeLock = null;
    try {
      if (!current.released) {
        await current.release();
      }
    } catch {
      // Ignore release failures.
    }
  }

  private readonly onVisibilityChange = (): void => {
    if (document.hidden) {
      void this.releaseWakeLock();
      this.callbacks.onBackground?.();
    } else {
      if (this.wakeLockWanted) {
        void this.requestWakeLock();
      }
      this.callbacks.onForeground?.();
    }
  };

  private readonly onPageHide = (): void => {
    void this.releaseWakeLock();
    this.callbacks.onPageHide?.();
  };

  private readonly onPageShow = (): void => {
    if (!document.hidden) {
      if (this.wakeLockWanted) {
        void this.requestWakeLock();
      }
      this.callbacks.onForeground?.();
    }
  };
}
