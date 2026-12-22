import { readArray, readDictionary, readNumber, readRecord, requireAdmission } from '../../src/core/admission.js';
import { MOST_VEHICLE_COLORS } from '../../src/vehicle/vehicle-sprite-library.js';

/** An 8-bit color as written in a recipe. */
export type Rgb = readonly [number, number, number];

export const sameRgb = (a: Rgb, b: Rgb) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

function readRgb(value: unknown, path: string): Rgb {
  const [r, g, b] = readArray(value, path, (v, at) => readNumber(v, at, { min: 0, max: 255, integer: true }), {
    length: 3,
  });
  return [r!, g!, b!];
}

/** Bank images, `count` of them (odd) evenly over ±`degrees`. */
export interface PictureBanks {
  readonly count: number;
  readonly degrees: number;
}

/** A shape or model recipe's bank images; absent, null: one upright image. */
export function readPictureBanks(document: Readonly<Record<string, unknown>>): PictureBanks | null {
  if (!Object.hasOwn(document, 'banks')) return null;
  const b = readRecord(document.banks, '/banks', ['count', 'degrees']);
  const count = readNumber(b.count, '/banks/count', { min: 3, max: 15, integer: true });
  requireAdmission(count % 2 === 1, 'invalid_value', '/banks/count', 'Expected an odd count, one upright');
  return Object.freeze({
    count,
    degrees: readNumber(b.degrees, '/banks/degrees', { min: 0, max: 90, exclusiveMin: true, exclusiveMax: true }),
  });
}

/**
 * A drawn set's colors, as a shape recipe gives them: how its 14 slots are shared, the body colors' keys, its palettes
 * and its brake lamp's colors. Every palette shares the slots after the body's.
 */
export function readPictureColors(document: Readonly<Record<string, unknown>>) {
  const slotRecord = readRecord(document.slots, '/slots', ['body', 'neutral', 'glass', 'accent']);
  const count = (field: string, min: number) =>
    readNumber(slotRecord[field], `/slots/${field}`, { min, max: 14, integer: true });
  const slots = {
    body: count('body', 0),
    neutral: count('neutral', 1),
    glass: 2 as const,
    accent: count('accent', 0),
  };
  requireAdmission(slotRecord.glass === 2, 'invalid_value', '/slots/glass', 'Glass takes two slots, dark and light');
  requireAdmission(
    slots.body + slots.neutral + slots.glass + slots.accent === 14,
    'invalid_value',
    '/slots',
    'The slots share the 14 picture colors',
  );
  const bodyKeys = readArray(document.bodyKeys, '/bodyKeys', (v, at) => readNumber(v, at, { min: 0, max: 255 }), {
    length: slots.body,
  });
  bodyKeys.forEach((key, index) =>
    requireAdmission(
      index === 0 || key < bodyKeys[index - 1]!,
      'invalid_value',
      `/bodyKeys/${index}`,
      'Body keys fall from the highlight to the darkest slot',
    ),
  );
  const palettes = readDictionary(document.palettes, '/palettes', (palette, path) =>
    readArray(palette, path, readRgb, { length: 14 }),
  );
  requireAdmission(
    Object.keys(palettes).length >= 1 && Object.keys(palettes).length <= MOST_VEHICLE_COLORS,
    'invalid_value',
    '/palettes',
    `A set has 1 to ${MOST_VEHICLE_COLORS} colors`,
  );
  const [first, ...others] = Object.values(palettes);
  requireAdmission(
    others.every((palette) => sameAfter(palette, first!, slots.body)),
    'invalid_value',
    '/palettes',
    'Every palette shares the neutrals, the glass and the accents: a color replaces the body colors alone',
  );
  const lamp = readRecord(document.brakeLamp, '/brakeLamp', ['off', 'on']);
  return {
    slots,
    bodyKeys,
    palettes,
    brakeLamp: { off: readRgb(lamp.off, '/brakeLamp/off'), on: readRgb(lamp.on, '/brakeLamp/on') },
  };
}

/** Whether two palettes agree in every slot after the first `body`. */
export function sameAfter(a: readonly Rgb[], b: readonly Rgb[], body: number) {
  return a.length === b.length && a.every((color, slot) => slot < body || color.join() === b[slot]!.join());
}
