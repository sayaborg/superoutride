import { clamp, wrapAngle } from '../core/math.js';
import { openingForDriveTorque } from '../vehicle/physics/automatic-powertrain.js';
import { effectiveTireLoad } from '../vehicle/physics/tire-friction-calibration.js';
import type { VehicleDrivingRead } from '../vehicle/physics/vehicle-contract.js';
import { rollingDrivenWheelOmega } from '../vehicle/physics/vehicle-definitions.js';
import type { VehicleModel } from '../vehicle/physics/vehicle-model.js';
import type { TireObservation } from '../vehicle/physics/vehicle-tire-observation.js';
import { createSteeringRule } from '../vehicle/steering-rule.js';

const DEGREE = Math.PI / 180;

/**
 * The drift style's values ([Content and gameplay](../../docs/content-and-gameplay.md#drivers)), apart from
 * `PLANNED_DRIVER`'s, whose plan and path following it shares. `version` identifies these values and the drift law that
 * reads them; it rises with any change that alters a drift driver's input for the same state and observations
 * ([Calibration](../../docs/calibration.md)).
 */
export const DRIFT_DRIVER = Object.freeze({
  version: 7,
  /**
   * The drift style's steering rule: the front reference, full input reaching 95 % of the front tire's lateral bound,
   * so no input aligns the front wheels with their own travel and the input is the front tire's share of its bound.
   */
  steering: createSteeringRule('front', 0.95),
  /**
   * The drift style's wheel slip protection, its rule's: ABS keeps the brakes from locking the wheels; TCS and MSR
   * stay off, since they would keep the driven wheels from spinning.
   */
  wheelSlip: Object.freeze({ drive: false, brake: true }),
  /** Seconds of speed, at least the metres: how far ahead the driver reads the corner at hand. */
  lookSeconds: 0.35,
  lookMetres: 4,
  /** Seconds of speed, at least the metres: how far ahead it looks for a corner the other way. */
  switchSeconds: 0.7,
  switchMetres: 6,
  /** Seconds of speed plus the metres: how far ahead it reads the plan's least speed. */
  planSeconds: 1.2,
  planMetres: 10,
  /**
   * The lateral acceleration a drift is planned at over the tires' sliding force's: it comes into its corner faster
   * than a steady drift there holds, so the rear steps out on entry and the angle scrubs the speed.
   */
  entryOver: 1.15,
  /** Seconds of speed, at least `lookMetres`: how far ahead a drift reads the corner it opens on. */
  entrySeconds: 1,
  /** A drift starts within `enterOver` of the speeds at hand, or once already sliding `startAngle`. */
  enterOver: 1.08,
  startAngle: 12 * DEGREE,
  /** A drift opens with the handbrake for at most `pullSeconds`, until the angle reaches `startAngle`. */
  pullSeconds: 0.5,
  /** A drift whose angle stays below `giveUpAngle` after `giveUpSeconds` is given up until its corner ends. */
  giveUpSeconds: 1.2,
  giveUpAngle: 6 * DEGREE,
  /** m/s: no drift runs faster (130 km/h). */
  mostSpeed: 45,
  /** The steady drift a gear's top speed gives with its driven wheels spinning at its band, on a straight. */
  bandAngle: 40 * DEGREE,
  /** With no drive to the rear, the handbrake is pulled while the angle is this far short of the asked one. */
  handbrakeSlack: 12 * DEGREE,
  /** The asked angle's bounds; it moves at most `mostAngle` in `angleSeconds`. */
  leastAngle: 8 * DEGREE,
  mostAngle: 50 * DEGREE,
  angleSeconds: 0.35,
  /** The throttle's feedback on the angle: gain per radian, damping (s), integral gain (1/s) and bound. */
  throttleGain: 1.6,
  throttleDamping: 0.35,
  throttleIntegral: 2.5,
  throttleIntegralBound: 0.6,
  /** Faster than `capOver` of the plan's speed the throttle is capped at `cappedThrottle` and the brake scrubs. */
  capOver: 1.12,
  cappedThrottle: 0.3,
  scrubGain: 3,
  scrubBrake: 0.5,
  scrubSlack: 5 * DEGREE,
  /** The front tire's least share: its most countersteer. */
  counterShare: 0.3,
  /** The steering's integral gain (1/s) and bound on the front share. */
  lateralIntegral: 0.4,
  lateralIntegralBound: 0.5,
  /** Seconds: the steering's damping of the angle's rate. */
  steeringDamping: 0.25,
  /** Over-rotation beyond the asked angle and its slack is taken back at this gain per radian. */
  overSlack: 8 * DEGREE,
  overGain: 3,
  /** Seconds: the measured lateral acceleration is smoothed over this. */
  lateralSeconds: 0.05,
  /** Its own spin control: rear wheel slip beyond `slipLimit` lowers the throttle's cap at `slipRate` per second. */
  slipLimit: 0.12,
  slipRate: 4,
  /** m/s: the least speed a wheel's slip is read against. */
  slipSpeed: 3,
  /** The throttle's least cap. */
  leastCap: 0.05,
  /** Seconds: grip driving damps the sideslip's rate by this. */
  gripDamping: 0.2,
});

