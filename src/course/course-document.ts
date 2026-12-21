import type { RepeatElement } from './course-repeat.js';
import { COURSE_DOCUMENT_LIMITS } from './course-limits.js';
import { RUN_RULE_LIMITS } from './run-rules.js';
import { CourseInputError, courseFailure, courseSuccess, type CourseResult } from './course-diagnostics.js';
import {
  AdmissionError,
  readArray,
  readDocument,
  readEnum,
  readIdentified,
  readNumber,
  readRecord,
  readString,
} from '../core/admission.js';
import { readRgb555 } from '../image/rgb555.js';

export const COURSE_DOCUMENT_VERSION = 73;
const ID = { maxLength: COURSE_DOCUMENT_LIMITS.idCodeUnits };

/** A station: `offset` metres (negative before) from a joint, the start of the plan element `joint` or `"end"`. */
export interface CoursePosition {
  readonly joint: string;
  readonly offset: number;
}

/** The joint at the end of a Section; no plan element has this id. */
export const SECTION_END_JOINT = 'end';

/**
 * One element of a Section's centreline: a straight, or an arc of `radius` turning `left` or `right`, each `length`
 * metres along the centreline.
 */
export type PlanElement =
  | { readonly kind: 'straight'; readonly id: string; readonly length: number }
  | {
      readonly kind: 'arc';
      readonly id: string;
      readonly length: number;
      readonly radius: number;
      readonly turn: 'left' | 'right';
    };

/**
 * A lateral position, metres right of the centreline: a number, or a named line plus `offset` — a Boundary, or a lane's
 * left edge, centre or right edge.
 */
export type Lateral =
  | number
  | { readonly boundary: string; readonly offset: number }
  | { readonly lane: string; readonly side: 'left' | 'center' | 'right'; readonly offset: number };

/** A width in metres: one number, or values at Positions from the Section's start to its end, straight between. */
export type CourseWidth = number | readonly { readonly at: CoursePosition; readonly width: number }[];

/** A lateral in metres (positive right), along a Section as a width is: one number, or values at Positions. */
export type CourseLateralLine = number | readonly { readonly at: CoursePosition; readonly lateral: number }[];

/** One element of a Section's cross-section, left to right: a lane, or a median between two lanes. */
export type LaneDocument =
  | { readonly kind: 'lane'; readonly id: string; readonly width: CourseWidth }
  | { readonly kind: 'median'; readonly width: CourseWidth };

export interface BoundaryDocument {
  readonly id: string;
  readonly knots: readonly { readonly at: CoursePosition; readonly lateral: Lateral }[];
}

export interface LinkDocument {
  readonly id: string;
  /** The lane the Link leaves by, at its Section's end; it continues as the next Section's centre lane. */
  readonly from: { readonly section: string; readonly lane: string };
  /** The Section the Link enters. */
  readonly to: string;
}

/**
 * A road Strip from `start` to `end` between its `left` and `right` edges (null: open to that side's infinity). Only
 * Boundaries and lanes carry lateral shape: an edge that varies refers to one's line.
 */
export interface StripDocument {
  readonly kind: 'strip';
  readonly start: CoursePosition;
  readonly end: CoursePosition;
  readonly left: Lateral | null;
  readonly right: Lateral | null;
  readonly color: StripColor | 'transparent' | null | StripDepthColors;
  readonly material: string | null;
}
/** A Strip's opaque color: one RGB555 color, or a pair through a change of sky. */
export type StripColor = number | StripColorPair;
/**
 * A Strip's color through a change of sky: `from` where the change begins, mixed toward `to` in linear light by the
 * change's share at each station, and `to` outside a change ([Strips](../../docs/content-and-gameplay.md#strips)).
 */
export interface StripColorPair {
  readonly from: number;
  readonly to: number;
}
/**
 * A Strip's colors by distance ahead of the camera: `near`, and each `far` color from its `beyond` (metres, strictly
 * increasing) to the next ([Strips](../../docs/content-and-gameplay.md#strips)).
 */
export interface StripDepthColors {
  readonly near: StripColor;
  readonly far: readonly { readonly beyond: number; readonly color: StripColor }[];
}
export type StripElementDocument = RepeatElement<
  | StripDocument
  | {
      readonly kind: 'text';
      readonly at: CoursePosition;
      readonly lateral: Lateral;
      readonly text: string;
      readonly height: number;
      readonly color: number;
    }
>;

/** A background: a sky picture, or one color over the whole frame, above the horizon and below it. */
export type BackgroundDocument =
  { readonly image: string; readonly horizonY: number; readonly yawOrigin: number } | { readonly color: number };
/**
 * An environment's window ([Tunnels](../../docs/content-and-gameplay.md#tunnels)): a picture standing across the road at
 * its knot, its colored texels the opening through which the environment and all beyond it are seen.
 */
export interface WindowDocument {
  readonly image: string;
  readonly lateral: Lateral;
  readonly groundOffset: number;
}
export interface EnvironmentDocument {
  readonly at: CoursePosition;
  readonly name: string;
  readonly background: BackgroundDocument;
  /** The environment's window, or null for none. */
  readonly window: WindowDocument | null;
  /** Metres from the knot over which its background replaces the one before it; 0 at once, as a window's must be. */
  readonly transition: number;
}
/** What falls in a weather stretch ([Weather](../../docs/content-and-gameplay.md#weather)). */
export const WEATHER_FALLING = Object.freeze(['rain', 'snow', 'sand'] as const);
export type WeatherFalling = (typeof WEATHER_FALLING)[number];
/** The wind in a weather stretch: none, or across the road from its left to its right. */
export const WEATHER_WIND = Object.freeze(['none', 'across'] as const);
export type WeatherWind = (typeof WEATHER_WIND)[number];
/**
 * A stretch of the Section from `start` to `end` in one weather: what falls, the wind, and its particle's pictures in
 * `palette`, the first as it falls and any after it in turn as it lands.
 */
