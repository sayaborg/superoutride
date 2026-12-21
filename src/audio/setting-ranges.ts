import { DefinitionDomainError } from '../core/admission.js';

/** A DEV setting's range and the step its field moves by. */
export interface SettingRange {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

/**
 * The one check of a record of ranged settings: each of `ranges`' keys from `overrides`, or `defaults` where omitted,
 * within its range, refused at its key (`DefinitionDomainError`); a non-record is a `TypeError`.
 */
export function resolveRangedSettings<K extends string>(
  ranges: Readonly<Record<K, SettingRange>>,
  defaults: Readonly<Record<K, number>>,
  overrides: Partial<Record<K, number>>,
): Readonly<Record<K, number>> {
  if (overrides === null || typeof overrides !== 'object' || Array.isArray(overrides))
    throw new TypeError('Settings must be a record');
  const result = {} as Record<K, number>;
  for (const key of Object.keys(ranges) as K[]) {
    const value = overrides[key] === undefined ? defaults[key] : overrides[key];
    const { min, max } = ranges[key];
    if (!Number.isFinite(value) || value < min || value > max)
      throw new DefinitionDomainError(key, `${key} lies within [${min}, ${max}]`);
    result[key] = value;
  }
  return Object.freeze(result);
}
