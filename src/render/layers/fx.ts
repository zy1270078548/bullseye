import { clamp, TAU } from '../../core/math';
import { SIM_LIMITS } from '../../config/quality';
import type { Element, SimEvents, WorldReadonlyView } from '../../sim/types';
import { FONT_STACK } from '../doodle';
import { NumberAtlas, type NumberColorKey } from '../numberAtlas';
import { PALETTE } from '../palette';

interface Particle {
  alive: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  age: number;
  dur: number;
  color: string;
}

interface FloatingText {
  alive: boolean;
  targetId: number;
  x: number;
  y: number;
  vy: number;
  age: number;
  dur: number;
  amount: number;
  text: string;
  color: string;
  colorKey: NumberColorKey | null;
  size: number;
  isCrit: boolean;
  isDot: boolean;
}

interface RingFx {
  alive: boolean;
  x: number;
  y: number;
  maxR: number;
  age: number;
  dur: number;
  color: string;
  fillGlow: boolean;
  isFireBlast?: boolean;
}

interface LightningBoltFx {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  isSkyBolt: boolean;
  age: number;
  dur: number;
}

const MERGE_WINDOW_SEC = 0.15;

function formatDamageNumber(n: number): string {
  if (n >= 10000) {
    return `${(n / 10000).toFixed(1)}万`;
  }
  return String(Math.round(n));
}

/**
 * Pure visual FX system for modern dark indie pixel-art combat:
 * crisp pixel-snapped square particles, glowing shockwave rings, luminous electric violet lightning,
 * merged damage numbers, screen shake, Boss intro banner, and low-wall pulse.
 */
export class FxLayer {
  private readonly particles: Particle[] = [];
  private readonly texts: FloatingText[] = [];
  private readonly rings: RingFx[] = [];
  private readonly bolts: LightningBoltFx[] = [];
  private readonly numberAtlas = new NumberAtlas();
  private maxParticles = 600;
  private wallYRef = 760;

  showDamageNumbers = true;
  screenShakeEnabled = true;
  enablePostFx = true;

  shakeMag = 0;
  shakeT = 0;
  wallRedFlash = 0;
  levelUpFlashT = 0;
  whiteFlashT = 0;
  bossIntroT = 0;
  bossIntroName = '';

  private unsubs: Array<() => void> = [];
  private readonly lastStatusImmuneAt = new Map<number, number>();
  private fxClock = 0;

  invalidateCaches(): void {
    this.numberAtlas.clear();
  }

  bindWorld(world: WorldReadonlyView): void {
    this.unbind();
    this.clear();
    this.wallYRef = world.layout.WALL_Y;

    this.unsubs.push(
      world.events.on('hit', (ev) => this.onHit(ev)),
      world.events.on('immune', (ev) => {
        if (ev.reason === 'status') {
          const prev = this.lastStatusImmuneAt.get(ev.targetId) ?? -99;
          if (this.fxClock - prev < 0.75) return;
          this.lastStatusImmuneAt.set(ev.targetId, this.fxClock);
          this.spawnLabel(ev.x, ev.y - 22, '免控', '#94a3b8', 13, null);
        } else {
          this.spawnLabel(ev.x, ev.y - 16, '免疫', '#cbd5e1', 16, null);
        }
      }),
      world.events.on('intercept', (ev) => this.spawnLabel(ev.x, ev.y - 16, '拦截', '#cbd5e1', 16, null)),
      world.events.on('kill', (ev) => this.onKill(ev)),
      world.events.on('explosion', (ev) => this.onExplosion(ev)),
      world.events.on('lightning', (ev) => this.onLightning(ev)),
      world.events.on('shake', (ev) => this.addShake(ev.amount)),
      world.events.on('wallHit', (ev) => this.onWallHit(ev)),
      world.events.on('levelUp', () => {
        this.levelUpFlashT = 0.65;
      }),
      world.events.on('crateOpened', (ev) => {
        this.levelUpFlashT = 0.55;
        this.addShake(5);
        this.rings.push({
          alive: true,
          x: ev.x,
          y: ev.y,
          maxR: 72,
          age: 0,
          dur: 0.36,
          color: PALETTE.gold,
          fillGlow: true,
        });
        this.spawnLabel(ev.x, ev.y - 24, `${ev.icon} ${ev.name}`, PALETTE.gold, 21, null);
      }),
      world.events.on('fusionUnlocked', (ev) => {
        this.levelUpFlashT = 0.85;
        this.addShake(7);
        this.spawnLabel(270, this.wallYRef - 240, `元素融合 · ${ev.name}`, PALETTE.gold, 26, null);
      }),
      world.events.on('bossIntro', (ev) => {
        this.addShake(10);
        this.bossIntroT = 1.25;
        this.bossIntroName = ev.name;
      }),
      world.events.on('bossPhase', (ev) => {
        this.addShake(9);
        this.wallRedFlash = 0.65;
        this.spawnLabel(ev.x, ev.y - 54, '狂暴！', PALETTE.hurt, 26, null);
      }),
      world.events.on('heal', (ev) => {
        this.spawnLabel(ev.x, ev.y - 18, `+${ev.amount}`, PALETTE.poison, 16, 'poison');
      }),
    );
  }

