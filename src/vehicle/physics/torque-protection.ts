import { TIRE_LOW_SPEED_REGULARIZATION } from './tire-wheel.js';
import { tirePeakSlip } from './tire-friction-calibration.js';
import type { Writable } from '../../core/writable.js';
const PITCH_BISECTION_ITERATIONS = 12;
// Rad/s: critically damped response of the pitch barrier; sets how early protection anticipates the limit. A value the
// author chose, not derived (docs/specifications/vehicle-physics.md).
const PITCH_BARRIER_FREQUENCY = 6;
// N m: the coupled locked-engine solve stops once its bracket on the inertia torque is this narrow.
const COUPLED_INERTIA_TORQUE_TOLERANCE = 1e-6;

import {
  createTireForceScratch,
  createWheelSolveResult,
  solveWheelOmega,
  validateWheelSolveInput,
  wheelRequiredNetTorque,
  type WheelSolveInput,
  type WheelSolveResult,
} from './tire-wheel.js';
import type { BodyKinematics } from './vehicle-state.js';
import type { ContactObservation } from './vehicle-contact.js';
import { cross3, dot3, magnitude3, normalize3, sub3, type Vec3 } from '../../core/vector3.js';
import { drivenWheels, type CompiledVehicle } from './vehicle-definitions.js';
import {
  createSteadyLoads,
  createWrenchWorkspace,
  evaluateVehicleWrench,
  readSteadyLoads,
  type VehicleWrench,
} from './vehicle-wrench.js';

/**
 * Wheel slip protection by side: `drive`, TCS and MSR, bounds the engine's effective opening, and `brake`, ABS, bounds
 * the pedal brake.
 */
export interface WheelSlipProtection {
  readonly drive: boolean;
  readonly brake: boolean;
}

/** Composition policy, not controller memory and not a tire coefficient. */
export interface TorqueProtectionPolicy {
  readonly wheelSlip: Readonly<WheelSlipProtection>;
  /** Radians: nose-up and nose-down pitch limit against the road line under the wheels. */
  readonly pitchLimit: number;
}

/** Pure longitudinal slip at the control boundary: the tire's peak slip on the station's surface. */
function boundarySlip(input: WheelSolveInput): number {
  return tirePeakSlip(input.characteristics, input.gripFactor);
}

type TireForceScratch = ReturnType<typeof createTireForceScratch>;

/** ABS: the largest part of the brake torque `brake` keeping the station at or above its minimum rolling speed
 * with the given drive torque. Below tire v0 the ordinary signed brake atom stops and holds. */
function absBrakeTorque(input: WheelSolveInput, driveTorque: number, brake: number, scratch: TireForceScratch): number {
  const vx = input.longitudinalVelocity;
  // Off the ground, or on no grip, the wheel brakes against nothing: ABS releases it.
  if (!(input.normalLoad > 0) || !(input.gripFactor > 0))
    return Math.abs(vx) > TIRE_LOW_SPEED_REGULARIZATION ? 0 : brake;
  if (!(Math.abs(vx) > TIRE_LOW_SPEED_REGULARIZATION)) return brake;
  const referenceSpeed = Math.hypot(vx, TIRE_LOW_SPEED_REGULARIZATION);
  const minimumRolling = (Math.abs(vx) - boundarySlip(input) * referenceSpeed) / input.rollingRadius;
  if (!(minimumRolling > 0)) return brake;
  const direction = Math.sign(vx);
  const boundary = wheelRequiredNetTorque(input, direction * minimumRolling, scratch);
  return Math.max(0, Math.min(brake, direction * (driveTorque - boundary)));
}

/** The part of the pedal brake `pedal` a station takes against a drive torque: ABS-limited where ABS acts (`abs`). */
const pedalBrake = (
  input: WheelSolveInput,
  driveTorque: number,
  pedal: number,
  abs: boolean,
  scratch: TireForceScratch,
): number => (abs ? absBrakeTorque(input, driveTorque, pedal, scratch) : pedal);

/** The brake a station takes at zero drive: its pedal brake there and its handbrake, which ABS does not limit. */
const undrivenBrake = (input: WheelSolveInput, abs: boolean, scratch: TireForceScratch): number =>
  pedalBrake(input, 0, input.brakeTorque, abs, scratch) + input.handbrakeTorque;

/** TCS: the largest drive torque keeping a forward-moving station at or below its maximum rolling
 * speed, against the brake it takes at zero drive. Unbounded without force. */
