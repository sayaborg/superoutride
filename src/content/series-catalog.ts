import {
  admit,
  AdmissionError,
  readArray,
  readBoolean,
  readDocument,
  readEnum,
  readNumber,
  readRecord,
  readString,
  requireAdmission,
  type AdmissionResult,
} from '../core/admission.js';
import {
  GRID_BODIES,
  READY_SECONDS,
  RUN_RULE_LIMITS,
  TRAFFIC_PATHS,
  type TrafficSettings,
} from '../course/run-rules.js';
import { TEXT_FIELDS } from '../image/text-fields.js';
import { COURSE_TEXT_LIMITS } from '../course/course-limits.js';
import { MAXIMUM_VEHICLE_SPEED_KILOMETERS_PER_HOUR, type VehicleId } from '../vehicle/physics/vehicle-definitions.js';
import type { CompiledVehicleDefinition } from '../vehicle/definition-document.js';
import { spriteSetHasColor } from '../vehicle/vehicle-sprite-set.js';
import type { ContentDelivery } from './content-delivery.js';
import { requireLoaded } from './content-load-error.js';
import type { DocumentSource } from './document-catalog.js';
import { courseTextString } from './course-texts.js';
import type { TilePicture } from '../image/tile-picture.js';
import type { MusicTrack } from '../audio/music-document.js';
import type { MusicCatalog } from './recording-catalog.js';
import { seriesImage, type ScreenPictureCatalog } from './screen-picture-catalog.js';

/**
 * A class title in full: at most a course name's 40 characters, in the lines the PRE-RACE card writes it in from
 * column 17 of the text grid's 40, one or two of at most 23.
 */
export const CLASS_TITLE = Object.freeze({ columns: 23, lines: 2 });
/** A class title's lines: whole when it fits a line, else broken at the last space that fits. */
export function classTitleLines(title: string): readonly string[] {
  if (title.length <= CLASS_TITLE.columns) return [title];
  const space = title.lastIndexOf(' ', CLASS_TITLE.columns);
  return space > 0 ? [title.slice(0, space), title.slice(space + 1)] : [title];
}

/**
 * Whether `vehicle` stands on a grid: no longer and no wider than its form's grid body (`GRID_BODIES`). Only such a
 * vehicle is a class's candidate or entry, or the player's in a class of any vehicle; any vehicle runs in traffic.
 */
export function standsOnGrid(vehicle: CompiledVehicleDefinition): boolean {
  const body = GRID_BODIES[vehicle.listing.form];
  const { overallLength, overallWidth } = vehicle.compiledVehicle;
  return overallLength <= body.length && overallWidth <= body.width;
}

/**
 * The vehicles a class offers the player: its candidates, or in a class of any vehicle every catalog vehicle that
 * stands on a grid (`standsOnGrid`). SELECT VEHICLE shows them, and the build admits a run of each.
 */
export function classVehicles(
  runClass: Pick<SeriesClass, 'vehicles'>,
  vehicles: readonly CompiledVehicleDefinition[],
): readonly CompiledVehicleDefinition[] {
  return runClass.vehicles
    ? runClass.vehicles.map((id) => vehicles.find((v) => v.compiledVehicle.id === id)!)
    : vehicles.filter(standsOnGrid);
}

/** A vehicle that stands on no grid is refused as a class's candidate or entry (`standsOnGrid`). */
function requireGridVehicle(vehicle: CompiledVehicleDefinition, path: string): void {
  requireAdmission(
    standsOnGrid(vehicle),
    'invalid_value',
    path,
    `${vehicle.compiledVehicle.id} is larger than a ${vehicle.listing.form}'s grid body and stands on no grid`,
  );
}

const SERIES_DOCUMENT_FORMAT = 'superoutride.series';
const SERIES_DOCUMENT_VERSION = 34;
const CLASS_DOCUMENT_FORMAT = 'superoutride.class';
const CLASS_DOCUMENT_VERSION = 1;
const PLAYER_SLOTS = ['own', 'last', 'first'] as const;

/** What a series is of itself, which its classes read of it (`CompiledSeries`). */
export interface SeriesHead {
  readonly id: string;
  /** The official display name, written in full wherever the series is named. */
  readonly title: string;
  /** Its English description, as a course's, of the series alone (K, 2026-11-11). */
  readonly description: string;
  /**
   * The series image: a 40×30-tile opaque screen picture, named by the document's `image`; null for a series without a
   * world of its own, which stands in the main world (FREE PLAY, K, 2026-11-09 and 2026-11-19).
   */
  readonly image: TilePicture | null;
  /** Its title track, null for a silent series; a course's race tracks are its course sounds' (K, 2026-11-11). */
  readonly music: { readonly title: MusicTrack | null };
  readonly dev: boolean;
  /** The arcade original its courses are of; null for courses of the game's own, or of every series. */
  readonly original: Original | null;
  /** Its courses in selection order, which every class of it plays; null for any course offered (FREE PLAY). */
  readonly courses: readonly string[] | null;
}

/** An arcade original: who made it, and the year it came out. */
export interface Original {
  readonly maker: string;
  readonly year: number;
}

