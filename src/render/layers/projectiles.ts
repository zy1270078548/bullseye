import { clamp, lerp, TAU } from '../../core/math';
import { PFLAG_LOG_IGNITE } from '../../sim/skills/behaviors/log';
import type { Projectile, WorldReadonlyView } from '../../sim/types';
import { PALETTE } from '../palette';

/**
 * Renders player & enemy projectiles in crisp modern dark indie pixel-art style,
 * with distinct normal vs. evolved silhouettes and high-contrast glowing cores.
 */
export function drawProjectilesLayer(
  ctx: CanvasRenderingContext2D,
  world: WorldReadonlyView,
  time: number,
  alpha: number,
): void {
  const list = world.projectiles;
  const hasPrismGale = world.fusions.has('prism_gale');
  const hasBlazingLog = world.fusions.has('blazing_log');

  for (let i = 0; i < list.length; i++) {
    const p = list[i]!;
    if (!p.alive) continue;

    const x = lerp(p.prevX, p.x, alpha);
    const y = lerp(p.prevY, p.y, alpha);

    if (p.kind === 'missile' || p.kind === 'missile_split') {
      drawMissile(ctx, p, x, y);
    } else if (p.kind === 'fireball') {
      drawFireball(ctx, p, x, y, time);
    } else if (p.kind === 'fireball_spark') {
      drawSpark(ctx, p, x, y);
    } else if (p.kind === 'ice' || p.kind === 'ice_split') {
      drawIceShard(ctx, p, x, y);
    } else if (p.kind === 'log') {
      drawRollingLog(ctx, p, x, y, time, hasBlazingLog);
    } else if (p.kind === 'grenade') {
      drawGrenade(ctx, p, x, y, time);
    } else if (p.kind === 'grenade_shrapnel') {
      drawShrapnel(ctx, p, x, y);
    } else if (p.kind === 'hurricane' || p.kind === 'hurricane_mini') {
      drawHurricaneBlade(ctx, p, x, y, hasPrismGale);
    }
  }

  // Enemy ranged projectiles (high contrast on dark slate floor)
  const eList = world.enemyProjectiles;
  for (let i = 0; i < eList.length; i++) {
    const ep = eList[i]!;
    if (!ep.alive) continue;
    const ex = Math.round(lerp(ep.prevX, ep.x, alpha));
    const ey = Math.round(lerp(ep.prevY, ep.y, alpha));
    ctx.save();
    ctx.translate(ex, ey);
    if (ep.kind === 'arrow') {
      ctx.fillStyle = PALETTE.ink;
      ctx.fillRect(-3, -15, 6, 26);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(-1.5, -13, 3, 20);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(-4, 4, 8, 4);
      ctx.fillRect(-2, 8, 4, 4);
    } else if (ep.kind === 'ice_breath') {
      ctx.fillStyle = PALETTE.ink;
      ctx.fillRect(-7, -9, 14, 22);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-5, -7, 10, 14);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(-2, -5, 4, 14);
    } else if (ep.kind === 'acid') {
      ctx.fillStyle = PALETTE.ink;
      ctx.fillRect(-8, -8, 16, 16);
      ctx.fillStyle = '#84cc16';
      ctx.fillRect(-6, -6, 12, 12);
      ctx.fillStyle = '#ecfccb';
      ctx.fillRect(-3, -4, 4, 4);
    } else {
      ctx.fillStyle = PALETTE.ink;
      ctx.fillRect(-8, -8, 16, 16);
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(-6, -6, 12, 12);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(-3, -4, 5, 5);
    }
    ctx.restore();
  }
}

function drawMissile(ctx: CanvasRenderingContext2D, p: Projectile, x: number, y: number): void {
  const isEvo = p.evolved;
  const isSplit = p.kind === 'missile_split';
  const len = isSplit ? 10 : isEvo ? 16 : 13;
  const halfW = isSplit ? 4 : isEvo ? 6 : 5;

  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(p.angle);

  // Pixelated glowing trail blocks
  const trailOuter = isEvo ? '#f59e0b' : '#0ea5e9';
  const trailInner = isEvo ? '#fde047' : '#7dd3fc';
  const segs = isEvo ? 4 : 3;
  for (let s = 1; s <= segs; s++) {
    ctx.globalAlpha = (segs + 1 - s) * 0.22;
    const tx = -len * 0.45 - s * 7;
    const sz = Math.max(3, (segs + 2 - s) * (isEvo ? 2.2 : 1.7));
    ctx.fillStyle = s === 1 ? trailInner : trailOuter;
    ctx.fillRect(Math.round(tx - sz * 0.5), Math.round(-sz * 0.5), Math.round(sz), Math.round(sz));
  }
  ctx.globalAlpha = 1;

  // Pixel arcane diamond dart with dark outline + bright glowing core
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(-len * 0.55 - 2, -halfW - 1, len * 1.55 + 4, halfW * 2 + 2);

  ctx.fillStyle = isEvo ? '#f59e0b' : '#38bdf8';
  ctx.fillRect(-len * 0.5, -halfW, len * 1.15, halfW * 2);
  ctx.fillRect(len * 0.55, -halfW + 2, len * 0.4, (halfW - 2) * 2);

  ctx.fillStyle = isEvo ? '#fef08a' : '#e0f2fe';
  ctx.fillRect(-len * 0.2, -halfW + 2, len * 0.85, Math.max(2, halfW * 2 - 4));
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(len * 0.2, -1.5, len * 0.45, 3);
  ctx.restore();
}

