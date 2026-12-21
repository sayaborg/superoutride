import type { CompiledCourse } from '../course/compiler/compiled-course.js';
import type { CompiledSection } from '../course/compiler/course-graph.js';

/**
 * The side of the next parting along the course after station `s` of `section`, while no checkpoint or finish comes
 * before it: from the gate before a parting (the start, before the first) to the parting, a run is told which road its
 * course takes there. Null where a checkpoint or finish or the road's end comes first. The look follows the
 * Sections in order and goes round a circuit at most once; it holds no distance of its own.
 */
export function nextParting(
  gates: CompiledCourse['gates'],
  section: CompiledSection,
  s: number,
): 'left' | 'right' | null {
  let at = section,
    after = s;
  for (let k = 0; k <= gates.intervals.length; k++) {
    const { checkpoints, finish } = gates.intervals.find((i) => i.section === at)!;
    if (!at.exit || [...checkpoints, ...(finish ? [finish] : [])].some((l) => l.at.s > after)) return null;
    at = at.exit.to.section;
    after = -Infinity;
    if (at.parting) return at.parting.side;
  }
  return null;
}
