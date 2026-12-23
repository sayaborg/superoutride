import { clamp } from '../core/math.js';
import type { RouteFootprint } from './body-contacts.js';
import type { DrivingLine } from './course-lane-field.js';
import type { Aim, FreePlan, PlanEnd } from './planned-driver.js';

/**
 * The way's values ([Content and gameplay](../../docs/specifications/content-and-gameplay.md#the-way)): how a driver
 * goes among the others along its line. Author values, which no measured product reads.
 */
export const WAY = Object.freeze({
  /** Metres: how far apart side to side the offsets a way takes lie. */
  column: 0.5,
  /** Columns either side of the line. */
  reach: 40,
  /** Seconds between a way's stations at the planned speeds, and the least metres between them. */
  stage: 1 / 3,
  stageLeast: 5,
  /** The most stations of a way, 7 seconds of driving. */
  stages: 21,
  /** m/s, and metres to the metre: how fast a way goes across, at most. */
  across: 1.5,
  slope: 0.3,
  /** Seconds: how long after the vehicle before it a way comes to a place that vehicle leaves. */
  headway: 0.5,
  /** Metres: the footprint gap a driver leaves behind the vehicle ahead when both stand. */
  stopGap: 2,
  /** Metres: what a way keeps beside a vehicle, beside a standing object and inside the road's edge. */
  clearance: 0.4,
  objectClearance: 0.2,
  edgeClearance: 0.3,
  /** Seconds a metre: what a way pays to go across, and to end off the line. */
  crossing: 0.02,
  ending: 0.004,
  /**
   * Seconds a way pays for each one that stays that it runs into, and seconds a square metre it pays to leave a lane its
   * driver keeps: each more than any wait, and running into one more than any leaving.
   */
  striking: 1e9,
  leaving: 1e4,
  /** How much longer driving takes a metre off the line, and off the road. */
  offLine: 0.005,
  offRoad: 1.5,
  /** m/s: the least speed a way is timed at, and the speed below which a vehicle without a way does not leave. */
  leastSpeed: 2,
  standstill: 0.5,
  /** Seconds of its speed, and at least metres: how far ahead a driver steers for its way (a drift driver by its own). */
  aimSeconds: 0.8,
  aimLeast: 4,
});

const COLUMNS = 2 * WAY.reach + 1;

/**
 * A present vehicle or a standing object as drivers see it: its route footprint, speed (m/s) and travel direction. The
 * race writes it; drivers only read.
 */
export interface VehicleSighting extends RouteFootprint {
  readonly speed: number;
  /** The direction it travels in relative to the road (rad, positive toward greater lateral). */
  readonly heading: number;
  /**
   * The lateral it heads along at route station s: its driver's way along its line, or its lateral now while no driver
   * drives it, and a standing object's.
   */
  readonly path: (s: number) => number;
  /** Its driver's way; null while no driver drives it. */
  readonly way: Way | null;
  /** Whether it is a standing roadside object: a fixed one, which no vehicle knocks aside. */
  readonly standing: boolean;
}

/**
 * A driver's way: its timetable. At each of its `count` + 1 stations (route stations, the first where the
 * driver was when it was made), when it comes there (seconds of the run, Infinity for never) and its offset from the
 * line. Where its driver's plan stops it ends, and never comes there.
 */
export interface Way {
  count: number;
  readonly stations: Float64Array;
  readonly times: Float64Array;
  readonly offsets: Float64Array;
}

export const createWay = (): Way => ({
  count: 0,
  stations: new Float64Array(WAY.stages + 1),
  times: new Float64Array(WAY.stages + 1),
  offsets: new Float64Array(WAY.stages + 1),
});

/** A way's `values` at route station `s`: straight between its stations, held beyond its ends. */
function along(way: Way, values: Float64Array, s: number): number {
  const { count, stations } = way;
  if (s <= stations[0]!) return values[0]!;
  for (let i = 1; i <= count; i++)
    if (s <= stations[i]!) {
      const a = stations[i - 1]!;
      return values[i - 1]! + ((values[i]! - values[i - 1]!) * (s - a)) / (stations[i]! - a);
    }
  return values[count]!;
}

/** The offset from the line `way` takes at route station `s`. */
export const wayOffset = (way: Way, s: number): number => along(way, way.offsets, s);

/** Where the driver of `way` at route station `s` steers at `speed` (m/s): `seconds` ahead. */
export function wayAim(way: Way, s: number, speed: number, seconds: number): Aim {
  const ahead = Math.max(WAY.aimLeast, speed * seconds);
  return { ahead, offset: wayOffset(way, s + ahead) };
}

