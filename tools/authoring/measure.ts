import { formatSavedJson } from '../../src/content/saved-json.js';
import { createRunVehicle, runVehicleSha256, type RunVehicle } from '../../src/content/run-vehicle.js';
import { procedureSha256 } from './procedure.js';
import { REFERENCE_RUN, runCourseReference } from './reference-run.js';
import { RACING_LINE_PROCEDURE } from './racing-line.js';
import { racingLinesSha256, readRacingLines, type RacingLineDocument } from '../../src/content/racing-line.js';
import { requireLoaded } from '../../src/content/content-load-error.js';
import {
  REFERENCE_TIMES_FORMAT,
  measureRacingLines,
  measuredCourses,
  racingLinePath,
  racingLineVehicles,
  readSavedRacingLines,
  readSavedReferenceTimes,
  crossingVehicleIds,
  referenceTimesPath,
  type VehicleIdentity,
  savedReferenceVehicle,
  type SavedReferenceTimes,
  type SavedReferenceVehicle,
} from './measured-products.js';
import type { CompiledContent } from './compile-content.js';
import type { ContentStore } from './content-store.js';
import type { AdmissionResult } from '../../src/core/admission.js';
import {
  ENGINE_LOUDNESS_FORMAT,
  engineLoudnessSources,
  readEngineLoudness,
  type EngineLoudnessSources,
  type EngineLoudnessDocument,
} from '../../src/content/engine-loudness.js';
import { ENGINE_LOUDNESS_PATH, engineLoudnessProcedureSha256, measureEngineLoudness } from './engine-loudness.js';

/**
 * The measured products' one implementation: which saved products are stale, measuring them, and the files to save.
 * It depends on neither Node nor the browser; the measurement tool and the workbench run its jobs on their own
 * workers and write its files through their own stores.
 */

/**
 * One vehicle's measurements: its reference runs on each named course, driving that course's racing lines, and its
 * engine loudness when `loudness` is set.
 */
export interface MeasureJob {
  readonly vehicleId: string;
  /** The vehicle's identity and the reference run procedure's, which its saved entries carry. */
  readonly vehicleSha256: string;
  readonly procedureSha256: string;
  readonly courses: readonly string[];
  readonly racingLines: Readonly<Record<string, RacingLineDocument>>;
  readonly loudness: boolean;
}

export interface MeasureResult {
  readonly vehicleId: string;
  /** Each course's reference run as its saved entry, with the run's recoveries. */
  readonly runs: readonly {
    readonly course: string;
    readonly entry: SavedReferenceVehicle;
    readonly recoveries: number;
  }[];
  /** The engine loudness (LUFS) when the job measured it, else null. */
  readonly lufs: number | null;
}

/** A change to the saved products: a file's path under `content/` and its new text, or null to remove it. */
export interface MeasuredChange {
  readonly path: string;
  readonly text: string | null;
}

/** Why a saved measured product is not current: the path of the file, and of its stale field, and the reason. */
export interface MeasurementReason {
  readonly path: string;
  readonly reason: string;
}

export interface MeasurementPlan {
  /** Why each saved product it measures again is not current (none when everything is asked). */
  readonly reasons: readonly MeasurementReason[];
  /** The jobs to run: one per vehicle with anything stale (everything when asked). */
  readonly jobs: readonly MeasureJob[];
  /** The courses whose racing lines are solved: those stale (every course when asked). */
  readonly racingLines: readonly string[];
  /** Saved measured products nothing measured owns. */
  readonly extra: readonly string[];
  /**
   * The changes the results make to the saved products, the one answer every caller applies, compares or previews:
   * each file whose text differs from the one saved, each product nothing owns removed; and what changed by gate and
   * lap.
   */
  assemble(results: ReadonlyMap<string, MeasureResult>): { changes: MeasuredChange[]; report: unknown[] };
}

/**
 * Run one job on compiled content, which holds at least the job's courses (`compileContent`'s `courses`); `progress`
 * hears each phase as it starts.
 */
