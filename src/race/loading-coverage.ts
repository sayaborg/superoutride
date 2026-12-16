import { PLAN_PROJECTION_WINDOW_METERS } from '../course/geometry/plan-coordinate.js';
import type { CompiledVehicleDefinition } from '../vehicle/definition-document.js';
import { MAXIMUM_VEHICLE_SPEED } from '../vehicle/physics/vehicle-definitions.js';
import { PLANNED_DRIVER } from './planned-driver.js';
import { SIM_DT } from './fixed-step.js';
import { RECOVERY_POLICY } from './recovery.js';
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
  /** The largest route-s advance of one fixed step at the vehicle speed bound. */
  readonly maximumStepMeters: number;
  /** Route kept ahead of the foremost vehicle. */
  readonly forwardMeters: number;
  /** Route kept behind the rearmost vehicle. */
  readonly rearMeters: number;
}

/**
 * The one loading coverage record, derived once from the live window (`RUN_RULE_LIMITS.liveWindow`), the driver
 * lookahead, recovery backtrack (with the projection window and contact reach) and one step at the speed bound. The
 * live window holds all the camera window shows, ahead (`cameraDistance + far`) and behind (`behind`), so that nothing
 * appears, leaves or changes how it moves in view; a camera window beyond it is a `RangeError`.
 */
export function resolveLoadingCoverage(
  window: CourseLoadingWindow,
  vehicles: readonly CompiledVehicleDefinition[],
): LoadingCoverage {
  const { liveWindow } = RUN_RULE_LIMITS;
  if (liveWindow < window.cameraDistance + window.far || liveWindow < window.behind)
    throw new RangeError(`The live window of ${liveWindow} m does not hold the camera window`);
  const maximumStepMeters = MAXIMUM_VEHICLE_SPEED * SIM_DT;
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
    maximumStepMeters,
    forwardMeters: Math.max(liveWindow, PLANNED_DRIVER.lookahead, PLAN_PROJECTION_WINDOW_METERS) + maximumStepMeters,
    rearMeters:
      Math.max(liveWindow, RECOVERY_POLICY.backtrackDistance + PLAN_PROJECTION_WINDOW_METERS + contactReachMeters) +
      maximumStepMeters,
  });
}
