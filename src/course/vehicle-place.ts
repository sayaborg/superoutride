import { courseRoadOf } from './course-lanes.js';
import { layCourseLap, routePosition, standsOn } from './course-route.js';
import { PLACE_CLEAR_AHEAD } from './run-rules.js';
import type { CompiledCourse } from './compiler/compiled-course.js';

/** A vehicle's body as a place makes room for it, metres along and across. */
export interface PlaceBody {
  readonly length: number;
  readonly width: number;
}

/** A fixed object as a place reads it: its station, lateral and width. */
export interface PlaceObject {
  readonly s: number;
  readonly l: number;
  readonly width: number;
}

/** Laterals, neither end included, at which a vehicle may not stand at a station. */
export interface TakenLaterals {
  readonly left: number;
  readonly right: number;
}

/** The laterals at which a vehicle `width` wide overlaps, side to side, what stands at lateral `l`, `wide` wide. */
export const takenBeside = (l: number, wide: number, width: number): TakenLaterals => {
  const reach = (wide + width) / 2;
  return { left: l - reach, right: l + reach };
};

/**
 * The laterals at which a vehicle place is not clear ([Section
 * gates](../../docs/specifications/courses.md#section-gates-and-run-settings), 2026-12-21), the one rule
 * for every place a vehicle is set down, a grid's slot and a recovery's place alike: the body `body` standing at
 * station `s` does not lie whole on the road `road` there, or one of the fixed objects `fixed` stands across its column
 * from its rear to `PLACE_CLEAR_AHEAD` ahead of it.
 */
export function placeTaken(
  road: { readonly left: number; readonly right: number } | null,
  fixed: Iterable<PlaceObject>,
  s: number,
  body: PlaceBody,
): TakenLaterals[] {
  if (!road) return [{ left: -Infinity, right: Infinity }];
  const half = body.width / 2;
  const taken = [
    { left: -Infinity, right: road.left + half },
    { left: road.right - half, right: Infinity },
  ];
  for (const object of fixed)
    if (object.s >= s - body.length / 2 && object.s <= s + PLACE_CLEAR_AHEAD)
      taken.push(takenBeside(object.l, object.width, body.width));
  return taken;
}

/** Whether lateral `l` lies in none of `taken`. */
export const lateralFree = (taken: readonly TakenLaterals[], l: number): boolean =>
  !taken.some(({ left, right }) => l > left && l < right);

/**
 * The lateral nearest `l`, by centimetres from it, that lies in none of `taken`, the left on a tie; null when there is
 * none.
 */
export function nearestFree(taken: readonly TakenLaterals[], l: number): number | null {
  // The centimetres from `l` to the first free lateral on side `side` (-1 left, 1 right): past each range that holds the
  // lateral come to, taken in the order they begin that way.
  const toward = (side: -1 | 1) => {
    const ranges = taken.map(({ left, right }) =>
      side === 1 ? { from: left, to: right } : { from: -right, to: -left },
    );
    ranges.sort((a, b) => a.from - b.from);
    const at = (cm: number) => side * l + cm / 100;
    let cm = 0;
    for (const { from, to } of ranges) {
      if (at(cm) <= from) break;
      if (to === Infinity) return Infinity;
      // Rounding may put the first centimetre past the range one short of its quotient.
      cm = Math.max(cm, Math.ceil((to - at(0)) * 100) - 1);
      while (at(cm) < to) cm++;
    }
    return cm;
  };
  const left = toward(-1),
    right = toward(1);
  const cm = Math.min(left, right);
  return cm === Infinity ? null : left <= right ? l - cm / 100 : l + cm / 100;
}

/**
 * Whether a place of a course's grid, at station `s` and lateral `l` of the start's Section, is clear (`placeTaken`): on
 * its centre lane's road, the fixed objects read over the road as it runs, through the Sections before and after.
 */
export function gridPlaces({ sections, gates }: Pick<CompiledCourse, 'sections' | 'gates'>) {
  const { start } = gates;
  const lap = layCourseLap(sections[0]);
  const ordinal = lap.sections.indexOf(start);
  const occurrence = lap.occurrence(ordinal);
  return (s: number, l: number, body: PlaceBody): boolean => {
    const place = routePosition(occurrence, s, l);
    const road = courseRoadOf(start.lanes, start.lanes.center, s);
    let first = ordinal,
      last = ordinal;
    while (lap.has(first - 1) && lap.startOf(first) >= place.s - body.length / 2) first--;
    while (lap.has(last + 1) && lap.startOf(last + 1) <= place.s + PLACE_CLEAR_AHEAD) last++;
    const fixed: PlaceObject[] = [];
    for (let at = first; at <= last; at++) {
      const over = lap.occurrence(at);
      for (const { s, l, width, movable, goal } of over.section.objects)
        if (movable === null && standsOn(over, goal)) fixed.push({ ...routePosition(over, s, l), width });
    }
    const { lateralOrigin } = occurrence;
    const onRoute = road ? { left: road.left - lateralOrigin, right: road.right - lateralOrigin } : null;
    return lateralFree(placeTaken(onRoute, fixed, place.s, body), place.l);
  };
}
