import archerUrl from '../assets/sprites/archer.png';
import armorUrl from '../assets/sprites/armor.png';
import batUrl from '../assets/sprites/bat.png';
import bigUrl from '../assets/sprites/big.png';
import bomberUrl from '../assets/sprites/bomber.png';
import demonSlimeUrl from '../assets/sprites/demon_slime.png';
import drakeUrl from '../assets/sprites/drake.png';
import earthLordUrl from '../assets/sprites/earth_lord.png';
import ghostUrl from '../assets/sprites/ghost.png';
import golemUrl from '../assets/sprites/golem.png';
import hornUrl from '../assets/sprites/horn.png';
import iceKnightUrl from '../assets/sprites/ice_knight.png';
import pebbleUrl from '../assets/sprites/pebble.png';
import redUrl from '../assets/sprites/red.png';
import shamanUrl from '../assets/sprites/shaman.png';
import slimeUrl from '../assets/sprites/slime.png';
import slimeKingUrl from '../assets/sprites/slime_king.png';
import splitterUrl from '../assets/sprites/splitter.png';
import stormLordUrl from '../assets/sprites/storm_lord.png';
import vfxBallAUrl from '../assets/sprites/vfx_ball_a.png';
import vfxBallBUrl from '../assets/sprites/vfx_ball_b.png';
import vfxBallEvoUrl from '../assets/sprites/vfx_ball_evo.png';
import vfxEnemyAcidUrl from '../assets/sprites/vfx_enemy_acid.png';
import vfxEnemyArrowUrl from '../assets/sprites/vfx_enemy_arrow.png';
import vfxEnemyIceUrl from '../assets/sprites/vfx_enemy_ice.png';
import vfxEnemyWaterUrl from '../assets/sprites/vfx_enemy_water.png';
import vfxFireballAUrl from '../assets/sprites/vfx_fireball_a.png';
import vfxFireballBUrl from '../assets/sprites/vfx_fireball_b.png';
import vfxFlameTornadoUrl from '../assets/sprites/vfx_flame_tornado.png';
import vfxGrenadeUrl from '../assets/sprites/vfx_grenade.png';
import vfxGrenadeDoomUrl from '../assets/sprites/vfx_grenade_doom.png';
import vfxIceUrl from '../assets/sprites/vfx_ice.png';
import vfxIceEvoUrl from '../assets/sprites/vfx_ice_evo.png';
import vfxLog0Url from '../assets/sprites/vfx_log_0.png';
import vfxLog1Url from '../assets/sprites/vfx_log_1.png';
import vfxLog2Url from '../assets/sprites/vfx_log_2.png';
import vfxLogEvo0Url from '../assets/sprites/vfx_log_evo_0.png';
import vfxLogEvo1Url from '../assets/sprites/vfx_log_evo_1.png';
import vfxLogEvo2Url from '../assets/sprites/vfx_log_evo_2.png';
import vfxLogFire0Url from '../assets/sprites/vfx_log_fire_0.png';
import vfxLogFire1Url from '../assets/sprites/vfx_log_fire_1.png';
import vfxLogFire2Url from '../assets/sprites/vfx_log_fire_2.png';
import vfxMeteorUrl from '../assets/sprites/vfx_meteor.png';
import vfxMissileUrl from '../assets/sprites/vfx_missile.png';
import vfxMissileEvoUrl from '../assets/sprites/vfx_missile_evo.png';
import vfxNovaUrl from '../assets/sprites/vfx_nova.png';
import vfxNovaEvoUrl from '../assets/sprites/vfx_nova_evo.png';
import vfxPyroblastAUrl from '../assets/sprites/vfx_pyroblast_a.png';
import vfxPyroblastBUrl from '../assets/sprites/vfx_pyroblast_b.png';
import vfxSingularityUrl from '../assets/sprites/vfx_singularity.png';
import vfxTornadoUrl from '../assets/sprites/vfx_tornado.png';
import vfxTornadoPillarAUrl from '../assets/sprites/vfx_tornado_pillar_a.png';
import vfxTornadoPillarBUrl from '../assets/sprites/vfx_tornado_pillar_b.png';
import vfxTornadoPillarEvoUrl from '../assets/sprites/vfx_tornado_pillar_evo.png';
import waterLordUrl from '../assets/sprites/water_lord.png';
import waterdropUrl from '../assets/sprites/waterdrop.png';
import wizardUrl from '../assets/sprites/wizard.png';
import type { MonsterId } from '../sim/types';

