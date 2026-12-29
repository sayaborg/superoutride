import { lastStarted } from '../core/math.js';
import type { Writable } from '../core/writable.js';
import {
  compilePlanarTransform,
  composePlanarTransforms,
  IDENTITY_TRANSFORM,
  invertPlanarTransform,
  type PlanarTransform,
} from '../core/planar-transform.js';
import { createPlanCoordinateSample } from './geometry/plan-coordinate.js';
import type { CompiledCut, CompiledLink, CompiledSection } from './compiler/course-graph.js';
import type { CompiledCourse } from './compiler/compiled-course.js';

/** One traversal of a Section, shared by all vehicles: a lap's Section placed on that lap (`layCourseLap`). */
export interface RouteOccurrence {
  /** Its place in the course's sequence, laps counted through: 0 the entry's first, negative before it. */
  readonly ordinal: number;
  /** Whether it lies past the run's last FINISH, on the lap after its last: where what stands at the GOAL alone stands. */
  readonly goal: boolean;
  readonly section: CompiledSection;
  readonly incoming: CompiledLink | null;
  readonly start: number;
  readonly end: number;
  readonly lateralOrigin: number;
  /** Added to the Section's heights to give the Route's: the rises of the Links from the entry to it on its lap. */
  readonly heightOrigin: number;
  readonly rotation: number;
  /** The road's heading at the occurrence's start, continued along the Route from its entry (radians, not wrapped). */
  readonly heading: number;
  /** That heading on the entry's own lap: the same on every lap. */
  readonly lapHeading: number;
  readonly worldFromSection: PlanarTransform;
  readonly sectionFromWorld: PlanarTransform;
}

/**
 * The Route, read-only: the road as every vehicle and view shares it, of which the occurrences of one stretch are held,
 * the stretch about the vehicles that its owner moves on. The occurrence list keeps its identity until the stretch
 * holds others, and an occurrence keeps its own while it is held. An exact seam station belongs to the successor when
 * that is held; the last held answers for its end until then.
 */
export interface CourseRoute {
  /**
   * The occurrence the road begins with, the start's Section, in which a grid stands: the entry's, at station 0, or
   * where a circuit's start lies before its line, its last Section's on the lap before.
   */
  readonly beginning: RouteOccurrence;
  readonly occurrences: readonly RouteOccurrence[];
  /** Where the held stretch begins and ends. */
  readonly start: number;
  readonly end: number;
  /** The road's beginning where the stretch holds it, a linear course's; else null. */
  readonly origin: number | null;
  /** The road's end where the stretch holds it, a linear course's; else null. */
  readonly terminal: number | null;
  /** The held occurrence at a station; null outside [start, end]. */
  at(s: number): RouteOccurrence | null;
  /** The held occurrence of that number; null when it is not held. */
  numbered(ordinal: number): RouteOccurrence | null;
  /** The whole road, whatever stretch of it is held. */
  readonly lap: CourseLap;
  /** The station of the place at `s` on the lap where it lies nearest station `to`; `s` itself on a linear course. */
  nearest(s: number, to: number): number;
}

/** The Route's only writer: its owner says which stretch it holds. */
export interface CourseRouteOwner {
  readonly route: CourseRoute;
  /** Hold the occurrences from the one at station `from` through station `to`, as far as the road goes either way. */
  hold(from: number, to: number): void;
}

/** The road's turn over `section` from its start to its station `s`: its plan's curvature summed, not wrapped. */
export function sectionTurn(section: CompiledSection, s: number): number {
  let turn = 0;
  for (const segment of section.segments) {
    if (segment.sStart >= s) break;
    turn += segment.curvature * (Math.min(s, segment.sEnd) - segment.sStart);
  }
  return turn;
}

function occurrenceAt(occurrences: readonly RouteOccurrence[], s: number): RouteOccurrence | null {
  if (s < occurrences[0]!.start || s > occurrences.at(-1)!.end) return null;
  return occurrences[lastStarted(0, occurrences.length, (i) => occurrences[i]!.start, s)]!;
}

/** Maps the frame of the Section a Link leaves to that of the one it enters: its two cuts lie on each other. */
export function linkFrame({ from, to }: CompiledLink): PlanarTransform {
  const pose = ({ section, lateralOrigin }: CompiledCut, s: number) =>
    section.coordinates.toWorld(s, lateralOrigin, createPlanCoordinateSample());
  return compilePlanarTransform(pose(from, from.section.coordinates.domain.end), pose(to, 0));
}

