import { lerp, TAU } from '../../core/math';
import { PULSE_EVO_SEAR } from '../../data/skills/pulse';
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

    // Split elite twin-cell mitosis ghosts pulsing subtly behind the body (replaces crude dashed cut line!)
    if (m.rank === 'elite' && m.affixes.includes('split')) {
      const splitOffset = 7 + Math.sin(time * 5.2 + m.phase) * 3.5;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = 0.26;
      ctx.drawImage(
        sprite.canvas,
        Math.round(x - splitOffset - sprite.anchorX),
        Math.round(y + lunge - sprite.anchorY),
        sprite.logicalW,
        sprite.logicalH,
      );
      ctx.drawImage(
        sprite.canvas,
        Math.round(x + splitOffset - sprite.anchorX),
        Math.round(y + lunge - sprite.anchorY),
        sprite.logicalW,
        sprite.logicalH,
      );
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

    // Elite affix visual markers (modern dark-pixel animated VFX, zero crude dashed lines!)
    if (m.rank === 'elite') {
      for (let a = 0; a < m.affixes.length; a++) {
        const af = m.affixes[a]!;
        if (af === 'unyielding') {
          // Golden-amber super-armor aura ring + 4 orbiting pixel bastion studs
          ctx.save();
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.ellipse(x, y + m.r * 0.58, m.r * 1.12, m.r * 0.34, 0, 0, TAU);
          ctx.stroke();
          for (let k = 0; k < 4; k++) {
            const ang = time * 2.2 + (k * TAU) / 4;
            const px = Math.round(x + Math.cos(ang) * (m.r * 1.12));
            const py = Math.round(y + m.r * 0.58 + Math.sin(ang) * (m.r * 0.34));
            ctx.fillStyle = '#fef08a';
            ctx.fillRect(px - 2, py - 2, 5, 5);
          }
          ctx.restore();
        } else if (af === 'absorb') {
          // Twin counter-rotating violet projectile-absorption arcs
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = 'rgba(192, 132, 252, 0.85)';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(x, y, m.r + 9, time * 3.2, time * 3.2 + Math.PI * 0.85);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(129, 140, 248, 0.75)';
          ctx.beginPath();
          ctx.arc(x, y, m.r + 9, time * 3.2 + Math.PI, time * 3.2 + Math.PI * 1.85);
          ctx.stroke();
          ctx.restore();
        } else if (af === 'split') {
          // Twin violet-cyan mitosis nuclei orbiting left & right (paired with subtle twin silhouette behind sprite)
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          for (let k = 0; k < 2; k++) {
            const ang = time * 3.6 + k * Math.PI + m.phase;
            const nx = Math.round(x + Math.cos(ang) * (m.r * 0.96));
            const ny = Math.round(y + Math.sin(ang) * (m.r * 0.44));
            ctx.fillStyle = k === 0 ? 'rgba(216, 180, 254, 0.45)' : 'rgba(125, 211, 252, 0.45)';
            ctx.beginPath();
            ctx.arc(nx, ny, 6.5, 0, TAU);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(nx - 2, ny - 2, 4, 4);
          }
          ctx.restore();
        } else if (af === 'regen') {
          // Rising crisp emerald pixel crosses (pure pixel blocks, no raw text '+')
          ctx.save();
          for (let k = 0; k < 2; k++) {
            const rise = ((time * 1.1 + k * 0.5 + m.id * 0.17) % 1 + 1) % 1;
            const rx = Math.round(x + (k === 0 ? m.r * 0.58 : -m.r * 0.52));
            const ry = Math.round(y - m.r * 0.25 - rise * 22);
            ctx.globalAlpha = 1 - rise * 0.75;
            ctx.fillStyle = '#22c55e';
            ctx.fillRect(rx - 1, ry - 4, 3, 9);
            ctx.fillRect(rx - 4, ry - 1, 9, 3);
            ctx.fillStyle = '#bbf7d0';
            ctx.fillRect(rx, ry, 1, 1);
          }
          ctx.restore();
        } else if (af === 'frenzy' && m.enraged) {
          // Blazing crimson rage pulse + rising pixel embers around enraged elite
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const pulse = 0.55 + 0.35 * Math.sin(time * 14);
          ctx.strokeStyle = `rgba(244, 63, 94, ${pulse.toFixed(2)})`;
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.ellipse(x, y + m.r * 0.65, m.r * 1.05, m.r * 0.32, 0, 0, TAU);
          ctx.stroke();
          for (let k = 0; k < 4; k++) {
            const rise = ((time * 1.8 + k * 0.25 + m.phase) % 1 + 1) % 1;
            const ex = Math.round(x + Math.sin(k * 2.1 + time * 4) * m.r * 0.72);
            const ey = Math.round(y + m.r * 0.4 - rise * (m.r * 1.5));
            ctx.fillStyle = k % 2 === 0 ? '#fb7185' : '#fde047';
            ctx.globalAlpha = (1 - rise) * 0.9;
            ctx.fillRect(ex - 2, ey - 2, 4, 4);
          }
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
      // Three heat chevrons at the feet stay visible under the beam, including on bosses.
      const sear = m.vulns.find((v) => v.source === 'pulse.sear');
      if (sear) {
        const heat = sear.pct / PULSE_EVO_SEAR.cap;
        ctx.save();
        ctx.translate(
          Math.round(lerp(m.prevX, m.x, alpha)),
          Math.round(lerp(m.prevY, m.y, alpha) + m.r * 0.8),
        );
        ctx.globalAlpha = Math.min(1, sear.remaining / 0.24);
        ctx.lineWidth = 2;
        ctx.strokeStyle = PALETTE.ink;
        for (let j = -1; j <= 1; j++) {
          const x = j * 11;
          const lit = heat > (j + 1) / 3;
          ctx.fillStyle = heat >= 1 ? '#ffe154' : lit ? '#ff5376' : '#622643';
          ctx.beginPath();
          ctx.moveTo(x - 5, -6);
          ctx.lineTo(x, -3);
          ctx.lineTo(x + 5, -6);
          ctx.lineTo(x + 5, 1);
          ctx.lineTo(x, 5);
          ctx.lineTo(x - 5, 1);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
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
