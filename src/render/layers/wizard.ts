import type { Layout } from '../../config/layout';
import { clamp, TAU } from '../../core/math';
import { PALETTE } from '../palette';

const CIRCLE_RINGS: ReadonlyArray<readonly [number, number, number]> = [
  [68, 22, 0],
  [52, 16, 0.3],
  [37, 11, -0.2],
];

/**
 * Draws the hooded doodle wizard, triple rotating arcane circles, and staff orb.
 * Staff orb position aligns with layout (CAST_ORIGIN_X, CAST_ORIGIN_Y).
 */
export function drawWizard(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  time: number,
  castAnim = 0,
): void {
  const bobY = Math.sin(time * 2.2) * 1.8;
  const cx = layout.WIZARD_X;
  const cy = layout.WIZARD_Y + bobY;
  const glow = clamp(castAnim / 0.3, 0, 1);

  const orbRelX = layout.CAST_ORIGIN_X - cx;
  const orbRelY = layout.CAST_ORIGIN_Y - cy;

  ctx.save();
  ctx.translate(cx, cy);

  // 1. Rotating triple magic circle underfoot
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 1.9;
  for (let rIdx = 0; rIdx < CIRCLE_RINGS.length; rIdx++) {
    const [rx, ry, baseRot] = CIRCLE_RINGS[rIdx]!;
    ctx.save();
    ctx.translate(0, 6);
    const spinSpeed = 0.25 + glow * 1.6;
    const dir = rIdx % 2 === 0 ? 1 : -1;
    ctx.rotate(baseRot + time * spinSpeed * dir * 0.25);
    ctx.globalAlpha = 0.45 + glow * 0.45;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
    ctx.stroke();

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const px = Math.cos(a) * rx;
      const py = Math.sin(a) * ry;
      ctx.beginPath();
      ctx.moveTo(px - 2.6, py);
      ctx.lineTo(px, py - 3.4);
      ctx.lineTo(px + 2.6, py);
      ctx.lineTo(px, py + 3.4);
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.globalAlpha = 1;

  // 2. White robe
  ctx.fillStyle = PALETTE.white;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 3.0;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-15, -31);
  ctx.quadraticCurveTo(-26, -8, -28, 20);
  ctx.quadraticCurveTo(-14, 27, 0, 22);
  ctx.quadraticCurveTo(14, 27, 28, 20);
  ctx.quadraticCurveTo(26, -8, 15, -31);
  ctx.quadraticCurveTo(0, -38, -15, -31);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 3. Pointed hood
  ctx.beginPath();
  ctx.arc(0, -40, 16, Math.PI * 0.95, Math.PI * 2.05);
  ctx.quadraticCurveTo(19, -26, 9, -22);
  ctx.lineTo(-9, -22);
  ctx.quadraticCurveTo(-19, -26, -16, -38);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 4. Eyes + doodle beard
  ctx.fillStyle = PALETTE.ink;
  ctx.beginPath();
  ctx.arc(-5.2, -33, 2.3, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(5.2, -33, 2.3, 0, TAU);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-7, -26);
  ctx.quadraticCurveTo(0, -15, 7, -26);
  ctx.stroke();

  // 5. Staff + orb aligned with cast origin
  ctx.lineWidth = 3.0;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(22, 19);
  ctx.lineTo(orbRelX - 1, orbRelY + 7);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(orbRelX, orbRelY, 7.5, 0, TAU);
  ctx.fillStyle = glow > 0.05 ? PALETTE.gold : PALETTE.white;
  ctx.fill();
  ctx.stroke();

  if (glow > 0.05) {
    ctx.save();
    ctx.globalAlpha = glow * 0.9;
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 2.6;
    const pulseR = 13 + 3.5 * Math.sin(time * 30);
    ctx.beginPath();
    ctx.arc(orbRelX, orbRelY, pulseR, 0, TAU);
    ctx.stroke();

    // Short doodle sparkle rays around orb
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + time * 4;
      const r1 = 11;
      const r2 = 16 + glow * 4;
      ctx.beginPath();
      ctx.moveTo(orbRelX + Math.cos(a) * r1, orbRelY + Math.sin(a) * r1);
      ctx.lineTo(orbRelX + Math.cos(a) * r2, orbRelY + Math.sin(a) * r2);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore();
}
