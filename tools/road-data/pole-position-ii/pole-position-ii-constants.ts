/**
 * POLE POSITION II's own constants and fixed rules, each with its reason
 * ([POLE POSITION II road data](../../../docs/pole-position-ii-road-data.md#pole-position-iis-constants)).
 */

import { LANE_METRES, TRACK_LANES } from '../shared/shared-constants.js';

/**
 * The road ROM's steps of its track, from its kerbs' inner edges, steps 5 to 58: its kerbs, red and white by turns along
 * the road, steps 1 to 4 and 59 to 62 (`crossSection` checks them).
 */
export const TRACK_STEPS = [5, 58] as const;
/** The road ROM's lateral steps a lane: the lanes lie between the edge lines, steps 8 to 31 and 32 to 55. */
export const LANE_STEPS = 24;
/**
 * How far the player's x ($8188) goes either side of P: its word's ends, ±32,767. Nothing holds it: the first program's
 * 0x2B52 and the second's 0x2B04 add its sideways movement to it and only leave it unstored where the sum overflows
 * (`readCarLimit` checks them), so it stops at the word's end, which no instruction names.
 */
export const CAR_X_END = 0x7fff;
/**
 * The road's lateral step, metres: its road is a racing road whose track, its 54 steps, is `TRACK_LANES` lanes (K,
 * 2026-12-08).
 */
export const STEP_METRES = (TRACK_LANES['pole-position-ii'] * LANE_METRES) / (TRACK_STEPS[1] - TRACK_STEPS[0] + 1);
/** The road's lane, metres: its lanes' steps between its edge lines, a half of the road between them. */
export const LANE = LANE_STEPS * STEP_METRES;
/**
 * The road ROM's steps' screen pixels a step for each road line nearer: its steps 8 to 55 span 74 pixels at line 20
 * and 406 at line 127, growing alike from about line −4, as the boards' projection does (research).
 */
export const ROAD_STEP_PIXELS = (406 - 74) / (127 - 20) / 48;
/** The road ROM's lateral count at the road's centre. */
export const CENTRE_STEP = 32;
/**
 * The factory settings (MAME's driver's defaults): the speed shown in km/h at the average speed, the shown speed's
 * first factor (0x1F38's entry 0), and a race of four laps (the Goal setting's).
 */
export const SPEED_ENTRY = 0;
export const LAPS = 4;
/** The conversion's course ids, by the programs' course numbers. */
export const COURSE_IDS = [
  'pole-position-ii-fuji',
  'pole-position-ii-test',
  'pole-position-ii-suzuka',
  'pole-position-ii-seaside',
];
/**
 * The courses with a model and their models (K, 2026-11-08): FUJI on Fuji Speedway from 1975 to 1983, SUZUKA on Suzuka
 * from 1983 to 1984 and SEASIDE on the 1982 United States Grand Prix West at Long Beach, by the programs' course
 * numbers.
 */
export const MODELS: ReadonlyMap<number, string> = new Map([
  [0, 'fuji_1975_1983'],
  [2, 'suzuka_1983_1984'],
  [3, 'long_beach_1982'],
]);
/** The road's width a lap on its model keeps off itself by: its two lanes. */
export const ROAD_WIDTH = 2 * LANE;
/**
 * The courses raised again with no model as rings that need not close (Stage OL, K, 2026-12-14), a trial: each its
 * course number and its id. Its table at the clock's intervals, turned once round a lap, its place not closed.
 */
export const OPEN_COURSES: ReadonlyMap<number, string> = new Map([
  [0, 'pole-position-ii-fuji-open'],
  [3, 'pole-position-ii-seaside-open'],
]);
/**
 * The courses raised as their open courses are but turned as their original's sky turns (Stage OL, K, 2026-12-15), a
 * trial: each its course number and its id. Its heading, too, not closed.
 */
export const SKY_COURSES: ReadonlyMap<number, string> = new Map([[0, 'pole-position-ii-fuji-sky']]);
/** TEST's course number, and its two long straights made 66 intervals each (K, 2026-11-04). */
export const TEST = 1;
export const TEST_STRAIGHT = 66;
/**
 * The background's last row's place below the horizon: the screen's row 127, the road vanishing at its line −3.85
 * (row 124.15), so three rows below the first below the horizon (Sky baking's count, 0 that first).
 */
export const BACKGROUND_BOTTOM = 3;
/**
 * The airship's and plane's lowest colored pixel's height above the road at the distance where the original's screen
 * shows them 1:1, metres (K, 2026-11-05, provisional: K decides it by looking in DEV).
 */
export const CRAFT_HEIGHT = 30;
/**
 * The share the airship and plane keep, about the original's camera, of their size, distance and height above its eye
 * (K, 2026-11-05): from GO they look as the original's screen shows them.
 */
export const CRAFT_SCALE = 1 / 3;
