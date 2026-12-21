import {
  admit,
  readArray,
  readBoolean,
  readDictionary,
  readDocument,
  readEnum,
  readIdentified,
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
import { COURSE_TEXT_LIMITS } from '../course/course-limits.js';
import type { CompiledCourse } from '../course/compiler/compiled-course.js';
import type { CompiledSection } from '../course/compiler/course-graph.js';
import { courseStartGrid } from '../course/compiler/course-rules.js';
import { appearancePlace, courseForkAt, layCourseRun } from '../course/course-run.js';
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

export const SERIES_DOCUMENT_FORMAT = 'superoutride.series';
export const SERIES_DOCUMENT_VERSION = 31;
/** A message's line holds at most the text layer's 40 columns (`TEXT_COLUMNS`), its speaker's with the colon after. */
export const MESSAGE_LINE_LENGTH = 40;
const PLAYER_SLOTS = ['own', 'last', 'first'] as const;
/**
 * Whose racing lines a series' classes drive (K, 2026-12-02): `own`, its vehicles time the lines of the courses it runs;
 * `borrowed`, a series set on another's courses ("… in OUTRUN") drives their lines and times none.
 */
export const SERIES_RACING_LINES = ['own', 'borrowed'] as const;

/**
 * One series: a named set of classes, the one owner of its classes, the races it runs. It holds no rule values; every
 * rule is its classes', but for whose racing lines they drive (`racingLines`). `dev` series appear only with DEV.
 */
export interface CompiledSeries {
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
  /** `own`: its classes' vehicles time their courses' racing lines; `borrowed`: they drive the lines others time. */
  readonly racingLines: (typeof SERIES_RACING_LINES)[number];
  /** The classes in selection order. */
  readonly classes: readonly SeriesClass[];
}

/**
 * One competitor entry: its vehicle, color, pace ratio and stage interval, and how it appears: a grid slot index, or an
 * appearance on the road (`appears`). In a class open to every vehicle an entry's vehicle is
 * the player's (null), in a color the run's seed draws (null).
 */
export interface SeriesEntry {
  readonly vehicle: VehicleId | null;
  readonly color: string | null;
  /** The stages the entry takes part in, `first` through `last`; null for the whole run. */
  readonly stages: StageInterval | null;
  readonly slot: number | null;
  readonly appears: RoadAppearance | null;
  /**
   * The course whose road the entry runs (K, 2026-12-21: at a fork it always says goodbye, at a merge always hello),
   * with no stages, slot or appearance: on the player's course it comes in at each joining that names that course and
   * leaves at the parting the next one mirrors (`ownRoadEntries`); null for an entry of its own stages.
   */
  readonly course: string | null;
  /** What the entry says as it joins the run or at a fork; null for nothing. */
  readonly messages: EntryMessages | null;
}

/** An entry of a run's field: one of its own stages, as `ownRoadEntries` resolves each running its own course's road. */
export type FieldEntry = Omit<SeriesEntry, 'course'>;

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
  /** Metres from the player along the road, ahead positive and behind negative; never 0. */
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
 * One set of rules (K, 2026-12-19): the courses it runs, which SELECT COURSE chooses among, of one original or of
 * several, and its laps, vehicle candidates, start and colors. A class may leave its course or its vehicle to the player (K,
 * 2026-11-19: FREE PLAY's classes): any course offered, and any vehicle (`vehicles` null), whose field and traffic are
 * then the player's own vehicle.
 */
export interface SeriesClass {
  readonly series: CompiledSeries;
  /** Unique within its series. */
  readonly id: string;
  /** The display name. */
  readonly title: string;
  /**
   * Its courses in selection order, each with the values its road decides; for any course offered, one of no course
   * (`course` null).
   */
  readonly courses: readonly ClassCourse[];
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
   * entries: the player's in a grid slot, and the rival's with no slot, as it never stands on the grid.
   */
  readonly chase: { readonly seconds: number } | null;
  /** Rank limit N by race gate ID: the player fails when the N-th other competitor crosses that gate first. */
  readonly rankLimits: Readonly<Record<string, number>>;
  /** Whether the player drives in its entry's color rather than its own chosen color. */
  readonly fixedColors: boolean;
}

/**
 * One course of a class, and the values its road alone decides (K, 2026-12-19), each the class's where the road leaves
 * it: its field, its traffic and its clock.
 */
export interface ClassCourse {
  /** The course; null for any course offered. */
  readonly course: string | null;
  /** The whole field, grid entries in grid order; the player takes the rearmost grid entry of its vehicle. */
  readonly entries: readonly SeriesEntry[];
  /** Its RACE traffic, one or two groups of different paths in document order; null for none. */
  readonly traffic: readonly ClassTraffic[] | null;
  /**
   * The clock's margin over the reference times: positive and at most `RUN_RULE_LIMITS.timeMargin`; null for a RACE
   * without a clock, which needs no reference times and whose rivals drive unpaced.
   */
  readonly timeMargin: number | null;
}
/** The values a class's course may give for its road alone; any it leaves out are the class's. */
const ROAD_VALUES = ['entries', 'traffic', 'timeMargin'] as const;
/** Where in its series document each admitted class course's field is written: the course's, or its class's. */
const entriesPaths = new WeakMap<ClassCourse, string>();

/** Whether `runClass` runs any course offered rather than courses of its own. */
export const runsAnyCourse = (runClass: SeriesClass): boolean => runClass.courses[0]!.course === null;

/**
 * The course `courseId` of `runClass`: its own course of that ID, or on any course its one; a course it does not run is
 * a `RangeError`.
 */
export function classCourse(runClass: SeriesClass, courseId: string): ClassCourse {
  const found = runsAnyCourse(runClass) ? runClass.courses[0] : runClass.courses.find((c) => c.course === courseId);
  if (!found) throw new RangeError(`Class ${runClass.id} of series ${runClass.series.id} does not run ${courseId}`);
  return found;
}

/** A class of its own courses and vehicles, which a run can drive as it stands: what the attract demo shows. */
export type FixedClass = SeriesClass & { readonly vehicles: readonly VehicleId[] };
/** Whether `runClass` names its courses and vehicles. */
export const isFixedClass = (runClass: SeriesClass): runClass is FixedClass =>
  !runsAnyCourse(runClass) && runClass.vehicles !== null;

/** A class on its course with the player's vehicle: what a run of it drives, nothing left open. */
export interface CourseClass
  extends Omit<SeriesClass, 'courses' | 'vehicles'>, Omit<ClassCourse, 'entries' | 'traffic'> {
  readonly course: string;
  readonly vehicles: readonly VehicleId[];
  /** The field, each entry of its own stages (`ownRoadEntries`); an entry's color null is drawn by the run's seed. */
  readonly entries: readonly (FieldEntry & { readonly vehicle: VehicleId })[];
  readonly traffic: readonly TrafficSettings[] | null;
}

/** What a run reads of its class on its course: its rules, without its series or names. */
export type ClassRules = Omit<CourseClass, 'series' | 'id' | 'title'>;

export interface SeriesCatalog {
  readonly series: readonly CompiledSeries[];
  /** The class `classId` of the series `seriesId`, or null when there is none. */
  seriesClass(seriesId: string, classId: string): SeriesClass | null;
}

/**
 * Admit every series document against the delivered course IDs and the vehicle catalog: each document is named by
 * its `id`, its classes are unique by ID within it and run delivered courses (a course may be run by several classes
 * of several series), and each class's candidates are unique catalog
 * vehicles and its entries name catalog vehicles in colors of their sprite sets, with an entry for every candidate;
 * every vehicle a class names stands on a grid (`standsOnGrid`), its traffic's aside.
 */
export function compileSeriesCatalog(
  sources: readonly DocumentSource[],
  courseIds: readonly string[],
  vehicles: readonly CompiledVehicleDefinition[],
  pictures: ScreenPictureCatalog,
  music: MusicCatalog,
): AdmissionResult<SeriesCatalog> {
  const series: CompiledSeries[] = [];
  for (const source of sources) {
    const admitted = admit(source.path, () => readSeries(source, courseIds, vehicles, pictures, music));
    if (!admitted.ok) return admitted;
    series.push(admitted.value);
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
  courseIds: readonly string[],
  catalog: readonly CompiledVehicleDefinition[],
  pictures: ScreenPictureCatalog,
  music: MusicCatalog,
): CompiledSeries {
  const vehicleOf = (id: string) => catalog.find((vehicle) => vehicle.compiledVehicle.id === id);
  const root = readDocument(
    source.value,
    ['format', 'version', 'id', 'title', 'description', 'image', 'music', 'dev', 'racingLines', 'classes'],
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

  const series = {
    id,
    title: courseTextString(root.title, '/title', COURSE_TEXT_LIMITS.nameCodeUnits),
    description: courseTextString(root.description, '/description', COURSE_TEXT_LIMITS.descriptionCodeUnits),
    image,
    music: Object.freeze({ title: track(tracks.title, '/music/title') }),
    dev: readBoolean(root.dev, '/dev'),
    racingLines: readEnum(root.racingLines, SERIES_RACING_LINES, '/racingLines'),
    classes: [] as SeriesClass[],
  };
  const classes = readIdentified(
    root.classes,
    '/classes',
    (value, at) => {
      const entry = readRecord(
        value,
        at,
        ['id', 'title', 'courses', 'laps', 'vehicles', 'playerSlot', 'chase', 'rankLimits', 'fixedColors'],
        ROAD_VALUES,
      );
      const vehicles =
        entry.vehicles === null
          ? null
          : readArray(
              entry.vehicles,
              `${at}/vehicles`,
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
      if (vehicles) requireUnique(vehicles, `${at}/vehicles`, 'vehicle');
      const chase =
        entry.chase === null
          ? null
          : Object.freeze({
              seconds: readNumber(readRecord(entry.chase, `${at}/chase`, ['seconds']).seconds, `${at}/chase/seconds`, {
                min: READY_SECONDS,
              }),
            });
      const playerSlot = readEnum(entry.playerSlot, PLAYER_SLOTS, `${at}/playerSlot`);
      const rankLimits = readDictionary(entry.rankLimits, `${at}/rankLimits`, (limit, path) =>
        readNumber(limit, path, { min: 1, max: RUN_RULE_LIMITS.rivals, integer: true }),
      );
      const fixedColors = readBoolean(entry.fixedColors, `${at}/fixedColors`);
      requireAdmission(
        vehicles !== null || !fixedColors,
        'invalid_value',
        `${at}/fixedColors`,
        'A class of any vehicle fixes no colors',
      );
      // The values a road decides, where `record` gives them (the class's, or one of its courses').
      const roadValues = (record: Record<string, unknown>, path: string): Partial<Omit<ClassCourse, 'course'>> => ({
        ...('entries' in record && {
          entries: readEntries(record.entries, `${path}/entries`, vehicles, vehicleOf, chase !== null, courseIds),
        }),
        ...('traffic' in record && {
          traffic: record.traffic === null ? null : readTraffic(record.traffic, `${path}/traffic`, vehicles, vehicleOf),
        }),
        ...('timeMargin' in record && {
          timeMargin:
            record.timeMargin === null
              ? null
              : readNumber(record.timeMargin, `${path}/timeMargin`, {
                  min: 0,
                  max: RUN_RULE_LIMITS.timeMargin,
                  exclusiveMin: true,
                }),
        }),
      });
      const own = roadValues(entry, at);
      // Any course offered: one course of no course, its values the class's. Nothing depends on the course: no clock,
      // no rank limits and no entry appearing on the road.
      const roads =
        entry.courses === null
          ? [{ course: null, path: at, values: {} }]
          : readArray(
              entry.courses,
              `${at}/courses`,
              (item, itemAt) => {
                const road = readRecord(item, itemAt, ['course'], ROAD_VALUES);
                const course = readString(road.course, `${itemAt}/course`);
                requireAdmission(
                  courseIds.includes(course),
                  'unresolved_reference',
                  `${itemAt}/course`,
                  `Unknown course ${course}`,
                );
                return { course, path: itemAt, values: roadValues(road, itemAt) };
              },
              { min: 1 },
            );
      requireUnique(
        roads.map((road) => road.course ?? ''),
        `${at}/courses`,
        'course',
      );
      // A value is the class's unless every course gives its own, and then the class gives none.
      for (const name of ROAD_VALUES) {
        const shared = roads.some((road) => !(name in road.values));
        requireAdmission(
          shared === name in own,
          shared ? 'invalid_shape' : 'invalid_value',
          `${at}/${name}`,
          shared
            ? `A course of the class leaves ${name} out, so the class gives it`
            : `Every course of the class gives its own ${name}, so the class gives none`,
        );
      }
      const courses = roads.map(({ course, path, values }) => {
        const road = Object.freeze({ course, ...own, ...values } as ClassCourse);
        entriesPaths.set(road, 'entries' in values ? path : at);
        return road;
      });
      if (entry.courses === null)
        requireAdmission(
          own.timeMargin === null &&
            Object.keys(rankLimits).length === 0 &&
            own.entries!.every((e) => e.stages === null && e.course === null),
          'invalid_value',
          at,
          'A class on any course has no clock, rank limits or stages',
        );
      return Object.freeze({
        series: series as CompiledSeries,
        id: readString(entry.id, `${at}/id`),
        title: classTitle(entry.title, `${at}/title`),
        courses: Object.freeze(courses),
        laps: readNumber(entry.laps, `${at}/laps`, { min: 1, max: RUN_RULE_LIMITS.laps, integer: true }),
        vehicles,
        playerSlot,
        chase,
        rankLimits,
        fixedColors,
      });
    },
    { min: 1 },
  );
  series.classes = classes as SeriesClass[];
  return Object.freeze(series);
}

/**
 * An entry's messages, null or at least one of them: `join` only for an entry appearing on the road, which joins the
 * run, and `fork` only for one with stages, whose end it may reach a fork at, null or with at least one of `ahead` and
 * `behind`. A speaker is the text tiles' characters, at most a line with its colon; a line at most a line.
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
        message.speaker === null ? null : courseTextString(message.speaker, `${at}/speaker`, MESSAGE_LINE_LENGTH - 1),
      text: courseTextString(message.text, `${at}/text`, MESSAGE_LINE_LENGTH),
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
 * entry naming no vehicle or color is the player's vehicle in its color, a grid entry for every candidate.
 */
function readEntries(
  value: unknown,
  path: string,
  candidates: readonly VehicleId[] | null,
  vehicleOf: (id: string) => CompiledVehicleDefinition | undefined,
  chase: boolean,
  courseIds: readonly string[],
): readonly SeriesEntry[] {
  let previous = -1,
    index = -1;
  const entries = readArray(
    value,
    path,
    (item, at) => {
      index += 1;
      const ownRoad = typeof item === 'object' && item !== null && Object.hasOwn(item, 'course');
      const record = readRecord(
        item,
        at,
        ownRoad
          ? ['vehicle', 'color', 'course', 'messages']
          : ['vehicle', 'color', 'stages', 'slot', 'appears', 'messages'],
      );
      let id: string | null = null,
        color: string | null = null;
      if (candidates === null)
        requireAdmission(
          record.vehicle === null && record.color === null,
          'invalid_value',
          at,
          "A class of any vehicle names no vehicle or color: each entry is the player's vehicle",
        );
      else if (record.vehicle === null)
        // The player's own vehicle, whichever candidate it chooses, in the player's color: a field of the player alone.
        requireAdmission(record.color === null, 'invalid_value', `${at}/color`, "The player's vehicle takes no color");
      else {
        id = readString(record.vehicle, `${at}/vehicle`);
        const vehicle = vehicleOf(id);
        requireAdmission(vehicle !== undefined, 'unresolved_reference', `${at}/vehicle`, `Unknown vehicle ${id}`);
        requireGridVehicle(vehicle!, `${at}/vehicle`);
        color = readString(record.color, `${at}/color`);
        requireAdmission(
          spriteSetHasColor(vehicle!.spriteSet, color),
          'unresolved_reference',
          `${at}/color`,
          `${id} has no color ${color}`,
        );
      }
      // An entry running its own course's road comes in where it joins the player's and leaves where they part.
      if (ownRoad) {
        const course = readString(record.course, `${at}/course`);
        requireAdmission(
          courseIds.includes(course),
          'unresolved_reference',
          `${at}/course`,
          `Unknown course ${course}`,
        );
        requireAdmission(
          !chase && id !== null,
          'invalid_value',
          at,
          "A rival running its own course is a named vehicle's, not a CHASE rival's",
        );
        const messages = readMessages(record.messages, `${at}/messages`, { join: true, fork: true, onward: false });
        return Object.freeze({ vehicle: id, color, stages: null, slot: null, appears: null, course, messages });
      }
      const stages = record.stages === null ? null : readStages(record.stages, `${at}/stages`);
      const messages = readMessages(record.messages, `${at}/messages`, {
        join: record.appears !== null,
        fork: stages !== null && stages.fork !== null,
        onward: stages !== null,
      });
      // A CHASE class's rival, its second entry, takes part throughout and stands in no slot: it passes from behind.
      if (chase && index === 1) {
        requireAdmission(
          stages === null && record.slot === null && record.appears === null,
          'invalid_value',
          at,
          'A CHASE rival takes part throughout, with no slot or appearance on the road',
        );
        return Object.freeze({ vehicle: id, color, stages, slot: null, appears: null, course: null, messages });
      }
      // A grid entry stands in a slot from STAGE 1; any other appears on the road in its first stage.
      if (record.appears === null) {
        requireAdmission(
          stages === null || stages.first === 1,
          'invalid_value',
          `${at}/stages/first`,
          'An entry from a later stage appears on the road',
        );
        const slot = readNumber(record.slot, `${at}/slot`, {
          min: 0,
          max: RUN_RULE_LIMITS.competitors - 1,
          integer: true,
        });
        requireAdmission(
          slot > previous,
          'invalid_value',
          `${at}/slot`,
          'Grid entries must be in grid order, one per slot',
        );
        previous = slot;
        return Object.freeze({ vehicle: id, color, stages, slot, appears: null, course: null, messages });
      }
      requireAdmission(
        record.slot === null,
        'invalid_value',
        `${at}/slot`,
        'An entry appearing on the road has no slot',
      );
      requireAdmission(
        stages !== null,
        'invalid_value',
        `${at}/stages`,
        'An entry appearing on the road names its stages',
      );
      const appears = readRecord(record.appears, `${at}/appears`, ['section', 'at', 'lane', 'offset']);
      const offset = readNumber(appears.offset, `${at}/appears/offset`);
      requireAdmission(offset !== 0, 'invalid_value', `${at}/appears/offset`, 'An appearance stands off the player');
      return Object.freeze({
        vehicle: id,
        color,
        stages,
        slot: null,
        appears: Object.freeze({
          section: readString(appears.section, `${at}/appears/section`),
          at: readNumber(appears.at, `${at}/appears/at`, { min: 0 }),
          lane: readString(appears.lane, `${at}/appears/lane`),
          offset,
        }),
        course: null,
        messages,
      });
    },
    { min: 1, max: RUN_RULE_LIMITS.competitors },
  );
  requireAdmission(
    !chase || entries.length === 2,
    'invalid_value',
    path,
    "A CHASE class has two entries: the player's on the grid and its rival's",
  );
  for (const candidate of candidates ?? [null])
    requireAdmission(
      entries.some((entry) => (entry.vehicle === candidate || entry.vehicle === null) && entry.slot !== null),
      'invalid_value',
      path,
      `Candidate vehicle ${candidate ?? 'of the player'} needs a grid entry for the player`,
    );
  return entries;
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

/**
 * The class on `course` with the player in `vehicleId`, a vehicle of the catalog `vehicles` (one of the class's
 * candidates, when it has them), with that course's values (`classCourse`): a class of any course takes `course`, its
 * laps cut to the course's lap maximum and its grid entries to the slots its grid holds; a class of any vehicle takes
 * the player's vehicle for its candidates, every entry and its traffic, a vehicle that stands on a grid
 * (`standsOnGrid`). A class of its own courses runs nothing else, and a class of any vehicle no vehicle standing on no
 * grid (a `RangeError`).
 */
export function classOnCourse(
  runClass: SeriesClass,
  course: CompiledCourse,
  vehicleId: VehicleId,
  vehicles: readonly CompiledVehicleDefinition[],
): CourseClass {
  const road = classCourse(runClass, course.id);
  const player = vehicles.find((v) => v.compiledVehicle.id === vehicleId);
  if (runClass.vehicles === null && player && !standsOnGrid(player))
    throw new RangeError(`${vehicleId} stands on no grid, so a class of any vehicle cannot run it`);
  const vehicleOf = (id: string) => id ?? vehicleId;
  const entries = ownRoadEntries(road.entries, course).map(({ course: _, ...entry }) =>
    Object.freeze({ ...entry, vehicle: vehicleOf(entry.vehicle!) }),
  );
  const bike = (id: string) => vehicles.find((v) => v.compiledVehicle.id === id)?.listing.form === 'bike';
  const grid = courseStartGrid(
    course.gates,
    entries.every((entry) => bike(entry.vehicle)),
  ).length;
  const open = road.course === null;
  const { courses: _, ...rules } = runClass;
  return Object.freeze({
    ...rules,
    course: course.id,
    timeMargin: road.timeMargin,
    laps: open ? Math.min(runClass.laps, course.rules.maxLaps) : runClass.laps,
    vehicles: runClass.vehicles ?? Object.freeze([vehicleId]),
    entries: Object.freeze(open ? entries.filter((entry) => entry.slot === null || entry.slot < grid) : entries),
    traffic:
      road.traffic &&
      Object.freeze(
        road.traffic.map((group) =>
          Object.freeze({ ...group, vehicles: Object.freeze(group.vehicles.map((v) => v ?? vehicleId)) }),
        ),
      ),
  });
}

/**
 * How far ahead of the player a rival coming in at a joining comes in, as a rival appearing on the road does (Stage
 * TM-2).
 */
const OWN_ROAD_OFFSET = 50;

/**
 * The field `entries` on `course` (one of laps 1) with each entry running its own course's road as the stretches it
 * drives with the player (K, 2026-12-21): it comes in at each joining that names its course, on that joining's lane
 * from where it lies, `OWN_ROAD_OFFSET` ahead of the player once the lane has room there; and it leaves at the parting
 * the next such joining mirrors, the fork it reaches there after it came in, its message at it the entry's fork
 * message; after the last, it drives to the end. Its first joining mirrors none: no such rival stands on the grid.
 */
function ownRoadEntries(entries: readonly SeriesEntry[], course: CompiledCourse): readonly SeriesEntry[] {
  if (entries.every((entry) => entry.course === null)) return entries;
  const { route } = layCourseRun(course, 1);
  const intervalOf = (section: CompiledSection) => course.gates.intervals.find((i) => i.section === section)!;
  const occurrences = route.occurrences;
  const gates = occurrences.flatMap((o) => {
    const { checkpoints, finish } = intervalOf(o.section);
    return [...checkpoints, ...(finish ? [finish] : [])].map((gate) => o.start + gate.at.s);
  });
  const stageAt = (s: number) => gates.filter((gate) => gate <= s).length + 1;
  const partings = occurrences.flatMap((o) => intervalOf(o.section).partings.map((p) => ({ o, s: o.start + p.at.s })));
  const joinings = occurrences.flatMap((o) =>
    intervalOf(o.section).joinings.map((j) => ({ o, j, s: o.start + j.at.s })),
  );
  return entries.flatMap((entry) => {
    if (entry.course === null) return [entry];
    const own = joinings.filter(({ j }) => j.courses.includes(entry.course!));
    if (own.length === 0 || own[0]!.j.parting !== null)
      throw new RangeError(`${course.id} has no joining first bringing in ${entry.course}'s road`);
    return own.map((coming, k) => {
      const next = own[k + 1];
      const parting = next && partings.find((p) => p.o.section === next.j.parting && p.s > coming.s);
      if (next && !parting) throw new RangeError(`${course.id}'s road parts from ${entry.course}'s before it comes in`);
      const stage = parting && stageAt(parting.s);
      const messages = entry.messages && {
        join: entry.messages.join,
        fork: parting ? entry.messages.fork : null,
        onward: null,
      };
      return Object.freeze({
        vehicle: entry.vehicle,
        color: entry.color,
        stages: Object.freeze({
          first: stageAt(coming.s),
          last: stage ?? gates.length,
          fork: parting
            ? partings.filter((p) => p.s > coming.s && p.s <= parting.s && stageAt(p.s) === stage).length
            : null,
        }),
        slot: null,
        appears: Object.freeze({
          section: coming.o.section.id,
          at: coming.j.at.s,
          lane: coming.j.lane,
          offset: OWN_ROAD_OFFSET,
        }),
        course: null,
        messages: messages && (messages.join || messages.fork) ? Object.freeze(messages) : null,
      });
    });
  });
}

/**
 * Admit a class against its compiled course and the vehicle catalog: the laps fit the course's lap maximum, every
 * entry's slot is in the grid its field starts from (`courseStartGrid`), a field that is not all bikes has no bike
 * candidate on a course with a bike grid (whose reference run starts from that grid), every entry's stages and fork
 * lie in the run, every appearing entry has its place in its first stage for its vehicle (`appearancePlace`, as the
 * race finds it), and each rank limit names a race gate of the course with N below the field size. The build admits
 * the class of every run the selection offers; a run admits the class it drives.
 */
export function admitSeriesClass(
  settings: CourseClass,
  course: CompiledCourse,
  vehicles: readonly CompiledVehicleDefinition[],
  document: string,
): AdmissionResult<CourseClass> {
  const index = settings.series.classes.findIndex((c) => c.id === settings.id);
  // Where the field is written: its course's, or its class's.
  const field = entriesPaths.get(classCourse(settings.series.classes[index]!, settings.course))!;
  const bike = (id: string) => vehicles.find((v) => v.compiledVehicle.id === id)!.listing.form === 'bike';
  const bikesOnly = settings.entries.every((entry) => bike(entry.vehicle));
  const grid = courseStartGrid(course.gates, bikesOnly);
  return admit(document, () => {
    requireAdmission(
      settings.laps <= course.rules.maxLaps,
      'invalid_value',
      `/classes/${index}/laps`,
      `Series laps exceed the lap maximum of ${course.id}`,
    );
    settings.entries.forEach((entry, i) =>
      requireAdmission(
        entry.slot === null || entry.slot < grid.length,
        'invalid_value',
        `${field}/entries/${i}/slot`,
        `The grid of ${course.id} has no slot ${entry.slot}`,
      ),
    );
    // A CHASE rival passes the player in the grid slot beside the player's.
    requireAdmission(
      settings.chase === null || grid.length >= 2,
      'invalid_value',
      `/classes/${index}/chase`,
      `The grid of ${course.id} has no slot beside the player's for a CHASE rival to pass in`,
    );
    // A bike's reference run, alone, starts from the bike grid; its class's field must start there too.
    settings.vehicles.forEach((vehicle, i) =>
      requireAdmission(
        bikesOnly || course.gates.bikeGrid === null || !bike(vehicle),
        'invalid_value',
        `/classes/${index}/vehicles/${i}`,
        `${vehicle} starts from the bike grid of ${course.id}, where only a field of bikes starts`,
      ),
    );
    const gates = new Set(
      course.gates.intervals
        .flatMap(({ checkpoints, finish }) => [...checkpoints, ...(finish ? [finish] : [])])
        .map((gate) => gate.id),
    );
    // The run's places are resolved as the race resolves them (`layCourseRun`, `courseForkAt`, `appearancePlace`).
    const run = layCourseRun(course, settings.laps);
    const stageCount = run.lines.race.length;
    settings.entries.forEach((entry, i) =>
      requireAdmission(
        entry.stages === null || entry.stages.last <= stageCount,
        'invalid_value',
        `${field}/entries/${i}/stages/last`,
        `Every run of ${course.id} has ${stageCount} stages`,
      ),
    );
    // An entry leaving at a fork leaves at one its last stage holds.
    settings.entries.forEach((entry, i) => {
      if (!entry.stages || entry.stages.fork === null) return;
      const { last } = entry.stages;
      const forks = run.route.occurrences.filter(
        (o) => courseForkAt(course, o.section) && run.lines.stageAt(o.start) === last,
      ).length;
      requireAdmission(
        entry.stages.fork <= forks,
        'invalid_value',
        `${field}/entries/${i}/stages/fork`,
        `STAGE ${last} of ${course.id} holds ${forks} forks`,
      );
    });
    // An entry appearing on the road has its place in its first stage, for its vehicle.
    settings.entries.forEach((entry, i) => {
      if (!entry.appears) return;
      const width = vehicles.find((v) => v.compiledVehicle.id === entry.vehicle)!.compiledVehicle.footprint;
      const place = appearancePlace(run.route, run.lines, entry.appears, entry.stages!.first, width);
      if ('field' in place)
        requireAdmission(
          false,
          place.field === 'lane' ? 'unresolved_reference' : 'invalid_value',
          `${field}/entries/${i}/appears/${place.field}`,
          `${course.id}: ${place.reason}`,
        );
    });
    for (const [gate, limit] of Object.entries(settings.rankLimits)) {
      const at = `/classes/${index}/rankLimits/${gate.replaceAll('~', '~0').replaceAll('/', '~1')}`;
      requireAdmission(gates.has(gate), 'unresolved_reference', at, `${course.id} has no race gate ${gate}`);
      requireAdmission(
        limit < settings.entries.length,
        'invalid_value',
        at,
        `Rank limit ${limit} must be below the field size ${settings.entries.length}`,
      );
    }
    return settings;
  });
}

/** Admit the delivered series against the delivered courses, the given vehicle catalog, screen pictures and tracks. */
export async function loadSeriesCatalog(
  content: ContentDelivery,
  vehicles: readonly CompiledVehicleDefinition[],
  pictures: ScreenPictureCatalog,
  music: MusicCatalog,
): Promise<SeriesCatalog> {
  const sources = await content.documents('series');
  const courseIds = content.manifest.files.filter((file) => file.kind === 'course').map((file) => file.id);
  return requireLoaded(compileSeriesCatalog(sources, courseIds, vehicles, pictures, music));
}

/** A delivered class on its delivered course (`classOnCourse`), admitted against it. */
export function loadSeriesClass(
  content: ContentDelivery,
  settings: CourseClass,
  course: CompiledCourse,
  vehicles: readonly CompiledVehicleDefinition[],
): CourseClass {
  const document = content.manifest.files.find((file) => file.kind === 'series' && file.id === settings.series.id)!;
  return requireLoaded(admitSeriesClass(settings, course, vehicles, document.path));
}