function drawFireball(
  ctx: CanvasRenderingContext2D,
  p: Projectile,
  x: number,
  y: number,
  time: number,
): void {
  const r = Math.max(7, p.r);
  const wob = Math.round(Math.sin(time * 24 + p.id) * 2.5);
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(p.angle);

  // Flickering pixel flame tail
  const tailCol = p.evolved ? '#fbbf24' : '#ea580c';
  ctx.fillStyle = tailCol;
  ctx.fillRect(-r * 2.1, -3 + wob, r * 1.2, 6);
  ctx.fillRect(-r * 1.5, -r * 0.7 - wob * 0.5, r, r * 0.5);
  ctx.fillRect(-r * 1.5, r * 0.25 + wob * 0.5, r, r * 0.5);

  // Outer pixel ring
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(-r - 2, -r - 2, r * 2 + 4, r * 2 + 4);
  ctx.fillStyle = p.evolved ? '#ef4444' : '#ea580c';
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.fillStyle = '#fb923c';
  ctx.fillRect(-r * 0.75, -r * 0.75, r * 1.5, r * 1.5);
  // White-hot pixel core
  ctx.fillStyle = p.evolved ? '#fef08a' : '#fde047';
  ctx.fillRect(-r * 0.45, -r * 0.45, r * 0.95, r * 0.95);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-r * 0.2, -r * 0.2, r * 0.45, r * 0.45);

  ctx.restore();
}

function drawSpark(ctx: CanvasRenderingContext2D, p: Projectile, x: number, y: number): void {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(p.angle);
  ctx.fillStyle = '#ea580c';
  ctx.fillRect(-6, -3, 12, 6);
  ctx.fillStyle = '#fde047';
  ctx.fillRect(-3, -1.5, 7, 3);
  ctx.restore();
}

function drawIceShard(ctx: CanvasRenderingContext2D, p: Projectile, x: number, y: number): void {
  const isSplit = p.kind === 'ice_split';
  const scale = Math.max(0.85, p.r / 8);
  const len = Math.round((isSplit ? 11 : p.evolved ? 20 : 16) * scale);
  const w = Math.round((isSplit ? 4 : p.evolved ? 7 : 6) * scale);

  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(p.angle);

  // Subtle icy pixel sparkle tail
  ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
  ctx.fillRect(-len - 6, -2, 5, 4);
  if (p.evolved) {
    ctx.fillStyle = 'rgba(186, 230, 253, 0.7)';
    ctx.fillRect(-len - 12, -1, 4, 2);
  }

  // Faceted pixel icicle spear
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(-len * 0.85 - 2, -w - 1, len * 1.85 + 4, w * 2 + 2);
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(-len * 0.8, -w, len * 1.4, w * 2);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(-len * 0.55, -w + 2, len * 1.35, Math.max(3, w * 2 - 4));
  ctx.fillStyle = '#e0f2fe';
  ctx.fillRect(-len * 0.3, -2, len * 1.2, 4);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(len * 0.45, -1, len * 0.55, 2);

  ctx.restore();
}

