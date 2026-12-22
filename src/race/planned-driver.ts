import { createPlanCoordinateSample, type PlanCoordinateReader } from '../course/geometry/plan-coordinate.js';
import type { ProfileReader } from '../course/geometry/profile.js';
import type { SurfaceMapReader } from '../course/vehicle-world.js';
import { clamp, wrapAngle } from '../core/math.js';
import type { DrivingInput } from '../vehicle/driving-input.js';
import { openingForDriveTorque } from '../vehicle/physics/automatic-powertrain.js';
import type { VehicleDrivingRead } from '../vehicle/physics/vehicle-contract.js';
import type { VehicleModel } from '../vehicle/physics/vehicle-model.js';
import type { DriverSteering } from '../vehicle/physics/vehicle-calibration.js';
import { fullSteeringYawRate } from '../vehicle/physics/vehicle-physics.js';
import { VEHICLE_GRAVITY } from '../vehicle/physics/vehicle-state.js';
import { createSteeringRule, driverSteering } from '../vehicle/steering-rule.js';
import type { VehicleLimits } from '../vehicle/vehicle-limits.js';
import {
  compileDriftDriving,
  createDriftState,
  DRIFT_DRIVER,
  driftDrivingInput,
  driftAtMost,
  leastDriftSpeed,
  resetDriftState,
  type DriftDriving,
  type DriftSteer,
} from './drift-driving.js';

/**
 * The planned driver's policy values ([Content and gameplay](../../docs/content-and-gameplay.md#drivers)). `version`
 * identifies the driver policy, these values and the driving law that reads them; it rises with any change that alters a
 * driver's input for the same state and observations ([Calibration](../../docs/calibration.md)).
 */
export const PLANNED_DRIVER = Object.freeze({
  version: 12,
  /**
   * Every planned driver's one steering rule, a driver's aid and not physics: the centre reference, full steering
   * input reaching the front tire's whole lateral force bound. It is independent of the driver's utilization, which
   * plans speed alone. Its rule drives with wheel slip protection on, both TCS and MSR and ABS, another aid on its
   * input side.
   */
  steering: createSteeringRule('center', 1),
  /** Metres: how far ahead the speed plan reaches at most, over cells of `spacing` metres. */
  lookahead: 480,
  spacing: 5,
  /**
   * Metres: how far beyond its stopping distance at its planning braking a plan first reaches. It reaches twice as far,
   * up to the lookahead, until its speeds where the driver reads them are those of the plan over the whole lookahead
   * (`settles`): it decides how much a plan reads, not what it answers.
   */
  reachMargin: 50,
  /** Seconds: the time in which the pedals close a speed error to the plan. */
  speedSeconds: 0.5,
  /** Seconds: how far ahead of the vehicle, at its speed, steering reads the path's curvature. */
  curvatureSeconds: 0.2,
  /** rad/s and ratio: the natural frequency and damping of the path-following error. */
  pathFrequency: 1.2,
  pathDamping: 0.8,
  /** Metres: the lateral error the path-following law reads at most, so a larger step is closed at a bounded rate. */
  pathErrorLimit: 2,
  /**
   * Off its path by more than `offPathMetres`, a driver plans the cells within `offPathSeconds` of its speed (at least
   * `offPathLeast` metres) on the lesser grip of its path's surface and the surface its offset puts it on.
   */
  offPathMetres: 1,
  offPathSeconds: 3,
  offPathLeast: 30,
  /** m/s: the least speed the path-following error's heading term and the steering inversion are read at. */
  minimumSteeringSpeed: 2,
  /** Seconds of the driver's speed it plans to stop short of a terminal or an end of its plan, as a response. */
  responseSeconds: 0.45,
  /** Metres: the distance a driver leaves before a terminal when it stops. */
  terminalClearance: 2,
  /** m/s: a planned speed within this of standstill is a stop. */
  speedDeadzone: 0.15,
  /** Metres: the steering path's least distance ahead, which holds at low speed. */
  minimumLookahead: 8,
  /** Metres: the least distance to a steering path's target. */
  minimumTargetDistance: 1,
  /** Metres: the least chord a cell's curvature divides its heading change by. */
  minimumCurvatureChord: 0.01,
  /** m/s: the least forward speed the travel direction is taken from. */
  travelYawMinimumSpeed: 0.1,
  /** The step in which the plan reads a driver's utilization, so plans of nearby utilizations share their cache. */
  utilizationResolution: 0.01,
  /**
   * Seconds a driven vehicle stands below `speedDeadzone`, away from its plan's terminal, before its driver asks for
   * the player's manual recovery: the AI's safety net, whatever holds it (K, 2026-11-13).
   */
  standingSeconds: 2,
  /**
   * Seconds a driven vehicle goes without passing the farthest route station it has reached, laps included, before its
   * driver asks for the player's manual recovery: the safety net's second count, which catches a vehicle that moves
   * but does not get on (K, 2026-11-15 and 2026-12-16). Moving backwards is free within it.
   */
  progressSeconds: 10,
  /**
   * Fixed steps from one plan to the next (K 2026-11-13: the largest of 2, 3 and 4 at which every reference run
   * finishes on the pavement): a driver plans its speed and makes its decisions about other vehicles once in this many
   * of its steps, at its phase, and drives its held plan between.
   */
  replanSteps: 3,
});

/** Wheel slip protection on both sides, TCS and MSR and ABS, with which every grip driver drives. */
const WHEEL_SLIP_PROTECTED = Object.freeze({ drive: true, brake: true });

/**
 * An end of a driver's plan, which the rules among vehicles hand it for the vehicle ahead: at most `speed` (m/s, not
 * negative) once the vehicle is `clearance` (half the two lengths) and `gap` (the footprint gap it keeps) short of route
 * station `s`, and its response distance before that. A terminal is an end at standstill.
 */
export interface PlanEnd {
  readonly s: number;
  readonly clearance: number;
  readonly gap: number;
  readonly speed: number;
}

/**
 * What the rules among vehicles ([lane following](./lane-following.ts)) read of a driver's own driving rule, and all
 * they read of it: how far ahead it plans, the speed its plan allows now before an end, and the steering path it takes
 * to another lateral. A driver of another driving rule offers the same terms.
 */
export interface DriverTerms {
  /** Metres: how far ahead the driver plans; the rules judge the road and vehicles within it. */
  readonly lookahead: number;
  /** The square of the speed `driver` at route station `s` moving at `speed` may plan now before `end`. */
  endSpeedSquared(driver: PlannedDriver, s: number, speed: number, end: PlanEnd): number;
  /**
   * The steering path from route station `s` and lateral `l`, travelling at `heading` (rad) to the road at `speed`,
   * toward the lateral `target` gives, written to `path`.
   */
  traceSteering(
    path: SteeringPath,
    s: number,
    l: number,
    heading: number,
    speed: number,
    target: (s: number) => number,
  ): SteeringPath;
  /** Metres: the farthest distance along the road a steering path traced at `speed` reaches. */
  steeringReach(speed: number): number;
}

/**
 * How a planned driver drives: `grip` keeps its tires within their peak, steering by `PLANNED_DRIVER.steering` with
 * wheel slip protection on both sides; `drift` drifts the corners its plan drifts by the drift style's own rule
 * (`DRIFT_DRIVER.steering`) with ABS but without TCS and MSR, controlling its driven wheels' spin itself and holding
 * its gear, and grips elsewhere.
 */
export type DrivingStyle = 'grip' | 'drift';

