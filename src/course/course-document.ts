import type { RepeatElement } from './course-repeat.js';
import { FORMAT_STEP_METERS } from './course-coordinate-domain.js';
import { COURSE_DOCUMENT_LIMITS } from './course-limits.js';
import { RUN_RULE_LIMITS } from './run-rules.js';
import { CourseInputError, courseFailure, courseSuccess, type CourseResult } from './course-diagnostics.js';
import {
  AdmissionError,
  readArray,
  readBoolean,
  readDocument,
  readEnum,
  readIdentified,
  readNumber,
  readRecord,
  readString,
  requireAdmission,
} from '../core/admission.js';
import { readRgb555 } from '../image/rgb555.js';

export const COURSE_DOCUMENT_VERSION = 79;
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

/** Metres along a Section: one number, or values `Name` at Positions from its start to its end, straight between. */
export type CourseValueLine<Name extends string> =
  number | readonly ({ readonly at: CoursePosition } & Readonly<Record<Name, number>>)[];
export type CourseWidth = CourseValueLine<'width'>;
/** Positive right of the centreline. */
export type CourseLateralLine = CourseValueLine<'lateral'>;

/** One element of a Section's cross-section, left to right: a lane, or a median between two lanes. */
export type LaneDocument =
  | { readonly kind: 'lane'; readonly id: string; readonly width: CourseWidth }
  | { readonly kind: 'median'; readonly width: CourseWidth };

export interface BoundaryDocument {
  readonly id: string;
  readonly knots: readonly { readonly at: CoursePosition; readonly lateral: Lateral }[];
}

/**
 * How a Section leaves for the next Section of the course: by its lane `lane` at its end, which continues as the next
 * Section's centre lane.
 */
export interface SectionExitDocument {
  readonly lane: string;
}

/**
 * A parting at a Section's start: the side this course's road takes there, and two or more Boundaries of the Section,
 * each running from its start, that edge the road not taken. A competitor leaving there goes along their middle.
 */
