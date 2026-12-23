/**
 * POLE POSITION II's road across ([POLE POSITION II road
 * data](../../../docs/originals/pole-position-ii/road-data.md#pole-position-iis-road-across)): the road ROM counts 64
 * lateral steps across its road picture, and a road palette colors each step; the palettes in turn along an interval
 * color it in stripes, and the start line's checker is two palettes by turns.
 */
import { leastLaneRadius as laneRadius } from '../../../src/course/plan-clearance.js';
import { ROAD_PALETTE_ENTRIES } from '../pole-position-hardware/colors.js';
import { romDiffers } from '../shared/conversion-errors.js';
import { isKerb } from '../shared/ground-material.js';
import { CENTRE_STEP, LANE, STEP_METRES, TRACK_STEPS } from './pole-position-ii-constants.js';
import type { Band, CrossSection } from '../shared/road-surface.js';

/** The road picture's steps: the first and last are its edge's (0 and 63), the rest its kerbs, shoulders, lines and road. */
const FIRST_STEP = 1;
const LAST_STEP = ROAD_PALETTE_ENTRIES - 2;
/** The least radius the lanes keep: a lane either side of P, the road's centre. */
export const leastLaneRadius = laneRadius(LANE);

/** A step's left edge, metres right of the road's centre. */
const lateral = (step: number) => (step - CENTRE_STEP) * STEP_METRES;

/**
 * Whether the road palettes in turn along an interval (`palettes`) draw its kerbs outside `TRACK_STEPS`: from the
 * picture's edge in, steps of one pair of colors changing along the road, the track's first steps of others.
 */
function checkKerbs(palettes: readonly (readonly number[])[]) {
  const colors = (step: number) => palettes.map((palette) => palette[step]!).join();
  const kerb = (step: number) => colors(step) === colors(FIRST_STEP) && colors(step) === colors(LAST_STEP);
  const changing = new Set(palettes.map((palette) => palette[FIRST_STEP]!)).size > 1;
  for (let step = FIRST_STEP; step <= LAST_STEP; step++)
    if (kerb(step) !== outsideTrack(step))
      throw romDiffers(`The road's kerbs do not end at its track's steps ${TRACK_STEPS.join(' and ')} (step ${step})`);
  if (!changing) throw romDiffers("The road's kerbs keep one color along the road");
}

/** Whether a step lies outside the track, its kerbs'. */
const outsideTrack = (step: number) => step < TRACK_STEPS[0] || step > TRACK_STEPS[1];

/**
 * Whether a course's kerbs are kerbs (`isKerb`), by its road palettes in turn along an interval (`palettes`): its kerbs'
 * colors along the road against its centre lane's surface's.
 */
export const kerbsAreKerbs = (palettes: readonly (readonly number[])[]) =>
  isKerb(
    palettes.map((palette) => palette[FIRST_STEP]!),
    palettes.map((palette) => palette[CENTRE_STEP + 1]!),
  );

/**
 * The road across from road palettes, each 64 colors, one a step (`palettes`, those in turn along an interval): a band
 * is the steps in turn of the same colors in each palette, every one `ASPHALT` but its kerbs, outside its track, `KERB`
 * where its course's are (`kerbs`, `kerbsAreKerbs`).
 */
export function crossSection(palettes: readonly (readonly number[])[], kerbs: boolean): CrossSection {
  if (palettes.length > 1) checkKerbs(palettes);
  const bands: Band[] = [];
  for (let step = FIRST_STEP; step <= LAST_STEP; step++) {
    const last = bands.at(-1);
    const colors = palettes.map((palette) => palette[step]!);
    const material = kerbs && outsideTrack(step) ? 'KERB' : 'ASPHALT';
    if (last && last.material === material && last.colors.every((c, k) => c === colors[k]))
      bands[bands.length - 1] = { ...last, right: lateral(step + 1) };
    else bands.push({ left: lateral(step), right: lateral(step + 1), colors, material });
  }
  return { bands, edge: -lateral(FIRST_STEP) };
}