export function runMeasureJob(
  content: Pick<CompiledContent, 'definitions' | 'courses' | 'audio'>,
  job: MeasureJob,
  progress: (phase: string) => void = () => {},
): MeasureResult {
  const entry = content.definitions.vehicles.find((vehicle) => vehicle.compiledVehicle.id === job.vehicleId)!;
  const vehicle = createRunVehicle(entry, content.definitions.driving);
  const catalog = { vehicles: content.definitions.vehicles };
  const runs = job.courses.map((id) => {
    progress(`reference runs on ${id}`);
    const course = content.courses.find((candidate) => candidate.id === id)!;
    const lines = requireLoaded(readRacingLines(course, job.racingLines[id]));
    const run = runCourseReference(course, vehicle, catalog, course.rules.maxLaps, lines);
    return {
      course: id,
      entry: savedReferenceVehicle(course, job.vehicleId, job.vehicleSha256, job.procedureSha256, run),
      recoveries: run.metrics.recoveries,
    };
  });
  if (job.loudness) progress('engine loudness');
  const lufs = job.loudness ? measureEngineLoudness(entry, content.audio.control) : null;
  return { vehicleId: job.vehicleId, runs, lufs };
}

/**
 * What of `content`'s measured products saved in `store` is stale (or absent), or everything when `everything` is set,
 * found from the saved files' identities: nothing is run. With `solve` the stale racing lines are solved, and each
 * course's reference times are current while they hold the identity of the lines their runs will drive; without it,
 * those of a course whose lines are stale are current while they hold the saved lines'.
 */
