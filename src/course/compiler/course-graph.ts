import type { SectionPlanCoordinateReader } from '../geometry/plan-coordinate.js';
import type { ProfileReader } from '../geometry/profile.js';
import type { CourseAppearance } from '../course-appearance.js';
import type { CompiledPlanSegment, PlanStretch } from '../geometry/plan-path.js';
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

/**
 * What runs read of a Section: with its exit, all of it that the course's
 * [identity](../../../docs/specifications/content-and-gameplay.md#compiled-identity-and-project-publication) holds,
 * every number as any engine computes it.
 */
export interface SectionRunValues {
  readonly id: string;
  /** Its plan's straights and arcs in order, which lay its road out. */
  readonly plan: readonly PlanStretch[];
  readonly boundaries: readonly CompiledBoundary[];
  /** The cross-section's lanes and medians. */
  readonly lanes: CompiledLanes;
  readonly height: ProfileReader;
  /** The weather stretches, in order and apart; clear between them. */
  readonly weather: readonly CourseWeather[];
  readonly material: StripMaterial;
  /** The lines vehicles cannot cross: the course limits. */
  readonly barriers: readonly CourseBarrierLine[];
  /** The physical ground: the material, continued behind each closed course limit. */
  readonly ground: CourseGround;
  /** Solid objects — solid sprites, fixed or movable — in station order. */
  readonly objects: readonly CourseObject[];
  /** The cars that cross the road by themselves, in station order. */
  readonly crossings: readonly CourseCrossing[];
  /** The parting at its start, null where no roads part there. */
  readonly parting: CompiledParting | null;
}

/**
 * One Section of a course's sequence: what runs read of it, that laid out in the plan, and its looks. A circuit's last
 * Section's `exit` refers back to its first.
 */
export interface CompiledSection extends SectionRunValues {
  /** Its plan laid from its origin: each element's stations and start pose, which engines round differently. */
  readonly segments: readonly CompiledPlanSegment[];
  readonly coordinates: SectionPlanCoordinateReader;
  /** What it looks like, which no run's result depends on. */
  readonly appearance: CourseAppearance;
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

/** A seam: the cut it leaves by and the cut it enters by, which the road joins (`linkFrame`). */
export interface CompiledLink {
  readonly from: CompiledCut;
  readonly to: CompiledCut;
  /**
   * The height the Link carries, as `linkFrame` carries the plan: the `from` Section's height at its end less the `to`
   * Section's at its start, so the `to` Section's heights plus it continue the `from` Section's. A difference within
   * the seam's height tolerance is roundoff and carries none.
   */
  readonly rise: number;
  /** The steps of the course limits at the seam, none where both sides' limits meet. */
  readonly limitSteps: readonly CompiledLimitStep[];
}
