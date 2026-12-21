import type { Layout } from '../../config/layout';
import type { StageTheme } from '../../data/balance';
import { PALETTE } from '../palette';

/**
 * Single offscreen pixel-scorch decal canvas.
 * Stamps crisp pixel-grid battle scorch/essence marks on monster kills and fades gently every second.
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

    const sx = Math.round(x / 4) * 4;
    const sy = Math.round(y / 4) * 4;
    const mainR = Math.max(6, Math.min(22, Math.round(r * 0.5)));

    c.save();
    c.globalCompositeOperation = 'source-over';
    // Dark stone scorch center
    c.fillStyle = theme === 'snow' ? 'rgba(15, 23, 42, 0.28)' : 'rgba(6, 9, 18, 0.34)';
    c.fillRect(sx - mainR, sy - Math.round(mainR * 0.6), mainR * 2, Math.round(mainR * 1.2));

    // Faint pixel essence flecks
    c.fillStyle = theme === 'lava' ? 'rgba(251, 146, 60, 0.14)' : 'rgba(56, 189, 248, 0.11)';
    for (let i = 0; i < 4; i++) {
      const ox = Math.round(((Math.random() - 0.5) * mainR * 3) / 4) * 4;
      const oy = Math.round(((Math.random() - 0.5) * mainR * 2.2) / 4) * 4;
      c.fillRect(sx + ox, sy + oy, 4, 4);
    }
    c.restore();
  }

  update(dt: number): void {
    if (!this.enabled || !this.ctx || this.width === 0) return;
    this.fadeAcc += dt;
    if (this.fadeAcc >= 1.0) {
      this.fadeAcc -= 1.0;
      this.ctx.save();
      this.ctx.globalCompositeOperation = 'destination-out';
      this.ctx.fillStyle = 'rgba(0,0,0,0.18)';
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