async function assessMeasurement(store: ContentStore, content: CompiledContent, everything: boolean, solve: boolean) {
  // Why each saved product is not current, by its path: its first stale or malformed field's diagnostic, or absent.
  const reasons: MeasurementReason[] = [];
  const noteStale = (path: string, read: AdmissionResult<unknown> | null) => {
    const [diagnostic] = read && !read.ok ? read.diagnostics : [];
    reasons.push({
      path: `${path}${diagnostic?.path ?? ''}`,
      reason: !savedNames.has(path) ? 'It is absent' : (diagnostic?.message ?? 'Its racing lines are absent'),
    });
  };
  const savedNames = new Set([
    ...(await store.list('reference-times')).map((name) => `reference-times/${name}`),
    ...(await store.list('racing-lines')).map((name) => `racing-lines/${name}`),
    ...(await store.list('engine-loudness')).map((name) => `engine-loudness/${name}`),
  ]);
  // The saved JSON at a path, or null when it is absent or not JSON.
  const savedJson = async (path: string): Promise<unknown> => {
    if (!savedNames.has(path)) return null;
    try {
      return JSON.parse(new TextDecoder().decode(await store.read(path)));
    } catch (error) {
      if (error instanceof SyntaxError) return null;
      throw error;
    }
  };
  // Every course's racing lines, solved again when stale; reference runs drive them.
  const lineSha256 = await procedureSha256(RACING_LINE_PROCEDURE);
  const referenceSha256 = await procedureSha256(REFERENCE_RUN);
  // Each catalog vehicle's run vehicle and identity.
  const vehicles = new Map<string, { vehicle: RunVehicle; sha256: string }>();
  for (const entry of content.definitions.vehicles) {
    const vehicle = createRunVehicle(entry, content.definitions.driving);
    vehicles.set(entry.compiledVehicle.id, { vehicle, sha256: await runVehicleSha256(vehicle) });
  }
  // Each course's lines with the vehicles that time them, and whether the saved document is current.
  const lines: {
    course: CompiledContent['courses'][number];
    saved: unknown;
    stale: boolean;
    /** The lines its reference runs drive: the saved ones, or those solved again. */
    next: RacingLineDocument | null;
  }[] = [];
  const racingLineTiming = (courseId: string) =>
    racingLineVehicles(courseId, content.seriesClasses, [...vehicles.keys()]).map((vehicleId) => ({
      vehicleId,
      vehicleSha256: vehicles.get(vehicleId)!.sha256,
      vehicle: vehicles.get(vehicleId)!.vehicle,
    }));
  for (const course of content.courses) {
    const saved = await savedJson(racingLinePath(course.id));
    const timing = racingLineTiming(course.id);
    const read = readSavedRacingLines(course, lineSha256, timing, saved);
    if (!everything && !read.ok) noteStale(racingLinePath(course.id), read);
    const stale = everything || !read.ok;
    const next =
      stale && solve
        ? measureRacingLines(course, RACING_LINE_PROCEDURE, lineSha256, timing, content.definitions.vehicles)
        : (saved as RacingLineDocument | null);
    lines.push({ course, saved, stale, next });
  }
  const staleLines = lines.filter(({ stale }) => stale);
  // Each course a class with a clock runs, with its saved file, the vehicles those classes run there and the vehicles
  // its crossings drive, each with its identity, and the saved entries still current, read as delivery reads them.
  const identities = (ids: readonly string[]) =>
    ids.map((vehicleId) => ({ vehicleId, vehicleSha256: vehicles.get(vehicleId)!.sha256 }));
  const courses: {
    course: CompiledContent['courses'][number];
    candidates: readonly string[];
    crossings: readonly VehicleIdentity[];
    linesSha256: string | null;
    saved: unknown;
    whole: boolean;
  }[] = [];
  const fresh = new Map<string, ReadonlyMap<string, SavedReferenceVehicle>>();
  const timed = content.seriesClasses.filter(({ settings }) => settings.timeMargin !== null);
  for (const { course, vehicles: candidates } of measuredCourses(timed, [...vehicles.keys()])) {
    const saved = await savedJson(referenceTimesPath(course.id)),
      crossings = identities(crossingVehicleIds(course));
    // The identity of the lines its reference runs drive; none where they are absent or not JSON.
    const { next } = lines.find((line) => line.course === course)!;
    const linesSha256 = next === null ? null : await racingLinesSha256(next);
    const read =
      linesSha256 === null
        ? null
        : readSavedReferenceTimes(course, referenceSha256, linesSha256, crossings, identities(candidates), saved);
    if (!everything && read && !read.whole.ok) noteStale(referenceTimesPath(course.id), read.whole);
    if (!everything && !read) noteStale(referenceTimesPath(course.id), null);
    courses.push({ course, candidates, crossings, linesSha256, saved, whole: read?.whole.ok === true });
    fresh.set(course.id, read?.current ?? new Map());
  }
  // Each catalog vehicle's saved engine loudness while what it is measured from is unchanged.
  const loudnessSources = await engineLoudnessSources(content.definitions.vehicles, content.audio.control);
  const loudnessSha256 = await engineLoudnessProcedureSha256();
  const savedLoudness = await savedJson(ENGINE_LOUDNESS_PATH);
  const loudness = readEngineLoudness(savedLoudness, loudnessSources, '', { procedureSha256: loudnessSha256 });
  const freshLoudness: ReadonlyMap<string, number> = everything ? new Map() : loudness.current;
  if (!everything && !loudness.whole.ok) noteStale(ENGINE_LOUDNESS_PATH, loudness.whole);
  /** The courses whose reference times `vehicleId` must run again. */
  const due = (vehicleId: string) =>
    courses
      .filter(
        ({ course, candidates }) =>
          candidates.includes(vehicleId) && (everything || !fresh.get(course.id)!.has(vehicleId)),
      )
      .map(({ course }) => course.id);
  return {
    reasons,
    vehicles,
    lines,
    staleLines,
    courses,
    fresh,
    due,
    lineSha256,
    referenceSha256,
    loudnessSources,
    loudnessSha256,
    savedLoudness,
    freshLoudness,
    savedNames,
  };
}

/**
 * The courses whose measured products saved in `store` are stale for `content` (their racing lines, or a vehicle's
 * reference times) and whether any engine loudness is: what `npm run measure -- generate` would measure, found without
 * solving or running anything.
 */
