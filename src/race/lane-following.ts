import { LINE, type DriverIntent } from './course-lane-field.js';
import type { RouteFootprint } from './body-contacts.js';
import {
  PLANNED_DRIVER,
  steeringLookahead,
  createSteeringPath,
  steeringPathLateral,
  type DrivingDomain,
  type PlanEnd,
  type PlannedDriver,
  type SteeringPath,
} from './planned-driver.js';

/**
 * A present vehicle as drivers see it: its route footprint, speed (m/s), travel direction, the lateral it is heading
 * for at its station (`target`: its driver's target lateral, or its own lateral while the player drives it) and the
 * driver driving it (null while the player drives it, and for a standing object), and whether it is a standing
 * object, which drivers see only where it is fixed. The race writes it; drivers only read.
 */
export interface VehicleSighting extends RouteFootprint {
  readonly speed: number;
  /** The direction it travels in relative to the road (rad, positive toward greater lateral). */
  readonly heading: number;
  readonly target: number;
  /**
   * The lateral it will be at at route station s: on its driver's path (a traffic driver's lane, a racing line driver's
   * line plus its offset) once it has moved onto it from where it is by its driver's least-time move, or its lateral now
   * while no driver steers it, and a standing object's lateral.
   */
  readonly path: (s: number) => number;
  readonly driver: PlannedDriver | null;
  /** Whether it is a standing roadside object: a fixed one, which no vehicle knocks aside. */
  readonly standing: boolean;
}

/**
 * Whether a vehicle at lateral `l` heading for lateral `target` is in a lane for a driver: either lateral is nearer the
 * driver's lane centre at the vehicle's station (`centre`) than `halfWidths`, half the two vehicles' widths. A vehicle
 * thus occupies both the lanes it overlaps where it is and the lane it is heading for.
 */
export function occupiesLane(l: number, target: number, centre: number, halfWidths: number): boolean {
  return Math.abs(l - centre) < halfWidths || Math.abs(target - centre) < halfWidths;
}

/**
 * The rules among vehicles' values ([Content and gameplay](../../docs/content-and-gameplay.md#drivers)): following,
 * avoiding and the path offsets. Author values, which no measured product reads: they have no version and are no part of
 * a measurement's identity ([Calibration](../../docs/calibration.md)).
 */
export const CONDUCT = Object.freeze({
  /**
   * Seconds: the following time. A driver keeps the vehicle ahead in its lane this many seconds of that vehicle's speed
   * beyond `stopGap`, and a lane is free behind it to the rear vehicle's speed times this.
   */
  followSeconds: 1.5,
  /** Metres: the footprint gap a driver leaves behind the vehicle ahead when both stand. */
  stopGap: 2,
  /**
   * m/s: how near the fastest path a racing line driver's avoiding paths count as fast as it, so that among them it
   * keeps the one nearest its target.
   */
  passingMargin: 0.15,
  /**
   * Metres: what an offset keeps beyond half the two widths from a vehicle it passes or gives room to, and beyond half
   * the driver's width from the road's edge.
   */
  clearance: 0.5,
  edgeClearance: 0.3,
  /**
   * A change of offset blends over at least this many seconds of the driver's speed, and at least `blendLeast` metres
   * (`moveLength`).
   */
  blendSeconds: 1.5,
  blendLeast: 30,
  /** Metres: the resolution of the offset a driver heads for, so that a slowly moving target retargets seldom. */
  resolution: 0.25,
});

/**
 * A side beside a vehicle: the vehicle, which side of it (-1 toward lesser lateral) and the room the side keeps from
 * its path, half the two widths plus `clearance`.
 */
export interface Beside {
  readonly vehicle: VehicleSighting;
  readonly side: -1 | 1;
  readonly room: number;
}

// The vehicles whose paths are being read, so that paths beside each other in a ring end.
const reading: VehicleSighting[] = [];

/**
 * The offset from the line `line` a side `beside` a vehicle takes at route station s: along that vehicle's path. A path
 * that leads back, through sides, to a vehicle whose path is being read reads that vehicle at its lateral now.
 */
export function besideOffset(beside: Beside, line: (s: number) => number, s: number): number {
  const { vehicle } = beside;
  let l = vehicle.l;
  if (!reading.includes(vehicle)) {
    reading.push(vehicle);
    try {
      l = vehicle.path(s);
    } finally {
      reading.pop();
    }
  }
  return l + beside.side * beside.room - line(s);
}

/**
 * A least-time move of a driver's way onto its path (its goal): from route station `at`, where it lies
 * `deviation` metres from its goal and moves from it at `slope` (metres per metre along the road), its deviation's
 * change of slope keeps within `bound` (per metre: the driver's planning lateral acceleration over its speed squared),
 * first at full bound against its way (toward `sign`'s side, which is the side it comes back from) until `turn` metres on,
 * then at full bound the other way, ending on the goal `length` metres on. It takes no other value.
 */