/**
 * The style a vehicle is driven in: `drift` for a DRIFT SPEC vehicle, the one whose tire's force falls past its peak
 * (a sliding ratio below 1), which a grip driver cannot catch; `grip` for every other. A drift driver drives only DRIFT
 * TUNED vehicles and a grip driver none (K, 2026-12-02).
 */
export const vehicleDrivingStyle = (model: VehicleModel): DrivingStyle =>
  model.tires.rear.slidingRatio < 1 ? 'drift' : 'grip';

/**
 * A planned driver: its vehicle's model and limits, its utilization, speed cap, planning braking (the braking limit at
 * its planned utilization on level ground of unit grip, which other drivers' judgements read through its terms), its
 * driving style and its style's steering rule on its vehicle, and the terms the rules among vehicles read of it. Its
 * builder decides the rest.
 */
export interface PlannedDriver {
  readonly model: VehicleModel;
  readonly limits: VehicleLimits;
  readonly utilization: number;
  readonly speedCap: number;
  readonly braking: number;
  /** A drift driver's values from its vehicle; null for a grip driver. */
  readonly drift: DriftDriving | null;
  readonly steering: Readonly<DriverSteering>;
  readonly terms: DriverTerms;
}

/** The utilization a driver of `utilization` plans at: in steps of `utilizationResolution`, at least one. */
function plannedUtilization(utilization: number) {
  const { utilizationResolution } = PLANNED_DRIVER;
  return Math.max(1, Math.round(utilization / utilizationResolution)) * utilizationResolution;
}

const planningBraking = (limits: VehicleLimits, utilization: number) =>
  limits.brakeLimit(plannedUtilization(utilization), 1, 1, 0) / limits.inertia;

export function compilePlannedDriver(
  model: VehicleModel,
  limits: VehicleLimits,
  utilization: number,
  speedCap: number,
  style: DrivingStyle = vehicleDrivingStyle(model),
): PlannedDriver {
  return Object.freeze({
    model,
    limits,
    utilization,
    speedCap,
    braking: planningBraking(limits, utilization),
    drift: style === 'drift' ? compileDriftDriving(model) : null,
    // A grip driver always drives with wheel slip protection on both sides, whatever the vehicle's own choice for the
    // player; a drift driver with ABS alone.
    steering:
      style === 'grip'
        ? driverSteering(PLANNED_DRIVER.steering, model, WHEEL_SLIP_PROTECTED)
        : driverSteering(DRIFT_DRIVER.steering, model, DRIFT_DRIVER.wheelSlip),
    terms: PLANNED_TERMS,
  });
}

/** A driver whose owner changes its utilization between steps; its planning braking follows the utilization. */
export function createVariablePlannedDriver(
  model: VehicleModel,
  limits: VehicleLimits,
  utilization: number,
  speedCap: number,
  style: DrivingStyle = vehicleDrivingStyle(model),
) {
  const driver = { ...compilePlannedDriver(model, limits, utilization, speedCap, style) };
  return Object.freeze({
    driver: driver as PlannedDriver,
    set(nextUtilization: number) {
      if (nextUtilization !== driver.utilization) {
        driver.utilization = nextUtilization;
        driver.braking = planningBraking(limits, nextUtilization);
      }
    },
  });
}

/** A driver's path: a constant lateral or a lateral along the Route. */
type Lane = number | ((s: number) => number);
/** Where a driver that goes beside its path steers: to `offset` from the path, `ahead` metres on. */
export interface Aim {
  readonly ahead: number;
  readonly offset: number;
}
const lateralOf = (lane: Lane, s: number) => (typeof lane === 'number' ? lane : lane(s));

/**
 * The road a driver reads: its plan coordinates, height profile and the surface material at a route position, whose
 * grip factor and rolling resistance the plan reads (no material: no grip).
 */
export interface DriverRoad {
  readonly coordinates: PlanCoordinateReader;
  readonly height: ProfileReader;
  readonly surfaces: SurfaceMapReader;
}

/** A driver's planning domain: the resident Route and any terminal it plans to stop short of. */
export interface DrivingDomain {
  readonly start: number;
  readonly end: number;
  readonly terminal: number | null;
}

/** `domain` with the terminal at `terminal` when that comes first, written to `out`. */
export function drivingDomainBefore(
  domain: DrivingDomain,
  terminal: number,
  out: { start: number; end: number; terminal: number | null },
): DrivingDomain {
  out.start = domain.start;
  out.end = domain.end;
  out.terminal = Math.min(domain.terminal ?? Infinity, terminal);
  return out;
}

const CELLS = Math.ceil(PLANNED_DRIVER.lookahead / PLANNED_DRIVER.spacing) + 2;

const cells = () => new Float64Array(CELLS);

/**
 * A cell's inputs to its cornering speeds, in the order the limits take them: its path curvature, grade angle,
 * vertical curvature, planned grip and rolling resistance. One function writes them, so the cache's key and the
 * computation read the same values.
 */
const CORNER_INPUTS = 5;
function writeCornerInputs(ws: Workspace, i: number, out: Float64Array) {
  out[0] = ws.curvatures[i]!;
  out[1] = ws.grades[i]!;
  out[2] = ws.verticals[i]!;
  out[3] = ws.planGrips[i]!;
  out[4] = ws.rollings[i]!;
}

/** The cornering speed at utilization `u` of the corner inputs `inputs`. */
const cornerSpeed = (limits: VehicleLimits, inputs: Float64Array, u: number) =>
  limits.corneringSpeed(inputs[0]!, inputs[1]!, inputs[2]!, inputs[3]!, inputs[4]!, u);

/**
 * A plan's cornering speeds, cached by cell. A cell's speeds are a function of the driver's limits, planned
 * utilization, speed cap and drift values (together its key) and of the cell's corner inputs (`writeCornerInputs`), and
 * the cache keeps each cell's speeds with exactly those: an entry is read again only when every one of them is the
 * same. Plans of several utilizations over one workspace's cells each keep their own.
 */
export function createPlannedCornering() {
  return {
    limits: null as VehicleLimits | null,
    planned: NaN,
    speedCap: NaN,
    drift: null as DriftDriving | null,
    key: 0,
    squared: cells(),
    /**
     * A drift driver's drift speeds squared, each cell cornered on its tires' sliding force, and the least speeds a
     * steady drift holds there.
     */
    drifts: cells(),
    leastDrifts: cells(),
    /** Each cell's corner inputs its speeds were computed from, and the key they were computed under. */
    inputs: Array.from({ length: CELLS }, () => new Float64Array(CORNER_INPUTS).fill(NaN)),
    keys: cells().fill(NaN),
    /** The cell being read's corner inputs. */
    read: new Float64Array(CORNER_INPUTS),
  };
}
type Cornering = ReturnType<typeof createPlannedCornering>;

/**
 * A driver's plan workspace: its cell cache, its cornering speeds, its passes and its input, all reused; and its
 * replanning phase, the step in each `replanSteps` at which it plans (any whole number, its remainder modulo
 * `replanSteps` in 0 … `replanSteps` − 1).
 */
