import { LINE, type DriverIntent } from './course-lane-field.js';
import type { RouteFootprint } from './body-contacts.js';
import { SIM_DT } from './fixed-step.js';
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
  /**
   * The speed its driver's plan asks next (its plan's next node), which every driver reads it at where it will be; its
   * speed now while no driver plans it.
   */
  readonly pace: number;
  /** The direction it travels in relative to the road (rad, positive toward greater lateral). */
  readonly heading: number;
  readonly target: number;
  /**
   * The lateral it will be at at route station s: on its driver's path (a traffic driver's lane, a racing line driver's
   * path) once it has moved onto it from where it is by its driver's least-time move, or its lateral now while no driver
   * steers it, and a standing object's lateral.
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
   * Metres: what an offset keeps beyond half the two widths from a vehicle it passes or gives room to, and beyond half
   * the driver's width from the road's edge.
   */
  clearance: 0.5,
  edgeClearance: 0.3,
});

/**
 * A side beside a vehicle: the vehicle, where it is predicted to be (`VehicleSighting.path`) when the driver is at each
 * route station, as taken: each at its speed when the side was taken; which
 * side of it (-1 toward lesser lateral) and the room the side keeps from that path, half the two widths plus
 * `clearance`.
 */
export interface Beside {
  readonly vehicle: VehicleSighting;
  readonly path: (s: number) => number;
  readonly side: -1 | 1;
  readonly room: number;
}

// The vehicles whose paths are being read, so that paths beside each other in a ring end.
const reading: VehicleSighting[] = [];

/**
 * The offset from the line `line` a side `beside` a vehicle takes at route station s: along that vehicle's path as it
 * was taken. A path that leads back, through sides, to a vehicle whose path is being read reads that vehicle at its
 * lateral now.
 */
export function besideOffset(beside: Beside, line: (s: number) => number, s: number): number {
  const { vehicle } = beside;
  let l = vehicle.l;
  if (!reading.includes(vehicle)) {
    reading.push(vehicle);
    try {
      l = beside.path(s);
    } finally {
      reading.pop();
    }
  }
  return l + beside.side * beside.room - line(s);
}

/**
 * A least-time move of a racing line driver's path onto its goal: from route station `at`, where the path lies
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
 * The limits of the moves of `driver` at `speed` (m/s): its planning lateral acceleration (its limit at its utilization
 * on level ground of unit grip with no longitudinal force); the tightest curvature its steering path takes, a pursuit's
 * arc to a target abeam, twice over its steering lookahead at that speed; and that speed.
 */
export interface MoveLimits {
  readonly acceleration: number;
  readonly curvature: number;
  readonly speed: number;
}
export function moveLimits(driver: PlannedDriver, speed: number): MoveLimits {
  const v = Math.max(0, speed);
  return {
    acceleration: driver.limits.lateralLimit(driver.utilization, 1, 1, 0),
    curvature: 2 / steeringLookahead(v),
    speed: v,
  };
}

/**
 * The move a driver follows onto the lateral `goal` gives along the road from route station `s` and lateral `l`,
 * travelling at `heading` (rad) to the road, within `limits`: the shortest whose lateral acceleration its tyres give
 * and its path-following law reaches, on a curvature its steering takes. The law, of natural frequency ω (`PLANNED_DRIVER.pathFrequency`), reaches over a
 * deviation D the acceleration ω²D; D is the deviation and what its slope adds in the law's time 1/ω. Without slope the
 * move then takes twice 1/ω: its length is the least a following keeps up with. The same move predicts where every other
 * driven vehicle goes. The goal's slope is read over the plan's cell spacing.
 */
export function moveOnto(s: number, l: number, heading: number, goal: (s: number) => number, limits: MoveLimits): Move {
  const here = goal(s);
  const deviation = l - here;
  const slope = Math.tan(heading) - (goal(s + PLANNED_DRIVER.spacing) - here) / PLANNED_DRIVER.spacing;
  const { acceleration, curvature, speed: v } = limits;
  const reach = Math.abs(deviation) + (Math.abs(slope) * v) / PLANNED_DRIVER.pathFrequency;
  const followed = Math.min(acceleration, PLANNED_DRIVER.pathFrequency ** 2 * reach) / (v * v);
  return leastTimeMove(s, deviation, slope, Math.min(curvature, followed));
}

/**
 * A racing line driver's path: its goal, an offset `to` from the line, or while it goes beside a vehicle or a standing
 * object (`beside`) that side, which follows the vehicle's path; its least-time move onto that goal; held within the
 * ground inside the course limits while it goes beside a standing object (`clearing`), else within the road's edge
 * margin; and for each vehicle alongside, whether the driver gives it room (it came alongside later).
 */
