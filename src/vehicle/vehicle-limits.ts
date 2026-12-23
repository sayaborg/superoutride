import { sampleEngineTorque } from './physics/automatic-powertrain.js';
import {
  brushSlipAtForce,
  effectiveTireLoad,
  tirePeakSlip,
  type CompiledTireCharacteristics,
} from './physics/tire-friction-calibration.js';
import { VEHICLE_GRAVITY } from './physics/vehicle-state.js';
import type { VehicleModel } from './physics/vehicle-model.js';

/** Bisection steps of a steady speed; the bracket runs to the top gear's fuel-cut speed. */
const STEADY_SPEED_ITERATIONS = 40;
/** How many even steps the speeds below a steady speed are tried in: a count, so that no vehicle's speeds are too many. */
const STEADY_SPEED_SAMPLES = 256;
/** Bisection steps of a longitudinal limit, whose axle loads move with the force itself. */
const LOAD_TRANSFER_ITERATIONS = 12;
/** The part of its largest force by which a longitudinal limit tries whether a little more would be better taken. */
const LOAD_TRANSFER_STEP = 1e-6;

/**
 * A vehicle's limits as a point mass on two axles, per unit mass (m/s²), the one model a planned driver plans with.
 * Each axle's tire forms a friction circle whose radius is the axle's grip `mu` times gravity, the surface grip, the
 * axle's static share of the weight and its effective load factor: its load over its static load, read through the
 * game-wide load sensitivity, `n/(1+r(n-1))`, as the wheel solve reads loads. Both axles share the vehicle's load
 * factor `n`, which the tires' longitudinal force moves between them by its moment at the centre of mass's height.
 * Drive is the best full-throttle wheel force over the gears (a gear whose engine speed would pass redline is not
 * available but the top gear's, up to fuel cut; below the clutch lock the slipping clutch holds the engine at its
 * maximum-torque speed), bounded by the driven axles' circles under the parts of the force the drive split gives them; braking is each axle's brake
 * torque at its rolling radius, bounded by its circle; and each by the force that lifts the axle it unloads. The lesser axle's circle bounds the lateral acceleration, and
 * the tires' lateral slip drags. Drag acts as the mechanics apply it, and the wheels' rotational inertia adds to the
 * mass.
 */
export interface VehicleLimits {
  readonly mass: number;
  /**
   * The vehicle's inertia along its travel per unit mass: 1 plus the wheels' rotational inertia at their rolling radii.
   * A longitudinal force per unit mass accelerates the vehicle by itself over this.
   */
  readonly inertia: number;
  /** 1/m: the driven wheels' force per unit drive torque. */
  readonly forcePerTorque: number;
  /** m/s²: the full brake torques' force over the mass. */
  readonly brake: number;
  /** m/s²: aerodynamic drag at speed `v` over the mass. */
  drag(v: number): number;
  /** m/s²: the best full-throttle wheel force at speed `v` over the mass, before the tires bound it. */
  drive(v: number): number;
  /**
   * m/s²: the lateral limit at utilization `utilization` on `grip` at load factor `n` while the tires' longitudinal force
   * is `longitudinal` (m/s², drive positive): the lesser axle's circle, each axle carrying the lateral in
   * proportion to its static share.
   */
  lateralLimit(utilization: number, grip: number, n: number, longitudinal: number): number;
  /**
   * m/s²: the drive force at speed `v` within the driven axles' circles at `utilization` on `grip` at load factor `n`
   * while they carry lateral acceleration `lateral`, each axle its static share of it, and within `utilization` of the
   * force whose load transfer lifts the front axle off the ground; a force whose load transfer leaves either axle less
   * than that lateral is not available, and where no force leaves it to them, none is.
   */
  driveLimit(v: number, utilization: number, grip: number, n: number, lateral: number): number;
  /** m/s²: the brake force at `utilization` of the brake torques, as `driveLimit`, the axle it lifts being the rear. */
  brakeLimit(utilization: number, grip: number, n: number, lateral: number): number;
  /**
   * m/s²: the drag of the tires' slip when they carry lateral acceleration `lateral` at load factor `n` on `grip`: the
   * lateral times the pure-lateral slip the tire law needs for it.
   */
  corneringDrag(lateral: number, n: number, grip: number): number;
  /**
   * m/s: the fastest steady speed on a path of curvature `curvature` (1/m) at grade angle `grade` (rad) and vertical
   * curvature `vertical` (1/m), on `grip` with rolling resistance `rolling`, at utilization `utilization`: the lateral
   * demand within the lateral limit, and drive enough for drag, grade, rolling and cornering drag within what the
   * circles leave the driven axles. Where the load factor reaches 0 the vehicle leaves the ground, where its tires carry
   * no force: on a straight path any speed holds, on a curved one none does, so over a crest the speed is at most the
   * one at which the load factor falls to 0. It is the fastest speed reached from rest: a torque curve may hold again
   * above a speed it does not hold, which the vehicle does not drive through. The speeds on the way are tried at
   * `STEADY_SPEED_SAMPLES` even steps, so a dip that falls between two of them is not seen.
   */
  steadySpeed(
    curvature: number,
    grade: number,
    vertical: number,
    grip: number,
    rolling: number,
    utilization: number,
  ): number;
  /**
   * m/s: the fastest speed on a path of curvature `curvature` whose lateral demand lies within the lateral limit, as
   * `steadySpeed` without its drive; the top gear's fuel-cut speed on a straight.
   */
  corneringSpeed(
    curvature: number,
    grade: number,
    vertical: number,
    grip: number,
    rolling: number,
    utilization: number,
  ): number;
  /** m/s: the steady speed on a level straight with rolling resistance `rolling`, at full utilization. */
  speedCap(rolling: number): number;
}

