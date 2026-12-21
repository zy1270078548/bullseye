import { lerp, TAU } from '../../core/math';
import { ELITE_AFFIXES } from '../../data/affixes';
import type { Monster, WorldReadonlyView } from '../../sim/types';
import { drawShieldIcon, drawStarSmall, FONT_STACK } from '../doodle';
import { PALETTE } from '../palette';
import type { SpriteCache, SpriteVisualState } from '../spriteCache';

/**
 * Renders ground monsters (y-sorted via zero-alloc insertion sort) and flying monsters
 * using crisp pixel-art offscreen sprites from SpriteCache.
 */
export class MonstersLayer {
  private readonly groundBuf: Monster[] = [];
  private readonly airBuf: Monster[] = [];
  enableShadow = true;

  private resolveState(m: Monster): SpriteVisualState {
    if (m.flashT > 0) return 'hurt';
    if (m.freezeT > 0) return 'frozen';
    if (m.burnT > 0) return 'burning';
    if (m.enraged) return 'enraged';
    if (m.rank === 'elite') return 'elite';
    return 'normal';
  }

  /** Prepares y-sorted ground and air buffers once per frame without allocating arrays. */
  prepare(world: WorldReadonlyView): void {
    const g = this.groundBuf;
    const a = this.airBuf;
    g.length = 0;
    a.length = 0;

    const list = world.monsters;
    for (let i = 0; i < list.length; i++) {
      const m = list[i]!;
      if (!m.alive) continue;
      if (m.flying) a.push(m);
      else g.push(m);
    }

    // In-place insertion sort by y (O(n) for nearly sorted frames, zero allocation)
    for (let i = 1; i < g.length; i++) {
      const key = g[i]!;
      let j = i - 1;
      while (j >= 0 && g[j]!.y > key.y) {
        g[j + 1] = g[j]!;
        j--;
      }
      g[j + 1] = key;
    }
  }

  drawAirShadows(ctx: CanvasRenderingContext2D, alpha: number): void {
    if (!this.enableShadow) return;
    const a = this.airBuf;
    if (a.length === 0) return;
    ctx.fillStyle = 'rgba(4, 6, 12, 0.38)';
    for (let i = 0; i < a.length; i++) {
      const m = a[i]!;
      const x = lerp(m.prevX, m.x, alpha);
      const y = lerp(m.prevY, m.y, alpha);
      ctx.beginPath();
      ctx.ellipse(x, y + 40, m.r * 0.82, m.r * 0.2, 0, 0, TAU);
      ctx.fill();
    }
  }

  drawGround(
    ctx: CanvasRenderingContext2D,
    sprites: SpriteCache,
    time: number,
    alpha: number,
  ): void {
    const g = this.groundBuf;
    for (let i = 0; i < g.length; i++) {
      this.drawOne(ctx, g[i]!, sprites, time, alpha);
    }
  }

  drawAir(
    ctx: CanvasRenderingContext2D,
    sprites: SpriteCache,
    time: number,
    alpha: number,
  ): void {
    const a = this.airBuf;
    for (let i = 0; i < a.length; i++) {
      this.drawOne(ctx, a[i]!, sprites, time, alpha);
    }
  }

  drawHealthBars(ctx: CanvasRenderingContext2D, alpha: number): void {
    this.drawBarsForList(ctx, this.groundBuf, alpha);
    this.drawBarsForList(ctx, this.airBuf, alpha);
  }

