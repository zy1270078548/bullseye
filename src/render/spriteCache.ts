import type { MonsterId } from '../sim/types';
import { PALETTE } from './palette';
import { getLoadedMonsterImage, MONSTER_SPRITE_URLS } from './spriteAssets';

export type SpriteVisualState = 'normal' | 'elite' | 'enraged' | 'hurt' | 'frozen' | 'burning';

export interface CachedSprite {
  canvas: HTMLCanvasElement;
  logicalW: number;
  logicalH: number;
  anchorX: number;
  anchorY: number;
}

const OUTLINE_DARK = '#090d16';

/**
 * Tiny integer pixel-art canvas buffer used to craft crisp retro-modern sprites
 * with automatic 4-neighbor pixel outlines and zero subpixel blurring.
 */
class PixelGrid {
  readonly w: number;
  readonly h: number;
  readonly cx: number;
  readonly cy: number;
  private readonly cells: Array<string | null>;

  constructor(w: number, h: number, cx = Math.floor(w / 2), cy = Math.floor(h / 2)) {
    this.w = w;
    this.h = h;
    this.cx = cx;
    this.cy = cy;
    this.cells = new Array<string | null>(w * h).fill(null);
  }

  set(dx: number, dy: number, color: string): void {
    const x = Math.round(this.cx + dx);
    const y = Math.round(this.cy + dy);
    if (x < 0 || x >= this.w || y < 0 || y >= this.h) return;
    this.cells[y * this.w + x] = color;
  }

  get(x: number, y: number): string | null {
    if (x < 0 || x >= this.w || y < 0 || y >= this.h) return null;
    return this.cells[y * this.w + x] ?? null;
  }

  rect(dx: number, dy: number, rw: number, rh: number, color: string): void {
    const x0 = Math.round(this.cx + dx);
    const y0 = Math.round(this.cy + dy);
    for (let y = y0; y < y0 + rh; y++) {
      if (y < 0 || y >= this.h) continue;
      for (let x = x0; x < x0 + rw; x++) {
        if (x < 0 || x >= this.w) continue;
        this.cells[y * this.w + x] = color;
      }
    }
  }

  disc(dcx: number, dcy: number, rx: number, ry: number, color: string): void {
    const x0 = Math.floor(this.cx + dcx - rx - 1);
    const x1 = Math.ceil(this.cx + dcx + rx + 1);
    const y0 = Math.floor(this.cy + dcy - ry - 1);
    const y1 = Math.ceil(this.cy + dcy + ry + 1);
    const invRx = 1 / Math.max(0.5, rx);
    const invRy = 1 / Math.max(0.5, ry);
    for (let y = y0; y <= y1; y++) {
      if (y < 0 || y >= this.h) continue;
      const ny = (y - (this.cy + dcy)) * invRy;
      for (let x = x0; x <= x1; x++) {
        if (x < 0 || x >= this.w) continue;
        const nx = (x - (this.cx + dcx)) * invRx;
        if (nx * nx + ny * ny <= 1.0) {
          this.cells[y * this.w + x] = color;
        }
      }
    }
  }

