import type { Layout } from '../../config/layout';
import { clamp, TAU } from '../../core/math';
import { AFLAG_PULSE_WAVE_FINALE, AFLAG_PULSE_WAVE_TILT_L } from '../../sim/skills/behaviors/pulse';
import type { Area } from '../../sim/types';

// The two cutting edges reappear on opposite wings as the charge resolves.
const CYAN = '#41f3ff';
const VIOLET = '#c29aff';

function diamond(ctx: CanvasRenderingContext2D, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -h);
  ctx.lineTo(w, 0);
  ctx.lineTo(0, h);
  ctx.lineTo(-w, 0);
  ctx.closePath();
  ctx.fill();
}

export function drawPulseWave(ctx: CanvasRenderingContext2D, a: Area, layout: Layout): void {
  const finale = (a.flags & AFLAG_PULSE_WAVE_FINALE) !== 0;
  const charging = a.auxTimer > 0;
  if (charging && (!finale || a.auxTimer > a.tuneTime)) return;

  // Local art coordinates span the 540-unit battlefield. Keep wakes off the wall HP bar.
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, layout.W, layout.WALL_Y + 6);
  ctx.clip();
  const fade = clamp((a.y - layout.SPAWN_Y + a.height * 0.5 + 20) / 85, 0, 1);
  ctx.globalAlpha = fade;
  ctx.translate(a.x, a.y);
  ctx.scale(a.width / 540, 1);

  if (!finale) {
    const left = (a.flags & AFLAG_PULSE_WAVE_TILT_L) !== 0;
    const edge = left ? CYAN : VIOLET;
    ctx.scale(left ? -1 : 1, a.height / 38);
    // A tapered, mirrored cut. The bright edge stays inside the actual swept band.
    const wake = ctx.createLinearGradient(0, -18, 0, 55);
    wake.addColorStop(0, left ? '#159af6ce' : '#8245edce');
    wake.addColorStop(1, left ? '#0c83ee00' : '#7c3aed00');
    ctx.fillStyle = wake;
    ctx.beginPath();
    ctx.moveTo(-270, 18);
    ctx.quadraticCurveTo(30, -38, 270, -9);
    ctx.quadraticCurveTo(118, 80, -270, 28);
    ctx.fill();

    const glass = ctx.createLinearGradient(0, -12, 0, 28);
    glass.addColorStop(0, edge);
    glass.addColorStop(1, left ? '#0695da55' : '#973ffb55');
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.moveTo(-270, 18);
    ctx.quadraticCurveTo(30, -38, 270, -9);
    ctx.lineTo(170, 8);
    ctx.lineTo(196, -1);
    ctx.quadraticCurveTo(56, 23, -126, 25);
    ctx.lineTo(-40, 10);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fbffff';
    ctx.beginPath();
    ctx.moveTo(-270, 18);
    ctx.quadraticCurveTo(30, -38, 270, -9);
    ctx.quadraticCurveTo(54, -13, -270, 18);
    ctx.fill();

    ctx.strokeStyle = edge;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-195, 27);
    ctx.quadraticCurveTo(12, 50, 212, 5);
    ctx.stroke();
    for (let i = 0; i < 12; i++) {
      const trail = (a.age * 3 + i * 0.37) % 1;
      ctx.globalAlpha = fade * (1 - trail);
      ctx.fillStyle = i % 3 === 0 ? '#ffffff' : edge;
      ctx.fillRect(i * 41 - 203 - 26 * trail, 25 - 2 * i + 42 * trail, 3, 7);
    }

    // Cross-cut glint travels along the blade in its own direction.
    const t = (a.age * 2.2) % 1;
    ctx.translate(-270 + t * (600 - 60 * t), 18 - t * (112 - 85 * t));
    ctx.globalAlpha = fade * Math.sin(Math.PI * t);
    diamond(ctx, 12, 28, edge);
    diamond(ctx, 6, 24, '#ffffff');
    diamond(ctx, 61, 5, '#ffffff');
    ctx.restore();
    return;
  }

  const charge = charging ? 1 - a.auxTimer / a.tuneTime : 1;
  const release = 1 - (1 - Math.min(1, a.age / 0.16)) ** 3;
  const pulse = Math.sin(a.age * 11);
  // Hold the prism just above the battlements. The wings unfold from that same point.
  ctx.translate(0, -38 + 31 * release);
  ctx.scale(1, 1 + (a.height / 72 - 1) * 0.55 * release);
  const glow = ctx.createRadialGradient(0, 0, 6, 0, 0, 88);
  glow.addColorStop(0, '#fff29b');
  glow.addColorStop(0.36, '#fda82986');
  glow.addColorStop(1, '#ff601200');
  ctx.fillStyle = glow;
  ctx.fillRect(-88, -88, 176, 176);

  // The hit is already full width during the first frames of the unfurl.
  if (!charging && release < 1) {
    diamond(ctx, 292, (1 - release) * 16, '#ffbf41');
    diamond(ctx, 287, (1 - release) * 8, '#fffde0');
  }
  for (let side = -1; side <= 1; side += 2) {
    const tint = side < 0 ? CYAN : VIOLET;
    ctx.save();
    ctx.scale(side, 1);
    if (charging) {
      // Opposing light streams converge, then disappear into the central crystal.
      ctx.strokeStyle = tint;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(15, 0);
      ctx.quadraticCurveTo(128, 12, 260, -30);
      ctx.stroke();
      for (let i = 0; i < 5; i++) {
        const t = 1 - ((charge * 1.5 + i / 5) % 1);
        ctx.save();
        ctx.translate(15 + t * (226 + 19 * t), t * (24 - 54 * t));
        ctx.rotate(0.12 - t * 0.42);
        diamond(ctx, 28 * (1 - t), 6, tint);
        diamond(ctx, 18 * (1 - t), 3, '#ffffff');
        ctx.restore();
      }
    } else {
      // Layered, open wing silhouette. Only thin highlights reach solid white.
      ctx.scale(0.18 + 0.82 * release, 0.6 + 0.4 * release);
      ctx.rotate(0.16 * (1 - release) + pulse * 0.044);
      const wake = ctx.createLinearGradient(0, -12, 0, 130);
      wake.addColorStop(0, '#ffb2287d');
      wake.addColorStop(0.36, '#ff962742');
      wake.addColorStop(1, '#ff881000');
      ctx.fillStyle = wake;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(270, -26);
      // Break up the trailing edge into short rays instead of a solid curtain.
      for (let i = 0; i < 9; i++) {
        const x = 270 - 30 * i;
        const y = 18 + i * 6;
        ctx.lineTo(x - 32, y + 45 + Math.sin(a.age * 12 + i) * 16);
        ctx.lineTo(x - 30, y);
      }
      ctx.fill();
      const sheen = ctx.createLinearGradient(0, 0, 260, 0);
      sheen.addColorStop(0, '#fffcdc');
      sheen.addColorStop(0.5, '#ffb020');
      sheen.addColorStop(1, '#fffbd1');
      for (let i = 0; i < 3; i++) {
        ctx.save();
        const flutter = Math.sin(a.age * 11 - i * 1.2);
        ctx.translate(11 + i * 2, i * 14 - 4);
        ctx.scale(1 - i * (0.21 + 0.025 * flutter), 1 - i * 0.14);
        ctx.rotate(i * (0.14 + flutter * 0.05));
        ctx.fillStyle = i === 2 ? tint : '#fc821bd6';
        ctx.beginPath();
        ctx.moveTo(0, 8);
        ctx.lineTo(70, -13);
        ctx.lineTo(52, -3);
        ctx.quadraticCurveTo(156, -3, 262, -30);
        ctx.quadraticCurveTo(217, -5, 174, 4);
        ctx.lineTo(185, -3);
        ctx.lineTo(78, 15);
        ctx.lineTo(92, 6);
        ctx.lineTo(0, 18);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = i === 0 ? '#fffde0' : i === 1 ? sheen : '#f1faff';
        ctx.beginPath();
        ctx.moveTo(0, 8);
        ctx.lineTo(70, -13);
        ctx.lineTo(52, -3);
        ctx.quadraticCurveTo(156, -3, 262, -30);
        ctx.quadraticCurveTo(200, -4, 114, -1);
        ctx.lineTo(123, -7);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      // A pulse of light travels out to each tip, leaving short, staggered rays.
      const t = (a.age * 1.9) % 1;
      ctx.translate(0, -10);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 15; i++) {
        const lag = (a.age * 2.6 + i * 0.37) % 1;
        ctx.globalAlpha = fade * (1 - lag);
        ctx.fillStyle = i % 3 === 0 ? tint : '#ffe475';
        ctx.fillRect(22 + i * 17 - 13 * lag, 58 - i * 4 + lag * 82, 3, 4 + 12 * lag);
      }
      ctx.globalAlpha = fade * Math.sin(Math.PI * t);
      ctx.translate(260 * t, 4 - t * t * 21);
      diamond(ctx, 66, 4, '#ffdc54');
      diamond(ctx, 5, 26, '#ffdc54');
    }
    ctx.restore();
  }

  if (!charging) {
    ctx.fillStyle = '#ffcc4555';
    ctx.beginPath();
    ctx.moveTo(-14, 21);
    ctx.lineTo(0, 126 + pulse * 18);
    ctx.lineTo(14, 21);
    ctx.fill();
  }
  const radius = 34 + (1 - charge) * 59 + pulse * 2;
  ctx.strokeStyle = '#ffdc61';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const angle = (i * TAU) / 4 + charge * 3 + a.age * 2;
    ctx.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    ctx.arc(0, 0, radius, angle, angle + 1.25);
  }
  ctx.stroke();
  const scale = 0.4 + charge * 0.6 + release * pulse * 0.045;
  ctx.scale(scale, scale);
  diamond(ctx, 26, 50, '#ffb21b');
  diamond(ctx, 67, 10, '#ffed91');
  diamond(ctx, 23, 42, '#fff8bb');
  diamond(ctx, 18, 31, '#752752');
  diamond(ctx, 12, 24, '#ff742c');
  diamond(ctx, 7, 20, '#ffffff');
  diamond(ctx, 14, 5, '#ffffff');
  ctx.restore();
}