export interface WeatherDocument {
  readonly start: CoursePosition;
  readonly end: CoursePosition;
  readonly falling: WeatherFalling;
  readonly wind: WeatherWind;
  readonly images: readonly string[];
  readonly palette: string;
}
export interface SpriteDocument {
  readonly kind: 'sprite';
  readonly image: string;
  readonly palette: string;
  readonly at: CoursePosition;
  readonly lateral: Lateral;
  readonly groundOffset: number;
  /** The placement's solid parts, or null when vehicles pass through it. */
  readonly body: SpriteBodyDocument | null;
  /**
   * Optional: a lying picture that is a tread, its layer's material (a surface material's ID), which a tire on it
   * stands on and pushes aside; absent, no tire treads it.
   */
  readonly tread?: { readonly material: string };
}

/**
 * A solid placement's body: its parts, one or more, each standing across the road beside the placement. One body
 * however many parts; a movable body is one part on the placement's lateral.
 */
export type SpriteBodyDocument = readonly SpriteBodyPartDocument[];

/**
 * A body's part: its middle `across` metres from the placement's lateral (in the lateral's direction), its width
 * across the road (m) and, for a movable one, how it moves (null: fixed).
 */
export interface SpriteBodyPartDocument {
  readonly across: number;
  readonly width: number;
  readonly movable: MovableBodyDocument | null;
}
/**
 * How a movable body moves: the elevation `launchDegrees` (0 or more, under 90) at which a hit throws it, the vehicle
 * coming near that starts it moving by itself (`near`, null: none does). A hit breaks it into the pieces its own
 * picture breaks into, one for a small one (Stage MO-5); one started moves whole. Its mass is its body's.
 */
export interface MovableBodyDocument {
  readonly launchDegrees: number;
  readonly near: NearStartDocument | null;
}

/**
 * A movable body's start by itself: when a vehicle comes `meters` or less before it along the Route, it sets off at
 * the speeds `along` the road, `across` it (in the lateral's direction) and `up`, m/s. Started upward, it flies
 * under gravity and lands; started level, it keeps its height over the road ([Points](../../docs/puffs.md#points)).
 * A level one moving across may walk `between` two laterals, metres right of where it stood (`from` at most 0, `to`
 * at least 0): it turns back at each, mirrored while it moves right; the field is absent where it walks on.
 */
export interface NearStartDocument {
  readonly meters: number;
  readonly along: number;
  readonly across: number;
  readonly up: number;
  readonly between?: readonly [from: number, to: number];
}

/**
 * A car that crosses the road by itself: vehicle `vehicle` in its sprite set's palette `palette`, standing at `at` on
 * lateral `lateral` (m, right positive) until a vehicle comes `near.meters` before it, then driving at `near`'s speeds
 * (along and across; `up` is 0) until its lateral passes `to`, where it is gone.
 */
export interface CrossingDocument {
  readonly vehicle: string;
  readonly palette: string;
  readonly at: CoursePosition;
  readonly lateral: number;
  readonly to: number;
  readonly near: NearStartDocument;
}

/**
 * One color Strip of a wall: the road's Strip with height in place of lateral. Each knot gives the Strip's `bottom` and
 * `top` in metres above the road at that station, under the road Strip's edge rule (bottom <= top). Its color has the road Strip's meanings; a wall has no
 * material, so a wall Strip never leaves color unchanged and its color is not null.
 */
interface WallStripDocument {
  readonly kind: 'strip';
  readonly color: number | 'transparent';
  readonly knots: readonly { readonly at: CoursePosition; readonly bottom: number; readonly top: number }[];
}
export type WallStripElementDocument = RepeatElement<WallStripDocument>;

/**
 * A wall along a Boundary from `start` to `end`. A solid wall is a line vehicles cannot cross; `solid` is null for a
 * wall vehicles pass through. Its picture is its `strips`, read like the road's with height as lateral, each within
 * `[start, end]`. An invisible wall has no strips and must be solid.
 */
export interface WallDocument {
  readonly boundary: string;
  readonly start: CoursePosition;
  readonly end: CoursePosition;
  readonly solid: SolidWallDocument | null;
  readonly strips: readonly WallStripElementDocument[];
}

/**
 * A solid wall's ends, at `start` and at `end`: each null where it joins a course limit or another solid wall, or the
 * thickness (m) of a declared free end, a fixed object that wide.
 */
export interface SolidWallDocument {
  readonly freeStart: number | null;
  readonly freeEnd: number | null;
}

/**
 * A ceiling: a level surface `height` metres above the road over Positions `start` to `end` and laterals `left` to
 * `right` (null open to infinity, as a Strip's edges), one RGB555 color. Looks alone: no material, no body, no shadow.
 */
export interface CeilingDocument {
  readonly start: CoursePosition;
  readonly end: CoursePosition;
  readonly left: Lateral | null;
  readonly right: Lateral | null;
  readonly height: number;
  readonly color: number;
}

export interface SectionDocument {
  readonly id: string;
  /** The centreline from the Section's origin, facing +Z. */
  readonly plan: readonly PlanElement[];
  readonly profile: readonly { readonly at: CoursePosition; readonly y: number; readonly curveLength: number }[];
  /** The cross-section's lanes and medians, left to right; lane `centerLane`'s centre lies `centerLateral` right of
   * the centreline. */
  readonly lanes: readonly LaneDocument[];
  readonly centerLane: string;
  readonly centerLateral: CourseLateralLine;
  readonly boundaries: readonly BoundaryDocument[];
  readonly strips: readonly StripElementDocument[];
  readonly walls: readonly WallDocument[];
  /** The Section's ceilings ([Ceilings](../../docs/content-and-gameplay.md#ceilings)). */
  readonly ceilings: readonly CeilingDocument[];
  readonly sprites: readonly RepeatElement<SpriteDocument>[];
  /** The vehicles that cross the Section's road by themselves ([Crossing cars](../../docs/content-and-gameplay.md#crossing-cars)). */
  readonly crossings: readonly CrossingDocument[];
  readonly environments: readonly RepeatElement<EnvironmentDocument>[];
  /** The Section's weather stretches, in order and apart; where none lies the weather is clear. */
  readonly weather: readonly WeatherDocument[];
  readonly gates: readonly CourseGateDocument[];
}

