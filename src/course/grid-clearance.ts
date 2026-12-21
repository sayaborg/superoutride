import { courseRoadOf } from './course-lanes.js';
import { GRID_CLEAR_AHEAD } from './run-rules.js';
import type { CompiledSection } from './compiler/course-graph.js';

/**
 * Whether a grid place is clear ([Section gates](../../docs/content-and-gameplay.md#section-gates-and-run-settings),
 * 2026-12-21): the grid body `body` standing at station `s` and lateral `l` of the start's Section lies whole on the
 * road there, and no fixed object stands across its column from its rear to `GRID_CLEAR_AHEAD` ahead of it.
 */
export function gridPlaceClear(
  section: CompiledSection,
  s: number,
  l: number,
  body: { readonly length: number; readonly width: number },
): boolean {
  const half = body.width / 2;
  const road = courseRoadOf(section.lanes, section.lanes.center, s);
  if (!road || l - half < road.left || l + half > road.right) return false;
  return section.objects.every(
    (object) =>
      object.movable !== null ||
      object.s < s - body.length / 2 ||
      object.s > s + GRID_CLEAR_AHEAD ||
      Math.abs(object.l - l) >= (object.width + body.width) / 2,
  );
}
