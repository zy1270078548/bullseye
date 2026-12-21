import { updateBallLightningArea, updateSingularityArea } from '../skills/behaviors/ball';
import { updateFocusBeam } from '../skills/behaviors/focus';
import { resolveMeteorImpact, tickFireZone } from '../skills/behaviors/meteor';
import { updateNovaRing } from '../skills/behaviors/nova';
import { updatePulseBeam, updatePulseWave } from '../skills/behaviors/pulse';
import {
  resolveThunderStrike,
  tickElectricField,
  tickLightningOrb,
} from '../skills/behaviors/thunder';
import { updateTornadoArea } from '../skills/behaviors/tornado';
import type { World } from '../World';
import { tickFrostStorm } from './gemSystem';

/**
 * Updates all timed area effects across all 13 skills:
 * explosions, thunder strikes, electric fields, lightning orbs, chain arcs,
 * nova rings, tornadoes, pulse beams/waves, focus beams, falling meteors, and fire zones.
 */
export function updateAreaSystem(world: World, dt: number): void {
  const areas = world.areas;
  const count = areas.length;

  for (let i = 0; i < count; i++) {
    const a = areas[i]!;
    if (!a.alive) continue;

    a.age += dt;

    if (a.kind === 'thunder_strike') {
      if (a.age >= a.duration - 1e-6) {
        a.alive = false;
        resolveThunderStrike(world, a);
      }
      continue;
    }

    if (a.kind === 'electric_field') {
      a.tickAcc += dt;
      while (a.tickInterval > 0 && a.tickAcc >= a.tickInterval - 1e-6) {
        a.tickAcc = Math.max(0, a.tickAcc - a.tickInterval);
        tickElectricField(world, a);
      }
      if (a.age >= a.duration) a.alive = false;
      continue;
    }

    if (a.kind === 'lightning_orb') {
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      a.tickAcc += dt;
      while (a.tickInterval > 0 && a.tickAcc >= a.tickInterval - 1e-6) {
        a.tickAcc = Math.max(0, a.tickAcc - a.tickInterval);
        tickLightningOrb(world, a);
      }
      if (a.age >= a.duration || a.y < world.layout.SPAWN_Y - 40) {
        a.alive = false;
      }
      continue;
    }

    if (a.kind === 'nova_ring') {
      updateNovaRing(world, a);
      if (a.age >= a.duration) a.alive = false;
      continue;
    }

    if (a.kind === 'tornado') {
      updateTornadoArea(world, a, dt);
      continue;
    }

    if (a.kind === 'pulse_beam') {
      updatePulseBeam(world, a, dt);
      continue;
    }

    if (a.kind === 'pulse_wave') {
      updatePulseWave(world, a, dt);
      continue;
    }

    if (a.kind === 'focus_beam') {
      updateFocusBeam(world, a, dt);
      continue;
    }

    if (a.kind === 'meteor_fall') {
      if (a.age >= a.duration - 1e-6) {
        a.alive = false;
        resolveMeteorImpact(world, a);
      }
      continue;
    }

    if (a.kind === 'fire_zone') {
      a.tickAcc += dt;
      while (a.tickInterval > 0 && a.tickAcc >= a.tickInterval - 1e-6) {
        a.tickAcc = Math.max(0, a.tickAcc - a.tickInterval);
        tickFireZone(world, a);
      }
      if (a.age >= a.duration) a.alive = false;
      continue;
    }

    if (a.kind === 'frost_storm') {
      a.tickAcc += dt;
      while (a.tickInterval > 0 && a.tickAcc >= a.tickInterval - 1e-6) {
        a.tickAcc = Math.max(0, a.tickAcc - a.tickInterval);
        tickFrostStorm(world, a);
      }
      if (a.age >= a.duration) a.alive = false;
      continue;
    }

    if (a.kind === 'ball_lightning') {
      updateBallLightningArea(world, a, dt);
      continue;
    }

    if (a.kind === 'singularity') {
      updateSingularityArea(world, a, dt);
      continue;
    }

    // Default timed visual/area lifetime (explosion, ice_burst, chain_arc)
    if (a.age >= a.duration) {
      a.alive = false;
    }
  }
}
