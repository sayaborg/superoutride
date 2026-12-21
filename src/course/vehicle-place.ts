import { courseRoadOf } from './course-lanes.js';
import { PLACE_CLEAR_AHEAD } from './run-rules.js';
import type { CompiledSection } from './compiler/course-graph.js';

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

/**
 * Whether a vehicle place is clear ([Section gates](../../docs/content-and-gameplay.md#section-gates-and-run-settings),
 * 2026-12-21), the one rule for every place a vehicle is set down, a grid's slot and a recovery's place alike: the
 * body `body` standing at station `s` and lateral `l` lies whole on the road `road` there, and none of the fixed
 * objects `fixed` stands across its column from its rear to `PLACE_CLEAR_AHEAD` ahead of it.
 */
export function placeClear(
  road: { readonly left: number; readonly right: number } | null,
  fixed: Iterable<PlaceObject>,
  s: number,
  l: number,
  body: PlaceBody,
): boolean {
  const half = body.width / 2;
  if (!road || l - half < road.left || l + half > road.right) return false;
  for (const object of fixed)
    if (
      object.s >= s - body.length / 2 &&
      object.s <= s + PLACE_CLEAR_AHEAD &&
      Math.abs(object.l - l) < (object.width + body.width) / 2
    )
      return false;
  return true;
}

/** Whether a grid place on the start's Section `section` is clear (`placeClear`): on its centre lane's road. */
export function gridPlaceClear(section: CompiledSection, s: number, l: number, body: PlaceBody): boolean {
  const fixed = section.objects.filter((object) => object.movable === null);
  return placeClear(courseRoadOf(section.lanes, section.lanes.center, s) ?? null, fixed, s, l, body);
}

/**
 * The nearest offset, by centimetres, at which `clear` holds, the negative first on a tie; null when none does within
 * `reach` metres either side. A place that is not clear moves by it to the nearest that is.
 */
export function nearestClear(reach: number, clear: (offset: number) => boolean): number | null {
  for (let cm = 0; cm <= reach * 100; cm++)
    for (const d of cm ? [-cm, cm] : [0]) if (clear(d / 100)) return d / 100;
  return null;
}
