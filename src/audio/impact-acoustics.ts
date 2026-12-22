import { deepFreeze } from '../core/admission.js';
import { DEFAULT_AUDIO_SETTINGS, type ImpactSettings } from './audio-settings.js';
import type { ImpactRecording } from './recordings.js';
import { resolveRangedSettings, type SettingRange } from './setting-ranges.js';

/**
 * Impacts: each contact that begins plays its counterpart's recording once at `W / (W + reference)` of full volume,
 * from the work `W` its damper term dissipated, the same form as the tire's work response. The reference work is one
 * listening setting per counterpart (DEV IMPACT panel), since the counterparts' masses differ by orders of magnitude.
 * NOT measured values.
 */

// About a quarter to four times each default.
export const IMPACT_SETTING_RANGES: Readonly<Record<keyof ImpactSettings, SettingRange>> = deepFreeze({
  vehicleJoules: { min: 12500, max: 200000, step: 500 },
  wallJoules: { min: 25000, max: 400000, step: 1000 },
  objectJoules: { min: 25000, max: 400000, step: 1000 },
  movableJoules: { min: 1750, max: 28000, step: 50 },
});

export function resolveImpactSettings(overrides: Partial<ImpactSettings> = {}): ImpactSettings {
  return resolveRangedSettings(IMPACT_SETTING_RANGES, DEFAULT_AUDIO_SETTINGS.impact, overrides);
}

/** An impact's volume, 0–1, from its work (J) against its counterpart's reference work. */
export function impactVolume(settings: ImpactSettings, counterpart: ImpactRecording, work: number): number {
  const reference = settings[`${counterpart}Joules`];
  return work > 0 ? work / (work + reference) : 0;
}