export function createPlannedDriverWorkspace(phase = 0) {
  const nodes = () => new Float64Array(CELLS + 1);
  return {
    // The remainder in 0 … replanSteps − 1 of any whole number, a negative one too.
    phase: ((phase % PLANNED_DRIVER.replanSteps) + PLANNED_DRIVER.replanSteps) % PLANNED_DRIVER.replanSteps,
    /** The driver's steps so far, which time its plans. */
    steps: 0,
    // A cell's geometry depends on the road, the path and its interval (its 5 m cell within the planning domain).
    road: null as DriverRoad | null,
    lane: null as Lane | null,
    cellStarts: cells().fill(NaN),
    cellEnds: cells().fill(NaN),
    /** The path's point, the road's heading and the profile's height at the cell's end, the chord's length, and the
     * cell's grade angle, vertical curvature, grip factor and rolling resistance. */
    x: cells(),
    z: cells(),
    y: cells(),
    headings: cells(),
    chords: cells(),
    roadCurvatures: cells(),
    lengths: cells(),
    grades: cells(),
    verticals: cells(),
    grips: cells(),
    rollings: cells(),
    /** The grip each cell is planned on: its own, or less while the vehicle is off its path. */
    planGrips: cells(),
    /**
     * Each cell's signed path curvature: on a smooth path its chord's heading change from the cell before over their
     * mean length; else the road's heading change along it over the chord, which a change of lane does not add to.
     */
    curvatures: cells(),
    cornering: createPlannedCornering(),
    /** The plan's nodes: the vehicle's station, then each planned cell's end; the cell index each segment crosses,
     * the path distance to it, whether it is crossed in flight, and the forward, free and constrained speeds squared. */
    count: 0,
    stations: nodes(),
    distances: nodes(),
    segmentCells: new Int32Array(CELLS + 1),
    flight: new Uint8Array(CELLS + 1),
    /** Each segment's cornering speed squared, which the forward pass keeps within, and the gear it is drifted in. */
    corners: nodes(),
    driftGears: new Uint8Array(CELLS + 1),
    forward: nodes(),
    free: nodes(),
    constrained: nodes(),
    a: createPlanCoordinateSample(),
    b: createPlanCoordinateSample(),
    target: createPlanCoordinateSample(),
    differential: { y: 0, dYdS: 0 },
    pedals: { opening: 0, wheelTorquePerOpening: 0 },
    /**
     * The latest plan: its speed now without its end (`free`) and with it (`target`), in m/s, and the route
     * station of its domain's terminal, where it stops (Infinity for none).
     */
    plan: { free: 0, target: 0, terminal: Infinity },
    input: {
      steering: 0,
      throttle: 0 as number | boolean,
      brake: 0 as number | boolean,
      holdGear: false,
      handbrake: false,
    },
    along: { distance: 0, node: 0 },
    /** A drift driver's state, its vehicle's own, and the path following its steering asks this step. */
    drift: createDriftState(),
    steer: { lateral: 0, grip: 1 } as DriftSteer,
  };
}
type Workspace = ReturnType<typeof createPlannedDriverWorkspace>;

/**
 * Forget a driver's own state of its vehicle, which then drives on afresh: after a recovery places it elsewhere, or
 * when the driver takes it over.
 */
export function resetPlannedDriving(ws: Workspace): void {
  resetDriftState(ws.drift);
}

/**
 * Write the cells from the one holding station `s` through `reach` metres beyond it (at most the lookahead), within
 * `domain`: geometry where the cache misses, then curvatures, the grips planned on and the plan's segments. True when
 * the cells reach the domain's end, beyond which no reach reads more.
 */
function readCells(
  road: DriverRoad,
  s: number,
  speed: number,
  offset: number,
  lane: Lane,
  smooth: boolean,
  ws: Workspace,
  domain: DrivingDomain,
  reach: number,
): boolean {
  const { spacing } = PLANNED_DRIVER;
  const { coordinates, height, surfaces } = road;
  if (ws.road !== road || ws.lane !== lane) {
    ws.cellStarts.fill(NaN);
    ws.road = road;
    ws.lane = lane;
  }
  const first = Math.floor(s / spacing);
  const offPath = Math.abs(offset) > PLANNED_DRIVER.offPathMetres;
  const horizon = s + Math.max(PLANNED_DRIVER.offPathLeast, speed * PLANNED_DRIVER.offPathSeconds);
  let previousS = NaN,
    previousX = 0,
    previousZ = 0,
    previousHeading = 0,
    previousChord = NaN,
    previousLength = 0;
  let count = 0;
  const last = first + Math.min(CELLS - 1, Math.ceil(reach / spacing) + 1);
  // The cell before the vehicle's gives a smooth path's first chord.
  for (let cell = first - 1; cell < last; cell++) {
    const aS = Math.max(domain.start, cell * spacing);
    const bS = Math.min(domain.end, (cell + 1) * spacing);
    if (bS <= aS) {
      if (cell < first) continue;
      break;
    }
    const i = ((cell % CELLS) + CELLS) % CELLS;
    if (ws.cellStarts[i] !== aS || ws.cellEnds[i] !== bS) {
      if (aS !== previousS) {
        const a = coordinates.toWorld(aS, lateralOf(lane, aS), ws.a);
        previousX = a.x;
        previousZ = a.z;
        previousHeading = a.heading;
      }
      const lateral = lateralOf(lane, aS);
      const b = coordinates.toWorld(bS, lateralOf(lane, bS), ws.b);
      const dx = b.x - previousX,
        dz = b.z - previousZ;
      ws.x[i] = b.x;
      ws.z[i] = b.z;
      ws.lengths[i] = Math.hypot(dx, dz);
      ws.chords[i] = Math.atan2(dx, dz);
      // The road's heading change along the cell over the path's chord: the curvature of a path at a steady lateral,
      // which a change of lane does not add to.
      ws.headings[i] = b.heading;
      ws.roadCurvatures[i] =
        wrapAngle(b.heading - previousHeading) / Math.max(PLANNED_DRIVER.minimumCurvatureChord, ws.lengths[i]!);
      const slopeA = height.sampleDifferential(aS, ws.differential).dYdS,
        yA = ws.differential.y;
      const slopeB = height.sampleDifferential(bS, ws.differential).dYdS;
      ws.y[i] = ws.differential.y;
      const slope = (ws.y[i]! - yA) / (bS - aS);
      ws.grades[i] = Math.atan(slope);
      ws.verticals[i] = (slopeB - slopeA) / (bS - aS) / (1 + slope * slope) ** 1.5;
      const material = surfaces.sample(aS, lateral);
      ws.grips[i] = material?.gripFactor ?? 0;
      ws.rollings[i] = material?.rollingResistance ?? 0;
      ws.cellStarts[i] = aS;
      ws.cellEnds[i] = bS;
    }
    // A smooth path's own curvature: its chord's heading change from the cell before over their mean length.
    const curvature =
      smooth && !Number.isNaN(previousChord)
        ? wrapAngle(ws.chords[i]! - previousChord) /
          Math.max(PLANNED_DRIVER.minimumCurvatureChord, (ws.lengths[i]! + previousLength) / 2)
        : ws.roadCurvatures[i]!;
    ws.curvatures[i] = curvature;
    previousS = bS;
    previousX = ws.x[i]!;
    previousZ = ws.z[i]!;
    previousHeading = ws.headings[i]!;
    previousChord = ws.chords[i]!;
    previousLength = ws.lengths[i]!;
    if (cell < first) continue;
    let grip = ws.grips[i]!;
    if (offPath && aS < horizon)
      grip = Math.min(grip, surfaces.sample(aS, lateralOf(lane, aS) + offset)?.gripFactor ?? 0);
    ws.planGrips[i] = grip;
    // A segment from the previous node to this cell's end.
    count++;
    ws.segmentCells[count] = i;
    ws.stations[count] = bS;
    const from = count === 1 ? s : ws.stations[count - 1]!;
    ws.distances[count] = ws.distances[count - 1]! + ws.lengths[i]! * ((bS - from) / (bS - aS));
  }
  ws.stations[0] = s;
  ws.distances[0] = 0;
  ws.count = count;
  return last * spacing >= domain.end;
}