/** Where a Section lies on the lap from the entry: on every lap, its place and height the same. */
type LapPlace = Pick<
  RouteOccurrence,
  | 'section'
  | 'start'
  | 'lateralOrigin'
  | 'heightOrigin'
  | 'rotation'
  | 'lapHeading'
  | 'worldFromSection'
  | 'sectionFromWorld'
>;

/**
 * Lay Sections end to end from `entry` to where the road ends or comes round to `entry` again: each one's place, and
 * where the last leads on, a circuit's again to the entry, which its compiler holds to the entry's own place
 * (`requireClosedLap`).
 */
export function laySections(entry: CompiledSection) {
  const places: LapPlace[] = [];
  let section: CompiledSection | undefined = entry;
  let [start, lateralOrigin, heightOrigin, lapHeading] = [0, 0, 0, entry.segments[0]!.start.heading];
  let worldFromSection = IDENTITY_TRANSFORM;
  do {
    places.push(
      Object.freeze({
        section,
        start,
        lateralOrigin,
        heightOrigin,
        rotation: Math.atan2(worldFromSection.sine, worldFromSection.cosine),
        lapHeading,
        worldFromSection,
        sectionFromWorld: invertPlanarTransform(worldFromSection),
      }),
    );
    const length = section.coordinates.domain.end;
    const { exit }: CompiledSection = section;
    start += length;
    lapHeading += sectionTurn(section, length);
    if (exit) {
      lateralOrigin += exit.to.lateralOrigin - exit.from.lateralOrigin;
      heightOrigin += exit.rise;
      worldFromSection = composePlanarTransforms(worldFromSection, invertPlanarTransform(linkFrame(exit)));
    }
    section = exit?.to.section;
  } while (section && section !== entry);
  return { places, end: { start, lateralOrigin, heightOrigin, lapHeading, worldFromSection } };
}

/** Whether what is placed on an occurrence's Section stands on it: what stands at the GOAL alone (`goal`) there only. */
export const standsOn = (occurrence: RouteOccurrence, goal = false) => !goal || occurrence.goal;

/**
 * One lap of a course from its first Section `entry`, each Section followed by the next through its exit: all the road
 * there is, however long a run. A circuit's lap closes, so every lap lies where the entry's does, its stations alone
 * and the road's heading going on; a linear course is one lap. The Section numbered `ordinal` is found from the lap
 * alone, by no Section between. `laps` is the laps of the run on it, null where none ends.
 */
export function layCourseLap(entry: CompiledSection, laps: number | null = null) {
  const { places, end } = laySections(entry);
  const circuit = places.at(-1)!.section.exit !== null;
  const count = places.length;
  const turn = end.lapHeading - places[0]!.lapHeading;
  const lapOf = (ordinal: number) => Math.floor(ordinal / count);
  const indexOf = (ordinal: number) => ordinal - lapOf(ordinal) * count;
  const placeOf = (ordinal: number) => places[indexOf(ordinal)]!;
  const startOf = (ordinal: number) => lapOf(ordinal) * end.start + placeOf(ordinal).start;
  return Object.freeze({
    sections: Object.freeze(places.map(({ section }) => section)) as readonly CompiledSection[],
    circuit,
    /** Metres of road in the lap. */
    length: end.start,
    /** Whether the road has a Section numbered `ordinal`: on a circuit always, before the entry too. */
    has: (ordinal: number) => circuit || (ordinal >= 0 && ordinal < count),
    /** The route station Section `ordinal` begins at, where the one before it ends. */
    startOf,
    /** The station of the place at `s` on the lap where it lies nearest station `to`; `s` itself on a linear course. */
    nearest: (s: number, to: number) => (circuit ? s - Math.round((s - to) / end.start) * end.start : s),
    lateralOriginOf: (ordinal: number) => placeOf(ordinal).lateralOrigin,
    /** Section `ordinal` on the Route. */
    occurrence(ordinal: number): RouteOccurrence {
      const place = placeOf(ordinal);
      return Object.freeze({
        ...place,
        ordinal,
        goal: lapOf(ordinal) === laps,
        incoming: places.at(indexOf(ordinal) - 1)!.section.exit,
        start: startOf(ordinal),
        end: startOf(ordinal + 1),
        heading: lapOf(ordinal) * turn + place.lapHeading,
      });
    },
  });
}