export interface CourseLandmarkDocument {
  readonly kind: 'checkpoint' | 'finish';
  readonly id: string;
  readonly at: CoursePosition;
}

export interface CourseGridSlotDocument {
  readonly at: CoursePosition;
  readonly lateral: Lateral;
}

export type CourseGateDocument =
  | CourseLandmarkDocument
  /**
   * The grids: each slot a Position and a lateral, as a sprite's. `grid` serves every run; `bikeGrid`,
   * when not null, serves the runs whose competitors all ride bikes.
   */
  | {
      readonly kind: 'start';
      readonly grid: readonly CourseGridSlotDocument[];
      readonly bikeGrid: readonly CourseGridSlotDocument[] | null;
    }
  /** Where the roads part, and the side this course's road takes there: route information, neither shape nor picture. */
  | { readonly kind: 'parting'; readonly at: CoursePosition; readonly side: 'left' | 'right' }
  /**
   * Where a road comes in (K, 2026-12-21): from `at`, its lane `lane` of the Section; the courses whose road it is,
   * `courses`; and the Section `parting` holding the parting they left this course's road at, the one it mirrors, or
   * null where they were never on it. Route information, neither shape nor picture.
   */
  | {
      readonly kind: 'joining';
      readonly at: CoursePosition;
      readonly lane: string;
      readonly parting: string | null;
      readonly courses: readonly string[];
    };

/** Position-free course rules; series own RACE settings. */
export interface CourseRules {
  readonly maxLaps: number;
}

export interface CourseDocument {
  readonly format: 'superoutride.course';
  readonly version: typeof COURSE_DOCUMENT_VERSION;
  /** The Section a course run enters. */
  readonly entry: string;
  /** The most laps a run may take on this course. */
  readonly maxLaps: number;
  /**
   * The compass direction of the road at the entry Section's origin, degrees clockwise from north in [0, 360):
   * presentation data that only the course map reads.
   */
  readonly bearing: number;
  readonly sections: readonly SectionDocument[];
  readonly links: readonly LinkDocument[];
}

function position(value: unknown, path: string): CoursePosition {
  const v = readRecord(value, path, ['joint', 'offset']);
  return Object.freeze({
    joint: readString(v.joint, `${path}/joint`, ID),
    offset: readNumber(v.offset, `${path}/offset`, {
      min: -COURSE_DOCUMENT_LIMITS.lengthMeters,
      max: COURSE_DOCUMENT_LIMITS.lengthMeters,
    }),
  });
}

function planElement(value: unknown, path: string): PlanElement {
  const kind = readEnum((value as { kind?: unknown } | null)?.kind, ['straight', 'arc'], `${path}/kind`);
  const v = readRecord(
    value,
    path,
    kind === 'arc' ? ['kind', 'id', 'length', 'radius', 'turn'] : ['kind', 'id', 'length'],
  );
  const id = readString(v.id, `${path}/id`, ID);
  if (id === SECTION_END_JOINT)
    throw new AdmissionError('invalid_value', `${path}/id`, `A plan element cannot be named ${JSON.stringify(id)}`);
  const length = readNumber(v.length, `${path}/length`, {
    min: 0,
    max: COURSE_DOCUMENT_LIMITS.lengthMeters,
    exclusiveMin: true,
  });
  if (kind === 'straight') return Object.freeze({ kind, id, length });
  return Object.freeze({
    kind,
    id,
    length,
    // Any finite radius: an arc is laid from its start pose, never from its centre (`compilePlanPath`).
    radius: readNumber(v.radius, `${path}/radius`, { min: 0, exclusiveMin: true }),
    turn: readEnum(v.turn, ['left', 'right'], `${path}/turn`),
  });
}

function lateral(value: unknown, path: string): Lateral {
  const bound = COURSE_DOCUMENT_LIMITS.lateralMeters;
  if (typeof value === 'number') return readNumber(value, path, { min: -bound, max: bound });
  if (value && typeof value === 'object' && 'lane' in value) {
    const v = readRecord(value, path, ['lane', 'side', 'offset']);
    return Object.freeze({
      lane: readString(v.lane, `${path}/lane`, ID),
      side: readEnum(v.side, ['left', 'center', 'right'], `${path}/side`),
      offset: readNumber(v.offset, `${path}/offset`, { min: -bound, max: bound }),
    });
  }
  const v = readRecord(value, path, ['boundary', 'offset']);
  return Object.freeze({
    boundary: readString(v.boundary, `${path}/boundary`, ID),
    offset: readNumber(v.offset, `${path}/offset`, { min: -bound, max: bound }),
  });
}

function boundary(value: unknown, path: string): BoundaryDocument {
  const v = readRecord(value, path, ['id', 'knots']);
  return Object.freeze({
    id: readString(v.id, `${path}/id`, ID),
    knots: readArray(
      v.knots,
      `${path}/knots`,
      (item, at) => {
        const knot = readRecord(item, at, ['at', 'lateral']);
        return Object.freeze({
          at: position(knot.at, `${at}/at`),
          lateral: lateral(knot.lateral, `${at}/lateral`),
        });
      },
      { max: COURSE_DOCUMENT_LIMITS.knots },
    ),
  });
}

/** A width: zero or more, and positive somewhere; a list of values that are all the same is one number. */
function width(value: unknown, path: string): CourseWidth {
  const range = { min: 0, max: COURSE_DOCUMENT_LIMITS.lateralMeters };
  if (typeof value === 'number') {
    const w = readNumber(value, path, range);
    if (w === 0) throw new AdmissionError('invalid_value', path, 'A width that is always zero is not written');
    return w;
  }
  const knots = readArray(
    value,
    path,
    (item, at) => {
      const knot = readRecord(item, at, ['at', 'width']);
      return Object.freeze({ at: position(knot.at, `${at}/at`), width: readNumber(knot.width, `${at}/width`, range) });
    },
    { min: 2, max: COURSE_DOCUMENT_LIMITS.knots },
  );
  if (knots.every((knot) => knot.width === knots[0]!.width))
    throw new AdmissionError('invalid_value', path, 'A width with one value throughout is written as that number');
  return knots;
}

