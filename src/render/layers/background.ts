import type { Layout } from '../../config/layout';
import type { StageTheme } from '../../data/balance';
import { TAU } from '../../core/math';
import { Rng } from '../../core/rng';
import { THEME_PAPER } from '../palette';

/**
 * Offscreen-cached paper background + battlefield magic circle + theme doodles.
 * Rebuilt only when stage theme or logical layout changes.
 */
export class BackgroundLayer {
  private cache: HTMLCanvasElement | null = null;
  private cacheKey = '';

  clear(): void {
    if (this.cache) {
      this.cache.width = 0;
      this.cache.height = 0;
      this.cache = null;
    }
    this.cacheKey = '';
  }

  draw(ctx: CanvasRenderingContext2D, layout: Layout, theme: StageTheme): void {
    const key = `${theme}:${layout.W}:${layout.H}:${layout.WALL_Y}:${layout.SPAWN_Y}`;
    if (!this.cache || this.cacheKey !== key) {
      this.cache = this.build(layout, theme);
      this.cacheKey = key;
    }
    ctx.drawImage(this.cache, 0, 0);
  }

  private build(layout: Layout, theme: StageTheme): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = layout.W;
    canvas.height = layout.H;
    const c = canvas.getContext('2d');
    if (!c) return canvas;

    const { W, H, WALL_Y, SPAWN_Y } = layout;
    const base = THEME_PAPER[theme];
    const isDark = theme === 'throne';
    const midY = (Math.max(0, SPAWN_Y) + WALL_Y) * 0.5;

    // 1. Paper base + subtle vignette
    c.fillStyle = base;
    c.fillRect(0, 0, W, H);

    const grad = c.createRadialGradient(W * 0.5, midY, 120, W * 0.5, midY + 30, 660);
    grad.addColorStop(0, isDark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.35)');
    grad.addColorStop(1, isDark ? 'rgba(0,0,0,0.45)' : 'rgba(0,0,0,0.055)');
    c.fillStyle = grad;
    c.fillRect(0, 0, W, H);

    // 2. Deterministic paper texture speckles
    const rng = new Rng(1234);
    for (let i = 0; i < 280; i++) {
      c.fillStyle = isDark
        ? `rgba(255,255,255,${(0.025 + rng.next() * 0.04).toFixed(3)})`
        : `rgba(0,0,0,${(0.02 + rng.next() * 0.03).toFixed(3)})`;
      c.beginPath();
      c.arc(rng.next() * W, rng.next() * H, 0.6 + rng.next() * 1.4, 0, TAU);
      c.fill();
    }