/**
 * Write the cornering speeds of the cells read into `ws` for `driver` at its planned utilization `planned`, and a drift
 * driver's drift speeds, where `cornering`'s cache misses.
 */
function readCornering(driver: PlannedDriver, planned: number, ws: Workspace, cornering: Cornering) {
  if (
    cornering.limits !== driver.limits ||
    cornering.planned !== planned ||
    cornering.speedCap !== driver.speedCap ||
    cornering.drift !== driver.drift
  ) {
    cornering.limits = driver.limits;
    cornering.planned = planned;
    cornering.speedCap = driver.speedCap;
    cornering.drift = driver.drift;
    cornering.key++;
  }
  const { drift } = driver;
  const { read } = cornering;
  for (let j = 1; j <= ws.count; j++) {
    const i = ws.segmentCells[j]!,
      inputs = cornering.inputs[i]!;
    writeCornerInputs(ws, i, read);
    let same = cornering.keys[i] === cornering.key;
    for (let k = 0; same && k < CORNER_INPUTS; k++) same = inputs[k] === read[k];
    if (same) continue;
    inputs.set(read);
    cornering.keys[i] = cornering.key;
    cornering.squared[i] = Math.min(driver.speedCap, cornerSpeed(driver.limits, inputs, planned)) ** 2;
    // A drift is planned on the tires' sliding force at the planned utilization, a steady drift's lateral acceleration
    // being its sliding rear tire's, `entryOver` faster: it comes in hot. It holds no slower than its least lateral
    // force allows.
    if (drift !== null) {
      cornering.drifts[i] =
        Math.min(
          driver.speedCap,
          cornerSpeed(driver.limits, inputs, planned * drift.slidingRatio * DRIFT_DRIVER.entryOver),
        ) ** 2;
      cornering.leastDrifts[i] = leastDriftSpeed(drift, inputs[0]!, inputs[3]!) ** 2;
    }
  }
}

/** m/s²: the cell's load factor at speed `v`. */
const loadFactor = (ws: Workspace, i: number, v: number) =>
  Math.cos(ws.grades[i]!) + (v * v * ws.verticals[i]!) / VEHICLE_GRAVITY;

/** m/s²: the most the vehicle accelerates (`drive`) or decelerates in cell `i` at speed `v` at utilization `u`. */
function cellAcceleration(limits: VehicleLimits, ws: Workspace, i: number, v: number, u: number, drive: boolean) {
  const n = loadFactor(ws, i, v),
    grip = ws.planGrips[i]!;
  const lateral = v * v * Math.abs(ws.curvatures[i]!);
  const resistance = limits.drag(v) + VEHICLE_GRAVITY * (Math.sin(ws.grades[i]!) + ws.rollings[i]! * Math.max(0, n));
  if (!(n > 0)) return (drive ? -resistance : resistance) / limits.inertia;
  const cornering = limits.corneringDrag(lateral, n, grip);
  // The axles keep the lateral the cell asks for while they drive or brake.
  return drive
    ? (limits.driveLimit(v, u, grip, n, lateral) - resistance - cornering) / limits.inertia
    : (limits.brakeLimit(u, grip, n, lateral) + resistance + cornering) / limits.inertia;
}

/**
 * Write each segment's cornering speed into `ws.corners`: its cell's. A drift driver drifts a corner, a run of segments
 * curving one way tightly enough that a steady drift holds there within its fastest drift gear's top,
 * where its drift speed, within that top, keeps at or above the
 * least speed a steady drift holds at the corner's tightest, and where the grade's pull at that speed is no more than
 * the drag and rolling resistance, so that a drift driving its rear wheels holds its speed there; the corner it drifts
 * now stays drifted past its slowest drift, which the plan has left behind. Over a drifted corner it plans each
 * segment's drift speed, and no faster than the corner's speed up to its slowest drift, in the gear that drifts
 * at that speed.
 */
function readCorners(driver: PlannedDriver, ws: Workspace, cornering: Cornering) {
  for (let j = 1; j <= ws.count; j++) {
    ws.corners[j] = cornering.squared[ws.segmentCells[j]!]!;
    ws.driftGears[j] = 0;
  }
  const { drift, limits } = driver;
  if (drift === null || drift.gears.length === 0) return;
  const fastest = drift.gears[drift.gears.length - 1]!.top;
  const curving = (j: number, side: number) => {
    const i = ws.segmentCells[j]!;
    return Math.sign(ws.curvatures[i]!) === side && cornering.leastDrifts[i]! <= fastest * fastest;
  };
  for (let start = 1; start <= ws.count;) {
    const side = Math.sign(ws.curvatures[ws.segmentCells[start]!]!);
    if (side === 0 || !curving(start, side)) {
      start++;
      continue;
    }
    let end = start,
      slowest = start,
      tightest = start;
    for (; end <= ws.count && curving(end, side); end++) {
      const i = ws.segmentCells[end]!;
      if (cornering.drifts[i]! < cornering.drifts[ws.segmentCells[slowest]!]!) slowest = end;
      if (cornering.leastDrifts[i]! < cornering.leastDrifts[ws.segmentCells[tightest]!]!) tightest = end;
    }
    const i = ws.segmentCells[tightest]!;
    const at = driftAtMost(drift, Math.sqrt(cornering.drifts[ws.segmentCells[slowest]!]!));
    const speed = at?.speed ?? 0;
    const gear = at?.gear ?? 0;
    const holds =
      limits.drag(speed) +
        VEHICLE_GRAVITY * (Math.sin(ws.grades[i]!) + ws.rollings[i]! * Math.max(0, loadFactor(ws, i, speed))) >=
      0;
    // The corner the driver drifts now stays drifted in its gear.
    const now = start === 1 && side === ws.drift.side ? ws.drift.gear : 0;
    const drifting = now !== 0 ? now : gear !== 0 && speed * speed >= cornering.leastDrifts[i]! && holds ? gear : 0;
    if (drifting !== 0)
      for (let j = start; j < end; j++) {
        ws.corners[j] = Math.min(cornering.drifts[ws.segmentCells[j]!]!, j <= slowest ? speed * speed : Infinity);
        ws.driftGears[j] = drifting;
      }
    start = end;
  }
}

/**
 * The forward pass from speed `speed` at the vehicle's station: each node the faster of nothing and the previous node's
 * speed driven over the segment, within the segment's cornering speed (`ws.corners`). Where the load factor reaches 0
 * the vehicle takes off, and the profile is traced under its ballistic flight to its landing: the segments crossed in
 * flight carry speed.
 */
function forwardPass(limits: VehicleLimits, ws: Workspace, speed: number, u: number) {
  ws.forward[0] = speed * speed;
  let flightFrom = -1,
    takeOffS = 0,
    takeOffY = 0,
    horizontal = 0,
    vertical = 0;
  for (let j = 1; j <= ws.count; j++) {
    const i = ws.segmentCells[j]!;
    const v = Math.sqrt(ws.forward[j - 1]!);
    if (flightFrom < 0 && !(loadFactor(ws, i, v) > 0)) {
      flightFrom = j - 1;
      takeOffS = ws.stations[j - 1]!;
      takeOffY =
        j === 1 ? ws.y[i]! - Math.tan(ws.grades[i]!) * (ws.stations[1]! - takeOffS) : ws.y[ws.segmentCells[j - 1]!]!;
      horizontal = Math.max(v * Math.cos(ws.grades[i]!), PLANNED_DRIVER.minimumSteeringSpeed);
      vertical = v * Math.sin(ws.grades[i]!);
    }
    if (flightFrom >= 0) {
      ws.flight[j] = 1;
      ws.forward[j] = ws.forward[j - 1]!;
      const t = (ws.stations[j]! - takeOffS) / horizontal;
      if (takeOffY + vertical * t - (VEHICLE_GRAVITY * t * t) / 2 <= ws.y[i]!) flightFrom = -1;
      continue;
    }
    ws.flight[j] = 0;
    const a = cellAcceleration(limits, ws, i, v, u, true);
    const segment = ws.distances[j]! - ws.distances[j - 1]!;
    ws.forward[j] = Math.max(0, Math.min(ws.corners[j]!, ws.forward[j - 1]! + 2 * segment * a));
  }
}