function tcsDriveTorqueBound(input: WheelSolveInput, abs: boolean, scratch: TireForceScratch): number {
  const vx = input.longitudinalVelocity;
  if (!(input.normalLoad > 0) || !(input.gripFactor > 0) || !(vx >= 0)) return Infinity;
  const referenceSpeed = Math.hypot(vx, TIRE_LOW_SPEED_REGULARIZATION);
  const upper = (vx + boundarySlip(input) * referenceSpeed) / input.rollingRadius;
  const torqueUpper = wheelRequiredNetTorque(input, upper, scratch);
  return Math.max(0, torqueUpper + undrivenBrake(input, abs, scratch));
}

/** MSR: the most negative drive torque keeping a forward-moving station at or above its minimum
 * rolling speed, after the brake it takes at zero drive takes its share first. Unbounded at or
 * below tire v0 and without force. */
function msrDriveTorqueBound(input: WheelSolveInput, abs: boolean, scratch: TireForceScratch): number {
  const vx = input.longitudinalVelocity;
  if (!(input.normalLoad > 0) || !(input.gripFactor > 0) || !(vx > TIRE_LOW_SPEED_REGULARIZATION)) return -Infinity;
  const referenceSpeed = Math.hypot(vx, TIRE_LOW_SPEED_REGULARIZATION);
  const minimumRolling = (vx - boundarySlip(input) * referenceSpeed) / input.rollingRadius;
  if (!(minimumRolling > 0)) return -Infinity;
  const boundary = wheelRequiredNetTorque(input, minimumRolling, scratch);
  return Math.min(0, boundary + undrivenBrake(input, abs, scratch));
}

/** Total drive-wheel torque bounds; each only limits the effective opening. */
export interface DriveTorqueBounds {
  upper: number;
  lower: number;
}

export function createDriveTorqueBounds(): DriveTorqueBounds {
  return { upper: Infinity, lower: -Infinity };
}

/** A solved wheel pair: its wheels, the wrench they give the body, and the pedal brake each took. */
interface ProtectedWheelPair {
  readonly frontWheel: WheelSolveResult;
  readonly rearWheel: WheelSolveResult;
  readonly wrench: VehicleWrench;
  readonly frontBrake: number;
  readonly rearBrake: number;
}

/**
 * Pitch against the road line: the angle of the body's forward axis to the line joining the road
 * points under the front and rear contacts (suspension attitude included), positive nose up, and its
 * rate, the body pitch rate minus the line's rotation from the contacts' along-road velocities.
 * Inactive in the air (neither contact loaded) or when a road point is outside the coordinate domain.
 */
interface RoadPitch {
  active: boolean;
  angle: number;
  rate: number;
}
function observeRoadPitch(
  body: BodyKinematics,
  front: ContactObservation,
  rear: ContactObservation,
  out: RoadPitch,
): void {
  out.active =
    (front.normalLoad > 0 || rear.normalLoad > 0) &&
    front.surface.coordinate.inDomain &&
    rear.surface.coordinate.inDomain;
  if (!out.active) {
    out.angle = out.rate = 0;
    return;
  }
  const chord = sub3(front.surface.point, rear.surface.point);
  const length = magnitude3(chord);
  const along = normalize3(chord);
  const lineUp = normalize3(cross3(along, body.right));
  out.angle = Math.atan2(dot3(body.forward, lineUp), dot3(body.forward, along));
  const frontRate = alongRoadVelocity(front, lineUp),
    rearRate = alongRoadVelocity(rear, lineUp);
  out.rate = -dot3(body.omegaWorld, body.right) - (frontRate - rearRate) / length;
}
/** Line-normal velocity of the road point under a contact, which follows the contact along the road. */
function alongRoadVelocity(contact: ContactObservation, lineUp: Vec3): number {
  const n = contact.surface.normal,
    v = contact.reachVelocity;
  const normal = dot3(v, n);
  return (v.x - n.x * normal) * lineUp.x + (v.y - n.y * normal) * lineUp.y + (v.z - n.z * normal) * lineUp.z;
}

/**
 * Critically damped barrier h''+2w*h'+w^2*h >= 0 on the remaining angle h to one limit, with the
 * body pitch acceleration of the SAME wrench as the physical update (line acceleration neglected).
 * direction +1 guards nose up (h = limit-angle), -1 guards nose down (h = angle+limit).
 */
