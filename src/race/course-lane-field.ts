import type { CompiledSection } from '../course/compiler/course-graph.js';
import { routePosition, sectionPosition, type RouteOccurrence } from '../course/course-route.js';
import { courseBoundaryAt, type CompiledBoundary } from '../course/course-boundaries.js';
import {
  courseRoadOf,
  laneClosed,
  openEdges,
  roomy,
  type CompiledLane,
  type CourseRoad,
} from '../course/course-lanes.js';
import type { CourseRoute } from '../course/course-route.js';
import type { RacingLines } from '../content/racing-line.js';

/**
 * The line a driver drives along: the racing line, or the centre of a lane it keeps ([Driving and
 * contact](../../docs/specifications/driving-and-contact.md#lanes-and-the-racing-line)). A function of the Route alone,
 * so a driver keeps one line until it takes another.
 */
export interface DrivingLine {
  /**
   * Its route lateral at route station `s`. Road newly laid may show a lane line a move that begins before it: the
   * line's `at` is then another function, so what was read of the one before is known to be of another path.
   */
  readonly at: (s: number) => number;
  /**
   * The lane it keeps at route station `s`, an index of the Section's lanes there left to right (medians not counted);
   * null for the racing line.
   */
  readonly lane: ((s: number) => number) | null;
}

/** A move from a lane that ends takes at least this many seconds of the driver's speed, and at least so many metres. */
export const LANE_MOVE = Object.freeze({ seconds: 1.5, least: 30 });

/**
 * The length (m) over which one at `speed` (m/s) moves `size` metres to another lane: its cosine's lateral acceleration
 * at its middle, `speed² × size × π² / (2 × length²)`, is at most `lateral` (m/s²).
 */
export const laneMoveLength = (speed: number, size: number, lateral = Infinity): number =>
  Math.max(LANE_MOVE.least, speed * LANE_MOVE.seconds, Math.PI * speed * Math.sqrt(size / (2 * lateral)));

/**
 * A stretch of a lane line: a lane from the occurrence numbered `from`, which begins at route station `start`, its
 * index in each occurrence it runs through, and where it ends: at route station `s`, the line having moved onto the
 * line's next stretch over the `length` metres before; `OPEN` for the last, which does not end as far as the Route is
 * laid.
 */
interface LaneStretch {
  readonly from: number;
  readonly start: number;
  readonly lanes: number[];
  end: { readonly s: number; readonly length: number };
}
const OPEN = Object.freeze({ s: Infinity, length: 0 });

/**
 * Where a lane of width `width` first leaves no room for a vehicle `vehicle` wide after native station `from` through
 * `to`: where its width falls below the vehicle's, or reaches zero. Null where it keeps room.
 */
function narrowing(width: CompiledBoundary, from: number, to: number, vehicle: number): number | null {
  let s0 = from,
    l0 = courseBoundaryAt(width, from);
  for (const vertex of width.vertices) {
    if (vertex.at.s <= from) continue;
    const s1 = Math.min(vertex.at.s, to),
      l1 = vertex.at.s <= to ? vertex.l : courseBoundaryAt(width, to);
    if (!roomy(l1, vehicle)) return vehicle > 0 ? s0 + ((l0 - vehicle) / (l0 - l1)) * (s1 - s0) : s1;
    if (vertex.at.s >= to) break;
    [s0, l0] = [vertex.at.s, vertex.l];
  }
  return null;
}

// A Section's lanes, left to right.
const laneLists = new WeakMap<CompiledSection, readonly CompiledLane[]>();
function lanesOf(section: CompiledSection): readonly CompiledLane[] {
  let lanes = laneLists.get(section);
  if (!lanes) {
    lanes = section.lanes.elements.flatMap((element) => (element.kind === 'lane' ? [element.lane] : []));
    laneLists.set(section, lanes);
  }
  return lanes;
}

const roadOf = (section: CompiledSection, lane: CompiledLane, at: number): CourseRoad | undefined =>
  courseRoadOf(section.lanes, lane, at);

/**
 * The lanes and the racing line along the Route, as drivers and recovery read them. `racingLines` are the course's;
 * without them the racing line is the centre lane's centre.
 */
