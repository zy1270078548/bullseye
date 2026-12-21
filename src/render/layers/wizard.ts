import type { Layout } from '../../config/layout';
import { clamp, TAU } from '../../core/math';
import { PALETTE } from '../palette';
import { getLoadedWizardImage } from '../spriteAssets';

/**
 * Draws the concept-art pixel blue-robed wizard standing behind the stone battlement,
 * with a glowing arcane staff orb aligned near (CAST_ORIGIN_X, CAST_ORIGIN_Y).
 */
export function drawWizard(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  time: number,
  castAnim = 0,
): void {
  const p = 3;
  const glow = clamp(castAnim / 0.3, 0, 1);
  const bobY = Math.round(Math.sin(time * 3.0) * 1.8 - glow * 4);
  const cx = Math.round(layout.WIZARD_X);
  const cy = Math.round(layout.WIZARD_Y + bobY);

  const orbX = Math.round(layout.CAST_ORIGIN_X);
  const orbY = Math.round(layout.CAST_ORIGIN_Y);

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // 1. Subtle pixel arcane rune ring underfoot
  ctx.fillStyle = glow > 0.05 ? 'rgba(56, 189, 248, 0.42)' : 'rgba(148, 163, 184, 0.16)';
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU + time * (0.4 + glow * 1.8);
    const rx = Math.round((cx + Math.cos(a) * 44) / p) * p;
    const ry = Math.round((cy + 20 + Math.sin(a) * 11) / p) * p;
    ctx.fillRect(rx, ry, p, p);
  }

  // 2. Ground shadow
  ctx.fillStyle = 'rgba(4, 6, 12, 0.48)';
  ctx.beginPath();
  ctx.ellipse(cx - 2, cy + 25, 28, 8, 0, 0, TAU);
  ctx.fill();

  const img = getLoadedWizardImage();
  if (img) {
    // Blit crisp studio-grade pixel-art blue-robed wizard sprite
    const size = 90;
    const drawX = Math.round(cx - size * 0.46);
    const drawY = Math.round(cy - size * 0.62);
    ctx.drawImage(img, drawX, drawY, size, size);

    // Dynamic glowing staff-cast pulse aligned cleanly with the sprite's crystal orb
    const staffOrbX = Math.round(drawX + size * 0.8);
    const staffOrbY = Math.round(drawY + size * 0.22);
    const pulseR = 12 + glow * 12 + Math.sin(time * 6) * 2;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(staffOrbX, staffOrbY, 2, staffOrbX, staffOrbY, pulseR);
    g.addColorStop(0, glow > 0.05 ? 'rgba(254, 240, 138, 0.9)' : 'rgba(224, 242, 254, 0.65)');
    g.addColorStop(0.45, glow > 0.05 ? 'rgba(250, 204, 21, 0.5)' : 'rgba(56, 189, 248, 0.35)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(staffOrbX, staffOrbY, pulseR, 0, TAU);
    ctx.fill();

    // Orbiting pixel sparkles around crystal orb
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + time * (2.6 + glow * 4.5);
      const dist = 12 + glow * 6 + Math.sin(time * 5 + i) * 2;
      const spX = Math.round(staffOrbX + Math.cos(a) * dist);
      const spY = Math.round(staffOrbY + Math.sin(a) * dist);
      ctx.fillStyle = glow > 0.05 ? '#fef08a' : '#7dd3fc';
      ctx.fillRect(spX - 1, spY - 1, 3, 3);
    }
    ctx.restore();
    ctx.restore();
    return;
  }

  // Fallback crisp pixel wizard before PNG finishes decoding
  const px = (gx: number, gy: number, gw: number, gh: number, col: string): void => {
    ctx.fillStyle = col;
    ctx.fillRect(cx + gx * p, cy + gy * p, gw * p, gh * p);
  };
  px(-6, -3, 12, 9, PALETTE.ink);
  px(-5, -2, 10, 7, '#1d4ed8');
  px(-3, -2, 3, 7, '#3b82f6');
  px(-5, 5, 10, 1, '#ffd166');
  px(-7, -5, 14, 3, PALETTE.ink);
  px(-6, -4, 12, 1, '#2563eb');
  px(-4, -8, 8, 3, '#1d4ed8');
  px(-4, -5, 8, 1, '#ffd166');
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(orbX - 4, orbY - 4, 8, 8);
  ctx.restore();
}