export interface Move {
  readonly at: number;
  readonly deviation: number;
  readonly slope: number;
  readonly bound: number;
  readonly sign: number;
  readonly turn: number;
  readonly length: number;
}

/** No move: a path on its goal. */
export const ON_GOAL: Move = Object.freeze({ at: 0, deviation: 0, slope: 0, bound: 0, sign: 1, turn: 0, length: 0 });

/**
 * The least-time move onto a goal from route station `at`, `deviation` metres off it and moving from it at `slope`, its
 * change of slope within `bound`: the time-optimal control of a double integrator, full bound one way then the other.
 */
export function leastTimeMove(at: number, deviation: number, slope: number, bound: number): Move {
  if ((deviation === 0 && slope === 0) || !(bound > 0)) return ON_GOAL;
  const lead = deviation + (slope * Math.abs(slope)) / (2 * bound);
  const sign = lead > 0 ? 1 : lead < 0 ? -1 : -Math.sign(slope);
  const meet = Math.sqrt((sign * deviation + (slope * slope) / (2 * bound)) / bound);
  const turn = (sign * slope) / bound + meet;
  return Object.freeze({ at, deviation, slope, bound, sign, turn, length: turn + meet });
}

/** A move's deviation from its goal at route station s; before its start, along its slope. */
export function moveDeviation(move: Move, s: number): number {
  const x = s - move.at;
  if (x < move.turn) return move.deviation + move.slope * x - (move.sign * move.bound * x * x) / 2;
  if (x < move.length) return (move.sign * move.bound * (move.length - x) ** 2) / 2;
  return 0;
}

/**
 * The limits of the moves of `driver` at `speed` (m/s). `bound`: its planning lateral acceleration, its limit at its
 * utilization on level ground of unit grip with no longitudinal force, over its speed squared; and at most the tightest
 * curvature its steering path takes, twice over its steering lookahead (a pursuit's arc to a target abeam), which binds
 * at low speed. `least`: the least length of a move, the time its path-following law takes to come onto a path, twice
 * over that law's natural frequency (`PLANNED_DRIVER.pathFrequency`), at its speed, so that its following keeps up.
 */
export interface MoveLimits {
  readonly bound: number;
  readonly least: number;
}
export function moveLimits(driver: PlannedDriver, speed: number): MoveLimits {
  const v = Math.max(0, speed);
  return {
    bound: Math.min(driver.limits.lateralLimit(driver.utilization, 1, 1, 0) / (v * v), 2 / steeringLookahead(v)),
    least: (2 * v) / PLANNED_DRIVER.pathFrequency,
  };
}

/**
 * The least-time move onto the lateral `goal` gives along the road from route station `s` and lateral `l`, travelling
 * at `heading` (rad) to the road, within `limits`: a move shorter than their least has its bound lowered until it is as
 * long. The goal's slope is read over the plan's cell spacing.
 */
export function moveOnto(s: number, l: number, heading: number, goal: (s: number) => number, limits: MoveLimits): Move {
  const here = goal(s);
  const deviation = l - here;
  const slope = Math.tan(heading) - (goal(s + PLANNED_DRIVER.spacing) - here) / PLANNED_DRIVER.spacing;
  let move = leastTimeMove(s, deviation, slope, limits.bound);
  // A move's length goes as its bound's inverse square root, exactly so without slope: twice brings it to the least.
  for (let i = 0; i < 2 && move.length > 0 && move.length < limits.least; i++)
    move = leastTimeMove(s, deviation, slope, move.bound * (move.length / limits.least) ** 2);
  return move;
}

/**
 * A racing line driver's offset from the line: a cosine blend from `from` at route station `at` to `to` over `length`
 * metres, or, while it goes beside a vehicle (`beside`), to that side, which follows the vehicle's path (`to` is then
 * its value at the vehicle's station when it was chosen); held within the ground inside the course limits while it goes
 * beside a fixed object (`clearing`), else within the road's edge margin; and for each vehicle alongside, whether the
 * driver gives it room (it came alongside later).
 */
export interface PathOffset {
  from: number;
  to: number;
  at: number;
  length: number;
  clearing: boolean;
  beside: Beside | null;
  readonly alongside: Map<VehicleSighting, boolean>;
}

/**
 * A racing line driver's lateral at offset `shift` from the line's lateral `l`: held within the road's edge margin,
 * `margin` inside its `edges`, or no farther out than the line where the line itself lies outside it.
 */
export function heldLateral(
  l: number,
  shift: number,
  edges: { readonly left: number; readonly right: number },
  margin: number,
): number {
  return Math.min(Math.max(l, edges.right - margin), Math.max(Math.min(l, edges.left + margin), l + shift));
}

