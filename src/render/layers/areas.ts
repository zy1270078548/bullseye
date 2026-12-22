import { clamp, TAU } from '../../core/math';
import type { Area, WorldReadonlyView } from '../../sim/types';
import { AFLAG_BALL_IS_SPLIT } from '../../sim/skills/behaviors/ball';
import { AFLAG_TORNADO_IS_MINI } from '../../sim/skills/behaviors/tornado';
import { PALETTE } from '../palette';
import { getLoadedVfxImage } from '../spriteAssets';

/**
 * Renders ground-level persistent/warning areas (Layer 3) on dark slate dungeon floor.
 */
export function drawGroundAreasLayer(
  ctx: CanvasRenderingContext2D,
  world: WorldReadonlyView,
  time: number,
): void {
  const areas = world.areas;
  for (let i = 0; i < areas.length; i++) {
    const a = areas[i]!;
    if (!a.alive) continue;

    if (a.kind === 'thunder_strike') {
      drawThunderPreFlash(ctx, a);
    } else if (a.kind === 'electric_field') {
      drawElectricField(ctx, a, time);
    } else if (a.kind === 'nova_ring') {
      drawNovaRing(ctx, a);
    } else if (a.kind === 'fire_zone') {
      drawFireZone(ctx, a, time);
    } else if (a.kind === 'frost_storm') {
      drawFrostStorm(ctx, a, time);
    } else if (a.kind === 'meteor_fall') {
      drawMeteorWarning(ctx, a);
    } else if (a.kind === 'tornado') {
      drawTornadoShadow(ctx, a);
    } else if (a.kind === 'ball_lightning') {
      drawBallLightningField(ctx, a, time);
    } else if (a.kind === 'singularity') {
      drawSingularityGroundRing(ctx, a, time);
    }
  }
}

/**
 * Renders top-layer areas (Layer 9): chain lightning arcs, lightning orbs,
 * tornado funnels, pulse beams/waves, focus laser beams, falling meteors.
 */
export function drawTopAreasLayer(
  ctx: CanvasRenderingContext2D,
  world: WorldReadonlyView,
  time: number,
): void {
  const areas = world.areas;
  const hasFlameTornado = world.fusions.has('flame_tornado');
  for (let i = 0; i < areas.length; i++) {
    const a = areas[i]!;
    if (!a.alive) continue;

    if (a.kind === 'chain_arc') {
      drawChainArc(ctx, a, time);
    } else if (a.kind === 'lightning_orb') {
      drawLightningOrb(ctx, a, time);
    } else if (a.kind === 'nova_ring') {
      drawNovaCrystalCluster(ctx, a, time);
    } else if (a.kind === 'tornado') {
      drawTornadoFunnel(ctx, a, time, hasFlameTornado);
    } else if (a.kind === 'pulse_beam') {
      drawPulseBeam(ctx, a, world, time);
    } else if (a.kind === 'pulse_wave') {
      drawPulseWave(ctx, a, world);
    } else if (a.kind === 'focus_beam') {
      drawFocusBeam(ctx, a, world, time);
    } else if (a.kind === 'meteor_fall') {
      drawFallingMeteor(ctx, a);
    } else if (a.kind === 'ball_lightning') {
      drawBallLightningOrb(ctx, a, time);
    } else if (a.kind === 'singularity') {
      drawSingularityVortex(ctx, a, time);
    }
  }
}

function drawThunderPreFlash(ctx: CanvasRenderingContext2D, a: Area): void {
  const k = clamp(a.age / Math.max(0.01, a.duration), 0, 1);
  ctx.save();
  ctx.strokeStyle = '#c084fc';
  ctx.lineWidth = 3;
  ctx.globalAlpha = 0.55 + 0.45 * k;
  ctx.beginPath();
  ctx.arc(a.x, a.y, 28 * (1 - k * 0.55), 0, TAU);
  ctx.stroke();
  ctx.fillStyle = 'rgba(192, 132, 252, 0.22)';
  ctx.fill();
  ctx.restore();
}

