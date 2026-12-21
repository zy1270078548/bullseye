import { TAU } from '../core/math';
import type { MonsterId } from '../sim/types';
import { drawCrown } from './doodle';
import { PALETTE } from './palette';

export type SpriteVisualState = 'normal' | 'elite' | 'enraged' | 'hurt' | 'frozen' | 'burning';

export interface CachedSprite {
  canvas: HTMLCanvasElement;
  logicalW: number;
  logicalH: number;
  anchorX: number;
  anchorY: number;
}

const BOIL_PHASES = [0.2, 2.3, 4.4] as const;

function blobPath(ctx: CanvasRenderingContext2D, r: number, ph: number): void {
  const n = 12;
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const rr = r * (1 + 0.06 * Math.sin(a * 3 + ph) + 0.03 * Math.sin(a * 5 + ph * 2));
    xs.push(Math.cos(a) * rr * 1.08);
    ys.push(Math.sin(a) * rr);
  }
  ctx.beginPath();
  ctx.moveTo((xs[n - 1]! + xs[0]!) * 0.5, (ys[n - 1]! + ys[0]!) * 0.5);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    ctx.quadraticCurveTo(xs[i]!, ys[i]!, (xs[i]! + xs[j]!) * 0.5, (ys[i]! + ys[j]!) * 0.5);
  }
  ctx.closePath();
}