/**
 * One gear a drift runs in: its number (from 1), the speed its driven wheels roll at midway between the engine's peak
 * power and its redline, which sets the angle a drift asks (`band`), and the speeds it drifts between (m/s): above
 * `low`, the lower gear's wheels rolling at the engine's peak torque (0 for first gear), up to `top`, its own wheels
 * rolling at the engine's peak torque, so that its spinning wheels have the engine speed from there to the band.
 */
export interface DriftGear {
  readonly gear: number;
  readonly band: number;
  readonly low: number;
  readonly top: number;
}

/**
 * A drift driver's values from its vehicle's model: its rear tire's sliding ratio, which its plan drifts the corners
 * on; the gears a drift runs in, those whose range `mostSpeed` leaves, lowest first (the handbrake starts a drift where the drive alone does not
 * spin the rear wheels loose); the engine speeds between which its
 * throttle closes, so that the spinning driven wheels keep the engine off the fuel cut, open to the redline and closed
 * where the cut clears; its rear axle's distance behind the centre of mass; and, on unit grip, the least lateral force
 * a steady drift holds (N): the rear tire's sliding force at its static load less the front tire's bound at its static
 * load times the most countersteer, so that a corner of curvature `k` drifts no slower than
 * `sqrt(leastLateral / (mass * k))`.
 */
export interface DriftDriving {
  readonly slidingRatio: number;
  /** Whether the engine drives the rear wheels at all. */
  readonly rearDriven: boolean;
  readonly gears: readonly DriftGear[];
  /** rpm */
  readonly redline: number;
  readonly closed: number;
  /** m */
  readonly rearAxle: number;
  /** N */
  readonly leastLateral: number;
  /** kg */
  readonly mass: number;
}