function drawElectricField(ctx: CanvasRenderingContext2D, a: Area, time: number): void {
  const fade = Math.min(1, (a.duration - a.age) / 0.4);
  ctx.save();
  ctx.globalAlpha = clamp(fade, 0, 1) * 0.85;
  ctx.fillStyle = 'rgba(168, 85, 247, 0.16)';
  ctx.beginPath();
  ctx.arc(a.x, a.y, a.r, 0, TAU);
  ctx.fill();

  ctx.strokeStyle = '#c084fc';
  ctx.lineWidth = 2.4;
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.arc(a.x, a.y, a.r, time * 2, time * 2 + TAU);
  ctx.stroke();
  ctx.setLineDash([]);

  // Crackling bright pixel lightning sparks inside field
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    const ang = time * 4.2 + (i * TAU) / 4;
    const rx = a.x + Math.cos(ang) * a.r * 0.55;
    const ry = a.y + Math.sin(ang) * a.r * 0.55;
    ctx.beginPath();
    ctx.moveTo(rx - 7, ry - 4);
    ctx.lineTo(rx, ry + 3);
    ctx.lineTo(rx + 7, ry - 3);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * High-contrast multi-hop Chain Lightning renderer:
 * - Distinct neon electric-cyan/white twin crackling arcs (vs. violet vertical Sky Thunder)
 * - Live ~24Hz animated jitter so arcs visibly crackle while leaping monster-to-monster
 * - Bright electrified relay orbs + starburst shock rings at every bounced target node
 */
function drawChainArc(ctx: CanvasRenderingContext2D, a: Area, time: number): void {
  const fade = 1 - clamp((a.age - 0.22) / Math.max(0.08, a.duration - 0.22), 0, 1);
  if (fade <= 0.01 || a.segments.length === 0) return;

  const frameSeed = Math.floor(time * 24) + a.id * 17;
  const hash1 = (n: number): number => {
    const s = Math.sin(n * 127.1 + frameSeed * 311.7) * 43758.5453;
    return (s - Math.floor(s)) * 2 - 1;
  };

  const traceCracklingArc = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    jitterScale: number,
    seedBase: number,
  ): void => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 2) return;
    const segs = Math.max(4, Math.min(10, Math.round(len / 24)));
    const nx = -dy / len;
    const ny = dx / len;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    for (let s = 1; s < segs; s++) {
      const t = s / segs;
      const env = Math.sin(t * Math.PI);
      const disp = hash1(seedBase + s * 13.7) * Math.min(28, len * 0.2) * jitterScale * env;
      ctx.lineTo(x1 + dx * t + nx * disp, y1 + dy * t + ny * disp);
    }
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const outerGlow = a.evolved ? 'rgba(168, 85, 247, 0.55)' : 'rgba(14, 165, 233, 0.52)';
  const midArc = a.evolved ? '#c084fc' : '#38bdf8';
  const subArc = a.evolved ? '#38bdf8' : '#7dd3fc';

  for (let i = 0; i < a.segments.length; i++) {
    const seg = a.segments[i]!;
    if (a.age < seg.revealAt) continue;

    const hopAge = a.age - seg.revealAt;
    const surge = hopAge < 0.09 ? 1.28 - (hopAge / 0.09) * 0.28 : 1.0;
    const isLaunch = i === 0 && a.segments.length > 1;
    const widthMul = (a.evolved ? 1.18 : 1.0) * (isLaunch ? 0.85 : 1.08) * surge;
    const hopAlpha = fade * (isLaunch ? 0.82 : 1.0);
    const seedBase = i * 41.3 + a.id * 7.1;

    // 1. Primary bold electric chain arc (outer glow -> bright cyan -> white core)
    ctx.globalAlpha = hopAlpha * 0.72;
    ctx.strokeStyle = outerGlow;
    ctx.lineWidth = 10.5 * widthMul;
    traceCracklingArc(seg.x1, seg.y1, seg.x2, seg.y2, 1.0, seedBase);

    ctx.globalAlpha = hopAlpha * 0.96;
    ctx.strokeStyle = midArc;
    ctx.lineWidth = 4.2 * widthMul;
    traceCracklingArc(seg.x1, seg.y1, seg.x2, seg.y2, 1.0, seedBase);

    ctx.globalAlpha = hopAlpha;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.9 * widthMul;
    traceCracklingArc(seg.x1, seg.y1, seg.x2, seg.y2, 1.0, seedBase);

    // 2. Intertwined secondary crackling filament for unmistakable chain-lightning texture
    ctx.globalAlpha = hopAlpha * 0.82;
    ctx.strokeStyle = subArc;
    ctx.lineWidth = 1.6 * widthMul;
    traceCracklingArc(seg.x1, seg.y1, seg.x2, seg.y2, 1.55, seedBase + 19.4);

    // 3. Electrified relay node flash + mini shock ring on every bounced monster (seg.x2, seg.y2)
    const nodeR = (13 + (surge - 1) * 26) * (a.evolved ? 1.15 : 1.0);
    const g = ctx.createRadialGradient(seg.x2, seg.y2, 1, seg.x2, seg.y2, nodeR * 1.45);
    g.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
    g.addColorStop(0.38, a.evolved ? 'rgba(192, 132, 252, 0.78)' : 'rgba(56, 189, 248, 0.82)');
    g.addColorStop(1, 'rgba(14, 165, 233, 0)');
    ctx.globalAlpha = hopAlpha;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(seg.x2, seg.y2, nodeR * 1.45, 0, TAU);
    ctx.fill();

    // Crisp electric relay ring around each chained target
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 1.8;
    ctx.globalAlpha = hopAlpha * 0.85;
    ctx.beginPath();
    ctx.arc(seg.x2, seg.y2, nodeR * 0.78, 0, TAU);
    ctx.stroke();

    // 4 short crackling sparks radiating from each relay node
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    for (let sp = 0; sp < 4; sp++) {
      const ang = (sp / 4) * TAU + hash1(seedBase + sp * 5.3) * 0.65;
      const r0 = nodeR * 0.4;
      const r1 = nodeR * 1.25;
      ctx.beginPath();
      ctx.moveTo(seg.x2 + Math.cos(ang) * r0, seg.y2 + Math.sin(ang) * r0);
      ctx.lineTo(seg.x2 + Math.cos(ang) * r1, seg.y2 + Math.sin(ang) * r1);
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawLightningOrb(ctx: CanvasRenderingContext2D, a: Area, time: number): void {
  const fade = Math.min(1, (a.duration - a.age) / 0.35);
  const pulse = 1 + Math.sin(time * 18) * 0.12;
  ctx.save();
  ctx.globalAlpha = clamp(fade, 0, 1);
  ctx.translate(Math.round(a.x), Math.round(a.y));
  ctx.globalCompositeOperation = 'lighter';

  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 26 * pulse);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.35, '#e879f9');
  g.addColorStop(0.7, 'rgba(168, 85, 247, 0.5)');
  g.addColorStop(1, 'rgba(168, 85, 247, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 26 * pulse, 0, TAU);
  ctx.fill();

  // Crackling orbiting mini-arcs
  ctx.strokeStyle = '#f5d0fe';
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const ang = time * 5.5 + (i * TAU) / 3;
    ctx.beginPath();
    ctx.arc(0, 0, 16 * pulse, ang, ang + 0.9);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Ground-layer cracked frost zone & expanding shockwave ring underneath the Ice Crystal Cluster.
 */
function drawNovaRing(ctx: CanvasRenderingContext2D, a: Area): void {
  const k = clamp(a.age / Math.max(0.01, a.duration), 0, 1);
  const eruptK = clamp(a.age / Math.min(0.28, a.duration * 0.42), 0, 1);
  const fadeOut = k > 0.68 ? clamp((1 - k) / 0.32, 0, 1) : 1;
  const curR = a.r * (0.28 + 0.72 * Math.sqrt(eruptK));

  ctx.save();
  ctx.globalAlpha = 0.88 * fadeOut;

  // Translucent frozen ground ring showing exact AoE coverage
  const grad = ctx.createRadialGradient(a.x, a.y, curR * 0.1, a.x, a.y, curR);
  grad.addColorStop(0, a.evolved ? 'rgba(167, 139, 250, 0.35)' : 'rgba(186, 230, 253, 0.32)');
  grad.addColorStop(0.65, 'rgba(56, 189, 248, 0.18)');
  grad.addColorStop(1, 'rgba(2, 132, 199, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(a.x, a.y, curR, curR * 0.82, 0, 0, TAU);
  ctx.fill();

  // Crisp expanding frost shockwave rim
  ctx.strokeStyle = a.evolved ? '#a78bfa' : '#38bdf8';
  ctx.lineWidth = a.evolved ? 3.5 : 2.6;
  ctx.beginPath();
  ctx.ellipse(a.x, a.y, curR, curR * 0.82, 0, 0, TAU);
  ctx.stroke();

  if (eruptK < 0.95) {
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(a.x, a.y, curR * 0.85, curR * 0.7, 0, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Top-layer erupting Ice Crystal Cluster sprite (Normal vs. Evolved Absolute Zero)
 * shooting up cleanly from the battlefield floor above monsters!
 */
function drawNovaCrystalCluster(ctx: CanvasRenderingContext2D, a: Area, time: number): void {
  const k = clamp(a.age / Math.max(0.01, a.duration), 0, 1);
  const popK = clamp(a.age / 0.16, 0, 1);
  const fadeOut = k > 0.66 ? clamp((1 - k) / 0.34, 0, 1) : 1;

  // Snappy spring overshoot as crystal spires erupt from ground
  const overshoot = popK < 0.75 ? (popK / 0.75) * 1.12 : 1.12 - ((popK - 0.75) / 0.25) * 0.12;
  const scaleY = Math.max(0.15, overshoot);
  const scaleX = 0.78 + 0.22 * Math.min(1, popK * 1.25);

  const img = getLoadedVfxImage(a.evolved ? 'nova_evo' : 'nova');
  ctx.save();
  ctx.translate(Math.round(a.x), Math.round(a.y));
  ctx.globalAlpha = fadeOut;

  if (img) {
    // Size scales cleanly with a.r (normal r=120 -> ~235px wide cluster, expanded r=216 -> massive ~410px!)
    const size = Math.round(a.r * (a.evolved ? 2.15 : 1.98));
    // Anchor base of crystal cluster (~78% down the image) directly onto target ground point (0, 0)
    const baseAnchorY = Math.round(size * 0.78);
    ctx.save();
    ctx.scale(scaleX, scaleY);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, -Math.round(size * 0.5), -baseAnchorY, size, size);

    // Brief icy flash burst right as the spires burst out of the ground
    if (popK < 0.85) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (1 - popK / 0.85) * 0.65;
      ctx.drawImage(img, -Math.round(size * 0.54), -Math.round(baseAnchorY * 1.04), Math.round(size * 1.08), Math.round(size * 1.08));
    }
    ctx.restore();

    // Floating sparkling ice shards drifting upward during hold/shatter
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * TAU + a.id * 0.7;
      const dist = a.r * (0.35 + (i % 3) * 0.22);
      const sx = Math.round(Math.cos(ang) * dist);
      const sy = Math.round(Math.sin(ang) * dist * 0.55 - k * 28 - (i % 2) * 14);
      ctx.fillStyle = a.evolved && i % 2 === 0 ? '#c4b5fd' : '#e0f2fe';
      ctx.fillRect(sx - 2, sy - 2, 4, 4);
    }
  } else {
    // Crisp fallback crystal cluster before PNG decodes
    const h = Math.round(a.r * 0.9 * scaleY);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-10, -h, 20, h);
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(-4, -h, 8, h);
    // Subtle shimmer using time so parameter is used cleanly
    if (Math.sin(time * 20) > 0) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-2, -h - 4, 4, 6);
    }
  }

  ctx.restore();
}

