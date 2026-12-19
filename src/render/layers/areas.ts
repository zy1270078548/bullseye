import { clamp, TAU } from '../../core/math';
import type { Area, WorldReadonlyView } from '../../sim/types';
import { drawStarSmall } from '../doodle';
import { PALETTE } from '../palette';
import type { FxLayer } from './fx';

/**
 * Renders ground-level persistent/warning areas (Layer 3):
 * electric fields, thunder pre-flash, nova rings, fire zones, meteor warnings, tornado base shadows.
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
  fx: FxLayer,
  time: number,
): void {
  const areas = world.areas;
  for (let i = 0; i < areas.length; i++) {
    const a = areas[i]!;
    if (!a.alive) continue;

    if (a.kind === 'chain_arc') {
      drawChainArc(ctx, a, fx);
    } else if (a.kind === 'lightning_orb') {
      drawLightningOrb(ctx, a, time);
    } else if (a.kind === 'tornado') {
      drawTornadoFunnel(ctx, a, time);
    } else if (a.kind === 'pulse_beam') {
      drawPulseBeam(ctx, a, world);
    } else if (a.kind === 'pulse_wave') {
      drawPulseWave(ctx, a, world);
    } else if (a.kind === 'focus_beam') {
      drawFocusBeam(ctx, a, world, time);
    } else if (a.kind === 'meteor_fall') {
      drawFallingMeteor(ctx, a);
    }
  }
}

function drawThunderPreFlash(ctx: CanvasRenderingContext2D, a: Area): void {
  const k = clamp(a.age / Math.max(0.01, a.duration), 0, 1);
  ctx.save();
  ctx.strokeStyle = PALETTE.volt;
  ctx.lineWidth = 3;
  ctx.globalAlpha = 0.5 + 0.5 * k;
  ctx.beginPath();
  ctx.arc(a.x, a.y, 26 * (1 - k * 0.5), 0, TAU);
  ctx.stroke();
  ctx.restore();
}

function drawElectricField(ctx: CanvasRenderingContext2D, a: Area, time: number): void {
  const fade = Math.min(1, (a.duration - a.age) / 0.4);
  ctx.save();
  ctx.globalAlpha = clamp(fade, 0, 1) * 0.8;
  ctx.fillStyle = 'rgba(255,216,59,0.16)';
  ctx.beginPath();
  ctx.arc(a.x, a.y, a.r, 0, TAU);
  ctx.fill();

  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.4;
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.arc(a.x, a.y, a.r, time * 2, time * 2 + TAU);
  ctx.stroke();
  ctx.setLineDash([]);

  // Small crackling arcs inside field
  ctx.strokeStyle = PALETTE.volt;
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const ang = time * 4 + (i * TAU) / 3;
    const rx = a.x + Math.cos(ang) * a.r * 0.55;
    const ry = a.y + Math.sin(ang) * a.r * 0.55;
    ctx.beginPath();
    ctx.moveTo(rx - 6, ry - 4);
    ctx.lineTo(rx, ry + 3);
    ctx.lineTo(rx + 6, ry - 3);
    ctx.stroke();
  }
  ctx.restore();
}

function drawChainArc(ctx: CanvasRenderingContext2D, a: Area, fx: FxLayer): void {
  const fade = 1 - clamp((a.age - 0.14) / Math.max(0.05, a.duration - 0.14), 0, 1);
  for (let i = 0; i < a.segments.length; i++) {
    const seg = a.segments[i]!;
    if (a.age < seg.revealAt) continue;
    fx.drawJaggedBolt(ctx, seg.x1, seg.y1, seg.x2, seg.y2, fade, a.evolved ? 0.95 : 0.78);
    drawStarSmall(ctx, seg.x2, seg.y2, 5.5, PALETTE.volt);
  }
}

function drawLightningOrb(ctx: CanvasRenderingContext2D, a: Area, time: number): void {
  const fade = Math.min(1, (a.duration - a.age) / 0.35);
  ctx.save();
  ctx.globalAlpha = clamp(fade, 0, 1);
  ctx.translate(a.x, a.y);

  ctx.fillStyle = PALETTE.volt;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.arc(0, 0, 14 + Math.sin(time * 18) * 2, 0, TAU);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = PALETTE.white;
  ctx.beginPath();
  ctx.arc(0, 0, 6.5, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawNovaRing(ctx: CanvasRenderingContext2D, a: Area): void {
  const k = clamp(a.age / Math.max(0.01, a.duration), 0, 1);
  const curR = a.r * k;
  ctx.save();
  ctx.globalAlpha = 0.92 * (1 - k * 0.35);

  const passes: ReadonlyArray<readonly [number, string]> = [
    [7, PALETTE.ink],
    [3.5, PALETTE.ice],
    [1.6, PALETTE.white],
  ];
  for (let p = 0; p < passes.length; p++) {
    ctx.lineWidth = passes[p]![0];
    ctx.strokeStyle = passes[p]![1];
    ctx.beginPath();
    ctx.ellipse(a.x, a.y, curR, curR * 0.75, 0, 0, TAU);
    ctx.stroke();
  }

  // Ice spikes around perimeter
  ctx.fillStyle = '#bfe3f7';
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  for (let i = 0; i < 10; i++) {
    const ang = (i / 10) * TAU + 0.25;
    const px = a.x + Math.cos(ang) * curR;
    const py = a.y + Math.sin(ang) * curR * 0.75;
    ctx.beginPath();
    ctx.moveTo(px, py - 9);
    ctx.lineTo(px + 4, py + 2);
    ctx.lineTo(px - 4, py + 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawTornadoShadow(ctx: CanvasRenderingContext2D, a: Area): void {
  const fade = Math.min(1, a.age / 0.25) * Math.min(1, (a.duration - a.age) / 0.3);
  ctx.save();
  ctx.globalAlpha = clamp(fade, 0, 1) * 0.22;
  ctx.fillStyle = PALETTE.ink;
  ctx.beginPath();
  ctx.ellipse(a.x, a.y + 12, a.r * 1.05, a.r * 0.35, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawTornadoFunnel(ctx: CanvasRenderingContext2D, a: Area, time: number): void {
  const fade = Math.min(1, a.age / 0.25) * Math.min(1, (a.duration - a.age) / 0.3);
  ctx.save();
  ctx.translate(a.x, a.y);
  ctx.globalAlpha = clamp(fade, 0, 1) * 0.92;
  ctx.lineCap = 'round';

  const rings = 5;
  for (let i = 0; i < rings; i++) {
    const frac = i / (rings - 1);
    const ry = 10 - frac * 54 * (a.r / 46);
    const rx = a.r * (0.35 + frac * 0.85);
    const wob = Math.sin(time * 12 + i * 1.4 + a.id) * 6;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 4.5 - frac * 1.2;
    ctx.beginPath();
    ctx.ellipse(wob, ry, rx, rx * 0.26, 0, 0, TAU);
    ctx.stroke();

    ctx.strokeStyle = a.evolved ? PALETTE.gold : PALETTE.white;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
}

function drawFireZone(ctx: CanvasRenderingContext2D, a: Area, time: number): void {
  const fade = Math.min(1, (a.duration - a.age) / 0.5);
  ctx.save();
  ctx.globalAlpha = clamp(fade, 0, 1) * 0.78;
  ctx.fillStyle = 'rgba(255,138,61,0.28)';
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(a.x, a.y, a.r, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Doodle flames flickering inside fire zone
  ctx.fillStyle = PALETTE.fire;
  ctx.lineWidth = 1.8;
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * TAU + a.id;
    const distR = a.r * (i % 2 === 0 ? 0.5 : 0.25);
    const fx = a.x + Math.cos(ang) * distR;
    const fy = a.y + Math.sin(ang) * distR + Math.sin(time * 14 + i) * 2;
    ctx.beginPath();
    ctx.moveTo(fx, fy + 4);
    ctx.quadraticCurveTo(fx + 6, fy - 5, fx, fy - 12);
    ctx.quadraticCurveTo(fx - 6, fy - 5, fx, fy + 4);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawMeteorWarning(ctx: CanvasRenderingContext2D, a: Area): void {
  const k = clamp(a.age / Math.max(0.01, a.duration), 0, 1);
  ctx.save();
  ctx.strokeStyle = PALETTE.hurt;
  ctx.lineWidth = 2.6;
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.arc(a.x, a.y, a.r, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);

  // Shrinking inner indicator ring
  ctx.fillStyle = 'rgba(224,49,39,0.14)';
  ctx.beginPath();
  ctx.arc(a.x, a.y, a.r * (1 - k * 0.75), 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawFallingMeteor(ctx: CanvasRenderingContext2D, a: Area): void {
  const k = clamp(a.age / Math.max(0.01, a.duration), 0, 1);
  if (k < 0.15) return;
  const fall = (k - 0.15) / 0.85;
  const mx = a.x + (1 - fall) * 140;
  const my = a.y - (1 - fall) * 320;
  const mr = Math.max(12, a.r * 0.3);

  ctx.save();
  // Speed lines
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.5;
  for (const off of [-10, 0, 10]) {
    ctx.beginPath();
    ctx.moveTo(mx + off, my - off * 0.5);
    ctx.lineTo(mx + 42 + off, my - 92 - off * 0.5);
    ctx.stroke();
  }

  ctx.fillStyle = a.element === 'fire' ? PALETTE.fire : '#d8d8d4';
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(mx, my, mr, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawPulseBeam(ctx: CanvasRenderingContext2D, a: Area, world: WorldReadonlyView): void {
  const fade = Math.min(1, (a.duration - a.age) / 0.15);
  const topY = world.layout.SPAWN_Y - 20;
  const botY = world.layout.WALL_Y;
  const halfW = a.width * 0.5;

  ctx.save();
  ctx.globalAlpha = clamp(fade, 0, 1) * 0.92;
  ctx.fillStyle = PALETTE.white;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 3.5;
  ctx.fillRect(a.x - halfW, topY, a.width, botY - topY);
  ctx.strokeRect(a.x - halfW, topY, a.width, botY - topY);

  // Inner golden pulse shimmer
  ctx.fillStyle = 'rgba(255,224,102,0.45)';
  ctx.fillRect(a.x - halfW * 0.45, topY, a.width * 0.45, botY - topY);
  ctx.restore();
}

function drawPulseWave(ctx: CanvasRenderingContext2D, a: Area, world: WorldReadonlyView): void {
  const halfH = a.height * 0.5;
  ctx.save();
  ctx.fillStyle = PALETTE.white;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 3.5;
  ctx.fillRect(0, a.y - halfH, world.layout.W, a.height);
  ctx.strokeRect(0, a.y - halfH, world.layout.W, a.height);

  ctx.fillStyle = 'rgba(255,224,102,0.55)';
  ctx.fillRect(0, a.y - halfH * 0.35, world.layout.W, a.height * 0.35);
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
  const pulse = 1 + Math.sin(time * 36) * 0.15;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 13 * pulse;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(tx, ty);
  ctx.stroke();

  ctx.strokeStyle = PALETTE.gold;
  ctx.lineWidth = 7.5 * pulse;
  ctx.stroke();

  ctx.strokeStyle = PALETTE.white;
  ctx.lineWidth = 3.5 * pulse;
  ctx.stroke();

  // Impact glow spot on target
  ctx.fillStyle = PALETTE.gold;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(tx, ty, 13 * pulse, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawFrostStorm(ctx: CanvasRenderingContext2D, a: Area, time: number): void {
  const fade = Math.min(1, (a.duration - a.age) / 0.5);
  ctx.save();
  ctx.globalAlpha = clamp(fade, 0, 1) * 0.8;
  ctx.fillStyle = 'rgba(143,208,245,0.28)';
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(a.x, a.y, a.r, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Rotating blizzard arcs + frost crystals
  ctx.strokeStyle = PALETTE.ice;
  ctx.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    const startA = time * 3.2 + (i * TAU) / 4;
    ctx.beginPath();
    ctx.arc(a.x, a.y, a.r * (0.45 + (i % 2) * 0.3), startA, startA + 1.1);
    ctx.stroke();
  }
  for (let i = 0; i < 6; i++) {
    const ang = -time * 2.1 + (i * TAU) / 6;
    const dist = a.r * (0.3 + ((i * 23) % 55) / 100);
    drawStarSmall(ctx, a.x + Math.cos(ang) * dist, a.y + Math.sin(ang) * dist, 5, PALETTE.white);
  }
  ctx.restore();
}
