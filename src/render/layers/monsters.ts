import { lerp, TAU } from '../../core/math';
import { ELITE_AFFIXES } from '../../data/affixes';
import type { Monster, WorldReadonlyView } from '../../sim/types';
import { drawShieldIcon, drawStarSmall, FONT_STACK, roundedRect } from '../doodle';
import { PALETTE } from '../palette';
import type { SpriteCache, SpriteVisualState } from '../spriteCache';

/**
 * Renders ground monsters (y-sorted via zero-alloc insertion sort) and flying monsters
 * using pre-rendered offscreen sprites from SpriteCache.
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
    ctx.fillStyle = 'rgba(0,0,0,0.09)';
    for (let i = 0; i < a.length; i++) {
      const m = a[i]!;
      const x = lerp(m.prevX, m.x, alpha);
      const y = lerp(m.prevY, m.y, alpha);
      ctx.beginPath();
      ctx.ellipse(x, y + 42, m.r * 0.8, m.r * 0.18, 0, 0, TAU);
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

    // Ground shadow
    if (!m.flying && this.enableShadow) {
      ctx.fillStyle = 'rgba(0,0,0,0.10)';
      ctx.beginPath();
      ctx.ellipse(x, y + m.r * 0.92, m.r * 0.9, m.r * 0.2, 0, 0, TAU);
      ctx.fill();
    }

    const state = this.resolveState(m);
    const boilFrame = Math.floor(time * 8 + m.phase * 2) % 3;
    const sprite = sprites.getMonsterSprite(
      m.defId,
      m.r,
      state,
      boilFrame,
      m.rank === 'elite' || m.rank === 'boss',
    );

    // Squash & stretch (walking bounce + 0.08s hit squash per 05 §6)
    const walkSq = m.freezeT > 0 ? 1 : 1 + Math.sin(time * 7 + m.phase) * 0.055;
    const hitSq = m.squashT > 0 ? 0.12 * (m.squashT / 0.08) : 0;
    const scaleX = 1 / walkSq + hitSq;
    const scaleY = walkSq - hitSq * 0.7;

    // Horn goblin speed aura ring on ground (150px dashed circle per 04 §2)
    if (m.defId === 'horn') {
      ctx.save();
      ctx.strokeStyle = 'rgba(26,26,26,0.28)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(x, y, 150, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Swift elite afterimage silhouettes (04 §3)
    if (m.rank === 'elite' && m.affixes.includes('swift')) {
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.drawImage(
        sprite.canvas,
        x - sprite.anchorX,
        y - 16 - sprite.anchorY,
        sprite.logicalW,
        sprite.logicalH,
      );
      ctx.globalAlpha = 0.12;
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
    ctx.translate(x, y + lunge);
    if (m.phaseT > 0) {
      ctx.globalAlpha = 0.42; // Ghost translucent phase (immune to projectiles)
    }
    if (m.flying) {
      ctx.rotate(Math.sin(time * 2.4 + m.phase) * 0.1);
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

    // Tough elite / Boss shield dashed halo
    if (m.shield > 0) {
      ctx.save();
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(x, y, m.r + 6, 0, TAU);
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
      // Downward leap indicator arrow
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

    // Earth Lord projectile-interception orbiting stone barrier
    if (m.interceptProjectile) {
      ctx.save();
      ctx.strokeStyle = PALETTE.ink;
      ctx.fillStyle = '#c8c3b8';
      ctx.lineWidth = 2;
      for (let k = 0; k < 4; k++) {
        const ang = time * 2.2 + (k * TAU) / 4;
        const rx = x + Math.cos(ang) * (m.r + 12);
        const ry = y + Math.sin(ang) * (m.r * 0.7 + 10);
        ctx.beginPath();
        ctx.arc(rx, ry, 6, 0, TAU);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Storm Lord Wind Shield visual
    if (m.tempProjRed > 0) {
      ctx.save();
      ctx.strokeStyle = PALETTE.ice;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, m.r + 10, time * 4, time * 4 + Math.PI * 1.4);
      ctx.stroke();
      ctx.restore();
    }

    // Elite affix visual markers (04 §3: unyielding chains, absorb swirl, split crack, frenzy anger)
    if (m.rank === 'elite') {
      for (let a = 0; a < m.affixes.length; a++) {
        const af = m.affixes[a]!;
        if (af === 'unyielding') {
          ctx.save();
          ctx.strokeStyle = PALETTE.ink;
          ctx.lineWidth = 2.4;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.ellipse(x, y + 4, m.r * 1.1, m.r * 0.45, 0.25, 0, TAU);
          ctx.stroke();
          ctx.restore();
        } else if (af === 'absorb') {
          ctx.save();
          ctx.strokeStyle = PALETTE.ink;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(x, y, m.r + 9, time * 3, time * 3 + Math.PI * 1.2);
          ctx.stroke();
          ctx.restore();
        } else if (af === 'split') {
          ctx.save();
          ctx.strokeStyle = PALETTE.ink;
          ctx.lineWidth = 2.4;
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

    // Stun orbiting stars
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

    // Burn flickering flame doodle on top
    if (m.burnT > 0) {
      ctx.save();
      ctx.fillStyle = PALETTE.fire;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 1.8;
      const fx = x - m.r * 0.22 + Math.sin(time * 14 + m.phase) * 3;
      const fy = y - m.r * 0.85;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.quadraticCurveTo(fx + 6.5, fy - 9, fx + 2, fy - 15);
      ctx.quadraticCurveTo(fx - 5.5, fy - 8, fx, fy);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawBarsForList(
    ctx: CanvasRenderingContext2D,
    list: readonly Monster[],
    alpha: number,
  ): void {
    for (let i = 0; i < list.length; i++) {
      const m = list[i]!;
      if (m.rank === 'boss') continue; // Boss uses dedicated top HUD bar
      const showBar = m.rank === 'elite' || m.hp < m.maxHp || m.shield > 0;
      if (!showBar) continue;

      const x = lerp(m.prevX, m.x, alpha);
      const y = lerp(m.prevY, m.y, alpha);
      const w = m.rank === 'elite' ? Math.max(54, m.r * 1.8) : Math.max(30, m.r * 1.45);
      const h = m.rank === 'elite' ? 7 : 5;
      const bx = x - w * 0.5;
      const by = y - m.r - (m.rank === 'elite' ? 28 : 12);

      ctx.fillStyle = PALETTE.white;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 1.8;
      roundedRect(ctx, bx, by, w, h, 3);
      ctx.fill();
      ctx.stroke();

      const hpRatio = m.maxHp > 0 ? Math.max(0, m.hp / m.maxHp) : 0;
      if (hpRatio > 0) {
        ctx.fillStyle = PALETTE.hurt;
        roundedRect(ctx, bx + 1.2, by + 1.2, Math.max(2, (w - 2.4) * hpRatio), h - 2.4, 2);
        ctx.fill();
      }

      if (m.shield > 0) {
        const shDenom = Math.max(1, m.maxHp);
        const shRatio = Math.min(1, m.shield / shDenom);
        ctx.fillStyle = '#6cd2ff';
        roundedRect(ctx, bx + 1.2, by + 1.2, Math.max(3, (w - 2.4) * shRatio), h - 2.4, 2);
        ctx.fill();
        // Shield crest icon to the left of the HP bar; disappears when shield breaks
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
