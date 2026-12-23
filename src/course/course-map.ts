import { transformPlanarPoint } from '../core/planar-transform.js';
import type { Vec2 } from '../core/math.js';
import type { CompiledCourse } from './compiler/compiled-course.js';
import { courseBoundaryAt } from './course-boundaries.js';
import { courseMapRoute, type RouteOccurrence } from './course-route.js';
import { createPlanCoordinateSample } from './geometry/plan-coordinate.js';

/** Metres between the centreline's samples, beside its corners and its gates. */
const SAMPLE_METERS = 4;

/** A point of the map, in metres east and north of the entry Section's origin. */
export interface MapPoint {
  readonly east: number;
  readonly north: number;
}

/** A course's map: its route's centreline, start line and checkpoint gates, north up, and the route's length. */
export interface CourseMap {
  readonly centreline: readonly MapPoint[];
  /** The centreline's first point and the road's direction there, a unit vector east and north. */
  readonly start: { readonly point: MapPoint; readonly direction: MapPoint };
  readonly checkpoints: readonly MapPoint[];
  /** A circuit's lap, or a course's route from its entry to its end, in metres. */
  readonly lengthMeters: number;
}

/**
 * The map of a compiled course, north up by its bearing: the centreline of its route from the entry, the centre
 * lane's centre, one lap on a circuit, through every corner of it, and its checkpoint gates, points of it. A world point (x, z) whose road faces the entry's
 * heading 0 lies `bearing` clockwise from north, so it maps to east `x cos b + z sin b`, north `z cos b − x sin b`.
 */
export function createCourseMap(course: CompiledCourse): CourseMap {
  const bearing = (course.bearing * Math.PI) / 180,
    cos = Math.cos(bearing),
    sin = Math.sin(bearing);
  const project = (world: Vec2): MapPoint => ({
    east: world.x * cos + world.z * sin,
    north: world.z * cos - world.x * sin,
  });
  const occurrences = courseMapRoute(course);
  const sample = createPlanCoordinateSample();
  // The centreline at station `s` of a Section: its centre lane's centre, wherever its lateral 0 lies.
  const at = ({ section, worldFromSection }: RouteOccurrence, s: number) => {
    section.coordinates.toWorld(s, courseBoundaryAt(section.lanes.center.center, s), sample);
    return project(transformPlanarPoint(worldFromSection, { x: sample.x, z: sample.z }));
  };
  const gates = course.gates.intervals.flatMap((interval) => interval.checkpoints);
  const centreline: MapPoint[] = [],
    checkpoints: MapPoint[] = [];
  let lengthMeters = 0;
  for (const occurrence of occurrences) {
    const { section } = occurrence,
      { end } = section.coordinates.domain;
    const count = Math.max(1, Math.ceil(end / SAMPLE_METERS));
    const gated = gates.filter((gate) => gate.section === section).map((gate) => gate.at.s);
    const stations = new Set([
      ...Array.from({ length: count + 1 }, (_, k) => (end * k) / count),
      ...section.lanes.center.center.vertices.map((vertex) => vertex.at.s),
      ...gated,
    ]);
    for (const s of [...stations].sort((a, b) => a - b)) {
      // A Section begins at the point the one before it ends at.
      if (s > 0 || !centreline.length) centreline.push(at(occurrence, s));
      if (gated.includes(s)) checkpoints.push(centreline.at(-1)!);
    }
    lengthMeters += end;
  }
  return Object.freeze({
    centreline: Object.freeze(centreline),
    start: Object.freeze({ point: centreline[0]!, direction: Object.freeze({ east: sin, north: cos }) }),
    checkpoints: Object.freeze(checkpoints),
    lengthMeters,
  });
}
