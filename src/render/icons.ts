import { TAU } from '../core/math';
import type { IconId } from '../sim/types';
import { PALETTE } from './palette';

type IconDrawer = (c: CanvasRenderingContext2D) => void;

const ICON_DRAWERS: Record<IconId, IconDrawer> = {
  missile(c) {
    for (const [dx, dy, rot] of [
      [-17, 10, -0.5],
      [0, -8, 0],
      [17, 10, 0.5],
    ] as const) {
      c.save();
      c.translate(dx, dy);
      c.rotate(rot);
      c.beginPath();
      c.moveTo(0, -20);
      c.lineTo(9, 8);
      c.lineTo(0, 2);
      c.lineTo(-9, 8);
      c.closePath();
      c.fillStyle = PALETTE.white;
      c.fill();
      c.stroke();
      c.beginPath();
      c.moveTo(-3, 10);
      c.lineTo(0, 18);
      c.lineTo(3, 10);
      c.stroke();
      c.restore();
    }
  },
  fireball(c) {
    c.beginPath();
    c.moveTo(0, -25);
    c.bezierCurveTo(16, -9, 21, 6, 11, 16);
    c.bezierCurveTo(6, 22, -6, 22, -11, 16);
    c.bezierCurveTo(-21, 6, -8, -4, -4, -12);
    c.bezierCurveTo(-2, -6, 2, -10, 0, -25);
    c.closePath();
    c.fillStyle = PALETTE.white;
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(0, -2);
    c.bezierCurveTo(8, 6, 8, 14, 0, 16);
    c.bezierCurveTo(-8, 14, -8, 6, 0, -2);
    c.fillStyle = PALETTE.ink;
    c.fill();
  },
  ice(c) {
    c.beginPath();
    c.moveTo(0, -27);
    c.lineTo(12, -6);
    c.lineTo(6, 21);
    c.lineTo(0, 27);
    c.lineTo(-6, 21);
    c.lineTo(-12, -6);
    c.closePath();
    c.fillStyle = PALETTE.white;
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(0, -27);
    c.lineTo(0, 27);
    c.moveTo(-12, -6);
    c.lineTo(0, 4);
    c.lineTo(12, -6);
    c.stroke();
  },
  thunder(c) {
    c.beginPath();
    c.moveTo(7, -27);
    c.lineTo(-13, 3);
    c.lineTo(-1, 3);
    c.lineTo(-7, 27);
    c.lineTo(15, -4);
    c.lineTo(2, -4);
    c.closePath();
    c.fillStyle = PALETTE.white;
    c.fill();
    c.stroke();
  },
  log(c) {
    c.beginPath();
    c.moveTo(-26, -12);
    c.lineTo(12, -12);
    c.lineTo(12, 12);
    c.lineTo(-26, 12);
    c.quadraticCurveTo(-31, 0, -26, -12);
    c.closePath();
    c.fillStyle = PALETTE.white;
    c.fill();
    c.stroke();
    c.beginPath();
    c.ellipse(12, 0, 9, 12, 0, 0, TAU);
    c.fill();
    c.stroke();
    c.beginPath();
    c.ellipse(12, 0, 4, 6, 0, 0, TAU);
    c.stroke();
  },
  pulse(c) {
    c.beginPath();
    c.moveTo(-10, 27);
    c.lineTo(-5, -11);
    c.lineTo(5, -11);
    c.lineTo(10, 27);
    c.closePath();
    c.fillStyle = PALETTE.white;
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(-15, -16);
    c.lineTo(0, -29);
    c.lineTo(15, -16);
    c.moveTo(-8, -22);
    c.lineTo(0, -14);
    c.lineTo(8, -22);
    c.stroke();
  },
  focus(c) {
    c.beginPath();
    c.moveTo(-25, -20);
    c.lineTo(2, -3);
    c.moveTo(25, -20);
    c.lineTo(2, -3);
    c.moveTo(-27, 8);
    c.lineTo(2, 0);
    c.moveTo(27, 8);
    c.lineTo(2, 0);
    c.stroke();
    c.beginPath();
    c.arc(4, 2, 9, 0, TAU);
    c.fillStyle = PALETTE.white;
    c.fill();
    c.stroke();
    c.beginPath();
    c.arc(4, 2, 3.2, 0, TAU);
    c.fillStyle = PALETTE.ink;
    c.fill();
  },
  nova(c) {
    const n = 12;
    c.beginPath();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU - Math.PI / 2;
      const rr = i % 2 ? 10 : 25;
      const x = Math.cos(a) * rr;
      const y = Math.sin(a) * rr;
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.closePath();
    c.fillStyle = PALETTE.white;
    c.fill();
    c.stroke();
    c.beginPath();
    c.arc(0, 0, 5, 0, TAU);
    c.fillStyle = PALETTE.ink;
    c.fill();
  },
  chain(c) {
    c.beginPath();
    c.moveTo(-25, -15);
    c.lineTo(-12, 3);
    c.lineTo(-4, -10);
    c.lineTo(4, 9);
    c.lineTo(12, -6);
    c.lineTo(25, 11);
    c.stroke();
    for (const [x, y] of [
      [-25, -15],
      [25, 11],
    ] as const) {
      c.beginPath();
      c.arc(x, y, 4.5, 0, TAU);
      c.fillStyle = PALETTE.white;
      c.fill();
      c.stroke();
    }
  },
  meteor(c) {
    c.beginPath();
    c.moveTo(6, -21);
    c.lineTo(21, -8);
    c.lineTo(16, 10);
    c.lineTo(0, 18);
    c.lineTo(-14, 8);
    c.lineTo(-12, -8);
    c.closePath();
    c.fillStyle = PALETTE.white;
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(-14, -2);
    c.lineTo(-27, -14);
    c.moveTo(-8, 12);
    c.lineTo(-23, 14);
    c.moveTo(2, -18);
    c.lineTo(-7, -28);
    c.stroke();
  },
  tornado(c) {
    for (let i = 0; i < 4; i++) {
      const yy = -20 + i * 12;
      const ww = 23 - i * 5;
      c.beginPath();
      c.moveTo(-ww, yy);
      c.quadraticCurveTo(0, yy + 9, ww, yy);
      c.stroke();
    }
    c.beginPath();
    c.moveTo(0, -23);
    c.lineTo(0, 27);
    c.stroke();
  },
  grenade(c) {
    c.beginPath();
    c.arc(0, 5, 16, 0, TAU);
    c.fillStyle = PALETTE.white;
    c.fill();
    c.stroke();
    c.beginPath();
    c.rect(-5, -20, 10, 8);
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(0, -20);
    c.quadraticCurveTo(10, -31, 19, -25);
    c.stroke();
    c.beginPath();
    c.arc(21, -25, 3.5, 0, TAU);
    c.fillStyle = PALETTE.ink;
    c.fill();
  },
  hurricane(c) {
    for (const off of [-10, 0, 10]) {
      c.beginPath();
      c.arc(0, off, 20, Math.PI * 1.15, Math.PI * 1.85);
      c.stroke();
    }
  },
  repair(c) {
    c.beginPath();
    c.moveTo(0, 20);
    c.bezierCurveTo(-27, 2, -17, -20, 0, -8);
    c.bezierCurveTo(17, -20, 27, 2, 0, 20);
    c.closePath();
    c.fillStyle = PALETTE.white;
    c.fill();
    c.stroke();
  },
  fortify(c) {
    c.beginPath();
    c.moveTo(0, -24);
    c.lineTo(20, -14);
    c.lineTo(17, 10);
    c.lineTo(0, 25);
    c.lineTo(-17, 10);
    c.lineTo(-20, -14);
    c.closePath();
    c.fillStyle = PALETTE.white;
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(0, -10);
    c.lineTo(0, 10);
    c.moveTo(-10, 0);
    c.lineTo(10, 0);
    c.stroke();
  },
  star(c) {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU - Math.PI / 2;
      const rr = i % 2 ? 11 : 26;
      const x = Math.cos(a) * rr;
      const y = Math.sin(a) * rr;
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.closePath();
    c.fillStyle = PALETTE.white;
    c.fill();
    c.stroke();
  },
};

