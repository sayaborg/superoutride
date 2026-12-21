import type { CompiledCourse } from './compiler/compiled-course.js';
import type { CompiledCourseLandmark } from './compiler/course-rules.js';
import { routeS, routeSectionS, type CourseRoute, type RouteOccurrence } from './course-route.js';

export interface RouteCrossSection {
  readonly s: number;
  readonly left: number;
  readonly right: number;
  readonly occurrence: RouteOccurrence;
}

export interface RouteRaceLine extends RouteCrossSection {
  readonly landmark: CompiledCourseLandmark;
  readonly kind: 'checkpoint' | 'finish';
  readonly lap: number;
  readonly finish: boolean;
}

export interface RoutePosition {
  readonly s: number;
  readonly l: number;
}

/** Arrival owns a forward crossing. Width is the closed route coordinate domain at the line. */
export function routeCrossingFraction(
  line: RouteCrossSection,
  previous: RoutePosition,
  current: RoutePosition,
): number | null {
  if (!(previous.s < line.s && current.s >= line.s)) return null;
  const u = (line.s - previous.s) / (current.s - previous.s);
  const l = previous.l + u * (current.l - previous.l);
  return l >= line.left && l <= line.right ? u : null;
}

/**
 * One shared index over the append-only Route. Stable route stations survive list replacement. A circuit's race lines
 * run to the finish of lap `lapCount`, and without end when it is null: a run without a finish, whose finish lines
 * count laps and never finish it.
 */
export function createRouteCrossSections(route: CourseRoute, course: CompiledCourse, lapCount: number | null) {
  const rules = new Map(course.gates.intervals.map((interval) => [interval.section, interval]));
  let indexed: readonly RouteOccurrence[] = [];
  let race: readonly RouteRaceLine[] = [];
  const laps = new WeakMap<RouteOccurrence, number>();
  // Follow finish lines from the entry through occurrences the index has not yet seen.
  let cursor = course.entry,
    cursorStart = 0,
    cursorLap = 1;
  const occurrenceLap = (occurrence: RouteOccurrence) => {
    if (course.type !== 'CIRCUIT') return 1;
    const known = laps.get(occurrence);
    if (known !== undefined) return known;
    while (cursorStart < occurrence.start) {
      if (rules.get(cursor)!.finish) cursorLap++;
      cursorStart += cursor.coordinates.domain.end;
      cursor = cursor.outgoing[0]!.to.section;
    }
    laps.set(occurrence, cursorLap);
    return cursorLap;
  };
  const bounds = { left: 0, right: 0 };
  const line = (occurrence: RouteOccurrence, nativeS: number): RouteCrossSection => {
    const s = routeS(occurrence, nativeS);
    const owner = route.at(s)!;
    owner.section.coordinates.domain.lateralAt(routeSectionS(owner, s), bounds);
    return {
      s,
      left: bounds.left - owner.lateralOrigin,
      right: bounds.right - owner.lateralOrigin,
      occurrence,
    };
  };
  const sync = () => {
    if (indexed === route.occurrences) return;
    indexed = route.occurrences;
    const nextRace: RouteRaceLine[] = [];
    for (const occurrence of indexed) {
      const interval = rules.get(occurrence.section)!;
      const lap = occurrenceLap(occurrence);
      // A circuit's Section run before its entry, from a start before its line, places no line: laps count from it.
      if (occurrence.start >= 0 && (lapCount === null || lap <= lapCount)) {
        for (const landmark of interval.checkpoints)
          nextRace.push(
            Object.freeze({ ...line(occurrence, landmark.at.s), landmark, kind: 'checkpoint', lap, finish: false }),
          );
        if (interval.finish)
          nextRace.push(
            Object.freeze({
              ...line(occurrence, interval.finish.at.s),
              landmark: interval.finish,
              kind: 'finish',
              lap,
              finish: course.type !== 'CIRCUIT' || lap === lapCount,
            }),
          );
      }
    }
    race = Object.freeze(nextRace);
  };
  // How many race lines lie at or before route station `s`.
  const linesTo = (s: number) => {
    sync();
    let lo = 0,
      hi = race.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (race[mid]!.s <= s) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  return Object.freeze({
    get race() {
      sync();
      return race;
    },
    after(s: number): RouteRaceLine | null {
      // The index first: it brings the lines up to the Route before they are read.
      const index = linesTo(s);
      return race[index] ?? null;
    },
    /** The stage route station `s` lies in: one more than the race lines at or before it. */
    stageAt(s: number): number {
      return linesTo(s) + 1;
    },
  });
}