export function compileDriftDriving(model: VehicleModel): DriftDriving {
  const { compiledVehicle, tires } = model;
  const { powertrain, frontStation, rearStation } = compiledVehicle;
  const rearPeak = tires.rear.grip * rearStation.suspension.staticLoad;
  const rollingOmega = rollingDrivenWheelOmega(compiledVehicle, 1, 1);
  // The driven wheels' rolling speed through a gear's ratio at an engine speed (rpm), as the automatic reads it.
  const rolling = (ratio: number, rpm: number) =>
    (rpm * 2 * Math.PI) / 60 / (ratio * powertrain.finalDriveRatio) / rollingOmega;
  const bandRpm = (powertrain.peakPowerRpm + powertrain.redlineRpm) / 2;
  const topRpm = bandRpm * Math.cos(DRIFT_DRIVER.bandAngle);
  const gears = powertrain.gearRatios.map((ratio, index) =>
    Object.freeze({
      gear: index + 1,
      band: rolling(ratio, bandRpm),
      low: index === 0 ? 0 : rolling(powertrain.gearRatios[index - 1]!, topRpm),
      top: Math.min(rolling(ratio, topRpm), DRIFT_DRIVER.mostSpeed),
    }),
  );
  return Object.freeze({
    slidingRatio: tires.rear.slidingRatio,
    gears: Object.freeze(gears.filter((g) => g.low < g.top)),
    redline: powertrain.redlineRpm,
    closed: powertrain.redlineRpm * model.powertrain.fuelCutClearRedlineRatio,
    rearAxle: compiledVehicle.rearAxle,
    leastLateral: Math.max(
      0,
      tires.rear.slidingRatio * rearPeak -
        DRIFT_DRIVER.counterShare *
          DRIFT_DRIVER.steering.utilization *
          tires.front.grip *
          frontStation.suspension.staticLoad,
    ),
    mass: compiledVehicle.mass,
    rearDriven: compiledVehicle.frontDriveTorqueFraction < 1,
  });
}

/**
 * The least speed (m/s) at which `drift`'s vehicle holds a steady drift on curvature `curvature` (1/m) over a surface
 * of `grip`: its least lateral force over its mass and the curvature; Infinity on a straight.
 */
export function leastDriftSpeed(drift: DriftDriving, curvature: number, grip: number): number {
  const k = Math.abs(curvature);
  return k === 0 ? Infinity : Math.sqrt((drift.leastLateral * grip) / (drift.mass * k));
}

/**
 * The fastest drift no faster than `speed`: the speed and the gear it runs in, the highest gear that drifts at or below
 * `speed`; null where none does.
 */
export function driftAtMost(drift: DriftDriving, speed: number): { speed: number; gear: number } | null {
  for (let i = drift.gears.length - 1; i >= 0; i--) {
    const gear = drift.gears[i]!;
    const v = Math.min(speed, gear.top);
    if (v > gear.low) return { speed: v, gear: gear.gear };
  }
  return null;
}

/**
 * The parts of a driver's plan the drift law reads: its segments' path distances, cells and curvatures, its cells'
 * drift speeds squared, its constrained speeds squared, the gear it drifts each segment in (0 where it grips), its speed
 * now (`plan.target`), and the path following its steering asks (`steer`).
 */
export interface DriftPlanRead {
  readonly count: number;
  readonly distances: Float64Array;
  readonly segmentCells: Int32Array;
  readonly curvatures: Float64Array;
  readonly cornering: { readonly drifts: Float64Array };
  readonly constrained: Float64Array;
  readonly driftGears: Uint8Array;
  readonly plan: { readonly target: number };
  readonly steer: DriftSteer;
}

/**
 * What the planned driver's steering asks this step: the path's lateral acceleration (m/s², positive to the right) and
 * the grip of the surface under the vehicle.
 */
export interface DriftSteer {
  lateral: number;
  grip: number;
}

/**
 * One vehicle's drift state: the corner it drifts (`side`, the sign of its curvature; 0 while it grips) and the gear it
 * holds there, the corner
 * side it gave up, whether it is leaving, the asked angle, the controllers' memory and the previous step's
 * observations. Its driver's workspace holds it.
 */
export function createDriftState() {
  return {
    side: 0,
    gear: 0,
    givenUp: 0,
    leaving: false,
    seconds: 0,
    asked: 0,
    throttleIntegral: 0,
    lateralIntegral: 0,
    travel: NaN,
    sideslip: NaN,
    toward: NaN,
    lateral: 0,
    throttleCap: 1,
  };
}
export type DriftState = ReturnType<typeof createDriftState>;

