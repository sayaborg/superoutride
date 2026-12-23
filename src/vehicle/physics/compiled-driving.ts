import { requireDefinition, requirePositive, withDefinitionPath } from '../../core/admission.js';
import type { DrivingDefinition } from '../driving-definition.js';
import { validateCompiledDrivingActuators, type CompiledDrivingActuators } from './driving-actuator.js';
import type { PowertrainRules } from './automatic-powertrain.js';
import {
  compileTireCharacteristics,
  validateTireLoadSensitivity,
  type CompiledTireCharacteristics,
} from './tire-friction-calibration.js';
import type { TorqueProtectionPolicy } from './torque-protection.js';
import { compileBodyContact, type CompiledBodyContact } from './body-contact.js';
import { createVehicleSteeringCalibration, type CompiledVehicleSteeringCalibration } from './vehicle-calibration.js';
import { createSteeringRule, type SteeringRule } from '../steering-rule.js';

const PASCALS_PER_BAR = 1e5;
// Pitch protection measures a small attitude against the road line; beyond this it is not a limit.
const PITCH_LIMIT_MAX_DEGREES = 45;

/** Every converted game-wide driving fact, each held once; vehicle models consume it unchanged. */
export interface CompiledDriving {
  readonly powertrain: Readonly<PowertrainRules>;
  /** Steering, throttle and brake response rates; the only steering rate. */
  readonly actuator: Readonly<CompiledDrivingActuators>;
  /** The steering rack. */
  readonly steering: Readonly<CompiledVehicleSteeringCalibration>;
  /**
   * The default steering rule: the player's until it chooses its own, and the rule of a vehicle no driver drives.
   * Planned drivers steer by their own rule (`PLANNED_DRIVER.steering`).
   */
  readonly defaultSteering: Readonly<SteeringRule>;
  /** The game-wide tire, shared by both stations. */
  readonly tire: Readonly<CompiledTireCharacteristics>;
  /** The game-wide load sensitivity `r` in [0,1), every tire's. */
  readonly tireLoadSensitivity: number;
  readonly torqueProtection: Readonly<TorqueProtectionPolicy>;
  /**
   * The drivers' roles: each utilization in (0,1], a rival's least ≤ its level utilization ≤ its most; a rival's span
   * in metres and response time constant in seconds, finite and positive.
   */
  readonly roles: DrivingDefinition['roles'];
  /** The body contact spring-damper between vehicles, and against course limits and objects. */
  readonly bodyContact: CompiledBodyContact;
}

