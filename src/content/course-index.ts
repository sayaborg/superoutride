import {
  admit,
  readArray,
  readDocument,
  readEnum,
  readIdentified,
  readNumber,
  readRecord,
  readString,
  requireAdmission,
  type AdmissionResult,
} from '../core/admission.js';
import { RUN_RULE_LIMITS } from '../course/run-rules.js';
import type { CompiledCourse } from '../course/compiler/compiled-course.js';
import { COURSE_FIGURES, createCourseFigures, type CourseFigures } from '../course/course-figures.js';
import { createCourseMap, type CourseMap, type MapPoint } from '../course/course-map.js';
import { courseGridCapacity } from '../course/compiler/course-rules.js';
import { SHA256_TEXT } from '../core/content-digest.js';
import type { ContentDelivery } from './content-delivery.js';
import { admitProduct } from './delivered-product.js';
import { COURSE_TEXT_LIMITS } from '../course/course-limits.js';
import type { CourseJingles } from '../audio/recordings.js';
import { readCourseJingles, type CourseSounds } from './course-sounds.js';
import { courseTextString, type CourseText } from './course-texts.js';

/** What a menu shows of a delivered course before loading it. */
export interface CourseIndexEntry {
  readonly id: string;
  /** Its course texts' display name and English description (courses.md, Course texts). */
  readonly name: string;
  readonly description: string;
  readonly type: CompiledCourse['type'];
  readonly maxLaps: number;
  /** How many competitors, the player included, every run of the course can start (`courseGridCapacity`). */
  readonly gridSlots: number;
  /** The compiled course's build identity, which records are kept against. */
  readonly buildSha256: string;
  /** The music tracks its course sounds give its races, in order; none when no document names it. */
  readonly raceTracks: readonly string[];
  /** The recordings its course sounds give for a run's jingles; none where the game's own effects sound. */
  readonly jingles: CourseJingles;
  /** Its map, as the course's compilation draws it, for the cards and the PRE-RACE card before it loads. */
  readonly map: CourseMap;
  /** What its road measures along the map's route, for the cards. */
  readonly figures: CourseFigures;
}
export type CourseIndex = readonly CourseIndexEntry[];

export const COURSE_INDEX_FORMAT = Object.freeze({ format: 'superoutride.course-index', version: 12 } as const);
/** The course index's manifest ID. */
export const COURSE_INDEX_ID = 'courses';
const COURSE_TYPES: readonly CompiledCourse['type'][] = ['CIRCUIT', 'LINEAR'];
/**
 * A delivered map's precision: its centreline is cut to samples of it that pass within `share` of its extent (the
 * larger of its spans east and north) of them all, and its points are then written in whole metres, each moved by up to
 * half a metre east and north, its length to a
 * tenth of a metre and its start direction to `directionDecimals` places. It holds at most `checkpoints` checkpoint
 * gates, so that the cards write a course's stages in their facts' 10 columns (`999 STAGES`).
 */
const COURSE_INDEX_MAP = Object.freeze({ share: 1 / 1000, directionDecimals: 4, checkpoints: 998 });

const fixed = (value: number, decimals: number) => Number(value.toFixed(decimals));
const pair = (point: MapPoint) => [Math.round(point.east), Math.round(point.north)];

/**
 * Those of `points` whose line passes within `tolerance` of every one (Douglas–Peucker): the first and the last,
 * and between two kept points the one farthest from the segment joining them, while it lies farther than `tolerance`.
 */
function simplified(points: readonly MapPoint[], tolerance: number): MapPoint[] {
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const spans: [number, number][] = [[0, points.length - 1]];
  for (let span = spans.pop(); span; span = spans.pop()) {
    const [first, last] = span,
      a = points[first]!,
      b = points[last]!;
    const east = b.east - a.east,
      north = b.north - a.north,
      squared = east * east + north * north;
    let farthest = -1,
      reach = tolerance;
    for (let i = first + 1; i < last; i++) {
      const p = points[i]!,
        t =
          squared > 0
            ? Math.min(1, Math.max(0, ((p.east - a.east) * east + (p.north - a.north) * north) / squared))
            : 0,
        distance = Math.hypot(p.east - a.east - t * east, p.north - a.north - t * north);
      if (distance > reach) [farthest, reach] = [i, distance];
    }
    if (farthest < 0) continue;
    keep[farthest] = 1;
    spans.push([first, farthest], [farthest, last]);
  }
  return points.filter((_, i) => keep[i] === 1);
}

