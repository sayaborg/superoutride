import type { CourseBarrierLine } from '../course-barriers.js';
import type { MaterialOuterEdges } from '../course-coordinate-domain.js';

/**
 * A Section's barrier lines: each side's course limit along the outer edge of the covered material, the whole Section
 * long (the limits are closed everywhere, K, 2026-11-12).
 */
export function compileCourseBarriers(edges: MaterialOuterEdges, length: number): readonly CourseBarrierLine[] {
  return Object.freeze(
    (['left', 'right'] as const).map((side) => {
      const read = { left: 0, right: 0 };
      return Object.freeze({
        start: 0,
        end: length,
        keep: side === 'left' ? (1 as const) : (-1 as const),
        lateralAt: (at: number) => edges.at(at, read)[side],
        slopeAt: (at: number) => edges.slopeAt(at, side),
      });
    }),
  );
}