function drawTornadoShadow(ctx: CanvasRenderingContext2D, a: Area): void {
  const fade = Math.min(1, a.age / 0.25) * Math.min(1, (a.duration - a.age) / 0.3);
  ctx.save();
  ctx.globalAlpha = clamp(fade, 0, 1) * 0.36;
  ctx.fillStyle = '#050812';
  ctx.beginPath();
  ctx.ellipse(a.x, a.y + 12, a.r * 1.05, a.r * 0.35, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/**
 * Studio pixel-art vertical CYLINDER Tornado Pillar!
 * - Normal Tornado: smooth 2-frame spinning animation (`vfx_tornado_pillar_a` <-> `vfx_tornado_pillar_b`)
 * - Evolved Super Storm: crackling electric blue-violet cylinder (`vfx_tornado_pillar_evo`)
 * - Flame Tornado Fusion: blazing molten cylindrical fire pillar (`vfx_flame_tornado`)
 */
function drawTornadoFunnel(
  ctx: CanvasRenderingContext2D,
  a: Area,
  time: number,
  hasFlameTornado: boolean,
): void {
  const fade = Math.min(1, a.age / 0.22) * Math.min(1, (a.duration - a.age) / 0.28);
  const isFire = hasFlameTornado || a.element === 'fire';
  const isEvo = a.evolved && !isFire;

  const frameToggle = Math.floor(time * 10 + a.id) % 2 === 0;
  const img = isFire
    ? getLoadedVfxImage('flame_tornado')
    : isEvo
      ? getLoadedVfxImage('tornado_pillar_evo')
      : getLoadedVfxImage(frameToggle ? 'tornado_pillar_a' : 'tornado_pillar_b');

  ctx.save();
  ctx.translate(Math.round(a.x), Math.round(a.y));
  ctx.globalAlpha = clamp(fade, 0, 1) * 0.98;

  if (img) {
    // Towering ~2x vertical cylinder sizing anchored firmly on the ground swirling collar
    const isMini = (a.flags & AFLAG_TORNADO_IS_MINI) !== 0;
    const size = isMini
      ? Math.round(clamp(a.r * 4.4, 118, 185))
      : Math.round(clamp(a.r * (isFire || isEvo ? 5.8 : 5.2), 235, 360));
    const swayX = Math.round(Math.sin(time * 7.5 + a.id) * 4.5);
    const lean = Math.sin(time * 6.5 + a.id * 1.3) * 0.04;
    // Normal uses 2 dedicated animated frames; Evo & Fire use brisk horizontal flip for lively spin
    const flipX = isFire || isEvo ? (Math.floor(time * 11 + a.id) % 2 === 0 ? 1 : -1) : 1;
    const scaleX = flipX * (1 + Math.sin(time * 10 + a.id) * 0.04);
    const scaleY = 1 + Math.cos(time * 8.5 + a.id) * 0.035;
    const anchorY = Math.round(size * 0.87);

    // Subtle ground vortex dust/glow ring beneath pillar collar
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = isFire ? '#fb923c' : isEvo ? '#38bdf8' : '#2dd4bf';
    ctx.globalAlpha = clamp(fade, 0, 1) * 0.44;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    const gAng = time * 10 + a.id;
    ctx.ellipse(0, 8, size * 0.36, size * 0.11, 0, gAng, gAng + Math.PI * 1.45);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(swayX, 10);
    ctx.rotate(lean);
    ctx.scale(scaleX, scaleY);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, -Math.round(size * 0.5), -anchorY, size, size);

    if (isFire || isEvo) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.28 + 0.1 * Math.sin(time * 16 + a.id);
      const glowSz = Math.round(size * 1.05);
      ctx.drawImage(img, -Math.round(glowSz * 0.5), -Math.round(anchorY * 1.03), glowSz, glowSz);
    }
    ctx.restore();

    // Crisp orbiting pixel wind/lightning/ember flecks spiraling up the taller exterior
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 7; k++) {
      const rise = ((time * 1.05 + k * 0.143 + a.id * 0.19) % 1 + 1) % 1;
      const ang = time * 9.5 + k * 1.15 + a.id;
      const dx = swayX + Math.cos(ang) * (size * 0.28 + rise * 14);
      const dy = 2 - rise * (size * 0.82);
      const sz = k % 2 === 0 ? 5 : 3;
      ctx.fillStyle = isFire
        ? k % 2 === 0
          ? '#fde047'
          : '#fb923c'
        : isEvo
          ? k % 2 === 0
            ? '#ffffff'
            : '#a855f7'
          : k % 2 === 0
            ? '#e0f2fe'
            : '#5eead4';
      ctx.fillRect(Math.round(dx - sz * 0.5), Math.round(dy - sz * 0.5), sz, sz);
    }
    ctx.restore();
    ctx.restore();
    return;
  }

  // Minimal fallback before PNG decodes
  const h = Math.round(clamp(a.r * 2.5, 100, 180));
  ctx.fillStyle = isFire ? 'rgba(234, 88, 12, 0.5)' : 'rgba(20, 184, 166, 0.5)';
  ctx.fillRect(-Math.round(a.r * 0.5), -h, Math.round(a.r), h);
  ctx.restore();
}