/** A lateral along a Section: a list of values that are all the same is one number. */
function lateralLine(value: unknown, path: string): CourseLateralLine {
  const range = { min: -COURSE_DOCUMENT_LIMITS.lateralMeters, max: COURSE_DOCUMENT_LIMITS.lateralMeters };
  if (typeof value === 'number') return readNumber(value, path, range);
  const knots = readArray(
    value,
    path,
    (item, at) => {
      const knot = readRecord(item, at, ['at', 'lateral']);
      return Object.freeze({
        at: position(knot.at, `${at}/at`),
        lateral: readNumber(knot.lateral, `${at}/lateral`, range),
      });
    },
    { min: 2, max: COURSE_DOCUMENT_LIMITS.knots },
  );
  if (knots.every((knot) => knot.lateral === knots[0]!.lateral))
    throw new AdmissionError('invalid_value', path, 'A lateral with one value throughout is written as that number');
  return knots;
}

function lanes(value: unknown, path: string): SectionDocument['lanes'] {
  const ids = new Set<string>();
  const list = readArray(
    value,
    path,
    (item, at): LaneDocument => {
      const kind = readEnum((item as { kind?: unknown } | null)?.kind, ['lane', 'median'], `${at}/kind`);
      if (kind === 'median') {
        const v = readRecord(item, at, ['kind', 'width']);
        return Object.freeze({ kind, width: width(v.width, `${at}/width`) });
      }
      const v = readRecord(item, at, ['kind', 'id', 'width']);
      const id = readString(v.id, `${at}/id`, ID);
      if (ids.has(id)) throw new AdmissionError('duplicate_id', `${at}/id`, `Duplicate lane ID ${JSON.stringify(id)}`);
      ids.add(id);
      return Object.freeze({ kind, id, width: width(v.width, `${at}/width`) });
    },
    { min: 1, max: COURSE_DOCUMENT_LIMITS.lanes },
  );
  list.forEach((element, i) => {
    if (element.kind !== 'median') return;
    if (i === 0 || i === list.length - 1 || list[i - 1]!.kind === 'median')
      throw new AdmissionError('invalid_value', `${path}/${i}`, 'A median lies between two lanes');
  });
  return list;
}

function repeated<T>(
  value: unknown,
  path: string,
  limit: number,
  leaf: (value: unknown, path: string) => T,
  depth = 0,
): RepeatElement<T> {
  if (depth > COURSE_DOCUMENT_LIMITS.repeatDepth)
    throw new CourseInputError(
      'resource_limit',
      path,
      `Repeat nesting exceeds ${COURSE_DOCUMENT_LIMITS.repeatDepth} levels`,
    );
  if (value && typeof value === 'object' && (value as Record<string, unknown>).kind === 'repeat') {
    const v = readRecord(value, path, ['kind', 'every', 'count', 'elements']);
    const count = readNumber(v.count, `${path}/count`, {
      min: 2,
      max: COURSE_DOCUMENT_LIMITS.repeatCount,
      integer: true,
    });
    return Object.freeze({
      kind: 'repeat',
      every: readNumber(v.every, `${path}/every`, {
        min: 0,
        max: COURSE_DOCUMENT_LIMITS.lengthMeters,
        exclusiveMin: true,
      }),
      count,
      elements: readArray(v.elements, `${path}/elements`, (item, at) => repeated(item, at, limit, leaf, depth + 1), {
        min: 1,
        max: limit,
      }),
    });
  }
  return leaf(value, path);
}

function stripElement(value: unknown, path: string): StripElementDocument {
  return repeated(value, path, COURSE_DOCUMENT_LIMITS.stripElements, stripLeaf);
}
function stripColor(value: unknown, path: string): StripColor {
  if (typeof value !== 'object' || value === null) return readRgb555(value, path);
  const pair = readRecord(value, path, ['from', 'to']);
  return Object.freeze({ from: readRgb555(pair.from, `${path}/from`), to: readRgb555(pair.to, `${path}/to`) });
}
function depthColors(value: unknown, path: string): StripDepthColors {
  const v = readRecord(value, path, ['near', 'far']);
  const far = readArray(
    v.far,
    `${path}/far`,
    (item, at) => {
      const entry = readRecord(item, at, ['beyond', 'color']);
      return Object.freeze({
        beyond: readNumber(entry.beyond, `${at}/beyond`, {
          min: 0,
          max: COURSE_DOCUMENT_LIMITS.lengthMeters,
          exclusiveMin: true,
        }),
        color: stripColor(entry.color, `${at}/color`),
      });
    },
    { min: 1, max: COURSE_DOCUMENT_LIMITS.farColors },
  );
  far.forEach((entry, i) => {
    if (i > 0 && entry.beyond <= far[i - 1]!.beyond)
      throw new AdmissionError('invalid_value', `${path}/far/${i}/beyond`, 'Far colors begin in increasing order');
  });
  return Object.freeze({ near: stripColor(v.near, `${path}/near`), far });
}
function stripLeaf(value: unknown, path: string): Exclude<StripElementDocument, { kind: 'repeat' }> {
  const kind = value && typeof value === 'object' ? (value as Record<string, unknown>).kind : undefined;
  const metre = (value: unknown, at: string, positive = false) =>
    readNumber(value, at, { min: 0, max: COURSE_DOCUMENT_LIMITS.lengthMeters, exclusiveMin: positive });
  if (kind === 'strip') {
    const v = readRecord(value, path, ['kind', 'start', 'end', 'left', 'right', 'color', 'material']);
    return Object.freeze({
      kind,
      start: position(v.start, `${path}/start`),
      end: position(v.end, `${path}/end`),
      left: v.left === null ? null : lateral(v.left, `${path}/left`),
      right: v.right === null ? null : lateral(v.right, `${path}/right`),
      color:
        v.color === null || v.color === 'transparent'
          ? v.color
          : typeof v.color === 'object' && 'near' in v.color
            ? depthColors(v.color, `${path}/color`)
            : stripColor(v.color, `${path}/color`),
      material: v.material === null ? null : readString(v.material, `${path}/material`, ID),
    });
  }
  if (kind === 'text') {
    const v = readRecord(value, path, ['kind', 'at', 'lateral', 'text', 'height', 'color']);
    // A wrong type is a shape error; a string outside the character set is a value error.
    if (typeof v.text !== 'string') throw new CourseInputError('invalid_shape', `${path}/text`, 'Expected a string');
    if (v.text.length > COURSE_DOCUMENT_LIMITS.textCodeUnits)
      throw new CourseInputError(
        'resource_limit',
        `${path}/text`,
        `Strip text exceeds ${COURSE_DOCUMENT_LIMITS.textCodeUnits} code units`,
      );
    if (!/^[A-Z0-9 ]+$/.test(v.text))
      throw new CourseInputError(
        'invalid_value',
        `${path}/text`,
        'Strip text supports one or more uppercase ASCII letters, digits or spaces',
      );
    return Object.freeze({
      kind,
      at: position(v.at, `${path}/at`),
      lateral: lateral(v.lateral, `${path}/lateral`),
      text: v.text,
      height: metre(v.height, `${path}/height`, true),
      color: readRgb555(v.color, `${path}/color`),
    });
  }
  throw new CourseInputError('unsupported_feature', `${path}/kind`, 'Unknown Strip authoring construct');
}

