import { clamp } from '../core/math';

export const LOGIC_W = 540;
export const MIN_LOGIC_H = 960;
export const MAX_LOGIC_H = 1170;
export const BATTLEFIELD_DEPTH = 780;
export const WALL_HEIGHT = 44;
export const FIELD_LEFT = 24;
export const FIELD_RIGHT = 516;

export interface SafeAreaInsets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface Layout {
  W: number;
  H: number;
  WALL_Y: number;
  WALL_H: number;
  SPAWN_Y: number;
  WIZARD_X: number;
  WIZARD_Y: number;
  CAST_ORIGIN_X: number;
  CAST_ORIGIN_Y: number;
  NOVA_X: number;
  NOVA_Y: number;
  SKILLBAR_Y: number;
  HUD_TOP: number;
  FIELD_LEFT: number;
  FIELD_RIGHT: number;
  SAFE_TOP: number;
  SAFE_BOTTOM: number;
}

export const ZERO_SAFE_INSETS: SafeAreaInsets = {
  top: 0,
  bottom: 0,
  left: 0,
  right: 0,
};

/**
 * Computes responsive vertical-screen logical layout.
 * Logical width is always 540; height adapts between 960 and 1170;
 * battlefield depth (WALL_Y - SPAWN_Y) is strictly constant at 780 for balance invariance.
 */
export function computeLayout(
  cssW: number,
  cssH: number,
  safeInsetsLogic: SafeAreaInsets = ZERO_SAFE_INSETS,
): Layout {
  const safeW = Math.max(1, cssW);
  const safeH = Math.max(1, cssH);
  const aspect = safeH / safeW;
  const H = Math.round(clamp(LOGIC_W * aspect, MIN_LOGIC_H, MAX_LOGIC_H));

  const safeTop = Math.max(0, Math.round(safeInsetsLogic.top));
  const safeBottom = Math.max(0, Math.round(safeInsetsLogic.bottom));

  // Shift wall & skillbar up by safeBottom only within extra screen height above 960
  // so 16:9 phones keep full 780 depth without pushing HUD off-screen.
  const bottomShift = Math.min(safeBottom, Math.max(0, H - MIN_LOGIC_H));
  const WALL_Y = H - 200 - bottomShift;
  const SPAWN_Y = WALL_Y - BATTLEFIELD_DEPTH;
  const WIZARD_X = LOGIC_W / 2;
  const WIZARD_Y = WALL_Y + 92;
  const CAST_ORIGIN_X = 300;
  const CAST_ORIGIN_Y = WALL_Y + 30;
  const NOVA_X = LOGIC_W / 2;
  const NOVA_Y = WALL_Y + 10;
  const SKILLBAR_Y = H - 48 - bottomShift;
  const HUD_TOP = Math.max(8, safeTop + 6);

  return {
    W: LOGIC_W,
    H,
    WALL_Y,
    WALL_H: WALL_HEIGHT,
    SPAWN_Y,
    WIZARD_X,
    WIZARD_Y,
    CAST_ORIGIN_X,
    CAST_ORIGIN_Y,
    NOVA_X,
    NOVA_Y,
    SKILLBAR_Y,
    HUD_TOP,
    FIELD_LEFT,
    FIELD_RIGHT,
    SAFE_TOP: safeTop,
    SAFE_BOTTOM: safeBottom,
  };
}