  unbind(): void {
    for (let i = 0; i < this.unsubs.length; i++) {
      this.unsubs[i]!();
    }
    this.unsubs.length = 0;
  }

  clear(): void {
    this.particles.length = 0;
    this.texts.length = 0;
    this.rings.length = 0;
    this.bolts.length = 0;
    this.lastStatusImmuneAt.clear();
    this.fxClock = 0;
    this.shakeMag = 0;
    this.shakeT = 0;
    this.wallRedFlash = 0;
    this.levelUpFlashT = 0;
    this.whiteFlashT = 0;
    this.bossIntroT = 0;
    this.bossIntroName = '';
  }

  setMaxParticles(limit: number): void {
    this.maxParticles = limit;
  }

  addShake(amount: number): void {
    if (!this.screenShakeEnabled) return;
    if (amount > this.shakeMag) this.shakeMag = amount;
    this.shakeT = Math.max(this.shakeT, 0.25);
  }

  getShakeOffset(): { x: number; y: number } {
    if (!this.screenShakeEnabled || this.shakeT <= 0 || this.shakeMag <= 0.1) return { x: 0, y: 0 };
    const k = clamp(this.shakeT / 0.25, 0, 1);
    const amp = this.shakeMag * k;
    return {
      x: Math.round((Math.random() * 2 - 1) * amp),
      y: Math.round((Math.random() * 2 - 1) * amp),
    };
  }

  update(dt: number): void {
    this.fxClock += dt;
    if (this.shakeT > 0) {
      this.shakeT = Math.max(0, this.shakeT - dt);
      if (this.shakeT <= 0) this.shakeMag = 0;
    }
    if (this.wallRedFlash > 0) {
      this.wallRedFlash = Math.max(0, this.wallRedFlash - dt * 2.2);
    }
    if (this.levelUpFlashT > 0) {
      this.levelUpFlashT = Math.max(0, this.levelUpFlashT - dt);
    }
    if (this.whiteFlashT > 0) {
      this.whiteFlashT = Math.max(0, this.whiteFlashT - dt);
    }
    if (this.bossIntroT > 0) {
      this.bossIntroT = Math.max(0, this.bossIntroT - dt);
    }

    let bi = 0;
    while (bi < this.bolts.length) {
      const b = this.bolts[bi]!;
      b.age += dt;
      if (b.age >= b.dur) {
        const last = this.bolts.pop()!;
        if (bi < this.bolts.length) this.bolts[bi] = last;
      } else {
        bi++;
      }
    }

    let i = 0;
    while (i < this.particles.length) {
      const p = this.particles[i]!;
      p.age += dt;
      if (p.age >= p.dur) {
        const last = this.particles.pop()!;
        if (i < this.particles.length) this.particles[i] = last;
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.93;
        p.vy *= 0.93;
        i++;
      }
    }

    i = 0;
    while (i < this.rings.length) {
      const r = this.rings[i]!;
      r.age += dt;
      if (r.age >= r.dur) {
        const last = this.rings.pop()!;
        if (i < this.rings.length) this.rings[i] = last;
      } else {
        i++;
      }
    }

    i = 0;
    while (i < this.texts.length) {
      const t = this.texts[i]!;
      t.age += dt;
      if (t.age >= t.dur) {
        const last = this.texts.pop()!;
        if (i < this.texts.length) this.texts[i] = last;
      } else {
        t.y += t.vy * dt;
        t.vy *= 0.95;
        i++;
      }
    }
  }