export interface SectionPartingDocument {
  readonly side: 'left' | 'right';
  readonly roadNotTaken: readonly string[];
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
 * A Strip's color through a change of sky: `from` where the change begins, mixed toward `to`, code by code, by the
 * change's share at each station, and `to` outside a change
 * ([Strips](../../docs/specifications/courses.md#strips)).
 */
export interface StripColorPair {
  readonly from: number;
  readonly to: number;
}
/**
 * A Strip's colors by distance ahead of the camera: `near`, and each `far` color from its `beyond` (metres, strictly
 * increasing) to the next ([Strips](../../docs/specifications/courses.md#strips)).
 */
export interface StripDepthColors {
  readonly near: StripColor;
  readonly far: readonly { readonly beyond: number; readonly color: StripColor }[];
}
/**
 * A placement's palette through a change of sky: `from` where the change begins, mixed toward `to` by the change's
 * share where it stands, as the ground beneath it (`StripColorPair`).
 */
export interface SpritePalettePair {
  readonly from: string;
  readonly to: string;
}
export type StripElementDocument = RepeatElement<StripDocument>;

/**
 * A background: a sky picture in its colors, or in those of its palettes `palette` names, or one color over the whole
 * frame, above the horizon and below it.
 */
export type BackgroundDocument =
  | {
      readonly image: string;
      readonly palette?: string;
      readonly horizonY: number;
      readonly yawOrigin: number;
    }
  | { readonly color: number };
/**
 * An environment's window ([Tunnels](../../docs/specifications/courses.md#tunnels)): a picture standing
 * across the road at its knot, its colored texels the opening through which the environment and all beyond it are seen.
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
  /**
   * Optional: metres from the knot, short of `transition`, over which its picture replaces the one before it, while the
   * colors change over `transition`; absent, over `transition`.
   */
  readonly swap?: number;
  /** Optional: the light the vehicles are seen in, the RGB555 color white has in it; absent, white. */
  readonly light?: number;
}
/** What falls in a weather stretch ([Weather](../../docs/specifications/courses.md#weather)). */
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
  readonly palette: string | SpritePalettePair;
  readonly at: CoursePosition;
  readonly lateral: Lateral;
  readonly groundOffset: number;
  /** Optional: vehicles pass through it though its image has a body; absent, it is solid as its image is. */
  readonly passable?: true;
  /** Optional: a movable thing's start by itself; absent, only a hit moves it. */
  readonly near?: NearStartDocument;
  /**
   * Optional: a lying picture that is a tread, its layer's material (a surface material's ID), which a tire on it
   * stands on and pushes aside; absent, no tire treads it.
   */
  readonly tread?: { readonly material: string };
  /** Optional: it stands at the GOAL alone, on a circuit's road past a run's last FINISH; absent, on every lap. */
  readonly goal?: true;
  /** Optional: the pictures it shows in turn after its own, again and again; absent, its own alone. */
  readonly cycle?: SpriteCycleDocument;
}

/** The images a placement shows in turn after its own, each in its `palette`, its own and each for `seconds`. */
export interface SpriteCycleDocument {
  readonly seconds: number;
  readonly images: readonly string[];
}

/**
 * A movable body's start by itself: when a vehicle comes `meters` or less before it along the Route, it sets off at the
 * speeds `along` the road, `across` it (in the lateral's direction) and `up`, m/s. Started upward, it flies under
 * gravity and lands; started level, it keeps its height over the road
 * ([Points](../../docs/specifications/puffs.md#points)). A level one moving across may walk `between` two laterals,
 * metres right of where it stood (`from` at most 0, `to` at least 0): it turns back at each, mirrored while it moves
 * right; the field is absent where it walks on.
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
  readonly sprites: readonly RepeatElement<SpriteDocument>[];
  /** The vehicles that cross the Section's road by themselves ([Crossing cars](../../docs/specifications/courses.md#crossing-cars)). */
  readonly crossings: readonly CrossingDocument[];
  readonly environments: readonly RepeatElement<EnvironmentDocument>[];
  /** The Section's weather stretches, in order and apart; where none lies the weather is clear. */
  readonly weather: readonly WeatherDocument[];
  readonly gates: readonly CourseGateDocument[];
  /** The parting its road begins at; null where no roads part at its start. */
  readonly parting: SectionPartingDocument | null;
  /** How the Section leaves for the next one; null at a linear course's last Section, which nothing follows. */
  readonly exit: SectionExitDocument | null;
}

/** How the camera sees the player off at a finish: it stands `before` metres short of the line, having slowed over its last `over` metres of road. */
export interface SeesOffDocument {
  readonly before: number;
  readonly over: number;
}

/**
 * The crowd that runs in round the player once it stands past a finish: groups of one picture, which runs left, showing
 * its `images` in turn in `palette`, each for `seconds`. Every group sets off as the player comes to a stand and runs
 * straight across the road for `run` seconds.
 */
export interface CrowdDocument extends SpriteCycleDocument {
  readonly palette: string;
  readonly run: number;
  readonly groups: readonly CrowdGroupDocument[];
}

/** A crowd's group: `ahead` metres on from the player along the road, it runs from `from` metres beside it to `to`, right positive. */
export interface CrowdGroupDocument {
  readonly ahead: number;
  readonly from: number;
  readonly to: number;
}

