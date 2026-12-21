import type { Layout } from '../../config/layout';
import type { StageTheme } from '../../data/balance';
import { Rng } from '../../core/rng';
import { THEME_PAPER } from '../palette';

interface ThemeBrickColors {
  floor: string;
  tileA: string;
  tileB: string;
  mortar: string;
  sideWall: string;
  sideHi: string;
  accent: string;
}

const THEME_BRICKS: Readonly<Record<StageTheme, ThemeBrickColors>> = {
  grass: {
    floor: '#242c3c',
    tileA: '#2a3346',
    tileB: '#1f2635',
    mortar: '#181e2a',
    sideWall: '#313c52',
    sideHi: '#455370',
    accent: '#4ade80',
  },
  sand: {
    floor: '#2d261e',
    tileA: '#362d23',
    tileB: '#262018',
    mortar: '#1b1611',
    sideWall: '#473a2c',
    sideHi: '#5e4d3a',
    accent: '#fbbf24',
  },
  forest: {
    floor: '#1c2a27',
    tileA: '#22332f',
    tileB: '#172320',
    mortar: '#111a18',
    sideWall: '#2b3f3a',
    sideHi: '#3d5750',
    accent: '#34d399',
  },
  swamp: {
    floor: '#1b2830',
    tileA: '#21313b',
    tileB: '#162128',
    mortar: '#10181d',
    sideWall: '#2a3d49',
    sideHi: '#3c5566',
    accent: '#2dd4bf',
  },
  snow: {
    floor: '#1f2d3e',
    tileA: '#26374c',
    tileB: '#1a2635',
    mortar: '#131c27',
    sideWall: '#334861',
    sideHi: '#4b688a',
    accent: '#7dd3fc',
  },
  lava: {
    floor: '#2c1d20',
    tileA: '#362327',
    tileB: '#24171a',
    mortar: '#190f12',
    sideWall: '#452b30',
    sideHi: '#5e3b42',
    accent: '#ff7b29',
  },
  sky: {
    floor: '#1f283e',
    tileA: '#26314c',
    tileB: '#1a2235',
    mortar: '#131927',
    sideWall: '#334263',
    sideHi: '#4a5f8c',
    accent: '#93c5fd',
  },
  storm: {
    floor: '#222437',
    tileA: '#2a2c44',
    tileB: '#1c1e2e',
    mortar: '#141522',
    sideWall: '#363956',
    sideHi: '#4c5078',
    accent: '#c084fc',
  },
  abyss: {
    floor: '#181c2e',
    tileA: '#20253c',
    tileB: '#131625',
    mortar: '#0d0f1a',
    sideWall: '#29304d',
    sideHi: '#3c456e',
    accent: '#818cf8',
  },
  throne: {
    floor: '#141521',
    tileA: '#1c1d2e',
    tileB: '#10111b',
    mortar: '#090a11',
    sideWall: '#25273d',
    sideHi: '#393c5c',
    accent: '#ffd166',
  },
};

/**
 * Offscreen-cached dark indie pixel-art stone dungeon battlefield + side masonry walls
 * + subtle pixel arcane emblem + theme accents.
 */
export class BackgroundLayer {
  private cache: HTMLCanvasElement | null = null;
  private cacheKey = '';

  clear(): void {
    if (this.cache) {
      this.cache.width = 0;
      this.cache.height = 0;
      this.cache = null;
    }
    this.cacheKey = '';
  }

  draw(ctx: CanvasRenderingContext2D, layout: Layout, theme: StageTheme): void {
    const key = `px:${theme}:${layout.W}:${layout.H}:${layout.WALL_Y}:${layout.SPAWN_Y}`;
    if (!this.cache || this.cacheKey !== key) {
      this.cache = this.build(layout, theme);
      this.cacheKey = key;
    }
    ctx.drawImage(this.cache, 0, 0);
  }

  private build(layout: Layout, theme: StageTheme): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = layout.W;
    canvas.height = layout.H;
    const c = canvas.getContext('2d');
    if (!c) return canvas;
    c.imageSmoothingEnabled = false;

    const { W, H, WALL_Y, SPAWN_Y, FIELD_LEFT, FIELD_RIGHT } = layout;
    const pal = THEME_BRICKS[theme];
    const rng = new Rng(1234 + theme.length * 97);

    // 1. Base stone floor
    c.fillStyle = pal.floor || THEME_PAPER[theme];
    c.fillRect(0, 0, W, H);