/** A course's map as the index delivers it ([course index](../../docs/specifications/courses.md#course-index)). */
function courseMapDocument(map: CourseMap) {
  const direction = map.start.direction;
  let [west, east, south, north] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const point of map.centreline) {
    [west, east] = [Math.min(west, point.east), Math.max(east, point.east)];
    [south, north] = [Math.min(south, point.north), Math.max(north, point.north)];
  }
  const extent = Math.max(east - west, north - south);
  return {
    centreline: simplified(map.centreline, extent * COURSE_INDEX_MAP.share).map(pair),
    start: {
      point: pair(map.start.point),
      direction: [direction.east, direction.north].map((value) => fixed(value, COURSE_INDEX_MAP.directionDecimals)),
    },
    checkpoints: map.checkpoints.map(pair),
    lengthMeters: fixed(map.lengthMeters, 1),
  };
}

/**
 * Admit a delivered map: points of two finite numbers, at least two on its centreline, at most
 * `COURSE_INDEX_MAP.checkpoints` checkpoints, a unit start direction and a positive length.
 */
function readCourseMap(value: unknown, at: string): CourseMap {
  const point = (item: unknown, path: string): MapPoint => {
    const [east, north] = readArray(item, path, (n, p) => readNumber(n, p), { length: 2 });
    return Object.freeze({ east: east!, north: north! });
  };
  const map = readRecord(value, at, ['centreline', 'start', 'checkpoints', 'lengthMeters']);
  const start = readRecord(map.start, `${at}/start`, ['point', 'direction']);
  const direction = point(start.direction, `${at}/start/direction`);
  requireAdmission(
    Math.abs(Math.hypot(direction.east, direction.north) - 1) <= 10 ** -COURSE_INDEX_MAP.directionDecimals,
    'invalid_value',
    `${at}/start/direction`,
    'The start direction must be a unit vector',
  );
  return Object.freeze({
    centreline: readArray(map.centreline, `${at}/centreline`, point, { min: 2 }),
    start: Object.freeze({ point: point(start.point, `${at}/start/point`), direction }),
    checkpoints: readArray(map.checkpoints, `${at}/checkpoints`, point, { max: COURSE_INDEX_MAP.checkpoints }),
    lengthMeters: readNumber(map.lengthMeters, `${at}/lengthMeters`, { min: 0, exclusiveMin: true }),
  });
}

/**
 * A delivered course's figures: heights and the climb to a tenth of a metre, the steepest grade to a thousandth, the
 * longest straight and the tightest radius in whole metres; and the most the index admits, which the cards have room
 * to write: heights within `heightMeters` of the start, a grade of `grade`, `corners` to either hand and a straight of
 * `straightMeters`.
 */
const COURSE_INDEX_FIGURES = Object.freeze({
  heightDecimals: 1,
  gradeDecimals: 3,
  heightMeters: 9999,
  grade: 9.999,
  corners: 999,
  straightMeters: 999999,
  /** The road's gains and losses in all, to a tenth of a metre, and its turning in all, to a thousandth of a radian. */
  totalHeightMeters: 99999,
  turnDecimals: 3,
  turnRadians: 99999,
  partings: 999,
  /** The road's width to a tenth of a metre, and its lanes. */
  widthMeters: 999.9,
  lanes: 99,
});

/** A course's figures as the index delivers them ([course index](../../docs/specifications/courses.md#course-index)). */
function courseFiguresDocument(figures: CourseFigures) {
  const height = (meters: number) => fixed(meters, COURSE_INDEX_FIGURES.heightDecimals);
  return {
    profile: figures.profile.map(height),
    climbMeters: height(figures.climbMeters),
    steepestGrade: fixed(figures.steepestGrade, COURSE_INDEX_FIGURES.gradeDecimals),
    corners: [figures.corners.left, figures.corners.right],
    longestStraightMeters: Math.round(figures.longestStraightMeters),
    tightestRadiusMeters: figures.tightestRadiusMeters === null ? null : Math.round(figures.tightestRadiusMeters),
    ascentMeters: height(figures.ascentMeters),
    descentMeters: height(figures.descentMeters),
    turnRadians: fixed(figures.turnRadians, COURSE_INDEX_FIGURES.turnDecimals),
    partings: figures.partings,
    road: {
      widthMeters: [figures.road.widthMeters.least, figures.road.widthMeters.most].map(height),
      lanes: [figures.road.lanes.least, figures.road.lanes.most],
      surfaces: figures.road.surfaces.map(({ material, readings }) => [material, readings]),
    },
  };
}