/**
 * The speed² at segment start `from` that brakes to speed² `end` at station `stop` within the segment to `to`; where even
 * braking speeds the vehicle up, standstill.
 */
function endWithin(
  limits: VehicleLimits,
  ws: Workspace,
  i: number,
  u: number,
  segment: number,
  from: number,
  to: number,
  stop: number,
  end: number,
) {
  return Math.max(
    0,
    end + 2 * ((stop - from) / (to - from)) * segment * cellAcceleration(limits, ws, i, Math.sqrt(end), u, false),
  );
}

/**
 * The backward pass into `out` from the plan's end constraints: at or beyond station `stopA` at most speed² `endA`,
 * at or beyond `stopB` at most `endB` (Infinity for none), braked back over each segment within the forward speeds;
 * a segment crossed in flight carries speed back to its take-off. Returns the speed the plan allows now: the backward
 * bound at the vehicle's station, which its own speed does not limit.
 */
/** Speed² `value` at node `j` within the end constraints: at most `endA` at or beyond `stopA`, `endB` beyond `stopB`. */
function bounded(ws: Workspace, j: number, value: number, stopA: number, endA: number, stopB: number, endB: number) {
  let v2 = value;
  if (ws.stations[j]! >= stopA) v2 = Math.min(v2, endA);
  if (ws.stations[j]! >= stopB) v2 = Math.min(v2, endB);
  return v2;
}

/**
 * One segment of the backward pass: the speed² node `j - 1` allows braking back from speed² `next` at node `j`, within
 * the end constraints inside the segment, before the forward speed there limits it.
 */
function backwardStep(
  limits: VehicleLimits,
  ws: Workspace,
  u: number,
  j: number,
  next: number,
  stopA: number,
  endA: number,
  stopB: number,
  endB: number,
) {
  const i = ws.segmentCells[j]!;
  if (ws.flight[j]) return next;
  if (
    j > 1 &&
    ws.forward[j - 1]! <= next &&
    limits.drag(Math.sqrt(next)) + VEHICLE_GRAVITY * Math.sin(ws.grades[i]!) >= 0
  )
    // Braking only raises the speed back from here, and the forward speed is no more: it holds.
    return next;
  const segment = ws.distances[j]! - ws.distances[j - 1]!;
  // A segment where even braking speeds the vehicle up allows no more than standstill at its start.
  let v2 = Math.max(0, next + 2 * segment * cellAcceleration(limits, ws, i, Math.sqrt(next), u, false));
  // An end inside the segment brakes from its own station.
  const from = ws.stations[j - 1]!,
    to = ws.stations[j]!;
  if (stopA > from && stopA < to) v2 = Math.min(v2, endWithin(limits, ws, i, u, segment, from, to, stopA, endA));
  if (stopB > from && stopB < to) v2 = Math.min(v2, endWithin(limits, ws, i, u, segment, from, to, stopB, endB));
  return v2;
}

function backwardPass(
  limits: VehicleLimits,
  ws: Workspace,
  u: number,
  out: Float64Array,
  stopA: number,
  endA: number,
  stopB: number,
  endB: number,
) {
  const n = ws.count;
  out[n] = bounded(ws, n, ws.forward[n]!, stopA, endA, stopB, endB);
  let allowed = out[0]!;
  for (let j = n; j >= 1; j--) {
    const v2 = backwardStep(limits, ws, u, j, out[j]!, stopA, endA, stopB, endB);
    if (j === 1) allowed = bounded(ws, 0, v2, stopA, endA, stopB, endB);
    out[j - 1] = bounded(ws, j - 1, Math.min(ws.forward[j - 1]!, v2), stopA, endA, stopB, endB);
  }
  return Math.sqrt(allowed);
}

/**
 * Whether the backward pass's speeds through node `m` are those of a plan reaching any farther: braked back from
 * standstill at the last node, the strongest constraint anything beyond it could set, some node from `m` on keeps its
 * forward speed, so nothing beyond reaches back past it. The backward pass rises with the speed it brakes back from.
 */
function settles(
  limits: VehicleLimits,
  ws: Workspace,
  u: number,
  m: number,
  stopA: number,
  endA: number,
  stopB: number,
  endB: number,
) {
  const n = ws.count;
  if (n >= m && ws.forward[n]! <= 0) return true;
  let next = 0;
  for (let j = n; j > m; j--) {
    const v2 = backwardStep(limits, ws, u, j, next, stopA, endA, stopB, endB);
    if (v2 >= ws.forward[j - 1]!) return true;
    next = bounded(ws, j - 1, v2, stopA, endA, stopB, endB);
  }
  return false;
}

/**
 * The speed plan at station `s` moving at `speed` along `lane` within `domain`: the forward pass, then the backward pass
 * from the terminal (free) and also from its end, when one is given (target). Writes the plan's speeds now, which
 * like every node's keep within the driver's speed cap; a cell's cornering speed bounds the node at its end. It reaches its
 * stopping distance at its planning braking and `reachMargin` beyond, then twice as far up to the lookahead until its
 * speeds through the node the driver's input reads (`segmentAt` half a cell) settle (`settles`): they are the plan's
 * over the whole lookahead. A `whole` plan reaches the lookahead at once, for who reads its speeds farther ahead.
 */
function plan(
  road: DriverRoad,
  s: number,
  speed: number,
  driver: PlannedDriver,
  lane: Lane,
  ws: Workspace,
  domain: DrivingDomain,
  end: PlanEnd | null,
  offset: number,
  smooth: boolean,
  whole: boolean,
) {
  const { limits } = driver;
  const u = plannedUtilization(driver.utilization);
  const { terminalClearance, responseSeconds, lookahead, spacing, reachMargin } = PLANNED_DRIVER;
  const response = speed * responseSeconds;
  const terminal = domain.terminal === null ? Infinity : domain.terminal - terminalClearance - response;
  const ahead = end === null ? 0 : behindSpeed(end, s, response);
  const stop = end === null ? Infinity : end.s - end.clearance - end.gap - response;
  const least = whole ? lookahead : (speed * speed) / (2 * driver.braking) + reachMargin;
  for (let reach = least; ; reach = Math.min(lookahead, 2 * reach)) {
    const ended = readCells(road, s, speed, offset, lane, smooth, ws, domain, reach);
    readCornering(driver, u, ws, ws.cornering);
    readCorners(driver, ws, ws.cornering);
    forwardPass(limits, ws, speed, u);
    const m = segmentAt(ws, spacing / 2);
    if (
      ended ||
      reach >= lookahead ||
      (settles(limits, ws, u, m, terminal, 0, Infinity, Infinity) &&
        (end === null || settles(limits, ws, u, m, terminal, 0, stop, ahead * ahead)))
    )
      break;
  }
  ws.plan.terminal = domain.terminal ?? Infinity;
  ws.plan.free = backwardPass(limits, ws, u, ws.free, terminal, 0, Infinity, Infinity);
  if (end === null) {
    ws.constrained.set(ws.free);
    ws.plan.target = ws.plan.free;
  } else ws.plan.target = backwardPass(limits, ws, u, ws.constrained, terminal, 0, stop, ahead * ahead);
  // The speed now, like every node's, within the driver's speed cap.
  ws.plan.free = Math.min(ws.plan.free, driver.speedCap);
  ws.plan.target = Math.min(ws.plan.target, driver.speedCap);
  return ws.plan;
}