/** A course's road laid as one lap (`layCourseLap`). */
export type CourseLap = ReturnType<typeof layCourseLap>;

/**
 * The Route of a course from its first Section `entry`. Where the start's Section `start` is not the entry (a circuit's
 * last), the road begins with it on the lap before, its stations negative; the entry stays at 0 in the world's frame.
 * It holds the road from its beginning through the entry until its owner says otherwise. `laps` is its run's
 * (`layCourseLap`).
 */
export function createCourseRoute(
  entry: CompiledSection,
  start: CompiledSection = entry,
  laps: number | null = null,
): CourseRouteOwner {
  const lap = layCourseLap(entry, laps);
  const beginning = start === entry ? 0 : -1;
  let occurrences: readonly RouteOccurrence[] = [];
  const numbered = (ordinal: number) => occurrences[ordinal - (occurrences[0]?.ordinal ?? 0)] ?? null;
  const holdNumbers = (first: number, last: number) => {
    if (occurrences[0]?.ordinal === first && occurrences.at(-1)!.ordinal === last) return;
    occurrences = Object.freeze(
      Array.from({ length: last - first + 1 }, (_, i) => numbered(first + i) ?? lap.occurrence(first + i)),
    );
  };
  holdNumbers(beginning, 0);
  const route: CourseRoute = Object.freeze({
    beginning: occurrences[0]!,
    get occurrences() {
      return occurrences;
    },
    get start() {
      return occurrences[0]!.start;
    },
    get end() {
      return occurrences.at(-1)!.end;
    },
    get origin() {
      return occurrences[0]!.incoming === null ? occurrences[0]!.start : null;
    },
    get terminal() {
      const last = occurrences.at(-1)!;
      return last.section.exit === null ? last.end : null;
    },
    at: (s: number) => occurrenceAt(occurrences, s),
    numbered,
    lap,
    nearest: lap.nearest,
  });
  return Object.freeze({
    route,
    hold(from: number, to: number) {
      let first = occurrences[0]!.ordinal,
        last = occurrences.at(-1)!.ordinal;
      while (lap.has(first - 1) && lap.startOf(first) > from) first--;
      while (lap.has(first + 1) && lap.startOf(first + 1) <= from) first++;
      while (last > first && lap.startOf(last) >= to) last--;
      last = Math.max(first, last);
      while (lap.has(last + 1) && lap.startOf(last + 1) < to) last++;
      holdNumbers(first, last);
    },
  });
}

/**
 * A course's Route from its entry as its map draws it: one lap of a circuit, else to its end; each occurrence carries
 * its transform to the world.
 */
export function courseMapRoute(course: Pick<CompiledCourse, 'sections'>): readonly RouteOccurrence[] {
  const lap = layCourseLap(course.sections[0]);
  return lap.sections.map((_, index) => lap.occurrence(index));
}

/** A point of the road: its station and lateral, on one ruler, a Section's or the Route's. */
export interface RoadPosition {
  readonly s: number;
  readonly l: number;
}

/**
 * A Section's position on the Route, the one conversion: its station and lateral together. A Section's end is its
 * occurrence's exactly, the seam both its Sections read. A place across the whole road is its point on the plan line,
 * lateral 0. A reader that converts many times a step gives its own `out`.
 */
export function routePosition(
  occurrence: RouteOccurrence,
  s: number,
  l: number,
  out: Writable<RoadPosition> = { s: 0, l: 0 },
): RoadPosition {
  out.s = s === occurrence.section.coordinates.domain.end ? occurrence.end : occurrence.start + s;
  out.l = l - occurrence.lateralOrigin;
  return out;
}

/** The Route's position in one of its occurrences' Section: `routePosition`'s inverse, the end's exactly its Section's. */
export function sectionPosition(
  occurrence: RouteOccurrence,
  s: number,
  l: number,
  out: Writable<RoadPosition> = { s: 0, l: 0 },
): RoadPosition {
  out.s = s === occurrence.end ? occurrence.section.coordinates.domain.end : s - occurrence.start;
  out.l = l + occurrence.lateralOrigin;
  return out;
}