function drawSlimeFace(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.fillStyle = PALETTE.ink;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineCap = 'round';
  const ey = -r * 0.12;
  const ex = r * 0.34;
  ctx.beginPath();
  ctx.arc(-ex, ey, Math.max(2, r * 0.11), 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(ex, ey, Math.max(2, r * 0.11), 0, TAU);
  ctx.fill();

  ctx.lineWidth = Math.max(2.2, r * 0.09);
  ctx.beginPath();
  ctx.moveTo(-ex - r * 0.2, ey - r * 0.28);
  ctx.lineTo(-ex + r * 0.12, ey - r * 0.14);
  ctx.moveTo(ex + r * 0.2, ey - r * 0.28);
  ctx.lineTo(ex - r * 0.12, ey - r * 0.14);
  ctx.stroke();

  ctx.lineWidth = Math.max(2.1, r * 0.085);
  const my = r * 0.36;
  const mw = r * 0.42;
  ctx.beginPath();
  ctx.moveTo(-mw, my);
  ctx.lineTo(-mw * 0.5, my - r * 0.14);
  ctx.lineTo(0, my);
  ctx.lineTo(mw * 0.5, my - r * 0.14);
  ctx.lineTo(mw, my);
  ctx.stroke();
}

function resolveBodyFill(defId: MonsterId, state: SpriteVisualState): string {
  if (state === 'hurt') {
    return defId === 'red' || defId === 'slime_king' || defId === 'demon_slime'
      ? '#ff2f22'
      : '#ff5a4f';
  }
  if (state === 'frozen') return '#bfe3f7';
  if (state === 'elite') return '#fff3c4';
  if (state === 'enraged') return '#ffddd8';
  if (defId === 'slime_king' || defId === 'slime_prince') return '#ef5a4f';
  if (defId === 'demon_slime') return '#d94848';
  if (defId === 'water_lord' || defId === 'waterdrop') return '#d8f0ff';
  if (defId === 'ice_knight') return '#e3f4ff';
  if (defId === 'golem' || defId === 'earth_lord' || defId === 'pebble') return '#e0ddd6';
  return PALETTE.white;
}

/**
 * Offscreen sprite cache for all 13 monsters, summons, and 6 Bosses (3 boil frames x states @ DPR).
 */
const MAX_CACHED_SPRITES = 128;

export class SpriteCache {
  private readonly cache = new Map<string, CachedSprite>();
  private dpr = 1;

  setDpr(dpr: number): void {
    const quantized = Math.round(dpr * 4) / 4;
    if (this.dpr !== quantized) {
      this.dpr = quantized;
      this.clear();
    }
  }

  getMonsterSprite(
    defId: MonsterId,
    radius: number,
    state: SpriteVisualState,
    frame: number,
    withCrown: boolean,
  ): CachedSprite {
    const f = ((frame % 3) + 3) % 3;
    const rKey = Math.round(radius);
    const key = `${defId}:${rKey}:${state}:${f}:${withCrown ? 1 : 0}`;
    const existing = this.cache.get(key);
    if (existing) {
      // Refresh LRU position
      this.cache.delete(key);
      this.cache.set(key, existing);
      return existing;
    }

    if (this.cache.size >= MAX_CACHED_SPRITES) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) {
        const evicted = this.cache.get(oldest);
        if (evicted) {
          evicted.canvas.width = 0;
          evicted.canvas.height = 0;
        }
        this.cache.delete(oldest);
      }
    }

    const sprite = this.buildMonsterSprite(defId, rKey, state, f, withCrown);
    this.cache.set(key, sprite);
    return sprite;
  }

  clear(): void {
    for (const sp of this.cache.values()) {
      sp.canvas.width = 0;
      sp.canvas.height = 0;
    }
    this.cache.clear();
  }

  private buildMonsterSprite(
    defId: MonsterId,
    r: number,
    state: SpriteVisualState,
    frame: number,
    withCrown: boolean,
  ): CachedSprite {
    const isWinged = defId === 'bat' || defId === 'drake';
    const padX = isWinged ? Math.ceil(r * 2.45) : Math.ceil(r * 1.55);
    const padTop = withCrown ? Math.ceil(r * 1.8) : Math.ceil(r * 1.5);
    const padBot = Math.ceil(r * 1.4);

    const logicalW = padX * 2;
    const logicalH = padTop + padBot;
    const anchorX = padX;
    const anchorY = padTop;

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(logicalW * this.dpr));
    canvas.height = Math.max(1, Math.ceil(logicalH * this.dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return { canvas, logicalW, logicalH, anchorX, anchorY };

    ctx.scale(this.dpr, this.dpr);
    ctx.translate(anchorX, anchorY);

    if (defId === 'bat') {
      this.drawBat(ctx, r, state, frame);
    } else if (defId === 'drake') {
      this.drawDrake(ctx, r, state, frame);
    } else if (defId === 'archer') {
      this.drawArcher(ctx, r, state);
    } else if (defId === 'bomber') {
      this.drawBomber(ctx, r, state, frame);
    } else if (defId === 'ghost') {
      this.drawGhost(ctx, r, state, frame);
    } else if (defId === 'golem' || defId === 'earth_lord' || defId === 'pebble') {
      this.drawGolem(ctx, defId, r, state, frame);
    } else if (defId === 'water_lord' || defId === 'waterdrop') {
      this.drawWater(ctx, defId, r, state, frame);
    } else if (defId === 'storm_lord') {
      this.drawStormLord(ctx, r, state, frame);
    } else if (defId === 'ice_knight') {
      this.drawIceKnight(ctx, r, state);
    } else {
      this.drawSlimeVariant(ctx, defId, r, state, frame, withCrown);
    }

    if (withCrown && defId !== 'slime_king' && defId !== 'slime_prince') {
      drawCrown(ctx, 0, -r * 1.1, Math.min(26, r * 0.48), PALETTE.gold);
    }

    if (state === 'frozen') {
      ctx.fillStyle = PALETTE.ice;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2.2;
      ctx.lineJoin = 'round';
      for (const dx of [-r * 0.56, r * 0.42]) {
        ctx.beginPath();
        ctx.moveTo(dx, -r * 0.52);
        ctx.lineTo(dx + 6, -r * 0.95);
        ctx.lineTo(dx + 12, -r * 0.52);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    return { canvas, logicalW, logicalH, anchorX, anchorY };
  }

  private drawSlimeVariant(
    ctx: CanvasRenderingContext2D,
    defId: MonsterId,
    r: number,
    state: SpriteVisualState,
    frame: number,
    withCrown: boolean,
  ): void {
    const ph = BOIL_PHASES[frame]!;
    const fill = resolveBodyFill(defId, state);

    // Boss cape (Slime King / Demon Slime)
    if (defId === 'slime_king' || defId === 'demon_slime') {
      ctx.fillStyle = defId === 'demon_slime' ? '#333' : PALETTE.hurt;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = Math.max(3, r * 0.08);
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * 0.72, -r * 0.2);
      ctx.lineTo(-r * 1.24, r * 0.85);
      ctx.lineTo(r * 1.24, r * 0.85);
      ctx.lineTo(r * 0.72, -r * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    blobPath(ctx, r, ph);
    ctx.fillStyle = fill;
    ctx.fill();

    if ((defId === 'red' || defId === 'demon_slime') && state === 'enraged') {
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = 'rgba(224,49,39,0.55)';
      ctx.lineWidth = 2.4;
      for (let d = -r * 2; d <= r * 2; d += 9) {
        ctx.beginPath();
        ctx.moveTo(d, -r * 1.2);
        ctx.lineTo(d - r * 0.9, r * 1.2);
        ctx.stroke();
      }
      ctx.restore();
      blobPath(ctx, r, ph);
    }

    if (state === 'burning') {
      ctx.strokeStyle = PALETTE.fire;
      ctx.lineWidth = Math.max(5.5, r * 0.22);
      ctx.stroke();
    }

    ctx.lineWidth = Math.max(3, Math.min(5.5, r * 0.13));
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Splitter dashed center line
    if (defId === 'splitter') {
      ctx.save();
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.95);
      ctx.lineTo(0, r * 0.95);
      ctx.stroke();
      ctx.restore();
    }

    // Horns (red slime & demon slime)
    if (defId === 'red' || defId === 'demon_slime') {
      ctx.fillStyle = defId === 'demon_slime' ? PALETTE.ink : PALETTE.white;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2.8;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(s * r * 0.35, -r * 0.78);
        ctx.lineTo(s * r * 0.65, -r * 1.26);
        ctx.lineTo(s * r * 0.75, -r * 0.66);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // Iron pot helmet on Armor Slime
    if (defId === 'armor') {
      ctx.fillStyle = '#cfcfcb';
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -r * 0.25, r * 1.02, Math.PI, TAU);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Diagonal metallic sheen lines
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.5, -r * 0.85);
      ctx.lineTo(-r * 0.2, -r * 0.45);
      ctx.moveTo(-r * 0.3, -r * 0.92);
      ctx.lineTo(0, -r * 0.52);
      ctx.stroke();
    }

    // Shaman feather headdress + bone staff
    if (defId === 'shaman') {
      ctx.strokeStyle = PALETTE.ink;
      ctx.fillStyle = PALETTE.poison;
      ctx.lineWidth = 2.2;
      for (const off of [-0.35, 0, 0.35]) {
        ctx.beginPath();
        ctx.ellipse(off * r, -r * 1.05, r * 0.14, r * 0.34, off * 0.5, 0, TAU);
        ctx.fill();
        ctx.stroke();
      }
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(r * 0.95, r * 0.6);
      ctx.lineTo(r * 1.1, -r * 0.85);
      ctx.stroke();
      ctx.fillStyle = PALETTE.poison;
      ctx.beginPath();
      ctx.arc(r * 1.1, -r * 0.95, 5, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }

    // Horn Goblin pointed ears + brass horn
    if (defId === 'horn') {
      ctx.fillStyle = PALETTE.white;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2.5;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(s * r * 0.85, -r * 0.25);
        ctx.lineTo(s * r * 1.38, -r * 0.55);
        ctx.lineTo(s * r * 0.92, r * 0.1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = PALETTE.gold;
      ctx.beginPath();
      ctx.moveTo(r * 0.25, r * 0.3);
      ctx.lineTo(r * 1.22, r * 0.05);
      ctx.lineTo(r * 1.22, r * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    drawSlimeFace(ctx, r);

    if (withCrown || defId === 'slime_king' || defId === 'slime_prince') {
      drawCrown(ctx, 0, -r * 1.05, r * 0.48, PALETTE.gold);
    }
  }

  private drawBat(
    ctx: CanvasRenderingContext2D,
    r: number,
    state: SpriteVisualState,
    frame: number,
  ): void {
    const flap = frame === 0 ? -0.7 : frame === 1 ? 0.15 : 0.85;
    const bodyFill =
      state === 'frozen'
        ? '#bfe3f7'
        : state === 'hurt'
          ? '#ff5a4f'
          : state === 'elite'
            ? '#fff3c4'
            : PALETTE.ink;
    const wingFill = state === 'frozen' ? '#bfe3f7' : state === 'hurt' ? '#ff5a4f' : PALETTE.white;

    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.8;
    ctx.lineJoin = 'round';
    ctx.fillStyle = wingFill;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * r * 0.38, -r * 0.1);
      ctx.quadraticCurveTo(
        s * r * 1.6,
        -r * 0.9 - flap * r * 0.55,
        s * r * 2.05,
        -r * 0.1 - flap * r * 0.25,
      );
      ctx.quadraticCurveTo(s * r * 1.5, r * 0.1, s * r * 1.3, r * 0.48);
      ctx.quadraticCurveTo(s * r * 0.9, r * 0.14, s * r * 0.38, r * 0.28);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = bodyFill;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.68, 0, TAU);
    ctx.fill();
    ctx.stroke();

    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * r * 0.48, -r * 0.42);
      ctx.lineTo(s * r * 0.55, -r * 1.02);
      ctx.lineTo(s * r * 0.12, -r * 0.58);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = state === 'normal' || state === 'burning' ? PALETTE.white : PALETTE.ink;
    ctx.beginPath();
    ctx.arc(-r * 0.24, -r * 0.05, r * 0.12, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(r * 0.24, -r * 0.05, r * 0.12, 0, TAU);
    ctx.fill();
  }

  private drawDrake(
    ctx: CanvasRenderingContext2D,
    r: number,
    state: SpriteVisualState,
    frame: number,
  ): void {
    const flap = frame === 0 ? -0.55 : frame === 1 ? 0.1 : 0.7;
    const fill = state === 'hurt' ? '#ff5a4f' : '#d8f1ff';
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.fillStyle = fill;

    // Dragon wings
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * r * 0.4, -r * 0.1);
      ctx.lineTo(s * r * 1.9, -r * 0.9 - flap * r * 0.45);
      ctx.lineTo(s * r * 1.55, r * 0.4);
      ctx.lineTo(s * r * 0.4, r * 0.25);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Dragon body + snout
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.7, r * 0.95, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Horns + fierce eyes
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * r * 0.28, -r * 0.8);
      ctx.lineTo(s * r * 0.52, -r * 1.32);
      ctx.lineTo(s * r * 0.55, -r * 0.65);
      ctx.closePath();
      ctx.fillStyle = PALETTE.ice;
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = PALETTE.ink;
    ctx.beginPath();
    ctx.arc(-r * 0.24, r * 0.15, r * 0.11, 0, TAU);
    ctx.arc(r * 0.24, r * 0.15, r * 0.11, 0, TAU);
    ctx.fill();
  }

  private drawArcher(ctx: CanvasRenderingContext2D, r: number, state: SpriteVisualState): void {
    const fill = resolveBodyFill('archer', state);
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Stick skeleton body
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.1);
    ctx.lineTo(0, r * 0.72);
    ctx.moveTo(-r * 0.5, r * 0.2);
    ctx.lineTo(r * 0.6, r * 0.2);
    ctx.moveTo(0, r * 0.72);
    ctx.lineTo(-r * 0.35, r * 1.05);
    ctx.moveTo(0, r * 0.72);
    ctx.lineTo(r * 0.35, r * 1.05);
    ctx.stroke();

    // Skull head
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(0, -r * 0.45, r * 0.56, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PALETTE.ink;
    ctx.beginPath();
    ctx.arc(-r * 0.19, -r * 0.48, r * 0.12, 0, TAU);
    ctx.arc(r * 0.19, -r * 0.48, r * 0.12, 0, TAU);
    ctx.fill();

    // Bow on right side
    ctx.beginPath();
    ctx.arc(r * 0.55, r * 0.2, r * 0.55, -Math.PI * 0.4, Math.PI * 0.4);
    ctx.stroke();
  }

  private drawBomber(
    ctx: CanvasRenderingContext2D,
    r: number,
    state: SpriteVisualState,
    frame: number,
  ): void {
    const fill = state === 'hurt' ? '#ff5a4f' : state === 'frozen' ? '#bfe3f7' : '#2c2c2c';
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';

    // 6 insect legs
    for (const s of [-1, 1]) {
      for (const oy of [-0.35, 0.05, 0.45]) {
        ctx.beginPath();
        ctx.moveTo(s * r * 0.7, oy * r);
        ctx.lineTo(s * r * 1.3, (oy + 0.15) * r);
        ctx.stroke();
      }
    }

    // Round bomb body
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.9, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Angry white eyes
    ctx.fillStyle = PALETTE.white;
    ctx.beginPath();
    ctx.arc(-r * 0.28, r * 0.05, r * 0.16, 0, TAU);
    ctx.arc(r * 0.28, r * 0.05, r * 0.16, 0, TAU);
    ctx.fill();

    // Lit fuse spark
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.9);
    ctx.quadraticCurveTo(r * 0.35, -r * 1.4, r * 0.6, -r * 1.2);
    ctx.stroke();
    ctx.fillStyle = frame % 2 === 0 ? PALETTE.fire : PALETTE.gold;
    ctx.beginPath();
    ctx.arc(r * 0.65, -r * 1.2, 4.5, 0, TAU);
    ctx.fill();
  }

  private drawGhost(
    ctx: CanvasRenderingContext2D,
    r: number,
    state: SpriteVisualState,
    frame: number,
  ): void {
    const fill = resolveBodyFill('ghost', state);
    const wob = (frame - 1) * 2;
    ctx.fillStyle = fill;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.8;
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.arc(0, -r * 0.15, r * 0.85, Math.PI, TAU);
    ctx.lineTo(r * 0.85, r * 0.85);
    ctx.quadraticCurveTo(r * 0.45, r * 0.55 + wob, 0, r * 0.88);
    ctx.quadraticCurveTo(-r * 0.45, r * 0.55 - wob, -r * 0.85, r * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = PALETTE.ink;
    ctx.beginPath();
    ctx.ellipse(-r * 0.28, -r * 0.15, r * 0.12, r * 0.18, 0, 0, TAU);
    ctx.ellipse(r * 0.28, -r * 0.15, r * 0.12, r * 0.18, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, r * 0.22, r * 0.15, 0, TAU);
    ctx.fill();
  }

  private drawGolem(
    ctx: CanvasRenderingContext2D,
    defId: MonsterId,
    r: number,
    state: SpriteVisualState,
    frame: number,
  ): void {
    const fill = resolveBodyFill(defId, state);
    const j = (frame - 1) * 1.4;
    ctx.fillStyle = fill;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = Math.max(3.2, r * 0.08);
    ctx.lineJoin = 'round';

    // Craggy boulder polygon
    ctx.beginPath();
    ctx.moveTo(-r * 0.65 + j, -r * 0.85);
    ctx.lineTo(r * 0.55, -r * 0.92);
    ctx.lineTo(r * 1.05, -r * 0.2);
    ctx.lineTo(r * 0.85, r * 0.82);
    ctx.lineTo(-r * 0.8, r * 0.88);
    ctx.lineTo(-r * 1.05, -r * 0.15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Stone crack lines
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-r * 0.45, -r * 0.8);
    ctx.lineTo(-r * 0.15, -r * 0.35);
    ctx.lineTo(-r * 0.35, 0);
    ctx.stroke();

    // Glowing magma eyes for Earth Lord, dark eyes for Golem/Pebble
    ctx.fillStyle = defId === 'earth_lord' ? PALETTE.fire : PALETTE.ink;
    ctx.beginPath();
    ctx.arc(-r * 0.3, -r * 0.1, r * 0.13, 0, TAU);
    ctx.arc(r * 0.3, -r * 0.1, r * 0.13, 0, TAU);
    ctx.fill();
    if (defId === 'earth_lord') {
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  private drawWater(
    ctx: CanvasRenderingContext2D,
    defId: MonsterId,
    r: number,
    state: SpriteVisualState,
    frame: number,
  ): void {
    const fill = resolveBodyFill(defId, state);
    const wob = (frame - 1) * 2;
    ctx.fillStyle = fill;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = Math.max(2.8, r * 0.08);
    ctx.lineJoin = 'round';

    // Teardrop silhouette
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.12);
    ctx.bezierCurveTo(r * 0.95, -r * 0.2, r * 1.05 + wob, r * 0.9, 0, r * 0.95);
    ctx.bezierCurveTo(-r * 1.05 - wob, r * 0.9, -r * 0.95, -r * 0.2, 0, -r * 1.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    drawSlimeFace(ctx, r * 0.8);
  }

  private drawStormLord(
    ctx: CanvasRenderingContext2D,
    r: number,
    state: SpriteVisualState,
    frame: number,
  ): void {
    const fill = state === 'hurt' ? '#ff5a4f' : '#eef1f4';
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3.5;
    ctx.fillStyle = fill;

    // Swirling vortex body
    for (let i = 0; i < 4; i++) {
      const yy = -r * 0.65 + i * r * 0.46;
      const rx = r * (1.05 - i * 0.18);
      const off = ((i + frame) % 3 - 1) * 4;
      ctx.beginPath();
      ctx.ellipse(off, yy, rx, r * 0.28, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }

    // Piercing glowing eyes
    ctx.fillStyle = PALETTE.volt;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(-r * 0.3, -r * 0.45, r * 0.13, 0, TAU);
    ctx.arc(r * 0.3, -r * 0.45, r * 0.13, 0, TAU);
    ctx.fill();
    ctx.stroke();
  }

  private drawIceKnight(ctx: CanvasRenderingContext2D, r: number, state: SpriteVisualState): void {
    const fill = resolveBodyFill('ice_knight', state);
    ctx.fillStyle = fill;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3.2;
    ctx.lineJoin = 'round';

    // Crystalline armored diamond torso
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.08);
    ctx.lineTo(r * 0.88, -r * 0.25);
    ctx.lineTo(r * 0.62, r * 0.92);
    ctx.lineTo(-r * 0.62, r * 0.92);
    ctx.lineTo(-r * 0.88, -r * 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Ice lance on right
    ctx.fillStyle = PALETTE.ice;
    ctx.beginPath();
    ctx.moveTo(r * 1.1, -r * 1.2);
    ctx.lineTo(r * 1.28, r * 0.85);
    ctx.lineTo(r * 0.92, r * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Visor slit
    ctx.fillStyle = PALETTE.ink;
    ctx.fillRect(-r * 0.42, -r * 0.32, r * 0.84, r * 0.18);
  }
}

const portraitCache = new Map<string, string>();
let portraitSprites: SpriteCache | null = null;

/**
 * Generates and caches a crisp doodle PNG data URL for StageSelect and Codex UI portraits.
 */
export function getMonsterPortraitUrl(defId: MonsterId, isBoss = false): string {
  const key = `${defId}:${isBoss ? 1 : 0}`;
  const hit = portraitCache.get(key);
  if (hit) return hit;

  if (!portraitSprites) {
    portraitSprites = new SpriteCache();
    portraitSprites.setDpr(2);
  }
  const r = isBoss ? 26 : 22;
  const sp = portraitSprites.getMonsterSprite(defId, r, 'normal', 0, isBoss);
  const url = sp.canvas.toDataURL();
  portraitSprites.clear(); // Release offscreen canvas GPU memory immediately after encoding PNG
  portraitCache.set(key, url);
  return url;
}
