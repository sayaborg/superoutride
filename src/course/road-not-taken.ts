import type { CompiledSection } from './compiler/course-graph.js';
import { courseBoundaryAt } from './course-boundaries.js';

/**
 * A road not taken's picture in a Section, from its `leaving-*` boundaries, its edges. The stretch `from` to `to` (native stations) where all of them run, and its middle there,
 * halfway between the outermost (native lateral).
 */
export interface RoadNotTakenPicture {
  readonly section: CompiledSection;
  readonly from: number;
  readonly to: number;
  middle(at: number): number;
}
/** The road not taken's picture in `section`, or null where it has none. */
export function roadNotTakenPicture(section: CompiledSection): RoadNotTakenPicture | null {
  const edges = section.boundaries.filter((boundary) => boundary.id.startsWith('leaving-'));
  if (edges.length < 2) return null;
  const from = Math.max(...edges.map((edge) => edge.vertices[0]!.at.s));
  const to = Math.min(...edges.map((edge) => edge.vertices.at(-1)!.at.s));
  if (to <= from) return null;
  const middle = (station: number) => {
    let low = Infinity,
      high = -Infinity;
    for (const edge of edges) {
      const l = courseBoundaryAt(edge, station);
      low = Math.min(low, l);
      high = Math.max(high, l);
    }
    return (low + high) / 2;
  };
  return { section, from, to, middle };
}
