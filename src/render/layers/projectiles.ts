import { clamp, lerp, TAU } from '../../core/math';
import { PFLAG_GRENADE_DOOM } from '../../sim/skills/behaviors/grenade';
import { PFLAG_LOG_IGNITE } from '../../sim/skills/behaviors/log';
import type { Projectile, WorldReadonlyView } from '../../sim/types';
import { PALETTE } from '../palette';
import { getLoadedVfxImage } from '../spriteAssets';

/**
 * Renders player & enemy projectiles in high-craft modern dark indie pixel-art style:
 * - Arcane Missile: royal magenta-violet & starlight-gold homing darts (distinct from ice!)
 * - Ice Shard: sleek, extra-long faceted glacial crystal spear
 * - Fireball: studio pixel-art fireball sprite + additive ember bloom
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
      drawHurricaneBlade(ctx, p, x, y, time, hasPrismGale);
    }
  }

  // Enemy ranged projectiles (rotated strictly along travel trajectory)
  const eList = world.enemyProjectiles;
  for (let i = 0; i < eList.length; i++) {
    const ep = eList[i]!;
    if (!ep.alive) continue;
    const ex = Math.round(lerp(ep.prevX, ep.x, alpha));
    const ey = Math.round(lerp(ep.prevY, ep.y, alpha));
    const travelAng = Math.atan2(ep.destY - ep.startY, ep.destX - ep.startX);
    ctx.save();
    ctx.translate(ex, ey);
    if (ep.kind === 'arrow') {
      ctx.rotate(travelAng - Math.PI * 0.5);
      ctx.fillStyle = PALETTE.ink;
      ctx.fillRect(-3, -15, 6, 26);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(-1.5, -13, 3, 20);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(-4, 4, 8, 4);
      ctx.fillRect(-2, 8, 4, 4);
    } else if (ep.kind === 'ice_breath') {
      ctx.rotate(travelAng - Math.PI * 0.5);
      ctx.fillStyle = PALETTE.ink;
      ctx.beginPath();
      ctx.moveTo(0, 14);
      ctx.lineTo(-7, -8);
      ctx.lineTo(7, -8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(0, 12);
      ctx.lineTo(-5, -6);
      ctx.lineTo(5, -6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(-1.5, -5, 3, 13);
    } else if (ep.kind === 'acid') {
      ctx.fillStyle = PALETTE.ink;
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#84cc16';
      ctx.beginPath();
      ctx.arc(0, 0, 6.2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ecfccb';
      ctx.fillRect(-3, -4, 3.5, 3.5);
    } else {
      ctx.fillStyle = PALETTE.ink;
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#0ea5e9';
      ctx.beginPath();
      ctx.arc(0, 0, 6.2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(-3, -4, 4, 4);
    }
    ctx.restore();
  }
}

/**
 * Royal magenta-violet & starlight-gold arcane missile darts (matches redesigned purple-gold icon,
 * completely distinct from cyan Ice Shards).
 */