function background(value: unknown, path: string): BackgroundDocument {
  if (value !== null && typeof value === 'object' && Object.hasOwn(value, 'color')) {
    const b = readRecord(value, path, ['color']);
    return Object.freeze({ color: readRgb555(b.color, `${path}/color`) });
  }
  const b = readRecord(value, path, ['image', 'horizonY', 'yawOrigin']);
  return Object.freeze({
    image: readString(b.image, `${path}/image`, ID),
    horizonY: readNumber(b.horizonY, `${path}/horizonY`, { min: 0, max: Number.MAX_SAFE_INTEGER }),
    yawOrigin: readNumber(b.yawOrigin, `${path}/yawOrigin`, { min: -360, max: 360 }),
  });
}
function environment(value: unknown, path: string): EnvironmentDocument {
  const e = readRecord(value, path, ['at', 'name', 'background', 'window', 'transition']);
  const w = e.window === null ? null : readRecord(e.window, `${path}/window`, ['image', 'lateral', 'groundOffset']);
  const transition = readNumber(e.transition, `${path}/transition`, { min: 0, max: Number.MAX_SAFE_INTEGER });
  if (w && transition !== 0)
    throw new CourseInputError(
      'invalid_appearance',
      `${path}/transition`,
      'An environment with a window changes at once',
    );
  return Object.freeze({
    at: position(e.at, `${path}/at`),
    name: readString(e.name, `${path}/name`, ID),
    background: background(e.background, `${path}/background`),
    window:
      w &&
      Object.freeze({
        image: readString(w.image, `${path}/window/image`, ID),
        lateral: lateral(w.lateral, `${path}/window/lateral`),
        groundOffset: readNumber(w.groundOffset, `${path}/window/groundOffset`, {
          min: -COURSE_DOCUMENT_LIMITS.heightMeters,
          max: COURSE_DOCUMENT_LIMITS.heightMeters,
        }),
      }),
    transition,
  });
}
function weather(value: unknown, path: string): WeatherDocument {
  const w = readRecord(value, path, ['start', 'end', 'falling', 'wind', 'images', 'palette']);
  return Object.freeze({
    start: position(w.start, `${path}/start`),
    end: position(w.end, `${path}/end`),
    falling: readEnum(w.falling, WEATHER_FALLING, `${path}/falling`),
    wind: readEnum(w.wind, WEATHER_WIND, `${path}/wind`),
    images: readArray(w.images, `${path}/images`, (item, at) => readString(item, at, ID), {
      min: 1,
      max: COURSE_DOCUMENT_LIMITS.weatherImages,
    }),
    palette: readString(w.palette, `${path}/palette`, ID),
  });
}
function sprite(value: unknown, path: string): SpriteDocument {
  const s = readRecord(value, path, [
    'kind',
    'image',
    'palette',
    'at',
    'lateral',
    'groundOffset',
    'body',
    ...(value !== null && typeof value === 'object' && 'tread' in value ? ['tread'] : []),
  ]);
  if (s.kind !== 'sprite') throw new CourseInputError('unsupported_feature', `${path}/kind`, 'Expected sprite');
  return Object.freeze({
    kind: 'sprite',
    image: readString(s.image, `${path}/image`, ID),
    palette: readString(s.palette, `${path}/palette`, ID),
    at: position(s.at, `${path}/at`),
    lateral: lateral(s.lateral, `${path}/lateral`),
    groundOffset: readNumber(s.groundOffset, `${path}/groundOffset`, {
      min: -COURSE_DOCUMENT_LIMITS.heightMeters,
      max: COURSE_DOCUMENT_LIMITS.heightMeters,
    }),
    body: s.body === null ? null : spriteBody(s.body, `${path}/body`),
    ...(s.tread !== undefined && { tread: spriteTread(s.tread, `${path}/tread`) }),
  });
}
function spriteTread(value: unknown, path: string): { readonly material: string } {
  const t = readRecord(value, path, ['material']);
  return Object.freeze({ material: readString(t.material, `${path}/material`, ID) });
}
function spriteBody(value: unknown, path: string): SpriteBodyDocument {
  const parts = readArray(value, path, bodyPart, { min: 1, max: COURSE_DOCUMENT_LIMITS.bodyParts });
  parts.forEach((part, i) => {
    if (part.movable !== null && (parts.length > 1 || part.across !== 0))
      throw new CourseInputError(
        'invalid_placement',
        `${path}/${i}/movable`,
        "A movable body is one part on its placement's lateral",
      );
  });
  return parts;
}
function bodyPart(value: unknown, path: string): SpriteBodyPartDocument {
  const b = readRecord(value, path, ['across', 'width', 'movable']);
  return Object.freeze({
    across: readNumber(b.across, `${path}/across`, {
      min: -COURSE_DOCUMENT_LIMITS.lateralMeters,
      max: COURSE_DOCUMENT_LIMITS.lateralMeters,
    }),
    width: readNumber(b.width, `${path}/width`, {
      min: 0,
      max: COURSE_DOCUMENT_LIMITS.lateralMeters,
      exclusiveMin: true,
    }),
    movable: b.movable === null ? null : movableBody(b.movable, `${path}/movable`),
  });
}
function movableBody(value: unknown, path: string): MovableBodyDocument {
  const m = readRecord(value, path, ['launchDegrees', 'near']);
  return Object.freeze({
    launchDegrees: readNumber(m.launchDegrees, `${path}/launchDegrees`, { min: 0, max: 90, exclusiveMax: true }),
    near: m.near === null ? null : nearStart(m.near, `${path}/near`),
  });
}
function crossing(value: unknown, path: string): CrossingDocument {
  const v = readRecord(value, path, ['vehicle', 'palette', 'at', 'lateral', 'to', 'near']);
  const lateralLimit = { min: -COURSE_DOCUMENT_LIMITS.lateralMeters, max: COURSE_DOCUMENT_LIMITS.lateralMeters };
  const out = Object.freeze({
    vehicle: readString(v.vehicle, `${path}/vehicle`, ID),
    palette: readString(v.palette, `${path}/palette`, ID),
    at: position(v.at, `${path}/at`),
    lateral: readNumber(v.lateral, `${path}/lateral`, lateralLimit),
    to: readNumber(v.to, `${path}/to`, lateralLimit),
    near: nearStart(v.near, `${path}/near`),
  });
  if (out.near.between)
    throw new CourseInputError('unsupported_feature', `${path}/near/between`, 'A crossing car crosses once');
  // It drives on the road, towards `to`.
  if (out.near.up !== 0)
    throw new CourseInputError('invalid_numeric_domain', `${path}/near/up`, 'A crossing car drives on the road');
  if (Math.sign(out.to - out.lateral) !== Math.sign(out.near.across) || out.near.across === 0)
    throw new CourseInputError('invalid_value', `${path}/near/across`, 'A crossing car drives across towards `to`');
  return out;
}
function nearStart(value: unknown, path: string): NearStartDocument {
  const walks = value !== null && typeof value === 'object' && Object.hasOwn(value, 'between');
  const n = readRecord(value, path, ['meters', 'along', 'across', 'up', ...(walks ? ['between'] : [])]);
  const speed = { min: -COURSE_DOCUMENT_LIMITS.objectSpeedMps, max: COURSE_DOCUMENT_LIMITS.objectSpeedMps };
  const out = {
    meters: readNumber(n.meters, `${path}/meters`, { min: 0, max: COURSE_DOCUMENT_LIMITS.objectNearMeters }),
    along: readNumber(n.along, `${path}/along`, speed),
    across: readNumber(n.across, `${path}/across`, speed),
    up: readNumber(n.up, `${path}/up`, { min: 0, max: COURSE_DOCUMENT_LIMITS.objectSpeedMps }),
  };
  if (!walks) return Object.freeze(out);
  // A level point walking across, turning back at `from` and `to`, metres right of where it stood.
  const bound = COURSE_DOCUMENT_LIMITS.lateralMeters;
  const [from, to] = readArray(
    n.between,
    `${path}/between`,
    (item, at) => readNumber(item, at, { min: -bound, max: bound }),
    {
      min: 2,
      max: 2,
    },
  ) as [number, number];
  if (from > 0 || to < 0 || from === to)
    throw new CourseInputError('invalid_value', `${path}/between`, 'A walk runs from at most 0 to at least 0, apart');
  if (out.up !== 0 || out.across === 0)
    throw new CourseInputError('invalid_value', `${path}/across`, 'A walking point moves level and across');
  return Object.freeze({ ...out, between: Object.freeze([from, to] as const) });
}
function wallStrip(value: unknown, path: string): WallStripDocument {
  const v = readRecord(value, path, ['kind', 'color', 'knots']);
  if (v.kind !== 'strip')
    throw new CourseInputError('unsupported_feature', `${path}/kind`, 'Unknown wall Strip construct');
  const height = { min: -COURSE_DOCUMENT_LIMITS.wallHeightMeters, max: COURSE_DOCUMENT_LIMITS.wallHeightMeters };
  return Object.freeze({
    kind: 'strip',
    color: v.color === 'transparent' ? v.color : readRgb555(v.color, `${path}/color`),
    knots: readArray(
      v.knots,
      `${path}/knots`,
      (item, at) => {
        const knot = readRecord(item, at, ['at', 'bottom', 'top']);
        return Object.freeze({
          at: position(knot.at, `${at}/at`),
          bottom: readNumber(knot.bottom, `${at}/bottom`, height),
          top: readNumber(knot.top, `${at}/top`, height),
        });
      },
      { max: COURSE_DOCUMENT_LIMITS.knots },
    ),
  });
}
function wall(value: unknown, path: string): WallDocument {
  const v = readRecord(value, path, ['boundary', 'start', 'end', 'solid', 'strips']);
  const solid = v.solid === null ? null : solidWall(v.solid, `${path}/solid`);
  const strips = readArray(
    v.strips,
    `${path}/strips`,
    (item, at) => repeated(item, at, COURSE_DOCUMENT_LIMITS.stripElements, wallStrip),
    { max: COURSE_DOCUMENT_LIMITS.stripElements },
  );
  if (strips.length === 0 && !solid)
    throw new CourseInputError('invalid_value', `${path}/solid`, 'An invisible wall (no strips) must be solid');
  return Object.freeze({
    boundary: readString(v.boundary, `${path}/boundary`, ID),
    start: position(v.start, `${path}/start`),
    end: position(v.end, `${path}/end`),
    solid,
    strips,
  });
}
function ceiling(value: unknown, path: string): CeilingDocument {
  const v = readRecord(value, path, ['start', 'end', 'left', 'right', 'height', 'color']);
  return Object.freeze({
    start: position(v.start, `${path}/start`),
    end: position(v.end, `${path}/end`),
    left: v.left === null ? null : lateral(v.left, `${path}/left`),
    right: v.right === null ? null : lateral(v.right, `${path}/right`),
    height: readNumber(v.height, `${path}/height`, {
      min: 0,
      max: COURSE_DOCUMENT_LIMITS.wallHeightMeters,
      exclusiveMin: true,
    }),
    color: readRgb555(v.color, `${path}/color`),
  });
}
function solidWall(value: unknown, path: string): SolidWallDocument {
  const v = readRecord(value, path, ['freeStart', 'freeEnd']);
  const thickness = (end: unknown, at: string) =>
    end === null
      ? null
      : readNumber(end, at, { min: 0, max: COURSE_DOCUMENT_LIMITS.lateralMeters, exclusiveMin: true });
  return Object.freeze({
    freeStart: thickness(v.freeStart, `${path}/freeStart`),
    freeEnd: thickness(v.freeEnd, `${path}/freeEnd`),
  });
}
function environments(value: unknown, path: string): SectionDocument['environments'] {
  return readArray(
    value,
    path,
    (item, at) => repeated(item, at, COURSE_DOCUMENT_LIMITS.environmentKnots, environment),
    { min: 1, max: COURSE_DOCUMENT_LIMITS.environmentKnots },
  );
}

