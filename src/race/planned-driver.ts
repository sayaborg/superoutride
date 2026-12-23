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
  DRIFT_DRIVER,
  driftDrivingInput,
  driftAtMost,
  leastDriftSpeed,
  type DriftDriving,
  type DriftState,
  type DriftSteer,
} from './drift-driving.js';

/**
 * The planned driver's policy values ([Content and gameplay](../../docs/content-and-gameplay.md#drivers)). `version`
 * identifies the driver policy, these values and the driving law that reads them; it rises with any change that alters a
 * driver's input for the same state and observations ([Calibration](../../docs/calibration.md)).
 */
export const PLANNED_DRIVER = Object.freeze({
  version: 13,
  /**
   * Every planned driver's one steering rule, a driver's aid and not physics: the centre reference, full steering
   * input reaching the front tire's whole lateral force bound. It is independent of the driver's utilization, which
   * plans speed alone. Its rule drives with wheel slip protection on, both TCS and MSR and ABS, another aid on its
   * input side.
   */
  steering: createSteeringRule('center', 1),
  /** Metres: how far ahead the speed plan reaches, over cells of `spacing` metres. */
  lookahead: 480,
  spacing: 5,
  /** Seconds: the time in which the pedals close a speed error to the plan. */
  speedSeconds: 0.5,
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
 * An end of a driver's plan, which its way among the others hands it: at most `speed` (m/s, not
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
 * its planned utilization on level ground of unit grip), its driving style and its style's steering rule on its
 * vehicle. Its builder decides the rest.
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
  const free = nodes();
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
    /** The path's point and the road's heading at the cell's end, the chord's length, and the cell's grade angle,
     * vertical curvature, grip factor and rolling resistance. */
    x: cells(),
    z: cells(),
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
    free,
    constrained: nodes(),
    /** The speeds squared the plan drives: the constrained ones behind an end, else the free. */
    driven: free,
    a: createPlanCoordinateSample(),
    b: createPlanCoordinateSample(),
    target: createPlanCoordinateSample(),
    differential: { y: 0, dYdS: 0 },
    pedals: { opening: 0, wheelTorquePerOpening: 0 },
    /**
     * The latest plan: the speed it was made at, its speed now without its end (`free`) and with it (`target`), in
     * m/s, and the route station of its domain's terminal, where it stops (Infinity for none).
     */
    plan: { speed: 0, free: 0, target: 0, terminal: Infinity },
    input: {
      steering: 0,
      throttle: 0 as number | boolean,
      brake: 0 as number | boolean,
      holdGear: false,
      handbrake: false,
    },
    along: { distance: 0, node: 0 },
    /** What a drift driver remembers of its vehicle, and what the drift law is asked this step. */
    drift: { sideslip: NaN } as DriftState,
    steer: { along: 0, target: 0, travel: 0, lateral: 0, grip: 1 } as DriftSteer,
  };
}
type Workspace = ReturnType<typeof createPlannedDriverWorkspace>;

/**
 * Forget a driver's plan and its own state of its vehicle, which then plans and drives on afresh: after a recovery, which
 * places it elsewhere at rest.
 */
export function resetPlannedDriving(ws: Workspace): void {
  ws.count = 0;
  ws.drift.sideslip = NaN;
}

/**
 * Write the cells from the one holding station `s` through the lookahead beyond it, within `domain`: geometry
 * where the cache misses, then curvatures, the grips planned on and the plan's segments.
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
): void {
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
  const last = first + CELLS - 1;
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
      const slope = (ws.differential.y - yA) / (bS - aS);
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
 * the drag and rolling resistance, so that a drift driving its rear wheels holds its speed there. Over a drifted
 * corner it plans each segment's drift speed, and no faster than the corner's speed up to its slowest drift, in the gear
 * that drifts at that speed.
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
    if (gear !== 0 && speed * speed >= cornering.leastDrifts[i]! && holds)
      for (let j = start; j < end; j++) {
        ws.corners[j] = Math.min(cornering.drifts[ws.segmentCells[j]!]!, j <= slowest ? speed * speed : Infinity);
        ws.driftGears[j] = gear;
      }
    start = end;
  }
}

/**
 * The forward pass from speed `speed` at the vehicle's station: each node the faster of nothing and the previous node's
 * speed driven over the segment, within the segment's cornering speed (`ws.corners`). Where the load factor reaches 0
 * the vehicle flies: a segment crossed in flight carries speed.
 */