export function createCourseLaneField(route: CourseRoute, racingLines: RacingLines | null = null) {
  /*
   * One reading per station: within a step a driver reads one station several times over (a racing line path with an
   * offset reads its line there twice, its road's edges and so its place), and on the same resident Route a station
   * reads the same. Each of these keeps its latest station and answer, for the Route's occurrences it read.
   */
  const latest = <T>(read: (s: number) => T) => {
    let station = NaN,
      occurrences: CourseRoute['occurrences'] | null = null,
      answer: T;
    return (s: number): T => {
      if (s === station && occurrences === route.occurrences) return answer;
      answer = read(s);
      [station, occurrences] = [s, route.occurrences];
      return answer;
    };
  };
  // The occurrence at route station s (clamped to the Route), and the native station there.
  const place = latest((s: number) => {
    const occurrence = route.at(Math.min(route.end, Math.max(route.start, s)))!;
    const domain = occurrence.section.coordinates.domain;
    return { occurrence, at: Math.min(domain.end, Math.max(domain.start, sectionPosition(occurrence, s, 0).s)) };
  });
  // A lane index across the seam into `next` (its incoming Link), forward or backward; null when it does not continue.
  const across = (next: RouteOccurrence, lane: number, forward: boolean): number | null => {
    const link = next.incoming!;
    const from = link.from.section,
      to = next.section;
    const fromRoad = roadOf(from, link.from.lane, from.coordinates.domain.end),
      toRoad = roadOf(to, to.lanes.center, 0);
    if (!fromRoad || !toRoad) return null;
    const named = fromRoad.lanes.indexOf(link.from.lane),
      centre = toRoad.lanes.indexOf(to.lanes.center);
    if (forward) {
      const k = fromRoad.lanes.indexOf(lanesOf(from)[lane]!);
      const target = k < 0 ? undefined : toRoad.lanes[centre + k - named];
      return target ? lanesOf(to).indexOf(target) : null;
    }
    const k = toRoad.lanes.indexOf(lanesOf(to)[lane]!);
    const source = k < 0 ? undefined : fromRoad.lanes[named + k - centre];
    return source ? lanesOf(from).indexOf(source) : null;
  };
  // The lane nearest route lateral `l` in `occurrence` at native station `at`, among `candidates` (lane indices).
  const nearestLane = (occurrence: RouteOccurrence, at: number, l: number, candidates: readonly number[]) => {
    const lanes = lanesOf(occurrence.section);
    let best = candidates[0]!;
    for (const i of candidates)
      if (
        Math.abs(courseBoundaryAt(lanes[i]!.center, at) - occurrence.lateralOrigin - l) <
        Math.abs(courseBoundaryAt(lanes[best]!.center, at) - occurrence.lateralOrigin - l)
      )
        best = i;
    return best;
  };
  // The lanes of `occurrence` at native station `at` there for a vehicle `vehicle` wide: those `roomy` for it, or where
  // none is, every lane of positive width.
  const there = (occurrence: RouteOccurrence, at: number, vehicle: number) => {
    const lanes = lanesOf(occurrence.section).map((lane, i) => ({ i, width: courseBoundaryAt(lane.width, at) }));
    const fitting = lanes.filter(({ width }) => roomy(width, vehicle));
    return (fitting.length ? fitting : lanes.filter(({ width }) => roomy(width))).map(({ i }) => i);
  };
  // A lane carried across one seam; where it does not continue, the lane nearest it there for a vehicle `vehicle` wide.
  const carryAcross = (next: RouteOccurrence, lane: number, forward: boolean, vehicle: number) => {
    const mapped = across(next, lane, forward);
    if (mapped !== null) return mapped;
    const before = route.numbered(next.ordinal - 1)!;
    const [from, to] = forward ? [before, next] : [next, before];
    const fromAt = forward ? from.section.coordinates.domain.end : 0,
      toAt = forward ? 0 : to.section.coordinates.domain.end;
    const l = courseBoundaryAt(lanesOf(from.section)[lane]!.center, fromAt) - from.lateralOrigin;
    return nearestLane(to, toAt, l, there(to, toAt, vehicle));
  };
  // The racing line's route lateral at route station `s`.
  const lineL = latest((s: number) => {
    const { occurrence, at } = place(s);
    const section = occurrence.section;
    if (!racingLines) return courseBoundaryAt(section.lanes.center.center, at) - occurrence.lateralOrigin;
    return racingLines.lateral(section, at) - occurrence.lateralOrigin;
  });
  /*
   * Where lane `lane` of `occurrence` leaves a vehicle `vehicle` wide no room after native station `from`, and the lane
   * that has room there and beyond nearest it, of its road's or, where its road has none, of any. Null where it keeps
   * its room, or none has any. A closed lane leaves none from where it is closed, but to one `leaving` by it.
   */
  const narrows = (occurrence: RouteOccurrence, lane: number, from: number, vehicle: number, leaving: boolean) => {
    const { section } = occurrence,
      lanes = lanesOf(section),
      { center } = lanes[lane]!,
      to = section.coordinates.domain.end;
    const has = (lane: CompiledLane, at: number) =>
      (leaving || at < laneClosed(lane)) && roomy(courseBoundaryAt(lane.width, at), vehicle);
    const ends = (lane: CompiledLane, from: number) => {
      const at = narrowing(lane.width, from, to, vehicle),
        closed = laneClosed(lane);
      return leaving || closed > (at ?? to) ? at : closed;
    };
    if (!has(lanes[lane]!, from)) return null;
    const at = ends(lanes[lane]!, from);
    if (at === null) return null;
    const runOn = lanes.flatMap((other, i) => (has(other, at) && ends(other, at) !== at ? [i] : []));
    const road = roadOf(section, lanes[lane]!, at)?.lanes ?? [];
    const beside = runOn.filter((i) => road.includes(lanes[i]!));
    if (runOn.length === 0) return null;
    const l = courseBoundaryAt(center, at) - occurrence.lateralOrigin;
    return { at, lane: nearestLane(occurrence, at, l, beside.length ? beside : runOn) };
  };
  /*
   * The line of a lane: lane `lane` at route station `at` for a vehicle `vehicle` wide, moving onto the lane that runs
   * on where it ends (where it leaves the vehicle no room, or a seam it does not continue across), over the length
   * `moveLength` gives the size of the move. A lane's end beyond route station `until` is not its concern (K,
   * 2026-12-02: a rival keeping the lane where the road not taken begins, which ends beyond the parting it leaves at):
   * there it goes on in the lane nearest, and no closed lane is closed to it. It reads the Route on as that is laid, and keeps every stretch it has read, so
   * going back along it reads the same; a station is read from the stretches about it alone.
   */
  const laneLine = (
    lane: number,
    at: number,
    vehicle: number,
    moveLength: (size: number) => number,
    until = Infinity,
  ): DrivingLine => {
    const begin = place(at);
    const stretch = (from: number, lanes: number[]): LaneStretch => ({
      from,
      start: route.numbered(from)!.start,
      lanes,
      end: OPEN,
    });
    // The stretches in order, each ending no sooner than the one before.
    const stretches = [stretch(begin.occurrence.ordinal, [lane])];
    let last = stretches[0]!,
      read = begin.occurrence,
      laid: DrivingLine['at'] = (s) => along(s);
    const here = () => last.lanes.at(-1)!;
    // The last stretch ends at native station `end` of the occurrence read, the line moving onto lane `next` there.
    const endAt = (end: number, next: number) => {
      const lanes = lanesOf(read.section),
        size = Math.abs(courseBoundaryAt(lanes[here()]!.center, end) - courseBoundaryAt(lanes[next]!.center, end)),
        s = routePosition(read, end, 0).s,
        length = moveLength(size);
      // The next lane as far back as the move onto it begins.
      let from = read.ordinal;
      const back = [next];
      for (let o = read; o.start > s - length && route.numbered(from - 1); o = route.numbered(from)!) {
        back.unshift(carryAcross(o, back[0]!, false, vehicle));
        from--;
      }
      last.end = { s, length };
      stretches.push((last = stretch(from, back)));
      laid = (s) => along(s);
    };
    const readNarrowing = (from: number) => {
      for (;;) {
        const end = narrows(read, here(), from, vehicle, until < Infinity);
        if (!end || routePosition(read, end.at, 0).s > until) return;
        endAt(end.at, end.lane);
        from = end.at;
      }
    };
    readNarrowing(begin.at);
    const readOn = () => {
      for (let next = route.numbered(read.ordinal + 1); next; next = route.numbered(read.ordinal + 1)) {
        if (across(next, here(), true) === null && read.end <= until) {
          const lanes = lanesOf(read.section),
            seam = read.section.coordinates.domain.end;
          const runOn = lanes.flatMap((_, i) => (across(next!, i, true) === null ? [] : [i]));
          const fitting = runOn.filter((i) => roomy(courseBoundaryAt(lanes[i]!.width, seam), vehicle));
          const l = courseBoundaryAt(lanes[here()]!.center, seam) - read.lateralOrigin;
          endAt(seam, nearestLane(read, seam, l, fitting.length ? fitting : runOn));
        }
        last.lanes.push(carryAcross(next, here(), true, vehicle));
        read = next;
        readNarrowing(0);
      }
    };
    const centre = ({ from, start, lanes }: LaneStretch, s: number) => {
      const { occurrence, at } = place(Math.max(s, start));
      const own = lanesOf(occurrence.section)[lanes[occurrence.ordinal - from]!]!;
      return courseBoundaryAt(own.center, at) - occurrence.lateralOrigin;
    };
    // The index of the stretch the line is in at route station `s`: the first that does not end by there.
    const stretchAt = (s: number) => {
      let low = 0,
        high = stretches.length - 1;
      while (low < high) {
        const mid = (low + high) >>> 1;
        if (stretches[mid]!.end.s > s) high = mid;
        else low = mid + 1;
      }
      return low;
    };
    // The line at `s`: the last lane it is moving onto there, and back through the moves on the way to the lane it is in.
    const along = (s: number): number => {
      const own = stretchAt(s);
      let k = own;
      while (s > stretches[k]!.end.s - stretches[k]!.end.length) k++;
      let l = centre(stretches[k]!, s);
      while (k-- > own) {
        const from = stretches[k]!,
          { end } = from;
        l += ((centre(from, s) - l) * (1 - Math.cos((Math.PI * (s - end.s)) / end.length))) / 2;
      }
      return l;
    };
    return Object.freeze({
      get at() {
        readOn();
        return laid;
      },
      lane(s: number) {
        readOn();
        const own = stretches[stretchAt(s)]!;
        return own.lanes[place(Math.max(s, own.start)).occurrence.ordinal - own.from]!;
      },
    });
  };
  // The road at route station s: the centre lane's.
  const roadAt = (s: number) => {
    const { occurrence, at } = place(s);
    const section = occurrence.section;
    return { occurrence, at, road: roadOf(section, section.lanes.center, at)! };
  };
  // The edges of the road drivers drive, its open lanes, at route station `s` (route laterals).
  const roadEdges = latest((s: number): { readonly left: number; readonly right: number } => {
    const { occurrence, at, road } = roadAt(s);
    const { left, right } = openEdges(road, at);
    return Object.freeze({ left: left - occurrence.lateralOrigin, right: right - occurrence.lateralOrigin });
  });
  let notRunningOn = 0;
  const laneField = Object.freeze({
    /** The racing line. */
    racingLine: Object.freeze({ at: lineL, lane: null }) as DrivingLine,
    laneLine,
    /** The centre of lane `lane` at route station `s`, route lateral, where it is there for a vehicle `vehicle` wide. */
    laneCentre(s: number, lane: number, vehicle: number): number | null {
      const { occurrence, at } = place(s);
      const { width, center } = lanesOf(occurrence.section)[lane]!;
      return roomy(courseBoundaryAt(width, at), vehicle)
        ? courseBoundaryAt(center, at) - occurrence.lateralOrigin
        : null;
    },
    /** The edges of the road drivers drive, its open lanes, at route station `s` (route laterals). */
    roadEdges,
    /**
     * The ground a driver's way may take at route station `s` to clear a fixed object (route laterals): between the
     * course limits.
     */
    groundEdges(s: number): { readonly left: number; readonly right: number } {
      const { occurrence, at } = place(s);
      let left = -Infinity,
        right = Infinity;
      for (const line of occurrence.section.barriers) {
        const l = line.lateralAt(at);
        if (line.keep === 1) left = Math.max(left, l);
        else right = Math.min(right, l);
      }
      return { left: left - occurrence.lateralOrigin, right: right - occurrence.lateralOrigin };
    },
    /**
     * The lanes of the road drivers drive at route station `s` there for a vehicle `vehicle` wide (`roomy`), closed ones
     * too, as lane indices.
     */
    roadLanes(s: number, vehicle: number): number[] {
      const { occurrence, at, road } = roadAt(s);
      const lanes = lanesOf(occurrence.section);
      return road.lanes
        .filter((lane) => roomy(courseBoundaryAt(lane.width, at), vehicle))
        .map((lane) => lanes.indexOf(lane));
    },
    /** Whether lane `lane` is open to one driving on at route station `s`. */
    isOpen(s: number, lane: number) {
      const { occurrence, at } = place(s);
      return at < laneClosed(lanesOf(occurrence.section)[lane]!);
    },
    /**
     * The recovery lane at route station `s` of a vehicle `vehicle` wide at route lateral `l`, every vehicle's alike:
     * the open lane nearest `l` of those there for its vehicle that run on across the next seam (K, 2026-11-17); a lane
     * index. At the Route's end every lane there is a candidate; where none runs on, which should not happen, the
     * nearest of them all, counted in `recoveriesNotRunningOn`.
     */
    recoveryLane(s: number, l: number, vehicle: number) {
      const { occurrence, at } = place(s);
      const candidates = there(occurrence, at, vehicle).filter((lane) => laneField.isOpen(s, lane));
      const next = route.numbered(occurrence.ordinal + 1);
      const runOn = next ? candidates.filter((lane) => across(next, lane, true) !== null) : candidates;
      if (runOn.length === 0) notRunningOn++;
      return nearestLane(occurrence, at, l, runOn.length ? runOn : candidates);
    },
    /** A development record: how many recovery lanes were read where no lane there ran on across the next seam. */
    get recoveriesNotRunningOn() {
      return notRunningOn;
    },
    /** The recovery l at route station `s`: the centre of the recovery lane (`recoveryLane`) there, route lateral. */
    recoveryL(s: number, l: number, vehicle: number) {
      const { occurrence, at } = place(s);
      const lane = lanesOf(occurrence.section)[laneField.recoveryLane(s, l, vehicle)]!;
      return courseBoundaryAt(lane.center, at) - occurrence.lateralOrigin;
    },
  });
  return laneField;
}