export async function staleMeasurements(store: ContentStore, content: CompiledContent) {
  const { reasons, vehicles, staleLines, due, freshLoudness } = await assessMeasurement(store, content, false, false);
  return {
    reasons,
    courses: [...new Set([...staleLines.map(({ course }) => course.id), ...[...vehicles.keys()].flatMap(due)])],
    loudness: [...vehicles.keys()].some((vehicleId) => !freshLoudness.has(vehicleId)),
  };
}

/**
 * Plan a measurement of `content` against the measured products saved in `store`: the stale (or absent) racing lines,
 * course entries and engine loudness entries, or everything when `everything` is set. Stale racing lines are solved
 * here, since the reference runs drive them.
 */
export async function planMeasurement(
  store: ContentStore,
  content: CompiledContent,
  everything: boolean,
): Promise<MeasurementPlan> {
  const {
    reasons,
    vehicles,
    lines,
    staleLines,
    courses,
    fresh,
    due,
    referenceSha256,
    loudnessSources,
    loudnessSha256,
    savedLoudness,
    freshLoudness,
    savedNames,
  } = await assessMeasurement(store, content, everything, true);
  // The lines each course's reference runs drive: every course's, solved again where stale.
  const lineDocuments = new Map(lines.map(({ course, next }) => [course.id, next!]));
  // One job per vehicle with anything to measure.
  const jobs: MeasureJob[] = [];
  for (const vehicleId of vehicles.keys()) {
    const dueCourses = due(vehicleId);
    const loudness = !freshLoudness.has(vehicleId);
    if (dueCourses.length || loudness)
      jobs.push({
        vehicleId,
        vehicleSha256: vehicles.get(vehicleId)!.sha256,
        procedureSha256: referenceSha256,
        courses: dueCourses,
        racingLines: Object.fromEntries(dueCourses.map((id) => [id, lineDocuments.get(id)!])),
        loudness,
      });
  }
  const owned = new Set([
    ...courses.map(({ course }) => referenceTimesPath(course.id)),
    ...content.courses.map((course) => racingLinePath(course.id)),
    ENGINE_LOUDNESS_PATH,
  ]);
  const extra = [...savedNames].filter((path) => !owned.has(path)).sort();

  // What the writes read, as plain values: the compiled content is released before the jobs run.
  const assemble = assembler({
    everything,
    lines: staleLines.map(({ course, saved }) => ({ id: course.id, saved, next: lineDocuments.get(course.id)! })),
    courses: courses.map(({ course, candidates, crossings, linesSha256, saved, whole }) => ({
      id: course.id,
      buildSha256: course.identity.buildSha256,
      linesSha256: linesSha256!,
      candidates,
      crossings,
      saved,
      whole,
      fresh: fresh.get(course.id)!,
    })),
    referenceSha256,
    loudnessSources,
    loudnessSha256,
    savedLoudness,
    freshLoudness,
    extra,
  });
  return { reasons, jobs, racingLines: staleLines.map(({ course }) => course.id), extra, assemble };
}

