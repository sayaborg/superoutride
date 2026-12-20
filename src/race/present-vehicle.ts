import type { Writable } from '../core/writable.js';
import type { Vec3 } from '../core/vector3.js';
import type { DrivingInput } from '../vehicle/driving-input.js';
import { updateVehicle, type VehicleState } from '../vehicle/physics/vehicle-physics.js';
import type { VehicleModel } from '../vehicle/physics/vehicle-model.js';
import type { DriverSteering } from '../vehicle/physics/vehicle-calibration.js';
import type { createPlannedDriverWorkspace, PlannedDriver } from './planned-driver.js';
import {
  ON_GOAL,
  moveLimits,
  moveDeviation,
  moveOnto,
  type LaneIntent,
  type Move,
  type PathOffset,
  type VehicleSighting,
} from './lane-following.js';
import type { SafetyNet } from './safety-net.js';
import type { VehicleWorld } from '../course/vehicle-world.js';
import { advanceVehicleWithRecovery, recoverVehicle, type RecoveryState, type RecoveryTarget } from './recovery.js';
import { advanceContactResponse, contactResponseStopped, type ContactResponseState } from './contact-response.js';

/** A vehicle's mechanics: its live state, its model and its recovery state. */
export interface VehicleActor {
  readonly vehicle: VehicleState;
  readonly model: VehicleModel;
  readonly recovery: RecoveryState;
  readonly contactResponse: ContactResponseState;
}

/**
 * A driver driving a present vehicle: its planned driver, the lane intent it changes, its offset from the racing line
 * when it drives the line, its plan workspace and its target lateral along the Route (`target`), a new function
 * whenever its lane or offset changes, since the driver caches by path.
 */
export interface VehicleDriving {
  readonly driver: PlannedDriver;
  readonly intent: LaneIntent;
  /** Its offset from the racing line when it drives the line (its intent's lane is `LINE`); null while it keeps lanes. */
  readonly offset: PathOffset | null;
  readonly workspace: ReturnType<typeof createPlannedDriverWorkspace>;
  target: (s: number) => number;
  /** Its safety net's counts (`countSafetyNet`). */
  readonly net: SafetyNet;
}

/**
 * A vehicle present in the run, competitor or traffic, as contacts, placement, drivers and recovery read it: its
 * mechanics (`actor`, replaced when a competitor appears on the road), the driver driving it now (a rival's, a traffic
 * vehicle's or the player's takeover after GOAL; null while the player drives), its route position at the start of the
 * previous step, whether that step recovered it, the contact force on it, how drivers see it and its recovery step.
 * The race owns and writes every field.
 */
export interface PresentVehicle {
  readonly id: string;
  actor: VehicleActor;
  readonly vehicle: VehicleState;
  readonly model: VehicleModel;
  driving: VehicleDriving | null;
  readonly previous: { s: number; l: number };
  recovered: boolean;
  readonly contactForce: Writable<Vec3>;
  readonly wallRub: { work: number; side: number };
  readonly sighting: Writable<VehicleSighting>;
  readonly step: {
    readonly state: RecoveryState;
    input: DrivingInput;
    /** The steering rule of whoever drives the vehicle this step. */
    steering: DriverSteering;
    readonly place: (s: number) => RecoveryTarget | null;
    readonly externalForce: Readonly<Vec3>;
  };
}

const IDLE: DrivingInput = Object.freeze({ steering: 0, throttle: false, brake: false });
/** A stopped vehicle's controls: let go, braked, so that it slides to rest by its own physics (K, 2026-11-08). */
const BRAKED: DrivingInput = Object.freeze({ steering: 0, throttle: false, brake: true });

/**
 * A present vehicle over `actor`, driven by `driving` (null for none) by the steering rule `steering` until a step names
 * another, recovering to the place `place` resolves.
 */
export function createPresentVehicle(
  id: string,
  actor: VehicleActor,
  driving: VehicleDriving | null,
  steering: DriverSteering,
  place: (self: PresentVehicle, s: number) => RecoveryTarget | null,
): PresentVehicle {
  const contactForce = { x: 0, y: 0, z: 0 };
  // Where the vehicle will be along the road: on its driver's path once it has moved onto it from where it is now, by
  // the least-time move of its driver; at its lateral now while no driver steers it. A function of the vehicle as its
  // sighting stands (its path, station and lateral), the same function while that stands, so that whoever keeps it keeps
  // that prediction.
  let wayPath: unknown = null,
    wayAt = NaN,
    wayL = NaN,
    way: (s: number) => number = () => 0;
  const predicted = () => {
    const { driving, sighting } = present;
    const path = driving?.target ?? null;
    if (path !== wayPath || sighting.s !== wayAt || sighting.l !== wayL) {
      [wayPath, wayAt, wayL] = [path, sighting.s, sighting.l];
      const l = sighting.l;
      if (path === null) way = () => l;
      else {
        const onto: Move = moveOnto(sighting.s, l, sighting.heading, path, moveLimits(driving!.driver, sighting.pace));
        way = onto === ON_GOAL ? path : (s: number) => path(s) + moveDeviation(onto, s);
      }
    }
    return way;
  };
  const present: PresentVehicle = {
    id,
    actor,
    get vehicle() {
      return present.actor.vehicle;
    },
    get model() {
      return present.actor.model;
    },
    driving,
    previous: { s: actor.vehicle.course.s, l: actor.vehicle.course.l },
    recovered: false,
    contactForce,
    wallRub: { work: 0, side: 0 },
    sighting: {
      s: 0,
      l: 0,
      length: 0,
      width: 0,
      speed: 0,
      pace: 0,
      heading: 0,
      target: 0,
      get path() {
        return predicted();
      },
      driver: null,
      standing: false,
    },
    step: {
      get state() {
        return present.actor.recovery;
      },
      input: IDLE,
      steering,
      place: (s: number) => place(present, s),
      externalForce: contactForce,
    },
  };
  return present;
}

/**
 * The lateral a present vehicle is heading for at its station: its driver's target lateral, or its own lateral while
 * no driver drives it.
 */
export function presentTarget(present: PresentVehicle): number {
  const { s, l } = present.vehicle.course;
  return present.driving ? present.driving.target(s) : l;
}

/**
 * One fixed step of a present vehicle under `input` and the steering rule `steering` of whoever drives it: its ordinary mechanics with recovery, from its position at the
 * step's start (`previous`). It records whether the step recovered it, so contacts sweep nothing to a recovered place;
 * every other recovery placement (a return to the legal road, a manual recovery) records it the same way.
 */
export function advancePresentVehicle(
  world: VehicleWorld,
  body: PresentVehicle,
  input: DrivingInput,
  steering: DriverSteering,
): void {
  const { previous, vehicle } = body;
  previous.s = vehicle.course.s;
  previous.l = vehicle.course.l;
  body.step.input = input;
  body.step.steering = steering;
  const response = body.actor.contactResponse;
  if (contactResponseStopped(response)) {
    body.step.input = BRAKED;
    updateVehicle(world, vehicle, body.model, BRAKED, steering, false, body.step.externalForce);
    body.recovered = advanceContactResponse(response, body.model.step, () =>
      recoverVehicle(world, vehicle, body.model, {
        state: body.actor.recovery,
        place: body.step.place,
        reason: 'explosion',
      }),
    );
    return;
  }
  advanceContactResponse(response, body.model.step, () => false);
  body.recovered = advanceVehicleWithRecovery(world, vehicle, body.model, body.step) !== null;
}
