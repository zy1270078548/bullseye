import { TAU } from '../core/math';
import { PALETTE } from './palette';

export const FONT_STACK =
  '-apple-system, "PingFang SC", "Noto Sans SC", "Hiragino Sans GB", sans-serif';

export function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export function drawRune(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  seed: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const k = ((seed % 6) + 6) % 6;
  ctx.beginPath();
  if (k === 0) {
    ctx.moveTo(-s, s * 0.6);
    ctx.lineTo(0, -s * 0.7);
    ctx.lineTo(s, s * 0.6);
  } else if (k === 1) {
    ctx.moveTo(-s, -s * 0.6);
    ctx.lineTo(s * 0.3, -s * 0.6);
    ctx.lineTo(-s * 0.4, s * 0.6);
    ctx.lineTo(s, s * 0.6);
  } else if (k === 2) {
    ctx.moveTo(-s, 0);
    ctx.lineTo(0, -s * 0.7);
    ctx.lineTo(s, 0);
    ctx.lineTo(0, s * 0.7);
    ctx.closePath();
  } else if (k === 3) {
    ctx.moveTo(-s, -s * 0.6);
    ctx.lineTo(s, s * 0.6);
    ctx.moveTo(s, -s * 0.6);
    ctx.lineTo(-s, s * 0.6);
  } else if (k === 4) {
    ctx.arc(0, 0, s * 0.62, 0, TAU);
    ctx.moveTo(0, -s * 0.3);
    ctx.lineTo(0, s * 0.3);
  } else {
    ctx.moveTo(-s, s * 0.6);
    ctx.lineTo(-s, -s * 0.5);
    ctx.lineTo(s * 0.2, -s * 0.5);
    ctx.lineTo(s * 0.2, s * 0.1);
    ctx.lineTo(s, s * 0.1);
    ctx.lineTo(s, s * 0.6);
  }
  ctx.stroke();
  ctx.restore();
}

export function drawHeart(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  color: string = PALETTE.hurt,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(0, s * 0.95);
  ctx.bezierCurveTo(-s * 1.5, -s * 0.1, -s * 0.85, -s * 1.2, 0, -s * 0.4);
  ctx.bezierCurveTo(s * 0.85, -s * 1.2, s * 1.5, -s * 0.1, 0, s * 0.95);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawStarSmall(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  color: string = PALETTE.gold,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU - Math.PI / 2;
    const rr = i % 2 ? s * 0.42 : s;
    const px = Math.cos(a) * rr;
    const py = Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawCrown(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  color: string = PALETTE.gold,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.6;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-s, s * 0.45);
  ctx.lineTo(-s, -s * 0.35);
  ctx.lineTo(-s * 0.45, 0);
  ctx.lineTo(0, -s * 0.62);
  ctx.lineTo(s * 0.45, 0);
  ctx.lineTo(s, -s * 0.35);
  ctx.lineTo(s, s * 0.45);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawShieldIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  color = '#6cd2ff',
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = Math.max(1.8, s * 0.24);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -s);
  ctx.lineTo(s * 0.88, -s * 0.62);
  ctx.lineTo(s * 0.78, s * 0.12);
  ctx.quadraticCurveTo(s * 0.56, s * 0.72, 0, s * 1.05);
  ctx.quadraticCurveTo(-s * 0.56, s * 0.72, -s * 0.78, s * 0.12);
  ctx.lineTo(-s * 0.88, -s * 0.62);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Crisp inner highlight sheen
  ctx.strokeStyle = PALETTE.white;
  ctx.lineWidth = Math.max(1.2, s * 0.16);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-s * 0.36, -s * 0.34);
  ctx.lineTo(-s * 0.28, s * 0.26);
  ctx.stroke();
  ctx.restore();
}