function forwardPass(limits: VehicleLimits, ws: Workspace, speed: number, u: number) {
  ws.forward[0] = speed * speed;
  for (let j = 1; j <= ws.count; j++) {
    const i = ws.segmentCells[j]!;
    const v = Math.sqrt(ws.forward[j - 1]!);
    const flying = !(loadFactor(ws, i, v) > 0);
    ws.flight[j] = +flying;
    if (flying) {
      ws.forward[j] = ws.forward[j - 1]!;
      continue;
    }
    const a = cellAcceleration(limits, ws, i, v, u, true);
    const segment = ws.distances[j]! - ws.distances[j - 1]!;
    ws.forward[j] = Math.max(0, Math.min(ws.corners[j]!, ws.forward[j - 1]! + 2 * segment * a));
  }
}

/**
 * One segment of the backward pass: the speed² node `j - 1` allows braking back from speed² `next` at node `j` and from
 * the end inside the segment, before the speed `within` there limits it.
 */
function backwardStep(
  limits: VehicleLimits,
  ws: Workspace,
  u: number,
  j: number,
  next: number,
  within: Float64Array,
  stop: number,
  end: number,
) {
  const i = ws.segmentCells[j]!;
  if (ws.flight[j]) return next;
  if (j > 1 && within[j - 1]! <= next && limits.drag(Math.sqrt(next)) + VEHICLE_GRAVITY * Math.sin(ws.grades[i]!) >= 0)
    // Braking only raises the speed back from here, and the speed within is no more: it holds.
    return next;
  const segment = ws.distances[j]! - ws.distances[j - 1]!;
  // Where even braking speeds the vehicle up, a segment allows no more than standstill at its start.
  const braked = (from: number, distance: number) =>
    Math.max(0, from + 2 * distance * cellAcceleration(limits, ws, i, Math.sqrt(from), u, false));
  const v2 = braked(next, segment);
  // An end inside the segment brakes from its own station.
  const from = ws.stations[j - 1]!,
    to = ws.stations[j]!;
  return stop > from && stop < to ? Math.min(v2, braked(end, ((stop - from) / (to - from)) * segment)) : v2;
}

/**
 * The backward pass into `out` from one end: at or beyond station `stop` (Infinity for none) at most speed² `end`,
 * braked back over each segment within the speeds² `within`; a segment crossed in flight carries speed back. A plan
 * with two ends passes once from each, the second within the first's speeds. Returns the speed the end allows now: the
 * backward bound at the vehicle's station, which its own speed does not limit.
 */
function backwardPass(
  limits: VehicleLimits,
  ws: Workspace,
  u: number,
  within: Float64Array,
  out: Float64Array,
  stop: number,
  end: number,
) {
  const n = ws.count;
  const bounded = (j: number, v2: number) => (ws.stations[j]! >= stop ? Math.min(v2, end) : v2);
  out[n] = bounded(n, within[n]!);
  let allowed = out[0]!;
  for (let j = n; j >= 1; j--) {
    const v2 = backwardStep(limits, ws, u, j, out[j]!, within, stop, end);
    if (j === 1) allowed = bounded(0, v2);
    out[j - 1] = bounded(j - 1, Math.min(within[j - 1]!, v2));
  }
  return Math.sqrt(allowed);
}

/** The free plan's backward pass in `ws`, moving at `speed`: from `domain`'s terminal, short of it by its response. */
function freePass(limits: VehicleLimits, ws: Workspace, u: number, domain: DrivingDomain, speed: number) {
  const { terminalClearance, responseSeconds } = PLANNED_DRIVER;
  const stop = domain.terminal === null ? Infinity : domain.terminal - terminalClearance - speed * responseSeconds;
  return backwardPass(limits, ws, u, ws.forward, ws.free, stop, 0);
}

/**
 * The free speed plan at station `s` moving at `speed` along `lane` within `domain`: the forward pass, then the backward
 * pass from the terminal. The plan's speed now, like every node's, keeps within the driver's speed cap; a cell's
 * cornering speed bounds the node at its end. `planBehind` then bounds the plan by an end, where the driver's way makes
 * one.
 */
function plan(
  road: DriverRoad,
  s: number,
  speed: number,
  driver: PlannedDriver,
  lane: Lane,
  ws: Workspace,
  domain: DrivingDomain,
  offset: number,
  smooth: boolean,
) {
  const { limits } = driver;
  const u = plannedUtilization(driver.utilization);
  readCells(road, s, speed, offset, lane, smooth, ws, domain);
  readCornering(driver, u, ws, ws.cornering);
  readCorners(driver, ws, ws.cornering);
  forwardPass(limits, ws, speed, u);
  ws.plan.speed = speed;
  ws.plan.terminal = domain.terminal ?? Infinity;
  ws.plan.free = ws.plan.target = Math.min(freePass(limits, ws, u, domain, speed), driver.speedCap);
  ws.driven = ws.free;
  return ws.plan;
}

