import type { CompiledCourse } from './compiler/compiled-course.js';
import type { CompiledSection } from './compiler/course-graph.js';
import { laneOpening } from './course-lanes.js';
import { createCourseRoute, type CourseRoute, type RouteOccurrence } from './course-route.js';
import { roadNotTakenPicture, type RoadNotTakenPicture } from './road-not-taken.js';
import { createRouteCrossSections } from './route-cross-sections.js';

/**
 * Where a run is, resolved one way for content compilation and the race alike: a run's Route starts in the start's
 * Section (`gates.start`: the entry, or a circuit's Section returning to it), its stages are counted by its race lines
 * (`createRouteCrossSections`), and its forks and appearances are found on that Route by the functions below.
 */

/**
 * A whole run of `course` through `laps` laps: its race lines, all of them (`race`) and by number (`lines`), and its
 * Route laid through its completing FINISH.
 */
export function layCourseRun(course: CompiledCourse, laps: number) {
  const lines = createRouteCrossSections(course, laps);
  const race = Object.freeze(Array.from({ length: lines.count }, (_, i) => lines.line(i)!));
  const builder = createCourseRoute(course.sections[0], course.gates.start);
  builder.extendThrough(race.find((line) => line.finish)?.s ?? Infinity);
  return Object.freeze({ route: builder.route, lines, race });
}

/** A fork: a parting at the start of its Section whose road not taken has a picture there. */
export interface CourseFork {
  readonly parting: CompiledCourse['gates']['intervals'][number]['partings'][number];
  readonly picture: RoadNotTakenPicture;
}

/** The fork at the start of `section`, or null where none is left at. */
export function courseForkAt(course: Pick<CompiledCourse, 'gates'>, section: CompiledSection): CourseFork | null {
  const parting = course.gates.intervals.find((i) => i.section === section)?.partings.find((p) => p.at.s === 0);
  const picture = parting && roadNotTakenPicture(section);
  return picture && Math.abs(picture.from) < 1e-6 ? Object.freeze({ parting: parting!, picture }) : null;
}

/** Where an entry appearing on the road appears: its Section, native station and lane ID. */
export interface CourseAppearance {
  readonly section: string;
  readonly at: number;
  readonly lane: string;
}

/** An appearance's place: the occurrence it appears on, its lane's index there and the route station it opens at. */
export interface AppearancePlace {
  readonly occurrence: RouteOccurrence;
  readonly lane: number;
  readonly opening: number;
}

/** Why an appearance has no place, and which of its fields says so. */
export interface AppearanceProblem {
  readonly field: 'section' | 'lane' | 'at';
  readonly reason: string;
}

/**
 * Where an entry appearing on the road appears in its first stage `stage` (K, 2026-12-07 and 2026-12-21), on the
 * Route as far as it is laid: on the first occurrence of its Section that begins in that stage, in its lane, where the
 * lane first has room for its vehicle, `width` wide, at or after `at` metres into the Section and before its end,
 * short of the stage's next race line. Otherwise why it has none: an `at` outside the Section among the reasons.
 */
export function appearancePlace(
  route: CourseRoute,
  lines: ReturnType<typeof createRouteCrossSections>,
  appearance: CourseAppearance,
  stage: number,
  width: number,
): AppearancePlace | AppearanceProblem {
  const { section, at } = appearance;
  const occurrence = route.occurrences.find((o) => o.section.id === section && lines.stageAt(o.start) === stage);
  if (!occurrence) return { field: 'section', reason: `No Section ${section} begins in STAGE ${stage}` };
  const lanes = occurrence.section.lanes.elements.flatMap((e) => (e.kind === 'lane' ? [e.lane] : []));
  const lane = lanes.findIndex((l) => l.id === appearance.lane);
  if (lane < 0) return { field: 'lane', reason: `${section} has no lane ${appearance.lane}` };
  // A Section holds the stations from its start up to its end: its end is the next Section's start.
  const length = occurrence.end - occurrence.start;
  if (!(at >= 0 && at < length))
    return { field: 'at', reason: `${at} m is not within ${section}, from 0 m up to its end at ${length} m` };
  const native = laneOpening(lanes[lane]!.width, at, length, width);
  if (native === null)
    return {
      field: 'at',
      reason: `Lane ${appearance.lane} of ${section} has no room for a vehicle ${width} m wide from ${at} m on`,
    };
  const opening = occurrence.start + native;
  const next = lines.after(occurrence.start);
  if (next && opening >= next.s)
    return {
      field: 'at',
      reason: `Lane ${appearance.lane} of ${section} first has room ${native.toFixed(2)} m in, past STAGE ${stage}'s next race line`,
    };
  return Object.freeze({ occurrence, lane, opening });
}