    // 2. Crisp pixel-art staggered stone flagstones (36x24 blocks on 3px pixel grid)
    const tileW = 36;
    const tileH = 24;
    for (let row = 0; row * tileH < H + tileH; row++) {
      const y = row * tileH;
      const offset = (row % 2) * (tileW / 2);
      for (let col = -1; col * tileW < W + tileW; col++) {
        const x = col * tileW + offset;
        const roll = rng.next();
        if (roll < 0.28) {
          c.fillStyle = pal.tileA;
          c.fillRect(x + 3, y + 3, tileW - 6, tileH - 6);
        } else if (roll < 0.5) {
          c.fillStyle = pal.tileB;
          c.fillRect(x + 3, y + 3, tileW - 6, tileH - 6);
        }
        // Subtle pixel mortar joints (sparse, uncluttered)
        if (roll < 0.42) {
          c.fillStyle = pal.mortar;
          c.fillRect(x, y, tileW, 3);
          c.fillRect(x, y, 3, tileH);
        }
      }
    }

    // 3. Recessed pixel stone side-walls flanking the battlefield (left 0..FIELD_LEFT, right FIELD_RIGHT..W)
    const drawSideMasonry = (sx: number, sw: number, isLeft: boolean): void => {
      c.fillStyle = pal.sideWall;
      c.fillRect(sx, 0, sw, H);
      for (let y = 0; y < H; y += 24) {
        c.fillStyle = pal.mortar;
        c.fillRect(sx, y, sw, 3);
        c.fillStyle = pal.sideHi;
        c.fillRect(isLeft ? sx + sw - 6 : sx + 3, y + 3, 3, 18);
      }
      // Crisp inner shadow cast onto battlefield floor
      c.fillStyle = 'rgba(0,0,0,0.34)';
      c.fillRect(isLeft ? sx + sw : sx - 6, 0, 6, H);
    };
    drawSideMasonry(0, Math.max(16, FIELD_LEFT - 4), true);
    drawSideMasonry(FIELD_RIGHT + 4, Math.max(16, W - FIELD_RIGHT - 4), false);

    // 4. Subtle pixel arcane floor ring in center of battlefield
    const circleY = Math.round((WALL_Y - 330) / 3) * 3;
    const cx = Math.round((W * 0.5) / 3) * 3;
    c.fillStyle = 'rgba(255,255,255,0.045)';
    for (let deg = 0; deg < 360; deg += 5) {
      const rad = (deg * Math.PI) / 180;
      const px = Math.round((cx + Math.cos(rad) * 180) / 3) * 3;
      const py = Math.round((circleY + Math.sin(rad) * 180) / 3) * 3;
      c.fillRect(px, py, 3, 3);
      if (deg % 10 === 0) {
        const px2 = Math.round((cx + Math.cos(rad) * 144) / 3) * 3;
        const py2 = Math.round((circleY + Math.sin(rad) * 144) / 3) * 3;
        c.fillRect(px2, py2, 3, 3);
      }
    }

    // 5. Scattered crisp pixel pebbles, cracks & theme-specific pixel flecks
    const minY = Math.max(90, SPAWN_Y + 30);
    const spanY = Math.max(200, WALL_Y - 40 - minY);
    for (let i = 0; i < 34; i++) {
      const px = Math.round((FIELD_LEFT + 12 + rng.next() * (FIELD_RIGHT - FIELD_LEFT - 24)) / 3) * 3;
      const py = Math.round((minY + rng.next() * spanY) / 3) * 3;
      const roll = rng.next();
      if (roll < 0.45) {
        // Tiny pixel stone cluster
        c.fillStyle = pal.mortar;
        c.fillRect(px, py, 6, 3);
        c.fillStyle = pal.sideHi;
        c.fillRect(px, py - 3, 3, 3);
      } else if (roll < 0.72) {
        // Stepped pixel crack
        c.fillStyle = pal.mortar;
        c.fillRect(px, py, 6, 3);
        c.fillRect(px + 6, py + 3, 6, 3);
        c.fillRect(px + 3, py + 6, 6, 3);
      } else {
        // Subtle theme accent (moss pixel / frost crystal / lava ember / rune speck)
        c.fillStyle = `${pal.accent}44`;
        c.fillRect(px, py, 6, 3);
        c.fillRect(px + 3, py - 3, 3, 3);
        if (theme === 'lava' || theme === 'throne' || theme === 'abyss') {
          c.fillStyle = `${pal.accent}88`;
          c.fillRect(px + 3, py, 3, 3);
        }
      }
    }

    // 6. Darker courtyard floor behind the castle wall (for wizard & bottom dock contrast)
    c.fillStyle = 'rgba(8, 11, 18, 0.36)';
    c.fillRect(0, WALL_Y + layout.WALL_H, W, H - (WALL_Y + layout.WALL_H));

    // 7. Gentle vignette so center battlefield stays luminous and clean
    const vig = c.createRadialGradient(W * 0.5, WALL_Y * 0.5, 160, W * 0.5, WALL_Y * 0.5, 620);
    vig.addColorStop(0, 'rgba(255,255,255,0.03)');
    vig.addColorStop(1, 'rgba(6,8,14,0.42)');
    c.fillStyle = vig;
    c.fillRect(0, 0, W, H);

    return canvas;
  }
}