/** Where a series' courses come from, as SELECT SERIES says under its card (K, 2027-01-02). */
export function originLine({ original, courses }: Pick<SeriesHead, 'original' | 'courses'>): string {
  if (original) return `INSPIRED BY THE ${original.year} ${original.maker} ARCADE GAME`;
  return courses ? 'A SUPER OUTRIDE ORIGINAL' : 'ALL COURSES';
}

/** Admit an original: its maker and year, whose line fits the text grid's row. */
export function readOriginal(value: unknown, path: string): Original | null {
  if (value === null) return null;
  const record = readRecord(value, path, ['maker', 'year']);
  const original = Object.freeze({
    maker: courseTextString(record.maker, `${path}/maker`, COURSE_TEXT_LIMITS.nameCodeUnits),
    year: readNumber(record.year, `${path}/year`, { min: 1970, max: 1999, integer: true }),
  });
  requireAdmission(
    originLine({ original, courses: null }).length <= TEXT_FIELDS.message,
    'resource_limit',
    `${path}/maker`,
    `The line of an original holds at most ${TEXT_FIELDS.message} characters`,
  );
  return original;
}

/**
 * One series: a set of courses, and the ways it is played, its classes (K, 2027-01-02). A course is in one series, but
 * for FREE PLAY, whose courses are every one offered. `dev` series appear only with DEV.
 */
export interface CompiledSeries extends SeriesHead {
  /** The classes in selection order. */
  readonly classes: readonly SeriesClass[];
}

/**
 * One competitor entry: what it drives, how it joins the run and what it says. Its drive is a catalog vehicle in a color
 * of its set, or the player's own vehicle, whichever that is, in a color the run's seed draws.
 */
export interface SeriesEntry {
  readonly car: { readonly vehicle: VehicleId; readonly color: string } | 'player';
  readonly start: EntryStart;
  /** What the entry says as it joins the run or at a fork; null for nothing. */
  readonly messages: EntryMessages | null;
  /** Its JSON pointer in its series document, where a diagnostic about it points. */
  readonly source: string;
}

/**
 * Where an entry joins the run from:
 *
 * - `grid`: from GO, in the grid slot `slot`, for the whole run.
 * - `road`: in the first of its stages, where it appears on the road.
 * - `course`: from the road of its own course (K, 2026-12-21: at a fork it always says goodbye, at a merge always
 *   hello): on the player's course it comes in at each joining that names that course and leaves at the parting the next
 *   one mirrors (`ownRoadEntries`).
 * - `chase`: a CHASE class's rival, which passes the player on the grid from behind and takes part throughout.
 */
export type EntryStart =
  | { readonly from: 'grid'; readonly slot: number }
  | { readonly from: 'road'; readonly appears: RoadAppearance; readonly stages: StageInterval }
  | { readonly from: 'course'; readonly course: string }
  | { readonly from: 'chase' };
const ENTRY_STARTS = ['grid', 'road', 'course', 'chase'] as const satisfies readonly EntryStart['from'][];

/**
 * An entry's messages by event (K, 2026-12-08 and 2026-12-20): `join` as it appears on the road, `fork` at the fork it
 * leaves at, `onward` at each other fork it reaches while it takes part, where it goes on with the player; null for
 * nothing.
 */
export interface EntryMessages {
  readonly join: EntryMessage | null;
  readonly fork: ForkMessages | null;
  readonly onward: ForkMessages | null;
}

/**
 * An entry's messages at a fork (K, 2026-12-08), by which of it and the player passes there first: `ahead` where it
 * does, `behind` where the player does; null for nothing.
 */
export interface ForkMessages {
  readonly ahead: EntryMessage | null;
  readonly behind: EntryMessage | null;
}

/** One message: its speaker, null for the entry's vehicle by name, and its line, as written. */
export interface EntryMessage {
  readonly speaker: string | null;
  readonly text: string;
}

/**
 * Where an entry appears on the road (K, 2026-12-07 and 2026-12-21): in its first stage, where Section `section`'s lane
 * `lane` first holds it `at` metres or more into the Section, once the player is `offset` metres from there.
 */
export interface RoadAppearance {
  /** The Section's ID. */
  readonly section: string;
  /** Metres into the Section: the point from which its lane's room is sought. */
  readonly at: number;
  /** The ID of a lane of the Section. */
  readonly lane: string;
  /**
   * Metres from the player along the road, ahead positive and behind negative; never 0, and within the live window
   * (`RUN_RULE_LIMITS.liveWindow`).
   */
  readonly offset: number;
}

/**
 * An inclusive stage interval; STAGE k runs from the (k−1)-th race gate of the run to the k-th. `fork` is the fork of
 * the last stage the entry leaves at, counting from 1 (K, 2026-12-20); null where it drives through that stage.
 */
export interface StageInterval {
  readonly first: number;
  readonly last: number;
  readonly fork: number | null;
}

/**
 * A traffic group of a class: its settings, a candidate null for the player's own vehicle in a class open to every
 * vehicle.
 */
export type ClassTraffic = Omit<TrafficSettings, 'vehicles'> & { readonly vehicles: readonly (VehicleId | null)[] };

