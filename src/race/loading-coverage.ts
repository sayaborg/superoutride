import { PLAN_PROJECTION_WINDOW_METERS } from '../course/geometry/plan-coordinate.js';
import { LYING_REACH_METERS } from '../image/picture-camera.js';
import { MOVABLE_BODY_METERS } from '../image/sprite.js';
import type { CompiledVehicleDefinition } from '../vehicle/definition-document.js';
import { PLANNED_DRIVER } from './planned-driver.js';
import { RECOVERY_POLICY } from './recovery.js';
import { COURSE_DOCUMENT_LIMITS } from '../course/course-limits.js';
import { RUN_RULE_LIMITS } from '../course/run-rules.js';

/** The observer's loading window, supplied by the view that renders the course. */
export interface CourseLoadingWindow {
  readonly cameraDistance: number;
  readonly near: number;
  readonly far: number;
  /** How far behind the rearmost vehicle the observer looks back: 0 for a camera that only looks ahead. */
  readonly behind: number;
}

export interface LoadingCoverage {
  /** The camera window the coverage derives from; the race reads what the observer can see from it. */
  readonly view: CourseLoadingWindow;
  /** Route kept ahead of the foremost vehicle. */
  readonly forwardMeters: number;
  /** Route kept behind the rearmost vehicle. */
  readonly rearMeters: number;
}

/**
 * The one loading coverage record: the road a vehicle standing at either end of the live window about the player
 * (`RUN_RULE_LIMITS.liveWindow`) needs, so that whoever else is in the run changes nothing any of them meets: ahead, what
 * its driver looks to and what it sets off (`objectNearMeters`); behind, a recovery's backtrack with the farthest of the
 * projection window, what lies on the road from behind (`LYING_REACH_METERS`) and what stands there to be knocked
 * (half `MOVABLE_BODY_METERS`), and contact reach; and either way one
 * step, which moves a station no farther than the plan's projection finds it (`PLAN_PROJECTION_WINDOW_METERS`), however
 * much shorter than its road the inside of a bend is. The live window holds all the camera window shows, ahead
 * (`cameraDistance + far`) and behind (`behind`), so that nothing appears, leaves or changes how it moves in view; a
 * camera window beyond it is a `RangeError`.
 */
export function resolveLoadingCoverage(
  window: CourseLoadingWindow,
  vehicles: readonly CompiledVehicleDefinition[],
): LoadingCoverage {
  const { liveWindow } = RUN_RULE_LIMITS;
  if (liveWindow < window.cameraDistance + window.far || liveWindow < window.behind)
    throw new RangeError(`The live window of ${liveWindow} m does not hold the camera window`);
  // What a vehicle at the live window's ends needs of the road beyond it.
  const ahead = Math.max(PLANNED_DRIVER.lookahead, COURSE_DOCUMENT_LIMITS.objectNearMeters);
  const contactReachMeters = Math.ceil(
    Math.max(
      ...vehicles.flatMap(({ compiledVehicle }) =>
        [compiledVehicle.frontStation, compiledVehicle.rearStation].map((station) =>
          Math.hypot(station.forwardOffset, station.freeReachDown),
        ),
      ),
    ),
  );
  return Object.freeze({
    view: window,
    forwardMeters: liveWindow + ahead + PLAN_PROJECTION_WINDOW_METERS,
    rearMeters:
      liveWindow +
      RECOVERY_POLICY.backtrackDistance +
      Math.max(PLAN_PROJECTION_WINDOW_METERS, LYING_REACH_METERS, MOVABLE_BODY_METERS / 2) +
      contactReachMeters +
      PLAN_PROJECTION_WINDOW_METERS,
  });
}
