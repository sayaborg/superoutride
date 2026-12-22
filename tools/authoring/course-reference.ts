import type { CompiledCourse } from '../../src/course/compiler/compiled-course.js';
import { COURSE_REFERENCE_TIMES_FORMAT, courseBudgetLandmarks } from '../../src/content/course-time-budgets.js';
import { layCourseRun } from '../../src/course/course-run.js';
import type { SavedReferenceVehicle } from './measured-products.js';
import type { runCourseReference } from './reference-run.js';

/** What of a reference run its times are taken from. */
export type ReferenceRunEvents = Pick<ReturnType<typeof runCourseReference>, 'elapsedSeconds'> & {
  readonly events: readonly { readonly landmarkId: string; readonly lap: number; readonly timeSeconds: number }[];
};

/**
 * A vehicle's reference times on a course, in seconds and before any margin, from its reference run: from START to the
 * first gate, and from each budget landmark on each lap to the next gate. The run is through the course's maximum laps
 * and records exactly the race lines it crosses, in order, each after the one before, and ends at the last.
 */
export function referenceTimesOf(
  course: CompiledCourse,
  { elapsedSeconds, events }: ReferenceRunEvents,
): Pick<SavedReferenceVehicle, 'initialSeconds' | 'after'> {
  const { race } = layCourseRun(course, course.rules.maxLaps);
  const crossed = race.slice(0, race.findIndex((line) => line.finish) + 1);
  const refuse = (reason: string): never => {
    throw new Error(`Reference run on ${course.id}: ${reason}`);
  };
  if (events.length !== crossed.length) refuse(`expected ${crossed.length} race lines, not ${events.length}`);
  /** The seconds from the race line before each, or from START. */
  const intervals = crossed.map(({ landmark, lap }, i) => {
    const event = events[i]!;
    if (event.landmarkId !== landmark.id || event.lap !== lap)
      refuse(`expected ${landmark.id} on lap ${lap}, not ${event.landmarkId} on lap ${event.lap}`);
    const seconds = event.timeSeconds - (i ? events[i - 1]!.timeSeconds : 0);
    return seconds > 0 ? seconds : refuse(`${landmark.id} on lap ${lap} is not after the race line before it`);
  });
  if (elapsedSeconds !== events.at(-1)?.timeSeconds) refuse('it does not end at its last race line');
  const after = (gate: object, lap: number) =>
    intervals[crossed.findIndex((line) => line.landmark === gate && line.lap === lap) + 1]!;
  return {
    initialSeconds: intervals[0]!,
    after: courseBudgetLandmarks(course).map(({ gate, laps }) => [
      gate.id,
      Array.from({ length: laps }, (_, i) => after(gate, i + 1)),
    ]),
  };
}

/**
 * The delivered reference times of a course and vehicle, in seconds before any margin, from its saved ones: a run
 * derives its time budgets from them with its class's `timeMargin` (`readCourseTimeBudgets`).
 */
export function courseReferenceTimesProduct(
  course: CompiledCourse,
  { vehicleSha256, initialSeconds, after }: SavedReferenceVehicle,
) {
  return {
    ...COURSE_REFERENCE_TIMES_FORMAT,
    courseBuildSha256: course.identity.buildSha256,
    vehicleSha256,
    initialSeconds,
    after,
  };
}