/**
 * One way a series' courses are played (K, 2027-01-02): a class document's rules, with the rest the series gives for
 * its own courses. SELECT COURSE chooses among the courses. A class may leave its vehicle to the player (`vehicles`
 * null; K, 2026-11-19), and one of any course does, whose field and traffic are then the player's own vehicle.
 */
export interface SeriesClass {
  readonly series: SeriesHead;
  /** The ID of its class document, once in a series. */
  readonly id: string;
  /** The display name, the same in every series that plays it. */
  readonly title: string;
  /** Its English description, of the way of playing alone. */
  readonly description: string;
  /**
   * Its courses in selection order, each with the values its road decides; for any course offered, one of no course
   * (`course` null).
   */
  readonly courses: readonly CourseOffer[];
  /** Its laps; on any course, at most the course's lap maximum. */
  readonly laps: number;
  /** RACE vehicle candidates in selection order; null for any catalog vehicle. */
  readonly vehicles: readonly VehicleId[] | null;
  /**
   * `own`: the player stands in its entry's slot; `last`: in the rearmost of the entries' slots, the others in the slots
   * in front of it; `first`: in the frontmost, the others in the slots behind it.
   */
  readonly playerSlot: (typeof PLAYER_SLOTS)[number];
  /**
   * A CHASE start (K, 2026-11-20), or null for the field together from the grid at GO: the player alone stands on the
   * grid, held through READY, and the one rival passes it from behind at its top speed `READY_SECONDS` after READY
   * begins; GO comes `seconds` after it passes, at least `READY_SECONDS` so that the lamps count. A CHASE class has two
   * entries: the player's in a grid slot, and then the rival's (`EntryStart`).
   */
  readonly chase: { readonly seconds: number } | null;
  /** Whether the player drives in its entry's color rather than its own chosen color. */
  readonly fixedColors: boolean;
  /** Its JSON pointer in its series document, where a diagnostic about it points. */
  readonly source: string;
}

/**
 * The values a course's road alone decides (K, 2026-12-19), each the class's where the road leaves it: its field, its
 * traffic and its clock.
 */
interface RoadValues {
  /** The whole field, grid entries in grid order; the player takes the rearmost grid entry of its vehicle. */
  readonly entries: readonly SeriesEntry[];
  /** Its RACE traffic, one or two groups of different paths in document order; null for none. */
  readonly traffic: readonly ClassTraffic[] | null;
  /**
   * The clock's margin over the reference times, one for each lap: positive and at most `RUN_RULE_LIMITS.timeMargin`;
   * null for a RACE without a clock, which needs no reference times and whose rivals drive unpaced.
   */
  readonly timeMargin: readonly number[] | null;
}
/** The rules of a class besides them, the same on every course. */
const CLASS_VALUES = ['laps', 'vehicles', 'playerSlot', 'chase', 'fixedColors'] as const;
const ROAD_VALUES = ['entries', 'traffic', 'timeMargin'] as const satisfies readonly (keyof RoadValues)[];
/** What one place of a document, a class or one of its courses, gives of them: undefined where it leaves one out. */
type GivenRoadValues = { readonly [K in keyof RoadValues]: RoadValues[K] | undefined };

/** One course of a class with its road's values. */
export interface CourseOffer extends RoadValues {
  /** The course; null for any course offered. */
  readonly course: string | null;
}

/** Whether `runClass` runs any course offered rather than courses of its own. */
export const runsAnyCourse = (runClass: SeriesClass): boolean => runClass.courses[0]!.course === null;

/**
 * The course `courseId` of `runClass`: its own course of that ID, or on any course its one; a course it does not run is
 * a `RangeError`.
 */
export function courseOffer(runClass: SeriesClass, courseId: string): CourseOffer {
  const found = runsAnyCourse(runClass) ? runClass.courses[0] : runClass.courses.find((c) => c.course === courseId);
  if (!found) throw new RangeError(`Class ${runClass.id} of series ${runClass.series.id} does not run ${courseId}`);
  return found;
}

/** A class of its own courses and vehicles, which a run can drive as it stands: what the attract demo shows. */
export type FixedClass = SeriesClass & { readonly vehicles: readonly VehicleId[] };
/** Whether `runClass` names its courses and vehicles. */
export const isFixedClass = (runClass: SeriesClass): runClass is FixedClass =>
  !runsAnyCourse(runClass) && runClass.vehicles !== null;

export interface SeriesCatalog {
  readonly series: readonly CompiledSeries[];
  /** The class `classId` of the series `seriesId`, or null when there is none. */
  seriesClass(seriesId: string, classId: string): SeriesClass | null;
}

/** A class document: a way of playing by name, and the rules it gives wherever it is played. */
interface ClassDocument {
  readonly id: string;
  readonly path: string;
  readonly title: string;
  readonly description: string;
  /** The rules it gives, as written; a series that plays it gives the others. */
  readonly rules: Readonly<Record<string, unknown>>;
}

