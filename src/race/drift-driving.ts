import { clamp, wrapAngle } from '../core/math.js';
import { openingForDriveTorque } from '../vehicle/physics/automatic-powertrain.js';
import {
  brushForce,
  effectiveTireLoad,
  slidingFall,
  tirePeakSlip,
} from '../vehicle/physics/tire-friction-calibration.js';
import type { VehicleDrivingRead } from '../vehicle/physics/vehicle-contract.js';
import { rollingDrivenWheelOmega } from '../vehicle/physics/vehicle-definitions.js';
import type { VehicleModel } from '../vehicle/physics/vehicle-model.js';
import { createSteeringRule } from '../vehicle/steering-rule.js';

const DEGREE = Math.PI / 180;

/**
 * The drift style's values ([Content and gameplay](../../docs/specifications/content-and-gameplay.md#drift-style)),
 * apart from `PLANNED_DRIVER`'s, whose plan and path following it shares. `version` identifies these values and the
 * drift law that reads them; it rises with any change that alters a drift driver's input for the same state and
 * observations ([Calibration](../../docs/specifications/calibration.md)).
 */
export const DRIFT_DRIVER = Object.freeze({
  version: 9,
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
  /**
   * The lateral acceleration a drift is planned at over the tires' sliding force's: it comes into its corner faster
   * than a steady drift there holds, so the rear steps out on entry and the angle scrubs the speed.
   */
  entryOver: 1.15,
  /** m/s: no drift runs faster (130 km/h). */
  mostSpeed: 36,
  /** The steady drift a gear's top speed gives with its driven wheels spinning at its band, on a straight. */
  bandAngle: 40 * DEGREE,
  /** The front tire's least share of its bound in a steady drift: its most countersteer. */
  counterShare: 0.3,
  /** Seconds of its speed: how far ahead the driver reads the corner whose angle it asks. */
  lookSeconds: 0.8,
  /** Seconds of its speed: how far ahead it steers for its way among the others. */
  aimSeconds: 0.4,
  /** Faster than this many times the plan's speed it asks no angle: it slows first. */
  tooFast: 1.25,
  /** rad/s and ratio: the natural frequency and damping with which the turn closes the angle to the asked one. */
  frequency: 3.5,
  damping: 1.4,
  /** The front force's share that turns the vehicle, the rest holding its path, where the two ask different ones. */
  turnShare: 0.3,
  /** Asking no angle, it grips once the angle, `settleSeconds` on at its rate, is within this. */
  gripAngle: 10 * DEGREE,
  settleSeconds: 0.3,
  /**
   * The most the angle's error counts for in the turn; and slipping nothing, the pedal closes from this angle to twice
   * it.
   */
  mostError: 15 * DEGREE,
  /** Gripping, the throttle closes over this much rear wheel slip past the tire's peak: its own spin control. */
  spinSlip: 0.2,
  /** Seconds: the throttle brings the driven wheels to the slip it asks in this. */
  wheelSeconds: 0.05,
  /** m/s: the least forward speed a drift runs at and a wheel's slip is read against. */
  slipSpeed: 3,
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
 * The parts of a driver's plan the drift law reads: its segments 1 to `count`, how far along the path each ends and its
 * curvature, and the gear it drifts each in (0 where it grips); and what the driver asks this step (`steer`).
 */
export interface DriftPlanRead {
  readonly count: number;
  readonly segments: readonly { readonly distance: number; readonly curvature: number }[];
  readonly driftGears: Uint8Array;
  readonly steer: DriftSteer;
}

/**
 * What the planned driver asks this step, from where the vehicle is along its plan now: how far along it that is (m),
 * the plan's speed there (m/s), the direction it travels in (rad), the lateral acceleration its way asks (m/s²,
 * positive to the right) and the grip of the surface under it, the last two as they last were on the ground.
 */
export interface DriftSteer {
  along: number;
  target: number;
  travel: number;
  lateral: number;
  grip: number;
}

/** What a drift driver remembers: its vehicle's sideslip the step before, NaN when it drives on afresh. */
export interface DriftState {
  sideslip: number;
}

/** The input the drift law writes. */
interface DriftInput {
  steering: number;
  throttle: number | boolean;
  brake: number | boolean;
  holdGear: boolean;
  handbrake: boolean;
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

/** The plan's segment `lookSeconds` ahead of the vehicle at `speed`. */
function segmentAhead(plan: DriftPlanRead, speed: number) {
  const ahead = plan.steer.along + speed * DRIFT_DRIVER.lookSeconds;
  let j = 1;
  while (j < plan.count && plan.segments[j]!.distance < ahead) j++;
  return j;
}

/**
 * The angle (rad, positive with the vehicle pointing right of its travel) asked at `speed`: the steady drift of the
 * plan's corner a moment ahead, in the gear the plan drifts it in. None where the plan grips, where the vehicle comes
 * too fast for the plan, and below the least speed a drift holds there.
 */
export function askedAngle(drift: DriftDriving, plan: DriftPlanRead, speed: number) {
  const j = segmentAhead(plan, speed);
  const gear = drift.gears.find((g) => g.gear === plan.driftGears[j]);
  const { curvature } = plan.segments[j]!;
  const { target, grip } = plan.steer;
  if (!gear || speed >= DRIFT_DRIVER.tooFast * target || speed < leastDriftSpeed(drift, curvature, grip)) return 0;
  return Math.sign(curvature) * steadyAngle(drift, speed, curvature, gear.band);
}

const pedals = { opening: 0, wheelTorquePerOpening: 0 };

/**
 * A drift driver's input this step, written over the planned driver's grip input `input`. While it asks an angle, or its
 * vehicle still slides, the two axles' forces decide it (`slide`); else it grips.
 */
export function driftDrivingInput(
  model: VehicleModel,
  drift: DriftDriving,
  car: VehicleDrivingRead,
  plan: DriftPlanRead,
  state: DriftState,
  input: DriftInput,
): void {
  const { gripAngle, settleSeconds, slipSpeed } = DRIFT_DRIVER;
  const speed = Math.hypot(car.longitudinalSpeed, car.lateralSpeed);
  const angle = wrapAngle(car.yaw - plan.steer.travel);
  const rate = Number.isNaN(state.sideslip) ? 0 : wrapAngle(angle - state.sideslip) / model.step;
  state.sideslip = angle;
  const { front, rear } = car.tires;
  const { grip } = plan.steer;
  if (grip > 0 && front.load > 0 && rear.load > 0 && car.longitudinalSpeed >= slipSpeed) {
    const asked = askedAngle(drift, plan, speed);
    if (asked !== 0 || Math.abs(angle + settleSeconds * rate) > gripAngle) {
      slide(model, drift, car, plan.steer, asked, angle, rate, speed, input);
      return;
    }
  }
  // Gripping: it keeps the gear it drifts the corner ahead in, short of the redline; it lifts as the vehicle steps out
  // and as the rear wheels spin.
  const slip =
    rear.load > 0
      ? (rear.wheelSpeed - rear.longitudinalVelocity) / Math.max(slipSpeed, Math.abs(rear.longitudinalVelocity))
      : 0;
  const spin = slip - tirePeakSlip(model.tires.rear, grip);
  input.holdGear =
    car.powertrain.engineRpm < drift.redline && car.powertrain.gear === plan.driftGears[segmentAhead(plan, speed)];
  input.throttle = Math.min(+input.throttle, lift(angle), clamp(1 - spin / DRIFT_DRIVER.spinSlip, 0, 1));
  input.handbrake = false;
}

/** The pedal's part left at sideslip `angle` where the rear wheels are not to slip. */
const lift = (angle: number) => clamp(2 - Math.abs(angle) / DRIFT_DRIVER.mostError, 0, 1);

/**
 * The input that slides the vehicle: the lateral forces of its two axles, `front` and `rear` (N, to its right),
 * hold its path's lateral acceleration, the drive's part counted, and turn it to the asked angle:
 *
 *     mass·lateral = (front + rear)·cos(angle) + drive·sin(angle),   turn = frontAxle·front − rearAxle·rear.
 *
 * The rear comes first. The front takes what it can of the two equations, the rear the rest, and the throttle or, faster
 * than the plan, the handbrake slips the rear wheels until the tire's lateral force has fallen to that. The front then
 * answers the force the rear gives at that slip, both equations by their shares where one front force cannot hold both.
 */
function slide(
  model: VehicleModel,
  drift: DriftDriving,
  car: VehicleDrivingRead,
  { target, lateral: wanted, grip }: DriftSteer,
  asked: number,
  angle: number,
  rate: number,
  speed: number,
  input: DriftInput,
): void {
  const { frequency, damping, mostError, turnShare, slipSpeed, wheelSeconds, steering } = DRIFT_DRIVER;
  const vehicle = model.compiledVehicle;
  const { mass, frontAxle, rearAxle, rearStation, frontStation } = vehicle;
  const bound = (axle: 'front' | 'rear', staticLoad: number) =>
    model.tires[axle].grip * grip * effectiveTireLoad(model.tireLoadSensitivity, car.tires[axle].load, staticLoad);
  const frontBound = bound('front', frontStation.suspension.staticLoad),
    rearBound = bound('rear', rearStation.suspension.staticLoad);
  const most = frontBound + rearBound * drift.slidingRatio;
  const across = clamp(mass * wanted, -most, most);
  const turn =
    vehicle.yawInertia *
    (frequency ** 2 * clamp(asked - angle, -mostError, mostError) - 2 * damping * frequency * rate);
  const frontMost = steering.utilization * frontBound;
  const frontShare = clamp(
    (turn + rearAxle * across * Math.cos(angle)) / (frontAxle + rearAxle),
    -frontMost,
    frontMost,
  );
  const rearWanted = (frontAxle * frontShare - turn) / rearAxle;

  // The rear tire's force over its slip, its sideways part known: the wheels slip as far as brings its lateral force down
  // to the wanted one, at most to spinning at twice the vehicle's speed or locked.
  const forward = Math.max(slipSpeed, car.longitudinalSpeed);
  const sideways = -car.tires.rear.lateralVelocity / forward;
  const peak = tirePeakSlip(model.tires.rear, grip);
  const perSlip = (along: number) => {
    const slip = Math.hypot(along, sideways);
    return (rearBound * brushForce(slip / peak) * slidingFall(slip / peak, drift.slidingRatio)) / Math.max(1e-6, slip);
  };
  const tooMuch = (along: number) => perSlip(along) * Math.abs(sideways) > Math.sign(sideways) * rearWanted;
  let slip = 0;
  // Asking no angle it slips nothing on the brakes, which need the whole tire.
  const slips = asked !== 0 || +input.brake === 0;
  if (slips && tooMuch(0)) {
    let least = 0;
    slip = 1;
    for (let i = 0; i < 20; i++) {
      const middle = (least + slip) / 2;
      if (tooMuch(middle)) least = middle;
      else slip = middle;
    }
  }
  const handbrake = slip > peak && speed > target;
  const drive = perSlip(slip) * slip,
    rear = perSlip(slip) * sideways;
  const forPath = (across - (handbrake ? -drive : drive) * Math.sin(angle)) / Math.cos(angle) - rear,
    forTurn = (turn + rearAxle * rear) / frontAxle;
  const front = clamp((1 - turnShare) * forPath + turnShare * forTurn, -frontMost, frontMost);
  input.steering = front / frontMost;
  input.holdGear = true;
  input.handbrake = handbrake;
  if (!slips) {
    input.brake = Math.min(+input.brake, lift(angle));
    return;
  }
  input.brake = 0;
  // The handbrake opens the clutch: the engine keeps its speed.
  if (handbrake) input.throttle = 1;
  else if (drift.rearDriven) {
    const { rollingRadius, wheelInertia } = rearStation;
    const spinUp = (wheelInertia * (forward * (1 + slip) - car.tires.rear.wheelSpeed)) / rollingRadius / wheelSeconds;
    const { opening } = openingForDriveTorque(
      vehicle.powertrain,
      model.powertrain,
      car.powertrain,
      (drive * rollingRadius + spinUp) / (1 - vehicle.frontDriveTorqueFraction),
      pedals,
    );
    const { closed, redline } = drift;
    input.throttle = clamp(opening, 0, clamp((closed - car.powertrain.engineRpm) / (closed - redline), 0, 1));
  }
}