/** Bound the plan `driver` has just made in `ws` by `end`: one more backward pass, within the free speeds. */
export function planBehind(driver: PlannedDriver, ws: Workspace, end: PlanEnd): void {
  const s = ws.stations[0]!,
    response = ws.plan.speed * PLANNED_DRIVER.responseSeconds,
    u = plannedUtilization(driver.utilization),
    stop = end.s - end.clearance - end.gap - response;
  const allowed = backwardPass(driver.limits, ws, u, ws.free, ws.constrained, stop, behindSpeed(end, s, response) ** 2);
  ws.plan.target = Math.min(ws.plan.free, allowed);
  ws.driven = ws.constrained;
}

/**
 * The driver's free plan now, at the vehicle's station and speed along `lane`: its speed now (borrowed from the
 * workspace). A `smooth` path (the racing line) is planned on its own curvature, any other on the road's at its lateral.
 */
export function planDriving(
  road: DriverRoad,
  car: VehicleDrivingRead,
  driver: PlannedDriver,
  lane: Lane,
  ws: Workspace,
  domain: DrivingDomain,
  smooth = false,
): { readonly free: number; readonly target: number } {
  const { s, l } = car.course;
  const speed = Math.hypot(car.longitudinalSpeed, car.lateralSpeed);
  return plan(road, s, speed, driver, lane, ws, domain, l - lateralOf(lane, s), smooth);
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
  readCells(road, s, speed, l - lateralOf(lane, s), lane, false, ws, domain);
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
  freePass(driver.limits, ws, u, domain, speed);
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
  plan(road, s, speed, driver, lane, ws, domain, 0, smooth);
  if (ws.count === 0) return null;
  out.s = ws.stations[1]!;
  out.distance = ws.distances[1]!;
  out.speed = Math.sqrt(ws.free[1]!);
  return out;
}

/**
 * The driver's planned speed at route station `s` along `lane`: its free plan from its speed cap, which no faster speed
 * changes, in `ws`. A `smooth` path is planned on its own curvature.
 */
export function plannedSpeed(
  road: DriverRoad,
  s: number,
  driver: PlannedDriver,
  lane: Lane,
  domain: DrivingDomain,
  smooth = false,
  ws = createPlannedDriverWorkspace(),
): number {
  return plan(road, s, driver.speedCap, driver, lane, ws, domain, 0, smooth).free;
}

/**
 * A driver's free plan as its way reads it, the speeds it plans together with where they end: the last station planned,
 * the speed planned at a station (read at rising stations), and the speed² it may plan now before an end.
 */
export interface FreePlan {
  readonly end: number;
  speedAt(s: number): number;
  allows(end: PlanEnd): number;
}

/** The free plan `driver` has just made in `ws`. */
export function freePlan(driver: PlannedDriver, ws: Workspace): FreePlan {
  let node = 0;
  return {
    end: ws.stations[ws.count]!,
    speedAt(s) {
      while (node < ws.count && ws.stations[node]! < s) node++;
      return Math.sqrt(ws.free[node]!);
    },
    allows: (end) => endSpeedSquared(driver, ws.stations[0]!, ws.plan.speed, end),
  };
}

/**
 * The square of the speed `driver` at station `s` moving at `speed` may plan now before `end`: reached at its speed
 * there, its response distance short of the end, as from planning braking over the rest.
 */