  drawTopEffects(ctx: CanvasRenderingContext2D): void {
    // Luminous explosion & shockwave rings (concept-art concentric additive glow + heat ring)
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i]!;
      const k = clamp(r.age / r.dur, 0, 1);
      const curR = r.maxR * (0.3 + 0.7 * Math.sqrt(k));
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (1 - k) * 0.9;
      if (r.fillGlow && k < 0.55) {
        const g = ctx.createRadialGradient(r.x, r.y, 2, r.x, r.y, curR);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.35, r.color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.globalAlpha = (0.55 - k) * 0.78;
        ctx.beginPath();
        ctx.arc(r.x, r.y, curR, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = (1 - k) * 0.9;
      }
      // Symmetrical 360-degree radial pixel starburst + flying spark streaks for fire blasts!
      if (r.isFireBlast) {
        const seed = r.x * 0.07 + r.y * 0.11;
        // 1. Expanding 360-degree scalloped flame core (bright yellow-white -> orange -> crimson)
        if (k < 0.72) {
          const blastA = clamp((0.72 - k) / 0.55, 0, 1);
          const petals = 10;
          const outerR = curR * (0.86 + 0.16 * k);
          const innerR = curR * (0.48 - 0.14 * k);
          ctx.save();
          ctx.globalAlpha = blastA * 0.88;
          ctx.fillStyle = '#f97316';
          ctx.beginPath();
          for (let p = 0; p < petals * 2; p++) {
            const ang = (p / (petals * 2)) * TAU + seed;
            const rad = p % 2 === 0 ? outerR * (0.88 + 0.2 * Math.sin(p * 2.3 + seed)) : innerR;
            const px = Math.round(r.x + Math.cos(ang) * rad);
            const py = Math.round(r.y + Math.sin(ang) * rad);
            if (p === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();

          // White-gold hot center flash in early frames
          if (k < 0.45) {
            const coreR = curR * (0.52 - k * 0.6);
            ctx.globalAlpha = clamp((0.45 - k) / 0.45, 0, 1) * 0.95;
            ctx.fillStyle = '#fef08a';
            ctx.beginPath();
            ctx.arc(r.x, r.y, Math.max(4, coreR), 0, TAU);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(r.x, r.y, Math.max(2, coreR * 0.52), 0, TAU);
            ctx.fill();
          }
          ctx.restore();
        }

        // 2. Omnidirectional blazing spark streaks shooting outward (火花四溅)
        if (k < 0.92) {
          const sparkA = clamp((0.92 - k) / 0.72, 0, 1);
          const streakCount = 14;
          ctx.save();
          ctx.lineCap = 'round';
          for (let s = 0; s < streakCount; s++) {
            const ang = (s / streakCount) * TAU + seed + Math.sin(s * 3.7) * 0.16;
            const speedVar = 0.82 + ((s * 37) % 10) * 0.045;
            const tailR = curR * (0.35 + k * 0.62) * speedVar;
            const headR = curR * (0.68 + k * 0.72) * speedVar;
            const x0 = r.x + Math.cos(ang) * tailR;
            const y0 = r.y + Math.sin(ang) * tailR;
            const x1 = r.x + Math.cos(ang) * headR;
            const y1 = r.y + Math.sin(ang) * headR;

            ctx.globalAlpha = sparkA * 0.92;
            ctx.strokeStyle = s % 2 === 0 ? '#fef08a' : '#fb923c';
            ctx.lineWidth = (s % 3 === 0 ? 3.2 : 2.2) * (1 - k * 0.45);
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.lineTo(x1, y1);
            ctx.stroke();

            // Crisp glowing pixel spark head
            const hs = s % 2 === 0 ? 4 : 3;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(Math.round(x1 - hs * 0.5), Math.round(y1 - hs * 0.5), hs, hs);
          }
          ctx.restore();
        }
      }
      // Outer bloom ring
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 7 * (1 - k * 0.45);
      ctx.beginPath();
      ctx.arc(r.x, r.y, curR, 0, TAU);
      ctx.stroke();

      // Inner crisp hot ring
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2.4 * (1 - k * 0.55);
      ctx.beginPath();
      ctx.arc(r.x, r.y, curR * 0.78, 0, TAU);
      ctx.stroke();

      // Cardinal spark ticks like concept art fireball blast ring
      if (k < 0.75) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        for (let s = 0; s < 6; s++) {
          const ang = (s / 6) * TAU + r.x * 0.03;
          const x0 = r.x + Math.cos(ang) * (curR * 0.92);
          const y0 = r.y + Math.sin(ang) * (curR * 0.92);
          const x1 = r.x + Math.cos(ang) * (curR * 1.18);
          const y1 = r.y + Math.sin(ang) * (curR * 1.18);
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Crisp pixel-snapped square burst particles
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i]!;
      const k = clamp(p.age / p.dur, 0, 1);
      const sz = Math.max(2, Math.round(p.r * 2 * (1 - k * 0.45)));
      const px = Math.round(p.x - sz * 0.5);
      const py = Math.round(p.y - sz * 0.5);
      ctx.save();
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = PALETTE.ink;
      ctx.fillRect(px - 1, py - 1, sz + 2, sz + 2);
      ctx.fillStyle = p.color;
      ctx.fillRect(px, py, sz, sz);
      ctx.restore();
    }

    // Jagged electric lightning bolts
    for (let i = 0; i < this.bolts.length; i++) {
      const b = this.bolts[i]!;
      const alpha = 1 - clamp(b.age / b.dur, 0, 1);
      this.drawJaggedBolt(ctx, b.x1, b.y1, b.x2, b.y2, alpha, b.isSkyBolt ? 1.05 : 0.78);
    }

    // Level-up golden arcane beam behind/over wizard
    if (this.levelUpFlashT > 0) {
      const k = clamp(this.levelUpFlashT / 0.65, 0, 1);
      ctx.save();
      ctx.globalAlpha = k * 0.32;
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(220, 0, 100, 1200);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(245, 0, 50, 1200);
      ctx.restore();
    }
  }

  drawDamageNumbers(ctx: CanvasRenderingContext2D): void {
    if (!this.showDamageNumbers || this.texts.length === 0) return;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = PALETTE.ink;

    for (let i = 0; i < this.texts.length; i++) {
      const t = this.texts[i]!;
      const k = clamp(t.age / t.dur, 0, 1);
      ctx.globalAlpha = k < 0.7 ? 1 : (1 - k) / 0.3;
      const scale = t.age < 0.08 ? 0.85 + (t.age / 0.08) * 0.25 : 1;
      const fontSize = Math.round(t.size * scale);

      if (t.colorKey && this.numberAtlas.drawCentered(ctx, t.text, t.x, t.y, fontSize, t.colorKey)) {
        continue;
      }

      ctx.font = `900 ${fontSize}px ${FONT_STACK}`;
      ctx.lineWidth = Math.max(3.5, fontSize * 0.2);
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }

    ctx.restore();
  }

  drawPostFx(ctx: CanvasRenderingContext2D, w: number, h: number, wallRatio: number, time: number): void {
    // Boss intro dramatic vignette + dark pixel banner
    if (this.bossIntroT > 0) {
      const k = clamp(this.bossIntroT / 1.25, 0, 1);
      const fade = k < 0.25 ? k / 0.25 : 1;
      ctx.save();
      if (this.enablePostFx) {
        const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.18, w * 0.5, h * 0.45, h * 0.72);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, `rgba(9,13,22,${(0.62 * fade).toFixed(3)})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }

      ctx.globalAlpha = fade;
      ctx.fillStyle = 'rgba(15, 20, 34, 0.94)';
      ctx.fillRect(0, h * 0.37, w, 92);
      ctx.fillStyle = PALETTE.hurt;
      ctx.fillRect(0, h * 0.37, w, 3);
      ctx.fillRect(0, h * 0.37 + 89, w, 3);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 17px ${FONT_STACK}`;
      ctx.fillStyle = PALETTE.hurt;
      ctx.fillText('— BOSS 来袭 —', w * 0.5, h * 0.37 + 27);

      ctx.font = `900 32px ${FONT_STACK}`;
      ctx.fillStyle = PALETTE.gold;
      ctx.fillText(this.bossIntroName, w * 0.5, h * 0.37 + 63);
      ctx.restore();
    }

    if (!this.enablePostFx) return;

    if (this.whiteFlashT > 0) {
      ctx.save();
      ctx.fillStyle = '#e0f2fe';
      ctx.globalAlpha = clamp(this.whiteFlashT / 0.22, 0, 1) * 0.42;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    let alpha = this.wallRedFlash * 0.45;
    if (wallRatio > 0 && wallRatio < 0.25) {
      alpha = Math.max(alpha, 0.16 + 0.12 * Math.sin(time * 5.5));
    }
    if (alpha <= 0.01) return;

    ctx.save();
    ctx.strokeStyle = PALETTE.hurt;
    ctx.globalAlpha = clamp(alpha, 0, 0.55);
    ctx.lineWidth = 20;
    ctx.strokeRect(0, 0, w, h);
    ctx.restore();
  }

  private onHit(ev: SimEvents['hit']): void {
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i]!;
      if (t.targetId === ev.targetId && t.age <= MERGE_WINDOW_SEC && t.isDot === ev.isDot) {
        t.amount += ev.amount;
        t.isCrit = t.isCrit || ev.isCrit;
        t.text = (t.isCrit ? '★' : '') + formatDamageNumber(t.amount);
        if (t.isCrit) {
          t.color = PALETTE.gold;
          t.colorKey = 'gold';
          t.size = 26;
        } else if (ev.isBig) {
          t.color = PALETTE.hurt;
          t.colorKey = 'hurt';
          t.size = 28;
        }
        return;
      }
    }

    if (this.texts.length >= SIM_LIMITS.maxDamageNumbers) {
      this.texts.shift();
    }

    const colorKey: NumberColorKey = ev.isCrit
      ? 'gold'
      : ev.isBig
        ? 'hurt'
        : ev.isDot
          ? 'fire'
          : 'white';
    const color =
      colorKey === 'gold'
        ? PALETTE.gold
        : colorKey === 'hurt'
          ? PALETTE.hurt
          : colorKey === 'fire'
            ? PALETTE.fire
            : PALETTE.white;
    const size = ev.isBig ? 28 : ev.isCrit ? 26 : ev.isDot ? 15 : 20;
    this.texts.push({
      alive: true,
      targetId: ev.targetId,
      x: ev.x + (Math.random() * 18 - 9),
      y: ev.y - 14 + (Math.random() * 8 - 4),
      vy: -42,
      age: 0,
      dur: 0.7,
      amount: ev.amount,
      text: (ev.isCrit ? '★' : '') + formatDamageNumber(ev.amount),
      color,
      colorKey,
      size,
      isCrit: ev.isCrit,
      isDot: ev.isDot,
    });

    // Stay after damage merging so the multi-hit finale produces one burst per target.
    if (ev.source === 'pulse.waveFinale') {
      this.spawnBurst(ev.x, ev.y, 6, '#ffe475', 240, 0.3, 3.8);
    } else if (!ev.isDot) {
      const pColor = this.elementColor(ev.element);
      this.spawnBurst(ev.x, ev.y, ev.element === 'ice' ? 4 : 2, pColor, 105, 0.24, 2.8);
    }
  }

