import archerUrl from '../assets/sprites/archer.png';
import armorUrl from '../assets/sprites/armor.png';
import batUrl from '../assets/sprites/bat.png';
import bigUrl from '../assets/sprites/big.png';
import bomberUrl from '../assets/sprites/bomber.png';
import demonSlimeUrl from '../assets/sprites/demon_slime.png';
import hornUrl from '../assets/sprites/horn.png';
import redUrl from '../assets/sprites/red.png';
import shamanUrl from '../assets/sprites/shaman.png';
import slimeUrl from '../assets/sprites/slime.png';
import splitterUrl from '../assets/sprites/splitter.png';
import vfxFireballUrl from '../assets/sprites/vfx_fireball.png';
import vfxTornadoUrl from '../assets/sprites/vfx_tornado.png';
import wizardUrl from '../assets/sprites/wizard.png';
import type { MonsterId } from '../sim/types';

/**
 * Bundled transparent pixel-art monster & Boss sprites.
 * Adding the remaining late-game monsters/Bosses is plug-and-play via this map.
 */
export const MONSTER_SPRITE_URLS: Partial<Record<MonsterId, string>> = {
  slime: slimeUrl,
  big: bigUrl,
  bat: batUrl,
  red: redUrl,
  splitter: splitterUrl,
  armor: armorUrl,
  archer: archerUrl,
  bomber: bomberUrl,
  shaman: shamanUrl,
  horn: hornUrl,
  demon_slime: demonSlimeUrl,
};

export type VfxSpriteKey = 'tornado' | 'fireball';

export const VFX_SPRITE_URLS: Record<VfxSpriteKey, string> = {
  tornado: vfxTornadoUrl,
  fireball: vfxFireballUrl,
};

export const WIZARD_SPRITE_URL = wizardUrl;

const monsterImages = new Map<MonsterId, HTMLImageElement>();
const vfxImages = new Map<VfxSpriteKey, HTMLImageElement>();
let wizardImage: HTMLImageElement | null = null;
const loadListeners = new Set<() => void>();

function notifyLoaded(): void {
  for (const cb of loadListeners) {
    cb();
  }
}

export function onSpriteAssetLoaded(cb: () => void): () => void {
  loadListeners.add(cb);
  return () => {
    loadListeners.delete(cb);
  };
}

function loadOne(url: string): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => notifyLoaded();
  img.src = url;
  return img;
}

export function preloadGameSprites(): void {
  if (typeof Image === 'undefined') return;
  for (const [id, url] of Object.entries(MONSTER_SPRITE_URLS) as Array<[MonsterId, string]>) {
    if (!monsterImages.has(id)) {
      const img = loadOne(url);
      if (img) monsterImages.set(id, img);
    }
  }
  for (const [k, url] of Object.entries(VFX_SPRITE_URLS) as Array<[VfxSpriteKey, string]>) {
    if (!vfxImages.has(k)) {
      const img = loadOne(url);
      if (img) vfxImages.set(k, img);
    }
  }
  if (!wizardImage) {
    wizardImage = loadOne(WIZARD_SPRITE_URL);
  }
}

export function getLoadedMonsterImage(id: MonsterId): HTMLImageElement | null {
  let img = monsterImages.get(id);
  if (!img) {
    const url = MONSTER_SPRITE_URLS[id];
    if (!url) return null;
    img = loadOne(url) ?? undefined;
    if (img) monsterImages.set(id, img);
  }
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}

export function getLoadedWizardImage(): HTMLImageElement | null {
  if (!wizardImage) {
    wizardImage = loadOne(WIZARD_SPRITE_URL);
  }
  return wizardImage && wizardImage.complete && wizardImage.naturalWidth > 0 ? wizardImage : null;
}

export function getLoadedVfxImage(key: VfxSpriteKey): HTMLImageElement | null {
  let img = vfxImages.get(key);
  if (!img) {
    img = loadOne(VFX_SPRITE_URLS[key]) ?? undefined;
    if (img) vfxImages.set(key, img);
  }
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}