function section(value: unknown, path: string): SectionDocument {
  const v = readRecord(value, path, [
    'id',
    'plan',
    'profile',
    'lanes',
    'centerLane',
    'centerLateral',
    'boundaries',
    'strips',
    'walls',
    'ceilings',
    'sprites',
    'crossings',
    'environments',
    'weather',
    'gates',
  ]);
  return Object.freeze({
    id: readString(v.id, `${path}/id`, ID),
    plan: readIdentified(v.plan, `${path}/plan`, planElement, { max: COURSE_DOCUMENT_LIMITS.planElements }),
    profile: readArray(
      v.profile,
      `${path}/profile`,
      (item, at) => {
        const node = readRecord(item, at, ['at', 'y', 'curveLength']);
        return Object.freeze({
          at: position(node.at, `${at}/at`),
          y: readNumber(node.y, `${at}/y`, {
            min: -COURSE_DOCUMENT_LIMITS.heightMeters,
            max: COURSE_DOCUMENT_LIMITS.heightMeters,
          }),
          curveLength: readNumber(node.curveLength, `${at}/curveLength`, {
            min: 0,
            max: COURSE_DOCUMENT_LIMITS.lengthMeters,
          }),
        });
      },
      { max: COURSE_DOCUMENT_LIMITS.profile },
    ),
    lanes: lanes(v.lanes, `${path}/lanes`),
    centerLane: readString(v.centerLane, `${path}/centerLane`, ID),
    centerLateral: lateralLine(v.centerLateral, `${path}/centerLateral`),
    boundaries: readIdentified(v.boundaries, `${path}/boundaries`, boundary, {
      max: COURSE_DOCUMENT_LIMITS.boundaries,
    }),
    strips: readArray(v.strips, `${path}/strips`, (item, at) => stripElement(item, at), {
      max: COURSE_DOCUMENT_LIMITS.stripElements,
    }),
    walls: readArray(v.walls, `${path}/walls`, wall, { max: COURSE_DOCUMENT_LIMITS.walls }),
    ceilings: readArray(v.ceilings, `${path}/ceilings`, ceiling, { max: COURSE_DOCUMENT_LIMITS.ceilings }),
    sprites: readArray(
      v.sprites,
      `${path}/sprites`,
      (item, at) => repeated(item, at, COURSE_DOCUMENT_LIMITS.spritePlacements, sprite),
      { max: COURSE_DOCUMENT_LIMITS.spritePlacements },
    ),
    crossings: readArray(v.crossings, `${path}/crossings`, crossing, { max: COURSE_DOCUMENT_LIMITS.crossings }),
    environments: environments(v.environments, `${path}/environments`),
    weather: readArray(v.weather, `${path}/weather`, weather, { max: COURSE_DOCUMENT_LIMITS.weatherStretches }),
    gates: readArray(v.gates, `${path}/gates`, gate, { max: COURSE_DOCUMENT_LIMITS.gates }),
  });
}

