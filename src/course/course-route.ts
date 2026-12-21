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
 * Read-only occurrence sequence shared by the Route and its resident window. An exact seam station
 * belongs to the successor when it exists; the tail answers for its end until a successor is appended.
 */
export interface RouteView {
  readonly occurrences: readonly RouteOccurrence[];
  readonly start: number;
  readonly end: number;
  /** Null while the tail has a successor. */
  readonly terminal: number | null;
  /** Outside [start, end] returns null. */
  at(s: number): RouteOccurrence | null;
}

/**
 * The append-only Route: from the entry at 0, or on a circuit starting before its line from the Section returning to
 * the entry, at negative stations before it; it never discards an occurrence.
 */
export type CourseRoute = RouteView;

/** The Route's only writer: its owner extends it. */
export interface CourseRouteBuilder {
  readonly route: CourseRoute;
  /** Append the tail Section's successor, through its exit; false at a linear course's end. */
  extend(): boolean;
  /** Extend until the requested station is present or the Route ends. */
  extendThrough(s: number): void;
}

/** A contiguous suffix of the Route that is resident for physical and rendering readers. */
export type RouteWindow = RouteView;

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

function terminalOf(occurrences: readonly RouteOccurrence[]): number | null {
  const tail = occurrences.at(-1)!;
  return tail.section.exit === null ? tail.end : null;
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
 * Assemble the Route from a course's first Section `entry`. Where the start's Section `start` is not the entry (a
 * circuit's last), the Route begins with it on the lap before, its stations negative; the entry stays at 0 in the
 * world's frame.
 */
export function createCourseRoute(entry: CompiledSection, start: CompiledSection = entry): CourseRouteBuilder {
  const lap = layCourseLap(entry);
  let occurrences: readonly RouteOccurrence[] = Object.freeze(
    (start === entry ? [0] : [-1, 0]).map((ordinal) => lap.occurrence(ordinal)),
  );
  const extend = (): boolean => {
    const ordinal = occurrences.at(-1)!.ordinal + 1;
    if (!lap.has(ordinal)) return false;
    occurrences = Object.freeze([...occurrences, lap.occurrence(ordinal)]);
    return true;
  };
  const route: CourseRoute = Object.freeze({
    get occurrences() {
      return occurrences;
    },
    start: occurrences[0]!.start,
    get end() {
      return occurrences.at(-1)!.end;
    },
    get terminal() {
      return terminalOf(occurrences);
    },
    at: (s: number) => occurrenceAt(occurrences, s),
  });
  return Object.freeze({
    route,
    extend,
    extendThrough(s: number) {
      while (occurrences.at(-1)!.end < s && extend());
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

/**
 * The resident window over a Route: always its suffix from the first retained occurrence. Only the
 * owner advances it; its occurrence list keeps its identity until the retained sequence changes.
 */
export function createRouteWindow(route: CourseRoute) {
  let first = 0;
  let source = route.occurrences;
  let occurrences = source;
  const current = () => {
    if (source !== route.occurrences || occurrences[0] !== source[first]) {
      source = route.occurrences;
      occurrences = first === 0 ? source : Object.freeze(source.slice(first));
    }
    return occurrences;
  };
  const window: RouteWindow = Object.freeze({
    get occurrences() {
      return current();
    },
    get start() {
      return current()[0]!.start;
    },
    get end() {
      return current().at(-1)!.end;
    },
    get terminal() {
      return terminalOf(current());
    },
    at: (s: number) => occurrenceAt(current(), s),
  });
  return Object.freeze({
    window,
    /** Keep the resident occurrence containing this station and every successor. */
    retainFrom(s: number) {
      const occurrence = window.at(s);
      if (!occurrence) return;
      const index = route.occurrences.indexOf(occurrence);
      if (index > first) first = index;
    },
  });
}

/** The single route-to-Section conversion used by all route readers. */
export function routeSectionS(occurrence: RouteOccurrence, s: number): number {
  return s - occurrence.start;
}

/** A Section's end is its occurrence's exactly: the seam both its Sections read. */
export function routeS(occurrence: RouteOccurrence, nativeS: number): number {
  return nativeS === occurrence.section.coordinates.domain.end ? occurrence.end : occurrence.start + nativeS;
}

/** A grid slot's route station: a grid stands in the start's Section, the Route's first occurrence. */
export const gridRouteS = (route: CourseRoute, slot: { readonly at: { readonly s: number } }) =>
  routeS(route.occurrences[0]!, slot.at.s);