export interface CourseLandmarkDocument {
  readonly kind: 'checkpoint' | 'finish';
  readonly id: string;
  readonly at: CoursePosition;
  /**
   * A finish's alone: the run's ending here is the camera standing short of the line while the player drives on and away
   * (K, 2026-12-31). Absent: the camera follows the player to its stop.
   */
  readonly seesOff?: SeesOffDocument;
  /** A finish's alone, never with `seesOff`: the player stops past it and a crowd runs in round it (K, 2026-12-31). */
  readonly crowd?: CrowdDocument;
  /**
   * A finish's alone, never with another ending: the player stops past it by its handbrake, turned round (K,
   * 2026-12-31).
   */
  readonly handbrake?: true;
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
  /**
   * Where a road comes in (K, 2026-12-21): from `at`, its lane `lane` of the Section; the courses whose road it is,
   * `courses`; and the Section `parting` beginning at the parting they left this course's road at, the one it mirrors, or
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

/** A course's kinds: a circuit runs its Sections round in laps, a linear course once, to its last Section's end. */
export const COURSE_KINDS = Object.freeze(['CIRCUIT', 'LINEAR'] as const);
export type CourseKind = (typeof COURSE_KINDS)[number];

/**
 * A course: its Sections in order, the first the one a run enters. Each Section is followed by the next in the list;
 * the last by the first on a circuit, by nothing on a linear course.
 */
export interface CourseDocument {
  readonly format: 'superoutride.course';
  readonly version: typeof COURSE_DOCUMENT_VERSION;
  readonly kind: CourseKind;
  /** The most laps a run may take on this course. */
  readonly maxLaps: number;
  /**
   * The compass direction of the road at the first Section's origin, degrees clockwise from north in [0, 360):
   * presentation data that only the course map reads.
   */
  readonly bearing: number;
  readonly sections: readonly SectionDocument[];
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

/** Values `name` along a Section, no less than `min`: a list of values that are all the same is one number. */
function valueLine<Name extends 'width' | 'lateral'>(
  value: unknown,
  path: string,
  name: Name,
  min: number,
): CourseValueLine<Name> {
  const range = { min, max: COURSE_DOCUMENT_LIMITS.lateralMeters };
  if (typeof value === 'number') return readNumber(value, path, range);
  const knots = readArray(
    value,
    path,
    (item, at) => {
      const knot = readRecord(item, at, ['at', name]);
      const values = { [name]: readNumber(knot[name], `${at}/${name}`, range) } as Record<Name, number>;
      return Object.freeze({ at: position(knot.at, `${at}/at`), ...values });
    },
    { min: 2, max: COURSE_DOCUMENT_LIMITS.knots },
  );
  if (knots.every((knot) => knot[name] === knots[0]![name]))
    throw new AdmissionError('invalid_value', path, `A ${name} with one value throughout is written as that number`);
  return knots;
}

/** A width: zero or more, and positive somewhere. */
function width(value: unknown, path: string): CourseWidth {
  const line = valueLine(value, path, 'width', 0);
  if (line === 0) throw new AdmissionError('invalid_value', path, 'A width that is always zero is not written');
  return line;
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

/** The most elements each of a Section's lists whose elements may repeat holds, and a repeat's elements within it. */
export const REPEATED_LISTS = Object.freeze({
  strips: COURSE_DOCUMENT_LIMITS.stripElements,
  sprites: COURSE_DOCUMENT_LIMITS.spritePlacements,
  environments: COURSE_DOCUMENT_LIMITS.environmentKnots,
});

/** An element, by `leaf`, or a repeat of at most `limit` elements a level. */
export function readRepeatElement<T>(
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
      elements: readArray(
        v.elements,
        `${path}/elements`,
        (item, at) => readRepeatElement(item, at, limit, leaf, depth + 1),
        {
          min: 1,
          max: limit,
        },
      ),
    });
  }
  return leaf(value, path);
}

function stripElement(value: unknown, path: string): StripElementDocument {
  return readRepeatElement(value, path, REPEATED_LISTS.strips, stripLeaf);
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
  throw new CourseInputError('unsupported_feature', `${path}/kind`, 'Unknown Strip authoring construct');
}

/** The optional fields, of `keys`, that `value` has. */
const named = (value: unknown, keys: readonly string[]) =>
  keys.filter((key) => value !== null && typeof value === 'object' && key in value);