/**
 * Admit every class document and every series document against the delivered course IDs and the vehicle catalog: each
 * document is named by its `id`; a series' courses are delivered and no other series', and its classes name class
 * documents, each once, and every class document is played; and each class's candidates are unique catalog
 * vehicles and its entries name catalog vehicles in colors of their sprite sets, with an entry for every candidate;
 * every vehicle a class names stands on a grid (`standsOnGrid`), its traffic's aside.
 */
export function compileSeriesCatalog(
  sources: readonly DocumentSource[],
  classSources: readonly DocumentSource[],
  courseIds: readonly string[],
  vehicles: readonly CompiledVehicleDefinition[],
  pictures: ScreenPictureCatalog,
  music: MusicCatalog,
): AdmissionResult<SeriesCatalog> {
  const classes: ClassDocument[] = [];
  for (const source of classSources) {
    const admitted = admit(source.path, () => readClassDocument(source));
    if (!admitted.ok) return admitted;
    classes.push(admitted.value);
  }
  const series: CompiledSeries[] = [];
  for (const source of sources) {
    const admitted = admit(source.path, () => {
      const read = readSeries(source, classes, courseIds, vehicles, pictures, music);
      read.courses?.forEach((course, i) => {
        const other = series.find((s) => s.courses?.includes(course));
        requireAdmission(!other, 'duplicate_id', `/courses/${i}`, `${course} is a course of series ${other?.id}`);
      });
      return read;
    });
    if (!admitted.ok) return admitted;
    series.push(admitted.value);
  }
  for (const { id, path } of classes) {
    const played = admit(path, () =>
      requireAdmission(
        series.some((s) => s.classes.some((c) => c.id === id)),
        'unresolved_reference',
        '/id',
        `No series plays class ${id}`,
      ),
    );
    if (!played.ok) return played;
  }
  return {
    ok: true,
    value: Object.freeze({
      series: Object.freeze(series),
      seriesClass: (seriesId: string, classId: string) =>
        series.find((s) => s.id === seriesId)?.classes.find((c) => c.id === classId) ?? null,
    }),
  };
}

function readClassDocument(source: DocumentSource): ClassDocument {
  const { format, version, id, title, description, ...rules } = readRecord(
    source.value,
    '',
    ['format', 'version', 'id', 'title', 'description'],
    [...CLASS_VALUES, ...ROAD_VALUES],
  );
  readDocument({ format, version }, ['format', 'version'], CLASS_DOCUMENT_FORMAT, CLASS_DOCUMENT_VERSION);
  requireAdmission(
    readString(id, '/id') === source.id,
    'invalid_value',
    '/id',
    `Class ID must match its file name ${source.id}`,
  );
  return Object.freeze({
    id: source.id,
    path: source.path,
    title: classTitle(title, '/title'),
    description: courseTextString(description, '/description', COURSE_TEXT_LIMITS.descriptionCodeUnits),
    rules: Object.freeze(rules),
  });
}

function classTitle(value: unknown, path: string): string {
  const title = courseTextString(value, path, COURSE_TEXT_LIMITS.nameCodeUnits);
  const lines = classTitleLines(title);
  requireAdmission(
    lines.length <= CLASS_TITLE.lines && lines.every((line) => line.length <= CLASS_TITLE.columns),
    'resource_limit',
    path,
    `A class title breaks into at most ${CLASS_TITLE.lines} lines of ${CLASS_TITLE.columns} characters`,
  );
  return title;
}

