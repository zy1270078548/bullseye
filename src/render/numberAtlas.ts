import { FONT_STACK } from './doodle';
import { PALETTE } from './palette';

export type NumberColorKey = 'white' | 'gold' | 'hurt' | 'fire' | 'poison';

interface GlyphEntry {
  x: number;
  w: number;
  advance: number;
}

interface ColorAtlas {
  canvas: HTMLCanvasElement;
  cellH: number;
  glyphs: Map<string, GlyphEntry>;
}

const GLYPH_CHARS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '万', '★', '+'] as const;
const BASE_FONT_PX = 32;
const COLOR_HEX: Record<NumberColorKey, string> = {
  white: PALETTE.white,
  gold: PALETTE.gold,
  hurt: PALETTE.hurt,
  fire: PALETTE.fire,
  poison: PALETTE.poison,
};

/**
 * Pre-rendered outlined digit/symbol sprite atlas (01 §7).
 * Eliminates per-frame fillText + strokeText overhead for floating damage numbers.
 */
export class NumberAtlas {
  private readonly atlases = new Map<NumberColorKey, ColorAtlas>();

  clear(): void {
    for (const a of this.atlases.values()) {
      a.canvas.width = 0;
      a.canvas.height = 0;
    }
    this.atlases.clear();
  }

  private getOrBuild(color: NumberColorKey): ColorAtlas | null {
    const existing = this.atlases.get(color);
    if (existing) return existing;
    if (typeof document === 'undefined') return null;

    const canvas = document.createElement('canvas');
    const padX = 6;
    const cellH = 44;
    const glyphs = new Map<string, GlyphEntry>();

    // Measure each glyph once
    const tmpCtx = canvas.getContext('2d');
    if (!tmpCtx) return null;
    tmpCtx.font = `900 ${BASE_FONT_PX}px ${FONT_STACK}`;

    let totalW = 2;
    const widths: number[] = [];
    for (let i = 0; i < GLYPH_CHARS.length; i++) {
      const ch = GLYPH_CHARS[i]!;
      const adv = Math.ceil(tmpCtx.measureText(ch).width);
      const gw = adv + padX * 2;
      widths.push(gw);
      glyphs.set(ch, { x: totalW, w: gw, advance: adv });
      totalW += gw + 2;
    }

    canvas.width = totalW;
    canvas.height = cellH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.font = `900 ${BASE_FONT_PX}px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 6.5;
    ctx.strokeStyle = PALETTE.ink;
    ctx.fillStyle = COLOR_HEX[color];

    for (let i = 0; i < GLYPH_CHARS.length; i++) {
      const ch = GLYPH_CHARS[i]!;
      const entry = glyphs.get(ch)!;
      const cx = entry.x + entry.w * 0.5;
      const cy = cellH * 0.52;
      ctx.strokeText(ch, cx, cy);
      ctx.fillText(ch, cx, cy);
    }

    const atlas: ColorAtlas = { canvas, cellH, glyphs };
    this.atlases.set(color, atlas);
    return atlas;
  }

  /**
   * Draws `text` centered at (cx, cy) scaled to `fontSize` using cached glyph quads.
   * Returns false if any character is outside the atlas (caller falls back to fillText).
   */
  drawCentered(
    ctx: CanvasRenderingContext2D,
    text: string,
    cx: number,
    cy: number,
    fontSize: number,
    color: NumberColorKey,
  ): boolean {
    const atlas = this.getOrBuild(color);
    if (!atlas) return false;

    const scale = fontSize / BASE_FONT_PX;
    let totalAdvance = 0;
    for (let i = 0; i < text.length; i++) {
      const g = atlas.glyphs.get(text[i]!);
      if (!g) return false;
      totalAdvance += g.advance;
    }

    const drawH = atlas.cellH * scale;
    let cursorX = cx - (totalAdvance * scale) * 0.5;
    const drawY = cy - drawH * 0.5;

    for (let i = 0; i < text.length; i++) {
      const g = atlas.glyphs.get(text[i]!)!;
      const drawW = g.w * scale;
      const padOffset = (g.w - g.advance) * 0.5 * scale;
      ctx.drawImage(
        atlas.canvas,
        g.x,
        0,
        g.w,
        atlas.cellH,
        cursorX - padOffset,
        drawY,
        drawW,
        drawH,
      );
      cursorX += g.advance * scale;
    }

    return true;
  }
}
