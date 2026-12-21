import type { Layout } from '../../config/layout';
import { clamp } from '../../core/math';
import { drawHeart, drawRune, drawShieldIcon, FONT_STACK, roundedRect } from '../doodle';
import { PALETTE } from '../palette';

/**
 * Offscreen-cached stone battlement wall (3 damage tiers: healthy / cracked / critical)
 * plus hit-shake offset and wall HP bar above the battlements.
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

    const shakeY = wallHitT > 0 ? Math.sin(wallHitT * 80) * 2.5 : 0;
    ctx.drawImage(this.tiers[tier], 0, layout.WALL_Y - 2 + shakeY);

    // Wall HP bar sits cleanly along top edge of wall
    this.drawHpBar(ctx, layout, hp, maxHp, ratio, shakeY, shield);
  }

  private buildTier(w: number, h: number, tier: 0 | 1 | 2): HTMLCanvasElement {
    const pad = 2;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h + pad * 2;
    const c = canvas.getContext('2d');
    if (!c) return canvas;

    const y0 = pad;
    c.fillStyle = '#fbfbf9';
    c.fillRect(0, y0, w, h);

    c.strokeStyle = PALETTE.ink;
    c.lineWidth = 3.5;
    c.strokeRect(1.5, y0 + 0.5, w - 3, h);

    c.lineWidth = 2.4;
    const blocks = 10;
    const bw = w / blocks;
    for (let i = 0; i < blocks; i++) {
      const bx = i * bw;
      if (i > 0) {
        c.beginPath();
        c.moveTo(bx, y0 + 4);
        c.lineTo(bx, y0 + h - 4);
        c.stroke();
      }
      drawRune(c, bx + bw * 0.5, y0 + h * 0.52, 10.5, i);
    }

    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(0, y0 + 6);
    c.lineTo(w, y0 + 6);
    c.stroke();

    if (tier >= 1) {
      c.lineWidth = 2.5;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      const cracks = tier === 2 ? 8 : 4;
      for (let i = 0; i < cracks; i++) {
        const cx = 40 + ((i * 137) % 450);
        const cy = y0 + 8 + ((i * 29) % 20);
        c.beginPath();
        c.moveTo(cx, cy);
        c.lineTo(cx + 9, cy + 7);
        c.lineTo(cx + 3, cy + 14);
        c.lineTo(cx + 13, cy + 19);
        c.stroke();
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
    const barW = 220;
    const barH = 14;
    const x = (layout.W - barW) * 0.5;
    const y = layout.WALL_Y - 19 + shakeY;

    ctx.save();
    ctx.fillStyle = PALETTE.white;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.4;
    roundedRect(ctx, x, y, barW, barH, 7);
    ctx.fill();
    ctx.stroke();

    if (ratio > 0) {
      ctx.fillStyle = PALETTE.hurt;
      roundedRect(ctx, x + 2, y + 2, Math.max(4, (barW - 4) * ratio), barH - 4, 5);
      ctx.fill();
    }

    if (shield > 0 && maxHp > 0) {
      const shRatio = clamp(shield / maxHp, 0, 1);
      ctx.fillStyle = 'rgba(108,210,255,0.92)';
      roundedRect(ctx, x + 2, y + 2, Math.max(4, (barW - 4) * shRatio), barH - 4, 5);
      ctx.fill();
      drawShieldIcon(ctx, x - 34, y + barH * 0.5, 8.5);
    }

    drawHeart(ctx, x - 16, y + barH * 0.5, 8.5, PALETTE.hurt);

    ctx.font = `900 12px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineJoin = 'round';
    const shTxt = shield > 0 ? ` +🛡${Math.ceil(shield)}` : '';
    const text = `${Math.ceil(hp)} / ${Math.ceil(maxHp)}${shTxt}`;
    ctx.strokeText(text, x + barW * 0.5, y + barH * 0.5 + 0.5);
    ctx.fillStyle = PALETTE.white;
    ctx.fillText(text, x + barW * 0.5, y + barH * 0.5 + 0.5);
    ctx.restore();
  }
}