function drawRollingLog(
  ctx: CanvasRenderingContext2D,
  p: Projectile,
  x: number,
  y: number,
  time: number,
  hasBlazingLog: boolean,
): void {
  const halfW = Math.round(p.width * 0.5);
  const halfH = Math.round(p.thickness * 0.5);
  const onFire = (p.flags & PFLAG_LOG_IGNITE) !== 0 || hasBlazingLog;

  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));

  // Ground shadow
  ctx.fillStyle = 'rgba(4, 6, 12, 0.45)';
  ctx.fillRect(-halfW + 2, halfH + 2, p.width - 4, Math.max(5, Math.round(halfH * 0.5)));

  // Pixel timber body
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(-halfW - 2, -halfH - 2, p.width + 4, p.thickness + 4);
  ctx.fillStyle = onFire ? '#9a3412' : '#78350f';
  ctx.fillRect(-halfW, -halfH, p.width, p.thickness);
  ctx.fillStyle = onFire ? '#c2410c' : '#92400e';
  ctx.fillRect(-halfW + 2, -halfH + 2, p.width - 4, Math.max(4, p.thickness - 6));
  ctx.fillStyle = onFire ? '#fb923c' : '#b45309';
  ctx.fillRect(-halfW + 4, -halfH + 2, p.width - 8, 3);

  // Rolling pixel bark grain + iron spike bands
  const scrollY = Math.round(((time * (p.returnLeg ? -48 : 48)) % p.thickness) + p.thickness) % p.thickness - halfH;
  ctx.fillStyle = '#451a03';
  ctx.fillRect(-halfW + 8, scrollY, p.width - 16, 3);

  // Iron bands & pixel spikes (extra golden bands when evolved)
  const bandCol = p.evolved ? '#f59e0b' : '#94a3b8';
  const bandHi = p.evolved ? '#fde047' : '#e2e8f0';
  for (const frac of [-0.55, 0, 0.55]) {
    const bx = Math.round(frac * halfW);
    ctx.fillStyle = PALETTE.ink;
    ctx.fillRect(bx - 4, -halfH - 1, 8, p.thickness + 2);
    ctx.fillStyle = bandCol;
    ctx.fillRect(bx - 3, -halfH, 6, p.thickness);
    ctx.fillStyle = bandHi;
    ctx.fillRect(bx - 2, -halfH + 1, 2, 4);
    // Spikes
    ctx.fillStyle = bandHi;
    ctx.fillRect(bx - 2, -halfH - 5, 4, 4);
    ctx.fillRect(bx - 2, halfH + 1, 4, 4);
  }

  // Wood-ring endcaps
  for (const side of [-1, 1]) {
    const ex = side < 0 ? -halfW : halfW - 6;
    ctx.fillStyle = '#d97706';
    ctx.fillRect(ex, -halfH + 2, 6, p.thickness - 4);
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(ex + 2, -halfH + 4, 2, p.thickness - 8);
  }

  // Roaring pixel flames when ignited / blazing_log fusion
  if (onFire) {
    for (let i = -2; i <= 2; i++) {
      const fx = Math.round(i * (halfW * 0.36));
      const fh = Math.round(10 + Math.sin(time * 18 + i * 2) * 4);
      ctx.fillStyle = '#ea580c';
      ctx.fillRect(fx - 5, -halfH - fh, 10, fh);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(fx - 3, -halfH - Math.round(fh * 0.65), 6, Math.round(fh * 0.65));
    }
  }

  ctx.restore();
}

function drawGrenade(
  ctx: CanvasRenderingContext2D,
  p: Projectile,
  x: number,
  y: number,
  time: number,
): void {
  const t = clamp(p.elapsed / Math.max(0.01, p.flightTime), 0, 1);
  const z = 4 * t * (1 - t) * p.arcHeight;
  const shadowScale = 1 - 0.45 * (z / Math.max(1, p.arcHeight));

  ctx.save();
  ctx.fillStyle = 'rgba(4, 6, 12, 0.45)';
  ctx.beginPath();
  ctx.ellipse(x, y, 12 * shadowScale, 5 * shadowScale, 0, 0, TAU);
  ctx.fill();

  ctx.translate(Math.round(x), Math.round(y - z));
  ctx.rotate(t * TAU * 1.4);

  // Dark steel pixel bomb
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(-10, -10, 20, 20);
  ctx.fillStyle = p.evolved ? '#b91c1c' : '#334155';
  ctx.fillRect(-8, -8, 16, 16);
  ctx.fillStyle = p.evolved ? '#f59e0b' : '#ef4444';
  ctx.fillRect(-8, -2, 16, 4);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(-6, -6, 4, 4);
  // Fuse + pixel spark
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(-3, -13, 6, 4);
  ctx.fillStyle = Math.sin(time * 36) > 0 ? '#f97316' : '#fef08a';
  ctx.fillRect(2, -18, 6, 6);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(4, -16, 2, 2);

  ctx.restore();
}

function drawShrapnel(ctx: CanvasRenderingContext2D, p: Projectile, x: number, y: number): void {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(p.angle);
  ctx.fillStyle = '#f97316';
  ctx.fillRect(-5, -3, 10, 6);
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(-2, -1.5, 6, 3);
  ctx.restore();
}

function drawHurricaneBlade(
  ctx: CanvasRenderingContext2D,
  p: Projectile,
  x: number,
  y: number,
  hasPrismGale: boolean,
): void {
  const r = p.width * 0.5;
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(p.angle + Math.PI * 0.5);
  ctx.lineCap = 'butt';

  const outerCol = hasPrismGale ? '#facc15' : p.evolved ? '#38bdf8' : '#14b8a6';
  const midCol = hasPrismGale ? '#67e8f9' : p.evolved ? '#bae6fd' : '#5eead4';

  for (let i = 0; i < 3; i++) {
    const offY = i * 7;
    const rad = Math.max(12, r * (1 - i * 0.14));
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = i === 0 ? 7.5 : 4.5 - i * 0.5;
    ctx.beginPath();
    ctx.arc(0, offY, rad, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();

    ctx.strokeStyle = i === 0 ? outerCol : midCol;
    ctx.lineWidth = i === 0 ? 4.5 : 2.5;
    ctx.stroke();

    if (i === 0) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
  }
  ctx.restore();
}