function gate(value: unknown, path: string): CourseGateDocument {
  const kind = value && typeof value === 'object' ? (value as Record<string, unknown>).kind : undefined;
  if (kind === 'start') {
    const v = readRecord(value, path, ['kind', 'grid', 'bikeGrid']);
    const grid = (slots: unknown, at: string) =>
      readArray(
        slots,
        at,
        (item, at) => {
          const slot = readRecord(item, at, ['at', 'lateral']);
          return Object.freeze({ at: position(slot.at, `${at}/at`), lateral: lateral(slot.lateral, `${at}/lateral`) });
        },
        { max: COURSE_DOCUMENT_LIMITS.startGridSlots },
      );
    return Object.freeze({
      kind,
      grid: grid(v.grid, `${path}/grid`),
      bikeGrid: v.bikeGrid === null ? null : grid(v.bikeGrid, `${path}/bikeGrid`),
    });
  }
  if (kind === 'checkpoint' || kind === 'finish') {
    const v = readRecord(value, path, ['kind', 'id', 'at']);
    return Object.freeze({
      kind,
      id: readString(v.id, `${path}/id`, ID),
      at: position(v.at, `${path}/at`),
    });
  }
  if (kind === 'parting') {
    const v = readRecord(value, path, ['kind', 'at', 'side']);
    return Object.freeze({
      kind,
      at: position(v.at, `${path}/at`),
      side: readEnum(v.side, ['left', 'right'], `${path}/side`),
    });
  }
  if (kind === 'joining') {
    const v = readRecord(value, path, ['kind', 'at', 'lane', 'parting', 'courses']);
    return Object.freeze({
      kind,
      at: position(v.at, `${path}/at`),
      lane: readString(v.lane, `${path}/lane`, ID),
      parting: v.parting === null ? null : readString(v.parting, `${path}/parting`, ID),
      courses: readArray(v.courses, `${path}/courses`, (item, at) => readString(item, at, ID), {
        min: 1,
        max: COURSE_DOCUMENT_LIMITS.joiningCourses,
      }),
    });
  }
  throw new CourseInputError('invalid_gate', `${path}/kind`, 'Unknown gate kind');
}