/** Forget the drift state: the vehicle is driven on afresh. */
export function resetDriftState(state: DriftState): void {
  state.side = 0;
  state.gear = 0;
  state.givenUp = 0;
  state.leaving = false;
  state.seconds = 0;
  state.asked = 0;
  state.throttleIntegral = 0;
  state.lateralIntegral = 0;
  state.travel = NaN;
  state.sideslip = NaN;
  state.toward = NaN;
  state.lateral = 0;
  state.throttleCap = 1;
}

/**
 * The sideslip (rad) of a steady drift at `speed` on curvature `curvature` whose driven wheels roll at `wheels` (m/s):
 * the rear tire's sliding force then lies across the travel, so the speed holds, where
 * `wheels = speed*(1/cos b + rearAxle*k*tan b)`; 0 where the wheels roll no faster than the vehicle.
 */
function steadyAngle(drift: DriftDriving, speed: number, curvature: number, wheels: number) {
  const r = wheels / speed,
    t = drift.rearAxle * Math.abs(curvature);
  const n = Math.hypot(r, t);
  return n <= 1 ? 0 : Math.max(0, Math.acos(1 / n) - Math.atan2(t, r));
}

/** The plan's segment holding the station `ahead` metres along the path. */
function segmentAhead(plan: DriftPlanRead, ahead: number) {
  let j = 1;
  while (j < plan.count && plan.distances[j]! < ahead) j++;
  return j;
}

/** The strongest signed curvature the plan drifts within `reach` metres, of sign `sign` when it is not 0; else 0. */
function strongestAhead(plan: DriftPlanRead, reach: number, sign = 0) {
  let best = 0;
  for (let j = 1; j < plan.count && plan.distances[j - 1]! <= reach; j++) {
    if (plan.driftGears[j] === 0) continue;
    const k = plan.curvatures[plan.segmentCells[j]!]!;
    if (sign !== 0 && Math.sign(k) !== sign) continue;
    if (Math.abs(k) > Math.abs(best)) best = k;
  }
  return best;
}

/** The drift speed (m/s) of the tightest segment of sign `sign` the plan drifts within `reach` metres; Infinity where none. */
function tightestDrift(plan: DriftPlanRead, reach: number, sign: number) {
  let best = 0,
    drift = Infinity;
  for (let j = 1; j < plan.count && plan.distances[j - 1]! <= reach; j++) {
    const i = plan.segmentCells[j]!;
    const k = plan.curvatures[i]!;
    if (plan.driftGears[j] === 0 || Math.sign(k) !== sign) continue;
    if (Math.abs(k) > Math.abs(best)) {
      best = k;
      drift = Math.sqrt(plan.cornering.drifts[i]!);
    }
  }
  return drift;
}

/** The gear the plan drifts the strongest corner of sign `sign` within `reach` metres in; 0 where none. */
function gearAhead(plan: DriftPlanRead, reach: number, sign: number) {
  let best = 0,
    gear = 0;
  for (let j = 1; j < plan.count && plan.distances[j - 1]! <= reach; j++) {
    const k = plan.curvatures[plan.segmentCells[j]!]!;
    if (plan.driftGears[j] === 0 || Math.sign(k) !== sign) continue;
    if (Math.abs(k) > Math.abs(best)) {
      best = k;
      gear = plan.driftGears[j]!;
    }
  }
  return gear;
}

/**
 * The plan's least speed within `reach` metres (behind the vehicle ahead when one constrains it), and the signed
 * curvature there where the plan drifts it, else 0.
 */
function leastAhead(plan: DriftPlanRead, reach: number, out: { speed: number; curvature: number }) {
  let least = Infinity,
    at = 0;
  for (let j = 0; j < plan.count && plan.distances[j]! <= reach; j++)
    if (plan.constrained[j]! < least) {
      least = plan.constrained[j]!;
      at = j;
    }
  out.speed = Math.sqrt(Math.max(0, least === Infinity ? 0 : least));
  const j = Math.max(1, at);
  out.curvature = plan.count === 0 || plan.driftGears[j] === 0 ? 0 : plan.curvatures[plan.segmentCells[j]!]!;
  return out;
}

