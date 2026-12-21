import { materialOuterEdges } from './course-coordinate-domain.js';
import type { StripMaterial } from './strip-material.js';
import type { SurfaceMaterial } from './surface-material.js';
import type { CourseTread, CourseTreads } from './course-treads.js';

/**
 * A Section's physical ground: the material vehicles stand on, as support, tire contact and recovery read it, and the
 * treads lying on it.
 */
export interface CourseGround {
  /** What it reads, kept as data: the material table and the treads. */
  readonly material: StripMaterial;
  readonly treads: CourseTreads;
  /**
   * The material at Section station `s` and chart lateral `l` (native lateral `l + lateralOrigin`): a tread's where one
   * lies, else the ground's, or null.
   */
  sampleInChart(s: number, l: number, lateralOrigin: number): SurfaceMaterial | null;
  /** The tread lying at Section station `s` and chart lateral `l`, or null. */
  treadInChart(s: number, l: number, lateralOrigin: number): CourseTread | null;
}

/**
 * A course limit pushes and the ground supports. The course limits are closed everywhere (K, 2026-11-12), so the ground
 * has one rule: beyond a limit the ground reads the material at the limit itself, the outermost covered material at
 * that station; inside the limits it is the material table, where material-free ground is a hole.
 */
export function compileCourseGround(material: StripMaterial, treads: CourseTreads, path: string): CourseGround {
  const edges = materialOuterEdges(material, path);
  const limits = { left: 0, right: 0 };
  return Object.freeze({
    material,
    treads,
    sampleInChart(s: number, l: number, lateralOrigin: number) {
      const tread = treads.at(s, l + lateralOrigin);
      if (tread) return tread.material;
      edges.at(s, limits);
      if (limits.left - lateralOrigin > l) return edges.materialAt(s, 'left');
      if (limits.right - lateralOrigin <= l) return edges.materialAt(s, 'right');
      return material.sampleInChart(s, l, lateralOrigin);
    },
    treadInChart: (s: number, l: number, lateralOrigin: number) => treads.at(s, l + lateralOrigin),
  });
}