function readSeries(
  source: DocumentSource,
  classDocuments: readonly ClassDocument[],
  courseIds: readonly string[],
  catalog: readonly CompiledVehicleDefinition[],
  pictures: ScreenPictureCatalog,
  music: MusicCatalog,
): CompiledSeries {
  const vehicleOf = (id: string) => catalog.find((vehicle) => vehicle.compiledVehicle.id === id);
  const root = readDocument(
    source.value,
    ['format', 'version', 'id', 'title', 'description', 'original', 'image', 'music', 'dev', 'courses', 'classes'],
    SERIES_DOCUMENT_FORMAT,
    SERIES_DOCUMENT_VERSION,
  );
  const id = readString(root.id, '/id');
  requireAdmission(id === source.id, 'invalid_value', '/id', `Series ID must match its file name ${source.id}`);
  const image = seriesImage(root.image === null ? null : readString(root.image, '/image'), pictures, '/image');
  const track = (value: unknown, path: string) => {
    if (value === null) return null;
    const name = readString(value, path);
    const found = music.find((t) => t.id === name);
    requireAdmission(found !== undefined, 'unresolved_reference', path, `Unknown track ${name}`);
    return found;
  };
  const tracks = readRecord(root.music, '/music', ['title']);

  const seriesCourses =
    root.courses === null
      ? null
      : readArray(
          root.courses,
          '/courses',
          (item, at) => {
            const course = readString(item, at);
            requireAdmission(courseIds.includes(course), 'unresolved_reference', at, `Unknown course ${course}`);
            return course;
          },
          { min: 1 },
        );
  requireUnique(seriesCourses ?? [], '/courses', 'course');
  const series: SeriesHead = Object.freeze({
    id,
    title: courseTextString(root.title, '/title', COURSE_TEXT_LIMITS.nameCodeUnits),
    description: courseTextString(root.description, '/description', COURSE_TEXT_LIMITS.descriptionCodeUnits),
    image,
    music: Object.freeze({ title: track(tracks.title, '/music/title') }),
    dev: readBoolean(root.dev, '/dev'),
    original: readOriginal(root.original, '/original'),
    courses: seriesCourses,
  });
  const classes = readArray(
    root.classes,
    '/classes',
    (value, at) => {
      const entry = readRecord(value, at, ['class'], ['courses', ...CLASS_VALUES, ...ROAD_VALUES]);
      const classId = readString(entry.class, `${at}/class`);
      const way = classDocuments.find((c) => c.id === classId);
      if (!way) throw new AdmissionError('unresolved_reference', `${at}/class`, `Unknown class ${classId}`);
      // Each rule is given once, by the class document or by the series, and is read where it is given.
      const rules = { ...way.rules, ...entry };
      const placeOf = (name: string) => `${Object.hasOwn(way.rules, name) ? `${way.path}#` : at}/${name}`;
      for (const name of [...CLASS_VALUES, ...ROAD_VALUES])
        requireAdmission(
          !(Object.hasOwn(way.rules, name) && Object.hasOwn(entry, name)),
          'invalid_value',
          `${at}/${name}`,
          `Class ${classId} gives its ${name} itself`,
        );
      for (const name of CLASS_VALUES)
        requireAdmission(
          Object.hasOwn(rules, name),
          'invalid_shape',
          `${at}/${name}`,
          `Class ${classId} leaves its ${name} to the series`,
        );
      const vehicles =
        rules.vehicles === null
          ? null
          : readArray(
              rules.vehicles,
              placeOf('vehicles'),
              (item, itemAt) => {
                const vehicle = readString(item, itemAt);
                requireAdmission(
                  vehicleOf(vehicle) !== undefined,
                  'unresolved_reference',
                  itemAt,
                  `Unknown vehicle ${vehicle}`,
                );
                requireGridVehicle(vehicleOf(vehicle)!, itemAt);
                return vehicle;
              },
              { min: 1 },
            );
      if (vehicles) requireUnique(vehicles, placeOf('vehicles'), 'vehicle');
      const chase =
        rules.chase === null
          ? null
          : Object.freeze({
              seconds: readNumber(
                readRecord(rules.chase, placeOf('chase'), ['seconds']).seconds,
                `${placeOf('chase')}/seconds`,
                { min: READY_SECONDS, max: RUN_RULE_LIMITS.chaseSeconds },
              ),
            });
      const playerSlot = readEnum(rules.playerSlot, PLAYER_SLOTS, placeOf('playerSlot'));
      const laps = readNumber(rules.laps, placeOf('laps'), { min: 1, max: RUN_RULE_LIMITS.laps, integer: true });
      const fixedColors = readBoolean(rules.fixedColors, placeOf('fixedColors'));
      requireAdmission(
        vehicles !== null || !fixedColors,
        'invalid_value',
        placeOf('fixedColors'),
        'A class of any vehicle fixes no colors',
      );
      // The values a road decides, where `record` gives them (the class's, or one of its courses'), each at its place.
      const roadValues = (
        record: Readonly<Record<string, unknown>>,
        place: (name: string) => string,
      ): GivenRoadValues => {
        const given = <T>(name: keyof RoadValues, read: (value: unknown, valueAt: string) => T): T | undefined =>
          Object.hasOwn(record, name) ? read(record[name], place(name)) : undefined;
        return {
          entries: given('entries', (value, valueAt) =>
            readEntries(value, valueAt, vehicles, vehicleOf, chase !== null, courseIds),
          ),
          traffic: given('traffic', (value, valueAt) =>
            value === null ? null : readTraffic(value, valueAt, vehicles, vehicleOf),
          ),
          timeMargin: given('timeMargin', (value, valueAt) =>
            value === null ? null : readTimeMargin(value, valueAt, laps),
          ),
        };
      };
      const own = roadValues(rules, placeOf);
      // The courses whose roads give values of their own, among the series'.
      const given = Object.hasOwn(entry, 'courses')
        ? readArray(
            entry.courses,
            `${at}/courses`,
            (item, itemAt) => {
              const road = readRecord(item, itemAt, ['course'], ROAD_VALUES);
              const course = readString(road.course, `${itemAt}/course`);
              requireAdmission(
                seriesCourses?.includes(course) ?? false,
                'unresolved_reference',
                `${itemAt}/course`,
                `${course} is no course of the series`,
              );
              return { course, values: roadValues(road, (name) => `${itemAt}/${name}`) };
            },
            { min: 1 },
          )
        : [];
      requireUnique(
        given.map((road) => road.course),
        `${at}/courses`,
        'course',
      );
      // Every course of the series, or any course offered as one of no course, whose values are the class's: nothing
      // depends on the course, no clock and no entry appearing on the road.
      const none = roadValues({}, placeOf);
      const roads = (seriesCourses ?? [null]).map((course) => ({
        course,
        values: given.find((road) => road.course === course)?.values ?? none,
      }));
      // A value is the class's unless every course gives its own, and then the class gives none.
      for (const name of ROAD_VALUES)
        requireAdmission(
          own[name] === undefined || roads.some(({ values }) => values[name] === undefined),
          'invalid_value',
          placeOf(name),
          `Every course of the class gives its own ${name}, so the class gives none`,
        );
      const inherited = <K extends keyof RoadValues>(name: K, values: GivenRoadValues): RoadValues[K] => {
        const value: GivenRoadValues[K] = values[name] === undefined ? own[name] : values[name];
        if (value === undefined)
          throw new AdmissionError(
            'invalid_shape',
            `${at}/${name}`,
            `A course of the class leaves ${name} out, so the class gives it`,
          );
        return value;
      };
      const courses = roads.map(({ course, values }) =>
        Object.freeze<CourseOffer>({
          course,
          entries: inherited('entries', values),
          traffic: inherited('traffic', values),
          timeMargin: inherited('timeMargin', values),
        }),
      );
      if (seriesCourses === null)
        requireAdmission(
          courses.every(
            ({ timeMargin, entries }) =>
              timeMargin === null && entries.every(({ start }) => start.from === 'chase' || start.from === 'grid'),
          ),
          'invalid_value',
          at,
          'A class on any course has no clock or stages',
        );
      return Object.freeze({
        series,
        id: way.id,
        title: way.title,
        description: way.description,
        courses: Object.freeze(courses),
        laps,
        vehicles,
        playerSlot,
        chase,
        fixedColors,
        source: at,
      });
    },
    { min: 1 },
  );
  requireUnique(
    classes.map((c) => c.id),
    '/classes',
    'class',
  );
  return Object.freeze({ ...series, classes });
}