const iconCanvasCache = new Map<string, HTMLCanvasElement>();
const iconDataUrlCache = new Map<string, string>();

export function drawSkillIcon(ctx: CanvasRenderingContext2D, id: IconId): void {
  ctx.save();
  ctx.lineWidth = 6.5;
  ctx.strokeStyle = PALETTE.ink;
  ctx.fillStyle = PALETTE.white;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  (ICON_DRAWERS[id] ?? ICON_DRAWERS.star)(ctx);
  ctx.restore();
}

export function getCachedIconCanvas(id: IconId, pxSize: 64 | 128 = 64): HTMLCanvasElement {
  const key = `${id}:${pxSize}`;
  const cached = iconCanvasCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = pxSize;
  canvas.height = pxSize;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.translate(pxSize * 0.5, pxSize * 0.5);
    const s = pxSize / 84;
    ctx.scale(s, s);
    drawSkillIcon(ctx, id);
  }
  iconCanvasCache.set(key, canvas);
  return canvas;
}

export function clearIconCanvasCache(): void {
  for (const c of iconCanvasCache.values()) {
    c.width = 0;
    c.height = 0;
  }
  iconCanvasCache.clear();
}

export function getCachedIconDataUrl(id: IconId, pxSize: 64 | 128 = 128): string {
  const key = `${id}:${pxSize}`;
  const cached = iconDataUrlCache.get(key);
  if (cached) return cached;

  // Render onto a fresh temporary canvas and release GPU memory right after PNG encoding
  const canvas = document.createElement('canvas');
  canvas.width = pxSize;
  canvas.height = pxSize;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.translate(pxSize * 0.5, pxSize * 0.5);
    const s = pxSize / 84;
    ctx.scale(s, s);
    drawSkillIcon(ctx, id);
  }
  const url = canvas.toDataURL('image/png');
  canvas.width = 0;
  canvas.height = 0;
  iconDataUrlCache.set(key, url);
  return url;
}