function pitchMargin(
  { compiledVehicle, body, pitch, policy }: WheelPairStep,
  { wrench }: ProtectedWheelPair,
  direction: 1 | -1,
): number {
  const acceleration = -dot3(wrench.moment, body.right) / compiledVehicle.pitchInertia;
  const w = PITCH_BARRIER_FREQUENCY;
  return -direction * (acceleration + 2 * w * pitch.rate) + w * w * (policy.pitchLimit - direction * pitch.angle);
}

function createCandidate() {
  const wrench = createWrenchWorkspace();
  return {
    value: {
      frontWheel: createWheelSolveResult(),
      rearWheel: createWheelSolveResult(),
      wrench: wrench.value,
      frontBrake: 0,
      rearBrake: 0,
    },
    wrench,
    tire: createTireForceScratch(),
  };
}
type PairCandidate = ReturnType<typeof createCandidate>;

/**
 * A vehicle's wheel pair through one substep: what every trial reads and none changes, which `beginWheelPair` takes from
 * the vehicle's own body, contacts and wheel requests, and the candidates the trials write.
 */
export function createWheelPairStep(
  compiledVehicle: CompiledVehicle,
  body: BodyKinematics,
  front: ContactObservation,
  rear: ContactObservation,
  frontRequest: Writable<WheelSolveInput>,
  rearRequest: Writable<WheelSolveInput>,
  policy: TorqueProtectionPolicy,
) {
  return {
    compiledVehicle,
    body,
    front,
    rear,
    frontRequest,
    rearRequest,
    policy,
    /** The locked engine's inertia left for a split drive's solve to couple (`evaluateEnginePair`), else 0. */
    coupledInertia: 0,
    pitch: { active: false, angle: 0, rate: 0 },
    loads: createSteadyLoads(),
    /** The last split-drive inertia torque solved this substep, where the next solve starts: 0 as a substep begins. */
    inertiaTorque: 0,
    first: createCandidate(),
    second: createCandidate(),
  };
}
export type WheelPairStep = ReturnType<typeof createWheelPairStep>;

/**
 * Begins a substep of `step`'s wheel pair, its body, contacts and requests already the substep's, under `policy` with
 * the locked engine's `coupledInertia`. With one driven wheel that inertia adds exactly to the wheel's own, and nothing
 * is left to couple.
 */
export function beginWheelPair(step: WheelPairStep, policy: TorqueProtectionPolicy, coupledInertia: number): void {
  const { compiledVehicle, body, front, rear, frontRequest, rearRequest } = step;
  // Once per wheel and substep: every later trial reads these requests with solver-chosen torques.
  validateWheelSolveInput(frontRequest);
  validateWheelSolveInput(rearRequest);
  const driven = drivenWheels(compiledVehicle);
  const { frontStation, rearStation } = compiledVehicle;
  frontRequest.inertia = frontStation.wheelInertia + (driven === 'front' ? coupledInertia : 0);
  rearRequest.inertia = rearStation.wheelInertia + (driven === 'rear' ? coupledInertia : 0);
  step.coupledInertia = driven === 'all' ? coupledInertia : 0;
  step.policy = policy;
  step.inertiaTorque = 0;
  observeRoadPitch(body, front, rear, step.pitch);
  readSteadyLoads(compiledVehicle, body, front, rear, step.loads);
}

/** Solves one wheel at `driveTorque`, its pedal brake `pedal` ABS-limited against it; returns the pedal brake it takes. */
function solveWheel(
  request: WheelSolveInput,
  driveTorque: number,
  pedal: number,
  abs: boolean,
  out: PairCandidate['value']['frontWheel'],
  scratch: TireForceScratch,
): number {
  const brake = pedalBrake(request, driveTorque, pedal, abs, scratch);
  solveWheelOmega(request, driveTorque, brake + request.handbrakeTorque, out, scratch);
  return brake;
}

/** The pair at the delivered total `drive` with the pedal brakes scaled by `brakeScale`. */
function evaluatePair(step: WheelPairStep, drive: number, brakeScale: number, candidate: PairCandidate) {
  const { compiledVehicle, body, front, rear, frontRequest, rearRequest, loads, policy } = step;
  const { value, wrench, tire } = candidate;
  const { frontWheel, rearWheel } = value;
  const f = compiledVehicle.frontDriveTorqueFraction,
    abs = policy.wheelSlip.brake;
  value.frontBrake = solveWheel(frontRequest, drive * f, frontRequest.brakeTorque * brakeScale, abs, frontWheel, tire);
  value.rearBrake = solveWheel(
    rearRequest,
    drive * (1 - f),
    rearRequest.brakeTorque * brakeScale,
    abs,
    rearWheel,
    tire,
  );
  evaluateVehicleWrench(compiledVehicle, body, front, rear, loads, frontWheel, rearWheel, wrench);
  return value;
}

