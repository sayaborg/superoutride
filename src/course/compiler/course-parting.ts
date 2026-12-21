import { requireCourse } from '../course-diagnostics.js';
import type { CompiledBoundary } from '../course-boundaries.js';
import type { SectionPartingDocument } from '../course-document.js';
import type { CompiledParting } from '../course-parting.js';

/** A Section's parting, its road not taken the Section's Boundaries it names. */
export function compileCourseParting(
  parting: SectionPartingDocument,
  boundaries: readonly CompiledBoundary[],
  path: string,
): CompiledParting {
  const edges = parting.roadNotTaken.map((id, i) => {
    const at = `${path}/roadNotTaken/${i}`;
    const edge = boundaries.find((boundary) => boundary.id === id);
    requireCourse(edge !== undefined, at, `The Section has no Boundary ${id}`, 'unresolved_reference');
    requireCourse(parting.roadNotTaken.indexOf(id) === i, at, `${id} is named twice`, 'duplicate_id');
    requireCourse(edge.vertices[0]!.at.s === 0, at, `${id} does not run from the Section's start`, 'invalid_parting');
    return edge;
  });
  const end = Math.min(...edges.map((edge) => edge.vertices.at(-1)!.at.s));
  return Object.freeze({ side: parting.side, roadNotTaken: Object.freeze({ edges: Object.freeze(edges), end }) });
}