/**
 * Admit delivered figures: a profile of `COURSE_FIGURES.profileIntervals` + 1 heights, a climb, a grade, two whole
 * corner counts, a longest straight, a tightest radius of a bend or null, the gains and losses in all, the turning in
 * all, the partings and the road, each within `COURSE_INDEX_FIGURES`.
 */
function readCourseFigures(value: unknown, at: string): CourseFigures {
  const figures = readRecord(value, at, [
    'profile',
    'climbMeters',
    'steepestGrade',
    'corners',
    'longestStraightMeters',
    'tightestRadiusMeters',
    'ascentMeters',
    'descentMeters',
    'turnRadians',
    'partings',
    'road',
  ]);
  const total = { min: 0, max: COURSE_INDEX_FIGURES.totalHeightMeters };
  const [left, right] = readArray(
    figures.corners,
    `${at}/corners`,
    (n, p) => readNumber(n, p, { min: 0, max: COURSE_INDEX_FIGURES.corners, integer: true }),
    { length: 2 },
  );
  return Object.freeze({
    profile: readArray(
      figures.profile,
      `${at}/profile`,
      (n, p) => readNumber(n, p, { min: -COURSE_INDEX_FIGURES.heightMeters, max: COURSE_INDEX_FIGURES.heightMeters }),
      { length: COURSE_FIGURES.profileIntervals + 1 },
    ),
    climbMeters: readNumber(figures.climbMeters, `${at}/climbMeters`, {
      min: 0,
      max: COURSE_INDEX_FIGURES.heightMeters,
    }),
    steepestGrade: readNumber(figures.steepestGrade, `${at}/steepestGrade`, {
      min: 0,
      max: COURSE_INDEX_FIGURES.grade,
    }),
    corners: Object.freeze({ left: left!, right: right! }),
    longestStraightMeters: readNumber(figures.longestStraightMeters, `${at}/longestStraightMeters`, {
      min: 0,
      max: COURSE_INDEX_FIGURES.straightMeters,
    }),
    tightestRadiusMeters:
      figures.tightestRadiusMeters === null
        ? null
        : readNumber(figures.tightestRadiusMeters, `${at}/tightestRadiusMeters`, {
            min: 0,
            exclusiveMin: true,
            max: COURSE_FIGURES.bendRadiusMeters,
          }),
    ascentMeters: readNumber(figures.ascentMeters, `${at}/ascentMeters`, total),
    descentMeters: readNumber(figures.descentMeters, `${at}/descentMeters`, total),
    turnRadians: readNumber(figures.turnRadians, `${at}/turnRadians`, {
      min: 0,
      max: COURSE_INDEX_FIGURES.turnRadians,
    }),
    partings: readNumber(figures.partings, `${at}/partings`, {
      min: 0,
      max: COURSE_INDEX_FIGURES.partings,
      integer: true,
    }),
    road: readRoad(figures.road, `${at}/road`),
  });
}

/**
 * Admit a delivered road: its least and most width, positive, and lanes, whole and at least one, each least first; and
 * its surfaces, at least one, each a material ID once with how many readings found it, at least one, the most first.
 */
function readRoad(value: unknown, at: string): CourseFigures['road'] {
  const road = readRecord(value, at, ['widthMeters', 'lanes', 'surfaces']);
  const range = (item: unknown, path: string, limits: Parameters<typeof readNumber>[2]) => {
    const [least, most] = readArray(item, path, (n, p) => readNumber(n, p, limits), { length: 2 });
    requireAdmission(least! <= most!, 'invalid_value', path, 'Expected the least first');
    return Object.freeze({ least: least!, most: most! });
  };
  const widthMeters = range(road.widthMeters, `${at}/widthMeters`, {
    min: 0,
    exclusiveMin: true,
    max: COURSE_INDEX_FIGURES.widthMeters,
  });
  const lanes = range(road.lanes, `${at}/lanes`, { min: 1, max: COURSE_INDEX_FIGURES.lanes, integer: true });
  const surfaces = readArray(
    road.surfaces,
    `${at}/surfaces`,
    (item, path) => {
      const [material, readings] = readArray(item, path, (entry) => entry, { length: 2 });
      return Object.freeze({
        material: readString(material, `${path}/0`),
        readings: readNumber(readings, `${path}/1`, { min: 1, max: Number.MAX_SAFE_INTEGER, integer: true }),
      });
    },
    { min: 1 },
  );
  requireAdmission(
    new Set(surfaces.map((surface) => surface.material)).size === surfaces.length &&
      surfaces.every((surface, i) => i === 0 || surface.readings <= surfaces[i - 1]!.readings),
    'invalid_value',
    `${at}/surfaces`,
    'Expected each material once, the most readings first',
  );
  return Object.freeze({ widthMeters, lanes, surfaces: Object.freeze(surfaces) });
}

