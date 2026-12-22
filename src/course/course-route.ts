import type { Writable } from '../core/writable.js';
import {
  composePlanarTransforms,
  IDENTITY_TRANSFORM,
  invertPlanarTransform,
  repeatPlanarTransform,
  type PlanarTransform,
} from '../core/planar-transform.js';
import type { CompiledLink, CompiledSection } from './compiler/course-graph.js';
import type { CompiledCourse } from './compiler/compiled-course.js';

/** One traversal of a Section, shared by all vehicles: a lap's Section placed on that lap (`layCourseLap`). */
export interface RouteOccurrence {
  /** Its place in the course's sequence, laps counted through: 0 the entry's first, negative before it. */
  readonly ordinal: number;
  readonly section: CompiledSection;
  readonly incoming: CompiledLink | null;
  readonly start: number;
  readonly end: number;
  readonly lateralOrigin: number;
  /** Added to the Section's heights to give the Route's: the rises of the Links the Route has crossed to it. */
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
  /** The road's end where the stretch holds it, a linear course's; else null. */
  readonly terminal: number | null;
  /** The held occurrence at a station; null outside [start, end]. */
  at(s: number): RouteOccurrence | null;
  /** The held occurrence of that number; null when it is not held. */
  numbered(ordinal: number): RouteOccurrence | null;
}

/** The Route's only writer: its owner says which stretch it holds. */
export interface CourseRouteOwner {
  readonly route: CourseRoute;
  /** Hold the occurrences from the one at station `from` through station `to`, as far as the road goes. */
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
  let lo = 0,
    hi = occurrences.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (occurrences[mid]!.start <= s) lo = mid + 1;
    else hi = mid;
  }
  return occurrences[lo - 1]!;
}

/** Where a Section begins on the entry's own lap. */
type LapPlace = Pick<RouteOccurrence, 'start' | 'lateralOrigin' | 'heightOrigin' | 'heading' | 'worldFromSection'>;

/**
 * One lap of a course from its first Section `entry`, each Section followed by the next through its exit: all the road
 * there is, however long a run. A circuit's lap carries the entry's place to the next lap's, and every lap is the
 * entry's moved on by it so many times; a linear course is one lap. The Section numbered `ordinal` is found from the lap
 * alone, by no Section between.
 */
export function layCourseLap(entry: CompiledSection) {
  const sections = [entry];
  for (let section = entry.exit?.to.section; section && section !== entry; section = section.exit?.to.section)
    sections.push(section);
  // Where each Section begins; after them, where the last ends: on a circuit, the entry's place on the next lap.
  let next: LapPlace = {
    start: 0,
    lateralOrigin: 0,
    heightOrigin: 0,
    heading: entry.segments[0]!.start.heading,
    worldFromSection: IDENTITY_TRANSFORM,
  };
  const places = sections.map((section) => {
    const place = next;
    const { exit } = section;
    const length = section.coordinates.domain.end;
    next = {
      start: place.start + length,
      lateralOrigin: place.lateralOrigin + (exit ? exit.to.lateralOrigin - exit.from.lateralOrigin : 0),
      heightOrigin: place.heightOrigin + (exit ? exit.rise : 0),
      heading: place.heading + sectionTurn(section, length),
      worldFromSection: exit
        ? composePlanarTransforms(place.worldFromSection, invertPlanarTransform(exit.toFromFrom))
        : place.worldFromSection,
    };
    return place;
  });
  const circuit = sections.at(-1)!.exit !== null;
  const count = sections.length;
  const lapOf = (ordinal: number) => Math.floor(ordinal / count);
  // The entry's own lap's value `of` a Section's place, moved on by the laps before it.
  const at = (ordinal: number, of: 'start' | 'lateralOrigin' | 'heightOrigin') => {
    const lap = lapOf(ordinal);
    return lap * next[of] + places[ordinal - lap * count]![of];
  };
  return Object.freeze({
    sections: Object.freeze(sections) as readonly CompiledSection[],
    circuit,
    /** Metres of road in the lap. */
    length: next.start,
    /** Whether the road has a Section numbered `ordinal`: on a circuit always, before the entry too. */
    has: (ordinal: number) => circuit || (ordinal >= 0 && ordinal < count),
    /** The route station Section `ordinal` begins at, where the one before it ends. */
    startOf: (ordinal: number) => at(ordinal, 'start'),
    lateralOriginOf: (ordinal: number) => at(ordinal, 'lateralOrigin'),
    /** Section `ordinal` on the Route. */
    occurrence(ordinal: number): RouteOccurrence {
      const lap = lapOf(ordinal);
      const index = ordinal - lap * count;
      const place = places[index]!;
      const worldFromSection = composePlanarTransforms(
        repeatPlanarTransform(next.worldFromSection, lap),
        place.worldFromSection,
      );
      return Object.freeze({
        ordinal,
        section: sections[index]!,
        incoming: sections.at(index - 1)!.exit,
        start: at(ordinal, 'start'),
        end: at(ordinal + 1, 'start'),
        lateralOrigin: at(ordinal, 'lateralOrigin'),
        heightOrigin: at(ordinal, 'heightOrigin'),
        rotation: Math.atan2(worldFromSection.sine, worldFromSection.cosine),
        heading: lap * (next.heading - places[0]!.heading) + place.heading,
        lapHeading: place.heading,
        worldFromSection,
        sectionFromWorld: invertPlanarTransform(worldFromSection),
      });
    },
  });
}

/**
 * The Route of a course from its first Section `entry`. Where the start's Section `start` is not the entry (a circuit's
 * last), the road begins with it on the lap before, its stations negative; the entry stays at 0 in the world's frame.
 * It holds the road from its beginning through the entry until its owner says otherwise.
 */
export function createCourseRoute(entry: CompiledSection, start: CompiledSection = entry): CourseRouteOwner {
  const lap = layCourseLap(entry);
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
    get terminal() {
      const last = occurrences.at(-1)!;
      return last.section.exit === null ? last.end : null;
    },
    at: (s: number) => occurrenceAt(occurrences, s),
    numbered,
  });
  return Object.freeze({
    route,
    hold(from: number, to: number) {
      let first = occurrences[0]!.ordinal,
        last = occurrences.at(-1)!.ordinal;
      while (first > beginning && lap.startOf(first) > from) first--;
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

/** The Route's position in one of its occurrences' Section: `routePosition`'s inverse. */
export function sectionPosition(
  occurrence: RouteOccurrence,
  s: number,
  l: number,
  out: Writable<RoadPosition> = { s: 0, l: 0 },
): RoadPosition {
  out.s = s - occurrence.start;
  out.l = l + occurrence.lateralOrigin;
  return out;
}
