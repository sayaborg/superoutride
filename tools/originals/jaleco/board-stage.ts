/**
 * A stage of JALECO's driving board as its original gives it to its course's laying ([Original road
 * data](../../../docs/originals/README.md#two-roads)): its roads, heights, pictures, skies and objects (`BoardStage`),
 * and what its hooks are given once it is laid out (`BoardCourseContext`).
 */
import type { ArcPlanLimits } from '../shared/arc-plan.js';
import type { CoursePath } from '../shared/course-path.js';
import type { PiecewiseLinear } from '../shared/piecewise-linear.js';
import type { Material } from '../shared/road-surface.js';
import type { lanesOverTwoRoads } from '../shared/two-roads.js';
import type { VerticalRadii } from '../shared/vertical-curves.js';
import { LINE_PIXELS, type PaintedRun } from './road-lines.js';
import type { RightAngle } from './road-plan.js';
import type { HeldStretch, RoadNumber, RoadPlanRecord, RoadTables } from './road-tables.js';

/** How far the course reaches beyond the outermost road's centre on each side, units: a line's half. */
export const LIMIT_UNITS = LINE_PIXELS / 2;

/**
 * The course's limit on `side`, units across P: `LIMIT_UNITS` beyond the outermost road's centre there, road 2's P's and
 * road 1's `road1`, null where it bounds nothing.
 */
export const limitLateral = (side: -1 | 1, road1: number | null) =>
  side * (Math.max(0, road1 === null ? 0 : side * road1) + LIMIT_UNITS);
/** A run of a road's picture across: its painted run, its colors over a stripe's period, and its material. */
export interface ColoredRun {
  readonly run: PaintedRun;
  readonly colors: readonly (number | null)[];
  readonly material: Material | null;
}

/** A car's place on a stage's grid: its lateral (units across from its road's centre), its road and its position. */
export interface BoardGridSlot {
  readonly lateral: number;
  readonly road: RoadNumber;
  readonly position: number;
}

/** A course's heights along it: its bends and kinks at positions, metres up, and how far apart its two roads lie. */
export interface BoardHeights {
  readonly bends: readonly { readonly from: number; readonly to: number; readonly curvature: number }[];
  readonly kinks: readonly { readonly at: number; readonly change: number }[];
  /** How far apart in height the two roads lie at position `p`, metres. */
  apart(p: number): number;
  /** How far the original's road `road` lies above the road the course takes at position `p`, metres. */
  rise(road: RoadNumber, p: number): number;
  /**
   * Where the original's two roads part in height, in order: there the road the course does not take beside it is not
   * pictured, its ground's color laid in its place (K, 2026-12-11).
   */
  readonly parted: readonly { readonly from: number; readonly to: number }[];
}

/** The positions the two roads' heights are sampled at for where they part (K, 2026-12-11). */
export const PARTED_STEP = 8;

/**
 * Where two roads part in height (`BoardHeights.parted`): each run of positions sampled every `PARTED_STEP` from 0 at
 * which they lie more than `PARTED` metres apart (`apart`), to the next sample or `end`.
 */
export function partedStretches(apart: (p: number) => number, end: number) {
  const parted: { from: number; to: number }[] = [];
  for (let p = 0; p < end; p += PARTED_STEP) {
    if (!(apart(p) > PARTED)) continue;
    const last = parted.at(-1);
    if (last && last.to === p) last.to = Math.min(p + PARTED_STEP, end);
    else parted.push({ from: p, to: Math.min(p + PARTED_STEP, end) });
  }
  return parted;
}

/**
 * A picture between the roads' heights are rounded to, metres, one board baked for each picture, height and mirroring
 * (K, 2026-12-11; K changes it), and the most it is stretched to, times its height at its own scale.
 */
export const FACE_STEP = 0.5;
export const FACE_MOST = 4;

/**
 * How far apart in height two roads part, metres: half `FACE_STEP`, where a picture between them rounds to more than
 * nothing (K, 2026-12-11, 2026-12-12), both originals alike.
 */
export const PARTED = FACE_STEP / 2;

/**
 * A picture between the roads where they lie `apart` metres (the other road over the course's, less where under) and
 * its own height at its scale is `own` metres: its height, `apart` rounded to `FACE_STEP` and held at `FACE_MOST` times
 * `own`; whether it is held there; and whether it hangs from the course's road, the other lying lower, or stands on it.
 */
export function faceHeight(apart: number, own: number) {
  const most = FACE_MOST * own,
    height = Math.round(Math.abs(apart) / FACE_STEP) * FACE_STEP;
  return {
    height: Math.min(height, most),
    capped: height > most,
    hanging: apart < 0,
  };
}

/** A sky's knot along a course: its station, its image, how long its change takes, metres, and its yaw origin in a Section from `s`. */
export interface BoardSkyKnot {
  readonly s: number;
  readonly image: string;
  readonly transition: number;
  yawIn(s: number): number;
}

/**
 * A sprite placed on a course; one that a hit throws or breaks has a movable body (`thrown`), one that sets off
 * by itself as a vehicle comes near its start (`near`).
 */
export interface BoardSprite {
  readonly s: number;
  readonly image: string;
  readonly palette: string;
  readonly lateral: number;
  readonly groundOffset: number;
  readonly body: number | readonly { readonly across: number; readonly width: number }[] | null;
  readonly thrown?: true;
  readonly near?: { readonly meters: number; readonly along: number; readonly across: number; readonly up: number };
  /** A lying thing a tire treads: its layer's material. */
  readonly tread?: string;
  /** The images it shows in turn after its own, each for `seconds`. */
  readonly cycle?: { readonly seconds: number; readonly images: readonly string[] };
}

