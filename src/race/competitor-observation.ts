import type { DrivingInput } from '../vehicle/driving-input.js';
import type { PowertrainShiftObservation } from '../vehicle/physics/automatic-powertrain.js';
import type { VehicleMotionRead, VehicleRenderRead } from '../vehicle/physics/vehicle-contract.js';
import type { VehicleState } from '../vehicle/physics/vehicle-physics.js';
import type { TireObservation, VehicleTireObservation } from '../vehicle/physics/vehicle-tire-observation.js';
import type { RunVehicle } from '../content/run-vehicle.js';
import type { ContactResponseObservation } from './contact-response.js';

/**
 * One competitor's values for display, camera and audio, copied by the race at the end of every fixed
 * step. It holds no vehicle state or model. Borrowed: the race overwrites the same object on the
 * next advance, so a consumer reads it before then and never retains it.
 */
export interface CompetitorObservation extends VehicleMotionRead, VehicleRenderRead {
  readonly id: string;
  readonly vehicleId: string;
  /** The color of the vehicle's sprite set this competitor is drawn in. */
  readonly color: string;
  readonly form: RunVehicle['vehicleDefinition']['listing']['form'];
  readonly y: number;
  readonly brakeLampOn: boolean;
  /** Speed over ground, m/s. */
  readonly speed: number;
  /** The front road wheel's angle to the body, radians, positive to the right. */
  readonly frontSteerAngle: number;
  /**
   * The vehicle's actual controls: the steering actuator in [-1, 1], the throttle and brake actuators in [0, 1], and
   * the share of each station's requested brake torque the torque protections apply, in [0, 1] (1 without a request).
   */
  readonly control: {
    readonly steering: number;
    readonly throttle: number;
    readonly brake: number;
    /** Whether the handbrake is pulled, which opens the clutch. */
    readonly handbrake: boolean;
    readonly frontBrakeApplied: number;
    readonly rearBrakeApplied: number;
  };
  readonly powertrain: {
    /** The selected forward gear, from 1. */
    readonly gear: number;
    readonly engineRpm: number;
    readonly effectiveOpening: number;
    readonly fuelCut: boolean;
    readonly shift: Readonly<PowertrainShiftObservation>;
    /** The engine's afterfires so far, counted from 0. */
    readonly afterfire: number;
    /** The race's simulation seconds at the latest shift; null before the first. */
    readonly shiftSeconds: number | null;
  };
  readonly tires: VehicleTireObservation;
  /**
   * The work the body's rubbing took over the step, J: its bump stops' (`bottom`, bottoming on the ground) and its
   * walls' and course limits' friction (`wall`), with the side of the vehicle the wall rubbed, 1 its right and -1 its
   * left (0 with none).
   */
  readonly rubs: { readonly bottom: number; readonly wall: number; readonly wallSide: number };
  readonly contactResponse: ContactResponseObservation;
}

/** No wall rubbing: a vehicle no barrier contact reached. */
const NO_WALL_RUB = Object.freeze({ work: 0, side: 0 });

type Mutable<T> = { -readonly [Key in keyof T]: T[Key] };
type MutableTire = Mutable<TireObservation>;
type CompetitorObservationSlot = Mutable<
  Omit<CompetitorObservation, 'course' | 'control' | 'powertrain' | 'tires' | 'rubs'>
> & {
  course: { s: number; l: number };
  control: Mutable<CompetitorObservation['control']>;
  powertrain: {
    gear: number;
    engineRpm: number;
    effectiveOpening: number;
    fuelCut: boolean;
    shift: PowertrainShiftObservation;
    afterfire: number;
    shiftSeconds: number | null;
  };
  tires: { front: MutableTire; rear: MutableTire };
  rubs: Mutable<CompetitorObservation['rubs']>;
};

