import type { CompiledCourse } from './compiler/compiled-course.js';
import type { CompiledCourseLandmark } from './compiler/course-rules.js';
import { courseRoadOf } from './course-lanes.js';
import { layCourseLap, type RoadPosition } from './course-route.js';

export interface RouteCrossSection {
  readonly s: number;
  readonly left: number;
  readonly right: number;
}

export interface RouteRaceLine extends RouteCrossSection {
  readonly landmark: CompiledCourseLandmark;
  readonly kind: 'checkpoint' | 'finish';
  readonly lap: number;
  /** The middle of the road the route runs there. */
  readonly middle: number;
  readonly finish: boolean;
}

/** Arrival owns a forward crossing. Width is the closed route coordinate domain at the line. */
export function routeCrossingFraction(
  line: RouteCrossSection,
  previous: RoadPosition,
  current: RoadPosition,
): number | null {
  if (!(previous.s < line.s && current.s >= line.s)) return null;
  const u = (line.s - previous.s) / (current.s - previous.s);
  const l = previous.l + u * (current.l - previous.l);
  return l >= line.left && l <= line.right ? u : null;
}

/**
 * A run's race lines, by number from 0: each of a lap's checkpoints and FINISH, one lap after another from the entry
 * (a Section run before it, from a start before the line, places none). A lap's lines are kept once and line `i` is the
 * lap's `i` modulo their count, on its lap: nothing is kept of the lines or the laps passed. A circuit's run ends
 * through the FINISH of lap `lapCount`.
 */
export function createRouteCrossSections(course: CompiledCourse, lapCount: number) {
  const lap = layCourseLap(course.sections[0]);
  const bounds = { left: 0, right: 0 };
  // A lap's lines, each in the Section holding its station (the one after a seam), with its closed width there.
  const lapLines = lap.sections.flatMap((section, index) => {
    const { checkpoints, finish } = course.gates.intervals.find((interval) => interval.section === section)!;
    return [...checkpoints, ...(finish ? [finish] : [])].map((landmark) => {
      const seam = landmark.at.s === section.coordinates.domain.end && lap.has(index + 1);
      const owner = seam ? index + 1 : index,
        native = seam ? 0 : landmark.at.s;
      const { coordinates, lanes } = lap.sections[owner % lap.sections.length]!;
      coordinates.domain.lateralAt(native, bounds);
      const road = courseRoadOf(lanes, lanes.center, native)!;
      const kind: RouteRaceLine['kind'] = landmark === finish ? 'finish' : 'checkpoint';
      return { landmark, kind, owner, native, middle: (road.left + road.right) / 2, ...bounds };
    });
  });
  const lapOf = (i: number) => Math.floor(i / lapLines.length);
  const count = lapLines.length === 0 ? 0 : lapLines.length * (lap.circuit ? lapCount : 1);
  const stationOf = (i: number) => {
    const { owner, native } = lapLines[i % lapLines.length]!;
    return lap.startOf(lapOf(i) * lap.sections.length + owner) + native;
  };
  const line = (i: number): RouteRaceLine | null => {
    if (i >= count) return null;
    const { landmark, kind, owner, middle, left, right } = lapLines[i % lapLines.length]!;
    const lateralOrigin = lap.lateralOriginOf(lapOf(i) * lap.sections.length + owner);
    return Object.freeze({
      s: stationOf(i),
      left: left - lateralOrigin,
      right: right - lateralOrigin,
      middle: middle - lateralOrigin,
      landmark,
      kind,
      lap: lapOf(i) + 1,
      finish: kind === 'finish' && (!lap.circuit || lapOf(i) + 1 === lapCount),
    });
  };
  // How many race lines lie at or before route station `s`: those of the laps ended before its own, and on from there.
  const linesTo = (s: number) => {
    let i = Math.min(count, Math.max(0, Math.floor(s / lap.length) - 1) * lapLines.length);
    while (i < count && stationOf(i) <= s) i++;
    return i;
  };
  return Object.freeze({
    /** How many the run has; `Infinity` without end. */
    count,
    /** How many a lap has, or the one way along a LINEAR course: its sections, as each ends at one. */
    perLap: lapLines.length,
    /** Line `i`; null past the run's last. */
    line,
    /** The station of the place at `s` on the lap where it lies nearest station `to` (`layCourseLap`). */
    nearest: lap.nearest,
    /** The first beyond route station `s`; null past the run's last. */
    after: (s: number) => line(linesTo(s)),
    /** The stage route station `s` lies in: one more than the race lines at or before it. */
    stageAt: (s: number) => linesTo(s) + 1,
  });
}