/**
 * The driver's plan now, at the vehicle's station and speed along `lane`, before `end` when one is given: its speed
 * now without and with its end (borrowed from the workspace). A
 * `smooth` path (the racing line) is planned on its own curvature, any other on the road's at its lateral. A `whole`
 * plan reads the whole lookahead.
 */
export function planDriving(
  road: DriverRoad,
  car: VehicleDrivingRead,
  driver: PlannedDriver,
  lane: Lane,
  ws: Workspace,
  domain: DrivingDomain,
  end: PlanEnd | null,
  smooth = false,
  whole = false,
): { readonly free: number; readonly target: number } {
  const { s, l } = car.course;
  const speed = Math.hypot(car.longitudinalSpeed, car.lateralSpeed);
  return plan(road, s, speed, driver, lane, ws, domain, end, l - lateralOf(lane, s), smooth, whole);
}

/**
 * Read the road ahead of the vehicle along `lane` within `domain` into `ws`, for plans from its station and speed
 * without a vehicle ahead (`plannedSpeedAhead`), which share these cells.
 */
export function readRoadAhead(
  road: DriverRoad,
  car: VehicleDrivingRead,
  lane: Lane,
  ws: Workspace,
  domain: DrivingDomain,
): void {
  const { s, l } = car.course;
  const speed = Math.hypot(car.longitudinalSpeed, car.lateralSpeed);
  readCells(road, s, speed, l - lateralOf(lane, s), lane, false, ws, domain, PLANNED_DRIVER.lookahead);
}

/**
 * The speed `driver`'s plan over the road last read into `ws` (`readRoadAhead`) allows `distance` metres ahead of the
 * vehicle moving at `speed` (within the planned cells; beyond them, at the last node), its cornering speeds cached in
 * `cornering`.
 */
export function plannedSpeedAhead(
  driver: PlannedDriver,
  ws: Workspace,
  cornering: Cornering,
  domain: DrivingDomain,
  speed: number,
  distance: number,
): number {
  const u = plannedUtilization(driver.utilization);
  readCornering(driver, u, ws, cornering);
  readCorners(driver, ws, cornering);
  forwardPass(driver.limits, ws, speed, u);
  const { terminalClearance, responseSeconds } = PLANNED_DRIVER;
  const terminal = domain.terminal === null ? Infinity : domain.terminal - terminalClearance - speed * responseSeconds;
  backwardPass(driver.limits, ws, u, ws.free, terminal, 0, Infinity, Infinity);
  const at = ws.stations[0]! + distance;
  for (let j = 1; j <= ws.count; j++)
    if (ws.stations[j]! >= at) {
      const a = ws.stations[j - 1]!,
        t = (at - a) / (ws.stations[j]! - a);
      return Math.sqrt(ws.free[j - 1]! + t * (ws.free[j]! - ws.free[j - 1]!));
    }
  return Math.sqrt(ws.free[ws.count]!);
}

/**
 * The first node of the driver's plan from route station `s` moving at `speed` along `lane` within `domain`, without a
 * vehicle ahead: its station, the path length to it and the speed the plan allows there, written to `out`; null where
 * the plan has no node ahead. A `smooth` path is planned on its own curvature. Stepping from node to node at the
 * speeds it allows drives the plan's own speed profile, which times a path without the vehicle's dynamics.
 */
export function plannedNode(
  road: DriverRoad,
  s: number,
  speed: number,
  driver: PlannedDriver,
  lane: Lane,
  ws: Workspace,
  domain: DrivingDomain,
  smooth: boolean,
  out: { s: number; distance: number; speed: number },
): { s: number; distance: number; speed: number } | null {
  plan(road, s, speed, driver, lane, ws, domain, null, 0, smooth, false);
  if (ws.count === 0) return null;
  out.s = ws.stations[1]!;
  out.distance = ws.distances[1]!;
  out.speed = Math.sqrt(ws.free[1]!);
  return out;
}

/**
 * The driver's planned speed at route station `s` along `lane`, before `end` when one is given: its plan from its
 * speed cap, which no faster speed changes, in `ws`. A `smooth` path is planned on its own curvature.
 */
export function plannedSpeed(
  road: DriverRoad,
  s: number,
  driver: PlannedDriver,
  lane: Lane,
  domain: DrivingDomain,
  end: PlanEnd | null = null,
  smooth = false,
  ws = createPlannedDriverWorkspace(),
): number {
  return plan(road, s, driver.speedCap, driver, lane, ws, domain, end, 0, smooth, false).target;
}

/**
 * The square of the speed `driver` at station `s` moving at `speed` may plan now before `end`: reached at its speed
 * there, its response distance short of the end, as from planning braking over the rest.
 */
function endSpeedSquared(driver: PlannedDriver, s: number, speed: number, end: PlanEnd): number {
  const response = speed * PLANNED_DRIVER.responseSeconds;
  const margin = Math.max(0, end.s - s - end.clearance - end.gap - response);
  return behindSpeed(end, s, response) ** 2 + 2 * driver.braking * margin;
}

/**
 * The speed a driver keeps behind `end` from station `s`, `response` metres its response distance: the end's speed, or
 * nearer than the end's gap, that speed scaled by the gap it has (its footprint gap less its response distance, at
 * least 0) over the gap it wants, so that it falls back.
 */
function behindSpeed(end: PlanEnd, s: number, response: number): number {
  const gap = Math.max(0, end.s - s - end.clearance - response);
  return end.gap > 0 && gap < end.gap ? (end.speed * gap) / end.gap : end.speed;
}

/**
 * A vehicle's route speed (m/s): its velocity along the road's tangent at its route position, whose heading is
 * `roadHeading`; negative while it moves backward along the Route. Drivers see other vehicles' speeds as this.
 */
export function routeSpeed(car: VehicleDrivingRead, roadHeading: number): number {
  return car.velocityX * Math.sin(roadHeading) + car.velocityZ * Math.cos(roadHeading);
}

/** The direction a vehicle travels in (rad, as yaw): its yaw turned by its slip, read at a least forward speed. */
export function travelYaw(car: VehicleDrivingRead): number {
  return car.yaw + Math.atan2(car.lateralSpeed, Math.max(PLANNED_DRIVER.travelYawMinimumSpeed, car.longitudinalSpeed));
}

/** A planned driver's pedals and steering, written in place. */
export function createPlannedInput() {
  return { steering: 0, throttle: 0 as number | boolean, brake: 0 as number | boolean };
}

/**
 * The one pedal that asks `acceleration` (m/s² along the travel direction) of `model`'s vehicle against the resistance
 * `resistance` (m/s²: grade, rolling and cornering resistance) and its drag: the throttle by inverting the affine
 * opening-to-torque map at its gear and engine speed, else the brake as a part of the full brake force. Written to
 * `input`.
 */