/**
 * The wheel pair driven by an engine term: the engine's own torque at the wheels, `engineTorque * G *
 * drivelineEfficiency`. A locked engine turns at G times the drive-split wheel speed, so its inertia reflected through
 * the ratio, `coupledInertia = engineInertia * G^2` (0 unlocked), joins the pair through the fixed split without loss:
 * the delivered drive is the engine term less `coupledInertia * (f*omegaDotF + (1-f)*omegaDotR)`, solved in the same
 * implicit step. With one driven wheel, `beginWheelPair` has already added it to that wheel's own. Otherwise the inertia
 * torque x is the root of `x - coupledInertia * (f*omegaDotF + (1-f)*omegaDotR)` at delivered drive
 * `engineTorque - x`, which increases with slope at least 1; solveIncreasingRoot finds it to the tolerance from the
 * last root solved in the substep, each trial running the unchanged wheel solves.
 */
function evaluateEnginePair(step: WheelPairStep, engineTorque: number, brakeScale: number, candidate: PairCandidate) {
  const atInertiaTorque = (inertiaTorque: number) =>
    evaluatePair(step, engineTorque - inertiaTorque, brakeScale, candidate);
  if (step.coupledInertia === 0) return atInertiaTorque(0);
  let evaluated = NaN;
  const residual = (inertiaTorque: number) => {
    evaluated = inertiaTorque;
    return inertiaTorque - coupledInertiaTorque(step, atInertiaTorque(inertiaTorque));
  };
  const root = solveIncreasingRoot(residual, step.inertiaTorque, COUPLED_INERTIA_TORQUE_TOLERANCE);
  step.inertiaTorque = root;
  return evaluated === root ? candidate.value : atInertiaTorque(root);
}

/**
 * The root of a residual that increases with slope at least 1, to within `tolerance`: the residual at the guess `x0`
 * brackets the root between `x0` and `x0 - r(x0)`, and Illinois regula falsi narrows the bracket, bisecting whenever
 * its secant point leaves it. A residual within the tolerance of zero puts its point within the tolerance of the root. A
 * bracket no number lies inside is as narrow as numbers get and ends the search, whatever the tolerance: every trial
 * takes a number from the bracket, so the search ends for any residual.
 */
function solveIncreasingRoot(residual: (x: number) => number, x0: number, tolerance: number): number {
  const r0 = residual(x0);
  if (!(Math.abs(r0) > tolerance)) return x0;
  const x1 = x0 - r0,
    r1 = residual(x1);
  if (!(Math.abs(r1) > tolerance)) return x1;
  let low = Math.min(x0, x1),
    high = Math.max(x0, x1),
    rLow = x0 < x1 ? r0 : r1,
    rHigh = x0 < x1 ? r1 : r0,
    lastReplaced = 0;
  while (high - low > tolerance) {
    let x = (low * rHigh - high * rLow) / (rHigh - rLow);
    if (!(x > low && x < high)) x = (low + high) * 0.5;
    if (!(x > low && x < high)) return x;
    const r = residual(x);
    if (!(Math.abs(r) > tolerance)) return x;
    // Illinois: when the same end is replaced twice in a row, the kept end's residual is halved, so the secant passes it.
    if (r < 0) {
      low = x;
      rLow = r;
      if (lastReplaced === -1) rHigh *= 0.5;
      lastReplaced = -1;
    } else {
      high = x;
      rHigh = r;
      if (lastReplaced === 1) rLow *= 0.5;
      lastReplaced = 1;
    }
  }
  return (low + high) * 0.5;
}

/** The reflected engine inertia's torque at the wheels for a solved pair: `coupledInertia` times the split's omegaDot. */
function coupledInertiaTorque({ compiledVehicle, coupledInertia }: WheelPairStep, pair: ProtectedWheelPair): number {
  const f = compiledVehicle.frontDriveTorqueFraction;
  return coupledInertia * (pair.frontWheel.omegaDot * f + pair.rearWheel.omegaDot * (1 - f));
}

/**
 * The engine term that delivers a total drive torque: the drive plus the coupled inertia's torque of the pair it
 * drives. Monotone in the drive, so it maps a drive bound to an engine-term bound; the identity when unlocked.
 */
function engineTorqueForDrive(step: WheelPairStep, drive: number): number {
  if (step.coupledInertia === 0 || !Number.isFinite(drive)) return drive;
  return drive + coupledInertiaTorque(step, evaluatePair(step, drive, 1, step.first));
}