  line(x0: number, y0: number, x1: number, y1: number, color: string): void {
    let ax = Math.round(x0);
    let ay = Math.round(y0);
    const bx = Math.round(x1);
    const by = Math.round(y1);
    const dx = Math.abs(bx - ax);
    const dy = -Math.abs(by - ay);
    const sx = ax < bx ? 1 : -1;
    const sy = ay < by ? 1 : -1;
    let err = dx + dy;
    for (let step = 0; step < 64; step++) {
      this.set(ax, ay, color);
      if (ax === bx && ay === by) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        ax += sx;
      }
      if (e2 <= dx) {
        err += dx;
        ay += sy;
      }
    }
  }

  /** Adds a crisp 1px 4-neighbor pixel outline around all painted pixels. */
  outline(color: string): void {
    const toMark: number[] = [];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const idx = y * this.w + x;
        if (this.cells[idx] !== null) continue;
        if (
          this.get(x - 1, y) !== null ||
          this.get(x + 1, y) !== null ||
          this.get(x, y - 1) !== null ||
          this.get(x, y + 1) !== null
        ) {
          toMark.push(idx);
        }
      }
    }
    for (let i = 0; i < toMark.length; i++) {
      this.cells[toMark[i]!] = color;
    }
  }

  /** Replaces all non-null interior pixels with a solid hit-flash tint. */
  tintHurt(): void {
    for (let i = 0; i < this.cells.length; i++) {
      if (this.cells[i] !== null && this.cells[i] !== OUTLINE_DARK) {
        this.cells[i] = '#ff8a80';
      }
    }
  }

  /** Applies an icy frost tint across body pixels while preserving dark outline. */
  tintFrozen(): void {
    for (let i = 0; i < this.cells.length; i++) {
      const c = this.cells[i];
      if (c === null || c === OUTLINE_DARK) continue;
      if (c === '#ffffff' || c === '#fef08a' || c === '#fde047') {
        this.cells[i] = '#e0f2fe';
      } else {
        this.cells[i] = '#7dd3fc';
      }
    }
  }

  renderTo(ctx: CanvasRenderingContext2D, unit: number): void {
    for (let y = 0; y < this.h; y++) {
      const py = Math.round((y - this.cy) * unit);
      for (let x = 0; x < this.w; x++) {
        const c = this.cells[y * this.w + x];
        if (!c) continue;
        ctx.fillStyle = c;
        ctx.fillRect(Math.round((x - this.cx) * unit), py, Math.ceil(unit), Math.ceil(unit));
      }
    }
  }
}

interface Palette3 {
  base: string;
  shade: string;
  hi: string;
  eye: string;
}

function getSlimePalette(defId: MonsterId, state: SpriteVisualState): Palette3 {
  if (state === 'enraged' && (defId === 'red' || defId === 'demon_slime')) {
    return { base: '#ff2f22', shade: '#991b1b', hi: '#fca5a5', eye: '#fef08a' };
  }
  switch (defId) {
    case 'big':
      return { base: '#16a34a', shade: '#14532d', hi: '#4ade80', eye: '#fef08a' };
    case 'red':
      return { base: '#ef4444', shade: '#991b1b', hi: '#fca5a5', eye: '#fde047' };
    case 'splitter':
      return { base: '#a855f7', shade: '#6b21a8', hi: '#d8b4fe', eye: '#fef08a' };
    case 'armor':
      return { base: '#22c55e', shade: '#166534', hi: '#86efac', eye: '#38bdf8' };
    case 'shaman':
      return { base: '#10b981', shade: '#065f46', hi: '#6ee7b7', eye: '#fde047' };
    case 'horn':
      return { base: '#84cc16', shade: '#3f6212', hi: '#bef264', eye: '#fef08a' };
    case 'slime_king':
    case 'slime_prince':
      return { base: '#dc2626', shade: '#7f1d1d', hi: '#f87171', eye: '#fef08a' };
    case 'demon_slime':
      return { base: '#7f1d1d', shade: '#3b0764', hi: '#ef4444', eye: '#fb923c' };
    default:
      return { base: '#22c55e', shade: '#15803d', hi: '#86efac', eye: '#fef08a' };
  }
}

function drawPixelCrown(g: PixelGrid, topY: number, halfW: number): void {
  g.rect(-halfW, topY, halfW * 2 + 1, 2, '#f59e0b');
  g.rect(-halfW, topY - 1, 2, 1, '#facc15');
  g.rect(-1, topY - 2, 3, 2, '#fde047');
  g.rect(halfW - 1, topY - 1, 2, 1, '#facc15');
  g.set(0, topY, '#ef4444'); // center ruby jewel
  if (halfW >= 4) {
    g.set(-halfW + 1, topY, '#38bdf8');
    g.set(halfW - 1, topY, '#38bdf8');
  }
}

/**
 * Offscreen modern dark indie pixel-art sprite cache for all 13 regular monsters,
 * 3 summons, and 6 Bosses (3 animation frames x visual states @ DPR).
 */