export interface PathOffset {
  to: number;
  beside: Beside | null;
  clearing: boolean;
  move: Move;
  readonly alongside: Map<VehicleSighting, boolean>;
}

/** A path's offset from the line `line` at route station s before it is held: its goal's, and its move's deviation. */
export function pathShift(path: Omit<PathOffset, 'alongside'>, line: (s: number) => number, s: number): number {
  return (path.beside ? besideOffset(path.beside, line, s) : path.to) + moveDeviation(path.move, s);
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
    const v = Math.max(0, self.pace),
      va = Math.max(0, other.pace);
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
   * The escape gap behind `other` for the driver `self` in `lane`: the least footprint gap from which its steering path
   * from rest into an adjacent lane passes clear of `other` side to side and stays clear; 0 when no adjacent lane does.
   * Behind a standing object a racing line driver clears it by its path instead: its gap is the greater of the two from
   * which its steering path from rest to either side of the object passes clear, so that it can steer by whichever side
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
      for (const side of [-1, 1]) {
        const beside = other.l + side * clearanceOf(self, other);
        termsOf(self).traceSteering(rest, self.s, self.l, 0, 0, () => beside);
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
  // The end of the plan of the driver `self` in `lane` behind `nearest`, the vehicle ahead (reused).
  const endBehind = (self: VehicleSighting, intent: DriverIntent, lane: number, nearest: VehicleSighting): PlanEnd => {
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
   * The end of a racing line driver's plan behind the vehicle `nearest` on its path: that vehicle's gap short of where
   * it is, with no gap of its own, so that the plan reaches that place at that vehicle's speed and does not fall back
   * below it.
   */
  const lineEnd = (self: VehicleSighting, intent: DriverIntent, nearest: VehicleSighting): PlanEnd => {
    endBehind(self, intent, LINE, nearest);
    leader.s -= leader.gap;
    leader.gap = 0;
    return leader;
  };
  const every = () => true;
  const ahead = (
    self: VehicleSighting,
    intent: DriverIntent,
    lane: number,
    sightings: readonly VehicleSighting[],
  ): PlanEnd | null => {
    const nearest = nearestOnPath(self, intent, lane, sightings, every);
    return nearest && endBehind(self, intent, lane, nearest);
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
  // What a path keeps from a vehicle or object it passes beside: half the two widths plus `clearance`.
  const clearanceOf = (self: VehicleSighting, other: VehicleSighting) =>
    (self.width + other.width) / 2 + CONDUCT.clearance;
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
   * The room test of the driver `self` along `lateral` (its lateral at a route station) among `sightings`, each where it
   * will be at its pace (`separation`), by one rule ahead and behind: whichever is behind keeps its following gap, stop
   * gap plus following time of its own pace. The vehicle ahead (`end`) is the first ahead whose footprint the path would
   * come within half the two widths of within the driver's own gap behind it, which it follows. A path is shut by the
   * first vehicle it would come within half the two widths of while ahead of it within that vehicle's gap, or that it
   * would pass (ahead or alongside) nearer than half the two widths plus `clearance` (a standing object too, the room
   * the racing line was solved with); one coming alongside from behind gives that room itself. Where a vehicle is
   * already that near, only nearer than now shuts. Beyond its steering reach ahead a vehicle is read only where the
   * driver comes up to it, as the vehicle ahead or none (an approximation, for speed); beyond its lookahead, not at all.
   */
  const room = { end: null as VehicleSighting | null, shut: null as VehicleSighting | null };
  // The following gap of a vehicle at pace `pace`: the stop gap plus the following time of that pace.
  const gapOf = (pace: number) => stopGap + followSeconds * Math.max(0, pace);
  const roomTest = (self: VehicleSighting, lateral: (s: number) => number, sightings: readonly VehicleSighting[]) => {
    room.end = room.shut = null;
    const v = Math.max(0, self.pace);
    const reach = self.s + termsOf(self).lookahead,
      near = termsOf(self).steeringReach(v),
      horizon = near / Math.max(v, PLANNED_DRIVER.minimumSteeringSpeed);
    const gap = gapOf(v);
    for (const other of sightings) {
      if (other === self) continue;
      if (other.s > reach) break;
      const d = other.s - self.s;
      const va = Math.max(0, other.pace);
      const along = halfLengths(self, other);
      const halfWidths = (self.width + other.width) / 2;
      const behind = gapOf(va);
      // Not nearer side to side than it is now, where it is already so near: it keeps what it has.
      const now = Math.abs(other.l - self.l);
      const kept = (least: number, from: number, to: number) =>
        d > from && d < to ? Math.min(least, now) - 1e-6 : least;
      if (d >= along) {
        if (room.end !== null) break;
        if (d - along > near) {
          // Beyond the steering reach, only where the driver comes up to it: on it there, it is the vehicle ahead.
          const at = other.s + (va < v ? (va * (d - along - gap)) / (v - va) : 0);
          if (Math.abs(other.path(at) - lateral(Math.min(at, window.end))) < halfWidths) room.end = other;
          continue;
        }
        if (separation(self, lateral, other, along, along + gap) < halfWidths) {
          room.end = other;
          continue;
        }
      } else if (d <= -(along + behind + Math.max(0, va - v) * horizon)) continue;
      if (room.shut !== null) continue;
      // Beside it, the room a pass keeps (a standing object's, the room the racing line was solved with), unless it
      // comes alongside from behind, which gives that room itself; ahead of it, its following gap.
      if (
        (d > -along &&
          separation(self, lateral, other, -along, along) < kept(halfWidths + CONDUCT.clearance, -along, along)) ||
        (!other.standing &&
          separation(self, lateral, other, -(along + behind), -along) < kept(halfWidths, -(along + behind), -along))
      )
        room.shut = other;
    }
    return room;
  };
  /*
   * A path the driver weighs: the path (`offset`, the driver's own for the path it is on), its lateral, the speed its
   * plan allows behind the vehicle ahead on it (`end`), whether it keeps its room from every vehicle (`open`), what
   * blocks it (the vehicle whose room it would not keep, or the vehicle ahead when that holds its speed below the plan
   * without one; null for none) and the station by which its move is over.
   */
  interface Weighed {
    readonly offset: PathOffset;
    readonly lateral: (s: number) => number;
    readonly end: VehicleSighting | null;
    readonly speed: number;
    readonly open: boolean;
    readonly blocker: VehicleSighting | null;
    readonly settled: number;
  }
  const weigh = (
    self: VehicleSighting,
    intent: DriverIntent,
    sightings: readonly VehicleSighting[],
    options: Options,
    free: number,
    tie: number,
    offset: PathOffset,
    lateral: (s: number) => number,
  ): Weighed => {
    const { end, shut } = roomTest(self, lateral, sightings);
    const speed = options.speedBehind(end && lineEnd(self, intent, end));
    return {
      offset,
      lateral,
      end,
      speed,
      open: shut === null,
      blocker: shut ?? (speed < free - tie ? end : null),
      settled: offset.move.at + offset.move.length,
    };
  };
  // Whether two paths have the same goal: the same offset, or beside the same vehicle (a standing object's copy, the
  // same object) on the same side.
  const sameGoal = (a: Omit<PathOffset, 'alongside' | 'move'>, b: Omit<PathOffset, 'alongside' | 'move'>) =>
    a.clearing === b.clearing &&
    (a.beside === null || b.beside === null
      ? a.beside === b.beside && a.to === b.to
      : a.beside.side === b.beside.side &&
        (a.beside.vehicle === b.beside.vehicle ||
          (a.beside.vehicle.standing &&
            b.beside.vehicle.standing &&
            a.beside.vehicle.s === b.beside.vehicle.s &&
            a.beside.vehicle.l === b.beside.vehicle.l)));
  /*
   * Where the vehicle `other` will be when the driver `self` is at route station s, each at its speed now: its predicted
   * path at the station it has come to by then. A side of it keeps its room at every moment, not where the vehicle was.
   */
  const besideInTime = (self: VehicleSighting, other: VehicleSighting) => {
    const path = other.path,
      from = self.s,
      at = other.s,
      rate = Math.max(0, other.pace) / Math.max(self.pace, PLANNED_DRIVER.minimumSteeringSpeed);
    return (s: number) => path(at + rate * (s - from));
  };
  /*
   * The path the driver `self`, which drives the racing line, takes (`Stage AV`, [drivers](../../docs/content-and-gameplay.md#drivers)):
   * of the paths it weighs, the fastest that keeps its room from every vehicle, where each will be. Yielding and giving
   * room (`priorTarget`) give the original path's goal; without them it is the line. The paths weighed are the path it
   * is on, the original path, and each side of whatever blocks a path weighed, each vehicle's once: its path plus or
   * minus half the two widths plus `clearance`, held within the road's edge margin beside a vehicle and within the
   * ground inside the course limits beside a standing object (a copy of it, which stands where it is). A driver that does
   * not pass (traffic of the racing line), or that yields or gives room, weighs only standing objects' sides. Every path
   * but the one it is on moves onto its goal from the driver's lateral and lateral velocity now by the least-time move
   * within its planning lateral acceleration. Among the open paths within one plan step of speed (its planning braking
   * over the plan interval) of the fastest it keeps the one nearest the path it is on where it settles, the left on a
   * tie; with none open it follows on the path it is on. Returns the path it takes and the end of its plan, the vehicle
   * ahead on that path (null for none).
   */
  const choice = { path: null as unknown as PathOffset, end: null as PlanEnd | null };
  const offsetTarget = (
    intent: LaneIntent,
    self: VehicleSighting,
    sightings: readonly VehicleSighting[],
    options: Options,
  ): Readonly<typeof choice> => {
    const { line, path, edges, ground, offset, speedBehind } = options;
    const driver = self.driver!;
    const prior = priorTarget(self, sightings, options);
    const free = speedBehind(null);
    const tie = driver.braking * PLANNED_DRIVER.replanSteps * SIM_DT;
    const limits = moveLimits(driver, self.pace);
    const margin = self.width / 2 + CONDUCT.edgeClearance;
    // A path of goal `goal` moving onto it from the driver's lateral now, held as its goal asks.
    const candidate = (goal: Omit<PathOffset, 'alongside' | 'move'>): Weighed => {
      const held = goal.clearing ? ground : edges;
      const onto: PathOffset = { ...goal, move: ON_GOAL, alongside: offset.alongside };
      onto.move = moveOnto(self.s, self.l, self.heading, (s) => line(s) + pathShift(onto, line, s), limits);
      const lateral = (s: number) => heldLateral(line(s), pathShift(onto, line, s), held(s), margin);
      return weigh(self, intent, sightings, options, free, tie, onto, lateral);
    };
    // The path it is on, while the vehicle it goes beside is still seen.
    const weighed: Weighed[] = [];
    const onCurrent =
      offset.beside === null || offset.beside.vehicle.standing || sightings.includes(offset.beside.vehicle);
    if (onCurrent) weighed.push(weigh(self, intent, sightings, options, free, tie, offset, path));
    const has = (goal: Omit<PathOffset, 'alongside' | 'move'>) => weighed.some((w) => sameGoal(w.offset, goal));
    const original = { to: prior ?? 0, beside: null, clearing: false };
    if (!has(original)) weighed.push(candidate(original));
    const vehicles = prior === null && driver.passes;
    const sided = new Set<VehicleSighting>();
    // The paths weighed grow as they go: each blocks with its own blocker.
    for (let k = 0; k < weighed.length; k++) {
      const blocker = weighed[k]!.blocker;
      if (blocker === null || sided.has(blocker) || (!blocker.standing && !vehicles)) continue;
      sided.add(blocker);
      const vehicle = blocker.standing ? Object.freeze({ ...blocker, path: () => blocker.l }) : blocker;
      const path = besideInTime(self, vehicle);
      for (const side of [-1, 1] as const) {
        const goal = {
          to: 0,
          beside: Object.freeze({ vehicle, path, side, room: clearanceOf(self, blocker) }),
          clearing: blocker.standing,
        };
        if (!has(goal)) weighed.push(candidate(goal));
      }
    }
    // The path it is on is kept while it is open and no open path is a plan step faster; else the fastest open path,
    // and among those within a plan step of it the nearest the path it is on where it settles.
    let fastest = -Infinity;
    for (const w of weighed) if (w.open) fastest = Math.max(fastest, w.speed);
    let chosen = onCurrent ? weighed[0]! : null;
    if (chosen?.open && fastest < chosen.speed + tie) {
      choice.path = chosen.offset;
      choice.end = chosen.end && lineEnd(self, intent, chosen.end);
      return choice;
    }
    let nearest = Infinity,
      lateral = Infinity;
    for (const w of weighed) {
      if (!w.open || w.speed < fastest - tie) continue;
      const at = Math.max(self.s, w.settled);
      const l = w.lateral(at);
      const distance = w.offset === offset ? 0 : Math.abs(l - path(at));
      if (distance < nearest || (distance === nearest && l < lateral)) [chosen, nearest, lateral] = [w, distance, l];
    }
    chosen ??= weighed[0]!;
    choice.path = chosen.offset;
    choice.end = chosen.end && lineEnd(self, intent, chosen.end);
    return choice;
  };
  /*
   * The offset yielding or giving room gives the driver `self`, within the road's edge margin, the first that applies;
   * null when neither does.
   */
  const priorTarget = (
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