/** `way` stays at `offset` from the line, from wherever its driver is. */
export function holdWay(way: Way, offset: number): void {
  way.count = 0;
  way.offsets[0] = offset;
}

interface Edges {
  readonly left: number;
  readonly right: number;
}

/** A place someone covers: between which offsets, and from when until when (Infinity: for good). */
interface Cover {
  readonly by: VehicleSighting;
  readonly left: number;
  readonly right: number;
  readonly enters: number;
  readonly leaves: number;
}

/** What a way goes over from one of its stations to the next. */
interface Stage {
  readonly start: number;
  readonly end: number;
  /** The line's lateral at its end, where the way takes an offset from it. */
  readonly lateral: number;
  /** Seconds: how long it takes along the line at the planned speeds. */
  readonly seconds: number;
  /** Columns: how far across a way goes over it at most. */
  readonly reach: number;
  /** The laterals at its end between which the driver's centre is on the road, and on the ground. */
  readonly road: Edges;
  readonly ground: Edges;
  /** Who is in the way there. */
  readonly covers: Cover[];
}

const offsetOf = (column: number) => (column - WAY.reach) * WAY.column;
const columnOf = (offset: number) => clamp(Math.round(offset / WAY.column), -WAY.reach, WAY.reach) + WAY.reach;

const halfLengthsOf = (a: VehicleSighting, b: VehicleSighting) => (a.length + b.length) / 2;
/** How far apart side to side the driver `self` keeps its centre and `other`'s. */
const roomBeside = (self: VehicleSighting, other: VehicleSighting) =>
  (self.width + other.width) / 2 + (other.standing ? WAY.objectClearance : WAY.clearance);

/** Whether `other` does not leave where it is: a standing object, or a vehicle at rest without a way on. */
const stays = ({ standing, speed, way }: VehicleSighting) =>
  standing || (speed <= WAY.standstill && !(way && way.count > 0 && way.times[1]! < Infinity));

/** Whether the driver `self`, looking as far as station `until`, goes among `other`. */
function inSight(self: VehicleSighting, other: VehicleSighting, until: number): boolean {
  const halfLengths = halfLengthsOf(self, other);
  if (other === self || other.s > until + halfLengths) return false;
  // One wholly behind is in the way only as it passes: one no faster, or already behind in the driver's own way, follows.
  const behind = other.s + halfLengths < self.s;
  return (
    !behind ||
    (!other.standing && other.speed > self.speed && Math.abs(other.l - self.l) >= (self.width + other.width) / 2)
  );
}

/** When `other` comes to station `s`: by its way as far as that goes or for good, else at its speed. */
function arrival(other: VehicleSighting, s: number, now: number): number {
  const { way } = other;
  if (way && way.count > 0 && s > other.s && (s <= way.stations[way.count]! || way.times[way.count] === Infinity))
    return along(way, way.times, s);
  const ds = s - other.s;
  if (other.speed > WAY.standstill) return now + ds / other.speed;
  return ds <= 0 ? -Infinity : Infinity;
}

/**
 * Add to `stages` the places `other` covers for the driver `self`. One that stays covers its own for good, at the
 * stations either side of it, since a way goes across between them. Any other covers the offsets from where it is at a
 * stage's start to where it is at its end, while it is in the stage, and nothing where it never comes.
 */
function cover(
  stages: readonly Stage[],
  self: VehicleSighting,
  other: VehicleSighting,
  line: DrivingLine,
  now: number,
): void {
  const { s } = other,
    halfLengths = halfLengthsOf(self, other),
    room = roomBeside(self, other);
  let offset = other.l - line.at(s);
  if (stays(other)) {
    const place = { by: other, left: offset - room, right: offset + room, enters: -Infinity, leaves: Infinity };
    stages.forEach(({ start, end, covers }, i) => {
      if (start - halfLengths <= s && s <= (stages[i + 1]?.end ?? end) + halfLengths) covers.push(place);
    });
    return;
  }
  for (const { start, end, lateral, covers } of stages) {
    if (s > end + halfLengths) continue;
    const was = offset;
    if (end > s) offset = other.path(end) - lateral;
    // One behind is in the way once it is through the stage, and keeps its headway to the driver.
    const enters =
      s < self.s
        ? arrival(other, end - halfLengths, now) - (s + halfLengths < self.s ? WAY.headway : 0)
        : arrival(other, start - halfLengths, now);
    const leaves = arrival(other, end + halfLengths, now) + WAY.headway;
    if (enters < Infinity && leaves > now)
      covers.push({
        by: other,
        left: Math.min(was, offset) - room,
        right: Math.max(was, offset) + room,
        enters,
        leaves,
      });
  }
}