/** A car that crosses the road by itself at station `s`, from lateral `lateral` to `to`, metres. */
export interface BoardCrossing {
  readonly s: number;
  readonly vehicle: string;
  readonly palette: string;
  readonly lateral: number;
  readonly to: number;
  readonly near: { readonly meters: number; readonly along: number; readonly across: number; readonly up: number };
}

/**
 * Which of the original's roads the course takes where: P is road 2 but from `switchAt` on, road 1 there; `course(p)` the
 * original's road the course takes at `p`, its held road or road 2; `original(road, p)` the original's road a course's
 * road (2 P, 1 the other) is at `p`.
 */
export interface BoardCourseRoads {
  readonly switchAt: number;
  course(p: number): RoadNumber;
  original(road: RoadNumber, p: number): RoadNumber;
}

/**
 * A half of a street the course does not take where two cross at a right angle (K, 2026-11-27):
 * its corner, whether it is the street the course leaves, on ahead of the corner (`ahead`), or the one it takes, back
 * from it (`back`), the positions it is drawn over, and where a line `x` units right of its centre lies there, units
 * across P.
 */
export interface BoardStreet {
  readonly corner: RightAngle;
  readonly side: 'ahead' | 'back';
  /** Where it is drawn in its picture, positions; and where it runs on plain beyond that, if it does. */
  readonly from: number;
  readonly to: number;
  readonly plain: { readonly from: number; readonly to: number } | null;
  lateral(p: number, x: number): number;
}

/** What a course's hooks are given once it is laid out: its stations and its roads' places and drawing. */
export interface BoardCourseContext {
  /** A position's station, metres, and a station's position. */
  station(p: number): number;
  positionOf(s: number): number;
  /** Where the course's road begins: its stations before it are laid back for its grid. */
  readonly back: number;
  readonly path: CoursePath;
  /** Road 1's centre as drawn, units across from P; where road 1 leaves P, and where its picture ends. */
  readonly shown1: PiecewiseLinear;
  readonly leavesAt: number;
  readonly notTakenEnd: number;
  /** Whether the course's road `road` (2 P, 1 the other) is drawn at position `p`. */
  drawn(road: RoadNumber, p: number): boolean;
  readonly roads: BoardCourseRoads;
  /** Its heights, as its stage gave them. */
  readonly heights: BoardHeights;
  /**
   * Its streets, and its limit on side `side` (-1 left, 1 right) at position `p`, units across P; where a line `x`
   * units right of its road's centre lies at `p`, units across P (`bend`: the same but where the course crosses
   * streets at a corner, its road there the street it is on).
   */
  readonly streets: readonly BoardStreet[];
  limit(p: number, side: -1 | 1): number;
  bend(p: number, x: number): number;
  /**
   * The street the right angle at `at` leaves (`leaves`) or takes (`takes`), whole and straight, drawn there or not:
   * whether it is taken across P at `p`, and where a line `x` units right of its centre lies there, units across P.
   */
  street(at: number, street: 'leaves' | 'takes'): { taken(p: number): boolean; lateral(p: number, x: number): number };
}

/** A stage of an original on the board, as its course is laid from it. */
export interface BoardStage {
  readonly id: string;
  readonly name: string;
  readonly planLimits: ArcPlanLimits;
  /** Its two roads' tables to `end`, road 1's and road 2's. */
  readonly roads: readonly [RoadTables, RoadTables];
  /** The turns its original shows at right angles, each turned by its degrees about its record's start (K, 2026-11-15). */
  readonly rightAngles: readonly RightAngle[];
  /** The kinds of its pictures its tables draw at a right angle (a street across), not drawn where two streets cross. */
  readonly acrossKinds: ReadonlySet<number>;
  readonly goal: number;
  readonly end: number;
  readonly checkpoint: number | null;
  /** Its original's least vertical radii and grade limit (`VERTICAL_RULES`). */
  readonly radii: VerticalRadii;
  readonly limit: number;
  /**
   * Its one scale, metres: a road position along as long as a unit across, as its original's screen draws them (K,
   * 2026-12-17; [one scale along and across](../../../docs/originals/raising-an-original.md#4-length-and-time)).
   */
  readonly unit: number;
  /** The stretches the original holds the car on a road over, the course's road there; elsewhere road 2. */
  readonly held: readonly HeldStretch[];
  readonly grid: readonly BoardGridSlot[];
  readonly lanes: ReturnType<typeof lanesOverTwoRoads>;
  /** Its heights, given the road the course takes at each position, the original's road number (`BoardCourseRoads`). */
  heights(roads: BoardCourseRoads): BoardHeights;
  /** Positions where a Section is cut besides where the roads part and meet and a hold changes. */
  readonly cuts: readonly number[];
  /** Positions where its roads' colors change, its pictures changing there as where a record's does (`runsOf`). */
  readonly colorChanges: readonly number[];
  /** The positions a stripe's colors span. */
  readonly stripePeriod: number;
  /** The ground where nothing else gives one: beneath a clear run, between the roads and beyond the limits. */
  readonly clearGround: Material;
  /** The lanes' material where the held road's picture gives none. */
  readonly laneGround: Material;
  /** The original's road `road`'s picture across at position `p`, its record there `record`. */
  runsOf(road: RoadNumber, record: RoadPlanRecord, p: number): readonly ColoredRun[];
  /** Its skies' knots. */
  skies(context: BoardCourseContext): readonly BoardSkyKnot[];
  /** Its sprites. */
  sprites(context: BoardCourseContext): readonly BoardSprite[];
  /** Its cars that cross the road by themselves; none where absent. */
  crossings?(context: BoardCourseContext): readonly BoardCrossing[];
}