export function endSpeedSquared(driver: PlannedDriver, s: number, speed: number, end: PlanEnd): number {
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
 * The one pedal that asks `model`'s tires for the force `force` along the travel (m/s², per unit mass, drive positive):
 * the throttle by inverting the affine opening-to-torque map at its gear and engine speed, else the brake as a part of
 * the full brake force. Written to `input`.
 */
export function plannedPedals(
  model: VehicleModel,
  limits: VehicleLimits,
  car: VehicleDrivingRead,
  force: number,
  input: ReturnType<typeof createPlannedInput>,
  scratch = { opening: 0, wheelTorquePerOpening: 0 },
) {
  const { compiledVehicle } = model;
  const front = compiledVehicle.frontDriveTorqueFraction;
  const wheelPerTorque =
    front / compiledVehicle.frontStation.rollingRadius + (1 - front) / compiledVehicle.rearStation.rollingRadius;
  const { opening, wheelTorquePerOpening } = openingForDriveTorque(
    compiledVehicle.powertrain,
    model.powertrain,
    car.powertrain,
    (limits.mass * force) / wheelPerTorque,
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
  const full = fullSteeringYawRate(model, steering, grip, car.longitudinalSpeed, car.lateralSpeed);
  return lateralSteering(car, full, pathLateral(speed, curvature, lateralError, headingError));
}

/**
 * The steering input that asks lateral acceleration `lateral` (m/s², positive to the right) where full input asks the yaw
 * rate `full`: the steering rule's own definition read backwards, the loads no part of it (K, 2026-11-17).
 */
function lateralSteering(car: VehicleDrivingRead, full: number, lateral: number): number {
  if (car.longitudinalSpeed <= 0) return 0;
  const speed = Math.max(PLANNED_DRIVER.minimumSteeringSpeed, Math.hypot(car.longitudinalSpeed, car.lateralSpeed));
  // Where the front has no turn to give (no grip, or the rack at its stop) any input asks the same: the path's side.
  return full > 0 ? clamp(lateral / speed / full, -1, 1) : Math.sign(lateral);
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
  const from = node === 0 ? ws.plan.target ** 2 : ws.driven[node]!,
    to = ws.driven[node + 1]!;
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
  const i = ws.count === 0 ? -1 : ws.segmentCells[segmentAt(ws, along)]!;
  // The lateral acceleration the steering asks of the tires: none in flight, and no more than its full input reaches.
  let cornering = 0;
  if (car.tires.front.load === 0 && car.tires.rear.load === 0) input.steering = 0;
  else {
    const here = road.coordinates.toWorld(s, lateralOf(lane, s), ws.a);
    const [x, z] = [here.x, here.z];
    const next = road.coordinates.toWorld(s + 1, lateralOf(lane, s + 1), ws.b);
    const heading = Math.atan2(next.x - x, next.z - z);
    // A turn of the steering from straight to its full input is centred on the change of curvature it follows.
    const turning = speed / model.actuator.steering.applyRate / 2;
    const curvature = i < 0 ? 0 : ws.curvatures[ws.segmentCells[segmentAt(ws, along + turning)]!]!;
    const grip = road.surfaces.sample(s, car.course.l)?.gripFactor ?? 1;
    const lateralError = car.course.l - lateralOf(lane, s),
      headingError = wrapAngle(travelYaw(car) - heading);
    const pathSpeed = Math.max(PLANNED_DRIVER.minimumSteeringSpeed, speed);
    const lateral =
      aim === null
        ? pathLateral(pathSpeed, curvature, lateralError, headingError)
        : aimLateral(pathSpeed, curvature, lateralError, headingError, aim);
    const full = fullSteeringYawRate(model, driver.steering, grip, car.longitudinalSpeed, car.lateralSpeed);
    input.steering = lateralSteering(car, full, lateral);
    cornering = Math.abs(input.steering) * Math.max(0, full) * speed;
    if (driver.drift !== null) {
      ws.steer.lateral = lateral;
      ws.steer.grip = grip;
    }
  }
  if (i < 0 || target < PLANNED_DRIVER.speedDeadzone) {
    input.throttle = 0;
    input.brake = 1;
  } else {
    const j = segmentAt(ws, along + PLANNED_DRIVER.spacing / 2);
    const u = plannedUtilization(driver.utilization),
      n = loadFactor(ws, i, speed),
      grip = ws.planGrips[i]!;
    const acceleration =
      (ws.driven[j]! - speed * speed) / (2 * Math.max(PLANNED_DRIVER.spacing / 2, ws.distances[j]! - along)) +
      (target - speed) / PLANNED_DRIVER.speedSeconds;
    const resistance =
      limits.drag(speed) +
      VEHICLE_GRAVITY * (Math.sin(ws.grades[i]!) + ws.rollings[i]! * Math.max(0, n)) +
      (n > 0 ? limits.corneringDrag(cornering, n, grip) : 0);
    let force = acceleration * limits.inertia + resistance;
    // A grip driver's drive leaves the tires the lateral the steering asks of them; its brake, which lowers that lateral
    // with the speed, takes their whole force. An engine a slipping clutch still lifts to its launch speed drives no tire
    // yet. A drift driver slides its tires, and holds their spin by its own law.
    if (driver.drift === null) {
      const { clutchLocked, engineRpm } = car.powertrain;
      const launching = !clutchLocked && engineRpm < model.compiledVehicle.powertrain.peakTorqueRpm;
      const most = launching ? Infinity : limits.driveLimit(speed, u, grip, n, cornering);
      force = clamp(force, -limits.brakeLimit(u, grip, n, 0), most);
    }
    plannedPedals(model, limits, car, force, input, ws.pedals);
  }
  // A drift driver drives its grip input through the drift law, which drifts the corners its plan drifts.
  if (driver.drift !== null) {
    ws.steer.along = along;
    ws.steer.target = target;
    ws.steer.travel = travelYaw(car);
    driftDrivingInput(model, driver.drift, car, ws, ws.drift, input);
  }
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
  planDriving(road, car, driver, lane, ws, domain, smooth);
  return plannedDrivingInput(road, car, driver, lane, ws);
}