/**
 * The length (m) a move of `size` metres side to side blends over, by a driver at `speed` (m/s): `blendSeconds` of its
 * speed, at least `blendLeast`, and for a larger move long enough that the cosine blend's own lateral acceleration,
 * `speed² × size × π² / (2 × length²)` at its middle, keeps within the driver's lateral limit at its utilization on
 * level ground of unit grip with no longitudinal force.
 */
export function moveLength(driver: PlannedDriver, speed: number, size: number): number {
  const v = Math.max(0, speed);
  const lateral = driver.limits.lateralLimit(driver.utilization, 1, 1, 0);
  return Math.max(CONDUCT.blendLeast, v * CONDUCT.blendSeconds, Math.PI * v * Math.sqrt(size / (2 * lateral)));
}

/** How far a blend has gone at route station `s`, from 0 at its start to 1 at its end, by a cosine. */
export function blendWeight(offset: Pick<PathOffset, 'at' | 'length'>, s: number): number {
  const t = offset.length > 0 ? Math.min(1, Math.max(0, (s - offset.at) / offset.length)) : 1;
  return (1 - Math.cos(Math.PI * t)) / 2;
}

/** The offset a blend gives at route station `s`. */
export function pathOffsetAt(offset: Pick<PathOffset, 'from' | 'to' | 'at' | 'length'>, s: number): number {
  return offset.from + (offset.to - offset.from) * blendWeight(offset, s);
}

/** A driver's intent whose lane the driver itself changes. */
export interface LaneIntent extends DriverIntent {
  lane: number;
  at: number;
  width?: number;
  /**
   * A route station its lane is held to: where the lane ends beyond it is not the driver's concern (K, 2026-12-02: a
   * rival keeping the lane where the road not taken begins, which ends beyond the parting it leaves at). None, no hold.
   */
  until?: number;
}

/**
 * Lane following for drivers, over the race's read-only sightings of the present vehicles in station order. It owns the
 * three judgements every driver decision reads — whether a vehicle occupies a lane, which vehicle is ahead in a lane,
 * and whether the driven vehicles behind in a lane can stop for one ahead — and the decisions built from them: merging
 * where a lane ends and the racing line drivers' path offsets.
 */
