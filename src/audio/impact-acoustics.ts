import { DEFAULT_AUDIO_SETTINGS } from './audio-defaults.js';
import type { ImpactRecording } from './recordings.js';
import { resolveRangedSettings } from './setting-ranges.js';

/**
 * Impacts: each contact that begins plays its counterpart's recording once at `W / (W + reference)` of full volume,
 * from the work `W` its damper term dissipated, the same form as the tire's work response. The reference work is one
 * listening setting per counterpart (DEV IMPACT panel), since the counterparts' masses differ by orders of magnitude.
 * NOT measured values.
 */
export type ImpactSettings = Readonly<Record<`${ImpactRecording}Joules`, number>>;

// About a quarter to four times each default.
export const IMPACT_SETTING_RANGES: Readonly<Record<keyof ImpactSettings, { min: number; max: number; step: number }>> =
  Object.freeze({
    vehicleJoules: Object.freeze({ min: 12500, max: 200000, step: 500 }),
    wallJoules: Object.freeze({ min: 25000, max: 400000, step: 1000 }),
    objectJoules: Object.freeze({ min: 25000, max: 400000, step: 1000 }),
    movableJoules: Object.freeze({ min: 1750, max: 28000, step: 50 }),
  });

export function resolveImpactSettings(overrides: Partial<ImpactSettings> = {}): ImpactSettings {
  return resolveRangedSettings(IMPACT_SETTING_RANGES, DEFAULT_AUDIO_SETTINGS.impact, overrides);
}

/** An impact's volume, 0–1, from its work (J) against its counterpart's reference work. */
export function impactVolume(settings: ImpactSettings, counterpart: ImpactRecording, work: number): number {
  const reference = settings[`${counterpart}Joules`];
  return work > 0 ? work / (work + reference) : 0;
}