export function plannedPedals(
  model: VehicleModel,
  limits: VehicleLimits,
  car: VehicleDrivingRead,
  acceleration: number,
  resistance: number,
  input: ReturnType<typeof createPlannedInput>,
  scratch = { opening: 0, wheelTorquePerOpening: 0 },
) {
  const { compiledVehicle } = model;
  const speed = Math.hypot(car.longitudinalSpeed, car.lateralSpeed);
  const force = limits.mass * (acceleration + resistance + limits.drag(speed));
  const front = compiledVehicle.frontDriveTorqueFraction;
  const wheelPerTorque =
    front / compiledVehicle.frontStation.rollingRadius + (1 - front) / compiledVehicle.rearStation.rollingRadius;
  const { opening, wheelTorquePerOpening } = openingForDriveTorque(
    compiledVehicle.powertrain,
    model.powertrain,
    car.powertrain,
    force / wheelPerTorque,
    scratch,
  );
  if (opening >= 0) {
    input.throttle = Math.min(1, opening);
    input.brake = 0;
  } else {
    input.throttle = 0;
    input.brake = clamp((-opening * wheelTorquePerOpening * wheelPerTorque) / (limits.brake * limits.mass), 0, 1);
  }
  return input;
}

/**
 * The lateral acceleration (m/s², positive to the right) that follows a path of signed curvature `curvature` (1/m,
 * positive to the right) at `speed` with the path-following error closed: `lateralError` (m, positive right of the
 * path) and `headingError` (rad, the travel direction's, positive right of the path's).
 */
function pathLateral(speed: number, curvature: number, lateralError: number, headingError: number) {
  const { pathFrequency: w, pathDamping: z, pathErrorLimit } = PLANNED_DRIVER;
  const error = clamp(lateralError, -pathErrorLimit, pathErrorLimit);
  return speed * speed * curvature - w * w * error - 2 * z * w * speed * Math.sin(headingError);
}

/**
 * The lateral acceleration (m/s², positive to the right) that takes a vehicle at `speed`, `lateralError` right of a path
 * of signed curvature `curvature` and travelling `headingError` right of it, to `aim`: by the arc there from where it is
 * and heads.
 */
function aimLateral(speed: number, curvature: number, lateralError: number, headingError: number, aim: Aim) {
  const { ahead, offset } = aim;
  const across = offset - lateralError - ahead * Math.sin(headingError);
  return speed * speed * (curvature + (2 * across) / (ahead * ahead));
}

/**
 * The steering input that asks the yaw rate of a path of signed curvature `curvature` (1/m, positive to the right) with
 * the path-following error closed: `lateralError` (m, positive right of the path) and `headingError` (rad, the travel
 * direction's, positive right of the path's). The yaw rate is inverted through the steering rule's full-input yaw rate
 * on a front surface of `grip`.
 */
export function plannedSteering(
  model: VehicleModel,
  steering: DriverSteering,
  car: VehicleDrivingRead,
  grip: number,
  curvature: number,
  lateralError: number,
  headingError: number,
): number {
  const speed = Math.max(PLANNED_DRIVER.minimumSteeringSpeed, Math.hypot(car.longitudinalSpeed, car.lateralSpeed));
  return lateralSteering(model, steering, car, grip, pathLateral(speed, curvature, lateralError, headingError));
}

/** The steering input that asks lateral acceleration `lateral` (m/s², positive to the right) on a surface of `grip`. */
function lateralSteering(
  model: VehicleModel,
  steering: DriverSteering,
  car: VehicleDrivingRead,
  grip: number,
  lateral: number,
): number {
  if (car.longitudinalSpeed <= 0) return 0;
  const speed = Math.max(PLANNED_DRIVER.minimumSteeringSpeed, Math.hypot(car.longitudinalSpeed, car.lateralSpeed));
  // The steering rule's own definition read backwards: the input is the yaw rate asked over the full input's; the
  // loads are no part of it (K, 2026-11-17).
  const full = fullSteeringYawRate(model, steering, grip, car.longitudinalSpeed, car.lateralSpeed);
  // Where the front has no turn to give (no grip, or the rack at its stop) any input asks the same: the path's side.
  return full > 0 ? clamp(lateral / speed / full, -1, 1) : Math.sign(lateral);
}

/**
 * The speed the latest plan in `ws` allows at route station `s` it reads without its end, at the first node from `from` at or
 * beyond it, written back to `from.node`: read at rising stations.
 */
export function plannedFreeSpeed(ws: Workspace, s: number, from: { node: number }): number {
  while (from.node < ws.count && ws.stations[from.node]! < s) from.node++;
  return Math.sqrt(ws.free[from.node]!);
}

/** The index of the plan's segment holding the station `ahead` metres along the path from the vehicle. */
function segmentAt(ws: Workspace, ahead: number) {
  let j = 1;
  while (j < ws.count && ws.distances[j]! < ahead) j++;
  return j;
}

/**
 * The path distance along the plan in `ws` from its first node to route station `s` (between its first and last
 * nodes), and the node from which the segment holding it runs, written to `at`.
 */
function alongPlan(ws: Workspace, s: number, at: { distance: number; node: number }) {
  let k = 1;
  while (k < ws.count && ws.stations[k]! <= s) k++;
  const a = ws.stations[k - 1]!,
    t = Math.min(1, Math.max(0, (s - a) / (ws.stations[k]! - a)));
  at.node = k - 1;
  at.distance = ws.distances[k - 1]! + t * (ws.distances[k]! - ws.distances[k - 1]!);
  return at;
}

/**
 * The driver's input along `lane` at its latest plan in `ws`, `target` its speed now: the pedals ask the plan's
 * acceleration to the node a cell ahead, closing the speed error to the plan; the steering follows the path, reading its
 * curvature a moment ahead, neutral in flight. A plan within the deadzone of standstill is a stop: the brake holds.
 * It reads the plan from where the vehicle is along it now, the plan's first node in the step it was made.
 */
export function plannedDrivingInput(
  road: DriverRoad,
  car: VehicleDrivingRead,
  driver: PlannedDriver,
  lane: Lane,
  ws: Workspace,
  aim: Aim | null = null,
): DrivingInput {
  return drivingInput(road, car, driver, lane, aim, ws, ws.plan.target);
}

/**
 * Whether the driver plans again this step: at its phase in every `replanSteps` of its steps, or when its held plan no
 * longer serves it (none, along another path, or not holding the vehicle's station `s` between its nodes). It counts
 * the step.
 */
export function replanDue(ws: Workspace, lane: Lane, s: number): boolean {
  const due =
    ws.steps % PLANNED_DRIVER.replanSteps === ws.phase ||
    ws.count === 0 ||
    ws.lane !== lane ||
    s < ws.stations[0]! ||
    s >= ws.stations[ws.count]!;
  ws.steps++;
  return due;
}

/**
 * The driver's input between its plans: along its held plan in `ws` (`replanDue`), its target the held constrained
 * plan's speed where the vehicle is now (its speed at the plan's first node the plan's speed then), interpolated in
 * speed² along the path.
 */
export function heldDrivingInput(
  road: DriverRoad,
  car: VehicleDrivingRead,
  driver: PlannedDriver,
  lane: Lane,
  ws: Workspace,
  aim: Aim | null = null,
): DrivingInput {
  const { distance, node } = alongPlan(ws, car.course.s, ws.along);
  const from = node === 0 ? ws.plan.target ** 2 : ws.constrained[node]!,
    to = ws.constrained[node + 1]!;
  const a = ws.distances[node]!,
    t = (distance - a) / (ws.distances[node + 1]! - a);
  return drivingInput(road, car, driver, lane, aim, ws, Math.sqrt(from + t * (to - from)));
}