function drawFireZone(ctx: CanvasRenderingContext2D, a: Area, time: number): void {
  const fade = Math.min(1, (a.duration - a.age) / 0.5);
  ctx.save();
  ctx.globalAlpha = clamp(fade, 0, 1) * 0.85;
  ctx.fillStyle = 'rgba(234, 88, 12, 0.24)';
  ctx.strokeStyle = '#fb923c';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(a.x, a.y, a.r, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Pixel flames flickering inside fire zone
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * TAU + a.id;
    const distR = a.r * (i % 2 === 0 ? 0.55 : 0.28);
    const fx = Math.round(a.x + Math.cos(ang) * distR);
    const fy = Math.round(a.y + Math.sin(ang) * distR + Math.sin(time * 14 + i) * 2);
    ctx.fillStyle = '#ea580c';
    ctx.fillRect(fx - 4, fy - 8, 8, 10);
    ctx.fillStyle = '#fb923c';
    ctx.fillRect(fx - 3, fy - 11, 6, 8);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(fx - 2, fy - 6, 4, 5);
  }
  ctx.restore();
}

function drawMeteorWarning(ctx: CanvasRenderingContext2D, a: Area): void {
  const k = clamp(a.age / Math.max(0.01, a.duration), 0, 1);
  ctx.save();
  ctx.strokeStyle = '#f87171';
  ctx.lineWidth = 2.8;
  ctx.setLineDash([8, 5]);
  ctx.beginPath();
  ctx.arc(a.x, a.y, a.r, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = 'rgba(239, 68, 68, 0.18)';
  ctx.beginPath();
  ctx.arc(a.x, a.y, a.r * (1 - k * 0.72), 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawFallingMeteor(ctx: CanvasRenderingContext2D, a: Area): void {
  const k = clamp(a.age / Math.max(0.01, a.duration), 0, 1);
  if (k < 0.15) return;
  const fall = (k - 0.15) / 0.85;
  const mx = Math.round(a.x + (1 - fall) * 140);
  const my = Math.round(a.y - (1 - fall) * 320);
  const mr = Math.round(Math.max(14, a.r * 0.32));

  const mImg = getLoadedVfxImage('meteor');
  if (mImg) {
    ctx.save();
    // Source meteor sprite naturally plunges diagonally downward-left — aligns 1:1 with (dx=-140, dy=+320)!
    const size = Math.round(mr * (a.evolved ? 5.0 : 4.3));
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(mImg, mx - Math.round(size * 0.35), my - Math.round(size * 0.65), size, size);
    ctx.restore();
    return;
  }

  ctx.save();
  // Fiery pixel streak trail
  ctx.strokeStyle = '#ea580c';
  ctx.lineWidth = mr * 1.1;
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.moveTo(mx, my);
  ctx.lineTo(mx + 46, my - 102);
  ctx.stroke();

  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = mr * 0.45;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.moveTo(mx, my);
  ctx.lineTo(mx + 34, my - 76);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Craggy glowing magma boulder (irregular rock polygon + fiery fissures)
  ctx.fillStyle = PALETTE.ink;
  ctx.beginPath();
  ctx.moveTo(mx + mr * 0.2, my - mr * 1.12);
  ctx.lineTo(mx + mr * 1.08, my - mr * 0.35);
  ctx.lineTo(mx + mr * 0.85, my + mr * 0.82);
  ctx.lineTo(mx - mr * 0.25, my + mr * 1.1);
  ctx.lineTo(mx - mr * 1.05, my + mr * 0.35);
  ctx.lineTo(mx - mr * 0.82, my - mr * 0.78);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.moveTo(mx + mr * 0.16, my - mr * 0.92);
  ctx.lineTo(mx + mr * 0.88, my - mr * 0.28);
  ctx.lineTo(mx + mr * 0.68, my + mr * 0.68);
  ctx.lineTo(mx - mr * 0.2, my + mr * 0.9);
  ctx.lineTo(mx - mr * 0.86, my + mr * 0.26);
  ctx.lineTo(mx - mr * 0.66, my - mr * 0.62);
  ctx.closePath();
  ctx.fill();

  // Glowing molten magma rim & core cracks
  ctx.strokeStyle = '#fb923c';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(mx - mr * 0.55, my - mr * 0.2);
  ctx.lineTo(mx, my + mr * 0.1);
  ctx.lineTo(mx + mr * 0.5, my - mr * 0.35);
  ctx.moveTo(mx, my + mr * 0.1);
  ctx.lineTo(mx - mr * 0.15, my + mr * 0.65);
  ctx.stroke();

  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(mx - mr * 0.1, my + mr * 0.08, mr * 0.26, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawPulseBeam(
  ctx: CanvasRenderingContext2D,
  a: Area,
  world: WorldReadonlyView,
  time: number,
): void {
  const fadeIn = Math.min(1, a.age / 0.08);
  const fadeOut = Math.min(1, (a.duration - a.age) / 0.18);
  const fade = clamp(Math.min(fadeIn, fadeOut), 0, 1);
  const pulse = 1 + Math.sin(time * 48 + a.id) * 0.08;
  const topY = world.layout.SPAWN_Y - 20;
  const botY = world.layout.WALL_Y;
  const w = a.width * pulse;
  const halfW = w * 0.5;
  const glowPad = Math.max(4, Math.round(w * 0.22));
  const h = botY - topY;

  ctx.save();
  ctx.globalAlpha = fade * 0.95;
  ctx.fillStyle = 'rgba(245, 158, 11, 0.32)';
  ctx.fillRect(a.x - halfW - glowPad, topY, w + glowPad * 2, h);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(a.x - halfW, topY, w, h);
  ctx.fillStyle = '#fde047';
  ctx.fillRect(a.x - halfW * 0.62, topY, w * 0.62, h);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(a.x - halfW * 0.28, topY, w * 0.28, h);

  // High-energy emitter muzzle flare anchored cleanly at the wall crest
  ctx.globalCompositeOperation = 'lighter';
  const muzzleR = Math.max(14, w * 0.85);
  const g = ctx.createRadialGradient(a.x, botY, 2, a.x, botY, muzzleR);
  g.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  g.addColorStop(0.42, 'rgba(253, 224, 71, 0.72)');
  g.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(a.x, botY, muzzleR, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawPulseWave(ctx: CanvasRenderingContext2D, a: Area, world: WorldReadonlyView): void {
  const halfH = a.height * 0.5;
  ctx.save();
  ctx.fillStyle = 'rgba(245, 158, 11, 0.35)';
  ctx.fillRect(0, a.y - halfH - 4, world.layout.W, a.height + 8);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, a.y - halfH, world.layout.W, a.height);
  ctx.fillStyle = '#fde047';
  ctx.fillRect(0, a.y - halfH * 0.55, world.layout.W, a.height * 0.55);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, a.y - halfH * 0.22, world.layout.W, a.height * 0.22);
  ctx.restore();
}

function drawFocusBeam(
  ctx: CanvasRenderingContext2D,
  a: Area,
  world: WorldReadonlyView,
  time: number,
): void {
  const ox = world.layout.CAST_ORIGIN_X;
  const oy = world.layout.CAST_ORIGIN_Y;
  const tx = a.x;
  const ty = a.y;
  const pulse = 1 + Math.sin(time * 36) * 0.16;
  const evoMul = a.evolved ? 1.35 : 1;

  ctx.save();
  ctx.lineCap = 'round';
  // Ruby-magenta outer glow matching the crystal focus icon
  ctx.strokeStyle = a.evolved ? 'rgba(250, 204, 21, 0.45)' : 'rgba(244, 63, 94, 0.42)';
  ctx.lineWidth = 18 * pulse * evoMul;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(tx, ty);
  ctx.stroke();

  ctx.strokeStyle = a.evolved ? '#f59e0b' : '#f43f5e';
  ctx.lineWidth = 10 * pulse * evoMul;
  ctx.stroke();

  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 5 * pulse * evoMul;
  ctx.stroke();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.4 * pulse * evoMul;
  ctx.stroke();

  // Impact ruby-gold crystal starburst flare on target
  const sz = Math.round(14 * pulse * evoMul);
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(tx, ty, 2, tx, ty, sz * 1.4);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.4, a.evolved ? '#fde047' : '#fb7185');
  g.addColorStop(1, 'rgba(244, 63, 94, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(tx, ty, sz * 1.4, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(tx - sz, ty);
  ctx.lineTo(tx + sz, ty);
  ctx.moveTo(tx, ty - sz);
  ctx.lineTo(tx, ty + sz);
  ctx.stroke();
  ctx.restore();
}

function drawFrostStorm(ctx: CanvasRenderingContext2D, a: Area, time: number): void {
  const fade = Math.min(1, (a.duration - a.age) / 0.5);
  ctx.save();
  ctx.globalAlpha = clamp(fade, 0, 1) * 0.85;
  ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(a.x, a.y, a.r, 0, TAU);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = '#bae6fd';
  ctx.lineWidth = 2.8;
  for (let i = 0; i < 4; i++) {
    const startA = time * 3.4 + (i * TAU) / 4;
    ctx.beginPath();
    ctx.arc(a.x, a.y, a.r * (0.45 + (i % 2) * 0.3), startA, startA + 1.1);
    ctx.stroke();
  }
  // Swirling pixel snowflakes
  for (let i = 0; i < 8; i++) {
    const ang = -time * 2.4 + (i * TAU) / 8;
    const dist = a.r * (0.28 + ((i * 23) % 58) / 100);
    const sx = Math.round(a.x + Math.cos(ang) * dist);
    const sy = Math.round(a.y + Math.sin(ang) * dist);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(sx - 2, sy - 2, 4, 4);
  }
  ctx.restore();
}

/**
 * Ground-layer electromagnetic discharge & pull zone halo beneath a roaming Ball Lightning orb.
 */
function drawBallLightningField(ctx: CanvasRenderingContext2D, a: Area, time: number): void {
  const fade = Math.min(1, a.age / 0.16) * Math.min(1, (a.duration - a.age) / 0.25);
  ctx.save();
  ctx.globalAlpha = clamp(fade, 0, 1);

  // Soft discharge AoE perimeter showing live electric shock range
  const grad = ctx.createRadialGradient(a.x, a.y, a.r * 0.18, a.x, a.y, a.r);
  grad.addColorStop(0, a.evolved ? 'rgba(168, 85, 247, 0.22)' : 'rgba(56, 189, 248, 0.18)');
  grad.addColorStop(0.7, a.evolved ? 'rgba(139, 92, 246, 0.08)' : 'rgba(56, 189, 248, 0.06)');
  grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(a.x, a.y, a.r, 0, TAU);
  ctx.fill();

  ctx.strokeStyle = a.evolved ? 'rgba(192, 132, 252, 0.42)' : 'rgba(125, 211, 252, 0.36)';
  ctx.lineWidth = 1.8;
  ctx.setLineDash([6, 7]);
  ctx.beginPath();
  ctx.arc(a.x, a.y, a.r, time * 2.8 + a.id, time * 2.8 + a.id + TAU);
  ctx.stroke();

  // Optional outer magnetic pull field indicator (`ball.pull`)
  if (a.pullRadius > a.r + 6) {
    ctx.strokeStyle = a.evolved ? 'rgba(167, 139, 250, 0.26)' : 'rgba(129, 140, 248, 0.24)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 9]);
    ctx.beginPath();
    ctx.arc(a.x, a.y, a.pullRadius, -time * 1.9 + a.id, -time * 1.9 + a.id + TAU);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();
}

/**
 * Top-layer roaming studio pixel-art Ball Lightning plasma sphere (`vfx_ball_a/b` or `vfx_ball_evo`).
 */
function drawBallLightningOrb(ctx: CanvasRenderingContext2D, a: Area, time: number): void {
  const spawnK = clamp(a.age / 0.14, 0, 1);
  const fadeOut = clamp((a.duration - a.age) / 0.2, 0, 1);
  const fade = spawnK * fadeOut;
  const isChild = (a.flags & AFLAG_BALL_IS_SPLIT) !== 0;
  const frameToggle = Math.floor(time * 10 + a.id * 3) % 2 === 0;
  const img = a.evolved
    ? getLoadedVfxImage('ball_evo')
    : getLoadedVfxImage(frameToggle ? 'ball_a' : 'ball_b');

  const hoverY = Math.sin(time * 8.5 + a.id * 1.7) * 3.0;
  const bounceFlash = clamp(a.auxTimer / 0.18, 0, 1);
  const pulse = (1 + Math.sin(time * 16 + a.id) * 0.055) * (1 + bounceFlash * 0.16);
  const basePx = isChild ? 78 : a.evolved ? 116 : 94;
  const size = Math.round(clamp(basePx * Math.max(0.8, a.width) * (0.75 + 0.25 * spawnK), 66, 148));

  ctx.save();
  ctx.globalAlpha = clamp(fade, 0, 1);

  // Crisp DVD-style high-speed electric motion trail behind the moving orb
  const spd = Math.hypot(a.vx, a.vy);
  if (spd > 60) {
    const ux = a.vx / spd;
    const uy = a.vy / spd;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let t = 1; t <= 3; t++) {
      const dist = t * 15;
      const tx = Math.round(a.x - ux * dist);
      const ty = Math.round(a.y + hoverY - uy * dist);
      const tr = size * (0.34 - t * 0.065);
      ctx.globalAlpha = clamp(fade, 0, 1) * (0.28 - t * 0.07);
      ctx.fillStyle = a.evolved ? '#c084fc' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(tx, ty, tr, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.translate(Math.round(a.x), Math.round(a.y + hoverY));

  if (img) {
    // Subtle luminous plasma aura behind the pixel sphere (flares brightly on wall bounce!)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const auraR = size * (0.62 + bounceFlash * 0.26) * pulse;
    const g = ctx.createRadialGradient(0, 0, auraR * 0.15, 0, 0, auraR);
    g.addColorStop(
      0,
      bounceFlash > 0.15
        ? 'rgba(255, 255, 255, 0.62)'
        : a.evolved
          ? 'rgba(232, 121, 249, 0.34)'
          : 'rgba(56, 189, 248, 0.3)',
    );
    g.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, auraR, 0, TAU);
    ctx.fill();

    // Crisp rebounding shock ring on every DVD wall bounce
    if (bounceFlash > 0.02) {
      ctx.strokeStyle = a.evolved ? '#fde047' : '#e0f2fe';
      ctx.lineWidth = 2.4 * bounceFlash;
      ctx.globalAlpha = clamp(fade, 0, 1) * bounceFlash * 0.85;
      ctx.beginPath();
      ctx.arc(0, 0, size * (0.48 + (1 - bounceFlash) * 0.42), 0, TAU);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.rotate(time * (a.evolved ? 1.85 : 1.35) * (a.id % 2 === 0 ? 1 : -1));
    ctx.scale(pulse, pulse);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, -Math.round(size * 0.5), -Math.round(size * 0.5), size, size);
    ctx.restore();

    // Lively orbiting pixel electric sparks around the plasma rim
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 5; k++) {
      const ang = time * 6.4 + (k / 5) * TAU + a.id;
      const distR = size * (0.42 + (k % 2) * 0.1);
      const sx = Math.round(Math.cos(ang) * distR);
      const sy = Math.round(Math.sin(ang) * distR);
      const sz = k % 2 === 0 ? 4 : 3;
      ctx.fillStyle = a.evolved
        ? k % 2 === 0
          ? '#fde047'
          : '#e879f9'
        : k % 2 === 0
          ? '#ffffff'
          : '#38bdf8';
      ctx.fillRect(sx - 2, sy - 2, sz, sz);
    }
    ctx.restore();
  } else {
    // Fallback before PNG decodes
    ctx.fillStyle = a.evolved ? '#c084fc' : '#38bdf8';
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.34, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.16, 0, TAU);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Ground-layer gravitational pull ring for evolved Ball Lightning's Singularity Black Hole.
 */
function drawSingularityGroundRing(ctx: CanvasRenderingContext2D, a: Area, time: number): void {
  const k = clamp(a.age / Math.max(0.01, a.duration), 0, 1);
  const pop = clamp(a.age / 0.18, 0, 1);
  const collapse = k > 0.84 ? 1 - ((k - 0.84) / 0.16) * 0.48 : 1;
  const curR = a.r * pop * collapse;

  ctx.save();
  ctx.globalAlpha = 0.85 * pop;

  const grad = ctx.createRadialGradient(a.x, a.y, curR * 0.12, a.x, a.y, curR);
  grad.addColorStop(0, 'rgba(15, 6, 35, 0.72)');
  grad.addColorStop(0.52, 'rgba(126, 34, 206, 0.34)');
  grad.addColorStop(0.84, 'rgba(56, 189, 248, 0.16)');
  grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(a.x, a.y, curR, 0, TAU);
  ctx.fill();

  // Inward-spiraling gravitational event-horizon arcs
  ctx.strokeStyle = k > 0.78 ? '#fde047' : '#c084fc';
  ctx.lineWidth = k > 0.78 ? 2.8 : 2.1;
  for (let i = 0; i < 4; i++) {
    const startA = -time * 4.8 + (i * TAU) / 4;
    ctx.beginPath();
    ctx.arc(a.x, a.y, curR * (0.62 + (i % 2) * 0.24), startA, startA + 1.05);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Top-layer spinning pixel-art Singularity Black Hole (`vfx_singularity.png`) that pulls enemies
 * inward and builds critical brightness right before detonating!
 */
function drawSingularityVortex(ctx: CanvasRenderingContext2D, a: Area, time: number): void {
  const k = clamp(a.age / Math.max(0.01, a.duration), 0, 1);
  const pop = clamp(a.age / 0.18, 0, 1);
  const squeeze = k > 0.82 ? 1 - ((k - 0.82) / 0.18) * 0.38 : 1;
  const img = getLoadedVfxImage('singularity');
  const size = Math.round(clamp(a.r * 1.48 * pop * squeeze, 42, 238));

  ctx.save();
  ctx.translate(Math.round(a.x), Math.round(a.y));

  if (img) {
    ctx.save();
    ctx.rotate(-time * 2.4);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, -Math.round(size * 0.5), -Math.round(size * 0.5), size, size);

    // Pre-detonation overload flash in the last 25% of lifetime
    if (k > 0.72) {
      const surge = (k - 0.72) / 0.28;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = surge * 0.78;
      const g = ctx.createRadialGradient(0, 0, 2, 0, 0, size * 0.45);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.45, '#fde047');
      g.addColorStop(0.8, 'rgba(192, 132, 252, 0.55)');
      g.addColorStop(1, 'rgba(192, 132, 252, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.45, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // Inward-sucked pixel energy flecks racing into the black-hole void
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 8; i++) {
      const pullProg = ((time * 1.65 + i * 0.125 + a.id * 0.31) % 1 + 1) % 1;
      const distR = a.r * (1 - pullProg * 0.84);
      const ang = -time * 5.2 + i * 0.785 + pullProg * 2.2;
      const sx = Math.round(Math.cos(ang) * distR);
      const sy = Math.round(Math.sin(ang) * distR * 0.75);
      ctx.fillStyle = i % 2 === 0 ? '#38bdf8' : '#e879f9';
      ctx.fillRect(sx - 2, sy - 2, 4, 4);
    }
    ctx.restore();
  } else {
    ctx.fillStyle = '#090616';
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.24, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#c084fc';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  ctx.restore();
}