/**
 * An entry's messages, null or at least one of them: `join` only for an entry appearing on the road, which joins the
 * run, and `fork` only for one with stages, whose end it may reach a fork at, null or with at least one of `ahead` and
 * `behind`. A speaker, named or the vehicle's name, and a line are admitted as the HUD's fields hold them (`TEXT_FIELDS`).
 */
function readMessages(
  value: unknown,
  path: string,
  events: Readonly<Record<keyof EntryMessages, boolean>>,
): EntryMessages | null {
  if (value === null) return null;
  const record = readRecord(value, path, ['join', 'fork', 'onward']);
  const allowed = (event: keyof EntryMessages) =>
    requireAdmission(
      events[event],
      'invalid_value',
      `${path}/${event}`,
      event === 'join'
        ? 'Only an entry appearing on the road joins the run'
        : event === 'fork'
          ? 'Only an entry with a fork to leave at leaves at one'
          : 'Only an entry with stages reaches a fork',
    );
  const read = (value: unknown, at: string): EntryMessage | null => {
    if (value === null) return null;
    const message = readRecord(value, at, ['speaker', 'text']);
    return Object.freeze({
      speaker:
        message.speaker === null ? null : courseTextString(message.speaker, `${at}/speaker`, TEXT_FIELDS.speaker),
      text: courseTextString(message.text, `${at}/text`, TEXT_FIELDS.message),
    });
  };
  if (record.join !== null) allowed('join');
  const join = read(record.join, `${path}/join`);
  const readFork = (event: 'fork' | 'onward'): ForkMessages | null => {
    if (record[event] === null) return null;
    allowed(event);
    const at = `${path}/${event}`;
    const both = readRecord(record[event], at, ['ahead', 'behind']);
    const messages = Object.freeze({
      ahead: read(both.ahead, `${at}/ahead`),
      behind: read(both.behind, `${at}/behind`),
    });
    requireAdmission(
      messages.ahead !== null || messages.behind !== null,
      'invalid_value',
      at,
      'Fork messages hold an ahead or a behind message; null holds none',
    );
    return messages;
  };
  const fork = readFork('fork');
  const onward = readFork('onward');
  requireAdmission(
    join !== null || fork !== null || onward !== null,
    'invalid_value',
    path,
    'Messages hold a join, a fork or an onward message; null holds none',
  );
  return Object.freeze({ join, fork, onward });
}

/**
 * At most a full field of entries in grid order, with at least one grid entry for every candidate vehicle; with no
 * candidates (any vehicle), every entry is the player's vehicle in a drawn color, and one at least has a grid slot. An
 * entry naming no vehicle or color is the player's vehicle in its color, a grid entry for every candidate. A CHASE
 * class's are the player's and then its rival's.
 */
