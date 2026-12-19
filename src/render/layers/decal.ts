import type { Layout } from '../../config/layout';
import { TAU } from '../../core/math';
import type { StageTheme } from '../../data/balance';
import { PALETTE } from '../palette';

/**
 * Single offscreen ink-splatter decal canvas (01 §7 & 05 §6).
 * Stamps ink blots on monster kills and fades the entire layer once per second
 * without maintaining per-decal object arrays. Disabled automatically on low quality.
 */
export class DecalLayer {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private width = 0;
  private height = 0;
  private fadeAcc = 0;
  enabled = true;

  private ensureCanvas(w: number, h: number): void {
    if (this.canvas && this.width === w && this.height === h) return;
    this.canvas = document.createElement('canvas');
    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx = this.canvas.getContext('2d');
    this.width = w;
    this.height = h;
    this.fadeAcc = 0;
  }

  clear(): void {
    if (this.ctx && this.width > 0 && this.height > 0) {
      this.ctx.clearRect(0, 0, this.width, this.height);
    }
    this.fadeAcc = 0;
  }

  stampKill(x: number, y: number, r: number, layout: Layout, theme: StageTheme): void {
    if (!this.enabled) return;
    this.ensureCanvas(layout.W, layout.H);
    const c = this.ctx;
    if (!c) return;

    const inkColor = theme === 'throne' ? 'rgba(240,240,238,0.22)' : 'rgba(26,26,26,0.20)';
    c.save();
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = inkColor;

    // Main blot
    const mainR = Math.max(6, Math.min(26, r * 0.55));
    c.beginPath();
    c.ellipse(x, y, mainR * 1.15, mainR * 0.72, (Math.random() - 0.5) * 0.7, 0, TAU);
    c.fill();

    // 4 radial splatter droplets
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * TAU;
      const dist = mainR * (0.8 + Math.random() * 1.15);
      const dr = 1.6 + Math.random() * 3.4;
      c.beginPath();
      c.arc(x + Math.cos(a) * dist, y + Math.sin(a) * dist, dr, 0, TAU);
      c.fill();
    }
    c.restore();
  }

  update(dt: number): void {
    if (!this.enabled || !this.ctx || this.width === 0) return;
    this.fadeAcc += dt;
    if (this.fadeAcc >= 1.0) {
      this.fadeAcc -= 1.0;
      // Gently fade the entire decal canvas once per second (01 §7)
      this.ctx.save();
      this.ctx.globalCompositeOperation = 'destination-out';
      this.ctx.fillStyle = 'rgba(0,0,0,0.16)';
      this.ctx.fillRect(0, 0, this.width, this.height);
      this.ctx.restore();
    }
  }

  draw(ctx: CanvasRenderingContext2D, layout: Layout): void {
    if (!this.enabled || !this.canvas) return;
    if (this.width !== layout.W || this.height !== layout.H) return;
    ctx.drawImage(this.canvas, 0, 0);
  }
}

export const DECAL_PALETTE_REF = PALETTE.ink;
