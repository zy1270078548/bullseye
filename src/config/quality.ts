export type QualityPreset = 'auto' | 'high' | 'low';
export type ResolvedQuality = 'high' | 'low';

export interface QualityConfig {
  maxDpr: number;
  maxParticles: number;
  enableDecals: boolean;
  enablePostFx: boolean;
  enableShadow: boolean;
}

export const QUALITY_CONFIG: Record<ResolvedQuality, QualityConfig> = {
  high: {
    maxDpr: 2.0,
    maxParticles: 600,
    enableDecals: true,
    enablePostFx: true,
    enableShadow: true,
  },
  low: {
    maxDpr: 1.5,
    maxParticles: 200,
    enableDecals: false,
    enablePostFx: false,
    enableShadow: false,
  },
};

export const SIM_LIMITS = {
  maxMonsters: 300,
  maxProjectiles: 400,
  maxAreas: 80,
  maxDamageNumbers: 60,
  fixedStepSec: 1 / 60,
  maxStepsPerFrame: 8,
  maxFrameDtSec: 0.1,
} as const;
