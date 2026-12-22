import type { WheelSolveResult } from './tire-wheel.js';
import type { ContactObservation, TireGround } from './vehicle-contact.js';

export interface TireObservation {
  readonly longitudinalVelocity: number;
  readonly lateralVelocity: number;
  /** Effective contact rolling radius times the accepted signed wheel angular velocity. */
  readonly wheelSpeed: number;
  /** Accepted signed wheel angular velocity (rad/s), output only. */
  readonly wheelAngularSpeed: number;
  /** Contact normal load (N), also written for a contact without a valid tire frame. */
  readonly load: number;
  /** Dissipated longitudinal/lateral slip power in watts, from the accepted tire solve. */
  readonly longitudinalPower: number;
  readonly lateralPower: number;
  /**
   * The slip power beyond the tire law's peak (W): the total slip power times `max(0, 1 - 1 / theta)`, the force times
   * the slip speed beyond the peak's along the slip's direction. Zero before the peak and at it.
   */
  readonly slidingPower: number;
  /**
   * How far up its law the tire is: the force's fraction of its bound before the fall past the peak, `hypot(fx, fy)`
   * over the bound and that fall, so 1 at and past the peak.
   */
  readonly utilization: number;
  /** The part of the contact that slides: the slip over the peak slip `theta`, 1 at and past the peak. */
  readonly slidingFraction: number;
  readonly surface: string | null;
  /** Each of its tires' ground, one or, with a track, left and right; empty while it transmits no force. */
  readonly grounds: readonly TireGround[];
}
type MutableTire = { -readonly [Key in keyof TireObservation]: TireObservation[Key] };

/** Read-only tire observations of one vehicle; only their owner writes them. */
export interface VehicleTireObservation {
  readonly front: TireObservation;
  readonly rear: TireObservation;
}

const NO_GROUNDS: readonly TireGround[] = Object.freeze([]);

/** A tire at rest under `load`, N, on no surface: a new record, its owner's alone. */
const tireAtRest = (load: number): MutableTire => ({
  longitudinalVelocity: 0,
  lateralVelocity: 0,
  wheelSpeed: 0,
  wheelAngularSpeed: 0,
  load,
  longitudinalPower: 0,
  lateralPower: 0,
  slidingPower: 0,
  utilization: 0,
  slidingFraction: 0,
  surface: null,
  grounds: NO_GROUNDS,
});

/** The tires of one vehicle, or of one copy of its observations, at rest under no load. */
export function createVehicleTireObservation(): VehicleTireObservation {
  return { front: tireAtRest(0), rear: tireAtRest(0) };
}

/** Puts a vehicle's tires at rest under the given loads. */
export function initializeVehicleTireObservation(
  tires: VehicleTireObservation,
  frontLoad: number,
  rearLoad: number,
): void {
  Object.assign(tires.front, tireAtRest(frontLoad));
  Object.assign(tires.rear, tireAtRest(rearLoad));
}

/** Record the accepted final wheel result, never trial solves or reconstructed physics. */
export function recordVehicleTireObservation(
  tires: VehicleTireObservation,
  front: ContactObservation,
  frontWheel: WheelSolveResult,
  rear: ContactObservation,
  rearWheel: WheelSolveResult,
): void {
  record(tires.front as MutableTire, front, frontWheel);
  record(tires.rear as MutableTire, rear, rearWheel);
}

function record(result: MutableTire, contact: ContactObservation, wheel: WheelSolveResult): void {
  const loaded = contact.forceTransmitting && contact.tireFrameValid;
  result.longitudinalVelocity = loaded ? contact.longitudinalVelocity : 0;
  result.lateralVelocity = loaded ? contact.lateralVelocity : 0;
  result.wheelSpeed = loaded ? contact.effectiveRollingRadius * wheel.omega : 0;
  result.wheelAngularSpeed = loaded ? wheel.omega : 0;
  result.load = contact.normalLoad;
  // sx/sy use the force direction convention, so these products are nonnegative.
  result.longitudinalPower = loaded ? Math.max(0, wheel.tire.fx * wheel.tire.sx * wheel.tire.referenceSpeed) : 0;
  result.lateralPower = loaded ? Math.max(0, wheel.tire.fy * wheel.tire.sy * wheel.tire.referenceSpeed) : 0;
  const { fx, fy, capacity, theta, fall } = wheel.tire;
  const beyond = theta > 0 ? Math.max(0, 1 - 1 / theta) : 0;
  result.slidingPower = (result.longitudinalPower + result.lateralPower) * beyond;
  result.utilization = loaded && capacity > 0 ? Math.hypot(fx, fy) / capacity / fall : 0;
  result.slidingFraction = loaded && capacity > 0 ? Math.min(1, theta) : 0;
  result.surface = loaded ? (contact.surface.material?.id ?? null) : null;
  // Copied: the contact writes its own again in the next substep.
  result.grounds = loaded ? contact.tires.map((tire) => ({ ...tire })) : NO_GROUNDS;
}
