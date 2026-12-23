import { requireDefinition, requirePositive, withDefinitionPath } from '../../core/admission.js';
import { MAXIMUM_VEHICLE_REACH } from '../../course/course-coordinate-domain.js';
import {
  compileAutomaticPowertrainDefinition,
  type AutomaticPowertrainDefinition,
  type CompiledAutomaticPowertrainDefinition,
} from './automatic-powertrain.js';
import {
  compileTireCharacteristics,
  type CompiledTireCharacteristics,
  type TireCharacteristics,
} from './tire-friction-calibration.js';
import type { WheelSlipProtection } from './torque-protection.js';
import { VEHICLE_GRAVITY } from './vehicle-state.js';
import { compileSuspensionStation, tippingRatio, type CompiledContactStation } from './vehicle-suspension.js';

/** Opaque content identity; production membership belongs to the upper catalog. */
export type VehicleId = string;

/**
 * The product's vehicle speed bound in m/s (864 km/h). Admission rejects a vehicle whose top-gear redline
 * road speed exceeds it, and race loading coverage reads it; physics never clamps to it.
 */
export const MAXIMUM_VEHICLE_SPEED = 240;
/** Kilometres per hour in one metre per second: the one factor between speeds authored in km/h and m/s. */
export const KILOMETERS_PER_HOUR_PER_METER_PER_SECOND = 3.6;
/** `MAXIMUM_VEHICLE_SPEED` in km/h (864), the ceiling of speeds authored in km/h. */
export const MAXIMUM_VEHICLE_SPEED_KILOMETERS_PER_HOUR =
  MAXIMUM_VEHICLE_SPEED * KILOMETERS_PER_HOUR_PER_METER_PER_SECOND;

/** The wheels a vehicle's engine drives, by the share of its torque the front ones take: any share above 0 drives them. */
export function drivenWheels({
  frontDriveTorqueFraction: front,
}: Pick<VehicleDefinition, 'frontDriveTorqueFraction'>): 'front' | 'rear' | 'all' {
  return front === 0 ? 'rear' : front === 1 ? 'front' : 'all';
}

/** Road speed at redline in top gear on the larger driven rolling radius, in m/s. */
export function topGearRedlineSpeed(
  definition: Pick<VehicleDefinition, 'frontDriveTorqueFraction' | 'frontWheelRadius' | 'rearWheelRadius'> & {
    readonly powertrain: Pick<AutomaticPowertrainDefinition, 'redlineRpm' | 'finalDriveRatio' | 'gearRatios'>;
  },
): number {
  const { redlineRpm, finalDriveRatio, gearRatios } = definition.powertrain;
  const wheelOmega = (redlineRpm * 2 * Math.PI) / 60 / (gearRatios[gearRatios.length - 1]! * finalDriveRatio);
  const driven = drivenWheels(definition);
  const drivenRadii = [
    ...(driven !== 'rear' ? [definition.frontWheelRadius] : []),
    ...(driven !== 'front' ? [definition.rearWheelRadius] : []),
  ];
  return wheelOmega * Math.max(...drivenRadii);
}

export interface VehicleDefinition {
  /** Composition/presentation identity. Common mechanics never branches on this value. */
  readonly id: VehicleId;
  /** Body overall dimensions in metres, mirrors excluded. Physics does not read them. */
  readonly overallLength: number;
  readonly overallWidth: number;
  readonly overallHeight: number;
  /**
   * The distances between the left and right tire centres at the front and rear axles in metres, 0 for a single-track
   * vehicle: where each tire reads the ground it stands on.
   */
  readonly frontTrack: number;
  readonly rearTrack: number;
  readonly mass: number;
  readonly yawInertia: number;
  readonly pitchInertia: number;
  readonly frontAxle: number;
  readonly rearAxle: number;
  readonly desiredCgHeight: number;

  readonly frontRideFrequency: number;
  readonly rearRideFrequency: number;
  readonly frontDampingRatio: number;
  readonly rearDampingRatio: number;
  readonly frontQTravel: number;
  readonly rearQTravel: number;

  readonly frontWheelRadius: number;
  readonly rearWheelRadius: number;
  readonly frontWheelInertia: number;
  readonly rearWheelInertia: number;
  /** Fixed share of total powertrain torque sent to the front station; the remainder drives rear. */
  readonly frontDriveTorqueFraction: number;

  readonly frontBrakeTorqueMax: number;
  readonly rearBrakeTorqueMax: number;
  readonly quadraticDrag: number;
  /** The vehicle's own wheel slip protection, both sides of it; the driving definition's when absent. */
  readonly wheelSlip?: Readonly<WheelSlipProtection>;
  /** The vehicle's own tire, every value of it; the driving definition's when absent. */
  readonly tire?: TireCharacteristics;
  /**
   * The grip balance `b` in (-0.5, 0.5): its front tires' grip is the tire's times `1-b`, its rear tires' times `1+b`;
   * 0 when absent.
   */
  readonly gripBalance?: number;
  readonly powertrain: AutomaticPowertrainDefinition;
}

