import { clamp, TAU } from '../../core/math';
import type { Area, WorldReadonlyView } from '../../sim/types';
import { AFLAG_BALL_IS_SPLIT } from '../../sim/skills/behaviors/ball';
import {
  AFLAG_PULSE_WAVE_FINALE,
  AFLAG_PULSE_WAVE_TILT_L,
  AFLAG_PULSE_WAVE_TILT_R,
} from '../../sim/skills/behaviors/pulse';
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
      drawPulseWave(ctx, a, world, time);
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
  const spawnK = clamp(a.age / 0.16, 0, 1);
  const fadeOut = clamp((a.duration - a.age) / 0.35, 0, 1);
  const alpha = spawnK * fadeOut;
  if (alpha <= 0.01) return;

  const r = a.r * (0.85 + 0.15 * spawnK);
  const frameSeed = Math.floor(time * 20) + a.id * 29;
  const hash1 = (n: number): number => {
    const s = Math.sin(n * 127.1 + frameSeed * 311.7) * 43758.5453;
    return (s - Math.floor(s)) * 2 - 1;
  };

  ctx.save();
  ctx.globalAlpha = alpha;

  // Scorched violet electromagnetic floor aura
  const grad = ctx.createRadialGradient(a.x, a.y, r * 0.08, a.x, a.y, r);
  grad.addColorStop(0, 'rgba(139, 92, 246, 0.32)');
  grad.addColorStop(0.62, 'rgba(124, 58, 237, 0.16)');
  grad.addColorStop(0.92, 'rgba(192, 132, 252, 0.22)');
  grad.addColorStop(1, 'rgba(124, 58, 237, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(a.x, a.y, r, 0, TAU);
  ctx.fill();

  // Rotating arcane hexagon + inner octagonal electric containment rune
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(a.x, a.y);

  ctx.strokeStyle = 'rgba(192, 132, 252, 0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.98, 0, TAU);
  ctx.stroke();

  const hexRot = time * 1.45 + a.id;
  ctx.strokeStyle = 'rgba(167, 139, 250, 0.48)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let i = 0; i <= 6; i++) {
    const ang = hexRot + (i * TAU) / 6;
    const px = Math.cos(ang) * r * 0.86;
    const py = Math.sin(ang) * r * 0.86;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  // 4 live-crackling multi-segment electric arcs snapping between perimeter nodes
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 4; i++) {
    const a1 = hexRot * 1.4 + i * 1.57 + hash1(i * 11.3) * 0.35;
    const a2 = a1 + 1.35 + hash1(i * 17.9 + 3) * 0.55;
    const x1 = Math.cos(a1) * r * 0.88;
    const y1 = Math.sin(a1) * r * 0.88;
    const x2 = Math.cos(a2) * r * 0.88;
    const y2 = Math.sin(a2) * r * 0.88;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;

    // Outer violet glow + crisp white-gold filament
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass === 0 ? 'rgba(192, 132, 252, 0.72)' : i % 2 === 0 ? '#ffffff' : '#fde047';
      ctx.lineWidth = pass === 0 ? 4.2 : 1.5;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      for (let s = 1; s < 5; s++) {
        const t = s / 5;
        const env = Math.sin(t * Math.PI);
        const disp = hash1(i * 31.7 + s * 7.3) * Math.min(20, r * 0.24) * env;
        ctx.lineTo(x1 + dx * t + nx * disp, y1 + dy * t + ny * disp);
      }
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  }

  // Rising static pixel sparks inside field
  for (let k = 0; k < 6; k++) {
    const rise = ((time * 1.7 + k * 0.167 + a.id * 0.23) % 1 + 1) % 1;
    const ang = k * 1.05 + a.id * 2.1 + time * 1.1;
    const dist = r * (0.24 + (k % 3) * 0.25);
    const sx = Math.round(Math.cos(ang) * dist);
    const sy = Math.round(Math.sin(ang) * dist - rise * 18);
    ctx.globalAlpha = alpha * (1 - rise) * 0.9;
    ctx.fillStyle = k % 2 === 0 ? '#fde047' : '#e9d5ff';
    ctx.fillRect(sx - 2, sy - 2, 4, 4);
  }
  ctx.restore();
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
  const spawnK = clamp(a.age / 0.14, 0, 1);
  const fadeOut = clamp((a.duration - a.age) / 0.3, 0, 1);
  const alpha = spawnK * fadeOut;
  if (alpha <= 0.01) return;

  const pulse = 1 + Math.sin(time * 20 + a.id) * 0.07;
  const img = getLoadedVfxImage('ball_evo') ?? getLoadedVfxImage('ball_a');
  const size = Math.round(clamp(54 * (0.75 + 0.25 * spawnK) * pulse, 42, 68));

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(Math.round(a.x), Math.round(a.y + Math.sin(time * 9 + a.id) * 2.5));

  // Violet-magenta electric corona halo
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(0, 0, size * 0.1, 0, 0, size * 0.72);
  g.addColorStop(0, 'rgba(255, 255, 255, 0.65)');
  g.addColorStop(0.42, 'rgba(216, 180, 254, 0.45)');
  g.addColorStop(1, 'rgba(168, 85, 247, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.72, 0, TAU);
  ctx.fill();
  ctx.restore();

  if (img) {
    ctx.save();
    ctx.rotate(time * 2.4 * (a.id % 2 === 0 ? 1 : -1));
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, -Math.round(size * 0.5), -Math.round(size * 0.5), size, size);
    ctx.restore();
  } else {
    ctx.fillStyle = '#c084fc';
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, TAU);
    ctx.fill();
  }

  // Live crackling mini jagged bolts orbiting the sprite core
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  const tick = Math.floor(time * 22) + a.id * 11;
  for (let i = 0; i < 3; i++) {
    const ang = time * 6.5 + (i * TAU) / 3 + ((tick * 13 + i * 7) % 5) * 0.08;
    const r0 = size * 0.28;
    const r1 = size * 0.56;
    const midA = ang + (i % 2 === 0 ? 0.24 : -0.24);
    ctx.strokeStyle = i === 0 ? '#fde047' : '#f5d0fe';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0);
    ctx.lineTo(Math.cos(midA) * ((r0 + r1) * 0.52), Math.sin(midA) * ((r0 + r1) * 0.52));
    ctx.lineTo(Math.cos(ang + 0.1) * r1, Math.sin(ang + 0.1) * r1);
    ctx.stroke();
  }
  ctx.restore();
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
      ? Math.round(clamp(a.r * 4.4, 96, 185))
      : Math.round(clamp(a.r * (isFire || isEvo ? 5.8 : 5.2), 185, 360));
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
  const spawnK = clamp(a.age / 0.18, 0, 1);
  const fadeOut = clamp((a.duration - a.age) / 0.5, 0, 1);
  const alpha = spawnK * fadeOut;
  if (alpha <= 0.01) return;

  const r = a.r * (0.85 + 0.15 * spawnK);
  const pulse = 0.85 + 0.15 * Math.sin(time * 9.5 + a.id);

  ctx.save();
  ctx.translate(Math.round(a.x), Math.round(a.y));
  ctx.globalAlpha = alpha;

  // 1. Charred volcanic scorch crater base
  const scorch = ctx.createRadialGradient(0, 0, r * 0.12, 0, 0, r);
  scorch.addColorStop(0, 'rgba(180, 35, 10, 0.42)');
  scorch.addColorStop(0.55, 'rgba(28, 12, 8, 0.56)');
  scorch.addColorStop(0.86, 'rgba(234, 88, 12, 0.24)');
  scorch.addColorStop(1, 'rgba(234, 88, 12, 0)');
  ctx.fillStyle = scorch;
  ctx.beginPath();
  ctx.ellipse(0, 0, r, r * 0.86, 0, 0, TAU);
  ctx.fill();

  // 2. Glowing jagged magma fissure cracks radiating from impact center
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 6; i++) {
    const baseAng = (i / 6) * TAU + (a.id % 7) * 0.43;
    const len = r * (0.58 + ((i * 19 + a.id * 7) % 32) / 100);
    const midA = baseAng + (i % 2 === 0 ? 0.22 : -0.22);
    const mx = Math.cos(midA) * len * 0.52;
    const my = Math.sin(midA) * len * 0.44;
    const ex = Math.cos(baseAng) * len;
    const ey = Math.sin(baseAng) * len * 0.84;

    ctx.strokeStyle = 'rgba(234, 88, 12, 0.78)';
    ctx.lineWidth = 4.2 * pulse;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(mx, my);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  // Molten cracked perimeter ring
  ctx.strokeStyle = 'rgba(251, 146, 60, 0.52)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.94, r * 0.8, 0, 0, TAU);
  ctx.stroke();

  // 3. Tapered organic flickering flame tongues (faceted teardrop flame silhouettes, no matchstick bars)
  for (let i = 0; i < 7; i++) {
    const ang = (i / 7) * TAU + a.id * 1.1;
    const dist = r * (i === 0 ? 0.08 : i % 2 === 0 ? 0.62 : 0.36);
    const fx = Math.round(Math.cos(ang) * dist);
    const fy = Math.round(Math.sin(ang) * dist * 0.82);
    const flick = Math.sin(time * 15 + i * 2.1 + a.id);
    const fh = Math.round((13 + (i % 3) * 4) * (0.85 + 0.22 * flick));
    const fw = Math.round(6 + (i % 2) * 2.5);
    const sway = Math.round(Math.cos(time * 12 + i * 1.7) * 3);

    // Outer crimson-orange flame tongue
    ctx.fillStyle = '#ea580c';
    ctx.beginPath();
    ctx.moveTo(fx + sway, fy - fh);
    ctx.lineTo(fx + fw, fy - fh * 0.3);
    ctx.lineTo(fx, fy + 3);
    ctx.lineTo(fx - fw, fy - fh * 0.3);
    ctx.closePath();
    ctx.fill();

    // Inner bright amber-gold core
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(fx + sway * 0.6, fy - fh * 0.68);
    ctx.lineTo(fx + fw * 0.52, fy - fh * 0.2);
    ctx.lineTo(fx, fy + 1);
    ctx.lineTo(fx - fw * 0.52, fy - fh * 0.2);
    ctx.closePath();
    ctx.fill();
  }

  // 4. Rising glowing pixel embers drifting upward from the crater
  for (let k = 0; k < 7; k++) {
    const rise = ((time * 1.35 + k * 0.143 + a.id * 0.31) % 1 + 1) % 1;
    const ang = k * 0.92 + a.id + Math.sin(time * 4 + k) * 0.25;
    const dist = r * (0.2 + (k % 4) * 0.19);
    const ex = Math.round(Math.cos(ang) * dist + Math.sin(time * 9 + k) * 4);
    const ey = Math.round(Math.sin(ang) * dist * 0.8 - rise * 28);
    ctx.globalAlpha = alpha * (1 - rise) * 0.92;
    ctx.fillStyle = k % 2 === 0 ? '#fef08a' : '#fb923c';
    const sz = k % 3 === 0 ? 4 : 3;
    ctx.fillRect(ex - 2, ey - 2, sz, sz);
  }

  ctx.restore();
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
  if (fade <= 0.01) return;

  const pulse = 1 + Math.sin(time * 48 + a.id) * 0.08;
  const topY = world.layout.SPAWN_Y - 20;
  const botY = world.layout.WALL_Y;
  const w = a.width * pulse;
  const halfW = w * 0.5;
  const glowPad = Math.max(6, Math.round(w * 0.34));
  const h = botY - topY;

  ctx.save();
  ctx.globalAlpha = fade * 0.96;

  // Soft additive outer thermal bloom + crisp high-energy beam core
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const beamGrad = ctx.createLinearGradient(a.x - halfW - glowPad, 0, a.x + halfW + glowPad, 0);
  beamGrad.addColorStop(0, 'rgba(245, 158, 11, 0)');
  beamGrad.addColorStop(0.22, 'rgba(245, 158, 11, 0.45)');
  beamGrad.addColorStop(0.38, '#f59e0b');
  beamGrad.addColorStop(0.5, '#ffffff');
  beamGrad.addColorStop(0.62, '#f59e0b');
  beamGrad.addColorStop(0.78, 'rgba(245, 158, 11, 0.45)');
  beamGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = beamGrad;
  ctx.fillRect(a.x - halfW - glowPad, topY, w + glowPad * 2, h);

  // Razor-bright inner plasma filament
  ctx.fillStyle = '#fef9c3';
  ctx.fillRect(a.x - halfW * 0.42, topY, w * 0.42, h);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(a.x - halfW * 0.2, topY, w * 0.2, h);

  // Surging upward plasma interference rings racing along the beam column
  const ringCount = 7;
  for (let i = 0; i < ringCount; i++) {
    const prog = ((time * 2.4 + i / ringCount + a.id * 0.13) % 1 + 1) % 1;
    const ry = botY - prog * h;
    const rx = halfW * (0.95 + Math.sin(prog * Math.PI) * 0.35);
    ctx.strokeStyle = i % 2 === 0 ? '#fef08a' : '#ffffff';
    ctx.globalAlpha = fade * (0.38 + 0.36 * Math.sin(prog * Math.PI));
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(a.x, ry, rx, Math.max(3, rx * 0.24), 0, 0, TAU);
    ctx.stroke();
  }

  // Live crackling golden-white plasma helixes hugging the beam boundary
  const frameSeed = Math.floor(time * 24) + a.id * 19;
  const segs = 12;
  ctx.globalAlpha = fade * 0.82;
  ctx.lineCap = 'round';
  for (let side = -1; side <= 1; side += 2) {
    ctx.strokeStyle = side < 0 ? '#fde047' : '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const py = botY - t * h;
      const wave = Math.sin(t * 18 - time * 32 + side * 1.4) * (halfW * 0.65);
      const jitter = (Math.sin(s * 91.3 + frameSeed * 17.1 + side * 5) * 0.5) * Math.max(3, halfW * 0.28);
      const px = a.x + side * halfW * 0.48 + wave * 0.55 + jitter;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // High-energy emitter crystal muzzle flare & anchor lens at wall crest
  const muzzleR = Math.max(18, w * 1.05);
  const g = ctx.createRadialGradient(a.x, botY, 2, a.x, botY, muzzleR);
  g.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
  g.addColorStop(0.38, 'rgba(253, 224, 71, 0.82)');
  g.addColorStop(0.72, 'rgba(245, 158, 11, 0.35)');
  g.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.globalAlpha = fade;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(a.x, botY, muzzleR, 0, TAU);
  ctx.fill();

  // Horizontal crystal emitter lens flare cross
  ctx.strokeStyle = '#fef9c3';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(a.x - muzzleR * 1.25, botY);
  ctx.lineTo(a.x + muzzleR * 1.25, botY);
  ctx.stroke();

  ctx.restore();
  ctx.restore();
}

function drawPulseWave(
  ctx: CanvasRenderingContext2D,
  a: Area,
  world: WorldReadonlyView,
  time: number,
): void {
  const isFinale = (a.flags & AFLAG_PULSE_WAVE_FINALE) !== 0;

  // Still queued behind prior slashes: invisible until launch or charge window starts
  if (a.auxTimer > 0) {
    if (!isFinale || a.tuneTime <= 0 || a.auxTimer > a.tuneTime) return;
    // Charged Finale wind-up visual along the wall!
    const W = world.layout.W;
    const cy = world.layout.WALL_Y - 10;
    const cx = W * 0.5;
    const charge = clamp(1 - a.auxTimer / Math.max(0.01, a.tuneTime), 0, 1);
    const ease = charge * charge;
    const span = W * (0.28 + 0.72 * charge);
    const pulse = 1 + Math.sin(time * 48) * 0.14;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Gathering wall-wide energy band
    const bandGrad = ctx.createLinearGradient(cx - span * 0.5, cy, cx + span * 0.5, cy);
    bandGrad.addColorStop(0, 'rgba(245, 158, 11, 0)');
    bandGrad.addColorStop(0.25, `rgba(251, 191, 36, ${0.35 + 0.55 * ease})`);
    bandGrad.addColorStop(0.5, `rgba(255, 255, 255, ${0.55 + 0.45 * ease})`);
    bandGrad.addColorStop(0.75, `rgba(251, 191, 36, ${0.35 + 0.55 * ease})`);
    bandGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.strokeStyle = bandGrad;
    ctx.lineWidth = (6 + 18 * ease) * pulse;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - span * 0.5, cy + 4);
    ctx.quadraticCurveTo(cx, cy - (10 + 26 * ease), cx + span * 0.5, cy + 4);
    ctx.stroke();

    // Central converging solar orb & imploding charge ring
    const orbR = (14 + 34 * ease) * pulse;
    const orbGrad = ctx.createRadialGradient(cx, cy - 10 * ease, 2, cx, cy - 10 * ease, orbR);
    orbGrad.addColorStop(0, '#ffffff');
    orbGrad.addColorStop(0.4, `rgba(254, 240, 138, ${0.7 + 0.3 * charge})`);
    orbGrad.addColorStop(0.75, `rgba(245, 158, 11, ${0.4 + 0.4 * charge})`);
    orbGrad.addColorStop(1, 'rgba(192, 132, 252, 0)');
    ctx.fillStyle = orbGrad;
    ctx.beginPath();
    ctx.arc(cx, cy - 10 * ease, orbR, 0, TAU);
    ctx.fill();

    // Imploding focus ring shrinking down onto the core
    const ringR = Math.max(8, (1 - charge) * 95 + 10);
    ctx.strokeStyle = `rgba(254, 249, 195, ${0.35 + 0.65 * charge})`;
    ctx.lineWidth = 2 + 2.5 * charge;
    ctx.beginPath();
    ctx.arc(cx, cy - 10 * ease, ringR, Math.PI, TAU);
    ctx.stroke();

    // Inward-streaming pixel charge particles
    for (let i = 0; i < 12; i++) {
      const ang = Math.PI + ((i + 0.5) / 12) * Math.PI;
      const dist = (1 - ((charge * 1.8 + i * 0.13) % 1)) * 120 + 12;
      const px = Math.round(cx + Math.cos(ang) * dist * 1.6);
      const py = Math.round(cy + Math.sin(ang) * dist * 0.75);
      const sz = i % 2 === 0 ? 4 : 3;
      ctx.fillStyle = i % 3 === 0 ? '#ffffff' : '#fde047';
      ctx.globalAlpha = 0.45 + 0.55 * charge;
      ctx.fillRect(px - 2, py - 2, sz, sz);
    }

    ctx.restore();
    return;
  }

  const W = world.layout.W;
  const halfH = Math.max(12, a.height * 0.5);
  const dirY = a.vy > 0 ? 1 : -1; // normally -1 (sweeping upward from wall to top!)
  const archDepth = Math.min(isFinale ? 48 : 30, halfH * (isFinale ? 1.45 : 1.25)) * dirY;
  const trailLen = Math.max(isFinale ? 95 : 42, a.height * (isFinale ? 2.6 : 1.85)) * -dirY;
  const frameSeed = Math.floor(time * 24) + a.id * 31;
  const tiltDir =
    (a.flags & AFLAG_PULSE_WAVE_TILT_L) !== 0
      ? -1
      : (a.flags & AFLAG_PULSE_WAVE_TILT_R) !== 0
        ? 1
        : 0;
  const tiltOffset = isFinale ? 0 : tiltDir * 24;

  const waveY = (x: number): number => {
    const nx = (x / Math.max(1, W)) * 2 - 1; // [-1, 1]
    // Graceful forward-bowed crescent blade arc (subtle sword-slash slant on rapid slashes)
    return a.y + (1 - nx * nx) * archDepth + nx * tiltOffset;
  };

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // 1. Sweeping luminous plasma wake behind the arched wave front
  const wakeGrad = ctx.createLinearGradient(0, a.y + archDepth, 0, a.y + trailLen);
  if (isFinale) {
    wakeGrad.addColorStop(0, 'rgba(255, 255, 255, 0.88)');
    wakeGrad.addColorStop(0.22, 'rgba(254, 240, 138, 0.72)');
    wakeGrad.addColorStop(0.55, 'rgba(245, 158, 11, 0.42)');
    wakeGrad.addColorStop(0.82, 'rgba(192, 132, 252, 0.18)');
    wakeGrad.addColorStop(1, 'rgba(192, 132, 252, 0)');
  } else {
    wakeGrad.addColorStop(0, 'rgba(254, 249, 195, 0.68)');
    wakeGrad.addColorStop(0.3, 'rgba(56, 189, 248, 0.42)');
    wakeGrad.addColorStop(0.7, 'rgba(245, 158, 11, 0.14)');
    wakeGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
  }
  ctx.fillStyle = wakeGrad;
  ctx.beginPath();
  ctx.moveTo(0, waveY(0));
  for (let i = 1; i <= 18; i++) {
    const px = (i / 18) * W;
    ctx.lineTo(px, waveY(px));
  }
  for (let i = 18; i >= 0; i--) {
    const px = (i / 18) * W;
    ctx.lineTo(px, waveY(px) + trailLen);
  }
  ctx.closePath();
  ctx.fill();

  // 2. Multi-layer glowing arched shockwave crest
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const strokeCrest = (offsetY: number, width: number, color: string): void => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let i = 0; i <= 20; i++) {
      const px = (i / 20) * W;
      const py = waveY(px) + offsetY;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  };

  if (isFinale) {
    // Charged Finale: violet-gold outer aura -> blazing amber -> solar yellow -> blinding white core
    strokeCrest(0, halfH * 1.7, 'rgba(192, 132, 252, 0.34)');
    strokeCrest(0, halfH * 1.25, 'rgba(245, 158, 11, 0.62)');
    strokeCrest(0, halfH * 0.72, '#fde047');
    strokeCrest(dirY * 2, Math.max(5, halfH * 0.36), '#ffffff');
  } else {
    // Rapid Crescent Sword Slash: razor cyan-gold plasma edge
    strokeCrest(0, halfH * 1.25, 'rgba(56, 189, 248, 0.38)');
    strokeCrest(0, halfH * 0.72, '#fbbf24');
    strokeCrest(0, halfH * 0.36, '#fef08a');
    strokeCrest(dirY * 1.5, Math.max(3, halfH * 0.18), '#ffffff');
  }

  // 3. Live crackling horizontal electric plasma arc racing along the wave front
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = isFinale ? 3 : 1.8;
  ctx.beginPath();
  for (let i = 0; i <= 24; i++) {
    const px = (i / 24) * W;
    const jitter = Math.sin(i * 43.7 + frameSeed * 19.3) * (halfH * (isFinale ? 0.5 : 0.38));
    const py = waveY(px) + jitter;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  // 4. Pixel energy shards & supersonic wake sparks streaming behind the wave
  const sparkCount = isFinale ? 22 : 12;
  for (let k = 0; k < sparkCount; k++) {
    const frac = (k + 0.5) / sparkCount;
    const px = Math.round(frac * W + Math.sin(time * 14 + k * 2.1) * 8);
    const lag = ((time * (isFinale ? 4.4 : 3.8) + k * 0.19 + a.id * 0.11) % 1 + 1) % 1;
    const py = Math.round(waveY(px) + trailLen * (0.1 + lag * 0.85));
    const sz = isFinale ? (k % 3 === 0 ? 6 : 4) : k % 3 === 0 ? 4 : 3;
    ctx.globalAlpha = (1 - lag) * 0.94;
    ctx.fillStyle =
      k % 3 === 0 ? '#ffffff' : isFinale ? (k % 2 === 0 ? '#fde047' : '#e879f9') : '#bae6fd';
    ctx.fillRect(px - Math.round(sz * 0.5), py - Math.round(sz * 0.5), sz, sz * 2);
  }

  // 5. Wall-edge plasma friction flares at left & right battlefield borders
  ctx.globalAlpha = 0.95;
  const flareR = isFinale ? 38 : 22;
  for (const edgeX of [4, W - 4]) {
    const ey = waveY(edgeX);
    const g = ctx.createRadialGradient(edgeX, ey, 2, edgeX, ey, flareR);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.42, isFinale ? 'rgba(253, 224, 71, 0.92)' : 'rgba(125, 211, 252, 0.82)');
    g.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(edgeX, ey, flareR, 0, TAU);
    ctx.fill();
  }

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
  const spawnK = clamp(a.age / 0.2, 0, 1);
  const fadeOut = clamp((a.duration - a.age) / 0.5, 0, 1);
  const alpha = spawnK * fadeOut;
  if (alpha <= 0.01) return;

  const r = a.r * (0.85 + 0.15 * spawnK);
  ctx.save();
  ctx.translate(Math.round(a.x), Math.round(a.y));
  ctx.globalAlpha = alpha;

  // Frozen crystalline vortex floor
  const grad = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
  grad.addColorStop(0, 'rgba(224, 242, 254, 0.36)');
  grad.addColorStop(0.55, 'rgba(56, 189, 248, 0.2)');
  grad.addColorStop(0.92, 'rgba(14, 165, 233, 0.24)');
  grad.addColorStop(1, 'rgba(2, 132, 199, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // Rotating 6-point crystalline frost sigil in the storm core
  const sigilRot = time * 1.15 + a.id;
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.65)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    const ang = sigilRot + (i * TAU) / 6;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const tipR = r * 0.58;
    const barbR = r * 0.36;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(ca * tipR, sa * tipR);
    ctx.moveTo(ca * barbR, sa * barbR);
    ctx.lineTo(Math.cos(ang + 0.35) * (barbR + 10), Math.sin(ang + 0.35) * (barbR + 10));
    ctx.moveTo(ca * barbR, sa * barbR);
    ctx.lineTo(Math.cos(ang - 0.35) * (barbR + 10), Math.sin(ang - 0.35) * (barbR + 10));
    ctx.stroke();
  }

  // Swirling multi-ring blizzard wind ribbons
  for (let i = 0; i < 6; i++) {
    const startA = time * (i % 2 === 0 ? 3.8 : -2.6) + (i * TAU) / 6 + a.id;
    const arcR = r * (0.42 + (i % 3) * 0.26);
    ctx.strokeStyle = i % 2 === 0 ? '#e0f2fe' : '#38bdf8';
    ctx.lineWidth = i % 2 === 0 ? 2.6 : 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, arcR, startA, startA + 1.05);
    ctx.stroke();
  }

  // Faceted diamond ice shards & snow crystals spiraling in the storm
  for (let i = 0; i < 10; i++) {
    const ang = -time * 3.1 + (i * TAU) / 10 + a.id;
    const dist = r * (0.24 + ((i * 29) % 68) / 100);
    const sx = Math.cos(ang) * dist;
    const sy = Math.sin(ang) * dist;
    const s = i % 3 === 0 ? 5.5 : 3.8;
    ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#bae6fd';
    ctx.beginPath();
    ctx.moveTo(sx, sy - s);
    ctx.lineTo(sx + s * 0.65, sy);
    ctx.lineTo(sx, sy + s);
    ctx.lineTo(sx - s * 0.65, sy);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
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
