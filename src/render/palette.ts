import type { StageTheme } from '../data/balance';

export const PALETTE = {
  paper: '#f0f0ee',
  ink: '#1a1a1a',
  hud: '#262626',
  white: '#ffffff',
  hurt: '#e03127',
  ice: '#8fd0f5',
  gold: '#ffe066',
  fire: '#ff8a3d',
  volt: '#ffd83b',
  poison: '#7fc96b',
} as const;

export const THEME_PAPER: Record<StageTheme, string> = {
  grass: '#f0f0ee',
  sand: '#f3eee2',
  forest: '#edf1ec',
  swamp: '#e8eff2',
  snow: '#eef1f4',
  lava: '#f3ece9',
  sky: '#eff4f8',
  storm: '#eaecef',
  abyss: '#e7eef4',
  throne: '#1e1e20',
};
