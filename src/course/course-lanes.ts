import { courseBoundaryAt, type CompiledBoundary } from './course-boundaries.js';
import type { Lateral } from './course-document.js';

/** One compiled lane: its left edge, centre and right edge along the Section, and its width. */
export interface CompiledLane {
  readonly id: string;
  readonly left: CompiledBoundary;
  readonly center: CompiledBoundary;
  readonly right: CompiledBoundary;
  readonly width: CompiledBoundary;
}

/**
 * A Section's cross-section, left to right: each lane with its lines, and each median's width. The centre lane's centre
 * is the centreline. Every line has a vertex at every station where any width changes slope.
 */
export interface CompiledLanes {
  readonly elements: readonly (
    | { readonly kind: 'lane'; readonly lane: CompiledLane }
    | { readonly kind: 'median'; readonly width: CompiledBoundary }
  )[];
  readonly center: CompiledLane;
}

/** The lane named `id` in a Section's cross-section, or undefined when it has none: the one lane reference lookup. */
export function courseLane(lanes: CompiledLanes, id: string): CompiledLane | undefined {
  for (const element of lanes.elements) if (element.kind === 'lane' && element.lane.id === id) return element.lane;
  return undefined;
}

/** A road at a station: lanes of positive width touching side by side, with no median of positive width between. */
export interface CourseRoad {
  /** The road's lanes, left to right. */
  readonly lanes: readonly CompiledLane[];
  readonly left: number;
  readonly right: number;
}

/** The roads at station `s`, left to right. A lane of zero width there is absent and divides nothing. */
export function courseRoadsAt(lanes: CompiledLanes, s: number): CourseRoad[] {
  const roads: CourseRoad[] = [];
  let current: CompiledLane[] = [];
  const close = () => {
    if (current.length)
      roads.push(
        Object.freeze({
          lanes: Object.freeze(current),
          left: courseBoundaryAt(current[0]!.left, s),
          right: courseBoundaryAt(current.at(-1)!.right, s),
        }),
      );
    current = [];
  };
  for (const element of lanes.elements) {
    if (element.kind === 'median') {
      if (courseBoundaryAt(element.width, s) > 0) close();
    } else if (courseBoundaryAt(element.lane.width, s) > 0) current.push(element.lane);
  }
  close();
  return roads;
}

/**
 * The road at station `s` that holds `lane`, as `courseRoadsAt` gives it, building that road alone; undefined when
 * `lane` has zero width there.
 */
export function courseRoadOf(lanes: CompiledLanes, lane: CompiledLane, s: number): CourseRoad | undefined {
  let current: CompiledLane[] = [],
    holds = false;
  const road = () =>
    Object.freeze({
      lanes: Object.freeze(current),
      left: courseBoundaryAt(current[0]!.left, s),
      right: courseBoundaryAt(current.at(-1)!.right, s),
    });
  for (const element of lanes.elements) {
    if (element.kind === 'median') {
      if (courseBoundaryAt(element.width, s) <= 0) continue;
      if (holds) return road();
      current = [];
    } else if (courseBoundaryAt(element.lane.width, s) > 0) {
      current.push(element.lane);
      holds ||= element.lane === lane;
    }
  }
  return holds ? road() : undefined;
}

/** The lines Lateral references read in a Section: its Boundaries and its lanes'. */
export interface CourseLines {
  readonly boundaries: ReadonlyMap<string, CompiledBoundary>;
  readonly lanes: CompiledLanes;
}

/** The line a Lateral reference reads, or undefined when it names none. */
export function courseLineOf(
  reference: Exclude<Lateral, number>,
  boundary: (id: string) => CompiledBoundary | undefined,
  lanes: CompiledLanes,
): CompiledBoundary | undefined {
  if ('boundary' in reference) return boundary(reference.boundary);
  return courseLane(lanes, reference.lane)?.[reference.side];
}

/**
 * Whether a lane `width` wide is there for a vehicle `vehicle` wide: a lane of positive width no narrower than the
 * vehicle. A lane of zero width is there for none.
 */
export const roomy = (width: number, vehicle = 0) => width > 0 && width >= vehicle;

/**
 * Where a lane of width `width` first has room for a vehicle `vehicle` wide at or after native station `from` and
 * before `to` (`roomy`): `to` is the next Section's. Null where it has none.
 */
export function laneOpening(width: CompiledBoundary, from: number, to: number, vehicle: number): number | null {
  if (!(from < to)) return null;
  let s0 = from,
    l0 = courseBoundaryAt(width, from);
  if (roomy(l0, vehicle)) return from;
  for (const vertex of width.vertices) {
    if (vertex.at.s <= from) continue;
    const s1 = Math.min(vertex.at.s, to),
      l1 = vertex.at.s <= to ? vertex.l : courseBoundaryAt(width, to);
    if (roomy(l1, vehicle)) {
      const opening = vehicle > l0 ? s0 + ((vehicle - l0) / (l1 - l0)) * (s1 - s0) : s1;
      return opening < to ? opening : null;
    }
    if (vertex.at.s >= to) break;
    [s0, l0] = [vertex.at.s, vertex.l];
  }
  return null;
}
