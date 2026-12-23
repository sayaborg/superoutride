import { requireLoaded } from '../../src/content/content-load-error.js';
import {
  compileSeriesCatalog,
  SERIES_DOCUMENT_FORMAT,
  SERIES_DOCUMENT_VERSION,
} from '../../src/content/series-catalog.js';
import { planRun } from '../../src/race/run-plan.js';

/**
 * A class of one test's own on `course` with the candidate `vehicleId`, read from its series document as a delivered
 * one is: `rivals` rivals of the player's own vehicle, in its default color, in the grid's first slots, the player in
 * the slot behind them (`playerSlot` `last`), `laps` laps, no `traffic` (its document's groups), no clock and no
 * `chase`; `slots` replaces the entries' grid slots, null for a CHASE's rival.
 */
export function fieldClass(course, vehicles, vehicleId, options = {}) {
  const { rivals = 0, laps = 1, traffic = null, timeMargin = null, playerSlot = 'last', chase = null } = options;
  const { slots = Array.from({ length: rivals + 1 }, (_, slot) => slot) } = options;
  const color = vehicles.find((v) => v.compiledVehicle.id === vehicleId).listing.visuals.palette;
  const value = {
    format: SERIES_DOCUMENT_FORMAT,
    version: SERIES_DOCUMENT_VERSION,
    id: 'test',
    title: 'TEST',
    description: 'A series of one test, not delivered.',
    image: null,
    music: { title: null },
    dev: true,
    racingLines: 'own',
    classes: [
      {
        id: 'test',
        title: 'TEST',
        courses: [{ course: course.id }],
        laps,
        vehicles: [vehicleId],
        entries: slots.map((slot) => ({
          vehicle: vehicleId,
          color,
          start: slot === null ? { from: 'chase' } : { from: 'grid', slot, stages: null },
          messages: null,
        })),
        playerSlot,
        chase,
        rankLimits: {},
        traffic,
        timeMargin,
        fixedColors: false,
      },
    ],
  };
  const source = { id: 'test', path: 'test.series.json', value, sha256: '' };
  return requireLoaded(compileSeriesCatalog([source], [course.id], vehicles, {}, [])).seriesClass('test', 'test');
}

/** `runClass` with its offer on `courseId` changed by `change` (the offer's values to replace). */
export function withOffer(runClass, courseId, change) {
  return Object.freeze({
    ...runClass,
    courses: runClass.courses.map((offer) =>
      offer.course === courseId || offer.course === null ? Object.freeze({ ...offer, ...change(offer) }) : offer,
    ),
  });
}

/** The plan of `runClass` on `course` for `vehicleId` in `session` (RACE by default), admitted. */
export function plan(runClass, course, vehicles, vehicleId, { session = 'RACE', color = null, initialSpeed = 0 } = {}) {
  return requireLoaded(
    planRun(
      { runClass, session, vehicleId, color },
      course,
      vehicles,
      `content/series/${runClass.series.id}`,
      initialSpeed,
    ),
  );
}

/** The plan of a test's own class (`fieldClass`) on `course` in `vehicleId`, in RACE unless `session` says otherwise. */
export const fieldPlan = (course, vehicles, vehicleId, options = {}) =>
  plan(fieldClass(course, vehicles, vehicleId, options), course, vehicles, vehicleId, options);
