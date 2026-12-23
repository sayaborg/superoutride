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
 * The planned driver's policy values ([Content and
 * gameplay](../../docs/specifications/content-and-gameplay.md#drivers)). `version` identifies the driver policy, these
 * values and the driving law that reads them; it rises with any change that alters a driver's input for the same state
 * and observations ([Calibration](../../docs/specifications/calibration.md)).
 */
export const PLANNED_DRIVER = Object.freeze({
  version: 14,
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

/** Where what is kept of the route's cell `index` lies, among that of the `CELLS` cells a driver reads. */
const slotOf = (index: number) => ((index % CELLS) + CELLS) % CELLS;

/** A driver's path and the road under it at a route station. */
interface PathPoint {
  readonly x: number;
  readonly z: number;
  /** The road's heading, height and slope. */
  readonly heading: number;
  readonly y: number;
  readonly dYdS: number;
}

/**
 * A stretch of a driver's path over a cell of the route, `spacing` metres of it or what the planning domain leaves of
 * them. The road, the path and the stretch's ends decide it alone.
 */
interface Cell {
  readonly start: number;
  readonly end: number;
  /** Its path's point at its end, where the next cell starts. */
  readonly to: PathPoint;
  /** The path's length over it, and the heading of its chord. */
  readonly length: number;
  readonly chord: number;
  /**
   * The road's heading change along it over the path's length: the curvature of a path at a steady lateral, which a
   * change of lane does not add to.
   */
  readonly roadCurvature: number;
  /** The grade angle and the vertical curvature. */
  readonly grade: number;
  readonly vertical: number;
  /** The grip factor and the rolling resistance of the surface the path enters it on. */
  readonly grip: number;
  readonly rolling: number;
}

/** A segment of the road a driver reads ahead: what of a cell lies ahead of the vehicle, as the driver plans on it. */
interface Segment {
  cell: Cell;
  /** Its cell's slot (`slotOf`). */
  slot: number;
  /** Its end: its route station, and how far along the path from the vehicle it is. */
  end: number;
  distance: number;
  /**
   * The path's signed curvature: on a smooth path its chord's heading change from the cell before over their mean
   * length, else the road's.
   */
  curvature: number;
  /** The grip it is planned on: its cell's, or less while the vehicle is off its path. */
  grip: number;
}

/** The fastest a driver takes a segment, in speed², and what of the segment decides it. */
interface Corner {
  readonly curvature: number;
  readonly grade: number;
  readonly vertical: number;
  readonly grip: number;
  readonly rolling: number;
  readonly speed: number;
  /** A drift driver's: cornered on its tires' sliding force, and the least a steady drift holds there. */
  readonly drift: number;
  readonly leastDrift: number;
}

/**
 * The corners of the cells last planned over, for one driver at one planned utilization and speed cap. A corner is
 * read again only for a segment that would decide the same one. Plans of several utilizations over one workspace's
 * road each keep their own.
 */
export function createPlannedCornering() {
  return {
    limits: null as VehicleLimits | null,
    planned: NaN,
    speedCap: NaN,
    drift: null as DriftDriving | null,
    corners: Array.from({ length: CELLS }, (): Corner | null => null),
  };
}
type Cornering = ReturnType<typeof createPlannedCornering>;

const NO_CELL: Cell = Object.freeze({
  start: NaN,
  end: NaN,
  to: { x: 0, z: 0, heading: 0, y: 0, dYdS: 0 },
  length: 0,
  chord: 0,
  roadCurvature: 0,
  grade: 0,
  vertical: 0,
  grip: 0,
  rolling: 0,
});

/**
 * A driver's plan workspace: the road it reads ahead, its passes and its input, all reused; and its replanning phase,
 * the step in each `replanSteps` at which it plans (any whole number, its remainder modulo `replanSteps` in
 * 0 … `replanSteps` − 1).
 */
export function createPlannedDriverWorkspace(phase = 0) {
  const nodes = () => new Float64Array(CELLS + 1);
  const free = nodes();
  return {
    // The remainder in 0 … replanSteps − 1 of any whole number, a negative one too.
    phase: ((phase % PLANNED_DRIVER.replanSteps) + PLANNED_DRIVER.replanSteps) % PLANNED_DRIVER.replanSteps,
    /** The driver's steps so far, which time its plans. */
    steps: 0,
    /** The road and the path the cells were read along, and the cells by slot. */
    road: null as DriverRoad | null,
    lane: null as Lane | null,
    cells: Array.from({ length: CELLS }, () => NO_CELL),
    /**
     * The road ahead: segments 1 to `count`, each ending at the plan's node of its number. Node 0 is the vehicle's own
     * station, where segment 0, of no length, ends.
     */
    count: 0,
    segments: Array.from({ length: CELLS + 1 }, (): Segment => ({
      cell: NO_CELL,
      slot: 0,
      end: 0,
      distance: 0,
      curvature: 0,
      grip: 0,
    })),
    cornering: createPlannedCornering(),
    /** Each segment's fastest, in speed², which the forward pass keeps within, the gear it is drifted in (0 where it is
     * gripped), and whether it is crossed in flight. */
    corners: nodes(),
    driftGears: new Uint8Array(CELLS + 1),
    flight: new Uint8Array(CELLS + 1),
    /** Each node's forward, free and constrained speeds squared. */
    forward: nodes(),
    free,
    constrained: nodes(),
    /** The speeds squared the plan drives: the constrained ones behind an end, else the free. */
    driven: free,
    a: createPlanCoordinateSample(),
    b: createPlanCoordinateSample(),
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

/** The point of `road` along `lane` at route station `s`. */
function readPoint({ coordinates, height }: DriverRoad, lane: Lane, s: number): PathPoint {
  const { x, z, heading } = coordinates.toWorld(s, lateralOf(lane, s), createPlanCoordinateSample());
  const { y, dYdS } = height.sampleDifferential(s, { y: 0, dYdS: 0 });
  return { x, z, heading, y, dYdS };
}

/** The cell of `road` along `lane` from route station `start`, at the path's point `from`, to `end`. */
function readCell(road: DriverRoad, lane: Lane, start: number, from: PathPoint, end: number): Cell {
  const to = readPoint(road, lane, end);
  const dx = to.x - from.x,
    dz = to.z - from.z,
    length = Math.hypot(dx, dz),
    slope = (to.y - from.y) / (end - start);
  const material = road.surfaces.sample(start, lateralOf(lane, start));
  return {
    start,
    end,
    to,
    length,
    chord: Math.atan2(dx, dz),
    roadCurvature: wrapAngle(to.heading - from.heading) / Math.max(PLANNED_DRIVER.minimumCurvatureChord, length),
    grade: Math.atan(slope),
    vertical: (to.dYdS - from.dYdS) / (end - start) / (1 + slope * slope) ** 1.5,
    grip: material?.gripFactor ?? 0,
    rolling: material?.rollingResistance ?? 0,
  };
}

/**
 * Read the road ahead of station `s` along `lane` within `domain` into `ws`, over the lookahead, for a vehicle moving at
 * `speed`, `offset` metres off that path.
 */
function readRoad(
  road: DriverRoad,
  s: number,
  speed: number,
  offset: number,
  lane: Lane,
  smooth: boolean,
  ws: Workspace,
  domain: DrivingDomain,
): void {
  const { spacing, minimumCurvatureChord, offPathMetres, offPathLeast, offPathSeconds } = PLANNED_DRIVER;
  if (ws.road !== road || ws.lane !== lane) {
    ws.cells.fill(NO_CELL);
    ws.road = road;
    ws.lane = lane;
  }
  // The route's cell `index` within the domain, after the cell `before`; null outside it.
  const cellAt = (index: number, before: Cell | null) => {
    const start = Math.max(domain.start, index * spacing),
      end = Math.min(domain.end, (index + 1) * spacing),
      slot = slotOf(index);
    if (end <= start) return null;
    const held = ws.cells[slot]!;
    if (held.start === start && held.end === end) return held;
    const from = before?.end === start ? before.to : readPoint(road, lane, start);
    return (ws.cells[slot] = readCell(road, lane, start, from, end));
  };
  const lesserGripUntil =
    Math.abs(offset) > offPathMetres ? s + Math.max(offPathLeast, speed * offPathSeconds) : -Infinity;
  const { segments } = ws;
  segments[0]!.end = s;
  const first = Math.floor(s / spacing);
  // The cell before the vehicle's gives a smooth path's first chord.
  let before = cellAt(first - 1, null);
  ws.count = 0;
  for (let index = first; index < first + CELLS - 1; index++) {
    const cell = cellAt(index, before);
    if (cell === null) break;
    const previous = segments[ws.count]!,
      segment = segments[++ws.count]!;
    segment.cell = cell;
    segment.slot = slotOf(index);
    segment.end = cell.end;
    segment.distance = previous.distance + cell.length * ((cell.end - previous.end) / (cell.end - cell.start));
    segment.curvature =
      smooth && before !== null
        ? wrapAngle(cell.chord - before.chord) / Math.max(minimumCurvatureChord, (cell.length + before.length) / 2)
        : cell.roadCurvature;
    segment.grip =
      cell.start < lesserGripUntil
        ? Math.min(cell.grip, road.surfaces.sample(cell.start, lateralOf(lane, cell.start) + offset)?.gripFactor ?? 0)
        : cell.grip;
    before = cell;
  }
}

/** m/s²: the cell's load factor at speed `v`. */
const loadFactor = (cell: Cell, v: number) => Math.cos(cell.grade) + (v * v * cell.vertical) / VEHICLE_GRAVITY;

/** What resists a vehicle in `cell` at speed `v` and load factor `n` (per unit mass): the air, the grade and the tires. */
const resistanceOf = (limits: VehicleLimits, { grade, rolling }: Cell, v: number, n: number) =>
  limits.drag(v) + VEHICLE_GRAVITY * (Math.sin(grade) + rolling * Math.max(0, n));

/** m/s²: the most the vehicle accelerates (`drive`) or decelerates in a segment at speed `v` at utilization `u`. */
function mostAcceleration(limits: VehicleLimits, segment: Segment, v: number, u: number, drive: boolean) {
  const { cell, grip } = segment;
  const n = loadFactor(cell, v),
    lateral = v * v * Math.abs(segment.curvature),
    resistance = resistanceOf(limits, cell, v, n);
  if (!(n > 0)) return (drive ? -resistance : resistance) / limits.inertia;
  const cornering = limits.corneringDrag(lateral, n, grip);
  // The axles keep the lateral the segment asks for while they drive or brake.
  return drive
    ? (limits.driveLimit(v, u, grip, n, lateral) - resistance - cornering) / limits.inertia
    : (limits.brakeLimit(u, grip, n, lateral) + resistance + cornering) / limits.inertia;
}

/** The corner `driver` makes of a segment at its planned utilization `planned`. */
function readCorner({ limits, drift, speedCap }: PlannedDriver, planned: number, segment: Segment): Corner {
  const { curvature, grip } = segment,
    { grade, vertical, rolling } = segment.cell;
  const squaredAt = (u: number) =>
    Math.min(speedCap, limits.corneringSpeed(curvature, grade, vertical, grip, rolling, u)) ** 2;
  return {
    curvature,
    grade,
    vertical,
    grip,
    rolling,
    speed: squaredAt(planned),
    // A drift is planned on the tires' sliding force at the planned utilization, a steady drift's lateral acceleration
    // being its sliding rear tire's, `entryOver` faster: it comes in hot. It holds no slower than its least lateral
    // force allows.
    drift: drift === null ? 0 : squaredAt(planned * drift.slidingRatio * DRIFT_DRIVER.entryOver),
    leastDrift: drift === null ? 0 : leastDriftSpeed(drift, curvature, grip) ** 2,
  };
}

/** The corner `driver` makes of a segment, read where `cornering` does not hold it. */
function cornerOf(driver: PlannedDriver, cornering: Cornering, segment: Segment): Corner {
  const { cell, slot, curvature, grip } = segment;
  const held = cornering.corners[slot]!;
  if (
    held !== null &&
    held.curvature === curvature &&
    held.grade === cell.grade &&
    held.vertical === cell.vertical &&
    held.grip === grip &&
    held.rolling === cell.rolling
  )
    return held;
  return (cornering.corners[slot] = readCorner(driver, cornering.planned, segment));
}

/**
 * Write how fast `driver` takes each segment of the road in `ws`, at its planned utilization `planned`: its corner's
 * speed, or the speed it drifts it at.
 */
function planCorners(driver: PlannedDriver, planned: number, ws: Workspace, cornering: Cornering) {
  const { limits, drift, speedCap } = driver;
  if (
    cornering.limits !== limits ||
    cornering.planned !== planned ||
    cornering.speedCap !== speedCap ||
    cornering.drift !== drift
  ) {
    Object.assign(cornering, { limits, planned, speedCap, drift });
    cornering.corners.fill(null);
  }
  const { segments, count } = ws;
  for (let j = 1; j <= count; j++) {
    ws.corners[j] = cornerOf(driver, cornering, segments[j]!).speed;
    ws.driftGears[j] = 0;
  }
  if (drift !== null) planDrifts(limits, drift, ws, cornering);
}

/**
 * Write the corners a drift driver drifts over those `ws` grips. It drifts a run of segments curving one way tightly
 * enough that a steady drift holds there within its fastest drift gear's top, where its drift speed, within that top,
 * keeps at or above the least speed a steady drift holds at the run's tightest, and where the grade's pull at that
 * speed is no more than the drag and rolling resistance, so that a drift driving its rear wheels holds its speed there.
 * Over a drifted run it plans each segment's drift speed, and no faster than the run's speed up to its slowest drift,
 * in the gear that drifts at that speed.
 */
function planDrifts(limits: VehicleLimits, drift: DriftDriving, ws: Workspace, cornering: Cornering) {
  const { segments, count } = ws,
    fastest = drift.gears.at(-1)?.top;
  if (fastest === undefined) return;
  const cornerAt = (j: number) => cornering.corners[segments[j]!.slot]!;
  // Of segments `from` up to `to`, the first of the least `value`.
  const leastOf = (from: number, to: number, value: 'drift' | 'leastDrift') => {
    let least = from;
    for (let j = from + 1; j < to; j++) if (cornerAt(j)[value] < cornerAt(least)[value]) least = j;
    return least;
  };
  for (let start = 1, end = 1; start <= count; start = Math.max(end, start + 1)) {
    const side = Math.sign(segments[start]!.curvature);
    if (side === 0) continue;
    for (end = start; end <= count; end++)
      if (Math.sign(segments[end]!.curvature) !== side || cornerAt(end).leastDrift > fastest * fastest) break;
    if (end === start) continue;
    const slowest = leastOf(start, end, 'drift'),
      tightest = leastOf(start, end, 'leastDrift');
    const held = driftAtMost(drift, Math.sqrt(cornerAt(slowest).drift));
    if (held === null) continue;
    const { speed, gear } = held,
      { cell } = segments[tightest]!;
    if (speed * speed < cornerAt(tightest).leastDrift) continue;
    if (resistanceOf(limits, cell, speed, loadFactor(cell, speed)) < 0) continue;
    for (let j = start; j < end; j++) {
      ws.corners[j] = Math.min(cornerAt(j).drift, j <= slowest ? speed * speed : Infinity);
      ws.driftGears[j] = gear;
    }
  }
}

/**
 * The forward pass from speed `speed` at the vehicle's station: each node the faster of nothing and the previous node's
 * speed driven over the segment, within the segment's corner. Where the load factor reaches 0 the vehicle flies: a
 * segment crossed in flight carries speed.
 */
function forwardPass(limits: VehicleLimits, ws: Workspace, speed: number, u: number) {
  const { segments, forward } = ws;
  forward[0] = speed * speed;
  for (let j = 1; j <= ws.count; j++) {
    const segment = segments[j]!,
      from = forward[j - 1]!,
      v = Math.sqrt(from);
    const flying = !(loadFactor(segment.cell, v) > 0);
    ws.flight[j] = +flying;
    if (flying) {
      forward[j] = from;
      continue;
    }
    const length = segment.distance - segments[j - 1]!.distance;
    const driven = from + 2 * length * mostAcceleration(limits, segment, v, u, true);
    forward[j] = Math.max(0, Math.min(ws.corners[j]!, driven));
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
  if (ws.flight[j]) return next;
  const segment = ws.segments[j]!,
    before = ws.segments[j - 1]!;
  if (
    j > 1 &&
    within[j - 1]! <= next &&
    limits.drag(Math.sqrt(next)) + VEHICLE_GRAVITY * Math.sin(segment.cell.grade) >= 0
  )
    // Braking only raises the speed back from here, and the speed within is no more: it holds.
    return next;
  const length = segment.distance - before.distance;
  // Where even braking speeds the vehicle up, a segment allows no more than standstill at its start.
  const braked = (from: number, distance: number) =>
    Math.max(0, from + 2 * distance * mostAcceleration(limits, segment, Math.sqrt(from), u, false));
  const v2 = braked(next, length);
  // An end inside the segment brakes from its own station.
  return stop > before.end && stop < segment.end
    ? Math.min(v2, braked(end, ((stop - before.end) / (segment.end - before.end)) * length))
    : v2;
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
  const bounded = (j: number, v2: number) => (ws.segments[j]!.end >= stop ? Math.min(v2, end) : v2);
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
  readRoad(road, s, speed, offset, lane, smooth, ws, domain);
  planCorners(driver, u, ws, ws.cornering);
  forwardPass(limits, ws, speed, u);
  ws.plan.speed = speed;
  ws.plan.terminal = domain.terminal ?? Infinity;
  ws.plan.free = ws.plan.target = Math.min(freePass(limits, ws, u, domain, speed), driver.speedCap);
  ws.driven = ws.free;
  return ws.plan;
}

/** Bound the plan `driver` has just made in `ws` by `end`: one more backward pass, within the free speeds. */
export function planBehind(driver: PlannedDriver, ws: Workspace, end: PlanEnd): void {
  const s = ws.segments[0]!.end,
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
 * without a vehicle ahead (`plannedSpeedAhead`), which share it.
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
  readRoad(road, s, speed, l - lateralOf(lane, s), lane, false, ws, domain);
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
  planCorners(driver, u, ws, cornering);
  forwardPass(driver.limits, ws, speed, u);
  freePass(driver.limits, ws, u, domain, speed);
  const { segments } = ws,
    at = segments[0]!.end + distance;
  for (let j = 1; j <= ws.count; j++)
    if (segments[j]!.end >= at) {
      const a = segments[j - 1]!.end,
        t = (at - a) / (segments[j]!.end - a);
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
  out.s = ws.segments[1]!.end;
  out.distance = ws.segments[1]!.distance;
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
    end: ws.segments[ws.count]!.end,
    speedAt(s) {
      while (node < ws.count && ws.segments[node]!.end < s) node++;
      return Math.sqrt(ws.free[node]!);
    },
    allows: (end) => endSpeedSquared(driver, ws.segments[0]!.end, ws.plan.speed, end),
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
  const { opening, wheelTorquePerOpening } = openingForDriveTorque(
    model.compiledVehicle.powertrain,
    model.powertrain,
    car.powertrain,
    (limits.mass * force) / limits.forcePerTorque,
    scratch,
  );
  if (opening >= 0) {
    input.throttle = Math.min(1, opening);
    input.brake = 0;
  } else {
    input.throttle = 0;
    input.brake = clamp(
      (-opening * wheelTorquePerOpening * limits.forcePerTorque) / (limits.brake * limits.mass),
      0,
      1,
    );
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

/** The plan's segment holding the point `ahead` metres along the path from the vehicle's place when it was made. */
export function segmentAt({ segments, count }: Pick<Workspace, 'segments' | 'count'>, ahead: number): number {
  let j = 1;
  while (j < count && segments[j]!.distance < ahead) j++;
  return j;
}

/**
 * The path distance along the plan in `ws` from its first node to route station `s` (between its first and last
 * nodes), and the node from which the segment holding it runs, written to `at`.
 */
function alongPlan({ segments, count }: Workspace, s: number, at: { distance: number; node: number }) {
  let k = 1;
  while (k < count && segments[k]!.end <= s) k++;
  const a = segments[k - 1]!,
    b = segments[k]!,
    t = Math.min(1, Math.max(0, (s - a.end) / (b.end - a.end)));
  at.node = k - 1;
  at.distance = a.distance + t * (b.distance - a.distance);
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
    s < ws.segments[0]!.end ||
    s >= ws.segments[ws.count]!.end;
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
  const a = ws.segments[node]!.distance,
    t = (distance - a) / (ws.segments[node + 1]!.distance - a);
  return drivingInput(road, car, driver, lane, aim, ws, Math.sqrt(from + t * (to - from)));
}

/**
 * Steer the vehicle along `lane` by its plan in `ws`, `along` metres along it: the input, neutral in flight,
 * and the lateral acceleration it asks of the tires (m/s², no more than its full input reaches; 0 in flight).
 */
function steer(
  road: DriverRoad,
  car: VehicleDrivingRead,
  driver: PlannedDriver,
  lane: Lane,
  aim: Aim | null,
  ws: Workspace,
  along: number,
): { readonly steering: number; readonly cornering: number } {
  if (car.tires.front.load === 0 && car.tires.rear.load === 0) return STRAIGHT;
  const { model } = driver,
    { s, l } = car.course,
    speed = Math.hypot(car.longitudinalSpeed, car.lateralSpeed),
    pathSpeed = Math.max(PLANNED_DRIVER.minimumSteeringSpeed, speed);
  const here = road.coordinates.toWorld(s, lateralOf(lane, s), ws.a),
    next = road.coordinates.toWorld(s + 1, lateralOf(lane, s + 1), ws.b),
    heading = Math.atan2(next.x - here.x, next.z - here.z);
  // A turn of the steering from straight to its full input is centred on the change of curvature it follows.
  const turning = speed / model.actuator.steering.applyRate / 2,
    curvature = ws.count === 0 ? 0 : ws.segments[segmentAt(ws, along + turning)]!.curvature;
  const lateralError = l - lateralOf(lane, s),
    headingError = wrapAngle(travelYaw(car) - heading);
  const lateral =
    aim === null
      ? pathLateral(pathSpeed, curvature, lateralError, headingError)
      : aimLateral(pathSpeed, curvature, lateralError, headingError, aim);
  const grip = road.surfaces.sample(s, l)?.gripFactor ?? 1,
    full = fullSteeringYawRate(model, driver.steering, grip, car.longitudinalSpeed, car.lateralSpeed),
    steering = lateralSteering(car, full, lateral);
  ws.steer.lateral = lateral;
  ws.steer.grip = grip;
  return { steering, cornering: Math.abs(steering) * Math.max(0, full) * speed };
}
const STRAIGHT = Object.freeze({ steering: 0, cornering: 0 });

/**
 * The force along the travel (m/s², per unit mass) that follows the plan in `ws`, `along` metres along it, from the
 * vehicle's speed to `target`, while its tires carry the lateral acceleration `cornering`.
 */
function followingForce(
  car: VehicleDrivingRead,
  driver: PlannedDriver,
  ws: Workspace,
  along: number,
  target: number,
  cornering: number,
): number {
  const { spacing, speedSeconds } = PLANNED_DRIVER,
    { model, limits } = driver,
    speed = Math.hypot(car.longitudinalSpeed, car.lateralSpeed);
  const { cell, grip } = ws.segments[segmentAt(ws, along)]!,
    n = loadFactor(cell, speed);
  // To the node a cell ahead, closing the speed error to the plan.
  const j = segmentAt(ws, along + spacing / 2);
  const acceleration =
    (ws.driven[j]! - speed * speed) / (2 * Math.max(spacing / 2, ws.segments[j]!.distance - along)) +
    (target - speed) / speedSeconds;
  const force =
    acceleration * limits.inertia +
    (resistanceOf(limits, cell, speed, n) + (n > 0 ? limits.corneringDrag(cornering, n, grip) : 0));
  // A drift driver slides its tires, and holds their spin by its own law.
  if (driver.drift !== null) return force;
  // A grip driver's drive leaves the tires the lateral the steering asks of them; its brake, which lowers that lateral
  // with the speed, takes their whole force. An engine a slipping clutch still lifts to its launch speed drives no tire
  // yet.
  const u = plannedUtilization(driver.utilization),
    { clutchLocked, engineRpm } = car.powertrain,
    launching = !clutchLocked && engineRpm < model.compiledVehicle.powertrain.peakTorqueRpm;
  return clamp(
    force,
    -limits.brakeLimit(u, grip, n, 0),
    launching ? Infinity : limits.driveLimit(speed, u, grip, n, cornering),
  );
}

/** The driver's input along its plan in `ws`, `target` its speed now (`plannedDrivingInput`). */
function drivingInput(
  road: DriverRoad,
  car: VehicleDrivingRead,
  driver: PlannedDriver,
  lane: Lane,
  aim: Aim | null,
  ws: Workspace,
  target: number,
): DrivingInput {
  const { model, limits, drift } = driver,
    { input } = ws;
  const along = ws.count === 0 ? 0 : alongPlan(ws, car.course.s, ws.along).distance;
  const { steering, cornering } = steer(road, car, driver, lane, aim, ws, along);
  input.steering = steering;
  if (ws.count === 0 || target < PLANNED_DRIVER.speedDeadzone) {
    input.throttle = 0;
    input.brake = 1;
  } else plannedPedals(model, limits, car, followingForce(car, driver, ws, along, target, cornering), input, ws.pedals);
  // A drift driver drives its grip input through the drift law, which drifts the corners its plan drifts.
  if (drift !== null) {
    ws.steer.along = along;
    ws.steer.target = target;
    ws.steer.travel = travelYaw(car);
    driftDrivingInput(model, drift, car, ws, ws.drift, input);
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