/**
 * The delivered index of the compiled courses, in the order given (the course texts': K, 2026-11-11), each with its
 * course text, race tracks, jingles, map and figures. It is made only where the game's own admission reads it: a course whose
 * values the index has no room for is refused here, at its place in the index.
 */
export function compileCourseIndex(
  courses: readonly CompiledCourse[],
  texts: ReadonlyMap<string, CourseText>,
  sounds: ReadonlyMap<string, Pick<CourseSounds, 'race' | 'jingles'>>,
) {
  const document = {
    ...COURSE_INDEX_FORMAT,
    courses: courses.map((course) => ({
      id: course.id,
      name: texts.get(course.id)!.name,
      description: texts.get(course.id)!.description,
      type: course.type,
      maxLaps: course.rules.maxLaps,
      gridSlots: courseGridCapacity(course.gates),
      buildSha256: course.identity.buildSha256,
      raceTracks: sounds.get(course.id)!.race,
      jingles: sounds.get(course.id)!.jingles,
      map: courseMapDocument(createCourseMap(course)),
      figures: courseFiguresDocument(createCourseFigures(course)),
    })),
  };
  const admitted = readCourseIndex(new Set(courses.map((course) => course.id)), document, COURSE_INDEX_ID);
  return admitted.ok ? Object.freeze({ ok: true as const, value: document }) : admitted;
}

/** Admit the course index: it lists every one of the `delivered` courses exactly once and nothing else. */
function readCourseIndex(
  delivered: Pick<ReadonlySet<string>, 'has' | 'size'>,
  input: unknown,
  document = '',
): AdmissionResult<CourseIndex> {
  return admit(document, () => {
    const data = readDocument(
      input,
      ['format', 'version', 'courses'],
      COURSE_INDEX_FORMAT.format,
      COURSE_INDEX_FORMAT.version,
    );
    const courses = readIdentified(data.courses, '/courses', (value, at) => {
      const entry = readRecord(value, at, [
        'id',
        'name',
        'description',
        'type',
        'maxLaps',
        'gridSlots',
        'buildSha256',
        'raceTracks',
        'jingles',
        'map',
        'figures',
      ]);
      const id = readString(entry.id, `${at}/id`);
      requireAdmission(delivered.has(id), 'invalid_value', `${at}/id`, `Course ${id} is not delivered`);
      const type = readEnum(entry.type, COURSE_TYPES, `${at}/type`);
      const maxLaps = readNumber(entry.maxLaps, `${at}/maxLaps`, {
        min: 1,
        max: RUN_RULE_LIMITS.laps,
        integer: true,
      });
      requireAdmission(
        type === 'CIRCUIT' || maxLaps === 1,
        'invalid_value',
        `${at}/maxLaps`,
        'Only CIRCUIT has repeated laps',
      );
      const name = courseTextString(entry.name, `${at}/name`, COURSE_TEXT_LIMITS.nameCodeUnits);
      const description = courseTextString(
        entry.description,
        `${at}/description`,
        COURSE_TEXT_LIMITS.descriptionCodeUnits,
      );
      const gridSlots = readNumber(entry.gridSlots, `${at}/gridSlots`, {
        min: 1,
        max: RUN_RULE_LIMITS.competitors,
        integer: true,
      });
      const buildSha256 = readString(entry.buildSha256, `${at}/buildSha256`, SHA256_TEXT);
      const raceTracks = Object.freeze(
        readArray(entry.raceTracks, `${at}/raceTracks`, (track, t) => readString(track, t)),
      );
      const jingles = readCourseJingles(entry.jingles, `${at}/jingles`, readString);
      const map = readCourseMap(entry.map, `${at}/map`);
      const figures = readCourseFigures(entry.figures, `${at}/figures`);
      return Object.freeze({
        id,
        name,
        description,
        type,
        maxLaps,
        gridSlots,
        buildSha256,
        raceTracks,
        jingles,
        map,
        figures,
      });
    });
    requireAdmission(
      courses.length === delivered.size,
      'invalid_value',
      '/courses',
      'Every delivered course must be indexed',
    );
    return courses;
  });
}

/** Transport verifies the saved bytes before admission; each composition loads the index once. */
export function loadCourseIndex(content: ContentDelivery): Promise<CourseIndex> {
  return admitProduct(content, 'course-index', COURSE_INDEX_ID, async (value, document) =>
    readCourseIndex(content.files.course, value, document),
  );
}