function drawMissile(ctx: CanvasRenderingContext2D, p: Projectile, x: number, y: number): void {
  const isEvo = p.evolved;
  const isSplit = p.kind === 'missile_split';
  const len = isSplit ? 14 : isEvo ? 22 : 18;
  const halfW = isSplit ? 4.5 : isEvo ? 7.5 : 6;

  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(p.angle);

  // Additive starry magenta-gold wake
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const grad = ctx.createLinearGradient(-len * 2.2, 0, len, 0);
  grad.addColorStop(0, 'rgba(192, 38, 211, 0)');
  grad.addColorStop(0.55, isEvo ? 'rgba(250, 204, 21, 0.55)' : 'rgba(217, 70, 239, 0.55)');
  grad.addColorStop(1, isEvo ? 'rgba(254, 240, 138, 0.9)' : 'rgba(245, 208, 254, 0.85)');
  ctx.fillStyle = grad;
  ctx.fillRect(-len * 2.2, -halfW * 0.75, len * 3.1, halfW * 1.5);

  // Pixel sparkle flecks behind bolt
  const segs = isEvo ? 4 : 3;
  for (let s = 1; s <= segs; s++) {
    ctx.globalAlpha = (segs + 1 - s) * 0.25;
    const tx = -len * 0.5 - s * 8;
    const sz = Math.max(3, (segs + 2 - s) * 1.8);
    ctx.fillStyle = s === 1 ? '#fef08a' : '#e879f9';
    ctx.fillRect(Math.round(tx - sz * 0.5), Math.round(-sz * 0.5), Math.round(sz), Math.round(sz));
  }
  ctx.restore();

  // Sharp tapered arcane dart silhouette
  ctx.fillStyle = PALETTE.ink;
  ctx.beginPath();
  ctx.moveTo(len + 2, 0);
  ctx.lineTo(-len * 0.55, halfW + 2);
  ctx.lineTo(-len * 0.2, 0);
  ctx.lineTo(-len * 0.55, -(halfW + 2));
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = isEvo ? '#f59e0b' : '#c026d3';
  ctx.beginPath();
  ctx.moveTo(len, 0);
  ctx.lineTo(-len * 0.45, halfW);
  ctx.lineTo(-len * 0.15, 0);
  ctx.lineTo(-len * 0.45, -halfW);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = isEvo ? '#fef08a' : '#f0abfc';
  ctx.beginPath();
  ctx.moveTo(len * 0.82, 0);
  ctx.lineTo(-len * 0.18, halfW * 0.55);
  ctx.lineTo(-len * 0.05, 0);
  ctx.lineTo(-len * 0.18, -halfW * 0.55);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(Math.round(len * 0.12), -1.5, Math.round(len * 0.55), 3);
  ctx.restore();
}

/**
 * Studio 2-frame animated pixel-art Fireball & Evolved Pyroblast (`vfx_fireball_a/b`, `vfx_pyroblast_a/b`)
 * strictly aligned with travel angle `p.angle` (fiery spherical core centered on hitbox, organic flame plume trailing -X).
 */
