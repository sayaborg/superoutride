import type { CompiledCourse } from '../../src/course/compiler/compiled-course.js';
import type { SERIES_RACING_LINES } from '../../src/content/series-catalog.js';
import { courseBudgetLandmarks } from '../../src/content/course-time-budgets.js';
import {
  RACING_LINE_FORMAT,
  createRacingLines,
  racingLineDocument,
  readRacingLines,
  type RacingLineDocument,
} from '../../src/content/racing-line.js';
import type { RunVehicle } from '../../src/content/run-vehicle.js';
import type { CompiledVehicleDefinition } from '../../src/vehicle/definition-document.js';
import { MEASURED_PLACE } from './content-places.js';
import { solveRacingLines, type RacingLineProcedure } from './racing-line.js';
import { plannedLineSeconds } from './line-time.js';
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
import { SHA256_TEXT } from '../../src/core/content-digest.js';
import { readCourseReference, type CourseReferenceTimes } from './course-reference.js';
import type { runCourseReference } from './reference-run.js';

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

type ReferenceRun = ReturnType<typeof runCourseReference>;

/**
 * The reference runs the classes need: each course some class runs, in the classes' order of first use, with every
 * vehicle a class runs there, in catalog order.
 */
export function measuredCourses<Course extends { readonly id: string }>(
  classes: readonly { readonly course: Course; readonly settings: { readonly vehicles: readonly string[] } }[],
  catalog: readonly string[],
): readonly { readonly course: Course; readonly vehicles: readonly string[] }[] {
  const courses = new Map<string, { course: Course; vehicles: Set<string> }>();
  for (const { course, settings } of classes) {
    const entry = courses.get(course.id) ?? { course, vehicles: new Set<string>() };
    for (const vehicle of settings.vehicles) entry.vehicles.add(vehicle);
    courses.set(course.id, entry);
  }
  return [...courses.values()].map(({ course, vehicles }) => ({
    course,
    vehicles: catalog.filter((vehicle) => vehicles.has(vehicle)),
  }));
}

/**
 * The vehicles that time a course's racing lines: every vehicle a class of a series with its own lines runs there, in
 * catalog order; none on a course no such class runs. A series that borrows its courses' lines times none (K,
 * 2026-12-02), so it never moves them.
 */
export function racingLineVehicles(
  courseId: string,
  classes: readonly {
    readonly course: { readonly id: string };
    readonly settings: {
      readonly vehicles: readonly string[];
      readonly series: { readonly racingLines: (typeof SERIES_RACING_LINES)[number] };
    };
  }[],
  catalog: readonly string[],
): readonly string[] {
  const timing = classes.filter(({ settings }) => settings.series.racingLines === 'own');
  return measuredCourses(timing, catalog).find(({ course }) => course.id === courseId)?.vehicles ?? [];
}

/**
 * A course's racing lines solved and timed (`solveRacingLines`), as their saved document: each timing vehicle's time is
 * its reference driver's plan along the lines (`plannedLineSeconds`). With no timing vehicle only the minimum-curvature
 * lines are solved, the choice the procedure's tie would make.
 */