export function createCompetitorObservation(
  id: string,
  vehicleId: string,
  color: string,
  form: CompetitorObservation['form'],
): CompetitorObservation {
  const tire = (): MutableTire => ({
    longitudinalVelocity: 0,
    lateralVelocity: 0,
    wheelSpeed: 0,
    wheelAngularSpeed: 0,
    load: 0,
    longitudinalPower: 0,
    lateralPower: 0,
    slidingPower: 0,
    utilization: 0,
    slidingFraction: 0,
    surface: null,
  });
  const slot: CompetitorObservationSlot = {
    id,
    vehicleId,
    color,
    form,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    renderY: 0,
    course: { s: 0, l: 0 },
    longitudinalSpeed: 0,
    lateralSpeed: 0,
    sprungPitch: 0,
    lateralAcceleration: 0,
    brakeLampOn: false,
    speed: 0,
    frontSteerAngle: 0,
    control: { steering: 0, throttle: 0, brake: 0, handbrake: false, frontBrakeApplied: 1, rearBrakeApplied: 1 },
    powertrain: {
      gear: 1,
      engineRpm: 0,
      effectiveOpening: 0,
      fuelCut: false,
      shift: { sequence: 0, direction: 'NONE', fromRpm: 0, toRpm: 0 },
      afterfire: 0,
      shiftSeconds: null,
    },
    tires: { front: tire(), rear: tire() },
    rubs: { bottom: 0, wall: 0, wallSide: 0 },
    contactResponse: { phase: 'driving', seconds: 0, sequence: 0, seed: 0, yaw: 0 },
  };
  return slot;
}

/**
 * The race's copy of one competitor at the end of a fixed step at `simulationSeconds`; the brake lamp follows that
 * step's input, and `wallRub` is its body's barrier rubbing of the step.
 */
export function writeCompetitorObservation(
  observation: CompetitorObservation,
  vehicle: VehicleState,
  input: DrivingInput,
  simulationSeconds: number,
  contactResponse: ContactResponseObservation = { phase: 'driving', seconds: 0, sequence: 0, seed: 0, yaw: 0 },
  wallRub: { readonly work: number; readonly side: number } = NO_WALL_RUB,
): void {
  const out = observation as CompetitorObservationSlot;
  out.x = vehicle.x;
  out.y = vehicle.y;
  out.z = vehicle.z;
  out.yaw = vehicle.yaw;
  out.renderY = vehicle.renderY;
  out.course.s = vehicle.course.s;
  out.course.l = vehicle.course.l;
  out.longitudinalSpeed = vehicle.longitudinalSpeed;
  out.lateralSpeed = vehicle.lateralSpeed;
  out.sprungPitch = vehicle.sprungPitch;
  out.lateralAcceleration = vehicle.lateralAcceleration;
  out.brakeLampOn = Number(input.brake) > 0;
  out.speed = vehicle.speed;
  Object.assign(out.contactResponse, {
    phase: contactResponse.phase,
    seconds: contactResponse.seconds,
    sequence: contactResponse.sequence,
    seed: contactResponse.seed,
    yaw: contactResponse.yaw,
  });
  out.frontSteerAngle = vehicle.frontSteerAngle;
  writeCompetitorPowertrain(observation, vehicle, simulationSeconds);
  Object.assign(out.tires.front, vehicle.tires.front);
  Object.assign(out.tires.rear, vehicle.tires.rear);
  out.rubs.bottom = vehicle.bumpStopWork;
  out.rubs.wall = wallRub.work;
  out.rubs.wallSide = wallRub.side;
}

/**
 * The copy of a vehicle's controls and powertrain at the end of a fixed step at `simulationSeconds`: the race's, and
 * SELECT VEHICLE's for the engine it revs standing still, whose other values stay at rest.
 */
export function writeCompetitorPowertrain(
  observation: CompetitorObservation,
  vehicle: Pick<VehicleState, 'control' | 'powertrain'>,
  simulationSeconds: number,
): void {
  const out = observation as CompetitorObservationSlot;
  const { control } = vehicle;
  out.control.steering = control.steeringActuator;
  out.control.throttle = control.throttleActuator;
  out.control.brake = control.brakeActuator;
  out.control.handbrake = control.handbrake;
  out.control.frontBrakeApplied = control.frontBrakeApplied;
  out.control.rearBrakeApplied = control.rearBrakeApplied;
  const { powertrain } = vehicle;
  out.powertrain.gear = powertrain.gear;
  out.powertrain.engineRpm = powertrain.engineRpm;
  out.powertrain.effectiveOpening = powertrain.effectiveOpening;
  out.powertrain.fuelCut = powertrain.fuelCut;
  if (powertrain.shift.sequence !== out.powertrain.shift.sequence) out.powertrain.shiftSeconds = simulationSeconds;
  Object.assign(out.powertrain.shift, powertrain.shift);
  out.powertrain.afterfire = powertrain.afterfire.count;
}