function drawFireball(
  ctx: CanvasRenderingContext2D,
  p: Projectile,
  x: number,
  y: number,
  time: number,
): void {
  const isEvo = p.evolved;
  const frameToggle = Math.floor(time * (isEvo ? 12 : 10) + p.id * 3) % 2 === 0;
  const img = getLoadedVfxImage(
    isEvo ? (frameToggle ? 'pyroblast_a' : 'pyroblast_b') : frameToggle ? 'fireball_a' : 'fireball_b',
  );

  const pulseX = 1 + Math.sin(time * 18 + p.id * 1.7) * 0.04;
  const pulseY = 1 + Math.cos(time * 16 + p.id * 2.3) * 0.045;
  const r = Math.max(10, p.r);

  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(p.angle);

  // Additive outer heat aura centered on the blazing head
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const haloR = isEvo ? Math.max(36, r * 2.4) : Math.max(22, r * 2.0);
  const aura = ctx.createRadialGradient(0, 0, haloR * 0.12, -haloR * 0.25, 0, haloR);
  aura.addColorStop(0, isEvo ? 'rgba(254, 240, 138, 0.52)' : 'rgba(251, 146, 60, 0.42)');
  aura.addColorStop(0.52, isEvo ? 'rgba(239, 68, 68, 0.28)' : 'rgba(234, 88, 12, 0.22)');
  aura.addColorStop(1, 'rgba(234, 88, 12, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(-haloR * 0.22, 0, haloR, 0, TAU);
  ctx.fill();
  ctx.restore();

  if (img) {
    // Standardized head anchor baked into sprites: (0.74, 0.50) for Fireball, (0.73, 0.50) for Pyroblast
    const anchorXFrac = isEvo ? 0.73 : 0.74;
    const drawW = isEvo
      ? Math.round(clamp(r * 6.2, 98, 146))
      : Math.round(clamp(r * 5.2, 56, 88));
    const drawH = Math.round(drawW * (img.naturalHeight / Math.max(1, img.naturalWidth)));
    const ax = Math.round(drawW * anchorXFrac);
    const ay = Math.round(drawH * 0.5);

    ctx.save();
    ctx.scale(pulseX, pulseY);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, -ax, -ay, drawW, drawH);

    // Evolved Pyroblast: fierce additive solar bloom pass for unmistakable T4 impact!
    if (isEvo) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.28 + 0.08 * Math.sin(time * 22 + p.id);
      const gw = Math.round(drawW * 1.07);
      const gh = Math.round(drawH * 1.07);
      ctx.drawImage(img, -Math.round(gw * anchorXFrac), -Math.round(gh * 0.5), gw, gh);
    }
    ctx.restore();

    // Crisp trailing pixel ember sparks flying strictly backward (-X)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const sparkCount = isEvo ? 4 : 2;
    for (let k = 0; k < sparkCount; k++) {
      const drift = ((time * 2.8 + k * 0.31 + p.id * 0.17) % 1 + 1) % 1;
      const sx = Math.round(-ax * (0.45 + drift * 0.78));
      const sy = Math.round(Math.sin(time * 14 + k * 2.4 + p.id) * drawH * 0.26);
      const sz = k % 2 === 0 ? (isEvo ? 4 : 3) : 3;
      ctx.globalAlpha = 1 - drift * 0.85;
      ctx.fillStyle = k === 0 ? '#fef08a' : '#fb923c';
      ctx.fillRect(sx, sy, sz, sz);
    }
    ctx.restore();
    ctx.restore();
    return;
  }

  // Minimal fiery sphere fallback before PNG decodes
  ctx.fillStyle = isEvo ? '#dc2626' : '#ea580c';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.95, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(r * 0.12, 0, r * 0.52, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawSpark(ctx: CanvasRenderingContext2D, p: Projectile, x: number, y: number): void {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(p.angle);
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#ea580c';
  ctx.fillRect(-7, -3.5, 14, 7);
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(-4, -1.5, 8, 3);
  ctx.restore();
}

/**
 * Sleek, noticeably elongated faceted glacial crystal spear (user-requested longer Ice Shard!).
 */
function drawIceShard(ctx: CanvasRenderingContext2D, p: Projectile, x: number, y: number): void {
  const isSplit = p.kind === 'ice_split';
  const scale = Math.max(0.9, p.r / 8);
  // Generously elongated crystalline spear silhouette (~62px normal, ~76px evolved, ~38px split)
  const tipLen = Math.round((isSplit ? 21 : p.evolved ? 40 : 34) * scale);
  const tailLen = Math.round((isSplit ? 17 : p.evolved ? 36 : 28) * scale);
  const halfW = Math.round((isSplit ? 4 : p.evolved ? 7.5 : 6) * scale);

  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(p.angle);

  // Additive icy frost aura & trailing crystal wake
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const wakeGrad = ctx.createLinearGradient(-tailLen - 22, 0, tipLen, 0);
  wakeGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
  wakeGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.36)');
  wakeGrad.addColorStop(1, 'rgba(224, 242, 254, 0.65)');
  ctx.fillStyle = wakeGrad;
  ctx.beginPath();
  ctx.moveTo(tipLen + 4, 0);
  ctx.lineTo(-tailLen - 22, halfW * 0.9);
  ctx.lineTo(-tailLen - 22, -halfW * 0.9);
  ctx.closePath();
  ctx.fill();

  // Sparkling frost chips trailing behind icicle
  ctx.fillStyle = '#bae6fd';
  ctx.fillRect(-tailLen - 8, -2, 4, 4);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(-tailLen - 16, 2, 3, 3);
  if (p.evolved) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-tailLen - 24, -3, 3, 3);
  }
  ctx.restore();

  // Crisp dark outline around elongated faceted diamond icicle
  ctx.fillStyle = PALETTE.ink;
  ctx.beginPath();
  ctx.moveTo(tipLen + 2, 0);
  ctx.lineTo(tipLen * 0.1, halfW + 2);
  ctx.lineTo(-tailLen - 2, 0);
  ctx.lineTo(tipLen * 0.1, -(halfW + 2));
  ctx.closePath();
  ctx.fill();

  // Deep glacier lower facet
  ctx.fillStyle = '#0284c7';
  ctx.beginPath();
  ctx.moveTo(tipLen, 0);
  ctx.lineTo(tipLen * 0.1, halfW);
  ctx.lineTo(-tailLen, 0);
  ctx.closePath();
  ctx.fill();

  // Bright frost upper facet
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.moveTo(tipLen, 0);
  ctx.lineTo(tipLen * 0.1, -halfW);
  ctx.lineTo(-tailLen, 0);
  ctx.closePath();
  ctx.fill();

  // Inner crystalline highlight prism
  ctx.fillStyle = '#bae6fd';
  ctx.beginPath();
  ctx.moveTo(tipLen * 0.88, 0);
  ctx.lineTo(tipLen * 0.1, -halfW * 0.45);
  ctx.lineTo(-tailLen * 0.65, 0);
  ctx.lineTo(tipLen * 0.1, halfW * 0.3);
  ctx.closePath();
  ctx.fill();

  // Razor-bright white central ice ridge
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(Math.round(-tailLen * 0.35), -1, Math.round(tipLen * 0.95 + tailLen * 0.35), 2);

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
  const drawW = Math.round(p.width * 1.14);
  const drawH = Math.round(p.thickness * 1.38);
  const halfW = Math.round(drawW * 0.5);
  const halfH = Math.round(drawH * 0.5);
  const onFire = (p.flags & PFLAG_LOG_IGNITE) !== 0 || hasBlazingLog;

  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));

  // Ground shadow
  ctx.fillStyle = 'rgba(4, 6, 12, 0.45)';
  ctx.fillRect(-halfW + 2, halfH + 2, drawW - 4, Math.max(6, Math.round(halfH * 0.52)));

  // Chunkier pixel timber body
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(-halfW - 2, -halfH - 2, drawW + 4, drawH + 4);
  ctx.fillStyle = onFire ? '#9a3412' : '#78350f';
  ctx.fillRect(-halfW, -halfH, drawW, drawH);
  ctx.fillStyle = onFire ? '#c2410c' : '#92400e';
  ctx.fillRect(-halfW + 2, -halfH + 2, drawW - 4, Math.max(5, drawH - 7));
  ctx.fillStyle = onFire ? '#fb923c' : '#b45309';
  ctx.fillRect(-halfW + 4, -halfH + 2, drawW - 8, 4);

  const scrollY = (Math.round(((time * (p.returnLeg ? -56 : 56)) % drawH) + drawH) % drawH) - halfH;
  ctx.fillStyle = '#451a03';
  ctx.fillRect(-halfW + 8, scrollY, drawW - 16, 4);

  const bandCol = p.evolved ? '#f59e0b' : '#94a3b8';
  const bandHi = p.evolved ? '#fde047' : '#e2e8f0';
  for (const frac of [-0.55, 0, 0.55]) {
    const bx = Math.round(frac * halfW);
    ctx.fillStyle = PALETTE.ink;
    ctx.fillRect(bx - 5, -halfH - 1, 10, drawH + 2);
    ctx.fillStyle = bandCol;
    ctx.fillRect(bx - 4, -halfH, 8, drawH);
    ctx.fillStyle = bandHi;
    ctx.fillRect(bx - 3, -halfH + 1, 3, 5);
    ctx.fillStyle = bandHi;
    ctx.fillRect(bx - 2, -halfH - 6, 5, 5);
    ctx.fillRect(bx - 2, halfH + 1, 5, 5);
  }

  for (const side of [-1, 1]) {
    const ex = side < 0 ? -halfW : halfW - 7;
    ctx.fillStyle = '#d97706';
    ctx.fillRect(ex, -halfH + 2, 7, drawH - 4);
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(ex + 2, -halfH + 4, 3, drawH - 8);
  }

  if (onFire) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = -2; i <= 2; i++) {
      const fx = Math.round(i * (halfW * 0.36));
      const fh = Math.round(11 + Math.sin(time * 18 + i * 2) * 4);
      ctx.fillStyle = '#ea580c';
      ctx.fillRect(fx - 5, -halfH - fh, 10, fh);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(fx - 3, -halfH - Math.round(fh * 0.65), 6, Math.round(fh * 0.65));
    }
    ctx.restore();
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
  const heightNorm = z / Math.max(1, p.arcHeight);
  const shadowScale = 1 - 0.42 * heightNorm;
  const isDoom = p.evolved || (p.flags & PFLAG_GRENADE_DOOM) !== 0 || p.explodeRadius >= 95;
  const img = getLoadedVfxImage(isDoom ? 'grenade_doom' : 'grenade');

  ctx.save();

  // Subtle pulsing impact reticle on the ground as the bomb arcs toward detonation
  if (t > 0.25) {
    const warnK = clamp((t - 0.25) / 0.75, 0, 1);
    const ringR = Math.max(14, p.explodeRadius * (0.28 + 0.35 * warnK));
    ctx.save();
    ctx.globalAlpha = warnK * 0.42;
    ctx.strokeStyle = isDoom ? '#f97316' : '#fb923c';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.arc(p.destX, p.destY, ringR, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Arcing smoke & ember wake behind the airborne bomb
  ctx.save();
  for (let i = 1; i <= 4; i++) {
    const bt = clamp(t - i * 0.055, 0, 1);
    const bx = lerp(p.startX, p.destX, bt);
    const by = lerp(p.startY, p.destY, bt);
    const bz = 4 * bt * (1 - bt) * p.arcHeight;
    const fade = (1 - i * 0.22) * clamp(t * 3, 0, 1);
    ctx.globalAlpha = fade * 0.55;
    ctx.fillStyle = i === 1 ? (isDoom ? '#fde047' : '#fb923c') : '#94a3b8';
    const sz = Math.max(3, Math.round((7 - i) * (isDoom ? 1.15 : 1)));
    ctx.fillRect(Math.round(bx - sz * 0.5), Math.round(by - bz - sz * 0.5), sz, sz);
  }
  ctx.restore();

  // Ground contact shadow beneath the parabolic arc
  ctx.fillStyle = 'rgba(4, 6, 12, 0.46)';
  ctx.beginPath();
  ctx.ellipse(x, y, (isDoom ? 21 : 17) * shadowScale, (isDoom ? 9 : 7) * shadowScale, 0, 0, TAU);
  ctx.fill();

  // 2.5D height pop (+22% larger near apex of arc) + crisp mid-air tumble around bomb center of mass
  const arcPop = 1 + heightNorm * 0.22;
  const drawSize = Math.round((isDoom ? 72 : 58) * arcPop);
  const cxFrac = 58 / 128;
  const cyFrac = 70 / 128;

  ctx.translate(Math.round(x), Math.round(y - z));
  ctx.rotate(t * TAU * (p.id % 2 === 0 ? 1.25 : -1.25));

  if (img) {
    // Flickering additive spark halo around the burning fuse tip (upper-right of sprite)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const sparkX = Math.round(drawSize * (0.78 - cxFrac));
    const sparkY = Math.round(drawSize * (0.22 - cyFrac));
    const sparkR = drawSize * (0.24 + 0.06 * Math.sin(time * 42 + p.id));
    const g = ctx.createRadialGradient(sparkX, sparkY, 1, sparkX, sparkY, sparkR);
    g.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
    g.addColorStop(0.42, isDoom ? 'rgba(253, 224, 71, 0.72)' : 'rgba(251, 146, 60, 0.65)');
    g.addColorStop(1, 'rgba(234, 88, 12, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sparkX, sparkY, sparkR, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      img,
      -Math.round(drawSize * cxFrac),
      -Math.round(drawSize * cyFrac),
      drawSize,
      drawSize,
    );

    // Subtle fiery pulse on upgraded Doom / Heavy siege bombs
    if (isDoom && Math.sin(time * 26 + p.id) > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.22;
      ctx.drawImage(
        img,
        -Math.round(drawSize * cxFrac),
        -Math.round(drawSize * cyFrac),
        drawSize,
        drawSize,
      );
      ctx.restore();
    }
  } else {
    // Minimal spherical bomb fallback before PNG decodes
    const r = Math.round(drawSize * 0.28);
    ctx.fillStyle = PALETTE.ink;
    ctx.beginPath();
    ctx.arc(0, 0, r + 2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = isDoom ? '#9a3412' : '#334155';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.fillRect(r - 2, -r - 4, 5, 5);
  }

  ctx.restore();
}

function drawShrapnel(ctx: CanvasRenderingContext2D, p: Projectile, x: number, y: number): void {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(p.angle);
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#f97316';
  ctx.fillRect(-6, -3, 12, 6);
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(-2, -1.5, 7, 3);
  ctx.restore();
}

/**
 * Hurricane projectile rendered as a crisp UPRIGHT mini-tornado vortex (`vfx_tornado.png`):
 * - Always keeps its pointed vortex base anchored downward onto the battlefield floor (NEVER flips upside down!)
 * - Rapid horizontal mirror alternation + subtle forward lean & vertical breathing creates fluid spinning motion
 */
function drawHurricaneBlade(
  ctx: CanvasRenderingContext2D,
  p: Projectile,
  x: number,
  y: number,
  time: number,
  hasPrismGale: boolean,
): void {
  const isMini = p.kind === 'hurricane_mini';
  const baseSize = isMini ? p.width * 1.15 : p.width * (p.evolved ? 1.55 : 1.35);
  const miniSize = Math.round(clamp(baseSize, isMini ? 56 : 78, isMini ? 92 : 138));
  const img = getLoadedVfxImage('tornado');

  // Subtle left/right sway + slight lean toward travel direction (upright, max ±0.14 rad)
  const lean = clamp(Math.cos(p.angle) * 0.14, -0.14, 0.14) + Math.sin(time * 16 + p.id) * 0.04;
  // Crisp horizontal mirror flip at ~14Hz simulates fast vortex rotation while staying strictly upright!
  const flipX = Math.sin(time * 22 + p.id * 2.1) >= 0 ? 1 : -1;
  const breathX = 1 + Math.sin(time * 15 + p.id) * 0.06;
  const breathY = 1 + Math.cos(time * 15 + p.id) * 0.05;

  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));

  // Ground shadow directly beneath the mini-tornado's tip (centered around hitbox at y=0)
  const tipOffsetY = Math.round(miniSize * 0.32);
  ctx.fillStyle = 'rgba(4, 8, 16, 0.38)';
  ctx.beginPath();
  ctx.ellipse(0, tipOffsetY + 2, miniSize * 0.34, miniSize * 0.12, 0, 0, TAU);
  ctx.fill();

  // Delicate swirling wind dust ring at the base touching the ground
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = hasPrismGale ? '#fde047' : p.evolved ? '#38bdf8' : '#2dd4bf';
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  const baseAng = time * 14 + p.id;
  ctx.ellipse(0, tipOffsetY, miniSize * 0.38, miniSize * 0.12, 0, baseAng, baseAng + Math.PI * 1.3);
  ctx.stroke();
  ctx.restore();

  if (img) {
    // Center swirling funnel core directly on collision center (0, 0) while keeping tip pointing downward!
    const anchorY = Math.round(miniSize * 0.88);
    ctx.save();
    ctx.translate(0, tipOffsetY);
    ctx.rotate(lean);
    ctx.scale(flipX * breathX, breathY);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, -Math.round(miniSize * 0.5), -anchorY, miniSize, miniSize);
    if (p.evolved || hasPrismGale) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = hasPrismGale ? 0.45 : 0.3;
      const gSize = Math.round(miniSize * 1.1);
      ctx.drawImage(img, -Math.round(gSize * 0.5), -Math.round(anchorY * 1.04), gSize, gSize);
    }
    ctx.restore();

    // 3 tiny pixel wind/prism flecks orbiting upright around the mini-funnel
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const ang = time * 11 + (i * TAU) / 3 + p.id;
      const rx = Math.round(Math.cos(ang) * miniSize * 0.44);
      const ry = Math.round(tipOffsetY - miniSize * (0.24 + i * 0.24) + Math.sin(ang) * 4);
      ctx.fillStyle = hasPrismGale && i === 0 ? '#fde047' : '#e0f2fe';
      ctx.fillRect(rx - 2, ry - 2, 4, 4);
    }
    ctx.restore();
    ctx.restore();
    return;
  }

  // Pre-decode upright funnel fallback
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = hasPrismGale ? '#facc15' : '#2dd4bf';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, -miniSize * 0.35, miniSize * 0.32, miniSize * 0.12, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();
}
