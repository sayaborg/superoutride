import type { CompiledCourse } from '../../src/course/compiler/compiled-course.js';
import type { SERIES_RACING_LINES } from '../../src/content/series-catalog.js';
import {
  RACING_LINE_FORMAT,
  createRacingLines,
  racingLineDocument,
  readRacingLines,
  type RacingLineDocument,
  type RacingLineLaterals,
} from '../../src/content/racing-line.js';
import type { RunVehicle } from '../../src/content/run-vehicle.js';
import type { CompiledVehicleDefinition } from '../../src/vehicle/definition-document.js';
import { MEASURED_PLACE } from './content-places.js';
import { solveRacingLines, type RacingLineProcedure } from './racing-line.js';
import { flownChords, plannedLineSeconds } from './line-time.js';
import {
  AdmissionError,
  admit,
  readArray,
  readDocument,
  readNumber,
  readRecord,
  readString,
  requireAdmission,
  type AdmissionResult,
} from '../../src/core/admission.js';
import { requireLoaded } from '../../src/content/content-load-error.js';
import { SHA256_TEXT } from '../../src/core/content-digest.js';

/**
 * The measured products saved under `content/`: each course's racing lines and, for each course a class runs, the
 * reference times of every vehicle a class runs there, which the measurement tool writes and builds
 * admit. A reference run depends on the course, the racing lines it drives, the vehicle and the procedure alone (it
 * drives the course's `maxLaps`, and a run reads the laps it runs), so classes sharing a course and vehicle share one
 * measurement.
 */
export const REFERENCE_TIMES_FORMAT = Object.freeze({ format: 'superoutride.reference-times', version: 5 } as const);

/** The saved reference times of a course a class runs, under `content/`. */
export const referenceTimesPath = (courseId: string) => `${MEASURED_PLACE}/reference-times/${courseId}.json`;
/** The saved racing lines of a course, under `content/`. */
export const racingLinePath = (courseId: string) => `${MEASURED_PLACE}/racing-lines/${courseId}.json`;

/** A class on a course, as the measured products read it. */
interface MeasuredClass {
  readonly course: { readonly id: string };
  readonly settings: {
    readonly vehicles: readonly string[];
    readonly timeMargin: readonly number[] | null;
    readonly series: { readonly racingLines: (typeof SERIES_RACING_LINES)[number] };
  };
}

/** Which vehicles measure each course, by course ID, each list in catalog order. */
export interface MeasuringVehicles {
  /**
   * The vehicles that time a course's racing lines: every vehicle a class of a series with its own lines runs there. A
   * series that borrows its courses' lines times none (K, 2026-12-02), so it never moves them.
   */
  readonly racingLines: ReadonlyMap<string, readonly string[]>;
  /** The vehicles whose reference runs a course needs: every vehicle a class with a clock runs there. */
  readonly referenceTimes: ReadonlyMap<string, readonly string[]>;
}

/** The one table of which vehicle measures which course, of every class at once. */
export function measuringVehicles(classes: readonly MeasuredClass[], catalog: readonly string[]): MeasuringVehicles {
  const byCourse = (of: (settings: MeasuredClass['settings']) => boolean) => {
    const courses = new Map<string, Set<string>>();
    for (const { course, settings } of classes)
      if (of(settings)) courses.set(course.id, new Set([...(courses.get(course.id) ?? []), ...settings.vehicles]));
    return new Map([...courses].map(([id, runs]) => [id, catalog.filter((vehicle) => runs.has(vehicle))]));
  };
  return {
    racingLines: byCourse(({ series }) => series.racingLines === 'own'),
    referenceTimes: byCourse(({ timeMargin }) => timeMargin !== null),
  };
}

/**
 * A course's racing lines solved and timed (`solveRacingLines`), as their saved document: each timing vehicle's time is
 * its reference driver's plan along the lines (`plannedLineSeconds`). With no timing vehicle only the minimum-curvature
 * lines are solved, the choice the procedure's tie would make. They are admitted as a saved document is; a course whose
 * lines cannot be solved, or are not admitted, is named.
 */
