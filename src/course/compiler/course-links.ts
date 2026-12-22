import { createPlanCoordinateSample } from '../geometry/plan-coordinate.js';
import { laySections } from '../course-route.js';
import { compilePlanarTransform } from '../../core/planar-transform.js';
import { courseBoundaryAt } from '../course-boundaries.js';
import { courseRoadOf, courseRoadsAt, type CompiledLane } from '../course-lanes.js';
import { requireCourse } from '../course-diagnostics.js';
import type { CompiledCut, CompiledLimitStep, CompiledLink, CompiledSection } from './course-graph.js';

/**
 * Roundoff of plan evaluation and rigid rotation over the checked domains: a Section's native coordinates lie within
 * its ruler (`lengthMeters`, 42,000 m) and a lateral (`lateralMeters`, 1,000 m) of its origin, 43,000 m; heights within
 * `heightMeters` (10,000 m); and a composed transform's translation within `sections` (128) such Sections, about
 * 5.5 × 10^6 m.
 */
export const COURSE_LINK_RECIPE = Object.freeze({
  id: 'superoutride.cut-line-link',
  version: 4,
  // Metres: rigid transform/evaluation budget; ~13,700 ulps at 43,000 m.
  edgeToleranceMeters: 1e-7,
  // Radians: wrapped heading/composition roundoff, below 0.6 mm at the 5.5 × 10^6 m composed lever arm.
  headingToleranceRadians: 1e-10,
  // Metres: vertical polynomial evaluation budget; ~5,500 ulps at 10,000 m.
  heightToleranceMeters: 1e-8,
  // Dimensionless dY/ds: 10^-10 absolute seam slope budget (10 nm height per 100 m).
  gradeTolerance: 1e-10,
});

/**
 * The road a lane belongs to at station `s`, and the lane's place in it, counted from the road's left. The lane must be
 * wider than zero there.
 */
function roadOf(section: CompiledSection, lane: CompiledLane, s: number, path: string) {
  const road = courseRoadOf(section.lanes, lane, s);
  requireCourse(road !== undefined, path, `Lane ${lane.id} must be wider than zero at the cut line`, 'invalid_link');
  return { road, index: road.lanes.indexOf(lane) };
}

/** A cut across a Section at station `s` through lane `lane`'s centre: the frame a Link maps. */
export function compileCourseCut(section: CompiledSection, lane: CompiledLane, s: number): CompiledCut {
  const lateralOrigin = courseBoundaryAt(lane.center, s);
  const { x, z, heading } = section.coordinates.toWorld(s, lateralOrigin, createPlanCoordinateSample());
  return Object.freeze({
    section,
    lane,
    lateralOrigin,
    pose: Object.freeze({ x, z, heading }),
  });
}

/**
 * A Section's entry by a Link: its centre lane at s=0, where it begins with exactly one road. (A course's first Section
 * may begin with any number when no Link enters it.)
 */
export function entryCut(section: CompiledSection, path: string): CompiledCut {
  requireCourse(
    courseRoadsAt(section.lanes, 0).length === 1,
    path,
    'A Section entered by a Link begins with exactly one road',
    'invalid_link',
  );
  return compileCourseCut(section, section.lanes.center, 0);
}

/**
 * The Link from `from` to `to`, the next Section. The exit lane continues as the next Section's centre lane, and the
 * lanes either side of it, in order, as the lanes either side of that: the two roads have as many lanes, of the same
 * widths. The transform lays the exit lane's centre on the next Section's centre lane's centre; the Link carries the
 * height step (`rise`) and the grades agree at the seam.
 */
