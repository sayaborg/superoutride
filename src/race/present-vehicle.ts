import type { Writable } from '../core/writable.js';
import type { Vec3 } from '../core/vector3.js';
import type { DrivingInput } from '../vehicle/driving-input.js';
import { createVehicle, updateVehicle, type VehicleState } from '../vehicle/physics/vehicle-physics.js';
import type { VehicleModel } from '../vehicle/physics/vehicle-model.js';
import type { DriverSteering } from '../vehicle/physics/vehicle-calibration.js';
import { drivenLateral, type VehicleDriving } from './vehicle-driving.js';
import type { VehicleSighting } from './way.js';
import type { VehicleWorld } from '../course/vehicle-world.js';
import {
  advanceVehicleWithRecovery,
  createRecoveryState,
  recoverVehicle,
  type RecoveryState,
  type RecoveryTarget,
} from './recovery.js';
import {
  advanceContactResponse,
  contactResponseStopped,
  createContactResponse,
  type ContactResponseState,
} from './contact-response.js';
import type { RunVehicle } from '../content/run-vehicle.js';
import { AFTERFIRE_SALT, vehicleWord } from './seed-mix.js';

/** A vehicle's mechanics: its live state, its model and its recovery state. */
export interface VehicleActor {
  readonly vehicle: VehicleState;
  readonly model: VehicleModel;
  readonly recovery: RecoveryState;
  readonly contactResponse: ContactResponseState;
}

/**
 * The mechanics of the vehicle `id` of the run of `seed`, a `vehicle` of `model` set down at a Route place at a speed:
 * the one way a vehicle comes to be in a race, wherever and whenever it does, with nothing behind it.
 */
export function createVehicleActor(
  world: VehicleWorld,
  { vehicleDefinition }: RunVehicle,
  model: VehicleModel,
  at: { readonly s: number; readonly l: number; readonly initialSpeed: number },
  seed: number,
  id: string,
): VehicleActor {
  const vehicle = createVehicle(model, world, { ...at, seed: vehicleWord(seed, AFTERFIRE_SALT, id) });
  return {
    vehicle,
    model,
    recovery: createRecoveryState(vehicle),
    contactResponse: createContactResponse(vehicleDefinition.listing.contactResponse),
  };
}

/**
 * A vehicle present in the run, competitor or traffic, as contacts, placement, drivers and recovery read it: its
 * mechanics (`actor`, replaced where a competitor comes on the road or goes off it), the driver driving it now (a rival's, a traffic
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
    sighting: {
      s: 0,
      l: 0,
      length: 0,
      width: 0,
      speed: 0,
      heading: 0,
      path: (s: number) => (present.driving ? drivenLateral(present.driving, s) : present.sighting.l),
      way: null,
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
 * The vehicles on the road, which contacts, sightings and placement read: the competitors there in the order of
 * `competitorIds`, then the traffic in order of appearance. It changes only as a vehicle enters or leaves, so one that entered is seen by
 * every placement after it, the same step's included.
 */
export function createPresentVehicles(competitorIds: readonly string[]) {
  const vehicles: PresentVehicle[] = [];
  const order = (body: PresentVehicle) => {
    const at = competitorIds.indexOf(body.id);
    return at < 0 ? competitorIds.length : at;
  };
  return Object.freeze({
    vehicles: vehicles as readonly PresentVehicle[],
    enter(body: PresentVehicle) {
      const after = vehicles.findIndex((other) => order(other) > order(body));
      vehicles.splice(after < 0 ? vehicles.length : after, 0, body);
    },
    /** Takes `body` off the road; one not on it stays so. */
    leave(body: PresentVehicle) {
      const at = vehicles.indexOf(body);
      if (at >= 0) vehicles.splice(at, 1);
    },
  });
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
