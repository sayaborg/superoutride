import type { CeilingDocument, CoursePosition } from '../course-document.js';
import type { CourseCeilingAppearance } from '../course-appearance.js';
import type { CourseLines } from '../course-lanes.js';
import type { CompiledCoursePosition } from '../course-geometry.js';
import type { StripBudget } from '../strip-budget.js';
import type { SurfaceMaterialCatalog } from '../surface-material.js';
import type { WorkSlices } from '../../core/work-slices.js';
import { compileCourseStripColor } from './course-strip-ground.js';

/**
 * Each ceiling's footprint as the road's Strip compiler makes a Strip of it: one color Strip from `start` to `end`
 * between its edges, over the Section's stations, so its edges are read as a Strip's; its height kept.
 */
export async function compileCourseCeilings(
  ceilings: readonly CeilingDocument[],
  length: number,
  resolve: (at: CoursePosition, path: string) => CompiledCoursePosition,
  lines: CourseLines,
  materials: SurfaceMaterialCatalog,
  budget: StripBudget,
  path: string,
  slices: WorkSlices,
): Promise<readonly CourseCeilingAppearance[]> {
  const compiled: CourseCeilingAppearance[] = [];
  for (const [index, { start, end, left, right, height, color }] of ceilings.entries()) {
    const at = `${path}/${index}`;
    const strip = { kind: 'strip' as const, start, end, left, right, color, material: null };
    compiled.push(
      Object.freeze({
        start: resolve(start, `${at}/start`).s,
        end: resolve(end, `${at}/end`).s,
        height,
        color: await compileCourseStripColor([strip], length, at, resolve, lines, materials, budget, slices),
      }),
    );
  }
  return Object.freeze(compiled);
}
