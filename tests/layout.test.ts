import { describe, expect, it } from 'vitest';
import {
  BATTLEFIELD_DEPTH,
  computeLayout,
  LOGIC_W,
  MAX_LOGIC_H,
  MIN_LOGIC_H,
} from '../src/config/layout';

describe('config/layout', () => {
  it('keeps battlefield depth strictly 780 across all mobile & tablet aspect ratios', () => {
    const devices = [
      // 16:9 Android (360x640)
      { name: 'Android 16:9', w: 360, h: 640, top: 0, bottom: 0 },
      // iPhone 15 Pro (393x852, Dynamic Island + Home Indicator in logical px)
      { name: 'iPhone 15 Pro', w: 393, h: 852, top: 81, bottom: 47 },
      // Tall 20:9 Android (412x915)
      { name: 'Android 20:9', w: 412, h: 915, top: 38, bottom: 20 },
      // iPad / Desktop Landscape (1024x768)
      { name: 'Landscape Tablet', w: 1024, h: 768, top: 0, bottom: 0 },
    ];

    for (const d of devices) {
      const layout = computeLayout(d.w, d.h, {
        top: d.top,
        bottom: d.bottom,
        left: 0,
        right: 0,
      });

      expect(layout.W, d.name).toBe(LOGIC_W);
      expect(layout.H, d.name).toBeGreaterThanOrEqual(MIN_LOGIC_H);
      expect(layout.H, d.name).toBeLessThanOrEqual(MAX_LOGIC_H);
      expect(layout.WALL_Y - layout.SPAWN_Y, d.name).toBe(BATTLEFIELD_DEPTH);
      expect(layout.HUD_TOP, d.name).toBeGreaterThanOrEqual(d.top);
      // Skillbar radius is 26; ensure bottom clears safe-area inset
      expect(layout.SKILLBAR_Y + 26, d.name).toBeLessThanOrEqual(layout.H - d.bottom);
      // Wizard feet circle bottom (WIZARD_Y + 24) never overlaps skillbar top (SKILLBAR_Y - 26)
      expect(layout.WIZARD_Y + 24, d.name).toBeLessThanOrEqual(layout.SKILLBAR_Y - 26);
      // Cast origin sits at (300, WALL_Y + 30) per spec 02 §1
      expect(layout.CAST_ORIGIN_X, d.name).toBe(300);
      expect(layout.CAST_ORIGIN_Y, d.name).toBe(layout.WALL_Y + 30);
    }
  });
});