export function measureRacingLines(
  course: CompiledCourse,
  procedure: RacingLineProcedure,
  procedureSha256: string,
  vehicles: readonly { readonly vehicleId: string; readonly vehicleSha256: string; readonly vehicle: RunVehicle }[],
  catalog: readonly CompiledVehicleDefinition[],
): RacingLineDocument {
  return requireLoaded(
    admit(`course ${course.id}`, () => {
      const solved = vehicles.length ? procedure : { ...procedure, lengthWeights: [0] };
      const planned = (laterals: RacingLineLaterals) => {
        const lines = createRacingLines(course, laterals);
        return vehicles.map(
          ({ vehicle }) =>
            [
              course,
              lines,
              vehicle,
              catalog,
              vehicle.drivingDefinition.compiledDriving.roles.standard.utilization,
            ] as const,
        );
      };
      const solution = solveRacingLines(
        course,
        solved,
        (laterals) => planned(laterals).map((run) => plannedLineSeconds(...run)),
        (laterals) => flownChords(planned(laterals)),
      );
      const document = racingLineDocument(course, procedureSha256, {
        laterals: solution.laterals,
        lengthWeight: solution.lengthWeight,
        vehicles: vehicles.map(({ vehicleId, vehicleSha256 }, i) => ({
          vehicleId,
          vehicleSha256,
          seconds: solution.seconds[i]!,
          minimumCurvatureSeconds: solution.minimumCurvatureSeconds[i]!,
        })),
      });
      requireRacingLines(course, document);
      return document;
    }),
  );
}

/**
 * The one admission of a course's racing lines, just solved or saved: as a run admits them (`readRacingLines`), and
 * passing through no fixed body of the course, read where it stands as a run reads them. Each sample takes a gap
 * beside the bodies about it, so where bodies close together leave theirs on opposite sides the line between the samples
 * crosses one.
 */
function requireRacingLines(course: CompiledCourse, input: unknown): void {
  const lines = admitted(readRacingLines(course, input));
  for (const section of course.sections)
    for (const { s, l, width, movable, goal } of section.objects)
      requireAdmission(
        !!movable || !!goal || Math.abs(lines.lateral(section, s) - l) >= width / 2,
        'line_through_body',
        '/lines',
        `The racing line of Section ${section.id} passes through the body at station ${s.toFixed(3)} m, ` +
          `lateral ${l.toFixed(3)} m`,
      );
}

/** One vehicle's reference times on a course, before any class margin. */
export interface SavedReferenceVehicle {
  readonly vehicleId: string;
  readonly vehicleSha256: string;
  readonly initialSeconds: number;
  readonly after: readonly (readonly [string, readonly number[]])[];
}

export interface SavedReferenceTimes {
  readonly format: typeof REFERENCE_TIMES_FORMAT.format;
  readonly version: typeof REFERENCE_TIMES_FORMAT.version;
  readonly courseBuildSha256: string;
  readonly procedureSha256: string;
  /** The identity of the racing lines its runs drove (`racingLinesSha256`). */
  readonly racingLinesSha256: string;
  /** The identities of the vehicles the course's crossings drive (`crossingVehicleIds`), which its runs met. */
  readonly crossings: readonly VehicleIdentity[];
  readonly vehicles: readonly SavedReferenceVehicle[];
}

/** The diagnostic code of a saved measured product that a build does not take as it is. */
export const MEASUREMENT_STALE = 'measurement_stale';

/** What a saved measured product was measured from is not what is there now: refused at the field that says so. */
export function staleMeasurement(path: string, reason: string): never {
  throw new AdmissionError(MEASUREMENT_STALE, path, reason);
}

/** What a reader admitted; its first diagnostic thrown again at the same field when it admitted nothing. */
export function admitted<T>(result: AdmissionResult<T>): T {
  if (result.ok) return result.value;
  const { code, path, message } = result.diagnostics[0]!;
  throw new AdmissionError(code, path, message);
}

/** A vehicle's identity, as a saved measurement records it. */
export interface VehicleIdentity {
  readonly vehicleId: string;
  readonly vehicleSha256: string;
}

/**
 * The vehicles a course's crossings drive, each once in course order: every reference run on the course meets them, so
 * its reference times record their identities.
 */
export const crossingVehicleIds = (course: CompiledCourse): readonly string[] => [
  ...new Set(course.sections.flatMap((section) => section.crossings.map((crossing) => crossing.vehicle))),
];