function background(value: unknown, path: string): BackgroundDocument {
  if (value !== null && typeof value === 'object' && Object.hasOwn(value, 'color')) {
    const b = readRecord(value, path, ['color']);
    return Object.freeze({ color: readRgb555(b.color, `${path}/color`) });
  }
  const b = readRecord(value, path, ['image', ...named(value, ['palette']), 'horizonY', 'yawOrigin']);
  return Object.freeze({
    image: readString(b.image, `${path}/image`, ID),
    ...(b.palette !== undefined && { palette: readString(b.palette, `${path}/palette`, ID) }),
    horizonY: readNumber(b.horizonY, `${path}/horizonY`, { min: 0, max: Number.MAX_SAFE_INTEGER }),
    yawOrigin: readNumber(b.yawOrigin, `${path}/yawOrigin`, { min: -360, max: 360 }),
  });
}
function environment(value: unknown, path: string): EnvironmentDocument {
  const e = readRecord(value, path, [
    'at',
    'name',
    'background',
    'window',
    'transition',
    ...named(value, ['swap', 'light']),
  ]);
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
    ...(e.swap !== undefined && {
      swap: readNumber(e.swap, `${path}/swap`, { min: 0, max: transition, exclusiveMax: true }),
    }),
    ...(e.light !== undefined && { light: readRgb555(e.light, `${path}/light`) }),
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
    ...named(value, ['passable', 'near', 'tread', 'goal', 'cycle']),
  ]);
  if (s.kind !== 'sprite') throw new CourseInputError('unsupported_feature', `${path}/kind`, 'Expected sprite');
  return Object.freeze({
    kind: 'sprite',
    image: readString(s.image, `${path}/image`, ID),
    palette: spritePalette(s.palette, `${path}/palette`),
    at: position(s.at, `${path}/at`),
    lateral: lateral(s.lateral, `${path}/lateral`),
    groundOffset: readNumber(s.groundOffset, `${path}/groundOffset`, {
      min: -COURSE_DOCUMENT_LIMITS.heightMeters,
      max: COURSE_DOCUMENT_LIMITS.heightMeters,
    }),
    ...(s.passable !== undefined && { passable: spritePassable(s.passable, `${path}/passable`) }),
    ...(s.near !== undefined && { near: nearStart(s.near, `${path}/near`) }),
    ...(s.tread !== undefined && { tread: spriteTread(s.tread, `${path}/tread`) }),
    ...(s.goal !== undefined && { goal: spriteGoal(s.goal, `${path}/goal`) }),
    ...(s.cycle !== undefined && { cycle: spriteCycle(s.cycle, `${path}/cycle`) }),
  });
}
function spritePalette(value: unknown, path: string): string | SpritePalettePair {
  if (value === null || typeof value !== 'object') return readString(value, path, ID);
  const pair = readRecord(value, path, ['from', 'to']);
  return Object.freeze({
    from: readString(pair.from, `${path}/from`, ID),
    to: readString(pair.to, `${path}/to`, ID),
  });
}
function spriteCycle(value: unknown, path: string): SpriteCycleDocument {
  const c = readRecord(value, path, ['seconds', 'images']);
  return Object.freeze({
    seconds: readNumber(c.seconds, `${path}/seconds`, { min: 0, exclusiveMin: true }),
    images: readArray(c.images, `${path}/images`, (image, at) => readString(image, at, ID), {
      min: 1,
      max: COURSE_DOCUMENT_LIMITS.spriteCycle,
    }),
  });
}
function spritePassable(value: unknown, path: string): true {
  if (value !== true)
    throw new CourseInputError('invalid_value', path, 'Vehicles pass through a placement or it names no passable');
  return true;
}
function spriteGoal(value: unknown, path: string): true {
  if (value !== true)
    throw new CourseInputError('invalid_value', path, 'A placement stands at the GOAL alone or names no goal');
  return true;
}
function spriteTread(value: unknown, path: string): { readonly material: string } {
  const t = readRecord(value, path, ['material']);
  return Object.freeze({ material: readString(t.material, `${path}/material`, ID) });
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
  // A level point walking across, turning back at `from` and `to`, metres right of where it stood: at least the format's
  // step apart, the least two laterals it writes are.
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
  if (from > 0 || to < 0 || to - from < FORMAT_STEP_METERS)
    throw new CourseInputError(
      'invalid_value',
      `${path}/between`,
      'A walk runs from at most 0 to at least 0, a format step apart or more',
    );
  if (out.up !== 0 || out.across === 0)
    throw new CourseInputError('invalid_value', `${path}/across`, 'A walking point moves level and across');
  return Object.freeze({ ...out, between: Object.freeze([from, to] as const) });
}
function environments(value: unknown, path: string): SectionDocument['environments'] {
  return readArray(value, path, (item, at) => readRepeatElement(item, at, REPEATED_LISTS.environments, environment), {
    min: 1,
    max: REPEATED_LISTS.environments,
  });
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
    'sprites',
    'crossings',
    'environments',
    'weather',
    'gates',
    'parting',
    'exit',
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
    centerLateral: valueLine(
      v.centerLateral,
      `${path}/centerLateral`,
      'lateral',
      -COURSE_DOCUMENT_LIMITS.lateralMeters,
    ),
    boundaries: readIdentified(v.boundaries, `${path}/boundaries`, boundary, {
      max: COURSE_DOCUMENT_LIMITS.boundaries,
    }),
    strips: readArray(v.strips, `${path}/strips`, (item, at) => stripElement(item, at), {
      max: REPEATED_LISTS.strips,
    }),
    sprites: readArray(
      v.sprites,
      `${path}/sprites`,
      (item, at) => readRepeatElement(item, at, REPEATED_LISTS.sprites, sprite),
      { max: REPEATED_LISTS.sprites },
    ),
    crossings: readArray(v.crossings, `${path}/crossings`, crossing, { max: COURSE_DOCUMENT_LIMITS.crossings }),
    environments: environments(v.environments, `${path}/environments`),
    weather: readArray(v.weather, `${path}/weather`, weather, { max: COURSE_DOCUMENT_LIMITS.weatherStretches }),
    gates: readArray(v.gates, `${path}/gates`, gate, { max: COURSE_DOCUMENT_LIMITS.gates }),
    parting: v.parting === null ? null : sectionParting(v.parting, `${path}/parting`),
    exit: v.exit === null ? null : sectionExit(v.exit, `${path}/exit`),
  });
}