  private drawOne(
    ctx: CanvasRenderingContext2D,
    m: Monster,
    sprites: SpriteCache,
    time: number,
    alpha: number,
  ): void {
    const x = lerp(m.prevX, m.x, alpha);
    const y = lerp(m.prevY, m.y, alpha);
    const lunge = m.lungeT > 0 ? Math.sin((m.lungeT / 0.22) * Math.PI) * m.r * 0.24 : 0;

    // Ground pixel-soft contact shadow
    if (!m.flying && this.enableShadow) {
      ctx.fillStyle = 'rgba(4, 6, 12, 0.42)';
      ctx.beginPath();
      ctx.ellipse(x, y + m.r * 0.9, m.r * 0.88, m.r * 0.22, 0, 0, TAU);
      ctx.fill();
    }

    const state = this.resolveState(m);
    const animFrame = Math.floor(time * 7 + m.phase * 2) % 3;
    const sprite = sprites.getMonsterSprite(
      m.defId,
      m.r,
      state,
      animFrame,
      m.rank === 'elite' || m.rank === 'boss',
    );

    // Subtle crisp pixel bounce + 0.08s hit squash
    const walkSq = m.freezeT > 0 ? 1 : 1 + Math.sin(time * 7 + m.phase) * 0.045;
    const hitSq = m.squashT > 0 ? 0.14 * (m.squashT / 0.08) : 0;
    const scaleX = 1 / walkSq + hitSq;
    const scaleY = walkSq - hitSq * 0.7;

    // Horn goblin speed aura ring on ground (150px luminous gold dashed circle)
    if (m.defId === 'horn') {
      ctx.save();
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.34)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(x, y, 150, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Swift elite afterimage silhouettes
    if (m.rank === 'elite' && m.affixes.includes('swift')) {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = 0.28;
      ctx.drawImage(
        sprite.canvas,
        x - sprite.anchorX,
        y - 16 - sprite.anchorY,
        sprite.logicalW,
        sprite.logicalH,
      );
      ctx.globalAlpha = 0.14;
      ctx.drawImage(
        sprite.canvas,
        x - sprite.anchorX,
        y - 30 - sprite.anchorY,
        sprite.logicalW,
        sprite.logicalH,
      );
      ctx.restore();
    }

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(Math.round(x), Math.round(y + lunge));
    if (m.phaseT > 0) {
      ctx.globalAlpha = 0.42; // Ghost translucent phase (immune to projectiles)
    }
    if (m.flying) {
      ctx.rotate(Math.sin(time * 2.4 + m.phase) * 0.08);
    }
    ctx.scale(scaleX, scaleY);
    ctx.drawImage(
      sprite.canvas,
      -sprite.anchorX,
      -sprite.anchorY,
      sprite.logicalW,
      sprite.logicalH,
    );
    ctx.restore();

    // Tough elite / Boss luminous cyan pixel shield halo
    if (m.shield > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(x, y, m.r + 7, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Slime King leap charge warning ring & arrow
    if (m.chargeT > 0 && m.leapDist > 0) {
      ctx.save();
      const pulse = 0.55 + 0.45 * Math.sin(time * 24);
      ctx.strokeStyle = PALETTE.hurt;
      ctx.globalAlpha = pulse;
      ctx.lineWidth = 3.2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(x, y, m.r + 12, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      const ty = y + m.leapDist;
      ctx.beginPath();
      ctx.moveTo(x, y + m.r + 6);
      ctx.lineTo(x, ty);
      ctx.moveTo(x - 10, ty - 12);
      ctx.lineTo(x, ty);
      ctx.lineTo(x + 10, ty - 12);
      ctx.stroke();
      ctx.restore();
    }

    // Earth Lord projectile-interception orbiting pixel stones
    if (m.interceptProjectile) {
      ctx.save();
      for (let k = 0; k < 4; k++) {
        const ang = time * 2.2 + (k * TAU) / 4;
        const rx = Math.round(x + Math.cos(ang) * (m.r + 14));
        const ry = Math.round(y + Math.sin(ang) * (m.r * 0.7 + 10));
        ctx.fillStyle = PALETTE.ink;
        ctx.fillRect(rx - 6, ry - 6, 12, 12);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(rx - 4, ry - 4, 8, 8);
        ctx.fillStyle = '#f97316';
        ctx.fillRect(rx - 2, ry - 2, 4, 4);
      }
      ctx.restore();
    }

    // Storm Lord Wind Shield visual
    if (m.tempProjRed > 0) {
      ctx.save();
      ctx.strokeStyle = PALETTE.ice;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, m.r + 11, time * 4, time * 4 + Math.PI * 1.4);
      ctx.stroke();
      ctx.restore();
    }

    // Elite affix visual markers
    if (m.rank === 'elite') {
      for (let a = 0; a < m.affixes.length; a++) {
        const af = m.affixes[a]!;
        if (af === 'unyielding') {
          ctx.save();
          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 2.2;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.ellipse(x, y + 4, m.r * 1.12, m.r * 0.45, 0.25, 0, TAU);
          ctx.stroke();
          ctx.restore();
        } else if (af === 'absorb') {
          ctx.save();
          ctx.strokeStyle = '#a855f7';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(x, y, m.r + 9, time * 3, time * 3 + Math.PI * 1.2);
          ctx.stroke();
          ctx.restore();
        } else if (af === 'split') {
          ctx.save();
          ctx.strokeStyle = '#e9d5ff';
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(x, y - m.r * 0.9);
          ctx.lineTo(x, y + m.r * 0.9);
          ctx.stroke();
          ctx.restore();
        } else if (af === 'regen') {
          ctx.save();
          ctx.fillStyle = PALETTE.poison;
          ctx.font = `900 13px ${FONT_STACK}`;
          ctx.textAlign = 'center';
          const ry = y - m.r - 4 - ((time * 24 + m.id * 7) % 14);
          ctx.fillText('+', x + m.r * 0.6, ry);
          ctx.restore();
        } else if (af === 'frenzy' && m.enraged) {
          ctx.save();
          ctx.strokeStyle = PALETTE.hurt;
          ctx.lineWidth = 2.6;
          const ax = x + m.r * 0.75;
          const ay = y - m.r * 0.85;
          ctx.beginPath();
          ctx.moveTo(ax - 5, ay - 5);
          ctx.lineTo(ax + 5, ay + 5);
          ctx.moveTo(ax + 5, ay - 5);
          ctx.lineTo(ax - 5, ay + 5);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // Stun orbiting pixel stars
    if (m.stunT > 0) {
      for (let s = 0; s < 2; s++) {
        const ang = time * 6.5 + s * Math.PI;
        drawStarSmall(
          ctx,
          x + Math.cos(ang) * m.r * 0.72,
          y - m.r * 1.25 + Math.sin(ang) * m.r * 0.18,
          5.5,
          PALETTE.gold,
        );
      }
    }

    // Burn flickering pixel flame blocks on top
    if (m.burnT > 0) {
      const fx = Math.round(x - m.r * 0.18 + Math.sin(time * 14 + m.phase) * 3);
      const fy = Math.round(y - m.r * 0.88);
      ctx.fillStyle = PALETTE.fire;
      ctx.fillRect(fx - 4, fy - 8, 8, 8);
      ctx.fillRect(fx - 2, fy - 13, 4, 5);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(fx - 2, fy - 6, 4, 5);
    }
  }

  private drawBarsForList(
    ctx: CanvasRenderingContext2D,
    list: readonly Monster[],
    alpha: number,
  ): void {
    for (let i = 0; i < list.length; i++) {
      const m = list[i]!;
      if (m.rank === 'boss') continue;
      const showBar = m.rank === 'elite' || m.hp < m.maxHp || m.shield > 0;
      if (!showBar) continue;

      const x = Math.round(lerp(m.prevX, m.x, alpha));
      const y = Math.round(lerp(m.prevY, m.y, alpha));
      const w = Math.round(m.rank === 'elite' ? Math.max(54, m.r * 1.8) : Math.max(30, m.r * 1.45));
      const h = m.rank === 'elite' ? 7 : 5;
      const bx = Math.round(x - w * 0.5);
      const by = Math.round(y - m.r - (m.rank === 'elite' ? 28 : 13));

      // Crisp pixel HP track
      ctx.fillStyle = PALETTE.ink;
      ctx.fillRect(bx - 1, by - 1, w + 2, h + 2);
      ctx.fillStyle = '#141926';
      ctx.fillRect(bx, by, w, h);

      const hpRatio = m.maxHp > 0 ? Math.max(0, m.hp / m.maxHp) : 0;
      if (hpRatio > 0) {
        const fw = Math.max(2, Math.round(w * hpRatio));
        ctx.fillStyle = PALETTE.hurt;
        ctx.fillRect(bx, by, fw, h);
        ctx.fillStyle = '#fca5a5';
        ctx.fillRect(bx, by, fw, 1.5);
      }

      if (m.shield > 0) {
        const shDenom = Math.max(1, m.maxHp);
        const shRatio = Math.min(1, m.shield / shDenom);
        const sw = Math.max(3, Math.round(w * shRatio));
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(bx, by, sw, h);
        ctx.fillStyle = '#bae6fd';
        ctx.fillRect(bx, by, sw, 1.5);
        const iconSize = m.rank === 'elite' ? 7 : 5.6;
        drawShieldIcon(ctx, bx - iconSize - 2, by + h * 0.5, iconSize);
      }

      // Elite affix label beneath HP bar
      if (m.rank === 'elite' && m.affixes.length > 0) {
        ctx.font = `800 11px ${FONT_STACK}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.lineWidth = 3;
        ctx.strokeStyle = PALETTE.ink;
        let label = '';
        for (let k = 0; k < m.affixes.length; k++) {
          if (k > 0) label += '·';
          label += ELITE_AFFIXES[m.affixes[k]!]?.name ?? m.affixes[k];
        }
        ctx.strokeText(label, x, by + h + 2);
        ctx.fillStyle = PALETTE.gold;
        ctx.fillText(label, x, by + h + 2);
      }
    }
  }
}
