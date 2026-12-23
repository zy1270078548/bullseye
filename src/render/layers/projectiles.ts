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

  // Enemy ranged projectiles (studio pixel-art sprites rotated strictly along travel trajectory)
  const eList = world.enemyProjectiles;
  for (let i = 0; i < eList.length; i++) {
    const ep = eList[i]!;
    if (!ep.alive) continue;
    const ex = Math.round(lerp(ep.prevX, ep.x, alpha));
    const ey = Math.round(lerp(ep.prevY, ep.y, alpha));
    const travelAng = Math.atan2(ep.destY - ep.startY, ep.destX - ep.startX);
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(travelAng);
    const spriteKey =
      ep.kind === 'arrow'
        ? 'enemy_arrow'
        : ep.kind === 'ice_breath'
          ? 'enemy_ice'
          : ep.kind === 'acid'
            ? 'enemy_acid'
            : 'enemy_water';
    const img = getLoadedVfxImage(spriteKey);

    if (ep.kind !== 'arrow') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const glowR = ep.kind === 'ice_breath' ? 16 : 15;
      const g = ctx.createRadialGradient(2, 0, 1, 0, 0, glowR);
      if (ep.kind === 'acid') {
        g.addColorStop(0, 'rgba(190, 242, 100, 0.55)');
        g.addColorStop(1, 'rgba(132, 204, 22, 0)');
      } else {
        g.addColorStop(0, 'rgba(186, 230, 253, 0.55)');
        g.addColorStop(1, 'rgba(14, 165, 233, 0)');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, glowR, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    if (img) {
      const drawW = ep.kind === 'arrow' ? 42 : ep.kind === 'ice_breath' ? 40 : 32;
      const drawH = Math.round(drawW * (img.naturalHeight / Math.max(1, img.naturalWidth)));
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, -Math.round(drawW * 0.58), -Math.round(drawH * 0.5), drawW, drawH);
    } else {
      ctx.fillStyle = ep.kind === 'acid' ? '#84cc16' : ep.kind === 'arrow' ? '#e2e8f0' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * Studio pixel-art Arcane Missile & Evolved Arcane Storm (`vfx_missile`, `vfx_missile_evo`)
 * strictly aligned along `p.angle` with luminous starlight wake.
 */
function drawMissile(ctx: CanvasRenderingContext2D, p: Projectile, x: number, y: number): void {
  const isEvo = p.evolved;
  const isSplit = p.kind === 'missile_split';
  const img = getLoadedVfxImage(isEvo ? 'missile_evo' : 'missile');
  const drawW = isSplit ? 40 : isEvo ? 66 : 52;

  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(p.angle);

  // Luminous additive arcane aura centered on the bolt head
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const haloR = isSplit ? 14 : isEvo ? 24 : 18;
  const aura = ctx.createRadialGradient(4, 0, 1, -2, 0, haloR);
  aura.addColorStop(0, isEvo ? 'rgba(254, 240, 138, 0.58)' : 'rgba(245, 208, 254, 0.52)');
  aura.addColorStop(0.55, isEvo ? 'rgba(245, 158, 11, 0.25)' : 'rgba(192, 38, 211, 0.24)');
  aura.addColorStop(1, 'rgba(192, 38, 211, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(-2, 0, haloR, 0, TAU);
  ctx.fill();
  ctx.restore();

  if (img) {
    const drawH = Math.round(drawW * (img.naturalHeight / Math.max(1, img.naturalWidth)));
    const ax = Math.round(drawW * 0.74);
    const ay = Math.round(drawH * 0.5);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, -ax, -ay, drawW, drawH);

    if (isEvo) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.28;
      ctx.drawImage(img, -Math.round(ax * 1.05), -Math.round(ay * 1.05), Math.round(drawW * 1.08), Math.round(drawH * 1.08));
      ctx.restore();
    }

    // Crisp centered symmetric starlight trail behind bolt
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const segs = isEvo ? 3 : 2;
    for (let s = 1; s <= segs; s++) {
      ctx.globalAlpha = (segs + 1 - s) * 0.28;
      const tx = Math.round(-ax - s * 6);
      const sz = s === 1 ? 4 : 3;
      ctx.fillStyle = isEvo || s === 1 ? '#fef08a' : '#e879f9';
      ctx.fillRect(tx, Math.round(-sz * 0.5), sz, sz);
    }
    ctx.restore();
    ctx.restore();
    return;
  }

  // Fallback before PNG decodes
  ctx.fillStyle = isEvo ? '#f59e0b' : '#c026d3';
  ctx.beginPath();
  ctx.moveTo(16, 0);
  ctx.lineTo(-10, 5);
  ctx.lineTo(-4, 0);
  ctx.lineTo(-10, -5);
  ctx.closePath();
  ctx.fill();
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
  // Tapered incandescent ember shard
  ctx.fillStyle = '#ea580c';
  ctx.beginPath();
  ctx.moveTo(10, 0);
  ctx.lineTo(-2, 4.5);
  ctx.lineTo(-10, 0);
  ctx.lineTo(-2, -4.5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.moveTo(7, 0);
  ctx.lineTo(-1, 2.2);
  ctx.lineTo(-6, 0);
  ctx.lineTo(-1, -2.2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, -1, 4, 2);
  ctx.restore();
}

/**
 * Sleek, extra-long faceted studio pixel-art glacial crystal spear (`vfx_ice` / `vfx_ice_evo`),
 * preserving the user-approved elongated ice spear silhouette with sharper 16-bit crystal craft.
 */
function drawIceShard(ctx: CanvasRenderingContext2D, p: Projectile, x: number, y: number): void {
  const isSplit = p.kind === 'ice_split';
  const scale = Math.max(0.92, p.r / 8);
  const img = getLoadedVfxImage(p.evolved && !isSplit ? 'ice_evo' : 'ice');
  const drawW = Math.round((isSplit ? 46 : p.evolved ? 86 : 70) * scale);

  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(p.angle);

  // Subtle frost wake & crystalline glimmer behind spear
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const wakeGrad = ctx.createLinearGradient(-drawW * 0.72, 0, drawW * 0.44, 0);
  wakeGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
  wakeGrad.addColorStop(0.55, p.evolved ? 'rgba(129, 140, 248, 0.34)' : 'rgba(56, 189, 248, 0.32)');
  wakeGrad.addColorStop(1, 'rgba(224, 242, 254, 0.58)');
  ctx.fillStyle = wakeGrad;
  ctx.beginPath();
  ctx.moveTo(drawW * 0.46, 0);
  ctx.lineTo(-drawW * 0.72, p.evolved ? 9 : 6.5);
  ctx.lineTo(-drawW * 0.72, p.evolved ? -9 : -6.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  if (img) {
    const drawH = Math.round(drawW * (img.naturalHeight / Math.max(1, img.naturalWidth)));
    const ax = Math.round(drawW * 0.56);
    const ay = Math.round(drawH * 0.5);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, -ax, -ay, drawW, drawH);

    if (p.evolved && !isSplit) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.25;
      ctx.drawImage(img, -Math.round(ax * 1.04), -Math.round(ay * 1.04), Math.round(drawW * 1.06), Math.round(drawH * 1.06));
      ctx.restore();
    }

    // Centered symmetric frost flecks trailing behind ice spear
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = '#bae6fd';
    ctx.fillRect(-ax - 6, -1, 3, 2);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-ax - 13, -1, 2, 2);
    ctx.restore();
    ctx.restore();
    return;
  }

  // Minimal elongated crystal fallback before PNG decodes
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.moveTo(34, 0);
  ctx.lineTo(2, 6);
  ctx.lineTo(-28, 0);
  ctx.lineTo(2, -6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * 3-frame physically revolving 16-bit cylindrical Rolling Log (`vfx_log_0..2`, `vfx_log_evo_0..2`, `vfx_log_fire_0..2`)
 * with true forward/reverse roll spin, kicked-up dust clouds, and blazing ember trails.
 */
function drawRollingLog(
  ctx: CanvasRenderingContext2D,
  p: Projectile,
  x: number,
  y: number,
  time: number,
  hasBlazingLog: boolean,
): void {
  const onFire = (p.flags & PFLAG_LOG_IGNITE) !== 0 || hasBlazingLog;
  const drawW = Math.round(clamp(p.width * 1.28, 126, 260));
  const drawH = Math.round(drawW * (76 / 168));
  const halfW = Math.round(drawW * 0.5);
  const halfH = Math.round(drawH * 0.5);

  // Spin forward while charging up (-Y), reverse spin smoothly on return leg (+Y)!
  const spinDir = p.returnLeg ? -1 : 1;
  const rawFrame = Math.floor(time * 13 * spinDir + p.id) % 3;
  const frameIdx = ((rawFrame % 3) + 3) % 3;
  const spriteKey = onFire
    ? frameIdx === 0
      ? 'log_fire_0'
      : frameIdx === 1
        ? 'log_fire_1'
        : 'log_fire_2'
    : p.evolved
      ? frameIdx === 0
        ? 'log_evo_0'
        : frameIdx === 1
          ? 'log_evo_1'
          : 'log_evo_2'
      : frameIdx === 0
        ? 'log_0'
        : frameIdx === 1
          ? 'log_1'
          : 'log_2';
  const img = getLoadedVfxImage(spriteKey);

  // Subtle heavy timber rumble jitter as it barrels across dungeon stones
  const rumbleY = Math.round(Math.sin(time * 32 + p.id) * 1.2);
  const trailDirY = p.returnLeg ? -1 : 1; // dust kicks out behind travel direction

  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));

  // Soft wide contact shadow anchored on the stone floor beneath the rolling cylinder
  ctx.fillStyle = 'rgba(4, 6, 12, 0.48)';
  ctx.beginPath();
  ctx.ellipse(0, Math.round(halfH * 0.44), halfW * 0.88, Math.max(8, halfH * 0.36), 0, 0, TAU);
  ctx.fill();

  // Warm ground glow under blazing / evolved logs
  if (onFire || p.evolved) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, 0, halfH * 0.25, 0, 0, halfW * 0.96);
    g.addColorStop(0, onFire ? 'rgba(251, 146, 60, 0.34)' : 'rgba(250, 204, 21, 0.22)');
    g.addColorStop(1, 'rgba(234, 88, 12, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, halfW * 0.96, halfH * 1.05, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // Kicked-up stone dust & blazing embers streaming behind the rolling timber
  ctx.save();
  for (let i = 0; i < 6; i++) {
    const prog = ((time * 2.8 + i * 0.167 + p.id * 0.13) % 1 + 1) % 1;
    const laneFrac = ((i + 0.5) / 6) * 2 - 1;
    const dx = Math.round(laneFrac * halfW * 0.78 + Math.sin(time * 10 + i * 2) * 3);
    const dy = Math.round(trailDirY * (halfH * 0.36 + prog * 22));
    const sz = Math.max(3, Math.round((1 - prog) * 6));
    ctx.globalAlpha = (1 - prog) * (onFire ? 0.85 : 0.45);
    ctx.fillStyle = onFire ? (i % 2 === 0 ? '#fde047' : '#f97316') : '#94a3b8';
    ctx.fillRect(dx - Math.round(sz * 0.5), dy - Math.round(sz * 0.5), sz, sz);
  }
  ctx.restore();

  if (img) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, -halfW, -halfH + rumbleY, drawW, drawH);

    if (onFire) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.22 + 0.08 * Math.sin(time * 24 + p.id);
      ctx.drawImage(img, -halfW, -halfH + rumbleY, drawW, drawH);
      ctx.restore();
    }
  } else {
    // Minimal timber fallback before PNG decodes
    ctx.fillStyle = onFire ? '#9a3412' : '#78350f';
    ctx.fillRect(-halfW, -Math.round(p.thickness * 0.5), drawW, p.thickness);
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
  // Dark-outlined hot iron shrapnel splinter + blazing molten tip
  ctx.fillStyle = PALETTE.ink;
  ctx.beginPath();
  ctx.moveTo(9, 0);
  ctx.lineTo(-4, 4.5);
  ctx.lineTo(-8, 0);
  ctx.lineTo(-3, -4);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.moveTo(7.5, 0);
  ctx.lineTo(-3, 3);
  ctx.lineTo(-6, 0);
  ctx.lineTo(-2, -2.8);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(-1, 1.5);
  ctx.lineTo(-3, 0);
  ctx.lineTo(-1, -1.5);
  ctx.closePath();
  ctx.fill();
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