export function measureRacingLines(
  course: CompiledCourse,
  procedure: RacingLineProcedure,
  procedureSha256: string,
  vehicles: readonly { readonly vehicleId: string; readonly vehicleSha256: string; readonly vehicle: RunVehicle }[],
  catalog: readonly CompiledVehicleDefinition[],
): RacingLineDocument {
  const solved = vehicles.length ? procedure : { ...procedure, lengthWeights: [0] };
  const solution = solveRacingLines(course, solved, (laterals) => {
    const lines = createRacingLines(course, laterals);
    return vehicles.map(({ vehicle }) =>
      plannedLineSeconds(
        course,
        lines,
        vehicle,
        catalog,
        vehicle.drivingDefinition.compiledDriving.roles.standard.utilization,
      ),
    );
  });
  return racingLineDocument(course, procedureSha256, {
    laterals: solution.laterals,
    lengthWeight: solution.lengthWeight,
    vehicles: vehicles.map(({ vehicleId, vehicleSha256 }, i) => ({
      vehicleId,
      vehicleSha256,
      seconds: solution.seconds[i]!,
      minimumCurvatureSeconds: solution.minimumCurvatureSeconds[i]!,
    })),
  });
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

/**
 * One vehicle's saved reference times from its reference run: it is admitted as a reference report and reduced to
 * the longest intervals.
 */
export function savedReferenceVehicle(
  course: CompiledCourse,
  vehicleId: string,
  vehicleSha256: string,
  procedureSha256: string,
  run: ReferenceRun,
): SavedReferenceVehicle {
  const report = {
    format: 'superoutride.course-reference',
    version: 6,
    courseBuildSha256: course.identity.buildSha256,
    procedureSha256,
    vehicles: [{ vehicleId, vehicleSha256, run }],
  };
  const admitted = readCourseReference(course, vehicleId, vehicleSha256, procedureSha256, report);
  if (!admitted.ok)
    throw new Error(`Reference run of ${vehicleId} on ${course.id}: ${admitted.diagnostics[0]!.message}`);
  const times = admitted.value;
  return {
    vehicleId,
    vehicleSha256,
    initialSeconds: times.initialSeconds,
    after: courseBudgetLandmarks(course).map(({ gate, laps }) => [
      gate.id,
      Array.from({ length: laps }, (_, index) => times.after(gate, index + 1)),
    ]),
  };
}

/** A saved vehicle's reference times as the budget reader reads them. */
export function referenceTimes(saved: SavedReferenceVehicle): CourseReferenceTimes {
  const after = new Map(saved.after);
  return Object.freeze({
    initialSeconds: saved.initialSeconds,
    after: (gate: { readonly id: string }, lap: number) => after.get(gate.id)![lap - 1]!,
  });
}

/** The diagnostic code of a saved measured product that is stale, absent or not owned. */
export const MEASUREMENT_STALE = 'measurement_stale';
/** The command that measures stale products again. */
export const MEASURE_COMMAND = 'npm run measure -- generate';

/** A stale, absent or unowned measured product: the reason and the command that measures again. */
export function staleMeasurement(path: string, reason: string): never {
  throw new AdmissionError(MEASUREMENT_STALE, path, `${reason}; run \`${MEASURE_COMMAND}\``);
}

/** A reader's first diagnostic thrown again with its pointer under `base`. */
function readUnder<T>(base: string, result: AdmissionResult<T>): T {
  if (result.ok) return result.value;
  const [diagnostic] = result.diagnostics;
  throw new AdmissionError(diagnostic!.code, `${base}${diagnostic!.path}`, diagnostic!.message);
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

/**
 * A course's saved reference times as delivery and the measurement plan both read them, against the compiled course,
 * the reference run's identity, the identity of the racing lines its runs drive (`racingLinesSha256`), the identities of
 * the vehicles the course's crossings drive (`crossings`) and the vehicles the classes run there with their identities
 * (`candidates`, in catalog order). `current` holds each entry
 * that admits on its own and is current: a candidate, once in the file, with its identity, a positive initial time and
 * a positive time for every budget landmark and lap; none when the file's own identities are not current. `whole`
 * admits the file as delivered: every candidate current, once each, in order, and nothing else.
 */
export function readSavedReferenceTimes(
  course: CompiledCourse,
  procedureSha256: string,
  racingLinesSha256: string,
  crossings: readonly VehicleIdentity[],
  candidates: readonly VehicleIdentity[],
  input: unknown,
  document = '',
): {
  readonly current: ReadonlyMap<string, SavedReferenceVehicle>;
  readonly whole: AdmissionResult<SavedReferenceTimes>;
} {
  const landmarks = courseBudgetLandmarks(course),
    seconds = { min: 0, exclusiveMin: true };
  // The file's own identities first: when they are stale, nothing in it is current.
  const file = admit(document, () => {
    const data = readDocument(
      input,
      ['format', 'version', 'courseBuildSha256', 'procedureSha256', 'racingLinesSha256', 'crossings', 'vehicles'],
      REFERENCE_TIMES_FORMAT.format,
      REFERENCE_TIMES_FORMAT.version,
    );
    if (readString(data.courseBuildSha256, '/courseBuildSha256', SHA256_TEXT) !== course.identity.buildSha256)
      staleMeasurement('/courseBuildSha256', 'The course changed since its reference times were measured');
    if (readString(data.procedureSha256, '/procedureSha256', SHA256_TEXT) !== procedureSha256)
      staleMeasurement('/procedureSha256', 'The reference run changed since the reference times were measured');
    if (readString(data.racingLinesSha256, '/racingLinesSha256', SHA256_TEXT) !== racingLinesSha256)
      staleMeasurement('/racingLinesSha256', 'The racing lines changed since the reference times were measured');
    if (!sameIdentities(data.crossings, crossings))
      staleMeasurement('/crossings', "The crossing cars' vehicles changed since the reference times were measured");
    return readArray(data.vehicles, '/vehicles', (item) => item);
  });
  const current = new Map<string, SavedReferenceVehicle>(),
    failed = new Map<string, AdmissionResult<SavedReferenceVehicle>>();
  if (!file.ok) return { current, whole: file };
  const entries = file.value,
    ids = entries.map((item) => (item as { vehicleId?: unknown } | null)?.vehicleId);
  entries.forEach((item, index) => {
    const candidate = candidates.find((c) => c.vehicleId === ids[index]);
    // An entry of a vehicle the file holds more than once is not current.
    if (!candidate || ids.indexOf(ids[index]) !== ids.lastIndexOf(ids[index])) return;
    const entry = admit('', () => readEntry(item, `/vehicles/${index}`, candidate));
    if (entry.ok) current.set(candidate.vehicleId, entry.value);
    else failed.set(candidate.vehicleId, entry);
  });
  const whole = admit(document, () => {
    for (const { vehicleId } of candidates) if (failed.has(vehicleId)) readUnder('', failed.get(vehicleId)!);
    if (
      entries.length !== candidates.length ||
      candidates.some((c, i) => ids[i] !== c.vehicleId || !current.has(c.vehicleId))
    )
      staleMeasurement(
        '/vehicles',
        `Expected the vehicles its classes run, each once with current times: ${candidates.map((c) => c.vehicleId).join(', ')}`,
      );
    return input as SavedReferenceTimes;
  });
  return { current, whole };

  function readEntry(item: unknown, at: string, candidate: VehicleIdentity): SavedReferenceVehicle {
    const entry = readRecord(item, at, ['vehicleId', 'vehicleSha256', 'initialSeconds', 'after']);
    if (readString(entry.vehicleSha256, `${at}/vehicleSha256`, SHA256_TEXT) !== candidate.vehicleSha256)
      staleMeasurement(`${at}/vehicleSha256`, 'The vehicle changed since it was measured');
    readNumber(entry.initialSeconds, `${at}/initialSeconds`, seconds);
    const after = readArray(
      entry.after,
      `${at}/after`,
      (pair, pairAt) => ({ pairAt, pair: readArray(pair, pairAt, (value) => value, { length: 2 }) }),
      { length: landmarks.length },
    );
    after.forEach(({ pairAt, pair }, landmark) => {
      const { gate, laps } = landmarks[landmark]!;
      requireAdmission(
        readString(pair[0], `${pairAt}/0`) === gate.id,
        'invalid_value',
        `${pairAt}/0`,
        `Expected ${gate.id}`,
      );
      readArray(pair[1], `${pairAt}/1`, (value, path) => readNumber(value, path, seconds), { length: laps });
    });
    return item as SavedReferenceVehicle;
  }
}

/** Whether a saved list of vehicle identities is `expected`, in order. */
function sameIdentities(saved: unknown, expected: readonly VehicleIdentity[]): boolean {
  return (
    Array.isArray(saved) &&
    saved.length === expected.length &&
    saved.every(
      (item: unknown, i) =>
        (item as VehicleIdentity | null)?.vehicleId === expected[i]!.vehicleId &&
        (item as VehicleIdentity).vehicleSha256 === expected[i]!.vehicleSha256 &&
        Object.keys(item as object).length === 2,
    )
  );
}

/**
 * Admit a course's saved racing lines against the compiled course, the racing line procedure `procedureSha256` and
 * the vehicles that time them (`racingLineVehicles`, with their identities): every identity current, then the lines
 * as delivery admits them.
 */
export function readSavedRacingLines(
  course: CompiledCourse,
  procedureSha256: string,
  vehicles: readonly { readonly vehicleId: string; readonly vehicleSha256: string }[],
  input: unknown,
  document = '',
): AdmissionResult<RacingLineDocument> {
  return admit(document, () => {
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
    readUnder('', readRacingLines(course, input));
    const timed = (input as RacingLineDocument).vehicles;
    if (
      timed.length !== vehicles.length ||
      timed.some(
        (entry, i) => entry.vehicleId !== vehicles[i]!.vehicleId || entry.vehicleSha256 !== vehicles[i]!.vehicleSha256,
      )
    )
      staleMeasurement(
        '/vehicles',
        'The vehicles that time the racing lines, or their definitions, changed since they were solved',
      );
    return input as RacingLineDocument;
  });
}
