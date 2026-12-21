import bossUrl from '../assets/sfx/boss.m4a';
import boomUrl from '../assets/sfx/boom.m4a';
import chainUrl from '../assets/sfx/chain.m4a';
import critUrl from '../assets/sfx/crit.m4a';
import fireUrl from '../assets/sfx/fire.m4a';
import focusUrl from '../assets/sfx/focus.m4a';
import hitArcaneUrl from '../assets/sfx/hit_arcane.m4a';
import hitElecUrl from '../assets/sfx/hit_elec.m4a';
import hitFireUrl from '../assets/sfx/hit_fire.m4a';
import hitIceUrl from '../assets/sfx/hit_ice.m4a';
import hitLaserUrl from '../assets/sfx/hit_laser.m4a';
import hitLogUrl from '../assets/sfx/hit_log.m4a';
import hitWindUrl from '../assets/sfx/hit_wind.m4a';
import hurricaneUrl from '../assets/sfx/hurricane.m4a';
import hurtUrl from '../assets/sfx/hurt.m4a';
import iceUrl from '../assets/sfx/ice.m4a';
import immuneUrl from '../assets/sfx/immune.m4a';
import killBigUrl from '../assets/sfx/kill_big.m4a';
import killUrl from '../assets/sfx/kill.m4a';
import laserUrl from '../assets/sfx/laser.m4a';
import levelupUrl from '../assets/sfx/levelup.m4a';
import logUrl from '../assets/sfx/log.m4a';
import novaUrl from '../assets/sfx/nova.m4a';
import selectUrl from '../assets/sfx/select.m4a';
import shootUrl from '../assets/sfx/shoot.m4a';
import windUrl from '../assets/sfx/wind.m4a';
import zapUrl from '../assets/sfx/zap.m4a';
import type { SfxName } from './audio';

/**
 * 27 studio-trimmed, loudness-normalized CC0 real-foley / elemental SFX samples (.m4a, ~174 KB total).
 * Sources: OpenGameArt CC0 (rubberduck, faxcorp, artisticdude) & Kenney CC0 RPG Audio.
 */
export const SFX_SAMPLE_URLS: Partial<Record<SfxName, string>> = {
  shoot: shootUrl,
  ice: iceUrl,
  nova: novaUrl,
  fire: fireUrl,
  boom: boomUrl,
  zap: zapUrl,
  chain: chainUrl,
  laser: laserUrl,
  focus: focusUrl,
  log: logUrl,
  wind: windUrl,
  hurricane: hurricaneUrl,
  hit_arcane: hitArcaneUrl,
  hit_ice: hitIceUrl,
  hit_elec: hitElecUrl,
  hit_wind: hitWindUrl,
  hit_fire: hitFireUrl,
  hit_laser: hitLaserUrl,
  hit_log: hitLogUrl,
  crit: critUrl,
  immune: immuneUrl,
  hurt: hurtUrl,
  kill: killUrl,
  kill_big: killBigUrl,
  levelup: levelupUrl,
  select: selectUrl,
  boss: bossUrl,
};