const MAX_CACHED_SPRITES = 144;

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
    const isBoss =
      defId === 'slime_king' ||
      defId === 'demon_slime' ||
      defId === 'storm_lord' ||
      defId === 'water_lord' ||
      defId === 'ice_knight' ||
      defId === 'earth_lord';
    const isWinged = defId === 'bat' || defId === 'drake';

    // High-craft transparent pixel-art PNG sprite path (concept-art fidelity @ 60fps)
    const pngImg = getLoadedMonsterImage(defId);
    if (pngImg) {
      return this.buildPngMonsterSprite(pngImg, defId, r, state, frame, withCrown, isBoss, isWinged);
    }

    // Virtual pixel grid fallback for late-game sprites or Node/Vitest environment
    const gridW = isWinged ? 28 : isBoss ? 30 : 22;
    const gridH = isBoss ? 30 : 24;
    const g = new PixelGrid(gridW, gridH, Math.floor(gridW / 2), Math.floor(gridH * 0.56));
    const bounce = frame === 1 ? -1 : 0;

    if (defId === 'bat') {
      this.paintBat(g, frame);
    } else if (defId === 'drake') {
      this.paintDrake(g, frame);
    } else if (defId === 'archer') {
      this.paintArcher(g, bounce);
    } else if (defId === 'bomber') {
      this.paintBomber(g, frame);
    } else if (defId === 'ghost') {
      this.paintGhost(g, frame);
    } else if (defId === 'golem' || defId === 'earth_lord' || defId === 'pebble') {
      this.paintGolem(g, defId, bounce, isBoss);
    } else if (defId === 'water_lord' || defId === 'waterdrop') {
      this.paintWater(g, defId, frame, isBoss);
    } else if (defId === 'storm_lord') {
      this.paintStormLord(g, frame);
    } else if (defId === 'ice_knight') {
      this.paintIceKnight(g, bounce);
    } else {
      this.paintSlimeVariant(g, defId, state, frame, isBoss);
    }

    // Add royal crown on elites & bosses
    if (withCrown || defId === 'slime_king' || defId === 'slime_prince') {
      const crownY = isBoss ? -11 + bounce : -8 + bounce;
      drawPixelCrown(g, crownY, isBoss ? 4 : 3);
    }

    // Crisp 1-pixel dark ink outline around full sprite
    g.outline(OUTLINE_DARK);

    // State overlays (hurt flash, frozen crystals, elite gold rim, burn rim)
    if (state === 'hurt') {
      g.tintHurt();
    } else if (state === 'frozen') {
      g.tintFrozen();
      // Add crisp icicle shards on shoulders
      g.rect(-5, -6, 2, 4, '#e0f2fe');
      g.rect(4, -5, 2, 3, '#bae6fd');
      g.set(-5, -7, '#ffffff');
      g.set(4, -6, '#ffffff');
    } else if (state === 'elite') {
      g.outline(PALETTE.gold);
    } else if (state === 'burning') {
      g.outline(PALETTE.fire);
    }

    // Scale virtual pixels cleanly to match entity collision radius `r`
    const bodySpanPx = isBoss ? 10 : 7;
    const unit = Math.max(1.8, (r * 1.18) / bodySpanPx);
    const logicalW = Math.ceil(gridW * unit);
    const logicalH = Math.ceil(gridH * unit);
    const anchorX = Math.round(g.cx * unit);
    const anchorY = Math.round(g.cy * unit);

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(logicalW * this.dpr));
    canvas.height = Math.max(1, Math.ceil(logicalH * this.dpr));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      ctx.scale(this.dpr, this.dpr);
      ctx.translate(anchorX, anchorY);
      g.renderTo(ctx, unit);
    }

    return { canvas, logicalW, logicalH, anchorX, anchorY };
  }

  private buildPngMonsterSprite(
    img: HTMLImageElement,
    defId: MonsterId,
    r: number,
    state: SpriteVisualState,
    frame: number,
    withCrown: boolean,
    isBoss: boolean,
    isWinged: boolean,
  ): CachedSprite {
    const sizeMul = isWinged ? 3.25 : isBoss ? 2.55 : defId === 'archer' || defId === 'shaman' || defId === 'horn' ? 2.85 : 2.55;
    const drawSize = Math.round(r * sizeMul);
    const padX = Math.ceil(drawSize * 0.2);
    const padTop = Math.ceil(drawSize * (withCrown ? 0.34 : 0.18));
    const padBot = Math.ceil(drawSize * 0.14);

    const logicalW = drawSize + padX * 2;
    const logicalH = drawSize + padTop + padBot;
    const anchorX = Math.round(logicalW * 0.5);
    const anchorY = Math.round(padTop + drawSize * 0.52);

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(logicalW * this.dpr));
    canvas.height = Math.max(1, Math.ceil(logicalH * this.dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return { canvas, logicalW, logicalH, anchorX, anchorY };

    ctx.imageSmoothingEnabled = false;
    ctx.scale(this.dpr, this.dpr);
    ctx.translate(anchorX, anchorY);

    // Subtle 3-frame pixel squash/stretch baked cleanly per animation frame
    const sx = frame === 2 ? 1.05 : frame === 1 ? 0.96 : 1.0;
    const sy = frame === 2 ? 0.95 : frame === 1 ? 1.05 : 1.0;
    const dy = frame === 1 ? -1.5 : 0;

    // Optional outer glow for elite / burning / enraged
    if (state === 'elite') {
      ctx.shadowColor = PALETTE.gold;
      ctx.shadowBlur = 10;
    } else if (state === 'burning') {
      ctx.shadowColor = PALETTE.fire;
      ctx.shadowBlur = 9;
    } else if (state === 'enraged') {
      ctx.shadowColor = PALETTE.hurt;
      ctx.shadowBlur = 10;
    }

    ctx.save();
    ctx.translate(0, dy);
    ctx.scale(sx, sy);
    ctx.drawImage(img, -drawSize * 0.5, -drawSize * 0.5, drawSize, drawSize);
    ctx.restore();

    ctx.shadowBlur = 0;

    // Hurt / Frozen status tint clipped strictly to sprite silhouette
    if (state === 'hurt' || state === 'frozen') {
      ctx.save();
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = state === 'hurt' ? 'rgba(255, 185, 175, 0.72)' : 'rgba(56, 189, 248, 0.52)';
      ctx.fillRect(-anchorX, -anchorY, logicalW, logicalH);
      ctx.restore();
    }

    // Crisp pixel ice crystal shards overlay when frozen
    if (state === 'frozen') {
      const s = Math.max(3, Math.round(r * 0.14));
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(-drawSize * 0.3, -drawSize * 0.28, s, s * 2);
      ctx.fillRect(drawSize * 0.2, -drawSize * 0.24, s, s * 1.6);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-drawSize * 0.3, -drawSize * 0.32, s, s * 0.6);
    }

    // Crisp golden pixel crown above Elites (Bosses already feature bespoke crowns/helms/horns in their sprites)
    if (withCrown && !isBoss && defId !== 'slime_prince') {
      const cw = Math.max(12, Math.round(drawSize * 0.32));
      const ch = Math.max(7, Math.round(cw * 0.52));
      const cy = Math.round(-drawSize * 0.5 - ch * 0.55);
      ctx.fillStyle = OUTLINE_DARK;
      ctx.fillRect(-cw * 0.5 - 2, cy - 2, cw + 4, ch + 4);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(-cw * 0.5, cy + Math.round(ch * 0.35), cw, Math.round(ch * 0.65));
      ctx.fillStyle = '#fde047';
      ctx.fillRect(-cw * 0.5, cy, Math.round(cw * 0.22), Math.round(ch * 0.5));
      ctx.fillRect(-Math.round(cw * 0.14), cy - 2, Math.round(cw * 0.28), Math.round(ch * 0.65));
      ctx.fillRect(Math.round(cw * 0.28), cy, Math.round(cw * 0.22), Math.round(ch * 0.5));
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(-2, cy + Math.round(ch * 0.48), 4, 3);
    }

    return { canvas, logicalW, logicalH, anchorX, anchorY };
  }

  private paintSlimeVariant(
    g: PixelGrid,
    defId: MonsterId,
    state: SpriteVisualState,
    frame: number,
    isBoss: boolean,
  ): void {
    const pal = getSlimePalette(defId, state);
    const rx = isBoss ? 9 : defId === 'big' ? 7 : 6;
    const ry = isBoss ? 7 : defId === 'big' ? 6 : 5;
    const sqX = frame === 2 ? 1 : 0;
    const sqY = frame === 1 ? 1 : 0;

    // Boss royal/demon cape behind body
    if (defId === 'slime_king' || defId === 'demon_slime') {
      const cape = defId === 'demon_slime' ? '#1e1b4b' : '#991b1b';
      const trim = defId === 'demon_slime' ? '#a855f7' : '#facc15';
      g.rect(-rx - 2, -2, (rx + 2) * 2, ry + 5, cape);
      g.rect(-rx - 2, ry + 2, (rx + 2) * 2, 1, trim);
    }

    // Base rounded slime dome
    g.disc(0, 1, rx + sqX, ry + sqY, pal.base);
    // Flat squishy base
    g.rect(-rx - sqX + 1, ry - 1, (rx + sqX - 1) * 2, 3, pal.shade);
    // Underside shadow
    g.disc(0, 3, rx - 1, ry - 2, pal.shade);
    g.disc(0, 0, rx - 1, ry - 1, pal.base);
    // Top-left pixel specular gleam
    g.rect(-rx + 2, -ry + 2, Math.max(2, Math.floor(rx * 0.45)), 2, pal.hi);
    g.set(-rx + 1, -ry + 3, pal.hi);

    // Splitter glowing vertical fission crack
    if (defId === 'splitter') {
      for (let y = -ry + 1; y <= ry; y += 2) {
        g.set(0, y, '#f3e8ff');
      }
      g.set(-3, 0, '#e9d5ff');
      g.set(3, 0, '#e9d5ff');
    }

    // Curved pixel horns on red slime & demon slime
    if (defId === 'red' || defId === 'demon_slime') {
      const hCol = defId === 'demon_slime' ? '#1e293b' : '#f8fafc';
      const hHi = defId === 'demon_slime' ? '#64748b' : '#cbd5e1';
      for (const s of [-1, 1]) {
        g.rect(s * (rx - 2), -ry - 1, 2, 3, hCol);
        g.set(s * (rx - 1), -ry - 2, hHi);
        g.set(s * rx, -ry - 3, hHi);
      }
    }

    // Iron-pot steel helmet on Armor Slime
    if (defId === 'armor') {
      g.disc(0, -2, rx + 1, 4, '#64748b');
      g.rect(-rx - 1, -2, (rx + 1) * 2, 2, '#475569');
      g.rect(-rx + 1, -5, 3, 2, '#cbd5e1');
      g.set(-rx + 2, -5, '#f8fafc');
      // Helmet brim
      g.rect(-rx - 1, -1, (rx + 1) * 2, 1, '#94a3b8');
    }

    // Shaman feathers + venom staff
    if (defId === 'shaman') {
      g.rect(-3, -ry - 3, 2, 3, '#34d399');
      g.rect(0, -ry - 4, 2, 4, '#a3e635');
      g.rect(3, -ry - 3, 2, 3, '#38bdf8');
      // Staff on right
      g.rect(rx + 1, -ry - 1, 1, ry * 2 + 2, '#b45309');
      g.rect(rx, -ry - 3, 3, 3, '#84cc16');
      g.set(rx + 1, -ry - 2, '#ecfccb');
    }

    // Horn goblin ears + brass warhorn
    if (defId === 'horn') {
      for (const s of [-1, 1]) {
        g.rect(s * rx, -2, s * 3, 2, pal.base);
        g.set(s * (rx + 3), -3, pal.hi);
      }
      // Brass horn
      const hOff = frame === 1 ? -1 : 0;
      g.rect(2, 1 + hOff, 5, 2, '#f59e0b');
      g.rect(6, hOff, 2, 4, '#fde047');
    }

    // Expressive glowing pixel eyes + scowling brows + mouth
    const ex = isBoss ? 3 : 2;
    const ey = isBoss ? -1 : 0;
    const eyeSize = isBoss ? 2 : 1;
    // Eye sockets
    g.rect(-ex - 1, ey, eyeSize + 1, eyeSize + 1, OUTLINE_DARK);
    g.rect(ex, ey, eyeSize + 1, eyeSize + 1, OUTLINE_DARK);
    // Glowing pupils
    g.rect(-ex, ey, eyeSize, eyeSize, pal.eye);
    g.rect(ex, ey, eyeSize, eyeSize, pal.eye);
    // Angry brows
    g.line(-ex - 1, ey - 2, -ex + 1, ey - 1, OUTLINE_DARK);
    g.line(ex + 1, ey - 2, ex - 1, ey - 1, OUTLINE_DARK);
    // Jagged grin
    g.rect(-2, ey + eyeSize + 2, 5, 1, OUTLINE_DARK);
    if (isBoss) {
      g.set(-1, ey + eyeSize + 2, '#ffffff');
      g.set(1, ey + eyeSize + 2, '#ffffff');
    }
  }

  private paintBat(g: PixelGrid, frame: number): void {
    const flapY = frame === 0 ? -4 : frame === 1 ? 0 : 3;
    // Pixel bat wings
    for (const s of [-1, 1]) {
      g.line(s * 3, -1, s * 10, flapY - 2, '#4c1d95');
      g.line(s * 3, 0, s * 11, flapY, '#6d28d9');
      g.line(s * 3, 1, s * 9, flapY + 2, '#7c3aed');
      g.line(s * 4, 2, s * 7, flapY + 3, '#4c1d95');
      g.set(s * 11, flapY - 1, '#a78bfa');
    }
    // Round dark violet body
    g.disc(0, 0, 4, 4, '#5b21b6');
    g.disc(0, 1, 3, 3, '#3b0764');
    g.rect(-2, -3, 2, 1, '#8b5cf6');
    // Pointed bat ears
    g.rect(-3, -6, 2, 3, '#5b21b6');
    g.rect(2, -6, 2, 3, '#5b21b6');
    g.set(-2, -5, '#c4b5fd');
    g.set(2, -5, '#c4b5fd');
    // Piercing glowing yellow eyes + tiny white fangs
    g.rect(-2, -1, 2, 2, '#facc15');
    g.rect(1, -1, 2, 2, '#facc15');
    g.set(-1, 2, '#ffffff');
    g.set(1, 2, '#ffffff');
  }

  private paintDrake(g: PixelGrid, frame: number): void {
    const flapY = frame === 0 ? -4 : frame === 1 ? 0 : 3;
    // Ice wyvern wings
    for (const s of [-1, 1]) {
      g.line(s * 4, -1, s * 12, flapY - 3, '#0369a1');
      g.line(s * 4, 0, s * 11, flapY, '#0ea5e9');
      g.line(s * 4, 1, s * 10, flapY + 2, '#38bdf8');
      g.line(s * 4, 2, s * 8, flapY + 3, '#0284c7');
      g.set(s * 12, flapY - 2, '#bae6fd');
    }
    // Frost dragon torso & snout
    g.disc(0, 0, 5, 6, '#0284c7');
    g.disc(0, -1, 4, 4, '#38bdf8');
    g.rect(-2, 2, 5, 4, '#7dd3fc');
    // Frost horns
    g.rect(-4, -8, 2, 4, '#bae6fd');
    g.rect(3, -8, 2, 4, '#bae6fd');
    g.set(-4, -9, '#ffffff');
    g.set(4, -9, '#ffffff');
    // Glowing glacial eyes
    g.rect(-3, -1, 2, 2, '#ffffff');
    g.rect(2, -1, 2, 2, '#ffffff');
    g.set(-2, 0, '#0ea5e9');
    g.set(2, 0, '#0ea5e9');
  }

  private paintArcher(g: PixelGrid, bounce: number): void {
    // Ribcage & limbs
    g.rect(-1, 1 + bounce, 3, 5, '#cbd5e1');
    g.rect(-3, 2 + bounce, 7, 1, '#94a3b8');
    g.rect(-2, 4 + bounce, 5, 1, '#94a3b8');
    g.rect(-2, 6 + bounce, 1, 3, '#cbd5e1');
    g.rect(2, 6 + bounce, 1, 3, '#cbd5e1');
    // Crisp pixel skull
    g.disc(0, -3 + bounce, 4, 4, '#f1f5f9');
    g.rect(-3, -6 + bounce, 3, 1, '#ffffff');
    g.rect(-2, 0 + bounce, 5, 1, '#cbd5e1');
    // Dark hollow sockets with crimson undead glint
    g.rect(-3, -4 + bounce, 2, 2, OUTLINE_DARK);
    g.rect(1, -4 + bounce, 2, 2, OUTLINE_DARK);
    g.set(-2, -3 + bounce, '#ef4444');
    g.set(2, -3 + bounce, '#ef4444');
    // Curved wooden bow on right + glowing arrow tip
    g.line(4, -3 + bounce, 6, 1 + bounce, '#b45309');
    g.line(6, 1 + bounce, 4, 5 + bounce, '#b45309');
    g.line(4, -3 + bounce, 4, 5 + bounce, '#cbd5e1');
    g.line(2, 1 + bounce, 7, 1 + bounce, '#e2e8f0');
    g.set(7, 1 + bounce, '#facc15');
  }

  private paintBomber(g: PixelGrid, frame: number): void {
    const legShift = frame === 1 ? 1 : 0;
    // 6 scuttling legs
    for (const s of [-1, 1]) {
      g.line(s * 4, -2, s * 8, -3 + legShift, '#1e293b');
      g.line(s * 5, 1, s * 9, 1 - legShift, '#1e293b');
      g.line(s * 4, 4, s * 8, 5 + legShift, '#1e293b');
    }
    // Iron bomb sphere
    g.disc(0, 1, 5, 5, '#334155');
    g.disc(0, 2, 4, 4, '#1e293b');
    g.rect(-3, -2, 2, 2, '#64748b');
    g.set(-3, -2, '#94a3b8');
    // Fuse cap & burning spark
    g.rect(-1, -5, 3, 2, '#64748b');
    g.line(1, -6, 4, -8, '#d97706');
    const sparkCol = frame % 2 === 0 ? '#f97316' : '#fef08a';
    g.rect(4, -9, 2, 2, sparkCol);
    g.set(5, -10, '#ffffff');
    // Angry glowing yellow eyes
    g.rect(-3, 0, 2, 2, '#fde047');
    g.rect(2, 0, 2, 2, '#fde047');
  }

  private paintGhost(g: PixelGrid, frame: number): void {
    const wob = frame - 1;
    // Ethereal cyan-white wraith hood & flowing tail
    g.disc(0, -1, 5, 5, '#38bdf8');
    g.rect(-5, -1, 11, 6, '#38bdf8');
    g.disc(0, -2, 4, 4, '#bae6fd');
    g.rect(-3, -4, 3, 2, '#ffffff');
    // Animated wavy tail
    g.rect(-5, 5, 3, 2 + (wob > 0 ? 1 : 0), '#0284c7');
    g.rect(-1, 5, 3, 2 + (wob === 0 ? 1 : 0), '#38bdf8');
    g.rect(3, 5, 3, 2 + (wob < 0 ? 1 : 0), '#0284c7');
    // Hollow dark eyes with icy core
    g.rect(-3, -2, 2, 3, '#0f172a');
    g.rect(2, -2, 2, 3, '#0f172a');
    g.set(-2, -1, '#ffffff');
    g.set(2, -1, '#ffffff');
    g.rect(-1, 2, 2, 2, '#0f172a');
  }

  private paintGolem(g: PixelGrid, defId: MonsterId, bounce: number, isBoss: boolean): void {
    const r = isBoss ? 9 : defId === 'pebble' ? 5 : 7;
    // Craggy obsidian-granite angular boulder
    g.rect(-r, -r + 2 + bounce, r * 2 + 1, r * 2 - 2, '#475569');
    g.rect(-r + 2, -r + bounce, r * 2 - 3, r * 2 + 1, '#64748b');
    g.rect(-r + 2, -r + bounce, Math.max(3, r - 2), 2, '#94a3b8');
    g.rect(-r + 1, r - 3 + bounce, r * 2 - 1, 3, '#334155');

    // Glowing rune/magma fissures
    const crackCol = defId === 'earth_lord' ? '#f97316' : '#38bdf8';
    const eyeCol = defId === 'earth_lord' ? '#fde047' : '#f59e0b';
    g.line(-r + 3, -r + 2 + bounce, -1, -1 + bounce, crackCol);
    g.line(r - 3, 1 + bounce, 1, r - 3 + bounce, crackCol);
    if (isBoss) {
      g.line(0, -r + 2 + bounce, 2, 0 + bounce, '#fb923c');
      g.rect(-r - 2, -2 + bounce, 2, 6, '#334155');
      g.rect(r + 1, -2 + bounce, 2, 6, '#334155');
    }

    // Glowing sunken golem eyes
    const ex = isBoss ? 4 : 2;
    g.rect(-ex - 1, -1 + bounce, 3, 2, OUTLINE_DARK);
    g.rect(ex - 1, -1 + bounce, 3, 2, OUTLINE_DARK);
    g.rect(-ex, -1 + bounce, 2, 2, eyeCol);
    g.rect(ex, -1 + bounce, 2, 2, eyeCol);
  }

  private paintWater(g: PixelGrid, defId: MonsterId, frame: number, isBoss: boolean): void {
    const r = isBoss ? 9 : 5;
    const wob = frame === 1 ? -1 : 0;
    // Shimmering pixel water drop / tidal monarch
    g.disc(0, 2, r, r - 1, '#0284c7');
    g.disc(0, 1, r - 1, r - 2, '#38bdf8');
    g.rect(-Math.floor(r * 0.4), -r + wob, Math.max(3, Math.floor(r * 0.8)), r, '#38bdf8');
    g.rect(-1, -r - 2 + wob, 3, 3, '#bae6fd');
    g.rect(-r + 2, -1, 2, 3, '#e0f2fe');
    // Glowing eyes
    const ex = isBoss ? 3 : 2;
    g.rect(-ex, 0, 2, 2, OUTLINE_DARK);
    g.rect(ex - 1, 0, 2, 2, OUTLINE_DARK);
    g.set(-ex, 0, '#ffffff');
    g.set(ex - 1, 0, '#ffffff');
    if (defId === 'water_lord') {
      g.rect(-4, 4, 9, 1, '#bae6fd');
    }
  }

  private paintStormLord(g: PixelGrid, frame: number): void {
    // Swirling multi-tier dark-sky cyclone elemental
    const shift = frame - 1;
    const tiers: ReadonlyArray<readonly [number, number, string]> = [
      [-7, 10, '#818cf8'],
      [-3, 8, '#38bdf8'],
      [1, 6, '#6366f1'],
      [5, 4, '#38bdf8'],
      [8, 2, '#bae6fd'],
    ];
    for (let i = 0; i < tiers.length; i++) {
      const [ty, rx, col] = tiers[i]!;
      const ox = ((i + frame) % 3 - 1) * 2 + shift;
      g.rect(ox - rx, ty, rx * 2 + 1, 3, col);
      g.rect(ox - rx + 2, ty, rx * 2 - 3, 1, '#e0f2fe');
    }
    // Electric lightning eyes & static sparks
    g.rect(-4, -6, 3, 2, OUTLINE_DARK);
    g.rect(2, -6, 3, 2, OUTLINE_DARK);
    g.rect(-3, -6, 2, 2, '#facc15');
    g.rect(2, -6, 2, 2, '#facc15');
    g.set(-9, -2 + shift, '#fef08a');
    g.set(9, 2 - shift, '#fef08a');
  }

  private paintIceKnight(g: PixelGrid, bounce: number): void {
    // Faceted crystalline knight armor
    g.rect(-7, -4 + bounce, 15, 11, '#0284c7');
    g.rect(-5, -8 + bounce, 11, 16, '#38bdf8');
    g.rect(-3, -10 + bounce, 7, 4, '#bae6fd');
    g.rect(-4, -7 + bounce, 3, 5, '#e0f2fe');
    // Pauldrons
    g.rect(-9, -4 + bounce, 3, 5, '#7dd3fc');
    g.rect(7, -4 + bounce, 3, 5, '#7dd3fc');
    // Dark visor slit with glowing electric cyan eye-line
    g.rect(-4, -4 + bounce, 9, 2, '#0f172a');
    g.rect(-3, -4 + bounce, 7, 1, '#67e8f9');
    // Towering crystal ice lance on right
    g.rect(10, -11 + bounce, 2, 20, '#bae6fd');
    g.rect(9, -8 + bounce, 4, 4, '#e0f2fe');
    g.set(10, -12 + bounce, '#ffffff');
    g.set(11, -12 + bounce, '#ffffff');
  }
}

const portraitCache = new Map<string, string>();
let portraitSprites: SpriteCache | null = null;

/**
 * Generates and caches a crisp pixel-art PNG data URL for StageSelect and Codex UI portraits.
 */
export function getMonsterPortraitUrl(defId: MonsterId, isBoss = false): string {
  // Prefer direct bundled pixel-art PNG asset for instant crisp UI portraits
  const pngUrl = MONSTER_SPRITE_URLS[defId];
  if (pngUrl) return pngUrl;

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
  portraitSprites.clear();
  portraitCache.set(key, url);
  return url;
}