/** A reference times file's form: its identities, and its entries as `readEntry` takes each. */
export function readReferenceTimesForm<T>(input: unknown, readEntry: (item: unknown, at: string) => T) {
  const data = readDocument(
    input,
    ['format', 'version', 'courseBuildSha256', 'procedureSha256', 'racingLinesSha256', 'crossings', 'vehicles'],
    REFERENCE_TIMES_FORMAT.format,
    REFERENCE_TIMES_FORMAT.version,
  );
  return {
    courseBuildSha256: readString(data.courseBuildSha256, '/courseBuildSha256', SHA256_TEXT),
    procedureSha256: readString(data.procedureSha256, '/procedureSha256', SHA256_TEXT),
    racingLinesSha256: readString(data.racingLinesSha256, '/racingLinesSha256', SHA256_TEXT),
    crossings: readArray(data.crossings, '/crossings', (item, at): VehicleIdentity => {
      const { vehicleId, vehicleSha256 } = readRecord(item, at, ['vehicleId', 'vehicleSha256']);
      return {
        vehicleId: readString(vehicleId, `${at}/vehicleId`),
        vehicleSha256: readString(vehicleSha256, `${at}/vehicleSha256`, SHA256_TEXT),
      };
    }),
    vehicles: readArray(data.vehicles, '/vehicles', readEntry),
  };
}

/** One vehicle's entry of a reference times file: positive times, by gate. */
export function readReferenceEntry(item: unknown, at: string): SavedReferenceVehicle {
  const seconds = { min: 0, exclusiveMin: true };
  const entry = readRecord(item, at, ['vehicleId', 'vehicleSha256', 'initialSeconds', 'after']);
  return {
    vehicleId: readString(entry.vehicleId, `${at}/vehicleId`),
    vehicleSha256: readString(entry.vehicleSha256, `${at}/vehicleSha256`, SHA256_TEXT),
    initialSeconds: readNumber(entry.initialSeconds, `${at}/initialSeconds`, seconds),
    after: readArray(entry.after, `${at}/after`, (pair, pairAt) => {
      const [gate, times] = readArray(pair, pairAt, (value) => value, { length: 2 });
      return [
        readString(gate, `${pairAt}/0`),
        readArray(times, `${pairAt}/1`, (value, path) => readNumber(value, path, seconds)),
      ] as const;
    }),
  };
}

/** Whether two lists of vehicle identities are the same, in order. */
export const sameIdentities = (a: readonly VehicleIdentity[], b: readonly VehicleIdentity[]): boolean =>
  a.length === b.length &&
  a.every(({ vehicleId, vehicleSha256 }, i) => vehicleId === b[i]!.vehicleId && vehicleSha256 === b[i]!.vehicleSha256);

/**
 * Admit a course's saved racing lines against the compiled course, the racing line procedure `procedureSha256` and
 * the vehicles that time them (`measuringVehicles`, with their identities): every identity current, then the lines
 * as delivery admits them. The document is built again of the values it holds, as those just solved are.
 */
export function readSavedRacingLines(
  course: CompiledCourse,
  procedureSha256: string,
  vehicles: readonly VehicleIdentity[],
  input: unknown,
): AdmissionResult<RacingLineDocument> {
  return admit('', () => {
    const data = readDocument(
      input,
      ['format', 'version', 'courseBuildSha256', 'procedureSha256', 'spacing', 'lengthWeight', 'vehicles', 'lines'],
      RACING_LINE_FORMAT.format,
      RACING_LINE_FORMAT.version,
    );
    if (readString(data.courseBuildSha256, '/courseBuildSha256', SHA256_TEXT) !== course.identity.buildSha256)
      staleMeasurement('/courseBuildSha256', 'The course changed since its racing lines were solved');
    if (readString(data.procedureSha256, '/procedureSha256', SHA256_TEXT) !== procedureSha256)
      staleMeasurement('/procedureSha256', 'The racing line procedure changed since they were solved');
    requireRacingLines(course, input);
    const saved = input as RacingLineDocument;
    if (!sameIdentities(saved.vehicles, vehicles))
      staleMeasurement(
        '/vehicles',
        'The vehicles that time the racing lines, or their definitions, changed since they were solved',
      );
    return racingLineDocument(course, procedureSha256, {
      ...saved,
      laterals: new Map(saved.lines.map(({ section, laterals }) => [section, laterals])),
    });
  });
}