/**
 * The only course-document admission: own and normalize schema-valid authoring, including semantically
 * incomplete drafts, as a detached deeply frozen value. Diagnostics name `document` when supplied.
 */
export function readCourseDocument(input: unknown, document = ''): CourseResult<CourseDocument> {
  try {
    // Format and version are checked before the current schema's fields.
    const v = readDocument(
      input,
      ['format', 'version', 'entry', 'maxLaps', 'bearing', 'sections', 'links'],
      'superoutride.course',
      COURSE_DOCUMENT_VERSION,
    );
    const result: CourseDocument = Object.freeze({
      format: 'superoutride.course',
      version: COURSE_DOCUMENT_VERSION,
      entry: readString(v.entry, '/entry', ID),
      maxLaps: readNumber(v.maxLaps, '/maxLaps', { min: 1, max: RUN_RULE_LIMITS.laps, integer: true }),
      bearing: readNumber(v.bearing, '/bearing', { min: 0, max: 360, exclusiveMax: true }),
      sections: readIdentified(v.sections, '/sections', section, { max: COURSE_DOCUMENT_LIMITS.sections }),
      links: readIdentified(
        v.links,
        '/links',
        (item, at) => {
          const link = readRecord(item, at, ['id', 'from', 'to']);
          const from = readRecord(link.from, `${at}/from`, ['section', 'lane']);
          return Object.freeze({
            id: readString(link.id, `${at}/id`, ID),
            from: Object.freeze({
              section: readString(from.section, `${at}/from/section`, ID),
              lane: readString(from.lane, `${at}/from/lane`, ID),
            }),
            to: readString(link.to, `${at}/to`, ID),
          });
        },
        { max: COURSE_DOCUMENT_LIMITS.links },
      ),
    });
    const gateIds = new Set<string>();
    let gateCount = 0;
    result.sections.forEach((section, i) => {
      gateCount += section.gates.length;
      if (gateCount > COURSE_DOCUMENT_LIMITS.gates)
        throw new CourseInputError(
          'invalid_gate',
          `/sections/${i}/gates`,
          `Course admits at most ${COURSE_DOCUMENT_LIMITS.gates} gates`,
        );
      section.gates.forEach((gate, j) => {
        if ('id' in gate) {
          if (gateIds.has(gate.id))
            throw new CourseInputError('invalid_gate', `/sections/${i}/gates/${j}/id`, `Duplicate gate ID ${gate.id}`);
          gateIds.add(gate.id);
        }
      });
    });
    if (courseImageNames(result).length > COURSE_DOCUMENT_LIMITS.images)
      throw new CourseInputError(
        'resource_limit',
        '/sections',
        `A course uses at most ${COURSE_DOCUMENT_LIMITS.images} images`,
      );
    return courseSuccess(result);
  } catch (error) {
    if (error instanceof AdmissionError) return courseFailure(error, document);
    throw error;
  }
}

/**
 * The images a course uses, by name, each once in order of first use: its environments' backgrounds and windows, its
 * sprites' images and its weather's particles' images. They are the files `content/images/<name>.json`.
 */
export function courseImageNames(document: CourseDocument): readonly string[] {
  const names = new Set<string>();
  for (const section of document.sections) {
    visitElements(section.environments, (environment) => {
      if ('image' in environment.background) names.add(environment.background.image);
      if (environment.window) names.add(environment.window.image);
    });
    visitElements(section.sprites, (sprite) => names.add(sprite.image));
    for (const stretch of section.weather) for (const image of stretch.images) names.add(image);
  }
  return [...names];
}

function visitElements<T>(elements: readonly RepeatElement<T>[], leaf: (element: T) => void): void {
  for (const element of elements)
    if ((element as { kind?: unknown }).kind === 'repeat')
      visitElements((element as { elements: RepeatElement<T>[] }).elements, leaf);
    else leaf(element as T);
}

/**
 * Admit a saved course document from its raw bytes. The byte ceiling measures the input as saved,
 * before UTF-8 decoding and JSON parsing (`parseCourseDocumentBytes`); the parsed value then passes
 * `readCourseDocument`.
 */
export function readCourseDocumentBytes(bytes: Uint8Array, document = ''): CourseResult<CourseDocument> {
  const parsed = parseCourseDocumentBytes(bytes, document);
  return parsed.ok ? readCourseDocument(parsed.value, document) : parsed;
}

/** A saved course document's raw bytes within the byte ceiling, decoded as UTF-8 and parsed as JSON, not yet read. */
export function parseCourseDocumentBytes(bytes: Uint8Array, document = ''): CourseResult<unknown> {
  if (bytes.byteLength > COURSE_DOCUMENT_LIMITS.jsonBytes)
    return courseFailure(
      new CourseInputError('resource_limit', '', `Document exceeds ${COURSE_DOCUMENT_LIMITS.jsonBytes} UTF-8 bytes`),
      document,
    );
  let input: unknown;
  try {
    input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError)
      return courseFailure(new CourseInputError('parse_failure', '', error.message), document);
    throw error;
  }
  return { ok: true, value: input };
}
