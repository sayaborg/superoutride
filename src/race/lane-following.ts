import type { Writable } from '../core/writable.js';
import type { DriverIntent } from './course-lane-field.js';
import type { RouteFootprint } from './body-contacts.js';
import type { Way } from './way.js';
import {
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
   * The lateral it heads along at route station s: its driver's path (a traffic driver's lane, a racing line driver's
   * line plus its offset), or its lateral now while no driver steers it, and a standing object's lateral.
   */
  readonly path: (s: number) => number;
  readonly driver: PlannedDriver | null;
  /** Its timetable while it drives the racing line; null for any other. */
  readonly way: Way | null;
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
 * The rules among vehicles' values for the drivers that keep lanes
 * ([Content and gameplay](../../docs/content-and-gameplay.md#drivers)): following, and moving to a lane. Author values,
 * which no measured product reads: they have no version and are no part of a measurement's identity
 * ([Calibration](../../docs/calibration.md)).
 */
export const CONDUCT = Object.freeze({
  /**
   * Seconds: the following time. A driver keeps the vehicle ahead in its lane this many seconds of that vehicle's speed
   * beyond `stopGap`, and a lane is free behind it to the rear vehicle's speed times this.
   */
  followSeconds: 1.5,
  /** Metres: the footprint gap a driver leaves behind the vehicle ahead when both stand. */
  stopGap: 2,
  /** A move to a lane takes at least this many seconds of the driver's speed, and at least `moveLeast` metres. */
  moveSeconds: 1.5,
  moveLeast: 30,
});

/** A move side to side: from offset `from` at route station `at`, over `length` metres, to its lane. */
export interface LaneMove {
  readonly from: number;
  readonly at: number;
  readonly length: number;
}

/** The length (m) a move of `size` metres side to side takes a driver at `speed` (m/s), its cosine's own lateral
 * acceleration at its middle, `speed² × size × π² / (2 × length²)`, within the driver's lateral limit at its utilization
 * on level ground of unit grip with no longitudinal force.
 */
export function moveLength(driver: PlannedDriver, speed: number, size: number): number {
  const v = Math.max(0, speed);
  const lateral = driver.limits.lateralLimit(driver.utilization, 1, 1, 0);
  return Math.max(CONDUCT.moveLeast, v * CONDUCT.moveSeconds, Math.PI * v * Math.sqrt(size / (2 * lateral)));
}

/** The offset from its lane a move leaves at route station `s`: by a cosine, none once it is over. */
export function moveOffset(move: LaneMove, s: number): number {
  const t = move.length > 0 ? Math.min(1, Math.max(0, (s - move.at) / move.length)) : 1;
  return (move.from * (1 + Math.cos(Math.PI * t))) / 2;
}

/** A driver's intent whose lane the driver itself changes. */
export interface LaneIntent extends DriverIntent {
  lane: number;
  at: number;
  offset: DriverIntent['offset'];
  /**
   * The route station its lane is held to: where the lane ends beyond it is not the driver's concern (K, 2026-12-02: a
   * rival keeping the lane where the road not taken begins, which ends beyond the parting it leaves at). Infinity, no
   * hold.
   */
  readonly until: number;
}

/** The intent of a driver whose vehicle is `width` metres wide, in lane `lane` at route station `at`, held to none. */
export const laneIntent = (width: number, lane: number, at: number): LaneIntent => ({
  lane,
  at,
  width,
  offset: null,
  until: Infinity,
});

/**
 * Lane following for drivers, over the race's read-only sightings of the present vehicles in station order. It owns the
 * three judgements every driver decision reads — whether a vehicle occupies a lane, which vehicle is ahead in a lane,
 * and whether the driven vehicles behind in a lane can stop for one ahead — and the decision built from them: merging
 * where a lane ends.
 */
export function createLaneFollowing(
  laneField: {
    targetL(s: number, intent: DriverIntent): number;
    adjacentLanes(s: number, lane: number, vehicle: number): readonly number[];
  },
  window: Pick<DrivingDomain, 'end'>,
) {
  const { followSeconds, stopGap } = CONDUCT;
  // Every reading writes the whole of it, so nothing of the driver read before remains.
  const probe: Writable<DriverIntent> = { lane: 0, at: 0, offset: null, width: 0 };
  // The centre of `lane` of the driver's intent at station s.
  const centre = (intent: DriverIntent, lane: number, s: number) => {
    probe.lane = lane;
    probe.at = intent.at;
    probe.offset = lane === intent.lane ? intent.offset : null;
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
  // The distances along the driver `self`'s way over which it is level with `other`, judged in the frame moving with
  // it at the two speeds now: closing on it, from the distance the gap now closes in to the one it is passed in; no
  // faster than it, from now while already level until it has fallen back past it (Infinity at equal speeds). Null
  // when it is never level.
  const level = (self: VehicleSighting, other: VehicleSighting): readonly [number, number] | null => {
    const halfLengths = (self.length + other.length) / 2;
    const onset = other.s - self.s - halfLengths;
    const v = self.speed,
      va = Math.max(0, other.speed);
    if (va === 0 || va < v) {
      const k = va === 0 ? 1 : v / (v - va);
      return [onset * k, (onset + 2 * halfLengths) * k];
    }
    if (onset >= 0) return null;
    return [0, va > v ? Math.max(0, (onset * v) / (v - va)) : Infinity];
  };
  // Whether `traced` keeps nearer than half the two widths to `other` side to side anywhere over the stations where they
  // are level. Beyond the traced distance the path is the lane's centre there.
  const meets = (
    traced: ReturnType<typeof createSteeringPath>,
    self: VehicleSighting,
    intent: DriverIntent,
    lane: number,
    other: VehicleSighting,
  ) => {
    const halfWidths = (self.width + other.width) / 2;
    const span = level(self, other);
    if (span === null) return false;
    const [near, far] = span;
    // Beyond the traced distance, the lane's centre where they are level (now, when that is never reached).
    const beyond = (x: number) => centre(intent, lane, Number.isFinite(x) ? Math.min(self.s + x, window.end) : other.s);
    const a = (steeringPathLateral(traced, near) ?? beyond(near)) - other.l;
    const b = (steeringPathLateral(traced, far) ?? beyond(far)) - other.l;
    return Math.abs(a) < halfWidths || Math.abs(b) < halfWidths || a * b < 0;
  };
  /*
   * The escape gap behind `other` for the driver `self` in `lane`: the least footprint gap from which its steering path
   * from rest into an adjacent lane passes clear of `other` side to side and stays clear; 0 when no adjacent lane does.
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
    let least = Infinity;
    for (const candidate of laneField.adjacentLanes(self.s, lane, intent.width)) {
      trace(rest, self, intent, candidate, true);
      least = Math.min(least, clearFrom(centre(intent, candidate, other.s)) ?? Infinity);
    }
    return Number.isFinite(least) ? least : 0;
  };
  /*
   * The nearest vehicle ahead of the driver `self` that occupies `lane` or that the driver's steering path into it meets;
   * null when none.
   */
  const nearestOnPath = (
    self: VehicleSighting,
    intent: DriverIntent,
    lane: number,
    sightings: readonly VehicleSighting[],
  ): VehicleSighting | null => {
    // The steering path is traced once a vehicle within its reach needs it; beyond its reach it is the lane's centre,
    // which only a vehicle in the lane meets.
    const reach = termsOf(self).steeringReach(self.speed);
    let traced = false;
    for (const other of sightings) {
      if (other === self || other.s <= self.s) continue;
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
   * driver's steering path into it meets. A driver keeps its escape gap behind a standing object, which ends the lane.
   * Null when none.
   */
  const ahead = (
    self: VehicleSighting,
    intent: DriverIntent,
    lane: number,
    sightings: readonly VehicleSighting[],
  ): PlanEnd | null => {
    const nearest = nearestOnPath(self, intent, lane, sightings);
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
      nearest.standing && follow < termsOf(self).steeringReach(0) ? escape(self, intent, lane, nearest) : 0,
    );
    return leader;
  };
  /*
   * Whether every driven vehicle behind `self` in `lane` can stop for it: its plan, seeing `self`
   * ahead at its speed, would not ask more than its own speed.
   */
  const stopping = { s: 0, clearance: 0, gap: 0, speed: 0 };
  const followersCanStop = (
    self: VehicleSighting,
    intent: DriverIntent,
    lane: number,
    sightings: readonly VehicleSighting[],
  ) => {
    for (const other of sightings)
      if (other !== self && other.driver !== null && other.s <= self.s && inLane(self, intent, lane, other)) {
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
  return Object.freeze({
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
        !followersCanStop(self, intent, candidate, sightings)
      )
        return false;
      intent.lane = candidate;
      return true;
    },
  });
}