const covered = ({ left, right }: Cover, offset: number) => offset > left && offset < right;

/** Seconds: how long going over `stage` to `offset` takes; Infinity outside the ground. */
function drive({ lateral, seconds, road, ground }: Stage, offset: number): number {
  const l = lateral + offset;
  // The line is on the road wherever it lies.
  const onRoad = offset === 0 || (l >= road.left && l <= road.right);
  if (!onRoad && (l < ground.left || l > ground.right)) return Infinity;
  return seconds * (1 + WAY.offLine * Math.abs(offset)) * (onRoad ? 1 : WAY.offRoad);
}

/** When a driver that would come over `stage` to `offset` at `t` does: once those there then that leave have. */
function wait(stage: Stage, offset: number, t: number): number {
  for (const place of stage.covers)
    if (place.leaves < Infinity && t > place.enters && t < place.leaves && covered(place, offset))
      return wait(stage, offset, place.leaves);
  return t;
}

/** How many that stay a way that comes over `stage` to `offset` runs into. */
function struck({ covers }: Stage, offset: number): number {
  let count = 0;
  for (const place of covers) if (place.leaves === Infinity && covered(place, offset)) count++;
  return count;
}

/** The end `other` makes of the plan of the driver `self`, `self` coming to station `at` at `t` for it. */
function endOf(self: VehicleSighting, other: VehicleSighting, at: number, t: number, now: number): PlanEnd {
  const halfLengths = halfLengthsOf(self, other);
  // One alongside or coming from behind: it comes to where it waits for it no sooner than that one has left.
  if (other.s - halfLengths <= self.s) return { s: at, speed: (at - self.s) / (t - now), clearance: 0, gap: 0 };
  const speed = Math.max(0, other.speed);
  // Behind one that stays it keeps the way it takes to go aside, so that it can from rest.
  const gap = stays(other) ? roomBeside(self, other) / WAY.slope : WAY.stopGap + speed * WAY.headway;
  return { s: other.s, speed, clearance: halfLengths, gap };
}

/**
 * Of `ends`, the one before which `plan` allows the least speed now, of equals the one whose rear is nearest; null
 * without any.
 */
function strictest(ends: readonly PlanEnd[], plan: FreePlan): PlanEnd | null {
  const rear = ({ s, clearance }: PlanEnd) => s - clearance;
  let least: PlanEnd | null = null,
    allowed = Infinity;
  for (const end of ends) {
    const speed = plan.allows(end);
    if (least && (speed > allowed || (speed === allowed && rear(end) >= rear(least)))) continue;
    least = end;
    allowed = speed;
  }
  return least;
}

/**
 * The way finder: which way comes soonest to where its driver looks, among the others in the race.
 */