/** Convert explicit design input at driving admission; never consult a vehicle definition. */
export function compileDriving(definition: DrivingDefinition): CompiledDriving {
  requirePositive(definition, [
    'idleFrictionMeanEffectivePressureBar',
    'redlineFrictionMeanEffectivePressureBar',
    'engineInertiaKilogramSquareMetersPerLitre',
    'clutchLockIdleMargin',
  ]);
  const { fuelCutEnterRedlineRatio, fuelCutClearRedlineRatio } = definition;
  requireDefinition(
    fuelCutClearRedlineRatio > 1 && fuelCutClearRedlineRatio < Infinity,
    'fuelCutClearRedlineRatio',
    'fuelCutClearRedlineRatio must be finite and > 1',
  );
  requireDefinition(
    fuelCutEnterRedlineRatio > fuelCutClearRedlineRatio && fuelCutEnterRedlineRatio < Infinity,
    'fuelCutEnterRedlineRatio',
    'fuelCutEnterRedlineRatio must be finite and > fuelCutClearRedlineRatio',
  );
  // Pressures are published in pascals; a bar value whose pascals are not finite is outside the domain.
  const pascals = (field: 'idleFrictionMeanEffectivePressureBar' | 'redlineFrictionMeanEffectivePressureBar') => {
    const value = definition[field] * PASCALS_PER_BAR;
    requireDefinition(Number.isFinite(value), field, `${field} must be finite in pascals`);
    return value;
  };
  const idleFrictionMeanEffectivePressure = pascals('idleFrictionMeanEffectivePressureBar'),
    redlineFrictionMeanEffectivePressure = pascals('redlineFrictionMeanEffectivePressureBar');
  const { clutchCapacityFactor, pitchLimitDegrees, drivelineEfficiency } = definition;
  requireDefinition(
    clutchCapacityFactor > 1 && clutchCapacityFactor < Infinity,
    'clutchCapacityFactor',
    'clutchCapacityFactor must be finite and > 1',
  );
  requireDefinition(
    pitchLimitDegrees > 0 && pitchLimitDegrees <= PITCH_LIMIT_MAX_DEGREES,
    'pitchLimitDegrees',
    `pitchLimitDegrees must lie in (0,${PITCH_LIMIT_MAX_DEGREES}]`,
  );
  const { rival, standard, traffic } = definition.roles;
  // A role's `utilization`, above 0 and at most `most`.
  const utilizationIn = (utilization: number, most: number, path: string, interval: string) =>
    requireDefinition(utilization > 0 && utilization <= most, `roles/${path}`, `${path} must lie in ${interval}`);
  utilizationIn(rival.mostUtilization, 1, 'rival/mostUtilization', '(0,1]');
  utilizationIn(standard.utilization, 1, 'standard/utilization', '(0,1]');
  utilizationIn(traffic.utilization, 1, 'traffic/utilization', '(0,1]');
  utilizationIn(rival.leastUtilization, rival.utilization, 'rival/leastUtilization', '(0, utilization]');
  utilizationIn(rival.utilization, rival.mostUtilization, 'rival/utilization', '(0, mostUtilization]');
  withDefinitionPath(
    () => requirePositive(rival, ['spanMeters', 'responseSeconds']),
    (path) => `roles/rival/${path}`,
  );
  requireDefinition(
    drivelineEfficiency > 0 && drivelineEfficiency <= 1,
    'drivelineEfficiency',
    'drivelineEfficiency must lie in (0,1]',
  );
  // One traversal time sets both steering rates, so steering response is symmetric by construction.
  const rate = 1 / definition.steeringTraversalSeconds;
  const steering = Object.freeze({ applyRate: rate, releaseRate: rate });
  const pedal = (value: DrivingDefinition['throttle']) =>
    Object.freeze({
      applyRate: 1 / value.applySeconds,
      releaseRate: 1 / value.releaseSeconds,
    });
  const actuator = Object.freeze({ steering, throttle: pedal(definition.throttle), brake: pedal(definition.brake) });
  withDefinitionPath(() => validateCompiledDrivingActuators(actuator), {
    steering: 'steeringTraversalSeconds',
    'steering/applyRate': 'steeringTraversalSeconds',
    'steering/releaseRate': 'steeringTraversalSeconds',
    throttle: 'throttle',
    'throttle/applyRate': 'throttle/applySeconds',
    'throttle/releaseRate': 'throttle/releaseSeconds',
    brake: 'brake',
    'brake/applyRate': 'brake/applySeconds',
    'brake/releaseRate': 'brake/releaseSeconds',
  });
  const tire = withDefinitionPath(
    () => compileTireCharacteristics(definition.tire),
    (path) => `tire/${path}`,
  );
  return Object.freeze({
    powertrain: Object.freeze({
      fuelCutEnterRedlineRatio,
      fuelCutClearRedlineRatio,
      idleFrictionMeanEffectivePressure,
      redlineFrictionMeanEffectivePressure,
      drivelineEfficiency,
      engineInertiaPerLitre: definition.engineInertiaKilogramSquareMetersPerLitre,
      clutchLockIdleMargin: definition.clutchLockIdleMargin,
      clutchCapacityFactor,
    }),
    actuator,
    steering: withDefinitionPath(
      () => createVehicleSteeringCalibration((definition.maxRoadWheelSteerDegrees * Math.PI) / 180),
      { maxRoadWheelSteer: 'maxRoadWheelSteerDegrees' },
    ),
    defaultSteering: withDefinitionPath(
      () => createSteeringRule(definition.steeringReference, definition.steeringUtilization),
      { reference: 'steeringReference', utilization: 'steeringUtilization' },
    ),
    tire,
    tireLoadSensitivity: validateTireLoadSensitivity(definition.tireLoadSensitivity, 'tireLoadSensitivity'),
    torqueProtection: Object.freeze({
      wheelSlip: Object.freeze({ drive: definition.wheelSlip.drive, brake: definition.wheelSlip.brake }),
      pitchLimit: (definition.pitchLimitDegrees * Math.PI) / 180,
    }),
    roles: Object.freeze({
      rival: Object.freeze({ ...rival }),
      standard: Object.freeze({ ...standard }),
      traffic: Object.freeze({ ...traffic }),
    }),
    bodyContact: withDefinitionPath(
      () => compileBodyContact(definition.bodyContact),
      (path) => `bodyContact/${path}`,
    ),
  });
}