  private onKill(ev: SimEvents['kill']): void {
    const count = ev.rank === 'boss' ? 26 : ev.rank === 'elite' ? 14 : 7;
    const burstColor =
      ev.rank === 'boss' ? PALETTE.gold : ev.rank === 'elite' ? '#c084fc' : '#86efac';
    this.spawnBurst(ev.x, ev.y, count, burstColor, 165, 0.42, 3.8);
    if (ev.rank === 'elite' || ev.rank === 'boss') {
      this.rings.push({
        alive: true,
        x: ev.x,
        y: ev.y,
        maxR: ev.rank === 'boss' ? 150 : 68,
        age: 0,
        dur: 0.38,
        color: ev.rank === 'boss' ? PALETTE.gold : '#c084fc',
        fillGlow: true,
      });
      if (ev.rank === 'boss') this.addShake(14);
    }
  }

  private onExplosion(ev: SimEvents['explosion']): void {
    const isGrenade = ev.skillId === 'grenade';
    const isFiery = ev.element === 'fire' || isGrenade;
    const color = isGrenade ? '#f97316' : this.elementColor(ev.element);
    this.rings.push({
      alive: true,
      x: ev.x,
      y: ev.y,
      maxR: ev.r,
      age: 0,
      dur: isFiery ? 0.36 : 0.3,
      color,
      fillGlow: isFiery || ev.element === 'arcane' || ev.element === 'ice',
      isFireBlast: isFiery,
    });
    if (isGrenade) {
      // Punchy concussive bomb detonation: blazing shrapnel sparks + dark iron/smoke debris
      if (ev.r >= 65) this.addShake(3.5);
      this.spawnBurst(ev.x, ev.y, 12, '#fef08a', 240, 0.32, 3.4);
      this.spawnBurst(ev.x, ev.y, 10, '#fb923c', 185, 0.4, 4.4);
      this.spawnBurst(ev.x, ev.y, 7, '#64748b', 150, 0.46, 4.2);
    } else if (ev.element === 'fire') {
      // Rich 360-degree radial sparks + glowing embers (火花四溅)
      this.spawnBurst(ev.x, ev.y, 12, '#fef08a', 235, 0.34, 3.4);
      this.spawnBurst(ev.x, ev.y, 10, '#fb923c', 175, 0.42, 4.4);
      this.spawnBurst(ev.x, ev.y, 6, '#ef4444', 125, 0.48, 5.0);
    } else {
      this.spawnBurst(ev.x, ev.y, 8, color, 170, 0.34, 3.6);
    }
  }

