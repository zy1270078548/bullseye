import { clamp, lerp, TAU } from '../../core/math';
import { PFLAG_LOG_IGNITE } from '../../sim/skills/behaviors/log';
import type { Projectile, WorldReadonlyView } from '../../sim/types';
import { drawRune } from '../doodle';
import { PALETTE } from '../palette';

/**
 * Renders player projectiles (arcane missiles, fireballs, sparks, ice shards) in doodle style (05 §5).
 */
export function drawProjectilesLayer(
  ctx: CanvasRenderingContext2D,
  world: WorldReadonlyView,
  time: number,
  alpha: number,
): void {
  const list = world.projectiles;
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
      drawRollingLog(ctx, p, x, y, time);
    } else if (p.kind === 'grenade') {
      drawGrenade(ctx, p, x, y, time);
    } else if (p.kind === 'grenade_shrapnel') {
      drawShrapnel(ctx, p, x, y);
    } else if (p.kind === 'hurricane' || p.kind === 'hurricane_mini') {
      drawHurricaneBlade(ctx, p, x, y);
    }
  }

  // Enemy ranged projectiles (arrows, ice breath, acid, water bolts)
  const eList = world.enemyProjectiles;
  for (let i = 0; i < eList.length; i++) {
    const ep = eList[i]!;
    if (!ep.alive) continue;
    const ex = lerp(ep.prevX, ep.x, alpha);
    const ey = lerp(ep.prevY, ep.y, alpha);
    ctx.save();
    ctx.translate(ex, ey);
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.4;
    if (ep.kind === 'arrow') {
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(0, 10);
      ctx.moveTo(-4, 4);
      ctx.lineTo(0, 10);
      ctx.lineTo(4, 4);
      ctx.stroke();
    } else if (ep.kind === 'ice_breath') {
      ctx.fillStyle = PALETTE.ice;
      ctx.beginPath();
      ctx.moveTo(0, 14);
      ctx.lineTo(-7, -8);
      ctx.lineTo(7, -8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (ep.kind === 'acid') {
      ctx.fillStyle = PALETTE.poison;
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, TAU);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = '#9fd8ff';
      ctx.beginPath();
      ctx.arc(0, 0, 7.5, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawMissile(ctx: CanvasRenderingContext2D, p: Projectile, x: number, y: number): void {
  const isEvo = p.evolved;
  const isSplit = p.kind === 'missile_split';
  const len = isSplit ? 10 : isEvo ? 16 : 13;
  const halfW = isSplit ? 4.5 : 6;
  const trailLen = isEvo ? 30 : isSplit ? 14 : 20;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(p.angle);

  // 3-segment fading trail
  const trailColor = isEvo ? PALETTE.gold : PALETTE.ink;
  for (let s = 1; s <= 3; s++) {
    ctx.globalAlpha = (4 - s) * 0.22;
    ctx.strokeStyle = trailColor;
    ctx.lineWidth = Math.max(1.5, (4 - s) * (isEvo ? 2.2 : 1.6));
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-len * 0.4 - (s - 1) * (trailLen / 3), 0);
    ctx.lineTo(-len * 0.4 - s * (trailLen / 3), 0);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Diamond bolt (white core + ink border, gold highlight when evolved)
  ctx.fillStyle = isEvo ? PALETTE.gold : PALETTE.white;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.4;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(len, 0);
  ctx.lineTo(-len * 0.55, halfW);
  ctx.lineTo(-len * 0.15, 0);
  ctx.lineTo(-len * 0.55, -halfW);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawFireball(
  ctx: CanvasRenderingContext2D,
  p: Projectile,
  x: number,
  y: number,
  time: number,
): void {
  const r = p.r;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(p.angle);

  // Outer orange doodle flames
  ctx.fillStyle = PALETTE.fire;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.6;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  const wob = Math.sin(time * 24 + p.id) * 3;
  ctx.moveTo(r * 1.15, 0);
  ctx.quadraticCurveTo(r * 0.2, r * 1.35, -r * 1.45, r * 0.55 + wob);
  ctx.quadraticCurveTo(-r * 0.9, 0, -r * 1.85, wob * 0.6);
  ctx.quadraticCurveTo(-r * 0.9, 0, -r * 1.45, -r * 0.55 - wob);
  ctx.quadraticCurveTo(r * 0.2, -r * 1.35, r * 1.15, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // White hot core
  ctx.fillStyle = p.evolved ? PALETTE.gold : PALETTE.white;
  ctx.beginPath();
  ctx.arc(r * 0.1, 0, r * 0.65, 0, TAU);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function drawSpark(ctx: CanvasRenderingContext2D, p: Projectile, x: number, y: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(p.angle);
  ctx.fillStyle = PALETTE.fire;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.ellipse(0, 0, 7, 3.5, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawIceShard(ctx: CanvasRenderingContext2D, p: Projectile, x: number, y: number): void {
  const isSplit = p.kind === 'ice_split';
  const len = (isSplit ? 11 : 17) * (p.r / 8);
  const w = (isSplit ? 4.5 : 6.5) * (p.r / 8);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(p.angle);

  ctx.fillStyle = PALETTE.ice;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.4;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(len, 0);
  ctx.lineTo(0, w);
  ctx.lineTo(-len * 0.85, 0);
  ctx.lineTo(0, -w);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Center facet highlight
  ctx.strokeStyle = PALETTE.white;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(len * 0.65, 0);
  ctx.lineTo(-len * 0.5, 0);
  ctx.stroke();

  ctx.restore();
}

function drawRollingLog(
  ctx: CanvasRenderingContext2D,
  p: Projectile,
  x: number,
  y: number,
  time: number,
): void {
  const halfW = p.width * 0.5;
  const halfH = p.thickness * 0.5;
  const onFire = (p.flags & PFLAG_LOG_IGNITE) !== 0;

  ctx.save();
  ctx.translate(x, y);

  // Ground rolling shadow
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  ctx.beginPath();
  ctx.ellipse(0, halfH + 4, halfW * 0.96, halfH * 0.45, 0, 0, TAU);
  ctx.fill();

  // Main horizontal timber cylinder
  ctx.fillStyle = onFire ? '#fff0e0' : PALETTE.white;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = p.evolved ? 3.8 : 3.0;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.rect(-halfW + 6, -halfH, p.width - 12, p.thickness);
  ctx.fill();
  ctx.stroke();

  // End-grain ellipses with spinning tree-ring notches
  const endR = halfH;
  const spin = time * (p.returnLeg ? -10 : 10);
  for (const side of [-1, 1]) {
    const ex = side * (halfW - 6);
    ctx.fillStyle = '#e7e5df';
    ctx.beginPath();
    ctx.ellipse(ex, 0, Math.max(5, endR * 0.55), endR, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(ex, 0, Math.max(2, endR * 0.25), endR * 0.45, 0, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ex, 0);
    ctx.lineTo(ex + Math.cos(spin) * endR * 0.4, Math.sin(spin) * endR * 0.8);
    ctx.stroke();
  }

  // Rolling surface runes
  const runeCount = Math.max(2, Math.floor(p.width / 46));
  const scrollOff = ((time * 40) % p.thickness) - halfH;
  for (let i = 0; i < runeCount; i++) {
    const rx = -halfW * 0.55 + (runeCount > 1 ? (i / (runeCount - 1)) * (p.width * 0.55) : 0);
    drawRune(ctx, rx, scrollOff * 0.35, Math.min(8, halfH * 0.65), i + 1);
  }

  // Burning log flames
  if (onFire) {
    ctx.fillStyle = PALETTE.fire;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2;
    for (let i = -2; i <= 2; i++) {
      const fx = i * (halfW * 0.36);
      const fh = 11 + Math.sin(time * 16 + i * 2) * 3;
      ctx.beginPath();
      ctx.moveTo(fx - 5, -halfH);
      ctx.quadraticCurveTo(fx, -halfH - fh, fx + 5, -halfH);
      ctx.fill();
      ctx.stroke();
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
  // Ground shadow at (x, y)
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.ellipse(x, y, 12 * shadowScale, 5 * shadowScale, 0, 0, TAU);
  ctx.fill();

  // Grenade body raised by parabolic arc z
  ctx.translate(x, y - z);
  ctx.rotate(t * TAU * 1.5);
  ctx.fillStyle = PALETTE.white;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Cap + sparkling fuse
  ctx.fillRect(-3.5, -13, 7, 4);
  ctx.strokeRect(-3.5, -13, 7, 4);
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.quadraticCurveTo(6, -19, 10, -15);
  ctx.stroke();

  ctx.fillStyle = Math.sin(time * 35) > 0 ? PALETTE.fire : PALETTE.gold;
  ctx.beginPath();
  ctx.arc(11, -15, 3.5, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawShrapnel(ctx: CanvasRenderingContext2D, p: Projectile, x: number, y: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(p.angle);
  ctx.fillStyle = PALETTE.ink;
  ctx.beginPath();
  ctx.moveTo(7, 0);
  ctx.lineTo(-5, 3.5);
  ctx.lineTo(-5, -3.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawHurricaneBlade(ctx: CanvasRenderingContext2D, p: Projectile, x: number, y: number): void {
  const r = p.width * 0.5;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(p.angle + Math.PI * 0.5);
  ctx.lineCap = 'round';

  // 3 crescent doodle wind arcs + trailing wind lines (05 §5)
  for (let i = 0; i < 3; i++) {
    const offY = i * 7;
    const rad = Math.max(12, r * (1 - i * 0.14));
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = i === 0 ? 5.5 : 3.5 - i * 0.6;
    ctx.beginPath();
    ctx.arc(0, offY, rad, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();

    ctx.strokeStyle = p.evolved ? PALETTE.gold : PALETTE.white;
    ctx.lineWidth = i === 0 ? 2.4 : 1.4;
    ctx.stroke();
  }
  ctx.restore();
}