/**
 * Bounds on the engine term (the engine's own torque at the wheels) of a substep `beginWheelPair` began, computed from
 * the tires before the powertrain chooses its opening. Each driven station's bound on the delivered
 * total drive is divided by its fixed drive fraction and the tighter station bounds the total. TCS gives the upper
 * bound and MSR the lower bound (engine braking). The nose-up side of pitch protection bisects positive delivered
 * drive, brake fixed, until the pitch barrier holds; the requested engine term's delivered drive caps that search.
 * Each delivered-drive bound becomes the engine term that delivers it with the locked engine's `coupledInertia`
 * (see evaluateEnginePair). The bounds only limit the effective opening; drive torque is never
 * trimmed after the powertrain.
 */
export function solveDriveTorqueBounds(
  step: WheelPairStep,
  requestedDriveTorque: number,
  out: DriveTorqueBounds,
): DriveTorqueBounds {
  const { compiledVehicle, frontRequest, rearRequest, policy, first } = step;
  const { drive, brake: abs } = policy.wheelSlip;
  const front = compiledVehicle.frontDriveTorqueFraction,
    rear = 1 - front;
  let lower = -Infinity,
    upper = Infinity;
  if (drive && front > 0) {
    lower = msrDriveTorqueBound(frontRequest, abs, first.tire) / front;
    upper = tcsDriveTorqueBound(frontRequest, abs, first.tire) / front;
  }
  if (drive && rear > 0) {
    lower = Math.max(lower, msrDriveTorqueBound(rearRequest, abs, first.tire) / rear);
    upper = Math.min(upper, tcsDriveTorqueBound(rearRequest, abs, first.tire) / rear);
  }
  out.lower = engineTorqueForDrive(step, lower);
  out.upper = pitchedDriveTorqueBound(step, requestedDriveTorque, engineTorqueForDrive(step, upper));
  return out;
}

/** The engine-term bound `upper`, lowered where the requested engine term would lift the nose past the pitch barrier. */
function pitchedDriveTorqueBound(step: WheelPairStep, requestedDriveTorque: number, upper: number): number {
  const requested = Math.min(requestedDriveTorque, upper);
  if (!(requested > 0) || !step.pitch.active) return upper;
  const safe = (value: ProtectedWheelPair) => pitchMargin(step, value, 1) >= 0;
  const requestedPair = evaluateEnginePair(step, requested, 1, step.first);
  if (safe(requestedPair)) return upper;
  let unsafe = requested - coupledInertiaTorque(step, requestedPair);
  const closedPair = evaluateEnginePair(step, 0, 1, step.first);
  if (!safe(closedPair)) return 0;
  let lower = 0 - coupledInertiaTorque(step, closedPair);
  for (let i = 0; i < PITCH_BISECTION_ITERATIONS; i++) {
    const drive = (lower + unsafe) * 0.5;
    if (safe(evaluatePair(step, drive, 1, step.first))) lower = drive;
    else unsafe = drive;
  }
  return engineTorqueForDrive(step, lower);
}

/**
 * One wheel-pair solve of a substep with the powertrain's engine term delivered as requested, the locked engine's
 * inertia included. ABS limits each brake; the nose-down side of pitch protection bisects one brake scale
 * until the pitch barrier holds. Every trial uses the unchanged solve and wrench.
 */
export function solveProtectedWheelPair(step: WheelPairStep, engineTorque: number): ProtectedWheelPair {
  // The requests were checked as the substep began; only the powertrain's engine term is new.
  if (!Number.isFinite(engineTorque)) throw new RangeError('drive torque must be finite');
  const { frontRequest, rearRequest, pitch } = step;
  let accepted = step.first,
    trial = step.second;
  const safe = (brakeScale: number, candidate: PairCandidate) =>
    pitchMargin(step, evaluateEnginePair(step, engineTorque, brakeScale, candidate), -1) >= 0;
  if (!(frontRequest.brakeTorque + rearRequest.brakeTorque > 0) || !pitch.active)
    return evaluateEnginePair(step, engineTorque, 1, accepted);
  if (safe(1, accepted) || !safe(0, accepted)) return accepted.value;
  let lower = 0,
    upper = 1;
  for (let i = 0; i < PITCH_BISECTION_ITERATIONS; i++) {
    const scale = (lower + upper) * 0.5;
    if (safe(scale, trial)) {
      lower = scale;
      [accepted, trial] = [trial, accepted];
    } else upper = scale;
  }
  return accepted.value;
}
