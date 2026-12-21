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
  fillInk: boolean;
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
 * Pure visual FX system (particles, explosion rings, merged damage numbers, screen shake, red vignette).
 * Uses Math.random() safely since it lives purely in render layer and never touches sim.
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
          // Throttle status/CC immunity labels and use distinct wording ("免控") so players don't mistake it for damage immunity
          const prev = this.lastStatusImmuneAt.get(ev.targetId) ?? -99;
          if (this.fxClock - prev < 0.75) return;
          this.lastStatusImmuneAt.set(ev.targetId, this.fxClock);
          this.spawnLabel(ev.x, ev.y - 22, '免控', '#d8d8d8', 13, null);
        } else {
          this.spawnLabel(ev.x, ev.y - 16, '免疫', '#cccccc', 16, null);
        }
      }),
      world.events.on('intercept', (ev) => this.spawnLabel(ev.x, ev.y - 16, '拦截', '#cccccc', 16, null)),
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
          maxR: 70,
          age: 0,
          dur: 0.35,
          color: PALETTE.gold,
          fillInk: false,
        });
        this.spawnLabel(ev.x, ev.y - 24, `${ev.icon} ${ev.name}`, PALETTE.gold, 22, null);
      }),
      world.events.on('fusionUnlocked', (ev) => {
        this.levelUpFlashT = 0.8;
        this.addShake(7);
        this.spawnLabel(270, this.wallYRef - 240, `✨ 元素融合 · ${ev.name}！`, PALETTE.gold, 26, null);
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
      x: (Math.random() * 2 - 1) * amp,
      y: (Math.random() * 2 - 1) * amp,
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

    // Update lightning bolts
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

    // Update particles (swap-remove)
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
        p.vx *= 0.94;
        p.vy *= 0.94;
        i++;
      }
    }

    // Update rings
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

    // Update floating texts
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
    // Explosion & shockwave rings
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i]!;
      const k = clamp(r.age / r.dur, 0, 1);
      const curR = r.maxR * (0.35 + 0.65 * Math.sqrt(k));
      ctx.save();
      ctx.globalAlpha = (1 - k) * 0.85;
      if (r.fillInk && k < 0.45) {
        ctx.fillStyle = PALETTE.ink;
        ctx.beginPath();
        ctx.arc(r.x, r.y, curR * 0.72, 0, TAU);
        ctx.fill();
      }
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 6 * (1 - k * 0.5);
      ctx.beginPath();
      ctx.arc(r.x, r.y, curR, 0, TAU);
      ctx.stroke();

      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3 * (1 - k * 0.5);
      ctx.beginPath();
      ctx.arc(r.x, r.y, curR, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    // Ink / spark / ice shard particles
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i]!;
      const k = clamp(p.age / p.dur, 0, 1);
      ctx.save();
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = p.color;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.2, p.r * (1 - k * 0.4)), 0, TAU);
      ctx.fill();
      if (p.color !== PALETTE.ink) ctx.stroke();
      ctx.restore();
    }

    // Jagged lightning bolts (sky bolts + sympathy/orb arcs)
    for (let i = 0; i < this.bolts.length; i++) {
      const b = this.bolts[i]!;
      const alpha = 1 - clamp(b.age / b.dur, 0, 1);
      this.drawJaggedBolt(ctx, b.x1, b.y1, b.x2, b.y2, alpha, b.isSkyBolt ? 1 : 0.7);
    }

    // Level-up golden light beam behind/over wizard
    if (this.levelUpFlashT > 0) {
      const k = clamp(this.levelUpFlashT / 0.65, 0, 1);
      ctx.save();
      ctx.globalAlpha = k * 0.45;
      ctx.fillStyle = PALETTE.gold;
      ctx.fillRect(220, 0, 100, 1200);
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
      ctx.lineWidth = Math.max(3, fontSize * 0.18);
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }

    ctx.restore();
  }

  drawPostFx(ctx: CanvasRenderingContext2D, w: number, h: number, wallRatio: number, time: number): void {
    // Boss intro dramatic vignette + banner (04 §4: 1.2s slowmo + vignette + banner)
    if (this.bossIntroT > 0) {
      const k = clamp(this.bossIntroT / 1.25, 0, 1);
      const fade = k < 0.25 ? k / 0.25 : 1;
      ctx.save();
      if (this.enablePostFx) {
        const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.18, w * 0.5, h * 0.45, h * 0.72);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, `rgba(18,10,14,${(0.56 * fade).toFixed(3)})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }

      ctx.globalAlpha = fade;
      ctx.fillStyle = 'rgba(26,26,26,0.92)';
      ctx.fillRect(0, h * 0.37, w, 92);
      ctx.strokeStyle = PALETTE.hurt;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.37);
      ctx.lineTo(w, h * 0.37);
      ctx.moveTo(0, h * 0.37 + 92);
      ctx.lineTo(w, h * 0.37 + 92);
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 18px ${FONT_STACK}`;
      ctx.fillStyle = PALETTE.hurt;
      ctx.fillText('⚠ BOSS 来袭！ ⚠', w * 0.5, h * 0.37 + 28);

      ctx.font = `900 32px ${FONT_STACK}`;
      ctx.fillStyle = PALETTE.gold;
      ctx.fillText(this.bossIntroName, w * 0.5, h * 0.37 + 64);
      ctx.restore();
    }

    if (!this.enablePostFx) return;

    if (this.whiteFlashT > 0) {
      ctx.save();
      ctx.fillStyle = PALETTE.white;
      ctx.globalAlpha = clamp(this.whiteFlashT / 0.22, 0, 1) * 0.55;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // Low-wall red pulse vignette (< 25% HP) or wall hit flash
    let alpha = this.wallRedFlash * 0.45;
    if (wallRatio > 0 && wallRatio < 0.25) {
      alpha = Math.max(alpha, 0.16 + 0.12 * Math.sin(time * 5.5));
    }
    if (alpha <= 0.01) return;

    ctx.save();
    ctx.strokeStyle = PALETTE.hurt;
    ctx.globalAlpha = clamp(alpha, 0, 0.55);
    ctx.lineWidth = 22;
    ctx.strokeRect(0, 0, w, h);
    ctx.restore();
  }

  private onHit(ev: SimEvents['hit']): void {
    // Merge damage numbers on the same target within 0.15s (05 §6)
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

    // Small hit chip particle
    if (!ev.isDot) {
      const pColor =
        ev.element === 'ice'
          ? PALETTE.ice
          : ev.element === 'fire'
            ? PALETTE.fire
            : PALETTE.white;
      this.spawnBurst(ev.x, ev.y, ev.element === 'ice' ? 4 : 2, pColor, 95, 0.24, 3);
    }
  }

  private onKill(ev: SimEvents['kill']): void {
    const count = ev.rank === 'boss' ? 22 : ev.rank === 'elite' ? 12 : 6;
    this.spawnBurst(ev.x, ev.y, count, PALETTE.ink, 150, 0.42, 4.5);
    if (ev.rank === 'elite' || ev.rank === 'boss') {
      this.rings.push({
        alive: true,
        x: ev.x,
        y: ev.y,
        maxR: ev.rank === 'boss' ? 140 : 65,
        age: 0,
        dur: 0.36,
        color: PALETTE.white,
        fillInk: false,
      });
      if (ev.rank === 'boss') this.addShake(14);
    }
  }

  private onExplosion(ev: SimEvents['explosion']): void {
    const color = this.elementColor(ev.element);
    this.rings.push({
      alive: true,
      x: ev.x,
      y: ev.y,
      maxR: ev.r,
      age: 0,
      dur: 0.28,
      color,
      fillInk: ev.element === 'fire' || ev.element === 'arcane',
    });
    this.spawnBurst(ev.x, ev.y, 7, color, 160, 0.34, 4);
  }

  private onLightning(ev: SimEvents['lightning']): void {
    this.bolts.push({
      x1: ev.x1,
      y1: ev.y1,
      x2: ev.x2,
      y2: ev.y2,
      isSkyBolt: ev.isSkyBolt,
      age: 0,
      dur: ev.isSkyBolt ? 0.22 : 0.16,
    });
    if (ev.isSkyBolt) {
      this.spawnBurst(ev.x2, ev.y2, 6, PALETTE.volt, 150, 0.26, 3.5);
    }
    if (ev.flash) {
      this.whiteFlashT = 0.22;
      this.addShake(7);
    }
  }

  drawJaggedBolt(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    alpha: number,
    scale = 1,
  ): void {
    const segs = 6;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;
    const nx = -dy / len;
    const ny = dx / len;
    const jitter = Math.min(18, len * 0.12) * scale;

    const ptsX: number[] = [x1];
    const ptsY: number[] = [y1];
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      const off = ((i & 1) === 0 ? 1 : -1) * jitter * (0.5 + 0.5 * Math.sin(x1 + y2 + i * 3.1));
      ptsX.push(x1 + dx * t + nx * off);
      ptsY.push(y1 + dy * t + ny * off);
    }
    ptsX.push(x2);
    ptsY.push(y2);

    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Yellow outer glow
    ctx.strokeStyle = PALETTE.volt;
    ctx.lineWidth = 9 * scale;
    ctx.beginPath();
    ctx.moveTo(ptsX[0]!, ptsY[0]!);
    for (let i = 1; i < ptsX.length; i++) ctx.lineTo(ptsX[i]!, ptsY[i]!);
    ctx.stroke();

    // Ink outline
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 5.5 * scale;
    ctx.stroke();

    // Crisp white core
    ctx.strokeStyle = PALETTE.white;
    ctx.lineWidth = 2.6 * scale;
    ctx.stroke();
    ctx.restore();
  }

  private onWallHit(ev: SimEvents['wallHit']): void {
    if (ev.damage <= 0) return;
    const ratioBoost = clamp(ev.damage / Math.max(1, ev.maxHp) * 5, 0.25, 0.85);
    this.wallRedFlash = Math.min(1, this.wallRedFlash + ratioBoost);
    if (ev.damage >= 40) this.addShake(4);
    // Stone debris chips bursting from wall face (05 §6)
    this.spawnBurst(60 + Math.random() * 420, this.wallYRef + 4, 5, '#c8c4bc', 130, 0.34, 3.6);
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
      dur: 0.65,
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
        return PALETTE.volt;
      default:
        return PALETTE.white;
    }
  }
}
