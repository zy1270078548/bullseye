export interface ToastItem {
  kind: 'tutorial' | 'achievement' | 'info';
  title: string;
  body: string;
  durationMs?: number;
}

/**
 * Non-blocking top doodle toast queue for Stage 1 tutorial bubbles (04 §5.3)
 * and achievement unlock banners (M6-3). Dismissible on tap.
 */
export class ToastBanner {
  readonly el: HTMLDivElement;
  private readonly queue: ToastItem[] = [];
  private activeTimer: number | null = null;
  private showing = false;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'toast-banner';
    this.el.addEventListener('click', () => this.dismissCurrent());
    parent.appendChild(this.el);
  }

  push(item: ToastItem): void {
    this.queue.push(item);
    if (!this.showing) {
      this.showNext();
    }
  }

  clear(): void {
    this.queue.length = 0;
    this.dismissCurrent();
  }

  private showNext(): void {
    const next = this.queue.shift();
    if (!next) {
      this.showing = false;
      this.el.classList.remove('show', 'toast-ach', 'toast-tut');
      return;
    }

    this.showing = true;
    this.el.className = `toast-banner show ${
      next.kind === 'achievement' ? 'toast-ach' : next.kind === 'tutorial' ? 'toast-tut' : ''
    }`;
    this.el.innerHTML = `
      <div class="toast-content">
        <div class="toast-title">${next.title}</div>
        <div class="toast-body">${next.body}</div>
      </div>
      <span class="toast-close" aria-label="关闭">✕</span>
    `;

    const dur = next.durationMs ?? (next.kind === 'tutorial' ? 6800 : 3800);
    this.clearTimer();
    this.activeTimer = window.setTimeout(() => {
      this.activeTimer = null;
      this.showNext();
    }, dur);
  }

  private dismissCurrent(): void {
    this.clearTimer();
    this.showNext();
  }

  private clearTimer(): void {
    if (this.activeTimer !== null) {
      window.clearTimeout(this.activeTimer);
      this.activeTimer = null;
    }
  }
}