export function createVehicleLimits(model: VehicleModel): VehicleLimits {
  const { compiledVehicle: vehicle, tires, tireLoadSensitivity, powertrain: constants } = model;
  const { mass, frontDriveTorqueFraction, powertrain, frontStation, rearStation } = vehicle;
  const wheelbase = vehicle.frontAxle + vehicle.rearAxle;
  // Static weight shares, and each axle's load factor change per unit tire force (m/s²) toward the front.
  const frontShare = vehicle.rearAxle / wheelbase,
    rearShare = vehicle.frontAxle / wheelbase;
  // The suspension pitches with the load moved, which moves the contacts under the centre of mass and moves more load:
  // a pitch compliance amplifies the rigid transfer. It is below the vehicle's tipping ratio, whose arm its springs' own
  // compression lengthens, and so below 1 for every vehicle admitted.
  const compliance =
    ((mass * VEHICLE_GRAVITY * vehicle.desiredCgHeight) / (wheelbase * wheelbase)) *
    (1 / frontStation.suspension.springRate + 1 / rearStation.suspension.springRate);
  const height = vehicle.desiredCgHeight / (1 - compliance);
  const frontTransfer = height / (VEHICLE_GRAVITY * vehicle.rearAxle),
    rearTransfer = height / (VEHICLE_GRAVITY * vehicle.frontAxle);
  const frontBrake = frontStation.maxBrakeTorque / frontStation.rollingRadius / mass,
    rearBrake = rearStation.maxBrakeTorque / rearStation.rollingRadius / mass;
  // The wheel force per unit drive torque at each driven axle, whose sum is also the driven-wheel speed per unit road
  // speed, rolling as the shifts read it; and the parts of the force the axles so take, which are the torque's own only
  // where their radii are alike.
  const frontForce = frontDriveTorqueFraction / frontStation.rollingRadius,
    rearForce = (1 - frontDriveTorqueFraction) / rearStation.rollingRadius;
  const forcePerTorque = frontForce + rearForce;
  const frontDrive = frontForce / forcePerTorque,
    rearDrive = rearForce / forcePerTorque;
  const top = powertrain.gearRatios.length;
  const rpmPerSpeed = (forcePerTorque * powertrain.finalDriveRatio * 60) / (2 * Math.PI);
  const fuelCut = powertrain.redlineRpm * constants.fuelCutEnterRedlineRatio;
  const upper = fuelCut / (rpmPerSpeed * powertrain.gearRatios[top - 1]!);
  // The tire law's effective load at load factor `n`, the load in units of the static load; none at or below zero.
  const friction = (mu: number, n: number) =>
    mu * VEHICLE_GRAVITY * (n > 0 ? effectiveTireLoad(tireLoadSensitivity, n, 1) : 0);
  // Each axle carries the lateral acceleration in proportion to its static share, so its lateral fraction is the
  // lateral over its own circle's radius; what that leaves of it along the road, per unit vehicle mass, while the
  // tires' longitudinal force is `force`. An axle the lateral overloads leaves nothing: -Infinity.
  const remaining = (mu: number, share: number, axleN: number, scale: number, lateral: number) => {
    const radius = friction(mu, axleN);
    const fraction = lateral / (scale * radius);
    return fraction < 1 ? share * scale * radius * Math.sqrt(1 - fraction * fraction) : -Infinity;
  };
  const front = (n: number, force: number, scale: number, lateral: number) =>
    remaining(tires.front.grip, frontShare, n - force * frontTransfer, scale, lateral);
  const rear = (n: number, force: number, scale: number, lateral: number) =>
    remaining(tires.rear.grip, rearShare, n + force * rearTransfer, scale, lateral);

  const drag = (v: number) => (vehicle.quadraticDrag * v * v) / mass;
  const drive = (v: number) => {
    let best = 0;
    for (let gear = 1; gear <= top; gear++) {
      const ratio = powertrain.gearRatios[gear - 1]!;
      const rpm = Math.abs(v) * rpmPerSpeed * ratio;
      if (rpm > (gear === top ? fuelCut : powertrain.redlineRpm)) continue;
      const engine = sampleEngineTorque(powertrain, gear === 1 ? Math.max(rpm, powertrain.peakTorqueRpm) : rpm);
      best = Math.max(best, engine * ratio * powertrain.finalDriveRatio * constants.drivelineEfficiency);
    }
    return (best * forcePerTorque) / mass;
  };
  const lateralLimit = (utilization: number, grip: number, n: number, longitudinal: number) =>
    utilization *
    grip *
    Math.min(
      friction(tires.front.grip, n - longitudinal * frontTransfer),
      friction(tires.rear.grip, n + longitudinal * rearTransfer),
    );
  /*
   * The largest longitudinal force up to `most` within what the axles take of it, `bound(force)`, whose loads it moves
   * itself: by bisection, 0 where none is. What they take of a force beyond it is concave in the force, so the forces
   * they take are one range. That begins at 0, unless `loaded(0)`, what the axle the force loads leaves of its circle,
   * is nothing: the lateral then overloads that axle until enough load has come to it, and a force not taken lies below
   * the range where the axle is overloaded yet or a little more force would be better taken.
   */
  const transferred = (most: number, loaded: (force: number) => number, bound: (force: number) => number) => {
    if (bound(most) >= most) return most;
    const above = loaded(0) < 0;
    const spare = (force: number) => bound(force) - force;
    let low = 0,
      high = most,
      taken = 0;
    for (let i = 0; i < LOAD_TRANSFER_ITERATIONS; i++) {
      const force = (low + high) / 2;
      if (spare(force) >= 0) taken = low = force;
      else if (above && (loaded(force) < 0 || spare(force + most * LOAD_TRANSFER_STEP) > spare(force))) low = force;
      else high = force;
    }
    return taken;
  };
  // The force whose load transfer lifts the axle it unloads by `transfer` off the ground.
  const lifting = (n: number, transfer: number) => Math.max(0, n) / transfer;
  const driveLimit = (v: number, utilization: number, grip: number, n: number, lateral: number) => {
    const scale = utilization * grip;
    return transferred(
      Math.min(drive(v), utilization * lifting(n, frontTransfer)),
      (force) => rear(n, force, scale, lateral),
      // An undriven axle bounds no drive, but leaves none where it cannot carry its lateral.
      (force) => Math.min(front(n, force, scale, lateral) / frontDrive, rear(n, force, scale, lateral) / rearDrive),
    );
  };
  const brakeLimit = (utilization: number, grip: number, n: number, lateral: number) => {
    const scale = utilization * grip;
    return transferred(
      utilization * Math.min(frontBrake + rearBrake, lifting(n, rearTransfer)),
      (force) => front(n, -force, scale, lateral),
      (force) =>
        Math.min(utilization * frontBrake, front(n, -force, scale, lateral)) +
        Math.min(utilization * rearBrake, rear(n, -force, scale, lateral)),
    );
  };
  // An axle's tire's drag: the lateral times the pure-lateral slip at which the tire carries it.
  const axleDrag = (tire: CompiledTireCharacteristics, lateral: number, n: number, grip: number) => {
    const capacity = grip * friction(tire.grip, n);
    if (!(capacity > 0)) return 0;
    const theta = brushSlipAtForce(Math.min(1, Math.abs(lateral) / capacity));
    return Math.abs(lateral) * tirePeakSlip(tire, grip) * theta;
  };
  // Each axle carries its static share of the lateral, so the drag is the axles' drags by those shares; alike axles
  // give the front's drag itself.
  const corneringDrag = (lateral: number, n: number, grip: number) => {
    if (lateral === 0) return 0;
    const front = axleDrag(tires.front, lateral, n, grip);
    return front + rearShare * (axleDrag(tires.rear, lateral, n, grip) - front);
  };
  // The fastest speed on a path of curvature `curvature` whose lateral demand lies within the lateral limit under the
  // longitudinal force a steady speed needs there, and, when `steady`, whose drive covers that force.
  const fastest = (
    curvature: number,
    grade: number,
    vertical: number,
    grip: number,
    rolling: number,
    utilization: number,
    steady: boolean,
  ) => {
    const k = Math.abs(curvature);
    const feasible = (v: number) => {
      const n = Math.cos(grade) + (v * v * vertical) / VEHICLE_GRAVITY;
      // Off the ground the tires carry no force: a straight path holds, a curved one does not.
      if (!(n > 0)) return k === 0;
      const lateral = v * v * k;
      const longitudinal =
        drag(v) + corneringDrag(lateral, n, grip) + VEHICLE_GRAVITY * (Math.sin(grade) + rolling * n);
      if (!(lateral <= lateralLimit(utilization, grip, n, Math.max(0, longitudinal)))) return false;
      return !steady || driveLimit(v, utilization, grip, n, lateral) >= longitudinal;
    };
    if (!steady && k === 0) return upper;
    const bisect = (low: number, high: number) => {
      for (let i = 0; i < STEADY_SPEED_ITERATIONS; i++) {
        const v = (low + high) / 2;
        if (feasible(v)) low = v;
        else high = v;
      }
      return low;
    };
    const held = bisect(0, upper);
    // Lateral demand only grows with speed; the drive may fall short below a speed it holds, at a gear's end or a dip.
    if (steady)
      for (let j = 1; j < STEADY_SPEED_SAMPLES; j++) {
        const at = (k: number) => (held * k) / STEADY_SPEED_SAMPLES;
        if (!feasible(at(j))) return bisect(at(j - 1), at(j));
      }
    return held;
  };
  const steadySpeed = (
    curvature: number,
    grade: number,
    vertical: number,
    grip: number,
    rolling: number,
    utilization: number,
  ) => fastest(curvature, grade, vertical, grip, rolling, utilization, true);
  return Object.freeze({
    mass,
    inertia:
      1 +
      (frontStation.wheelInertia / frontStation.rollingRadius ** 2 +
        rearStation.wheelInertia / rearStation.rollingRadius ** 2) /
        mass,
    forcePerTorque,
    brake: frontBrake + rearBrake,
    drag,
    drive,
    lateralLimit,
    driveLimit,
    brakeLimit,
    corneringDrag,
    corneringSpeed: (
      curvature: number,
      grade: number,
      vertical: number,
      grip: number,
      rolling: number,
      utilization: number,
    ) => fastest(curvature, grade, vertical, grip, rolling, utilization, false),
    steadySpeed,
    speedCap: (rolling: number) => steadySpeed(0, 0, 0, 1, rolling, 1),
  });
}