export function createWayFinder(field: {
  readonly roadEdges: (s: number) => Edges;
  readonly groundEdges: (s: number) => Edges;
}) {
  // For each station and column, of the best way to there: what it costs (its seconds and what it pays; Infinity where
  // none goes), when it comes there, and its column at the station before.
  const table = <T>(make: () => T) => Array.from({ length: WAY.stages + 1 }, make);
  const costs = table(() => new Float64Array(COLUMNS));
  const times = table(() => new Float64Array(COLUMNS));
  const from = table(() => new Int16Array(COLUMNS));

  /**
   * The stages of the driver `self` along its `line` at the speeds of its free `plan`, as far as that goes or to where
   * it stops, at speed 0; and the column it comes to over the first, stopping going across as it does now.
   */
  const stagesOf = (self: VehicleSighting, line: DrivingLine, plan: FreePlan) => {
    const stages: Stage[] = [];
    const half = self.width / 2,
      margin = half + WAY.edgeClearance,
      lineL = line.at(self.s),
      sway = self.speed * Math.sin(self.heading - Math.atan(line.at(self.s + 1) - lineL));
    let start = self.s,
      speed = Math.max(WAY.leastSpeed, self.speed),
      carried = columnOf(self.l - lineL),
      stops = false;
    while (stages.length < WAY.stages && !stops) {
      const length = Math.max(WAY.stageLeast, speed * WAY.stage),
        end = start + length;
      if (end > plan.end) break;
      const planned = plan.speedAt(end),
        next = Math.max(WAY.leastSpeed, planned),
        seconds = (2 * (end - start)) / (speed + next);
      if (stages.length === 0) carried = columnOf(self.l - lineL + (sway * seconds) / 2);
      const lateral = line.at(end),
        road = field.roadEdges(end),
        ground = field.groundEdges(end),
        outside = lateral + offsetOf(carried);
      stages.push({
        start,
        end,
        lateral,
        seconds,
        reach: Math.max(1, Math.round(Math.min(WAY.across * seconds, WAY.slope * (end - start)) / WAY.column)),
        road: { left: road.left + margin, right: road.right - margin },
        // Never farther out than the ground, or than where the vehicle goes when that is outside.
        ground: { left: Math.min(ground.left + half, outside), right: Math.max(ground.right - half, outside) },
        covers: [],
      });
      stops = planned === 0;
      start = end;
      speed = next;
    }
    return { stages, carried, stops };
  };

  /** Write the best way to each column at the end of `stage`, the `i`th, from those to its start. */
  const advance = (stage: Stage, i: number, keepsLane: boolean) => {
    const costBefore = costs[i - 1]!,
      cost = costs[i]!;
    for (let k = 0; k < COLUMNS; k++) {
      cost[k] = Infinity;
      const offset = offsetOf(k),
        seconds = drive(stage, offset);
      if (seconds === Infinity) continue;
      // The column it comes from: the cheapest, of equals the nearest.
      let j = k,
        paid = Infinity;
      for (let c = Math.max(0, k - stage.reach); c <= Math.min(COLUMNS - 1, k + stage.reach); c++) {
        const across = Math.abs(c - k),
          pays = costBefore[c]! + WAY.crossing * WAY.column * across;
        if (pays < paid || (pays === paid && across < Math.abs(j - k))) {
          paid = pays;
          j = c;
        }
      }
      if (paid === Infinity) continue;
      const before = times[i - 1]![j]!,
        time = wait(stage, offset, before + seconds);
      from[i]![k] = j;
      times[i]![k] = time;
      cost[k] =
        paid +
        (time - before) +
        WAY.striking * struck(stage, offset) +
        (keepsLane ? WAY.leaving * Math.abs(offset) * (stage.end - stage.start) : 0);
    }
  };

  /** The column the best way ends in at station `count`. */
  const bestEnd = (count: number) => {
    let best: number = WAY.reach,
      least = Infinity;
    for (let k = 0; k < COLUMNS; k++) {
      const cost = costs[count]![k]! + WAY.ending * Math.abs(offsetOf(k));
      if (cost < least) {
        least = cost;
        best = k;
      }
    }
    return best;
  };

  return Object.freeze({
    /**
     * Write to `way` the way of the driver `self` along its `line` among `sightings` from `now`, at the speeds of its
     * free `plan`: the one that costs least. Returns the strictest end of its plan any that holds its way makes, or null.
     */
    find(
      way: Way,
      self: VehicleSighting,
      line: DrivingLine,
      sightings: readonly VehicleSighting[],
      plan: FreePlan,
      now: number,
    ): PlanEnd | null {
      const { stages, carried, stops } = stagesOf(self, line, plan);
      const count = stages.length;
      way.count = count;
      way.stations[0] = self.s;
      way.times[0] = now;
      way.offsets[0] = self.l - line.at(self.s);
      if (count === 0) return null;

      const until = stages[count - 1]!.end;
      for (const other of sightings) if (inSight(self, other, until)) cover(stages, self, other, line, now);

      costs[0]!.fill(Infinity);
      costs[0]![carried] = 0;
      times[0]![carried] = now;
      stages.forEach((stage, i) => advance(stage, i + 1, line.lane !== null));

      // Back from its end: its places, and those that hold it there: whom it runs into, and who is there while it waits.
      const ends: PlanEnd[] = [];
      let k = bestEnd(count);
      for (let i = count; i > 0; i--) {
        const stage = stages[i - 1]!,
          offset = offsetOf(k),
          time = times[i]![k]!;
        way.stations[i] = stage.end;
        way.times[i] = time;
        way.offsets[i] = offset;
        k = from[i]![k]!;
        const came = times[i - 1]![k]! + drive(stage, offset);
        for (const place of stage.covers)
          if (covered(place, offset) && (place.leaves === Infinity || (place.enters < time && place.leaves > came)))
            ends.push(endOf(self, place.by, stage.end, time, now));
      }
      // For the others: it never comes to where its plan stops.
      if (stops) way.times[count] = Infinity;
      return strictest(ends, plan);
    },
    /**
     * The end `other` makes of the plan of the driver `self` at `now`, as on its way; null where its path does not come
     * to where `other` is.
     */
    behind(self: VehicleSighting, other: VehicleSighting, now: number): PlanEnd | null {
      if (other.s <= self.s || Math.abs(self.path(other.s) - other.l) >= roomBeside(self, other)) return null;
      return endOf(self, other, other.s, Infinity, now);
    },
  });
}