export function createLaneFollowing(
  laneField: {
    targetL(s: number, intent: DriverIntent): number;
    adjacentLanes(s: number, lane: number, vehicle?: number): readonly number[];
  },
  window: Pick<DrivingDomain, 'end'>,
) {
  const { followSeconds, stopGap } = CONDUCT;
  const probe: {
    lane: number;
    at: number;
    offset: DriverIntent['offset'];
    width: DriverIntent['width'];
  } = { lane: 0, at: 0, offset: undefined, width: undefined };
  // The centre of `lane` of the driver's intent at station s.
  const centre = (intent: DriverIntent, lane: number, s: number) => {
    probe.lane = lane;
    probe.at = intent.at;
    probe.offset = lane === intent.lane ? intent.offset : undefined;
    probe.width = intent.width;
    return laneField.targetL(s, probe);
  };
  // Whether `other` occupies `lane` for the driver `self`, at other's station.
  const inLane = (self: RouteFootprint, intent: DriverIntent, lane: number, other: VehicleSighting) =>
    occupiesLane(other.l, other.target, centre(intent, lane, other.s), (other.width + self.width) / 2);
  // Half their lengths plus the follower's speed times the following time.
  const followDistance = (follower: VehicleSighting, leader: VehicleSighting) =>
    (follower.length + leader.length) / 2 + follower.speed * followSeconds;
  // The terms of the driver deciding: every vehicle whose way the rules judge has one.
  const termsOf = (self: VehicleSighting) => self.driver!.terms;
  const free = (self: VehicleSighting, intent: DriverIntent, lane: number, sightings: readonly VehicleSighting[]) => {
    for (const other of sightings) {
      if (other === self || !inLane(self, intent, lane, other)) continue;
      const ds = other.s - self.s;
      if (ds > -followDistance(other, self) && ds < followDistance(self, other)) return false;
    }
    return true;
  };
  // The end reused for the driver's plan behind the vehicle ahead, and the steering paths drivers judge their way by.
  const leader = { s: 0, clearance: 0, gap: 0, speed: 0 };
  const path = createSteeringPath(),
    rest = createSteeringPath();
  // Trace `into`: the steering path of the driver `self` into `lane`, from its own lateral and travel direction at its
  // speed, or from rest in line with the road; the steering target holds within the resident Route.
  const trace = (into: SteeringPath, self: VehicleSighting, intent: DriverIntent, lane: number, atRest: boolean) =>
    termsOf(self).traceSteering(into, self.s, self.l, atRest ? 0 : self.heading, atRest ? 0 : self.speed, (s) =>
      centre(intent, lane, Math.min(s, window.end)),
    );
  /*
   * Where another vehicle will be, and how near a driver's way passes it: the one prediction and room test the rules read.
   * Both move on at their speeds now (one moving backward stands; a standing object is a vehicle of speed 0), `other`
   * along its own path (`VehicleSighting.path`) and the driver `self` along `lateral`, its lateral at a route station. Over
   * the while the distance from the driver's centre to `other`'s, along the road, lies between `from` and `to`, from now
   * and for at most the driver's horizon from the start of that while, this is the least distance side to side between
   * them, sampled through it in time: 0 where they cross, and Infinity when that while never comes. The driver's horizon
   * is the time its steering path reaches over at its speed (at least the least steering speed).
   */
  const SAMPLES = 16;
  const separation = (
    self: VehicleSighting,
    lateral: (s: number) => number,
    other: VehicleSighting,
    from: number,
    to: number,
  ) => {
    const v = Math.max(0, self.speed),
      va = Math.max(0, other.speed);
    const d = other.s - self.s;
    let start: number, end: number;
    if (va === v) {
      if (!(d > from && d < to)) return Infinity;
      start = 0;
      end = Infinity;
    } else {
      const a = (from - d) / (va - v),
        b = (to - d) / (va - v);
      start = Math.max(0, Math.min(a, b));
      end = Math.max(a, b);
      if (end <= start) return Infinity;
    }
    const horizon = termsOf(self).steeringReach(v) / Math.max(v, PLANNED_DRIVER.minimumSteeringSpeed);
    end = Math.min(end, start + horizon);
    let least = Infinity,
      previous = NaN;
    for (let i = 0; i <= SAMPLES; i++) {
      const t = start + ((end - start) * i) / SAMPLES;
      const apart = other.path(other.s + va * t) - lateral(Math.min(self.s + v * t, window.end));
      if (apart * previous < 0) return 0;
      least = Math.min(least, Math.abs(apart));
      previous = apart;
    }
    return least;
  };
  // Half the two footprints' lengths.
  const halfLengths = (self: VehicleSighting, other: VehicleSighting) => (self.length + other.length) / 2;
  // Whether `traced`, the steering path of the driver `self` into `lane`, keeps nearer than half the two widths to
  // `other` side to side while they are level. Beyond the traced distance the path is the lane's centre there.
  const meets = (
    traced: ReturnType<typeof createSteeringPath>,
    self: VehicleSighting,
    intent: DriverIntent,
    lane: number,
    other: VehicleSighting,
  ) => {
    const along = halfLengths(self, other);
    const lateral = (s: number) => steeringPathLateral(traced, s - self.s) ?? centre(intent, lane, s);
    return separation(self, lateral, other, -along, along) < (self.width + other.width) / 2;
  };
  /*
   * Whether the side `beside` of a vehicle keeps its room from that vehicle all the while the driver `self` is level with
   * it, within the road's edge margin `margin` inside `edges` from the line `line`: where the edge holds it nearer, that
   * side is shut.
   */
  const sideHolds = (
    self: VehicleSighting,
    beside: Beside,
    line: (s: number) => number,
    edges: (s: number) => { readonly left: number; readonly right: number },
    margin: number,
  ) => {
    const along = halfLengths(self, beside.vehicle);
    const lateral = (s: number) => heldLateral(line(s), besideOffset(beside, line, s), edges(s), margin);
    return separation(self, lateral, beside.vehicle, -along, along) >= beside.room - 1e-6;
  };
  /*
   * The escape gap behind `other` for the driver `self` in `lane`: the least footprint gap from which its steering path
   * from rest into an adjacent lane passes clear of `other` side to side and stays clear; 0 when no adjacent lane does.
   * Behind a standing object a racing line driver clears it by its path instead: its gap is the greater of the two from
   * which its steering path from rest along the clearing path to either side of the object, blending from its lateral
   * to the lateral beside the object as its clearing path does, passes clear, so that it can steer by whichever side
   * opens.
   */
  const escape = (self: VehicleSighting, intent: DriverIntent, lane: number, other: VehicleSighting) => {
    const halfWidths = (self.width + other.width) / 2;
    // The first distance after which the path traced into `rest` for lateral `into` stays clear; null when it ends
    // beside `other`.
    const clearFrom = (into: number) => {
      if (Math.abs(into - other.l) < halfWidths) return null;
      let from = -1;
      for (let i = rest.count - 1; i >= 0 && Math.abs(rest.laterals[i]! - other.l) >= halfWidths; i--)
        from = rest.distances[i]!;
      return from >= 0 ? from : null;
    };
    if (other.standing && lane === LINE) {
      let greatest = 0;
      // The clearing path's blend from the driver's lateral ends half the two lengths before the object.
      const length = Math.max(0, other.s - self.s - (self.length + other.length) / 2);
      for (const side of [-1, 1]) {
        const beside = other.l + side * clearanceOf(self, other);
        termsOf(self).traceSteering(rest, self.s, self.l, 0, 0, (s) =>
          pathOffsetAt({ from: self.l, to: beside, at: self.s, length }, s),
        );
        greatest = Math.max(greatest, clearFrom(beside) ?? 0);
      }
      return greatest;
    }
    let least = Infinity;
    for (const candidate of laneField.adjacentLanes(self.s, lane, intent.width)) {
      trace(rest, self, intent, candidate, true);
      least = Math.min(least, clearFrom(centre(intent, candidate, other.s)) ?? Infinity);
    }
    return Number.isFinite(least) ? least : 0;
  };
  /*
   * The nearest vehicle ahead of the driver `self`, up to station `end`, for which `counts` holds and that occupies
   * `lane` or that the driver's steering path into it meets; null when none.
   */
  const nearestOnPath = (
    self: VehicleSighting,
    intent: DriverIntent,
    lane: number,
    sightings: readonly VehicleSighting[],
    counts: (other: VehicleSighting) => boolean,
    end = Infinity,
  ): VehicleSighting | null => {
    // The steering path is traced once a vehicle within its reach needs it; beyond its reach it is the lane's centre,
    // which only a vehicle in the lane meets.
    const reach = termsOf(self).steeringReach(self.speed);
    let traced = false;
    for (const other of sightings) {
      if (other === self || other.s <= self.s || !counts(other)) continue;
      if (other.s > end) break;
      if (inLane(self, intent, lane, other)) return other;
      if (other.s - self.s - (self.length + other.length) / 2 < reach) {
        if (!traced) trace(path, self, intent, lane, false);
        traced = true;
        if (meets(path, self, intent, lane, other)) return other;
      }
    }
    return null;
  };
  /*
   * The vehicle ahead in `lane` for the driver `self`: the nearest one ahead that occupies that lane, or that the
   * driver's steering path into it meets. A driver keeps its escape gap behind it when it passes, or when that vehicle
   * is a standing object, which ends the lane. Null when none.
   */
  // The sighting of the latest vehicle ahead found.
  let aheadSighting: VehicleSighting | null = null;
  const every = () => true;
  const ahead = (
    self: VehicleSighting,
    intent: DriverIntent,
    lane: number,
    sightings: readonly VehicleSighting[],
  ): PlanEnd | null => {
    const nearest = nearestOnPath(self, intent, lane, sightings, every);
    aheadSighting = nearest;
    if (!nearest) return null;
    // A vehicle ahead moving backward along the Route is planned for as a stopped one.
    leader.s = nearest.s;
    leader.speed = Math.max(0, nearest.speed);
    leader.clearance = (self.length + nearest.length) / 2;
    // The gap: the stop gap plus the following gap, or the escape gap when that is more. The escape gap matters only
    // where it could exceed the following gap: a steering path from rest settles within its reach.
    const follow = stopGap + leader.speed * followSeconds;
    leader.gap = Math.max(
      follow,
      (self.driver?.passes || nearest.standing) && follow < termsOf(self).steeringReach(0)
        ? escape(self, intent, lane, nearest)
        : 0,
    );
    return leader;
  };
  /*
   * Whether every driven vehicle behind `self` in `lane` whose driver `counts` can stop for it: its plan, seeing `self`
   * ahead at its speed, would not ask more than its own speed.
   */
  const stopping = { s: 0, clearance: 0, gap: 0, speed: 0 };
  const followersCanStop = (
    self: VehicleSighting,
    intent: DriverIntent,
    lane: number,
    sightings: readonly VehicleSighting[],
    counts: (driver: PlannedDriver) => boolean,
  ) => {
    for (const other of sightings)
      if (
        other !== self &&
        other.driver !== null &&
        other.s <= self.s &&
        counts(other.driver) &&
        inLane(self, intent, lane, other)
      ) {
        stopping.s = self.s;
        stopping.speed = Math.max(0, self.speed);
        stopping.clearance = (self.length + other.length) / 2;
        stopping.gap = stopGap + stopping.speed * followSeconds;
        // One moving backward can stop.
        const { terms } = other.driver;
        if (!(
          other.speed <= 0 || other.speed ** 2 <= terms.endSpeedSquared(other.driver, other.s, other.speed, stopping)
        ))
          return false;
      }
    return true;
  };
  // The driver's path at a candidate offset from the racing line, held within the road's edge margin as its path is,
  // for its judgements.
  const candidate = {
    lane: LINE,
    at: 0,
    value: 0,
    beside: null as Beside | null,
    line: (() => 0) as (s: number) => number,
    edges: (() => ({ left: 0, right: 0 })) as (s: number) => { readonly left: number; readonly right: number },
    margin: 0,
    offset: (s: number) => {
      const shift = candidate.beside ? besideOffset(candidate.beside, candidate.line, s) : candidate.value;
      if (shift === 0) return 0;
      const l = candidate.line(s);
      return heldLateral(l, shift, candidate.edges(s), candidate.margin) - l;
    },
  };
  // What a path keeps from a vehicle or object it passes beside: half the two widths plus `clearance`.
  const clearanceOf = (self: VehicleSighting, other: VehicleSighting) =>
    (self.width + other.width) / 2 + CONDUCT.clearance;
  // The target `offsetTarget` writes: the offset (at the vehicle's station when beside a vehicle), the side of a vehicle
  // it goes beside (null for none), whether it goes beside a fixed object, and the route station by which it must be
  // reached (Infinity for none).
  const target = { value: 0, beside: null as Beside | null, clearing: false, by: Infinity };
  type Options = {
    readonly line: (s: number) => number;
    readonly path: (s: number) => number;
    readonly edges: (s: number) => { readonly left: number; readonly right: number };
    readonly ground: (s: number) => { readonly left: number; readonly right: number };
    readonly offset: PathOffset;
    readonly lapLength: number | null;
    readonly speedBehind: (end: PlanEnd | null) => number;
  };
  /*
   * A side is taken while a vehicle alongside, or closing from behind, lies across the driver's way to lateral `to`: on
   * that side of the driver, no farther out than half the two widths beyond it.
   */
  const taken = (
    self: VehicleSighting,
    sightings: readonly VehicleSighting[],
    lapLength: number | null,
    to: number,
  ) => {
    const from = self.l,
      toward = Math.sign(to - from);
    if (toward === 0) return false;
    for (const other of sightings) {
      if (other === self || other.standing) continue;
      let ds = other.s - self.s;
      if (lapLength !== null) ds -= Math.round(ds / lapLength) * lapLength;
      const halfLengths = (self.length + other.length) / 2;
      if (ds >= halfLengths || ds <= -(halfLengths + other.speed * followSeconds)) continue;
      const halfWidths = (self.width + other.width) / 2;
      for (const l of [other.l, other.target])
        if (toward * (l - from) > 0 && toward * (l - to) < halfWidths) return true;
    }
    return false;
  };
  /*
   * A path the avoiding rule weighs: its offset from the line, whether it is held within the ground inside the course
   * limits (beside a fixed object) rather than the road's edge margin, the object it goes beside (null for the original
   * and the current path), the speed the driver's plan allows behind the vehicle ahead on it, and what blocks it: that
   * vehicle, when it holds the speed below the plan without a vehicle ahead (else null).
   */
  interface Avoidance {
    readonly value: number;
    readonly beside: Beside | null;
    readonly ground: boolean;
    readonly object: VehicleSighting | null;
    readonly speed: number;
    readonly blocker: VehicleSighting | null;
  }
  const weigh = (
    self: VehicleSighting,
    sightings: readonly VehicleSighting[],
    options: Options,
    free: number,
    value: number,
    beside: Beside | null,
    ground: boolean,
    object: VehicleSighting | null,
  ): Avoidance => {
    candidate.value = value;
    candidate.beside = beside;
    candidate.edges = ground ? options.ground : options.edges;
    const speed = options.speedBehind(ahead(self, candidate, LINE, sightings));
    candidate.edges = options.edges;
    candidate.beside = null;
    return { value, beside, ground, object, speed, blocker: speed < free ? aheadSighting : null };
  };
  /*
   * The offset from the racing line the driver `self`, which drives the line, heads for (`target`). Yielding and giving
   * room (`priorTarget`) come first and give the original path; without them it is the line. The avoiding rule then
   * keeps the original path while nothing on it holds the plan below its speed without a vehicle ahead. Else it weighs
   * the original path, the current one (the target it heads for, unless yielding or giving room holds it) and each side
   * of whatever blocks a path it weighs, the sides of what blocks those in turn, each object's once: beside it by half
   * the two widths plus `clearance`, outside both its lateral and the lateral it heads for, at the resolution outward.
   * A side is open within the road's edge margin beside a vehicle, within the ground inside the course limits beside a
   * fixed object, while no vehicle alongside or closing from behind takes it. A driver that does not pass (traffic of
   * the racing line), or that yields or gives room, weighs only fixed objects' sides: behind a vehicle it follows. A
   * side that a standing object blocks is no choice, since there the driver would only stop, though that object's sides
   * are weighed in turn; the original and the current path always are choices. Among the choices within `passingMargin`
   * of the fastest it keeps the one nearest its target, the left on a tie. While it moves to a target other than the
   * original path, it weighs so even when nothing blocks the original path, and takes that path only once the move is
   * over. Beside a standing object it reaches the side half the two lengths before it; beside a vehicle it moves over
   * its usual blend length. `line` is the racing line's lateral and `path` the driver's path now, `edges` the road's
   * edges and `ground` the ground inside the course limits, `offset` the driver's path offset, whose memory of vehicles
   * alongside this updates, `lapLength` is a circuit's lap (null elsewhere), and `speedBehind` gives the driver's plan
   * behind a vehicle ahead.
   */
  const offsetTarget = (
    intent: LaneIntent,
    self: VehicleSighting,
    sightings: readonly VehicleSighting[],
    options: Options,
  ): Readonly<typeof target> => {
    const { line, edges, ground, offset, lapLength, speedBehind } = options;
    const { resolution, passingMargin, edgeClearance } = CONDUCT;
    const prior = priorTarget(intent, self, sightings, options);
    const free = speedBehind(null);
    const original = weigh(self, sightings, options, free, prior ?? 0, null, false, null);
    target.by = Infinity;
    // Nothing blocks the original path: the driver takes it once its move to its target is over, or when that target
    // is the original path; until then it weighs as when blocked, so it keeps on to a target as fast.
    const moved = offset.length <= 0 || self.s >= offset.at + offset.length;
    const toOriginal =
      !offset.clearing && offset.beside === null && Math.round(original.value / resolution) * resolution === offset.to;
    if (original.blocker === null && (moved || toOriginal)) {
      [target.value, target.beside, target.clearing] = [original.value, null, false];
      return target;
    }
    const weighed = [original];
    // A side of a vehicle is the same path while it is beside the same vehicle on the same side, whatever its value.
    const same = (a: Beside | null, b: Beside | null) =>
      a === b || (!!a && !!b && a.vehicle === b.vehicle && a.side === b.side);
    const has = (value: number, onGround: boolean, beside: Beside | null) =>
      weighed.some((a) => (beside || a.beside ? same(a.beside, beside) : a.value === value && a.ground === onGround));
    const margin = self.width / 2 + edgeClearance;
    // The current path, beside the vehicle it goes beside while that vehicle is still seen and that side holds.
    const current =
      offset.beside && sightings.includes(offset.beside.vehicle) && sideHolds(self, offset.beside, line, edges, margin)
        ? offset.beside
        : null;
    if (prior === null && !has(offset.to, offset.clearing, current))
      weighed.push(weigh(self, sightings, options, free, offset.to, current, offset.clearing, null));
    const vehicles = prior === null && !!self.driver?.passes;
    const sided = new Set<VehicleSighting>();
    // The paths weighed grow as they go: each blocks with its own blocker.
    for (let k = 0; k < weighed.length; k++) {
      const blocker = weighed[k]!.blocker;
      if (blocker === null || sided.has(blocker) || (!blocker.standing && !vehicles)) continue;
      sided.add(blocker);
      const room = clearanceOf(self, blocker);
      for (const side of [-1, 1] as const) {
        const lateral = blocker.standing
          ? blocker.l + side * room
          : side < 0
            ? Math.min(blocker.l, blocker.target) - room
            : Math.max(blocker.l, blocker.target) + room;
        const value = side * Math.ceil((side * (lateral - line(blocker.s))) / resolution - 1e-9) * resolution;
        const beside: Beside | null = blocker.standing ? null : { vehicle: blocker, side, room };
        if (has(value, blocker.standing, beside)) continue;
        const to = line(blocker.s) + value;
        const { left, right } = (blocker.standing ? ground : edges)(blocker.s);
        if (to < left + margin || to > right - margin || taken(self, sightings, lapLength, to)) continue;
        if (beside && !sideHolds(self, beside, line, edges, margin)) continue;
        weighed.push(weigh(self, sightings, options, free, value, beside, blocker.standing, blocker));
      }
    }
    // A side a standing object blocks only moves where the driver stops, so it is no choice (its blocker's sides are
    // weighed all the same); the original and the current path always are. Among the choices within the passing margin
    // of the fastest, the nearest the target, the left on a tie.
    const choice = (a: Avoidance) => a.object === null || !a.blocker?.standing;
    let fastest = -Infinity;
    for (const a of weighed) if (choice(a)) fastest = Math.max(fastest, a.speed);
    let chosen = original;
    let nearest = Infinity;
    for (const a of weighed) {
      if (!choice(a) || a.speed < fastest - passingMargin) continue;
      const distance = Math.abs(a.value - offset.to);
      if (distance < nearest || (distance === nearest && a.value < chosen.value)) [chosen, nearest] = [a, distance];
    }
    target.value = chosen.value;
    target.beside = chosen.beside;
    target.clearing = chosen.object === null ? (chosen === original ? false : offset.clearing) : chosen.object.standing;
    // Beside a standing object the move ends half the two lengths before it; beside a vehicle it takes its usual length.
    const object = chosen.object;
    if (object?.standing) target.by = object.s - (self.length + object.length) / 2;
    return target;
  };
  /*
   * The offset yielding or giving room gives the driver `self`, within the road's edge margin, the first that applies;
   * null when neither does. Sets `candidate` to read the line and the road's edges.
   */
  const priorTarget = (
    intent: LaneIntent,
    self: VehicleSighting,
    sightings: readonly VehicleSighting[],
    options: Options,
  ): number | null => {
    const { line, path, edges, offset, lapLength } = options;
    const { alongside } = offset;
    const { edgeClearance } = CONDUCT;
    const clearance = (other: VehicleSighting) => clearanceOf(self, other);
    // The lateral nearest `l` within the road's edge margin at station `s`.
    const within = (s: number, l: number) => {
      const { left, right } = edges(s);
      const margin = self.width / 2 + edgeClearance;
      return Math.min(right - margin, Math.max(left + margin, l));
    };
    // Another vehicle's station from the driver's, and how many laps it leads by on a circuit.
    const relative = (other: VehicleSighting) => {
      const difference = other.s - self.s;
      if (lapLength === null) return { ds: difference, laps: 0 };
      const laps = Math.round(difference / lapLength);
      return { ds: difference - laps * lapLength, laps };
    };
    const here = line(self.s);
    candidate.at = intent.at;
    candidate.line = line;
    candidate.edges = edges;
    candidate.margin = self.width / 2 + edgeClearance;
    // 1. Yielding: a competitor leading by a lap or more, closing from behind: aside, away from its path, until it has
    // passed.
    for (const other of sightings) {
      if (other === self || other.standing) continue;
      const { ds, laps } = relative(other);
      const halfLengths = (self.length + other.length) / 2;
      if (laps < 1 || ds >= halfLengths || ds <= -(halfLengths + other.speed * followSeconds)) continue;
      if (ds < -halfLengths && other.speed <= self.speed) continue;
      const away =
        other.target >= here
          ? Math.min(here, other.target - clearance(other))
          : Math.max(here, other.target + clearance(other));
      return within(self.s, away) - here;
    }
    // 2. Giving room: away from each vehicle alongside that came alongside first, never toward it.
    let room: number | null = null;
    for (const other of sightings) {
      if (other === self || other.standing) continue;
      const { ds } = relative(other);
      if (Math.abs(ds) >= (self.length + other.length) / 2) {
        alongside.delete(other);
        continue;
      }
      // The vehicle ahead when they came alongside was there first and keeps its line.
      if (!alongside.has(other)) alongside.set(other, ds > 0);
      if (!alongside.get(other)) continue;
      const from: number = room ?? path(self.s);
      // Only a vehicle over the width the driver's path takes, half the two widths plus `clearance`, is given room.
      if (Math.abs(other.l - from) >= clearance(other)) continue;
      room = other.l >= from ? Math.min(from, other.l - clearance(other)) : Math.max(from, other.l + clearance(other));
    }
    for (const other of [...alongside.keys()]) if (!sightings.includes(other)) alongside.delete(other);
    return room === null ? null : within(self.s, room) - here;
  };
  return Object.freeze({
    offsetTarget,
    /** The vehicle ahead in the driver's lane, or null. `self` is the driver's own sighting in `sightings`. */
    leader: (intent: LaneIntent, self: VehicleSighting, sightings: readonly VehicleSighting[]) =>
      ahead(self, intent, intent.lane, sightings),
    followersCanStop,
    /**
     * The station of the nearest standing object ahead of the driver `self`, up to station `end`, that occupies `lane`:
     * where that lane ends for the driver. Null when none.
     */
    standingEnd(
      intent: DriverIntent,
      lane: number,
      self: VehicleSighting,
      sightings: readonly VehicleSighting[],
      end: number,
    ) {
      let nearest: number | null = null;
      for (const other of sightings)
        if (
          other.standing &&
          other.s > self.s &&
          other.s <= end &&
          (nearest === null || other.s < nearest) &&
          inLane(self, intent, lane, other)
        )
          nearest = other.s;
      return nearest;
    },
    /**
     * Merge the driver, whose lane ends ahead, one lane toward lane `toward` (the lane that continues where its own
     * ends) when that lane is free and every driven vehicle behind in it can stop for the driver. Returns whether it
     * moved.
     */
    merge(intent: LaneIntent, self: VehicleSighting, sightings: readonly VehicleSighting[], toward: number): boolean {
      const candidate = intent.lane + Math.sign(toward - intent.lane);
      if (
        candidate === intent.lane ||
        !free(self, intent, candidate, sightings) ||
        !followersCanStop(self, intent, candidate, sightings, () => true)
      )
        return false;
      intent.lane = candidate;
      return true;
    },
  });
}