/** A tire's longitudinal slip from its observation: positive spinning, negative locking; 0 unloaded. */
function slipOf(tire: TireObservation) {
  return tire.load > 0
    ? (tire.wheelSpeed - tire.longitudinalVelocity) /
        Math.max(DRIFT_DRIVER.slipSpeed, Math.abs(tire.longitudinalVelocity))
    : 0;
}

const least = { speed: 0, curvature: 0 };
const pedals = { opening: 0, wheelTorquePerOpening: 0 };

/**
 * The drift style's input over the grip input `input` (the planned driver's, written in place) for `model`'s vehicle,
 * travelling in the direction `travel` (rad). Where the plan drifts a corner it drifts it in the gear the plan gives
 * it, holding that gear: the throttle holds the angle a steady drift there asks and the steering the path; elsewhere it
 * drives the grip input under its own spin control, the automatic shifting.
 */
export function driftDrivingInput(
  model: VehicleModel,
  drift: DriftDriving,
  car: VehicleDrivingRead,
  plan: DriftPlanRead,
  state: DriftState,
  travel: number,
  input: {
    steering: number;
    throttle: number | boolean;
    brake: number | boolean;
    holdGear: boolean;
    handbrake: boolean;
  },
): void {
  const D = DRIFT_DRIVER;
  const { step, tires } = model;
  const speed = Math.hypot(car.longitudinalSpeed, car.lateralSpeed);
  const sideslip = wrapAngle(car.yaw - travel);
  const reach = Math.max(D.lookMetres, speed * D.lookSeconds);
  const near = plan.count === 0 ? 0 : plan.segmentCells[segmentAhead(plan, reach)]!;
  const nearCurvature = plan.count === 0 ? 0 : plan.curvatures[near]!;
  const nearDrift = plan.count === 0 ? 0 : Math.sqrt(plan.cornering.drifts[near]!);
  const { speed: leastSpeed, curvature: leastCurvature } = leastAhead(
    plan,
    speed * D.planSeconds + D.planMetres,
    least,
  );
  const target = plan.plan.target;
  // The first step after a start, a recovery or a takeover has no previous step to take rates from.
  const first = Number.isNaN(state.travel);
  // The measured lateral acceleration: the speed times the travel direction's rate, smoothed.
  const travelRate = first ? 0 : wrapAngle(travel - state.travel) / step;
  state.travel = travel;
  state.lateral += (speed * travelRate - state.lateral) * Math.min(1, step / D.lateralSeconds);
  // The driver's own spin control: the throttle's cap falls while the rear wheels spin past the limit.
  const spin = slipOf(car.tires.rear);
  if (!first)
    state.throttleCap = clamp(
      state.throttleCap + (spin > D.slipLimit ? -D.slipRate : D.slipRate / 2) * step,
      D.leastCap,
      1,
    );
  const sideslipRate = Number.isNaN(state.sideslip) ? 0 : wrapAngle(sideslip - state.sideslip) / step;
  state.sideslip = sideslip;
  const approach = speed * D.planSeconds + D.planMetres;
  const grip = () => {
    // While it grips the steering damps the sideslip's rate.
    input.steering = clamp(input.steering - D.gripDamping * sideslipRate, -1, 1);
    // It lifts while it slides past `startAngle` either way, so a slide it does not drift dies away.
    const lift = clamp(2 - Math.abs(sideslip) / D.startAngle, 0, 1);
    input.throttle = Math.min(+input.throttle, state.throttleCap, lift);
    input.brake = Math.min(+input.brake, lift);
    // Before a drifted corner the gear it drifts in, once reached, is held through the braking, below the redline.
    input.holdGear =
      car.powertrain.engineRpm < drift.redline &&
      car.powertrain.gear === gearAhead(plan, approach, Math.sign(strongestAhead(plan, approach)));
    input.handbrake = false;
  };
  const enter = (side: number, gear: number) => {
    state.side = side;
    state.gear = gear;
    state.seconds = 0;
    state.throttleIntegral = 0;
    state.lateralIntegral = 0;
    state.toward = NaN;
    state.asked = Math.max(0, side * sideslip);
    state.leaving = false;
  };
  // In flight, or with either axle unloaded, the grip input holds.
  if (car.tires.front.load === 0 || car.tires.rear.load === 0) return grip();
  // A given-up corner stays given up until it ends.
  if (state.givenUp !== 0 && strongestAhead(plan, reach, state.givenUp) === 0) state.givenUp = 0;
  if (state.side === 0) {
    // A drift starts in the gear the plan drifts the corner `entrySeconds` ahead in, once the automatic has selected it,
    // not while sliding the other way, where the speed reaches the drift's at that corner's tightest, so that the rear
    // tire nears its sliding force; or once the vehicle already slides its way.
    const entry = Math.max(D.lookMetres, speed * D.entrySeconds);
    const k = strongestAhead(plan, entry);
    const side = Math.sign(k);
    const gear = gearAhead(plan, entry, side);
    if (
      k !== 0 &&
      side !== state.givenUp &&
      car.tires.rear.load > 0 &&
      car.powertrain.gear === gear &&
      side * sideslip > -D.startAngle &&
      (speed * D.enterOver >= tightestDrift(plan, entry, side) || side * sideslip > D.startAngle)
    )
      enter(side, gear);
    else return grip();
  }
  // A corner the other way close ahead: swing across when its speed allows, else straighten for the brakes.
  if (strongestAhead(plan, Math.max(D.switchMetres, speed * D.switchSeconds), -state.side) !== 0) {
    if (speed <= leastSpeed * D.enterOver) enter(-state.side, state.gear);
    else state.leaving = true;
  }
  const side = state.side;
  state.seconds += step;
  const toward = side * sideslip;
  const towardRate = Number.isNaN(state.toward) ? 0 : (toward - state.toward) / step;
  state.toward = toward;
  // Leave when the corner ends ahead, or when the slowest point ahead lies past it (brake in a straight line).
  if (strongestAhead(plan, reach, side) === 0) state.leaving = true;
  if (leastSpeed < speed / D.capOver && side * leastCurvature <= 0) state.leaving = true;
  // A corner whose angle does not build is given up: grip until it ends.
  if (!state.leaving && state.seconds > D.giveUpSeconds && toward < D.giveUpAngle) {
    state.givenUp = side;
    state.side = 0;
    return grip();
  }
  if (state.leaving && toward < D.leastAngle) {
    state.side = 0;
    return grip();
  }
  // The asked angle: a steady drift's at the speed at hand, its driven wheels rolling at its gear's band.
  const band = drift.gears.find((g) => g.gear === state.gear)?.band ?? 0;
  const goal = state.leaving
    ? 0
    : clamp(
        steadyAngle(drift, Math.max(Math.min(speed, nearDrift), 1), nearCurvature, band),
        D.leastAngle,
        D.mostAngle,
      );
  const rate = (D.mostAngle / D.angleSeconds) * step;
  state.asked += clamp(goal - state.asked, -rate, rate);
  // The throttle holds the angle: from the opening that drives the steady drift's rear tire, its sliding force's part
  // along the body at the asked angle, with feedback on the angle's error.
  const error = state.asked - toward;
  const { compiledVehicle } = model;
  const rear = compiledVehicle.rearStation;
  const sliding =
    drift.slidingRatio *
    tires.rear.grip *
    plan.steer.grip *
    effectiveTireLoad(model.tireLoadSensitivity, car.tires.rear.load, rear.suspension.staticLoad) *
    Math.sin(state.asked);
  const steady = clamp(
    openingForDriveTorque(
      compiledVehicle.powertrain,
      model.powertrain,
      car.powertrain,
      sliding * rear.rollingRadius,
      pedals,
    ).opening,
    0,
    1,
  );
  const unbounded = steady + D.throttleGain * error - D.throttleDamping * towardRate + state.throttleIntegral;
  let throttle = clamp(unbounded, 0, 1);
  let brake = 0;
  // While the angle builds, within the scrub's speed or under the handbrake, the throttle alone acts, full.
  // It opens with the handbrake, the clutch open and the engine revving, however fast it comes in: the braked rear
  // wheels let the rear step out and scrub the speed, then the clutch's bite and the throttle hold it.
  const kicking = !state.leaving && toward < D.startAngle;
  const pull = kicking && state.seconds < D.pullSeconds;
  const initiating = kicking && (pull || speed <= target * D.capOver);
  if (initiating) throttle = 1;
  if (!initiating && speed > target * D.capOver) {
    // Too fast for the plan here: scrub with the angle, and brake while the angle allows.
    throttle = Math.min(throttle, D.cappedThrottle);
    if (toward < state.asked + D.scrubSlack) {
      brake = clamp(D.scrubGain * (speed / target - 1), 0, D.scrubBrake);
      if (brake > 0.02) {
        throttle = 0;
        state.throttleIntegral = Math.min(state.throttleIntegral, 0);
      }
    }
  }
  // The spinning wheels keep the engine off the fuel cut: open to the redline, closed where the cut clears.
  throttle = Math.min(
    throttle,
    clamp((drift.closed - car.powertrain.engineRpm) / (drift.closed - drift.redline), 0, 1),
  );
  // The integral follows the angle's error only while the throttle acts on it unbounded.
  if (!initiating && !(error > 0 && throttle < unbounded) && !(error < 0 && throttle > unbounded))
    state.throttleIntegral = clamp(
      state.throttleIntegral + D.throttleIntegral * error * step,
      -D.throttleIntegralBound,
      D.throttleIntegralBound,
    );
  // The steering keeps the path: the steady drift's front share, its tire's sliding ratio of its bound over the rule's
  // utilization, closing the error between the lateral acceleration the path asks and the measured one through the
  // front tire's authority, its lateral force per unit input over the mass.
  const front = compiledVehicle.frontStation;
  const authority =
    (D.steering.utilization *
      tires.front.grip *
      plan.steer.grip *
      effectiveTireLoad(model.tireLoadSensitivity, car.tires.front.load, front.suspension.staticLoad)) /
    compiledVehicle.mass;
  const lateralError = (side * (plan.steer.lateral - state.lateral)) / authority;
  state.lateralIntegral = clamp(
    state.lateralIntegral + D.lateralIntegral * lateralError * step,
    -D.lateralIntegralBound,
    D.lateralIntegralBound,
  );
  // Past the asked angle the front adds no more than the steady drift's share: the angle, not the front, tightens the line.
  const steadyShare = drift.slidingRatio / D.steering.utilization;
  const share = clamp(
    steadyShare + lateralError + state.lateralIntegral,
    -D.counterShare,
    toward > state.asked ? Math.min(1, steadyShare) : 1,
  );
  // Over-rotation: front force into the turn adds yaw, so it is taken back beyond the asked angle and a slack.
  const over = Math.max(0, toward - state.asked - D.overSlack);
  input.steering = clamp(side * (share - D.steeringDamping * towardRate - D.overGain * over), -1, 1);
  // Over-rotated beyond the slack, it lifts.
  input.throttle = brake > 0 || over > 0 ? 0 : throttle;
  input.brake = brake;
  input.holdGear = true;
  input.handbrake = pull;
  if (!drift.rearDriven) {
    // With no drive to the rear the handbrake holds the angle: pulled while the angle is short of the asked one, the
    // throttle pulling the front through once released.
    input.handbrake = !state.leaving && brake === 0 && (pull || error > -D.handbrakeSlack);
    input.throttle = brake > 0 || input.handbrake ? (input.handbrake ? 1 : 0) : speed < target ? 1 : 0.3;
  }
}