function sectionParting(value: unknown, path: string): SectionPartingDocument {
  const v = readRecord(value, path, ['side', 'roadNotTaken']);
  return Object.freeze({
    side: readEnum(v.side, ['left', 'right'], `${path}/side`),
    roadNotTaken: readArray(v.roadNotTaken, `${path}/roadNotTaken`, (item, at) => readString(item, at, ID), {
      min: 2,
      max: COURSE_DOCUMENT_LIMITS.boundaries,
    }),
  });
}

function sectionExit(value: unknown, path: string): SectionExitDocument {
  const v = readRecord(value, path, ['lane']);
  return Object.freeze({ lane: readString(v.lane, `${path}/lane`, ID) });
}

/** A mark that a value has: present, it is `true`. */
function readTrue(value: unknown, path: string): true {
  requireAdmission(readBoolean(value, path), 'invalid_value', path, 'Expected true, or nothing');
  return true;
}

function seesOff(value: unknown, path: string): SeesOffDocument {
  const v = readRecord(value, path, ['before', 'over']);
  return Object.freeze({
    before: readNumber(v.before, `${path}/before`, { min: 0 }),
    over: readNumber(v.over, `${path}/over`, { min: 0, exclusiveMin: true }),
  });
}

function crowd(value: unknown, path: string): CrowdDocument {
  const { palette, run, groups, ...cycle } = readRecord(value, path, ['images', 'seconds', 'palette', 'run', 'groups']);
  const beside = { min: -COURSE_DOCUMENT_LIMITS.lateralMeters, max: COURSE_DOCUMENT_LIMITS.lateralMeters };
  return Object.freeze({
    ...spriteCycle(cycle, path),
    palette: readString(palette, `${path}/palette`, ID),
    run: readNumber(run, `${path}/run`, { min: 0, exclusiveMin: true }),
    groups: readArray(
      groups,
      `${path}/groups`,
      (item, at) => {
        const g = readRecord(item, at, ['ahead', 'from', 'to']);
        return Object.freeze({
          ahead: readNumber(g.ahead, `${at}/ahead`, beside),
          from: readNumber(g.from, `${at}/from`, beside),
          to: readNumber(g.to, `${at}/to`, beside),
        });
      },
      { min: 1, max: COURSE_DOCUMENT_LIMITS.crowdGroups },
    ),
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
        { max: RUN_RULE_LIMITS.competitors },
      );
    return Object.freeze({
      kind,
      grid: grid(v.grid, `${path}/grid`),
      bikeGrid: v.bikeGrid === null ? null : grid(v.bikeGrid, `${path}/bikeGrid`),
    });
  }
  if (kind === 'checkpoint' || kind === 'finish') {
    // A finish has one ending: the player seen off, a crowd round it, a turn by its handbrake, or none of them.
    const ending =
      kind === 'finish'
        ? (['seesOff', 'crowd', 'handbrake'] as const).find((key) => key in (value as object))
        : undefined;
    const v = readRecord(value, path, ['kind', 'id', 'at', ...(ending ? [ending] : [])]);
    return Object.freeze({
      kind,
      id: readString(v.id, `${path}/id`, ID),
      at: position(v.at, `${path}/at`),
      ...(ending === 'seesOff' && { seesOff: seesOff(v.seesOff, `${path}/seesOff`) }),
      ...(ending === 'crowd' && { crowd: crowd(v.crowd, `${path}/crowd`) }),
      ...(ending === 'handbrake' && { handbrake: readTrue(v.handbrake, `${path}/handbrake`) }),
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
      ['format', 'version', 'kind', 'maxLaps', 'bearing', 'sections'],
      'superoutride.course',
      COURSE_DOCUMENT_VERSION,
    );
    const result: CourseDocument = Object.freeze({
      format: 'superoutride.course',
      version: COURSE_DOCUMENT_VERSION,
      kind: readEnum(v.kind, COURSE_KINDS, '/kind'),
      maxLaps: readNumber(v.maxLaps, '/maxLaps', { min: 1, max: RUN_RULE_LIMITS.laps, integer: true }),
      bearing: readNumber(v.bearing, '/bearing', { min: 0, max: 360, exclusiveMax: true }),
      sections: readIdentified(v.sections, '/sections', section, { min: 1, max: COURSE_DOCUMENT_LIMITS.sections }),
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

/** The barricades' picture by the side the course's road takes, which its arrow points to. */
export const FORK_BARRIER = Object.freeze({ left: 'fork-barrier-mirrored', right: 'fork-barrier' });

/**
 * The images a course uses, by name, each once in order of first use: its environments' backgrounds and windows, its
 * sprites' images, the barricades of its parting and its weather's particles' images. They are the files `content/images/<name>.json`.
 */
export function courseImageNames(document: CourseDocument): readonly string[] {
  const names = new Set<string>();
  for (const section of document.sections) {
    visitElements(section.environments, (environment) => {
      if ('image' in environment.background) names.add(environment.background.image);
      if (environment.window) names.add(environment.window.image);
    });
    visitElements(section.sprites, ({ image, cycle }) => {
      names.add(image);
      for (const turned of cycle?.images ?? []) names.add(turned);
    });
    for (const stretch of section.weather) for (const image of stretch.images) names.add(image);
    for (const image of finishCrowd(section)?.images ?? []) names.add(image);
    if (section.parting) names.add(FORK_BARRIER[section.parting.side]);
  }
  return [...names];
}

/** The crowd at the finish in `section`; null where it has none. */
export function finishCrowd(section: SectionDocument): CrowdDocument | null {
  for (const gate of section.gates) if (gate.kind === 'finish') return gate.crowd ?? null;
  return null;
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