/** The files a measurement's results save, from what its plan read, as plain values. */
function assembler(plan: {
  readonly everything: boolean;
  readonly lines: readonly { readonly id: string; readonly saved: unknown; readonly next: RacingLineDocument }[];
  readonly courses: readonly {
    readonly id: string;
    readonly buildSha256: string;
    readonly linesSha256: string;
    readonly candidates: readonly string[];
    readonly crossings: readonly VehicleIdentity[];
    readonly saved: unknown;
    /** Whether the saved file is current as a whole, as delivery admits it. */
    readonly whole: boolean;
    readonly fresh: ReadonlyMap<string, SavedReferenceVehicle>;
  }[];
  readonly referenceSha256: string;
  readonly loudnessSources: EngineLoudnessSources;
  readonly loudnessSha256: string;
  readonly savedLoudness: unknown;
  readonly freshLoudness: ReadonlyMap<string, number>;
  readonly extra: readonly string[];
}) {
  const { everything, referenceSha256, loudnessSources, loudnessSha256, savedLoudness, freshLoudness } = plan;
  return (results: ReadonlyMap<string, MeasureResult>) => {
    const report: unknown[] = [];
    const changes: MeasuredChange[] = [];
    // A file is written only where its text differs from what is saved there.
    const write = (path: string, value: unknown, previous: unknown) => {
      const text = formatSavedJson(value);
      if (previous === null || formatSavedJson(previous) !== text) changes.push({ path, text });
    };
    // Racing lines, in course order.
    for (const { id, saved, next } of plan.lines) {
      report.push({ racingLines: id });
      write(racingLinePath(id), next, saved);
    }
    // Reference times, each course's vehicles in catalog order.
    for (const { id, buildSha256, linesSha256, candidates, crossings, saved, whole, fresh: entries } of plan.courses) {
      let changed = everything || !whole;
      const vehiclesOut = candidates.map((vehicleId) => {
        const measured = results.get(vehicleId)?.runs.find((r) => r.course === id);
        if (!measured) return entries.get(vehicleId)!;
        changed = true;
        const next = measured.entry;
        const before = ((saved as Partial<SavedReferenceTimes> | null)?.vehicles ?? []).find(
          (v) => v.vehicleId === vehicleId,
        );
        // A run that recovered still measures; the report counts its recoveries.
        const { recoveries } = measured;
        report.push({ course: id, vehicle: vehicleId, recoveries, ...timeChanges(before ?? null, next) });
        return next;
      });
      if (!changed) continue;
      const file: SavedReferenceTimes = {
        ...REFERENCE_TIMES_FORMAT,
        courseBuildSha256: buildSha256,
        procedureSha256: referenceSha256,
        racingLinesSha256: linesSha256,
        crossings,
        vehicles: vehiclesOut,
      };
      write(referenceTimesPath(id), file, saved);
    }
    // The engine loudness, every catalog vehicle in catalog order, written when any was measured.
    const measuredLoudness = [...results.values()].filter((result) => result.lufs !== null);
    if (measuredLoudness.length) {
      const loudness: EngineLoudnessDocument = {
        ...ENGINE_LOUDNESS_FORMAT,
        procedureSha256: loudnessSha256,
        vehicles: loudnessSources.map((sources) => ({
          ...sources,
          lufs: results.get(sources.vehicleId)?.lufs ?? freshLoudness.get(sources.vehicleId)!,
        })),
      };
      for (const { vehicleId, lufs } of measuredLoudness) report.push({ engineLoudness: vehicleId, lufs });
      write(ENGINE_LOUDNESS_PATH, loudness, savedLoudness);
    }
    for (const path of plan.extra) changes.push({ path, text: null });
    return { changes, report };
  };
}

/** A saved entry's times after `gate`, read leniently since the saved file may be stale in any way. */
function previous(entry: SavedReferenceVehicle | null, gate: string): readonly unknown[] | undefined {
  const after: unknown = entry?.after;
  if (!Array.isArray(after)) return undefined;
  const found: unknown = after.find((item: unknown) => Array.isArray(item) && item[0] === gate);
  return Array.isArray(found) && Array.isArray(found[1]) ? found[1] : undefined;
}

/** Every reference time that changed, by gate and lap, before and after. */
function timeChanges(before: SavedReferenceVehicle | null, after: SavedReferenceVehicle) {
  const changes: {
    gate: string;
    lap: number | null;
    before: number | null;
    after: number;
    difference: number | null;
  }[] = [];
  const add = (gate: string, lap: number | null, saved: unknown, next: number) => {
    const prior = typeof saved === 'number' ? saved : null;
    if (prior !== next)
      changes.push({ gate, lap, before: prior, after: next, difference: prior === null ? null : next - prior });
  };
  add('START', null, before?.initialSeconds ?? null, after.initialSeconds);
  for (const [gate, seconds] of after.after)
    seconds.forEach((value, index) => add(gate, index + 1, previous(before, gate)?.[index] ?? null, value));
  return { changes };
}
