import { clamp } from '../core/math.js';
import type { Writable } from '../core/writable.js';
import { CONDUCT, type VehicleSighting } from './lane-following.js';
import type { Aim, PlanEnd } from './planned-driver.js';

/**
 * The way's values ([Content and gameplay](../../docs/content-and-gameplay.md#the-way)): how a driver of the racing line
 * goes among the others. Author values, which no measured product reads.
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
  /** Metres: what a way keeps beside a vehicle, beside a standing object and inside the road's edge. */
  clearance: 0.4,
  objectClearance: 0.2,
  edgeClearance: 0.3,
  /** Seconds a metre: what a way pays to go across, and to end off the line. */
  crossing: 0.02,
  ending: 0.004,
  /** How much longer driving takes a metre off the line, and off the road. */
  offLine: 0.005,
  offRoad: 1.5,
  /** m/s: the least speed a way is timed at, and the speed below which a vehicle without a way does not leave. */
  leastSpeed: 2,
  standstill: 0.5,
  /** Seconds of its speed, and at least metres: how far ahead a driver steers for its way. */
  aimSeconds: 0.8,
  aimLeast: 4,
});

const COLUMNS = 2 * WAY.reach + 1;

/**
 * A racing line driver's way: its timetable. At each of its `count` + 1 stations (route stations, the first where the
 * driver was when it was made), when it comes there (seconds of the run) and its offset from the line.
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

/** Where the driver of `way` at route station `s` steers at `speed` (m/s). */
export function wayAim(way: Way, s: number, speed: number): Aim {
  const ahead = Math.max(WAY.aimLeast, speed * WAY.aimSeconds);
  return { ahead, offset: wayOffset(way, s + ahead) };
}

/** `way` stays at `offset` from the line, from wherever its driver is. */
export function holdWay(way: Way, offset: number): void {
  way.count = 0;
  way.offsets[0] = offset;
}

type Edges = (s: number) => { readonly left: number; readonly right: number };

/**
 * The way finder: which way comes soonest to where its driver looks, among the others in the race.
 */