/** Runtime body/driver data plus resolved stations; authored suspension/wheel fields do not leak. */
export interface CompiledVehicle extends Pick<
  VehicleDefinition,
  | 'id'
  | 'overallLength'
  | 'overallWidth'
  | 'overallHeight'
  | 'frontTrack'
  | 'rearTrack'
  | 'mass'
  | 'yawInertia'
  | 'pitchInertia'
  | 'frontAxle'
  | 'rearAxle'
  | 'desiredCgHeight'
  | 'frontDriveTorqueFraction'
  | 'quadraticDrag'
> {
  /** The body's half diagonal, `hypot(overallLength / 2, overallWidth / 2)`, in metres. */
  readonly reach: number;
  /**
   * The side of the vehicle's square footprint, its overall width, in metres: centred on its route position and laid
   * along the road, never turned by its yaw. Contacts, drivers, placement and shadows read it; its height range is
   * the body's.
   */
  readonly footprint: number;
  /** The vehicle's own wheel slip protection; null leaves the driving definition's. */
  readonly wheelSlip: Readonly<WheelSlipProtection> | null;
  /** The vehicle's own compiled tire; null leaves the driving definition's. */
  readonly tire: Readonly<CompiledTireCharacteristics> | null;
  /** The grip balance `b`: front grip `mu*(1-b)`, rear `mu*(1+b)`; 0 unless the vehicle gives one. */
  readonly gripBalance: number;
  readonly powertrain: CompiledAutomaticPowertrainDefinition;
  readonly frontStation: CompiledContactStation;
  readonly rearStation: CompiledContactStation;
}

/** The grip balance's admitted bound: each axle keeps more than half its tire's grip and less than one and a half. */
const GRIP_BALANCE_BOUND = 0.5;

/** The station at one `end` of the vehicle, under the weight the other axle's distance gives it. */
function compileStation(definition: VehicleDefinition, end: 'front' | 'rear'): CompiledContactStation {
  const field = <F extends string>(name: F) => `${end}${name}` as const;
  const { mass, frontAxle, rearAxle, desiredCgHeight } = definition;
  const front = end === 'front';
  const suspension = withDefinitionPath(
    () =>
      compileSuspensionStation(
        (mass * VEHICLE_GRAVITY * (front ? rearAxle : frontAxle)) / (frontAxle + rearAxle),
        definition[field('RideFrequency')],
        definition[field('DampingRatio')],
        definition[field('QTravel')],
      ),
    {
      staticLoad: 'mass',
      rideFrequency: field('RideFrequency'),
      dampingRatio: field('DampingRatio'),
      qTravel: field('QTravel'),
    },
  );
  return Object.freeze({
    id: front ? 'FRONT' : 'REAR',
    forwardOffset: front ? frontAxle : -rearAxle,
    track: definition[field('Track')],
    freeReachDown: desiredCgHeight + suspension.qStatic,
    rollingRadius: definition[field('WheelRadius')],
    wheelInertia: definition[field('WheelInertia')],
    maxBrakeTorque: definition[field('BrakeTorqueMax')],
    suspension,
  });
}

