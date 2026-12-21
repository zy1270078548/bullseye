import type { StageTheme } from '../data/balance';

/**
 * Modern Dark Indie Pixel-Art Palette (Phase D).
 * High-contrast dark slate base so vibrant pixel monsters, spells & evolved VFX pop cleanly.
 */
export const PALETTE = {
  paper: '#202737',
  ink: '#0c1018',
  hud: '#171d2b',
  surface: '#232c40',
  surfaceHi: '#33405c',
  white: '#f1f5f9',
  muted: '#94a3b8',
  hurt: '#ef4444',
  ice: '#38bdf8',
  gold: '#ffd166',
  fire: '#ff7b29',
  volt: '#c084fc',
  poison: '#4ade80',
  wind: '#2dd4bf',
} as const;

export const THEME_PAPER: Record<StageTheme, string> = {
  grass: '#222b38',
  sand: '#2b251f',
  forest: '#1b2926',
  swamp: '#1a272f',
  snow: '#1e2b3b',
  lava: '#2d1c1f',
  sky: '#1e273e',
  storm: '#212336',
  abyss: '#171b2d',
  throne: '#12131e',
};
