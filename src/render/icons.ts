import ballUrl from '../assets/icons/ball.png';
import chainUrl from '../assets/icons/chain.png';
import fireballUrl from '../assets/icons/fireball.png';
import focusUrl from '../assets/icons/focus.png';
import fortifyUrl from '../assets/icons/fortify.png';
import fusionBlazingLogUrl from '../assets/icons/fusion_blazing_log.png';
import fusionClusterMeteorUrl from '../assets/icons/fusion_cluster_meteor.png';
import fusionFlameTornadoUrl from '../assets/icons/fusion_flame_tornado.png';
import fusionFrostThunderUrl from '../assets/icons/fusion_frost_thunder.png';
import fusionPrismGaleUrl from '../assets/icons/fusion_prism_gale.png';
import fusionSuperconductUrl from '../assets/icons/fusion_superconduct.png';
import grenadeUrl from '../assets/icons/grenade.png';
import hurricaneUrl from '../assets/icons/hurricane.png';
import iceUrl from '../assets/icons/ice.png';
import logUrl from '../assets/icons/log.png';
import meteorUrl from '../assets/icons/meteor.png';
import missileUrl from '../assets/icons/missile.png';
import novaUrl from '../assets/icons/nova.png';
import pulseUrl from '../assets/icons/pulse.png';
import thunderUrl from '../assets/icons/thunder.png';
import tornadoUrl from '../assets/icons/tornado.png';
import type { IconId } from '../sim/types';
import { PALETTE } from './palette';

/**
 * Bundled 96x96 modern dark indie pixel-art icons (14 skills + 6 element fusions + fortify shield).
 */
export const ICON_ASSET_URLS: Partial<Record<IconId, string>> = {
  missile: missileUrl,
  fireball: fireballUrl,
  ice: iceUrl,
  thunder: thunderUrl,
  log: logUrl,
  pulse: pulseUrl,
  focus: focusUrl,
  nova: novaUrl,
  chain: chainUrl,
  meteor: meteorUrl,
  tornado: tornadoUrl,
  grenade: grenadeUrl,
  hurricane: hurricaneUrl,
  ball: ballUrl,
  fusion_flame_tornado: fusionFlameTornadoUrl,
  fusion_superconduct: fusionSuperconductUrl,
  fusion_blazing_log: fusionBlazingLogUrl,
  fusion_prism_gale: fusionPrismGaleUrl,
  fusion_frost_thunder: fusionFrostThunderUrl,
  fusion_cluster_meteor: fusionClusterMeteorUrl,
  fortify: fortifyUrl,
};

const loadedImages = new Map<IconId, HTMLImageElement>();
const iconCanvasCache = new Map<string, HTMLCanvasElement>();
const iconDataUrlCache = new Map<string, string>();

function ensurePreloaded(id: IconId): HTMLImageElement | null {
  const url = ICON_ASSET_URLS[id];
  if (!url || typeof Image === 'undefined') return null;
  let img = loadedImages.get(id);
  if (img) return img;
  img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    // Evict any placeholder canvases for this icon so next frame blits the loaded pixel art
    for (const key of iconCanvasCache.keys()) {
      if (key.startsWith(`${id}:`)) {
        const c = iconCanvasCache.get(key);
        if (c) {
          c.width = 0;
          c.height = 0;
        }
        iconCanvasCache.delete(key);
      }
    }
  };
  img.src = url;
  loadedImages.set(id, img);
  return img;
}

/** Kick off eager browser preload for all 20 pixel-art skill & fusion icons. */
export function preloadSkillIcons(): void {
  if (typeof Image === 'undefined') return;
  for (const id of Object.keys(ICON_ASSET_URLS) as IconId[]) {
    ensurePreloaded(id);
  }
}

/**
 * Clean dark-pixel procedural fallback drawn onto a 16x16 logical pixel grid.
 * Used for `repair` / `star` fallback cards, Node/Vitest tests, and the brief frame before PNGs decode.
 */
