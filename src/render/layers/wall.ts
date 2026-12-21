import type { Layout } from '../../config/layout';
import { clamp } from '../../core/math';
import { drawShieldIcon, FONT_STACK } from '../doodle';
import { PALETTE } from '../palette';

/**
 * Offscreen-cached crisp pixel-art stone battlement wall (3 damage tiers: healthy / cracked / critical)
 * with pixel crenels, flanking turrets, hit-shake, and clean pixel HP/shield bar.
 */
export class WallLayer {
  private tiers: [HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement] | null = null;
  private cachedW = 0;
  private cachedH = 0;

  clear(): void {
    if (this.tiers) {
      for (let i = 0; i < this.tiers.length; i++) {
        this.tiers[i]!.width = 0;
        this.tiers[i]!.height = 0;
      }
      this.tiers = null;
    }
    this.cachedW = 0;
    this.cachedH = 0;
  }

  draw(
    ctx: CanvasRenderingContext2D,
    layout: Layout,
    hp: number,
    maxHp: number,
    wallHitT = 0,
    shield = 0,
  ): void {
    const ratio = maxHp > 0 ? clamp(hp / maxHp, 0, 1) : 0;
    const tier = ratio < 0.28 ? 2 : ratio < 0.55 ? 1 : 0;

    if (!this.tiers || this.cachedW !== layout.W || this.cachedH !== layout.WALL_H) {
      this.tiers = [
        this.buildTier(layout.W, layout.WALL_H, 0),
        this.buildTier(layout.W, layout.WALL_H, 1),
        this.buildTier(layout.W, layout.WALL_H, 2),
      ];
      this.cachedW = layout.W;
      this.cachedH = layout.WALL_H;
    }

    const shakeY = wallHitT > 0 ? Math.round(Math.sin(wallHitT * 80) * 2.5) : 0;
    ctx.drawImage(this.tiers[tier], 0, layout.WALL_Y - 10 + shakeY);

    // Wall HP bar integrated neatly on top of battlement
    this.drawHpBar(ctx, layout, hp, maxHp, ratio, shakeY, shield);
  }

  private buildTier(w: number, h: number, tier: 0 | 1 | 2): HTMLCanvasElement {
    const topCrenel = 10;
    const bottomShadow = 6;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h + topCrenel + bottomShadow;
    const c = canvas.getContext('2d');
    if (!c) return canvas;
    c.imageSmoothingEnabled = false;

    const p = 3; // 3px crisp pixel unit
    const y0 = topCrenel;

    // 1. Main wall body fill
    c.fillStyle = '#3b4760';
    c.fillRect(0, y0, w, h);

    // 2. Top dark outline + stone bevel highlight
    c.fillStyle = PALETTE.ink;
    c.fillRect(0, y0, w, p);
    c.fillRect(0, y0 + h - p, w, p);
    c.fillStyle = '#647599';
    c.fillRect(0, y0 + p, w, p);
    c.fillStyle = '#273042';
    c.fillRect(0, y0 + h - p * 2, w, p);

    // 3. Staggered pixel stone bricks across wall
    const brickW = 24;
    const brickH = 12;
    for (let row = 0; row < 3; row++) {
      const by = y0 + p * 2 + row * brickH;
      const off = (row % 2) * 12;
      c.fillStyle = '#202736';
      c.fillRect(0, by + brickH - p, w, p);
      for (let bx = -12 + off; bx < w; bx += brickW) {
        c.fillStyle = (bx + row * 7) % 3 === 0 ? '#495875' : '#3d4a64';
        c.fillRect(bx + p, by, brickW - p, brickH - p);
        c.fillStyle = '#5a6b8c';
        c.fillRect(bx + p, by, brickW - p * 2, p);
        c.fillStyle = '#202736';
        c.fillRect(bx, by, p, brickH);
      }
    }

    // 4. Repeating battlements / crenels along top edge
    for (let cx = 6; cx < w - 12; cx += 36) {
      c.fillStyle = PALETTE.ink;
      c.fillRect(cx - p, 0, 24 + p * 2, topCrenel + p);
      c.fillStyle = '#5a6b8c';
      c.fillRect(cx, p, 24, topCrenel);
      c.fillStyle = '#7c8fb5';
      c.fillRect(cx, p, 24, p);
    }

    // 5. Two flanking stone mini-turrets framing the center HP bar (like concept art!)
    for (const tx of [126, w - 168]) {
      const tw = 42;
      c.fillStyle = PALETTE.ink;
      c.fillRect(tx - p, 0, tw + p * 2, h + topCrenel);
      c.fillStyle = '#4a5977';
      c.fillRect(tx, p, tw, h + topCrenel - p * 2);
      c.fillStyle = '#7c8fb5';
      c.fillRect(tx, p, tw, p * 2);
      c.fillStyle = '#2d374c';
      c.fillRect(tx + tw - p * 2, p * 3, p * 2, h + topCrenel - p * 4);
      // Narrow pixel arrow slit
      c.fillStyle = '#111622';
      c.fillRect(tx + 18, y0 + 10, 6, 18);
    }

    // 6. Drop shadow beneath wall onto wizard courtyard
    c.fillStyle = 'rgba(0,0,0,0.42)';
    c.fillRect(0, y0 + h, w, bottomShadow);

    // 7. Damage cracks (tier 1 & tier 2)
    if (tier >= 1) {
      const cracks = tier === 2 ? 9 : 4;
      for (let i = 0; i < cracks; i++) {
        const cx = Math.round((36 + ((i * 127) % (w - 72))) / p) * p;
        const cy = y0 + p * 2 + ((i * 15) % 15);
        c.fillStyle = '#0c1018';
        c.fillRect(cx, cy, p * 2, p);
        c.fillRect(cx + p, cy + p, p * 2, p);
        c.fillRect(cx, cy + p * 2, p * 2, p);
        c.fillRect(cx + p, cy + p * 3, p * 2, p);
        if (tier === 2) {
          c.fillStyle = '#ef4444';
          c.fillRect(cx + p, cy + p, p, p);
        }
      }
    }

    return canvas;
  }

