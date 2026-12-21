import type { SectionPlanCoordinateReader } from '../geometry/plan-coordinate.js';
import type { ProfileReader } from '../geometry/profile.js';
import type { PlanarPose, PlanarTransform } from '../../core/planar-transform.js';
import type { CourseAppearance } from '../course-appearance.js';
import type { CompiledPlanSegment } from '../course-geometry.js';
import type { CompiledBoundary } from '../course-boundaries.js';
import type { CompiledLane, CompiledLanes } from '../course-lanes.js';
import type { CompiledParting } from '../course-parting.js';
import type { StripMaterial } from '../strip-material.js';
import type { CourseBarrierLine } from '../course-barriers.js';
import type { CourseGround } from '../course-ground.js';
import type { CourseCrossing, CourseObject } from '../course-objects.js';
import type { CourseWeather } from '../course-weather.js';

/** A course's kind: a circuit laps its Sections, a linear course ends with its last. */
export type CourseType = 'CIRCUIT' | 'LINEAR';

/** One Section of a course's sequence; a circuit's last Section's `exit` refers back to its first. */
export interface CompiledSection {
  readonly id: string;
  readonly segments: readonly CompiledPlanSegment[];
  readonly coordinates: SectionPlanCoordinateReader;
  readonly boundaries: readonly CompiledBoundary[];
  /** The cross-section's lanes and medians. */
  readonly lanes: CompiledLanes;
  readonly height: ProfileReader;
  /** The weather stretches, in order and apart; clear between them. */
  readonly weather: readonly CourseWeather[];
  readonly material: StripMaterial;
  /** The lines vehicles cannot cross: solid walls and the course limits. */
  readonly barriers: readonly CourseBarrierLine[];
  /** The physical ground: the material, continued behind each closed course limit. */
  readonly ground: CourseGround;
  /** Solid objects — solid sprites, fixed or movable — in station order. */
  readonly objects: readonly CourseObject[];
  /** The cars that cross the road by themselves, in station order. */
  readonly crossings: readonly CourseCrossing[];
  readonly appearance: CourseAppearance;
  /** The parting at its start, null where no roads part there. */
  readonly parting: CompiledParting | null;
  /** The Link to the next Section of the sequence; null at a linear course's last Section. */
  readonly exit: CompiledLink | null;
}

/** Derived terminal cross-section. Its chainage is either zero or the Section length. */
export interface CompiledCut {
  readonly section: CompiledSection;
  /** The lane the cut runs through: the leaving Section's exit lane, or the entered Section's centre lane. */
  readonly lane: CompiledLane;
  /** The cut lane's centre, the lateral of the cut's frame. */
  readonly lateralOrigin: number;
  readonly pose: PlanarPose;
}

/**
 * A step of a side's course limit at a seam: the two Sections hold that side's limit at different laterals, and the
 * limit is closed across the road between them (K, 2026-11-16). Laterals are the `to` Section's at its start: `inner`
 * is the narrower Section's limit, `outer` the wider's. `keep` is the side of the seam it keeps vehicles on: −1 before
 * it (the road narrows), +1 after it (the road widens).
 */
export interface CompiledLimitStep {
  readonly side: 'left' | 'right';
  readonly inner: number;
  readonly outer: number;
  readonly keep: -1 | 1;
}

/** A seam's geometry: the cut it leaves by, the cut it enters by and the frame map between. */
export interface CompiledLink {
  readonly from: CompiledCut;
  readonly to: CompiledCut;
  /** Maps the `from` Section's frame to the `to` Section's frame, like `worldFromSection`. */
  readonly toFromFrom: PlanarTransform;
  /**
   * The height the Link carries, as `toFromFrom` carries the plan: the `from` Section's height at its end less the `to`
   * Section's at its start, so the `to` Section's heights plus it continue the `from` Section's. A difference within
   * the seam's height tolerance is roundoff and carries none.
   */
  readonly rise: number;
  /** The steps of the course limits at the seam, none where both sides' limits meet. */
  readonly limitSteps: readonly CompiledLimitStep[];
}