/**
 * Full 22/22 roster of bundled transparent studio-grade pixel-art monster, summon & Boss sprites.
 */
export const MONSTER_SPRITE_URLS: Record<MonsterId, string> = {
  slime: slimeUrl,
  big: bigUrl,
  bat: batUrl,
  red: redUrl,
  splitter: splitterUrl,
  archer: archerUrl,
  bomber: bomberUrl,
  armor: armorUrl,
  shaman: shamanUrl,
  horn: hornUrl,
  ghost: ghostUrl,
  golem: golemUrl,
  drake: drakeUrl,
  waterdrop: waterdropUrl,
  pebble: pebbleUrl,
  slime_king: slimeKingUrl,
  slime_prince: slimeKingUrl,
  demon_slime: demonSlimeUrl,
  storm_lord: stormLordUrl,
  water_lord: waterLordUrl,
  ice_knight: iceKnightUrl,
  earth_lord: earthLordUrl,
};

export type VfxSpriteKey =
  | 'tornado'
  | 'tornado_pillar_a'
  | 'tornado_pillar_b'
  | 'tornado_pillar_evo'
  | 'flame_tornado'
  | 'fireball_a'
  | 'fireball_b'
  | 'pyroblast_a'
  | 'pyroblast_b'
  | 'grenade'
  | 'grenade_doom'
  | 'log_0'
  | 'log_1'
  | 'log_2'
  | 'log_evo_0'
  | 'log_evo_1'
  | 'log_evo_2'
  | 'log_fire_0'
  | 'log_fire_1'
  | 'log_fire_2'
  | 'missile'
  | 'missile_evo'
  | 'ice'
  | 'ice_evo'
  | 'enemy_arrow'
  | 'enemy_ice'
  | 'enemy_acid'
  | 'enemy_water'
  | 'meteor'
  | 'nova'
  | 'nova_evo'
  | 'ball_a'
  | 'ball_b'
  | 'ball_evo'
  | 'singularity';

export const VFX_SPRITE_URLS: Record<VfxSpriteKey, string> = {
  tornado: vfxTornadoUrl,
  tornado_pillar_a: vfxTornadoPillarAUrl,
  tornado_pillar_b: vfxTornadoPillarBUrl,
  tornado_pillar_evo: vfxTornadoPillarEvoUrl,
  flame_tornado: vfxFlameTornadoUrl,
  fireball_a: vfxFireballAUrl,
  fireball_b: vfxFireballBUrl,
  pyroblast_a: vfxPyroblastAUrl,
  pyroblast_b: vfxPyroblastBUrl,
  grenade: vfxGrenadeUrl,
  grenade_doom: vfxGrenadeDoomUrl,
  log_0: vfxLog0Url,
  log_1: vfxLog1Url,
  log_2: vfxLog2Url,
  log_evo_0: vfxLogEvo0Url,
  log_evo_1: vfxLogEvo1Url,
  log_evo_2: vfxLogEvo2Url,
  log_fire_0: vfxLogFire0Url,
  log_fire_1: vfxLogFire1Url,
  log_fire_2: vfxLogFire2Url,
  missile: vfxMissileUrl,
  missile_evo: vfxMissileEvoUrl,
  ice: vfxIceUrl,
  ice_evo: vfxIceEvoUrl,
  enemy_arrow: vfxEnemyArrowUrl,
  enemy_ice: vfxEnemyIceUrl,
  enemy_acid: vfxEnemyAcidUrl,
  enemy_water: vfxEnemyWaterUrl,
  meteor: vfxMeteorUrl,
  nova: vfxNovaUrl,
  nova_evo: vfxNovaEvoUrl,
  ball_a: vfxBallAUrl,
  ball_b: vfxBallBUrl,
  ball_evo: vfxBallEvoUrl,
  singularity: vfxSingularityUrl,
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