/** The driver's input along its plan's speeds² `speeds`, `target` its speed now (`plannedDrivingInput`). */
function drivingInput(
  road: DriverRoad,
  car: VehicleDrivingRead,
  driver: PlannedDriver,
  lane: Lane,
  aim: Aim | null,
  ws: Workspace,
  target: number,
): DrivingInput {
  const { model, limits } = driver;
  const input = ws.input;
  const s = car.course.s;
  const speed = Math.hypot(car.longitudinalSpeed, car.lateralSpeed);
  const along = ws.count === 0 ? 0 : alongPlan(ws, s, ws.along).distance;
  if (ws.count === 0 || target < PLANNED_DRIVER.speedDeadzone) {
    input.throttle = 0;
    input.brake = 1;
  } else {
    const j = segmentAt(ws, along + PLANNED_DRIVER.spacing / 2);
    const i = ws.segmentCells[segmentAt(ws, along)]!;
    const n = loadFactor(ws, i, speed);
    const lateral = speed * speed * Math.abs(ws.curvatures[i]!);
    const acceleration =
      (ws.constrained[j]! - speed * speed) / (2 * Math.max(PLANNED_DRIVER.spacing / 2, ws.distances[j]! - along)) +
      (target - speed) / PLANNED_DRIVER.speedSeconds;
    const resistance =
      VEHICLE_GRAVITY * (Math.sin(ws.grades[i]!) + ws.rollings[i]! * Math.max(0, n)) +
      (n > 0 ? limits.corneringDrag(lateral, n, ws.planGrips[i]!) : 0);
    plannedPedals(model, limits, car, acceleration * limits.inertia, resistance, input, ws.pedals);
  }
  if (car.tires.front.load === 0 && car.tires.rear.load === 0) input.steering = 0;
  else {
    const here = road.coordinates.toWorld(s, lateralOf(lane, s), ws.a);
    const [x, z] = [here.x, here.z];
    const next = road.coordinates.toWorld(s + 1, lateralOf(lane, s + 1), ws.b);
    const heading = Math.atan2(next.x - x, next.z - z);
    const curvature =
      ws.count === 0
        ? 0
        : ws.curvatures[ws.segmentCells[segmentAt(ws, along + speed * PLANNED_DRIVER.curvatureSeconds)]!]!;
    const grip = road.surfaces.sample(s, car.course.l)?.gripFactor ?? 1;
    const lateralError = car.course.l - lateralOf(lane, s),
      headingError = wrapAngle(travelYaw(car) - heading);
    const pathSpeed = Math.max(PLANNED_DRIVER.minimumSteeringSpeed, speed);
    const lateral =
      aim === null
        ? pathLateral(pathSpeed, curvature, lateralError, headingError)
        : aimLateral(pathSpeed, curvature, lateralError, headingError, aim);
    input.steering = lateralSteering(model, driver.steering, car, grip, lateral);
    if (driver.drift !== null) {
      ws.steer.lateral = lateral;
      ws.steer.grip = grip;
    }
  }
  // A drift driver drives its grip input through the drift law, which drifts the corners its plan drifts.
  if (driver.drift !== null) driftDrivingInput(model, driver.drift, car, ws, ws.drift, travelYaw(car), input);
  return input;
}

/**
 * The driver's input, planning alone: no vehicle ahead constrains it (reference runs and scenario policies). It plans
 * when `replanDue`, else drives its held plan.
 */
export function samplePlannedDrivingInput(
  road: DriverRoad,
  car: VehicleDrivingRead,
  driver: PlannedDriver,
  lane: Lane,
  ws: Workspace,
  domain: DrivingDomain,
  smooth = false,
): DrivingInput {
  if (!replanDue(ws, lane, car.course.s)) return heldDrivingInput(road, car, driver, lane, ws);
  planDriving(road, car, driver, lane, ws, domain, null, smooth);
  return plannedDrivingInput(road, car, driver, lane, ws);
}

/** Steps of a traced steering path per steering lookahead, and the lookaheads it is traced over. */
const STEERING_PATH_STEPS = 16;
const STEERING_PATH_LOOKAHEADS = 4;

/** A traced steering path: forward distances along the road and the laterals reached there. */
export function createSteeringPath() {
  const samples = STEERING_PATH_STEPS * STEERING_PATH_LOOKAHEADS + 1;
  return { count: 0, distances: new Float64Array(samples), laterals: new Float64Array(samples) };
}
export type SteeringPath = ReturnType<typeof createSteeringPath>;

/**
 * The path a driver's steering takes into a lane from route station `s` and lateral `l`, travelling at `heading` (rad)
 * to the road, toward the lateral `target` gives its steering `lookahead` ahead: traced kinematically in the road's
 * frame as a pursuit, as on a straight road, over four lookaheads, in which the steering settles. Written to `path`.
 */
export function traceSteeringPath(
  path: ReturnType<typeof createSteeringPath>,
  s: number,
  l: number,
  heading: number,
  lookahead: number,
  target: (s: number) => number,
): ReturnType<typeof createSteeringPath> {
  const step = lookahead / STEERING_PATH_STEPS;
  let x = 0;
  path.distances[0] = 0;
  path.laterals[0] = l;
  for (let i = 1; i < path.distances.length; i++) {
    const toward = target(s + x + lookahead) - l;
    const curvature =
      (2 * Math.sin(Math.atan2(toward, lookahead) - heading)) /
      Math.max(PLANNED_DRIVER.minimumTargetDistance, Math.hypot(lookahead, toward));
    x += step * Math.cos(heading);
    l += step * Math.sin(heading);
    heading += curvature * step;
    path.distances[i] = x;
    path.laterals[i] = l;
  }
  path.count = path.distances.length;
  return path;
}

/** The lateral a traced steering path reaches `x` metres ahead, or null beyond the traced distance. */
export function steeringPathLateral(path: ReturnType<typeof createSteeringPath>, x: number): number | null {
  if (x <= 0) return path.laterals[0]!;
  for (let i = 1; i < path.count; i++)
    if (path.distances[i]! >= x) {
      const a = path.distances[i - 1]!;
      return path.laterals[i - 1]! + ((path.laterals[i]! - path.laterals[i - 1]!) * (x - a)) / (path.distances[i]! - a);
    }
  return null;
}

/** The farthest distance (m) along the road a steering path traced at `speed` (m/s) reaches: four lookaheads. */
export function steeringPathReach(speed: number): number {
  return STEERING_PATH_LOOKAHEADS * steeringLookahead(speed);
}

/**
 * How far ahead (m) a driver moving at `speed` (m/s) traces its steering path for: the pursuit lookahead that closes a
 * lateral error at the driver's own path-following frequency, √2·v/ω (a pursuit of lookahead L closes at ω = √2·v/L),
 * so the path its rules judge by is the path it drives; at least `minimumLookahead` and at most the plan's lookahead.
 */
export function steeringLookahead(speed: number): number {
  return Math.min(
    PLANNED_DRIVER.lookahead,
    Math.max(PLANNED_DRIVER.minimumLookahead, (Math.SQRT2 * speed) / PLANNED_DRIVER.pathFrequency),
  );
}

/** The planned drivers' terms, which the rules among vehicles read (`DriverTerms`). */
const PLANNED_TERMS: DriverTerms = Object.freeze({
  lookahead: PLANNED_DRIVER.lookahead,
  endSpeedSquared,
  traceSteering: (
    path: SteeringPath,
    s: number,
    l: number,
    heading: number,
    speed: number,
    target: (s: number) => number,
  ) => traceSteeringPath(path, s, l, heading, steeringLookahead(speed), target),
  steeringReach: steeringPathReach,
});
