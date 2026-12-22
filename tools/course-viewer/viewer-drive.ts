import type { CompiledCourse } from '../../src/course/compiler/compiled-course.js';
import type { CompiledSection } from '../../src/course/compiler/course-graph.js';
import { courseBoundaryAt } from '../../src/course/course-boundaries.js';
import type { CompiledLane } from '../../src/course/course-lanes.js';
import { createCourseRoute, sectionPosition, type RouteOccurrence } from '../../src/course/course-route.js';
import { createPlanCoordinateSample } from '../../src/course/geometry/plan-coordinate.js';
import { transformPlanarPoint } from '../../src/core/planar-transform.js';
import { createCourseLaneField } from '../../src/race/course-lane-field.js';
import { roomy } from '../../src/course/course-lanes.js';
import { CONDUCT, laneIntent, moveOffset, type LaneIntent, type LaneMove } from '../../src/race/lane-following.js';

/**
 * The viewer's drive: one car going along a lane of the Route, the camera riding on it. The car keeps to its lane's
 * centre as the race carries a driver's lane along the Route (`createCourseLaneField`'s `carry` and `targetL`: across
 * each seam the lane continues); where its lane ends ahead
 * (narrower than the car, or a seam it does not continue across) it moves to the lane beside it that continues, as a
 * driver that keeps lanes does, over `max(CONDUCT.moveLeast, speed · CONDUCT.moveSeconds)`.
 */

/** Metres: the car's width; a lane narrower than it ends for it. */
export const CAR_WIDTH = 1.8;
/** Metres along the road over which the car's heading is read from its lateral's change. */
const HEADING_STEP = 0.5;

/** A car's place: its route station, its lane's intent and, while it moves to another lane, that move. */
export interface Car {
  s: number;
  readonly intent: LaneIntent;
  move: LaneMove | null;
}

/**
 * Where a car stands, in the occurrences the viewer draws: the drawn occurrence of its Section, its native station and
 * lateral, its world point, heading and grade, and its station on the drawn Route.
 */
export interface CarPose {
  readonly occurrence: RouteOccurrence;
  /** Its station on the drawn Route: its route station less the start of its occurrence plus its drawn one's. */
  readonly routeS: number;
  readonly s: number;
  readonly l: number;
  /** World x and z (not relative to the layout's origin) and the road's height there. */
  readonly x: number;
  readonly z: number;
  readonly y: number;
  /** World yaw, the way it goes: along its lane, or across to another. */
  readonly heading: number;
  /** The road's rise for each metre it goes. */
  readonly grade: number;
}

// A Section's lanes, left to right, medians not counted: the race's lane indices.
const lanesOf = (section: CompiledSection): CompiledLane[] =>
  section.lanes.elements.flatMap((element) => (element.kind === 'lane' ? [element.lane] : []));

/**
 * The drive over `course`, its car drawn in `drawn`, the occurrences the viewer lays out: the car's occurrence is drawn
 * where the drawn occurrence of its Section lies, so the drawing is the occurrence the car is in, whatever lap it is on
 * and whether or not a lap closes.
 */
export function createDrive(course: CompiledCourse, drawn: readonly RouteOccurrence[]) {
  // The Route, held where it is asked for: lap after lap on a circuit.
  const { route, hold } = createCourseRoute(course.sections[0]);
  const laneField = createCourseLaneField(route);
  const sample = createPlanCoordinateSample();
  const metrics = { curvature: 0, offsetMetric: 1 };
  // The occurrence at route station s, and its native station, the Route held from there through `to`.
  const place = (s: number, to = s) => {
    hold(s, to);
    const occurrence = route.at(Math.min(route.end, Math.max(0, s)))!;
    return {
      occurrence,
      at: Math.min(occurrence.end - occurrence.start, Math.max(0, sectionPosition(occurrence, s, 0).s)),
    };
  };
  // The car's route lateral at route station s.
  const lateral = (car: Car, s: number) => laneField.targetL(s, car.intent) + (car.move ? moveOffset(car.move, s) : 0);

  return Object.freeze({
    /** The lanes at route station s: each its index, its centre's native lateral and its width. */
    lanesAt(s: number) {
      const { occurrence, at } = place(s);
      return lanesOf(occurrence.section).map((lane, index) => ({
        index,
        l: courseBoundaryAt(lane.center, at),
        width: courseBoundaryAt(lane.width, at),
      }));
    },
    /** The lane at route station s nearest the centreline that has room for the car (or any, where none has). */
    nearestLane(s: number): number {
      const lanes = this.lanesAt(s).filter((lane) => roomy(lane.width));
      const fitting = lanes.filter((lane) => roomy(lane.width, CAR_WIDTH));
      const candidates = fitting.length ? fitting : lanes;
      return candidates.reduce((best, lane) => (Math.abs(lane.l) < Math.abs(best.l) ? lane : best)).index;
    },
    /** A car at route station s in lane `lane` (an index of `lanesAt(s)`). */
    car(s: number, lane: number): Car {
      return { s, intent: laneIntent(CAR_WIDTH, lane, s), move: null };
    },
    /**
     * The car moved `distance` metres on, carrying its lane, at `speed` metres a second (for its moves); false where
     * the Route has ended.
     */
    advance(car: Car, distance: number, speed: number): boolean {
      const length = Math.max(CONDUCT.moveLeast, speed * CONDUCT.moveSeconds);
      const next = car.s + distance;
      hold(car.s, next + length);
      const terminal = route.terminal;
      car.s = terminal === null ? next : Math.min(next, terminal);
      laneField.carry(car.intent, car.s);
      if (car.move && car.s >= car.move.at + car.move.length) car.move = null;
      // Its lane ending within a move's length ahead: move to the lane beside it that continues.
      const end = car.move ? null : laneField.laneEnd(car.s, car.s + length, car.intent);
      if (end && end.merge !== null) {
        const from = lateral(car, car.s);
        car.intent.lane = end.merge;
        car.intent.at = car.s;
        car.move = { from: from - laneField.targetL(car.s, car.intent), at: car.s, length };
      }
      return terminal === null || car.s < terminal;
    },
    /** Where the car stands now. */
    pose(car: Car): CarPose {
      const { occurrence: driven, at } = place(car.s, car.s + HEADING_STEP);
      const section = driven.section;
      const occurrence = drawn.find((o) => o.section === section) ?? driven;
      const l = sectionPosition(driven, car.s, lateral(car, car.s)).l;
      const world = transformPlanarPoint(occurrence.worldFromSection, section.coordinates.toWorld(at, l, sample));
      const native = section.coordinates.toWorld(at, 0, sample).heading;
      // A metre of s takes it `offsetMetric` metres along the road at its lateral, and `drift` metres across.
      const drift = (lateral(car, car.s + HEADING_STEP) - lateral(car, car.s)) / HEADING_STEP;
      const { offsetMetric } = section.coordinates.metricsAt(at, l, metrics);
      return {
        occurrence,
        routeS: car.s - driven.start + occurrence.start,
        s: at,
        l,
        x: world.x,
        z: world.z,
        y: section.height.sample(at) + occurrence.heightOrigin,
        heading: native + occurrence.rotation + Math.atan2(drift, offsetMetric),
        grade: section.height.sampleDifferential(at).dYdS / Math.hypot(offsetMetric, drift),
      };
    },
  });
}

export type Drive = ReturnType<typeof createDrive>;