export function compileVehicle(definition: VehicleDefinition): Readonly<CompiledVehicle> {
  const { id, overallLength, overallWidth, frontDriveTorqueFraction, quadraticDrag, gripBalance = 0 } = definition;
  requireDefinition(
    typeof id === 'string' && id.length > 0 && id.trim() === id,
    'id',
    'vehicle definition id must be a nonempty trimmed string',
  );
  requirePositive(definition, [
    'overallLength',
    'overallWidth',
    'overallHeight',
    'mass',
    'yawInertia',
    'pitchInertia',
    'frontAxle',
    'rearAxle',
    'desiredCgHeight',
    'frontWheelRadius',
    'rearWheelRadius',
    'frontWheelInertia',
    'rearWheelInertia',
    'frontBrakeTorqueMax',
    'rearBrakeTorqueMax',
  ]);
  // The body, centred on the vehicle centre, contains both contact stations.
  requireDefinition(
    overallLength / 2 >= Math.max(definition.frontAxle, definition.rearAxle),
    'overallLength',
    'overallLength / 2 must be at least max(frontAxle, rearAxle) so the body contains both contact stations',
  );
  for (const field of ['frontTrack', 'rearTrack'] as const)
    requireDefinition(
      definition[field] >= 0 && definition[field] <= overallWidth,
      field,
      `${field} must be finite and lie in [0, overallWidth]`,
    );
  // The half diagonal by exactly rounded arithmetic, as every engine gives it: an identity holds it (`Math.hypot` is
  // each engine's own approximation).
  const [halfLength, halfWidth] = [overallLength / 2, overallWidth / 2];
  const reach = Math.sqrt(halfLength * halfLength + halfWidth * halfWidth);
  requireDefinition(
    reach <= MAXIMUM_VEHICLE_REACH,
    'overallLength',
    `vehicle reach ${reach.toFixed(3)} m (overallLength by overallWidth half diagonal) exceeds the ${MAXIMUM_VEHICLE_REACH} m vehicle reach bound`,
  );
  requireDefinition(
    frontDriveTorqueFraction >= 0 && frontDriveTorqueFraction <= 1,
    'frontDriveTorqueFraction',
    'vehicle front drive torque fraction must be finite and lie in [0,1]',
  );
  requireDefinition(
    quadraticDrag >= 0 && quadraticDrag < Infinity,
    'quadraticDrag',
    'vehicle quadratic drag must be finite and >= 0',
  );
  const tire =
    definition.tire === undefined
      ? null
      : withDefinitionPath(
          () => compileTireCharacteristics(definition.tire!),
          (path) => `tire/${path}`,
        );
  requireDefinition(
    gripBalance > -GRIP_BALANCE_BOUND && gripBalance < GRIP_BALANCE_BOUND,
    'gripBalance',
    `vehicle grip balance must lie in (-${GRIP_BALANCE_BOUND},${GRIP_BALANCE_BOUND})`,
  );
  const powertrain = withDefinitionPath(
    () => compileAutomaticPowertrainDefinition(definition.powertrain),
    (path) => `powertrain/${path}`,
  );
  const topSpeed = topGearRedlineSpeed({ ...definition, powertrain });
  requireDefinition(
    topSpeed <= MAXIMUM_VEHICLE_SPEED,
    `powertrain/gearRatios/${powertrain.gearRatios.length - 1}`,
    `top-gear redline speed ${topSpeed.toFixed(1)} m/s exceeds the ${MAXIMUM_VEHICLE_SPEED} m/s vehicle speed bound`,
  );
  const frontStation = compileStation(definition, 'front'),
    rearStation = compileStation(definition, 'rear');
  const tipping = tippingRatio(frontStation, rearStation);
  requireDefinition(
    tipping < 1,
    'desiredCgHeight',
    `vehicle does not stand on its springs: its weight tips it by ${tipping.toFixed(3)} times what they right it by`,
  );
  return Object.freeze({
    id,
    overallLength,
    overallWidth,
    overallHeight: definition.overallHeight,
    frontTrack: definition.frontTrack,
    rearTrack: definition.rearTrack,
    reach,
    footprint: overallWidth,
    mass: definition.mass,
    yawInertia: definition.yawInertia,
    pitchInertia: definition.pitchInertia,
    frontAxle: definition.frontAxle,
    rearAxle: definition.rearAxle,
    desiredCgHeight: definition.desiredCgHeight,
    frontDriveTorqueFraction,
    quadraticDrag,
    wheelSlip:
      definition.wheelSlip === undefined
        ? null
        : Object.freeze({ drive: definition.wheelSlip.drive, brake: definition.wheelSlip.brake }),
    tire,
    gripBalance,
    powertrain,
    frontStation,
    rearStation,
  });
}

/** One reduced driveline observation for the single automatic-shifted powertrain state. */
export function drivenWheelOmega(
  definition: Pick<VehicleDefinition, 'frontDriveTorqueFraction'>,
  frontWheelOmega: number,
  rearWheelOmega: number,
): number {
  return (
    frontWheelOmega * definition.frontDriveTorqueFraction + rearWheelOmega * (1 - definition.frontDriveTorqueFraction)
  );
}

/**
 * The driven wheels' speed (rad/s) were they rolling without slip, with the front and rear wheels moving at
 * `frontSpeed` and `rearSpeed` (m/s) along their headings: each speed over its station's rolling radius, mixed by the
 * drive split as `drivenWheelOmega` mixes the wheels' own speeds. Shifts decide by it, and the vehicle's limits model
 * converts its speed to engine speed by it.
 */
export function rollingDrivenWheelOmega(
  vehicle: Pick<CompiledVehicle, 'frontDriveTorqueFraction' | 'frontStation' | 'rearStation'>,
  frontSpeed: number,
  rearSpeed: number,
): number {
  const split = vehicle.frontDriveTorqueFraction;
  return (
    (split * frontSpeed) / vehicle.frontStation.rollingRadius +
    ((1 - split) * rearSpeed) / vehicle.rearStation.rollingRadius
  );
}