  private drawHpBar(
    ctx: CanvasRenderingContext2D,
    layout: Layout,
    hp: number,
    maxHp: number,
    ratio: number,
    shakeY: number,
    shield: number,
  ): void {
    const barW = 200;
    const barH = 14;
    const x = Math.round((layout.W - barW) * 0.5);
    const y = Math.round(layout.WALL_Y + 14 + shakeY);

    ctx.save();
    // Crisp dark pixel frame
    ctx.fillStyle = PALETTE.ink;
    ctx.fillRect(x - 2, y - 2, barW + 4, barH + 4);
    ctx.fillStyle = '#151b28';
    ctx.fillRect(x, y, barW, barH);

    // Health fill (emerald -> gold -> red)
    if (ratio > 0) {
      const fillW = Math.max(3, Math.round(barW * ratio));
      const mainCol = ratio > 0.5 ? '#4ade80' : ratio > 0.25 ? '#fbbf24' : '#ef4444';
      const hiCol = ratio > 0.5 ? '#86efac' : ratio > 0.25 ? '#fde047' : '#f87171';
      ctx.fillStyle = mainCol;
      ctx.fillRect(x, y, fillW, barH);
      ctx.fillStyle = hiCol;
      ctx.fillRect(x, y, fillW, 3);
    }

    // Shield overlay bar + crisp shield icon
    if (shield > 0 && maxHp > 0) {
      const shRatio = clamp(shield / maxHp, 0, 1);
      const shW = Math.max(3, Math.round(barW * shRatio));
      ctx.fillStyle = 'rgba(56, 189, 248, 0.9)';
      ctx.fillRect(x, y, shW, barH);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(x, y, shW, 3);
      drawShieldIcon(ctx, x - 14, y + barH * 0.5, 8.5);
    }

    // Clean crisp HP numbers
    ctx.font = `900 11px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineJoin = 'round';
    const shTxt = shield > 0 ? ` +${Math.ceil(shield)}` : '';
    const text = `${Math.ceil(hp)}/${Math.ceil(maxHp)}${shTxt}`;
    ctx.strokeText(text, x + barW * 0.5, y + barH * 0.5 + 0.5);
    ctx.fillStyle = PALETTE.white;
    ctx.fillText(text, x + barW * 0.5, y + barH * 0.5 + 0.5);
    ctx.restore();
  }
}