function readEntries(
  value: unknown,
  path: string,
  candidates: readonly VehicleId[] | null,
  vehicleOf: (id: string) => CompiledVehicleDefinition | undefined,
  chase: boolean,
  courseIds: readonly string[],
): readonly SeriesEntry[] {
  const entries = readArray(value, path, (item, at) => readEntry(item, at, candidates, vehicleOf, courseIds), {
    min: 1,
    max: RUN_RULE_LIMITS.competitors,
  });
  const starts = entries.map(({ start }) => start.from);
  requireAdmission(
    chase ? starts.join() === 'grid,chase' : !starts.includes('chase'),
    'invalid_value',
    path,
    "A CHASE class has two entries, the player's on the grid and then its rival's, and no other class has a rival's",
  );
  let previous = -1;
  for (const { start, source } of entries)
    if (start.from === 'grid') {
      requireAdmission(
        start.slot > previous,
        'invalid_value',
        `${source}/start/slot`,
        'Grid entries must be in grid order, one per slot',
      );
      previous = start.slot;
    }
  for (const candidate of candidates ?? [null])
    requireAdmission(
      entries.some(({ car, start }) => start.from === 'grid' && (car === 'player' || car.vehicle === candidate)),
      'invalid_value',
      path,
      `Candidate vehicle ${candidate ?? 'of the player'} needs a grid entry for the player`,
    );
  return entries;
}

/** One entry: its car, where it starts from and what it says, each of its own form. */
function readEntry(
  item: unknown,
  at: string,
  candidates: readonly VehicleId[] | null,
  vehicleOf: (id: string) => CompiledVehicleDefinition | undefined,
  courseIds: readonly string[],
): SeriesEntry {
  const record = readRecord(item, at, ['vehicle', 'color', 'start', 'messages']);
  const car = readCar(record, at, candidates, vehicleOf);
  const start = readStart(record.start, `${at}/start`, courseIds);
  requireAdmission(
    start.from !== 'course' || car !== 'player',
    'invalid_value',
    `${at}/vehicle`,
    'A rival running its own course is a named vehicle',
  );
  const stages = start.from === 'road' ? start.stages : null;
  const messages = readMessages(record.messages, `${at}/messages`, {
    join: start.from === 'road' || start.from === 'course',
    fork: start.from === 'course' || (stages !== null && stages.fork !== null),
    onward: stages !== null,
  });
  return Object.freeze({ car, start, messages, source: at });
}

/** What an entry drives: in a class of any vehicle the player's own alone, else that or a named one that stands on a grid. */
function readCar(
  record: Readonly<Record<string, unknown>>,
  at: string,
  candidates: readonly VehicleId[] | null,
  vehicleOf: (id: string) => CompiledVehicleDefinition | undefined,
): SeriesEntry['car'] {
  if (candidates === null)
    requireAdmission(
      record.vehicle === null && record.color === null,
      'invalid_value',
      at,
      "A class of any vehicle names no vehicle or color: each entry is the player's vehicle",
    );
  if (record.vehicle === null) {
    requireAdmission(record.color === null, 'invalid_value', `${at}/color`, "The player's vehicle takes no color");
    return 'player';
  }
  const vehicle = readString(record.vehicle, `${at}/vehicle`);
  const definition = vehicleOf(vehicle);
  requireAdmission(definition !== undefined, 'unresolved_reference', `${at}/vehicle`, `Unknown vehicle ${vehicle}`);
  requireGridVehicle(definition!, `${at}/vehicle`);
  const color = readString(record.color, `${at}/color`);
  requireAdmission(
    spriteSetHasColor(definition!.spriteSet, color),
    'unresolved_reference',
    `${at}/color`,
    `${vehicle} has no color ${color}`,
  );
  return Object.freeze({ vehicle, color });
}

/** An entry's start (`EntryStart`): `from` names its form, and each form holds its own fields alone. */
function readStart(value: unknown, at: string, courseIds: readonly string[]): EntryStart {
  const from = readEnum((value as { from?: unknown } | null)?.from, ENTRY_STARTS, `${at}/from`);
  switch (from) {
    case 'grid': {
      const record = readRecord(value, at, ['from', 'slot']);
      const slot = readNumber(record.slot, `${at}/slot`, {
        min: 0,
        max: RUN_RULE_LIMITS.competitors - 1,
        integer: true,
      });
      return Object.freeze({ from, slot });
    }
    case 'road': {
      const record = readRecord(value, at, ['from', 'stages', 'appears']);
      const appears = readRecord(record.appears, `${at}/appears`, ['section', 'at', 'lane', 'offset']);
      // Within the live window, which every run keeps loaded about the player.
      const { liveWindow } = RUN_RULE_LIMITS;
      const offset = readNumber(appears.offset, `${at}/appears/offset`, { min: -liveWindow, max: liveWindow });
      requireAdmission(offset !== 0, 'invalid_value', `${at}/appears/offset`, 'An appearance stands off the player');
      return Object.freeze({
        from,
        stages: readStages(record.stages, `${at}/stages`),
        appears: Object.freeze({
          section: readString(appears.section, `${at}/appears/section`),
          at: readNumber(appears.at, `${at}/appears/at`, { min: 0 }),
          lane: readString(appears.lane, `${at}/appears/lane`),
          offset,
        }),
      });
    }
    case 'course': {
      const course = readString(readRecord(value, at, ['from', 'course']).course, `${at}/course`);
      requireAdmission(courseIds.includes(course), 'unresolved_reference', `${at}/course`, `Unknown course ${course}`);
      return Object.freeze({ from, course });
    }
    case 'chase':
      readRecord(value, at, ['from']);
      return Object.freeze({ from });
  }
}