  private onLightning(ev: SimEvents['lightning']): void {
    this.bolts.push({
      x1: ev.x1,
      y1: ev.y1,
      x2: ev.x2,
      y2: ev.y2,
      isSkyBolt: ev.isSkyBolt,
      age: 0,
      dur: ev.isSkyBolt ? 0.24 : 0.17,
    });
    if (ev.isSkyBolt) {
      this.spawnBurst(ev.x2, ev.y2, 7, '#c084fc', 160, 0.28, 3.4);
    }
    if (ev.flash) {
      this.whiteFlashT = 0.22;
      this.addShake(7);
    }
  }

  /**
   * Organic deterministic midpoint-displacement lightning with natural tapering forks
   * (no rigid left-right sawtooth zigzag or miter spikes).
   */
  drawJaggedBolt(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    alpha: number,
    scale = 1,
  ): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 2) return;

    // Deterministic pseudo-random per bolt so it holds steady without wild jitter
    let seed = ((Math.round(x1) * 73856093) ^ (Math.round(y2) * 19349663) ^ 0x5bd1e995) >>> 0;
    const nextRand = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return (seed >>> 8) / 16777216 - 0.5; // [-0.5, 0.5)
    };

    // Build 9 organic vertices via 3-level midpoint displacement
    const subdivide = (
      ax: number,
      ay: number,
      bx: number,
      by: number,
      disp: number,
      depth: number,
      outX: number[],
      outY: number[],
    ): void => {
      if (depth <= 0) {
        outX.push(bx);
        outY.push(by);
        return;
      }
      const sdx = bx - ax;
      const sdy = by - ay;
      const slen = Math.hypot(sdx, sdy) || 1;
      const nx = -sdy / slen;
      const ny = sdx / slen;
      const offset = nextRand() * disp;
      const mx = (ax + bx) * 0.5 + nx * offset;
      const my = (ay + by) * 0.5 + ny * offset;
      subdivide(ax, ay, mx, my, disp * 0.58, depth - 1, outX, outY);
      subdivide(mx, my, bx, by, disp * 0.58, depth - 1, outX, outY);
    };

    const ptsX: number[] = [x1];
    const ptsY: number[] = [y1];
    const baseDisp = Math.min(72, len * 0.26) * Math.min(1.15, scale);
    subdivide(x1, y1, x2, y2, baseDisp, len > 140 ? 3 : 2, ptsX, ptsY);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const tracePath = (xs: readonly number[], ys: readonly number[]) => {
      ctx.beginPath();
      ctx.moveTo(xs[0]!, ys[0]!);
      for (let i = 1; i < xs.length; i++) ctx.lineTo(xs[i]!, ys[i]!);
      ctx.stroke();
    };

    // Clean electric violet glow -> bright lavender -> crisp white core
    ctx.strokeStyle = 'rgba(168, 85, 247, 0.42)';
    ctx.lineWidth = 9.5 * scale;
    tracePath(ptsX, ptsY);

    ctx.strokeStyle = 'rgba(216, 180, 254, 0.85)';
    ctx.lineWidth = 4.4 * scale;
    tracePath(ptsX, ptsY);

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.9 * scale;
    tracePath(ptsX, ptsY);

    // 2 natural tapering forked sub-branches on longer sky bolts
    if (len > 120 && ptsX.length >= 7) {
      const ux = dx / len;
      const uy = dy / len;
      const pnx = -uy;
      const pny = ux;
      for (const bi of [2, 5]) {
        const sx = ptsX[bi]!;
        const sy = ptsY[bi]!;
        const side = bi === 2 ? 1 : -1;
        const bLen = Math.min(95, len * 0.25) * scale;
        const ex = sx + (ux * 0.72 + pnx * side * 0.65) * bLen;
        const ey = sy + (uy * 0.72 + pny * side * 0.65) * bLen;
        const bX: number[] = [sx];
        const bY: number[] = [sy];
        subdivide(sx, sy, ex, ey, bLen * 0.34, 2, bX, bY);

        ctx.strokeStyle = 'rgba(192, 132, 252, 0.58)';
        ctx.lineWidth = 3.2 * scale;
        tracePath(bX, bY);

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2 * scale;
        tracePath(bX, bY);
      }
    }

    // Crisp tight violet-white impact sparkle (no giant circle/spokes)
    const sparkR = Math.round(10 * scale);
    const g = ctx.createRadialGradient(x2, y2, 1, x2, y2, sparkR * 1.5);
    g.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    g.addColorStop(0.4, 'rgba(216, 180, 254, 0.65)');
    g.addColorStop(1, 'rgba(168, 85, 247, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x2, y2, sparkR * 1.5, 0, TAU);
    ctx.fill();

    // Small 4-point electric cross glint
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8 * scale;
    ctx.beginPath();
    ctx.moveTo(x2 - sparkR, y2);
    ctx.lineTo(x2 + sparkR, y2);
    ctx.moveTo(x2, y2 - sparkR);
    ctx.lineTo(x2, y2 + sparkR);
    ctx.stroke();

    ctx.restore();
  }

  private onWallHit(ev: SimEvents['wallHit']): void {
    if (ev.damage <= 0) return;
    const ratioBoost = clamp((ev.damage / Math.max(1, ev.maxHp)) * 5, 0.25, 0.85);
    this.wallRedFlash = Math.min(1, this.wallRedFlash + ratioBoost);
    if (ev.damage >= 40) this.addShake(4);
    this.spawnBurst(60 + Math.random() * 420, this.wallYRef + 4, 6, '#94a3b8', 135, 0.34, 3.2);
  }

  private spawnLabel(
    x: number,
    y: number,
    text: string,
    color: string,
    size: number,
    colorKey: NumberColorKey | null,
  ): void {
    if (this.texts.length >= SIM_LIMITS.maxDamageNumbers) {
      this.texts.shift();
    }
    this.texts.push({
      alive: true,
      targetId: -1,
      x,
      y,
      vy: -32,
      age: 0,
      dur: 0.72,
      amount: 0,
      text,
      color,
      colorKey,
      size,
      isCrit: false,
      isDot: false,
    });
  }

  private spawnBurst(
    x: number,
    y: number,
    count: number,
    color: string,
    maxSpeed: number,
    dur: number,
    r: number,
  ): void {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= this.maxParticles) {
        this.particles.shift();
      }
      const a = Math.random() * TAU;
      const spd = (0.35 + Math.random() * 0.65) * maxSpeed;
      this.particles.push({
        alive: true,
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r: r * (0.7 + Math.random() * 0.6),
        age: 0,
        dur: dur * (0.75 + Math.random() * 0.45),
        color,
      });
    }
  }

  private elementColor(el: Element): string {
    switch (el) {
      case 'fire':
        return PALETTE.fire;
      case 'ice':
        return PALETTE.ice;
      case 'lightning':
        return '#c084fc';
      case 'wind':
        return '#2dd4bf';
      case 'light':
        return PALETTE.gold;
      case 'arcane':
        return '#e879f9';
      default:
        return '#e2e8f0';
    }
  }
}