function drawPixelFallback(ctx: CanvasRenderingContext2D, id: IconId, size: number): void {
  const u = size / 16;
  const px = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x * u), Math.round(y * u), Math.ceil(w * u), Math.ceil(h * u));
  };

  // Matching dark-slate pixel frame
  px(0, 0, 16, 16, '#1c2436');
  px(1, 0, 14, 1, '#475569');
  px(0, 1, 1, 14, '#38445c');
  px(15, 1, 1, 14, '#38445c');
  px(1, 15, 14, 1, '#252f45');

  if (id === 'repair') {
    // Pixel heart + emerald repair cross
    px(4, 4, 3, 2, '#ef4444');
    px(9, 4, 3, 2, '#ef4444');
    px(3, 5, 10, 4, '#ef4444');
    px(4, 9, 8, 2, '#dc2626');
    px(6, 11, 4, 2, '#dc2626');
    px(7, 13, 2, 1, '#b91c1c');
    px(4, 5, 2, 2, '#fca5a5');
    // Emerald plus badge
    px(10, 9, 5, 5, '#0b0f19');
    px(12, 10, 1, 3, '#34d399');
    px(11, 11, 3, 1, '#34d399');
  } else if (id === 'fortify') {
    px(4, 3, 8, 7, '#22c55e');
    px(5, 10, 6, 2, '#16a34a');
    px(6, 12, 4, 2, '#15803d');
    px(5, 4, 3, 5, '#86efac');
  } else {
    // Arcane golden pixel star (`star` & brief PNG loading placeholder)
    const accent =
      id === 'fireball' || id === 'meteor' || id === 'fusion_flame_tornado' || id === 'fusion_blazing_log' || id === 'fusion_cluster_meteor'
        ? PALETTE.fire
        : id === 'ice' || id === 'nova' || id === 'tornado' || id === 'hurricane' || id === 'fusion_prism_gale'
          ? PALETTE.ice
          : id === 'thunder' || id === 'chain' || id === 'ball' || id === 'fusion_superconduct' || id === 'fusion_frost_thunder'
            ? PALETTE.volt
            : PALETTE.gold;
    px(7, 2, 2, 12, accent);
    px(2, 7, 12, 2, accent);
    px(5, 5, 6, 6, accent);
    px(6, 6, 4, 4, '#fef9c3');
    px(7, 7, 2, 2, '#ffffff');
  }
}

export function drawSkillIcon(ctx: CanvasRenderingContext2D, id: IconId): void {
  const img = ensurePreloaded(id);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (img && img.complete && img.naturalWidth > 0) {
    ctx.drawImage(img, -32, -32, 64, 64);
  } else {
    ctx.translate(-32, -32);
    drawPixelFallback(ctx, id, 64);
  }
  ctx.restore();
}

export function getCachedIconCanvas(id: IconId, pxSize: 64 | 128 = 64): HTMLCanvasElement {
  const key = `${id}:${pxSize}`;
  const cached = iconCanvasCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = pxSize;
  canvas.height = pxSize;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    const img = ensurePreloaded(id);
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, 0, 0, pxSize, pxSize);
    } else {
      drawPixelFallback(ctx, id, pxSize);
    }
  }
  iconCanvasCache.set(key, canvas);
  return canvas;
}

export function clearIconCanvasCache(): void {
  for (const c of iconCanvasCache.values()) {
    c.width = 0;
    c.height = 0;
  }
  iconCanvasCache.clear();
}

export function getCachedIconDataUrl(id: IconId, pxSize: 64 | 128 = 128): string {
  // Prefer direct bundled pixel-art PNG asset URL for instant crisp rendering in DOM
  const assetUrl = ICON_ASSET_URLS[id];
  if (assetUrl) return assetUrl;

  const key = `${id}:${pxSize}`;
  const cached = iconDataUrlCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = pxSize;
  canvas.height = pxSize;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    drawPixelFallback(ctx, id, pxSize);
  }
  const url = canvas.toDataURL('image/png');
  canvas.width = 0;
  canvas.height = 0;
  iconDataUrlCache.set(key, url);
  return url;
}