export function compileCourseLink(from: CompiledCut, to: CompiledCut, path: string): CompiledLink {
  const toFromFrom = compilePlanarTransform(from.pose, to.pose);
  const end = from.section.coordinates.domain.end;
  // The road does not part at a seam: the Section ends in the one road its exit lane is in.
  requireCourse(
    courseRoadsAt(from.section.lanes, end).length === 1,
    path,
    'A Section with an exit ends with exactly one road',
    'invalid_topology',
  );
  const a = roadOf(from.section, from.lane, end, `${path}/lane`),
    b = roadOf(to.section, to.lane, 0, path);
  requireCourse(
    a.road.lanes.length === b.road.lanes.length &&
      a.index === b.index &&
      a.road.lanes.every(
        (lane, i) =>
          Math.abs(courseBoundaryAt(lane.width, end) - courseBoundaryAt(b.road.lanes[i]!.width, 0)) <=
          COURSE_LINK_RECIPE.edgeToleranceMeters,
      ),
    path,
    'The exit joins roads of different lanes: the exit lane continues as the centre lane, its neighbours in order',
    'seam_edge_mismatch',
  );
  const aHeight = from.section.height.sampleDifferential(end);
  const bHeight = to.section.height.sampleDifferential(0);
  // The Link carries the height step as it carries the plan's; within the tolerance it is the seam's roundoff.
  const step = aHeight.y - bHeight.y;
  const rise = Math.abs(step) <= COURSE_LINK_RECIPE.heightToleranceMeters ? 0 : step;
  requireCourse(
    Math.abs(aHeight.dYdS - bHeight.dYdS) <= COURSE_LINK_RECIPE.gradeTolerance,
    path,
    'Grade disagrees at the exit',
    'seam_grade_mismatch',
  );
  return Object.freeze({ from, to, toFromFrom, rise, limitSteps: limitSteps(from, to) });
}

/**
 * A circuit's lap closes (K, 2026-12-23): its Links, one after another from its first Section `entry`, lead back to the
 * place, heading, height and lateral it began at, within a seam's own tolerances. Every lap so lies where the first
 * does.
 */
export function requireClosedLap(entry: CompiledSection, path: string): void {
  const { worldFromSection, heightOrigin, lateralOrigin } = laySections(entry).end;
  const { translation, sine, cosine } = worldFromSection;
  const place = Math.hypot(translation.x, translation.z);
  const heading = Math.abs(Math.atan2(sine, cosine));
  requireCourse(
    place <= COURSE_LINK_RECIPE.edgeToleranceMeters &&
      heading <= COURSE_LINK_RECIPE.headingToleranceRadians &&
      Math.abs(heightOrigin) <= COURSE_LINK_RECIPE.heightToleranceMeters &&
      Math.abs(lateralOrigin) <= COURSE_LINK_RECIPE.edgeToleranceMeters,
    path,
    `A circuit's lap ends where it began: this one ends ${place} m away, turned ${heading} rad, ` +
      `${heightOrigin} m up and ${lateralOrigin} m across`,
    'open_circuit',
  );
}

/**
 * The course limits' steps at the seam from cut `from` to cut `to`: each side whose limit lies at laterals that differ by
 * more than the seam's edge tolerance in the two Sections, in the `to` Section's lateral at its start.
 */
function limitSteps(from: CompiledCut, to: CompiledCut): readonly CompiledLimitStep[] {
  const end = from.section.coordinates.domain.end;
  // A Section's course limits are its barrier lines keeping vehicles right of them (left) and left of them (right).
  const limit = (section: CompiledSection, keep: 1 | -1, s: number) =>
    section.barriers.find((line) => line.keep === keep)!.lateralAt(s);
  const steps: CompiledLimitStep[] = [];
  for (const [side, keep, outward] of [
    ['left', 1, -1],
    ['right', -1, 1],
  ] as const) {
    const before = limit(from.section, keep, end) - from.lateralOrigin + to.lateralOrigin,
      after = limit(to.section, keep, 0);
    if (!(Math.abs(before - after) > COURSE_LINK_RECIPE.edgeToleranceMeters)) continue;
    // The Section whose limit lies further out is the wider; the step keeps vehicles in it.
    const widerBefore = outward * (before - after) > 0;
    steps.push(
      Object.freeze({
        side,
        inner: widerBefore ? after : before,
        outer: widerBefore ? before : after,
        keep: widerBefore ? (-1 as const) : (1 as const),
      }),
    );
  }
  return Object.freeze(steps);
}