export function createWayFinder(field: {
  readonly line: (s: number) => number;
  readonly roadEdges: Edges;
  readonly groundEdges: Edges;
  readonly lapLength: number | null;
}) {
  const { line, roadEdges, groundEdges, lapLength } = field;
  const table = <T>(make: () => T) => Array.from({ length: WAY.stages + 1 }, make);
  // For each station and column, of the best way found to there: how many that do not leave it runs into (none reaches
  // it: Infinity), its cost (its seconds and what it pays), when it would come there unhindered and when it does, and
  // its column at the station before.
  const hits = table(() => new Float64Array(COLUMNS));
  const costs = table(() => new Float64Array(COLUMNS));
  const comes = table(() => new Float64Array(COLUMNS));
  const times = table(() => new Float64Array(COLUMNS));
  const from = table(() => new Int16Array(COLUMNS));
  const speeds = new Float64Array(WAY.stages + 1);
  const offsetOf = (k: number) => (k - WAY.reach) * WAY.column;
  // Those in the driver's sight, with how far their stations lie from the driver's lap's.
  const others: VehicleSighting[] = [];
  const laps: number[] = [];
  // How far from the line each is, as far as the stages have come.
  const across: number[] = [];
  const behind: Writable<PlanEnd> = { s: 0, clearance: 0, gap: 0, speed: 0 };
  const strictest: Writable<PlanEnd> = { ...behind };
  // Who covers each stage: how many, whom, between which offsets, and from when until when.
  const covering = table(() => ({
    count: 0,
    who: [] as number[],
    left: [] as number[],
    right: [] as number[],
    enters: [] as number[],
    leaves: [] as number[],
  }));
  type Cover = (typeof covering)[number];
  const covers = ({ left, right }: Cover, q: number, offset: number) => offset > left[q]! && offset < right[q]!;

  const clearanceOf = (other: VehicleSighting) => (other.standing ? WAY.objectClearance : WAY.clearance);

  /** Whether `other` does not leave where it is: a standing object, or a vehicle at rest without a way. */
  const stays = (other: VehicleSighting) =>
    other.standing || (other.speed <= WAY.standstill && !(other.way && other.way.count > 0));

  /** When `other` comes to station `s` of its own lap: by its way as far as that goes, else at its speed. */
  const arrival = (other: VehicleSighting, s: number, now: number) => {
    const { way } = other;
    if (way && way.count > 0 && s > other.s && s <= way.stations[way.count]!) return along(way, way.times, s);
    const ds = s - other.s;
    if (other.speed > WAY.standstill) return now + ds / other.speed;
    return ds <= 0 ? -Infinity : Infinity;
  };

  /**
   * Write to `out` who covers the stage from station `a` to `b`, `next` the station after it and the line at `b` at
   * lateral `l`. A vehicle covers the offsets from where it is at the stage's start to where it is at its end, while
   * it is in the stage; one that stays covers its own for good, at the stations either side of it, since a way goes
   * across between them.
   */
  const cover = (out: Cover, self: VehicleSighting, a: number, b: number, next: number, l: number, now: number) => {
    let n = 0;
    for (let q = 0; q < others.length; q++) {
      const other = others[q]!,
        lap = laps[q]!,
        s = other.s + lap,
        halfLengths = (self.length + other.length) / 2;
      const stands = stays(other);
      if (stands ? s < a - halfLengths || s > next + halfLengths : s > b + halfLengths) continue;
      const was = across[q]!;
      const is = stands || b <= s ? was : other.path(b - lap) - l;
      across[q] = is;
      const leave = stands ? Infinity : arrival(other, b + halfLengths - lap, now) + WAY.headway;
      if (leave <= now) continue;
      // One behind is in the way once it is through the stage, and keeps its headway to the driver.
      const enter =
        s < self.s
          ? arrival(other, b - halfLengths - lap, now) - (s + halfLengths < self.s ? WAY.headway : 0)
          : arrival(other, a - halfLengths - lap, now);
      const room = (self.width + other.width) / 2 + clearanceOf(other);
      out.who[n] = q;
      out.left[n] = Math.min(was, is) - room;
      out.right[n] = Math.max(was, is) + room;
      out.enters[n] = enter;
      out.leaves[n] = leave;
      n++;
    }
    out.count = n;
  };

  /** Write whom the driver `self` goes among as far as station `until`. */
  const sight = (self: VehicleSighting, sightings: readonly VehicleSighting[], until: number) => {
    others.length = laps.length = across.length = 0;
    for (const o of sightings) {
      if (o === self) continue;
      const lap = lapLength === null || o.standing ? 0 : -Math.round((o.s - self.s) / lapLength) * lapLength;
      const s = o.s + lap,
        halfLengths = (self.length + o.length) / 2;
      if (s > until + halfLengths) continue;
      if (s + halfLengths < self.s) {
        // One wholly behind is in the way only as it passes: one no faster, or already behind in the driver's own way,
        // follows.
        if (o.standing || o.speed <= self.speed) continue;
        if (Math.abs(o.l - self.l) < (self.width + o.width) / 2) continue;
      }
      others.push(o);
      laps.push(lap);
      across.push(o.l - line(o.s));
    }
  };

  /** The end the one `q` makes of the plan of the driver `self`, which comes to station `at` at `t` for it. */
  const endOf = (self: VehicleSighting, q: number, at: number, t: number, now: number): PlanEnd => {
    const other = others[q]!,
      s = other.s + laps[q]!,
      halfLengths = (self.length + other.length) / 2;
    if (s - halfLengths > self.s) {
      behind.s = s;
      behind.speed = Math.max(0, other.speed);
      behind.clearance = halfLengths;
      // Behind one that stays it keeps the way it takes to go aside, so that it can from rest.
      behind.gap = stays(other)
        ? ((self.width + other.width) / 2 + clearanceOf(other)) / WAY.slope
        : CONDUCT.stopGap + behind.speed * WAY.headway;
    } else {
      // One alongside or coming from behind: it comes to where it waits for it no sooner than that one has left.
      behind.s = at;
      behind.speed = (at - self.s) / (t - now);
      behind.clearance = behind.gap = 0;
    }
    return behind;
  };

  return Object.freeze({
    /**
     * Write to `way` the way of the driver `self` among `sightings` from `now`, driving its plan's speeds (`speedAt`,
     * read at rising stations) up to route station `end`; the strictest end of its plan any that holds its way makes
     * (borrowed until the next), by the speed `allows` says its plan may have now before one, or null.
     */
    find(
      way: Way,
      self: VehicleSighting,
      sightings: readonly VehicleSighting[],
      speedAt: (s: number) => number,
      end: number,
      now: number,
      allows: (end: PlanEnd) => number,
    ): PlanEnd | null {
      const { stations } = way;
      let count = 0;
      stations[0] = self.s;
      speeds[0] = Math.max(WAY.leastSpeed, self.speed);
      while (count < WAY.stages) {
        const s = stations[count]! + Math.max(WAY.stageLeast, speeds[count]! * WAY.stage);
        if (s > end) break;
        stations[++count] = s;
        speeds[count] = Math.max(WAY.leastSpeed, speedAt(s));
      }
      sight(self, sightings, stations[count]!);
      const start = self.l - line(self.s);
      const sway = self.speed * Math.sin(self.heading - Math.atan(line(self.s + 1) - line(self.s)));
      const half = self.width / 2;
      const margin = half + WAY.edgeClearance;
      let nearest = 0;
      for (let i = 1; i <= count; i++) {
        const a = stations[i - 1]!,
          b = stations[i]!,
          dt = (2 * (b - a)) / (speeds[i - 1]! + speeds[i]!),
          reach = Math.max(1, Math.round(Math.min(WAY.across * dt, WAY.slope * (b - a)) / WAY.column)),
          l = line(b),
          road = roadEdges(b),
          ground = groundEdges(b),
          covered = covering[i]!;
        cover(covered, self, a, b, stations[Math.min(i + 1, count)]!, l, now);
        const { enters, leaves } = covered;
        const hitBefore = hits[i - 1]!,
          costBefore = costs[i - 1]!,
          timeBefore = times[i - 1]!,
          hit = hits[i]!,
          cost = costs[i]!,
          come = comes[i]!,
          time = times[i]!,
          cameFrom = from[i]!;
        // Over the first stage the vehicle stops going across as it does now.
        if (i === 1)
          nearest = clamp(Math.round((start + (sway * dt) / 2) / WAY.column), -WAY.reach, WAY.reach) + WAY.reach;
        // Never farther out than the ground, or than where the vehicle goes when that is outside.
        const outermostLeft = Math.min(ground.left + half, l + offsetOf(nearest)),
          outermostRight = Math.max(ground.right - half, l + offsetOf(nearest));
        for (let k = 0; k < COLUMNS; k++) {
          hit[k] = Infinity;
          const offset = offsetOf(k),
            x = l + offset;
          const onRoad = k === WAY.reach || (x >= road.left + margin && x <= road.right - margin);
          if (!onRoad && (x < outermostLeft || x > outermostRight)) continue;
          let struck = Infinity,
            paid = Infinity,
            t = now;
          if (i === 1) {
            if (Math.abs(k - nearest) <= reach) {
              struck = 0;
              paid = WAY.crossing * Math.abs(offset - start);
            }
          } else {
            let f = k;
            for (let j = Math.max(0, k - reach); j <= Math.min(COLUMNS - 1, k + reach); j++) {
              const h = hitBefore[j]!,
                c = costBefore[j]! + WAY.crossing * WAY.column * Math.abs(j - k);
              if (h < struck || (h === struck && (c < paid || (c === paid && Math.abs(j - k) < Math.abs(f - k))))) {
                struck = h;
                paid = c;
                f = j;
              }
            }
            cameFrom[k] = f;
            t = timeBefore[f]!;
          }
          if (struck === Infinity) continue;
          const set = t;
          t += dt * (1 + WAY.offLine * Math.abs(offset)) * (onRoad ? 1 : WAY.offRoad);
          come[k] = t;
          // It waits until those that leave its place have, and runs into those that do not.
          for (let q = 0; q < covered.count; q++)
            if (leaves[q]! < Infinity && t > enters[q]! && t < leaves[q]! && covers(covered, q, offset)) {
              t = leaves[q]!;
              q = -1;
            }
          for (let q = 0; q < covered.count; q++) if (leaves[q] === Infinity && covers(covered, q, offset)) struck++;
          time[k] = t;
          hit[k] = struck;
          cost[k] = paid + t - set;
        }
      }
      way.count = count;
      way.offsets[0] = start;
      way.times[0] = now;
      if (count === 0) return null;
      let k = 0,
        fewest = Infinity,
        least = Infinity;
      for (let j = 0; j < COLUMNS; j++) {
        const h = hits[count]![j]!,
          c = costs[count]![j]! + WAY.ending * Math.abs(offsetOf(j));
        if (h < fewest || (h === fewest && c < least)) {
          fewest = h;
          least = c;
          k = j;
        }
      }
      let speed = Infinity,
        rear = Infinity;
      for (let i = count; i > 0; i--) {
        const offset = (way.offsets[i] = offsetOf(k)),
          t = (way.times[i] = times[i]![k]!),
          came = comes[i]![k]!,
          covered = covering[i]!;
        // Those that hold the way there: whom it runs into, and who is there while it waits.
        for (let q = 0; q < covered.count; q++) {
          const leave = covered.leaves[q]!;
          if (!(leave === Infinity || (covered.enters[q]! < t && leave > came)) || !covers(covered, q, offset))
            continue;
          const by = endOf(self, covered.who[q]!, stations[i]!, t, now),
            allowed = allows(by),
            byRear = by.s - by.clearance;
          if (allowed < speed || (allowed === speed && byRear < rear)) {
            speed = allowed;
            rear = byRear;
            Object.assign(strictest, by);
          }
        }
        k = from[i]![k]!;
      }
      return speed < Infinity ? strictest : null;
    },
  });
}