    // 3. Faint arcane circle centered on battlefield
    const circleY = WALL_Y - 330;
    c.strokeStyle = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.05)';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(W * 0.5, circleY, 232, 0, TAU);
    c.stroke();

    c.setLineDash([4, 10]);
    c.beginPath();
    c.arc(W * 0.5, circleY, 200, 0, TAU);
    c.stroke();
    c.setLineDash([]);

    // 4. Hand-drawn doodle tufts, cracks, pebbles inside battlefield
    const doodleMinY = Math.max(84, SPAWN_Y + 30);
    const doodleSpanY = Math.max(200, WALL_Y - 40 - doodleMinY);
    c.strokeStyle = isDark ? 'rgba(255,255,255,0.2)' : 'rgba(26,26,26,0.2)';
    c.lineWidth = 2;
    c.lineCap = 'round';
    for (let i = 0; i < 24; i++) {
      const x = 18 + rng.next() * (W - 36);
      const y = doodleMinY + rng.next() * doodleSpanY;
      const k = rng.next();
      if (k < 0.5) {
        for (let j = -1; j <= 1; j++) {
          c.beginPath();
          c.moveTo(x + j * 5, y);
          c.quadraticCurveTo(x + j * 6, y - 8, x + j * 10, y - 11);
          c.stroke();
        }
      } else if (k < 0.8) {
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + 8, y + 5);
        c.lineTo(x + 3, y + 10);
        c.lineTo(x + 12, y + 14);
        c.stroke();
      } else {
        c.beginPath();
        c.ellipse(x, y, 6, 4, 0.3, 0, TAU);
        c.stroke();
      }
    }

    // 5. Theme-specific monochrome / low-saturation details
    if (theme === 'snow') {
      c.fillStyle = 'rgba(255,255,255,0.78)';
      for (let i = 0; i < 50; i++) {
        c.beginPath();
        c.arc(rng.next() * W, rng.next() * WALL_Y, 1 + rng.next() * 2, 0, TAU);
        c.fill();
      }
    } else if (theme === 'sand') {
      c.strokeStyle = 'rgba(120,100,60,0.14)';
      c.lineWidth = 2.5;
      for (let i = 0; i < 7; i++) {
        const y = doodleMinY + i * 95 + rng.next() * 20;
        if (y > WALL_Y - 20) break;
        c.beginPath();
        c.moveTo(-10, y);
        c.quadraticCurveTo(W * 0.5, y + 22, W + 10, y);
        c.stroke();
      }
    } else if (theme === 'swamp' || theme === 'abyss') {
      c.strokeStyle = 'rgba(60,110,145,0.14)';
      c.lineWidth = 2;
      for (let i = 0; i < 10; i++) {
        const x = 40 + rng.next() * (W - 80);
        const y = doodleMinY + rng.next() * doodleSpanY;
        c.beginPath();
        c.ellipse(x, y, 16 + rng.next() * 14, 6 + rng.next() * 4, 0, 0, TAU);
        c.stroke();
      }
    } else if (theme === 'lava') {
      c.strokeStyle = 'rgba(224,49,39,0.16)';
      c.lineWidth = 2.2;
      for (let i = 0; i < 9; i++) {
        const x = 30 + rng.next() * (W - 60);
        const y = doodleMinY + rng.next() * doodleSpanY;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + 14, y + 8);
        c.lineTo(x + 6, y + 18);
        c.lineTo(x + 22, y + 26);
        c.stroke();
      }
    } else if (theme === 'forest') {
      c.strokeStyle = 'rgba(35,75,45,0.14)';
      c.lineWidth = 2;
      for (let i = 0; i < 8; i++) {
        const x = 28 + rng.next() * (W - 56);
        const y = doodleMinY + rng.next() * doodleSpanY;
        c.beginPath();
        c.moveTo(x, y - 16);
        c.lineTo(x - 10, y);
        c.lineTo(x + 10, y);
        c.closePath();
        c.stroke();
      }
    } else if (theme === 'sky') {
      c.strokeStyle = 'rgba(70,120,165,0.14)';
      c.lineWidth = 2.2;
      for (let i = 0; i < 7; i++) {
        const x = 40 + rng.next() * (W - 80);
        const y = doodleMinY + rng.next() * doodleSpanY;
        c.beginPath();
        c.arc(x - 12, y, 10, Math.PI, 0);
        c.arc(x, y - 4, 13, Math.PI, 0);
        c.arc(x + 14, y, 10, Math.PI, 0);
        c.stroke();
      }
    } else if (theme === 'storm') {
      c.strokeStyle = 'rgba(26,26,26,0.12)';
      c.lineWidth = 2;
      for (let i = 0; i < 12; i++) {
        const x = 20 + rng.next() * (W - 80);
        const y = doodleMinY + rng.next() * doodleSpanY;
        c.beginPath();
        c.moveTo(x, y);
        c.quadraticCurveTo(x + 26, y - 8, x + 52, y - 2);
        c.stroke();
      }
    } else if (theme === 'throne') {
      c.strokeStyle = 'rgba(255,255,255,0.18)';
      c.lineWidth = 2;
      // Inverted white-ink rune star in center
      c.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU;
        c.moveTo(W * 0.5 + Math.cos(a) * 140, circleY + Math.sin(a) * 140);
        c.lineTo(W * 0.5 + Math.cos(a) * 230, circleY + Math.sin(a) * 230);
      }
      c.stroke();
    }

    return canvas;
  }
}
