import { requireLoaded } from '../../src/content/content-load-error.js';
import { planRun } from '../../src/race/run-plan.js';

const SERIES = Object.freeze({ id: 'test', title: 'TEST', racingLines: 'own', classes: [] });

/**
 * A class of one test's own, on `course` with the candidate `vehicleId` (`SeriesClass`): `rivals` rivals of the
 * player's own vehicle in the grid's first slots, their colors drawn by the run's seed, the player in the slot behind
 * them (`playerSlot` `last`), `laps` laps, `traffic` (none by default) and no clock; `entries` replaces the field.
 */
export function fieldClass(course, vehicleId, options = {}) {
  const { rivals = 0, laps = 1, traffic = null, timeMargin = null, playerSlot = 'last', chase = null } = options;
  const entries = (
    options.entries ??
    Array.from({ length: rivals + 1 }, (_, slot) => ({ vehicle: vehicleId, color: null, stages: null, slot }))
  ).map((entry, i) =>
    Object.freeze({
      appears: null,
      course: null,
      messages: null,
      ...entry,
      source: `/classes/0/courses/0/entries/${i}`,
    }),
  );
  return Object.freeze({
    series: SERIES,
    id: 'test',
    title: 'TEST',
    courses: [Object.freeze({ course: course.id, entries, traffic, timeMargin })],
    laps,
    vehicles: [vehicleId],
    playerSlot,
    chase,
    rankLimits: {},
    fixedColors: false,
    source: '/classes/0',
  });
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
  plan(fieldClass(course, vehicleId, options), course, vehicles, vehicleId, options);