/** A clock's margin on each of `laps` laps, from one margin for every lap or a list of each lap's. */
function readTimeMargin(value: unknown, path: string, laps: number): readonly number[] {
  const margin = (item: unknown, at: string) =>
    readNumber(item, at, { min: 0, max: RUN_RULE_LIMITS.timeMargin, exclusiveMin: true });
  return Object.freeze(
    Array.isArray(value)
      ? readArray(value, path, margin, { length: laps })
      : Array.from<number>({ length: laps }).fill(margin(value, path)),
  );
}

/** A class's traffic: one traffic group of each path at most (`readTrafficGroup`), in document order. */
function readTraffic(
  value: unknown,
  path: string,
  classVehicles: readonly VehicleId[] | null,
  vehicleOf: (id: string) => CompiledVehicleDefinition | undefined,
): readonly ClassTraffic[] {
  const groups = readArray(value, path, (item, at) => readTrafficGroup(item, at, classVehicles, vehicleOf), {
    min: 1,
    max: TRAFFIC_PATHS.length,
  });
  groups.forEach((group, index) =>
    requireAdmission(
      groups.findIndex((other) => other.path === group.path) === index,
      'invalid_value',
      `${path}/${index}/path`,
      `A class has one traffic group of path ${group.path}`,
    ),
  );
  return groups;
}

/**
 * A traffic group: a density within the run rule ceiling, unique catalog vehicles and a speed in km/h; in a class of
 * any vehicle (`classVehicles` null), the one candidate is the player's vehicle (null).
 */
function readTrafficGroup(
  value: unknown,
  path: string,
  classVehicles: readonly VehicleId[] | null,
  vehicleOf: (id: string) => CompiledVehicleDefinition | undefined,
): ClassTraffic {
  const record = readRecord(value, path, ['density', 'path', 'vehicles', 'speedKilometersPerHour']);
  const candidates = readArray(
    record.vehicles,
    `${path}/vehicles`,
    (item, at) => {
      const candidate = readRecord(item, at, ['vehicle', 'weight']);
      let id: string | null = null;
      if (classVehicles === null)
        requireAdmission(
          candidate.vehicle === null,
          'invalid_value',
          `${at}/vehicle`,
          "A class of any vehicle names no vehicle: its traffic is the player's vehicle",
        );
      else {
        id = readString(candidate.vehicle, `${at}/vehicle`);
        requireAdmission(vehicleOf(id) !== undefined, 'unresolved_reference', `${at}/vehicle`, `Unknown vehicle ${id}`);
      }
      const weight = readNumber(candidate.weight, `${at}/weight`, {
        min: 1,
        max: RUN_RULE_LIMITS.trafficWeight,
        integer: true,
      });
      return { id, weight };
    },
    { min: 1 },
  );
  const vehicles = Object.freeze(candidates.map((candidate) => candidate.id));
  requireUnique(
    vehicles.map((id) => id ?? 'of the player'),
    `${path}/vehicles`,
    'vehicle',
  );
  return Object.freeze({
    density: readNumber(record.density, `${path}/density`, {
      min: 0,
      exclusiveMin: true,
      max: RUN_RULE_LIMITS.trafficDensity,
    }),
    vehicles,
    weights: Object.freeze(candidates.map((candidate) => candidate.weight)),
    path: readEnum(record.path, TRAFFIC_PATHS, `${path}/path`),
    // Null: no traffic speed, each vehicle at its own top speed.
    speedKilometersPerHour:
      record.speedKilometersPerHour === null
        ? null
        : readNumber(record.speedKilometersPerHour, `${path}/speedKilometersPerHour`, {
            min: 0,
            exclusiveMin: true,
            max: MAXIMUM_VEHICLE_SPEED_KILOMETERS_PER_HOUR,
          }),
  });
}

function readStages(value: unknown, path: string): StageInterval {
  const record = readRecord(value, path, ['first', 'last', 'fork']);
  const first = readNumber(record.first, `${path}/first`, { min: 1, integer: true });
  const last = readNumber(record.last, `${path}/last`, { min: 1, integer: true });
  requireAdmission(last >= first, 'invalid_value', `${path}/last`, 'The last stage precedes the first');
  const fork = record.fork === null ? null : readNumber(record.fork, `${path}/fork`, { min: 1, integer: true });
  return Object.freeze({ first, last, fork });
}

function requireUnique(values: readonly string[], path: string, kind: string): void {
  values.forEach((value, index) =>
    requireAdmission(values.indexOf(value) === index, 'duplicate_id', `${path}/${index}`, `Duplicate ${kind} ${value}`),
  );
}

/** Admit the delivered series and classes against the delivered courses, the given vehicle catalog, screen pictures and tracks. */
export async function loadSeriesCatalog(
  content: ContentDelivery,
  vehicles: readonly CompiledVehicleDefinition[],
  pictures: ScreenPictureCatalog,
  music: MusicCatalog,
): Promise<SeriesCatalog> {
  const sources = await content.documents('series');
  const classes = await content.documents('class');
  const courseIds = [...content.files.course.keys()];
  return requireLoaded(compileSeriesCatalog(sources, classes, courseIds, vehicles, pictures, music));
}
