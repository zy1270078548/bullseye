import type { Layout } from '../../config/layout';
import { clamp, TAU } from '../../core/math';
import { PALETTE } from '../palette';

/**
 * Draws the crisp pixel-art blue-robed wizard standing behind the stone battlement,
 * with a glowing arcane staff orb aligned to (CAST_ORIGIN_X, CAST_ORIGIN_Y).
 */
export function drawWizard(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  time: number,
  castAnim = 0,
): void {
  const p = 3; // 3px crisp pixel block
  const bobY = Math.round(Math.sin(time * 3.0)) * 2;
  const cx = Math.round(layout.WIZARD_X);
  const cy = Math.round(layout.WIZARD_Y + bobY);
  const glow = clamp(castAnim / 0.3, 0, 1);

  const orbX = Math.round(layout.CAST_ORIGIN_X);
  const orbY = Math.round(layout.CAST_ORIGIN_Y);

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // 1. Subtle pixel arcane rune ring underfoot
  ctx.fillStyle = glow > 0.05 ? 'rgba(56, 189, 248, 0.35)' : 'rgba(148, 163, 184, 0.16)';
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU + time * (0.4 + glow * 1.8);
    const rx = Math.round((cx + Math.cos(a) * 44) / p) * p;
    const ry = Math.round((cy + 14 + Math.sin(a) * 12) / p) * p;
    ctx.fillRect(rx, ry, p, p);
  }

  // 2. Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.fillRect(cx - 21, cy + 15, 42, 9);

  // Helper to draw pixel rectangles relative to wizard center
  const px = (gx: number, gy: number, gw: number, gh: number, col: string): void => {
    ctx.fillStyle = col;
    ctx.fillRect(cx + gx * p, cy + gy * p, gw * p, gh * p);
  };

  // 3. Blue wizard robe silhouette (dark outline + royal blue body + light fold + gold trim)
  px(-6, -3, 12, 9, PALETTE.ink);
  px(-7, 2, 14, 5, PALETTE.ink);
  px(-5, -2, 10, 7, '#1d4ed8');
  px(-6, 2, 12, 4, '#1e40af');
  // Robe highlights & center cloak sash
  px(-3, -2, 3, 7, '#3b82f6');
  px(-1, -1, 2, 6, '#60a5fa');
  px(-5, 5, 10, 1, '#ffd166'); // Gold hem trim

  // 4. Shoulders / sleeves (right arm raised toward staff)
  px(-7, -2, 3, 4, PALETTE.ink);
  px(-6, -1, 2, 3, '#2563eb');
  px(4, -4, 4, 4, PALETTE.ink);
  px(5, -3, 2, 3, '#3b82f6');

  // 5. Pointed wizard hat (facing upward toward battlefield like classic tower defense!)
  px(-8, -5, 16, 3, PALETTE.ink); // Wide brim outline
  px(-7, -4, 14, 1, '#2563eb');
  px(-6, -5, 12, 1, '#3b82f6');
  px(-5, -8, 10, 3, PALETTE.ink);
  px(-4, -7, 8, 2, '#1d4ed8');
  px(-3, -10, 6, 3, PALETTE.ink);
  px(-2, -9, 4, 2, '#2563eb');
  px(-1, -12, 3, 3, PALETTE.ink);
  px(0, -11, 2, 2, '#3b82f6');
  px(-4, -5, 8, 1, '#ffd166'); // Gold hat band

  // 6. Wooden pixel staff leading cleanly to CAST_ORIGIN orb
  const staffBaseX = cx + 6 * p;
  const staffBaseY = cy + 4 * p;
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const sx = Math.round((staffBaseX + (orbX - staffBaseX) * t) / p) * p;
    const sy = Math.round((staffBaseY + (orbY + 6 - staffBaseY) * t) / p) * p;
    ctx.fillStyle = PALETTE.ink;
    ctx.fillRect(sx - p, sy, p * 3, p);
    ctx.fillStyle = i % 3 === 0 ? '#b45309' : '#92400e';
    ctx.fillRect(sx, sy, p, p);
  }

  // 7. Glowing cyan/gold pixel crystal orb at (CAST_ORIGIN_X, CAST_ORIGIN_Y)
  const orbCore = glow > 0.05 ? '#fef08a' : '#e0f2fe';
  const orbMid = glow > 0.05 ? '#ffd166' : '#38bdf8';
  const orbOuter = glow > 0.05 ? 'rgba(255, 209, 102, 0.35)' : 'rgba(56, 189, 248, 0.25)';

  // Outer ambient square pixel aura
  ctx.fillStyle = orbOuter;
  const auraR = glow > 0.05 ? 12 : 9;
  ctx.fillRect(orbX - auraR, orbY - auraR, auraR * 2, auraR * 2);

  // Crystal diamond
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(orbX - 6, orbY - 6, 12, 12);
  ctx.fillStyle = orbMid;
  ctx.fillRect(orbX - 4, orbY - 4, 8, 8);
  ctx.fillStyle = orbCore;
  ctx.fillRect(orbX - 2, orbY - 2, 4, 4);

  // Orbiting pixel sparkles around staff orb
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + time * (2.6 + glow * 4.5);
    const dist = 11 + glow * 5 + Math.sin(time * 5 + i) * 2;
    const spX = Math.round((orbX + Math.cos(a) * dist) / p) * p;
    const spY = Math.round((orbY + Math.sin(a) * dist) / p) * p;
    ctx.fillStyle = i % 2 === 0 ? orbCore : orbMid;
    ctx.fillRect(spX, spY, p, p);
  }

  ctx.restore();
}
